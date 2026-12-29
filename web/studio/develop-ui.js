// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// A form can start at the original scene, an Ideas draft or the exact
// audible pair. None of the three is an edit until the final commit.
const Develop=StudioDevelop;
function bandTabs(){
  const m=duet,dev=m.developing;
  const next=dev?'Развить рифф':m.before?'Развить исходник':'Развить '+letter(m.o.slot)+' →';
  return '<div class="pair bandTabs">'+btn('form:pair','Бас и ударные',dev?'soft':'on')+
    btn('form:open',next,dev?'on':'soft',dev?next:next+' · развить рифф')+'</div>';
}
function formProject(){return duet.developing&&duet.take?duet.take.project:duet.project}
function formDraft(slot,delta=0){
  const f=duet.form,s=duetScene(),project=formProject();
  if(!delta&&f.cache[slot])return f.cache[slot];
  const list=f.history[slot]??=Develop.choices(project,s,f);
  const draft=Develop.choose(project,s,{...f,slot},list,delta);
  if(draft)f.cache[slot]=draft;
  return f.cache[slot];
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
function formSequence(){
  const m=duet,f=m.form,chorus=formDraft(0),middle=formDraft(f.middle||1);
  const settings={...f,variant:f.history[0].seeds[f.history[0].index]};
  return Develop.sequence(formProject(),duetScene(),settings,chorus,middle,!!(m.take||m.seed));
}
function formView(){
  const m=duet,{form:f,before,only,on}=m,s=duetScene(),scroll=modal.scrollTop,project=formProject();
  const trackOf=id=>project.tracks.find(t=>t.id===id);
  const toggle=(k,label,flag)=>btn('duo:'+k,label,flag?'on':'','','aria-pressed="'+flag+'"');
  const list=f.history[f.slot],variant=list.index+1,disabled=f.hold.size===f.members.length;
  const done=list.exhausted&&variant===list.seeds.length;
  const hint=['Узнаваемое начало, длиннее акценты. Бас оставляет место риффу.',
    'Мотив растянут на вопрос и ответ. Меняются вступления и интервалы.',
    'Общие удары, короткие ноты и пауза перед возвратом.'][f.slot];
  const slots=Develop.names.map((name,i)=>btn('form:slot:'+i,name,f.slot===i&&!before?'current':'','',
    'style="--slot:'+['#71edbc','#ffbd7a','#aea0ff'][i]+'" aria-pressed="'+(f.slot===i&&!before)+'"'));
  const opts=(key,name,items)=>'<label><small>'+name+'</small><select data-form="'+key+'">'+items.map(([v,title])=>
    '<option value="'+esc(v)+'" '+(v===f[key]?'selected':'')+'>'+esc(title)+'</option>').join('')+'</select></label>';
  const lead=trackOf(f.source);
  const themes=project.scenes.filter(a=>!a.clips[f.source]?.silent&&Duo.active(a,f.source))
    .map(a=>[a.id,a.id===s.id?'Сейчас · '+a.name:a.name]);
  if(s.motif?.track===f.source)themes.unshift(['saved','Память · '+s.motif.name+(s.motif.take?' · '+s.motif.take:'')]);
  const origin=project.scenes.find(a=>a.id===f.theme);
  const barList=origin?Develop.bars(origin,lead).flatMap((row,i)=>row.length?[[i,'Такт '+(i+1)]]:[]):
    [[f.bar,'Такт '+(f.bar+1)]];
  const hold=f.members.map(id=>btn('form:hold:'+id,(f.hold.has(id)?ico('pin',15):'')+esc(trackOf(id).name),
    f.hold.has(id)?'on':'soft','Сохранить партию · '+trackOf(id).name,'aria-pressed="'+f.hold.has(id)+'"')).join('');
  const check=(action,title,flag)=>btn('form:'+action,title,flag?'on':'soft','','aria-pressed="'+flag+'"');
  const from=m.take?'Дуэт '+letter(m.o.slot)+' · '+Band.label(m.o)+' · '+m.o.variant:m.seed?'Вариант из «Идей»':'Сцена «'+s.name+'»';
  const header='<div class="formOrigin"><small>Основа · '+esc(from)+'</small>'+
    (m.pairInput&&m.baseForm?btn('form:base',m.take?'К исходнику':'Из дуэта '+letter(m.o.slot),'bare'):'')+'</div>';
  const pins=(m.take?Pins.count(m.pins):0)+(m.seed?Pins.count(m.parent.pins):0);
  const protectedText=pins?' Закреплённые шаги остаются на месте.':'';
  const extra=disabled?'Освободи хотя бы одну партию.':done?'Нового рисунка не нашлось. Попробуй другой такт или состав.':hint;
  const sequence=(m.take||m.seed?'Добавить тему':'От текущей сцены')+' → Припев → '+Develop.names[f.middle||1]+' → Возврат';
  popup('Развитие · '+s.name,
    bandTabs()+header+'<div class="duetSlots formSlots">'+slots.join('')+'</div>'+
    '<div class="duetChoices">'+opts('source','Мотив из партии',Develop.guides(project,s).map(t=>[t.id,t.name]))+
    opts('bar','Такт мотива',barList)+'</div>'+
    (themes.length>1?opts('theme','Откуда взять мотив',themes):'')+
    '<div class="duetPanel"><div id="duetPlot"></div><div id="duetLegend" class="row"></div></div>'+
    '<div class="duetPlayer row">'+btn('duo:listen',ico(on?'stop':'play'),'duetPlay primary',on?'Стоп':'Слушать')+
    toggle('before','Было',before)+toggle('after','Стало',!before)+toggle('only','Соло мотива',only)+'</div>'+
    '<div class="row duetVariants">'+btn('form:prev',ico('left'),'ico','Предыдущий вариант',variant===1?'disabled':'')+
    '<b>Вариант '+variant+'</b>'+btn('form:next','Ещё '+ico('right',16),'soft','Следующий вариант',disabled||done?'disabled':'')+'</div>'+
    '<small class="duetReport" role="status">'+extra+protectedText+'</small>'+
    '<details id="duetSetup" '+(f.expanded?'open':'')+'><summary>Защита и паузы · '+f.hold.size+' из '+f.members.length+'</summary>'+
    '<small>Оставить партии целиком. Сэмплы и выключенные партии сохраняются всегда.</small>'+
    '<div class="pair formHold">'+hold+'</div>'+
    '<div class="pair formFlags">'+check('head','Оставить начало',f.lockHead)+check('space','Под вокал',f.space)+'</div>'+
    '<small>«Оставить начало» возвращает первые две доли темы через такт. «Под вокал» убирает часть нот с третьей и четвёртой долей.</small></details>'+
    '<div class="duetApply">'+(before?btn('duo:after','Вернуться к варианту','primary'):
      btn('duo:apply','В копию сцены','primary','Добавить одну сцену',disabled?'disabled':'')+
      btn('duo:stage','Все три в лайв','soft','Добавить три новые сцены и открыть лайв',disabled?'disabled':''))+'</div>'+
    (before||disabled?'':'<details id="formSong" '+(f.songOpen?'open':'')+'><summary>Собрать форму песни</summary>'+
      '<small>'+esc(sequence)+'. В конце вернётся выбранный припев с другой концовкой.</small>'+
      '<div class="pair">'+check('middle:1','Бридж',(f.middle||1)===1)+check('middle:2','Брейкдаун',f.middle===2)+'</div>'+
      btn('form:sequence','Добавить '+(m.take||m.seed?'4 сцены':'3 сцены')+' по порядку','primary full')+'</details>'),
    m.pairInput?'form:pair':m.parent?'duo:ideas':'');
  modal.classList.add('duet');modal.scrollTop=scroll;duetPlot();
}
function initForm(f,m){
  if(!f)return null;
  if(m.seed&&f.source===tid&&Duo.active(m.seed,tid)){
    Object.assign(f,Develop.topic(m.seed,track(),true));
    f.take??='Идея';
  }
  if(m.seed&&Pins.count(m.parent.pins)){
    f.locks=[{id:tid,pins:m.parent.pins},...(f.locks||[])];
  }
  return Object.assign(f,{history:[],cache:[]});
}
function formAction(k,value){
  if(!duet){
    if(!Develop.guides(d,scene()).length){say('В этой сцене нужна партия с нотами');return}
    return duetAction(null,null,{develop:true});
  }
  const m=duet;
  if((k==='open'&&m.developing)||(k==='pair'&&!m.developing))return;
  if(m.developing){
    m.form.expanded=$('#duetSetup').open;
    m.form.songOpen=!!$('#formSong')?.open;
  }else m.expanded=$('#duetSetup').open;
  if(k==='open'){
    if(m.before){m.pairInput=null;m.take=null}
    else{
      const input=Develop.fromPair(m.project,m.draft,m.o,m.pins);
      if(input){
        initForm(input.settings,m);
        if(m.pairInput?.raw!==m.cache[m.o.slot]||m.pairInput?.revision!==m.pinRevision){
          input.raw=m.cache[m.o.slot];input.revision=m.pinRevision;m.pairInput=input;
        }
      }else m.pairInput=null;
      m.take=m.pairInput;
    }
    m.form=m.take?.settings||m.baseForm;
    if(!m.form)return say('В этой сцене нужна звучащая партия с нотами');
    m.developing=true;m.only=false;modal.scrollTop=0;
  }
  if(k==='pair'){
    m.developing=false;m.take=null;m.form=m.baseForm;m.only=false;modal.scrollTop=0;
  }
  if(k==='base'){
    m.take=m.take?null:m.pairInput;
    m.form=m.take?.settings||m.baseForm;
  }
  const f=m.form;
  if(k==='sequence')return endDuet(true,'sequence');
  if(k==='middle')f.middle=+value;
  if(k==='slot'){f.slot=+value;if(f.slot)f.middle=f.slot}
  if(k==='next'||k==='prev')formDraft(f.slot,k==='prev'?-1:1);
  if(['hold','source','bar','theme','head','space'].includes(k)){
    const project=formProject(),lead=id=>project.tracks.find(t=>t.id===id);
    if(k==='hold'){if(f.hold.has(value))f.hold.delete(value);else f.hold.add(value)}
    if(k==='source'){
      f.source=value;
      const fresh=m.seed&&value===tid||m.take&&value===m.take.settings.bass&&m.o.keep!=='bass';
      Object.assign(f,Develop.topic(duetScene(),lead(value),fresh));
    }
    if(k==='bar')f.bar=+value;
    if(k==='theme'){
      f.theme=value;
      f.bar=value==='saved'?duetScene().motif.bar:
        Develop.memory(Develop.bars(project.scenes.find(a=>a.id===value),lead(f.source)));
    }
    if(k==='head')f.lockHead=!f.lockHead;
    if(k==='space')f.space=!f.space;
    f.cache=[];f.history=[];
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
