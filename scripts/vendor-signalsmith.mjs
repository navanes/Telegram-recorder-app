import {readFileSync,writeFileSync} from 'node:fs';
// The pinned package bundles the WASM core and a Web Audio wrapper. Keep the
// unchanged core only: offline workers do not need AudioWorklet/AudioContext.
const source=readFileSync(new URL('../node_modules/signalsmith-stretch/SignalsmithStretch.mjs',import.meta.url),'utf8');
const boundary=source.indexOf('function registerWorkletProcessor(');
if(boundary<0)throw Error('Pinned Signalsmith package layout changed. Review the adapter.');
writeFileSync(new URL('../src/vendor/signalsmith-core.mjs',import.meta.url),'/*! Signalsmith Stretch 1.3.2 — MIT, Geraint Luff / Signalsmith Audio Ltd. See /licenses/signalsmith-stretch.txt */\n'+source.slice(0,boundary)+'\nexport default SignalsmithStretch;\n');
