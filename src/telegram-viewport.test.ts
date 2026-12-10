import {test} from 'node:test';
import assert from 'node:assert/strict';
import {keepTelegramExpanded} from './telegram-viewport';
test('expands Telegram and disables vertical dismissal without intercepting page scroll',()=>{
 const calls:string[]=[];keepTelegramExpanded({expand:()=>{calls.push('expand');},disableVerticalSwipes:()=>{calls.push('disable');},isVersionAtLeast:v=>v==='7.7'});assert.deepEqual(calls,['expand','disable']);
});
test('older and missing clients do not prevent app startup',()=>{
 let expanded=false;keepTelegramExpanded({expand:()=>{expanded=true;},isVersionAtLeast:()=>false,disableVerticalSwipes:()=>{assert.fail('unsupported API');}});assert.equal(expanded,true);
 assert.doesNotThrow(()=>keepTelegramExpanded());assert.doesNotThrow(()=>keepTelegramExpanded({expand:()=>{throw new Error();},disableVerticalSwipes:()=>{throw new Error();}}));
});
