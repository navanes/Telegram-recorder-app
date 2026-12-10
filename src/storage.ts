import type {EditorDraft} from './draft';
export interface Draft {
  mode:'audio'|'video';chunks:Blob[];seconds:number;date:number;
  retainInLibrary?:boolean;recordingId?:string;created?:number;name?:string;segments?:Blob[];editor?:EditorDraft;
}

export function createDraftStore(factory?:IDBFactory,name='note-studio'){
  let database:Promise<IDBDatabase>|undefined;
  function open(){
    return database??=new Promise<IDBDatabase>((resolve,reject)=>{
      const provider=factory??globalThis.indexedDB;
      if(!provider){reject(new Error('IndexedDB unavailable'));return;}
      const request=provider.open(name,1);
      request.onupgradeneeded=()=>request.result.createObjectStore('draft');
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
    });
  }
  return {
    async saved():Promise<Draft|undefined>{
      const db=await open();return new Promise((resolve,reject)=>{
        const request=db.transaction('draft').objectStore('draft').get('current');
        request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
      });
    },
    async save(draft?:Draft){
      const db=await open();await new Promise<void>((resolve,reject)=>{
        // One transaction replaces originals, edited export and edit metadata
        // atomically, so a new recording cannot inherit another one's edits.
        const transaction=db.transaction('draft','readwrite');const store=transaction.objectStore('draft');
        if(draft)store.put(draft,'current');else store.delete('current');
        transaction.oncomplete=()=>resolve();transaction.onerror=()=>reject(transaction.error);transaction.onabort=()=>reject(transaction.error??new Error('Draft transaction aborted'));
      });
    },
    async close(){if(database){(await database).close();database=undefined;}},
  };
}
const store=createDraftStore();
export const saved=store.saved;
export const save=store.save;
