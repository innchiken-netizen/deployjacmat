import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { authenticateStaff,verifyOwnerPassword,signAdminSession,verifyAdminSession,createSessionCookie } from "../lib/auth.js";
process.env.SESSION_SECRET="test-only-session-secret-not-production-123456";
process.env.VERCEL_ENV="preview";
process.env.ADMIN_EMAIL="admin@jacmat.store";
process.env.ADMIN_PASSWORD_HASH=await bcrypt.hash("test-owner-only",4);
process.env.SUPABASE_AUTH_URL="https://example.supabase.co";
process.env.SUPABASE_AUTH_PUBLISHABLE_KEY="test-publishable-key";
const email="staff@example.test",userId="test-uuid";
let active=true,role="admin",confirmed=true;
globalThis.fetch=async(url,opts)=>{
 if(url.includes("/token?")){const b=JSON.parse(opts.body);return Response.json(b.password==="test-staff-only"?{access_token:"test-token",expires_in:3600}:{error:"invalid"},{status:b.password==="test-staff-only"?200:401});}
 if(url.endsWith("/user"))return Response.json({id:userId,email,email_confirmed_at:confirmed?"2026-01-01":null});
 if(url.includes("/jacmat_staff?"))return Response.json([{user_id:userId,role,active}]);
 throw Error("unexpected endpoint");
};
const req=token=>({headers:{cookie:createSessionCookie(token,true)}});
test("owner continues using configured hash, not staff password",async()=>{assert.equal(await verifyOwnerPassword("admin@jacmat.store","test-owner-only"),true);assert.equal(await verifyOwnerPassword(email,"test-owner-only"),false);const t=await signAdminSession("admin@jacmat.store");assert.equal((await verifyAdminSession(req(t))).role,"owner")});
test("staff authenticates via Supabase and is never owner",async()=>{const staff=await authenticateStaff(email,"test-staff-only");assert.equal(staff.role,"admin");const t=await signAdminSession(email,staff);assert.equal((await verifyAdminSession(req(t))).role,"admin");active=false;assert.equal((await verifyAdminSession(req(t))).authenticated,false);active=true});
test("incorrect password or unconfirmed/non-admin account cannot login",async()=>{assert.equal(await authenticateStaff(email,"wrong"),null);role="viewer";assert.equal(await authenticateStaff(email,"test-staff-only"),null);role="admin";confirmed=false;assert.equal(await authenticateStaff(email,"test-staff-only"),null);confirmed=true});
test("sessions do not cross environments",async()=>{const t=await signAdminSession("admin@jacmat.store");process.env.VERCEL_ENV="production";assert.equal((await verifyAdminSession(req(t))).authenticated,false);process.env.VERCEL_ENV="preview"});
