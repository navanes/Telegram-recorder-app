# Note Studio — Telegram recorder

A mobile-first TypeScript Mini App for voice recording, manual censorship, and square video clips. Recording and editing stay on-device. Users can explicitly upload the current edited file to their own bot chat or publish it to a channel they administer. Vite + native browser APIs; the only backend is a small request-driven Cloudflare Worker, with no cloud media storage, advertising analytics, separate account system, or continuously running service. Minimal private usage counts are stored in a SQLite-backed Cloudflare Durable Object.

## Run locally

Use Node **22.12+** (Node 24 recommended for the pinned Wrangler tooling).

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

Recorder development: http://127.0.0.1:5180/ with strict port checking. Static preview: port 4180. Never stop another app to free a port. Windgate Inventory uses 5173 and Manufacturing Inventory uses 5174; their services and Freight Quote Agent must remain running.

Localhost is a secure context on the same computer. A phone opening plain HTTP on your LAN generally cannot record; use the deployed HTTPS URL for phone tests. Local `vite` development and static preview provide recording/editing/export only, not the Worker APIs.

To run the Worker locally: copy `.dev.vars.example` to `.dev.vars`, add your own bot token to that ignored file, run `npm run build`, then `npm run dev:worker` (port 8788). Do not commit `.dev.vars` or use a `VITE_` secret. Real Telegram authentication requires opening the app through the bot; unsigned local requests should fail. `npm test` uses mocked Telegram responses, never a real token or real messages.

## Cloudflare Workers deployment from Git

- Repository: `navanes/Telegram-recorder-app`; production branch: `main`; root directory: `/`.
- Build command: `npm run build`.
- Deploy command: `npx wrangler deploy` (the existing `npx wrangler deploy --assets ./dist --name telegram-recorder-app` also works).
- `wrangler.json` configures the Worker entry point, compatibility date, static assets, API routing, and rate limiter. No other application's Worker, domain, tunnel, or local process is changed.
- Runtime Node is not needed on Cloudflare; Node 22.12+ is required for its build tools. The existing Cloudflare Node 24 build is suitable.
- Deployment address: https://telegram-recorder-app.narek-avanesian.workers.dev
- Production workers.dev access is enabled in repository configuration so future deployments do not disable the launch URL.

### Add the bot secret

1. In Cloudflare open **Workers & Pages → telegram-recorder-app → Settings → Variables and Secrets**.
2. Add a variable of type **Secret**, with the exact name `TELEGRAM_BOT_TOKEN`.
3. Enter the token from @BotFather privately in Cloudflare and save/deploy the setting. This is a **runtime Worker secret**, not just a build variable.
4. Deploy the latest `main` commit and reopen the app from @TeleVoiceRecorderBot. Never paste the token into a chat, frontend file, Git commit, or `VITE_` variable.

Missing secret returns a useful error without affecting local recording, editing, downloads, or device sharing. No webhook is required for file delivery: the app initiates outbound Bot API requests. The optional usage webhook counts private `/start` commands without sending a welcome reply or downloading media; other incoming message content is ignored and not stored.

## Connect the Mini App

The menu button is configured through @BotFather `/setmenubutton`: select @TeleVoiceRecorderBot, set the production HTTPS URL, then use **Open Recorder** as its title. Open the bot's private chat, tap Start if needed, and launch the recorder from that button.

The official Telegram JavaScript SDK provides signed launch data and optional write-access permission. Only the Worker verifies the data against the bot secret. Frontend identities, requested private-chat IDs, and `initDataUnsafe` are never trusted for recipient authorization.

## Record and edit

- **Audio quality warnings** are on by default and can be disabled in Recording settings; the preference stays on this device. A large, centered, non-modal popup warns about sustained very quiet input (about 8 seconds), a sustained relative level drop (about 2–3 seconds of evidence, including brief fluctuations), near-full-scale samples that may distort, or a low/reduced input sample rate reported by the microphone. A short warm-up filters startup transients. Warnings rearm after one second of recovered input, so repeated detected drops in the same recording can each alert after fresh evidence. Ongoing low/quiet/loud input gives a reminder at most every 20 seconds; stable low sample-rate information is not repeatedly nagged. A brief 1.5-second display gap prevents rapid message flicker rather than suppressing a whole later episode. A device-format notice does not suppress a later signal-level warning. Clipped audio is excluded from the reference loudness level. Intentional silence can look like low input, so quiet/drop messages say “if you’re speaking.”
- **Live microphone check** shows an input-level meter, the input name reported by Telegram (which may be generic), and an explicit unsupported-diagnostics message. **Test warning popup** checks notification display without starting/stopping recording or fabricating a detected problem. Float waveform reads fall back to byte reads, and a failing settings query does not disable level detection. The meter measures signal level, not Bluetooth link quality; a connected headset may not be the actual capture input. Device labels/diagnostic samples are not saved or uploaded.
- Warnings run locally from the existing audio analyser and microphone settings. They do not pause/stop the recorder, change microphone configuration, move focus, play a notification tone, or upload audio/device diagnostics. The popup dismisses after 12 seconds or with Got it; capture continues. Pausing/stopping clears it. Existing real permission-loss/call/data-stall handling remains separate.
- These are signal heuristics, not speech recognition or a definitive recording-quality score. The browser does not expose reliable Bluetooth radio quality, mic-to-mouth distance, or every dropout; automatic gain/noise processing can mask changes. Low sample rates may be a normal headset speech mode. Wind, background conversations, network-like artifacts, and all device failures are not guaranteed to be detected. Actual Bluetooth/headset/phone-mic behavior and warning thresholds need testing on real iPhone and Android Telegram clients. Moving out of Bluetooth range can cause garbled audio without a level or reported-format change; no warning is guaranteed in that case. The UI must not call the connection healthy based on loudness alone. ([Waveform sampling](https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode/getFloatTimeDomainData), [microphone settings](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/getSettings))

- Telegram opens expanded and disables page swipe-to-minimize on supported clients (7.7+). Telegram's own header drag and platform close controls remain under Telegram's control; normal page scrolling is preserved.
- Startup shows no recovery confirmation or automatic editor restoration. The latest recovery draft is silently retained in Recent recordings with a stable identity; unfinished drafts are labeled and can be opened manually. Up to 20 entries are kept locally.

- Tap a saved recording's name or **Open to edit** to reopen its saved edited version and edit history. In voice mode **Continue recording** adds new microphone audio after the current edited audio, retaining the same library entry, name, and caption. Existing edits are committed as the new baseline; Undo history restarts after continuation. Microphone denial leaves the prior recording intact. During continuation, recovery stores the edited baseline followed by separately encoded new parts; Stop decodes and joins them without adding the time between sessions. Continuation is voice-only.
- **Trim to selection** keeps the selected start/end section and removes everything outside it. It supports Undo, repeated edits, and saved recovery in voice mode. **Remove section** still removes only the selected section.

The main flow is Start recording → Stop recording → Play → Save or share. Recording settings are collapsed by default; range editing, edit history, Undo and noise cleanup stay visible after recording. Recent recordings provide inline playback. Owner statistics are rendered only after server verification.

- **Recent recordings** at the bottom retains up to 20 completed voice/video recordings in device-local IndexedDB, including edited exports and Undo metadata. Each entry has inline Play/Pause and seeking for its saved edited audio or video; only one recent recording plays at a time, and playback pauses during capture/processing. Open restores editing, Download exports the saved edited copy, and Delete removes that library entry. New edits update the same entry; a 21st recording atomically evicts the oldest by original creation time. Current recovery is separate. Storage failures are shown; clearing site data or device storage eviction can remove recordings. These files do not sync between devices.

- **Clean background noise (voice recordings):** after Stop, select at least 0.15 seconds containing background noise only, then tap **Clean background noise**. A local Web Worker estimates a spectral noise profile and reduces that noise across the complete current recording; the selected section is not deleted. This does not depend on microphone noise-suppression support in Telegram/iOS. It targets steady fans/hiss, can affect voice quality, and is not speech separation. Select a longer noise-only section if needed and listen before sending.
- **Listen to original / Listen to edited version** switches preview only. Download, Share and Telegram delivery always use the edited file. Cleanup participates in Undo/Discard and saved draft recovery. The original preview is before all edits, so it can contain material removed or censored later. Cleanup currently supports voice recordings, not video, and processing must be tested on physical Telegram clients. No recording is uploaded for cleanup.

- **Reduce background noise** is optional and off by default. Its device-local preference is remembered. For new voice/video microphone capture, browsers receive `noiseSuppression: { ideal: true }` when On and `{ ideal: false }` when Off. No additional gain-control/echo-cancellation settings, media library, cloud service, or post-processing upload is introduced.
- Runtime checks use `getSupportedConstraints()` and the microphone's `getSettings()` report. Clients that do not advertise support keep the switch selectable and send the optional preference, with a warning that Telegram or the phone may ignore it. Ignored requests and unreported settings get an honest status message; an Off preference cannot guarantee that the OS/hardware disables its own processing. ([Browser constraint support](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getSupportedConstraints), [actual microphone settings](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/getSettings))
- Choose the option before recording. It is locked during active capture; in voice mode it can be changed while paused and is applied on the next fresh microphone capture, including Resume after a call. In video mode it is locked for the whole active/paused session. Already recorded parts and edits are unchanged. This is capture-time noise reduction, not retrospective denoising, and it cannot guarantee removal of traffic, wind, music, or other voices. Preview and compare on real devices.

- **Confirm before stopping** is on by default. Turn it off for one-click Stop. This preference is remembered in local browser storage when available. The inline confirmation offers Keep recording / Stop and preview without blocking timers; a running recording continues, and a paused one stays paused. Automatic limit/error/page-exit stops bypass confirmation, so a video still ends at 60 seconds even with the prompt open.
- The playback timeline uses finite browser metadata when available, otherwise the captured/decoded duration or seekable extent. This avoids freezing the bar at zero for videos whose duration is reported as Infinity/NaN. Playback position refreshes on animation frames as well as media events. Dragging the seek handle is not overwritten by background playback updates. Browser-specific seeking still needs device testing; the app does not jump to a huge timestamp to force duration detection.

- **Recording name** is available before and after recording. It is retained with local recovery data and used for downloads, OS sharing, Telegram document filenames, and message captions. Unsafe filename characters are sanitized, and blank names get an automatic fallback.
- **Voice interruption recovery:** each pause finalizes an independent encoded audio part and releases the old microphone. Resume reacquires microphone permission/access as needed, creates a fresh audio context/analysis graph and MediaRecorder, and appends a new part. A denied, ended, or still-muted microphone leaves the session paused with earlier parts retained. Stops caused by input loss remain resumable.
- Voice Stop decodes each part independently at the context sample rate and joins the PCM samples in order, without adding the call's elapsed time. Independent MP4/WebM containers are not byte-concatenated. Browser encoder padding may affect joins; listen before sending. If any part cannot decode, all parts get separate preview/download controls and the main export is explicitly labeled part 1 only, rather than silently omitting a failed part.
- If a voice recorder produces no nonempty chunks for 12 seconds, it pauses with a visible notice and offers a fresh microphone on Resume. This is a liveness safeguard, not speech/silence detection. Browser chunk timing is approximate. A missing stop event has an 8-second finalization timeout; available bytes are retained but that part may be incomplete. Incoming calls, OS restrictions, and forced web-view termination can still prevent further recording.
- The new segmented resume path is for **voice mode**. Video still uses a single recording stream and may require stopping/exporting and making a new video after camera/microphone input ends.

- Voice: permission only after Record; Record, Pause/Resume, Stop, Play/pause, confirmed Delete. Voice playback uses an audio element. Custom Play/Pause, seek, and Expand/Compact controls stay inside the editor; no native video fullscreen or picture-in-picture action is exposed. Expansion keeps the recording, selection, and editor mounted.
- Voice preview has a speed button cycling through **1× → 1.5× → 2× → 1×**. It retains the chosen speed when previewing edits and requests pitch preservation where supported. Speed affects listening only; exports and Telegram attachments remain at their original speed. Open a saved voice in the editor to use this control. Real Telegram iPhone/Android playback still needs device testing.
- Timer, live audio activity, decoded waveform, labeled start/end fields in seconds and range sliders. Selection summary uses minutes and seconds; 05:15 is 315 seconds.
- Trim/remove, mute, and beep controls stay visible in the editor rather than being hidden in a dropdown. Select boundaries, choose Trim/Remove/Mute/Beep, then tap **Apply edit**. Choosing the action only highlights it and does not change the recording. Empty/invalid selections cannot edit. Start/end can also be marked from the playback position, and Play selection previews the range.
- The applied action stays highlighted until a new section is selected. Changing a boundary or tapping Choose next section clears the previous action; choose an action again before Apply. Changing the range or selected action never edits automatically. Only Apply edit commits those range operations. A successful application shows a checkmark, operation name and affected time range; a failed/cancelled application never announces success. Apply is disabled after success until another section or action is chosen, and while an edit is processing. Beep/mute retain the boundaries; delete collapses the selection at the splice. All edits accumulate: use Choose next section, select new boundaries, choose an action, then tap Apply edit again. The always-open edit history tracks each operation with a small Undo button. Undo an individual operation while preserving later edits on their original audio; Undo last edit removes the most recent operation. If undoing an earlier cut would split a later noise-profile section, undo that noise cleanup first. Discard edits restores the original. Deletion shifts the timestamps of later sections. Playback seeks directly on the waveform, with a moving playhead. Muted spans are white, beep spans red, and trim/remove boundaries yellow; removed audio no longer occupies timeline space.
- Delete/mute/880 Hz beep use sample-index boundaries: start inclusive, end exclusive, rounded to nearest sample. Audio outside the selected range is copied unchanged. Selection playback uses the media clock and is approximate.
- Decodable audio exports as PCM 16-bit WAV. Otherwise the original encoded recording remains available without editing. No heavyweight media/FFmpeg library.
- Video: square 480×480 camera crop, rounded-square preview, 60-second active recording limit, pause/resume/stop/preview. Beep editing requires browser audio decoding and canvas recording support. Exported pixels are square; rounded corners are a preview mask.
- Runtime checks for secure context, capture, codecs, decoding, canvas recording, and file sharing. Backgrounding/input muting pauses; ended tracks and recorder errors retain captured chunks where possible. Resume requires usable input tracks.

## Send to your bot chat

After editing, tap **Send to my bot chat**. Only the current export is uploaded; recordings are never uploaded on recording, editing, verification, or page load. The server derives the private destination from Telegram's verified signed user ID and ignores arbitrary client-supplied recipient IDs.

Add an optional **Caption** before sending. The same caption is included for bot-chat and channel delivery, as plain text (no HTML/Markdown parsing), up to 1,024 characters. Blank captions are omitted. Captions are included in the local edited draft and restored when reopening it.

Start/unblock the bot first, or use **Allow bot messages** on supported clients. Files currently arrive as **regular documents** via `sendDocument`, including edited WAV and video. Native Telegram voice/video-note bubbles are not advertised or verified. The local recording stays available after delivery or errors.

There is a **20 MiB** application upload limit to keep bounded-memory processing practical in the Worker. Larger recordings can be downloaded and attached manually. No automatic send retries: a timeout can occur after Telegram accepted a file. Check your destination before retrying; the app warns that a retry may duplicate delivery. There is no durable idempotency store.

## Publish to a channel — administrators only

1. The channel owner adds **@TeleVoiceRecorderBot** to the channel as an administrator with **Post Messages** permission. No broader permission is required by this implementation.
2. The publishing person must independently be the channel owner or an administrator with Post Messages permission.
3. Open the recorder in the bot's private chat; record/edit, then expand **Publish to a channel · admins only**.
4. Enter the channel's public `@username`, or its numeric `-100…` channel ID for a private channel, and tap **Verify channel**. The code does not discover/list your channels or derive private IDs; a channel ID must already be known.
5. The verified title/username appears. Tap **Publish to channel…** and confirm the actual destination. The server checks both the user and bot permissions again for every publication.

Changing the channel invalidates verification. Ordinary subscribers, administrators without posting permission, and non-channel chats are rejected. The channel itself gets the bot's regular file post, not a menu-button Mini App embedded in the channel composer. No channel open-recorder link or subscriber submission inbox is implemented.

## Private usage statistics

Tracking is enabled in this release by `USAGE_TRACKING_ENABLED="true"` in `wrangler.json`. The client sends a signed opening event at launch and when returning on a different UTC date. Direct browser visitors without Telegram launch data are not counted. It never sends audio/video, a caption, or an edit history in that event. Failed counting does not prevent recording. This is first-party usage measurement; a privacy notice is displayed in the app.

Counts include unique people observed through either entry, unique recorder users, unique bot starters, bot starters with no observed recorder opening, recorder users today, and distinct recorder users in the last 7/30 UTC days. Reopening, repeated Start commands, and duplicate webhook delivery do not inflate unique counts. Counts begin when tracking and the corresponding entry point are enabled. They cannot reconstruct historical bot users or prove that a user completed a recording.

### Configure owner access

1. In this recorder Worker's Cloudflare runtime Variables and Secrets, set `STATS_ADMIN_USER_ID` to the owner's numeric Telegram ID. The bot token remains the existing `TELEGRAM_BOT_TOKEN` Secret.
2. Reopen the app inside Telegram. Owner access is checked automatically using verified signed launch data. The entire statistics section stays absent for non-owners, unsigned visitors, unconfigured ownership, and verification failures. No Telegram ID button or setup instructions are shown in the app.
3. The verified owner can expand **Usage statistics · owner only** and click **Refresh statistics**. Daily windows use UTC. Recorder counting does not require the Start webhook.
4. Deploy using `npm run deploy` or `wrangler deploy --keep-vars` to preserve dashboard-configured runtime variables such as the owner ID.

There is no first-user-becomes-owner behavior, and no frontend-provided ID grants admin access. Set the owner ID in trusted Cloudflare settings. Owner controls are unavailable while recording or processing an edit.

### Count bot starts, including people who never open the app

1. Add `TELEGRAM_WEBHOOK_SECRET` as a Cloudflare runtime Secret. Use 32–256 random characters consisting of letters, numbers, underscores or hyphens; keep it private.
2. In the owner panel, select **Enable bot Start counting…** and confirm. The server checks `getWebhookInfo` first and refuses to replace a different existing webhook. No pending updates are explicitly dropped. A few already-pending updates may be delivered after setup; complete historical usage is unavailable.
3. The endpoint is `/api/telegram-webhook` on the recorder's current HTTPS origin, authenticated by Telegram's `X-Telegram-Bot-Api-Secret-Token` header. The bot token is never part of this URL or exposed to the client.
4. Private, non-bot `/start` commands set the starter flag. Other message text, channel messages, media metadata and names are ignored and not persisted. No welcome messages are sent. Telegram webhook mode replaces long polling; this setup must be coordinated with any other code operating this same bot.

### What is stored

The new `USAGE_STATS` Durable Object stores a stable keyed hash of each observed Telegram user ID, two entry flags, and UTC daily entry flags. Its random hashing salt is private to that object's database. Raw Telegram IDs are used transiently for verified requests/webhook processing, but are not persisted in the usage tables. Hashes are pseudonymous, not a claim of full anonymity. No names, usernames, IP addresses, chat message bodies, recording contents, captions, or edit histories are stored there.

Lifetime pseudonymous flags remain to deduplicate lifetime totals; daily rows are pruned to the last 30 UTC dates on subsequent activity. Set `USAGE_TRACKING_ENABLED` to `"false"` to stop new counts. Existing statistics remain; removing the usage Durable Object's data would reset totals and should be an intentional owner operation. Cloudflare platform metadata/backups and quotas follow your account's settings. No existing application's namespace, service, or bot is modified.

The repository includes the SQLite migration/binding and uses an approximate per-user request limiter for opening events. The app remains usable if usage storage is temporarily unavailable. Counts are operational usage estimates, not billing or audit records. Real production webhook delivery and owner configuration still need an end-to-end test after setup.

## Privacy, authentication, and limits

- Media is processed locally until explicit Send/Publish. That action uploads it through Cloudflare to Telegram, where normal Telegram message retention and destination access apply. A channel publication can be accessed by its subscribers.
- The Worker buffers only bounded request data for delivery. It does not persist media, user profiles, tokens, launch data, or destination lists. The separate usage object persists only the pseudonymous usage fields described above. No application logging of recordings, authentication data, or raw token-bearing Telegram errors. Cloudflare infrastructure request metadata may be processed according to your account's platform settings.
- Requests must be same-origin and include valid Telegram HMAC launch data. Duplicate fields, forged identities, expired launches (>1 hour), and future-dated launches are rejected. Long sessions should export before reopening so edits are not lost.
- A per-user Cloudflare rate limiter covers verification and delivery (10 requests/minute per Cloudflare location, approximate). It is not a durable global quota. Telegram's own errors and rate limits are surfaced.
- No frontend secret, cloud recording storage, external URL uploads, admin impersonation, automatic publishing, or subscriber message collection.

## Recovery and export limitations

IndexedDB periodically saves original encoded voice parts/current chunks while recording. After stopping, it also saves an atomic edited draft containing the original editor source, the latest completed edited export, the edit-operation history (including Undo), selection, active edit action, name, and caption. Recovery is best effort, not a durable backup. Data belongs to this origin and browser/web view. Private mode, OS eviction, quota, calls, app termination, or delayed chunk events can prevent saving; forced closure can lose the tail or container finalization and leave an unplayable partial file. Recording through calls or screen lock is not promised.

Edits, Undo, Discard, selection, name, and caption changes trigger local auto-save. The editor shows Saving / Saved on this device / Not saved; Saved is shown only after the IndexedDB transaction commits. Reopening offers recovery of the edited file and edit history, without re-encoding video just to preview it. The original source remains available for subsequent Undo. Completed edits are saved; an edit interrupted before it finishes restores the previous completed version. Force-closing before a pending write commits can still lose the latest change, and browser/OS storage eviction can remove the entire draft. Keep downloaded backups of important recordings.

Saving the original source and edited export uses additional local storage. A quota/permission failure is shown explicitly and leaves the open recording in memory for download. Recovery requires the same origin and browser/web view. Old recording-only drafts remain recoverable, but edits already lost in older app versions cannot be reconstructed. The app does not overwrite a saved edited draft with the original merely by opening recovery.

Delete clears the recording and edited draft together. Clear saved recovery data leaves the in-memory preview available; subsequent edits start saving again. Local storage is not application-encrypted. Browser and Telegram web-view storage are separate: open an external browser before recording if your web view cannot capture or export.

Audio decoding holds uncompressed samples in memory; no arbitrary long-session guarantee. WAV is larger than compressed voice formats. Undo stores edit operations rather than a full audio buffer per step, and replays the remaining operations from the original; many edits on a long recording can take time to undo. Video re-encoding takes approximately the clip duration, requires the page to stay visible, and may change compression/frame cadence or introduce audio/video latency. Unsupported video audio decoding disables editing but keeps the original export. The browser may briefly delay the 60-second stop; verify duration on devices.

Download and OS file sharing remain available without the backend. If the web view blocks both, use a supported external browser. Audio capture probes WebM/Opus, MP4 audio, Ogg/Opus; video probes H.264/AAC MP4, VP8/Opus WebM, then generic MP4/WebM. Support probes do not guarantee successful recording. Filenames follow actual MIME types. A square image and one-minute limit alone do not make a native Telegram video note.

## Cloudflare Pages alternative

For recording/editing/download only, this repository can still be built on Pages with `npm run build`, output `dist`, or uploaded as prebuilt static assets. The new `server/worker.ts` APIs are specifically configured for Workers; a Pages-only deployment does not provide bot sending or channel publication.

## Validation and release checks

SQLite usage tests cover deduplication, UTC windows, pseudonymous-only schemas, concurrent events, signed user identity, private stats, webhook secrets, non-Start filtering, and preserving other webhooks. Apply-flow tests verify action selection without mutation, one explicit commit/confirmation per Apply, repeat/new-section behavior, duplicate/in-flight click protection, invalid selection, and cancellation/failure feedback. Tests also cover noise-reduction On/Off constraints, unsupported devices, saved preferences, capture locking, and actual/ignored/unreported microphone settings. Tests also exercise IndexedDB close/reopen with two mutes and a beep, edited output bytes, Undo/Discard updates, captions/selection/name, atomic replacement, clearing/new recordings, legacy drafts, edited-video snapshots, and unavailable storage. Tests cover persisted stop confirmation and cancellation, prompt dismissal on automatic stop, video progress with Infinity/NaN metadata and sparse media events, inline expansion/player source preservation, multiple mixed edits and repeated undo, plain-text captions/length limits, named export/attachment sanitization, fresh microphone capture after simulated calls, denied/muted/ended inputs, stall/stop-timeout handling, final chunk ordering, duplicate Resume prevention, PCM part joining, exact audio edit boundaries, selection retention, Telegram HMAC and expiration, forged recipients, channel/user/bot permissions, limits, token-error redaction, missing configuration, API routing, and mocked self/channel delivery. Tests do not send actual Telegram messages. Production frontend build and Worker deployment dry-run should be checked before publishing.

The user has opened the previous version in Telegram; that does not verify this new delivery code on physical devices. Before release, test actual iPhone and Android Telegram clients: recording/editing, permissions/calls/lock/background, partial recovery/storage failure, download/share, upload to own chat, write permission denied/blocked bot, file limits, failed/uncertain delivery, channel owner vs posting admin vs member, revoked posting permissions, channel title confirmation, and absence of duplicates. Verify video codecs/sync and exact exported duration on each target client. Test the updated inline playback controls, expansion, and multiple-edit/Undo flow on physical Telegram clients. Native voice/video-note delivery remains unverified and unimplemented.

Official references:
- [Mini Apps signed data validation and write permission](https://core.telegram.org/bots/webapps)
- [Bot API sendDocument](https://core.telegram.org/bots/api#senddocument)
- [Bot API channel member permissions](https://core.telegram.org/bots/api#getchatmember)
- [Native voice message formats](https://core.telegram.org/bots/api#sendvoice)
- [Cloudflare static assets and API routing](https://developers.cloudflare.com/workers/static-assets/)
- [Cloudflare rate limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
- [Browser recording chunk timing and suspension limits](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/dataavailable_event)

Usage references: [Telegram webhooks](https://core.telegram.org/bots/api#setwebhook), [SQLite Durable Object migrations](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/).

Noise cleanup now displays APPLIED / NOT APPLIED and ORIGINAL / EDITED preview states. Original comparison is disabled until edits exist. Applied cleanup cannot stack repeatedly; undo its history entry before retrying. Every cleanup asks for confirmation of a noise-only profile; selections longer than two seconds get a suggested quiet sample instead. The result reports measured attenuation in that sample, with a warning below 1 dB. This is sample energy reduction, not a speech-quality score, and does not guarantee audible improvement.

Voice effects (voice mode only) now offer exactly three presets:

| Preset | Pitch | Vocal formants | Character processing |
| --- | --- | --- | --- |
| Trickster | +2.4 semitones | +1.1 semitones | Moderate cartoon lift without a helium preset |
| Wacky | +2 semitones, smoothly modulated ±0.67 | +1.6 semitones | Slow playful inflection with subtle 4.8 Hz vibrato |
| Villain (Deep Voice) | −5 semitones | −2.5 semitones | Subtle 2 dB bass enhancement |

Pitch and formants are processed independently by [Signalsmith Stretch 1.3.2](https://github.com/Signalsmith-Audio/signalsmith-stretch), an MIT-licensed JS/WASM engine. The pinned dependency is about 232 KB unpacked; the built effect worker is about 95 KB before compression. Its WASM core is embedded in the local worker bundle: no CDN requests, external processing, audio uploads, backend or new secret is needed. A small adapter uses the engine's exported C ABI for offline processing, compensates input/output latency, pads the tail and retains the exact sample count/rate/channel count. A linked peak gain avoids hard clipping; these presets add no echo, reverb, distortion or ring modulation. WebAssembly and Worker support are required; failure leaves the current saved output intact.

Choose a preset → Preview effect → Play → Apply effect. Preview changes playback only; Save and Send keep the previously applied recording until Apply. Each Apply replaces previous effects, rendering from the preserved original source rather than from an already processed voice. Trims, removals, mutes, beeps and cleanup are replayed afterward. This keeps censor tones unchanged and muted ranges exactly silent. Saved voice state is shown separately from a temporary preview. Revert to original voice removes effects while keeping other edits. Reset edits restores the full original. Applied presets survive recovery and can be undone from history. No exact Instagram/TikTok voice or character imitation is claimed.

Previous presets are removed from the menu. Their decoder/replay code remains only for compatibility with saved recordings and Undo. Existing exports are not silently rewritten; choose a new preset to replace their effects. Continue recording retains its existing behavior of committing current edits as a new baseline: effects already committed that way cannot be separated. Keep an original backup before continuation.

`src/vendor/signalsmith-core.mjs` is a reproducible extraction of the pinned package's unchanged WASM core, omitting only the AudioWorklet wrapper. Run `npm run vendor:audio` after an intentional dependency update and review the adapter/API tests. The upstream MIT notices are shipped in `public/licenses/signalsmith-stretch.txt` and `public/licenses/signalsmith-linear.txt`. The file is checked in so normal builds do not require code generation.

Validation exercises the actual WASM engine for pitch direction, independent formant movement, dynamic modulation, silence, overloaded input, stereo, latency at the beginning/middle/end, 16/44.1/48 kHz sample rates, exact duration, repeat switching without accumulation, censorship preservation, replay and original-source immutability. A headless Chrome smoke test of the production build also exercised saved playback, the three worker-backed previews, Apply and replacement, mute-history retention, saved-state recovery, Undo with the WASM renderer, and reverting. These are objective checks, not a claim of professional listening certification. Naturalness varies with input voice, noise and overlapping speakers; real iPhone/Android Telegram listening, long-recording memory use and performance remain to be tested.
