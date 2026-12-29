// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Offline arrangement. A proposal is made of ordinary notes, independent of
// the transport, the audio RNG and the project it was derived from.
globalThis.StudioDuo=(()=>{
  const S=Studio,{range,clamp}=S;
  const kick=p=>p===35||p===36;
  const pitched=t=>t.engine!=='kit'&&t.engine!=='sample';
  const nominalBass=t=>t.engine==='bass'||t.engine==='acid'||/bass|бас|808|303/i.test(t.name+' '+(S.spec(t.engine)?.presets[t.preset]?.name||''));
  // A local patch overrides a track's factory preset in this scene.
  const bassIn=(s,t)=>nominalBass({...t,preset:S.sound(s,t).preset});
  function active(s,id){
    const end=Math.min(s.bars*32,S.cycle(s,id));
    return S.read(s,id).notes.some(n=>n[4]&&n[0]<end);
  }
  const drumSource=(s,t)=>t?.engine==='kit'||(t?.engine==='sample'&&!t.mute&&!s.clips[t.id]?.silent&&
    !!s.clips[t.id]?.slices&&active(s,t.id));
  const decoded=new WeakMap();
  const drumPitch={kick:36,snare:38,hat:42,other:47};
  function readDrums(d,s,id){
    const clip=S.read(s,id),track=d.tracks.find(t=>t.id===id);
    if(track?.engine!=='sample')return clip.notes;
    const map=clip.slices,asset=d.assets[track.asset];
    if(!map||!asset||clip.silent||track.mute)return [];
    let cached=decoded.get(asset);
    if(cached?.data!==asset.data){
      cached={data:asset.data,pcm:S.decode(asset.data)};
      decoded.set(asset,cached);
    }
    const reverse=track.params.reverse>.5;
    const hits=map.pads.map((pad,i)=>{
      if(!pad.level||pad.role==='ignore')return null;
      const {role,rms}=StudioSlices.analyze(cached.pcm,map,i,reverse);
      const p=drumPitch[pad.role??role];
      if(p===undefined)return null;
      return {p,gain:pad.level/100*Math.min(1,.4+1.5*Math.sqrt(rms))};
    });
    const notes=[];
    for(const n of clip.notes){
      const hit=hits[n[1]-60];
      if(!hit)continue;
      const copy=n.slice();
      copy[1]=hit.p;
      copy[3]=Math.min(127,n[3]*hit.gain);
      notes.push(copy);
    }
    return notes;
  }
  function drumPulses(d,s,id,test){
    return pulses(s,id,test,readDrums(d,s,id));
  }
  function defaults(d,s,focus){
    const pool=d.tracks.filter(pitched);
    const choose=list=>list.find(t=>t.id===focus)||list.find(t=>active(s,t.id)&&!t.mute&&!s.clips[t.id]?.silent)||list[0];
    const drums=d.tracks.filter(t=>drumSource(s,t));
    // Retain the kit as the default in existing mixed projects. Focusing
    // a playing break takes precedence, including over a playing kit.
    const kitsFirst=drums.filter(t=>t.engine==='kit').concat(drums.filter(t=>t.engine==='sample'));
    const kit=choose(kitsFirst)?.id||'';
    const bass=choose(pool.filter(t=>bassIn(s,t)))?.id||'';
    const guides=pool.filter(t=>t.id!==bass&&active(s,t.id)&&!t.mute&&!s.clips[t.id]?.silent);
    const guide=guides.find(t=>t.id===focus)||choose(guides.filter(t=>/rhythm|riff|ритм|рифф/i.test(t.name)))||choose(guides);
    const haveKit=active(s,kit),haveBass=active(s,bass);
    const sliced=!!s.clips[kit]?.slices;
    const keep=sliced?'kit':haveBass&&(!haveKit||focus===bass)?'bass':haveKit&&(!haveBass||focus===kit)?'kit':'';
    const first=S.read(s,bass).notes.find(n=>n[4]&&n[0]<Math.min(s.bars*32,S.cycle(s,bass)));
    return {kit,bass,guide:guide?.id||(haveBass?bass:''),keep,root:(first?.[1]??4)%12,style:'break',density:52,dialogue:50,variant:1};
  }
  function random(seed){
    let x=(Math.imul(seed,0x9e3779b1)^0x21f0aaad)>>>0;
    return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296};
  }
  // A chord counts as one attack. Read only the audible portion of a cycle,
  // including cycles that restart in the middle of the next bar.
  function pulses(s,id,test=()=>true,notes=S.read(s,id).notes){
    const bars=range(s.bars).map(()=>new Map()),length=S.cycle(s,id);
    for(const [x,p,len,v,prob,,dt=0,gate=len*60] of notes){
      if(x>=length||!prob||!test(p))continue;
      for(let pos=x;pos<32*s.bars;pos+=length){
        const row=bars[pos>>5],i=pos%32,prev=row.get(i);
        row.set(i,{p:Math.min(prev?.p??127,p),v:Math.max(prev?.v??0,v*prob/100),
          dt:prev&&prev.p<=p?prev.dt:x?dt:Math.max(0,dt),gate:Math.max(prev?.gate??0,gate),voices:(prev?.voices||0)+1,tones:(prev?.tones||0)|(1<<(p%12))});
      }
    }
    return bars;
  }
  function harmony(groove,fallback,tonic){
    // Recognise complete major and minor triads even when the root is
    // above the fifth. For dyads or ambiguous stacks keep the lowest note.
    function chord({p,tones,voices}){
      const has=i=>tones&(1<<(i%12));
      const candidates=range(12).filter(i=>has(i)&&has(i+7)&&(has(i+3)||has(i+4)));
      if(candidates.length===1)return candidates[0];
      // A repeated tonic above a moving low voice can form an incomplete
      // seventh or a suspended chord. Don't follow every guitar inversion.
      if(tonic!==undefined&&voices>1&&has(tonic)&&
         (has(tonic+3)||has(tonic+4)||has(tonic+7)||has(tonic+10)))return tonic;
      return p;
    }
    let root=fallback;
    // A pickup or a rest may delay the first chord. Do not invent
    // an extra tonic in the space before it.
    for(const row of groove)if(row.size){
      root=chord(row.get(Math.min(...row.keys())));break;
    }
    const roots=[];
    for(const row of groove)for(let i=0;i<32;i++){
      if(row.has(i))root=chord(row.get(i));
      // E1–D#2, independent of any octave transposition in the patch.
      roots.push(28+(root+8)%12);
    }
    return roots;
  }
  // Measure the extra chance of a bass onset given a kick *at the same
  // metrical position*. Don't learn a relationship just from two downbeats.
  // Count written bars once, not repeated short clips or empty track tails.
  function profile(d,kit,bass){
    const cells=range(16).map(()=>[0,0,0,0]);
    let count=0;
    for(const s of d.scenes){
      if(!kit||!bass||!s.clips[kit]||!s.clips[bass]||s.clips[kit].silent||s.clips[bass].silent)continue;
      const end=Math.min(s.bars*32,S.cycle(s,kit),S.cycle(s,bass));
      function attacks(notes,accept){
        const times=new Set();
        for(const [x,p,,v,prob,,dt=0] of notes){
          if(x<end&&prob&&accept(p))times.add(Math.round((x+dt/60)/2));
        }
        return times;
      }
      const k=attacks(readDrums(d,s,kit),kick),b=attacks(S.read(s,bass).notes,()=>true);
      for(let bar=0;bar<Math.floor(end/32);bar++){
        const grid=range(16).map(i=>i+bar*16);
        if(!grid.some(i=>k.has(i))||!grid.some(i=>b.has(i)))continue;
        count++;
        for(const i of grid){
          const q=cells[i%16],j=k.has(i)?2:0;
          q[j]++;if(b.has(i))q[j+1]++;
        }
      }
    }
    const lift=cells.map(([a,b,c,d])=>a>=2&&c>=2?d/c-b/a:null);
    const known=lift.filter(x=>x!==null);
    return {count,lift,mean:known.length?known.reduce((a,b)=>a+b,0)/known.length:null};
  }
  const overlap=(a,b)=>a.filter(i=>b.includes(i)).length;
  function lock(a,b){
    if(!a.length||!b.length)return 0;
    const n=overlap(a,b);
    return .8*n/a.length+.2*n/b.length;
  }
  const beat=i=>i%8===0?1:i%4===0?.55:i%2===0?.25:0;
  const weight=n=>n?Math.min(1.4,n.v/117+(n.voices>1?.25:0)+(n.gate>=170?.1:0)):0;
  const sorted=m=>[...m.keys()].sort((a,b)=>a-b);
  // Greedy weighted sampling without replacement. Discourage strings of
  // neighbouring hits, especially on fast tempos. Never let a flam win twice.
  function pick(pool,count,score,rand,start=[]){
    const out=start.slice(),choices=pool.map(i=>[i,score(i)+rand()*1.55]);
    while(out.length<count){
      let best=-Infinity,next;
      for(const [i,value] of choices){
        if(out.some(x=>Math.abs(x-i)<2))continue;
        const v=value-(out.some(x=>Math.abs(x-i)===2)?.58:0);
        if(v>best){best=v;next=i}
      }
      if(next===undefined)break;
      out.push(next);
    }
    return out.sort((a,b)=>a-b);
  }
  function pairBar(f,rand){
    const {riff,low,drums,back,style,keep,dialogue,density,prev,ending,stats}=f;
    const answer=f.bar%2===1,heavy=style==='drive',half=style==='half';
    const anchors=sorted(riff).filter(i=>weight(riff.get(i))>=.7);
    const pool=[...new Set([...range(16).map(i=>i*2),...riff.keys(),...low.keys(),...drums.keys()])];
    const open=pool.filter(i=>i<ending),fixedBass=sorted(low),fixedKick=sorted(drums);
    // Keep a written attack (or a rest) in the candidate pool from the
    // beginning, so the other player can answer it. Pins beat any reprise.
    const forced={k:[],b:[]},free={};
    for(const part of ['k','b']){
      const fixed=f.constraints?.[part];
      if(fixed)for(const [i,n] of fixed)if(n)forced[part].push(i);
      const reprise=f.returning&&prev&&prev[part].some(i=>i<16);
      if(reprise)for(const i of prev[part])if(i<16&&!fixed?.has(i))forced[part].push(i);
      free[part]=i=>i<ending&&!fixed?.has(i)&&(!reprise||i>=16);
    }
    const allowed={k:open.filter(free.k),b:open.filter(free.b)};
    // Vary the tail of the response and bring the opening accents back
    // two bars later. A new chord or a fixed player can override the motif.
    const reuse=(role,i)=>prev?.[role].includes(i)?(i<16?1.25:.42):0;
    const ref=i=>weight(riff.get(i));
    const delta=i=>stats.lift[Math.round(i/2)%16]??stats.mean??0;
    const couple=clamp(.93-dialogue*.73+(stats.mean??0)*.12,.16,1);
    const offbeat=i=>(i&2)!==0;
    const footing=i=>(i===0?2.4:0)+ref(i)*1.4+beat(i)*(heavy?1.05:.55);
    const kickScore=i=>footing(i)+reuse('k',i)+(offbeat(i)&&!heavy?.45:0)-(back.includes(i)?1.1:0);
    const bassScore=i=>footing(i)+reuse('b',i)+(offbeat(i)&&answer?.44:0)-(f.sliced&&back.includes(i)?.95:0)+
      (f.reply&&!riff.has(i)&&(riff.has(i-2)||riff.has(i-4))?.87:0);
    const kBase=(half?1.65:heavy?3.3:2.5)+density*(heavy?5.4:4.5);
    const bBase=(half?1.6:2.25)+density*(heavy?6:5.4);
    // When a player is fixed, favour their loud attacks over quiet passing
    // notes even if more than one subset has the requested overlap.
    const fixed=keep==='kit'?drums:low;
    const partner=steps=>steps.reduce((sum,i)=>sum+weight(fixed.get(i)),0);
    let best,high=-Infinity;
    for(let n=0;n<18;n++){
      const kCount=Math.max(2,Math.floor(kBase+rand()+(answer?.3:0)-(ending<32?.65:0)));
      const bCount=Math.max(2,Math.floor(bBase+rand()+(answer?.55:0)-(ending<32?1:0)));
      // Either player can propose the initial accents. The other chooses
      // some to share, then spends the remaining attacks in the gaps.
      const bassLeads=keep==='bass'||(!keep&&n%2===1);
      const lead=bassLeads?(keep?fixedBass:pick(allowed.b,bCount,bassScore,rand,forced.b)):
        (keep?fixedKick:pick(allowed.k,kCount,kickScore,rand,forced.k));
      const role=bassLeads?'k':'b',pinned=forced[role];
      const count=bassLeads?kCount:bCount,own=bassLeads?kickScore:bassScore;
      const hits=Math.round(Math.min(lead.length,count)*couple);
      const match=Math.max(hits,lead.length?1:0)-overlap(pinned,lead);
      const shared=pick(lead.filter(free[role]),Math.min(count,pinned.length+match),i=>
        own(i)+delta(i)*.82+weight((bassLeads?low:drums).get(i))*1.55,rand,pinned);
      const second=pick(allowed[role],count,i=>own(i)+(lead.includes(i)?-3:
        lead.some(x=>(i-x===2||i-x===4))?.22+dialogue*.6:0),rand,shared);
      const k=bassLeads?second:lead,b=bassLeads?lead:second;
      const together=overlap(k,b),min=Math.min(k.length,b.length);
      const reply=b.filter(i=>!k.includes(i)&&k.some(x=>i-x===2||i-x===4)).length;
      const backbone=(k.includes(0)?.5:0)+(b.includes(0)?.45:0);
      const score=(keep?partner(keep==='kit'?b:k)*.28:0)+lock(k,anchors)*1.55+lock(b,anchors)*1.22+backbone+
        .64*(lock(k,prev?.k||[])+lock(b,prev?.b||[]))+
        (min?1-Math.abs(together/min-couple)*3:0)+dialogue*reply*.18+
        k.reduce((a,i)=>a+(b.includes(i)?delta(i)*.16:0),0)+rand()*.48;
      if(score>high){best={k,b};high=score}
    }
    return best;
  }
  const note=(x,p,velocity,dt,duration=100)=>[x,p,Math.max(1,Math.round(duration/60)),
    clamp(Math.round(velocity),1,127),100,1,x===0?Math.max(0,dt):dt,duration];
  function drummer(f,plan,rand,out){
    const {back,density,style,bar,ending,riff,low}=f;
    const hit=(i,p,v,dt=0)=>out.push(note(bar*32+i,p,v+rand()*8-4,dt));
    const half=style==='half',drive=style==='drive';
    for(const i of plan.k){
      const shared=plan.b.includes(i);
      hit(i,36,(i===0?116:92)+beat(i)*6+(shared?9:0)+weight(low.get(i)||riff.get(i))*6,
        f.constraints?.b.get(i)||low.has(i)?
          S.align(bar*32+i,f.constraints?.b.get(i)?.[6]??low.get(i)?.dt??0,f.swing,f.kitSwing):
          riff.has(i)?S.align(bar*32+i,riff.get(i).dt,f.guideSwing,f.kitSwing):0);
    }
    for(const i of back)hit(i,38,half?121:111,drive?0:3);
    const skip=new Set(back);
    if(ending<32){
      const run=rand()<.5?[38,47,41]:[48,45,38];
      for(const i of [26,28,30]){
        if(i<ending||skip.has(i))continue;
        hit(i,run[(i-26)/2],i===26?74:i===28?98:114);
        skip.add(i);
      }
    }
    const replies=plan.b.filter(i=>!plan.k.includes(i)).map(i=>i+2);
    const ghosts=[...new Set(back.flatMap(i=>[i-2,i+2]).concat(replies))];
    for(const i of ghosts){
      if(i<=0||i>=ending||i%2||skip.has(i)||plan.k.includes(i)||plan.b.includes(i))continue;
      if(rand()<density*(replies.includes(i)?.85:drive?.25:.43)){hit(i,38,36+rand()*21,5);skip.add(i)}
    }
    for(let i=0;i<ending;i+=2){
      const accent=plan.b.includes(i)&&!plan.k.includes(i);
      if(i===0&&bar%4===0&&f.bars>1){hit(i,49,94);continue}
      const on=i%4===0;
      if(!on&&(skip.has(i)||rand()>(accent?.74:drive?.5*density:.43*density*density)))continue;
      if(half&&density<.39&&!accent&&i%8)continue;
      const open=i%8===4&&!plan.k.includes(i)&&(accent||rand()<density*.36);
      hit(i,open?46:drive&&bar%4>=2?51:42,(i%8===0?81:on?65:46)+(accent?14:0),on?0:3);
    }
  }
  // Pick a short contour once per phrase. A beam of possible bass lines
  // competes on anchor notes, response to the kick, voice leading, room
  // before a fill and the landing on the NEXT chord.
  function bassPath(events,roots,rand,variation,bar){
    const contours=[[0,7,12,7,0,10,7,0],[0,12,7,0,3,5,7,5],
      [0,0,7,10,12,7,5,3],[0,5,7,0,12,10,7,0],[0,3,5,7,0,12,7,5]];
    const theme=contours[(variation+Math.floor(bar/4))%contours.length];
    let beam=[{cost:0,path:[]}];
    for(const [j,e] of events.entries()){
      const root=roots[e.pos],last=j===events.length-1;
      const target=events[j+1]?.held??roots[(events[j+1]?.pos??((bar+1)*32))%roots.length];
      const fixed=j===0||e.change||e.held!==undefined;
      const options=new Set([e.held??root]);
      if(!fixed){
        for(const off of [7,12,...(e.shared?[]:[5,...e.colour])])
          if(root+off<=51)options.add(root+off);
        if(e.pickup)options.add(target+(root>target?1:-1));
      }
      const want=theme[(j+(bar%2&&e.i>=16?2:0))%theme.length];
      const next=[];
      for(const pitch of options){
        const interval=pitch-root;
        const taste=rand()*1.42+(interval===want?1.5:0)+
          (interval===0?(e.shared?1.72:.55):interval===7?.48:interval===12?.63:0)+
          (e.pickup&&Math.abs(pitch-target)===1?1.56:0);
        for(const candidate of beam){
          const before=candidate.path.at(-1),leap=Math.abs(pitch-(before??root));
          const repeat=leap===0&&j>0;
          const cost=candidate.cost-taste+Math.max(0,leap-7)*.12+
            (repeat?(candidate.path.at(-2)===pitch?2.95:e.shared?.4:1.26):0)+
            (last?Math.min(12,Math.abs(pitch-target))*.06:0)+
            (j>1&&pitch===candidate.path.at(-2)&&leap>=10?.75:0);
          next.push({cost,path:[...candidate.path,pitch]});
        }
      }
      next.sort((a,b)=>a.cost-b.cost);
      beam=next.slice(0,7);
    }
    return beam[0].path;
  }
  function bassist(f,plan,rand,out){
    const {bar,roots,drums,riff,density,style,ending,transpose,swing}=f;
    let tones=0;
    const events=plan.b.map(i=>{
      const pos=bar*32+i,shared=plan.k.includes(i);
      const held=f.constraints?.b.get(i);
      const kick=f.constraints?.k.get(i),pulse=drums.get(i);
      const dt=held?(held[6]||0):kick||pulse?
        S.align(pos,kick?.[6]??pulse?.dt??0,f.kitSwing,swing):
        riff.has(i)?S.align(pos,riff.get(i).dt,f.guideSwing,swing):shared?0:3;
      const at=pos*60+(pos?dt:Math.max(0,dt))+(i&2?Math.round(1.2*swing):0);
      for(const [x,n] of riff)if(x<=i)tones=n.tones;
      const major=!!(tones&(1<<((roots[pos]+4)%12)));
      const colour=f.scale?[3,4,9,10].filter(n=>f.scale.includes((roots[pos]+n-f.key)%12)):
        [major?4:3,major?9:10];
      return {pos,i,shared,dt,at,colour,held:held?held[1]-transpose:undefined,
        change:riff.has(i)&&roots[pos-1]!==roots[pos]};
    });
    for(const [j,e] of events.entries()){
      const following=events[j+1];
      const boundary=(bar*32+ending)*60-(ending===32?30:0);
      e.distance=(following?.at??boundary)-e.at;
      e.pickup=!e.shared&&!e.change&&e.distance<=140&&(following?.change||e.i>=26);
    }
    const path=bassPath(events,roots,rand,f.variant,bar);
    for(const [j,{pos,i,shared,dt,distance}] of events.entries()){
      const bridge=plan.k.some(k=>k>i&&k<(plan.b[j+1]??ending));
      const short=!shared&&(i%4||path[j]>roots[pos]+8);
      const gate=bridge?.96:short?.47+.15*rand():style==='drive'?.66:style==='half'?.94:.88-density*.09;
      const v=(i===0?116:shared?104:short?76:88)+beat(i)*6+rand()*10-5;
      out.push(note(pos,clamp(path[j]+transpose,0,127),v,dt,Math.max(1,Math.floor(Math.min(distance-4,gate*distance)))));
    }
  }
  function compose(d,s,o){
    const {kit,bass,guide,keep,style}=o;
    const track=id=>d.tracks.find(t=>t.id===id);
    if(!['','kit','bass'].includes(keep)||kit&&(!drumSource(s,track(kit))||track(kit).engine==='sample'&&keep!=='kit')||
       bass&&(!track(bass)||!pitched(track(bass)))||
       guide&&(!track(guide)||!pitched(track(guide)))||
       keep&&!active(s,o[keep]))throw Error('Проверь дорожки дуэта');
    const stats=profile(d,kit,bass),groove=pulses(s,guide);
    const hits=readDrums(d,s,kit);
    const kicks=pulses(s,kit,kick,hits),low=pulses(s,bass),hands=pulses(s,kit,p=>!kick(p),hits);
    const roots=o.roots||harmony(groove,o.root),plans=[],drumNotes=[],bassNotes=[];
    const kitSwing=S.swingOf(d,track(kit)),guideSwing=S.swingOf(d,track(guide));
    const swing=!bass&&s.clips[kit]?.slices?kitSwing:S.swingOf(d,track(bass));
    const transpose=bass?(2-Math.round((S.sound(s,track(bass)).params.octave??.5)*4))*12:12;
    const speed=clamp(1-(d.bpm-165)/320,.78,1);
    const density=o.density/100*speed,dialogue=o.dialogue/100;
    for(let bar=0;bar<s.bars;bar++){
      const rand=random(o.variant*769+bar);
      const last=s.bars>1&&bar===s.bars-1,tail=last||bar%4===3;
      const busy=sorted(hands[bar]).filter(i=>i>=24&&hands[bar].get(i).v>=70);
      // Leave the pickup to the player already filling the end of a bar.
      const bassRun=keep==='bass'&&sorted(low[bar]).filter(i=>i>=24).length>=3;
      const ending=keep==='kit'?(busy.length>=3?28:32):
        tail&&!bassRun&&density>=.25?(last&&density>.5?26:28):32;
      const back=keep==='kit'?sorted(hands[bar]).filter(i=>[38,40].includes(hands[bar].get(i).p)):
        style==='half'?[16]:[8,24];
      const f={bar,variant:o.variant,bars:s.bars,style,back,keep,density,dialogue,roots,ending,stats,swing,kitSwing,guideSwing,transpose,
        sliced:track(kit)?.engine==='sample',key:o.root,scale:o.scale,constraints:o.constraints?.[bar],reply:o.reply,
        returning:o.reprise&&bar%4===2&&roots[bar*32]===roots[(bar-2)*32],
        riff:groove[bar],drums:keep==='kit'?kicks[bar]:new Map(),low:keep==='bass'?low[bar]:new Map(),
        prev:plans[bar-2]||plans[bar-1]};
      const plan=pairBar(f,rand);plans.push(plan);
      if(keep!=='kit')drummer(f,plan,rand,drumNotes);
      if(keep!=='bass')bassist(f,plan,rand,bassNotes);
    }
    drumNotes.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    return {kit:keep==='kit'?null:drumNotes,bass:keep==='bass'?null:bassNotes,stats,plans};
  }
  // Only clone the affected clips for audition. The scene copy on commit
  // detaches *all* clips, keeping immutable samples shared by asset ID.
  function preview(d,s,o,proposal){
    const scene={...s,clips:{...s.clips}},doc={...d,tracks:d.tracks.slice(),scenes:[scene]},ids={};
    for(const role of ['kit','bass']){
      let id=o[role];
      if(!id){
        const t=S.add(doc,role);id=t.id;
        if(role==='bass'){
          S.patch(t,'bass',0);t.source=ids.kit;t.duck=28;
          // New bass notes inherit the break's microtiming. Applying the
          // project's swing again would move them away from the attacks.
          if(s.clips[ids.kit]?.slices)t.swing=doc.tracks.find(a=>a.id===ids.kit).swing;
        }
      }
      ids[role]=id;
      if(proposal[role]){
        scene.clips[id]={...s.clips[id],length:0,notes:proposal[role]};
        delete scene.clips[id].silent;
      }
    }
    return {doc,scene,ids};
  }
  function apply(d,s,draft,duplicate){
    const {doc,scene,ids}=draft;
    d.tracks.push(...doc.tracks.slice(d.tracks.length));d.next=doc.next;
    const result=duplicate?S.addScene(d,s):s;
    if(duplicate){
      const names=new Set(d.scenes.map(x=>x.name));
      const base=s.name.slice(0,21)+' · Дуэт';
      let i=1;result.name=base;
      while(names.has(result.name))result.name=base+' '+(++i);
    }
    // A preview can include an uncommitted guide outside the pair.
    if(duplicate)result.clips=S.copy(scene.clips);
    else for(const id of Object.values(ids)){
      if(scene.clips[id]!==s.clips[id])result.clips[id]=S.copy(scene.clips[id]);
    }
    return result;
  }
  return {active,pitched,drumSource,drumPulses,defaults,profile,pulses,compose,preview,apply,kick,nominalBass,bassIn,random,harmony};
})();
