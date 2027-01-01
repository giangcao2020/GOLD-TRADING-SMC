'use strict';

require('dotenv').config();
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const WebSocket = require('ws');

const PORT = Number(process.env.PORT || 8787);
const GATEWAY_HOST = (process.env.EXNESS_GATEWAY_HOST || 'https://api.exness.com').replace(/\/+$/, '');
const USER_AGENT = process.env.EXNESS_USER_AGENT || 'GOLD-TRADING-SMC-Bridge/1.0';

let exnessWs = null;
let reconnectTimer = null;
let reconnectDelayMs = 2000;
function parseInstrumentList(raw) {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[,;\s]+/);
  const cleaned = [...new Set(arr.map((x) => String(x || '').trim().toUpperCase()).filter(Boolean))];
  return cleaned.length ? cleaned : ['XAUUSD', 'BTCUSD'];
}

const DEFAULT_INSTRUMENTS = parseInstrumentList(
  process.env.EXNESS_INSTRUMENTS ||
  (process.env.EXNESS_INSTRUMENT ? `${process.env.EXNESS_INSTRUMENT},BTCUSD` : 'XAUUSD,BTCUSD')
);

let currentCreds = {
  accountId: (process.env.EXNESS_ACCOUNT_ID || '').trim(),
  apiKey: (process.env.EXNESS_API_KEY || '').trim(),
  secretKey: (process.env.EXNESS_PRIVATE_KEY || '').trim(),
  instruments: DEFAULT_INSTRUMENTS,
};
let exnessState = 'idle'; // idle | connecting | connected | subscribed | error
let lastError = '';
let lastPrice = null;
let lastBid = null;
let lastAsk = null;
let lastTickTime = null;
const lastTicks = {}; // instrument -> { instrument, bid, ask, price, time }
const SERVER_VERSION = '2.3-gemini-helium-fallback';
const diag = {
  lastWsUrl: '',
  lastOpenAt: null,
  lastUpgradeStatus: null,
  lastUpgradeBody: '',
  lastMsgPreview: '',
  lastCloseCode: null,
  lastCloseReason: '',
  closeCount: 0,
  lastErrorEvent: '',
  httpProbe: null,
  serverSubprotocol: '',
};

function hasEnvCreds() {
  return Boolean(
    (process.env.EXNESS_ACCOUNT_ID || '').trim() &&
    (process.env.EXNESS_API_KEY || '').trim() &&
    (process.env.EXNESS_PRIVATE_KEY || '').trim()
  );
}

// ==================== GEMINI AUTO AI SIGNAL ENGINE (v2.1) ====================
const AI_DEFAULT_MODEL = (process.env.GEMINI_MODEL || 'gemini-helium').trim() || 'gemini-helium';
const AI_COOLDOWN_MS = 3 * 60 * 1000; // 3 phút / symbol+tf
const AI_DEDUPE_WINDOW_MS = 15 * 60 * 1000; // 15 phút
const AI_MAX_SIGNALS_PER_SYM = 100;
const aiSignalsBySym = { PAXGUSDT: [], BTCUSDT: [] };
const aiCooldownByKey = {};

function getEnvGeminiKey() {
  return (process.env.GEMINI_API_KEY || '').trim();
}

function normalizeSymKey(sym) {
  const s = String(sym || 'PAXGUSDT').toUpperCase();
  if (s.includes('BTC')) return 'BTCUSDT';
  return 'PAXGUSDT';
}

function countAllAiSignals() {
  return Object.values(aiSignalsBySym).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
}

function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload quá lớn (>1MB)'));
        try { req.destroy(); } catch (e) {}
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(new Error('JSON không hợp lệ'));
      }
    });
    req.on('error', reject);
  });
}

function updateAiSignalsWithTick(tick) {
  if (!tick || !Number.isFinite(+tick.price)) return;
  const price = +tick.price;
  const symKey = normalizeSymKey(tick.instrument);
  const list = aiSignalsBySym[symKey];
  if (!Array.isArray(list) || !list.length) return;
  const now = tick.time || Date.now();
  let changed = false;

  for (const s of list) {
    if (!s || s.status === 'win' || s.status === 'loss' || s.status === 'expired' || s.status === 'cancelled') continue;
    const isLong = s.side === 'long';
    const entry = Number(s.entry);
    const sl = Number(s.sl);
    const tp1 = Number(s.tp1);
    const tp2 = Number(s.tp2);
    const tp3 = Number(s.tp3);
    if (!Number.isFinite(entry) || !Number.isFinite(sl) || !Number.isFinite(tp1)) continue;

    if (s.status === 'pending') {
      const tol = Math.max(1e-6, entry * 0.0008);
      const hitEntry = isLong ? (price <= entry + tol && price >= sl) : (price >= entry - tol && price <= sl);
      if (hitEntry) {
        s.status = 'open';
        s.openedAt = now;
        changed = true;
      } else if ((isLong && price <= sl) || (!isLong && price >= sl)) {
        s.status = 'cancelled';
        s.closedAt = now;
        s.closePrice = price;
        s.closeReason = 'Giá quét qua SL trước khi khớp Entry';
        changed = true;
      }
    }

    if (s.status === 'open') {
      s.priceDelta = isLong ? (price - entry) : (entry - price);
      if (Number.isFinite(tp1) && (isLong ? price >= tp1 : price <= tp1)) s.hitTp1 = true;
      if (Number.isFinite(tp2) && (isLong ? price >= tp2 : price <= tp2)) s.hitTp2 = true;
      if (Number.isFinite(tp3) && (isLong ? price >= tp3 : price <= tp3)) s.hitTp3 = true;

      if (isLong ? price <= sl : price >= sl) {
        s.status = 'loss';
        s.closedAt = now;
        s.closePrice = sl;
        s.closeReason = 'Chạm SL';
        changed = true;
      } else if (isLong ? price >= tp1 : price <= tp1) {
        s.status = 'win';
        s.closedAt = now;
        s.closePrice = tp1;
        s.closeReason = s.hitTp3 ? 'Chạm TP3' : (s.hitTp2 ? 'Chạm TP2' : 'Chạm TP1');
        changed = true;
      }
    }
  }

  if (changed) {
    broadcast({ type: 'ai_signals_sync', sym: symKey, signals: list.slice(0, 50) });
  }
}

function isValidAiGeometry(side, entry, sl, tp1) {
  if (!Number.isFinite(entry) || !Number.isFinite(sl) || !Number.isFinite(tp1)) return false;
  if (entry <= 0 || sl <= 0 || tp1 <= 0) return false;
  if (side === 'long') return sl < entry && entry < tp1;
  if (side === 'short') return sl > entry && entry > tp1;
  return false;
}

function isDuplicateAiSignal(symKey, tf, side, entry, now) {
  const list = aiSignalsBySym[symKey] || [];
  return list.some((s) => {
    if (!s || s.side !== side) return false;
    const sameEntry = Math.abs((Number(s.entry) || 0) - entry) <= Math.max(1e-6, entry * 0.0015);
    if (!sameEntry) return false;
    if (s.status === 'pending' || s.status === 'open') return true;
    return Math.abs(now - (Number(s.time) || 0)) <= AI_DEDUPE_WINDOW_MS && String(s.tf || '') === String(tf || '');
  });
}

function extractJsonObject(text) {
  const s = String(text || '').trim();
  if (!s) return null;
  try { return JSON.parse(s); } catch (e) {}
  const cleaned = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try { return JSON.parse(cleaned); } catch (e) {}
  const m = cleaned.match(/\{[\s\S]*\}/);
  if (m) {
    try { return JSON.parse(m[0]); } catch (e) {}
  }
  return null;
}

const AI_FALLBACK_MODELS = [
  'gemini-helium',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-2.5-flash-lite',
];

function isRetryableGeminiError(status, msg) {
  if ([429, 500, 502, 503, 504, 404].includes(Number(status))) return true;
  return /high demand|overloaded|unavailable|try again later|resource_exhausted|quota|not found/i.test(String(msg || ''));
}

async function runGeminiAutoScanOnServer({ snapshot, apiKey, model }) {
  const primary = (model || AI_DEFAULT_MODEL).trim() || AI_DEFAULT_MODEL;
  const candidates = [...new Set([primary, ...AI_FALLBACK_MODELS])];

  const systemPrompt = [
    'Bạn là AI quét tín hiệu giao dịch tự động (SMC + Fibonacci Retracement/Extension + Chỉ báo MTF + Vĩ mô DXY/Lạm phát Mỹ) cho XAUUSD và BTCUSDT.',
    'CHỈ dựa vào dữ liệu JSON snapshot được cung cấp. TUYỆT ĐỐI KHÔNG tự bịa mức giá không hợp lý hoặc cách xa giá hiện tại.',
    'Chỉ đề xuất BUY hoặc SELL khi thực sự có lợi thế rõ ràng (đồng thuận đa khung/chỉ báo hoặc nến đảo chiều tại vùng Fibo/POI sạch). Nếu phân hóa hoặc rủi ro cao, trả về WAIT.',
    'Nếu BUY: BẮT BUỘC sl < entry < tp1 (tp2/tp3 tăng dần nếu có).',
    'Nếu SELL: BẮT BUỘC sl > entry > tp1 (tp2/tp3 giảm dần nếu có).',
    'Trả về DUY NHẤT một JSON object hợp lệ đúng cấu trúc sau (không kèm markdown):',
    '{"action":"BUY|SELL|WAIT","grade":"A+|A|B|C","confidence":0,"entry":0,"sl":0,"tp1":0,"tp2":0,"tp3":0,"setupTag":"tên ngắn gọn","reason":"lý do ngắn gọn bằng tiếng Việt (<=200 ký tự)","invalidation":"điều kiện hủy ngắn gọn"}'
  ].join('\n');

  let lastErr = null;
  for (const useModel of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(useModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const genCfg = {
      maxOutputTokens: 1024,
      responseMimeType: 'application/json',
    };
    if (useModel === 'gemini-helium') {
      genCfg.thinkingConfig = { thinkingLevel: 'low' };
    } else {
      genCfg.temperature = 0.2;
    }

    const payload = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: `${systemPrompt}\n\nSNAPSHOT:\n${JSON.stringify(snapshot)}` },
          ],
        },
      ],
      generationConfig: genCfg,
    };

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data?.error?.message || `Gemini HTTP ${res.status}`;
        lastErr = new Error(msg);
        if (isRetryableGeminiError(res.status, msg)) {
          console.warn(`[AI] Model ${useModel} quá tải/lỗi (${res.status}): ${msg} — thử model dự phòng...`);
          continue;
        }
        throw lastErr;
      }
      const cand = data?.candidates?.[0];
      const parts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
      const rawText = parts.filter((p) => !p?.thought && typeof p?.text === 'string').map((p) => p.text).join('').trim();
      const parsed = extractJsonObject(rawText);
      if (!parsed || typeof parsed !== 'object') {
        lastErr = new Error(`Gemini (${useModel}) trả về JSON không hợp lệ: ${rawText.slice(0, 120)}`);
        continue;
      }
      return { parsed, model: useModel };
    } catch (err) {
      lastErr = err;
      if (!isRetryableGeminiError(0, err?.message)) throw err;
    }
  }
  throw lastErr || new Error('Tất cả model Gemini dự phòng đều đang quá tải. Vui lòng thử lại sau ít phút.');
}


function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64Flexible(str) {
  let s = String(str || '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4 !== 0) s += '=';
  return Buffer.from(s, 'base64');
}

/**
 * Chuẩn hóa Ed25519 Private Key từ:
 * 1) PEM PKCS#8 (-----BEGIN PRIVATE KEY-----...)
 * 2) Raw 32-byte seed / 64-byte keypair dạng base64, base64url hoặc hex (64/128 ký tự)
 * 3) PKCS#8 DER dạng base64 / base64url (thường dài 48 byte)
 */
function parseEd25519PrivateKey(rawKey) {
  const clean = String(rawKey || '')
    .replace(/^['"]|['"]$/g, '')
    .replace(/\\n/g, '\n')
    .trim();
  if (!clean) throw new Error('Thiếu EXNESS_PRIVATE_KEY / Secret Key');

  if (clean.includes('BEGIN PRIVATE KEY')) {
    return crypto.createPrivateKey({ key: clean, format: 'pem' });
  }

  let buf = null;
  if (/^[0-9a-fA-F]{64}$/.test(clean) || /^[0-9a-fA-F]{128}$/.test(clean)) {
    buf = Buffer.from(clean, 'hex');
  } else {
    buf = decodeBase64Flexible(clean);
  }

  const asUtf8 = buf.toString('utf8');
  if (asUtf8.includes('BEGIN PRIVATE KEY')) {
    return crypto.createPrivateKey({ key: asUtf8, format: 'pem' });
  }

  if (buf.length >= 44) {
    try {
      return crypto.createPrivateKey({ key: buf, format: 'der', type: 'pkcs8' });
    } catch (e) {}
  }

  if (buf.length === 32 || buf.length === 64) {
    const seed = buf.subarray(0, 32);
    const pkcs8Prefix = Buffer.from('302e020100300506032b657004220420', 'hex');
    return crypto.createPrivateKey({ key: Buffer.concat([pkcs8Prefix, seed]), format: 'der', type: 'pkcs8' });
  }

  throw new Error(`Không nhận diện được Private Key Ed25519 (độ dài sau giải mã: ${buf.length} byte)`);
}

/**
 * Ký request / WebSocket handshake đúng chuẩn OpenAPI Exness (Ed25519):
 * - payload JSON có api_key, idempotency_key, timestamp (ms, NUMBER), sign_version (1, NUMBER), method, path, body_hash (base64url SHA-256)
 * - EXN-DATA = base64url(payload_bytes) (không padding "=")
 * - EXN-SIGN = base64url(Ed25519_sign(payload_bytes, private_key)) (ký trên raw JSON bytes)
 */
function signExnessRequest({ method, path, query = '', body = '', apiKey, privateKey, idempotencyKey = '' }) {
  const timestamp = Date.now(); // JSON number (milliseconds)
  const fullPath = query ? `${path}?${query}` : path;
  const bodyBuf = Buffer.isBuffer(body) ? body : Buffer.from(String(body || ''), 'utf8');
  const bodyHash = base64UrlEncode(crypto.createHash('sha256').update(bodyBuf).digest());

  const payloadObj = {
    api_key: apiKey,
    idempotency_key: idempotencyKey,
    timestamp,
    sign_version: 1,
    method: method.toUpperCase(),
    path: fullPath,
    body_hash: bodyHash,
  };
  const payloadBytes = Buffer.from(JSON.stringify(payloadObj), 'utf8');
  const exnData = base64UrlEncode(payloadBytes);
  const privKeyObj = parseEd25519PrivateKey(privateKey);
  const signature = crypto.sign(null, payloadBytes, privKeyObj);
  const exnSign = base64UrlEncode(signature);

  return {
    'User-Agent': USER_AGENT,
    'EXN-API-KEY': apiKey,
    'EXN-IDEMPOTENCY-KEY': idempotencyKey,
    'EXN-TIMESTAMP': String(timestamp),
    'EXN-SIGN-VERSION': '1',
    'EXN-DATA': exnData,
    'EXN-SIGN': exnSign,
  };
}

/**
 * Bước 1: Gọi Host Discovery API để lấy Access Point host cho Account ID.
 */
async function resolveAccessPoint({ accountId, apiKey, secretKey }) {
  const path = '/v1/trading/access-point';
  const query = `account_id=${encodeURIComponent(accountId)}`;
  const headers = signExnessRequest({
    method: 'GET',
    path,
    query,
    body: '',
    apiKey,
    privateKey: secretKey,
    idempotencyKey: '',
  });
  const hosts = [GATEWAY_HOST];
  if (!hosts.includes('https://api.exness-api.com')) hosts.push('https://api.exness-api.com');
  let res = null;
  let text = '';
  for (const h of hosts) {
    const url = `${h}${path}?${query}`;
    res = await fetch(url, { method: 'GET', headers });
    text = await res.text();
    const isHtml = text.trimStart().startsWith('<');
    if (res.ok && !isHtml) break;
    if (!isHtml) break; // Nếu JSON lỗi từ Exness thì dừng luôn để báo lỗi rõ
  }
  if (!res.ok) {
    throw new Error(`Host Discovery HTTP ${res.status}: ${text.slice(0, 240)}`);
  }
  let data = {};
  try { data = JSON.parse(text); } catch (e) {}
  const ap = data.access_point || data.host || data.accessPoint || data?.data?.access_point || data?.data?.host;
  if (!ap) {
    throw new Error(`Không tìm thấy access_point trong phản hồi Host Discovery: ${text.slice(0, 200)}`);
  }
  return String(ap).replace(/^https?:\/\//i, '').replace(/^wss?:\/\//i, '').split('/')[0].trim();
}


// ==================== HISTORICAL CANDLES (EXNESS OPENAPI 3.1.1) ====================
const EXNESS_TF_MAP = {
  '1m': 'M1', 'm1': 'M1', 'M1': 'M1',
  '3m': 'M3', 'm3': 'M3', 'M3': 'M3',
  '5m': 'M5', 'm5': 'M5', 'M5': 'M5',
  '10m': 'M10', 'm10': 'M10', 'M10': 'M10',
  '15m': 'M15', 'm15': 'M15', 'M15': 'M15',
  '30m': 'M30', 'm30': 'M30', 'M30': 'M30',
  '1h': 'H1', 'h1': 'H1', 'H1': 'H1',
  '2h': 'H2', 'h2': 'H2', 'H2': 'H2',
  '4h': 'H4', 'h4': 'H4', 'H4': 'H4',
  '1d': 'D1', 'd1': 'D1', 'D1': 'D1',
  '1w': 'W1', 'w1': 'W1', 'W1': 'W1',
  '1M': 'MN', 'mn': 'MN', 'MN': 'MN',
};
const EXNESS_TF_MS = {
  M1: 60000, M3: 180000, M5: 300000, M10: 600000, M15: 900000, M30: 1800000,
  H1: 3600000, H2: 7200000, H4: 14400000, D1: 86400000, W1: 604800000, MN: 2592000000,
};
let cachedApHost = { host: '', accountId: '', ts: 0 };
let cachedCandleLimit = { max: 500, accountId: '', ts: 0 };
const candleCache = new Map(); // key -> { ts, payload }

async function getCachedAccessPoint(creds) {
  const now = Date.now();
  if (cachedApHost.host && cachedApHost.accountId === creds.accountId && (now - cachedApHost.ts) < 30 * 60000) {
    return cachedApHost.host;
  }
  const ap = await resolveAccessPoint(creds);
  cachedApHost = { host: ap, accountId: creds.accountId, ts: now };
  return ap;
}

async function getExnessCandleLimit(apHost, creds) {
  const now = Date.now();
  if (cachedCandleLimit.accountId === creds.accountId && (now - cachedCandleLimit.ts) < 10 * 60000) {
    return cachedCandleLimit.max;
  }
  const path = `/v1/configuration/accounts/${encodeURIComponent(creds.accountId)}/limits`;
  try {
    const headers = signExnessRequest({
      method: 'GET', path, query: '', body: '',
      apiKey: creds.apiKey, privateKey: creds.secretKey, idempotencyKey: '',
    });
    const res = await fetch(`https://${apHost}${path}`, { method: 'GET', headers });
    if (res.ok) {
      const data = await res.json();
      const cand = Number(
        data?.candles?.max_count ?? data?.market_data?.max_candles ?? data?.candle_limit ??
        data?.limits?.candles_max_count ?? data?.max_candles ?? 0
      );
      if (Number.isFinite(cand) && cand >= 50) {
        cachedCandleLimit = { max: Math.min(cand, 2000), accountId: creds.accountId, ts: now };
        return cachedCandleLimit.max;
      }
    }
  } catch (_) {}
  cachedCandleLimit = { max: 500, accountId: creds.accountId, ts: now };
  return 500;
}

function normalizeExnessCandle(c) {
  if (!c) return null;
  const t = typeof c.time === 'number' ? (c.time < 1e12 ? c.time * 1000 : c.time) : Date.parse(c.time);
  if (!Number.isFinite(t)) return null;
  const src = (c.bid && typeof c.bid === 'object') ? c.bid : c;
  const o = Number(src.open), h = Number(src.high), l = Number(src.low), cl = Number(src.close);
  if (!Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(cl)) return null;
  return { t, o, h, l, c: cl, v: Number(c.volume) || 0 };
}

async function fetchExnessCandleHistory({ instrument, timeframe, days = 30, limit = 3000 }) {
  const { accountId, apiKey, secretKey } = currentCreds;
  if (!accountId || !apiKey || !secretKey) {
    throw new Error('Bridge chưa có đủ EXNESS_ACCOUNT_ID / EXNESS_API_KEY / EXNESS_PRIVATE_KEY');
  }
  const exTf = EXNESS_TF_MAP[timeframe] || 'M15';
  const stepMs = EXNESS_TF_MS[exTf] || 900000;
  const inst = String(instrument || 'XAUUSD').trim().toUpperCase();
  const safeDays = Math.max(1, Math.min(365, Number(days) || 30));
  const targetLim = Math.max(50, Math.min(7000, Number(limit) || 3000));
  const cacheKey = `${inst}|${exTf}|${safeDays}|${targetLim}`;
  const now = Date.now();
  const hit = candleCache.get(cacheKey);
  if (hit && (now - hit.ts) < (hit.ttlMs || 120000)) return hit.payload;

  const apHost = await getCachedAccessPoint(currentCreds);
  const maxPerReq = await getExnessCandleLimit(apHost, currentCreds);
  // v275: Giữ chunkCount <= 450, tăng trần trang (<= 28) & targetLim (<= 7000) để quét đủ 60 ngày M15
  let chunkCount = Math.max(100, Math.min(maxPerReq, 450));
  const fromStartMs = now - safeDays * 86400 * 1000;
  const path = `/v1/market-data/accounts/${encodeURIComponent(accountId)}/candles`;

  const byT = new Map();
  let cursorToMs = now;
  const maxPages = 28;
  const deadline = now + 30000;
  let emptyStreak = 0;
  let retriesLeft = 2;
  let stopReason = 'done';

  for (let pg = 0; pg < maxPages && cursorToMs > fromStartMs && byT.size < targetLim; pg++) {
    if (Date.now() > deadline && byT.size >= 80) {
      stopReason = 'deadline';
      break;
    }
    const chunkFromMs = Math.max(fromStartMs, cursorToMs - chunkCount * stepMs);
    if (chunkFromMs >= cursorToMs) {
      stopReason = 'start_reached';
      break;
    }
    const fromIso = new Date(chunkFromMs).toISOString();
    const toIso = new Date(cursorToMs).toISOString();
    const query = `instrument=${encodeURIComponent(inst)}&price_type=bid&timeframe=${encodeURIComponent(exTf)}&from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`;
    const headers = signExnessRequest({
      method: 'GET', path, query, body: '',
      apiKey, privateKey: secretKey, idempotencyKey: '',
    });
    let res, text = '';
    try {
      res = await fetch(`https://${apHost}${path}?${query}`, { method: 'GET', headers });
      text = await res.text();
    } catch (netErr) {
      if (retriesLeft > 0) {
        retriesLeft--;
        await new Promise(r => setTimeout(r, 300));
        pg--;
        continue;
      }
      if (byT.size >= 80) { stopReason = `net_err:${netErr?.message || 'fetch'}`; break; }
      throw netErr;
    }
    if (!res.ok) {
      if ((res.status === 400 || text.includes('TIME_RANGE') || text.includes('COUNT')) && chunkCount > 120) {
        chunkCount = Math.max(120, Math.floor(chunkCount / 2));
        pg--;
        continue;
      }
      if ((res.status === 429 || res.status >= 500) && retriesLeft > 0) {
        retriesLeft--;
        await new Promise(r => setTimeout(r, 350));
        pg--;
        continue;
      }
      if (byT.size >= 80) { stopReason = `http_${res.status}`; break; }
      throw new Error(`Exness candles HTTP ${res.status}: ${text.slice(0, 220)}`);
    }
    retriesLeft = 2;
    let data = {};
    try { data = JSON.parse(text); } catch (_) {}
    const arr = Array.isArray(data?.candles) ? data.candles : [];
    for (const rawC of arr) {
      const nc = normalizeExnessCandle(rawC);
      if (nc) byT.set(nc.t, nc);
    }
    if (arr.length === 0) {
      emptyStreak += 1;
      // Cuối tuần vàng nghỉ ~48h: chỉ dừng khi gặp >= 4 lượt trống liên tiếp
      if (emptyStreak >= 4) { stopReason = 'empty_streak'; break; }
    } else {
      emptyStreak = 0;
    }
    cursorToMs = chunkFromMs;
    if (pg + 1 < maxPages) await new Promise(r => setTimeout(r, 60));
  }

  const candles = Array.from(byT.values()).sort((a, b) => a.t - b.t).slice(-targetLim);
  const oldestT = candles.length ? candles[0].t : 0;
  const newestT = candles.length ? candles[candles.length - 1].t : 0;
  const partial = (exTf === 'M15' && safeDays >= 30 && candles.length < 1500);
  const ttlMs = partial ? 15000 : 120000;
  const payload = { ok: true, source: 'exness', instrument: inst, timeframe: exTf, days: safeDays, count: candles.length, maxPerReq, oldestT, newestT, partial, stopReason, candles };
  candleCache.set(cacheKey, { ts: now, ttlMs, payload });
  return payload;
}

// ==================== HTTP SERVER (/health + /api/candles + /api/ai-*) + WS SERVER ====================
const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
  } catch (e) {
    parsedUrl = new URL('/', `http://localhost:${PORT}`);
  }
  const pathname = parsedUrl.pathname;

  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      ok: true,
      version: SERVER_VERSION,
      exnessState,
      lastError,
      instruments: currentCreds.instruments,
      hasEnvCreds: hasEnvCreds(),
      hasGeminiKey: Boolean(getEnvGeminiKey()),
      geminiModel: AI_DEFAULT_MODEL,
      aiSignalCount: countAllAiSignals(),
      lastPrice,
      lastBid,
      lastAsk,
      lastTickTime,
      lastTicks,
      diag,
    }));
    return;
  }

  if (pathname === '/api/candles' && req.method === 'GET') {
    const inst = parsedUrl.searchParams.get('instrument') || 'XAUUSD';
    const tf = parsedUrl.searchParams.get('tf') || parsedUrl.searchParams.get('timeframe') || 'M15';
    const days = Number(parsedUrl.searchParams.get('days')) || (tf === '15m' || tf === 'M15' ? 30 : 60);
    const limit = Number(parsedUrl.searchParams.get('limit')) || 3000;
    try {
      const payload = await fetchExnessCandleHistory({ instrument: inst, timeframe: tf, days, limit });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(payload));
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: err?.message || 'Lỗi lấy nến lịch sử Exness' }));
    }
    return;
  }

  if (pathname === '/api/ai-signals' && req.method === 'GET') {
    const symParam = parsedUrl.searchParams.get('sym');
    if (symParam) {
      const symKey = normalizeSymKey(symParam);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, sym: symKey, signals: aiSignalsBySym[symKey] || [] }));
    } else {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, signalsBySym: aiSignalsBySym, count: countAllAiSignals() }));
    }
    return;
  }

  if (pathname === '/api/ai-signals' && req.method === 'DELETE') {
    const symParam = parsedUrl.searchParams.get('sym');
    if (symParam) {
      const symKey = normalizeSymKey(symParam);
      const cleared = (aiSignalsBySym[symKey] || []).length;
      aiSignalsBySym[symKey] = [];
      broadcast({ type: 'ai_signals_sync', sym: symKey, signals: [] });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, sym: symKey, cleared }));
    } else {
      const cleared = countAllAiSignals();
      aiSignalsBySym.PAXGUSDT = [];
      aiSignalsBySym.BTCUSDT = [];
      broadcast({ type: 'ai_signals_sync', sym: 'PAXGUSDT', signals: [] });
      broadcast({ type: 'ai_signals_sync', sym: 'BTCUSDT', signals: [] });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, cleared }));
    }
    return;
  }

  if (pathname === '/api/ai-scan' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const snapshot = body?.snapshot;
      if (!snapshot || typeof snapshot !== 'object') {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Thiếu dữ liệu snapshot biểu đồ.' }));
        return;
      }

      const apiKey = getEnvGeminiKey() || String(body?.apiKey || '').trim();
      if (!apiKey) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Chưa cấu hình GEMINI_API_KEY trên Render hoặc trên trình duyệt.' }));
        return;
      }

      const symKey = normalizeSymKey(snapshot.symbol);
      const tf = String(snapshot.activeTf || '15m').toLowerCase();
      const force = Boolean(body?.force);
      const minConfidence = Math.max(40, Math.min(95, Number(body?.minConfidence) || 65));
      const cooldownKey = `${symKey}|${tf}`;
      const now = Date.now();
      const lastRun = aiCooldownByKey[cooldownKey] || 0;

      if (!force && (now - lastRun) < AI_COOLDOWN_MS) {
        const waitSec = Math.ceil((AI_COOLDOWN_MS - (now - lastRun)) / 1000);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, added: false, cooldown: true, waitSec, reason: `Đang nghỉ cooldown ${waitSec}s cho ${symKey} ${tf}.` }));
        return;
      }

      aiCooldownByKey[cooldownKey] = now;
      const { parsed, model } = await runGeminiAutoScanOnServer({
        snapshot,
        apiKey,
        model: body?.model || AI_DEFAULT_MODEL,
      });

      const action = String(parsed.action || 'WAIT').toUpperCase();
      const confidence = Math.max(0, Math.min(100, Math.round(Number(parsed.confidence) || 0)));
      const side = action === 'BUY' ? 'long' : (action === 'SELL' ? 'short' : null);

      if (!side) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, added: false, reason: parsed.reason || 'Gemini khuyến nghị WAIT (đứng ngoài).', analysis: parsed, model }));
        return;
      }
      if (confidence < minConfidence) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, added: false, reason: `Độ tin cậy ${confidence}% thấp hơn ngưỡng ${minConfidence}%.`, analysis: parsed, model }));
        return;
      }

      const entry = Number(parsed.entry);
      const sl = Number(parsed.sl);
      const tp1 = Number(parsed.tp1);
      const risk = Math.abs(entry - sl);
      const tp2 = Number.isFinite(Number(parsed.tp2)) && Number(parsed.tp2) > 0
        ? Number(parsed.tp2)
        : (side === 'long' ? entry + risk * 2 : entry - risk * 2);
      const tp3 = Number.isFinite(Number(parsed.tp3)) && Number(parsed.tp3) > 0
        ? Number(parsed.tp3)
        : (side === 'long' ? entry + risk * 3 : entry - risk * 3);

      if (!isValidAiGeometry(side, entry, sl, tp1)) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, added: false, reason: 'Mức Entry/SL/TP từ Gemini không hợp lệ hình học.', analysis: parsed, model }));
        return;
      }

      if (isDuplicateAiSignal(symKey, tf, side, entry, now)) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, added: false, duplicate: true, reason: 'Tín hiệu trùng vùng giá với tín hiệu AI gần đây.', analysis: parsed, model }));
        return;
      }

      const rr1 = risk > 1e-8 ? Number((Math.abs(tp1 - entry) / risk).toFixed(2)) : 0;
      const sig = {
        id: `ai_auto_${symKey}_${tf}_${now}_${Math.floor(Math.random() * 1000)}`,
        sym: symKey,
        tf,
        setup: 'ai_auto',
        srcSetupLbl: 'AI Auto (Gemini)',
        side,
        time: now,
        entry,
        plannedEntry: entry,
        sl,
        tp1,
        tp2,
        tp3,
        rr1,
        grade: String(parsed.grade || (confidence >= 80 ? 'A' : (confidence >= 70 ? 'B' : 'C'))).toUpperCase(),
        aiConfidence: confidence,
        aiModel: model,
        entryTrigger: String(parsed.setupTag || parsed.reason || 'Gemini AI Auto Scan').slice(0, 120),
        reason: String(parsed.reason || '').slice(0, 260),
        invalidation: String(parsed.invalidation || '').slice(0, 180),
        status: 'pending',
        hitTp1: false,
        hitTp2: false,
        hitTp3: false,
        source: 'gemini_bridge',
      };

      if (!Array.isArray(aiSignalsBySym[symKey])) aiSignalsBySym[symKey] = [];
      aiSignalsBySym[symKey].unshift(sig);
      if (aiSignalsBySym[symKey].length > AI_MAX_SIGNALS_PER_SYM) {
        aiSignalsBySym[symKey] = aiSignalsBySym[symKey].slice(0, AI_MAX_SIGNALS_PER_SYM);
      }

      broadcast({ type: 'ai_signal', signal: sig });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, added: true, signal: sig, analysis: parsed, model }));
      return;
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err?.message || 'Lỗi quét AI trên server' }));
      return;
    }
  }

  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Exness GOLD-TRADING-SMC Bridge v2.1 (Gemini AI Auto Scan) is running.\n');
});

const wss = new WebSocket.Server({ server });

function broadcast(obj) {
  const raw = JSON.stringify(obj);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(raw);
    }
  }
}

function setExnessState(st, msg = '') {
  exnessState = st;
  if (st === 'error') lastError = msg;
  else if (st === 'connected' || st === 'subscribed') lastError = '';
  broadcast({ type: 'status', state: st, message: msg || st, instruments: currentCreds.instruments });
}

function normalizeTick(msg, fallbackInstrument) {
  if (!msg || typeof msg !== 'object') return null;
  const src = msg.tick || msg.data || msg.payload || msg;
  if (!src || typeof src !== 'object') return null;

  const bid = Number.isFinite(+src.bid) ? +src.bid : (Number.isFinite(+src.b) ? +src.b : null);
  const ask = Number.isFinite(+src.ask) ? +src.ask : (Number.isFinite(+src.a) ? +src.a : null);
  const price = Number.isFinite(+src.price)
    ? +src.price
    : (bid !== null && ask !== null ? (bid + ask) / 2 : (bid ?? ask));

  if (!Number.isFinite(price) || price <= 0) return null;
  const rawTime = src.time ?? src.timestamp ?? src.ts ?? msg.timestamp ?? Date.now();
  const time = Number.isFinite(+rawTime)
    ? (+rawTime < 1e12 ? +rawTime * 1000 : +rawTime)
    : (Date.parse(rawTime) || Date.now());

  return {
    type: 'tick',
    instrument: String(src.instrument || src.symbol || fallbackInstrument || 'XAUUSD').toUpperCase(),
    bid,
    ask,
    price,
    time,
  };
}

function stopExnessStream() {
  clearTimeout(reconnectTimer);
  reconnectTimer = null;
  if (exnessWs) {
    try { exnessWs.removeAllListeners(); exnessWs.close(); } catch (e) {}
    exnessWs = null;
  }
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  const wait = reconnectDelayMs;
  reconnectDelayMs = Math.min(30000, Math.round(reconnectDelayMs * 1.5));
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectExnessStream().catch((err) => {
      console.error('[Exness] Lỗi reconnect:', err.message);
      setExnessState('error', err.message);
      scheduleReconnect();
    });
  }, wait);
}

function detectWsSubprotocol(accessPoint, wsPath, { apiKey, secretKey }) {
  return new Promise((resolve) => {
    const signed = signExnessRequest({
      method: 'GET',
      path: wsPath,
      query: '',
      body: '',
      apiKey,
      privateKey: secretKey,
      idempotencyKey: '',
    });
    const req = https.request({
      hostname: accessPoint.split(':')[0],
      port: Number(accessPoint.split(':')[1] || 443),
      path: wsPath,
      method: 'GET',
      headers: {
        ...signed,
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64'),
      },
      timeout: 8000,
    });
    const done = (proto) => {
      try { req.destroy(); } catch (e) {}
      resolve(proto || '');
    };
    req.on('upgrade', (res, socket) => {
      const proto = String(res.headers['sec-websocket-protocol'] || '').split(',')[0].trim();
      try { socket.destroy(); } catch (e) {}
      resolve(proto);
    });
    req.on('response', (res) => {
      const proto = String(res.headers['sec-websocket-protocol'] || '').split(',')[0].trim();
      res.resume();
      done(proto);
    });
    req.on('error', () => done(''));
    req.on('timeout', () => done(''));
    req.end();
  });
}

async function connectExnessStream() {
  const { accountId, apiKey, secretKey, instruments } = currentCreds;
  const instList = parseInstrumentList(instruments);
  if (!accountId || !apiKey || !secretKey) {
    setExnessState('idle', 'Chưa đủ Account ID / API Key / Private Key');
    return;
  }
  stopExnessStream();
  setExnessState('connecting', `Đang tìm Access Point cho tài khoản ${accountId}...`);

  const accessPoint = await resolveAccessPoint({ accountId, apiKey, secretKey });
  const wsPath = `/v1/server-events/accounts/${encodeURIComponent(accountId)}/ws/ticks`;
  const headers = signExnessRequest({
    method: 'GET',
    path: wsPath,
    query: '',
    body: '',
    apiKey,
    privateKey: secretKey,
    idempotencyKey: '',
  });
  const wsUrl = `wss://${accessPoint}${wsPath}`;
  diag.lastWsUrl = wsUrl;
  console.log(`[Exness] Connecting ${wsUrl} ...`);

  let subproto = diag.serverSubprotocol || '';
  if (!subproto) {
    subproto = await detectWsSubprotocol(accessPoint, wsPath, { apiKey, secretKey });
    if (subproto) {
      diag.serverSubprotocol = subproto;
      console.log(`[Exness] Auto-detected Sec-WebSocket-Protocol: ${subproto}`);
    }
  }
  const freshHeaders = signExnessRequest({
    method: 'GET',
    path: wsPath,
    query: '',
    body: '',
    apiKey,
    privateKey: secretKey,
    idempotencyKey: '',
  });
  const ws = subproto
    ? new WebSocket(wsUrl, [subproto], { headers: freshHeaders, perMessageDeflate: false, handshakeTimeout: 10000 })
    : new WebSocket(wsUrl, { headers: freshHeaders, perMessageDeflate: false, handshakeTimeout: 10000 });
  exnessWs = ws;

  ws.on('upgrade', (res) => {
    const sp = res.headers && res.headers['sec-websocket-protocol'];
    if (sp) diag.serverSubprotocol = String(sp);
  });

  ws.on('open', () => {
    if (ws !== exnessWs) return;
    reconnectDelayMs = 2000;
    diag.lastOpenAt = new Date().toISOString();
    diag.lastUpgradeStatus = 101;
    diag.lastUpgradeBody = '';
    setExnessState('connected', `Đã nối Exness · đang đăng ký ${instList.join(', ')}`);
    const subPayload = {
      id: `ticks-multi-${Date.now()}`,
      subscribe: {
        event: 'ticks',
        instruments: instList,
        'send-last-ticks-on-subscribe': true,
      },
    };
    ws.send(JSON.stringify(subPayload));
    setExnessState('subscribed', `Đang nhận giá live ${instList.join(', ')}`);
  });

  ws.on('message', (data) => {
    if (ws !== exnessWs) return;
    let parsed = null;
    const rawStr = data.toString();
    diag.lastMsgPreview = rawStr.slice(0, 240);
    try { parsed = JSON.parse(rawStr); } catch (e) { return; }

    // Có thể Exness trả mảng ticks hoặc 1 object tick
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        const tick = normalizeTick(item, instList[0]);
        if (tick) {
          lastTicks[tick.instrument] = tick;
          lastPrice = tick.price;
          lastBid = tick.bid;
          lastAsk = tick.ask;
          lastTickTime = tick.time;
          updateAiSignalsWithTick(tick);
          broadcast(tick);
        }
      }
      return;
    }

    if (parsed.error || parsed.code >= 3000) {
      const errMsg = parsed.error?.message || parsed.message || JSON.stringify(parsed);
      console.error('[Exness] API error:', errMsg);
      setExnessState('error', errMsg);
      return;
    }

    const tick = normalizeTick(parsed, instList[0]);
    if (tick) {
      lastTicks[tick.instrument] = tick;
      lastPrice = tick.price;
      lastBid = tick.bid;
      lastAsk = tick.ask;
      lastTickTime = tick.time;
      updateAiSignalsWithTick(tick);
      broadcast(tick);
    }
  });

  ws.on('unexpected-response', (_req, res) => {
    if (ws !== exnessWs) return;
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8').slice(0, 300);
      diag.lastUpgradeStatus = res.statusCode;
      diag.lastUpgradeBody = body || res.statusMessage || '';
      const msg = `WS Upgrade HTTP ${res.statusCode}: ${body || res.statusMessage}`;
      console.error('[Exness]', msg);
      setExnessState('error', msg);
      stopExnessStream();
      scheduleReconnect();
    });
  });

  ws.on('error', (err) => {
    if (ws !== exnessWs) return;
    const detail = `${err.code ? err.code + ': ' : ''}${err.message || err}`;
    diag.lastErrorEvent = detail;
    console.error('[Exness] WS error:', detail);
    setExnessState('error', detail);
  });

  ws.on('close', (code, reason) => {
    if (ws !== exnessWs) return;
    const reasonStr = reason ? reason.toString() : '';
    diag.closeCount += 1;
    diag.lastCloseCode = code;
    diag.lastCloseReason = reasonStr;
    const msg = diag.lastErrorEvent
      ? `Exness 1006 · ${diag.lastErrorEvent}`
      : `Exness đóng kết nối (${code}) ${reasonStr}`.trim();
    console.warn('[Exness]', msg);
    setExnessState('error', msg);
    exnessWs = null;
    if (code === 1006 && !diag.lastUpgradeStatus) {
      fetch(`https://${accessPoint}${wsPath}`, { method: 'GET', headers: signExnessRequest({ method: 'GET', path: wsPath, query: '', body: '', apiKey, privateKey: secretKey, idempotencyKey: '' }) })
        .then(async (r) => {
          const b = (await r.text()).slice(0, 240);
          diag.httpProbe = { status: r.status, contentType: r.headers.get('content-type') || '', body: b };
        })
        .catch((pe) => {
          diag.httpProbe = { error: `${pe.code ? pe.code + ': ' : ''}${pe.message}` };
        });
    }
    scheduleReconnect();
  });
}

wss.on('connection', (client) => {
  client.send(JSON.stringify({ type: 'status', state: exnessState, message: lastError || exnessState, instruments: currentCreds.instruments }));
  for (const t of Object.values(lastTicks)) {
    client.send(JSON.stringify(t));
  }
  for (const [symKey, list] of Object.entries(aiSignalsBySym)) {
    if (Array.isArray(list) && list.length) {
      client.send(JSON.stringify({ type: 'ai_signals_sync', sym: symKey, signals: list.slice(0, 50) }));
    }
  }

  client.on('message', async (raw) => {
    let msg = null;
    try { msg = JSON.parse(raw.toString()); } catch (e) { return; }
    if (msg && msg.type === 'auth_and_subscribe') {
      // Ưu tiên thông tin trong .env; chỉ dùng key từ trình duyệt nếu .env chưa điền
      const envAcc = (process.env.EXNESS_ACCOUNT_ID || '').trim();
      const envApi = (process.env.EXNESS_API_KEY || '').trim();
      const envSec = (process.env.EXNESS_PRIVATE_KEY || '').trim();

      const nextAcc = envAcc || String(msg.accountId || '').trim();
      const nextApi = envApi || String(msg.apiKey || '').trim();
      const nextSec = envSec || String(msg.secretKey || '').trim();
      const nextInsts = parseInstrumentList(
        msg.instruments || [msg.instrument || 'XAUUSD', msg.btcInstrument || 'BTCUSD']
      );

      const changed = (
        nextAcc !== currentCreds.accountId ||
        nextApi !== currentCreds.apiKey ||
        nextSec !== currentCreds.secretKey ||
        nextInsts.join(',') !== currentCreds.instruments.join(',')
      );

      currentCreds = { accountId: nextAcc, apiKey: nextApi, secretKey: nextSec, instruments: nextInsts };

      if (!nextAcc || !nextApi || !nextSec) {
        setExnessState('idle', 'Vui lòng điền Account ID, API Key và Private Key (trong .env hoặc trên giao diện web)');
        return;
      }

      if (changed || !exnessWs || exnessWs.readyState === WebSocket.CLOSED) {
        try {
          await connectExnessStream();
        } catch (err) {
          console.error('[Exness] Connect failed:', err.message);
          setExnessState('error', err.message);
          scheduleReconnect();
        }
      }
    }
  });
});

server.listen(PORT, () => {
  console.log(`Exness GOLD-TRADING-SMC Bridge chạy tại http://localhost:${PORT} (ws://localhost:${PORT})`);
  if (hasEnvCreds()) {
    connectExnessStream().catch((err) => {
      console.error('[Exness] Khởi động lỗi:', err.message);
      setExnessState('error', err.message);
      scheduleReconnect();
    });
  } else {
    console.log('Chưa thấy đủ biến môi trường trong .env — sẽ chờ bạn nhập Account ID / API Key / Private Key từ giao diện web.');
  }
});
