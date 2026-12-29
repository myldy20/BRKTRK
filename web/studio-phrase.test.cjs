// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const {runInThisContext}=require('node:vm');

async function test(){
  const {studioVoices}=await import('../scripts/build-studio-voices.mjs');
  runInThisContext(studioVoices());
  for(const name of ['fx','strip','slices','model','riff','phrase','audio'])require('./studio/'+name+'.js');
  const S=Studio,R=StudioRiff,P=StudioPhrase,A=StudioAudio,F=StudioFX;
  const d=S.demo(),s=d.scenes[0],[kit,t,keys]=d.tracks,id=t.id;
  const valid=scene=>assert.ok(S.valid({...d,scenes:[scene]}));
  const lane=(points,smooth=true)=>({on:true,points,smooth});
  const c=s.clips[id],drums=s.clips[kit.id];
  c.notes=[S.note(0,40),[16,43,3,86,100,1,-7,163],[16,50,2,108,75,2,19,119],S.note(28,45)];
  c.lanes={pan:lane([[6,-40],[18,70]]),echo:lane([[8,30]])};
  S.isolate(s,t);
  const backing=S.clip(s,keys.id);
  backing.length=64;backing.notes=[S.note(2,60),S.note(34,69)];
  backing.lanes={gain:lane([[0,80],[44,10]])};backing.silent=true;
  const saved=S.copy(s),a=P.append(s,id,0);
  valid(a);
  assert.deepEqual(s,saved);
  assert.equal(a.bars,2);
  assert.deepEqual(S.copyBar(a,id,1),c.notes);
  assert.deepEqual(a.clips[id].sound,c.sound);
  assert.deepEqual(a.clips[id].lanes.echo,c.lanes.echo);
  assert.deepEqual(a.clips[keys.id],{...backing,length:32});
  assert.deepEqual(a.clips[kit.id],{...drums,length:32});
  const engine=new A.Engine(48000),events=[];
  engine.command({type:'load',doc:A.prepare({...d,scenes:[a]})});
  engine.command({type:'play',id:a.id,ticket:1});
  engine.schedule=(ch,n)=>{if(ch.t.id===kit.id)events.push([engine.step,n[1]])};
  for(let i=0;i<64;i++)engine.tick();
  assert.deepEqual(events,drums.notes.map(n=>[n[0],n[1]]).concat(drums.notes.map(n=>[32+n[0],n[1]])));
  assert.deepEqual(P.repeat(s,id,1),s);

  // Repeating a short clip must stay in phase through the old bar line.
  // Appending a selected bar, on the other hand, starts at that bar's phase.
  for(const period of [1,2,7,13,15,16,21,32,39,64]){
    const scene=S.copy(s);scene.bars=2;
    const part=scene.clips[id];part.length=period;
    part.notes=[[0,42,1,80,100,1,-10,38]];
    if(period>1)part.notes.push(S.note(period-1,43));
    part.lanes={pan:lane([[0,20],...(period>2?[[2,-50]]:[])],false)};
    const repeat=P.repeat(scene,id,2),append=P.append(scene,id,0);
    for(const out of [repeat,append]){
      valid(out);
      const clip=out.clips[id],points=clip.lanes.pan.points;
      for(let x=0;x<out.bars*32;x++){
        const pos=(out===append&&x>=64?x-64:x)%period;
        const group=R.group(clip.notes,x);
        assert.deepEqual(group.map(n=>n[1]),R.group(part.notes,pos).map(n=>n[1]));
        if(pos===0&&x>0)assert.equal(group[0][6],0);
        if(!(x%2))assert.equal(F.curve(points,false,x),F.curve(part.lanes.pan.points,false,pos));
      }
    }
  }

  const base=P.repeat(s,id,4),notes=base.clips[id].notes,initial=S.copy(base);
  const ending=kind=>P.ending(notes,128,8,kind,24);
  assert.deepEqual(ending('same'),[S.note(124,45)]);
  const echo=ending('echo');
  assert.deepEqual(echo,c.notes.slice(1,3).map(n=>[120,...n.slice(1)]));
  const roll=ending('roll');
  assert.deepEqual(roll.map(n=>n[0]),[120,122,124,126]);
  const without=P.toggle(notes,roll,128,122,2,24);
  assert.deepEqual(without.map(n=>n[0]),[120,124,126]);
  assert.deepEqual(P.toggle(notes,[],128,124,2,24),ending('same'));
  assert.equal(P.toggle(notes,[],128,120,2,24).length,2);
  for(const tail of [echo,roll,without,ending('rest')]){
    const out=P.apply(base,id,8,tail);
    valid(out);
    assert.deepEqual(out.clips[id].notes,notes.filter(n=>n[0]<120).concat(tail));
    assert.deepEqual(out.clips[kit.id],base.clips[kit.id]);
  }
  assert.deepEqual(base,initial);
  assert.deepEqual(s,saved);

  // Hidden notes and motion must never be restored or overwritten by accident.
  c.length=12;
  assert.throws(()=>P.append(s,id,0),/скрытой/);
  const short=P.repeat(s,id,2);
  valid(short);
  assert.ok(short.clips[id].notes.every(n=>n[1]===40));
  assert.deepEqual(short.clips[id].lanes.pan.points,[[6,-40]]);
  S.putBar(s,id,0,[S.note(0,50),S.note(16,55)],12);
  assert.deepEqual(c.notes,[S.note(0,50),...saved.clips[id].notes.slice(1)]);
  c.notes=[S.note(0,50)];
  assert.throws(()=>P.append(s,id,0),/скрытой/);
  c.lanes.pan.points=[[6,-40],[100,40]];
  const more=P.append(s,id,0);
  assert.deepEqual(more.clips[id].lanes.pan,c.lanes.pan);
  assert.throws(()=>P.repeat(s,id,3));
  assert.throws(()=>P.append(s,id,1));
  const max=P.repeat({...saved,bars:8},id,8);
  valid(max);
  assert.equal(max.bars,64);
  assert.throws(()=>P.append(max,id,0),/64/);
  assert.throws(()=>P.repeat(max,id,2),/64/);
  console.log('Studio phrase and bar tests passed');
}
test().catch(e=>{console.error(e);process.exitCode=1});
