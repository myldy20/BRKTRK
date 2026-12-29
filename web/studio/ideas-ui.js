// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const Ideas=StudioIdeas;
let idea=null,ideaReturn=null,ideaSerial=Math.floor(Math.random()*65536);
const descriptions={
  acid:'Синкопы, октавы и акценты. Слайды связывают ноты в 303.',
  bass:'Бас отмечает опорные удары бочки и отвечает между ними.',
  riff:'Квинты на сильных ударах, короткие приглушённые ноты между ними.',
  lead:'Короткая тема с изменённым окончанием во второй половине.',
  reply:'Сначала ищем паузы. Под длинным аккордом возможен второй голос.',keys:'Аккордовые удары с близкими обращениями.',
  pad:'Длинные аккорды с плавной сменой голосов.',arp:'Перебор по ступеням аккорда.',
  chip:'Высокая ритмичная фраза в две части.',kit:'Бочка следует басу. Малый, хэты и сбивки дополняют рисунок.',
  chop:'Ритмическая перестановка доступных слайсов.',hits:'Рисунок для одиночного сэмпла на исходной высоте.'
};
function ideaMenu(id,title,items){
  return '<label><small>'+title+'</small><select aria-label="'+esc(title||'При смене варианта')+'" data-idea="'+id+'">'+items.map(([key,text])=>
    '<option value="'+esc(key)+'" '+(String(idea.o[id])===String(key)?'selected':'')+'>'+esc(text)+'</option>').join('')+'</select></label>';
}
function ideaPlot(){
  const m=idea,res=m.draft;
  const notes=m.before||!res?current().notes:res.clip.notes;
  const start=m.view*32,end=Math.min(start+32,riffEnd());
  const data=notes.filter(n=>n[0]>=start&&n[0]<end);
  const low=Math.min(...data.map(n=>n[1])),high=Math.max(...data.map(n=>n[1]));
  const bars=barMaxSafe();
  const pos=n=>5+(n[0]-start)*10;
  const height=n=>55-44*(n[1]-low)/Math.max(7,high-low);
  const dots=data.map((n,j)=>{
    const next=data[j+1],slide=track().engine==='acid'&&Riff.slide(n,next,riffSwing());
    const w=Math.max(4,Math.min(isKit()?7:Riff.gate(n)/6-1,323-pos(n)));
    const col=n[3]>=110?'#ffc16f':'#71edbc';
    const path=slide?'<path d="M'+(pos(n)+w*.65)+' '+height(n)+'L'+pos(next)+' '+height(next)+'" stroke="#ffbc68" stroke-width="2"/>':'';
    return '<rect rx="2" x="'+pos(n)+'" y="'+height(n)+'" width="'+w+'" height="6" fill="'+col+'" opacity="'+(.42+n[3]/219)+'"/>'+path;
  }).join('');
  const source=byId(m.o.source);
  let guide;
  if(source){
    const drums=source.engine==='kit'||m.o.role==='bass'&&Duo.drumSource(scene(),source);
    const rows=drums?Duo.drumPulses(d,scene(),source.id,Duo.kick):Duo.drumSource(scene(),source)?
      Duo.drumPulses(d,scene(),source.id):Duo.pulses(scene(),source.id);
    guide=rows[m.view];
  }
  const refs=guide?[...guide.keys()].map(i=>'<rect x="'+(5+10*i)+'" y="68" rx="1.5" width="6" height="4" fill="#7892ba"/>').join(''):'';
  const heading=!res||m.before?'Оригинал':'Вариант '+(m.index+1);
  $('#ideaPlot').innerHTML='<div class="row"><b>'+heading+'</b><small>Такт '+(m.view+1)+' / '+bars+'</small>'+
    '<small>Атак · '+Riff.attacks(data).size+'</small></div><svg viewBox="0 0 330 80" aria-hidden="true">'+
    range(16).map(i=>'<path d="M'+(5+i*20)+' 3v71" stroke="'+(i%4?'#222e3d':'#394c65')+'"/>').join('')+
    dots+refs+'<path id="ideaNeedle" stroke="white" stroke-width="2"/></svg>';
  ideaNeedle();
}
function ideaNeedle(){
  const pos=idea.step;
  $('#ideaNeedle')?.setAttribute('d',pos<0?'':'M'+(5+pos%32*10)+' 2v72');
}
function ideaClock(step){
  if(!idea)return;
  const m=idea;
  m.step=step<0?-1:step%riffEnd();
  if(m.step>=0&&m.view!==(m.step>>5)){m.view=m.step>>5;ideaPlot()}else ideaNeedle();
}
function ideaView(){
  const m=idea,t=track(),r=m.draft,o=m.o;
  const has=current().notes.length>0,items=d.tracks.filter(a=>a!==t&&!a.mute&&!scene().clips[a.id]?.silent&&Duo.active(scene(),a.id));
  const mark=(k,label,on,disabled=false)=>btn('idea:'+k,label,on?'on':'soft','','aria-pressed="'+on+'" '+(disabled?'disabled':''));
  const ctrl=(key,label)=>'<label class="ideaRange">'+label+'<input type="range" min="0" max="100" data-idea="'+key+'" value="'+o[key]+'"></label>';
  const noteNames=range(12).map(i=>[i,pitch(60+i).slice(0,-1)]);
  const guide=byId(o.source);
  const tonal=!['kit','chop','hits'].includes(o.role);
  const key=r&&tonal?(o.key!==-1&&o.mode?'Задано · ':!r.hasPitch&&o.key===-1?'По умолчанию · ':r.inferred?'Допущение · ':'')+
    pitch(60+r.root).slice(0,-1)+' '+r.mode:'';
  const context=[guide?'Опора · '+esc(guide.name):'',key].filter(Boolean).join(' / ');
  const pos=modal.scrollTop;
  const scope=barMaxSafe()>1?[['clip','Вся партия'],['bar','Такт '+(o.bar+1)],['tail','Концовка']]:[['clip','Весь такт'],['tail','Концовка']];
  if(barMaxSafe()===1&&o.scope==='bar')o.scope='clip';
  const locks=[['',Pins.count(m.pins)?'Менять остальное':'Менять всё'],['pulse','Оставить ритм'],['pitch','Оставить ноты']];
  const [from,to]=Ideas.bounds(scene(),t,o);
  if(to-from>16)locks.push(['call','Оставить первые 2 доли']);
  const canLock=!['kit','hits'].includes(o.role)&&(r||current().notes.some(n=>n[0]>=from&&n[0]<to));
  const sources=items.filter(a=>Ideas.canGuide(scene(),a,o.role));
  const options=ideaMenu('source','Опора',[['','Без явной опоры'],...sources.map(a=>[a.id,a.name])])+
    (tonal?ideaMenu('key','Тоника',[[-1,'Авто'],...noteNames])+
      ideaMenu('mode','Лад',[['','Авто'],...Ideas.modeNames.map(v=>[v,v])]):'');
  const canApply=r&&!m.before;
  const roleSelect=Ideas.roles(t,scene()).map(k=>[k,Ideas.names[k]]);
  const copyLabel=has?'В копию сцены':'';
  popup('Идеи · '+t.name,
    '<div class="ideaOptions">'+ideaMenu('role','Партия',roleSelect)+ideaMenu('scope','Фрагмент',scope)+'</div>'+
    '<div id="ideaPlot" '+(m.pinOpen?'hidden':'')+'></div>'+
    (r?'<div class="row ideaListen">'+btn('idea:listen',ico(m.on?'stop':'play'),'primary',m.on?'Стоп':'Слушать')+
      mark('before','Было',m.before,!has)+mark('after','Стало',!m.before)+mark('solo','Соло',m.solo)+'</div>':'')+
    '<div class="row ideaGenerate">'+(r?btn('idea:prev',ico('left'),'ico','Назад по вариантам',m.index<=0?'disabled':''):'')+
    btn('idea:generate',ico(r?'wave':'play',17)+(r?'Ещё вариант':'Сгенерировать'),'primary grow')+
    (r?btn('idea:next',ico('right'),'ico','Вперёд по вариантам',m.index===m.history.length-1?'disabled':''):'')+'</div>'+
    '<div class="ideaPins">'+pinToggle(m)+(canLock?ideaMenu('lock','',locks):'')+'</div>'+
    (m.pinOpen?pinGrid(m):'')+
    (r?'<div class="ideaCommit">'+(copyLabel?btn('idea:copy',copyLabel,'soft','Создать копию сцены',canApply?'':'disabled'):'')+
       btn('idea:apply','В эту сцену','grow','Изменить выбранную партию в этой сцене',canApply?'':'disabled')+'</div>':'')+
    '<small class="ideaHelp" role="status">'+(m.stale?'Нового рисунка не нашлось. Попробуй снять закрепления или выбрать фрагмент длиннее.':esc(descriptions[o.role]))+(o.scope==='tail'?' Меняем последнюю долю.':'')+
    (r&&m.before?'<br>Чтобы принять вариант, нажми «Стало».':'')+
    (t.mute?'<br>Дорожка выключена. Для проверки нажми «Соло».':'')+'</small>'+
    '<details id="ideaSettings" '+(m.expanded?'open':'')+'><summary>Настроить'+(context?' · '+context:'')+'</summary>'+
    '<div class="ideaOptions ideaContext">'+options+'</div>'+
    (!['bass','kit'].includes(o.role)?ideaMenu('feel','Ритм',[['source','По опоре · до 1/32'],['grid','По сетке · 1/16']]):'')+
    (['kit','bass'].includes(o.role)?ideaMenu('style','Грув',[['break','Брейк'],['drive','Драйв'],['half','Полтемпа']]):'')+
    ctrl('density','Плотность')+(!['pad','arp','chop','hits'].includes(o.role)?ctrl('movement',['bass','kit'].includes(o.role)?'Диалог':'Движение'):'')+'</details>'+
    pair(btn('idea:duo',canApply?'Дуэт с вариантом':'Бас и ударные','soft'),btn('idea:other','Ритм такта','soft')));
  modal.classList.add('ideaModal');modal.scrollTop=pos;
  ideaPlot();
}
function ideas(){
  if(recording||starting?.record){say('Сначала останови запись');return}
  const t=track();
  const o={...Ideas.defaults(d,scene(),t,bar),style:'break'};
  const resume=playing,previous=mode,at=playing?Math.max(0,step>>5):bar;
  stop();
  idea={o,previous,resume,at,view:bar,step:-1,index:-1,history:[],draft:null,pins:Pins.create(),solo:false,before:false,on:false};
  modal.scrollTop=0;ideaView();
}
function restoreIdeas(parent){
  ideaReturn=null;idea=parent;ideaView();
}
function ideaLoad(){
  const m=idea;
  const doc=m.before?{...d,scenes:[scene()]}:m.draft.doc;
  send({type:'load',doc:StudioAudio.prepare(doc)});
  send({type:'solo',ids:m.solo?[tid]:[]});
}
async function ideaListen(){
  const token=++ticket,m=idea;
  m.on=true;m.step=-1;ideaView();
  try{
    await audio();
    if(idea!==m||token!==ticket)return;
    ideaLoad();send({type:'click',value:false});send({type:'mode',value:m.o.scope==='clip'?'loop':'bar'});
    send({type:'play',id:sid,bar:m.draft.from>>5,ticket:token});
  }catch{
    if(idea!==m||token!==ticket)return;
    ideaStop();ideaView();$('#title').textContent='Не удалось запустить звук';
  }
}
function ideaStop(){
  ticket++;send({type:'stop'});idea.on=false;idea.step=-1;
}
function endIdea(apply,duplicate=false,leave=false){
  const m=idea;
  if(apply&&(!m.draft||m.before))return;
  ideaStop();idea=null;modal.classList.remove('ideaModal');modal.close();
  send({type:'mode',value:m.previous});send({type:'click',value:click});
  if(apply){
    change(()=>{
      const s=duplicate?Studio.addScene(d,scene()):scene();
      if(duplicate){
        const base=scene().name.slice(0,19)+' · Идея';
        let i=1;s.name=base;
        while(d.scenes.some(a=>a!==s&&a.name===s.name))s.name=base+' '+(++i);
      }
      s.clips[tid]=copy(m.draft.clip);sid=s.id;bar=m.draft.from>>5;
      resetEditor();startRiff();
    });
    say(duplicate?'Новая сцена · '+scene().name:'Партия обновлена · можно отменить');
  }else sync();
  if(m.resume&&!leave)play(sid,apply?bar:m.at);
}
function ideaPinned(){
  idea.draft=Ideas.withPins(idea.history[idea.index].draft,track(),idea.pins);
}
function newIdea(refresh=false){
  const m=idea;
  const locked=m.o.lock&&m.locked?m.locked:[];
  const [from,to]=Ideas.bounds(scene(),track(),m.o);
  const key=v=>Pins.figure(Pins.merge(v.part,m.pins,isKit(),from,to),from,to);
  const seen=new Set([Pins.figure(current().notes,from,to)]);
  if(!refresh)for(const {draft} of m.history){
    if(draft.from===from&&draft.to===to)seen.add(key(draft));
  }
  let draft;
  const initial=m.o.variant;
  m.stale=false;
  for(let attempt=0;attempt<5;attempt++){
    if(!refresh)m.o.variant=++ideaSerial;
    draft=Ideas.compose(d,scene(),track(),m.o,locked);
    if(refresh||!seen.has(key(draft)))break;
    if(attempt===4)m.stale=true;
  }
  if(m.stale&&m.draft){m.o.variant=initial;return}
  const row={draft,o:{...m.o},locked};
  m.history.length=m.index+1;
  if(refresh&&m.index>=0)m.history[m.index]=row;
  else{
    m.history.push(row);m.index++;
    if(m.history.length>24){m.history.shift();m.index--}
  }
  ideaPinned();m.before=false;m.view=draft.from>>5;
}
function ideaAction(id){
  if(!idea)return;
  const m=idea;
  m.expanded=$('#ideaSettings').open;
  if(id==='apply'||id==='copy')return endIdea(true,id==='copy');
  if(id==='other'||id==='duo'){
    endIdea(false,false,true);
    if(id==='duo')return duetAction(null,null,{resume:m.resume,at:m.at,idea:m});
    ideaReturn=m;return legacyIdeas();
  }
  if(id==='listen'){if(!m.on)return ideaListen();ideaStop()}
  if(id==='generate'){
    newIdea();if(!m.on)return ideaListen();
  }
  if(id==='prev'||id==='next'){
    const old=m.o.scope;
    m.index=clamp(m.index+(id==='next'?1:-1),0,m.history.length-1);
    const row=m.history[m.index];
    m.stale=false;m.o={...row.o};m.locked=row.locked;m.before=false;m.view=row.draft.from>>5;ideaPinned();
    if(old!==m.o.scope&&m.on)return ideaListen();
  }
  if(id==='before'||id==='after')m.before=id==='before';
  if(id==='solo')m.solo=!m.solo;
  if(m.on)ideaLoad();
  ideaView();
}
modal.addEventListener('change',e=>{
  const el=e.target,key=el.dataset.idea,m=idea;if(!m||!key)return;
  m.stale=false;const o=m.o;m.expanded=$('#ideaSettings').open;
  o[key]=['key','density','movement'].includes(key)?+el.value:el.value;
  if(key==='role'&&o.source&&!Ideas.canGuide(scene(),byId(o.source),o.role))o.source='';
  if(key==='lock')m.locked=m.draft?.part||current().notes;
  else{
    if(key==='scope'||key==='role'){o.lock='';m.locked=null}
    if(m.draft){
      newIdea(true);
      if(m.on&&key==='scope')return ideaListen();
      if(m.on)ideaLoad();
    }
  }
  ideaView();modal.querySelector('[data-idea="'+key+'"]')?.focus({preventScroll:true});
});
modal.addEventListener('cancel',e=>{if(idea){e.preventDefault();endIdea(false)}});
modal.addEventListener('close',()=>{if(!modal.open)ideaReturn=null;if(idea&&!modal.open)endIdea(false)});
window.addEventListener('pagehide',()=>{if(idea)endIdea(false,false,true)});
