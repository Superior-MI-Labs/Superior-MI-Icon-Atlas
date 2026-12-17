'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const C=require('../web/collection-core.js');
const Slots=require('../web/slot-core.js');
const Zip=require('../web/zip-core.js');
const JSZip=require('../web/vendor/jszip.min.js');
const fixture=require('./fixtures/narrative-character.json');
const dir=path.join(__dirname,'../examples/character-animations');
const source=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
const texture=fs.readFileSync(path.join(dir,'textures/atlas.png'));
function definitions(){
 const f=structuredClone(fixture),first=structuredClone(source),second={
  schema:'smi-visual-pack/1',pack_id:'test.second',version:'1',license:'CC0-1.0',
  textures:{t:{path:'textures/atlas.png',width_px:384,height_px:192}},
  assets:[{id:'test.second.icon',kind:'region',texture:'t',rect_px:[0,0,96,96],concept_id:f.concepts[1].id}],
  concepts:[f.concepts[1]],narrative_profiles:f.narrative_profiles
 };
 first.concepts=[f.concepts[0]];
 first.assets.find(a=>a.id==='smi.example.robot.actor').concept_id=f.concepts[0].id;
 return [{path:'first/manifest.json',pack:first},{path:'second/manifest.json',pack:second}];
}
const resolve=defs=>C.resolveCollection(null,defs).pack;
const defs=definitions(),pack=resolve(defs);
assert.equal(pack.narrative_profiles.length,3);
assert.equal(pack.license,'MIXED');
const dialogue=pack.narrative_profiles[1],before=JSON.stringify(dialogue);
assert.equal(C.previewDialogue(dialogue).line.id,'greeting');
assert.equal(C.previewDialogue(dialogue,[0]).line.id,'mine');
assert.equal(C.previewDialogue(dialogue,[1]).line.id,'farewell');
assert.equal(C.previewDialogue(dialogue,[0]).terminal,true);
assert.deepEqual(C.previewDialogue(dialogue,[0]).history,[{line:'greeting',choice:'Where is the mine?'}]);
C.previewDialogue(dialogue).line.text='changed';
assert.equal(JSON.stringify(dialogue),before);
for(const choices of [[0,0],[-1],[2],[.5],['0'],null,Array(65).fill(0)])assert.throws(()=>C.previewDialogue(dialogue,choices));
assert.throws(()=>C.previewDialogue(pack.narrative_profiles[0]));
assert.equal(resolve([{path:'manifest.json',pack:source}]).narrative_profiles,undefined);
for(const change of [
 d=>d[1].pack.narrative_profiles.pop(),
 d=>d[1].pack.narrative_profiles.push(structuredClone(d[1].pack.narrative_profiles[0])),
 d=>d[0].pack.concepts[0].narrative.personality='test.dialogue.beacon',
 d=>d[0].pack.concepts[0].narrative={},
 d=>d[0].pack.concepts[0].narrative.dialogues.push('test.dialogue.beacon'),
 d=>delete d[1].pack.concepts[0].narrative,
 d=>d[1].pack.narrative_profiles[0].traits.push('patient'),
 d=>d[1].pack.narrative_profiles[0].traits=['   '],
 d=>d[1].pack.narrative_profiles[0].execute='not supported',
 d=>{d[1].pack.narrative_profiles[1].entry='missing';},
 d=>d[1].pack.narrative_profiles[1].lines.push({id:'unused',text:'unused',choices:[]}),
 d=>d[1].pack.narrative_profiles[1].lines.push(structuredClone(d[1].pack.narrative_profiles[1].lines[0])),
 d=>d[1].pack.narrative_profiles[1].lines[0].choices[0].next='missing',
 d=>d[1].pack.narrative_profiles[1].lines[0].choices[1].label='Where is the mine?',
 d=>d[1].pack.narrative_profiles[1].lines[1].choices=[{label:'Return',next:'greeting'}],
 d=>d[1].pack.narrative_profiles[1].lines[0].choices[0].action={op:'award'}
]){
 const bad=definitions();change(bad);assert.throws(()=>resolve(bad));
}
(async()=>{
 // Actual archive bytes pass through the same ZIP reader used by public/Builder.
 const archive=new JSZip();
 for(const {path:p,pack:m} of defs){
  archive.file(p,JSON.stringify(m));archive.file(p.replace('manifest.json','textures/atlas.png'),texture);
 }
 const bytes=await archive.generateAsync({type:'nodebuffer'});bytes.size=bytes.length;
 const original=(await Zip.read(bytes,{JSZip,Collections:C})).resolved.pack;
 const byId=new Map(original.assets.map(a=>[a.id,a]));
 const root='smi.example.robot.actor';
 const selectedIds=C.dependencyClosure([root],id=>byId.get(id),Slots.refs);
 const assets=[...selectedIds].map(id=>byId.get(id));
 const files=new Map(),zip={file:(name,data)=>files.set(name,data)};
 const opts={assets,rootId:root,packId:'test.selection',concepts:original.concepts,
  narrativeProfiles:original.narrative_profiles.map(p=>({...p,ownerBag:'private'})),
  getTexture:async key=>({...original.textures[key],blob:new Blob([texture])}),
  getInterfaces:()=>original.interfaces,previewProfiles:original.preview_profiles,statProfiles:original.stat_profiles};
 const exported=await C.writeSelection(zip,opts);
 assert.deepEqual(exported.narrative_profiles,fixture.narrative_profiles.slice(0,2));
 assert.equal(exported.license,'CC0-1.0');
 assert.equal(exported.concepts.length,1);
 assert.match(files.get('SOURCE-NOTICES.txt'),/test\.personality\.guide : CC0-1\.0/);
 assert.doesNotMatch(files.get('SOURCE-NOTICES.txt'),/test\.dialogue\.second/);
 await assert.rejects(C.writeSelection({file(){}},{...opts,narrativeProfiles:[]}),/Missing or wrong-kind/);
 const packed=new JSZip();
 for(const [name,data] of files)packed.file(name,typeof data==='string'?data:Buffer.from(await data.arrayBuffer()));
 const out=await packed.generateAsync({type:'nodebuffer'});out.size=out.length;
 const imported=(await Zip.read(out,{JSZip,Collections:C})).resolved.pack;
 assert.deepEqual(imported.narrative_profiles,exported.narrative_profiles);
 assert.equal(C.previewDialogue(imported.narrative_profiles[1],[0]).line.id,'mine');
 if(process.argv[2])fs.writeFileSync(process.argv[2],out);
 console.log('Narrative profiles: cross-manifest sharing, strict validation, two dialogue branches, selective ZIP export/reimport, rights notices PASS');
})().catch(error=>{console.error(error);process.exitCode=1;});
