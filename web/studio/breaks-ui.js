// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const BreakBrowser=(()=>{
  const bank=StudioBreaks,root='./breaks/';
  let view=null;

  function render(){
    const v=view;
    if(!v.groups){
      popup('Банк брейков',v.error?'<p role="alert">'+esc(v.error)+'</p>'+btn('breaks:retry','Повторить'):
        '<p role="status">Открываю каталог…</p>',v.back);
      return;
    }
    const pos=modal.scrollTop,focus=document.activeElement?.dataset.do;
    const mark=(key,name,active)=>btn('breaks:'+key,name,active?'on':'soft','','aria-pressed="'+active+'"');
    const item=v.item,ready=item&&v.cache.has(item)&&!v.job;
    const modeBar=d.tracks.length?'<div class="pair bankModes">'+
      mark('solo','Только брейк',v.original)+mark('scene','Со сценой · '+d.bpm+' BPM',!v.original)+'</div>':
      '<small>Пустой проект примет темп выбранного брейка.</small>';
    const rows=v.groups.map(({A,B},i)=>{
      const selected=item===A||item===B;
      const pick=f=>{
        const current=item===f,on=current&&v.on;
        return btn('breaks:'+f.variation+':'+i,ico(on?'stop':'play',13)+f.variation,current?'on':'soft',
          (on?'Стоп · ':'Слушать · ')+f.title+' '+f.variation,'aria-pressed="'+on+'"');
      };
      return '<div class="bankRow'+(selected?' picked':'')+'"><div><b>'+esc(A.title)+'</b>'+
        '<small>'+bank.genres[A.genre]+' · '+A.bpm+' BPM</small></div>'+pick(A)+pick(B)+
        (selected?'<i id="bankProgress"></i>':'')+'</div>';
    }).join('');
    const status=v.error||(v.job?'Загрузка…':item?item.title+' '+item.variation+' · '+(d.tracks.length?d.bpm:item.bpm)+' BPM после добавления':
      'Прослушай A или B. Повторное нажатие остановит звук.');
    const name=item?'Добавить '+item.variation:'Добавить';
    popup('Банк брейков',modeBar+'<div class="bankRows">'+rows+'</div>'+
      '<div class="bankActions"><small role="status">'+esc(status)+'</small><div class="pair">'+
      btn('breaks:add',ico('plus',17)+name,'primary','Добавить выбранный брейк в сцену',ready?'':'disabled')+
      btn('breaks:pair','A → B · 2 сцены','','A в эту сцену, B в её копию',ready?'':'disabled')+'</div></div>',v.back);
    modal.querySelector('[data-do="'+focus+'"]')?.focus({preventScroll:true});
    modal.scrollTop=pos;
  }

  function halt(){
    view.job?.abort();view.job=null;
    if(view.on){ticket++;send({type:'stop'});view.on=false}
  }
  function finish(items=null,resume=true){
    const v=view;
    halt();view=null;modal.classList.remove('bankModal');modal.close();
    send({type:'mode',value:mode});send({type:'click',value:click});
    if(items){
      change(()=>{
        const t=bank.install(d,scene(),...items);
        // change() draws before enter(). A sound editor may still have
        // a pad selected that does not exist in this smaller bank.
        tid=t.id;bar=0;filter='';resetEditor();
        if(solo.size)solo.add(tid);
      },true);
      enter(tid,0,'part');
    }else sync(true);
    if(resume&&v.resume)play(sid,items?0:v.at);
  }

  // Audition a temporary clip through the actual sampler, including its
  // slice gates, repitch, sidechains and the existing scene's mix.
  function audition(v,loaded){
    // A solo audition needs neither a copy of the scene nor a transfer
    // of all the project's PCM buffers on every A/B switch.
    const s=v.original?{id:sid,bars:loaded.item.bars,clips:{}}:copy(scene());
    const doc={...d,scenes:[s],tracks:v.original?[]:d.tracks.slice(),assets:v.original?{}:{...d.assets}};
    const t=bank.install(doc,s,loaded);
    sendAssets(doc);
    send({type:'load',doc:StudioAudio.prepare(doc)});
    send({type:'solo',ids:v.original?[t.id]:solo.size?[...solo,t.id]:[]});
    send({type:'mode',value:'loop'});send({type:'click',value:false});
    v.on=true;send({type:'play',id:sid,bar:0,ticket:++ticket});
  }
  async function fetchFile(path,signal){
    const r=await fetch(root+path,{signal,mode:'same-origin'});
    if(!r.ok)throw Error('Не удалось загрузить файл');
    return r;
  }
  async function load(pair=false){
    halt();
    const v=view,job=new AbortController();
    v.job=job;v.error='';render();
    const active=()=>view===v&&v.job===job&&modal.open;
    const timer=setTimeout(()=>job.abort(),12000);
    try{
      if(!v.groups){
        const data=await (await fetchFile('manifest.json',job.signal)).json();
        if(active())v.groups=bank.catalog(data);
      }else{
        // Unlock audio while the tap is still a user gesture. Failed audio
        // must not prevent loading a valid clip for editing.
        const ready=!pair&&audio().then(()=>true,()=>false);
        const items=pair?[v.row.A,v.row.B]:[v.item];
        for(const item of items){
          if(v.cache.has(item))continue;
          const bytes=await (await fetchFile(item.path,job.signal)).arrayBuffer();
          const loaded=await bank.decode(item,bytes);
          if(!active())return;
          v.cache.set(item,loaded);
        }
        if(!active())return;
        if(pair)return finish(items.map(f=>v.cache.get(f)));
        // On a suspended audio context resume() can remain pending even
        // after download. Keep the decoded file usable for import.
        const running=await Promise.race([ready,new Promise(resolve=>{
          if(job.signal.aborted)resolve(false);
          else job.signal.addEventListener('abort',()=>resolve(false),{once:true});
        })]);
        if(!active())return;
        if(running)audition(v,v.cache.get(v.item));
        else v.error='Звук недоступен. Можно добавить брейк.';
      }
    }catch(error){
      if(!active())return;
      v.error=error.name==='AbortError'?'Время ожидания вышло':error.name==='Error'?error.message:
        'Файл недоступен. Проверь подключение.';
    }finally{
      clearTimeout(timer);
      if(active()){v.job=null;render()}
    }
  }
  function action(id,arg){
    if(id==='open'){
      if(recording||starting?.record)return popup('Идёт запись','<p>Останови запись перед прослушкой брейков.</p>');
      view={resume:playing,at:playing?Math.max(0,step>>5):bar,cache:new Map(),original:true,
        back:modal.open?'breaks:back':''};
      stop();modal.classList.add('bankModal');return load();
    }
    const v=view;
    if(!v)return;
    if(id==='back'){finish();return chooseEngine(false)}
    if(id==='retry')return load();
    if(id==='A'||id==='B'){
      v.row=v.groups[arg];
      if(v.item===v.row[id]&&(v.on||v.job)){halt();return render()}
      v.item=v.row[id];return load();
    }
    if(id==='scene'||id==='solo'){
      v.original=id==='solo';
      return v.on?load():render();
    }
    if(!v.job&&v.cache.has(v.item)){
      if(id==='add')return finish([v.cache.get(v.item)]);
      if(id==='pair')return load(true);
    }
  }
  function clock(step){
    const el=$('#bankProgress');
    if(el)el.style.transform='scaleX('+((step%64+1)/64)+')';
  }
  modal.addEventListener('cancel',e=>{if(view){e.preventDefault();finish()}});
  modal.addEventListener('close',()=>{if(view&&!modal.open)finish()});
  window.addEventListener('pagehide',()=>{if(view)finish(null,false)});
  return {action,clock,playing:()=>view?.on,close:()=>{if(view){finish();return true}}};
})();
