import {editBuffer,type Edit} from './audio';
import type {TimeRange} from './selection';

export interface AppliedEdit {kind:Edit;range:TimeRange}
// Store operations instead of one full AudioBuffer per undo step. All ranges
// refer to the timeline as it existed immediately before that operation.
export function replayEdits(ctx:BaseAudioContext,original:AudioBuffer,edits:AppliedEdit[]):AudioBuffer {
  let result=original;
  for(const edit of edits)result=editBuffer(ctx,result,edit.range.start,edit.range.end,edit.kind);
  return result;
}
