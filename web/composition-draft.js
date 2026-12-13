'use strict';
// Builder-owned pure adapter between a simple authored composition and its
// editable layer draft. No registry mutation, rendering, network or persistence.
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.VisualAtlasCompositionDraft=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  // Editable copies are deliberately limited to the exact simple scene
  // representation emitted by this Builder. More complex authored assets
  // can be added as nested layers without destroying their semantics.
  function editableLayers(asset,getAsset,accepts){
    if(asset?.kind!=='composition'||!asset.id.startsWith('smi.user.')||!asset.layers?.length)return null;
    const rootKeys=new Set(['id','kind','name','size_px','duration_ms','playback','layers','license','texture','source','ownerBag','sourcePack','sourceGroup','sourceLabel','pack']);
    const layerKeys=new Set(['id','asset','offset_px','size_px','opacity','tracks','state','input_values','preset']);
    const pair=(v,min,max)=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isInteger(n)&&n>=min&&n<=max);
    if(Object.keys(asset).some(k=>!rootKeys.has(k))||!pair(asset.size_px,16,4096)||!Number.isInteger(asset.duration_ms)||asset.duration_ms<100||asset.duration_ms>600000||!['loop','once','pingpong'].includes(asset.playback))return null;
    const layers=[];
    for(const l of asset.layers){
      const target=getAsset(l.asset);
      if(Object.keys(l).some(k=>!layerKeys.has(k))||!target||!pair(l.offset_px,-4096,4096)||!pair(l.size_px,1,4096)||!Number.isFinite(l.opacity)||l.opacity<0||l.opacity>1)return null;
      if(l.preset&&(target.kind!=='composition'||!Object.hasOwn(target.presets||{},l.preset)))return null;
      if(l.state&&(target.kind!=='state_set'||!Object.hasOwn(target.states,l.state)))return null;
      if(Object.entries(l.input_values||{}).some(([k,v])=>!accepts(target.inputs?.[k],v)))return null;
      layers.push({asset:l.asset,x:l.offset_px[0],y:l.offset_px[1],w:l.size_px[0],h:l.size_px[1],opacity:l.opacity,enabled:true,values:structuredClone(l.input_values||{}),tracks:structuredClone(l.tracks||[]),...(l.state?{state:l.state}:{}),...(l.preset?{preset:l.preset}:{})});
    }
    return layers;
  }

  function serializeLayers(layers){
    return layers.filter(l=>l.enabled).map((l,i)=>({id:'layer-'+i,asset:l.asset,offset_px:[l.x,l.y],size_px:[l.w,l.h],opacity:l.opacity,...(l.tracks?.length?{tracks:structuredClone(l.tracks)}:{}),...(Object.keys(l.values||{}).length?{input_values:structuredClone(l.values)}:{}),...(l.state?{state:l.state}:{}),...(l.preset?{preset:l.preset}:{})}));
  }
  return Object.freeze({editableLayers,serializeLayers});
});
