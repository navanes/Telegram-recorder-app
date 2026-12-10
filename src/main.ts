import './style.css';
import {setupUsage} from './usage';
import {setupPlayer} from './player';
import {setupStopConfirmation} from './stop-confirmation';
import {setupNoiseReduction} from './noise-reduction';
import {replayEdits,type AppliedEdit} from './edit-session';
import {setupTelegramDelivery} from './telegram';
import {editBuffer, wav, joinAudioBuffers, type Edit} from './audio';
import {VoiceRecorder, type VoiceState} from './voice-recorder';
import {namedRecordingFile, recordingTitle} from './naming';
import {save,saved,type Draft} from './storage';
import {editorSnapshot,isEditorDraft} from './draft';
import {clampRange, validRange, rangeAfterEdit, formatTime, type TimeRange} from './selection';

const $=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
document.querySelector('#app')!.innerHTML=`<header><span class="logo">◉</span><div><strong>Note Studio</strong><small>Record a thought. Make it yours.</small></div><span class="private">ON DEVICE</span></header>
<main><nav aria-label="Recording mode"><button id="audioMode" class="selected">Voice</button><button id="videoMode">Video note <small>60s</small></button></nav>
<div class="recordingName"><label for="recordingName">Recording name</label><input id="recordingName" type="text" maxlength="100" placeholder="e.g. Episode 3 — interview" autocomplete="off"><small>Used for downloads and files sent to Telegram.</small></div><div class="captureSettings"><label class="noisePreference"><input id="noiseReduction" type="checkbox"> Reduce background noise</label><p class="subtle">Applies while recording new audio, not to earlier recordings. Pause voice recording to change it for the next part. It may reduce steady noise; it cannot guarantee silence or remove other voices.</p><p id="noiseReductionStatus" class="subtle" role="status"></p></div><section class="studio"><div class="eyebrow" id="state" role="status">READY WHEN YOU ARE</div><h1 id="timer">00:00.0</h1><p id="hint">A little space for your next thought.</p><video id="live" muted playsinline class="round" hidden></video><canvas id="wave" width="720" height="110" aria-label="Audio waveform"></canvas><div class="controls"><button id="record" class="primary">● Record</button><button id="pause" disabled>Pause</button><button id="stop" disabled>■ Stop</button></div><label class="stopPreference"><input id="confirmStopPreference" type="checkbox" checked> Confirm before stopping</label><div id="stopPrompt" class="stopPrompt" role="alertdialog" aria-labelledby="stopPromptTitle" aria-describedby="stopPromptDescription" hidden><strong id="stopPromptTitle">Stop this recording?</strong><p id="stopPromptDescription">Running recordings continue while you decide; paused recordings stay paused. Video still stops at the one-minute limit.</p><div class="controls"><button id="cancelStop">Keep recording</button><button id="acceptStop" class="primary">Stop and preview</button></div></div></section>
<p id="message" role="status" aria-live="polite">Microphone access is requested only when you tap Record.</p>
<section id="editor" hidden><p id="saveStatus" class="subtle" role="status" aria-live="polite">Auto-save ready</p><div class="sectionTitle"><h2>Your recording</h2><button id="delete" class="danger">Delete</button></div><div id="playback" class="playback"><audio id="previewAudio" preload="metadata" hidden></audio><video id="previewVideo" class="round" playsinline webkit-playsinline disablepictureinpicture disableremoteplayback preload="metadata" hidden></video><canvas id="editWave" width="720" height="110" aria-label="Recording waveform and selected range"></canvas><div class="playerControls"><button id="play">▶ Play</button><button id="expandPlayer" aria-expanded="false" aria-controls="playback">Expand player</button></div><label class="sliderLabel">Playback position<input id="playbackSeek" type="range" min="0" max="0" step="0.01" value="0"></label><p id="playbackTime" class="subtle">00:00.00 / 00:00.00</p></div><div id="voiceParts" hidden></div><div id="editTools"><h3>1. Select start and end</h3><p class="subtle">Move the sliders or enter seconds. You can also pause playback at a boundary and mark it below.</p><div class="editActions"><button id="markStart">Set start here</button><button id="markEnd">Set end here</button><button id="playRange">Play selection</button></div><p id="selectionSummary" role="status" class="subtle">Choose the start and end of the section to edit.</p><div class="rangeLabels"><label>Start <input id="start" type="number" min="0" step="0.01" value="0"> seconds</label><label>End <input id="end" type="number" min="0" step="0.01" value="0"> seconds</label></div><label class="sliderLabel">Selection start<input id="startRange" type="range" min="0" step="0.01" value="0"></label><label class="sliderLabel">Selection end<input id="endRange" type="range" min="0" step="0.01" value="0"></label><h3>2. Apply an edit</h3><div class="editActions" role="group" aria-label="Range edit action"><button id="cut" aria-pressed="false">Delete</button><button id="mute" aria-pressed="false">Mute</button><button id="beep" aria-pressed="false">Beep</button></div><p id="activeAction" class="subtle" role="status">Choose a range first, then tap Delete, Mute, or Beep.</p><div class="editActions"><button id="nextRange">Choose next section</button><button id="undo" disabled>Undo last edit</button><button id="discard" disabled>Discard edits</button></div><p class="subtle">Repeat: choose another start/end, then tap an action. All edits accumulate. After Delete, later timestamps shift earlier.</p><ol id="appliedEdits" aria-label="Applied edits"></ol><p class="subtle" id="editHint">Edits stay on this device. Preview before exporting.</p></div><div class="export"><h3>Take it with you</h3><p id="format"></p><button id="download" class="primary">Download file</button><button id="share">Share file…</button><div id="botDelivery"></div><p class="subtle">In Telegram, open a chat → attachment → File, then select the downloaded file. Native voice and video-note bubbles are not guaranteed.</p></div></section>
<aside><strong>Private by default</strong><p>Recording and editing stay on this device. Recordings are never uploaded automatically. Minimal usage statistics count recorder openings and bot Start presses using pseudonymous IDs; recording contents, captions, names, and usernames are not stored in those statistics. Send to bot and Publish upload only the current export to our Cloudflare server and Telegram; our server does not save recordings. Original recording chunks are saved locally when possible. Closing, calls, storage limits, or a suspended web view can lose the latest chunk or leave an unplayable partial file. Completed edits, Undo history, name, and caption are saved on this device when storage is available. Check the save status before closing; export important recordings as a backup.</p><button id="clear">Clear saved recovery data</button></aside><aside id="usagePanel"></aside><footer>Made for the moments between messages.</footer></main>`;
let mode:'audio'|'video'='audio', recorder:MediaRecorder|undefined, stream:MediaStream|undefined, ctx:AudioContext|undefined;
let chunks:Blob[]=[], original:Blob|undefined, output:Blob|undefined, buffer:AudioBuffer|undefined, initial:AudioBuffer|undefined, history:AppliedEdit[]=[];
let seconds=0,last=0, active=false,busy=true, previewURL='',liveRAF=0,analyser:AnalyserNode|undefined, micSource:MediaStreamAudioSourceNode|undefined, canvasStream:MediaStream|undefined;
let persist=Promise.resolve();
let recovering=false,recoveryEnabled=false,saveRevision=0,savedRevision=0;
let voice:VoiceRecorder|undefined, voiceSegments:Blob[]=[];
let partialExport=false;
let partURLs:string[]=[];
const recordingName=() => recordingTitle($<HTMLInputElement>('recordingName').value);
function recordingSession(){return !!voice?.sessionOpen||!!recorder&&recorder.state!=='inactive';}
let activeAction:Edit|undefined;
const editButtons:{id:string;kind:Edit;label:string}[]=[{id:'cut',kind:'delete',label:'Delete'},{id:'mute',kind:'mute',label:'Mute'},{id:'beep',kind:'beep',label:'Beep'}];
function showActiveAction(){
  for(const {id,kind} of editButtons){
    $(id).classList.toggle('activeEdit',activeAction===kind);
    $(id).setAttribute('aria-pressed',String(activeAction===kind));
  }
  const selected=editButtons.find(action=>action.kind===activeAction);
  $('activeAction').textContent=selected
    ? `${selected.label} selected. Choose a range, then tap ${selected.label} to apply it. Changing the range does not edit the recording.`
    : 'Choose a range first, then tap Delete, Mute, or Beep.';
}
const live=$<HTMLVideoElement>('live'), wave=$<HTMLCanvasElement>('wave');
const player=setupPlayer({root:$('playback'),audio:$<HTMLAudioElement>('previewAudio'),video:$<HTMLVideoElement>('previewVideo'),play:$<HTMLButtonElement>('play'),expand:$<HTMLButtonElement>('expandPlayer'),seek:$<HTMLInputElement>('playbackSeek'),time:$('playbackTime'),notice:text=>message(text)});
const message=(s:string)=>{$('message').textContent=s;};
const context=()=>ctx??=new AudioContext();
function mime(video:boolean){return (video?['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/webm;codecs=vp8,opus','video/mp4','video/webm']:['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus']).find(t=>MediaRecorder.isTypeSupported(t));}
function checkpoint(){
  if(recovering)return;
  recoveryEnabled=true;
  const revision=++saveRevision;
  const selection=clampRange(readRange(),buffer?.duration??seconds);
  const draft:Draft={mode,chunks:[...chunks],segments:mode==='audio'?[...voiceSegments]:undefined,name:recordingName(),seconds,date:Date.now(),editor:original&&output?editorSnapshot({original,output,history,selection,caption:delivery.getCaption(),activeAction,partialExport}):undefined};
  $('saveStatus').textContent='Saving on this device…';
  persist=persist.then(()=>save(draft)).then(()=>{
    savedRevision=Math.max(savedRevision,revision);
    if(revision===saveRevision)$('saveStatus').textContent='Saved on this device · recording and edits';
  }).catch(()=>{
    if(revision===saveRevision)$('saveStatus').textContent='Not saved: local storage unavailable or full. Download before leaving.';
    message('Local auto-save failed. Your open recording and edits are retained, but download before closing this page.');
  });
}
function saveEditorChange(){if(!recovering&&!recordingSession()&&!busy&&original&&output)checkpoint();}
function clock(){if(active&&analyser)draw();if(active){const now=performance.now();seconds+=(now-last)/1000;last=now;if(mode==='video'&&seconds>=60){seconds=60;stop();}}$('timer').textContent=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${(seconds%60).toFixed(1).padStart(4,'0')}`;}
setInterval(clock,100);
let renderedHistory='';
function renderEditHistory(){
  const key=JSON.stringify(history);if(key===renderedHistory)return;renderedHistory=key;
  const list=$('appliedEdits');list.replaceChildren();
  for(const edit of history){const item=document.createElement('li');item.textContent=`${edit.kind==='beep'?'Beep':edit.kind==='mute'?'Mute':'Delete'} · ${formatTime(edit.range.start)} → ${formatTime(edit.range.end)}`;list.append(item);}
  $('undo').textContent=history.length?`Undo last edit (${history.length})`:'Undo last edit';
}
function controls(){if(recovering)busy=true;showActiveAction();renderEditHistory();const recording=recordingSession();for(const id of ['audioMode','videoMode','record'])$<HTMLButtonElement>(id).disabled=recording||busy;$<HTMLButtonElement>('pause').disabled=!recording||busy;$<HTMLButtonElement>('stop').disabled=!recording||busy;$('pause').textContent=voice?.state==='paused'||recorder?.state==='paused'?'Resume':'Pause';$('state').textContent=busy?'PROCESSING LOCALLY':recording?(active?'RECORDING':'PAUSED'):original?'READY TO PREVIEW':'READY WHEN YOU ARE';for(const id of ['delete','clear','cut','mute','beep','undo','discard','download','share','play','nextRange','markStart','markEnd','playRange'])$<HTMLButtonElement>(id).disabled=recording||busy; $<HTMLButtonElement>('undo').disabled=recording||busy||!history.length;$<HTMLButtonElement>('discard').disabled=recording||busy||buffer===initial;for(const id of ['cut','mute','beep','playRange'])$<HTMLButtonElement>(id).disabled=recording||busy||!buffer||!validRange(readRange(),buffer.duration);for(const id of ['start','end','startRange','endRange'])$<HTMLInputElement>(id).disabled=recording||busy;$<HTMLInputElement>('recordingName').disabled=busy;player.setDisabled(recording||busy);$<HTMLButtonElement>('nextRange').disabled=recording||busy||!buffer;delivery.update();stopConfirmation.refresh();noiseReduction.update(busy||recording&&(mode==='video'||voice?.state!=='paused'));}
function release(){cancelAnimationFrame(liveRAF);stream?.getTracks().forEach(t=>t.stop());canvasStream?.getTracks().forEach(t=>t.stop());live.srcObject=null;live.hidden=true;micSource?.disconnect();analyser?.disconnect();analyser=undefined;}
function draw(){for(const canvas of [wave,$<HTMLCanvasElement>('editWave')]){const c=canvas.getContext('2d')!;c.clearRect(0,0,720,110);if(buffer){const a=Number($<HTMLInputElement>('start').value),b=Number($<HTMLInputElement>('end').value);c.fillStyle='#7de2bc22';c.fillRect(a/buffer.duration*720,0,(b-a)/buffer.duration*720,110);}c.fillStyle='#7de2bc';let data=buffer?.getChannelData(0);if(active&&analyser){data=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(data as Float32Array<ArrayBuffer>);}for(let x=0;x<180;x++){let peak=.025;if(data){const step=Math.max(1,Math.floor(data.length/180));for(let i=x*step;i<Math.min(data.length,(x+1)*step);i++)peak=Math.max(peak,Math.abs(data[i]));}c.fillRect(x*4,55-peak*48,2,Math.max(2,peak*96));}}}
function setOutput(blob:Blob){output=blob;const previous=previewURL;previewURL=URL.createObjectURL(blob);player.setSource(previewURL,mode==='video',buffer?.duration??seconds);if(previous)URL.revokeObjectURL(previous);$('format').textContent=mode==='audio'?`Regular audio file · ${blob.type}. Not a verified Telegram voice message.`:`Regular square video · ${blob.type}. Video-note length, but not a verified native Telegram video note.`;}
function readRange():TimeRange {
  const start=$<HTMLInputElement>('start'), end=$<HTMLInputElement>('end');
  return {start:start.value === '' ? NaN : start.valueAsNumber,end:end.value === '' ? NaN : end.valueAsNumber};
}
function selection(){
  const range=readRange();
  if(!buffer||!validRange(range,buffer.duration))throw new Error('Choose a section first: end must be after start and within the recording.');
  return [range.start,Math.min(range.end,buffer.duration)];
}
function selectionChanged(){
  const range=readRange();
  $('selectionSummary').textContent=buffer&&validRange(range,buffer.duration)
    ? `Selected ${formatTime(range.start)} → ${formatTime(range.end)} · ${formatTime(range.end-range.start)} long`
    : 'No section selected. Set an end time after the start time to enable editing.';
  draw();controls();saveEditorChange();
}
function ranges(range:TimeRange={start:0,end:0}){
  const d=buffer?.duration??seconds, next=clampRange(range,d);
  for(const id of ['start','end','startRange','endRange'])$<HTMLInputElement>(id).max=String(d);
  for(const key of ['start','end'] as const)for(const suffix of ['', 'Range'])$<HTMLInputElement>(key+suffix).value=String(next[key]);
  selectionChanged();
}
async function load(blob:Blob,decoded?:AudioBuffer){busy=true;controls();original=blob;activeAction=undefined;$('editor').hidden=false;buffer=initial=undefined;history=[];setOutput(blob);try{buffer=initial=decoded??await context().decodeAudioData(await blob.arrayBuffer());seconds=buffer.duration;player.setDurationHint(buffer.duration);if(mode==='audio')setOutput(wav(buffer));$('editTools').hidden=false;$('cut').hidden=$('mute').hidden=mode==='video';$('editHint').textContent=mode==='video'?'Beep replaces only the selected audio. Picture is preserved by local real-time re-encoding; keep this page visible during export.':'Sample-based edits; audio exports as uncompressed WAV.';}catch{$('editTools').hidden=true;message('Recording is available to preview/export. This browser cannot decode its audio for editing. Try an external browser; partial recovery files may be unplayable.');}ranges();clock();busy=false;controls();if(!recovering)checkpoint();}
function clearPartLinks(){
  partURLs.forEach(url=>URL.revokeObjectURL(url));partURLs=[];
  $('voiceParts').replaceChildren();$('voiceParts').hidden=true;
}
function showPartLinks(parts:Blob[]){
  clearPartLinks();const container=$('voiceParts');container.hidden=false;
  const note=document.createElement('p');note.textContent='Combined audio is unavailable. Main preview/export contains part 1 only. Download every part below to retain the full session; an interrupted part may be unplayable.';container.append(note);
  parts.forEach((part,index)=>{
    const url=URL.createObjectURL(part);partURLs.push(url);
    const player=document.createElement('audio');player.controls=true;player.src=url;
    const link=document.createElement('a');link.href=url;
    link.download=namedRecordingFile(part,`${recordingName()||'recording'}-part-${index+1}`).name;
    link.textContent=`Download part ${index+1}`;container.append(player,link);
  });
}
async function loadVoice(parts:Blob[]){
  if(!parts.length){busy=false;controls();message('No microphone audio was captured. Tap Record to try again.');return;}
  busy=true;controls();partialExport=false;clearPartLinks();
  try{
    // Decode each complete container separately; concatenating independent MP4/
    // WebM blobs would often play only the first part.
    const decoded:AudioBuffer[]=[];
    for(const part of parts)decoded.push(await context().decodeAudioData(await part.arrayBuffer()));
    const combined=joinAudioBuffers(context(),decoded);
    await load(wav(combined),combined);
    if(parts.length>1)message(`${parts.length} audio parts combined. Play the result to check the joins before exporting.`);
  }catch{
    partialExport=true;
    await load(parts[0]);showPartLinks(parts);
    message('The browser could not combine every audio part. Nothing was skipped silently: download each part below. Main export contains part 1 only.');
  }finally{busy=false;controls();}
}
async function prepareVoiceStream(input:MediaStream){
  noiseReduction.inspect(input);
  // A context can remain stuck in "interrupted" after a call. Build a fresh
  // analysis graph on each user-initiated microphone reacquisition.
  const old=ctx;ctx=undefined;if(old)void old.close().catch(()=>{});
  const audio=context();
  let timeout:ReturnType<typeof setTimeout>|undefined;
  try{await Promise.race([audio.resume(),new Promise<never>((_,reject)=>{timeout=setTimeout(()=>reject(new Error('Audio hardware is still interrupted. End the call and retry Resume. Earlier audio is retained.')),5000);})]);}finally{clearTimeout(timeout);}
  if(audio.state!=='running')throw new Error('Audio hardware is unavailable. Return after the call and tap Resume again.');
  analyser=audio.createAnalyser();analyser.fftSize=2048;
  micSource=audio.createMediaStreamSource(input);micSource.connect(analyser);
  audio.onstatechange=()=>{
    if(ctx===audio&&voice?.state==='recording'&&audio.state!=='running')void voice.pause('Audio system interrupted: paused. Tap Resume after the call to reconnect.');
  };
}
async function startVoice(){
  if(original&&!confirm('Start a new recording? This replaces the current recording and recovery data.'))return;
  if(!isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){message('Recording requires HTTPS and microphone/MediaRecorder support.');return;}
  const type=mime(false);if(!type){message('No supported audio recording codec. Try a recent external browser.');return;}
  busy=true;controls();await persist;
  let initialized=false;
  voice=new VoiceRecorder({
    getStream:()=>navigator.mediaDevices.getUserMedia({audio:noiseReduction.audio()}),
    createRecorder:input=>new MediaRecorder(input,{mimeType:type}),
    prepareStream:prepareVoiceStream,
    releaseStream:()=>{micSource?.disconnect();analyser?.disconnect();analyser=undefined;},
    stateChanged:(state:VoiceState)=>{
      if(active)clock();
      active=state==='recording';busy=['starting','pausing','stopping'].includes(state);
      if(active){
        if(!initialized){
          initialized=true;chunks=[];voiceSegments=[];seconds=0;partialExport=false;clearPartLinks();delivery.setCaption('');
          original=output=undefined;buffer=initial=undefined;history=[];$('editor').hidden=true;
        }
        last=performance.now();
      }
      controls();
    },
    snapshotChanged:snapshot=>{chunks=snapshot.chunks;voiceSegments=snapshot.segments;checkpoint();},
    notice:message,
  });
  try{await voice.start();message('Recording locally. Pause or interruptions preserve separate parts; Resume reconnects your microphone.');}
  catch(e){message(error(e));}
}
async function stopVoice(){
  busy=true;controls();
  try{const parts=await voice!.stop();checkpoint();await loadVoice(parts);}
  catch(e){message(error(e));}
  finally{busy=false;controls();}
}
async function record(){if(mode==='audio'){await startVoice();return;}if(original&&!confirm('Start a new recording? This replaces the current recording and recovery data.'))return;busy=true;controls();try{if(!isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error('Recording needs HTTPS (or localhost), microphone/camera access, and MediaRecorder. Try a recent external browser.');const type=mime(mode==='video');if(!type)throw new Error('No supported recording codec on this device. Try a recent external browser.');await context().resume();stream=await navigator.mediaDevices.getUserMedia({audio:noiseReduction.audio(),video:mode==='video'?{facingMode:'user',width:{ideal:720},height:{ideal:720}}:false});noiseReduction.inspect(stream);analyser=context().createAnalyser();analyser.fftSize=2048;micSource=context().createMediaStreamSource(stream);micSource.connect(analyser);let source=stream;if(mode==='video'){live.srcObject=stream;live.hidden=false;await live.play();const canvas=document.createElement('canvas');canvas.width=canvas.height=480;if(!canvas.captureStream)throw new Error('Square video recording is unavailable in this browser. Try another browser.');const paint=()=>{const w=live.videoWidth,h=live.videoHeight,s=Math.min(w,h);if(s)canvas.getContext('2d')!.drawImage(live,(w-s)/2,(h-s)/2,s,s,0,0,480,480);liveRAF=requestAnimationFrame(paint);};paint();canvasStream=canvas.captureStream(30);source=new MediaStream([...canvasStream.getVideoTracks(),...stream.getAudioTracks()]);}
recorder=new MediaRecorder(source,{mimeType:type});delivery.setCaption('');chunks=[];seconds=0;buffer=initial=undefined;original=output=undefined;history=[];$('editor').hidden=true;await persist;await save().catch(()=>message('Local recovery unavailable; export before leaving.'));recorder.ondataavailable=e=>{if(e.data.size){chunks.push(e.data);checkpoint();}};recorder.onstop=()=>{active=false;release();const blob=new Blob(chunks,{type:recorder!.mimeType});checkpoint();if(blob.size)void load(blob);else {busy=false;message('No media was captured. Check permissions and try again.');}controls();};recorder.onerror=()=>{message('Recording interrupted. Captured chunks are being retained; preview/export what is available.');stop();};for(const track of stream.getTracks()){track.onended=()=>{message('Microphone or camera stopped. Captured content is retained. Stop to preview, then start again when access returns.');stop();};track.onmute=()=>{if(active)pause();message('Input interrupted. Recording paused; check your microphone/camera before resuming.');};}recorder.start(1000);active=true;last=performance.now();message(mode==='video'?'Video-note mode · square crop · automatically stops at 60 seconds.':'Recording locally. Pause whenever you need.');draw();}catch(e){release();message(error(e));}finally{busy=false;controls();}}
function error(e:unknown){return e instanceof Error?`${e.name === 'NotAllowedError'?'Permission denied. Allow microphone/camera in device settings, then try again.':e.message}`:String(e);}
function pause(){if(voice?.sessionOpen){if(voice.state==='recording')void voice.pause();else if(voice.state==='paused')void voice.start().then(()=>{if(voice?.state==='recording')message('Microphone reconnected. Recording locally; check the waveform as you speak.');}).catch(e=>message(error(e)));return;}if(!recorder||recorder.state==='inactive')return;if(recorder.state==='recording'){clock();active=false;recorder.pause();recorder.requestData();checkpoint();}else{if(stream?.getTracks().some(t=>t.readyState==='ended')){message('Input ended. Stop and start a new recording.');return;}recorder.resume();last=performance.now();active=true;}controls();}
function stop(){stopConfirmation.close();if(voice?.sessionOpen){void stopVoice();return;}if(recorder&&recorder.state!=='inactive'){active=false;busy=true;recorder.stop();controls();}}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&recoveryEnabled&&original&&output)checkpoint();if(document.hidden&&active){pause();message('App backgrounded: recording paused. Return and tap Resume. Latest unsaved chunks may be lost if the app is closed.');}});
window.addEventListener('pagehide',()=>{if(recoveryEnabled&&original&&output)checkpoint();if(recordingSession())stop();});
window.addEventListener('beforeunload',e=>{if(active||busy||recoveryEnabled&&saveRevision>savedRevision){e.preventDefault();}});
async function renderVideo(audio:AudioBuffer):Promise<Blob>{
 player.media.pause();
 if(!original)throw new Error('No original video.');if(document.hidden)throw new Error('Keep this page visible during export.');const type=mime(true);if(!type)throw new Error('Video export codec unavailable.');
 const v=document.createElement('video');v.playsInline=true;v.muted=true;v.src=URL.createObjectURL(original);const canvas=document.createElement('canvas');canvas.width=canvas.height=480;let source:AudioBufferSourceNode|undefined,capture:MediaStream|undefined,r:MediaRecorder|undefined,raf=0,timeout=0;let unlisten=()=>{};
 try{await new Promise<void>((res,rej)=>{v.onloadeddata=()=>res();v.onerror=()=>rej(new Error('Cannot decode video.'));});if(!canvas.captureStream)throw new Error('Canvas recording unavailable.');await context().resume();capture=canvas.captureStream(30);const dest=context().createMediaStreamDestination();source=context().createBufferSource();source.buffer=audio;source.connect(dest);r=new MediaRecorder(new MediaStream([...capture.getVideoTracks(),...dest.stream.getAudioTracks()]),{mimeType:type});const parts:Blob[]=[];
 return await new Promise<Blob>((res,rej)=>{let failed=false;const fail=()=>{failed=true;v.pause();try{source?.stop();}catch{}if(r?.state!=='inactive')r?.stop();rej(new Error('Export interrupted. Original and edits retained. Keep this page visible and retry.'));};const hidden=()=>{if(document.hidden)fail();};document.addEventListener('visibilitychange',hidden);unlisten=()=>document.removeEventListener('visibilitychange',hidden);r!.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};r!.onerror=fail;r!.onstop=()=>{if(!failed)res(new Blob(parts,{type:r!.mimeType}));};const paint=()=>{canvas.getContext('2d')!.drawImage(v,0,0,480,480);raf=requestAnimationFrame(paint);};v.onended=()=>{try{source?.stop();}catch{}if(r!.state!=='inactive')r!.stop();};v.onerror=fail;timeout=window.setTimeout(fail,(audio.duration+20)*1000);v.play().then(()=>{paint();r!.start(500);source!.start();}).catch(fail);});
 }finally{unlisten();clearTimeout(timeout);cancelAnimationFrame(raf);v.pause();capture?.getTracks().forEach(t=>t.stop());source?.disconnect();URL.revokeObjectURL(v.src);}
}
async function edit(kind:Edit){
  try{
    const [a,b]=selection();if(!buffer)return;
    const selected={start:a,end:b};
    player.media.pause();
    if(kind==='delete'&&b-a>=buffer.duration-.001&&!confirm('Delete the selected section, which covers almost the entire recording?'))return;
    const next=editBuffer(context(),buffer,a,b,kind);busy=true;controls();
    const blob=mode==='audio'?wav(next):await renderVideo(next);
    history.push({kind,range:selected});activeAction=kind;buffer=next;setOutput(blob);
    ranges(rangeAfterEdit(selected,kind,next.duration));
    message(`${kind==='beep'?'Beeped':kind==='mute'?'Muted':'Deleted'} ${formatTime(a)} → ${formatTime(b)}. ${kind==='delete'?'Choose a new section for another edit.':'The selection is unchanged; Play selection to check it.'}`);
  }catch(e){message(error(e));}finally{busy=false;controls();saveEditorChange();}
}
async function restore(target:AudioBuffer, range:TimeRange){
  busy=true;controls();try{
    const blob=target===initial&&mode==='video'?original!:mode==='audio'?wav(target):await renderVideo(target);
    buffer=target;setOutput(blob);ranges(range);return true;
  }catch(e){message(error(e));return false;}finally{busy=false;controls();}
}
$('record').onclick=()=>void record();$('pause').onclick=pause;$('stop').onclick=()=>stopConfirmation.requestStop();
for(const m of ['audio','video'] as const)$(m+'Mode').onclick=async()=>{if(mode===m)return;if(original&&!confirm('Switch mode and replace this recording? Export it first if needed.'))return;await reset();mode=m;$('audioMode').classList.toggle('selected',m==='audio');$('videoMode').classList.toggle('selected',m==='video');$('hint').textContent=m==='audio'?'A little space for your next thought.':'A square frame. A minute to say it.';message(m==='audio'?'Microphone permission only after Record.':'Camera and microphone permission only after Record. Maximum 60 seconds.');};
for(const id of ['start','end'])for(const suffix of ['', 'Range'])$<HTMLInputElement>(id+suffix).oninput=()=>{$<HTMLInputElement>(id+(suffix?'':'Range')).value=$<HTMLInputElement>(id+suffix).value;selectionChanged();};
$('cut').onclick=()=>void edit('delete');$('mute').onclick=()=>void edit('mute');$('beep').onclick=()=>void edit('beep');
$('undo').onclick=async()=>{const last=history.at(-1);if(!last||!initial)return;try{const target=replayEdits(context(),initial,history.slice(0,-1));if(await restore(target,last.range)){history.pop();checkpoint();message('Last edit undone. Earlier edits are retained.');controls();}}catch(e){message(error(e));}};
$('discard').onclick=async()=>{if(initial&&confirm('Discard all edits?')&&await restore(initial,readRange())){history=[];checkpoint();controls();}};
function markBoundary(key:'start'|'end'){
  if(!buffer)return;
  const time=Math.min(buffer.duration,Math.round(player.media.currentTime*100)/100);
  $<HTMLInputElement>(key).value=$<HTMLInputElement>(key+'Range').value=String(time);
  selectionChanged();
}
$('markStart').onclick=()=>markBoundary('start');
$('markEnd').onclick=()=>markBoundary('end');
$('playRange').onclick=()=>{try{const [a,b]=selection();player.playSelection(a,b);}catch(e){message(error(e));}};
$('nextRange').onclick=()=>{if(!buffer)return;const end=readRange().end;const start=Number.isFinite(end)?Math.min(end,buffer.duration):0;ranges({start,end:start});message('Choose the start and end of the next section, then tap Beep, Mute, or Delete. Earlier edits stay applied.');};
async function reset(){recoveryEnabled=false;++saveRevision;delivery.setCaption('');player.media.pause();voice=undefined;voiceSegments=[];partialExport=false;clearPartLinks();$<HTMLInputElement>('recordingName').value='';await persist;await save().catch(()=>message('Could not clear recovery storage. Use browser site settings to clear this site’s data.'));original=output=undefined;activeAction=undefined;buffer=initial=undefined;history=[];chunks=[];seconds=0;if(previewURL)URL.revokeObjectURL(previewURL);player.clear();$('editor').hidden=true;clock();draw();controls();}
$('delete').onclick=()=>{if(confirm('Delete this recording, all edits, and its saved recovery data?'))void reset().catch(e=>message(error(e)));};
$('clear').onclick=async()=>{if(!confirm('Clear locally saved recovery data? The open preview stays available until you leave.'))return;try{await persist;await save();recoveryEnabled=false;++saveRevision;$('saveStatus').textContent='Saved draft cleared. Further changes will be saved again.';message('Saved recovery data cleared. Further edits will start a new local save.');}catch(e){message(error(e));}};
function file(){
  if(!output)throw new Error('Record something first.');
  const fallback=`note-${new Date().toISOString().replace(/[:.]/g,'-')}`;
  return namedRecordingFile(output,partialExport?`${recordingName()||fallback}-part-1`:recordingName(),fallback);
}
$<HTMLInputElement>('recordingName').oninput=()=>{
  if(original||chunks.length||voiceSegments.length)checkpoint();
  if(partialExport)showPartLinks([...voiceSegments,...(chunks.length?[new Blob(chunks,{type:chunks[0].type})]:[])]);
};
$('download').onclick=()=>{try{const f=file();const url=URL.createObjectURL(f);const a=document.createElement('a');a.href=url;a.download=f.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);message('Download requested. If this web view blocks it, use Share file or open the Mini App URL in your browser.');}catch(e){message(error(e));}};
$('share').onclick=async()=>{try{const f=file();if(!navigator.canShare?.({files:[f]})||!navigator.share)throw new Error('File sharing unavailable for this format. Download and attach it in Telegram, or open this URL in your browser.');await navigator.share({files:[f],title:'My recording'});message('File passed to device share sheet. Telegram appearance depends on the receiving client.');}catch(e){message(error(e));}};
let preferenceStorage:Storage|undefined;
try{preferenceStorage=window.localStorage;}catch{}
let microphoneConstraints:MediaTrackSupportedConstraints={};
try{microphoneConstraints=navigator.mediaDevices?.getSupportedConstraints?.()??{};}catch{}
const noiseReduction=setupNoiseReduction({input:$<HTMLInputElement>('noiseReduction'),status:$('noiseReductionStatus'),supported:microphoneConstraints,storage:preferenceStorage});
const stopConfirmation=setupStopConfirmation({enabled:$<HTMLInputElement>('confirmStopPreference'),panel:$('stopPrompt'),accept:$<HTMLButtonElement>('acceptStop'),cancel:$<HTMLButtonElement>('cancelStop'),trigger:$<HTMLButtonElement>('stop'),storage:preferenceStorage,canStop:()=>recordingSession()&&!busy,stop});
const delivery=setupTelegramDelivery({getFile:file,hasRecording:()=>!!output,isBusy:()=>busy||recordingSession(),setBusy:value=>{busy=value;controls();},notice:message,captionChanged:saveEditorChange});
void saved().then(async d=>{
  if(d&&(d.chunks.length||d.segments?.length||d.editor)&&confirm(`Recover your saved ${d.mode} recording and any saved edits from ${new Date(d.date).toLocaleString()}?`)){
    recovering=true;recoveryEnabled=true;busy=true;controls();
    mode=d.mode;chunks=d.chunks;voiceSegments=d.segments??[];seconds=d.seconds;
    $<HTMLInputElement>('recordingName').value=d.name??'';
    $('audioMode').classList.toggle('selected',mode==='audio');$('videoMode').classList.toggle('selected',mode==='video');
    if(d.editor&&!isEditorDraft(d.editor))throw new Error('Unrecognized saved editor state');
    if(isEditorDraft(d.editor)){
      const snapshot=d.editor;
      await load(snapshot.original);
      partialExport=snapshot.partialExport;
      // The stored edited export is authoritative. Do not silently fall back
      // to the unedited original or re-encode video just to restore preview.
      let edited:AudioBuffer|undefined;
      try{edited=await context().decodeAudioData(await snapshot.output.arrayBuffer());}catch{}
      buffer=edited;history=snapshot.history.map(edit=>({kind:edit.kind,range:{...edit.range}}));
      activeAction=snapshot.activeAction;delivery.setCaption(snapshot.caption);
      setOutput(snapshot.output);ranges(snapshot.selection);
      $('editTools').hidden=!initial||!buffer;
      if(partialExport){const parts=[...voiceSegments];if(chunks.length)parts.push(new Blob(chunks,{type:chunks[0].type}));showPartLinks(parts);}
      message(buffer&&initial?`Recovered your edited recording and ${history.length} edit${history.length===1?'':'s'}. Undo is available.`:'Recovered the saved edited file. This browser cannot decode it for further editing, but playback/download remain available.');
      $('saveStatus').textContent='Recovered saved recording, edits, name, and caption';
    }else{
      if(mode==='audio'){
        const parts=[...voiceSegments];if(chunks.length)parts.push(new Blob(chunks,{type:chunks[0].type}));
        await loadVoice(parts);
      }else await load(new Blob(d.chunks,{type:d.chunks[0].type}));
      message('Recovered the original recording. Older versions did not save edits, so previously lost edits cannot be restored.');
    }
    recovering=false;busy=false;controls();
    // Upgrade a successfully recovered legacy draft; do not rewrite an
    // existing edited snapshot merely by opening it.
    if(!d.editor)checkpoint();
  }
}).catch(()=>message('Could not restore the local draft. No saved draft was deleted. Export anything available before leaving.')).finally(()=>{recovering=false;busy=false;controls();});
if(!isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)message('Recording unavailable here. Use HTTPS in a recent browser with MediaRecorder support.');
draw();controls();
setupUsage($('usagePanel'),()=>!recordingSession()&&!busy);
