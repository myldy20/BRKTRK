// SPDX-License-Identifier: GPL-3.0-only
// Monophonic acid voice. The sequencer calls glide() for overlapping gates.
// The oscillator, resonant filter and decaying contour continue across ties.
class Tone {
  constructor(rate){
    this.rate=rate;
    this.poles=new Float64Array(4);
    this.accentSlew=1-Math.exp(-1/(.003*rate));
  }
  trigger(hz,p){
    this.current=hz;this.phase=0;this.poles.fill(0);
    this.envelope=1;this.accent=this.strike=0;
    this.glide(this.velocity??1);
  }
  glide(v){
    this.strike=clip((v*127-103)/21);
  }
  update(hz,p){
    this.target=hz;
    this.port=1-Math.exp(-1/(this.rate*(.006+.154*p.glide*p.glide)));
    this.accent+=(1-(1-this.accentSlew)**16)*(this.strike-this.accent);
    const accent=this.accent*p.accent;
    const decay=.042+p.fall*p.fall*.74;
    const sweep=clip(this.envelope*(.91+.24*accent)+.27*accent);
    this.envelope*=Math.exp(-16*(1+.45*accent)/(this.rate*decay));
    const freq=clip(52*2**(p.tone*5.25+p.sweep*5.2*sweep)*(.84+.16*hz/82),46,this.rate*.31);
    // Bilinear one-poles with an algebraically solved feedback loop.
    const g=Math.tan(Math.PI*freq/this.rate);
    this.k=g/(1+g);this.res=3.97*p.resonance;
    this.factor=1/(1+this.res*this.k**4);
    this.drive=1+4.7*p.drive;
    this.level=(1+1.15*p.resonance)*(1+.61*accent);
    this.shape=p.shape;
  }
  sample(){
    this.current+=this.port*(this.target-this.current);
    const dx=this.current/this.rate;
    const osc=wave(2,this.phase,dx,.5)*(1-this.shape)+
      wave(3,this.phase,dx,.49)*this.shape*.78;
    this.phase=wrap(this.phase+dx);
    const z=this.poles,g=this.k;
    const memory=(1-g)*(z[3]+g*(z[2]+g*(z[1]+g*z[0])));
    let v=(osc*.86-this.res*memory)*this.factor;
    v=Math.tanh(v);
    for(let i=0;i<4;i++){
      const delta=g*(v-z[i]);
      v=z[i]+delta;z[i]=v+delta;
    }
    return Math.tanh(this.drive*(v+.23*z[2])*this.level)*1.25;
  }
}
