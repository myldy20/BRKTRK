// SPDX-License-Identifier: GPL-3.0-only
'use strict';
let duet=null;
const Duo=StudioDuo,Band=StudioBand;
// A proposed part can drive the next generator without becoming an edit.
// The real project remains the undo boundary until the final commit.
const duetScene=()=>duet?.developing&&duet.take?duet.take.scene:duet?.seed||scene();
function duetOrigin(){
  return duet.seed?'<small class="duetOrigin">Из «Идей» · '+esc(track().name)+
    '. «Было» включает этот вариант. Исходная сцена сохранится.</small>':'';
}
function duetMenu(key,name,items){
  const item=([k,title])=>'<option value="'+esc(k)+'" '+(String(k)===String(duet.o[key])?'selected':'')+'>'+esc(title)+'</option>';
  return '<label><small>'+name+'</small><select data-duet="'+key+'">'+items.map(item).join('')+'</select></label>';
}
function duetSetup(controls){
  const {o}=duet,s=duetScene();
  const kits=d.tracks.filter(t=>Duo.drumSource(s,t)),pitched=d.tracks.filter(Duo.pitched);
  const guides=pitched.filter(t=>Duo.active(s,t.id)&&(!t.mute&&!s.clips[t.id]?.silent||t.id===o.bass));
  const items=tracks=>tracks.map(t=>[t.id,t.name]);
  const sources=pair(duetMenu('kit','Ударные',[...items(kits),['','+ Ударные']]),
    duetMenu('bass','Бас',[...items(pitched),['','+ Бас 808']]));
  const guide=duetMenu('guide','Рифф и гармония',[...items(guides),['','Указать ноту']]);
  const root=duetMenu('root','Опорная нота',range(12).map(i=>[i,pitch(60+i).slice(0,-1)]));
  const {stats}=duet.proposal;
  const timing=o.kit&&o.bass&&Studio.swingOf(d,byId(o.kit))!==Studio.swingOf(d,byId(o.bass))?
    'У дорожек разный свинг. Для точного совпадения выровняй его в «Цикле» обеих партий. ':'';
  const hint=stats.mean===null?'':('Связь баса с бочкой рассчитана по проекту. Тактов в анализе · '+stats.count+'.');
  const caption=o.guide?byId(o.guide).name:pitch(60+o.root).slice(0,-1);
  return '<details id="duetSetup" '+(duet.expanded?'open':'')+'><summary><span>Настроить · опора '+esc(caption)+'</span></summary>'+
    controls+sources+(o.guide?guide:pair(guide,root))+
    '<small>'+(o.guide?'Опора задаёт акценты. Бас учитывает тональность, аккорды и сбивки. ':'')+timing+hint+'</small></details>';
}
function duetView(){
  if(duet.developing)return formView();
  const {o,before,only,on}=duet,s=duetScene(),scroll=modal.scrollTop;
  const toggle=(id,title,lit,off=false)=>btn('duo:'+id,title,lit?'on':'','','aria-pressed="'+lit+'" '+(off?'disabled':''));
  const control=(key,a,b)=>'<label class="duetRange"><span>'+a+'</span><input type="range" data-duet="'+key+
    '" value="'+o[key]+'" min="0" max="100" step="1" aria-label="'+a+' — '+b+'"><span>'+b+'</span></label>';
  const sliced=!!s.clips[o.kit]?.slices;
  const modes=sliced?[]:[['','Обе партии']];
  if(Duo.active(s,o.kit))modes.push(['kit','Только бас']);
  if(!sliced&&Duo.active(s,o.bass))modes.push(['bass','Только ударные']);
  const hasOriginal=Object.values(s.clips).some(c=>c.notes.length);
  const affected=['kit','bass'].filter(r=>o.keep!==r);
  duet.duplicate=!!duet.seed||affected.some(r=>s.clips[o[r]]?.notes.length||s.clips[o[r]]?.length||s.clips[o[r]]?.silent);
  const disabled=[o.kit,o.bass].some(id=>duet.draft.scene.clips[id]?.silent||byId(id)?.mute);
  const name=id=>esc(byId(o[id])?.name||(id==='bass'?'+ Бас 808':'+ Ударные'));
  const parts=affected.map(name).join(' + ');
  const h=duet.history[o.slot];
  const locked=o.keep?' · Сохранить '+name(o.keep):'';
  const slots=duet.slots.map((p,i)=>btn('duo:slot:'+i,'<b>'+letter(i)+'</b>'+Band.label(p),
    i===o.slot&&!before?'current':'','','style="--slot:'+['#71edbc','#ffbd7a','#aea0ff'][i]+'" aria-pressed="'+(i===o.slot&&!before)+'"'));
  const controls='<div class="duetChoices">'+duetMenu('keep','Сочинить',modes)+
    duetMenu('style','Грув '+letter(o.slot),[['break','Брейк'],['half','Полтемпа'],['drive','Драйв']])+'</div>'+
    '<div class="duetRanges">'+control('dialogue','Вместе','Диалог')+control('density','Реже','Плотнее')+'</div>';
  popup('Варианты · '+s.name,(!before||duet.baseForm?bandTabs():'')+duetOrigin()+
    '<div class="duetSlots">'+slots.join('')+'</div>'+
    '<div class="duetPanel" '+(duet.pinOpen?'hidden':'')+'><div id="duetPlot"></div><div id="duetLegend" class="row"></div></div>'+
    '<div class="duetPlayer row">'+btn('duo:listen',ico(on?'stop':'play'),'duetPlay primary',on?'Стоп':'Слушать')+
    toggle('before','Было',before,!hasOriginal)+toggle('after','Стало',!before)+toggle('only','Только дуэт',only)+'</div>'+
    '<div class="row duetVariants">'+btn('duo:prev',ico('left'),'ico','Предыдущий вариант',!h?.index?'disabled':'')+
    '<b>'+letter(o.slot)+' · '+o.variant+'</b>'+btn('duo:next','Ещё '+ico('right',16),'soft','Следующий вариант')+
    pinToggle(duet)+'</div>'+
    (duet.pinOpen?pinGrid(duet):'')+
    '<small class="duetReport" role="status">'+(h?.stale?'Нового рисунка не нашлось. Попробуй снять закрепления или изменить грув.':'Изменить · '+parts+locked)+(disabled?'. В микшере или сцене есть выключенная партия.':'')+'</small>'+
    duetSetup(controls)+
    '<div class="duetApply">'+(before?btn('duo:after','Вернуться к варианту','primary'):
      btn('duo:apply',duet.duplicate?'В копию сцены':'В эту сцену','primary')+
      btn('duo:stage','Все три в лайв','soft','Добавить три новые сцены и открыть лайв'))+'</div>',duet.parent?'duo:ideas':'');
  modal.classList.add('duet');
  modal.scrollTop=scroll;
  duetPlot();
}
function duetPlot(){
  const {index,step:pos,rows,original,before}=duet;
  const [kick,snare,hats,bass]=(before?original:rows).map(a=>a[index]);
  const together=[...kick.keys()].filter(i=>bass.has(i)).length;
  const bars=scene().bars;
  function lane(name,values,color,melody=false){
    const blocks=[...values].map(([i,n])=>{
      const width=melody?clamp(n.gate/60,1,32-i):1.56;
      const h=melody?6:3+8*n.v/127;
      const y=melody?9-clamp((n.p-24)/5,0,8):14-h;
      return '<rect x="'+(10*i+.7)+'" y="'+y+'" rx="2" width="'+(10*width-1.5)+'" height="'+h+'" opacity="'+(.34+.66*n.v/127)+'"/>';
    });
    return '<small>'+name+'</small><svg viewBox="0 0 320 16" preserveAspectRatio="none" fill="'+color+'" aria-hidden="true">'+blocks.join('')+'</svg>';
  }
  const dev=duet.developing;
  const guide=dev?lane('Было',duet.guide[index],'#849bb2',true)+lane('Стало',duet.derived[index],'#77c5ff',true):
    duet.o.guide&&duet.o.guide!==duet.o.bass?lane('Рифф',duet.guide[index],'#77c5ff',true):'';
  const kit=dev&&!duet.form.kit?'':(dev?'':lane('Прочие',hats,'#ad9bff'))+
    lane('Малый',snare,'#ffc16f')+lane('Бочка',kick,'#ff9194');
  const low=dev&&(!duet.form.bass||duet.form.bass===duet.form.source)?'':lane('Бас',bass,'#71edbc',true);
  $('#duetPlot').innerHTML=guide+kit+low+'<div class="duetRail"><i></i></div>';
  const label='Общих шагов · '+together+' из '+kick.size;
  $('#duetLegend').innerHTML='<small>'+ (dev?(before?'Оригинал':Develop.names[duet.form.slot]):kick.size?label:'Без бочки')+'</small>'+
    '<div class="row">'+(bars>1?ib('duo:left','left','На такт назад'):'')+
    '<small>Такт '+(index+1)+' / '+bars+'</small>'+(bars>1?ib('duo:right','right','На такт вперёд'):'')+'</div>';
  duetCursor(pos);
}
function duetCursor(pos){
  const needle=$('.duetRail i');
  needle.hidden=pos<0;
  needle.style.left=(Math.max(0,pos)%32)*100/32+'%';
}
function duetClock(pos){
  duet.step=pos;
  if(pos>=0&&duet.index!==(pos>>5)){duet.index=pos>>5;duetPlot()}
  else duetCursor(pos);
}
function duetLanes(s,ids){
  const kit=test=>Duo.drumPulses(d,s,ids.kit,test);
  const snare=p=>p===37||p===38||p===39||p===40;
  return [kit(Duo.kick),kit(snare),kit(p=>!Duo.kick(p)&&!snare(p)),Duo.pulses(s,ids.bass)];
}
function duetSlot(slot){
  const m=duet;
  const v=m.cache[slot]??=Band.compose(m.project,duetScene(),{...m.o,...m.slots[slot]},m.pins);
  return {...v,draft:Band.withPins(v.draft,m.o,m.pins)};
}
function duetBuild(){
  if(duet.developing)return formBuild();
  const {o}=duet,s=duetScene();
  const v=duetSlot(o.slot);
  duet.proposal=v.proposal;
  duet.draft=v.draft;
  duet.rows=duetLanes(duet.draft.scene,duet.draft.ids);
  duet.original=duetLanes(s,o);
  duet.guide=Duo.pulses(s,o.guide);
  if(duet.on)duetLoad();
}
// Keep the current beat on A/B switches. Only send the active scene to
// the renderer. Its normal project, solo and transport return on exit.
function duetLoad(){
  const {draft,before,only}=duet;
  const doc=before?{...formProject(),scenes:[duetScene()]}:draft.doc;
  send({type:'load',doc:StudioAudio.prepare(doc)});
  send({type:'solo',ids:only?(duet.developing?[duet.form.source]:Object.values(draft.ids)):[]});
}
async function duetPlay(){
  const token=++ticket;
  duet.on=true;duetView();
  try{
    await audio();
    if(!duet||token!==ticket)return;
    duetLoad();
    send({type:'click',value:false});send({type:'mode',value:'loop'});
    send({type:'play',id:sid,bar:duet.index,ticket:token});
  }catch{
    if(!duet||token!==ticket)return;
    duetStop();duetView();$('#title').textContent='Не удалось запустить звук';
  }
}
function duetStop(){
  ticket++;send({type:'stop'});duet.on=false;duet.step=-1;
}
function endDuet(apply,stage=false,leave=false){
  const audition=duet,{draft,duplicate,resume,at,o,on}=duet;
  const form=duet.developing?duet.form:null;
  const song=stage==='sequence',includeBase=song&&!!(duet.seed||duet.take);
  const takes=song?formSequence():stage?duet.slots.map((_,i)=>form?formDraft(i):duetSlot(i).draft):null;
  duetStop();duet=null;
  modal.classList.remove('duet');modal.close();
  send({type:'mode',value:mode});send({type:'click',value:click});
  if(!apply){
    sync();if(resume&&!leave)play(sid,at);
    return;
  }
  const state=change(()=>{
    const origin=scene();
    let next;
    if(form){
      const added=Develop.stage(d,origin,takes||[draft]);
      next=song?(includeBase?added[0]:origin):added[stage?form.slot:0];
    }else next=stage?Band.stage(d,origin,takes)[o.slot]:Duo.apply(d,origin,draft,duplicate);
    sid=next.id;bar=0;page=song?'scenes':stage?'live':'tracks';filter='';solo.clear();
    if(song)mode='song';else if(stage||mode==='bar')mode='loop';
    resetEditor();
  });
  if(!state)return;
  // Only the most recent edit keeps an audition. It lives outside both
  // the saved file and the undo stack, and expires on the next edit.
  rehearsal={state,audition};
  window.scrollTo(0,0);
  if(stage&&(resume||on))play(sid,0);
  say(song?'Форма собрана · играть по порядку':stage?'Три сцены в лайве · исходник сохранён':form||duplicate?'Вариант в копии · исходник сохранён':'Партии добавлены в сцену');
}
function duetAction(id,arg,transport=null){
  if(!id){
    if(recording||starting?.record){modal.close();say('Сначала останови запись');return}
    const index=playing?Math.max(0,step>>5):page==='edit'?bar:0;
    const resume=transport?.resume??playing,at=transport?.at??index;
    const parent=transport?.idea,seed=parent?.draft&&!parent.before?parent.draft.doc.scenes[0]:null;
    const source=seed||scene(),focus=page==='edit'?tid:null;
    const project=seed?{...d,scenes:d.scenes.map(s=>s.id===sid?seed:s)}:d;
    const slots=Band.settings(),form=Develop.defaults(project,source,focus);
    const options=Duo.defaults(project,source,focus);
    if(seed&&Duo.active(seed,tid)){
      const type=parent.o.role;
      if(Duo.pitched(track())){
        // Carry intentional key choices through both tabs for this draft.
        const manual={tonic:parent.o.key,mode:parent.o.mode};
        Object.assign(options,manual);if(form)Object.assign(form,manual);
      }
      if(type==='bass'||type==='acid'){
        options.bass=tid;options.guide=tid;options.keep='bass';
        // A sliced break cannot be rewritten as a drum kit. Keep the
        // proposed bass and offer a separate kit for the new part.
        if(seed.clips[options.kit]?.slices)options.kit='';
      }else if(type==='kit'||type==='chop'){
        if(Duo.drumSource(seed,track())){options.kit=tid;options.keep='kit'}
      }else if(Duo.pitched(track())){
        options.guide=tid;
        if(options.bass===tid){options.bass='';if(options.keep==='bass')options.keep=''}
      }
    }
    stop();
    duet={form,seed,project,parent,developing:!!(form&&transport?.develop),o:{...options,...slots[0]},index,slots,cache:[],history:[],
      resume,at,pins:Pins.create(),only:false,on:false,step:-1,before:false};
    duet.baseForm=initForm(form,duet);
    modal.scrollTop=0;
    duetBuild();duetView();return;
  }
  if(id==='recall'&&rehearsal?.state.d===d&&sid===rehearsal.state.sid){
    if(recording||starting?.record)return say('Сначала останови запись');
    const {state,audition:m}=rehearsal;
    m.resume=playing;m.at=playing?Math.max(0,step>>5):bar;
    stop();tid=state.tid;bar=state.bar;duet=m;
    if(!m.seed)m.project=d;
    m.before=false;m.on=false;m.step=-1;
    modal.scrollTop=0;duetBuild();duetView();return;
  }
  if(!duet)return;
  if(id==='ideas'&&duet.parent){
    const parent=duet.parent;
    endDuet(false,false,true);return restoreIdeas(parent);
  }
  const {o}=duet;
  if(duet.developing){
    duet.form.expanded=$('#duetSetup').open;
    duet.form.songOpen=!!$('#formSong')?.open;
  }
  else duet.expanded=$('#duetSetup').open;
  if(id==='listen'){if(!duet.on)return duetPlay();duetStop()}
  if(id==='apply'||id==='stage')return endDuet(true,id==='stage');
  if(id==='slot'){
    Object.assign(o,duet.slots[+arg]);duet.before=false;duetBuild();
    if(!duet.on)return duetPlay();
  }
  if(id==='next'||id==='prev'){
    const h=duet.history[o.slot]??=Band.history(duet.cache[o.slot],o,duet.pins);
    const item=Band.move(duet.project,duetScene(),o,duet.pins,h,id==='next'?1:-1);
    duet.slots[o.slot].variant=o.variant=item.variant;
    duet.cache[o.slot]=item.v;duet.before=false;duetBuild();
  }
  if(['only','before','after'].includes(id)){
    if(id==='only')duet.only=!duet.only;else duet.before=id==='before';
    if(duet.on)duetLoad();
  }
  if(id==='left'||id==='right'){
    const bars=scene().bars;
    duet.index=(duet.index+(id==='left'?bars-1:1))%bars;
    duet.step=-1;
    if(duet.on)return duetPlay();
  }
  duetView();
}
modal.addEventListener('change',e=>{
  const el=e.target,key=el.dataset.duet;if(!key||!duet)return;
  const {o}=duet;
  duet.expanded=$('#duetSetup').open;
  o[key]=el.tagName==='SELECT'&&key!=='root'?el.value:+el.value;
  if(duetScene().clips[o.kit]?.slices)o.keep='kit';
  else if(o.keep&&!Duo.active(duetScene(),o[o.keep]))o.keep='';
  if(['style','density','dialogue'].includes(key)){
    duet.slots[o.slot][key]=o[key];duet.cache[o.slot]=null;duet.history[o.slot]=null;
  }else{
    if(key==='bass'||key==='keep'&&o.keep==='bass')duet.pins.part.clear();
    if(key==='kit'||key==='keep'&&o.keep==='kit')for(const row of Pins.drums)duet.pins[row].clear();
    duet.cache=[];duet.history=[];
  }
  duet.before=false;
  duetBuild();duetView();
  modal.querySelector('[data-duet="'+key+'"]')?.focus({preventScroll:true});
});
modal.addEventListener('cancel',e=>{if(duet){e.preventDefault();endDuet(false)}});
modal.addEventListener('close',()=>{if(duet&&!modal.open)endDuet(false)});
window.addEventListener('pagehide',()=>{if(duet)endDuet(false,false,true)});
