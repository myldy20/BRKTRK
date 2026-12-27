// SPDX-License-Identifier: GPL-3.0-only
// Electric string DI. A finite pick impulse starts two slightly different
// travelling waves. The magnetic pickup sees the difference between two
// points on each string, so its position changes the harmonic nulls.
class StringLoop{
  constructor(rate){
    this.line=new Float32Array(Math.ceil(rate/8)+4);
  }
  reset(width){
    this.line.fill(0);this.pos=this.bridge=this.pick=this.phase=0;this.width=width;
  }
  read(delay){
    let x=this.pos-delay;if(x<0)x+=this.line.length;
    const a=Math.floor(x),b=(a+1===this.line.length?0:a+1);
    return this.line[a]+(this.line[b]-this.line[a])*(x-a);
  }
  step(x,scratch,k,delay,pickup,t){
    let input=scratch;
    if(x<1){
      const front=(x<this.width?1:0)-this.width;
      input+=front*(1.64-.94*t.body)+(.115+.68*t.body)*Math.sin(TAU*(x+.25-this.width*.5));
    }
    this.pick+=k*(input-this.pick);
    const incident=this.read(delay);
    const reflected=t.dispersion*incident+this.phase;
    this.phase=incident-t.dispersion*reflected;
    this.bridge+=t.bridgeK*(reflected-this.bridge);
    const wave=this.pick+t.feedback*this.bridge;
    const flux=wave-(.964-.31*t.body)*this.read(pickup);
    this.line[this.pos]=wave;
    if(++this.pos===this.line.length)this.pos=0;
    return flux;
  }
}
class Tone {
  constructor(rate){
    this.rate=rate;
    this.main=new StringLoop(rate);this.double=new StringLoop(rate);
    this.coil=new Filter(rate);this.coilB=new Filter(rate);
  }
  trigger(hz,p){
    this.age=this.out=this.outB=this.side=0;
    const stroke=this.stroke||0;
    this.seed=(0xe734a237^Math.imul(stroke,0x1b873593)^Math.floor(hz*719))|0;
    const v=this.velocity??1,seconds=this.seconds??1;
    this.short=clip((.154-seconds)*14)*clip((1.28-v)*2.7);
    this.detune=ratio((this.noise()*3.2+(stroke%2?1.1:-1.1))*p.scatter);
    this.detuneB=ratio(5+this.noise()*4);
    this.attackBend=(.012+.039*p.hard)*v;
    this.period=Math.max(3,Math.round(this.rate/hz));
    this.lag=Math.round(this.rate*(.006+.002*this.noise()));
    const width=.078+.32*p.pick+.035*p.scatter*this.noise();
    this.main.reset(width);this.double.reset(width*.68+.079);
    this.pickK=1-Math.exp(-TAU*(1350+12500*p.hard*(.36+.64*v))/this.rate);
    this.scratch=.035+.37*p.hard*v;
    this.scratchDrop=Math.exp(-1/(this.rate*(.002+.005*p.hard)));
    this.shimmer=this.noise()*Math.PI;
    this.coil.reset();
    this.coil.tune(2500+1500*(1-p.pickup),.79,1);
    this.coilB.reset();
    this.coilB.tune(2370+1630*(1-p.pickup),.74,1);
  }
  noise(){
    this.seed=(Math.imul(1664525,this.seed)+1013904223)|0;
    return this.seed/2147483648;
  }
  update(hz,p,env,time){
    const damp=clip(p.mute+p.auto*this.short*(1-p.mute));
    const vibrato=.0027*p.scatter*Math.sin(time*32+this.shimmer)*clip(time*3.1);
    const period=this.rate/(hz*this.detune*(1+this.attackBend*Math.exp(-time*69)+vibrato));
    // Compensate the phase delay of the bridge. Muting should shorten
    // the note and absorb the treble without flattening the pitch.
    const loss=Math.min(period*.17,.015+.55*(1-p.tone)**2+2.4*damp*damp);
    this.bridgeK=1/(1+loss);
    const limit=this.main.line.length-2;
    // First-order allpass gives the higher partials a slightly shorter
    // trip than the fundamental on a stiff string.
    const lag=clip(period*.014,1,this.rate*.00012);
    this.dispersion=(1-lag)/(1+lag);
    this.delay=clip(period-loss-lag,2,limit);
    this.delayB=clip(period*this.detuneB-loss-lag,2,limit);
    const decay=(.54+6.4*p.ring)*Math.exp(-3.6*damp);
    this.feedback=Math.exp(-6.91/(hz*decay));
    this.tap=clip(period*(.026+.215*p.pickup),1,limit);
    this.tapB=clip(period*(.058+.146*p.pickup),1,limit);
    this.body=p.body;this.width=p.double;this.peak=(.22+.58*p.tone)*(1-.85*p.body);
    this.toneK=1-Math.exp(-TAU*(840+9700*p.tone**1.6)*(1-.46*damp)/this.rate);
  }
  sample(){
    const scratch=this.scratch>.0001?this.scratch*this.noise():0;
    const a=this.main.step(this.age/this.period,scratch,this.pickK,this.delay,this.tap,this);
    this.out+=this.toneK*(a+this.peak*this.coil.pass(a)-this.out);
    if(this.age>=this.lag){
      const b=this.double.step((this.age-this.lag)/this.period,-scratch,this.pickK*.84,this.delayB,this.tapB,this);
      this.outB+=this.toneK*(b+this.peak*this.coilB.pass(b)-this.outB);
    }
    this.age++;if(this.scratch>.0001)this.scratch*=this.scratchDrop;
    this.side=1.15*this.width*(this.out-this.outB);
    return (this.out+.73*this.width*this.outB)*(1.8-.34*this.width);
  }
}
