// SPDX-License-Identifier: GPL-3.0-only
// Hand-written scores. Each factory makes an independent Studio v1 project.
// A beat is four steps here. Half steps use the native 1/32 grid, offsets
// (including strums) and exact gates use Studio's 480 ticks per beat.
'use strict';
globalThis.StudioSongs=(()=>{
  const S=Studio;
  function song(name,bpm,swing=0,gain=-3){
    const d=S.project();
    Object.assign(d,{name,bpm,swing});
    d.master.gain=gain;
    let next=d.scenes[0];
    function track(engine,preset,name,gain,pan=0,mix={},fx=[]){
      const t=S.patch(S.add(d,engine),engine,preset);
      Object.assign(t,{name,gain,pan,fx:[]},mix);
      for(const [type,params] of fx)StudioFX.add(t,type,params);
      return t;
    }
    function scene(name,bars){
      const s=next||S.addScene(d);next=null;
      Object.assign(s,{name,bars});
      return s;
    }
    return {d,track,scene};
  }
  function hit(s,t,x,p,len=1,v=96,offset=0,repeat=1){
    const n=S.note(x*2,p,len*2,v);
    if(offset)n.push(offset,len*120-6);
    n[5]=repeat;
    S.clip(s,t.id).notes.push(n);
  }
  // [step, pitch or voicing, duration, velocity, ticks between strings]
  function line(s,t,bar,rows,transpose=0,scale=1){
    for(const [x,p,len=1,v=96,strum=0] of rows){
      const chord=Array.isArray(p)?p:[p];
      chord.forEach((key,i)=>hit(s,t,bar*16+x,key+transpose,len,Math.round(v*scale),i*strum));
    }
  }
  function kit(s,t,bar,p,pattern,v=104,lag=0){
    // X accent, x normal, o light, . ghost, r double and t triplet.
    const strength={X:1,x:.82,o:.59,'.':.35,r:.72,t:.79};
    for(let i=0;i<pattern.length;i++){
      const k=pattern[i],x=bar*16+i;
      if(k!=='-')hit(s,t,x,p,1,Math.round(strength[k]*v),x?lag:0,k==='r'?2:k==='t'?3:1);
    }
  }
  function curve(s,t,key,...points){
    const c=S.clip(s,t.id);
    (c.lanes??={})[key]={on:true,smooth:true,points:points.map(([x,y])=>[x*2,y])};
  }
  function local(s,t,index){
    const sound=S.isolate(s,t);
    sound.preset=index;sound.params={...S.spec(t.engine).presets[index].parameterSnapshot};
  }
  function duck(t,k,depth,release=140){
    Object.assign(t,{source:k.id,duck:depth,duckMode:'low',release});
    if(k.engine==='sample')t.duckKick=true;
  }

  // D minor. A clipped low D and a high, falling answer leave the fourth
  // beat open. In the chorus the upper voice stretches over the riff.
  function contact(meta){
    const {d,scene,track}=song(meta.name,meta.bpm,0,-4);
    const drums=track('kit',-1,'Ударные',91,0,{room:17},[
      ['comp',{threshold:63,ratio:30,attack:32,release:12,makeup:14}],['eq',{low:54,mid:48,high:55}]]);
    Object.assign(drums.params,{shell:1,tone:.39,tail:.53,snap:.46});
    const low=track('steel',5,'Бас',42,0,{},[['drive',{amount:19}],['low',{freq:78}]]);
    const guitar=track('steel',1,'Ритм',64,-21,{},[
      ['amp',{gain:49,tight:56,tone:61,level:53}],['eq',{mid:45,high:56}],['high',{freq:22}]]);
    const answer=track('steel',0,'Октавы',59,27,{room:15},[
      ['amp',{gain:30,tight:60,tone:59,level:49}],['dub',{time:25,feedback:30,mix:13}]]);
    const lead=track('prism',3,'Верхний голос',66,4,{echo:20,room:22},[['high',{freq:41}],['low',{freq:83}]]);
    const keys=track('fm4',1,'Послезвук',58,-13,{room:34,echo:19});
    duck(low,drums,38,96);
    const riff=[
      [[0,38,2,120],[3,38,1,88],[4.5,38,1,105],[6,44,1,112],[7,43,2,119],[10,38,1,91],[11,41,1,102]],
      [[0,38,1.5,120],[3,38,1,98],[5,50,1,107],[6,48,2,119],[9,43,1,90],[10.5,44,1,96],[12,41,2,115],[15,36,1,86]],
      [[0,38,2,120],[3,38,1,94],[4.5,38,1,101],[6,44,1,103],[7,43,2,115],[10,38,1,98],[11,41,1,100]],
      [[0,46,3,114],[4,45,2,98],[7,41,1,107],[8,40,1,80],[9,38,1,115],[11,38,.5,96],[12,38,1,115]]
    ];
    const chord=p=>[p,p+7,p+12];
    const call=[[0,69,5,110],[6,72,1,85],[7,74,3,115],[11,77,3,99],[15,76,1,87]];
    const chorus=[call,[[0,76,3],[4,74,2],[7,69,6,111],[14,67,1],[15,65,1]],
      [[0,64,3],[3,65,1],[5,69,6,115],[12,72,3,94]],
      [[0,70,5],[6,69,1],[7,67,2],[10,64,3],[14,61,1,88],[15,62,1,98]]];
    const masks=['X--x--oX--ox----','X--x--X--o--X--x','X--x--oX--ox--o-','X---x--o-X-xX---'];
    function band(s,b,style,fill=false){
      const i=b%4,open=style==='open',slow=style==='half';
      kit(s,drums,b,36,open?['X--o--x-X--x--x-','X---x--X--x----x','X--o--x-X--x-x--','X--x--x---X-----'][i]:slow?'X-----x--X--o---':masks[i],120);
      kit(s,drums,b,38,slow?'-------.X----o--':fill?'----X--.---oX-r-':i%2?'--.-X----o--X--.':'----X--.--.-X---',118,7);
      kit(s,drums,b,open?51:42,fill?'X-o-x-o-X-o-----':slow?'X---x---X---x---':i%2?'x-o-X--oX-o-x---':'X-o-x-o-X--ox-o-',open?78:85,-3);
      if(!fill&&!slow)hit(s,drums,b*16+(i%2?14:6),46,2,68);
      if(!b||open&&i===0)hit(s,drums,b*16,49,2,96);
      if(fill)line(s,drums,b,[[13,48,1,104],[14.5,45,.5,92],[15,43,.5,106],[15.5,41,.5,119]]);
    }
    const hook=scene('Контакт',4);
    const verse=scene('Рифф с ответом',4);
    const wide=scene('В полный голос',8);
    const air=scene('Обрыв',4);
    const reprise=scene('Возврат',4);
    const end=scene('Точка',2);
    for(const s of [hook,verse]){
      for(let i=0;i<4;i++){
        const r=riff[i];
        band(s,i,'riff',i===3);
        line(s,low,i,r,-12);
        line(s,guitar,i,r.map(([x,p,l,v])=>[x,l>=1.5?chord(p):p,l,v,6]));
        if(i%2===0)line(s,answer,i,[[12,[62,74],1,115,6],[13.5,[60,72],1,88,6],[15,[57,69],.5,94,7]]);
        if(s===verse){
          line(s,keys,i,[[1,[[57,64,65],[55,60,64],[57,62,65],[53,58,62]][i],6,84,12]]);
          if(i%2)line(s,answer,i,[[1,53,2],[4,52,2],[7,50,4,102]]);
        }
      }
    }
    for(const s of [wide,reprise]){
      local(s,guitar,0);
      for(let b=0;b<s.bars;b++){
        const i=b%4,p=[46,41,48,45][i],rise=b>=4||s===reprise;
        band(s,b,'open',i===3);
        line(s,guitar,b,[[0,chord(p),6,114,10],[7,chord(p),3,96,8],[11,chord(p),4,108,7]]);
        line(s,low,b,[[0,p-12,6,118],[6,p-5,1],[7,p-12,3,108],[11,p-12,3,104],[14,[36,43,40,33][i],2,93]]);
        line(s,lead,b,rise&&i===3?[[0,70,3],[4,69,2],[7,76,4],[12,73,2],[14,74,2,120]]:chorus[i]);
        if(rise)line(s,answer,b,[[0,[53,53,55,52][i],6,102],[7,[57,57,60,57][i],3],[11,[62,65,64,61][i],4,108]]);
      }
    }
    for(let i=0;i<4;i++){
      const notes=[[50,57,64,65],[46,53,60,62],[43,50,57,58],[45,52,58,61]][i];
      line(air,keys,i,[[0,notes,9,99,19],[10,notes[2],2,79],[13,notes[1],2,90]]);
      if(i<2)line(air,answer,i,[[3,69,1,78],[6,65,3,85],[10,64,2],[13,62,3,82]]);
      else{
        band(air,i,'half',i===3);
        line(air,guitar,i,[[0,38,2,117],[6,38,1,108],[9,38,1,110],[12,i===2?43:45,2,118]]);
        line(air,low,i,[[0,notes[0]-12,9,119],[9,26,2],[12,i===2?31:33,2]]);
      }
    }
    curve(air,answer,'echo',[0,28],[27,62],[32,0]);
    line(end,guitar,0,riff[0]);line(end,low,0,riff[0],-12);band(end,0,'riff');
    line(end,answer,0,[[12,74,1],[13.5,72,1],[15,69,1]]);
    line(end,guitar,1,[[0,chord(38),6,121,7]]);hit(end,low,16,26,7,123);
    hit(end,drums,16,36,1,122);hit(end,drums,16,49,1,98);hit(end,lead,16,62,5,107);
    return d;
  }

  // The only external asset is the two-take project already in the Live
  // bank. Reuse its PCM and hand cuts. Every saved song is self-contained.
  function traffic(meta,breaks){
    if(!S.valid(breaks)||breaks.name!=='Copperwire')throw Error('Нужен брейк Copperwire');
    const {d,scene,track}=song(meta.name,meta.bpm,0,-2.5);
    const kitId=breaks.tracks[0].id;
    const takes=breaks.scenes.map(s=>s.clips[kitId]);
    const k=track('sample',-1,'Copperwire',100,0,{swing:0,room:7},[['low',{freq:97}]]);
    k.asset='a'+d.next++;
    d.assets[k.asset]=S.copy(breaks.assets[breaks.tracks[0].asset]);
    const sub=track('bass',1,'Саб',72);
    const reese=track('swarm',1,'Ответ',83,0,{},[
      ['high',{freq:31}],['fold',{gain:37,body:83,mix:31}],['phaser',{rate:24,mix:21}]]);
    const pad=track('prism',5,'Фонари',48,9,{room:26},[['high',{freq:40}]]);
    const bell=track('fm4',4,'Сигнал',47,-6,{echo:32,room:21},[['high',{freq:41}]]);
    const flicker=track('wire',2,'Отблеск',55,21,{room:14},[['dub',{feedback:35,duck:48,mix:21}]]);
    const rim=track('kit',-1,'Обод',68,0,{room:9});
    duck(sub,k,53,118);duck(pad,k,27,147);
    const chords=[[57,61,64,68],[54,57,61,64],[56,59,61,64],[56,59,62,65]];
    const roots=[42,50,45,49]; // The 808 and Reese patches sound one octave lower.
    const call=[
      [[0,73,2,108],[3,81,1,116],[5,80,1,82],[6,76,4,106],[11,73,1,79],[14,71,2,85]],
      [[1,69,3,105],[5,73,6,95],[12,68,2,72],[14,69,1,92]],
      [[0,73,2,102],[3,81,1,112],[5,80,1,82],[6,76,2],[9,83,4,114],[14,80,1,83]],
      [[0,77,2,106],[3,76,2,75],[6,74,3,91],[10,73,3,108]]
    ];
    function breakPart(s,b,take,cut){
      const src=takes[take],c=S.clip(s,k.id);
      // A scene has one slice map. All pairs inside it use that same take.
      c.slices??=S.copy(src.slices);
      for(const original of src.notes){
        if(cut&&original[0]>=48)continue;
        const n=original.slice();n[0]+=b*32;
        if(b&&n[0]%64===14)n[1]=71;
        c.notes.push(n);
      }
      if(cut){
        hit(s,k,16*b+24,66,2,122);
        hit(s,k,16*b+26,63,2,95,0,2);
        hit(s,k,16*b+28,70,2,111,0,3);
        hit(s,k,16*b+31,64,1,72);
      }
    }
    const inout=scene('На стекле',4),a=scene('Встречная',8),b=scene('Перестроение',4);
    const half=scene('Тоннель',4),c=scene('Обе полосы',8),chop=scene('Снос',4);
    const last=scene('На свет',8),end=scene('Габариты',2);
    for(const s of [inout,a,b,half,c,chop,last]){
      const thin=s===inout||s===half,heavy=s===b||s===chop;
      if(s===half)local(s,bell,7);
      if(!thin){
        for(let j=0;j<s.bars;j+=2)breakPart(s,j,+(heavy||s===c),j===s.bars-2);
        if(heavy){
          const m=s.clips[k.id].slices;
          m.pads[11].reverse=true;m.pads[14].tune=s===chop?4:-3;
        }
      }
      for(let j=0;j<s.bars;j++){
        const i=j%4,root=roots[i],ch=chords[i];
        if(!heavy)line(s,pad,j,[[0,ch,15,thin?93:76,8]]);
        if(thin){
          kit(s,rim,j,37,'--------X-----.-',98,7);
          kit(s,rim,j,42,j%2?'x--o-x-o--o-x---':'x---o-x-----o---',68);
          kit(s,rim,j,36,j%2?'X------o---x----':'X-----x---------',103);
          if(j===3)kit(s,rim,j,38,'----------.oorXX',95);
        }
        if(!thin||s===half||j>=2){
          const bass=[
            [[0,root,7,116],[9.5,root,2,93],[12,root+7,3,99]],
            [[0,root,4,110],[6,root-5,3,82],[10,root,6,108]],
            [[0,root,9,112],[10,root+7,2,85],[14,root,1.5,102]],
            [[0,root,5,108],[6,root,2,85],[9.5,root-5,3],[13,root-6,2,102]]
          ][i];
          line(s,sub,j,thin?[[0,root,11,96]]:bass);
        }
        if(!heavy&&(j<4||s!==a)){
          const phrase=(s===last&&j>3&&i===3)?[[0,77,2],[4,80,5,118],[10,85,4,105],[15,80,1]]:
            (s===c&&j<4?call[i].slice(0,3).map(([x,p,l,v])=>[x+2,p-12,l,v]):call[i]);
          line(s,bell,j,phrase,thin?-12:0,thin?.88:1);
        }
        if(heavy||s===c||s===last||j>=4){
          const snarl=heavy?[[0,root,3,110],[4,root+12,1,78],[7,root+7,2,98],[10,root,4,114],[15,root-1,1,88]]:
            i%2?[[6,root+7,2,85],[10,root,4,108]]:[[0,root,3,101],[9.5,root,2,104]];
          line(s,reese,j,snarl);
        }
        if(s===last||s===half||j>=4||heavy&&j%2){
          const pulse=i%2?[2,5,8,11,14]:[1,4,7,10,13,15];
          pulse.forEach((x,m)=>hit(s,flicker,j*16+x,ch[[2,1,0,3,1,2][m]]+12,1,m%3?68:97));
        }
      }
      if(heavy||s===last)curve(s,reese,'synth.tone',[0,22],[10,71],[16,28],[40,52],[55,26],[63,73]);
    }
    curve(a,k,'u1.freq',[0,66],[14,91],[32,100],[122,100]);
    curve(chop,k,'u1.freq',[0,94],[33,68],[56,98],[63,72]);
    curve(half,bell,'echo',[0,22],[43,52],[60,12]);
    line(end,pad,0,[[0,chords[0],20,86,11]]);hit(end,sub,0,42,12,113);
    line(end,bell,0,[[0,78,4,111],[6,73,2,71],[11,69,3,80],[15,66,4,63]]);
    hit(end,rim,0,36,1,114);hit(end,rim,0,49,2,82);
    return d;
  }

  // The 303 slides when the old gate overlaps the next attack. The
  // seven-sixteenth figure runs free against the four-on-the-floor kick.
  function lift(meta){
    const {d,scene,track}=song(meta.name,meta.bpm,12,-4);
    const drums=track('kit',-1,'Машина',73,0,{},[['drive',{amount:9}],['eq',{low:54,high:47}]]);
    Object.assign(drums.params,{tone:.41,tail:.37,snap:.71});
    const acid=track('acid',6,'303',73,0,{},[['phaser',{mix:24,width:60}],['dub',{mix:16,feedback:31,duck:72}]]);
    const sub=track('bass',3,'Импульс',56,0);
    const stab=track('phase',4,'Створки',64,-22,{room:23},[['high',{freq:40}],['chorus',{mix:28}]]);
    const vox=track('vox',7,'Диспетчер',92,11,{room:13},[['dub',{mix:32,time:50,filter:47,feedback:41}]]);
    const clock=track('chip',5,'Семь шагов',35,32,{echo:15},[['low',{freq:80}]]);
    duck(sub,drums,68);duck(acid,drums,41,108);
    const q=[
      [[0,40,2,117],[2,40,1,74],[3,52,3,119],[5,43,1,84],[7,40,1,94],[9,47,3,116],[11,46,1,71],[12,43,1,88],[14,40,1,109]],
      [[0,40,1,114],[1,40,1,74],[3,55,2,114],[4,52,1,90],[6,40,1,71],[7,40,3,113],[9,41,2,75],[11,47,1,94],[13,43,2,114],[15,38,1,83]],
      [[0,40,2,118],[2,40,1,69],[3,52,3,122],[5,43,1,86],[7,40,2,89],[10,58,2,118],[11,59,1,78],[13,55,1,93],[14,52,2,86]],
      [[0,41,3,118],[2,53,1,80],[4,48,2,100],[7,41,1,79],[8,41,1,117],[10,47,2,89],[12,43,3,118],[14,40,1,74],[15,40,1,70]]
    ];
    const chord=[[55,59,66],[52,59,62],[55,59,64],[53,60,64]];
    const top=[[[0,71,3,103],[4,67,1,78],[6,64,5,108]],[[2,59,2],[5,62,2],[8,64,4]],
      [[0,71,3,105],[4,67,1,91],[6,76,6,106],[14,74,1,72]],[[0,72,4,104],[6,65,2],[9,64,5,90]]];
    const start=scene('Вызов',4),run=scene('Вниз',8),skip=scene('Мимо этажа',4);
    const stop=scene('Между этажами',4),peak=scene('Минус первый',8),out=scene('Двери',4);
    for(const s of d.scenes){
      const full=s===peak||s===run,off=s===stop;
      if(s===skip||s===peak)local(s,acid,s===peak?8:7);
      if(s!==out){
        line(s,clock,0,[[0,76,1,89],[3,83,1,75],[5,79,.5,72]]);
        s.clips[clock.id].length=14;
      }
      for(let b=0;b<s.bars;b++){
        const i=b%4,x=b*16,fill=i===3,last=s===out&&fill;
        if(last){
          hit(s,drums,x,36,1,122);hit(s,acid,x,40,5,121);hit(s,vox,x,64,4,111);break;
        }
        if(!off){
          const beat=s===skip?'X--o--X---x--o--':fill?'X---X---X--x----':'X---X---X---X---';
          kit(s,drums,b,36,beat,124);
          kit(s,drums,b,42,full?'o.-x-o-xo.-x-o-x':'o---o---o---o-o-',63);
          kit(s,drums,b,46,fill?'--x---x---x-----':'--x---x---x---x-',66,4);
          if(s!==start||b>=2){
            kit(s,drums,b,39,'----X-------X---',105,9);
            kit(s,drums,b,38,fill?'----o------.X-rx':'----o----.--o---',102);
          }
          if(full||s===skip){
            kit(s,drums,b,37,i%2?'---o---x-----o-x':'-o---x---o-x----',69,-4);
            line(s,sub,b,[[2,i===3?53:52,2,110],[6,52,1,89],[10,i===3?47:52,2,105],[14,47,1,84]]);
          }
        }else{
          kit(s,drums,b,43,'X-----x---o-----',87);
          if(b===3)kit(s,drums,b,38,'--------..ooxrtt',105);
        }
        if(!off||b>=2){
          const notes=s===skip?q[i].filter(([p])=>p<8).concat([[9,52,3,124],[11,59,1,72],[14,41,1,114]]):
            s===peak&&b>3?q[i].map(([x,p,l,v])=>[x,p+(x===7||x===14?12:0),l,v]):q[i];
          line(s,acid,b,notes);
        }
        if(s!==start&&s!==out)line(s,stab,b,off?[[0,chord[i],9,85,10]]:
          [[3,chord[i],1,104,5],[11,chord[i],1,85,4],[14,chord[i],1,74,5]]);
        if(off||s===peak||s===run&&b>=4)line(s,vox,b,top[i],off?-12:0);
      }
    }
    curve(start,acid,'synth.tone',[0,13],[23,21],[46,48],[62,29]);
    curve(run,acid,'synth.tone',[0,32],[29,43],[45,24],[62,69],[68,25],[86,42],[113,64],[127,22]);
    curve(skip,acid,'synth.resonance',[0,50],[41,94],[62,64]);
    curve(stop,acid,'synth.tone',[0,10],[32,15],[56,53],[63,79]);
    curve(stop,clock,'gain',[0,22],[46,48],[61,0]);
    curve(peak,acid,'synth.tone',[0,42],[15,55],[29,29],[57,71],[69,32],[100,58],[119,44],[126,68]);
    curve(out,acid,'synth.tone',[0,49],[39,18],[48,12]);
    return d;
  }

  // Grieg, Op. 46 IV, Edition Peters plate 9563, pp. 16–17.
  // Keep the march at one tempo. The percussion subdivisions accelerate.
  function king(meta){
    const {d,scene,track}=song(meta.name,meta.bpm,0,-3);
    const string=track('wire',5,'Пиццикато',79,-11,{room:22});
    const k=track('kit',-1,'Погоня',83,0,{room:8},[['comp',{threshold:60,makeup:18,release:10}]]);
    Object.assign(k.params,{shell:1,tail:.33,snap:.59});
    const bass=track('bass',2,'Шаги',63);
    const teeth=track('fm4',9,'Язычок',65,12,{room:17},[['low',{freq:85}]]);
    const mob=track('swarm',4,'Толпа',67,-6,{room:9},[['high',{freq:37}],['low',{freq:82}]]);
    const crash=track('steel',0,'Удары',45,13,{},[['amp',{gain:55,tight:56,level:52}]]);
    duck(bass,k,43,110);
    const a=[
      [47,49,50,52,54,50,54,null],
      [53,49,53,null,52,48,52,null],
      [47,49,50,52,54,50,54,59],
      [57,54,50,54,57,null,null,null]
    ];
    const b=[
      [54,56,58,59,61,58,61,null],
      [62,60,62,null,61,58,61,null],
      [54,56,58,59,61,58,61,null],
      [62,60,62,null,61,null,null,null]
    ];
    const footsteps=scene('Крадучись',8),stairs=scene('По лестнице',8),turn=scene('Погоня',8);
    const hall=scene('Весь зал',8),rush=scene('Обвал',4),end=scene('Три удара',2);
    for(const [round,s] of [footsteps,stairs,turn,hall,rush].entries()){
      const middle=s===stairs;
      if(round===2){local(s,string,2);curve(s,string,'gain',[0,52],[126,61])}
      if(round>=3){local(s,teeth,5);curve(s,teeth,'gain',[0,70],[s.bars*16-1,81])}
      for(let j=0;j<s.bars;j++){
        const i=j%4,x=j*16,high=j>=4||s===rush;
        const up=high?12:0,root=middle?(i%2?49:54):(i===3&&!high?50:47);
        (middle?b:a)[i].forEach((key,n,bar)=>{
          if(key===null)return;
          const final=!middle&&i===3&&n===4&&high;
          const p=(final?47:key)+up;
          const l=n===4&&i===3?5:bar[n+1]===null?2:1;
          const v=(n===0||n===4?109:n%2?83:96)+(high?7:0);
          if(round<3)hit(s,string,x+2*n,p,l,v);
          if(round>=1)hit(s,teeth,x+2*n,p+(high?0:12),l,v);
          if(round>=3)hit(s,mob,x+2*n,p+(high?0:12),l,v);
        });
        for(let z=0;z<4;z++)hit(s,bass,x+4*z,root+(z%2?7:0),round===0?2:3,z%2?84:112);
        if(round===0){
          kit(s,k,j,43,'X-------x-------',70);
          if(high)kit(s,k,j,37,'----x-------x---',72);
        }else{
          kit(s,k,j,36,round===1?'X-----x---X-----':i%2?'X--o--X--x----x-':'X----o-X--x----o',121);
          kit(s,k,j,38,round===1?'--------X------.':i===3?'----X--o--.oX-rt':'----X--.-o--X--.',119,3);
          kit(s,k,j,round>=3?51:42,round===1?'x---x---x-o-x---':round===2?'x-o-X-oxx-o-x-o-':'XooxX.oxXooxX.ox',81);
          if(!i)hit(s,k,x,49,1,94);
        }
        if(round>=2){
          const p=root-12;
          line(s,crash,j,[[0,[p,p+7],2,111,5],[6,p,1,92],[8,[p,p+7],2,104,6],[14,p,1,93]]);
          if(round>=3)kit(s,k,j,35,i===3?'--x---x--x-xxrrr':'-x-x--x-o--x-xx-',99);
        }
      }
    }
    curve(footsteps,string,'gain',[0,70],[58,84],[127,98]);
    curve(hall,mob,'u2.freq',[0,65],[45,80],[127,95]);
    curve(rush,teeth,'echo',[0,8],[46,29],[61,5]);
    for(const x of [0,6,12]){
      hit(end,k,x,36,1,126);hit(end,k,x,49,2,91);hit(end,k,x,38,1,114);
      hit(end,bass,x,47,4,120);
      line(end,crash,0,[[x,[35,42,47],3,122,6]]);
      line(end,mob,0,[[x,[59,62,66],x===12?9:2,98]]);
    }
    return d;
  }

  // Joplin, The Entertainer, John Stark & Son, 1902, pp. 2–3.
  // Two printed 2/4 measures per Studio bar. Keep the anticipations
  // across the beat, put the stride chords on their own editable lane.
  function rag(meta){
    const {d,scene,track}=song(meta.name,meta.bpm,3,0);
    const lead=track('chip',0,'Солист',58,-6,{room:12},[['low',{freq:80}]]);
    const stride=track('steel',6,'Левая рука',59,0);
    const keys=track('fm4',1,'Аккорды',56,17,{room:15},[['high',{freq:31}]]);
    const pin=track('wire',5,'Подголосок',43,-16,{room:18});
    const tick=track('kit',-1,'Чечётка',47,2,{room:13});
    Object.assign(tick.params,{tail:.24,snap:.41,tone:.63});
    const intro=scene('Три октавы',2),a=scene('Синкопа',8),again=scene('Синкопа · дуэт',8);
    const trio=scene('Вторая тема',8),coda=scene('На бис',4);
    const run=[[0,74,1,113],[1,76,1,100],[2,72,1,94],[3,69,2,114],[5,71,1,92],[6,67,2,108]];
    for(let i=0;i<3;i++){
      const phrase=run.map(([x,...more])=>[x+i*8,...more]);
      line(intro,lead,0,phrase,i===0?12:i===1?0:-12,1-i*.09);
      line(intro,pin,0,phrase,-i*12,1-i*.08);
    }
    line(intro,stride,1,[[8,43,1],[12,31,1,110],[14,43,1,98]]);
    line(intro,keys,1,[[12,[55,60,64,67],2,107,5],[14,[55,59],1]]);
    const pickup=[[14,62,1,82],[15,63,1,93]];
    line(intro,lead,1,[[12,79,2,114],...pickup]);
    const hook=[[0,64,1,98],[1,72,2,107],[3,64,1,86],[4,72,2,105],[6,64,1,79],[7,72,5,112]];
    const reply=[[0,79,1,114],[1,76,1,85],[2,77,1,90],[3,79,2,111],[5,74,1,81],[6,77,2,99],[8,76,5,107]];
    const rise=[[0,78,1,111],[1,81,1,89],[2,84,1,98],[3,88,2,112],[5,86,1,87],[6,84,1,90],[7,81,1,92],[8,86,5,107]];
    const ripple=[[0,79,1,106],[1,76,1,83],[2,77,1,91],[3,79,2,110],[5,76,1,84],[6,77,1,92],[7,76,1,88]];
    const wave=ripple.concat(ripple.map(([x,...n])=>[x+8,...n]));
    const first=[
      [...hook,[13,76],[14,77],[15,78]],[...reply,...pickup],
      [...hook,[14,81],[15,79]],[...rise,...pickup],
      [...hook,[13,76],[14,77],[15,78]],[...reply,[14,76],[15,77]],
      wave,[...reply,...pickup]
    ];
    const bHead=[[0,79,2,107],[2,81],[3,79,2,100],[5,76,1,86],[6,77],[7,78]];
    const second=[
      [...bHead,[8,79,2,104],[10,81],[11,79,2],[13,76],[14,72],[15,67]],
      [69,71,72,74,76,74,72,74,67,76,77,79,81,79,76,77].map((p,i)=>[i,p,1,i%4?82:104]),
      [...bHead,[8,79,2,104],[10,81],[11,79,2],[13,79],[14,81],[15,82]],
      [[0,83,1,112],[1,83,2],[3,83,2],[5,81],[6,77],[7,74],[8,79,5,110],[13,76],[14,77],[15,78]],
      [...bHead,[8,79,2],[10,81],[11,79,2],[13,76],[14,72],[15,67]],
      [[0,69],[1,71],[2,72],[3,74],[4,76],[5,74],[6,72],[7,74],[8,72,5],[13,67],[14,66],[15,67]],
      [[0,72,2],[2,69],[3,72,2],[5,69],[6,72],[7,69],[8,67],[9,72],[10,76],[11,79,2,112],[13,76],[14,72],[15,67]],
      [[0,69,2],[2,72,2],[4,76],[5,74,2],[7,72,5,114],...pickup]
    ];
    const C=[52,55,60],G=[53,55,59],F=[53,57,60],D=[54,57,60],A=[52,55,61];
    // Each pair of numbers is the root and fifth (or a walk into the next bass).
    const changes=[
      [[36,43,C],[38,43,G]],[[36,43,C],[36,43,C]],
      [[36,43,C],[38,39,G]],[[38,45,D],[43,38,G]],
      [[36,43,C],[38,43,G]],[[36,43,C],[36,40,C]],
      [[41,43,F],[45,44,[53,56,60]]],[[36,43,C],[36,43,G]]
    ];
    const changesB=[
      [[36,43,C],[36,43,C]],[[41,45,F],[38,43,G]],[[36,43,C],[36,45,A]],[[43,38,G],[36,43,C]],
      [[36,43,C],[36,43,C]],[[41,45,F],[36,43,C]],[[41,36,F],[36,43,C]],[[38,43,D],[36,43,C]]
    ];
    for(const s of [a,again,trio,coda]){
      const alt=s===trio;
      if(alt)local(s,lead,3);
      if(s===again)local(s,pin,2);
      for(let j=0;j<s.bars;j++){
        const i=j+(s===coda?4:0),last=s===coda&&i===7;
        let melody=(alt?second:first)[i];
        if(s===again&&i===7)melody=[...reply,[13,76],[14,77],[15,78]];
        if(last)melody=[...reply.slice(0,6),[8,76,2,103],[10,72,3,119]];
        line(s,lead,j,melody,alt?-12:0);
        if(s!==a)line(s,pin,j,melody.filter(([x])=>s===again||x<12),alt?0:-12,.86);
        const bars=(alt?changesB:changes)[i];
        for(let h=0;h<2;h++){
          const [root,fifth,voicing]=bars[h],x=h*8;
          if(last&&h){
            hit(s,stride,j*16+x,36,4,121);line(s,keys,j,[[x,C,4,105,7],[x+2,[60,64,67],2,92,5]]);
            continue;
          }
          line(s,stride,j,[[x,root,1.5,106],[x+4,fifth,1.5,94]]);
          line(s,keys,j,[[x+2,voicing,1.5,98,5],[x+6,voicing,1,78,7]]);
        }
        if(!last){
          kit(s,tick,j,37,'----X-------x---',99,7);
          kit(s,tick,j,42,i%2?'--x---o---x--.o-':'o-x-o-x-o-x-o-x-',73);
          if(s!==a)kit(s,tick,j,36,i%2?'X-----o-X----o--':'X-------X-------',95);
          if(i===7)kit(s,tick,j,38,'------------o.rx',85);
        }else hit(s,tick,j*16+10,37,1,116);
      }
    }
    return d;
  }

  // The Songs of Scotland II (Wood, 1869), J. T. Surenne, pp. 36–37.
  // Stretch each 2/4 bar to four beats and keep the dotted rhythms and
  // pickups of the vocal line. New chords under the second half.
  function auld(meta){
    const {d,scene,track}=song(meta.name,meta.bpm,0,-1);
    const piano=track('fm4',1,'Старая лента',98,-5,{room:24,echo:11},
      [['chorus',{width:19,mix:22}],['low',{freq:85}]]);
    const kitTrack=track('kit',-1,'Щётки',68,0,{room:19,swing:18},[['low',{freq:85}]]);
    Object.assign(kitTrack.params,{shell:1,tone:.35,snap:.31,tail:.32});
    const bass=track('steel',6,'Бас',52);
    const guitar=track('steel',2,'Перебор',37,25,{echo:18,room:19},[['high',{freq:31}]]);
    const pad=track('prism',9,'Зимний свет',38,-12,{room:22},[['high',{freq:39}],['low',{freq:77}]]);
    const voice=track('phase',1,'Колокольчики',35,8,{room:35,echo:17},[['low',{freq:78}]]);
    duck(pad,kitTrack,28,260);
    const intro=scene('Снег',2),verse=scene('Куплет',8),chorus=scene('Хором',8);
    const tail=scene('За столом',4),end=scene('Окно',2);
    const tune=[
      [[0,65,5,106],[6,65,1.5,74],[8,65,3,91],[12,69,4,111]],
      [[0,67,5,98],[6,65,1.5,76],[8,67,3,90],[12,69,4,103]],
      [[0,65,3,89],[4,65,3,84],[8,69,3,102],[12,72,4,107]],
      [[0,74,11,110],[12,77,4,88]],
      [[0,72,5,111],[6,69,1.5,84],[8,69,3,92],[12,65,4,101]],
      [[0,67,5,97],[6,65,1.5,77],[8,67,3],[12,69,4,106]],
      [[0,65,5,101],[6,62,1.5,80],[8,62,4,85],[12,60,4,74]],
      [[0,65,10,104]]
    ];
    const refrain=[
      [[0,72,2,106],[2,69,5,86],[8,69,4,93],[12,65,4,83]],tune[1],
      [[0,72,2,108],[2,69,5,88],[8,69,4,94],[12,72,4,101]],tune[3],tune[4],tune[5],
      [[0,65,2,102],[2,62,5,92],[8,62,4,88],[12,60,4,81]],tune[7]
    ];
    // Voicings include the sounding bass, then the four left-hand notes.
    const F=[41,53,57,60,67],C=[36,52,55,58,62],Bb=[34,53,57,60,62],Dm=[38,53,57,60,64];
    const home=[F,C,Dm,Bb,F,C,Bb,F],choir=[Dm,[40,52,55,60,62],F,[43,53,58,62,69],
      [33,52,57,60,65],C,Bb,F];
    function strings(s,j,notes,soft=false){
      const [p,...ch]=notes;
      line(s,pad,j,[[0,ch,15,soft?61:77,13]]);
      [0,3,6,10,12,14].forEach((x,i)=>{
        if(soft&&i>3)return;
        hit(s,guitar,j*16+x,ch[[0,2,1,3,2,1][i]],i===3?5:3,[84,74,68,87,62,72][i],i%2?12:0);
      });
      if(!soft)line(s,bass,j,[[0,p,7,110],[8,p+7,3,82],[11,p,4,96]]);
    }
    strings(intro,0,Dm,true);strings(intro,1,Bb,true);
    line(intro,voice,0,[[0,81,4,86],[7,76,4,76],[12,77,2,79]]);
    line(intro,piano,1,[[12,60,4,93]]);
    for(const s of [verse,chorus,tail]){
      for(let j=0;j<s.bars;j++){
        const i=j+(s===tail?4:0),wide=s===chorus,soft=s===tail&&j>=2;
        const phrase=(wide?refrain:tune)[i];
        strings(s,j,(wide?choir:home)[i],soft);
        line(s,piano,j,phrase,0,soft?.85:1);
        if(wide||i===3)line(s,voice,j,phrase.filter(([x])=>x!==6),12,wide?.84:.64);
        if(!soft&&(j>=2||s!==verse)){
          kit(s,kitTrack,j,36,i%2?'X-----x--o------':'X------o--x-----',108);
          kit(s,kitTrack,j,37,'----X-------X---',108,13);
          kit(s,kitTrack,j,42,wide?'x-o.-ox-x-o.-ox-':'o---.-x-o---.-x-',72,4);
          if(wide)kit(s,kitTrack,j,38,i===7?'----x-----o-X-oo':'----x------.x---',84,16);
          if(i===3||i===7)hit(s,kitTrack,j*16+14,46,1,53);
        }
      }
    }
    hit(verse,piano,124,74,4,93);
    curve(chorus,pad,'u2.freq',[0,64],[46,91],[92,79],[126,64]);
    line(end,piano,0,[[0,[53,57,60,65],12,78,16],[10,69,3,60],[14,67,3,52]]);
    line(end,piano,1,[[1,65,6,71]]);strings(end,0,F,true);
    hit(end,voice,17,77,4,61);
    return d;
  }

  const list=[
    {id:'contact',heading:'Оригиналы',name:'Сухой контакт',style:'Альт-метал',bpm:108,build:contact},
    {id:'traffic',name:'Встречная',style:'Jungle',bpm:168,build:traffic,bank:'./breaks/sessions/Copperwire.brks'},
    {id:'lift',name:'Минус первый',style:'Acid techno',bpm:132,build:lift},
    {id:'king',heading:'Аранжировки',name:'В пещере горного короля',style:'Григ · Breakcore',bpm:178,build:king},
    {id:'rag',name:'The Entertainer',style:'Джоплин · Чиптюн',bpm:94,build:rag},
    {id:'auld',name:'Auld Lang Syne',style:'Фолк · Трип-хоп',bpm:82,build:auld},
    {id:'groove',heading:'С чего начать',name:'Первый грув',style:'Учебный пример',bpm:136,build:S.demo}
  ];
  function create(meta=list[0],bank){
    const doc=meta.build(meta,bank);
    // The scores are written by part. Editors expect chronological events.
    for(const s of doc.scenes)for(const c of Object.values(s.clips))
      c.notes.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    if(!S.valid(doc))throw Error('Некорректный проект демо');
    return doc;
  }
  return {list,create};
})();
