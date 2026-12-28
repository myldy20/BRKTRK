// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInThisContext}=require('node:vm');
const read=path=>readFileSync(join(__dirname,'breaks',path));
const bytes=path=>Uint8Array.from(read(path)).buffer;
async function test(){
  const {studioVoices}=await import('../scripts/build-studio-voices.mjs');
  runInThisContext(studioVoices());
  for(const file of ['fx','strip','slices','model','audio','breaks'])require('./studio/'+file+'.js');
  const S=Studio,K=StudioBreaks;
  const manifest=JSON.parse(read('manifest.json'));
  const groups=K.catalog(manifest);
  assert.equal(groups.length,8);
  assert.deepEqual(new Set(groups.map(g=>g.A.genre)),new Set(Object.keys(K.genres)));
  for(const key of ['preview','player','sources'])assert(read(manifest[key]).length>0);
  for(const patch of [{path:'../bad.wav'},{path:'https://example.org/f.wav'},{slices:33},{cuts:[1,2]},
    {channels:2},{bits:8},{sampleRate:48000},{frames:288001},{meter:'6/8'},{bars:1},{variation:'B'}]){
    const bad=S.copy(manifest);Object.assign(bad.loops[0],patch);
    assert.throws(()=>K.catalog(bad));
  }
  const a=groups[0].A;
  for(const offset of [0,20,22,24,32,34,40,1000]){
    const b=bytes(a.path);new Uint8Array(b)[offset]^=1;
    await assert.rejects(K.decode(a,b));
  }
  await assert.rejects(K.decode(a,bytes(a.path).slice(0,-2)));

  // A pad just ahead of beat one is normally scheduled in the previous
  // bar. Isolated bar playback must include it only in its own bar.
  function checkPickup(d,s,t,pickup){
    const sr=48000,span=sr*7.5/d.bpm;
    const assets=[[t.asset,S.decode(d.assets[t.asset].data)]];
    function heard(mode,bar,cue=false){
      const e=new StudioAudio.Engine(sr),times=[];
      e.command({type:'assets',values:assets});
      const doc=StudioAudio.prepare(d);
      e.load(doc);e.command({type:'mode',value:mode});
      const hit=e.hit;
      e.hit=function(c,n,...args){
        if(n[0]===32)times.push(this.frames);
        return hit.call(this,c,n,...args);
      };
      e.command({type:'play',id:s.id,bar});
      if(cue)e.command({type:'cue',id:s.id});
      const l=new Float32Array(Math.ceil(span*32)+8);
      e.process(l,l.slice());
      return times;
    }
    const continuous=heard('loop',0);
    assert.equal(continuous.length,1);
    assert(Math.abs(continuous[0]-(32+pickup[6]/60)*span)<2);
    assert.deepEqual(heard('bar',0),[]);
    assert.deepEqual(heard('loop',0,true),[]);
    assert.deepEqual(heard('loop',1),[0]);
    assert.deepEqual(heard('bar',1),[0,Math.ceil(span*32)]);
  }
  let pads=0,pickups=0;
  for(const {A,B} of groups){
    const first=await K.decode(A,bytes(A.path)),second=await K.decode(B,bytes(B.path));
    for(const loaded of [first,second]){
      const f=loaded.item,d=S.project(),s=d.scenes[0],t=K.install(d,s,loaded);
      const c=s.clips[t.id],map=c.slices;
      assert(S.valid(d));assert.equal(d.bpm,f.bpm);assert.equal(s.bars,2);
      assert.equal(d.scenes.length,1);assert.equal(c.notes.length,f.slices);
      assert.deepEqual(map.cuts,f.cuts);assert(map.sync&&map.choke);
      assert.deepEqual(Buffer.from(d.assets[t.asset].data,'base64'),read(f.path).subarray(44));
      assert(S.valid(JSON.parse(JSON.stringify(d))));
      const e=new StudioAudio.Engine(48000);
      e.command({type:'assets',values:[[t.asset,S.decode(d.assets[t.asset].data)]]});
      e.load(StudioAudio.prepare(d));e.command({type:'mode',value:'loop'});
      e.command({type:'play',id:s.id,bar:0});
      const l=new Float32Array(1024),r=l.slice();
      let peak=0;
      for(let i=0;i<4*f.frames;i+=l.length){
        e.process(l,r);
        for(const x of l)peak=Math.max(peak,Math.abs(x));
      }
      assert(peak>.05&&peak<=1,'Silent or invalid output for '+f.id);
      const pickup=c.notes.find(n=>n[0]===32&&n[6]<0);
      if(pickup){checkPickup(d,s,t,pickup);pickups++}
      pads+=map.pads.length;
      map.cuts[1]++;assert.notEqual(map.cuts[1],f.cuts[1]);
    }
    const demo=S.demo(),s=demo.scenes[0],before=S.copy(demo);
    s.bars=1;
    const t=K.install(demo,s,first,second);
    assert(S.valid(demo));assert.equal(before.bpm,demo.bpm);
    assert.deepEqual(demo.tracks.slice(0,-1),before.tracks);
    assert.deepEqual(demo.scenes.slice(2),before.scenes.slice(1));
    for(const [id,c] of Object.entries(before.scenes[0].clips)){
      assert.deepEqual(s.clips[id].notes,c.notes);assert.equal(S.cycle(s,id),c.length||32);
    }
    const ref=JSON.parse(read(A.session));
    assert(S.valid(ref));
    assert.equal(demo.assets[t.asset].data,ref.assets[ref.tracks[0].asset].data);
    for(const i of [0,1]){
      const actual=demo.scenes[i].clips[t.id],expected=ref.scenes[i].clips[ref.tracks[0].id];
      assert.deepEqual(actual.slices,expected.slices);
      assert.deepEqual(actual.notes,expected.notes);
    }
    const prior=JSON.stringify(demo);
    assert.throws(()=>K.install(demo,s,second,first));
    assert.equal(JSON.stringify(demo),prior);
  }
  assert(pickups>=2,'Expected early second-bar hits in the live bank');
  console.log('Studio breaks PASS · '+groups.length+' A/B pairs · '+pads+' pads');
}
test().catch(e=>{console.error(e);process.exitCode=1});
