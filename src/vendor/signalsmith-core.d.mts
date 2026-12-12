export interface StretchCore {
 HEAP8:Int8Array;
 _presetDefault(channels:number,rate:number):void;
 _setBuffers(channels:number,length:number):number;
 _inputLatency():number;
 _outputLatency():number;
 _reset():void;
 _setTransposeSemitones(semitones:number,tonality:number):void;
 _setFormantSemitones(semitones:number,compensate:boolean):void;
 _setFormantBase(frequency:number):void;
 _process(input:number,output:number):void;
}
export default function createCore():Promise<StretchCore>;
