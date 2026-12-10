import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setupUsage} from './usage';
function element(){return {hidden:false,innerHTML:'',textContent:'',disabled:false,onclick:null,children:[] as unknown[],replaceChildren(){this.children=[];this.innerHTML='';},append(...children:unknown[]){this.children.push(...children);}};}
test('usage UI stays absent for visitors and non-owners, and appears only after verified owner access',async()=>{
  const original={window:Object.getOwnPropertyDescriptor(globalThis,'window'),document:Object.getOwnPropertyDescriptor(globalThis,'document'),fetch:globalThis.fetch};
  try{
    for(const mode of ['visitor','other-user','unconfigured','failed','owner']){
      const nodes=new Map<string,ReturnType<typeof element>>();
      const root=Object.assign(element(),{querySelector:(id:string)=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);}});
      const calls:string[]=[];
      Object.defineProperty(globalThis,'window',{configurable:true,value:{Telegram:{WebApp:{initData:mode==='visitor'?'':'signed'}}}});
      Object.defineProperty(globalThis,'document',{configurable:true,value:{addEventListener(){},createElement:()=>element()}});
      globalThis.fetch=(async(path:string)=>{
        calls.push(path);if(mode==='failed'&&path.endsWith('/me'))throw new Error('offline');
        return {ok:true,json:async()=>path.endsWith('/me')?{isAdmin:mode==='owner',adminConfigured:mode!=='unconfigured'}:path.endsWith('/open')?{counted:true}:{since:new Date().toISOString(),timezone:'UTC',totalPeople:3,recorderUsers:3,botStarters:0,botOnly:0,today:2,last7Days:3,last30Days:3}};
      }) as unknown as typeof fetch;
      setupUsage(root as unknown as HTMLElement);
      assert.equal(root.hidden,true);assert.equal(root.innerHTML,'');
      await new Promise(resolve=>setImmediate(resolve));
      assert.equal(root.hidden,mode!=='owner',mode);
      assert.equal(root.innerHTML.includes('Show my Telegram ID'),false);
      assert.equal(calls.includes('/api/usage/stats'),mode==='owner');
      if(mode!=='owner')assert.equal(root.innerHTML,'');
    }
  }finally{
    globalThis.fetch=original.fetch;
    for(const key of ['window','document'] as const){const descriptor=original[key];if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}
  }
});
