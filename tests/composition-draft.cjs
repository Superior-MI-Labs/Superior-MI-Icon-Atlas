'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const D=require('../web/composition-draft.js');
const Slots=require('../web/slot-core.js');
const nested={id:'fixture.nested',kind:'composition',presets:{Mana:{}},inputs:{level:{type:'number',min:0,max:1,default:0.5}}};
const state={id:'fixture.state',kind:'state_set',states:{open:'fixture.region'}};
const assets=new Map([[nested.id,nested],[state.id,state]]);
const lookup=id=>assets.get(id);
const source=()=>({id:'smi.user.fixture.composition',kind:'composition',name:'Fixture',size_px:[320,240],duration_ms:2000,playback:'loop',layers:[
  {id:'layer-0',asset:nested.id,offset_px:[-4,9],size_px:[128,64],opacity:.6,preset:'Mana',input_values:{level:.7},tracks:[{property:'x',keyframes:[{time_ms:0,value:0},{time_ms:100,value:4}]}]},
  {id:'layer-1',asset:state.id,offset_px:[0,0],size_px:[32,32],opacity:1,state:'open'}
]});
const edit=a=>D.editableLayers(a,lookup,Slots.accepts);
test('editable copy preserves simple authored data and has independent mutable fields',()=>{
  const a=source(),before=structuredClone(a),layers=edit(a);
  assert.ok(layers);assert.deepEqual(D.serializeLayers(layers),a.layers);
  layers[0].values.level=.2;layers[0].tracks[0].keyframes[0].value=3;
  assert.deepEqual(a,before);
  const payload=D.serializeLayers(layers);
  layers[0].values.level=.9;layers[0].tracks[0].keyframes[0].value=8;
  assert.equal(payload[0].input_values.level,.2);assert.equal(payload[0].tracks[0].keyframes[0].value,3);
  layers[0].enabled=false;
  assert.deepEqual(D.serializeLayers(layers),[{...a.layers[1],id:'layer-0'}]);
});
test('unsupported composition semantics remain nested, never silently flattened',()=>{
  for(const mutate of [
    a=>a.id='fixture.not-user',a=>a.layers=[],a=>a.inputs={},
    a=>a.layers[0].slot='fill',a=>a.layers[0].clip={input:'level'},
    a=>a.layers[0].asset='missing',a=>a.layers[0].preset='missing',
    a=>a.layers[0].input_values.level=2,a=>a.layers[0].offset_px=[1.5,2],
    a=>a.layers[1].state='missing',a=>a.layers[0].opacity=NaN
  ]){const a=source();mutate(a);assert.equal(edit(a),null);}
});
