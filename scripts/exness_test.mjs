/**
 * Read-only Exness API connection & signing test (Node 22+, zero npm deps).
 * Uses GitHub Secrets only — NEVER hardcode or commit real keys.
 *
 * Script version: v2 (safe key format diagnostics + 32/64-byte hex/base64 + PEM)
 */

import crypto from 'node:crypto';

const DEFAULT_BASE_URL = 'https://api.exness.com';

function b64urlNoPad(buf) {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function wrapSeedToEd25519Key(seed32) {
  const pkcs8Prefix = Buffer.from('302e020100300506032b657004220420', 'hex');
  const der = Buffer.concat([pkcs8Prefix, seed32]);
  return crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
}

function loadEd25519PrivateKey(rawInput) {
  let cleaned = String(rawInput || '').trim().replace(/\\n/g, '\n');
  // Strip accidental surrounding quotes from mobile copy-paste
  cleaned = cleaned.replace(/^["'`]+|["'`]+$/g, '').trim();
  if (!cleaned) {
    throw new Error('Thiếu EXN_PRIVATE_KEY trong Secrets.');
  }

  // 1) Standard PEM (PKCS#8)
  if (cleaned.includes('BEGIN PRIVATE KEY')) {
    const keyObj = crypto.createPrivateKey({ key: cleaned, format: 'pem' });
    if (keyObj.asymmetricKeyType !== 'ed25519') {
      throw new Error(`Private key không phải Ed25519 (nhận được: ${keyObj.asymmetricKeyType}).`);
    }
    return keyObj;
  }

  // 2) Raw hex (with optional 0x) or base64 (supports 32-byte seed, 64-byte seed+pubkey, or PKCS#8 DER)
  let compact = cleaned.replace(/\s+/g, '');
  if (compact.startsWith('0x') || compact.startsWith('0X')) {
    compact = compact.slice(2);
  }
  const isHex = /^[0-9a-fA-F]+$/.test(compact) && compact.length % 2 === 0;
  let bytes;
  if (isHex) {
    bytes = Buffer.from(compact, 'hex');
  } else {
    const normalized = compact.replace(/-/g, '+').replace(/_/g, '/');
    bytes = Buffer.from(normalized, 'base64');
  }

  if (bytes.length === 32) {
    console.log('ℹ️ Định dạng EXN_PRIVATE_KEY: 32-byte raw Ed25519 seed');
    return wrapSeedToEd25519Key(bytes);
  }
  if (bytes.length === 64) {
    console.log('ℹ️ Định dạng EXN_PRIVATE_KEY: 64-byte raw Ed25519 (seed + pubkey)');
    return wrapSeedToEd25519Key(bytes.subarray(0, 32));
  }

  try {
    const keyObj = crypto.createPrivateKey({ key: bytes, format: 'der', type: 'pkcs8' });
    if (keyObj.asymmetricKeyType !== 'ed25519') {
      throw new Error(`Private key không phải Ed25519 (nhận được: ${keyObj.asymmetricKeyType}).`);
    }
    console.log(`ℹ️ Định dạng EXN_PRIVATE_KEY: PKCS#8 DER (${bytes.length} bytes)`);
    return keyObj;
  } catch (err) {
    throw new Error(
      `Không đọc được EXN_PRIVATE_KEY (độ dài=${compact.length} ký tự, isHex=${isHex}, bytes=${bytes.length}). Lỗi gốc: ${err.message}`
    );
  }
}

function buildSignedHeaders({ apiKey, privateKey, method, pathWithQuery, body = '', idempotencyKey = '' }) {
  const timestamp = Date.now();
  const bodyBuf = Buffer.from(body, 'utf8');
  const bodyHash = b64urlNoPad(crypto.createHash('sha256').update(bodyBuf).digest());

  const payload = {
    api_key: apiKey,
    idempotency_key: idempotencyKey,
    timestamp,
    sign_version: 1,
    method: method.toUpperCase(),
    path: pathWithQuery,
    body_hash: bodyHash,
  };

  const payloadBytes = Buffer.from(JSON.stringify(payload), 'utf8');
  const signature = crypto.sign(null, payloadBytes, privateKey);

  return {
    Accept: 'application/json',
    'EXN-API-KEY': apiKey,
    'EXN-IDEMPOTENCY-KEY': idempotencyKey,
    'EXN-TIMESTAMP': String(timestamp),
    'EXN-SIGN-VERSION': '1',
    'EXN-DATA': b64urlNoPad(payloadBytes),
    'EXN-SIGN': b64urlNoPad(signature),
  };
}

async function signedGet(baseUrl, pathWithQuery, apiKey, privateKey) {
  const url = `${baseUrl.replace(/\/+$/, '')}${pathWithQuery}`;
  const headers = buildSignedHeaders({
    apiKey,
    privateKey,
    method: 'GET',
    pathWithQuery,
    body: '',
    idempotencyKey: '',
  });

  const res = await fetch(url, { method: 'GET', headers });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { ok: res.ok, status: res.status, url, json, text };
}

function pickAccessPointHost(json) {
  if (!json || typeof json !== 'object') return null;
  const candidates = [
    json.rest_base_url,
    json.api_base_url,
    json.base_url,
    json.access_point,
    json.host,
    json.url,
    json.data?.rest_base_url,
    json.data?.api_base_url,
    json.data?.base_url,
    json.data?.access_point,
    json.data?.host,
  ].filter((v) => typeof v === 'string' && v.trim());

  if (!candidates.length) return null;
  const raw = candidates[0].trim().replace(/\/+$/, '');
  return raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`;
}

async function sendTelegram(msg) {
  const token = String(process.env.TG_BOT_TOKEN || '').trim();
  const chatId = String(process.env.TG_CHAT_ID || '').trim();
  if (!token || !chatId) return;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: msg,
        disable_web_page_preview: true,
      }),
    });
    if (!res.ok) {
      console.warn(`⚠️ Không gửi được Telegram (HTTP ${res.status})`);
    }
  } catch (err) {
    console.warn('⚠️ Lỗi gửi Telegram:', err.message);
  }
}

async function main() {
  const apiKey = String(process.env.EXN_API_KEY || '').trim();
  const rawPrivateKey = process.env.EXN_PRIVATE_KEY || '';
  const accountId = String(process.env.EXN_ACCOUNT_ID || '').trim();
  let baseUrl = String(process.env.EXN_API_BASE_URL || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');

  const missing = [];
  if (!apiKey) missing.push('EXN_API_KEY');
  if (!String(rawPrivateKey).trim()) missing.push('EXN_PRIVATE_KEY');
  if (!accountId) missing.push('EXN_ACCOUNT_ID');
  if (missing.length) {
    throw new Error(`Thiếu GitHub Secret: ${missing.join(', ')}`);
  }

  console.log(`🔑 Kiểm tra khóa Exness [v2] (account_id=${accountId}, host=${baseUrl})`);
  const privateKey = loadEd25519PrivateKey(rawPrivateKey);
  console.log('✅ Đọc khóa Ed25519 hợp lệ.');

  // Step 1: Discover account-specific access point when using default host
  if (baseUrl === DEFAULT_BASE_URL) {
    const ap = await signedGet(
      baseUrl,
      `/v1/trading/access-point?account_id=${encodeURIComponent(accountId)}`,
      apiKey,
      privateKey
    );
    console.log(`🌐 Access Point check: HTTP ${ap.status}`);
    if (ap.ok) {
      const discovered = pickAccessPointHost(ap.json);
      if (discovered) {
        baseUrl = discovered;
        console.log(`✅ Đã tìm thấy Access Point riêng: ${baseUrl}`);
      } else {
        console.log('ℹ️ Access Point response keys:', ap.json ? Object.keys(ap.json).join(', ') : '(không phải JSON)');
      }
    } else {
      const errMsg = ap.json?.error?.message || ap.json?.error_message || ap.text.slice(0, 200);
      console.warn(`⚠️ Không lấy được Access Point (HTTP ${ap.status}): ${errMsg}`);
    }
  }

  // Step 2: Read account details (read-only)
  const acc = await signedGet(
    baseUrl,
    `/v1/configuration/accounts/${encodeURIComponent(accountId)}/account`,
    apiKey,
    privateKey
  );
  console.log(`📋 Account details: HTTP ${acc.status}`);

  if (!acc.ok) {
    const errMsg = acc.json?.error?.message || acc.json?.error_message || acc.text.slice(0, 300);
    const failText = `❌ Test Exness API thất bại\nTài khoản: ${accountId}\nHost: ${baseUrl}\nHTTP: ${acc.status}\nLỗi: ${errMsg}`;
    console.error(failText);
    await sendTelegram(failText);
    process.exitCode = 1;
    return;
  }

  const data = acc.json || {};
  const summaryLines = [
    '✅ Kết nối Exness API thành công (chỉ đọc, chưa đặt lệnh)',
    `Tài khoản: ${data.account_id ?? accountId}`,
    `Host: ${baseUrl}`,
    data.currency ? `Tiền tệ: ${data.currency}` : null,
    data.leverage ? `Đòn bẩy: ${data.leverage}` : null,
    data.margin_call_level ? `Margin Call: ${data.margin_call_level}%` : null,
    data.stop_out_level ? `Stop Out: ${data.stop_out_level}%` : null,
  ].filter(Boolean);

  // Step 3: Read API limits (read-only)
  const lim = await signedGet(
    baseUrl,
    `/v1/configuration/accounts/${encodeURIComponent(accountId)}/limits`,
    apiKey,
    privateKey
  );
  console.log(`⏱️ Rate limits: HTTP ${lim.status}`);
  if (lim.ok) {
    summaryLines.push('Rate Limits: Đọc OK');
  } else {
    summaryLines.push(`Rate Limits: HTTP ${lim.status}`);
  }

  const finalMsg = summaryLines.join('\n');
  console.log('\n' + finalMsg);
  await sendTelegram(finalMsg);
}

main().catch(async (err) => {
  console.error('❌ Lỗi:', err.message);
  await sendTelegram(`❌ Test Exness API lỗi: ${err.message}`);
  process.exitCode = 1;
});
