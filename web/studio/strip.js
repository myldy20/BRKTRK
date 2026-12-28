// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Signal processing shared by the AudioWorklet and the fallback renderer.
// Control-rate updates calculate the expensive coefficients. Audio-rate
// smoothing keeps knob moves, scene changes and bypass switches continuous.
globalThis.StudioStrip=(()=>{
  const tau=Math.PI*2;
  const pole=(hz,sr)=>1-Math.exp(-tau*Math.min(sr*.45,hz)/sr);
  const factor=db=>10**(db/20);
  const dubTimes=[.25,.5,.75,1,1.5];
  const times=[.25,.5,.75,1,1.5,2,3,4];
  const delay=(ring,i,lag)=>{
    let x=i-lag;if(x<0)x+=ring.length;
    const a=Math.floor(x),b=a+1===ring.length?0:a+1;
    return ring[a]+(ring[b]-ring[a])*(x-a);
  };
  // One amp per side AFTER polyphonic summing. Tighten the low end
  // before the nonlinear stages so that power chords intermodulate but
  // the low string does not swamp the preamp.
  const biasAtRest=Math.tanh(.145);
  class Cabinet{
    constructor(rate){
      this.warm=pole(640,rate);this.dc=pole(47,rate);
      // Damped low resonance of the speaker and enclosure.
      const g=Math.tan(Math.PI*128/rate);
      this.b0=1/(1+g*(g+.81));this.b1=g*this.b0;this.b2=g*this.b1;
      this.thump=pole(540,rate);this.cone=pole(800,rate);this.air=pole(4500,rate);
      this.clear();
    }
    clear(){
      this.cap1=this.cap2=this.low=this.mid=this.last=this.sag=this.bias=this.bass=this.hi=this.lp=this.out=this.speaker=0;
    }
    process(input,gain,tight,tone){
      this.low+=tight*(input-this.low);
      const dry=input-this.low;
      this.mid+=this.warm*(dry-this.mid);
      const u=(dry+1.25*(dry-this.mid))*gain;
      // Two drive samples per frame, then a DC blocker and a softer
      // power stage. The first stage has a small asymmetric bias.
      const a=.5*(this.last+u);
      const first=.5*(Math.tanh(a+.145)+Math.tanh(u+.145))-biasAtRest;
      this.last=u;
      this.bias+=this.dc*(first-this.bias);
      const pre=first-this.bias;
      this.sag+=this.dc*.09*(Math.abs(pre)-this.sag);
      const power=Math.tanh(pre*(1.65-.54*this.sag));
      // Closed cabinet low resonance, presence shelf and three poles
      // above the speaker passband.
      this.bass+=this.thump*(power-this.bass);
      this.hi+=this.cone*(power-this.hi);
      this.speaker+=this.air*(power-this.speaker);
      const drive=power-this.cap2;
      const resonance=this.b0*this.cap1+this.b1*drive;
      this.cap2+=2*(this.b1*this.cap1+this.b2*drive);
      this.cap1=2*resonance-this.cap1;
      const shaped=.58*power-.18*this.bass+1.22*(this.speaker-this.hi)+.65*resonance;
      this.lp+=tone*(shaped-this.lp);
      this.out+=tone*(this.lp-this.out);
      return this.out;
    }
  }
  class Unit{
    constructor(u,sr,k,enabled){
      this.id=u.id;this.type=u.type;this.sr=sr;this.k=k;
      this.lastL=this.lastR=this.a=this.b=this.c=this.d=this.l=this.r=this.phase=this.index=this.hold=0;
      this.p0=pole(220,sr);this.p1=pole(3000,sr);
      if(u.type==='amp'){this.ampL=new Cabinet(sr);this.ampR=new Cabinet(sr)}
      if(u.type==='phaser')this.stages=new Float64Array(12);
      this.configure(u,enabled);
      this.x=this.tx;this.y=this.ty;this.z=this.tz;this.mix=this.target;
      this.level=this.targetLevel;
    }
    configure(u,enabled){
      this.on=u.on&&enabled;
      this.values={...u.params};
      this.update();
    }
    update(){
      const p=this.values,sr=this.sr;
      this.target=!this.on?0:p.mix===undefined?1:p.mix*.01;
      this.ty=this.tz=0;
      switch(this.type){
        case 'dub':
          this.tx=.88*p.feedback*.01;this.ty=pole(580*18**(p.filter*.01),sr);this.tz=p.duck*.01;
          this.time=dubTimes[Math.round(p.time*.04)];break;
        case 'phaser':
          this.tx=tau*.045*100**(p.rate*.01)/sr;this.ty=2.65*p.width*.01;this.tz=p.feedback*.0078;break;
        case 'fold':
          this.tx=1+19*p.gain*.01;this.ty=p.body*.01;this.tz=pole(900*15**(p.tone*.01),sr);break;
        case 'repeat':
          this.tx=.2+.8*p.tail*.01;this.slice=1<<Math.round(p.slice*.02);this.count=2<<Math.round(p.count*.02);break;
        case 'low':this.tx=pole(45*440**(p.freq*.01),sr);break;
        case 'high':this.tx=pole(20*200**(p.freq*.01),sr);break;
        case 'drive':this.tx=p.amount*.075;break;
        case 'amp':
          this.tx=1.15*23**(p.gain*.01);this.ty=pole(48*6.3**(p.tight*.01),sr);
          this.tz=pole(1870*4.3**(p.tone*.01),sr);this.targetLevel=p.level*.009;
          break;
        case 'eq':
          this.tx=factor((p.low-50)*.24);this.ty=factor((p.mid-50)*.24);this.tz=factor((p.high-50)*.24);break;
        case 'comp':
          this.tx=factor(-48+.48*p.threshold);this.ty=1/(1+p.ratio*.1)-1;this.tz=factor(p.makeup*.12);
          this.attack=1-Math.exp(-1000/((1+p.attack*.6)*sr));
          this.release=1-Math.exp(-1000/((20+p.release*6)*sr));break;
        case 'chorus':
          this.tx=tau*.06*60**(p.rate*.01)/sr;this.ty=p.width*.00006*sr;break;
        case 'crush':
          this.tx=2**(1+Math.round(p.bits*.14));this.hop=1+Math.round(p.hold*.31);break;
        case 'trem':
          this.tx=1/times[Math.round(p.rate*.07)];this.ty=p.depth*.01;this.tz=p.shape*.05;break;
      }
    }
    process(l,r,bpm,step){
      const k=this.k;
      this.mix+=(this.target-this.mix)*k;
      if(!this.target&&this.mix<.00001){
        if(this.mix){this.clear();this.mix=0}
        this.l=l;this.r=r;return
      }
      const x=this.x+=(this.tx-this.x)*k;
      const y=this.y+=(this.ty-this.y)*k;
      const z=this.z+=(this.tz-this.z)*k;
      let a=l,b=r;
      switch(this.type){
        case 'low':case 'high':
          this.a+=x*(l-this.a);this.b+=x*(r-this.b);
          a=this.type==='low'?this.a:l-this.a;b=this.type==='low'?this.b:r-this.b;
          break;
        case 'drive':
          if(x>.001){a=l*(1+x)/(1+x*Math.abs(l));b=r*(1+x)/(1+x*Math.abs(r))}
          break;
        case 'amp':
          this.level+=k*(this.targetLevel-this.level);
          a=this.level*this.ampL.process(l,x,y,z);b=this.level*this.ampR.process(r,x,y,z);
          break;
        case 'eq':
          this.a+=this.p0*(l-this.a);this.b+=this.p0*(r-this.b);
          this.c+=this.p1*(l-this.c);this.d+=this.p1*(r-this.d);
          a=this.a*x+(this.c-this.a)*y+(l-this.c)*z;
          b=this.b*x+(this.d-this.b)*y+(r-this.d)*z;break;
        case 'comp':{
          // Linked detector, shared gain for both channels.
          const peak=Math.max(Math.abs(l),Math.abs(r));
          this.a+=(peak-this.a)*(peak>this.a?this.attack:this.release);
          const g=z*(this.a>x?(this.a/x)**y:1);
          a=l*g;b=r*g;break
        }
        case 'chorus':{
          // Allocate on first signal. A silent lane consumes no delay memory.
          if(!this.left){
            const n=Math.ceil(this.sr*.03);
            this.left=new Float32Array(n);this.right=new Float32Array(n);
          }
          const i=this.index,center=.014*this.sr;
          this.left[i]=l;this.right[i]=r;
          a=delay(this.left,i,center+y*Math.sin(this.phase));
          b=delay(this.right,i,center+y*Math.cos(this.phase));
          if(++this.index>=this.left.length)this.index=0;
          this.phase+=x;if(this.phase>=tau)this.phase-=tau;
          break
        }
        case 'dub':{
          if(!this.left){
            const n=Math.ceil(1.81*this.sr)+2;
            this.left=new Float32Array(n);this.right=new Float32Array(n);
          }
          const i=this.index,wanted=this.time*(60/bpm)*this.sr;
          if(!this.lag)this.lag=wanted;
          if(!this.blend&&this.lag!==wanted){this.newLag=wanted;this.blend=1}
          let dl=delay(this.left,i,this.lag),dr=delay(this.right,i,this.lag);
          // Crossfade taps on tempo/subdivision changes. The pitch of
          // repeats stays stable during a live tempo edit.
          if(this.blend){
            dl+=(delay(this.left,i,this.newLag)-dl)*(1-this.blend);
            dr+=(delay(this.right,i,this.newLag)-dr)*(1-this.blend);
            this.blend=Math.max(0,this.blend-1/(this.sr*.022));
            if(!this.blend)this.lag=this.newLag;
          }
          this.a+=y*(dl-this.a);this.b+=y*(dr-this.b);
          const peak=Math.max(Math.abs(l),Math.abs(r));
          this.c+=(peak-this.c)*(peak>this.c?k:.042*k);
          this.left[i]=Math.tanh(.55*(l+r)+x*this.b);
          this.right[i]=Math.tanh(.38*(r-l)+x*this.a);
          if(++this.index===this.left.length)this.index=0;
          const duck=1/(1+z*9*this.c);
          a=this.a*duck;b=this.b*duck;break
        }
        case 'phaser':{
          // All-pass stages keep their own memories for each side.
          const stage=this.stages;
          const f=Math.min(.39*this.sr,730*2**(y*Math.sin(this.phase)));
          const g=Math.min(.39*this.sr,730*2**(y*Math.sin(this.phase+.83)));
          const u=Math.tan(Math.PI*f/this.sr),v=Math.tan(Math.PI*g/this.sr);
          const kl=(u-1)/(u+1),kr=(v-1)/(v+1);
          a=l+z*this.a;b=r+z*this.b;
          for(let j=0;j<12;j+=2){
            const al=kl*a+stage[j],ar=kr*b+stage[j+1];
            stage[j]=a-kl*al;stage[j+1]=b-kr*ar;
            a=al;b=ar;
          }
          this.a=Math.tanh(a);this.b=Math.tanh(b);
          a*=1-z*.48;b*=1-z*.48;
          this.phase+=x;if(this.phase>=tau)this.phase-=tau;
          break
        }
        case 'fold':{
          // Split off a continuously adjustable amount of bass before
          // folding. Interpolate the drive and average two evaluations.
          this.a+=this.p0*(l-this.a);this.b+=this.p0*(r-this.b);
          const left=(l-y*this.a)*x,right=(r-y*this.b)*x;
          const fl=Math.sin(left)+Math.sin(.5*(left+this.lastL));
          const fr=Math.sin(right)+Math.sin(.5*(right+this.lastR));
          this.lastL=left;this.lastR=right;
          this.c+=z*(fl*.20-this.c);this.d+=z*(fr*.20-this.d);
          a=this.c+y*this.a;b=this.d+y*this.b;break
        }
        case 'repeat':{
          if(!this.left){
            const n=Math.ceil(this.sr*.61)+2;
            this.left=new Float32Array(n);this.right=new Float32Array(n);
          }
          // Latch length at a grid boundary. Start dry until the first
          // complete capture, including on enabling this insert mid-beat.
          if(step>=0&&step%(this.slice*this.count)===0){
            this.window=Math.round(this.slice*7.5*this.sr/bpm);
            this.copies=this.count;this.position=0;
          }
          const n=this.window;
          if(n&&this.position<n*this.copies){
            const j=this.position%n,take=Math.floor(this.position/n);
            if(!take){this.left[j]=l;this.right[j]=r}
            const edge=Math.min(1,j/(.0015*this.sr),(n-j-1)/(.0015*this.sr));
            const gain=edge*Math.pow(x,take);
            a=this.left[j]*gain;b=this.right[j]*gain;
            this.position++;
          }
          break
        }
        case 'crush':
          if(this.hold--<=0){
            this.a=Math.round(l*this.tx)/this.tx;this.b=Math.round(r*this.tx)/this.tx;
            this.hold=this.hop-1;
          }
          a=this.a;b=this.b;break;
        case 'trem':{
          const cos=Math.cos(this.phase);
          const level=1-y*.5*(1-cos*(1+z)/(1+z*Math.abs(cos)));
          a=l*level;b=r*level;
          this.phase+=tau*bpm*x/(60*this.sr);if(this.phase>=tau)this.phase-=tau;
          break
        }
      }
      this.l=l+(a-l)*this.mix;this.r=r+(b-r)*this.mix;
    }
    clear(){
      this.lastL=this.lastR=this.a=this.b=this.c=this.d=this.phase=this.hold=this.index=0;
      if(this.left){this.left.fill(0);this.right.fill(0)}
      this.lag=this.blend=this.position=this.window=0;
      if(this.stages)this.stages.fill(0);
      if(this.ampL){this.ampL.clear();this.ampR.clear()}
    }
  }
  class Strip{
    constructor(t,sr){
      this.sr=sr;this.k=1-Math.exp(-1/(sr*.004));
      this.units=[];this.slots=new Map();this.l=this.r=0;
      this.configure(t);
      this.echo=t.echo;this.room=t.room;this.duck=t.duck;this.release=t.release;
    }
    configure(t){
      this.values={gain:t.gain,pan:t.pan,echo:t.echo,room:t.room,duck:t.duck,release:t.release};
      const old=this.slots;
      this.units=StudioFX.units(t).map(u=>{
        const prev=old.get(u.id);
        if(!prev||prev.type!==u.type)return new Unit(u,this.sr,this.k,!t.fxOff);
        prev.configure(u,!t.fxOff);return prev;
      });
      this.slots=new Map(this.units.map(u=>[u.id,u]));
      // Keep buffered effects running after the last note of a clip.
      let seconds=.06;
      for(const u of this.units)if(u.on)seconds+=u.type==='dub'?16:u.type==='repeat'?4.8:u.type==='chorus'?.024:0;
      this.tail=Math.ceil(this.sr*seconds);
    }
    set(key,value){
      const dot=key.indexOf('.');
      if(dot<0){this.values[key]=value;return}
      const slot=this.slots.get(key.slice(0,dot));
      if(!slot)return;
      const k=key.slice(dot+1);
      if(slot.values[k]!==value){slot.values[k]=value;slot.update()}
    }
    process(l,r,bpm,step=-1){
      const v=this.values,k=this.k;
      this.echo+=(v.echo-this.echo)*k;this.room+=(v.room-this.room)*k;
      this.duck+=(v.duck-this.duck)*k;this.release+=(v.release-this.release)*k;
      for(let i=0;i<this.units.length;i++){
        const u=this.units[i];u.process(l,r,bpm,step);l=u.l;r=u.r;
      }
      this.l=l;this.r=r;
    }
    clear(){for(const u of this.units)u.clear()}
  }
  return Strip;
})();
