// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Three reproducible arrangements of one scene. Tracks, guide and held
// cells are shared. Each slot has independent performance settings.
globalThis.StudioBand=(()=>{
  const S=Studio,D=StudioDuo,I=StudioIdeas,P=StudioPins,R=StudioRiff;
  const presets=[
    {name:'Вместе',style:'drive',density:58,dialogue:12},
    {name:'Ответ',style:'break',density:68,dialogue:79},
    {name:'Полтемпа',style:'half',density:42,dialogue:47}
  ];
  const settings=()=>presets.map(({style,density,dialogue},slot)=>({slot,style,density,dialogue,variant:1}));
  const label=o=>o.style===presets[o.slot].style?presets[o.slot].name:
    ({break:'Брейк',half:'Полтемпа',drive:'Драйв'})[o.style];
  const clamp=S.clamp;
  const similarity=(a,b)=>{
    const size=a.length+b.length;
    return size?2*a.filter(x=>b.includes(x)).length/size:0;
  };
  // Evaluate the whole phrase, not just a sum of good individual bars.
  // Reward returning to a hook, changing a reply and leaving a breath.
  function score(v,o,guide){
    let sum=0;
    const target=.94-o.dialogue*.0076;
    for(const [i,{k,b}] of v.plans.entries()){
      const anchors=[...guide[i]].filter(([,n])=>n.v>=76).map(([x])=>x);
      const together=k.filter(x=>b.includes(x)).length;
      const ratio=together/Math.max(1,Math.min(k.length,b.length));
      const replies=b.filter(x=>!k.includes(x)&&k.some(q=>x-q===2||x-q===4)).length;
      sum+=2*(1-Math.abs(ratio-target))+.5*similarity(k,anchors)+.45*similarity(b,anchors);
      sum+=o.dialogue*.003*Math.min(replies,3);
      if(!k.includes(0)&&!b.includes(0))sum-=.55;
      const prev=v.plans[i-2];
      if(prev)for(const key of ['k','b']){
        const a=v.plans[i][key],p=prev[key];
        sum+=.7*similarity(a.filter(x=>x<16),p.filter(x=>x<16));
        const overlap=similarity(a.filter(x=>x>=16),p.filter(x=>x>=16));
        sum-=.7*Math.abs(overlap-(i%4===3?.27:.61));
      }
    }
    if(v.bass){
      let cost=0,repeat=0;
      for(let i=1;i<v.bass.length;i++){
        const delta=Math.abs(v.bass[i][1]-v.bass[i-1][1]);
        repeat=delta?0:repeat+1;
        if(repeat>=3)cost+=.44;
        if(delta>12)cost+=.36;
        if(delta===1||delta===2)sum+=.09;
      }
      sum+=Math.min(6,new Set(v.bass.map(n=>n[1])).size)*.14-cost;
    }
    return sum;
  }
  function lowVoice(notes,track,c,opts){
    if(['steel','wire'].includes(track.engine)){
      notes=I.articulate(notes,c,opts);
    }else if(track.engine==='acid'){
      const rng=D.random(opts.variant*19+3);
      for(const [i,n] of notes.entries()){
        const next=notes[i+1];
        n[1]=clamp(n[1]+12,0,127);
        if(next&&next[0]-n[0]<=4&&n[1]!==next[1]+12&&rng()<.55)R.link(n,next,c.swing,true);
      }
    }
    return notes;
  }
  function compose(d,s,o,pins=P.create()){
    const staging=D.preview(d,s,o,{});
    const bass=staging.doc.tracks.find(a=>a.id===staging.ids.bass);
    // An existing bass line may itself be the chosen guide.
    const ctx=I.context(staging.doc,s,bass,{source:o.guide,kit:o.kit,key:o.guide?(o.tonic??-1):o.root,mode:o.mode});
    const options={...o,root:ctx.root,scale:ctx.scale,roots:ctx.roots,
      constraints:P.constraints(pins,s.bars,o.keep),reprise:true,reply:o.dialogue>55};
    let best,high=-Infinity,chosen;
    const attempts=clamp(Math.floor(36/s.bars),1,6);
    for(let i=0;i<attempts;i++){
      const variant=(o.slot+1)*104729+o.variant*271+i*31;
      const v=D.compose(d,s,{...options,variant});
      const value=score(v,o,ctx.groove);
      if(value>high){best=v;high=value;chosen=variant}
    }
    // Place muted string strokes against the winning kick pattern.
    for(const part of ['kit','bass'])if(best[part]){
      if(part==='bass'){
        const kit=D.preview(d,s,o,best);
        ctx.kicks=D.drumPulses(kit.doc,kit.scene,kit.ids.kit,D.kick);
        best.bass=lowVoice(best.bass,bass,ctx,{...options,variant:chosen});
      }
      const end=s.bars*32;
      const hidden=S.read(s,o[part]).notes.filter(n=>n[0]>=end).map(n=>n.slice());
      best[part]=P.merge(best[part],pins,part==='kit',0,end).concat(hidden).sort(R.order);
    }
    const draft={...D.preview(d,s,o,best),label:label(o)};
    return {proposal:best,draft,root:ctx.root};
  }
  // Hold a step without rolling a new take. The underlying take stays
  // available when a temporary pin is released.
  function withPins(draft,o,pins){
    if(!P.count(pins))return draft;
    const scene={...draft.scene,clips:{...draft.scene.clips}};
    for(const role of ['bass','kit']){
      if(o.keep===role)continue;
      const id=draft.ids[role],clip=scene.clips[id];
      scene.clips[id]={...clip,notes:P.merge(clip.notes,pins,role==='kit',0,scene.bars*32)};
    }
    return {...draft,scene,doc:{...draft.doc,scenes:[scene]}};
  }
  // Allocate missing instruments just once. Preview IDs are stable across
  // slots. All new scenes own their note arrays, patches and automation.
  function stage(d,s,drafts){
    if(drafts.length!==presets.length||!drafts.every(v=>v.ids.kit===drafts[0].ids.kit&&
       v.ids.bass===drafts[0].ids.bass))throw Error('У вариантов разные дорожки');
    const {doc}=drafts[0];
    d.tracks.push(...S.copy(doc.tracks.slice(d.tracks.length)));d.next=doc.next;
    let tail=s;
    const names=new Set(d.scenes.map(v=>v.name));
    return drafts.map((v,i)=>{
      tail=S.addScene(d,tail);
      const title=String.fromCharCode(65+i)+' · '+v.label+' · '+s.name.slice(0,13);
      let k=1;tail.name=title;
      while(names.has(tail.name)){
        const suffix=' '+(++k);
        tail.name=title.slice(0,32-suffix.length)+suffix;
      }
      names.add(tail.name);
      // Also keep a previewed guide arriving from Ideas.
      tail.clips=S.copy(v.scene.clips);
      return tail;
    });
  }
  // Per-slot history. The first take may predate a pin change, so retain
  // the actual take rather than recomputing it with different constraints.
  function figure(v,o,pins){
    const {scene,ids}=withPins(v.draft,o,pins);
    return ['kit','bass'].filter(k=>k!==o.keep).map(k=>
      P.figure(scene.clips[ids[k]].notes,0,scene.bars*32)).join('\0');
  }
  function history(v,o,pins){
    return {items:[{v,variant:o.variant,key:figure(v,o,pins)}],index:0,stale:false,seed:o.variant};
  }
  function move(d,s,o,pins,h,delta){
    const index=Math.max(0,h.index+delta);
    h.stale=false;
    if(index<h.items.length){h.index=index;return h.items[index]}
    const tries=S.clamp(Math.floor(16/s.bars),1,4);
    for(let j=0;j<tries;j++){
      const variant=++h.seed,v=compose(d,s,{...o,variant},pins),key=figure(v,o,pins);
      if(h.items.some(item=>item.key===key))continue;
      const item={v,variant,key};
      h.items.push(item);
      if(h.items.length>24)h.items.shift();
      h.index=h.items.length-1;
      return item;
    }
    h.stale=true;
    return h.items[h.index];
  }
  return {presets,settings,label,compose,withPins,stage,history,move};
})();
