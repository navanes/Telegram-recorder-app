import type {Edit} from './audio';
interface Action {button:HTMLButtonElement;kind:Edit;label:string}
interface Options {
  actions:Action[];button:HTMLButtonElement;status:HTMLElement;
  selected():Edit|undefined;
  select(kind:Edit):void;
  allowed(kind:Edit):boolean;
  describeRange():string;
  apply(kind:Edit):Promise<boolean|undefined>;
}
export function setupApplyEdit(options:Options){
  let pending=true,working=false,feedback='';
  const selected=()=>options.actions.find(action=>action.kind===options.selected());
  function refresh(){
    const action=selected();
    options.button.disabled=working||!pending||!action||!options.allowed(action.kind);
    options.button.textContent=working?'Applying…':'Apply edit';
    if(!action){pending=true;options.status.textContent='Choose a section and an action, then tap Apply edit.';}
    else if(!working&&pending)options.status.textContent=feedback||`${action.label} selected · ${options.describeRange()}. Tap Apply to make this change.`;
  }
  for(const action of options.actions)action.button.onclick=()=>{
    if(action.button.disabled||working)return;
    pending=true;feedback='';options.select(action.kind);refresh();
  };
  options.button.onclick=async()=>{
    const action=selected();if(working||!pending||!action||!options.allowed(action.kind))return;
    working=true;feedback='';const description=`${action.label} · ${options.describeRange()}`;
    options.status.textContent=`Applying ${description}…`;refresh();
    try{
      if(await options.apply(action.kind)){
        pending=false;options.status.textContent=`✓ Applied: ${description}. Choose another section or action for the next edit.`;
      }else options.status.textContent=feedback='No new edit was applied. Your previous version is unchanged.';
    }catch{options.status.textContent=feedback='The edit could not be applied. Your previous version is retained.';}
    finally{working=false;refresh();}
  };
  refresh();
  return {refresh,changed(){pending=true;feedback='';refresh();}};
}
