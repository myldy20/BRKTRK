// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// The renderer takes prepared clip indices and stable IDs. A finite voice
// budget governs simultaneous notes, never the number of editable tracks.
globalThis.StudioAudio = (() => {
  const maxVoices=64, pi2=Math.PI*2;
  function prepare(d){
    const triggers=new Set(d.tracks.filter(t=>t.duckKick&&t.source).map(t=>t.source));
    const breaks=d.tracks.filter(t=>triggers.has(t.id)&&t.engine==='sample');
    // The worklet only looks up the current pad. A live reverse switch
    // can change its first attack, so prepare both directions here.
    const kickPads=s=>Object.fromEntries(breaks.filter(t=>s.clips[t.id]?.slices).map(t=>{
      const map=s.clips[t.id].slices,asset=d.assets[t.asset];
      return [t.id,[false,true].map(back=>StudioSlices.classify(asset,map,back).map(h=>h.role==='kick'))];
    }));
    return {master:d.master,bpm:d.bpm,swing:d.swing,tracks:d.tracks,scenes:d.scenes.map(s=>({
      id:s.id,bars:s.bars,kickPads:kickPads(s),
      slices:Object.fromEntries(Object.entries(s.clips).filter(([,c])=>c.slices).map(([id,c])=>[id,c.slices])),
      silent:new Set(Object.keys(s.clips).filter(id=>s.clips[id].silent)),
      patches:Object.fromEntries(Object.entries(s.clips).filter(([,c])=>c.sound).map(([id,c])=>[id,c.sound.params])),
      motions:Object.entries(s.clips).filter(([,c])=>c.lanes).map(([id,c])=>{
        const length=c.length||s.bars*32;
        return {id,length,list:StudioFX.compile(c.lanes,Math.min(length,s.bars*32))};
      }).filter(m=>m.list.length),
      clips:Object.entries(s.clips).filter(([,c])=>c.notes.length).map(([id,c])=>{
        const steps={};
        const length=c.length||s.bars*32;
        for(const n of c.notes){
          if(n[0]>=length||n[0]>=s.bars*32)continue;
          // Schedule early hits from the preceding tick. A scene can be
          // launched independently so its first downbeat starts at zero.
          const offset=n[6]||0,early=offset<0&&n[0]>0;
          const at=n[0]-(early?1:0);
          (steps[at]??=[]).push({n,delay:Math.max(0,offset/60+(early?1:0)),early});
        }
        return {id,steps,length};
      })
    }))};
  }
  // Capture what was played, including live scene changes and the wet mix.
  // Emit small interleaved blocks instead of recording a second audio stream.
  function wav(blocks,rate){
    const dataBytes=blocks.reduce((sum,b)=>sum+b.byteLength,0);
    const header=new DataView(new ArrayBuffer(44));
    function tag(i,s){for(let k=0;k<4;k++)header.setUint8(i+k,s.charCodeAt(k))}
    const word=(i,n)=>header.setUint16(i,n,true),long=(i,n)=>header.setUint32(i,n,true);
    tag(0,'RIFF');long(4,36+dataBytes);tag(8,'WAVE');tag(12,'fmt ');long(16,16);
    word(20,1);word(22,2);long(24,rate);long(28,rate*4);word(32,4);word(34,16);
    tag(36,'data');long(40,dataBytes);
    return new Blob([header,...blocks],{type:'audio/wav'});
  }
  function trigger(clock,frame,strength){
    if(clock.last===frame)clock.strength=Math.max(clock.strength,strength);
    else{clock.gap=frame-clock.last;clock.last=frame;clock.strength=strength}
  }
  class Channel {
    constructor(t,sr){
      this.sr=sr;this.gain=this.tail=this.l=this.r=0;
      this.acid=null;this.stroke=0;this.last=-1e10;this.gap=Infinity;this.strength=1;
      this.kicks={last:-1e10,gap:Infinity,strength:1};
      this.subL=this.subR=0;this.band=t.duckMode==='low'?1:0;
      this.reduction=this.minGain=1;this.pool=[];this.t=t;this.strip=new StudioStrip(t,sr);
      this.params={...t.params};
      this.index=Object.fromEntries((BrkVoices[t.engine]?.spec.parameters||[]).map(p=>[p.id,p.abiId]));
      this.balance=t.pan/100;
    }
    set(t){
      this.t=t;
      this.strip.configure(t);
    }
    getSynth(){
      const v=this.pool.pop()||new BrkVoices[this.t.engine].Voice(this.sr);
      v.reset();
      const spec=BrkVoices[this.t.engine].spec;
      for(const p of spec.parameters)v.setParam(p.abiId,this.params[p.id]);
      return v;
    }
  }
  // Stereo-linked sample peak limiter. No lookahead or extra transport
  // latency. Hold the gain across neighbouring waveform peaks before release.
  class Master{
    constructor(rate){
      this.rate=rate;this.holdTime=Math.ceil(rate*.008);
      this.slew=1-Math.exp(-1/(.004*rate));
      this.reset();
    }
    reset(){
      this.clearMeter();this.atten=1;this.hold=0;
    }
    clearMeter(){
      this.input=this.peak=this.cut=0;
    }
    configure(m=StudioFX.master('soft'),snap=false){
      this.trimTo=10**(m.gain/20);
      this.cap=10**(m.ceiling/20);
      this.makeupTo=this.cap*10**(-m.threshold/20);
      this.release=1-Math.exp(-1000/(this.rate*m.release));
      this.limitTo=+(m.mode==='limit');this.softTo=+(m.mode==='soft');
      if(snap||this.trim===undefined){
        this.trim=this.trimTo;this.makeup=this.makeupTo;
        this.limit=this.limitTo;this.soft=this.softTo;
        this.reset();
      }
    }
    process(l,r){
      const k=this.slew;
      this.trim+=k*(this.trimTo-this.trim);this.makeup+=k*(this.makeupTo-this.makeup);
      this.limit+=k*(this.limitTo-this.limit);this.soft+=k*(this.softTo-this.soft);
      l*=this.trim;r*=this.trim;
      const peak=Math.max(Math.abs(l),Math.abs(r));
      this.input=Math.max(this.input,peak);
      const soft=this.soft,lim=this.limit,raw=1-soft-lim;
      let mul=raw;
      if(lim>1e-6){
        const hot=peak*this.makeup;
        const gain=hot>this.cap?this.cap/hot:1;
        if(gain<this.atten){this.atten=gain;this.hold=this.holdTime}
        else if(this.hold>0)this.hold--;
        else this.atten=Math.min(gain,this.atten+this.release*(1-this.atten));
        this.cut=Math.max(this.cut,1-this.atten);
        mul+=lim*this.makeup*this.atten;
      }else this.atten=1;
      const top=this.limitTo?this.cap:1;
      this.l=Math.max(-top,Math.min(top,l*mul+soft*(l/(1+Math.abs(l)))));
      this.r=Math.max(-top,Math.min(top,r*mul+soft*(r/(1+Math.abs(r)))));
      this.peak=Math.max(this.peak,Math.abs(this.l),Math.abs(this.r));
    }
  }
  class Engine {
    constructor(rate,notify=()=>{}){
      this.rate=rate;this.master=new Master(rate);this.master.configure();this.notify=notify;this.frames=0;this.playing=false;this.scene=null;this.anchor=0;this.span=1;this.queued=null;
      this.next=0;this.step=-1;this.mode='song';this.quant='bar';this.solo=new Set();
      this.channels=new Map();this.sounding=[];this.active=[];this.pending=[];this.samples=new Map();
      this.outL=new Float32Array(1);this.outR=new Float32Array(1);
      this.echo=new Float32Array(Math.ceil(rate));this.roomL=new Float32Array(Math.ceil(rate*.063));
      this.roomR=new Float32Array(Math.ceil(rate*.081));this.seed=429;this.preview=false;
      this.tapId=null;this.split=1-Math.exp(-pi2*160/rate);
      this.slew=1-Math.exp(-1/(.004*rate));this.click=false;this.metro=0;
    }
    status(){
      const tap=this.channels.get(this.tapId);
      const reduction=tap?1-tap.minGain:0;
      if(tap)tap.minGain=1;
      this.notify({tapId:this.tapId,slice:tap&&this.frames-tap.when<this.rate*.12?tap.played:null,reduction,ticket:this.ticket,playing:this.playing,scene:this.scene?.id,step:this.step,queued:this.queued,
        voices:this.sounding.length,level:this.master.peak,input:this.master.input,cut:this.master.cut});
      this.master.clearMeter();
    }
    mix(){
      for(const [id,c] of this.channels){
        const src=this.channels.get(c.t.source);
        c.source=c.t.duckKick&&src?.t.engine==='sample'?src.kicks:src;
        c.enabled=(this.solo.size?this.solo.has(id):!c.t.mute)&&!this.scene?.silent.has(id);
      }
    }
    load(d){
      this.master.configure(d.master,!this.playing&&!this.sounding.length);
      const scene=d.scenes.find(s=>s.id===this.scene?.id);
      const channels=new Map();
      for(const t of d.tracks){
        let c=this.channels.get(t.id);
        if(!c||c.t.engine!==t.engine||c.t.asset!==t.asset)c=new Channel(t,this.rate);
        else c.set(t);
        this.sound(c,(scene||d.scenes[0]).patches[t.id]||t.params);
        channels.set(t.id,c);
      }
      this.channels=channels;
      this.sounding=this.sounding.filter(v=>channels.get(v.c.t.id)===v.c);
      this.active=this.active.filter(c=>channels.get(c.t.id)===c);
      this.pending=this.pending.filter(e=>channels.get(e.c.t.id)===e.c);
      if(this.playing&&!scene)this.stop();
      this.scene=scene||d.scenes[0];this.doc=d;this.mix();
      if(!d.scenes.some(s=>s.id===this.queued))this.queued=null;
      if(this.step>=this.scene.bars*32)this.step%=this.scene.bars*32;
      this.tempo(d.bpm,d.swing);
      if(this.playing)this.motion();
    }
    tempo(bpm,swing){
      this.doc.bpm=bpm;this.doc.swing=swing;
      for(const v of this.sounding)if(v.synth)v.synth.tone.bpm=bpm;
    }
    selectScene(next){
      // Only the changed patches need work at a boundary. Keep the previous
      // note's timbre through its release. The next attack uses the new one.
      if(this.scene===next)return;
      if(!this.playing)this.resetMotion();
      for(const id in this.scene?.patches){
        const c=this.channels.get(id);if(c)c.params={...c.t.params};
      }
      const remute=this.scene?.silent.size||next.silent.size;
      this.scene=next;
      if(remute)this.mix();
      for(const v of this.sounding)if(v.buf&&(v.slice||next.slices[v.c.t.id]))
        v.fade=Math.min(v.fade,this.rate*.006);
      for(const id in next.patches){
        const c=this.channels.get(id);if(c)c.params={...next.patches[id]};
      }
    }
    sound(c,params){
      c.params={...params};
      const bank=BrkVoices[c.t.engine];
      if(bank)for(const v of this.sounding){
        if(v.c===c&&v.synth)for(const p of bank.spec.parameters)
          if(v.synth.targets[p.abiId-1]!==params[p.id])v.synth.setParam(p.abiId,params[p.id]);
      }
    }
    update(c,t){
      c.set(t);
      this.sound(c,this.scene?.patches[t.id]||t.params);
    }
    // Evaluate automation independently of note-ons. A sustained note,
    // an empty step and a muted sidechain all follow the same clip clock.
    motion(){
      if(this.step<0)return;
      const fraction=Math.min(1,(this.frames-this.anchor)/this.span);
      for(const m of this.scene.motions){
        const c=this.channels.get(m.id);if(!c)continue;
        const pos=this.step%m.length+fraction;
        for(const lane of m.list){
          const value=StudioFX.curve(lane.points,lane.smooth,pos);
          if(!lane.sound){c.strip.set(lane.key,value);continue}
          const id=lane.sound;
          if(c.params[id]===value*.01)continue;
          c.params[id]=value*.01;
          const index=c.index[id];
          if(index)for(const voice of this.sounding)
            if(voice.c===c&&voice.synth)voice.synth.setParam(index,c.params[id]);
        }
      }
    }
    resetMotion(){
      if(!this.scene)return;
      for(const m of this.scene.motions){
        const c=this.channels.get(m.id);
        if(c)this.update(c,c.t);
      }
    }
    previewFx(c){
      // Match the fixed scene knobs while auditioning individual notes
      // without advancing the sequencer or running a moving curve.
      const strip=this.scene?.motions.find(m=>m.id===c.t.id);
      if(strip)for(const lane of strip.list)
        if(!lane.sound&&lane.points.length===1)c.strip.set(lane.key,lane.points[0][1]);
    }
    command(m){
      switch(m.type){
        case 'watch':{
          this.tapId=m.id;
          const c=this.channels.get(this.tapId);if(c)c.minGain=1;
          return
        }
        case 'load':this.load(m.doc);break;
        case 'master':this.doc.master=m.value;this.master.configure(m.value,!this.playing&&!this.sounding.length);return;
        case 'assets':this.samples=new Map(m.values);break;
        case 'sound':{
          const c=this.channels.get(m.id);
          const target=this.doc.scenes.find(s=>s.id===m.scene);
          if(!c||!target)return;
          if(target.patches[m.id])target.patches[m.id]=m.params;
          else c.t={...c.t,params:m.params};
          if(!this.playing)this.selectScene(target);
          this.sound(c,this.scene.patches[m.id]||c.t.params);
          if(this.playing)this.motion();
          return
        }
        case 'set':{
          const c=this.channels.get(m.track.id);
          if(c){this.update(c,m.track);this.mix();if(this.playing)this.motion();else this.previewFx(c)}
          return
        }
        case 'lanes':{
          const scene=this.doc.scenes.find(s=>s.id===m.scene);
          const c=this.channels.get(m.id);
          if(!scene||!c)return;
          scene.motions=scene.motions.filter(item=>item.id!==m.id);
          if(m.list.length)scene.motions.push({id:m.id,length:m.length,list:m.list});
          if(scene===this.scene){
            this.update(c,c.t);
            if(this.playing)this.motion();else this.previewFx(c);
          }
          return
        }
        case 'tempo':this.tempo(m.bpm,m.swing);return;
        case 'solo':this.solo=new Set(m.ids);this.mix();break;
        case 'mode':this.mode=m.value;break;
        case 'quant':this.quant=m.value;break;
        case 'click':this.click=m.value;break;
        case 'record':
          if(m.value&&this.playing)this.record();else this.flush(true);
          return;
        case 'play':
          this.ticket=m.ticket;this.stop();this.selectScene(this.doc.scenes.find(s=>s.id===m.id)||this.doc.scenes[0]);
          this.first=Math.min(this.scene.bars-1,m.bar||0)*32;this.step=this.first-1;
          this.playing=true;this.next=this.frames;if(m.record)this.record();break;
        case 'stop':this.stop();break;
        case 'cue':this.queued=m.id||null;break;
        case 'touch':{
          // One preview note under the pad. Never release a sequenced note.
          for(const v of this.sounding)if(v.touch){
            v.gate=0;v.touch=false;
            if(m.note||m.cut)v.fade=Math.min(v.fade,this.rate*.006);
          }
          if(m.scene&&!this.playing)this.selectScene(this.doc.scenes.find(s=>s.id===m.scene)||this.scene);
          const c=this.channels.get(m.id);
          if(c&&m.note&&!this.playing){
            this.previewFx(c);
            const v=this.hit(c,m.note,this.rate*(m.hold?30:.48),true);
            if(v)v.touch=true;
          }
          return
        }
        case 'perform':{
          const c=this.channels.get(m.id);
          if(this.playing&&this.scene.id===m.scene&&this.scene.slices[m.id]&&c?.enabled){
            this.hit(c,m.note,this.rate*60/this.doc.bpm,false);
            this.status();
          }
          return
        }
        case 'cuts':{
          const s=this.doc.scenes.find(s=>s.id===m.scene);
          if(s?.slices[m.id])s.slices[m.id]=m.map;
          return
        }
        case 'strum':{
          if(this.playing)break;
          this.selectScene(this.doc.scenes.find(s=>s.id===m.scene)||this.scene);
          const c=this.channels.get(m.id);if(!c)break;
          this.previewFx(c);
          const scale=this.rate*60/(this.doc.bpm*480);
          const first=Math.min(...m.notes.map(n=>n[6]||0));
          for(const n of m.notes){
            const gate=Math.min(this.rate*1.6,(n[7]||n[2]*60)*scale);
            const wait=Math.round(((n[6]||0)-first)*scale);
            if(!wait)this.hit(c,n,gate,true);
            else this.pending.push({at:this.frames+wait,c,n,len:gate,hear:true});
          }
          return
        }
        case 'hear':{
          if(m.scene&&!this.playing)this.selectScene(this.doc.scenes.find(s=>s.id===m.scene)||this.scene);
          const c=this.channels.get(m.id);
          if(c&&!this.playing)this.previewFx(c);
          if(c)this.hit(c,m.note,Math.min(1,Math.max(.12,m.note[2]*7.5/this.doc.bpm))*this.rate,true);
          return
        }
        default:return;
      }
      this.status()
    }
    record(){
      if(this.block)return;
      this.block=new DataView(new ArrayBuffer(32768));this.at=0;this.written=0;
    }
    flush(done){
      if(!this.block)return;
      const bytes=this.at===this.block.byteLength?this.block.buffer:this.block.buffer.slice(0,this.at);
      this.block=done?null:new DataView(new ArrayBuffer(32768));this.at=0;
      this.notify({type:'pcm',bytes,done,rate:this.rate,frames:this.written});
    }
    stop(){
      this.flush(true);this.master.reset();
      this.playing=false;this.step=-1;this.queued=null;this.pending.length=0;
      for(const v of this.sounding){v.fade=Math.min(v.fade,this.rate*.006);v.stopped=true}
      this.echo.fill(0);this.roomL.fill(0);this.roomR.fill(0);this.metro=0;
      this.resetMotion();
      for(const c of this.channels.values()){
        c.kicks.last=-1e10;c.kicks.gap=Infinity;
        c.acid=null;c.when=undefined;c.last=-1e10;c.gap=Infinity;c.minGain=c.reduction=1;c.subL=c.subR=0;
      }
      for(const c of this.active)c.strip.clear();
    }
    tick(){
      const doc=this.doc;
      let pos=this.step+1;
      const end=pos>=this.scene.bars*32;
      const jump=this.queued&&(end||this.quant==='bar'&&pos%32===0&&this.step>=0);
      if(jump||end||(this.mode==='bar'&&pos>=this.first+32)){
        if(jump||this.mode==='song')this.resetMotion();
        if(jump){
          this.selectScene(doc.scenes.find(s=>s.id===this.queued)||this.scene);
          this.queued=null;this.first=0;pos=0;
        }else if(this.mode==='bar')pos=this.first;
        else if(this.mode==='loop'){this.first=0;pos=0}
        else{
          const s=doc.scenes[doc.scenes.indexOf(this.scene)+1];
          if(!s){this.stop();this.status();return}
          this.selectScene(s);this.first=0;pos=0;
        }
        this.pending.length=0;
        for(const v of this.sounding){
          if(v.slice||this.scene.silent.has(v.c.t.id))v.fade=Math.min(v.fade,this.rate*.006);
          else if(v.c.t.engine!=='kit'&&v.c.t.engine!=='sample')v.gate=0;
        }
      }
      this.step=pos;
      if(this.click&&pos%8===0){this.metro=this.rate*.046;this.metHz=pos%32?1024:1536}
      const span=this.rate*7.5/doc.bpm;
      this.anchor=this.frames;this.span=span;this.motion();
      const start=pos>0&&pos===this.first;
      const leaving=pos+1>=this.scene.bars*32||(this.mode==='bar'&&pos+1>=this.first+32)||
        (this.queued&&this.quant==='bar'&&(pos+1)%32===0);
      for(const clip of this.scene.clips){
        const notes=clip.steps[pos%clip.length];
        // No pre-roll on a cold start or isolated bar repeat. Pull only
        // the early downbeat events forward to the first audible frame.
        const previous=start&&clip.steps[(pos-1)%clip.length];
        if(!notes&&!previous)continue;
        const c=this.channels.get(clip.id);if(!c)continue;
        if(previous)for(const event of previous)if(event.early)this.schedule(c,event.n,span,0);
        if(!notes)continue;
        const amount=(c.t.swing<0?doc.swing:c.t.swing)*.01;
        for(const {n,delay:substep,early} of notes){
          if(early&&leaving)continue;
          const swing=((pos+(early?1:0))&2)?span*2*amount:0;
          this.schedule(c,n,span,substep*span+swing);
        }
      }
      this.next+=span;this.status();
    }
    schedule(c,n,span,offset){
      if(n[4]!==100&&Math.random()*100>=n[4])return;
      const repeat=n[5],len=(n[7]?n[7]/60:n[2])*span/repeat;
      for(let j=0;j<repeat;j++){
        const delay=offset+len*j;
        const gate=n[7]?len:len*.93;
        if(!delay)this.hit(c,n,gate,false);
        else this.pending.push({at:this.frames+Math.round(delay),c,n,len:gate});
      }
    }
    free(i){
      const v=this.sounding[i];
      if(v.c.mono===v){
        if(!v.hear&&v.fade===Infinity)v.c.acid={frame:this.frames,charge:v.synth.tone.charge,phase:v.synth.tone.phase,hz:v.synth.tone.current};
        v.c.mono=null;
      }
      if(v.synth){v.synth.choke();v.c.pool.push(v.synth)}
      if(v.acoustic)v.c.pool.push(v.acoustic);
      this.sounding[i]=this.sounding[this.sounding.length-1];this.sounding.pop();
    }
    hit(c,n,gate,hear){
      const t=c.t,pitch=n[1],p=c.params;
      if(!hear&&(t.engine!=='kit'||pitch===36||pitch===35)){
        // Chords count as one trigger. Remember only the loudest simultaneous
        // note and the interval between distinct attacks, including ratchets.
        trigger(c,this.frames,n[3]/127);
        if(t.engine==='sample'&&this.scene.kickPads?.[t.id]?.[+(p.reverse>.5)]?.[pitch-60]&&
           this.scene.slices[t.id].pads[pitch-60].level)trigger(c.kicks,this.frames,n[3]/127);
      }
      if(!hear&&!c.enabled)return;
      if(t.engine==='acid'){
        const previous=c.mono;
        if(previous&&previous.fade===Infinity&&previous.synth.stage){
          const v=previous,a=v.synth;
          if(!hear&&!v.hear&&v.age<v.gate&&a.stage!==4){
            v.pitch=a.note=pitch;v.gate=gate;v.age=0;
            v.vel=n[3]/127;a.tone.glide(v.vel);
            a.control=0;
            return v;
          }
          // Short crossfade on a detached strike, even if a release remains.
          v.fade=Math.max(1,this.rate*.006);
        }
      }
      if(this.sounding.length>=maxVoices){
        let oldest=0;for(let i=1;i<this.sounding.length;i++)if(this.sounding[i].age>this.sounding[oldest].age)oldest=i;
        this.free(oldest);
      }
      const v={c,pitch,gate,vel:n[3]/127,age:0,ph:0,prev:0,hear,fade:Infinity,amp:1};
      if(BrkVoices[t.engine]){
        v.synth=c.getSynth();
        if(t.engine==='acid'){
          const a=v.synth.tone,prev=c.mono,mem=c.acid;
          if(!hear&&prev&&!prev.hear&&prev.fade>0&&prev.fade!==Infinity&&!prev.stopped){
            a.startCharge=prev.synth.tone.charge;
            a.startPhase=prev.synth.tone.phase;
          }else if(!hear&&mem){
            const gap=(this.frames-mem.frame)/this.rate;
            a.startCharge=mem.charge*Math.exp(-gap/.165);
            a.startPhase=(mem.phase+gap*mem.hz)%1;
          }
          c.acid=null;c.mono=v;
        }
        v.synth.tone.velocity=v.vel;v.synth.tone.bpm=this.doc.bpm;
        if(t.engine==='steel'){
          v.synth.tone.seconds=gate/this.rate;
          v.synth.tone.stroke=++c.stroke;
        }
        v.synth.noteOn(1,pitch,v.vel,false);
      }else if(t.engine==='sample'){
        v.buf=this.samples.get(t.asset);if(!v.buf)return;
        const map=this.scene.slices[t.id];
        let tune=(p.tune-.5)*48,back=p.reverse>.5,speed=1;
        if(map){
          const index=pitch-60,pad=map.pads[index];
          if(!pad)return;
          v.slice=true;v.start=map.cuts[index];v.end=map.cuts[index+1];
          v.vel*=pad.level*.01;tune+=pad.tune;
          back=back!==pad.reverse;
          if(map.sync)speed=(map.cuts[map.pads.length]-map.cuts[0])*this.doc.bpm/(24000*240*map.bars);
          if(!hear){c.played=pitch;c.when=this.frames}
        }else{
          v.start=Math.floor(p.start*v.buf.length);v.end=Math.ceil(p.end*v.buf.length);
          tune+=pitch-60;
        }
        if(hear||map?.choke)for(const prev of this.sounding)
          if(prev.c===c&&prev.hear===hear)prev.fade=Math.min(prev.fade,this.rate*.006);
        v.cursor=back?v.end-1:v.start;
        v.inc=(back?-1:1)*speed*24000/this.rate*2**(tune/12);
        if(p.gate<.5)v.gate=Infinity;
      }else if(t.engine==='kit'){
        if(pitch===42||pitch===44)for(const other of this.sounding)if(other.c===c&&other.pitch===46)other.fade=this.rate*.006;
        if(p.shell>=.5){
          v.acoustic=c.pool.pop()||new StudioKit(this.rate);
          v.acoustic.start(pitch,p,v.vel,++c.stroke);
          v.drop=v.acoustic.drop;
        }else{
          const tail=({35:.13,36:.10,37:.033,38:.079,39:.054,40:.08,42:.024,44:.026,46:.155,43:.13,45:.105,48:.105,49:.31,51:.19,53:.16,57:.28})[pitch]||.065;
          v.drop=Math.exp(-1/(tail*(.35+1.5*p.tail)*this.rate));
          v.step=pi2*(({35:46,36:51,37:620,38:185,39:260,40:212,41:78,43:91,45:106,47:124,48:145,50:166,53:2021})[pitch]||3725)*2**(p.tone-.5)/this.rate;
          v.snap=1;v.fall=Math.exp(-1/(.013*this.rate));
        }
      }else{
        v.depth=p.index;v.fb=p.feedback;
        v.step=pi2*440*2**((pitch-69)/12)/this.rate;
        v.attack=1/((.001+.4*p.attack**2)*this.rate);v.drop=Math.exp(-1/((.007+.6*p.release**2)*this.rate));
        v.fall=Math.exp(-1/((.004+.5*p.fall**2)*this.rate));v.mod=1;
      }
      if(!this.active.includes(c))this.active.push(c);
      this.sounding.push(v);return v;
    }
    voice(v){
      const c=v.c,p=c.params;
      let l,r;
      if(v.synth){
        if(v.age>=v.gate&&v.synth.stage!==4)v.synth.noteOff();
        if(c.t.engine==='acid')v.synth.velocity+=this.slew*(v.vel-v.synth.velocity);
        v.synth.render(1,this.outL,this.outR,0,0);
        if(!v.synth.stage)return false;
        l=this.outL[0];r=this.outR[0];
      }else if(v.buf){
        if(v.cursor<v.start||v.cursor>=v.end)return false;
        const i=Math.floor(v.cursor),f=v.cursor-i;
        const distance=(v.inc>0?v.end-v.cursor:v.cursor-v.start)/Math.abs(v.inc);
        if(v.slice){
          // Never interpolate into the following attack, even at sub-unity
          // pitch. Short edge ramps keep transients clear at fast tempi.
          if(v.age>=v.gate)v.fade=Math.min(v.fade,this.rate*.006);
          const next=i+1<v.end?v.buf[i+1]:v.buf[i];
          const envelope=Math.min(1,v.age/(.00045*this.rate),distance/(.0018*this.rate));
          l=r=(v.buf[i]+(next-v.buf[i])*f)*v.vel*.65*envelope;
        }else{
          if(v.age>=v.gate||distance<.005*this.rate)v.fade=Math.min(v.fade,this.rate*.005);
          l=r=(v.buf[i]+((v.buf[i+1]??0)-v.buf[i])*f)*v.vel*.65*Math.min(1,v.age/(.001*this.rate));
        }
        v.cursor+=v.inc;
      }else if(c.t.engine==='kit'){
        this.seed=(1664525*this.seed+1013904223)|0;
        const noise=this.seed/2147483648;
        if(v.acoustic){
          const hit=v.acoustic.sample(noise)*v.amp*v.vel;
          l=hit*v.acoustic.left;r=hit*v.acoustic.right;v.amp*=v.drop;
        }else{
          const s=Math.sin(v.ph),sharp=v.snap*p.snap;
          let x;
          switch(v.pitch){
            case 35:case 36:x=.89*s+sharp*noise*.29;break;
            case 37:case 38:case 40:x=s*.42+.7*(noise-v.prev*.38);break;
            case 39:x=noise*(.38+.29*Math.sin(v.age*540/this.rate));break;
            case 41:case 43:case 45:case 47:case 48:case 50:x=s*.72+sharp*noise*.5;break;
            default:x=.31*(noise-v.prev)+.085*s;
          }
          v.ph+=v.step*(1+sharp*(v.pitch===36||v.pitch===35?4.8:.43));v.snap*=v.fall;v.prev=noise;v.amp*=v.drop;
          l=r=x*v.amp*v.vel;
        }
      }else{
        if(v.age>=v.gate)v.amp*=v.drop;
        v.depth+=this.slew*(p.index-v.depth);v.fb+=this.slew*(p.feedback-v.fb);
        v.prev=Math.sin(v.ph*(.5+Math.round(p.ratio*15)*.5)+v.prev*v.fb*1.8);
        l=r=.57*Math.sin(v.ph+v.prev*v.depth*v.mod*9)*v.amp*v.vel*Math.min(1,v.age*v.attack);
        v.mod*=v.fall;v.ph+=v.step;
      }
      if(v.fade!==Infinity){
        const k=Math.min(1,v.fade/(this.rate*.006));l*=k;r*=k;v.fade--;
      }
      if(v.hear)c.preview=true;
      c.l+=l;c.r+=r;c.used=true;v.age++;
      return v.amp>.0005&&v.fade>0;
    }
    process(left,right){
      const delay=Math.round(this.rate*22.5/(this.doc?.bpm||128));
      for(let i=0;i<left.length;i++,this.frames++){
        if(this.playing&&this.frames>=this.next)this.tick();
        else if(this.playing&&this.scene.motions.length&&(this.frames&31)===0)this.motion();
        for(let j=this.pending.length-1;j>=0;j--){
          const e=this.pending[j];
          if(this.frames>=e.at){
            this.hit(e.c,e.n,e.len,!!e.hear);
            this.pending[j]=this.pending[this.pending.length-1];this.pending.pop();
          }
        }
        for(let j=this.sounding.length-1;j>=0;j--)if(!this.voice(this.sounding[j]))this.free(j);
        let l=0,r=0,send=0,room=0;
        for(let j=this.active.length-1;j>=0;j--){
          const c=this.active[j],strip=c.strip,k=this.slew;
          strip.process(c.l,c.r,this.doc.bpm,this.playing&&this.frames===this.anchor?this.step:-1);
          c.gain+=((c.preview||c.enabled?strip.values.gain*.01:0)-c.gain)*k;
          c.balance+=(strip.values.pan/100-c.balance)*k;
          let a=strip.l,b=strip.r;
          const source=c.source,mode=c.t.duckMode;
          const elapsed=source?this.frames-source.last:Infinity;
          let duration=this.rate*strip.release*.001,depth=strip.duck*.01;
          if(source&&(mode==='auto'||mode==='low')){
            // Adapt to actual performed intervals. The release control
            // remains an upper bound even as tempo or groove changes.
            duration=Math.min(duration,Math.max(.03*this.rate,.78*source.gap),this.rate*48/this.doc.bpm);
            depth*=source.strength;
          }
          const duck=elapsed<duration?1-depth*(1-elapsed/duration)**2:1;
          c.reduction+=(duck-c.reduction)*k*1.7;
          c.minGain=Math.min(c.minGain,c.reduction);
          c.band+=((mode==='low'?1:0)-c.band)*k;
          if(c.band>.00001){
            c.subL+=this.split*(a-c.subL);c.subR+=this.split*(b-c.subR);
            // Complementary high band stays at unity.
            a+=((1-c.band)*a+c.band*c.subL)*(c.reduction-1);
            b+=((1-c.band)*b+c.band*c.subR)*(c.reduction-1);
          }else{a*=c.reduction;b*=c.reduction}
          a*=c.gain*Math.min(1,1-c.balance);b*=c.gain*Math.min(1,1+c.balance);
          l+=a;r+=b;send+=(a+b)*strip.echo*.0034;room+=(a+b)*strip.room*.0032;
          if(c.used)c.tail=strip.tail;
          else if(--c.tail<=0&&Math.abs(strip.l)+Math.abs(strip.r)<1e-6){
            this.active[j]=this.active[this.active.length-1];this.active.pop();
          }
          c.used=c.preview=false;c.l=c.r=0;
        }
        const ix=this.frames%this.echo.length;
        const e=this.echo[(ix+this.echo.length-delay)%this.echo.length];
        this.echo[ix]=send+e*.38;
        const a=this.frames%this.roomL.length,b=this.frames%this.roomR.length;
        const dl=this.roomL[a],dr=this.roomR[b];
        this.roomL[a]=room+.62*dr;this.roomR[b]=room+.53*dl;
        l+=dl+e;r+=dr+e*.81;
        if(this.metro>0){
          const click=.12*Math.sin(this.metro*pi2*this.metHz/this.rate)*this.metro/(this.rate*.046);
          l+=click;r+=click;this.metro--;
        }
        this.master.process(l,r);left[i]=this.master.l;right[i]=this.master.r;
        if(this.block){
          this.block.setInt16(this.at,Math.round(left[i]*32767),true);
          this.block.setInt16(this.at+2,Math.round(right[i]*32767),true);
          this.at+=4;this.written++;
          const full=this.written>=this.rate*300;
          if(full||this.at===this.block.byteLength)this.flush(full);
        }
      }
    }
  }
  return {Master,Engine,prepare,maxVoices,wav};
})();
if(typeof AudioWorkletProcessor!=='undefined'){
  registerProcessor('brktrk-studio',class extends AudioWorkletProcessor{
    constructor(){
      super();this.core=new StudioAudio.Engine(sampleRate,e=>e.bytes?this.port.postMessage(e,[e.bytes]):this.port.postMessage(e));
      this.port.onmessage=e=>this.core.command(e.data);
    }
    process(_,outs){this.core.process(outs[0][0],outs[0][1]);return true}
  });
}
