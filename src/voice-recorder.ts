export type VoiceState = 'idle' | 'starting' | 'recording' | 'pausing' | 'paused' | 'stopping' | 'stopped';
export interface VoiceSnapshot { segments: Blob[]; chunks: Blob[] }
export interface RecorderPort {
  readonly state: RecordingState;
  readonly mimeType: string;
  addEventListener(type: string, listener: EventListener): void;
  removeEventListener(type: string, listener: EventListener): void;
  start(timeslice: number): void;
  stop(): void;
}
interface Options {
  getStream(): Promise<MediaStream>;
  createRecorder(stream: MediaStream): RecorderPort;
  prepareStream(stream: MediaStream): Promise<void>;
  releaseStream(): void;
  stateChanged(state: VoiceState): void;
  snapshotChanged(snapshot: VoiceSnapshot): void;
  notice(message: string): void;
  now?: () => number;
  stallMs?: number;
  finalizeMs?: number;
  watchIntervalMs?: number;
}

// Every pause finalizes one independent container. Resume always obtains a new
// microphone and recorder; independent containers are decoded then joined as PCM.
export class VoiceRecorder {
  state: VoiceState = 'idle';
  private segments: Blob[] = [];
  private current: Blob[] = [];
  private stream?: MediaStream;
  private finishSegment?: () => Promise<void>;
  private pending: Promise<void> = Promise.resolve();
  private watchdog?: ReturnType<typeof setInterval>;
  private lastData = 0;
  private now: () => number;
  constructor(private options: Options) { this.now = options.now ?? Date.now; }
  get sessionOpen() { return this.state !== 'idle' && this.state !== 'stopped'; }
  snapshot(): VoiceSnapshot { return { segments: [...this.segments], chunks: [...this.current] }; }
  private emit() { this.options.snapshotChanged(this.snapshot()); }
  private setState(state: VoiceState) { this.state = state; this.options.stateChanged(state); }
  private release() {
    clearInterval(this.watchdog); this.watchdog = undefined;
    for (const track of this.stream?.getTracks() ?? []) { track.onmute = null; track.onended = null; track.stop(); }
    this.stream = undefined; this.options.releaseStream();
  }
  async start(): Promise<void> {
    if (this.state !== 'idle' && this.state !== 'paused' && this.state !== 'pausing') return;
    await this.pending;
    if (this.state !== 'idle' && this.state !== 'paused') return;
    const previous = this.state;
    this.setState('starting');
    try {
      const input = await this.options.getStream(); this.stream = input;
      const tracks = input.getAudioTracks();
      if (!tracks.length || tracks.some(t => t.readyState !== 'live' || t.muted || !t.enabled)) {
        throw new Error('The microphone is still unavailable. End the call, return to Telegram, and tap Resume again. Earlier audio is retained.');
      }
      await this.options.prepareStream(input);
      // A call can start while permission/context setup is in flight.
      if (tracks.some(t => t.readyState !== 'live' || t.muted)) throw new Error('Microphone interrupted during setup. Return after the call and retry Resume.');
      const recorder = this.options.createRecorder(input);
      this.current = []; let completed = false;
      let resolveDone!: () => void;
      const done = new Promise<void>(resolve => { resolveDone = resolve; });
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const data: EventListener = event => {
        const blob = (event as BlobEvent).data;
        if (!completed && blob.size) { this.current.push(blob); this.lastData = this.now(); this.emit(); }
      };
      const finish = () => {
        if (completed) return;
        completed = true; clearTimeout(timeout);
        recorder.removeEventListener('dataavailable', data);
        recorder.removeEventListener('stop', stopped);
        recorder.removeEventListener('error', failed);
        if (this.current.length) this.segments.push(new Blob(this.current, { type: recorder.mimeType || this.current[0].type }));
        this.current = []; this.emit(); this.release(); resolveDone();
      };
      const stopped: EventListener = () => {
        finish();
        if (this.state === 'recording') {
          this.setState('paused');
          this.options.notice('Microphone recording ended unexpectedly. Earlier audio is retained. Tap Resume to reconnect the microphone.');
        }
      };
      const failed: EventListener = () => { void this.pause('Recording interrupted. Earlier audio is retained; tap Resume after the call.'); };
      recorder.addEventListener('dataavailable', data);
      recorder.addEventListener('stop', stopped);
      recorder.addEventListener('error', failed);
      this.finishSegment = () => {
        if (!completed) {
          timeout ??= setTimeout(() => {
            this.options.notice('The browser did not finish the interrupted audio part. Available bytes are retained, but the last part may be incomplete.');
            finish();
          }, this.options.finalizeMs ?? 8000);
          // Even an inactive recorder can have final dataavailable/stop queued.
          if (recorder.state !== 'inactive') { try { recorder.stop(); } catch { finish(); } }
        }
        return done;
      };
      for (const track of tracks) {
        track.onmute = () => { void this.pause('Call or microphone interruption: paused. After the call, tap Resume to reconnect your microphone.'); };
        track.onended = () => { void this.pause('Microphone disconnected: paused. Tap Resume to request a fresh microphone. Earlier audio is retained.'); };
      }
      recorder.start(1000); this.lastData = this.now(); this.setState('recording'); this.emit();
      this.watchdog = setInterval(() => {
        if (this.state === 'recording' && this.now() - this.lastData > (this.options.stallMs ?? 12000)) {
          void this.pause('No new microphone data arrived. Recording paused safely. Tap Resume to reconnect; check the waveform as you speak.');
        }
      }, this.options.watchIntervalMs ?? 1000);
    } catch (error) {
      this.release(); this.setState(previous); throw error;
    }
  }
  pause(reason?: string): Promise<void> {
    if (this.state !== 'recording') return this.pending;
    this.setState('pausing');
    if (reason) this.options.notice(reason);
    this.pending = (async () => {
      await this.finishSegment?.();
      this.setState('paused');
    })();
    return this.pending;
  }
  async stop(): Promise<Blob[]> {
    if (this.state === 'starting') throw new Error('Wait for microphone setup to finish.');
    await this.pause(); await this.pending;
    this.setState('stopping'); this.release(); this.setState('stopped');
    return [...this.segments];
  }
}
