interface ViewportApp {
  expand?:()=>void;
  disableVerticalSwipes?:()=>void;
  isVersionAtLeast?:(version:string)=>boolean;
}
export function keepTelegramExpanded(app?:ViewportApp){
  try{app?.expand?.();}catch{/* Client support must not block the recorder. */}
  try{if(app?.isVersionAtLeast?.('7.7')!==false)app?.disableVerticalSwipes?.();}catch{/* Older Telegram clients may not support this method. */}
}
