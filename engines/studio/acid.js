// SPDX-License-Identifier: GPL-3.0-only
// Studio acid voice. Coupled diode ladder approximation and a separate
// accent sweep. All the state is local to the voice or its mono channel.
class Tone {
  constructor(rate){
    this.rate=rate;
    this.bodyRate=1-Math.exp(-Math.PI*113/rate);
    this.dcRate=1-Math.exp(-TAU*27/rate);
    this.sagRate=1-Math.exp(-16/(rate*.165));
    this.pulseRate=1-Math.exp(-16/(rate*.062));
  }
  trigger(hz,p){
    this.current=this.target=hz;
    this.logHz=Math.log2(hz);
    this.phase=this.startPhase||0;
    this.s1=this.s2=this.s3=this.s4=this.dc=this.anti=this.body=0;
    this.envelope=1;
    this.charge=this.startCharge||0;
    this.startCharge=this.startPhase=0;
    this.strike=0;this.pulse=0;
    this.glide(this.velocity??1);
  }
  glide(v){
    // A slide changes the control voltage without firing the main envelope.
    // A sequenced accent can still excite its own shorter contour.
    this.strike=v*127>=110?1:0;
    if(this.strike)this.pulse=1;
  }
  update(hz,p){
    this.target=hz;
    this.port=1-Math.exp(-16/(this.rate*(.003+.111*p.glide*p.glide)));
    this.logHz+=this.port*(Math.log2(hz)-this.logHz);
    const next=2**this.logHz;
    this.step=(next-this.current)/16;
    const r=p.resonance,depth=p.accent;
    const decay=this.strike?.055:.048*14**p.fall;
    this.envelope*=Math.exp(-16/(this.rate*decay));
    // The higher the resonance, the slower the accent rises. Between
    // attacks the capacitor retains a fraction of the previous sweep.
    const fill=1-Math.exp(-16/(this.rate*(.002+.045*r*r)));
    this.charge+=fill*this.pulse*(1-this.charge)-this.sagRate*this.charge;
    this.pulse*=1-this.pulseRate;
    const accent=depth*(this.charge*(.6+1.36*r)+.44*(1-r)*this.pulse);
    const base=50*2**(5.94*p.tone);
    const cut=base*2**(p.sweep*(4.67*this.envelope-.80)+accent);
    // Two substeps per frame. Solve the tridiagonal trapezoidal system
    // backwards, then substitute forwards. Neighbouring stages load one
    // another. The last integrating stage has half the capacitance.
    const g=Math.tan(Math.PI*clip(cut,36,Math.min(10800,this.rate*.33))/(2*this.rate))/Math.SQRT2;
    const den=1+2*g;
    this.a4=1/den;this.b4=2*g*this.a4;
    this.a3=1/(den-g*this.b4);this.b3=g*this.a3;
    this.a2=1/(den-g*this.b3);this.b2=g*this.a2;
    this.a1=1/(den-g*this.b2);this.b1=g*this.a1;
    this.res=(1-(1-r)**1.09)*16.9*(.75+.25*cut/(cut+285));
    this.loop=this.res*this.b1*this.b2*this.b3*this.b4;
    this.drive=1+5*p.drive*p.drive;
    this.gain=(1+.59*depth*this.pulse+.19*depth*this.charge)*(.99-.4*p.drive);
    this.shape=p.shape;
  }
  filter(input){
    const h4=this.a4*this.s4;
    const h3=this.a3*this.s3+this.b3*h4;
    const h2=this.a2*this.s2+this.b2*h3;
    const h1=this.a1*this.s1+this.b1*h2;
    const z=h4+this.b4*(h3+this.b3*(h2+this.b2*h1));
    // Solve u = saturate(input - k * y4) with instantaneous feedback.
    const x=input-this.res*z;
    const a=x/(1+this.loop),b=1/Math.sqrt(1+a*a);
    const u=a+(a*b-a)/(1+this.loop*b*b*b);
    const s1=h1+this.b1*u;
    const s2=h2+this.b2*s1;
    const s3=h3+this.b3*s2;
    const s4=h4+this.b4*s3;
    this.s1=2*s1-this.s1;this.s2=2*s2-this.s2;
    this.s3=2*s3-this.s3;this.s4=2*s4-this.s4;
    return s4;
  }
  sample(){
    this.current+=this.step;
    const dx=this.current/(2*this.rate);
    // The pulse is derived from the ramp. Its duty follows frequency.
    const duty=.43+.11*this.current/(this.current+190);
    let out=0;
    for(let i=0;i<2;i++){
      const saw=wave(2,this.phase,dx);
      const pulse=.72*wave(3,this.phase,dx,duty)+.12*saw;
      const osc=saw+this.shape*(pulse-saw);
      this.phase=wrap(this.phase+dx);
      const wet=this.filter(.29*osc);
      this.body+=this.bodyRate*(osc-this.body);
      const drive=(wet*(3.25+this.res*2.35)+this.body*this.res*.037)*this.drive;
      const y=Math.tanh(drive);
      out+=.25*(this.anti+y);this.anti=y;
    }
    this.dc+=this.dcRate*(out-this.dc);
    return (out-this.dc)*this.gain*1.22;
  }
}
