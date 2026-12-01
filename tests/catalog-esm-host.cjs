'use strict';
// A checked-out Atlas repository must keep its own module semantics even
// when nested under an external ESM application's package scope.
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const host=fs.mkdtempSync(path.join(os.tmpdir(),'atlas-esm-host-'));
try{
  fs.writeFileSync(path.join(host,'package.json'),'{"type":"module"}');
  const nested=path.join(host,'upstream-atlas');
  for(const p of ['package.json','tools/public-catalog.cjs','web/collection-core.js','web/public-search.js','web/zip-core.js']){
    const dest=path.join(nested,p);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.copyFileSync(path.join(root,p),dest);
  }
  const child=`import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import adapter from './upstream-atlas/tools/public-catalog.cjs';
const bytes=readFileSync(process.argv[2]);
const api=adapter.createPublicCatalog(bytes,{expectedCatalogSha256:createHash('sha256').update(bytes).digest('hex')});
const item=api.search({query:'smi.hud.royalforge02.bar.fill.mana',limit:1}).items[0];
assert.equal(item.ref.id,'smi.hud.royalforge02.bar.fill.mana');
assert.equal(api.inspect(item.ref).item.ref.id,item.ref.id);
assert.ok(api.compatibility({direction:'subject',ref:item.ref,limit:4}).result.groups.compatible.matches.length);
assert.ok(api.relationships({ref:item.ref,depth:1,limit:8}).result.nodes.length);
console.log('Nested ESM host: real catalog adapter PASS');`;
  const script=path.join(host,'host.mjs');
  fs.writeFileSync(script,child);
  const output=execFileSync(process.execPath,[script,path.join(root,'site/public-catalog.json')],{encoding:'utf8',timeout:30000});
  assert.match(output,/Nested ESM host: real catalog adapter PASS/);
  console.log(output.trim());
}finally{fs.rmSync(host,{recursive:true,force:true});}
