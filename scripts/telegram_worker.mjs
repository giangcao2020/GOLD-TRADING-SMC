// Standalone 24/7 Telegram Alert & Report Worker (Node 20+, zero dependencies)
// Runs every 15 minutes via Google Apps Script (workflow_dispatch) or immediately on new signal / closed trade.
// Required GitHub Secrets: TD_API_KEY, TG_BOT_TOKEN, TG_CHAT_ID
// Tín hiệu XAU/USD (Twelve Data) dùng chung khối XAU-CORE với app.js: H4/M15, 1H PK kép, Fib Ext H1, Fib Ext M15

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
  const m15 = await fetchTwelveData('15min', 1000);
  const h1 = await fetchTwelveData('1h', 800);
  const h4 = await fetchTwelveData('4h', 400);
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

// ===== XAU-CORE:BEGIN — khối này GIỐNG HỆT trong app.js và scripts/telegram_worker.mjs. Sửa 1 nơi phải chép sang nơi kia. =====
// Nguyên tắc: (1) chỉ dùng nến đã đóng; (2) quyết định tại thời điểm nào chỉ dùng dữ liệu có trước thời điểm đó;
// (3) lệnh chờ đã bị giá chạm Entry thì tính là khớp — chạm SL cùng nến là THUA; (4) cùng 1 nến chạm SL và TP thì tính SL.
const XauCore = (() => {
  const M15 = 900000, H1 = 3600000, H4 = 14400000;
  const MIN_TP_DIST = 20; // $10 @ 0.005 lot
  const r2 = v => +v.toFixed(2);
  const closed = (arr, step, now, max) => (arr || []).filter(b => b && Number.isFinite(b.c) && b.t + step <= now).slice(-max);
  const deadHour = t => { const h = new Date(t + 7 * H1).getUTCHours(); return h >= 1 && h < 7; };
  const week = t => Math.floor((t + 3 * 86400000) / (7 * 86400000)); // tuần bắt đầu Thứ Hai 00:00 UTC
  // chỉ số nến cuối cùng đã đóng tại thời điểm `at`
  const lastClosed = (arr, step, at) => {
    let lo = 0, hi = arr.length - 1, ans = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (arr[m].t + step <= at) { ans = m; lo = m + 1; } else hi = m - 1; }
    return ans;
  };
  const ema = (arr, n) => {
    const out = new Array(arr.length).fill(null);
    if (arr.length < n) return out;
    let s = 0; for (let i = 0; i < n; i++) s += arr[i].c;
    out[n - 1] = s / n;
    const k = 2 / (n + 1);
    for (let i = n; i < arr.length; i++) out[i] = arr[i].c * k + out[i - 1] * (1 - k);
    return out;
  };
  const atr = (arr, n = 14) => {
    const out = new Array(arr.length).fill(null);
    let s = 0;
    for (let i = 0; i < arr.length; i++) {
      const b = arr[i], p = arr[i - 1];
      const tr = p ? Math.max(b.h - b.l, Math.abs(b.h - p.c), Math.abs(b.l - p.c)) : b.h - b.l;
      if (i < n) { s += tr; if (i === n - 1) out[i] = s / n; }
      else out[i] = (out[i - 1] * (n - 1) + tr) / n;
    }
    return out;
  };
  const rsi = (arr, n = 14) => {
    const out = new Array(arr.length).fill(null);
    if (arr.length <= n) return out;
    let g = 0, l = 0;
    for (let i = 1; i < arr.length; i++) {
      const d = arr[i].c - arr[i - 1].c, up = Math.max(d, 0), dn = Math.max(-d, 0);
      if (i <= n) { g += up / n; l += dn / n; } else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; }
      if (i >= n) out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
    }
    return out;
  };
  const macd = arr => {
    const a = ema(arr, 12), b = ema(arr, 26);
    const line = arr.map((_, i) => (a[i] != null && b[i] != null) ? a[i] - b[i] : 0);
    const sig = ema(line.map(c => ({ c })), 9);
    return { line, hist: line.map((v, i) => v - (sig[i] || 0)) };
  };
  const reversal = (arr, i, long) => {
    const c = arr[i], p = arr[i - 1], rng = Math.max(1e-9, c.h - c.l), body = Math.abs(c.c - c.o);
    const wick = long ? (Math.min(c.o, c.c) - c.l) / rng : (c.h - Math.max(c.o, c.c)) / rng;
    if (long) return (wick >= 0.42 && c.c >= c.o - rng * 0.1) || (c.c > c.o && p.c < p.o && c.c >= p.o && body >= rng * 0.45) || (p.c < p.o && c.c > c.o && c.c > (p.o + p.c) / 2 && body / rng >= 0.45);
    return (wick >= 0.42 && c.c <= c.o + rng * 0.1) || (c.c < c.o && p.c > p.o && c.c <= p.o && body >= rng * 0.45) || (p.c > p.o && c.c < c.o && c.c < (p.o + p.c) / 2 && body / rng >= 0.45);
  };
  const divergence = (arr, r, m, i) => {
    if (i < 42) return null;
    let lo = Math.max(5, i - 45), hi = lo;
    for (let k = lo; k <= i - 6; k++) { if (arr[k].l < arr[lo].l) lo = k; if (arr[k].h > arr[hi].h) hi = k; }
    const win = arr.slice(i - 3, i + 1);
    const curLo = Math.min(...win.map(b => b.l)), curHi = Math.max(...win.map(b => b.h));
    const rl = r[lo] || 50, rh = r[hi] || 50;
    if (reversal(arr, i, true) && curLo <= arr[lo].l * 1.002 && r[i] > rl + 2 && rl <= 42 && (m.line[i] > m.line[lo] || m.hist[i] > m.hist[lo])) return { long: true, extreme: curLo };
    if (reversal(arr, i, false) && curHi >= arr[hi].h * 0.998 && r[i] < rh - 2 && rh >= 58 && (m.line[i] < m.line[hi] || m.hist[i] < m.hist[hi])) return { long: false, extreme: curHi };
    return null;
  };
  const retraceTargets = (arr, i, long, entry) => {
    const w = arr.slice(Math.max(0, i - 60), i + 1);
    const hi = Math.max(...w.map(b => b.h)), lo = Math.min(...w.map(b => b.l));
    const span = Math.max(MIN_TP_DIST, hi - lo), s = long ? 1 : -1, base = long ? lo : hi;
    const lv = f => base + s * span * f;
    const far = (a, b) => long ? Math.max(a, b) : Math.min(a, b);
    const minTp = entry + s * MIN_TP_DIST;
    let tp1 = far(lv(0.5), minTp), label = 'Fib 0.5';
    if (s * (lv(0.5) - minTp) < 0) {
      if (s * (lv(0.618) - minTp) >= 0) { tp1 = lv(0.618); label = 'Fib 0.618'; }
      else { tp1 = minTp; label = 'Fib 0.5+ ($10)'; }
    }
    const tp2 = far(lv(0.618), tp1 + s * MIN_TP_DIST * 0.4);
    const tp3 = far(lv(0.786), tp2 + s * MIN_TP_DIST * 0.5);
    return { tp1: r2(tp1), tp2: r2(tp2), tp3: r2(tp3), label };
  };
  const trend = (htf, step, at) => { // xu hướng EMA20/50 trên nến HTF đã đóng
    const i = lastClosed(htf, step, at);
    if (i < 25) return 'flat';
    const sub = htf.slice(Math.max(0, i - 60), i + 1), a = ema(sub, 20), b = ema(sub, 50), n = sub.length - 1;
    if (a[n] == null || b[n] == null) return 'flat';
    if (a[n] > b[n] && sub[n].c >= b[n] * 0.998) return 'up';
    if (a[n] < b[n] && sub[n].c <= b[n] * 1.002) return 'dn';
    return 'flat';
  };
  const against = (long, t) => (long && t === 'dn') || (!long && t === 'up');
  const h1Momentum = h1 => {
    const e = ema(h1, 14), r = rsi(h1, 14);
    return (long, at) => {
      const i = lastClosed(h1, H1, at);
      if (i < 0 || e[i] == null || r[i] == null) return false;
      return long ? (h1[i].c > e[i] && r[i] > 50) : (h1[i].c < e[i] && r[i] < 50);
    };
  };

  // Cấu trúc thị trường theo tài liệu SMC: phá vỡ tính bằng GIÁ ĐÓNG CỬA (thân nến), không tính râu.
  //  BOS  = đóng cửa phá đỉnh/đáy swing cùng hướng đang có.
  //  CHoCH = đóng cửa phá ngược hướng, bắt buộc nến mạnh (thân >= 50%, râu phía phá <= 25%) — tức MSS.
  // Phá ngược mà nến yếu thì chưa đổi hướng, chờ nến xác nhận. Swing = fractal 5 nến, chỉ dùng sau khi đủ 5 nến xác nhận.
  function structure(bars, step, L = 5) {
    const dir = new Array(bars.length).fill(0), tag = new Array(bars.length).fill('');
    let H = null, Lw = null, d = 0, last = '';
    for (let i = 0; i < bars.length; i++) {
      const p = i - L;
      if (p >= L) {
        let isH = true, isL = true;
        for (let k = p - L; k <= i; k++) { if (k === p) continue; if (bars[k].h >= bars[p].h) isH = false; if (bars[k].l <= bars[p].l) isL = false; }
        if (isH) H = bars[p].h;
        if (isL) Lw = bars[p].l;
      }
      const b = bars[i], rng = Math.max(1e-9, b.h - b.l);
      for (const s of [1, -1]) {
        const level = s > 0 ? H : Lw;
        if (level == null || s * (b.c - level) <= 0) continue;
        const wick = s > 0 ? b.h - b.c : b.c - b.l;
        if (d === -s && !(s * (b.c - b.o) >= rng * 0.5 && wick <= rng * 0.25)) continue;
        last = d === -s ? 'CHoCH' : 'BOS';
        d = s;
        if (s > 0) H = null; else Lw = null;
      }
      dir[i] = d; tag[i] = last;
    }
    const idx = at => lastClosed(bars, step, at);
    return {
      dirAt: at => { const i = idx(at); return i < 0 ? 0 : dir[i]; },
      labelAt: (at, frame) => { const i = idx(at); return i < 0 || !dir[i] ? '' : `${tag[i]} ${frame} ${dir[i] > 0 ? '↑' : '↓'}`; }
    };
  }

  // Khớp lệnh và theo dõi kết quả — dùng chung cho mọi chiến lược.
  // o.fill >= 0: lệnh thị trường đã khớp tại đóng nến o.fill. Ngược lại: lệnh limit đặt từ nến o.start.
  const resolve = (bars, step, o) => {
    const long = o.side === 'long', s = long ? 1 : -1;
    const hitSl = b => long ? b.l <= o.sl : b.h >= o.sl;
    const reach = (b, p) => long ? b.h >= p : b.l <= p;
    const res = { status: 'pending', entry: o.entry, fillTime: null, closeTime: null, closePrice: null, closeReason: 'Chờ khớp', hitTp1: false, hitTp2: false, hitTp3: false };
    const cancel = (t, why) => Object.assign(res, { status: 'cancelled', closeTime: t, closeReason: why });
    let fill = o.fill ?? -1;
    if (fill >= 0) { res.status = 'open'; res.fillTime = bars[fill].t + step; res.closeReason = 'Đang mở'; }
    for (let j = fill >= 0 ? fill + 1 : o.start; j < bars.length; j++) {
      const b = bars[j];
      let fillBar = false;
      if (res.status === 'pending') {
        if (j >= o.start + o.expiry) return cancel(b.t, 'Hết hạn chờ');
        if (week(b.t) !== week(bars[o.start - 1].t)) return cancel(b.t, 'Sang tuần mới');
        if (o.dirAt(b.t) !== s) return cancel(b.t, 'CHoCH M15 ngược hướng');
        const touched = long ? b.l <= o.entry : b.h >= o.entry;
        if (!touched) { if (reach(b, o.tp1)) return cancel(b.t, 'Chạm TP1 trước khi khớp'); continue; }
        if (o.gate && !o.gate(b.t)) return cancel(b.t, 'H1 không xác nhận khi giá chạm Entry');
        if (s * (b.o - o.sl) <= 0) return cancel(b.t, 'Gap qua SL');
        if (s * (b.o - o.entry) < 0) res.entry = r2(b.o); // gap qua Entry: khớp giá mở cửa
        fill = j; fillBar = true;
        Object.assign(res, { status: 'open', fillTime: b.t, closeReason: 'Đang mở' });
      }
      if (!res.hitTp1) {
        if (week(b.t) !== week(res.fillTime - 1)) {
          const px = bars[j - 1].c;
          return Object.assign(res, { status: s * (px - res.entry) >= 0 ? 'win' : 'loss', closeTime: bars[j - 1].t, closePrice: px, closeReason: 'Đóng cuối tuần' });
        }
        if (hitSl(b)) return Object.assign(res, { status: 'loss', closeTime: b.t, closePrice: o.sl, closeReason: 'Chạm SL' });
        if (!fillBar && reach(b, o.tp1)) Object.assign(res, { status: 'win', hitTp1: true, closeTime: b.t, closePrice: o.tp1, closeReason: 'Chạm TP1' });
        if (!res.hitTp1 && o.dirAt(b.t + step) === -s) return Object.assign(res, { status: s * (b.c - res.entry) >= 0 ? 'win' : 'loss', closeTime: b.t, closePrice: b.c, closeReason: 'CHoCH M15 đảo chiều — đóng lệnh' });
        if (!res.hitTp1 && j - fill >= o.maxHold) return Object.assign(res, { status: s * (b.c - res.entry) >= 0 ? 'win' : 'loss', closeTime: b.t, closePrice: b.c, closeReason: 'Quá hạn giữ lệnh' });
        if (!res.hitTp1) continue;
      } else if (hitSl(b) || week(b.t) !== week(res.fillTime - 1)) break;
      if (reach(b, o.tp2)) res.hitTp2 = true;
      if (reach(b, o.tp3)) { res.hitTp3 = true; break; }
    }
    return res;
  };

  const make = (id, setupTag, o, time, res, trigger, label) => {
    const entry = res.entry, long = o.side === 'long';
    return {
      id, sym: 'XAUUSD', setupTag, side: o.side, entry, sl: o.sl, tp1: o.tp1, tp2: o.tp2, tp3: o.tp3,
      tpLabel: label, trigger, rr: r2(Math.abs(o.tp1 - entry) / Math.max(1e-6, Math.abs(entry - o.sl))),
      time: res.fillTime != null && o.fill == null ? res.fillTime : time,
      status: res.status, closeTime: res.closeTime, closePrice: res.closePrice, closeReason: res.closeReason,
      priceDelta: res.closePrice == null ? null : r2(long ? res.closePrice - entry : entry - res.closePrice),
      hitTp1: res.hitTp1, hitTp2: res.hitTp2, hitTp3: res.hitTp3
    };
  };
  const unresolved = (s, at) => s && (s.status === 'open' || s.status === 'pending' || s.closeTime >= at);

  function h4m15(m15, h1, h4, ms) {
    const a15 = atr(m15), a4 = atr(h4), e50 = ema(m15, 50), e20 = ema(m15, 20), r = rsi(m15), m = macd(m15), mom = h1Momentum(h1);
    const out = [];
    let lastIdx = -99, prev = null;
    for (let i = 52; i < m15.length; i++) {
      if (i - lastIdx < 6) continue;
      const c = m15[i], p = m15[i - 1], now = c.t + M15;
      if (deadHour(c.t) || unresolved(prev, c.t)) continue;
      const atrNow = a15[i] || c.c * 0.004, s50 = e50[i] || c.c, s50p = e50[i - 8] || s50, s20 = e20[i] || c.c, rv = r[i] || 50;
      const div = divergence(m15, r, m, i);
      const long = div ? div.long : s20 >= s50;
      if (ms.dirAt(now) !== (long ? 1 : -1) || against(long, trend(h4, H4, now)) || !mom(long, now)) continue;
      const body = Math.abs(c.c - c.o), rng = Math.max(1e-6, c.h - c.l);
      const past = m15.slice(Math.max(0, i - 20), i - 2);
      const mid = (Math.max(...past.map(b => b.h)) + Math.min(...past.map(b => b.l))) / 2;
      if (!div) {
        const trendOk = long ? (s50 >= s50p && c.c >= s50 && c.c >= mid * 0.996) : (s50 <= s50p && c.c <= s50 && c.c <= mid * 1.004);
        const rsiOk = long ? (rv >= 36 && rv <= 68) : (rv >= 32 && rv <= 64);
        const prior = [m15[i - 4], m15[i - 3], m15[i - 2], p];
        const sweep = long ? (c.l < Math.min(...prior.map(b => b.l)) && c.c > p.l) : (c.h > Math.max(...prior.map(b => b.h)) && c.c < p.h);
        const disp = (long ? c.c > c.o : c.c < c.o) && body >= atrNow * 0.7;
        const wick = long ? (Math.min(c.o, c.c) - c.l) / rng : (c.h - Math.max(c.o, c.c)) / rng;
        const confirm = long
          ? ((c.c > c.o && p.c < p.o && c.c >= p.o) || (wick >= 0.4 && c.c >= c.o) || (c.c > c.o && body / rng >= 0.52))
          : ((c.c < c.o && p.c > p.o && c.c <= p.o) || (wick >= 0.4 && c.c <= c.o) || (c.c < c.o && body / rng >= 0.52));
        if (!(trendOk && rsiOk && Math.abs(c.c - s20) <= atrNow * 2 && confirm && (sweep || disp))) continue;
      }
      const entry = r2(c.c), sign = long ? 1 : -1;
      const h4i = lastClosed(h4, H4, now);
      const eff = Math.max((h4i >= 0 && a4[h4i]) || atrNow, atrNow);
      const sl = r2(div ? div.extreme - sign * Math.max(atrNow * 0.15, entry * 0.0006) : entry - sign * Math.max(eff * 1.45, entry * 0.004));
      if (sign * (entry - sl) <= 0) continue;
      const t = retraceTargets(m15, i, long, entry);
      const o = { side: long ? 'long' : 'short', entry, sl, tp1: t.tp1, tp2: t.tp2, tp3: t.tp3, fill: i, maxHold: 576, dirAt: ms.dirAt };
      prev = make(`h4m15_XAUUSD_${c.t}`, 'H4/M15', o, c.t, resolve(m15, M15, o), `${ms.labelAt(now, 'M15')} · ${div ? 'Đảo chiều + PK RSI/MACD' : 'H4/M15 Pullback'}`, t.label);
      out.push(prev);
      lastIdx = i;
    }
    return out;
  }

  function h1div(m15, h1, h4, ms) {
    const r = rsi(h1), m = macd(h1), a = atr(h1);
    const out = [];
    let lastIdx = -99;
    for (let i = 60; i < h1.length; i++) {
      if (i - lastIdx < 10) continue;
      const c = h1[i], div = divergence(h1, r, m, i);
      const at = c.t + H1;
      // chỉ xét giai đoạn đã có dữ liệu cấu trúc M15
      if (!div || deadHour(c.t) || ms.dirAt(at) !== (div.long ? 1 : -1) || against(div.long, trend(h4, H4, at))) continue;
      const fill = lastClosed(m15, M15, at);
      const entry = r2(c.c), sign = div.long ? 1 : -1;
      const sl = r2(div.extreme - sign * Math.max((a[i] || entry * 0.004) * 0.15, entry * 0.0006));
      if (sign * (entry - sl) <= entry * 0.0008) continue;
      const t = retraceTargets(h1, i, div.long, entry);
      const o = { side: div.long ? 'long' : 'short', entry, sl, tp1: t.tp1, tp2: t.tp2, tp3: t.tp3, fill, maxHold: 720, dirAt: ms.dirAt };
      out.push(make(`h1div_XAUUSD_${c.t}`, '1H PK kép', o, c.t, resolve(m15, M15, o), `${ms.labelAt(at, 'M15')} · Đảo chiều + PK RSI/MACD`, t.label));
      lastIdx = i;
    }
    return out;
  }

  // Pivot "đi tới": mỗi lần xác nhận thêm 1 pivot (sau L nến) thì xét ngay, không bao giờ sửa lại quá khứ.
  function walkPivots(arr, L, byClose, onPivot) {
    const a = atr(arr), list = [];
    for (let now = 2 * L; now < arr.length; now++) {
      const i = now - L;
      let isH = true, isL = true;
      for (let j = i - L; j <= now; j++) {
        if (j === i) continue;
        if (arr[j].h >= arr[i].h) isH = false;
        if (arr[j].l <= arr[i].l) isL = false;
      }
      for (const kind of [isH ? 'H' : null, isL ? 'L' : null]) {
        if (!kind) continue;
        let idx = i;
        const better = (x, y) => kind === 'H' ? x > y : x < y;
        if (byClose) { // đỉnh/đáy theo giá đóng cửa, chỉ trong phạm vi nến đã có
          for (const k of [i - 1, i + 1]) if (better(arr[k].c, arr[idx].c)) idx = k;
          for (let n = 0; n < 3 && idx < now && better(arr[idx + 1].c, arr[idx].c); n++) idx++;
        }
        const price = kind === 'H' ? Math.max(arr[i].h, arr[idx].h) : Math.min(arr[i].l, arr[idx].l);
        const p = { idx, kind, price, ref: byClose ? arr[idx].c : price, t: arr[idx].t };
        const last = list[list.length - 1];
        if (last && last.kind === kind) { if (!better(p.ref, last.ref)) continue; list.pop(); }
        else if (last && Math.abs(price - last.price) < (a[i] || price * 0.004)) continue;
        const same = [...list].reverse().find(x => x.kind === kind);
        p.tag = !same ? (kind === 'H' ? 'SH' : 'SL') : (kind === 'H' ? (p.ref > same.ref ? 'HH' : 'LH') : (p.ref < same.ref ? 'LL' : 'HL'));
        list.push(p);
        const abc = pick3(list);
        if (abc) onPivot(abc, now);
      }
    }
  }
  function pick3(list) {
    const c = list.length - 1, C = list[c];
    const long = C.kind === 'L';
    if (C.tag !== (long ? 'HL' : 'LH')) return null;
    let b = c - 1;
    while (b >= 0 && !(list[b].kind !== C.kind && (long ? list[b].price > C.price : list[b].price < C.price) && C.idx - list[b].idx >= 3)) b--;
    if (b <= 0) return null;
    const B = list[b];
    let k = b - 1;
    while (k >= 0 && !(list[k].kind === C.kind && (long ? list[k].price < B.price : list[k].price > B.price))) k--;
    if (k < 0) return null;
    const A = list[k];
    if (long ? A.price >= C.price : A.price <= C.price) return null;
    return { long, A, B, C };
  }

  // Order Block swing H1 (dùng để thu hẹp SL quá rộng)
  function swingObs(arr, L) {
    if (arr.length < Math.max(20, L * 3)) return [];
    const piv = [];
    for (let i = L; i < arr.length - L; i++) {
      let isH = true, isL = true;
      for (let j = i - L; j <= i + L; j++) { if (j === i) continue; if (arr[j].h >= arr[i].h) isH = false; if (arr[j].l <= arr[i].l) isL = false; }
      if (isH) piv.push({ idx: i, price: arr[i].h, kind: 'H' });
      if (isL) piv.push({ idx: i, price: arr[i].l, kind: 'L' });
    }
    const a = atr(arr, Math.min(200, Math.max(14, Math.floor(arr.length / 2))));
    const out = [];
    let H = null, Lw = null, q = 0;
    for (let i = L * 2; i < arr.length; i++) {
      while (q < piv.length && piv[q].idx + L <= i) { const p = piv[q++]; if (p.kind === 'H') H = { ...p }; else Lw = { ...p }; }
      for (const [p, long] of [[H, true], [Lw, false]]) {
        if (!p || p.broken || !(long ? arr[i].c > p.price : arr[i].c < p.price)) continue;
        p.broken = true;
        let best = p.idx, ext = long ? Infinity : -Infinity;
        for (let k = p.idx; k < i; k++) {
          const b = arr[k], wide = b.h - b.l >= 2 * (a[k] || b.c * 0.004);
          const v = long ? (wide ? b.h : b.l) : (wide ? b.l : b.h);
          if (long ? v < ext : v > ext) { ext = v; best = k; }
        }
        out.push({ long, top: arr[best].h, bot: arr[best].l });
      }
    }
    return out;
  }

  function fibH1(m15, h1, h4, ms) {
    const a = atr(h1), mom = h1Momentum(h1), out = [], used = new Set();
    let prev = {};
    walkPivots(h1, 5, false, ({ long, A, B, C }, confIdx) => {
      const at = h1[confIdx].t + H1, side = long ? 'long' : 'short', sign = long ? 1 : -1;
      if (used.has(C.t) || ms.dirAt(at) !== sign || against(long, trend(h4, H4, at)) || !m15.length || m15[0].t > C.t) return;
      const start = lastClosed(m15, M15, at) + 1;
      if (start <= 0 || start > m15.length || unresolved(prev[side], at)) return;
      const seg = m15.slice(0, start).filter(b => b.t >= C.t);
      if (!seg.length) return;
      const ext = long ? Math.max(...seg.map(b => b.h)) : Math.min(...seg.map(b => b.l));
      const mLeg = sign * (ext - C.price), leg = Math.abs(B.price - A.price);
      if (mLeg <= 0 || leg <= 0) return;
      const entry = r2(ext - sign * mLeg * 0.705);
      const ref = a[C.idx] || C.price * 0.004;
      let sl = r2((long ? Math.min(C.price, A.price) : Math.max(C.price, A.price)) - sign * Math.max(ref * 0.25, C.price * 0.0008));
      const wide = Math.abs(C.price - sl), aNow = a[confIdx] || ref;
      if (wide > aNow * 2.2 || wide > 45) {
        const sub = h1.slice(0, confIdx + 1);
        const c = [...swingObs(sub, 5), ...swingObs(sub, 3)].filter(o => o.long === long && (long ? o.bot < C.price : o.top > C.price));
        if (c.length) {
          const best = c.reduce((x, y) => Math.abs((long ? y.bot : y.top) - C.price) < Math.abs((long ? x.bot : x.top) - C.price) ? y : x);
          const tight = r2((long ? best.bot : best.top) - sign * aNow * 0.25), d = Math.abs(C.price - tight);
          if (d < wide && d >= aNow * 0.4) sl = tight;
        }
      }
      const tp = f => r2(C.price + sign * leg * f);
      const o = { side, entry, sl, tp1: tp(1), tp2: tp(1.272), tp3: tp(1.414), start, expiry: 96, maxHold: 240, gate: t => mom(long, t), dirAt: ms.dirAt };
      if (!(sign * (entry - sl) > 0 && sign * (o.tp1 - entry) > 0)) return;
      const res = start < m15.length ? resolve(m15, M15, o) : { status: 'pending', entry, closeReason: 'Chờ khớp', closeTime: null, closePrice: null, fillTime: null, hitTp1: false, hitTp2: false, hitTp3: false };
      prev[side] = make(`xaufib_XAUUSD_${C.t}`, 'Fib Ext', o, at, res, `${ms.labelAt(at, 'M15')} · ${A.tag}→${B.tag}→${C.tag} · OTE 0.705`, 'Ext 1.0 / 1.272 / 1.414');
      used.add(C.t);
      out.push(prev[side]);
    });
    return out;
  }

  function fibM15(m15, h1, ms) {
    const hs = structure(h1, H1);
    const a = atr(m15), out = [], used = new Set();
    let prev = null;
    walkPivots(m15, 5, true, ({ long, A, B, C }, confIdx) => {
      const side = long ? 'long' : 'short', sign = long ? 1 : -1, at = m15[confIdx].t + M15;
      const aVal = a[C.idx] || C.price * 0.002, leg = Math.abs(B.price - A.price);
      if (used.has(C.t) || deadHour(C.t) || leg < aVal * 0.8 || unresolved(prev, at)) return;
      if (ms.dirAt(at) !== sign || hs.dirAt(at) === -sign) return; // đúng hướng CHoCH/BOS M15, không ngược cấu trúc H1
      let entry = r2(C.price), ob = false;
      for (let k = Math.min(confIdx, C.idx + 1); k >= Math.max(0, C.idx - 2); k--) {
        const b = m15[k];
        if ((long ? b.c < b.o : b.c > b.o) && sign * (b.o - C.price) <= aVal * 0.1) { entry = r2(b.o); ob = true; break; }
      }
      let fvg = null;
      for (let k = Math.max(2, Math.min(A.idx, B.idx) + 2); k <= Math.min(confIdx, Math.max(A.idx, B.idx)); k++) {
        const x = m15[k - 2], y = m15[k];
        const edge = long ? x.h : x.l;
        if ((long ? y.l > x.h && edge < Math.min(C.price, entry) : y.h < x.l && edge > Math.max(C.price, entry)) && (fvg == null || sign * (edge - fvg) > 0)) fvg = edge;
      }
      const base = fvg ?? (long ? Math.min(C.price, A.price) : Math.max(C.price, A.price));
      const sl = r2(base - sign * Math.max(aVal * 0.25, C.price * 0.0004));
      const tp = f => r2(C.price + sign * leg * f);
      const o = { side, entry, sl, tp1: tp(0.85), tp2: tp(1.272), tp3: tp(1.886), start: confIdx + 1, expiry: 32, maxHold: 384, dirAt: ms.dirAt };
      if (!(sign * (entry - sl) > 0 && sign * (o.tp1 - entry) > 0)) return;
      prev = make(`fibm15_XAUUSD_${C.t}`, 'Fib Ext M15', o, at, resolve(m15, M15, o), `${ms.labelAt(at, 'M15')} · ${A.tag}→${B.tag}→${C.tag}${ob ? ' · Limit OB' : ' · Limit biên C'}`, 'Ext 0.85 / 1.272 / 1.886');
      used.add(C.t);
      out.push(prev);
    });
    return out;
  }

  function run(rawM15, rawH1, rawH4, now = Date.now()) {
    const m15 = closed(rawM15, M15, now, 1000), h1 = closed(rawH1, H1, now, 800), h4 = closed(rawH4, H4, now, 400);
    if (m15.length < 80 || h1.length < 65 || h4.length < 30) return { h4m15: [], h1div: [], fibH1: [], fibM15: [] };
    const desc = a => a.sort((x, y) => y.time - x.time);
    const ms = structure(m15, M15);
    return { h4m15: desc(h4m15(m15, h1, h4, ms)), h1div: desc(h1div(m15, h1, h4, ms)), fibH1: desc(fibH1(m15, h1, h4, ms)), fibM15: desc(fibM15(m15, h1, ms)) };
  }
  return { run, resolve, structure };
})();
// ===== XAU-CORE:END =====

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
function _detectPivotsTw(arr, len = 5, atrMult = 1.0) {
  const L = Math.max(2, Math.min(20, (len || 5) | 0));
  const atrArr = _calcAtrTw(arr, 14);
  const raw = [];
  for (let i = L; i < arr.length - L; i++) {
    let isH = true, isL = true;
    for (let j = i - L; j <= i + L; j++) {
      if (j === i) continue;
      if (arr[j].h >= arr[i].h) isH = false;
      if (arr[j].l <= arr[i].l) isL = false;
    }
    if (isH) raw.push({ idx: i, price: arr[i].h, kind: 'H', t: arr[i].t });
    if (isL) raw.push({ idx: i, price: arr[i].l, kind: 'L', t: arr[i].t });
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

function _calcXauConfluence(sig, h1, h4, allSignals) {
  let score = 45;
  const factors = [];
  const isLong = sig.side === 'long';
  const t = sig.time || Date.now();

  // 1. H4 Trend Bias (EMA20 vs EMA50)
  if (Array.isArray(h4) && h4.length >= 30) {
    let idx = -1;
    for (let k = h4.length - 1; k >= 0; k--) { if (h4[k].t + 14400000 <= t + 900000) { idx = k; break; } }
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
    for (let k = h1.length - 1; k >= 0; k--) { if (h1[k].t + 3600000 <= t + 900000) { idx = k; break; } }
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
    (other.time || 0) <= t && t - (other.time || 0) <= 4 * 3600 * 1000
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
  const core = XauCore.run(gold.m15, gold.h1, gold.h4, now);
  const allSignals = [...core.h4m15, ...core.h1div, ...core.fibH1, ...core.fibM15].sort((a, b) => (b.time || 0) - (a.time || 0));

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
      `<i>Trạng thái: Đang chờ khớp</i>`,
      p.setupTag === 'Fib Ext' ? '<i>⚠️ Chỉ vào nếu khi giá tới Entry, nến H1 đã đóng vẫn đúng phía EMA14 và RSI50.</i>' : ''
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
    const liveCheck = o.status === 'open' && _lastM15 && _lastM15.t > o.time;
    const h1 = Boolean(o.hitTp1 || (liveCheck && _touchedTp(o, o.tp1)));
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
    const hitSlLive = liveCheck && Number.isFinite(+o.sl) && (o.side === 'long' ? _liveLo <= +o.sl : _liveHi >= +o.sl);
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
    const wins = closedToday.filter(s => s.status === 'win').length;
    const losses = closedToday.filter(s => s.status === 'loss').length;
    const totalClosed = wins + losses;
    const totalToday = totalClosed + allSignals.filter(s => s.status === 'open' && vnDayKey(s.time) === todayKey).length;
    const wr = totalClosed ? Math.round((wins / totalClosed) * 100) : 0;

    const sumLines = [
      `<b>📊 TỔNG KẾT XAUUSD · ${fmtVn(now)}</b> <i>(Twelve Data)</i>`,
      `Giá hiện tại: <code>${lastPx != null ? lastPx.toFixed(2) : '—'}</code>`,
      _buildStructuralSwingWorkerLine(gold.h1, gold.h4, lastPx),
      `Tổng lệnh trong ngày: <b>${totalToday}</b> (Đã đóng: ${totalClosed} · Đang mở: ${allSignals.filter(s => s.status === 'open').length})`,
      `Win/Loss: <b>${wins}W / ${losses}L (${wr}%)</b>`
    ].filter(Boolean);
    const mid = await sendTelegram(sumLines.join('\n'));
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
