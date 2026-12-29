// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Slice maps belong to a scene clip. Only the mono source is shared.
// Boundaries are half-open PCM frame offsets. MIDI C4 is pad 1.
globalThis.StudioSlices=(()=>{
  const rate=24000, min=192, limit=32;
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const roles={kick:'Бочка',snare:'Малый',hat:'Хэт / тарелка',other:'Другое',ignore:'Пропустить'};
  const decoded=new WeakMap(),analyses=[new WeakMap(),new WeakMap()];
  // Bass composition and optional kick-only ducking share classification.
  // Prepare it on the main thread. Manual overrides always win.
  function classify(asset,map,reverse=false){
    let cached=decoded.get(asset);
    if(cached?.data!==asset.data){
      cached={data:asset.data,pcm:Studio.decode(asset.data)};
      decoded.set(asset,cached);
    }
    return map.pads.map((pad,i)=>{
      const {role,rms}=analyze(cached.pcm,map,i,reverse);
      return {role:pad.role??role,rms};
    });
  }
  // Measure the first 60 ms in playback direction. A slice may contain a
  // whole phrase: only its first attack has a corresponding sequencer note.
  function analyze(pcm,map,i,reverse=false){
    const pad=map.pads[i],start=map.cuts[i],end=map.cuts[i+1],back=pad.reverse!==reverse;
    const cached=analyses[+back].get(pad);
    if(cached&&cached.pcm===pcm&&cached.start===start&&cached.end===end&&cached.back===back)return cached.result;
    const size=Math.min(end-start,Math.round(rate*.06));
    let low=0,deep=0,body=0,total=0,bass=0,sub=0,mid=0;
    // One-pole low passes at 150 Hz and 2.4 kHz, at Studio's fixed 24 kHz.
    for(let j=0;j<size;j++){
      const x=pcm[back?end-1-j:start+j];
      low+=.03851*(x-low);deep+=.03851*(low-deep);body+=.46651*(x-body);
      total+=x*x;bass+=low*low;sub+=deep*deep;mid+=body*body;
    }
    const rms=Math.sqrt(total/size);
    let role='other';
    if(rms<.00015)role='ignore';
    // A low snare or tom can pass the first filter. A kick generally
    // retains more low-end energy through a second 150 Hz stage.
    else if(bass/total>.3&&sub>.5*bass&&mid/total>.5)role='kick';
    else if(mid/total<.36&&bass/total<.10)role='hat';
    else if(mid/total>.46&&(bass/total<.26||sub<.5*bass))role='snare';
    const result={role,rms};
    analyses[+back].set(pad,{pcm,start,end,back,result});
    return result;
  }
  function valid(map,frames){
    const int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
    if(!map||!Array.isArray(map.cuts)||!Array.isArray(map.pads)||!int(map.bars,1,8)||
       !int(map.pads.length,1,limit)||map.cuts.length!==map.pads.length+1||
       typeof map.sync!=='boolean'||typeof map.choke!=='boolean')return false;
    for(let i=0;i<map.cuts.length;i++){
      if(!int(map.cuts[i],i?map.cuts[i-1]+min:0,frames))return false;
    }
    return map.pads.every(p=>p&&int(p.tune,-24,24)&&int(p.level,0,150)&&typeof p.reverse==='boolean'&&
      (p.role===undefined||typeof p.role==='string'&&Object.hasOwn(roles,p.role)));
  }
  const pad=()=>({tune:0,level:100,reverse:false});
  function make(cuts,bars=1,sync=false){
    return {cuts,pads:cuts.slice(1).map(pad),bars,sync,choke:true};
  }
  function grid(start,end,count){
    const n=Math.min(limit,count,Math.floor((end-start)/min));
    if(n<1)throw Error('Выдели хотя бы 8 мс звука');
    return Array.from({length:n+1},(_,i)=>start+Math.round((end-start)*i/n));
  }
  function move(map,i,position){
    const a=map.cuts;
    if(i<=0||i>=a.length-1)return;
    a[i]=clamp(Math.round(position),a[i-1]+min,a[i+1]-min);
  }
  function split(map,x,trackReverse=false){
    const i=map.cuts.findIndex(p=>p>x);
    if(i<1||map.pads.length>=limit||x-map.cuts[i-1]<min||map.cuts[i]-x<min)return -1;
    map.cuts.splice(i,0,x);map.pads.splice(i,0,{...map.pads[i-1]});
    // Only the half starting playback at the new cut loses its label.
    const back=map.pads[i].reverse!==trackReverse;
    delete map.pads[back?i-1:i].role;
    return i;
  }
  function join(map,i,trackReverse=false){
    if(i<=0||i>=map.pads.length)return;
    const left=map.pads[i-1],right=map.pads[i];
    // Joined slices keep the left pad's playback settings. In reverse,
    // the new onset is the right edge, which may have no prior label.
    if(left.reverse!==trackReverse){
      if(right.reverse===left.reverse&&right.role!==undefined)left.role=right.role;
      else delete left.role;
    }
    map.cuts.splice(i,1);map.pads.splice(i,1);
  }
  // Positive energy flux in two bands. A high-frequency onset (e.g. a hat
  // over a decaying kick) need not beat the peak amplitude of the kick.
  function detect(data,start,end,sensitivity=55){
    const hop=72,events=[],count=Math.ceil((end-start)/hop);
    if(end-start<min)throw Error('Выдели хотя бы 8 мс звука');
    let low=0,lf=0,hf=0,peak=0;
    for(let i=0;i<count;i++){
      let l=0,h=0;
      const from=start+i*hop;
      for(let j=from;j<Math.min(end,from+hop);j++){
        const x=data[j];low+=.17*(x-low);
        l+=low*low;h+=(x-low)**2;
      }
      l=Math.sqrt(l/hop);h=Math.sqrt(h/hop);
      const score=Math.max(0,l-1.3*lf)+1.3*Math.max(0,h-1.3*hf);
      peak=Math.max(peak,score);
      events.push({at:from,score});
      lf+=.27*(l-lf);hf+=.27*(h-hf);
    }
    const threshold=Math.max(.00035,peak*(.025+.43*(1-sensitivity/100)**2));
    const space=Math.round(rate*(.038+.082*(1-sensitivity/100)));
    const peaks=events.filter(({score},i)=>score>=threshold&&
      score>(events[i-1]?.score??0)&&score>=(events[i+1]?.score??0));
    const cuts=[start,end];
    // Keep the strongest event in a neighbourhood; trim backwards to the
    // quiet side of the attack to retain the transient after the tiny fade.
    for(const event of peaks.sort((a,b)=>b.score-a.score)){
      let x=event.at;
      while(x>=start+hop&&events[(x-start)/hop-1].score>event.score*.16)x-=hop;
      x=Math.max(start,x-12);
      if(end-x<min||cuts.slice(0,-1).some(k=>Math.abs(k-x)<space))continue;
      cuts.splice(-1,0,x);
      if(cuts.length===limit+1)break;
    }
    return cuts.sort((a,b)=>a-b);
  }
  function bpm(m){return rate*240*m.bars/(m.cuts.at(-1)-m.cuts[0])}
  // Place playable notes on distinct 32nds. Retain substep timing in 480
  // PPQ ticks where possible, including the duration for repeats and gate.
  function pattern(m){
    const size=m.bars*32,span=m.cuts.at(-1)-m.cuts[0];
    const ticks=m.cuts.map(x=>Math.round((x-m.cuts[0])*size*60/span));
    const notes=[];
    let prev=-1,last=-1;
    for(let i=0;i<m.pads.length;i++){
      const x=clamp(Math.round(ticks[i]/60),prev+1,size-m.pads.length+i);
      const gate=Math.max(1,ticks[i+1]-ticks[i]);
      last=clamp(ticks[i],Math.max(last+1,x*60-30),x*60+59);
      notes.push([x,60+i,Math.max(1,Math.round(gate/60)),120,100,1,last-x*60,gate]);
      prev=x;
    }
    return notes;
  }
  function install(s,t,map,fill){
    const c=Studio.clip(s,t.id);
    c.slices=map;c.length=map.bars*32;c.notes=fill?pattern(map):[];
    s.bars=Math.max(s.bars,map.bars);
  }
  // Reorder assignments only. Preserve velocity, duration, placement,
  // ratchets, probability and microtiming attached to the rhythm.
  function reorder(notes,mode,rng=Math.random){
    const movable=notes.filter(n=>mode!=='groove'||n[0]%8!==0);
    const pitches=movable.map(n=>n[1]);
    if(mode==='back')pitches.reverse();
    else if(mode==='rotate')pitches.unshift(pitches.pop());
    else if(mode==='groove'){
      for(let i=pitches.length-1;i>0;i--){
        const j=Math.floor(rng()*(i+1));
        [pitches[i],pitches[j]]=[pitches[j],pitches[i]];
      }
      if(movable.every((n,i)=>n[1]===pitches[i]))pitches.push(pitches.shift());
    }else throw Error('Выбери вариант');
    const changed=movable.some((n,i)=>n[1]!==pitches[i]);
    movable.forEach((n,i)=>n[1]=pitches[i]);
    return changed;
  }
  // Render from a cold bar start with the same voice engine and insert rack
  // as the live renderer. Muted trigger notes still drive the sidechain.
  function capture(d,s,t,bar){
    const tracks=d.tracks.filter(x=>x===t||x.id===t.source);
    const clips=Object.fromEntries(tracks.map(x=>[x.id,Studio.read(s,x.id)]));
    const session={bpm:d.bpm,swing:d.swing,assets:d.assets,tracks,scenes:[{...s,clips}]};
    const doc=StudioAudio.prepare(session);
    doc.scenes[0].silent.delete(t.id);
    const e=new StudioAudio.Engine(rate*2);
    e.command({type:'assets',values:[...new Set(tracks.map(x=>x.asset).filter(Boolean))].map(id=>[id,Studio.decode(d.assets[id].data)])});
    e.load(doc);
    e.command({type:'solo',ids:[t.id]});
    e.command({type:'play',id:s.id,bar});
    const out=new Float32Array(Math.round(rate*240/d.bpm)),l=new Float32Array(1024),r=l.slice();
    let peak=0;
    for(let i=0;i<out.length;i+=512){
      e.process(l,r);
      for(let j=0;j<Math.min(512,out.length-i);j++){
        const k=j*2;
        const x=out[i+j]=(l[k]+l[k+1]+r[k]+r[k+1])*.25;
        peak=Math.max(peak,Math.abs(x));
      }
    }
    if(!(peak>.00001))throw Error('В такте тишина. Выбери такт с нотами.');
    const gain=.94/peak;
    for(let i=0;i<out.length;i++)out[i]*=gain;
    return {pcm:out,level:clamp(Math.round(100/(gain*.65*120/127)),1,125)};
  }
  function variation(d,s,t,bar,source,map){
    const next=Studio.addScene(d,s);
    next.name=s.name.slice(0,23)+' · Слайсы';
    Studio.clip(next,t.id).silent=true;
    const lane=Studio.add(d,'sample');
    lane.asset='a'+d.next++;
    lane.name=t.name.slice(0,23)+' · Слайсы';
    lane.gain=source.level;lane.swing=0;lane.fx=[];
    d.assets[lane.asset]={name:t.name.slice(0,22)+' · т. '+(bar+1),data:Studio.encode(source.pcm)};
    install(next,lane,map,true);
    return {scene:next,track:lane};
  }
  return {rate,min,limit,roles,analyze,classify,valid,make,grid,move,split,join,detect,bpm,pattern,install,reorder,capture,variation};
})();
