// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// A held sixteenth is a detached snapshot of BOTH 32nd cells, including
// empty cells. Pins belong to a preview session, never to project playback.
globalThis.StudioPins=(()=>{
  const R=StudioRiff,D=StudioDuo,S=Studio;
  const drums=['kick','snare','other'];
  const create=()=>({part:new Map(),kick:new Map(),snare:new Map(),other:new Map()});
  const voice=p=>D.kick(p)?'kick':[37,38,39,40].includes(p)?'snare':'other';
  const count=pins=>Object.values(pins).reduce((sum,row)=>sum+row.size,0);
  const key=x=>x&~1;
  function cell(notes,row,x){
    return notes.filter(n=>key(n[0])===x&&(row==='part'||voice(n[1])===row));
  }
  function hold(pins,notes,row,x){
    const group=cell(notes,row,x);
    pins[row].set(x,group.map(n=>n.slice()));
  }
  // Unlike the riff grid, the band preview has a full scene timeline.
  // Capture what was heard at that time, even in a non-bar-length cycle.
  function expand(s,id,bar){
    const length=S.cycle(s,id),out=[];
    for(const [x,...n] of S.read(s,id).notes){
      if(x>=length)continue;
      const start=x+Math.max(0,Math.ceil((bar*32-x)/length))*length;
      for(let k=start;k<(bar+1)*32;k+=length)out.push([k,...n]);
    }
    return out.sort(R.order);
  }
  function merge(notes,pins,kit,from,to){
    if(!pins||!count(pins))return notes;
    const result=notes.filter(n=>!pins[kit?voice(n[1]):'part'].has(key(n[0])));
    for(const row of kit?drums:['part']){
      for(const group of pins[row].values()){
        for(const n of group)if(n[0]>=from&&n[0]<to)result.push(n.slice());
      }
    }
    return result.sort(R.order);
  }
  // The pair search must hear the pinned note *during* composition.
  // null = forced rest, an event = forced attack, missing = free.
  function constraints(pins,bars,keep){
    const plan=S.range(bars).map(()=>({k:new Map(),b:new Map()}));
    for(const [row,k] of [['kick','k'],['part','b']]){
      if(keep===(k==='k'?'kit':'bass'))continue;
      for(const [x,g] of pins[row]){
        const bar=plan[x>>5];if(!bar)continue;
        const map=bar[k],i=x%32;
        map.set(i,null);map.set(i+1,null);
        for(const n of g)if(!map.get(n[0]%32))map.set(n[0]%32,n);
      }
    }
    return plan;
  }
  // Compare the result after pinning. Exclude silent notes, accents,
  // durations and controller changes from the identity of a figure.
  function figure(notes,from,to){
    let result='';
    for(const [x,p,,,prob] of notes)if(prob&&x>=from&&x<to)result+=String.fromCharCode(x+1,p+1);
    return result;
  }
  return {drums,figure,create,voice,count,cell,hold,expand,merge,constraints};
})();
