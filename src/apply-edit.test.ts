import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setupApplyEdit} from './apply-edit';
import type {Edit} from './audio';
class Button {disabled=false;textContent='';onclick:(()=>unknown)|null=null;}
function fixture(apply?:(kind:Edit)=>Promise<boolean|undefined>){
  const button=new Button(),status={textContent:''},calls:Edit[]=[];let selected:Edit|undefined,allowed=true;
  const actions=([{kind:'beep',label:'Beep'},{kind:'mute',label:'Mute'},{kind:'trim',label:'Trim'},{kind:'delete',label:'Remove'}] as const).map(action=>({...action,button:new Button()}));
  const control=setupApplyEdit({actions:actions.map(action=>({...action,button:action.button as unknown as HTMLButtonElement})),button:button as unknown as HTMLButtonElement,status:status as HTMLElement,selected:()=>selected,select:kind=>{selected=kind;},allowed:()=>allowed,describeRange:()=> '00:05.00 → 00:06.00',apply:async kind=>{calls.push(kind);return apply?apply(kind):true;}});
  return {button,status,calls,actions,control,setAllowed:(value:boolean)=>{allowed=value;control.refresh();}};
}
test('choosing each range action is non-destructive; only Apply commits and confirms it',async()=>{
  const f=fixture();assert.equal(f.button.disabled,true);
  for(const action of f.actions){
    const previous=f.calls.length;action.button.onclick!();assert.equal(f.calls.length,previous);assert.equal(f.button.disabled,false);assert.match(f.status.textContent,/Tap Apply/);
    await f.button.onclick!();assert.equal(f.calls.length,previous+1);assert.equal(f.calls.at(-1),action.kind);assert.match(f.status.textContent,/✓ Applied:/);assert.match(f.status.textContent,/00:05.00 → 00:06.00/);assert.equal(f.button.disabled,true);
  }
});
test('a new section rearms Apply; repeated or in-flight clicks do not duplicate an edit',async()=>{
  let finish!:(success:boolean)=>void;const f=fixture(()=>new Promise(resolve=>{finish=resolve;}));f.actions[0].button.onclick!();
  const first=f.button.onclick!();await f.button.onclick!();assert.equal(f.calls.length,1);finish(true);await first;
  await f.button.onclick!();assert.equal(f.calls.length,1);f.control.changed();assert.equal(f.button.disabled,false);
  const second=f.button.onclick!();assert.equal(f.calls.length,2);finish(true);await second;
});
test('cancelled or failed edits never display a success confirmation and remain retryable',async()=>{
  const cancelled=fixture(async()=>undefined);cancelled.actions[0].button.onclick!();await cancelled.button.onclick!();assert.match(cancelled.status.textContent,/No new edit was applied/);assert.equal(cancelled.button.disabled,false);
  const failed=fixture(async()=>{throw new Error('encode failed');});failed.actions[0].button.onclick!();await failed.button.onclick!();assert.match(failed.status.textContent,/could not be applied/);assert.ok(!failed.status.textContent.includes('✓'));assert.equal(failed.button.disabled,false);
});
test('invalid selection, recording or processing cannot trigger Apply',async()=>{
  const f=fixture();f.actions[0].button.onclick!();f.setAllowed(false);assert.equal(f.button.disabled,true);await f.button.onclick!();assert.equal(f.calls.length,0);
});
