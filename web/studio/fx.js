// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Shared by the editor, AudioWorklet and fallback. Insert IDs are local to
// a track. Clip automation addresses IDs, never positions in the signal path.
globalThis.StudioFX=(()=>{
  const freq=v=>45*440**(v*.01);
  const hz=v=>v>=1000?(v/1000).toFixed(1)+' кГц':Math.round(v)+' Гц';
  const pct=v=>Math.round(v)+'%';
  const db=v=>Number(v.toFixed(1))+' дБ';
  const time=v=>Math.round(v)+' мс';
  const tone=v=>(v-50)*.24;
  const beat=v=>Math.round(v*.07);
  const types={
    dub:{name:'Даб-эхо',info:'Пинг-понг с фильтром и приглушением во время игры',params:{
      time:['Интервал',50,v=>['1/16','1/8','3/16','1/4','3/8'][Math.round(v*.04)]],
      feedback:['Повторы',48,pct],filter:['Яркость',56,v=>hz(580*18**(v*.01))],
      duck:['Приглушить',49,pct],mix:['Смесь',32,pct]}},
    phaser:{name:'Фейзер',info:'Шесть ступеней и стереодвижение',params:{
      rate:['Скорость',36,v=>(.045*100**(v*.01)).toFixed(2)+' Гц'],
      width:['Размах',72,pct],feedback:['Резонанс',43,pct],mix:['Смесь',50,pct]}},
    fold:{name:'Фолдер',info:'Новые обертоны с сохранением низа',params:{
      gain:['Сгиб',49,pct],body:['Чистый низ',66,pct],tone:['Яркость',54,v=>hz(900*15**(v*.01))],
      mix:['Смесь',47,pct]}},
    repeat:{name:'Нарезка',info:'Захват фрагмента и повтор в темпе',params:{
      slice:['Фрагмент',50,v=>['1/32','1/16','1/8'][Math.round(v*.02)]],
      count:['Удары',50,v=>['2','4','8'][Math.round(v*.02)]],
      tail:['Хвост',64,pct],mix:['Смесь',70,pct]}},
    low:{name:'Фильтр',info:'Срез верхних частот',params:{
      freq:['Частота',75,v=>hz(freq(v))]}},
    high:{name:'Срез низа',info:'Убирает гул и лишний бас',params:{
      freq:['Частота',27,v=>hz(20*200**(v*.01))]}},
    drive:{name:'Драйв',info:'Мягкий перегруз',params:{
      amount:['Напор',35,pct]}},
    amp:{name:'Усилитель',info:'Перегруз и гитарный кабинет',params:{
      gain:['Гейн',48,pct],tight:['Срез низа',51,pct],tone:['Яркость',57,pct],level:['Выход',56,pct]}},
    eq:{name:'Эквалайзер',info:'Три полосы на 220 Гц и 3 кГц',params:{
      low:['Низ',50,v=>db(tone(v))],mid:['Середина',50,v=>db(tone(v))],high:['Верх',50,v=>db(tone(v))]}},
    comp:{name:'Компрессор',info:'Контроль пиков и атаки',params:{
      threshold:['Порог',60,v=>db(-48+.48*v)],ratio:['Сжатие',38,v=>(1+v*.1).toFixed(1)+'×'],
      attack:['Атака',20,v=>time(1+v*.6)],release:['Возврат',23,v=>time(20+v*6)],
      makeup:['Усиление',20,v=>db(v*.12)]}},
    chorus:{name:'Хорус',info:'Движение и ширина стерео',params:{
      rate:['Скорость',26,v=>(.06*60**(v*.01)).toFixed(2)+' Гц'],
      width:['Глубина',50,pct],mix:['Смесь',36,pct]}},
    crush:{name:'Крашер',info:'Битность и прореживание',params:{
      bits:['Разрядность',50,v=>(2+Math.round(v*.14))+' бит'],
      hold:['Удержание',18,v=>(1+Math.round(v*.31))+'×'],mix:['Смесь',60,pct]}},
    trem:{name:'Пульс',info:'Ритмическая модуляция уровня',params:{
      rate:['Период',43,v=>['1/16','1/8','3/16','1/4','3/8','1/2','3/4','1 такт'][beat(v)]],
      depth:['Глубина',64,pct],shape:['Резкость',24,pct]}}
  };
  // Absent in earlier documents, which always ran the soft saturator.
  const master=(mode='limit')=>({mode,gain:mode==='limit'?-3:0,threshold:-2,ceiling:-1,release:125});
  const masterFields={
    gain:['Вход',-24,12,.5,db],threshold:['Порог',-24,0,.5,db],
    ceiling:['Потолок',-12,0,.1,db],release:['Возврат',20,800,5,time]
  };
  function validMaster(m){
    return m===undefined||obj(m)&&['limit','soft','off'].includes(m.mode)&&
      Object.entries(masterFields).every(([key,[,min,max]])=>Number.isFinite(m[key])&&m[key]>=min&&m[key]<=max);
  }
  const bus={
    gain:['Уровень',0,125,pct],pan:['Панорама',-100,100,v=>v<0?'Л '+Math.abs(v):v>0?'П '+v:'Центр'],
    echo:['Эхо · 3/16',0,100,pct],room:['Комната',0,100,pct],duck:['Глубина',0,100,pct],
    release:['Возврат',30,600,time]
  };
  const recipes=[
    ['Упругий бас','Драйв → EQ → компрессор',[
      ['drive',{amount:32}],['eq',{low:55,mid:57,high:39}],['comp',{threshold:59,ratio:32,attack:28,makeup:18}]]],
    ['Плотные барабаны','Компрессор → драйв → EQ',[
      ['comp',{threshold:61,ratio:33,attack:34,release:12,makeup:23}],['drive',{amount:14}],['eq',{low:57,mid:45,high:56}]]],
    ['Широкие клавиши','Срез низа → хорус → фильтр',[
      ['high',{freq:36}],['chorus',{rate:35,width:74,mix:47}],['low',{freq:89}]]],
    ['Дроблёный ритм','Крашер → фильтр → пульс',[
      ['crush',{bits:28,hold:33,mix:65}],['low',{freq:78}],['trem',{rate:14,depth:60,shape:67}]]],
    ['Ритм-гитара','Усилитель → EQ → срез низа',[
      ['amp',{gain:63,tone:61,tight:68,level:55}],['eq',{low:52,mid:46,high:56}],['high',{freq:25}]]],
    ['Чистый комбо','Компрессор → усилитель → хорус',[
      ['comp',{threshold:54,ratio:29,attack:16,makeup:12}],['amp',{gain:12,tone:75,tight:42,level:74}],
      ['chorus',{width:32,mix:18}]]],
    ['Кислота в стерео','Фейзер → даб-эхо',[
      ['phaser',{rate:25,width:76,feedback:39,mix:33}],['dub',{time:50,feedback:50,duck:64,mix:24}]]],
    ['Рваный брейк','Нарезка → фолдер → EQ',[
      ['repeat',{slice:0,count:0,tail:52,mix:57}],['fold',{gain:43,body:93,mix:25}],['eq',{mid:43,high:54}]]],
    ['Говорящий бас','Фолдер → фейзер → компрессор',[
      ['fold',{gain:66,body:90,mix:39}],['phaser',{rate:39,width:70,feedback:60,mix:29}],['comp',{threshold:68,makeup:9}]]]
  ];
  function make(id,type,p={}){
    const params={};
    for(const [key,def] of Object.entries(types[type].params))params[key]=p[key]??def[1];
    return {id,type,on:true,params};
  }
  // Projects saved before the rack used these two processors unconditionally.
  const units=t=>t.fx??[make('u1','low',{freq:t.cut}),make('u2','drive',{amount:t.drive})];
  function add(t,type,p){
    const rack=t.fx??=units(t);
    let i=1;
    while(rack.some(x=>x.id==='u'+i))i++;
    const unit=make('u'+i,type,p);rack.push(unit);return unit;
  }
  function remove(d,t,ids){
    t.fx=units(t).filter(u=>!ids.has(u.id));
    for(const s of d.scenes){
      const lanes=s.clips[t.id]?.lanes;
      if(!lanes)continue;
      for(const key of Object.keys(lanes))if(ids.has(key.split('.')[0]))delete lanes[key];
      if(!Object.keys(lanes).length)delete s.clips[t.id].lanes;
    }
  }
  function canMove(t,p){
    return !p.values&&(t.engine!=='sample'||p.id==='tune')&&!(t.engine==='fm'&&p.id==='ratio');
  }
  function removeSoundLanes(d,t){
    for(const s of d.scenes){
      const c=s.clips[t.id];
      if(c){delete c.sound;delete c.slices}
      if(!c?.lanes)continue;
      for(const k of Object.keys(c.lanes))if(k.startsWith('synth.'))delete c.lanes[k];
      if(!Object.keys(c.lanes).length)delete c.lanes;
    }
  }
  function synthValue(p,v){
    if(p.id==='tune')return Math.round((v-.5)*48)+' ст.';
    if(p.plainRange){
      const [a,b]=p.plainRange;
      const value=p.plainCurve==='exponential'?a*(b/a)**v:a+(p.plainCurve==='quadratic'?v*v:v)*(b-a);
      if(p.unit==='ms'&&value>=1000)return (value/1000).toFixed(2)+' с';
      if(p.unit==='Hz'&&value>=1000)return (value/1000).toFixed(1)+' кГц';
      const unit={ct:'ц.',Hz:'Гц',ms:'мс',st:'ст.'}[p.unit]||p.unit;
      return Math.round(value)+(unit==='%'?'':' ')+unit;
    }
    return Math.round(v*100)+'%';
  }
  function targets(t,s){
    const source=s?Studio.sound(s,t):t;
    const defs=new Map();
    for(const [key,[name,min,max,show]] of Object.entries(bus))
      defs.set(key,{name,min,max,show,base:t[key]});
    for(const [i,u] of units(t).entries()){
      const type=types[u.type];
      for(const [k,[label,,show]] of Object.entries(type.params)){
        defs.set(u.id+'.'+k,{name:(i+1)+' · '+type.name+' / '+label,min:0,max:100,show,base:u.params[k]});
      }
    }
    for(const p of Studio.parameters(t.engine)){
      if(!canMove(t,p))continue;
      const show=v=>synthValue(p,v*.01);
      defs.set('synth.'+p.id,{name:'Звук / '+p.label,min:0,max:100,show,base:source.params[p.id]*100});
    }
    return defs;
  }
  const obj=v=>v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
  const integer=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b;
  function validTrack(t){
    if(t.duckKick!==undefined&&typeof t.duckKick!=='boolean')return false;
    if(t.duckMode!==undefined&&!['fixed','auto','low'].includes(t.duckMode))return false;
    if(t.fxOff!==undefined&&typeof t.fxOff!=='boolean')return false;
    if(t.fx===undefined)return true;
    if(!Array.isArray(t.fx))return false;
    const ids=new Set();
    for(const u of t.fx){
      if(!obj(u)||typeof u.id!=='string'||!/^u[1-9]\d{0,8}$/.test(u.id)||ids.has(u.id)||
        typeof u.type!=='string'||!Object.hasOwn(types,u.type)||typeof u.on!=='boolean'||!obj(u.params))return false;
      ids.add(u.id);
      const keys=Object.keys(types[u.type].params);
      if(Object.keys(u.params).length!==keys.length||keys.some(k=>!integer(u.params[k],0,100)))return false;
    }
    return true;
  }
  function validLanes(t,lanes){
    if(lanes===undefined)return true;
    if(!obj(lanes))return false;
    const defs=targets(t);
    for(const [key,lane] of Object.entries(lanes)){
      const desc=defs.get(key);
      if(!desc||!obj(lane)||typeof lane.on!=='boolean'||typeof lane.smooth!=='boolean'||
        !Array.isArray(lane.points)||!lane.points.length||lane.points.length>1024)return false;
      let prev=-1;
      for(const pt of lane.points){
        if(!Array.isArray(pt)||pt.length!==2||!integer(pt[0],0,2047)||pt[0]%2||pt[0]<=prev||
          !integer(pt[1],desc.min,desc.max))return false;
        prev=pt[0];
      }
    }
    return true;
  }
  // The first point extends to the beginning and the last point holds to
  // the end. Tail points of a shortened clip are kept but have no influence.
  function curve(points,smooth,x){
    let left=0,right=points.length;
    while(left<right){
      const mid=(left+right)>>1;
      if(points[mid][0]<=x)left=mid+1;else right=mid;
    }
    if(!left)return points[0][1];
    const [a,v]=points[left-1];
    if(left===points.length||!smooth)return v;
    const [b,w]=points[left];
    return v+(w-v)*(x-a)/(b-a);
  }
  function compile(lanes,length){
    const list=[];
    for(const [key,lane] of Object.entries(lanes||{})){
      if(!lane.on)continue;
      const points=lane.points.filter(p=>p[0]<length);
      if(points.length)list.push({key,points,smooth:lane.smooth,sound:key.startsWith('synth.')?key.slice(6):null});
    }
    return list;
  }
  return {master,masterFields,validMaster,synthValue,types,bus,recipes,units,add,remove,canMove,removeSoundLanes,targets,validTrack,validLanes,curve,compile};
})();
