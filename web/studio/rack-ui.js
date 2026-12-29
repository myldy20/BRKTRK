// SPDX-License-Identifier: GPL-3.0-only
'use strict';
let expandedFx='',motion=null;
const FX=StudioFX;
const fxIcon=(k,title,cmd,css='')=>ib(cmd,k,title,'fxIcon '+css);
const activeLines=c=>Object.values(c.lanes||{}).filter(l=>l.on).length;
let readouts=[];
function laneControl(t,key,meta){
  const label=meta.name.split(' / ').at(-1);
  return btn('laneEdit:'+t.id+':'+key,
    `<span>${label}</span><span class="moving"><i></i></span><output></output>`,
    'readout','Редактировать автоматизацию · '+label,
    'data-reading="'+key+'" data-id="'+t.id+'"');
}
function bindReadouts(){
  const defs=new Map();
  readouts=$$('[data-reading]').map(el=>{
    const {id,reading:key}=el.dataset;
    const c=Studio.read(scene(),id),length=Studio.cycle(scene(),id);
    const lane=c.lanes[key];
    if(!defs.has(id))defs.set(id,FX.targets(byId(id),scene()));
    return {key,points:lane.points.filter(p=>p[0]<Math.min(length,scene().bars*32)),
      smooth:lane.smooth,length,meta:defs.get(id).get(key),output:el.querySelector('output'),fill:el.querySelector('i')};
  });
}
function updateReadouts(){
  for(const r of readouts){
    const {min,max,base,show}=r.meta;
    const pos=playing?Math.max(0,step)%r.length:bar*32%r.length;
    const v=r.points.length?Math.round(FX.curve(r.points,r.smooth,pos)):base;
    if(r.value===v)continue;
    r.value=v;r.output.value=show(v);r.fill.style.width=((v-min)/(max-min)*100)+'%';
  }
}
function fxSlider(key,meta,lanes){
  const lane=lanes[key];
  const {name,show,min,max,base}=meta;
  const label=name.split(' / ').at(-1);
  // A single active point holds one value for this entire clip. Let the
  // musician adjust that value in place, without touching the track default.
  const local=lane?.on&&lane.points.length===1&&lane.points[0][0]<Math.min(length(),scene().bars*32);
  const held=local&&lane.points[0][1];
  const field=local?slider('held.'+key,held,min,max,'◆ '+label,tid,1,show(held)):
    lane?.on?laneControl(track(),key,meta):
    slider(key.includes('.')?'fx.'+key:key,base,min,max,label,tid,1,show(base));
  return `<div class="fxSlider">${field}
    ${fxIcon('curve','Автоматизация · '+label,'motion:'+key,lane?.on?'lit':lane?'hasLane':'')}
  </div>`
}
function effects(){
  const t=track(),units=FX.units(t),defs=FX.targets(t,scene()),lanes=current().lanes||{};
  const sampler=byId(t.source)?.engine==='sample';
  const laneCount=Object.keys(lanes).length;
  const control=key=>fxSlider(key,defs.get(key),lanes);
  const items=units.map((u,i)=>{
    const meta=FX.types[u.type],open=expandedFx===u.id;
    const values=Object.entries(meta.params);
    const first=values[0][0];
    const summary=lanes[u.id+'.'+first]?.on?'Авто':values[0][1][2](u.params[first]);
    const hasLine=Object.keys(lanes).some(k=>k.startsWith(u.id+'.')&&lanes[k].on);
    return `<div class="insert ${open?'expanded':''} ${u.on&&!t.fxOff?'':'dry'}">
      <div class="insertTitle">
      ${fxIcon('power',(u.on?'Выключить ':'Включить ')+meta.name,'fxPower:'+u.id,u.on?'lit':'')}
      ${btn('fxOpen:'+u.id,`<span><b>${meta.name}</b>${hasLine?ico('curve',15):''}</span>
        <small>${summary}</small>${ico(open?'up':'down',17)}`,'insertName','','aria-expanded="'+open+'"')}
      </div>
      ${open?`<div class="insertBody">${values.map(([k])=>control(u.id+'.'+k)).join('')}
        <div class="row insertTools">
          ${btn('fxMove:'+u.id+':up',ico('up'),'ico','Раньше в цепи',i?'':'disabled')}
          ${btn('fxMove:'+u.id+':down',ico('down'),'ico','Позже в цепи',i+1<units.length?'':'disabled')}
          ${fxIcon('copy','Дублировать обработку','fxCopy:'+u.id)}
          ${fxIcon('bin','Удалить эффект','fxRemove:'+u.id,'danger')}
        </div></div>`:''}
    </div>`;
  }).join('');
  return `<div class="fxRack">
    <div class="row fxHeading"><h3>Цепочка</h3>
      ${btn('fxPresets','Пресеты','soft')+btn('fxBypass',t.fxOff?'В обходе':'Включена',t.fxOff?'danger':'on','Сравнить с сухим звуком')}
    </div>
    <div class="inserts">${items||'<p class="hint">Сигнал идёт прямо в микшер.</p>'}</div>
    <div class="pair fxActions">${btn('fxAdd',ico('plus',17)+'Эффект','primary')+
      btn('motion',ico('curve',17)+'Автоматизация'+(laneCount?' · '+laneCount:''),laneCount?'on':'soft')}</div>
    <div class="row fxHeading"><h3>Микшер</h3>${btn('hear',ico('speaker',16)+'Послушать','bare')}</div>
    ${control('gain')+control('pan')+control('echo')+control('room')}
    <div class="row fxHeading"><h3>Сайдчейн</h3>${t.source?btn('fxPump','Под ритм','soft'):''}</div>
    ${option('source',t.source||'','Источник',[['','Нет'],...d.tracks.filter(x=>x!==t).map(x=>[x.id,x.name])])}
    ${sampler?option('duckKick',t.duckKick?'kick':'all','Запуск',[
      ['all','Все слайсы'],['kick','Только бочка']]):''}
    ${t.source?option('duckMode',t.duckMode||'fixed','Режим',[
      ['fixed','Фиксированный'],['auto','Авто · весь сигнал'],['low','Авто · низ до 160 Гц']])+
      control('duck')+control('release')+
      '<div class="reduction"><small>Ослабление</small><progress id="reduction" max="1" value="0"></progress><output id="reductionDb">0 дБ</output></div>'+
      (t.duckMode==='auto'||t.duckMode==='low'?'<p class="hint">Тихие удары приглушают слабее, частые сокращают возврат. Ручка задаёт его максимум.</p>':''):''}
    <p class="hint">${sampler&&t.duckKick?'Бочку определяют те же метки, что и для баса. В сценах без нарезки приглушения нет.':
      'Установка запускает сайдчейн бочкой. У сэмплера и синтезатора срабатывает каждая нота.'} Заглушенный источник тоже работает.</p>
    </div>`
}
function paintReduction(v){
  const meter=$('#reduction');if(!meter)return;
  meter.value=v;
  $('#reductionDb').value=Number((20*Math.log10(Math.max(.001,1-v))).toFixed(1))+' дБ';
}
function fxPanel(cmd,id,arg){
  const t=track(),list=FX.units(t),i=list.findIndex(u=>u.id===id);
  const cards=(items)=>'<div class="fxCards">'+items.map(([action,title,desc])=>
    btn(action,`<b>${title}</b><small>${desc}</small>`,'fxCard')).join('')+'</div>';
  switch(cmd){
    case 'fxOpen':expandedFx=expandedFx===id?'':id;draw();break;
    case 'fxAdd':
      popup('Добавить эффект',cards(Object.entries(FX.types).map(([key,e])=>['fxCreate:'+key,e.name,e.info])));break;
    case 'fxCreate':
      modal.close();change(()=>{t.fxOff=false;expandedFx=FX.add(t,id).id});
      $('.insert.expanded')?.scrollIntoView({block:'nearest'});break;
    case 'fxPower':change(()=>{t.fx=list;list[i].on=!list[i].on});break;
    case 'fxBypass':change(()=>{t.fxOff=!t.fxOff});break;
    case 'fxMove':{
      const j=i+(arg==='up'?-1:1);
      if(!list[j])break;
      change(()=>{t.fx=list;[list[i],list[j]]=[list[j],list[i]]});break
    }
    case 'fxCopy':
      change(()=>{
        const copy=FX.add(t,list[i].type,list[i].params);
        t.fx.splice(i+1,0,t.fx.pop());expandedFx=copy.id;
        for(const s of d.scenes){
          const lanes=s.clips[tid]?.lanes;
          for(const [key,lane] of Object.entries(lanes||{}))if(key.startsWith(id+'.'))
            lanes[copy.id+key.slice(id.length)]=Studio.copy(lane);
        }
      });break;
    case 'fxRemove':{
      const linked=d.scenes.some(s=>Object.keys(s.clips[tid]?.lanes||{}).some(k=>k.startsWith(id+'.')));
      if(linked)confirmAction('Удалить эффект?','Его автоматизация тоже исчезнет во всех сценах.','fxDrop:'+id,'Удалить');
      else fxPanel('fxDrop',id);
      break
    }
    case 'fxDrop':modal.close();change(()=>{FX.remove(d,t,new Set([id]));expandedFx=''});break;
    case 'fxPresets':
      popup('Цепочки',cards(FX.recipes.map(([name,desc],i)=>['fxRecipe:'+i,name,desc]))+
        '<p class="hint">Можно добавить обработку в конец цепи или заменить её. Уровень, посылы и сайдчейн сохранятся.</p>');break;
    case 'fxRecipe':
      popup(FX.recipes[+id][0],btn('fxInstall:'+id+':append','Добавить в конец','primary')+
        btn('fxInstall:'+id+':replace','Заменить цепочку','danger')+
        '<p class="hint">При замене удалятся эффекты этой дорожки и их автоматизация во всех сценах. Действие можно отменить.</p>','fxPresets');break;
    case 'fxInstall':
      modal.close();change(()=>{
        if(arg==='replace')FX.remove(d,t,new Set(list.map(u=>u.id)));
        for(const [type,p] of FX.recipes[+id][2])FX.add(t,type,p);
        t.fxOff=false;expandedFx='';
      });break;
    case 'fxPump':
      popup('Сайдчейн под ритм',cards([['fxTime:0.25','1/16 · быстро','Короткий удар'],['fxTime:0.5','1/8 · упруго','Освободить место для бочки'],['fxTime:0.75','3/16 · с точкой','Длинный возврат'],['fxTime:1','1/4 · в долю','Выраженная пульсация']])+
        '<p class="hint">Подставить время возврата для текущего темпа '+d.bpm+' BPM, максимум 600 мс.</p>');break;
    case 'fxTime':modal.close();change(()=>{t.release=clamp(Math.round(60000/d.bpm*Number(id)),30,600)});break;
  }
}
function editFxSlider(t,key,value,el){
  const [,id,param]=key.split('.');
  const list=t.fx??=FX.units(t),u=list.find(x=>x.id===id);
  u.params[param]=value;
  const spec=FX.types[u.type],label=spec.params[param][2](value);
  if(param===Object.keys(spec.params)[0])el.closest('.insert').querySelector('.insertName small').textContent=label;
  return label;
}
function editHeldFx(t,key,value){
  const lanes=current().lanes;
  lanes[key].points[0][1]=value;
  previewMotion({tid:t.id,sid,length:length(),limit:Math.min(length(),scene().bars*32)},lanes);
  return FX.targets(t,scene()).get(key).show(value);
}

// A draft is previewed directly by the audio thread. Commit all edited
// parameters together or discard the preview, including on Android Back.
function openMotion(key){
  const t=track(),defs=FX.targets(t,scene()),lanes=copy(current().lanes||{});
  const unit=FX.units(t).find(u=>u.id===expandedFx);
  key=key||(unit&&unit.id+'.'+Object.keys(unit.params)[0])||Object.keys(lanes)[0]||defs.keys().next().value;
  const length32=length();
  motion={key,defs,lanes,tid,sid,bar,entryBar:bar,step:0,length:length32,limit:Math.min(scene().bars*32,length32),
    history:[],prevMode:mode,raf:0};
  showMotion();
}
function previewMotion(m,lanes=m.lanes){
  if(m.raf){cancelAnimationFrame(m.raf);m.raf=0}
  send({type:'lanes',id:m.tid,scene:m.sid,length:m.length,list:FX.compile(lanes,m.limit)});
}
function endMotion(apply){
  const m=motion;if(!m)return;
  motion=null;cancelAnimationFrame(m.raf);
  modal.classList.remove('motionEditor');
  if(modal.open)modal.close();
  bar=m.entryBar;
  const original=scene().clips[m.tid]?.lanes||{};
  if(m.prevMode!==mode)setMode(m.prevMode);
  if(apply&&m.sid===sid&&m.tid===tid&&JSON.stringify(original)!==JSON.stringify(m.lanes)){
    change(()=>{
      const c=Studio.clip(scene(),tid);
      if(Object.keys(m.lanes).length)c.lanes=m.lanes;else delete c.lanes;
    });
  }else previewMotion(m,original)
}
modal.addEventListener('close',()=>{if(motion&&!modal.open)endMotion(false)});
function rememberMotion(){
  const m=motion;
  m.history.push({lanes:copy(m.lanes),bar:m.bar,key:m.key,step:m.step});
  if(m.history.length>32)m.history.shift();
}
function laneDraft(){
  const m=motion;
  return m.lanes[m.key]??={on:true,smooth:true,points:[]};
}
function writePoint(index,value,start=motion.bar*32){
  const m=motion;
  const x=start+2*index;
  if(x>=m.limit)return;
  const lane=laneDraft(),pts=lane.points,at=pts.findIndex(a=>a[0]===x);
  lane.on=true;
  if(at>=0)pts[at][1]=value;
  else{pts.push([x,value]);pts.sort((a,b)=>a[0]-b[0])}
  m.step=index;
}
const motionSteps=m=>Math.min(16,Math.ceil((m.limit-m.bar*32)/2));
function showMotion(){
  const m=motion,meta=m.defs.get(m.key),last=Math.ceil(m.limit/32)-1;
  const select=Array.from(m.defs,([key,def])=>
    [key,(m.lanes[key]?.on?'● ':'')+def.name]);
  modal.classList.add('motionEditor');
  popup('Автоматизация',`<div class="row laneSelect">
      ${option('motionTarget',m.key,'Параметр',select)}
      ${fxIcon('power','Включить или отключить кривую','line:toggle')}
    </div>
    <div class="row motionBar">
      ${btn('line:prev',ico('left'),'ico','Предыдущий такт',m.bar?'':'disabled')}
      <b>Такт ${m.bar+1} / ${last+1}</b>
      ${btn('line:next',ico('right'),'ico','Следующий такт',m.bar<last?'':'disabled')}
      ${btn('line:listen','Слушать','on','Слушать такт или остановить')}
    </div>
    <div class="plotArea">
      <div id="plot" aria-label="Нарисовать автоматизацию на такт"></div>
      <div class="beatMarks"><span>1</span><span>2</span><span>3</span><span>4</span></div>
    </div>
    <div class="fineEdit">
      <button class="ico" data-do="line:back" aria-label="Шаг назад">${ico('left')}</button>
      <label class="fine"><span id="pointName"></span><input id="pointValue" aria-label="Значение шага" type="range" min="${meta.min}" max="${meta.max}" step="1"><output id="pointDisplay"></output></label>
      <button class="ico" data-do="line:forward" aria-label="Шаг вперёд">${ico('right')}</button>
    </div>
    ${last?`<div class="row motionScope"><small>Форма на</small>${btn('line:local','Такт',m.whole?'soft':'on')+btn('line:whole','Всю партию',m.whole?'on':'soft')}</div>`:''}
    <div class="row shapeRow">
      ${btn('line:rise','Рост')+btn('line:fall','Спад')+btn('line:wave','Волна')+btn('line:pulse','Пульс')}
    </div>
    <div class="row lineTools">
      ${btn('line:mode','Плавно','soft')+btn('line:erase','Убрать точку','soft')+
        fxIcon('undo','Отменить штрих','line:undo')+fxIcon('bin','Очистить параметр в сцене','line:clear','danger')}
    </div>
    <p class="hint" id="motionHint"></p>
    <div class="pair doneBar">${btn('line:cancel','Отмена')+btn('line:done','Готово','primary')}</div>`);
  const selector=$('[data-menu=motionTarget]');
  selector.onchange=e=>{e.stopPropagation();m.key=selector.value;showMotion()};
  const value=$('#pointValue');
  value.oninput=e=>{
    e.stopPropagation();
    if(!m.sliding){m.sliding=true;rememberMotion()}
    writePoint(m.step,+value.value);paintCurve();
  };
  value.onchange=()=>{m.sliding=false};
  const plot=$('#plot');
  const trace=e=>{
    if(m.pointer!==e.pointerId)return;
    const rect=plot.getBoundingClientRect();
    const index=clamp(Math.floor((e.clientX-rect.left)*16/rect.width),0,motionSteps(m)-1);
    const fraction=clamp(1-(e.clientY-rect.top-8)/(rect.height-16),0,1);
    const v=Math.round(meta.min+fraction*(meta.max-meta.min));
    const prev=m.last;
    if(prev&&prev.index!==index){
      const dir=Math.sign(index-prev.index);
      for(let j=prev.index+dir;j!==index;j+=dir)
        writePoint(j,Math.round(prev.v+(v-prev.v)*(j-prev.index)/(index-prev.index)));
    }
    writePoint(index,v);m.last={index,v};paintCurve();
  };
  plot.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    rememberMotion();plot.setPointerCapture(e.pointerId);m.pointer=e.pointerId;m.last=null;trace(e)
  };
  plot.onpointermove=trace;
  plot.onlostpointercapture=()=>{m.pointer=null};
  paintCurve(false);
}
function motionButton(id){return modal.querySelector('[data-do="line:'+id+'"]')}
function motionClock(){
  const m=motion,needle=$('#motionNeedle');
  if(!m||!needle)return;
  const x=(Math.max(0,step)%m.length)-m.bar*32;
  needle.hidden=!playing||x<0||x>=32;
  if(!needle.hidden)needle.style.left=(x*100/32)+'%';
  const button=motionButton('listen'),label=playing||starting?'Стоп':'Слушать';
  if(button.textContent!==label)button.textContent=label;
}
function paintCurve(preview=true){
  const m=motion,meta=m.defs.get(m.key),lane=m.lanes[m.key];
  const points=lane?.points.filter(p=>p[0]<m.limit)||[],smooth=lane?.smooth!==false;
  const x0=m.bar*32,steps=motionSteps(m),values=range(steps).map(i=>
    points.length?FX.curve(points,smooth,x0+i*2):meta.base);
  const h=v=>100*(v-meta.min)/(meta.max-meta.min);
  const selected=points.some(([x])=>x===x0+m.step*2);
  const blocks=values.map((v,i)=>{
    const active=points.some(p=>p[0]===x0+2*i);
    return `<i class="column ${active?'point':''} ${i===m.step?'focus':''}" style="--v:${h(v)}%"></i>`
  }).join('');
  const line=values.map((v,i)=>`${i?smooth?'L':'H':'M'}${i*10+5}${!i||smooth?' ':'V'}${100-h(v)}`).join(' ');
  const plot=$('#plot');plot.classList.toggle('muted',!lane?.on);
  plot.innerHTML=`<div class="columns">${blocks}</div>
    <svg width="100%" height="100%" viewBox="0 0 160 100" preserveAspectRatio="none" aria-hidden="true">
      <path d="${line}" stroke="currentColor" fill="none" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
    <i id="motionNeedle" hidden></i>`;
  const value=Math.round(values[m.step]);
  $('#pointName').textContent='Шаг '+(m.step+1);
  $('#pointValue').value=value;
  $('#pointDisplay').textContent=meta.show(value);
  motionButton('mode').textContent=smooth?'Плавно':'Ступени';
  motionButton('mode').disabled=!lane;
  motionButton('erase').disabled=!selected;
  motionButton('toggle').classList.toggle('lit',!!lane?.on);
  motionButton('toggle').disabled=motionButton('clear').disabled=!lane;
  motionButton('undo').disabled=!m.history.length;
  motionButton('back').disabled=!m.step;
  motionButton('forward').disabled=m.step+1>=steps;
  const option=$('[data-menu=motionTarget]').selectedOptions[0];
  option.textContent=(lane?.on?'● ':'')+meta.name;
  $('#motionHint').textContent=(!lane?'Рисуй пальцем или выбери форму. ':lane.on?'Кривая управляет ручкой. ':'Кривая отключена. ')+
    'Сцена «'+scene().name+'» · '+(steps<16?steps+' шагов в такте':'1/16');
  motionClock();
  if(preview&&!m.raf)m.raf=requestAnimationFrame(()=>{m.raf=0;if(motion===m)previewMotion(m)});
}
async function motionAction(id){
  const m=motion;if(!m)return;
  const meta=m.defs.get(m.key),lane=m.lanes[m.key],n=motionSteps(m);
  switch(id){
    case 'cancel':case 'done':endMotion(id==='done');return;
    case 'listen':
      if(playing||starting)stop();
      else{
        setMode('bar');await play(m.sid,m.bar);
        if(motion===m)previewMotion(m)
      }
      motionClock();return;
    case 'prev':case 'next':
      m.bar+=id==='prev'?-1:1;m.step=0;showMotion();
      if(playing&&mode==='bar'){await play(m.sid,m.bar);if(motion===m)previewMotion(m)}
      return;
    case 'local':case 'whole':m.whole=id==='whole';showMotion();return;
    case 'back':case 'forward':
      m.step=clamp(m.step+(id==='back'?-1:1),0,n-1);paintCurve(false);return;
    case 'undo':if(m.history.length)Object.assign(m,m.history.pop());showMotion();previewMotion(m);return;
  }
  rememberMotion();
  switch(id){
    case 'mode':lane.smooth=!lane.smooth;break;
    case 'toggle':lane.on=!lane.on;break;
    case 'clear':delete m.lanes[m.key];break;
    case 'erase':
      lane.points=lane.points.filter(p=>p[0]!==m.bar*32+m.step*2);
      if(!lane.points.length)delete m.lanes[m.key];
      break;
    default:{
      const l=laneDraft(),step=m.step;
      const start=m.whole?0:m.bar*32,count=m.whole?Math.ceil(m.limit/2):n;
      l.points=l.points.filter(([x])=>x<start||x>=start+2*count);
      l.smooth=id!=='pulse';
      for(let i=0;i<count;i++){
        const x=i/Math.max(1,count-1);
        const fraction=id==='rise'?x:id==='fall'?1-x:id==='wave' ? .5-.5*Math.cos(x*2*Math.PI) : i%4<2 ? .95 : .12;
        writePoint(i,Math.round(meta.min+(meta.max-meta.min)*fraction),start)
      }
      m.step=step;
    }
  }
  paintCurve();
}
