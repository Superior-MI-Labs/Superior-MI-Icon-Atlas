"use strict";
/* Superior MI Visual Atlas builder R0. Browser-local: no upload, no server-side state. */
(() => {
  const mounted=new WeakMap();
  function mount(root=document,{catalog=null,initialVisible=true,deepLink=root===document}={}){
  if(mounted.has(root))return mounted.get(root);
  const $ = id => root.getElementById(id);
  const Timeline = window.VisualAtlasTimeline, VisualCore = window.VisualAtlasVisualCore;
  if(!VisualCore)throw Error('Missing visual-core.js');
  const Collections = window.VisualAtlasCollections, BagStore = window.VisualAtlasBagStore, Interactions = window.VisualAtlasInteraction, Slots = window.VisualAtlasSlots, Inputs = window.VisualAtlasInputs, Search = window.VisualAtlasSearch, Stats = window.VisualAtlasStats;
  if(!Collections)throw Error('Missing collection-core.js');
  if(!Interactions)throw Error('Missing interaction-core.js');
  if(!Stats)throw Error('Missing stat-core.js');
  if(!Slots)throw Error('Missing slot-core.js');
  if(!Inputs)throw Error('Missing input-core.js');
  if(!Search)throw Error('Missing public-search.js');
  if(!Timeline)throw Error('Missing timeline-core.js');
  if (!window.JSZip) throw Error('Local ZIP library missing: vendor/jszip.min.js');
  const library = new Map(); // unique asset ID -> authored/legacy asset
  const textures = new Map(); // namespaced texture ID -> {path, blob?, image?}
  const imports = new Set();
  const interfaces = new Map(); // bag/source identifier -> own versioned interface definitions
  const previewProfiles = new Map(); // profile ID -> authored, genre-neutral input adapter
  const concepts = new Map(); // concept ID -> immutable authored definition and bag ownership
  const narrativeProfiles = new Map(); // profile ID -> immutable authored definition and bag ownership
  const statProfiles = new Map(); // profile ID -> authored numeric state/actions/visual binding
  const bags = new Map(); // each imported ZIP owns one contained, navigable asset collection
  let bagScope = null, bagGroup = "";
  const bagPersistenceKey = "smi.visualAtlas.saveBagLocally";
  const scene = { layers: [], selectedLayer:-1 };
  const timeline = { duration:2000, playback:'loop', exportFps:12 };
  const LIMIT_FRAMES=240;
  const ui = {selected:null, clock:0, playing:true, last:0, speed:1, controls:{}, slots:{}, preset:null, isScene:false};
  let listLimit=110,listKey='',driveActive=false,gamepadHeld={},driveDriver=null;
  let activeStatId=null,statRuntime=null;
  const selectAsset=id=>{ui.selected=id;ui.isScene=false;ui.controls={};ui.slots={};ui.preset=library.get(id)?.default_preset||null;driveActive=false;gamepadHeld={};driveDriver=null;activeStatId=null;statRuntime=null;};
  const MAX_BYTES = 120 * 1024 * 1024, MAX_ENTRY = 24 * 1024 * 1024;
  const AI_URL = 'https://superior-mi-labs.github.io/Superior-MI-Icon-Atlas/ai/START-HERE.md';
  const safePath = s => typeof s === 'string' && !!s && !s.startsWith('/') && !s.includes('\\') && !s.split('/').includes('..') && !s.includes(':') && !s.includes('\0');
  const range = (v,min,max) => Math.min(max,Math.max(min,Number(v)||0));
  const slug = s => String(s||'asset').toLowerCase().replace(/[^a-z0-9-]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'asset';
  const setStatus = (message,error=false) => { $('builder-status').textContent=message; $('builder-status').classList.toggle('error',error); };
  const asArray = v => Array.isArray(v)?v:[];
  const blobOf = (data,type) => new Blob([data],{type});
  const mime = path => /\.png$/i.test(path)?'image/png':/\.webp$/i.test(path)?'image/webp':/\.gif$/i.test(path)?'image/gif':'image/jpeg';
  const metaName = a => a.name || a.id;
  const binarySize = f => f.size ?? f.length ?? f.byteLength ?? 0;
  const keyframeProp = () => $('keyframe-property').value;

  // Convert the existing official icon catalog into regular region assets without changing its IDs.
  function addOfficialIcons() {
    const cat = window.ICON_ATLAS_DATA;
    if (!cat?.icons) return;
    for (const sheet of cat.sheets) {
      const key='official:'+sheet.path;
      textures.set(key,{path:sheet.path,src:sheet.path,license:'Apache-2.0',source:'Superior MI Icon Atlas'});
    }
    for (const icon of cat.icons) {
      const key='official:'+icon.sheet;
      library.set(icon.id,{
        id:icon.id,kind:'region',name:icon.name,rect_px:[icon.rect_px.x,icon.rect_px.y,icon.rect_px.w,icon.rect_px.h],
        texture:key,style:icon.style,tags:icon.tags||[],subjects:icon.subjects||[],license:'Apache-2.0',source:'Official Icon Atlas',review_status:icon.review_status
      });
    }
  }
  function validRect(r,w,h) {
    return Array.isArray(r)&&r.length===4&&r.every(Number.isInteger)&&r[0]>=0&&r[1]>=0&&r[2]>0&&r[3]>0&&r[0]+r[2]<=w&&r[1]+r[3]<=h;
  }
  function checkPack(pack,ownerBag=null) {
    if (pack?.schema!=='smi-visual-pack/1'||!pack.pack_id||!Array.isArray(pack.assets)||typeof pack.textures!=='object') throw Error('Expected a smi-visual-pack/1 manifest with assets and textures');
    if (pack.assets.length>Collections.MAX_ASSETS||Object.keys(pack.textures).length>Collections.MAX_TEXTURES) throw Error('Too many assets or textures in one pack');
    const slotErrors=Slots.validate(pack);if(slotErrors.length)throw Error('Invalid slot/preset: '+slotErrors[0]);
    const ids=new Map();
    for (const a of pack.assets) {
      if (!a.id||ids.has(a.id)||(library.has(a.id)&&(!ownerBag||!library.get(a.id).ownerBag))) throw Error('Duplicate or existing asset ID: '+a.id);
      if (!['region','sequence','composition','state_set'].includes(a.kind)) throw Error('Invalid asset kind: '+a.id);
      Collections.validateMaterialProfiles(a,pack.textures[a.texture]);
      const behaviorProblems=Interactions.check(a);
      if(behaviorProblems.length)throw Error(a.id+': '+behaviorProblems[0]);
      ids.set(a.id,a);
    }
    const visiting=new Set(),seen=new Set();
    const walk = id => {
      if (visiting.has(id)) throw Error('Asset reference cycle at '+id);
      if (seen.has(id)) return;
      const a=ids.get(id);
      if (!a) { throw Error('Missing asset reference: '+id+'; import a self-contained pack'); }
      visiting.add(id);
      if(a.kind==='region') {
        const t=pack.textures[a.texture];
        if(!t||!validRect(a.rect_px,t.width_px,t.height_px))throw Error('Invalid texture rectangle: '+id);
        if(a.nine_slice_px){ const s=a.nine_slice_px; if(s.length!==4||s.some(v=>!Number.isInteger(v)||v<0)||s[0]+s[2]>a.rect_px[2]||s[1]+s[3]>a.rect_px[3])throw Error('Invalid nine-slice: '+id); }
      } else if(a.kind==='sequence') {
        if(!a.frames?.length||!(a.default_fps>0))throw Error('Invalid sequence: '+id);
        if(a.frames.some(f=>f.duration_ms!==undefined&&!(f.duration_ms>0)))throw Error('Invalid frame duration: '+id);
      } else if(a.kind==='state_set') {
        if(!a.states?.[a.default_state])throw Error('Invalid default state: '+id);
      } else if(a.kind==='composition') {
        if(!Array.isArray(a.layers)||!a.layers.length||!a.size_px||a.size_px.length!==2)throw Error('Invalid composition: '+id);
        if(a.duration_ms!==undefined&&(!Number.isInteger(a.duration_ms)||a.duration_ms<1||a.duration_ms>600000))throw Error('Invalid animation duration: '+id);
        if(a.playback&&!['once','loop','pingpong'].includes(a.playback))throw Error('Invalid playback mode: '+id);
        for(const [key,input] of Object.entries(a.inputs||{}))if(input.type==='number'){
          const min=input.min, max=input.max;
          if((min===undefined)!==(max===undefined) || (min!==undefined && !(Number.isFinite(min)&&Number.isFinite(max)&&max>min)) || (min!==undefined && (input.default<min||input.default>max))) throw Error('Invalid numeric input range: '+id+'/'+key);
        }
        for(const l of a.layers){
          for(const k of [l.visible_when?.input,l.clip?.input,l.state_from_input,l.position_from_input?.input].filter(Boolean))if(!a.inputs?.[k])throw Error('Unknown composition input '+k+' in '+id);
          const issues=Timeline.validateTracks(l.tracks,a.duration_ms||undefined,[],id+'/'+l.id);
          if(issues.length)throw Error(issues[0]);
        }
      }
      Slots.refs(a).forEach(walk);
      visiting.delete(id); seen.add(id);
    };
    const problems=Interactions.validatePreviewProfiles(pack.preview_profiles,id=>ids.get(id)||library.get(id));
    if(problems.length)throw Error('Invalid preview profile: '+problems[0]);
    const statProblems=Stats.validate(pack.stat_profiles,id=>ids.get(id)||library.get(id));
    if(statProblems.length)throw Error('Invalid stat profile: '+statProblems[0]);
    Collections.validateConcepts(pack.concepts,pack.assets);
    Collections.validateNarrativeProfiles(pack.narrative_profiles,pack.concepts);
    Collections.validateRepresentations(pack.concepts,pack.assets);
    for(const [profiles,known] of [[pack.preview_profiles||[],previewProfiles],[pack.stat_profiles||[],statProfiles],[pack.concepts||[],concepts],[pack.narrative_profiles||[],narrativeProfiles]]){
      for(const p of profiles)if(known.has(p.id)){
        const {ownerBag:previousOwner,...old}=known.get(p.id);
        if(!ownerBag||!previousOwner||!Collections.equivalent(old,p))throw Error('Conflicting profile ID '+p.id);
      }
    }
    pack.assets.forEach(a=>walk(a.id));
    for(const [id,t] of Object.entries(pack.textures)){
      if(!t||!safePath(t.path)||!Number.isInteger(t.width_px)||!Number.isInteger(t.height_px)||t.width_px<1||t.height_px<1||t.width_px>8192||t.height_px>8192)throw Error('Unsafe or invalid texture: '+id);
    }
  }
  function resolveZipPath(base,path){
    const p=[base,path].filter(Boolean).join('/').replace(/\/+/g,'/');
    if(!safePath(p))throw Error('Unsafe path in imported pack: '+p);
    return p;
  }
  async function importPack(pack,getTexture,packDirectory='',ownerBag=null) {
    checkPack(pack,ownerBag);
    let total=0;
    const pending=[];
    const overlap=pack.assets.filter(a=>library.has(a.id));
    for(const a of overlap){
      const old=library.get(a.id);
      if(!Collections.sameAsset({...a,license:a.license||pack.license||'UNSPECIFIED'},old,pack.interfaces||{},interfaces.get(old.ownerBag)||{}))
        throw Error('Conflicting asset ID '+a.id+'; remove the incompatible collection first');
    }
    try{for(const [key,t] of Object.entries(pack.textures)){
      const path=resolveZipPath(packDirectory,t.path),data=await getTexture(path,t.path);
      if(!data) throw Error('Missing texture '+t.path);
      total+=binarySize(data); if(binarySize(data)>MAX_ENTRY||total>MAX_BYTES)throw Error('Imported textures exceed size limits');
      const blob=data instanceof Blob?data:blobOf(data,mime(t.path));
      const shared=new Set(overlap.filter(a=>a.texture===key).map(a=>library.get(a.id).texture));
      for(const existing of shared){
        const original=textures.get(existing);
        if(original?.image?.naturalWidth!==t.width_px||original?.image?.naturalHeight!==t.height_px||!await Collections.sameBytes(blob,original.blob))throw Error('Conflicting texture bytes for existing asset in '+t.path);
      }
      // Only allocate textures actually needed by newly registered regions.
      if(!pack.assets.some(a=>a.texture===key&&!library.has(a.id)))continue;
      const img=await imageFromBlob(blob);
      if(img.naturalWidth!==t.width_px||img.naturalHeight!==t.height_px){
        URL.revokeObjectURL(img.src);throw Error('Texture dimensions disagree with manifest: '+t.path);
      }
      pending.push([key,t,blob,img]);
    }
    }catch(error){for(const [,,,img] of pending)URL.revokeObjectURL(img.src);throw error;}
    const prefix='local:'+(ownerBag||slug(pack.pack_id)+':'+Date.now().toString(36))+':';
    interfaces.set(ownerBag||pack.pack_id,structuredClone(pack.interfaces||{}));
    for(const profile of pack.preview_profiles||[])if(!previewProfiles.has(profile.id))previewProfiles.set(profile.id,{...structuredClone(profile),ownerBag});
    for(const profile of pack.stat_profiles||[])if(!statProfiles.has(profile.id))statProfiles.set(profile.id,{...structuredClone(profile),ownerBag});
    for(const item of pack.concepts||[])if(!concepts.has(item.id))concepts.set(item.id,{...structuredClone(item),ownerBag});
    for(const item of pack.narrative_profiles||[])if(!narrativeProfiles.has(item.id))narrativeProfiles.set(item.id,{...structuredClone(item),ownerBag});
    for(const [key,def,blob,img] of pending){textures.set(prefix+key,{blob,path:def.path,image:img,source:pack.pack_id,ownerBag,license:pack.license||'UNSPECIFIED'});}
    for(const a of pack.assets){if(library.has(a.id))continue;library.set(a.id,{...a,texture:a.texture?prefix+a.texture:undefined,source:pack.pack_id,ownerBag,license:a.license||pack.license||'UNSPECIFIED'});}
    imports.add(pack.pack_id); selectAsset(pack.assets.filter(a=>a.kind==='composition').at(-1)?.id||pack.assets.at(-1)?.id||ui.selected); refreshList(); renderControlPanel(); setStatus('Imported '+pack.assets.length+' assets from '+pack.pack_id+' (kept in this browser session).');
  }
  async function imageFromBlob(blob){
    const url=URL.createObjectURL(blob);
    return await new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Could not decode texture image'));};im.src=url;});
  }
  function bagItem(id){return bags.get(id);}
  function renderBag(){
    const node=$('bag-list');node.replaceChildren();
    $('bag-count').textContent=bags.size+' ZIP'+(bags.size===1?'':'s');
    $('bag-summary').textContent=bagScope ? (bags.get(bagScope)?.name||'Collection')+' · '+(bags.get(bagScope)?.assetIds.length||0)+' assets' : 'Browsing all assets';
    $('bag-show-all').disabled=!bagScope;
    const group=$('bag-group');group.replaceChildren();group.append(new Option('All manifest groups',''));
    if(bagScope){for(const g of bags.get(bagScope)?.groups||[])group.append(new Option(g.label+' ('+g.ids.length+')',g.path));}
    group.value=bagGroup;
    group.hidden=!bagScope;
    for(const bag of bags.values()){
      const card=document.createElement('div');card.className='bag-card';if(bagScope===bag.id)card.classList.add('is-open');
      const title=document.createElement('strong');title.textContent=bag.name;
      const meta=document.createElement('small');meta.textContent=bag.groups.length+' manifests · '+bag.assetIds.length+' assets · '+bag.textureCount+' textures';
      const buttons=document.createElement('div');buttons.className='bag-buttons';
      const open=document.createElement('button');open.type='button';open.textContent=bagScope===bag.id?'Opened':'Open';open.onclick=()=>openBag(bag.id);
      const back=document.createElement('button');back.type='button';back.textContent='ZIP ↓';back.title='Download original uploaded ZIP';back.onclick=()=>download(bag.file,bag.filename);
      const remove=document.createElement('button');remove.type='button';remove.textContent='Remove';remove.onclick=()=>removeBag(bag.id);
      buttons.append(open,back,remove);card.append(title,meta,buttons);node.append(card);
    }
  }
  function openBag(id){
    const bag=bagItem(id);if(!bag)return;
    bagScope=id;bagGroup='';selectAsset(bag.entry);
    $('asset-search').value='';$('asset-kind').value='';renderBag();refreshList();renderControlPanel();
    setStatus('Opened '+bag.name+': '+bag.assetIds.length+' assets across '+bag.groups.length+' manifest(s).');
  }
  function removeBag(id,deleteStored=true){return mutateRegistry(()=>releaseBag(id,deleteStored));}
  async function releaseBag(id,deleteStored=true){
    const bag=bagItem(id);if(!bag)return;
    bags.delete(id);
    const remaining=[...bags.values()],removed=new Set();
    for(const [assetId,a] of library)if(a.ownerBag===id){
      const next=remaining.find(b=>b.assetIds.includes(assetId));
      if(next)a.ownerBag=next.id;
      else{library.delete(assetId);removed.add(assetId);}
    }
    const usedTextures=new Set([...library.values()].map(a=>a.texture).filter(Boolean));
    for(const [key,t] of textures)if(t.ownerBag&&!usedTextures.has(key)){
      if(t.image?.src?.startsWith('blob:'))URL.revokeObjectURL(t.image.src);textures.delete(key);
    }
    scene.layers=scene.layers.filter(l=>!removed.has(l.asset));scene.selectedLayer=-1;
    if(removed.has(ui.selected))selectAsset(null);
    interfaces.delete(id);
    if(!remaining.some(b=>b.collectionId===bag.collectionId))imports.delete(bag.collectionId);
    for(const [profiles,field] of [[previewProfiles,'previewIds'],[statProfiles,'statIds'],[concepts,'conceptIds'],[narrativeProfiles,'narrativeIds']]){
      for(const [key,p] of profiles)if(p.ownerBag===id){
        const next=remaining.find(b=>b[field]?.includes(key));
        if(next)p.ownerBag=next.id;else profiles.delete(key);
      }
    }
    if(bagScope===id){bagScope=null;bagGroup='';}
    if(deleteStored){try{await BagStore?.remove(id);}catch(e){setStatus('Removed from session. Stored copy could not be removed: '+e.message,true);}}
    renderBag();refreshList();renderControlPanel();layerInputs();refreshTimeline();
    if(deleteStored)setStatus('Removed '+bag.name+' from My Bag.');
  }
  function isPersistEnabled(){return Boolean($('save-bag')?.checked);}
  // Imports are serialized: two async decodes cannot race the unique-ID registry.
  let registryQueue=Promise.resolve();
  function mutateRegistry(operation){
    const job=registryQueue.then(operation);
    registryQueue=job.catch(()=>{});
    return job;
  }
  function importZip(file,options={}){return mutateRegistry(()=>readZip(file,options));}
  // Discovery is a read-only preview of an exact local archive or current
  // public catalog. Never infer public identity from an imported ID or filename.
  let publicDiscovery=null,publicDiscoveryEntries=new Map();
  async function archiveDiscovery(file,pack){
    try{
      if(!globalThis.crypto?.subtle)return null;
      const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');
      return {digest,index:Collections.createArchiveDiscoveryIndex(pack,digest),concepts:new Map((pack.concepts||[]).map(c=>[c.id,c]))};
    }catch(error){return {error:error.message};}
  }
  async function preparePublicDiscovery(data,bytes){
    try{
      if(!globalThis.crypto?.subtle||!(data.concepts||[]).some(c=>c.discovery_offers))return;
      const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
      const index=Collections.createDiscoveryIndex(data,{catalog_sha256:digest});
      const packs=new Map(data.packs.map(p=>[p.id,p]));
      publicDiscoveryEntries=new Map(data.assets.filter(a=>!a.legacy&&a.discovery!=='hidden'&&packs.get(a.pack)?.zip).map(a=>[a.id,{entry:a,digest:packs.get(a.pack).archive_sha256,filename:packs.get(a.pack).zip.split('/').at(-1)}]));
      publicDiscovery=index;
    }catch(error){publicDiscovery=null;publicDiscoveryEntries.clear();}
  }
  // A semantic match is evidence, not permission to substitute a render slot.
  // Choose only an exact asset or an explicitly labelled concept representative.
  function discoveryPreviewTarget(ref,bag,isPublic){
    if(!ref?.archive_sha256)return null;
    const matches=a=>a&&a.discovery!=='hidden'&&!a.legacy&&
      (ref.kind==='asset'?a.id===ref.id:ref.kind==='concept'&&a.concept_id===ref.id);
    if(isPublic){
      const candidates=[...publicDiscoveryEntries.values()].filter(x=>x.digest===ref.archive_sha256&&matches(x.entry));
      const target=candidates.sort((a,b)=>a.entry.id<b.entry.id?-1:a.entry.id>b.entry.id?1:0)[0];
      return target?{entry:target.entry,identity:{filename:target.filename,id:target.entry.id,archive_sha256:target.digest}}:null;
    }
    if(bag.discovery?.digest!==ref.archive_sha256)return null;
    const target=bag.assetIds.map(id=>library.get(id)).filter(matches).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)[0];
    return target?{entry:target,bagId:bag.id}:null;
  }
  async function openDiscoveryPreview(target){
    if(target.identity){await acceptPublished(target.identity);return;}
    const bag=bags.get(target.bagId);
    if(!bag?.assetIds.includes(target.entry.id))throw Error('The original local collection is no longer available.');
    openBag(bag.id);selectAsset(target.entry.id);refreshList();renderControlPanel();
    setStatus('Previewing '+target.entry.id+' in the original local collection.');
  }
  function renderDiscovery(a){
    const panel=$('builder-discovery'),body=$('builder-discovery-results');panel.hidden=true;body.replaceChildren();
    if(!a||ui.isScene||!a.ownerBag)return;
    const scoped=bags.get(bagScope);
    const bag=scoped?.assetIds.includes(a.id)?scoped:bags.get(a.ownerBag);
    if(!bag)return;
    const d=bag.discovery;if(!d?.index){if(d?.error){panel.hidden=false;body.textContent='Discovery unavailable: '+d.error;}return;}
    const current=publicDiscoveryEntries.get(a.id);
    const isPublic=Boolean(publicDiscovery&&current?.digest===d.digest);
    const index=isPublic?publicDiscovery:d.index;
    const ref={kind:'asset',id:a.id,archive_sha256:d.digest};
    const owner=d.concepts.get(a.concept_id);
    const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
    const groups=(parent,result,direction)=>{
      for(const [status,label] of [['compatible','Declared requirements matched'],['unknown','Incomplete evidence'],['incompatible','Requirements contradicted']]){
        const group=result.groups[status];if(!group.total)continue;
        const section=el('details');section.open=status==='compatible';section.append(el('summary',label+' ('+group.total+')'));
        for(const m of group.matches){
          const other=direction==='subject'?m.offer:m.subject;
          const item=el('details');item.append(el('summary',m.role+' · '+other.id+(other.offer_id?' · '+other.offer_id:'')));
          item.append(el('p','Exact archive: '+other.archive_sha256));
          if(status==='compatible'){
            const target=discoveryPreviewTarget(other,bag,isPublic);
            if(target){
              const preview=el('button',(other.kind==='concept'?'Preview representative: ':'Preview asset: ')+metaName(target.entry));
              preview.type='button';preview.className='compact';preview.dataset.discoveryPreview=target.entry.id;
              preview.onclick=async()=>{preview.disabled=true;try{await openDiscoveryPreview(target);}catch(error){setStatus(error.message,true);}finally{preview.disabled=false;}};
              item.append(preview);
            }
          }
          for(const row of m.evidence)item.append(el('p',row.requirement.scope+' · '+row.requirement.key+' · '+row.status+(row.evidence?' · '+row.evidence.source.path:'')));
          section.append(item);
        }
        if(group.total>group.matches.length)section.append(el('p','Showing '+group.matches.length+' of '+group.total));
        parent.append(section);
      }
    };
    try{
      const result=index.query({direction:'subject',ref,limit:8});
      if(!Object.values(result.groups).some(g=>g.total)&&!Object.keys(owner?.discovery_offers||{}).length)return;
      panel.hidden=false;body.append(el('p',isPublic?'Current public catalog — selected ZIP bytes match the catalog owner.':'This exact imported ZIP only — no public identity inferred.'));
      body.append(el('p','Metadata matches only. No attachment, action or host behavior is activated.'));
      groups(body,result,'subject');
      for(const [offer_id,offer] of Object.entries(owner?.discovery_offers||{})){
        const section=el('details');section.append(el('summary','Find targets · '+offer.role+' · '+offer_id));
        let done=false;section.addEventListener('toggle',()=>{if(!section.open||done)return;done=true;try{
          const r=index.query({direction:'offer',ref:{kind:'concept',id:owner.id,archive_sha256:d.digest,offer_id},target_kind:'asset',limit:8});
          groups(section,r,'offer');if(!Object.values(r.groups).some(g=>g.total))section.append(el('p','No other target entries.'));
        }catch(e){section.append(el('p',e.message));}});body.append(section);
      }
    }catch(error){panel.hidden=false;body.textContent='Discovery unavailable: '+error.message;}
  }
  async function readZip(file,options={}){
    const {zip,entries,resolved}=await VisualAtlasZip.read(file,{JSZip,Collections,name:file.name||'Imported assets'});
    const bagId=options.id||'bag-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
    if(bags.has(bagId))throw Error('This ZIP is already in My Bag');
    const sourcePack=resolved.pack;
    const discovery=await archiveDiscovery(file,sourcePack);
    const notices=[];
    for(const entry of entries.filter(e=>/(?:^|\/)(?:LICENSE[^/]*|NOTICE[^/]*|SOURCE-NOTICES[^/]*)$/i.test(e.name)||/(?:^|\/)LICENSES\//i.test(e.name))){
      if(entry._data.uncompressedSize<=MAX_ENTRY)notices.push({path:entry.name,blob:await entry.async('blob')});
    }
    // One transaction: decode every texture and validate every cross-pack reference before registering assets.
    await importPack(sourcePack,async path=>{
      const entry=zip.file(path);if(!entry)return null;
      if(entry._data?.uncompressedSize>MAX_ENTRY)throw Error('Oversized texture '+path);
      return entry.async('uint8array');
    },'',bagId);
    const bag={...resolved.bag,id:bagId,collectionId:sourcePack.pack_id,filename:file.name||'visual-assets.zip',file,notices,discovery,
      previewIds:(sourcePack.preview_profiles||[]).map(p=>p.id),statIds:(sourcePack.stat_profiles||[]).map(p=>p.id),conceptIds:(sourcePack.concepts||[]).map(p=>p.id),narrativeIds:(sourcePack.narrative_profiles||[]).map(p=>p.id)};
    bags.set(bagId,bag);openBag(bagId);
    if(!options.restoring&&isPersistEnabled()){
      try{await BagStore.put({id:bagId,name:bag.filename,file});}
      catch(err){setStatus('Imported privately, but local save failed ('+err.message+'). Keep a copy of the ZIP.',true);}
    }
    $('import-info').textContent=bags.size+' ZIP bag(s) · '+imports.size+' import source(s)';
    return bag;
  }
  async function restoreBag(){
    if(!isPersistEnabled())return;
    try{
      const saved=await BagStore.list();
      for(const record of saved){
        try{await importZip(record.file,{id:record.id,restoring:true});}
        catch(err){setStatus('Could not reopen '+record.name+': '+err.message,true);}
      }
    }catch(err){setStatus('Local bag storage unavailable: '+err.message,true);}
  }
  function importFiles(files){return mutateRegistry(()=>readFiles(files));}
  async function readFiles(files){
    const jsons=files.filter(f=>/\.json$/i.test(f.name));
    const imgs=files.filter(f=>/\.(png|jpg|jpeg|webp|gif)$/i.test(f.name));
    if(jsons.length){for(const f of jsons){const pack=JSON.parse(await f.text());await importPack(pack,async(_path,original)=>imgs.find(i=>i.name===original||i.webkitRelativePath===original)||null);}}
    else for(const f of imgs) {
      if(f.size>MAX_ENTRY)throw Error('Image exceeds 24 MB: '+f.name);
      const im=await imageFromBlob(f);
      if(im.naturalWidth>8192||im.naturalHeight>8192)throw Error('Image exceeds 8192×8192: '+f.name);
      const id='local.image.'+slug(f.name)+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);
      const tex='loose:'+id;textures.set(tex,{blob:f,image:im,path:f.name,source:'Local image',license:'UNSPECIFIED'});
      library.set(id,{id,kind:'region',name:f.name,texture:tex,rect_px:[0,0,im.naturalWidth,im.naturalHeight],source:'Local image',license:'UNSPECIFIED',tags:['uploaded','image']});
      imports.add(f.name);
    }
    refreshList();if(!jsons.length&&imgs.length)setStatus('Imported '+imgs.length+' local image(s). No data was uploaded.');
  }
  async function imageFor(key){
    const entry=textures.get(key);
    if(!entry)throw Error('Unknown texture '+key);
    if(entry.image)return entry.image;
    if(!entry.loading)entry.loading=new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>{entry.image=im;resolve(im);};im.onerror=()=>reject(Error('Cannot load texture '+entry.path));im.src=entry.src;});
    return entry.loading;
  }
  // Shared renderer: the public browser and builder use identical composition logic.
  const sharedRenderer=VisualAtlasRenderer.create({
    getAsset:id=>library.get(id),getImage:imageFor,
    slots:Slots,timeline:Timeline,visualCore:VisualCore
  });
  const sizeFor=sharedRenderer.sizeFor;
  const drawAsset=sharedRenderer.drawAsset;
  function assetThumbnail(a){
    if(a.kind!=='region')return '';
    const t=textures.get(a.texture);return t?.image?.src||t?.src||'';
  }
  function refreshList(){
    const q=$('asset-search').value.toLowerCase().trim(),kind=$('asset-kind').value;
    const kinds=[...new Set([...library.values()].map(a=>a.kind))].sort();
    const select=$('asset-kind'),current=select.value;select.replaceChildren(new Option('All asset types',''));for(const k of kinds)select.add(new Option(k,k));select.value=current;
    const scopeKey=JSON.stringify([q,kind,bagScope,bagGroup]);if(scopeKey!==listKey){listLimit=110;listKey=scopeKey;}
    const bag=bags.get(bagScope);
    const allowed=bag?new Set(bagGroup?bag.groups.find(g=>g.path===bagGroup)?.ids||[]:bag.assetIds):null;
    const candidates=[...library.values()].filter(a=>(!allowed||allowed.has(a.id))&&(!kind||a.kind===kind));
    const searchable=candidates.map(a=>{const d=concepts.get(a.concept_id);return d?{...a,concept_name:d.name,concept_capabilities:d.capabilities,concept_rulesets:Object.keys(d.defaults||{})}:a;});
    const found=Search.results(searchable,{query:q,scope:'all',sort:q?'recommended':'name'});
    const results=found.slice(0,listLimit);
    $('asset-count').textContent=results.length+' shown / '+found.length.toLocaleString()+' matching';
    $('asset-more').hidden=results.length>=found.length;
    const list=$('asset-list');list.replaceChildren();
    for(const a of results){
      const btn=document.createElement('button');btn.type='button';btn.className='asset-entry';btn.dataset.assetId=a.id;btn.setAttribute('aria-current',String(a.id===ui.selected));
      if(a.kind==='region'){const thumb=document.createElement('canvas');thumb.width=40;thumb.height=40;thumb.setAttribute('aria-hidden','true');thumb.style.cssText='flex:none;width:40px;height:40px;background:#243647;border-radius:5px';btn.append(thumb);imageFor(a.texture).then(im=>{const r=a.rect_px;const c=thumb.getContext('2d'),scale=Math.min(40/r[2],40/r[3]);c.clearRect(0,0,40,40);c.drawImage(im,...r,(40-r[2]*scale)/2,(40-r[3]*scale)/2,r[2]*scale,r[3]*scale);}).catch(()=>{});}
      const label=document.createElement('span');label.className='item-label';const strong=document.createElement('strong');strong.textContent=metaName(a);const small=document.createElement('small');small.textContent=a.kind+' · '+(a.source||'pack');label.append(strong,small);btn.append(label);
      btn.addEventListener('click',()=>{selectAsset(a.id);refreshList();renderControlPanel();});list.append(btn);
    }
  }
  function renderControlPanel(){
    const a=library.get(ui.selected),controls=$('input-controls');controls.replaceChildren();
    $('preview-name').textContent=ui.isScene?'Composition':a?metaName(a):'Select an asset';
    $('show-composition').disabled=!scene.layers.length||ui.isScene;
    $('edit-composition-copy').disabled=ui.isScene||!editableScene(a);
    updateDriveAvailability();
    $('stage').dataset.interactive=String(!ui.isScene&&Interactions.canPoint(a));
    $('preview-details').textContent=a?'ID: '+a.id+' · '+a.kind+' · License: '+(a.license||'unspecified'): 'Select any asset in the list';
    renderDiscovery(a);
    if(!a||ui.isScene){$('stat-panel').hidden=true;return;}
    const statProfile=ensureStatRuntime();
    if(statProfile)bindStatsToPreview(statProfile);
    const presetInputs=Slots.resolve(a,ui.preset).inputs;
    const displayed=Inputs.reconcile(a,ui.controls,presetInputs);
    if(a.kind==='composition'&&(Object.keys(a.presets||{}).length||Object.keys(a.slots||{}).length)){
      if(Object.keys(a.presets||{}).length){
        const label=document.createElement('label');label.textContent='Preset';
        const select=document.createElement('select');
        select.dataset.preset='';
        select.add(new Option('Default options',''));
        for(const key of Object.keys(a.presets))select.add(new Option(key,key));
        select.value=ui.preset||'';
        select.onchange=()=>{ui.preset=select.value||null;ui.slots={};ui.controls={};renderControlPanel();setStatus('Loaded preset: '+(ui.preset||'default'));};
        label.append(select);controls.append(label);
      }
      const picker=VisualAtlasSlotPicker.create({asset:a,preset:ui.preset,overrides:ui.slots,getAsset:id=>library.get(id),onChange:(key,id)=>{ui.slots[key]=id;setStatus('Selected '+key+': '+metaName(library.get(id)));}});
      if(picker)controls.append(picker);
    }
    if(a.kind==='state_set'){
      const label=document.createElement('label');label.textContent='State';
      const select=document.createElement('select'),keys=Object.keys(a.states);
      for(const key of keys)select.add(new Option(key,key));
      select.value=ui.controls._state&&a.states[ui.controls._state]?ui.controls._state:a.default_state;
      const slider=document.createElement('input');slider.type='range';slider.min=0;slider.max=keys.length-1;slider.step=1;
      slider.value=keys.indexOf(select.value);
      const readout=document.createElement('output');readout.textContent=(Number(slider.value)+1)+' / '+keys.length;
      const apply=state=>{ui.controls._state=state;select.value=state;slider.value=keys.indexOf(state);readout.textContent=(Number(slider.value)+1)+' / '+keys.length;};
      select.onchange=()=>apply(select.value);slider.oninput=()=>apply(keys[Number(slider.value)]);
      label.append(select,slider,readout);controls.append(label);
    }
    for(const [key,def] of Object.entries(a.inputs||{})){
      const label=document.createElement('label');label.textContent=key;let input;
      const applyValue=value=>{
        ui.controls=Inputs.reconcile(a,{...ui.controls,[key]:value},presetInputs);
        updateStatFromPreview(key,ui.controls[key]);
        syncPreviewControls();
      };
      if(def.type==='boolean'){
        input=document.createElement('input');input.type='checkbox';input.checked=displayed[key];
        input.onchange=()=>applyValue(input.checked);
      }else if(def.type==='number'){
        const bound=Inputs.bounds(a,key,displayed);
        input=document.createElement('input');input.type='range';input.dataset.inputKey=key;
        input.min=bound.min;input.max=bound.max;input.step=bound.step;input.value=displayed[key];
        const readout=document.createElement('output');readout.textContent=input.value+' / '+bound.max;
        const computed=statProfile?.bindings?.find(b=>b.input===key&&statProfile.derived?.[b.stat]);
        if(computed){input.disabled=true;input.step='any';input.value=displayed[key];input.title='Computed from other stats; edit its sources in the Stat Lab';}
        else input.oninput=()=>applyValue(Number(input.value));
        label.append(readout);
      }else{
        input=document.createElement('select');
        for(const v of def.values||[])input.add(new Option(v,v));
        input.value=displayed[key];input.onchange=()=>applyValue(input.value);
      }
      input.dataset.inputKey=key;
      label.append(input);controls.append(label);
    }
    if(a.behavior){
      for(const event of Object.keys(a.behavior.on||{})){
        const btn=document.createElement('button');btn.type='button';btn.textContent='Send: '+event;btn.className='compact';
        btn.onclick=()=>{try{const previous={...ui.controls};const result=Interactions.dispatch(a,ui.controls,event);ui.controls=result.values;pullStatsFromPreview(previous);renderControlPanel();if(result.events.length)setStatus(result.events.map(e=>e.name+' '+JSON.stringify(e.values)).join(' · '));}catch(err){setStatus(err.message,true);}};
        controls.append(btn);
      }
      const output=document.createElement('div');output.id='interaction-outputs';output.className='helper';output.setAttribute('aria-live','polite');controls.append(output);
      renderOutputs();
    }
    renderStatPanel();
  }
  function renderOutputs(){
    const a=library.get(ui.selected),view=$('interaction-outputs');
    if(view&&a?.behavior){const vals=Interactions.outputValues(a,{...Slots.resolve(a,ui.preset).inputs,...ui.controls});view.textContent='Outputs: '+(Object.keys(vals).length?JSON.stringify(vals):'no exported values');}
  }


  function statOptions(){return [...statProfiles.values()].filter(p=>!ui.isScene&&p.asset===ui.selected);}
  function ensureStatRuntime(){
    const options=statOptions();
    const chosen=options.find(p=>p.id===activeStatId)||options[0];
    if(!chosen){statRuntime=null;activeStatId=null;return null;}
    if(!statRuntime||activeStatId!==chosen.id){activeStatId=chosen.id;statRuntime=Stats.create(chosen);}
    return chosen;
  }
  function bindStatsToPreview(profile){
    if(!statRuntime)return;
    const state=statRuntime.state();
    for(const b of profile.bindings)
      ui.controls[b.input]=Object.hasOwn(state.derived,b.stat)?state.derived[b.stat]:state.effective[b.stat];
  }
  function pullStatsFromPreview(previous={}){
    const profile=ensureStatRuntime();
    if(!profile)return;
    // Only actual user-driven changes mutate a base stat. An existing
    // effective/derived visual value is never fed back as a raw base value.
    for(const b of profile.bindings){
      if(profile.derived?.[b.stat])continue;
      const value=ui.controls[b.input];
      if(Number.isFinite(value)&&value!==previous[b.input])statRuntime.set(b.stat,value);
    }
    bindStatsToPreview(profile);updateStatReadouts();
  }
  function updateStatFromPreview(input,value){
    const profile=ensureStatRuntime();
    if(!profile||!Number.isFinite(value))return;
    for(const b of profile.bindings){
      if(b.input===input&&!profile.derived?.[b.stat])statRuntime.set(b.stat,value);
    }
    bindStatsToPreview(profile);updateStatReadouts();
  }
  function updateStatReadouts(){
    if(!statRuntime)return;
    const state=statRuntime.state();
    for(const input of $('stat-panel').querySelectorAll('input[data-stat]')){
      const key=input.dataset.stat;
      input.value=state.base[key];
      const output=$('stat-panel').querySelector('output[data-stat-value="'+key+'"]');
      if(output)output.textContent=state.base[key];
    }
    $('stat-effective-values').textContent='Effective: '+JSON.stringify(state.effective);
    $('stat-derived-values').textContent=Object.keys(state.derived).length?'Derived: '+JSON.stringify(state.derived):'No derived stats';
    $('stat-effects-status').textContent=state.effects.length
      ? 'Active effects: '+state.effects.map(e=>e.id+' ('+e.remaining_ms+' ms)').join(' · ')
      : 'No active effects';
  }
  function advanceStats(){
    const profile=ensureStatRuntime();
    if(!profile)return;
    const ms=Number($('stat-step-ms').value);
    const result=statRuntime.advance(ms);
    bindStatsToPreview(profile);syncPreviewControls();updateStatReadouts();
    setStatus('Advanced simulation '+ms+' ms'+(result.expired.length?' · expired: '+result.expired.join(', '):''));
  }
  function executeStatAction(action){
    const profile=ensureStatRuntime();
    if(!profile)return;
    const result=statRuntime.apply(action);
    if(!result.ok){setStatus(action+': '+result.reason,true);return;}
    const asset=library.get(ui.selected);
    for(const event of result.events.filter(e=>e.type==='visual_event')){
      const dispatched=Interactions.dispatch(asset,Inputs.reconcile(asset,ui.controls,Slots.resolve(asset,ui.preset).inputs),event.name);
      ui.controls=dispatched.values;
      ui.clock=0; // New animation state starts at its first authored frame.
    }
    bindStatsToPreview(profile);
    syncPreviewControls();
    updateStatReadouts();
    setStatus('Stat action '+action+' applied. '+JSON.stringify(result.values));
  }
  function renderStatPanel(){
    const panel=$('stat-panel'),select=$('stat-profile'),profile=ensureStatRuntime();
    panel.hidden=!profile;
    if(!profile)return;
    select.replaceChildren();
    for(const option of statOptions())select.add(new Option(option.name||option.id,option.id));
    select.value=profile.id;
    const stats=$('stat-values');stats.replaceChildren();
    for(const [key,d] of Object.entries(profile.stats)){
      const label=document.createElement('label');label.textContent=key+' ';
      const slider=document.createElement('input');slider.type='range';slider.dataset.stat=key;
      slider.min=d.min;slider.max=d.max;slider.step='any';slider.value=statRuntime.snapshot()[key];
      const out=document.createElement('output');out.dataset.statValue=key;out.textContent=slider.value;
      slider.oninput=()=>{
        statRuntime.set(key,Number(slider.value));
        bindStatsToPreview(profile);syncPreviewControls();updateStatReadouts();
      };
      label.append(slider,out);stats.append(label);
    }
    const actions=$('stat-actions');actions.replaceChildren();
    for(const key of Object.keys(profile.actions)){
      const button=document.createElement('button');button.type='button';button.className='compact';button.dataset.statAction=key;
      button.textContent=key.replaceAll('_',' ');
      button.onclick=()=>{try{executeStatAction(key)}catch(err){setStatus(err.message,true)}};
      actions.append(button);
    }
    updateStatReadouts();
  }
  function syncPreviewControls(){
    const a=library.get(ui.selected);if(!a)return;
    const values=Inputs.reconcile(a,ui.controls,Slots.resolve(a,ui.preset).inputs);
    ui.controls={...ui.controls,...values};
    for(const elem of $('input-controls').querySelectorAll('[data-input-key]')){
      const key=elem.dataset.inputKey,def=a.inputs?.[key];
      if(!def)continue;
      if(def.type==='number'){
        const bound=Inputs.bounds(a,key,values);
        elem.min=bound.min;elem.max=bound.max;elem.step=elem.disabled?'any':bound.step;elem.value=values[key];
        const output=elem.parentElement.querySelector('output');
        if(output)output.textContent=elem.value+' / '+bound.max;
      }else if(def.type==='boolean')elem.checked=values[key];
      else elem.value=values[key];
    }
    renderOutputs();
  }
  function pointerPoint(e,a){
    const canvas=$('stage'),rect=canvas.getBoundingClientRect();
    if(!rect.width||!rect.height)return null;
    const cw=range($('canvas-width').value,16,4096),ch=range($('canvas-height').value,16,4096);
    const geometry=sharedRenderer.geometryFor(a.id,new Set(),Inputs.reconcile(a,ui.controls,Slots.resolve(a,ui.preset).inputs),ui.preset,ui.slots);
    const factor=Math.min(cw/geometry.width,ch/geometry.height,3);
    return {
      x:((e.clientX-rect.left)/rect.width*cw-Math.max(0,(cw-geometry.width*factor)/2))/factor+geometry.minX,
      y:((e.clientY-rect.top)/rect.height*ch-Math.max(0,(ch-geometry.height*factor)/2))/factor+geometry.minY
    };
  }
  function applyPreviewPointer(e,drag){
    const a=library.get(ui.selected);
    if(ui.isScene||!Interactions.canPoint(a))return false;
    const action=Interactions.pointerTarget(a,pointerPoint(e,a),id=>sizeFor(id),drag);
    if(!action)return false;
    const previous={...ui.controls};
    const result=Interactions.dispatch(a,Inputs.reconcile(a,ui.controls,Slots.resolve(a,ui.preset).inputs),action.event,action.payload);
    ui.controls=result.values;pullStatsFromPreview(previous);syncPreviewControls();
    if(result.events.length)setStatus(result.events.map(event=>event.name+' '+JSON.stringify(event.values)).join(' · '));
    return true;
  }
  function availableProfiles(){
    return [...previewProfiles.values()].filter(p=>!ui.isScene&&p.asset===ui.selected);
  }
  function selectedProfile(){
    return previewProfiles.get($('test-drive-profile').value)||null;
  }
  function applyPreviewTargets(targets){
    const a=library.get(ui.selected);
    if(!a)return;
    for(const target of targets){
      if(target.state!==undefined){
        ui.controls._state=target.state;
        renderControlPanel();
        $('test-drive-status').textContent='State: '+target.state;
      }else if(target.event!==undefined){
        const r=Interactions.dispatch(a,Inputs.reconcile(a,ui.controls,Slots.resolve(a,ui.preset).inputs),target.event);
        ui.controls=r.values;syncPreviewControls();
        $('test-drive-status').textContent='Event: '+target.event;
      }
      ui.clock=0;
    }
  }
  function stopDrive(){
    if(driveDriver)applyPreviewTargets(driveDriver.reset());
    driveActive=false;driveDriver=null;gamepadHeld={};
    updateDriveAvailability();
  }
  function updateDriveAvailability(){
    const a=library.get(ui.selected),profiles=availableProfiles(),fallback=!ui.isScene&&Interactions.previewStates(a);
    const select=$('test-drive-profile'),previous=select.value;
    select.replaceChildren();
    for(const p of profiles)select.add(new Option(p.name||p.id,p.id));
    select.value=profiles.some(p=>p.id===previous)?previous:(profiles[0]?.id||'');
    $('test-drive-profile-label').hidden=!profiles.length;
    const available=Boolean(profiles.length||fallback),btn=$('test-drive'),info=$('test-drive-status');
    if(!available){driveActive=false;driveDriver=null;}
    btn.disabled=!available;btn.setAttribute('aria-pressed',String(driveActive));btn.textContent='Test drive: '+(driveActive?'On':'Off');
    const profile=profiles.find(p=>p.id===select.value);
    info.textContent=profile
      ? (driveActive?'Profile: '+(profile.name||profile.id):'Preview mapping: '+profile.bindings.map(b=>b.device==='keyboard'?b.code:'Pad '+b.button).join(' · '))
      : fallback?(driveActive?'←/A previous · →/D next · Space reset':'State audition: arrows/A/D to cycle'):'Select a stateful asset';
    $('stage').tabIndex=available?0:-1;
  }
  function drive(command){
    const a=library.get(ui.selected),profile=Interactions.previewStates(a);
    if(!driveActive||!profile)return;
    const step=Interactions.previewStep(a,ui.controls[profile.input]||profile.initial,command);
    if(!step)return;
    ui.controls[step.input]=step.value;ui.clock=0;
    if(step.input==='_state')renderControlPanel();else syncPreviewControls();
    $('test-drive-status').textContent='State: '+step.value;
  }
  function pollGamepad(){
    if(!driveActive||typeof navigator.getGamepads!=='function')return;
    let pad=null;try{pad=[...navigator.getGamepads()].find(Boolean);}catch{return;}
    const profile=selectedProfile();
    if(profile&&driveDriver){
      for(const b of profile.bindings.filter(b=>b.device==='gamepad_button'))
        applyPreviewTargets(driveDriver.input('gamepad_button',b.button,Boolean(pad?.buttons?.[b.button]?.pressed)));
      return;
    }
    const pressed=pad?{
      previous:Boolean(pad.buttons[14]?.pressed||pad.axes[0]<-.65),
      next:Boolean(pad.buttons[15]?.pressed||pad.axes[0]>.65),
      reset:Boolean(pad.buttons[0]?.pressed)
    }:{};
    for(const command of ['previous','next','reset']){
      if(pressed[command]&&!gamepadHeld[command])drive(command);
      gamepadHeld[command]=Boolean(pressed[command]);
    }
  }
  function showComposition(){
    ui.isScene=true;
    if(driveActive)stopDrive();
    $('layer-list').closest('details').open=true;
    layerInputs();refreshTimeline();renderControlPanel();
  }
  function addCompositionLayer(id){
    const asset=library.get(id);if(!asset)throw Error('Select an asset first.');
    const configured=!ui.isScene&&ui.selected===id;
    let preset=null,state=null,values={};
    if(configured){
      if(asset.kind==='composition')preset=Slots.layerPreset(asset,ui.preset,ui.slots);
      if(asset.kind==='state_set'&&Object.hasOwn(asset.states,ui.controls._state||''))state=ui.controls._state;
      const previewOnly=new Set([...statProfiles.values()].filter(p=>p.asset===id).flatMap(p=>p.bindings.map(b=>b.input)));
      const original=Slots.resolve(asset,ui.preset).inputs,next=Slots.resolve(asset,preset).inputs;
      const effective=Inputs.reconcile(asset,ui.controls,original);
      for(const [key,def] of Object.entries(asset.inputs||{}))
        if(!previewOnly.has(key)&&effective[key]!==next[key]&&Slots.accepts(def,effective[key]))values[key]=effective[key];
    }
    const [w,h]=sizeFor(id,new Set(),values,preset);
    scene.layers.push({asset:id,x:0,y:0,enabled:true,values,tracks:[],w:Math.min(w,2048),h:Math.min(h,2048),opacity:1,...(preset?{preset}:{}),...(state?{state}:{})});
    scene.selectedLayer=scene.layers.length-1;showComposition();
  }
  // Editable copies are deliberately limited to the exact simple scene
  // representation emitted by this Builder. More complex authored assets
  // can be added as nested layers without destroying their semantics.
  function editableScene(asset){
    if(asset?.kind!=='composition'||!asset.id.startsWith('smi.user.')||!asset.layers?.length)return null;
    const rootKeys=new Set(['id','kind','name','size_px','duration_ms','playback','layers','license','texture','source','ownerBag','sourcePack','sourceGroup','sourceLabel','pack']);
    const layerKeys=new Set(['id','asset','offset_px','size_px','opacity','tracks','state','input_values','preset']);
    const pair=(v,min,max)=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isInteger(n)&&n>=min&&n<=max);
    if(Object.keys(asset).some(k=>!rootKeys.has(k))||!pair(asset.size_px,16,4096)||!Number.isInteger(asset.duration_ms)||asset.duration_ms<100||asset.duration_ms>600000||!['loop','once','pingpong'].includes(asset.playback))return null;
    const layers=[];
    for(const l of asset.layers){
      const target=library.get(l.asset);
      if(Object.keys(l).some(k=>!layerKeys.has(k))||!target||!pair(l.offset_px,-4096,4096)||!pair(l.size_px,1,4096)||!Number.isFinite(l.opacity)||l.opacity<0||l.opacity>1)return null;
      if(l.preset&&(target.kind!=='composition'||!Object.hasOwn(target.presets||{},l.preset)))return null;
      if(l.state&&(target.kind!=='state_set'||!Object.hasOwn(target.states,l.state)))return null;
      if(Object.entries(l.input_values||{}).some(([k,v])=>!Slots.accepts(target.inputs?.[k],v)))return null;
      layers.push({asset:l.asset,x:l.offset_px[0],y:l.offset_px[1],w:l.size_px[0],h:l.size_px[1],opacity:l.opacity,enabled:true,values:structuredClone(l.input_values||{}),tracks:structuredClone(l.tracks||[]),...(l.state?{state:l.state}:{}),...(l.preset?{preset:l.preset}:{})});
    }
    return layers;
  }
  function editSceneCopy(){
    const a=library.get(ui.selected),layers=editableScene(a);
    if(!layers){setStatus('This asset must remain a nested composition; its authored semantics cannot be flattened into editable layers.',true);return;}
    if(scene.layers.length&&!window.confirm('Replace the current editable composition? Export it first if you need to keep it.'))return;
    scene.layers=layers;scene.selectedLayer=0;timeline.duration=a.duration_ms;timeline.playback=a.playback;
    $('composition-name').value=(metaName(a)+' copy').slice(0,80);
    $('canvas-width').value=a.size_px[0];$('canvas-height').value=a.size_px[1];$('duration-ms').value=timeline.duration;$('scene-playback').value=timeline.playback;
    ui.clock=0;ui.playing=false;$('play').textContent='Play';showComposition();setStatus('Opened an editable copy. The imported source remains unchanged.');
  }
  function layerInputs(){
    const container=$('layer-list');container.replaceChildren();
    if(!scene.layers.length){const msg=document.createElement('p');msg.className='helper';msg.textContent='No layers yet. Select an asset and click Add selected asset as layer.';container.append(msg);}
    scene.layers.forEach((l,i)=>{
      const el=document.createElement('div');el.className='layer-entry';if(i===scene.selectedLayer)el.classList.add('selected');
      const name=document.createElement('button');name.type='button';name.className='select-layer';name.textContent=(i+1)+'. '+metaName(library.get(l.asset)||{id:l.asset});
      name.title='Select this layer for timeline editing';name.onclick=()=>{scene.selectedLayer=i;ui.isScene=true;layerInputs();refreshTimeline();};el.append(name);
      const row=document.createElement('div');row.className='layer-row';
      const toggle=document.createElement('input');toggle.type='checkbox';toggle.checked=l.enabled;toggle.title='Visible';toggle.onchange=()=>{l.enabled=toggle.checked;ui.isScene=true};row.append(toggle);
      for(const key of ['x','y']){const input=document.createElement('input');input.type='number';input.value=l[key];input.title=key+' offset in pixels';input.onchange=()=>{l[key]=range(input.value,-4096,4096);ui.isScene=true};row.append(input);}
      const up=document.createElement('button');up.textContent='↑';up.title='Move up';up.onclick=()=>{if(i){[scene.layers[i-1],scene.layers[i]]=[l,scene.layers[i-1]];scene.selectedLayer=i-1;layerInputs();refreshTimeline();}};row.append(up);
      const down=document.createElement('button');down.textContent='↓';down.title='Move down';down.onclick=()=>{if(i<scene.layers.length-1){[scene.layers[i+1],scene.layers[i]]=[l,scene.layers[i+1]];scene.selectedLayer=i+1;layerInputs();refreshTimeline();}};row.append(down);
      const remove=document.createElement('button');remove.textContent='×';remove.title='Remove layer';remove.onclick=()=>{scene.layers.splice(i,1);scene.selectedLayer=Math.min(scene.selectedLayer,scene.layers.length-1);layerInputs();refreshTimeline()};row.append(remove);el.append(row);const sizing=document.createElement('div');sizing.className='layer-row';for(const key of ['w','h']){const label=document.createElement('label');label.textContent=key+' ';const input=document.createElement('input');input.type='number';input.min=1;input.max=4096;input.value=l[key];input.onchange=()=>{l[key]=range(input.value,1,4096);ui.isScene=true;};label.append(input);sizing.append(label);}const opacityLabel=document.createElement('label');opacityLabel.textContent='Opacity ';const opacity=document.createElement('input');opacity.type='range';opacity.min=0;opacity.max=1;opacity.step=.05;opacity.value=l.opacity;opacity.oninput=()=>{l.opacity=Number(opacity.value);ui.isScene=true;};opacityLabel.append(opacity);sizing.append(opacityLabel);el.append(sizing);const target=library.get(l.asset);if(target?.kind==='composition'&&Object.keys(target.presets||{}).length){const label=document.createElement('label');label.textContent='Layer preset';const select=document.createElement('select');select.dataset.layerPreset='';select.add(new Option('Authored default',''));for(const name of Object.keys(target.presets))select.add(new Option(name,name));select.value=l.preset||'';select.onchange=()=>{l.preset=select.value||null;l.values={};ui.isScene=true;layerInputs();renderControlPanel();};label.append(select);el.append(label);}if(target?.kind==='state_set'){const selector=document.createElement('select');for(const k of Object.keys(target.states))selector.add(new Option(k,k));selector.value=l.state||target.default_state;selector.onchange=()=>{l.state=selector.value;ui.isScene=true;};el.append(selector);}for(const [key,def] of Object.entries(target?.inputs||{})){const wrapper=document.createElement('label');wrapper.textContent=key+' ';let ctrl;if(def.type==='boolean'){ctrl=document.createElement('input');ctrl.type='checkbox';ctrl.checked=l.values[key]??Slots.resolve(target,l.preset).inputs[key];ctrl.onchange=()=>{l.values[key]=ctrl.checked;ui.isScene=true;};}else if(def.type==='number'){ctrl=document.createElement('input');ctrl.type='range';ctrl.min=def.min??0;ctrl.max=def.max??1;ctrl.step='0.01';ctrl.value=l.values[key]??Slots.resolve(target,l.preset).inputs[key];ctrl.oninput=()=>{l.values[key]=Number(ctrl.value);ui.isScene=true;};}else{ctrl=document.createElement('select');for(const v of def.values||[])ctrl.add(new Option(v,v));ctrl.value=l.values[key]??Slots.resolve(target,l.preset).inputs[key];ctrl.onchange=()=>{l.values[key]=ctrl.value;ui.isScene=true;};}wrapper.append(ctrl);el.append(wrapper);}container.append(el);
    });
  }
  async function renderAt(canvas,time,fullSize=false){
    const ctx=canvas.getContext('2d'),cw=range($('canvas-width').value,16,4096),ch=range($('canvas-height').value,16,4096);
    // The stage is capped for responsive preview, while export retains authored sizes.
    const scale=fullSize?1:Math.min(1,500/cw,400/ch),w=Math.max(1,Math.round(cw*scale)),h=Math.max(1,Math.round(ch*scale));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}ctx.clearRect(0,0,w,h);
    ctx.save();ctx.scale(scale,scale);
    try{
      if(ui.isScene&&scene.layers.length){for(const raw of scene.layers){if(!raw.enabled)continue;
        // Tracks describe additive X/Y displacement relative to the layer's base offset.
        // That matches composition manifests where offset_px and track motion are independent.
        const l=Timeline.layerAt({...raw,x:0,y:0},time,timeline.duration,timeline.playback),[ww,hh]=sizeFor(l.asset,new Set(),l.values,l.preset);
        const px=raw.x+(l.x||0),py=raw.y+(l.y||0);
        ctx.save();ctx.globalAlpha*=l.opacity??1;
        const lw=(l.w||ww)*(l.scale_x??1),lh=(l.h||hh)*(l.scale_y??1);
        if(l.rotation_deg){const cx=px+lw/2,cy=py+lh/2;ctx.translate(cx,cy);ctx.rotate(l.rotation_deg*Math.PI/180);ctx.translate(-cx,-cy);}
        try{await drawAsset(l.asset,ctx,px,py,lw,lh,time,l.values||{},l.state||null,new Set(),null,l.preset||null);}finally{ctx.restore();}}}
      else if(ui.selected){const [aw,ah]=sizeFor(ui.selected,new Set(),ui.controls,ui.preset,ui.slots),factor=Math.min(cw/aw,ch/ah,3);await drawAsset(ui.selected,ctx,Math.max(0,(cw-aw*factor)/2),Math.max(0,(ch-ah*factor)/2),aw*factor,ah*factor,time,ui.controls,ui.controls._state||null,new Set(),ui.slots,ui.preset);}
    }catch(e){setStatus(e.message,true);}finally{ctx.restore();}
  }
  async function renderFrame(){await renderAt($('stage'),ui.clock,false);}
  let rendering=false,visible=initialVisible,frameId=0;
  function scheduleFrame(){if(visible&&!frameId&&!rendering)frameId=requestAnimationFrame(tick);}
  async function tick(now){
    frameId=0;if(!visible)return;
    rendering=true;
    try{
      if(ui.last&&ui.playing)ui.clock+=(now-ui.last)*ui.speed;
      ui.last=now;updatePlayhead();pollGamepad();await renderFrame();
    }finally{rendering=false;scheduleFrame();}
  }
  function setVisible(next){
    if(visible===Boolean(next))return;
    visible=Boolean(next);ui.last=0;
    if(!visible){if(frameId)cancelAnimationFrame(frameId);frameId=0;if(driveActive)stopDrive();}
    else scheduleFrame();
  }
  function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);}
  function dependencies(id,closure=new Set()){
    return Collections.dependencyClosure([id],key=>library.get(key),Slots.refs,closure);
  }
  async function exportPack(){
    const hasLayers=ui.isScene&&scene.layers.length>0,selected=ui.selected;
    if(!hasLayers&&!selected)throw Error('Select an asset or add layers before exporting');
    const selectedIds=hasLayers?scene.layers.filter(l=>l.enabled).map(l=>l.asset):[selected];
    if(!selectedIds.length)throw Error('All composition layers are hidden');
    const all=selectedIds.reduce((closure,id)=>dependencies(id,closure),new Set());
    let rootId=selected;
    const assets=[...all].map(id=>structuredClone(library.get(id)));
    if(hasLayers){rootId='smi.user.'+slug($('composition-name').value)+'.composition';if(all.has(rootId))throw Error('Composition ID conflicts with existing asset ID');
      assets.push({id:rootId,name:$('composition-name').value||'My Visual Asset',kind:'composition',size_px:[range($('canvas-width').value,16,4096),range($('canvas-height').value,16,4096)],duration_ms:timeline.duration,playback:timeline.playback,layers:scene.layers.filter(l=>l.enabled).map((l,i)=>({id:'layer-'+i,asset:l.asset,offset_px:[l.x,l.y],size_px:[l.w,l.h],opacity:l.opacity,...(l.tracks?.length?{tracks:structuredClone(l.tracks)}:{}),...(Object.keys(l.values||{}).length?{input_values:l.values}:{}),...(l.state?{state:l.state}:{}),...(l.preset?{preset:l.preset}:{})}))});
    }
    if(!hasLayers&&selected){
      const root=assets.find(a=>a.id===selected);
      if(root?.kind==='composition'&&(root.slots||root.presets)){
        const chosen=Slots.resolve(root,ui.preset,ui.slots);
        const previewOnly=new Set([...statProfiles.values()].filter(p=>p.asset===selected).flatMap(p=>p.bindings.map(b=>b.input)));
        const authoredInputs=Object.fromEntries(Object.entries(ui.controls).filter(([k])=>k!=='_state'&&!previewOnly.has(k)));
        if(Object.keys(ui.slots).length||Object.keys(authoredInputs).length){
          const inputs={...chosen.inputs,...authoredInputs};
          root.presets={...(root.presets||{}),'Exported Selection':{slots:chosen.slots,inputs}};
          root.default_preset='Exported Selection';
        }else if(ui.preset)root.default_preset=ui.preset;
      }
    }
    const chosenConcepts=[...new Set(assets.map(a=>a.concept_id))].map(id=>concepts.get(id)).filter(Boolean);
    const chosenNarrative=Collections.selectNarrativeProfiles(chosenConcepts,[...narrativeProfiles.values()]);
    const noticeBags=new Set([...assets.flatMap(a=>[a.ownerBag,concepts.get(a.concept_id)?.ownerBag]),...chosenNarrative.map(p=>narrativeProfiles.get(p.id)?.ownerBag)].filter(Boolean));
    const zip=new JSZip();
    const out=await Collections.writeSelection(zip,{
      assets,rootId,packId:'smi.user.'+slug($('composition-name').value),
      getInterfaces:a=>interfaces.get(a.ownerBag||a.source)||{},
      previewProfiles:[...previewProfiles.values()],statProfiles:[...statProfiles.values()],concepts:[...concepts.values()],narrativeProfiles:[...narrativeProfiles.values()],maxEntry:MAX_ENTRY,
      sourceNotices:[...noticeBags].flatMap(id=>bags.get(id)?.notices||[]),
      getTexture:async key=>{
        const t=textures.get(key);if(!t)throw Error('Missing texture '+key);
        let blob=t.blob;if(!blob){const response=await fetch(t.src);if(!response.ok)throw Error('Cannot fetch texture '+key);blob=await response.blob();}
        const img=await imageFor(key);return {path:t.path,blob,width_px:img.naturalWidth,height_px:img.naturalHeight};
      },
      licenseText:async()=>{const response=await fetch('LICENSE');return response.ok?response.text():null;}
    });
    const data=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:5}});
    download(data,slug($('composition-name').value)+'.zip');setStatus('Exported '+assets.length+' assets and '+Object.keys(out.textures).length+' textures. No files were uploaded.');
  }
  function updatePlayhead(){
    const time=Timeline.timelineTime(ui.clock,timeline.duration,timeline.playback);
    $('time-display').textContent=(time/1000).toFixed(2)+'s / '+(timeline.duration/1000).toFixed(2)+'s';
    $('playhead').max=timeline.duration;
    if(root.activeElement!==$('playhead'))$('playhead').value=Math.round(time);
  }
  function refreshTimeline(){
    updatePlayhead();const container=$('keyframe-lanes');container.replaceChildren();
    for(const [index,l] of scene.layers.entries())for(const track of l.tracks||[]){
      const lane=document.createElement('div');lane.className='keyframe-lane';
      const label=document.createElement('span');label.className='name';label.textContent=(index+1)+': '+track.property;
      const rail=document.createElement('div');rail.className='keyframe-track';
      for(const key of track.keyframes){const dot=document.createElement('span');dot.className='keyframe-dot';dot.style.left=(Math.min(100,key.time_ms/timeline.duration*100))+'%';dot.title=key.time_ms+'ms = '+key.value;rail.append(dot);}
      lane.append(label,rail);container.append(lane);
    }
    if(!container.childElementCount){const help=document.createElement('span');help.className='helper';help.textContent='No keyframes yet. Select a layer and set the first keyframe.';container.append(help);}
  }
  function editKeyframe(remove){
    const l=scene.layers[scene.selectedLayer];if(!l){setStatus('Select a composition layer before editing keyframes.',true);return;}
    const property=keyframeProp(),now=Math.round(Number($('playhead').value)/10)*10;
    const value=Number($('keyframe-value').value),easing=$('keyframe-easing').value;
    if(!Number.isFinite(value)){setStatus('Keyframe value must be a number.',true);return;}
    l.tracks=l.tracks||[];let track=l.tracks.find(t=>t.property===property);
    if(!track&&!remove){track={property,keyframes:[]};l.tracks.push(track);}
    if(!track){setStatus('No keyframe found on this track.',true);return;}
    const old=track.keyframes.map(x=>({...x}));
    if(remove){track.keyframes=track.keyframes.filter(k=>k.time_ms!==now);}else{
      const key={time_ms:now,value,easing};const index=track.keyframes.findIndex(k=>k.time_ms===now);
      if(index>=0)track.keyframes[index]=key;else track.keyframes.push(key);
      track.keyframes.sort((a,b)=>a.time_ms-b.time_ms);
    }
    if(!track.keyframes.length)l.tracks=l.tracks.filter(t=>t!==track);
    const errors=Timeline.validateTracks(l.tracks,timeline.duration,[],'scene layer');
    if(errors.length){track.keyframes=old;if(!old.length)l.tracks=l.tracks.filter(t=>t!==track);setStatus(errors[0],true);refreshTimeline();return;}
    ui.isScene=true;refreshTimeline();setStatus(remove?'Keyframe removed.':'Keyframe saved at '+now+' ms.');
  }
  async function canvasBlob(canvas){
    return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PNG export failed')),'image/png'));
  }
  async function exportFrames(){
    if(!(scene.layers.length||ui.selected))throw Error('Select an asset or compose layers before exporting frames.');
    const width=Math.floor(range($('canvas-width').value,16,4096)),height=Math.floor(range($('canvas-height').value,16,4096));
    const frames=Math.ceil(timeline.duration/1000*timeline.exportFps);
    if(frames>LIMIT_FRAMES)throw Error('Maximum '+LIMIT_FRAMES+' frames per export. Shorten the timeline or reduce FPS.');
    if(frames*width*height>35000000)throw Error('Export exceeds 35 million output pixels. Reduce size, duration, or FPS.');
    const canvas=document.createElement('canvas'),zip=new JSZip();let total=0;
    const times=[];
    for(let i=0;i<frames;i++){
      const at=i*1000/timeline.exportFps;times.push(Math.round(at));
      await renderAt(canvas,at,true);
      const blob=await canvasBlob(canvas);
      total+=blob.size;if(total>MAX_BYTES)throw Error('PNG sequence exceeds 120 MB limit.');
      zip.file('frames/'+String(i).padStart(4,'0')+'.png',blob);
      if(i%6===0)setStatus('Rendering frame '+(i+1)+' / '+frames);
    }
    zip.file('frames.json',JSON.stringify({schema:'smi-rendered-frames/1',name:$('composition-name').value||'Visual Asset',fps:timeline.exportFps,duration_ms:timeline.duration,playback:timeline.playback,frame_count:frames,size_px:[width,height],times_ms:times,license_note:'See SOURCE-NOTICES.txt in portable manifest export for asset licensing details.'},null,2)+'\n');
    zip.file('README.txt','Rendered PNG frames generated locally by Superior MI Visual Atlas.\nCheck original asset licenses before redistribution.\n');
    const roots=scene.layers.length&&ui.isScene?scene.layers.filter(l=>l.enabled).map(l=>l.asset):[ui.selected].filter(Boolean);
    const used=roots.reduce((closure,id)=>dependencies(id,closure),new Set());
    zip.file('SOURCE-NOTICES.txt','Original asset licenses still apply to flattened frames.\n'+[...used].map(id=>id+' : '+(library.get(id)?.license||'UNSPECIFIED')).join('\n')+'\n');
    const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:4}});
    download(blob,slug($('composition-name').value)+'-frames.zip');setStatus('Exported '+frames+' PNG frames at '+timeline.exportFps+' FPS.');
  }
  function wire(){
    $('stat-profile').addEventListener('change',()=>{activeStatId=$('stat-profile').value;statRuntime=null;renderControlPanel();});
    $('stat-advance').addEventListener('click',()=>{try{advanceStats()}catch(err){setStatus(err.message,true)}});
    $('stat-reset').addEventListener('click',()=>{const p=ensureStatRuntime();if(!p)return;statRuntime.reset();bindStatsToPreview(p);syncPreviewControls();updateStatReadouts();setStatus('Restored stat defaults for '+p.id);});
    $('upload').addEventListener('change',async e=>{try{const files=[...e.target.files];for(const f of files.filter(f=>/\.zip$/i.test(f.name)))await importZip(f);const others=files.filter(f=>!/\.zip$/i.test(f.name));if(others.length)await importFiles(others);$('import-info').textContent=imports.size+' local files/packs loaded';}catch(err){setStatus(err.message,true)}finally{e.target.value='';}});
    // Examples are published entries, not hardcoded private fixture downloads.
    $('public-example').addEventListener('change',()=>{$('open-collection').disabled=!$('public-example').value;});
    $('open-collection').addEventListener('click',async()=>{
      const picker=$('public-example'),button=$('open-collection'),requested=picker.value;
      if(!requested)return;
      picker.disabled=button.disabled=true;
      try{await restored;await openPublished(requested);}catch(e){setStatus(e.message,true);}
      finally{picker.disabled=false;button.disabled=!picker.value;}
    });
    $('clear-imports').addEventListener('click',()=>mutateRegistry(async()=>{for(const id of [...bags.keys()])await releaseBag(id);for(const [id,a] of library)if(a.source!=='Official Icon Atlas')library.delete(id);for(const [key,t] of textures)if(!key.startsWith('official:')){if(t.image?.src?.startsWith('blob:'))URL.revokeObjectURL(t.image.src);textures.delete(key);}imports.clear();interfaces.clear();previewProfiles.clear();statProfiles.clear();concepts.clear();narrativeProfiles.clear();driveDriver=null;activeStatId=null;statRuntime=null;try{await BagStore.clear();}catch{}$('import-info').textContent='Built-in Icon Atlas loaded automatically';bagScope=null;bagGroup='';scene.layers=[];scene.selectedLayer=-1;selectAsset(null);layerInputs();refreshTimeline();renderControlPanel();refreshList();renderBag();setStatus('All private bag imports cleared. Public icons remain.');}));
    $('bag-show-all').addEventListener('click',()=>{bagScope=null;bagGroup='';renderBag();refreshList();});
    $('bag-group').addEventListener('change',()=>{bagGroup=$('bag-group').value;refreshList();});
    $('save-bag').addEventListener('change',()=>{try{localStorage.setItem(bagPersistenceKey,$('save-bag').checked?'yes':'no');}catch{} if($('save-bag').checked)setStatus('Future ZIP imports will be saved on this device. Existing session ZIPs remain session-only.');else setStatus('Future ZIP imports will stay in this browser session only. Existing stored ZIPs can be removed from My Bag.');});
    const drop=$('bag-drop');
    function entering(e){e.preventDefault();drop.classList.add('drag-active');}
    function leaving(e){e.preventDefault();drop.classList.remove('drag-active');}
    drop.addEventListener('dragover',entering);drop.addEventListener('dragenter',entering);drop.addEventListener('dragleave',leaving);
    drop.addEventListener('drop',async e=>{leaving(e);const files=[...e.dataTransfer.files].filter(f=>/\.zip$/i.test(f.name));if(!files.length){setStatus('Drop .zip files containing one or more Visual Atlas pack manifests.',true);return;}for(const f of files){try{await importZip(f);}catch(err){setStatus(f.name+': '+err.message,true);}}});

    let searchDebounce;for(const id of ['asset-search','asset-kind'])$(id).addEventListener('input',()=>{clearTimeout(searchDebounce);searchDebounce=setTimeout(refreshList,80)});
    $('asset-more').addEventListener('click',()=>{listLimit+=110;refreshList();});
    const canvas=$('stage');let heldPointer=null;
    canvas.addEventListener('pointerdown',e=>{try{if(applyPreviewPointer(e,false)){e.preventDefault();heldPointer=e.pointerId;canvas.setPointerCapture(e.pointerId);}}catch(err){setStatus(err.message,true)}});
    canvas.addEventListener('pointermove',e=>{if(heldPointer!==e.pointerId)return;try{applyPreviewPointer(e,true)}catch(err){setStatus(err.message,true)}});
    for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{if(heldPointer===e.pointerId)heldPointer=null;});
    $('test-drive-profile').addEventListener('change',()=>stopDrive());
    $('test-drive').addEventListener('click',()=>{
      if(driveActive){stopDrive();return;}
      if(!availableProfiles().length&&!Interactions.previewStates(library.get(ui.selected)))return;
      driveActive=true;gamepadHeld={};
      const profile=selectedProfile();driveDriver=profile?Interactions.createPreviewDriver(profile):null;
      updateDriveAvailability();canvas.focus();
    });
    canvas.addEventListener('keydown',e=>{
      if(!driveActive)return;
      if(e.code==='Escape'){e.preventDefault();stopDrive();return;}
      const profile=selectedProfile();
      if(profile&&driveDriver){
        if(profile.bindings.some(b=>b.device==='keyboard'&&b.code===e.code)){
          e.preventDefault();if(!e.repeat)applyPreviewTargets(driveDriver.input('keyboard',e.code,true));
        }
        return;
      }
      if(e.repeat)return;
      const command=({'ArrowLeft':'previous','KeyA':'previous','ArrowRight':'next','KeyD':'next','Space':'reset'})[e.code];
      if(command){e.preventDefault();drive(command);}
    });
    canvas.addEventListener('keyup',e=>{
      if(!driveActive||!driveDriver)return;
      const profile=selectedProfile();
      if(profile?.bindings.some(b=>b.device==='keyboard'&&b.code===e.code)){
        e.preventDefault();applyPreviewTargets(driveDriver.input('keyboard',e.code,false));
      }
    });
    canvas.addEventListener('blur',e=>{if(driveActive&&e.relatedTarget!==$('test-drive')&&e.relatedTarget!==$('test-drive-profile'))stopDrive();});
    $('add-layer').addEventListener('click',()=>{try{addCompositionLayer(ui.selected);}catch(error){setStatus(error.message,true);}});
    $('show-composition').addEventListener('click',showComposition);
    $('edit-composition-copy').addEventListener('click',editSceneCopy);
    $('play').addEventListener('click',()=>{ui.playing=!ui.playing;$('play').textContent=ui.playing?'Pause':'Play';});
    $('step').addEventListener('click',()=>{ui.clock+=1000/12;ui.playing=false;$('play').textContent='Play';});
    $('speed').addEventListener('change',()=>{ui.speed=Number($('speed').value)||1;});
    $('export').addEventListener('click',async()=>{try{await exportPack()}catch(e){setStatus(e.message,true)}});
    $('export-frames').addEventListener('click',async()=>{const button=$('export-frames');button.disabled=true;try{await exportFrames()}catch(e){setStatus(e.message,true)}finally{button.disabled=false}});
    $('duration-ms').addEventListener('change',()=>{timeline.duration=Math.floor(range($('duration-ms').value,100,600000));$('duration-ms').value=timeline.duration;ui.clock=Math.min(ui.clock,timeline.duration);refreshTimeline()});
    $('scene-playback').addEventListener('change',()=>{timeline.playback=$('scene-playback').value;refreshTimeline()});
    $('export-fps').addEventListener('change',()=>{timeline.exportFps=Math.floor(range($('export-fps').value,1,60));$('export-fps').value=timeline.exportFps});
    $('playhead').addEventListener('input',()=>{ui.clock=Number($('playhead').value);ui.playing=false;$('play').textContent='Play';updatePlayhead();});
    $('add-keyframe').addEventListener('click',()=>editKeyframe(false));
    $('remove-keyframe').addEventListener('click',()=>editKeyframe(true));
    $('export-png').addEventListener('click',()=>{const canvas=$('stage');canvas.toBlob(blob=>{if(blob)download(blob,slug($('composition-name').value)+'-preview.png');else setStatus('PNG export unavailable',true);},'image/png');});
    $('copy-prompt').addEventListener('click',async()=>{const prompt='Read '+AI_URL+'; follow its short checklist and open only the relevant recipe from ai/INDEX.md. Faithfully reconstruct my creative request as a working brief without losing constraints; use the working example, make real source artwork and manifests, measure/repack the actual pixels, run the validator plus pixel/visual checks and one request-specific acceptance test. Return one complete ZIP and a truthful QA receipt. My request:';try{await navigator.clipboard.writeText(prompt);setStatus('Copied AI creation instructions and guide link.')}catch{setStatus('Copy unavailable. Open the AI workflow guide and copy the instructions.',true)}});
  }
  addOfficialIcons();
  try{$('save-bag').checked=localStorage.getItem(bagPersistenceKey)==='yes';}catch{}
  wire();renderBag();refreshList();renderControlPanel();layerInputs();refreshTimeline();scheduleFrame();const restored=restoreBag();
  // One allowlisted entrypoint for manual selection and public deep links.
  let publicPacks=[],publicQueue=Promise.resolve();
  function openPublished(requested,desired=null,expectedDigest=null,compose=false){
    const job=publicQueue.then(async()=>{
      const pack=/^[a-z0-9-]+\.zip$/.test(requested)&&publicPacks.find(p=>p.zip==='demo/'+requested);
      if(!pack||expectedDigest&&pack.archive_sha256!==expectedDigest)throw Error('Unknown, outdated or unpublished collection');
      let bag=desired&&[...bags.values()].find(b=>b.discovery?.digest===pack.archive_sha256&&b.assetIds.includes(desired));
      if(!bag){
        const blob=await VisualAtlasZip.fetchVerifiedArchive(VisualAtlasZip.packLocator(pack),{base:location.href});
        bag=await importZip(new File([blob],requested,{type:'application/zip'}));
      }else openBag(bag.id);
      if(desired){
        if(!bag.assetIds.includes(desired))throw Error('Asset not found in approved collection');
        selectAsset(desired);refreshList();renderControlPanel();
      }
      if(compose){addCompositionLayer(desired);setStatus('Added '+desired+' to the composition. All files stay local to your browser.');}
      else setStatus('Opened '+(desired||requested)+' from Browse. All files stay local to your browser.');
    });
    publicQueue=job.catch(()=>{});return job;
  }
  const ready=(async()=>{
    const requested=deepLink?new URLSearchParams(location.search).get('example'):null;
    const select=$('public-example');
    try{
      let data,bytes;
      if(catalog){({data,bytes}=catalog);}
      else{
        const response=await fetch('public-catalog.json');if(!response.ok)throw Error('Published asset catalog unavailable');
        bytes=await response.arrayBuffer();data=JSON.parse(new TextDecoder().decode(bytes));
      }
      if(data.schema!=='smi-public-catalog/1')throw Error('Unsupported public catalog');
      await preparePublicDiscovery(data,bytes);renderDiscovery(library.get(ui.selected));
      publicPacks=(data.packs||[]).filter(p=>/^demo\/[a-z0-9-]+\.zip$/.test(p.zip||''));
      for(const pack of publicPacks)select.add(new Option(pack.name||pack.id,pack.zip.split('/').at(-1)));
      if(requested){await restored;await openPublished(requested,new URLSearchParams(location.search).get('asset'));}
      return true;
    }catch(e){setStatus('Could not load published collections: '+e.message,true);return false;}
  })();
  async function acceptPublished({filename,id,archive_sha256},compose=false){
    if(typeof id!=='string'||!id||!/^[a-f0-9]{64}$/.test(archive_sha256||''))throw Error('Exact published asset identity required');
    if(!await ready)throw Error('Published collections unavailable');
    await restored;await openPublished(filename,id,archive_sha256,compose);
  }
  const api=Object.freeze({
    setVisible,
    openAsset:asset=>acceptPublished(asset),
    addAsset:asset=>acceptPublished(asset,true)
  });
  mounted.set(root,api);return api;
  }
  window.VisualAtlasBuilder=Object.freeze({mount});
  if(document.getElementById('tool-main'))mount();
})();
