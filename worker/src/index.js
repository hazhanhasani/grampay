import { APP_HTML } from "./ui.js";
import { CHECKOUT_HTML } from "./checkout.js";
import { normalizeTonWalletAddress, normalizeTonMemo, normalizeWalletLabel } from "./ton-address.js";
import { getGramMarketQuote } from "./bitpin.js";
import { DEFAULT_TON_RPC_URL, testTonRpcConnection } from "./ton-rpc.js";
import { createBlupalInvoice, getBlupalInvoice, blupalCredentialStatus, BlupalApiError } from "./blupal.js";
import { isValidTelegramBotToken, classifyTonRpcFailure } from "./integration-helpers.js";
import { parseDecimalScaled, calculateGramNano } from "./invoice-math.js";
import { buildInvoiceGramBreakdown, buildPayoutBreakdown, parseGramAmountToNano } from "./ledger-math.js";
const SERVICE = "gram-pay-api";
const SESSION_TTL = 7 * 24 * 60 * 60;
const INIT_MAX_AGE = 24 * 60 * 60;


const INTEGRATION_CONFIG_SETTING_KEY = "integration_config_v1";
const INTEGRATION_SECRET_FIELDS = ["BLUPAL_API_KEY","BANK_API_TOKEN","ZIBAL_ACCESS_TOKEN","TON_RPC_API_KEY","TELEGRAM_BOT_TOKEN"];
const INTEGRATION_PLAIN_FIELDS = ["BLUPAL_TEST_INVOICE_ID","BLUPAL_CARD_HOLDER_NAME","BANK_PROVIDER","BANK_API_BASE","BANK_ACCOUNT_ID","ZIBAL_ACCOUNT_NUMBER","BITPIN_API_BASE","BITPIN_MARKET_SYMBOL","TON_TREASURY_ADDRESS","TON_RPC_URL","BLUPAL_LIVE_PAYMENTS_ENABLED"];
const INTEGRATION_BOOLEAN_FIELDS = new Set(["BLUPAL_LIVE_PAYMENTS_ENABLED"]);
function integrationBase64Encode(bytes){let binary="";for(let i=0;i<bytes.length;i+=1)binary+=String.fromCharCode(bytes[i]);return btoa(binary);}
function integrationBase64Decode(value){const binary=atob(String(value||""));return Uint8Array.from(binary,character=>character.charCodeAt(0));}
async function integrationConfigCryptoKey(env,usages){
 const secret=String(env.APP_CONFIG_ENCRYPTION_KEY||env.TELEGRAM_WEBHOOK_SECRET||"").trim();
 if(secret.length<16)throw new Error("integration_config_encryption_key_unavailable");
 const material=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(secret));
 return crypto.subtle.importKey("raw",material,{name:"AES-GCM"},false,usages);
}
async function readStoredIntegrationConfig(env){
 const row=await env.DB.prepare("SELECT setting_value FROM system_settings WHERE setting_key=? LIMIT 1").bind(INTEGRATION_CONFIG_SETTING_KEY).first();
 if(!row)return {};
 const envelope=JSON.parse(row.setting_value);
 if(!envelope||envelope.version!==1||!envelope.iv||!envelope.ciphertext)throw new Error("integration_config_invalid_envelope");
 const key=await integrationConfigCryptoKey(env,["decrypt"]);
 const clear=await crypto.subtle.decrypt({name:"AES-GCM",iv:integrationBase64Decode(envelope.iv)},key,integrationBase64Decode(envelope.ciphertext));
 const config=JSON.parse(new TextDecoder().decode(clear));
 if(!config||typeof config!=="object"||Array.isArray(config))throw new Error("integration_config_invalid_payload");
 return config;
}
async function writeStoredIntegrationConfig(env,config){
 const key=await integrationConfigCryptoKey(env,["encrypt"]),iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(JSON.stringify(config)));
 const now=new Date().toISOString();
 const envelope=JSON.stringify({version:1,iv:integrationBase64Encode(iv),ciphertext:integrationBase64Encode(new Uint8Array(encrypted))});
 await env.DB.prepare("INSERT INTO system_settings(setting_key,setting_value,updated_at) VALUES(?,?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at").bind(INTEGRATION_CONFIG_SETTING_KEY,envelope,now).run();
}
async function withRuntimeIntegrationConfig(env){
 const runtimeEnv=Object.create(env);
 const config=await readStoredIntegrationConfig(env);
 let removedLegacyCredentials=false;
 for(const field of ["BITPIN_API_KEY","BITPIN_SECRET_KEY","BITPIN_LIVE_TRADING_ENABLED","TON_TREASURY_PRIVATE_KEY","TON_LIVE_PAYOUTS_ENABLED","LIVE_OPERATIONS_ENABLED"]){
  if(Object.prototype.hasOwnProperty.call(config,field)){delete config[field];removedLegacyCredentials=true;}
  runtimeEnv[field]="";
 }
 if(removedLegacyCredentials)await writeStoredIntegrationConfig(env,config);
 Object.assign(runtimeEnv,config);
 return runtimeEnv;
}
function integrationConfigSnapshot(env){
 const config={};for(const field of INTEGRATION_PLAIN_FIELDS){const raw=env[field]||(field==="TON_RPC_URL"?DEFAULT_TON_RPC_URL:"");config[field]=INTEGRATION_BOOLEAN_FIELDS.has(field)?String(raw||"").toLowerCase()==="true":String(raw||"");}
 const secrets={};for(const field of INTEGRATION_SECRET_FIELDS)secrets[field]=Boolean(String(env[field]||"").trim());
 return {config,secrets};
}
async function adminGetIntegrationConfig(request,env){
 const auth=await adminOnly(request,env);if(auth.response)return auth.response;
 return json({ok:true,...integrationConfigSnapshot(env)});
}
async function adminSaveIntegrationConfig(request,env){
 const auth=await adminOnly(request,env);if(auth.response)return auth.response;
 let body;try{body=await request.json();}catch{return json({ok:false,error:"invalid_json"},400);}
 const values=body&&body.values&&typeof body.values==="object"&&!Array.isArray(body.values)?body.values:body;
 if(!values||typeof values!=="object"||Array.isArray(values))return json({ok:false,error:"invalid_integration_config"},400);
 let next;try{next=await readStoredIntegrationConfig(env);}catch{return json({ok:false,error:"integration_config_decryption_failed"},503);}
 const previousBlupalKey=String(next.BLUPAL_API_KEY||"");
 const previousBlupalTestInvoiceId=String(next.BLUPAL_TEST_INVOICE_ID||"");
 const updatedFields=[];
 for(const field of INTEGRATION_PLAIN_FIELDS){
  if(!Object.prototype.hasOwnProperty.call(values,field))continue;
  const raw=values[field];
  if(INTEGRATION_BOOLEAN_FIELDS.has(field)){
   if(![true,false,"true","false",1,0,"1","0"].includes(raw))return json({ok:false,error:"invalid_boolean_setting",field},400);
   next[field]=raw===true||raw===1||raw==="1"||raw==="true"?"true":"false";
  }else{
   if(raw!==null&&typeof raw!=="string"&&typeof raw!=="number")return json({ok:false,error:"invalid_setting_value",field},400);
   const value=String(raw??"").trim();if(value.length>1000)return json({ok:false,error:"setting_value_too_long",field},400);
   if(!value)delete next[field];else next[field]=value;
  }
  updatedFields.push(field);
 }
 for(const field of INTEGRATION_SECRET_FIELDS){
  if(!Object.prototype.hasOwnProperty.call(values,field))continue;
  const value=String(values[field]??"").trim();if(!value)continue;
  if(value.length>4096)return json({ok:false,error:"secret_value_too_long",field},400);
  if(field==="TELEGRAM_BOT_TOKEN"&&!isValidTelegramBotToken(value))return json({ok:false,error:"invalid_telegram_bot_token"},400);
  if(field==="BLUPAL_API_KEY"&&!(value.startsWith("blu_live_")||value.startsWith("blu_test_")))return json({ok:false,error:"invalid_blupal_api_key"},400);
  next[field]=value;updatedFields.push(field);
 }
 const clearSecrets=Array.isArray(body.clear_secrets)?body.clear_secrets:[];
 for(const field of clearSecrets){if(!INTEGRATION_SECRET_FIELDS.includes(field))continue;next[field]=null;updatedFields.push(field);}
 const nextBlupalKey=String(next.BLUPAL_API_KEY||"");
 const nextBlupalTestInvoiceId=String(next.BLUPAL_TEST_INVOICE_ID||"");
 if(nextBlupalKey!==previousBlupalKey || nextBlupalTestInvoiceId!==previousBlupalTestInvoiceId){
  for(const field of ["BLUPAL_LIVE_API_VERIFIED_AT","BLUPAL_LAST_TEST_STATUS","BLUPAL_LAST_TEST_AT","BLUPAL_LAST_TEST_MODE","BLUPAL_LAST_TEST_INVOICE_STATUS","BLUPAL_LAST_TEST_ERROR"])delete next[field];
  updatedFields.push("BLUPAL_LIVE_API_VERIFIED_AT","BLUPAL_LAST_TEST_STATUS","BLUPAL_LAST_TEST_AT");
 }
 if(next.BLUPAL_TEST_INVOICE_ID&&!/^[0-9]{1,20}$/.test(String(next.BLUPAL_TEST_INVOICE_ID)))return json({ok:false,error:"invalid_blupal_test_invoice_id"},400);
 if(next.BANK_PROVIDER&&!["zibal","custom"].includes(String(next.BANK_PROVIDER).toLowerCase()))return json({ok:false,error:"invalid_bank_provider"},400);
 for(const field of ["BANK_API_BASE","TON_RPC_URL"]){
  if(!next[field])continue;let parsed;try{parsed=new URL(next[field]);}catch{return json({ok:false,error:"invalid_https_url",field},400);}
  if(parsed.protocol!=="https:")return json({ok:false,error:"invalid_https_url",field},400);
 }
 if(next.BITPIN_API_BASE){
  let parsed;try{parsed=new URL(next.BITPIN_API_BASE);}catch{return json({ok:false,error:"bitpin_invalid_api_base"},400);}
  if(parsed.protocol!=="https:"||!["api.bitpin.org","api.bitpin.ir","api.bitpin.market"].includes(parsed.hostname))return json({ok:false,error:"bitpin_invalid_api_base"},400);
 }
 if(next.BITPIN_MARKET_SYMBOL&&!/^[A-Z0-9]+_[A-Z0-9]+$/i.test(next.BITPIN_MARKET_SYMBOL))return json({ok:false,error:"invalid_market_symbol"},400);
 if(next.TON_TREASURY_ADDRESS){try{next.TON_TREASURY_ADDRESS=normalizeTonWalletAddress(next.TON_TREASURY_ADDRESS);}catch(error){return json({ok:false,error:String(error?.message||"invalid_ton_wallet_address")},400);}}
 try{await writeStoredIntegrationConfig(env,next);}catch{return json({ok:false,error:"integration_config_encryption_unavailable"},503);}
 const now=new Date().toISOString();
 await env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),auth.user.id,"integration_config_updated","integration_config","global",JSON.stringify({updated_fields:Array.from(new Set(updatedFields))}),now).run();
 const effectiveEnv=Object.create(env);
 Object.assign(effectiveEnv,next);
 return json({ok:true,...integrationConfigSnapshot(effectiveEnv)});
}

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers }
});
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (s) => {
  if (!/^[0-9a-f]+$/i.test(s) || s.length % 2) return new Uint8Array();
  return Uint8Array.from(s.match(/.{2}/g), (x) => parseInt(x, 16));
};
const equal = (a, b) => {
  if (!a.length || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
};
async function hmac(keyBytes, dataBytes) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, dataBytes));
}
async function sha256(value) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
function newToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return hex(bytes);
}
function originAllowed(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin || origin === new URL(request.url).origin) return true;
  return (env.ALLOWED_ORIGINS || "").split(",").map((x) => x.trim()).filter(Boolean).includes(origin);
}
function cors(request, env) {
  const origin = request.headers.get("Origin");
  const headers = {
    "vary": "Origin",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "Authorization,Content-Type,X-Telegram-Bot-Api-Secret-Token",
    "access-control-max-age": "600"
  };
  if (origin && originAllowed(request, env)) headers["access-control-allow-origin"] = origin;
  return headers;
}
async function validateInitData(raw, botToken) {
  if (!raw || !botToken) throw new Error("Telegram authentication is not configured");
  const params = new URLSearchParams(raw);
  const suppliedHash = params.get("hash");
  if (!suppliedHash) throw new Error("Missing Telegram hash");
  const entries = Array.from(params.entries()).filter(([key]) => key !== "hash");
  if (new Set(entries.map(([key]) => key)).size !== entries.length) throw new Error("Duplicate fields");
  entries.sort((a, b) => a[0].localeCompare(b[0]));
  const check = entries.map(([key, value]) => key + "=" + value).join("\n");
  const secret = await hmac(new TextEncoder().encode("WebAppData"), new TextEncoder().encode(botToken));
  const expected = await hmac(secret, new TextEncoder().encode(check));
  if (!equal(expected, fromHex(suppliedHash))) throw new Error("Invalid Telegram signature");
  const authDate = Number(params.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate > now + 30 || now - authDate > INIT_MAX_AGE) throw new Error("Telegram initData expired");
  let user;
  try { user = JSON.parse(params.get("user") || "null"); } catch { throw new Error("Invalid Telegram user"); }
  if (!user || !user.id) throw new Error("Telegram user missing");
  return user;
}
function safeUser(user) {
  return {
    id: user.id, telegram_id: user.telegram_id, username: user.username,
    first_name: user.first_name, last_name: user.last_name,
    language_code: user.language_code, role: user.role
  };
}
function sessionTokenFromRequest(request) {
  const authorization = String(request.headers.get("Authorization") || "").trim();
  const bearer = authorization.match(/^Bearer\s+([a-f0-9]{64})$/i);
  if (bearer) return bearer[1].toLowerCase();
  if (authorization && !/^Bearer(?:\s+cookie)?$/i.test(authorization)) return "";
  const cookieHeader = String(request.headers.get("Cookie") || "");
  const cookie = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith("gp_session="));
  const token = cookie ? cookie.slice("gp_session=".length) : "";
  return /^[a-f0-9]{64}$/i.test(token) ? token.toLowerCase() : "";
}
async function getSessionUser(request, env) {
  const token = sessionTokenFromRequest(request);
  if (!token) return null;
  const tokenHash = await sha256(token);
  const now = new Date().toISOString();
  const user = await env.DB.prepare(
    "SELECT u.id,u.telegram_id,u.username,u.first_name,u.last_name,u.language_code,u.role,u.status,s.expires_at " +
    "FROM auth_sessions s JOIN app_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.status='active' LIMIT 1"
  ).bind(tokenHash, now).first();
  if (user) await env.DB.prepare("UPDATE auth_sessions SET last_seen_at=? WHERE token_hash=?").bind(now, tokenHash).run();
  return user || null;
}
async function adminOnly(request, env) {
  const user = await getSessionUser(request, env);
  if (!user) return { response: json({ ok: false, error: "unauthorized" }, 401) };
  if (user.role !== "admin") return { response: json({ ok: false, error: "forbidden" }, 403) };
  return { user };
}

function normalizeTelegramHandle(value, required = false) {
  const raw = String(value || "").trim();
  if (!raw) {
    if (required) throw new Error("support_username_required");
    return null;
  }
  const link = raw.match(/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/([A-Za-z0-9_]{5,32})\/?$/i);
  const handle = (link ? link[1] : raw.replace(/^@/, "")).trim();
  if (!/^[A-Za-z0-9_]{5,32}$/.test(handle)) throw new Error("invalid_telegram_username");
  return "@" + handle;
}
function validateMerchantApplication(body) {
  const storeName = String(body?.store_name || "").trim();
  if (storeName.length < 2 || storeName.length > 100) throw new Error("invalid_store_name");
  const supportUsername = normalizeTelegramHandle(body?.support_username, true);
  const botUsername = normalizeTelegramHandle(body?.bot_username, false);
  const channelUsername = normalizeTelegramHandle(body?.channel_username, false);
  let websiteUrl = String(body?.website_url || "").trim();
  if (websiteUrl) {
    if (websiteUrl.length > 200) throw new Error("invalid_website_url");
    let parsed;
    try { parsed = new URL(websiteUrl); } catch { throw new Error("invalid_website_url"); }
    if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname.includes(".")) throw new Error("invalid_website_url");
    websiteUrl = parsed.toString();
  } else {
    websiteUrl = null;
  }
  const referralCode = String(body?.referral_code || "").trim();
  if (referralCode.length > 40 || (referralCode && !/^[A-Za-z0-9_-]+$/.test(referralCode))) throw new Error("invalid_referral_code");
  const dailyRevenueBand = String(body?.daily_revenue_band || "");
  if (!["1_2m", "2_5m", "5_20m", "20_50m", "50_100m"].includes(dailyRevenueBand)) throw new Error("invalid_daily_revenue_band");
  return {
    store_name: storeName,
    bot_username: botUsername,
    website_url: websiteUrl,
    channel_username: channelUsername,
    support_username: supportUsername,
    referral_code: referralCode || null,
    daily_revenue_band: dailyRevenueBand
  };
}
async function merchantApplicationStatus(request, env) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ ok: false, error: "unauthorized" }, 401);
  if (user.role === "admin") return json({ ok: true, approved: true, role: "admin", application: null });
  if (user.role === "merchant") {
    const membership = await env.DB.prepare(
      "SELECT m.id,m.status FROM merchant_memberships mm JOIN merchants m ON m.id=mm.merchant_id " +
      "WHERE mm.user_id=? AND mm.status='active' AND m.status='active' LIMIT 1"
    ).bind(user.id).first();
    if (membership) return json({ ok: true, approved: true, role: "merchant", merchant_id: membership.id, application: null });
  }
  const application = await env.DB.prepare(
    "SELECT id,store_name,bot_username,website_url,channel_username,support_username,referral_code,daily_revenue_band,status,admin_note,created_at,updated_at " +
    "FROM merchant_applications WHERE user_id=? LIMIT 1"
  ).bind(user.id).first();
  return json({ ok: true, approved: false, role: user.role, application: application || null });
}
async function submitMerchantApplication(request, env) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ ok: false, error: "unauthorized" }, 401);
  if (user.role === "admin" || user.role === "merchant") return json({ ok: false, error: "account_already_approved" }, 409);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "invalid_json" }, 400); }
  let values;
  try { values = validateMerchantApplication(body); }
  catch (error) { return json({ ok: false, error: String(error?.message || "invalid_application_data") }, 400); }
  const existing = await env.DB.prepare("SELECT id,status FROM merchant_applications WHERE user_id=? LIMIT 1").bind(user.id).first();
  if (existing?.status === "pending") return json({ ok: false, error: "application_already_pending" }, 409);
  if (existing?.status === "approved") return json({ ok: false, error: "application_already_approved" }, 409);
  const now = new Date().toISOString();
  if (existing) {
    await env.DB.prepare(
      "UPDATE merchant_applications SET store_name=?,bot_username=?,website_url=?,channel_username=?,support_username=?,referral_code=?,daily_revenue_band=?," +
      "status='pending',merchant_id=NULL,admin_note=NULL,reviewed_by=NULL,reviewed_at=NULL,updated_at=? WHERE id=? AND user_id=? AND status='rejected'"
    ).bind(values.store_name,values.bot_username,values.website_url,values.channel_username,values.support_username,values.referral_code,values.daily_revenue_band,now,existing.id,user.id).run();
  } else {
    await env.DB.prepare(
      "INSERT INTO merchant_applications(id,user_id,store_name,bot_username,website_url,channel_username,support_username,referral_code,daily_revenue_band,status,created_at,updated_at) " +
      "VALUES(?,?,?,?,?,?,?,?,?,'pending',?,?)"
    ).bind(crypto.randomUUID(),user.id,values.store_name,values.bot_username,values.website_url,values.channel_username,values.support_username,values.referral_code,values.daily_revenue_band,now,now).run();
  }
  await env.DB.prepare(
    "INSERT INTO audit_logs(id,actor_user_id,action,resource_type,resource_id,metadata_json) VALUES(?,?,?,?,?,?)"
  ).bind(crypto.randomUUID(),user.id,"merchant_application_submitted","merchant_application",existing?.id || null,JSON.stringify({daily_revenue_band:values.daily_revenue_band})).run();
  const application = await env.DB.prepare(
    "SELECT id,store_name,status,created_at FROM merchant_applications WHERE user_id=? LIMIT 1"
  ).bind(user.id).first();
  return json({ ok: true, application });
}
async function adminMerchantApplications(request, env) {
  const auth = await adminOnly(request, env);
  if (auth.response) return auth.response;
  const status = new URL(request.url).searchParams.get("status");
  const allowed = ["pending", "approved", "rejected"];
  const result = status && allowed.includes(status)
    ? await env.DB.prepare(
        "SELECT a.id,a.user_id,a.store_name,a.bot_username,a.website_url,a.channel_username,a.support_username,a.referral_code,a.daily_revenue_band,a.status,a.admin_note,a.created_at," +
        "u.telegram_id,u.username AS applicant_username,u.first_name AS applicant_first_name,u.last_name AS applicant_last_name,u.language_code " +
        "FROM merchant_applications a JOIN app_users u ON u.id=a.user_id WHERE a.status=? ORDER BY a.created_at DESC LIMIT 100"
      ).bind(status).all()
    : await env.DB.prepare(
        "SELECT a.id,a.user_id,a.store_name,a.bot_username,a.website_url,a.channel_username,a.support_username,a.referral_code,a.daily_revenue_band,a.status,a.admin_note,a.created_at," +
        "u.telegram_id,u.username AS applicant_username,u.first_name AS applicant_first_name,u.last_name AS applicant_last_name,u.language_code " +
        "FROM merchant_applications a JOIN app_users u ON u.id=a.user_id ORDER BY CASE a.status WHEN 'pending' THEN 0 WHEN 'rejected' THEN 1 ELSE 2 END,a.created_at DESC LIMIT 100"
      ).all();
  return json({ ok: true, applications: result.results || [] });
}
async function adminReviewMerchantApplication(request, env, applicationId, action) {
  const auth = await adminOnly(request, env);
  if (auth.response) return auth.response;
  let body = {};
  try { body = await request.json(); } catch {}
  const note = String(body.note || "").trim().slice(0, 1000);
  const application = await env.DB.prepare(
    "SELECT a.*,u.telegram_id,u.language_code FROM merchant_applications a JOIN app_users u ON u.id=a.user_id WHERE a.id=? LIMIT 1"
  ).bind(applicationId).first();
  if (!application) return json({ ok: false, error: "application_not_found" }, 404);
  if (application.status !== "pending") return json({ ok: false, error: "application_already_reviewed", status: application.status }, 409);
  const now = new Date().toISOString();
  let merchantId = null;
  if (action === "approve") {
    merchantId = crypto.randomUUID();
    const slug = "merchant-" + merchantId.replace(/-/g, "").slice(0, 16);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO merchants(id,slug,display_name,legal_name,status,created_at,updated_at) VALUES(?,?,?,?,'active',?,?)")
        .bind(merchantId,slug,application.store_name,application.store_name,now,now),
      env.DB.prepare("INSERT INTO merchant_memberships(merchant_id,user_id,member_role,status,created_at) VALUES(?,?,'owner','active',?)")
        .bind(merchantId,application.user_id,now),
      env.DB.prepare("UPDATE merchant_applications SET status='approved',merchant_id=?,admin_note=?,reviewed_by=?,reviewed_at=?,updated_at=? WHERE id=? AND status='pending'")
        .bind(merchantId,note || null,auth.user.id,now,now,applicationId),
      env.DB.prepare("UPDATE app_users SET role='merchant',updated_at=? WHERE id=?")
        .bind(now,application.user_id),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,resource_type,resource_id,metadata_json) VALUES(?,?,?,?,?,?)")
        .bind(crypto.randomUUID(),auth.user.id,"merchant_application_approved","merchant_application",applicationId,JSON.stringify({merchant_id:merchantId,store_name:application.store_name}))
    ]);
  } else {
    await env.DB.batch([
      env.DB.prepare("UPDATE merchant_applications SET status='rejected',admin_note=?,reviewed_by=?,reviewed_at=?,updated_at=? WHERE id=? AND status='pending'")
        .bind(note || "درخواست پذیرندگی تأیید نشد.",auth.user.id,now,now,applicationId),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,resource_type,resource_id,metadata_json) VALUES(?,?,?,?,?,?)")
        .bind(crypto.randomUUID(),auth.user.id,"merchant_application_rejected","merchant_application",applicationId,JSON.stringify({reason:note || null}))
    ]);
  }
  try {
    const isEnglish = String(application.language_code || "").toLowerCase().startsWith("en");
    const appUrl = new URL("/", request.url).toString();
    const text = action === "approve"
      ? (isEnglish ? "Your GRAM PAY merchant application has been approved. Open the Mini App to continue." : "درخواست پذیرندگی شما در GRAM PAY تأیید شد. برای ورود به پنل، مینی‌اپ را باز کنید.")
      : (isEnglish ? "Your GRAM PAY merchant application was not approved. Reason: " + (note || "Please contact support.") : "درخواست پذیرندگی شما تأیید نشد. دلیل: " + (note || "برای راهنمایی با پشتیبانی تماس بگیرید."));
    await telegramApi(env,"sendMessage",{
      chat_id:application.telegram_id,
      text,
      ...(action === "approve" ? {reply_markup:{inline_keyboard:[[{text:isEnglish?"Open GRAM PAY":"ورود به GRAM PAY",web_app:{url:appUrl}}]]}} : {}),
      disable_web_page_preview:true
    });
  } catch (error) {
    console.error("GRAM PAY merchant review notification failed",String(error?.message || "unknown"));
  }
  return json({ ok: true, status: action === "approve" ? "approved" : "rejected", merchant_id: merchantId });
}

async function telegramLogin(request, env) {
  if (!env.TELEGRAM_BOT_TOKEN) return json({ ok: false, error: "telegram_auth_not_configured" }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "invalid_json" }, 400); }
  const rawInitData = String(body?.initData || "").trim();
  if (!rawInitData || rawInitData.length > 8192) return json({ ok: false, error: "telegram_init_data_missing" }, 401);
  let tg;
  try { tg = await validateInitData(rawInitData, env.TELEGRAM_BOT_TOKEN); }
  catch { return json({ ok: false, error: "invalid_telegram_init_data" }, 401); }
  const telegramId = String(tg.id);
  const now = new Date().toISOString();
  await env.DB.prepare(
    "INSERT INTO app_users(id,telegram_id,username,first_name,last_name,language_code) VALUES(?,?,?,?,?,?) " +
    "ON CONFLICT(telegram_id) DO UPDATE SET username=excluded.username,first_name=excluded.first_name,last_name=excluded.last_name,language_code=excluded.language_code,updated_at=?"
  ).bind(crypto.randomUUID(), telegramId, tg.username || null, tg.first_name || null, tg.last_name || null, tg.language_code || null, now).run();

  const adminIds = (env.ADMIN_TELEGRAM_IDS || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (adminIds.includes(telegramId)) {
    await env.DB.prepare("UPDATE app_users SET role='admin',updated_at=? WHERE telegram_id=?").bind(now, telegramId).run();
  }
  const user = await env.DB.prepare(
    "SELECT id,telegram_id,username,first_name,last_name,language_code,role,status FROM app_users WHERE telegram_id=? LIMIT 1"
  ).bind(telegramId).first();
  if (!user || user.status !== "active") return json({ ok: false, error: "account_unavailable" }, 403);

  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL * 1000).toISOString();
  await env.DB.prepare("INSERT INTO auth_sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)")
    .bind(await sha256(token), user.id, expiresAt, now).run();
  return json({ ok: true, token, expires_at: expiresAt, user: safeUser(user) }, 200, {
    "set-cookie": `gp_session=${token}; Max-Age=${SESSION_TTL}; Path=/; Secure; HttpOnly; SameSite=Lax`
  });
}
async function telegramLogout(request, env) {
  const token = sessionTokenFromRequest(request);
  if (token) {
    await env.DB.prepare("DELETE FROM auth_sessions WHERE token_hash=?").bind(await sha256(token)).run();
  }
  return json({ ok: true }, 200, {
    "set-cookie": "gp_session=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Lax"
  });
}
async function telegramWebhook(request, env) {
  if (!env.TELEGRAM_WEBHOOK_SECRET) return json({ ok: false, error: "telegram_webhook_not_configured" }, 503);
  if ((request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "") !== env.TELEGRAM_WEBHOOK_SECRET) {
    return json({ ok: false, error: "invalid_webhook_secret" }, 401);
  }
  const update = await request.json();
  if (!Number.isInteger(update.update_id)) return json({ ok: false, error: "invalid_update" }, 400);
  const stored = await env.DB.prepare("INSERT OR IGNORE INTO telegram_updates(update_id,payload_json) VALUES(?,?)")
    .bind(update.update_id, JSON.stringify(update)).run();
  if (stored.meta && stored.meta.changes === 0) return json({ ok: true, duplicate: true });

  try {
    const message = update.message;
    const text = String(message && message.text || "").trim();
    const command = text.split(/\s+/)[0].split("@")[0].toLowerCase();
    const startPayload = text.split(/\s+/)[1] || "";
    if (message && message.chat && message.chat.id && message.chat.type === "private") {
      const pageForCommand = {
        "/invoice": "invoices",
        "/wallet": "wallet",
        "/api": "developers",
        "invoice": "invoices",
        "wallet": "wallet",
        "api": "developers",
        "invoices": "invoices",
        "developers": "developers"
      };
      const page = pageForCommand[command] || (command === "/start" ? pageForCommand[startPayload.toLowerCase()] : null) || "dashboard";
      const appUrl = new URL("/", request.url);
      appUrl.searchParams.set("page", page);
      const openButton = { inline_keyboard: [[{ text: "🚀 ورود به GRAM PAY", web_app: { url: appUrl.toString() } }]] };
      let replyText = "";
      if (command === "/start") {
        replyText = "به GRAM PAY خوش آمدید 💎\n\nدرگاه پرداخت و زیرساخت مدیریت دارایی GRAM. برای ورود امن به پنل، دکمه زیر را بزنید.";
      } else if (command === "/help") {
        replyText = "راهنمای GRAM PAY 💎\n\n/start — ورود به سامانه\n/status — وضعیت حساب و پذیرندگی\n/invoice — ایجاد و پیگیری فاکتور\n/wallet — مدیریت کیف پول TON\n/api — کلیدهای API و وب‌هوک‌ها";
      } else if (command === "/status") {
        const telegramId = String(message.from?.id || message.chat.id);
        const user = await env.DB.prepare(
          "SELECT id,role,status FROM app_users WHERE telegram_id=? LIMIT 1"
        ).bind(telegramId).first();
        if (!user || user.status !== "active") {
          replyText = "حساب شما هنوز در GRAM PAY ثبت یا فعال نشده است. ابتدا از دکمه زیر وارد Mini App شوید.";
        } else if (user.role === "admin") {
          replyText = "وضعیت حساب: مدیر سامانه فعال است.\nهسته GRAM PAY و پنل مدیریت در دسترس هستند.";
        } else if (user.role === "merchant") {
          replyText = "وضعیت حساب: پذیرندگی فعال است.\nبرای مشاهده فاکتورها، کیف پول و API از پنل GRAM PAY استفاده کنید.";
        } else {
          const application = await env.DB.prepare(
            "SELECT status FROM merchant_applications WHERE user_id=? ORDER BY created_at DESC LIMIT 1"
          ).bind(user.id).first();
          const statusText = application?.status === "pending" ? "درخواست پذیرندگی در انتظار بررسی مدیر است."
            : application?.status === "rejected" ? "درخواست قبلی رد شده است؛ می‌توانید از داخل Mini App آن را اصلاح و دوباره ارسال کنید."
            : "هنوز درخواست پذیرندگی ثبت نشده است.";
          replyText = "وضعیت حساب: فعال\n" + statusText;
        }
      } else if (page !== "dashboard") {
        const titles = { invoices: "فاکتورها و پرداخت‌ها", wallet: "کیف پول TON", developers: "مرکز توسعه‌دهندگان" };
        replyText = "برای ورود مستقیم به بخش «" + titles[page] + "» دکمه زیر را بزنید.";
      } else {
        replyText = "دستور را نشناختم. برای مشاهده راهنما از /help استفاده کنید.";
      }
      await telegramApi(env, "sendMessage", {
        chat_id: message.chat.id,
        text: replyText,
        reply_markup: openButton,
        disable_web_page_preview: true
      });
    }
    if (update.callback_query?.id) {
      await telegramApi(env, "answerCallbackQuery", {
        callback_query_id: update.callback_query.id,
        text: "GRAM PAY"
      });
    }
    return json({ ok: true });
  } catch (error) {
    await env.DB.prepare("DELETE FROM telegram_updates WHERE update_id = ?").bind(update.update_id).run().catch(() => {});
    console.error("GRAM PAY Telegram update handling failed", String(error && error.message || "unknown"));
    return json({ ok: false, error: "telegram_update_handling_failed" }, 502);
  }
}
async function telegramApi(env, method, payload) {
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error("telegram_bot_token_missing");
  const response = await fetch("https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/" + method, {
    method: payload ? "POST" : "GET",
    headers: payload ? { "content-type": "application/json" } : {},
    body: payload ? JSON.stringify(payload) : undefined
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) {
    const description = String(data?.description || "telegram_api_error").slice(0, 180);
    throw new Error("telegram_api_" + method + "_failed:" + description);
  }
  return data.result;
}

async function adminTelegramWebhookStatus(request, env) {
  const auth = await adminOnly(request, env);
  if (auth.response) return auth.response;
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_WEBHOOK_SECRET) {
    return json({ ok: false, error: "telegram_secrets_missing" }, 503);
  }
  try {
    const [bot, info, menu] = await Promise.all([
      telegramApi(env, "getMe"),
      telegramApi(env, "getWebhookInfo"),
      telegramApi(env, "getChatMenuButton")
    ]);
    return json({
      ok: true,
      bot_username: bot.username || null,
      expected_bot: "grammpayrbot",
      bot_matches: String(bot.username || "").toLowerCase() === "grammpayrbot",
      webhook: {
        url: info.url || "",
        pending_update_count: info.pending_update_count || 0,
        last_error_date: info.last_error_date || null,
        last_error_message: info.last_error_message || null,
        allowed_updates: info.allowed_updates || []
      },
      menu_button: menu || null
    });
  } catch (error) {
    console.error("GRAM PAY Telegram status error", String(error?.message || "unknown"));
    return json({ ok: false, error: "telegram_status_unavailable" }, 502);
  }
}

async function adminConfigureTelegram(request, env) {
  const auth = await adminOnly(request, env);
  if (auth.response) return auth.response;
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_WEBHOOK_SECRET) {
    return json({ ok: false, error: "telegram_secrets_missing" }, 503);
  }
  const appUrl = new URL("/", request.url).toString();
  const webhookUrl = new URL("/api/v1/webhooks/telegram", request.url).toString();
  try {
    const bot = await telegramApi(env, "getMe");
    if (String(bot.username || "").toLowerCase() !== "grammpayrbot") {
      return json({ ok: false, error: "telegram_bot_username_mismatch", bot_username: bot.username || null }, 409);
    }
    await telegramApi(env, "setWebhook", {
      url: webhookUrl,
      secret_token: env.TELEGRAM_WEBHOOK_SECRET,
      allowed_updates: ["message", "callback_query", "my_chat_member"],
      drop_pending_updates: false
    });
    await telegramApi(env, "setChatMenuButton", {
      menu_button: {
        type: "web_app",
        text: "GRAM PAY",
        web_app: { url: appUrl }
      }
    });
    await telegramApi(env, "setMyCommands", {
      commands: [
        { command: "start", description: "Open GRAM PAY Mini App" },
        { command: "help", description: "Show GRAM PAY commands" },
        { command: "status", description: "Check account status" },
        { command: "invoice", description: "Open invoices and payments" },
        { command: "wallet", description: "Open TON wallet settings" },
        { command: "api", description: "Open API keys and webhooks" }
      ]
    });
    const info = await telegramApi(env, "getWebhookInfo");
    return json({
      ok: true,
      bot_username: bot.username,
      webhook_url: info.url || webhookUrl,
      pending_update_count: info.pending_update_count || 0,
      menu_button_configured: true,
      commands_configured: true
    });
  } catch (error) {
    console.error("GRAM PAY Telegram setup error", String(error?.message || "unknown"));
    return json({ ok: false, error: "telegram_setup_failed" }, 502);
  }
}

function ceilDiv(numerator, denominator) {
  if (denominator <= 0n) throw new Error("invalid_divisor");
  return (numerator + denominator - 1n) / denominator;
}

async function ensureLedgerAccount(env, definition) {
  let row = await env.DB.prepare("SELECT id,owner_type,owner_id,asset_code FROM ledger_accounts WHERE account_code=? LIMIT 1")
    .bind(definition.accountCode).first();
  if (!row) {
    await env.DB.prepare(
      "INSERT OR IGNORE INTO ledger_accounts(id,account_code,owner_type,owner_id,asset_code,description) VALUES(?,?,?,?,?,?)"
    ).bind(crypto.randomUUID(),definition.accountCode,definition.ownerType,definition.ownerId,"GRAM",definition.description).run();
    row = await env.DB.prepare("SELECT id,owner_type,owner_id,asset_code FROM ledger_accounts WHERE account_code=? LIMIT 1")
      .bind(definition.accountCode).first();
  }
  if (!row || row.owner_type !== definition.ownerType || row.owner_id !== definition.ownerId || row.asset_code !== "GRAM") {
    throw new Error("ledger_account_configuration_conflict");
  }
  return row.id;
}

async function ensureMerchantLedgerAccounts(env, merchantId) {
  const definitions = [
    { key: "merchantAvailable", accountCode: "merchant_gram_available_" + merchantId, ownerType: "merchant", ownerId: merchantId, description: "Merchant net GRAM balance" },
    { key: "treasury", accountCode: "system_gram_treasury", ownerType: "system", ownerId: "treasury", description: "GRAM held for merchant settlement" },
    { key: "serviceFeeRevenue", accountCode: "system_gram_service_fee_revenue", ownerType: "system", ownerId: "platform", description: "GRAM PAY service fee revenue" },
    { key: "spreadRevenue", accountCode: "system_gram_spread_revenue", ownerType: "system", ownerId: "platform", description: "GRAM PAY pricing spread revenue" },
    { key: "exchangeFeeExpense", accountCode: "system_gram_exchange_fee_expense", ownerType: "system", ownerId: "expenses", description: "Merchant exchange fee expense" },
    { key: "withdrawalFeeExpense", accountCode: "system_gram_withdrawal_fee_expense", ownerType: "system", ownerId: "expenses", description: "Merchant exchange withdrawal fee expense" },
    { key: "networkFeeExpense", accountCode: "system_gram_network_fee_expense", ownerType: "system", ownerId: "expenses", description: "Merchant TON network fee expense" },
    { key: "fiatPaymentFeeExpense", accountCode: "system_gram_fiat_payment_fee_expense", ownerType: "system", ownerId: "expenses", description: "Merchant fiat collection or payment gateway fee expense" },
    { key: "otherFeeExpense", accountCode: "system_gram_other_fee_expense", ownerType: "system", ownerId: "expenses", description: "Other merchant settlement expenses" }
  ];
  const accounts = {};
  for (const definition of definitions) {
    accounts[definition.key] = await ensureLedgerAccount(env, definition);
  }
  return accounts;
}

function ledgerPostingStatements(env, options) {
  const entries = (options.entries || []).filter(entry => BigInt(entry.amount) !== 0n);
  const total = entries.reduce((sum, entry) => sum + BigInt(entry.amount), 0n);
  if (total !== 0n) throw new Error("unbalanced_ledger_transaction");
  const guardSql = options.guardSql || "1=1";
  const guardBinds = options.guardBinds || [];
  const statements = [
    env.DB.prepare(
      "INSERT OR IGNORE INTO ledger_transactions(id,idempotency_key,reference_type,reference_id,status,description,created_at) " +
      "SELECT ?,?,?,?,'posted',?,? WHERE " + guardSql
    ).bind(options.transactionId || crypto.randomUUID(),options.idempotencyKey,options.referenceType,options.referenceId,
      options.description,options.createdAt,...guardBinds)
  ];
  for (const entry of entries) {
    const amount = Number(entry.amount);
    if (!Number.isSafeInteger(amount) || amount === 0) throw new Error("ledger_amount_out_of_range");
    statements.push(env.DB.prepare(
      "INSERT OR IGNORE INTO ledger_entries(id,ledger_transaction_id,ledger_account_id,asset_code,amount_minor,created_at) " +
      "SELECT ?,lt.id,?,'GRAM',?,? FROM ledger_transactions lt " +
      "WHERE lt.idempotency_key=? AND lt.status='posted' AND " + guardSql
    ).bind(crypto.randomUUID(),entry.accountId,amount,options.createdAt,options.idempotencyKey,...guardBinds));
  }
  return statements;
}

async function ensureInvoiceGramBreakdown(env, invoice) {
  const net = BigInt(invoice.gram_amount_nano || 0);
  const storedGross = BigInt(invoice.gross_gram_amount_nano || 0);
  const storedService = BigInt(invoice.service_fee_gram_nano || 0);
  const storedSpread = BigInt(invoice.spread_fee_gram_nano || 0);
  if (storedGross > 0n) {
    if (storedGross !== net + storedService + storedSpread) throw new Error("invoice_gram_breakdown_mismatch");
    return { grossGramNano: storedGross, serviceFeeGramNano: storedService, spreadFeeGramNano: storedSpread, netGramNano: net };
  }
  const quote = invoice.price_quote_id ? await env.DB.prepare(
    "SELECT reference_price_toman_micro,locked_price_toman_micro FROM price_quotes WHERE id=? LIMIT 1"
  ).bind(invoice.price_quote_id).first() : null;
  if (!quote || !quote.reference_price_toman_micro || !quote.locked_price_toman_micro) {
    return { grossGramNano: net, serviceFeeGramNano: 0n, spreadFeeGramNano: 0n, netGramNano: net };
  }
  const breakdown = buildInvoiceGramBreakdown(
    invoice.amount_toman,invoice.service_fee_toman || 0,
    quote.reference_price_toman_micro,quote.locked_price_toman_micro,invoice.gram_amount_nano
  );
  for (const value of [breakdown.grossGramNano,breakdown.serviceFeeGramNano,breakdown.spreadFeeGramNano]) {
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("invoice_gram_amount_out_of_range");
  }
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE price_quotes SET gross_gram_amount_nano=?,service_fee_gram_nano=?,spread_fee_gram_nano=? " +
      "WHERE id=? AND gross_gram_amount_nano=0"
    ).bind(Number(breakdown.grossGramNano),Number(breakdown.serviceFeeGramNano),Number(breakdown.spreadFeeGramNano),invoice.price_quote_id),
    env.DB.prepare(
      "UPDATE invoices SET gross_gram_amount_nano=?,service_fee_gram_nano=?,spread_fee_gram_nano=? " +
      "WHERE id=? AND gross_gram_amount_nano=0"
    ).bind(Number(breakdown.grossGramNano),Number(breakdown.serviceFeeGramNano),Number(breakdown.spreadFeeGramNano),invoice.id)
  ]);
  return breakdown;
}
function safeWalletView(row) {
  if (!row) return null;
  return {
    id: row.id,
    address: row.address,
    label: row.label,
    memo: row.memo,
    is_default: Boolean(row.is_default),
    status: row.status,
    verified_at: row.verified_at,
    created_at: row.created_at
  };
}
async function merchantWalletList(request, env) {
  const context = await merchantContext(request, env, "wallets:read");
  if (context.response) return context.response;
  const result = await env.DB.prepare(
    "SELECT id,address,label,memo,is_default,status,verified_at,created_at FROM merchant_wallets " +
    "WHERE merchant_id=? AND asset_symbol='GRAM' AND network_code='TON' ORDER BY is_default DESC,created_at DESC"
  ).bind(context.merchant.merchant_id).all();
  return json({ ok: true, wallets: (result.results || []).map(safeWalletView) });
}
async function createMerchantWallet(request, env) {
  const context = await merchantContext(request, env, "wallets:write");
  if (context.response) return context.response;
  if (!context.apiKey && !["owner", "admin"].includes(context.merchant.member_role)) {
    return json({ ok: false, error: "wallet_manage_permission_required" }, 403);
  }
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "invalid_json" }, 400); }
  let address, memo, label;
  try {
    address = normalizeTonWalletAddress(body?.address);
    memo = normalizeTonMemo(body?.memo);
    label = normalizeWalletLabel(body?.label);
  } catch (error) {
    return json({ ok: false, error: String(error?.message || "invalid_wallet_data") }, 400);
  }
  const existing = await env.DB.prepare(
    "SELECT id,address,label,memo,is_default,status,verified_at,created_at FROM merchant_wallets " +
    "WHERE merchant_id=? AND network_code='TON' AND address=? LIMIT 1"
  ).bind(context.merchant.merchant_id,address).first();
  let walletId;
  let duplicate = false;
  if (existing) {
    walletId = existing.id;
    duplicate = true;
    if (existing.status === "disabled") {
      const activeCount = await env.DB.prepare("SELECT COUNT(*) AS n FROM merchant_wallets WHERE merchant_id=? AND status!='disabled'")
        .bind(context.merchant.merchant_id).first();
      if (Number(activeCount?.n || 0) === 0) {
        await env.DB.prepare("UPDATE merchant_wallets SET is_default=0 WHERE merchant_id=?").bind(context.merchant.merchant_id).run();
      }
      await env.DB.prepare(
        "UPDATE merchant_wallets SET label=?,memo=?,status='pending',verified_at=NULL,is_default=CASE WHEN ?=0 THEN 1 ELSE 0 END WHERE id=? AND merchant_id=?"
      ).bind(label,memo,Number(activeCount?.n || 0),walletId,context.merchant.merchant_id).run();
    } else {
      await env.DB.prepare(
        "UPDATE merchant_wallets SET label=?,memo=? WHERE id=? AND merchant_id=?"
      ).bind(label,memo,walletId,context.merchant.merchant_id).run();
    }
  } else {
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM merchant_wallets WHERE merchant_id=? AND status!='disabled'")
      .bind(context.merchant.merchant_id).first();
    if (Number(count?.n || 0) >= 10) return json({ ok: false, error: "wallet_limit_reached" }, 409);
    walletId = crypto.randomUUID();
    const isFirstWallet = Number(count?.n || 0) === 0;
    if (isFirstWallet) {
      await env.DB.prepare("UPDATE merchant_wallets SET is_default=0 WHERE merchant_id=?").bind(context.merchant.merchant_id).run();
    }
    await env.DB.prepare(
      "INSERT INTO merchant_wallets(id,merchant_id,asset_symbol,network_code,address,label,memo,is_default,status) " +
      "VALUES(?,?,'GRAM','TON',?,?,?,?,'pending')"
    ).bind(walletId,context.merchant.merchant_id,address,label,memo,isFirstWallet ? 1 : 0).run();
  }
  const wallet = await env.DB.prepare(
    "SELECT id,address,label,memo,is_default,status,verified_at,created_at FROM merchant_wallets WHERE id=? LIMIT 1"
  ).bind(walletId).first();
  await env.DB.prepare(
    "INSERT INTO audit_logs(id,actor_user_id,action,resource_type,resource_id,metadata_json) VALUES(?,?,?,?,?,?)"
  ).bind(crypto.randomUUID(),context.user.id,"merchant_wallet_"+(existing?.status === "disabled" ? "resubmitted" : duplicate ? "updated" : "registered"),"merchant_wallet",walletId,
    JSON.stringify({merchant_id:context.merchant.merchant_id,address_hash:await sha256(address),memo_present:Boolean(memo)})).run();
  return json({ ok: true, duplicate, wallet: safeWalletView(wallet) }, existing ? 200 : 201);
}
async function publicInvoiceDetails(env, token) {
  const selectSql =
    "SELECT i.id,i.merchant_id,i.price_quote_id,i.external_id,i.amount_toman,i.asset_symbol,i.network_code,i.gram_amount_nano,i.status,i.quote_expires_at," +
    "i.blupal_invoice_id,i.blupal_amount_irr,i.blupal_mode,i.blupal_status,i.blupal_last_checked_at,i.blupal_transaction_id,i.paid_at,i.payment_provider_error," +
    "i.blupal_card_number,i.blupal_final_amount_irr,i.payout_wallet_address,i.payout_wallet_memo,i.created_at," +
    "mp.tx_hash AS payout_tx_hash,mp.created_at AS payout_confirmed_at,m.display_name AS merchant_name " +
    "FROM invoices i JOIN merchants m ON m.id=i.merchant_id LEFT JOIN manual_payouts mp ON mp.invoice_id=i.id " +
    "WHERE i.public_token=? AND i.payment_provider='blupal' LIMIT 1";
  let invoice = await env.DB.prepare(selectSql).bind(token).first();
  if (!invoice) return json({ ok: false, error: "invoice_not_found" }, 404);

  // Recover a provider-created invoice whose POST response was rejected only
  // because its final amount included a provider fee. Revalidate it with
  // BluPal's authenticated GET endpoint before making the card payable.
  const now = Date.now();
  const quoteStillValid = invoice.quote_expires_at && Date.parse(invoice.quote_expires_at) > now;
  const recoverableCreate = invoice.status === "under_review" &&
    String(invoice.payment_provider_error || "").startsWith("blupal_invalid_invoice_create_response") &&
    /^\d{1,20}$/.test(String(invoice.blupal_invoice_id || "")) &&
    /^\d{16}$/.test(String(invoice.blupal_card_number || "")) &&
    Number(invoice.blupal_amount_irr) === Number(invoice.amount_toman) * 10 &&
    quoteStillValid && !invoice.paid_at && !invoice.blupal_transaction_id;
  if (recoverableCreate) {
    const checkedAt = new Date(now).toISOString();
    const retryBefore = new Date(now - 15000).toISOString();
    const claim = await env.DB.prepare(
      "UPDATE invoices SET blupal_last_checked_at=? WHERE id=? AND status='under_review' " +
      "AND payment_provider_error LIKE 'blupal_invalid_invoice_create_response%' " +
      "AND blupal_invoice_id=? AND paid_at IS NULL AND blupal_transaction_id IS NULL " +
      "AND quote_expires_at>? AND (blupal_last_checked_at IS NULL OR blupal_last_checked_at<=?)"
    ).bind(checkedAt,invoice.id,invoice.blupal_invoice_id,checkedAt,retryBefore).run();
    if (Number(claim.meta?.changes || 0) > 0) {
      try {
        const providerStatus = await getBlupalInvoice(env, invoice.blupal_invoice_id);
        await reconcileBlupalInvoice(env, { ...invoice, blupal_last_checked_at: checkedAt }, providerStatus);
      } catch (error) {
        console.warn("GRAM_PAY_PUBLIC_INVOICE_RECOVERY_RETRY", invoice.id,
          String(error?.code || error?.message || "provider_status_unavailable").slice(0, 100));
      }
      invoice = await env.DB.prepare(selectSql).bind(token).first();
    }
  }

  const quoteExpired = invoice.quote_expires_at && Date.parse(invoice.quote_expires_at) <= Date.now();
  let status = "unavailable";
  if (invoice.status === "waiting_for_bank") status = quoteExpired ? "expired" : "pending";
  else if (["bank_confirmed","asset_acquired","credited","batched","payout_pending","completed"].includes(invoice.status)) status = "paid";
  else if (invoice.status === "under_review") status = "review";
  else if (invoice.status === "expired") status = "expired";
  else if (invoice.status === "cancelled") status = "cancelled";
  const paymentAvailable = status === "pending" && Boolean(invoice.blupal_card_number) &&
    Number.isSafeInteger(Number(invoice.blupal_final_amount_irr)) && Number(invoice.blupal_final_amount_irr) > 0;
  if (status === "pending" && !paymentAvailable) status = "review";
  return json({
    ok: true,
    invoice: {
      merchant_name: invoice.merchant_name,
      card_holder_name: paymentAvailable ? (String(env.BLUPAL_CARD_HOLDER_NAME || "").trim() || null) : null,
      external_id: invoice.external_id,
      amount_toman: invoice.amount_toman,
      asset_symbol: invoice.asset_symbol,
      network_code: invoice.network_code,
      gram_amount_nano: invoice.gram_amount_nano,
      status,
      gram_delivery_status: invoice.status === "completed" ? "sent" : invoice.status === "bank_confirmed" ? "manual_pending" : "not_paid",
      payout_tx_hash: invoice.payout_tx_hash || null,
      payout_confirmed_at: invoice.payout_confirmed_at || null,
      payment_available: paymentAvailable,
      card_number: paymentAvailable ? invoice.blupal_card_number : null,
      final_amount_irr: paymentAvailable ? invoice.blupal_final_amount_irr : null,
      created_at: invoice.created_at
    }
  }, 200, { "cache-control": "no-store" });
}
async function adminWalletList(request, env) {
  const auth = await adminOnly(request, env);
  if (auth.response) return auth.response;
  const result = await env.DB.prepare(
    "SELECT w.id,w.address,w.label,w.memo,w.is_default,w.status,w.verified_at,w.created_at,m.display_name AS merchant_name " +
    "FROM merchant_wallets w JOIN merchants m ON m.id=w.merchant_id " +
    "ORDER BY CASE w.status WHEN 'pending' THEN 0 WHEN 'verified' THEN 1 ELSE 2 END,w.created_at DESC LIMIT 200"
  ).all();
  return json({ ok: true, wallets: result.results || [] });
}
async function adminReviewWallet(request, env, walletId, action) {
  const auth = await adminOnly(request, env);
  if (auth.response) return auth.response;
  const wallet = await env.DB.prepare("SELECT id,status FROM merchant_wallets WHERE id=? LIMIT 1").bind(walletId).first();
  if (!wallet) return json({ ok: false, error: "wallet_not_found" }, 404);
  if (action === "verify" && wallet.status !== "pending") return json({ ok: false, error: "wallet_not_pending" }, 409);
  const now = new Date().toISOString();
  if (action === "verify") {
    await env.DB.prepare("UPDATE merchant_wallets SET status='verified',verified_at=? WHERE id=? AND status='pending'").bind(now,walletId).run();
  } else {
    await env.DB.prepare("UPDATE merchant_wallets SET status='disabled',verified_at=NULL WHERE id=?").bind(walletId).run();
  }
  await env.DB.prepare(
    "INSERT INTO audit_logs(id,actor_user_id,action,resource_type,resource_id,metadata_json) VALUES(?,?,?,?,?,?)"
  ).bind(crypto.randomUUID(),auth.user.id,"merchant_wallet_"+(action === "verify" ? "verified" : "disabled"),"merchant_wallet",walletId,"{}").run();
  const updated = await env.DB.prepare(
    "SELECT id,address,label,memo,is_default,status,verified_at,created_at FROM merchant_wallets WHERE id=? LIMIT 1"
  ).bind(walletId).first();
  return json({ ok: true, wallet: safeWalletView(updated) });
}

function safeInvoiceView(row) {
  if (!row) return null;
  return {
    id: row.id,
    external_id: row.external_id,
    amount_toman: row.amount_toman,
    service_fee_toman: row.service_fee_toman,
    asset_symbol: row.asset_symbol,
    network_code: row.network_code,
    gram_amount_nano: row.gram_amount_nano,
    gross_gram_amount_nano: Number(row.gross_gram_amount_nano || 0) > 0 ? row.gross_gram_amount_nano : row.gram_amount_nano,
    service_fee_gram_nano: row.service_fee_gram_nano || 0,
    spread_fee_gram_nano: row.spread_fee_gram_nano || 0,
    payout_gram_amount_nano: row.payout_gram_amount_nano ?? null,
    exchange_fee_gram_nano: row.exchange_fee_gram_nano || 0,
    withdrawal_fee_gram_nano: row.withdrawal_fee_gram_nano || 0,
    network_fee_gram_nano: row.network_fee_gram_nano || 0,
    fiat_payment_fee_gram_nano: row.fiat_payment_fee_gram_nano || 0,
    network_fee_ton_nano: row.network_fee_ton_nano || 0,
    other_fee_gram_nano: row.other_fee_gram_nano || 0,
    status: row.status,
    expires_at: row.expires_at,
    quote_expires_at: row.quote_expires_at,
    checkout_token: row.public_token,
    can_refresh: Boolean(row.blupal_invoice_id),
    card_number: row.blupal_card_number,
    final_amount_irr: row.blupal_final_amount_irr,
    payout_wallet_address: row.payout_wallet_address || null,
    payout_wallet_memo: row.payout_wallet_memo || null,
    payout_tx_hash: row.payout_tx_hash || null,
    payout_confirmed_at: row.payout_confirmed_at || null,
    paid_at: row.paid_at,
    created_at: row.created_at
  };
}
function invoiceViewForRequest(row, request) {
  const view = safeInvoiceView(row);
  if (view?.checkout_token) {
    view.checkout_url = new URL("/pay/" + view.checkout_token, request.url).toString();
  }
  return view;
}
async function merchantContext(request, env, requiredScope = null) {
  const sessionUser = await getSessionUser(request, env);
  if (sessionUser) {
    if (sessionUser.role !== "merchant") return { response: json({ ok: false, error: "merchant_access_required" }, 403) };
    const membership = await env.DB.prepare(
      "SELECT m.id AS merchant_id,m.display_name,m.status AS merchant_status,m.default_fee_ppm,m.default_spread_ppm,m.min_invoice_toman,m.max_invoice_toman,mm.member_role " +
      "FROM merchant_memberships mm JOIN merchants m ON m.id=mm.merchant_id " +
      "WHERE mm.user_id=? AND mm.status='active' AND m.status='active' LIMIT 1"
    ).bind(sessionUser.id).first();
    if (!membership) return { response: json({ ok: false, error: "active_merchant_membership_required" }, 403) };
    return { user: sessionUser, merchant: membership, apiKey: false };
  }

  const authorization = String(request.headers.get("Authorization") || "");
  const bearer = authorization.match(/^Bearer\s+(.+)$/i)?.[1] || "";
  const apiKey = String(request.headers.get("X-API-Key") || (bearer.startsWith("gp_live_") ? bearer : "")).trim();
  if (!/^gp_live_[a-f0-9]{64}$/.test(apiKey)) {
    return { response: json({ ok: false, error: "unauthorized" }, 401) };
  }
  const now = new Date().toISOString();
  const key = await env.DB.prepare(
    "SELECT k.id AS api_key_id,k.merchant_id,k.scopes_json,k.created_by_user_id," +
    "m.display_name,m.status AS merchant_status,m.default_fee_ppm,m.default_spread_ppm,m.min_invoice_toman,m.max_invoice_toman," +
    "mm.member_role,u.telegram_id,u.username,u.first_name,u.last_name,u.language_code,u.role,u.status AS user_status " +
    "FROM api_keys k JOIN merchants m ON m.id=k.merchant_id " +
    "JOIN merchant_memberships mm ON mm.merchant_id=k.merchant_id AND mm.user_id=k.created_by_user_id " +
    "JOIN app_users u ON u.id=k.created_by_user_id " +
    "WHERE k.key_hash=? AND k.revoked_at IS NULL AND (k.expires_at IS NULL OR k.expires_at>?) " +
    "AND m.status='active' AND mm.status='active' AND u.status='active' LIMIT 1"
  ).bind(await sha256(apiKey), now).first();
  if (!key) return { response: json({ ok: false, error: "invalid_or_expired_api_key" }, 401) };
  let scopes = [];
  try { scopes = JSON.parse(key.scopes_json || "[]"); } catch {}
  if (!Array.isArray(scopes)) scopes = [];
  if (requiredScope && !scopes.includes(requiredScope)) {
    return { response: json({ ok: false, error: "api_key_scope_forbidden", required_scope: requiredScope }, 403) };
  }
  await env.DB.prepare("UPDATE api_keys SET last_used_at=? WHERE id=? AND revoked_at IS NULL")
    .bind(now, key.api_key_id).run();
  const user = {
    id: key.created_by_user_id,
    telegram_id: key.telegram_id,
    username: key.username,
    first_name: key.first_name,
    last_name: key.last_name,
    language_code: key.language_code,
    role: key.role,
    status: key.user_status
  };
  return {
    user,
    apiKey: true,
    scopes,
    merchant: {
      merchant_id: key.merchant_id,
      display_name: key.display_name,
      merchant_status: key.merchant_status,
      default_fee_ppm: key.default_fee_ppm,
      default_spread_ppm: key.default_spread_ppm,
      min_invoice_toman: key.min_invoice_toman,
      max_invoice_toman: key.max_invoice_toman,
      member_role: key.member_role
    }
  };
}

async function merchantManageContext(request, env) {
  const context = await merchantContext(request, env);
  if (context.response) return context;
  if (context.apiKey) return { response: json({ ok: false, error: "interactive_session_required" }, 403) };
  if (!["owner", "admin"].includes(context.merchant.member_role)) {
    return { response: json({ ok: false, error: "merchant_owner_permission_required" }, 403) };
  }
  return context;
}

const MERCHANT_API_SCOPES = ["invoices:read", "invoices:create", "wallets:read", "wallets:write"];
const MERCHANT_WEBHOOK_EVENTS = ["invoice.created", "invoice.payment_confirmed", "invoice.payment_review", "invoice.expired", "invoice.gram_sent"];

async function merchantApiKeyList(request, env) {
  const context = await merchantManageContext(request, env);
  if (context.response) return context.response;
  const result = await env.DB.prepare(
    "SELECT id,label,key_prefix,scopes_json,last_used_at,expires_at,revoked_at,created_at " +
    "FROM api_keys WHERE merchant_id=? ORDER BY created_at DESC LIMIT 50"
  ).bind(context.merchant.merchant_id).all();
  return json({ ok: true, api_keys: result.results || [] });
}

async function createMerchantApiKey(request, env) {
  const context = await merchantManageContext(request, env);
  if (context.response) return context.response;
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "invalid_json" }, 400); }
  const label = String(body?.label || "").trim().slice(0, 60);
  if (label.length < 2) return json({ ok: false, error: "api_key_label_required" }, 400);
  const scopes = Array.isArray(body?.scopes) ? Array.from(new Set(body.scopes.map(x => String(x)))) : ["invoices:read", "invoices:create"];
  if (!scopes.length || scopes.some(scope => !MERCHANT_API_SCOPES.includes(scope))) {
    return json({ ok: false, error: "invalid_api_key_scopes" }, 400);
  }
  const expiresInDays = Number(body?.expires_in_days ?? 90);
  if (!Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 365) {
    return json({ ok: false, error: "invalid_api_key_expiry" }, 400);
  }
  const now = new Date().toISOString();
  const count = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM api_keys WHERE merchant_id=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?)"
  ).bind(context.merchant.merchant_id, now).first();
  if (Number(count?.n || 0) >= 10) return json({ ok: false, error: "api_key_limit_reached" }, 409);
  const secret = "gp_live_" + newToken();
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + expiresInDays * 86400000).toISOString();
  const prefix = secret.slice(0, 16);
  await env.DB.prepare(
    "INSERT INTO api_keys(id,merchant_id,label,key_prefix,key_hash,scopes_json,created_by_user_id,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)"
  ).bind(id, context.merchant.merchant_id, label, prefix, await sha256(secret), JSON.stringify(scopes), context.user.id, expiresAt, now).run();
  await env.DB.prepare(
    "INSERT INTO audit_logs(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,?,?,?,?,?)"
  ).bind(crypto.randomUUID(), context.user.id, "merchant_api_key_created", "api_key", id, JSON.stringify({ label, scopes, key_prefix: prefix, expires_at: expiresAt }), now).run();
  return json({ ok: true, api_key: { id, label, key_prefix: prefix, scopes, expires_at: expiresAt, created_at: now }, secret }, 201);
}

async function revokeMerchantApiKey(request, env, keyId) {
  const context = await merchantManageContext(request, env);
  if (context.response) return context.response;
  const now = new Date().toISOString();
  const result = await env.DB.prepare(
    "UPDATE api_keys SET revoked_at=? WHERE id=? AND merchant_id=? AND revoked_at IS NULL"
  ).bind(now, keyId, context.merchant.merchant_id).run();
  if (!result.meta || result.meta.changes === 0) return json({ ok: false, error: "api_key_not_found_or_revoked" }, 404);
  await env.DB.prepare(
    "INSERT INTO audit_logs(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,?,?,?,?,?)"
  ).bind(crypto.randomUUID(), context.user.id, "merchant_api_key_revoked", "api_key", keyId, "{}", now).run();
  return json({ ok: true, revoked_at: now });
}

async function encryptWebhookSecret(env, secret) {
  const key = await integrationConfigCryptoKey(env, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(secret));
  return JSON.stringify({ version: 1, iv: integrationBase64Encode(iv), ciphertext: integrationBase64Encode(new Uint8Array(encrypted)) });
}

async function decryptWebhookSecret(env, envelopeValue) {
  const envelope = JSON.parse(String(envelopeValue || "{}"));
  if (!envelope || envelope.version !== 1 || !envelope.iv || !envelope.ciphertext) throw new Error("webhook_secret_envelope_invalid");
  const key = await integrationConfigCryptoKey(env, ["decrypt"]);
  const clear = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: integrationBase64Decode(envelope.iv) },
    key,
    integrationBase64Decode(envelope.ciphertext)
  );
  return new TextDecoder().decode(clear);
}

function normalizeWebhookUrl(value) {
  const raw = String(value || "").trim();
  if (!raw || raw.length > 2048) throw new Error("invalid_webhook_url");
  let url;
  try { url = new URL(raw); } catch { throw new Error("invalid_webhook_url"); }
  const host = url.hostname.toLowerCase();
  const isIpv4Literal = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
  if (url.protocol !== "https:" || url.username || url.password || url.hash ||
      (url.port && url.port !== "443") || isIpv4Literal || host.includes(":") ||
      host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      host.endsWith(".internal") || host.endsWith(".test") || !/^[a-z0-9.-]+$/.test(host)) {
    throw new Error("invalid_webhook_url");
  }
  return url.toString();
}

async function merchantWebhookList(request, env) {
  const context = await merchantManageContext(request, env);
  if (context.response) return context.response;
  const result = await env.DB.prepare(
    "SELECT e.id,e.label,e.url,e.events_json,e.is_active,e.created_at,e.updated_at," +
    "COUNT(d.id) AS delivery_count,SUM(CASE WHEN d.status='delivered' THEN 1 ELSE 0 END) AS delivered_count " +
    "FROM webhook_endpoints e LEFT JOIN webhook_deliveries d ON d.endpoint_id=e.id " +
    "WHERE e.merchant_id=? GROUP BY e.id ORDER BY e.created_at DESC LIMIT 50"
  ).bind(context.merchant.merchant_id).all();
  return json({ ok: true, webhooks: result.results || [] });
}

async function createMerchantWebhook(request, env) {
  const context = await merchantManageContext(request, env);
  if (context.response) return context.response;
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "invalid_json" }, 400); }
  const label = String(body?.label || "").trim().slice(0, 80);
  if (label.length < 2) return json({ ok: false, error: "webhook_label_required" }, 400);
  let url;
  try { url = normalizeWebhookUrl(body?.url); } catch { return json({ ok: false, error: "invalid_webhook_url" }, 400); }
  const events = Array.isArray(body?.events) ? Array.from(new Set(body.events.map(x => String(x)))) : [];
  if (!events.length || events.some(event => !MERCHANT_WEBHOOK_EVENTS.includes(event))) {
    return json({ ok: false, error: "invalid_webhook_events", allowed_events: MERCHANT_WEBHOOK_EVENTS }, 400);
  }
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM webhook_endpoints WHERE merchant_id=? AND is_active=1")
    .bind(context.merchant.merchant_id).first();
  if (Number(count?.n || 0) >= 10) return json({ ok: false, error: "webhook_limit_reached" }, 409);
  const id = crypto.randomUUID();
  const secret = "whsec_" + newToken();
  const now = new Date().toISOString();
  await env.DB.prepare(
    "INSERT INTO webhook_endpoints(id,merchant_id,url,secret_hash,events_json,is_active,label,secret_ciphertext,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?,?,?)"
  ).bind(id, context.merchant.merchant_id, url, await sha256(secret), JSON.stringify(events), label, await encryptWebhookSecret(env, secret), now, now).run();
  await env.DB.prepare(
    "INSERT INTO audit_logs(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,?,?,?,?,?)"
  ).bind(crypto.randomUUID(), context.user.id, "merchant_webhook_created", "webhook_endpoint", id, JSON.stringify({ label, url, events }), now).run();
  return json({ ok: true, webhook: { id, label, url, events, is_active: true, created_at: now }, secret }, 201);
}

async function rotateMerchantWebhookSecret(request, env, endpointId) {
  const context = await merchantManageContext(request, env);
  if (context.response) return context.response;
  const endpoint = await env.DB.prepare(
    "SELECT id FROM webhook_endpoints WHERE id=? AND merchant_id=? AND is_active=1 LIMIT 1"
  ).bind(endpointId, context.merchant.merchant_id).first();
  if (!endpoint) return json({ ok: false, error: "webhook_not_found" }, 404);
  const secret = "whsec_" + newToken();
  const now = new Date().toISOString();
  await env.DB.prepare(
    "UPDATE webhook_endpoints SET secret_hash=?,secret_ciphertext=?,updated_at=? WHERE id=? AND merchant_id=?"
  ).bind(await sha256(secret), await encryptWebhookSecret(env, secret), now, endpointId, context.merchant.merchant_id).run();
  await env.DB.prepare(
    "INSERT INTO audit_logs(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,?,?,?,?,?)"
  ).bind(crypto.randomUUID(), context.user.id, "merchant_webhook_secret_rotated", "webhook_endpoint", endpointId, "{}", now).run();
  return json({ ok: true, secret, rotated_at: now });
}

async function disableMerchantWebhook(request, env, endpointId) {
  const context = await merchantManageContext(request, env);
  if (context.response) return context.response;
  const now = new Date().toISOString();
  const result = await env.DB.prepare(
    "UPDATE webhook_endpoints SET is_active=0,updated_at=? WHERE id=? AND merchant_id=? AND is_active=1"
  ).bind(now, endpointId, context.merchant.merchant_id).run();
  if (!result.meta || result.meta.changes === 0) return json({ ok: false, error: "webhook_not_found_or_disabled" }, 404);
  await env.DB.prepare(
    "INSERT INTO audit_logs(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,?,?,?,?,?)"
  ).bind(crypto.randomUUID(), context.user.id, "merchant_webhook_disabled", "webhook_endpoint", endpointId, "{}", now).run();
  return json({ ok: true, disabled_at: now });
}

async function merchantWebhookDeliveries(request, env, endpointId) {
  const context = await merchantManageContext(request, env);
  if (context.response) return context.response;
  const endpoint = await env.DB.prepare(
    "SELECT id FROM webhook_endpoints WHERE id=? AND merchant_id=? LIMIT 1"
  ).bind(endpointId, context.merchant.merchant_id).first();
  if (!endpoint) return json({ ok: false, error: "webhook_not_found" }, 404);
  const result = await env.DB.prepare(
    "SELECT id,event_type,event_id,status,attempts,next_attempt_at,last_response_code,last_error,created_at,delivered_at " +
    "FROM webhook_deliveries WHERE endpoint_id=? ORDER BY created_at DESC LIMIT 50"
  ).bind(endpointId).all();
  return json({ ok: true, deliveries: result.results || [] });
}

async function queueMerchantWebhookEvent(env, merchantId, eventType, data) {
  if (!MERCHANT_WEBHOOK_EVENTS.includes(eventType)) return;
  const endpoints = await env.DB.prepare(
    "SELECT id,events_json FROM webhook_endpoints WHERE merchant_id=? AND is_active=1"
  ).bind(merchantId).all();
  const eventId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const payload = JSON.stringify({ id: eventId, type: eventType, created_at: createdAt, data });
  for (const endpoint of endpoints.results || []) {
    let events = [];
    try { events = JSON.parse(endpoint.events_json || "[]"); } catch {}
    if (!Array.isArray(events) || !events.includes(eventType)) continue;
    await env.DB.prepare(
      "INSERT OR IGNORE INTO webhook_deliveries(id,merchant_id,endpoint_id,event_type,event_id,payload_json,status,attempts,created_at) " +
      "VALUES(?,?,?,?,?,?,'queued',0,?)"
    ).bind(crypto.randomUUID(), merchantId, endpoint.id, eventType, eventId, payload, createdAt).run();
  }
}

async function processWebhookDeliveries(env) {
  const now = new Date().toISOString();
  const due = await env.DB.prepare(
    "SELECT d.id,d.endpoint_id,d.event_type,d.event_id,d.payload_json,d.attempts,e.url,e.secret_ciphertext " +
    "FROM webhook_deliveries d JOIN webhook_endpoints e ON e.id=d.endpoint_id " +
    "WHERE e.is_active=1 AND d.status IN ('queued','failed') AND d.attempts<8 " +
    "AND (d.next_attempt_at IS NULL OR d.next_attempt_at<=?) ORDER BY d.created_at ASC LIMIT 20"
  ).bind(now).all();
  for (const delivery of due.results || []) {
    const attempt = Number(delivery.attempts || 0) + 1;
    const claim = await env.DB.prepare(
      "UPDATE webhook_deliveries SET status='delivering',attempts=? WHERE id=? AND status IN ('queued','failed') AND attempts=?"
    ).bind(attempt, delivery.id, Number(delivery.attempts || 0)).run();
    if (claim.meta && claim.meta.changes === 0) continue;
    let responseCode = null;
    let errorCode = null;
    try {
      if (!delivery.secret_ciphertext) throw new Error("webhook_secret_unavailable");
      const secret = await decryptWebhookSecret(env, delivery.secret_ciphertext);
      const timestamp = String(Math.floor(Date.now() / 1000));
      const body = delivery.payload_json;
      const signature = hex(await hmac(new TextEncoder().encode(secret), new TextEncoder().encode(timestamp + "." + body)));
      const response = await fetch(delivery.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "X-GRAM-PAY-Event": delivery.event_type,
          "X-GRAM-PAY-Delivery": delivery.event_id,
          "X-GRAM-PAY-Timestamp": timestamp,
          "X-GRAM-PAY-Signature": "sha256=" + signature
        },
        body,
        redirect: "error",
        signal: AbortSignal.timeout(10000)
      });
      responseCode = response.status;
      if (!response.ok) throw new Error("webhook_http_" + response.status);
      await env.DB.prepare(
        "UPDATE webhook_deliveries SET status='delivered',delivered_at=?,last_response_code=?,last_error=NULL,next_attempt_at=NULL WHERE id=?"
      ).bind(new Date().toISOString(), responseCode, delivery.id).run();
    } catch (error) {
      errorCode = String(error?.message || "webhook_delivery_failed").replace(/[^a-zA-Z0-9_:\-]/g, "").slice(0, 120);
      const delayMs = Math.min(3600000, 30000 * (2 ** Math.max(0, attempt - 1)));
      const nextAttemptAt = attempt < 8 ? new Date(Date.now() + delayMs).toISOString() : null;
      await env.DB.prepare(
        "UPDATE webhook_deliveries SET status='failed',last_response_code=?,last_error=?,next_attempt_at=? WHERE id=?"
      ).bind(responseCode, errorCode, nextAttemptAt, delivery.id).run();
    }
  }
}
async function merchantInvoiceList(request, env) {
  const context = await merchantContext(request, env, "invoices:read");
  if (context.response) return context.response;
  const result = await env.DB.prepare(
    "SELECT i.id,i.external_id,i.amount_toman,i.service_fee_toman,i.asset_symbol,i.network_code,i.gram_amount_nano,i.gross_gram_amount_nano,i.service_fee_gram_nano,i.spread_fee_gram_nano,i.status,i.expires_at,i.quote_expires_at,i.payment_provider," +
    "i.public_token,i.blupal_invoice_id,i.blupal_card_number,i.blupal_amount_irr,i.blupal_final_amount_irr,i.blupal_status,i.paid_at,i.blupal_confirmed_at,i.payout_wallet_address,i.payout_wallet_memo,mp.tx_hash AS payout_tx_hash,mp.created_at AS payout_confirmed_at,mp.gram_amount_nano AS payout_gram_amount_nano,mp.exchange_fee_gram_nano,mp.withdrawal_fee_gram_nano,mp.network_fee_gram_nano,mp.fiat_payment_fee_gram_nano,mp.network_fee_ton_nano,mp.other_fee_gram_nano,i.created_at " +
    "FROM invoices i LEFT JOIN manual_payouts mp ON mp.invoice_id=i.id WHERE i.merchant_id=? ORDER BY i.created_at DESC LIMIT 100"
  ).bind(context.merchant.merchant_id).all();
  const readiness = integrationReadiness(env);
  const wallet = await env.DB.prepare("SELECT id FROM merchant_wallets WHERE merchant_id=? AND asset_symbol='GRAM' AND network_code='TON' AND status='verified' ORDER BY is_default DESC,verified_at DESC,created_at DESC LIMIT 1")
    .bind(context.merchant.merchant_id).first();
  return json({
    ok: true,
    invoices: (result.results || []).map(row => invoiceViewForRequest(row, request)),
    payout_wallet_ready: Boolean(wallet),
    can_create_invoices: readiness.can_create_invoices,
    payment_available: readiness.can_create_invoices && Boolean(wallet),
    settlement_mode: "manual"
  });
}
async function merchantBalance(request, env) {
  const context = await merchantContext(request, env, "invoices:read");
  if (context.response) return context.response;
  const paidInvoices = await env.DB.prepare(
    "SELECT i.gram_amount_nano,i.gross_gram_amount_nano,i.service_fee_gram_nano,i.spread_fee_gram_nano," +
    "i.amount_toman,i.service_fee_toman,pq.reference_price_toman_micro,pq.locked_price_toman_micro " +
    "FROM invoices i LEFT JOIN price_quotes pq ON pq.id=i.price_quote_id " +
    "WHERE i.merchant_id=? AND i.status IN ('bank_confirmed','asset_acquired','credited','batched','payout_pending','completed')"
  ).bind(context.merchant.merchant_id).all();
  let grossGram = 0n, serviceFeeGram = 0n, spreadFeeGram = 0n, merchantCreditGram = 0n;
  for (const invoice of paidInvoices.results || []) {
    const net = BigInt(invoice.gram_amount_nano || 0);
    let gross = BigInt(invoice.gross_gram_amount_nano || 0);
    let service = BigInt(invoice.service_fee_gram_nano || 0);
    let spread = BigInt(invoice.spread_fee_gram_nano || 0);
    if (gross <= 0n && invoice.reference_price_toman_micro && invoice.locked_price_toman_micro) {
      try {
        const calculated = buildInvoiceGramBreakdown(
          invoice.amount_toman,invoice.service_fee_toman || 0,
          invoice.reference_price_toman_micro,invoice.locked_price_toman_micro,net
        );
        gross = calculated.grossGramNano;
        service = calculated.serviceFeeGramNano;
        spread = calculated.spreadFeeGramNano;
      } catch {
        gross = net; service = 0n; spread = 0n;
      }
    }
    if (gross <= 0n) gross = net;
    grossGram += gross;
    serviceFeeGram += service;
    spreadFeeGram += spread;
    merchantCreditGram += net;
  }
  const payoutTotals = await env.DB.prepare(
    "SELECT CAST(COALESCE(SUM(exchange_fee_gram_nano),0) AS TEXT) AS exchange_fee_gram_nano," +
    "CAST(COALESCE(SUM(withdrawal_fee_gram_nano),0) AS TEXT) AS withdrawal_fee_gram_nano," +
    "CAST(COALESCE(SUM(network_fee_gram_nano),0) AS TEXT) AS network_fee_gram_nano," +
    "CAST(COALESCE(SUM(fiat_payment_fee_gram_nano),0) AS TEXT) AS fiat_payment_fee_gram_nano," +
    "CAST(COALESCE(SUM(network_fee_ton_nano),0) AS TEXT) AS network_fee_ton_nano," +
    "CAST(COALESCE(SUM(other_fee_gram_nano),0) AS TEXT) AS other_fee_gram_nano," +
    "CAST(COALESCE(SUM(gram_amount_nano),0) AS TEXT) AS settled_gram_nano " +
    "FROM manual_payouts WHERE merchant_id=?"
  ).bind(context.merchant.merchant_id).first();
  const account = await env.DB.prepare("SELECT id FROM ledger_accounts WHERE account_code=? LIMIT 1")
    .bind("merchant_gram_available_" + context.merchant.merchant_id).first();
  let balanceNano = "0";
  if (account) {
    const balance = await env.DB.prepare(
      "SELECT CAST(COALESCE(SUM(le.amount_minor),0) AS TEXT) AS balance_nano " +
      "FROM ledger_entries le JOIN ledger_transactions lt ON lt.id=le.ledger_transaction_id " +
      "WHERE le.ledger_account_id=? AND le.asset_code='GRAM' AND lt.status='posted'"
    ).bind(account.id).first();
    balanceNano = String(balance?.balance_nano || "0");
  }
  const pending = await env.DB.prepare(
    "SELECT COUNT(*) AS pending_count,CAST(COALESCE(SUM(i.gram_amount_nano),0) AS TEXT) AS pending_gram_nano " +
    "FROM invoices i LEFT JOIN manual_payouts mp ON mp.invoice_id=i.id " +
    "WHERE i.merchant_id=? AND i.status='bank_confirmed' AND mp.invoice_id IS NULL"
  ).bind(context.merchant.merchant_id).first();
  const exchangeFee = BigInt(payoutTotals?.exchange_fee_gram_nano || 0);
  const withdrawalFee = BigInt(payoutTotals?.withdrawal_fee_gram_nano || 0);
  const networkFee = BigInt(payoutTotals?.network_fee_gram_nano || 0);
  const fiatPaymentFee = BigInt(payoutTotals?.fiat_payment_fee_gram_nano || 0);
  const otherFee = BigInt(payoutTotals?.other_fee_gram_nano || 0);
  return json({
    ok: true,
    balance: {
      gross_gram_nano: grossGram.toString(),
      service_fee_gram_nano: serviceFeeGram.toString(),
      spread_fee_gram_nano: spreadFeeGram.toString(),
      platform_fee_gram_nano: (serviceFeeGram + spreadFeeGram).toString(),
      merchant_credit_gram_nano: merchantCreditGram.toString(),
      exchange_fee_gram_nano: exchangeFee.toString(),
      withdrawal_fee_gram_nano: withdrawalFee.toString(),
      network_fee_gram_nano: networkFee.toString(),
      fiat_payment_fee_gram_nano: fiatPaymentFee.toString(),
      network_fee_ton_nano: String(payoutTotals?.network_fee_ton_nano || "0"),
      other_fee_gram_nano: otherFee.toString(),
      total_operational_fee_gram_nano: (exchangeFee + withdrawalFee + networkFee + fiatPaymentFee + otherFee).toString(),
      settled_gram_nano: String(payoutTotals?.settled_gram_nano || "0"),
      net_balance_gram_nano: balanceNano,
      pending_settlement_count: Number(pending?.pending_count || 0),
      pending_settlement_gram_nano: String(pending?.pending_gram_nano || "0")
    },
    fee_config: {
      service_fee_ppm: Number(context.merchant.default_fee_ppm || 0),
      spread_ppm: Number(context.merchant.default_spread_ppm || 0)
    },
    settlement_mode: "manual"
  });
}
async function merchantInvoiceDetails(request, env, invoiceId) {
  const context = await merchantContext(request, env, "invoices:read");
  if (context.response) return context.response;
  const invoice = await env.DB.prepare(
    "SELECT i.id,i.external_id,i.amount_toman,i.service_fee_toman,i.asset_symbol,i.network_code,i.gram_amount_nano,i.gross_gram_amount_nano,i.service_fee_gram_nano,i.spread_fee_gram_nano,i.status,i.expires_at,i.quote_expires_at," +
    "i.public_token,i.blupal_invoice_id,i.blupal_card_number,i.blupal_final_amount_irr,i.paid_at,i.created_at,i.payout_wallet_address,i.payout_wallet_memo," +
    "mp.tx_hash AS payout_tx_hash,mp.created_at AS payout_confirmed_at,mp.gram_amount_nano AS payout_gram_amount_nano,mp.exchange_fee_gram_nano,mp.withdrawal_fee_gram_nano,mp.network_fee_gram_nano,mp.fiat_payment_fee_gram_nano,mp.network_fee_ton_nano,mp.other_fee_gram_nano " +
    "FROM invoices i LEFT JOIN manual_payouts mp ON mp.invoice_id=i.id WHERE i.id=? AND i.merchant_id=? LIMIT 1"
  ).bind(invoiceId, context.merchant.merchant_id).first();
  if (!invoice) return json({ ok: false, error: "invoice_not_found" }, 404);
  return json({ ok: true, invoice: invoiceViewForRequest(invoice, request) });
}
async function createMerchantInvoice(request, env) {
  const context = await merchantContext(request, env, "invoices:create");
  if (context.response) return context.response;
  if (!context.apiKey && !["owner", "admin", "finance"].includes(context.merchant.member_role)) {
    return json({ ok: false, error: "invoice_create_permission_required" }, 403);
  }
  const readiness = integrationReadiness(env);
  if (!readiness.can_create_invoices) {
    return json({ ok: false, error: "blupal_invoice_creation_not_ready", missing: readiness.missing.filter((item) => ["blupal_live_api_key","blupal_live_payments_switch","bitpin_market_api_base","bitpin_market_symbol"].includes(item)) }, 503);
  }
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "invalid_json" }, 400); }
  const amountToman = Number(body?.amount_toman);
  const externalIdValue = body?.external_id ?? body?.order_id;
  const externalId = externalIdValue == null || externalIdValue === "" ? null : String(externalIdValue).trim();
  const idempotencyKey = String(request.headers.get("Idempotency-Key") || body?.idempotency_key || externalId || "").trim();
  if (!Number.isSafeInteger(amountToman) || amountToman <= 0) return json({ ok: false, error: "invalid_amount_toman" }, 400);
  if (!/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)) return json({ ok: false, error: "valid_idempotency_key_required" }, 400);
  if (externalId && (externalId.length > 100 || !/^[A-Za-z0-9._:-]+$/.test(externalId))) return json({ ok: false, error: "invalid_external_id" }, 400);
  const minAmount = Math.max(10000, Number(context.merchant.min_invoice_toman || 50000));
  const maxAmount = Math.min(50000000, context.merchant.max_invoice_toman == null ? 50000000 : Number(context.merchant.max_invoice_toman));
  if (amountToman < minAmount || amountToman > maxAmount) {
    return json({ ok: false, error: "invoice_amount_out_of_range", min_toman: minAmount, max_toman: maxAmount }, 400);
  }
  const existing = await env.DB.prepare(
    "SELECT i.id,i.external_id,i.amount_toman,i.service_fee_toman,i.asset_symbol,i.network_code,i.gram_amount_nano,i.gross_gram_amount_nano,i.service_fee_gram_nano,i.spread_fee_gram_nano,i.status,i.expires_at,i.quote_expires_at,i.payment_provider," +
    "i.public_token,i.blupal_invoice_id,i.blupal_card_number,i.blupal_amount_irr,i.blupal_final_amount_irr,i.blupal_status,i.paid_at,i.blupal_confirmed_at,i.payout_wallet_address,i.payout_wallet_memo,mp.tx_hash AS payout_tx_hash,mp.created_at AS payout_confirmed_at,mp.gram_amount_nano AS payout_gram_amount_nano,mp.exchange_fee_gram_nano,mp.withdrawal_fee_gram_nano,mp.network_fee_gram_nano,mp.fiat_payment_fee_gram_nano,mp.network_fee_ton_nano,mp.other_fee_gram_nano,i.created_at,i.payment_provider_error " +
    "FROM invoices i LEFT JOIN manual_payouts mp ON mp.invoice_id=i.id WHERE i.merchant_id=? AND i.idempotency_key=? LIMIT 1"
  ).bind(context.merchant.merchant_id, idempotencyKey).first();
  if (existing) {
    if (Number(existing.amount_toman) !== amountToman ||
        String(existing.external_id || "") !== String(externalId || "")) {
      return json({ ok: false, error: "idempotency_key_reused_with_different_request" }, 409);
    }
    if (existing.status === "under_review" && !existing.blupal_invoice_id) {
      return json({ ok: false, error: "invoice_creation_outcome_unknown_manual_review", invoice: safeInvoiceView(existing) }, 409);
    }
    return json({ ok: true, duplicate: true, invoice: invoiceViewForRequest(existing, request) });
  }
  if (externalId) {
    const duplicateExternal = await env.DB.prepare("SELECT id FROM invoices WHERE merchant_id=? AND external_id=? LIMIT 1")
      .bind(context.merchant.merchant_id, externalId).first();
    if (duplicateExternal) return json({ ok: false, error: "external_id_already_used" }, 409);
  }
  const payoutWallet = await env.DB.prepare(
    "SELECT id,address,memo FROM merchant_wallets WHERE merchant_id=? AND asset_symbol='GRAM' AND network_code='TON' AND status='verified' " +
    "ORDER BY is_default DESC,verified_at DESC,created_at DESC LIMIT 1"
  ).bind(context.merchant.merchant_id).first();
  if (!payoutWallet) return json({ ok: false, error: "verified_wallet_required" }, 409);

  let market;
  try { market = await getGramMarketQuote(env); }
  catch (error) { return json({ ok: false, error: String(error?.message || "bitpin_market_unavailable") }, 503); }
  if (market.quote_currency !== "IRT" || !market.symbol.endsWith("_IRT")) {
    return json({ ok: false, error: "bitpin_market_currency_not_supported" }, 503);
  }
  let referencePriceMicro;
  try {
    referencePriceMicro = parseDecimalScaled(market.buy_price, 6, true);
  } catch {
    return json({ ok: false, error: "bitpin_market_quote_invalid" }, 503);
  }
  const feePpm = Math.max(0, Math.min(100000, Math.trunc(Number(context.merchant.default_fee_ppm || 0))));
  const spreadPpm = Math.max(0, Math.min(100000, Math.trunc(Number(context.merchant.default_spread_ppm || 0))));
  const amountBig = BigInt(amountToman);
  const serviceFee = ceilDiv(amountBig * BigInt(feePpm), 1000000n);
  const netAmount = amountBig - serviceFee;
  if (netAmount <= 0n) return json({ ok: false, error: "invoice_net_amount_invalid" }, 400);
  const lockedPriceMicro = ceilDiv(referencePriceMicro * (1000000n + BigInt(spreadPpm)), 1000000n);
  const gramNano = calculateGramNano(netAmount, lockedPriceMicro);
  if (gramNano <= 0n || gramNano > BigInt(Number.MAX_SAFE_INTEGER)) return json({ ok: false, error: "invoice_gram_amount_out_of_range" }, 400);
  let gramBreakdown;
  try { gramBreakdown = buildInvoiceGramBreakdown(amountBig,serviceFee,referencePriceMicro,lockedPriceMicro,gramNano); }
  catch { return json({ ok: false, error: "invoice_gram_breakdown_invalid" }, 400); }
  if ([gramBreakdown.grossGramNano,gramBreakdown.serviceFeeGramNano,gramBreakdown.spreadFeeGramNano].some(value => value > BigInt(Number.MAX_SAFE_INTEGER))) {
    return json({ ok: false, error: "invoice_gram_amount_out_of_range" }, 400);
  }
  const now = new Date();
  const quotedAt = now.toISOString();
  const quoteExpiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
  const quoteId = crypto.randomUUID();
  const invoiceId = crypto.randomUUID();
  const publicToken = crypto.randomUUID().replace(/-/g,"");
  const amountIrr = amountToman * 10;
  try {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO price_quotes(id,merchant_id,amount_toman,asset_symbol,network_code,market_symbol,reference_price_toman_micro,locked_price_toman_micro,gram_amount_nano,gross_gram_amount_nano,service_fee_gram_nano,spread_fee_gram_nano,service_fee_toman,fee_ppm,spread_ppm,price_source,quoted_at,expires_at,status) " +
        "VALUES(?,?,?,'GRAM','TON',?,?,?,?,?,?,?,?,?,?,?,?,?,'reserved')"
      ).bind(quoteId,context.merchant.merchant_id,amountToman,market.symbol,Number(referencePriceMicro),Number(lockedPriceMicro),Number(gramNano),Number(gramBreakdown.grossGramNano),Number(gramBreakdown.serviceFeeGramNano),Number(gramBreakdown.spreadFeeGramNano),Number(serviceFee),feePpm,spreadPpm,"bitpin_best_ask_irt",quotedAt,quoteExpiresAt),
      env.DB.prepare(
        "INSERT INTO invoices(id,merchant_id,external_id,idempotency_key,price_quote_id,amount_toman,asset_symbol,network_code,gram_amount_nano,gross_gram_amount_nano,service_fee_gram_nano,spread_fee_gram_nano,service_fee_toman,status,expires_at,quote_expires_at,payment_provider,public_token,payout_wallet_id,payout_wallet_address,payout_wallet_memo,created_at,updated_at) " +
        "VALUES(?,?,?,?,?,?,'GRAM','TON',?,?,?, ?,?,'created',?,?,'blupal',?,?,?,?,?,?)"
      ).bind(invoiceId,context.merchant.merchant_id,externalId,idempotencyKey,quoteId,amountToman,Number(gramNano),Number(gramBreakdown.grossGramNano),Number(gramBreakdown.serviceFeeGramNano),Number(gramBreakdown.spreadFeeGramNano),Number(serviceFee),quoteExpiresAt,quoteExpiresAt,publicToken,payoutWallet.id,payoutWallet.address,payoutWallet.memo,quotedAt,quotedAt)
    ]);
  } catch (error) {
    const raced = await env.DB.prepare(
      "SELECT i.id,i.external_id,i.amount_toman,i.service_fee_toman,i.asset_symbol,i.network_code,i.gram_amount_nano,i.gross_gram_amount_nano,i.service_fee_gram_nano,i.spread_fee_gram_nano,i.status,i.expires_at,i.quote_expires_at,i.payment_provider," +
      "i.public_token,i.blupal_invoice_id,i.blupal_card_number,i.blupal_amount_irr,i.blupal_final_amount_irr,i.blupal_status,i.paid_at,i.blupal_confirmed_at,i.payout_wallet_address,i.payout_wallet_memo,mp.tx_hash AS payout_tx_hash,mp.created_at AS payout_confirmed_at,mp.gram_amount_nano AS payout_gram_amount_nano,mp.exchange_fee_gram_nano,mp.withdrawal_fee_gram_nano,mp.network_fee_gram_nano,mp.fiat_payment_fee_gram_nano,mp.network_fee_ton_nano,mp.other_fee_gram_nano,i.created_at,i.payment_provider_error " +
      "FROM invoices i LEFT JOIN manual_payouts mp ON mp.invoice_id=i.id WHERE i.merchant_id=? AND i.idempotency_key=? LIMIT 1"
    ).bind(context.merchant.merchant_id,idempotencyKey).first();
    if (raced) {
      if (Number(raced.amount_toman) !== amountToman ||
          String(raced.external_id || "") !== String(externalId || "")) {
        return json({ ok: false, error: "idempotency_key_reused_with_different_request" }, 409);
      }
      if (raced.status === "under_review" && !raced.blupal_invoice_id) {
        return json({ ok: false, error: "invoice_creation_outcome_unknown_manual_review", invoice: safeInvoiceView(raced) }, 409);
      }
      return json({ ok: true, duplicate: true, invoice: invoiceViewForRequest(raced,request) });
    }
    if (externalId) {
      const racedExternal = await env.DB.prepare(
        "SELECT id FROM invoices WHERE merchant_id=? AND external_id=? LIMIT 1"
      ).bind(context.merchant.merchant_id,externalId).first();
      if (racedExternal) return json({ ok: false, error: "external_id_already_used" }, 409);
    }
    throw error;
  }
  let providerInvoice;
  try {
    providerInvoice = await createBlupalInvoice(env, amountIrr);
  } catch (error) {
    const unknown = error instanceof BlupalApiError ? error.outcomeUnknown : true;
    const errorCode = String(error?.code || error?.message || "blupal_create_failed").slice(0, 100);
    const providerInvoiceId = error instanceof BlupalApiError && /^\d{1,20}$/.test(String(error.providerInvoiceId || ""))
      ? String(error.providerInvoiceId) : null;
    const providerAmount = amountIrr;
    const providerFinalAmount = error instanceof BlupalApiError &&
      Number.isSafeInteger(error.responseFinalAmountIrr) &&
      error.responseFinalAmountIrr >= amountIrr &&
      error.responseFinalAmountIrr <= amountIrr + 999
        ? error.responseFinalAmountIrr : null;
    const providerStatus = error instanceof BlupalApiError ? error.responseStatus : null;
    const providerMode = error instanceof BlupalApiError ? error.responseMode : null;
    const failedAt = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(
        "UPDATE invoices SET status=?,blupal_invoice_id=?,blupal_card_number=?,blupal_amount_irr=?,blupal_final_amount_irr=?,blupal_mode=?,blupal_status=?,payment_provider_error=?,blupal_last_checked_at=?,updated_at=? WHERE id=? AND status='created'"
      ).bind(
        unknown ? "under_review" : "failed",
        unknown ? providerInvoiceId : null,
        unknown && error instanceof BlupalApiError ? error.responseCardNumber : null,
        unknown ? providerAmount : null,
        unknown ? providerFinalAmount : null,
        unknown ? providerMode : null,
        unknown ? (providerStatus || "UNKNOWN") : "REJECTED",
        errorCode,failedAt,failedAt,invoiceId
      ),
      env.DB.prepare("UPDATE price_quotes SET status=? WHERE id=? AND status='reserved'")
        .bind(unknown ? "reserved" : "released",quoteId)
    ]);
    return json({
      ok: false,
      error: unknown ? "payment_create_outcome_unknown_manual_review" : "payment_invoice_create_failed",
      invoice_id: invoiceId,
      provider_invoice_linked: Boolean(unknown && providerInvoiceId)
    }, 502);
  }
  const createdAt = new Date().toISOString();
  const directPaymentReady = Boolean(providerInvoice.card_number);
  await env.DB.prepare(
    "UPDATE invoices SET status=?,blupal_invoice_id=?,blupal_payment_link=NULL,blupal_card_number=?,blupal_amount_irr=?,blupal_final_amount_irr=?,blupal_mode=?,blupal_status='PENDING',payment_provider_error=?,blupal_last_checked_at=?,updated_at=? WHERE id=? AND status='created'"
  ).bind(directPaymentReady ? "waiting_for_bank" : "under_review",providerInvoice.invoice_id,providerInvoice.card_number,providerInvoice.amount_irr,providerInvoice.final_amount_irr,providerInvoice.mode,directPaymentReady ? null : "payment_card_details_unavailable",createdAt,createdAt,invoiceId).run();
  const row = await env.DB.prepare(
    "SELECT i.id,i.external_id,i.amount_toman,i.service_fee_toman,i.asset_symbol,i.network_code,i.gram_amount_nano,i.gross_gram_amount_nano,i.service_fee_gram_nano,i.spread_fee_gram_nano,i.status,i.expires_at,i.quote_expires_at,i.public_token," +
    "i.blupal_invoice_id,i.blupal_card_number,i.blupal_amount_irr,i.blupal_final_amount_irr,i.blupal_status,i.paid_at,i.blupal_confirmed_at,i.payout_wallet_address,i.payout_wallet_memo,mp.tx_hash AS payout_tx_hash,mp.created_at AS payout_confirmed_at,mp.gram_amount_nano AS payout_gram_amount_nano,mp.exchange_fee_gram_nano,mp.withdrawal_fee_gram_nano,mp.network_fee_gram_nano,mp.fiat_payment_fee_gram_nano,mp.network_fee_ton_nano,mp.other_fee_gram_nano,i.created_at " +
    "FROM invoices i LEFT JOIN manual_payouts mp ON mp.invoice_id=i.id WHERE i.id=? LIMIT 1"
  ).bind(invoiceId).first();
  await env.DB.prepare(
    "INSERT INTO audit_logs(id,actor_user_id,action,resource_type,resource_id,metadata_json) VALUES(?,?,?,?,?,?)"
  ).bind(crypto.randomUUID(),context.user.id,"blupal_invoice_created","invoice",invoiceId,JSON.stringify({merchant_id:context.merchant.merchant_id,amount_toman:amountToman,blupal_invoice_id:providerInvoice.invoice_id})).run();
  await queueMerchantWebhookEvent(env, context.merchant.merchant_id, "invoice.created", {
    invoice_id: invoiceId,
    external_id: externalId,
    amount_toman: amountToman,
    gram_amount_nano: Number(gramNano),
    status: directPaymentReady ? "waiting_for_bank" : "under_review"
  });
  const invoiceView = invoiceViewForRequest(row, request);
  return directPaymentReady ? json({ ok: true, invoice: invoiceView }, 201) : json({ ok: false, error: "payment_card_details_unavailable", invoice: invoiceView }, 502);
}
async function reconcileBlupalInvoice(env, invoice, providerStatus) {
  const now = new Date().toISOString();
  const payloadHash = await sha256(JSON.stringify(providerStatus));
  const providerAmount = Number(providerStatus.amount_irr);
  const providerFinalAmount = Number(providerStatus.final_amount_irr);
  const expectedAmount = Number(invoice.blupal_amount_irr);
  // This value comes from BluPal's authenticated GET invoice endpoint.
  // Some Live invoices include the provider's transaction fee in final_amount,
  // so only the documented +999 suffix is not a sufficient upper-bound check.
  const providerFinalAmountValid = Number.isSafeInteger(providerFinalAmount) &&
    providerFinalAmount >= expectedAmount;
  const exactAmounts = Number.isSafeInteger(providerAmount) &&
    providerAmount === expectedAmount &&
    providerFinalAmountValid &&
    (invoice.blupal_final_amount_irr == null || providerFinalAmount === Number(invoice.blupal_final_amount_irr));

  const paidStates = ["bank_confirmed","asset_acquired","credited","batched","payout_pending","completed"];
  if (paidStates.includes(invoice.status) || invoice.paid_at || invoice.blupal_transaction_id) {
    const sameVerifiedPayment = providerStatus.status === "PAID" &&
      providerStatus.mode === "live" && exactAmounts &&
      Boolean(providerStatus.transaction_id) &&
      String(providerStatus.transaction_id) === String(invoice.blupal_transaction_id || "");
    return {
      status: invoice.status,
      paid: true,
      duplicate: true,
      verified: sameVerifiedPayment
    };
  }

  if (providerStatus.status === "PENDING" && providerStatus.mode === "live" && exactAmounts) {
    const recoverableCreate = invoice.status === "under_review" &&
      String(invoice.payment_provider_error || "").startsWith("blupal_invalid_invoice_create_response") &&
      Boolean(invoice.blupal_card_number) &&
      Boolean(invoice.quote_expires_at && invoice.quote_expires_at >= now);
    const nextStatus = recoverableCreate ? "waiting_for_bank" : invoice.status;
    await env.DB.prepare(
      "UPDATE invoices SET status=?,blupal_mode='live',blupal_status='PENDING',blupal_final_amount_irr=COALESCE(blupal_final_amount_irr,?),payment_provider_error=CASE WHEN ?=1 THEN NULL ELSE payment_provider_error END,blupal_last_checked_at=?,updated_at=? WHERE id=?"
    ).bind(nextStatus,providerFinalAmount,recoverableCreate ? 1 : 0,now,now,invoice.id).run();
    return { status: nextStatus, paid: false, verified: false, recovered: recoverableCreate };
  }
  if ((providerStatus.status === "EXPIRED" || providerStatus.status === "CANCELED") &&
      providerStatus.mode === "live" && exactAmounts) {
    const next = providerStatus.status === "EXPIRED" ? "expired" : "cancelled";
    await env.DB.batch([
      env.DB.prepare(
        "UPDATE invoices SET status=?,blupal_mode='live',blupal_status=?,blupal_final_amount_irr=COALESCE(blupal_final_amount_irr,?),blupal_last_checked_at=?,blupal_payload_hash=?,updated_at=? " +
        "WHERE id=? AND (status IN ('created','waiting_for_bank') OR (status='under_review' AND paid_at IS NULL AND blupal_transaction_id IS NULL))"
      ).bind(next,providerStatus.status,providerFinalAmount,now,payloadHash,now,invoice.id),
      env.DB.prepare("UPDATE price_quotes SET status='released' WHERE id=? AND status='reserved'").bind(invoice.price_quote_id)
    ]);
    if (next === "expired") {
      await queueMerchantWebhookEvent(env, invoice.merchant_id, "invoice.expired", {
        invoice_id: invoice.id,
        external_id: invoice.external_id,
        amount_toman: invoice.amount_toman,
        status: next
      });
    }
    return { status: next, paid: false, verified: true };
  }
  if (providerStatus.status !== "PAID" || providerStatus.mode !== "live" || !exactAmounts || !providerStatus.transaction_id) {
    const previousError = String(invoice.payment_provider_error || "");
    const errorCode = previousError.startsWith("blupal_invalid_invoice_create_response")
      ? previousError : "blupal_payment_verification_mismatch";
    await env.DB.prepare(
      "UPDATE invoices SET status='under_review',blupal_status=?,blupal_last_checked_at=?,blupal_payload_hash=?,payment_provider_error=?,updated_at=? WHERE id=?"
    ).bind(providerStatus.status || "UNKNOWN",now,payloadHash,errorCode,now,invoice.id).run();
    return { status: "under_review", paid: providerStatus.status === "PAID", verified: false };
  }
  const existingTransaction = await env.DB.prepare(
    "SELECT id,matched_invoice_id FROM bank_transactions WHERE provider='blupal' AND provider_transaction_id=? LIMIT 1"
  ).bind(providerStatus.transaction_id).first();
  if (existingTransaction && existingTransaction.matched_invoice_id !== invoice.id) {
    await env.DB.prepare("UPDATE invoices SET status='under_review',blupal_status='PAID',blupal_last_checked_at=?,payment_provider_error='blupal_transaction_already_linked',updated_at=? WHERE id=?")
      .bind(now,now,invoice.id).run();
    return { status: "under_review", paid: true, verified: false };
  }
  const quoteValid = Boolean(invoice.quote_expires_at && invoice.quote_expires_at >= now);
  const gramBreakdown = quoteValid ? await ensureInvoiceGramBreakdown(env,invoice) : null;
  const nextStatus = quoteValid ? "bank_confirmed" : "under_review";
  const bankStatus = quoteValid ? "confirmed" : "review";
  const occurredAt = now;
  const statements = [
    env.DB.prepare(
      "UPDATE invoices SET status=?,blupal_mode='live',blupal_status='PAID',blupal_transaction_id=?,blupal_confirmed_at=?,paid_at=?,blupal_final_amount_irr=COALESCE(blupal_final_amount_irr,?),blupal_last_checked_at=?,blupal_payload_hash=?,payment_provider_error=?,updated_at=? WHERE id=? AND status IN ('created','waiting_for_bank','under_review')"
    ).bind(nextStatus,providerStatus.transaction_id,now,now,providerFinalAmount,now,payloadHash,quoteValid ? null : "payment_received_after_quote_expiry",now,invoice.id),
    env.DB.prepare(
      "INSERT OR IGNORE INTO bank_transactions(id,provider,provider_transaction_id,amount_toman,direction,status,occurred_at,payer_reference,matched_invoice_id,raw_payload_hash,matched_at) " +
      "VALUES(?,'blupal',?,?,'credit',?,?,NULL,?,?,?)"
    ).bind(crypto.randomUUID(),providerStatus.transaction_id,invoice.amount_toman,bankStatus,occurredAt,invoice.id,payloadHash,now),
    env.DB.prepare("UPDATE price_quotes SET status=? WHERE id=? AND status='reserved'")
      .bind(quoteValid ? "consumed" : "released",invoice.price_quote_id),
    env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,resource_type,resource_id,metadata_json) VALUES(?,NULL,?,?,?,?)")
      .bind(crypto.randomUUID(),"blupal_payment_"+(quoteValid ? "confirmed" : "review"),"invoice",invoice.id,JSON.stringify({provider_transaction_id:providerStatus.transaction_id,quote_valid:quoteValid}))
  ];
  if (quoteValid && gramBreakdown) {
    const accounts = await ensureMerchantLedgerAccounts(env,invoice.merchant_id);
    const gross = Number(gramBreakdown.grossGramNano);
    const serviceFee = Number(gramBreakdown.serviceFeeGramNano);
    const spreadFee = Number(gramBreakdown.spreadFeeGramNano);
    const net = Number(gramBreakdown.netGramNano);
    statements.push(...ledgerPostingStatements(env,{
      idempotencyKey:"invoice-credit:"+invoice.id,
      referenceType:"invoice_credit",
      referenceId:invoice.id,
      description:"Merchant GRAM credit after GRAM PAY service fee and spread",
      createdAt:now,
      guardSql:"EXISTS (SELECT 1 FROM invoices WHERE id=? AND status='bank_confirmed' AND blupal_transaction_id=?)",
      guardBinds:[invoice.id,providerStatus.transaction_id],
      entries:[
        {accountId:accounts.merchantAvailable,amount:net},
        {accountId:accounts.treasury,amount:-gross},
        {accountId:accounts.serviceFeeRevenue,amount:serviceFee},
        {accountId:accounts.spreadRevenue,amount:spreadFee}
      ]
    }));
  }
  await env.DB.batch(statements);
  await queueMerchantWebhookEvent(env, invoice.merchant_id,
    quoteValid ? "invoice.payment_confirmed" : "invoice.payment_review", {
      invoice_id: invoice.id,
      external_id: invoice.external_id,
      amount_toman: invoice.amount_toman,
      gram_amount_nano: invoice.gram_amount_nano,
      status: nextStatus,
      paid_at: now
    });
  return { status: nextStatus, paid: true, verified: true, quote_valid: quoteValid };
}
async function refreshMerchantInvoice(request, env, invoiceId) {
  const context = await merchantContext(request, env, "invoices:read");
  if (context.response) return context.response;
  const invoice = await env.DB.prepare(
    "SELECT * FROM invoices WHERE id=? AND merchant_id=? AND payment_provider='blupal' LIMIT 1"
  ).bind(invoiceId,context.merchant.merchant_id).first();
  if (!invoice) return json({ ok: false, error: "invoice_not_found" }, 404);
  if (!invoice.blupal_invoice_id) return json({ ok: false, error: "provider_invoice_not_available", status: invoice.status }, 409);
  let providerStatus;
  try { providerStatus = await getBlupalInvoice(env,invoice.blupal_invoice_id); }
  catch (error) { return json({ ok: false, error: String(error?.code || "payment_status_unavailable").replace(/^blupal_/, "payment_") }, 502); }
  const result = await reconcileBlupalInvoice(env,invoice,providerStatus);
  const refreshed = await env.DB.prepare("SELECT * FROM invoices WHERE id=? LIMIT 1").bind(invoice.id).first();
  return json({ ok: true, result, invoice: safeInvoiceView(refreshed) });
}
async function processPendingBluPalInvoices(env) {
  const now = new Date();
  const cutoff = new Date(now.getTime() - 55000).toISOString();
  const candidates = await env.DB.prepare(
    "SELECT * FROM invoices WHERE payment_provider='blupal' " +
    "AND status IN ('waiting_for_bank','under_review') AND blupal_invoice_id IS NOT NULL AND created_at>=? " +
    "AND (status='waiting_for_bank' OR (status='under_review' AND paid_at IS NULL AND blupal_transaction_id IS NULL)) " +
    "AND (blupal_last_checked_at IS NULL OR blupal_last_checked_at<=?) " +
    "ORDER BY COALESCE(blupal_last_checked_at,'') ASC,created_at ASC LIMIT 20"
  ).bind(new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(), cutoff).all();
  for (const invoice of candidates.results || []) {
    const checkedAt = new Date().toISOString();
    const claim = await env.DB.prepare(
      "UPDATE invoices SET blupal_last_checked_at=? WHERE id=? " +
      "AND (status='waiting_for_bank' OR (status='under_review' AND paid_at IS NULL AND blupal_transaction_id IS NULL)) " +
      "AND (blupal_last_checked_at IS NULL OR blupal_last_checked_at<=?)"
    ).bind(checkedAt, invoice.id, cutoff).run();
    if (claim.meta && claim.meta.changes === 0) continue;
    try {
      const providerStatus = await getBlupalInvoice(env, invoice.blupal_invoice_id);
      await reconcileBlupalInvoice(env, { ...invoice, blupal_last_checked_at: checkedAt }, providerStatus);
    } catch (error) {
      const code = String(error?.code || error?.message || "blupal_status_poll_failed").slice(0, 100);
      console.warn("GRAM_PAY_BLUPAL_RECONCILIATION_RETRY", invoice.id, code);
    }
  }
}
async function blupalWebhook(request, env) {
  if (!blupalCredentialStatus(env).configured) return json({ ok: false, error: "blupal_live_api_key_not_configured" }, 503);
  let payload;
  try { payload = await request.json(); } catch { return json({ ok: false, error: "invalid_json" }, 400); }
  const providerInvoiceId = String(payload?.invoice_id ?? "");
  if (!/^\d{1,20}$/.test(providerInvoiceId) || payload?.event !== "payment.completed" || payload?.status !== "PAID" || payload?.mode !== "live") {
    return json({ ok: false, error: "invalid_blupal_webhook_event" }, 400);
  }
  const invoice = await env.DB.prepare(
    "SELECT * FROM invoices WHERE payment_provider='blupal' AND blupal_invoice_id=? LIMIT 1"
  ).bind(providerInvoiceId).first();
  if (!invoice) return json({ ok: true, ignored: true });
  const now = new Date().toISOString();
  const payloadHash = await sha256(JSON.stringify(payload));
  await env.DB.prepare(
    "INSERT OR IGNORE INTO blupal_webhook_events(id,blupal_invoice_id,event_type,payload_hash,invoice_id,verification_status,received_at) VALUES(?,?,?,?,?,'received',?)"
  ).bind(crypto.randomUUID(),providerInvoiceId,"payment.completed",payloadHash,invoice.id,now).run();
  let providerStatus;
  try { providerStatus = await getBlupalInvoice(env,providerInvoiceId); }
  catch (error) {
    await env.DB.prepare("UPDATE blupal_webhook_events SET verification_status='review' WHERE blupal_invoice_id=? AND event_type='payment.completed' AND payload_hash=?")
      .bind(providerInvoiceId,payloadHash).run();
    return json({ ok: false, error: String(error?.code || "blupal_status_unavailable") }, 503);
  }
  const result = await reconcileBlupalInvoice(env,invoice,providerStatus);
  await env.DB.prepare(
    "UPDATE blupal_webhook_events SET verification_status=?,verified_at=? WHERE blupal_invoice_id=? AND event_type='payment.completed' AND payload_hash=?"
  ).bind(result.status === "under_review" ? "review" : result.verified ? "verified" : "rejected",new Date().toISOString(),providerInvoiceId,payloadHash).run();
  return json({ ok: true, verified: Boolean(result.verified), result });
}

function integrationReadiness(env) {
  let marketSymbol = String(env.BITPIN_MARKET_SYMBOL || "GRAM_IRT").trim().toUpperCase().replace("/", "_");
  let bitpinApiBaseValid = true;
  try {
    const base = new URL(String(env.BITPIN_API_BASE || "https://api.bitpin.org"));
    bitpinApiBaseValid = base.protocol === "https:" &&
      ["api.bitpin.org", "api.bitpin.ir", "api.bitpin.market"].includes(base.hostname);
  } catch { bitpinApiBaseValid = false; }
  const marketSymbolValid = /^[A-Z0-9]+_[A-Z0-9]+$/.test(marketSymbol);
  const blupal = blupalCredentialStatus(env);
  const blupalLiveSwitch = String(env.BLUPAL_LIVE_PAYMENTS_ENABLED || "").toLowerCase() === "true";
  const blupalLiveApiVerifiedAt = String(env.BLUPAL_LIVE_API_VERIFIED_AT || "").trim();
  const blupalLiveApiVerified = Boolean(blupalLiveApiVerifiedAt && Number.isFinite(Date.parse(blupalLiveApiVerifiedAt)));
  const blupalLastTestStatus = String(env.BLUPAL_LAST_TEST_STATUS || "").trim();
  const blupalLastTestAt = String(env.BLUPAL_LAST_TEST_AT || "").trim();
  const blupalLastTestMode = String(env.BLUPAL_LAST_TEST_MODE || "").trim();
  const blupalLastTestInvoiceStatus = String(env.BLUPAL_LAST_TEST_INVOICE_STATUS || "").trim();
  const blupalLastTestError = String(env.BLUPAL_LAST_TEST_ERROR || "").trim();
  const canCreateInvoices = blupal.configured && blupalLiveSwitch && blupalLiveApiVerified && bitpinApiBaseValid && marketSymbolValid;
  const treasuryRpcConfigured = Boolean(String(env.TON_RPC_URL || DEFAULT_TON_RPC_URL).trim());
  const manualSettlementEnabled = true;
  return {
    mode: canCreateInvoices ? "live_collection_manual_settlement" : "production_setup_pending",
    live_operations_enabled: canCreateInvoices,
    can_accept_payments: canCreateInvoices,
    can_create_invoices: canCreateInvoices,
    settlement_automation_ready: false,
    manual_settlement_enabled: manualSettlementEnabled,
    payment_gateway: {
      provider: "blupal",
      configured: blupal.configured,
      live_switch_enabled: blupalLiveSwitch,
      invoice_adapter_implemented: true,
      payment_verification: "server_side_invoice_status_lookup"
    },
    bank: {
      provider: "blupal",
      configured: blupal.configured,
      adapter_implemented: true,
      separate_bank_adapter_required: false,
      verification_source: "blupal_invoice_api"
    },
    blupal: {
      ...blupal,
      live_switch_enabled: blupalLiveSwitch,
      live_api_verified: blupalLiveApiVerified,
      live_api_verified_at: blupalLiveApiVerifiedAt || null,
      last_test_status: blupalLastTestStatus || null,
      last_test_at: blupalLastTestAt || null,
      last_test_mode: blupalLastTestMode || null,
      last_test_invoice_status: blupalLastTestInvoiceStatus || null,
      last_test_error: blupalLastTestError || null,
      can_create_invoices: canCreateInvoices
    },
    bitpin: {
      api_base_valid: bitpinApiBaseValid,
      market_symbol: marketSymbol,
      market_symbol_valid: marketSymbolValid,
      market_data_adapter_implemented: true,
      market_data_only: true,
      private_trading_adapter_implemented: false,
      private_trading_ready: false
    },
    treasury: {
      settlement_mode: "manual",
      manual_payout_enabled: manualSettlementEnabled,
      automated_payouts_enabled: false,
      rpc_test_optional: true,
      rpc_configured: treasuryRpcConfigured,
      rpc_api_key_present: Boolean(String(env.TON_RPC_API_KEY || "").trim()),
      private_key_required: false,
      adapter_implemented: false,
      network: "TON",
      asset: "GRAM"
    },
    live_switch_enabled: blupalLiveSwitch,
    missing: [
      ...(!blupal.configured ? ["blupal_live_api_key"] : []),
      ...(!blupalLiveSwitch ? ["blupal_live_payments_switch"] : []),
      ...(!blupalLiveApiVerified ? ["blupal_live_api_verification"] : []),
      ...(!bitpinApiBaseValid ? ["bitpin_market_api_base"] : []),
      ...(!marketSymbolValid ? ["bitpin_market_symbol"] : [])
    ]
  };
}
async function adminManualGramPayout(request, env, invoiceId) {
  const auth = await adminOnly(request, env);
  if (auth.response) return auth.response;
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "invalid_json" }, 400); }
  const txHash = String(body?.tx_hash || "").trim();
  const notes = String(body?.notes || "").trim().slice(0, 500);
  if (!/^[A-Za-z0-9_+/=-]{32,128}$/.test(txHash)) {
    return json({ ok: false, error: "invalid_ton_transaction_hash" }, 400);
  }
  const invoice = await env.DB.prepare(
    "SELECT id,merchant_id,price_quote_id,amount_toman,service_fee_toman,gram_amount_nano,gross_gram_amount_nano,service_fee_gram_nano,spread_fee_gram_nano,status,payout_wallet_id,payout_wallet_address,payout_wallet_memo " +
    "FROM invoices WHERE id=? LIMIT 1"
  ).bind(invoiceId).first();
  if (!invoice) return json({ ok: false, error: "invoice_not_found" }, 404);
  if (invoice.status === "completed") {
    const existing = await env.DB.prepare("SELECT tx_hash,gram_amount_nano,created_at FROM manual_payouts WHERE invoice_id=? LIMIT 1")
      .bind(invoiceId).first();
    return json({ ok: false, error: "manual_payout_already_recorded", payout: existing || null }, 409);
  }
  if (invoice.status !== "bank_confirmed" || !invoice.payout_wallet_id || !invoice.payout_wallet_address) {
    return json({ ok: false, error: "invoice_not_ready_for_manual_payout", status: invoice.status }, 409);
  }
  const existingHash = await env.DB.prepare("SELECT invoice_id FROM manual_payouts WHERE tx_hash=? LIMIT 1")
    .bind(txHash).first();
  if (existingHash) return json({ ok: false, error: "ton_transaction_hash_already_used" }, 409);

  const parseFee = value => {
    try { return parseGramAmountToNano(value == null || value === "" ? "0" : value); }
    catch (error) { return null; }
  };
  const exchangeFee = parseFee(body?.exchange_fee_gram);
  const withdrawalFee = parseFee(body?.withdrawal_fee_gram);
  const networkFee = parseFee(body?.network_fee_gram);
  const fiatPaymentFee = parseFee(body?.fiat_payment_fee_gram);
  const otherFee = parseFee(body?.other_fee_gram);
  const networkFeeTon = parseFee(body?.network_fee_ton);
  if ([exchangeFee,withdrawalFee,networkFee,fiatPaymentFee,otherFee,networkFeeTon].some(value => value === null)) {
    return json({ ok: false, error: "invalid_gram_fee_amount" }, 400);
  }
  if (networkFeeTon > 0n && networkFee === 0n) {
    return json({ ok: false, error: "network_fee_gram_equivalent_required" }, 400);
  }
  let payoutBreakdown;
  try {
    payoutBreakdown = buildPayoutBreakdown(invoice.gram_amount_nano,{
      exchangeFeeGramNano:exchangeFee,
      withdrawalFeeGramNano:withdrawalFee,
      networkFeeGramNano:networkFee,
      fiatPaymentFeeGramNano:fiatPaymentFee,
      otherFeeGramNano:otherFee
    });
  } catch (error) {
    const code = String(error?.message || "");
    if (code === "payout_fees_exceed_merchant_balance") {
      return json({ ok: false, error: code, merchant_gram_nano: invoice.gram_amount_nano }, 409);
    }
    return json({ ok: false, error: "invalid_payout_amount" }, 400);
  }
  const gramBreakdown = await ensureInvoiceGramBreakdown(env,invoice);
  const accounts = await ensureMerchantLedgerAccounts(env,invoice.merchant_id);
  const balanceRow = await env.DB.prepare(
    "SELECT CAST(COALESCE(SUM(le.amount_minor),0) AS TEXT) AS balance_nano " +
    "FROM ledger_entries le JOIN ledger_transactions lt ON lt.id=le.ledger_transaction_id " +
    "WHERE le.ledger_account_id=? AND le.asset_code='GRAM' AND lt.status='posted'"
  ).bind(accounts.merchantAvailable).first();
  const ledgerBalance = BigInt(balanceRow?.balance_nano || "0");
  if (ledgerBalance < BigInt(invoice.gram_amount_nano)) {
    return json({ ok: false, error: "insufficient_merchant_ledger_balance", balance_gram_nano: ledgerBalance.toString() }, 409);
  }

  const now = new Date().toISOString();
  const payoutId = crypto.randomUUID();
  const netPayout = Number(payoutBreakdown.netPayoutGramNano);
  const exchangeFeeNumber = Number(exchangeFee);
  const withdrawalFeeNumber = Number(withdrawalFee);
  const networkFeeNumber = Number(networkFee);
  const fiatPaymentFeeNumber = Number(fiatPaymentFee);
  const otherFeeNumber = Number(otherFee);
  const networkFeeTonNumber = Number(networkFeeTon);
  const feeSummary = {
    merchant_gram_before_operational_fees: Number(invoice.gram_amount_nano),
    gross_reference_gram_nano: Number(gramBreakdown.grossGramNano),
    service_fee_gram_nano: Number(gramBreakdown.serviceFeeGramNano),
    spread_fee_gram_nano: Number(gramBreakdown.spreadFeeGramNano),
    exchange_fee_gram_nano: exchangeFeeNumber,
    withdrawal_fee_gram_nano: withdrawalFeeNumber,
    network_fee_gram_nano: networkFeeNumber,
    fiat_payment_fee_gram_nano: fiatPaymentFeeNumber,
    network_fee_ton_nano: networkFeeTonNumber,
    other_fee_gram_nano: otherFeeNumber,
    total_operational_fee_gram_nano: Number(payoutBreakdown.totalFeesGramNano),
    net_payout_gram_nano: netPayout
  };
  try {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO manual_payouts(id,invoice_id,merchant_id,wallet_id,wallet_address,wallet_memo,gram_amount_nano,tx_hash,admin_user_id,notes,created_at,exchange_fee_gram_nano,withdrawal_fee_gram_nano,network_fee_gram_nano,fiat_payment_fee_gram_nano,other_fee_gram_nano,network_fee_ton_nano) " +
        "SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM invoices WHERE id=? AND status='bank_confirmed') " +
        "AND NOT EXISTS (SELECT 1 FROM manual_payouts WHERE invoice_id=?)"
      ).bind(payoutId,invoice.id,invoice.merchant_id,invoice.payout_wallet_id,invoice.payout_wallet_address,invoice.payout_wallet_memo,
        netPayout,txHash,auth.user.id,notes || null,now,exchangeFeeNumber,withdrawalFeeNumber,networkFeeNumber,fiatPaymentFeeNumber,otherFeeNumber,networkFeeTonNumber,invoice.id,invoice.id),
      env.DB.prepare("UPDATE invoices SET status='completed',updated_at=? WHERE id=? AND status='bank_confirmed' AND EXISTS (SELECT 1 FROM manual_payouts WHERE invoice_id=?)")
        .bind(now,invoice.id,invoice.id),
      env.DB.prepare(
        "INSERT INTO audit_logs(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) " +
        "SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM manual_payouts WHERE invoice_id=?)"
      ).bind(crypto.randomUUID(),auth.user.id,"manual_gram_payout_confirmed","invoice",invoice.id,
        JSON.stringify({merchant_id:invoice.merchant_id,tx_hash:txHash,...feeSummary,notes:notes || null}),now,invoice.id),
      ...ledgerPostingStatements(env,{
        idempotencyKey:"manual-payout:"+invoice.id,
        referenceType:"manual_payout",
        referenceId:invoice.id,
        description:"Manual merchant GRAM payout net of recorded operational fees",
        createdAt:now,
        guardSql:"EXISTS (SELECT 1 FROM invoices WHERE id=? AND status='completed') AND EXISTS (SELECT 1 FROM manual_payouts WHERE invoice_id=?)",
        guardBinds:[invoice.id,invoice.id],
        entries:[
          {accountId:accounts.merchantAvailable,amount:-Number(invoice.gram_amount_nano)},
          {accountId:accounts.treasury,amount:netPayout},
          {accountId:accounts.exchangeFeeExpense,amount:exchangeFeeNumber},
          {accountId:accounts.withdrawalFeeExpense,amount:withdrawalFeeNumber},
          {accountId:accounts.networkFeeExpense,amount:networkFeeNumber},
          {accountId:accounts.fiatPaymentFeeExpense,amount:fiatPaymentFeeNumber},
          {accountId:accounts.otherFeeExpense,amount:otherFeeNumber}
        ]
      })
    ]);
  } catch (error) {
    const code = String(error?.message || "");
    if (code.includes("UNIQUE") || code.includes("unique")) return json({ ok: false, error: "manual_payout_already_recorded_or_tx_hash_used" }, 409);
    throw error;
  }
  const saved = await env.DB.prepare(
    "SELECT tx_hash,gram_amount_nano,exchange_fee_gram_nano,withdrawal_fee_gram_nano,network_fee_gram_nano,fiat_payment_fee_gram_nano,network_fee_ton_nano,other_fee_gram_nano,created_at " +
    "FROM manual_payouts WHERE invoice_id=? LIMIT 1"
  ).bind(invoiceId).first();
  if (!saved) return json({ ok: false, error: "manual_payout_record_failed" }, 500);
  try {
    await queueMerchantWebhookEvent(env, invoice.merchant_id, "invoice.gram_sent", {
      invoice_id: invoice.id,
      gram_amount_nano: saved.gram_amount_nano,
      gross_gram_amount_nano: invoice.gram_amount_nano,
      exchange_fee_gram_nano: saved.exchange_fee_gram_nano,
      withdrawal_fee_gram_nano: saved.withdrawal_fee_gram_nano,
      network_fee_gram_nano: saved.network_fee_gram_nano,
      fiat_payment_fee_gram_nano: saved.fiat_payment_fee_gram_nano,
      network_fee_ton_nano: saved.network_fee_ton_nano,
      other_fee_gram_nano: saved.other_fee_gram_nano,
      wallet_address: invoice.payout_wallet_address,
      memo: invoice.payout_wallet_memo || null,
      tx_hash: saved.tx_hash,
      confirmed_at: saved.created_at,
      transfer_mode: "manual"
    });
  } catch (error) {
    console.warn("GRAM_PAY_MANUAL_PAYOUT_WEBHOOK_QUEUE_FAILED", String(error?.message || "unknown").slice(0, 100));
  }
  return json({
    ok: true,
    payout: saved,
    breakdown: feeSummary,
    invoice_status: "completed",
    transfer_mode: "manual"
  }, 201);
}
async function adminOverview(env) {
  const counts = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS n FROM merchants").first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM invoices").first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM invoices WHERE status IN ('bank_confirmed','completed')").first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM invoices WHERE status='bank_confirmed'").first()
  ]);
  const readiness = integrationReadiness(env);
  return json({
    ok: true,
    mode: readiness.mode,
    live_operations_enabled: readiness.live_operations_enabled,
    live_collection_enabled: readiness.can_create_invoices,
    manual_settlement_enabled: readiness.manual_settlement_enabled,
    live_trading_enabled: false,
    bank_verification_enabled: false,
    payouts_enabled: false,
    manual_payouts_enabled: readiness.manual_settlement_enabled,
    counts: { merchants: counts[0]?.n || 0, invoices: counts[1]?.n || 0, confirmed_fiat_payments: counts[2]?.n || 0, pending_manual_gram_transfers: counts[3]?.n || 0 }
  });
}
async function adminIntegrations(request, env) {
  const auth = await adminOnly(request, env);
  if (auth.response) return auth.response;
  return json({ ok: true, integrations: integrationReadiness(env) });
}
async function persistBlupalTestState(env, status, details = {}) {
  const checkedAt = new Date().toISOString();
  try {
    const storedConfig = await readStoredIntegrationConfig(env);
    storedConfig.BLUPAL_LAST_TEST_STATUS = String(status || "").slice(0, 60);
    storedConfig.BLUPAL_LAST_TEST_AT = checkedAt;
    if (details.mode) storedConfig.BLUPAL_LAST_TEST_MODE = String(details.mode).slice(0, 20);
    else delete storedConfig.BLUPAL_LAST_TEST_MODE;
    if (details.invoice_status) storedConfig.BLUPAL_LAST_TEST_INVOICE_STATUS = String(details.invoice_status).slice(0, 20);
    else delete storedConfig.BLUPAL_LAST_TEST_INVOICE_STATUS;
    if (details.error) storedConfig.BLUPAL_LAST_TEST_ERROR = String(details.error).replace(/[^a-z0-9_-]/gi, "").slice(0, 100);
    else delete storedConfig.BLUPAL_LAST_TEST_ERROR;
    if (status === "connected") storedConfig.BLUPAL_LIVE_API_VERIFIED_AT = checkedAt;
    await writeStoredIntegrationConfig(env, storedConfig);
  } catch (error) {
    console.warn("GRAM_PAY_BLUPAL_TEST_STATE_SAVE_FAILED", String(error?.message || "unknown").slice(0, 80));
  }
  return checkedAt;
}
async function adminTestIntegration(request, env) {
  const auth = await adminOnly(request, env);
  if (auth.response) return auth.response;
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "invalid_json" }, 400); }
  const provider = String(body?.provider || "").trim().toLowerCase();

  if (provider === "bitpin") {
    try {
      const marketData = await getGramMarketQuote(env);
      return json({
        ok: true,
        provider,
        status: "connected",
        market_data_only: true,
        market_data: marketData
      });
    } catch (error) {
      const code = String(error?.message || "bitpin_market_unavailable").slice(0, 100);
      console.warn("GRAM_PAY_BITPIN_MARKET_UNAVAILABLE", code);
      return json({
        ok: false,
        provider,
        status: "unreachable",
        market_data_only: true,
        error: code
      }, 502);
    }
  }

  if (provider === "ton") {
    let walletAddressStatus = "missing";
    if (env.TON_TREASURY_ADDRESS) {
      try { normalizeTonWalletAddress(env.TON_TREASURY_ADDRESS); walletAddressStatus = "valid"; }
      catch { walletAddressStatus = "invalid"; }
    }
    try {
      const rpc = await testTonRpcConnection(env);
      return json({
        ok: true, provider, status: "connected", ...rpc,
        wallet_address_status: walletAddressStatus,
        payout_adapter_implemented: false
      });
    } catch (error) {
      const code = String(error?.message || "ton_rpc_unavailable").slice(0, 100);
      console.warn("GRAM_PAY_TON_RPC_UNAVAILABLE", code);
      const status = classifyTonRpcFailure(code);
      const httpStatus = status === "not_configured" ? 409 : status === "authentication_failed" ? 401 : status === "rate_limited" ? 429 : status === "network_forbidden" ? 403 : 502;
      return json({ ok: false, provider, status, error: code, wallet_address_status: walletAddressStatus }, httpStatus);
    }
  }

  if (provider === "blupal") {
    const credentials = blupalCredentialStatus(env);
    if (!credentials.configured) {
      const checkedAt = await persistBlupalTestState(env, "credentials_missing");
      return json({ ok: false, provider, status: "credentials_missing", key_mode: credentials.key_mode, checked_at: checkedAt }, 409);
    }
    const invoice = await env.DB.prepare(
      "SELECT blupal_invoice_id FROM invoices WHERE payment_provider='blupal' AND blupal_invoice_id IS NOT NULL ORDER BY created_at DESC LIMIT 1"
    ).first();
    const configuredReference = String(env.BLUPAL_TEST_INVOICE_ID || "").trim();
    const invoiceId = configuredReference || String(invoice?.blupal_invoice_id || "").trim();
    const invoiceSource = configuredReference ? "configured_reference" : "local_invoice";
    if (!invoiceId) {
      try {
        await getBlupalInvoice(env, "0");
        const checkedAt = await persistBlupalTestState(env, "credentials_saved_unverified", { mode: "not_verified" });
        return json({
          ok: false, provider, status: "credentials_saved_unverified", checked_at: checkedAt,
          message: "No existing BluPal invoice ID is available for a read-only API check. No test invoice was created."
        }, 409);
      } catch (error) {
        const code = String(error?.code || "");
        if (code === "blupal_not_found" || /^blupal_http_404_/.test(code)) {
          const checkedAt = await persistBlupalTestState(env, "endpoint_reachable_no_invoice", { mode: "not_verified" });
          return json({
            ok: true, provider, status: "endpoint_reachable_no_invoice",
            read_only: true, mode: "not_verified", checked_at: checkedAt,
            message: "BluPal responded to a read-only invoice lookup, but no real Live invoice ID is configured. Live mode remains unverified."
          });
        }
        const authenticationFailed = /http_(401|403)/.test(code);
        const status = authenticationFailed ? "authentication_failed" : "unreachable";
        const checkedAt = await persistBlupalTestState(env, status, { error: code || "blupal_provider_unavailable" });
        return json({
          ok: false, provider, status, checked_at: checkedAt,
          error: code || "blupal_provider_unavailable"
        }, authenticationFailed ? 401 : 502);
      }
    }
    if (!/^[0-9]{1,20}$/.test(invoiceId)) {
      const checkedAt = await persistBlupalTestState(env, "invalid_reference", { error: "blupal_invalid_invoice_id" });
      return json({ ok: false, provider, status: "invalid_reference", checked_at: checkedAt, error: "blupal_invalid_invoice_id" }, 400);
    }
    try {
      const result = await getBlupalInvoice(env, invoiceId);
      if (result.mode !== "live") throw new BlupalApiError("blupal_invoice_mode_mismatch", 502, false);
      const verifiedAt = await persistBlupalTestState(env, "connected", {
        mode: result.mode,
        invoice_status: result.status
      });
      return json({
        ok: true, provider, status: "connected", read_only: true,
        invoice_source: invoiceSource,
        invoice_status: result.status, mode: result.mode, checked_at: verifiedAt,
        live_invoice_creation_unlocked: true
      });
    } catch (error) {
      const code = String(error?.code || "blupal_provider_unavailable").slice(0, 100);
      const authenticationFailed = /http_(401|403)/.test(code);
      const invoiceNotFound = code === "blupal_not_found" || /^blupal_http_404_/.test(code);
      const status = authenticationFailed ? "authentication_failed" : invoiceNotFound ? "invoice_not_found" : "unreachable";
      const checkedAt = await persistBlupalTestState(env, status, { error: code });
      return json({ ok: false, provider, status, error: code, checked_at: checkedAt },
        authenticationFailed ? 401 : invoiceNotFound ? 404 : 502);
    }
  }

  if (provider === "bank") {
    return json({ ok: false, provider, status: "adapter_unavailable", adapter_implemented: false, error: "bank_adapter_not_implemented" }, 501);
  }
  return json({ ok: false, error: "unsupported_integration_provider" }, 400);
}

async function route(request, env) {
  const path = new URL(request.url).pathname;
  const method = request.method.toUpperCase();

  const checkoutPath = path.match(/^\/pay\/([a-f0-9]{32})$/i);
  if (method === "GET" && checkoutPath) {
    return new Response(CHECKOUT_HTML, {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
        "content-security-policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
      }
    });
  }
  if (method === "GET" && (path === "/" || path === "/app")) {
    return new Response(APP_HTML, {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
        "permissions-policy": "camera=(), microphone=(), geolocation=()",
        "content-security-policy": "default-src 'self'; script-src 'self' 'unsafe-inline' https://telegram.org; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors https://web.telegram.org https://*.telegram.org"
      }
    });
  }
  if (method === "GET" && path === "/api/v1") {
    return json({
      ok: true,
      service: SERVICE,
      api_version: "v1",
      status_url: "/api/v1/status",
      health_url: "/health",
      documentation_url: "https://github.com/hazhanhasani/grampay/blob/main/docs/API.md",
      settlement_model: "blupal_fiat_collection_manual_gram_settlement"
    });
  }
  if (method === "GET" && path === "/api/v1/status") {
    const readiness = integrationReadiness(env);
    return json({ service: SERVICE, status: "online", mode: readiness.mode, live_operations_enabled: readiness.live_operations_enabled });
  }
  if (method === "GET" && path === "/health") {
    const row = await env.DB.prepare("SELECT 1 AS ok").first();
    return json({ ok: row?.ok === 1, service: SERVICE, database: row?.ok === 1 ? "connected" : "unavailable" }, row?.ok === 1 ? 200 : 503);
  }
  if (method === "GET" && path === "/api/v1/public/config") {
    const readiness = integrationReadiness(env);
    return json({
      ok: true, product: "GRAM PAY", asset_symbol: "GRAM", network_code: "TON",
      languages: ["fa", "en"], themes: ["light", "dark"], settlement_interval_minutes: 60,
      operating_mode: readiness.mode,
      features: { market_data: true, invoices: readiness.can_create_invoices, api_keys: true, webhooks: true, bank_verification: false, live_exchange_orders: false, withdrawals: false }
    });
  }
  const publicInvoiceMatch = path.match(/^\/api\/v1\/public\/invoices\/([a-f0-9]{32})$/i);
  if (method === "GET" && publicInvoiceMatch) {
    return await publicInvoiceDetails(env, publicInvoiceMatch[1]);
  }
  if (method === "GET" && path === "/api/v1/public/market/gram") {
    try {
      const quote = await getGramMarketQuote(env);
      return json({ ok: true, quote }, 200, { "cache-control": "public, max-age=5, stale-while-revalidate=5" });
    } catch (error) {
      const reason = String(error?.message || "bitpin_market_unavailable").slice(0, 100);
      console.warn("GRAM_PAY_PUBLIC_MARKET_UNAVAILABLE", reason);
      return json({ ok: false, error: reason, source: "bitpin" }, 503);
    }
  }
  if (method === "POST" && path === "/api/v1/auth/logout") {
    return await telegramLogout(request, env);
  }
  if (method === "POST" && path === "/api/v1/auth/telegram") {
    try { return await telegramLogin(request, env); }
    catch (error) {
      const msg = String(error?.message || "");
      const status = /signature|expired|Telegram/i.test(msg) ? 401 : 400;
      return json({ ok: false, error: status === 401 ? "telegram_auth_failed" : "invalid_request" }, status);
    }
  }
  if (method === "GET" && path === "/api/v1/merchant/application") {
    return await merchantApplicationStatus(request, env);
  }
  if (method === "POST" && path === "/api/v1/merchant/application") {
    return await submitMerchantApplication(request, env);
  }
  if (method === "GET" && path === "/api/v1/me") {
    const user = await getSessionUser(request, env);
    return user ? json({ ok: true, user: safeUser(user) }) : json({ ok: false, error: "unauthorized" }, 401);
  }
  if (method === "GET" && path === "/api/v1/merchant/api-keys") {
    return await merchantApiKeyList(request, env);
  }
  if (method === "POST" && path === "/api/v1/merchant/api-keys") {
    return await createMerchantApiKey(request, env);
  }
  const merchantApiKeyRevokeMatch = path.match(/^\/api\/v1\/merchant\/api-keys\/([a-f0-9-]+)\/revoke$/i);
  if (method === "POST" && merchantApiKeyRevokeMatch) {
    return await revokeMerchantApiKey(request, env, merchantApiKeyRevokeMatch[1]);
  }
  if (method === "GET" && path === "/api/v1/merchant/webhooks") {
    return await merchantWebhookList(request, env);
  }
  if (method === "POST" && path === "/api/v1/merchant/webhooks") {
    return await createMerchantWebhook(request, env);
  }
  const merchantWebhookActionMatch = path.match(/^\/api\/v1\/merchant\/webhooks\/([a-f0-9-]+)\/(rotate|disable|deliveries)$/i);
  if (merchantWebhookActionMatch && method === "GET" && merchantWebhookActionMatch[2].toLowerCase() === "deliveries") {
    return await merchantWebhookDeliveries(request, env, merchantWebhookActionMatch[1]);
  }
  if (merchantWebhookActionMatch && method === "POST") {
    const action = merchantWebhookActionMatch[2].toLowerCase();
    if (action === "rotate") return await rotateMerchantWebhookSecret(request, env, merchantWebhookActionMatch[1]);
    if (action === "disable") return await disableMerchantWebhook(request, env, merchantWebhookActionMatch[1]);
  }
  if (method === "GET" && path === "/api/v1/merchant/wallets") {
    return await merchantWalletList(request, env);
  }
  if (method === "POST" && path === "/api/v1/merchant/wallets") {
    return await createMerchantWallet(request, env);
  }
  if (method === "GET" && path === "/api/v1/merchant/invoices") {
    return await merchantInvoiceList(request, env);
  }
  if (method === "GET" && path === "/api/v1/merchant/balance") {
    return await merchantBalance(request, env);
  }
  if (method === "POST" && path === "/api/v1/merchant/invoices") {
    return await createMerchantInvoice(request, env);
  }
  const merchantInvoiceDetailsMatch = path.match(/^\/api\/v1\/merchant\/invoices\/([a-f0-9-]+)$/i);
  if (method === "GET" && merchantInvoiceDetailsMatch) {
    return await merchantInvoiceDetails(request, env, merchantInvoiceDetailsMatch[1]);
  }
  const merchantInvoiceRefreshMatch = path.match(/^\/api\/v1\/merchant\/invoices\/([a-f0-9-]+)\/refresh$/i);
  if (method === "POST" && merchantInvoiceRefreshMatch) {
    return await refreshMerchantInvoice(request, env, merchantInvoiceRefreshMatch[1]);
  }
  if (method === "GET" && path === "/api/v1/webhooks/blupal") {
    const credentials = blupalCredentialStatus(env);
    return json({
      ok: true,
      service: SERVICE,
      endpoint: "blupal_callback",
      accepted_method: "POST",
      live_api_key_configured: credentials.configured,
      verification: "server_side_invoice_status_lookup"
    });
  }
  if (method === "POST" && path === "/api/v1/webhooks/blupal") {
    return await blupalWebhook(request, env);
  }

  if (method === "GET" && path === "/api/v1/admin/overview") {
    const auth = await adminOnly(request, env);
    if (auth.response) return auth.response;
    return adminOverview(env);
  }
  if (method === "GET" && path === "/api/v1/admin/integrations") {
    return await adminIntegrations(request, env);
  }
  if (method === "POST" && path === "/api/v1/admin/integrations/test") {
    return await adminTestIntegration(request, env);
  }
  if (method === "GET" && path === "/api/v1/admin/integrations/config") {
    return await adminGetIntegrationConfig(request, env);
  }
  if (method === "PUT" && path === "/api/v1/admin/integrations/config") {
    return await adminSaveIntegrationConfig(request, env);
  }
  if (method === "GET" && path === "/api/v1/admin/settings") {
    const auth = await adminOnly(request, env);
    if (auth.response) return auth.response;
    const result = await env.DB.prepare("SELECT setting_key,setting_value FROM system_settings ORDER BY setting_key").all();
    return json({ ok: true, settings: result.results || [] });
  }
  if (method === "GET" && path === "/api/v1/admin/wallets") {
    return await adminWalletList(request, env);
  }
  const adminWalletReviewMatch = path.match(/^\/api\/v1\/admin\/wallets\/([a-f0-9-]+)\/(verify|disable)$/i);
  if (method === "POST" && adminWalletReviewMatch) {
    return await adminReviewWallet(request, env, adminWalletReviewMatch[1], adminWalletReviewMatch[2].toLowerCase());
  }
  if (method === "GET" && path === "/api/v1/admin/merchants") {
    const auth = await adminOnly(request, env);
    if (auth.response) return auth.response;
    const result = await env.DB.prepare(
      "SELECT id,slug,display_name,legal_name,status,default_fee_ppm,default_spread_ppm,min_invoice_toman,max_invoice_toman,created_at,updated_at " +
      "FROM merchants ORDER BY created_at DESC LIMIT 100"
    ).all();
    return json({ ok: true, merchants: result.results || [] });
  }
  if (method === "GET" && path === "/api/v1/admin/merchant-applications") {
    return await adminMerchantApplications(request, env);
  }
  const merchantReviewMatch = path.match(/^\/api\/v1\/admin\/merchant-applications\/([a-f0-9-]+)\/(approve|reject)$/i);
  if (method === "POST" && merchantReviewMatch) {
    return await adminReviewMerchantApplication(request, env, merchantReviewMatch[1], merchantReviewMatch[2].toLowerCase());
  }
  if (method === "GET" && path === "/api/v1/admin/invoices") {
    const auth = await adminOnly(request, env);
    if (auth.response) return auth.response;
    const result = await env.DB.prepare(
      "SELECT i.id,i.external_id,i.amount_toman,i.asset_symbol,i.network_code,i.gram_amount_nano,i.gross_gram_amount_nano,i.service_fee_gram_nano,i.spread_fee_gram_nano,i.service_fee_toman,i.status,i.expires_at,i.paid_at,i.created_at,i.payment_provider,i.blupal_invoice_id,i.blupal_status,i.blupal_final_amount_irr,i.payment_provider_error," +
      "i.payout_wallet_id,i.payout_wallet_address,i.payout_wallet_memo,mp.tx_hash AS payout_tx_hash,mp.created_at AS payout_confirmed_at,mp.notes AS payout_notes,mp.gram_amount_nano AS payout_gram_amount_nano,mp.exchange_fee_gram_nano,mp.withdrawal_fee_gram_nano,mp.network_fee_gram_nano,mp.fiat_payment_fee_gram_nano,mp.network_fee_ton_nano,mp.other_fee_gram_nano,m.display_name AS merchant_name " +
      "FROM invoices i JOIN merchants m ON m.id=i.merchant_id LEFT JOIN manual_payouts mp ON mp.invoice_id=i.id ORDER BY i.created_at DESC LIMIT 100"
    ).all();
    return json({ ok: true, invoices: result.results || [] });
  }
  const manualPayoutMatch = path.match(/^\/api\/v1\/admin\/invoices\/([a-f0-9-]+)\/manual-payout$/i);
  if (method === "POST" && manualPayoutMatch) {
    return await adminManualGramPayout(request, env, manualPayoutMatch[1]);
  }

  if (method === "GET" && path === "/api/v1/admin/bank-transactions") {
    const auth = await adminOnly(request, env);
    if (auth.response) return auth.response;
    const result = await env.DB.prepare(
      "SELECT id,provider,provider_transaction_id,amount_toman,direction,status,occurred_at,payer_reference,matched_invoice_id,matched_at,created_at " +
      "FROM bank_transactions ORDER BY occurred_at DESC LIMIT 100"
    ).all();
    return json({ ok: true, bank_transactions: result.results || [] });
  }
  if (method === "GET" && path === "/api/v1/admin/settlements") {
    const auth = await adminOnly(request, env);
    if (auth.response) return auth.response;
    const result = await env.DB.prepare(
      "SELECT b.id,b.merchant_id,m.display_name AS merchant_name,b.window_start,b.window_end,b.total_gram_nano,b.item_count,b.status,b.created_at,b.processed_at " +
      "FROM settlement_batches b JOIN merchants m ON m.id=b.merchant_id ORDER BY b.window_start DESC LIMIT 100"
    ).all();
    return json({ ok: true, settlements: result.results || [] });
  }
  if (method === "GET" && path === "/api/v1/admin/audit-logs") {
    const auth = await adminOnly(request, env);
    if (auth.response) return auth.response;
    const result = await env.DB.prepare(
      "SELECT id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at " +
      "FROM audit_logs ORDER BY created_at DESC LIMIT 100"
    ).all();
    return json({ ok: true, audit_logs: result.results || [] });
  }
  if (method === "GET" && path === "/api/v1/admin/telegram/webhook") {
    return await adminTelegramWebhookStatus(request, env);
  }
  if (method === "POST" && path === "/api/v1/admin/telegram/webhook") {
    return await adminConfigureTelegram(request, env);
  }
  if (method === "GET" && (path === "/api/v1/webhooks/telegram" || path === "/api/v1/webhooks/telegram/")) {
    return Response.redirect(new URL("/", request.url), 302);
  }
  if (method === "POST" && path === "/api/v1/webhooks/telegram") {
    try { return await telegramWebhook(request, env); }
    catch { return json({ ok: false, error: "webhook_processing_failed" }, 400); }
  }
  return json({ ok: false, error: "not_found" }, 404);
}

export default {
  async scheduled(controller, env, ctx) {
    const tasks = Promise.allSettled([
      processWebhookDeliveries(env),
      withRuntimeIntegrationConfig(env).then(runtimeEnv => processPendingBluPalInvoices(runtimeEnv))
    ]).then(results => {
      for (const result of results) {
        if (result.status === "rejected") {
          console.error("GRAM_PAY_SCHEDULED_TASK_FAILED", String(result.reason?.message || "unknown").slice(0, 120));
        }
      }
    });
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(tasks);
    else await tasks;
  },
  async fetch(request, env) {
    const headers = cors(request, env);
    if (!originAllowed(request, env)) return json({ ok: false, error: "origin_not_allowed" }, 403, headers);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    try {
      const runtimeEnv = await withRuntimeIntegrationConfig(env);
      const response = await route(request, runtimeEnv);
      const merged = new Headers(response.headers);
      for (const [key, value] of Object.entries(headers)) merged.set(key, value);
      return new Response(response.body, { status: response.status, headers: merged });
    } catch (error) {
      console.error("GRAM PAY Worker error", String(error?.message || "unknown"));
      return json({ ok: false, error: "internal_error" }, 500, headers);
    }
  }
};