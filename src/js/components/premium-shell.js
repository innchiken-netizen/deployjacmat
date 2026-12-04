
import { cartState } from "../state.js";
import { showToast } from "./toast.js";
import { formatPrice } from "../api.js";

const iconPaths = {
 home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
 shop:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/>',
 bag:'<path d="M5 8h14l2 13H3L5 8Z"/><path d="M9 9V6a3 3 0 1 1 6 0v3"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
 search:'<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/>',
 back:'<path d="m15 18-6-6 6-6"/>',
 next:'<path d="m9 18 6-6-6-6"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>',
 share:'<path d="M12 16V3m-5 5 5-5 5 5M5 12v8h14v-8"/>',
 zoom:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5M7.5 10.5h6m-3-3v6"/>',
 download:'<path d="M12 3v13m-5-5 5 5 5-5M5 20h14"/>'
};
export const jmIcon = name => '<svg class="jm-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+iconPaths[name]+'</svg>';
const FAVORITES_KEY="jacmat_guest_favorites_v4";
export function readFavorites(){
 try { const data=JSON.parse(localStorage.getItem(FAVORITES_KEY)||"[]");return new Set(Array.isArray(data)?data.filter(x=>typeof x==="string"):[]); } catch{return new Set();}
}
function writeFavorite(slug){
 const items=readFavorites();const selected=!items.has(slug);
 selected?items.add(slug):items.delete(slug);
 try{localStorage.setItem(FAVORITES_KEY,JSON.stringify([...items]));}catch{showToast("Impossible de sauvegarder ce favori.");return false;}
 window.dispatchEvent(new Event("jacmat:favorites-changed"));return true;
}
function refreshFavorites(){
 const list=readFavorites();document.querySelectorAll("[data-jm-favorite]").forEach(b=>{
  const selected=list.has(b.dataset.jmFavorite);
  b.setAttribute("aria-pressed",String(selected));b.setAttribute("aria-label",selected?"Retirer des favoris":"Ajouter aux favoris");
 });
}
function iconButton(icon,label,fn,extra=""){
 const b=document.createElement("button");b.type="button";b.className="jm-icon-action "+extra;b.setAttribute("aria-label",label);b.innerHTML=jmIcon(icon);b.addEventListener("click",fn);return b;
}
function favoriteButton(slug){
 const b=iconButton("heart","Ajouter aux favoris",()=>{if(writeFavorite(slug))refreshFavorites();},"jm-favorite");
 b.dataset.jmFavorite=slug;return b;
}
function productSlug(link){
 if(!link)return "";try{const u=new URL(link.href,location.href);return u.origin===location.origin&&u.pathname.replace(/\.html$/,"")==="/product"?u.searchParams.get("p")||"":"";}catch{return "";}
}
let installEvent=null;
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installEvent=e;});
function openDialog(title,build,classes=""){
 const dialog=document.createElement("dialog");dialog.className="jm-dialog "+classes;
 const heading=document.createElement("h2");heading.id="jm-dialog-title";heading.textContent=title;
 dialog.setAttribute("aria-labelledby",heading.id);
 const header=document.createElement("div");header.className="jm-dialog-head";header.append(heading,iconButton("close","Fermer",()=>dialog.close()));
 dialog.append(header);build(dialog);const previous=document.activeElement;
 dialog.addEventListener("close",()=>{dialog.remove();document.body.classList.remove("jm-dialog-open");if(previous?.isConnected)previous.focus();});
 dialog.addEventListener("click",e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
 document.body.append(dialog);document.body.classList.add("jm-dialog-open");dialog.showModal();
}
function openProfile(){
 openDialog("My Jacmat",dialog=>{
 const p=document.createElement("p");p.textContent="Vous naviguez en tant qu’invité. Vos favoris et votre panier sont conservés sur cet appareil. L’espace client connecté n’est pas encore disponible.";dialog.append(p);
 const links=document.createElement("div");links.className="jm-dialog-links";
 for(const [label,icon,href] of [["Mes favoris","heart","/shop?view=favorites"],["Mon panier","bag","/cart"],["Explorer la boutique","shop","/shop"]]){
 const a=document.createElement("a");a.href=href;a.innerHTML=jmIcon(icon);a.append(document.createTextNode(label));links.append(a);}
 const b=document.createElement("button");b.type="button";b.innerHTML=jmIcon("download");b.append(document.createTextNode("Installer Jacmat"));
 b.addEventListener("click",async()=>{if(installEvent){await installEvent.prompt();installEvent=null;}else{showToast("Dans le menu du navigateur, choisissez Ajouter à l’écran d’accueil si disponible.");}});
 if(!matchMedia("(display-mode: standalone)").matches)links.append(b);
 dialog.append(links);
 });
}
function createDock(page,fav){
 const dock=document.createElement("nav");dock.className="jm-dock";dock.setAttribute("aria-label","Navigation principale mobile");
 const active=fav?"favorites":page;
 const destinations=[["home","Accueil","home","/"],["shop","Boutique","shop","/shop"],["favorites","Favoris","heart","/shop?view=favorites"],["cart","Panier","bag","/cart"],["profile","Profil","user",null]];
 for(const [id,label,icon,url] of destinations){
 const a=document.createElement(url?"a":"button");a.className="jm-dock-item";
 if(url)a.href=url;else{a.type="button";a.addEventListener("click",openProfile);}
 a.innerHTML=jmIcon(icon);const span=document.createElement("span");span.textContent=label;a.append(span);
 if(id===active)a.setAttribute("aria-current","page");
 if(id==="cart"){const badge=document.createElement("span");badge.className="jm-dock-count";a.append(badge);
 const sync=()=>{const n=cartState.getCartCount();badge.hidden=!n;badge.textContent=n>99?"99+":String(n);a.setAttribute("aria-label","Panier, "+n+" articles");};cartState.subscribe(sync);sync();}
 dock.append(a);
 }
 document.body.append(dock);
}
function enhanceCards(){
 document.querySelectorAll(".product-card .product-media").forEach(media=>{
 if(media.querySelector("[data-jm-favorite]"))return;
 const slug=productSlug(media.querySelector('a[href*="/product"]'))||media.closest(".product-card")?.dataset.productId;
 if(slug)media.append(favoriteButton(slug));
 });
 refreshFavorites();
}
function enhanceProduct(){
 const gallery=document.querySelector(".product-gallery-main"),img=document.querySelector("#gallery-main-img");
 if(!gallery||!img||gallery.querySelector(".jm-product-tools"))return;
 const slug=new URLSearchParams(location.search).get("p");const tools=document.createElement("div");tools.className="jm-product-tools";
 const back=iconButton("back","Retour à la boutique",()=>{if(document.referrer&&new URL(document.referrer).origin===location.origin)history.back();else location.href="/shop";});
 const right=document.createElement("div");if(slug)right.append(favoriteButton(slug));
 right.append(iconButton("share","Partager la pièce",async()=>{try{const url=new URL(location.href);if(navigator.share)await navigator.share({title:document.title,url:url.href});else if(navigator.clipboard){await navigator.clipboard.writeText(url.href);showToast("Lien copié.");}else showToast("Copiez le lien depuis la barre d’adresse.");}catch(e){if(e.name!=="AbortError")showToast("Le partage n’a pas abouti.");}}));
 tools.append(back,right);gallery.append(tools);
 const thumbs=[...document.querySelectorAll(".gallery-thumb-btn")];
 const move=direction=>{if(!thumbs.length)return;let i=thumbs.findIndex(b=>b.classList.contains("is-active"));thumbs[(i+direction+thumbs.length)%thumbs.length].click();};
 if(thumbs.length>1){
 const count=document.createElement("span");count.className="jm-gallery-count";gallery.append(count);
 const sync=()=>{count.textContent=(Math.max(0,thumbs.findIndex(b=>b.classList.contains("is-active")))+1)+" / "+thumbs.length;};
 const watch=new MutationObserver(sync);thumbs.forEach(b=>watch.observe(b,{attributes:true,attributeFilter:["class"]}));sync();
 gallery.append(iconButton("back","Photo précédente",()=>move(-1),"jm-gallery-arrow jm-gallery-prev"),iconButton("next","Photo suivante",()=>move(1),"jm-gallery-arrow jm-gallery-next"));
 gallery.tabIndex=0;gallery.setAttribute("aria-label","Galerie de photos");gallery.addEventListener("keydown",e=>{if(e.target!==gallery)return;if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();move(e.key==="ArrowLeft"?-1:1);}});
 }
 gallery.append(iconButton("zoom","Agrandir la photo",()=>openDialog("Galerie",d=>{
 const image=document.createElement("img");image.src=img.src;image.alt=img.alt;image.className="jm-zoom-image";
 const toggle=()=>{image.classList.toggle("is-zoomed");zoom.setAttribute("aria-label",image.classList.contains("is-zoomed")?"Réduire la photo":"Agrandir la photo");};
 const zoom=iconButton("zoom","Agrandir la photo",toggle);d.querySelector(".jm-dialog-head").append(zoom);image.addEventListener("click",toggle);d.append(image);
 },"jm-lightbox"),"jm-gallery-zoom"));
 const original=document.getElementById("product-add-cart-btn"), price=document.querySelector(".product-page-price");
 if(original&&price){
 const bar=document.createElement("div");bar.className="jm-purchase";
 const priceBox=document.createElement("div");priceBox.className="jm-purchase-price";
 const label=document.createElement("small");label.textContent="Prix";priceBox.append(label);
 const value=document.createElement("span");value.textContent=price.lastChild?.textContent?.trim()||price.textContent.trim();priceBox.append(value);
 const b=document.createElement("button");b.type="button";b.innerHTML=jmIcon("bag");b.append(document.createTextNode(original.textContent.trim()));
 b.addEventListener("click",()=>{const target=document.getElementById("product-add-cart-btn");if(target)target.click();});bar.append(priceBox,b);document.body.append(bar);document.body.classList.add("jm-has-purchase");
 }
 refreshFavorites();
}
function preventPreviewOrders(){
 // Test UI only: avoid external email/WhatsApp order delivery on Vercel preview deployments.
 if(!(import.meta.env.VITE_VERCEL_ENV==="preview" || (location.hostname.endsWith(".vercel.app") && location.hostname!=="deployjacmat.vercel.app")))return;
 const notice=()=>showToast("Mode Preview : aucune commande réelle n’est envoyée.");
 document.addEventListener("submit",e=>{if(e.target.id==="cart-order-form"){e.preventDefault();e.stopImmediatePropagation();notice();}},true);
 document.addEventListener("click",e=>{const a=e.target.closest?.("a");if(!a)return;if(["cart-whatsapp-order-btn","product-whatsapp-order-btn","modal-whatsapp-btn"].includes(a.id)||a.closest(".drawer-footer")&&/wa\.me|whatsapp\.com/i.test(a.href)){e.preventDefault();e.stopImmediatePropagation();notice();}},true);
 const form=document.getElementById("cart-order-form");
 if(form){const n=document.createElement("p");n.className="jm-preview-notice";n.textContent="Environnement de démonstration : l’envoi de commande est désactivé.";form.prepend(n);}
}
export function initPremiumShell(){
 const page=document.body.dataset.page;const fav=page==="shop"&&new URLSearchParams(location.search).get("view")==="favorites";
 if(!["home","shop","product","cart"].includes(page))return;
 createDock(page,fav);
 const actions=document.querySelector(".header-actions");
 if(actions){const extra=document.createElement("div");extra.className="jm-header-extra";
 const search=iconButton("search","Rechercher",()=>{const input=document.getElementById("shop-search-input")||document.querySelector(".jm-search-home input");if(input)input.focus();else location.href="/shop";});
 const heart=iconButton("heart","Mes favoris",()=>location.href="/shop?view=favorites","jm-desktop-favorite");
 extra.append(search,heart,iconButton("user","My Jacmat",openProfile,"jm-profile-button"));actions.prepend(extra);}
 if(page==="home"){
 const form=document.createElement("form");form.className="jm-search-home";form.action="/shop";form.setAttribute("role","search");form.innerHTML=jmIcon("search")+'<input type="search" name="q" aria-label="Rechercher une pièce" placeholder="Rechercher une pièce…"><button aria-label="Lancer la recherche" type="submit">'+jmIcon("next")+'</button>';
 document.querySelector("main")?.prepend(form);
 }
 if(fav){const title=document.querySelector(".shop-hero-title");if(title)title.textContent="Mes favoris";const sub=document.querySelector(".shop-hero-sub");if(sub)sub.textContent="Vos pièces enregistrées sur cet appareil.";}
 const observer=new MutationObserver(records=>{if(records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1&&!n.classList.contains("jm-icon-action")&&!n.classList.contains("jm-product-tools")&&!n.classList.contains("jm-purchase")))){enhanceCards();if(page==="product")enhanceProduct();}});
 const main=document.querySelector("main");if(main)observer.observe(main,{childList:true,subtree:true});enhanceCards();if(page==="product")enhanceProduct();
 window.addEventListener("jacmat:favorites-changed",refreshFavorites);window.addEventListener("storage",e=>{if(e.key===FAVORITES_KEY)refreshFavorites();});
 if(window.visualViewport)window.visualViewport.addEventListener("resize",()=>document.body.classList.toggle("jm-keyboard-open",window.innerHeight-window.visualViewport.height>140));
 preventPreviewOrders();
 // Network-only service worker: never cache private or commercial responses.
 if("serviceWorker" in navigator && location.protocol==="https:")navigator.serviceWorker.register("/sw.js").catch(()=>{});
 const manifest=document.createElement("link");manifest.rel="manifest";manifest.href="/manifest.webmanifest";document.head.append(manifest);
}
