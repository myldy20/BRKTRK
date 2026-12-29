// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Materialize only the edited part. The accompaniment keeps running on
// its previous clip clocks, including independent break and FX cycles.
globalThis.StudioPhrase=(()=>{
  const S=Studio,R=StudioRiff;
  function grow(s,id,bars,append){
    const size=s.bars*32,end=bars*32,period=Math.min(size,S.cycle(s,id));
    const source=S.read(s,id),out=S.copy(s);
    out.bars=bars;
    for(const [key,c] of Object.entries(out.clips)){
      if(end>size&&key!==id&&(c.notes.length||c.lanes)&&(!c.length||c.length>size))c.length=size;
    }
    const c=S.clip(out,id);
    // An appended bar follows the existing scene and may replay an earlier
    // bar. The phrase builder instead lets short cycles run continuously.
    const ranges=append===undefined?[[0,end,0]]:[[0,size,0],[size,end,append*32]];
    const conflicts=x=>x>=period&&x<end;
    const lanes=Object.values(c.lanes||{});
    if(append!==undefined&&(c.notes.some(n=>conflicts(n[0]))||
       lanes.some(l=>l.points.some(p=>conflicts(p[0]))))){
      throw Error('В скрытой части есть ноты или автоматизация. Собери фразу в копии сцены.');
    }
    c.notes=c.notes.filter(n=>n[0]>=end);
    for(const [start,stop,offset] of ranges){
      for(const n of source.notes){
        if(n[0]>=period)continue;
        const delta=(n[0]-offset%period+period)%period;
        for(let x=start+delta;x<stop;x+=period){
          const hit=[x,...n.slice(1)];
          // Step zero of a clip is scheduled without negative pre-roll.
          if(x&&n[0]===0&&hit[6]<0)hit[6]=0;
          c.notes.push(hit);
        }
      }
    }
    c.notes.sort(R.order);c.length=0;
    // Automation stores integral values on the sixteenth grid. Keep every
    // source point and anchor the holds on both sides of a repeat boundary.
    for(const lane of lanes){
      const live=lane.points.filter(p=>p[0]<period),tail=lane.points.filter(p=>p[0]>=end);
      if(period===end||live.length<2){
        lane.points=live.concat(tail);continue;
      }
      const points=[],written=new Set(live.map(p=>p[0]));
      for(const [start,stop,offset] of ranges){
        for(let x=start;x<stop;x+=2){
          const pos=(offset+x-start)%period;
          if(written.has(pos)||pos<2||pos+2>=period||x===start||x+2>=stop||pos%2){
            points.push([x,Math.round(StudioFX.curve(live,lane.smooth,pos))]);
          }
        }
      }
      lane.points=points.concat(tail);
    }
    if(c.lanes){
      for(const key of Object.keys(c.lanes))if(!c.lanes[key].points.length)delete c.lanes[key];
      if(!Object.keys(c.lanes).length)delete c.lanes;
    }
    return out;
  }
  function append(s,id,bar){
    if(s.bars>=64)throw Error('В сцене уже 64 такта');
    if(!Number.isInteger(bar)||bar<0||bar>=s.bars)throw Error('Выбери такт');
    return grow(s,id,s.bars+1,bar);
  }
  function repeat(s,id,count){
    if(![1,2,4,8].includes(count)||s.bars*count>64)throw Error('В сцене может быть до 64 тактов');
    return grow(s,id,s.bars*count);
  }
  // Only onsets inside the ending are replaced. Preserve chords as groups,
  // including velocity differences, microtiming and the single-slice rule.
  function ending(notes,end,width,kind,swing){
    const from=end-width,tail=notes.filter(n=>n[0]>=from&&n[0]<end);
    if(kind==='same')return tail;
    if(kind==='rest')return [];
    if(kind==='echo'){
      const prior=notes.filter(n=>n[0]>=from-width&&n[0]<from);
      return prior.map(([x,...rest])=>[x+width,...rest]);
    }
    const hit=lastHit(notes,end);
    if(!hit.length)return [];
    return S.range(width/2).flatMap(i=>strike(hit,from+i*2,2,swing));
  }
  function lastHit(notes,end){
    const n=notes.findLast(n=>n[0]<end&&n[4]>0);
    return n?R.group(notes,n[0]):[];
  }
  function strike(hit,x,size,swing){
    return hit.map(n=>{
      const a=[x,...n.slice(1)];
      const until=R.at([x+size],swing)-R.at(a,swing);
      R.duration(a,Math.min(R.gate(a),size*60-8,until-2));
      return a;
    });
  }
  function toggle(notes,tail,end,x,step,swing){
    if(tail.some(n=>n[0]===x))return tail.filter(n=>n[0]!==x);
    const restore=R.group(notes,x),prior=lastHit(notes,x);
    const hit=restore.length?restore:strike(prior.length?prior:lastHit(notes,end),x,step,swing);
    return tail.concat(hit).sort(R.order);
  }
  function apply(base,id,width,tail){
    const end=base.bars*32,c=base.clips[id];
    const notes=c.notes.filter(n=>n[0]<end-width||n[0]>=end).concat(tail).sort(R.order);
    return {...base,clips:{...base.clips,[id]:{...c,notes}}};
  }
  return {append,repeat,ending,toggle,apply};
})();
