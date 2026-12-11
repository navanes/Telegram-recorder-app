import type {EditorDraft} from './draft';

// Mount the authoritative saved export once. Decoding editor buffers must not
// replace it with an intermediate original file or require microphone access.
export async function restoreSavedPreview(snapshot:EditorDraft,options:{
  show(blob:Blob):void;
  decode(blob:Blob):Promise<AudioBuffer>;
}){
  options.show(snapshot.output);
  const decode=async(blob:Blob)=>{try{return await options.decode(blob);}catch{return undefined;}};
  const original=await decode(snapshot.original);
  const edited=snapshot.output===snapshot.original?original:await decode(snapshot.output);
  return {original,edited};
}
