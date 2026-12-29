// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Track identities never depend on the current position in the mixer.
// Time is stored in 32nds. A missing clip is a silent, empty lane.
globalThis.Studio = (() => {
  const engines = {
    kit: ['Ударные','Бочка, малый, хэты и томы',36],
    bass: ['808','Саб и скольжение',48],
    acid: ['303','Кислотный бас, акценты и слайды',40],
    swarm: ['Swarm','Широкий унисон',48],
    phase: ['Phase','Фазовые искажения',60],
    steel: ['Steel','Электрогитара и бас с глушением',40],
    wire: ['Wire','Щипковая струна',52],
    chip: ['Chip','Цифровые волны',60],
    fm: ['FM','Два оператора',60],
    fm4: ['FM-4','Четыре оператора и четыре схемы',48],
    prism: ['Prism','Движение по волновым таблицам',60],
    vox: ['Formant','Формантный синтез',60],
    sample: ['Сэмплер','Файл, слайсы и пэды',60]
  };
  const kit = {35:'Бочка 2',36:'Бочка',37:'Обод',38:'Малый',39:'Хлопок',40:'Снэр 2',41:'Том 1',42:'Хэт',43:'Низ.',44:'Педаль',
    45:'Том',46:'Откр.',47:'Том 4',48:'Верх.',49:'Крэш',50:'Том 6',51:'Райд',53:'Чашка',54:'Бубен',57:'Крэш 2',81:'Треуг.'};
  const palette=['#ff9194','#67dfbb','#ad9bff','#ffc16f','#77c5ff','#e898d1','#d2e68a','#75dacc'];
  const ranges = {gain:[0,125],pan:[-100,100],cut:[0,100],drive:[0,100],echo:[0,100],
    room:[0,100],duck:[0,100],release:[30,600],swing:[-1,45],base:[12,108]};
  const spec = id=>Object.hasOwn(BrkVoices,id)?BrkVoices[id].spec:null;
  const controls={
    kit:[['shell','Установка',0,['Электро','Акустика']],['tone','Тон',.5],['tail','Хвост',.46],['snap','Атака',.6]],
    fm:[['ratio','Частота оператора',.25],['index','Глубина FM',.34],['fall','Спад FM',.32],['feedback','Обратная связь',.1],['attack','Атака',.02],['release','Затухание',.28]],
    sample:[['start','Начало',0],['end','Конец',1],['tune','Строй',.5],['reverse','Назад',0,['Нет','Да']],['gate','Игра',0,['Целиком','По длине ноты']]]
  };
  const captions={
    ATTACK:'Атака',DECAY:'Спад',SUSTAIN:'Удержание',RELEASE:'Затухание',OCTAVE:'Октава',
    LEVEL:'Уровень',PAN:'Панорама',CUTOFF:'Срез',DRIVE:'Перегруз',RESONANCE:'Резонанс',
    BODY:'Основа',SUB:'Саб',PUNCH:'Удар','SUB WAVE':'Волна саба',GLIDE:'Глиссандо','DROP TIME':'Спад тона',
    SPREAD:'Разброс',UNISON:'Унисон',VOICES:'Голоса',WAVE:'Волна',WIDTH:'Ширина',DRIFT:'Дрейф',
    FILTER:'Фильтр','ENV → FREQ':'Огиб. → срез',BEND:'Изгиб','ENV → BEND':'Огиб. → изгиб',
    DETUNE:'Расстройка',RING:'Кольцо','ALT WAVE':'Волна 2','2ND LINE':'Доля 2',
    'A E I O U':'Гласная','END VOWEL':'Гласная 2','MORPH TIME':'Переход',BUZZ:'Гул',BREATH:'Воздух',
    FOCUS:'Фокус',FORMANTS:'Форманты',VIBRATO:'Вибрато',DEPTH:'Битность','DUTY / PM':'Импульс',
    HOLD:'Удержание',GRIT:'Зерно',DIVE:'Спад тона',BRIGHT:'Яркость','PLUCK AT':'Точка щипка',
    PICKUP:'Датчик',HARDNESS:'Жёсткость'
  };
  const localized=new Map();
  function parameters(id){
    if(localized.has(id))return localized.get(id);
    const params=spec(id)?.parameters || controls[id].map(([id,label,defaultNormalized,values])=>({id,label,defaultNormalized,values}));
    const displayed=params.map(p=>({...p,label:id==='wire'&&p.id==='ring'?'Звон':captions[p.label]??p.label}));
    localized.set(id,displayed);
    return displayed;
  }
  const copy=x=>JSON.parse(JSON.stringify(x));
  const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
  const range=n=>Array.from({length:n},(_,i)=>i);
  const project=()=>({format:'BRKTRK-Studio',version:1,name:'Новый проект',master:StudioFX.master(),bpm:128,swing:0,next:2,
    tracks:[],scenes:[{id:'s1',name:'Сцена 1',bars:1,clips:{}}],assets:{}});
  function patch(t,id,index=-1){
    const preset=spec(id)?.presets[index];
    if(id!==t.engine){delete t.riffPads;t.asset=null;t.base=engines[id][2]}
    t.engine=id;t.preset=preset?index:-1;
    t.params=preset?{...preset.parameterSnapshot}:Object.fromEntries(parameters(id).map(p=>[p.id,p.defaultNormalized]));
    return t;
  }
  // A user patch is a detached copy of the synth only. Deleting a patch
  // cannot break a track, clip automation, insert, sample or mixer state.
  const patchParams=t=>Object.fromEntries(parameters(t.engine).map(p=>[p.id,t.params[p.id]??p.defaultNormalized]));
  function saveSound(d,t,name){
    name=name.trim();
    if(t.engine==='sample'||!name||name.length>32)throw Error('Укажи название звука');
    const list=d.sounds??=[];
    if(list.some(a=>a.engine===t.engine&&a.name===name))throw Error('Это имя уже занято');
    list.push({engine:t.engine,name,params:patchParams(t)});
    t.preset=-1;
  }
  function savedIndex(d,t){
    if(t.preset!==-1||!d.sounds)return -1;
    return d.sounds.findIndex(x=>x.engine===t.engine&&parameters(t.engine).every(p=>(x.params[p.id]??p.defaultNormalized)===(t.params[p.id]??p.defaultNormalized)));
  }
  function useSound(d,t,key){
    if(String(key).startsWith('u')){
      const item=d.sounds?.[Number(key.slice(1))];
      if(!item||item.engine!==t.engine)throw Error('Выбери звук этого инструмента');
      t.preset=-1;t.params={...item.params};
    }else patch(t,t.engine,Number(key));
  }
  function blendSound(t,b,f){
    if(t.engine!==b.engine||t.engine==='sample'||!Number.isFinite(f))throw Error('Нужны два звука одного синтезатора');
    if(f<=0||f>=1){
      const which=f<=0?t:b;
      return {preset:which.preset,params:{...which.params}};
    }
    const params={};
    for(const p of parameters(t.engine)){
      const start=t.params[p.id]??p.defaultNormalized,end=b.params[p.id]??p.defaultNormalized;
      // Never walk through unrelated algorithms or tuning ratios.
      const discrete=p.values||(t.engine==='fm'&&p.id==='ratio');
      params[p.id]=discrete?(f<.5?start:end):clamp(start+(end-start)*f,0,1);
    }
    return {preset:-1,params};
  }
  function add(d,id){
    if(!Object.hasOwn(engines,id))throw Error('Неизвестный инструмент');
    const title=engines[id][0],names=new Set(d.tracks.map(t=>t.name));
    let name=title,i=1;while(names.has(name))name=title+' '+(++i);
    const t=patch({id:'t'+d.next++,name,color:d.tracks.length%palette.length,gain:80,pan:0,
      mute:false,cut:100,drive:0,echo:0,room:0,source:null,duck:0,release:160,swing:-1},id);
    d.tracks.push(t);return t;
  }
  const clip=(s,id)=>s.clips[id]??={length:0,notes:[]};
  const read=(s,id)=>s.clips[id]||{length:0,notes:[]};
  const sound=(s,t)=>s.clips[t.id]?.sound||t;
  function isolate(s,t){
    if(t.engine==='sample')throw Error('Сэмпл общий для всех сцен');
    const c=clip(s,t.id);
    return c.sound??={engine:t.engine,preset:t.preset,params:patchParams(t)};
  }
  const cycle=(s,id)=>read(s,id).length||s.bars*32;
  const note=(x,p,l=2,v=100)=>[x,p,l,v,100,1];
  function place(c,n){
    const i=c.notes.findIndex(m=>m[0]===n[0]&&m[1]===n[1]);
    if(i<0)c.notes.push(n);else c.notes[i]=n;
    c.notes.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  }
  function copyName(list,source){
    const names=new Set(list.map(v=>v.name));
    for(let i=2;;i++){
      const suffix=' ·'+i,name=source.slice(0,32-suffix.length)+suffix;
      if(!names.has(name))return name;
    }
  }
  function addScene(d,source){
    const s=source?copy(source):{bars:1,clips:{}};
    s.id='s'+d.next++;if(source)s.name=copyName(d.scenes,source.name);
    else{
      let i=d.scenes.length+1;
      do{s.name='Сцена '+i++}while(d.scenes.some(a=>a.name===s.name));
    }
    d.scenes.splice(source?d.scenes.indexOf(source)+1:d.scenes.length,0,s);return s;
  }
  function move(list,ids,delta){
    const start=delta<0?0:list.length-1;
    for(let i=start;i>=0&&i<list.length;i-=delta){
      const other=list[i+delta];
      if(ids.has(list[i].id)&&other&&!ids.has(other.id))[list[i],list[i+delta]]=[other,list[i]];
    }
  }
  function duplicate(d,ids){
    const refs=new Map(),added=[],named=d.tracks.slice();
    for(const t of d.tracks)if(ids.has(t.id))refs.set(t.id,'t'+d.next++);
    d.tracks=d.tracks.flatMap(t=>{
      if(!refs.has(t.id))return [t];
      const dup={...copy(t),id:refs.get(t.id),name:copyName(named,t.name),source:refs.get(t.source)||t.source};
      named.push(dup);
      for(const s of d.scenes)if(s.clips[t.id])s.clips[dup.id]=copy(s.clips[t.id]);
      added.push(dup.id);return [t,dup];
    });
    return added;
  }
  function prune(d){
    const used=new Set(d.tracks.map(t=>t.asset));
    for(const id of Object.keys(d.assets))if(!used.has(id))delete d.assets[id];
  }
  function remove(d,ids){
    d.tracks=d.tracks.filter(t=>!ids.has(t.id));
    for(const t of d.tracks)if(ids.has(t.source)){t.source=null;t.duck=0}
    for(const s of d.scenes){
      for(const id of ids)delete s.clips[id];
      if(s.motif&&ids.has(s.motif.track))delete s.motif;
    }
    prune(d);
  }
  function changeBars(s,bars){
    s.bars=clamp(bars,1,64);
    // Hidden tail notes are retained. Growing the scene restores them.
  }
  function copyBar(scene,t,bar){
    return read(scene,t).notes.filter(n=>Math.floor(n[0]/32)===bar).map(([x,...rest])=>[x%32,...rest]);
  }
  function putBar(s,id,bar,notes,end=Infinity){
    const c=clip(s,id);c.notes=c.notes.filter(n=>Math.floor(n[0]/32)!==bar||n[0]>=end);
    for(const [x,...rest] of notes)if(bar*32+x<end)c.notes.push([bar*32+x,...rest]);
    c.notes.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  }
  const swingOf=(d,t)=>t?.swing>=0?t.swing:d.swing;
  // Keep the cell and the receiving track's clock. The file format
  // allows an attack to anticipate a step by at most half a 32nd.
  function align(x,offset,sourceSwing,targetSwing){
    const delta=x&2?1.2*(sourceSwing-targetSwing):0;
    return clamp(Math.round(offset+delta),x?-30:0,59);
  }
  function follow(d,s,id,from,bar,allSlices=false,pitch){
    const src=d.tracks.find(t=>t.id===from),t=d.tracks.find(t=>t.id===id);
    const c=read(s,id),used=new Set(c.notes.map(n=>n[0]));
    const length=cycle(s,from),end=Math.min((bar+1)*32,cycle(s,id),s.bars*32);
    const source=read(s,from),sliced=source.slices&&!allSlices;
    const kicks=sliced?StudioDuo.drumPulses(d,s,from,StudioDuo.kick)[bar]:null;
    let count=0;
    for(const [step,p,,v,chance,,dt=0] of source.notes){
      if(!chance||(src.engine==='kit'&&p!==36&&p!==35)||step>=length)continue;
      for(let x=step;x<end;x+=length){
        if(x<bar*32||used.has(x)||sliced&&!kicks.has(x%32))continue;
        const n=note(x,pitch??(c.slices?60:t.base),2,v);
        const offset=sliced?kicks.get(x%32).dt:step?dt:Math.max(0,dt);
        const shift=align(x,offset,swingOf(d,src),swingOf(d,t));
        if(shift)n.push(shift,120);
        place(clip(s,id),n);used.add(x);count++;
      }
    }
    return count;
  }
  function demo(){
    const d=project();d.name='Первый грув';d.bpm=136;
    const drums=add(d,'kit'),bass=patch(add(d,'bass'),'bass',0),keys=patch(add(d,'phase'),'phase',0);
    const a=d.scenes[0];a.name='Основа';
    bass.source=drums.id;bass.duck=45;keys.echo=24;keys.room=30;
    const hits=(s,t,p,list)=>list.forEach(i=>place(clip(s,t.id),note(i*2,p,2,p===42?72:106)));
    hits(a,drums,36,[0,6,8,11]);hits(a,drums,38,[4,12]);hits(a,drums,42,[0,2,4,6,8,10,12,14]);
    follow(d,a,bass.id,drums.id,0);
    const b=addScene(d,a);b.name='Развитие';
    hits(b,drums,38,[10,15]);hits(b,keys,60,[2,10]);hits(b,keys,67,[2,10]);hits(b,keys,63,[7,14]);
    const c=addScene(d,b);c.name='Пауза';delete c.clips[drums.id];delete c.clips[bass.id];
    return d;
  }
  // Project validation is intentionally independent of realtime voice limits.
  function valid(d){
    const int=(x,lo,hi)=>Number.isInteger(x)&&x>=lo&&x<=hi;
    const title=x=>typeof x==='string'&&x.trim().length&&x.length<=32;
    const obj=x=>x&&Object.getPrototypeOf(x)===Object.prototype;
    if(!obj(d)||!StudioFX.validMaster(d.master)||d.format!=='BRKTRK-Studio'||d.version!==1||!title(d.name)||!int(d.bpm,50,240)||
       !int(d.swing,0,45)||!Array.isArray(d.tracks)||!Array.isArray(d.scenes)||!d.scenes.length||
       !int(d.next,2,Number.MAX_SAFE_INTEGER-1)||!obj(d.assets))return false;
    // Original kits predate the acoustic selector. Missing means electro
    // everywhere, including saved patches and local scene sounds.
    const missingShell=x=>x.engine==='kit'&&!Object.hasOwn(x.params,'shell');
    function validParams(x){
      return parameters(x.engine).every(p=>{
        if(p.id==='shell'&&missingShell(x))return true;
        const n=x.params[p.id];return Number.isFinite(n)&&n>=0&&n<=1;
      });
    }
    function validSound(x){
      if(!obj(x)||typeof x.engine!=='string'||!Object.hasOwn(engines,x.engine)||
        x.engine==='sample'||!obj(x.params))return false;
      const list=parameters(x.engine);
      return Object.keys(x.params).length===list.length-Number(missingShell(x))&&validParams(x);
    }
    if(d.sounds!==undefined){
      if(!Array.isArray(d.sounds))return false;
      const names=new Set();
      for(const x of d.sounds){
        if(!validSound(x)||!title(x.name))return false;
        const key=x.engine+'/'+x.name;
        if(names.has(key))return false;
        names.add(key);
      }
    }
    const badEvent=n=>!Array.isArray(n)||(n.length!==6&&n.length!==8)||
             (n.length===8&&(!int(n[6],-30,59)||!int(n[7],1,122880)))||
             !int(n[0],0,2047)||!int(n[1],0,127)||
             !int(n[2],1,2048)||!int(n[3],1,127)||!int(n[4],0,100)||!int(n[5],1,4);
    function validBank(bank){
      return Array.isArray(bank)&&bank.length>0&&bank.length<=24&&bank.every(pad=>
        Array.isArray(pad)&&pad.length>0&&pad.length<=16&&
        pad.every(n=>!badEvent(n)&&n[0]===0)&&new Set(pad.map(n=>n[1])).size===pad.length);
    }
    const ids=new Set();
    function take(id,prefix){
      if(typeof id!=='string'||!/^([tsa])[1-9]\d*$/.test(id)||id[0]!==prefix||Number(id.slice(1))>=d.next||ids.has(id))return false;
      ids.add(id);return true;
    }
    const frames=new Map();
    for(const [id,a] of Object.entries(d.assets)){
      if(!take(id,'a')||!obj(a)||!title(a.name)||typeof a.data!=='string'||!a.data.length||a.data.length>768000||
        a.data.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(a.data))return false;
      try{const n=atob(a.data).length;if(n%2)return false;frames.set(id,n/2)}catch{return false}
    }
    for(const t of d.tracks){
      if(!obj(t)||!StudioFX.validTrack(t)||!take(t.id,'t')||!title(t.name)||!int(t.color,0,palette.length-1)||typeof t.mute!=='boolean'||
         typeof t.engine!=='string'||!Object.hasOwn(engines,t.engine)||!obj(t.params)||
         !int(t.preset,-1,(spec(t.engine)?.presets.length||0)-1)||
         !Object.entries(ranges).every(([k,range])=>int(t[k],...range))||
         !validParams(t)||t.riffPads!==undefined&&!validBank(t.riffPads))return false;
      if(t.engine==='sample'?(!ids.has(t.asset)||t.asset[0]!=='a'||t.params.start>=t.params.end):t.asset!==null)return false;
    }
    const tracks=new Map(d.tracks.map(t=>[t.id,t]));
    const isTrack=id=>ids.has(id)&&id[0]==='t';
    for(const t of d.tracks)if(t.source!==null&&(!isTrack(t.source)||t.source===t.id))return false;
    for(const s of d.scenes){
      if(!obj(s)||!take(s.id,'s')||!title(s.name)||!int(s.bars,1,64)||!obj(s.clips))return false;
      // A motif is a frozen bar, not a live reference to another scene.
      // Legacy projects have no motif. Its source scene can be removed.
      if(s.motif!==undefined){
        const m=s.motif;
        if(!obj(m)||!isTrack(m.track)||!title(m.name)||!int(m.bar,0,63)||
           m.take!==undefined&&!title(m.take)||
           !Array.isArray(m.notes)||!m.notes.length||m.notes.length>32*128)return false;
        const seen=new Set();
        for(const n of m.notes){
          if(badEvent(n)||n[0]>=32||!n[4]||seen.has(n[0]*128+n[1]))return false;
          seen.add(n[0]*128+n[1]);
        }
      }
      for(const [id,c] of Object.entries(s.clips)){
        if(!isTrack(id)||!obj(c)||!int(c.length,0,2048)||!Array.isArray(c.notes)||!StudioFX.validLanes(tracks.get(id),c.lanes))return false;
        if(c.silent!==undefined&&typeof c.silent!=='boolean')return false;
        if(c.slices!==undefined&&(tracks.get(id).engine!=='sample'||
           !StudioSlices.valid(c.slices,frames.get(tracks.get(id).asset))))return false;
        if(c.sound!==undefined&&(!validSound(c.sound)||c.sound.engine!==tracks.get(id).engine||
          !int(c.sound.preset,-1,(spec(c.sound.engine)?.presets.length||0)-1)))return false;
        const keys=new Set();
        for(const n of c.notes){
          if(badEvent(n))return false;
          if(c.slices&&(n[1]<60||n[1]>=60+c.slices.pads.length))return false;
          const key=c.slices?n[0]:n[0]*128+n[1];if(keys.has(key))return false;keys.add(key);
        }
      }
    }
    return true;
  }
  function encode(samples){
    const a=new Uint8Array(samples.length*2),v=new DataView(a.buffer);
    for(let i=0;i<samples.length;i++)v.setInt16(i*2,Math.round(clamp(samples[i],-1,1)*32767),true);
    let data='';for(let i=0;i<a.length;i+=12000)data+=btoa(String.fromCharCode(...a.subarray(i,i+12000)));
    return data;
  }
  function decode(data){
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0)),dv=new DataView(bytes.buffer);
    return Float32Array.from({length:bytes.length/2},(_,i)=>dv.getInt16(i*2,true)/32767);
  }
  return {range,clamp,copy,project,add,patch,saveSound,savedIndex,useSound,blendSound,addScene,clip,read,sound,isolate,cycle,note,place,move,duplicate,remove,prune,
    changeBars,copyBar,putBar,swingOf,align,follow,demo,valid,encode,decode,engines,kit,palette,parameters,spec};
})();
