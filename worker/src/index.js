import { APP_HTML } from "./ui.js";
const SERVICE = "gram-pay-api";
const SESSION_TTL = 7 * 24 * 60 * 60;
const INIT_MAX_AGE = 5 * 60;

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
async function getSessionUser(request, env) {
  const match = (request.headers.get("Authorization") || "").match(/^Bearer\s+([a-f0-9]{64})$/i);
  if (!match) return null;
  const tokenHash = await sha256(match[1]);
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
async function telegramLogin(request, env) {
  if (!env.TELEGRAM_BOT_TOKEN) return json({ ok: false, error: "telegram_auth_not_configured" }, 503);
  const body = await request.json();
  const tg = await validateInitData(body.initData, env.TELEGRAM_BOT_TOKEN);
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
  return json({ ok: true, token, expires_at: expiresAt, user: safeUser(user) });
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
    const command = text.split(" ")[0].split("@")[0].toLowerCase();
    if (message && message.chat && message.chat.id && message.chat.type === "private" && (command === "/start" || command === "/help")) {
      const appUrl = new URL("/", request.url).toString();
      const isStart = command === "/start";
      await telegramApi(env, "sendMessage", {
        chat_id: message.chat.id,
        text: isStart
          ? "به GRAM PAY خوش آمدید 💎\n\nدرگاه هوشمند پرداخت و مدیریت تراکنش‌ها. برای ورود به پنل، دکمه زیر را بزنید."
          : "برای ورود به پنل GRAM PAY از دکمه زیر استفاده کنید. در صورت نیاز، راهنمای سامانه از داخل پنل در دسترس است.",
        reply_markup: {
          inline_keyboard: [[{ text: "🚀 ورود به GRAM PAY", web_app: { url: appUrl } }]]
        },
        disable_web_page_preview: true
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
        { command: "start", description: "Open GRAM PAY" },
        { command: "help", description: "GRAM PAY help" }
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
async function oneTimeTelegramBootstrap(request, env) {
  const supplied = new URL(request.url).searchParams.get("key") || "";
  const expected = env.TELEGRAM_SETUP_KEY || "";
  if (!equal(new TextEncoder().encode(supplied), new TextEncoder().encode(expected))) {
    return json({ ok: false, error: "not_found" }, 404);
  }
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_WEBHOOK_SECRET) {
    return json({ ok: false, error: "telegram_secrets_missing" }, 503);
  }
  try {
    const bot = await telegramApi(env, "getMe");
    if (String(bot.username || "").toLowerCase() !== "grammpayrbot") {
      return json({ ok: false, error: "telegram_bot_username_mismatch", bot_username: bot.username || null }, 409);
    }
    const appUrl = new URL("/", request.url).toString();
    const webhookUrl = new URL("/api/v1/webhooks/telegram", request.url).toString();
    await telegramApi(env, "setWebhook", {
      url: webhookUrl,
      secret_token: env.TELEGRAM_WEBHOOK_SECRET,
      allowed_updates: ["message", "callback_query", "my_chat_member"],
      drop_pending_updates: false
    });
    await telegramApi(env, "setChatMenuButton", {
      menu_button: { type: "web_app", text: "GRAM PAY", web_app: { url: appUrl } }
    });
    await telegramApi(env, "setMyCommands", {
      commands: [
        { command: "start", description: "Open GRAM PAY" },
        { command: "help", description: "GRAM PAY help" }
      ]
    });
    const info = await telegramApi(env, "getWebhookInfo");
    return json({
      ok: true,
      bot_username: bot.username,
      webhook_url: info.url || webhookUrl,
      pending_update_count: info.pending_update_count || 0,
      last_error_date: info.last_error_date || null,
      last_error_message: info.last_error_message || null,
      menu_button_configured: true,
      commands_configured: true
    });
  } catch (error) {
    console.error("GRAM PAY one-time Telegram bootstrap failed", String(error?.message || "unknown"));
    return json({ ok: false, error: "telegram_setup_failed" }, 502);
  }
}

async function adminOverview(env) {
  const counts = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS n FROM merchants").first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM invoices").first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM bank_transactions WHERE status='confirmed'").first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM settlement_batches WHERE status IN ('queued','review','approved','processing')").first()
  ]);
  return json({
    ok: true, mode: "simulation",
    live_trading_enabled: false, bank_verification_enabled: false, payouts_enabled: false,
    counts: { merchants: counts[0]?.n || 0, invoices: counts[1]?.n || 0, confirmed_bank_transactions: counts[2]?.n || 0, unsettled_batches: counts[3]?.n || 0 }
  });
}
async function route(request, env) {
  const path = new URL(request.url).pathname;
  const method = request.method.toUpperCase();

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
  if (method === "GET" && path === "/api/v1/status") return json({ service: SERVICE, status: "online", mode: "simulation" });
  if (method === "GET" && path === "/health") {
    const row = await env.DB.prepare("SELECT 1 AS ok").first();
    return json({ ok: row?.ok === 1, service: SERVICE, database: row?.ok === 1 ? "connected" : "unavailable", mode: "simulation" }, row?.ok === 1 ? 200 : 503);
  }
  if (method === "GET" && path === "/api/v1/public/config") {
    return json({
      ok: true, product: "GRAM PAY", asset_symbol: "GRAM", network_code: "TON",
      languages: ["fa", "en"], themes: ["light", "dark"], settlement_interval_minutes: 60,
      operating_mode: "simulation",
      features: { invoices: false, bank_verification: false, live_exchange_orders: false, withdrawals: false }
    });
  }
  if (method === "POST" && path === "/api/v1/auth/telegram") {
    try { return await telegramLogin(request, env); }
    catch (error) {
      const msg = String(error?.message || "");
      const status = /signature|expired|Telegram/i.test(msg) ? 401 : 400;
      return json({ ok: false, error: status === 401 ? "telegram_auth_failed" : "invalid_request" }, status);
    }
  }
  if (method === "GET" && path === "/api/v1/me") {
    const user = await getSessionUser(request, env);
    return user ? json({ ok: true, user: safeUser(user) }) : json({ ok: false, error: "unauthorized" }, 401);
  }
  if (method === "GET" && path === "/api/v1/admin/overview") {
    const auth = await adminOnly(request, env);
    if (auth.response) return auth.response;
    return adminOverview(env);
  }
  if (method === "GET" && path === "/api/v1/admin/settings") {
    const auth = await adminOnly(request, env);
    if (auth.response) return auth.response;
    const result = await env.DB.prepare("SELECT setting_key,setting_value FROM system_settings ORDER BY setting_key").all();
    return json({ ok: true, settings: result.results || [] });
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
  if (method === "GET" && path === "/api/v1/admin/invoices") {
    const auth = await adminOnly(request, env);
    if (auth.response) return auth.response;
    const result = await env.DB.prepare(
      "SELECT i.id,i.external_id,i.amount_toman,i.asset_symbol,i.network_code,i.gram_amount_nano,i.service_fee_toman,i.status,i.expires_at,i.paid_at,i.created_at,m.display_name AS merchant_name " +
      "FROM invoices i JOIN merchants m ON m.id=i.merchant_id ORDER BY i.created_at DESC LIMIT 100"
    ).all();
    return json({ ok: true, invoices: result.results || [] });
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
  if (method === "GET" && path === "/api/v1/setup/telegram") {
    return await oneTimeTelegramBootstrap(request, env);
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
  async fetch(request, env) {
    const headers = cors(request, env);
    if (!originAllowed(request, env)) return json({ ok: false, error: "origin_not_allowed" }, 403, headers);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    try {
      const response = await route(request, env);
      const merged = new Headers(response.headers);
      for (const [key, value] of Object.entries(headers)) merged.set(key, value);
      return new Response(response.body, { status: response.status, headers: merged });
    } catch (error) {
      console.error("GRAM PAY Worker error", String(error?.message || "unknown"));
      return json({ ok: false, error: "internal_error" }, 500, headers);
    }
  }
};