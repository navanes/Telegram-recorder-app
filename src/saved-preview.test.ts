import {test} from 'node:test';
import assert from 'node:assert/strict';
import {restoreSavedPreview} from './saved-preview';
import type {EditorDraft} from './draft';
const snapshot=():EditorDraft=>({version:1,original:new Blob(['original']),output:new Blob(['edited']),history:[],selection:{start:0,end:0},caption:'',partialExport:false});
test('reopened preview mounts saved edited audio once before decoding; never swaps to original',async()=>{
 const saved=snapshot(),events:string[]=[];
 const result=await restoreSavedPreview(saved,{show:blob=>{assert.equal(blob,saved.output);events.push('show');},decode:async blob=>{events.push(await blob.text());return {duration:2} as AudioBuffer;}});
 assert.deepEqual(events,['show','original','edited']);assert.equal(result.edited?.duration,2);
});
test('saved playback remains available when editor decoding fails without requiring recording',async()=>{
 const saved=snapshot(),shown:Blob[]=[];
 const result=await restoreSavedPreview(saved,{show:blob=>shown.push(blob),decode:async()=>{throw Error('codec unavailable');}});
 assert.deepEqual(shown,[saved.output]);assert.equal(result.original,undefined);assert.equal(result.edited,undefined);
});
