import type {AppliedEdit} from './edit-session';
import type {TimeRange} from './selection';
export interface TimelineMark extends TimeRange {kind:'mute'|'beep'|'cut'}
type Segment=TimeRange;
const length=(map:Segment[])=>map.reduce((sum,s)=>sum+s.end-s.start,0);
export function mergeRanges(ranges:TimeRange[]):TimeRange[]{
  const out:TimeRange[]=[];
  for(const item of ranges.filter(r=>r.end>r.start).sort((a,b)=>a.start-b.start)){
    const previous=out.at(-1);if(previous&&item.start<=previous.end+1e-7)previous.end=Math.max(previous.end,item.end);else out.push({...item});
  }return out;
}
export function editRanges(edit:AppliedEdit):TimeRange[]{return mergeRanges((edit.ranges??[edit.range]).map(r=>({...r})));}
function keep(map:Segment[],ranges:TimeRange[]):Segment[]{
  const result:Segment[]=[];let offset=0;
  for(const segment of map){const end=offset+segment.end-segment.start;
    for(const range of ranges){const a=Math.max(offset,range.start),b=Math.min(end,range.end);if(b>a)result.push({start:segment.start+a-offset,end:segment.start+b-offset});}
    offset=end;
  }return result;
}
function project(map:Segment[],anchors:Segment[]):TimeRange[]{
  const ranges:TimeRange[]=[];let offset=0;
  for(const segment of map){for(const anchor of anchors){const a=Math.max(segment.start,anchor.start),b=Math.min(segment.end,anchor.end);if(b>a)ranges.push({start:offset+a-segment.start,end:offset+b-segment.start});}offset+=segment.end-segment.start;}
  return mergeRanges(ranges);
}
function complement(ranges:TimeRange[],duration:number){const result:TimeRange[]=[];let offset=0;for(const range of ranges){if(range.start>offset)result.push({start:offset,end:range.start});offset=Math.max(offset,range.end);}if(duration>offset)result.push({start:offset,end:duration});return result;}
function advance(map:Segment[],edit:AppliedEdit){const ranges=editRanges(edit);return edit.kind==='trim'?keep(map,ranges):edit.kind==='delete'?keep(map,complement(ranges,length(map))):map;}

// Re-anchor subsequent edits to the same original audio, not their old numeric
// positions, when undoing an earlier trim/remove. Disjoint spans remain one row.
export function removeHistoryEdit(history:AppliedEdit[],index:number,duration:number):AppliedEdit[]{
  if(index<0||index>=history.length)throw new Error('Edit no longer exists.');
  let map:Segment[]=[{start:0,end:duration}];
  const anchored=history.map(edit=>{const anchors=keep(map,editRanges(edit));map=advance(map,edit);return {edit,anchors};});
  map=[{start:0,end:duration}];const result:AppliedEdit[]=[];
  anchored.forEach(({edit,anchors},i)=>{
    if(i===index)return;
    const ranges=project(map,anchors);if(!ranges.length)throw new Error('A later edit could not be mapped safely. Undo later edits first.');
    if(edit.kind==='denoise'&&ranges.length>1)throw new Error('Undo the later noise cleanup first: this change splits its noise-profile section.');
    const next:AppliedEdit={kind:edit.kind,range:{start:ranges[0].start,end:ranges.at(-1)!.end},...(ranges.length>1?{ranges}: {})};
    result.push(next);map=advance(map,next);
  });return result;
}

export function timelineMarks(history:AppliedEdit[],duration:number):TimelineMark[]{
  let marks:TimelineMark[]=[],current=duration;
  for(const edit of history){
    const ranges=editRanges(edit);
    if(edit.kind==='delete'||edit.kind==='trim'){
      const kept=edit.kind==='trim'?ranges:complement(ranges,current);const next:TimelineMark[]=[];let offset=0;
      for(const span of kept){for(const mark of marks){const a=Math.max(span.start,mark.start),b=Math.min(span.end,mark.end);if(b>a||mark.start===mark.end&&mark.start>=span.start&&mark.start<=span.end)next.push({kind:mark.kind,start:offset+a-span.start,end:offset+b-span.start});}offset+=span.end-span.start;}
      marks=next;current=offset;
      if(edit.kind==='trim'){marks.push({kind:'cut',start:0,end:0},{kind:'cut',start:current,end:current});}
      else{let removed=0;for(const range of ranges){const at=range.start-removed;marks.push({kind:'cut',start:at,end:at});removed+=range.end-range.start;}}
    }else if(edit.kind==='mute'||edit.kind==='beep')for(const range of ranges)marks.push({...range,kind:edit.kind});
  }return marks;
}
