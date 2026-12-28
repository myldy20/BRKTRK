// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Riff gestures operate directly on Studio events. A pad contains a detached
// capture of one onset, including each string's timing, velocity and gate.
globalThis.StudioRiff=(()=>{
  const S=Studio,{clamp,range}=S;
  const order=(a,b)=>a[0]-b[0]||a[1]-b[1];
  const limit=(s,t)=>Math.min(S.cycle(s,t.id),s.bars*32);
  const group=(notes,x)=>notes.filter(n=>n[0]===x).sort(order);
  const stamp=notes=>notes.map(n=>[0,...n.slice(1)]).sort(order);
  const exact=notes=>JSON.stringify(stamp(notes));
  function attacks(notes){
    const groups=new Map();
    for(const n of notes){
      if(!groups.has(n[0]))groups.set(n[0],[]);
      groups.get(n[0]).push(n);
    }
    return groups;
  }
  const gate=n=>n[7]??n[2]*60;
  function duration(n,ticks){
    const value=clamp(Math.round(ticks),1,122880);
    n[2]=Math.max(1,Math.round(value/60));
    n[6]??=0;n[7]=value;
  }
  const at=(n,swing)=>n[0]*60+(n[0]&2?1.2*swing:0)+(n[0]?n[6]||0:Math.max(0,n[6]||0));
  const slide=(a,b,swing)=>!!(b&&a[5]===1&&at(a,swing)+gate(a)>at(b,swing)+1);
  function link(a,b,swing,on){
    if(!b)return;
    a[5]=1;
    const span=at(b,swing)-at(a,swing);
    duration(a,on?span+12:Math.min(100,span*.75));
  }
  function bank(s,t,max=24){
    const found=new Map(),end=limit(s,t);
    for(const [x,notes] of attacks(S.read(s,t.id).notes)){
      if(x>=end||notes.length>16)continue;
      const key=exact(notes);
      if(!found.has(key))found.set(key,stamp(notes));
      if(found.size>=max)break;
    }
    return [...found.values()];
  }
  const intervals={note:[0],power:[0,7,12],min:[0,3,7],maj:[0,4,7],oct:[0,12],fifth:[0,7]};
  const width=kind=>intervals[kind].at(-1);
  function keyboard(t,base=t.base,kind='note'){
    const root=clamp(base,0,103);
    return [0,2,3,5,7,8,10,12].map(x=>intervals[kind].map((p,j)=>
      [0,root+x+p,2,100,100,1,j*3,105]));
  }
  // A short step can end before the next visible cell (swing, a hidden
  // 32nd, or a truncated cycle). Never turn a new 303 attack into a slide.
  function room(n,end,next,swing){
    const edge=Math.min(at([end],swing),next?at(next,swing):Infinity);
    return Math.max(1,Math.floor(edge-at(n,swing))-1);
  }
  function stepHit(x,root,kind,size,end,next,swing){
    if(x<0||x>=end||root<0||root+width(kind)>127)return [];
    const stop=Math.min(x+size,end);
    return intervals[kind].map((p,j)=>{
      const n=[x,root+p,1,100,100,1,j*3];
      duration(n,Math.min((stop-x)*52.5,room(n,stop,next,swing)));
      return n;
    });
  }
  // Return a detached edit so the UI can disable impossible extensions
  // without touching the clip or spending an undo entry.
  function extend(group,size,end,next,swing,firstSound=next){
    if(!group.length)return null;
    const x=group[0][0],ticks=Math.max(...group.map(gate));
    const from=x+Math.ceil(ticks/(60*size))*size,stop=Math.min(end,from+size);
    if(from>=end||next&&next[0]<stop)return null;
    const extra=Math.min(size*60,(stop-x)*60-8-ticks,
      ...group.map(n=>room(n,stop,firstSound,swing)-gate(n)));
    if(extra<1)return null;
    const notes=group.map(n=>{const a=n.slice();duration(a,gate(n)+extra);return a});
    return {notes,stop};
  }
  function place(c,x,hit){
    c.notes=c.notes.filter(n=>n[0]!==x);
    c.notes.push(...hit.map(n=>[x,...n.slice(1)]));
    c.notes.sort(order);
  }
  function shift(notes,delta){
    if(notes.some(n=>n[1]+delta<0||n[1]+delta>127))throw Error('За пределами MIDI');
    for(const n of notes)n[1]+=delta;
  }
  // Select by onset. Never replace an occupied destination by accident.
  function move(c,start,end,delta,copy,ceiling){
    const picked=c.notes.filter(n=>n[0]>=start&&n[0]<end);
    if(!picked.length)throw Error('В выделении нет нот');
    if(start+delta<0||end+delta>ceiling)throw Error('Не помещается в партию');
    const keep=copy?c.notes:c.notes.filter(n=>n[0]<start||n[0]>=end);
    if(keep.some(n=>n[0]>=start+delta&&n[0]<end+delta))throw Error('Там уже есть ноты');
    c.notes=keep.concat(picked.map(([x,...tail])=>[x+delta,...tail])).sort(order);
  }
  return {order,limit,group,stamp,exact,attacks,gate,duration,at,slide,link,bank,keyboard,width,stepHit,extend,place,shift,move};
})();
