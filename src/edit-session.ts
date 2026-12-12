import {isVoiceEffect,type VoiceEffect} from './voice-effects';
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

export type EffectRenderer=(ctx:BaseAudioContext,input:AudioBuffer,effect:VoiceEffect)=>Promise<AudioBuffer>;
// Used for history replay only. Current presets require the same WASM renderer
// as preview/export; never substitute the older pitch-only implementation.
export async function replayEditsAsync(ctx:BaseAudioContext,original:AudioBuffer,edits:AppliedEdit[],render:EffectRenderer):Promise<AudioBuffer>{
 let result=original;
 for(const edit of edits){
  const effect=edit.kind.slice(3);
  if(edit.kind.startsWith('fx-')&&isVoiceEffect(effect)){
   const next=ctx.createBuffer(result.numberOfChannels,result.length,result.sampleRate);
   for(let c=0;c<result.numberOfChannels;c++)next.copyToChannel(result.getChannelData(c),c);
   for(const range of editRanges(edit)){
    const selected=editBuffer(ctx,result,range.start,range.end,'trim');
    const processed=await render(ctx,selected,effect);
    if(processed.length!==selected.length)throw Error('Voice effect changed recording duration.');
    const offset=Math.round(range.start*result.sampleRate);
    for(let c=0;c<result.numberOfChannels;c++)next.getChannelData(c).set(processed.getChannelData(c),offset);
   }
   result=next;
  }else result=replayEdits(ctx,result,[edit]);
 }
 return result;
}

export async function prepareVoiceEffect(ctx:BaseAudioContext,original:AudioBuffer,edits:AppliedEdit[],effect:VoiceEffect,render:EffectRenderer){
 const baseEdits=withoutVoiceEffects(edits);
 const processed=await render(ctx,original,effect);
 if(processed.length!==original.length||processed.sampleRate!==original.sampleRate||processed.numberOfChannels!==original.numberOfChannels)throw Error('Voice effect changed the recording format or duration.');
 // Effects first: edits remain anchored to the dry source. Beeps keep their
 // exact tone and muted intervals stay exactly silent, even after switching.
 return {buffer:replayEdits(ctx,processed,baseEdits),history:[{kind:`fx-${effect}`,range:{start:0,end:original.duration}} as AppliedEdit,...baseEdits]};
}
