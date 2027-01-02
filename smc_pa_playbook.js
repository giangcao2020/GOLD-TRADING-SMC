/* smc_pa_playbook.js — v1.0
 * Bộ Danh Sách Giao Dịch SMC & Price Action (tích hợp trực tiếp 2 tài liệu PDF):
 *   1) SMC Master Guide Part 1 (The Trading iCon Academy, 48 tr.)
 *      - Pre-Chart Checklist 14 bước (CONTEXT 7 + EXECUTION & TESTING 7, tr.45)
 *      - Chống đếm trùng 4 nhóm Confluence: Location · Event · Trigger · Feasibility (tr.38)
 *      - Close-confirmed BOS vs Wick-only breach · CHoCH vs MSS · Sweep-to-Shift (tr.13–15, 40–41)
 *      - Premium / Discount / Equilibrium 50% · Strong/Weak · Protected Swing (tr.10, 17–18, 37)
 *      - Position Sizing & Net Expectancy (R) + Trade Research Journal đầy đủ (tr.43, 46)
 *   2) Price Action Setup Ebook (The Trading Adda, 72 tr.)
 *      - Đầy đủ 19 Setup Price Action khung M15 (PA-01 → PA-19, tr.3–52)
 *      - Quét tự động nến M15 đã đóng: Hammer, Shooting Star, Bull/Bear Engulfing, Doji (tr.67–71)
 *      - Cảnh báo bẫy giá (Trap) & phân kỳ RSI (RSI Divergence)
 */
(function () {
  'use strict';

  const VN_SHIFT_MS = 7 * 3600 * 1000;
  const CHECKLIST_KEY = 't49_smc_pa_checklist_v1';
  const JOURNAL_KEY = 't49_smc_pa_journal_v1';
  const CALC_KEY = 't49_smc_pa_calc_v1';
  const NOTES_KEY = 't49_smc_pa_notes_v1';
  const PA_HISTORY_KEY = 't49_smc_pa_history_v5';
  const PA_COOLDOWN_MS = 8 * 15 * 60 * 1000; // Chống spam liên tiếp 8 nến M15 (2 giờ)
  const PA_SCAN_DAYS = 60;
  const PA_SCAN_MS = PA_SCAN_DAYS * 86400 * 1000;
  const _paReplayStamp = {};
  const _paMemCache = {};

  const ui = {
    tab: 'checklist', // 'checklist' | 'pa' | 'journal'
    paFilter: 'hist',
    smcFilter: 'hist',  // 'all' | 'match' | 'hist' | 'buy' | 'sell' | 'trap' | 'break' | 'rev'
    paLiveWrFlt: 'all', // 'all' | 'buy' | 'sell' | 'wr50' | 'haswr'
    smcLiveWrFlt: 'all', // 'all' | 'buy' | 'sell' | 'wr50' | 'haswr'
    feeR: 0.05,          // 0 | 0.05 | 0.08 | 0.10 (phí/spread mỗi lệnh đóng)
    sessFilter: 'all',   // 'all' | 'asia' | 'eu' | 'us' | 'dead'
    dateFilter: '',      // 'YYYY-MM-DD' (UTC+7)
    monthFilter: '',     // 'YYYY-MM' (UTC+7)
    histLimit: 100,      // tăng dần khi bấm Xem thêm
    lastRenderSig: ''
  };

  function _$(sel, root = document) { return root.querySelector(sel); }
  function _$$(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }
  function _safe(fn, fb) { try { return fn(); } catch (_) { return fb; } }
  function _loadJson(key, fb) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fb; } catch (_) { return fb; }
  }
  function _saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) { if (Array.isArray(val) && val.length > 500) { try { localStorage.setItem(key, JSON.stringify(val.slice(-Math.floor(val.length * 0.6)))); } catch (__) {} } }
  }
  function _esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function _fmtTimeVn(ts) {
    if (!Number.isFinite(ts) || ts <= 0) return '—';
    const d = new Date(ts + VN_SHIFT_MS);
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mi = String(d.getUTCMinutes()).padStart(2, '0');
    return `${dd}/${mm} ${hh}:${mi}`;
  }
  function _dayKeyVn(ts) {
    return new Date(ts + VN_SHIFT_MS).toISOString().slice(0, 10);
  }
  function _bridge() {
    return window.XAUPRO_PLAYBOOK_BRIDGE || null;
  }
  function _fmtP(v, sym) {
    const b = _bridge();
    if (b && typeof b.fmtP === 'function' && Number.isFinite(v)) return b.fmtP(v, sym);
    if (!Number.isFinite(v)) return '—';
    return v.toFixed(2);
  }
  function _toast(msg) {
    const b = _bridge();
    if (b && typeof b.toast === 'function') b.toast(msg);
  }

  // ===== Technical helpers (pure, zero lookahead) =====
  function calcRsi(bars, period = 14) {
    const out = new Array(bars.length).fill(null);
    if (!bars || bars.length <= period) return out;
    let gain = 0, loss = 0;
    for (let i = 1; i <= period; i++) {
      const diff = bars[i].c - bars[i - 1].c;
      if (diff >= 0) gain += diff; else loss -= diff;
    }
    let avgG = gain / period;
    let avgL = loss / period;
    out[period] = avgL === 0 ? 100 : (100 - 100 / (1 + avgG / avgL));
    for (let i = period + 1; i < bars.length; i++) {
      const diff = bars[i].c - bars[i - 1].c;
      avgG = (avgG * (period - 1) + (diff > 0 ? diff : 0)) / period;
      avgL = (avgL * (period - 1) + (diff < 0 ? -diff : 0)) / period;
      out[i] = avgL === 0 ? 100 : (100 - 100 / (1 + avgG / avgL));
    }
    return out;
  }

  function calcAtr(bars, period = 14) {
    if (!bars || bars.length < period + 1) return null;
    let sum = 0;
    const start = Math.max(1, bars.length - period);
    for (let i = start; i < bars.length; i++) {
      const b = bars[i], p = bars[i - 1];
      sum += Math.max(b.h - b.l, Math.abs(b.h - p.c), Math.abs(b.l - p.c));
    }
    return sum / (bars.length - start);
  }

  function findSwings(bars, win = 2) {
    const highs = [], lows = [];
    if (!bars || bars.length < win * 2 + 1) return { highs, lows };
    for (let i = win; i < bars.length - win; i++) {
      let isH = true, isL = true;
      for (let j = 1; j <= win; j++) {
        if (bars[i].h <= bars[i - j].h || bars[i].h < bars[i + j].h) isH = false;
        if (bars[i].l >= bars[i - j].l || bars[i].l > bars[i + j].l) isL = false;
      }
      if (isH) highs.push({ idx: i, price: bars[i].h, t: bars[i].t });
      if (isL) lows.push({ idx: i, price: bars[i].l, t: bars[i].t });
    }
    return { highs, lows };
  }

  // Candlestick patterns per Trading Adda PDF p.67–71
  function detectCandlestick(bars) {
    const n = bars ? bars.length : 0;
    if (n < 2) return { tags: [], primary: null };
    const b = bars[n - 1];
    const p = bars[n - 2];
    const body = Math.abs(b.c - b.o);
    const range = Math.max(b.h - b.l, 1e-9);
    const upWick = b.h - Math.max(b.o, b.c);
    const dnWick = Math.min(b.o, b.c) - b.l;
    const pBody = Math.abs(p.c - p.o);
    const tags = [];

    const isDoji = body <= range * 0.12;
    const isHammer = body > 0 && dnWick >= body * 2 && upWick <= Math.max(body * 0.6, range * 0.15);
    const isShootingStar = body > 0 && upWick >= body * 2 && dnWick <= Math.max(body * 0.6, range * 0.15);
    const isBullEngulf = p.c < p.o && b.c > b.o && b.o <= p.c && b.c >= p.o && body > pBody * 1.02;
    const isBearEngulf = p.c > p.o && b.c < b.o && b.o >= p.c && b.c <= p.o && body > pBody * 1.02;

    if (isBullEngulf) tags.push({ id: 'bull_engulf', label: 'Bullish Engulfing', side: 'buy', desc: 'Nhấn chìm tăng (tr.69)' });
    if (isBearEngulf) tags.push({ id: 'bear_engulf', label: 'Bearish Engulfing', side: 'sell', desc: 'Nhấn chìm giảm (tr.70)' });
    if (isHammer) tags.push({ id: 'hammer', label: b.c >= b.o ? 'Hammer (Xanh)' : 'Hammer (Đỏ)', side: 'buy', desc: 'Râu dưới ≥ 2× thân (tr.67)' });
    if (isShootingStar) tags.push({ id: 'shooting_star', label: b.c < b.o ? 'Shooting Star (Đỏ)' : 'Shooting Star (Xanh)', side: 'sell', desc: 'Râu trên ≥ 2× thân (tr.68)' });
    if (isDoji) tags.push({ id: 'doji', label: 'Doji', side: 'flat', desc: 'Lưỡng lự / cảnh báo đảo chiều (tr.71)' });

    return {
      tags,
      primary: tags[0] || null,
      body, range, upWick, dnWick,
      wickRatio: +(Math.max(upWick, dnWick) / range * 100).toFixed(0),
      isBullEngulf, isBearEngulf, isHammer, isShootingStar, isDoji,
      closeTime: b.t
    };
  }

  // Linear regression slope helper for trendline/channel detection
  function slopeOf(pts) {
    if (!pts || pts.length < 2) return 0;
    const n = pts.length;
    let sx = 0, sy = 0, sxy = 0, sxx = 0;
    for (const pt of pts) {
      sx += pt.idx; sy += pt.price;
      sxy += pt.idx * pt.price; sxx += pt.idx * pt.idx;
    }
    const den = n * sxx - sx * sx;
    return Math.abs(den) < 1e-9 ? 0 : (n * sxy - sx * sy) / den;
  }

  // 19 Price Action Setups catalog (Trading Adda PDF p.3–52)
  const PA_CATALOG = [
    { num: 1, code: 'PA-01', side: 'buy', cat: 'trap', page: 'p.3–4', name: 'Bullish Channel + Selling Trap', smc: 'SSL Sweep + Channel Break', rule: 'Kênh giảm bị phá đáy giả (Selling Trap). BUY khi nến M15 đóng cửa trên trendline trên. SL dưới đáy trap.' },
    { num: 2, code: 'PA-02', side: 'buy', cat: 'break', page: 'p.5–6', name: 'Box Range Higher High Breakout', smc: 'External Range BOS', rule: 'Giá đi ngang trong hộp, xuất hiện chuỗi Higher High/Higher Low. BUY khi phá đỉnh hộp trước đó, SL ngắn dưới HL.' },
    { num: 3, code: 'PA-03', side: 'buy', cat: 'rev', page: 'p.7–8', name: 'Break & Retest Support + Bullish Engulfing', smc: 'Breaker / Flip Retest', rule: 'Sau khi phá kháng cự, không đuổi giá. Chờ giá hồi về hỗ trợ cũ + nến Bullish Engulfing & cấu trúc HH mới BUY.' },
    { num: 4, code: 'PA-04', side: 'sell', cat: 'trap', page: 'p.9–12', name: 'Rising Neckline Pullback + Bearish RSI Div', smc: 'HTF Bearish + IDM Sweep', rule: 'Trong xu hướng giảm, giá hồi lên chạm đường viền cổ nhưng RSI hạ dần. SELL khi gãy neckline, TP đáy cũ.' },
    { num: 5, code: 'PA-05', side: 'sell', cat: 'trap', page: 'p.13–16', name: 'Breakout Trap (Fakeout) + Bearish RSI Div', smc: 'BSL Sweep / Failed Break', rule: 'Giá phá đỉnh khiến phe mua FOMO nhưng RSI phân kỳ giảm. Tìm cơ hội SELL khi đóng ngược lại vào biên.' },
    { num: 6, code: 'PA-06', side: 'sell', cat: 'rev', page: 'p.17–18', name: 'Double Top Breakdown', smc: 'EQH Sweep + MSS', rule: 'Hai đỉnh ngang nhau kèm đường viền cổ ngang hoặc dốc lên. SELL ngay khi nến đóng gãy neckline.' },
    { num: 7, code: 'PA-07', side: 'buy', cat: 'trap', page: 'p.19–21', name: 'Support Liquidity Grab (Selling Trap)', smc: 'SSL Sweep + Return Close', rule: 'Quét râu phá giả dưới hỗ trợ (bẫy bán) rồi đóng ngược lại lên trên. BUY, SL dưới râu thấp nhất, TP đỉnh cũ.' },
    { num: 8, code: 'PA-08', side: 'both', cat: 'break', page: 'p.22–24', name: 'Morning 1st 15M Candle Breakout (ORB)', smc: 'Session Range Break', rule: 'Đánh dấu High/Low nến M15 đầu phiên. Chờ nến đóng phá lên/xuống biên đầu tiên để theo hướng momentum về mức cũ.' },
    { num: 9, code: 'PA-09', side: 'buy', cat: 'trap', page: 'p.25–26', name: 'Demand Zone + Selling Trap', smc: 'Demand OB + Sweep', rule: 'Giá quay lại vùng cầu (Demand), tạo cú phá giả xuống dưới (Selling Trap). BUY khi phục hồi, SL dưới đáy trap.' },
    { num: 10, code: 'PA-10', side: 'buy', cat: 'rev', page: 'p.27–29', name: 'Inverse Head & Shoulders', smc: 'SSL Sweep + CHoCH→BOS', rule: 'Vai trái → Đầu thấp hơn → Vai phải cao hơn. BUY khi phá neckline. T1: SL dưới vai phải; T2: SL dưới đầu.' },
    { num: 11, code: 'PA-11', side: 'buy', cat: 'break', page: 'p.30–32', name: 'Trendline Break (Wait for Retest)', smc: 'Internal → External Shift', rule: 'Không bắt đáy ngay cú bật đầu. Chờ nến đóng trên trendline giảm + retest giữ vững/tạo HL mới BUY.' },
    { num: 12, code: 'PA-12', side: 'sell', cat: 'trap', page: 'p.33–35', name: 'Double Top at Resistance + Bearish RSI Div', smc: 'Premium BSL + Divergence', rule: 'Sau nhịp tăng mạnh đừng mua breakout ngay. Khi xuất hiện Double Top + phân kỳ giảm RSI tại kháng cự → SELL.' },
    { num: 13, code: 'PA-13', side: 'buy', cat: 'trap', page: 'p.36–38', name: 'Symmetrical Triangle Shakeout', smc: 'SSL Inducement + Expansion', rule: 'Tam giác cân nén giá, rũ bỏ phá giả cạnh dưới (đừng bán!) rồi bật phá cạnh trên → BUY về đỉnh tam giác.' },
    { num: 14, code: 'PA-14', side: 'buy', cat: 'rev', page: 'p.39–41', name: 'HH/HL Reversal & Double Bottom Break', smc: 'Bullish CHoCH + BOS', rule: 'Từ chuỗi LH/LL chuyển sang tạo Higher Low & 2 đáy. BUY khi nến đóng phá đỉnh ngang (neckline).' },
    { num: 15, code: 'PA-15', side: 'buy', cat: 'break', page: 'p.42–43', name: 'Long Descending Trendline Breakout', smc: 'Trendline Liquidity Break', rule: 'Đường xu hướng giảm chạm nhiều lần bị phá dứt khoát bởi nến xanh mạnh. BUY, SL dưới nến phá vỡ/đáy gần.' },
    { num: 16, code: 'PA-16', side: 'buy', cat: 'break', page: 'p.44–45', name: 'Consolidation Range Breakout', smc: 'Range Expansion', rule: 'Giá tích lũy ngang giữ chắc 2 biên trên/dưới. BUY khi đóng nến & retest thành công phía trên kháng cự hộp.' },
    { num: 17, code: 'PA-17', side: 'sell', cat: 'rev', page: 'p.46–48', name: 'Resistance Bearish Engulfing Rejection', smc: 'Supply / Rejection Block', rule: 'Giá chạm kháng cự mạnh xuất hiện nến Bearish Engulfing rõ rệt. SELL sau khi xác nhận, SL trên đỉnh cặp nến.' },
    { num: 18, code: 'PA-18', side: 'buy', cat: 'break', page: 'p.49–50', name: 'Resistance Break & Support Retest Flip', smc: 'BOS + Mitigation Retest', rule: 'Nến đóng phá kháng cự ngang, sau đó giá pullback retest sạch không gãy hỗ trợ mới → BUY theo nhịp tiếp diễn.' },
    { num: 19, code: 'PA-19', side: 'buy', cat: 'break', page: 'p.51–52', name: 'Major Falling Trendline Continuation', smc: 'HTF Structure Align', rule: 'Phá vỡ đường giảm dài hạn sau giai đoạn cạn lực bán. BUY khi xác nhận đóng nến trên trendline, SL dưới đáy gần.' }
  ];

  function loadPaHistory() {
    const raw = _loadJson(PA_HISTORY_KEY, []);
    return Array.isArray(raw) ? raw : [];
  }
  function savePaHistory(arr) {
    const _cut = Date.now() - PA_SCAN_MS;
    const _kept = Array.isArray(arr)
      ? arr.filter(x => (x.t || 0) >= _cut).slice().sort((a, b) => (a.t || 0) - (b.t || 0)).slice(-2000)
      : [];
    _saveJson(PA_HISTORY_KEY, _kept);
  }
  function getPaSymbolHistory(sym) {
    if (_paMemCache[sym] && Array.isArray(_paMemCache[sym].list)) {
      return _paMemCache[sym].list.slice();
    }
    return loadPaHistory().filter(x => x.sym === sym).sort((a, b) => (b.t || 0) - (a.t || 0));
  }
  function clearPaSymbolHistory(sym) {
    delete _paMemCache[sym];
    delete _paReplayStamp[sym];
    savePaHistory(loadPaHistory().filter(x => x.sym !== sym));
  }
  function _paStatsByCode(hist) {
    const map = {};
    for (const h of hist) {
      if (!map[h.code]) map[h.code] = { count: 0, lastT: 0, lastPrice: null, lastOrigin: '' };
      map[h.code].count += 1;
      if ((h.t || 0) > map[h.code].lastT) {
        map[h.code].lastT = h.t || 0;
        map[h.code].lastPrice = h.price;
        map[h.code].lastOrigin = h.origin || 'PAST';
      }
    }
    return map;
  }

  function _buildPaPlan(item, last, prevH, prevL, first15m, atr, px) {
    let dir = item.side;
    if (dir === 'both') dir = (first15m && last.c < first15m.l) ? 'sell' : 'buy';
    const entry = last.c;
    // v270: Nới buffer SL tránh quét râu M15 + TP1 1.0R / TP2 1.5R (dời SL về BE sau TP1)
    const buf = Math.max(atr * 0.5, px * 0.0006);
    const minRisk = Math.max(atr * 1.25, px * 0.0012);
    const maxRisk = Math.max(atr * 4.0, minRisk * 1.6);
    let sl;
    if (dir === 'buy') {
      const rawSl = Math.min(last.l, prevL) - buf;
      const rawR = entry - rawSl;
      sl = (rawR >= minRisk && rawR <= maxRisk) ? rawSl : (entry - Math.min(Math.max(rawR, minRisk), maxRisk));
    } else {
      const rawSl = Math.max(last.h, prevH) + buf;
      const rawR = rawSl - entry;
      sl = (rawR >= minRisk && rawR <= maxRisk) ? rawSl : (entry + Math.min(Math.max(rawR, minRisk), maxRisk));
    }
    const risk = Math.max(Math.abs(entry - sl), minRisk * 0.6);
    const tp1 = dir === 'buy' ? (entry + risk * 1.0) : (entry - risk * 1.0);
    const tp2 = dir === 'buy' ? (entry + risk * 1.5) : (entry - risk * 1.5);
    return {
      dir,
      entry: +entry.toFixed(2),
      sl: +sl.toFixed(2),
      tp1: +tp1.toFixed(2),
      tp2: +tp2.toFixed(2),
      rr1: +(Math.abs(tp1 - entry) / risk).toFixed(1),
      rr2: +(Math.abs(tp2 - entry) / risk).toFixed(1)
    };
  }

  function _evalPaSnapshot(sym, m15, h1, livePrice, smc18) {
    if (!m15 || m15.length < 30) return null;
    const lastIdx = m15.length - 1;
    const last = m15[lastIdx];
    const px = Number.isFinite(livePrice) && livePrice > 0 ? livePrice : last.c;
    const atr = calcAtr(m15, 14) || Math.max(px * 0.002, 0.5);
    const rsi = calcRsi(m15, 14);
    const lastRsi = rsi[lastIdx];
    const candle = detectCandlestick(m15);

    const rangeBars = (h1 && h1.length >= 24) ? h1.slice(-60) : m15.slice(-96);
    const extHi = Math.max(...rangeBars.map(x => x.h));
    const extLo = Math.min(...rangeBars.map(x => x.l));
    const eq = (extHi + extLo) / 2;
    const posPct = extHi > extLo ? (px - extLo) / (extHi - extLo) : 0.5;
    const zoneLabel = posPct >= 0.55 ? 'PREMIUM' : (posPct <= 0.45 ? 'DISCOUNT' : 'MID-RANGE');

    const swSlice = m15.slice(-80);
    const sw = findSwings(swSlice, 2);
    const offset = Math.max(0, m15.length - 80);
    const highs = sw.highs.map(s => ({ ...s, idx: s.idx + offset }));
    const lows = sw.lows.map(s => ({ ...s, idx: s.idx + offset }));
    const tol = Math.max(atr * 0.35, 1e-6);

    const todayKey = _dayKeyVn(last.t);
    let pdh = null, pdl = null, prevDay = null;
    for (let i = m15.length - 1; i >= 0; i--) {
      const dk = _dayKeyVn(m15[i].t);
      if (dk < todayKey) {
        if (!prevDay) prevDay = dk;
        if (dk !== prevDay) break;
        pdh = pdh === null ? m15[i].h : Math.max(pdh, m15[i].h);
        pdl = pdl === null ? m15[i].l : Math.min(pdl, m15[i].l);
      }
    }

    let asiaHi = null, asiaLo = null, first15m = null;
    for (let i = Math.max(0, m15.length - 96); i < m15.length; i++) {
      const bar = m15[i];
      if (_dayKeyVn(bar.t) === todayKey) {
        const hr = new Date(bar.t + VN_SHIFT_MS).getUTCHours();
        if (hr >= 7 && hr < 14) {
          asiaHi = asiaHi === null ? bar.h : Math.max(asiaHi, bar.h);
          asiaLo = asiaLo === null ? bar.l : Math.min(asiaLo, bar.l);
        }
        if (!first15m && hr >= 7) first15m = bar;
      }
    }

    let hasEqh = false, hasEql = false;
    if (highs.length >= 2) {
      if (Math.abs(highs[highs.length - 1].price - highs[highs.length - 2].price) <= tol) hasEqh = true;
    }
    if (lows.length >= 2) {
      if (Math.abs(lows[lows.length - 1].price - lows[lows.length - 2].price) <= tol) hasEql = true;
    }

    let bearRsiDiv = false, bullRsiDiv = false;
    if (highs.length >= 2) {
      const a = highs[highs.length - 2], c = highs[highs.length - 1];
      if (c.price >= a.price - tol * 0.3 && rsi[a.idx] !== null && rsi[c.idx] !== null && rsi[c.idx] < rsi[a.idx] - 2.5) bearRsiDiv = true;
    }
    if (lows.length >= 2) {
      const a = lows[lows.length - 2], c = lows[lows.length - 1];
      if (c.price <= a.price + tol * 0.3 && rsi[a.idx] !== null && rsi[c.idx] !== null && rsi[c.idx] > rsi[a.idx] + 2.5) bullRsiDiv = true;
    }

    const hiSlope = highs.length >= 3 ? slopeOf(highs.slice(-3)) : (highs.length >= 2 ? slopeOf(highs.slice(-2)) : 0);
    const loSlope = lows.length >= 3 ? slopeOf(lows.slice(-3)) : (lows.length >= 2 ? slopeOf(lows.slice(-2)) : 0);
    const recent30 = m15.slice(-30);
    const boxHi = Math.max(...recent30.slice(0, -1).map(x => x.h));
    const boxLo = Math.min(...recent30.slice(0, -1).map(x => x.l));
    const boxRange = boxHi - boxLo;
    const isTightBox = boxRange <= atr * 7.5;
    const boxHiRetest = recent30.length >= 4 ? Math.max(...recent30.slice(0, -2).map(x => x.h)) : boxHi;
    const boxLoRetest = recent30.length >= 4 ? Math.min(...recent30.slice(0, -2).map(x => x.l)) : boxLo;
    const isTightBoxRetest = (boxHiRetest - boxLoRetest) <= atr * 7.5;
    const prevBar = m15.length >= 2 ? m15[m15.length - 2] : null;

    const prevH = highs.length ? highs[highs.length - 1].price : boxHi;
    const prevL = lows.length ? lows[lows.length - 1].price : boxLo;
    const prev2H = highs.length >= 2 ? highs[highs.length - 2].price : prevH;
    const prev2L = lows.length >= 2 ? lows[lows.length - 2].price : prevL;
    const sweptLow = last.l < prevL && last.c > prevL;
    const sweptHigh = last.h > prevH && last.c < prevH;

    const paResults = PA_CATALOG.map(item => {
      let status = 'IDLE';
      let liveNote = '';
      switch (item.num) {
        case 1:
          if (hiSlope < 0 && loSlope < 0 && last.c > prevH) { status = 'MATCH'; liveNote = 'Đóng trên đỉnh kênh giảm sau nhịp rũ!'; }
          else if (hiSlope < 0 && loSlope < 0) { status = 'WATCH'; liveNote = 'Đang có kênh giảm (chờ bẫy bán/break lên).'; }
          break;
        case 2:
          if (isTightBox && last.c > boxHi && prevL >= prev2L) { status = 'MATCH'; liveNote = `HH/HL phá đóng trên hộp ${_fmtP(boxHi, sym)}`; }
          else if (isTightBox && last.c > (boxHi + boxLo) / 2) { status = 'WATCH'; liveNote = `Hộp [${_fmtP(boxLo, sym)}–${_fmtP(boxHi, sym)}]`; }
          break;
        case 3:
          if (prevL > prev2L && Math.abs(last.l - prev2H) <= atr * 0.8 && (candle.isBullEngulf || candle.isHammer)) {
            status = 'MATCH'; liveNote = `Retest ${_fmtP(prev2H, sym)} + ${candle.primary?.label || 'nến tăng'}`;
          } else if (Math.abs(px - prev2H) <= atr * 0.8) { status = 'WATCH'; liveNote = 'Giá sát vùng hỗ trợ flip cũ.'; }
          break;
        case 4:
          if (loSlope > 0 && bearRsiDiv && last.c < prevL) { status = 'MATCH'; liveNote = 'Gãy neckline + phân kỳ giảm RSI!'; }
          else if (loSlope > 0 && bearRsiDiv) { status = 'WATCH'; liveNote = `RSI Div giảm (RSI ${lastRsi ? lastRsi.toFixed(1) : '—'})`; }
          break;
        case 5:
          if (sweptHigh && bearRsiDiv) { status = 'MATCH'; liveNote = 'Fakeout phá đỉnh + RSI phân kỳ giảm!'; }
          else if (sweptHigh || bearRsiDiv) { status = 'WATCH'; liveNote = sweptHigh ? 'Vừa quét đỉnh đóng ngược vào.' : 'Có phân kỳ giảm RSI.'; }
          break;
        case 6:
          if (hasEqh && last.c < prevL) { status = 'MATCH'; liveNote = 'Double Top đã gãy neckline!'; }
          else if (hasEqh) { status = 'WATCH'; liveNote = `EQH quanh ${_fmtP(prevH, sym)} (chờ gãy neckline)`; }
          break;
        case 7:
          if (sweptLow) { status = 'MATCH'; liveNote = `Quét râu dưới ${_fmtP(prevL, sym)} đóng ngược lên!`; }
          else if (Math.abs(px - prevL) <= atr * 0.6) { status = 'WATCH'; liveNote = `Sát hỗ trợ ${_fmtP(prevL, sym)}`; }
          break;
        case 8:
          if (first15m) {
            if (last.c > first15m.h && last.c > last.o && (last.c - first15m.h) <= atr * 2.5) { status = 'MATCH'; liveNote = `Phá LÊN High M15 đầu (${_fmtP(first15m.h, sym)})`; }
            else if (last.c < first15m.l && last.c < last.o && (first15m.l - last.c) <= atr * 2.5) { status = 'MATCH'; liveNote = `Phá XUỐNG Low M15 đầu (${_fmtP(first15m.l, sym)})`; }
            else { status = 'WATCH'; liveNote = `Biên 15M đầu [${_fmtP(first15m.l, sym)}–${_fmtP(first15m.h, sym)}]`; }
          }
          break;
        case 9:
          if (posPct <= 0.4 && (sweptLow || (pdl !== null && last.l < pdl && last.c > pdl))) {
            status = 'MATCH'; liveNote = 'Vùng Demand + bẫy bán đóng phục hồi!';
          } else if (posPct <= 0.4) { status = 'WATCH'; liveNote = 'Giá đang ở vùng Discount/Demand.'; }
          break;
        case 10:
          if (lows.length >= 3) {
            const [L, H, R] = lows.slice(-3);
            if (H.price < L.price && H.price < R.price && last.c > prevH) { status = 'MATCH'; liveNote = 'Vai-Đầu-Vai ngược đã phá cổ!'; }
            else if (H.price < L.price && H.price < R.price) { status = 'WATCH'; liveNote = 'Đang hình thành vai phải I-H&S.'; }
          }
          break;
        case 11:
          if (hiSlope < 0 && last.c > prevH && candle.isBullEngulf) { status = 'MATCH'; liveNote = 'Phá TL giảm + nến tăng xác nhận!'; }
          else if (hiSlope < 0 && px > prevL && px <= prevH) { status = 'WATCH'; liveNote = 'Chờ đóng vượt TL giảm + retest.'; }
          break;
        case 12:
          if (posPct >= 0.6 && hasEqh && bearRsiDiv) { status = 'MATCH'; liveNote = 'Double Top kháng cự + RSI phân kỳ giảm!'; }
          else if (posPct >= 0.6 && (hasEqh || bearRsiDiv)) { status = 'WATCH'; liveNote = 'Vùng Premium có tín hiệu suy yếu.'; }
          break;
        case 13:
          if (hiSlope < 0 && loSlope > 0 && last.c > prevH) { status = 'MATCH'; liveNote = 'Tam giác cân phá LÊN sau nén!'; }
          else if (hiSlope < 0 && loSlope > 0) { status = 'WATCH'; liveNote = 'Giá đang nén trong tam giác cân.'; }
          break;
        case 14:
          if (hasEql && prevL >= prev2L - tol * 0.4 && last.c > prevH) { status = 'MATCH'; liveNote = 'Double Bottom + HL phá đỉnh!'; }
          else if (hasEql || bullRsiDiv) { status = 'WATCH'; liveNote = `EQL quanh ${_fmtP(prevL, sym)}${bullRsiDiv ? ' + RSI↑' : ''}`; }
          break;
        case 15:
          if (highs.length >= 3 && hiSlope < 0 && last.c > prevH && last.c > last.o) { status = 'MATCH'; liveNote = 'Nến xanh đóng phá TL giảm dài!'; }
          else if (highs.length >= 3 && hiSlope < 0) { status = 'WATCH'; liveNote = 'Đang theo dõi trendline giảm 3 chạm.'; }
          break;
        case 16:
          if (isTightBoxRetest && prevBar && prevBar.c > boxHiRetest && last.l <= boxHiRetest + atr * 0.35 && last.c > boxHiRetest && last.c > last.o) { status = 'MATCH'; liveNote = `Break & retest trên hộp ${_fmtP(boxHiRetest, sym)}`; }
          else if (isTightBox) { status = 'WATCH'; liveNote = `Tích lũy biên hẹp (${(boxRange / atr).toFixed(1)}×ATR)`; }
          break;
        case 17:
          if (posPct >= 0.55 && (candle.isBearEngulf || candle.isShootingStar)) {
            status = 'MATCH'; liveNote = `Kháng cự + ${candle.primary?.label || 'nến từ chối giảm'}!`;
          } else if (posPct >= 0.65) { status = 'WATCH'; liveNote = 'Sát kháng cự (chờ Bearish Engulfing).'; }
          break;
        case 18:
          if (last.c > prevH && last.l <= prevH + atr * 0.35 && last.c > last.o) {
            status = 'MATCH'; liveNote = `Break & giữ trên ${_fmtP(prevH, sym)}`;
          } else if (px > prevH && Math.abs(px - prevH) <= atr * 0.9) {
            status = 'WATCH'; liveNote = 'Chờ retest kháng cự thành hỗ trợ.';
          }
          break;
        case 19:
          if (hiSlope < 0 && last.c > prevH && (smc18 && smc18.dominant === 'long')) {
            status = 'MATCH'; liveNote = 'Đồng thuận phá TL giảm + SMC BUY!';
          } else if (hiSlope < 0 && last.c > prevH) { status = 'WATCH'; liveNote = 'Vừa phá TL giảm (cần đồng thuận HTF).'; }
          break;
      }
      // v258: Lọc nến đảo chiều ngược hướng để giảm SL giả
      if (status === 'MATCH') {
        const effDir = item.side === 'both' ? ((first15m && last.c < first15m.l) ? 'sell' : 'buy') : item.side;
        if (effDir === 'buy' && (candle.isBearEngulf || candle.isShootingStar)) {
          status = 'WATCH';
          liveNote = 'Bỏ qua do nến M15 từ chối giảm (tránh SL).';
        } else if (effDir === 'sell' && (candle.isBullEngulf || candle.isHammer)) {
          status = 'WATCH';
          liveNote = 'Bỏ qua do nến M15 từ chối tăng (tránh SL).';
        }
      }
      const plan = (status === 'MATCH') ? _buildPaPlan(item, last, prevH, prevL, first15m, atr, px) : null;
      return { ...item, status, liveNote, plan };
    });

    return {
      last, px, atr, lastRsi, lastTime: last.t,
      extHi, extLo, eq, posPct, zoneLabel, inMidRange: zoneLabel === 'MID-RANGE',
      pdh, pdl, asiaHi, asiaLo, hasEqh, hasEql, bearRsiDiv, bullRsiDiv,
      first15m, candle, paResults
    };
  }

  function syncPaHistory(sym, m15, h1, livePrice, smc18) {
    if (!m15 || m15.length < 30) return getPaSymbolHistory(sym);
    const lastBarT = m15[m15.length - 1].t;
    const h1Len = Array.isArray(h1) ? h1.length : 0;
    const stamp = `${m15.length}_${lastBarT}_${h1Len}`;
    const hit = _paMemCache[sym];
    if (hit && hit.stamp === stamp && Array.isArray(hit.list)) {
      return hit.list;
    }

    // v273: Replay sạch từ cũ -> mới trong RAM (không trộn localStorage cũ làm lệch cooldown & nhảy số)
    const list = [];
    const existingKeys = new Set();
    const _lastSigByCd = {};

    const addSnap = (snap, origin) => {
      if (!snap || !snap.paResults) return;
      for (const item of snap.paResults) {
        if (item.status !== 'MATCH') continue;
        const pl = item.plan || null;
        const effSide = pl ? pl.dir : item.side;
        const key = `${sym}|${item.code}|${effSide}|${snap.lastTime}`;
        if (existingKeys.has(key)) {
          if (origin === 'LIVE') {
            const ex = list.find(x => x.key === key);
            if (ex) ex.origin = 'LIVE';
          }
          continue;
        }
        // Cooldown chuẩn theo thời gian tăng dần: bỏ qua nếu cùng mẫu PA + cùng chiều trong 8 nến M15 (2 giờ)
        const cdKey = `${sym}|${item.code}|${effSide}`;
        if (_lastSigByCd[cdKey] && (snap.lastTime - _lastSigByCd[cdKey]) < PA_COOLDOWN_MS) {
          continue;
        }
        _lastSigByCd[cdKey] = snap.lastTime;
        existingKeys.add(key);
        list.push({
          key,
          id: `PA_${item.code}_${snap.lastTime}`,
          sym,
          code: item.code,
          num: item.num,
          name: item.name,
          side: effSide,
          cat: item.cat,
          smc: item.smc,
          t: snap.lastTime,
          price: snap.last.c,
          entry: pl ? pl.entry : snap.last.c,
          sl: pl ? pl.sl : null,
          tp1: pl ? pl.tp1 : null,
          tp2: pl ? pl.tp2 : null,
          rr1: pl ? pl.rr1 : 1.0,
          rr2: pl ? pl.rr2 : 1.5,
          outcome: 'OPEN',
          tp1Hit: false,
          exitT: 0,
          pnlR: null,
          zone: snap.zoneLabel,
          rsi: Number.isFinite(snap.lastRsi) ? +snap.lastRsi.toFixed(1) : null,
          candle: snap.candle && snap.candle.primary ? snap.candle.primary.label : '',
          note: item.liveNote || '',
          origin
        });
      }
    };

    const _cut60 = lastBarT - PA_SCAN_MS;
    let startIdx = m15.findIndex(b => b.t >= _cut60);
    if (startIdx < 0) startIdx = 30;
    startIdx = Math.max(30, startIdx);
    const h1Arr = Array.isArray(h1) ? h1 : [];
    let h1Ptr = 0;
    for (let i = startIdx; i < m15.length; i++) {
      const subM15 = m15.slice(Math.max(0, i - 119), i + 1);
      const tCut = subM15[subM15.length - 1].t;
      while (h1Ptr < h1Arr.length && h1Arr[h1Ptr].t <= tCut) h1Ptr++;
      const subH1 = h1Arr.slice(Math.max(0, h1Ptr - 60), h1Ptr);
      const isLast = (i === m15.length - 1);
      const snap = _evalPaSnapshot(sym, subM15, subH1, isLast ? livePrice : subM15[subM15.length - 1].c, isLast ? smc18 : null);
      addSnap(snap, isLast ? 'LIVE' : 'PAST');
    }

    // Evaluate OPEN PA setups against subsequent closed M15 bars (SL-first, BE after TP1)
    for (const h of list) {
      if (!Number.isFinite(h.sl) || h.outcome !== 'OPEN') continue;
      const isBuy = h.side === 'buy';
      for (const b of m15) {
        if (b.t <= h.t) continue;
        const activeSl = h.tp1Hit ? h.entry : h.sl;
        const hitSl = isBuy ? (b.l <= activeSl) : (b.h >= activeSl);
        const hitTp1 = Number.isFinite(h.tp1) && (isBuy ? (b.h >= h.tp1) : (b.l <= h.tp1));
        const hitTp2 = Number.isFinite(h.tp2) && (isBuy ? (b.h >= h.tp2) : (b.l <= h.tp2));
        if (hitSl) {
          h.outcome = h.tp1Hit ? 'WIN_TP1' : 'LOSS_SL';
          h.exitT = b.t;
          h.pnlR = h.tp1Hit ? +(0.5 * (h.rr1 || 1.0)).toFixed(2) : -1.0;
          break;
        }
        if (hitTp2) {
          h.tp1Hit = true;
          h.outcome = 'WIN_TP2';
          h.exitT = b.t;
          h.pnlR = +(0.5 * (h.rr1 || 1.0) + 0.5 * (h.rr2 || 1.5)).toFixed(2);
          break;
        }
        if (hitTp1 && !h.tp1Hit) {
          h.tp1Hit = true;
        }
      }
    }

    const sorted = list.slice().sort((a, b) => (b.t || 0) - (a.t || 0));
    const _firstT = m15[startIdx]?.t || 0;
    const _lastT = m15[m15.length - 1]?.t || 0;
    const _spanDays = (_firstT && _lastT) ? Math.max(0.1, (_lastT - _firstT) / 86400000) : 0;
    _paMemCache[sym] = {
      stamp,
      list: sorted,
      barsTested: m15.length - startIdx,
      firstT: _firstT,
      lastT: _lastT,
      spanDays: _spanDays,
      doneAt: Date.now()
    };
    _paReplayStamp[sym] = stamp;
    try {
      const others = loadPaHistory().filter(x => x && x.sym !== sym);
      savePaHistory(others.concat(sorted.slice(0, 600)));
    } catch (_) {}
    return sorted;
  }

  // Live M15 context & 19 PA pattern evaluation
  function evaluateContext(sym) {
    const b = _bridge();
    const ctx = b && typeof b.getContext === 'function' ? b.getContext(sym) : null;
    if (!ctx || !ctx.m15 || ctx.m15.length < 30) {
      return { ok: false, sym, reason: 'Thiếu nến M15 đã đóng (cần ≥ 30 nến).' };
    }
    const m15 = ctx.m15;
    const h1 = ctx.h1 || [];
    const h4 = ctx.h4 || [];
    const d1 = ctx.d1 || [];
    const lastIdx = m15.length - 1;
    const last = m15[lastIdx];
    const px = Number.isFinite(ctx.livePrice) && ctx.livePrice > 0 ? ctx.livePrice : last.c;
    const atr = calcAtr(m15, 14) || Math.max(px * 0.002, 0.5);
    const rsi = calcRsi(m15, 14);
    const lastRsi = rsi[lastIdx];
    const candle = detectCandlestick(m15);

    // Context range: prefer H1 closed (last 60), else M15 (last 96)
    const rangeBars = h1.length >= 24 ? h1.slice(-60) : m15.slice(-96);
    const extHi = Math.max(...rangeBars.map(x => x.h));
    const extLo = Math.min(...rangeBars.map(x => x.l));
    const eq = (extHi + extLo) / 2;
    const posPct = extHi > extLo ? (px - extLo) / (extHi - extLo) : 0.5;
    const zoneLabel = posPct >= 0.55 ? 'PREMIUM' : (posPct <= 0.45 ? 'DISCOUNT' : 'MID-RANGE');

    // M15 swings & tolerances
    const sw = findSwings(m15.slice(-80), 2);
    const offset = Math.max(0, m15.length - 80);
    const highs = sw.highs.map(s => ({ ...s, idx: s.idx + offset }));
    const lows = sw.lows.map(s => ({ ...s, idx: s.idx + offset }));
    const tol = Math.max(atr * 0.35, 1e-6);

    // PDH/PDL (UTC+7)
    const todayKey = _dayKeyVn(last.t);
    let pdh = null, pdl = null, prevDay = null;
    for (let i = m15.length - 1; i >= 0; i--) {
      const dk = _dayKeyVn(m15[i].t);
      if (dk < todayKey) {
        if (!prevDay) prevDay = dk;
        if (dk !== prevDay) break;
        pdh = pdh === null ? m15[i].h : Math.max(pdh, m15[i].h);
        pdl = pdl === null ? m15[i].l : Math.min(pdl, m15[i].l);
      }
    }

    // Asia High/Low (07:00-14:00 UTC+7) & ORB 1st 15M candle of session
    let asiaHi = null, asiaLo = null;
    let first15m = null;
    for (let i = Math.max(0, m15.length - 96); i < m15.length; i++) {
      const bar = m15[i];
      if (_dayKeyVn(bar.t) === todayKey) {
        const hr = new Date(bar.t + VN_SHIFT_MS).getUTCHours();
        if (hr >= 7 && hr < 14) {
          asiaHi = asiaHi === null ? bar.h : Math.max(asiaHi, bar.h);
          asiaLo = asiaLo === null ? bar.l : Math.min(asiaLo, bar.l);
        }
        if (!first15m && hr >= 7) first15m = bar;
      }
    }

    // EQH / EQL detection
    let hasEqh = false, hasEql = false;
    if (highs.length >= 2) {
      const h1p = highs[highs.length - 1], h2p = highs[highs.length - 2];
      if (Math.abs(h1p.price - h2p.price) <= tol) hasEqh = true;
    }
    if (lows.length >= 2) {
      const l1p = lows[lows.length - 1], l2p = lows[lows.length - 2];
      if (Math.abs(l1p.price - l2p.price) <= tol) hasEql = true;
    }

    // Bearish RSI divergence on last 2 swing highs
    let bearRsiDiv = false, bullRsiDiv = false;
    if (highs.length >= 2) {
      const a = highs[highs.length - 2], c = highs[highs.length - 1];
      if (c.price >= a.price - tol * 0.3 && rsi[a.idx] !== null && rsi[c.idx] !== null && rsi[c.idx] < rsi[a.idx] - 2.5) {
        bearRsiDiv = true;
      }
    }
    if (lows.length >= 2) {
      const a = lows[lows.length - 2], c = lows[lows.length - 1];
      if (c.price <= a.price + tol * 0.3 && rsi[a.idx] !== null && rsi[c.idx] !== null && rsi[c.idx] > rsi[a.idx] + 2.5) {
        bullRsiDiv = true;
      }
    }

    // Recent trendline slopes
    const hiSlope = highs.length >= 3 ? slopeOf(highs.slice(-3)) : (highs.length >= 2 ? slopeOf(highs.slice(-2)) : 0);
    const loSlope = lows.length >= 3 ? slopeOf(lows.slice(-3)) : (lows.length >= 2 ? slopeOf(lows.slice(-2)) : 0);
    const recent30 = m15.slice(-30);
    const boxHi = Math.max(...recent30.slice(0, -1).map(x => x.h));
    const boxLo = Math.min(...recent30.slice(0, -1).map(x => x.l));
    const boxRange = boxHi - boxLo;
    const isTightBox = boxRange <= atr * 7.5;
    const boxHiRetest = recent30.length >= 4 ? Math.max(...recent30.slice(0, -2).map(x => x.h)) : boxHi;
    const boxLoRetest = recent30.length >= 4 ? Math.min(...recent30.slice(0, -2).map(x => x.l)) : boxLo;
    const isTightBoxRetest = (boxHiRetest - boxLoRetest) <= atr * 7.5;
    const prevBar = m15.length >= 2 ? m15[m15.length - 2] : null;

    const smc18 = ctx.smc18 || null;
    const kz = ctx.killzone || null;

    // Evaluate all 19 PA setups live
    const paResults = PA_CATALOG.map(item => {
      let status = 'IDLE'; // 'MATCH' | 'WATCH' | 'IDLE'
      let liveNote = '';
      const prevH = highs.length ? highs[highs.length - 1].price : boxHi;
      const prevL = lows.length ? lows[lows.length - 1].price : boxLo;
      const prev2H = highs.length >= 2 ? highs[highs.length - 2].price : prevH;
      const prev2L = lows.length >= 2 ? lows[lows.length - 2].price : prevL;
      const sweptLow = last.l < prevL && last.c > prevL;
      const sweptHigh = last.h > prevH && last.c < prevH;

      switch (item.num) {
        case 1:
          if (hiSlope < 0 && loSlope < 0 && last.c > prevH) { status = 'MATCH'; liveNote = 'Đóng trên đỉnh kênh giảm sau nhịp rũ!'; }
          else if (hiSlope < 0 && loSlope < 0) { status = 'WATCH'; liveNote = 'Đang có kênh giảm (chờ bẫy bán/break lên).'; }
          break;
        case 2:
          if (isTightBox && last.c > boxHi && prevL >= prev2L) { status = 'MATCH'; liveNote = `HH/HL phá đóng trên hộp ${_fmtP(boxHi, sym)}`; }
          else if (isTightBox && last.c > (boxHi + boxLo) / 2) { status = 'WATCH'; liveNote = `Hộp [${_fmtP(boxLo, sym)}–${_fmtP(boxHi, sym)}]`; }
          break;
        case 3:
          if (prevL > prev2L && Math.abs(last.l - prev2H) <= atr * 0.8 && (candle.isBullEngulf || candle.isHammer)) {
            status = 'MATCH'; liveNote = `Retest ${_fmtP(prev2H, sym)} + ${candle.primary?.label || 'nến tăng'}`;
          } else if (Math.abs(px - prev2H) <= atr * 0.8) {
            status = 'WATCH'; liveNote = 'Giá sát vùng hỗ trợ flip cũ.';
          }
          break;
        case 4:
          if (loSlope > 0 && bearRsiDiv && last.c < prevL) { status = 'MATCH'; liveNote = 'Gãy neckline + phân kỳ giảm RSI!'; }
          else if (loSlope > 0 && bearRsiDiv) { status = 'WATCH'; liveNote = `RSI Div giảm (RSI ${lastRsi ? lastRsi.toFixed(1) : '—'})`; }
          break;
        case 5:
          if (sweptHigh && bearRsiDiv) { status = 'MATCH'; liveNote = 'Fakeout phá đỉnh + RSI phân kỳ giảm!'; }
          else if (sweptHigh || bearRsiDiv) { status = 'WATCH'; liveNote = sweptHigh ? 'Vừa quét đỉnh đóng ngược vào.' : 'Có phân kỳ giảm RSI.'; }
          break;
        case 6:
          if (hasEqh && last.c < prevL) { status = 'MATCH'; liveNote = 'Double Top đã gãy neckline!'; }
          else if (hasEqh) { status = 'WATCH'; liveNote = `EQH quanh ${_fmtP(prevH, sym)} (chờ gãy neckline)`; }
          break;
        case 7:
          if (sweptLow) { status = 'MATCH'; liveNote = `Quét râu dưới ${_fmtP(prevL, sym)} đóng ngược lên!`; }
          else if (Math.abs(px - prevL) <= atr * 0.6) { status = 'WATCH'; liveNote = `Sát hỗ trợ ${_fmtP(prevL, sym)}`; }
          break;
        case 8:
          if (first15m) {
            if (last.c > first15m.h && last.c > last.o && (last.c - first15m.h) <= atr * 2.5) { status = 'MATCH'; liveNote = `Phá LÊN High M15 đầu (${_fmtP(first15m.h, sym)})`; }
            else if (last.c < first15m.l && last.c < last.o && (first15m.l - last.c) <= atr * 2.5) { status = 'MATCH'; liveNote = `Phá XUỐNG Low M15 đầu (${_fmtP(first15m.l, sym)})`; }
            else { status = 'WATCH'; liveNote = `Biên 15M đầu [${_fmtP(first15m.l, sym)}–${_fmtP(first15m.h, sym)}]`; }
          }
          break;
        case 9:
          if (posPct <= 0.4 && (sweptLow || (pdl !== null && last.l < pdl && last.c > pdl))) {
            status = 'MATCH'; liveNote = 'Vùng Demand + bẫy bán đóng phục hồi!';
          } else if (posPct <= 0.4) { status = 'WATCH'; liveNote = 'Giá đang ở vùng Discount/Demand.'; }
          break;
        case 10:
          if (lows.length >= 3) {
            const [L, H, R] = lows.slice(-3);
            if (H.price < L.price && H.price < R.price && last.c > prevH) { status = 'MATCH'; liveNote = 'Vai-Đầu-Vai ngược đã phá cổ!'; }
            else if (H.price < L.price && H.price < R.price) { status = 'WATCH'; liveNote = 'Đang hình thành vai phải I-H&S.'; }
          }
          break;
        case 11:
          if (hiSlope < 0 && last.c > prevH && candle.isBullEngulf) { status = 'MATCH'; liveNote = 'Phá TL giảm + nến tăng xác nhận!'; }
          else if (hiSlope < 0 && px > prevL && px <= prevH) { status = 'WATCH'; liveNote = 'Chờ đóng vượt TL giảm + retest.'; }
          break;
        case 12:
          if (posPct >= 0.6 && hasEqh && bearRsiDiv) { status = 'MATCH'; liveNote = 'Double Top kháng cự + RSI phân kỳ giảm!'; }
          else if (posPct >= 0.6 && (hasEqh || bearRsiDiv)) { status = 'WATCH'; liveNote = 'Vùng Premium có tín hiệu suy yếu.'; }
          break;
        case 13:
          if (hiSlope < 0 && loSlope > 0 && last.c > prevH) { status = 'MATCH'; liveNote = 'Tam giác cân phá LÊN sau nén!'; }
          else if (hiSlope < 0 && loSlope > 0) { status = 'WATCH'; liveNote = 'Giá đang nén trong tam giác cân.'; }
          break;
        case 14:
          if (hasEql && prevL >= prev2L - tol * 0.4 && last.c > prevH) { status = 'MATCH'; liveNote = 'Double Bottom + HL phá đỉnh!'; }
          else if (hasEql || bullRsiDiv) { status = 'WATCH'; liveNote = `EQL quanh ${_fmtP(prevL, sym)}${bullRsiDiv ? ' + RSI↑' : ''}`; }
          break;
        case 15:
          if (highs.length >= 3 && hiSlope < 0 && last.c > prevH && last.c > last.o) { status = 'MATCH'; liveNote = 'Nến xanh đóng phá TL giảm dài!'; }
          else if (highs.length >= 3 && hiSlope < 0) { status = 'WATCH'; liveNote = 'Đang theo dõi trendline giảm 3 chạm.'; }
          break;
        case 16:
          if (isTightBoxRetest && prevBar && prevBar.c > boxHiRetest && last.l <= boxHiRetest + atr * 0.35 && last.c > boxHiRetest && last.c > last.o) { status = 'MATCH'; liveNote = `Break & retest trên hộp ${_fmtP(boxHiRetest, sym)}`; }
          else if (isTightBox) { status = 'WATCH'; liveNote = `Tích lũy biên hẹp (${(boxRange / atr).toFixed(1)}×ATR)`; }
          break;
        case 17:
          if (posPct >= 0.55 && (candle.isBearEngulf || candle.isShootingStar)) {
            status = 'MATCH'; liveNote = `Kháng cự + ${candle.primary?.label || 'nến từ chối giảm'}!`;
          } else if (posPct >= 0.65) { status = 'WATCH'; liveNote = 'Sát kháng cự (chờ Bearish Engulfing).'; }
          break;
        case 18:
          if (last.c > prevH && last.l <= prevH + atr * 0.35 && last.c > last.o) {
            status = 'MATCH'; liveNote = `Break & giữ trên ${_fmtP(prevH, sym)}`;
          } else if (px > prevH && Math.abs(px - prevH) <= atr * 0.9) {
            status = 'WATCH'; liveNote = 'Chờ retest kháng cự thành hỗ trợ.';
          }
          break;
        case 19:
          if (hiSlope < 0 && last.c > prevH && (smc18 && smc18.dominant === 'long')) {
            status = 'MATCH'; liveNote = 'Đồng thuận phá TL giảm + SMC BUY!';
          } else if (hiSlope < 0 && last.c > prevH) { status = 'WATCH'; liveNote = 'Vừa phá TL giảm (cần đồng thuận HTF).'; }
          break;
      }
      const plan = (status === 'MATCH') ? _buildPaPlan(item, last, prevH, prevL, first15m, atr, px) : null;
      return { ...item, status, liveNote, plan };
    });

    const paMatches = paResults.filter(x => x.status === 'MATCH');
    const paWatches = paResults.filter(x => x.status === 'WATCH');

    // Auto signals for the 14-item Pre-Chart Checklist (SMC Master Guide p.45)
    const hasLiq = Boolean(pdh !== null || pdl !== null || asiaHi !== null || asiaLo !== null || hasEqh || hasEql);
    const hasPoi = Boolean(smc18 && smc18.matchedCount > 0);
    const hasCloseConfirm = Boolean((smc18 && smc18.isConfirmed) || paMatches.length > 0);
    const inMidRange = zoneLabel === 'MID-RANGE';
    const hasConflict = Boolean(smc18 && smc18.conflict);

    // 4-category Confluence (Anti double-counting, PDF p.38)
    const conf = {
      location: !inMidRange && (zoneLabel === 'PREMIUM' || zoneLabel === 'DISCOUNT'),
      event: hasLiq && (paMatches.some(x => x.cat === 'trap') || Boolean(smc18 && (smc18.independentFamilies || []).includes('Liquidity'))),
      trigger: hasCloseConfirm,
      feasibility: Boolean((smc18 && smc18.topPlan && smc18.topPlan.rr2 >= 2.0) || paMatches.length > 0)
    };
    const confCount = Object.values(conf).filter(Boolean).length;

    const paHistory = syncPaHistory(sym, m15, h1, px, smc18);
    const paHistByCode = _paStatsByCode(paHistory);

    return {
      ok: true, sym, tf: ctx.tf || '15m', source: ctx.dataSource || 'live',
      px, atr, lastRsi, lastTime: last.t,
      extHi, extLo, eq, posPct, zoneLabel, inMidRange,
      pdh, pdl, asiaHi, asiaLo, hasEqh, hasEql, bearRsiDiv, bullRsiDiv,
      first15m, candle, smc18, kz,
      paResults, paMatches, paWatches, paHistory, paHistByCode,
      hasLiq, hasPoi, hasCloseConfirm, hasConflict,
      conf, confCount
    };
  }

  // Checklist item definitions (exact 14 items from SMC Master Guide p.45)
  const CHECKLIST_DEF = {
    context: [
      { id: 'c1', label: '1. Ghi nhận Mã, Nguồn dữ liệu & Múi giờ (UTC+7)', autoFn: c => `${c.sym} · ${c.source} · UTC+7`, defaultAuto: c => c.ok },
      { id: 'c2', label: '2. Đã chọn Khung bối cảnh (HTF)', autoFn: c => 'H1/H4 → thực thi M15', defaultAuto: c => c.ok },
      { id: 'c3', label: '3. Đã đánh dấu External High / Low & Equilibrium 50%', autoFn: c => c.ok ? `H:${_fmtP(c.extHi, c.sym)} · EQ:${_fmtP(c.eq, c.sym)} · L:${_fmtP(c.extLo, c.sym)}` : '—', defaultAuto: c => c.ok },
      { id: 'c4', label: '4. Vị trí hiện tại rõ ràng (Premium / Discount, tránh Mid-range)', autoFn: c => c.ok ? `${c.zoneLabel} (${(c.posPct * 100).toFixed(0)}%)` : '—', defaultAuto: c => c.ok && !c.inMidRange },
      { id: 'c5', label: '5. Đánh dấu thanh khoản nội bộ & ngoại biên (BSL/SSL · EQH/L · PDH/L · Á)', autoFn: c => c.ok ? [c.pdh ? 'PDH/L' : '', c.asiaHi ? 'Á' : '', c.hasEqh ? 'EQH' : '', c.hasEql ? 'EQL' : ''].filter(Boolean).join(' · ') || 'Đang quét' : '—', defaultAuto: c => c.hasLiq },
      { id: 'c6', label: '6. Đã xác định Vùng quan tâm (POI: OB / Demand / Supply / FVG / Breaker)', autoFn: c => c.smc18 ? `${c.smc18.matchedCount}/19 mẫu SMC hoạt động` : 'Cần kiểm tra tay', defaultAuto: c => c.hasPoi },
      { id: 'c7', label: '7. Đã viết kịch bản & mức hủy (Invalidation) trước khi vào lệnh', autoFn: () => 'Tự xác nhận trước entry', defaultAuto: () => false }
    ],
    exec: [
      { id: 'e1', label: '8. Trigger quan sát được & ĐÓNG NẾN xác nhận (không tính quét râu)', autoFn: c => c.hasCloseConfirm ? `Có (${c.paMatches.length} PA · ${c.smc18?.confirmedCount || 0} SMC)` : 'Chưa đóng nến XN', defaultAuto: c => c.hasCloseConfirm },
      { id: 'e2', label: '9. Ghi rõ loại lệnh vào & giả định khớp (Market / Limit / Retest)', autoFn: c => c.smc18?.topPlan?.entryType || 'Ghi rõ trong tab Vốn/NK', defaultAuto: c => Boolean(c.smc18?.topPlan?.entryType) },
      { id: 'e3', label: '10. Đã xác định SL theo cấu trúc (không ép R:R) & TP mục tiêu', autoFn: c => c.smc18?.topPlan ? `E:${_fmtP(c.smc18.topPlan.entry, c.sym)} · SL:${_fmtP(c.smc18.topPlan.sl, c.sym)}` : 'Nhập ở tab Vốn & NK', defaultAuto: c => Boolean(c.smc18?.topPlan) },
      { id: 'e4', label: '11. Đã tính khoảng cách điểm, giá trị/điểm & phí/spread (R thực tế)', autoFn: () => 'Kiểm tra ở tab Vốn & NK', defaultAuto: () => false },
      { id: 'e5', label: '12. Đã định nghĩa trước luật "Không vào lệnh" (No-setup rule)', autoFn: c => c.hasConflict ? '⚠ SMC CONFLICT → ĐỨNG NGOÀI' : (c.inMidRange ? '⚠ MID-RANGE → Hạn chế' : 'Không xung đột'), defaultAuto: c => !c.hasConflict },
      { id: 'e6', label: '13. Kiểm tra hạn chế tin tức / phiên (Killzone) & thiếu dữ liệu', autoFn: c => c.kz && c.kz.name ? `Phiên: ${c.kz.name}` : 'Chủ động kiểm tra lịch tin', defaultAuto: c => false },
      { id: 'e7', label: '14. Đã lưu ảnh chart / kế hoạch trước khi nến tương lai chạy', autoFn: () => 'Bắt buộc cho nhật ký backtest', defaultAuto: () => false }
    ]
  };

  function getChecklistState(sym) {
    const all = _loadJson(CHECKLIST_KEY, {});
    if (!all[sym]) all[sym] = { manual: {}, note: '', outcomeOverride: 'auto' };
    return all[sym];
  }
  function saveChecklistState(sym, obj) {
    const all = _loadJson(CHECKLIST_KEY, {});
    all[sym] = obj;
    _saveJson(CHECKLIST_KEY, all);
  }

  function getCalcState() {
    return _loadJson(CALC_KEY, {
      riskUsd: 50,
      valPerPt: 1,
      entry: '',
      sl: '',
      tp: '',
      costR: 0.08,
      winRate: 45,
      avgWinR: 2.0,
      avgLossR: 1.0
    });
  }
  function saveCalcState(obj) { _saveJson(CALC_KEY, obj); }

  function loadJournal() { return _loadJson(JOURNAL_KEY, []); }
  function saveJournal(arr) { _saveJson(JOURNAL_KEY, arr); }

  function loadNotes() { return _loadJson(NOTES_KEY, { question: '', nextTest: '' }); }
  function saveNotes(obj) { _saveJson(NOTES_KEY, obj); }

  function calcJournalStats(list) {
    const closed = list.filter(x => x.status === 'WIN' || x.status === 'LOSS');
    const wins = closed.filter(x => x.status === 'WIN');
    const losses = closed.filter(x => x.status === 'LOSS');
    const open = list.filter(x => x.status === 'OPEN').length;
    const noFill = list.filter(x => x.status === 'NO-FILL').length;
    const skipped = list.filter(x => x.status === 'SKIPPED').length;
    const netR = closed.reduce((s, x) => s + (Number(x.netR) || 0), 0);
    const avgWin = wins.length ? wins.reduce((s, x) => s + (Number(x.netR) || 0), 0) / wins.length : 0;
    const avgLoss = losses.length ? Math.abs(losses.reduce((s, x) => s + (Number(x.netR) || 0), 0) / losses.length) : 0;
    const wr = closed.length ? (wins.length / closed.length) * 100 : 0;
    const adhered = list.filter(x => x.adherence === 'YES').length;
    const adherencePct = list.length ? (adhered / list.length) * 100 : 0;
    let peak = 0, eq = 0, maxDd = 0;
    for (const t of closed) {
      eq += (Number(t.netR) || 0);
      if (eq > peak) peak = eq;
      if (peak - eq > maxDd) maxDd = peak - eq;
    }
    return { total: list.length, closed: closed.length, wins: wins.length, losses: losses.length, open, noFill, skipped, wr, avgWin, avgLoss, netR, maxDd, adherencePct };
  }

  // ===== Render functions =====
  function renderChecklistTab(c) {
    const st = getChecklistState(c.sym);
    const evalItem = (item) => {
      const hasManual = Object.prototype.hasOwnProperty.call(st.manual, item.id);
      const checked = hasManual ? Boolean(st.manual[item.id]) : (c.ok ? Boolean(item.defaultAuto(c)) : false);
      return { ...item, checked, isAuto: !hasManual, autoTxt: item.autoFn(c) };
    };
    const ctxItems = CHECKLIST_DEF.context.map(evalItem);
    const exItems = CHECKLIST_DEF.exec.map(evalItem);
    const ctxOk = ctxItems.filter(x => x.checked).length;
    const exOk = exItems.filter(x => x.checked).length;
    const totalOk = ctxOk + exOk;

    let outcome = 'INSUFFICIENT INFO';
    let outCls = 'spb-out-ins';
    if (!c.ok) {
      outcome = 'INSUFFICIENT INFO'; outCls = 'spb-out-ins';
    } else if (c.hasConflict || (c.inMidRange && c.confCount < 3)) {
      outcome = 'NO SETUP'; outCls = 'spb-out-no';
    } else if (totalOk >= 10 && c.confCount >= 3) {
      outcome = 'QUALIFY'; outCls = 'spb-out-ok';
    } else if (ctxOk >= 5 && exOk >= 3) {
      outcome = 'WAIT CONFIRM'; outCls = 'spb-out-ins';
    } else {
      outcome = 'NO SETUP'; outCls = 'spb-out-no';
    }

    const rowHtml = (it) => `
      <label class="spb-chk-row ${it.checked ? 'is-ok' : ''}">
        <input type="checkbox" data-spbchk="${it.id}" ${it.checked ? 'checked' : ''} />
        <div class="spb-chk-txt">
          <div class="spb-chk-lbl">${_esc(it.label)}</div>
          <div class="spb-chk-sub">${it.isAuto ? '<span class="spb-auto-tag">AUTO</span> ' : '<span class="spb-man-tag">TAY</span> '}${_esc(it.autoTxt)}</div>
        </div>
      </label>`;

    const cf = c.conf || {};
    const confBar = `
      <div class="spb-conf-strip" title="Chống đếm trùng Confluence (SMC Master Guide tr.38): mỗi nhóm chỉ tính tối đa 1 lần">
        <span class="spb-cf ${cf.location ? 'on' : ''}">1. Location</span>
        <span class="spb-cf ${cf.event ? 'on' : ''}">2. Event</span>
        <span class="spb-cf ${cf.trigger ? 'on' : ''}">3. Trigger</span>
        <span class="spb-cf ${cf.feasibility ? 'on' : ''}">4. Feasibility</span>
      </div>`;

    return `
      <div class="spb-verdict ${outCls}">
        <div>
          <b>Kết luận Pre-Chart: ${outcome}</b>
          <div class="spb-v-sub">Đạt <b>${totalOk}/14</b> bước (Bối cảnh ${ctxOk}/7 · Thực thi ${exOk}/7) · Confluence <b>${c.confCount || 0}/4</b> nhóm độc lập</div>
        </div>
        <button type="button" class="spb-mini-btn" id="spbBtnResetChk" title="Đưa về trạng thái tự động">Auto</button>
      </div>
      ${confBar}
      <div class="spb-grp-hd">A. BỐI CẢNH (CONTEXT) <span>${ctxOk}/7</span></div>
      <div class="spb-chk-list">${ctxItems.map(rowHtml).join('')}</div>
      <div class="spb-grp-hd">B. THỰC THI &amp; KIỂM CHỨNG (EXECUTION) <span>${exOk}/7</span></div>
      <div class="spb-chk-list">${exItems.map(rowHtml).join('')}</div>
      <textarea class="spb-textarea" id="spbChkNote" rows="2" placeholder="Ghi kịch bản & mức hủy (invalidation) trước khi vào lệnh…">${_esc(st.note || '')}</textarea>
      <div class="spb-btn-row">
        <button type="button" class="btn-sec spb-act-btn" id="spbBtnSendCalc">📐 Đẩy Entry/SL sang máy tính Vốn</button>
        <button type="button" class="btn-sec spb-act-btn" id="spbBtnLogQuick">📝 Ghi vào Nhật ký R</button>
      </div>
    `;
  }


  function buildLiveWrRankedHtml(kind, liveRows, sym) {
    const isPa = kind === 'pa';
    const curFlt = isPa ? (ui.paLiveWrFlt || 'all') : (ui.smcLiveWrFlt || 'all');
    const attrName = isPa ? 'data-spbpalivewr' : 'data-spbsmclivewr';
    const title = isPa
      ? '🔥 Lệnh live 19 PA (xếp theo Winrate ↓)'
      : '🔥 Lệnh live 19 SMC (xếp theo Winrate ↓)';

    const filtered = (liveRows || []).filter(r => {
      if (curFlt === 'buy') return r.side === 'buy';
      if (curFlt === 'sell') return r.side === 'sell';
      if (curFlt === 'wr50') return r.wr !== null && r.wr >= 50;
      if (curFlt === 'haswr') return r.closed > 0;
      return true;
    }).slice().sort((a, b) => {
      const aHas = a.closed > 0 ? 1 : 0;
      const bHas = b.closed > 0 ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      if (aHas && bHas && b.wr !== a.wr) return b.wr - a.wr;
      if (b.netR !== a.netR) return b.netR - a.netR;
      if (b.closed !== a.closed) return b.closed - a.closed;
      return String(a.code).localeCompare(String(b.code));
    });

    const filters = [
      ['all', `Tất cả (${(liveRows || []).length})`],
      ['buy', 'BUY'],
      ['sell', 'SELL'],
      ['wr50', 'WR ≥ 50%'],
      ['haswr', 'Đã có W/L']
    ];

    const bodyHtml = filtered.length ? filtered.map((r, idx) => {
      const sideBadge = r.side === 'buy'
        ? '<span class="spb-side buy">BUY</span>'
        : (r.side === 'sell' ? '<span class="spb-side sell">SELL</span>' : '<span class="spb-side both">2C</span>');
      const wrCls = r.wr === null ? '' : (r.wr >= 50 ? 'wl-wr-hi' : (r.wr >= 40 ? 'wl-wr-mid' : 'wl-wr-lo'));
      const rCls = r.netR > 0 ? 'wl-wr-hi' : (r.netR < 0 ? 'wl-wr-lo' : '');
      const matchTimeStr = r.matchTime ? _fmtTimeVn(r.matchTime) + ' (UTC+7)' : 'Nến M15 đóng mới nhất';
      const p = r.plan;
      const rr1Txt = p && Number.isFinite(p.rr1) ? ` (${Number(p.rr1).toFixed(1)}R)` : '';
      const rr2Txt = p && Number.isFinite(p.rr2) ? ` (${Number(p.rr2).toFixed(1)}R)` : '';
      const slCmp = r.side === 'buy' ? '≤' : (r.side === 'sell' ? '≥' : 'chạm');
      const tp1Cmp = r.side === 'buy' ? '≥' : (r.side === 'sell' ? '≤' : 'chạm');
      const planHtml = p && Number.isFinite(p.entry) && Number.isFinite(p.sl)
        ? `<div class="spb-plan-line mono" style="margin-top:4px;font-size:9.3px;line-height:1.5;white-space:normal;word-break:break-word">
            <span>Entry: <b>${_fmtP(p.entry, sym)}</b></span> ·
            <span>SL: <b class="down">${_fmtP(p.sl, sym)}</b></span> ·
            <span>TP1: <b class="up">${_fmtP(p.tp1, sym)}</b>${rr1Txt}</span>${Number.isFinite(p.tp2) ? ` · <span>TP2: <b class="up">${_fmtP(p.tp2, sym)}</b>${rr2Txt}</span>` : ''}
          </div>`
        : `<div class="spb-pa-meta" style="margin-top:3px">Chưa có mức giá Entry/SL/TP cụ thể.</div>`;
      const ruleCloseHtml = p && Number.isFinite(p.sl)
        ? `<div style="margin-top:3px;font-size:8.6px;line-height:1.4;color:var(--text-2, #475569)">
            <b>Đóng / Huỷ:</b> Đóng lỗ khi giá ${slCmp} <b class="down">${_fmtP(p.sl, sym)}</b> · Đạt TP1 (${tp1Cmp} <b class="up">${_fmtP(p.tp1, sym)}</b>) chốt 50% &amp; dời SL về BE (${_fmtP(p.entry, sym)}) · Đóng hết khi chạm TP2 · Giữ theo dõi tới khi chạm SL/BE/TP2 (đếm mọi lần xuất hiện, cooldown 8 nến M15 / 2h).
          </div>`
        : '';
      return `<div class="spb-pa-row is-match" style="margin:5px 6px;padding:7px 8px">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:6px;flex-wrap:wrap">
          <div style="flex:1 1 180px;min-width:0;font-size:9.8px;line-height:1.35;white-space:normal;word-break:break-word">
            <span class="mono" style="font-size:8.6px;opacity:.7">#${idx + 1}</span>
            ${sideBadge} <b>${_esc(r.code)}</b> ${_esc(r.name)}
          </div>
          <div class="mono" style="font-size:9px;white-space:nowrap">
            W/L: <b>${r.wins}/${r.losses}</b> · WR: <b class="${wrCls}">${r.wr === null ? '—' : r.wr.toFixed(1) + '%'}</b> · <b class="${rCls}">${r.closed ? (r.netR >= 0 ? '+' : '') + r.netR.toFixed(1) + 'R' : '—'}</b>
          </div>
        </div>
        <div style="margin-top:2px;font-size:8.6px;color:var(--text-3, #64748b)">🕒 Thời gian khớp lệnh: <b>${matchTimeStr}</b></div>
        ${planHtml}
        ${ruleCloseHtml}
      </div>`;
    }).join('') : `<div class="spb-empty" style="padding:10px 8px">Chưa có lệnh live nào khớp bộ lọc hiện tại.</div>`;

    return `<div class="wl-sum-wrap" style="margin-top:8px">
      <div class="wl-sum-hd">
        <span>${title}</span>
        <span class="wl-sum-sub mono">${filtered.length} lệnh · ↓ WR</span>
      </div>
      <div class="spb-flt-row" style="padding:5px 6px 2px;margin-bottom:0">
        ${filters.map(([k, l]) => `<button type="button" class="spb-flt ${curFlt === k ? 'active' : ''}" ${attrName}="${k}">${l}</button>`).join('')}
      </div>
      <div style="padding:2px 0 5px">${bodyHtml}</div>
    </div>`;
  }

  const _SESS_META = [
    ['asia', 'Á (07–14h)'],
    ['eu', 'Âu (14–20h)'],
    ['us', 'Mỹ (20–01h)'],
    ['dead', 'Đêm (01–07h)']
  ];
  function _getSessionKeyVn(ts) {
    if (!Number.isFinite(ts) || ts <= 0) return 'unknown';
    const h = new Date(ts + VN_SHIFT_MS).getUTCHours();
    if (h >= 7 && h < 14) return 'asia';
    if (h >= 14 && h < 20) return 'eu';
    if (h >= 20 || h === 0) return 'us';
    return 'dead';
  }
  function _monthKeyVn(ts) {
    if (!Number.isFinite(ts) || ts <= 0) return '';
    return new Date(ts + VN_SHIFT_MS).toISOString().slice(0, 7);
  }
  function _filterByDateOrMonth(items, getTs) {
    const df = ui.dateFilter || '';
    const mf = ui.monthFilter || '';
    if (!df && !mf) return items || [];
    return (items || []).filter(h => {
      const ts = getTs(h);
      if (!Number.isFinite(ts) || ts <= 0) return false;
      if (df) return _dayKeyVn(ts) === df;
      return _monthKeyVn(ts) === mf;
    });
  }
  function _dateFilterLabel() {
    if (ui.dateFilter) {
      const p = ui.dateFilter.split('-');
      return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : ui.dateFilter;
    }
    if (ui.monthFilter) {
      const p = ui.monthFilter.split('-');
      return p.length === 2 ? `Tháng ${p[1]}/${p[0]}` : ui.monthFilter;
    }
    return '';
  }
  function _buildScanBannerHtml(doneAt, barsTested, firstT, lastT, tradeCount, labelPrefix = '') {
    if (!doneAt && !barsTested) return '';
    const spanDays = (firstT && lastT && lastT > firstT) ? Math.max(0.1, (lastT - firstT) / 86400000) : 0;
    const short = spanDays > 0 && spanDays < 45;
    const col = short ? '#b45309' : '#059669';
    const bg = short ? 'rgba(217,119,6,0.10)' : 'rgba(5,150,105,0.08)';
    const ico = short ? '⚠' : '✓';
    const rng = (firstT && lastT) ? `${_fmtTimeVn(firstT)} → ${_fmtTimeVn(lastT)} (~${spanDays.toFixed(1)} ngày)` : '—';
    const lbl = labelPrefix ? `<b>${_esc(labelPrefix)}</b> · ` : '';
    return `<div class="spb-scan-done" style="font-size:10px;color:${col};padding:4px 7px;margin-bottom:5px;background:${bg};border-radius:6px;line-height:1.4;">${ico} ${lbl}Hoàn tất lúc <b>${_fmtTimeVn(doneAt)}</b> (UTC+7) · <b>${barsTested || 0}</b> nến M15 · ${rng} · <b>${tradeCount}</b> lệnh sạch${short ? ' (chưa đủ 60 ngày)' : ''}</div>`;
  }
  function _buildDateCalendarBarHtml() {
    const df = ui.dateFilter || '';
    const mf = ui.monthFilter || '';
    const hasFlt = Boolean(df || mf);
    return `<div class="spb-cal-bar" style="display:flex;flex-direction:column;gap:4px;margin:4px 0 6px;padding:5px 6px;background:var(--bg-2,#f8fafc);border:1px solid var(--border,#e2e8f0);border-radius:7px;font-size:10px;">
      <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
        <span style="color:var(--text-3,#64748b);font-weight:700;">📅 Lọc ngày:</span>
        <input type="date" data-spbdate="1" value="${_esc(df)}" style="font-size:10px;padding:2px 5px;border:1px solid var(--border,#cbd5e1);border-radius:5px;background:var(--bg,#fff);color:var(--text,#0f172a);" />
        <span style="color:var(--text-3,#64748b);font-weight:700;">Tháng:</span>
        <input type="month" data-spbmonth="1" value="${_esc(mf)}" style="font-size:10px;padding:2px 5px;border:1px solid var(--border,#cbd5e1);border-radius:5px;background:var(--bg,#fff);color:var(--text,#0f172a);" />
        ${hasFlt ? `<button type="button" class="spb-mini-btn" data-spbclrdate="1" style="padding:2px 6px;font-size:9.5px;">Xóa lọc</button>` : ''}
      </div>
    </div>`;
  }
  function _buildFeeAndSessionControlsHtml() {
    const fee = Number(ui.feeR) || 0;
    const sf = ui.sessFilter || 'all';
    const feeOpts = [0, 0.05, 0.08, 0.10];
    const sessOpts = [['all', 'Cả ngày'], ..._SESS_META];
    return `<div class="spb-fee-sess-bar" style="display:flex;flex-direction:column;gap:4px;margin:4px 0 6px;padding:5px 6px;background:var(--bg-2,#f8fafc);border:1px solid var(--border,#e2e8f0);border-radius:7px;">
      <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;font-size:10px;">
        <span style="color:var(--text-3,#64748b);font-weight:700;">Phí/spread:</span>
        ${feeOpts.map(v => `<button type="button" class="spb-flt ${Math.abs(fee - v) < 1e-6 ? 'active' : ''}" data-spbfee="${v}" style="padding:2px 6px;font-size:9.5px;">${v === 0 ? '0R' : '-' + v.toFixed(2) + 'R'}</button>`).join('')}
      </div>
      <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;font-size:10px;">
        <span style="color:var(--text-3,#64748b);font-weight:700;">Phiên (UTC+7):</span>
        ${sessOpts.map(([k, lbl]) => `<button type="button" class="spb-flt ${sf === k ? 'active' : ''}" data-spbsess="${k}" style="padding:2px 6px;font-size:9.5px;">${lbl}</button>`).join('')}
      </div>
    </div>`;
  }
  function _buildSessionBreakdownHtml(items, getTs, evalTrade, feeR) {
    const stats = {};
    for (const [k, lbl] of _SESS_META) {
      stats[k] = { key: k, label: lbl, w: 0, l: 0, o: 0, gross: 0, net: 0, netWin: 0, netLoss: 0 };
    }
    for (const h of (items || [])) {
      const sk = _getSessionKeyVn(getTs(h));
      const st = stats[sk];
      if (!st) continue;
      const ev = evalTrade(h);
      if (ev.kind === 'win' || ev.kind === 'loss') {
        const net = ev.r - feeR;
        st.gross += ev.r;
        st.net += net;
        if (ev.kind === 'win') st.w += 1; else st.l += 1;
        if (net > 0) st.netWin += net;
        else if (net < 0) st.netLoss += Math.abs(net);
      } else {
        st.o += 1;
      }
    }
    const trs = _SESS_META.map(([k]) => {
      const st = stats[k];
      const closed = st.w + st.l;
      const wr = closed > 0 ? (st.w / closed) * 100 : null;
      const pf = st.netLoss > 0 ? (st.netWin / st.netLoss) : (st.netWin > 0 ? 99 : null);
      const isActive = ui.sessFilter === k;
      const wrCls = wr === null ? '' : (wr >= 50 ? 'wl-wr-hi' : (wr >= 40 ? 'wl-wr-mid' : 'wl-wr-lo'));
      const gCls = st.gross > 0 ? 'wl-wr-hi' : (st.gross < 0 ? 'wl-wr-lo' : '');
      const nCls = st.net > 0 ? 'wl-wr-hi' : (st.net < 0 ? 'wl-wr-lo' : '');
      const pfCls = pf === null ? '' : (pf >= 1.25 ? 'wl-wr-hi' : (pf >= 1.0 ? 'wl-wr-mid' : 'wl-wr-lo'));
      return `<tr class="${isActive ? 'is-active-sess' : (closed === 0 ? 'wl-row-zero' : '')}" style="${isActive ? 'background:rgba(180,83,9,0.08);font-weight:700;' : ''}">
        <td>${st.label}</td>
        <td class="mono">${st.w}/${st.l}${st.o ? `/${st.o}` : ''}</td>
        <td class="mono ${wrCls}">${wr === null ? '—' : wr.toFixed(0) + '%'}</td>
        <td class="mono ${gCls}">${closed ? (st.gross >= 0 ? '+' : '') + st.gross.toFixed(1) + 'R' : '—'}</td>
        <td class="mono ${nCls}">${closed ? (st.net >= 0 ? '+' : '') + st.net.toFixed(1) + 'R' : '—'}</td>
        <td class="mono ${pfCls}">${pf === null ? '—' : (pf >= 99 ? '∞' : pf.toFixed(2))}</td>
      </tr>`;
    }).join('');
    return `<div class="wl-sum-wrap" style="margin-top:6px;">
      <div class="wl-sum-hd">
        <span>🕒 Thống kê theo phiên (UTC+7)</span>
        <span class="wl-sum-sub mono">Phí: ${feeR === 0 ? '0R' : '-' + feeR.toFixed(2) + 'R/lệnh'}</span>
      </div>
      <div class="wl-sum-scroll">
        <table class="wl-sum-tbl">
          <thead><tr><th>Phiên</th><th>W/L/O</th><th>WR</th><th>Gross</th><th>Net R</th><th>PF</th></tr></thead>
          <tbody>${trs}</tbody>
        </table>
      </div>
    </div>`;
  }

  function buildPaWinLossTableHtml(hist) {
    const feeR = Number(ui.feeR) || 0;
    const sf = ui.sessFilter || 'all';
    const evalPa = (h) => {
      if (h.outcome === 'WIN_TP2' || h.outcome === 'WIN_TP1') return { kind: 'win', r: Number.isFinite(h.pnlR) ? h.pnlR : 0 };
      if (h.outcome === 'LOSS_SL') return { kind: 'loss', r: Number.isFinite(h.pnlR) ? h.pnlR : -1 };
      return { kind: 'open', r: 0 };
    };
    const filtered = sf === 'all' ? (hist || []) : (hist || []).filter(h => _getSessionKeyVn(h.t || h.entryT) === sf);
    const map = {};
    for (const it of PA_CATALOG) {
      map[it.code] = { code: it.code, name: it.name, wins: 0, losses: 0, open: 0, total: 0, grossR: 0, netR: 0, netWin: 0, netLoss: 0 };
    }
    for (const h of filtered) {
      if (!map[h.code]) map[h.code] = { code: h.code, name: h.name || h.code, wins: 0, losses: 0, open: 0, total: 0, grossR: 0, netR: 0, netWin: 0, netLoss: 0 };
      const r = map[h.code];
      r.total += 1;
      const ev = evalPa(h);
      if (ev.kind === 'win' || ev.kind === 'loss') {
        const net = ev.r - feeR;
        r.grossR += ev.r;
        r.netR += net;
        if (ev.kind === 'win') r.wins += 1; else r.losses += 1;
        if (net > 0) r.netWin += net;
        else if (net < 0) r.netLoss += Math.abs(net);
      } else {
        r.open += 1;
      }
    }
    const rows = Object.values(map);
    let tW = 0, tL = 0, tO = 0, tTot = 0, tGross = 0, tNet = 0, tNW = 0, tNL = 0;
    const trs = rows.map(r => {
      const closed = r.wins + r.losses;
      const wr = closed > 0 ? (r.wins / closed) * 100 : null;
      const pf = r.netLoss > 0 ? (r.netWin / r.netLoss) : (r.netWin > 0 ? 99 : null);
      tW += r.wins; tL += r.losses; tO += r.open; tTot += r.total; tGross += r.grossR; tNet += r.netR; tNW += r.netWin; tNL += r.netLoss;
      const wrCls = wr === null ? '' : (wr >= 50 ? 'wl-wr-hi' : (wr >= 40 ? 'wl-wr-mid' : 'wl-wr-lo'));
      const gCls = r.grossR > 0 ? 'wl-wr-hi' : (r.grossR < 0 ? 'wl-wr-lo' : '');
      const nCls = r.netR > 0 ? 'wl-wr-hi' : (r.netR < 0 ? 'wl-wr-lo' : '');
      const pfCls = pf === null ? '' : (pf >= 1.25 ? 'wl-wr-hi' : (pf >= 1.0 ? 'wl-wr-mid' : 'wl-wr-lo'));
      return `<tr class="${r.total === 0 ? 'wl-row-zero' : ''}">
        <td title="${_esc(r.code + ' ' + r.name)}"><b>${_esc(r.code)}</b> ${_esc(r.name)}</td>
        <td class="mono">${r.wins}/${r.losses}${r.open ? `/${r.open}` : ''}</td>
        <td class="mono ${wrCls}">${wr === null ? '—' : wr.toFixed(0) + '%'}</td>
        <td class="mono ${gCls}">${closed ? (r.grossR >= 0 ? '+' : '') + r.grossR.toFixed(1) + 'R' : '—'}</td>
        <td class="mono ${nCls}">${closed ? (r.netR >= 0 ? '+' : '') + r.netR.toFixed(1) + 'R' : '—'}</td>
        <td class="mono ${pfCls}">${pf === null ? '—' : (pf >= 99 ? '∞' : pf.toFixed(2))}</td>
      </tr>`;
    }).join('');
    const tClosed = tW + tL;
    const tWr = tClosed > 0 ? (tW / tClosed) * 100 : null;
    const tPf = tNL > 0 ? (tNW / tNL) : (tNW > 0 ? 99 : null);
    const tWrCls = tWr === null ? '' : (tWr >= 50 ? 'wl-wr-hi' : (tWr >= 40 ? 'wl-wr-mid' : 'wl-wr-lo'));
    const tGCls = tGross > 0 ? 'wl-wr-hi' : (tGross < 0 ? 'wl-wr-lo' : '');
    const tNCls = tNet > 0 ? 'wl-wr-hi' : (tNet < 0 ? 'wl-wr-lo' : '');
    const tPfCls = tPf === null ? '' : (tPf >= 1.25 ? 'wl-wr-hi' : (tPf >= 1.0 ? 'wl-wr-mid' : 'wl-wr-lo'));
    const sessLbl = sf === 'all' ? 'Cả ngày' : (_SESS_META.find(x => x[0] === sf)?.[1] || sf);
    return `${_buildFeeAndSessionControlsHtml()}
    <div class="wl-sum-wrap">
      <div class="wl-sum-hd">
        <span>📊 Tổng kết 19 PA · ${_esc(sessLbl)}${_dateFilterLabel() ? ' · ' + _esc(_dateFilterLabel()) : ''}</span>
        <span class="wl-sum-sub mono">${tTot} lượt · ${tW}W/${tL}L · Phí ${feeR === 0 ? '0R' : '-' + feeR.toFixed(2) + 'R'}</span>
      </div>
      <div class="wl-sum-scroll">
        <table class="wl-sum-tbl">
          <thead><tr><th>Dạng PA</th><th>W/L/O</th><th>WR</th><th>Gross</th><th>Net R</th><th>PF</th></tr></thead>
          <tbody>
            ${trs}
            <tr class="wl-row-tot">
              <td>Tổng (19 PA)</td>
              <td class="mono">${tW}/${tL}${tO ? `/${tO}` : ''}</td>
              <td class="mono ${tWrCls}">${tWr === null ? '—' : tWr.toFixed(1) + '%'}</td>
              <td class="mono ${tGCls}">${tClosed ? (tGross >= 0 ? '+' : '') + tGross.toFixed(1) + 'R' : '—'}</td>
              <td class="mono ${tNCls}">${tClosed ? (tNet >= 0 ? '+' : '') + tNet.toFixed(1) + 'R' : '—'}</td>
              <td class="mono ${tPfCls}">${tPf === null ? '—' : (tPf >= 99 ? '∞' : tPf.toFixed(2))}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="wl-note-bar">v274: hiển thị song song <b>Gross R</b> &amp; <b>Net R sau phí (${feeR.toFixed(2)}R/lệnh)</b> và <b>PF</b> thực tế. Đề xuất giữ mẫu có <b>PF ≥ 1.25</b>.</div>
    </div>
    ${_buildSessionBreakdownHtml(hist, h => h.t || h.entryT, evalPa, feeR)}`;
  }

  function renderPaTab(c) {
    const flt = ui.paFilter;
    const hist = c.paHistory || getPaSymbolHistory(c.sym);
    const histMap = c.paHistByCode || _paStatsByCode(hist);
    const liveCnt = c.paMatches ? c.paMatches.length : 0;

    const cd = c.candle;
    const cdHtml = cd && cd.tags && cd.tags.length
      ? cd.tags.map(t => `<span class="spb-cd-pill ${t.side}">🕯 ${t.label}</span>`).join(' ')
      : `<span class="spb-cd-pill flat">🕯 Chưa có mẫu đảo chiều đặc biệt (râu ${cd ? cd.wickRatio : 0}%)</span>`;

    const filters = [
      ['all', `Tất cả (19)`],
      ['match', `Khớp live (${liveCnt})`],
      ['hist', `Lịch sử XN (${hist.length})`],
      ['buy', 'BUY'],
      ['sell', 'SELL'],
      ['trap', 'Trap/Bẫy'],
      ['break', 'Breakout'],
      ['rev', 'Đảo chiều']
    ];

    let bodyListHtml = '';
    const _paCalFiltered = _filterByDateOrMonth(hist, h => h.t || h.entryT);
    const _paShowLim = (ui.dateFilter || ui.monthFilter) ? _paCalFiltered.length : Math.max(100, ui.histLimit || 100);
    if (flt === 'hist') {
      const _paShown = _paCalFiltered.slice(0, _paShowLim);
      const hRows = _paShown.map(h => {
        const isLive = h.origin === 'LIVE';
        const sideBadge = h.side === 'buy' ? '<span class="spb-side buy">BUY</span>' : (h.side === 'sell' ? '<span class="spb-side sell">SELL</span>' : '<span class="spb-side both">2 CHIỀU</span>');
        let oTag = isLive ? '<span class="spb-origin-live">LIVE</span>' : '<span class="spb-origin-past">OPEN</span>';
        if (h.outcome === 'WIN_TP2') oTag = `<span class="spb-pill buy">TP2 +${Number(h.pnlR).toFixed(2)}R</span>`;
        else if (h.outcome === 'WIN_TP1') oTag = `<span class="spb-pill buy">TP1 ${Number(h.pnlR) >= 0 ? '+' : ''}${Number(h.pnlR).toFixed(2)}R</span>`;
        else if (h.outcome === 'LOSS_SL') oTag = `<span class="spb-pill sell">SL ${Number(h.pnlR).toFixed(2)}R</span>`;
        else if (h.tp1Hit) oTag = '<span class="spb-pill buy">OPEN · TP1✓</span>';
        const planLine = Number.isFinite(h.sl)
          ? `<div class="spb-plan-line mono">E:<b>${_fmtP(h.entry, c.sym)}</b> · SL:<b class="down">${_fmtP(h.sl, c.sym)}</b> · TP1:<b class="up">${_fmtP(h.tp1, c.sym)}</b> (${h.rr1 || 1.0}R) · TP2:<b class="up">${_fmtP(h.tp2, c.sym)}</b> (${h.rr2 || 1.5}R)</div>`
          : '';
        return `<div class="spb-pa-row ${isLive ? 'is-match' : (h.outcome === 'WIN_TP2' || h.outcome === 'WIN_TP1' ? 'is-match' : 'is-watch')}">
          <div class="spb-pa-top">
            <span class="spb-pa-name">${sideBadge} <b>${_esc(h.code)}</b> ${_esc(h.name)}</span>
            ${oTag}
          </div>
          <div class="spb-pa-meta" style="margin-top:2px">
            <span><b>${_fmtTimeVn(h.t)}</b> (UTC+7)</span> · ${_esc(h.zone || '—')}${h.rsi !== null && h.rsi !== undefined ? ` · RSI <b>${h.rsi}</b>` : ''}${h.exitT ? ` · Thoát: ${_fmtTimeVn(h.exitT)}` : ''}
          </div>
          ${planLine}
          <div class="spb-pa-meta">
            <span class="spb-bridge-tag">↔ SMC: ${_esc(h.smc)}</span>
            ${h.candle ? `<span>• 🕯 ${_esc(h.candle)}</span>` : ''}
            ${h.note ? `<span class="spb-live-note">• ${_esc(h.note)}</span>` : ''}
          </div>
        </div>`;
      }).join('');
      const _paMoreBtn = _paCalFiltered.length > _paShown.length
        ? `<div style="text-align:center;margin:6px 0;"><button type="button" class="spb-mini-btn" data-spbmore="1" style="padding:5px 12px;font-size:10px;">Xem thêm (+200) · còn ${_paCalFiltered.length - _paShown.length} lệnh cũ hơn</button></div>`
        : '';
      const _paLbl = _dateFilterLabel();
      bodyListHtml = `
        ${(() => { const _pm = _paMemCache[c.sym]; return _pm ? _buildScanBannerHtml(_pm.doneAt, _pm.barsTested, _pm.firstT, _pm.lastT, hist.length, 'PA-19') : ''; })()}
        ${_buildDateCalendarBarHtml()}
        <div class="spb-hist-hd">
          <span>Hiển thị <b>${_paShown.length}</b>/${_paCalFiltered.length} lệnh${_paLbl ? ` (${_esc(_paLbl)})` : ` (tổng ${hist.length})`}</span>
          <button type="button" class="spb-mini-btn" id="spbBtnClearPaHist">Xóa lịch sử</button>
        </div>
        <div class="spb-pa-list">${hRows || '<div class="spb-empty">Không có lệnh Price Action nào trong khoảng thời gian đã chọn.</div>'}${_paMoreBtn}</div>
      `;
    } else {
      const list = (c.paResults || PA_CATALOG.map(x => ({ ...x, status: 'IDLE', liveNote: '' }))).filter(item => {
        if (flt === 'all') return true;
        if (flt === 'match') return item.status === 'MATCH';
        if (flt === 'buy') return item.side === 'buy' || item.side === 'both';
        if (flt === 'sell') return item.side === 'sell' || item.side === 'both';
        return item.cat === flt;
      });
      const rows = list.map(it => {
        const sCls = it.status === 'MATCH' ? (it.side === 'sell' ? 'sell' : 'buy') : (it.status === 'WATCH' ? 'wait' : 'idle');
        const sTxt = it.status === 'MATCH' ? 'KHỚP M15' : (it.status === 'WATCH' ? 'THEO DÕI' : 'CHỜ');
        const sideBadge = it.side === 'buy' ? '<span class="spb-side buy">BUY</span>' : (it.side === 'sell' ? '<span class="spb-side sell">SELL</span>' : '<span class="spb-side both">2 CHIỀU</span>');
        const hs = histMap[it.code];
        const histTag = hs ? `<span class="spb-hist-tag">✓ ${hs.count} lần · ${_fmtTimeVn(hs.lastT)}</span>` : '';
        return `<div class="spb-pa-row ${it.status === 'MATCH' ? 'is-match' : (it.status === 'WATCH' ? 'is-watch' : '')}">
          <div class="spb-pa-top">
            <span class="spb-pa-name">${sideBadge} <b>${it.code}</b> ${_esc(it.name)} <em class="spb-pg">${it.page}</em>${histTag}</span>
            <span class="spb-pill ${sCls}">${sTxt}</span>
          </div>
          <div class="spb-pa-rule">${_esc(it.rule)}</div>
          ${it.plan ? `<div class="spb-plan-line mono">E:<b>${_fmtP(it.plan.entry, c.sym)}</b> · SL:<b class="down">${_fmtP(it.plan.sl, c.sym)}</b> · TP1:<b class="up">${_fmtP(it.plan.tp1, c.sym)}</b> (${it.plan.rr1}R) · TP2:<b class="up">${_fmtP(it.plan.tp2, c.sym)}</b> (${it.plan.rr2}R)</div>` : ''}
          <div class="spb-pa-meta">
            <span class="spb-bridge-tag">↔ SMC: ${_esc(it.smc)}</span>
            ${it.liveNote ? `<span class="spb-live-note">• ${_esc(it.liveNote)}</span>` : ''}
          </div>
        </div>`;
      }).join('');
      bodyListHtml = `<div class="spb-pa-list">${rows || '<div class="spb-empty">Không có setup Price Action nào khớp bộ lọc này.</div>'}</div>`;
    }

    return `
      <div class="spb-cd-strip">
        <div class="spb-cd-lbl">Nến M15 đóng gần nhất (p.67–71):</div>
        <div class="spb-cd-tags">${cdHtml}</div>
        ${c.ok ? `<div class="spb-cd-info">RSI(14): <b>${c.lastRsi ? c.lastRsi.toFixed(1) : '—'}</b> ${c.bearRsiDiv ? '<span class="down">· Phân kỳ GIẢM</span>' : ''}${c.bullRsiDiv ? '<span class="up">· Phân kỳ TĂNG</span>' : ''} ${c.first15m ? `· ORB15M [${_fmtP(c.first15m.l, c.sym)}–${_fmtP(c.first15m.h, c.sym)}]` : ''}</div>` : ''}
      </div>
      <div class="spb-flt-row">
        ${filters.map(([k, l]) => `<button type="button" class="spb-flt ${flt === k ? 'active' : ''}" data-spbflt="${k}">${l}</button>`).join('')}
      </div>
      ${bodyListHtml}
      ${buildPaWinLossTableHtml(_paCalFiltered)}
      ${(() => {
        const sMap = {};
        for (const h of (hist || [])) {
          if (!sMap[h.code]) sMap[h.code] = { wins: 0, losses: 0, netR: 0 };
          const r = sMap[h.code];
          if (h.outcome === 'WIN_TP2' || h.outcome === 'WIN_TP1') {
            r.wins += 1;
            r.netR += Number.isFinite(h.pnlR) ? h.pnlR : 0;
          } else if (h.outcome === 'LOSS_SL') {
            r.losses += 1;
            r.netR += Number.isFinite(h.pnlR) ? h.pnlR : -1;
          }
        }
        const livePa = (c.paResults || []).filter(it => it.status === 'MATCH').map(it => {
          const st = sMap[it.code] || { wins: 0, losses: 0, netR: 0 };
          const closed = st.wins + st.losses;
          const lastH = (hist || []).find(h => h.code === it.code);
          return {
            code: it.code,
            name: it.name,
            side: it.side === 'buy' ? 'buy' : (it.side === 'sell' ? 'sell' : 'both'),
            wins: st.wins,
            losses: st.losses,
            closed,
            wr: closed > 0 ? (st.wins / closed) * 100 : null,
            netR: st.netR,
            plan: it.plan || null,
            matchTime: (lastH && (lastH.t || lastH.entryT)) || (c.lastBarT || null)
          };
        });
        return buildLiveWrRankedHtml('pa', livePa, c.sym);
      })()}
    `;
  }


  function buildSmc18WinLossTableHtml(models, confHist, bt) {
    const feeR = Number(ui.feeR) || 0;
    const sf = ui.sessFilter || 'all';
    const evalSmc = (h) => {
      const isWin = (h.status === 'WIN_TP2' || h.status === 'WIN_TP1' || h.status === 'WIN' || (Number.isFinite(h.pnlR) && h.pnlR > 0));
      const isLoss = (h.status === 'LOSS_SL' || h.status === 'LOSS' || (Number.isFinite(h.pnlR) && h.pnlR < 0));
      if (isWin) return { kind: 'win', r: Number.isFinite(h.pnlR) ? h.pnlR : 0 };
      if (isLoss) return { kind: 'loss', r: Number.isFinite(h.pnlR) ? h.pnlR : -1 };
      return { kind: 'open', r: 0 };
    };
    const sourceArr = (bt && bt.ok && Array.isArray(bt.trades)) ? bt.trades : (Array.isArray(confHist) ? confHist : []);
    const filtered = sf === 'all' ? sourceArr : sourceArr.filter(h => _getSessionKeyVn(h.entryT || h.t) === sf);
    const map = {};
    for (const m of (models || [])) {
      map[m.num] = { num: m.num, name: m.name, wins: 0, losses: 0, open: 0, total: 0, grossR: 0, netR: 0, netWin: 0, netLoss: 0 };
    }
    for (const h of filtered) {
      const n = h.modelNum;
      if (!map[n]) map[n] = { num: n, name: h.modelName || ('#' + n), wins: 0, losses: 0, open: 0, total: 0, grossR: 0, netR: 0, netWin: 0, netLoss: 0 };
      const r = map[n];
      r.total += 1;
      const ev = evalSmc(h);
      if (ev.kind === 'win' || ev.kind === 'loss') {
        const net = ev.r - feeR;
        r.grossR += ev.r;
        r.netR += net;
        if (ev.kind === 'win') r.wins += 1; else r.losses += 1;
        if (net > 0) r.netWin += net;
        else if (net < 0) r.netLoss += Math.abs(net);
      } else {
        r.open += 1;
      }
    }
    const rows = Object.values(map).sort((a, b) => a.num - b.num);
    let tW = 0, tL = 0, tO = 0, tTot = 0, tGross = 0, tNet = 0, tNW = 0, tNL = 0;
    const trs = rows.map(r => {
      const closed = r.wins + r.losses;
      const wr = closed > 0 ? (r.wins / closed) * 100 : null;
      const pf = r.netLoss > 0 ? (r.netWin / r.netLoss) : (r.netWin > 0 ? 99 : null);
      tW += r.wins; tL += r.losses; tO += r.open; tTot += r.total; tGross += r.grossR; tNet += r.netR; tNW += r.netWin; tNL += r.netLoss;
      const wrCls = wr === null ? '' : (wr >= 50 ? 'wl-wr-hi' : (wr >= 40 ? 'wl-wr-mid' : 'wl-wr-lo'));
      const gCls = r.grossR > 0 ? 'wl-wr-hi' : (r.grossR < 0 ? 'wl-wr-lo' : '');
      const nCls = r.netR > 0 ? 'wl-wr-hi' : (r.netR < 0 ? 'wl-wr-lo' : '');
      const pfCls = pf === null ? '' : (pf >= 1.25 ? 'wl-wr-hi' : (pf >= 1.0 ? 'wl-wr-mid' : 'wl-wr-lo'));
      return `<tr class="${r.total === 0 ? 'wl-row-zero' : ''}">
        <td title="SMC-${String(r.num).padStart(2, '0')} ${r.name}"><b>SMC-${String(r.num).padStart(2, '0')}</b> ${_esc(r.name)}</td>
        <td class="mono">${r.wins}/${r.losses}${r.open ? `/${r.open}` : ''}</td>
        <td class="mono ${wrCls}">${wr === null ? '—' : wr.toFixed(0) + '%'}</td>
        <td class="mono ${gCls}">${closed ? (r.grossR >= 0 ? '+' : '') + r.grossR.toFixed(1) + 'R' : '—'}</td>
        <td class="mono ${nCls}">${closed ? (r.netR >= 0 ? '+' : '') + r.netR.toFixed(1) + 'R' : '—'}</td>
        <td class="mono ${pfCls}">${pf === null ? '—' : (pf >= 99 ? '∞' : pf.toFixed(2))}</td>
      </tr>`;
    }).join('');
    const tClosed = tW + tL;
    const tWr = tClosed > 0 ? (tW / tClosed) * 100 : null;
    const tPf = tNL > 0 ? (tNW / tNL) : (tNW > 0 ? 99 : null);
    const tWrCls = tWr === null ? '' : (tWr >= 50 ? 'wl-wr-hi' : (tWr >= 40 ? 'wl-wr-mid' : 'wl-wr-lo'));
    const tGCls = tGross > 0 ? 'wl-wr-hi' : (tGross < 0 ? 'wl-wr-lo' : '');
    const tNCls = tNet > 0 ? 'wl-wr-hi' : (tNet < 0 ? 'wl-wr-lo' : '');
    const tPfCls = tPf === null ? '' : (tPf >= 1.25 ? 'wl-wr-hi' : (tPf >= 1.0 ? 'wl-wr-mid' : 'wl-wr-lo'));
    const sessLbl = sf === 'all' ? 'Cả ngày' : (_SESS_META.find(x => x[0] === sf)?.[1] || sf);
    return `${_buildFeeAndSessionControlsHtml()}
    <div class="wl-sum-wrap">
      <div class="wl-sum-hd">
        <span>📊 Tổng kết 18 dạng SMC · ${_esc(sessLbl)}${_dateFilterLabel() ? ' · ' + _esc(_dateFilterLabel()) : ''}</span>
        <span class="wl-sum-sub mono">${tTot} lượt · ${tW}W/${tL}L · Phí ${feeR === 0 ? '0R' : '-' + feeR.toFixed(2) + 'R'}</span>
      </div>
      <div class="wl-sum-scroll">
        <table class="wl-sum-tbl">
          <thead><tr><th>Dạng SMC</th><th>W/L/O</th><th>WR</th><th>Gross</th><th>Net R</th><th>PF</th></tr></thead>
          <tbody>
            ${trs}
            <tr class="wl-row-tot">
              <td>Tổng (19 SMC)</td>
              <td class="mono">${tW}/${tL}${tO ? `/${tO}` : ''}</td>
              <td class="mono ${tWrCls}">${tWr === null ? '—' : tWr.toFixed(1) + '%'}</td>
              <td class="mono ${tGCls}">${tClosed ? (tGross >= 0 ? '+' : '') + tGross.toFixed(1) + 'R' : '—'}</td>
              <td class="mono ${tNCls}">${tClosed ? (tNet >= 0 ? '+' : '') + tNet.toFixed(1) + 'R' : '—'}</td>
              <td class="mono ${tPfCls}">${tPf === null ? '—' : (tPf >= 99 ? '∞' : tPf.toFixed(2))}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="wl-note-bar">v274: hiển thị song song <b>Gross R</b> &amp; <b>Net R sau phí (${feeR.toFixed(2)}R/lệnh)</b> và <b>PF</b> thực tế. Đề xuất giữ mẫu có <b>PF ≥ 1.25</b>.</div>
    </div>
    ${_buildSessionBreakdownHtml(sourceArr, h => h.entryT || h.t, evalSmc, feeR)}`;
  }

  function renderSmc18Tab(c) {
    const flt = ui.smcFilter || 'hist';
    const data = (typeof window.__t49Smc18GetData === 'function')
      ? window.__t49Smc18GetData(c.sym)
      : { res: c.smc18 || null, bt: null, confHist: [] };
    const res = data.res;
    const confHist = Array.isArray(data.confHist) ? data.confHist : [];
    const bt = data.bt;

    if (!res || !res.ok) {
      return `<div class="spb-empty">Đang chờ đủ dữ liệu nến đóng M15/H1 để đánh giá 18 dạng SMC…</div>`;
    }

    const models = Array.isArray(res.models) ? res.models : [];
    const histByNum = {};
    for (const h of confHist) {
      if (!histByNum[h.modelNum]) histByNum[h.modelNum] = { count: 0, lastT: 0 };
      histByNum[h.modelNum].count += 1;
      if ((h.entryT || 0) > histByNum[h.modelNum].lastT) histByNum[h.modelNum].lastT = h.entryT || 0;
    }

    const stripClass = res.conflict ? 'sell' : (res.isConfirmed ? (res.dominant === 'long' ? 'buy' : 'sell') : 'flat');
    const stripStatus = res.conflict
      ? 'Mâu thuẫn LONG/SHORT — đứng ngoài'
      : (res.isConfirmed ? `CONFIRMED ${res.dominant === 'long' ? 'BUY' : 'SELL'}` : 'Đang chờ nến xác nhận');
    const famTxt = (res.independentFamilies || []).join(', ') || '—';

    const filters = [
      ['all', 'Tất cả (18)'],
      ['match', `Khớp live (${res.confirmedCount || 0})`],
      ['hist', `Lịch sử XN (${confHist.length})`],
      ['buy', 'BUY'],
      ['sell', 'SELL'],
      ['A', 'A'],
      ['B', 'B'],
      ['C', 'C'],
      ['D', 'D']
    ];

    let bodyListHtml = '';
    const _smcCalFiltered = _filterByDateOrMonth(confHist, h => h.entryT || h.t);
    const _smcShowLim = (ui.dateFilter || ui.monthFilter) ? _smcCalFiltered.length : Math.max(100, ui.histLimit || 100);
    if (flt === 'hist') {
      const _smcShown = _smcCalFiltered.slice(0, _smcShowLim);
      const hRows = _smcShown.map(h => {
        const isLive = h.origin === 'LIVE';
        const isBuy = h.side === 'long' || h.side === 'buy';
        const sideBadge = isBuy ? '<span class="spb-side buy">BUY</span>' : '<span class="spb-side sell">SELL</span>';
        let oTag = isLive ? '<span class="spb-origin-live">LIVE</span>' : '<span class="spb-origin-past">OPEN</span>';
        if (h.status === 'WIN_TP2' || (Number.isFinite(h.pnlR) && h.pnlR >= 1.5)) oTag = `<span class="spb-pill buy">TP2 +${Number(h.pnlR).toFixed(2)}R</span>`;
        else if (h.status === 'WIN_TP1' || (Number.isFinite(h.pnlR) && h.pnlR > 0)) oTag = `<span class="spb-pill buy">TP1 +${Number(h.pnlR).toFixed(2)}R</span>`;
        else if (h.status === 'LOSS_SL' || (Number.isFinite(h.pnlR) && h.pnlR < 0)) oTag = `<span class="spb-pill sell">SL ${Number(h.pnlR).toFixed(2)}R</span>`;
        const rr1 = Number.isFinite(h.rr1) ? h.rr1.toFixed(1) : '1.5';
        const rr2 = Number.isFinite(h.rr2) ? h.rr2.toFixed(1) : '2.5';
        const planLine = Number.isFinite(h.entry) && Number.isFinite(h.sl)
          ? `<div class="spb-plan-line mono">E:<b>${_fmtP(h.entry, c.sym)}</b> · SL:<b class="down">${_fmtP(h.sl, c.sym)}</b> · TP1:<b class="up">${_fmtP(h.tp1, c.sym)}</b> (${rr1}R) · TP2:<b class="up">${_fmtP(h.tp2, c.sym)}</b> (${rr2}R)</div>`
          : '';
        return `<div class="spb-pa-row ${isLive || (Number.isFinite(h.pnlR) && h.pnlR > 0) ? 'is-match' : 'is-watch'}">
          <div class="spb-pa-top">
            <span class="spb-pa-name">${sideBadge} <b>SMC-${String(h.modelNum).padStart(2, '0')}</b> ${_esc(h.modelName || '')}</span>
            ${oTag}
          </div>
          <div class="spb-pa-meta" style="margin-top:2px">
            <span><b>${_fmtTimeVn(h.entryT)}</b> (UTC+7)</span>${h.grp ? ` · Nhóm <b>${_esc(h.grp)}</b>` : ''}${h.exitT ? ` · Thoát: ${_fmtTimeVn(h.exitT)}` : ''}
          </div>
          ${planLine}
          <div class="spb-pa-meta">
            ${h.revName ? `<span>🕯 ${_esc(h.revName)}</span>` : ''}
          </div>
        </div>`;
      }).join('');
      const _smcMoreBtn = _smcCalFiltered.length > _smcShown.length
        ? `<div style="text-align:center;margin:6px 0;"><button type="button" class="spb-mini-btn" data-spbmore="1" style="padding:5px 12px;font-size:10px;">Xem thêm (+200) · còn ${_smcCalFiltered.length - _smcShown.length} lệnh cũ hơn</button></div>`
        : '';
      const _smcLbl = _dateFilterLabel();
      bodyListHtml = `
        ${(() => {
          const _sm = data && data.scanMeta;
          const _pm = _paMemCache[c.sym];
          const _firstT = (_pm && _pm.firstT) || (confHist.length ? confHist[confHist.length - 1].entryT : 0);
          const _lastT = (_pm && _pm.lastT) || (confHist.length ? confHist[0].entryT : 0);
          const _s19 = window._smc19Cfg ? window._smc19Cfg.get() : { slMode: 'atr', slMult: 1.5, rr: 2.0, waitBars: 2 };
          const _s19Bar = `<div class="spb-pa-bar" style="margin:6px 0;padding:6px 8px;border:1px solid var(--border,#cbd5e1);border-radius:8px;background:var(--bg-2,#f8fafc);display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:10px">
            <span style="font-weight:800;color:#f59e0b">⚡ SMC-19 ATR SL/TP</span>
            <label style="display:inline-flex;align-items:center;gap:3px">SL:
              <select id="s19SlMode" style="font-size:10px;padding:2px 4px;border-radius:6px">
                <option value="atr" ${_s19.slMode === 'atr' ? 'selected' : ''}>ATR thuần</option>
                <option value="wick" ${_s19.slMode === 'wick' ? 'selected' : ''}>Râu Sweep+ATR</option>
              </select>
            </label>
            <label style="display:inline-flex;align-items:center;gap:3px">Hệ số:
              <select id="s19SlMult" style="font-size:10px;padding:2px 4px;border-radius:6px">
                <option value="1" ${_s19.slMult === 1 ? 'selected' : ''}>1.0×ATR</option>
                <option value="1.2" ${_s19.slMult === 1.2 ? 'selected' : ''}>1.2×ATR</option>
                <option value="1.5" ${_s19.slMult === 1.5 ? 'selected' : ''}>1.5×ATR</option>
                <option value="2" ${_s19.slMult === 2 ? 'selected' : ''}>2.0×ATR</option>
              </select>
            </label>
            <label style="display:inline-flex;align-items:center;gap:3px">TP:
              <select id="s19Rr" style="font-size:10px;padding:2px 4px;border-radius:6px">
                <option value="1.5" ${_s19.rr === 1.5 ? 'selected' : ''}>1:1.5</option>
                <option value="2" ${_s19.rr === 2 ? 'selected' : ''}>1:2.0</option>
                <option value="2.5" ${_s19.rr === 2.5 ? 'selected' : ''}>1:2.5</option>
                <option value="3" ${_s19.rr === 3 ? 'selected' : ''}>1:3.0</option>
              </select>
            </label>
          </div>`;
          return _s19Bar + _buildScanBannerHtml(_sm ? _sm.doneAt : (_pm ? _pm.doneAt : 0), _sm ? _sm.barsTested : (_pm ? _pm.barsTested : 0), _firstT, _lastT, confHist.length, 'SMC-19');
        })()}
        ${_buildDateCalendarBarHtml()}
        <div class="spb-hist-hd">
          <span>Hiển thị <b>${_smcShown.length}</b>/${_smcCalFiltered.length} lệnh${_smcLbl ? ` (${_esc(_smcLbl)})` : ` (tổng ${confHist.length})`}</span>
          <button type="button" class="spb-mini-btn" id="spbBtnClearSmcHist">Xóa lịch sử</button>
        </div>
        <div class="spb-pa-list">${hRows || '<div class="spb-empty">Không có mô hình SMC nào trong khoảng thời gian đã chọn.</div>'}${_smcMoreBtn}</div>
      `;
    } else {
      const list = models.filter(m => {
        if (flt === 'all') return true;
        if (flt === 'match') return !!m.confirmed;
        if (flt === 'buy') return m.side === 'long' || m.side === 'buy';
        if (flt === 'sell') return m.side === 'short' || m.side === 'sell';
        return m.grp === flt;
      });
      const rows = list.map(m => {
        const isBuy = m.side === 'long' || m.side === 'buy';
        const isSell = m.side === 'short' || m.side === 'sell';
        const sCls = m.confirmed ? (isSell ? 'sell' : 'buy') : (m.active ? 'wait' : 'idle');
        const sTxt = m.confirmed ? 'KHỚP M15' : (m.state === 'WAIT_CONFIRM' || m.state === 'CANDIDATE' ? 'THEO DÕI' : 'CHỜ');
        const sideBadge = isBuy ? '<span class="spb-side buy">BUY</span>' : (isSell ? '<span class="spb-side sell">SELL</span>' : '<span class="spb-side both">2 CHIỀU</span>');
        const hs = histByNum[m.num];
        const histTag = hs ? `<span class="spb-hist-tag">✓ ${hs.count} lần · ${_fmtTimeVn(hs.lastT)}</span>` : '';
        const planLine = m.plan
          ? `<div class="spb-plan-line mono">E:<b>${_fmtP(m.plan.entry, c.sym)}</b> · SL:<b class="down">${_fmtP(m.plan.sl, c.sym)}</b> · TP1:<b class="up">${_fmtP(m.plan.tp1, c.sym)}</b> (${Number(m.plan.rr1 || 1.5).toFixed(1)}R) · TP2:<b class="up">${_fmtP(m.plan.tp2, c.sym)}</b> (${Number(m.plan.rr2 || 2.5).toFixed(1)}R)</div>`
          : '';
        const zStr = Number.isFinite(m.zoneLow) ? `Vùng [${_fmtP(m.zoneLow, c.sym)}–${_fmtP(m.zoneHigh, c.sym)}]` : '';
        return `<div class="spb-pa-row ${m.confirmed ? 'is-match' : (m.active ? 'is-watch' : '')}">
          <div class="spb-pa-top">
            <span class="spb-pa-name">${sideBadge} <b>SMC-${String(m.num).padStart(2, '0')}</b> ${_esc(m.name)} <em class="spb-pg">Nhóm ${m.grp}</em>${histTag}</span>
            <span class="spb-pill ${sCls}">${sTxt}</span>
          </div>
          <div class="spb-pa-rule">${_esc(m.note || '')}</div>
          ${planLine}
          <div class="spb-pa-meta">
            <span class="spb-bridge-tag">Family: ${_esc(m.family || '—')}</span>
            ${zStr ? `<span>• ${zStr}</span>` : ''}
            ${m.rev ? `<span>• 🕯 ${_esc(m.rev.name)} (${_esc(m.rev.tf)})</span>` : ''}
          </div>
        </div>`;
      }).join('');
      bodyListHtml = `<div class="spb-pa-list">${rows || '<div class="spb-empty">Không có mô hình SMC nào khớp bộ lọc này.</div>'}</div>`;
    }

    return `
      <div class="spb-cd-strip">
        <div class="spb-cd-lbl">Trạng thái 18 dạng SMC (V15 · Đếm mẫu giống PA):</div>
        <div class="spb-cd-tags"><span class="spb-cd-pill ${stripClass}">${stripStatus}</span></div>
        <div class="spb-cd-info">Khớp <b>${res.matchedCount || 0}/18</b> (${(res.independentFamilies || []).length} family: ${_esc(famTxt)})${res.bestRev ? ` · Trigger: <b>${_esc(res.bestRev.name)} (${_fmtTimeVn(res.bestRev.t)})</b>` : ''}</div>
      </div>
      <div class="spb-flt-row">
        ${filters.map(([k, l]) => `<button type="button" class="spb-flt ${flt === k ? 'active' : ''}" data-spbsmcflt="${k}">${l}</button>`).join('')}
      </div>
      ${bodyListHtml}
      ${buildSmc18WinLossTableHtml(models, _smcCalFiltered, (ui.dateFilter || ui.monthFilter) ? { ok: true, trades: _smcCalFiltered } : bt)}
      ${(() => {
        const sMap = {};
        const sourceArr = (bt && bt.ok && Array.isArray(bt.trades)) ? bt.trades : (Array.isArray(confHist) ? confHist : []);
        for (const h of sourceArr) {
          const n = h.modelNum;
          if (!sMap[n]) sMap[n] = { wins: 0, losses: 0, netR: 0 };
          const r = sMap[n];
          const isWin = (h.status === 'WIN_TP2' || h.status === 'WIN_TP1' || h.status === 'WIN' || (Number.isFinite(h.pnlR) && h.pnlR > 0));
          const isLoss = (h.status === 'LOSS_SL' || h.status === 'LOSS' || (Number.isFinite(h.pnlR) && h.pnlR < 0));
          if (isWin) {
            r.wins += 1;
            r.netR += Number.isFinite(h.pnlR) ? h.pnlR : 0;
          } else if (isLoss) {
            r.losses += 1;
            r.netR += Number.isFinite(h.pnlR) ? h.pnlR : -1;
          }
        }
        const liveSmc = (models || []).filter(m => !!m.confirmed).map(m => {
          const st = sMap[m.num] || { wins: 0, losses: 0, netR: 0 };
          const closed = st.wins + st.losses;
          const isBuy = m.side === 'long' || m.side === 'buy';
          const isSell = m.side === 'short' || m.side === 'sell';
          const lastS = (confHist || []).find(h => h.modelNum === m.num);
          return {
            code: 'SMC-' + String(m.num).padStart(2, '0'),
            name: m.name,
            side: isBuy ? 'buy' : (isSell ? 'sell' : 'both'),
            wins: st.wins,
            losses: st.losses,
            closed,
            wr: closed > 0 ? (st.wins / closed) * 100 : null,
            netR: st.netR,
            plan: m.plan || null,
            matchTime: (m.rev && m.rev.t) || (lastS && lastS.entryT) || (c.lastBarT || null)
          };
        });
        return buildLiveWrRankedHtml('smc', liveSmc, c.sym);
      })()}
    `;
  }

  function renderJournalTab(c) {
    const calc = getCalcState();
    const list = loadJournal();
    const stats = calcJournalStats(list);
    const notes = loadNotes();

    const entryNum = Number(calc.entry);
    const slNum = Number(calc.sl);
    const tpNum = Number(calc.tp);
    const riskUsd = Math.max(0, Number(calc.riskUsd) || 0);
    const valPerPt = Math.max(0.0001, Number(calc.valPerPt) || 1);
    const costR = Number(calc.costR) || 0;
    const dist = (Number.isFinite(entryNum) && Number.isFinite(slNum) && entryNum !== slNum) ? Math.abs(entryNum - slNum) : 0;
    const reward = (Number.isFinite(entryNum) && Number.isFinite(tpNum) && entryNum !== tpNum) ? Math.abs(tpNum - entryNum) : 0;
    const units = dist > 0 ? Math.floor((riskUsd / (dist * valPerPt)) * 100) / 100 : 0;
    const rrPlan = dist > 0 && reward > 0 ? reward / dist : 0;

    const wrDec = Math.max(0, Math.min(100, Number(calc.winRate) || 0)) / 100;
    const avgW = Number(calc.avgWinR) || 0;
    const avgL = Number(calc.avgLossR) || 0;
    const grossE = wrDec * avgW - (1 - wrDec) * avgL;
    const netE = grossE - costR;

    const jRows = list.slice().reverse().slice(0, 30).map(t => {
      const sCls = t.status === 'WIN' ? 'buy' : (t.status === 'LOSS' ? 'sell' : (t.status === 'OPEN' ? 'wait' : 'idle'));
      const rTxt = (t.status === 'WIN' || t.status === 'LOSS') ? `${t.netR >= 0 ? '+' : ''}${Number(t.netR).toFixed(2)}R` : t.status;
      return `<div class="spb-j-row">
        <div class="spb-pa-top">
          <span class="spb-pa-name"><b>${_esc(t.symLabel || t.sym)}</b> · ${_esc(t.model)}</span>
          <span class="spb-pill ${sCls}">${rTxt}</span>
        </div>
        <div class="spb-pa-meta">
          <span>${_fmtTimeVn(t.t)}</span> · E:${_esc(t.entry)} · SL:${_esc(t.sl)} · TP:${_esc(t.tp)} · Phí:${_esc(t.costR)}R · Tuân thủ: <b>${t.adherence === 'YES' ? 'Có' : 'Không'}</b>
        </div>
        ${t.note ? `<div class="spb-pa-rule">${_esc(t.note)}</div>` : ''}
        <div class="spb-j-acts">
          <button type="button" class="spb-mini-btn" data-spbj="win|${t.id}">WIN</button>
          <button type="button" class="spb-mini-btn" data-spbj="loss|${t.id}">LOSS</button>
          <button type="button" class="spb-mini-btn" data-spbj="nofill|${t.id}">NO-FILL</button>
          <button type="button" class="spb-mini-btn" data-spbj="skip|${t.id}">SKIP</button>
          <button type="button" class="spb-mini-btn" data-spbj="adh|${t.id}">${t.adherence === 'YES' ? '✓ Luật' : '✗ Luật'}</button>
          <button type="button" class="spb-mini-btn" data-spbj="del|${t.id}">✕</button>
        </div>
      </div>`;
    }).join('');

    return `
      <div class="spb-grp-hd">C. QUẢN LÝ VỐN &amp; KỲ VỌNG TOÁN HỌC (TR.43)</div>
      <div class="spb-calc-grid">
        <label>Ngân sách rủi ro ($)<input type="number" step="any" data-spbcalc="riskUsd" value="${_esc(calc.riskUsd)}" /></label>
        <label>Giá trị / điểm / unit ($)<input type="number" step="any" data-spbcalc="valPerPt" value="${_esc(calc.valPerPt)}" /></label>
        <label>Entry<input type="number" step="any" data-spbcalc="entry" value="${_esc(calc.entry)}" placeholder="${c.ok ? _fmtP(c.px, c.sym) : ''}" /></label>
        <label>SL (cấu trúc)<input type="number" step="any" data-spbcalc="sl" value="${_esc(calc.sl)}" /></label>
        <label>TP mục tiêu<input type="number" step="any" data-spbcalc="tp" value="${_esc(calc.tp)}" /></label>
        <label>Phí/Spread (R)<input type="number" step="0.01" data-spbcalc="costR" value="${_esc(calc.costR)}" /></label>
      </div>
      <div class="spb-kpi-grid">
        <div class="spb-kpi"><span>Khoảng SL</span><b>${dist ? dist.toFixed(2) : '—'}</b></div>
        <div class="spb-kpi"><span>Khối lượng</span><b>${units ? units : '—'} unit</b></div>
        <div class="spb-kpi"><span>R:R kế hoạch</span><b>${rrPlan ? '1:' + rrPlan.toFixed(2) : '—'}</b></div>
        <div class="spb-kpi"><span>R sau phí</span><b>${rrPlan ? '+' + (rrPlan - costR).toFixed(2) + 'R' : '—'}</b></div>
      </div>

      <div class="spb-calc-grid" style="grid-template-columns:repeat(3,1fr);margin-top:6px">
        <label>Win Rate (%)<input type="number" step="1" data-spbcalc="winRate" value="${_esc(calc.winRate)}" /></label>
        <label>Avg Win (R)<input type="number" step="0.1" data-spbcalc="avgWinR" value="${_esc(calc.avgWinR)}" /></label>
        <label>Avg Loss (R)<input type="number" step="0.1" data-spbcalc="avgLossR" value="${_esc(calc.avgLossR)}" /></label>
      </div>
      <div class="spb-exp-line">
        Gross E: <b class="${grossE >= 0 ? 'up' : 'down'}">${grossE >= 0 ? '+' : ''}${grossE.toFixed(2)}R</b> ·
        Net E (trừ ${costR.toFixed(2)}R phí): <b class="${netE >= 0 ? 'up' : 'down'}">${netE >= 0 ? '+' : ''}${netE.toFixed(2)}R</b>
      </div>

      <div class="spb-grp-hd" style="margin-top:8px">D. TRADE RESEARCH JOURNAL (TR.46) <span>${stats.total} mẫu</span></div>
      <div class="spb-kpi-grid">
        <div class="spb-kpi"><span>WR (Đã đóng)</span><b class="${stats.wr >= 50 ? 'up' : 'down'}">${stats.closed ? stats.wr.toFixed(1) + '%' : '—'}</b></div>
        <div class="spb-kpi"><span>Tổng Net R</span><b class="${stats.netR >= 0 ? 'up' : 'down'}">${stats.netR >= 0 ? '+' : ''}${stats.netR.toFixed(2)}R</b></div>
        <div class="spb-kpi"><span>Max DD</span><b>-${stats.maxDd.toFixed(2)}R</b></div>
        <div class="spb-kpi"><span>Tuân thủ luật</span><b>${stats.total ? stats.adherencePct.toFixed(0) + '%' : '—'}</b></div>
      </div>
      <div class="spb-pa-meta" style="margin:3px 0 6px">W:${stats.wins} · L:${stats.losses} · Open:${stats.open} · No-fill:${stats.noFill} · Skip:${stats.skipped}</div>
      <div class="spb-btn-row">
        <button type="button" class="btn-sec spb-act-btn" id="spbBtnAddTrade">+ Lưu setup hiện tại</button>
        <button type="button" class="btn-sec spb-act-btn" id="spbBtnExportCsv">⬇ Xuất CSV</button>
      </div>
      <div class="spb-j-list">${jRows || '<div class="spb-empty">Chưa có lệnh trong Nhật ký nghiên cứu. Ghi cả lệnh bỏ qua/không khớp để tránh thiên kiến sống sót!</div>'}</div>
      <div class="spb-calc-grid" style="grid-template-columns:1fr;margin-top:6px">
        <label>Câu hỏi nghiên cứu (Research Question)<input type="text" data-spbnote="question" value="${_esc(notes.question || '')}" placeholder="VD: PA-07 quét SSL phiên Âu có kỳ vọng dương sau phí?" /></label>
        <label>Bài kiểm chứng tiếp theo (Next Test)<input type="text" data-spbnote="nextTest" value="${_esc(notes.nextTest || '')}" placeholder="VD: Thu thập 30 mẫu không nhìn trước nến..." /></label>
      </div>
    `;
  }

  function exportCsv() {
    const list = loadJournal();
    if (!list.length) { _toast('Chưa có dữ liệu Nhật ký để xuất CSV.'); return; }
    const header = ['Time_UTC7', 'Symbol', 'Model', 'Entry', 'SL', 'TP', 'Cost_R', 'Status', 'Net_R', 'Adherence', 'Note'];
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [header.join(',')];
    for (const t of list) {
      rows.push([
        esc(_fmtTimeVn(t.t)), esc(t.symLabel || t.sym), esc(t.model),
        esc(t.entry), esc(t.sl), esc(t.tp), esc(t.costR),
        esc(t.status), esc(t.netR ?? ''), esc(t.adherence), esc(t.note || '')
      ].join(','));
    }
    const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SMC_PA_Journal_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 300);
    _toast('Đã xuất file CSV Nhật ký giao dịch.');
  }

  function bindEvents(host, c) {
    _$$('[data-spbtab]', host).forEach(btn => {
      btn.addEventListener('click', () => { ui.tab = btn.dataset.spbtab; renderPlaybook(true); });
    });
    _$$('[data-spbflt]', host).forEach(btn => {
      btn.addEventListener('click', () => { ui.paFilter = btn.dataset.spbflt; renderPlaybook(true); });
    });
    _$$('[data-spbpalivewr]', host).forEach(btn => {
      btn.addEventListener('click', () => { ui.paLiveWrFlt = btn.dataset.spbpalivewr; renderPlaybook(true); });
    });
    _$$('[data-spbsmclivewr]', host).forEach(btn => {
      btn.addEventListener('click', () => { ui.smcLiveWrFlt = btn.dataset.spbsmclivewr; renderPlaybook(true); });
    });
    _$$('[data-spbfee]', host).forEach(btn => {
      btn.addEventListener('click', () => { ui.feeR = Number(btn.dataset.spbfee) || 0; renderPlaybook(true); });
    });
    _$$('[data-spbsess]', host).forEach(btn => {
      btn.addEventListener('click', () => { ui.sessFilter = btn.dataset.spbsess || 'all'; renderPlaybook(true); });
    });
    _$$('[data-spbdate]', host).forEach(inp => {
      inp.addEventListener('change', () => {
        ui.dateFilter = inp.value || '';
        if (ui.dateFilter) ui.monthFilter = '';
        ui.histLimit = 100;
        renderPlaybook(true);
      });
    });
    _$$('[data-spbmonth]', host).forEach(inp => {
      inp.addEventListener('change', () => {
        ui.monthFilter = inp.value || '';
        if (ui.monthFilter) ui.dateFilter = '';
        ui.histLimit = 100;
        renderPlaybook(true);
      });
    });
    _$$('[data-spbclrdate]', host).forEach(btn => {
      btn.addEventListener('click', () => {
        ui.dateFilter = '';
        ui.monthFilter = '';
        ui.histLimit = 100;
        renderPlaybook(true);
      });
    });
    _$$('[data-spbmore]', host).forEach(btn => {
      btn.addEventListener('click', () => {
        ui.histLimit = (ui.histLimit || 100) + 200;
        renderPlaybook(true);
      });
    });
    _$$('[data-spbchk]', host).forEach(inp => {
      inp.addEventListener('change', () => {
        const st = getChecklistState(c.sym);
        st.manual[inp.dataset.spbchk] = inp.checked;
        saveChecklistState(c.sym, st);
        renderPlaybook(true);
      });
    });
    const noteEl = _$('#spbChkNote', host);
    if (noteEl) {
      noteEl.addEventListener('input', () => {
        const st = getChecklistState(c.sym);
        st.note = noteEl.value;
        saveChecklistState(c.sym, st);
      });
    }
    const btnReset = _$('#spbBtnResetChk', host);
    if (btnReset) {
      btnReset.addEventListener('click', () => {
        const st = getChecklistState(c.sym);
        st.manual = {};
        saveChecklistState(c.sym, st);
        _toast('Đã đồng bộ lại checklist tự động.');
        renderPlaybook(true);
      });
    }
    const btnSendCalc = _$('#spbBtnSendCalc', host);
    if (btnSendCalc) {
      btnSendCalc.addEventListener('click', () => {
        const calc = getCalcState();
        const tp = c.smc18 && c.smc18.topPlan;
        if (tp) {
          calc.entry = +tp.entry.toFixed(2);
          calc.sl = +tp.sl.toFixed(2);
          calc.tp = +tp.tp2.toFixed(2);
        } else if (c.ok) {
          calc.entry = +c.px.toFixed(2);
          calc.sl = +(c.px - c.atr * 1.5).toFixed(2);
          calc.tp = +(c.px + c.atr * 3.0).toFixed(2);
        }
        saveCalcState(calc);
        ui.tab = 'journal';
        renderPlaybook(true);
        _toast('Đã điền thông số vào máy tính Vốn & R.');
      });
    }
    const addTradeFn = () => {
      const calc = getCalcState();
      const st = getChecklistState(c.sym);
      const list = loadJournal();
      const modelTxt = c.paMatches && c.paMatches.length
        ? c.paMatches.map(x => x.code).slice(0, 2).join('+')
        : (c.smc18 && c.smc18.topModel ? `SMC#${c.smc18.topModel.num}` : 'Checklist');
      const e = calc.entry || (c.ok ? c.px.toFixed(2) : '');
      const sl = calc.sl || (c.smc18?.topPlan ? c.smc18.topPlan.sl.toFixed(2) : '');
      const tp = calc.tp || (c.smc18?.topPlan ? c.smc18.topPlan.tp2.toFixed(2) : '');
      list.push({
        id: 'J_' + Date.now() + '_' + Math.floor(Math.random() * 999),
        t: Date.now(),
        sym: c.sym,
        symLabel: c.sym === 'PAXGUSDT' ? 'XAUUSD' : c.sym,
        model: modelTxt,
        entry: e, sl, tp,
        costR: Number(calc.costR) || 0,
        status: 'OPEN',
        netR: 0,
        adherence: 'YES',
        note: st.note || ''
      });
      saveJournal(list);
      ui.tab = 'journal';
      renderPlaybook(true);
      _toast('Đã thêm lệnh vào Nhật ký nghiên cứu (OPEN).');
    };
    const btnLogQuick = _$('#spbBtnLogQuick', host);
    if (btnLogQuick) btnLogQuick.addEventListener('click', addTradeFn);
    const btnAddTrade = _$('#spbBtnAddTrade', host);
    if (btnAddTrade) btnAddTrade.addEventListener('click', addTradeFn);

    const btnCsv = _$('#spbBtnExportCsv', host);
    if (btnCsv) btnCsv.addEventListener('click', exportCsv);

    _$$('[data-spbsmcflt]', host).forEach(btn => {
      btn.addEventListener('click', () => { ui.smcFilter = btn.dataset.spbsmcflt; renderPlaybook(true); });
    });
    const btnClrSmcHist = _$('#spbBtnClearSmcHist', host);
    if (btnClrSmcHist) btnClrSmcHist.addEventListener('click', () => {
      if (typeof window.__t49Smc18ClearHist === 'function') window.__t49Smc18ClearHist(c.sym);
      _toast('Đã xóa lịch sử xác nhận 19 SMC của mã hiện tại.');
      renderPlaybook(true);
    });

    const btnClrPaHist = _$('#spbBtnClearPaHist', host);
    if (btnClrPaHist) btnClrPaHist.addEventListener('click', () => {
      clearPaSymbolHistory(c.sym);
      _toast('Đã xóa lịch sử xác nhận PA của mã hiện tại.');
      renderPlaybook(true);
    });

    window.__t49SmcPaPushCalc = (e, sl, tp, code) => {
      const calc = getCalcState();
      calc.entry = String(e); calc.sl = String(sl); calc.tp = String(tp);
      saveCalcState(calc);
      ui.tab = 'journal';
      renderPlaybook(true);
      const card = document.getElementById('smcPaPlaybookCard');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      _toast(`Đã đẩy Entry/SL/TP của ${code} sang máy tính Vốn.`);
    };

    _$$('[data-spbpush]', host).forEach(btn => {
      btn.addEventListener('click', () => {
        const [e, sl, tp, code] = btn.dataset.spbpush.split('|');
        const calc = getCalcState();
        calc.entry = e; calc.sl = sl; calc.tp = tp;
        saveCalcState(calc);
        ui.tab = 'journal';
        renderPlaybook(true);
        _toast(`Đã đẩy Entry/SL/TP của ${code} sang máy tính Vốn.`);
      });
    });

    _$$('[data-spbcalc]', host).forEach(inp => {
      inp.addEventListener('change', () => {
        const calc = getCalcState();
        calc[inp.dataset.spbcalc] = inp.value;
        saveCalcState(calc);
        renderPlaybook(true);
      });
    });
    _$$('[data-spbnote]', host).forEach(inp => {
      inp.addEventListener('input', () => {
        const notes = loadNotes();
        notes[inp.dataset.spbnote] = inp.value;
        saveNotes(notes);
      });
    });
    _$$('[data-spbj]', host).forEach(btn => {
      btn.addEventListener('click', () => {
        const [act, id] = btn.dataset.spbj.split('|');
        let list = loadJournal();
        const item = list.find(x => x.id === id);
        if (!item) return;
        const costR = Number(item.costR) || 0;
        if (act === 'del') list = list.filter(x => x.id !== id);
        else if (act === 'win') {
          const e = Number(item.entry), sl = Number(item.sl), tp = Number(item.tp);
          const rr = (e && sl && tp && e !== sl) ? Math.abs(tp - e) / Math.abs(e - sl) : 2.0;
          item.status = 'WIN';
          item.netR = +(rr - costR).toFixed(2);
        } else if (act === 'loss') {
          item.status = 'LOSS';
          item.netR = +(-1 - costR).toFixed(2);
        } else if (act === 'nofill') { item.status = 'NO-FILL'; item.netR = 0; }
        else if (act === 'skip') { item.status = 'SKIPPED'; item.netR = 0; }
        else if (act === 'adh') { item.adherence = item.adherence === 'YES' ? 'NO' : 'YES'; }
        saveJournal(list);
        renderPlaybook(true);
      });
    });
  }

  function renderPlaybook(force = false) {
    const host = _$('#smcPaPlaybookBody');
    const badge = _$('#smcPaPlaybookBadge');
    const strip = _$('#playbookQuickStrip');
    if (!host && !strip) return;

    const b = _bridge();
    const sym = b && typeof b.getActiveSymbol === 'function' ? b.getActiveSymbol() : 'PAXGUSDT';
    const c = evaluateContext(sym);

    const paHistCnt = c.paHistory ? c.paHistory.length : getPaSymbolHistory(sym).length;
    if (strip) {
      const mCnt = c.paMatches ? c.paMatches.length : 0;
      const cCnt = c.confCount || 0;
      strip.innerHTML = `<div class="spb-qstrip-row">
        <span>📋 <b>SMC + 19 PA</b> · Confluence <b>${cCnt}/4</b> · Live: <b>${mCnt}</b> · XN: <b>${paHistCnt}</b>${c.candle?.primary ? ` · 🕯 ${c.candle.primary.label}` : ''}</span>
        <span class="spb-qstrip-go">Mở ▸</span>
      </div>`;
    }

    if (!host) return;
    // Skip re-render while typing inside inputs unless forced
    const ae = document.activeElement;
    if (!force && ae && host.contains(ae) && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) return;

    const paCnt = c.paMatches ? c.paMatches.length : 0;
    const jCnt = loadJournal().length;
    if (badge) {
      badge.className = `acc-pill ${c.ok ? (paCnt > 0 || c.confCount >= 3 ? 'high' : 'mid') : 'low'}`;
      badge.style.fontSize = '9px';
      badge.textContent = c.ok ? `${c.zoneLabel} · ${paCnt} live · ${paHistCnt} XN` : 'Chờ nến…';
    }

    const _s18d = (typeof window.__t49Smc18GetData === 'function') ? window.__t49Smc18GetData(sym) : { confHist: [], scanMeta: null };
    const smcHistCnt = Array.isArray(_s18d.confHist) ? _s18d.confHist.length : 0;
    const activeTab = (ui.tab === 'journal') ? 'smc18' : ui.tab;
    const _paStamp = (_paMemCache[sym] && _paMemCache[sym].stamp) || '';
    const _smcStamp = (_s18d.scanMeta && _s18d.scanMeta.stamp) || '';
    const _renderSig = `${sym}|${activeTab}|${ui.paFilter}|${ui.smcFilter}|${ui.paLiveWrFlt}|${ui.smcLiveWrFlt}|${ui.feeR}|${ui.sessFilter}|${ui.dateFilter}|${ui.monthFilter}|${ui.histLimit}|${_paStamp}|${_smcStamp}|${paCnt}|${paHistCnt}|${smcHistCnt}|${c.zoneLabel}|${c.candle?.primary?.label || ''}|${c.confCount}`;
    if (!force && ui.lastRenderSig === _renderSig) {
      return;
    }
    ui.lastRenderSig = _renderSig;

    const tabBar = `<div class="spb-tabs">
      <button type="button" class="spb-tab ${activeTab === 'checklist' ? 'active' : ''}" data-spbtab="checklist">Pre-Chart (14)</button>
      <button type="button" class="spb-tab ${activeTab === 'pa' ? 'active' : ''}" data-spbtab="pa">19 Setup PA (${paHistCnt})</button>
      <button type="button" class="spb-tab ${activeTab === 'smc18' ? 'active' : ''}" data-spbtab="smc18">19 Setup SMC (${smcHistCnt})</button>
    </div>`;

    const content = activeTab === 'checklist'
      ? renderChecklistTab(c)
      : (activeTab === 'pa' ? renderPaTab(c) : renderSmc18Tab(c));

    const prevPaScroll = _$('.spb-pa-list', host)?.scrollTop || 0;
    const prevJScroll = _$('.spb-j-list', host)?.scrollTop || 0;
    const prevWlScroll = _$('.wl-sum-scroll', host)?.scrollTop || 0;
    host.innerHTML = `${tabBar}${content}<div class="spb-foot">Nguồn: SMC Master Guide Part 1 (48 tr.) &amp; Price Action Setup Ebook M15 (72 tr.). Chỉ mang tính giáo dục &amp; kiểm chứng kỷ luật.</div>`;
    const newPa = _$('.spb-pa-list', host);
    if (newPa && prevPaScroll > 0) newPa.scrollTop = prevPaScroll;
    const newJ = _$('.spb-j-list', host);
    if (newJ && prevJScroll > 0) newJ.scrollTop = prevJScroll;
    const newWl = _$('.wl-sum-scroll', host);
    if (newWl && prevWlScroll > 0) newWl.scrollTop = prevWlScroll;

    bindEvents(host, c);
  }

  function init() {
    const strip = _$('#playbookQuickStrip');
    if (strip) {
      strip.addEventListener('click', () => {
        const tabBtn = _$('.side-tab[data-tab="watch"]');
        if (tabBtn) tabBtn.click();
        setTimeout(() => {
          const card = _$('#smcPaPlaybookCard');
          if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 80);
      });
    }
    _$$('.side-tab[data-tab="watch"], [data-scan-all], #btnSymXau, #btnSymBtc').forEach(el => {
      el.addEventListener('click', () => setTimeout(() => renderPlaybook(true), 250));
    });
    setTimeout(() => renderPlaybook(true), 600);
    setInterval(() => renderPlaybook(false), 15000);
    window.SMC_PA_PLAYBOOK = { refresh: () => renderPlaybook(true), evaluateContext };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
