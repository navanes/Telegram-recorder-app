import type {Draft} from './storage';
export const RECORDING_LIMIT=20;
export interface Recording {id:string;created:number;draft:Draft}
export function createRecordingLibrary(factory?:IDBFactory,name='note-studio-recordings'){
  let database:Promise<IDBDatabase>|undefined;
  const open=()=>database??=new Promise<IDBDatabase>((resolve,reject)=>{
    const request=(factory??indexedDB).open(name,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('recordings',{keyPath:'id'});
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
  return {
    async list():Promise<Recording[]>{const db=await open();return new Promise((resolve,reject)=>{const request=db.transaction('recordings').objectStore('recordings').getAll();request.onsuccess=()=>resolve((request.result as Recording[]).sort((a,b)=>b.created-a.created||b.id.localeCompare(a.id)));request.onerror=()=>reject(request.error);});},
    async put(recording:Recording){const db=await open();await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction('recordings','readwrite'),store=tx.objectStore('recordings');store.put(recording);
      const all=store.getAll();all.onsuccess=()=>{const rows=(all.result as Recording[]).sort((a,b)=>b.created-a.created||b.id.localeCompare(a.id));for(const row of rows.slice(RECORDING_LIMIT))store.delete(row.id);};
      tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??new Error('Recording could not be saved'));
    });},
    async remove(id:string){const db=await open();await new Promise<void>((resolve,reject)=>{const tx=db.transaction('recordings','readwrite');tx.objectStore('recordings').delete(id);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});},
    async close(){if(database){(await database).close();database=undefined;}},
  };
}
export const recordings=createRecordingLibrary();

// Preserve recovery silently in the list instead of reopening the editor at launch.
export async function archiveRecoveryDraft(library:Pick<ReturnType<typeof createRecordingLibrary>,'put'>,draft?:Draft){
  if(!draft||draft.retainInLibrary===false||!(draft.editor||draft.chunks.length||draft.segments?.length))return;
  const id=draft.recordingId??`recovered-${draft.date}`;
  await library.put({id,created:draft.created??draft.date,draft:{...draft,recordingId:id,created:draft.created??draft.date}});
}
