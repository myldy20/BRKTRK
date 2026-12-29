// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// One immutable audio asset, independently editable pad maps in each scene.
// The cutter owns its preview until Apply. Closing it never writes a project.
const Chop=StudioSlices;
let cutting=null,cutVoice=null,cutPlayback=0;
let sliceCursor=0,padIndex=0,writing=false,lastSlice=null,livePlayer=null,swapping=false;
const sliced=()=>current().slices;
const sliceTitle=i=>'Слайс '+pad(i+1);
const partHit=()=>current().notes.find(n=>n[0]===sliceCursor);
function resetPads(){
  sliceCursor=selectedNote()?.[0]??bar*32;
  padIndex=sliced()&&selectedNote()?selectedNote()[1]-60:0;
  writing=false;lastSlice=null;swapping=false;
}
function pcmFor(t){
  const raw=d.assets[t.asset].data;
  let found=assetCache.get(t.asset);
  if(found?.raw!==raw){
    found={raw,pcm:Studio.decode(raw)};
    assetCache.set(t.asset,found);
  }
  return found.pcm;
}
const waves=new WeakMap();
function trace(data){
  if(!waves.has(data)){
    let line='';
    for(let i=0;i<540;i++){
      const start=Math.floor(i*data.length/540),end=Math.min(data.length,Math.max(start+1,Math.floor((i+1)*data.length/540)));
      let lo=0,hi=0;
      for(let x=start;x<end;x++){
        hi=Math.max(hi,data[x]);lo=Math.min(lo,data[x]);
      }
      const y=x=>50-Math.round(Math.sign(x)*Math.sqrt(Math.abs(x))*44);
      line+='M'+i+' '+y(hi)+'V'+(y(lo)+1);
    }
    waves.set(data,line);
  }
  return waves.get(data);
}
function waveform(pcm,cuts,index,editable=false){
  const pos=x=>x*540/pcm.length;
  const start=pos(cuts[index]),width=pos(cuts[index+1])-start;
  const lines=cuts.map((x,i)=>'<path d="M'+pos(x)+' 0v100" stroke="'+(i===index?'#fff':'#b5c2d180')+'" vector-effect="non-scaling-stroke"/>').join('');
  return `<svg class="waveView" viewBox="0 0 540 100" preserveAspectRatio="none" aria-hidden="true">
    <path d="${trace(pcm)}" stroke="currentColor" stroke-width="1.15"/>
    <rect class="waveArea" x="${start}" width="${width}" height="100"/>
    ${lines}${editable?'<path d="M'+start+' 0h14l-14 15z" fill="white"/>':''}</svg>`;
}
function openCuts(bounce){
  if(recording||starting?.record){say('Сначала заверши запись WAV');return}
  if(playing||starting)stop();
  send({type:'stop'});
  const t=track(),s=scene();
  try{
    const source=bounce?Chop.capture(d,s,t,bar):null;
    const pcm=source?.pcm??pcmFor(t),prior=!bounce&&sliced();
    const from=prior?prior.cuts[0]:bounce?0:Math.floor(t.params.start*pcm.length);
    const to=prior?prior.cuts.at(-1):bounce?pcm.length:Math.ceil(t.params.end*pcm.length);
    const sensitivity=60;
    const bars=bounce?1:clamp(Math.round((to-from)/Chop.rate*d.bpm/240),1,8);
    const map=prior?copy(prior):Chop.make(Chop.detect(pcm,from,to,sensitivity),bars);
    const reverse=!bounce&&t.params.reverse>.5;
    cutting={pcm,source,from,to,map,reverse,index:0,sensitivity,mode:prior?'manual':'auto',prior,changed:false,adding:false};
    popup(bounce?'Снять такт '+(bar+1):'Нарезка · '+s.name,'<div id="cutDraft"></div>');
    renderCuts();
  }catch(err){modal.close();say(err.message)}
}
function renderCuts(){
  const {pcm,map,source,sensitivity,prior,mode,adding,index,changed}=cutting;
  const n=map.pads.length,start=map.cuts[index],end=map.cuts[index+1];
  const crowded=Chop.pattern(map).some((note,i)=>Math.abs(note[0]*60+note[6]-
    (map.cuts[i]-map.cuts[0])*map.bars*1920/(map.cuts[n]-map.cuts[0]))>.51);
  const hasNotes=!!current().notes.length;
  const status=source?'Создам копию сцены. В ней этот такт будет играть по кругу вместо исходной дорожки.':
    (hasNotes?'Сборка заменит ноты только в этой сцене. ':'')+
    (map.bars>scene().bars?'Сцена вырастет до '+map.bars+' т.':'Остальные сцены сохранят свои партии.');
  const choices=[['auto','Удары'],...[4,8,16,32].map(n=>[n,String(n)])];
  $('#cutDraft').innerHTML=`
    <div class="row"><b>Слайсы · ${n}</b><small>${((map.cuts[n]-map.cuts[0])/Chop.rate).toFixed(3)} с${Chop.bpm(map)<=320?' · ≈ '+Math.round(Chop.bpm(map))+' BPM':''}</small></div>
    <div class="cutModes">${choices.map(([k,v])=>btn('cut:mode:'+k,v,mode==k?'on':'soft',k==='auto'?'Найти удары':'Нарезать поровну · '+v)).join('')}</div>
    ${mode==='auto'?'<label class="sense">Чувствительность<input type="range" id="sensitivity" min="0" max="100" value="'+sensitivity+'"><output>'+sensitivity+'</output></label>':''}
    <div id="cutWave" class="${adding?'adding':''}">${waveform(pcm,map.cuts,index,true)}</div>
    <small id="cutHint">${adding?'Коснись волны в месте нового разреза.':'Коснись для прослушивания. Потяни границу слайса.'}</small>
    <div class="row cutSelect">
      ${btn('cut:prev',ico('left'),'ico','Предыдущий слайс',index?'':'disabled')}
      ${btn('cut:listen',ico('play',16)+sliceTitle(index)+' · '+Math.round((end-start)/24)+' мс','grow','Послушать слайс')}
      ${btn('cut:next',ico('right'),'ico','Следующий слайс',index<n-1?'':'disabled')}
    </div>
    <div class="row cutSelect">
      ${btn('cut:minus','−1 мс','soft','Раньше на 1 мс',index?'':'disabled')+btn('cut:plus','+1 мс','soft','Позже на 1 мс',index?'':'disabled')}
      ${btn('cut:add',adding?'Отмена':'+ Метка',adding?'on grow':'grow soft','Добавить метку',n<Chop.limit?'':'disabled')}
      ${btn('cut:remove',ico('bin'),'ico danger','Убрать начало слайса',index?'':'disabled')}
    </div>
    ${source?'':option('cutBars',map.bars,'В петле',range(8).map(i=>[i+1,(i+1)+' т.']))}
    <div class="pair">${btn('cut:sync','В темп',map.sync?'on':'soft')+btn('cut:choke','Обрыв хвоста',map.choke?'on':'soft')}</div>
    <small>${map.sync?'Скорость ×'+(d.bpm/Chop.bpm(map)).toFixed(2)+'. Высота меняется вместе с BPM.':'Удары следуют темпу проекта, высота сохраняется.'} ${map.choke?'Новый удар глушит предыдущий.':'Хвосты будут накладываться.'}</small>
    ${crowded?'<small class="danger">Удары теснее сетки 1/32. При сборке часть сдвинется. Убери лишние метки или увеличь длину.</small>':''}
    ${prior&&!changed?btn('cut:keep','Сохранить рисунок','primary'):''}
    ${btn('cut:build',source?'Собрать в копии сцены':hasNotes?'Собрать заново':'Собрать партию',prior&&!changed?'soft':'primary')}
    ${!source&&!hasNotes?btn('cut:empty','Только пэды','soft'):''}
    <small>${status}</small>`;
  const sense=$('#sensitivity');
  if(sense){
    sense.oninput=()=>{
      cutting.sensitivity=+sense.value;sense.nextElementSibling.value=sense.value;
      recut('auto');
      $('#cutWave').innerHTML=waveform(pcm,cutting.map.cuts,0,true);
      $('#cutDraft b').textContent='Слайсы · '+cutting.map.pads.length;
    };
    sense.onchange=()=>renderCuts();
  }
  const bars=$('[data-menu=cutBars]');
  if(bars)bars.onchange=e=>{
    e.stopPropagation();map.bars=+bars.value;renderCuts();
  };
  hookCuts();
}
function recut(mode){
  const c=cutting;
  const cuts=mode==='auto'?Chop.detect(c.pcm,c.from,c.to,c.sensitivity):Chop.grid(c.from,c.to,+mode);
  c.map={...Chop.make(cuts,c.map.bars,c.map.sync),choke:c.map.choke};
  c.mode=mode;c.changed=true;c.index=0;c.adding=false;
}
function hookCuts(){
  const el=$('#cutWave'),c=cutting,m=c.map;
  const frame=e=>{const b=el.getBoundingClientRect();return clamp(Math.round((e.clientX-b.left)*c.pcm.length/b.width),0,c.pcm.length-1)};
  let drag=null;
  el.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    const x=frame(e);
    let closest=0;
    for(let i=1;i<m.pads.length;i++)if(Math.abs(x-m.cuts[i])<Math.abs(x-m.cuts[closest]))closest=i;
    drag={x:e.clientX,closest,id:e.pointerId,moved:false};
    el.setPointerCapture(e.pointerId);
  };
  el.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId||c.adding||!drag.closest||Math.abs(e.clientX-drag.x)<3&&!drag.moved)return;
    drag.moved=true;c.index=drag.closest;c.mode='manual';
    Chop.move(m,c.index,frame(e));
    el.innerHTML=waveform(c.pcm,m.cuts,c.index,true);
    $('#cutHint').textContent='Начало · '+(m.cuts[c.index]/24).toFixed(1)+' мс';
  };
  el.onpointercancel=()=>{drag=null;renderCuts()};
  el.onpointerup=e=>{
    if(!drag||e.pointerId!==drag.id)return;
    const x=frame(e);
    if(c.adding){
      const next=Chop.split(m,x,c.reverse);
      if(next<0){$('#cutHint').textContent='Отступи от соседних меток хотя бы на 8 мс.';drag=null;return}
      c.index=next;c.mode='manual';c.changed=true;c.adding=false;
    }else if(!drag.moved)c.index=clamp(m.cuts.findLastIndex(p=>p<=x),0,m.pads.length-1);
    drag=null;renderCuts();listenCut();
  };
}
function quietCut(){
  cutPlayback++;
  if(cutVoice){
    const {voice,amp}=cutVoice;
    amp.gain.setTargetAtTime(0,ctx.currentTime,.001);
    voice.stop(ctx.currentTime+.006);cutVoice=null;
  }
}
async function listenCut(){
  quietCut();
  const token=cutPlayback,c=cutting;
  try{
    await audio();
    if(c!==cutting||token!==cutPlayback||!modal.open)return;
    const m=c.map,i=c.index,p=m.pads[i],n=m.cuts[i+1]-m.cuts[i];
    const params=c.source?null:track().params;
    const back=p.reverse!==c.reverse;
    const b=ctx.createBuffer(1,n,Chop.rate);
    const data=b.getChannelData(0);
    for(let j=0;j<n;j++)data[j]=c.pcm[back?m.cuts[i+1]-1-j:m.cuts[i]+j]*Math.min(1,j/11,(n-j)/44);
    const voice=ctx.createBufferSource(),amp=ctx.createGain();
    amp.gain.value=.5*p.level/100;
    voice.buffer=b;voice.playbackRate.value=(m.sync?d.bpm/Chop.bpm(m):1)*2**((p.tune+((params?.tune??.5)-.5)*48)/12);
    voice.connect(amp).connect(ctx.destination);
    voice.start();cutVoice={voice,amp};
    voice.onended=()=>{if(cutVoice?.voice===voice)cutVoice=null;voice.disconnect();amp.disconnect()};
  }catch{if(c===cutting)$('#cutHint').textContent='Не удалось прослушать слайс'}
}
modal.addEventListener('close',()=>{if(!modal.open&&cutting){quietCut();cutting=null}});
function cutAction(cmd,value){
  const c=cutting;if(!c)return;
  const m=c.map;
  if(['build','empty','keep'].includes(cmd)){
    const t=track(),s=scene();
    quietCut();cutting=null;modal.close();
    change(()=>{
      if(c.source){
        const version=Chop.variation(d,s,t,bar,c.source,m);
        sid=version.scene.id;tid=version.track.id;solo.clear();
      }else if(cmd==='keep')current().slices=m;
      else Chop.install(s,t,m,cmd==='build');
      bar=0;panel='part';resetEditor();
    },!!c.source);
    window.scrollTo(0,0);
    if(cmd==='empty'){writing=true;draw()}
    return;
  }
  if(cmd==='listen')return listenCut();
  if(cmd==='mode')recut(value);
  if(cmd==='sync'||cmd==='choke')m[cmd]=!m[cmd];
  if(cmd==='add')c.adding=!c.adding;
  if(cmd==='remove'){Chop.join(m,c.index--,c.reverse);c.changed=true;c.mode='manual';c.adding=false}
  if(cmd==='prev')c.index--;
  if(cmd==='next')c.index++;
  if(cmd==='minus'||cmd==='plus'){
    Chop.move(m,c.index,m.cuts[c.index]+(cmd==='minus'?-24:24));c.mode='manual';
  }
  renderCuts();
  if(['minus','plus','next','prev','remove'].includes(cmd))listenCut();
}

function padBank(m,i,live=false){
  const start=Math.floor(i/8)*8;
  const max=m.pads.length,cmd=live?'perform':'pad';
  const nav=max>8?`<div class="row padPages">
    ${btn(cmd+':prev',ico('left'),'ico','Предыдущие пэды',start?'':'disabled')}
    <small>${start+1} – ${Math.min(max,start+8)} / ${max}</small>
    ${btn(cmd+':next',ico('right'),'ico','Следующие пэды',start+8<max?'':'disabled')}</div>`:'';
  const data=pcmFor(live?byId(livePlayer.id):track());
  return '<div class="bank"><div class="slicePads">'+m.pads.slice(start,start+8).map((p,j)=>{
    const k=start+j;
    const badge=p.tune?(p.tune>0?'+':'')+p.tune:'';
    const a=540*m.cuts[k]/data.length,w=540*(m.cuts[k+1]-m.cuts[k])/data.length;
    return btn(cmd+':hit:'+k,`<b>${pad(k+1)}</b><small>${p.reverse?'↶ ':''}${badge}</small>
      <svg viewBox="${a} 0 ${w} 100" preserveAspectRatio="none" aria-hidden="true"><use href="#padTrace"/></svg>`,
      'slicePad '+(!live&&i===k?'focused':''),sliceTitle(k),'data-slice="'+(k+60)+'"');
  }).join('')+'</div><svg width="0" height="0" aria-hidden="true"><defs><path id="padTrace" d="'+trace(data)+'"/></defs></svg>'+nav+'</div>';
}
function samplerSound(t,knob){
  const pcm=pcmFor(t),p=t.params,m=sliced();
  const control=k=>knob(Studio.parameters('sample').find(x=>x.id===k));
  const range=[Math.floor(p.start*pcm.length),Math.ceil(p.end*pcm.length)];
  const head=`<div class="row"><b class="fileTitle">${esc(sub(t))}</b>${btn('create:sample:1','Другой файл','soft')}</div>`;
  if(!m)return `<div class="rack sampleRack">${head}
    <div id="fileWave">${waveform(pcm,range,0)}</div>
    <div class="row"><small id="fileTime">${((range[1]-range[0])/Chop.rate).toFixed(3)} с · C4</small>${btn('hear',ico('speaker',16)+' Послушать','soft')}</div>
    ${btn('slice:open','Нарезать на слайсы','primary')}
    ${d.scenes.some(s=>s.clips[t.id]?.slices)?btn('slice:from','Взять слайсы из сцены','soft'):''}
    ${control('start')+control('end')+control('tune')+control('reverse')+control('gate')}
    <small>Общие настройки дорожки. Нарезка действует только в этой сцене.</small>
    ${btn('engine','Сменить инструмент','soft')}</div>`;
  const i=padIndex,piece=m.pads[i];
  const guess=Chop.analyze(pcm,m,i,p.reverse>.5).role;
  const roleChoices=[['auto','Авто · '+Chop.roles[guess]],...Object.entries(Chop.roles)];
  return `<div class="rack sampleRack">${head}
    <div class="row"><small>${esc(scene().name)} · ${m.bars} т.</small>${btn('slice:open','Метки · '+m.pads.length,'soft','Изменить нарезку')}</div>
    ${waveform(pcm,m.cuts,i)+padBank(m,i)}
    <div class="row"><b>${sliceTitle(i)}</b>${btn('slice:reverse','↶ Реверс',piece.reverse?'on':'soft')}</div>
    ${option('sliceRole',piece.role??'auto','Роль для баса',roleChoices)}
    ${slider('cut.tune',piece.tune,-24,24,'Высота',tid,1,piece.tune+' ст.')+slider('cut.level',piece.level,0,150,'Уровень',tid,1,piece.level+'%')}
    ${pair(btn('slice:sync','В темп',m.sync?'on':''),btn('slice:choke','Обрыв хвоста',m.choke?'on':''))}
    <small>${m.sync?'Скорость зависит от BPM.':'Высота не зависит от BPM.'} Изменения только для этой сцены.</small>
    <details><summary>Вся дорожка</summary>${control('tune')+control('gate')+control('reverse')+btn('engine','Сменить инструмент','full')}</details>
    ${btn('slice:reset','Вернуть ноты вместо слайсов','soft')}</div>`;
}
function paintTrim(){
  if(!$('#fileWave'))return;
  const t=track(),pcm=pcmFor(t),p=t.params;
  const a=Math.floor(p.start*pcm.length),b=Math.ceil(p.end*pcm.length);
  $('#fileWave').innerHTML=waveform(pcm,[a,b],0);
  $('#fileTime').textContent=((b-a)/Chop.rate).toFixed(3)+' с · C4';
}
function slicePart(){
  const m=sliced(),n=partHit(),c=current();
  const from=bar*32+(zoom===2?0:Math.floor((sliceCursor%32)/16)*16);
  const buttons=range(16).map(i=>{
    const x=from+i*zoom;
    const a=c.notes.find(note=>note[0]===x);
    const odd=zoom===2&&c.notes.some(note=>note[0]===x+1);
    const position=(x%32/zoom+1);
    return btn('pad:step:'+x,`<small>${position}</small>${a?pad(a[1]-59):'·'}${a?.[5]>1?'<i>×'+a[5]+'</i>':''}`,
      'sliceStep '+(a?'hit ':'')+(x===sliceCursor?'picked ':'')+(odd?'extra':''),
      'Шаг '+position+(a?' · '+sliceTitle(a[1]-60):''),'data-x="'+x+'" '+(x>=length()?'disabled':''));
  }).join('');
  return `<div class="slicePart">
    <div class="row barhead">${btn('bars','Такт '+(bar+1)+' / '+barMaxSafe(),'soft')+
      btn('pad:zoom',gridUnit(),'soft','Сетка '+gridUnit()+' · переключить')+cycleButton()+
      btn('slice:open','Метки','soft')}</div>
    ${zoom===1?'<div class="pages">'+[0,1].map(i=>btn('pad:half:'+i,i?'Доли 3–4':'Доли 1–2',from%32===16*i?'on':'soft','',''+(bar*32+i*16>=length()?'disabled':''))).join('')+'</div>':''}
    <div class="sliceSteps">${buttons}</div>
    ${swapping?'<div class="row"><small>'+(swapping===true?'Выбери первый удар':'Теперь второй удар')+'</small>'+btn('pad:cancel','Отмена','soft')+'</div>':''}
    <div class="row cutSelect">
      <b>Шаг ${sliceCursor%32/zoom+1}</b>
      ${n?btn('note',sliceTitle(n[1]-60)+' · '+n[3]+' ×'+n[5],'soft grow','Изменить ноту')+ib('erase','bin','Удалить ноту','danger'):btn('pad:skip','Пропуск →','soft grow')}
    </div>
    <div class="pair">${btn('pad:listen',ico('speaker',16)+' Играть',!writing?'on':'soft')+
      btn('pad:write','Ввод по шагам',writing?'on':'soft')}</div>
    ${padBank(m,padIndex)}
    <small>${writing?'Коснись пэда, чтобы записать его на выбранный шаг.':playing?'Играй поверх партии. Чтобы заменить удар, коснись шага.':'Нажми на шаг, потом на пэд для замены удара.'}</small>
    ${pair(btn('ideas','Идеи','on'),btn('slice:ideas','Переставить'))}
    ${Duo.drumSource(scene(),track())?pair(btn('duo','Бас под брейк','on'),btn('slice:sound','Настроить слайс','soft')):
      btn('slice:sound','Настроить слайс','soft')}
    <div class="row"><small>${esc(scene().name)} · ${m.pads.length} слайсов</small>${btn('barloop',ico('loop',16)+' Такт',mode==='bar'?'on':'soft','Повторять этот такт','aria-pressed="'+(mode==='bar')+'"')}</div>
    </div>`;
}
function selectStep(x,follow=true){
  sliceCursor=x;
  const n=partHit();
  selected=n?n.slice(0,2):null;
  if(n&&follow)padIndex=n[1]-60;
}
function advance(){
  const next=sliceCursor+zoom;
  selectStep(next>=Math.min(length(),bar*32+32)?bar*32:next,false);
}
async function playPad(id,i){
  if(!playing)return hear(id,i+60,120);
  if(!audible(byId(id))||Studio.read(scene(),id).silent){say('Дорожка выключена');return}
  send({type:'perform',scene:sid,id,note:Studio.note(0,60+i,8,120)});
}
function padAction(cmd,arg){
  const m=sliced();if(!m)return;
  if(cmd==='prev'||cmd==='next')padIndex=Math.floor(padIndex/8)*8+(cmd==='next'?8:-8);
  if(cmd==='zoom'){
    zoom=3-zoom;selectStep(Math.floor(sliceCursor/zoom)*zoom);
  }
  if(cmd==='half')selectStep(bar*32+arg*16);
  if(cmd==='skip')advance();
  if(cmd==='listen'||cmd==='write')writing=cmd==='write';
  if(cmd==='step'&&swapping){
    selectStep(arg);writing=false;
    const n=partHit();
    if(!n){say('Выбери шаг с ударом');draw();return}
    if(swapping===true||!current().notes.includes(swapping)){swapping=n;draw();return}
    const a=swapping;swapping=false;
    change(()=>{[n[1],a[1]]=[a[1],n[1]];selectStep(arg)});
    return;
  }
  if(['listen','write','cancel'].includes(cmd))swapping=false;
  if(cmd==='step'){
    selectStep(arg);writing=true;
    if(partHit()&&!playing)hear(tid,partHit()[1],partHit()[3]);
  }
  if(cmd==='hit'){
    swapping=false;padIndex=arg;
    if(writing&&panel==='part'){
      change(()=>{
        const n=partHit();
        if(n)n[1]=arg+60;
        else Studio.place(current(),Studio.note(sliceCursor,arg+60,zoom,120));
        advance();
      });
      if(!playing)hear(tid,arg+60,120);
      return;
    }
    playPad(tid,arg);
  }
  draw();
}
function paintPads(){
  for(const el of $$('.slicePad'))el.classList.toggle('playing',playing&&+el.dataset.slice===lastSlice);
  const x=playing&&track()?Math.floor(step%length()/zoom)*zoom:-1;
  for(const el of $$('.sliceStep'))el.classList.toggle('now',+el.dataset.x===x);
}
function sliceIdeas(){
  const notes=Studio.copyBar(scene(),tid,bar);
  const count=notes.filter(n=>n[0]%8&&bar*32+n[0]<length()).length;
  popup('Переставить · такт '+(bar+1),
    btn('remix:swap','Поменять два удара','primary','',notes.length>1?'':'disabled')+
    btn('remix:groove','Перемешать между долями','on','',count>1?'':'disabled')+
    '<p class="hint">Удары на четвертях останутся на месте. Сила, повторы и микротайминг сохранятся на своих шагах.</p>'+
    pair(btn('remix:rotate','Сдвиг на удар'),btn('remix:back','Задом наперёд'))+
    btn('remix:roll','Дробь в конце')+btn('remix:original','Вернуть исходный такт','soft','',bar<sliced().bars?'':'disabled')+
    '<p class="hint">Правки касаются текущего такта. Для сравнения в лайве можно сделать копию всей сцены.</p>'+
    btn('copyScene:'+sid,'Копия сцены'));
}
function remix(cmd){
  modal.close();
  const start=bar*32,end=Math.min(length(),start+32),c=current();
  const hits=c.notes.filter(n=>n[0]>=start&&n[0]<end);
  if(cmd==='swap'){swapping=true;writing=false;draw();return}
  change(()=>{
    if(cmd==='original'){
      c.notes=c.notes.filter(n=>n[0]<start||n[0]>=end);
      for(const n of Chop.pattern(c.slices))if(n[0]>=start&&n[0]<end)Studio.place(c,n);
    }else if(cmd==='roll'){
      if(!hits.length)throw Error('Поставь хотя бы один удар');
      const last=hits.at(-1);
      last[5]=last[5]===4?2:4;
      last[2]=Math.min(4,end-last[0]);if(last.length===8)last[7]=last[2]*60;
    }else if(!Chop.reorder(hits,cmd))throw Error('Для перестановки нужны разные слайсы');
    resetEditor();
  });
}
function takePads(id){
  const src=d.scenes.find(s=>s.id===id)?.clips[tid]?.slices;
  if(!src)return;
  modal.close();
  change(()=>{
    const c=Studio.clip(scene(),tid);
    c.slices=copy(src);
    bar=0;panel='part';resetEditor();writing=true;
  });
}
function sliceAction(id){
  if(id==='open'||id==='bounce')return openCuts(id==='bounce');
  if(id==='from'){
    const choices=d.scenes.filter(s=>s.clips[tid]?.slices);
    return popup('Взять слайсы',current().notes.length?
      '<p>Для копирования пэдов нужна пустая партия в этой сцене. Можно добавить копию дорожки или очистить ноты.</p>'+btn('close','Понятно'):
      '<small>Скопируются метки и настройки пэдов. Рисунок останется пустым.</small>'+choices.map(s=>
        btn('takePads:'+s.id,esc(s.name)+' · '+s.clips[tid].slices.pads.length)).join(''));
  }
  if(id==='ideas')return sliceIdeas();
  if(id==='sound'){panel='sound';draw();return}
  if(id==='reset')return confirmAction('Вернуть обычные ноты?','Слайсы и их рисунок в этой сцене удалятся. Аудиофайл и другие сцены сохранятся.','slice:clear','Очистить партию');
  const m=sliced();
  if(id==='clear'){
    modal.close();
    change(()=>{delete current().slices;current().notes=[];current().length=0;resetEditor()});return;
  }
  if(id==='sync'||id==='choke')change(()=>{m[id]=!m[id]});
  if(id==='reverse'){
    change(()=>{m.pads[padIndex].reverse=!m.pads[padIndex].reverse});
    hear(tid,60+padIndex,120);
  }
}
function livePads(){
  const available=d.tracks.filter(t=>scene().clips[t.id]?.slices);
  if(!available.length&&!d.scenes.some(s=>Object.values(s.clips).some(c=>c.slices)))return '';
  if(!livePlayer)return btn('perform:open',ico('wave')+'Пэды слайсов','full','',available.length?'':'disabled');
  // Preserve the position of launch buttons when a queued scene starts.
  if(!available.length)return '<div class="livePlayer"><div class="row"><small>В этой сцене нет слайсов</small>'+
    ib('perform:close','close','Скрыть пэды')+'</div></div>';
  const t=available.find(t=>t.id===livePlayer.id)||available[0],m=scene().clips[t.id].slices;
  if(t.id!==livePlayer.id||livePlayer.index>=m.pads.length)livePlayer={id:t.id,index:0};
  return `<div class="livePlayer" style="--c:${color(t)}">
    <div class="row">${btn('perform:choose',esc(t.name)+ico('down',15),'grow bare','Дорожка с пэдами')+ib('perform:close','close','Скрыть пэды')}</div>
    ${padBank(m,livePlayer.index,true)}</div>`;
}
// Fire on contact, including a second finger. Button activation from a
// keyboard or accessibility action still goes through the click handler.
document.addEventListener('pointerdown',e=>{
  const el=e.target.closest('.livePlayer button[data-slice]');
  if(!el||el.disabled||loadingFile||e.button!==0)return;
  playPad(livePlayer.id,+el.dataset.slice-60);
});
function performance(cmd,value){
  if(cmd==='open')livePlayer={id:null,index:0};
  if(cmd==='close')livePlayer=null;
  if(cmd==='choose')return popup('Пэды слайсов',d.tracks.filter(t=>scene().clips[t.id]?.slices).map(t=>
    btn('perform:use:'+t.id,esc(t.name),livePlayer.id===t.id?'on':'')).join(''));
  if(cmd==='use'){modal.close();livePlayer={id:value,index:0}}
  if(cmd==='hit')return playPad(livePlayer.id,+value);
  if(cmd==='next'||cmd==='prev')livePlayer.index+=cmd==='next'?8:-8;
  draw();
}
