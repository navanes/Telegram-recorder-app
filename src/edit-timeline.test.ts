import {test} from 'node:test';
import assert from 'node:assert/strict';
import {removeHistoryEdit,timelineMarks} from './edit-timeline';
import {replayEdits,type AppliedEdit} from './edit-session';
import {paintWaveform,EDIT_COLORS} from './waveform';
import {editorSnapshot,isEditorDraft} from './draft';
function buffer(data:Float32Array,rate=100):AudioBuffer{return {length:data.length,sampleRate:rate,numberOfChannels:1,duration:data.length/rate,getChannelData:()=>data,copyToChannel:(input:Float32Array)=>data.set(input)} as unknown as AudioBuffer;}
const ctx={createBuffer:(_channels:number,length:number,rate:number)=>buffer(new Float32Array(length),rate)} as unknown as BaseAudioContext;
const original=()=>buffer(new Float32Array(1000).fill(.5));

test('undoing an earlier beep preserves a later mute independently',()=>{
 const history:AppliedEdit[]=[{kind:'beep',range:{start:1,end:2}},{kind:'mute',range:{start:3,end:4}}];
 const next=removeHistoryEdit(history,0,10),result=replayEdits(ctx,original(),next);
 assert.equal(next.length,1);assert.ok(result.getChannelData(0).slice(100,200).every(s=>s===.5));assert.ok(result.getChannelData(0).slice(300,400).every(s=>s===0));assert.equal(history.length,2);
});
test('undoing a remove restores cut audio without moving a later mute onto the wrong words',()=>{
 const history:AppliedEdit[]=[{kind:'delete',range:{start:2,end:4}},{kind:'mute',range:{start:1,end:3}}];
 const next=removeHistoryEdit(history,0,10);assert.deepEqual(next[0].ranges,[{start:1,end:2},{start:4,end:5}]);
 const result=replayEdits(ctx,original(),next);assert.equal(result.length,1000);assert.ok(result.getChannelData(0).slice(100,200).every(s=>s===0));assert.ok(result.getChannelData(0).slice(200,400).every(s=>s===.5));assert.ok(result.getChannelData(0).slice(400,500).every(s=>s===0));
 assert.deepEqual(removeHistoryEdit(next,0,10),[]);
});
test('undoing a trim restores outside audio while later beep remains on its original source',()=>{
 const next=removeHistoryEdit([{kind:'trim',range:{start:2,end:8}},{kind:'beep',range:{start:1,end:2}}],0,10);
 assert.deepEqual(next[0].range,{start:3,end:4});const result=replayEdits(ctx,original(),next);assert.equal(result.length,1000);assert.ok(result.getChannelData(0).slice(100,200).every(s=>s===.5));assert.ok(result.getChannelData(0).slice(300,400).some(s=>s!==.5));
});
test('a later trim can retain disjoint original spans when an earlier removal is undone',()=>{
 const next=removeHistoryEdit([{kind:'delete',range:{start:2,end:4}},{kind:'trim',range:{start:1,end:3}}],0,10);
 assert.deepEqual(next[0].ranges,[{start:1,end:2},{start:4,end:5}]);assert.equal(replayEdits(ctx,original(),next).length,200);
});
test('colors follow the edited timeline through removal and trim',()=>{
 const history:AppliedEdit[]=[{kind:'mute',range:{start:3,end:4}},{kind:'beep',range:{start:6,end:7}},{kind:'delete',range:{start:0,end:2}},{kind:'trim',range:{start:0,end:6}}];
 const marks=timelineMarks(history,10);assert.ok(marks.some(m=>m.kind==='mute'&&m.start===1&&m.end===2));assert.ok(marks.some(m=>m.kind==='beep'&&m.start===4&&m.end===5));assert.ok(marks.some(m=>m.kind==='cut'&&m.start===0));assert.ok(marks.some(m=>m.kind==='cut'&&m.start===6));
 const fills:{color:string;x:number;width:number}[]=[];const context={fillStyle:'',clearRect(){},fillRect(x:number,_y:number,width:number){fills.push({color:this.fillStyle,x,width});}};
 paintWaveform({width:720,height:110,getContext:()=>context} as unknown as HTMLCanvasElement,new Float32Array(600).fill(.1),6,marks);
 for(const color of Object.values(EDIT_COLORS))assert.ok(fills.some(fill=>fill.color===color));
});
test('split-range undo metadata survives draft snapshot validation and deep copying',()=>{
 const history=removeHistoryEdit([{kind:'delete',range:{start:2,end:4}},{kind:'mute',range:{start:1,end:3}}],0,10);
 const draft=editorSnapshot({original:new Blob(['source']),output:new Blob(['edited']),history,selection:{start:0,end:0},caption:'',partialExport:false});
 assert.equal(isEditorDraft(draft),true);history[0].ranges![0].start=0;assert.equal(draft.history[0].ranges![0].start,1);
});
test('an undo that splits a later noise-profile section refuses safely rather than moving it silently',()=>{
 const history:AppliedEdit[]=[{kind:'delete',range:{start:2,end:4}},{kind:'denoise',range:{start:1,end:3}}];
 assert.throws(()=>removeHistoryEdit(history,0,10),/noise cleanup first/);assert.equal(history.length,2);
});
