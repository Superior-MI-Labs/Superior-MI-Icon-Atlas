"use strict";
/* Shared presentation of authored render-slot options. Never extends the
 * manifest allowlist or infers render compatibility from semantic discovery. */
(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.VisualAtlasSlotPicker=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  function options(slot,selected,query,getAsset,score,synonyms={}){
    const q=query.trim();
    const ranked=slot.options.map((id,i)=>{
      const target=getAsset(id)||{id};
      return {id,label:target.name||id,selected:id===selected,rank:q?score({...target,id},q,synonyms):1,i};
    });
    const matches=ranked.filter(x=>x.rank>0).length;
    return {matches,rows:ranked.filter(x=>x.selected||x.rank>0).sort((a,b)=>b.rank-a.rank||a.i-b.i)};
  }
  function create({asset,preset=null,overrides={},getAsset,onChange,synonyms={}}){
    const slots=Object.entries(asset.slots||{});if(!slots.length)return null;
    const selection={...VisualAtlasSlots.resolve(asset,preset,overrides).slots};
    const group=document.createElement('section');group.className='slot-picker';group.setAttribute('aria-label','Authored component slots');
    const heading=document.createElement('strong');heading.textContent='Component slots';
    const help=document.createElement('small');help.textContent='Search approved options by name or metadata. Changes require explicit selection.';
    const filterLabel=document.createElement('label');filterLabel.textContent='Find slot options';
    const filter=document.createElement('input');filter.type='search';filter.placeholder='e.g. mana, runic';filter.dataset.slotSearch='';filter.autocomplete='off';filterLabel.append(filter);
    const status=document.createElement('small');status.setAttribute('role','status');status.dataset.slotSearchStatus='';
    const grid=document.createElement('div');grid.className='slot-picker-grid';
    const controls=slots.map(([key,slot])=>{
      const label=document.createElement('label');label.textContent=slot.label||key;
      const select=document.createElement('select');select.dataset.slotKey=key;
      const count=document.createElement('small');count.dataset.slotOptionCount=key;
      select.addEventListener('change',()=>{
        const id=select.value;
        // Revalidate against the original slot definitions, not filtered DOM.
        VisualAtlasSlots.resolve(asset,preset,{...selection,[key]:id});
        onChange(key,id);selection[key]=id;refresh();
      });
      label.append(select,count);grid.append(label);
      return {key,slot,select,count};
    });
    function refresh(){
      let total=0,available=0;
      for(const {key,slot,select,count} of controls){
        const {matches,rows}=options(slot,selection[key],filter.value,getAsset,VisualAtlasSearch.score,synonyms);
        select.replaceChildren(...rows.map(x=>new Option(x.label+(x.selected&&!x.rank?' (current)':''),x.id)));
        select.value=selection[key];
        count.textContent=matches+' of '+slot.options.length+' options'+(filter.value.trim()&&!rows.some(x=>x.selected&&x.rank)?' · current retained':'');
        total+=matches;available+=slot.options.length;
      }
      status.textContent=total+' of '+available+' approved options match.';
    }
    filter.addEventListener('input',refresh);
    group.append(heading,help,filterLabel,status,grid);refresh();return group;
  }
  return Object.freeze({options,create});
});
