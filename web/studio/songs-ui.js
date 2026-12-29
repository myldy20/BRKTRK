// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Audition borrows the transport. Only an explicit Open enters the undo
// history, changes the editor selection or writes to the browser draft.
const SongBrowser=(()=>{
  const {list}=StudioSongs;
  let pending=null,preview=null;
  function show(){
    halt();
    const rows=list.map(m=>{
      const label='<span><b>'+esc(m.name)+'</b><small>'+esc(m.style)+' · '+m.bpm+' BPM</small></span>';
      return (m.heading?'<h3>'+esc(m.heading)+'</h3>':'')+'<div class="songRow">'+
        btn('demo:listen:'+m.id,ico('play',16)+label,'songPlay','Слушать · '+m.name,'aria-pressed="false"')+
        btn('demo:pick:'+m.id,'Открыть','soft','Открыть · '+m.name)+'</div>';
    }).join('');
    popup('Демо-песни','<div class="songList">'+rows+'</div>'+
      '<small>Можно слушать целиком. Текущий проект останется на месте.</small>','demo:back');
  }
  function mark(m,state){
    const open=modal.querySelector('[data-do="demo:open:'+m.id+'"]');
    if(open){
      open.disabled=state==='wait';
      open.textContent=open.disabled?'Загрузка…':'Открыть';
    }
    const el=modal.querySelector('[data-do="demo:listen:'+m.id+'"]');
    if(!el)return;
    el.setAttribute('aria-pressed',String(!!state));
    el.title=(state?'Стоп · ':'Слушать · ')+m.name;
    el.setAttribute('aria-label',el.title);
    el.querySelector('svg').outerHTML=ico(state?'stop':'play',16);
    el.querySelector('small').textContent=state==='wait'?'Загрузка…':m.style+' · '+m.bpm+' BPM';
  }
  function halt(){
    if(pending){pending.controller.abort();mark(pending.meta,'');pending=null}
    if(!preview)return;
    mark(preview.meta,'');preview=null;ticket++;
    send({type:'stop'});sync(true);
    send({type:'mode',value:mode});send({type:'click',value:click});
  }
  function clock(e){
    if(!preview)return false;
    if(!e.playing){halt();return true}
    if(e.step>=0&&e.step%8===0){
      const {meta,doc}=preview;
      const info=modal.querySelector('[data-do="demo:listen:'+meta.id+'"] small');
      const s=doc.scenes.find(s=>s.id===e.scene);
      if(info&&s)info.textContent=s.name+' · '+(1+Math.floor(e.step/32))+' / '+s.bars;
    }
    return true;
  }
  async function load(m,signal){
    let bank;
    if(m.bank){
      const r=await fetch(m.bank,{mode:'same-origin',signal});
      if(!r.ok)throw Error();
      bank=await r.json();
    }
    return StudioSongs.create(m,bank);
  }
  async function action(cmd,id){
    const m=list.find(entry=>entry.id===id);
    const toggle=cmd==='listen'&&(pending?.meta===m||preview?.meta===m);
    halt();
    if(toggle)return;
    if(cmd==='back')return showProject();
    if(!m)return;
    if(recording||starting?.record)return say('Сначала останови запись WAV');
    if(cmd==='pick'){
      popup('Открыть «'+m.name+'»?','<p>Проект «'+esc(d.name)+'» заменится и в автосохранении.</p>'+
        btn('save',ico('save')+'Скачать текущий .brks')+
        pair(btn('example','Назад к демо'),btn('demo:open:'+m.id,'Открыть','primary')),'example');
      return;
    }
    const job=pending={meta:m,controller:new AbortController()};
    const timer=setTimeout(()=>job.controller.abort(),12000);
    const listen=cmd==='listen';
    mark(m,'wait');
    try{
      if(listen){
        stop();
        try{await audio()}catch{
          if(job===pending&&modal.open){halt();say('Нет звука. Проверь разрешение браузера.')}
          return;
        }
      }
      if(job!==pending||!modal.open)return;
      const doc=await load(m,job.controller.signal);
      if(job!==pending||!modal.open)return;
      if(job.controller.signal.aborted)throw Error();
      if(!listen){
        pending=null;
        return replaceProject(doc,m.id==='groove'?'loop':'song');
      }
      preview={meta:m,doc};
      sendAssets(doc);send({type:'load',doc:StudioAudio.prepare(doc)});
      send({type:'solo',ids:[]});send({type:'mode',value:'song'});send({type:'click',value:false});
      mark(m,'play');
      send({type:'play',id:doc.scenes[0].id,bar:0,ticket:++ticket});
      pending=null;
    }catch{
      if(job===pending&&modal.open){
        halt();say('Не удалось загрузить демо. Попробуй ещё раз.');
      }
    }finally{clearTimeout(timer)}
  }
  modal.addEventListener('cancel',halt);
  modal.addEventListener('close',()=>{if(!modal.open)halt()});
  window.addEventListener('pagehide',halt);
  return {show,action,clock,halt};
})();
