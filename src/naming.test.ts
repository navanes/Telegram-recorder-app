import {test} from 'node:test';
import assert from 'node:assert/strict';
import {namedRecordingFile,recordingTitle} from './naming';
import {safeFilename} from '../server/delivery';

test('user title reaches local export and server attachment without duplicating the extension',()=>{
  const local=namedRecordingFile(new Blob(['audio'],{type:'audio/wav'}),'My interview.wav');
  assert.equal(local.name,'My interview.wav');assert.equal(safeFilename(local),'My interview.wav');
});
test('path separators, control characters and fake extensions cannot change the actual attachment type',()=>{
  const local=namedRecordingFile(new Blob(['audio'],{type:'audio/wav'}),'../../My: interview\u0000.mp3');
  assert.equal(local.name,'My interview .mp3.wav');assert.ok(!safeFilename(local).includes('/'));assert.ok(safeFilename(local).endsWith('.wav'));
});
test('empty titles use a usable fallback while Unicode names survive',()=>{
  assert.equal(namedRecordingFile(new Blob([],{type:'video/mp4'}),' ... ','recording').name,'recording.mp4');
  assert.equal(recordingTitle('  Հայերեն   note  '),'Հայերեն note');assert.ok(recordingTitle('a'.repeat(200)).length<=100);
});
