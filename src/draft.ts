import {isStoredVoiceEffect} from './voice-effects';
import type {AppliedEdit} from './edit-session';
import type {Edit} from './audio';
import type {TimeRange} from './selection';

export interface EditorDraft {
  version: 1;
  original: Blob;
  output: Blob;
  history: AppliedEdit[];
  selection: TimeRange;
  caption: string;
  activeAction?: Edit;
  partialExport: boolean;
}
export function editorSnapshot(value:Omit<EditorDraft,'version'>):EditorDraft {
  return {...value,version:1,history:value.history.map(edit=>({kind:edit.kind,range:{...edit.range},...(edit.ranges?{ranges:edit.ranges.map(range=>({...range}))}:{})})),selection:{...value.selection}};
}
export function isEditorDraft(value:unknown):value is EditorDraft {
  if(!value||typeof value!=='object')return false;
  const draft=value as EditorDraft;
  const range=(v:TimeRange)=>v&&Number.isFinite(v.start)&&Number.isFinite(v.end)&&v.start>=0&&v.end>=0;
  return draft.version===1&&draft.original instanceof Blob&&draft.output instanceof Blob
    &&Array.isArray(draft.history)&&draft.history.every(edit=>edit&&typeof edit.kind==='string'&&(['beep','mute','delete','denoise','trim'].includes(edit.kind)||edit.kind.startsWith('fx-')&&isStoredVoiceEffect(edit.kind.slice(3)))&&range(edit.range)&&edit.range.end>edit.range.start&&(edit.ranges===undefined||Array.isArray(edit.ranges)&&edit.ranges.length>0&&edit.ranges.every(item=>range(item)&&item.end>item.start)))
    &&range(draft.selection)&&typeof draft.caption==='string'&&typeof draft.partialExport==='boolean'
    &&(draft.activeAction===undefined||typeof draft.activeAction==='string'&&(['beep','mute','delete','denoise','trim'].includes(draft.activeAction)||draft.activeAction.startsWith('fx-')&&isStoredVoiceEffect(draft.activeAction.slice(3))));
}
