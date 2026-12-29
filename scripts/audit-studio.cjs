// SPDX-License-Identifier: GPL-3.0-only
// Run from repo root. Optional directory is a second studio build, e.g. ../before.
'use strict';
const {resolve}=require('node:path'),{readFileSync}=require('node:fs');
const base=resolve(process.argv[2]||'web');
async function run(){
  if(process.argv[2])require(resolve(base,'studio/voices.js'));
  else {
    const {studioVoices}=await import(resolve('scripts/build-studio-voices.mjs'));
    require('node:vm').runInThisContext(studioVoices());
  }
  for(const f of ['fx','strip','slices','model','duo','riff','pins','ideas','band','develop','phrase','audio','midi','breaks'])require(resolve(base,'studio/'+f+'.js'));
  const S=Studio,D=StudioDuo,I=StudioIdeas,B=StudioBand,F=StudioDevelop,R=StudioRiff,K=StudioBreaks;
  const stats={ideas:{},forms:{},duo:[],bank:[],errors:[],invalid:0,total:0};
  const check=(v,key)=>{stats.total++;if(!S.valid(v.doc)){stats.invalid++;if(stats.errors.length<5)stats.errors.push(key)}};
  const sign=notes=>notes.map(n=>n[0]+'/'+n[1]).join(',');
  const attacks=notes=>new Set(notes.map(n=>n[0]));
  function scene(root,bars=4){
    const d=S.project(),s=d.scenes[0];s.bars=bars;
    const g=S.add(d,'phase'),k=S.add(d,'kit');
    for(let b=0;b<bars;b++){
      const p=48+root+[0,8,3,10][b%4];
      for(const x of [0,12,22])for(const delta of [0,b%4===0?3:4,7])S.place(S.clip(s,g.id),S.note(b*32+x,p+delta,6,110));
      for(const x of [0,6,14,18,26])S.place(S.clip(s,k.id),S.note(b*32+x,36));
      for(const x of [8,24])S.place(S.clip(s,k.id),S.note(b*32+x,38));
    }
    return {d,s,g,k}
  }
  // 12 roles x 12 keys x 16 variants. Rhythm and pitch controls are
  // separate probes, excluded from the structural validity count. "out"
  // only applies to pitched instruments. "under" counts attacks strictly
  // inside the guide's written gates on this straight, unswung fixture.
  const variants=16,roots=12;
  const roles={lead:'swarm',chip:'chip',arp:'wire',reply:'fm',pad:'prism',keys:'phase',riff:'steel',acid:'acid',bass:'bass',kit:'kit',hits:'sample',chop:'sample'};
  for(const [role,engine] of Object.entries(roles)){
    const r=stats.ideas[role]={n:0,unique:0,uniqueRhythm:0,total:0,out:0,steps:0,onGuide:0,repeated:0,peak83:0,blind:0,samePitch:0,sameTime:0,sameKicks:0,under:0,beat:0,odd:0};
    for(let root=0;root<roots;root++){
      const {d,s,g}=scene(root),t=S.add(d,engine);
      if(engine==='sample'){
        t.asset='a'+d.next++;d.assets[t.asset]={name:'test',data:S.encode(new Float32Array(4096))};
        if(role==='chop')S.clip(s,t.id).slices=StudioSlices.make(StudioSlices.grid(0,4096,8));
      }
      const seq=new Set(),rhythms=new Set();
      for(let variant=1;variant<=variants;variant++){
        const o={...I.defaults(d,s,t),role,variant,key:root,source:g.id};
        const v=I.compose(d,s,t,o),c=I.context(d,s,t,o),notes=v.part;check(v,role);
        const alt=S.copy(d),other=alt.scenes[0];
        // Change one input at a time with the variant held fixed.
        const different=()=>sign(I.compose(alt,other,alt.tracks.at(-1),o).part)!==sign(notes);
        const events=other.clips[g.id].notes,drums=other.clips[d.tracks[1].id].notes;
        drums.forEach(n=>{if(n[1]===36)n[0]+=1});
        r.sameKicks+=different()?0:1;
        drums.forEach(n=>{if(n[1]===36)n[0]--});
        events.forEach(n=>{n[1]+=2});
        r.samePitch+=different()?0:1;
        events.forEach(n=>{n[0]+=4;n[1]-=2});
        r.sameTime+=different()?0:1;
        events.forEach(n=>{n[1]+=2});
        const changed=I.compose(alt,other,alt.tracks.at(-1),o);
        r.blind+=sign(changed.part)===sign(notes)?1:0;
        r.n++;seq.add(sign(notes));rhythms.add([...attacks(notes)].join(','));
        for(const n of notes){
          r.total++;r.peak83+=n[1]-c.trans===83?1:0;
          if(!c.scale.includes((n[1]+12-root)%12))r.out++;
        }
        for(const x of attacks(notes)){
          if(x%2)r.odd++;
          if(x%8===0)r.beat++;
          if([...c.groove[x>>5]].some(([i,h])=>i<x%32&&h.gate>60*(x%32-i)))r.under++;
          r.steps++;if(c.groove[x>>5].has(x%32))r.onGuide++;
          if(x>=64&&x<80&&notes.some(n=>n[0]===x-64))r.repeated++;
        }
      }
      r.unique+=seq.size;r.uniqueRhythm+=rhythms.size;
    }
  }
  // Section diversity is measured only on the transformed leader. A
  // drummer changing a fill must not make an identical bridge count twice.
  for(let slot=0;slot<3;slot++){
    const r=stats.forms[slot]={n:0,unique:0,sameNext:0,sameSource:0},b=stats.duo[slot]={n:0,unique:0,shared:0,min:0,kicks:0,bass:0,downbeats:0,wrong:0,repeat:0,long:0};
    for(let root=0;root<roots;root++){
      const {d,s,g}=scene(root),t=S.add(d,'bass');
      const lead=new Set(),pairs=new Set();
      for(let i=0;i<4;i++)for(const x of [0,6,12,16,22,28])S.place(S.clip(s,t.id),S.note(i*32+x,root+36+(x===12?7:0),2,100));
      const opts=F.defaults(d,s,g.id);
      let prev;
      for(let variant=1;variant<=variants;variant++){
        const v=F.compose(d,s,{...opts,slot,variant});check(v,'form'+slot);
        const sig=sign(v.scene.clips[g.id].notes);
        lead.add(sig);r.n++;r.sameSource+=sig===sign(s.clips[g.id].notes)?1:0;
        r.sameNext+=sig===prev?1:0;prev=sig;
        const o={...D.defaults(d,s),...B.settings()[slot],variant,guide:g.id,keep:''};
        const {draft,proposal}=B.compose(d,s,o);check(draft,'duo'+slot);
        pairs.add(sign(proposal.bass)+'|'+sign(proposal.kit.filter(n=>D.kick(n[1]))));b.n++;
        for(const {k,b:low} of proposal.plans){
          b.shared+=low.filter(i=>k.includes(i)).length;b.min+=Math.min(low.length,k.length);
          b.kicks+=k.length;b.bass+=low.length;
        }
        let prior=null,streak=0;
        for(const [x,p] of proposal.bass){
          if(x%32===0){b.downbeats++;if((p-root+120)%12!==[0,8,3,10][x>>5])b.wrong++}
          if(prior===p){b.repeat++;streak++;if(streak>=3)b.long++}else streak=0;
          prior=p;
        }
      }
      r.unique+=lead.size;b.unique+=pairs.size;
    }
  }
  // No independent ground truth is implied by the kick labels. Compare
  // the reference selected by Studio to the generated bass in score ticks.
  const bank=JSON.parse(readFileSync(resolve(base,'breaks/manifest.json')));
  for(const item of bank.loops){
    const raw=readFileSync(resolve(base,'breaks',item.path));
    const sample=await K.decode(item,raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
    const d=S.project(),s=d.scenes[0],t=K.install(d,s,sample);d.swing=38;
    const k=D.drumPulses(d,s,t.id,D.kick);
    const row={loop:item.title+item.variation,k:k.reduce((n,v)=>n+v.size,0),all:0,shared:[0,0,0],drift:0};
    for(let slot=0;slot<3;slot++)for(let variant=1;variant<=8;variant++){
      const o={...D.defaults(d,s),...B.settings()[slot],variant};
      const {draft,proposal}=B.compose(d,s,o);check(draft,row.loop);
      for(const n of proposal.bass){
        row.all++;const h=k[n[0]>>5].get(n[0]%32);
        if(h){row.shared[slot]++;const swing=draft.doc.tracks.at(-1).swing;
          if(Math.abs(R.at(n,swing<0?d.swing:swing)-R.at([n[0],0,0,0,0,0,h.dt],t.swing))>1)row.drift++}
      }
    }
    // The two players use the same swing for this timing comparison.
    // Count the earliest attack of a strum once. No judgement about the
    // musical quality of a take is implied by agreement with a guide.
    const voice=S.add(d,'fm');voice.swing=t.swing;
    row.beats={};const hits=D.drumPulses(d,s,t.id);
    row.oddSource=hits.reduce((z,h)=>z+[...h.keys()].filter(x=>x%2).length,0);
    for(const feel of ['grid','source']){
      const r=row.beats[feel]={takes:0,attacks:0,odd:0,shared:0,aligned:0};
      for(const role of ['lead','chip','keys','riff','acid','reply'])for(let variant=1;variant<=16;variant++){
        const take=I.compose(d,s,voice,{...I.defaults(d,s,voice),source:t.id,role,variant,feel});
        check(take,row.loop+' '+role+' '+feel);r.takes++;
        for(const [x,g] of R.attacks(take.part)){
          r.attacks++;r.odd+=x%2;
          const h=hits[x>>5].get(x%32);
          if(!h)continue;
          r.shared++;
          if(Math.abs(Math.min(...g.map(n=>n[6]||0))-h.dt)<=1)r.aligned++;
        }
      }
    }
    stats.bank.push(row);
  }
  // Counts of different scores are summed within each key. A change of
  // dynamics or gate alone does not make a score different here.
  stats.stress=stress();
  console.log(JSON.stringify(stats,null,2));
  if(stats.invalid||stats.stress.errors.length)process.exitCode=1;
}

// Short and irregular clip cycles, silent tracks, zero probabilities,
// scene patches, pins and boundary values. Run outside the fast CI suite.
function stress(){
  const S=Studio,D=StudioDuo,I=StudioIdeas,B=StudioBand,F=StudioDevelop,R=StudioRiff,P=StudioPins,Q=StudioPhrase,rand=D.random(92043),n=z=>Math.floor(rand()*z),choose=a=>a[n(a.length)];
  const stats={},errors=[];

  function make(){
   const d=S.project(),s=d.scenes[0];s.bars=choose([1,2,3,4,5,8]);d.swing=choose([0,17,38,45]);d.bpm=choose([50,110,135,176,212,240]);
   const g=S.add(d,choose(['steel','phase','prism','wire','fm','chip','fm4'])),k=S.add(d,'kit'),t=S.add(d,choose(['bass','acid','steel','wire'])); t.name='Bass';
   const a=S.add(d,choose(['chip','fm4','phase','wire','swarm','prism','vox','steel','fm','acid']));
   for(const track of d.tracks){
     if(S.spec(track.engine))S.patch(track,track.engine,n(S.spec(track.engine).presets.length));
     if(rand()<.3&&S.spec(track.engine))S.isolate(s,track).params.octave=n(5)/4;
     if(rand()<.12)track.mute=true;
     if(rand()<.25)track.swing=n(46);
     const c=S.clip(s,track.id);
     c.length=choose([0,0,1,3,7,13,17,23,31,32,33,55,64,123]);
     if(rand()<.12)c.silent=true;
     const count=n(14),noteLimit=S.cycle(s,track.id);
     for(let j=0;j<count;j++){
       const x=n(noteLimit+3),dt=choose([-30,-4,0,3,13,59]),v=choose([22,44,66,86,127]);
       const pt=track===k?choose([36,38,42,41]):track===t?25+n(21):n(128);
       for(const p of track===g&&rand()<.6?[pt,pt+3,pt+7]:[pt]){
         if(p<=127)S.place(c,[x,p,n(8)+1,v,choose([0,17,80,100,100]),1,dt,1+n(600)])
       }
     }
   }
   return {d,s,g,t,a,k};
  }
  for(let i=0;i<600;i++){
   const {d,s,g,k,t,a}=make(),data=JSON.stringify(d);
   if(!S.valid(d))throw Error('invalid fixture '+i);
   function check(label,fn){
     try{
       const out=fn();
       if(!S.valid(out))throw Error('invalid result');
       if(data!==JSON.stringify(d))throw Error('source changed');
       stats[label]=(stats[label]||0)+1;
     }catch(e){errors.push({i,label,message:e.message})}
   }
   const opts=F.defaults(d,s);
   if(opts)for(let slot=0;slot<3;slot++){
     check('form',()=>F.compose(d,s,{...opts,slot,variant:(i%11)+1}).doc)
   }
   for(const tr of [a,k,t,g]){
     const opt={...I.defaults(d,s,tr),scope:choose(['clip','bar','tail']),bar:n(Math.ceil(R.limit(s,tr)/32)),role:choose(I.roles(tr,s)),density:choose([0,30,65,100]),movement:choose([0,20,61,100]),variant:i+1};
     const lock=choose(['call','pitch','pulse','']);
     if(!I.canGuide(s,d.tracks.find(u=>u.id===opt.source)||k,opt.role))opt.source='';
     check('idea',()=>I.compose(d,s,tr,opt).doc);
     if(tr!==k)check('lock',()=>I.compose(d,s,tr,{...opt,lock},s.clips[tr.id].notes).doc);
   }
   const pins=P.create();
   const o={...D.defaults(d,s),...B.settings()[i%3],variant:1+i%5};
   for(let j=0;j<3;j++){
     const role=j===0?'kick':'part',id=j===0?o.kit:o.bass;
     const bar=n(s.bars);P.hold(pins,P.expand(s,id,bar),role,bar*32+n(16)*2)
   }
   check('band',()=>B.compose(d,s,o,pins).draft.doc);
   check('phrase',()=>({...d,scenes:[Q.repeat(s,choose(d.tracks).id,choose([1,2,4,8]))]}));
  }
  return {stats,errors};
}
run().catch(err=>{console.error(err);process.exitCode=1});
