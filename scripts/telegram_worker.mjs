// Standalone 24/7 SMC M15 Telegram Alert Worker (Node 20+, zero dependencies)
// Runs on GitHub Actions every 15 minutes even when your browser/phone is closed.
// Required GitHub Secrets: TD_API_KEY, TG_BOT_TOKEN, TG_CHAT_ID

import fs from 'node:fs';
import path from 'node:path';

const STATE_FILE = path.resolve('.telegram_state.json');
const TD_KEY = (process.env.TD_API_KEY || '').trim();
const TG_TOKEN = (process.env.TG_BOT_TOKEN || '').trim();
const TG_CHAT = (process.env.TG_CHAT_ID || '').trim();

if (!TG_TOKEN || !TG_CHAT) {
  console.log('Missing TG_BOT_TOKEN or TG_CHAT_ID — exiting cleanly.');
  process.exit(0);
}

function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); }
  catch { return { sent: {} }; }
}
function saveState(st) {
  const keys = Object.keys(st.sent || {});
  if (keys.length > 200) {
    keys.sort((a, b) => (st.sent[b] || 0) - (st.sent[a] || 0));
    const trimmed = {};
    for (const k of keys.slice(0, 200)) trimmed[k] = st.sent[k];
    st.sent = trimmed;
  }
  fs.writeFileSync(STATE_FILE, JSON.stringify(st, null, 2));
}

function utcDayKey(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}
function utcWeekKey(ms) {
  const d = new Date(ms);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yr = t.getUTCFullYear();
  const wk = Math.ceil((((t - new Date(Date.UTC(yr, 0, 1))) / 86400000) + 1) / 7);
  return `${yr}-W${String(wk).padStart(2, '0')}`;
}

async function fetchTwelveDataM15() {
  if (!TD_KEY) return null;
  const url = `https://api.twelvedata.com/time_series?symbol=XAU/USD&interval=15min&outputsize=500&timezone=UTC&apikey=${encodeURIComponent(TD_KEY)}`;
  const res = await fetch(url);
  const d = await res.json();
  if (!res.ok || d?.status === 'error' || !Array.isArray(d?.values)) {
    console.error('Twelve Data error:', d?.message || res.status);
    return null;
  }
  return d.values.slice().reverse().map(r => {
    const dt = String(r.datetime || '').replace(' ', 'T');
    return { t: new Date(dt.endsWith('Z') ? dt : dt + 'Z').getTime(), o: +r.open, h: +r.high, l: +r.low, c: +r.close, v: +(r.volume || 1) };
  }).filter(b => Number.isFinite(b.t) && Number.isFinite(b.c));
}

async function fetchBinanceM15(sym) {
  const url = `https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=15m&limit=500`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const arr = await res.json();
  return Array.isArray(arr) ? arr.map(r => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] })) : null;
}

function detectLatestSmcM15(symLabel, m15, dec = 2) {
  if (!Array.isArray(m15) || m15.length < 80) return null;
  const dayMap = new Map(), wkMap = new Map();
  const add = (m, k, b) => {
    const cur = m.get(k);
    if (!cur) m.set(k, { h: b.h, l: b.l });
    else { if (b.h > cur.h) cur.h = b.h; if (b.l < cur.l) cur.l = b.l; }
  };
  for (const b of m15) { add(dayMap, utcDayKey(b.t), b); add(wkMap, utcWeekKey(b.t), b); }
  const dKeys = [...dayMap.keys()].sort(), wKeys = [...wkMap.keys()].sort();
  const prevDay = {}, prevWk = {};
  for (let i = 1; i < dKeys.length; i++) prevDay[dKeys[i]] = dayMap.get(dKeys[i - 1]);
  for (let i = 1; i < wKeys.length; i++) prevWk[wKeys[i]] = wkMap.get(wKeys[i - 1]);

  const atrArr = new Array(m15.length).fill(0);
  let trSum = 0;
  for (let k = 0; k < m15.length; k++) {
    const tr = k === 0 ? (m15[k].h - m15[k].l) : Math.max(m15[k].h - m15[k].l, Math.abs(m15[k].h - m15[k - 1].c), Math.abs(m15[k].l - m15[k - 1].c));
    if (k < 14) { trSum += tr; atrArr[k] = trSum / (k + 1); }
    else atrArr[k] = (atrArr[k - 1] * 13 + tr) / 14;
  }

  const SW_LEN = 25, PV_LEN = 3;
  let leg = 0, swingH = NaN, swingHCrossed = false, swingL = NaN, swingLCrossed = false;
  let lastMssH = NaN, lastMssL = NaN, simpleTrend = 0, lastBullFvg = -999, lastBearFvg = -999;
  let lastBsl = null, lastSsl = null, lastSigIdx = -999, latest = null;

  for (let i = SW_LEN + 2; i < m15.length; i++) {
    const b = m15[i];
    const atr = atrArr[i] || Math.max(0.5, b.c * 0.002);
    let isH = true, isL = true;
    const cH = m15[i - SW_LEN].h, cL = m15[i - SW_LEN].l;
    for (let k = i - SW_LEN + 1; k <= i; k++) { if (m15[k].h >= cH) isH = false; if (m15[k].l <= cL) isL = false; }
    const pLeg = leg;
    if (isH) leg = 0; else if (isL) leg = 1;
    if (leg !== pLeg) {
      if (leg === 1) { swingL = cL; swingLCrossed = false; }
      else { swingH = cH; swingHCrossed = false; }
    }
    if (Number.isFinite(swingH) && !swingHCrossed && b.h > swingH && b.c < swingH) lastBsl = { price: b.h, idx: i };
    else if (Number.isFinite(swingH) && !swingHCrossed && b.c > swingH) swingHCrossed = true;
    if (Number.isFinite(swingL) && !swingLCrossed && b.l < swingL && b.c > swingL) lastSsl = { price: b.l, idx: i };
    else if (Number.isFinite(swingL) && !swingLCrossed && b.c < swingL) swingLCrossed = true;

    if (i >= 2) {
      if (b.l > m15[i - 2].h && (b.l - m15[i - 2].h) >= atr * 0.2) lastBullFvg = i;
      if (b.h < m15[i - 2].l && (m15[i - 2].l - b.h) >= atr * 0.2) lastBearFvg = i;
    }
    const pIdx = i - PV_LEN;
    if (pIdx >= PV_LEN) {
      const phC = m15[pIdx].h, plC = m15[pIdx].l;
      let okH = true, okL = true;
      for (let k = pIdx - PV_LEN; k <= pIdx + PV_LEN; k++) { if (k === pIdx) continue; if (m15[k].h >= phC) okH = false; if (m15[k].l <= plC) okL = false; }
      if (okH) lastMssH = phC; if (okL) lastMssL = plC;
    }
    let bullMss = false, bearMss = false;
    if (Number.isFinite(lastMssH) && b.c > lastMssH) { if (simpleTrend <= 0 && (i - lastBullFvg) <= 5) { bullMss = true; simpleTrend = 1; } else if (simpleTrend === 0) simpleTrend = 1; lastMssH = NaN; }
    if (Number.isFinite(lastMssL) && b.c < lastMssL) { if (simpleTrend >= 0 && (i - lastBearFvg) <= 5) { bearMss = true; simpleTrend = -1; } else if (simpleTrend === 0) simpleTrend = -1; lastMssL = NaN; }

    const freshBsl = lastBsl && (i - lastBsl.idx) <= 24;
    const freshSsl = lastSsl && (i - lastSsl.idx) <= 24;
    let side = null, trigger = '', refExtreme = NaN;
    if (bearMss && freshBsl) { side = 'short'; trigger = 'Quét BSL + MSS Giảm'; refExtreme = Math.max(lastBsl.price, b.h); lastBsl = null; }
    else if (bullMss && freshSsl) { side = 'long'; trigger = 'Quét SSL + MSS Tăng'; refExtreme = Math.min(lastSsl.price, b.l); lastSsl = null; }
    if (!side || (i - lastSigIdx) < 3) continue;

    const pD = prevDay[utcDayKey(b.t)], pW = prevWk[utcWeekKey(b.t)];
    const entry = b.c;
    let sl, tp1, tp2, tpLabel;
    if (side === 'short') {
      sl = +(refExtreme + atr * 0.2).toFixed(dec);
      if (pD && pD.l < entry) { tp1 = +pD.l.toFixed(dec); tp2 = (pW && pW.l < tp1) ? +pW.l.toFixed(dec) : +(tp1 - Math.abs(entry - tp1) * 0.6).toFixed(dec); tpLabel = 'PDL / PWL'; }
      else if (pW && pW.l < entry) { tp1 = +pW.l.toFixed(dec); tp2 = +(tp1 - Math.abs(entry - tp1) * 0.6).toFixed(dec); tpLabel = 'PWL'; }
      else { const rd = Math.abs(sl - entry); tp1 = +(entry - rd * 1.5).toFixed(dec); tp2 = +(entry - rd * 2.5).toFixed(dec); tpLabel = '1.5R / 2.5R'; }
    } else {
      sl = +(refExtreme - atr * 0.2).toFixed(dec);
      if (pD && pD.h > entry) { tp1 = +pD.h.toFixed(dec); tp2 = (pW && pW.h > tp1) ? +pW.h.toFixed(dec) : +(tp1 + Math.abs(tp1 - entry) * 0.6).toFixed(dec); tpLabel = 'PDH / PWH'; }
      else if (pW && pW.h > entry) { tp1 = +pW.h.toFixed(dec); tp2 = +(tp1 + Math.abs(tp1 - entry) * 0.6).toFixed(dec); tpLabel = 'PWH'; }
      else { const rd = Math.abs(entry - sl); tp1 = +(entry + rd * 1.5).toFixed(dec); tp2 = +(entry + rd * 2.5).toFixed(dec); tpLabel = '1.5R / 2.5R'; }
    }
    const risk = Math.abs(entry - sl), rew = Math.abs(tp1 - entry);
    if (risk <= 0) continue;
    latest = { id: `smcm15_${symLabel}_${b.t}`, sym: symLabel, side, entry: +entry.toFixed(dec), sl, tp1, tp2, tpLabel, trigger, rr: +(rew / risk).toFixed(2), time: b.t };
    lastSigIdx = i;
  }
  return latest;
}

async function sendTelegram(msg) {
  const url = `https://api.telegram.org/bot${TG_TOKEN}/sendMessage`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: TG_CHAT, text: msg, parse_mode: 'HTML', disable_web_page_preview: true })
  });
  const d = await res.json();
  if (!d?.ok) console.error('Telegram send failed:', d);
  return Boolean(d?.ok);
}

async function main() {
  const st = loadState();
  const now = Date.now();
  const MAX_AGE_MS = 2 * 3600 * 1000;
  const jobs = [
    { label: 'XAUUSD', fetch: fetchTwelveDataM15, dec: 2, src: 'Twelve Data XAU/USD' },
    { label: 'BTCUSDT', fetch: () => fetchBinanceM15('BTCUSDT'), dec: 2, src: 'Binance BTCUSDT' }
  ];
  let changed = false;
  for (const j of jobs) {
    const bars = await j.fetch();
    if (!bars) continue;
    const sig = detectLatestSmcM15(j.label, bars, j.dec);
    if (!sig) continue;
    if (st.sent[sig.id] || (now - sig.time) > MAX_AGE_MS) continue;
    const sideTxt = sig.side === 'long' ? '🟢 BUY (LONG)' : '🔴 SELL (SHORT)';
    const tsVn = new Date(sig.time + 7 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC+7';
    const msg = [
      `<b>[SMC M15] ${sig.sym} — ${sideTxt}</b>`,
      `• Tín hiệu: <b>${sig.trigger}</b>`,
      `• Entry: <code>${sig.entry}</code>`,
      `• SL: <code>${sig.sl}</code>`,
      `• TP1 (${sig.tpLabel.split(' ')[0]}): <code>${sig.tp1}</code> (R:R ${sig.rr})`,
      `• TP2: <code>${sig.tp2}</code>`,
      `• Khối lượng Bot: 0.005 lot · Không kéo BE`,
      `• Nguồn: ${j.src} · ${tsVn}`
    ].join('\n');
    const ok = await sendTelegram(msg);
    if (ok) { st.sent[sig.id] = now; changed = true; console.log('Sent Telegram alert:', sig.id); }
  }
  if (changed) saveState(st);
}
main().catch(e => { console.error(e); process.exit(1); });
