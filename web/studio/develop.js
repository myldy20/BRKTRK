// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Derive new sections only from the current score. Store results as regular
// scene clips. Never rewrite the source, mixer, sample maps or sound bank.
globalThis.StudioDevelop=(()=>{
  const S=Studio,D=StudioDuo,I=StudioIdeas,R=StudioRiff,P=StudioPins;
  const names=['Припев','Бридж','Брейкдаун'];
  const active=(d,s)=>d.tracks.filter(t=>!t.mute&&!s.clips[t.id]?.silent&&D.active(s,t.id));
  const guides=(d,s)=>active(d,s).filter(D.pitched);
  const mod=(v,n=12)=>(v%n+n)%n;
  const event=(x,p,v,dt,ticks)=>{
    const n=[x,S.clamp(p,0,127),1,S.clamp(Math.round(v),1,127),100,1,S.clamp(dt,x?-30:0,59)];
    R.duration(n,ticks);return n;
  };
  // Expand clip cycles as heard before comparing two cells. Keep chords
  // together. Salience is relative so a softly played sketch still works.
  function bars(s,t){
    return S.range(s.bars).map(i=>{
      const row=[];
      for(const [x,g] of R.attacks(P.expand(s,t.id,i))){
        const group=g.filter(n=>n[4]>0);
        if(!group.length)continue;
        const n=group[0];
        row.push({x:x%32,p:n[1],v:Math.max(...group.map(a=>a[3])),dt:n[6]||0,group});
      }
      const gate=Math.min(60,Math.max(0,...row.map(h=>h.v))*.58);
      for(const h of row)h.strong=h.v>=gate;
      return row;
    });
  }
  // Repetition of a rhythm and its interval contour matters more than
  // raw note count. A pickup need not win just because it is loud.
  function memory(rows){
    const cells=rows.map(row=>row.filter(h=>h.strong));
    let best=-1,index=0;
    for(const [i,cell] of cells.entries()){
      if(!cell.length)continue;
      let support=0;
      for(const [j,other] of cells.entries()){
        if(i===j||!other.length)continue;
        let weight=0;
        for(const h of cell){
          const response=other.find(v=>v.x===h.x);
          if(response)weight+=mod(h.p-cell[0].p)===mod(response.p-other[0].p)?2:1;
        }
        support+=weight/(cell.length+other.length);
      }
      const score=support+Math.min(6,cell.length)*.12+(cell[0].x<8?.2:0);
      if(score>best){index=i;best=score}
    }
    return index;
  }
  function defaults(d,s,focus){
    const candidates=guides(d,s);
    const lead=candidates.find(t=>t.id===focus)||candidates.find(t=>D.bassIn(s,t))||
      candidates.find(t=>I.role(t,s)==='riff')||candidates[0];
    if(!lead)return null;
    const tracks=active(d,s),kit=tracks.find(t=>t.engine==='kit');
    const bass=candidates.find(t=>D.bassIn(s,t));
    const members=candidates.concat(kit?[kit]:[]);
    return {source:lead.id,bar:memory(bars(s,lead)),members:members.map(t=>t.id),kit:kit?.id,
      bass:bass?.id,hold:new Set(),slot:0,variant:1};
  }
  function degree(p,by,key){
    if(!by)return p;
    const scale=key.scale;
    let at=0,delta=Infinity;
    for(let i=-1;i<=7;i++){
      const distance=mod(p-key.root)-scale[mod(i,7)]-12*Math.floor(i/7);
      if(Math.abs(distance)<Math.abs(delta)){at=i;delta=distance}
    }
    return p-mod(p-key.root)+scale[mod(at+by,7)]+12*Math.floor((at+by)/7);
  }
  function register(p,min){return min+mod(p-min)}
  // Move a complete in-key triad by scale degrees, including inversions.
  // Preserve the shape of fifths, chromatic material and ambiguous stacks.
  function voicing(h,root,key){
    const raw=h.group.map(n=>n[1]),parallel=raw.map(p=>p-h.source+root);
    if(root===h.source||raw.length<3)return parallel;
    const pc=new Set(raw.map(p=>p%12));
    const triad=pc.size===3&&[...pc].some(p=>pc.has(mod(p+7))&&(pc.has(mod(p+3))||pc.has(mod(p+4))));
    if(!triad||![...raw,root].every(p=>key.scale.includes(mod(p-key.root))))return parallel;
    const index=p=>7*Math.floor((p-key.root)/12)+key.scale.indexOf(mod(p-key.root));
    const notes=raw.map(p=>degree(root,index(p)-index(h.source),key));
    return notes.at(-1)<=127?notes:parallel;
  }
  function writeGuide(s,t,o,key){
    const rows=bars(s,t),hook=rows[o.bar];
    if(!hook?.length)throw Error('Выбери такт с нотами');
    const part=[],bridge=o.slot===1,heavy=o.slot===2;
    const first=hook.find(h=>h.strong),low=D.bassIn(s,t);
    const floor=register(key.root,Math.max(0,first.p-6));
    const v=o.variant-1;
    const strong=hook.filter(h=>h.strong);
    const rng=D.random(o.variant*2377+o.slot*503+o.bar);
    const variant=[2,3,-2,4,-1][v%5];
    for(let bar=0;bar<s.bars;bar++){
      const final=bar===s.bars-1,answer=bar%2===1;
      const native=rows[(bar+o.bar)%rows.length];
      const row=native.length?native:hook;
      const plan=new Map();
      const add=(x,h,p=h.p,preserve=false)=>{
        if(x>=0&&x<32&&!plan.has(x))plan.set(x,{...h,x,p,source:h.p,preserve});
      };
      if(bridge){
        // Rhythmic augmentation: one bar of the motif becomes a two-bar
        // question and answer. Land the last answer back in the source key.
        const offset=answer&&strong.some(h=>h.x>=16)?16:0;
        for(const h of strong){
          const x=(h.x-offset)*2;
          const step=final&&x>=20?0:answer?-1:variant;
          add(x,h,degree(h.p,step,key));
        }
        if(!plan.size)add(0,first,degree(first.p,variant,key));
        if(plan.size===1)add(20,first,degree(first.p,answer?0:variant+2,key));
        // Beyond the five initial transpositions, vary the response in
        // the widest gap. Keep the original augmented attacks as anchors.
        const turn=Math.floor(v/5)%4;
        if(turn&&(answer||s.bars===1)){
          const hits=[...plan.values()].sort((a,b)=>a.x-b.x);
          const gaps=hits.map((h,i)=>({h,end:hits[i+1]?.x??32}))
            .sort((a,b)=>(b.end-b.h.x)-(a.end-a.h.x));
          const {h,end}=gaps[0];
          if(end-h.x>=6){
            const x=turn===1?end-2:turn===2?h.x+2:h.x+2*Math.floor((end-h.x)/4);
            add(x,{...h,p:h.source},degree(h.p,[0,-1,2,1][turn],key));
          }else if(hits.length>2)plan.delete(hits[turn% (hits.length-1)+1].x);
        }
      }else if(heavy){
        // Preserve the spaces between the original accents. Partition the
        // riff into short unison bursts separated by a deliberate hole.
        const stop=final?22:answer?26:30;
        const picked=strong.filter(h=>h.x<stop);
        for(const [i,h] of picked.entries()){
          if(i&&i<picked.length-1&&h.x>=12&&rng()<.37)continue;
          const x=h.x;
          add(x,h,i===picked.length-1&&i?register(h.p,floor):floor);
          if((i===0||h.x>16)&&x+2<stop&&(picked[i+1]?.x??32)-x>=5&&(answer||rng()<.54))add(x+2,h,floor);
        }
        if(!plan.size)add(0,first,floor);
        if(plan.size===1)add(first.x<8?14:4,first,floor);
        if(v&&strong.length<3){
          const pickup=[6,18,10,16][(v-1+bar)%4];
          add(pickup,first,register(degree(first.p,variant,key),floor));
        }
      }else{
        // The first two beats recur verbatim, including rakes and timing.
        // Open up the answer, with a different contour for the last bar.
        const anchor=first.x<16?16:first.x+1;
        for(const h of hook)if(h.x<anchor)add(h.x,h,h.p,true);
        for(const h of row)if(h.x>=anchor&&h.strong&&(!final||h.x<29)){
          const shift=answer||v?variant:0;
          add(h.x,h,shift&&rng()<.64?degree(h.p,shift,key):h.p);
        }
        if(![...plan.keys()].some(x=>x>=anchor)&&anchor<=26)add(Math.max(anchor,24),first,degree(first.p,variant,key));
        if(final||v)add(Math.max(anchor,26+2*(v%2)),first,degree(first.p,final?-1:variant,key));
      }
      const ordered=[...plan.values()].sort((a,b)=>a.x-b.x);
      for(const [i,h] of ordered.entries()){
        const x=bar*32+h.x;
        if(h.preserve){
          part.push(...h.group.map(([at,...data])=>[x,...data]));continue;
        }
        const stop=heavy&&final?24:32;
        const gap=Math.max(1,(ordered[i+1]?.x??stop)-h.x);
        const ticks=heavy?Math.min(119,44*gap):bridge?gap*55:Math.min(442,54*gap);
        const pitch=heavy&&low?register(h.p,floor):h.p;
        const root=S.clamp(pitch,0,127-(h.group.at(-1)[1]-h.source));
        const tones=voicing(h,root,key);
        for(const [j,n] of h.group.entries()){
          const v=heavy?(i===0?125:112):bridge?87:114;
          part.push(event(x,tones[j],v+(n[3]-h.v)*.5,n[6]||0,ticks));
        }
      }
    }
    return part.sort(R.order);
  }
  function support(s,t,lead,o,key){
    const groups=bars(s,lead),own=bars(s,t);
    const part=[],role=I.role(t,s),bass=o.bass===t.id||role==='acid'||role==='bass';
    const rhythm=bass||role==='riff',chord=['pad','keys'].includes(role);
    const heavy=o.slot===2,bridge=o.slot===1;
    const range=t.engine==='acid'?36:bass?28:rhythm?38:chord?47:57;
    const motion=o.variant%3,base=register(key.root,range);
    // Generated support uses concert pitch, just like Ideas and Duo.
    // Quoted notes are already in the destination patch's register.
    const trans=I.transpose(t,s);
    for(const [bar,cell] of groups.entries()){
      const motif=cell.filter(h=>h.strong);
      if(!motif.length)continue;
      const final=bar===s.bars-1;
      const events=new Map();
      const put=(x,p,v,dt)=>{
        if(x>=0&&x<(heavy&&final?24:32)&&!events.has(x))events.set(x,{x,p,v,dt});
      };
      if(rhythm||heavy){
        for(const [i,h] of motif.entries()){
          if(!rhythm&&i&&i!==motif.length-1)continue;
          if(!bass&&!heavy&&h.x%8!==0&&i&&h.x-motif[i-1].x<=2&&i<motif.length-1)continue;
          let p=register(h.p,base-2);
          // For a chord, follow a recognised fundamental through inversions.
          if(h.group.length>1)p=register(key.roots[bar*32+h.x],base-2);
          put(h.x,p,!rhythm?84:i===0?119:Math.min(119,h.v+5),h.dt);
        }
      }else if(chord){
        for(const h of motif)if(!events.size||h.x>=16&&events.size===1){
          const p=h.group.length>1?key.roots[bar*32+h.x]:h.p;
          put(h.x,register(p,range),83,h.dt);
        }
      }else{
        // Quote the countervoice on the chorus, or play into the gaps
        // of the stretched motif in the bridge.
        if(!bridge)for(const [i,h] of own[bar].filter(h=>h.strong).entries()){
          if(i%2===0)put(h.x,h.p-trans,100,h.dt);
        }
        if(!events.size||bridge){
          for(const [i,h] of motif.entries()){
            const gap=(motif[i+1]?.x??32)-h.x;
            if(gap>=6)put(h.x+4,register(degree(h.p,i%2?4:2,key),range),86,2);
          }
        }
        if(!events.size)put(motif[0].x,register(motif[0].p,range),98,motif[0].dt);
      }
      const seq=[...events.values()].sort((a,b)=>a.x-b.x);
      for(const [i,h] of seq.entries()){
        const x=32*bar+h.x,span=(seq[i+1]?.x??(heavy&&final?24:32))-h.x;
        const gate=heavy?Math.min(bass?138:110,span*42):Math.min(bridge?697:467,span*(bass?51:55));
        const p=S.clamp(h.p,0,115);
        const pitches=bass?[p]:chord&&!heavy?[p,degree(p,2,key),degree(p,4,key)]:
          rhythm?(heavy||span<4?[p,p+7]:[p,p+7,p+12]):
          t.engine==='steel'&&!bridge&&!heavy&&i%3===motion?[p-12,p]:[p];
        for(const [j,n] of pitches.entries())part.push(event(x,n+trans,h.v-j*4,h.dt+2*j,gate));
      }
    }
    return part.sort(R.order);
  }
  function compose(d,s,o){
    const leader=d.tracks.find(t=>t.id===o.source);
    if(!leader||!D.pitched(leader))throw Error('Выбери опорную дорожку');
    const scene={...s,clips:{...s.clips}},doc={...d,scenes:[scene]};
    const replace=(id,notes)=>{
      const c=s.clips[id],hidden=c.notes.filter(n=>n[0]>=s.bars*32);
      scene.clips[id]={...c,length:0,notes:notes.concat(hidden).sort(R.order)};
    };
    const members=o.members.filter(id=>!o.hold.has(id));
    if(members.includes(o.source)){
      const context=I.context(d,s,leader,{key:o.tonic??-1,mode:o.mode,source:leader.id});
      replace(o.source,writeGuide(s,leader,o,context));
    }
    const key=I.context(d,scene,leader,{key:o.tonic??-1,mode:o.mode,source:leader.id});
    for(const t of d.tracks)if(t!==leader&&members.includes(t.id)&&D.pitched(t))
      replace(t.id,support(scene,t,leader,o,key));
    if(o.kit&&members.includes(o.kit)){
      // When a held motif only enters on the last beat, the breakdown
      // rest can leave the derived bass empty. Anchor the drums to the
      // surviving motif instead of asking Duo to lock an empty part.
      const low=o.bass&&D.active(scene,o.bass)?o.bass:o.source;
      const heavy=o.slot===2,bridge=o.slot===1;
      const rhythm=D.compose(d,scene,{kit:o.kit,bass:low,guide:o.source,keep:'bass',root:key.root,
        style:bridge?'break':heavy?'half':'drive',variant:o.variant*79+o.slot,
        density:bridge?41:heavy?38:79,dialogue:bridge?68:12,reprise:true});
      let drums=rhythm.kit;
      if(heavy){
        drums=drums.filter(n=>!D.kick(n[1])&&n[0]<32*s.bars-8);
        for(const [bar,row] of bars(scene,leader).entries())for(const h of row){
          const x=bar*32+h.x;
          if(h.strong&&x<32*s.bars-8)drums.push(event(x,36,118,h.dt,100));
        }
      }
      replace(o.kit,drums);
    }
    const ids={bass:o.bass||o.source,kit:o.kit};
    return {scene,doc,ids,label:names[o.slot],source:o.source,bar:o.bar};
  }
  function stage(d,origin,drafts){
    const used=new Set(d.scenes.map(s=>s.name));
    let tail=origin;
    return drafts.map(({scene,label})=>{
      const copy=S.addScene(d,tail);tail=copy;
      copy.clips=S.copy(scene.clips);
      let name=label,i=1;while(used.has(name))name=label+' '+(++i);
      copy.name=name;used.add(name);return copy;
    });
  }
  return {guides,names,defaults,bars,memory,compose,stage};
})();
