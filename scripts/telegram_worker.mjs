// Standalone 24/7 SMC M15 Telegram Alert & Daily Report Worker (Node 20+, zero dependencies)
// Runs on GitHub Actions even when your browser/phone is closed.
// Required GitHub Secrets: TD_API_KEY, TG_BOT_TOKEN, TG_CHAT_ID
// Sends immediately on: (1) new SMC M15 signal, (2) closed trade update, (3) manual Run workflow, or (4) every 2 hours periodic report.

import fs from 'node:fs';
import path from 'node:path';

const STATE_FILE = path.resolve('.telegram_state.json');
const TD_KEY = (process.env.TD_API_KEY || '').trim();
const TG_TOKEN = (process.env.TG_BOT_TOKEN || '').trim();
const TG_CHAT = (process.env.TG_CHAT_ID || '').trim();
const EVENT_NAME = (process.env.GITHUB_EVENT_NAME || '').trim();
const FIXED_LOT = 0.005;
const REPORT_INTERVAL_MS = 2 * 3600 * 1000; // Gửi báo cáo + lệnh đang mở mỗi 2 giờ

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
      lastReportAt: Number(raw?.lastReportAt) || 0
    };
  } catch {
    return { sent: {}, closedSent: {}, lastReportAt: 0 };
  }
}

function trimMap(obj, max = 200) {
  const keys = Object.keys(obj || {});
  if (keys.length <= max) return obj || {};
  keys.sort((a, b) => (obj[b] || 0) - (obj[a] || 0));
  const out = {};
  for (const k of keys.slice(0, max)) out[k] = obj[k];
  return out;
}

function saveState(st) {
  st.sent = trimMap(st.sent, 200);
  st.closedSent = trimMap(st.closedSent, 200);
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

async function fetchTwelveDataM15() {
  if (!TD_KEY) return null;
  try {
    const url = `https://api.twelvedata.com/time_series?symbol=XAU/USD&interval=15min&outputsize=500&timezone=UTC&apikey=${encodeURIComponent(TD_KEY)}`;
    const res = await fetch(url);
    const d = await res.json();
    if (!res.ok || d?.status === 'error' || !Array.isArray(d?.values)) {
      console.error('Twelve Data error:', d?.message || res.status);
      return null;
    }
    const bars = d.values.slice().reverse().map(r => {
      const dt = String(r.datetime || '').replace(' ', 'T');
      return { t: new Date(dt.endsWith('Z') ? dt : dt + 'Z').getTime(), o: +r.open, h: +r.high, l: +r.low, c: +r.close, v: +(r.volume || 1) };
    }).filter(b => Number.isFinite(b.t) && Number.isFinite(b.c));
    return bars.length >= 80 ? { bars, src: 'Twelve Data' } : null;
  } catch (e) {
    console.error('Twelve Data fetch exception:', e?.message || e);
    return null;
  }
}

async function fetchBinanceM15(sym) {
  try {
    const url = `https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=15m&limit=500`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const arr = await res.json();
    const bars = Array.isArray(arr) ? arr.map(r => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] })) : [];
    return bars.length >= 80 ? bars : null;
  } catch (e) {
    console.error(`Binance ${sym} fetch exception:`, e?.message || e);
    return null;
  }
}

async function fetchGoldM15() {
  const td = await fetchTwelveDataM15();
  if (td) return td;
  console.warn('Falling back to PAXGUSDT (Binance) for XAUUSD.');
  const paxg = await fetchBinanceM15('PAXGUSDT');
  return paxg ? { bars: paxg, src: 'PAXGUSDT (dự phòng)' } : null;
}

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

  // Khớp đúng TradingView: LuxAlgo Swing = 25, Simple MSS Pivot = 3 (Close + FVG Filter)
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

    // Đóng lệnh ngay khi hoàn thành BSL/SSL ngược lại, chạm SL, TP1, hoặc đảo chiều MSS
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
      let sl, tp1, tp2, tpLabel;
      if (side === 'short') {
        sl = +(refExtreme + atr * 0.25).toFixed(dec);
        if (sl <= entry) sl = +(entry + atr * 1.2).toFixed(dec);
        if (pD && pD.l < entry) { tp1 = +pD.l.toFixed(dec); tp2 = (pW && pW.l < tp1) ? +pW.l.toFixed(dec) : +(tp1 - Math.abs(entry - tp1) * 0.6).toFixed(dec); tpLabel = 'PDL / PWL'; }
        else if (pW && pW.l < entry) { tp1 = +pW.l.toFixed(dec); tp2 = +(tp1 - Math.abs(entry - tp1) * 0.6).toFixed(dec); tpLabel = 'PWL'; }
        else { const rd = Math.abs(sl - entry); tp1 = +(entry - rd * 1.5).toFixed(dec); tp2 = +(entry - rd * 2.5).toFixed(dec); tpLabel = '1.5R / 2.5R'; }
      } else {
        sl = +(refExtreme - atr * 0.25).toFixed(dec);
        if (sl >= entry) sl = +(entry - atr * 1.2).toFixed(dec);
        if (pD && pD.h > entry) { tp1 = +pD.h.toFixed(dec); tp2 = (pW && pW.h > tp1) ? +pW.h.toFixed(dec) : +(tp1 + Math.abs(tp1 - entry) * 0.6).toFixed(dec); tpLabel = 'PDH / PWH'; }
        else if (pW && pW.h > entry) { tp1 = +pW.h.toFixed(dec); tp2 = +(tp1 + Math.abs(tp1 - entry) * 0.6).toFixed(dec); tpLabel = 'PWH'; }
        else { const rd = Math.abs(entry - sl); tp1 = +(entry + rd * 1.5).toFixed(dec); tp2 = +(entry + rd * 2.5).toFixed(dec); tpLabel = '1.5R / 2.5R'; }
      }
      const risk = Math.abs(entry - sl), rew = Math.abs(tp1 - entry);
      if (risk <= 0) continue;
      active = {
        id: `smcm15_${symLabel}_${b.t}`,
        sym: symLabel, side, entry: +entry.toFixed(dec), sl, tp1, tp2, tpLabel,
        trigger, rr: +(rew / risk).toFixed(2), time: b.t,
        status: 'open', closeTime: null, closePrice: null, closeReason: 'Đang mở', priceDelta: null
      };
    }
  }
  if (active) signals.push(active);
  signals.sort((a, b) => (b.time || 0) - (a.time || 0));
  return { signals, lastPrice: m15[m15.length - 1].c };
}

function summarizeDay(signals, todayKey, lastPrice, contract) {
  const closedToday = signals.filter(s => (s.status === 'win' || s.status === 'loss') && vnDayKey(s.closeTime || s.time) === todayKey);
  const openNow = signals.filter(s => s.status === 'open');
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
  return { wins, losses, totalClosed, openCount: openNow.length, wr, deltaPts, pnlUsd, openPts, openUsd, totalUsd: pnlUsd + openUsd, qty };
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
  const todayKey = vnDayKey(now);
  const jobs = [
    { label: 'XAUUSD', fetch: fetchGoldM15, dec: 2, contract: 100 },
    { label: 'BTCUSDT', fetch: async () => {
      const bars = await fetchBinanceM15('BTCUSDT');
      return bars ? { bars, src: 'Binance' } : null;
    }, dec: 2, contract: 1 }
  ];

  const results = [];
  let hasNewSignal = false;
  let hasNewClosed = false;
  for (const j of jobs) {
    const fetched = await j.fetch();
    if (!fetched?.bars) continue;
    const { signals, lastPrice } = analyzeSmcM15(j.label, fetched.bars, j.dec);
    const latest = signals[0] || null;
    if (latest && !st.sent[latest.id]) hasNewSignal = true;
    const closedToday = signals.filter(s => (s.status === 'win' || s.status === 'loss') && vnDayKey(s.closeTime || s.time) === todayKey);
    const newClosed = closedToday.filter(s => !st.closedSent[s.id]);
    if (newClosed.length > 0) hasNewClosed = true;
    results.push({ ...j, src: fetched.src, signals, latest, newClosed, closedToday, lastPrice, stat: summarizeDay(signals, todayKey, lastPrice, j.contract) });
  }

  if (!results.length) {
    console.log('No market data fetched — skip.');
    return;
  }

  const isManual = EVENT_NAME === 'workflow_dispatch';
  const dueReport = (now - (st.lastReportAt || 0)) >= REPORT_INTERVAL_MS;
  if (!isManual && !hasNewSignal && !hasNewClosed && !dueReport) {
    console.log('No new signal, no newly closed trade, and report interval not reached — skip.');
    return;
  }

  const tags = [];
  if (hasNewSignal) tags.push('🆕 <b>Có setup mới!</b>');
  if (hasNewClosed) tags.push('🔔 <b>Có lệnh vừa đóng!</b>');
  if (!tags.length) tags.push(isManual ? '🔄 <b>Cập nhật thủ công</b>' : '⏱ <b>Cập nhật định kỳ 2 giờ</b>');

  const lines = [
    `<b>📊 BÁO CÁO SMC M15 (${fmtVn(now)} UTC+7)</b>`,
    tags.join(' · ')
  ];

  let allW = 0, allL = 0, allClosedUsd = 0, allOpenCount = 0, allOpenUsd = 0;
  for (const r of results) {
    const s = r.stat;
    allW += s.wins;
    allL += s.losses;
    allClosedUsd += s.pnlUsd;
    allOpenCount += s.openCount;
    allOpenUsd += s.openUsd;

    lines.push('');
    lines.push(`<b>▸ ${r.label}</b> (${r.src}) · Giá: <code>${r.lastPrice?.toFixed(2) ?? '—'}</code>`);
    lines.push(`• Hôm nay (đã chốt): <b>${s.totalClosed} lệnh (${s.wins}W/${s.losses}L)</b> · WR <b>${s.wr}%</b> · <b>${fmtSigned(s.deltaPts)} giá</b> (<b>${fmtSignedUsd(s.pnlUsd)}</b> @${FIXED_LOT})`);

    const openOrders = r.signals.filter(x => x.status === 'open');
    if (openOrders.length > 0) {
      lines.push(`• <b>Lệnh đang hoạt động (${openOrders.length}):</b> Tạm tính <b>${fmtSigned(s.openPts)} giá</b> (<b>${fmtSignedUsd(s.openUsd)}</b>)`);
      for (const o of openOrders) {
        const osd = o.side === 'long' ? '🟢 BUY' : '🔴 SELL';
        const fltPts = Number.isFinite(r.lastPrice) ? (o.side === 'long' ? r.lastPrice - o.entry : o.entry - r.lastPrice) : 0;
        const fltUsd = fltPts * s.qty;
        lines.push(`  - ${osd} (${o.trigger}) ${fmtVn(o.time)} | E:<code>${o.entry}</code> SL:<code>${o.sl}</code> TP1:<code>${o.tp1}</code> | Lãi/lỗ: <b>${fmtSigned(fltPts)} giá</b> (<b>${fmtSignedUsd(fltUsd)}</b>)`);
      }
    } else {
      lines.push('• Lệnh đang hoạt động: 0');
    }

    const recent3 = r.signals.slice(0, 3);
    if (recent3.length) {
      lines.push(`• <b>${recent3.length} setup gần nhất:</b>`);
      for (const L of recent3) {
        const sideTxt = L.side === 'long' ? '🟢 BUY' : '🔴 SELL';
        let stTxt = 'Đang mở';
        if (L.status !== 'open') {
          const cUsd = (Number(L.priceDelta) || 0) * s.qty;
          stTxt = `${L.status.toUpperCase()} (${L.closeReason}) ${fmtSigned(L.priceDelta)} giá / ${fmtSignedUsd(cUsd)}`;
        }
        lines.push(`  - ${sideTxt} ${fmtVn(L.time)} | E:<code>${L.entry}</code> SL:<code>${L.sl}</code> TP1:<code>${L.tp1}</code> → <b>${stTxt}</b>`);
      }
    } else {
      lines.push('• Chưa có setup SMC M15.');
    }
  }

  const totalAll = allW + allL;
  const totalWr = totalAll ? Math.round((allW / totalAll) * 100) : 0;
  const grandTotalUsd = allClosedUsd + allOpenUsd;
  lines.push('');
  lines.push(`<b>TỔNG ĐÃ CHỐT:</b> ${totalAll} lệnh (${allW}W/${allL}L) · WR <b>${totalWr}%</b> · <b>${fmtSignedUsd(allClosedUsd)}</b> (lot ${FIXED_LOT})`);
  lines.push(`<b>ĐANG HOẠT ĐỘNG:</b> ${allOpenCount} lệnh · Lãi/lỗ tạm tính <b>${fmtSignedUsd(allOpenUsd)}</b>`);
  lines.push(`<b>TỔNG CỘNG (CHỐT + TẠM TÍNH):</b> <b>${fmtSignedUsd(grandTotalUsd)}</b>`);

  const ok = await sendTelegram(lines.join('\n'));
  if (ok) {
    for (const r of results) {
      if (r.latest) st.sent[r.latest.id] = now;
      for (const c of r.closedToday) st.closedSent[c.id] = now;
    }
    st.lastReportAt = now;
    saveState(st);
    console.log('Sent SMC M15 report + active orders & PnL to Telegram!');
  }
}

main().catch(e => { console.error(e); process.exit(1); });
