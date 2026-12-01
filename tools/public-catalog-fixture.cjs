'use strict';
// Integration evidence from the exact catalog bytes, never invented pins.
// CLI inputs are operator-controlled local files; not exposed as MCP arguments.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {createPublicCatalog}=require('./public-catalog.cjs');
function createFixture(bytes,expectedDigest){
  const api=createPublicCatalog(bytes);
  if(expectedDigest!==undefined){
    if(!/^[a-f0-9]{64}$/.test(expectedDigest)||api.catalog_sha256!==expectedDigest)throw Error('Catalog SHA-256 mismatch');
  }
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
module.exports={createFixture};
