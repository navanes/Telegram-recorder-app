import type {TimelineMark} from './edit-timeline';
import type {TimeRange} from './selection';
export const EDIT_COLORS={mute:'#ffffff',beep:'#ff5c66',cut:'#ffd45c'};
export function paintWaveform(canvas:HTMLCanvasElement,data:Float32Array|undefined,duration:number,marks:TimelineMark[],selection?:TimeRange){
  const c=canvas.getContext('2d');if(!c)return;const w=canvas.width,h=canvas.height;c.clearRect(0,0,w,h);
  if(duration>0){
    for(const mark of marks){if(mark.end>mark.start){c.fillStyle=EDIT_COLORS[mark.kind]+'30';c.fillRect(mark.start/duration*w,0,(mark.end-mark.start)/duration*w,h);}}
    if(selection&&selection.end>selection.start){c.fillStyle='#7de2bc25';c.fillRect(selection.start/duration*w,0,(selection.end-selection.start)/duration*w,h);}
  }
  for(let x=0;x<180;x++){
    let peak=.025;
    if(data){const step=Math.max(1,Math.floor(data.length/180));for(let i=x*step;i<Math.min(data.length,(x+1)*step);i++)peak=Math.max(peak,Math.abs(data[i]));}
    const time=duration*(x+.5)/180;const overlay=marks.filter(mark=>mark.kind!=='cut'&&mark.start<=time&&mark.end>time).at(-1);
    c.fillStyle=overlay?EDIT_COLORS[overlay.kind]:'#7de2bc';const size=Math.min(h*.45,peak*h*.43);c.fillRect(x*w/180,h/2-size,Math.max(2,w/180-2),Math.max(2,size*2));
  }
  if(duration>0){for(const mark of marks){
    c.fillStyle=EDIT_COLORS[mark.kind];
    if(mark.kind==='cut')c.fillRect(Math.max(0,Math.min(w-4,mark.start/duration*w)),0,4,h);
    else c.fillRect(mark.start/duration*w,0,Math.max(2,(mark.end-mark.start)/duration*w),5);
  }}
}
