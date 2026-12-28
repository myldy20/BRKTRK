// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const Riff=StudioRiff;
let riff=null,lesson=null;
function hasRiff(){return track()&&track().engine!=='kit'&&track().engine!=='sample'}
function startRiff(){
  riff=null;
  if(!hasRiff())return;
  const t=track(),found=Riff.bank(scene(),t);
  const kind=t.engine==='steel'&&!Duo.nominalBass(t)?'power':'note';
  const auto=found.length?found:Riff.keyboard(t,t.base,kind);
  riff={tid,sid,engine:t.engine,mode:true,auto,pad:0,kind,base:t.base,anchor:null,guide:null};
  if(lesson?.sid===sid&&lesson.tid===tid&&lesson.engine===t.engine&&d.scenes.some(s=>s.id===lesson.source)){
    riff.guide=lesson.source;
    riff.auto=lesson.pads;
  }
}
function bankNow(){return riff.guide?riff.auto:track().riffPads||riff.auto}
const letter=k=>String.fromCharCode(65+k);
const riffSwing=()=>track().swing>=0?track().swing:d.swing;
const riffEnd=()=>Riff.limit(scene(),track());
const riffGroup=()=>selected?Riff.group(current().notes,selected[0]):[];
const riffFollowing=x=>current().notes.find(n=>n[0]>x&&n[0]<riffEnd());
const riffTag=g=>g.length===1?pitch(g[0][1]):pitch(g[0][1])+' ×'+g.length;
const riffFeel=g=>g[0][3]<48?'тихо':Riff.gate(g[0])<=61?'глухо':Riff.gate(g[0])>=180?'долго':g[0][3]>=110?'акцент':'ровно';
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
  riff.anchor=null;riff.range=false;selected=null;draw();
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
  const all=Riff.attacks(current().notes);
  const sample=d.scenes.find(s=>s.id===state.guide);
  const target=Riff.attacks(sample?Studio.read(sample,tid).notes:[]);
  let matched=0,needed=0;
  for(const [x,hit] of target)if(x<riffEnd()){
    needed++;
    if(all.has(x)&&Riff.exact(hit)===Riff.exact(all.get(x)))matched++;
  }
  const extra=sample?[...all.keys()].filter(x=>x<riffEnd()&&!target.has(x)).length:0;
  const cells=range(16).map(i=>{
    const x=i*z+offset,hit=all.get(x),ref=target.get(x);
    const k=hit?riffLetter(hit,bank):-1,want=ref?riffLetter(ref,bank):-1;
    const ok=hit&&ref&&Riff.exact(hit)===Riff.exact(ref);
    const isLink=t.engine==='acid'&&hit&&Riff.slide(hit[0],riffFollowing(x),riffSwing());
    const marker=hit?(isLink?'↗':hit[0][3]>=110?'›':''):'';
    const hidden=z===2&&(all.has(x+1)||target.has(x+1));
    const val=hit?(k>=0?letter(k):pitch(hit[0][1])):ref?(want<0?'?':letter(want)):'';
    const fill=hit?clamp(Riff.gate(hit[0])/240*100,12,100):0;
    const title='Шаг '+(x%32/z+1)+(hit?' · '+riffTag(hit):ref?' · образец '+val:'');
    return btn('riff:step:'+x,'<small>'+(x%32/z+1)+'</small><strong>'+val+'</strong><em>'+marker+'</em><i></i>',
      'riffCell'+(hit?' filled':ref?' ghost':'')+(sample&&hit&&!ok?' wrong':'')+
      (hidden?' dot':'')+(x===(state.range?state.anchor:a?.[0])?' chosen':''),
      title,'data-step="'+x+'" style="--fill:'+fill+'%;--pad:'+(k>=0?palette[k%8]:want>=0?palette[want%8]:color(t))+'" '+(x>=riffEnd()?'disabled':''));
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
  const hint=same.length?letter(state.pad)+' → шаги '+same.map(([x])=>x%32/z+1).join(', '):
    suggested>=0?'Выбери пэд '+letter(suggested):'Выбери пэд и нажми на шаг';
  return '<div id="riffEditor">'+
    '<div class="row rTop">'+ib('riff:prev','left','Предыдущий такт')+
    btn('bars',(bar+1)+' / '+barMaxSafe(),'bare','Выбрать такт')+ib('riff:next','right','Следующий такт')+
    btn('riff:notes','Ноты','soft')+btn('ideas','Идеи','primary grow')+btn('duo','Бас и ударные','on')+'</div>'+
    (z===1?pair(...[0,1].map(i=>btn('riff:half:'+i,i?'Доли 3–4':'Доли 1–2',offset%32===16*i?'on':'soft'))):'')+
    '<div class="riffGrid">'+cells+'</div>'+
    (state.range?'<div class="row rActions"><small>'+(state.anchor===null?'Нажми первый шаг':'Нажми последний шаг')+'</small>'+btn('riff:range','Отмена','soft')+'</div>':
    !a?'<div class="row rActions">'+(repeat<0?'<small>'+hint+'</small>':
      btn('riff:repeat:'+repeat,ico('copy',15)+' Повторить такт '+(repeat+1),'on grow'))+'</div>':
    '<div class="row rActions">'+btn('riff:edit',a?riffTag(g)+' · '+Math.round(Riff.gate(a)/12)/10:'Шаг не выбран','grow soft','Изменить удар',disable)+
    btn('riff:accent','Акцент',active?'on':'soft','Акцент',disable)+
    (isAcid?btn('riff:slide','Слайд',linked?'on':'soft','Слайд к следующей ноте',next?'':'disabled'):
    btn('riff:short','Глуш.',a&&Riff.gate(a)<60?'on':'soft','Глушение',disable))+
    ib('riff:del','bin','Удалить удар','danger')+'</div>')+
    '<div class="row rTools">'+btn('riff:bank','Пэды '+ico('down',14),'bare')+
    (bank.length>12?btn('riff:page',state.pad>=12?'A–L':'M–X','soft'):'')+
    (sample?btn('riff:finish',sampleText,'lesson grow','Закончить тренировку'):
    '<small>Пэд → пустой шаг</small>')+'</div>'+riffKeys()+
    '<div class="row rBottom">'+btn('grid','1/'+(32/z),'soft')+btn('barloop',ico('loop',15)+' Такт',mode==='bar'?'on':'soft')+
    btn('riff:range','Выделить',state.range?'on':'soft')+btn('clip','Цикл','soft')+'</div></div>';
}
function riffPaint(){
  const pos=playing?Math.floor(step%length()/zoom)*zoom:-1;
  for(const el of $$('#riffEditor [data-step]'))el.classList.toggle('now',+el.dataset.step===pos);
}
function riffBankMenu(){
  const t=track(),g=riffGroup(),sample=scene();
  const sources=d.scenes.filter(s=>Duo.active(s,t.id));
  const source=option('riffFrom',sources.includes(sample)?sid:sources[0]?.id,'Из сцены',sources.map(s=>[s.id,s.name]));
  const options=[['note','Ноты'],['power','Квинта + октава'],['fifth','Квинта'],['oct','Октавы'],['min','Минор'],['maj','Мажор']];
  popup('Пэды · '+t.name,
    (g.length?btn('riff:capture','На пэд · '+g.map(n=>pitch(n[1])).join(' '),'primary'):'')+
    (sources.length?source+btn('riff:take','Снять удары с партии'):'')+
    (Duo.active(sample,t.id)?btn('riff:practice','Набить заново в копии сцены','on'):'')+
    '<small>Пэд сохраняет все ноты удара, их силу, длину и сдвиги. До 24 пэдов на дорожку.</small>'+
    '<h3>Новый набор</h3>'+option('riffKind',riff.kind,'Тип',t.engine==='acid'?options.slice(0,1):options)+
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
  popup('Шаг '+stepNumber(n[0])+' · '+gridUnit()+' · '+g.map(a=>pitch(a[1])).join(' '),
    control('pitch','Полутоны',0,Math.max(-24,-g[0][1]),Math.min(24,127-g.at(-1)[1]))+
    control('time','Сдвиг',0,Math.max(...g.map(n=>-30-(n[6]||0))),Math.min(...g.map(n=>59-(n[6]||0))))+
    control('gate','Длина, тики',Riff.gate(n),1,Math.max(960,Riff.gate(n)))+
    control('vel','Сила',n[3],1,127)+
    '<small>120 тиков в одной шестнадцатой. Задержки между струнами сохраняются.</small>'+
    btn('riff:done','Применить','primary')+pair(btn('riff:capture','На пэд'),btn('riff:replace','Заменить на '+letter(riff.pad)))+
    pair(btn('riff:shift:-1','← На шаг'),btn('riff:shift:1','На шаг →'))+btn('riff:notes','Открыть в нотах'));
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
  const use=notes=>{t.riffPads=copy(notes);riff.pad=0;if(riff.guide){riff.guide=null;lesson=null}};
  switch(id){
    case 'prev':case 'next':riffBar((bar+barMaxSafe()+(id==='prev'?-1:1))%barMaxSafe());return;
    case 'half':part=i*2;riff.anchor=null;draw();return;
    case 'notes':case 'open':{
      modal.close();riff.mode=id==='open';riff.range=false;riff.anchor=null;
      if(a){octave=clamp(Math.floor(a[1]/12)*12,0,115);part=Math.floor(a[0]%32/(8*zoom));gridTop=null}
      draw();return
    }
    case 'page':riff.pad=riff.pad>=12?0:12;draw();return;
    case 'repeat':
      if(i!==repeatSource(d.scenes.find(s=>s.id===riff.guide))||i<0)return;
      change(()=>{Studio.putBar(scene(),tid,bar,Studio.copyBar(scene(),tid,i));resetEditor()});return;
    case 'pad':riff.pad=i;draw();auditionRiff(bank[i]);return;
    case 'step':{
      if(riff.range)return riffSpan(i);
      const hit=Riff.group(current().notes,i);
      if(hit.length){
        if(a?.[0]===i)return riffEdit();
        selected=[i,hit[0][1]];draw();auditionRiff(hit);return;
      }
      const pad=bank[riff.pad];change(()=>{
        Riff.place(Studio.clip(scene(),tid),i,pad);
        selected=[i,pad[0][1]];
      });auditionRiff(pad);return
    }
    case 'range':riff.anchor=null;riff.range=!riff.range;draw();return;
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
      use(bank);t.riffPads[i]=Riff.stamp(g);riff.pad=i;riff.mode=true;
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
      const ticks=Riff.gate(a)<60?127:39;for(const n of g)Riff.duration(n,ticks);
    }else if(id==='slide'){
      const b=riffFollowing(a[0]);Riff.link(a,b,riffSwing(),!Riff.slide(a,b,riffSwing()));
    }else if(id==='del'||id==='replace'){
      const hit=id==='del'?[]:bank[riff.pad];
      Riff.place(c,a[0],hit);selected=hit.length?[a[0],hit[0][1]]:null;
    }else{
      const [x,end]=id==='shift'?[a[0],a[0]+1]:riff.span;
      const span=n=>n[0]>=x&&n[0]<end;
      if(id==='clear')c.notes=c.notes.filter(n=>!span(n));
      else if(id==='transpose')Riff.shift(c.notes.filter(span),i);
      else Riff.move(c,x,end,id==='dup'?end-x:i*zoom,id==='dup',riffEnd());
      selected=null;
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
  });
});
