import {editBuffer,joinAudioBuffers,type Edit} from './audio';
import type {TimeRange} from './selection';
import {editRanges} from './edit-timeline';

export interface AppliedEdit {kind:Edit;range:TimeRange;ranges?:TimeRange[]}
// Store operations instead of one full AudioBuffer per undo step. All ranges
// refer to the timeline as it existed immediately before that operation.
export function replayEdits(ctx:BaseAudioContext,original:AudioBuffer,edits:AppliedEdit[]):AudioBuffer {
  let result=original;
  for(const edit of edits){
    const ranges=editRanges(edit);
    if(edit.kind==='trim')result=joinAudioBuffers(ctx,ranges.map(range=>editBuffer(ctx,result,range.start,range.end,'trim')));
    else if(edit.kind==='denoise')result=editBuffer(ctx,result,edit.range.start,edit.range.end,'denoise');
    else for(const range of edit.kind==='delete'?[...ranges].reverse():ranges)result=editBuffer(ctx,result,range.start,range.end,edit.kind);
  }
  return result;
}

// Effects retain duration, so removing them leaves every other edit range valid.
export function withoutVoiceEffects(edits:AppliedEdit[]):AppliedEdit[]{
 return edits.filter(edit=>!edit.kind.startsWith('fx-'));
}
