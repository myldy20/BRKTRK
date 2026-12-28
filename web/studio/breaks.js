// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// The bank is a local catalogue. The only persisted data are ordinary Studio
// assets and clips. No URLs, catalogue IDs or extra project keys are needed.
globalThis.StudioBreaks=(()=>{
  const B=StudioSlices,limit=B.rate*12;
  const genres={jungle:'Jungle',breakcore:'Breakcore',neurofunk:'Neurofunk','alt-metal':'Альт-метал'};
  function catalog(data){
    const error=()=>{throw Error('Повреждён каталог брейков')};
    if(data?.formatVersion!==1||data.sampler?.cutUnit!=='pcmFrames'||data.sampler.endExclusive!==true||
       !Array.isArray(data.loops)||!data.loops.length||data.loops.length>256)error();
    const groups=new Map();
    for(const f of data.loops){
      if(!f||typeof f.title!=='string'||!f.title.trim()||f.title.length>24||!Object.hasOwn(genres,f.genre)||
         !['A','B'].includes(f.variation)||f.meter!=='4/4'||f.bars!==2||
         !Number.isInteger(f.bpm)||f.bpm<50||f.bpm>240||f.channels!==1||f.sampleRate!==B.rate||f.bits!==16||
         !Number.isInteger(f.frames)||f.frames>limit||Math.round(B.rate*240*f.bars/f.bpm)!==f.frames||
         typeof f.path!=='string'||!/^wav\/[a-z0-9-]+\/[A-Za-z0-9_-]+\.wav$/.test(f.path)||
         !/^[a-f0-9]{64}$/.test(f.sha256)||!Array.isArray(f.cuts)||f.cuts.length!==f.slices+1||
         f.cuts[0]!==0||f.cuts.at(-1)!==f.frames||!B.valid(B.make(f.cuts,f.bars,true),f.frames))error();
      const pair=groups.get(f.title)||{};
      if(pair[f.variation])error();
      pair[f.variation]=f;groups.set(f.title,pair);
    }
    for(const {A,B} of groups.values()){
      if(!A||!B||A.genre!==B.genre||A.bpm!==B.bpm||A.frames+B.frames>limit||A.path===B.path)error();
    }
    return [...groups.values()];
  }

  // This pack is canonical PCM16 with a 44-byte header. Avoid browser
  // resampling, which would invalidate the original frame-accurate cuts.
  async function decode(item,bytes){
    const v=new DataView(bytes),tag=i=>v.getUint32(i),u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
    if(v.byteLength!==44+2*item.frames||tag(0)!==0x52494646||u32(4)!==v.byteLength-8||
       tag(8)!==0x57415645||tag(12)!==0x666d7420||u32(16)!==16||u16(20)!==1||
       u16(22)!==1||u32(24)!==B.rate||u32(28)!==B.rate*2||u16(32)!==2||u16(34)!==16||
       tag(36)!==0x64617461||u32(40)!==2*item.frames)throw Error('Неверный формат WAV');
    if(globalThis.crypto?.subtle){
      const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
      if(Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')!==item.sha256)throw Error('Повреждён WAV');
    }
    return {item,pcm:Float32Array.from({length:item.frames},(_,i)=>v.getInt16(44+2*i,true)/32767)};
  }

  function install(doc,s,first,second){
    const f=first.item,n=f.frames+(second?.item.frames||0);
    if(n>limit||first.pcm.length!==f.frames||second&&(second.pcm.length!==second.item.frames||
       f.title!==second.item.title||f.variation!=='A'||second.item.variation!=='B'||f.bpm!==second.item.bpm))
      throw Error('Несовместимые варианты брейка');
    const pcm=new Float32Array(n);
    pcm.set(first.pcm);
    if(second)pcm.set(second.pcm,f.frames);
    if(!doc.tracks.length)doc.bpm=f.bpm;
    // Extending a one-bar scene must not leave its accompaniment silent
    // for bar two. Keep inherited cycles and all existing notes intact.
    if(s.bars<f.bars)for(const clip of Object.values(s.clips))clip.length||=s.bars*32;
    const t=Studio.add(doc,'sample');
    t.name=f.title+(second?'':' '+f.variation);t.asset='a'+doc.next++;t.gain=100;t.swing=0;
    doc.assets[t.asset]={name:t.name,data:Studio.encode(pcm)};
    B.install(s,t,B.make(f.cuts.slice(),f.bars,true),true);
    if(second){
      const next=Studio.addScene(doc,s);
      next.name=s.name.slice(0,27)+' · B';
      B.install(next,t,B.make(second.item.cuts.map(x=>x+f.frames),second.item.bars,true),true);
    }
    return t;
  }
  return {genres,catalog,decode,install};
})();
