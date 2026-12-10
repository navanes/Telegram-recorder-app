// Profile-based spectral subtraction. No browser microphone DSP or network needed.
const N=1024, H=N/4;
function fft(re:Float64Array,im:Float64Array,inverse=false){
  for(let i=1,j=0;i<N;i++){let bit=N>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}
  for(let size=2;size<=N;size<<=1){const angle=(inverse?2:-2)*Math.PI/size;for(let offset=0;offset<N;offset+=size){for(let k=0;k<size/2;k++){const c=Math.cos(angle*k),s=Math.sin(angle*k),a=offset+k,b=a+size/2,tr=re[b]*c-im[b]*s,ti=re[b]*s+im[b]*c;re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti;}}}
  if(inverse)for(let i=0;i<N;i++){re[i]/=N;im[i]/=N;}
}
const window=Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/N));
export function denoiseSamples(input:Float32Array,rate:number,start:number,end:number):Float32Array{
  const a=Math.max(0,Math.round(start*rate)),b=Math.min(input.length,Math.round(end*rate));
  if(!Number.isFinite(start)||!Number.isFinite(end)||b-a<Math.max(N,rate*.15))throw new Error('Select at least 0.15 seconds of background noise only (no speech), then retry cleanup.');
  const re=new Float64Array(N),im=new Float64Array(N),profile=new Float64Array(N);
  const frame=(offset:number)=>{re.fill(0);im.fill(0);for(let i=0;i<N;i++)re[i]=(input[offset+i]??0)*window[i];fft(re,im);};
  let count=0;
  // Bound profile work for very long selections, while sampling across the range.
  const step=Math.max(H,Math.ceil((b-a-N)/256/H)*H);
  for(let offset=a;offset+N<=b;offset+=step){frame(offset);for(let k=0;k<N;k++)profile[k]+=re[k]*re[k]+im[k]*im[k];count++;}
  let energy=0;for(let k=0;k<N;k++){profile[k]/=count;energy+=profile[k];}
  if(energy<1e-12)throw new Error('The selected section is silent. Select a section with audible background noise and no speech.');
  const out=new Float32Array(input.length),weights=new Float32Array(input.length),previous=new Float64Array(N).fill(1);
  for(let offset=-N+H;offset<input.length;offset+=H){
    frame(offset);
    for(let k=0;k<N;k++){
      const power=re[k]*re[k]+im[k]*im[k];
      // A soft floor and temporal smoothing reduce musical-noise artifacts.
      const gain=Math.sqrt(Math.max(.01,1-1.5*profile[k]/Math.max(power,1e-20)));
      const smooth=previous[k]=.65*gain+.35*previous[k];re[k]*=smooth;im[k]*=smooth;
    }
    fft(re,im,true);
    for(let i=0;i<N;i++){const j=offset+i;if(j>=0&&j<input.length){out[j]+=re[i]*window[i];weights[j]+=window[i]*window[i];}}
  }
  for(let i=0;i<out.length;i++)out[i]=Math.max(-1,Math.min(1,out[i]/Math.max(weights[i],1e-12)));
  return out;
}
