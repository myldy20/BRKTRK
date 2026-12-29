// SPDX-License-Identifier: GPL-3.0-only
'use strict';
let gridTop=0,zoom=2,part=0,octave=60,selected=null,stamp=0,assetTarget=null,gesture=null,euclid=5;
const current=()=>Studio.read(scene(),tid);
const length=()=>Studio.cycle(scene(),tid);
const barMax=()=>Math.ceil(length()/32);
const isKit=()=>track().engine==='kit';
const selectedNote=()=>selected&&current().notes.find(n=>n[0]===selected[0]&&n[1]===selected[1]);
const label=n=>sliced()?sliceTitle(n-60):isKit()&&kit[n]?kit[n]:pitch(n);
function resetEditor(keepGrid=false){
  if(!track())return;
  bar=clamp(bar,0,barMaxSafe()-1);
  const first=current().notes.find(n=>Math.floor(n[0]/32)===bar&&n[0]<length());
  if(!keepGrid)zoom=current().notes.some(n=>n[0]%2&&Math.floor(n[0]/32)===bar)?1:2;
  selected=first&&first[0]%zoom===0?first.slice(0,2):null;stamp=0;
  part=first?Math.floor(first[0]%32/(8*zoom)):0;
  octave=clamp(Math.floor((first?.[1]??track().base)/12)*12,0,115);gridTop=isKit()?0:null;resetPads();
  resetWrite();
}
function barMaxSafe(){return Math.min(scene().bars,barMax())}
function enter(id,index,tab){
  if(!byId(id))return;
  if(page!=='edit'){
    editorFrom=page==='mix'?'mix':'tracks';
    returnScroll=window.scrollY;
  }
  modal.close();expandedFx='';soundPage='pad';operator=1;tid=id;bar=index;page='edit';panel=tab;selecting=false;chosen.clear();
  if(mode==='song')setMode('loop');
  resetEditor();startRiff();draw();window.scrollTo(0,0);
}
function chooseEngine(replace){
  const sample=btn('create:sample:'+Number(replace),ico('wave',17)+'Аудиофайл','bankOpen','Сэмплер · открыть аудиофайл');
  const back=modal.open&&$('#quickFind')?'switcher':modal.open&&$('[data-do="deleteOne"]')?'trackMenu':'';
  popup(replace?'Сменить инструмент':'Добавить дорожку',
    (replace?sample:pair(btn('breaks:open',ico('wave',17)+'Банк брейков','bankOpen'),sample))+
    `<div class="choices">${Object.entries(engines).filter(([id])=>id!=='sample').map(([id,[name,desc]],i)=>
      btn('create:'+id+':'+(+replace),`<b>${name}</b><small>${desc}</small>`,'choice','','style="--c:'+palette[i%palette.length]+'"')).join('')}</div>
     <p class="hint">${replace?'Ноты и эффекты сохранятся. При смене инструмента сбросятся тембры сцен, нарезка и автоматизация синтеза.':'Дорожка появится во всех сценах. Сэмплер загрузит первые 12 секунд аудиофайла.'}</p>`,back);
}
function create(id,replace,asset){
  modal.close();filter='';
  const old=tid,previous=track()?.engine;
  if(replace&&previous===id&&!asset){enter(tid,bar,'sound');return}
  change(()=>{
    if(replace&&previous!==id)FX.removeSoundLanes(d,byId(old));
    const t=replace?Studio.patch(byId(old),id):Studio.add(d,id);
    if(replace&&t.name===engines[previous][0])t.name=engines[id][0];
    if(asset){
      if(replace&&previous==='sample'){
        const oldFrames=pcmFor(t).length,newFrames=atob(asset.data).length/2;
        for(const s of d.scenes){
          const map=s.clips[t.id]?.slices;if(!map)continue;
          map.cuts=map.cuts.map(x=>Math.round(x*newFrames/oldFrames));
          if(!Chop.valid(map,newFrames))throw Error('Новый файл слишком короткий для меток. Добавь его отдельной дорожкой.');
        }
      }
      t.asset='a'+d.next++;d.assets[t.asset]=asset;
      if(!replace)t.name=asset.name
    }
    Studio.prune(d);tid=t.id;if(!replace)bar=0;
  },true);
  enter(tid,bar,replace||asset?'sound':'part');hear(tid);
}
$('#soundFile').onchange=async e=>{
  const input=e.target,f=input.files[0];input.value='';if(!f)return;
  const target=assetTarget;
  loadingFile=true;
  try{
    if(f.size>32*1024*1024)throw Error('Выбери аудиофайл до 32 МБ');
    const offline=new OfflineAudioContext(1,1,24000);
    const decoded=await offline.decodeAudioData(await f.arrayBuffer());
    const mono=new Float32Array(Math.min(288000,decoded.length));
    for(let ch=0;ch<decoded.numberOfChannels;ch++){
      const a=decoded.getChannelData(ch);
      for(let i=0;i<mono.length;i++)mono[i]+=a[i]/decoded.numberOfChannels;
    }
    if(!mono.length)throw Error('Файл пуст');
    if(target&&target!==tid)return;
    create('sample',!!target,{name:f.name.slice(0,32).trim()||'Семпл',data:Studio.encode(mono)});
    if(decoded.duration>12)say('Загружены первые 12 секунд');
  }catch(err){say(err.name==='EncodingError'?'Выбери поддерживаемый браузером аудиофайл':err.message)}
  finally{loadingFile=false}
};
function trackMenu(){
  const i=d.tracks.indexOf(track());
  popup(track().name,btn('rename:track:'+tid,'Переименовать')+
    `<div class="swatches">${palette.map((c,i)=>btn('color:'+i,i===track().color?ico('check'):'','swatch','Цвет '+(i+1),'style="--c:'+c+'"')).join('')}</div>`+
    pair(btn('one:up','Поднять','','',i?'':'disabled'),btn('one:down','Опустить','','',i<d.tracks.length-1?'':'disabled'))+
    btn('silent',current().silent?'Включить в этой сцене':'Выключить в этой сцене')+
    btn('one:dup',ico('copy')+'Дублировать во всех сценах')+
    btn('engine','Сменить инструмент')+btn('deleteOne','Удалить дорожку','danger'))
}
function switcher(){
  popup('Дорожки',`<input id="quickFind" type="search" placeholder="Найти дорожку" aria-label="Найти дорожку">
    <div class="quick">${d.tracks.map(t=>btn('switch:'+t.id,esc(t.name)+'<small>'+esc(sub(t))+'</small>',tid===t.id?'on':'')).join('')}</div>${btn('add','Добавить дорожку','primary')}`)
}
function editor(){
  const t=track();
  if(hasRiff()&&(riff?.tid!==tid||riff?.sid!==sid||riff?.engine!==t.engine))startRiff();
  return `<section class="surface editor" style="--c:${color(t)}">
    <div class="row top">${ib('page:'+editorFrom,'left',editorFrom==='mix'?'Назад в микшер':'Назад к дорожкам')+
      btn('switcher','<span><b>'+esc(t.name)+'</b><small>'+esc(scene().name)+'</small></span>'+ico('down',15),'bare grow trackSwitch','Выбрать дорожку · '+t.name+' · '+scene().name)+
      ib('hear','play','Послушать ноту')+ib('trackMenu','more','Управление дорожкой')}</div>
    <div class="tabs">${[['part','Партия'],['sound','Звук'],['fx','Эффекты']].map(([id,name])=>btn('tab:'+id,name,id===panel?'on':'','','aria-pressed="'+(id===panel)+'"')).join('')}</div>
    ${current().silent?btn('silent',ico('mute',16)+' Включить в этой сцене','full danger'):''}
    ${panel==='part'&&hasRiff()?riffModes():''}
    ${panel==='part'?(sliced()?slicePart():hasRiff()&&riff.mode?riffPanel():piano()):panel==='sound'?soundPanel():effects()}
  </section>`
}
function editorTools(){
  const t=track();
  return `<section class="surface aside"><div class="row">
     ${btn('trackMenu',ico('more')+'Дорожка','soft')+btn('solo:'+tid,'Соло',solo.has(tid)?'on':'','','aria-pressed="'+solo.has(tid)+'"')+
       ib('mute:'+tid,audible(t)?'speaker':'mute',audible(t)?'Выключить':'Включить',audible(t)?'':'danger')}</div>
    ${panel==='part'&&sliced()&&current().notes.length?btn('slice:bounce',ico('wave')+' Снять такт в сэмплер','soft'):''}
    ${panel==='part'?(!hasRiff()||!riff.mode?phraseButton('on','Собрать фразу'):'')+
      pair(btn('copy','Копировать такт'),btn('paste','Вставить такт','','',clipboard?'':'disabled'))+
      pair(btn('duplicateBar','Повторить такт в конце','','Повторить этот такт в конце сцены'),btn('clear','Очистить такт','danger'))+
      (writingKeys()?'<p class="hint">Клавиша записывает ноту и ведёт на следующий шаг. Для замены нажми на занятую клетку, затем на клавишу. «Подбор» позволяет играть без записи.</p><p class="hint shortcuts">A–K и чёрные клавиши W E T Y U · Z / X меняют октаву · → пауза · = тянуть</p>':
      hasRiff()&&riff.mode?'<p class="hint">Выбери пэд, затем касайся пустых шагов. Потяни удар вправо для длины. Двойное касание открывает правку.</p>':sliced()?'':'<p class="hint">Коснись пустой клетки для ввода. Нажми на ноту, чтобы изменить длину, силу, вероятность или повторы.</p>'):''}
    ${pair(btn('one:dup','Копия дорожки'),btn('add','+ Дорожка'))}
    <p class="hint">${panel==='part'?'Партия относится к одной сцене.':panel==='fx'?'Цепочка общая для всех сцен. Ручки с ◆ действуют только в этой сцене. Кнопка с кривой открывает автоматизацию.':sliced()?'Метки и настройки пэдов относятся только к этой сцене.':current().sound?'Отдельный тембр для этой сцены. Эффекты общие.':'Звук общий для сцен без собственного тембра.'}</p></section>`
}
function slider(k,v,min,max,label,target=tid,step=1,display=v){
  return `<label class="slider"><span>${esc(label)}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${v}" aria-label="${esc(label)}" data-key="${k}" data-target="${target}"><output>${esc(display)}</output></label>`
}
function option(k,v,label,items){
  return `<label class="option"><span>${esc(label)}</span><select aria-label="${esc(label)}" data-menu="${k}">${items.map(([id,name])=>`<option value="${id}" ${String(v)===String(id)?'selected':''}>${esc(name)}</option>`).join('')}</select></label>`
}
// Changing the grid changes display units only. Project positions stay in 32nds.
const stepNumber=x=>x%32/zoom+1;
const gridUnit=()=>'1/'+(32/zoom);
function cycleButton(){
  const n=length()/zoom;
  const suffix=!Number.isInteger(n)?'а':n%100>=11&&n%100<=14?'ов':n%10===1?'':n%10>=2&&n%10<=4?'а':'ов';
  const text=n+' шаг'+suffix;
  return btn('clip',text,'soft','Цикл партии · '+text+' по '+gridUnit());
}
function piano(){
  const t=track(),s=scene(),count=barMaxSafe(),from=bar*32+part*8*zoom;
  const rows=isKit()?[...new Set([36,38,42,46,49,51,39,45,48,...current().notes.map(n=>n[1])])]:
    range(13).map(i=>octave+12-i);
  const notes=Studio.copyBar(s,tid,bar),n=selectedNote();
  const cells=rows.map(p=>`<div class="line">
    ${btn('key:'+p,esc(label(p)),'key','Прослушать '+label(p))}
    ${range(8).map(i=>{
      const x=from+i*zoom,hit=notes.find(a=>a[0]===x%32&&a[1]===p);
      const held=!isKit()&&current().notes.some(a=>a[0]<x&&a[0]+a[2]>x&&a[1]===p);
      const extra=zoom===2&&notes.some(a=>a[0]===x%32+1&&a[1]===p);
      const active=n&&n[0]===x&&n[1]===p;
      return btn('cell:'+x+':'+p,hit?(hit[5]>1?'×'+hit[5]:hit[4]<100?'%':'●'):'',
        'cell '+(hit?'hit ':held?'tail ':'')+(active?'picked ':'')+(extra?'extra':''),
        label(p)+' · шаг '+(x%32/zoom+1)+(hit?' · нота':''),'data-x="'+x+'" '+(x>=length()?'disabled':'')+' style="--v:'+(hit?hit[3]/127:0)+'"');
    }).join('')}</div>`).join('');
  return `<div class="row barhead">
    ${btn('bars','Такт '+(bar+1)+' / '+count,'soft')+btn('grid',gridUnit(),'soft','Сетка '+gridUnit()+' · переключить')+
       cycleButton()+btn('ideas','Идеи','on')}
    </div>
    <div class="pages">${range(4/zoom).map(i=>btn('part:'+i,zoom===2?['Доли 1–2','Доли 3–4'][i]:'Доля '+(i+1),part===i?'on':'','',''+(bar*32+i*8*zoom>=length()?'disabled':''))).join('')}</div>
    <div class="scroll" id="gridScroll"><div class="line marks"><small>${isKit()?'Ритм':'Ноты'}</small>${range(8).map(i=>`<small data-x="${from+i*zoom}">${part*8+i+1}</small>`).join('')}</div>${cells}</div>
    ${t.engine==='sample'?btn('slice:open',ico('wave')+' Нарезать на слайсы','full'):''}
    ${isKit()?'':`<div class="row oct">${btn('oct:-1','− октава','soft')+(t.engine==='acid'?'<small>Одна нота</small>':btn('chord',['Нота','Квинта + октава','Минор','Мажор'][stamp],stamp?'on':'soft'))+btn('oct:1','+ октава','soft')}</div>`}
    <div class="row inspector">${n?btn('hear',ico('speaker')+' '+label(n[1]),'bare')+
      btn('note','Сила '+n[3]+' · '+n[2]+'/32','soft','Изменить ноту')+(hasRiff()?btn('riff:capture','На пэд','soft'):'')+ib('erase','bin','Удалить ноту','danger'):'<small>Нажми на клетку, чтобы поставить ноту.</small>'}</div>
    ${btn('barloop',ico('loop')+'Повторять этот такт','full '+(mode==='bar'?'on':'soft'),'','aria-pressed="'+(mode==='bar')+'"')}
    ${current().notes.length?btn('slice:bounce',ico('wave')+' Снять такт в сэмплер','full soft'):''}
    <p class="hint">${esc(s.name)} · ${esc(sub(t))}</p>`
}
function paintPart(){
  if($('#riffEditor'))return riffPaint();
  const x=playing&&track()?Math.floor(step%length()/zoom)*zoom:-1;
  for(const el of $$('#gridScroll [data-x]'))el.classList.toggle('now',+el.dataset.x===x);
  $$('.pages button').forEach((el,i)=>el.classList.toggle('nowPage',i===Math.floor((x-bar*32)/(zoom*8))));
}
function noteDialog(){
  const n=selectedNote();if(!n)return;
  popup(label(n[1])+' · шаг '+stepNumber(n[0])+' · '+gridUnit(),
    slider('n.3',n[3],1,127,'Сила')+slider('n.2',n[2],1,Math.max(n[2],32),'Длина, 1/32')+
    slider('n.4',n[4],0,100,'Вероятность, %')+slider('n.5',n[5],1,4,'Повторы')+
    pair(btn('erase','Удалить','danger'),btn('close','Готово','primary')))
}
function setCycle(value){
  modal.close();
  change(()=>{
    Studio.clip(scene(),tid).length=value;
    // Keep the grid and cursor unless the new boundary hides the selection.
    const end=Math.min(length(),scene().bars*32);
    if(bar*32+part*8*zoom>=end||selected?.[0]>=end||sliced()&&sliceCursor>=end||hasWritePosition()&&riff.cursor>end)resetEditor(true);
  });
}
function clipDialog(){
  const t=track(),c=current();
  popup('Цикл партии',`<p>${esc(t.name)} · ${esc(scene().name)}</p>
    <form id="cycle"><label>Шагов по ${gridUnit()}<input type="number" min="${1/zoom}" step="${1/zoom}" max="${scene().bars*32/zoom}" value="${Math.min(length(),scene().bars*32)/zoom}" required></label><button class="primary">Применить</button></form>
    <p class="hint">В такте ${zoom===1?'32 шага':'16 шагов'}. Если цикл короче, партия повторяется. Скрытые ноты сохраняются.</p>
    ${btn('autoLength','По длине сцены',!c.length?'on':'')}
    ${'<small>Свинг дорожки действует во всех сценах.</small>'+slider('swing',t.swing<0?d.swing:t.swing,0,45,'Свинг, %')}
    ${btn('inheritSwing','Свинг проекта · '+d.swing+'%',t.swing<0?'on':'')}`);
  $('#cycle').onsubmit=e=>{
    e.preventDefault();const v=+$('#cycle input').value*zoom;
    setCycle(v)
  }
}
// A sliced lane has one pad per step. Its selected pad can differ from
// the note under the cursor after auditioning or paging through a bank.
function ideaPitch(){
  return sliced()?60+padIndex:selectedNote()?.[1]??track().base;
}
function legacyIdeas(){
  const sources=d.tracks.filter(t=>t.id!==tid&&Duo.active(scene(),t.id)&&!t.mute&&!scene().clips[t.id]?.silent)
    .sort((a,b)=>(b.engine==='kit')-(a.engine==='kit'));
  const items=sources.flatMap(t=>scene().clips[t.id]?.slices?
    [[t.id,t.name+' · бочка'],[t.id+'-all',t.name+' · все слайсы']]:
    [[t.id,t.name+(t.engine==='kit'?' · бочка':'')]]);
  popup('Ритм такта',(ideaReturn?.draft?'<small>Эти действия меняют исходную партию. Стрелка назад вернёт тебя к варианту.</small>':'')+(current().notes.length?btn('slice:bounce',ico('wave')+' Снять такт в сэмплер'):'')+(!isKit()&&sources.length?`<h3>Подхватить ритм</h3>
    ${option('reference',sources[0].id,'По партии',items)}
    ${btn('follow','Подставить '+label(ideaPitch()),'primary')}
    <p class="hint">Заполнятся свободные шаги этого такта. Для брейка можно взять бочку по меткам слайсов или все удары.</p>`:'')+
    '<h3>Евклидов ритм</h3>'+slider('euclid',euclid,1,16,'Ударов')+
    btn('euclid','Добавить на '+label(ideaPitch()))+
    '<p class="hint">Удары распределяются по такту. Нажми на другую ноту в редакторе, чтобы сменить высоту или барабан.</p>',ideaReturn?'backIdeas':'')
}
function tapCell(x,p){
  const c=current(),n=c.notes.find(a=>a[0]===x&&a[1]===p);
  if(n){
    if(selectedNote()===n){noteDialog();return}
    selected=[x,p];draw();hear(tid,p,n[3]);return
  }
  if(track().engine==='acid'){
    const hit=Riff.group(c.notes,x);
    // Imported chords must survive until the player explicitly edits them.
    if(hit.length>1)return say('В шаге несколько нот. Удали лишние перед заменой.');
    const notes=hit.length?[[x,p,...hit[0].slice(2)]]:
      Riff.stepHit(x,p,'note',zoom,riffEnd(),riffFollowing(x,true),riffSwing());
    if(!notes.length)return;
    change(()=>{Riff.place(Studio.clip(scene(),tid),x,notes);selected=[x,p]});
    hear(tid,p);return;
  }
  change(()=>{
    const chord=[[0],[0,7,12],[0,3,7],[0,4,7]][stamp],c=Studio.clip(scene(),tid);
    for(const interval of chord)if(p+interval<=127&&!c.notes.some(a=>a[0]===x&&a[1]===p+interval))
      Studio.place(c,Studio.note(x,p+interval,zoom));
    selected=[x,p];
  });
  hear(tid,p)
}


function editAction(cmd,id,arg){
  const t=track(),s=scene(),i=Number(id);
  switch(cmd){
    case 'create':
      if(id==='sample'){
        if(+arg&&d.scenes.some(s=>s.clips[tid]?.slices)){
          confirmAction('Заменить файл?','Аудио изменится во всех сценах дорожки. Метки подстроятся под новую длину.','anotherFile','Выбрать файл');return
        }
        assetTarget=+arg?tid:null;$('#soundFile').click();
      }else create(id,+arg);
      break;
    case 'anotherFile':modal.close();assetTarget=tid;$('#soundFile').click();break;
    case 'engine':chooseEngine(true);break;
    case 'soundPage':soundPage=id;draw();break;
    case 'operator':operator=i;draw();break;
    case 'soundScope':soundScope();break;
    case 'soundSplit':modal.close();change(()=>Studio.isolate(s,t));break;
    case 'soundJoin':modal.close();change(()=>{delete current().sound});break;
    case 'soundSave':savePatchDialog();break;
    case 'soundLoad':modal.close();applyPatch('u'+i);break;
    case 'soundRemove':confirmAction('Удалить звук?',d.sounds[i].name+' · На дорожках тембр сохранится.','soundDrop:'+i,'Удалить');break;
    case 'soundDrop':modal.close();change(()=>d.sounds.splice(i,1));break;
    case 'morph':openMorph();break;
    case 'blend':blendAction(id);break;
    case 'switcher':switcher();break;
    case 'switch':enter(id,bar,panel);break;
    case 'trackMenu':trackMenu();break;
    case 'color':modal.close();change(()=>t.color=i);break;
    case 'tab':panel=id;draw();break;
    case 'bars':
      popup(s.name,`<div class="bars">${range(barMaxSafe()).map(i=>btn('bar:'+i,i+1,i===bar?'on':'')).join('')}</div>`+
        phraseButton('on','Собрать фразу в копии сцены')+
        btn('duplicateBar','Повторить такт в конце')+btn('length','Длина сцены'));break;
    case 'bar':
      if(hasRiff()&&riff.mode)return riffBar(i);
      modal.close();bar=i;resetEditor();draw();
      if(playing&&mode==='bar')play(sid,bar);break;
    case 'barloop':
      setMode(mode==='bar'?'loop':'bar');draw();
      if(mode==='bar')play(sid,bar);
      break;
    case 'grid':
      part=Math.floor(part*zoom/(3-zoom));zoom=3-zoom;
      if(hasRiff()&&riff.mode){
        riff.anchor=null;
        if(selected?.[0]%zoom)selected=null;
        if(riff.keys&&riff.cursor<riffEnd())seekWrite(riff.cursor-riff.cursor%zoom);
      }
      draw();break;
    case 'oct':octave=clamp(octave+i*12,0,115);gridTop=0;draw();break;
    case 'part':selected=null;part=i;draw();break;
    case 'cell':tapCell(i,+arg);break;
    case 'key':hear(tid,i);break;
    case 'hear':
      if(playing)say('Останови воспроизведение, чтобы послушать одну ноту.');
      else hear(tid,sliced()?60+padIndex:selectedNote()?.[1]??t.base);
      break;
    case 'note':noteDialog();break;
    case 'erase':{
      const n=selectedNote();modal.close();if(!n)return;
      change(()=>{const c=current();c.notes=c.notes.filter(a=>a!==n);selected=null});break
    }
    case 'clip':clipDialog();break;
    case 'chord':stamp=(stamp+1)%4;draw();break;
    case 'autoLength':setCycle(0);break;
    case 'inheritSwing':modal.close();change(()=>t.swing=-1);break;
    case 'copy':clipboard={kit:isKit(),sliced:!!sliced(),notes:Studio.copyBar(s,tid,bar).filter(n=>bar*32+n[0]<length())};draw();say('Скопирован такт '+(bar+1));break;
    case 'paste':case 'pasteOver':
      if(!clipboard||isKit()!==clipboard.kit){say('У ударных и нот разные сетки');return}
      if(!!sliced()!==clipboard.sliced||sliced()&&clipboard.notes.some(n=>n[1]>=60+sliced().pads.length)){
        say('Для вставки нужна нарезка с такими же номерами пэдов');return;
      }
      if(clipboard.notes.some(n=>bar*32+n[0]>=length()))return say('Ноты не помещаются. Увеличь цикл партии.');
      if(cmd==='paste'&&current().notes.some(n=>n[0]>>5===bar&&n[0]<length())){
        return confirmAction('Заменить такт '+(bar+1)+'?',clipboard.notes.length?'Ноты этого такта заменятся скопированными.':'Скопирован пустой такт. Ноты этого такта будут удалены.','pasteOver','Заменить');
      }
      modal.close();change(()=>{Studio.putBar(s,tid,bar,clipboard.notes,length());resetEditor()});break;
    case 'clear':change(()=>{Studio.putBar(s,tid,bar,[],length());resetEditor()});break;
    case 'duplicateBar':{
      let next;
      try{next=Phrase.append(s,tid,bar)}catch(error){say(error.message);return}
      modal.close();
      change(()=>{
        bar=s.bars;s.bars=next.bars;s.clips=next.clips;resetEditor();
      });
      if(playing&&mode==='bar')play(sid,bar);
      say('Добавлен такт '+(bar+1));break;
    }
    case 'ideas':ideas();break;
    case 'backIdeas':if(ideaReturn)restoreIdeas(ideaReturn);break;
    case 'follow':{
      const [ref,all]=$('[data-menu=reference]').value.split('-');
      const old=snapshot(),count=Studio.follow(d,s,tid,ref,bar,all==='all',ideaPitch());
      if(!count){say('Нет подходящих ударов на свободных шагах');return}
      modal.close();resetEditor();history(old);sync();save();draw();say('Добавлено нот · '+count);
      break
    }
    case 'euclid':{
      const p=ideaPitch();modal.close();
      change(()=>{
        const c=Studio.clip(s,tid);
        for(let k=0;k<euclid;k++){
          const x=bar*32+2*Math.floor(k*16/euclid);
          if(x<length()&&!c.notes.some(a=>a[0]===x&&(c.slices||a[1]===p)))Studio.place(c,Studio.note(x,p));
        }
      });break
    }
  }
}
document.addEventListener('input',e=>{
  const el=e.target;
  if(el.id==='filter'){filter=el.value;drawList();return}
  if(el.id==='quickFind'){
    for(const b of $$('.quick button'))b.hidden=!b.textContent.toLowerCase().includes(el.value.toLowerCase());return
  }
  const k=el.dataset.key;if(!k)return;
  let value=+el.value,display=value;
  if(k==='euclid'){euclid=value;el.nextElementSibling.value=value;return}
  const id=el.dataset.target,t=byId(id);
  if(gesture!==el){history(snapshot());gesture=el;$('#head [data-do=undo]').disabled=false}
  if(id==='master'){
    d.master??=FX.master('soft');
    d.master[k]=value;display=FX.masterFields[k][4](value);
    send({type:'master',value:d.master});
  }else if(id==='project'){
    d[k]=value;send({type:'tempo',bpm:d.bpm,swing:d.swing});header();
  }else if(k.startsWith('held.')){
    display=editHeldFx(t,k.slice(5),value);
  }else if(k.startsWith('cut.')){
    const m=sliced();m.pads[padIndex][k.slice(4)]=value;
    display=value+(k==='cut.tune'?' ст.':'%');
    send({type:'cuts',id:tid,scene:sid,map:m});
  }else if(k.startsWith('n.')){
    const n=selectedNote();if(!n)return;n[+k.slice(2)]=value;
    if(k==='n.2'&&n.length===8)n[7]=value*60;
  }else{
    if(k==='swing')$('[data-do="inheritSwing"]')?.classList.remove('on');
    if(k.startsWith('fx.'))display=editFxSlider(t,k,value,el);
    else if(k.startsWith('p.')){
      const key=k.slice(2);
      if(key==='start')value=Math.min(t.params.end-.001,value);
      if(key==='end')value=Math.max(t.params.start+.001,value);
      el.value=value;patchNow().params[key]=value;
      display=FX.synthValue(Studio.parameters(t.engine).find(p=>p.id===key),value);
      paintSound();if(key==='start'||key==='end')paintTrim();
    }else{
      t[k]=value;
      if(el.closest('.fxSlider')&&FX.bus[k])display=FX.bus[k][3](value)
    }
    if(k.startsWith('p.'))send({type:'sound',id:t.id,scene:sid,params:patchNow().params});
    else send({type:'set',track:t});
  }
  el.nextElementSibling.value=display;
});
function commitGesture(){
  if(!gesture)return;
  const key=gesture.dataset.key;gesture=null;
  if(key.startsWith('n.')){sync();draw()}
  if(key.startsWith('cut.')&&page==='edit'&&sliced()){
    const p=sliced().pads[padIndex],badge=$('.slicePad.focused small');
    if(badge)badge.textContent=(p.reverse?'↶ ':'')+(p.tune?(p.tune>0?'+':'')+p.tune:'');
    hear(tid,60+padIndex,120);
  }
  if(key.startsWith('p.'))updatePicker();
  save()
}
document.addEventListener('change',e=>{
  const el=e.target;commitGesture();
  const key=el.dataset.menu;if(!key||key==='reference'||key.startsWith('riff'))return;
  const t=track(),v=el.value;
  if(key==='preset')return applyPatch(v);
  change(()=>{
    if(key==='sliceRole'&&sliced()){
      const pad=sliced().pads[padIndex];
      if(v==='auto')delete pad.role;
      else if(Object.hasOwn(StudioSlices.roles,v))pad.role=v;
    }
    if(key==='duckMode')t.duckMode=v;
    if(key==='duckKick')t.duckKick=v==='kick';
    if(key==='source'){delete t.duckKick;t.source=v||null;if(v&&!t.duck)t.duck=50}
    if(key.startsWith('p.')){
      const k=key.slice(2),p=Studio.parameters(t.engine).find(a=>a.id===k);
      patchNow().params[k]=+v/(p.values.length-1);
    }
  });
});
window.addEventListener('pagehide',commitGesture);
document.addEventListener('pointercancel',commitGesture);
document.addEventListener('focusout',e=>{if(e.target===gesture)commitGesture()});
boot();
