import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";

const COOKIE_NAME="jacmat_admin_session";
const OWNER_SECONDS=36000;
const STAFF_SECONDS=3600;
const scope=()=>process.env.VERCEL_ENV || "development";
function getSecretKey(){
 const secret=(process.env.SESSION_SECRET||"").trim();
 if(secret.length<32)throw new Error("Admin session configuration unavailable");
 return new TextEncoder().encode(secret);
}
export function isOwnerEmail(email){
 const configured=String(process.env.ADMIN_EMAIL||"admin@jacmat.store").trim().toLowerCase();
 return email===configured||email==="admin@jacmat.store";
}
export async function verifyOwnerPassword(email,password){
 if(!isOwnerEmail(email)||!password)return false;
 const hash=String(process.env.ADMIN_PASSWORD_HASH||"").trim().replace(/^["']|["']$/g,"").replace(/\\\$/g,"$");
 if(!hash.startsWith("$2"))return false;
 try{return await bcrypt.compare(password,hash)|| (password.trim()!==password && !!password.trim() && await bcrypt.compare(password.trim(),hash));}catch{return false}
}
function config(){
 const url=new URL(process.env.SUPABASE_AUTH_URL||"");
 const key=process.env.SUPABASE_AUTH_PUBLISHABLE_KEY;
 if(url.protocol!=="https:"||!url.hostname.endsWith(".supabase.co")||!key)throw new Error("Supabase authentication configuration unavailable");
 return {origin:url.origin,key};
}
async function supa(path,opts={}){
 const {origin,key}=config();
 return fetch(origin+path,{...opts,cache:"no-store",signal:AbortSignal.timeout(8000),headers:{apikey:key,"Content-Type":"application/json",...(opts.headers||{})}});
}
export async function checkStaffAccess(accessToken){
 if(typeof accessToken!=="string"||!accessToken)return null;
 const headers={Authorization:"Bearer "+accessToken};
 const userResponse=await supa("/auth/v1/user",{headers});
 if(!userResponse.ok)return null;
 const user=await userResponse.json();
 if(!user.id||!user.email||!user.email_confirmed_at)return null;
 const response=await supa("/rest/v1/jacmat_staff?select=user_id,role,active&user_id=eq."+encodeURIComponent(user.id),{headers});
 if(!response.ok)return null;
 const rows=await response.json();
 if(!Array.isArray(rows)||rows.length!==1||rows[0].active!==true||rows[0].role!=="admin"||rows[0].user_id!==user.id)return null;
 return {email:user.email.toLowerCase(),userId:user.id,role:"admin"};
}
export async function authenticateStaff(email,password){
 if(!email||!password)return null;
 const response=await supa("/auth/v1/token?grant_type=password",{method:"POST",body:JSON.stringify({email,password})});
 if(!response.ok)return null;
 const data=await response.json();
 const staff=await checkStaffAccess(data.access_token);
 if(!staff||staff.email!==email)return null;
 const seconds=Math.min(STAFF_SECONDS,Math.floor(Number(data.expires_in)||STAFF_SECONDS));
 if(seconds<1)return null;
 return {...staff,accessToken:data.access_token,seconds};
}
function parseCookies(header=""){
 const result=Object.create(null);
 for(const part of String(header).split(";")){
  const i=part.indexOf("=");if(i<0)continue;
  try{result[part.slice(0,i).trim()]=decodeURIComponent(part.slice(i+1).trim())}catch{}
 }
 return result;
}
export async function signAdminSession(email,staff=null){
 if(!staff&&!isOwnerEmail(email))throw new Error("Invalid owner");
 const seconds=staff?Math.min(STAFF_SECONDS,staff.seconds):OWNER_SECONDS;
 const payload=staff?{email,role:"admin",provider:"supabase",userId:staff.userId,accessToken:staff.accessToken}:{email,role:"owner",provider:"local"};
 return new SignJWT(payload).setProtectedHeader({alg:"HS256"}).setIssuer("jacmat-admin-v3").setAudience("jacmat:"+scope()).setIssuedAt().setExpirationTime(seconds+"s").sign(getSecretKey());
}
export async function verifyAdminSession(req){
 try{
  const raw=req.headers?.cookie||(req.headers?.get&&req.headers.get("cookie"))||"";
  const token=parseCookies(raw)[COOKIE_NAME];if(!token)return {authenticated:false};
  const {payload}=await jwtVerify(token,getSecretKey(),{algorithms:["HS256"],issuer:"jacmat-admin-v3",audience:"jacmat:"+scope()});
  if(payload.provider==="local"&&payload.role==="owner"&&isOwnerEmail(payload.email))return {authenticated:true,email:payload.email,role:"owner"};
  if(payload.provider!=="supabase"||payload.role!=="admin")return {authenticated:false};
  const staff=await checkStaffAccess(payload.accessToken);
  if(!staff||staff.userId!==payload.userId||staff.email!==payload.email)return {authenticated:false};
  return {authenticated:true,email:staff.email,role:"admin"};
 }catch{return {authenticated:false}}
}
export function createSessionCookie(token,isProduction=false,seconds=OWNER_SECONDS){
 const flags=[COOKIE_NAME+"="+encodeURIComponent(token),"HttpOnly","Path=/","SameSite=Strict","Max-Age="+seconds];
 if(isProduction)flags.push("Secure");return flags.join("; ");
}
export function createLogoutCookie(isProduction=false){
 const flags=[COOKIE_NAME+"=","HttpOnly","Path=/","SameSite=Strict","Max-Age=0","Expires=Thu, 01 Jan 1970 00:00:00 GMT"];
 if(isProduction)flags.push("Secure");return flags.join("; ");
}
