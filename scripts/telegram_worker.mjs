// Standalone 24/7 Telegram Alert & Report Worker (Node 20+, zero dependencies)
// Runs every 15 minutes via Google Apps Script (workflow_dispatch) or immediately on new signal / closed trade.
// Required GitHub Secrets: TD_API_KEY, TG_BOT_TOKEN, TG_CHAT_ID
// Strategies synced with web 49Trading:
//   - XAUUSD (100% Twelve Data XAU/USD — không trộn PAXGUSDT): SMC M15 + 1H PK kép + H4/M15
//   - BTCUSDT (100% Binance): SMC M15 + H4/M15

import fs from 'node:fs';
import path from 'node:path';

const STATE_FILE = path.resolve('.telegram_state.json');
const TD_KEY = (process.env.TD_API_KEY || '').trim();
const TG_TOKEN = (process.env.TG_BOT_TOKEN || '').trim();
const TG_CHAT = (process.env.TG_CHAT_ID || '').trim();
const EVENT_NAME = (process.env.GITHUB_EVENT_NAME || '').trim();
const FIXED_LOT = 0.005;
const BOT_MIN_PROFIT_USD = 10;
const REPORT_INTERVAL_MS = 60 * 60 * 1000; // V126: Gửi tổng kết định kỳ mỗi 60 phút (tránh spam 15 phút/lần)

if (!TG_TOKEN || !TG_CHAT) {
  console.log('Missing TG_BOT_TOKEN or TG_CHAT_ID — exiting cleanly.');
  process.exit(0);
}

function loadState() {
  try {
    const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return {
      sent: raw && typeof raw.sent === 'object' && raw.sent ? raw.sent : {},
      closedSent: raw && typeof raw.closedSent === 'object' && raw.closedSent ? raw.closedSent : {},
      msgIds: raw && typeof raw.msgIds === 'object' && raw.msgIds ? raw.msgIds : {},
      tp1Sent: raw && typeof raw.tp1Sent === 'object' && raw.tp1Sent ? raw.tp1Sent : {},
      tp2Sent: raw && typeof raw.tp2Sent === 'object' && raw.tp2Sent ? raw.tp2Sent : {},
      tp3Sent: raw && typeof raw.tp3Sent === 'object' && raw.tp3Sent ? raw.tp3Sent : {},
      pendingMsgIds: raw && typeof raw.pendingMsgIds === 'object' && raw.pendingMsgIds ? raw.pendingMsgIds : {},
      activatedSent: raw && typeof raw.activatedSent === 'object' && raw.activatedSent ? raw.activatedSent : {},
      chochSent: raw && typeof raw.chochSent === 'object' && raw.chochSent ? raw.chochSent : {},
      cancelledSent: raw && typeof raw.cancelledSent === 'object' && raw.cancelledSent ? raw.cancelledSent : {},
      slSent: raw && typeof raw.slSent === 'object' && raw.slSent ? raw.slSent : {},
      lastReportAt: Number(raw?.lastReportAt) || 0
    };
  } catch {
    return { sent: {}, closedSent: {}, msgIds: {}, tp1Sent: {}, tp2Sent: {}, tp3Sent: {}, slSent: {}, pendingMsgIds: {}, activatedSent: {}, chochSent: {}, cancelledSent: {}, lastReportAt: 0 };
  }
}

function trimMap(obj, max = 250) {
  const keys = Object.keys(obj || {});
  if (keys.length <= max) return obj || {};
  keys.sort((a, b) => (obj[b] || 0) - (obj[a] || 0));
  const out = {};
  for (const k of keys.slice(0, max)) out[k] = obj[k];
  return out;
}

function saveState(st) {
  st.sent = trimMap(st.sent, 250);
  st.closedSent = trimMap(st.closedSent, 250);
  st.msgIds = trimMap(st.msgIds, 250);
  st.tp1Sent = trimMap(st.tp1Sent, 250);
  st.tp2Sent = trimMap(st.tp2Sent, 250);
  st.tp3Sent = trimMap(st.tp3Sent, 250);
  st.slSent = trimMap(st.slSent, 250);
  st.pendingMsgIds = trimMap(st.pendingMsgIds, 250);
  st.activatedSent = trimMap(st.activatedSent, 250);
  st.chochSent = trimMap(st.chochSent, 250);
  st.cancelledSent = trimMap(st.cancelledSent, 250);
  fs.writeFileSync(STATE_FILE, JSON.stringify(st, null, 2));
}

function utcDayKey(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}
function vnDayKey(ms) {
  const d = new Date(ms + 7 * 3600 * 1000);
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
function fmtVn(ms) {
  if (!ms) return '—';
  const d = new Date(ms + 7 * 3600 * 1000);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}
function fmtSigned(n, dec = 2) {
  const v = Number(n) || 0;
  return `${v >= 0 ? '+' : ''}${v.toFixed(dec)}`;
}
function fmtSignedUsd(n) {
  const v = Number(n) || 0;
  return `${v >= 0 ? '+' : '-'}$${Math.abs(v).toFixed(2)}`;
}

// ===== Indicators (100% synced with app.js) =====
function calcEMA(arr, period) {
  const out = new Array(arr.length).fill(null);
  if (arr.length < period) return out;
  const k = 2 / (period + 1);
  let s = 0;
  for (let i = 0; i < period; i++) s += arr[i].c;
  out[period - 1] = s / period;
  for (let i = period; i < arr.length; i++) {
    out[i] = arr[i].c * k + out[i - 1] * (1 - k);
  }
  return out;
}

function calcATR(arr, period = 14) {
  const out = new Array(arr.length).fill(null);
  if (arr.length < period + 1) return out;
  const tr = [arr[0].h - arr[0].l];
  for (let i = 1; i < arr.length; i++) {
    tr.push(Math.max(
      arr[i].h - arr[i].l,
      Math.abs(arr[i].h - arr[i - 1].c),
      Math.abs(arr[i].l - arr[i - 1].c)
    ));
  }
  let s = 0;
  for (let i = 1; i <= period; i++) s += tr[i];
  out[period] = s / period;
  for (let i = period + 1; i < arr.length; i++) {
    out[i] = (out[i - 1] * (period - 1) + tr[i]) / period;
  }
  return out;
}

function calcRSI(arr, period = 14) {
  const out = new Array(arr.length).fill(null);
  if (arr.length <= period) return out;
  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const d = arr[i].c - arr[i - 1].c;
    if (d > 0) gains += d; else losses -= d;
  }
  let avgG = gains / period, avgL = losses / period;
  out[period] = avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
  for (let i = period + 1; i < arr.length; i++) {
    const d = arr[i].c - arr[i - 1].c;
    avgG = (avgG * (period - 1) + (d > 0 ? d : 0)) / period;
    avgL = (avgL * (period - 1) + (d < 0 ? -d : 0)) / period;
    out[i] = avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
  }
  return out;
}

function calcMACD(arr, fast = 12, slow = 26, sig = 9) {
  const ef = calcEMA(arr, fast);
  const es = calcEMA(arr, slow);
  const macdLine = arr.map((_, i) => (ef[i] != null && es[i] != null) ? (ef[i] - es[i]) : 0);
  const sigLine = calcEMA(macdLine.map(v => ({ c: v })), sig);
  const hist = macdLine.map((m, i) => m - (sigLine[i] || 0));
  return { macdLine, sigLine, hist };
}

function isReversalCandleDiv(arr, i, isLong) {
  if (i < 1 || !arr[i] || !arr[i - 1]) return false;
  const c = arr[i], p = arr[i - 1];
  const rng = Math.max(1e-9, c.h - c.l);
  const body = Math.abs(c.c - c.o);
  const lw = (Math.min(c.o, c.c) - c.l) / rng;
  const uw = (c.h - Math.max(c.o, c.c)) / rng;
  if (isLong) {
    return (lw >= 0.42 && c.c >= c.o - rng * 0.1) ||
           (c.c > c.o && p.c < p.o && c.c >= p.o && body >= rng * 0.45) ||
           (p.c < p.o && c.c > c.o && c.c > (p.o + p.c) / 2 && body / rng >= 0.45);
  }
  return (uw >= 0.42 && c.c <= c.o + rng * 0.1) ||
         (c.c < c.o && p.c > p.o && c.c <= p.o && body >= rng * 0.45) ||
         (p.c > p.o && c.c < c.o && c.c < (p.o + p.c) / 2 && body / rng >= 0.45);
}

function detectRsiMacdDivAt(arr, rsiArr, macdObj, i) {
  if (i < 42 || !arr[i] || !rsiArr || !macdObj) return null;
  const prevStart = Math.max(5, i - 45);
  const prevEnd = i - 6;
  let prevLowIdx = prevStart, prevHighIdx = prevStart;
  for (let k = prevStart; k <= prevEnd; k++) {
    if (arr[k].l < arr[prevLowIdx].l) prevLowIdx = k;
    if (arr[k].h > arr[prevHighIdx].h) prevHighIdx = k;
  }
  const curWin = arr.slice(i - 3, i + 1);
  const curLow = Math.min(...curWin.map(b => b.l));
  const curHigh = Math.max(...curWin.map(b => b.h));
  const ml = macdObj.macdLine, hs = macdObj.hist;

  const priceLL = curLow <= arr[prevLowIdx].l * 1.002;
  const rsiBull = priceLL && rsiArr[i] > (rsiArr[prevLowIdx] || 50) + 2 && (rsiArr[prevLowIdx] || 50) <= 42;
  const macdBull = priceLL && (ml[i] > ml[prevLowIdx] || hs[i] > hs[prevLowIdx]);
  if (isReversalCandleDiv(arr, i, true) && rsiBull && macdBull) {
    return { isLong: true, swingExtreme: curLow, tag: 'Đảo chiều + PK RSI/MACD' };
  }
  const priceHH = curHigh >= arr[prevHighIdx].h * 0.998;
  const rsiBear = priceHH && rsiArr[i] < (rsiArr[prevHighIdx] || 50) - 2 && (rsiArr[prevHighIdx] || 50) >= 58;
  const macdBear = priceHH && (ml[i] < ml[prevHighIdx] || hs[i] < hs[prevHighIdx]);
  if (isReversalCandleDiv(arr, i, false) && rsiBear && macdBear) {
    return { isLong: false, swingExtreme: curHigh, tag: 'Đảo chiều + PK RSI/MACD' };
  }
  return null;
}

function getFibRetracementTargets(contract, arr, i, isLong, entry, minUsd = BOT_MIN_PROFIT_USD) {
  const minDist = minUsd / Math.max(1e-9, FIXED_LOT * contract); // XAU: 20 giá | BTC: 2000 giá
  const wArr = arr.slice(Math.max(0, i - 60), i + 1);
  const sHi = Math.max(...wArr.map(b => b.h));
  const sLo = Math.min(...wArr.map(b => b.l));
  const span = Math.max(minDist, sHi - sLo);
  const fib50 = isLong ? (sLo + span * 0.5) : (sHi - span * 0.5);
  const fib618 = isLong ? (sLo + span * 0.618) : (sHi - span * 0.618);
  const fib786 = isLong ? (sLo + span * 0.786) : (sHi - span * 0.786);
  const minTp = isLong ? (entry + minDist) : (entry - minDist);

  let tp1 = isLong ? Math.max(fib50, minTp) : Math.min(fib50, minTp);
  let tpLabel = 'Fib 0.5';
  if (isLong && fib50 < minTp && fib618 >= minTp) { tp1 = fib618; tpLabel = 'Fib 0.618'; }
  else if (!isLong && fib50 > minTp && fib618 <= minTp) { tp1 = fib618; tpLabel = 'Fib 0.618'; }
  else if (isLong && fib618 < minTp) { tp1 = minTp; tpLabel = `Fib 0.5+ ($${minUsd})`; }
  else if (!isLong && fib618 > minTp) { tp1 = minTp; tpLabel = `Fib 0.5+ ($${minUsd})`; }

  const tp2 = isLong ? Math.max(fib618, tp1 + minDist * 0.4) : Math.min(fib618, tp1 - minDist * 0.4);
  const tp3 = isLong ? Math.max(fib786, tp2 + minDist * 0.5) : Math.min(fib786, tp2 - minDist * 0.5);
  return { tp1, tp2, tp3, tpLabel };
}

// ===== Market data fetchers =====
async function fetchTwelveData(interval, outputsize = 500) {
  if (!TD_KEY) return null;
  try {
    const url = `https://api.twelvedata.com/time_series?symbol=XAU/USD&interval=${interval}&outputsize=${outputsize}&timezone=UTC&apikey=${encodeURIComponent(TD_KEY)}`;
    const res = await fetch(url);
    const d = await res.json();
    if (!res.ok || d?.status === 'error' || !Array.isArray(d?.values)) {
      console.error(`Twelve Data (${interval}) error:`, d?.message || res.status);
      return null;
    }
    const bars = d.values.slice().reverse().map(r => {
      const dt = String(r.datetime || '').replace(' ', 'T');
      return { t: new Date(dt.endsWith('Z') ? dt : dt + 'Z').getTime(), o: +r.open, h: +r.high, l: +r.low, c: +r.close, v: +(r.volume || 1) };
    }).filter(b => Number.isFinite(b.t) && Number.isFinite(b.c));
    return bars.length >= 80 ? bars : null;
  } catch (e) {
    console.error(`Twelve Data (${interval}) exception:`, e?.message || e);
    return null;
  }
}

async function fetchBinance(sym, interval, limit = 500) {
  try {
    const url = `https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=${interval}&limit=${limit}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const arr = await res.json();
    const bars = Array.isArray(arr) ? arr.map(r => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] })) : [];
    return bars.length >= 80 ? bars : null;
  } catch (e) {
    console.error(`Binance ${sym} (${interval}) exception:`, e?.message || e);
    return null;
  }
}

async function fetchGoldData() {
  // Toàn bộ tín hiệu XAUUSD dùng DUY NHẤT nguồn Twelve Data (không trộn PAXGUSDT)
  const m15 = await fetchTwelveData('15min', 500);
  const h1 = await fetchTwelveData('1h', 300);
  const h4 = await fetchTwelveData('4h', 200);
  if (!m15 || !h1 || !h4) {
    console.error('Twelve Data incomplete (m15/h1/h4) — skipping XAUUSD to avoid mixing feeds.');
    return null;
  }
  return { m15, h1, h4, src: 'Twelve Data' };
}

// ===== Strategy 1: SMC M15 (TradingView Swing 25 · MSS 3 Close · FVG Filter) =====
function analyzeSmcM15(symLabel, m15, dec = 2) {
  if (!Array.isArray(m15) || m15.length < 80) return { signals: [], lastPrice: null };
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
  let lastBsl = null, lastSsl = null, active = null;
  const signals = [];

  const closeActive = (closeTime, closePrice, reason, statusOv = null) => {
    if (!active) return;
    const delta = active.side === 'long' ? (closePrice - active.entry) : (active.entry - closePrice);
    active.status = statusOv || (delta >= 0 ? 'win' : 'loss');
    active.closeTime = closeTime;
    active.closePrice = +closePrice.toFixed(dec);
    active.closeReason = reason;
    active.priceDelta = +delta.toFixed(dec);
    signals.push(active);
    active = null;
  };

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
    let bslNow = false, sslNow = false;
    if (Number.isFinite(swingH) && !swingHCrossed && b.h > swingH && b.c < swingH) { bslNow = true; lastBsl = { price: b.h, idx: i }; }
    else if (Number.isFinite(swingH) && !swingHCrossed && b.c > swingH) swingHCrossed = true;
    if (Number.isFinite(swingL) && !swingLCrossed && b.l < swingL && b.c > swingL) { sslNow = true; lastSsl = { price: b.l, idx: i }; }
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

    if (active) {
      if (active.side === 'short') {
        if (b.h >= active.sl) closeActive(b.t, active.sl, 'Chạm SL', 'loss');
        else if (sslNow) closeActive(b.t, b.c, 'Hoàn thành SSL');
        else if (b.l <= active.tp1) closeActive(b.t, active.tp1, `Chạm TP1 (${active.tpLabel.split(' ')[0]})`, 'win');
        else if (bullMss) closeActive(b.t, b.c, 'Đảo chiều MSS Tăng');
      } else {
        if (b.l <= active.sl) closeActive(b.t, active.sl, 'Chạm SL', 'loss');
        else if (bslNow) closeActive(b.t, b.c, 'Hoàn thành BSL');
        else if (b.h >= active.tp1) closeActive(b.t, active.tp1, `Chạm TP1 (${active.tpLabel.split(' ')[0]})`, 'win');
        else if (bearMss) closeActive(b.t, b.c, 'Đảo chiều MSS Giảm');
      }
    }

    if (!active) {
      const freshBsl = lastBsl && (i - lastBsl.idx) <= 40;
      const freshSsl = lastSsl && (i - lastSsl.idx) <= 40;
      let side = null, trigger = '', refExtreme = NaN;
      if (bearMss && freshBsl) { side = 'short'; trigger = 'Quét BSL + MSS Giảm'; refExtreme = Math.max(lastBsl.price, b.h); lastBsl = null; }
      else if (bullMss && freshSsl) { side = 'long'; trigger = 'Quét SSL + MSS Tăng'; refExtreme = Math.min(lastSsl.price, b.l); lastSsl = null; }
      else if (bearMss) { side = 'short'; trigger = 'Simple MSS Giảm (M15)'; refExtreme = Math.max(b.h, m15[i - 1].h, m15[Math.max(0, i - 2)].h); }
      else if (bullMss) { side = 'long'; trigger = 'Simple MSS Tăng (M15)'; refExtreme = Math.min(b.l, m15[i - 1].l, m15[Math.max(0, i - 2)].l); }
      if (!side) continue;

      const pD = prevDay[utcDayKey(b.t)], pW = prevWk[utcWeekKey(b.t)];
      const entry = b.c;
      let sl, tp1, tp2, tp3, tpLabel;
      if (side === 'short') {
        sl = +(refExtreme + atr * 0.25).toFixed(dec);
        if (sl <= entry) sl = +(entry + atr * 1.2).toFixed(dec);
        if (pD && pD.l < entry) { tp1 = +pD.l.toFixed(dec); tp2 = (pW && pW.l < tp1) ? +pW.l.toFixed(dec) : +(tp1 - Math.abs(entry - tp1) * 0.6).toFixed(dec); tp3 = +(tp2 - Math.abs(tp1 - tp2) * 0.8).toFixed(dec); tpLabel = 'PDL / PWL'; }
        else if (pW && pW.l < entry) { tp1 = +pW.l.toFixed(dec); tp2 = +(tp1 - Math.abs(entry - tp1) * 0.6).toFixed(dec); tp3 = +(tp2 - Math.abs(tp1 - tp2) * 0.8).toFixed(dec); tpLabel = 'PWL'; }
        else { const rd = Math.abs(sl - entry); tp1 = +(entry - rd * 1.5).toFixed(dec); tp2 = +(entry - rd * 2.5).toFixed(dec); tp3 = +(entry - rd * 3.5).toFixed(dec); tpLabel = '1.5R / 2.5R'; }
      } else {
        sl = +(refExtreme - atr * 0.25).toFixed(dec);
        if (sl >= entry) sl = +(entry - atr * 1.2).toFixed(dec);
        if (pD && pD.h > entry) { tp1 = +pD.h.toFixed(dec); tp2 = (pW && pW.h > tp1) ? +pW.h.toFixed(dec) : +(tp1 + Math.abs(tp1 - entry) * 0.6).toFixed(dec); tp3 = +(tp2 + Math.abs(tp2 - tp1) * 0.8).toFixed(dec); tpLabel = 'PDH / PWH'; }
        else if (pW && pW.h > entry) { tp1 = +pW.h.toFixed(dec); tp2 = +(tp1 + Math.abs(tp1 - entry) * 0.6).toFixed(dec); tp3 = +(tp2 + Math.abs(tp2 - tp1) * 0.8).toFixed(dec); tpLabel = 'PWH'; }
        else { const rd = Math.abs(entry - sl); tp1 = +(entry + rd * 1.5).toFixed(dec); tp2 = +(entry + rd * 2.5).toFixed(dec); tp3 = +(entry + rd * 3.5).toFixed(dec); tpLabel = '1.5R / 2.5R'; }
      }
      const risk = Math.abs(entry - sl), rew = Math.abs(tp1 - entry);
      if (risk <= 0) continue;
      active = {
        id: `smcm15_${symLabel}_${b.t}`,
        sym: symLabel, setupTag: 'SMC M15', side, entry: +entry.toFixed(dec), sl, tp1, tp2, tp3, tpLabel,
        trigger, rr: +(rew / risk).toFixed(2), time: b.t,
        status: 'open', closeTime: null, closePrice: null, closeReason: 'Đang mở', priceDelta: null
      };
    }
  }
  if (active) signals.push(active);
  signals.sort((a, b) => (b.time || 0) - (a.time || 0));
  return { signals, lastPrice: m15[m15.length - 1].c };
}

// ===== Strategy 2: 1H PK kép RSI(14) + MACD(12,26,9) + Fib >= 0.5 (XAUUSD) =====
function analyzeH1Div(symLabel, h1, contract = 100, dec = 2, h4 = []) {
  if (!Array.isArray(h1) || h1.length < 65) return [];
  const rsi = calcRSI(h1, 14);
  const macdObj = calcMACD(h1, 12, 26, 9);
  const atr = calcATR(h1, 14);
  const out = [];
  let lastIdx = -99;
  for (let i = 60; i < h1.length - 1; i++) {
    if (i - lastIdx < 10) continue;
    const div = detectRsiMacdDivAt(h1, rsi, macdObj, i);
    if (!div) continue;
    const c = h1[i];
    // V126: Đồng bộ giờ chặn 02:00–06:59 UTC+7 với app.js
    const hrUtc7 = new Date(c.t + 7 * 3600 * 1000).getUTCHours();
    if (hrUtc7 >= 1 && hrUtc7 < 7) continue; // V10.5: 01:00-06:59 UTC+7
    const isLong = div.isLong;
    // V126: Đồng bộ Strict H4 Trend (EMA20/50) với app.js — chặn hoàn toàn BUY/SELL ngược H4
    if (Array.isArray(h4) && h4.length >= 30) {
      let hi4 = -1;
      for (let k = h4.length - 1; k >= 0; k--) { if (h4[k].t <= c.t) { hi4 = k; break; } }
      if (hi4 >= 25) {
        const sub4 = h4.slice(Math.max(0, hi4 - 60), hi4 + 1);
        const e20 = _calcEmaTw(sub4, 20), e50 = _calcEmaTw(sub4, 50), n4 = sub4.length - 1;
        if (e20[n4] != null && e50[n4] != null) {
          const up4 = e20[n4] > e50[n4] && sub4[n4].c >= e50[n4] * 0.998;
          const dn4 = e20[n4] < e50[n4] && sub4[n4].c <= e50[n4] * 1.002;
          if ((isLong && dn4) || (!isLong && up4)) continue;
        }
      }
    }
    const entry = c.c;
    const a = atr[i] || entry * 0.004;
    const buf = Math.max(a * 0.15, entry * 0.0006);
    const sl = isLong ? (div.swingExtreme - buf) : (div.swingExtreme + buf);
    const slDist = Math.abs(entry - sl);
    if (slDist <= entry * 0.0008) continue;
    const fib = getFibRetracementTargets(contract, h1, i, isLong, entry, BOT_MIN_PROFIT_USD);
    let status = 'open', closeTime = null, closePrice = null, closeReason = 'Đang mở';
    let hitTp1 = false;
    for (let j = i + 1; j < Math.min(h1.length, i + 180); j++) {
      if (isLong) {
        if (!hitTp1 && h1[j].l <= sl) { status = 'loss'; closePrice = sl; closeTime = h1[j].t; closeReason = 'Chạm SL'; break; }
        if (!hitTp1 && h1[j].h >= fib.tp1) { status = 'win'; hitTp1 = true; closePrice = fib.tp1; closeTime = h1[j].t; closeReason = 'Chạm TP1 (Fib)'; }
        if (hitTp1 && h1[j].l <= sl) break;
      } else {
        if (!hitTp1 && h1[j].h >= sl) { status = 'loss'; closePrice = sl; closeTime = h1[j].t; closeReason = 'Chạm SL'; break; }
        if (!hitTp1 && h1[j].l <= fib.tp1) { status = 'win'; hitTp1 = true; closePrice = fib.tp1; closeTime = h1[j].t; closeReason = 'Chạm TP1 (Fib)'; }
        if (hitTp1 && h1[j].h >= sl) break;
      }
    }
    const priceDelta = closePrice != null ? +(isLong ? closePrice - entry : entry - closePrice).toFixed(dec) : null;
    out.push({
      id: `h1div_${symLabel}_${c.t}`,
      sym: symLabel, setupTag: '1H PK kép', side: isLong ? 'long' : 'short',
      entry: +entry.toFixed(dec), sl: +sl.toFixed(dec), tp1: +fib.tp1.toFixed(dec), tp2: +fib.tp2.toFixed(dec), tp3: +fib.tp3.toFixed(dec),
      hitTp1, tpLabel: fib.tpLabel, trigger: div.tag, rr: +(Math.abs(fib.tp1 - entry) / Math.max(1e-6, slDist)).toFixed(2),
      time: c.t, status, closeTime, closePrice: closePrice != null ? +closePrice.toFixed(dec) : null, closeReason, priceDelta
    });
    lastIdx = i;
  }
  out.sort((a, b) => (b.time || 0) - (a.time || 0));
  return out;
}


// ===== Strategy 3: H4/M15 (cùng nguồn dữ liệu với SMC M15 & 1H PK kép) =====
function getHtfBiasAt(htfArr, targetT) {
  if (!Array.isArray(htfArr) || htfArr.length < 25) return 'flat';
  let idx = -1;
  for (let i = 0; i < htfArr.length; i++) {
    if (htfArr[i].t <= targetT) idx = i;
    else break;
  }
  if (idx < 20) return 'flat';
  const sub = htfArr.slice(0, idx + 1);
  const e20 = calcEMA(sub, 20);
  const e50 = calcEMA(sub, 50);
  const lastE20 = e20[idx], lastE50 = e50[idx];
  const lastC = sub[idx].c;
  if (lastE20 != null && lastE50 != null) {
    if (lastC > lastE50 && lastE20 >= lastE50) return 'up';
    if (lastC < lastE50 && lastE20 <= lastE50) return 'dn';
  }
  return lastE20 != null ? (lastC >= lastE20 ? 'up' : 'dn') : 'flat';
}

function analyzeH4M15(symLabel, m15, h4, contract = 100, dec = 2) {
  if (!Array.isArray(m15) || m15.length < 65 || !Array.isArray(h4) || h4.length < 25) return [];
  const atrArr = calcATR(m15, 14);
  const h4AtrArr = calcATR(h4, 14).filter(v => Number.isFinite(v) && v > 0);
  const h4Atr = h4AtrArr.length ? h4AtrArr[h4AtrArr.length - 1] : 0;
  const ema50 = calcEMA(m15, 50);
  const ema20 = calcEMA(m15, 20);
  const rsiArr = calcRSI(m15, 14);
  const macdObj = calcMACD(m15, 12, 26, 9);
  const out = [];
  let lastEntryIdx = -99;
  let hasOpen = false;

  for (let i = 52; i < m15.length - 1; i++) {
    if (i - lastEntryIdx < 6) continue;
    const c = m15[i], p = m15[i - 1];
    // Chặn giờ chết 01:00–06:59 UTC+7 như web
    const hrUtc7 = new Date(c.t + 7 * 3600 * 1000).getUTCHours();
    if (hrUtc7 >= 1 && hrUtc7 < 7) continue; // V10.5: 01:00-06:59 UTC+7

    const atr = atrArr[i] || (c.c * 0.004);
    const e50 = ema50[i] || c.c;
    const e50Prev = ema50[i - 8] || e50;
    const e20 = ema20[i] || c.c;
    const rsi = rsiArr[i] || 50;
    const body = Math.abs(c.c - c.o);
    const rng = Math.max(1e-6, c.h - c.l);

    const htfBias = getHtfBiasAt(h4, c.t);
    let isLong = e20 >= e50;
    if (htfBias === 'up' && !isLong) continue;
    if (htfBias === 'dn' && isLong) continue;

    const divSig = detectRsiMacdDivAt(m15, rsiArr, macdObj, i);
    if (divSig) isLong = divSig.isLong;

    const pastWin = m15.slice(Math.max(0, i - 20), i - 2);
    const prevHigh20 = pastWin.length ? Math.max(...pastWin.map(b => b.h)) : c.h;
    const prevLow20 = pastWin.length ? Math.min(...pastWin.map(b => b.l)) : c.l;
    const mid20 = (prevHigh20 + prevLow20) / 2;
    const slopeOk = isLong ? (e50 >= e50Prev) : (e50 <= e50Prev);
    const trendOk = slopeOk && (isLong ? (c.c >= e50 && c.c >= mid20 * 0.996) : (c.c <= e50 && c.c <= mid20 * 1.004));
    const rsiOk = isLong ? (rsi >= 36 && rsi <= 68) : (rsi <= 64 && rsi >= 32);
    const pullbackOk = Math.abs(c.c - e20) <= atr * 2.0;
    const prevHighs = Math.max(m15[i - 2].h, m15[i - 3].h, m15[i - 4].h, p.h);
    const prevLows = Math.min(m15[i - 2].l, m15[i - 3].l, m15[i - 4].l, p.l);
    const sweepLike = isLong ? (c.l < prevLows && c.c > p.l) : (c.h > prevHighs && c.c < p.h);
    const dispLike = isLong ? (c.c > c.o && body >= atr * 0.7) : (c.c < c.o && body >= atr * 0.7);
    const lw = (Math.min(c.o, c.c) - c.l) / rng;
    const uw = (c.h - Math.max(c.o, c.c)) / rng;
    const confirmCandle = isLong
      ? ((c.c > c.o && p.c < p.o && c.c >= p.o) || (lw >= 0.4 && c.c >= c.o) || (c.c > c.o && body / rng >= 0.52))
      : ((c.c < c.o && p.c > p.o && c.c <= p.o) || (uw >= 0.4 && c.c <= c.o) || (c.c < c.o && body / rng >= 0.52));

    const stdOk = trendOk && rsiOk && pullbackOk && confirmCandle && (sweepLike || dispLike);
    if (!divSig && !stdOk) continue;

    const entry = c.c;
    const effAtr = Math.max(h4Atr || atr, atr);
    const slDistRaw = Math.max(effAtr * 1.45, entry * (symLabel === 'XAUUSD' ? 0.004 : 0.0065));
    const sl = divSig
      ? +(isLong ? (divSig.swingExtreme - Math.max(atr * 0.15, entry * 0.0006)) : (divSig.swingExtreme + Math.max(atr * 0.15, entry * 0.0006))).toFixed(dec)
      : +(isLong ? entry - slDistRaw : entry + slDistRaw).toFixed(dec);
    const slDist = Math.max(entry * 0.0008, Math.abs(entry - sl));
    const fib = getFibRetracementTargets(contract, m15, i, isLong, entry, BOT_MIN_PROFIT_USD);
    const tp1 = +fib.tp1.toFixed(dec), tp2 = +fib.tp2.toFixed(dec), tp3 = +fib.tp3.toFixed(dec);

    let status = 'open', closeTime = null, closePrice = null, closeReason = 'Đang mở';
    let hitTp1 = false;
    const endScan = Math.min(m15.length - 1, i + 576);
    for (let j = i + 1; j <= endScan; j++) {
      if (isLong) {
        if (!hitTp1 && m15[j].l <= sl) { status = 'loss'; closePrice = sl; closeTime = m15[j].t; closeReason = 'Chạm SL'; break; }
        if (!hitTp1 && m15[j].h >= tp1) { hitTp1 = true; closePrice = tp1; closeTime = m15[j].t; closeReason = 'Chạm TP1'; status = 'win'; }
        if (hitTp1 && m15[j].l <= sl) break;
      } else {
        if (!hitTp1 && m15[j].h >= sl) { status = 'loss'; closePrice = sl; closeTime = m15[j].t; closeReason = 'Chạm SL'; break; }
        if (!hitTp1 && m15[j].l <= tp1) { hitTp1 = true; closePrice = tp1; closeTime = m15[j].t; closeReason = 'Chạm TP1'; status = 'win'; }
        if (hitTp1 && m15[j].h >= sl) break;
      }
      if (utcWeekKey(m15[j].t) !== utcWeekKey(c.t)) {
        const eowP = m15[j - 1] ? m15[j - 1].c : m15[j].o;
        const eowD = isLong ? (eowP - entry) : (entry - eowP);
        closePrice = eowP;
        closeTime = m15[j - 1] ? m15[j - 1].t : m15[j].t;
        status = (hitTp1 || eowD >= 0) ? 'win' : 'loss';
        closeReason = 'Đóng cuối tuần';
        break;
      }
    }
    if (status === 'open') {
      if (hasOpen) continue;
      hasOpen = true;
    }
    const priceDelta = closePrice != null ? +(isLong ? closePrice - entry : entry - closePrice).toFixed(dec) : null;
    out.push({
      id: `h4m15_${symLabel}_${c.t}`,
      sym: symLabel, setupTag: 'H4/M15', side: isLong ? 'long' : 'short',
      entry: +entry.toFixed(dec), sl, tp1, tp2, tp3,
      tpLabel: fib.tpLabel, trigger: divSig ? divSig.tag : 'H4/M15 Pullback',
      rr: +(Math.abs(tp1 - entry) / Math.max(1e-6, slDist)).toFixed(2),
      time: c.t, status, closeTime, closePrice: closePrice != null ? +closePrice.toFixed(dec) : null, closeReason, priceDelta
    });
    lastEntryIdx = i;
  }
  out.sort((a, b) => (b.time || 0) - (a.time || 0));
  return out;
}

function summarizeDay(allSignals, todayKey, lastPrice, contract) {
  const closedToday = allSignals.filter(s => (s.status === 'win' || s.status === 'loss') && vnDayKey(s.closeTime || s.time) === todayKey);
  const openNow = allSignals.filter(s => s.status === 'open');
  const wins = closedToday.filter(s => s.status === 'win').length;
  const losses = closedToday.filter(s => s.status === 'loss').length;
  const totalClosed = wins + losses;
  const wr = totalClosed ? Math.round((wins / totalClosed) * 100) : 0;
  const qty = FIXED_LOT * contract;
  const deltaPts = closedToday.reduce((acc, s) => acc + (s.priceDelta || 0), 0);
  const pnlUsd = deltaPts * qty;
  const openPts = openNow.reduce((acc, s) => {
    if (!Number.isFinite(lastPrice)) return acc;
    return acc + (s.side === 'long' ? (lastPrice - s.entry) : (s.entry - lastPrice));
  }, 0);
  const openUsd = openPts * qty;
  return { wins, losses, totalClosed, openCount: openNow.length, wr, deltaPts, pnlUsd, openPts, openUsd, qty };
}


function _buildStructuralSwingWorkerLine(h1Bars, h4Bars, curPx) {
  try {
    const arr = (Array.isArray(h4Bars) && h4Bars.length >= 20) ? h4Bars : (Array.isArray(h1Bars) ? h1Bars : []);
    if (arr.length < 15) return '';
    const closed = arr.slice(0, -1);
    const bar = closed[closed.length - 1];
    const px = Number.isFinite(curPx) && curPx > 0 ? curPx : bar.c;
    // ATR(14) matching web app getStructuralPivotLadder
    let trSum = 0, cnt = 0;
    for (let i = Math.max(1, closed.length - 14); i < closed.length; i++) {
      const b = closed[i], pb = closed[i - 1];
      trSum += Math.max(b.h - b.l, Math.abs(b.h - pb.c), Math.abs(b.l - pb.c));
      cnt++;
    }
    const atr = cnt > 0 ? trSum / cnt : 18;
    const eq = 3660;
    const step = Math.max(12, Math.min(45, atr * 1.1));
    const tol = 2.5;

    // Reaction strength & direction (matching evalReactionStrength)
    const mArr = (Array.isArray(h1Bars) && h1Bars.length >= 18) ? h1Bars.slice(0, -1) : closed;
    const rBar = mArr[mArr.length - 1];
    let rTr = 0, rCnt = 0;
    for (let i = Math.max(1, mArr.length - 14); i < mArr.length; i++) {
      const b = mArr[i], pb = mArr[i - 1];
      rTr += Math.max(b.h - b.l, Math.abs(b.h - pb.c), Math.abs(b.l - pb.c));
      rCnt++;
    }
    const rAtr = rCnt > 0 ? rTr / rCnt : Math.max(1e-6, rBar.h - rBar.l);
    const rng = Math.max(1e-6, rBar.h - rBar.l);
    const body = Math.abs(rBar.c - rBar.o);
    const uw = (rBar.h - Math.max(rBar.o, rBar.c)) / rng;
    const lw = (Math.min(rBar.o, rBar.c) - rBar.l) / rng;
    const isStrong = rng >= rAtr * 1.15 && (uw >= 0.45 || lw >= 0.45 || body / rng >= 0.62);
    const isMed = rng >= rAtr * 0.75;
    const lvl = isStrong ? 'MẠNH' : (isMed ? 'TRUNG BÌNH' : 'YẾU');
    const dir = px >= eq
      ? '↗ Giữ trên Pivot — ưu tiên hướng lên vùng BÁN'
      : '↘ Thủng dưới Pivot — ưu tiên về FVG hỗ trợ sâu';

    const diffEq = px - eq;
    const posTxt = Math.abs(diffEq) <= tol ? 'ĐANG CHẠM EQ' : (diffEq > 0 ? `TRÊN +${diffEq.toFixed(2)}` : `DƯỚI ${diffEq.toFixed(2)}`);

    const mk = (icon, name, price) => {
      const d = px - price;
      const st = Math.abs(d) <= tol ? 'ĐANG CHẠM' : (d > 0 ? 'GIỮ TRÊN' : 'GÃY DƯỚI');
      return `${icon} ${name}: <code>${price.toFixed(2)}</code> · ${st} (${d >= 0 ? '+' : ''}${d.toFixed(2)})`;
    };
    return [
      `<b>💠 XOAY CẤU TRÚC · Structural Pivot</b>`,
      `Vị trí: <b>${posTxt}</b> · Phản ứng: <b>${lvl}</b>`,
      `<i>${dir}</i>`,
      mk('🔴', 'Bán tại R3', eq + step * 3),
      mk('🔴', 'Bán tại R2', eq + step * 2),
      mk('🔴', 'Bán tại R1', eq + step * 1),
      mk('🔵', 'Vùng cân bằng chờ phản ứng', eq),
      mk('🟢', 'Mua tại S1', eq - step * 1),
      mk('🟢', 'Mua tại S2', eq - step * 2),
      mk('🟢', 'Mua tại S3', eq - step * 3),
    ].join('\n');
  } catch (e) {
    return '';
  }
}

async function sendTelegram(msg, replyToMessageId = null) {
  const url = `https://api.telegram.org/bot${TG_TOKEN}/sendMessage`;
  const payload = { chat_id: TG_CHAT, text: msg, parse_mode: 'HTML', disable_web_page_preview: true };
  if (replyToMessageId) {
    payload.reply_to_message_id = replyToMessageId;
    payload.allow_sending_without_reply = true;
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const d = await res.json();
  if (!d?.ok) {
    console.error('Telegram send failed:', d);
    return null;
  }
  return d?.result?.message_id ?? true;
}

// ===== Strategy BTC-only: Fibonacci Extension H1 + M15 Swing OB (tối đa 1 lệnh, chờ Đáy+Đỉnh xác nhận sau sóng cũ/HH/LL) =====
function isXauHolidayOrFlatBarTw(b) {
  if (!b || !Number.isFinite(b.t)) return true;
  const d = new Date(b.t);
  const dow = d.getUTCDay(), hr = d.getUTCHours(), mo = d.getUTCMonth() + 1, dy = d.getUTCDate();
  if (dow === 6 || (dow === 0 && hr < 22) || (dow === 5 && hr >= 22)) return true;
  if ((mo === 12 && dy === 25) || (mo === 1 && dy === 1)) return true;
  const dVn = new Date(b.t + 7 * 3600000);
  const moV = dVn.getUTCMonth() + 1, dyV = dVn.getUTCDate();
  if ((moV === 12 && dyV === 25) || (moV === 1 && dyV === 1)) return true;
  const rng = Number(b.h) - Number(b.l), body = Math.abs(Number(b.c) - Number(b.o)), c = Number(b.c);
  if (!Number.isFinite(rng) || c <= 0 || rng <= 0.00001) return true;
  if (rng <= c * 0.00035 && body <= c * 0.00015) return true;
  return false;
}
function _detectPivotsTw(arr, len = 5, atrMult = 1.0) {
  const L = Math.max(2, Math.min(20, (len || 5) | 0));
  const atrArr = _calcAtrTw(arr, 14);
  const raw = [];
  arr = (arr || []).filter(b => !isXauHolidayOrFlatBarTw(b));
  const _bHi = (b) => Math.max(Number(b.o), Number(b.c));
  const _bLo = (b) => Math.min(Number(b.o), Number(b.c));
  for (let i = L; i < arr.length - L; i++) {
    const cH = _bHi(arr[i]), cL = _bLo(arr[i]);
    let isH = true, isL = true;
    for (let j = i - L; j <= i + L; j++) {
      if (j === i) continue;
      if (_bHi(arr[j]) >= cH) isH = false;
      if (_bLo(arr[j]) <= cL) isL = false;
    }
    if (isH) raw.push({ idx: i, price: arr[i].h, bodyPrice: cH, kind: 'H', t: arr[i].t });
    if (isL) raw.push({ idx: i, price: arr[i].l, bodyPrice: cL, kind: 'L', t: arr[i].t });
  }
  raw.sort((a, b) => a.idx - b.idx);

  const alt = [];
  for (const p of raw) {
    const last = alt[alt.length - 1];
    if (!last) { alt.push({ ...p }); continue; }
    if (last.kind === p.kind) {
      if (p.kind === 'H' ? p.price > last.price : p.price < last.price) alt[alt.length - 1] = { ...p };
    } else alt.push({ ...p });
  }

  const filt = [];
  for (const p of alt) {
    const last = filt[filt.length - 1];
    if (!last) { filt.push({ ...p }); continue; }
    if (last.kind === p.kind) {
      if (p.kind === 'H' ? p.price > last.price : p.price < last.price) filt[filt.length - 1] = { ...p };
      continue;
    }
    const atrNow = atrArr[p.idx] || (p.price * 0.004);
    if (Math.abs(p.price - last.price) < atrNow * atrMult) {
      const prevSame = filt.length >= 2 ? filt[filt.length - 2] : null;
      if (prevSame && prevSame.kind === p.kind && (p.kind === 'H' ? p.price > prevSame.price : p.price < prevSame.price)) {
        filt[filt.length - 2] = { ...p };
      }
      continue;
    }
    filt.push({ ...p });
  }

  let prevH = null, prevL = null;
  return filt.map(p => {
    if (p.kind === 'H') {
      const tag = prevH == null ? 'SH' : (p.price > prevH ? 'HH' : 'LH');
      prevH = p.price;
      return { ...p, tag };
    }
    const tag = prevL == null ? 'SL' : (p.price < prevL ? 'LL' : 'HL');
    prevL = p.price;
    return { ...p, tag };
  });
}

function _pick3Tw(pivs, cPos) {
  const C = pivs[cPos];
  if (!C || cPos < 2) return null;
  if (C.kind === 'H') {
    let bPos = -1;
    for (let j = cPos - 1; j >= 0; j--) if (pivs[j].kind === 'L' && pivs[j].price < C.price && (C.idx - pivs[j].idx) >= 3) { bPos = j; break; }
    if (bPos <= 0) return null;
    const B = pivs[bPos];
    let aPos = -1;
    for (let k = bPos - 1; k >= 0; k--) if (pivs[k].kind === 'H' && pivs[k].price > B.price) { aPos = k; break; }
    if (aPos < 0) return null;
    const A = pivs[aPos];
    const isTrendShort = A.tag === 'LH' && B.tag === 'LL' && C.tag === 'LH' && A.price > C.price;
    const isRevShort = A.tag === 'HH' && B.tag === 'HL' && C.tag === 'LH' && A.price > C.price;
    const isContShort = C.tag === 'LH' && A.price > C.price && B.price < C.price && B.price < A.price;
    if (!isTrendShort && !isRevShort && !isContShort) return null;
    return { side: 'short', A, B, C };
  }
  let bPos = -1;
  for (let j = cPos - 1; j >= 0; j--) if (pivs[j].kind === 'H' && pivs[j].price > C.price && (C.idx - pivs[j].idx) >= 3) { bPos = j; break; }
  if (bPos <= 0) return null;
  const B = pivs[bPos];
  let aPos = -1;
  for (let k = bPos - 1; k >= 0; k--) if (pivs[k].kind === 'L' && pivs[k].price < B.price) { aPos = k; break; }
  if (aPos < 0) return null;
  const A = pivs[aPos];
  const isTrendLong = A.tag === 'HL' && B.tag === 'HH' && C.tag === 'HL' && A.price < C.price;
  const isRevLong = A.tag === 'LL' && B.tag === 'LH' && C.tag === 'HL' && A.price < C.price;
  const isContLong = C.tag === 'HL' && A.price < C.price && B.price > C.price && B.price > A.price;
  if (!isTrendLong && !isRevLong && !isContLong) return null;
  return { side: 'long', A, B, C };
}

function _calcAtrTw(arr, len = 14) {
  const tr = arr.map((b, i) => i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - arr[i - 1].c), Math.abs(b.l - arr[i - 1].c)));
  const out = new Array(arr.length).fill(null);
  let sum = 0;
  for (let i = 0; i < tr.length; i++) {
    if (i < len) { sum += tr[i]; if (i === len - 1) out[i] = sum / len; }
    else out[i] = (out[i - 1] * (len - 1) + tr[i]) / len;
  }
  return out;
}

function _calcEmaTw(arr, len) {
  const out = new Array(arr.length).fill(null);
  if (!arr || arr.length < len) return out;
  const k = 2 / (len + 1);
  let s = 0;
  for (let i = 0; i < len; i++) s += arr[i].c;
  out[len - 1] = s / len;
  for (let i = len; i < arr.length; i++) out[i] = arr[i].c * k + out[i - 1] * (1 - k);
  return out;
}

function _detectSwingObsLuxTw(arr, swingLen = 5) {
  if (!arr || arr.length < Math.max(20, swingLen * 3)) return [];
  const L = Math.max(2, Math.min(20, swingLen | 0));
  const highs = [], lows = [];
  for (let i = L; i < arr.length - L; i++) {
    let isH = true, isL = true;
    for (let j = i - L; j <= i + L; j++) {
      if (j === i) continue;
      if (arr[j].h >= arr[i].h) isH = false;
      if (arr[j].l <= arr[i].l) isL = false;
      if (!isH && !isL) break;
    }
    if (isH) highs.push({ idx: i, price: arr[i].h, kind: 'H', confirmIdx: i + L });
    if (isL) lows.push({ idx: i, price: arr[i].l, kind: 'L', confirmIdx: i + L });
  }
  const allPiv = [...highs, ...lows].sort((a, b) => a.idx - b.idx);
  const events = [];
  let activeH = null, activeL = null, pCursor = 0;
  for (let i = L * 2; i < arr.length; i++) {
    while (pCursor < allPiv.length && allPiv[pCursor].confirmIdx <= i) {
      const p = allPiv[pCursor++];
      if (p.kind === 'H') activeH = { ...p, broken: false };
      else activeL = { ...p, broken: false };
    }
    const c = arr[i];
    if (activeH && !activeH.broken && c.c > activeH.price) {
      events.push({ dir: 'bull', pivotIdx: activeH.idx, breakIdx: i });
      activeH.broken = true;
    }
    if (activeL && !activeL.broken && c.c < activeL.price) {
      events.push({ dir: 'bear', pivotIdx: activeL.idx, breakIdx: i });
      activeL.broken = true;
    }
  }
  const atr200 = _calcAtrTw(arr, Math.min(200, Math.max(14, Math.floor(arr.length / 2))));
  const out = [];
  const seen = new Set();
  for (const e of events) {
    const bIdx = e.breakIdx, pIdx = e.pivotIdx;
    if (bIdx == null || pIdx == null || bIdx <= pIdx || bIdx >= arr.length) continue;
    const dir = e.dir;
    let obIdx = pIdx;
    let extreme = dir === 'bull' ? Infinity : -Infinity;
    for (let i = Math.max(0, pIdx); i < bIdx; i++) {
      const bar = arr[i];
      const aBar = atr200[i] || (bar.c * 0.004);
      const isHighVol = (bar.h - bar.l) >= (2 * aBar);
      const parsedH = isHighVol ? bar.l : bar.h;
      const parsedL = isHighVol ? bar.h : bar.l;
      if (dir === 'bull' && parsedL < extreme) { extreme = parsedL; obIdx = i; }
      if (dir === 'bear' && parsedH > extreme) { extreme = parsedH; obIdx = i; }
    }
    if (seen.has(obIdx)) continue;
    seen.add(obIdx);
    const obBar = arr[obIdx];
    out.push({ type: dir, idx: obIdx, top: obBar.h, bot: obBar.l, mid: (obBar.h + obBar.l) / 2, bornIdx: bIdx, obT: obBar.t });
  }
  return out;
}

function analyzeBtcFibExt(symLabel, m15, h1, dec = 2) {
  const swingLen = 5;
  if (!h1 || h1.length < 55 || !m15 || m15.length < 30) return [];
  const atr1h = _calcAtrTw(h1, 14);
  const ema50h1 = _calcEmaTw(h1, 50);
  const atr15 = _calcAtrTw(m15, 14);
  const pivs = _detectPivotsTw(h1, swingLen).filter(p => (p.idx + swingLen) < h1.length);
  if (pivs.length < 3) return [];
  // V119: Swing OB chuẩn LuxAlgo (structLen=5, KHÔNG dùng IOB) dùng để đặt SL
  const allSwingObs = _detectSwingObsLuxTw(m15, 5);

  const findH1 = (ts) => {
    for (let k = h1.length - 1; k >= 0; k--) if (h1[k].t <= ts) return k;
    return -1;
  };

  const out = [];
  const used = new Set();
  const usedObKeys = new Set();
  const usedEntryKeys = new Set();
  let lastLongLockCpos = -1;
  let lastShortLockCpos = -1;

  for (let cPos = 2; cPos < pivs.length; cPos++) {
    const pick = _pick3Tw(pivs, cPos);
    if (!pick) continue;
    const { side, A, B, C } = pick;
    const wk = `${B.t}_${C.t}`;
    if (used.has(wk)) continue;

    const isLong = side === 'long';
    const leg = Math.abs(B.price - A.price);
    if (leg <= 0) continue;
    const buf = Math.max((atr1h[C.idx] || C.price * 0.004) * 0.25, C.price * 0.0008);
    const tp1 = +(isLong ? (C.price + leg * 1.272) : (C.price - leg * 1.272)).toFixed(dec);
    const tp2 = +(isLong ? (C.price + leg * 1.886) : (C.price - leg * 1.886)).toFixed(dec);
    const tp3 = +(isLong ? (C.price + leg * 2.618) : (C.price - leg * 2.618)).toFixed(dec);
    let sl = +(isLong ? (Math.min(C.price, A.price) - buf) : (Math.max(C.price, A.price) + buf)).toFixed(dec);
    const confIdx = C.idx + swingLen;
    if (isLong && lastLongLockCpos >= 0 && cPos < lastLongLockCpos) continue;
    if (!isLong && lastShortLockCpos >= 0 && cPos < lastShortLockCpos) continue;
    let mA = -1, mB = -1, mC = -1, mConf = -1;
    for (let k = 0; k < m15.length; k++) {
      if (mA === -1 && m15[k].t >= A.t) mA = k;
      if (mB === -1 && m15[k].t >= B.t) mB = k;
      if (mC === -1 && m15[k].t >= C.t) mC = k;
      if (mConf === -1 && m15[k].t >= h1[confIdx].t) { mConf = k; break; }
    }
    if (mC < 0 || mConf < 0) continue;

    // V109: Dò Swing OB M15 từ 2 swing trước (từ điểm A của sóng A->B->C)
    const obPool = [];
    let entry = null, entryIdx = -1, matchedOb = null;
    const scanStart = Math.max(5, mA >= 0 ? mA : (mB >= 0 ? mB : (mC + 1)));
    const scanEnd = Math.min(m15.length, mConf + 192);
    const triggerFrom = Math.max(scanStart + 1, mB >= 0 ? mB : mC);
    for (let k = scanStart; k < scanEnd; k++) {
      const cur = m15[k];
      const atr = atr15[k] || cur.c * 0.004;
      if ((isLong && cur.l <= sl) || (!isLong && cur.h >= sl)) break;
      if (Math.abs(cur.c - cur.o) >= atr * 0.9) {
        let obIdx = -1;
        if (isLong && cur.c > cur.o) {
          for (let b = k - 1; b >= Math.max(2, k - 3); b--) {
            if (m15[b].c < m15[b].o) { obIdx = b; break; }
          }
        } else if (!isLong && cur.c < cur.o) {
          for (let b = k - 1; b >= Math.max(2, k - 3); b--) {
            if (m15[b].c > m15[b].o) { obIdx = b; break; }
          }
        }
        if (obIdx >= 0) {
          const ob = m15[obIdx];
          if (isLong ? (cur.c > ob.h) : (cur.c < ob.l)) {
            obPool.push({ top: ob.h, bot: ob.l, mid: (ob.h + ob.l) / 2, bornIdx: k, obT: ob.t });
            if (obPool.length > 6) obPool.shift();
          }
        }
      }
      for (let p = obPool.length - 1; p >= 0; p--) {
        const z = obPool[p];
        if (k <= z.bornIdx) continue;
        if ((isLong && cur.c < z.bot) || (!isLong && cur.c > z.top)) obPool.splice(p, 1);
      }
      if (!obPool.length || k < triggerFrom) continue;
      for (let p = obPool.length - 1; p >= 0; p--) {
        const z = obPool[p];
        if (k <= z.bornIdx) continue;
        if (usedObKeys.has(`${side}_${z.obT}`)) continue;
        if (usedEntryKeys.has(`${side}_${cur.t}`)) continue;
        const hitOb = isLong ? (cur.l <= z.top && cur.c >= z.bot) : (cur.h >= z.bot && cur.c <= z.top);
        const nearOb = isLong
          ? (cur.l > z.top && (cur.l - z.top) <= atr * 0.5 && cur.c > cur.o)
          : (cur.h < z.bot && (z.bot - cur.h) <= atr * 0.5 && cur.c < cur.o);
        if (!hitOb && !nearOb) continue;
        const ce = hitOb ? (isLong ? z.top : z.bot) : cur.c;
        // V119: Đặt SL sau Swing OB chuẩn LuxAlgo gần nhất còn hiệu lực (close-only, KHÔNG dùng IOB)
        const liveSw = allSwingObs.filter(so => {
          if (so.type !== (isLong ? 'bull' : 'bear')) return false;
          if (so.bornIdx >= k) return false;
          for (let j = so.bornIdx + 1; j < k; j++) {
            if (isLong ? (m15[j].c < so.bot) : (m15[j].c > so.top)) return false;
          }
          return isLong ? (so.bot < ce) : (so.top > ce);
        });
        if (!liveSw.length) continue;
        const sw = liveSw[liveSw.length - 1];
        const candSl = +(isLong ? (sw.bot - atr * 0.3) : (sw.top + atr * 0.3)).toFixed(dec);
        if (isLong ? (ce > candSl && ce < tp1) : (ce < candSl && ce > tp1)) {
          // V109: Không chặn H1 EMA50 ngay tại cú chạm OB
          entry = +ce.toFixed(dec);
          sl = candSl;
          entryIdx = k;
          matchedOb = z;
          break;
        }
      }
      if (entry != null) break;
    }
    if (entry == null) continue;

    let status = 'open', closeTime = null, closePrice = null, closeReason = 'Đang mở';
    let hitTp1 = false, hitTp2 = false, hitTp3 = false;
    const endJ = Math.min(m15.length, entryIdx + 384);
    for (let j = entryIdx + 1; j < endJ; j++) {
      const b = m15[j];
      if (isLong) {
        if (!hitTp1 && b.l <= sl) { status = 'loss'; closePrice = sl; closeTime = b.t; closeReason = 'Chạm SL (dưới Swing OB)'; break; }
        if (!hitTp1 && b.h >= tp1) { status = 'win'; hitTp1 = true; closePrice = tp1; closeTime = b.t; closeReason = 'Chạm TP1 (Ext 1.272)'; }
        if (hitTp1 && !hitTp2 && b.h >= tp2) hitTp2 = true;
        if (hitTp2 && !hitTp3 && b.h >= tp3) { hitTp3 = true; break; }
        if (hitTp1 && b.l <= sl) break;
      } else {
        if (!hitTp1 && b.h >= sl) { status = 'loss'; closePrice = sl; closeTime = b.t; closeReason = 'Chạm SL (trên Swing OB)'; break; }
        if (!hitTp1 && b.l <= tp1) { status = 'win'; hitTp1 = true; closePrice = tp1; closeTime = b.t; closeReason = 'Chạm TP1 (Ext 1.272)'; }
        if (hitTp1 && !hitTp2 && b.l <= tp2) hitTp2 = true;
        if (hitTp2 && !hitTp3 && b.l <= tp3) { hitTp3 = true; break; }
        if (hitTp1 && b.h >= sl) break;
      }
    }
    if (status === 'open' && (entryIdx + 384) <= m15.length) {
      const ex = m15[endJ - 1];
      closePrice = ex.c; closeTime = ex.t;
      status = (isLong ? closePrice - entry : entry - closePrice) >= 0 ? 'win' : 'loss';
      closeReason = 'Quá hạn 4 ngày';
    }
    const priceDelta = closePrice != null ? +(isLong ? (closePrice - entry) : (entry - closePrice)).toFixed(dec) : null;
    out.push({
      id: `btcfib_${C.t}`,
      sym: symLabel, setupTag: 'Fibonacci', side,
      entry, sl, tp1, tp2, tp3, status,
      time: m15[entryIdx].t, closeTime, closePrice, closeReason, priceDelta
    });
    used.add(wk);
    if (matchedOb && matchedOb.obT != null) usedObKeys.add(`${side}_${matchedOb.obT}`);
    usedEntryKeys.add(`${side}_${m15[entryIdx].t}`);
    if (hitTp3) {
      const wantTag = isLong ? 'HH' : 'LL';
      let extPos = -1;
      for (let p = cPos + 1; p < pivs.length; p++) {
        if (pivs[p].tag === wantTag) { extPos = p; break; }
      }
      const nextAllowed = extPos >= 0 ? (extPos + 3) : (pivs.length + 1);
      if (isLong) lastLongLockCpos = Math.max(lastLongLockCpos, nextAllowed);
      else lastShortLockCpos = Math.max(lastShortLockCpos, nextAllowed);
    }
  }
  return out.sort((a, b) => (b.time || 0) - (a.time || 0));
}

function analyzeXauFibExt(symLabel, m15, h1, dec = 2, h4 = []) {
  const swingLen = 5;
  if (!h1 || h1.length < 25 || !m15 || m15.length < 30) return [];
  const atr1h = _calcAtrTw(h1, 14);
  const pivs = _detectPivotsTw(h1, swingLen);
  if (pivs.length < 3) return [];
  const out = [];
  const usedCTs = new Set();
  for (let cPos = 2; cPos < pivs.length; cPos++) {
    const pick = _pick3Tw(pivs, cPos);
    if (!pick) continue;
    const { side, A, B, C } = pick;
    if (usedCTs.has(C.t)) continue;
    const isLong = side === 'long';
    const leg = Math.abs(B.price - A.price);
    if (leg <= 0) continue;
    const aVal = atr1h[C.idx] || (C.price * 0.004);
    const buf = Math.max(aVal * 0.25, C.price * 0.0008);
    const tp1 = +(isLong ? (C.price + leg * 1.0) : (C.price - leg * 1.0)).toFixed(dec);
    const tp2 = +(isLong ? (C.price + leg * 1.272) : (C.price - leg * 1.272)).toFixed(dec);
    const tp3 = +(isLong ? (C.price + leg * 1.414) : (C.price - leg * 1.414)).toFixed(dec);
    // V124: Lọc Strict H4 Trend cho Fib Ext XAU (loại bỏ hoàn toàn BUY/SELL ngược H4)
    if (Array.isArray(h4) && h4.length >= 30) {
      let hi4 = -1;
      for (let k = h4.length - 1; k >= 0; k--) { if (h4[k].t <= C.t) { hi4 = k; break; } }
      if (hi4 >= 25) {
        const sub4 = h4.slice(Math.max(0, hi4 - 60), hi4 + 1);
        const e20 = _calcEmaTw(sub4, 20), e50 = _calcEmaTw(sub4, 50), n4 = sub4.length - 1;
        if (e20[n4] != null && e50[n4] != null) {
          const up4 = e20[n4] > e50[n4] && sub4[n4].c >= e50[n4] * 0.998;
          const dn4 = e20[n4] < e50[n4] && sub4[n4].c <= e50[n4] * 1.002;
          if ((isLong && dn4) || (!isLong && up4)) continue;
        }
      }
    }
    let sl = +(isLong ? (Math.min(C.price, A.price) - buf) : (Math.max(C.price, A.price) + buf)).toFixed(dec);
    // V125: Khi SL quá rộng (ATR cao / > 2.2 ATR1H / > 45 giá), dời SL về sát trên/dưới OB/IOB H1 thuận xu hướng ± 0.25 ATR1H
    const pickTightH1ObSl = (refPrice, h1EndIdx, curSl) => {
      const curDist = Math.abs(refPrice - curSl);
      const aRef = atr1h[Math.min(h1.length - 1, Math.max(0, h1EndIdx))] || aVal;
      if (curDist <= aRef * 2.2 && curDist <= 45) return curSl;
      const h1Sub = h1.slice(0, Math.min(h1.length, Math.max(25, h1EndIdx + 1)));
      const dirWant = isLong ? 'bull' : 'bear';
      const swObs = _detectSwingObsLuxTw(h1Sub, 5).filter(o => o.type === dirWant);
      const iObs = _detectSwingObsLuxTw(h1Sub, 3).filter(o => o.type === dirWant);
      let cands = [...swObs, ...iObs].filter(o => isLong ? (o.bot < refPrice) : (o.top > refPrice));
      if (!cands.length) {
        for (let k = h1Sub.length - 2; k >= Math.max(2, h1Sub.length - 48); k--) {
          const bar = h1Sub[k];
          const okOpp = isLong ? (bar.c < bar.o && bar.l < refPrice) : (bar.c > bar.o && bar.h > refPrice);
          if (!okOpp) continue;
          const broken = h1Sub.slice(k + 1).some(b => isLong ? (b.c < bar.l) : (b.c > bar.h));
          if (!broken) { cands.push({ bot: bar.l, top: bar.h }); break; }
        }
      }
      if (!cands.length) return curSl;
      const pickOb = cands.reduce((best, cur) =>
        Math.abs((isLong ? cur.bot : cur.top) - refPrice) < Math.abs((isLong ? best.bot : best.top) - refPrice) ? cur : best
      );
      const obSl = +(isLong ? (pickOb.bot - aRef * 0.25) : (pickOb.top + aRef * 0.25)).toFixed(dec);
      const newDist = Math.abs(refPrice - obSl);
      return (newDist < curDist && newDist >= aRef * 0.4) ? obSl : curSl;
    };
    sl = pickTightH1ObSl(C.price, C.idx + swingLen, sl);
    const confIdx = C.idx + swingLen;
    if (confIdx >= h1.length) continue;
    const confT = h1[confIdx].t;
    let mC = -1, mConf = -1;
    for (let k = 0; k < m15.length; k++) {
      if (mC === -1 && m15[k].t >= C.t) mC = k;
      if (mConf === -1 && m15[k].t >= confT) { mConf = k; break; }
    }
    if (mC < 0 || mConf < 0 || mC >= mConf) continue;
    let mExt = isLong ? -Infinity : Infinity;
    for (let k = mC; k <= mConf; k++) {
      if (isLong && m15[k].h > mExt) mExt = m15[k].h;
      if (!isLong && m15[k].l < mExt) mExt = m15[k].l;
    }
    const mLeg = isLong ? (mExt - C.price) : (C.price - mExt);
    if (mLeg <= 0) continue;
    const z618 = isLong ? (mExt - mLeg * 0.618) : (mExt + mLeg * 0.618);
    const z705 = isLong ? (mExt - mLeg * 0.705) : (mExt + mLeg * 0.705);
    const z786 = isLong ? (mExt - mLeg * 0.786) : (mExt + mLeg * 0.786);
    const zTop = Math.max(z618, z786), zBot = Math.min(z618, z786);
    // V128: Kiểm tra hủy lệnh chờ (phá SL / chạm TP1 trước Entry / CHoCH ngược) & khớp đúng giá Entry OTE 0.705 + xác nhận H1 EMA14/RSI50
    const ema14h1 = _calcEmaTw(h1, 14);
    const rsi14h1 = calcRSI(h1, 14);
    const getH1IdxAt = (ts) => {
      for (let q = h1.length - 1; q >= 0; q--) { if (h1[q].t <= ts) return q; }
      return -1;
    };
    const chM15 = _detectLatestChochTw(m15, 5);
    let entry = null, entryIdx = -1, cancelReason = null;
    const scanEnd = Math.min(m15.length, mConf + 96);
    for (let k = mConf + 1; k < scanEnd; k++) {
      const b = m15[k];
      if ((isLong && b.l <= sl) || (!isLong && b.h >= sl)) { cancelReason = `Phá SL ${sl}`; break; }
      if ((isLong && b.h >= tp1) || (!isLong && b.l <= tp1)) { cancelReason = `Chạm TP1 ${tp1} trước Entry`; break; }
      if (chM15 && chM15.t >= m15[mConf].t && chM15.t <= b.t && ((isLong && chM15.dir === 'dn') || (!isLong && chM15.dir === 'up'))) {
        cancelReason = isLong ? 'CHoCH Giảm' : 'CHoCH Tăng';
        break;
      }
      // Phải thực sự chạm tới giá Entry (z705) thay vì chỉ sượt biên ngoài z618
      const hitExact = isLong ? (b.l <= z705) : (b.h >= z705);
      if (hitExact) {
        const hi = getH1IdxAt(b.t);
        const h1Ok = hi >= 14 && ema14h1[hi] != null && rsi14h1[hi] != null
          ? (isLong ? (h1[hi].c >= ema14h1[hi] && rsi14h1[hi] >= 50) : (h1[hi].c <= ema14h1[hi] && rsi14h1[hi] <= 50))
          : true;
        if (h1Ok) {
          entry = +z705.toFixed(dec);
          entryIdx = k;
          break;
        }
      }
    }
    const id = `xaufib_${symLabel}_${C.t}`;
    if (cancelReason) {
      out.push({
        id, sym: symLabel, setupTag: 'Fib Ext', side,
        entry: +z705.toFixed(dec), sl, tp1, tp2, tp3,
        hitTp1: false, hitTp2: false, hitTp3: false, status: 'cancelled', time: confT,
        closeTime: m15[Math.min(m15.length - 1, scanEnd - 1)]?.t || confT,
        closePrice: null, closeReason: cancelReason, priceDelta: null
      });
      usedCTs.add(C.t);
      continue;
    }
    if (entry == null) {
      if ((m15.length - 1 - mConf) <= 48) {
        out.push({
          id, sym: symLabel, setupTag: 'Fib Ext', side,
          entry: +z705.toFixed(dec), sl, tp1, tp2, tp3,
          hitTp1: false, hitTp2: false, hitTp3: false, status: 'pending', time: confT,
          closeTime: null, closePrice: null, closeReason: 'Chờ hồi OTE 0.705 + H1 EMA14/RSI50', priceDelta: null
        });
        usedCTs.add(C.t);
      }
      continue;
    }
    let status = 'open', closeTime = null, closePrice = null, closeReason = 'Đang mở';
    let hitTp1 = false, hitTp2 = false, hitTp3 = false;
    for (let j = entryIdx + 1; j < Math.min(m15.length, entryIdx + 240); j++) {
      const b = m15[j];
      if (isLong) {
        if (!hitTp1 && b.l <= sl) { status = 'loss'; closePrice = sl; closeTime = b.t; closeReason = 'Chạm SL'; break; }
        if (!hitTp1 && b.h >= tp1) { status = 'win'; hitTp1 = true; closePrice = tp1; closeTime = b.t; closeReason = 'Chạm TP1 (Fib Ext)'; }
        if (hitTp1 && !hitTp2 && b.h >= tp2) hitTp2 = true;
        if (hitTp2 && !hitTp3 && b.h >= tp3) { hitTp3 = true; break; }
        if (hitTp1 && b.l <= sl) break;
      } else {
        if (!hitTp1 && b.h >= sl) { status = 'loss'; closePrice = sl; closeTime = b.t; closeReason = 'Chạm SL'; break; }
        if (!hitTp1 && b.l <= tp1) { status = 'win'; hitTp1 = true; closePrice = tp1; closeTime = b.t; closeReason = 'Chạm TP1 (Fib Ext)'; }
        if (hitTp1 && !hitTp2 && b.l <= tp2) hitTp2 = true;
        if (hitTp2 && !hitTp3 && b.l <= tp3) { hitTp3 = true; break; }
        if (hitTp1 && b.h >= sl) break;
      }
    }
    const priceDelta = closePrice != null ? +(isLong ? closePrice - entry : entry - closePrice).toFixed(dec) : null;
    out.push({
      id, sym: symLabel, setupTag: 'Fib Ext', side,
      entry, sl, tp1, tp2, tp3,
      hitTp1, hitTp2, hitTp3, status, time: m15[entryIdx].t,
      closeTime, closePrice, closeReason, priceDelta
    });
    usedCTs.add(C.t);
  }
  return out.sort((a, b) => (b.time || 0) - (a.time || 0));
}

// V10.8 (M15): Râu nến để kéo SWING, nhưng xác nhận đỉnh/đáy & HH/HL/LL/LH dựa theo GIÁ ĐÓNG CỬA (close)
function _detectCloseConfirmedPivotsM15Tw(arr, len = 5, atrMult = 1.0) {
  const L = Math.max(2, Math.min(20, (len || 5) | 0));
  if (!Array.isArray(arr) || arr.length < Math.max(15, L * 3)) return [];
  const base = _detectPivotsTw(arr, L, atrMult);
  const shiftByClose = (p) => {
    const start = Math.max(0, p.idx - 1);
    const end = Math.min(arr.length - 1, p.idx + 1);
    let bestIdx = p.idx;
    for (let k = start; k <= end; k++) {
      if (p.kind === 'L' ? (arr[k].c < arr[bestIdx].c) : (arr[k].c > arr[bestIdx].c)) bestIdx = k;
    }
    let steps = 0;
    while (steps < 3 && bestIdx + 1 < arr.length) {
      const nxt = arr[bestIdx + 1];
      if (p.kind === 'L' ? (nxt.c < arr[bestIdx].c) : (nxt.c > arr[bestIdx].c)) { bestIdx++; steps++; }
      else break;
    }
    const wickPrice = p.kind === 'L' ? Math.min(arr[p.idx].l, arr[bestIdx].l) : Math.max(arr[p.idx].h, arr[bestIdx].h);
    return { ...p, idx: bestIdx, t: arr[bestIdx]?.t || p.t, price: wickPrice, closePrice: arr[bestIdx].c };
  };
  const shifted = base.map(shiftByClose).sort((a, b) => a.idx - b.idx);
  const alt = [];
  for (const p of shifted) {
    const last = alt[alt.length - 1];
    if (!last) { alt.push(p); continue; }
    if (last.kind === p.kind) {
      if (p.kind === 'H' ? p.closePrice > last.closePrice : p.closePrice < last.closePrice) alt[alt.length - 1] = p;
    } else alt.push(p);
  }
  let prevHClose = null, prevLClose = null;
  return alt.map(p => {
    if (p.kind === 'H') {
      const tag = prevHClose == null ? 'SH' : (p.closePrice > prevHClose ? 'HH' : 'LH');
      prevHClose = p.closePrice;
      return { ...p, tag };
    }
    const tag = prevLClose == null ? 'SL' : (p.closePrice < prevLClose ? 'LL' : 'HL');
    prevLClose = p.closePrice;
    return { ...p, tag };
  });
}

// V10.7: Fibonacci Extension khung M15 (Limit biên C / OB open · SL sau FVG sóng A->B sau C · TP 0.85 / 1.272 / 1.886)
function analyzeXauFibExtM15(symLabel, m15, h1 = [], dec = 2) {
  const swingLen = 5;
  if (!Array.isArray(m15) || m15.length < 40) return [];
  const atr15 = _calcAtrTw(m15, 14);
  const pivs = _detectCloseConfirmedPivotsM15Tw(m15, swingLen);
  if (pivs.length < 3) return [];
  const confirmedPivs = pivs.filter(p => (p.idx + swingLen) < m15.length);
  const out = [];
  const usedCTs = new Set();
  let holdUntilIdx = -1, lockCIdx = -1, lockSl = null, lockSide = null;
  for (let cPos = 1; cPos < confirmedPivs.length; cPos++) {
    let side = null, A = null, B = null, C = null;
    const pCur = confirmedPivs[cPos];
    if (pCur.tag === 'HH' && cPos >= 1) {
      let aLL = null;
      for (let q = cPos - 1; q >= Math.max(0, cPos - 4); q--) {
        if (confirmedPivs[q].tag === 'LL' && confirmedPivs[q].price < pCur.price) { aLL = confirmedPivs[q]; break; }
      }
      if (aLL) { side = 'long'; A = aLL; B = pCur; C = pCur; }
    }
    if (!A && pCur.tag === 'LL' && cPos >= 3) {
      let lhIdx = -1, hlIdx = -1, hhIdx = -1;
      for (let q = cPos - 1; q >= Math.max(0, cPos - 6); q--) {
        if (lhIdx < 0 && confirmedPivs[q].tag === 'LH') { lhIdx = q; continue; }
        if (lhIdx >= 0 && hlIdx < 0 && confirmedPivs[q].tag === 'HL') { hlIdx = q; continue; }
        if (hlIdx >= 0 && confirmedPivs[q].tag === 'HH') { hhIdx = q; break; }
      }
      if (hhIdx >= 0 && confirmedPivs[hhIdx].price > pCur.price) { side = 'short'; A = confirmedPivs[hhIdx]; B = pCur; C = pCur; }
    }
    if (!A || !B || !C) continue;
    const cConf = C.idx + swingLen;
    if (cConf >= m15.length) continue;
    if (holdUntilIdx >= 0 && lockSl != null) {
      let broken = false;
      for (let h = Math.max(lockCIdx + 1, 0); h <= cConf; h++) {
        if (lockSide === 'long' ? (m15[h].c <= lockSl) : (m15[h].c >= lockSl)) { broken = true; break; }
      }
      if (!broken && cConf <= holdUntilIdx) continue;
    }
    if (usedCTs.has(C.t)) continue;
    const hrUtc7 = new Date(C.t + 7 * 3600000).getUTCHours();
    if (hrUtc7 >= 1 && hrUtc7 < 7) continue;

    const isLong = side === 'long';
    const leg = Math.abs(B.price - A.price);
    const aVal = atr15[C.idx] || (C.price * 0.002);
    if (leg <= 0 || leg < aVal * 0.8) continue;

    // Lọc xu hướng H1 đã đóng trước thời điểm C.t
    if (Array.isArray(h1) && h1.length >= 30) {
      let hi1 = -1;
      for (let k = h1.length - 1; k >= 0; k--) {
        if ((h1[k].t + 3600000) <= C.t) { hi1 = k; break; }
      }
      if (hi1 >= 25) {
        const sub1 = h1.slice(Math.max(0, hi1 - 60), hi1 + 1);
        const e20 = _calcEmaTw(sub1, 20), e50 = _calcEmaTw(sub1, 50), n1 = sub1.length - 1;
        if (e20[n1] != null && e50[n1] != null) {
          const up1 = e20[n1] > e50[n1] && sub1[n1].c >= e50[n1] * 0.9985;
          const dn1 = e20[n1] < e50[n1] && sub1[n1].c <= e50[n1] * 1.0015;
          // V10.9: Giữ đúng chiều sóng Fib Ext M15 (SELL tại LH / BUY tại HL), không bỏ sóng vì EMA H1 trễ
        }
      }
    }

    const buf = Math.max(aVal * 0.25, C.price * 0.0004);
    // Entry Limit tại biên điểm C (nếu quanh C có OB thì lấy giá mở cửa OB)
    // V11.4: Lệnh chờ Limit tại 0.705 (đo sóng B->C), cho phép khớp trong vùng 0.618-0.705
    // V11.7: BUY kéo A(LL)->B(HH), SELL (HH->HL->LH->LL) kéo B(LL)->A(HH), Entry 0.705, SL sau A
    const abLeg = A.price - B.price;
    const z618 = B.price + abLeg * 0.618;
    const z705 = B.price + abLeg * 0.705;
    const oteLo = Math.min(z618, z705), oteHi = Math.max(z618, z705);
    const entry = +z705.toFixed(dec);
    const hasOb = false;
    const tp1 = +(isLong ? (entry + leg * 0.85) : (entry - leg * 0.85)).toFixed(dec);
    const tp2 = +(isLong ? (entry + leg * 1.272) : (entry - leg * 1.272)).toFixed(dec);
    const tp3 = +(isLong ? (entry + leg * 1.886) : (entry - leg * 1.886)).toFixed(dec);
    const sl = +(isLong ? (A.price - buf) : (A.price + buf)).toFixed(dec);
    if (Math.abs(entry - sl) < aVal * 0.8) continue;
    if ((isLong && !(sl < entry && entry < tp1)) || (!isLong && !(sl > entry && entry > tp1))) continue;

    const confIdx = C.idx + swingLen;
    if (confIdx >= m15.length) continue;

    let filledIdx = -1;
    let cancelReason = '';
    let filledThenSlSameBar = false;
    const scanStart = Math.min(m15.length, confIdx + 1);
    const scanEnd = Math.min(m15.length, scanStart + 32);
    for (let j = scanStart; j < scanEnd; j++) {
      const b = m15[j];
      const hitEntry = (b.l <= entry && b.h >= entry);
      const hitSlBar = (isLong && b.l <= sl) || (!isLong && b.h >= sl);
      const hitTp1Bar = (isLong && b.h >= tp1) || (!isLong && b.l <= tp1);
      if (hitEntry) {
        filledIdx = j;
        if (hitSlBar) filledThenSlSameBar = true;
        break;
      }
      if (hitSlBar) { cancelReason = `Phá SL ${sl} trước khi khớp`; break; }
      if (hitTp1Bar) { cancelReason = `Chạm TP1 ${tp1} trước khi khớp`; break; }
    }
    const id = `fibm15_${symLabel}_${C.t}`;
    usedCTs.add(C.t);
    lockCIdx = C.idx; lockSl = sl; lockSide = isLong ? 'long' : 'short';
    const wantTag = isLong ? 'HH' : 'LL';
    let extPos = -1;
    for (let p = cPos + 1; p < confirmedPivs.length; p++) {
      if (confirmedPivs[p].tag === wantTag) { extPos = p; break; }
    }
    holdUntilIdx = extPos >= 0
      ? (confirmedPivs.length - 1 < extPos + 2 ? (m15.length + 10) : (confirmedPivs[extPos + 2].idx + swingLen))
      : (cConf + 10);

    if (cancelReason) {
      out.push({ id, sym: symLabel, setupTag: hasOb ? 'Fib Ext M15 (OB)' : 'Fib Ext M15', side, status: 'cancelled', time: m15[confIdx].t, entry, sl, tp1, tp2, tp3, closeReason: cancelReason });
      continue;
    }
    if (filledIdx < 0) {
      if ((m15.length - 1 - confIdx) <= 32) {
        out.push({ id, sym: symLabel, setupTag: hasOb ? 'Fib Ext M15 (OB)' : 'Fib Ext M15', side, status: 'pending', time: m15[confIdx].t, entry, sl, tp1, tp2, tp3, hitTp1: false, hitTp2: false, hitTp3: false });
      }
      continue;
    }
    let status = 'open', hitTp1 = false, hitTp2 = false, hitTp3 = false, slHitAfterTp1 = false;
    let closePrice = null, closeTime = null, closeReason = '';
    if (filledThenSlSameBar) {
      status = 'loss'; closePrice = sl; closeTime = m15[filledIdx].t; closeReason = 'AMBIGUOUS_BAR (chạm Entry rồi SL cùng nến)';
    } else {
      for (let j = filledIdx + 1; j < m15.length; j++) {
        const b = m15[j];
        const hitSlBar = (isLong && b.l <= sl) || (!isLong && b.h >= sl);
        if (!hitTp1 && hitSlBar) {
          status = 'loss'; closePrice = sl; closeTime = b.t; closeReason = 'Chạm SL'; break;
        }
        if (hitTp1 && hitSlBar) { slHitAfterTp1 = true; break; }
        if (isLong ? b.h >= tp1 : b.l <= tp1) hitTp1 = true;
        if (isLong ? b.h >= tp2 : b.l <= tp2) hitTp2 = true;
        if (isLong ? b.h >= tp3 : b.l <= tp3) hitTp3 = true;
        if (hitTp1 && status === 'open') {
          status = 'win'; closePrice = tp1; closeTime = b.t; closeReason = 'Chạm TP1 (Ext 0.85)';
        }
      }
    }
    const slDist = Math.abs(entry - sl);
    const priceDelta = closePrice != null ? +((isLong ? closePrice - entry : entry - closePrice)).toFixed(dec) : null;
    const realizedR = status === 'loss' ? -1.05 : (status === 'win' && slDist > 0 ? +(Math.abs(tp1 - entry) / slDist - 0.05).toFixed(2) : null);
    out.push({
      id, sym: symLabel, setupTag: hasOb ? 'Fib Ext M15 (OB)' : 'Fib Ext M15', side, status,
      time: m15[filledIdx].t, entry, sl, tp1, tp2, tp3,
      hitTp1, hitTp2, hitTp3, slHitAfterTp1, closePrice, closeTime, closeReason, priceDelta, realizedR
    });
  }
  // V11.1: Huỷ lệnh chờ / cắt sớm lệnh mở cũ khi có setup Fib Ext M15 mới hơn phía sau
  out.sort((a, b) => (a.time || 0) - (b.time || 0));
  const barByTs = new Map(m15.map(b => [b.t, b]));
  for (let i = 0; i < out.length; i++) {
    const older = out[i];
    if (older.status !== 'pending' && older.status !== 'open') continue;
    for (let j = i + 1; j < out.length; j++) {
      const newer = out[j];
      if ((newer.time || 0) <= (older.time || 0)) continue;
      if (newer.side === older.side) continue;
      const nSideLbl = newer.side === 'long' ? 'BUY' : 'SELL';
      if (older.status === 'pending') {
        older.status = 'cancelled';
        older.closeTime = newer.time;
        older.closePrice = newer.entry;
        older.closeReason = `✂️ Huỷ lệnh chờ: có setup mới ${nSideLbl} phía sau`;
        break;
      }
      if (older.status === 'open') {
        const cutBar = barByTs.get(newer.time);
        const cutPx = cutBar ? Number(cutBar.c) : Number(newer.entry);
        const delta = older.side === 'long' ? (cutPx - older.entry) : (older.entry - cutPx);
        older.status = delta >= 0 ? 'win' : 'loss';
        older.closeTime = newer.time;
        older.closePrice = +cutPx.toFixed(dec);
        older.priceDelta = +delta.toFixed(dec);
        older.closeReason = `✂️ Cắt sớm: có setup mới ${nSideLbl} phía sau`;
        break;
      }
    }
  }
  return out.sort((a, b) => (b.time || 0) - (a.time || 0));
}

function _calcXauConfluence(sig, h1, h4, allSignals) {
  let score = 45;
  const factors = [];
  const isLong = sig.side === 'long';
  const t = sig.time || Date.now();

  // 1. H4 Trend Bias (EMA20 vs EMA50)
  if (Array.isArray(h4) && h4.length >= 30) {
    let idx = -1;
    for (let k = h4.length - 1; k >= 0; k--) { if (h4[k].t <= t) { idx = k; break; } }
    if (idx >= 25) {
      const sub = h4.slice(Math.max(0, idx - 60), idx + 1);
      const e20 = _calcEmaTw(sub, 20);
      const e50 = _calcEmaTw(sub, 50);
      const n = sub.length - 1;
      if (e20[n] != null && e50[n] != null) {
        const up = e20[n] > e50[n] && sub[n].c >= e50[n] * 0.998;
        const dn = e20[n] < e50[n] && sub[n].c <= e50[n] * 1.002;
        if ((isLong && up) || (!isLong && dn)) { score += 15; factors.push('H4 cùng trend'); }
        else if ((isLong && dn) || (!isLong && up)) { score -= 10; factors.push('Ngược H4'); }
      }
    }
  }

  // 2. H1 Momentum (EMA14 + RSI14 vs 50)
  if (Array.isArray(h1) && h1.length >= 25) {
    let idx = -1;
    for (let k = h1.length - 1; k >= 0; k--) { if (h1[k].t <= t) { idx = k; break; } }
    if (idx >= 20) {
      const sub = h1.slice(Math.max(0, idx - 40), idx + 1);
      const e14 = _calcEmaTw(sub, 14);
      const rsi = calcRSI(sub, 14);
      const n = sub.length - 1;
      const emaOk = e14[n] != null && (isLong ? sub[n].c > e14[n] : sub[n].c < e14[n]);
      const rsiOk = rsi && rsi[n] != null ? (isLong ? rsi[n] > 50 : rsi[n] < 50) : true;
      if (emaOk && rsiOk) { score += 12; factors.push('H1 EMA14+RSI'); }
    }
  }

  // 3. Setup quality
  if (sig.setupTag === '1H PK kép') { score += 12; factors.push('PK kép RSI/MACD'); }
  else if (sig.setupTag === 'Fib Ext') { score += 10; factors.push('Fib A→B→C'); }
  else if (sig.setupTag === 'Fib Ext M15') { score += 9; factors.push('Fib M15 A→B→C'); }
  else { score += 8; factors.push('SMC Pullback'); }

  // 4. Peak session (London / NY overlap UTC+7)
  const hr = new Date(t + 7 * 3600 * 1000).getUTCHours();
  if ((hr >= 14 && hr <= 17) || (hr >= 19 && hr <= 22)) { score += 5; factors.push('Phiên chính'); }

  // 5. RR1 quality
  const risk = Math.max(1e-6, Math.abs(sig.entry - sig.sl));
  const rr1 = Math.abs(sig.tp1 - sig.entry) / risk;
  if (rr1 >= 1.2) { score += 5; factors.push(`RR1 ${rr1.toFixed(2)}`); }
  else if (rr1 >= 0.9) { score += 2; factors.push(`RR1 ${rr1.toFixed(2)}`); }

  // 6. Multi-signal confluence within 4 hours
  const sameDirNearby = (allSignals || []).some(other =>
    other.id !== sig.id &&
    other.side === sig.side &&
    other.setupTag !== sig.setupTag &&
    Math.abs((other.time || 0) - t) <= 4 * 3600 * 1000
  );
  if (sameDirNearby) { score += 5; factors.push('Đồng thuận đa setup'); }

  const pct = Math.max(35, Math.min(92, Math.round(score)));
  const grade = pct >= 82 ? 'A+' : (pct >= 75 ? 'A' : (pct >= 65 ? 'B' : 'C'));
  const tier = pct >= 75 ? 'Mạnh' : (pct >= 60 ? 'Khá' : 'Trung bình');
  return { pct, grade, tier, text: `${pct}% · Hạng ${grade} (${tier}${factors.length ? ' · ' + factors.join(', ') : ''})` };
}

function _detectLatestChochTw(arr, swingLen = 5) {
  if (!Array.isArray(arr) || arr.length < Math.max(25, swingLen * 3)) return null;
  const L = Math.max(2, Math.min(20, swingLen | 0));
  const highs = [], lows = [];
  for (let i = L; i < arr.length - L; i++) {
    let isH = true, isL = true;
    for (let j = i - L; j <= i + L; j++) {
      if (j === i) continue;
      if (arr[j].h >= arr[i].h) isH = false;
      if (arr[j].l <= arr[i].l) isL = false;
      if (!isH && !isL) break;
    }
    if (isH) highs.push({ idx: i, price: arr[i].h, kind: 'H', confirmIdx: i + L });
    if (isL) lows.push({ idx: i, price: arr[i].l, kind: 'L', confirmIdx: i + L });
  }
  const allPiv = [...highs, ...lows].sort((a, b) => a.idx - b.idx);
  let bias = 'flat', activeH = null, activeL = null, pCursor = 0, lastChoch = null;
  for (let i = L * 2; i < arr.length; i++) {
    while (pCursor < allPiv.length && allPiv[pCursor].confirmIdx <= i) {
      const p = allPiv[pCursor++];
      if (p.kind === 'H') activeH = { ...p, broken: false };
      else activeL = { ...p, broken: false };
    }
    const c = arr[i];
    if (activeH && !activeH.broken && c.c > activeH.price) {
      if (bias === 'dn') lastChoch = { dir: 'up', price: activeH.price, t: c.t, idx: i };
      activeH.broken = true;
      bias = 'up';
    }
    if (activeL && !activeL.broken && c.c < activeL.price) {
      if (bias === 'up') lastChoch = { dir: 'dn', price: activeL.price, t: c.t, idx: i };
      activeL.broken = true;
      bias = 'dn';
    }
  }
  // Chỉ báo nếu CHoCH mới xảy ra trong 3 nến gần nhất
  if (lastChoch && (arr.length - 1 - lastChoch.idx) <= 3) return lastChoch;
  return null;
}


// =========================================================================
// V12.6 WORKER SYNC: Canonical Dedup + Fib Ext Live (M15 · H1 · H4)
// =========================================================================
function _canonicalIdTw(s) {
  const setupId = String(s.setupTag || s.setup || 'unknown').toLowerCase().replace(/\s+/g, '_');
  const side = s.side === 'short' ? 'short' : 'long';
  const entryBucket = Math.round((Number(s.entry) || 0) * 100);
  const tBucket = Math.floor((Number(s.time) || 0) / 900000);
  return s.id ? `XAUUSD::${setupId}::${s.id}` : `XAUUSD::${setupId}::${side}::${tBucket}::${entryBucket}`;
}

function dedupCanonicalTw(list) {
  const rank = { win: 5, loss: 5, open: 4, pending: 3, cancelled: 2, expired: 1 };
  const map = new Map();
  let duplicates = 0;
  for (const s of (Array.isArray(list) ? list : [])) {
    if (!s) continue;
    const key = _canonicalIdTw(s);
    const prev = map.get(key);
    if (prev) {
      duplicates++;
      if ((rank[s.status] || 0) > (rank[prev.status] || 0)) {
        map.set(key, { ...s, canonicalTradeId: key });
      }
      continue;
    }
    map.set(key, { ...s, canonicalTradeId: key });
  }
  return {
    list: Array.from(map.values()).sort((a, b) => (b.time || 0) - (a.time || 0)),
    duplicates
  };
}

function _evalFibExtLiveFrameTw(bars, tfLabel, curPrice, dec = 2) {
  if (!Array.isArray(bars) || bars.length < 30) {
    return { label: tfLabel, ext: null, status: 'expired', statusLbl: 'HẾT SÓNG' };
  }
  const pivs = _detectPivotsTw(bars, 5, 1.0);
  if (!pivs || pivs.length < 3) {
    return { label: tfLabel, ext: null, status: 'expired', statusLbl: 'HẾT SÓNG' };
  }
  const last = pivs.length - 1;
  const pick = _pick3Tw(pivs, last);
  if (!pick) {
    return { label: tfLabel, ext: null, status: 'expired', statusLbl: 'HẾT SÓNG' };
  }
  const { A, B, C } = pick;
  const isLong = B.price > A.price && C.price > A.price && C.price < B.price;
  const isShort = B.price < A.price && C.price < A.price && C.price > B.price;
  if (!isLong && !isShort) {
    return { label: tfLabel, ext: null, status: 'expired', statusLbl: 'HẾT SÓNG' };
  }
  const wave = Math.abs(B.price - A.price);
  if (wave <= 0) return { label: tfLabel, ext: null, status: 'expired', statusLbl: 'HẾT SÓNG' };
  const dir = isLong ? 1 : -1;
  const sl = +(isLong ? A.price : A.price).toFixed(dec);
  const ext085 = +(C.price + dir * wave * 0.85).toFixed(dec);
  const ext1272 = +(C.price + dir * wave * 1.272).toFixed(dec);
  const ext1886 = +(C.price + dir * wave * 1.886).toFixed(dec);
  const ext = {
    side: isLong ? 'long' : 'short',
    A: { price: +A.price.toFixed(dec), label: isLong ? 'L' : 'H' },
    B: { price: +B.price.toFixed(dec), label: isLong ? 'H' : 'L' },
    C: { price: +C.price.toFixed(dec), label: isLong ? 'HL' : 'LH' },
    sl, ext085, ext1272, ext1886
  };
  const px = Number.isFinite(curPrice) ? curPrice : bars[bars.length - 1]?.c;
  const slHit = Number.isFinite(px) && (isLong ? px <= sl : px >= sl);
  const overExt = Number.isFinite(px) && (isLong ? px >= ext1886 : px <= ext1886);
  const before085 = Number.isFinite(px) && (isLong ? px < ext085 : px > ext085);
  if (slHit) return { label: tfLabel, ext, status: 'expired', statusLbl: 'HẾT SÓNG' };
  if (overExt) return { label: tfLabel, ext, status: 'overext', statusLbl: 'QUÁ EXT' };
  if (before085) return { label: tfLabel, ext, status: 'ready', statusLbl: 'VÀO ĐƯỢC' };
  return { label: tfLabel, ext, status: 'wait', statusLbl: 'CHỜ / ĐANG CHẠY' };
}

function buildFibExtLiveWorkerText(m15, h1, h4, curPrice, dec = 2) {
  const rows = [
    _evalFibExtLiveFrameTw(h4, 'H4', curPrice, dec),
    _evalFibExtLiveFrameTw(h1, 'H1', curPrice, dec),
    _evalFibExtLiveFrameTw(m15, 'M15', curPrice, dec),
  ];
  const validRows = rows.filter(r => r.status !== 'expired');
  const longs = validRows.filter(r => r.ext && r.ext.side === 'long').length;
  const shorts = validRows.filter(r => r.ext && r.ext.side === 'short').length;
  const overCnt = validRows.filter(r => r.status === 'overext').length;

  let banner = 'ĐANG QUAN SÁT — Chưa có khung nào còn sóng Fib Ext hiệu lực.';
  if (validRows.length === 3 && (longs === 3 || shorts === 3)) {
    banner = `ĐỒNG THUẬN 3/3 ${longs === 3 ? '▲ BUY' : '▼ SELL'}`;
  } else if (validRows.length > 0 && overCnt === validRows.length) {
    banner = 'QUÁ BIÊN ĐỘ — Đã vượt 1.886, ưu tiên quan sát.';
  } else if (longs > 0 && shorts > 0) {
    banner = `NGƯỢC PHA (${longs}▲ / ${shorts}▼)`;
  } else if (validRows.length >= 2) {
    banner = `ĐỒNG THUẬN ${validRows.length}/3 ${longs > 0 ? '▲ BUY' : '▼ SELL'}`;
  } else if (validRows.length === 1) {
    banner = `ĐỘC LẬP (${validRows[0].label})`;
  }

  const lines = [
    `<b>📐 Fib Ext Trực Tiếp (M15 · H1 · H4)</b>`,
    `Giá: <code>${Number.isFinite(curPrice) ? Number(curPrice).toFixed(dec) : '—'}</code> · <b>${banner}</b>`
  ];
  for (const r of rows) {
    if (!r.ext) {
      lines.push(`• <b>${r.label}</b>: — (${r.statusLbl})`);
      continue;
    }
    const d = r.ext.side === 'long' ? '🟢 BUY' : '🔴 SELL';
    const pat = `${r.ext.A.label}→${r.ext.B.label}→${r.ext.C.label}`;
    lines.push(`• <b>${r.label}</b> [${r.statusLbl}] ${d} (${pat})`);
    lines.push(`  C:<code>${r.ext.C.price}</code> SL:<code>${r.ext.sl}</code> | 0.85:<code>${r.ext.ext085}</code> · 1.272:<code>${r.ext.ext1272}</code> · 1.886:<code>${r.ext.ext1886}</code>`);
  }
  return lines.join('\n');
}

async function main() {
  const st = loadState();
  const now = Date.now();
  const todayKey = vnDayKey(now);

  // V120: Chỉ lấy và gửi tín hiệu XAU/USD (đã bỏ BTCUSDT)
  const gold = await fetchGoldData();
  if (!gold?.m15) {
    console.log('No XAU market data fetched — skip.');
    return;
  }

  const lastPx = gold.m15[gold.m15.length - 1]?.c ?? null;
  const h1d = gold.h1 ? analyzeH1Div('XAUUSD', gold.h1, 100, 2, gold.h4 || []) : [];
  const h4Raw = gold.h4 ? analyzeH4M15('XAUUSD', gold.m15, gold.h4, 100, 2) : [];
  // V120 Kịch bản 4: Bỏ OB mới + MSS & OTE trong H4/M15, gộp Fib Ext XAU
  const h4Clean = h4Raw.filter(x => {
    const trig = String(x.trigger || x.entryTrigger || '');
    return !trig.includes('OTE') && !trig.includes('OB mới + MSS');
  });
  const fibXau = gold.h1 ? analyzeXauFibExt('XAUUSD', gold.m15, gold.h1, 2, gold.h4 || []) : [];
  const fibM15Xau = gold.m15 ? analyzeXauFibExtM15('XAUUSD', gold.m15, gold.h1 || [], 2) : [];
  const _dedupResTw = dedupCanonicalTw([...h4Clean, ...h1d, ...fibXau, ...fibM15Xau]);
  const allSignals = _dedupResTw.list;

  const sideLbl = (s) => s === 'long' ? '🟢 BUY' : '🔴 SELL';
  const tagLbl = (t) => t === 'H4/M15' ? '🔴 <b>H4/M15</b>' : `<b>${t}</b>`;
  let sentAnything = false;

  // 1. Lệnh đang chờ mới xuất hiện (lưu message_id để reply khi khớp)
  const pendingOrders = allSignals.filter(x => x.status === 'pending');
  for (const p of pendingOrders) {
    if (st.pendingMsgIds[p.id]) continue;
    const prob = _calcXauConfluence(p, gold.h1, gold.h4, allSignals);
    if (prob.text.includes('Ngược H4')) continue;
    // V127: Chỉ gửi ngay tín hiệu A+, A, hoặc B có xác suất >= 70%
    const passGrade = (prob.grade === 'A+' || prob.grade === 'A' || (prob.grade === 'B' && prob.pct >= 70));
    if (!passGrade) continue;
    const msg = [
      `<b>⏳ LỆNH ĐANG CHỜ (Lệnh Mới) · XAUUSD</b> [${tagLbl(p.setupTag)}] <i>(Twelve Data)</i>`,
      `${sideLbl(p.side)} · ${fmtVn(p.time)}`,
      `Entry: <code>${p.entry}</code>`,
      `SL: <code>${p.sl}</code>`,
      `TP1: <code>${p.tp1}</code> | TP2: <code>${p.tp2 ?? '—'}</code> | TP3: <code>${p.tp3 ?? '—'}</code>`,
      `Xác suất đồng thuận: <b>${prob.text}</b>`,
      _buildStructuralSwingWorkerLine(gold.h1, gold.h4, lastPx),
      `<i>Trạng thái: Đang chờ khớp</i>`
    ].filter(Boolean).join('\n');
    const mid = await sendTelegram(msg);
    if (mid) {
      st.pendingMsgIds[p.id] = mid;
      sentAnything = true;
    }
  }

  // 2. Lệnh mở mới (hoặc lệnh đang chờ vừa kích hoạt -> ghi chú "Đã khớp lệnh và chuyển sang đang mở")
  const cancelledOrders = allSignals.filter(x => x.status === 'cancelled');
  const activeOrRecent = allSignals.filter(x => x.status !== 'pending' && x.status !== 'cancelled');
  for (const o of activeOrRecent) {
    const wasPending = Boolean(st.pendingMsgIds[o.id]);
    const isOpen = o.status === 'open';
    const isToday = vnDayKey(o.time) === todayKey;

    if (wasPending && !st.activatedSent[o.id]) {
      const replyId = typeof st.pendingMsgIds[o.id] === 'number' ? st.pendingMsgIds[o.id] : null;
      const prob = _calcXauConfluence(o, gold.h1, gold.h4, allSignals);
      if (prob.text.includes('Ngược H4')) continue;
      // V127: Chỉ gửi ngay tín hiệu A+, A, hoặc B có xác suất >= 70%
      const passGrade = (prob.grade === 'A+' || prob.grade === 'A' || (prob.grade === 'B' && prob.pct >= 70));
      if (!passGrade) continue;
      const msg = [
        `<b>✅ ĐÃ KHỚP LỆNH · XAUUSD</b> [${tagLbl(o.setupTag)}] <i>(Twelve Data)</i>`,
        `${sideLbl(o.side)} · ${fmtVn(o.time)}`,
        `Entry: <code>${o.entry}</code>`,
        `SL: <code>${o.sl}</code>`,
        `TP1: <code>${o.tp1}</code> | TP2: <code>${o.tp2 ?? '—'}</code> | TP3: <code>${o.tp3 ?? '—'}</code>`,
        `Xác suất đồng thuận: <b>${prob.text}</b>`,
        _buildStructuralSwingWorkerLine(gold.h1, gold.h4, lastPx),
        `<i>Đã khớp lệnh và chuyển sang đang mở</i>`
      ].filter(Boolean).join('\n');
      const mid = await sendTelegram(msg, replyId);
      if (mid) {
        st.activatedSent[o.id] = now;
        st.sent[o.id] = now;
        if (typeof mid === 'number') st.msgIds[o.id] = mid;
        sentAnything = true;
      }
      continue;
    }

    if ((isOpen || isToday) && !st.sent[o.id]) {
      const prob = _calcXauConfluence(o, gold.h1, gold.h4, allSignals);
      if (prob.text.includes('Ngược H4')) continue;
      // V127: Chỉ gửi ngay tín hiệu A+, A, hoặc B có xác suất >= 70%
      const passGrade = (prob.grade === 'A+' || prob.grade === 'A' || (prob.grade === 'B' && prob.pct >= 70));
      if (!passGrade) continue;
      const msg = [
        `<b>📌 LỆNH MỞ (Lệnh Mới) · XAUUSD</b> [${tagLbl(o.setupTag)}] <i>(Twelve Data)</i>`,
        `${sideLbl(o.side)} · ${fmtVn(o.time)}`,
        `Entry: <code>${o.entry}</code>`,
        `SL: <code>${o.sl}</code>`,
        `TP1: <code>${o.tp1}</code> | TP2: <code>${o.tp2 ?? '—'}</code> | TP3: <code>${o.tp3 ?? '—'}</code>`,
        `Xác suất đồng thuận: <b>${prob.text}</b>`,
        _buildStructuralSwingWorkerLine(gold.h1, gold.h4, lastPx)
      ].filter(Boolean).join('\n');
      const mid = await sendTelegram(msg);
      if (mid) {
        st.sent[o.id] = now;
        if (typeof mid === 'number') st.msgIds[o.id] = mid;
        sentAnything = true;
      }
    }
  }

  // 2b. V128: Gửi ngay tin HUỶ LỆNH CHỜ (reply vào tin lệnh chờ) nếu lệnh chờ bị huỷ hoặc mất hiệu lực
  const sigById = new Map(allSignals.map(x => [x.id, x]));
  for (const co of cancelledOrders) {
    if (!st.pendingMsgIds[co.id] || st.cancelledSent[co.id]) continue;
    const replyId = typeof st.pendingMsgIds[co.id] === 'number' ? st.pendingMsgIds[co.id] : null;
    const msg = [
      `<b>🚫 ĐÃ HUỶ LỆNH CHỜ · XAUUSD</b> [${tagLbl(co.setupTag)}] <i>(Twelve Data)</i>`,
      `${sideLbl(co.side)} · Entry <code>${co.entry}</code> · SL <code>${co.sl}</code>`,
      `Lý do huỷ: <i>${co.closeReason || 'Hết hiệu lực / bị phá điều kiện'}</i>`
    ].join('\n');
    const mid = await sendTelegram(msg, replyId);
    if (mid) {
      st.cancelledSent[co.id] = now;
      sentAnything = true;
    }
  }
  for (const [pid, pmid] of Object.entries(st.pendingMsgIds)) {
    if (st.activatedSent[pid] || st.cancelledSent[pid] || st.sent[pid]) continue;
    if (sigById.has(pid)) continue;
    const replyId = typeof pmid === 'number' ? pmid : null;
    const msg = [
      `<b>🚫 ĐÃ HUỶ LỆNH CHỜ · XAUUSD</b> <i>(Twelve Data)</i>`,
      `Mã lệnh: <code>${pid}</code>`,
      `Lý do huỷ: <i>Lệnh không còn trong danh sách chờ (hết hạn / sai cấu trúc)</i>`
    ].join('\n');
    const mid = await sendTelegram(msg, replyId);
    if (mid) {
      st.cancelledSent[pid] = now;
      sentAnything = true;
    }
  }

  // V8.7: Hàm xử lý chung duy nhất thứ tự chạm SL / TP1 / TP2 / TP3 trên 1 nến OHLC (đồng nhất với app.js)
  const resolveBarOutcomeV87 = (side, bar, sl, tp1, tp2 = null, tp3 = null) => {
    if (!bar) return { outcome: 'UNKNOWN', hitSl: false, hitTp1: false, hitTp2: false, hitTp3: false };
    const isLong = side === 'long';
    const hitSl = Number.isFinite(+sl) && (isLong ? bar.l <= +sl : bar.h >= +sl);
    const hitTp1 = Number.isFinite(+tp1) && (isLong ? bar.h >= +tp1 : bar.l <= +tp1);
    const hitTp2 = tp2 != null && Number.isFinite(+tp2) && (isLong ? bar.h >= +tp2 : bar.l <= +tp2);
    const hitTp3 = tp3 != null && Number.isFinite(+tp3) && (isLong ? bar.h >= +tp3 : bar.l <= +tp3);
    if (hitSl && (hitTp1 || hitTp2 || hitTp3)) return { outcome: 'AMBIGUOUS_BAR', hitSl: true, hitTp1, hitTp2, hitTp3 };
    if (hitSl) return { outcome: 'SL', hitSl: true, hitTp1: false, hitTp2: false, hitTp3: false };
    if (hitTp3) return { outcome: 'TP3', hitSl: false, hitTp1: true, hitTp2: true, hitTp3: true };
    if (hitTp2) return { outcome: 'TP2', hitSl: false, hitTp1: true, hitTp2: true, hitTp3: false };
    if (hitTp1) return { outcome: 'TP1', hitSl: false, hitTp1: true, hitTp2: false, hitTp3: false };
    return { outcome: 'NONE', hitSl: false, hitTp1: false, hitTp2: false, hitTp3: false };
  };
  // 3. V8.2: Báo NGAY TỨC THÌ khi lệnh ĐANG MỞ chạm TP1 / TP2 / TP3 (kiểm tra cả giá live & râu nến hiện tại)
  const _lastM15 = gold.m15[gold.m15.length - 1] || null;
  const _liveHi = _lastM15 ? Math.max(_lastM15.h ?? -Infinity, lastPx ?? -Infinity) : (lastPx ?? -Infinity);
  const _liveLo = _lastM15 ? Math.min(_lastM15.l ?? Infinity, lastPx ?? Infinity) : (lastPx ?? Infinity);
  const _touchedTp = (o, tpVal) => {
    if (tpVal == null || !Number.isFinite(+tpVal)) return false;
    return o.side === 'long' ? _liveHi >= +tpVal : _liveLo <= +tpVal;
  };
  for (const o of activeOrRecent) {
    if (o.status !== 'open' && o.status !== 'win') continue;
    if (!st.sent[o.id] && !st.msgIds[o.id] && !st.pendingMsgIds[o.id]) continue;
    const replyId = typeof st.msgIds[o.id] === 'number'
      ? st.msgIds[o.id]
      : (typeof st.pendingMsgIds[o.id] === 'number' ? st.pendingMsgIds[o.id] : null);
    const liveCheck = o.status === 'open';
    const h1 = Boolean(o.hitTp1 || o.status === 'win' || (liveCheck && _touchedTp(o, o.tp1)));
    const h2 = Boolean(o.hitTp2 || (liveCheck && _touchedTp(o, o.tp2)));
    const h3 = Boolean(o.hitTp3 || (liveCheck && _touchedTp(o, o.tp3)));
    const hitPrice = o.side === 'long' ? (Number.isFinite(_liveHi) ? _liveHi.toFixed(2) : (lastPx ?? '—')) : (Number.isFinite(_liveLo) ? _liveLo.toFixed(2) : (lastPx ?? '—'));
    const fmtTpLine = () => {
      const t1 = h1 ? `🟢 <b><u>TP1: ${o.tp1}</u></b>` : `TP1: <code>${o.tp1}</code>`;
      const t2 = o.tp2 != null ? (h2 ? `🟢 <b><u>TP2: ${o.tp2}</u></b>` : `TP2: <code>${o.tp2}</code>`) : 'TP2: —';
      const t3 = o.tp3 != null ? (h3 ? `🟢 <b><u>TP3: ${o.tp3}</u></b>` : `TP3: <code>${o.tp3}</code>`) : 'TP3: —';
      return `${t1} | ${t2} | ${t3}`;
    };
    const metaLine = `Entry: <code>${o.entry}</code> · Chạm: <code>${hitPrice}</code> · ${fmtVn(now)}`;
    if (h1 && !st.tp1Sent[o.id]) {
      const msg = [`<b>🎯 ĐẠT TP1 (Chốt 1/2) · XAUUSD</b> [${tagLbl(o.setupTag)}] <i>(Twelve Data)</i>`, `${sideLbl(o.side)} · ${metaLine}`, fmtTpLine(), `<code>id: ${o.id}</code>`].join('\n');
      const mid = await sendTelegram(msg, replyId);
      if (mid) { st.tp1Sent[o.id] = now; sentAnything = true; }
    }
    if (h2 && !st.tp2Sent[o.id]) {
      const msg = [`<b>🎯 ĐẠT TP2 · XAUUSD</b> [${tagLbl(o.setupTag)}] <i>(Twelve Data)</i>`, `${sideLbl(o.side)} · ${metaLine}`, fmtTpLine(), `<code>id: ${o.id}</code>`].join('\n');
      const mid = await sendTelegram(msg, replyId);
      if (mid) { st.tp2Sent[o.id] = now; sentAnything = true; }
    }
    if (h3 && !st.tp3Sent[o.id]) {
      const msg = [`<b>🏆 ĐẠT TP3 (Hoàn tất) · XAUUSD</b> [${tagLbl(o.setupTag)}] <i>(Twelve Data)</i>`, `${sideLbl(o.side)} · ${metaLine}`, fmtTpLine(), `<code>id: ${o.id}</code>`].join('\n');
      const mid = await sendTelegram(msg, replyId);
      if (mid) { st.tp3Sent[o.id] = now; sentAnything = true; }
    }
    const hitSlLive = o.status === 'open' && Number.isFinite(+o.sl) && (o.side === 'long' ? _liveLo <= +o.sl : _liveHi >= +o.sl);
    if (hitSlLive && !st.slSent[o.id] && !st.closedSent[o.id]) {
      const slPx = o.side === 'long' ? (Number.isFinite(_liveLo) ? _liveLo.toFixed(2) : o.sl) : (Number.isFinite(_liveHi) ? _liveHi.toFixed(2) : o.sl);
      const msg = [
        `<b>🛑 CẢNH BÁO CHẠM SL · XAUUSD</b> [${tagLbl(o.setupTag)}] <i>(Twelve Data)</i>`,
        `${sideLbl(o.side)} · Entry: <code>${o.entry}</code> · SL: <code>${o.sl}</code> · Chạm: <code>${slPx}</code>`,
        `<code>id: ${o.id}</code>`
      ].join('\n');
      const mid = await sendTelegram(msg, replyId);
      if (mid) { st.slSent[o.id] = now; sentAnything = true; }
    }
  }

  // 3b. Cảnh báo ngay khi có CHoCH đảo chiều mới trên M15 hoặc H1 (Twelve Data)
  for (const [tfLbl, arr] of [['M15', gold.m15], ['H1', gold.h1]]) {
    const ch = _detectLatestChochTw(arr, 5);
    if (!ch) continue;
    const key = `choch_${tfLbl}_${ch.dir}_${ch.t}`;
    if (st.chochSent[key]) continue;
    const dirTxt = ch.dir === 'up' ? '🟢 TĂNG (Bullish CHoCH)' : '🔴 GIẢM (Bearish CHoCH)';
    const msg = [
      `<b>⚠️ CHoCH ĐẢO CHIỀU · XAUUSD [${tfLbl}]</b> <i>(Twelve Data)</i>`,
      `Hướng: <b>${dirTxt}</b>`,
      `Phá mức swing: <code>${Number(ch.price).toFixed(2)}</code> · ${fmtVn(ch.t)}`,
      `<i>Cảnh báo kiểm tra lệnh đang mở / chốt lãi bảo vệ lợi nhuận</i>`
    ].join('\n');
    const mid = await sendTelegram(msg);
    if (mid) { st.chochSent[key] = now; sentAnything = true; }
  }

  // 3c. Gửi ngay tin riêng khi có lệnh vừa ĐÓNG / CHỐT LÃI / CẮT LỖ (reply vào lệnh gốc nếu có)
  const closedTodayAll = allSignals.filter(s => (s.status === 'win' || s.status === 'loss') && vnDayKey(s.closeTime || s.time) === todayKey);
  const _hadNewClosedBefore3c = closedTodayAll.some(s => !st.closedSent[s.id]);
  for (const cl of closedTodayAll) {
    if (st.closedSent[cl.id]) continue;
    const isWin = cl.status === 'win';
    const replyId = typeof st.msgIds[cl.id] === 'number' ? st.msgIds[cl.id] : (typeof st.pendingMsgIds[cl.id] === 'number' ? st.pendingMsgIds[cl.id] : null);
    const title = isWin ? '<b>💰 CHỐT LÃI (WIN)</b>' : '<b>🛑 ĐÓNG LỆNH / CẮT LỖ (LOSS)</b>';
    const deltaStr = cl.priceDelta != null ? `${cl.priceDelta >= 0 ? '+' : ''}${cl.priceDelta}` : '—';
    const msg = [
      `${title} · XAUUSD [${tagLbl(cl.setupTag)}]`,
      `${sideLbl(cl.side)} · Entry <code>${cl.entry}</code> → Đóng <code>${cl.closePrice ?? '—'}</code>`,
      `Lý do: <i>${cl.closeReason || (isWin ? 'Chốt lãi' : 'Cắt lỗ')}</i> · Biên độ: <b>${deltaStr} giá</b>`
    ].join('\n');
    const mid = await sendTelegram(msg, replyId);
    if (mid) {
      st.closedSent[cl.id] = now;
      sentAnything = true;
    }
  }

  // 4. Tổng kết cuối kỳ / khi có lệnh đóng mới / khi chạy thủ công
  const closedToday = allSignals.filter(s => (s.status === 'win' || s.status === 'loss') && vnDayKey(s.closeTime || s.time) === todayKey);
  const hasNewClosed = _hadNewClosedBefore3c || closedToday.some(s => !st.closedSent[s.id]);
  const isManual = EVENT_NAME === 'workflow_dispatch';
  const dueReport = (now - (st.lastReportAt || 0)) >= (REPORT_INTERVAL_MS - 60 * 1000);

  if (isManual || hasNewClosed || dueReport) {
    const openNow = allSignals.filter(s => s.status === 'open');
    const pendingNow = allSignals.filter(s => s.status === 'pending');
    let reportText = '';
    if (!openNow.length && !pendingNow.length && !hasNewClosed) {
      // V12.6: Khi không có lệnh -> chỉ gửi 📐 Fib Ext Trực Tiếp (M15 · H1 · H4)
      reportText = [
        buildFibExtLiveWorkerText(gold.m15, gold.h1, gold.h4, lastPx, 2),
        `<i>🕒 ${fmtVn(now)} UTC+7 · XAUUSD V12.6</i>`
      ].join('\n');
    } else {
      const wins = closedToday.filter(s => s.status === 'win').length;
      const losses = closedToday.filter(s => s.status === 'loss').length;
      const totalClosed = wins + losses;
      const totalToday = totalClosed + openNow.filter(s => vnDayKey(s.time) === todayKey).length;
      const wr = totalClosed ? Math.round((wins / totalClosed) * 100) : 0;
      const sumLines = [
        `<b>📊 TỔNG KẾT XAUUSD V12.6 · ${fmtVn(now)}</b> <i>(Twelve Data)</i>`,
        `Giá hiện tại: <code>${lastPx != null ? lastPx.toFixed(2) : '—'}</code>`,
        _buildStructuralSwingWorkerLine(gold.h1, gold.h4, lastPx),
        `Tổng lệnh trong ngày: <b>${totalToday}</b> (Đã đóng: ${totalClosed} · Đang mở: ${openNow.length} · Chờ: ${pendingNow.length})`,
        `Win/Loss: <b>${wins}W / ${losses}L (${wr}%)</b>`,
        '',
        buildFibExtLiveWorkerText(gold.m15, gold.h1, gold.h4, lastPx, 2)
      ].filter(Boolean);
      reportText = sumLines.join('\n');
    }
    const mid = await sendTelegram(reportText);
    if (mid) {
      for (const c of closedToday) st.closedSent[c.id] = now;
      st.lastReportAt = now;
      sentAnything = true;
    }
  }

  if (sentAnything) {
    saveState(st);
    console.log('Sent XAU-only v120 Telegram updates!');
  } else {
    console.log('No new XAU signal, TP1 hit, pending activation, or summary due — skip.');
  }
}

main().catch(e => { console.error(e); process.exit(1); });
