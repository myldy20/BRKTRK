// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const Riff=StudioRiff;
let riff=null,lesson=null;
function hasRiff(){return track()&&track().engine!=='kit'&&track().engine!=='sample'}
function startRiff(){
  riff=null;
  if(!hasRiff())return;
  const t=track(),found=Riff.bank(scene(),t);
  const kind=t.engine==='steel'&&!Duo.bassIn(scene(),t)?'power':'note';
  const auto=found.length?found:Riff.keyboard(t,t.base,kind);
  riff={tid,sid,engine:t.engine,mode:true,auto,pad:0,kind,base:t.base,anchor:null,guide:null,
    keys:!t.riffPads,root:Math.floor((selected?.[1]??t.base)/12)*12,shape:'note',listen:false};
  resetWrite();
  if(lesson?.sid===sid&&lesson.tid===tid&&lesson.engine===t.engine&&d.scenes.some(s=>s.id===lesson.source)){
    riff.keys=false;
    riff.guide=lesson.source;
    riff.auto=lesson.pads;
  }
}
function bankNow(){return riff.guide?riff.auto:track().riffPads||riff.auto}
const letter=k=>String.fromCharCode(65+k);
const riffSwing=()=>track().swing>=0?track().swing:d.swing;
const riffEnd=()=>Riff.limit(scene(),track());
const riffGroup=()=>selected?Riff.group(current().notes,selected[0]):[];
// Swing and per-note offsets can reverse the order of two nearby attacks.
const riffFollowing=(x,byTime=false)=>{
  const end=riffEnd(),swing=riffSwing();
  let first;
  for(const n of current().notes){
    if(n[0]<=x||n[0]>=end)continue;
    if(!first||(byTime?Riff.at(n,swing)<Riff.at(first,swing):Riff.order(n,first)<0))first=n;
  }
  return first;
};
const riffTag=g=>g.length===1?pitch(g[0][1]):pitch(g[0][1])+' ×'+g.length;
const riffFeel=g=>g[0][3]<48?'тихо':Riff.gate(g[0])<=61?'глухо':Riff.gate(g[0])>=180?'долго':g[0][3]>=110?'акцент':'ровно';
const shapes=[['note','Нота'],['fifth','Квинта'],['power','Квинта + октава'],['oct','Октава'],['min','Минор'],['maj','Мажор']];
const keyMap='AWSEDFTGYHUJK';
const riffMode=()=>!riff.mode?'notes':riff.keys?'keys':'open';
function riffModes(){
  const active=riffMode();
  return '<div class="riffModes" role="group" aria-label="Ввод нот">'+
    [['keys','Клавиши'],['open','Пэды'],['notes','Сетка']].map(([id,name])=>
      btn('riff:'+id,name,active===id?'on':'bare','','aria-pressed="'+(active===id)+'"')).join('')+'</div>';
}
function hasWritePosition(){
  return page==='edit'&&riff?.mode&&riff.keys&&riff.tid===tid&&riff.sid===sid&&riff.engine===track()?.engine;
}
const writingKeys=()=>panel==='part'&&hasWritePosition();
function resetWrite(){
  if(!riff)return;
  riff.cursor=selected?.[0]??bar*32+part*8*zoom;
  riff.armed=false;
}
function writePosition(){
  if(page!=='edit'||!riff||riff.tid!==tid||riff.sid!==sid||riff.engine!==track()?.engine)return;
  const {cursor,armed,mode,keys,root,shape,pad}=riff;
  return {cursor,armed,selected,part,zoom,octave,mode,keys,root,shape,pad};
}
function restoreWrite(pos){
  if(!pos||page!=='edit'||!hasRiff())return;
  // Returning to a different scene rebuilds the instrument editor. Keep
  // its input mode and octave even when this track has a custom pad bank.
  if(riff?.tid!==tid||riff?.sid!==sid||riff?.engine!==track().engine){
    startRiff();
    const {mode,keys,root,shape,pad}=pos;
    Object.assign(riff,{mode,keys,root,shape,pad});octave=pos.octave;
  }else if(!pos.mode||!pos.keys||!hasWritePosition())return;
  ({selected,part,zoom}=pos);
  riff.cursor=pos.cursor;riff.armed=pos.armed;riff.range=false;
}
function seekWrite(x){
  riff.cursor=Math.min(x,riffEnd());riff.armed=false;
  // Keep the attack selected while the next empty step moves to a new bar.
  // Only explicit navigation or a rest drops the previous extension target.
  const visible=Math.min(x,riffEnd()-1),prev=bar;
  bar=Math.floor(visible/32);part=Math.floor(visible%32/(8*zoom));
  if(prev!==bar&&playing&&mode==='bar')play(sid,bar);
}
function canRetune(){
  return riff.armed&&selected?.[0]===riff.cursor;
}
function stretchStep(){
  const g=riffGroup(),x=g[0]?.[0];
  if(g.length&&x%zoom===0)return Riff.extend(g,zoom,riffEnd(),riffFollowing(x),riffSwing(),riffFollowing(x,true));
}
function keyHit(p){
  if(riff.listen)return Riff.stepHit(0,p,riff.shape,2,2,null,0);
  const x=riff.cursor;
  if(canRetune()){
    const notes=Riff.group(current().notes,x).map(n=>n.slice());
    if(!notes.length||p+notes.at(-1)[1]-notes[0][1]>127)return [];
    Riff.shift(notes,p-notes[0][1]);return notes;
  }
  return Riff.stepHit(x,p,riff.shape,zoom,riffEnd(),riffFollowing(x,true),riffSwing());
}
function playKey(p){
  if(riff.range)return;
  const x=riff.cursor;
  if(!riff.listen){
    if(x>=riffEnd())return say('Конец партии. Выбери шаг для ввода.');
    if(!canRetune()&&Riff.group(current().notes,x).length)return say('Шаг занят. Коснись его для правки или пропусти.');
  }
  const hit=keyHit(p);
  if(!hit.length)return say('Выбери октаву ниже');
  if(riff.listen){
    if(playing||starting)return say('Останови воспроизведение для подбора');
    return auditionRiff(hit);
  }
  change(()=>{
    Riff.place(Studio.clip(scene(),tid),x,hit);
    selected=[x,p];seekWrite(x+zoom);
  });
  auditionRiff(hit);
}
function keyPanel(all){
  const {cursor,root,shape,listen}=riff,occupied=all.has(cursor),edit=occupied&&canRetune()&&!listen;
  const done=cursor>=riffEnd(),step='Шаг '+stepNumber(cursor);
  const status=listen?'Подбор без записи':done?'Конец партии · выбери шаг':
    edit?step+' · измени высоту':occupied?step+' занят · нажми для правки':step+' · '+gridUnit();
  const shapeMenu=edit?'<small>'+(all.get(cursor).length>1?'Весь аккорд':'Одна нота')+'</small>':
    track().engine==='acid'?'<small>Одна нота</small>':
    '<select aria-label="Нота или аккорд" data-menu="riffShape">'+
      shapes.map(([id,label])=>'<option value="'+id+'" '+(id===shape?'selected':'')+'>'+label+'</option>').join('')+'</select>';
  const group=edit?riffGroup():null,span=edit?group.at(-1)[1]-group[0][1]:Riff.width(shape);
  let white=0;
  const keys=range(13).map(i=>{
    const p=root+i,sharp=[1,3,6,8,10].includes(i);
    const left=sharp?'style="left:'+white*12.5+'%"':'';
    if(!sharp)white++;
    return btn('riff:key:'+p,'<span>'+pitch(p)+'</span><kbd>'+keyMap[i]+'</kbd>',sharp?'black':'white',
      pitch(p)+' · '+keyMap[i],left+(p+span>127||done&&!listen?' disabled':''));
  }).join('');
  return '<div class="row writeSetup">'+
    btn('riff:oct:-1',ico('minus',17),'soft','На октаву ниже · Z',root?'':'disabled')+
    '<b>'+pitch(root)+'</b>'+btn('riff:oct:1',ico('plus',17),'soft','На октаву выше · X',root<120?'':'disabled')+
    shapeMenu+btn('riff:listen','Подбор',listen?'on':'soft','Подбор без записи','aria-pressed="'+listen+'"')+'</div>'+
    '<div class="writeKeys" role="group" aria-label="Клавиатура">'+keys+'</div>'+
    '<div class="row writeSteps"><small role="status">'+status+'</small>'+
    btn('riff:skip',occupied?'Пропустить':'Пауза →','soft','Пропустить шаг · →',done||listen?'disabled':'')+
    btn('riff:tie','Тянуть','soft','Продлить на шаг · =',!listen&&stretchStep()?'':'disabled')+'</div>';
}
document.addEventListener('change',e=>{
  if(e.target.dataset.menu==='riffShape'&&writingKeys()){
    riff.shape=e.target.value;draw();
  }
});
function writeShortcut(e){
  if(!writingKeys()||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||recording||riff.range||stretching)return;
  const i=e.code.startsWith('Key')?keyMap.indexOf(e.code.slice(3)):-1;
  const cmd=i>=0?['key',riff.root+i]:{
    KeyZ:['oct',-1],KeyX:['oct',1],ArrowRight:['skip'],Equal:['tie']
  }[e.code];
  if(cmd){e.preventDefault();riffAction(...cmd)}
}
function riffLetter(g,bank){
  const key=Riff.exact(g);
  return bank.findIndex(p=>Riff.exact(p)===key);
}
async function auditionRiff(notes){
  if(playing||starting||!notes?.length)return;
  const id=tid,owner=scene();
  try{
    await audio();
    if(playing||starting||scene()!==owner||id!==tid)return;
    send({type:'strum',scene:sid,id,notes});
  }catch{say('Не удалось прослушать удар')}
}
function riffBar(k){
  modal.close();bar=clamp(k,0,barMaxSafe()-1);resetEditor();
  const guide=d.scenes.find(s=>s.id===riff.guide);
  if(guide&&Studio.copyBar(guide,tid,bar).some(n=>n[0]%2))zoom=1;
  riff.anchor=null;riff.range=false;selected=null;part=0;resetWrite();draw();
  if(playing&&mode==='bar')play(sid,bar);
}
// Only offer a shortcut for a whole empty bar. In practice mode the
// source must be a completed bar already played by the user.
function repeatSource(sample){
  if(!bar||riffEnd()<(bar+1)*32||Studio.copyBar(scene(),tid,bar).length)return -1;
  const target=sample&&JSON.stringify(Studio.copyBar(sample,tid,bar));
  for(let i=bar-1;i>=0;i--){
    const notes=Studio.copyBar(scene(),tid,i);
    if(notes.length&&(!sample||JSON.stringify(notes)===target))return i;
  }
  return -1;
}
function riffKeys(){
  const bank=bankNow();riff.pad=clamp(riff.pad,0,bank.length-1);
  const first=riff.pad>=12?12:0;
  return '<div class="riffBank">'+bank.slice(first,first+12).map((g,i)=>{
    const k=first+i;
    return btn('riff:pad:'+k,'<b>'+letter(k)+'</b><span>'+riffTag(g)+'</span>'+
      '<small>'+riffFeel(g)+'</small>','riffKey '+(k===riff.pad?'armed':''),
      'Пэд '+letter(k)+' · '+g.map(n=>pitch(n[1])).join(' ')+' · '+riffFeel(g),
      'style="--pad:'+palette[k%8]+'" aria-pressed="'+(k===riff.pad)+'"');
  }).join('')+'</div>';
}
function riffPanel(){
  const t=track(),state=riff,bank=bankNow(),g=riffGroup(),a=g[0];
  const z=zoom,offset=bar*32+(z===1&&part>=2?16:0);
  state.cursor=Math.min(state.cursor,riffEnd());
  if(state.keys&&state.cursor!==riffEnd()){
    if(state.cursor<offset||state.cursor>=offset+16*z)state.cursor=offset;
    state.cursor-=state.cursor%z;
  }
  const all=Riff.attacks(current().notes);
  const sample=!state.keys&&d.scenes.find(s=>s.id===state.guide);
  const target=Riff.attacks(sample?Studio.read(sample,tid).notes:[]);
  let matched=0,needed=0;
  for(const [x,hit] of target)if(x<riffEnd()){
    needed++;
    if(all.has(x)&&Riff.exact(hit)===Riff.exact(all.get(x)))matched++;
  }
  const extra=sample?[...all.keys()].filter(x=>x<riffEnd()&&!target.has(x)).length:0;
  const cells=range(16).map(i=>{
    const x=i*z+offset,hit=all.get(x),ref=target.get(x);
    const k=hit&&!state.keys?riffLetter(hit,bank):-1,want=ref?riffLetter(ref,bank):-1;
    const ok=hit&&ref&&Riff.exact(hit)===Riff.exact(ref);
    const isLink=t.engine==='acid'&&hit&&Riff.slide(hit[0],riffFollowing(x),riffSwing());
    const marker=hit?(isLink?'↗':hit[0][3]>=110?'›':''):'';
    const hidden=z===2&&(all.has(x+1)||target.has(x+1));
    const held=state.keys&&!hit&&x<riffEnd()&&current().notes.some(n=>n[0]<x&&n[0]*60+Riff.gate(n)>x*60);
    const val=hit?(k>=0?letter(k):pitch(hit[0][1])):ref?(want<0?'?':letter(want)):held?'—':'';
    const cursor=state.keys&&!state.range&&state.cursor===x&&x<riffEnd();
    const fill=hit?clamp(Riff.gate(hit[0])/240*100,12,100):0;
    const title='Шаг '+(x%32/z+1)+(hit?' · '+riffTag(hit):ref?' · образец '+val:'');
    return btn('riff:step:'+x,'<small>'+(x%32/z+1)+'</small><strong>'+val+'</strong><em>'+marker+'</em><i></i>',
      'riffCell'+(hit?' filled':ref?' ghost':'')+(sample&&hit&&!ok?' wrong':'')+
      (hidden?' dot':'')+(x===(state.range?state.anchor:a?.[0])?' chosen':'')+(cursor?' cursor':''),
      title+(held?' · тянется':'')+(cursor?' · ввод':''),
      'data-step="'+x+'" style="--fill:'+fill+'%;--pad:'+(k>=0?palette[k%8]:want>=0?palette[want%8]:color(t))+'" '+(x>=riffEnd()?'disabled':''));
  }).join('');
  const disable=a?'':'disabled';
  const isAcid=t.engine==='acid',next=a&&riffFollowing(a[0]);
  const linked=next&&Riff.slide(a,next,riffSwing());
  const active=a&&a[3]>=110;
  const sampleText=sample?(matched===needed&&!extra?'Готово · все удары совпали':matched+' / '+needed+' · повтори буквы'+(extra?' · лишних '+extra:'')):'';
  const repeat=repeatSource(sample);
  const pending=[...target].filter(([x])=>x>=offset&&x<offset+16*z&&!all.has(x));
  const same=pending.filter(([,hit])=>riffLetter(hit,bank)===state.pad);
  const suggested=pending.length?riffLetter(pending[0][1],bank):-1;
  const hint=state.keys?(state.listen?'Играй, чтобы подобрать ноты':state.cursor>=riffEnd()?'Выбери шаг в такте':'Нажми клавишу, чтобы записать ноту'):same.length?letter(state.pad)+' → шаги '+same.map(([x])=>x%32/z+1).join(', '):
    suggested>=0?'Выбери пэд '+letter(suggested):'Выбери пэд и нажми на шаг';
  return '<div id="riffEditor">'+
    '<div class="row rTop">'+(barMaxSafe()===1?btn('bars','Такт 1'+ico('down',14),'bare','Такты и длина сцены'):
    ib('riff:prev','left','Предыдущий такт')+
    btn('bars',(bar+1)+'/'+barMaxSafe(),'bare','Выбрать такт · '+(bar+1)+' из '+barMaxSafe())+ib('riff:next','right','Следующий такт'))+phraseButton()+
    btn('ideas','Идеи','primary grow')+btn('duo','Бас и ударные','on')+'</div>'+
    (z===1?pair(...[0,1].map(i=>btn('riff:half:'+i,i?'Доли 3–4':'Доли 1–2',offset%32===16*i?'on':'soft','',''+(bar*32+i*16>=riffEnd()?'disabled':'')))):'')+
    '<div class="riffGrid">'+cells+'</div>'+
    (state.range?'<div class="row rActions"><small>'+(state.anchor===null?'Нажми первый шаг':'Нажми последний шаг')+'</small>'+btn('riff:range','Отмена','soft')+'</div>':
    !a?'<div class="row rActions">'+(repeat<0?'<small>'+hint+'</small>':
      btn('riff:repeat:'+repeat,ico('copy',15)+' Повторить такт '+(repeat+1),'on grow'))+'</div>':
    '<div class="row rActions">'+btn('riff:edit',(a[0]<offset?'← ':'')+riffTag(g)+ico('pen',14),'grow soft','Изменить удар · '+riffTag(g),disable)+
    btn('riff:accent','Акцент',active?'on':'soft','Акцент',disable)+
    (isAcid?btn('riff:slide','Слайд',linked?'on':'soft','Слайд к следующей ноте',next?'':'disabled'):
    btn('riff:short','Глуш.',Riff.gate(a)<(state.keys?30*z:60)?'on':'soft','Глушение',disable))+
    ib('riff:del','bin','Удалить удар','danger')+'</div>')+
    (state.keys?(state.range?'':keyPanel(all)):
    '<div class="row rTools">'+btn('riff:bank','Набор пэдов '+ico('down',14),'bare')+
    (bank.length>12?btn('riff:page',state.pad>=12?'A–L':'M–X','soft'):'')+
    (sample?btn('riff:finish',sampleText,'lesson grow','Закончить тренировку'):
    '<small>Пэд → пустой шаг</small>')+'</div>'+riffKeys())+
    '<div class="row rBottom">'+btn('grid','1/'+(32/z),'soft','Сетка '+gridUnit()+' · переключить')+
    btn('barloop',ico('loop',15)+' Такт',mode==='bar'?'on':'soft','Повторять этот такт','aria-pressed="'+(mode==='bar')+'"')+
    btn('riff:range','Выделить',state.range?'on':'soft')+btn('clip','Цикл','soft','Цикл партии и свинг дорожки')+'</div></div>';
}
function riffPaint(){
  const pos=playing?Math.floor(step%length()/zoom)*zoom:-1;
  for(const el of $$('#riffEditor [data-step]'))el.classList.toggle('now',+el.dataset.step===pos);
}
function riffBankMenu(){
  const t=track(),g=riffGroup(),sample=scene();
  const sources=d.scenes.filter(s=>Duo.active(s,t.id));
  const source=option('riffFrom',sources.includes(sample)?sid:sources[0]?.id,'Из сцены',sources.map(s=>[s.id,s.name]));
  popup('Пэды · '+t.name,
    (g.length?btn('riff:capture','На пэд · '+g.map(n=>pitch(n[1])).join(' '),'primary'):'')+
    (sources.length?source+btn('riff:take','Снять удары с партии'):'')+
    (Duo.active(sample,t.id)?btn('riff:practice','Набить заново в копии сцены','on'):'')+
    '<small>Пэд сохраняет все ноты удара, их силу, длину и сдвиги. До 24 пэдов на дорожку.</small>'+
    '<h3>Новый набор</h3>'+option('riffKind',riff.kind,'Тип',t.engine==='acid'?shapes.slice(0,1):shapes)+
    option('riffBase',Math.min(103,riff.base),'От ноты',range(92).map(i=>[i+12,pitch(i+12)]))+
    btn('riff:make','Заменить пэды')+'<small>Ноты в партиях останутся на месте.</small>');
}
function riffPractice(){
  const t=track(),s=scene(),bank=Riff.bank(s,t,25),used=Studio.read(s,tid).notes.filter(n=>n[0]<Riff.limit(s,t));
  if(!bank.length||bank.length>24||[...Riff.attacks(used).values()].some(g=>g.length>16)){
    modal.close();say('Для повтора нужно от 1 до 24 разных ударов, до 16 нот в каждом');return;
  }
  if(recording){modal.close();say('Сначала заверши запись');return}
  stop();modal.close();
  change(()=>{
    const next=Studio.addScene(d,s);next.name=s.name.slice(0,21)+' · Повтор';
    t.riffPads??=bank;
    lesson={sid:next.id,tid,engine:t.engine,source:s.id,pads:bank};
    const c=next.clips[tid];c.notes=c.notes.filter(n=>n[0]>=Riff.limit(s,t));delete c.silent;
    sid=next.id;bar=0;panel='part';resetEditor();startRiff();riff.guide=s.id;
    zoom=used.some(n=>n[0]<32&&n[0]%2)?1:2;
  });
}
function riffEdit(){
  const g=riffGroup(),n=g[0];if(!n)return;
  const control=(key,label,v,min,max)=>'<label class="slider"><span>'+label+'</span><input type="range" aria-label="'+label+'" data-rparam="'+key+'" min="'+min+'" max="'+max+'" value="'+v+'"><output>'+v+'</output></label>';
  popup('Такт '+(Math.floor(n[0]/32)+1)+' · шаг '+stepNumber(n[0])+' · '+gridUnit()+' · '+g.map(a=>pitch(a[1])).join(' '),
    control('pitch','Полутоны',0,Math.max(-24,-g[0][1]),Math.min(24,127-g.at(-1)[1]))+
    control('time','Сдвиг',0,Math.max(...g.map(n=>-30-(n[6]||0))),Math.min(...g.map(n=>59-(n[6]||0))))+
    control('gate','Длина, тики',Riff.gate(n),1,Math.max(960,Riff.gate(n)))+
    control('vel','Сила',n[3],1,127)+
    '<small>120 тиков в одной шестнадцатой. Задержки между струнами сохраняются.</small>'+
    btn('riff:done','Применить','primary')+pair(btn('riff:capture','На пэд'),riff.keys?btn('riff:notes','В сетку'):btn('riff:replace','Заменить на '+letter(riff.pad)))+
    pair(btn('riff:shift:-1','← На шаг'),btn('riff:shift:1','На шаг →'))+(riff.keys?'':btn('riff:notes','Открыть в сетке')));
}
modal.addEventListener('input',e=>{
  if(e.target.dataset.rparam)e.target.nextElementSibling.value=e.target.value;
});
function riffSpan(x){
  if(riff.anchor===null){riff.anchor=x;draw();return}
  const a=Math.min(riff.anchor,x),end=Math.min(riffEnd(),Math.max(riff.anchor,x)+zoom);
  riff.anchor=null;riff.range=false;draw();
  const width=end-a;riff.span=[a,end];
  popup('Шаги '+(a%32/zoom+1)+'–'+Math.ceil((end-bar*32)/zoom),
    btn('riff:dup','Копия сразу после','primary','',end+width>riffEnd()?'disabled':'')+
    pair(btn('riff:move:-1','← На шаг'),btn('riff:move:1','На шаг →'))+
    pair(btn('riff:transpose:-1','− полутон'),btn('riff:transpose:1','+ полутон'))+
    pair(btn('riff:transpose:-12','− октава'),btn('riff:transpose:12','+ октава'))+
    btn('riff:clear','Удалить выделение','danger'));
}
function riffAction(id,arg){
  if(!riff)return;
  const i=+arg,t=track(),g=riffGroup(),a=g[0],bank=bankNow();
  const use=notes=>{t.riffPads=copy(notes);riff.pad=0;riff.keys=false;if(riff.guide){riff.guide=null;lesson=null}};
  switch(id){
    case 'prev':case 'next':riffBar((bar+barMaxSafe()+(id==='prev'?-1:1))%barMaxSafe());return;
    case 'half':part=i*2;riff.anchor=null;selected=null;resetWrite();draw();return;
    case 'notes':case 'open':case 'keys':{
      if(!modal.open&&id===riffMode())return;
      modal.close();riff.mode=id!=='notes';riff.keys=id==='keys';riff.range=false;riff.anchor=null;riff.listen=false;
      if(a){octave=clamp(Math.floor(a[1]/12)*12,0,115);seekWrite(a[0]);gridTop=null}
      if(a&&riff.keys)riff.root=Math.floor(a[1]/12)*12;
      resetWrite();
      draw();return
    }
    case 'oct':riff.root=clamp(riff.root+12*i,0,120);draw();return;
    case 'listen':riff.listen=!riff.listen;riff.armed=false;draw();return;
    case 'key':return playKey(i);
    case 'skip':
      if(riff.listen||riff.cursor>=riffEnd())return;
      selected=null;seekWrite(riff.cursor+zoom);draw();return;
    case 'tie':{
      if(riff.listen)return;
      const longer=stretchStep();if(!longer)return;
      change(()=>{
        Riff.place(Studio.clip(scene(),tid),a[0],longer.notes);
        seekWrite(longer.stop);
      });
      auditionRiff(longer.notes);return;
    }
    case 'page':riff.pad=riff.pad>=12?0:12;draw();return;
    case 'repeat':
      if(i!==repeatSource(d.scenes.find(s=>s.id===riff.guide))||i<0)return;
      change(()=>{Studio.putBar(scene(),tid,bar,Studio.copyBar(scene(),tid,i));resetEditor()});return;
    case 'pad':riff.pad=i;draw();auditionRiff(bank[i]);return;
    case 'step':{
      if(riff.range)return riffSpan(i);
      const hit=Riff.group(current().notes,i);
      if(riff.keys){
        if(hit.length&&i===riff.cursor&&canRetune())return riffEdit();
        seekWrite(i);riff.armed=!!hit.length&&!riff.listen;
        selected=hit.length?[i,hit[0][1]]:null;
        if(hit.length)riff.root=Math.floor(hit[0][1]/12)*12;
        draw();auditionRiff(hit);return;
      }
      if(hit.length){
        if(a?.[0]===i)return riffEdit();
        selected=[i,hit[0][1]];draw();auditionRiff(hit);return;
      }
      const pad=bank[riff.pad];change(()=>{
        Riff.place(Studio.clip(scene(),tid),i,pad);
        selected=[i,pad[0][1]];
      });auditionRiff(pad);return
    }
    case 'range':riff.anchor=null;riff.armed=false;riff.range=!riff.range;draw();return;
    case 'bank':return riffBankMenu();
    case 'practice':return riffPractice();
    case 'finish':riff.guide=null;lesson=null;draw();return;
    case 'edit':return riffEdit();
    case 'capture':
      if(!g.length||g.length>16){modal.close();say('Выбери удар до 16 нот');return}
      popup('Сохранить удар',btn('riff:store:'+bank.length,'Новый пэд','primary','',bank.length===24?'disabled':'')+
        '<small>Или замени один из пэдов</small><div class="bars">'+bank.map((h,k)=>btn('riff:store:'+k,letter(k)+' '+riffTag(h),'soft')).join('')+'</div>');return;
    case 'del':if(!a)return;break;
  }
  const source=id==='take'?d.scenes.find(s=>s.id===$('[data-menu=riffFrom]').value):null;
  modal.close();
  change(()=>{
    const c=Studio.clip(scene(),tid);
    if(id==='make'){
      riff.kind=$('[data-menu=riffKind]').value;riff.base=+$('[data-menu=riffBase]').value;
      use(Riff.keyboard(t, riff.base, riff.kind));
    }else if(id==='take'){
      const next=Riff.bank(source,t);if(!next.length)throw Error('В этой партии нет подходящих ударов');
      use(next);
    }else if(id==='store'){
      use(bank);t.riffPads[i]=Riff.stamp(g);riff.pad=i;riff.mode=true;seekWrite(a[0]);
    }else if(id==='done'){
      const value=k=>+$('[data-rparam="'+k+'"]').value;
      const delta=value('vel')-a[3],ticks=value('gate')-Riff.gate(a);
      Riff.shift(g,value('pitch'));
      for(const n of g){
        n[3]=clamp(n[3]+delta,1,127);
        if(ticks||value('time'))Riff.duration(n,Riff.gate(n)+ticks);
        if(value('time'))n[6]+=value('time');
      }
      selected=[a[0],a[1]];
    }else if(id==='accent'){
      const delta=(a[3]>=110?87:123)-a[3];for(const n of g)n[3]=clamp(n[3]+delta,1,127);
    }else if(id==='short'){
      const size=riff.keys?zoom:2;
      const ticks=Riff.gate(a)<30*size?(riff.keys?52.5*size:127):19.5*size;
      for(const n of g)Riff.duration(n,ticks);
    }else if(id==='slide'){
      const b=riffFollowing(a[0]);Riff.link(a,b,riffSwing(),!Riff.slide(a,b,riffSwing()));
    }else if(id==='del'||id==='replace'){
      const hit=id==='del'?[]:bank[riff.pad];
      Riff.place(c,a[0],hit);selected=hit.length?[a[0],hit[0][1]]:null;
      if(riff.keys)seekWrite(a[0]);
    }else{
      const [x,end]=id==='shift'?[a[0],a[0]+1]:riff.span;
      const span=n=>n[0]>=x&&n[0]<end;
      if(id==='clear')c.notes=c.notes.filter(n=>!span(n));
      else if(id==='transpose')Riff.shift(c.notes.filter(span),i);
      else Riff.move(c,x,end,id==='dup'?end-x:i*zoom,id==='dup',riffEnd());
      selected=null;
      if(riff.keys)seekWrite(id==='shift'?x+i*zoom:x);
    }
  });
  if(['done','accent','short','replace'].includes(id))auditionRiff(riffGroup());
}
// Drag across cells to set a duration. Commit once on release. Cancellation,
// navigation and short taps leave the original gesture untouched.
let stretching=null;
function endStretch(){
  stretching=null;
  for(const el of $$('.riffCell.stretch'))el.classList.remove('stretch');
}
document.addEventListener('pointerdown',e=>{
  const cell=e.target.closest('.riffCell.filled');
  if(!cell||riff.range||!e.isPrimary||e.button)return;
  const x=+cell.dataset.step;
  stretching={cell,x,to:x,id:e.pointerId,sid,tid};
  cell.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove',e=>{
  const g=stretching;if(!g||g.id!==e.pointerId)return;
  const cell=document.elementFromPoint(e.clientX,e.clientY)?.closest('.riffCell');
  if(!cell||cell.disabled)return;
  g.to=Math.max(g.x,+cell.dataset.step);
  for(const el of $$('.riffCell'))el.classList.toggle('stretch',g.to>g.x&&+el.dataset.step>=g.x&&+el.dataset.step<=g.to);
});
document.addEventListener('pointercancel',endStretch);
document.addEventListener('pointerup',e=>{
  const g=stretching;if(!g||g.id!==e.pointerId)return;
  endStretch();
  if(g.to<=g.x||!g.cell.isConnected||sid!==g.sid||tid!==g.tid)return;
  g.cell.addEventListener('click',event=>event.stopImmediatePropagation(),{capture:true,once:true});
  change(()=>{
    const notes=Riff.group(current().notes,g.x);
    for(const n of notes)Riff.duration(n,(Math.min(g.to+zoom,riffEnd())-g.x)*60-8);
    selected=[g.x,notes[0][1]];
    if(riff.keys)seekWrite(g.to+zoom);
  });
});
