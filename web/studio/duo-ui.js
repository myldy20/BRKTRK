// SPDX-License-Identifier: GPL-3.0-only
'use strict';
let duet=null;
const Duo=StudioDuo;
function duetMenu(key,name,items){
  const item=([k,title])=>'<option value="'+esc(k)+'" '+(String(k)===String(duet.o[key])?'selected':'')+'>'+esc(title)+'</option>';
  return '<label><small>'+name+'</small><select data-duet="'+key+'">'+items.map(item).join('')+'</select></label>';
}
function duetSetup(){
  const {o}=duet,s=scene();
  const kits=d.tracks.filter(t=>t.engine==='kit'),pitched=d.tracks.filter(Duo.pitched);
  const guides=pitched.filter(t=>Duo.active(s,t.id));
  const items=tracks=>tracks.map(t=>[t.id,t.name]);
  const sources=pair(duetMenu('kit','Ударные',[...items(kits),['','+ Ударные']]),
    duetMenu('bass','Бас',[...items(pitched),['','+ Бас 808']]));
  const guide=duetMenu('guide','Рифф и гармония',[...items(guides),['','Указать ноту']]);
  const root=duetMenu('root','Опорная нота',range(12).map(i=>[i,pitch(60+i).slice(0,-1)]));
  const {stats}=duet.proposal;
  const hint=stats.mean===null?'':('Связь баса с бочкой рассчитана по проекту. Тактов в анализе · '+stats.count+'.');
  const caption=o.guide?byId(o.guide).name:pitch(60+o.root).slice(0,-1);
  return '<details id="duetSetup" '+(duet.expanded?'open':'')+'><summary><span>Дорожки · опора '+esc(caption)+'</span></summary>'+
    sources+(o.guide?guide:pair(guide,root))+
    '<small>'+(o.guide?'Опора задаёт акценты. Бас учитывает трезвучия и нижние ноты. ':'')+hint+'</small></details>';
}
function duetView(){
  const {o,before,only,on}=duet,s=scene(),scroll=modal.scrollTop;
  const toggle=(id,title,lit,off=false)=>btn('duo:'+id,title,lit?'on':'','','aria-pressed="'+lit+'" '+(off?'disabled':''));
  const control=(key,a,b)=>'<label class="duetRange"><span>'+a+'</span><input type="range" data-duet="'+key+
    '" value="'+o[key]+'" min="0" max="100" step="1" aria-label="'+a+' — '+b+'"><span>'+b+'</span></label>';
  const modes=[['','Обе партии']];
  if(Duo.active(s,o.kit))modes.push(['kit','Только бас']);
  if(Duo.active(s,o.bass))modes.push(['bass','Только ударные']);
  const hasOriginal=Object.values(s.clips).some(c=>c.notes.length);
  const affected=['kit','bass'].filter(r=>o.keep!==r);
  duet.duplicate=affected.some(r=>s.clips[o[r]]?.notes.length||s.clips[o[r]]?.length||s.clips[o[r]]?.silent);
  const disabled=[o.kit,o.bass].some(id=>duet.draft.scene.clips[id]?.silent||byId(id)?.mute);
  const name=id=>esc(byId(o[id])?.name||(id==='bass'?'+ Бас 808':'+ Ударные'));
  const parts=affected.map(name).join(' + ');
  const locked=o.keep?' · Сохранить '+name(o.keep):'';
  popup('Дуэт · бас и ударные',
    '<div class="duetPlayer row">'+btn('duo:listen',ico(on?'stop':'play'), 'duetPlay primary',on?'Стоп':'Слушать')+
    toggle('before','Было',before,!hasOriginal)+toggle('after','Стало',!before)+toggle('only','Соло',only)+'</div>'+
    '<div class="duetPanel"><div id="duetPlot"></div><div id="duetLegend" class="row"></div></div>'+
    '<div class="duetChoices">'+duetMenu('keep','Сочинить',modes)+
      duetMenu('style','Грув',[['break','Брейк'],['half','Полтемпа'],['drive','Драйв']])+'</div>'+
    '<div class="duetRanges">'+control('dialogue','Вместе','Диалог')+control('density','Реже','Плотнее')+'</div>'+
    '<div class="row duetVariants">'+btn('duo:prev',ico('left'),'ico','Предыдущий вариант',o.variant===1?'disabled':'')+
    '<b>Вариант '+o.variant+'</b>'+btn('duo:next','Ещё '+ico('right',16),'soft','Следующий вариант')+'</div>'+
    duetSetup()+'<small class="duetReport">Изменить '+parts+locked+
      (disabled?'. В микшере или сцене есть выключенная партия.':'')+'</small>'+
    '<div class="duetApply">'+(before?btn('duo:after','Вернуться к варианту','primary'):btn('duo:apply',duet.duplicate?'В копию сцены':'В эту сцену','primary'))+'</div>');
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
  const guide=duet.o.guide&&duet.o.guide!==duet.o.bass?lane('Рифф',duet.guide[index],'#77c5ff',true):'';
  $('#duetPlot').innerHTML=guide+lane('Хэт +',hats,'#ad9bff')+lane('Малый',snare,'#ffc16f')+
    lane('Бочка',kick,'#ff9194')+lane('Бас',bass,'#71edbc',true)+'<div class="duetRail"><i></i></div>';
  const label='Вместе '+together+' из '+kick.size;
  $('#duetLegend').innerHTML='<small>'+ (kick.size?label:'Без бочки')+'</small>'+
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
  const kit=test=>Duo.pulses(s,ids.kit,test);
  const snare=p=>p===37||p===38||p===39||p===40;
  return [kit(Duo.kick),kit(snare),kit(p=>!Duo.kick(p)&&!snare(p)),Duo.pulses(s,ids.bass)];
}
function duetBuild(){
  const {o}=duet,s=scene();
  duet.proposal=Duo.compose(d,s,o);
  duet.draft=Duo.preview(d,s,o,duet.proposal);
  duet.rows=duetLanes(duet.draft.scene,duet.draft.ids);
  duet.original=duetLanes(s,o);
  duet.guide=Duo.pulses(s,o.guide);
  duet.before=false;
  if(duet.on)duetLoad();
}
// Keep the current beat on A/B switches. Only send the active scene to
// the renderer. Its normal project, solo and transport return on exit.
function duetLoad(){
  const {draft,before,only}=duet;
  const doc=before?{...d,scenes:[scene()]}:draft.doc;
  send({type:'load',doc:StudioAudio.prepare(doc)});
  send({type:'solo',ids:only?Object.values(draft.ids):[]});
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
function endDuet(apply){
  const {draft,duplicate}=duet;
  duetStop();duet=null;
  modal.classList.remove('duet');modal.close();
  send({type:'mode',value:mode});send({type:'click',value:click});
  if(!apply){sync();return}
  change(()=>{
    const next=Duo.apply(d,scene(),draft,duplicate);
    sid=next.id;bar=0;page='tracks';filter='';solo.clear();
    resetEditor();
  });
  say(duplicate?'Дуэт в копии сцены · исходник сохранён':'Дуэт добавлен в сцену');
}
function duetAction(id){
  if(!id){
    if(recording||starting?.record){modal.close();say('Сначала останови запись');return}
    const index=playing?Math.max(0,step>>5):page==='edit'?bar:0;
    stop();
    duet={o:Duo.defaults(d,scene(),page==='edit'?tid:null),index,only:false,on:false,step:-1};
    modal.scrollTop=0;
    duetBuild();duetView();return;
  }
  if(!duet)return;
  const {o}=duet;
  duet.expanded=$('#duetSetup').open;
  if(id==='listen'){if(!duet.on)return duetPlay();duetStop()}
  if(id==='apply')return endDuet(true);
  if(id==='next'||id==='prev'){
    o.variant=Math.max(1,o.variant+(id==='next'?1:-1));duetBuild();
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
  if(o.keep&&!Duo.active(scene(),o[o.keep]))o.keep='';
  duetBuild();duetView();
  modal.querySelector('[data-duet="'+key+'"]')?.focus({preventScroll:true});
});
modal.addEventListener('cancel',e=>{if(duet){e.preventDefault();endDuet(false)}});
modal.addEventListener('close',()=>{if(duet&&!modal.open)endDuet(false)});
window.addEventListener('pagehide',()=>{if(duet)endDuet(false)});
