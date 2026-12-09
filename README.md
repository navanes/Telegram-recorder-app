# Note Studio — Telegram recorder MVP

A mobile-first, local-only TypeScript Mini App for voice recordings and square video clips with a rounded-square preview. Built from an empty workspace with Vite and browser APIs; no runtime dependencies, backend, bot credentials, analytics, external fonts, or media uploads.

## Run locally

Node 20.19+ or 22.12+ recommended.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

The recorder uses http://127.0.0.1:5180/ for development and port 4180 for preview, with strict port checking. Port 5173 is reserved for Windgate Inventory and 5174 for Manufacturing Inventory. Never stop another app to free a port. Open the printed localhost URL. Microphone/camera require a secure context: localhost works on the same computer; a phone accessing a plain HTTP LAN address will generally fail. Use an HTTPS deployment for phone testing. `npm test` covers sample-exact edit boundaries and selection retention across consecutive edits. `npm run build` type-checks and creates `dist/`.

## Cloudflare Workers (Git-connected deployment)

The repository includes `wrangler.json` with the Worker name, required compatibility date, and `dist` static-assets directory. This deploys only the frontend; it does not introduce a backend or require bot credentials.

- Repository: `navanes/Telegram-recorder-app`; production branch: `main`.
- Root directory: `/` (this repository contains the app directly).
- Build command: `npm run build`.
- Deploy command: `npx wrangler deploy`.
- The existing command `npx wrangler deploy --assets ./dist --name telegram-recorder-app` also works with this configuration.
- No environment secrets are needed. Open the generated HTTPS `workers.dev` URL after a successful deployment.
- If an earlier build failed for a missing compatibility date, deploy the latest `main` commit containing `wrangler.json`; retrying an older commit will not include the fix.

## Cloudflare Pages (alternative)

1. Push this project to your repository; connect it in Cloudflare Pages (Workers & Pages → create Pages project/import repository).
2. If the repository contains other projects, set root directory to `Telegram-recorder-app`.
3. Framework preset: Vite (or None). Build command: `npm run build`. Output directory: `dist`.
4. Use a supported Node version (for example `NODE_VERSION=22` if needed). No secret variables are required.
5. Deploy and test the generated HTTPS URL. Static files only; no Functions or continuously running service.

Alternatively build locally and upload the contents of `dist` using Pages Direct Upload. No deployment has been performed by this implementation.

## Connect Telegram later

1. Create or select your own bot with the official @BotFather. Keep its token out of this project, frontend code, and version control.
2. Configure its Main Mini App / menu button using BotFather's bot settings and enter the deployed HTTPS URL. A future bot can also send a `web_app` button pointing at that URL.
3. Open the Mini App from the bot and test microphone/camera permissions, recording, export, and interruptions in actual Telegram clients.

The app does not need the Telegram JavaScript SDK to record locally or to open as a Mini App URL. It does not authenticate users or trust URL-supplied identity. Any future authenticated backend must validate Telegram `initData` server-side.

## Implemented

- Separate voice and video-note modes. Permissions only after tapping Record. Record, Pause/Resume, Stop, Play/pause, and confirmed Delete.
- Readable elapsed timer, live audio activity waveform, decoded audio waveform, labeled numeric and slider time-range selection. Selections start empty; set both boundaries before editing. Mark boundaries from the playback position with “Set start here” / “Set end here”, then use “Play selection”. The selection summary displays minutes and seconds. Beep/mute preserve boundaries, delete collapses at the splice, and undo restores the pre-edit selection. Choose boundaries first, then tap Delete/Mute/Beep to apply. The last applied action stays highlighted, including after undo and range changes; changing a range never applies an edit automatically. A new recording clears the action highlight. Selection playback uses the media player clock and is approximate; exported audio edits use sample boundaries.
- Audio delete/mute/880 Hz beep using sample-index boundaries, undo last edit, discard all edits, full-result preview and PCM 16-bit WAV download. Unselected samples are copied without alteration; intervals are start-inclusive/end-exclusive, rounded to the nearest sample.
- Square 480×480 video capture via a center-cropped camera canvas, rounded-square preview, 60-second active recording limit. No longer-video mode. Preview/export original video; beep edits where the browser can decode the audio track and record a canvas stream. Video editing re-encodes the original picture with the edited audio, in real time; it is not a lossless remux.
- Runtime secure-context, media capture, recording codec, video canvas, decoding and file-sharing checks. Permission and recording failures receive visible messages.
- Automatically pause on backgrounding or muted input; stop and retain chunks when an input track ends or the recorder reports an error. Resume is available if the original tracks remain usable; otherwise stop/export and begin another recording.
- IndexedDB periodically saves original encoded chunks and the last recording mode. Recover on reload with confirmation; clear saved recovery data or delete the entire recording.
- Device file-share sheet where `navigator.canShare({files})` succeeds; otherwise download and manual Telegram attachment instructions. No direct Telegram bot upload.

## Formats and Telegram appearance

MediaRecorder formats are selected using `isTypeSupported` and may still fail at runtime. Audio capture tries WebM/Opus, MP4 audio, then Ogg/Opus. Decodable audio exports as WAV; if decoding fails, original encoded audio is available. Video capture/export tries H.264/AAC MP4, VP8/Opus WebM, then generic MP4/WebM. MIME type and matching filename extension follow the actual recorded/exported type. There are no heavyweight codec or FFmpeg libraries: audio editing uses Web Audio and WAV serialization, video uses canvas + Web Audio + MediaRecorder.

All exports are labeled **regular audio files** or **regular square video files**. A square image and one-minute limit do not establish native video-note semantics. WAV is not advertised as a Telegram voice message. Telegram decides how an attachment is displayed; native voice/video-note bubbles have **not** been verified.

Telegram Mini App `shareMessage` takes a bot-prepared message identifier, not a local Blob. `downloadFile` takes a public HTTPS URL, so it is unsuitable for private local recordings without an upload service. Native bot delivery via `sendVoice` / `sendVideoNote` would require a specific backend feature with user-approved upload and a server-side token. It is intentionally absent. If the web view blocks both file sharing and Blob downloads, open the HTTPS app in a supported external browser **before recording**; browser and Telegram web-view storage are separate and existing media will not automatically transfer.

Official references (reviewed December 9, 2026):
- [Telegram Mini Apps APIs](https://core.telegram.org/bots/webapps)
- [Telegram Bot API: sendVoice](https://core.telegram.org/bots/api#sendvoice)
- [Telegram Bot API: sendVideoNote](https://core.telegram.org/bots/api#sendvideonote)
- [MediaRecorder chunk timing and suspension limits](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/dataavailable_event)
- [MediaRecorder format probing](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported)

## Recovery and practical limits

Recovery is best effort, not a durable backup. IndexedDB is local to this origin and browser/web view. Private mode, OS eviction, quota, calls, app termination, or delayed `dataavailable` events can prevent saving. Chunk intervals are approximate; a forced close can lose the tail or container finalization and leave an unplayable partial file. Recording is not promised to continue through a call or screen lock. Saving is serialized, and failures are surfaced; export before leaving.

Only originals are saved for recovery. Edits, undo state, and completed export files are in memory until downloaded/shared. Deleting the recording clears its recovery entry. “Clear saved recovery data” leaves the current in-memory preview available. Storage is not application-encrypted; anyone with access to browser site data may access it. No upload occurs unless the user deliberately chooses a share destination.

Audio decoding and edits hold uncompressed samples in memory. There is no arbitrary long-session guarantee; keep recordings short on mobile. Undo retains one previous edit plus the original. WAV files are larger than compressed voice messages. Browser interruptions may briefly delay the 60-second stop; verify exported duration on target clients. The rounded corners are a preview mask; exported pixels are square for Telegram to render if a native delivery feature is added later.

Video re-encoding takes approximately the clip duration, requires the page to remain visible, and can change compression/frame cadence. Beep boundaries are sample-exact in the edited audio buffer; video export can introduce encoder latency or audio/video synchronization differences. If the browser cannot decode a video container's audio, beep editing is disabled and the original remains exportable. Interrupted export keeps the original and previous edits for retry. There is no cross-browser video decoding shim.

## Verification and remaining device tests

TypeScript/production build and audio boundary unit tests run locally. Browser automation preview was unavailable in the execution environment; no live media capture or physical-device behavior has been verified.

Before release, test on real iPhone and Android Telegram clients (and Safari/Chrome fallback):

- Permission allow/deny/revoke; microphone and front camera capture; pause/resume repeatedly; stop, play, delete confirmation.
- Incoming calls, screen lock, background/foreground, tracks becoming muted/ended, recorder errors; ensure captured material remains available and no continuation promise is made.
- Reload/force-close recovery, storage denied/quota/clearing, interrupted/partial containers; inspect the last saved playable content.
- Select fractional boundaries, apply beep/mute/delete, check audio outside boundaries, undo/discard, and listen to exported results.
- Video 60-second limit, square crop/orientation, beep alignment and audio/video sync, pause gaps, codecs, playback and export after background interruptions.
- Actual file download and file-share capability, attachment in Telegram, exported filename/MIME, actual bubble appearance (currently unverified), and safe-area/one-handed usability.
