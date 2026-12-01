'use strict';
// Exercise public discovery -> exact pin -> verified archive -> member identity
// with the real generated site, using the same core that downstream hosts use.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const Zip=require('../web/zip-core.js'),Collections=require('../web/collection-core.js');
const JSZip=require('../web/vendor/jszip.min.js');
const {createPublicCatalog}=require('../tools/public-catalog.cjs');
const {WORLDS_PILOT,assertPilotMetadata}=require('../tools/public-catalog-fixture.cjs');
const site=path.join(__dirname,'../site'),bytes=fs.readFileSync(path.join(site,'public-catalog.json'));
const raw=JSON.parse(bytes),api=createPublicCatalog(bytes,{expectedCatalogSha256:createHash('sha256').update(bytes).digest('hex')});
const base='https://atlas.test/catalog/public-catalog.json';
const hash=async blob=>createHash('sha256').update(Buffer.from(await blob.arrayBuffer())).digest('hex');
const loader={loadAsync:async(file,opts)=>JSZip.loadAsync(Buffer.from(await file.arrayBuffer()),opts)};
const fetcher=async url=>{
  const u=new URL(url);
  assert.equal(u.origin,'https://atlas.test');
  const relative=u.pathname.replace(/^\/catalog\//,'');
  assert.match(relative,/^archives\/sha256\/[a-f0-9]{64}\.zip$/);
  return new Response(fs.readFileSync(path.join(site,relative)));
};
const options={base,fetcher,hash,JSZip:loader,Collections};
const current=a=>!a.legacy&&a.discovery!=='hidden';
const supportedRegion=a=>current(a)&&a.kind==='region';
(async()=>{
  // Choose real authored entries, not synthetic scale or material semantics.
  const material=raw.assets.find(a=>supportedRegion(a)&&a.material?.role==='surface'&&a.material.channels?.base_color==='self'&&a.material.suggested_coverage_m?.length===2);
  const sprite=raw.assets.find(a=>supportedRegion(a)&&!a.material&&Number.isFinite(a.spatial?.height_ft)&&a.spatial.height_ft>0);
  assert.ok(material,'No authored surface candidate');
  assert.ok(sprite,'No authored spatial sprite candidate');
  const named=WORLDS_PILOT.map(subject=>{
    const entry=raw.assets.find(a=>a.id===subject.id);
    assert.ok(entry&&supportedRegion(entry),'Missing real Worlds pilot asset '+subject.id);
    return entry;
  });
  for(const entry of new Map([material,sprite,...named].map(a=>[a.id,a])).values()){
    const hit=api.search({query:entry.id,limit:1}).items[0];
    assert.equal(hit.ref.id,entry.id);
    const inspect=api.inspect(hit.ref);
    assert.equal(inspect.catalog_sha256,api.catalog_sha256);
    const locator=Zip.referenceLocator(raw,hit.ref);
    assert.equal(locator.archive_sha256,hit.ref.archive_sha256);
    assert.equal(locator.path,hit.archive.path);
    const result=await Zip.readPublishedReference(locator,options);
    assert.equal(result.value.id,entry.id);
    assert.equal(result.value.kind,'region');
    assert.equal(result.value.license,entry.license);
    const t=result.resolved.pack.textures[result.value.texture];
    assert.ok(t&&result.zip.file(t.path),'Texture not in exact archive');
    const subject=WORLDS_PILOT.find(s=>s.id===entry.id);
    if(subject)assertPilotMetadata(subject,inspect);
    if(entry.material){
      assert.deepEqual(result.value.material,inspect.material);
      assert.deepEqual(result.value.material.suggested_coverage_m,entry.material.suggested_coverage_m);
      assert.deepEqual(result.value.material.seam_screen,entry.material.seam_screen);
    }else{
      assert.deepEqual(result.value.spatial,inspect.spatial);
      assert.equal(result.value.spatial.height_ft,entry.spatial.height_ft);
    }
    // Correct bytes cannot authorize a nonexistent member.
    const missing={...locator,reference:{...hit.ref,id:'smi.invalid.missing.member'}};
    await assert.rejects(()=>Zip.readPublishedReference(missing,options),/missing from exact archive/);
    await assert.rejects(()=>Zip.readPublishedReference(locator,{...options,fetcher:async()=>new Response('wrong bytes')}),/SHA-256 mismatch/);
    console.log('Verified consumer reference: '+entry.id+' @ '+hit.ref.archive_sha256);
  }
  const fern=api.search({query:'smi.world.fantasy.woodland.seasonal-fern-20261125a.states',limit:1}).items[0];
  assert.equal(fern.kind,'state_set');
  assert.equal(api.inspect(fern.ref).spatial,null);
  // A state selector is useful metadata, but not itself a placeable region
  // with an authored physical height. The host retains its own admission gate.
  console.log('Real public consumer references, immutable ZIP membership and negative cases PASS');
})().catch(e=>{console.error(e);process.exitCode=1});
