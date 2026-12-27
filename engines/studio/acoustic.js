// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Compact struck membranes and noisy, inharmonic metal modes. Each
// channel recycles its own instances. Nothing is allocated per sample.
globalThis.StudioKit=(()=>{
  const tau=2*Math.PI;
  const drums={35:49,36:54,37:441,38:188,39:228,40:218,
    41:77,43:93,45:113,47:138,48:163,50:191};
  const times={35:.113,36:.094,37:.041,38:.097,39:.066,40:.074,
    42:.028,44:.036,46:.138,49:.295,51:.204,53:.182,54:.063,57:.236,81:.206};
  const pan={41:.36,43:.26,45:.14,47:-.08,48:-.17,50:-.22,
    42:-.29,44:-.24,46:-.31,49:-.45,51:.31,53:.32,54:.22,57:.46,81:-.18};
  const metal=[3811,6247,7333,9053,10411,12731];
  const ride=[533,1127,2041,3247,5683,8171];
  const crash=[1049,2091,3907,5029,6743,9343];
  const triangle=[1467,3058,5269,7013,9773,12023];
  const jingles=[2541,4386,5909,8547,9863,10501];
  const skin=[1.61,2.14,2.69,3.74,4.88];
  const rim=[1.41,2.36,3.3,4.9,8.1];
  class Acoustic{
    constructor(rate){
      this.rate=rate;
      this.modes=new Float64Array(6*5);
    }
    start(note,p,v,stroke){
      const rate=this.rate,drum=drums[note];
      const detune=Math.sin(stroke*71.329+note*37.57);
      const pitch=2**((p.tone-.5)*.95)*(1+.009*detune);
      const time=(times[note]||.146)*(.42+p.tail*1.24)*(.76+.34*v);
      const position=pan[note]||0;
      this.left=1-Math.max(0,position);this.right=1+Math.min(0,position);
      this.snap=p.snap*(.52+v*.65);
      this.smooth=this.phase=this.lf=this.hf=this.mf=0;
      this.edge=this.bend=1;
      this.drop=Math.exp(-1/(time*rate));
      this.kick=note===35||note===36;
      this.cross=note===37;
      this.snare=note===38||note===39||note===40;
      this.shell=!!drum;
      this.ride=note===51||note===53;
      this.crash=note===49||note===57;
      this.triangle=note===81;
      this.edgeDrop=Math.exp(-1/(rate*(this.kick?.004:this.shell?.009:.016)));
      this.bendDrop=Math.exp(-1/(rate*(this.kick?.014:.022)));
      this.step=tau*(drum||0)*pitch/rate;
      this.velocity=.68+.32*v;
      this.brightness=1-Math.exp(-tau*6600*pitch/rate);
      this.middle=1-Math.exp(-tau*(this.shell?1280:3150)*pitch/rate);
      this.bass=1-Math.exp(-tau*(this.shell?290:1250)*pitch/rate);
      const ratios=this.shell?(this.cross?rim:skin):this.ride?ride:this.crash?crash:
        this.triangle?triangle:note===54?jingles:metal;
      this.count=0;
      for(let i=0;i<ratios.length;i++){
        const freq=ratios[i]*(drum||1)*pitch*(1+detune*.004*(i+1));
        if(freq>=rate*.47)continue;
        const f=tau*freq/rate;
        // A short mallet impulse excites the head. Filtered noise keeps
        // driving the cymbal resonators until the outer envelope dies away.
        const decay=this.shell?Math.exp(-(1+i*.45)/(rate*time)):
          Math.exp(-Math.PI*(this.triangle?3:this.ride?22+freq*.045:freq*.131)/rate);
        const a=this.modes,j=this.count;
        const strength=this.shell?.34/(i+1):this.triangle?.27:this.ride?.16/(1+i*.34):.065;
        a[j]=2*decay*Math.cos(f);a[j+1]=-decay*decay;
        a[j+2]=this.shell?0:Math.sin(f)*Math.sqrt(1-decay*decay)*.43;
        a[j+3]=0;a[j+4]=-Math.sin(f)*strength;
        this.count+=5;
      }
    }
    sample(noise){
      const a=this.modes;
      let modes=0;
      for(let j=0;j<this.count;j+=5){
        const y=a[j]*a[j+3]+a[j+1]*a[j+4]+a[j+2]*noise;
        a[j+4]=a[j+3];a[j+3]=y;modes+=y;
      }
      this.hf+=this.brightness*(noise-this.hf);
      this.mf+=this.middle*(noise-this.mf);
      this.lf+=this.bass*(noise-this.lf);
      const top=noise-this.hf,wire=(this.hf-this.lf)+.15*top;
      const crack=this.edge*this.snap;
      let x;
      if(this.shell){
        const amount=this.kick?2.5+this.snap*1.5:this.snare?.26:.13;
        this.phase+=this.step*(1+this.bend*amount);
        const head=Math.sin(this.phase),body=head+modes;
        if(this.kick)x=body*1.13+crack*(1.18*wire+.22*top);
        else if(this.cross)x=.42*body+crack*1.6*wire;
        else if(this.snare)x=.38*body+wire*(.64+this.snap*.46+crack*1.63)+.49*(this.mf-this.lf);
        else x=.89*body+crack*wire;
        x=Math.tanh(x*this.velocity*1.28);
      }else{
        const wash=(this.hf-this.mf)*.9+top*.15;
        const bell=this.triangle?.42:this.ride?.26:this.crash?.22:.18;
        const air=this.triangle?.06:this.ride?.33:this.crash?.56:.5;
        x=(wash*air+modes*bell)*(1+crack*1.6)*this.velocity;
      }
      this.bend*=this.bendDrop;this.edge*=this.edgeDrop;
      this.smooth+=this.brightness*(x-this.smooth);
      return this.smooth;
    }
  }
  return Acoustic;
})();
