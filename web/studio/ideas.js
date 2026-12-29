// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Local phrase writer. Context analysis and composition do not change the
// project. Only the proposal chosen by the player becomes editable notes.
globalThis.StudioIdeas=(()=>{
  const S=Studio,D=StudioDuo,R=StudioRiff,{range,clamp}=S;
  const names={acid:'Кислота',bass:'Грув баса',riff:'Ритм-гитара',lead:'Мелодия',
    reply:'Ответ',keys:'Аккорды',pad:'Атмосфера',arp:'Арпеджио',chip:'Чип-лид',
    kit:'Барабаны',chop:'Брейк из слайсов',hits:'Удары сэмплом'};
  const presets={acid:'acid',bass:'bass',kit:'kit',steel:'riff',wire:'arp',
    phase:'keys',swarm:'lead',chip:'chip',fm:'reply',fm4:'keys',prism:'pad',vox:'reply'};
  const mod=(n,m=12)=>(n%m+m)%m;
  const minor=[0,2,3,5,7,8,10],major=[0,2,4,5,7,9,11];
  const dorian=[0,2,3,5,7,9,10],mixolydian=[0,2,4,5,7,9,10];
  const modes=new Map([[minor,'минор'],[major,'мажор'],[dorian,'дорийский'],[mixolydian,'миксолидийский']]);
  const modeNames=[...modes.values()];
  const choice=(items,rng)=>items[Math.floor(items.length*rng())];
  const transpose=(t,s)=>(2-Math.round((S.sound(s,t).params.octave??.5)*4))*12;
  const live=(s,t)=>!t.mute&&!s.clips[t.id]?.silent&&D.active(s,t.id);
  function role(t,s){
    if(t.engine==='sample')return s.clips[t.id]?.slices?'chop':'hits';
    if(t.engine==='acid'||t.engine==='kit')return t.engine;
    if(D.bassIn(s,t))return 'bass';
    if(t.engine==='steel'&&/solo|lead|соло|гитара ii/i.test(t.name+' '+(S.spec('steel').presets[S.sound(s,t).preset]?.name||'')))return 'reply';
    return presets[t.engine];
  }
  function roles(t,s){
    const first=role(t,s);
    if(['sample','kit'].includes(t.engine))return [first];
    return [...new Set([first,...(t.engine==='acid'?['bass','arp','lead']:
      ['riff','bass','keys','lead','reply','arp','pad','chip','acid'])])];
  }
  function canGuide(s,t,role){
    if(role==='kit')return D.pitched(t);
    return t.engine!=='sample'||role!=='bass'||D.drumSource(s,t);
  }
  function defaults(d,s,t,bar=0){
    const others=d.tracks.filter(a=>a!==t&&live(s,a));
    const candidates=others.filter(D.pitched);
    const harmonic=candidates.find(a=>role(a,s)==='riff'||['keys','pad'].includes(role(a,s)));
    const type=role(t,s);
    const bass=candidates.find(a=>D.bassIn(s,a)),kit=others.find(a=>a.engine==='kit');
    const source=harmonic||bass||candidates[0]||(type!=='kit'&&(kit||others.find(a=>D.drumSource(s,a))));
    return {role:type,source:source?.id||'',key:-1,mode:'',feel:'source',density:type==='bass'?68:55,movement:62,
      scope:S.read(s,t.id).notes.length?'bar':'clip',bar,variant:1,lock:''};
  }
  // Count attacks only once per written cycle. Bass and metrically strong
  // chord roots carry extra weight when estimating the key.
  function keyOf(s,input,key,requested){
    const w=range(12).map(()=>0),roots=range(12).map(()=>0);
    for(const t of input){
      const end=R.limit(s,t);
      for(const [x,g] of R.attacks(S.read(s,t.id).notes)){
        if(x>=end)continue;
        const weight=x%32===0?2.8:x%8===0?1.58:1;
        const low=Math.min(...g.map(n=>n[1]));
        for(const [,p,,v,chance] of g){
          const strength=weight*v*chance/12700;
          w[p%12]+=strength;
          if(p===low)roots[p%12]+=strength*(D.bassIn(s,t)?(x%32===0?3:1.5):1);
        }
      }
    }
    let best=-Infinity,result;
    for(const root of key===-1?[4,...range(12)]:[key]){
      for(const scale of modes.keys()){
        if(modeNames.includes(requested)&&modes.get(scale)!==requested)continue;
        const at=i=>w[mod(root+i)];
        const outside=range(12).reduce((v,i)=>v+(scale.includes(i)?0:at(i)),0);
        const score=roots[root]*.95+at(0)*.42+at(7)*.48+at(scale[2])*.49-outside*1.9-
          (scale===dorian||scale===mixolydian?.75:0);
        if(score>best){result={root,scale};best=score}
      }
    }
    // With one pitch class or a fifth there is no evidence of a third.
    // Keep a working scale for the writer, without presenting it as a fact.
    const third=[3,4].filter(i=>w[mod(result.root+i)]>0);
    return {...result,inferred:third.length!==1||third[0]!==result.scale[2],hasPitch:w.some(x=>x>0)};
  }
  function context(d,s,t,o){
    const others=d.tracks.filter(a=>a!==t&&live(s,a));
    const src=o.source===t.id&&D.active(s,t.id)?t:others.find(a=>a.id===o.source);
    const harmonic=src&&D.pitched(src)?src:null;
    const drums=others.filter(a=>D.drumSource(s,a));
    const drumGuide=src?.engine==='kit'||o.role==='bass'&&drums.includes(src);
    const kit=drums.includes(src)?src:drums.find(a=>a.id===o.kit)||drums.find(a=>a.engine==='kit')||drums[0];
    const bass=others.find(a=>D.pitched(a)&&D.bassIn(s,a));
    const input=others.filter(D.pitched);
    if((!input.length||D.bassIn(s,t)||harmonic===t)&&D.pitched(t)&&D.active(s,t.id))input.push(t);
    const key=keyOf(s,input,o.key,o.mode);
    const groove=D.pulses(s,harmonic?.id),kicks=D.drumPulses(d,s,kit?.id,D.kick);
    const rhythm=drumGuide?kicks:src&&!harmonic?
      (D.drumSource(s,src)?D.drumPulses(d,s,src.id):D.pulses(s,src.id)):groove;
    // Ignore ornamental bass pickups as harmony changes. Hold the first
    // chord across any silence preceding its first attack.
    const changes=groove.map(row=>{
      if(!harmonic)return new Map();
      const threshold=Math.min(48,.6*Math.max(0,...[...row.values()].map(h=>h.v)));
      const a=[...row].sort((a,b)=>a[0]-b[0]).filter(([,h])=>h.v>=threshold);
      return new Map(a.filter(([i,h],j)=>h.voices>1||j===0||i%8===0&&h.v>77||h.gate>260));
    });
    const roots=D.harmony(changes,key.root,key.root);
    const swing=t.swing<0?d.swing:t.swing;
    const grid=o.feel==='grid',pulseSwing=S.swingOf(d,src),kickSwing=S.swingOf(d,kit);
    // Preserve the source performance in ticks, including unequal track
    // swing. Silence and unaccented even steps do not invent 32nd notes.
    const lag=(bar,i)=>{
      if(grid)return 0;
      const step=rhythm[bar].get(i),hit=step||kicks[bar].get(i);
      return hit?S.align(32*bar+i,hit.dt,step?pulseSwing:kickSwing,swing):i%4===0?0:2;
    };
    const at=(bar,i)=>(bar*32+i)*60+(i&2?1.2*swing:0)+lag(bar,i);
    const space=o.role==='reply'&&harmonic?replySpace(groove,pulseSwing,at):null;
    return {kit,bass,src,harmonic,rhythm,groove,kicks,roots,swing,space,lag,at,grid,...key,trans:transpose(t,s)};
  }
  // Sort the candidate times as well as the note boundaries. An early
  // onset on a straight track can precede a late swung 32nd on the guide.
  function replySpace(groove,sourceSwing,at){
    const intervals=groove.flatMap((row,b)=>[...row].map(([i,h])=>{
      const tick=(b*32+i)*60+(i&2?1.2*sourceSwing:0)+h.dt;
      return [tick,tick+h.gate];
    })).sort((a,b)=>a[0]-b[0]);
    const room=groove.map(()=>[]),cells=groove.flatMap((_,b)=>range(32).map(i=>[at(b,i),b,i]));
    let j=0,end=-Infinity;
    for(const [tick,b,i] of cells.sort((a,b)=>a[0]-b[0])){
      while(j<intervals.length&&intervals[j][0]<=tick)end=Math.max(end,intervals[j++][1]);
      room[b][i]=tick<end?0:(intervals[j]?.[0]??Infinity)-tick;
    }
    return room;
  }
  const sizes={acid:[6,9],lead:[3,7],reply:[2,5],keys:[2,5],pad:[1,2],riff:[4,7],
    arp:[4,11],chip:[4,8],chop:[6,9],hits:[2,7]};
  // Rank several possible attack patterns. Keep a recognisable two-beat
  // cell, then answer it; the last bar leaves a gap for the return.
  function rhythm(role,bar,count,c,o,rng,memory,tail){
    const [min,spread]=sizes[role],pulse=c.rhythm[bar],kicks=c.kicks[bar];
    const short=role==='reply',arp=role==='arp',pad=role==='pad';
    const budget=clamp(Math.round((min+spread*o.density/100)*count/32),1,Math.ceil(count/2));
    const slots=range(Math.ceil(count/2)).map(k=>k*2);
    const accents=new Set();
    if(!c.grid){
      for(const row of [pulse,kicks])for(const [i,h] of row){
        if(!(i&1)||h.v<42)continue;
        if(short){
          // Answer the displaced phrase in its own subdivision. Never
          // double a held chord just because it falls between grid lines.
          for(const x of [i+2,i+4,i+6])if(x<count&&!pulse.has(x)&&
            (!c.space||c.space[bar][x]>=48)){accents.add(x);break}
        }else if(i<count)accents.add(i);
      }
    }
    slots.push(...accents);
    const weights=[];
    for(const i of slots){
      const hit=pulse.get(i),loud=hit?hit.v/100:0;
      const room=c.space?.[bar][i];
      const pickup=short&&(pulse.has(i-2)||pulse.has(i-4));
      const rest=room>=48?3.8:0;
      weights[i]=(accents.has(i)?(short?1.1:1.52):0)+(i===0&&!short?2.4:0)+(i%8?0:.52)+(i%4===0&&arp?1:0)+
        (short?-1.8:1.12)*loud+rest+(pickup?(room===0?.65:1.65):0)+(kicks.has(i)?(short?-.28:.5):0)+
        (i%16===0&&pad?1.2:0)+(i%8===6&&!pad?.42:0)+
        (memory?.includes(i)?(i<16?2.5:tail?.16:1.1):0);
    }
    let best,high=-Infinity;
    for(let k=0;k<16;k++){
      const scores=[];
      for(const i of slots)scores[i]=weights[i]+rng()*(1.6+o.movement*.016);
      const list=[];
      for(const i of slots.slice().sort((a,b)=>scores[b]-scores[a])){
        if(list.length===budget)break;
        if(list.some(x=>Math.abs(x-i)<2||
          (c.at(bar,i)-c.at(bar,x))*Math.sign(i-x)<52))continue;
        list.push(i);
      }
      list.sort((a,b)=>a-b);
      let value=(list.length-budget)*2;
      for(const [j,i] of list.entries()){
        value+=weights[i]*.55;
        if(i>=16&&list.includes(i-16))value+=.78;
        if(i>=16&&!list.includes(i-16)&&i>=24)value+=.45;
        if(i-list[j-2]===4&&!arp)value-=.7;
        if(i-list[j-1]>12&&!pad)value-=.9;
        if(pad&&i-list[j-1]<8)value-=2.4;
        if(tail&&i===count-2)value-=.7;
      }
      if(list.length>2&&list.every(i=>i%4===0)&&!arp)value-=.85;
      if(count>=24&&list.length>1&&!list.some(i=>i>=16))value-=2;
      value+=rng()*1.4;
      if(value>high){best=list;high=value}
    }
    if(pad&&count===32&&best.length===2&&best[0]===0&&!accents.size){
      const turns=[...pulse.keys()].filter(x=>x>=10&&x<=22&&(!c.grid||x%2===0));
      best[1]=choice(turns.length?turns:[12,14,16,16,20],rng);
    }
    return best;
  }
  function degree(c,root,offset){
    const ranks=c.scale.map(n=>mod(n+c.root-root)).sort((a,b)=>a-b);
    if(ranks[0]!==0)ranks.unshift(0);
    return ranks[mod(offset,ranks.length)]+12*Math.floor(offset/ranks.length);
  }
  // Search inversions and octave placements for the nearest voicing.
  function voiceLead(chord,previous){
    let best,score=Infinity;
    for(let rot=0;rot<chord.length;rot++)for(const shift of [-12,0,12]){
      const notes=chord.slice(rot).concat(chord.slice(0,rot).map(n=>n+12)).map(p=>p+shift);
      if(notes[0]<43||notes.at(-1)>83||notes.some((p,i)=>i>0&&p<=notes[i-1]))continue;
      const cost=notes.reduce((sum,p,i)=>sum+Math.abs(p-(previous?.[i]??(51+i*5))),0);
      if(cost<score){score=cost;best=notes}
    }
    return best||chord;
  }
  function pitchedPhrase(s,t,c,o,ceiling,slides){
    const role=o.role,poly=role==='pad'||role==='keys',guitar=role==='riff',acid=role==='acid';
    const chopped=role==='chop',sliceCount=s.clips[t.id]?.slices?.pads.length||1;
    const rng=D.random(7963*o.variant+Object.keys(names).indexOf(role)*53),movement=o.movement/100;
    const motif=[0,choice([2,4,7],rng),choice([-2,1,3,4],rng),choice([0,2,5],rng)];
    const order=choice([[0,2,4,7,4,2],[0,4,7,2],[7,4,2,0,2,4],[0,7,4,2,6,4],[0,4,2,6,4,2],[0,2,4,6,8,6,4,2]],rng);
    const colour=choice([[0,2,4,6],[0,2,4,8],[0,4,7,8],[0,3,4,7],[0,2,5,7]],rng);
    const progression=choice([[0,0,5,4],[0,2,5,3],[0,5,0,6],[0,3,5,4]],rng);
    const patterns=[],out=[];
    let previous,prior;
    for(let bar=0;bar*32<ceiling;bar++){
      const len=Math.min(32,ceiling-bar*32);
      const tail=bar%4===3||bar>0&&bar===Math.floor((ceiling-1)/32);
      const times=rhythm(role,bar,len,c,o,rng,patterns[bar%2],tail);
      patterns.push(times);
      const replies=times.filter(i=>i>=16);
      const echo=choice(replies.length?replies:times,rng);
      const accents=new Set([times[0],echo]);
      const pairs=times.filter((i,j)=>times[j+1]-i<=4);
      const bend=choice(pairs,rng);
      const indices=new Map();
      for(const [j,i] of times.entries()){
        const x=bar*32+i,kick=c.kicks[bar].get(i);
        const prominent=accents.has(i)||kick?.v>109&&rng()<.5;
        const leadIn=tail&&i>=24;
        const dt=c.lag(bar,i);
        const until=times[j+1]===undefined?(bar*32+len)*60:c.at(bar,times[j+1]);
        const gap=Math.max(5,Math.floor(until-c.at(bar,i)));
        const root=c.harmonic?c.roots[x]%12:
          mod(c.root+((poly||guitar)&&o.key===-1?c.scale[progression[bar%4]]:0));
        const interval=k=>degree(c,root,k);
        const base=40+mod(root-4);
        const duration=poly?(role==='pad'?.99:.67):role==='arp'?.65:role==='reply'?.78:
          acid?.4+rng()*.44:guitar?(prominent?.88:.28+rng()*.29):.57+rng()*.36;
        let ticks=Math.max(24,Math.round(Math.min(gap*duration,role==='pad'?1920:poly?500:guitar?325:acid?169:376)));
        const room=c.space?.[bar][i];
        if(room>=48)ticks=Math.min(ticks,Math.floor(room-4));
        let velocity=prominent?116+Math.floor(rng()*10):Math.round(74+25*rng());
        let k=motif[j%motif.length];
        if(i>=16&&indices.has(i-16))k=indices.get(i-16);
        else if(j&&rng()<movement*.55)k+=choice([-2,-1,1,2],rng);
        if(j===0)k=0;
        if(leadIn&&j===times.length-1)k=choice([-1,1,4],rng);
        indices.set(i,k);
        let pitches;
        if(chopped||role==='hits'){
          const hit=i%8===0?0:rng()<.48?Math.floor(i/2):Math.floor(rng()*sliceCount);
          pitches=[chopped?60+hit%sliceCount:60];
          if(role==='hits')ticks=Math.min(gap-4,184);
        }else if(poly){
          // Resolve suspended voicings and vary the top note over a
          // stationary root. Use scale degrees to respect the current mode.
          const steps=i>=16?[0,2,4,colour[3]===6?8:6]:colour;
          const chord=steps.slice(0,role==='pad'||movement>.72?4:3).map(z=>base+12+interval(z));
          if(previous&&chord.length===3&&j%2)chord[2]=base+12+interval(i>=16?6:5);
          pitches=voiceLead(chord,previous);previous=pitches;
          velocity=Math.round(velocity*(role==='pad'?.58:.71));
        }else if(guitar){
          const muted=j&&!prominent&&i%8&&rng()<.46;
          if(muted){pitches=[base];ticks=Math.min(ticks,75);velocity=78}
          else{
            const low=base+(j&&i%8&&rng()<movement*.46?interval(choice([-1,2,3],rng)):0);
            pitches=prominent?[low,low+7,low+12]:[low,low+7];
          }
        }else if(acid){
          if(j&&i%8===0&&rng()<.68)k=0;
          if(j&&rng()<movement*.18)k=7;
          let p=base+interval(k);
          if(p===prior&&j&&rng()<.55)p+=degree(c,p,choice([4,7],rng));
          while(p>60)p-=12;
          pitches=[p];prior=p;
          if(i===bend||pairs.includes(i)&&rng()<movement*.39)slides.add(x);
        }else{
          const offset=role==='arp'?order[(j+bar%2)%order.length]:k;
          let p=base+12+interval(offset)+(role==='chip'?12:0);
          // Neighbours are degrees of the repeated pitch. Stepping from
          // the chord root here could turn a diatonic F into F sharp.
          if(j&&p===prior&&role!=='arp')p+=degree(c,p,choice([1,2,-1],rng));
          if(prior&&role!=='arp'&&role!=='chip'){
            while(p-prior>8)p-=12;
            while(prior-p>8)p+=12;
          }
          // Fold the register by octaves. Hard clipping piles unrelated
          // notes on C sharp or B, even when neither is in the mode.
          while(p<49)p+=12;
          while(p>83)p-=12;
          pitches=[p];prior=p;
        }
        for(const [v,p] of pitches.entries()){
          const pitch=clamp(p+(chopped||role==='hits'?0:c.trans),0,127);
          const lag=clamp(dt+(guitar?(j%2?pitches.length-v-1:v)*3:poly?v*2:0),x?-30:0,59);
          out.push([x,pitch,Math.max(1,Math.round(ticks/60)),velocity,100,1,lag,ticks]);
        }
      }
    }
    return out;
  }
  function bounds(s,t,o){
    const end=R.limit(s,t);
    const start=o.scope==='clip'?0:o.scope==='tail'?Math.max(0,end-8):
      32*clamp(o.bar,0,Math.ceil(end/32)-1);
    return [start,o.scope==='bar'?Math.min(end,start+32):end];
  }
  // A picked string can leave a hole under the kick or play a short
  // percussive rake into an accent. Keep sustained 808s out of this pass.
  function articulate(notes,c,o){
    const rng=D.random(401*o.variant+16),rakes=[];
    let last=-20;
    for(const [j,n] of notes.entries()){
      const next=notes[j+1];
      if(!next||n[0]>>5!==next[0]>>5||next[0]-n[0]<6)continue;
      const x=next[0]-2;
      const kick=c.kicks[x>>5],right=kick.has(next[0]%32);
      const space=x-last>=12&&!kick.has(x%32)&&x%8!==0;
      if(space&&o.density>=45&&rng()<(right?.96:.38)){
        const ghost=[x,n[1],1,Math.floor(34+16*rng()),100,1,2,33];
        const room=R.at(ghost,c.swing)-R.at(n,c.swing)-22;
        R.duration(n,Math.min(R.gate(n),room,218));
        rakes.push(ghost);last=x;
      }else if(o.style!=='half'&&rng()<.68){
        R.duration(n,Math.min(R.gate(n),Math.round(130+123*rng())));
      }
    }
    return notes.concat(rakes).sort(R.order);
  }
  function compose(d,s,t,o,locked=[]){
    if(!roles(t,s).includes(o.role))throw Error('Выбери подходящую роль');
    const c=context(d,s,t,o),[from,to]=bounds(s,t,o),ceiling=R.limit(s,t);
    const inside=n=>n[0]>=from&&n[0]<to;
    const old=S.read(s,t.id);
    let notes;
    const slides=new Set();
    if(o.role==='bass'||o.role==='kit'){
      const kit=o.role==='kit'?t:c.kit,bass=o.role==='bass'?t:c.bass;
      const keep=o.role==='kit'?(bass?'bass':''):(kit?'kit':'');
      const opts={kit:kit?.id||'',bass:bass?.id||'',guide:c.harmonic?.id||'',keep,root:c.root,
        roots:c.roots,scale:c.scale,style:o.style||'break',density:o.density,dialogue:o.movement,variant:o.variant};
      notes=D.compose(d,s,opts)[o.role];
      if(o.role==='bass'&&['steel','wire'].includes(t.engine))notes=articulate(notes,c,o);
    }else notes=pitchedPhrase(s,t,c,o,ceiling,slides);
    let part=notes.filter(inside);
    // A short odd cycle or a fill can lie entirely between planned onsets.
    if(!part.length){
      const n=notes.find(n=>n[0]>=from)||notes.at(-1);
      part=[[from,n?.[1]??t.base,1,96,100,1,0,54]];
    }
    const fixed=locked.filter(inside).sort(R.order);
    const call=n=>n[0]%32<16;
    const keepCall=o.lock==='call'&&fixed.some(call)&&to-from>16;
    if(o.lock&&fixed.length){
      const prior=[...R.attacks(fixed).values()];
      const fresh=[...R.attacks(part).values()];
      if(o.lock==='pulse')part=prior.flatMap((g,j)=>fresh[j%fresh.length].map((n,i)=>{
        const base=g[i%g.length],copy=[...n];copy[0]=base[0];copy[6]=base[6]??0;
        return copy;
      }));
      if(o.lock==='pitch')part=fresh.flatMap((g,j)=>prior[j%prior.length].map((n,i)=>{
        const copy=[...g[i%g.length]];copy[1]=n[1];return copy;
      }));
    }
    part.sort(R.order);
    if(o.role==='acid'||o.role==='bass'){
      for(const [j,n] of part.entries()){
        const next=part[j+1];
        const span=next?R.at(next,c.swing)-R.at(n,c.swing):to*60-R.at(n,c.swing);
        if(o.role==='acid'&&slides.has(n[0])&&next&&n[1]!==next[1]&&span<420)R.link(n,next,c.swing,true);
        else R.duration(n,Math.min(n[7],span-4));
      }
      if(o.role==='acid'&&part.length>=3&&!part.some((n,j)=>R.slide(n,part[j+1],c.swing))){
        const i=part.findIndex((n,j)=>part[j+1]&&n[1]!==part[j+1][1]&&part[j+1][0]-n[0]<=6);
        if(i>=0)R.link(part[i],part[i+1],c.swing,true);
      }
    }
    if(keepCall){
      // Preserve the complete gesture, including linked notes and timing.
      part=fixed.filter(call).map(n=>n.slice()).concat(part.filter(n=>!call(n))).sort(R.order);
    }
    const clip={...old,notes:old.notes.filter(n=>!inside(n)).concat(part).sort(R.order)};
    delete clip.silent;
    const scene={...s,clips:{...s.clips,[t.id]:clip}};
    return {clip,part,from,to,root:c.root,inferred:c.inferred,hasPitch:c.hasPitch,major:c.scale[2]===4,mode:modes.get(c.scale),source:c.src?.name,
      swing:c.swing,doc:{...d,scenes:[scene]}};
  }
  function withPins(v,t,pins){
    if(!StudioPins.count(pins))return v;
    const part=StudioPins.merge(v.part,pins,t.engine==='kit',v.from,v.to);
    const clip={...v.clip,notes:v.clip.notes.filter(n=>n[0]<v.from||n[0]>=v.to).concat(part).sort(R.order)};
    const s=v.doc.scenes[0];
    const doc={...v.doc,scenes:[{...s,clips:{...s.clips,[t.id]:clip}}]};
    return {...v,clip,part,doc};
  }
  return {names,modeNames,role,roles,canGuide,defaults,bounds,compose,context,transpose,articulate,withPins};
})();
