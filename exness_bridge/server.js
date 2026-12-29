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
const SERVER_VERSION = '2.0-multi-inst';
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

// ==================== HTTP SERVER (/health) + WS SERVER ====================
const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.url && req.url.startsWith('/health')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      ok: true,
      version: SERVER_VERSION,
      exnessState,
      lastError,
      instruments: currentCreds.instruments,
      hasEnvCreds: hasEnvCreds(),
      lastPrice,
      lastBid,
      lastAsk,
      lastTickTime,
      lastTicks,
      diag,
    }));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Exness GOLD-TRADING-SMC Bridge is running.\n');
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
