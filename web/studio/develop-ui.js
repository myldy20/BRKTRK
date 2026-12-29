// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Shares the band's transport, original/preview switch and undo boundary.
const Develop=StudioDevelop;
function bandTabs(){
  return '<div class="pair bandTabs">'+btn('form:pair','Бас и ударные',duet.developing?'soft':'on')+
    btn('form:open','Развить рифф',duet.developing?'on':'soft')+'</div>';
}
function formDraft(slot){
  const f=duet.form;
  return f.cache[slot]??=Develop.compose(duet.project,duetScene(),{...f,slot,variant:f.versions[slot]});
}
function formBuild(){
  const m=duet,f=m.form,s=duetScene();
  m.draft=formDraft(f.slot);
  m.rows=duetLanes(m.draft.scene,m.draft.ids);
  m.original=duetLanes(s,m.draft.ids);
  m.guide=Duo.pulses(s,f.source);
  m.derived=Duo.pulses(m.draft.scene,f.source);
  if(m.on)duetLoad();
}
function formView(){
  const m=duet,{form:f,before,only,on}=m,s=duetScene(),scroll=modal.scrollTop;
  const toggle=(k,label,flag)=>btn('duo:'+k,label,flag?'on':'','','aria-pressed="'+flag+'"');
  const variant=f.versions[f.slot],disabled=f.hold.size===f.members.length;
  const hint=['Возвращаем начало мотива. Новая концовка и более длинные аккорды.',
    'Растягиваем мотив и меняем ступени. Другие партии отвечают в паузах.',
    'Общие удары, короткие ноты и пауза перед возвратом.'][f.slot];
  const slots=Develop.names.map((name,i)=>btn('form:slot:'+i,name,f.slot===i&&!before?'current':'','',
    'style="--slot:'+['#71edbc','#ffbd7a','#aea0ff'][i]+'" aria-pressed="'+(f.slot===i&&!before)+'"'));
  const opts=(key,name,items)=>'<label><small>'+name+'</small><select data-form="'+key+'">'+items.map(([v,title])=>
    '<option value="'+v+'" '+(v===f[key]?'selected':'')+'>'+esc(title)+'</option>').join('')+'</select></label>';
  const barList=Develop.bars(s,byId(f.source)).flatMap((row,i)=>row.length?[[i,'Такт '+(i+1)]]:[]);
  const hold=f.members.map(id=>btn('form:hold:'+id,(f.hold.has(id)?ico('pin',15):'')+esc(byId(id).name),
    f.hold.has(id)?'on':'soft','Сохранить партию · '+byId(id).name,'aria-pressed="'+f.hold.has(id)+'"')).join('');
  popup('Варианты · '+s.name,
    bandTabs()+duetOrigin()+'<div class="duetSlots formSlots">'+slots.join('')+'</div>'+
    '<div class="duetChoices">'+opts('source','Мотив из партии',Develop.guides(d,s).map(t=>[t.id,t.name]))+
    opts('bar','Такт мотива',barList)+'</div>'+
    '<div class="duetPanel"><div id="duetPlot"></div><div id="duetLegend" class="row"></div></div>'+
    '<div class="duetPlayer row">'+btn('duo:listen',ico(on?'stop':'play'),'duetPlay primary',on?'Стоп':'Слушать')+
    toggle('before','Было',before)+toggle('after','Стало',!before)+toggle('only','Соло мотива',only)+'</div>'+
    '<div class="row duetVariants">'+btn('form:prev',ico('left'),'ico','Предыдущий вариант',variant===1?'disabled':'')+
    '<b>Вариант '+variant+'</b>'+btn('form:next','Ещё '+ico('right',16),'soft','Следующий вариант')+'</div>'+
    '<small class="duetReport">'+(disabled?'Для изменения освободи хотя бы одну партию.':hint)+'</small>'+
    '<details id="duetSetup" '+(f.expanded?'open':'')+'><summary>Оставить как есть · '+f.hold.size+' из '+f.members.length+'</summary>'+
    '<small>Выбери партии, которые сохранят все ноты. Сэмплы и выключенные партии всегда остаются на месте.</small>'+
    '<div class="pair formHold">'+hold+'</div></details>'+
    '<div class="duetApply">'+(before?btn('duo:after','Вернуться к варианту','primary'):
      btn('duo:apply','В копию сцены','primary','Добавить одну сцену',disabled?'disabled':'')+
      btn('duo:stage','Все три в лайв','soft','Добавить три новые сцены и открыть лайв',disabled?'disabled':''))+'</div>',m.parent?'duo:ideas':'');
  modal.classList.add('duet');modal.scrollTop=scroll;duetPlot();
}
function formAction(k,value){
  if(!duet){
    if(!Develop.guides(d,scene()).length){say('В этой сцене нужна партия с нотами');return}
    return duetAction(null,null,{develop:true});
  }
  const m=duet,f=m.form;
  if(!f)return;
  if(m.developing)f.expanded=$('#duetSetup').open;
  else m.expanded=$('#duetSetup').open;
  if(k==='pair'||k==='open'){
    m.developing=k==='open';m.only=false;modal.scrollTop=0;
  }
  if(k==='slot')f.slot=+value;
  if(k==='next'||k==='prev'){
    f.versions[f.slot]=Math.max(1,f.versions[f.slot]+(k==='prev'?-1:1));f.cache[f.slot]=null;
  }
  if(k==='hold'||k==='source'||k==='bar'){
    if(k==='hold'){if(f.hold.has(value))f.hold.delete(value);else f.hold.add(value)}
    if(k==='source'){f.source=value;f.bar=Develop.memory(Develop.bars(duetScene(),byId(value)))}
    if(k==='bar')f.bar=+value;
    f.cache=[];
  }
  m.before=false;duetBuild();
  if(k==='slot'&&!m.on)return duetPlay();
  duetView();
}
modal.addEventListener('change',e=>{
  const key=e.target.dataset.form;
  if(!key||!duet?.developing)return;
  formAction(key,e.target.value);
  modal.querySelector('[data-form="'+key+'"]')?.focus({preventScroll:true});
});
