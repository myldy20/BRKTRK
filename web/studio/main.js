// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const $=q=>document.querySelector(q), $$=q=>Array.from(document.querySelectorAll(q));
const {clamp,range,copy,engines,palette,kit}=Studio;
const modal=$('dialog');
const icons={
  up:'M5 15l7-7 7 7',down:'M5 9l7 7 7-7',left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',
  power:'M12 2v10M6.5 5.4a9 9 0 1 0 11 0',
  curve:'M3 18h3v3H3zM18 3h3v3h-3zM6 19C16 19 8 5 18 5',
  tracks:'M3 5h4M10 5h11M3 12h11M17 12h4M3 19h3M9 19h12',
  live:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  mix:'M6 3v10M6 16v5M3 13h6v3H3zM17 3v4M17 10v11M14 7h6v3h-6z',
  play:'M6 4l14 8-14 8z',stop:'M5 5h14v14H5z',speaker:'M3 9h4l5-4v14l-5-4H3zM16 9c2 2 2 4 0 6M19 6q6 6 0 12',
  mute:'M3 9h4l5-4v14l-5-4H3zM16 9l6 6M16 15l6-6',
  loop:'M20 10V8a3 3 0 0 0-3-3H5l3-3M5 5l3 3M4 14v2a3 3 0 0 0 3 3h12l-3-3M19 19l-3 3',
  scenes:'M4 5h1M9 5h11M4 12h1M9 12h11M4 19h1M9 19h11',start:'M5 5v14M19 5L8 12l11 7z',
  undo:'M9 4L3 10l6 6M4 10h10q7 0 7 8',redo:'M15 4l6 6-6 6M20 10H10q-7 0-7 8',
  save:'M4 4h13l3 3v13H4zM8 4v6h8V4M8 20v-6h8v6',more:'M5 12h.1m6.9 0h.1m6.9 0h.1',
  bin:'M4 7h16M9 4h6M6 7l1 14h10l1-14M10 11v6m4-7v7',
  copy:'M9 8h11v13H9zM15 5V3H4v13h1',
  plus:'M12 5v14M5 12h14',minus:'M5 12h14',check:'M4 12l5 5L20 6',close:'M5 5l14 14M5 19L19 5',
  find:'M17 17l5 5M18 10a8 8 0 1 0-16 0a8 8 0 1 0 16 0',menu:'M3 6h18M3 12h18M3 18h18',
  wave:'M3 9v6m4-9v12m5-16v20m5-16v12m4-8v4',select:'M3 6l2 2 4-5M12 6h9M3 16l2 2 4-5M12 16h9',
  pin:'M9 3h6l-1 7 4 4v1H6v-1l4-4-1-7Zm3 12v6',
  pen:'M4 16L16 4l4 4L8 20H4zM13 7l4 4'
};
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const ico=(k,n=19)=>`<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="${['play','stop'].includes(k)?'currentColor':'none'}" stroke="currentColor" stroke-width="${k==='more'?4:1.9}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[k]}"/></svg>`;
const btn=(cmd,body,cls='',label='',attrs='')=>`<button data-do="${cmd}" class="${cls}" ${label?'aria-label="'+esc(label)+'" title="'+esc(label)+'"':''} ${attrs}>${body}</button>`;
const ib=(cmd,k,label,cls='')=>btn(cmd,ico(k),'ico '+cls,label);
const pair=(a,b)=>`<div class="pair">${a}${b}</div>`;
const pad=x=>String(x).padStart(2,'0');
const color=t=>palette[t.color];
function sub(t){
  if(t.engine==='sample')return (scene().clips[t.id]?.slices?'▦ ':'')+d.assets[t.asset]?.name;
  const patch=Studio.sound(scene(),t);
  const preset=d.sounds?.[Studio.savedIndex(d,patch)]?.name||Studio.spec(t.engine)?.presets[patch.preset]?.name;
  const name=preset||(t.engine==='kit'?(patch.params.shell>.5?'Акустика':'Электронные'):
    t.name===engines[t.engine][0]?'Без пресета':engines[t.engine][0]);
  return (patch===t?'':'◆ ')+name;
}
const pitch=x=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][x%12]+(Math.floor(x/12)-1);
let d=StudioSongs.create(),sid=d.scenes[0].id,tid=d.tracks[0].id,bar=0,page='tracks',panel='part';
let editorFrom='tracks',returnScroll=0;
let selecting=false,filter='',chosen=new Set(),solo=new Set(),clipboard=null;
let rehearsal=null;
let undos=[],redos=[],db,revision=0,serial=0,saved=false,dirty=false,noticeId,loadingFile=false,locked=false;
let playing=false,starting=null,mode='song',quant='bar',click=false,queued=null,step=-1;
let ctx,node,fallback,ticket=0,initializing,assetCache=new Map();
let recording=false,take=null,blocks=[],elapsed=0,takeName='';
const scene=()=>d.scenes.find(s=>s.id===sid);
const byId=id=>d.tracks.find(t=>t.id===id);
const track=()=>byId(tid);
const audible=t=>!scene().clips[t.id]?.silent&&(solo.size?solo.has(t.id):!t.mute);
const matching=()=>d.tracks.filter(t=>(t.name+' '+engines[t.engine][0]+' '+sub(t)).toLowerCase().includes(filter.toLowerCase()));
function say(text){
  // A modal sits in the browser's top layer, above even a fixed toast.
  const el=modal.open?$('#dialogNotice'):$('#notice');
  for(const node of $$('.message'))node.classList.remove('show');
  el.textContent=text;el.classList.add('show');clearTimeout(noticeId);
  noticeId=setTimeout(()=>el.classList.remove('show'),2600)
}
function popup(title,body,back=''){
  modal.innerHTML=`<div class="row heading">${back?ib(back,'left','Назад','back'):''}<h2 id="title">${esc(title)}</h2>${ib('close','close','Закрыть')}</div><div class="message" id="dialogNotice" role="status"></div><section>${body}</section>`;
  if(!modal.open)modal.showModal();modal.scrollTop=0;
}
function confirmAction(title,text,cmd,label,back=''){
  popup(title,`<p>${esc(text)}</p>${btn(cmd,label,'danger')+btn(back||'close','Отмена')}`,back);
}
function snapshot(){
  // Audio strings are immutable. History keeps references to the same PCM.
  const {assets,...rest}=d;return {d:{...copy(rest),assets:{...assets}},tid,sid,bar,write:writePosition()};
}
function history(before){
  rehearsal=null;
  undos.push(before);if(undos.length>48)undos.shift();redos=[];
  const redo=$('#head [data-do="redo"]');if(redo)redo.disabled=true;
}
function undo(forward){
  const from=forward?redos:undos,to=forward?undos:redos;if(!from.length)return;
  const state=from.pop(),inverse=snapshot();to.push(inverse);stop();
  if(state.mode){inverse.mode=mode;setMode(state.mode)}
  ({d,tid,sid,bar}=state);resetEditor();restoreWrite(state.write);selecting=false;chosen.clear();filter='';
  sync(true);save();draw();say(forward?'Правка возвращена':'Правка отменена');
}
function change(fn,assets=false){
  const old=snapshot(),previous=mode;
  try{fn()}catch(error){({d,tid,sid,bar}=old);say(error.message);return}
  if(previous!==mode)old.mode=previous;
  history(old);sync(assets);save();draw();return old;
}
function storageStatus(){
  const el=$('#storageStatus'),warning=$('#storageWarning');
  if(warning)warning.hidden=saved&&!locked;
  if(el){
    el.classList.toggle('danger',!saved||locked);
    el.textContent=locked?'Автосохранение отключено. Скачай свою версию проекта.':
      !saved?'Не удалось сохранить в браузере. Скачай проект.':
      dirty?'Сохраняю изменения…':'Автосохранение включено в этом браузере';
  }
}
function save(){
  dirty=true;
  if(!db||locked){saved=false;storageStatus();return}
  storageStatus();
  const id=++serial;
  try{
    const tx=db.transaction('project','readwrite');
    const store=tx.objectStore('project'),check=store.get('revision');
    // IndexedDB serializes read-write transactions across tabs. Check the
    // revision inside that transaction so a stale tab cannot overwrite edits.
    const value=snapshot().d;
    check.onsuccess=()=>{
      if(locked||(check.result??0)!==revision){locked=true;tx.abort();return}
      store.put(value,'current');store.put(revision+1,'revision');
    };
    tx.oncomplete=()=>{revision++;if(id===serial){saved=true;dirty=false;storageStatus()}};
    tx.onabort=()=>{
      saved=false;storageStatus();
      say(locked?'Другая вкладка изменила проект. Скачай свою версию.':'Автосохранение не удалось. Скачай проект.')
    };
  }catch{saved=false;storageStatus();say('Скачай проект из меню для сохранения')}
}
function openDb(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('brktrk-studio-1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('project');
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      db=req.result;
      const store=db.transaction('project').objectStore('project');
      const version=store.get('revision'),get=store.get('current');
      version.onsuccess=()=>{revision=version.result??0};
      get.onerror=()=>reject(get.error);
      get.onsuccess=()=>resolve(get.result)
    }
  })
}
async function boot(){
  try{
    const data=await openDb();
    if(data){
      if(!Studio.valid(data)){locked=true;say('Неизвестная версия. Автосохранение отключено.')}
      else {d=data;mode='loop'}
    }
    saved=!locked;
  }catch{db=null;say('Память недоступна. Сохраняй проект файлом.')}
  sid=d.scenes[0].id;tid=d.tracks[0]?.id;draw();
  if(location.hash==='#demos')SongBrowser.show();
  if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
window.addEventListener('beforeunload',e=>{if(dirty||recording||take&&!take.requested){e.preventDefault();e.returnValue=''}});
window.addEventListener('pagehide',()=>stop());
function download(blob=new Blob([JSON.stringify(d)],{type:'application/json'}),extension='.brks',name=d.name){
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');link.href=url;link.download=name.replace(/[^\p{L}\p{N} _-]+/gu,'')+extension;
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),45000);
}
function replaceProject(next,initialMode='loop'){
  stop();modal.close();history({...snapshot(),mode});d=next;riff=null;lesson=null;sid=d.scenes[0].id;tid=d.tracks[0]?.id;
  page='tracks';mode=initialMode;bar=0;livePlayer=null;solo.clear();filter='';chosen.clear();selecting=false;clipboard=null;
  sync(true);save();draw();window.scrollTo(0,0)
}
$('#projectFile').onchange=async e=>{
  const input=e.target,f=input.files[0];input.value='';if(!f)return;
  try{
    const project=JSON.parse(await f.text());
    if(!Studio.valid(project))throw Error();
    replaceProject(project);
  }catch{say('Не удалось открыть файл. Выбери проект Studio в формате .brks.')}
};
let midiDraft=null;
modal.addEventListener('close',()=>{if(!modal.open)midiDraft=null});
$('#midiFile').onchange=async e=>{
  const input=e.target,f=input.files[0];input.value='';if(!f)return;
  loadingFile=true;
  try{
    if(f.size>8*1024*1024)throw Error('Выбери MIDI до 8 МБ');
    const src=StudioMidi.parse(await f.arrayBuffer(),f.name);
    midiDraft=src;
    const choices=Object.entries(engines).filter(([id])=>id!=='sample');
    const rows=src.lanes.map((t,i)=>`<div class="importLane">
      <label><input type="checkbox" data-lane="${i}" ${t.enabled?'checked':''}>
      <span><b>${esc(t.name)}</b><small>${t.notes.length} нот</small></span></label>
      <select aria-label="Инструмент · ${esc(t.name)}" data-instrument="${i}">
        ${choices.map(([id,[name]])=>`<option value="${id}" ${t.engine===id?'selected':''}>${name}</option>`).join('')}
      </select></div>`).join('');
    popup('Импорт MIDI',`<div><h3>${esc(src.name)}</h3>
      <small>${src.bpm} BPM · Тактов ${src.bars} · Сцен ${src.scenes.length}</small></div>`+
      '<p class="hint">Выбери партии и звуки. Дорожки с текстом по умолчанию пропущены. Маркеры разделят песню на сцены.</p>'+
      rows+'<p class="hint">Берём ноты и первый темп. Автоматика, бенды и смены программ останутся в исходнике. Текущий проект можно вернуть отменой.</p>'+
      btn('applyMidi','Открыть как новый проект','primary')+btn('close','Отмена'));
  }catch(err){modal.close();say(err.message)}
  finally{loadingFile=false}
};
function importMidi(){
  if(!midiDraft)return;
  for(const box of $$('[data-lane]'))midiDraft.lanes[+box.dataset.lane].enabled=box.checked;
  for(const menu of $$('[data-instrument]'))midiDraft.lanes[+menu.dataset.instrument].engine=menu.value;
  if(!midiDraft.lanes.some(t=>t.enabled)){
    $('#title').textContent='Выбери хотя бы одну партию';return
  }
  try{
    const {d:project,collisions}=StudioMidi.convert(midiDraft);
    if(collisions){
      midiDraft={project};
      confirmAction('Ноты совпадают','Одинаковые ноты в одной ячейке 1/32 будут объединены. Совпадений · '+collisions,'mergeMidi','Объединить и открыть');
    }else replaceProject(project)
  }catch(err){modal.close();say(err.message)}
}
function send(m){
  if(fallback)fallback.command(structuredClone(m));else node?.port?.postMessage(m);
}
function sendAssets(project){
  const values=[];
  for(const [id,o] of Object.entries(project.assets)){
    const prev=assetCache.get(id);
    const pcm=prev?.raw===o.data?prev.pcm:Studio.decode(o.data);
    assetCache.set(id,{raw:o.data,pcm});values.push([id,pcm]);
  }
  send({type:'assets',values});
}
function sync(assets=false){
  for(const id of solo)if(!byId(id))solo.delete(id);
  for(const id of chosen)if(!byId(id))chosen.delete(id);
  if(!scene())sid=d.scenes[0].id;
  if(!track())tid=d.tracks[0]?.id;
  if(page==='edit'&&!track())page='tracks';
  bar=clamp(bar,0,scene().bars-1);
  if(assets)for(const id of assetCache.keys())if(assetCache.get(id).raw!==d.assets[id]?.data)assetCache.delete(id);
  if(!node&&!fallback)return;
  if(assets)sendAssets(d);
  send({type:'load',doc:StudioAudio.prepare(d)});send({type:'solo',ids:[...solo]});
}
async function audio(){
  if(!ctx)ctx=new AudioContext({latencyHint:'interactive'});
  const resumed=ctx.resume();
  if(!initializing)initializing=(async()=>{
    try{
      await ctx.audioWorklet.addModule('./studio/voices.js');
      await ctx.audioWorklet.addModule('./studio/fx.js');
      await ctx.audioWorklet.addModule('./studio/strip.js');
      await ctx.audioWorklet.addModule('./studio/audio.js');
      node=new AudioWorkletNode(ctx,'brktrk-studio',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2]});
      node.port.onmessage=e=>clock(e.data);
      node.onprocessorerror=()=>{stop();say('Ошибка движка. Перезагрузи страницу.')};
    }catch{
      fallback=new StudioAudio.Engine(ctx.sampleRate,clock);
      node=ctx.createScriptProcessor(1024,0,2);
      node.onaudioprocess=e=>fallback.process(e.outputBuffer.getChannelData(0),e.outputBuffer.getChannelData(1));
      say('Включён резервный режим звука');
    }
    node.connect(ctx.destination);sync(true);
  })();
  await Promise.all([resumed,initializing]);
  if(ctx.state!=='running')throw Error();
}
async function hear(id,p,v=107){
  const t=byId(id);if(!t||playing)return;
  try{
    await audio();
    if(!playing&&byId(id)===t)send({type:'hear',id,scene:sid,note:Studio.note(0,p??t.base,5,v)})
  }catch{say('Не удалось запустить звук')}
}
function stop(){
  const preparing=!!starting;
  const refresh=(page==='scenes'||page==='live')&&(playing||queued);
  ticket++;playing=false;starting=null;queued=null;step=-1;send({type:'stop'});
  if(preparing||refresh)draw();else{dock();paint()}
  outputPaint();
}
async function play(id=sid,first=bar,record=false){
  const local=++ticket;
  starting={id,first,record};
  if(page==='live')draw();else dock();
  try{
    await audio();if(local!==ticket)return;
    ({id,first,record}=starting);starting=null;
    if(!d.scenes.some(s=>s.id===id)){draw();return}
    sid=id;bar=first;queued=null;step=-1;
    send({type:'mode',value:mode});send({type:'quant',value:quant});send({type:'click',value:click});
    if(record)recording=true;
    if(morph)sendMorph();
    playing=true;send({type:'play',id,bar:first,ticket:local,record});draw();
  }catch{
    if(local!==ticket)return;
    starting=null;playing=false;draw();say('Нет звука. Проверь разрешение браузера и перезагрузи страницу.')
  }
}
function timecode(t){return Math.floor(t/60)+':'+pad(t%60)}
function capture(){
  if(starting?.record)return;
  if(recording){send({type:'record',value:false});return}
  if(take){
    popup('Записать новый дубль?','<p>Новая запись заменит предыдущий дубль. Скачай его, если хочешь сохранить.</p>'+
      btn('wav',ico('save')+'Скачать WAV · '+timecode(take.seconds),'primary')+
      pair(btn('close','Отмена'),btn('retake','Заменить дубль','danger')));
    return
  }
  elapsed=0;blocks=[];takeName=d.name;
  if(starting){starting.record=true;draw();return}
  if(!playing)play(sid,0,true);
  else{recording=true;send({type:'record',value:true});draw()}
}
function clock(e){
  if(e.type==='pcm'){
    if(e.bytes.byteLength)blocks.push(e.bytes);
    elapsed=Math.floor(e.frames/e.rate);
    if(e.done){
      recording=false;
      take=blocks.length?{blob:StudioAudio.wav(blocks,e.rate),seconds:elapsed,name:takeName}:null;
      blocks=[];dock();if(page==='live')draw();
      if(take)say('Запись готова. Скачай WAV до перезагрузки.')
    }else if($('#timer'))$('#timer').textContent=timecode(elapsed);
    return
  }
  if(e.ticket===ticket&&SongBrowser.clock(e))return;
  if(idea?.on&&e.ticket===ticket)return ideaClock(e.step);
  if(phrase?.play&&e.ticket===ticket)return phraseClock(e.step);
  if(e.ticket===ticket&&BreakBrowser.playing())return BreakBrowser.clock(e.step);
  if(duet&&duet.on&&e.ticket===ticket)return duetClock(e.step);
  if(!playing||e.ticket!==ticket)return;
  if(page==='mix'||page==='live')outputPaint(e.input,e.level,e.cut);
  if(e.tapId===tid&&page==='edit'&&panel==='fx')paintReduction(e.reduction);
  if(!e.playing){playing=false;outputPaint();queued=null;step=-1;bar=0;if(page==='edit')resetEditor();draw();return}
  if(!d.scenes.some(s=>s.id===e.scene))return;
  const newScene=e.scene!==sid,refresh=newScene||queued!==e.queued;
  lastSlice=e.slice;
  sid=e.scene;step=e.step;queued=e.queued;
  if(refresh){bar=Math.floor(Math.max(0,step)/32);if(newScene&&page==='edit')resetEditor();draw()}
  else paint()
}
function setMode(value){mode=value;send({type:'mode',value})}
function header(){
  $('#head').innerHTML=btn('project',`<span class="mark"></span><span><small>BRKTRK STUDIO</small><strong>${esc(d.name)}</strong></span>`,'brand','Проект · '+d.name)+
    btn('tempo',d.bpm+' <small>BPM</small>','tempo','Темп и свинг')+
    btn('undo',ico('undo'),'ico','Отменить',undos.length?'':'disabled')+
    btn('redo',ico('redo'),'ico','Вернуть правку',redos.length?'':'disabled')+
    btn('project',ico('menu')+'<span id="storageWarning" hidden>!</span>','ico projectMenu','Меню проекта');
  storageStatus();
}
function dock(){
  const active=page==='edit'?editorFrom:page;
  $('nav').innerHTML=[['tracks','Дорожки'],['mix','Микшер'],['play',''],['scenes','Сцены'],['live','Лайв']].map(([k,name])=>
    k==='play'?btn('play',starting?'…':ico(playing?'stop':'play',25),'transport'+(recording?' armed':''),playing?'Стоп':'Играть'):
    btn('page:'+k,ico(k)+name,'nav '+(active===k?'lit':''),'',active===k?'aria-current="page"':'')).join('');
}
function barsLabel(n){
  const suffix=n%100>=11&&n%100<=14?'ов':n%10===1?'':n%10>=2&&n%10<=4?'а':'ов';
  return n+' такт'+suffix;
}
function loopButton(compact=false){
  const loop=mode!=='song';
  return btn('loop',(compact?ico('loop',16):'')+(loop?'Повтор сцены':'По порядку'),
    loop?'on':'soft',loop?'Повтор сцены · играть по порядку':'По порядку · включить повтор сцены',
    'aria-pressed="'+loop+'"');
}
function soloStatus(){
  if(!solo.size||page==='mix')return '';
  const names=d.tracks.filter(t=>solo.has(t.id)).map(t=>t.name);
  return '<div class="row soloStatus"><small>Соло · '+esc(names.join(', '))+'</small>'+
    btn('clearSolo','Сбросить соло','soft')+'</div>';
}
function sceneStrip(){
  const s=scene();
  return `<div class="row strip">
    ${btn('jump','<b>'+esc(s.name)+'</b>'+ico('down',15),'bare grow','Выбрать сцену · '+s.name)}
    ${btn('length',barsLabel(s.bars),'soft','Длина сцены · '+barsLabel(s.bars))}
    ${loopButton(true)}
    ${ib('start','start','Играть с начала проекта')}
  </div>`
}
function map(t){
  const s=scene(),c=Studio.read(s,t.id),length=Studio.cycle(s,t.id),total=s.bars*32;
  const list=c.notes.filter(n=>n[0]<length);
  let min=127,max=0;
  for(const n of list){min=Math.min(min,n[1]);max=Math.max(max,n[1])}
  const summary=new Map();
  // Compact long arrangements to a pixel envelope rather than adding a DOM
  // element for every repeated note on every track.
  const passes=Math.min(Math.ceil(total/length),320);
  for(let j=0;j<passes;j++)for(const n of list){
    const at=n[0]+Math.floor(j*Math.ceil(total/length)/passes)*length;if(at>=total)break;
    const x=Math.floor(at/total*320),y=max===min?15:28-Math.round((n[1]-min)*24/(max-min));
    summary.set(x*40+y,`M${x} ${y}h${Math.max(2,Math.min(length-n[0],n[2])*320/total-1).toFixed(1)}`);
  }
  return `<svg viewBox="0 0 320 34" preserveAspectRatio="none" aria-hidden="true"><path d="${[...summary.values()].join(' ')}" stroke="currentColor" stroke-width="3.5" fill="none"/></svg>`
}
function lane(t){
  const c=Studio.read(scene(),t.id),isSelected=chosen.has(t.id);
  return `<div class="lane ${audible(t)?'':'off'} ${isSelected?'selected':''}" style="--c:${color(t)}" data-track="${t.id}">
  ${btn((selecting?'mark:':'edit:')+t.id,`<span class="identity"><b>${esc(t.name)}</b><small>${c.silent?'Без звука · ':''}${activeLines(c)?ico('curve',14):''}${esc(sub(t))}${c.length?' · '+c.length/2+' ш.':''}</small></span>
    <span class="pattern" style="--bars:${Math.min(scene().bars,8)}">${map(t)}</span>`,'laneOpen',(selecting?'Выбрать ':'Редактировать ')+t.name)}
  ${selecting?ib('mark:'+t.id,isSelected?'check':'select','Выбрать · '+t.name,isSelected?'lit':''):
    ib('mute:'+t.id,audible(t)?'speaker':'mute',(audible(t)?'Выключить ':'Включить ')+t.name)}
  </div>`
}
function drawList(){
  const list=matching();
  $('#lanes').innerHTML=(list.length?list.map(page==='mix'?mixerRow:lane).join(''):
    filter?'<p class="empty">Совпадений нет</p>':'<div class="empty">'+ico('tracks',36)+'<h2>Первая партия</h2><p>Выбери инструмент и поставь ноты на сетке.</p>'+btn('add','Создать дорожку','primary')+'</div>')+
    (list.length&&page==='tracks'?'<div class="rail"><i id="needle"></i></div>':'');
  bindReadouts();paint();
}
function toolbar(){
  const compose=page==='tracks'&&!selecting;
  return `<div class="trackTools"><div class="row tools">
    ${btn('add',ico('plus',16)+'Дорожка','primary','Добавить дорожку')}
    ${compose?btn('breaks:open','Брейки','bankOpen','Банк брейков')+btn('duo','Бас и ударные','duoLaunch'):''}
    ${ib('filter','find','Поиск дорожек',filter?'lit':'')}
    ${btn('select',selecting?'Готово':ico('select',17)+'<span>Выбрать</span>',selecting?'on':'soft pickTracks',
      selecting?'Завершить выбор':'Выбрать дорожки','aria-pressed="'+selecting+'"')}
  </div>
  <div id="search" ${filter?'':'hidden'}><input placeholder="Название или инструмент" aria-label="Поиск дорожек" value="${esc(filter)}" id="filter"></div>
  ${selecting?`<div class="row group">${btn('all','Все видимые','soft')+btn('batch','Действия · '+chosen.size,'on','',''+(chosen.size?'':'disabled'))}</div>`:''}</div>`
}
function arrange(){
  return `<section class="surface">${sceneStrip()+toolbar()}<div id="lanes"></div>
    ${d.tracks.length?'<p class="hint">Нажми на дорожку для правки. По рисунку можно сразу открыть нужный такт.</p>':''}</section>`
}
// Output processing belongs to the whole project. The dialog stays open
// while cueing, stopping or starting the transport.
const outputMode={limit:'Лимитер',soft:'Мягкий',off:'Прямой'};
const outputSettings=()=>d.master||FX.master('soft');
const peakDB=v=>v>1e-4?(v>1?'+':'')+(20*Math.log10(v)).toFixed(1)+' дБ':'−∞';
function outputButton(){
  return btn('master','<b>Мастер</b><small>'+outputMode[outputSettings().mode]+'</small>'+
    '<span class="outScale"><i id="mainPeak"></i></span><output id="mainDb">−∞</output>'+ico('right',16),
    'masterBtn','Мастер · '+outputMode[outputSettings().mode]);
}
function outputPopup(){
  const m=outputSettings(),active=m.mode==='limit';
  const levels=['Вход','Выход',...(active?['Сжатие']:[])].map((name,i)=>
    '<div class="outLine"><small>'+name+'</small><span class="outScale"><i id="outBar'+i+'"></i></span>'+
    '<output id="outDb'+i+'">'+(i===2?'0 дБ':'−∞')+'</output></div>').join('');
  const fields=Object.entries(FX.masterFields).map(([key,[name,low,high,step,fmt]])=>
    active||key==='gain'?slider(key,m[key],low,high,name,'master',step,fmt(m[key])):'').join('');
  const hint=active?'Опускай порог, чтобы сделать тихие звуки громче. Следи за сжатием. Потолок ограничивает пики отсчётов, возврат задаёт время восстановления.':
    m.mode==='off'?'Выход без обработки. Если вход превышает 0 дБ, пики обрезаются. Убавь вход.':
    'Плавное насыщение прежних версий Studio. Вход 0 дБ сохраняет исходные настройки выхода.';
  popup('Мастер · весь проект','<div class="masterModes">'+Object.entries(outputMode).map(([k,v])=>
    btn('master:mode:'+k,v,m.mode===k?'on':'soft','','aria-pressed="'+(m.mode===k)+'"')).join('')+'</div>'+
    '<div class="masterMeter">'+levels+'</div><div class="masterFaders">'+fields+'</div>'+
    '<small>'+hint+' Настройки действуют и на запись WAV.</small>'+
    pair(btn('master:play','Слушать','primary','','id="masterPlay"'),btn('master:reset','Сбросить','soft')));
  outputPaint();
}
function outputPaint(input=0,level=0,cut=0){
  const progress=(el,v)=>{if(el)el.style.width=clamp(100+50*Math.log10(Math.max(.01,v)),0,100)+'%'};
  const meter=$('#mainPeak');
  if(meter){
    progress(meter,level);
    $('#mainDb').textContent=peakDB(level);
    meter.classList.toggle('hot',level>=.99999);
  }
  if(!modal.open||!$('#masterPlay'))return;
  const playText=playing||starting?'Стоп':'Слушать';
  if($('#masterPlay').textContent!==playText)$('#masterPlay').textContent=playText;
  for(const [i,v] of [input,level,cut].entries()){
    const el=$('#outBar'+i);
    if(!el)continue;
    const db=-20*Math.log10(Math.max(1e-5,1-Math.min(1,v)));
    if(i===2)el.style.width=Math.min(100,db*100/18)+'%';
    else progress(el,v);
    el.classList.toggle('hot',i===2||v>=.99999);
    $('#outDb'+i).textContent=i===2?(db>.05?'−'+db.toFixed(1)+' дБ':'0 дБ'):peakDB(v);
  }
}
async function outputAction(id,key){
  if(id==='play'){
    if(playing||starting)stop();else await play(sid,0);
    outputPaint();return;
  }
  if(id==='mode'&&key!==outputSettings().mode)change(()=>{d.master={...outputSettings(),mode:key}});
  if(id==='reset')change(()=>{d.master=FX.master(outputSettings().mode)});
  outputPopup();
}

function mixView(){
  return `<section class="surface"><div class="row"><h2>Микшер</h2>${btn('clearSolo','Сбросить соло','soft','',solo.size?'':'disabled')}</div>${outputButton()+toolbar()}<div id="lanes"></div></section>`
}
function mixerRow(t){
  const c=Studio.read(scene(),t.id);
  return `<div data-track="${t.id}" class="mixerRow ${chosen.has(t.id)?'selected':''}" style="--c:${color(t)}">
    <div class="row">${btn((selecting?'mark:':'edit:')+t.id,esc(t.name),'bare grow',(selecting?'Выбрать · ':'Редактировать · ')+t.name)}
    ${btn('fx:'+t.id,'Эффекты',activeLines(c)?'on':'soft','Эффекты · '+t.name)+btn('solo:'+t.id,'Соло',solo.has(t.id)?'on':'soft','Соло · '+t.name,'aria-pressed="'+solo.has(t.id)+'"')+
      ib('mute:'+t.id,audible(t)?'speaker':'mute',(audible(t)?'Выключить ':'Включить ')+t.name,audible(t)?'':'danger')}</div>
    ${c.lanes?.gain?.on?laneControl(t,'gain',FX.targets(t).get('gain')):slider('gain',t.gain,0,125,'Уровень',t.id)}</div>`
}
function sceneView(live){
  const current=scene(),i=d.scenes.indexOf(current);
  return `<section class="surface"><div class="row top">
    <h2>${live?'Лайв':'Порядок сцен'}</h2>
    ${live?loopButton():btn('newScene',ico('plus')+'Сцена','primary','Создать сцену')}
    </div>
    ${live?`<div class="stage">
      <div class="row"><b>${esc(current.name)}</b><small id="position"></small></div>
      <progress id="progress" max="${current.bars*32}" value="0"></progress>
      <div class="row queue">${queued?'<b>Далее · '+esc(d.scenes.find(s=>s.id===queued)?.name)+'</b>'+btn('cancel','Отмена','soft'):
        '<span>Смена сцены</span>'+btn('quant',quant==='bar'?'Со следующего такта':'В конце сцены','soft')}</div>
    </div>
    <div class="row recBar">
      ${btn('record',starting?.record?'Подготовка…':recording?'■ <span id="timer">'+timecode(elapsed)+'</span>':take?'● Новый дубль':'● Запись WAV',recording?'danger':'soft',recording?'Остановить запись WAV':'')}
      ${take?btn('wav','Скачать WAV','on'):''}${btn('liveMix','Каналы','soft','Включить или выключить дорожки')}
    </div>${outputButton()+livePads()}`:pair(btn('start',ico('play')+'С начала','soft'),btn('form:open','Развить рифф','on','Развить рифф · '+current.name))}
    ${live?'<small class="liveHint">'+(recording?(click?'Пишется выход вместе с метрономом.':'Пишется выход без метронома.'):take?'Дубль «'+esc(take.name)+'» · '+timecode(take.seconds)+' · скачай до перезагрузки':'Запись WAV · до 5 минут. Включённый метроном тоже запишется.')+'</small>':
      '<small class="scopeHint">Развить рифф в сцене «'+esc(current.name)+'». Чтобы сменить сцену, нажми на её название.</small>'}
    <div class="${live?'pads':'order'}">
    ${d.scenes.map((s,j)=>{
      const card=`<span><b>${esc(s.name)}</b><small>${pad(j+1)} · ${barsLabel(s.bars)}${s.id===queued?' · в очереди':i===j&&playing?' · играет':''}</small></span>`;
      if(live)return btn('launch:'+s.id,card,'pad '+(j===i?'current ':'')+(s.id===queued?'pending':''),'','style="--c:'+palette[(j+1)%palette.length]+'"');
      const run=i===j&&playing;
      return `<div class="row scene ${j===i?'here':''}">${btn('go:'+s.id,card,'bare grow','Открыть дорожки · '+s.name)+ib(run?'stopScene':'playScene:'+s.id,run?'stop':'play',(run?'Остановить ':'Играть ')+s.name)+ib('copyScene:'+s.id,'copy','Копия '+s.name)+ib('menuScene:'+s.id,'more','Изменить '+s.name)}</div>`
    }).join('')}</div></section>`
}
function liveMix(){
  popup('Включить или выключить',d.tracks.map(t=>btn('toggleLive:'+t.id,ico(audible(t)?'speaker':'mute')+esc(t.name),audible(t)?'on':'soft')).join('')+
    btn('close','Готово','primary'))
}
function shortcuts(){
  const s=scene();
  return `<section class="surface aside"><div class="row"><h3>${esc(s.name)}</h3>${ib('menuScene:'+s.id,'more','Правка сцены')}</div>
   ${pair(btn('copyScene:'+sid,'Копия сцены'),btn('newScene','Новая сцена'))}
   ${pair(btn('tempo','Темп и свинг'),btn('click','Метроном',click?'on':''))}
   <p class="hint">${page==='live'?'Нажми на пэд сцены для запуска. Повторное нажатие на ожидающую сцену отменяет переход.':'Копия сцены сохраняет партии. В новой сцене те же инструменты, но партии пустые.'}</p></section>`
}
function paint(){
  const p=Math.max(0,step);
  if($('#needle'))$('#needle').style.left=(playing?p/(scene().bars*32)*100:0)+'%';
  if($('#position')){
    $('#position').textContent=playing?'Такт '+(Math.floor(p/32)+1)+' / '+scene().bars:starting?'Запуск…':'Остановлено';
    $('#progress').value=playing?p:0
  }
  if(!playing&&page==='edit'&&panel==='fx')paintReduction(0);
  if(page==='edit'&&panel==='part')paintPart();
  if(motion)motionClock();
  if(readouts.length)updateReadouts();
  if(page==='edit'&&panel==='sound')paintSound();
  if(morph)morphClock();
  if(page==='live'&&livePlayer||page==='edit'&&sliced())paintPads();
}
function draw(){
  if(padGesture)finishPad();
  header();dock();
  const resume=rehearsal?.state.d===d&&rehearsal.state.sid===sid&&!selecting&&page!=='edit';
  $('#work').innerHTML=(resume?btn('duo:recall','Продолжить подбор · вернуть варианты','soft full'):'')+soloStatus()+(page==='tracks'?arrange():page==='mix'?mixView():page==='edit'?editor():sceneView(page==='live'));
  $('#side').innerHTML=page==='edit'?editorTools():shortcuts();
  if(node||fallback)send({type:'watch',id:page==='edit'&&(panel==='fx'||sliced())?tid:page==='live'?livePlayer?.id:null});
  if($('#lanes'))drawList();else bindReadouts();
  // Keep a pad swipe from swallowing the next tap as an inertial scroll.
  const xy=$('#soundPad');
  if(xy)xy.addEventListener('touchstart',e=>{if(e.cancelable)e.preventDefault()},{passive:false});
  const grid=$('#gridScroll');
  if(grid){
    if(gridTop===null){
      const key=grid.querySelector('[data-do="key:'+(selectedNote()?.[1]??track().base)+'"]');
      gridTop=key?Math.max(0,key.getBoundingClientRect().top-grid.getBoundingClientRect().top-grid.clientHeight*.45):0;
    }
    grid.scrollTop=gridTop;
  }
  paint();
}

function showProject(){
  popup(d.name,'<small id="storageStatus" role="status"></small>'+
    btn('save',ico('save')+'Скачать проект · .brks','primary')+
    pair(btn('open','Открыть .brks'),btn('blank','Новый проект'))+
    pair(btn('rename:project',ico('pen',16)+'Переименовать','soft'),btn('example','Демо-песни','soft'))+
    '<p class="hint">В браузере хранится один проект. Файл .brks включает сэмплы и настройки.</p>'+
    '<h3>Аудио и MIDI</h3>'+
    (take?btn('wav','Скачать WAV · '+esc(take.name)+' · '+timecode(take.seconds),'on'):'')+
    btn('page:live',(recording?'К записи WAV':'Запись WAV в «Лайве»')+ico('right',16))+
    pair(btn('loadMidi','Импорт MIDI'),btn('saveMidi','Скачать MIDI'))+
    '<small>Файлы .brktrk открываются в классическом трекере.</small>'+
    '<div class="projectLinks"><a href="./index.html">Классический трекер</a>'+
    '<a href="https://github.com/myldy20/BRKTRK/blob/main/docs/STUDIO_RU.md" target="_blank" rel="noopener">Инструкция</a>'+
    '<a href="https://github.com/myldy20/BRKTRK" target="_blank" rel="noopener">Исходный код</a></div>');
  storageStatus()
}
function jump(){
  popup('Сцены',d.scenes.map(s=>btn('go:'+s.id,esc(s.name)+' · '+barsLabel(s.bars),s.id===sid?'on':'')).join('')+btn('newScene','Создать сцену','primary'))
}
function go(id){
  const run=playing||starting;if(run)stop();
  sid=id;bar=0;page='tracks';selecting=false;filter='';chosen.clear();modal.close();draw();
  if(run)play(id,0);
  window.scrollTo(0,0)
}
function rename(type,id){
  const obj=type==='project'?d:type==='scene'?d.scenes.find(s=>s.id===id):byId(id);
  const back=type==='project'?'project':type==='scene'?'menuScene:'+id:'trackMenu';
  popup('Переименовать',`<form id="rename"><input aria-label="Название" maxlength="32" required value="${esc(obj.name)}">
    <button class="primary" type="submit">Сохранить</button></form>`,back);
  const input=$('#rename input');input.focus();input.select();
  $('#rename').onsubmit=e=>{
    e.preventDefault();const name=input.value.trim();if(!name){say('Введи название');input.focus();return}
    modal.close();change(()=>{obj.name=name});
  }
}
function showLength(){
  popup('Длина сцены',`<form id="length"><input type="number" aria-label="Такты" inputmode="numeric" min="1" max="64" required value="${scene().bars}">
    <button class="primary">Применить</button></form>
    <p class="hint">От 1 до 64 тактов. Укороченная часть сохраняется. Увеличь длину, чтобы вернуть её.</p>`);
  $('#length').onsubmit=e=>{
    e.preventDefault();const len=+$('#length input').value;
    modal.close();stop();change(()=>Studio.changeBars(scene(),len));resetEditor();draw();
  }
}
function sceneMenu(id){
  const s=d.scenes.find(s=>s.id===id),i=d.scenes.indexOf(s);
  popup(s.name,btn('rename:scene:'+id,'Переименовать')+pair(btn('earlier:'+id,'Выше','','',i?'':'disabled'),btn('later:'+id,'Ниже','','',i<d.scenes.length-1?'':'disabled'))+
    btn('copyScene:'+id,'Дублировать')+btn('deleteScene:'+id,'Удалить сцену','danger','',d.scenes.length>1?'':'disabled'));
}
function batch(){
  popup('Выбрано дорожек · '+chosen.size,
    pair(btn('many:dup','Дублировать'),btn('many:solo','Соло группы'))+
    pair(btn('many:up','Поднять'),btn('many:down','Опустить'))+
    pair(btn('many:mute','Выключить'),btn('many:unmute','Включить'))+
    pair(btn('many:quiet','Тише −10'),btn('many:loud','Громче +10'))+
    pair(btn('many:lower','На полтона ниже'),btn('many:raise','На полтона выше'))+
    '<p class="hint">Высота меняется во всех сценах. Ударные и партии слайсов останутся как есть.</p>'+
    btn('deleteMany','Удалить выбранные','danger'))
}
function many(cmd,ids){
  modal.close();
  if(cmd==='solo'){
    solo=new Set(ids);send({type:'solo',ids:[...solo]});draw();return;
  }
  change(()=>{
    if(cmd==='dup'){
      const next=Studio.duplicate(d,ids);filter='';
      if(selecting)chosen=new Set(next);
      else {tid=next[0];resetEditor()}
    }else if(cmd==='delete'){
      Studio.remove(d,ids);chosen.clear();selecting=false;
      if(ids.has(tid)){page='tracks';tid=d.tracks[0]?.id;filter=''}
    }else if(cmd==='up'||cmd==='down')Studio.move(d.tracks,ids,cmd==='up'?-1:1);
    else for(const t of d.tracks)if(ids.has(t.id)){
      if(cmd==='mute'||cmd==='unmute'){solo.clear();t.mute=cmd==='mute'}
      if(cmd==='loud'||cmd==='quiet')t.gain=clamp(t.gain+(cmd==='quiet'?-10:10),0,125);
      if((cmd==='lower'||cmd==='raise')&&t.engine!=='kit'){
        for(const s of d.scenes)if(!s.clips[t.id]?.slices)for(const n of Studio.read(s,t.id).notes){
          const next=n[1]+(cmd==='lower'?-1:1);
          if(next<0||next>127)throw Error('За пределами MIDI. Высота сохранена.');
          n[1]=next
        }
      }
    }
  },cmd==='delete');
}
function showTempo(){
  popup('Темп и свинг',slider('bpm',d.bpm,50,240,'BPM','project')+slider('swing',d.swing,0,45,'Свинг, %','project')+
    btn('click','Метроном',click?'on':'')+'<p class="hint">Свинг задерживает каждую вторую шестнадцатую. Для отдельной партии его можно задать в редакторе.</p>')
}
function navigate(value){
  if(mode==='bar')setMode('loop');
  if(value==='live'&&page!=='live')setMode('loop');
  if(page==='live'&&value!=='live')send({type:'cue',id:null});
  const back=page==='edit'&&value===editorFrom;
  if(!back||!matching().includes(track()))filter='';
  page=value;selecting=false;chosen.clear();bar=0;modal.close();draw();window.scrollTo(0,back?returnScroll:0);
  if(back){
    const row=document.querySelector('[data-track="'+tid+'"]');
    if(row){
      const r=row.getBoundingClientRect();
      if(r.top<$('.trackTools').getBoundingClientRect().bottom||r.bottom>$('footer').getBoundingClientRect().top)
        row.scrollIntoView({block:'center'});
      row.querySelector('button')?.focus({preventScroll:true})
    }
  }
}
function action(cmd,id,arg,el,e){
  if(cmd==='phrase')return phraseAction(id,arg);
  if(cmd==='close'&&phrase)return endPhrase(false);
  if(cmd==='form')return formAction(id,arg);
  if(cmd==='master')return outputAction(id,arg);
  if(cmd==='pin')return pinAction(id,arg);
  if(cmd==='riff')return riffAction(id,arg);
  if(cmd==='idea')return ideaAction(id);
  if(cmd==='close'&&idea)return endIdea(false);
  if(cmd==='duo')return duetAction(id,arg);
  if(cmd==='close'&&duet)return endDuet(false);
  if(cmd.startsWith('fx')&&cmd!=='fx')return fxPanel(cmd,id,arg);
  if(cmd==='laneEdit'){
    if(page==='mix')enter(id,Math.floor(Math.max(0,step)/32),'fx');
    return openMotion(arg)
  }
  if(cmd==='motion')return openMotion(id);
  if(cmd==='line')return motionAction(id);
  if(cmd==='close'&&motion)return endMotion(false);
  if(cmd==='close'&&morph)return endMorph(false);
  if(cmd==='slice')return sliceAction(id);
  if(cmd==='cut')return cutAction(id,arg);
  if(cmd==='remix')return remix(id);
  if(cmd==='takePads')return takePads(id);
  if(cmd==='pad')return padAction(id,+arg);
  if(cmd==='perform')return performance(id,arg);
  const ids=new Set([tid]);
  switch(cmd){
    case 'project':showProject();break;
    case 'close':SongBrowser.halt();if(!BreakBrowser.close())modal.close();break;
    case 'save':download();break;
    case 'record':capture();break;
    case 'retake':modal.close();take=null;capture();break;
    case 'wav':if(take){download(take.blob,'-Live.wav',take.name);take.requested=true}break;
    case 'liveMix':liveMix();break;
    case 'toggleLive':{
      const pos=modal.scrollTop;action('mute',id);liveMix();modal.scrollTop=pos;break
    }
    case 'loadMidi':$('#midiFile').click();break;
    case 'applyMidi':importMidi();break;
    case 'mergeMidi':if(midiDraft?.project)replaceProject(midiDraft.project);break;
    case 'saveMidi':
      try{download(StudioMidi.encode(d),'.mid')}
      catch(err){modal.close();say(err.message)}
      break;
    case 'open':$('#projectFile').click();break;
    case 'example':SongBrowser.show();break;
    case 'demo':SongBrowser.action(id,arg);break;
    case 'blank':
      confirmAction('Создать новый проект?','Текущий проект заменится. Чтобы сохранить его файлом, вернись в меню и нажми «Скачать проект».','replace:blank','Создать проект','project');break;
    case 'replace':replaceProject(Studio.project());break;
    case 'undo':case 'redo':modal.close();undo(cmd==='redo');break;
    case 'page':navigate(id);break;
    case 'play':if(starting||playing)stop();else play(sid,page==='edit'?bar:0);break;
    case 'start':stop();setMode('song');bar=0;play(d.scenes[0].id,0);break;
    case 'loop':setMode(mode==='song'?'loop':'song');draw();break;
    case 'quant':quant=quant==='bar'?'end':'bar';send({type:'quant',value:quant});draw();break;
    case 'launch':
      // Until the audio clock starts, the pad selects the opening scene.
      // Keep the same user gesture and any pending recording request.
      if(starting){
        starting.id=sid=id;starting.first=bar=0;draw();
      }else if(!playing)play(id,0);
      else send({type:'cue',id:queued===id?null:id});
      break;
    case 'cancel':send({type:'cue',id:null});break;
    case 'playScene':stop();setMode('loop');play(id,0);break;
    case 'stopScene':stop();break;
    case 'tempo':showTempo();break;
    case 'click':click=!click;send({type:'click',value:click});if(modal.open)showTempo();draw();break;
    case 'jump':jump();break;
    case 'go':go(id);break;
    case 'length':showLength();break;
    case 'rename':rename(id,arg);break;
    case 'menuScene':sceneMenu(id);break;
    case 'newScene':case 'copyScene':
      stop();modal.close();change(()=>{
        const src=d.scenes.find(s=>s.id===id);
        sid=Studio.addScene(d,src).id;bar=0;
      });
      if(page!=='scenes')navigate('tracks');
      say(cmd==='newScene'?'Новая сцена · те же инструменты':'Независимая копия сцены');break;
    case 'earlier':case 'later':modal.close();change(()=>Studio.move(d.scenes,new Set([id]),cmd==='earlier'?-1:1));break;
    case 'deleteScene':confirmAction('Удалить сцену «'+d.scenes.find(s=>s.id===id).name+'»?','Партии в остальных сценах сохранятся.','dropScene:'+id,'Удалить сцену','menuScene:'+id);break;
    case 'dropScene':if(d.scenes.length>1){
      stop();modal.close();change(()=>{d.scenes=d.scenes.filter(s=>s.id!==id);bar=0})
    }break;
    case 'add':chooseEngine(false);break;
    case 'breaks':return BreakBrowser.action(id,arg);
    case 'filter':{
      const el=$('#search');el.hidden=!el.hidden;
      if(!el.hidden)$('#filter').focus();else{filter='';draw()}
      break
    }
    case 'select':chosen.clear();selecting=!selecting;draw();break;
    case 'mark':if(chosen.has(id))chosen.delete(id);else chosen.add(id);draw();break;
    case 'all':for(const t of matching())chosen.add(t.id);draw();break;
    case 'batch':batch();break;
    case 'many':many(id,new Set(chosen));break;
    case 'one':many(id,ids);if(id==='dup')say('Создана копия дорожки');break;
    case 'deleteMany':case 'deleteOne':{
      const size=cmd==='deleteOne'?1:chosen.size;
      confirmAction(cmd==='deleteOne'?'Удалить дорожку «'+track().name+'»?':'Удалить выбранные дорожки ('+size+')?',
        'Партии исчезнут во всех сценах. Действие можно отменить.',
        cmd==='deleteOne'?'one:delete':'many:delete','Удалить',cmd==='deleteOne'?'trackMenu':'batch');break
    }
    case 'silent':modal.close();change(()=>{
      const c=Studio.clip(scene(),tid);
      if(c.silent)delete c.silent;else c.silent=true;
    });break;
    case 'mute':change(()=>{
      const t=byId(id),on=audible(t);solo.clear();t.mute=on;
      if(!on&&scene().clips[id]?.silent)delete scene().clips[id].silent;
    });break;
    case 'solo':if(scene().clips[id]?.silent){say('Партия выключена в этой сцене');return}if(solo.has(id))solo.delete(id);else solo.add(id);send({type:'solo',ids:[...solo]});draw();break;
    case 'clearSolo':solo.clear();send({type:'solo',ids:[]});draw();break;
    case 'edit':case 'fx':{
      const pattern=el.querySelector('.pattern')?.getBoundingClientRect();
      const at=pattern&&e.clientX>=pattern.left&&e.clientX<pattern.right?
        Math.floor((e.clientX-pattern.left)*scene().bars/pattern.width):Math.floor(Math.max(0,step)/32);
      enter(id,at,cmd==='fx'?'fx':'part');break
    }
    default:editAction(cmd,id,arg)
  }
}
document.addEventListener('click',e=>{
  const el=e.target.closest('button[data-do]');if(!el||el.disabled||loadingFile)return;
  if($('#gridScroll'))gridTop=$('#gridScroll').scrollTop;
  const [cmd,id,arg]=el.dataset.do.split(':');
  if(cmd==='perform'&&id==='hit'&&e.detail>0&&window.PointerEvent)return;
  action(cmd,id,arg,el,e);
});
document.addEventListener('keydown',e=>{
  if(e.repeat||e.defaultPrevented||modal.open||loadingFile||e.isComposing)return;
  if(e.key==='Escape'&&selecting){action('select');return}
  if(e.key==='Escape'&&$('#search')&&!$('#search').hidden){action('filter');return}
  if(e.target.closest?.('input,select,textarea,[contenteditable]'))return;
  writeShortcut(e);
  if(e.code==='Space'&&!e.target.closest?.('button,a,summary')){e.preventDefault();action('play')}
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&(e.code==='KeyZ'||e.code==='KeyY')){
    e.preventDefault();undo(e.shiftKey||e.code==='KeyY')
  }
  if(e.key==='Escape'&&page==='edit')navigate(editorFrom);
});
