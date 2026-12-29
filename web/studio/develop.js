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
  function topic(s,t,fresh=false){
    const saved=s.motif;
    return !fresh&&saved?.track===t.id?{theme:'saved',bar:saved.bar}:
      {theme:s.id,bar:memory(bars(s,t))};
  }
  function motif(d,s,o){
    if(o.theme==='saved'&&s.motif?.track===o.source)return S.copy(s.motif);
    const origin=!o.theme||o.theme===s.id?s:d.scenes.find(a=>a.id===o.theme);
    if(!origin||o.bar>=origin.bars)throw Error('Выбери такт темы');
    const notes=P.expand(origin,o.source,o.bar).filter(n=>n[4]>0);
    if(!notes.length)throw Error('Выбери такт с нотами');
    for(const n of notes)n[0]%=32;
    const result={track:o.source,name:origin.name,bar:o.bar,notes};
    if(origin===s&&o.take)result.take=o.take;
    return result;
  }
  function defaults(d,s,focus,pair){
    const candidates=guides(d,s);
    const lead=candidates.find(t=>t.id===focus)||candidates.find(t=>t.id===s.motif?.track)||
      candidates.find(t=>D.bassIn(s,t))||
      candidates.find(t=>I.role(t,s)==='riff')||candidates[0];
    if(!lead)return null;
    const kits=active(d,s).filter(t=>t.engine==='kit');
    const kit=pair?kits.find(t=>t.id===pair.kit):kits[0];
    const bass=candidates.find(t=>t.id===pair?.bass)||candidates.find(t=>D.bassIn(s,t));
    const members=candidates.concat(kit?[kit]:[]);
    return {source:lead.id,...topic(s,lead),members:members.map(t=>t.id),kit:kit?.id,
      bass:bass?.id,hold:new Set(),slot:0,variant:1,lockHead:false,space:false};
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
  function writeGuide(s,t,o,key,theme){
    const rows=bars(s,t),hook=bars(theme,t)[0];
    if(!hook?.length)throw Error('Выбери такт с нотами');
    const part=[],bridge=o.slot===1,heavy=o.slot===2;
    const first=hook.find(h=>h.strong),low=D.bassIn(s,t);
    const floor=register(key.root,Math.max(0,first.p-6));
    const v=o.variant-1;
    const strong=hook.filter(h=>h.strong);
    const rng=D.random(o.variant*2377+o.slot*503+o.bar);
    const variant=[2,3,-2,4,-1][v%5];
    // Work in two-bar calls. A change of contour also changes where the
    // reply lands, not just its velocity or the backing arrangement.
    const arc=Math.floor(v/20)%4;
    const turn=Math.floor(v/5)%4;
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
          let x=(h.x-offset)*2;
          if(x<0||x>=32)continue;
          let step=final&&x>=20?0:answer?-1:variant;
          const reply=answer||s.bars===1;
          if(reply&&arc===1){
            // Late answer, compressed towards the end of the bar.
            x=6+Math.floor(x/4)*3;
            step=x<16?1:-2;
          }else if(reply&&arc===2){
            // Answer in the original subdivision with a long tail.
            x=4+x/2;step=x<12?-2:1;
          }else if(reply&&arc===3){
            // Leave the opening beat to the backing band.
            x=8+Math.floor(3*x/4);step=x<20?2:-1;
          }
          if(s.bars===1&&arc)step+=variant;
          if(bar>=2&&!answer&&x>=16)step-=variant>0?1:-1;
          add(x,h,degree(h.p,step,key));
        }
        if(!plan.size)add(0,first,degree(first.p,variant,key));
        if(plan.size===1)add(20,first,degree(first.p,answer?0:variant+2,key));
        // Beyond the five initial transpositions, vary the response in
        // the widest gap. Keep the original augmented attacks as anchors.
        if(turn&&(answer||s.bars===1)){
          const hits=[...plan.values()].sort((a,b)=>a.x-b.x);
          const gaps=hits.map((h,i)=>({h,end:hits[i+1]?.x??32}))
            .sort((a,b)=>(b.end-b.h.x)-(a.end-a.h.x));
          const {h,end}=gaps[0];
          if(end-h.x>=5){
            const x=turn===1?end-2:turn===2?h.x+2:h.x+Math.floor((end-h.x)/2);
            add(x,{...h,p:h.source},degree(h.p,[0,-1,2,1][turn],key));
          }else if(hits.length>1){
            const target=hits[1+(turn-1)%(hits.length-1)];
            target.p=degree(target.p,[0,-1,2,1][turn],key);
          }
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
        // Contrast a busy opening with a held note. The following bar
        // answers the call instead of repeating the same run of chugs.
        const tail=[...plan.keys()].filter(x=>x>=anchor).sort((a,b)=>a-b);
        if(tail.length>=3&&!answer){
          for(const x of tail.slice(1))if(x-tail[0]<8)plan.delete(x);
        }
        if(tail.length&&answer&&!final&&anchor<=20){
          const h=plan.get(tail[0]);
          h.p=degree(h.source,variant>0?variant:2,key);
        }
        if(o.ending&&final&&anchor<=24){
          for(const x of plan.keys())if(x>=anchor)plan.delete(x);
          add(16,first,first.p);
        }
      }
      if(o.lockHead&&bar%2===0&&hook.some(h=>h.x<16)){
        for(const x of plan.keys())if(x<16)plan.delete(x);
        for(const h of hook)if(h.x<16)add(h.x,h,h.p,true);
      }
      if(o.space&&plan.size>1){
        for(const x of plan.keys())if(x>=16&&x<28&&plan.size>1)plan.delete(x);
      }
      const ordered=[...plan.values()].sort((a,b)=>a.x-b.x);
      for(const [i,h] of ordered.entries()){
        const x=bar*32+h.x;
        if(h.preserve){
          part.push(...h.group.map(([at,...data])=>[x,...data]));continue;
        }
        const stop=heavy&&final?24:32;
        const gap=Math.max(1,(ordered[i+1]?.x??stop)-h.x);
        let ticks=heavy?Math.min(119,44*gap):bridge?gap*55:Math.min(620,54*gap);
        if(o.space&&h.x<16)ticks=Math.min(ticks,Math.max(1,(16-h.x)*60-h.dt-8));
        if(o.ending&&final&&h.x===16)ticks=840;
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
  function support(d,s,t,lead,o,key){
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
      const put=(x,p,v,dt,source=lead)=>{
        if(x<0||x>=(heavy&&final?24:32)||events.has(x))return;
        if(o.space&&!bass&&x>=16&&x<28)return;
        const shift=S.align(32*bar+x,dt,S.swingOf(d,source),S.swingOf(d,t));
        events.set(x,{x,p,v,dt:shift});
      };
      if(rhythm||heavy){
        for(const [i,h] of motif.entries()){
          if(!rhythm&&i&&i!==motif.length-1)continue;
          // The breakdown doubles the accents. A chorus or bridge keeps
          // structural changes and lets the bass sustain under the riff.
          if(bass&&!heavy&&i>0){
            const last=[...events.values()].at(-1);
            const step=bar*32+h.x,change=key.roots[step]!==key.roots[step-1];
            if(last&&h.x-last.x<(bridge?10:7)&&!(change&&h.x%8===0))continue;
          }
          if(!bass&&!heavy&&h.x%8!==0&&i&&h.x-motif[i-1].x<=2&&i<motif.length-1)continue;
          let p=register(h.p,base-2);
          // For a chord, follow a recognised fundamental through inversions.
          if(h.group.length>1)p=register(key.roots[bar*32+h.x],base-2);
          put(h.x,p,!rhythm?84:i===0?119:Math.min(119,h.v+5),h.dt);
        }
        if(bass&&!heavy&&events.size&&!(o.ending&&final)){
          // Bring one displaced pickup back from the actual bass take.
          const pickup=own[bar].filter(h=>h.strong&&h.x>=12&&h.x<=29&&h.x%8&&
            [...events.keys()].every(x=>Math.abs(x-h.x)>=(bridge?6:3)))
            .sort((a,b)=>b.v-a.v||b.x-a.x)[0];
          if(pickup)put(pickup.x,register(key.roots[bar*32+pickup.x],base-2),
            Math.min(101,pickup.v),pickup.dt,t);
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
          if(i%2===0)put(h.x,h.p-trans,100,h.dt,t);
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
        let gate=heavy?Math.min(bass?138:110,span*42):Math.min(bridge?697:467,span*(bass?51:55));
        if(o.space&&!bass&&h.x<16)gate=Math.min(gate,Math.max(1,(16-h.x)*60-h.dt-8));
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
    const hook=motif(d,s,o),theme={bars:1,clips:{[o.source]:{...s.clips[o.source],length:0,notes:hook.notes}}};
    const scene={...s,motif:hook,clips:{...s.clips}},doc={...d,scenes:[scene]};
    const replace=(id,notes)=>{
      const c=s.clips[id],hidden=c.notes.filter(n=>n[0]>=s.bars*32);
      // Pins include rests and both halves of the selected sixteenth.
      // Apply them before deriving the other voices, in dependency order.
      for(const layer of o.locks||[])if(layer.id===id)notes=P.merge(notes,layer.pins,id===o.kit,0,s.bars*32);
      scene.clips[id]={...c,length:0,notes:notes.concat(hidden).sort(R.order)};
    };
    const members=o.members.filter(id=>!o.hold.has(id));
    if(members.includes(o.source)){
      const context=I.context(d,o.theme&&o.theme!==s.id?theme:s,leader,{key:o.tonic??-1,mode:o.mode,source:leader.id});
      replace(o.source,writeGuide(s,leader,o,context,theme));
    }
    const key=I.context(d,scene,leader,{key:o.tonic??-1,mode:o.mode,source:leader.id});
    for(const t of d.tracks)if(t!==leader&&members.includes(t.id)&&D.pitched(t))
      replace(t.id,support(d,scene,t,leader,o,key));
    if(o.kit&&members.includes(o.kit)){
      // When a held motif only enters on the last beat, the breakdown
      // rest can leave the derived bass empty. Anchor the drums to the
      // surviving motif instead of asking Duo to lock an empty part.
      const low=o.bass&&D.active(scene,o.bass)?o.bass:o.source;
      const heavy=o.slot===2,bridge=o.slot===1;
      const live=D.active(scene,low);
      const rhythm=D.compose(d,scene,{kit:o.kit,bass:live?low:'',guide:o.source,keep:live?'bass':'',root:key.root,
        style:bridge?'break':heavy?'half':'drive',variant:o.variant*79+o.slot,
        density:bridge?41:heavy?38:79,dialogue:bridge?68:12,reprise:true});
      let drums=rhythm.kit;
      if(heavy){
        drums=drums.filter(n=>!D.kick(n[1])&&n[0]<32*s.bars-8);
        for(const [bar,row] of bars(scene,leader).entries())for(const h of row){
          const x=bar*32+h.x;
          if(h.strong&&x<32*s.bars-8)drums.push(event(x,36,118,S.align(x,h.dt,
            S.swingOf(d,leader),S.swingOf(d,d.tracks.find(t=>t.id===o.kit))),100));
        }
      }
      if(o.ending){
        const last=s.bars*32-16;
        drums=drums.filter(n=>n[0]<last);
        drums.push(event(last,36,123,0,100),event(last,49,116,0,360));
      }
      replace(o.kit,drums);
    }
    const ids={bass:o.bass||o.source,kit:o.kit};
    return {scene,doc,ids,label:names[o.slot],source:o.source,bar:o.bar};
  }
  // Form previews may own tracks that do not yet exist in the real
  // project. Use the audition IDs until the entire edit is accepted.
  function fromPair(d,draft,o,pins=P.create()){
    const {scene,doc,ids}=draft;
    const project={...d,next:doc.next,tracks:doc.tracks,
      scenes:d.scenes.map(s=>s.id===scene.id?scene:s)};
    const f=defaults(project,scene,o.guide||ids.bass,ids);
    if(!f)return null;
    // A newly auditioned lead takes precedence over inherited memory.
    if(f.source===ids.bass&&o.keep!=='bass'){
      const bass=project.tracks.find(t=>t.id===ids.bass);
      Object.assign(f,topic(scene,bass,true));
    }
    if([0,1,2].includes(o.slot))f.take=String.fromCharCode(65+o.slot)+' · '+o.variant;
    if(o.keep&&f.members.includes(ids[o.keep]))f.hold.add(ids[o.keep]);
    if(P.count(pins))f.locks=[{id:ids.bass,pins},{id:ids.kit,pins}];
    f.tonic=o.guide?(o.tonic??-1):o.root;f.mode=o.mode;
    return {project,scene,settings:f};
  }
  // Count the sounding positions and pitches only. A new velocity, a
  // longer tail or a new drum fill cannot turn a recycled tune into a new one.
  function signature(s,o){
    const ids=o.hold.has(o.source)?o.members.filter(id=>!o.hold.has(id)):[o.source];
    return ids.map(id=>{
      const length=S.cycle(s,id),limit=s.bars*32;
      const audible=S.read(s,id).notes.filter(n=>n[4]&&n[0]<Math.min(length,limit)).slice().sort(R.order);
      let line='';
      if(audible.length)for(let start=0;start<limit;start+=length){
        for(const [x,p] of audible)if(start+x<limit)line+=String.fromCharCode(start+x+1,p+1);
      }
      return line;
    }).join('\0');
  }
  function choices(d,s,o){
    const seen=new Set(d.scenes.filter(a=>a.bars===s.bars).map(a=>signature(a,o)));
    seen.add(signature(s,o));
    return {seen,seeds:[],index:-1,exhausted:false};
  }
  // Retain only the seed and score signature for navigation. Keep a
  // bounded amount of work on the UI thread even with very long scenes.
  function choose(d,s,o,list,delta=0){
    const {seeds,seen}=list;
    const index=Math.max(0,list.index+delta);
    if(index<seeds.length){
      list.index=index;
      return compose(d,s,{...o,variant:seeds[index]});
    }
    const start=(seeds.at(-1)||0)+1;
    const limit=o.members.every(id=>o.hold.has(id))?1:S.clamp(Math.floor(56/s.bars),2,12);
    let first;
    for(let i=0;i<limit;i++){
      const variant=start+i,draft=compose(d,s,{...o,variant});
      first??=draft;
      const key=signature(draft.scene,o);
      if(seen.has(key))continue;
      seen.add(key);seeds.push(variant);list.index=seeds.length-1;list.exhausted=false;
      return draft;
    }
    list.exhausted=true;
    if(seeds.length)return null;
    // One locked note may not admit a rewrite. The accompanying voices
    // can still be useful, so keep the initial audition with a warning.
    seeds.push(start);list.index=0;return first;
  }
  // The reprise is the chosen chorus with a written ending. Earlier bars
  // must survive exactly, even if a change to the final cadence shifts the
  // harmony analysis of the whole scene.
  function reprise(d,s,o,chorus){
    const closing=compose(d,s,{...o,slot:0,ending:true});
    const cut=(s.bars-1)*32+16;
    for(const id of o.members){
      if(o.hold.has(id))continue;
      const a=chorus.scene.clips[id],b=closing.scene.clips[id];
      b.notes=a.notes.filter(n=>n[0]<cut).map(n=>n.slice()).concat(b.notes.filter(n=>n[0]>=cut));
    }
    return {...closing,label:'Возврат'};
  }
  function sequence(d,s,o,chorus,middle,includeBase=false){
    const list=[chorus,middle,reprise(d,s,o,chorus)];
    if(includeBase)list.unshift({doc:d,scene:s,label:'Тема'});
    return list;
  }
  function stage(d,origin,drafts){
    const used=new Set(d.scenes.map(s=>s.name));
    const {doc}=drafts[0];
    const added=doc.tracks.slice(d.tracks.length);
    if(added.length){
      d.tracks.push(...S.copy(added));d.next=doc.next;
    }
    let tail=origin;
    return drafts.map(({scene,label})=>{
      const copy=S.addScene(d,tail);tail=copy;
      copy.clips=S.copy(scene.clips);
      if(scene.motif)copy.motif=S.copy(scene.motif);else delete copy.motif;
      let name=label,i=1;while(used.has(name))name=label+' '+(++i);
      copy.name=name;used.add(name);return copy;
    });
  }
  return {guides,names,defaults,bars,memory,topic,motif,compose,stage,fromPair,signature,choices,choose,sequence};
})();
