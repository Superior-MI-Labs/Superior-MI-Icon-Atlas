'use strict';
// Integration evidence from the exact catalog bytes, never invented pins.
// CLI inputs are operator-controlled local files; not exposed as MCP arguments.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {createPublicCatalog}=require('./public-catalog.cjs');
// Named real-public woodland/inn acceptance subjects shared with the consumer
// regression. These are test anchors, not a second asset catalog or scene.
const WORLDS_PILOT=Object.freeze([
  Object.freeze({name:'meadow',id:'smi.material.gflow.fc1381de',role:'surface'}),
  Object.freeze({name:'trail',id:'smi.material.gflow.ede18f97',role:'surface'}),
  Object.freeze({name:'tree',id:'smi.world.fantasy.recovered.trees-20261125.painted-broadleaf-tree',role:'sprite'}),
  Object.freeze({name:'chest',id:'smi.world.fantasy.recovered.chests-20261125.weathered-wood-chest',role:'sprite'})
]);
function assertPilotMetadata(subject,info){
  assert.equal(info.item.ref.kind,'asset');
  assert.equal(info.item.ref.id,subject.id);
  assert.equal(info.item.kind,'region');
  assert.equal(info.item.license,'CC0-1.0');
  if(subject.role==='surface'){
    const m=info.material;
    assert.equal(m?.schema,'smi-surface-material/1');
    assert.equal(m.role,'surface');
    assert.equal(m.channels.base_color,'self');
    assert.ok(Array.isArray(m.suggested_coverage_m)&&m.suggested_coverage_m.length===2&&m.suggested_coverage_m.every(v=>Number.isFinite(v)&&v>0));
    assert.ok(typeof m.seam_screen?.screening==='string','Missing seam screening evidence');
  }else{
    assert.equal(info.material,null);
    assert.ok(Number.isFinite(info.spatial?.height_ft)&&info.spatial.height_ft>0);
  }
}
function createFixture(bytes,expectedDigest){
  // Evidence must always be bound to an independently supplied fingerprint.
  const api=createPublicCatalog(bytes,{expectedCatalogSha256:expectedDigest});
  const cases=[];
  function run(name,operation,input){
    // Fixed test operations only, not a tool dispatcher.
    const output=({search:api.search,inspect:api.inspect,compatibility:api.compatibility,relationships:api.relationships})[operation](input);
    assert.equal(output.catalog_sha256,api.catalog_sha256);
    cases.push({name,operation,input,output});return output;
  }
  const manaId='smi.hud.royalforge02.bar.fill.mana';
  const mana=run('mana-search','search',{query:manaId,limit:1}).items[0];
  assert.equal(mana.ref.id,manaId);
  run('mana-inspect','inspect',mana.ref);
  const matches=run('mana-compatibility','compatibility',{direction:'subject',ref:mana.ref,limit:4});
  const offer=matches.result.groups.compatible.matches.find(m=>m.offer.offer_id==='fill');
  assert.ok(offer,'Missing authored fill offer');
  const reverse=run('meter-fill-targets','compatibility',{direction:'offer',ref:offer.offer,target_kind:'asset',limit:12});
  assert.ok(reverse.result.groups.compatible.matches.some(m=>m.subject.id===manaId));
  const fern=run('fern-search','search',{query:'smi.world.fantasy.woodland.seasonal-fern-20261125a.states',limit:1}).items[0];
  assert.equal(fern.ref.id,'smi.world.fantasy.woodland.seasonal-fern-20261125a.states');
  const graph=run('fern-relationships','relationships',{ref:fern.ref,depth:2,limit:12});
  assert.ok(graph.result.nodes.length<=12&&graph.result.nodes.some(n=>n.ref.id.endsWith('.winter')));
  for(const subject of WORLDS_PILOT){
    const prefix='worlds-'+subject.name;
    const hit=run(prefix+'-search','search',{query:subject.id,limit:1}).items[0];
    assert.equal(hit?.ref.id,subject.id);
    assertPilotMetadata(subject,run(prefix+'-inspect','inspect',hit.ref));
  }
  const stale={...mana.ref,archive_sha256:'0'.repeat(64)};
  assert.throws(()=>api.inspect(stale),/Unknown exact/);
  return {schema:'smi-public-catalog-parity/1',catalog_sha256:api.catalog_sha256,cases,
    negative:[{name:'stale-archive',operation:'inspect',input:stale,expected:'reject'},
      {name:'oversized-limit',operation:'search',input:{query:'fern',limit:31},expected:'reject'},
      {name:'unexpected-url',operation:'search',input:{query:'fern',url:'https://example.invalid'},expected:'reject'}]};
}
if(require.main===module){
  const [file,expected,...extra]=process.argv.slice(2);
  if(!file||!expected||extra.length)throw Error('Usage: node tools/public-catalog-fixture.cjs CATALOG_JSON EXPECTED_SHA256');
  process.stdout.write(JSON.stringify(createFixture(readFileSync(file),expected),null,2)+'\n');
}
module.exports={createFixture,WORLDS_PILOT,assertPilotMetadata};
