import './style.css';
import {renderVoiceEffect} from './voice-effect-client';
import {VOICE_EFFECTS,isVoiceEffect,voiceEffectLabel,type VoiceEffect} from './voice-effects';
import {restoreSavedPreview} from './saved-preview';
import {removeHistoryEdit,timelineMarks} from './edit-timeline';
import {paintWaveform} from './waveform';
import {setupApplyEdit} from './apply-edit';
import {setupQualityAlerts} from './quality-alerts';
import {cleanupAvailability,suggestedNoiseRange,usableNoiseRange,noiseReductionDb} from './cleanup-controls';
import {recordings,archiveRecoveryDraft,RECORDING_LIMIT} from './recordings';
import {cleanAudio} from './denoise-client';
import {setupUsage} from './usage';
import {setupPlayer} from './player';
import {setupStopConfirmation} from './stop-confirmation';
import {setupNoiseReduction} from './noise-reduction';
import {replayEdits,replayEditsAsync,prepareVoiceEffect,withoutVoiceEffects,type AppliedEdit} from './edit-session';
import {setupTelegramDelivery} from './telegram';
import {editBuffer, wav, joinAudioBuffers, type Edit} from './audio';
import {VoiceRecorder, type VoiceState} from './voice-recorder';
import {namedRecordingFile, recordingTitle} from './naming';
import {save,saved,type Draft} from './storage';
import {editorSnapshot,isEditorDraft} from './draft';
import {clampRange, validRange, rangeAfterEdit, formatTime, type TimeRange} from './selection';

const $=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
document.querySelector('#app')!.innerHTML=`<header><span class="logo">◉</span><div><strong>Note Studio</strong><small>Record. Listen. Share.</small></div><span class="private">ON DEVICE</span></header>
<main><nav aria-label="Recording mode"><button id="audioMode" class="selected">Voice</button><button id="videoMode">Video note <small>60s</small></button></nav>
<div class="recordingName"><label for="recordingName">Name (optional)</label><input id="recordingName" type="text" maxlength="100" placeholder="Give your recording a name" autocomplete="off"><small>You can name it later, too.</small></div><details class="captureSettings"><summary>Recording settings</summary><label class="noisePreference"><input id="noiseReduction" type="checkbox"> Microphone noise reduction</label><p class="subtle">Device support varies. You can also clean background noise after recording.</p><p id="noiseReductionStatus" class="subtle" role="status"></p><label class="noisePreference"><input id="qualityWarnings" type="checkbox" checked> Audio quality warnings</label><button id="testQualityPopup" type="button">Test warning popup</button><p class="subtle">Warns about very quiet input, sudden level drops, possible distortion or a low reported input sample rate. Warnings never pause or stop recording. This cannot diagnose Bluetooth signal strength or microphone distance.</p></details><section class="studio"><div class="eyebrow" id="state" role="status">READY</div><h1 id="timer">00:00.0</h1><p id="hint">A little space for your next thought.</p><video id="live" muted playsinline class="round" hidden></video><canvas id="wave" width="720" height="110" aria-label="Audio waveform"></canvas><div class="micDiagnostics"><p id="micInputName" class="subtle">Input: not recording</p><meter id="micInputLevel" min="-70" max="0" low="-50" high="-5" optimum="-20" value="-70" aria-label="Microphone signal level in decibels"></meter><p id="qualityLiveStatus" class="subtle" role="status">Live microphone check · ready</p></div><div class="controls"><button id="record" class="primary">● Start recording</button><button id="pause" disabled>Pause</button><button id="stop" disabled>■ Stop recording</button></div><label class="stopPreference"><input id="confirmStopPreference" type="checkbox" checked> Confirm before stopping</label><div id="stopPrompt" class="stopPrompt" role="alertdialog" aria-labelledby="stopPromptTitle" aria-describedby="stopPromptDescription" hidden><strong id="stopPromptTitle">Stop this recording?</strong><p id="stopPromptDescription">Your recording will be ready to play and save.</p><div class="controls"><button id="cancelStop">Go back</button><button id="acceptStop" class="primary">Finish recording</button></div></div></section>
<p id="message" role="status" aria-live="polite">Tap Start recording when you’re ready.</p>
<section id="editor" hidden><p id="saveStatus" class="subtle" role="status" aria-live="polite">Auto-save ready</p><div class="sectionTitle"><h2>Your recording</h2><button id="delete" class="danger">Delete</button></div><button id="continueRecording">＋ Continue recording</button><p id="continueHint" class="subtle">Add more voice audio to the end. Your current edits stay applied.</p><div id="playback" class="playback"><audio id="previewAudio" preload="metadata" hidden></audio><video id="previewVideo" class="round" playsinline webkit-playsinline disablepictureinpicture disableremoteplayback preload="metadata" hidden></video><div class="waveformTimeline"><canvas id="editWave" width="720" height="110" aria-label="Waveform with white muted sections, red beep sections and yellow cut boundaries"></canvas><input id="playbackSeek" class="waveformSeek" type="range" min="0" max="0" step="0.01" value="0" aria-label="Seek on recording waveform"><span id="waveformPlayhead" class="waveformPlayhead" aria-hidden="true"></span></div><p class="waveformLegend"><span class="legendMute">White: mute</span><span class="legendBeep">Red: beep</span><span class="legendCut">Yellow: trim / cut boundary</span></p><div class="playerControls"><button id="play">▶ Play</button><button id="playbackSpeed" type="button" aria-label="Playback speed 1 times. Tap to change speed.">1× speed</button><button id="expandPlayer" aria-expanded="false" aria-controls="playback">Expand player</button></div><p id="playbackTime" class="subtle">00:00.00 / 00:00.00</p></div><div id="voiceParts" hidden></div><div id="editTools"><section id="voiceEffects"><h3>Voice effects</h3><p class="subtle">Three voice styles, with pitch and vocal-tone shaping. Preview before applying. Switching effects preserves your original and other edits. Effects committed by Continue recording cannot be separated.</p><label for="voiceEffect">Effect</label><select id="voiceEffect"><option value="trickster">Trickster</option><option value="wacky">Wacky</option><option value="villain-v2">Villain (Deep Voice)</option></select><div class="editActions"><button id="previewEffect">Preview effect</button><button id="stopEffectPreview">Hear current recording</button><button id="applyEffect" class="primary">Apply effect</button><button id="removeVoiceEffects">Revert to original voice</button></div><p id="effectState" class="subtle" role="status"></p><p id="effectStatus" role="status" class="subtle">No preview. Saved audio changes only after Apply effect.</p></section><section id="cleanupTools"><h3>Clean background noise</h3><p class="subtle">Reduce steady sounds like fans or hiss. We’ll suggest a quiet section to use. Listen to the result before saving.</p><div class="editActions"><button id="denoise">Reduce noise</button><button id="compareOriginal">Listen to original</button></div><p id="cleanupState" class="cleanupState" role="status"></p><p id="cleanupStatus" class="subtle" role="status">Compare with the original to hear the difference.</p></section><section id="advancedEdits" class="simpleDetails"><h3>Trim, mute or beep a section</h3><h3>1. Choose a section</h3><p class="subtle">Drag the start and end sliders, or pause playback and mark each point.</p><div class="editActions"><button id="markStart">Set start here</button><button id="markEnd">Set end here</button><button id="playRange">Play selection</button></div><p id="selectionSummary" role="status" class="subtle">Choose the start and end of the section to edit.</p><div class="rangeLabels"><label>Start <input id="start" type="number" min="0" step="0.01" value="0"> seconds</label><label>End <input id="end" type="number" min="0" step="0.01" value="0"> seconds</label></div><label class="sliderLabel">Selection start<input id="startRange" type="range" min="0" step="0.01" value="0"></label><label class="sliderLabel">Selection end<input id="endRange" type="range" min="0" step="0.01" value="0"></label><h3>2. Choose an action</h3><div class="editActions" role="group" aria-label="Range edit action"><button id="trim" aria-pressed="false">Trim to selection</button><button id="cut" aria-pressed="false">Remove section</button><button id="mute" aria-pressed="false">Mute</button><button id="beep" aria-pressed="false">Beep</button></div><h3>3. Apply your change</h3><button id="applyEdit" class="primary" disabled>Apply edit</button><p id="applyEditStatus" class="subtle" role="status" aria-live="polite">Choose a section and an action first.</p><p id="activeAction" class="subtle" role="status">Choose a section, then remove it, mute it, or add a beep.</p><div class="editActions"><button id="nextRange">Select another section</button></div><p id="editHint" class="subtle">Changes are saved on this device.</p></section><div class="editActions"><button id="undo" disabled>Undo</button><button id="discard" disabled>Reset edits</button></div><section class="simpleDetails"><h3>Edit history</h3><ol id="appliedEdits" aria-label="Applied edits"></ol></section></div><div class="export"><h3>Save or share</h3><p id="format"></p><button id="download" class="primary">Save to device</button><button id="share">Share…</button><div id="botDelivery"></div><p class="subtle">Files are saved and sent with your edits included.</p></div></section>
<aside><details class="simpleDetails"><summary>Privacy and storage</summary><p>Recording and editing stay on this device. Recordings are never uploaded automatically. Minimal usage statistics count recorder openings and bot Start presses using pseudonymous IDs; recording contents, captions, names, and usernames are not stored in those statistics. Send to bot and Publish upload only the current export to our Cloudflare server and Telegram; our server does not save recordings. Original recording chunks are saved locally when possible. Closing, calls, storage limits, or a suspended web view can lose the latest chunk or leave an unplayable partial file. Completed edits, Undo history, name, and caption are saved on this device when storage is available. Check the save status before closing; export important recordings as a backup.</p><button id="clear">Clear recovery copy</button></details></aside><aside id="usagePanel"></aside><section id="recentRecordings"><h2>Recent recordings</h2><p class="subtle">Your last 20 recordings on this device. Play them here or open one to edit. The oldest is replaced when the list is full.</p><p id="libraryStatus" role="status">Loading recordings…</p><div id="recordingsList"></div></section><footer>Made for the moments between messages.</footer></main><div id="qualityPopup" class="qualityPopup" role="status" aria-live="polite" aria-atomic="true" hidden><strong id="qualityPopupTitle"></strong><p id="qualityPopupMessage"></p><button id="qualityPopupDismiss">Got it · keep recording</button></div>`;
document.querySelector('.captureSettings')!.append(document.querySelector('.stopPreference')!);
$('usagePanel').before($('recentRecordings'));
let mode:'audio'|'video'='audio', recorder:MediaRecorder|undefined, stream:MediaStream|undefined, ctx:AudioContext|undefined;
let chunks:Blob[]=[], original:Blob|undefined, output:Blob|undefined, buffer:AudioBuffer|undefined, initial:AudioBuffer|undefined, history:AppliedEdit[]=[];
let seconds=0,last=0, active=false,busy=true, previewURL='',liveRAF=0,analyser:AnalyserNode|undefined, micSource:MediaStreamAudioSourceNode|undefined, canvasStream:MediaStream|undefined;
let persist=Promise.resolve();
let recovering=false,recoveryEnabled=false,saveRevision=0,savedRevision=0;
let voice:VoiceRecorder|undefined, voiceSegments:Blob[]=[];
let partialExport=false;
let continuationBase:Blob|undefined;
let recordingId=crypto.randomUUID() as string,recordingCreated=Date.now();
const forgottenRecordings=new Set<string>();
let comparingOriginal=false,comparisonURL='';
let effectPreviewURL='';
function clearEffectPreview(){if(effectPreviewURL){URL.revokeObjectURL(effectPreviewURL);effectPreviewURL='';} $('effectStatus').textContent='Preview off. Playback uses your current saved edits.';}
let partURLs:string[]=[];
let libraryPlayers:{media:HTMLMediaElement;url:string}[]=[];
function clearLibraryPlayers(){for(const {media,url} of libraryPlayers){media.pause();media.removeAttribute('src');media.load();URL.revokeObjectURL(url);}libraryPlayers=[];}
const recordingName=() => recordingTitle($<HTMLInputElement>('recordingName').value);
function recordingSession(){return !!voice?.sessionOpen||!!recorder&&recorder.state!=='inactive';}
let activeAction:Edit|undefined;
const editButtons:{id:string;kind:Edit;label:string}[]=[{id:'trim',kind:'trim',label:'Trim to selection'},{id:'cut',kind:'delete',label:'Remove section'},{id:'mute',kind:'mute',label:'Mute'},{id:'beep',kind:'beep',label:'Beep'}];
function showActiveAction(){
  for(const {id,kind} of editButtons){
    $(id).classList.toggle('activeEdit',activeAction===kind);
    $(id).setAttribute('aria-pressed',String(activeAction===kind));
  }
  const selected=editButtons.find(action=>action.kind===activeAction);
  $('activeAction').textContent=selected
    ? `${selected.label} selected. Tap Apply to change the recording. Choosing an action or changing the range does not apply an edit.`
    : 'Choose a section and an action, then tap Apply edit.';
}
const live=$<HTMLVideoElement>('live'), wave=$<HTMLCanvasElement>('wave');
const player=setupPlayer({root:$('playback'),audio:$<HTMLAudioElement>('previewAudio'),video:$<HTMLVideoElement>('previewVideo'),play:$<HTMLButtonElement>('play'),expand:$<HTMLButtonElement>('expandPlayer'),seek:$<HTMLInputElement>('playbackSeek'),time:$('playbackTime'),playhead:$('waveformPlayhead'),speed:$<HTMLButtonElement>('playbackSpeed'),beforePlay:()=>{if(ctx&&ctx.state!=='running')void ctx.resume().catch(()=>{});},notice:text=>message(text)});
for(const id of ['previewAudio','previewVideo'])$(id).addEventListener('play',()=>{for(const {media} of libraryPlayers)media.pause();});
const message=(s:string)=>{$('message').textContent=s;};
const context=()=>ctx??=new AudioContext();
function mime(video:boolean){return (video?['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/webm;codecs=vp8,opus','video/mp4','video/webm']:['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus']).find(t=>MediaRecorder.isTypeSupported(t));}
function checkpoint(){
  if(recovering)return;
  recoveryEnabled=true;
  const revision=++saveRevision;
  const selection=clampRange(readRange(),buffer?.duration??seconds);
  const draft:Draft={retainInLibrary:!forgottenRecordings.has(recordingId),recordingId,created:recordingCreated,mode,chunks:[...chunks],segments:mode==='audio'?[...voiceSegments]:undefined,name:recordingName(),seconds,date:Date.now(),editor:original&&output?editorSnapshot({original,output,history,selection,caption:delivery.getCaption(),activeAction,partialExport}):undefined};
  $('saveStatus').textContent='Saving on this device…';
  persist=persist.then(async()=>{await save(draft);if(draft.editor&&!forgottenRecordings.has(draft.recordingId!)){try{await recordings.put({id:draft.recordingId!,created:draft.created!,draft});await renderRecordings();}catch{$('libraryStatus').textContent='Recent recording could not be saved. Device storage may be full; download your recording.';}}}).then(()=>{
    savedRevision=Math.max(savedRevision,revision);
    if(revision===saveRevision)$('saveStatus').textContent='Saved on this device · recording and edits';
  }).catch(()=>{
    if(revision===saveRevision)$('saveStatus').textContent='Not saved: local storage unavailable or full. Download before leaving.';
    message('Local auto-save failed. Your open recording and edits are retained, but download before closing this page.');
  });
}
function saveEditorChange(){if(!recovering&&!recordingSession()&&!busy&&original&&output)checkpoint();}
function clock(){if(active&&analyser){qualityAlerts.sample(analyser,performance.now());try{draw();}catch{/* A waveform display failure must not disable recording or diagnostics. */}}if(active){const now=performance.now();seconds+=(now-last)/1000;last=now;if(mode==='video'&&seconds>=60){seconds=60;stop();}}$('timer').textContent=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${(seconds%60).toFixed(1).padStart(4,'0')}`;}
setInterval(clock,100);
let renderedHistory='';
function renderEditHistory(){
  const key=JSON.stringify(history);if(key===renderedHistory)return;renderedHistory=key;
  const list=$('appliedEdits');list.replaceChildren();
  history.forEach((edit,index)=>{
    const item=document.createElement('li'),description=document.createElement('span'),button=document.createElement('button');
    const label=edit.kind.startsWith('fx-')?`${voiceEffectLabel(edit.kind.slice(3))} effect`:edit.kind==='trim'?'Trim':edit.kind==='denoise'?'Noise cleanup':edit.kind==='beep'?'Beep':edit.kind==='mute'?'Mute':'Remove';
    description.textContent=`${label} · ${(edit.ranges??[edit.range]).map(range=>`${formatTime(range.start)} → ${formatTime(range.end)}`).join(', ')}`;
    button.textContent='Undo';button.className='undoHistoryEdit';button.setAttribute('aria-label',`Undo edit ${index+1}: ${label}`);button.onclick=()=>void undoHistoryEdit(index);
    item.append(description,button);list.append(item);
  });
  $('undo').textContent=history.length?`Undo (${history.length})`:'Undo';
}
function refreshCleanupState(){
 const applied=history.some(edit=>edit.kind==='denoise');
 if(!applied&&$('cleanupStatus').textContent?.startsWith('Selected noise sample reduced'))$('cleanupStatus').textContent='Noise cleanup is not applied. Choose a noise-only sample, then tap Reduce noise.';
 const clean=$<HTMLButtonElement>('denoise'),compare=$<HTMLButtonElement>('compareOriginal');
 clean.textContent=applied?'✓ Noise reduction applied':'Reduce noise';
 clean.classList.toggle('selected',applied);clean.setAttribute('aria-pressed',String(applied));
 compare.textContent=comparingOriginal?'Original preview ON · Hear edited':'Hear original';
 compare.classList.toggle('selected',comparingOriginal);compare.setAttribute('aria-pressed',String(comparingOriginal));
 $('cleanupState').textContent=`Noise cleanup: ${applied?'APPLIED':'NOT APPLIED'} · Preview: ${comparingOriginal?'ORIGINAL (before all edits)':applied?'EDITED (noise reduced)':history.length?'EDITED':'ORIGINAL'}`;
}
function controls(){const effectsLocked=busy||recordingSession()||mode!=='audio'||!buffer||!initial;for(const id of ['previewEffect','stopEffectPreview','applyEffect','voiceEffect'])($<HTMLButtonElement>(id)).disabled=effectsLocked;$('voiceEffects').hidden=mode!=='audio';$('effectState').textContent='Saved voice: '+(history.filter(edit=>edit.kind.startsWith('fx-')).map(edit=>voiceEffectLabel(edit.kind.slice(3))).join(', ')||'Original · no effect');$<HTMLButtonElement>('removeVoiceEffects').disabled=effectsLocked||(!effectPreviewURL&&!history.some(edit=>edit.kind.startsWith('fx-')));if(recovering)busy=true;for(const {media} of libraryPlayers){media.inert=busy||recordingSession();if(media.inert)media.pause();}showActiveAction();renderEditHistory();const recording=recordingSession();for(const id of ['audioMode','videoMode','record'])$<HTMLButtonElement>(id).disabled=recording||busy;$<HTMLButtonElement>('pause').disabled=!recording||busy;$<HTMLButtonElement>('stop').disabled=!recording||busy;$('record').hidden=recording;$('pause').hidden=$('stop').hidden=!recording;$('pause').textContent=voice?.state==='paused'||recorder?.state==='paused'?'Resume':'Pause';$('state').textContent=busy?'GETTING IT READY':recording?(active?'RECORDING':'PAUSED'):original?'READY TO PLAY':'READY';for(const id of ['delete','clear','cut','mute','beep','undo','discard','download','share','play','nextRange','markStart','markEnd','playRange','trim','denoise','compareOriginal','continueRecording'])$<HTMLButtonElement>(id).disabled=recording||busy; $<HTMLButtonElement>('undo').disabled=recording||busy||!history.length;$<HTMLButtonElement>('discard').disabled=recording||busy||buffer===initial;for(const id of ['cut','trim','mute','beep','playRange'])$<HTMLButtonElement>(id).disabled=recording||busy||!buffer||!validRange(readRange(),buffer.duration);const cleanup=cleanupAvailability({recording,busy,audio:mode==='audio',decoded:!!buffer,original:!!initial,edited:history.length>0,applied:history.some(edit=>edit.kind==='denoise')});refreshCleanupState();$<HTMLButtonElement>('denoise').disabled=!cleanup.clean;$<HTMLButtonElement>('compareOriginal').disabled=!cleanup.compare;$('cleanupTools').hidden=mode!=='audio';$('continueRecording').hidden=$('continueHint').hidden=mode!=='audio';$<HTMLButtonElement>('continueRecording').disabled=recording||busy||!buffer||partialExport;for(const button of document.querySelectorAll<HTMLButtonElement>('#recordingsList button, #appliedEdits button'))button.disabled=recording||busy;for(const id of ['start','end','startRange','endRange'])$<HTMLInputElement>(id).disabled=recording||busy;$<HTMLInputElement>('recordingName').disabled=busy;player.setDisabled(recording||busy);$<HTMLButtonElement>('nextRange').disabled=recording||busy||!buffer;delivery.update();stopConfirmation.refresh();qualityAlerts.setRecording(active);applyEdit.refresh();noiseReduction.update(busy||recording&&(mode==='video'||voice?.state!=='paused'));}
function release(){qualityAlerts.bindStream();qualityAlerts.setRecording(false);cancelAnimationFrame(liveRAF);stream?.getTracks().forEach(t=>t.stop());canvasStream?.getTracks().forEach(t=>t.stop());live.srcObject=null;live.hidden=true;micSource?.disconnect();analyser?.disconnect();analyser=undefined;}
function draw(){
  const displayed=comparingOriginal?initial:buffer;
  let data=displayed?.getChannelData(0);
  if(active&&analyser){data=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(data as Float32Array<ArrayBuffer>);}
  const marks=comparingOriginal?[]:timelineMarks(history,initial?.duration??displayed?.duration??seconds);
  for(const canvas of [wave,$<HTMLCanvasElement>('editWave')])paintWaveform(canvas,data,displayed?.duration??seconds,marks,displayed&&!comparingOriginal?readRange():undefined);
}
function setOutput(blob:Blob){clearEffectPreview();comparingOriginal=false;$('compareOriginal').textContent='Listen to original';if(comparisonURL){URL.revokeObjectURL(comparisonURL);comparisonURL='';}output=blob;const previous=previewURL;previewURL=URL.createObjectURL(blob);player.setSource(previewURL,mode==='video',buffer?.duration??seconds);if(previous)URL.revokeObjectURL(previous);$('format').textContent=mode==='audio'?`Audio file · ready to save or send`:`Video file · ready to save or send`;}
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
  draw();controls();applyEdit.changed();saveEditorChange();
}
function ranges(range:TimeRange={start:0,end:0}){
  const d=buffer?.duration??seconds, next=clampRange(range,d);
  for(const id of ['start','end','startRange','endRange'])$<HTMLInputElement>(id).max=String(d);
  for(const key of ['start','end'] as const)for(const suffix of ['', 'Range'])$<HTMLInputElement>(key+suffix).value=String(next[key]);
  selectionChanged();
}
async function load(blob:Blob,decoded?:AudioBuffer){if(!continuationBase){recordingId=crypto.randomUUID();recordingCreated=Date.now();}busy=true;controls();original=blob;activeAction=undefined;$('editor').hidden=false;buffer=initial=undefined;history=[];setOutput(blob);try{buffer=initial=decoded??await context().decodeAudioData(await blob.arrayBuffer());seconds=buffer.duration;player.setDurationHint(buffer.duration);if(mode==='audio')setOutput(wav(buffer));$('editTools').hidden=false;$('cut').hidden=$('trim').hidden=$('mute').hidden=mode==='video';$('editHint').textContent=mode==='video'?'Add a beep to the selected audio. Keep the app open while saving the video.':'Choose a section and an action, then tap Apply edit.';}catch{$('editTools').hidden=true;message('Recording is available to preview/export. This browser cannot decode its audio for editing. Try an external browser; partial recovery files may be unplayable.');}ranges();clock();busy=false;controls();if(!recovering)checkpoint();}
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
  qualityAlerts.bindStream(input);noiseReduction.inspect(input);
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
async function startVoice(append=false){
  if(append&&(!buffer||partialExport))return;
  if(append&&!confirm('Continue this recording? New audio is added to the end. Existing edits stay applied; Undo history starts fresh after you finish.'))return;
  if(!append&&original&&!confirm('Start a new recording? This replaces the current recording and recovery data.'))return;
  if(!isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){message('Recording requires HTTPS and microphone/MediaRecorder support.');return;}
  const type=mime(false);if(!type){message('No supported audio recording codec. Try a recent external browser.');return;}
  player.media.pause();busy=true;controls();await persist;
  const base=append?wav(buffer!):undefined;
  let initialized=false;
  voice=new VoiceRecorder({
    getStream:()=>navigator.mediaDevices.getUserMedia({audio:noiseReduction.audio()}),
    createRecorder:input=>new MediaRecorder(input,{mimeType:type}),
    prepareStream:prepareVoiceStream,
    releaseStream:()=>{qualityAlerts.bindStream();micSource?.disconnect();analyser?.disconnect();analyser=undefined;},
    stateChanged:(state:VoiceState)=>{
      if(active)clock();
      active=state==='recording';busy=['starting','pausing','stopping'].includes(state);
      if(active){
        if(!initialized){
          initialized=true;if(!base){recordingId=crypto.randomUUID();recordingCreated=Date.now();}continuationBase=base;chunks=[];voiceSegments=base?[base]:[];seconds=base?buffer!.duration:0;partialExport=false;clearPartLinks();if(!base)delivery.setCaption('');
          original=output=undefined;buffer=initial=undefined;history=[];$('editor').hidden=true;
        }
        last=performance.now();
      }
      controls();
    },
    snapshotChanged:snapshot=>{chunks=snapshot.chunks;voiceSegments=continuationBase?[continuationBase,...snapshot.segments]:snapshot.segments;checkpoint();},
    notice:message,
  });
  try{await voice.start();message(append?'Adding audio to this recording. Tap Stop recording when finished.':'Recording locally. Pause or interruptions preserve separate parts; Resume reconnects your microphone.');}
  catch(e){message(error(e));}
}
async function stopVoice(){
  busy=true;controls();
  try{const parts=await voice!.stop();checkpoint();await loadVoice(continuationBase?[continuationBase,...parts]:parts);continuationBase=undefined;}
  catch(e){message(error(e));}
  finally{busy=false;controls();}
}
async function record(){if(mode==='audio'){await startVoice();return;}if(original&&!confirm('Start a new recording? This replaces the current recording and recovery data.'))return;busy=true;controls();try{if(!isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error('Recording needs HTTPS (or localhost), microphone/camera access, and MediaRecorder. Try a recent external browser.');const type=mime(mode==='video');if(!type)throw new Error('No supported recording codec on this device. Try a recent external browser.');await context().resume();stream=await navigator.mediaDevices.getUserMedia({audio:noiseReduction.audio(),video:mode==='video'?{facingMode:'user',width:{ideal:720},height:{ideal:720}}:false});qualityAlerts.bindStream(stream);noiseReduction.inspect(stream);analyser=context().createAnalyser();analyser.fftSize=2048;micSource=context().createMediaStreamSource(stream);micSource.connect(analyser);let source=stream;if(mode==='video'){live.srcObject=stream;live.hidden=false;await live.play();const canvas=document.createElement('canvas');canvas.width=canvas.height=480;if(!canvas.captureStream)throw new Error('Square video recording is unavailable in this browser. Try another browser.');const paint=()=>{const w=live.videoWidth,h=live.videoHeight,s=Math.min(w,h);if(s)canvas.getContext('2d')!.drawImage(live,(w-s)/2,(h-s)/2,s,s,0,0,480,480);liveRAF=requestAnimationFrame(paint);};paint();canvasStream=canvas.captureStream(30);source=new MediaStream([...canvasStream.getVideoTracks(),...stream.getAudioTracks()]);}
recorder=new MediaRecorder(source,{mimeType:type});recordingId=crypto.randomUUID();recordingCreated=Date.now();delivery.setCaption('');chunks=[];seconds=0;buffer=initial=undefined;original=output=undefined;history=[];$('editor').hidden=true;await persist;await save().catch(()=>message('Local recovery unavailable; export before leaving.'));recorder.ondataavailable=e=>{if(e.data.size){chunks.push(e.data);checkpoint();}};recorder.onstop=()=>{active=false;release();const blob=new Blob(chunks,{type:recorder!.mimeType});checkpoint();if(blob.size)void load(blob);else {busy=false;message('No media was captured. Check permissions and try again.');}controls();};recorder.onerror=()=>{message('Recording interrupted. Captured chunks are being retained; preview/export what is available.');stop();};for(const track of stream.getTracks()){track.onended=()=>{message('Microphone or camera stopped. Captured content is retained. Stop to preview, then start again when access returns.');stop();};track.onmute=()=>{if(active)pause();message('Input interrupted. Recording paused; check your microphone/camera before resuming.');};}recorder.start(1000);active=true;last=performance.now();message(mode==='video'?'Video-note mode · square crop · automatically stops at 60 seconds.':'Recording locally. Pause whenever you need.');draw();}catch(e){release();message(error(e));}finally{busy=false;controls();}}
function error(e:unknown){return e instanceof Error?`${e.name === 'NotAllowedError'?'Permission denied. Allow microphone/camera in device settings, then try again.':e.message}`:String(e);}
function pause(){if(voice?.sessionOpen){if(voice.state==='recording')void voice.pause();else if(voice.state==='paused')void voice.start().then(()=>{if(voice?.state==='recording')message('Microphone reconnected. Recording locally; check the waveform as you speak.');}).catch(e=>message(error(e)));return;}if(!recorder||recorder.state==='inactive')return;if(recorder.state==='recording'){clock();active=false;recorder.pause();recorder.requestData();checkpoint();}else{if(stream?.getTracks().some(t=>t.readyState==='ended')){message('Input ended. Stop and start a new recording.');return;}recorder.resume();last=performance.now();active=true;}controls();}
function stop(){stopConfirmation.close();if(voice?.sessionOpen){void stopVoice();return;}if(recorder&&recorder.state!=='inactive'){active=false;busy=true;recorder.stop();controls();}}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&recoveryEnabled&&original&&output)checkpoint();if(document.hidden&&active){pause();message('App backgrounded: recording paused. Return and tap Resume. Latest unsaved chunks may be lost if the app is closed.');}});
window.addEventListener('pagehide',()=>{for(const {media} of libraryPlayers)media.pause();if(recoveryEnabled&&original&&output)checkpoint();if(recordingSession())stop();});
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
    if(!buffer)return;const [a,b]=kind.startsWith('fx-')?[0,buffer.duration]:selection();
    const selected={start:a,end:b};const beforeCleanup=kind==='denoise'?buffer:undefined;
    player.media.pause();
    if(kind==='delete'&&b-a>=buffer.duration-.001&&!confirm('Delete the selected section, which covers almost the entire recording?'))return;
    busy=true;controls();if(kind==='denoise'){$('cleanupStatus').textContent='Cleaning audio on this device…';message('Cleaning background noise locally. Keep the Mini App open.');}const next=kind.startsWith('fx-')?await renderVoiceEffect(context(),buffer,kind.slice(3) as VoiceEffect):kind==='denoise'?await cleanAudio(context(),buffer,a,b):editBuffer(context(),buffer,a,b,kind);
    const blob=mode==='audio'?wav(next):await renderVideo(next);
    history.push({kind,range:selected});activeAction=kind;buffer=next;setOutput(blob);
    ranges(rangeAfterEdit(selected,kind,next.duration));
    if(kind==='denoise'){const reduction=noiseReductionDb(beforeCleanup!,next,a,b);$('cleanupStatus').textContent=`Selected noise sample reduced by ${reduction.toFixed(1)} dB. ${reduction<1?'Very little measurable change. Undo cleanup and choose an audible noise-only sample.':'Listen to original and edited audio to judge voice quality.'} Undo Noise cleanup in history to remove it.`;}
    message(`${kind.startsWith('fx-')?'Voice effect applied to':kind==='trim'?'Trimmed to':kind==='denoise'?'Noise cleanup applied using noise profile':kind==='beep'?'Beeped':kind==='mute'?'Muted':'Deleted'} ${formatTime(a)} → ${formatTime(b)}. ${kind==='delete'?'Choose a new section for another edit.':kind==='trim'?'Only the selected section remains. Undo restores the rest.':'The selection is unchanged; Play selection to check it.'}`);
    return true;
  }catch(e){if(kind==='denoise')$('cleanupStatus').textContent=error(e);message(error(e));return false;}finally{busy=false;controls();saveEditorChange();}
}
async function restore(target:AudioBuffer, range:TimeRange){
  busy=true;controls();try{
    const blob=target===initial&&mode==='video'?original!:mode==='audio'?wav(target):await renderVideo(target);
    buffer=target;setOutput(blob);ranges(range);return true;
  }catch(e){message(error(e));return false;}finally{busy=false;controls();}
}
$('continueRecording').onclick=()=>void startVoice(true);
$('record').onclick=()=>void record();$('pause').onclick=pause;$('stop').onclick=()=>stopConfirmation.requestStop();
for(const m of ['audio','video'] as const)$(m+'Mode').onclick=async()=>{if(mode===m)return;if(original&&!confirm('Switch mode and replace this recording? Export it first if needed.'))return;await reset();mode=m;$('audioMode').classList.toggle('selected',m==='audio');$('videoMode').classList.toggle('selected',m==='video');$('hint').textContent=m==='audio'?'A little space for your next thought.':'A square frame. A minute to say it.';message(m==='audio'?'Microphone permission only after Record.':'Camera and microphone permission only after Record. Maximum 60 seconds.');};
for(const id of ['start','end'])for(const suffix of ['', 'Range'])$<HTMLInputElement>(id+suffix).oninput=()=>{$<HTMLInputElement>(id+(suffix?'':'Range')).value=$<HTMLInputElement>(id+suffix).value;activeAction=undefined;selectionChanged();};
function selectedVoiceEffect(){const value=$<HTMLSelectElement>('voiceEffect').value;if(!isVoiceEffect(value))throw new Error('Choose a voice effect.');return value;}
$('previewEffect').onclick=async()=>{
 if(busy||recordingSession()||mode!=='audio'||!buffer||!initial)return;
 player.media.pause();clearEffectPreview();busy=true;controls();
 try{
  const effect=selectedVoiceEffect();$('effectStatus').textContent='Preparing preview…';
  await new Promise(resolve=>setTimeout(resolve,0));
  const session=await prepareVoiceEffect(context(),initial!,history,effect,renderVoiceEffect);
  const next=session.buffer;
  comparingOriginal=false;refreshCleanupState();
  effectPreviewURL=URL.createObjectURL(wav(next));player.setSource(effectPreviewURL,false,next.duration);
  $('effectStatus').textContent=`PREVIEW ONLY: ${VOICE_EFFECTS[effect]}. Tap Play. Save and Send still use the current recording until Apply effect.`;
 }catch(e){if(output)setOutput(output);message(error(e));}finally{busy=false;controls();}
};
$('stopEffectPreview').onclick=()=>{if(!output||busy)return;setOutput(output);draw();controls();};
$('voiceEffect').onchange=()=>{if(effectPreviewURL&&output)setOutput(output);};
$('removeVoiceEffects').onclick=async()=>{
 if(busy||recordingSession()||mode!=='audio'||!initial)return;
 const next=withoutVoiceEffects(history);
 if(next.length===history.length){if(output)setOutput(output);controls();return;}
 busy=true;controls();
 try{
  const restored=replayEdits(context(),initial,next);
  if(await restore(restored,readRange())){
   history=next;activeAction=undefined;applyEdit.changed();draw();checkpoint();
   $('effectStatus').textContent='Original voice restored. Trims, removed sections, mutes, beeps and noise cleanup remain applied.';
   message('Voice effects removed. Your other edits are kept.');
  }
 }catch(e){message(error(e));}finally{busy=false;controls();}
};
$('applyEffect').onclick=async()=>{
 if(busy||recordingSession()||mode!=='audio'||!buffer||!initial)return;
 player.media.pause();busy=true;controls();
 try{
  const effect=selectedVoiceEffect();$('effectStatus').textContent='Rendering from your original voice…';
  const session=await prepareVoiceEffect(context(),initial,history,effect,renderVoiceEffect);
  const blob=wav(session.buffer),selected=readRange();
  history=session.history;activeAction=undefined;buffer=session.buffer;setOutput(blob);ranges(selected);checkpoint();
  $('effectStatus').textContent=`APPLIED: ${VOICE_EFFECTS[effect]}. Included in Save and Send. Switching presets always starts from your original voice.`;
  message('Voice effect applied. Your other edits are preserved.');
 }catch(e){if(output)setOutput(output);message(error(e));}finally{busy=false;controls();}
};
$('denoise').onclick=()=>{
  if(busy||recordingSession()||!buffer||history.some(edit=>edit.kind==='denoise'))return;
  try{
    if(!usableNoiseRange(readRange(),buffer.duration,buffer.sampleRate)||readRange().end-readRange().start>2){
      const profile=suggestedNoiseRange(buffer.getChannelData(0),buffer.sampleRate);ranges(profile);
    }
    const profile=readRange();
    if(!confirm(`Use ${formatTime(profile.start)}–${formatTime(profile.end)} as the background-noise sample? It must contain noise ONLY, no speech. Cancel to play the selection and adjust it first. Cleanup affects the whole recording.`)){
      $('advancedEdits').scrollIntoView({block:'nearest'});$('cleanupStatus').textContent='Play selection to check for noise only, adjust its boundaries, then tap Reduce noise.';return;
    }
    void edit('denoise');
  }catch(e){$('cleanupStatus').textContent=error(e);}
};
$('compareOriginal').onclick=()=>{
  if(busy||recordingSession()||!initial||!buffer||!history.length)return;
  clearEffectPreview();
  const position=player.media.currentTime;
  player.media.pause();comparingOriginal=!comparingOriginal;
  if(comparingOriginal){if(!comparisonURL)comparisonURL=URL.createObjectURL(wav(initial));player.setSource(comparisonURL,false,initial.duration);}
  else player.setSource(previewURL,false,buffer.duration);
  const media=player.media;
  const seek=()=>{media.currentTime=Math.min(position,Math.max(0,(comparingOriginal?initial!:buffer!).duration-.01));};
  if(media.readyState>=1)seek();else media.addEventListener('loadedmetadata',seek,{once:true});
  $('compareOriginal').textContent=comparingOriginal?'Listen to edited version':'Listen to original';
  $('cleanupStatus').textContent=buffer===initial?'Playing the original. Apply cleanup to hear a difference.':comparingOriginal?'Playing original before all edits. Downloads and sending still use the edited version.':'Playing the edited version used for downloads and sending. Position matches only when edits have not changed the duration.';
  refreshCleanupState();draw();
  void media.play().catch(()=>message('Tap Play to start the selected preview on this device.'));
};

async function undoHistoryEdit(index:number){
  if(busy||recordingSession()||!initial)return;
  busy=true;controls();
  try{
    const next=removeHistoryEdit(history,index,initial.duration),target=await replayEditsAsync(context(),initial,next,renderVoiceEffect);
    if(await restore(target,{start:0,end:0})){
      history=next;activeAction=undefined;applyEdit.changed();draw();checkpoint();
      message('Selected edit undone. Other edits remain attached to their original audio.');
    }
  }catch(e){message(error(e));}finally{busy=false;controls();}
}
$('undo').onclick=()=>void undoHistoryEdit(history.length-1);
$('discard').onclick=async()=>{if(initial&&confirm('Discard all edits?')&&await restore(initial,readRange())){history=[];draw();checkpoint();controls();}};
function markBoundary(key:'start'|'end'){
  if(!buffer)return;
  const time=Math.min(buffer.duration,Math.round(player.media.currentTime*100)/100);
  $<HTMLInputElement>(key).value=$<HTMLInputElement>(key+'Range').value=String(time);
  activeAction=undefined;selectionChanged();
}
$('markStart').onclick=()=>markBoundary('start');
$('markEnd').onclick=()=>markBoundary('end');
$('playRange').onclick=()=>{try{const [a,b]=selection();player.playSelection(a,b);}catch(e){message(error(e));}};
$('nextRange').onclick=()=>{if(!buffer)return;activeAction=undefined;const end=readRange().end;const start=Number.isFinite(end)?Math.min(end,buffer.duration):0;ranges({start,end:start});message('Choose the start and end of the next section, select an action, then tap Apply. Earlier edits stay applied.');};
async function reset(){clearEffectPreview();recoveryEnabled=false;++saveRevision;delivery.setCaption('');player.media.pause();voice=undefined;continuationBase=undefined;voiceSegments=[];partialExport=false;clearPartLinks();$<HTMLInputElement>('recordingName').value='';await persist;await save().catch(()=>message('Could not clear recovery storage. Use browser site settings to clear this site’s data.'));original=output=undefined;activeAction=undefined;buffer=initial=undefined;history=[];chunks=[];seconds=0;if(previewURL)URL.revokeObjectURL(previewURL);if(comparisonURL)URL.revokeObjectURL(comparisonURL);comparisonURL='';comparingOriginal=false;player.clear();$('editor').hidden=true;clock();draw();controls();}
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
const applyEdit=setupApplyEdit({actions:editButtons.map(action=>({...action,button:$<HTMLButtonElement>(action.id)})),button:$<HTMLButtonElement>('applyEdit'),status:$('applyEditStatus'),selected:()=>activeAction,select:kind=>{activeAction=kind;controls();saveEditorChange();},allowed:kind=>!busy&&!recordingSession()&&!!buffer&&validRange(readRange(),buffer.duration)&&(mode==='audio'||kind==='beep'),describeRange:()=>{const range=readRange();return `${formatTime(range.start)} → ${formatTime(range.end)}`;},apply:edit});
const qualityAlerts=setupQualityAlerts({enabled:$<HTMLInputElement>('qualityWarnings'),popup:$('qualityPopup'),title:$('qualityPopupTitle'),message:$('qualityPopupMessage'),dismiss:$<HTMLButtonElement>('qualityPopupDismiss'),status:$('qualityLiveStatus'),level:$<HTMLMeterElement>('micInputLevel'),inputName:$('micInputName'),test:$<HTMLButtonElement>('testQualityPopup'),storage:preferenceStorage});
const noiseReduction=setupNoiseReduction({input:$<HTMLInputElement>('noiseReduction'),status:$('noiseReductionStatus'),supported:microphoneConstraints,storage:preferenceStorage});
const stopConfirmation=setupStopConfirmation({enabled:$<HTMLInputElement>('confirmStopPreference'),panel:$('stopPrompt'),accept:$<HTMLButtonElement>('acceptStop'),cancel:$<HTMLButtonElement>('cancelStop'),trigger:$<HTMLButtonElement>('stop'),storage:preferenceStorage,canStop:()=>recordingSession()&&!busy,stop});
const delivery=setupTelegramDelivery({getFile:file,hasRecording:()=>!!output,isBusy:()=>busy||recordingSession(),setBusy:value=>{busy=value;controls();},notice:message,captionChanged:saveEditorChange});
async function restoreSavedRecording(d:Draft){
    recordingId=d.recordingId??crypto.randomUUID();recordingCreated=d.created??d.date;
    if(d.retainInLibrary===false)forgottenRecordings.add(recordingId);
    voice=undefined;continuationBase=undefined;clearPartLinks();
    recovering=true;recoveryEnabled=true;busy=true;controls();
    mode=d.mode;chunks=d.chunks;voiceSegments=d.segments??[];seconds=d.seconds;
    $<HTMLInputElement>('recordingName').value=d.name??'';
    $('audioMode').classList.toggle('selected',mode==='audio');$('videoMode').classList.toggle('selected',mode==='video');
    if(d.editor&&!isEditorDraft(d.editor))throw new Error('Unrecognized saved editor state');
    if(isEditorDraft(d.editor)){
      const snapshot=d.editor;
      original=snapshot.original;buffer=initial=undefined;history=[];
      $('editor').hidden=false;
      partialExport=snapshot.partialExport;
      const restored=await restoreSavedPreview(snapshot,{
        show:blob=>setOutput(blob),
        decode:async blob=>context().decodeAudioData(await blob.arrayBuffer()),
      });
      initial=restored.original;const edited=restored.edited;
      buffer=edited;history=snapshot.history.map(edit=>({kind:edit.kind,range:{...edit.range},...(edit.ranges?{ranges:edit.ranges.map(range=>({...range}))}:{})}));
      activeAction=snapshot.activeAction;delivery.setCaption(snapshot.caption);
      player.setDurationHint(edited?.duration??seconds);ranges(snapshot.selection);clock();
      $('cut').hidden=$('trim').hidden=$('mute').hidden=mode==='video';
      $('editHint').textContent=mode==='video'?'Add a beep to the selected audio. Keep the app open while saving the video.':'Choose a section and an action, then tap Apply edit.';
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
    recordingId=d.recordingId??recordingId;recordingCreated=d.created??d.date;
    recovering=false;busy=false;controls();
    // Keep the reopened recording and its stable library identity in recovery.
    checkpoint();
}
void saved().then(async draft=>{
  await archiveRecoveryDraft(recordings,draft);
  await renderRecordings();
}).catch(()=>{$('libraryStatus').textContent='Could not load the latest recovery copy. Saved recordings are still available below.';}).finally(()=>{busy=false;controls();});
if(!isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)message('Recording unavailable here. Use HTTPS in a recent browser with MediaRecorder support.');
draw();controls();
setupUsage($('usagePanel'),()=>!recordingSession()&&!busy);

async function openRecentRecording(draft:Draft){
  if(recordingSession()||busy)return;
  if(original&&!confirm('Open this saved recording? Your current completed recording stays in Recent recordings.'))return;
  // Resume from the Open gesture, before storage/decoding loses activation.
  try{void context().resume().catch(()=>{});}catch{}
  busy=true;controls();
  try{await persist;await restoreSavedRecording(draft);$('editor').scrollIntoView({behavior:'smooth',block:'start'});}
  catch(e){message(error(e));}finally{recovering=false;busy=false;controls();}
}
let libraryRevision=0;
async function renderRecordings(){
  const revision=++libraryRevision;
  try{
    const rows=await recordings.list();if(revision!==libraryRevision)return;
    const list=$('recordingsList');clearLibraryPlayers();list.replaceChildren();
    $('libraryStatus').textContent=rows.length?`${rows.length} of ${RECORDING_LIMIT} recordings saved`:'No completed recordings saved yet.';
    for(const row of rows){
      const card=document.createElement('article'),title=document.createElement('button'),detail=document.createElement('p'),actions=document.createElement('div');
      title.textContent=row.draft.name||'Untitled recording';title.className='recordingTitleButton';title.setAttribute('aria-label',`Open ${title.textContent} to edit`);title.disabled=busy||recordingSession();title.onclick=()=>void openRecentRecording(row.draft);
      detail.className='subtle';detail.textContent=`${new Date(row.created).toLocaleString()} · ${row.draft.mode==='audio'?'Voice':'Video'} · ${formatTime(row.draft.seconds)}${row.draft.editor?'':' · Unfinished — open to recover'}`;
      actions.className='editActions';
      for(const [label,action] of [
        ['Open to edit',async()=>openRecentRecording(row.draft)],
        ['Save',async()=>{const blob=row.draft.editor?.output;if(!blob)return;const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=namedRecordingFile(blob,row.draft.name||'recording').name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}],
        ['Delete',async()=>{if(!confirm('Delete this recording from Recent recordings? An open preview and recovery draft stay available.'))return;try{await persist;await recordings.remove(row.id);forgottenRecordings.add(row.id);if(row.id===recordingId)checkpoint();await renderRecordings();}catch(e){message(error(e));}}],
      ] as const){const button=document.createElement('button');button.textContent=label;button.disabled=busy||recordingSession();button.onclick=()=>void action();actions.append(button);}
      card.append(title,detail);
      const blob=row.draft.editor?.output;
      if(blob){
        const media=document.createElement(row.draft.mode==='video'?'video':'audio');
        media.controls=true;media.preload='none';media.className='savedRecordingPlayer';
        media.setAttribute('aria-label',`Play saved recording: ${row.draft.name||'Untitled recording'}`);
        if(media instanceof HTMLVideoElement){media.playsInline=true;media.disablePictureInPicture=true;}
        const url=URL.createObjectURL(blob);media.src=url;media.inert=busy||recordingSession();
        media.onplay=()=>{
          if(busy||recordingSession()){media.pause();return;}
          player.media.pause();
          for(const entry of libraryPlayers)if(entry.media!==media)entry.media.pause();
        };
        media.onerror=()=>{$('libraryStatus').textContent='This recording could not play here. Try Download or Open to preview it.';};
        libraryPlayers.push({media,url});card.append(media);
      }
      card.append(actions);list.append(card);
    }
  }catch{$('libraryStatus').textContent='Recent recordings unavailable: device storage is blocked or full.';}
}
void renderRecordings();
