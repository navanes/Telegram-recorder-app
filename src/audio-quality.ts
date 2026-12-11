export type QualityKind='quiet'|'level-drop'|'loud'|'input-format';
export interface QualityWarning {kind:QualityKind;title:string;message:string}
interface InputInfo {sampleRate?:number}
const warnings:Record<QualityKind,Omit<QualityWarning,'kind'>>={
  quiet:{title:'Your microphone is very quiet',message:'If you’re speaking, move the microphone closer or check your headset connection. This may also be an intentional quiet pause.'},
  'level-drop':{title:'Microphone level dropped',message:'If you’re still speaking at the same volume, check your microphone position or headset connection.'},
  loud:{title:'Possible audio distortion',message:'The input has stayed near its maximum level. Try speaking a little softer or moving the microphone farther away.'},
  'input-format':{title:'Check your microphone connection',message:'The microphone reports a low or reduced sample rate. Audio may sound less detailed; check your headset if it sounds different.'},
};

// Signal heuristics, not a speech detector, Bluetooth link monitor or quality
// guarantee. Every result is advisory; this class cannot control the recorder.
export class AudioQualityMonitor {
  private start=0;private previous=0;private baseline=0;private highRate=0;
  private evidence=new Map<QualityKind,number>();private healthy=new Map<QualityKind,number>();
  private warnedAt=new Map<QualityKind,number>();private latched=new Set<QualityKind>();private lastWarning=-Infinity;private lastKind?:QualityKind;
  reset(now:number){this.start=this.previous=now;this.baseline=this.highRate=0;this.evidence.clear();this.healthy.clear();this.latched.clear();this.warnedAt.clear();this.lastWarning=-Infinity;this.lastKind=undefined;}
  sample(samples:Float32Array,now:number,input:InputInfo={}):QualityWarning|undefined{
    if(!samples.length||now<this.previous)return;
    const dt=Math.min(500,now-this.previous);this.previous=now;
    let square=0,clipped=0,count=0;
    for(const sample of samples){if(!Number.isFinite(sample))continue;square+=sample*sample;clipped+=Math.abs(sample)>=.995?1:0;count++;}
    if(!count)return;
    const rms=Math.sqrt(square/count);
    const previousBaseline=this.baseline;
    this.baseline=Math.max(clipped/count<.02?rms:0,this.baseline*Math.exp(-dt/20000));
    const rate=Number.isFinite(input.sampleRate)&&(input.sampleRate??0)>0?input.sampleRate!:0;
    this.highRate=Math.max(this.highRate,rate);
    const conditions:Record<QualityKind,boolean>={
      quiet:rms<.003,
      'level-drop':rms>=.0003&&previousBaseline>.006&&rms<previousBaseline*.4,
      loud:clipped/count>=.02,
      'input-format':rate>0&&(rate<=16000||rate<this.highRate*.7),
    };
    const minimum:Record<QualityKind,number>={quiet:8000,'level-drop':1800,loud:1200,'input-format':1000};
    for(const kind of ['loud','level-drop','quiet','input-format'] as const){
      if(!conditions[kind]){
        this.evidence.set(kind,Math.max(0,(this.evidence.get(kind)??0)-dt*.5));
        if(!this.healthy.has(kind))this.healthy.set(kind,now);
        if(now-this.healthy.get(kind)!>=1000){this.latched.delete(kind);this.evidence.set(kind,0);}
        continue;
      }
      this.healthy.delete(kind);this.evidence.set(kind,Math.min(minimum[kind],(this.evidence.get(kind)??0)+dt));
    }
    for(const kind of ['loud','level-drop','quiet','input-format'] as const){
      const blocked=now-this.lastWarning<1500&&!(this.lastKind==='input-format'&&kind!=='input-format');
      const reminder=kind!=='input-format'&&now-(this.warnedAt.get(kind)??-Infinity)>=20000;
      if(!conditions[kind]||now-this.start<4000||(this.evidence.get(kind)??0)<minimum[kind]||(this.latched.has(kind)&&!reminder)||blocked)continue;
      this.latched.add(kind);this.warnedAt.set(kind,now);this.lastWarning=now;this.lastKind=kind;
      return {kind,...warnings[kind]};
    }
  }
}
