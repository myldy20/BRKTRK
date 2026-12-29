// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Each surface edits the same patch. No parallel macro state or hidden copies.
const axes={
  acid:['tone','resonance'],steel:['mute','tone'],bass:['drive','tone'],swarm:['detune','tone'],chip:['grit','tone'],wire:['drive','tone'],
  phase:['bend','ring'],vox:['vowel','buzz'],fm:['index','feedback'],
  fm4:['index','tone'],prism:['position','tone']
};
let soundPage='pad',operator=1,padGesture=null,morph=null;
const patchNow=()=>Studio.sound(scene(),track());
function soundScope(){
  const name=esc(scene().name),local=current().sound;
  popup('Звук · '+scene().name,local?
    '<p>У сцены «'+name+'» свой звук. Можно снова использовать общий звук дорожки. Локальные настройки сбросятся, кривые сохранятся.</p>'+
      btn('soundJoin','Вернуть общий звук')+btn('close','Оставить как есть','primary'):
    '<p>Сейчас настройки общие для всех сцен без собственного звука. Создать независимую копию тембра для «'+name+'»?</p>'+
      btn('soundSplit','Только эта сцена','primary')+btn('close','Оставить общий'));
}
function patchItems(t){
  const own=(d.sounds||[]).flatMap((s,i)=>s.engine===t.engine?[['u'+i,'★ '+s.name]]:[]);
  const bank=Studio.spec(t.engine)?.presets||[];
  return [...own, ...bank.map((p,i)=>[String(i),p.name]), ['-1','Исходный']];
}
function selectedPatch(t){
  const own=Studio.savedIndex(d,t);
  if(own>=0)return 'u'+own;
  const original=Studio.spec(t.engine)?.presets[t.preset]?.parameterSnapshot;
  const match=Studio.parameters(t.engine).every(p=>(t.params[p.id]??p.defaultNormalized)===(original?.[p.id]??p.defaultNormalized));
  return match?String(t.preset):'custom';
}
function patchPicker(t){
  const items=patchItems(t),key=selectedPatch(t);
  if(key==='custom')items.unshift(['custom','Своя настройка']);
  const mix=items.some(([id])=>id!=='custom'&&id!==key);
  return '<div class="patchPicker">'+option('preset',key,'Пресет',items)+
    (mix?btn('morph','A ↔ B','soft','Смешать пресеты'):'')+
    ib('soundSave','save','Сохранить звук в проекте','soft')+'</div>';
}
function updatePicker(){
  const el=$('.patchPicker');
  if(el)el.outerHTML=patchPicker(patchNow());
}
function soundKnob(t,p,defs){
  const v=t.params[p.id]??p.defaultNormalized;
  if(p.values){
    const multiple=t.engine==='fm4'&&p.id.startsWith('ratio');
    return option('p.'+p.id,Math.round(v*(p.values.length-1)),p.label,p.values.map((s,i)=>[i,multiple?'× '+s:s]));
  }
  const key='synth.'+p.id;
  const raw=slider('p.'+p.id,v,0,1,p.label,tid,.001,FX.synthValue(p,v));
  if(!defs.has(key))return raw;
  const lane=current().lanes?.[key];
  return `<div class="fxSlider soundKnob">${lane?.on?laneControl(track(),key,defs.get(key)):raw}
    ${fxIcon('curve','Автоматизация · '+p.label,'motion:'+key,lane?.on?'lit':lane?'hasLane':'')}</div>`;
}
function fmRoute(t){
  const scheme=Math.round(t.params.algo*3);
  const routes=[
    '4 → 3 → 2 → 1','2 → 1　+　4 → 3','(2 + 3 + 4) → 1','4 → (2 + 3) → 1'
  ];
  const carrier=operator===1||(operator===3&&scheme===1);
  return `<div class="routing"><div class="row"><b>${routes[scheme]}</b>${ico('speaker',17)}</div>
    <div class="row">${range(4).map(i=>btn('operator:'+(i+1),'OP '+(i+1),operator===i+1?'on':'','Оператор '+(i+1))).join('')}</div>
    <p class="hint">${carrier?'Несущий. Его сигнал слышен на выходе.':'Модулятор. Уровень меняет спектр следующего оператора.'}</p></div>`;
}
function soundPanel(){
  const t=patchNow(),id=t.engine,bank=Studio.spec(id),defs=FX.targets(track(),scene()),xy=axes[id];
  const params=Studio.parameters(id);
  const knob=p=>soundKnob(t,p,defs);
  const at=key=>params.find(p=>p.id===key);
  const buttons=[['pad','Тембр'],['osc','Синтез'],['env','Огибающая']];
  let body='';
  if(id==='sample')return samplerSound(t,knob);
  body=patchPicker(t);
  if(xy){
    const tabs=buttons.filter(([k])=>k==='pad'||(k==='env'?bank:id!=='acid'));
    const section=tabs.some(([k])=>k===soundPage)?soundPage:'pad';
    body+='<div class="row soundPages">'+tabs.map(([k,s])=>
      btn('soundPage:'+k,s,section===k?'on':'','','aria-pressed="'+(section===k)+'"')).join('')+'</div>';
    if(section==='pad'){
      const [x,y]=xy.map(at),locked=xy.filter(k=>current().lanes?.['synth.'+k]?.on);
      const hint=locked.length?'Автоматизация · '+locked.map(k=>at(k).label).join(' и '):'';
      body+=`<div id="soundPad" style="--px:${100*t.params[x.id]}%;--py:${100-100*t.params[y.id]}%"
        role="group" aria-label="Площадка XY. Ниже два ползунка для точной настройки.">
        <span class="axisY">↑ ${esc(y.label)}</span><span class="axisX">${esc(x.label)} →</span>
        <i></i></div><small class="padHint">${esc(hint)}</small>${knob(x)+knob(y)}`;
      if(id==='acid')body+=['sweep','fall','accent','glide','shape','drive'].map(k=>knob(at(k))).join('')+
        '<small>Для старта выбери Silver. На шагах риффа чередуй акценты и слайды. Связанные ноты звучат без новой атаки.</small>';
      if(id==='steel')body+=knob(at('auto'))+'<small>Короткие ноты глушатся сильнее. В эффектах попробуй «Усилитель».</small>';
      if(id==='prism')body+=knob(at('table'));
      if(id==='fm4')body+=knob(at('algo'));
    }else if(section==='env'){
      body+='<div id="contour"></div>'+params.filter(p=>p.group==='ENV'||p.group==='OUT').map(knob).join('');
    }else if(id==='fm4'){
      body+=knob(at('algo'))+fmRoute(t)+params.filter(p=>p.id.endsWith(String(operator))).map(knob).join('')+
        '<h3>Общий звук</h3>'+params.filter(p=>p.group==='OSC'&&p.id!=='algo'&&!/\d$/.test(p.id)).map(knob).join('');
    }else{
      body+=params.filter(p=>!bank||p.group==='OSC').map(knob).join('');
    }
  }else body+=params.map(knob).join('');
  const scope=btn('soundScope',current().sound?'◆ Эта сцена':'Общий звук',
    current().sound?'soft on':'soft','Звук для сцены · '+scene().name);
  return `<div class="rack soundRack"><div class="row"><h2>${esc(engines[id][0])}</h2>
    ${scope}${btn('engine','Сменить','soft','Сменить инструмент во всех сценах')}</div>
    ${body}${btn('hear',ico('speaker')+'Послушать','primary')}</div>`;
}

function paintSound(){
  const xy=$('#soundPad'),env=$('#contour');
  if(!xy&&!env)return;
  const t=patchNow();
  const value=k=>{
    const reading=readouts.find(r=>r.key==='synth.'+k);
    return reading?.value===undefined?t.params[k]:reading.value*.01;
  };
  if(xy){
    const [a,b]=axes[t.engine];
    const hint=$('.padHint');
    if(!current().lanes?.['synth.'+a]?.on&&!current().lanes?.['synth.'+b]?.on){
      const text=playing?'Двигай палец под музыку':'Коснись поля и веди пальцем';
      if(hint.textContent!==text)hint.textContent=text;
    }
    xy.style.setProperty('--px',100*value(a)+'%');
    xy.style.setProperty('--py',100-100*value(b)+'%');
  }
  if(env){
    // Log time axis keeps even very short attacks visible.
    const a=4+value('attack')*20,b=a+4+value('decay')*20;
    const c=96-value('release')*20,y=36-32*value('sustain');
    const line='M1 36 L'+a+' 4 L'+b+' '+y+' H'+c+' L99 36';
    if(env.dataset.line===line)return;
    env.dataset.line=line;
    env.innerHTML=`<svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
      <path d="${line}Z" fill="currentColor" opacity=".13"/>
      <path d="${line}" stroke="currentColor" fill="none" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
  }
}

function savePatchDialog(){
  const t=track();
  const list=(d.sounds||[]).map((s,i)=>s.engine!==t.engine?'':`<div class="row ownSound">
    ${btn('soundLoad:'+i,esc(s.name),'grow')+ib('soundRemove:'+i,'bin','Удалить '+s.name,'danger')}</div>`).join('');
  popup('Мои звуки · '+engines[t.engine][0],`<form id="saveSound">
    <input aria-label="Название звука" maxlength="32" required placeholder="Название звука">
    <button class="primary" type="submit">Сохранить звук</button></form>
    <p class="hint">Сохранятся настройки инструмента без эффектов и кривых. Звук доступен на всех дорожках этого типа в проекте и в файле .brks.</p>`+list);
  const input=$('#saveSound input');
  input.oninput=()=>input.setCustomValidity('');
  $('#saveSound').onsubmit=e=>{
    e.preventDefault();
    const name=input.value.trim();
    if(!name||(d.sounds||[]).some(s=>s.name===name&&s.engine===t.engine)){
      input.setCustomValidity(name?'Это имя уже занято':'Укажи название');input.reportValidity();return;
    }
    modal.close();change(()=>Studio.saveSound(d,patchNow(),name));say('Звук сохранён в проекте');
  };
}
function applyPatch(key){
  if(key==='custom')return;
  const t=track();
  change(()=>Studio.useSound(d,patchNow(),key));hear(tid,selectedNote()?.[1]??t.base);
}

// Touching the pad while stopped gates an audition note. During playback
// only parameter updates go to the worklet, so recording never adds notes.
async function previewTouch(owner,hold){
  if(playing||starting)return;
  const token=owner.attempt=(owner.attempt||0)+1;
  try{
    await audio();
    if(owner.attempt!==token)return;
    if(playing||starting||track()!==owner.t||!(owner===padGesture||owner===morph))return;
    if(owner===morph)sendMorph();
    const note=Studio.note(0,selectedNote()?.[1]??owner.t.base,6,105);
    send({type:'touch',note,id:owner.t.id,scene:owner.sid,hold});
    owner.held=hold;
  }catch{say('Не удалось запустить звук')}
}
function movePad(e){
  const g=padGesture;if(!g||e.pointerId!==g.pointer)return;
  const box=g.el.getBoundingClientRect();
  const pos=[(e.clientX-box.left)/box.width,1-(e.clientY-box.top)/box.height];
  axes[g.t.engine].forEach((key,i)=>{
    const field=$('[data-key="p.'+key+'"]');
    if(!field)return; // Automation owns this axis.
    const v=Math.round(clamp(pos[i],0,1)*1000)/1000;
    if(v===g.patch.params[key])return;
    if(!g.changed){
      history(snapshot());g.changed=true;$('#head [data-do=undo]').disabled=false;
    }
    field.value=g.patch.params[key]=v;
    const p=Studio.parameters(g.t.engine).find(p=>p.id===key);
    field.nextElementSibling.value=FX.synthValue(p,v);
  });
  if(g.changed){send({type:'sound',id:g.t.id,scene:g.sid,params:g.patch.params});paintSound()}
}
function finishPad(e){
  const g=padGesture;
  if(!g||(e?.pointerId!==undefined&&e.pointerId!==g.pointer))return;
  padGesture=null;
  if(g.held)send({type:'touch'});
  else if(e?.type==='pointerup'&&!playing)hear(g.t.id,selectedNote()?.[1]??g.t.base);
  if(g.changed){updatePicker();save()}
}
document.addEventListener('pointerdown',e=>{
  if(e.target.id!=='soundPad'||padGesture||!e.isPrimary||e.button!==0)return;
  commitGesture();
  padGesture={t:track(),patch:patchNow(),sid,el:e.target,pointer:e.pointerId};
  e.target.setPointerCapture(e.pointerId);
  movePad(e);previewTouch(padGesture,true);
});
document.addEventListener('pointermove',movePad);
for(const k of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(k,finishPad);
window.addEventListener('pagehide',finishPad);
window.addEventListener('blur',finishPad);

// The A/B window only changes the audio copy. A single history entry is
// created on Apply. Back, Escape and the close button restore the original.
function openMorph(){
  const t=track(),a=patchNow(),items=patchItems(a),key=selectedPatch(a);
  const selected=items.find(([id])=>id!==key)?.[0]??'-1';
  morph={t,a,b:{...a},sid,bar,amount:0};
  popup('Смешать пресеты',`<div class="row"><b>A · Текущий звук</b><small>${esc(engines[t.engine][0])}</small></div>
    ${option('blendPreset',selected,'B · Пресет',items)}
    <div class="row blend">
      ${btn('blend:a','A','on','Только A')}
      <input id="blendAmount" aria-label="Доля B" type="range" min="0" max="100" value="0">
      ${btn('blend:b','B','','Только B')}
    </div>
    <div class="row">${btn('blend:listen','','soft','Слушать сцену или остановить')}
      <output id="blendLabel"></output></div>
    <p class="hint">Сдвигай ползунок или сравнивай A и B. Переключатели меняются в середине. Кривые партии и эффекты остаются активны.</p>
    ${pair(btn('blend:cancel','Отмена'),btn('blend:done','Применить','primary'))}`);
  const menu=$('[data-menu=blendPreset]'),slider=$('#blendAmount');
  Studio.useSound(d,morph.b,selected);
  menu.onchange=e=>{
    e.stopPropagation();Studio.useSound(d,morph.b,menu.value);
    setBlend(100,true);
  };
  slider.oninput=()=>setBlend(+slider.value,false);
  let dragging=false;
  slider.onpointerdown=e=>{
    dragging=true;slider.setPointerCapture(e.pointerId);
    previewTouch(morph,true);
  };
  slider.onlostpointercapture=()=>{
    dragging=false;
    if(!morph)return;
    if(morph.held){send({type:'touch'});morph.held=false}
    else if(!playing&&!starting)previewTouch(morph,false);
  };
  slider.onchange=e=>{e.stopPropagation();if(morph&&!dragging)previewTouch(morph,false)};
  setBlend(0,false);
}
function morphClock(){
  const b=$('[data-do="blend:listen"]');
  const text=playing||starting?'■ Стоп':'▶ Слушать сцену';
  if(b&&b.textContent!==text)b.textContent=text;
}
function sendMorph(){
  const m=morph;
  const patch=Studio.blendSound(m.a,m.b,m.amount/100);
  send({type:'sound',id:m.t.id,scene:m.sid,params:patch.params});
}
function setBlend(n,hearNote){
  const m=morph;
  m.amount=n;$('#blendAmount').value=n;
  $('#blendLabel').value='A '+(100-n)+'% · B '+n+'%';
  $('[data-do="blend:a"]').classList.toggle('on',n===0);
  $('[data-do="blend:b"]').classList.toggle('on',n===100);
  $('[data-do="blend:done"]').disabled=n===0;
  morphClock();sendMorph();
  if(hearNote)previewTouch(m,false);
}
function endMorph(apply){
  const m=morph;if(!m)return;
  morph=null;
  if(modal.open)modal.close();
  if(m.started&&(playing||starting))stop();
  send({type:'touch',cut:true});
  if(track()!==m.t)return;
  if(apply&&m.amount){
    change(()=>Object.assign(m.a,Studio.blendSound(m.a,m.b,m.amount/100)));
  }else send({type:'sound',id:m.t.id,scene:m.sid,params:m.a.params});
}
async function blendAction(id){
  const m=morph;if(!m)return;
  if(id==='done'||id==='cancel')return endMorph(id==='done');
  if(id==='listen'){
    if(playing||starting)stop();
    else{
      m.started=true;
      await play(m.sid,m.bar);
    }
    morphClock();
  }else setBlend(id==='b'?100:0,true);
}
modal.addEventListener('close',()=>{if(morph&&!modal.open)endMorph(false)});
