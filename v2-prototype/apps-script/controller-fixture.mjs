// Offline VM counterpart to the Playwright suites. No live browser or Sheets.
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const read=n=>fs.readFileSync(new URL('./'+n,import.meta.url),'utf8');
import {rpcFixture} from './rpc-fixture.mjs';
const mock='('+rpcFixture.toString()+')()';
export const tick=()=>new Promise(r=>setImmediate(r));
class Element {
 constructor(){Object.assign(this,{value:'',dataset:{},children:[],elements:[],style:{},textContent:''})}
 addEventListener(k,f){this['on'+k]=f}
 replaceChildren(...c){this.children=c;this.value=''}
 appendChild(c){this.children.push(c)}
 set innerHTML(s){this.html=s;this.children=Array.from(s.matchAll(/<fieldset/g),()=>new Element())}
 querySelector(){return this.out??=new Element()}
 focus(){}select(){}scrollIntoView(){}
}
export const map=()=>{const m=new Map();return {getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),m}};
export async function open(name,owner=true,localStorage=map()){
 const html=read('PADOVA_V2_'+name+'_Staging.html');
 const e=Object.fromEntries([...html.matchAll(/id="([\w-]+)"/g)].map(m=>[m[1],new Element()]));
 if(e.ownerMode)e.ownerMode.value=String(owner);
 const walk=n=>[n,...n.children.flatMap(walk)];
 const document={getElementById:k=>e[k],createElement:()=>new Element(),querySelectorAll:k=>k==='[data-dispatch-line]'?walk(e.itemRows).filter(i=>i.dataset.dispatchLine):[]};
 const ctx={crypto:crypto.webcrypto,TextEncoder,structuredClone,confirm:()=>true,document,sessionStorage:map(),localStorage,console};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(mock,ctx);
 vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],ctx);
 await tick();return {e,ctx,document};
}
