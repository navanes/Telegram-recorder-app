// Speech-focused pitch-synchronous overlap/add. Unlike fixed 60 ms grains,
// synthesis copies a single pitch period on either side of a detected epoch.
// Unvoiced consonants, isolated attacks and silence stay on the dry path.
export function shiftSpeechPitch(input:Float32Array,rate:number,ratio:number):Float32Array{
 if(input.length<rate*.04)return input.slice();
 const stride=Math.max(1,Math.floor(rate/4000)),analysisRate=rate/stride;
 const hop=Math.max(1,Math.round(rate*.01)),window=Math.round(analysisRate*.035);
 const minLag=Math.max(2,Math.floor(analysisRate/500)),maxLag=Math.ceil(analysisRate/65);
 const periods:number[]=[],voiced:number[]=[];
 for(let center=0;center<input.length;center+=hop){
  const start=Math.max(0,center-Math.floor(window/2)*stride),scores=new Float64Array(maxLag+1);
  let best=0,energy=0;for(let j=0;j<window;j++){const x=input[start+j*stride]??0;energy+=x*x;}
  if(energy/window>1e-7){for(let lag=minLag;lag<=maxLag;lag++){
   let cross=0,a=0,b=0;
   for(let j=0;j<window;j++){const x=input[start+j*stride]??0,y=input[start+(j+lag)*stride]??0;cross+=x*y;a+=x*x;b+=y*y;}
   const score=cross/Math.sqrt(Math.max(1e-20,a*b));scores[lag]=score;best=Math.max(best,score);
  }}
  let lag=0;
  if(best>.7)for(let k=minLag+1;k<maxLag;k++)if(scores[k]>=Math.max(.7,best*.92)&&scores[k]>=scores[k-1]&&scores[k]>=scores[k+1]){lag=k;break;}
  periods.push(lag?lag*stride:rate/150);voiced.push(lag?1:0);
 }
 const frame=(at:number)=>Math.min(periods.length-1,Math.max(0,Math.round(at/hop)));
 const epochs:number[]=[];let epoch=0;
 while(epoch<input.length){
  const period=periods[frame(epoch)],radius=Math.round(period*.22);
  let best=epoch,peak=-Infinity;
  for(let j=Math.max(0,Math.round(epoch)-radius);j<Math.min(input.length,Math.round(epoch)+radius+1);j++)if(input[j]>peak){peak=input[j];best=j;}
  if(!epochs.length||best>epochs.at(-1)!)epochs.push(best);
  epoch=Math.max(epoch+period,best+period);
 }
 const wet=new Float32Array(input.length),weights=new Float32Array(input.length);
 let target=0,index=0;
 while(target<input.length){
  while(index+1<epochs.length&&Math.abs(epochs[index+1]-target)<Math.abs(epochs[index]-target))index++;
  const source=epochs[index],period=periods[frame(source)],radius=Math.max(2,Math.round(period));
  for(let j=-radius;j<=radius;j++){
   const at=Math.round(target)+j,from=source+j;
   if(at<0||at>=input.length||from<0||from>=input.length)continue;
   const weight=.5+.5*Math.cos(Math.PI*j/radius);wet[at]+=input[from]*weight;weights[at]+=weight;
  }
  target+=period/ratio;
 }
 const out=new Float32Array(input.length);let blend=0;const smoothing=1-Math.exp(-1/(rate*.004));
 for(let i=0;i<input.length;i++){
  blend+=smoothing*(voiced[frame(i)]-blend);
  const shifted=weights[i]>1e-6?wet[i]/weights[i]:input[i];
  out[i]=Math.max(-1,Math.min(1,input[i]*(1-blend)+shifted*blend));
 }
 return out;
}
