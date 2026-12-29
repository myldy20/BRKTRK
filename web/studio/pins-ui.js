// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const Pins=StudioPins;
function pinToggle(m){
  const count=Pins.count(m.pins);
  return btn('pin:open',ico('pin',15)+(m.pinOpen?'Готово':'Закрепить')+(count?' · '+count:''),
    (m.pinOpen||count?'on':'soft')+' pinToggle','','aria-expanded="'+!!m.pinOpen+'"');
}
function pinScope(m){
  const band=m===duet;
  const [from,to]=band?[0,scene().bars*32]:Ideas.bounds(scene(),track(),m.o);
  const rows=[];
  if(band?m.o.keep!=='bass':!isKit())rows.push('part');
  if(band?m.o.keep!=='kit':isKit())rows.push(...Pins.drums);
  if(!rows.includes(m.pinRow))m.pinRow=rows[0];
  const row=m.pinRow;
  const min=from>>5,max=(to-1)>>5;
  const index=m.pinBar=clamp(m.pinBar??min,min,max);
  const original=m.before||!m.draft;
  let notes;
  if(band){
    const s=original?duetScene():m.draft.scene;
    const id=m.draft.ids[row==='part'?'bass':'kit'];
    notes=Pins.expand(s,id,index);
  }else notes=(original?current():m.draft.clip).notes.filter(n=>n[0]>=from&&n[0]<to&&n[0]>>5===index);
  return {rows,row,notes,index,min,max,from,to,original};
}
function pinGrid(m){
  const {rows,row,notes,index,min,max,from,to,original}=pinScope(m);
  const names={part:'Бас',kick:'Бочка',snare:'Малый',other:'Прочие'};
  const choices=rows.length===1?'':'<div class="pinRows">'+rows.map(k=>
    btn('pin:row:'+k,names[k]+(m.pins[k].size?' · '+m.pins[k].size:''),row===k?'on':'soft','','aria-pressed="'+(row===k)+'"')).join('')+'</div>';
  const cells=range(16).map(i=>{
    const x=index*32+i*2,held=m.pins[row].has(x);
    const hit=m.pins[row].get(x)||Pins.cell(notes,row,x);
    const val=hit.length?(row==='part'&&(m===duet||!sliced())?pitch(hit[0][1]):'●'):'–';
    const label='Шаг '+(i+1)+' · '+(hit.length?val:'пауза')+(held?' · закреплено':'');
    return btn('pin:step:'+x,'<small>'+(i+1)+'</small><b>'+val+'</b>'+(held?ico('pin',11):''),
      'pinStep '+(held?'held':hit.length?'hit':''),label,'aria-pressed="'+held+'" '+(x+1<from||x>=to?'disabled':''));
  }).join('');
  return '<section class="pinPanel">'+choices+
    '<div class="row pinNav">'+(min<max?ib('pin:prev','left','К предыдущему такту'):'')+
    '<small>Такт '+(index+1)+' · '+(original?'Оригинал':m===duet?'Вариант '+letter(m.o.slot):'Вариант '+(m.index+1))+'</small>'+
    (min<max?ib('pin:next','right','К следующему такту'):'')+'</div>'+
    '<div class="pinGrid">'+cells+'</div>'+
    '<div class="row pinBatch">'+(from<=index*32&&to-index*32>=16?btn('pin:first','Доли 1–2','soft'):'')+
    btn('pin:clear','Снять все','soft','',''+(Pins.count(m.pins)?'':'disabled'))+'</div>'+
    '<small>Нажми на удар или паузу. Закреплённые шаги останутся при смене варианта.</small></section>';
}
function pinAction(id,arg){
  const m=duet||idea;if(!m)return;
  m.expanded=$(duet?'#duetSetup':'#ideaSettings').open;
  if(id==='open'){
    m.pinOpen=!m.pinOpen;
    if(m.pinOpen)m.pinBar=duet?m.index:m.view;
  }else{
    const {row,notes,index,min,max}=pinScope(m);
    if(id==='row')m.pinRow=arg;
    if(id==='next'||id==='prev')m.pinBar=id==='next'?(index===max?min:index+1):(index===min?max:index-1);
    if(id==='clear')m.pins=Pins.create();
    if(id==='step'){
      const x=+arg;
      if(m.pins[row].has(x))m.pins[row].delete(x);
      else Pins.hold(m.pins,notes,row,x);
    }
    if(id==='first'){
      for(let x=index*32;x<index*32+16;x+=2)if(!m.pins[row].has(x))Pins.hold(m.pins,notes,row,x);
    }
    if(['step','first','clear'].includes(id)){
      if(duet){
        // Keep the take we just liked. The other arrangements must now
        // listen to that player, even if we auditioned them before.
        m.pinRevision=(m.pinRevision||0)+1;
        const heard=m.cache[m.o.slot];
        m.cache=[];m.history=[];
        if(!m.before)m.cache[m.o.slot]=heard;
        duetBuild();
      }else if(m.draft){m.stale=false;ideaPinned();if(m.on)ideaLoad()}
    }
  }
  if(duet)duetView();else ideaView();
}
