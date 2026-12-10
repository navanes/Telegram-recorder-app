export function recordingTitle(value: string): string {
  return value.normalize('NFC').replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0,100).trim();
}
export function mediaExtension(mime: string): string {
  const type=mime.split(';')[0].toLowerCase();
  return ({'audio/wav':'wav','audio/x-wav':'wav','audio/webm':'webm','audio/mp4':'m4a','audio/ogg':'ogg','video/mp4':'mp4','video/webm':'webm'} as Record<string,string>)[type] ?? 'bin';
}
export function namedRecordingFile(blob: Blob, title: string, fallback = 'recording'): File {
  const ext=mediaExtension(blob.type);
  const clean=recordingTitle(title).replace(/\.(wav|webm|m4a|mp4|ogg)$/i,'');
  return new File([blob],`${clean||fallback}.${ext}`,{type:blob.type.split(';')[0]});
}
