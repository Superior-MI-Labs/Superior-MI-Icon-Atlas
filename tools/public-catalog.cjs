'use strict';
/* Read-only Node adapter for the already-generated public catalog.
 * The host supplies trusted catalog bytes; tool arguments never supply URLs,
 * filenames, private files, or commands. Existing engines own interpretation. */
const {createHash}=require('node:crypto');
const Search=require('../web/public-search.js');
const Collections=require('../web/collection-core.js');
const Zip=require('../web/zip-core.js');
const CONTRACT='smi-public-catalog-tools/1';
const MAX_BYTES=32*1024*1024,MAX_RESULT=256*1024;
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
function only(v,keys){if(!record(v)||Object.keys(v).some(k=>!keys.includes(k)))throw Error('Invalid request fields');}
function str(v,max=256){if(typeof v!=='string'||!v.trim()||v.length>max||/[\x00-\x1f\x7f]/.test(v))throw Error('Invalid text value');return v;}
function limit(v,def,max){if(v===undefined)return def;if(!Number.isInteger(v)||v<1||v>max)throw Error('Invalid result limit');return v;}
function createPublicCatalog(bytes,options={}){
  // Host configuration only: a caller cannot select the snapshot through a tool.
  only(options,['expectedCatalogSha256']);
  const pinned=Object.hasOwn(options,'expectedCatalogSha256');
  if(pinned&&!digest(options.expectedCatalogSha256))throw Error('Expected catalog SHA-256 must be an exact lowercase digest');
  if(!(bytes instanceof Uint8Array)||!bytes.byteLength||bytes.byteLength>MAX_BYTES)throw Error('Expected bounded public catalog bytes');
  const snapshot=Buffer.from(bytes),catalog_sha256=createHash('sha256').update(snapshot).digest('hex');
  if(pinned&&catalog_sha256!==options.expectedCatalogSha256)throw Error('Catalog SHA-256 mismatch');
  const catalog=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(snapshot));
  const discovery=Collections.createDiscoveryIndex(catalog,{catalog_sha256});
  const graph=Collections.createRelationshipExplorer(catalog,discovery);
  const packs=new Map(catalog.packs.filter(p=>!p.archived&&p.zip).map(p=>[p.id,{pack:p,locator:Zip.packLocator(p)}]));
  const assets=catalog.assets.filter(a=>!a.legacy&&a.discovery!=='hidden'&&packs.has(a.pack));
  const byKind={asset:new Map(assets.map(a=>[a.id,a])),concept:new Map((catalog.concepts||[]).filter(c=>packs.has(c.pack)).map(c=>[c.id,c]))};
  const refFor=(kind,a)=>({kind,id:a.id,archive_sha256:packs.get(a.pack).locator.archive_sha256});
  const exact=(ref,offer=false)=>{
    only(ref,offer?['kind','id','archive_sha256','offer_id']:['kind','id','archive_sha256']);
    if(!['asset','concept'].includes(ref.kind)||!digest(ref.archive_sha256))throw Error('Exact public reference required');
    str(ref.id);
    const a=byKind[ref.kind].get(ref.id);
    if(!a||refFor(ref.kind,a).archive_sha256!==ref.archive_sha256)throw Error('Unknown exact public identity');
    if(offer&&(ref.kind!=='concept'||!Object.hasOwn(a.discovery_offers||{},str(ref.offer_id))))throw Error('Unknown authored offer');
    return a;
  };
  const summary=(kind,a)=>({ref:refFor(kind,a),name:a.name||a.id,pack:a.pack,license:a.license,
    ...(kind==='asset'?{kind:a.kind,style:a.style,discovery:a.discovery||'standalone',visual_qa:a.visual_qa,capabilities:a.capabilities||[],interfaces:a.interfaces||[],concept_id:a.concept_id??null,representation:a.representation??null}:{
      capabilities:a.capabilities||[],rulesets:a.rulesets||[],state_axes:a.state_axes||[]}),
    archive:{...packs.get(a.pack).locator}});
  const envelope=(data)=>{const out={contract:CONTRACT,catalog_sha256,...data};if(Buffer.byteLength(JSON.stringify(out))>MAX_RESULT)throw Error('Result too large; narrow the request');return structuredClone(out);};
  function search(request){
    only(request,['query','limit','scope','kind','pack','style','capability','interface','category_path']);
    const query=str(request.query,256),n=limit(request.limit,12,30);
    const scope=request.scope??'all';if(!['all','standalone','components'].includes(scope))throw Error('Invalid search scope');
    const filters={};
    for(const key of ['kind','pack','style','capability','interface','category_path'])if(request[key]!==undefined)filters[key]=str(request[key]);
    const matches=Search.results(assets,{query,scope,...filters,synonyms:catalog.synonyms||{}});
    return envelope({total:matches.length,items:matches.slice(0,n).map(a=>summary('asset',a))});
  }
  function inspect(request){
    only(request,['kind','id','archive_sha256']);
    const a=exact(request);
    return envelope({item:summary(request.kind,a),description:a.description||'',tags:a.tags||[],subjects:a.subjects||[],
      ...(request.kind==='asset'?{render_refs:a.render_refs||[],slot_interfaces:a.slot_interfaces||[],spatial:a.spatial??null,material:a.material??null}:{relationships:a.relationships||[],discovery_offers:a.discovery_offers||{}})});
  }
  function compatibility(request){
    only(request,['direction','ref','role','target_kind','limit']);
    if(!['subject','offer'].includes(request.direction))throw Error('Invalid direction');
    const reverse=request.direction==='offer';exact(request.ref,reverse);
    const n=limit(request.limit,6,12),q={direction:request.direction,ref:{...request.ref},limit:n};
    if(request.role!==undefined)q.role=str(request.role);
    if(reverse){if(!['asset','concept'].includes(request.target_kind))throw Error('Reverse query requires target kind');q.target_kind=request.target_kind;}
    else if(request.target_kind!==undefined)throw Error('Target kind only applies to reverse queries');
    return envelope({result:discovery.query(q),note:'Declared metadata only; no host context or activation.'});
  }
  function relationships(request){
    only(request,['ref','depth','limit','types']);exact(request.ref);
    const depth=request.depth??1;if(![1,2].includes(depth))throw Error('Invalid relationship depth');
    const n=limit(request.limit,16,24);if(n<2)throw Error('Relationship limit must be at least 2');
    const types=request.types;
    if(types!==undefined&&(!Array.isArray(types)||!types.length||types.length>7||new Set(types).size!==types.length))throw Error('Invalid relationship types');
    const result=graph.focus(request.ref,{depth,limit:n,...(types?{types}:{})});
    // The graph describes public metadata, including unresolved and hidden
    // dependency references. Those are not openable tool targets.
    return envelope({result,note:'Graph edges are descriptive, not executable. Hidden or unresolved nodes are not inspectable.'});
  }
  return Object.freeze({catalog_sha256,search,inspect,compatibility,relationships});
}
module.exports=Object.freeze({createPublicCatalog,CONTRACT});
