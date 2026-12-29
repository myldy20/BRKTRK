// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Portable SMF 0/1 exchange. All work stays in the browser. The editable grid
// is in 32nds. Imported notes retain a signed tick offset and their exact gate
// in 480 PPQ so moving a lane or changing a preset does not quantize a take.
globalThis.StudioMidi = (()=>{
  const ppq=480,unit=60,bar=1920,clamp=Studio.clamp;
  const text=new TextDecoder('utf-8'),encoder=new TextEncoder();
  const clean=(v,fallback)=>v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,32)||fallback;
  function instrument(t){
    const p=t.program,name=t.name.toLowerCase();
    if(t.channel===9||/drum|барабан|ударн|перкус|percuss/.test(name))return 'kit';
    if(/keys|piano|клавиш|роял/.test(name))return 'phase';
    if(/^wire\b/.test(name))return 'wire';
    if(/^303\b|acid/i.test(name))return 'acid';
    if(/^808\b/.test(name))return 'bass';
    if((p>=26&&p<=30)||p===33||p===34)return 'steel';
    if(p>=32&&p<40||/bass|бас/.test(name))return 'bass';
    if(p>=24&&p<32||/guitar|гитар/.test(name))return 'wire';
    if(p>=40&&p<56)return 'swarm';
    return 'phase';
  }
  function steelProgram(t){
    const preset=Studio.spec('steel').presets[t.preset]?.name;
    if(preset==='Finger Bass')return 33;
    if(preset==='Picked Bass'||/бас|bass/i.test(t.name))return 34;
    return preset==='Palm Cut'?28:preset==='Neck Glass'?26:27;
  }
  function parse(buffer,name='MIDI'){
    const fail=()=>{throw Error('Повреждённый MIDI-файл')};
    const data=new Uint8Array(buffer);
    if(data.length>8*1024*1024)throw Error('Выбери MIDI до 8 МБ');
    let at=0,end=data.length;
    function one(){if(at>=end)fail();return data[at++]}
    function number(n){let x=0;while(n--)x=x*256+one();return x}
    function variable(){
      let x=0;
      for(let i=0;i<4;i++){const y=one();x=x*128+(y&127);if(y<128)return x}
      fail();
    }
    function skip(n){if(n>end-at)fail();at+=n}
    function string(n){const a=at;skip(n);return text.decode(data.subarray(a,Math.min(at,a+256)))}
    if(string(4)!=='MThd')fail();
    const length=number(4),type=number(2),count=number(2),res=number(2);
    if(length<6||!count)fail();
    if(type>1||res>=32768||!res)throw Error('Нужен MIDI типа 0 или 1 с музыкальным делением времени');
    skip(length-6);
    const lanes=[],markers=new Map(),tempos=[];
    const scale=t=>Math.round(t*ppq/res);
    let duration=0,unclosed=0,total=0;
    for(let i=0;i<count;i++){
      end=data.length;
      if(string(4)!=='MTrk')fail();
      const bytes=number(4);if(bytes>end-at)fail();end=at+bytes;
      let ticks=0,status=0,title='',words=false;
      const channels=new Map();
      while(at<end){
        ticks+=variable();
        const time=scale(ticks);
        if(time>bar*16384)throw Error('Слишком длинная временная шкала MIDI');
        let code=one();
        if(code<128){if(!status)fail();code=status;at--}
        else status=code<240?code:0;
        if(code===255){
          const meta=one(),size=variable();
          if(meta===3)title=string(size);
          else if(meta===6){
            const b=Math.round(time/bar);
            markers.set(b,clean(string(size),'Сцена '+(markers.size+1)));
          }else if(meta===81&&size===3){
            const us=number(3);if(!us)fail();tempos.push([time,us]);
          }else if(meta===88&&size>=2){
            const top=one(),bottom=one();
            if(top!==4||bottom!==2)throw Error('Сейчас импорт поддерживает размер 4/4');
            skip(size-2);
          }else{
            if(meta===5)words=true;
            skip(size);if(meta===47)break;
          }
          continue;
        }
        if(code===240||code===247){skip(variable());continue}
        if(code>=240)fail();
        const op=code>>4,ch=code&15,p=one(),v=op===12||op===13?0:one();
        if(p>=128||v>=128)fail();
        if(op!==8&&op!==9&&op!==12)continue;
        if(!channels.has(ch))channels.set(ch,{channel:ch,notes:[],active:new Map(),program:0});
        const lane=channels.get(ch);
        if(op===12){
          if(!lane.notes.length)lane.program=p;
          continue;
        }
        if(op===9&&v){
          if(++total>250000)throw Error('Слишком много нот для импорта на телефоне');
          const note={time,p,v,gate:unit*2};
          lane.notes.push(note);
          const q=lane.active.get(p)||{list:[],read:0};
          q.list.push(note);lane.active.set(p,q);
        }else{
          const q=lane.active.get(p);
          if(!q)continue;
          const n=q.list[q.read++];n.gate=Math.max(1,time-n.time);
          if(q.read===q.list.length)lane.active.delete(p);
        }
      }
      at=end;
      duration=Math.max(duration,scale(ticks));
      const used=Array.from(channels.values()).filter(x=>x.notes.length);
      for(const t of used){
        unclosed+=Array.from(t.active.values()).reduce((k,q)=>k+q.list.length-q.read,0);
        delete t.active;
        t.name=clean((title||'Дорожка '+(i+1))+(used.length>1?' · '+(t.channel+1):''),'MIDI');
        t.enabled=!words;t.engine=instrument(t);
        lanes.push(t);
        duration=Math.max(duration,t.notes[t.notes.length-1].time+1);
      }
    }
    if(!lanes.length)throw Error('В файле нет нот');
    const bars=Math.max(1,Math.ceil(duration/bar));
    const boundaries=[];
    for(let i=0;i<bars;i++){
      if(!i||markers.has(i)||i-boundaries.at(-1).start>=64)
        boundaries.push({start:i,name:markers.get(i)||'Сцена '+(boundaries.length+1)});
    }
    const scenes=boundaries.map((s,i)=>({...s,bars:(boundaries[i+1]?.start??bars)-s.start}));
    tempos.sort((a,b)=>a[0]-b[0]);
    const bpm=Math.round(60000000/(tempos[0]?.[1]||500000));
    if(bpm<50||bpm>240)throw Error('Поддерживается темп от 50 до 240 BPM');
    return {name:clean(name.replace(/\.midi?$/i,''),'MIDI'),bpm,bars,scenes,lanes,unclosed};
  }
  function convert(src){
    const d=Studio.project();
    d.name=src.name;d.bpm=src.bpm;
    d.scenes=src.scenes.map(s=>({id:'s'+d.next++,name:s.name,bars:s.bars,clips:{}}));
    let collisions=0;
    for(const lane of src.lanes){
      if(!lane.enabled)continue;
      const t=Studio.add(d,lane.engine);
      t.name=lane.name;
      if(lane.engine==='steel'){
        const p=lane.program;
        Studio.patch(t,'steel',({26:2,28:1,33:6,34:5})[p]??0);
        if(p===29||p===30)StudioFX.add(t,'amp',{gain:p===29?49:68});
      }else if(Studio.spec(lane.engine))Studio.patch(t,lane.engine,0);
      const cells=new Set();
      let i=0;
      for(const n of lane.notes){
        // Find the nearest grid cell even when the player anticipates a downbeat.
        const cell=Math.min(src.bars*32-1,Math.round(n.time/unit));
        while(i+1<src.scenes.length&&src.scenes[i+1].start*32<=cell)i++;
        const x=cell-src.scenes[i].start*32,key=cell*128+n.p;
        if(cells.has(key)){collisions++;continue}
        cells.add(key);
        Studio.clip(d.scenes[i],t.id).notes.push([x,n.p,clamp(Math.round(n.gate/unit),1,2048),
          n.v,100,1,n.time-cell*unit,Math.min(2048*unit,n.gate)]);
      }
    }
    if(!d.tracks.length)throw Error('Выбери хотя бы одну дорожку');
    if(!Studio.valid(d))throw Error('Не удалось преобразовать MIDI');
    return {d,collisions};
  }
  function encode(d){
    function int(v,n){const b=[];while(n--){b.unshift(v&255);v>>>=8}return b}
    function variable(v){
      const b=[v&127];
      while((v>>>=7)>0)b.unshift((v&127)|128);
      return b;
    }
    function meta(k,name){const b=encoder.encode(name);return [255,k,...variable(b.length),...b]}
    if(d.tracks.length>65534)throw Error('Превышен предел дорожек формата MIDI');
    const parts=[new Uint8Array([...encoder.encode('MThd'),0,0,0,6,0,1,...int(1+d.tracks.length,2),...int(ppq,2)])];
    const total=d.scenes.reduce((n,s)=>n+s.bars*bar,0);
    if(total>0xfffffff)throw Error('Слишком длинная песня для MIDI');
    let events=[],count=0;
    function add(at,bytes,priority=0){
      if(++count>1000000)throw Error('Слишком много событий для MIDI на телефоне');
      events.push({at,bytes,priority});
    }
    function finish(){
      events.sort((a,b)=>a.at-b.at||a.priority-b.priority);
      let last=0;
      const data=[];
      for(const e of events){data.push(...variable(e.at-last),...e.bytes);last=e.at}
      data.push(...variable(Math.max(0,total-last)),255,47,0);
      parts.push(new Uint8Array([...encoder.encode('MTrk'),...int(data.length,4)]),new Uint8Array(data));
      events=[];
    }
    add(0,meta(3,d.name));add(0,[255,81,3,...int(Math.round(60000000/d.bpm),3)]);
    add(0,[255,88,4,4,2,24,8]);
    let start=0;
    for(const s of d.scenes){add(start,meta(6,s.name));start+=s.bars*bar}
    finish();
    let channel=0;
    for(const t of d.tracks){
      const k=channel%15,ch=t.engine==='kit'?9:k+(k>=9?1:0);
      add(0,meta(3,t.name));
      if(ch!==9){
        channel++;
        const program=t.engine==='steel'?steelProgram(t):
          ({bass:33,acid:38,wire:27,swarm:50,chip:80,phase:5,fm:4,fm4:5,prism:89,vox:54,sample:0})[t.engine];
        add(0,[192|ch,program]);
      }
      start=0;
      for(const s of d.scenes){
        const cycle=Studio.cycle(s,t.id),beats=s.bars*32;
        const notes=Studio.read(s,t.id).notes;
        if(notes.length)for(let j=0;j<beats;j+=cycle)for(const [x,p,len,vel,,repeat,shift=0,gate=len*unit] of notes){
          if(x>=cycle||x+j>=beats)continue;
          const swing=((x+j)&2)?Math.round(1.2*(t.swing<0?d.swing:t.swing)):0;
          for(let r=0;r<repeat;r++){
            // As in the renderer, clip step zero has no pre-roll, even
            // on the second cycle or at a later scene marker.
            const offset=x?shift:Math.max(0,shift);
            const a=start+(x+j)*unit+offset+swing+Math.round(r*gate/repeat);
            if(a>=start+beats*unit)continue;
            add(a,[144|ch,p,vel],2);
            // A trailing gate must not add a phantom bar on re-import.
            add(Math.min(start+beats*unit,a+Math.max(1,Math.round(gate/repeat))),[128|ch,p,0],1);
          }
        }
        start+=beats*unit;
      }
      finish();
    }
    return new Blob(parts,{type:'audio/midi'});
  }
  return {parse,convert,encode};
})();
