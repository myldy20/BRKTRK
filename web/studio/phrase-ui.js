// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// The draft owns the preview transport. Nothing reaches history, the active
// scene or the project store before the explicit create action.
const Phrase=StudioPhrase;
let phrase=null;
function phraseButton(cls='on',name='Фраза'){
  const ready=current().notes.some(n=>n[0]<riffEnd()&&n[4]>0);
  return btn('phrase:open',name,cls,ready?'Повторить партию и изменить концовку в копии сцены':'Сначала добавь ноту или удар',ready?'':'disabled');
}
const phraseNotes=()=>phrase.base.clips[tid].notes;
const phraseEnd=()=>phrase.base.bars*32;
function phrasePreset(kind,reset=false){
  const m=phrase,end=phraseEnd(),notes=phraseNotes();
  m.kind=kind;m.before=false;
  if(reset)m.edits.clear();
  m.original=Phrase.ending(notes,end,m.width,'same',riffSwing());
  const preset=Phrase.ending(notes,end,m.width,kind,riffSwing());
  // Keep edits relative to the end, including deleted and temporarily
  // hidden steps, as the user compares phrase lengths and ending widths.
  m.tail=preset.filter(n=>!m.edits.has(end-n[0]));
  m.custom=false;
  m.step=m.original.concat(preset).some(n=>n[0]%2)?1:2;
  for(const [distance,group] of m.edits){
    if(distance>m.width)continue;
    m.custom=true;
    if(distance%2)m.step=1;
    for(const n of group)m.tail.push([end-distance,...n.slice(1)]);
  }
  m.tail.sort(Riff.order);
}
function phraseClock(pos){
  const m=phrase;
  m.pos=pos;
  const now=$('#phraseNow'),target=$('#phraseHead');
  if(!now||!target)return;
  const current=pos<0?m.base.bars:(pos>>5)+1;
  now.textContent='Такт '+current+' / '+m.base.bars;
  target.hidden=pos<0||current!==m.base.bars;
  target.style.left=(pos%32*100/32)+'%';
  for(const el of $$('.phraseSteps button'))el.classList.toggle('now',pos>=0&&+el.dataset.x===pos-pos%m.step);
}
function phrasePlot(notes){
  const end=phraseEnd(),start=end-32,hits=notes.filter(n=>n[0]>=start&&n[0]<end);
  const min=Math.min(...hits.map(n=>n[1])),max=Math.max(...hits.map(n=>n[1]));
  const marks=range(16).map(i=>'<path d="M'+(i*20)+' 0v58" stroke="'+(i%4?'#24303f':'#47546a')+'"/>');
  const dots=hits.map(n=>{
    const x=(n[0]-start)*10,y=47-40*(n[1]-min)/Math.max(7,max-min);
    return '<rect rx="2" x="'+x+'" y="'+y+'" width="'+Math.min(320-x,Math.max(5,Riff.gate(n)/6-1))+
      '" height="6" fill="'+(n[0]<end-phrase.width?'#a6b8d0':'#71edbc')+'" opacity="'+(.42+n[3]/220)+'"/>';
  });
  return '<div class="phrasePlot"><svg viewBox="0 0 320 58" aria-hidden="true">'+
    '<rect x="'+(320-phrase.width*10)+'" width="'+phrase.width*10+'" height="58" fill="#1f3938"/>'+
    marks.join('')+dots.join('')+'</svg><i id="phraseHead" hidden></i></div>';
}
function phraseView(){
  const m=phrase,end=phraseEnd(),t=track(),before=m.before;
  const focus=modal.contains(document.activeElement)&&document.activeElement.dataset.do;
  const mark=(cmd,label,on,disabled=false)=>btn('phrase:'+cmd,label,on?'on':'soft','',
    'aria-pressed="'+on+'" '+(disabled?'disabled':''));
  const lengths=[1,2,4,8].filter(n=>scene().bars*n<=64).map(n=>
    mark('count:'+n,barsLabel(n*scene().bars),m.count===n));
  const equal=JSON.stringify(m.original)===JSON.stringify(m.tail);
  const types=[['same','Как есть'],['echo','Повтор'],['roll','Дробь'],['rest','Пауза']];
  const labels={same:'Нажми на шаг, чтобы убрать удар или добавить его.',
    echo:!m.tail.length?'В предыдущем фрагменте пауза.':m.width===8?'Повторяется предыдущая доля.':'Повторяются первые две доли такта.',
    roll:'Последний удар повторяется шестнадцатыми.',rest:'Новые удары убраны. Длинные ноты доиграют.',custom:'Нажми на изменённый шаг ещё раз, чтобы вернуть его.'};
  const cells=range(m.width/m.step).map(i=>{
    const x=end-m.width+i*m.step,src=Riff.group(m.original,x),group=before?src:Riff.group(m.tail,x);
    const changed=Riff.exact(src)!==Riff.exact(group),n=group[0];
    const text=!n?'–':sliced()?pad(n[1]-59):isKit()?'●':pitch(n[1]);
    const num=x%32/m.step+1;
    return btn('phrase:step:'+x,'<small>'+num+'</small><b>'+text+'</b>',
      (n?'hit ':'')+(changed?'changed':''),'Шаг '+num+' · '+(n?group.map(a=>label(a[1])).join(' '):'пауза'),
      'data-x="'+x+'" aria-pressed="'+!!n+'" '+(before?'disabled':''));
  });
  const listen=(id,title)=>btn('phrase:play:'+id,ico(m.play===id?'stop':'play',16)+(m.play===id?'Стоп':title),
    m.play===id?'primary':'soft','','aria-pressed="'+(m.play===id)+'"');
  const plot=before?m.base:m.draft,scroll=modal.scrollTop;
  popup('Собрать фразу',
    '<div class="row"><b>Длина новой сцены</b><small id="phraseNow"></small></div>'+
    '<div class="phraseChoices">'+lengths.join('')+'</div>'+
    '<div class="row"><b class="phraseTitle">'+esc(t.name)+'</b><small>Последний такт</small></div>'+
    phrasePlot(plot.clips[tid].notes)+
    '<div class="row phraseSpan"><small>Концовка · 1/'+(32/m.step)+'</small>'+
      mark('width:8','1 доля',m.width===8)+mark('width:16','2 доли',m.width===16)+'</div>'+
    '<div role="group" aria-label="Шаги концовки" class="phraseSteps '+(cells.length===4?'four':'')+'">'+cells.join('')+'</div>'+
    '<div class="phraseChoices">'+types.map(([k,title])=>mark('preset:'+k,title,!before&&!m.custom&&m.kind===k)).join('')+'</div>'+
    '<small class="phraseHint">'+(before?'Исходная концовка. Нажми «К правкам», чтобы продолжить.':labels[m.custom?'custom':m.kind])+'</small>'+
    '<div class="phraseChoices player">'+listen('bar','Такт '+m.base.bars)+listen('all','Целиком')+
      mark('before',before?'К правкам':'Было',before,equal)+'</div>'+
    (t.mute||current().silent?'<small class="danger">Эта партия выключена. Для прослушивания включи её в проекте.</small>':'')+
    btn('phrase:save','Создать сцену · '+barsLabel(m.base.bars),'primary','',before?'disabled':'')+
    '<small>Оригинал «'+esc(scene().name)+'» останется на месте. Остальные дорожки сохранят свои циклы.</small>');
  modal.classList.add('phraseModal');modal.scrollTop=scroll;phraseClock(m.pos);
  if(focus)$$('dialog button:enabled').find(b=>b.dataset.do===focus)?.focus({preventScroll:true});
}
function phraseLoad(){
  const m=phrase;
  send({type:'load',doc:StudioAudio.prepare({...d,scenes:[m.before?m.base:m.draft]})});
  send({type:'solo',ids:[]});
}
function phraseStop(){
  ticket++;send({type:'stop'});phrase.play=null;phrase.pos=-1;
}
async function phrasePlay(scope){
  const m=phrase;
  phraseStop();m.play=scope;phraseView();
  const token=ticket;
  try{
    await audio();
    if(phrase!==m||token!==ticket)return;
    phraseLoad();send({type:'click',value:false});send({type:'mode',value:scope==='bar'?'bar':'loop'});
    send({type:'play',id:sid,bar:scope==='bar'?m.base.bars-1:0,ticket:token});
  }catch{
    if(phrase!==m||token!==ticket)return;
    phraseStop();phraseView();say('Не удалось включить звук');
  }
}
function endPhrase(save,leave=false){
  const m=phrase;if(!m||save&&m.before)return;
  phraseStop();phrase=null;modal.classList.remove('phraseModal');modal.close();
  send({type:'mode',value:mode});send({type:'click',value:click});
  if(save){
    change(()=>{
      const source=scene(),s=Studio.addScene(d,source);
      const base=source.name.slice(0,18)+' · Фраза';
      let i=1;s.name=base;
      while(d.scenes.some(a=>a!==s&&a.name===s.name))s.name=base+' '+(++i);
      s.bars=m.draft.bars;s.clips=m.draft.clips;sid=s.id;bar=s.bars-1;
      resetEditor();
      const x=s.bars*32-m.width;
      selected=current().notes.find(n=>n[0]>=x&&n[0]<s.bars*32)?.slice(0,2)??null;
      const target=selected?.[0]??x;
      part=Math.floor(target%32/(zoom*8));resetPads();
      if(selected)octave=clamp(Math.floor(selected[1]/12)*12,0,115);
      startRiff();
      if(riff){
        riff.mode=m.mode;riff.keys=m.keys;riff.shape=m.shape;
        if(!selected)riff.root=m.root;
        seekWrite(target);
      }
      if(sliced())sliceCursor=target;
    });
    say('Новая сцена · '+scene().name);
  }else sync();
  if(m.resume&&!leave)play(sid,save?bar:m.at);
}
function phraseAction(id,arg){
  if(id==='open'){
    if(recording||starting?.record)return say('Сначала останови запись');
    const count=scene().bars===1?4:scene().bars<=32?2:1;
    phrase={resume:playing,at:playing?Math.max(0,step>>5):bar,mode:riff?.mode,keys:riff?.keys,root:riff?.root,shape:riff?.shape,
      count,width:8,base:Phrase.repeat(scene(),tid,count),edits:new Map(),pos:-1,play:null};
    stop();modal.scrollTop=0;phrasePreset('same');
  }
  const m=phrase;if(!m)return;
  if(id==='save')return endPhrase(true);
  if(id==='play'){
    if(m.play!==arg)return phrasePlay(arg);
    phraseStop();return phraseView();
  }
  if(id==='before'){m.before=!m.before}
  if(id==='count'||id==='width'){
    if(m[id]===+arg)return;
    m[id]=+arg;
    if(id==='count')m.base=Phrase.repeat(scene(),tid,m.count);
    phrasePreset(m.kind);
  }
  if(id==='preset')phrasePreset(arg,true);
  if(id==='step'&&!m.before){
    const end=phraseEnd(),distance=end-arg;
    if(!m.edits.delete(distance)){
      const notes=Phrase.toggle(phraseNotes(),m.tail,end,+arg,m.step,riffSwing());
      m.edits.set(distance,Riff.group(notes,+arg));
    }
    phrasePreset(m.kind);
  }
  m.draft=Phrase.apply(m.base,tid,m.width,m.tail);
  if(m.play&&id==='count')return phrasePlay(m.play);
  if(m.play)phraseLoad();
  phraseView();
}
modal.addEventListener('cancel',e=>{if(phrase){e.preventDefault();endPhrase(false)}});
modal.addEventListener('close',()=>{if(phrase&&!modal.open)endPhrase(false)});
window.addEventListener('pagehide',()=>{if(phrase)endPhrase(false,true)});
