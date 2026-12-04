import { CONFIG } from "./config.js";

const KEY=CONFIG.STORAGE_CART_KEY;
const FALLBACK_KEY=KEY+"_session_only";
const MAX_QTY=20;
const storage=(kind)=>{try{return globalThis[kind]}catch{return undefined}};
const read=(kind,key)=>{try{return storage(kind)?.getItem(key)??null}catch{return null}};
const put=(kind,key,value)=>{try{const s=storage(kind);if(!s)return false;s.setItem(key,value);return true}catch{return false}};
const remove=(kind,key)=>{try{storage(kind)?.removeItem(key)}catch{}};
const quantity=(n)=>Math.min(MAX_QTY,Math.max(1,Math.trunc(Number(n)||1)));
function normalize(raw){
 if(!Array.isArray(raw))return [];
 return raw.filter(x=>x&&typeof x.cartId==="string"&&typeof x.name==="string"&&x.name.trim()&&Number.isFinite(Number(x.price))&&Number(x.price)>=0&&Number(x.quantity)>0).map(x=>({...x,price:Number(x.price),quantity:quantity(x.quantity),variants:x.variants&&typeof x.variants==="object"&&!Array.isArray(x.variants)?x.variants:{}}));
}
export class CartState {
 constructor({listen=true}={}){
  this.listeners=[];this.items=this.loadCart()??[];this.persistence="unknown";
  if(listen&&typeof window!=="undefined"){
   window.addEventListener("storage",e=>{if(e.key===KEY||e.key===null)this.refresh()});
   window.addEventListener("pageshow",()=>this.refresh());
   document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")this.refresh()});
  }
 }
 loadCart(){
  const preferSession=read("sessionStorage",FALLBACK_KEY)==="1";
  const raw=preferSession?(read("sessionStorage",KEY)??read("localStorage",KEY)):(read("localStorage",KEY)??read("sessionStorage",KEY));
  if(raw===null)return null;
  try{return normalize(JSON.parse(raw))}catch{return null}
 }
 refresh(){
  const loaded=this.loadCart();
  if(loaded!==null&&JSON.stringify(loaded)!==JSON.stringify(this.items)){
   this.items=loaded;this.notify();
  }
 }
 saveCart(){
  const data=JSON.stringify(this.items);
  if(put("localStorage",KEY,data)){
   this.persistence="local";remove("sessionStorage",FALLBACK_KEY);put("sessionStorage",KEY,data);
  }else if(put("sessionStorage",KEY,data)){
   this.persistence="session";put("sessionStorage",FALLBACK_KEY,"1");
  }else{
   this.persistence="memory";
  }
  this.notify();
 }
 subscribe(listener){this.listeners.push(listener);return()=>{this.listeners=this.listeners.filter(l=>l!==listener)}}
 notify(){
  for(const listener of [...this.listeners]){try{listener(this.getCart())}catch(error){console.error("[Cart] Render listener failed",error)}}
 }
 generateKey(productName,variants={}){
  const variantStr=Object.entries(variants).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+":"+v).join("|");
  return (productName+"_"+variantStr).toLowerCase().replace(/[^a-z0-9|:]/g,"-");
 }
 addToCart(product,variants={},requestedQuantity=1){
  if(!product||product.soldOut||!String(product.name||"").trim())return null;
  const selections={...variants};
  for(const [name,values] of Object.entries(product.variants||{})){
   if(!Array.isArray(values)||values.length===0)continue;
   if(!Object.hasOwn(selections,name)||selections[name]==null||String(selections[name]).trim()===""||!values.some(v=>String(v)===String(selections[name])))return null;
   selections[name]=String(selections[name]);
  }
  const price=Number(product.price);
  if(!Number.isFinite(price)||price<0)return null;
  const sale=Number(product.salePrice);
  const effective=Number.isFinite(sale)&&sale>0&&sale<price?sale:price;
  const qty=quantity(requestedQuantity);
  this.refresh();
  const cartId=this.generateKey(product.name,selections);
  const existing=this.items.find(item=>item.cartId===cartId);
  if(existing){existing.quantity=quantity(existing.quantity+qty);existing.price=effective;}
  else this.items.push({cartId,productId:product.id||product.slug||null,name:String(product.name),price:effective,image:product.images?.[0]||"/logo.png",variants:selections,quantity:qty,preOrder:Boolean(product.preOrder)});
  this.saveCart();return this.getCart();
 }
 updateQuantity(cartId,newQuantity){
  if(!Number.isFinite(Number(newQuantity)))return;
  this.refresh();if(Number(newQuantity)<=0){this.removeFromCart(cartId);return}
  const item=this.items.find(i=>i.cartId===cartId);
  if(item){item.quantity=quantity(newQuantity);this.saveCart()}
 }
 removeFromCart(cartId){this.refresh();this.items=this.items.filter(i=>i.cartId!==cartId);this.saveCart()}
 clearCart(){this.items=[];this.saveCart()}
 getCart(){return this.items.map(i=>({...i,variants:{...i.variants}}))}
 getCartCount(){return this.items.reduce((sum,i)=>sum+i.quantity,0)}
 getCartTotal(){return this.items.reduce((sum,i)=>sum+i.price*i.quantity,0)}
}
export const cartState=new CartState();
