(() => {
  'use strict';

  // ==================== CONFIG & STATE ====================
  const SYMBOLS = [
    { id: 'PAXGUSDT', label: 'XAUUSD', name: 'Vàng (XAU/USD Spot)', dec: 2, base: 3657, vol: 14, unit: 'oz', contract: 100, tvPrimary: 'OANDA:XAUUSD', tvAlt: 'TVC:GOLD' },
    { id: 'BTCUSDT', label: 'BTC/USDT', name: 'Bitcoin (BTC/USDT Spot)', dec: 2, base: 95000, vol: 900, unit: 'BTC', contract: 1, tvPrimary: 'BINANCE:BTCUSDT', tvAlt: 'COINBASE:BTCUSDT' }
  ];
  const TFS = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '8h', '12h', '1d', '3d', '1w', '1M'];
  const TF_MS = {
    '1m': 60000, '3m': 180000, '5m': 300000, '15m': 900000, '30m': 1800000, '45m': 2700000,
    '1h': 3600000, '2h': 7200000, '4h': 14400000, '6h': 21600000, '8h': 28800000, '12h': 43200000,
    '1d': 86400000, '3d': 259200000, '1w': 604800000, '1M': 2592000000
  };
  // V14.4 (P0-01): Cấu hình khung thời gian trung tâm duy nhất (M5/M15/H1 vào lệnh trực tiếp; H2/H4/D1/W1 chỉ định hướng)
  const SIGNAL_TF_POLICY = Object.freeze({
    directEntry: ['5m', '15m', '1h'],
    contextOnly: ['2h', '4h', '1d', '1w'],
    directEntrySet: new Set(['5m', '15m', '1h']),
    contextOnlySet: new Set(['2h', '4h', '1d', '1w']),
    allowM5: true,
    label: 'M5 / M15 / H1 (H2/H4/D1/W1 chỉ định hướng)'
  });
  const SIGNAL_FILTER_CONFIG_V144 = Object.freeze({
    version: '14.4.0',
    mode: 'shadow',                   // 'shadow' (gắn nhãn & audit, chưa chặn) | 'enforce' (chặn cứng)
    conflictWindowMs: 90 * 60 * 1000, // Kế thừa ngưỡng 90 phút hiện có
    h1M15WindowMs: 4 * 3600 * 1000,   // Kế thừa ngưỡng 4 giờ hiện có
    dedupWindowMs: 15 * 60 * 1000,    // Kế thừa ngưỡng 15 phút hiện có
    dedupEntryTolPct: 0.0015,         // Kế thừa ngưỡng 0.15% hiện có
    rsiMode: 'soft_only',             // P0-02: chỉ tính soft score, không đánh rớt checklist 2 lần
    protectOpenTrades: true           // P0-05: tuyệt đối không tự động expire lệnh OPEN
  });
  const MIN_SIGNAL_TF_SET = SIGNAL_TF_POLICY.directEntrySet;
  const DIRECT_ENTRY_TF_SET = SIGNAL_TF_POLICY.directEntrySet;
  const isSignalTfAllowed = (tf) => SIGNAL_TF_POLICY.directEntrySet.has(tf);
  const TF_LBL = {
    '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m', '45m': '45m',
    '1h': '1H', '2h': '2H', '4h': '4H', '6h': '6H', '8h': '8H', '12h': '12H',
    '1d': '1D', '3d': '3D', '1w': '1W', '1M': '1M'
  };
  const THEMES = ['light', 'dark', 'oled'];

  const INDICATOR_DEFS = [
    { id: 'swing', name: 'Swing High/Low Pivot', desc: 'Đánh dấu HH/LH/HL/LL (tuỳ chỉnh Pivot)', color: '#f59e0b' },
    { id: 'bos', name: 'BOS / CHoCH (Đảo chiều)', desc: 'Phá vỡ cấu trúc BOS & đảo chiều xu hướng CHoCH/MSS', color: '#2563eb' },
    { id: 'sweep', name: 'Liquidity Sweep (Tự động)', desc: 'Tự tìm quét EQH/EQL, PDH/PDL, Swing H/L, Asia H/L', color: '#ef4444' },
    { id: 'fvg', name: 'FVG (co theo râu nến)', desc: 'Phần lấp tô xám + % còn lại', color: '#0ea5e9' },
    { id: 'ifvg', name: 'IFVG (Đảo chiều)', desc: 'FVG bị đóng nến xuyên qua giữ nguyên khung', color: '#8b5cf6' },
    { id: 'ob', name: 'OB (Order Block)', desc: 'Khối lệnh Swing trước nhịp phá vỡ', color: '#12936d' },
    { id: 'iob', name: 'IOB (Internal OB)', desc: 'Khối lệnh cấu trúc nội bộ ngắn hạn', color: '#14b8a6' },
    { id: 'fibauto', name: 'Auto Fib Retracement', desc: 'Chỉ kẻ Fib hồi từ Pivot 5 (0.382 · 0.5 · 0.618 · 0.705 · 0.786 OTE)', color: '#d19c22' },
    { id: 'fibext_m15', name: 'Swing Fib Ext M15 (A→B→C & TP)', desc: '3 đường sóng A→B→C khung M15, line giá tại SWING và TP1/TP2/TP3', color: '#8b5cf6' },
    { id: 'fibext', name: 'Swing Fib Ext H1 (A→B→C & TP)', desc: '3 đường sóng A→B→C khung H1, line giá tại SWING và TP1/TP2/TP3', color: '#0d9488' },
    { id: 'fibext_h4', name: 'Swing Fib Ext H4 (A→B→C & TP)', desc: '3 đường sóng A→B→C khung H4, line giá tại SWING và TP1/TP2/TP3', color: '#d97706' },
    { id: 'fibext_d1', name: 'Swing Fib Ext D1 (A→B→C & TP)', desc: '3 đường sóng A→B→C khung D1, line giá tại SWING và TP1/TP2/TP3', color: '#0f766e' },
    { id: 'fibext_swing50', name: 'SWING FIBONACCI EXT (50 nến)', desc: 'Chỉ báo riêng xét tổng N nến gần nhất (mặc định 50, chỉnh trên thẻ SMC), tự huỷ sóng cũ khi phá A', color: '#f43f5e' },
    { id: 'fibmtf', name: 'Target TP1/TP2/TP3 (SMC · Fib Ext)', desc: 'TP1: FVG/Liq nội · TP2: External Liq/HTF · TP3: Fib Ext 1.272/1.618/2.0 hoặc OB', color: '#10b981' },
    { id: 'liq', name: 'Thanh khoản (4 nhóm)', desc: 'EQH/EQL, PDH/PDL, Swing H/L, Asia H/L', color: '#f97316' },
    { id: 'chartpat', name: 'Mô hình giá (VĐV · Cốc · 2 Đỉnh/Đáy)', desc: 'Vai-Đầu-Vai, Cốc & Tay Cầm, 2/3 Đỉnh Đáy, Tam giác, Cái nêm', color: '#06b6d4' },
    { id: 'reversal', name: 'Nến đảo chiều (Rejection)', desc: 'Pin Bar, Hammer, Shooting Star, Doji, Dragonfly/Gravestone', color: '#e11d48' },
    { id: 'structpivot', name: 'Structural Pivot (3R · EQ · 3S)', desc: 'Vẽ 3 vùng xoay trên, 3 vùng xoay dưới và vùng cân bằng kèm trạng thái Giữ/Gãy', color: '#38bdf8', on: true },
    { id: 'keylevel', name: 'Key Level (Vùng Phản Ứng SMC)', desc: 'Vẽ biên Cung/Cầu, PDH/PDL, FVG Sweep, EQL & Breaker Block trên Canvas', color: '#eab308', on: true },
    { id: 'dailybias', name: 'Bias Daily (Xu hướng ngày)', desc: 'Xác định hướng D1, đường Daily Open, PDH/PDL & nhãn Bias', color: '#7c3aed' },
    { id: 'ema20', name: 'EMA 20', desc: 'Trung bình luỹ thừa nhanh', color: '#2563eb' },
    { id: 'ema50', name: 'EMA 50', desc: 'Xu hướng trung hạn SMC', color: '#d19c22' },
    { id: 'ema200', name: 'EMA 200', desc: 'Xu hướng dài hạn', color: '#8b5cf6' },
    { id: 'bb', name: 'Bollinger Bands', desc: 'Dải biến động 20, 2', color: '#64748b' },
    { id: 'vwap', name: 'VWAP phiên', desc: 'Giá bình quân gia quyền khối lượng', color: '#ec4899' },
    { id: 'supertrend', name: 'SuperTrend', desc: 'Bám xu hướng ATR (10, 3)', color: '#12936d' },
    { id: 'vol', name: 'Khối lượng (Volume)', desc: 'Cột khối lượng phía dưới biểu đồ', color: '#94a3b8' },
    { id: 'rsi', name: 'RSI 14', desc: 'Khung dao động động lượng phụ', color: '#a855f7' },
    { id: 'atr', name: 'ATR 14 (Đa khung M15–W1)', desc: 'Hiển thị ATR 14 & sàn SL tối thiểu từng khung giờ', color: '#f59e0b' }
  ];

  const storage = {
    get(k, fb) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch { return fb; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  };

  const state = {
    sym: 'PAXGUSDT',
    tf: '1h',
    theme: storage.get('t49_theme', 'light'),
    chartMode: storage.get('t49_mode_v33', 'canvas'), // 'tv' | 'canvas'
    tvFeed: storage.get('t49_tvfeed', 'primary'), // 'primary' | 'alt'
    tool: 'cursor',
    magnet: false,
    stayDraw: false,
    hideDraw: false,
    showFav: true,
    scalePct: false,
    scaleLog: false,
    scaleAuto: true,
    indicators: storage.get('t49_inds_v31', { swing: true, bos: true, sweep: true, fvg: true, ifvg: true, ob: true, iob: true, fibauto: false, fibext_m15: false, fibext: true, fibext_h4: false, fibext_swing50: true, fibmtf: false, liq: true, chartpat: true, reversal: true, dailybias: true, ema50: true, vol: true, rsi: true, atr: true }),
    cfg: storage.get('t49_cfg_v25', { swingLen: 5, fibLen: 5, iobLen: 3, swingFibBars: 50, fibExtMinRetrace: 0.236, fibExtPivotM15: 5, fibExtPivotH1: 3, fibExtPivotH4: 2, fibExtPivotD1: 2 }),
    candles: {},      // key: `${sym}_${tf}` -> [{t,o,h,l,c,v}]
    rawCandles: {},   // unshifted PAXGUSDT candles to prevent offset drift
    spotXau: null,
    xauOffset: 0,
    xauFeed: (() => {
      const def = {
        provider: 'twelvedata',
        apiKey: 'c42cb28a207a4b259629ad65e57c7a19',
        exness: {
          bridgeUrl: 'ws://localhost:8787',
          accountId: '',
          apiKey: '',
          secretKey: '',
          instrument: 'XAUUSD',
          btcInstrument: 'BTCUSD'
        }
      };
      const saved = storage.get('t49_xau_feed_v43', null);
      if (!saved || typeof saved !== 'object') return def;
      const provider = saved.provider === 'exness' ? 'exness' : 'twelvedata';
      const apiKey = (saved.apiKey || '').trim() || def.apiKey;
      const ex = (saved.exness && typeof saved.exness === 'object') ? saved.exness : {};
      return {
        provider,
        apiKey,
        exness: {
          bridgeUrl: (ex.bridgeUrl || '').trim() || def.exness.bridgeUrl,
          accountId: (ex.accountId || '').trim(),
          apiKey: (ex.apiKey || '').trim(),
          secretKey: (ex.secretKey || '').trim(),
          instrument: (ex.instrument || '').trim().toUpperCase() || 'XAUUSD',
          btcInstrument: (ex.btcInstrument || '').trim().toUpperCase() || 'BTCUSD'
        }
      };
    })(),
    xauActiveSource: 'Twelve Data XAU/USD',
    xauFeedLastErr: '',
    candleSource: {}, // key -> 'twelvedata' | 'oanda' | 'paxg' | 'binance' | 'mock'
    showDrawBar: false,
    isLive: {},       // key -> bool
    ticker: {},       // sym -> {price, chg, pct}
    viewCount: 110,
    viewOffset: 0,    // bars from right
    pricePadScale: 1,
    pricePan: 0,
    cross: null,      // {x, y, idx, price}
    drawings: storage.get('t49_drawings', {}), // sym -> array of drawings
    undoStack: {},
    redoStack: {},
    draft: null,      // active drawing in progress
    selectedDrawId: null,
    pendingTextPos: null,
    pendingPlan49: null,
    drag: null,
    replay: { active: false, idx: 0, playing: false, timer: null },
    paper: storage.get('t49_paper', { balance: 10000, open: [], hist: [] }),
    autoPaper: storage.get('t49_autopaper_v39', {
      PAXGUSDT: { enabled: true, setup: 'h4', balance: 10000, riskPct: 1, open: null, hist: [], lastBarT: 0 },
      BTCUSDT:  { enabled: true, setup: 'h4', balance: 10000, riskPct: 1, open: null, hist: [], lastBarT: 0 }
    }),
    sigHistory: storage.get('t49_sig_hist_v48', []),
    shFilter: 'all',
    shConfirmFilter: 'all', // V14.2: M15 closed-candle confirmation filter (all/rejection/acceptance/waiting)
    shTimeFilter: 'day',
    smcMinFitFilter: 0,
    fibOteOtfFilter: 'all',
    divTfFilter: 'all',
    revFilter: 'all',
    sigTf: null,
    ptAllSetup: 'intraday',
    shSym: 'PAXGUSDT',
    customBots: storage.get('t49_custom_bots_v30', []),
    sigFilter: 'all',
    entryFilterSide: 'auto',
    activeSetupReport: 'intraday', // only Intraday H1/M15 (removed Swing H4/M15)
    shSetup: 'smc',
    repMode: 'week', // 'intraday' | 'h1' | 'h4'
    allSignals: [],
    refreshTimer: null
  };

  // ==================== HELPERS ====================
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const symMeta = (id = state.sym) => SYMBOLS.find(s => s.id === id) || SYMBOLS[0];
  const keyOf = (sym = state.sym, tf = state.tf) => `${sym}_${tf}`;
  const fmtP = (v, sym = state.sym) => {
    if (!Number.isFinite(v)) return '—';
    const d = symMeta(sym).dec;
    return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  };
  const fmtTime = (ms) => {
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const fmtTimeUtc7 = (ms) => {
    if (!ms) return '—';
    const d = new Date(ms + 7 * 3600000);
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC+7`;
  };
  // V5.3: Bot cố định lot 0.005, mục tiêu TP tối thiểu theo USD (XAU $15 / BTC $10)
  const BOT_FIXED_LOT = 0.005;
  const BOT_TP_USD = { PAXGUSDT: 15, BTCUSDT: 10 };
  function getBotTpMinPriceDist(sym) {
    const contract = symMeta(sym).contract || 1;
    const qty = BOT_FIXED_LOT * contract;
    const usd = BOT_TP_USD[sym] || 10;
    return usd / Math.max(1e-9, qty); // XAU: 15 / 0.5 = 30 giá | BTC: 10 / 0.005 = 2000 giá
  }
  function getExpectedTpUsd(sym, entry, tp) {
    if (tp == null || entry == null) return 0;
    const contract = symMeta(sym).contract || 1;
    return Math.abs(tp - entry) * BOT_FIXED_LOT * contract;
  }
  // V5.3: Tìm vùng Structural Pivot gãy / kế tiếp làm mục tiêu TP1/TP2/TP3
  function getBrokenStructuralPivotTargets(sym, isLong, entry, minDist) {
    const ladder = typeof getStructuralPivotLadder === 'function' ? getStructuralPivotLadder(sym) : [];
    const targetDist = Math.max(minDist || 0, getBotTpMinPriceDist(sym));
    const minTp1 = isLong ? (entry + targetDist) : (entry - targetDist);
    // Ưu tiên vùng Structural Pivot đang ở trạng thái GÃY / GIỮ phù hợp chiều lệnh
    const dirLevels = ladder
      .filter(lv => lv && Number.isFinite(lv.price) && (isLong ? lv.price > entry : lv.price < entry))
      .sort((a, b) => isLong ? (a.price - b.price) : (b.price - a.price));
    const brokenLevels = dirLevels.filter(lv => isLong ? (lv.status === 'GÃY DƯỚI' || lv.kind === 'res' || lv.kind === 'eq') : (lv.status === 'GIỮ TRÊN' || lv.kind === 'sup' || lv.kind === 'eq'));
    const pool = brokenLevels.length ? brokenLevels : dirLevels;

    const qual = pool.filter(lv => isLong ? lv.price >= minTp1 : lv.price <= minTp1);
    const step = isLong ? targetDist * 0.65 : -targetDist * 0.65;
    let tp1Lv = qual[0] || null;
    let tp2Lv = qual[1] || null;
    let tp3Lv = qual[2] || null;

    const tp1 = tp1Lv ? tp1Lv.price : minTp1;
    const tp2 = tp2Lv ? tp2Lv.price : (isLong ? Math.max(tp1 + Math.abs(step), entry + targetDist * 1.6) : Math.min(tp1 - Math.abs(step), entry - targetDist * 1.6));
    const tp3 = tp3Lv ? tp3Lv.price : (isLong ? Math.max(tp2 + Math.abs(step), entry + targetDist * 2.2) : Math.min(tp2 - Math.abs(step), entry - targetDist * 2.2));
    const tpTag = tp1Lv ? `Pivot ${tp1Lv.id} (${tp1Lv.status === 'GÃY DƯỚI' ? 'gãy' : 'mốc'})` : `TP min $${BOT_TP_USD[sym] || 10}`;
    return { tp1, tp2, tp3, tpTag, tp1Id: tp1Lv?.id || '', tp2Id: tp2Lv?.id || '', tp3Id: tp3Lv?.id || '' };
  }

  // V5.5: Mục tiêu lợi nhuận ngày ($15 USD) & Cảnh báo Telegram trực tiếp từ trình duyệt
  const BOT_DAILY_TARGET_USD = 15;
  function getTgConfig() {
    return storage.get('t49_tg_cfg_v55', { enabled: false, token: '', chatId: '' }) || { enabled: false, token: '', chatId: '' };
  }
  function saveTgConfig(cfg) {
    storage.set('t49_tg_cfg_v55', cfg);
  }
  async function sendTelegramMessage(text, overrideCfg = null) {
    const cfg = overrideCfg || getTgConfig();
    if (!cfg.token || !cfg.chatId) return { ok: false, error: 'Thiếu Bot Token hoặc Chat ID' };
    try {
      const url = `https://api.telegram.org/bot${encodeURIComponent(cfg.token.trim())}/sendMessage`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: cfg.chatId.trim(), text, parse_mode: 'HTML', disable_web_page_preview: true })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) return { ok: false, error: json.description || `HTTP ${res.status}` };
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message || 'Lỗi mạng' };
    }
  }

  function buildStructuralSwingTgText(sym, lastPxOverride = null) {
    try {
      const ladder = typeof getStructuralPivotLadder === 'function' ? getStructuralPivotLadder(sym) : [];
      if (!ladder || !ladder.length) return '';
      const cur = (Number.isFinite(lastPxOverride) && lastPxOverride > 0)
        ? lastPxOverride
        : (state.ticker?.[sym]?.price || ((state.candles[keyOf(sym, '15m')] || []).slice(-1)[0]?.c) || 0);
      const isXau = sym === 'PAXGUSDT';
      const eqItem = ladder.find(x => x.id === 'EQ') || ladder[3];
      const eq = eqItem ? eqItem.price : cur;
      const diffEq = cur ? (cur - eq) : 0;
      const tol = isXau ? 2.5 : Math.max(10, cur * 0.0025);
      const isTouch = Math.abs(diffEq) <= tol;
      const posTxt = isTouch ? 'ĐANG CHẠM EQ' : (diffEq > 0 ? `TRÊN +${fmtP(diffEq, sym)}` : `DƯỚI ${fmtP(diffEq, sym)}`);
      const st = typeof evalReactionStrength === 'function'
        ? evalReactionStrength(sym, { type: 'pivot', lo: eq - (isXau ? 1 : cur * 0.0003), hi: eq + (isXau ? 1 : cur * 0.0003) })
        : { lvl: '—', dir: '' };
      const labelMap = {
        R3: 'Bán tại R3',
        R2: 'Bán tại R2',
        R1: 'Bán tại R1',
        EQ: 'Vùng cân bằng chờ phản ứng',
        S1: 'Mua tại S1',
        S2: 'Mua tại S2',
        S3: 'Mua tại S3'
      };
      const lines = [
        `<b>💠 XOAY CẤU TRÚC · Structural Pivot</b>`,
        `Vị trí: <b>${posTxt}</b> · Phản ứng: <b>${st.lvl}</b>`,
        st.dir ? `<i>${st.dir}</i>` : ''
      ];
      for (const lv of ladder) {
        const name = labelMap[lv.id] || lv.label;
        const d = cur ? (cur - lv.price) : lv.diff;
        const icon = lv.kind === 'res' ? '🔴' : (lv.kind === 'sup' ? '🟢' : '🔵');
        lines.push(`${icon} ${name}: <code>${fmtP(lv.price, sym)}</code> · ${lv.status} (${d >= 0 ? '+' : ''}${fmtP(d, sym)})`);
      }
      return lines.filter(Boolean).join('\n');
    } catch (e) {
      return '';
    }
  }

  const _tgInflightKeys = new Set();
  async function maybeNotifyTelegramSignal(sig) {
    const cfg = getTgConfig();
    if (!cfg.enabled || !cfg.token || !cfg.chatId || !sig) return;
    const key = sig.id || `${sig.sym}_${sig.side}_${sig.time || Math.round(sig.entry)}`;
    const sent = storage.get('t49_tg_sent_v55', {}) || {};
    if (sent[key] || _tgInflightKeys.has(key)) return;
    _tgInflightKeys.add(key);
    try {
      const sideTxt = sig.side === 'long' ? '🟢 BUY' : '🔴 SELL';
      const tpUsd1 = getExpectedTpUsd(sig.sym, sig.entry, sig.tp1).toFixed(1);
      const msg = [
        `<b>${sideTxt} ${symMeta(sig.sym).label} · ${TF_LBL[sig.tf] || sig.tf}</b>`,
        sig.entryTrigger ? `Tín hiệu: <b>${sig.entryTrigger}</b>` : '',
        `Entry: <b>${fmtP(sig.entry, sig.sym)}</b>`,
        `SL: <b>${fmtP(sig.sl, sig.sym)}</b>`,
        `TP1: <b>${fmtP(sig.tp1, sig.sym)}</b> (+$${tpUsd1} @ 0.005 lot)`,
        sig.tp2 != null ? `TP2: <b>${fmtP(sig.tp2, sig.sym)}</b>` : '',
        sig.tpLabel ? `Mục tiêu: ${sig.tpLabel}` : '',
        buildStructuralSwingTgText(sig.sym, sig.entry),
        `🕒 ${fmtTimeUtc7(sig.time || Date.now())}`
      ].filter(Boolean).join('\n');
      const res = await sendTelegramMessage(msg);
      if (res && res.ok) {
        const latestSent = storage.get('t49_tg_sent_v55', {}) || {};
        latestSent[key] = Date.now();
        // Giữ tối đa 200 id đã gửi
        const keys = Object.keys(latestSent);
        if (keys.length > 200) {
          keys.sort((a, b) => latestSent[a] - latestSent[b]).slice(0, keys.length - 200).forEach(k => delete latestSent[k]);
        }
        storage.set('t49_tg_sent_v55', latestSent);
      }
    } finally {
      _tgInflightKeys.delete(key);
    }
  }
  // V10.6: Tự động gửi Telegram theo vòng đời lệnh (Lệnh chờ mới -> Khớp/Mở mới -> Chạm TP1/TP2/TP3 -> Chạm SL/Đóng)
  let _lastTgLifecycleTs = 0;
  function syncTelegramLifecycleAlerts(sym = 'PAXGUSDT') {
    const cfg = getTgConfig();
    if (!cfg.enabled || !cfg.token || !cfg.chatId) return;
    const now = Date.now();
    if (now - _lastTgLifecycleTs < 15000) return;
    _lastTgLifecycleTs = now;

    const st = storage.get('t49_tg_events_v106', { seeded: false, pending: {}, opened: {}, tp1: {}, tp2: {}, tp3: {}, sl: {}, closed: {} }) || {};
    for (const k of ['pending', 'opened', 'tp1', 'tp2', 'tp3', 'sl', 'closed']) {
      if (!st[k] || typeof st[k] !== 'object') st[k] = {};
    }

    const rawPool = [
      ...(typeof buildIntradaySignalsForSym === 'function' ? buildIntradaySignalsForSym(sym, 150) : []),
      ...(typeof buildSmcSignalsForSym === 'function' ? buildSmcSignalsForSym(sym, 100) : []),
      ...(typeof buildFibExtSignalsForSym === 'function' ? buildFibExtSignalsForSym(sym, 100) : []),
      ...(typeof buildFibExtM15SignalsForSym === 'function' ? buildFibExtM15SignalsForSym(sym, 100) : []),
      ...(typeof buildFibExtH1NewSignalsForSym === 'function' ? buildFibExtH1NewSignalsForSym(sym, 100) : []),
      ...(typeof buildFibExtH4NewSignalsForSym === 'function' ? buildFibExtH4NewSignalsForSym(sym, 100) : []),
      ...(typeof buildH1DivSignalsForSym === 'function' ? buildH1DivSignalsForSym(sym, 100) : [])
    ].filter(x => x && x.status !== 'expired' && isSignalPriceSane(x));

    const list = dedupCanonicalSignalsV126(rawPool, sym).list; // V12.6: Dedup chuẩn canonical

    // Lần đầu tiên chạy: đánh dấu lệnh cũ để không spam hàng loạt tin quá khứ
    if (!st.seeded) {
      for (const s of list) {
        const id = s.id || `${s.side}_${Math.round(s.entry * 10)}_${s.time}`;
        if (s.status === 'pending') st.pending[id] = now;
        if (s.status === 'open') st.opened[id] = now;
        if (s.hitTp1) st.tp1[id] = now;
        if (s.hitTp2) st.tp2[id] = now;
        if (s.hitTp3) st.tp3[id] = now;
        if (s.status === 'win' || s.status === 'loss') {
          st.closed[id] = now;
          if (s.status === 'loss') st.sl[id] = now;
        }
      }
      st.seeded = true;
      storage.set('t49_tg_events_v106', st);
      return;
    }

    const bars15 = state.candles[keyOf(sym, '15m')] || [];
    const lastBar = bars15[bars15.length - 1] || null;
    const lastPx = lastBar ? Number(lastBar.c) : null;
    const liveHi = lastBar ? Math.max(Number(lastBar.h), lastPx ?? -Infinity) : (lastPx ?? -Infinity);
    const liveLo = lastBar ? Math.min(Number(lastBar.l), lastPx ?? Infinity) : (lastPx ?? Infinity);
    const dec = symMeta(sym).dec || 2;
    const sideLbl = (sd) => sd === 'long' ? '🟢 BUY' : '🔴 SELL';
    const metaLbl = (o) => {
      const g = o.grade ? ` ${o.grade}` : '';
      const sc = Number.isFinite(o.decisionTrace?.score)
        ? ` (${o.decisionTrace.score}đ)`
        : (Number.isFinite(o.intradayScore) ? ` (${Math.round(o.intradayScore)}đ)` : '');
      return `[${o.srcSetupLbl || o.ictTag || o.setup}${g}${sc}]`;
    };
    const queue = [];

    for (const o of list) {
      const id = o.id || `${o.side}_${Math.round(o.entry * 10)}_${o.time}`;
      const isLong = o.side === 'long';
      const tpLine = `TP1: <code>${fmtP(o.tp1, sym)}</code>${o.tp2 != null ? ` | TP2: <code>${fmtP(o.tp2, sym)}</code>` : ''}${o.tp3 != null ? ` | TP3: <code>${fmtP(o.tp3, sym)}</code>` : ''}`;

      if (o.status === 'pending' && !st.pending[id]) {
        st.pending[id] = now;
        queue.push([
          `<b>⏳ LỆNH CHỜ MỚI · ${symMeta(sym).label}</b> ${metaLbl(o)}`,
          `${sideLbl(o.side)} · Entry <code>${fmtP(o.entry, sym)}</code> · SL <code>${fmtP(o.sl, sym)}</code>`,
          tpLine,
          `🕒 ${fmtTimeUtc7(o.time || now)}`
        ].join('\n'));
        continue;
      }

      if (o.status === 'open' && !st.opened[id]) {
        const wasPend = Boolean(st.pending[id]);
        st.opened[id] = now;
        queue.push([
          `<b>${wasPend ? '✅ ĐÃ KHỚP LỆNH → ĐANG MỞ' : '📌 LỆNH MỞ MỚI'} · ${symMeta(sym).label}</b> ${metaLbl(o)}`,
          `${sideLbl(o.side)} · Entry <code>${fmtP(o.entry, sym)}</code> · SL <code>${fmtP(o.sl, sym)}</code>`,
          tpLine,
          `🕒 ${fmtTimeUtc7(o.time || now)}`
        ].join('\n'));
      }

      if (o.status === 'open' || o.status === 'win' || o.status === 'loss') {
        const h1 = Boolean(o.hitTp1 || (o.status === 'open' && o.tp1 != null && (isLong ? liveHi >= +o.tp1 : liveLo <= +o.tp1)));
        const h2 = Boolean(o.hitTp2 || (o.status === 'open' && o.tp2 != null && (isLong ? liveHi >= +o.tp2 : liveLo <= +o.tp2)));
        const h3 = Boolean(o.hitTp3 || (o.status === 'open' && o.tp3 != null && (isLong ? liveHi >= +o.tp3 : liveLo <= +o.tp3)));
        const hitSlLive = o.status === 'open' && o.sl != null && (isLong ? liveLo <= +o.sl : liveHi >= +o.sl);

        if (h1 && !st.tp1[id]) {
          st.tp1[id] = now;
          queue.push(`<b>🎯 ĐẠT TP1 · ${symMeta(sym).label}</b> ${metaLbl(o)}\n${sideLbl(o.side)} · E <code>${fmtP(o.entry, sym)}</code> → TP1 <code>${fmtP(o.tp1, sym)}</code>`);
        }
        if (h2 && !st.tp2[id]) {
          st.tp2[id] = now;
          queue.push(`<b>🎯 ĐẠT TP2 · ${symMeta(sym).label}</b> ${metaLbl(o)}\n${sideLbl(o.side)} · E <code>${fmtP(o.entry, sym)}</code> → TP2 <code>${fmtP(o.tp2, sym)}</code>`);
        }
        if (h3 && !st.tp3[id]) {
          st.tp3[id] = now;
          queue.push(`<b>🏆 ĐẠT TP3 · ${symMeta(sym).label}</b> ${metaLbl(o)}\n${sideLbl(o.side)} · E <code>${fmtP(o.entry, sym)}</code> → TP3 <code>${fmtP(o.tp3, sym)}</code>`);
        }
        if ((hitSlLive || o.status === 'loss') && !st.sl[id] && !st.closed[id]) {
          st.sl[id] = now;
          const delta = o.priceDelta != null ? `${o.priceDelta >= 0 ? '+' : ''}${Number(o.priceDelta).toFixed(dec)}` : `${(isLong ? (+o.sl - +o.entry) : (+o.entry - +o.sl)).toFixed(dec)}`;
          queue.push(`<b>🛑 CHẠM SL · ${symMeta(sym).label}</b> ${metaLbl(o)}\n${sideLbl(o.side)} · E <code>${fmtP(o.entry, sym)}</code> → SL <code>${fmtP(o.sl, sym)}</code> (<b>${delta} giá</b>)`);
        }
        if (o.earlyCut && (o.status === 'cancelled' || o.status === 'win' || o.status === 'loss') && !st.closed[id]) {
          st.closed[id] = now;
          const delta = o.priceDelta != null ? `${o.priceDelta >= 0 ? '+' : ''}${Number(o.priceDelta).toFixed(dec)} giá` : 'Lệnh chờ';
          queue.push(`<b>✂️ CẮT SỚM / ĐÓNG LỆNH · ${symMeta(sym).label}</b> ${metaLbl(o)}\n${sideLbl(o.side)} · E <code>${fmtP(o.entry, sym)}</code> → <code>${o.closePrice != null ? fmtP(o.closePrice, sym) : '—'}</code> (<b>${delta}</b>)\n<i>${o.closeReason || 'Có setup mới hơn phía sau'}</i>`);
        }
        if ((o.status === 'win' || o.status === 'loss') && !st.closed[id]) {
          st.closed[id] = now;
          if (o.status === 'win') {
            const delta = o.priceDelta != null ? `${o.priceDelta >= 0 ? '+' : ''}${Number(o.priceDelta).toFixed(dec)}` : '—';
            queue.push(`<b>💰 CHỐT LÃI (WIN) · ${symMeta(sym).label}</b> ${metaLbl(o)}\n${sideLbl(o.side)} · E <code>${fmtP(o.entry, sym)}</code> → <code>${o.closePrice != null ? fmtP(o.closePrice, sym) : '—'}</code> (<b>${delta} giá</b>)`);
          }
        }
      }
    }

    const trimObj = (obj) => {
      const ks = Object.keys(obj);
      if (ks.length > 250) ks.sort((a, b) => obj[a] - obj[b]).slice(0, ks.length - 250).forEach(k => delete obj[k]);
    };
    ['pending', 'opened', 'tp1', 'tp2', 'tp3', 'sl', 'closed'].forEach(k => trimObj(st[k]));
    storage.set('t49_tg_events_v106', st);

    queue.slice(0, 6).forEach((msg, idx) => {
      setTimeout(() => { try { sendTelegramMessage(msg); } catch (_) {} }, idx * 450);
    });
  }
  function initTelegramUI() {
    const chk = $('#tgEnabled'), tok = $('#tgBotToken'), cid = $('#tgChatId');
    const badge = $('#tgStatusBadge'), msgEl = $('#tgTestMsg');
    if (!chk || !tok || !cid) return;
    const cfg = getTgConfig();
    chk.checked = Boolean(cfg.enabled);
    tok.value = cfg.token || '';
    cid.value = cfg.chatId || '';
    const updBadge = (c) => {
      if (!badge) return;
      if (c.enabled && c.token && c.chatId) { badge.className = 'acc-pill high'; badge.textContent = 'Đang bật'; }
      else { badge.className = 'acc-pill low'; badge.textContent = 'Chưa bật'; }
    };
    updBadge(cfg);
    if ($('#btnSaveTg')) $('#btnSaveTg').addEventListener('click', () => {
      const next = { enabled: Boolean(chk.checked), token: tok.value.trim(), chatId: cid.value.trim() };
      saveTgConfig(next);
      updBadge(next);
      if (msgEl) msgEl.textContent = next.enabled ? '✅ Đã lưu & bật gửi Telegram tự động.' : 'Đã lưu cấu hình Telegram (đang tắt).';
      toast('Đã lưu cấu hình Telegram');
    });
    if ($('#btnTestTg')) $('#btnTestTg').addEventListener('click', async () => {
      const tmp = { enabled: true, token: tok.value.trim(), chatId: cid.value.trim() };
      if (msgEl) msgEl.textContent = '⏳ Đang gửi tin nhắn thử…';
      const r = await sendTelegramMessage(`<b>✅ XAUPRO GOLD-SMC V5.5</b>\nKết nối Telegram thành công!\n🕒 ${fmtTimeUtc7(Date.now())}`, tmp);
      if (msgEl) msgEl.textContent = r.ok ? '✅ Gửi thành công! Kiểm tra Telegram của bạn.' : `❌ Lỗi: ${r.error}`;
    });
  }

  
  // V5.6: Nến đảo chiều + Phân kỳ kép RSI & MACD + SL dưới đáy/trên đỉnh + TP vùng Fib >= 0.5 (tối thiểu $10 @ 0.005 lot)
  const BOT_MIN_PROFIT_USD = 10;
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
  function getFibRetracementTargets(sym, arr, i, isLong, entry, minUsd = BOT_MIN_PROFIT_USD) {
    const contract = symMeta(sym).contract || 1;
    const minDist = minUsd / Math.max(1e-9, BOT_FIXED_LOT * contract); // XAU: 20 giá | BTC: 2000 giá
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


  // V5.8: Xoá nến cuối tuần cho XAUUSD (PAXGUSDT) giống lịch giao dịch TradingView OANDA:XAUUSD
  // Đóng cửa từ Thứ 6 22:00 UTC -> Chủ Nhật 22:00 UTC (giữ nguyên 24/7 cho BTCUSDT)
  function isXauWeekendTs(ms) {
    const d = new Date(ms);
    const dow = d.getUTCDay(); // 0=CN, 5=T6, 6=T7
    const hr = d.getUTCHours();
    if (dow === 6) return true;
    if (dow === 5 && hr >= 22) return true;
    if (dow === 0 && hr < 22) return true;
    return false;
  }
  // V12.5: Bỏ qua nến cuối tuần, ngày lễ không giao dịch (25/12, 01/01 cả UTC & UTC+7) và nến chết/phẳng thanh khoản thấp
  function isXauHolidayOrFlatBar(b) {
    if (!b || !Number.isFinite(b.t)) return true;
    if (isXauWeekendTs(b.t)) return true;
    const dUtc = new Date(b.t);
    const moU = dUtc.getUTCMonth() + 1, dyU = dUtc.getUTCDate();
    if ((moU === 12 && dyU === 25) || (moU === 1 && dyU === 1)) return true;
    const dVn = new Date(b.t + 7 * 3600000);
    const moV = dVn.getUTCMonth() + 1, dyV = dVn.getUTCDate();
    if ((moV === 12 && dyV === 25) || (moV === 1 && dyV === 1)) return true;
    const h = Number(b.h), l = Number(b.l), o = Number(b.o), c = Number(b.c);
    if (!Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(o) || !Number.isFinite(c) || c <= 0) return true;
    const rng = h - l;
    const body = Math.abs(c - o);
    if (rng <= 0.00001) return true;
    if (rng <= c * 0.00035 && body <= c * 0.00015) return true;
    return false;
  }

  function stripWeekendBarsForXau(sym, arr) {
    if (sym !== 'PAXGUSDT' || !Array.isArray(arr)) return arr;
    return arr.filter(b => !isXauHolidayOrFlatBar(b));
  }

  const utc7DayKey = (ms) => {
    if (!ms) return '';
    const d = new Date(ms + 7 * 3600000);
    return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
  };
  // Checklist 10 bước: vẫn cho vào lệnh nếu đạt đủ các mục ngoại trừ mục 3, 5, 10 (index 2, 4, 9)
  const OPTIONAL_STEP10_IDX = new Set([2, 4, 9]);
  const isChecklist10CorePassed = (steps) => {
    if (!steps || steps.length < 10) return false;
    return steps.every((s, idx) => OPTIONAL_STEP10_IDX.has(idx) || Boolean(s.ok));
  };
  const toast = (msg) => {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 2400);
  };
  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('Đã sao chép Entry / SL / TP'); } catch { toast('Không thể sao chép tự động'); }
    document.body.removeChild(ta);
  }
  const uid = () => Math.random().toString(36).slice(2, 9);

  function getActiveCandles() {
    const arr = state.candles[keyOf()] || [];
    if (state.replay.active && state.replay.idx > 10 && state.replay.idx <= arr.length) {
      return arr.slice(0, state.replay.idx);
    }
    return arr;
  }

  function getDraws(sym = state.sym) {
    if (!state.drawings[sym]) state.drawings[sym] = [];
    return state.drawings[sym];
  }
  function saveDraws() {
    storage.set('t49_drawings', state.drawings);
    const n = getDraws().length;
    const b = $('#drawCount');
    b.textContent = n;
    b.classList.toggle('show', n > 0);
  }
  function pushUndo(sym = state.sym) {
    if (!state.undoStack[sym]) state.undoStack[sym] = [];
    state.undoStack[sym].push(JSON.stringify(getDraws(sym)));
    if (state.undoStack[sym].length > 35) state.undoStack[sym].shift();
    state.redoStack[sym] = [];
  }

  // ==================== TRADINGVIEW WIDGET (EXNESS) ====================
  const TV_TF = { '1m': '1', '3m': '3', '5m': '5', '15m': '15', '30m': '30', '1h': '60', '2h': '120', '4h': '240', '6h': '360', '8h': '480', '12h': '720', '1d': 'D', '3d': '3D', '1w': 'W', '1M': 'M' };
  let tvScriptState = 'idle'; // idle | loading | ready | error

  function ensureTvScript(cb) {
    if (window.TradingView && window.TradingView.widget) { tvScriptState = 'ready'; cb(true); return; }
    if (tvScriptState === 'error') { cb(false); return; }
    if (tvScriptState === 'loading') { setTimeout(() => ensureTvScript(cb), 250); return; }
    tvScriptState = 'loading';
    const sc = document.createElement('script');
    sc.src = 'https://s3.tradingview.com/tv.js';
    sc.async = true;
    sc.onload = () => { tvScriptState = 'ready'; cb(true); };
    sc.onerror = () => { tvScriptState = 'error'; cb(false); };
    document.head.appendChild(sc);
  }

  function currentTvSymbol() {
    const m = symMeta();
    return m.tvPrimary;
  }

  function updateModeUI() {
    const isTv = state.chartMode === 'tv';
    $('#app').classList.toggle('tv-mode', isTv);
    $('#tvContainer').classList.toggle('show', isTv);
    $('#btnModeTV').classList.toggle('active', isTv);
    $('#btnModeCanvas').classList.toggle('active', !isTv);
    if ($('#btnFeedPrimary')) $('#btnFeedPrimary').classList.toggle('active', true);
    if ($('#btnFeedAlt')) $('#btnFeedAlt').classList.toggle('active', false);
    $('#tvSymReadout').textContent = `${currentTvSymbol()} · ${TF_LBL[state.tf]} · Target TP1/TP2 BSL/SSL`;
  }

  function renderTradingView() {
    updateModeUI();
    if (state.chartMode !== 'tv') return;
    const box = $('#tvWidgetBox');
    box.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--text-2);font-size:13px">Đang tải biểu đồ TradingView (' + currentTvSymbol() + ')...</div>';
    ensureTvScript((ok) => {
      if (state.chartMode !== 'tv') return;
      if (!ok || !(window.TradingView && window.TradingView.widget)) {
        box.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;height:100%;padding:20px;text-align:center;color:var(--text-2)">
          <b style="color:var(--text)">Không tải được TradingView Widget trong môi trường này</b>
          <span>Nhấn nút bên dưới để mở biểu đồ SMC Canvas (có đầy đủ công cụ vẽ FVG, Fibo OTE, Kế hoạch lệnh).</span>
          <button class="btn-primary" id="btnFallbackCanvas">Chuyển sang SMC Canvas</button>
        </div>`;
        const fb = $('#btnFallbackCanvas');
        if (fb) fb.addEventListener('click', () => setChartMode('canvas'));
        return;
      }
      box.innerHTML = '';
      const wid = 'tv_w_' + Date.now();
      const holder = document.createElement('div');
      holder.id = wid;
      holder.style.width = '100%';
      holder.style.height = '100%';
      box.appendChild(holder);
      const tvTheme = state.theme === 'light' ? 'light' : 'dark';
      try {
        new window.TradingView.widget({
          autosize: true,
          symbol: currentTvSymbol(),
          interval: TV_TF[state.tf] || '60',
          timezone: 'Asia/Ho_Chi_Minh',
          theme: tvTheme,
          style: '1',
          locale: 'vi_VN',
          toolbar_bg: state.theme === 'light' ? '#f2f5f4' : '#132128',
          enable_publishing: false,
          allow_symbol_change: true,
          hide_side_toolbar: false,
          withdateranges: true,
          details: false,
          container_id: wid
        });
      } catch {
        toast('Không khởi tạo được TradingView Widget');
      }
    });
  }

  function setChartMode(mode) {
    state.chartMode = mode;
    storage.set('t49_mode_v33', mode);
    updateModeUI();
    if (mode === 'tv') renderTradingView();
    else setTimeout(renderChart, 40);
  }

  // ==================== THEME ====================
  function applyTheme(t) {
    state.theme = THEMES.includes(t) ? t : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    storage.set('t49_theme', state.theme);
    const map = { light: ['☀️', 'Light'], dark: ['🌙', 'Dark'], oled: ['⚫', 'OLED'] };
    $('#themeLabel').textContent = map[state.theme][1];
    $('#btnTheme').firstChild.textContent = map[state.theme][0] + ' ';
    renderChart();
    if (state.chartMode === 'tv') renderTradingView();
  }

  // ==================== DATA FETCHING & FALLBACK ====================
  function makeMockCandles(sym, tf, count = 1000) {
    const m = symMeta(sym);
    const step = TF_MS[tf] || 3600000;
    const scale = Math.sqrt(step / 3600000);
    const seed = sym.charCodeAt(0) * 131 + tf.charCodeAt(0) * 37;
    let rng = seed % 2147483647;
    const rand = () => { rng = (rng * 16807) % 2147483647; return (rng - 1) / 2147483646; };

    const now = Math.floor(Date.now() / step) * step;
    let p = m.base * (0.96 + rand() * 0.04);
    const out = [];
    for (let i = count - 1; i >= 0; i--) {
      const t = now - i * step;
      const drift = Math.sin((count - i) / 16) * m.vol * 0.22 * scale + (rand() - 0.485) * m.vol * scale;
      const o = p;
      const c = Math.max(m.base * 0.65, o + drift);
      const wickUp = rand() * m.vol * 0.45 * scale;
      const wickDn = rand() * m.vol * 0.45 * scale;
      const h = Math.max(o, c) + wickUp;
      const l = Math.min(o, c) - wickDn;
      const v = Math.round((80 + rand() * 420) * (1 + Math.abs(c - o) / (m.vol * scale + 0.01)));
      out.push({ t, o, h, l, c, v });
      p = c;
    }
    return out;
  }

  function build45mFrom15m(m15) {
    if (!Array.isArray(m15) || m15.length < 3) return [];
    const out = [];
    for (let i = 0; i + 2 < m15.length; i += 3) {
      const g = m15.slice(i, i + 3);
      out.push({
        t: g[0].t,
        o: g[0].o,
        h: Math.max(g[0].h, g[1].h, g[2].h),
        l: Math.min(g[0].l, g[1].l, g[2].l),
        c: g[2].c,
        v: g[0].v + g[1].v + g[2].v
      });
    }
    return out;
  }

  const TD_TF = {
    '1m': '1min', '3m': '1min', '5m': '5min', '15m': '15min', '30m': '30min', '45m': '45min',
    '1h': '1h', '2h': '2h', '4h': '4h', '6h': '4h', '8h': '8h', '12h': '1day',
    '1d': '1day', '3d': '1day', '1w': '1week', '1M': '1month'
  };
  const OANDA_TF = {
    '1m': 'M1', '3m': 'M1', '5m': 'M5', '15m': 'M15', '30m': 'M30', '45m': 'M15',
    '1h': 'H1', '2h': 'H2', '4h': 'H4', '6h': 'H6', '8h': 'H8', '12h': 'H12',
    '1d': 'D', '3d': 'D', '1w': 'W', '1M': 'M'
  };

  // V5.9: Cache Twelve Data vào bộ nhớ + localStorage và gộp request trùng để tránh vượt quota 8 req/phút
  const _TD_LS_KEY = 't49_td_cache_v59';
  const _tdCache = (() => {
    try { return storage.get(_TD_LS_KEY, {}) || {}; } catch { return {}; }
  })();
  const _tdInflight = {};
  function _tdTtlMs(tf) {
    if (tf === '1m' || tf === '3m' || tf === '5m') return 120000;
    if (tf === '15m' || tf === '30m' || tf === '45m') return 180000;
    if (tf === '1h' || tf === '2h') return 600000;
    return 1800000; // 4h / 1d / 1w
  }
  function _saveTdCache() {
    try {
      const compact = {};
      for (const [iv, entry] of Object.entries(_tdCache)) {
        if (entry && Array.isArray(entry.data) && entry.data.length >= 30) {
          compact[iv] = { ts: entry.ts, data: entry.data.slice(-1000) };
        }
      }
      storage.set(_TD_LS_KEY, compact);
    } catch {}
  }
  // V8.8 P0: Data Integrity (stale detection) & Unified Closed Candle Engine
  // V10.5 Audit: Một hàm duy nhất kiểm tra giờ cấm 01:00–06:59 UTC+7 cho cả backfill và live
  function isDeadHourUtc7(tsMs) {
    return false; // V196: Đã tắt hoàn toàn lọc giờ chết 01:00–06:59 UTC+7 cho toàn bộ phương pháp
    if (!Number.isFinite(tsMs)) return false;
    const hrUtc7 = new Date(tsMs + 7 * 3600 * 1000).getUTCHours();
    return hrUtc7 >= 1 && hrUtc7 < 7;
  }

  // =========================================================================
  // V12.6 SIGNAL ACCURACY & DATA INTEGRITY CORE (Audit Report P0 / P1 / P2)
  // =========================================================================
  // P0 (1.2): Bảng mapping setup/timeframe DUY NHẤT (loại bỏ mapping H2 khỏi luồng active)
  const SETUP_TF_MAP = {
    h4:      { id: 'h4',      label: 'H4/M15',               entryTf: '15m', atrTf: '4h', htfTf: '4h', active: true },
    m5_h1:   { id: 'm5_h1',   label: 'H1/M5',                entryTf: '5m',  atrTf: '1h', htfTf: '1h', active: true },
    h1:      { id: 'h1',      label: 'H1/M15',               entryTf: '15m', atrTf: '1h', htfTf: '1h', active: true },
    mtf_div: { id: 'mtf_div', label: 'M15·M30·1H·4H PK kép', entryTf: '15m', atrTf: '1h', htfTf: '4h', active: true },
    h1_div:  { id: 'h1_div',  label: 'M15·M30·1H·4H PK kép', entryTf: '15m', atrTf: '1h', htfTf: '4h', active: true },
    smc:     { id: 'smc',     label: 'SMC',                  entryTf: '15m', atrTf: '1h', htfTf: '4h', active: true },
    smc_m15: { id: 'smc_m15', label: 'SMC M15',              entryTf: '15m', atrTf: '1h', htfTf: '4h', active: true },
    fib_ext: { id: 'fib_ext', label: 'Fib Ext (M15·H1·H4)',  entryTf: '15m', atrTf: '1h', htfTf: '4h', active: true },
    fvg_h1:  { id: 'fvg_h1',  label: 'FVG H1 (Đã gỡ)',       entryTf: '1h',  atrTf: '1h', htfTf: '4h', active: false },
    fib_ote: { id: 'fib_ote', label: 'Fibonacci OTE (0.618–0.786)', entryTf: '15m', atrTf: '1h', htfTf: '4h', active: true },
    ai_auto: { id: 'ai_auto', label: 'AI (Gemini Auto)',            entryTf: '15m', atrTf: '1h', htfTf: '4h', active: true }
  };

  function getSetupTfSpec(setupId) {
    return SETUP_TF_MAP[String(setupId || 'h4').toLowerCase()] || SETUP_TF_MAP.h4;
  }

  // P1 (1.4): Hard gate validation tách bạch hoàn toàn khỏi soft score
  function validateSignalHardGatesV126(sig) {
    const reasons = [];
    if (!sig || typeof sig !== 'object') {
      return { status: 'reject', reasons: ['INVALID_OBJECT'], tier: 'reference' };
    }
    const side = String(sig.side || '').toLowerCase();
    if (side !== 'long' && side !== 'short') reasons.push('INVALID_SIDE');
    const entry = Number(sig.plannedEntry ?? sig.entry);
    const sl = Number(sig.sl);
    const tp1 = Number(sig.tp1);
    if (!Number.isFinite(entry) || entry <= 0) reasons.push('INVALID_ENTRY');
    if (!Number.isFinite(sl) || sl <= 0) reasons.push('INVALID_SL');
    if (!Number.isFinite(tp1) || tp1 <= 0) reasons.push('INVALID_TP1');
    if (Number.isFinite(entry) && Number.isFinite(sl) && Number.isFinite(tp1) && entry > 0) {
      if (side === 'long') {
        if (!(sl < entry)) reasons.push('SL_NOT_BELOW_ENTRY');
        if (!(tp1 > entry)) reasons.push('TP1_NOT_ABOVE_ENTRY');
      } else if (side === 'short') {
        if (!(sl > entry)) reasons.push('SL_NOT_ABOVE_ENTRY');
        if (!(tp1 < entry)) reasons.push('TP1_NOT_BELOW_ENTRY');
      }
      if (Math.abs(entry - sl) < 1e-8) reasons.push('ZERO_RISK');
    }
    if (typeof isSignalPriceSane === 'function' && !isSignalPriceSane(sig)) {
      reasons.push('PRICE_SANITY_FAIL');
    }
    if (reasons.length) {
      return { status: 'reject', reasons, tier: 'reference' };
    }
    // Phân tầng hiển thị rõ ràng mà không làm mất chế độ xem đối chiếu SMC V194
    const htfWarn = Boolean(sig.counterHtf || sig.htfOpposite || (sig.smcFitScore != null && Number(sig.smcFitScore) < 60));
    const st = String(sig.status || '').toLowerCase();
    if (st === 'pending') {
      return { status: 'wait', reasons: htfWarn ? ['LOW_FIT_OR_COUNTER_HTF'] : [], tier: htfWarn ? 'watch' : 'eligible' };
    }
    return { status: 'pass', reasons: htfWarn ? ['LOW_FIT_OR_COUNTER_HTF'] : [], tier: htfWarn ? 'watch' : 'eligible' };
  }

  // P0 (1.3): Chuẩn hóa schema & tạo canonicalTradeId duy nhất (bảo toàn re-entry hợp lệ)
  function normalizeCanonicalSignalV126(s, fallbackSource = 'unknown', symFallback = 'PAXGUSDT') {
    if (!s || typeof s !== 'object') return null;
    const sym = s.sym || symFallback;
    const side = String(s.side || '').toLowerCase() === 'short' ? 'short' : 'long';
    const rawSetup = String(s.setup || s.setupId || fallbackSource || 'h4').toLowerCase();
    const spec = getSetupTfSpec(rawSetup);
    const setupId = rawSetup === 'h1_div' ? 'mtf_div' : rawSetup;
    const signalTime = Number(s.signalTime || s.time || s.openTime || s.barT || 0);
    const fillTime = s.fillTime != null ? Number(s.fillTime) : (s.status === 'open' || s.status === 'win' || s.status === 'loss' ? signalTime : null);
    const signalEntry = Number(s.signalEntry ?? s.entry);
    const plannedEntry = Number(s.plannedEntry ?? s.entry);
    const actualEntry = s.actualEntry != null ? Number(s.actualEntry) : (fillTime != null ? plannedEntry : null);
    const reEntrySeq = s.reEntryId || s.reEntrySeq || '';
    const waveId = s.waveId || s.waveKey || `${setupId}_${side}_${Math.floor(signalTime / 900000)}`;
    const entryBucket = Number.isFinite(plannedEntry) ? Math.round(plannedEntry * 100) : 0;
    const canonicalTradeId = s.canonicalTradeId || (
      s.id
        ? `${sym}::${setupId}::${s.id}${reEntrySeq ? '::re' + reEntrySeq : ''}`
        : `${sym}::${setupId}::${side}::${waveId}::${entryBucket}${reEntrySeq ? '::re' + reEntrySeq : ''}`
    );
    const gate = validateSignalHardGatesV126({ ...s, sym, side, plannedEntry, entry: plannedEntry });
    return {
      ...s,
      sym,
      side,
      setupId,
      setup: s.setup || setupId,
      source: s.source || s.srcSetupLbl || fallbackSource || spec.label,
      srcSetupLbl: s.srcSetupLbl || fallbackSource || spec.label,
      entryTf: s.entryTf || spec.entryTf,
      atrTf: s.atrTf || spec.atrTf,
      waveId,
      canonicalTradeId,
      signalEntry,
      plannedEntry,
      actualEntry,
      signalTime,
      fillTime,
      closeTime: s.closeTime != null ? Number(s.closeTime) : null,
      closeReason: s.closeReason || s.cancelReason || '',
      ambiguousBar: Boolean(s.ambiguousBar || String(s.closeReason || '').includes('AMBIGUOUS_BAR')),
      validationStatus: gate.status,
      rejectReasons: gate.reasons,
      tier: gate.tier
    };
  }

  const _LIFECYCLE_RANK_V126 = { win: 5, loss: 5, open: 4, pending: 3, cancelled: 2, expired: 1 };

  // P0 (1.3): Engine dedup dùng chung cho Bảng tín hiệu, Lịch sử, Thống kê & Telegram
  function dedupCanonicalSignalsV126(rawList, symFallback = 'PAXGUSDT') {
    const byId = new Map();
    const byExactRawId = new Map();
    let duplicateCount = 0;
    const duplicates = [];

    for (const item of (Array.isArray(rawList) ? rawList : [])) {
      const n = normalizeCanonicalSignalV126(item, item?.srcSetupLbl || item?.setup || 'unknown', symFallback);
      if (!n) continue;
      // Bỏ qua nguồn FVG H1 đã gỡ
      if (n.setupId === 'fvg_h1' && !SETUP_TF_MAP.fvg_h1.active) continue;

      const rawKey = n.id ? `${n.sym}::raw::${n.id}${n.reEntryId || n.reEntrySeq ? '::re' + (n.reEntryId || n.reEntrySeq) : ''}` : null;
      const existing = byId.get(n.canonicalTradeId) || (rawKey ? byExactRawId.get(rawKey) : null);
      if (existing) {
        duplicateCount++;
        const rNew = _LIFECYCLE_RANK_V126[String(n.status || '').toLowerCase()] || 0;
        const rOld = _LIFECYCLE_RANK_V126[String(existing.status || '').toLowerCase()] || 0;
        if (rNew > rOld) {
          duplicates.push({ dropped: existing.canonicalTradeId, kept: n.canonicalTradeId, reason: 'LIFECYCLE_UPGRADE' });
          byId.set(n.canonicalTradeId, n);
          if (rawKey) byExactRawId.set(rawKey, n);
        } else {
          duplicates.push({ dropped: n.canonicalTradeId, kept: existing.canonicalTradeId, reason: 'CANONICAL_DUPLICATE' });
        }
        continue;
      }
      byId.set(n.canonicalTradeId, n);
      if (rawKey) byExactRawId.set(rawKey, n);
    }
    const list = Array.from(byId.values()).sort((a, b) => (b.signalTime || b.time || 0) - (a.signalTime || a.time || 0));
    return { list, duplicateCount, duplicates };
  }

  // P2 (3): Thống kê chuẩn xác (WR, PF, Expectancy R, Max Drawdown theo equity curve, phân rã setup/side)
  function computeCanonicalStatsV126(signals, contract = 1, lot = 0.005) {
    const qty = contract * lot;
    const dedup = dedupCanonicalSignalsV126(signals);
    const list = dedup.list;
    const closed = list
      .filter(x => x.status === 'win' || x.status === 'loss')
      .sort((a, b) => (a.closeTime || a.signalTime || 0) - (b.closeTime || b.signalTime || 0));

    let wins = 0, losses = 0, grossWin = 0, grossLoss = 0, sumR = 0, rCount = 0;
    let equity = 0, peak = 0, maxDrawdownUsd = 0;
    const bySetup = {};
    const bySide = { long: { w: 0, l: 0, pnlUsd: 0 }, short: { w: 0, l: 0, pnlUsd: 0 } };

    for (const s of closed) {
      const entry = Number(s.actualEntry ?? s.plannedEntry ?? s.entry);
      const sl = Number(s.sl);
      const cp = Number(s.closePrice != null ? s.closePrice : (s.status === 'win' ? s.tp1 : s.sl));
      const pts = s.priceDelta != null ? Number(s.priceDelta) : (s.side === 'long' ? cp - entry : entry - cp);
      const usd = (Number.isFinite(pts) ? pts : 0) * qty;
      const riskPts = Math.abs(entry - sl);
      const rVal = riskPts > 1e-8 && Number.isFinite(pts) ? pts / riskPts : null;

      if (s.status === 'win') { wins++; grossWin += Math.max(0, usd); }
      else { losses++; grossLoss += Math.abs(Math.min(0, usd)); }
      if (rVal != null) { sumR += rVal; rCount++; }

      equity += usd;
      if (equity > peak) peak = equity;
      const dd = peak - equity;
      if (dd > maxDrawdownUsd) maxDrawdownUsd = dd;

      const sk = s.setupId || 'other';
      if (!bySetup[sk]) bySetup[sk] = { w: 0, l: 0, pnlUsd: 0 };
      if (s.status === 'win') bySetup[sk].w++; else bySetup[sk].l++;
      bySetup[sk].pnlUsd += usd;

      const sd = s.side === 'short' ? 'short' : 'long';
      if (s.status === 'win') bySide[sd].w++; else bySide[sd].l++;
      bySide[sd].pnlUsd += usd;
    }

    const totalClosed = wins + losses;
    const winRate = totalClosed ? (wins / totalClosed) * 100 : 0;
    const profitFactor = grossLoss > 1e-8 ? grossWin / grossLoss : (grossWin > 0 ? Infinity : 0);
    const expectancyR = rCount ? sumR / rCount : 0;

    return {
      wins, losses, totalClosed, winRate, profitFactor, expectancyR,
      grossWin, grossLoss, closedPnlUsd: grossWin - grossLoss, maxDrawdownUsd,
      openCount: list.filter(x => x.status === 'open').length,
      pendingCount: list.filter(x => x.status === 'pending').length,
      cancelledCount: list.filter(x => x.status === 'cancelled' || x.status === 'expired').length,
      ambiguousCount: list.filter(x => x.ambiguousBar).length,
      rejectedCount: list.filter(x => x.validationStatus === 'reject').length,
      duplicateCount: dedup.duplicateCount,
      bySetup, bySide
    };
  }
  window.XAUPRO_V126 = { SETUP_TF_MAP, validateSignalHardGatesV126, normalizeCanonicalSignalV126, dedupCanonicalSignalsV126, computeCanonicalStatsV126 };

  const _TF_MS_V88 = { '1m': 60000, '3m': 180000, '5m': 300000, '15m': 900000, '30m': 1800000, '45m': 2700000, '1h': 3600000, '2h': 7200000, '4h': 14400000, '6h': 21600000, '8h': 28800000, '12h': 43200000, '1d': 86400000 };
  // V10.0 P0: Chuẩn hóa duy nhất nến đóng + kiểm tra toàn vẹn OHLCV
  function getClosedCandlesStrict(arr, tf = '15m', nowTs = Date.now()) {
    const stepMs = _TF_MS_V88[tf];
    if (!Array.isArray(arr) || !arr.length) {
      return { candles: [], lastClosedAt: null, status: 'DATA_UNAVAILABLE', reason: 'EMPTY_ARRAY', invalidCount: 0, duplicateCount: 0, gapCount: 0 };
    }
    if (!stepMs || !Number.isFinite(nowTs)) {
      return { candles: [], lastClosedAt: null, status: 'UNKNOWN_CANDLE_STATE', reason: 'INVALID_TIMEFRAME_OR_CLOCK', invalidCount: 0, duplicateCount: 0, gapCount: 0 };
    }
    const byTs = new Map();
    let invalidCount = 0;
    let duplicateCount = 0;
    for (const b of arr) {
      if (!b || !Number.isFinite(b.t) || !Number.isFinite(b.o) || !Number.isFinite(b.h) || !Number.isFinite(b.l) || !Number.isFinite(b.c)) {
        invalidCount++; continue;
      }
      if (b.h < Math.max(b.o, b.c, b.l) || b.l > Math.min(b.o, b.c, b.h)) {
        invalidCount++; continue;
      }
      if (b.v != null && (!Number.isFinite(b.v) || b.v < 0)) {
        invalidCount++; continue;
      }
      if (typeof isXauHolidayOrFlatBar === 'function' && isXauHolidayOrFlatBar(b)) {
        continue;
      }
      if (byTs.has(b.t)) duplicateCount++;
      byTs.set(b.t, b);
    }
    const sorted = [...byTs.values()].sort((a, b) => a.t - b.t);
    if (!sorted.length) {
      return { candles: [], lastClosedAt: null, status: 'OHLC_INVALID', reason: 'NO_VALID_OHLC_BARS', invalidCount, duplicateCount, gapCount: 0 };
    }
    // Chỉ giữ nến ĐÃ ĐÓNG (t + stepMs <= nowTs), tuyệt đối không giữ nến đang chạy
    const closed = sorted.filter(b => (b.t + stepMs) <= nowTs);
    let gapCount = 0;
    for (let i = 1; i < closed.length; i++) {
      if (closed[i].t - closed[i - 1].t > stepMs * 1.5) gapCount++;
    }
    if (!closed.length) {
      return { candles: [], lastClosedAt: null, status: 'UNKNOWN_CANDLE_STATE', reason: 'NO_CLOSED_BAR_YET', invalidCount, duplicateCount, gapCount };
    }
    return {
      candles: closed,
      lastClosedAt: closed[closed.length - 1].t,
      status: 'OK',
      reason: 'VALIDATED',
      invalidCount,
      duplicateCount,
      gapCount
    };
  }
  function getClosedCandles(arr, tf = '15m', nowTs = Date.now()) {
    return getClosedCandlesStrict(arr, tf, nowTs).candles;
  }
  // V10.0 P0: Hard filter gate cho feed health & các timeframe bắt buộc
  function checkV10DataGate(sym = 'PAXGUSDT', requiredTfs = ['15m', '1h', '4h'], nowTs = Date.now()) {
    const tfStatus = {};
    let ok = true;
    const reasons = [];
    for (const tf of requiredTfs) {
      const raw = (state.candles && state.candles[keyOf(sym, tf)]) || [];
      const res = getClosedCandlesStrict(raw, tf, nowTs);
      tfStatus[tf] = { status: res.status, reason: res.reason, count: res.candles.length, lastClosedAt: res.lastClosedAt, invalidCount: res.invalidCount, gapCount: res.gapCount };
      if (res.status !== 'OK' || res.candles.length < 15) {
        ok = false;
        reasons.push(`${tf}:${res.status}`);
      }
    }
    const feed = (sym === 'PAXGUSDT' && typeof getXauFeedHealth === 'function')
      ? getXauFeedHealth('15m')
      : { stale: false, status: 'OK', lastSuccessfulFetch: null };
    if (feed.stale) {
      ok = false;
      reasons.push(`feed:${feed.status || 'STALE'}`);
    }
    return {
      ok,
      status: ok ? 'OK' : (feed.stale ? 'STALE_DATA' : 'DATA_UNAVAILABLE'),
      reason: reasons.length ? reasons.join(', ') : 'ALL_OK',
      feedHealth: feed,
      tfStatus
    };
  }
  // V10.0 P1: Decision Trace chuẩn hóa (không lưu API key)
  function buildV10DecisionTrace({ setupId, symbol, timeframe, candleIds, biasSnapshot, poiIds, structureEvents, filters, score, decision, createdAt }) {
    return {
      version: 'V10.0',
      setupId: setupId || 'unknown',
      symbol: symbol || 'XAUUSD',
      timeframe: timeframe || '15m',
      candleIds: Array.isArray(candleIds) ? candleIds : [],
      biasSnapshot: biasSnapshot || {},
      poiIds: Array.isArray(poiIds) ? poiIds : [],
      structureEvents: Array.isArray(structureEvents) ? structureEvents : [],
      filters: Array.isArray(filters) ? filters : [],
      score: Number.isFinite(score) ? score : null,
      decision: decision || 'REJECTED',
      createdAt: createdAt || Date.now()
    };
  }
  // V10.0 P1: Thống kê chuẩn tách biệt Signal vs Filled Trade và Ambiguous Bar
  function computeV10AuditStats(list) {
    const arr = Array.isArray(list) ? list : [];
    const filled = arr.filter(x => x && (x.status === 'win' || x.status === 'loss' || x.status === 'breakeven' || x.status === 'open'));
    const ambiguous = arr.filter(x => x && (x.ambiguousBar || x.lossCause === 'AMBIGUOUS_BAR' || (typeof x.closeReason === 'string' && x.closeReason.includes('AMBIGUOUS'))));
    const wins = filled.filter(x => x.status === 'win' && !x.ambiguousBar);
    const losses = filled.filter(x => x.status === 'loss' && !x.ambiguousBar);
    const closedDef = wins.length + losses.length;
    const winRate = closedDef > 0 ? +((wins.length / closedDef) * 100).toFixed(1) : null;
    const rVals = filled
      .filter(x => (x.status === 'win' || x.status === 'loss') && !x.ambiguousBar)
      .map(x => Number.isFinite(x.realizedR) ? x.realizedR : (x.status === 'win' ? (Number(x.rr1 || x.rr || 1.5)) : -1));
    const posR = rVals.filter(r => r > 0).reduce((a, b) => a + b, 0);
    const negR = Math.abs(rVals.filter(r => r < 0).reduce((a, b) => a + b, 0));
    const profitFactor = negR > 0 ? +(posR / negR).toFixed(2) : (posR > 0 ? 99 : 0);
    const expectancyR = rVals.length > 0 ? +(rVals.reduce((a, b) => a + b, 0) / rVals.length).toFixed(2) : 0;
    let eq = 0, peak = 0, maxDdR = 0;
    for (const r of rVals) {
      eq += r;
      if (eq > peak) peak = eq;
      const dd = peak - eq;
      if (dd > maxDdR) maxDdR = dd;
    }
    return {
      signalCount: arr.length,
      filledTradeCount: filled.length,
      wins: wins.length,
      losses: losses.length,
      closedDefinite: closedDef,
      ambiguousCount: ambiguous.length,
      pendingCount: arr.filter(x => x && x.status === 'pending').length,
      winRate,
      profitFactor,
      expectancyR,
      maxDrawdownR: +maxDdR.toFixed(2)
    };
  }
  // V10.0: Nhật ký kiểm toán append-only (lưu trên bộ nhớ phiên)
  window._v10AuditLog = window._v10AuditLog || [];
  function appendV10AuditEvent(ev) {
    if (!ev) return;
    window._v10AuditLog.push({
      event_id: `ev_${Date.now()}_${window._v10AuditLog.length + 1}`,
      timestamp: Date.now(),
      ...ev
    });
    if (window._v10AuditLog.length > 500) window._v10AuditLog.splice(0, window._v10AuditLog.length - 500);
  }
  function getXauFeedHealth(tf = '15m', maxAgeMs = 30 * 60000) {
    const k = keyOf('PAXGUSDT', tf);
    const lastOk = state.lastSuccessfulFetch?.[k] || 0;
    const lastBarT = state.candleLastTimestamp?.[k] || 0;
    const ageMs = lastOk ? (Date.now() - lastOk) : Infinity;
    const stale = Boolean(state.feedStale?.[k] || !lastOk || ageMs > maxAgeMs);
    return { stale, status: stale ? (lastOk ? 'STALE/DELAYED' : 'NO_DATA') : 'FRESH', lastSuccessfulFetch: lastOk || null, candleLastTimestamp: lastBarT || null, staleAgeSec: Number.isFinite(ageMs) ? Math.round(ageMs / 1000) : null };
  }

  async function fetchTwelveDataXau(tf, limit = 500) {
    const key = (state.xauFeed?.apiKey || '').trim();
    if (!key) { state.xauFeedLastErr = 'Chưa nhập API Key'; return null; }
    const interval = TD_TF[tf] || '1h';
    const ttlMs = _tdTtlMs(tf);
    const cached = _tdCache[interval];
    if (cached && (Date.now() - cached.ts) < ttlMs && cached.data?.length >= 30) {
      state.xauFeedLastErr = '';
      return cached.data;
    }
    if (_tdInflight[interval]) return _tdInflight[interval];
    const outSize = Math.min(5000, Math.max(50, limit));
    _tdInflight[interval] = (async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      try {
        const url = `https://api.twelvedata.com/time_series?symbol=XAU/USD&interval=${encodeURIComponent(interval)}&outputsize=${outSize}&timezone=UTC&apikey=${encodeURIComponent(key)}`;
        const res = await fetch(url, { signal: ctrl.signal });
        clearTimeout(timer);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (!data || data.status === 'error' || !Array.isArray(data.values) || data.values.length < 30) {
          throw new Error(data?.message || 'Dữ liệu Twelve Data không hợp lệ');
        }
        const byTs = new Map();
        for (const r of data.values) {
          const dt = String(r.datetime || '').replace(' ', 'T');
          const ts = new Date(dt.endsWith('Z') ? dt : (dt.length <= 10 ? dt + 'T00:00:00Z' : dt + 'Z')).getTime();
          const o = +r.open, h = +r.high, l = +r.low, c = +r.close;
          const vRaw = +r.volume;
          const v = (Number.isFinite(vRaw) && vRaw >= 0) ? vRaw : 1;
          if (!Number.isFinite(ts) || !Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) continue;
          if (l <= 0 || h < l || h < Math.max(o, c) || l > Math.min(o, c)) continue;
          byTs.set(ts, { t: ts, o, h, l, c, v });
        }
        const arr = Array.from(byTs.values()).sort((a, b) => a.t - b.t);
        if (arr.length >= 30) {
          _tdCache[interval] = { ts: Date.now(), data: arr };
          _saveTdCache();
          state.xauFeedLastErr = '';
          return arr;
        }
        throw new Error('Không đủ nến (< 30)');
      } catch (err) {
        clearTimeout(timer);
        state.xauFeedLastErr = err?.message || 'Lỗi kết nối Twelve Data';
        // Nếu còn cache Twelve Data cũ, giữ nguyên cache Twelve Data thay vì trộn PAXGUSDT
        if (cached && Array.isArray(cached.data) && cached.data.length >= 30) {
          return cached.data;
        }
        return null;
      } finally {
        delete _tdInflight[interval];
      }
    })();
    return _tdInflight[interval];
  }

  async function testExnessBridgeConnection() {
    const msgEl = $('#xauFeedTestMsg');
    if (!msgEl) return;
    const rawUrl = ($('#exnessBridgeUrl')?.value || state.xauFeed?.exness?.bridgeUrl || '').trim();
    if (!rawUrl) {
      msgEl.innerHTML = '<span class="down">⚠ Vui lòng nhập Bridge WebSocket URL (vd: ws://localhost:8787).</span>';
      return;
    }
    const httpUrl = rawUrl.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://').replace(/\/+$/, '') + '/health';
    msgEl.innerHTML = '⏳ Đang kiểm tra Exness Bridge...';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(httpUrl, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const d = await res.json();
      const exState = d.exnessState || 'idle';
      const lastPrice = Number.isFinite(+d.lastPrice) && +d.lastPrice > 0 ? ` · Giá gần nhất: <b>${(+d.lastPrice).toFixed(2)}</b>` : '';
      const envNote = d.hasEnvCreds ? ' (đã có key trong .env)' : ' (dùng key tự điền trên web)';
      msgEl.innerHTML = `<span class="up">✓ Bridge hoạt động · trạng thái Exness: <b>${exState}</b>${envNote}${lastPrice}</span>`;
    } catch (e) {
      clearTimeout(timer);
      msgEl.innerHTML = `<span class="down">✕ Không kết nối được Bridge (${httpUrl}): ${e?.message || 'Lỗi mạng/chưa bật server'}</span>`;
    }
  }

  async function testXauFeedConnection() {
    const prov = ($('#xauFeedProvider')?.value || state.xauFeed?.provider || 'twelvedata');
    if (prov === 'exness') return testExnessBridgeConnection();
    const msgEl = $('#xauFeedTestMsg');
    const key = ($('#xauApiKey')?.value || state.xauFeed?.apiKey || '').trim();
    if (!msgEl) return;
    if (!key) {
      msgEl.innerHTML = '<span class="down">⚠ Vui lòng dán API Key Twelve Data trước khi kiểm tra.</span>';
      return;
    }
    msgEl.innerHTML = '⏳ Đang kiểm tra kết nối Twelve Data XAU/USD...';
    try {
      const res = await fetch(`https://api.twelvedata.com/price?symbol=XAU/USD&apikey=${encodeURIComponent(key)}`);
      const d = await res.json();
      if (d && d.price) {
        msgEl.innerHTML = `<span class="up">✓ Kết nối Twelve Data OK · <b>XAU/USD = ${(+d.price).toFixed(2)}</b> (bấm Lưu &amp; Tải lại để vẽ biểu đồ).</span>`;
      } else {
        msgEl.innerHTML = `<span class="down">✕ Lỗi Twelve Data: ${d?.message || 'Không lấy được giá'}</span>`;
      }
    } catch (e) {
      msgEl.innerHTML = `<span class="down">✕ Không thể kết nối Twelve Data: ${e?.message || 'Lỗi mạng/CORS'}</span>`;
    }
  }

  async function fetchOandaXau(tf, limit = 500) {
    return null; // V8.1: Disabled — Twelve Data only
    const token = (state.xauFeed?.apiKey || '').trim();
    if (!token) return null;
    const gran = OANDA_TF[tf] || 'H1';
    const count = Math.min(1000, Math.max(50, limit));
    const host = state.xauFeed?.oandaEnv === 'live' ? 'https://api-fxtrade.oanda.com' : 'https://api-fxpractice.oanda.com';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
      const url = `${host}/v3/instruments/XAU_USD/candles?granularity=${encodeURIComponent(gran)}&count=${count}&price=M`;
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: { 'Authorization': `Bearer ${token}` }
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (!data || !Array.isArray(data.candles) || data.candles.length < 30) throw new Error('Bad OANDA data');
      const arr = data.candles.map(c => ({
        t: new Date(c.time).getTime(),
        o: +c.mid.o, h: +c.mid.h, l: +c.mid.l, c: +c.mid.c, v: +(c.volume || 1)
      })).filter(b => Number.isFinite(b.t) && Number.isFinite(b.c));
      return arr.length >= 30 ? arr : null;
    } catch {
      clearTimeout(timer);
      return null;
    }
  }

  async function fetchKlines(sym, tf, limit = 1000) {
    if (tf === '45m') {
      const m15Key = keyOf(sym, '15m');
      if (!state.candles[m15Key] || state.candles[m15Key].length < 90) {
        await fetchKlines(sym, '15m', Math.min(1000, Math.max(450, limit * 3)));
      }
      const m15 = state.candles[m15Key] || [];
      const syn = build45mFrom15m(m15);
      const k45 = keyOf(sym, '45m');
      if (syn.length) {
        state.candles[k45] = syn;
        state.isLive[k45] = Boolean(state.isLive[m15Key]);
        return true;
      }
      return false;
    }
    const k = keyOf(sym, tf);
    // V8.1: XAUUSD dùng DUY NHẤT 1 nguồn Twelve Data (không dùng PAXGUSDT hay OANDA)
    if (sym === 'PAXGUSDT') {
      const provTag = 'twelvedata';
      const provLbl = 'Twelve Data XAU/USD';
      const rawExtArr = await fetchTwelveDataXau(tf, limit);
      const extArr = stripWeekendBarsForXau('PAXGUSDT', rawExtArr || []);
      if (extArr && extArr.length >= 30) {
        state.candles[k] = extArr;
        state.rawCandles[k] = extArr.map(b => ({ ...b }));
        state.candleSource[k] = provTag;
        state.isLive[k] = true;
        state.xauOffset = 0;
        if (!(state.xauFeed?.provider === 'exness' && typeof exnessWsConnected !== 'undefined' && exnessWsConnected)) {
          state.xauActiveSource = provLbl;
        }
        if (!state.lastSuccessfulFetch) state.lastSuccessfulFetch = {};
        if (!state.candleLastTimestamp) state.candleLastTimestamp = {};
        if (!state.feedStale) state.feedStale = {};
        state.lastSuccessfulFetch[k] = Date.now();
        state.candleLastTimestamp[k] = extArr[extArr.length - 1]?.t || 0;
        state.feedStale[k] = false;
        if (tf === '15m') {
          const syn45 = build45mFrom15m(extArr);
          if (syn45.length) {
            state.candles[keyOf(sym, '45m')] = syn45;
            state.candleSource[keyOf(sym, '45m')] = provTag;
            state.isLive[keyOf(sym, '45m')] = true;
          }
        }
        updateTickerFromCandles(sym, extArr);
        updateXauFeedStatus();
        return true;
      }
      // Tuyệt đối không fallback sang PAXGUSDT hay OANDA — đánh dấu STALE/DELAYED
      if (!state.feedStale) state.feedStale = {};
      state.feedStale[k] = true;
      state.xauActiveSource = `${provLbl} (STALE/DELAYED)`;
      if (state.candleSource[k] !== provTag) {
        state.isLive[k] = false;
      }
      updateXauFeedStatus();
      return false;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5500);
    try {
      let raw = [];
      let endTime = null;
      let rem = Math.min(5000, Math.max(30, limit));
      const maxPages = Math.ceil(rem / 1000);
      for (let pg = 0; pg < maxPages && rem > 0; pg++) {
        const reqLim = Math.min(1000, rem);
        const qEnd = endTime ? `&endTime=${endTime}` : '';
        const url = `https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=${tf}&limit=${reqLim}${qEnd}`;
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) { if (pg === 0) throw new Error('HTTP ' + res.status); break; }
        const chunk = await res.json();
        if (!Array.isArray(chunk) || !chunk.length) break;
        raw = chunk.concat(raw);
        endTime = (+chunk[0][0]) - 1;
        rem -= chunk.length;
        if (chunk.length < reqLim) break;
      }
      clearTimeout(timer);
      if (!raw.length || raw.length < 30) throw new Error('Bad data');
      const _seenT = new Set();
      raw = raw.filter(r => { const ts = +r[0]; if (_seenT.has(ts)) return false; _seenT.add(ts); return true; });
      raw.sort((a, b) => (+a[0]) - (+b[0]));
      const arr = raw.map(r => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] }));
      if (sym === 'PAXGUSDT') {
        state.rawCandles[k] = arr.map(b => ({ ...b }));
        const off = state.xauOffset || 0;
        const shifted = off
          ? arr.map(b => ({ t: b.t, o: b.o + off, h: b.h + off, l: b.l + off, c: b.c + off, v: b.v }))
          : arr;
        state.candles[k] = stripWeekendBarsForXau('PAXGUSDT', shifted);
        state.candleSource[k] = 'paxg';
      } else {
        state.candles[k] = arr;
        state.candleSource[k] = 'binance';
      }
      state.isLive[k] = true;
      if (tf === '15m') {
        const syn45 = build45mFrom15m(arr);
        if (syn45.length) {
          state.candles[keyOf(sym, '45m')] = syn45;
          state.isLive[keyOf(sym, '45m')] = true;
        }
      }
      updateTickerFromCandles(sym, arr);
      return true;
    } catch {
      clearTimeout(timer);
      if (!state.candles[k] || state.candles[k].length < 30) {
        state.candles[k] = makeMockCandles(sym, tf, limit);
        state.isLive[k] = false;
        updateTickerFromCandles(sym, state.candles[k]);
      }
      return false;
    }
  }

  async function fetchSpotXau() {
    return; // V8.1: Disabled — Twelve Data XAU/USD only
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch('https://api.gold-api.com/price/XAU', { signal: ctrl.signal });
      clearTimeout(t);
      if (!res.ok) return;
      const d = await res.json();
      if (d && Number.isFinite(+d.price)) {
        state.spotXau = +d.price;
        syncXauSpotBasis();
      }
    } catch {}
  }

  function syncXauSpotBasis() {
    if (state.xauFeed && state.xauFeed.provider !== 'paxg' && (state.xauFeed.apiKey || '').trim()) return;
    if (state.xauActiveSource === 'OANDA XAU_USD' || state.xauActiveSource === 'Twelve Data XAU/USD') return;
    if (!state.spotXau) return;
    const rawArr = state.rawCandles[keyOf('PAXGUSDT', state.tf)]
                || state.rawCandles[keyOf('PAXGUSDT', '15m')]
                || state.rawCandles[keyOf('PAXGUSDT', '1h')];
    if (!rawArr || !rawArr.length) return;
    const rawLast = rawArr[rawArr.length - 1];
    const nextOffset = +(state.spotXau - rawLast.c).toFixed(2);
    // Chỉ áp dụng khi độ lệch hợp lý (< 3% giá XAU) và tính trực tiếp từ nến gốc (không cộng dồn)
    if (Math.abs(nextOffset) <= state.spotXau * 0.03) {
      state.xauOffset = nextOffset;
      const allTfs = [...TFS, '45m'];
      for (const tf of allTfs) {
        const k = keyOf('PAXGUSDT', tf);
        if (state.candleSource[k] && state.candleSource[k] !== 'paxg') continue;
        const rawList = state.rawCandles[k];
        if (!rawList || !rawList.length) continue;
        const shifted = rawList.map(b => ({
          t: b.t, o: b.o + nextOffset, h: b.h + nextOffset, l: b.l + nextOffset, c: b.c + nextOffset, v: b.v
        }));
        state.candles[k] = stripWeekendBarsForXau('PAXGUSDT', shifted);
        if (tf === '1h') updateTickerFromCandles('PAXGUSDT', shifted);
      }
      const m15 = state.candles[keyOf('PAXGUSDT', '15m')];
      if (m15 && m15.length >= 90) {
        state.candles[keyOf('PAXGUSDT', '45m')] = build45mFrom15m(m15);
      }
    }
  }

  function updateTickerFromCandles(sym, arr) {
    if (!arr || arr.length < 2) return;
    const last = arr[arr.length - 1];
    const refIdx = Math.max(0, arr.length - 25);
    const ref = arr[refIdx].o;
    const chg = last.c - ref;
    const pct = ref ? (chg / ref) * 100 : 0;
    state.ticker[sym] = { price: last.c, chg, pct };
  }

  function updateConnPill() {
    const k = keyOf();
    const live = state.isLive[k];
    const pill = $('#connPill');
    pill.classList.remove('live', 'mock', 'err');
    if (live) {
      pill.classList.add('live');
      const _exOn = state.xauFeed?.provider === 'exness' && typeof exnessWsConnected !== 'undefined' && exnessWsConnected;
      if (state.sym === 'PAXGUSDT') {
        $('#connText').textContent = _exOn ? `Live · Exness (${state.xauFeed?.exness?.instrument || 'XAUUSD'})` : `Live · ${state.xauActiveSource || 'Twelve Data XAU/USD'}`;
      } else {
        $('#connText').textContent = _exOn ? `Live · Exness (${state.xauFeed?.exness?.btcInstrument || 'BTCUSD'})` : 'Live · Binance';
      }
    } else {
      pill.classList.add('mock');
      $('#connText').textContent = 'Mô phỏng dự phòng';
    }
  }

  async function loadAllForCurrent() {
    const _symLoad = state.sym;
    updateConnPill();
    // V4.9 Fast Load Giai đoạn 1: tải nhanh dữ liệu cốt lõi để hiện biểu đồ & tín hiệu ngay (<1s)
    const _isExtXau = (_symLoad === 'PAXGUSDT' && state.xauFeed && state.xauFeed.provider !== 'paxg' && (state.xauFeed.apiKey || '').trim());
    const _coreTfs = [...new Set([state.tf === '45m' ? '15m' : state.tf, '15m', '1h', '4h', ...(!_isExtXau ? ['1d'] : [])])];
    await Promise.all(_coreTfs.map(tfReq => {
      const lim = tfReq === '15m' ? 1000 : (tfReq === '1h' ? 800 : (tfReq === '1d' ? 250 : 400));
      return fetchKlines(_symLoad, tfReq, lim);
    }));
    if (_symLoad !== state.sym) return;
    // V8.1: Đã tắt fetchSpotXau — XAUUSD dùng duy nhất Twelve Data
    updateXauFeedStatus();
    updateConnPill();
    prefillPaperFromSignal(false);
    refreshUI();
    connectLiveWs();
    // Giai đoạn 2: chỉ nạp thêm các khung phụ khi KHÔNG dùng Twelve Data (để tránh vượt quota 8 req/phút)
    if (!_isExtXau) {
      setTimeout(async () => {
        if (_symLoad !== state.sym) return;
        await Promise.all([
          fetchKlines(_symLoad, '5m', 500),
          fetchKlines(_symLoad, '15m', 1000),
          fetchKlines(_symLoad, '1h', 1440),
          fetchKlines(_symLoad, '2h', 720),
          fetchKlines(_symLoad, '4h', 360),
          fetchKlines(_symLoad, '30m', 400),
          fetchKlines(_symLoad, '1d', 250),
          fetchKlines(_symLoad, '1w', 60),
          fetchKlines(_symLoad, '1M', 36)
        ]);
        if (_symLoad === state.sym) refreshUI();
      }, 150);
    }
  }

  async function scanAllSignals() {
    const jobs = [];
    const _extXau = (state.xauFeed && state.xauFeed.provider !== 'paxg' && (state.xauFeed.apiKey || '').trim());
    for (const s of SYMBOLS) {
      if (s.id === 'PAXGUSDT' && _extXau) {
        for (const tf of ['15m', '1h', '4h']) jobs.push(fetchKlines(s.id, tf, tf === '15m' ? 1000 : (tf === '1h' ? 800 : 400)));
      } else {
        for (const tf of ['5m', '15m', '1h', '2h', '4h']) jobs.push(fetchKlines(s.id, tf, 500));
        jobs.push(fetchKlines(s.id, '1d', 250));
      }
    }
    await Promise.all(jobs);
    computeAllSignalsTable();
    renderWatchlist();
    updateConnPill();
  }

  // ==================== TECHNICAL INDICATORS & SMC ====================
  function calcEMA(arr, period) {
    const out = new Array(arr.length).fill(null);
    if (arr.length < period) return out;
    let sum = 0;
    for (let i = 0; i < period; i++) sum += arr[i].c;
    out[period - 1] = sum / period;
    const k = 2 / (period + 1);
    for (let i = period; i < arr.length; i++) {
      out[i] = arr[i].c * k + out[i - 1] * (1 - k);
    }
    return out;
  }

  function calcBB(arr, period = 20, mult = 2) {
    const mid = new Array(arr.length).fill(null);
    const up = new Array(arr.length).fill(null);
    const dn = new Array(arr.length).fill(null);
    for (let i = period - 1; i < arr.length; i++) {
      let s = 0;
      for (let j = i - period + 1; j <= i; j++) s += arr[j].c;
      const m = s / period;
      let v = 0;
      for (let j = i - period + 1; j <= i; j++) v += (arr[j].c - m) ** 2;
      const sd = Math.sqrt(v / period);
      mid[i] = m; up[i] = m + mult * sd; dn[i] = m - mult * sd;
    }
    return { mid, up, dn };
  }

  function calcVWAP(arr) {
    const out = new Array(arr.length).fill(null);
    let cumPV = 0, cumV = 0, lastDay = -1;
    for (let i = 0; i < arr.length; i++) {
      const day = Math.floor(arr[i].t / 86400000);
      if (day !== lastDay) { cumPV = 0; cumV = 0; lastDay = day; }
      const tp = (arr[i].h + arr[i].l + arr[i].c) / 3;
      const vol = arr[i].v || 1;
      cumPV += tp * vol; cumV += vol;
      out[i] = cumPV / cumV;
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

  // Tính ATR 14 và sàn biên độ SL/TP thực tế cho TỪNG khung thời gian
  const XAU_MIN_SL_PTS = { '1m': 1.5, '3m': 2.0, '5m': 2.5, '15m': 4.0, '30m': 5.5, '45m': 6.5, '1h': 8.0, '2h': 11.0, '4h': 16.0, '1d': 32.0, '1w': 65.0 };
  const TF_MIN_SL_PCT  = { '1m': 0.0005, '3m': 0.0007, '5m': 0.0009, '15m': 0.0018, '30m': 0.0022, '45m': 0.0026, '1h': 0.0032, '2h': 0.0042, '4h': 0.0065, '1d': 0.012, '1w': 0.025 };

  function getAtrForTf(sym, tf, period = 14) {
    const arr = state.candles[keyOf(sym, tf)] || [];
    const curPrice = state.ticker[sym]?.price || (arr.length ? arr[arr.length - 1].c : symMeta(sym).base);
    if (!arr || arr.length < period + 2) {
      const floorPct = TF_MIN_SL_PCT[tf] || 0.003;
      const minSl = sym === 'PAXGUSDT'
        ? Math.max(curPrice * floorPct, XAU_MIN_SL_PTS[tf] || 6.0)
        : curPrice * floorPct;
      return { atr: 0, atrPct: 0, minSl, minTp1: minSl * 1.5, ok: false };
    }
    const atrArr = calcATR(arr, period);
    // Dùng giá trị max giữa ATR hiện tại và ATR trung bình 10 nến gần nhất để tránh phiên cuối tuần nén giả
    const valid = atrArr.filter(v => Number.isFinite(v) && v > 0);
    const curAtr = valid.length ? valid[valid.length - 1] : curPrice * 0.003;
    const recent10 = valid.slice(-10);
    const avgAtr = recent10.length ? recent10.reduce((s, x) => s + x, 0) / recent10.length : curAtr;
    const effAtr = Math.max(curAtr, avgAtr);
    const floorPct = TF_MIN_SL_PCT[tf] || 0.003;
    const ptFloor = sym === 'PAXGUSDT' ? (XAU_MIN_SL_PTS[tf] || 6.0) : 0;
    const minSl = Math.max(effAtr * 2.2, curPrice * floorPct, ptFloor);
    return {
      atr: effAtr,
      atrRaw: curAtr,
      atrPct: curPrice > 0 ? (effAtr / curPrice) * 100 : 0,
      minSl,
      minTp1: minSl * 1.5,
      ok: true
    };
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

  function calcSuperTrend(arr, period = 10, mult = 3) {
    const atr = calcATR(arr, period);
    const st = new Array(arr.length).fill(null);
    const dir = new Array(arr.length).fill(1);
    let prevUp = 0, prevDn = 0, prevDir = 1;
    for (let i = period; i < arr.length; i++) {
      if (atr[i] == null) continue;
      const hl2 = (arr[i].h + arr[i].l) / 2;
      let up = hl2 - mult * atr[i];
      let dn = hl2 + mult * atr[i];
      if (i > period) {
        up = (arr[i - 1].c > prevUp) ? Math.max(up, prevUp) : up;
        dn = (arr[i - 1].c < prevDn) ? Math.min(dn, prevDn) : dn;
      }
      let d = prevDir;
      if (arr[i].c > prevDn) d = 1;
      else if (arr[i].c < prevUp) d = -1;
      st[i] = d === 1 ? up : dn;
      dir[i] = d;
      prevUp = up; prevDn = dn; prevDir = d;
    }
    return { st, dir };
  }

  // ==================== V14.7 TECHNICAL INDICATOR SUITE (AI CONFLUENCE) ====================
  function calcSMA(arr, period) {
    const out = new Array(arr.length).fill(null);
    if (!arr || arr.length < period) return out;
    let sum = 0;
    for (let i = 0; i < arr.length; i++) {
      const v = Number(arr[i]?.c ?? arr[i]);
      sum += v;
      if (i >= period) sum -= Number(arr[i - period]?.c ?? arr[i - period]);
      if (i >= period - 1) out[i] = sum / period;
    }
    return out;
  }

  function calcADX(arr, period = 14) {
    const len = arr.length;
    const adx = new Array(len).fill(null);
    const plusDI = new Array(len).fill(null);
    const minusDI = new Array(len).fill(null);
    if (len < period * 2 + 2) return { adx, plusDI, minusDI };
    const tr = new Array(len).fill(0);
    const dmP = new Array(len).fill(0);
    const dmM = new Array(len).fill(0);
    for (let i = 1; i < len; i++) {
      const hDiff = arr[i].h - arr[i - 1].h;
      const lDiff = arr[i - 1].l - arr[i].l;
      dmP[i] = (hDiff > lDiff && hDiff > 0) ? hDiff : 0;
      dmM[i] = (lDiff > hDiff && lDiff > 0) ? lDiff : 0;
      tr[i] = Math.max(
        arr[i].h - arr[i].l,
        Math.abs(arr[i].h - arr[i - 1].c),
        Math.abs(arr[i].l - arr[i - 1].c)
      );
    }
    let sTR = 0, sDP = 0, sDM = 0;
    for (let i = 1; i <= period; i++) { sTR += tr[i]; sDP += dmP[i]; sDM += dmM[i]; }
    const dxArr = new Array(len).fill(null);
    for (let i = period; i < len; i++) {
      if (i > period) {
        sTR = sTR - sTR / period + tr[i];
        sDP = sDP - sDP / period + dmP[i];
        sDM = sDM - sDM / period + dmM[i];
      }
      const pDI = sTR > 0 ? (100 * sDP / sTR) : 0;
      const mDI = sTR > 0 ? (100 * sDM / sTR) : 0;
      plusDI[i] = pDI;
      minusDI[i] = mDI;
      const sumDI = pDI + mDI;
      dxArr[i] = sumDI > 0 ? (100 * Math.abs(pDI - mDI) / sumDI) : 0;
    }
    let adxSum = 0, cnt = 0;
    for (let i = period; i < period * 2; i++) {
      if (dxArr[i] != null) { adxSum += dxArr[i]; cnt++; }
    }
    if (cnt === period) {
      let prevAdx = adxSum / period;
      adx[period * 2 - 1] = prevAdx;
      for (let i = period * 2; i < len; i++) {
        if (dxArr[i] != null) {
          prevAdx = (prevAdx * (period - 1) + dxArr[i]) / period;
          adx[i] = prevAdx;
        }
      }
    }
    return { adx, plusDI, minusDI };
  }

  function calcStoch(arr, kPeriod = 14, dPeriod = 3, smooth = 3) {
    const len = arr.length;
    const rawK = new Array(len).fill(null);
    for (let i = kPeriod - 1; i < len; i++) {
      let hi = -Infinity, lo = Infinity;
      for (let j = i - kPeriod + 1; j <= i; j++) {
        if (arr[j].h > hi) hi = arr[j].h;
        if (arr[j].l < lo) lo = arr[j].l;
      }
      const rng = hi - lo;
      rawK[i] = rng > 0 ? ((arr[i].c - lo) / rng) * 100 : 50;
    }
    const smoothArr = (src, p) => {
      const out = new Array(src.length).fill(null);
      for (let i = p - 1; i < src.length; i++) {
        let s = 0, ok = true;
        for (let j = i - p + 1; j <= i; j++) {
          if (src[j] == null) { ok = false; break; }
          s += src[j];
        }
        if (ok) out[i] = s / p;
      }
      return out;
    };
    const k = smoothArr(rawK, smooth);
    const d = smoothArr(k, dPeriod);
    return { k, d };
  }

  function _indRnd(v, d = 2) {
    return (v != null && Number.isFinite(v)) ? Number(v.toFixed(d)) : null;
  }

  function evaluateIndicatorsForTf(sym, tf) {
    const rawArr = state.candles?.[keyOf(sym, tf)] || [];
    if (!rawArr.length || rawArr.length < 35) return null;
    const cc = (typeof getClosedCandlesStrict === 'function') ? getClosedCandlesStrict(rawArr, tf) : { status: 'OK', candles: rawArr };
    const arr = (cc.status === 'OK' && cc.candles && cc.candles.length >= 35) ? cc.candles : rawArr;
    const i = arr.length - 1;
    const p = i - 1;
    const last = arr[i];
    const price = Number(last.c);
    const dec = Number.isFinite(symMeta(sym)?.dec) ? symMeta(sym).dec : 2;

    // 1. MACD (12,26,9)
    const macd = calcMACD(arr, 12, 26, 9);
    const mNow = macd.macdLine[i], sNow = macd.sigLine[i], hNow = macd.hist[i];
    const mPrev = macd.macdLine[p], sPrev = macd.sigLine[p], hPrev = macd.hist[p];
    let macdDir = 'neutral', macdCross = 'none', macdNote = 'Trung tính';
    if (mNow != null && sNow != null && mPrev != null && sPrev != null) {
      if (mPrev <= sPrev && mNow > sNow) {
        macdDir = 'bull'; macdCross = 'bull_cross'; macdNote = 'Vừa cắt LÊN (Golden)';
      } else if (mPrev >= sPrev && mNow < sNow) {
        macdDir = 'bear'; macdCross = 'bear_cross'; macdNote = 'Vừa cắt XUỐNG (Death)';
      } else if (mNow > sNow) {
        macdDir = 'bull';
        macdNote = (hNow > hPrev) ? 'Tăng · Hist mở rộng' : 'Tăng · Hist yếu dần';
      } else if (mNow < sNow) {
        macdDir = 'bear';
        macdNote = (hNow < hPrev) ? 'Giảm · Hist mở rộng' : 'Giảm · Hist yếu dần';
      }
    }

    // 2. RSI (14) + Divergence
    const rsiArr = calcRSI(arr, 14);
    const rsiNow = rsiArr[i], rsiPrev = rsiArr[p];
    const rsiSlope = (rsiNow != null && rsiPrev != null) ? (rsiNow - rsiPrev) : 0;
    let rsiDir = 'neutral', rsiZone = 'Trung tính', rsiAlert = null;
    if (rsiNow != null) {
      if (rsiNow >= 70) { rsiDir = 'bear'; rsiZone = 'Quá mua (>70)'; rsiAlert = 'Cẩn trọng đảo chiều giảm'; }
      else if (rsiNow <= 30) { rsiDir = 'bull'; rsiZone = 'Quá bán (<30)'; rsiAlert = 'Cẩn trọng bật tăng'; }
      else if (rsiNow >= 55) { rsiDir = 'bull'; rsiZone = rsiSlope >= 0 ? 'Động lượng tăng' : 'Tăng nhẹ'; }
      else if (rsiNow <= 45) { rsiDir = 'bear'; rsiZone = rsiSlope <= 0 ? 'Động lượng giảm' : 'Giảm nhẹ'; }
      else { rsiDir = 'neutral'; rsiZone = 'Trung tính (45-55)'; }
    }
    const divRes = (typeof detectRsiMacdDivAt === 'function') ? _aiSafe(() => detectRsiMacdDivAt(arr, rsiArr, macd, i), null) : null;

    // 3. EMA x SMA Crossovers
    const ema9 = calcEMA(arr, 9);
    const ema21 = calcEMA(arr, 21);
    const ema50 = calcEMA(arr, 50);
    const sma20 = calcSMA(arr, 20);
    const sma50 = calcSMA(arr, 50);
    const sma200 = calcSMA(arr, 200);

    const checkCross = (fastA, slowA, name) => {
      const fN = fastA[i], sN = slowA[i], fP = fastA[p], sP = slowA[p];
      if (fN == null || sN == null) return { name, dir: 'neutral', cross: 'none', label: 'Thiếu nến', fast: null, slow: null };
      let dir = fN > sN ? 'bull' : (fN < sN ? 'bear' : 'neutral');
      let cross = 'none';
      if (fP != null && sP != null) {
        if (fP <= sP && fN > sN) cross = 'bull_cross';
        else if (fP >= sP && fN < sN) cross = 'bear_cross';
      }
      const label = cross === 'bull_cross' ? 'Vừa cắt LÊN ↑' : (cross === 'bear_cross' ? 'Vừa cắt XUỐNG ↓' : (dir === 'bull' ? 'Nằm trên ↑' : 'Nằm dưới ↓'));
      return { name, dir, cross, label, fast: _indRnd(fN, dec), slow: _indRnd(sN, dec) };
    };

    const crossFast = checkCross(ema9, sma20, 'EMA9 × SMA20');
    const crossMid = checkCross(ema21, sma50, 'EMA21 × SMA50');
    const crossSlow = checkCross(ema50, sma200, 'EMA50 × SMA200');
    const maList = [crossFast, crossMid, crossSlow].filter(x => x.label !== 'Thiếu nến');
    const maBullCnt = maList.filter(x => x.dir === 'bull').length;
    const maBearCnt = maList.filter(x => x.dir === 'bear').length;
    const maDir = maBullCnt > maBearCnt ? 'bull' : (maBearCnt > maBullCnt ? 'bear' : 'neutral');
    const maRecentCross = maList.find(x => x.cross !== 'none') || null;
    const maStack = (ema9[i] != null && ema21[i] != null && sma50[i] != null)
      ? (price > ema9[i] && ema9[i] > ema21[i] && ema21[i] > sma50[i] ? 'Xếp lớp TĂNG chuẩn'
        : (price < ema9[i] && ema9[i] < ema21[i] && ema21[i] < sma50[i] ? 'Xếp lớp GIẢM chuẩn' : 'Đang đan xen'))
      : 'Chưa đủ nến xếp lớp';

    // 4. ADX (14) + DI+/DI-
    const adxObj = calcADX(arr, 14);
    const adxNow = adxObj.adx[i], pDI = adxObj.plusDI[i], mDI = adxObj.minusDI[i];
    let adxDir = 'neutral', adxStrength = 'Chưa đủ nến', isTrending = false, isSideway = false;
    if (adxNow != null && pDI != null && mDI != null) {
      isTrending = adxNow >= 25;
      isSideway = adxNow < 20;
      adxStrength = adxNow >= 35 ? 'Rất mạnh' : (adxNow >= 25 ? 'Xu hướng rõ' : (adxNow >= 20 ? 'Yếu/Chuyển pha' : 'Sideway'));
      if (adxNow >= 20) {
        if (pDI > mDI) adxDir = 'bull';
        else if (mDI > pDI) adxDir = 'bear';
      }
    }

    // 5. Stochastic (14,3,3)
    const stoch = calcStoch(arr, 14, 3, 3);
    const sk = stoch.k[i], sd = stoch.d[i], skP = stoch.k[p], sdP = stoch.d[p];
    let stochDir = 'neutral', stochCross = 'none', stochNote = 'Trung tính';
    if (sk != null && sd != null) {
      if (skP != null && sdP != null && skP <= sdP && sk > sd) {
        stochDir = 'bull'; stochCross = 'bull_cross'; stochNote = sk < 35 ? 'Cắt LÊN vùng đáy' : 'Vừa cắt LÊN';
      } else if (skP != null && sdP != null && skP >= sdP && sk < sd) {
        stochDir = 'bear'; stochCross = 'bear_cross'; stochNote = sk > 65 ? 'Cắt XUỐNG vùng đỉnh' : 'Vừa cắt XUỐNG';
      } else if (sk <= 20) { stochDir = 'bull'; stochNote = 'Quá bán (<20)'; }
      else if (sk >= 80) { stochDir = 'bear'; stochNote = 'Quá mua (>80)'; }
      else { stochDir = sk > sd ? 'bull' : 'bear'; stochNote = sk > sd ? '%K trên %D' : '%K dưới %D'; }
    }

    // 6. Bollinger Bands (20,2)
    const bb = calcBB(arr, 20, 2);
    const bbU = bb.up[i], bbM = bb.mid[i], bbL = bb.dn[i];
    const bbPctB = (bbU != null && bbL != null && bbU > bbL) ? ((price - bbL) / (bbU - bbL)) * 100 : null;
    const bbWidthPct = (bbM != null && bbM > 0 && bbU != null && bbL != null) ? ((bbU - bbL) / bbM) * 100 : null;
    let bbDir = 'neutral', bbNote = 'Giữa dải';
    if (bbPctB != null) {
      if (bbPctB >= 95) { bbDir = 'bear'; bbNote = 'Chạm biên trên'; }
      else if (bbPctB <= 5) { bbDir = 'bull'; bbNote = 'Chạm biên dưới'; }
      else if (bbPctB > 55) { bbDir = 'bull'; bbNote = 'Nửa trên BB'; }
      else if (bbPctB < 45) { bbDir = 'bear'; bbNote = 'Nửa dưới BB'; }
    }

    // 7. SuperTrend (10,3)
    const st = calcSuperTrend(arr, 10, 3);
    const stDir = st.dir[i] === 1 ? 'bull' : (st.dir[i] === -1 ? 'bear' : 'neutral');
    const stFlip = (st.dir[p] != null && st.dir[i] !== st.dir[p]);
    const stVal = st.st[i];

    // 8. VWAP
    const vwapArr = calcVWAP(arr);
    const vwapNow = vwapArr[i];
    const vwapDir = vwapNow != null ? (price > vwapNow ? 'bull' : (price < vwapNow ? 'bear' : 'neutral')) : 'neutral';

    // Vote summary (8 indicators)
    const votes = [
      { k: 'EMA×SMA', dir: maDir },
      { k: 'MACD', dir: macdDir },
      { k: 'RSI', dir: rsiDir },
      { k: 'ADX/DI', dir: adxDir },
      { k: 'Stoch', dir: stochDir },
      { k: 'BB %B', dir: bbDir },
      { k: 'SuperTrend', dir: stDir },
      { k: 'VWAP', dir: vwapDir },
    ];
    const bullCount = votes.filter(v => v.dir === 'bull').length;
    const bearCount = votes.filter(v => v.dir === 'bear').length;
    const neutCount = votes.filter(v => v.dir === 'neutral').length;
    const total = votes.length;
    const bullPct = Math.round((bullCount / total) * 100);
    const bearPct = Math.round((bearCount / total) * 100);
    let verdict = 'neutral', verdictLbl = 'TRUNG LẬP';
    if (bullCount >= 6) { verdict = 'bull'; verdictLbl = 'MUA MẠNH'; }
    else if (bullCount >= 5 && bullCount - bearCount >= 2) { verdict = 'bull'; verdictLbl = 'NGHIÊNG MUA'; }
    else if (bearCount >= 6) { verdict = 'bear'; verdictLbl = 'BÁN MẠNH'; }
    else if (bearCount >= 5 && bearCount - bullCount >= 2) { verdict = 'bear'; verdictLbl = 'NGHIÊNG BÁN'; }

    const alerts = [];
    if (macdCross !== 'none') alerts.push(`MACD ${macdNote}`);
    if (maRecentCross) alerts.push(`${maRecentCross.name}: ${maRecentCross.label}`);
    if (stFlip) alerts.push(`SuperTrend vừa đảo ${stDir === 'bull' ? 'TĂNG ▲' : 'GIẢM ▼'}`);
    if (divRes) alerts.push(`Phân kỳ RSI/MACD: ${divRes.label || divRes.type || 'Phát hiện'}`);
    if (isSideway) alerts.push(`ADX ${adxNow.toFixed(1)} < 20 (Sideway — hạn chế đuổi giá)`);
    else if (isTrending) alerts.push(`ADX ${adxNow.toFixed(1)} ≥ 25 (${adxStrength})`);

    return {
      tf,
      tfLbl: (typeof TF_LBL === 'object' && TF_LBL[tf]) ? TF_LBL[tf] : tf,
      price: _indRnd(price, dec),
      macd: { line: _indRnd(mNow, dec + 2), signal: _indRnd(sNow, dec + 2), hist: _indRnd(hNow, dec + 2), histPrev: _indRnd(hPrev, dec + 2), dir: macdDir, cross: macdCross, note: macdNote },
      rsi: { value: _indRnd(rsiNow, 1), prev: _indRnd(rsiPrev, 1), slope: _indRnd(rsiSlope, 2), dir: rsiDir, zone: rsiZone, alert: rsiAlert, divergence: divRes ? (divRes.label || divRes.type || true) : null },
      maCross: { dir: maDir, stack: maStack, fast: crossFast, mid: crossMid, slow: crossSlow, recentCross: maRecentCross },
      adx: { value: _indRnd(adxNow, 1), plusDI: _indRnd(pDI, 1), minusDI: _indRnd(mDI, 1), dir: adxDir, strength: adxStrength, isTrending, isSideway },
      stoch: { k: _indRnd(sk, 1), d: _indRnd(sd, 1), dir: stochDir, cross: stochCross, note: stochNote },
      bb: { pctB: _indRnd(bbPctB, 1), widthPct: _indRnd(bbWidthPct, 2), up: _indRnd(bbU, dec), mid: _indRnd(bbM, dec), dn: _indRnd(bbL, dec), dir: bbDir, note: bbNote },
      supertrend: { value: _indRnd(stVal, dec), dir: stDir, flip: stFlip },
      vwap: { value: _indRnd(vwapNow, dec), dir: vwapDir },
      summary: { bullCount, bearCount, neutCount, total, bullPct, bearPct, verdict, verdictLbl },
      alerts
    };
  }

  function computeIndicatorsMTF(sym) {
    const tfs = ['15m', '1h', '4h', '1d'];
    const byTf = {};
    let totalBull = 0, totalBear = 0, totalNeut = 0, activeCount = 0;
    const crossAlerts = [];
    for (const tf of tfs) {
      const res = evaluateIndicatorsForTf(sym, tf);
      if (!res) continue;
      byTf[tf] = res;
      activeCount++;
      totalBull += res.summary.bullCount;
      totalBear += res.summary.bearCount;
      totalNeut += res.summary.neutCount;
      if (res.macd.cross !== 'none') crossAlerts.push(`${res.tfLbl}: MACD ${res.macd.note}`);
      if (res.maCross.recentCross) crossAlerts.push(`${res.tfLbl}: ${res.maCross.recentCross.name} ${res.maCross.recentCross.label}`);
      if (res.supertrend.flip) crossAlerts.push(`${res.tfLbl}: SuperTrend đảo ${res.supertrend.dir === 'bull' ? 'TĂNG' : 'GIẢM'}`);
      if (res.rsi.divergence) crossAlerts.push(`${res.tfLbl}: Phân kỳ RSI/MACD`);
    }
    const denom = Math.max(1, totalBull + totalBear + totalNeut);
    const bullPct = Math.round((totalBull / denom) * 100);
    const bearPct = Math.round((totalBear / denom) * 100);
    let overallVerdict = 'neutral', overallLbl = 'TRUNG LẬP';
    if (bullPct >= 62 && totalBull - totalBear >= 6) { overallVerdict = 'bull'; overallLbl = 'ĐỒNG THUẬN MUA'; }
    else if (bearPct >= 62 && totalBear - totalBull >= 6) { overallVerdict = 'bear'; overallLbl = 'ĐỒNG THUẬN BÁN'; }
    else if (bullPct > bearPct + 10) { overallVerdict = 'bull'; overallLbl = 'NGHIÊNG MUA'; }
    else if (bearPct > bullPct + 10) { overallVerdict = 'bear'; overallLbl = 'NGHIÊNG BÁN'; }

    return {
      byTf,
      summary: {
        activeTfs: activeCount,
        totalBull,
        totalBear,
        totalNeut,
        bullPct,
        bearPct,
        verdict: overallVerdict,
        verdictLbl: overallLbl,
        crossAlerts: crossAlerts.slice(0, 6)
      }
    };
  }

  let _indConfTab = 'sum';
  function renderIndicatorConfluenceCard() {
    const body = $('#indicatorConfluenceBody');
    const badge = $('#indConfBadge');
    if (!body || !badge) return;
    const mtf = computeIndicatorsMTF(state.sym);
    if (!mtf || !mtf.summary.activeTfs) {
      badge.className = 'acc-pill mid';
      badge.textContent = 'Chờ dữ liệu';
      body.innerHTML = `<div style="font-size:10.5px;color:var(--text-3)">Đang tải nến đa khung (M15 · H1 · H4 · D1)…</div>`;
      return;
    }
    const ov = mtf.summary;
    const clsMap = { bull: 'good', bear: 'bad', neutral: 'mid' };
    badge.className = `acc-pill ${clsMap[ov.verdict] || 'mid'}`;
    badge.textContent = `${ov.verdictLbl} · ${ov.verdict === 'bear' ? ov.bearPct : ov.bullPct}%`;

    const tabs = [
      { id: '15m', lbl: 'M15' },
      { id: '1h', lbl: 'H1' },
      { id: '4h', lbl: 'H4' },
      { id: '1d', lbl: 'D1' },
      { id: 'sum', lbl: 'Tổng hợp' }
    ];
    const tabsHtml = `<div class="ind-conf-tabs">${tabs.map(t =>
      `<button type="button" class="ind-conf-tab ${_indConfTab === t.id ? 'active' : ''}" data-indtab="${t.id}">${t.lbl}</button>`
    ).join('')}</div>`;

    let contentHtml = '';
    if (_indConfTab === 'sum' || !mtf.byTf[_indConfTab]) {
      const nPct = Math.max(0, 100 - ov.bullPct - ov.bearPct);
      const rows = ['15m', '1h', '4h', '1d'].map(tf => {
        const d = mtf.byTf[tf];
        if (!d) return '';
        const pCol = d.summary.verdict === 'bull' ? 'var(--up-t)' : (d.summary.verdict === 'bear' ? 'var(--down-t)' : 'var(--text-3)');
        const maShort = d.maCross.dir === 'bull' ? '↑' : (d.maCross.dir === 'bear' ? '↓' : '—');
        const mShort = d.macd.dir === 'bull' ? '↑' : (d.macd.dir === 'bear' ? '↓' : '—');
        const adxTxt = d.adx.value != null ? `${d.adx.value}${d.adx.isTrending ? '★' : ''}` : '—';
        return `<tr>
          <td>${d.tfLbl}</td>
          <td style="color:${pCol};font-weight:800">${d.summary.bullCount}/${d.summary.total}▲</td>
          <td>${d.rsi.value ?? '—'}</td>
          <td>${mShort}</td>
          <td>${maShort}</td>
          <td>${adxTxt}</td>
        </tr>`;
      }).join('');
      contentHtml = `
        <div class="ind-conf-banner ${ov.verdict}">
          <div class="ind-conf-b-top">
            <span>Đồng thuận 4 khung: ${ov.verdictLbl}</span>
            <span>${ov.totalBull}▲ · ${ov.totalBear}▼</span>
          </div>
          <div class="ind-conf-votes">
            <span class="up">MUA ${ov.bullPct}%</span>
            <span style="color:var(--text-3)">Trung tính ${nPct}%</span>
            <span class="down">BÁN ${ov.bearPct}%</span>
          </div>
          <div class="ind-conf-bar">
            <div class="seg-bull" style="width:${ov.bullPct}%"></div>
            <div class="seg-neut" style="width:${nPct}%"></div>
            <div class="seg-bear" style="width:${ov.bearPct}%"></div>
          </div>
        </div>
        <table class="ind-conf-sum-tbl">
          <thead><tr><th>Khung</th><th>Phiếu</th><th>RSI</th><th>MACD</th><th>EMA×MA</th><th>ADX</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        ${ov.crossAlerts.length ? `<div class="ind-conf-alerts"><b>⚡ Tín hiệu cắt mới:</b> ${ov.crossAlerts.map(a => `${a}`).join(' · ')}</div>` : ''}
      `;
    } else {
      const d = mtf.byTf[_indConfTab];
      const nPct = Math.max(0, 100 - d.summary.bullPct - d.summary.bearPct);
      const pill = (dir) => `<span class="ind-conf-sig ${dir}">${dir === 'bull' ? 'MUA ▲' : (dir === 'bear' ? 'BÁN ▼' : 'CHỜ')}</span>`;
      const fmtCross = (c) => c === 'bull_cross' ? '<b class="cross-up">Cắt LÊN ↑</b>' : (c === 'bear_cross' ? '<b class="cross-dn">Cắt XUỐNG ↓</b>' : '');
      contentHtml = `
        <div class="ind-conf-banner ${d.summary.verdict}">
          <div class="ind-conf-b-top">
            <span>${d.tfLbl}: ${d.summary.verdictLbl}</span>
            <span>${d.summary.bullCount}▲ / ${d.summary.bearCount}▼ / ${d.summary.neutCount}–</span>
          </div>
          <div class="ind-conf-bar">
            <div class="seg-bull" style="width:${d.summary.bullPct}%"></div>
            <div class="seg-neut" style="width:${nPct}%"></div>
            <div class="seg-bear" style="width:${d.summary.bearPct}%"></div>
          </div>
        </div>
        <div class="ind-conf-grid">
          <div class="ind-conf-item ${d.macd.dir}">
            <div class="ind-conf-item-hd"><span>MACD (12,26,9)</span>${pill(d.macd.dir)}</div>
            <div class="ind-conf-val">Hist: <b>${d.macd.hist ?? '—'}</b></div>
            <div class="ind-conf-note">${d.macd.note}</div>
          </div>
          <div class="ind-conf-item ${d.rsi.dir}">
            <div class="ind-conf-item-hd"><span>RSI (14)</span>${pill(d.rsi.dir)}</div>
            <div class="ind-conf-val">RSI: <b>${d.rsi.value ?? '—'}</b> (${d.rsi.slope >= 0 ? '+' : ''}${d.rsi.slope ?? 0})</div>
            <div class="ind-conf-note">${d.rsi.zone}${d.rsi.divergence ? ' · <b>Phân kỳ!</b>' : ''}</div>
          </div>
          <div class="ind-conf-item ${d.maCross.dir}" style="grid-column:span 2">
            <div class="ind-conf-item-hd"><span>EMA × SMA (Giao cắt)</span>${pill(d.maCross.dir)}</div>
            <div class="ind-conf-val">
              9×20: <b>${d.maCross.fast.label}</b> · 21×50: <b>${d.maCross.mid.label}</b>${d.maCross.slow.label !== 'Thiếu nến' ? ` · 50×200: <b>${d.maCross.slow.label}</b>` : ''}
            </div>
            <div class="ind-conf-note">Cấu trúc: ${d.maCross.stack}${d.maCross.recentCross ? ` · ${fmtCross(d.maCross.recentCross.cross)}` : ''}</div>
          </div>
          <div class="ind-conf-item ${d.adx.dir}">
            <div class="ind-conf-item-hd"><span>ADX (14)</span>${pill(d.adx.dir)}</div>
            <div class="ind-conf-val"><b>${d.adx.value ?? '—'}</b> · +${d.adx.plusDI ?? '—'}/-${d.adx.minusDI ?? '—'}</div>
            <div class="ind-conf-note">${d.adx.strength}</div>
          </div>
          <div class="ind-conf-item ${d.stoch.dir}">
            <div class="ind-conf-item-hd"><span>Stoch (14,3,3)</span>${pill(d.stoch.dir)}</div>
            <div class="ind-conf-val">%K <b>${d.stoch.k ?? '—'}</b> / %D <b>${d.stoch.d ?? '—'}</b></div>
            <div class="ind-conf-note">${d.stoch.note}</div>
          </div>
          <div class="ind-conf-item ${d.bb.dir}">
            <div class="ind-conf-item-hd"><span>Bollinger %B</span>${pill(d.bb.dir)}</div>
            <div class="ind-conf-val"><b>${d.bb.pctB ?? '—'}%</b> (W ${d.bb.widthPct ?? '—'}%)</div>
            <div class="ind-conf-note">${d.bb.note}</div>
          </div>
          <div class="ind-conf-item ${d.supertrend.dir}">
            <div class="ind-conf-item-hd"><span>SuperTrend</span>${pill(d.supertrend.dir)}</div>
            <div class="ind-conf-val"><b>${d.supertrend.value != null ? fmtP(d.supertrend.value, state.sym) : '—'}</b></div>
            <div class="ind-conf-note">${d.supertrend.flip ? '<b>Vừa đảo chiều!</b>' : (d.supertrend.dir === 'bull' ? 'Hỗ trợ tăng' : 'Kháng cự giảm')}</div>
          </div>
          <div class="ind-conf-item ${d.vwap.dir}" style="grid-column:span 2">
            <div class="ind-conf-item-hd"><span>VWAP (Phiên)</span>${pill(d.vwap.dir)}</div>
            <div class="ind-conf-val">Mốc: <b>${d.vwap.value != null ? fmtP(d.vwap.value, state.sym) : '—'}</b> · Giá ${d.vwap.dir === 'bull' ? 'TRÊN' : 'DƯỚI'} VWAP</div>
          </div>
        </div>
        ${d.alerts.length ? `<div class="ind-conf-alerts">${d.alerts.join(' · ')}</div>` : ''}
      `;
    }

    body.innerHTML = tabsHtml + contentHtml;
    body.querySelectorAll('[data-indtab]').forEach(btn => {
      btn.addEventListener('click', () => {
        _indConfTab = btn.dataset.indtab;
        renderIndicatorConfluenceCard();
      });
    });
  }

  // ==================== NEW SMC INDICATORS (MÔ HÌNH NẾN, NẾN ĐẢO CHIỀU, BIAS DAILY) ====================
  // Classical Chart Patterns: Vai-Đầu-Vai (H&S / IH&S), Cốc & Tay Cầm, 2/3 Đỉnh Đáy, Tam giác, Cái nêm
  function detectChartPatterns(arr, swingLen = 4) {
    const out = [];
    if (!arr || arr.length < 35) return out;
    const L = Math.max(3, Math.min(8, swingLen | 0));
    const pv = detectPivots(arr, L);
    const atrArr = calcATR(arr, 14);
    const atr = atrArr[atrArr.length - 1] || (arr[arr.length - 1].c * 0.004);
    const tolEq = (a, b, mult = 0.75) => Math.abs(a - b) <= Math.max(atr * mult, Math.max(a, b) * 0.0022);

    const highs = pv.highs;
    const lows = pv.lows;
    const findLowBetween = (i1, i2) => lows.filter(p => p.idx > i1 && p.idx < i2).sort((a, b) => a.price - b.price)[0] || null;
    const findHighBetween = (i1, i2) => highs.filter(p => p.idx > i1 && p.idx < i2).sort((a, b) => b.price - a.price)[0] || null;

    // 1. Head & Shoulders (Vai-Đầu-Vai Giảm)
    for (let i = highs.length - 1; i >= 2; i--) {
      const h1 = highs[i - 2], h2 = highs[i - 1], h3 = highs[i];
      if (h2.price > h1.price + atr * 0.25 && h2.price > h3.price + atr * 0.25 && tolEq(h1.price, h3.price, 1.35)) {
        const nl1 = findLowBetween(h1.idx, h2.idx);
        const nl2 = findLowBetween(h2.idx, h3.idx);
        if (nl1 && nl2) {
          out.push({
            kind: 'hs', name: 'Vai-Đầu-Vai', tag: 'VĐV ↓', dir: 'bear', priority: 100,
            startIdx: h1.idx, endIdx: h3.idx,
            pts: [ { idx: h1.idx, price: h1.price }, { idx: nl1.idx, price: nl1.price }, { idx: h2.idx, price: h2.price }, { idx: nl2.idx, price: nl2.price }, { idx: h3.idx, price: h3.price } ],
            neckline: { p1: { idx: nl1.idx, price: nl1.price }, p2: { idx: nl2.idx, price: nl2.price } },
            labelPt: { idx: h2.idx, price: h2.price }
          });
          break;
        }
      }
    }

    // 2. Inverse Head & Shoulders (Vai-Đầu-Vai Ngược Tăng)
    for (let i = lows.length - 1; i >= 2; i--) {
      const l1 = lows[i - 2], l2 = lows[i - 1], l3 = lows[i];
      if (l2.price < l1.price - atr * 0.25 && l2.price < l3.price - atr * 0.25 && tolEq(l1.price, l3.price, 1.35)) {
        const nh1 = findHighBetween(l1.idx, l2.idx);
        const nh2 = findHighBetween(l2.idx, l3.idx);
        if (nh1 && nh2) {
          out.push({
            kind: 'ihs', name: 'Vai-Đầu-Vai Ngược', tag: 'VĐV Ngược ↑', dir: 'bull', priority: 100,
            startIdx: l1.idx, endIdx: l3.idx,
            pts: [ { idx: l1.idx, price: l1.price }, { idx: nh1.idx, price: nh1.price }, { idx: l2.idx, price: l2.price }, { idx: nh2.idx, price: nh2.price }, { idx: l3.idx, price: l3.price } ],
            neckline: { p1: { idx: nh1.idx, price: nh1.price }, p2: { idx: nh2.idx, price: nh2.price } },
            labelPt: { idx: l2.idx, price: l2.price }
          });
          break;
        }
      }
    }

    // 3. Cup & Handle (Cốc & Tay Cầm Tăng)
    if (highs.length >= 2) {
      for (let i = highs.length - 1; i >= 1; i--) {
        const hR = highs[i], hL = highs[i - 1];
        const span = hR.idx - hL.idx;
        if (span < 10 || span > 120) continue;
        if (!tolEq(hL.price, hR.price, 1.15)) continue;
        const bot = findLowBetween(hL.idx, hR.idx);
        if (!bot) continue;
        const depth = Math.min(hL.price, hR.price) - bot.price;
        if (depth < atr * 1.4) continue;
        // Handle pullback after right rim
        const after = arr.slice(hR.idx + 1, Math.min(arr.length, hR.idx + 22));
        if (after.length >= 2) {
          const hLow = Math.min(...after.map(b => b.l));
          const handleIdx = hR.idx + 1 + after.findIndex(b => b.l === hLow);
          const pull = hR.price - hLow;
          if (pull >= depth * 0.12 && pull <= depth * 0.55) {
            out.push({
              kind: 'cup', name: 'Cốc & Tay Cầm', tag: 'Cốc & Tay Cầm ↑', dir: 'bull', priority: 95,
              startIdx: hL.idx, endIdx: handleIdx,
              pts: [ { idx: hL.idx, price: hL.price }, { idx: bot.idx, price: bot.price }, { idx: hR.idx, price: hR.price }, { idx: handleIdx, price: hLow } ],
              neckline: { p1: { idx: hL.idx, price: hL.price }, p2: { idx: hR.idx, price: hR.price } },
              labelPt: { idx: bot.idx, price: bot.price }
            });
            break;
          }
        }
      }
    }

    // 4. Inverse Cup & Handle (Cốc & Tay Cầm Ngược Giảm)
    if (lows.length >= 2) {
      for (let i = lows.length - 1; i >= 1; i--) {
        const lR = lows[i], lL = lows[i - 1];
        const span = lR.idx - lL.idx;
        if (span < 10 || span > 120) continue;
        if (!tolEq(lL.price, lR.price, 1.15)) continue;
        const top = findHighBetween(lL.idx, lR.idx);
        if (!top) continue;
        const depth = top.price - Math.max(lL.price, lR.price);
        if (depth < atr * 1.4) continue;
        const after = arr.slice(lR.idx + 1, Math.min(arr.length, lR.idx + 22));
        if (after.length >= 2) {
          const rHigh = Math.max(...after.map(b => b.h));
          const handleIdx = lR.idx + 1 + after.findIndex(b => b.h === rHigh);
          const pull = rHigh - lR.price;
          if (pull >= depth * 0.12 && pull <= depth * 0.55) {
            out.push({
              kind: 'icup', name: 'Cốc Ngược', tag: 'Cốc Ngược ↓', dir: 'bear', priority: 95,
              startIdx: lL.idx, endIdx: handleIdx,
              pts: [ { idx: lL.idx, price: lL.price }, { idx: top.idx, price: top.price }, { idx: lR.idx, price: lR.price }, { idx: handleIdx, price: rHigh } ],
              neckline: { p1: { idx: lL.idx, price: lL.price }, p2: { idx: lR.idx, price: lR.price } },
              labelPt: { idx: top.idx, price: top.price }
            });
            break;
          }
        }
      }
    }

    // 5. Double / Triple Top
    if (highs.length >= 2) {
      const h1 = highs[highs.length - 2], h2 = highs[highs.length - 1];
      const h0 = highs.length >= 3 ? highs[highs.length - 3] : null;
      if (h0 && tolEq(h0.price, h1.price, 0.85) && tolEq(h1.price, h2.price, 0.85) && (h2.idx - h0.idx) >= 8) {
        const nl = findLowBetween(h0.idx, h2.idx);
        out.push({
          kind: 'ttop', name: '3 Đỉnh', tag: '3 Đỉnh ↓', dir: 'bear', priority: 88,
          startIdx: h0.idx, endIdx: h2.idx,
          pts: [ { idx: h0.idx, price: h0.price }, { idx: h1.idx, price: h1.price }, { idx: h2.idx, price: h2.price } ],
          neckline: nl ? { p1: { idx: h0.idx, price: nl.price }, p2: { idx: h2.idx, price: nl.price } } : null,
          labelPt: { idx: h1.idx, price: Math.max(h0.price, h1.price, h2.price) }
        });
      } else if (tolEq(h1.price, h2.price, 0.75) && (h2.idx - h1.idx) >= 5) {
        const nl = findLowBetween(h1.idx, h2.idx);
        out.push({
          kind: 'dtop', name: '2 Đỉnh', tag: '2 Đỉnh ↓', dir: 'bear', priority: 82,
          startIdx: h1.idx, endIdx: h2.idx,
          pts: [ { idx: h1.idx, price: h1.price }, ...(nl ? [{ idx: nl.idx, price: nl.price }] : []), { idx: h2.idx, price: h2.price } ],
          neckline: nl ? { p1: { idx: h1.idx, price: nl.price }, p2: { idx: h2.idx, price: nl.price } } : null,
          labelPt: { idx: Math.round((h1.idx + h2.idx) / 2), price: Math.max(h1.price, h2.price) }
        });
      }
    }

    // 6. Double / Triple Bottom
    if (lows.length >= 2) {
      const l1 = lows[lows.length - 2], l2 = lows[lows.length - 1];
      const l0 = lows.length >= 3 ? lows[lows.length - 3] : null;
      if (l0 && tolEq(l0.price, l1.price, 0.85) && tolEq(l1.price, l2.price, 0.85) && (l2.idx - l0.idx) >= 8) {
        const nh = findHighBetween(l0.idx, l2.idx);
        out.push({
          kind: 'tbot', name: '3 Đáy', tag: '3 Đáy ↑', dir: 'bull', priority: 88,
          startIdx: l0.idx, endIdx: l2.idx,
          pts: [ { idx: l0.idx, price: l0.price }, { idx: l1.idx, price: l1.price }, { idx: l2.idx, price: l2.price } ],
          neckline: nh ? { p1: { idx: l0.idx, price: nh.price }, p2: { idx: l2.idx, price: nh.price } } : null,
          labelPt: { idx: l1.idx, price: Math.min(l0.price, l1.price, l2.price) }
        });
      } else if (tolEq(l1.price, l2.price, 0.75) && (l2.idx - l1.idx) >= 5) {
        const nh = findHighBetween(l1.idx, l2.idx);
        out.push({
          kind: 'dbot', name: '2 Đáy', tag: '2 Đáy ↑', dir: 'bull', priority: 82,
          startIdx: l1.idx, endIdx: l2.idx,
          pts: [ { idx: l1.idx, price: l1.price }, ...(nh ? [{ idx: nh.idx, price: nh.price }] : []), { idx: l2.idx, price: l2.price } ],
          neckline: nh ? { p1: { idx: l1.idx, price: nh.price }, p2: { idx: l2.idx, price: nh.price } } : null,
          labelPt: { idx: Math.round((l1.idx + l2.idx) / 2), price: Math.min(l1.price, l2.price) }
        });
      }
    }

    // 7. Triangle / Wedge (Tam giác & Cái nêm)
    if (highs.length >= 2 && lows.length >= 2) {
      const h1 = highs[highs.length - 2], h2 = highs[highs.length - 1];
      const l1 = lows[lows.length - 2], l2 = lows[lows.length - 1];
      const slopeH = (h2.price - h1.price) / Math.max(1, h2.idx - h1.idx);
      const slopeL = (l2.price - l1.price) / Math.max(1, l2.idx - l1.idx);
      const flatH = Math.abs(h2.price - h1.price) <= atr * 0.45;
      const flatL = Math.abs(l2.price - l1.price) <= atr * 0.45;
      let tag = null, name = null, dir = 'flat', prio = 70;
      if (flatH && slopeL > 0) { tag = 'Tam giác Tăng ↑'; name = 'Tam giác Tăng'; dir = 'bull'; }
      else if (flatL && slopeH < 0) { tag = 'Tam giác Giảm ↓'; name = 'Tam giác Giảm'; dir = 'bear'; }
      else if (slopeH < 0 && slopeL > 0) { tag = 'Tam giác Cân'; name = 'Tam giác Cân'; dir = 'flat'; prio = 68; }
      else if (slopeH > 0 && slopeL > 0 && slopeL > slopeH * 1.15) { tag = 'Nêm Tăng ↓'; name = 'Nêm Tăng'; dir = 'bear'; prio = 74; }
      else if (slopeH < 0 && slopeL < 0 && slopeH < slopeL * 1.15) { tag = 'Nêm Giảm ↑'; name = 'Nêm Giảm'; dir = 'bull'; prio = 74; }
      if (tag) {
        out.push({
          kind: 'tri', name, tag, dir, priority: prio,
          startIdx: Math.min(h1.idx, l1.idx), endIdx: Math.max(h2.idx, l2.idx),
          upper: { p1: h1, p2: h2 }, lower: { p1: l1, p2: l2 },
          labelPt: { idx: Math.max(h2.idx, l2.idx), price: dir === 'bull' ? Math.min(l1.price, l2.price) : Math.max(h1.price, h2.price) }
        });
      }
    }

    // Prioritize highest-value & most recent patterns (max 2 on chart to stay clean)
    return out.sort((a, b) => (b.endIdx - a.endIdx) * 0.6 + (b.priority - a.priority) * 0.4).slice(0, 2);
  }

  function detectReversalCandles(arr) {
    const out = [];
    if (!arr || arr.length < 3) return out;
    for (let i = 1; i < arr.length; i++) {
      const c = arr[i];
      const rng = Math.max(1e-6, c.h - c.l);
      const body = Math.abs(c.c - c.o);
      const uw = c.h - Math.max(c.o, c.c);
      const lw = Math.min(c.o, c.c) - c.l;
      const bodyPct = body / rng;
      const uwPct = uw / rng;
      const lwPct = lw / rng;

      // Skip micro flat candles
      const pRng = Math.max(1e-6, arr[i - 1].h - arr[i - 1].l);
      if (rng < pRng * 0.35) continue;

      if (bodyPct <= 0.1) {
        if (lwPct >= 0.65 && uwPct <= 0.18) {
          out.push({ idx: i, dir: 'bull', tag: 'DFD+', name: 'Dragonfly Doji', price: c.l });
        } else if (uwPct >= 0.65 && lwPct <= 0.18) {
          out.push({ idx: i, dir: 'bear', tag: 'GSD-', name: 'Gravestone Doji', price: c.h });
        } else if (uwPct >= 0.32 && lwPct >= 0.32) {
          out.push({ idx: i, dir: 'flat', tag: 'DOJI', name: 'Doji Đảo chiều', price: c.h });
        }
        continue;
      }
      // Pin Bar / Hammer (Bullish rejection)
      if (lwPct >= 0.56 && uwPct <= 0.22 && bodyPct <= 0.36 && lw >= body * 1.9) {
        out.push({ idx: i, dir: 'bull', tag: c.c >= c.o ? 'HAM' : 'PIN+', name: 'Bullish Pin Bar / Hammer', price: c.l });
        continue;
      }
      // Pin Bar / Shooting Star (Bearish rejection)
      if (uwPct >= 0.56 && lwPct <= 0.22 && bodyPct <= 0.36 && uw >= body * 1.9) {
        out.push({ idx: i, dir: 'bear', tag: c.c <= c.o ? 'SS' : 'PIN-', name: 'Shooting Star / Bear Pin', price: c.h });
      }
    }
    return out;
  }

  function computeDailyBias(sym = state.sym, curArr = []) {
    const d1 = state.candles[keyOf(sym, '1d')] || [];
    const arr = (curArr && curArr.length) ? curArr : (state.candles[keyOf(sym, state.tf)] || d1);
    if (!arr.length && !d1.length) return null;

    const lastPrice = (arr.length ? arr[arr.length - 1].c : d1[d1.length - 1].c);
    // Daily Open (UTC+7 00:00)
    const todayKey = utc7DayKey(arr.length ? arr[arr.length - 1].t : Date.now());
    let dailyOpen = null, dailyOpenIdx = -1;
    for (let i = arr.length - 1; i >= 0; i--) {
      if (utc7DayKey(arr[i].t) === todayKey) { dailyOpen = arr[i].o; dailyOpenIdx = i; }
      else if (dailyOpenIdx >= 0) break;
    }
    if (dailyOpen == null && d1.length) dailyOpen = d1[d1.length - 1].o;

    // PDH / PDL from D1 (previous completed daily candle)
    let pdh = null, pdl = null;
    if (d1.length >= 2) {
      pdh = d1[d1.length - 2].h;
      pdl = d1[d1.length - 2].l;
    } else if (arr.length >= 24) {
      const liqTmp = detectLiquidity(arr, state.cfg?.swingLen || 5);
      pdh = liqTmp.pdh; pdl = liqTmp.pdl;
    }

    // D1 EMA20 / EMA50 & D1 Structure
    let score = 0;
    const reasons = [];
    if (d1.length >= 25) {
      const e20 = calcEMA(d1, 20).slice(-1)[0];
      const e50 = d1.length >= 52 ? calcEMA(d1, 50).slice(-1)[0] : e20;
      const d1c = d1[d1.length - 1].c;
      if (d1c > e20 && e20 >= e50) { score += 1; reasons.push('D1 EMA+'); }
      else if (d1c < e20 && e20 <= e50) { score -= 1; reasons.push('D1 EMA-'); }
      const d1Struct = detectStructure(d1, Math.min(4, state.cfg?.swingLen || 5));
      if (d1Struct.lastBias === 'up') { score += 1; reasons.push('D1 Cấu trúc ↑'); }
      else if (d1Struct.lastBias === 'dn') { score -= 1; reasons.push('D1 Cấu trúc ↓'); }
      // Previous day body close momentum
      const prevD = d1[d1.length - 2];
      if (prevD) {
        if (prevD.c > prevD.o) { score += 1; reasons.push('Nến D1 trước xanh'); }
        else if (prevD.c < prevD.o) { score -= 1; reasons.push('Nến D1 trước đỏ'); }
      }
    }
    if (dailyOpen != null) {
      if (lastPrice > dailyOpen) { score += 1; reasons.push('Trên D-Open'); }
      else if (lastPrice < dailyOpen) { score -= 1; reasons.push('Dưới D-Open'); }
    }
    // Check PDH/PDL sweep bias
    if (pdl != null && arr.length) {
      const todayLow = Math.min(...arr.slice(Math.max(0, dailyOpenIdx)).map(b => b.l));
      if (todayLow < pdl && lastPrice > pdl) { score += 1; reasons.push('Quét PDL'); }
    }
    if (pdh != null && arr.length) {
      const todayHigh = Math.max(...arr.slice(Math.max(0, dailyOpenIdx)).map(b => b.h));
      if (todayHigh > pdh && lastPrice < pdh) { score -= 1; reasons.push('Quét PDH'); }
    }

    const bias = score >= 2 ? 'up' : (score <= -2 ? 'dn' : 'flat');
    const label = bias === 'up' ? 'TĂNG ▲' : (bias === 'dn' ? 'GIẢM ▼' : 'TRUNG LẬP →');
    return { bias, label, score, dailyOpen, dailyOpenIdx, pdh, pdl, reasons: reasons.slice(0, 3) };
  }

  // V12.2: Toàn bộ hệ thống (Auto Pivot, SMC, Fib Ext, H1/H4/M15/D1) xác định nến tạo SWING High/Low & nhãn HH/HL/LL/LH
  // bằng thân nến (body = giá đóng/mở cửa); chỉ lưu râu nến (h/l) ở .price để kéo Fibonacci/vẽ mốc.
  function detectPivots(arr, len = 5) {
    const highs = [], lows = [];
    const L = Math.max(2, Math.min(20, len | 0));
    const bHi = (b) => Math.max(Number(b.o), Number(b.c));
    const bLo = (b) => Math.min(Number(b.o), Number(b.c));
    for (let i = L; i < arr.length - L; i++) {
      const curH = bHi(arr[i]), curL = bLo(arr[i]);
      let isH = true, isL = true;
      for (let k = 1; k <= L; k++) {
        if (curH <= bHi(arr[i - k]) || curH < bHi(arr[i + k])) isH = false;
        if (curL >= bLo(arr[i - k]) || curL > bLo(arr[i + k])) isL = false;
      }
      if (isH) {
        const prev = highs[highs.length - 1];
        highs.push({
          idx: i,
          price: arr[i].h,         // Râu nến CHỈ dùng khi kéo Fibonacci / vẽ mốc
          bodyPrice: curH,         // Thân nến (open/close) dùng xác định SWING & HH/LH
          tag: !prev ? 'SH' : (curH > (prev.bodyPrice ?? prev.price) ? 'HH' : 'LH')
        });
      }
      if (isL) {
        const prev = lows[lows.length - 1];
        lows.push({
          idx: i,
          price: arr[i].l,         // Râu nến CHỈ dùng khi kéo Fibonacci / vẽ mốc
          bodyPrice: curL,         // Thân nến (open/close) dùng xác định SWING & HL/LL
          tag: !prev ? 'SL' : (curL < (prev.bodyPrice ?? prev.price) ? 'LL' : 'HL')
        });
      }
    }
    return { highs, lows };
  }

  // FVG co theo giá điền vào tính luôn râu nến (wick-shrinking) + giữ IFVG khi bị phá đóng nến hoàn toàn
  function detectFVGsAndIFVGs(arr) {
    const fvgs = [];
    const ifvgs = [];
    for (let i = 2; i < arr.length; i++) {
      const a = arr[i - 2], c = arr[i];
      // Bullish FVG
      if (c.l > a.h) {
        const origTop = c.l, origBot = a.h, size = origTop - origBot;
        let curTop = origTop;
        let filled = false, inverted = false, invIdx = -1;
        for (let j = i + 1; j < arr.length; j++) {
          // Track wick penetration inside Bullish FVG
          if (arr[j].l < curTop) curTop = Math.max(origBot, arr[j].l);
          if (arr[j].c < origBot) { inverted = true; invIdx = j; break; }
          if (curTop <= origBot + size * 0.02) { filled = true; break; }
        }
        if (inverted) {
          // Bearish IFVG retained at full size until completely closed/filled above origTop
          let ifvgGone = false;
          for (let j = invIdx + 1; j < arr.length; j++) {
            if (arr[j].c > origTop) { ifvgGone = true; break; }
          }
          if (!ifvgGone) ifvgs.push({ type: 'bear', idx: invIdx, top: origTop, bot: origBot, mid: (origTop + origBot) / 2 });
        } else if (!filled) {
          const rem = Math.round(((curTop - origBot) / Math.max(1e-6, size)) * 100);
          fvgs.push({ type: 'bull', idx: i - 1, origTop, origBot, curTop, curBot: origBot, top: curTop, bot: origBot, ce: (curTop + origBot) / 2, rem });
        }
      }
      // Bearish FVG
      if (c.h < a.l) {
        const origTop = a.l, origBot = c.h, size = origTop - origBot;
        let curBot = origBot;
        let filled = false, inverted = false, invIdx = -1;
        for (let j = i + 1; j < arr.length; j++) {
          if (arr[j].h > curBot) curBot = Math.min(origTop, arr[j].h);
          if (arr[j].c > origTop) { inverted = true; invIdx = j; break; }
          if (curBot >= origTop - size * 0.02) { filled = true; break; }
        }
        if (inverted) {
          let ifvgGone = false;
          for (let j = invIdx + 1; j < arr.length; j++) {
            if (arr[j].c < origBot) { ifvgGone = true; break; }
          }
          if (!ifvgGone) ifvgs.push({ type: 'bull', idx: invIdx, top: origTop, bot: origBot, mid: (origTop + origBot) / 2 });
        } else if (!filled) {
          const rem = Math.round(((origTop - curBot) / Math.max(1e-6, size)) * 100);
          fvgs.push({ type: 'bear', idx: i - 1, origTop, origBot, curTop: origTop, curBot, top: origTop, bot: curBot, ce: (origTop + curBot) / 2, rem });
        }
      }
    }
    return { fvgs: fvgs.slice(-7), ifvgs: ifvgs.slice(-5) };
  }

  function detectFVGs(arr) { return detectFVGsAndIFVGs(arr).fvgs; }

  // V116: Chuẩn LuxAlgo Smart Money Concepts (SMC)
  // - Swing OB: chỉ sinh khi giá ĐÓNG CỬA phá vỡ cấu trúc Swing lớn (BOS/CHoCH theo swingLen)
  // - Internal OB (IOB): sinh khi giá ĐÓNG CỬA phá vỡ cấu trúc Internal (BOS/CHoCH theo iobLen)
  // - Chọn nến có parsedLow thấp nhất (Bullish) hoặc parsedHigh cao nhất (Bearish) giữa pivot bị phá và nến break
  // - Vô hiệu hóa (mitigate/break): CHỈ tính theo giá ĐÓNG CỬA (close < bot / close > top), KHÔNG dùng râu high/low
  function _buildLuxAlgoObs(arr, structLen = 5, limit = 4, excludeIdxs = null) {
    if (!arr || arr.length < Math.max(20, structLen * 3)) return [];
    const st = typeof detectStructure === 'function' ? detectStructure(arr, structLen) : { events: [] };
    const atrArr = calcATR(arr, Math.min(200, Math.max(14, Math.floor(arr.length / 2))));
    const obs = [];
    const seen = new Set();

    for (const e of (st.events || [])) {
      const bIdx = e.breakIdx;
      const pIdx = e.pivotIdx;
      if (bIdx == null || pIdx == null || bIdx <= pIdx || bIdx >= arr.length) continue;
      // Xác nhận phá vỡ bằng giá đóng cửa
      const isBull = e.dir === 'bull' || e.side === 'bull' || (e.kind && e.kind.includes('bull')) || e.type?.includes('Bull');
      const isBear = e.dir === 'bear' || e.side === 'bear' || (e.kind && e.kind.includes('bear')) || e.type?.includes('Bear');
      const dir = isBull ? 'bull' : (isBear ? 'bear' : (arr[bIdx].c >= arr[bIdx].o ? 'bull' : 'bear'));

      let obIdx = pIdx;
      let extreme = dir === 'bull' ? Infinity : -Infinity;
      for (let i = Math.max(0, pIdx); i < bIdx; i++) {
        const bar = arr[i];
        const atr = atrArr[i] || (bar.c * 0.004);
        const isHighVol = (bar.h - bar.l) >= (2 * atr);
        const parsedH = isHighVol ? bar.l : bar.h;
        const parsedL = isHighVol ? bar.h : bar.l;
        if (dir === 'bull' && parsedL < extreme) { extreme = parsedL; obIdx = i; }
        if (dir === 'bear' && parsedH > extreme) { extreme = parsedH; obIdx = i; }
      }
      if (seen.has(obIdx) || (excludeIdxs && excludeIdxs.has(obIdx))) continue;

      const obBar = arr[obIdx];
      const top = obBar.h, bot = obBar.l;
      // Vô hiệu hóa CHỈ khi giá ĐÓNG CỬA xuyên qua biên đối diện (close < bot / close > top)
      let broken = false;
      for (let j = bIdx + 1; j < arr.length; j++) {
        if (dir === 'bull' ? (arr[j].c < bot) : (arr[j].c > top)) { broken = true; break; }
      }
      if (!broken) {
        seen.add(obIdx);
        obs.push({ type: dir, idx: obIdx, top, bot, mid: (top + bot) / 2, breakIdx: bIdx });
      }
    }
    return obs.slice(-limit);
  }

  function detectOBs(arr, mult = 1.15, limit = 4) {
    const swLen = Math.max(5, state?.cfg?.swingLen || 5);
    return _buildLuxAlgoObs(arr, swLen, limit, null);
  }

  function detectIOBs(arr, lookback = 3) {
    const swLen = Math.max(5, state?.cfg?.swingLen || 5);
    const iLen = Math.max(2, Math.min(swLen - 1, lookback | 0));
    const swObs = _buildLuxAlgoObs(arr, swLen, 12, null);
    const swIdxs = new Set(swObs.map(o => o.idx));
    return _buildLuxAlgoObs(arr, iLen, 4, swIdxs);
  }

  // V8.0 Non-Repainting Swing Hierarchy (Major 5/5, Intermediate 3/3, Internal 2/2, optional Minor 1/1)
  function _detectSwingLevelV8(arr, levelName, left, right, minAtrMult, atrArr, opts = {}) {
    const symbol = opts.symbol || '';
    const timeframe = opts.timeframe || '';
    const L = Math.max(1, left | 0);
    const R = Math.max(1, right | 0);
    const highs = [];
    const lows = [];
    if (!arr || arr.length < L + R + 1) return { highs, lows, all: [] };

    for (let i = L; i < arr.length - R; i++) {
      // V12.3: Xác định SWING & nhãn HH/LH/LL/HL hoàn toàn theo thân nến (body = open/close);
      // không tính râu nến quét qua — chỉ lưu râu (h/l) ở .price để kéo Fibonacci / vẽ chấm mốc.
      const _bHi = (b) => Math.max(Number(b.o), Number(b.c));
      const _bLo = (b) => Math.min(Number(b.o), Number(b.c));
      const curBHi = _bHi(arr[i]), curBLo = _bLo(arr[i]);
      let isH = true, isL = true;
      let winMin = curBLo, winMax = curBHi;
      for (let k = 1; k <= L; k++) {
        const lHi = _bHi(arr[i - k]), lLo = _bLo(arr[i - k]);
        if (curBHi <= lHi) isH = false;
        if (curBLo >= lLo) isL = false;
        if (lLo < winMin) winMin = lLo;
        if (lHi > winMax) winMax = lHi;
      }
      for (let k = 1; k <= R; k++) {
        const rHi = _bHi(arr[i + k]), rLo = _bLo(arr[i + k]);
        if (curBHi < rHi) isH = false;
        if (curBLo > rLo) isL = false;
        if (rLo < winMin) winMin = rLo;
        if (rHi > winMax) winMax = rHi;
      }
      const atr = (atrArr && atrArr[i]) || (arr[i].c * 0.004);
      const confirmIdx = i + R;
      const pivotTime = arr[i].t ?? i;
      const confirmedAtTime = arr[confirmIdx]?.t ?? confirmIdx;

      if (isH && ((curBHi - winMin) >= minAtrMult * atr)) {
        const prev = highs[highs.length - 1] || null;
        const swingType = !prev ? 'SH' : (curBHi > (prev.bodyPrice ?? prev.price) ? 'HH' : 'LH');
        highs.push({
          swingId: `${levelName}_H_${pivotTime}_${i}`,
          symbol,
          timeframe,
          level: levelName,
          kind: 'H',
          idx: i,
          price: arr[i].h,
          bodyPrice: curBHi,
          pivotTime,
          confirmedAt: confirmIdx,
          confirmIdx,
          confirmedAtTime,
          pivotLeft: L,
          pivotRight: R,
          swingType,
          tag: swingType,
          previousSwingId: prev ? prev.swingId : null,
          status: 'CONFIRMED',
          broken: false
        });
      }
      if (isL && ((winMax - curBLo) >= minAtrMult * atr)) {
        const prev = lows[lows.length - 1] || null;
        const swingType = !prev ? 'SL' : (curBLo < (prev.bodyPrice ?? prev.price) ? 'LL' : 'HL');
        lows.push({
          swingId: `${levelName}_L_${pivotTime}_${i}`,
          symbol,
          timeframe,
          level: levelName,
          kind: 'L',
          idx: i,
          price: arr[i].l,
          bodyPrice: curBLo,
          pivotTime,
          confirmedAt: confirmIdx,
          confirmIdx,
          confirmedAtTime,
          pivotLeft: L,
          pivotRight: R,
          swingType,
          tag: swingType,
          previousSwingId: prev ? prev.swingId : null,
          status: 'CONFIRMED',
          broken: false
        });
      }
    }
    const all = [...highs, ...lows].sort((a, b) => (a.confirmedAt - b.confirmedAt) || (a.idx - b.idx));
    return { highs, lows, all };
  }

  function detectSwingHierarchyV8(arr, opts = {}) {
    if (!arr || arr.length < 15) {
      return { major: { highs: [], lows: [], all: [] }, intermediate: { highs: [], lows: [], all: [] }, internal: { highs: [], lows: [], all: [] }, minor: null };
    }
    const atrArr = calcATR(arr, 14);
    const major = _detectSwingLevelV8(arr, 'MAJOR', 5, 5, 1.0, atrArr, opts);
    const intermediate = _detectSwingLevelV8(arr, 'INTERMEDIATE', 3, 3, 0.5, atrArr, opts);
    const internal = _detectSwingLevelV8(arr, 'INTERNAL', 2, 2, 0.25, atrArr, opts);
    const minor = opts.includeMinor ? _detectSwingLevelV8(arr, 'MINOR', 1, 1, 0.0, atrArr, opts) : null;
    return { major, intermediate, internal, minor };
  }

  // V8.0 SMC Structure Detection: Non-repainting pivots, UNKNOWN/INIT_BREAK, AMBIGUOUS, Protected H/L, Wick-Sweep vs Close-Break
  function detectStructure(arr, swingLen = 5, opts = {}) {
    const emptyRes = {
      events: [], allEvents: [], sweeps: [], ambiguousEvents: [],
      lastBias: 'flat', stateBias: 'UNKNOWN',
      protectedHigh: null, protectedLow: null,
      lastEvent: null, lastBos: null, lastChoch: null, lastMss: null,
      ruleVersion: 'V8.0'
    };
    if (!arr || arr.length < Math.max(20, swingLen * 3)) return emptyRes;

    const L = Math.max(2, Math.min(20, swingLen | 0));
    const atrArr = calcATR(arr, 14);
    const symbol = opts.symbol || '';
    const timeframe = opts.timeframe || '';
    const levelName = opts.level || (L >= 5 ? 'MAJOR' : (L >= 3 ? 'INTERMEDIATE' : 'INTERNAL'));
    const minAtrMult = (typeof opts.minAtrMult === 'number') ? opts.minAtrMult : 0.0;

    // Build strictly non-repainting confirmed swings (same-level HH/LH/HL/LL comparison)
    const lv = _detectSwingLevelV8(arr, levelName, L, L, minAtrMult, atrArr, { symbol, timeframe });
    const allPiv = lv.all;

    const events = [];
    const sweeps = [];
    const ambiguousEvents = [];
    const seenEventKeys = new Set();

    let stateBias = 'UNKNOWN'; // V8 states: UNKNOWN | BULLISH | BEARISH | RANGE | TRANSITION
    let bias = 'flat';         // Backward-compatible: 'up' | 'dn' | 'flat'
    let activeH = null, activeL = null;
    let protectedHigh = null, protectedLow = null;
    let pCursor = 0;

    const emitEvent = (ev) => {
      const dedupKey = `${ev.eventType}_${ev.swingId}_${ev.breakIdx}`;
      if (seenEventKeys.has(dedupKey)) return;
      seenEventKeys.add(dedupKey);
      events.push(ev);
      if (ev.eventType === 'AMBIGUOUS') ambiguousEvents.push(ev);
    };

    for (let i = L * 2; i < arr.length; i++) {
      while (pCursor < allPiv.length && allPiv[pCursor].confirmIdx <= i) {
        const p = allPiv[pCursor++];
        if (p.kind === 'H') activeH = { ...p, broken: false, status: 'CONFIRMED' };
        else activeL = { ...p, broken: false, status: 'CONFIRMED' };
      }

      const c = arr[i];
      const candleTime = c.t ?? i;
      const atr = atrArr[i] || (c.c * 0.004);
      const body = Math.abs(c.c - c.o);
      const rng = Math.max(1e-6, c.h - c.l);
      const bodyToAtr = atr > 0 ? body / atr : 0;
      const bodyToRange = body / rng;
      // V8.0 MSS Displacement baseline: body >= 1.0 * ATR AND body / range >= 0.55
      const isDisp = body >= atr * 1.0 && bodyToRange >= 0.55;
      const dispMetrics = {
        body: +body.toFixed(6),
        range: +rng.toFixed(6),
        atr: +atr.toFixed(6),
        bodyToAtr: +bodyToAtr.toFixed(3),
        bodyToRange: +bodyToRange.toFixed(3),
        isDisplacement: isDisp
      };

      // V13.1: Toàn bộ so sánh High/Low & xác nhận phá vỡ (BOS/CHoCH/MSS) dùng THÂN NẾN (bodyPrice)
      const _actHLvl = activeH ? (Number.isFinite(activeH.bodyPrice) ? activeH.bodyPrice : activeH.price) : null;
      const _actLLvl = activeL ? (Number.isFinite(activeL.bodyPrice) ? activeL.bodyPrice : activeL.price) : null;
      const _protHLvl = protectedHigh ? (Number.isFinite(protectedHigh.bodyPrice) ? protectedHigh.bodyPrice : protectedHigh.price) : null;
      const _protLLvl = protectedLow ? (Number.isFinite(protectedLow.bodyPrice) ? protectedLow.bodyPrice : protectedLow.price) : null;
      // Wick-through liquidity sweeps (râu vượt thân swing nhưng đóng cửa lại bên trong thân swing)
      if (activeH && !activeH.broken && c.h > _actHLvl && c.c <= _actHLvl) {
        sweeps.push({
          kind: 'SWEEP_HIGH',
          dir: 'dn',
          swingId: activeH.swingId,
          levelPrice: _actHLvl,
          wickPrice: c.h,
          closePrice: c.c,
          pivotIdx: activeH.idx,
          breakIdx: i,
          candleTime,
          confirmedAt: i,
          ruleVersion: 'V8.0'
        });
      }
      if (activeL && !activeL.broken && c.l < _actLLvl && c.c >= _actLLvl) {
        sweeps.push({
          kind: 'SWEEP_LOW',
          dir: 'up',
          swingId: activeL.swingId,
          levelPrice: _actLLvl,
          wickPrice: c.l,
          closePrice: c.c,
          pivotIdx: activeL.idx,
          breakIdx: i,
          candleTime,
          confirmedAt: i,
          ruleVersion: 'V8.0'
        });
      }

      // Check close breaks on BOTH sides simultaneously BEFORE mutating state
      const breakUp = Boolean(activeH && !activeH.broken && c.c > _actHLvl);
      const breakDn = Boolean(activeL && !activeL.broken && c.c < _actLLvl);
      const biasBefore = stateBias;

      // V8.0 Ambiguous Break: single candle closes beyond both active extremes
      if (breakUp && breakDn) {
        activeH.broken = true; activeH.status = 'BROKEN';
        activeL.broken = true; activeL.status = 'BROKEN';
        stateBias = 'TRANSITION';
        bias = 'flat';
        emitEvent({
          eventId: `AMB_${candleTime}_${i}`,
          eventType: 'AMBIGUOUS',
          type: 'ambiguous',
          tag: 'AMB',
          isMss: false,
          dir: 'ambiguous',
          direction: 'AMBIGUOUS',
          symbol, timeframe,
          swingId: `${activeH.swingId}|${activeL.swingId}`,
          levelPrice: c.c,
          price: c.c,
          breakPrice: c.c,
          pivotIdx: Math.min(activeH.idx, activeL.idx),
          breakIdx: i,
          candleTime,
          confirmedAt: i,
          confirmationMode: 'CLOSE',
          displacementMetrics: dispMetrics,
          disp: isDisp,
          biasBefore,
          biasAfter: stateBias,
          isProtectedBreak: false,
          ruleVersion: 'V8.0'
        });
        continue;
      }

      if (breakUp) {
        let eventType, type, tag, isMss = false, isProtectedBreak = false;
        if (stateBias === 'UNKNOWN') {
          // First break when bias is UNKNOWN -> INIT_BREAK (Structure Discovery), NOT BOS
          eventType = 'INIT_BREAK';
          type = 'init';
          tag = 'INIT';
          stateBias = 'BULLISH';
          bias = 'up';
          protectedLow = activeL ? { ...activeL, status: 'PROTECTED' } : protectedLow;
        } else if (stateBias === 'BEARISH') {
          const hitsProtected = !protectedHigh || _actHLvl >= _protHLvl;
          isProtectedBreak = hitsProtected;
          isMss = isDisp;
          eventType = isDisp ? 'MSS' : 'CHoCH';
          type = 'choch';
          tag = isDisp ? 'MSS' : 'CHoCH';
          if (hitsProtected) {
            if (protectedHigh) protectedHigh.status = 'INVALIDATED';
            stateBias = 'BULLISH';
            bias = 'up';
            protectedLow = activeL ? { ...activeL, status: 'PROTECTED' } : protectedLow;
            protectedHigh = null;
          } else {
            stateBias = 'TRANSITION';
          }
        } else if (stateBias === 'BULLISH') {
          eventType = 'BOS';
          type = 'bos';
          tag = 'BOS';
          bias = 'up';
          if (activeL && (!protectedLow || _actLLvl > _protLLvl)) {
            protectedLow = { ...activeL, status: 'PROTECTED' };
          }
        } else {
          // RANGE or TRANSITION resolving upward with close break
          isMss = isDisp;
          eventType = isDisp ? 'MSS' : 'CHoCH';
          type = 'choch';
          tag = isDisp ? 'MSS' : 'CHoCH';
          stateBias = 'BULLISH';
          bias = 'up';
          protectedLow = activeL ? { ...activeL, status: 'PROTECTED' } : protectedLow;
        }
        activeH.broken = true; activeH.status = 'BROKEN';
        emitEvent({
          eventId: `${eventType}_${activeH.swingId}_${i}`,
          eventType,
          type,
          tag,
          isMss,
          dir: 'up',
          direction: 'BULLISH',
          symbol, timeframe,
          swingId: activeH.swingId,
          levelPrice: _actHLvl,
          price: _actHLvl,
          wickPrice: activeH.price,
          breakPrice: c.c,
          pivotIdx: activeH.idx,
          breakIdx: i,
          candleTime,
          confirmedAt: i,
          confirmationMode: 'CLOSE',
          displacementMetrics: dispMetrics,
          disp: isDisp,
          biasBefore,
          biasAfter: stateBias,
          isProtectedBreak,
          ruleVersion: 'V8.0'
        });
      }

      if (breakDn) {
        let eventType, type, tag, isMss = false, isProtectedBreak = false;
        if (stateBias === 'UNKNOWN') {
          // First break when bias is UNKNOWN -> INIT_BREAK (Structure Discovery), NOT BOS
          eventType = 'INIT_BREAK';
          type = 'init';
          tag = 'INIT';
          stateBias = 'BEARISH';
          bias = 'dn';
          protectedHigh = activeH ? { ...activeH, status: 'PROTECTED' } : protectedHigh;
        } else if (stateBias === 'BULLISH') {
          const hitsProtected = !protectedLow || _actLLvl <= _protLLvl;
          isProtectedBreak = hitsProtected;
          isMss = isDisp;
          eventType = isDisp ? 'MSS' : 'CHoCH';
          type = 'choch';
          tag = isDisp ? 'MSS' : 'CHoCH';
          if (hitsProtected) {
            if (protectedLow) protectedLow.status = 'INVALIDATED';
            stateBias = 'BEARISH';
            bias = 'dn';
            protectedHigh = activeH ? { ...activeH, status: 'PROTECTED' } : protectedHigh;
            protectedLow = null;
          } else {
            stateBias = 'TRANSITION';
          }
        } else if (stateBias === 'BEARISH') {
          eventType = 'BOS';
          type = 'bos';
          tag = 'BOS';
          bias = 'dn';
          if (activeH && (!protectedHigh || _actHLvl < _protHLvl)) {
            protectedHigh = { ...activeH, status: 'PROTECTED' };
          }
        } else {
          // RANGE or TRANSITION resolving downward with close break
          isMss = isDisp;
          eventType = isDisp ? 'MSS' : 'CHoCH';
          type = 'choch';
          tag = isDisp ? 'MSS' : 'CHoCH';
          stateBias = 'BEARISH';
          bias = 'dn';
          protectedHigh = activeH ? { ...activeH, status: 'PROTECTED' } : protectedHigh;
        }
        activeL.broken = true; activeL.status = 'BROKEN';
        emitEvent({
          eventId: `${eventType}_${activeL.swingId}_${i}`,
          eventType,
          type,
          tag,
          isMss,
          dir: 'dn',
          direction: 'BEARISH',
          symbol, timeframe,
          swingId: activeL.swingId,
          levelPrice: _actLLvl,
          price: _actLLvl,
          wickPrice: activeL.price,
          breakPrice: c.c,
          pivotIdx: activeL.idx,
          breakIdx: i,
          candleTime,
          confirmedAt: i,
          confirmationMode: 'CLOSE',
          displacementMetrics: dispMetrics,
          disp: isDisp,
          biasBefore,
          biasAfter: stateBias,
          isProtectedBreak,
          ruleVersion: 'V8.0'
        });
      }
    }

    const recent = events.slice(-14);
    const lastEvent = recent[recent.length - 1] || null;
    const lastBos = recent.slice().reverse().find(e => e.type === 'bos') || null;
    const lastChoch = recent.slice().reverse().find(e => e.type === 'choch') || null;
    const lastMss = recent.slice().reverse().find(e => e.isMss || e.type === 'choch') || null;
    return {
      events: recent,
      allEvents: events,
      sweeps: sweeps.slice(-20),
      ambiguousEvents,
      lastBias: bias,
      stateBias,
      protectedHigh,
      protectedLow,
      lastEvent,
      lastBos,
      lastChoch,
      lastMss,
      ruleVersion: 'V8.0'
    };
  }

  // V8.1 Wave Intelligence: Build non-calendar Wave Registry from confirmed H1 structure events
  function buildWaveRegistryV8(h1Arr, sym = 'XAUUSD', parentTf = '1h') {
    if (!h1Arr || h1Arr.length < 25) return { waves: [], structure: null };
    const st = detectStructure(h1Arr, 5, { symbol: sym, timeframe: parentTf, level: 'MAJOR' });
    const events = st.allEvents || [];
    const waves = [];
    let active = null;
    let seq = 0;

    const nextId = () => `W${String(++seq).padStart(3, '0')}`;
    const closeActive = (endTime, reason) => {
      if (!active) return;
      active.endTime = endTime;
      active.status = reason === 'COMPLETED' ? 'CLOSED' : 'INVALIDATED';
      active.invalidationReason = reason;
      active = null;
    };

    for (const ev of events) {
      const evDir = ev.direction === 'BULLISH' ? 'BULLISH' : (ev.direction === 'BEARISH' ? 'BEARISH' : null);
      if (ev.eventType === 'AMBIGUOUS') {
        closeActive(ev.candleTime, 'AMBIGUOUS_BREAK');
        continue;
      }
      if (ev.eventType === 'INIT_BREAK') {
        closeActive(ev.candleTime, 'INIT_RESET');
        if (evDir) {
          active = {
            waveId: nextId(),
            symbol: sym,
            direction: evDir,
            parentTf,
            startTime: ev.candleTime,
            endTime: null,
            status: 'ACTIVE',
            invalidationReason: null,
            structureAnchor: { eventId: ev.eventId, eventType: ev.eventType, swingId: ev.swingId, levelPrice: ev.levelPrice },
            bosCount: 0,
            lastEventId: ev.eventId,
            lastEventTime: ev.candleTime
          };
          waves.push(active);
        }
        continue;
      }
      if (ev.eventType === 'BOS') {
        // Continuation extends the SAME Wave ID (never resets at 00:00 or new day)
        if (active && evDir === active.direction) {
          active.bosCount += 1;
          active.lastEventId = ev.eventId;
          active.lastEventTime = ev.candleTime;
        } else if (evDir) {
          closeActive(ev.candleTime, 'STRUCTURE_SHIFT');
          active = {
            waveId: nextId(),
            symbol: sym,
            direction: evDir,
            parentTf,
            startTime: ev.candleTime,
            endTime: null,
            status: 'ACTIVE',
            invalidationReason: null,
            structureAnchor: { eventId: ev.eventId, eventType: ev.eventType, swingId: ev.swingId, levelPrice: ev.levelPrice },
            bosCount: 0,
            lastEventId: ev.eventId,
            lastEventTime: ev.candleTime
          };
          waves.push(active);
        }
        continue;
      }
      if (ev.eventType === 'CHoCH' || ev.eventType === 'MSS') {
        const flipsDir = Boolean(active && evDir && evDir !== active.direction);
        if (ev.isProtectedBreak || flipsDir || !active) {
          closeActive(ev.candleTime, ev.eventType);
          if (evDir) {
            active = {
              waveId: nextId(),
              symbol: sym,
              direction: evDir,
              parentTf,
              startTime: ev.candleTime,
              endTime: null,
              status: 'ACTIVE',
              invalidationReason: null,
              structureAnchor: { eventId: ev.eventId, eventType: ev.eventType, swingId: ev.swingId, levelPrice: ev.levelPrice },
              bosCount: 0,
              lastEventId: ev.eventId,
              lastEventTime: ev.candleTime
            };
            waves.push(active);
          }
        } else {
          // Non-protected internal pullback stays tied to current wave until protected break
          active.lastEventId = ev.eventId;
          active.lastEventTime = ev.candleTime;
        }
      }
    }
    return { waves, structure: st };
  }

  // V8.1 Option B (Group & Label): Keep ALL trades, attach Wave ID, Setup ID & duplicate status
  function annotateSignalsWithWaveV8(signals, sym = 'XAUUSD', h1Arr = []) {
    const reg = buildWaveRegistryV8(h1Arr, sym, '1h');
    const waves = reg.waves;
    const priceStep = sym === 'BTCUSDT' ? 250 : 10;

    const findWaveAt = (t) => {
      for (let i = waves.length - 1; i >= 0; i--) {
        const w = waves[i];
        if (t >= w.startTime && (w.endTime == null || t <= w.endTime)) return w;
      }
      return null;
    };

    const chrono = (signals || []).slice().sort((a, b) => (a.time || 0) - (b.time || 0));
    const seenEventKeys = new Map();     // exact event dup -> first signalId
    const seenSetupKeys = new Map();     // waveId + fingerprint -> { setupId, firstSigId }
    const seenWaveDirs = new Map();      // waveId + dir -> first signalId
    let setupSeq = 0;

    for (const s of chrono) {
      const t = s.time || 0;
      const dir = s.side === 'long' ? 'BULLISH' : 'BEARISH';
      const w = findWaveAt(t);
      const waveId = w ? w.waveId : 'W000';
      const setupTag = String(s.srcSetupLbl || s.setup || s.ictTag || 'STD').replace(/\s+/g, '_').toUpperCase();
      const entryBucket = Number.isFinite(s.entry) ? Math.round(s.entry / priceStep) * priceStep : 0;
      const sigId = s.id || `${sym}_${s.tf || '15m'}_${dir}_${t}_${entryBucket}`;
      const evKey = `${sym}|${dir}|${s.tf || '15m'}|${t}|${entryBucket}`;
      const fp = `${sym}|${dir}|${setupTag}|${s.tf || '15m'}|${entryBucket}`;
      const setupKey = `${waveId}|${fp}`;
      const wdKey = `${waveId}|${dir}`;

      let duplicateStatus = 'independent_setup';
      let duplicateOf = null;
      let setupId = null;

      if (seenEventKeys.has(evKey)) {
        duplicateStatus = 'duplicate_of';
        duplicateOf = seenEventKeys.get(evKey);
        setupId = seenSetupKeys.get(setupKey)?.setupId || `S${String(setupSeq).padStart(3, '0')}`;
      } else if (seenSetupKeys.has(setupKey)) {
        duplicateStatus = 'same_setup';
        duplicateOf = seenSetupKeys.get(setupKey).firstSigId;
        setupId = seenSetupKeys.get(setupKey).setupId;
      } else {
        setupId = `S${String(++setupSeq).padStart(3, '0')}`;
        seenSetupKeys.set(setupKey, { setupId, firstSigId: sigId });
        if (w && seenWaveDirs.has(wdKey)) {
          duplicateStatus = 'same_wave';
          duplicateOf = seenWaveDirs.get(wdKey);
        } else {
          duplicateStatus = 'independent_setup';
          seenWaveDirs.set(wdKey, sigId);
        }
      }
      if (!seenEventKeys.has(evKey)) seenEventKeys.set(evKey, sigId);

      s.waveId = waveId;
      s.waveDir = w ? w.direction : 'UNKNOWN';
      s.setupId = setupId;
      s.setupFingerprint = fp;
      s.duplicateStatus = duplicateStatus;
      s.duplicateOf = duplicateOf;
    }

    return computeWaveAnalyticsV8(chrono, waves);
  }

  function computeWaveAnalyticsV8(signals, waves = []) {
    const list = signals || [];
    const closed = list.filter(s => s.status === 'win' || s.status === 'loss');
    const tradeWins = closed.filter(s => s.status === 'win').length;
    const tradeLosses = closed.filter(s => s.status === 'loss').length;
    // V8.3: Tách planned_RR (RR mục tiêu) vs realized_R (mô hình chốt từng phần 50%/30%/20% - 0.05R phí/spread)
    const rOf = (s) => {
      if (Number.isFinite(s.realized_R)) return s.realized_R;
      const risk = Math.abs((s.entry ?? 0) - (s.sl ?? 0));
      const costR = 0.05;
      if (s.status === 'loss') return -(1.0 + costR);
      if (s.status !== 'win') return 0;
      const rr1 = (risk > 0 && s.tp1 != null) ? Math.abs(s.tp1 - s.entry) / risk : Number(s.rr || 1.3);
      const rr2 = (risk > 0 && s.tp2 != null) ? Math.abs(s.tp2 - s.entry) / risk : rr1;
      const rr3 = (risk > 0 && s.tp3 != null) ? Math.abs(s.tp3 - s.entry) / risk : rr2;
      if (s.hitTp3) return +(0.50 * rr1 + 0.30 * rr2 + 0.20 * rr3 - costR).toFixed(3);
      if (s.hitTp2) return +(0.50 * rr1 + 0.30 * rr2 - costR).toFixed(3);
      return +(0.50 * rr1 - costR).toFixed(3);
    };

    // Group by Setup ID
    const setupMap = new Map();
    const waveMap = new Map();
    let cumR = 0, peakR = 0, maxDdR = 0, sumR = 0;

    for (const s of list) {
      const sid = s.setupId || 'S000';
      if (!setupMap.has(sid)) setupMap.set(sid, []);
      setupMap.get(sid).push(s);

      const wid = s.waveId || 'W000';
      if (!waveMap.has(wid)) waveMap.set(wid, []);
      waveMap.get(wid).push(s);

      if (s.status === 'win' || s.status === 'loss') {
        const r = rOf(s);
        sumR += r;
        cumR += r;
        if (cumR > peakR) peakR = cumR;
        const dd = peakR - cumR;
        if (dd > maxDdR) maxDdR = dd;
      }
    }

    let setupWins = 0, setupLosses = 0, setupSumR = 0;
    for (const arr of setupMap.values()) {
      const cl = arr.filter(x => x.status === 'win' || x.status === 'loss');
      if (!cl.length) continue;
      // Representative = first closed trade in setup (Option B/C transparent rule)
      const rep = cl[0];
      const sr = cl.reduce((a, x) => a + rOf(x), 0) / cl.length;
      setupSumR += sr;
      if (rep.status === 'win') setupWins++;
      else setupLosses++;
    }

    let waveWins = 0, waveLosses = 0;
    for (const arr of waveMap.values()) {
      const cl = arr.filter(x => x.status === 'win' || x.status === 'loss');
      if (!cl.length) continue;
      const netWaveR = cl.reduce((a, x) => a + rOf(x), 0);
      if (netWaveR > 0) waveWins++;
      else waveLosses++;
    }

    const closedSetups = setupWins + setupLosses;
    const closedWaves = waveWins + waveLosses;
    const sameWaveCount = list.filter(s => s.duplicateStatus === 'same_wave' || s.duplicateStatus === 'same_setup' || s.duplicateStatus === 'duplicate_of').length;

    return {
      totalTrades: list.length,
      closedTrades: closed.length,
      tradeWins,
      tradeLosses,
      tradeWr: closed.length > 0 ? Math.round((tradeWins / closed.length) * 100) : 0,
      totalSetups: setupMap.size,
      closedSetups,
      setupWins,
      setupLosses,
      setupWr: closedSetups > 0 ? Math.round((setupWins / closedSetups) * 100) : 0,
      totalWaves: waveMap.size,
      closedWaves,
      waveWins,
      waveLosses,
      waveWr: closedWaves > 0 ? Math.round((waveWins / closedWaves) * 100) : 0,
      sameWaveCount,
      avgR: closed.length > 0 ? +(sumR / closed.length).toFixed(2) : 0,
      expectancyTradeR: closed.length > 0 ? +(sumR / closed.length).toFixed(2) : 0,
      expectancySetupR: closedSetups > 0 ? +(setupSumR / closedSetups).toFixed(2) : 0,
      maxDrawdownR: +maxDdR.toFixed(2),
      waves
    };
  }

  // V8.7: Hàm xử lý chung duy nhất thứ tự chạm SL / TP1 / TP2 / TP3 trên 1 nến OHLC (dùng chung giữa Audit & Backtest)
  function resolveBarOutcomeV87(side, bar, sl, tp1, tp2 = null, tp3 = null) {
    if (!bar) return { outcome: 'UNKNOWN', hitSl: false, hitTp1: false, hitTp2: false, hitTp3: false, exitPrice: null, barTime: null };
    const isLong = side === 'long';
    const hitSl = Number.isFinite(+sl) && (isLong ? bar.l <= +sl : bar.h >= +sl);
    const hitTp1 = Number.isFinite(+tp1) && (isLong ? bar.h >= +tp1 : bar.l <= +tp1);
    const hitTp2 = tp2 != null && Number.isFinite(+tp2) && (isLong ? bar.h >= +tp2 : bar.l <= +tp2);
    const hitTp3 = tp3 != null && Number.isFinite(+tp3) && (isLong ? bar.h >= +tp3 : bar.l <= +tp3);
    if (hitSl && (hitTp1 || hitTp2 || hitTp3)) {
      return { outcome: 'AMBIGUOUS_BAR', hitSl: true, hitTp1, hitTp2, hitTp3, exitPrice: null, barTime: bar.t ?? null };
    }
    if (hitSl) return { outcome: 'SL', hitSl: true, hitTp1: false, hitTp2: false, hitTp3: false, exitPrice: +sl, barTime: bar.t ?? null };
    if (hitTp3) return { outcome: 'TP3', hitSl: false, hitTp1: true, hitTp2: true, hitTp3: true, exitPrice: +tp3, barTime: bar.t ?? null };
    if (hitTp2) return { outcome: 'TP2', hitSl: false, hitTp1: true, hitTp2: true, hitTp3: false, exitPrice: +tp2, barTime: bar.t ?? null };
    if (hitTp1) return { outcome: 'TP1', hitSl: false, hitTp1: true, hitTp2: false, hitTp3: false, exitPrice: +tp1, barTime: bar.t ?? null };
    return { outcome: 'NONE', hitSl: false, hitTp1: false, hitTp2: false, hitTp3: false, exitPrice: null, barTime: bar.t ?? null };
  }

  // V8.2 Audit Trail & Timeline Integrity (event_id, created_at, updated_at, event_at, closed_at, duration_seconds, data_source, audit_log)
  function applyAuditTrailV82(signals, sym = 'XAUUSD', nowTs = Date.now(), opts = {}) {
    const list = signals || [];
    const dataSource = sym === 'BTCUSDT' ? 'Binance' : 'Twelve Data XAU/USD';
    const seenEventIds = new Set();
    let missingClosedAt = 0;
    let unexpectedClosedAt = 0;
    let staleCount = 0;
    let duplicateCount = 0;
    let lossTraceCount = 0;
    const isTerminal = (st) => st === 'win' || st === 'loss' || st === 'be' || st === 'expired' || st === 'cancelled' || st === 'closed_early';

    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const st = s.status || 'unknown';
      const createdAt = Number.isFinite(s.created_at) ? s.created_at : (Number.isFinite(s.time) ? s.time : nowTs);
      const eventAt = Number.isFinite(s.event_at) ? s.event_at : (Number.isFinite(s.time) ? s.time : createdAt);
      const rawClosedAt = Number.isFinite(s.closed_at) ? s.closed_at : (Number.isFinite(s.closeTime) ? s.closeTime : null);
      const term = isTerminal(st);
      const closedAt = term ? rawClosedAt : null;
      const updatedAt = term && closedAt != null ? Math.max(createdAt, closedAt) : Math.max(createdAt, Number(s.updated_at || nowTs));
      const durationSec = (term && closedAt != null && closedAt >= createdAt) ? Math.round((closedAt - createdAt) / 1000) : null;

      // Deterministic unique event_id (never reused within list)
      let baseId = s.event_id || s.id || `${sym}_${s.tf || '15m'}_${s.side || 'x'}_${eventAt}_${Math.round((s.entry || 0) * 100)}`;
      let evId = String(baseId);
      let salt = 1;
      while (seenEventIds.has(evId)) {
        evId = `${baseId}_d${salt++}`;
      }
      seenEventIds.add(evId);

      // Append-only audit_log (preserve prior entries if already recorded)
      const log = Array.isArray(s.audit_log) ? s.audit_log.slice() : [];
      const hasStep = (step) => log.some(e => e.event === step);
      const pushLog = (ts, event, fromSt, toSt, price, reason) => {
        log.push({ ts, event, from: fromSt, to: toSt, price: price ?? null, source: dataSource, reason: reason || '' });
      };
      if (!hasStep('CREATED')) pushLog(createdAt, 'CREATED', null, 'pending', s.entry, s.waveId ? `Wave ${s.waveId} · ${s.duplicateStatus || 'independent_setup'}` : 'Tạo tín hiệu');
      const hasFillEvidence = st === 'open' || st === 'win' || st === 'loss' || st === 'be' || Number.isFinite(s.filled_at) || Number.isFinite(s.filledAt);
      if (hasFillEvidence && !hasStep('ACTIVATED')) pushLog(Number.isFinite(s.filled_at) ? s.filled_at : eventAt, 'ACTIVATED', 'pending', 'open', s.entry, 'Đã xác nhận khớp lệnh');
      if ((s.hitTp1 || st === 'win') && s.tp1 != null && !hasStep('TP1_HIT')) pushLog(closedAt || updatedAt, 'TP1_HIT', 'open', 'open', s.tp1, 'Chạm TP1');
      if (s.hitTp2 && s.tp2 != null && !hasStep('TP2_HIT')) pushLog(closedAt || updatedAt, 'TP2_HIT', 'open', 'open', s.tp2, 'Chạm TP2');
      if (s.hitTp3 && s.tp3 != null && !hasStep('TP3_HIT')) pushLog(closedAt || updatedAt, 'TP3_HIT', 'open', 'open', s.tp3, 'Chạm TP3');
      if (term && !hasStep('CLOSED')) {
        pushLog(closedAt || updatedAt, 'CLOSED', st === 'expired' ? 'pending' : 'open', st, s.closePrice ?? (st === 'win' ? s.tp1 : (st === 'loss' ? s.sl : null)), s.closeReason || s.cancelReason || (st === 'win' ? 'Chốt lãi' : (st === 'loss' ? 'Chạm SL' : 'Kết thúc')));
      }
      log.sort((a, b) => (a.ts || 0) - (b.ts || 0));

      // V8.6: Xác minh SL trực tiếp bằng nến OHLC (không chỉ dựa vào metadata)
      const barsForVerify = (typeof opts === 'object' && opts) ? (opts.ohlcBarsByTf?.[s.tf || '15m'] || (Array.isArray(opts.ohlcBars) ? opts.ohlcBars : [])) : [];
      let closeBarOhlc = null;
      let slVerifyStatus = 'NOT_CHECKED';
      let ambiguousFromOhlc = false;
      if (st === 'loss' && closedAt != null && barsForVerify.length) {
        const _tfMsMap = { '1m': 60000, '5m': 300000, '15m': 900000, '30m': 1800000, '1h': 3600000, '4h': 14400000, '1d': 86400000 };
        const _barWinMs = _tfMsMap[opts?.timeframe || s.tf || '15m'] || 900000;
        const hitBar = barsForVerify.find(b => b && b.t <= closedAt && closedAt < b.t + _barWinMs)
          || barsForVerify.slice().reverse().find(b => b && Math.abs(b.t - closedAt) <= 3600000);
        if (hitBar) {
          closeBarOhlc = { t: hitBar.t, o: hitBar.o, h: hitBar.h, l: hitBar.l, c: hitBar.c };
          const _res = resolveBarOutcomeV87(s.side, hitBar, s.sl, s.tp1, s.tp2, s.tp3);
          if (_res.outcome === 'AMBIGUOUS_BAR') { slVerifyStatus = 'AMBIGUOUS_BAR'; ambiguousFromOhlc = true; }
          else if (_res.outcome === 'SL') slVerifyStatus = 'CONFIRMED_SL_OHLC';
          else slVerifyStatus = 'SL_NOT_TOUCHED_ANOMALY';
        } else {
          slVerifyStatus = 'UNKNOWN';
        }
      } else if (st === 'loss') {
        slVerifyStatus = 'UNKNOWN';
      }

      // Root-cause classification for LOSS / SL records (Section 6 + V8.6 OHLC proof)
      let lossCause = null;
      if (st === 'loss') {
        lossTraceCount++;
        if (!Number.isFinite(s.entry) || !Number.isFinite(s.sl)) lossCause = 'Thiếu dữ liệu Entry/SL';
        else if (s.duplicateStatus === 'duplicate_of' || s.duplicateStatus === 'same_setup') lossCause = 'Bản ghi trùng / cùng setup';
        else if (closedAt == null) lossCause = 'Thiếu timestamp đóng lệnh';
        else if (closedAt < createdAt) lossCause = 'Timestamp lệch (đóng trước mở)';
        else if (slVerifyStatus === 'AMBIGUOUS_BAR') lossCause = 'AMBIGUOUS_BAR (nến chạm cả SL & TP1)';
        else if (slVerifyStatus === 'CONFIRMED_SL_OHLC') lossCause = 'CONFIRMED_SL_OHLC (đã xác minh chạm SL qua OHLC)';
        else if (slVerifyStatus === 'SL_NOT_TOUCHED_ANOMALY') lossCause = 'Bất thường: nến đóng không chạm SL';
        else lossCause = 'UNKNOWN (thiếu OHLC quanh thời điểm đóng để xác minh)';
      }

      if (term && closedAt == null) missingClosedAt++;
      if (!term && rawClosedAt != null) unexpectedClosedAt++;
      if (!term && (nowTs - updatedAt) > 24 * 3600000) staleCount++;
      if (s.duplicateStatus === 'duplicate_of' || s.duplicateStatus === 'same_setup') duplicateCount++;

      // V8.3: Bổ sung mốc pending_at / filled_at / expired_at & lifecycle_status
      const isCancelled = (st === 'expired' || st === 'cancelled');
      const pendingAt = Number.isFinite(s.pending_at) ? s.pending_at : (st === 'pending' || isCancelled ? createdAt : null);
      const _hasFillEvidenceForTime = st === 'open' || st === 'win' || st === 'loss' || st === 'be' || Number.isFinite(s.filled_at) || Number.isFinite(s.filledAt);
      const filledAt = _hasFillEvidenceForTime ? (Number.isFinite(s.filled_at) ? s.filled_at : (Number.isFinite(s.filledAt) ? s.filledAt : eventAt)) : null;
      const expiredAt = isCancelled ? (closedAt || updatedAt) : null;
      const lifecycleStatus = st === 'pending' ? 'PENDING'
        : (isCancelled ? 'EXPIRED/CANCELLED'
        : (st === 'open' ? ((s.hitTp1 || s.hitTp2) ? 'PARTIAL/OPEN' : 'FILLED')
        : (term ? 'CLOSED' : 'GENERATED')));

      // V8.3: Tách planned_RR và realized_R (mô hình chốt từng phần 50/30/20 - 0.05R phí/spread)
      const riskPts = (Number.isFinite(s.entry) && Number.isFinite(s.sl)) ? Math.abs(s.entry - s.sl) : 0;
      const rr1 = (riskPts > 0 && Number.isFinite(s.tp1)) ? +(Math.abs(s.tp1 - s.entry) / riskPts).toFixed(2) : (Number.isFinite(s.rr) ? +Number(s.rr).toFixed(2) : null);
      const rr2 = (riskPts > 0 && Number.isFinite(s.tp2)) ? +(Math.abs(s.tp2 - s.entry) / riskPts).toFixed(2) : null;
      const rr3 = (riskPts > 0 && Number.isFinite(s.tp3)) ? +(Math.abs(s.tp3 - s.entry) / riskPts).toFixed(2) : null;
      const costR = 0.05;
      // V8.8 P1: Simulation Ledger (tổng tỷ trọng đóng <= 100%, realized_R khớp event fills)
      const fills = [];
      let remQtyPct = 100;
      let realizedR = null;
      const _isEarlyCut = Boolean(s.earlyCut || (typeof s.closeReason === 'string' && s.closeReason.toLowerCase().includes('cắt sớm')));
      const _isLongDir = s.side === 'long';
      const _actualDeltaR = (riskPts > 0 && Number.isFinite(s.closePrice) && Number.isFinite(s.entry))
        ? ((_isLongDir ? (s.closePrice - s.entry) : (s.entry - s.closePrice)) / riskPts)
        : null;
      if (st === 'loss') {
        if (_isEarlyCut && _actualDeltaR != null) {
          const _rCut = +_actualDeltaR.toFixed(3);
          fills.push({ ts: closedAt || updatedAt, qtyPct: 100, price: s.closePrice, feeR: costR, rContrib: _rCut, reason: 'EARLY_CUT' });
          remQtyPct = 0;
          realizedR = +(_rCut - costR).toFixed(2);
        } else {
          fills.push({ ts: closedAt || updatedAt, qtyPct: 100, price: s.sl ?? null, feeR: costR, rContrib: -1.0, reason: 'SL' });
          remQtyPct = 0;
          realizedR = +(-(1.0 + costR)).toFixed(2);
        }
      } else if (st === 'win') {
        if (_isEarlyCut && !s.hitTp1 && _actualDeltaR != null) {
          const _rCut = +_actualDeltaR.toFixed(3);
          fills.push({ ts: closedAt || updatedAt, qtyPct: 100, price: s.closePrice, feeR: costR, rContrib: _rCut, reason: 'EARLY_CUT' });
          remQtyPct = 0;
          realizedR = +(_rCut - costR).toFixed(2);
        } else {
          const _r1 = rr1 ?? Number(s.rr || 1.3);
          const _r2 = rr2 ?? _r1;
          const _r3 = rr3 ?? _r2;
          fills.push({ ts: closedAt || updatedAt, qtyPct: 50, price: s.tp1 ?? null, feeR: costR * 0.5, rContrib: +(0.50 * _r1).toFixed(3), reason: 'TP1_50%' });
          remQtyPct -= 50;
          if (s.hitTp2 || s.hitTp3) {
            fills.push({ ts: closedAt || updatedAt, qtyPct: 30, price: s.tp2 ?? null, feeR: costR * 0.3, rContrib: +(0.30 * _r2).toFixed(3), reason: 'TP2_30%' });
            remQtyPct -= 30;
          }
          if (s.hitTp3) {
            fills.push({ ts: closedAt || updatedAt, qtyPct: 20, price: s.tp3 ?? null, feeR: costR * 0.2, rContrib: +(0.20 * _r3).toFixed(3), reason: 'TP3_20%' });
            remQtyPct -= 20;
          } else if (remQtyPct > 0) {
            // V11.5 Audit: chỉ ghi SL_REST_ORIG khi thực tế giá đã chạm lại SL sau TP1;
            // nếu cắt sớm dùng closePrice thực, còn lại chốt theo mốc TP1 đã đạt (không bịa chạm SL)
            if (s.slHitAfterTp1 === true) {
              fills.push({ ts: closedAt || updatedAt, qtyPct: remQtyPct, price: s.sl ?? null, feeR: costR * (remQtyPct / 100), rContrib: +(-1.0 * (remQtyPct / 100)).toFixed(3), reason: 'SL_REST_ORIG' });
            } else if (_isEarlyCut && _actualDeltaR != null) {
              fills.push({ ts: closedAt || updatedAt, qtyPct: remQtyPct, price: s.closePrice, feeR: costR * (remQtyPct / 100), rContrib: +(_actualDeltaR * (remQtyPct / 100)).toFixed(3), reason: 'EARLY_CUT_REST' });
            } else {
              const _restPx = s.hitTp2 ? (s.tp2 ?? s.tp1) : s.tp1;
              const _restR = s.hitTp2 ? _r2 : _r1;
              fills.push({ ts: closedAt || updatedAt, qtyPct: remQtyPct, price: _restPx ?? null, feeR: costR * (remQtyPct / 100), rContrib: +(_restR * (remQtyPct / 100)).toFixed(3), reason: s.hitTp2 ? 'TP2_REST' : 'TP1_REST' });
            }
            remQtyPct = 0;
          }
          const totalFee = fills.reduce((a, f) => a + f.feeR, 0);
          realizedR = +(fills.reduce((a, f) => a + f.rContrib, 0) - totalFee).toFixed(2);
        }
      } else if (st === 'be') {
        fills.push({ ts: closedAt || updatedAt, qtyPct: 100, price: s.entry ?? null, feeR: costR, rContrib: 0, reason: 'BE' });
        remQtyPct = 0;
        realizedR = +(-costR).toFixed(2);
      }

      // V8.3: SL Audit (khoảng cách giá & lý do cấu trúc)
      const slDistPts = riskPts > 0 ? +riskPts.toFixed(sym === 'BTCUSDT' ? 1 : 2) : null;
      const _atrTfForSl = s.atrTf || s.tf || '1h';
      const _atrRefVal = (typeof getAtrForTf === 'function' ? getAtrForTf(sym, _atrTfForSl, 14)?.atr : null) || null;
      const _slMetaV98 = evaluateSlTpAuditV98(s, _atrRefVal, _atrTfForSl);
      s.sl_atr_ratio = _slMetaV98.sl_atr_ratio;
      s.tp_sl_status = _slMetaV98.tp_sl_status;
      const slWarn = _slMetaV98.sl_atr_ratio != null ? _slMetaV98.label : (slDistPts != null ? `${slDistPts} giá (thiếu ATR)` : '—');
      const _slTxt = String(s.slReason || s.slSource || s.trigger || '').toUpperCase();
      const slSource = _slTxt.includes('OB') ? 'OB'
        : (_slTxt.includes('FVG') ? 'FVG'
        : (_slTxt.includes('SWING') || _slTxt.includes('STRUCT') ? 'STRUCTURE'
        : (_slTxt.includes('ATR') ? 'ATR_FALLBACK' : 'UNKNOWN')));
      const isAmbiguousBar = Boolean(ambiguousFromOhlc || s.ambiguousBar || (typeof s.closeReason === 'string' && s.closeReason.includes('AMBIGUOUS')));

      s.event_id = evId;
      s.created_at = createdAt;
      s.pending_at = pendingAt;
      s.filled_at = filledAt;
      s.expired_at = expiredAt;
      s.event_at = eventAt;
      s.updated_at = updatedAt;
      s.closed_at = closedAt;
      s.lifecycle_status = lifecycleStatus;
      s.duration_seconds = durationSec;
      s.data_source = dataSource;
      s.planned_RR = { rr1, rr2, rr3 };
      s.realized_R = realizedR;
      s.sim_fills = fills;
      s.remaining_qty_pct = remQtyPct;
      s.sl_dist_pts = slDistPts;
      s.sl_audit = slWarn;
      s.sl_source = slSource;
      s.sl_verify_status = slVerifyStatus;
      s.close_bar_ohlc = closeBarOhlc;
      s.ambiguous_bar = isAmbiguousBar;
      s.audit_log = log;
      s.loss_cause = lossCause;
    }

    const ambiguousBarCount = list.filter(x => x.ambiguous_bar).length;
    const slWarnCount = list.filter(x => x.sl_audit && (x.sl_audit.startsWith('SL rộng') || x.sl_audit.startsWith('SL sát'))).length;

    return {
      totalRaw: list.length,
      validCount: list.length - duplicateCount,
      duplicateCount,
      missingClosedAt,
      unexpectedClosedAt,
      staleCount,
      lossTraceCount,
      ambiguousBarCount,
      slWarnCount,
      dataSource,
      checkedAt: nowTs
    };
  }

  // V8.4 Re-entry (Both dirs, max 3 BUY + 3 SELL per Wave ID) & Sideway Two-Sided Guard
  function applyReentryAndSidewayV84(signals, sym = 'XAUUSD', opts = {}) {
    const list = (signals || []).slice().sort((a, b) => (a.time || 0) - (b.time || 0));
    const maxPerDir = Number.isFinite(opts.maxPerDir) ? opts.maxPerDir : 3;
    const leaveMinPts = Number.isFinite(opts.leaveMinPts) ? opts.leaveMinPts : (sym === 'BTCUSDT' ? 350 : 6);
    const isClosed = (st) => st === 'win' || st === 'loss' || st === 'be' || st === 'expired' || st === 'cancelled' || st === 'closed_early';

    // Track per-wave, per-direction state (counts reset automatically when waveId changes)
    const waveState = new Map();
    const getBucket = (wid, dir) => {
      const k = `${wid}|${dir}`;
      if (!waveState.has(k)) waveState.set(k, { count: 0, lastTrade: null, lastObId: null });
      return waveState.get(k);
    };

    let validReentryCount = 0;
    let dupSameTouchCount = 0;
    let waveLimitBlockedCount = 0;
    let sidewayMidBlockedCount = 0;
    let openConflictCount = 0;
    let invalidObBlockedCount = 0;
    let noMssBlockedCount = 0;

    for (const s of list) {
      // V8.8 P1: Không fallback waveId thành W000 (tránh gom nhầm tín hiệu không liên quan)
      if (!s.waveId || s.waveId === 'W000') {
        s.reentryStatus = 'NO_WAVE_ID';
        s.v84Allowed = false;
        s.v84Note = 'NO_WAVE_ID — không xác định được sóng';
        invalidObBlockedCount++;
        continue;
      }
      const wid = s.waveId;
      const dir = s.side === 'long' ? 'BULLISH' : 'BEARISH';
      const b = getBucket(wid, dir);
      const obId = s.obId || `${wid}_${dir}_${Math.round((s.entry || 0) / (sym === 'BTCUSDT' ? 250 : 5))}`;
      s.obId = obId;

      // Sideway Two-Sided check (allow Supply SELL & Demand BUY independently, block middle zone)
      if (s.rangeHigh != null && s.rangeLow != null && s.rangeHigh > s.rangeLow) {
        const pos = (s.entry - s.rangeLow) / (s.rangeHigh - s.rangeLow);
        s.rangePos = +pos.toFixed(2);
        if (pos > 0.30 && pos < 0.70) {
          s.reentryStatus = 'sideway_mid_blocked';
          s.v84Allowed = false;
          s.v84Note = `Giữa range (${Math.round(pos * 100)}%) — không tạo entry`;
          sidewayMidBlockedCount++;
          continue;
        }
        if (pos >= 0.70 && dir === 'BULLISH') {
          s.reentryStatus = 'sideway_boundary_mismatch';
          s.v84Allowed = false;
          s.v84Note = 'Biên trên / Supply OB — chỉ xét SELL';
          sidewayMidBlockedCount++;
          continue;
        }
        if (pos <= 0.30 && dir === 'BEARISH') {
          s.reentryStatus = 'sideway_boundary_mismatch';
          s.v84Allowed = false;
          s.v84Note = 'Biên dưới / Demand OB — chỉ xét BUY';
          sidewayMidBlockedCount++;
          continue;
        }
      }

      // First trade in this (waveId, direction)
      if (b.count === 0) {
        if (s.obInvalidated === true) {
          s.reentryStatus = 'invalid_ob_blocked';
          s.v84Allowed = false;
          s.v84Note = 'OB đã bị vô hiệu hoá';
          invalidObBlockedCount++;
          continue;
        }
        b.count = 1;
        b.lastTrade = s;
        b.lastObId = obId;
        s.waveTradeNo = 1;
        s.waveMaxPerDir = maxPerDir;
        s.reentryStatus = 'first_entry';
        s.v84Allowed = true;
        s.v84Note = `Lệnh 1/${maxPerDir} trong ${wid}`;
        continue;
      }

      // Re-entry Step 1: Previous same-direction trade must be closed
      const prev = b.lastTrade;
      if (prev && !isClosed(prev.status)) {
        s.reentryStatus = 'prev_open_blocked';
        s.v84Allowed = false;
        s.v84Note = `Chờ lệnh trước (${prev.event_id || prev.id || '—'}) đóng`;
        openConflictCount++;
        continue;
      }

      // Re-entry Step 2: OB must still be valid
      if (s.obInvalidated === true) {
        s.reentryStatus = 'invalid_ob_blocked';
        s.v84Allowed = false;
        s.v84Note = 'OB cũ đã bị vô hiệu hoá — không re-entry';
        invalidObBlockedCount++;
        continue;
      }

      // Re-entry Step 3: Leave / Retest reset check (prevent multi-candle repeat on same touch)
      const sameOb = (obId === b.lastObId);
      const leftZone = Boolean(
        s.leftOb === true ||
        (Number.isFinite(s.leaveTime) && Number.isFinite(s.retestTime) && s.retestTime > s.leaveTime) ||
        (Number.isFinite(s.maxAwayPts) && s.maxAwayPts >= leaveMinPts) ||
        !sameOb
      );
      if (sameOb && !leftZone) {
        s.reentryStatus = 'duplicate_same_touch';
        s.v84Allowed = false;
        s.v84Note = 'Lặp cùng lần chạm OB (chưa rời vùng)';
        dupSameTouchCount++;
        continue;
      }

      // V8.8 P1: Step 4 bắt buộc hasRejectionMss === true (chặn cả false, null, undefined)
      if (s.hasRejectionMss !== true) {
        s.reentryStatus = 'no_mss_blocked';
        s.v84Allowed = false;
        s.v84Note = 'Chạm OB nhưng thiếu rejection + MSS';
        noMssBlockedCount++;
        continue;
      }

      // Re-entry Step 5: Per-wave direction cap (3 BUY + 3 SELL)
      if (b.count >= maxPerDir) {
        s.reentryStatus = 'wave_limit_blocked';
        s.v84Allowed = false;
        s.v84Note = `Đã đủ ${maxPerDir}/${maxPerDir} lệnh ${dir === 'BULLISH' ? 'BUY' : 'SELL'} trong ${wid}`;
        waveLimitBlockedCount++;
        continue;
      }

      b.count += 1;
      b.lastTrade = s;
      b.lastObId = obId;
      s.waveTradeNo = b.count;
      s.waveMaxPerDir = maxPerDir;
      s.reentryStatus = 'valid_reentry';
      s.v84Allowed = true;
      s.v84Note = `Re-entry ${b.count}/${maxPerDir} hợp lệ (${wid})`;
      validReentryCount++;
    }

    return {
      maxPerDir,
      validReentryCount,
      dupSameTouchCount,
      waveLimitBlockedCount,
      sidewayMidBlockedCount,
      openConflictCount,
      invalidObBlockedCount
    };
  }

  // Automatic Liquidity Detection: EQH/EQL, PDH/PDL, Swing H/L, Asia H/L (UTC+7 07:00-14:00)
  function detectLiquidity(arr, swingLen = 5) {
    if (!arr || arr.length < 24) {
      return {
        above: [], below: [],
        pdh: null, pdl: null, pdhIdx: 0, pdlIdx: 0,
        asiaHigh: null, asiaLow: null, asiaHighIdx: 0, asiaLowIdx: 0,
        eqh: [], eql: [], swingHighs: [], swingLows: [], allPools: []
      };
    }
    const last = arr[arr.length - 1].c;
    const atrArr = calcATR(arr, 14);
    const atr = atrArr[arr.length - 1] || (last * 0.004);
    const tol = atr * 0.25;
    const L = Math.max(2, Math.min(20, swingLen | 0));

    // 1. Swing High / Swing Low
    const pv = detectPivots(arr, Math.min(4, L));
    const highs = pv.highs.map(p => ({ price: p.price, idx: p.idx }));
    const lows = pv.lows.map(p => ({ price: p.price, idx: p.idx }));

    // 2. Equal High / Equal Low (EQH / EQL)
    const cluster = (pts, lbl, kind) => {
      const used = new Array(pts.length).fill(false);
      const res = [];
      for (let i = 0; i < pts.length; i++) {
        if (used[i]) continue;
        let grp = [pts[i]]; used[i] = true;
        for (let j = i + 1; j < pts.length; j++) {
          if (!used[j] && Math.abs(pts[j].price - pts[i].price) <= tol) { grp.push(pts[j]); used[j] = true; }
        }
        if (grp.length >= 2) {
          const avg = grp.reduce((a, b) => a + b.price, 0) / grp.length;
          const lastIdx = Math.max(...grp.map(x => x.idx));
          res.push({ price: avg, idx: lastIdx, label: `${lbl} ×${grp.length}`, shortLbl: lbl, kind, cnt: grp.length });
        }
      }
      return res;
    };

    const eqh = cluster(highs, 'EQH', 'EQH').slice(-4);
    const eql = cluster(lows, 'EQL', 'EQL').slice(-4);

    const swingHighs = pv.highs.slice(-3).map(p => ({ price: p.price, idx: p.idx, label: `Swing High (${p.tag})`, shortLbl: 'Swing H', kind: 'SH', dir: 'up' }));
    const swingLows = pv.lows.slice(-3).map(p => ({ price: p.price, idx: p.idx, label: `Swing Low (${p.tag})`, shortLbl: 'Swing L', kind: 'SL', dir: 'dn' }));

    // 3. Previous Day High / Low (PDH / PDL) in UTC+7 calendar day
    const dayMap = new Map();
    for (let i = 0; i < arr.length; i++) {
      const dayKey = Math.floor((arr[i].t + 7 * 3600000) / 86400000);
      if (!dayMap.has(dayKey)) dayMap.set(dayKey, []);
      dayMap.get(dayKey).push({ idx: i, h: arr[i].h, l: arr[i].l });
    }
    const dayKeys = Array.from(dayMap.keys()).sort((a, b) => a - b);
    let pdh = null, pdl = null, pdhIdx = 0, pdlIdx = 0;
    if (dayKeys.length >= 2) {
      const prevBars = dayMap.get(dayKeys[dayKeys.length - 2]);
      let hi = -Infinity, lo = Infinity;
      for (const b of prevBars) {
        if (b.h > hi) { hi = b.h; pdhIdx = b.idx; }
        if (b.l < lo) { lo = b.l; pdlIdx = b.idx; }
      }
      pdh = hi; pdl = lo;
    } else {
      const start = Math.max(0, arr.length - 48), end = Math.max(1, arr.length - 18);
      let hi = -Infinity, lo = Infinity;
      for (let i = start; i < end; i++) {
        if (arr[i].h > hi) { hi = arr[i].h; pdhIdx = i; }
        if (arr[i].l < lo) { lo = arr[i].l; pdlIdx = i; }
      }
      pdh = hi; pdl = lo;
    }

    // 4. Asia Session High / Low (UTC+7: 07:00 - 14:00)
    const asiaSessions = new Map();
    for (let i = 0; i < arr.length; i++) {
      const u7 = new Date(arr[i].t + 7 * 3600000);
      const hr = u7.getUTCHours();
      if (hr >= 7 && hr < 14) {
        const dKey = Math.floor((arr[i].t + 7 * 3600000) / 86400000);
        if (!asiaSessions.has(dKey)) asiaSessions.set(dKey, []);
        asiaSessions.get(dKey).push({ idx: i, h: arr[i].h, l: arr[i].l });
      }
    }
    let asiaHigh = null, asiaLow = null, asiaHighIdx = 0, asiaLowIdx = 0;
    if (asiaSessions.size > 0) {
      const aKeys = Array.from(asiaSessions.keys()).sort((a, b) => a - b);
      const aBars = asiaSessions.get(aKeys[aKeys.length - 1]);
      let hi = -Infinity, lo = Infinity;
      for (const b of aBars) {
        if (b.h > hi) { hi = b.h; asiaHighIdx = b.idx; }
        if (b.l < lo) { lo = b.l; asiaLowIdx = b.idx; }
      }
      asiaHigh = hi; asiaLow = lo;
    }

    const allPools = [
      ...eqh.map(x => ({ ...x, dir: 'up' })),
      ...eql.map(x => ({ ...x, dir: 'dn' })),
      ...swingHighs,
      ...swingLows
    ];
    if (pdh != null) allPools.push({ price: pdh, idx: pdhIdx, label: 'PDH (Ngày trước)', shortLbl: 'PDH', kind: 'PDH', dir: 'up' });
    if (pdl != null) allPools.push({ price: pdl, idx: pdlIdx, label: 'PDL (Ngày trước)', shortLbl: 'PDL', kind: 'PDL', dir: 'dn' });
    if (asiaHigh != null) allPools.push({ price: asiaHigh, idx: asiaHighIdx, label: 'Asia High (07–14h)', shortLbl: 'Asia H', kind: 'ASIA_H', dir: 'up' });
    if (asiaLow != null) allPools.push({ price: asiaLow, idx: asiaLowIdx, label: 'Asia Low (07–14h)', shortLbl: 'Asia L', kind: 'ASIA_L', dir: 'dn' });

    const above = allPools.filter(x => x.price > last).sort((a, b) => a.price - b.price).slice(0, 4);
    const below = allPools.filter(x => x.price < last).sort((a, b) => b.price - a.price).slice(0, 4);
    return { above, below, pdh, pdl, pdhIdx, pdlIdx, asiaHigh, asiaLow, asiaHighIdx, asiaLowIdx, eqh, eql, swingHighs, swingLows, allPools };
  }

  // Automatic Liquidity Sweep Detection against EQH/EQL, PDH/PDL, Swing H/L, Asia H/L
  function detectLiquiditySweeps(arr, liqObj = null, lookback = 45) {
    if (!arr || arr.length < 25) return { sweeps: [], recentBsl: null, recentSsl: null };
    const liq = liqObj || detectLiquidity(arr, state.cfg?.swingLen || 5);
    const sweeps = [];
    const startScan = Math.max(2, arr.length - lookback);
    const seen = new Set();

    for (const pool of liq.allPools) {
      const scanFrom = Math.max(startScan, (pool.idx || 0) + 1);
      for (let i = scanFrom; i < arr.length; i++) {
        const c = arr[i];
        if (pool.dir === 'up' && c.h > pool.price && c.c < pool.price) {
          const k = `BSL_${pool.kind}_${i}`;
          if (!seen.has(k)) {
            seen.add(k);
            sweeps.push({
              dir: 'bsl', // Buy-side liquidity swept (bearish rejection)
              kind: pool.kind,
              label: `Sweep ${pool.shortLbl}`,
              levelPrice: pool.price,
              levelIdx: pool.idx || Math.max(0, i - 10),
              sweepIdx: i,
              sweepPrice: c.h
            });
            break; // keep first clean sweep of this pool
          }
        }
        if (pool.dir === 'dn' && c.l < pool.price && c.c > pool.price) {
          const k = `SSL_${pool.kind}_${i}`;
          if (!seen.has(k)) {
            seen.add(k);
            sweeps.push({
              dir: 'ssl', // Sell-side liquidity swept (bullish rejection)
              kind: pool.kind,
              label: `Sweep ${pool.shortLbl}`,
              levelPrice: pool.price,
              levelIdx: pool.idx || Math.max(0, i - 10),
              sweepIdx: i,
              sweepPrice: c.l
            });
            break;
          }
        }
      }
    }

    sweeps.sort((a, b) => a.sweepIdx - b.sweepIdx);
    const recentWindow = arr.length - 20;
    const recentBsl = sweeps.slice().reverse().find(s => s.dir === 'bsl' && s.sweepIdx >= recentWindow) || null;
    const recentSsl = sweeps.slice().reverse().find(s => s.dir === 'ssl' && s.sweepIdx >= recentWindow) || null;
    return { sweeps: sweeps.slice(-10), recentBsl, recentSsl };
  }

  // Displacement detector (strong impulsive candle)
  function detectDisplacement(arr, lookback = 18) {
    if (!arr || arr.length < 20) return { bull: false, bear: false, bullIdx: -1, bearIdx: -1 };
    const atrArr = calcATR(arr, 14);
    let bullIdx = -1, bearIdx = -1;
    const start = Math.max(1, arr.length - lookback);
    for (let i = arr.length - 1; i >= start; i--) {
      const c = arr[i];
      const atr = atrArr[i] || (c.c * 0.004);
      const body = Math.abs(c.c - c.o);
      const rng = Math.max(1e-6, c.h - c.l);
      if (body >= atr * 1.15 && body / rng >= 0.58) {
        if (c.c > c.o && bullIdx < 0) bullIdx = i;
        if (c.c < c.o && bearIdx < 0) bearIdx = i;
      }
    }
    return { bull: bullIdx >= 0, bear: bearIdx >= 0, bullIdx, bearIdx };
  }

  // Fast on-chart historical backtest for real win-rate %
  function _sampleTierV92(n) {
    if (n < 30) return 'Chưa đủ kết luận (<30)';
    if (n < 50) return 'Đang đánh giá (30–49)';
    return 'Đủ mẫu phân loại (≥50)';
  }

  function calcHistoricalAccuracy(arr, side, opts = {}) {
    if (!arr || arr.length < 70) {
      return { winRate: null, wins: 0, losses: 0, total: 0, ambiguous: 0, profitFactor: 0, expectancyR: 0, avgR: 0, netR: 0, maxDdR: 0, sampleTier: _sampleTierV92(0) };
    }
    const isLong = side === 'long';
    const atrArr = calcATR(arr, 14);
    const ema50 = calcEMA(arr, 50);
    const costR = Number.isFinite(opts.costR) ? opts.costR : 0.05;
    let wins = 0, losses = 0, total = 0, ambiguous = 0;
    let eq = 0, peak = 0, maxDd = 0, grossWin = 0, grossLoss = 0;

    // V9.2: Không cho giao dịch chồng lấn (nhảy i tới exitIdx sau khi lệnh trước đóng)
    for (let i = 52; i < arr.length - 14; i++) {
      const c = arr[i], p = arr[i - 1];
      const atr = atrArr[i] || (c.c * 0.004);
      const e50 = ema50[i] || c.c;
      const body = Math.abs(c.c - c.o);
      const trendOk = isLong ? c.c > e50 : c.c < e50;
      const sweepLike = isLong
        ? (c.l < Math.min(arr[i - 2].l, arr[i - 3].l, p.l) && c.c > p.l)
        : (c.h > Math.max(arr[i - 2].h, arr[i - 3].h, p.h) && c.c < p.h);
      const dispLike = isLong ? (c.c > c.o && body >= atr * 0.85) : (c.c < c.o && body >= atr * 0.85);
      if (!(trendOk && (sweepLike || dispLike))) continue;

      const entry = c.c;
      const sl = isLong ? entry - atr * 1.2 : entry + atr * 1.2;
      const tp = isLong ? entry + atr * 1.8 : entry - atr * 1.8; // 1.5R
      let outcome = 0;
      let ambBar = false;
      let exitIdx = i;
      const endJ = Math.min(arr.length - 1, i + 14);
      for (let j = i + 1; j <= endJ; j++) {
        const res = resolveBarOutcomeV87(side, arr[j], sl, tp);
        if (res.outcome === 'AMBIGUOUS_BAR') { outcome = -1; ambBar = true; exitIdx = j; break; }
        if (res.outcome === 'SL') { outcome = -1; exitIdx = j; break; }
        if (res.outcome === 'TP1') { outcome = 1; exitIdx = j; break; }
      }
      if (outcome !== 0) {
        const r = +((outcome === 1 ? 1.5 : -1.0) - costR).toFixed(2);
        total++;
        if (outcome === 1) { wins++; grossWin += r; }
        else { losses++; grossLoss += Math.abs(r); if (ambBar) ambiguous++; }
        eq += r;
        if (eq > peak) peak = eq;
        if (eq - peak < maxDd) maxDd = eq - peak;
        i = exitIdx;
      }
    }
    const netR = +eq.toFixed(2);
    const avgR = total > 0 ? +(netR / total).toFixed(2) : 0;
    const pf = grossLoss > 0 ? +(grossWin / grossLoss).toFixed(2) : (grossWin > 0 ? 99 : 0);
    return {
      winRate: total >= 3 ? Math.round((wins / total) * 100) : null,
      wins, losses, total, ambiguous,
      profitFactor: pf, expectancyR: avgR, avgR, netR, maxDdR: +maxDd.toFixed(2),
      sampleTier: _sampleTierV92(total)
    };
  }

  // Dedicated SMC H2 -> M45 -> M15 Entry Filter (exact 7-criteria matrix + 10-step checklist + %)
  function evaluateSmcEntryFilter(sym = state.sym) {
    // V10.0 P0: Không fallback âm thầm sai timeframe (m5 != rawM15, m15 != 45m)
    const closedM15Res = getClosedCandlesStrict(state.candles[keyOf(sym, '15m')] || [], '15m');
    const closedH2Res = getClosedCandlesStrict(state.candles[keyOf(sym, '2h')] || [], '2h');
    const closedH1Res = getClosedCandlesStrict(state.candles[keyOf(sym, '1h')] || [], '1h');
    const closed45Res = getClosedCandlesStrict(state.candles[keyOf(sym, '45m')] || [], '45m');
    const closedM5Res = getClosedCandlesStrict(state.candles[keyOf(sym, '5m')] || [], '5m');
    const rawM15 = closedM15Res.candles;
    const h1 = closedH2Res.candles.length >= 20 ? closedH2Res.candles : closedH1Res.candles;
    const m15 = closed45Res.candles.length >= 20 ? closed45Res.candles : (rawM15.length >= 60 ? (build45mFrom15m(rawM15) || []) : rawM15);
    const m5 = closedM5Res.candles.length >= 25 ? closedM5Res.candles : rawM15;
    if (h1.length < 20 || m15.length < 20 || m5.length < 25) return null;

    const h1Bias = getBias(h1);
    const h1Struct = detectStructure(h1, state.cfg?.swingLen || 5);
    const h1Obs = detectOBs(h1, 1.1, 4);
    const h1Last = h1[h1.length - 1]?.c || m5[m5.length - 1]?.c || 0;
    const h1Atr = (calcATR(h1, 14).slice(-1)[0]) || h1Last * 0.008;

    const inBearSupply = h1Obs.some(o => o.type === 'bear' && h1Last >= o.bot - h1Atr * 0.6 && h1Last <= o.top + h1Atr * 0.6);
    const inBullDemand = h1Obs.some(o => o.type === 'bull' && h1Last >= o.bot - h1Atr * 0.6 && h1Last <= o.top + h1Atr * 0.6);
    const h1BearOk = h1Bias === 'dn' || h1Struct.lastBias === 'dn' || inBearSupply;
    const h1BullOk = h1Bias === 'up' || h1Struct.lastBias === 'up' || inBullDemand;

    const m15Liq = detectLiquidity(m15.length >= 25 ? m15 : m5, state.cfg?.swingLen || 5);
    const m15Sweeps = detectLiquiditySweeps(m15.length >= 25 ? m15 : m5, m15Liq, 40);
    const m15SweepBsl = Boolean(m15Sweeps.recentBsl);
    const m15SweepSsl = Boolean(m15Sweeps.recentSsl);

    const m5Struct = detectStructure(m5, Math.min(4, state.cfg?.swingLen || 5));
    // V8.5: Tách rõ BOS tiếp diễn khỏi CHoCH/MSS đảo chiều (không gắn nhãn MSS cho BOS thường)
    const m5BullMss = Boolean(m5Struct.events.slice(-4).some(e => (e.type === 'choch' || e.isMss) && e.dir === 'up'));
    const m5BearMss = Boolean(m5Struct.events.slice(-4).some(e => (e.type === 'choch' || e.isMss) && e.dir === 'dn'));
    const m5BullChoch = Boolean(m5Struct.events.slice(-4).some(e => (e.type === 'choch' || e.isMss) && e.dir === 'up'));
    const m5BearChoch = Boolean(m5Struct.events.slice(-4).some(e => (e.type === 'choch' || e.isMss) && e.dir === 'dn'));

    const m5Disp = detectDisplacement(m5, 18);
    const m5Fvgs = detectFVGs(m5);
    const m5Obs = detectOBs(m5, 1.05, 5);
    const m5Last = m5[m5.length - 1]?.c || h1Last;
    const m5Atr = (calcATR(m5, 14).slice(-1)[0]) || m5Last * 0.004;

    const bullFvg = m5Fvgs.slice().reverse().find(f => f.type === 'bull');
    const bearFvg = m5Fvgs.slice().reverse().find(f => f.type === 'bear');
    const bullOb = m5Obs.slice().reverse().find(o => o.type === 'bull');
    const bearOb = m5Obs.slice().reverse().find(o => o.type === 'bear');

    // Fibonacci 0.618 - 0.705 retracement on M5 recent swing
    const m5Win = m5.slice(-36);
    const swH = m5Win.length ? Math.max(...m5Win.map(c => c.h)) : m5Last;
    const swL = m5Win.length ? Math.min(...m5Win.map(c => c.l)) : m5Last;
    const swRng = Math.max(swH - swL, m5Atr);
    const fibBuyLo = swH - swRng * 0.705, fibBuyHi = swH - swRng * 0.618;
    const fibSellLo = swL + swRng * 0.618, fibSellHi = swL + swRng * 0.705;
    const fibBuyOk = m5Last >= fibBuyLo - m5Atr * 0.6 && m5Last <= fibBuyHi + m5Atr * 0.6;
    const fibSellOk = m5Last >= fibSellLo - m5Atr * 0.6 && m5Last <= fibSellHi + m5Atr * 0.6;

    // Retrace to OB + FVG + Fib 0.618-0.705
    const nearBullZone = Boolean(
      (bullOb && m5Last >= bullOb.bot - m5Atr * 0.8 && m5Last <= bullOb.top + m5Atr * 1.2) ||
      (bullFvg && m5Last >= bullFvg.origBot - m5Atr * 0.6 && m5Last <= bullFvg.origTop + m5Atr * 1.0)
    );
    const nearBearZone = Boolean(
      (bearOb && m5Last >= bearOb.bot - m5Atr * 1.2 && m5Last <= bearOb.top + m5Atr * 0.8) ||
      (bearFvg && m5Last >= bearFvg.origBot - m5Atr * 1.0 && m5Last <= bearFvg.origTop + m5Atr * 0.6)
    );

    const targetBsl = m15Liq.above[0] || null;
    const targetSsl = m15Liq.below[0] || null;

    // Weighted confluence % (total 100%)
    const scoreOf = (arrChecks) => arrChecks.reduce((s, x) => s + (x.ok ? x.w : 0), 0);

    const buyCriteria = [
      { key: 'liq', label: 'Liquidity', buyText: 'Quét SSL', sellText: 'Quét BSL', ok: m15SweepSsl, w: 20 },
      { key: 'struct', label: 'Structure', buyText: 'Bullish MSS', sellText: 'Bearish MSS', ok: m5BullChoch || m5BullMss, w: 20 },
      { key: 'disp', label: 'Displacement', buyText: 'Tăng mạnh', sellText: 'Giảm mạnh', ok: m5Disp.bull, w: 10 },
      { key: 'fvg', label: 'FVG', buyText: 'Bullish', sellText: 'Bearish', ok: Boolean(bullFvg), w: 10 },
      { key: 'ob', label: 'OB', buyText: 'Bullish OB', sellText: 'Bearish OB', ok: Boolean(bullOb), w: 10 },
      { key: 'fib', label: 'Fibonacci', buyText: '0.618–0.705', sellText: '0.618–0.705', ok: fibBuyOk, w: 15 },
      { key: 'target', label: 'Target', buyText: targetBsl ? `BSL ${fmtP(targetBsl.price, sym)}` : 'BSL', sellText: targetSsl ? `SSL ${fmtP(targetSsl.price, sym)}` : 'SSL', ok: Boolean(targetBsl), w: 15 }
    ];
    const sellCriteria = [
      { key: 'liq', label: 'Liquidity', buyText: 'Quét SSL', sellText: 'Quét BSL', ok: m15SweepBsl, w: 20 },
      { key: 'struct', label: 'Structure', buyText: 'Bullish MSS', sellText: 'Bearish MSS', ok: m5BearChoch || m5BearMss, w: 20 },
      { key: 'disp', label: 'Displacement', buyText: 'Tăng mạnh', sellText: 'Giảm mạnh', ok: m5Disp.bear, w: 10 },
      { key: 'fvg', label: 'FVG', buyText: 'Bullish', sellText: 'Bearish', ok: Boolean(bearFvg), w: 10 },
      { key: 'ob', label: 'OB', buyText: 'Bullish OB', sellText: 'Bearish OB', ok: Boolean(bearOb), w: 10 },
      { key: 'fib', label: 'Fibonacci', buyText: '0.618–0.705', sellText: '0.618–0.705', ok: fibSellOk, w: 15 },
      { key: 'target', label: 'Target', buyText: targetBsl ? `BSL ${fmtP(targetBsl.price, sym)}` : 'BSL', sellText: targetSsl ? `SSL ${fmtP(targetSsl.price, sym)}` : 'SSL', ok: Boolean(targetSsl), w: 15 }
    ];

    const m15Struct = detectStructure(m15, Math.min(4, state.cfg?.swingLen || 5));
    const h1ObsFvg = (isBuy) => isBuy
      ? (inBullDemand || h1Obs.some(o => o.type === 'bull') || detectFVGs(h1).some(f => f.type === 'bull'))
      : (inBearSupply || h1Obs.some(o => o.type === 'bear') || detectFVGs(h1).some(f => f.type === 'bear'));
    const sigM5 = evaluateSignal(sym, '15m') || evaluateSignal(sym, '45m');
    const rrOkH1 = sigM5 ? (sigM5.rr2 >= 2.0 || sigM5.rr1 >= 1.8) : false;

    const makeH1Checklist10 = (isBuy) => [
      { text: '1. H2 đã xác định xu hướng chính.', ok: isBuy ? h1BullOk : h1BearOk, detail: isBuy ? (inBullDemand ? 'Demand/OB+ H2' : `H2 ${h1Bias.toUpperCase()}`) : (inBearSupply ? 'Supply/OB- H2' : `H2 ${h1Bias.toUpperCase()}`) },
      { text: '2. M45 có cấu trúc rõ ràng.', ok: Boolean(m15Struct.lastEvent), detail: m15Struct.lastEvent ? `${m15Struct.lastEvent.tag} ${m15Struct.lastEvent.dir === 'up' ? '↑' : '↓'}` : 'Đang tích luỹ' },
      { text: '3. Giá về vùng Fibonacci 0.618–0.705 (tuỳ chọn).', ok: isBuy ? fibBuyOk : fibSellOk, optional: true, detail: isBuy ? `${fmtP(fibBuyLo, sym)}–${fmtP(fibBuyHi, sym)}` : `${fmtP(fibSellLo, sym)}–${fmtP(fibSellHi, sym)}` },
      { text: '4. Có OB hoặc FVG H2/M45 hợp lưu.', ok: h1ObsFvg(isBuy), detail: h1ObsFvg(isBuy) ? 'Đã hợp lưu vùng H2' : 'Chưa trùng vùng' },
      { text: '5. M45 đã quét thanh khoản (Sweep, tuỳ chọn).', ok: isBuy ? m15SweepSsl : m15SweepBsl, optional: true, detail: isBuy ? (m15Sweeps.recentSsl?.label || 'Chưa quét SSL') : (m15Sweeps.recentBsl?.label || 'Chưa quét BSL') },
      { text: '6. M15 đã xác nhận MSS/CHoCH.', ok: isBuy ? (m5BullChoch || m5BullMss) : (m5BearChoch || m5BearMss), detail: isBuy ? (m5BullChoch ? 'Bullish CHoCH/MSS' : (m5BullMss ? 'Bullish BOS' : 'Chưa phá')) : (m5BearChoch ? 'Bearish CHoCH/MSS' : (m5BearMss ? 'Bearish BOS' : 'Chưa phá')) },
      { text: '7. Có FVG hoặc OB M15 tìm Entry.', ok: isBuy ? Boolean(bullFvg || bullOb) : Boolean(bearFvg || bearOb), detail: isBuy ? (bullFvg ? 'FVG+' : (bullOb ? 'OB+' : 'Chưa có')) : (bearFvg ? 'FVG-' : (bearOb ? 'OB-' : 'Chưa có')) },
      { text: '8. Giá đã retest vùng Entry.', ok: isBuy ? nearBullZone : nearBearZone, detail: (isBuy ? nearBullZone : nearBearZone) ? 'Đang retest vùng M15' : 'Chờ giá hồi' },
      { text: '9. Đã xác định SL & TP (BSL/SSL).', ok: Boolean(sigM5 && ((isBuy && sigM5.side === 'long') || (!isBuy && sigM5.side === 'short'))), detail: (sigM5 && ((isBuy && sigM5.side === 'long') || (!isBuy && sigM5.side === 'short'))) ? `SL ${fmtP(sigM5.sl, sym)} · TP ${fmtP(sigM5.tp1, sym)}` : `Chưa có setup ${isBuy ? 'BUY' : 'SELL'}` },
      { text: '10. Risk/Reward đạt tối thiểu 1:2 (tuỳ chọn).', ok: Boolean(sigM5 && ((isBuy && sigM5.side === 'long') || (!isBuy && sigM5.side === 'short')) && rrOkH1), optional: true, detail: (sigM5 && ((isBuy && sigM5.side === 'long') || (!isBuy && sigM5.side === 'short'))) ? `TP1 ${sigM5.rr1.toFixed(1)}R · TP2 ${sigM5.rr2.toFixed(1)}R` : '—' }
    ];

    const buySteps = makeH1Checklist10(true);
    const sellSteps = makeH1Checklist10(false);
    const buyCoreOk = isChecklist10CorePassed(buySteps);
    const sellCoreOk = isChecklist10CorePassed(sellSteps);
    const buyPct = Math.round((buySteps.filter(x => x.ok).length / 10) * 100);
    const sellPct = Math.round((sellSteps.filter(x => x.ok).length / 10) * 100);

    const confBuy = detectConfirmCandle(m5, true);
    const confSell = detectConfirmCandle(m5, false);
    const gradeH1 = (isBuy) => {
      const coreOk = isBuy ? buyCoreOk : sellCoreOk;
      const sw = isBuy ? m15SweepSsl : m15SweepBsl;
      const cf = isBuy ? confBuy.ok : confSell.ok;
      const bothZ = isBuy ? (bullFvg && bullOb) : (bearFvg && bearOb);
      if (coreOk && sw && bothZ && cf && rrOkH1) return 'A+';
      if (coreOk && cf) return 'A';
      return 'B';
    };
    const buyGrade = gradeH1(true);
    const sellGrade = gradeH1(false);

    const bestSide = sellPct > buyPct ? 'short' : 'long';
    const btLong = calcHistoricalAccuracy(m15.length >= 70 ? m15 : h1, 'long');
    const btShort = calcHistoricalAccuracy(m15.length >= 70 ? m15 : h1, 'short');

    return {
      sym, bestSide,
      buyPct, sellPct, buyGrade, sellGrade, buyCoreOk, sellCoreOk,
      buyCriteria, sellCriteria,
      buySteps, sellSteps,
      btLong, btShort,
      targetBsl, targetSsl,
      h1Bias, m15Sweeps
    };
  }

  function getBias(arr) {
    if (!arr || arr.length < 25) return 'flat';
    const ema = calcEMA(arr, 20);
    const last = arr[arr.length - 1].c;
    const e = ema[ema.length - 1];
    const ePrev = ema[Math.max(0, ema.length - 6)] || e;
    if (last > e && e >= ePrev) return 'up';
    if (last < e && e <= ePrev) return 'dn';
    return 'flat';
  }

  // V1.0 Confirmation Candle detector (Engulfing, Pin Bar, strong close near high/low)
  function detectConfirmCandle(arr, isLong) {
    if (!arr || arr.length < 3) return { ok: false, name: 'Chưa có' };
    const c = arr[arr.length - 1];
    const p = arr[arr.length - 2];
    const rng = Math.max(1e-6, c.h - c.l);
    const body = Math.abs(c.c - c.o);
    const lw = (Math.min(c.o, c.c) - c.l) / rng;
    const uw = (c.h - Math.max(c.o, c.c)) / rng;
    if (isLong) {
      if (c.c > c.o && p.c < p.o && c.c >= p.o && c.o <= p.c) return { ok: true, name: 'Bullish Engulfing' };
      if (lw >= 0.5 && c.c >= c.o) return { ok: true, name: 'Bullish Pin Bar' };
      if (c.c > c.o && body / rng >= 0.65 && (c.h - c.c) / rng <= 0.2) return { ok: true, name: 'Nến tăng thân lớn' };
    } else {
      if (c.c < c.o && p.c > p.o && c.c <= p.o && c.o >= p.c) return { ok: true, name: 'Bearish Engulfing' };
      if (uw >= 0.5 && c.c <= c.o) return { ok: true, name: 'Bearish Pin Bar' };
      if (c.c < c.o && body / rng >= 0.65 && (c.c - c.l) / rng <= 0.2) return { ok: true, name: 'Nến giảm thân lớn' };
    }
    return { ok: false, name: 'Chờ nến xác nhận' };
  }

  function getSessionNameUtc7(tsMs) {
    const hr = new Date(tsMs + 7 * 3600000).getUTCHours();
    if (hr >= 14 && hr < 17) return 'London';
    if (hr >= 19 && hr < 23) return 'NY';
    if (hr >= 7 && hr < 14) return 'Á';
    return 'Khác';
  }

  function calcPerfStats(trades) {
    const wins = trades.filter(t => (t.pnl ?? 0) > 0 || t.status === 'win');
    const losses = trades.filter(t => (t.pnl ?? 0) < 0 || t.status === 'loss');
    const closed = wins.length + losses.length;
    const wr = closed > 0 ? Math.round((wins.length / closed) * 100) : 0;
    const grossWin = wins.reduce((s, t) => s + Math.abs(t.pnl ?? (t.rr || 1.5)), 0);
    const grossLoss = losses.reduce((s, t) => s + Math.abs(t.pnl ?? 1.0), 0);
    const pf = grossLoss > 0 ? +(grossWin / grossLoss).toFixed(2) : (grossWin > 0 ? '∞' : 0);
    const totalPnl = trades.reduce((s, t) => s + (t.pnl ?? 0), 0);
    const expectancyR = closed > 0 ? +((wins.reduce((s, t) => s + (t.rr || 1.5), 0) - losses.length) / closed).toFixed(2) : 0;

    // Max Drawdown % on equity curve starting $10,000
    let eq = 10000, peak = 10000, maxDd = 0;
    const chron = trades.slice().reverse();
    for (const t of chron) {
      eq += (t.pnl ?? (t.status === 'win' ? 75 : (t.status === 'loss' ? -50 : 0)));
      if (eq > peak) peak = eq;
      const dd = peak > 0 ? ((peak - eq) / peak) * 100 : 0;
      if (dd > maxDd) maxDd = dd;
    }
    return { wins: wins.length, losses: losses.length, closed, wr, pf, totalPnl, expectancyR, maxDd: +maxDd.toFixed(1) };
  }

  // Dedicated SMC D1 / H4 / M15 Setup (XAUUSD SMC PRO V1.0)
  function evaluateSmcD1H4M15Setup(sym = state.sym) {
    const d1Raw = state.candles[keyOf(sym, '1d')] || [];
    const h4Raw = state.candles[keyOf(sym, '4h')] || [];
    const _hasM15 = Array.isArray(state.candles[keyOf(sym, '15m')]) && state.candles[keyOf(sym, '15m')].length >= 20;
    const signalTf = _hasM15 ? '15m' : (state.tf || '15m');
    const m15Raw = _hasM15 ? state.candles[keyOf(sym, '15m')] : (state.candles[keyOf(sym, signalTf)] || []);
    if (h4Raw.length < 20 && m15Raw.length < 20) return null;

    // V8.9: Thống nhất 1 quy tắc nến ĐÃ ĐÓNG cho toàn bộ nhánh D1 / H4 / M15 (chống repaint)
    const d1 = getClosedCandles(d1Raw, '1d');
    const h4Closed = getClosedCandles(h4Raw, '4h');
    const m15 = getClosedCandles(m15Raw, signalTf);
    if (h4Closed.length < 2 && m15.length < 2) return null;
    const _sigTfMs = _TF_MS_V88[signalTf] || 900000;
    const _lastM15Bar = m15[m15.length - 1] || null;
    const candleClosedAt = (_lastM15Bar && Number.isFinite(_lastM15Bar.t)) ? (_lastM15Bar.t + _sigTfMs) : null;

    // 1. D1 (đã đóng): Main trend HH/HL vs LH/LL
    const d1Bias = getBias(d1);
    const d1Struct = detectStructure(d1, Math.min(4, state.cfg?.swingLen || 5));
    const d1BullOk = d1Bias === 'up' || d1Struct.lastBias === 'up';
    const d1BearOk = d1Bias === 'dn' || d1Struct.lastBias === 'dn';

    // 2. V8.9 H4 (đã đóng): neo Fibonacci theo confirmed swing (fallback 30 nến đóng nếu thiếu swing)
    const h4Struct = detectStructure(h4Closed, state.cfg?.swingLen || 5);
    const h4Fvgs = detectFVGs(h4Closed);
    const h4Obs = detectOBs(h4Closed, 1.05, 5);
    const h4Last = h4Closed[h4Closed.length - 1]?.c || m15[m15.length - 1]?.c || 0;
    const h4Atr = (calcATR(h4Closed, 14).slice(-1)[0]) || h4Last * 0.01;
    const h4Piv = detectPivots(h4Closed, Math.min(5, Math.max(3, state.cfg?.swingLen || 5)));
    const lastSwH = h4Piv.highs.length ? h4Piv.highs[h4Piv.highs.length - 1] : null;
    const lastSwL = h4Piv.lows.length ? h4Piv.lows[h4Piv.lows.length - 1] : null;
    const h4Win = h4Closed.slice(-30);
    const hasConfirmedSw = Boolean(lastSwH && lastSwL && lastSwH.price > lastSwL.price);
    const h4Hi = hasConfirmedSw ? lastSwH.price : (h4Win.length ? Math.max(...h4Win.map(c => c.h)) : h4Last);
    const h4Lo = hasConfirmedSw ? lastSwL.price : (h4Win.length ? Math.min(...h4Win.map(c => c.l)) : h4Last);
    const h4FibAnchor = hasConfirmedSw ? 'CONFIRMED_SWING' : 'ROLLING_FALLBACK';
    const h4Rng = Math.max(h4Hi - h4Lo, h4Atr);
    const fibBuyLo = h4Hi - h4Rng * 0.786, fibBuyHi = h4Hi - h4Rng * 0.618;
    const fibSellLo = h4Lo + h4Rng * 0.618, fibSellHi = h4Lo + h4Rng * 0.786;
    const h4FibBuy = h4Last >= fibBuyLo - h4Atr * 0.5 && h4Last <= fibBuyHi + h4Atr * 0.5;
    const h4FibSell = h4Last >= fibSellLo - h4Atr * 0.5 && h4Last <= fibSellHi + h4Atr * 0.5;
    const h4BullObFvg = h4Obs.some(o => o.type === 'bull' && h4Last >= o.bot - h4Atr && h4Last <= o.top + h4Atr) ||
                        h4Fvgs.some(f => f.type === 'bull' && h4Last >= f.origBot - h4Atr && h4Last <= f.origTop + h4Atr);
    const h4BearObFvg = h4Obs.some(o => o.type === 'bear' && h4Last >= o.bot - h4Atr && h4Last <= o.top + h4Atr) ||
                        h4Fvgs.some(f => f.type === 'bear' && h4Last >= f.origBot - h4Atr && h4Last <= f.origTop + h4Atr);

    // 3. M15: Sweep + MSS/CHoCH + Displacement + FVG/OB + Retest + R:R >= 2
    const m15Liq = detectLiquidity(m15, state.cfg?.swingLen || 5);
    const m15Sweeps = detectLiquiditySweeps(m15, m15Liq, 45);
    const m15Struct = detectStructure(m15, Math.min(4, state.cfg?.swingLen || 5));
    const m15Disp = detectDisplacement(m15, 18);
    const m15Fvgs = detectFVGs(m15);
    const m15Obs = detectOBs(m15, 1.05, 5);
    const m15Last = m15[m15.length - 1]?.c || h4Last;
    const m15Atr = (calcATR(m15, 14).slice(-1)[0]) || m15Last * 0.004;

    const m15BullFvg = m15Fvgs.slice().reverse().find(f => f.type === 'bull');
    const m15BearFvg = m15Fvgs.slice().reverse().find(f => f.type === 'bear');
    const m15BullOb = m15Obs.slice().reverse().find(o => o.type === 'bull');
    const m15BearOb = m15Obs.slice().reverse().find(o => o.type === 'bear');
    // V8.5: Chỉ nhận CHoCH/MSS đảo chiều thật sự (loại BOS tiếp diễn khỏi nhãn MSS)
    const m15BullMss = Boolean(m15Struct.events.slice(-4).some(e => (e.type === 'choch' || e.isMss) && e.dir === 'up'));
    const m15BearMss = Boolean(m15Struct.events.slice(-4).some(e => (e.type === 'choch' || e.isMss) && e.dir === 'dn'));
    const m15SweepSsl = Boolean(m15Sweeps.recentSsl);
    const m15SweepBsl = Boolean(m15Sweeps.recentBsl);
    // V8.9: m15 đã lọc qua getClosedCandles() nên phần tử cuối là nến ĐÃ ĐÓNG mới nhất
    const _m15Prev = m15[m15.length - 1];
    const _m15PrevRng = Math.max(1e-6, (_m15Prev.h - _m15Prev.l));
    const _bullReject = (_m15Prev.c > _m15Prev.o) || ((Math.min(_m15Prev.o, _m15Prev.c) - _m15Prev.l) / _m15PrevRng >= 0.38);
    const _bearReject = (_m15Prev.c < _m15Prev.o) || ((_m15Prev.h - Math.max(_m15Prev.o, _m15Prev.c)) / _m15PrevRng >= 0.38);
    const _touchBuy = Boolean((m15BullFvg && _m15Prev.l <= m15BullFvg.origTop + m15Atr * 0.35) || (m15BullOb && _m15Prev.l <= m15BullOb.top + m15Atr * 0.35));
    const _touchSell = Boolean((m15BearFvg && _m15Prev.h >= m15BearFvg.origBot - m15Atr * 0.35) || (m15BearOb && _m15Prev.h >= m15BearOb.bot - m15Atr * 0.35));
    const m15RetestBuy = _touchBuy && _bullReject;
    const m15RetestSell = _touchSell && _bearReject;

    const sigM15 = evaluateSignal(sym, '15m');
    const rrOk = sigM15 ? (sigM15.rr2 >= 2.0 || sigM15.rr1 >= 1.8) : false;

    const makeChecklist = (isBuy) => {
      const sigMatchesSide = Boolean(sigM15 && ((isBuy && sigM15.side === 'long') || (!isBuy && sigM15.side === 'short')));
      const sideRrOk = sigMatchesSide && (sigM15.rr2 >= 2.0 || sigM15.rr1 >= 1.8);
      const d1BiasLbl = d1Bias === 'up' ? 'TĂNG' : (d1Bias === 'dn' ? 'GIẢM' : 'NGANG');
      const d1StructLbl = d1Struct.lastBias === 'up' ? '↑' : (d1Struct.lastBias === 'dn' ? '↓' : '→');
      return [
      { text: '1. D1 đã xác định xu hướng chính.', ok: isBuy ? (d1Bias === 'up' || d1Struct.lastBias === 'up') : (d1Bias === 'dn' || d1Struct.lastBias === 'dn'), detail: `D1 ${d1BiasLbl} ${d1StructLbl}` },
      { text: '2. H4 có cấu trúc rõ ràng.', ok: Boolean(h4Struct.lastEvent), detail: h4Struct.lastEvent ? `${h4Struct.lastEvent.tag} ${h4Struct.lastEvent.dir === 'up' ? '↑' : '↓'}` : 'Đang tích luỹ' },
      { text: `3. Giá về vùng Fibonacci 0.618–0.786 (${h4FibAnchor}, tuỳ chọn).`, ok: isBuy ? h4FibBuy : h4FibSell, optional: true, detail: isBuy ? `${fmtP(fibBuyLo, sym)}–${fmtP(fibBuyHi, sym)}` : `${fmtP(fibSellLo, sym)}–${fmtP(fibSellHi, sym)}` },
      { text: '4. Có OB hoặc FVG H4 hợp lưu.', ok: isBuy ? h4BullObFvg : h4BearObFvg, detail: (isBuy ? h4BullObFvg : h4BearObFvg) ? 'Đã hợp lưu vùng H4' : 'Chưa trùng vùng' },
      { text: '5. M15 đã quét thanh khoản (Sweep, tuỳ chọn).', ok: isBuy ? m15SweepSsl : m15SweepBsl, optional: true, detail: isBuy ? (m15Sweeps.recentSsl?.label || 'Chưa quét SSL') : (m15Sweeps.recentBsl?.label || 'Chưa quét BSL') },
      { text: '6. M15 đã xác nhận MSS/CHoCH.', ok: isBuy ? m15BullMss : m15BearMss, detail: (isBuy ? m15BullMss : m15BearMss) ? 'Đã phá cấu trúc M15' : 'Chưa phá' },
      { text: '7. Có FVG hoặc OB M15 tìm Entry.', ok: isBuy ? Boolean(m15BullFvg || m15BullOb) : Boolean(m15BearFvg || m15BearOb), detail: (isBuy ? (m15BullFvg ? 'FVG+' : (m15BullOb ? 'OB+' : 'Chưa có')) : (m15BearFvg ? 'FVG-' : (m15BearOb ? 'OB-' : 'Chưa có'))) },
      { text: '8. Giá đã retest vùng Entry (nến M15 đóng).', ok: isBuy ? m15RetestBuy : m15RetestSell, detail: (isBuy ? m15RetestBuy : m15RetestSell) ? 'Đã xác nhận retest' : 'Chờ nến đóng xác nhận' },
      { text: '9. Đã xác định SL & TP (khung M15).', ok: sigMatchesSide, detail: sigMatchesSide ? `M15: SL ${fmtP(sigM15.sl, sym)} · TP ${fmtP(sigM15.tp1, sym)}` : `Chưa có setup ${isBuy ? 'BUY' : 'SELL'} M15` },
      { text: '10. Risk/Reward đạt tối thiểu 1:2 (tuỳ chọn).', ok: sideRrOk, optional: true, detail: sigMatchesSide ? `TP1 ${sigM15.rr1.toFixed(1)}R · TP2 ${sigM15.rr2.toFixed(1)}R` : '—' }
    ].map(item => ({
      ...item,
      auditStatus: item.detail === '—' ? 'NOT_CHECKED' : (item.ok ? 'PASS' : (item.optional ? 'OPTIONAL' : 'FAIL'))
    }));
    };

    const confBuy = detectConfirmCandle(m15, true);
    const confSell = detectConfirmCandle(m15, false);
    const buyChecks = makeChecklist(true);
    const sellChecks = makeChecklist(false);
    const buyCoreOk = isChecklist10CorePassed(buyChecks);
    const sellCoreOk = isChecklist10CorePassed(sellChecks);
    const buyPct = buyChecks.length ? Math.round((buyChecks.filter(x => x.ok).length / buyChecks.length) * 100) : 0;
    const sellPct = sellChecks.length ? Math.round((sellChecks.filter(x => x.ok).length / sellChecks.length) * 100) : 0;
    const bestSide = sellPct > buyPct ? 'short' : 'long';

    const gradeOf = (isBuy) => {
      const aligned = isBuy ? (d1BullOk && h4FibBuy) : (d1BearOk && h4FibSell);
      const sw = isBuy ? m15SweepSsl : m15SweepBsl;
      const ms = isBuy ? m15BullMss : m15BearMss;
      const cf = isBuy ? confBuy.ok : confSell.ok;
      const bothZ = isBuy ? (m15BullFvg && m15BullOb) : (m15BearFvg && m15BearOb);
      const oneZ = isBuy ? (m15BullFvg || m15BullOb) : (m15BearFvg || m15BearOb);
      if (aligned && sw && ms && bothZ && cf && rrOk) return 'A+';
      if (aligned && sw && ms && oneZ && cf) return 'A';
      return 'B';
    };
    const buyGrade = gradeOf(true);
    const sellGrade = gradeOf(false);
    const gradeReasonOf = (isBuy) => {
      const aligned = isBuy ? (d1BullOk && h4FibBuy) : (d1BearOk && h4FibSell);
      const sw = isBuy ? m15SweepSsl : m15SweepBsl;
      const ms = isBuy ? m15BullMss : m15BearMss;
      const cf = isBuy ? confBuy.ok : confSell.ok;
      const bothZ = isBuy ? (m15BullFvg && m15BullOb) : (m15BearFvg && m15BearOb);
      const oneZ = isBuy ? (m15BullFvg || m15BullOb) : (m15BearFvg || m15BearOb);
      const miss = [];
      if (!(isBuy ? d1BullOk : d1BearOk)) miss.push('D1');
      if (!(isBuy ? h4FibBuy : h4FibSell)) miss.push('H4_FIB_OPT');
      if (!sw) miss.push('SWEEP_OPT');
      if (!ms) miss.push('MSS');
      if (!oneZ) miss.push('M15_ZONE');
      else if (!bothZ) miss.push('SECOND_ZONE_OPT');
      if (!cf) miss.push('CONFIRM_CANDLE');
      if (!rrOk) miss.push('RR_OPT');
      return aligned && sw && ms && bothZ && cf && rrOk ? 'ALL_CORE_AND_OPT_PASS' : `Thiếu: ${miss.join(', ')}`;
    };
    const corePctOf = (checks) => {
      const core = checks.filter(x => !x.optional);
      return core.length ? Math.round((core.filter(x => x.ok).length / core.length) * 100) : 0;
    };
    const buyCoreChecklistPct = corePctOf(buyChecks);
    const sellCoreChecklistPct = corePctOf(sellChecks);

    // V8.9: Signal Rejection Audit (ghi nhận từng cổng PASS/FAIL/NOT_CHECKED + lý do loại)
    const buildGateAudit = (isBuy) => {
      const gates = {
        D1: (d1.length < 2) ? 'NOT_CHECKED' : ((isBuy ? d1BullOk : d1BearOk) ? 'PASS' : 'FAIL'),
        H4: (h4Closed.length < 2) ? 'NOT_CHECKED' : ((Boolean(h4Struct.lastEvent) && (isBuy ? h4BullObFvg : h4BearObFvg)) ? 'PASS' : 'FAIL'),
        Sweep: (isBuy ? m15SweepSsl : m15SweepBsl) ? 'PASS' : 'FAIL',
        MSS_CHoCH: (isBuy ? m15BullMss : m15BearMss) ? 'PASS' : 'FAIL',
        OB_FVG: (isBuy ? Boolean(m15BullFvg || m15BullOb) : Boolean(m15BearFvg || m15BearOb)) ? 'PASS' : 'FAIL',
        Retest: (isBuy ? m15RetestBuy : m15RetestSell) ? 'PASS' : 'FAIL',
        ConfirmCandle: (isBuy ? confBuy.ok : confSell.ok) ? 'PASS' : 'FAIL',
        RR: (!sigM15) ? 'NOT_CHECKED' : (rrOk ? 'PASS' : 'FAIL'),
      };
      const rejectReasons = Object.entries(gates).filter(([, v]) => v === 'FAIL').map(([k]) => k);
      return {
        side: isBuy ? 'long' : 'short',
        gates,
        passedAll: rejectReasons.length === 0 && Object.values(gates).every(v => v === 'PASS'),
        rejectReasons,
        grade: isBuy ? buyGrade : sellGrade,
        gradeReason: gradeReasonOf(isBuy),
      };
    };
    const rejectionAudit = {
      timestamp: Date.now(),
      sym,
      chartTimeframe: state.tf || '15m',
      signalTimeframe: signalTf,
      candleClosedAt,
      usedClosedCandlesOnly: true,
      waveId: state.currentWaveId || null,
      auditSource: 'evaluateSmcD1H4M15Setup',
      evaluateSignalRef: sigM15 ? { status: sigM15.status, side: sigM15.side, grade: sigM15.grade, score: sigM15.score } : null,
      long: buildGateAudit(true),
      short: buildGateAudit(false),
    };
    if (typeof state === 'object') {
      if (!Array.isArray(state.rejectionAuditLog)) state.rejectionAuditLog = [];
      const _rKey = `${sym}_${signalTf}_${candleClosedAt}`;
      if (!state.rejectionAuditLog.some(x => x._key === _rKey)) {
        state.rejectionAuditLog.push({ _key: _rKey, ...rejectionAudit });
        if (state.rejectionAuditLog.length > 200) state.rejectionAuditLog = state.rejectionAuditLog.slice(-200);
      }
    }

    const btLong = calcHistoricalAccuracy(h4Closed.length >= 70 ? h4Closed : m15, 'long');
    const btShort = calcHistoricalAccuracy(h4Closed.length >= 70 ? h4Closed : m15, 'short');

    const buyCriteria = [
      { key: 'd1', label: 'D1 Xu hướng', buyText: 'HH/HL Tăng', sellText: 'LH/LL Giảm', ok: d1BullOk },
      { key: 'h4f', label: 'H4 Fib 0.618–0.786', buyText: 'Vùng Discount', sellText: 'Vùng Premium', ok: h4FibBuy },
      { key: 'h4z', label: 'H4 OB/FVG', buyText: 'Bullish Zone', sellText: 'Bearish Zone', ok: h4BullObFvg },
      { key: 'liq', label: 'M15 Sweep', buyText: 'Quét SSL', sellText: 'Quét BSL', ok: m15SweepSsl },
      { key: 'mss', label: 'M15 MSS/CHoCH', buyText: 'Bullish MSS', sellText: 'Bearish MSS', ok: m15BullMss },
      { key: 'disp', label: 'M15 Displacement', buyText: 'Tăng mạnh', sellText: 'Giảm mạnh', ok: m15Disp.bull },
      { key: 'ret', label: 'M15 Retest', buyText: 'FVG/OB+', sellText: 'FVG/OB-', ok: m15RetestBuy }
    ];
    const sellCriteria = [
      { key: 'd1', label: 'D1 Xu hướng', buyText: 'HH/HL Tăng', sellText: 'LH/LL Giảm', ok: d1BearOk },
      { key: 'h4f', label: 'H4 Fib 0.618–0.786', buyText: 'Vùng Discount', sellText: 'Vùng Premium', ok: h4FibSell },
      { key: 'h4z', label: 'H4 OB/FVG', buyText: 'Bullish Zone', sellText: 'Bearish Zone', ok: h4BearObFvg },
      { key: 'liq', label: 'M15 Sweep', buyText: 'Quét SSL', sellText: 'Quét BSL', ok: m15SweepBsl },
      { key: 'mss', label: 'M15 MSS/CHoCH', buyText: 'Bullish MSS', sellText: 'Bearish MSS', ok: m15BearMss },
      { key: 'disp', label: 'M15 Displacement', buyText: 'Tăng mạnh', sellText: 'Giảm mạnh', ok: m15Disp.bear },
      { key: 'ret', label: 'M15 Retest', buyText: 'FVG/OB+', sellText: 'FVG/OB-', ok: m15RetestSell }
    ];

    return {
      sym, bestSide, buyPct, sellPct, buyCoreChecklistPct, sellCoreChecklistPct,
      buyGrade, sellGrade, buyGradeReason: gradeReasonOf(true), sellGradeReason: gradeReasonOf(false),
      buyCoreOk, sellCoreOk,
      chartTimeframe: state.tf || '15m', signalTimeframe: signalTf, candleClosedAt, usedClosedCandlesOnly: true,
      auditSource: 'evaluateSmcD1H4M15Setup',
      evaluateSignalRef: rejectionAudit.evaluateSignalRef,
      rejectionAudit,
      confBuy, confSell,
      buyCriteria, sellCriteria,
      buySteps: buyChecks, sellSteps: sellChecks,
      btLong, btShort
    };
  }


  // ==================== V9.0: INTRADAY SMC H1/M15 (ĐỘC LẬP VỚI SWING H4/M15) ====================
  function _getSessionVnV90(tsMs) {
    const vnHour = new Date(tsMs + 7 * 3600000).getUTCHours();
    if (vnHour >= 14 && vnHour < 20) return 'London';
    if (vnHour >= 20 || vnHour < 4) return 'NY';
    return 'Asia';
  }

  function evaluateIntradayH1M15(sym = state.sym, overrideBars = null) {
    const h4Raw = overrideBars?.h4 || state.candles[keyOf(sym, '4h')] || [];
    const h1Raw = overrideBars?.h1 || state.candles[keyOf(sym, '1h')] || [];
    const m15Raw = overrideBars?.m15 || state.candles[keyOf(sym, '15m')] || [];
    const nowRef = overrideBars?.nowTs || Date.now();

    const h4 = overrideBars ? h4Raw : getClosedCandles(h4Raw, '4h', nowRef);
    const h1 = overrideBars ? h1Raw : getClosedCandles(h1Raw, '1h', nowRef);
    const m15 = overrideBars ? m15Raw : getClosedCandles(m15Raw, '15m', nowRef);
    if (h1.length < 25 || m15.length < 25) return null;

    const lastM15 = m15[m15.length - 1];
    const lastH1 = h1[h1.length - 1];
    const candleClosedAt = (lastM15 && Number.isFinite(lastM15.t)) ? (lastM15.t + 900000) : null;
    const session = candleClosedAt ? _getSessionVnV90(candleClosedAt) : _getSessionVnV90(nowRef);

    // 1. H4 Bias tổng thể (chỉ nến đóng; Neutral có thể đứng ngoài hoặc giao dịch có điều kiện)
    const h4BiasRaw = h4.length >= 20 ? getBias(h4) : 'flat';
    const h4Struct = h4.length >= 20 ? detectStructure(h4, Math.min(4, state.cfg?.swingLen || 5)) : { lastBias: 'flat' };
    const h4Dir = (h4BiasRaw === 'up' || h4Struct.lastBias === 'up') ? 'bull'
      : ((h4BiasRaw === 'dn' || h4Struct.lastBias === 'dn') ? 'bear' : 'neutral');
    const h4StrongBull = h4BiasRaw === 'up' && h4Struct.lastBias === 'up';
    const h4StrongBear = h4BiasRaw === 'dn' && h4Struct.lastBias === 'dn';

    // 2. H1 Cấu trúc Intraday / POI (xác nhận BOS/CHoCH bằng nến đóng, lọc sideway & Premium/Discount)
    const h1Struct = detectStructure(h1, Math.min(4, state.cfg?.swingLen || 5));
    const h1Fvgs = detectFVGs(h1).filter(f => !f.mitigated);
    const h1Obs = detectOBs(h1, 1.05, 5).filter(o => !o.mitigated);
    const h1Atr = (calcATR(h1, 14).slice(-1)[0]) || lastH1.c * 0.005;
    const h1LowVol = lastH1.c > 0 ? (h1Atr / lastH1.c) < 0.0008 : false;

    const h1Win = h1.slice(-30);
    const h1Hi = Math.max(...h1Win.map(c => c.h));
    const h1Lo = Math.min(...h1Win.map(c => c.l));
    const h1Rng = Math.max(h1Hi - h1Lo, h1Atr);
    const h1Pos = (lastM15.c - h1Lo) / h1Rng; // <= 0.50 Discount, >= 0.50 Premium
    const h1MidRange = h1Pos > 0.35 && h1Pos < 0.65;
    const h1BullBosClose = Boolean(h1Struct.events.slice(-4).some(e => (e.tag === 'BOS' || e.tag === 'CHoCH' || e.isMss) && e.dir === 'up'));
    const h1BearBosClose = Boolean(h1Struct.events.slice(-4).some(e => (e.tag === 'BOS' || e.tag === 'CHoCH' || e.isMss) && e.dir === 'dn'));
    const h1Sideway = h1LowVol || (!h1BullBosClose && !h1BearBosClose && h1MidRange);

    const h1BullPoi = h1Obs.slice().reverse().find(o => o.type === 'bull' && lastM15.c >= o.bot - h1Atr * 0.6 && lastM15.c <= o.top + h1Atr * 0.8)
      || h1Fvgs.slice().reverse().find(f => f.type === 'bull' && lastM15.c >= f.origBot - h1Atr * 0.6 && lastM15.c <= f.origTop + h1Atr * 0.8)
      || null;
    const h1BearPoi = h1Obs.slice().reverse().find(o => o.type === 'bear' && lastM15.c >= o.bot - h1Atr * 0.8 && lastM15.c <= o.top + h1Atr * 0.6)
      || h1Fvgs.slice().reverse().find(f => f.type === 'bear' && lastM15.c >= f.origBot - h1Atr * 0.8 && lastM15.c <= f.origTop + h1Atr * 0.6)
      || null;

    // 3. M15 Entry: Sweep -> MSS/BOS -> Displacement -> Retest OB/FVG (nến đóng)
    const m15Liq = detectLiquidity(m15, Math.min(4, state.cfg?.swingLen || 5));
    const m15Sweeps = detectLiquiditySweeps(m15, m15Liq, 40);
    const m15Struct = detectStructure(m15, Math.min(3, state.cfg?.swingLen || 4));
    const m15Disp = detectDisplacement(m15, 16);
    const m15Fvgs = detectFVGs(m15).filter(f => !f.mitigated);
    const m15Obs = detectOBs(m15, 1.05, 5).filter(o => !o.mitigated);
    const m15Atr = (calcATR(m15, 14).slice(-1)[0]) || lastM15.c * 0.0025;

    const m15BullFvg = m15Fvgs.slice().reverse().find(f => f.type === 'bull') || null;
    const m15BearFvg = m15Fvgs.slice().reverse().find(f => f.type === 'bear') || null;
    const m15BullOb = m15Obs.slice().reverse().find(o => o.type === 'bull') || null;
    const m15BearOb = m15Obs.slice().reverse().find(o => o.type === 'bear') || null;

    const m15BullBreak = Boolean(m15Struct.events.slice(-4).some(e => (e.tag === 'BOS' || e.tag === 'CHoCH' || e.isMss) && e.dir === 'up'));
    const m15BearBreak = Boolean(m15Struct.events.slice(-4).some(e => (e.tag === 'BOS' || e.tag === 'CHoCH' || e.isMss) && e.dir === 'dn'));
    const m15SweepSsl = Boolean(m15Sweeps.recentSsl);
    const m15SweepBsl = Boolean(m15Sweeps.recentBsl);

    const rngLast = Math.max(1e-6, lastM15.h - lastM15.l);
    const bullReject = (lastM15.c > lastM15.o) || ((Math.min(lastM15.o, lastM15.c) - lastM15.l) / rngLast >= 0.35);
    const bearReject = (lastM15.c < lastM15.o) || ((lastM15.h - Math.max(lastM15.o, lastM15.c)) / rngLast >= 0.35);
    const touchBuy = Boolean((m15BullFvg && lastM15.l <= m15BullFvg.origTop + m15Atr * 0.4) || (m15BullOb && lastM15.l <= m15BullOb.top + m15Atr * 0.4));
    const touchSell = Boolean((m15BearFvg && lastM15.h >= m15BearFvg.origBot - m15Atr * 0.4) || (m15BearOb && lastM15.h >= m15BearOb.bot - m15Atr * 0.4));
    const m15RetestBuy = touchBuy && bullReject;
    const m15RetestSell = touchSell && bearReject;

    const buildPlan = (isBuy) => {
      const entry = lastM15.c;
      const buf = m15Atr * 0.25;
      const recentSlice = m15.slice(-12);
      const swLow = Math.min(...recentSlice.map(c => c.l));
      const swHigh = Math.max(...recentSlice.map(c => c.h));
      const obRef = isBuy ? m15BullOb : m15BearOb;
      const sl = isBuy
        ? Math.min(swLow, obRef ? obRef.bot : swLow) - buf
        : Math.max(swHigh, obRef ? obRef.top : swHigh) + buf;
      const slDist = Math.abs(entry - sl);
      const validSl = slDist > 0.5;
      const h1SwingTgt = isBuy
        ? Math.max(h1Hi, entry + slDist * 1.5)
        : Math.min(h1Lo, entry - slDist * 1.5);
      const tp1 = isBuy ? entry + slDist * 1.5 : entry - slDist * 1.5;
      const tp2 = h1SwingTgt;
      const tp3 = isBuy ? entry + slDist * 2.5 : entry - slDist * 2.5;
      const rr1 = validSl ? +(Math.abs(tp1 - entry) / slDist).toFixed(2) : 0;
      const rr2 = validSl ? +(Math.abs(tp2 - entry) / slDist).toFixed(2) : 0;
      const poiId = isBuy
        ? (h1BullPoi ? `H1_${h1BullPoi.type}_${Math.round((h1BullPoi.bot ?? h1BullPoi.origBot ?? 0))}` : `M15_L_${Math.round(swLow)}`)
        : (h1BearPoi ? `H1_${h1BearPoi.type}_${Math.round((h1BearPoi.top ?? h1BearPoi.origTop ?? 0))}` : `M15_H_${Math.round(swHigh)}`);
      return { entry, sl, tp1, tp2, tp3, slDist: +slDist.toFixed(2), rr1, rr2, rrOk: validSl && rr2 >= 1.5, poiId };
    };

    const longPlan = buildPlan(true);
    const shortPlan = buildPlan(false);

    const evalSide = (isBuy) => {
      const h4Ok = isBuy ? !h4StrongBear : !h4StrongBull;
      const h1BosOk = isBuy ? h1BullBosClose : h1BearBosClose;
      const h1ZoneOk = isBuy ? Boolean(h1BullPoi && h1Pos <= 0.60) : Boolean(h1BearPoi && h1Pos >= 0.40);
      const m15SwOk = isBuy ? m15SweepSsl : m15SweepBsl;
      const m15BrkOk = isBuy ? m15BullBreak : m15BearBreak;
      const m15DispOk = isBuy ? m15Disp.bull : m15Disp.bear;
      const m15RetOk = isBuy ? m15RetestBuy : m15RetestSell;
      const plan = isBuy ? longPlan : shortPlan;

      const checks = [
        { key: 'h4', label: 'H4 Bias (không ngược mạnh)', ok: h4Ok, buyText: h4Dir.toUpperCase(), sellText: h4Dir.toUpperCase(), detail: h4Dir.toUpperCase() },
        { key: 'h1bos', label: 'H1 BOS/CHoCH (close)', ok: h1BosOk, buyText: 'Tăng close', sellText: 'Giảm close', detail: h1BosOk ? 'Đã xác nhận' : 'Chưa rõ' },
        { key: 'h1poi', label: 'H1 POI + Discount/Premium', ok: h1ZoneOk && !h1Sideway, buyText: 'OB/FVG Discount', sellText: 'OB/FVG Premium', detail: h1Sideway ? 'H1 đi ngang' : `Pos ${Math.round(h1Pos * 100)}%` },
        { key: 'sw', label: 'M15 Sweep thanh khoản', ok: m15SwOk, buyText: 'Quét SSL', sellText: 'Quét BSL', detail: m15SwOk ? 'Đã quét' : 'Chưa quét' },
        { key: 'mss', label: 'M15 MSS/BOS', ok: m15BrkOk, buyText: 'Bull break', sellText: 'Bear break', detail: m15BrkOk ? 'Đã phá' : 'Chưa phá' },
        { key: 'disp', label: 'M15 Displacement', ok: m15DispOk, buyText: 'Lực tăng', sellText: 'Lực giảm', detail: m15DispOk ? 'Đạt' : 'Chưa đủ' },
        { key: 'ret', label: 'M15 Retest OB/FVG (đóng)', ok: m15RetOk, buyText: 'Retest+', sellText: 'Retest-', detail: m15RetOk ? 'Xác nhận' : 'Chờ retest' },
        { key: 'rr', label: 'RR dự kiến ≥ 1:1.5', ok: plan.rrOk, buyText: `1:${plan.rr2}`, sellText: `1:${plan.rr2}`, detail: `SL ${plan.slDist} · RR ${plan.rr2}` }
      ];
      const passed = checks.filter(c => c.ok).length;
      const pct = Math.round((passed / checks.length) * 100);
      const rejectReasons = checks.filter(c => !c.ok && c.key !== 'sw').map(c => c.key);
      const stateLbl = (!h4Ok || h1Sideway) ? 'invalidated'
        : (h1BosOk && h1ZoneOk && m15BrkOk && m15RetOk && plan.rrOk ? 'entry'
        : (h1BosOk && h1ZoneOk && m15BrkOk && !m15RetOk ? 'WAIT_RETEST'
        : (h1BosOk && h1ZoneOk && (m15SwOk || m15BrkOk) ? 'confirmed'
        : 'candidate')));
      const grade = stateLbl === 'entry' && m15SwOk && m15DispOk ? 'A+'
        : (stateLbl === 'entry' ? 'A' : (stateLbl === 'confirmed' ? 'B' : 'C'));
      return { checks, pct, stateLbl, grade, rejectReasons };
    };

    const longEval = evalSide(true);
    const shortEval = evalSide(false);
    const bestSide = shortEval.pct > longEval.pct ? 'short' : 'long';

    return {
      sym,
      strategy: 'intraday_h1_m15',
      title: 'Intraday H1/M15 (H4 Bias → H1 POI → M15 Entry)',
      bestSide,
      buyPct: longEval.pct,
      sellPct: shortEval.pct,
      buyGrade: longEval.grade,
      sellGrade: shortEval.grade,
      longState: longEval.stateLbl,
      shortState: shortEval.stateLbl,
      buyCriteria: longEval.checks,
      sellCriteria: shortEval.checks,
      longPlan,
      shortPlan,
      h4Dir,
      h1Pos: +h1Pos.toFixed(2),
      h1Sideway,
      h1Atr: +h1Atr.toFixed(2),
      m15Atr: +m15Atr.toFixed(2),
      session,
      riskHint: '0.25–0.5% vốn',
      candleClosedAt,
      usedClosedCandlesOnly: true
    };
  }

  function buildIntradayH1M15Signals(sym = state.sym, opts = {}) {
    const h4All = getClosedCandles(opts.h4 || state.candles[keyOf(sym, '4h')] || [], '4h', opts.nowTs || Date.now());
    const h1All = getClosedCandles(opts.h1 || state.candles[keyOf(sym, '1h')] || [], '1h', opts.nowTs || Date.now());
    const m15All = getClosedCandles(opts.m15 || state.candles[keyOf(sym, '15m')] || [], '15m', opts.nowTs || Date.now());
    const maxPerDay = opts.maxPerDay || 3;
    const dailyMaxLossR = opts.dailyMaxLossR ?? -2.0;
    const costR = opts.costR ?? 0.05;
    const signals = [];
    const seenPoi = new Set();
    const dayStats = {};

    if (m15All.length < 60 || h1All.length < 30) {
      return { strategy: 'intraday_h1_m15', signals, analytics: { total: 0, wins: 0, losses: 0, ambiguous: 0, wr: 0, profitFactor: 0, expectancyR: 0, netR: 0, maxDdR: 0, bySide: { long: 0, short: 0 }, bySession: {} } };
    }

    const startIdx = Math.max(40, m15All.length - (opts.lookbackBars || 450));
    let activeUntilIdx = -1;

    for (let i = startIdx; i < m15All.length - 1; i++) {
      if (i <= activeUntilIdx) continue;
      const curBar = m15All[i];
      const closeTs = curBar.t + 900000;
      const dayKey = new Date(closeTs + 7 * 3600000).toISOString().slice(0, 10);
      if (!dayStats[dayKey]) dayStats[dayKey] = { count: 0, r: 0 };
      if (dayStats[dayKey].count >= maxPerDay || dayStats[dayKey].r <= dailyMaxLossR) continue;

      const h4Sub = h4All.filter(b => b.t + 14400000 <= closeTs);
      const h1Sub = h1All.filter(b => b.t + 3600000 <= closeTs);
      const m15Sub = m15All.slice(Math.max(0, i - 119), i + 1);
      if (h1Sub.length < 25 || m15Sub.length < 25) continue;

      const ev = evaluateIntradayH1M15(sym, { h4: h4Sub, h1: h1Sub, m15: m15Sub, nowTs: closeTs });
      if (!ev) continue;
      const side = ev.longState === 'entry' ? 'long' : (ev.shortState === 'entry' ? 'short' : null);
      if (!side) continue;
      const plan = side === 'long' ? ev.longPlan : ev.shortPlan;
      const poiKey = `${dayKey}_${side}_${plan.poiId}`;
      if (seenPoi.has(poiKey)) continue;
      seenPoi.add(poiKey);

      // Mô phỏng khớp lệnh thận trọng trên các nến kế tiếp (không look-ahead)
      let outcome = 'open';
      let exitBar = null;
      let exitIdx = m15All.length - 1;
      let ambiguous = false;
      for (let j = i + 1; j < m15All.length; j++) {
        const res = resolveBarOutcomeV87(side, m15All[j], plan.sl, plan.tp1, plan.tp2, plan.tp3);
        if (res.outcome === 'AMBIGUOUS_BAR') {
          outcome = 'loss';
          ambiguous = true;
          exitBar = m15All[j];
          exitIdx = j;
          break;
        }
        if (res.outcome === 'SL') {
          outcome = 'loss';
          exitBar = m15All[j];
          exitIdx = j;
          break;
        }
        if (res.outcome === 'TP1' || res.outcome === 'TP2' || res.outcome === 'TP3') {
          outcome = 'win';
          exitBar = m15All[j];
          exitIdx = j;
          break;
        }
        // Đóng cuối ngày cho Intraday sau ~32 nến M15 (8 giờ)
        if (j - i >= 32) {
          const rMtm = side === 'long' ? (m15All[j].c - plan.entry) / Math.max(1e-6, plan.slDist) : (plan.entry - m15All[j].c) / Math.max(1e-6, plan.slDist);
          const netMtm = +(rMtm - costR).toFixed(2);
          outcome = netMtm >= 0 ? 'win' : 'loss';
          exitBar = m15All[j];
          exitIdx = j;
          signals.push({
            id: `INTRADAY_H1M15_${closeTs}_${side}`,
            strategy: 'intraday_h1_m15',
            sym, tf: '15m', side, status: outcome,
            entry: +plan.entry.toFixed(2), sl: +plan.sl.toFixed(2), tp1: +plan.tp1.toFixed(2), tp2: +plan.tp2.toFixed(2),
            rr: plan.rr1, time: closeTs, closeTime: m15All[j].t + 900000,
            session: ev.session, poiId: plan.poiId, ambiguous: false, closeReason: 'EOD_8H',
            ictTag: 'H4-H1-M15', srcSetupLbl: 'Intraday',
            entryTrigger: `H4 ${ev.h4Dir.toUpperCase()} · H1 ${ev.h1Pos <= 0.5 ? 'Discount' : 'Premium'} · M15 Retest (${plan.poiId})`,
            source: sym === 'BTCUSDT' ? 'Binance' : 'Twelve Data XAU/USD',
            realized_R: netMtm,
          });
          dayStats[dayKey].count += 1;
          dayStats[dayKey].r += (rMtm - costR);
          activeUntilIdx = j;
          outcome = 'recorded';
          break;
        }
      }
      if (outcome === 'recorded') continue;
      if (outcome === 'win' || outcome === 'loss') {
        const grossR = outcome === 'win' ? plan.rr1 : -1.0;
        const netR = +(grossR - costR).toFixed(2);
        signals.push({
          id: `INTRADAY_H1M15_${closeTs}_${side}`,
          strategy: 'intraday_h1_m15',
          sym, tf: '15m', side, status: outcome,
          entry: +plan.entry.toFixed(2), sl: +plan.sl.toFixed(2), tp1: +plan.tp1.toFixed(2), tp2: +plan.tp2.toFixed(2),
          rr: plan.rr1, time: closeTs, closeTime: exitBar.t + 900000,
          session: ev.session, poiId: plan.poiId, ambiguous, closeReason: ambiguous ? 'AMBIGUOUS_BAR_AS_SL' : (outcome === 'win' ? 'TP1' : 'SL'), ictTag: 'H4-H1-M15', srcSetupLbl: 'Intraday', entryTrigger: `H4 ${ev.h4Dir.toUpperCase()} · H1 ${ev.h1Pos <= 0.5 ? 'Discount' : 'Premium'} · M15 Retest (${plan.poiId})`, source: sym === 'BTCUSDT' ? 'Binance' : 'Twelve Data XAU/USD',
          realized_R: netR,
        });
        dayStats[dayKey].count += 1;
        dayStats[dayKey].r += netR;
        activeUntilIdx = exitIdx;
      } else {
        signals.push({
          id: `INTRADAY_H1M15_${closeTs}_${side}`,
          strategy: 'intraday_h1_m15',
          sym, tf: '15m', side, status: 'open',
          entry: +plan.entry.toFixed(2), sl: +plan.sl.toFixed(2), tp1: +plan.tp1.toFixed(2), tp2: +plan.tp2.toFixed(2),
          rr: plan.rr1, time: closeTs, closeTime: null,
          session: ev.session, poiId: plan.poiId, ambiguous: false, closeReason: 'Đang mở', ictTag: 'H4-H1-M15', srcSetupLbl: 'Intraday', entryTrigger: `H4 ${ev.h4Dir.toUpperCase()} · H1 ${ev.h1Pos <= 0.5 ? 'Discount' : 'Premium'} · M15 Retest (${plan.poiId})`, source: sym === 'BTCUSDT' ? 'Binance' : 'Twelve Data XAU/USD',
          realized_R: null,
        });
      }
    }

    const closed = signals.filter(s => s.status === 'win' || s.status === 'loss');
    const wins = closed.filter(s => s.status === 'win');
    const losses = closed.filter(s => s.status === 'loss');
    const grossWin = wins.reduce((a, s) => a + Math.max(0, s.realized_R || 0), 0);
    const grossLoss = Math.abs(losses.reduce((a, s) => a + Math.min(0, s.realized_R || 0), 0));
    let eq = 0, peak = 0, maxDd = 0;
    for (const s of closed) {
      eq += (s.realized_R || 0);
      if (eq > peak) peak = eq;
      if (eq - peak < maxDd) maxDd = eq - peak;
    }
    const bySession = {};
    for (const s of closed) {
      if (!bySession[s.session]) bySession[s.session] = { n: 0, w: 0, r: 0 };
      bySession[s.session].n++;
      if (s.status === 'win') bySession[s.session].w++;
      bySession[s.session].r = +(bySession[s.session].r + (s.realized_R || 0)).toFixed(2);
    }
    return {
      strategy: 'intraday_h1_m15',
      signals,
      analytics: {
        total: closed.length,
        open: signals.filter(s => s.status === 'open').length,
        wins: wins.length,
        losses: losses.length,
        ambiguous: closed.filter(s => s.ambiguous).length,
        wr: closed.length ? +((wins.length / closed.length) * 100).toFixed(1) : 0,
        profitFactor: grossLoss > 0 ? +(grossWin / grossLoss).toFixed(2) : (grossWin > 0 ? 99 : 0),
        expectancyR: closed.length ? +(eq / closed.length).toFixed(2) : 0,
        netR: +eq.toFixed(2),
        maxDdR: +maxDd.toFixed(2),
        sampleTier: _sampleTierV92(closed.length),
        bySide: {
          long: closed.filter(s => s.side === 'long').length,
          short: closed.filter(s => s.side === 'short').length,
        },
        bySession
      }
    };
  }


  // ==================== V9.7: ENTRY ĐỀ XUẤT (M15 & H1) — LỆNH ĐỘC LẬP, TÍNH WR & GIẢ LẬP ====================

  // V9.7: Biến Entry đề xuất (M15/H1) thành lệnh độc lập có mô phỏng TP/SL & tính WR/Giả lập (khử trùng theo vùng)
  function buildSuggestedEntrySignalsForSym(sym, limit = 40) {
    if (sym === 'PAXGUSDT' && !isXauSourceUnified()) return [];
    const dec = (typeof symMeta === 'function' ? symMeta(sym).dec : 2) || 2;
    const isXau = sym === 'PAXGUSDT';
    const out = [];
    const seen = new Set();

    for (const side of ['long', 'short']) {
      const sg = typeof computeSuggestedEntryM15H1 === 'function' ? computeSuggestedEntryM15H1(sym, side) : null;
      if (!sg) continue;
      for (const key of ['m15', 'h1']) {
        const p = sg[key];
        if (!p || !Number.isFinite(p.entry) || !Number.isFinite(p.sl) || !Number.isFinite(p.tp1)) continue;
        const zoneKey = `${sym}_${p.tf}_${side}_${p.src}_${Math.round(p.entry)}`;
        if (seen.has(zoneKey)) continue;
        seen.add(zoneKey);

        const isLong = side === 'long';
        const bars = state.candles[keyOf(sym, p.tf)] || [];
        const look = bars.slice(-96);
        const curPx = state.ticker?.[sym]?.price || (look.length ? look[look.length - 1].c : p.entry);
        let fillIdx = -1;
        for (let i = 0; i < look.length; i++) {
          const b = look[i];
          if (b.l <= p.entry && b.h >= p.entry) { fillIdx = i; break; }
        }
        let status = 'pending', closeTime = null, closePrice = null, closeReason = 'Chờ retest';
        let hitTp1 = false, hitTp2 = false, hitTp3 = false;
        const tp3 = isLong ? +(p.entry + p.slDist * 3.0).toFixed(dec) : +(p.entry - p.slDist * 3.0).toFixed(dec);
        const barTime = (look.length ? look[Math.max(0, fillIdx >= 0 ? fillIdx : look.length - 1)].t : Date.now());

        if (fillIdx >= 0) {
          status = 'open';
          closeReason = 'Đang mở';
          for (let j = fillIdx + 1; j < look.length; j++) {
            const b = look[j];
            const _slH = isLong ? (b.l <= p.sl) : (b.h >= p.sl);
            const _tp1H = isLong ? (b.h >= p.tp1) : (b.l <= p.tp1);
            const _tp2H = isLong ? (b.h >= p.tp2) : (b.l <= p.tp2);
            const _tp3H = isLong ? (b.h >= tp3) : (b.l <= tp3);
            if (!hitTp1 && _slH && _tp1H) { status = 'loss'; closePrice = p.sl; closeTime = b.t; closeReason = 'AMBIGUOUS_BAR (nến chạm cả SL & TP1)'; break; }
            if (!hitTp1 && _slH) { status = 'loss'; closePrice = p.sl; closeTime = b.t; closeReason = 'Chạm SL'; break; }
            if (!hitTp1 && _tp1H) { status = 'win'; hitTp1 = true; closePrice = p.tp1; closeTime = b.t; closeReason = 'Chạm TP1 (1.5R)'; }
            if (hitTp1 && !hitTp2 && _tp2H) hitTp2 = true;
            if (hitTp2 && !hitTp3 && _tp3H) { hitTp3 = true; break; }
            if (hitTp1 && _slH) break;
          }
        }
        const risk = Math.max(1e-6, Math.abs(p.entry - p.sl));
        out.push({
          id: `sug_${zoneKey}`,
          sym, tf: p.tf, setup: 'suggested_entry', atrTf: p.tf,
          side,
          entry: +p.entry.toFixed(dec),
          sl: +p.sl.toFixed(dec),
          tp1: +p.tp1.toFixed(dec),
          tp2: +p.tp2.toFixed(dec),
          tp3,
          hitTp1, hitTp2, hitTp3, beMoved: false,
          tpReachedPct: hitTp3 ? 100 : (hitTp2 ? 67 : (hitTp1 ? 33 : 0)),
          tpLabel: '1.5R / 2.2R / 3.0R',
          entryTrigger: `Entry ĐX (${p.src}) · Độc lập`,
          ictTag: 'Entry ĐX',
          srcSetupLbl: 'Entry ĐX',
          duplicateStatus: 'independent_setup',
          isSuggestion: true,
          countsInWr: true,
          rr: +(Math.abs(p.tp1 - p.entry) / risk).toFixed(2),
          rr1: +(Math.abs(p.tp1 - p.entry) / risk).toFixed(2),
          rr2: +(Math.abs(p.tp2 - p.entry) / risk).toFixed(2),
          rr3: +(Math.abs(tp3 - p.entry) / risk).toFixed(2),
          status,
          session: typeof getSessionNameUtc7 === 'function' ? getSessionNameUtc7(barTime) : '',
          grade: p.tf === '1h' ? 'A+' : 'A',
          time: barTime,
          closeTime,
          closePrice: closePrice != null ? +closePrice.toFixed(dec) : null,
          closeReason,
          priceDelta: closePrice != null ? +(isLong ? closePrice - p.entry : p.entry - closePrice).toFixed(dec) : null,
          source: isXau ? (state.candleSource[keyOf(sym, p.tf)] || state.xauActiveSource || 'Twelve Data XAU/USD') : 'Binance BTCUSDT',
          curPx
        });
      }
    }
    out.sort((a, b) => (b.time || 0) - (a.time || 0));
    return out.slice(0, limit);
  }

  function computeSuggestedEntryM15H1(sym = state.sym, side = 'long') {
    const isLong = side === 'long';
    const buildTfPlan = (tf) => {
      const raw = state.candles[keyOf(sym, tf)] || [];
      const arr = getClosedCandles(raw, tf);
      if (arr.length < 25) return null;
      const last = arr[arr.length - 1];
      const atr = (calcATR(arr, 14).slice(-1)[0]) || last.c * (tf === '1h' ? 0.005 : 0.0025);
      const obs = detectOBs(arr, 1.05, 5).filter(o => !o.mitigated && o.type === (isLong ? 'bull' : 'bear'));
      const fvgs = detectFVGs(arr).filter(f => !f.mitigated && f.type === (isLong ? 'bull' : 'bear'));
      const buf = atr * 0.25;

      let entry = null, zoneLow = null, zoneHigh = null, src = 'SWING_PULLBACK';
      if (obs.length) {
        const ob = obs[obs.length - 1];
        zoneLow = ob.bot; zoneHigh = ob.top;
        entry = (ob.bot + ob.top) / 2;
        src = `OB_${tf.toUpperCase()}`;
      } else if (fvgs.length) {
        const fg = fvgs[fvgs.length - 1];
        zoneLow = fg.origBot ?? fg.bot; zoneHigh = fg.origTop ?? fg.top;
        entry = (zoneLow + zoneHigh) / 2;
        src = `FVG_${tf.toUpperCase()}`;
      } else {
        const win = arr.slice(-16);
        const hi = Math.max(...win.map(c => c.h));
        const lo = Math.min(...win.map(c => c.l));
        const rng = Math.max(hi - lo, atr);
        entry = isLong ? (hi - rng * 0.618) : (lo + rng * 0.618);
        zoneLow = isLong ? lo : entry;
        zoneHigh = isLong ? entry : hi;
      }

      const sl = isLong ? (zoneLow - buf) : (zoneHigh + buf);
      const slDist = Math.abs(entry - sl);
      if (!Number.isFinite(slDist) || slDist <= 0.2) return null;
      const tp1 = isLong ? (entry + slDist * 1.5) : (entry - slDist * 1.5);
      const tp2 = isLong ? (entry + slDist * 2.2) : (entry - slDist * 2.2);
      return {
        tf, src, isSuggestion: true,
        entry: +entry.toFixed(2),
        sl: +sl.toFixed(2),
        tp1: +tp1.toFixed(2),
        tp2: +tp2.toFixed(2),
        slDist: +slDist.toFixed(2),
        rr1: 1.5, rr2: 2.2
      };
    };
    return { m15: buildTfPlan('15m'), h1: buildTfPlan('1h') };
  }

  // Chọn khung nhỏ (LTF) để kiểm tra phản ứng giá với OB trước khi vào lệnh
  function getLtfKey(tf) {
    if (tf === '15m' || tf === '30m' || tf === '45m') return '5m';
    if (tf === '1h' || tf === '2h') return '15m';
    if (tf === '4h' || tf === '6h' || tf === '8h' || tf === '12h') return '15m';
    if (tf === '1d' || tf === '3d' || tf === '1w') return '1h';
    return null;
  }

  // Kiểm tra phản ứng khung nhỏ (LTF) với vùng OB + chấm điểm OB Hold Score (0-100%)
  function checkLtfObReaction(sym, tf, obZone, isLong, atr) {
    const ltfKey = getLtfKey(tf);
    const ltfCandles = ltfKey ? (state.candles[keyOf(sym, ltfKey)] || []) : [];
    const curCandles = state.candles[keyOf(sym, tf)] || [];
    const usedTf = ltfCandles.length >= 20 ? ltfKey : tf;
    const arr = ltfCandles.length >= 20 ? ltfCandles : curCandles;

    if (!obZone || arr.length < 10) {
      return {
        ok: false, tapped: false, hasRejectCandle: false, hasLtfShift: false, obBroken: false,
        ltfKey: usedTf, sweepExtreme: null,
        holdScore: 0, holdLabel: 'Chưa có OB', holdTone: 'low', priorTouches: 0,
        breakdown: [],
        detail: !obZone ? 'Chưa có OB hợp lệ' : 'Chưa đủ nến LTF'
      };
    }

    const safeAtr = Math.max(1e-6, atr || arr[arr.length - 1].c * 0.004);
    const ltfAtrArr = calcATR(arr, 14);
    const ltfAtr = Math.max(1e-6, ltfAtrArr[ltfAtrArr.length - 1] || safeAtr);
    const obMid = obZone.mid ?? (obZone.top + obZone.bot) / 2;
    const tol = Math.min(safeAtr * 0.15, Math.max(1e-6, (obZone.top - obZone.bot) * 0.12));
    const lookback = Math.min(arr.length, usedTf === ltfKey ? 24 : 10);
    const recent = arr.slice(-lookback);
    const startAbsIdx = arr.length - lookback;

    // 1. Độ tươi của OB (Freshness - 20%): đếm số đợt chạm riêng biệt TRƯỚC cụm phản ứng hiện tại trên khung chính
    let priorTouches = 0;
    if (curCandles.length > 10 && Number.isFinite(obZone.idx)) {
      const scanStart = Math.max(0, obZone.idx + 2);
      const scanEnd = Math.max(scanStart, curCandles.length - 4);
      let inTouch = false;
      for (let i = scanStart; i < scanEnd; i++) {
        const b = curCandles[i];
        const hit = b.l <= obZone.top + tol && b.h >= obZone.bot - tol;
        if (hit && !inTouch) { priorTouches++; inTouch = true; }
        else if (!hit) { inTouch = false; }
      }
    }
    const freshScore = priorTouches === 0 ? 20 : (priorTouches === 1 ? 10 : 0);
    const freshTxt = priorTouches === 0 ? 'OB tươi (0 lần test)' : (priorTouches === 1 ? 'Đã test 1 lần' : `Đã test ${priorTouches} lần (mỏng)`);

    // Tìm lần chạm OB trong cửa sổ LTF hiện tại
    let tapped = false;
    let tapIdx = -1;
    let sweepExtreme = isLong ? obZone.bot : obZone.top;
    for (let i = 0; i < recent.length; i++) {
      const bar = recent[i];
      const touchesOb = bar.l <= obZone.top + tol && bar.h >= obZone.bot - tol;
      if (touchesOb) {
        if (!tapped) tapIdx = i;
        tapped = true;
        if (isLong) sweepExtreme = Math.min(sweepExtreme, bar.l);
        else sweepExtreme = Math.max(sweepExtreme, bar.h);
      }
    }

    const lastBar = recent[recent.length - 1];
    // Kiểm tra OB đã bị phá đóng nến hoàn toàn hay chưa
    const obBroken = tapped && (isLong ? lastBar.c < obZone.bot : lastBar.c > obZone.top);

    // 2. Giữ được 50% Mean Threshold của OB (20%)
    let mtScore = 0;
    let mtTxt = 'Chưa chạm OB';
    if (tapped) {
      let breachedCount = 0;
      for (let i = tapIdx; i < recent.length; i++) {
        const c = recent[i];
        if (isLong ? c.c < obMid : c.c > obMid) breachedCount++;
      }
      const lastHoldsMt = isLong ? lastBar.c >= obMid : lastBar.c <= obMid;
      if (obBroken) { mtScore = 0; mtTxt = 'Đóng nến thủng OB'; }
      else if (breachedCount === 0) { mtScore = 20; mtTxt = 'Giữ vững 50% OB'; }
      else if (lastHoldsMt) { mtScore = 10; mtTxt = 'Quét 50% rồi rút lại'; }
      else { mtScore = 0; mtTxt = 'Đóng nến qua 50% OB'; }
    }

    // 3. Cách tiếp cận yếu (5%) + Nến từ chối/đảo chiều (10%) = 15%
    let weakApproach = false;
    if (tapped && tapIdx >= 3) {
      const ap = recent.slice(tapIdx - 3, tapIdx);
      const avgBody = ap.reduce((s, x) => s + Math.abs(x.c - x.o), 0) / ap.length;
      weakApproach = avgBody <= ltfAtr * 1.1;
    }

    let hasRejectCandle = false;
    let rejectName = '';
    const checkStart = tapIdx >= 0 ? tapIdx : Math.max(0, recent.length - 3);
    for (let i = checkStart; i < recent.length; i++) {
      const c = recent[i];
      const p = i > 0 ? recent[i - 1] : c;
      const rng = Math.max(1e-6, c.h - c.l);
      const body = Math.abs(c.c - c.o);
      const lw = (Math.min(c.o, c.c) - c.l) / rng;
      const uw = (c.h - Math.max(c.o, c.c)) / rng;
      if (isLong) {
        if (lw >= 0.45 && c.c >= c.o && c.c > obZone.bot) {
          hasRejectCandle = true; rejectName = 'Pin Bar rút chân';
        } else if (c.c > c.o && p.c < p.o && c.c >= p.o && c.o <= p.c) {
          hasRejectCandle = true; rejectName = 'Bullish Engulfing';
        } else if (c.c > c.o && body / rng >= 0.58 && c.c > obMid) {
          hasRejectCandle = true; rejectName = 'Nến tăng thoát OB';
        }
      } else {
        if (uw >= 0.45 && c.c <= c.o && c.c < obZone.top) {
          hasRejectCandle = true; rejectName = 'Pin Bar rút râu';
        } else if (c.c < c.o && p.c > p.o && c.c <= p.o && c.o >= p.c) {
          hasRejectCandle = true; rejectName = 'Bearish Engulfing';
        } else if (c.c < c.o && body / rng >= 0.58 && c.c < obMid) {
          hasRejectCandle = true; rejectName = 'Nến giảm thoát OB';
        }
      }
    }
    const candleScore = (hasRejectCandle ? 10 : 0) + (weakApproach ? 5 : 0);

    // 4. Volume bật ra (10%) + FVG mới cùng hướng sau khi chạm OB (10%) = 20%
    let hasVolBounce = false;
    let hasNewFvg = false;
    if (tapped) {
      const volWin = arr.slice(Math.max(0, startAbsIdx + tapIdx - 20), startAbsIdx + tapIdx);
      const volMa20 = volWin.length ? volWin.reduce((s, x) => s + (x.v || 0), 0) / volWin.length : 0;
      for (let i = tapIdx; i < recent.length; i++) {
        const c = recent[i];
        const rightDir = isLong ? c.c > c.o : c.c < c.o;
        if (rightDir && volMa20 > 0 && (c.v || 0) >= volMa20 * 1.25) hasVolBounce = true;
        if (i >= Math.max(2, tapIdx + 1)) {
          const a = recent[i - 2];
          if (isLong ? c.l > a.h : c.h < a.l) hasNewFvg = true;
        }
      }
    }
    const momentumScore = (hasVolBounce ? 10 : 0) + (hasNewFvg ? 10 : 0);

    // 5. Xác nhận cấu trúc LTF CHoCH/MSS/BOS sau khi chạm OB (25%)
    const ltfStruct = detectStructure(arr, Math.min(4, state.cfg?.swingLen || 5));
    const minBreakIdx = startAbsIdx + Math.max(0, tapIdx);
    const hasLtfShift = tapped && !obBroken && ltfStruct.events.some(e =>
      e.breakIdx >= minBreakIdx &&
      e.dir === (isLong ? 'up' : 'dn') &&
      (e.type === 'choch' || e.isMss || e.tag === 'BOS')
    );
    const shiftScore = hasLtfShift ? 25 : 0;

    // Tổng hợp OB Hold Score (nếu chưa chạm chỉ hiển thị điểm tiềm năng từ độ tươi)
    const rawScore = tapped ? (freshScore + mtScore + candleScore + momentumScore + shiftScore) : freshScore;
    const holdScore = obBroken ? 0 : Math.min(100, Math.max(0, rawScore));
    const holdTone = holdScore >= 65 ? 'high' : (holdScore >= 40 ? 'mid' : 'low');
    const holdLabel = obBroken
      ? 'OB đã gãy'
      : (!tapped ? 'Chưa chạm' : (holdScore >= 65 ? 'Giữ giá tốt' : (holdScore >= 40 ? 'Trung bình' : 'Yếu / dễ gãy')));

    // Vào lệnh khi đã chạm, chưa gãy, có nến từ chối hoặc MSS và OB Hold Score >= 60%
    const ok = tapped && !obBroken && (hasRejectCandle || hasLtfShift) && holdScore >= 60;

    const breakdown = [
      { label: 'Độ tươi OB', score: freshScore, max: 20, txt: freshTxt },
      { label: 'Giữ 50% OB', score: mtScore, max: 20, txt: mtTxt },
      { label: 'Nến / Tiếp cận', score: candleScore, max: 15, txt: hasRejectCandle ? rejectName : (weakApproach ? 'Hồi nén yếu' : 'Chưa từ chối') },
      { label: 'Vol / FVG mới', score: momentumScore, max: 20, txt: `${hasVolBounce ? 'Vol+' : 'Vol–'} · ${hasNewFvg ? 'Có FVG mới' : 'Chưa FVG'}` },
      { label: 'Cấu trúc LTF', score: shiftScore, max: 25, txt: hasLtfShift ? 'Có CHoCH/MSS' : 'Chưa phá cấu trúc' }
    ];

    const parts = [];
    if (obBroken) parts.push(`OB đã bị đóng nến xuyên thủng (${TF_LBL[usedTf] || usedTf})`);
    else if (!tapped) parts.push(`${TF_LBL[usedTf] || usedTf} chưa chạm OB · ${freshTxt}`);
    else {
      parts.push(`OB ${holdScore}% (${holdLabel})`);
      if (hasRejectCandle) parts.push(rejectName);
      if (hasLtfShift) parts.push('CHoCH/MSS');
      if (hasVolBounce) parts.push('Vol+');
      if (hasNewFvg) parts.push('FVG mới');
    }

    return {
      ok, tapped, hasRejectCandle, hasLtfShift, obBroken,
      ltfKey: usedTf, sweepExtreme,
      holdScore, holdLabel, holdTone, priorTouches,
      breakdown, detail: parts.join(' · ')
    };
  }

  // Chuẩn SMC + Fibonacci Extension (V15.2 — theo audit SMC_Fibonacci_TP_SL_Standard_Audit):
  // - SL: đặt ngoài Protected Swing / OB / cực trị Sweep làm sai luận điểm + buffer thích ứng (live spread + ATR)
  // - TP1: FVG đối nghịch hoặc Internal Liquidity (BSL/SSL) gần nhất (fallback gắn nhãn rõ "RR fallback")
  // - TP2: External Liquidity (EQH/EQL, PDH/PDL, Structural Pivot) / HTF Swing; Fib 0.5 chỉ làm confluence phụ
  // - TP3: OB đối nghịch chưa mitigated hoặc Fibonacci Extension 1.272 / 1.618 / 2.0 từ sóng xác nhận
  function computeSmartSlTp(isLong, entry, atr, fvgZone, obZone, pools = [], tf = '1h', htfKey = '4h', htfHigh = null, htfLow = null, opts = {}) {
    const safeAtr = Math.max(1e-6, atr || entry * 0.004);
    const sideLiq = isLong ? 'BSL' : 'SSL';
    const _symForAtr = opts.sym || state.sym;
    const _atrTf = opts.atrTf || tf;
    const _atrInfo = getAtrForTf(_symForAtr, _atrTf, 14);
    const _effAtr = Math.max(safeAtr, _atrInfo.atr || 0);

    // Live spread từ Exness (nếu đang stream) để tính buffer thích ứng theo spread + ATR
    const _liveTick = (typeof exnessTicksBySym !== 'undefined' && exnessTicksBySym[_symForAtr]) ? exnessTicksBySym[_symForAtr] : null;
    const liveSpread = (_liveTick && Number.isFinite(_liveTick.ask) && Number.isFinite(_liveTick.bid) && _liveTick.ask > _liveTick.bid)
      ? (_liveTick.ask - _liveTick.bid)
      : 0;

    // 1. SL theo invalidation cấu trúc + buffer thích ứng (spread × 1.5, ATR × 0.25)
    let rawSl;
    let refType = 'atr_fallback';
    let refPrice = entry;
    let slReason = 'ATR fallback (thiếu swing/OB rõ)';
    let bufferUsed = Math.max(liveSpread * 1.5, safeAtr * 0.25);

    if (obZone && Number.isFinite(isLong ? obZone.bot : obZone.top)) {
      const obH = Math.max(0, (obZone.top || 0) - (obZone.bot || 0));
      bufferUsed = Math.max(liveSpread * 1.5, safeAtr * 0.25, obH * 0.20);
      let anchor = isLong ? obZone.bot : obZone.top;
      refType = 'ob_invalidation';
      refPrice = anchor;
      slReason = isLong ? 'Dưới đáy OB bảo vệ + buffer' : 'Trên đỉnh OB bảo vệ + buffer';
      if (Number.isFinite(opts.sweepExtreme)) {
        if (isLong && opts.sweepExtreme < anchor && (anchor - opts.sweepExtreme) <= safeAtr * 1.8) {
          anchor = opts.sweepExtreme;
          refType = 'sweep_extreme';
          refPrice = anchor;
          slReason = 'Dưới cực trị quét SSL + buffer';
        } else if (!isLong && opts.sweepExtreme > anchor && (opts.sweepExtreme - anchor) <= safeAtr * 1.8) {
          anchor = opts.sweepExtreme;
          refType = 'sweep_extreme';
          refPrice = anchor;
          slReason = 'Trên cực trị quét BSL + buffer';
        }
      }
      rawSl = isLong ? anchor - bufferUsed : anchor + bufferUsed;
    } else if (isLong ? Number.isFinite(opts.swingLow) && opts.swingLow < entry : Number.isFinite(opts.swingHigh) && opts.swingHigh > entry) {
      const anchor = isLong ? opts.swingLow : opts.swingHigh;
      bufferUsed = Math.max(liveSpread * 1.5, safeAtr * 0.25);
      refType = 'protected_swing';
      refPrice = anchor;
      slReason = isLong ? 'Dưới Protected Swing Low + buffer' : 'Trên Protected Swing High + buffer';
      rawSl = isLong ? anchor - bufferUsed : anchor + bufferUsed;
    } else if (fvgZone) {
      const fBot = fvgZone.origBot ?? fvgZone.bot ?? fvgZone.curBot;
      const fTop = fvgZone.origTop ?? fvgZone.top ?? fvgZone.curTop;
      bufferUsed = Math.max(liveSpread * 1.5, safeAtr * 0.30);
      const anchor = isLong ? fBot : fTop;
      refType = 'fvg_boundary';
      refPrice = anchor;
      slReason = isLong ? 'Dưới biên FVG bảo vệ + buffer' : 'Trên biên FVG bảo vệ + buffer';
      rawSl = isLong ? anchor - bufferUsed : anchor + bufferUsed;
    } else {
      rawSl = isLong ? entry - safeAtr * 2.2 : entry + safeAtr * 2.2;
      refType = 'atr_fallback';
      refPrice = rawSl;
      slReason = 'ATR fallback (không có OB/Swing bảo vệ)';
    }

    // Bộ lọc khoảng cách tối thiểu theo ATR / sàn khung (không kéo SL vào trong vùng cấu trúc)
    const _slMult = Number.isFinite(opts.slAtrMult) ? opts.slAtrMult : (opts.allowTightRange ? 1.15 : 1.4);
    const _baseFloor = _atrInfo.minSl || entry * (TF_MIN_SL_PCT[_atrTf] || 0.0025);
    const minDist = opts.allowTightRange
      ? Math.max(_effAtr * _slMult, _baseFloor * 0.65)
      : Math.max(_effAtr * _slMult, _baseFloor);
    const rawDist = isLong ? (entry - rawSl) : (rawSl - entry);
    const tightRange = rawDist > 0 && rawDist < minDist;
    const slDist = opts.allowTightRange
      ? Math.max(_effAtr * 0.9, rawDist > 0 ? Math.max(rawDist, minDist * 0.75) : minDist)
      : Math.max(minDist, rawDist > 0 ? rawDist : minDist);
    const sl = isLong ? entry - slDist : entry + slDist;

    const slMeta = {
      refType,
      refPrice,
      buffer: bufferUsed,
      liveSpread,
      reason: slReason,
      rDist: slDist,
      isProtectedSwing: refType !== 'atr_fallback',
    };

    // Helper: sắp xếp ứng viên FVG đối nghịch còn hiệu lực gần nhất phía có lợi
    const pickNearestFvg = (list, minGap, srcLbl) => {
      if (!Array.isArray(list) || !list.length) return null;
      const cands = [];
      for (const f of list) {
        if (f.mitigated === true) continue;
        const fBot = f.origBot ?? f.bot ?? f.curBot;
        const fTop = f.origTop ?? f.top ?? f.curTop;
        const fCe = f.ce ?? (fBot + fTop) / 2;
        const edge = isLong ? fBot : fTop;
        const target = isLong
          ? (edge >= entry + minGap ? edge : (fCe >= entry + minGap ? fCe : null))
          : (edge <= entry - minGap ? edge : (fCe <= entry - minGap ? fCe : null));
        if (target != null) cands.push({ price: target, srcLbl });
      }
      cands.sort((a, b) => isLong ? a.price - b.price : b.price - a.price);
      return cands[0] || null;
    };

    // Helper: sắp xếp OB đối nghịch CHƯA mitigate phía trên/dưới mức tham chiếu
    const pickNearestOb = (list, refP, minGap, srcLbl) => {
      if (!Array.isArray(list) || !list.length) return null;
      const cands = [];
      for (const o of list) {
        if (o.mitigated === true) continue;
        const wantType = isLong ? 'bear' : 'bull';
        if (o.type && o.type !== wantType) continue;
        const target = isLong
          ? (o.bot > refP + minGap ? o.bot : (o.mid > refP + minGap ? o.mid : null))
          : (o.top < refP - minGap ? o.top : (o.mid < refP - minGap ? o.mid : null));
        if (target != null) cands.push({ price: target, srcLbl });
      }
      cands.sort((a, b) => isLong ? a.price - b.price : b.price - a.price);
      return cands[0] || null;
    };

    // Tính trước Fibonacci Extension từ sóng xác nhận (cur TF ưu tiên, dự phòng HTF)
    const curFib05 = (Number.isFinite(opts.swingHigh) && Number.isFinite(opts.swingLow) && opts.swingHigh > opts.swingLow)
      ? (opts.swingHigh + opts.swingLow) / 2 : null;
    const htfFib05 = (Number.isFinite(htfHigh) && Number.isFinite(htfLow) && htfHigh > htfLow)
      ? (htfHigh + htfLow) / 2 : null;
    const legLo = (Number.isFinite(opts.swingLow) && Number.isFinite(opts.swingHigh) && opts.swingHigh > opts.swingLow)
      ? opts.swingLow : (Number.isFinite(htfLow) && Number.isFinite(htfHigh) && htfHigh > htfLow ? htfLow : null);
    const legHi = (Number.isFinite(opts.swingLow) && Number.isFinite(opts.swingHigh) && opts.swingHigh > opts.swingLow)
      ? opts.swingHigh : (Number.isFinite(htfLow) && Number.isFinite(htfHigh) && htfHigh > htfLow ? htfHigh : null);
    const legSrc = (Number.isFinite(opts.swingLow) && Number.isFinite(opts.swingHigh) && opts.swingHigh > opts.swingLow)
      ? (TF_LBL[tf] || tf) : (TF_LBL[htfKey] || htfKey);
    const fibExtLevels = [];
    if (legLo != null && legHi != null && legHi > legLo) {
      const span = legHi - legLo;
      for (const ratio of [1.272, 1.618, 2.0]) {
        const px = isLong ? legLo + span * ratio : legHi - span * ratio;
        if (isLong ? px > entry : px < entry) {
          fibExtLevels.push({ ratio, price: px, srcLbl: legSrc });
        }
      }
    }

    const sortedPools = (pools || [])
      .filter(p => isLong ? (p.dir === 'up' && p.price > entry) : (p.dir === 'dn' && p.price < entry))
      .sort((a, b) => isLong ? (a.price - b.price) : (b.price - a.price));

    // 2. TP1 (Chốt 1 phần): FVG đối nghịch hoặc Internal Liquidity (BSL/SSL) gần nhất
    const _minRr1 = Number.isFinite(opts.minRr1) ? opts.minRr1 : 1.0;
    const tp1MinGap = slDist * _minRr1;
    const fvgTp1 = pickNearestFvg(opts.allFvgs, tp1MinGap, TF_LBL[tf] || tf)
                || pickNearestFvg(opts.htfFvgs, tp1MinGap, TF_LBL[htfKey] || htfKey);
    const pool1 = sortedPools.find(p => Math.abs(p.price - entry) >= tp1MinGap) || null;
    let tp1, tp1Src, tp1Type;
    if (fvgTp1 && (!pool1 || (isLong ? fvgTp1.price <= pool1.price : fvgTp1.price >= pool1.price))) {
      tp1 = fvgTp1.price;
      tp1Type = 'fvg';
      tp1Src = `FVG đối nghịch (${fvgTp1.srcLbl})`;
    } else if (pool1) {
      tp1 = pool1.price;
      tp1Type = 'internal_liq';
      tp1Src = `${sideLiq} ${pool1.shortLbl || pool1.kind}`;
    } else {
      tp1 = isLong ? entry + slDist * 1.25 : entry - slDist * 1.25;
      tp1Type = 'rr_fallback';
      tp1Src = 'RR fallback';
    }

    // 3. TP2 (Mục tiêu chính): External Liquidity / HTF Swing / Fib Ext 1.272 (Fib 0.5 chỉ là confluence phụ!)
    const minStep = slDist * 0.75;
    const tp2Floor = isLong
      ? Math.max(tp1 + minStep, entry + slDist * 1.8)
      : Math.min(tp1 - minStep, entry - slDist * 1.8);
    const pool2 = sortedPools.find(p => isLong ? p.price >= tp2Floor : p.price <= tp2Floor) || null;
    const htfSwingTarget = isLong
      ? (Number.isFinite(htfHigh) && htfHigh >= tp2Floor ? htfHigh : null)
      : (Number.isFinite(htfLow) && htfLow <= tp2Floor ? htfLow : null);
    const fib1272 = fibExtLevels.find(f => f.ratio === 1.272 && (isLong ? f.price >= tp2Floor : f.price <= tp2Floor)) || null;
    let tp2, tp2Src, tp2Type;
    if (pool2) {
      tp2 = pool2.price;
      tp2Type = 'external_liq';
      const fib05Near = (htfFib05 != null && Math.abs(htfFib05 - tp2) <= slDist * 0.35) || (curFib05 != null && Math.abs(curFib05 - tp2) <= slDist * 0.35);
      tp2Src = `${sideLiq} ${pool2.shortLbl || pool2.kind}${fib05Near ? ' + Fib 0.5' : ''}`;
    } else if (htfSwingTarget != null) {
      tp2 = htfSwingTarget;
      tp2Type = 'htf_swing';
      tp2Src = `HTF Swing ${isLong ? 'High' : 'Low'} (${TF_LBL[htfKey] || htfKey})`;
    } else if (fib1272) {
      tp2 = fib1272.price;
      tp2Type = 'fib_ext';
      tp2Src = `Fib Ext 1.272 (${fib1272.srcLbl})`;
    } else {
      tp2 = tp2Floor;
      tp2Type = 'rr_fallback';
      tp2Src = 'RR fallback';
    }

    // 4. TP3 (Runner): OB đối nghịch chưa mitigated hoặc Fibonacci Extension 1.272 / 1.618 / 2.0
    const tp3Floor = isLong
      ? Math.max(tp2 + slDist * 0.85, entry + slDist * 2.8)
      : Math.min(tp2 - slDist * 0.85, entry - slDist * 2.8);
    const obTp3 = pickNearestOb(opts.allObs, tp2, slDist * 0.85, TF_LBL[tf] || tf)
               || pickNearestOb(opts.htfObs, tp2, slDist * 0.85, TF_LBL[htfKey] || htfKey);
    const fibTp3 = fibExtLevels.find(f => isLong ? f.price >= tp3Floor : f.price <= tp3Floor) || null;
    let tp3, tp3Src, tp3Type;
    if (obTp3 && (isLong ? obTp3.price >= tp3Floor : obTp3.price <= tp3Floor)) {
      tp3 = obTp3.price;
      tp3Type = 'opposing_ob';
      const fibNear = fibExtLevels.find(f => Math.abs(f.price - tp3) <= slDist * 0.4);
      tp3Src = `OB đối nghịch (${obTp3.srcLbl}${fibNear ? ` + Fib Ext ${fibNear.ratio}` : ''})`;
    } else if (fibTp3) {
      tp3 = fibTp3.price;
      tp3Type = 'fib_ext';
      tp3Src = `Fib Ext ${fibTp3.ratio} (${fibTp3.srcLbl})`;
    } else {
      tp3 = tp3Floor;
      tp3Type = 'rr_fallback';
      tp3Src = 'RR fallback';
    }

    const rr1 = Math.abs(tp1 - entry) / Math.max(1e-6, slDist);
    const rr2 = Math.abs(tp2 - entry) / Math.max(1e-6, slDist);
    const rr3 = Math.abs(tp3 - entry) / Math.max(1e-6, slDist);

    const tp1Label = `${tp1Src} (${rr1.toFixed(1)}R)`;
    const tp2Label = `${tp2Src} (${rr2.toFixed(1)}R)`;
    const tp3Label = `${tp3Src} (${rr3.toFixed(1)}R)`;

    return {
      sl, slDist, slMeta, slReason,
      tp1, tp2, tp3, rr1, rr2, rr3,
      tp1Label, tp2Label, tp3Label,
      tp1Type, tp2Type, tp3Type,
      tp1Src, tp2Src, tp3Src,
      fibExtLevels, sideLiq,
      fib05: htfFib05 ?? curFib05,
      tightRange,
    };
  }


  // V9.5: Ma trận quyết định đa khung H4 × H1 & Chấm điểm 2 tầng (Tầng A lọc cứng + Tầng B thang 100)
  function evaluateMtfBiasMatrixV95(sym, mtfObj = null) {
    const mtf = mtfObj || getMtfBias(sym);
    const h4 = mtf['4h'] || 'flat';
    const h1 = mtf['1h'] || 'flat';
    const lbl = (b) => b === 'up' ? 'Tăng ↑' : (b === 'dn' ? 'Giảm ↓' : 'Sideway →');
    let action = 'no_trade', aligned = false, title = 'CHỜ / NO TRADE', note = '';
    if (h4 === 'up' && h1 === 'up') {
      action = 'buy_ok'; aligned = true; title = 'ĐỒNG THUẬN TĂNG';
      note = 'Ưu tiên tìm BUY tại POI; chờ trigger M15/H1 đóng nến xác nhận.';
    } else if (h4 === 'dn' && h1 === 'dn') {
      action = 'sell_ok'; aligned = true; title = 'ĐỒNG THUẬN GIẢM';
      note = 'Ưu tiên tìm SELL tại POI; chờ trigger M15/H1 đóng nến xác nhận.';
    } else if (h4 === 'up' && h1 === 'dn') {
      action = 'wait_pullback'; aligned = false; title = 'H1 ĐANG HỒI GIẢM';
      note = 'H4 Tăng nhưng H1 Giảm: chờ hồi kết thúc, tránh BUY đuổi.';
    } else if (h4 === 'dn' && h1 === 'up') {
      action = 'wait_pullback'; aligned = false; title = 'H1 ĐANG HỒI TĂNG';
      note = 'H4 Giảm nhưng H1 Tăng: tránh SELL sớm, theo dõi vùng cung/OB H4.';
    } else {
      action = 'no_trade'; aligned = false; title = 'H4 SIDEWAY / KHÔNG RÕ';
      note = 'Giảm tần suất, chờ cấu trúc rõ hơn hoặc NO TRADE.';
    }
    return { h4, h1, h4Lbl: lbl(h4), h1Lbl: lbl(h1), action, aligned, title, note };
  }

  function evaluateTwoTierScoreV95(sig, matrix) {
    const isLong = sig.side === 'long';
    const checks = Array.isArray(sig.checks) ? sig.checks : [];
    const h4Match = isLong ? matrix.h4 === 'up' : matrix.h4 === 'dn';
    const h1Match = isLong ? matrix.h1 === 'up' : matrix.h1 === 'dn';
    const obBroken = Boolean(sig.ltfObRx && sig.ltfObRx.obBroken);
    const zoneOk = Boolean(checks[2]?.ok);
    const structOk = Boolean(checks[1]?.ok);
    const liqOk = Boolean(checks[3]?.ok);
    const confirmOk = Boolean(checks[5]?.ok);
    const rrOk = (Number(sig.rr1) >= 1.5) || (Number(sig.rr2) >= 1.5);
    const tfAllowed = isSignalTfAllowed(sig.tf || state.tf);

    // Tầng A: Điều kiện lọc cứng (Hard Filters) — bỏ khoá cứng RSI > 68 / < 32
    const tierA = [
      { label: 'Khung vào lệnh ≥ M15', ok: tfAllowed, detail: TF_LBL[sig.tf || state.tf] || sig.tf },
      { label: 'Ma trận H4 × H1', ok: matrix.aligned && ((isLong && matrix.action === 'buy_ok') || (!isLong && matrix.action === 'sell_ok')), detail: `H4 ${matrix.h4Lbl} · H1 ${matrix.h1Lbl}` },
      { label: 'POI / OB / FVG còn hiệu lực', ok: zoneOk && !obBroken, detail: obBroken ? 'OB đã gãy (close xuyên)' : (zoneOk ? 'Còn hiệu lực' : 'Chưa vào vùng POI') },
      { label: 'Cấu trúc đóng nến (BOS/CHoCH/MSS)', ok: structOk && !sig.oppositeChoch, detail: sig.oppositeChoch ? 'Ngược CHoCH gần nhất' : (structOk ? 'Đã xác nhận đóng nến' : 'Chưa có trigger đóng nến') },
      { label: 'RR ≥ 1:1.5', ok: rrOk, detail: `TP1 ${Number(sig.rr1 || 0).toFixed(2)}R · TP2 ${Number(sig.rr2 || 0).toFixed(2)}R` },
    ];
    const failedA = tierA.filter(x => !x.ok);
    const tierAPass = failedA.length === 0;

    // Tầng B: Điểm chất lượng thang 100 (+ điều chỉnh mềm RSI, không khoá cứng)
    const hrUtc7 = new Date(Date.now() + 7 * 3600 * 1000).getUTCHours();
    const inLondonOrNy = (hrUtc7 >= 14 && hrUtc7 <= 23) || (hrUtc7 >= 0 && hrUtc7 <= 2);
    const rsiVal = Number(sig.rsi);
    const rsiExt = Number.isFinite(rsiVal) && (isLong ? rsiVal > 68 : rsiVal < 32);
    const rsiSoftDelta = !Number.isFinite(rsiVal) ? 0 : (rsiExt ? -5 : (rsiVal >= 34 && rsiVal <= 66 ? 3 : 0));

    const ptsH4 = h4Match ? 20 : (matrix.h4 === 'flat' ? 5 : 0);
    const ptsH1 = h1Match ? 20 : (matrix.h1 === 'flat' ? 8 : 0);
    const ptsPoi = (zoneOk && !obBroken) ? 15 : 0;
    const ptsLiq = liqOk ? 15 : 0;
    const ptsTrigger = (structOk && confirmOk) ? 15 : (structOk || confirmOk ? 8 : 0);
    const ptsDisp = confirmOk ? 10 : (sig.grade === 'A+' ? 8 : 4);
    const ptsSess = inLondonOrNy ? 5 : 2;
    const rawTotal = ptsH4 + ptsH1 + ptsPoi + ptsLiq + ptsTrigger + ptsDisp + ptsSess + rsiSoftDelta;
    const score100 = Math.max(0, Math.min(100, rawTotal));

    let tierGrade = 'NO TRADE', tierTone = 'low', verdict = 'CHỜ';
    if (tierAPass && score100 >= 85) { tierGrade = 'A'; tierTone = 'high'; verdict = 'ĐỦ ĐIỀU KIỆN'; }
    else if (tierAPass && score100 >= 75) { tierGrade = 'B'; tierTone = 'mid'; verdict = 'ĐỦ ĐIỀU KIỆN (B)'; }
    else if (!tierAPass) { tierGrade = 'NO TRADE'; tierTone = 'low'; verdict = 'CHỜ / NO TRADE'; }
    else { tierGrade = '<75'; tierTone = 'low'; verdict = 'CHỜ (<75đ)'; }

    return {
      tierA, failedA, tierAPass, score100, tierGrade, tierTone, verdict,
      rsiSoftDelta, rsiExt,
      breakdown: [
        { k: 'H4 Bias', v: ptsH4, m: 20 },
        { k: 'H1 Struct', v: ptsH1, m: 20 },
        { k: 'POI', v: ptsPoi, m: 15 },
        { k: 'Sweep/TK', v: ptsLiq, m: 15 },
        { k: 'Trigger', v: ptsTrigger, m: 15 },
        { k: 'Disp', v: ptsDisp, m: 10 },
        { k: 'Phiên', v: ptsSess, m: 5 },
      ]
    };
  }

  function renderNoTradeReasonPanelV95(sig) {
    const body = $('#noTradePanelBody');
    const badge = $('#ntBadge');
    if (!body || !badge) return;
    if (!sig) {
      badge.className = 'acc-pill mid';
      badge.textContent = 'Đang tải…';
      body.innerHTML = `<div style="font-size:10.5px;color:var(--text-3)">Chưa đủ dữ liệu nến để đánh giá.</div>`;
      return;
    }
    const matrix = sig.biasMatrixV95 || evaluateMtfBiasMatrixV95(sig.sym);
    const t2 = sig.twoTierV95 || evaluateTwoTierScoreV95(sig, matrix);
    badge.className = `acc-pill ${t2.tierTone}`;
    badge.textContent = `${t2.verdict} · ${t2.score100}/100 (${t2.tierGrade})`;

    const matColor = matrix.aligned ? 'var(--up)' : (matrix.action === 'no_trade' ? 'var(--down)' : 'var(--gold)');
    const reasonsTxt = t2.failedA.length
      ? `Chưa đạt: <b>${t2.failedA.map(x => x.label).join(' · ')}</b>`
      : (t2.score100 < 75 ? `Đủ lọc cứng nhưng điểm Tầng B (${t2.score100}) &lt; 75 — chờ thêm xác nhận.` : 'Đủ điều kiện Tầng A &amp; Tầng B.');

    body.innerHTML = `
      <div style="padding:6px 8px;border-radius:6px;background:var(--bg-2);border:1px solid ${matColor};margin-bottom:6px;font-size:10.5px;line-height:1.4">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:2px">
          <b>Ma trận H4×H1: ${matrix.title}</b>
          <span style="font-size:9.5px;color:var(--text-2)">H4 <b>${matrix.h4Lbl}</b> · H1 <b>${matrix.h1Lbl}</b></span>
        </div>
        <div style="color:var(--text-2);font-size:10px">${matrix.note}</div>
      </div>
      <div style="font-size:10px;margin-bottom:4px;font-weight:700;color:var(--text-2)">Tầng A — Lọc cứng (bỏ khoá cứng RSI):</div>
      <div style="display:flex;flex-direction:column;gap:3px;margin-bottom:6px">
        ${t2.tierA.map(c => `<div style="display:flex;justify-content:space-between;align-items:center;font-size:10px;padding:3px 6px;border-radius:4px;background:var(--bg-2)">
          <span>${c.ok ? '<b class="up">✓</b>' : '<b class="down">✕</b>'} ${c.label}</span>
          <span style="color:${c.ok ? 'var(--up-t)' : 'var(--down-t)'};font-weight:600;font-size:9.5px">${c.detail}</span>
        </div>`).join('')}
      </div>
      <div style="font-size:9.8px;color:var(--text-2);margin-bottom:5px;padding:4px 6px;border-radius:4px;background:var(--bg-2);border-left:2px solid ${t2.tierAPass && t2.score100 >= 75 ? 'var(--up)' : 'var(--gold)'}">${reasonsTxt}</div>
      <div style="font-size:10px;margin-bottom:3px;font-weight:700;color:var(--text-2)">Tầng B — Điểm chất lượng (${t2.score100}/100 · RSI mềm ${t2.rsiSoftDelta >= 0 ? '+' : ''}${t2.rsiSoftDelta}đ):</div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:3px;font-size:9.2px;color:var(--text-3)">
        ${t2.breakdown.map(b => `<div style="padding:2px 4px;border-radius:4px;background:var(--bg-2);text-align:center">${b.k}: <b style="color:var(--text)">${b.v}/${b.m}</b></div>`).join('')}
      </div>
    `;
  }

  function evaluateSignal(sym, tf) {
    // V10.4 P0: Chỉ xác nhận bằng nến ĐÃ ĐÓNG qua getClosedCandlesStrict()
    const _rawArr = state.candles[keyOf(sym, tf)] || [];
    const _ccRes = getClosedCandlesStrict(_rawArr, tf);
    const arr = _ccRes.candles;
    if (_ccRes.status !== 'OK' || arr.length < 40) return null;
    const last = arr[arr.length - 1];
    const prev = arr[arr.length - 2] || last;
    const ema20 = calcEMA(arr, 20);
    const ema50 = calcEMA(arr, 50);
    const rsiArr = calcRSI(arr, 14);
    const atrArr = calcATR(arr, 14);
    const fvgs = detectFVGs(arr);
    const obs = detectOBs(arr);
    const liq = detectLiquidity(arr);

    const e20 = ema20[ema20.length - 1] || last.c;
    const e50 = ema50[ema50.length - 1] || last.c;
    const rsi = rsiArr[rsiArr.length - 1] || 50;
    const atr = atrArr[atrArr.length - 1] || (last.c * 0.005);

    const mtf = {
      '15m': getBias(state.candles[keyOf(sym, '15m')]),
      '1h':  getBias(state.candles[keyOf(sym, '1h')]),
      '4h':  getBias(state.candles[keyOf(sym, '4h')]),
      '1d':  getBias(state.candles[keyOf(sym, '1d')])
    };
    const upCnt = Object.values(mtf).filter(x => x === 'up').length;
    const dnCnt = Object.values(mtf).filter(x => x === 'dn').length;
    const mtfSummary = upCnt >= 3 ? 'Đồng thuận Tăng' : dnCnt >= 3 ? 'Đồng thuận Giảm' : 'Phân hoá';

    const recentSlice = arr.slice(-24, -1);
    const swHigh = Math.max(...recentSlice.map(c => c.h));
    const swLow = Math.min(...recentSlice.map(c => c.l));
    const range = Math.max(swHigh - swLow, atr);
    const oteBuyHi = swHigh - range * 0.618;
    const oteBuyLo = swHigh - range * 0.786;
    const oteSellLo = swLow + range * 0.618;
    const oteSellHi = swLow + range * 0.786;

    const structInfo = detectStructure(arr, state.cfg?.swingLen || 5);
    const sweepInfo = detectLiquiditySweeps(arr, liq, 35);
    const prevSlice = arr.slice(-42, -10);
    const prevH = Math.max(...prevSlice.map(c => c.h));
    const prevL = Math.min(...prevSlice.map(c => c.l));
    const recentMax = Math.max(...arr.slice(-10).map(c => c.h));
    const recentMin = Math.min(...arr.slice(-10).map(c => c.l));
    // V10.4 P0: BOS chỉ xác nhận khi CLOSE vượt swing (không gộp wick sweep thành BOS)
    const bosBull = Boolean((structInfo.lastEvent && structInfo.lastEvent.dir === 'up') || last.c > prevH);
    const bosBear = Boolean((structInfo.lastEvent && structInfo.lastEvent.dir === 'dn') || last.c < prevL);

    const sweepLow = Boolean(sweepInfo.recentSsl) || arr.slice(-6).some(c => c.l < (liq.pdl || swLow) && c.c > (liq.pdl || swLow));
    const sweepHigh = Boolean(sweepInfo.recentBsl) || arr.slice(-6).some(c => c.h > (liq.pdh || swHigh) && c.c < (liq.pdh || swHigh));

    const barRange = Math.max(1e-6, last.h - last.l);
    const lowerWick = (Math.min(last.o, last.c) - last.l) / barRange;
    const upperWick = (last.h - Math.max(last.o, last.c)) / barRange;
    const bullConfirm = (lowerWick >= 0.42 && last.c >= last.o) || (last.c > prev.h && last.c > last.o && prev.c < prev.o);
    const bearConfirm = (upperWick >= 0.42 && last.c <= last.o) || (last.c < prev.l && last.c < last.o && prev.c > prev.o);

    const lastEv = structInfo.lastEvent;
    const isFreshChochBull = Boolean(lastEv && (lastEv.type === 'choch' || lastEv.isMss) && lastEv.dir === 'up');
    const isFreshChochBear = Boolean(lastEv && (lastEv.type === 'choch' || lastEv.isMss) && lastEv.dir === 'dn');

    // Trọng số SMC: CHoCH/MSS đảo chiều ưu tiên cao (+3), BOS (+1), MTF 4H (+2), 1H/1D (+1), EMA50 (+1), Sweep (+1)
    const bullBias = (mtf['4h'] === 'up' ? 2 : 0) + (mtf['1h'] === 'up' ? 1 : 0) + (mtf['1d'] === 'up' ? 1 : 0) + (last.c >= e50 ? 1 : 0) + (isFreshChochBull ? 3 : (bosBull ? 1 : 0)) + (sweepLow ? 1 : 0);
    const bearBias = (mtf['4h'] === 'dn' ? 2 : 0) + (mtf['1h'] === 'dn' ? 1 : 0) + (mtf['1d'] === 'dn' ? 1 : 0) + (last.c <= e50 ? 1 : 0) + (isFreshChochBear ? 3 : (bosBear ? 1 : 0)) + (sweepHigh ? 1 : 0);

    // Nguyên tắc SMC:
    // - Nếu MTF đồng thuận rõ (≥3 khung): theo MTF
    // - Nếu MTF đang PHÂN HOÁ: ưu tiên theo cấu trúc đảo chiều CHoCH/MSS gần nhất của khung hiện tại (tránh CHoCH Giảm mà lại gợi ý LONG!)
    const swInfo = detectSidewayTargetDir(arr, arr.length - 1);
    const side = (isFreshChochBear && !isFreshChochBull) ? 'short'
               : ((isFreshChochBull && !isFreshChochBear) ? 'long'
               : (dnCnt >= 3 ? 'short'
               : (upCnt >= 3 ? 'long'
               : (swInfo.isSideway && swInfo.dir !== 'flat' ? (swInfo.dir === 'up' ? 'long' : 'short')
               : (bullBias > bearBias ? 'long' : 'short')))));
    const isLong = side === 'long';
    const oppositeChoch = (isLong && isFreshChochBear) || (!isLong && isFreshChochBull);

    const matchFvg = fvgs.slice().reverse().find(f => (isLong ? f.type === 'bull' : f.type === 'bear') && (isLong ? f.ce <= last.c + atr * 0.4 : f.ce >= last.c - atr * 0.4) && Math.abs(last.c - f.ce) <= atr * 2.8);
    // Tìm OB cùng hướng gần giá nhất (ưu tiên OB nằm sát bên dưới cho BUY / bên trên cho SELL)
    const matchOb = obs.slice().reverse().find(o => (isLong ? o.type === 'bull' : o.type === 'bear') && Math.abs(last.c - o.mid) <= atr * 3.5);
    // Kiểm tra khung nhỏ (LTF) phản ứng với vùng OB
    const ltfObRx = checkLtfObReaction(sym, tf, matchOb, isLong, atr);
    const inOte = isLong ? (last.c <= oteBuyHi * 1.003 && last.c >= oteBuyLo * 0.997) : (last.c >= oteSellLo * 0.997 && last.c <= oteSellHi * 1.003);
    const zoneRef = matchOb  ? { name: ltfObRx.ok ? `OB + Phản ứng ${TF_LBL[ltfObRx.ltfKey] || ltfObRx.ltfKey}` : 'Order Block', entry: matchOb.mid, slEdge: isLong ? matchOb.bot : matchOb.top }
                  : matchFvg ? { name: `FVG ${matchFvg.rem}%`, entry: matchFvg.ce, slEdge: isLong ? matchFvg.bot : matchFvg.top }
                  : null;

    const htfOk = isLong ? (mtf['4h'] === 'up' || (mtf['1d'] === 'up' && mtf['1h'] === 'up')) : (mtf['4h'] === 'dn' || (mtf['1d'] === 'dn' && mtf['1h'] === 'dn'));
    const structOk = isLong ? bosBull : bosBear;
    const zoneOk = Boolean(zoneRef) || inOte;
    const liqOk = isLong ? (sweepLow || liq.below.some(x => (last.c - x.price) <= atr * 1.6)) : (sweepHigh || liq.above.some(x => (x.price - last.c) <= atr * 1.6));
    const rsiExt = isLong ? (rsi > 68) : (rsi < 32);
    const rsiSoftDelta = rsiExt ? -5 : (rsi >= 34 && rsi <= 66 ? 3 : 0);
    const momOk = isLong ? (rsi >= 45 && rsi <= 72) : (rsi <= 55 && rsi >= 28); // V10.4 P1: Động lượng RSI thực tế
    // Xác nhận nến: ưu tiên phản ứng khung nhỏ với OB nếu có OB
    const confirmOk = matchOb ? ltfObRx.ok : (isLong ? bullConfirm : bearConfirm);

    const entryType = (matchOb && ltfObRx.ok) ? `MARKET (Phản ứng ${TF_LBL[ltfObRx.ltfKey] || ltfObRx.ltfKey} tại OB)`
                    : zoneRef && !confirmOk ? `LIMIT (${zoneRef.name})`
                    : (confirmOk ? 'MARKET (Xác nhận nến)' : 'CHỜ HỒI VÙNG');
    const entry = (matchOb && ltfObRx.ok) ? last.c
                : zoneRef ? zoneRef.entry
                : (inOte ? last.c : (isLong ? Math.min(last.c, (oteBuyHi + oteBuyLo) / 2) : Math.max(last.c, (oteSellHi + oteSellLo) / 2)));

    const htfKey = (tf === '5m' || tf === '15m' || tf === '30m') ? '1h' : ((tf === '45m' || tf === '1h' || tf === '2h') ? '4h' : (tf === '1w' ? '1M' : '1d'));
    const htfArr = state.candles[keyOf(sym, htfKey)] || arr;
    const htfWin = htfArr.slice(-40);
    const htfHigh = Math.max(...htfWin.map(c => c.h));
    const htfLow = Math.min(...htfWin.map(c => c.l));
    const htfFvgs = htfArr.length >= 20 ? detectFVGs(htfArr) : [];
    const htfObs = htfArr.length >= 20 ? detectOBs(htfArr, 1.15, 6) : [];
    const allCurObs = detectOBs(arr, 1.05, 8);

    // SL đặt dưới OB (+ buffer ngoài râu quét LTF); TP1 = FVG gần nhất, TP2 = Fib 0.5, TP3 = OB phía trên/dưới
    const { sl, slDist, tp1, tp2, tp3, rr1, rr2, rr3, tp1Label, tp2Label, tp3Label, sideLiq, fib05 } = computeSmartSlTp(
      isLong, entry, atr, matchFvg, matchOb, liq.allPools || [], tf, htfKey, htfHigh, htfLow,
      {
        sym,
        allFvgs: fvgs,
        allObs: allCurObs,
        htfFvgs,
        htfObs,
        swingHigh: swHigh,
        swingLow: swLow,
        sweepExtreme: ltfObRx.sweepExtreme
      }
    );

    const rrOk7 = (rr1 >= 1.0 && rr2 >= 1.5) || (htfOk && rr1 >= 0.85);
    const checks = [
      { label: '1. Thuận xu hướng MTF (4H/D)', ok: htfOk, detail: `4H ${mtf['4h'].toUpperCase()} · 1H ${mtf['1h'].toUpperCase()}` },
      { label: '2. Cấu trúc BOS / CHoCH / MSS', ok: structOk, detail: structInfo.lastEvent ? `${structInfo.lastEvent.tag} ${structInfo.lastEvent.dir === 'up' ? 'Tăng ↑' : 'Giảm ↓'}` : (isLong ? (bosBull ? 'BOS Tăng' : 'Chưa phá đỉnh') : (bosBear ? 'BOS Giảm' : 'Chưa phá đáy')) },
      { label: '3. Vùng OB / FVG / OTE', ok: zoneOk, detail: zoneRef ? zoneRef.name : (inOte ? 'Đang trong OTE' : 'Giá chưa hồi vùng') },
      { label: '4. Thanh khoản (Sweep / EQH-L)', ok: liqOk, detail: (isLong ? sweepLow : sweepHigh) ? 'Đã quét SL' : (liqOk ? 'Sát vùng TK' : 'Chưa quét') },
      { label: '5. Động lượng RSI14 (mềm)', ok: SIGNAL_FILTER_CONFIG_V144.rsiMode === 'soft_only' ? true : momOk, detail: rsiExt ? `RSI ${rsi.toFixed(1)} (${rsiSoftDelta}đ mềm · không khóa)` : `RSI ${rsi.toFixed(1)} (+${rsiSoftDelta}đ mềm)` },
      { label: '6. Khung nhỏ phản ứng OB / Xác nhận', ok: confirmOk, detail: matchOb ? ltfObRx.detail : (confirmOk ? 'Có nến xác nhận đóng cửa' : 'Chưa có nến xác nhận') },
      { label: '7. Risk/Reward (TP2 ≥ 1.5R / TP3 ≥ 2R)', ok: rrOk7, detail: `TP1 ${rr1.toFixed(1)}R · TP2 ${rr2.toFixed(1)}R · TP3 ${rr3.toFixed(1)}R` }
    ];
    const score = checks.filter(c => c.ok).length;

    // V10.4 P0: Kiểm tra hướng hình học SL/TP bắt buộc
    const validGeom = isLong
      ? (Number.isFinite(sl) && Number.isFinite(entry) && Number.isFinite(tp1) && sl < entry && entry < tp1)
      : (Number.isFinite(sl) && Number.isFinite(entry) && Number.isFinite(tp1) && tp1 < entry && entry < sl);
    const _dataGateEval = checkV10DataGate(sym, [tf]);
    let status = 'skip', statusLbl = 'BỎ QUA';
    let reason = '';
    if (!_dataGateEval.ok) {
      status = 'skip'; statusLbl = 'DỮ LIỆU LỖI/CŨ';
      reason = `V10.4 Data Gate chặn tín hiệu: ${_dataGateEval.status} (${_dataGateEval.reason}).`;
    } else if (!validGeom) {
      status = 'skip'; statusLbl = 'SAI HƯỚNG SL/TP';
      reason = `Hình học SL/TP không hợp lệ cho ${isLong ? 'BUY (cần SL < Entry < TP)' : 'SELL (cần TP < Entry < SL)'}.`;
    } else if (!isSignalTfAllowed(tf)) {
      status = 'skip'; statusLbl = 'KHUNG ĐỊNH HƯỚNG';
      reason = `Khung ${TF_LBL[tf] || tf} chỉ dùng định hướng/đối chiếu. Khung vào lệnh trực tiếp: ${SIGNAL_TF_POLICY.label}.`;
    } else if (oppositeChoch) {
      status = 'wait'; statusLbl = 'CHỜ (NGƯỢC CHoCH)';
      reason = `Cảnh báo SMC: Khung ${TF_LBL[tf] || tf} vừa có ${lastEv.tag} ${lastEv.dir === 'up' ? 'Tăng ↑' : 'Giảm ↓'} ngược hướng ${isLong ? 'MUA (Long)' : 'BÁN (Short)'}. Không vào lệnh ngược cấu trúc — chờ xác nhận đồng pha.`;
    } else if (!htfOk) {
      status = 'skip'; statusLbl = 'BỎ QUA';
      reason = `Khung lớn (4H/D) chưa đồng thuận hướng ${isLong ? 'Tăng' : 'Giảm'} — đứng ngoài tránh nhiễu.`;
    } else if (matchOb && ltfObRx.obBroken) {
      status = 'skip'; statusLbl = 'OB GÃY';
      reason = `OB ${isLong ? 'Bullish' : 'Bearish'} (${fmtP(matchOb.bot, sym)}–${fmtP(matchOb.top, sym)}) đã bị đóng nến xuyên thủng ở khung ${TF_LBL[ltfObRx.ltfKey] || ltfObRx.ltfKey}. Không vào lệnh, chờ cấu trúc mới.`;
    } else if (matchOb && !ltfObRx.ok && score >= 4) {
      status = 'wait'; statusLbl = 'CHỜ LTF OB';
      reason = `OB ${isLong ? 'Bullish' : 'Bearish'} (${fmtP(matchOb.bot, sym)}–${fmtP(matchOb.top, sym)}) · Hold Score ${ltfObRx.holdScore}% (${ltfObRx.holdLabel}). Chờ đạt ≥ 60% kèm rút chân/CHoCH rồi mới vào.`;
    } else if (score >= 5 && htfOk) {
      status = 'valid'; statusLbl = 'HỢP LỆ';
      reason = `Đạt xác nhận SMC (${score}/7): ${entryType} tại ${fmtP(entry, sym)} · SL ${matchOb ? (isLong ? 'dưới OB' : 'trên OB') : 'theo vùng'} (${fmtP(sl, sym)}) · TP1 ${tp1Label}, TP2 ${tp2Label}, TP3 ${tp3Label}.`;
    } else if (score >= 3) {
      status = 'wait'; statusLbl = 'CHỜ XÁC NHẬN';
      reason = !zoneOk
        ? `Giá chưa về vùng đẹp — chờ hồi về ${fmtP(entry, sym)} (OB/FVG/OTE) rồi mới xét lệnh.`
        : `Cần đạt tối thiểu 5/7 tiêu chí (hiện ${score}/7). Theo dõi phản ứng LTF tại ${fmtP(entry, sym)}.`;
    } else {
      reason = `Chưa đủ hội tụ SMC (${score}/7) — tiếp tục quan sát.`;
    }

    const sigGrade = (score >= 6 && htfOk && confirmOk && !oppositeChoch && rr2 >= 2.5) ? 'A+'
                   : ((score >= 5 && htfOk && !oppositeChoch) ? 'A'
                   : ((score >= 4 && !oppositeChoch) ? 'B' : 'C'));
    const biasMatrixV95 = evaluateMtfBiasMatrixV95(sym, mtf);
    const twoTierV95 = evaluateTwoTierScoreV95({ sym, tf, side: isLong ? 'long' : 'short', checks, ltfObRx, oppositeChoch, rr1, rr2, rsi, grade: sigGrade }, biasMatrixV95);
    // V10.4 P0: Tier A là cổng chặn cứng — fail Tier A thì không được trả status = 'valid'
    if (status === 'valid' && twoTierV95 && twoTierV95.tierAPass === false) {
      status = 'wait';
      statusLbl = 'CHỜ (TIER A)';
      reason = `Chưa qua cổng cứng Tier A (${twoTierV95.tierAFails ? twoTierV95.tierAFails.join(', ') : 'Thiếu điều kiện bắt buộc'}) — giữ trạng thái CHỜ.`;
    }
    return {
      sym, tf, htfKey, side, status, statusLbl, grade: sigGrade, score, totalChecks: 7, checks, reason, entryType, biasMatrixV95, twoTierV95, rsiSoftDelta,
      entry, sl, tp1, tp2, tp3, tp1Label, tp2Label, tp3Label, sideLiq, htfLow, htfHigh, fib05, rr1, rr2, rr3, atr, rsi, e20, e50,
      mtf, mtfSummary, liq, structInfo, sweepInfo, ltfObRx, matchOb,
      accuracyPct: Math.min(96, Math.max(12, Math.round((score / 7) * 72 + (htfOk ? 10 : 0) + (zoneOk ? 8 : 0) + (ltfObRx.ok ? 6 : 0)))),
      fvgLabel: zoneRef ? zoneRef.name : (inOte ? 'Vùng OTE' : '—'),
      liqLabel: (isLong ? sweepInfo.recentSsl : sweepInfo.recentBsl) ? (isLong ? sweepInfo.recentSsl.label : sweepInfo.recentBsl.label) : ((isLong ? sweepLow : sweepHigh) ? 'Đã Sweep' : (liqOk ? 'Gần TK' : '—')),
      idxStart: Math.max(0, arr.length - 12),
      idxEnd: arr.length - 1
    };
  }

  // ==================== CHART RENDERING ====================
  const canvas = $('#chartCanvas');
  const ctx = canvas.getContext('2d');
  const PAD = { top: 52, right: 76, bottom: 54, left: 6 };

  function getLayout() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, rect.width);
    const h = Math.max(200, rect.height);
    const hasRsi = Boolean(state.indicators.rsi);
    const rsiH = hasRsi ? Math.min(115, Math.max(76, h * 0.19)) : 0;
    const plotW = w - PAD.left - PAD.right;
    const plotH = h - PAD.top - PAD.bottom - rsiH;
    const rsiTop = PAD.top + plotH + 8;
    return { w, h, plotW, plotH, hasRsi, rsiH, rsiTop };
  }

  function getVisibleBounds(arr) {
    const n = arr.length;
    const count = Math.max(15, Math.min(n, state.viewCount));
    const minFutureOff = -Math.round(count * 0.65);
    const clampedOff = Math.max(minFutureOff, Math.min(Math.max(0, n - 12), state.viewOffset));
    state.viewOffset = clampedOff;
    const endIdx = Math.max(12, Math.min(n, n - Math.max(0, clampedOff)));
    const startIdx = Math.max(0, endIdx - count);
    const extraRight = clampedOff < 0 ? Math.abs(clampedOff) : 0;
    let minP = Infinity, maxP = -Infinity, maxV = 1;
    for (let i = startIdx; i < endIdx; i++) {
      if (arr[i].l < minP) minP = arr[i].l;
      if (arr[i].h > maxP) maxP = arr[i].h;
      if (arr[i].v > maxV) maxV = arr[i].v;
    }
    if (!state.hideDraw) {
      for (const d of getDraws()) {
        if (d.type === 'long' || d.type === 'short') {
          if (d.sl < minP) minP = d.sl;
          if (d.sl > maxP) maxP = d.sl;
          if (d.tp < minP) minP = d.tp;
          if (d.tp > maxP) maxP = d.tp;
        }
      }
    }
    if (!Number.isFinite(minP) || !Number.isFinite(maxP)) { minP = 0; maxP = 1; }
    const mid = (minP + maxP) / 2;
    const half = Math.max((maxP - minP) * 0.5, maxP * 0.0005);
    const padHalf = half * 1.16 * state.pricePadScale;
    // Giới hạn pricePan trong phạm vi hợp lý để khi phóng to không bao giờ trôi mất nến
    const maxPan = padHalf * 0.75;
    const pan = Math.max(-maxPan, Math.min(maxPan, state.pricePan || 0));
    state.pricePan = pan;
    return {
      startIdx, endIdx, count: endIdx - startIdx, extraRight,
      minP: mid - padHalf + pan, maxP: mid + padHalf + pan,
      maxV, refP: arr[startIdx]?.o || 1
    };
  }

  function makeCoords(layout, b) {
    // Nới rộng khoảng trống bên phải biểu đồ cho thoáng (24%) + hỗ trợ kéo sang vùng tương lai
    const baseRightPad = Math.max(12, Math.round(b.count * 0.24));
    const rightPad = baseRightPad + (b.extraRight || 0);
    const span = Math.max(1, b.count + rightPad);
    const xOf = (idx) => PAD.left + ((idx - b.startIdx + 0.5) / span) * layout.plotW;
    const idxOfX = (x) => Math.round(b.startIdx + ((x - PAD.left) / Math.max(1, layout.plotW)) * span - 0.5);
    const valToT = (p) => state.scaleLog ? Math.log(Math.max(1e-8, p)) : p;
    const minT = valToT(b.minP), maxT = valToT(b.maxP);
    const yOf = (p) => PAD.top + (1 - (valToT(p) - minT) / Math.max(1e-9, maxT - minT)) * layout.plotH;
    const pOfY = (y) => {
      const r = 1 - (y - PAD.top) / Math.max(1, layout.plotH);
      const t = minT + r * (maxT - minT);
      return state.scaleLog ? Math.exp(t) : t;
    };
    const barW = Math.max(2, Math.min(20, (layout.plotW / Math.max(1, b.count)) * 0.68));
    return { xOf, idxOfX, yOf, pOfY, barW };
  }

  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  function renderChart() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const layout = getLayout();
    const cBg = cssVar('--canvas-bg');
    const cGrid = cssVar('--grid');
    const cLine = cssVar('--line');
    const cText = cssVar('--text');
    const cText2 = cssVar('--text-2');
    const cUp = cssVar('--up');
    const cDn = cssVar('--down');
    const cGold = cssVar('--gold');
    const cWm = cssVar('--watermark');

    ctx.fillStyle = cBg;
    ctx.fillRect(0, 0, layout.w, layout.h);

    const arr = getActiveCandles();
    if (arr.length < 2) {
      ctx.fillStyle = cText2;
      ctx.font = '13px sans-serif';
      ctx.fillText('Đang tải dữ liệu nến...', layout.w / 2 - 65, layout.h / 2);
      return;
    }

    const b = getVisibleBounds(arr);
    const { xOf, yOf, barW } = makeCoords(layout, b);

    // Watermark
    ctx.save();
    ctx.fillStyle = cWm;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 34px sans-serif';
    ctx.fillText(symMeta().label, PAD.left + layout.plotW / 2, PAD.top + layout.plotH / 2 - 14);
    ctx.font = '600 13px sans-serif';
    ctx.fillText(`${TF_LBL[state.tf]} · XAUPRO SMC`, PAD.left + layout.plotW / 2, PAD.top + layout.plotH / 2 + 18);
    ctx.restore();

    // Gridlines Y
    ctx.strokeStyle = cGrid;
    ctx.lineWidth = 1;
    const rows = 6;
    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = cText2;
    ctx.textAlign = 'left';
    for (let i = 0; i <= rows; i++) {
      const p = b.minP + (i / rows) * (b.maxP - b.minP);
      const y = Math.round(yOf(p)) + 0.5;
      ctx.beginPath(); ctx.moveTo(PAD.left, y); ctx.lineTo(PAD.left + layout.plotW, y); ctx.stroke();
      const lastBarC = arr[arr.length - 1]?.c;
      const yLastTick = Number.isFinite(lastBarC) ? yOf(lastBarC) : -999;
      if (Math.abs(y - yLastTick) >= 16) {
        const lbl = state.scalePct ? `${(((p - b.refP) / b.refP) * 100).toFixed(2)}%` : fmtP(p);
        ctx.fillText(lbl, PAD.left + layout.plotW + 6, y + 3.5);
      }
    }

    // Gridlines X + Time axis
    const stepX = Math.max(1, Math.floor(b.count / 6));
    ctx.textAlign = 'center';
    for (let i = b.startIdx; i < b.endIdx; i += stepX) {
      const x = Math.round(xOf(i)) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, PAD.top); ctx.lineTo(x, layout.h - PAD.bottom); ctx.stroke();
      ctx.fillStyle = cText2;
      ctx.fillText(fmtTime(arr[i].t), x, layout.h - 9);
    }

    // Clip to main plot
    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.left, PAD.top, layout.plotW, layout.plotH);
    ctx.clip();

    // Vùng cuối tuần (Sat–Sun) cho XAUUSD PAXG proxy để dễ phân biệt nến đi ngang thanh khoản thấp
    if (false && state.sym === 'PAXGUSDT') {
      let wkStart = -1;
      for (let i = b.startIdx; i <= b.endIdx; i++) {
        const bar = arr[i];
        const dUtc = bar ? new Date(bar.t).getUTCDay() : -1;
        const isWk = (dUtc === 0 || dUtc === 6);
        if (isWk && wkStart === -1) wkStart = i;
        if ((!isWk || i === b.endIdx) && wkStart !== -1) {
          const endI = isWk ? i : i - 1;
          const xL = xOf(wkStart) - barW * 0.6;
          const xR = xOf(endI) + barW * 0.6;
          ctx.fillStyle = 'rgba(148,163,184,0.065)';
          ctx.fillRect(xL, PAD.top, Math.max(2, xR - xL), layout.plotH);
          if (xR - xL >= 42) {
            ctx.fillStyle = 'rgba(148,163,184,0.72)';
            ctx.font = '600 9px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Cuối tuần (PAXG)', (xL + xR) / 2, PAD.top + 11);
          }
          wkStart = -1;
        }
      }
    }
    const _usedLblY = [];
    const _canDrawLbl = (y) => {
      for (const py of _usedLblY) { if (Math.abs(py - y) < 11) return false; }
      _usedLblY.push(y);
      return true;
    };

    // V5.0: Vẽ chỉ báo Structural Pivot (3 vùng xoay trên R1–R3 · Cân bằng EQ · 3 vùng xoay dưới S1–S3)
    if (state.indicators.structpivot) {
      const spLadder = getStructuralPivotLadder(state.sym || 'PAXGUSDT');
      for (const lv of spLadder) {
        if (lv.price < b.minP || lv.price > b.maxP) continue;
        const y = Math.round(yOf(lv.price)) + 0.5;
        ctx.strokeStyle = lv.kind === 'eq' ? '#38bdf8' : (lv.kind === 'res' ? 'rgba(248,113,113,0.65)' : 'rgba(52,211,153,0.65)');
        ctx.lineWidth = lv.kind === 'eq' ? 1.5 : 1;
        ctx.setLineDash(lv.kind === 'eq' ? [6, 3] : [3, 4]);
        ctx.beginPath(); ctx.moveTo(PAD.left, y); ctx.lineTo(PAD.left + layout.plotW, y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineWidth = 1;
        if (_canDrawLbl(y - 3)) {
          ctx.fillStyle = lv.kind === 'eq' ? '#38bdf8' : (lv.status === 'GIỮ TRÊN' ? '#34d399' : (lv.status === 'GÃY DƯỚI' ? '#f87171' : '#facc15'));
          ctx.font = 'bold 8.8px sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(`${lv.id} ${fmtP(lv.price)} · ${lv.status}`, PAD.left + layout.plotW - 6, y - 2);
        }
      }
    }

    // V4.7: Vẽ chỉ báo Key Level (Cung/Cầu, PDH/PDL, FVG Sweep, EQL, Breaker Block) & tô sáng vùng đang phản ứng
    if (state.indicators.keylevel) {
      const klZones = getKeyLevelsForSym(state.sym || 'PAXGUSDT');
      const curPx = state.ticker[state.sym]?.price || (arr[arr.length - 1]?.c) || 0;
      const klTol = state.sym === 'PAXGUSDT' ? 2.5 : Math.max(10, curPx * 0.0025);
      for (const z of klZones) {
        if (z.hi < b.minP || z.lo > b.maxP) continue;
        const yTop = yOf(z.hi), yBot = yOf(z.lo);
        const hBand = Math.max(3, Math.abs(yBot - yTop));
        const isReact = curPx >= z.lo - klTol && curPx <= z.hi + klTol;
        const fill = z.type === 'sell'
          ? (isReact ? 'rgba(239,68,68,0.22)' : 'rgba(239,68,68,0.09)')
          : (z.type === 'buy'
            ? (isReact ? 'rgba(16,185,129,0.22)' : 'rgba(16,185,129,0.09)')
            : (z.type === 'pivot' ? 'rgba(56,189,248,0.18)' : (isReact ? 'rgba(234,179,8,0.22)' : 'rgba(234,179,8,0.10)')));
        const stroke = isReact ? '#eab308' : (z.type === 'sell' ? 'rgba(239,68,68,0.55)' : (z.type === 'buy' ? 'rgba(16,185,129,0.55)' : 'rgba(234,179,8,0.55)'));
        ctx.fillStyle = fill;
        ctx.fillRect(PAD.left, Math.min(yTop, yBot), layout.plotW, hBand);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = isReact ? 1.5 : 1;
        ctx.setLineDash(z.type === 'liq' ? [4, 3] : (isReact ? [] : [6, 3]));
        ctx.beginPath(); ctx.moveTo(PAD.left, yOf((z.lo + z.hi) / 2)); ctx.lineTo(PAD.left + layout.plotW, yOf((z.lo + z.hi) / 2)); ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineWidth = 1;
        const lblY = Math.min(yTop, yBot) - 2;
        if (_canDrawLbl(lblY)) {
          ctx.fillStyle = isReact ? '#facc15' : (z.type === 'sell' ? '#f87171' : (z.type === 'buy' ? '#34d399' : '#eab308'));
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(`${isReact ? '● ' : ''}${z.short} (${fmtP(z.lo)}–${fmtP(z.hi)})`, PAD.left + 6, Math.max(PAD.top + 10, lblY));
        }
      }
    }

    // Auto FVG (co theo râu nến: phần đã lấp tô xám, phần còn lại giữ màu) & IFVG
    if (state.indicators.fvg || state.indicators.ifvg) {
      const { fvgs, ifvgs } = detectFVGsAndIFVGs(arr);
      if (state.indicators.fvg) {
        for (const f of fvgs) {
          const x1 = xOf(Math.max(b.startIdx - 2, f.idx));
          const xEnd = PAD.left + layout.plotW;
          // Filled portion in gray (wick-based mitigation)
          if (f.type === 'bull' && f.origTop > f.curTop) {
            ctx.fillStyle = 'rgba(100,116,139,0.16)';
            ctx.fillRect(x1, yOf(f.origTop), xEnd - x1, Math.max(1, yOf(f.curTop) - yOf(f.origTop)));
          } else if (f.type === 'bear' && f.curBot > f.origBot) {
            ctx.fillStyle = 'rgba(100,116,139,0.16)';
            ctx.fillRect(x1, yOf(f.curBot), xEnd - x1, Math.max(1, yOf(f.origBot) - yOf(f.curBot)));
          }
          // Remaining unfilled portion
          const y1 = yOf(f.curTop), y2 = yOf(f.curBot);
          ctx.fillStyle = f.type === 'bull' ? 'rgba(14,165,233,0.15)' : 'rgba(249,115,22,0.15)';
          ctx.fillRect(x1, Math.min(y1, y2), xEnd - x1, Math.max(1, Math.abs(y2 - y1)));
          ctx.strokeStyle = f.type === 'bull' ? 'rgba(14,165,233,0.55)' : 'rgba(249,115,22,0.55)';
          ctx.setLineDash([3, 3]);
          ctx.beginPath(); ctx.moveTo(x1, yOf(f.ce)); ctx.lineTo(xEnd, yOf(f.ce)); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = f.type === 'bull' ? '#0284c7' : '#ea580c';
          ctx.font = 'bold 9.5px sans-serif';
          ctx.textAlign = 'right';
          const _fy = yOf(f.ce) - 2; if (_canDrawLbl(_fy)) ctx.fillText(`FVG ${f.rem}%`, xEnd - 6, _fy);
        }
      }
      if (state.indicators.ifvg) {
        for (const iv of ifvgs) {
          const x1 = xOf(Math.max(b.startIdx - 2, iv.idx));
          const xEnd = PAD.left + layout.plotW;
          const y1 = yOf(iv.top), y2 = yOf(iv.bot);
          ctx.fillStyle = iv.type === 'bull' ? 'rgba(99,102,241,0.12)' : 'rgba(168,85,247,0.12)';
          ctx.fillRect(x1, Math.min(y1, y2), xEnd - x1, Math.max(1, Math.abs(y2 - y1)));
          ctx.strokeStyle = iv.type === 'bull' ? '#6366f1' : '#a855f7';
          ctx.setLineDash([5, 3]);
          ctx.strokeRect(x1, Math.min(y1, y2), xEnd - x1, Math.max(1, Math.abs(y2 - y1)));
          ctx.setLineDash([]);
          ctx.fillStyle = iv.type === 'bull' ? '#4f46e5' : '#9333ea';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'left';
          const _ivy = Math.min(y1, y2) + 10; if (_canDrawLbl(_ivy)) ctx.fillText(iv.type === 'bull' ? 'IFVG+' : 'IFVG-', x1 + 4, _ivy);
        }
      }
    }

    // Swing OB (Order Block)
    if (state.indicators.ob) {
      const obs = detectOBs(arr, 1.25, 4);
      for (const o of obs) {
        const x1 = xOf(Math.max(b.startIdx - 2, o.idx));
        const xEnd = PAD.left + layout.plotW;
        const y1 = yOf(o.top), y2 = yOf(o.bot);
        ctx.fillStyle = o.type === 'bull' ? 'rgba(18,147,109,0.14)' : 'rgba(210,63,42,0.14)';
        ctx.fillRect(x1, Math.min(y1, y2), xEnd - x1, Math.max(2, Math.abs(y2 - y1)));
        ctx.strokeStyle = o.type === 'bull' ? 'rgba(18,147,109,0.65)' : 'rgba(210,63,42,0.65)';
        ctx.strokeRect(x1, Math.min(y1, y2), xEnd - x1, Math.max(2, Math.abs(y2 - y1)));
        ctx.fillStyle = o.type === 'bull' ? cUp : cDn;
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'left';
        const _oby = Math.min(y1, y2) + 10; if (_canDrawLbl(_oby)) ctx.fillText(o.type === 'bull' ? 'OB+' : 'OB-', x1 + 4, _oby);
      }
    }

    // Internal OB (IOB)
    if (state.indicators.iob) {
      const iobs = detectIOBs(arr, state.cfg?.iobLen || 3);
      for (const o of iobs) {
        const x1 = xOf(Math.max(b.startIdx - 2, o.idx));
        const xEnd = PAD.left + layout.plotW;
        const y1 = yOf(o.top), y2 = yOf(o.bot);
        ctx.fillStyle = o.type === 'bull' ? 'rgba(20,184,166,0.10)' : 'rgba(244,63,94,0.10)';
        ctx.fillRect(x1, Math.min(y1, y2), xEnd - x1, Math.max(2, Math.abs(y2 - y1)));
        ctx.fillStyle = o.type === 'bull' ? '#0d9488' : '#e11d48';
        ctx.font = '600 8.5px sans-serif';
        ctx.textAlign = 'left';
        const _ioby = Math.max(y1, y2) - 2; if (_canDrawLbl(_ioby)) ctx.fillText(o.type === 'bull' ? 'IOB+' : 'IOB-', x1 + 4, _ioby);
      }
    }

    // Swing High / Low Pivot (HH/LH/HL/LL) — đồng bộ V114 theo công thức PDF (_getSmcTaggedPivots)
    if (state.indicators.swing) {
      const pvAll = _getSmcTaggedPivots(arr, state.cfg?.swingLen || 5);
      const pv = { highs: pvAll.filter(p => p.kind === 'H'), lows: pvAll.filter(p => p.kind === 'L') };
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      pv.highs.slice(-10).forEach(p => {
        if (p.idx < b.startIdx || p.idx >= b.endIdx) return;
        const x = xOf(p.idx), y = yOf(p.price) - 7;
        ctx.fillStyle = cDn;
        ctx.fillText(`${p.tag}`, x, y - 3);
        ctx.beginPath(); ctx.arc(x, yOf(p.price) - 2, 2.3, 0, Math.PI * 2); ctx.fill();
      });
      pv.lows.slice(-10).forEach(p => {
        if (p.idx < b.startIdx || p.idx >= b.endIdx) return;
        const x = xOf(p.idx), y = yOf(p.price) + 12;
        ctx.fillStyle = cUp;
        ctx.fillText(`${p.tag}`, x, y + 3);
        ctx.beginPath(); ctx.arc(x, yOf(p.price) + 2, 2.3, 0, Math.PI * 2); ctx.fill();
      });
    }

    // Auto Fibonacci Retracement (Pivot 5 default + OTE 0.705) — đồng bộ V114 theo công thức PDF (_getSmcTaggedPivots)
    if (state.indicators.fibauto) {
      const fpAll = _getSmcTaggedPivots(arr, state.cfg?.fibLen || 5);
      const fp = { highs: fpAll.filter(p => p.kind === 'H'), lows: fpAll.filter(p => p.kind === 'L') };
      const lastH = fp.highs[fp.highs.length - 1];
      const lastL = fp.lows[fp.lows.length - 1];
      if (lastH && lastL) {
        const upWave = lastH.idx > lastL.idx;
        const p0 = upWave ? lastH.price : lastL.price;
        const p1 = upWave ? lastL.price : lastH.price;
        const xStart = xOf(Math.max(b.startIdx, Math.min(lastH.idx, lastL.idx)));
        const xEnd = PAD.left + layout.plotW;
        // Highlight OTE zone 0.618 - 0.786
        const y618 = yOf(p0 + (p1 - p0) * 0.618);
        const y786 = yOf(p0 + (p1 - p0) * 0.786);
        ctx.fillStyle = 'rgba(209,156,34,0.09)';
        ctx.fillRect(xStart, Math.min(y618, y786), xEnd - xStart, Math.abs(y786 - y618));

        const usedFibYs = [];
        [0, 0.382, 0.5, 0.618, 0.705, 0.786, 1].forEach(lvl => {
          const price = p0 + (p1 - p0) * lvl;
          const y = yOf(price);
          if (y < PAD.top - 2 || y > PAD.top + layout.plotH + 2) return;
          const isKey = lvl === 0.705 || lvl === 0.618;
          ctx.strokeStyle = lvl === 0.705 ? '#d19c22' : (lvl === 0.618 ? '#0ea5e9' : 'rgba(100,116,139,0.52)');
          ctx.lineWidth = isKey ? 1.4 : 0.9;
          ctx.setLineDash([3, 3]);
          ctx.beginPath(); ctx.moveTo(xStart, y); ctx.lineTo(xEnd, y); ctx.stroke();
          ctx.setLineDash([]);
          if (usedFibYs.every(uy => Math.abs(y - uy) >= 13) || isKey) {
            usedFibYs.push(y);
            const lbl = lvl === 0.705 ? '0.705 OTE' : String(lvl);
            ctx.fillStyle = lvl === 0.705 ? '#b7861c' : (lvl === 0.618 ? '#0284c7' : cssVar('--text-2'));
            ctx.font = isKey ? 'bold 9.5px monospace' : '9px monospace';
            ctx.textAlign = 'right';
            ctx.fillText(`Fib ${lbl} (${fmtP(price)})`, xEnd - 6, y - 2.5);
          }
        });
      }
    }

    // Chỉ báo riêng: Swing Fibonacci Extension cho H1, H4, D1 (3 đường A->B->C + line giá SWING + 6 mức đồng bộ + chống trùng nhãn)
    const drawFibExtForTf = (tfKey, tfLabel, colLong, colShort, accentCol, opts = {}) => {
      const tfArr = state.candles[keyOf(state.sym, tfKey)] || [];
      const _optSwBars = Number(opts?.maxBars) > 0 ? Math.floor(Number(opts.maxBars)) : 0;
      const _insp = state.fxInspectWave || null;
      const _inspMatch = !!(_insp && _insp.sym === state.sym && _insp.tf === tfKey && (Number(_insp.maxBars) || 0) === _optSwBars);
      const _liveExt = typeof detectH1FibExtension === 'function' ? detectH1FibExtension(tfArr, state.cfg?.swingLen || 5, state.sym, tfKey, opts) : null;
      const extSetup = (_inspMatch && _insp.ext) ? _insp.ext : _liveExt;
      const isGhostBroken = !!(extSetup && (extSetup.waitingNewWave || extSetup.invalidatedA));

      if (!extSetup || (isGhostBroken && !_inspMatch)) {
        if (extSetup && extSetup.waitingNewWave && opts?.drawWaitingLabel) {
          const _tag = extSetup.brokenType === 'c_broke_a' ? 'C phá A' : 'Phá sóng cũ';
          ctx.save();
          ctx.font = 'bold 9.5px sans-serif';
          ctx.textAlign = 'right';
          ctx.fillStyle = 'rgba(220,38,38,0.90)';
          const _p0618 = typeof _evalCBrokeAProjection === 'function' ? _evalCBrokeAProjection(extSetup, tfArr, tfArr.length ? tfArr[tfArr.length - 1].c : NaN, tfKey) : null;
          const _pNote = _p0618 ? ` · DP 0.618: ${fmtP(_p0618.proj0618)} (${_p0618.statusLbl})` : '';
          ctx.fillText(`${tfLabel}: ${_tag} (chờ sóng mới)${_pNote}`, PAD.left + layout.plotW - 8, PAD.top + (opts.waitYOffset || 18));
          if (_p0618 && Number.isFinite(_p0618.proj0618)) {
            const _yP = yOf(_p0618.proj0618);
            const _iC = (() => { let bi = 0, bd = Infinity; for (let k = 0; k < arr.length; k++) { const d = Math.abs((arr[k].t || 0) - (extSetup.C?.t || 0)); if (d < bd) { bd = d; bi = k; } } return bi; })();
            const _xS = xOf(Math.max(b.startIdx, _iC));
            const _xE = PAD.left + layout.plotW;
            ctx.strokeStyle = 'rgba(168,85,247,0.82)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([5, 3]);
            ctx.beginPath(); ctx.moveTo(_xS, _yP); ctx.lineTo(_xE, _yP); ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = '#7e22ce';
            ctx.font = 'bold 9px monospace';
            ctx.textAlign = 'right';
            ctx.fillText(`${tfLabel} DP 0.618 (${_p0618.newSide === 'short' ? '▼' : '▲'}): ${fmtP(_p0618.proj0618)}`, _xE - 6, Math.max(PAD.top + 12, _yP - 4));
            if (_p0618.newExt) {
              const _ne = _p0618.newExt;
              const _iAnc = _ne.anchorT ? (() => { let bi = 0, bd = Infinity; for (let k = 0; k < arr.length; k++) { const d = Math.abs((arr[k].t || 0) - _ne.anchorT); if (d < bd) { bd = d; bi = k; } } return bi; })() : 0;
              const _xS2 = _ne.anchorT ? xOf(Math.max(b.startIdx, _iAnc)) : _xS;
              const _yAnc = yOf(_ne.anchorC);
              ctx.fillStyle = '#0284c7';
              ctx.beginPath(); ctx.arc(_xS2, _yAnc, 3.8, 0, Math.PI * 2); ctx.fill();
              ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.1; ctx.stroke();
              ctx.font = 'bold 8.5px monospace'; ctx.textAlign = 'center';
              ctx.fillStyle = '#0284c7';
              ctx.fillText(`Neo ${_ne.anchorLabel}`, _xS2, _yAnc - 7);
              const _lvls = [
                { k: '0.85',  p: _ne.ext085,  col: 'rgba(14,165,233,0.72)', lw: 1.0 },
                { k: '1.0',   p: _ne.ext1,    col: 'rgba(14,165,233,0.80)', lw: 1.1 },
                { k: '1.272', p: _ne.ext1272, col: 'rgba(2,132,199,0.78)',  lw: 1.1 },
                { k: '1.414 ★', p: _ne.ext1414, col: '#0284c7', lw: 1.9 },
                { k: '1.886', p: _ne.ext1886, col: 'rgba(124,58,237,0.75)', lw: 1.0 },
                { k: '2.618', p: _ne.ext2618, col: 'rgba(100,116,139,0.68)', lw: 0.9 }
              ];
              _lvls.forEach(lv => {
                const _y = yOf(lv.p);
                ctx.strokeStyle = lv.col;
                ctx.lineWidth = lv.lw;
                ctx.setLineDash(lv.k.includes('1.414') ? [] : [4, 3]);
                ctx.beginPath(); ctx.moveTo(_xS2, _y); ctx.lineTo(_xE, _y); ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = lv.col;
                ctx.font = lv.k.includes('1.414') ? 'bold 9.2px monospace' : '8.5px monospace';
                ctx.textAlign = 'right';
                ctx.fillText(`${tfLabel} EXT ${lv.k} (${_p0618.newSide === 'short' ? '▼' : '▲'}): ${fmtP(lv.p)}`, _xE - 6, _y - 3);
              });
            }
          }
          ctx.restore();
        }
        return;
      }
      const nearestIdxByTime = (targetT) => {
        let bestI = 0, bestD = Infinity;
        for (let k = 0; k < arr.length; k++) {
          const d = Math.abs((arr[k].t || 0) - targetT);
          if (d < bestD) { bestD = d; bestI = k; }
        }
        return bestI;
      };
      const iA = nearestIdxByTime(extSetup.A.t);
      const iB = nearestIdxByTime(extSetup.B.t);
      const iC = nearestIdxByTime(extSetup.C.t);
      const xA = xOf(Math.max(b.startIdx, iA)), yA = yOf(extSetup.A.price);
      const xB = xOf(Math.max(b.startIdx, iB)), yB = yOf(extSetup.B.price);
      const xC = xOf(Math.max(b.startIdx, iC)), yC = yOf(extSetup.C.price);
      const xEndExt = PAD.left + layout.plotW;
      const extCol = extSetup.side === 'long' ? colLong : colShort;

      ctx.save();
      if (opts?.maxBars && extSetup.winStartT) {
        const iWin = nearestIdxByTime(extSetup.winStartT);
        if (iWin >= b.startIdx && iWin < b.endIdx) {
          const xWin = xOf(iWin);
          ctx.strokeStyle = 'rgba(244,63,94,0.45)';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(xWin, PAD.top); ctx.lineTo(xWin, PAD.top + layout.plotH); ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = 'bold 8.5px monospace';
          ctx.textAlign = 'left';
          ctx.fillStyle = 'rgba(244,63,94,0.85)';
          ctx.fillText(`SWING ${opts.maxBars}n`, xWin + 4, PAD.top + 11);
        }
      }
      // V13.0: Ghost overlay cho sóng cũ bị phá (khi user bấm "Soi sóng cũ")
      if (isGhostBroken && _inspMatch) {
        const ghostCol = '#dc2626';
        ctx.strokeStyle = 'rgba(220,38,38,0.72)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(xA, yA);
        ctx.lineTo(xB, yB);
        ctx.lineTo(xC, yC);
        ctx.stroke();
        ctx.setLineDash([]);

        // Line ngang thân A (mức xác nhận phá bằng body)
        const _aConfirmP = Number.isFinite(extSetup.invalidatedBodyLvl) ? extSetup.invalidatedBodyLvl : extSetup.A.price;
        const yAConf = yOf(_aConfirmP);
        ctx.strokeStyle = 'rgba(220,38,38,0.68)';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(Math.min(xEndExt - 10, xA), yAConf); ctx.lineTo(xEndExt, yAConf); ctx.stroke();
        ctx.setLineDash([]);

        // Nhãn A, B, C rõ giá
        [
          { key: 'A (cực)', x: xA, y: yA, pt: extSetup.A },
          { key: 'B',       x: xB, y: yB, pt: extSetup.B },
          { key: `C (${((extSetup.retrace || 0) * 100).toFixed(0)}%)`, x: xC, y: yC, pt: extSetup.C }
        ].forEach(({ key, x, y, pt }) => {
          const isTop = pt.kind === 'H';
          ctx.fillStyle = ghostCol;
          ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4; ctx.stroke();
          const txt = `${tfLabel} ${key}: ${fmtP(pt.price)}`;
          ctx.font = 'bold 9.2px monospace';
          ctx.textAlign = 'center';
          const tw = ctx.measureText(txt).width;
          const py = isTop ? Math.max(PAD.top + 14, y - 15) : Math.min(PAD.top + layout.plotH - 6, y + 20);
          ctx.fillStyle = 'rgba(127,29,29,0.90)';
          ctx.fillRect(x - tw / 2 - 4, py - 9, tw + 8, 12);
          ctx.fillStyle = '#fff';
          ctx.fillText(txt, x, py);
        });

        // Đánh dấu X tại cây nến phá cực A
        if (extSetup.invalidatedAT) {
          const iBrk = nearestIdxByTime(extSetup.invalidatedAT);
          if (iBrk >= b.startIdx && iBrk < b.endIdx) {
            const xb = xOf(iBrk);
            ctx.strokeStyle = '#b91c1c'; ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.moveTo(xb - 5, yAConf - 5); ctx.lineTo(xb + 5, yAConf + 5);
            ctx.moveTo(xb + 5, yAConf - 5); ctx.lineTo(xb - 5, yAConf + 5);
            ctx.stroke();
            ctx.font = 'bold 8.5px sans-serif'; ctx.textAlign = 'center';
            ctx.fillStyle = '#b91c1c';
            ctx.fillText(extSetup.brokenType === 'c_broke_a' ? 'PHÁ THÂN A' : 'PHÁ A', xb, yAConf - 9);
          }
        }

        // V13.3: Đường dự phóng Retracement 0.618 khi C phá A trong chế độ soi sóng cũ
        if (extSetup.brokenType === 'c_broke_a') {
          const _gp = (typeof _evalCBrokeAProjection === 'function')
            ? _evalCBrokeAProjection(extSetup, tfArr, tfArr.length ? tfArr[tfArr.length - 1].c : NaN, tfKey)
            : extSetup.proj0618;
          if (_gp && Number.isFinite(_gp.proj0618)) {
            const yP = yOf(_gp.proj0618);
            const pCol = _gp.status === 'confirmed_0618' ? '#059669' : (_gp.status === 'shallow_running' ? '#0284c7' : (_gp.status === 'invalidated_b' ? '#dc2626' : '#9333ea'));
            ctx.strokeStyle = pCol;
            ctx.lineWidth = 2.0;
            ctx.setLineDash([6, 3]);
            ctx.beginPath(); ctx.moveTo(Math.min(xEndExt - 10, xC), yP); ctx.lineTo(xEndExt, yP); ctx.stroke();
            ctx.setLineDash([]);
            const pLbl = `DP 0.618 (${_gp.newSide === 'short' ? '▼' : '▲'}): ${fmtP(_gp.proj0618)} · ${_gp.statusLbl}`;
            ctx.font = 'bold 9.2px monospace';
            const pw = ctx.measureText(pLbl).width;
            const px = Math.max(PAD.left + 8, xEndExt - pw - 14);
            const py = Math.max(PAD.top + 14, Math.min(PAD.top + layout.plotH - 8, yP - 5));
            ctx.fillStyle = pCol;
            ctx.fillRect(px - 4, py - 9, pw + 8, 12);
            ctx.fillStyle = '#fff';
            ctx.textAlign = 'left';
            ctx.fillText(pLbl, px, py);
            if (_gp.newExt) {
              const _ne = _gp.newExt;
              const _iAnc = _ne.anchorT ? nearestIdxByTime(_ne.anchorT) : iC;
              const _xS2 = Math.min(xEndExt - 10, xOf(Math.max(b.startIdx, _iAnc)));
              const _yAnc = yOf(_ne.anchorC);
              // Đường nối C -> vị trí Fib (anchor C') ngay trên cây nến Pivot hồi
              ctx.strokeStyle = pCol;
              ctx.lineWidth = 1.6;
              ctx.setLineDash([3, 3]);
              ctx.beginPath(); ctx.moveTo(xC, yC); ctx.lineTo(_xS2, _yAnc); ctx.stroke();
              ctx.setLineDash([]);
              ctx.fillStyle = '#0284c7';
              ctx.beginPath(); ctx.arc(_xS2, _yAnc, 4.2, 0, Math.PI * 2); ctx.fill();
              ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.stroke();
              ctx.font = 'bold 8.8px monospace'; ctx.textAlign = 'center';
              ctx.fillStyle = '#0284c7';
              ctx.fillText(`Neo ${_ne.anchorLabel}`, _xS2, _yAnc - 8);
              const _lvls = [
                { k: '0.85',    p: _ne.ext085,  col: '#0ea5e9', lw: 1.1 },
                { k: '1.0',     p: _ne.ext1,    col: '#0ea5e9', lw: 1.2 },
                { k: '1.272',   p: _ne.ext1272, col: '#0284c7', lw: 1.2 },
                { k: '1.414 ★', p: _ne.ext1414, col: '#0284c7', lw: 2.1 },
                { k: '1.886',   p: _ne.ext1886, col: '#7c3aed', lw: 1.1 },
                { k: '2.618',   p: _ne.ext2618, col: '#64748b', lw: 1.0 }
              ];
              _lvls.forEach(lv => {
                const _y = yOf(lv.p);
                ctx.strokeStyle = lv.col;
                ctx.lineWidth = lv.lw;
                ctx.setLineDash(lv.k.includes('1.414') ? [] : [4, 3]);
                ctx.beginPath(); ctx.moveTo(_xS2, _y); ctx.lineTo(xEndExt, _y); ctx.stroke();
                ctx.setLineDash([]);
                const _lbl = `${tfLabel} EXT ${lv.k} (${_gp.newSide === 'short' ? '▼' : '▲'}): ${fmtP(lv.p)}`;
                ctx.font = lv.k.includes('1.414') ? 'bold 9.3px monospace' : '8.6px monospace';
                const _lw = ctx.measureText(_lbl).width;
                const _lx = Math.max(PAD.left + 8, xEndExt - _lw - 10);
                const _ly = Math.max(PAD.top + 12, Math.min(PAD.top + layout.plotH - 6, _y - 4));
                if (lv.k.includes('1.414')) {
                  ctx.fillStyle = '#0284c7';
                  ctx.fillRect(_lx - 4, _ly - 9, _lw + 8, 12);
                  ctx.fillStyle = '#fff';
                } else {
                  ctx.fillStyle = lv.col;
                }
                ctx.textAlign = 'left';
                ctx.fillText(_lbl, _lx, _ly);
              });
            }
          }
        }

        // Banner trên góc phải
        const bTxt = `ĐANG SOI SÓNG CŨ ${tfLabel} (${extSetup.brokenType === 'c_broke_a' ? 'C PHÁ A' : 'PHÁ SÓNG'}) — bấm lại để ẩn`;
        ctx.font = 'bold 9.5px sans-serif';
        const btw = ctx.measureText(bTxt).width;
        const bx = PAD.left + layout.plotW - btw - 16;
        const by = PAD.top + 54;
        ctx.fillStyle = 'rgba(185,28,28,0.92)';
        ctx.fillRect(bx, by, btw + 10, 17);
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'left';
        ctx.fillText(bTxt, bx + 5, by + 12);
        ctx.restore();
        return;
      }

      // 1. Vẽ 3 đường nối SWING A -> B -> C
      ctx.strokeStyle = extCol;
      const isSwWin = Boolean(opts?.maxBars);
      ctx.lineWidth = isSwWin ? 2.25 : (tfKey === '1d' ? 2.0 : (tfKey === '4h' ? 1.8 : (tfKey === '15m' ? 1.35 : 1.6)));
      ctx.setLineDash(isSwWin ? [8, 3, 2, 3] : [4, 3]);
      ctx.beginPath();
      ctx.moveTo(xA, yA);
      ctx.lineTo(xB, yB);
      ctx.lineTo(xC, yC);
      ctx.stroke();
      ctx.setLineDash([]);

      // Thu thập nhãn bên mép phải để chống đè lên nhau
      const rightLabels = [];
      const xStartExt = Math.min(xEndExt - 10, xC);

      // 2. Vẽ điểm SWING + line ngang từ A, B, C
      const pts = [
        { key: 'A', x: xA, y: yA, pt: extSetup.A },
        { key: 'B', x: xB, y: yB, pt: extSetup.B },
        { key: 'C', x: xC, y: yC, pt: extSetup.C }
      ];
      pts.forEach(({ key, x, y, pt }) => {
        const isTop = pt.kind === 'H';
        ctx.fillStyle = extCol;
        ctx.beginPath(); ctx.arc(x, y, isSwWin ? 4.2 : 3.2, 0, Math.PI * 2); ctx.fill();
        if (isSwWin) {
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.arc(x, y, 4.2, 0, Math.PI * 2); ctx.stroke();
        }
        const ptTxt = `${tfLabel} ${key}·${pt.label}`;
        ctx.font = isSwWin ? 'bold 9.2px monospace' : 'bold 8.8px monospace';
        ctx.textAlign = 'center';
        const ptY = isTop ? (isSwWin ? y - 18 : y - 10) : (isSwWin ? y + 23 : y + 15);
        if (isSwWin) {
          const pw = ctx.measureText(ptTxt).width;
          ctx.fillStyle = 'rgba(15,23,42,0.82)';
          ctx.fillRect(x - pw / 2 - 4, ptY - 9, pw + 8, 12);
          ctx.fillStyle = '#fff';
        } else {
          ctx.fillStyle = extCol;
        }
        ctx.fillText(ptTxt, x, ptY);
        if (pt.lockT) {
          const iL = nearestIdxByTime(pt.lockT);
          if (iL >= b.startIdx && iL < b.endIdx) {
            const xl = xOf(iL), yl = yOf(Number(arr[iL].c));
            ctx.fillStyle = '#d97706';
            ctx.beginPath();
            if (isTop) { ctx.moveTo(xl, yl + 4); ctx.lineTo(xl - 4, yl - 3); ctx.lineTo(xl + 4, yl - 3); }
            else { ctx.moveTo(xl, yl - 4); ctx.lineTo(xl - 4, yl + 3); ctx.lineTo(xl + 4, yl + 3); }
            ctx.closePath(); ctx.fill();
            ctx.font = 'bold 7.5px sans-serif';
            ctx.fillText('Khoá', xl, isTop ? yl - 6 : yl + 11);
          }
        }

        if (y >= PAD.top - 4 && y <= PAD.top + layout.plotH + 4) {
          ctx.strokeStyle = extCol;
          ctx.globalAlpha = 0.4;
          ctx.lineWidth = 0.9;
          ctx.setLineDash([2, 3]);
          ctx.beginPath();
          ctx.moveTo(Math.min(xEndExt - 10, x), y);
          ctx.lineTo(xEndExt, y);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
          rightLabels.push({ y, text: `${tfLabel} ${key}·${pt.label} (${fmtP(pt.price)})`, color: extCol, prio: 1 });
        }
      });

      // 3. Đồng bộ đủ 6 mức Extension cho cả BTC & XAU: 0.85, 1.0, 1.272, 1.414, 1.886, 2.618
      // Các mức nhấn màu khác nổi bật: 0.85, 1.272, 1.886
      const extLevels = [
        { k: '0.85',  price: extSetup.ext085,  hi: true },
        { k: '1.0',   price: extSetup.ext1,    hi: false },
        { k: '1.272', price: extSetup.ext1272, hi: true },
        { k: '1.414 ★', price: extSetup.ext1414, hi: true, key1414: true },
        { k: '1.886', price: extSetup.ext1886, hi: false },
        { k: '2.618', price: extSetup.ext2618, hi: false }
      ].filter(lv => Number.isFinite(lv.price));

      // Tô vùng mờ giữa 0.85 và 1.272
      if (Number.isFinite(extSetup.ext085) && Number.isFinite(extSetup.ext1272)) {
        const y085 = yOf(extSetup.ext085);
        const y1272 = yOf(extSetup.ext1272);
        ctx.fillStyle = extSetup.side === 'long' ? 'rgba(13,148,136,0.07)' : 'rgba(225,29,72,0.07)';
        ctx.fillRect(xStartExt, Math.min(y085, y1272), xEndExt - xStartExt, Math.abs(y1272 - y085));
      }

      extLevels.forEach(lv => {
        const y = yOf(lv.price);
        if (y < PAD.top - 4 || y > PAD.top + layout.plotH + 4) return;
        const lineCol = lv.key1414 ? '#0284c7' : (lv.hi ? accentCol : extCol);
        ctx.strokeStyle = lineCol;
        ctx.lineWidth = lv.key1414 ? 2.0 : (lv.hi ? 1.4 : 1.0);
        ctx.setLineDash(lv.key1414 ? [] : (lv.hi ? [6, 3] : [3, 4]));
        ctx.beginPath(); ctx.moveTo(xStartExt, y); ctx.lineTo(xEndExt, y); ctx.stroke();
        ctx.setLineDash([]);
        rightLabels.push({
          y,
          text: `${tfLabel} Ext ${lv.k} (${fmtP(lv.price)})`,
          color: lineCol,
          prio: lv.hi ? 3 : 2
        });
      });

      // 4. Sắp xếp chống đè nhãn mép phải (tối thiểu cách nhau 13px) + nền pill mờ dễ đọc
      rightLabels.sort((a, b) => a.y - b.y || b.prio - a.prio);
      let lastDrawnY = -999;
      ctx.font = 'bold 8.5px monospace';
      ctx.textAlign = 'right';
      rightLabels.forEach(lb => {
        let drawY = lb.y - 3;
        if (drawY - lastDrawnY < 13) drawY = lastDrawnY + 13;
        if (drawY > PAD.top + layout.plotH + 2) return;
        lastDrawnY = drawY;
        const tw = ctx.measureText(lb.text).width;
        ctx.fillStyle = 'rgba(255,255,255,0.86)';
        ctx.fillRect(xEndExt - tw - 10, drawY - 9, tw + 6, 11.5);
        ctx.fillStyle = lb.color;
        ctx.fillText(lb.text, xEndExt - 6, drawY);
      });
      ctx.restore();
    };

    const _insp = state.fxInspectWave;
    const _inspFor = (tfK, maxB = 0) => !!(_insp && _insp.sym === state.sym && _insp.tf === tfK && (Number(_insp.maxBars) || 0) === (Number(maxB) || 0));
    if (state.indicators.fibext_m15 || _inspFor('15m', 0)) drawFibExtForTf('15m', 'M15', '#7c3aed', '#ec4899', '#f97316', { drawWaitingLabel: false });
    if (state.indicators.fibext !== false || _inspFor('1h', 0)) drawFibExtForTf('1h', 'H1', '#0d9488', '#e11d48', '#d97706', { drawWaitingLabel: true, waitYOffset: 16 });
    if (state.indicators.fibext_h4 || _inspFor('4h', 0)) drawFibExtForTf('4h', 'H4', '#0284c7', '#9333ea', '#f59e0b', { drawWaitingLabel: false });
    if (state.indicators.fibext_d1 || _inspFor('1d', 0)) drawFibExtForTf('1d', 'D1', '#0f766e', '#be123c', '#f59e0b', { drawWaitingLabel: false });
    const _swBars = Math.max(15, Math.min(300, Math.floor(Number(state.cfg?.swingFibBars) || 50)));
    if (state.indicators.fibext_swing50 || _inspFor(state.tf, _swBars)) {
      drawFibExtForTf(state.tf, `SW${_swBars} ${TF_LBL[state.tf] || state.tf.toUpperCase()}`, '#047857', '#be123c', '#7c3aed', { maxBars: _swBars, drawWaitingLabel: true, waitYOffset: 32 });
    }

    // Auto BOS / CHoCH / MSS (Trend Continuation & Reversal)
    if (state.indicators.bos) {
      const stInfo = detectStructure(arr, state.cfg?.swingLen || 5);
      for (const ev of stInfo.events) {
        if (ev.breakIdx < b.startIdx || ev.pivotIdx >= b.endIdx) continue;
        const x1 = xOf(Math.max(b.startIdx, ev.pivotIdx));
        const x2 = xOf(Math.min(b.endIdx - 1, ev.breakIdx));
        const y = yOf(ev.price);
        if (y < PAD.top - 8 || y > PAD.top + layout.plotH + 8) continue;
        const isChoch = ev.type === 'choch';
        const isInit = ev.type === 'init';
        const isAmb = ev.type === 'ambiguous';
        const col = isAmb
          ? '#64748b'
          : (isInit
              ? '#6366f1'
              : (ev.dir === 'up'
                  ? (isChoch ? '#2563eb' : '#12936d')
                  : (isChoch ? '#dc2626' : '#ea580c')));
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = isChoch ? 1.8 : 1.25;
        ctx.setLineDash(isChoch ? [5, 3] : [3, 3]);
        ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
        ctx.setLineDash([]);
        const lbl = isAmb ? 'AMB ↕' : `${ev.tag}${ev.dir === 'up' ? ' ↑' : ' ↓'}`;
        const mx = (x1 + x2) / 2;
        ctx.font = isChoch ? 'bold 9.5px sans-serif' : 'bold 8.5px sans-serif';
        const tw = ctx.measureText(lbl).width;
        const by = ev.dir === 'up' ? y - 14 : y + 3;
        ctx.fillStyle = isChoch ? col : cssVar('--bg-2');
        ctx.globalAlpha = 0.92;
        ctx.fillRect(mx - tw / 2 - 4, by, tw + 8, 12);
        ctx.globalAlpha = 1;
        if (!isChoch) {
          ctx.strokeStyle = col;
          ctx.lineWidth = 0.9;
          ctx.strokeRect(mx - tw / 2 - 4, by, tw + 8, 12);
        }
        ctx.fillStyle = isChoch ? '#fff' : col;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lbl, mx, by + 6);
        ctx.restore();
      }
    }

    // Auto Liquidity lines (EQH/EQL, PDH/PDL, Swing H/L, Asia H/L)
    if (state.indicators.liq || state.indicators.sweep) {
      const liq = detectLiquidity(arr, state.cfg?.swingLen || 5);
      if (state.indicators.liq) {
        const usedLabelYs = [];
        const drawLiq = (list, col, dash = [5, 4]) => {
          for (const item of list) {
            const y = yOf(item.price);
            if (y < PAD.top - 5 || y > PAD.top + layout.plotH + 5) continue;
            const xStart = item.idx ? xOf(Math.max(b.startIdx, item.idx)) : PAD.left;
            const isAsia = item.kind === 'ASIA_H' || item.kind === 'ASIA_L';
            const lineCol = isAsia ? 'rgba(37,99,235,0.72)' : col;
            ctx.strokeStyle = lineCol;
            ctx.setLineDash(isAsia ? [2, 3] : dash);
            ctx.lineWidth = item.kind === 'PDH' || item.kind === 'PDL' ? 1.35 : 1;
            ctx.beginPath(); ctx.moveTo(xStart, y); ctx.lineTo(PAD.left + layout.plotW, y); ctx.stroke();
            ctx.setLineDash([]);
            let ly = y - 3;
            for (const uy of usedLabelYs) {
              if (Math.abs(ly - uy) < 12) ly = uy - 12;
            }
            if (ly < PAD.top + 10) ly = y + 11;
            usedLabelYs.push(ly);
            ctx.fillStyle = lineCol;
            ctx.font = '600 9px sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(`${item.shortLbl || item.label} (${fmtP(item.price)})`, Math.max(PAD.left + 6, xStart + 4), ly);
          }
        };
        drawLiq(liq.above, 'rgba(210,63,42,0.78)');
        drawLiq(liq.below, 'rgba(18,147,109,0.78)');
      }

      // Automatic Liquidity Sweep Markers
      if (state.indicators.sweep) {
        const sw = detectLiquiditySweeps(arr, liq, 60);
        for (const s of sw.sweeps) {
          if (s.sweepIdx < b.startIdx || s.sweepIdx >= b.endIdx) continue;
          const x1 = xOf(Math.max(b.startIdx, s.levelIdx));
          const x2 = xOf(s.sweepIdx);
          const yLvl = yOf(s.levelPrice);
          const yWick = yOf(s.sweepPrice);
          const isBsl = s.dir === 'bsl';
          const col = isBsl ? '#dc2626' : '#059669';
          ctx.save();
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.1;
          ctx.setLineDash([2, 2]);
          ctx.beginPath(); ctx.moveTo(x1, yLvl); ctx.lineTo(x2, yLvl); ctx.stroke();
          ctx.setLineDash([]);
          // Marker dot/diamond at sweep wick
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(x2, isBsl ? yWick - 4 : yWick + 4, 3.2, 0, Math.PI * 2);
          ctx.fill();
          const txt = `${isBsl ? 'BSL' : 'SSL'} ${s.label.replace('Sweep ', '')}`;
          ctx.font = 'bold 8.5px sans-serif';
          const tw = ctx.measureText(txt).width;
          const by = isBsl ? yWick - 19 : yWick + 8;
          ctx.fillStyle = col;
          ctx.fillRect(x2 - tw / 2 - 3, by, tw + 6, 11);
          ctx.fillStyle = '#fff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(txt, x2, by + 5.5);
          ctx.restore();
        }
      }
    }

    // Auto Target TP1/TP2 (BSL / SSL theo khung thời gian)
    if (state.indicators.fibmtf) {
      const sigM = evaluateSignal(state.sym, state.tf);
      if (sigM) {
        const fibLines = [
          { p: sigM.tp1, lbl: `TP1 · ${sigM.tp1Label}`, col: '#10b981' },
          { p: sigM.tp2, lbl: `TP2 · ${sigM.tp2Label}`, col: '#0284c7' },
          { p: sigM.tp3, lbl: `TP3 · ${sigM.tp3Label}`, col: '#8b5cf6' }
        ];
        fibLines.forEach(fl => {
          const y = yOf(fl.p);
          if (y < PAD.top - 5 || y > PAD.top + layout.plotH + 5) return;
          ctx.strokeStyle = fl.col;
          ctx.lineWidth = 1.3;
          ctx.setLineDash([7, 4]);
          ctx.beginPath(); ctx.moveTo(PAD.left, y); ctx.lineTo(PAD.left + layout.plotW, y); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = fl.col;
          ctx.font = 'bold 9.5px sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(`${fl.lbl}: ${fmtP(fl.p)}`, PAD.left + layout.plotW - 8, y - 4);
        });
      }
    }

    // Auto Daily Bias (D-Open line + PDH/PDL note + floating Bias pill)
    if (state.indicators.dailybias) {
      const db = computeDailyBias(state.sym, arr);
      if (db) {
        if (db.dailyOpen != null) {
          const yDo = yOf(db.dailyOpen);
          if (yDo >= PAD.top - 4 && yDo <= PAD.top + layout.plotH + 4) {
            ctx.save();
            ctx.strokeStyle = '#7c3aed';
            ctx.lineWidth = 1.25;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.moveTo(PAD.left, yDo);
            ctx.lineTo(PAD.left + layout.plotW, yDo);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = '#7c3aed';
            ctx.font = 'bold 9.5px ui-monospace, monospace';
            ctx.textAlign = 'left';
            ctx.fillText(`D-Open ${fmtP(db.dailyOpen)}`, PAD.left + 8, yDo - 4);
            ctx.restore();
          }
        }
        // Compact BIAS DAILY badge inside plot top-left
        ctx.save();
        const bCol = db.bias === 'up' ? '#059669' : (db.bias === 'dn' ? '#dc2626' : '#b7861c');
        const txt = `BIAS DAILY: ${db.label} (${db.score >= 0 ? '+' : ''}${db.score}) · ${db.reasons.join(' · ') || 'Đang quét'}`;
        ctx.font = 'bold 10px sans-serif';
        const tw = Math.min(layout.plotW - 24, ctx.measureText(txt).width + 16);
        const bx = PAD.left + 8, by = PAD.top + 8;
        ctx.fillStyle = cssVar('--bg-2');
        ctx.globalAlpha = 0.92;
        ctx.fillRect(bx, by, tw, 20);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = bCol;
        ctx.lineWidth = 1.3;
        ctx.strokeRect(bx, by, tw, 20);
        ctx.fillStyle = bCol;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, bx + 8, by + 10, tw - 14);
        ctx.restore();
      }
    }

    // ATR 14 Multi-TF badge on Canvas
    if (state.indicators.atr) {
      const tfsAtr = ['15m', '1h', '4h', '1d'];
      const parts = tfsAtr.map(t => {
        const info = getAtrForTf(state.sym, t, 14);
        return `${TF_LBL[t]}: ${info.atr > 0 ? fmtP(info.atr) : '—'}`;
      });
      const txt = `ATR 14 · ${parts.join(' | ')}`;
      ctx.save();
      ctx.font = 'bold 9.5px ui-monospace, monospace';
      const tw = Math.min(layout.plotW - 20, ctx.measureText(txt).width + 14);
      const ax = PAD.left + 8;
      const ay = state.indicators.dailybias ? PAD.top + 32 : PAD.top + 8;
      ctx.fillStyle = cssVar('--bg-2');
      ctx.globalAlpha = 0.9;
      ctx.fillRect(ax, ay, tw, 18);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(ax, ay, tw, 18);
      ctx.fillStyle = '#b45309';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, ax + 7, ay + 9, tw - 12);
      ctx.restore();
    }

    // Volume histogram (Enhanced clarity: Vol MA20 + spike highlights + live readout)
    if (state.indicators.vol) {
      const volH = layout.plotH * 0.22;
      const volBaseY = PAD.top + layout.plotH;
      const volTopY = volBaseY - volH;
      // Subtle separator line above volume zone
      ctx.save();
      ctx.strokeStyle = cssVar('--line');
      ctx.lineWidth = 0.8;
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(PAD.left, volTopY); ctx.lineTo(PAD.left + layout.plotW, volTopY); ctx.stroke();
      ctx.setLineDash([]);

      // Compute Vol MA20
      const volMa = new Array(arr.length).fill(null);
      let vSum = 0;
      for (let i = 0; i < arr.length; i++) {
        vSum += arr[i].v || 0;
        if (i >= 20) vSum -= arr[i - 20].v || 0;
        if (i >= 19) volMa[i] = vSum / 20;
      }

      const vw = Math.max(2, barW * 0.86);
      for (let i = b.startIdx; i < b.endIdx; i++) {
        const c = arr[i];
        const x = xOf(i);
        const h = Math.max(1.5, ((c.v || 0) / Math.max(1, b.maxV)) * volH);
        const isUp = c.c >= c.o;
        const ma = volMa[i] || 0;
        const isSpike = ma > 0 && c.v >= ma * 1.8;
        ctx.fillStyle = isUp
          ? (isSpike ? 'rgba(18,147,109,0.78)' : 'rgba(18,147,109,0.48)')
          : (isSpike ? 'rgba(210,63,42,0.78)' : 'rgba(210,63,42,0.48)');
        ctx.fillRect(x - vw / 2, volBaseY - h, vw, h);
        if (isSpike) {
          ctx.strokeStyle = isUp ? '#0a6a4e' : '#a82c1a';
          ctx.lineWidth = 0.9;
          ctx.strokeRect(x - vw / 2, volBaseY - h, vw, h);
        }
      }

      // Draw Vol MA20 line
      ctx.strokeStyle = '#d19c22';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let vStarted = false;
      for (let i = b.startIdx; i < b.endIdx; i++) {
        if (volMa[i] == null) { vStarted = false; continue; }
        const x = xOf(i);
        const y = volBaseY - (volMa[i] / Math.max(1, b.maxV)) * volH;
        if (!vStarted) { ctx.moveTo(x, y); vStarted = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Volume readout badge
      const lastBarV = arr[Math.min(arr.length - 1, b.endIdx - 1)]?.v || 0;
      const lastMaV = volMa[Math.min(arr.length - 1, b.endIdx - 1)] || 0;
      const ratioV = lastMaV > 0 ? (lastBarV / lastMaV).toFixed(1) : '—';
      ctx.fillStyle = cssVar('--bg-2');
      ctx.globalAlpha = 0.85;
      ctx.fillRect(PAD.left + 6, volTopY + 3, 200, 14);
      ctx.globalAlpha = 1;
      ctx.fillStyle = cssVar('--text');
      ctx.font = 'bold 9.5px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`VOL ${Math.round(lastBarV).toLocaleString()} · MA20 ${Math.round(lastMaV).toLocaleString()} (${ratioV}×)`, PAD.left + 10, volTopY + 13);
      ctx.restore();
    }

    // Candles
    for (let i = b.startIdx; i < b.endIdx; i++) {
      const c = arr[i];
      const x = xOf(i);
      const isUp = c.c >= c.o;
      const col = isUp ? cUp : cDn;
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, yOf(c.h));
      ctx.lineTo(x, yOf(c.l));
      ctx.stroke();
      const yO = yOf(c.o), yC = yOf(c.c);
      const top = Math.min(yO, yC);
      const bodyH = Math.max(1.5, Math.abs(yC - yO));
      ctx.fillRect(x - barW / 2, top, barW, bodyH);
    }

    // Mô hình giá (Chart Patterns: VĐV, Cốc & Tay Cầm, 2/3 Đỉnh Đáy, Tam giác, Cái nêm)
    if (state.indicators.chartpat) {
      const pats = detectChartPatterns(arr, Math.min(5, state.cfg?.swingLen || 4));
      for (const pt of pats) {
        if (pt.endIdx < b.startIdx || pt.startIdx >= b.endIdx) continue;
        const col = pt.dir === 'bull' ? '#0891b2' : (pt.dir === 'bear' ? '#d97706' : '#6366f1');
        ctx.save();
        // Upper/Lower lines for triangle/wedge
        if (pt.upper && pt.lower) {
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(xOf(pt.upper.p1.idx), yOf(pt.upper.p1.price));
          ctx.lineTo(xOf(pt.upper.p2.idx), yOf(pt.upper.p2.price));
          ctx.moveTo(xOf(pt.lower.p1.idx), yOf(pt.lower.p1.price));
          ctx.lineTo(xOf(pt.lower.p2.idx), yOf(pt.lower.p2.price));
          ctx.stroke();
        }
        // Polyline connecting pattern pivots
        if (pt.pts && pt.pts.length >= 2) {
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.8;
          ctx.globalAlpha = 0.88;
          ctx.beginPath();
          pt.pts.forEach((p, k) => {
            const x = xOf(p.idx), y = yOf(p.price);
            if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          });
          ctx.stroke();
          ctx.globalAlpha = 1;
          pt.pts.forEach(p => {
            ctx.fillStyle = col;
            ctx.beginPath(); ctx.arc(xOf(p.idx), yOf(p.price), 2.8, 0, Math.PI * 2); ctx.fill();
          });
        }
        // Neckline dashed extension
        if (pt.neckline) {
          const x1 = xOf(pt.neckline.p1.idx), y1 = yOf(pt.neckline.p1.price);
          const x2 = xOf(pt.neckline.p2.idx), y2 = yOf(pt.neckline.p2.price);
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.25;
          ctx.setLineDash([5, 3]);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          const xExt = Math.min(PAD.left + layout.plotW, Math.max(x2, xOf(arr.length - 1)));
          const slope = (y2 - y1) / Math.max(1, x2 - x1);
          ctx.lineTo(xExt, y2 + slope * (xExt - x2));
          ctx.stroke();
          ctx.setLineDash([]);
        }
        // Pattern label badge
        if (pt.labelPt) {
          const lx = Math.max(PAD.left + 44, Math.min(PAD.left + layout.plotW - 44, xOf(pt.labelPt.idx)));
          const ly = pt.dir === 'bull' ? Math.min(PAD.top + layout.plotH - 14, yOf(pt.labelPt.price) + 18) : Math.max(PAD.top + 18, yOf(pt.labelPt.price) - 18);
          ctx.font = 'bold 9.5px sans-serif';
          const tw = ctx.measureText(pt.tag).width;
          ctx.fillStyle = col;
          ctx.fillRect(lx - tw / 2 - 5, ly - 8, tw + 10, 16);
          ctx.fillStyle = '#fff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pt.tag, lx, ly + 0.5);
        }
        ctx.restore();
      }
    }

    // Nến đảo chiều (Reversal Candles)
    if (state.indicators.reversal) {
      const usedSlots = new Map();
      const revs = detectReversalCandles(arr);
      for (const r of revs) {
        if (r.idx < b.startIdx || r.idx >= b.endIdx) continue;
        const isHigh = r.dir !== 'bull';
        const col = r.dir === 'bull' ? '#059669' : (r.dir === 'bear' ? '#e11d48' : '#7c3aed');
        const x = xOf(r.idx);
        const key = `${r.idx}_${isHigh ? 'H' : 'L'}`;
        const stack = usedSlots.get(key) || 0;
        usedSlots.set(key, stack + 1);
        const c = arr[r.idx];
        const yBase = isHigh ? yOf(c.h) - 14 - stack * 13 : yOf(c.l) + 14 + stack * 13;
        if (yBase < PAD.top + 8 || yBase > PAD.top + layout.plotH - 6) continue;
        ctx.save();
        ctx.font = 'bold 8.5px sans-serif';
        const tw = ctx.measureText(r.tag).width;
        const bw = tw + 6, bh = 11;
        ctx.fillStyle = cssVar('--bg-2');
        ctx.globalAlpha = 0.92;
        ctx.fillRect(x - bw / 2, yBase - bh / 2, bw, bh);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = col;
        ctx.lineWidth = 0.9;
        ctx.strokeRect(x - bw / 2, yBase - bh / 2, bw, bh);
        ctx.fillStyle = col;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(r.tag, x, yBase + 0.5);
        ctx.restore();
      }
    }

    // Line indicator helper
    const drawLine = (values, color, width = 1.5, dash = []) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      let started = false;
      for (let i = b.startIdx; i < b.endIdx; i++) {
        if (values[i] == null) { started = false; continue; }
        const x = xOf(i), y = yOf(values[i]);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };

    if (state.indicators.ema20) drawLine(calcEMA(arr, 20), '#2563eb', 1.4);
    if (state.indicators.ema50) drawLine(calcEMA(arr, 50), '#d19c22', 1.7);
    if (state.indicators.ema200) drawLine(calcEMA(arr, 200), '#8b5cf6', 1.8);
    if (state.indicators.vwap) drawLine(calcVWAP(arr), '#ec4899', 1.4, [4, 3]);
    if (state.indicators.bb) {
      const bb = calcBB(arr, 20, 2);
      drawLine(bb.up, 'rgba(100,116,139,0.75)', 1.1);
      drawLine(bb.mid, 'rgba(100,116,139,0.55)', 1.1, [3, 3]);
      drawLine(bb.dn, 'rgba(100,116,139,0.75)', 1.1);
    }
    if (state.indicators.supertrend) {
      const { st, dir } = calcSuperTrend(arr, 10, 3);
      for (let i = Math.max(b.startIdx + 1, 11); i < b.endIdx; i++) {
        if (st[i] == null || st[i - 1] == null) continue;
        ctx.strokeStyle = dir[i] === 1 ? cUp : cDn;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(xOf(i - 1), yOf(st[i - 1]));
        ctx.lineTo(xOf(i), yOf(st[i]));
        ctx.stroke();
      }
    }

    // Drawings
    if (!state.hideDraw) {
      const list = getDraws().slice();
      if (state.draft) list.push(state.draft);
      for (const d of list) renderDrawing(d, xOf, yOf, layout, d.id === state.selectedDrawId);
    }

    ctx.restore(); // End clip

    // Current price dashed line & label
    const last = arr[arr.length - 1];
    const yLast = yOf(last.c);
    if (yLast >= PAD.top && yLast <= PAD.top + layout.plotH) {
      const up = last.c >= last.o;
      ctx.strokeStyle = up ? cUp : cDn;
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(PAD.left, yLast); ctx.lineTo(PAD.left + layout.plotW, yLast); ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = up ? cUp : cDn;
      ctx.fillRect(PAD.left + layout.plotW + 1, yLast - 10, PAD.right - 2, 20);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(fmtP(last.c), PAD.left + layout.plotW + 5, yLast + 3.5);
      // Candle close countdown timer
      const stepMs = TF_MS[state.tf] || 3600000;
      const remSec = Math.max(0, Math.floor(((last.t + stepMs) - Date.now()) / 1000));
      const hh = Math.floor(remSec / 3600);
      const mm = Math.floor((remSec % 3600) / 60);
      const ss = remSec % 60;
      const pad2 = (n) => String(n).padStart(2, '0');
      const cdTxt = hh > 0 ? `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}` : `${pad2(mm)}:${pad2(ss)}`;
      ctx.fillStyle = 'rgba(19, 35, 42, 0.85)';
      ctx.fillRect(PAD.left + layout.plotW + 1, yLast + 10, PAD.right - 2, 14);
      ctx.fillStyle = '#f0c75e';
      ctx.font = 'bold 9.5px ui-monospace, Menlo, monospace';
      ctx.fillText(cdTxt, PAD.left + layout.plotW + 7, yLast + 20.5);
    }

    // Axis border lines
    ctx.strokeStyle = cLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD.left + layout.plotW + 0.5, PAD.top);
    ctx.lineTo(PAD.left + layout.plotW + 0.5, layout.h - PAD.bottom);
    ctx.stroke();

    // RSI subpane
    if (layout.hasRsi) {
      const rsi = calcRSI(arr, 14);
      ctx.strokeStyle = cLine;
      ctx.beginPath();
      ctx.moveTo(PAD.left, layout.rsiTop);
      ctx.lineTo(layout.w, layout.rsiTop);
      ctx.stroke();

      const yR = (v) => layout.rsiTop + 14 + (1 - v / 100) * (layout.rsiH - 22);
      ctx.strokeStyle = cGrid;
      ctx.setLineDash([3, 3]);
      [30, 50, 70].forEach(lvl => {
        ctx.beginPath(); ctx.moveTo(PAD.left, yR(lvl)); ctx.lineTo(PAD.left + layout.plotW, yR(lvl)); ctx.stroke();
      });
      ctx.setLineDash([]);
      ctx.fillStyle = cText2;
      ctx.font = '10px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('70', PAD.left + layout.plotW + 6, yR(70) + 3);
      ctx.fillText('30', PAD.left + layout.plotW + 6, yR(30) + 3);
      const lastR = rsi[rsi.length - 1];
      ctx.fillStyle = '#a855f7';
      ctx.font = 'bold 10.5px sans-serif';
      ctx.fillText(`RSI 14: ${lastR ? lastR.toFixed(1) : '--'}`, PAD.left + 8, layout.rsiTop + 11);

      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      let st = false;
      for (let i = b.startIdx; i < b.endIdx; i++) {
        if (rsi[i] == null) { st = false; continue; }
        const x = xOf(i), y = yR(rsi[i]);
        if (!st) { ctx.moveTo(x, y); st = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Crosshair
    if (state.cross && state.cross.x >= PAD.left && state.cross.x <= PAD.left + layout.plotW) {
      ctx.strokeStyle = cssVar('--line-2');
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(state.cross.x, PAD.top); ctx.lineTo(state.cross.x, layout.h - PAD.bottom); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(PAD.left, state.cross.y); ctx.lineTo(PAD.left + layout.plotW, state.cross.y); ctx.stroke();
      ctx.setLineDash([]);

      if (state.cross.y >= PAD.top && state.cross.y <= PAD.top + layout.plotH) {
        ctx.fillStyle = cText;
        ctx.fillRect(PAD.left + layout.plotW + 1, state.cross.y - 9, PAD.right - 2, 18);
        ctx.fillStyle = cBg;
        ctx.font = '10.5px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(fmtP(state.cross.price), PAD.left + layout.plotW + 5, state.cross.y + 3.5);
      }
    }

    updateHud(arr, state.cross ? state.cross.idx : arr.length - 1);
    syncCanvasSliders(arr.length);
  }

  function renderDrawing(d, xOf, yOf, layout, selected) {
    const cGold = cssVar('--gold');
    const cUp = cssVar('--up');
    const cDn = cssVar('--down');
    const col = selected ? '#f59e0b' : (d.color || cGold);

    ctx.save();
    ctx.lineWidth = selected ? 2.4 : 1.7;
    if (d.type === 'hline') {
      const y = yOf(d.p1);
      ctx.strokeStyle = col;
      ctx.beginPath(); ctx.moveTo(PAD.left, y); ctx.lineTo(PAD.left + layout.plotW, y); ctx.stroke();
      ctx.fillStyle = col;
      ctx.fillRect(PAD.left + 8, y - 16, 78, 14);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 9.5px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText((d.locked ? '🔒 ' : '') + fmtP(d.p1), PAD.left + 12, y - 6);
    } else if (d.type === 'trendline') {
      ctx.strokeStyle = col;
      ctx.beginPath();
      ctx.moveTo(xOf(d.i1), yOf(d.p1));
      ctx.lineTo(xOf(d.i2), yOf(d.p2));
      ctx.stroke();
      [ [d.i1, d.p1], [d.i2, d.p2] ].forEach(([i, p]) => {
        ctx.fillStyle = '#fff'; ctx.strokeStyle = col;
        ctx.beginPath(); ctx.arc(xOf(i), yOf(p), 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      });
    } else if (d.type === 'channel') {
      const x1 = xOf(d.i1), y1 = yOf(d.p1), x2 = xOf(d.i2), y2 = yOf(d.p2);
      const off = d.offsetPx || 44;
      ctx.fillStyle = 'rgba(37,99,235,0.08)';
      ctx.beginPath();
      ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x2, y2 + off); ctx.lineTo(x1, y1 + off);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#2563eb';
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x1, y1 + off); ctx.lineTo(x2, y2 + off); ctx.stroke();
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(x1, y1 + off / 2); ctx.lineTo(x2, y2 + off / 2); ctx.stroke();
      ctx.setLineDash([]);
    } else if (d.type === 'rect' || d.type === 'fvg') {
      const x1 = Math.min(xOf(d.i1), xOf(d.i2));
      const x2 = Math.max(xOf(d.i1), xOf(d.i2));
      const y1 = Math.min(yOf(d.p1), yOf(d.p2));
      const y2 = Math.max(yOf(d.p1), yOf(d.p2));
      ctx.fillStyle = d.type === 'fvg' ? 'rgba(14,165,233,0.16)' : 'rgba(183,134,28,0.14)';
      ctx.fillRect(x1, y1, Math.max(6, x2 - x1), Math.max(4, y2 - y1));
      ctx.strokeStyle = d.type === 'fvg' ? '#0ea5e9' : col;
      ctx.strokeRect(x1, y1, Math.max(6, x2 - x1), Math.max(4, y2 - y1));
      if (d.type === 'fvg') {
        const my = (y1 + y2) / 2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(x1, my); ctx.lineTo(Math.max(x2, x1 + 6), my); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#0ea5e9';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('FVG 50%', x1 + 4, my - 3);
      }
    } else if (d.type === 'fib') {
      const x1 = Math.min(xOf(d.i1), xOf(d.i2));
      const x2 = Math.max(xOf(d.i1), xOf(d.i2)) + 40;
      const lvls = [0, 0.382, 0.5, 0.618, 0.705, 0.786, 1];
      lvls.forEach(l => {
        const p = d.p1 + (d.p2 - d.p1) * l;
        const y = yOf(p);
        ctx.strokeStyle = l === 0.705 ? '#d19c22' : (l === 0.618 || l === 0.786 ? '#0ea5e9' : 'rgba(100,116,139,0.75)');
        ctx.lineWidth = l === 0.705 ? 1.8 : 1;
        ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
        ctx.fillStyle = l === 0.705 ? '#d19c22' : cssVar('--text-2');
        ctx.font = l === 0.705 ? 'bold 10px monospace' : '9.5px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`${l}${l === 0.705 ? ' OTE' : ''} (${fmtP(p)})`, x1 + 4, y - 2);
      });
    } else if (d.type === 'fibext') {
      const hasC = d.i3 != null && d.p3 != null;
      const xA = xOf(d.i1), yA = yOf(d.p1);
      const xB = xOf(d.i2), yB = yOf(d.p2);
      const xC = hasC ? xOf(d.i3) : xB;
      const yC = hasC ? yOf(d.p3) : yB;

      // Vẽ đường nối A -> B -> C
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(xA, yA);
      ctx.lineTo(xB, yB);
      if (hasC) ctx.lineTo(xC, yC);
      ctx.stroke();
      ctx.setLineDash([]);

      // Điểm neo A, B, C
      const anchors = [{ k: 'A', x: xA, y: yA }, { k: 'B', x: xB, y: yB }];
      if (hasC) anchors.push({ k: 'C', x: xC, y: yC });
      anchors.forEach(pt => {
        ctx.fillStyle = '#0284c7';
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 3.6, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.1; ctx.stroke();
        ctx.fillStyle = '#0284c7';
        ctx.font = 'bold 9.5px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(pt.k, pt.x, pt.y - 7);
      });

      // Kéo các mốc Fib Extension từ điểm C theo biên độ A -> B
      if (hasC) {
        const leg = Math.abs(d.p2 - d.p1);
        const sign = d.p2 >= d.p1 ? 1 : -1;
        if (leg > 0) {
          const xStart = xC;
          const xEnd = Math.min(PAD.left + layout.plotW - 4, Math.max(xStart + 90, xC + 110));
          const extLvls = [0, 0.382, 0.5, 0.618, 0.786, 0.85, 1, 1.272, 1.414, 1.618, 1.886, 2.618];
          extLvls.forEach(l => {
            const p = d.p3 + sign * leg * l;
            const y = yOf(p);
            const isStar = l === 1.414;
            const isKey = l === 0.618 || l === 0.85 || l === 1 || l === 1.618;
            ctx.strokeStyle = isStar ? '#0284c7' : (l === 0.618 ? '#a855f7' : (isKey ? '#0ea5e9' : 'rgba(100,116,139,0.65)'));
            ctx.lineWidth = isStar ? 2.0 : (isKey ? 1.2 : 0.9);
            ctx.beginPath(); ctx.moveTo(xStart, y); ctx.lineTo(xEnd, y); ctx.stroke();
            ctx.fillStyle = isStar ? '#0284c7' : (l === 0.618 ? '#a855f7' : cssVar('--text-2'));
            ctx.font = isStar ? 'bold 10px monospace' : '9px monospace';
            ctx.textAlign = 'left';
            ctx.fillText(`${l}${isStar ? ' ★' : ''} (${fmtP(p)})`, xStart + 4, y - 2);
          });
        }
      }
    } else if (d.type === 'long' || d.type === 'short') {
      const maxRight = PAD.left + layout.plotW - 6;
      const rawX1 = Math.min(xOf(d.i1), xOf(d.i2));
      const x1 = Math.max(PAD.left + 4, Math.min(rawX1, maxRight - 96));
      const w = Math.max(76, Math.min(maxRight - x1, Math.abs(xOf(d.i2) - xOf(d.i1))));
      const yE = yOf(d.entry), ySL = yOf(d.sl), yTP = yOf(d.tp);
      ctx.fillStyle = 'rgba(18,147,109,0.2)';
      ctx.fillRect(x1, Math.min(yE, yTP), w, Math.abs(yTP - yE));
      ctx.fillStyle = 'rgba(210,63,42,0.2)';
      ctx.fillRect(x1, Math.min(yE, ySL), w, Math.abs(ySL - yE));
      ctx.strokeStyle = cUp; ctx.strokeRect(x1, Math.min(yE, yTP), w, Math.abs(yTP - yE));
      ctx.strokeStyle = cDn; ctx.strokeRect(x1, Math.min(yE, ySL), w, Math.abs(ySL - yE));
      const rr = Math.abs(d.tp - d.entry) / Math.max(1e-6, Math.abs(d.entry - d.sl));
      ctx.fillStyle = cssVar('--text');
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${d.type === 'long' ? 'LONG' : 'SHORT'} · R:R ${rr.toFixed(2)}`, x1 + 5, yE - 4);
      ctx.fillStyle = cUp; ctx.fillText(`TP ${fmtP(d.tp)}`, x1 + 5, yTP + (d.type === 'long' ? 11 : -4));
      ctx.fillStyle = cDn; ctx.fillText(`SL ${fmtP(d.sl)}`, x1 + 5, ySL + (d.type === 'long' ? -4 : 11));
    } else if (d.type === 'text') {
      const x = xOf(d.i1), y = yOf(d.p1);
      ctx.font = 'bold 11.5px sans-serif';
      const tw = ctx.measureText(d.text).width;
      ctx.fillStyle = cssVar('--bg-2');
      ctx.strokeStyle = col;
      ctx.fillRect(x - 4, y - 14, tw + 10, 20);
      ctx.strokeRect(x - 4, y - 14, tw + 10, 20);
      ctx.fillStyle = cssVar('--text');
      ctx.textAlign = 'left';
      ctx.fillText(d.text, x + 1, y);
    } else if (d.type === 'ruler') {
      const x1 = xOf(d.i1), y1 = yOf(d.p1), x2 = xOf(d.i2), y2 = yOf(d.p2);
      const diff = d.p2 - d.p1;
      const pct = d.p1 ? (diff / d.p1) * 100 : 0;
      const bars = Math.abs(d.i2 - d.i1);
      const bg = diff >= 0 ? 'rgba(18,147,109,0.16)' : 'rgba(210,63,42,0.16)';
      const fg = diff >= 0 ? cUp : cDn;
      ctx.fillStyle = bg;
      ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      ctx.strokeStyle = fg;
      ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      const lbl = `${diff >= 0 ? '+' : ''}${fmtP(diff)} (${pct.toFixed(2)}%) · ${bars} nến`;
      ctx.font = 'bold 10.5px monospace';
      const tw = ctx.measureText(lbl).width;
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      ctx.fillStyle = fg;
      ctx.fillRect(mx - tw / 2 - 5, my - 9, tw + 10, 18);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, mx, my + 3.5);
    }
    ctx.restore();
  }

  function syncCanvasSliders(totalLen) {
    const rngZ = $('#rngZoom');
    const lblZ = $('#lblZoomVal');
    const rngP = $('#rngPan');
    if (!rngZ || !rngP) return;
    const maxZ = Math.max(25, totalLen);
    rngZ.max = String(maxZ);
    rngZ.value = String(Math.min(maxZ, state.viewCount));
    if (lblZ) lblZ.textContent = String(Math.min(maxZ, state.viewCount));
    const maxOff = Math.max(0, totalLen - 18);
    rngP.max = String(maxOff);
    // Slider right = newest (viewOffset<=0), Slider left = oldest (viewOffset=maxOff)
    rngP.value = String(Math.max(0, Math.min(maxOff, maxOff - Math.max(0, state.viewOffset))));
  }

  function updateHud(arr, idx) {
    const i = Math.max(0, Math.min(arr.length - 1, idx));
    const c = arr[i];
    if (!c) return;
    const _xauLbl = 'TD:XAUUSD'; // V10.0 P0: Nguồn duy nhất Twelve Data XAU/USD
    $('#hudSym').textContent = `${state.sym === 'PAXGUSDT' ? _xauLbl : symMeta().label} · ${TF_LBL[state.tf]}`;
    const chg = c.c - c.o;
    const pct = c.o ? (chg / c.o) * 100 : 0;
    const cls = chg >= 0 ? 'up' : 'down';
    $('#hudOhlc').innerHTML =
      `O <b>${fmtP(c.o)}</b> H <b>${fmtP(c.h)}</b> L <b>${fmtP(c.l)}</b> C <b class="${cls}">${fmtP(c.c)}</b> <span class="${cls}">(${chg >= 0 ? '+' : ''}${pct.toFixed(2)}%)</span>`;

    const spotNote = (state.sym === 'PAXGUSDT' && state.spotXau) ? `<span class="hud-badge">XAU Spot: <b>${fmtP(state.spotXau)}</b></span>` : '';
    const activeInds = INDICATOR_DEFS.filter(d => state.indicators[d.id]).map(d => `<span class="hud-badge" style="color:${d.color}">${d.name}</span>`).join('');
    $('#hudInd').innerHTML = spotNote + activeInds;

    // Update Data tab
    $('#dataSymTitle').textContent = `${symMeta().label} · ${TF_LBL[state.tf]}`;
    $('#dataTime').textContent = fmtTime(c.t);
    $('#dataOhlc').innerHTML = `
      <div class="kv-row"><span>Mở cửa</span><b>${fmtP(c.o)}</b></div>
      <div class="kv-row"><span>Cao nhất</span><b>${fmtP(c.h)}</b></div>
      <div class="kv-row"><span>Thấp nhất</span><b>${fmtP(c.l)}</b></div>
      <div class="kv-row"><span>Đóng cửa</span><b class="${cls}">${fmtP(c.c)}</b></div>
      <div class="kv-row"><span>Thay đổi</span><b class="${cls}">${chg >= 0 ? '+' : ''}${fmtP(chg)} (${pct.toFixed(2)}%)</b></div>
      <div class="kv-row"><span>Biên độ nến</span><b>${fmtP(c.h - c.l)}</b></div>
      <div class="kv-row"><span>Khối lượng</span><b>${Math.round(c.v).toLocaleString()}</b></div>
    `;
  }

  // ==================== SIDEBAR & UI RENDER ====================
  function syncTfButtonsUI() {
    $$('.tf-btn').forEach(b => b.classList.toggle('active', b.dataset.tf === state.tf));
    if ($('#topTfSelect')) $('#topTfSelect').value = state.tf;
    if ($('#canvasTfSelect')) $('#canvasTfSelect').value = state.tf;
  }
  function refreshUI() {
    // V12.8: Cập nhật trạng thái nút khung thời gian & mã ngay đầu hàm để không bao giờ kẹt vàng ở 1H
    if ($('#btnSymXau')) $('#btnSymXau').classList.toggle('active', state.sym === 'PAXGUSDT');
    if ($('#btnSymBtc')) $('#btnSymBtc').classList.toggle('active', state.sym === 'BTCUSDT');
    $$('[data-sympage]').forEach(b => b.classList.toggle('active', b.dataset.sympage === state.sym));
    syncTfButtonsUI();
    try { renderChart(); } catch (e) { console.error('renderChart error:', e); }
    try { renderWatchlist(); } catch (e) { console.error('renderWatchlist error:', e); }
    try { renderOteMethodCard(); } catch (e) { console.error('renderOteMethodCard error:', e); }
    try { renderSmcSpecCard(); } catch (e) { console.error('renderSmcSpecCard error:', e); }
    try { renderSignalsPanel(); } catch (e) { console.error('renderSignalsPanel error:', e); }
    try { renderFibExtLiveCard(); } catch (e) { console.error('renderFibExtLiveCard error:', e); }
    try { runAutoBots(); } catch (e) { console.error('runAutoBots error:', e); }
    try { renderPaperAllSummary(); } catch (e) { console.error('renderPaperAllSummary error:', e); }
    try { renderPaper(); } catch (e) { console.error('renderPaper error:', e); }
    try { renderAutoBots(); } catch (e) { console.error('renderAutoBots error:', e); }
    if (window.XAUPRO_MACRO?.render) try { window.XAUPRO_MACRO.render(); } catch (e) { console.error('macro render error:', e); }
    try { renderAeKeyLevelsCard(); renderStructuralPivotCard(); renderHtfFibRetraceCard(); } catch (e) { console.error('renderAe/Struct error:', e); }
    try { renderSignalHistoryCard(); } catch (e) { console.error('renderSignalHistoryCard error:', e); }
    try { saveDraws(); } catch (e) {}
    if ($('#indCount')) $('#indCount').textContent = `(${Object.values(state.indicators).filter(Boolean).length})`;
    if ($('#ptSym')) $('#ptSym').textContent = symMeta().label;
    const _curLbl = symMeta().label;
    const _isBtc = state.sym === 'BTCUSDT';
    if ($('#brandTitle')) $('#brandTitle').textContent = `${_curLbl} SMC PRO`;
    document.title = `${_curLbl} SMC PRO V13.1 — Body Confirm · Telegram 24/7`;
    if ($('#btnOpenFullSigTable')) $('#btnOpenFullSigTable').textContent = `📋 Mở bảng tín hiệu đầy đủ (${_curLbl} đa khung)`;
    if ($('#btnRefreshAllSignals')) $('#btnRefreshAllSignals').textContent = `↻ Quét lại ${_curLbl}`;
    const _exActive = state.xauFeed?.provider === 'exness';
    if ($('#connText')) {
      $('#connText').textContent = _exActive
        ? `Live · Exness (${_isBtc ? (state.xauFeed?.exness?.btcInstrument || 'BTCUSD') : (state.xauFeed?.exness?.instrument || 'XAUUSD')})`
        : (_isBtc ? 'Live · Binance' : `Live · ${state.xauActiveSource || 'Twelve Data XAU/USD'}`);
    }
    if ($('#dataFeedCardTitle')) $('#dataFeedCardTitle').textContent = _exActive ? `Nguồn giá ${_curLbl} (Exness Live)` : (_isBtc ? 'Nguồn nến BTC/USDT (Binance)' : 'Nguồn nến XAUUSD (Canvas)');
    if ($('#xauFeedStatus')) {
      if (_isBtc) $('#xauFeedStatus').textContent = 'Binance · BTCUSDT';
      else if (typeof updateXauFeedStatus === 'function') updateXauFeedStatus();
    }
  }


  // ==================== PHƯƠNG PHÁP GIAO DỊCH OTE 0.705 (TAB DANH SÁCH) ====================
  const OTE_METHOD_STORAGE_KEY = 't49_ote_method_v1';

  function _oteTodayKeyVn() {
    try {
      const d = new Date(Date.now() + 7 * 3600 * 1000);
      return d.toISOString().slice(0, 10);
    } catch (_) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function _oteLoadState() {
    const today = _oteTodayKeyVn();
    const def = { capital: 10000, date: today, dailyPnlPct: 0, tradesToday: 0, usedWaves: {} };
    try {
      const raw = JSON.parse(localStorage.getItem(OTE_METHOD_STORAGE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return def;
      if (raw.date !== today) {
        return {
          capital: (Number(raw.capital) > 0) ? Number(raw.capital) : 10000,
          date: today,
          dailyPnlPct: 0,
          tradesToday: 0,
          usedWaves: {}
        };
      }
      return {
        capital: (Number(raw.capital) > 0) ? Number(raw.capital) : 10000,
        date: today,
        dailyPnlPct: Number.isFinite(Number(raw.dailyPnlPct)) ? Number(raw.dailyPnlPct) : 0,
        tradesToday: Math.max(0, Math.floor(Number(raw.tradesToday) || 0)),
        usedWaves: (raw.usedWaves && typeof raw.usedWaves === 'object') ? raw.usedWaves : {}
      };
    } catch (_) {
      return def;
    }
  }

  function _oteSaveState(st) {
    try { localStorage.setItem(OTE_METHOD_STORAGE_KEY, JSON.stringify(st)); } catch (_) {}
  }

  function _oteFindM15Wave(sym, targetSide, m15Closed, livePrice) {
    // 1) Try existing locked Fib Ext wave on M15 first
    try {
      const ev = _fibExtEvalFrame({ tf: '15m', label: 'M15', indKey: 'fibext_m15' }, livePrice);
      const ext = ev && ev.ext;
      if (ext && ext.A && ext.B && ext.side === targetSide) {
        const aP = Number(ext.A.price);
        const bP = Number(ext.B.price);
        const leg = Math.abs(bP - aP);
        if (leg > 0) {
          const cP = (ext.C && Number.isFinite(Number(ext.C.price))) ? Number(ext.C.price) : (Number.isFinite(Number(ext.anchorC)) ? Number(ext.anchorC) : NaN);
          const ext085P = Number.isFinite(Number(ext.ext085)) ? Number(ext.ext085) : NaN;
          const wKey = `${sym}|${targetSide}|${ext.A.t || 0}|${ext.B.t || 0}|${ext.C?.t || 0}`;
          return {
            source: 'Fib Ext M15',
            side: targetSide,
            aPrice: aP,
            bPrice: bP,
            cPrice: cP,
            ext085: ext085P,
            aTime: ext.A.t || 0,
            bTime: ext.B.t || 0,
            cTime: ext.C?.t || 0,
            leg,
            waveKey: wKey
          };
        }
      }
    } catch (_) {}

    // 2) Fallback: latest closed M15 impulse leg (last 60 closed bars) matching direction
    if (!m15Closed || m15Closed.length < 20) return null;
    const win = m15Closed.slice(-60);
    let hiIdx = 0, loIdx = 0;
    for (let i = 1; i < win.length; i++) {
      if (win[i].h > win[hiIdx].h) hiIdx = i;
      if (win[i].l < win[loIdx].l) loIdx = i;
    }
    if (targetSide === 'long' && loIdx < hiIdx) {
      const aP = win[loIdx].l;
      const bP = win[hiIdx].h;
      const leg = bP - aP;
      if (leg > 0) {
        let cLow = win[hiIdx].l, cT = win[hiIdx].t || 0;
        for (let k = hiIdx + 1; k < win.length; k++) {
          if (win[k].l < cLow) { cLow = win[k].l; cT = win[k].t || 0; }
        }
        if (hiIdx === win.length - 1) cLow = bP - 0.705 * leg;
        return {
          source: 'Swing M15 (60 nến)',
          side: 'long',
          aPrice: aP,
          bPrice: bP,
          cPrice: cLow,
          ext085: cLow + 0.85 * leg,
          aTime: win[loIdx].t || 0,
          bTime: win[hiIdx].t || 0,
          cTime: cT,
          leg,
          waveKey: `${sym}|long|${win[loIdx].t || 0}|${win[hiIdx].t || 0}`
        };
      }
    }
    if (targetSide === 'short' && hiIdx < loIdx) {
      const aP = win[hiIdx].h;
      const bP = win[loIdx].l;
      const leg = aP - bP;
      if (leg > 0) {
        let cHigh = win[loIdx].h, cT = win[loIdx].t || 0;
        for (let k = loIdx + 1; k < win.length; k++) {
          if (win[k].h > cHigh) { cHigh = win[k].h; cT = win[k].t || 0; }
        }
        if (loIdx === win.length - 1) cHigh = bP + 0.705 * leg;
        return {
          source: 'Swing M15 (60 nến)',
          side: 'short',
          aPrice: aP,
          bPrice: bP,
          cPrice: cHigh,
          ext085: cHigh - 0.85 * leg,
          aTime: win[hiIdx].t || 0,
          bTime: win[loIdx].t || 0,
          cTime: cT,
          leg,
          waveKey: `${sym}|short|${win[hiIdx].t || 0}|${win[loIdx].t || 0}`
        };
      }
    }
    return null;
  }

  function renderOteMethodCard() {
    const host = $('#oteMethodBody');
    const badge = $('#oteMethodBadge');
    if (!host || !badge) return;

    const sym = state.sym;
    const lbl = symMeta(sym).label;
    const nowRef = Date.now();
    const h4Closed = getClosedCandles(state.candles[keyOf(sym, '4h')] || [], '4h', nowRef);
    const h1Closed = getClosedCandles(state.candles[keyOf(sym, '1h')] || [], '1h', nowRef);
    const m15Closed = getClosedCandles(state.candles[keyOf(sym, '15m')] || [], '15m', nowRef);
    const livePrice = state.ticker[sym]?.price || (m15Closed.length ? m15Closed[m15Closed.length - 1].c : NaN);

    const h4Bias = h4Closed.length >= 20 ? getBias(h4Closed) : 'flat';
    const h1Bias = h1Closed.length >= 20 ? getBias(h1Closed) : 'flat';
    const dirTxt = (b) => b === 'up' ? '▲ TĂNG' : (b === 'dn' ? '▼ GIẢM' : '→ NGANG');
    const dirCls = (b) => b === 'up' ? 'up' : (b === 'dn' ? 'down' : '');

    const sameDir = (h4Bias === 'up' && h1Bias === 'up') || (h4Bias === 'dn' && h1Bias === 'dn');
    const targetSide = sameDir ? (h4Bias === 'up' ? 'long' : 'short') : null;

    const atrArr = calcATR(m15Closed, 14);
    const atrM15 = atrArr.length ? Number(atrArr[atrArr.length - 1]) : NaN;
    const minSlReq = Number.isFinite(atrM15) && atrM15 > 0 ? atrM15 * 0.8 : NaN;

    const st = _oteLoadState();
    const riskPct = 0.25;
    const maxDailyLossPct = 1.0;
    const riskUsd = st.capital * (riskPct / 100);
    const dailyLocked = st.dailyPnlPct <= -maxDailyLossPct + 1e-9;

    const wave = targetSide ? _oteFindM15Wave(sym, targetSide, m15Closed, livePrice) : null;
    const waveUsed = !!(wave && st.usedWaves[wave.waveKey]);

    let entry = NaN, sl = NaN, tp = NaN, cAnchor = NaN, slDist = NaN, tpDist = NaN, rr = NaN, slAtrRatio = NaN, slOk = false, lotEst = NaN;
    if (wave) {
      if (wave.side === 'long') {
        entry = wave.bPrice - 0.705 * wave.leg;
        sl = wave.bPrice - 0.79 * wave.leg;
        cAnchor = Number.isFinite(wave.cPrice) ? wave.cPrice : entry;
        tp = Number.isFinite(wave.ext085) ? wave.ext085 : (cAnchor + 0.85 * wave.leg);
      } else {
        entry = wave.bPrice + 0.705 * wave.leg;
        sl = wave.bPrice + 0.79 * wave.leg;
        cAnchor = Number.isFinite(wave.cPrice) ? wave.cPrice : entry;
        tp = Number.isFinite(wave.ext085) ? wave.ext085 : (cAnchor - 0.85 * wave.leg);
      }
      slDist = Math.abs(entry - sl);
      tpDist = Math.abs(tp - entry);
      rr = slDist > 0 ? tpDist / slDist : NaN;
      slAtrRatio = (Number.isFinite(atrM15) && atrM15 > 0) ? (slDist / atrM15) : NaN;
      slOk = Number.isFinite(minSlReq) ? (slDist >= minSlReq) : false;
      if (slDist > 0) {
        lotEst = sym === 'PAXGUSDT' ? (riskUsd / (slDist * 100)) : (riskUsd / slDist);
      }
    }

    // Overall status badge
    let statusCls = 'low', statusTxt = 'NGHỈ (NGƯỢC PHA)', verdictCls = 'ote-warn', verdictMsg = 'H4 và H1 chưa cùng chiều — đứng ngoài chờ đồng thuận.';
    if (dailyLocked) {
      statusCls = 'low';
      statusTxt = 'NGHỈ HÔM NAY (-1%)';
      verdictCls = 'ote-stop';
      verdictMsg = `Đã chạm giới hạn lỗ ${st.dailyPnlPct.toFixed(2)}% trong ngày — ngừng giao dịch đến ngày mai.`;
    } else if (!sameDir) {
      statusCls = 'mid';
      statusTxt = 'NGHỈ (NGƯỢC PHA)';
      verdictCls = 'ote-warn';
      verdictMsg = 'H4 và H1 không cùng chiều (hoặc đi ngang) — nghỉ theo nguyên tắc.';
    } else if (!wave) {
      statusCls = 'mid';
      statusTxt = `${targetSide === 'long' ? 'BUY' : 'SELL'} · CHỜ SÓNG`;
      verdictCls = 'ote-warn';
      verdictMsg = `H4 & H1 đồng thuận ${targetSide === 'long' ? 'TĂNG' : 'GIẢM'} — chưa có sóng M15 rõ ràng cùng chiều.`;
    } else if (waveUsed) {
      statusCls = 'mid';
      statusTxt = 'ĐÃ VÀO SÓNG NÀY';
      verdictCls = 'ote-warn';
      verdictMsg = 'Giới hạn mỗi sóng 1 lệnh — đã đánh dấu dùng sóng M15 hiện tại.';
    } else if (!slOk) {
      statusCls = 'low';
      statusTxt = 'BỎ LỆNH (SL NGẮN)';
      verdictCls = 'ote-stop';
      verdictMsg = `Khoảng SL (${fmtP(slDist, sym)}) nhỏ hơn 0,8 × ATR M15 (${fmtP(minSlReq, sym)}) — bỏ lệnh.`;
    } else {
      statusCls = 'high';
      statusTxt = `HỢP LỆ · ${targetSide === 'long' ? 'BUY LIMIT' : 'SELL LIMIT'}`;
      verdictCls = 'ote-ok';
      verdictMsg = `Đặt ${targetSide === 'long' ? 'BUY LIMIT' : 'SELL LIMIT'} tại Fib 0.705 (${fmtP(entry, sym)}), SL ${fmtP(sl, sym)}, TP ${fmtP(tp, sym)}.`;
    }

    badge.className = `acc-pill ${statusCls}`;
    badge.style.fontSize = '9px';
    badge.textContent = statusTxt;

    const pnlCol = st.dailyPnlPct > 0 ? 'var(--up)' : (st.dailyPnlPct < 0 ? 'var(--down)' : 'var(--text-2)');
    const lotLabel = sym === 'PAXGUSDT'
      ? (Number.isFinite(lotEst) ? `${lotEst.toFixed(2)} lot` : '—')
      : (Number.isFinite(lotEst) ? `${lotEst.toFixed(4)} BTC` : '—');
    const tpPnlPct = (Number.isFinite(rr) && rr > 0) ? +(riskPct * rr).toFixed(2) : 0.25;

    host.innerHTML = `
      <div class="ote-verdict ${verdictCls}">${verdictMsg}</div>
      <div class="ote-grid">
        <div class="ote-cell">
          <div class="ote-lbl">H4 (nến đóng)</div>
          <div class="ote-val ${dirCls(h4Bias)}">${dirTxt(h4Bias)}</div>
        </div>
        <div class="ote-cell">
          <div class="ote-lbl">H1 (nến đóng)</div>
          <div class="ote-val ${dirCls(h1Bias)}">${dirTxt(h1Bias)}</div>
        </div>
        <div class="ote-cell">
          <div class="ote-lbl">Entry Limit (0.705)</div>
          <div class="ote-val mono">${Number.isFinite(entry) ? fmtP(entry, sym) : '—'}</div>
        </div>
        <div class="ote-cell">
          <div class="ote-lbl">SL (Fib 0.79)</div>
          <div class="ote-val mono down">${Number.isFinite(sl) ? fmtP(sl, sym) : '—'}</div>
        </div>
        <div class="ote-cell">
          <div class="ote-lbl">TP (0.85 từ C)</div>
          <div class="ote-val mono up">${Number.isFinite(tp) ? fmtP(tp, sym) : '—'}</div>
        </div>
        <div class="ote-cell">
          <div class="ote-lbl">SL / ATR M15</div>
          <div class="ote-val mono ${slOk ? 'up' : 'down'}">${Number.isFinite(slAtrRatio) ? `${slAtrRatio.toFixed(2)}× (${slOk ? 'ĐẠT' : '<0.8'})` : '—'}</div>
        </div>
      </div>

      <div class="ote-meta">
        <span><b>${lbl}</b> · ATR(14) M15: <b class="mono">${Number.isFinite(atrM15) ? fmtP(atrM15, sym) : '—'}</b> · Ngưỡng 0,8×ATR: <b class="mono">${Number.isFinite(minSlReq) ? fmtP(minSlReq, sym) : '—'}</b></span>
        ${wave ? `<span>Sóng: <b>${wave.source}</b> (${fmtP(wave.aPrice, sym)} → ${fmtP(wave.bPrice, sym)} → C:${fmtP(cAnchor, sym)}) · R:R <b class="mono">${Number.isFinite(rr) ? rr.toFixed(1) + 'R' : '—'}</b></span>` : ''}
      </div>

      <div class="ote-risk-box">
        <div class="ote-risk-row">
          <label for="oteCapInput">Vốn ($)</label>
          <input id="oteCapInput" type="number" min="100" step="100" value="${st.capital}" class="ote-cap-input" />
          <span class="ote-risk-stat">0,25% = <b class="mono">$${riskUsd.toFixed(2)}</b> · Ước tính: <b class="mono">${lotLabel}</b></span>
        </div>
        <div class="ote-risk-row" style="margin-top:6px;justify-content:space-between">
          <span>Hôm nay (${st.date}): <b class="mono" style="color:${pnlCol}">${st.dailyPnlPct >= 0 ? '+' : ''}${st.dailyPnlPct.toFixed(2)}%</b> / -1,00% (${st.tradesToday} lệnh)</span>
        </div>
        <div class="ote-btn-row">
          ${wave ? `<button type="button" class="btn-sec ote-act-btn" id="oteBtnMarkWave" ${waveUsed || dailyLocked ? 'disabled' : ''}>${waveUsed ? '✓ Đã dùng sóng' : '📌 Đánh dấu vào sóng'}</button>` : ''}
          <button type="button" class="btn-sec ote-act-btn" id="oteBtnWin" ${dailyLocked ? 'disabled' : ''}>+TP (${tpPnlPct}%)</button>
          <button type="button" class="btn-sec ote-act-btn" id="oteBtnLoss" ${dailyLocked ? 'disabled' : ''}>-SL (0,25%)</button>
          <button type="button" class="btn-sec ote-act-btn" id="oteBtnReset">Reset ngày</button>
        </div>
      </div>

      <ul class="ote-rules">
        <li><b>Hướng:</b> H4 và H1 cùng chiều, ngược nhau thì nghỉ.</li>
        <li><b>Entry:</b> Đặt limit tại 0.705 trên M15, đúng hướng đó.</li>
        <li><b>SL:</b> Fib 0.79, bỏ lệnh nếu SL dưới 0,8 ATR M15.</li>
        <li><b>TP:</b> Chốt ở 0.85 mở rộng từ điểm C.</li>
        <li><b>Giới hạn:</b> Mỗi sóng 1 lệnh, rủi ro 0,25% vốn, lỗ 1% nghỉ trong ngày.</li>
      </ul>
    `;

    const capEl = $('#oteCapInput');
    if (capEl) {
      capEl.addEventListener('change', () => {
        const v = Number(capEl.value);
        if (Number.isFinite(v) && v >= 100) {
          const cur = _oteLoadState();
          cur.capital = v;
          _oteSaveState(cur);
          renderOteMethodCard();
        }
      });
    }
    const markBtn = $('#oteBtnMarkWave');
    if (markBtn && wave) {
      markBtn.addEventListener('click', () => {
        const cur = _oteLoadState();
        cur.usedWaves[wave.waveKey] = Date.now();
        _oteSaveState(cur);
        renderOteMethodCard();
      });
    }
    const winBtn = $('#oteBtnWin');
    if (winBtn) {
      winBtn.addEventListener('click', () => {
        const cur = _oteLoadState();
        cur.dailyPnlPct = +(cur.dailyPnlPct + tpPnlPct).toFixed(2);
        cur.tradesToday += 1;
        if (wave) cur.usedWaves[wave.waveKey] = Date.now();
        _oteSaveState(cur);
        renderOteMethodCard();
      });
    }
    const lossBtn = $('#oteBtnLoss');
    if (lossBtn) {
      lossBtn.addEventListener('click', () => {
        const cur = _oteLoadState();
        cur.dailyPnlPct = +(cur.dailyPnlPct - riskPct).toFixed(2);
        cur.tradesToday += 1;
        if (wave) cur.usedWaves[wave.waveKey] = Date.now();
        _oteSaveState(cur);
        renderOteMethodCard();
      });
    }
    const resetBtn = $('#oteBtnReset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        const cur = _oteLoadState();
        cur.dailyPnlPct = 0;
        cur.tradesToday = 0;
        cur.usedWaves = {};
        _oteSaveState(cur);
        renderOteMethodCard();
      });
    }
  }


  // ==================== CHIẾN LƯỢC SMC SPEC v1.0 (MÁY KIỂM TRA — XAUUSD) ====================
  const SMC_SPEC_STORAGE_KEY = 't49_smc_spec_v1';

  function _smcSpecTodayKeyUtc() {
    try { return new Date().toISOString().slice(0, 10); } catch (_) { return '1970-01-01'; }
  }

  function _smcSpecLoadCfg() {
    const today = _smcSpecTodayKeyUtc();
    const def = {
      equity: 10000,
      dayStartEquity: 10000,
      date: today,
      realizedLossPct: 0,
      unrealizedLossPct: 0,
      openRiskPct: 0,
      lotStep: 0.01,
      minLot: 0.01,
      valuePerUnitPerLot: 100, // XAUUSD standard CFD: 1 lot = 100 oz
      estCostPerLot: 7,
      tickSize: 0.01
    };
    try {
      const raw = JSON.parse(localStorage.getItem(SMC_SPEC_STORAGE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return def;
      const merged = { ...def, ...raw };
      if (merged.date !== today) {
        merged.date = today;
        merged.dayStartEquity = merged.equity;
        merged.realizedLossPct = 0;
        merged.unrealizedLossPct = 0;
      }
      return merged;
    } catch (_) {
      return def;
    }
  }

  function _smcSpecSaveCfg(cfg) {
    try { localStorage.setItem(SMC_SPEC_STORAGE_KEY, JSON.stringify(cfg)); } catch (_) {}
  }

  function _smcSpecValidateBars(bars) {
    if (!Array.isArray(bars) || bars.length < 16) return { ok: false, reason: 'NO_DATA', detail: 'Thiếu dữ liệu nến đóng (<16 nến).' };
    let prevT = -Infinity;
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      if (!b || !Number.isFinite(b.t) || !Number.isFinite(b.o) || !Number.isFinite(b.h) || !Number.isFinite(b.l) || !Number.isFinite(b.c)) {
        return { ok: false, reason: 'NO_DATA', detail: `OHLC bất hợp lệ tại nến ${i}.` };
      }
      if (b.t <= prevT) return { ok: false, reason: 'NO_DATA', detail: 'Timestamp trùng hoặc không tăng dần.' };
      if (b.h < Math.max(b.o, b.c) || b.l > Math.min(b.o, b.c) || b.h < b.l) {
        return { ok: false, reason: 'NO_DATA', detail: `Giá High/Low bất hợp lệ tại nến ${i}.` };
      }
      prevT = b.t;
    }
    return { ok: true };
  }

  function _smcSpecEma(values, period) {
    const out = new Array(values.length).fill(null);
    if (values.length < period) return out;
    let sum = 0;
    for (let i = 0; i < period; i++) sum += values[i];
    out[period - 1] = sum / period;
    const k = 2 / (period + 1);
    for (let i = period; i < values.length; i++) {
      out[i] = values[i] * k + out[i - 1] * (1 - k);
    }
    return out;
  }

  // Confirmed symmetric pivots L=2, R=2 (strict inequality, known at bar i+2 close)
  function _smcSpecPivots(bars) {
    const highs = [];
    const lows = [];
    for (let i = 2; i < bars.length - 2; i++) {
      const h = bars[i].h;
      const l = bars[i].l;
      if (h > bars[i - 1].h && h > bars[i - 2].h && h > bars[i + 1].h && h > bars[i + 2].h) {
        highs.push({ idx: i, confirmIdx: i + 2, t: bars[i].t, confirmT: bars[i + 2].t, price: h, broken: false });
      }
      if (l < bars[i - 1].l && l < bars[i - 2].l && l < bars[i + 1].l && l < bars[i + 2].l) {
        lows.push({ idx: i, confirmIdx: i + 2, t: bars[i].t, confirmT: bars[i + 2].t, price: l, broken: false });
      }
    }
    return { highs, lows };
  }

  // Section 2.2: Structure BOS / CHoCH / MSS (close >= 0.05 * ATR(14) beyond confirmed unbroken pivot)
  function _smcSpecStructure(bars, atrArr) {
    const piv = _smcSpecPivots(bars);
    let lastHigh = null;
    let lastLow = null;
    let hPtr = 0, lPtr = 0;
    let lastBullIdx = -1, lastBearIdx = -1;
    let stateStr = 'NEUTRAL';
    const events = [];
    const unbrokenHighs = [];
    const unbrokenLows = [];

    for (let i = 0; i < bars.length; i++) {
      while (hPtr < piv.highs.length && piv.highs[hPtr].confirmIdx <= i) {
        const p = piv.highs[hPtr++];
        lastHigh = p;
        unbrokenHighs.push(p);
      }
      while (lPtr < piv.lows.length && piv.lows[lPtr].confirmIdx <= i) {
        const p = piv.lows[lPtr++];
        lastLow = p;
        unbrokenLows.push(p);
      }
      const atr = atrArr[i];
      if (!Number.isFinite(atr) || atr <= 0) continue;
      const thr = 0.05 * atr;
      const c = bars[i].c;

      if (lastHigh && !lastHigh.broken && c > lastHigh.price + thr) {
        lastHigh.broken = true;
        const isMss = stateStr === 'BEAR';
        events.push({ idx: i, t: bars[i].t, dir: 'BULL', tag: isMss ? 'MSS' : 'BOS', refPrice: lastHigh.price, close: c });
        lastBullIdx = i;
        stateStr = 'BULL';
      }
      if (lastLow && !lastLow.broken && c < lastLow.price - thr) {
        lastLow.broken = true;
        const isMss = stateStr === 'BULL';
        events.push({ idx: i, t: bars[i].t, dir: 'BEAR', tag: isMss ? 'MSS' : 'BOS', refPrice: lastLow.price, close: c });
        lastBearIdx = i;
        stateStr = 'BEAR';
      }
    }
    const activeHighs = unbrokenHighs.filter(p => !p.broken);
    const activeLows = unbrokenLows.filter(p => !p.broken);
    return {
      state: stateStr,
      events,
      lastEvent: events.length ? events[events.length - 1] : null,
      lastBullIdx,
      lastBearIdx,
      activeHighs,
      activeLows,
      allHighs: piv.highs,
      allLows: piv.lows
    };
  }

  // Section 4: Liquidity clusters (2 latest unbroken confirmed pivots within 0.10 * ATR)
  function _smcSpecFindClusters(pivots, atr, kind, beforeIdx = Infinity) {
    const valid = pivots.filter(p => !p.broken && p.confirmIdx < beforeIdx);
    const clusters = [];
    for (let i = valid.length - 1; i >= 1; i--) {
      for (let j = i - 1; j >= Math.max(0, i - 6); j--) {
        const p1 = valid[j];
        const p2 = valid[i];
        if (Math.abs(p1.price - p2.price) <= 0.10 * atr) {
          clusters.push({
            kind,
            p1, p2,
            lo: Math.min(p1.price, p2.price),
            hi: Math.max(p1.price, p2.price),
            center: (p1.price + p2.price) / 2,
            confirmIdx: Math.max(p1.confirmIdx, p2.confirmIdx),
            consumed: false
          });
        }
      }
    }
    return clusters;
  }

  // Full Spec v1.0 evaluator (returns state machine + first priority rejection code)
  function evaluateSmcSpecV1(sym = state.sym, cfgOverride = null, overrideBars = null) {
    const cfg = cfgOverride || _smcSpecLoadCfg();
    const tick = Number(cfg.tickSize) > 0 ? Number(cfg.tickSize) : (sym === 'PAXGUSDT' ? 0.01 : 0.1);
    const nowRef = overrideBars?.nowTs || Date.now();
    const h4 = overrideBars ? overrideBars.h4 : getClosedCandles(state.candles[keyOf(sym, '4h')] || [], '4h', nowRef);
    const h1 = overrideBars ? overrideBars.h1 : getClosedCandles(state.candles[keyOf(sym, '1h')] || [], '1h', nowRef);
    const m15 = overrideBars ? overrideBars.m15 : getClosedCandles(state.candles[keyOf(sym, '15m')] || [], '15m', nowRef);

    // 1. Validate data & ATR Wilder(14)
    const vH4 = _smcSpecValidateBars(h4);
    const vH1 = _smcSpecValidateBars(h1);
    const vM15 = _smcSpecValidateBars(m15);
    if (!vH4.ok || !vH1.ok || !vM15.ok || h4.length < 52) {
      return {
        fsm: 'NO_DATA',
        reason: 'NO_DATA',
        detail: !vH4.ok ? `H4: ${vH4.detail}` : (!vH1.ok ? `H1: ${vH1.detail}` : (!vM15.ok ? `M15: ${vM15.detail}` : 'H4 chưa đủ 52 nến đóng để tính EMA(50).')),
        checks: [{ ok: false, label: 'Dữ liệu đóng H4/H1/M15 & ATR(14)', detail: 'NO_DATA' }]
      };
    }

    const atrH4 = calcATR(h4, 14);
    const atrH1 = calcATR(h1, 14);
    const atrM15 = calcATR(m15, 14);
    const curAtrM15 = atrM15[atrM15.length - 1];
    const curAtrH1 = atrH1[atrH1.length - 1];
    if (!Number.isFinite(curAtrM15) || curAtrM15 <= 0 || !Number.isFinite(curAtrH1) || curAtrH1 <= 0) {
      return { fsm: 'NO_DATA', reason: 'NO_DATA', detail: 'ATR Wilder(14) chưa đủ dữ liệu.', checks: [] };
    }

    // 2. Structure & MTF Bias (Sections 2 & 3)
    const stH4 = _smcSpecStructure(h4, atrH4);
    const stH1 = _smcSpecStructure(h1, atrH1);
    const stM15 = _smcSpecStructure(m15, atrM15);
    const ema50H4 = _smcSpecEma(h4.map(b => b.c), 50);
    const lastEma50 = ema50H4[ema50H4.length - 1];
    const lastH4Close = h4[h4.length - 1].c;

    const h4Bias = (stH4.state === 'BULL' && lastH4Close > lastEma50) ? 'LONG'
      : ((stH4.state === 'BEAR' && lastH4Close < lastEma50) ? 'SHORT' : 'NEUTRAL');
    const h1Bias = stH1.state === 'BULL' ? 'LONG' : (stH1.state === 'BEAR' ? 'SHORT' : 'NEUTRAL');
    const aligned = (h4Bias === 'LONG' && h1Bias === 'LONG') || (h4Bias === 'SHORT' && h1Bias === 'SHORT');
    const dir = aligned ? h4Bias : null;

    const checks = [
      { ok: true, label: 'Dữ liệu đóng & ATR(14)', detail: `ATR M15: ${fmtP(curAtrM15, sym)}` },
      { ok: aligned, label: 'Bias H4 + H1 đồng thuận', detail: `H4=${h4Bias} (EMA50 ${lastH4Close > lastEma50 ? 'trên' : 'dưới'}) · H1=${h1Bias}` }
    ];

    if (!aligned) {
      return {
        fsm: 'WAIT_BIAS', reason: 'HTF_NOT_ALIGNED', dir: null, h4Bias, h1Bias, curAtrM15, curAtrH1,
        stH4, stH1, stM15, lastEma50,
        detail: `H4=${h4Bias} · H1=${h1Bias} — không đồng thuận, đứng ngoài.`,
        checks
      };
    }

    // 3. Liquidity cluster & Sweep on M15 (Section 4)
    const isShort = dir === 'SHORT';
    const lookbackStart = Math.max(20, m15.length - 36);
    const bslClusters = _smcSpecFindClusters(stM15.allHighs, curAtrM15, 'BSL');
    const sslClusters = _smcSpecFindClusters(stM15.allLows, curAtrM15, 'SSL');
    const targetClusters = isShort ? bslClusters : sslClusters;

    let sweepEvt = null;
    if (targetClusters.length > 0) {
      // Find latest unconsumed sweep within last 16 closed bars
      for (let i = m15.length - 1; i >= lookbackStart; i--) {
        const b = m15[i];
        const cl = targetClusters.find(c => !c.consumed && c.confirmIdx < i);
        if (!cl) continue;
        if (isShort && b.h >= cl.hi + tick && b.c < cl.center) {
          cl.consumed = true;
          sweepEvt = { idx: i, t: b.t, extreme: b.h, cluster: cl, kind: 'BSL' };
          break;
        }
        if (!isShort && b.l <= cl.lo - tick && b.c > cl.center) {
          cl.consumed = true;
          sweepEvt = { idx: i, t: b.t, extreme: b.l, cluster: cl, kind: 'SSL' };
          break;
        }
      }
    }

    checks.push({ ok: targetClusters.length > 0, label: isShort ? 'Cụm thanh khoản BSL (≤0.10 ATR)' : 'Cụm thanh khoản SSL (≤0.10 ATR)', detail: `${targetClusters.length} cụm` });
    if (targetClusters.length === 0) {
      return {
        fsm: 'WAIT_SWEEP', reason: 'NO_LIQUIDITY_CLUSTER', dir, h4Bias, h1Bias, curAtrM15, curAtrH1,
        stH4, stH1, stM15, lastEma50,
        detail: `Không có cặp pivot M15 nào tạo vùng ${isShort ? 'BSL' : 'SSL'} (≤0.10×ATR).`,
        checks
      };
    }

    checks.push({ ok: !!sweepEvt, label: isShort ? 'Sweep BSL trên M15 đóng' : 'Sweep SSL trên M15 đóng', detail: sweepEvt ? `Mốc ${fmtP(sweepEvt.extreme, sym)}` : 'Chưa quét' });
    if (!sweepEvt) {
      return {
        fsm: 'WAIT_SWEEP', reason: 'NO_SWEEP', dir, h4Bias, h1Bias, curAtrM15, curAtrH1,
        stH4, stH1, stM15, lastEma50,
        detail: `Đã có ${targetClusters.length} cụm ${isShort ? 'BSL' : 'SSL'} — chờ nến M15 quét và đóng lại qua trung tâm vùng.`,
        checks
      };
    }

    // 4. Displacement + MSS within 4 M15 bars after sweep (Section 5)
    const maxDispIdx = Math.min(m15.length - 1, sweepEvt.idx + 4);
    let dispEvt = null;
    let mssEvt = null;
    for (let i = sweepEvt.idx; i <= maxDispIdx; i++) {
      const b = m15[i];
      const atrPrev = atrM15[i - 1] || curAtrM15;
      const body = Math.abs(b.c - b.o);
      const rng = Math.max(1e-9, b.h - b.l);
      const dirOk = isShort ? (b.c < b.o) : (b.c > b.o);
      const bodyOk = body >= 1.0 * atrPrev && (body / rng) >= 0.60;
      const hasStructBreak = stM15.events.some(e => e.idx === i && e.dir === (isShort ? 'BEAR' : 'BULL'));
      if (hasStructBreak && !mssEvt) mssEvt = { idx: i, t: b.t, close: b.c };
      if (dirOk && bodyOk && hasStructBreak) {
        dispEvt = { idx: i, t: b.t, high: b.h, low: b.l, close: b.c, bodyRatio: body / rng, atrPrev };
        mssEvt = { idx: i, t: b.t, close: b.c };
        break;
      }
      if (dirOk && bodyOk && !dispEvt) {
        dispEvt = { idx: i, t: b.t, high: b.h, low: b.l, close: b.c, bodyRatio: body / rng, atrPrev };
      }
    }

    checks.push({ ok: !!mssEvt, label: 'MSS trong 4 nến sau sweep', detail: mssEvt ? `Nến +${mssEvt.idx - sweepEvt.idx}` : 'Không có' });
    if (!mssEvt) {
      return {
        fsm: 'WAIT_MSS_DISPLACEMENT', reason: 'NO_MSS', dir, h4Bias, h1Bias, curAtrM15, curAtrH1,
        sweepEvt, stH4, stH1, stM15, lastEma50,
        detail: 'Không có MSS M15 trong cửa sổ 4 nến sau sweep.',
        checks
      };
    }

    checks.push({ ok: !!dispEvt, label: 'Displacement (thân ≥1.0 ATR, ≥60%)', detail: dispEvt ? `${(dispEvt.bodyRatio * 100).toFixed(0)}% biên độ` : 'Chưa đạt' });
    if (!dispEvt) {
      return {
        fsm: 'WAIT_MSS_DISPLACEMENT', reason: 'NO_DISPLACEMENT', dir, h4Bias, h1Bias, curAtrM15, curAtrH1,
        sweepEvt, mssEvt, stH4, stH1, stM15, lastEma50,
        detail: 'Có MSS nhưng nến chưa đạt chuẩn Displacement (≥1.0×ATR & ≥60% biên độ).',
        checks
      };
    }

    // 5. 3-candle FVG formed by displacement or up to 2 bars after displacement (Section 5)
    const fvgEnd = Math.min(m15.length - 1, dispEvt.idx + 2);
    const fvgCands = [];
    for (let t = Math.max(2, dispEvt.idx); t <= fvgEnd; t++) {
      const b0 = m15[t - 2];
      const b2 = m15[t];
      const atrAt = atrM15[t] || curAtrM15;
      if (isShort && b2.h < b0.l) {
        const w = b0.l - b2.h;
        if (w >= 0.10 * atrAt) fvgCands.push({ idx: t, t: b2.t, lo: b2.h, hi: b0.l, mid: (b2.h + b0.l) / 2, width: w, atrAt });
      }
      if (!isShort && b2.l > b0.h) {
        const w = b2.l - b0.h;
        if (w >= 0.10 * atrAt) fvgCands.push({ idx: t, t: b2.t, lo: b0.h, hi: b2.l, mid: (b0.h + b2.l) / 2, width: w, atrAt });
      }
    }
    fvgCands.sort((a, b) => Math.abs(a.mid - dispEvt.close) - Math.abs(b.mid - dispEvt.close));
    const fvg = fvgCands[0] || null;

    checks.push({ ok: !!fvg, label: 'FVG 3 nến (≥0.10 ATR)', detail: fvg ? `[${fmtP(fvg.lo, sym)}–${fmtP(fvg.hi, sym)}]` : 'Không có' });
    if (!fvg) {
      return {
        fsm: 'WAIT_FVG', reason: 'NO_FVG', dir, h4Bias, h1Bias, curAtrM15, curAtrH1,
        sweepEvt, mssEvt, dispEvt, stH4, stH1, stM15, lastEma50,
        detail: 'Không tìm thấy FVG 3 nến cùng hướng (≥0.10×ATR) trong 2 nến sau displacement.',
        checks
      };
    }

    // 6. Entry, SL, invalidation, expiry (Sections 6 & 7)
    const entry = fvg.mid;
    const setupAtr = fvg.atrAt || curAtrM15;
    const sl = isShort
      ? Math.max(sweepEvt.extreme, dispEvt.high) + 0.10 * setupAtr
      : Math.min(sweepEvt.extreme, dispEvt.low) - 0.10 * setupAtr;
    const slDist = Math.abs(entry - sl);
    const minSl = 0.50 * setupAtr;
    const maxSl = 2.50 * setupAtr;
    const slValid = slDist >= minSl && slDist <= maxSl;

    checks.push({ ok: slValid, label: 'SL biên độ [0.50–2.50 ATR]', detail: `${(slDist / setupAtr).toFixed(2)}×ATR (${fmtP(slDist, sym)})` });
    if (!slValid) {
      return {
        fsm: 'CANCELLED', reason: 'INVALID_STOP_DISTANCE', dir, h4Bias, h1Bias, curAtrM15, curAtrH1,
        sweepEvt, mssEvt, dispEvt, fvg, entry, sl, slDist, stH4, stH1, stM15, lastEma50,
        detail: `Khoảng SL (${(slDist / setupAtr).toFixed(2)}×ATR) nằm ngoài biên [0.50, 2.50]×ATR.`,
        checks
      };
    }

    const barsSinceFvg = (m15.length - 1) - fvg.idx;
    if (barsSinceFvg > 8) {
      return {
        fsm: 'EXPIRED', reason: 'PENDING_EXPIRED', dir, h4Bias, h1Bias, curAtrM15, curAtrH1,
        sweepEvt, mssEvt, dispEvt, fvg, entry, sl, slDist, barsSinceFvg, stH4, stH1, stM15, lastEma50,
        detail: `Lệnh chờ đã quá 8 nến M15 (${barsSinceFvg} nến) chưa khớp — hết hạn.`,
        checks
      };
    }

    // Check cancellation after FVG close
    let cancelledBar = null;
    for (let k = fvg.idx + 1; k < m15.length; k++) {
      const bk = m15[k];
      if (isShort && bk.c > sweepEvt.extreme + 0.05 * setupAtr) { cancelledBar = bk; break; }
      if (!isShort && bk.c < sweepEvt.extreme - 0.05 * setupAtr) { cancelledBar = bk; break; }
    }
    if (cancelledBar) {
      return {
        fsm: 'CANCELLED', reason: 'CANCELLED_STRUCTURE', dir, h4Bias, h1Bias, curAtrM15, curAtrH1,
        sweepEvt, mssEvt, dispEvt, fvg, entry, sl, slDist, stH4, stH1, stM15, lastEma50,
        detail: 'Giá đóng nến M15 phá qua cực trị sweep ± 0.05×ATR trước khi khớp — hủy lệnh.',
        checks
      };
    }

    // 7. TP1 & TP2 from opposing liquidity clusters (Section 7)
    const oppM15 = isShort ? sslClusters : bslClusters;
    const oppH1 = isShort
      ? _smcSpecFindClusters(stH1.allLows, curAtrH1, 'SSL')
      : _smcSpecFindClusters(stH1.allHighs, curAtrH1, 'BSL');
    const allOpp = oppM15.concat(oppH1)
      .filter(c => isShort ? c.hi < entry : c.lo > entry)
      .map(c => {
        const edge = isShort ? c.hi : c.lo;
        const dist = Math.abs(edge - entry);
        return { ...c, edge, rDist: dist / slDist };
      })
      .sort((a, b) => a.rDist - b.rDist);

    const tp1Obj = allOpp.find(c => c.rDist >= 1.0) || null;
    const tp1 = tp1Obj ? tp1Obj.edge : (isShort ? entry - slDist * 1.0 : entry + slDist * 1.0);
    const tp1R = tp1Obj ? tp1Obj.rDist : 1.0;

    const tp2Obj = allOpp.find(c => c.rDist >= 1.5 && c.rDist > tp1R + 0.05) || null;
    const tp2 = tp2Obj ? tp2Obj.edge : (isShort ? entry - slDist * 2.0 : entry + slDist * 2.0);
    const tp2R = tp2Obj ? tp2Obj.rDist : 2.0;

    // 8. Risk sizing (Section 8)
    const riskBudget = cfg.equity * 0.0025;
    const dailyLoss = (Number(cfg.realizedLossPct) || 0) + (Number(cfg.unrealizedLossPct) || 0);
    const riskPerLot = slDist * Number(cfg.valuePerUnitPerLot || 100) + Number(cfg.estCostPerLot || 0);
    const step = Math.max(0.0001, Number(cfg.lotStep) || 0.01);
    const minLot = Math.max(step, Number(cfg.minLot) || 0.01);
    let lot = riskPerLot > 0 ? Math.floor((riskBudget / riskPerLot) / step) * step : 0;
    lot = Number(lot.toFixed(6));
    if (lot * riskPerLot > riskBudget + 1e-9 && lot >= step) {
      lot = Number((lot - step).toFixed(6));
    }
    const riskBlocked = (dailyLoss >= 1.0) || (Number(cfg.openRiskPct || 0) + 0.25 > 0.50 + 1e-9) || (lot < minLot);
    if (riskBlocked) {
      checks.push({ ok: false, label: 'Giới hạn rủi ro & Khối lượng', detail: dailyLoss >= 1.0 ? 'Chạm lỗ ngày 1.0%' : (lot < minLot ? `Lot ${lot} < min ${minLot}` : 'Vượt mở 0.50%') });
      return {
        fsm: 'PENDING_LIMIT', reason: 'RISK_LIMIT', dir, h4Bias, h1Bias, curAtrM15, curAtrH1,
        sweepEvt, mssEvt, dispEvt, fvg, entry, sl, slDist, tp1, tp1R, tp2, tp2R,
        lot, riskBudget, actualRiskUsd: lot * riskPerLot, barsSinceFvg,
        stH4, stH1, stM15, lastEma50,
        detail: dailyLoss >= 1.0 ? 'Đã chạm giới hạn lỗ 1.0% equity đầu ngày — dừng mở lệnh.' : (lot < minLot ? `Lot tính được (${lot}) nhỏ hơn lot tối thiểu (${minLot}).` : 'Vượt tổng rủi ro mở 0.50% equity.'),
        checks
      };
    }

    checks.push({ ok: true, label: 'Giới hạn rủi ro & Khối lượng', detail: `${lot.toFixed(2)} lot ($${(lot * riskPerLot).toFixed(2)})` });
    return {
      fsm: 'PENDING_LIMIT',
      reason: null,
      dir,
      h4Bias, h1Bias,
      curAtrM15, curAtrH1,
      sweepEvt, mssEvt, dispEvt, fvg,
      entry, sl, slDist,
      tp1, tp1R, tp1Src: tp1Obj ? `Thanh khoản (${tp1Obj.kind})` : '1.0R cố định',
      tp2, tp2R, tp2Src: tp2Obj ? `Thanh khoản (${tp2Obj.kind})` : '2.0R cố định',
      lot, riskBudget, actualRiskUsd: lot * riskPerLot,
      barsSinceFvg,
      stH4, stH1, stM15, lastEma50,
      detail: `Đặt ${isShort ? 'SELL LIMIT' : 'BUY LIMIT'} tại trung điểm FVG (${fmtP(entry, sym)}). Còn hiệu lực ${Math.max(0, 8 - barsSinceFvg)} nến M15.`,
      checks
    };
  }

  function renderSmcSpecCard() {
    const host = $('#smcSpecBody');
    const badge = $('#smcSpecBadge');
    if (!host || !badge) return;
    const sym = state.sym;
    const cfg = _smcSpecLoadCfg();
    const res = evaluateSmcSpecV1(sym, cfg);

    let bCls = 'mid', bTxt = res.reason || res.fsm;
    if (res.fsm === 'PENDING_LIMIT' && !res.reason) { bCls = 'high'; bTxt = `PENDING ${res.dir}`; }
    else if (res.reason === 'NO_DATA' || res.reason === 'INVALID_STOP_DISTANCE' || res.reason === 'RISK_LIMIT' || res.reason === 'CANCELLED_STRUCTURE') { bCls = 'low'; }

    badge.className = `acc-pill ${bCls}`;
    badge.style.fontSize = '9px';
    badge.textContent = bTxt;

    const vCls = (res.fsm === 'PENDING_LIMIT' && !res.reason) ? 'ote-ok' : (bCls === 'low' ? 'ote-stop' : 'ote-warn');
    const checksHtml = (res.checks || []).map(c =>
      `<div class="smcs-chk ${c.ok ? 'ok' : 'no'}"><span>${c.ok ? '✓' : '✕'} ${c.label}</span><b class="mono">${c.detail}</b></div>`
    ).join('');

    host.innerHTML = `
      <div class="ote-verdict ${vCls}"><b>[${res.fsm}${res.reason ? ' · ' + res.reason : ''}]</b> ${res.detail}</div>
      ${res.entry ? `
      <div class="ote-grid">
        <div class="ote-cell"><div class="ote-lbl">Entry (Mid FVG)</div><div class="ote-val mono">${fmtP(res.entry, sym)}</div></div>
        <div class="ote-cell"><div class="ote-lbl">SL (±0.10 ATR)</div><div class="ote-val mono down">${fmtP(res.sl, sym)}</div></div>
        <div class="ote-cell"><div class="ote-lbl">TP1 (50% · ${res.tp1R.toFixed(1)}R)</div><div class="ote-val mono up">${fmtP(res.tp1, sym)}</div></div>
        <div class="ote-cell"><div class="ote-lbl">TP2 (50% · ${res.tp2R.toFixed(1)}R)</div><div class="ote-val mono up">${fmtP(res.tp2, sym)}</div></div>
        <div class="ote-cell"><div class="ote-lbl">Khối lượng (0.25%)</div><div class="ote-val mono">${res.lot != null ? res.lot.toFixed(2) + ' lot' : '—'}</div></div>
        <div class="ote-cell"><div class="ote-lbl">Hết hạn / Giữ</div><div class="ote-val mono">${Math.max(0, 8 - (res.barsSinceFvg || 0))} nến / 32</div></div>
      </div>` : ''}
      <div class="smcs-chks">${checksHtml}</div>
      <details class="smcs-cfg-wrap">
        <summary>Thông số môi giới &amp; rủi ro (${cfg.equity}$ · 0.25%)</summary>
        <div class="smcs-cfg-grid">
          <label>Equity ($)<input type="number" id="smcsEq" value="${cfg.equity}" step="100"></label>
          <label>$/đơn vị/lot<input type="number" id="smcsVpu" value="${cfg.valuePerUnitPerLot}" step="1"></label>
          <label>Lot step<input type="number" id="smcsStep" value="${cfg.lotStep}" step="0.01"></label>
          <label>Min lot<input type="number" id="smcsMin" value="${cfg.minLot}" step="0.01"></label>
          <label>Phí/lot ($)<input type="number" id="smcsCost" value="${cfg.estCostPerLot}" step="1"></label>
          <label>Lỗ ngày (%)<input type="number" id="smcsLoss" value="${cfg.realizedLossPct}" step="0.25" min="0"></label>
        </div>
        <button type="button" class="btn-sec ote-act-btn" id="smcsSaveBtn" style="margin-top:5px">Lưu thông số</button>
      </details>
    `;

    const saveBtn = $('#smcsSaveBtn');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        const cur = _smcSpecLoadCfg();
        cur.equity = Math.max(100, Number($('#smcsEq')?.value) || cur.equity);
        cur.valuePerUnitPerLot = Math.max(0.01, Number($('#smcsVpu')?.value) || cur.valuePerUnitPerLot);
        cur.lotStep = Math.max(0.0001, Number($('#smcsStep')?.value) || cur.lotStep);
        cur.minLot = Math.max(cur.lotStep, Number($('#smcsMin')?.value) || cur.minLot);
        cur.estCostPerLot = Math.max(0, Number($('#smcsCost')?.value) || 0);
        cur.realizedLossPct = Math.max(0, Number($('#smcsLoss')?.value) || 0);
        _smcSpecSaveCfg(cur);
        renderSmcSpecCard();
      });
    }
  }

  function renderWatchlist() {
    const html = SYMBOLS.map(s => {
      const t = state.ticker[s.id] || { price: s.base, chg: 0, pct: 0 };
      const isUp = t.pct >= 0;
      return `<div class="wl-row ${s.id === state.sym ? 'active' : ''}" data-sym="${s.id}">
        <div>
          <div class="wl-sym">${s.label}</div>
          <div class="wl-sub">${s.name}</div>
        </div>
        <div class="wl-price">${fmtP(t.price, s.id)}</div>
        <div class="wl-chg ${isUp ? 'up' : 'down'}">${isUp ? '+' : ''}${t.pct.toFixed(2)}%</div>
      </div>`;
    }).join('');
    $('#watchlistRows').innerHTML = html;
    $$('#watchlistRows .wl-row').forEach(row => {
      row.addEventListener('click', () => switchSymbol(row.dataset.sym));
    });

    const sig = evaluateSignal(state.sym, state.tf);
    if (!sig) return;
    $('#mtfSym').textContent = symMeta().label;
    $('#mtfStatus').textContent = sig.mtfSummary;
    const arrow = (d) => d === 'up' ? '<span class="up">↑ Tăng</span>' : d === 'dn' ? '<span class="down">↓ Giảm</span>' : '<span style="color:var(--text-3)">→ Ngang</span>';
    $('#mtfGrid').innerHTML = ['15m', '1h', '4h', '1d'].map(tf =>
      `<div class="mtf-cell" data-mtf="${tf}"><div class="mtf-tf">${TF_LBL[tf]}</div><div class="mtf-dir">${arrow(sig.mtf[tf])}</div></div>`
    ).join('');
    $$('#mtfGrid .mtf-cell').forEach(c => c.addEventListener('click', () => switchTf(c.dataset.mtf)));

    // Liquidity levels (EQH/EQL, PDH/PDL, Swing H/L, Asia H/L + Sweeps)
    const lastP = (state.candles[keyOf()]?.slice(-1)[0]?.c) || sig.entry;
    const liq = sig.liq;
    const fmtPair = (lbl, hi, lo) => {
      if (hi == null && lo == null) return '';
      return `<div class="liq-row">
        <span class="liq-tag" style="font-weight:700">${lbl}</span>
        <span class="mono" style="font-size:11px"><b class="down">${fmtP(hi)}</b> / <b class="up">${fmtP(lo)}</b></span>
      </div>`;
    };
    const eqhTop = liq.eqh && liq.eqh.length ? liq.eqh[liq.eqh.length - 1].price : null;
    const eqlBot = liq.eql && liq.eql.length ? liq.eql[liq.eql.length - 1].price : null;
    const shTop = liq.swingHighs && liq.swingHighs.length ? liq.swingHighs[liq.swingHighs.length - 1].price : null;
    const slBot = liq.swingLows && liq.swingLows.length ? liq.swingLows[liq.swingLows.length - 1].price : null;
    const swList = (sig.sweepInfo?.sweeps || []).slice(-3).reverse();
    const swHtml = swList.length
      ? swList.map(s => `<div class="liq-row"><span><span class="sweep-badge ${s.dir}">${s.dir.toUpperCase()}</span> ${s.label}</span><b class="mono">${fmtP(s.levelPrice)}</b></div>`).join('')
      : '<div class="liq-tag">Chưa phát hiện Sweep mới gần đây.</div>';

    $('#liqList').innerHTML =
      `<div class="liq-cat-title">4 nhóm thanh khoản chính</div>` +
      fmtPair('Equal High / Low', eqhTop, eqlBot) +
      fmtPair('PDH / PDL (Ngày trước)', liq.pdh, liq.pdl) +
      fmtPair('Swing High / Low', shTop, slBot) +
      fmtPair('Asia High / Low (07–14h)', liq.asiaHigh, liq.asiaLow) +
      `<div class="liq-cat-title">Liquidity Sweep tự động</div>` + swHtml;
  }

  function renderSmcEntryFilter() {
    state.activeSetupReport = 'intraday';
    const isIntraday = true;
    const isH4 = false;
    const badge = $('#smcAccBadge');
    const sumBox = $('#smcFilterSummary');
    const mxBox = $('#smcMatrixBox');
    const stBox = $('#smcStepsBox');
    const titleEl = $('#smcFilterTitle');
    $$('.setup-rep-btn').forEach(b => b.classList.toggle('active', b.dataset.srep === state.activeSetupReport));

    if (isIntraday) {
      const iv = evaluateIntradayH1M15(state.sym);
      if (!badge || !sumBox || !mxBox) return;
      if (titleEl) titleEl.textContent = 'Intraday H1/M15 (H4 Bias → H1 POI → M15)';
      if (!iv) {
        badge.className = 'acc-pill low';
        badge.textContent = 'THIẾU NẾN';
        sumBox.innerHTML = `<div style="font-size:12px;color:var(--muted);padding:6px 0">Chưa đủ nến đã đóng H1/M15 từ Twelve Data (cần ≥25 nến mỗi khung). Vui lòng chờ tải dữ liệu hoặc kiểm tra khung thời gian.</div>`;
        mxBox.innerHTML = '';
        if (stBox) stBox.innerHTML = '';
        return;
      }
      if (titleEl) titleEl.textContent = 'Intraday H1/M15 (H4 Bias → H1 POI → M15)';
      const viewSide = state.entryFilterSide === 'auto' ? iv.bestSide : state.entryFilterSide;
      const isBuy = viewSide === 'long';
      const accPct = isBuy ? iv.buyPct : iv.sellPct;
      const plan = isBuy ? iv.longPlan : iv.shortPlan;
      const stLbl = isBuy ? iv.longState : iv.shortState;
      const bt = buildIntradayH1M15Signals(state.sym, { lookbackBars: 400 }).analytics;
      badge.className = `acc-pill ${accPct >= 75 ? 'high' : (accPct >= 50 ? 'mid' : 'low')}`;
      badge.textContent = `${isBuy ? 'BUY' : 'SELL'} ${accPct}đ`;
      sumBox.innerHTML = `
        <div class="acc-stats">
          <span>Trạng thái: <b>${stLbl.toUpperCase()}</b></span>
          <span>Phiên: <b>${iv.session}</b> · Risk: <b>${iv.riskHint}</b></span>
        </div>
        <div class="acc-stats" style="margin-top:4px;font-size:11px;color:var(--muted)">
          <span>Entry: <b>${fmtP(plan.entry, state.sym)}</b></span>
          <span>SL: <b>${fmtP(plan.sl, state.sym)}</b> · TP1: <b>${fmtP(plan.tp1, state.sym)}</b> (RR ${plan.rr1})</span>
        </div>
        <div class="acc-stats" style="margin-top:4px;font-size:11px">
          <span>Backtest Intraday: <b>${bt.wr}%</b> (${bt.wins}W/${bt.losses}L)</span>
          <span>NetR: <b>${bt.netR >= 0 ? '+' : ''}${bt.netR}R</b> · PF ${bt.profitFactor}</span>
        </div>
      `;
      $$('.flt-side-btn').forEach(b => b.classList.toggle('active', b.dataset.fside === state.entryFilterSide));
      const list = isBuy ? iv.buyCriteria : iv.sellCriteria;
      mxBox.innerHTML = `<div class="smc-matrix">` + list.map(c =>
        `<div class="mx-row ${c.ok ? 'ok' : 'no'}"><span>${c.label}</span><b>${c.ok ? '✓' : '✕'} ${c.detail}</b></div>`
      ).join('') + `</div>`;
      if (stBox) stBox.innerHTML = `<div style="font-size:11px;color:var(--muted);padding:4px 0">Tách độc lập với Swing H4/M15 · Nến đóng H4/H1/M15 · MaxDD ${bt.maxDdR}R · Exp ${bt.expectancyR}R/lệnh · Mẫu: <b>${bt.sampleTier || ''}</b>.</div>`;
      return;
    }

    const flt = isH4 ? evaluateSmcD1H4M15Setup(state.sym) : evaluateSmcEntryFilter(state.sym);
    if (!flt || !badge || !sumBox || !mxBox) return;
    if (titleEl) titleEl.textContent = isH4 ? 'Swing H4/M15 (D1 → H4 → M15)' : 'Báo cáo SMC H2 (H2 → M45 → M15)';

    const viewSide = state.entryFilterSide === 'auto' ? flt.bestSide : state.entryFilterSide;
    const isBuy = viewSide === 'long';
    const accPct = isBuy ? flt.buyPct : flt.sellPct;
    const accCls = accPct >= 70 ? 'high' : (accPct >= 45 ? 'mid' : 'low');
    const barCol = isBuy ? 'var(--up)' : 'var(--down)';
    const bt = isBuy ? flt.btLong : flt.btShort;
    const criteria = isBuy ? flt.buyCriteria : flt.sellCriteria;
    const steps = isBuy ? flt.buySteps : flt.sellSteps;
    const buyMap = new Map(flt.buyCriteria.map(x => [x.key, x]));
    const sellMap = new Map(flt.sellCriteria.map(x => [x.key, x]));

    const curGrade = isBuy ? flt.buyGrade : flt.sellGrade;
    const coreOk = isBuy ? flt.buyCoreOk : flt.sellCoreOk;
    const gCls = curGrade === 'A+' ? 'ap' : (curGrade === 'A' ? 'a' : 'b');
    badge.className = `acc-pill ${coreOk ? 'high' : accCls}`;
    badge.textContent = `${isBuy ? 'BUY' : 'SELL'} ${accPct}%${curGrade ? ` · ${curGrade}` : ''}`;

    const btText = bt.winRate != null ? `<b>${bt.winRate}%</b> (${bt.wins}/${bt.total})` : '<b>Đang thu thập</b>';
    let proHtml = '';
    if (isH4) {
      const h4Hist = buildRecentSignalHistoryForSym(state.sym, 100, 'h4');
      const st = calcPerfStats(h4Hist);
      const lon = h4Hist.filter(x => x.session === 'London' && x.status !== 'open');
      const ny = h4Hist.filter(x => x.session === 'NY' && x.status !== 'open');
      const lonWr = lon.length ? Math.round((lon.filter(x => x.status === 'win').length / lon.length) * 100) : null;
      const nyWr = ny.length ? Math.round((ny.filter(x => x.status === 'win').length / ny.length) * 100) : null;
      proHtml = `<div class="pro-metrics">
        <div class="pro-m"><span>Setup</span><b><span class="grade-badge ${gCls}">${curGrade}</span></b></div>
        <div class="pro-m"><span>Profit Factor</span><b class="${(st.pf === '∞' || st.pf >= 1.5) ? 'up' : 'gold'}">${st.pf}</b></div>
        <div class="pro-m"><span>Expectancy</span><b class="${st.expectancyR >= 0 ? 'up' : 'down'}">${st.expectancyR >= 0 ? '+' : ''}${st.expectancyR}R</b></div>
        <div class="pro-m"><span>Max DD</span><b class="${st.maxDd <= 10 ? 'up' : 'down'}">${st.maxDd}%</b></div>
      </div>
      <div class="acc-stats" style="font-size:9.6px;margin-bottom:4px">
        <span>London WR: <b>${lonWr != null ? lonWr + '%' : '—'}</b></span>
        <span>NY WR: <b>${nyWr != null ? nyWr + '%' : '—'}</b></span>
      </div>`;
    }
    sumBox.innerHTML = `
      <div class="acc-stats">
        <span>Điểm hội tụ: <b>${accPct}đ</b></span>
        <span>Backtest 1.5R: ${btText}</span>
      </div>
      <div class="acc-meter"><i style="width:${accPct}%;background:${barCol}"></i></div>
      ${proHtml}
    `;

    $$('.flt-side-btn').forEach(b => b.classList.toggle('active', b.dataset.fside === state.entryFilterSide));

    const matrixHtml = `
      <table class="smc-matrix">
        <thead><tr><th>Tiêu chí</th><th>BUY</th><th>SELL</th></tr></thead>
        <tbody>
          ${criteria.map(c => {
            const bOk = buyMap.get(c.key)?.ok;
            const sOk = sellMap.get(c.key)?.ok;
            return `<tr>
              <td><b>${c.label}</b></td>
              <td class="${isBuy ? 'mx-hl-buy ' : ''}${bOk ? 'mx-ok' : 'mx-no'}">${bOk ? '✓ ' : ''}${c.buyText}</td>
              <td class="${!isBuy ? 'mx-hl-sell ' : ''}${sOk ? 'mx-ok' : 'mx-no'}">${sOk ? '✓ ' : ''}${c.sellText}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    `;
    mxBox.innerHTML = matrixHtml;

    if (stBox) stBox.innerHTML = '';

    // Sync compact matrix inside Signal Modal (kept strictly separated by H1 vs H4 report)
    const modalWrap = $('#modalSmcFilterWrap');
    if (modalWrap) {
      modalWrap.innerHTML = `<div class="card" style="margin:0">
        <div class="card-hd">
          <span>Báo cáo H4 (D1→H4→M15) · ${symMeta().label}</span>
          <span class="acc-pill ${accCls}">BUY ${flt.buyPct}% · SELL ${flt.sellPct}%</span>
        </div>
        <div class="setup-report-tabs cols-1" style="margin-bottom:6px">
          <button class="setup-rep-btn active" data-mrep="h4">Báo cáo H4 (D1→H4→M15)</button>
        </div>
        ${matrixHtml}
      </div>`;
      $$('[data-mrep]').forEach(b => b.addEventListener('click', () => {
        state.activeSetupReport = b.dataset.mrep;
        renderSmcEntryFilter();
    renderReversalListCard();
      }));
    }
  }

  // ==================== DANH SÁCH NẾN ĐẢO CHIỀU (MỚI NHẤT · % & XẾP LOẠI) ====================
  function scoreReversalCandle(arr, idx, dir, tf) {
    const c = arr[idx];
    const rng = Math.max(1e-6, c.h - c.l);
    const body = Math.abs(c.c - c.o);
    const uw = c.h - Math.max(c.o, c.c);
    const lw = Math.min(c.o, c.c) - c.l;
    const bodyPct = body / rng;
    const rejWickPct = dir === 'bull' ? lw / rng : (dir === 'bear' ? uw / rng : Math.max(uw, lw) / rng);

    // 1. Tỷ lệ rút râu từ chối giá (tối đa 35%)
    const wickScore = Math.min(35, Math.round(rejWickPct * 48));
    // 2. Thân nến gọn / đóng cửa đúng hướng đảo chiều (tối đa 20%)
    const closeRight = dir === 'bull' ? (c.c >= c.o) : (dir === 'bear' ? (c.c <= c.o) : true);
    const bodyScore = (bodyPct <= 0.2 ? 12 : (bodyPct <= 0.35 ? 8 : 4)) + (closeRight ? 8 : 2);
    // 3. Khối lượng xác nhận so với MA20 (tối đa 20%)
    const volWin = arr.slice(Math.max(0, idx - 20), idx);
    const volMa = volWin.length ? volWin.reduce((s, x) => s + (x.v || 0), 0) / volWin.length : 0;
    const volRatio = volMa > 0 ? (c.v || 0) / volMa : 1;
    const volScore = volRatio >= 1.8 ? 20 : (volRatio >= 1.3 ? 14 : (volRatio >= 0.9 ? 9 : 4));
    // 4. Trọng số khung thời gian (tối đa 15%)
    const tfScoreMap = { '1w': 15, '1d': 15, '4h': 13, '2h': 11, '1h': 9, '45m': 8, '30m': 7, '15m': 6 };
    const tfScore = tfScoreMap[tf] || 6;
    // 5. Vị trí cực trị vùng giá gần nhất / quét đỉnh đáy (tối đa 10%)
    const prevBars = arr.slice(Math.max(0, idx - 14), idx);
    let posScore = 4;
    if (prevBars.length >= 4) {
      const pHi = Math.max(...prevBars.map(x => x.h));
      const pLo = Math.min(...prevBars.map(x => x.l));
      if (dir === 'bull' && c.l <= pLo) posScore = 10;
      else if (dir === 'bear' && c.h >= pHi) posScore = 10;
      else if (dir === 'flat' && (c.h >= pHi || c.l <= pLo)) posScore = 8;
    }

    const pct = Math.min(98, Math.max(25, wickScore + bodyScore + volScore + tfScore + posScore));
    const grade = pct >= 80 ? 'A+' : (pct >= 65 ? 'A' : (pct >= 50 ? 'B' : 'C'));
    const gCls = grade === 'A+' ? 'ap' : (grade === 'A' ? 'a' : (grade === 'B' ? 'b' : 'c'));
    return { pct, grade, gCls };
  }

  function renderReversalListCard() {
    const body = $('#revListBody');
    const cntEl = $('#revListCnt');
    if (!body || !cntEl) return;
    const tfOrder = ['1w', '1d', '4h', '2h', '1h', '45m', '30m', '15m'];
    const rows = [];
    for (const tf of tfOrder) {
      const arr = state.candles[keyOf(state.sym, tf)] || [];
      if (arr.length < 5) continue;
      const revs = detectReversalCandles(arr);
      const minIdx = Math.max(0, arr.length - 18);
      const recent = revs.filter(r => r.idx >= minIdx).slice(-4);
      for (const r of recent) {
        const bar = arr[r.idx];
        const sc = scoreReversalCandle(arr, r.idx, r.dir, tf);
        rows.push({
          tf,
          isHtf: tf === '1w' || tf === '1d' || tf === '4h' || tf === '2h',
          dir: r.dir,
          tag: r.tag,
          name: r.name,
          close: bar.c,
          time: bar.t,
          pct: sc.pct,
          grade: sc.grade,
          gCls: sc.gCls
        });
      }
    }
    // Sắp xếp theo thời gian hình thành gần hiện tại nhất trước
    rows.sort((a, b) => (b.time || 0) - (a.time || 0));
    $$('.rev-flt-btn').forEach(b => b.classList.toggle('active', b.dataset.revflt === state.revFilter));
    const filtered = rows.filter(x => state.revFilter === 'all' ? true : x.dir === state.revFilter);
    cntEl.textContent = String(filtered.length);
    if (!filtered.length) {
      body.innerHTML = '<div class="liq-tag" style="text-align:center;padding:8px">Chưa phát hiện nến đảo chiều mới (≥ M15).</div>';
      return;
    }
    body.innerHTML = filtered.map(r => {
      const dirTxt = r.dir === 'bull' ? 'TĂNG ▲' : (r.dir === 'bear' ? 'GIẢM ▼' : 'LƯỠNG LỰ');
      const dirCls = r.dir === 'bull' ? 'up' : (r.dir === 'bear' ? 'down' : 'gold');
      return `<div class="rev-row ${r.dir}" data-rev-tf="${r.tf}">
        <div class="rev-top">
          <span><span class="rev-tf ${r.isHtf ? 'htf' : ''}">${TF_LBL[r.tf]}</span><b>${r.name}</b> <span class="rev-score ${r.gCls}">${r.pct}% · ${r.grade}</span></span>
          <b class="${dirCls}">${dirTxt}</b>
        </div>
        <div class="rev-meta">
          <span>🕒 ${fmtTimeUtc7(r.time)}</span>
          <span>Đóng cửa: <b>${fmtP(r.close)}</b></span>
        </div>
      </div>`;
    }).join('');
    $$('#revListBody [data-rev-tf]').forEach(el => {
      el.addEventListener('click', () => switchTf(el.dataset.revTf));
    });
  }

  async function selectSignalTf(tf) {
    state.sigTf = tf;
    if (!state.candles[keyOf(state.sym, tf)] || state.candles[keyOf(state.sym, tf)].length < 40) {
      renderSignalsPanel();
      await fetchKlines(state.sym, tf, 500);
    }
    renderSignalsPanel();
  }


  // ==================== FIB EXT LIVE (M15 · H1 · H4, NO D1, NO HARD LOCK) ====================
  // Đọc trực tiếp từ detectH1FibExtension (cùng nguồn với chỉ báo Swing Fib Ext trên Canvas SMC)
  if (state.indicators && state.indicators.fibext_d1 !== undefined) {
    state.indicators.fibext_d1 = false;
    delete state.indicators.fibext_d1;
    storage.set('t49_inds_v31', state.indicators);
  }
  if (!state.fibExtLiveFilter) state.fibExtLiveFilter = 'valid'; // mặc định hiện các khung đang hiệu lực

  const _FX_HIST_KEY = 't49_fibext_hist_v1';
  function _fxLoadHist() { try { return storage.get(_FX_HIST_KEY, {}) || {}; } catch (_) { return {}; } }
  function _fxSaveHist(h) { try { storage.set(_FX_HIST_KEY, h); } catch (_) {} }
  function _fxWaveKey(ext) { return ext ? `${ext.side}|${ext.A.t}|${ext.B.t}|${ext.C.t}` : ''; }
  function _fxFmtT(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    const pad = (x) => String(x).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function _fibExtProgressPct(ext, livePrice) {
    if (!ext || !isFinite(livePrice)) return 0;
    const isLong = ext.side === 'long';
    const d = isLong ? (livePrice - ext.C.price) : (ext.C.price - livePrice);
    if (d <= 0) return 0;
    const marks = [
      { v: 0, p: 0 },
      { v: Math.abs(ext.ext085 - ext.C.price), p: 20 },
      { v: Math.abs(ext.ext1272 - ext.C.price), p: 45 },
      { v: Math.abs(ext.ext1414 - ext.C.price), p: 60 },
      { v: Math.abs(ext.ext1886 - ext.C.price), p: 80 },
      { v: Math.abs(ext.ext2618 - ext.C.price), p: 100 }
    ];
    for (let i = 1; i < marks.length; i++) {
      if (d <= marks[i].v) {
        const span = Math.max(1e-9, marks[i].v - marks[i - 1].v);
        return Math.min(100, Math.max(0, marks[i - 1].p + ((d - marks[i - 1].v) / span) * (marks[i].p - marks[i - 1].p)));
      }
    }
    return 100;
  }

  // V13.0: Kết hợp sóng Fib Ext với detectStructure (BOS / CHoCH / MSS / Sweep) để đánh giá xu hướng
  function _fibExtAssessTrend(tf, arr, ext, isBroken) {
    const neutral = { label: 'CHỜ XÁC NHẬN', cls: 'neutral', smcTag: '—', detail: 'Chưa đủ dữ liệu BOS/CHoCH', stateBias: 'UNKNOWN', lastEv: null };
    if (!arr || arr.length < 20 || typeof detectStructure !== 'function' || !ext) return neutral;
    let st = null;
    try { st = detectStructure(arr, _getPivotLenForTf(tf, state.cfg?.swingLen || 5), { symbol: state.sym, timeframe: tf }); } catch (_) { return neutral; }
    if (!st) return neutral;

    const fromT = Number(ext.B?.t) || 0;
    const recentEvs = (st.events || []).filter(ev =>
      ev && ev.eventType !== 'AMBIGUOUS' && (fromT > 0 ? Number(ev.candleTime || 0) >= fromT : true)
    );
    const lastEv = recentEvs.length ? recentEvs[recentEvs.length - 1] : (st.lastEvent || null);
    const recentSweeps = (st.sweeps || []).filter(sw =>
      sw && (fromT > 0 ? Number(sw.candleTime || 0) >= fromT : true)
    );
    const lastSw = recentSweeps.length ? recentSweeps[recentSweeps.length - 1] : null;
    const smcTag = lastEv
      ? `${lastEv.eventType} ${lastEv.dir === 'up' ? '▲' : '▼'}`
      : (lastSw ? `${lastSw.kind === 'SWEEP_HIGH' ? 'SWEEP ▲' : 'SWEEP ▼'}` : (st.stateBias && st.stateBias !== 'UNKNOWN' ? st.stateBias : '—'));

    if (isBroken) {
      const wantDir = ext.side === 'long' ? 'dn' : 'up';
      const matchingEv = recentEvs.slice().reverse().find(ev => ev.dir === wantDir && (ev.eventType === 'CHoCH' || ev.eventType === 'MSS' || ev.eventType === 'BOS'));
      if (matchingEv) {
        const isRev = matchingEv.eventType === 'CHoCH' || matchingEv.eventType === 'MSS';
        if (wantDir === 'dn') {
          return {
            label: isRev ? 'ĐẢO CHIỀU GIẢM' : 'GIẢM TIẾP DIỄN',
            cls: isRev ? 'rev_dn' : 'dn',
            smcTag: `${matchingEv.eventType} ▼`,
            detail: `Phá sóng BUY + ${matchingEv.eventType} giảm @ ${fmtP(matchingEv.levelPrice)}`,
            stateBias: st.stateBias, lastEv: matchingEv
          };
        }
        return {
          label: isRev ? 'ĐẢO CHIỀU TĂNG' : 'TĂNG TIẾP DIỄN',
          cls: isRev ? 'rev_up' : 'up',
          smcTag: `${matchingEv.eventType} ▲`,
          detail: `Phá sóng SELL + ${matchingEv.eventType} tăng @ ${fmtP(matchingEv.levelPrice)}`,
          stateBias: st.stateBias, lastEv: matchingEv
        };
      }
      const needSweep = ext.side === 'long' ? 'SWEEP_LOW' : 'SWEEP_HIGH';
      if (lastSw && lastSw.kind === needSweep) {
        return {
          label: 'QUÉT THANH KHOẢN',
          cls: 'sweep',
          smcTag: needSweep === 'SWEEP_LOW' ? 'SWEEP ▼' : 'SWEEP ▲',
          detail: `Mới quét râu, chưa đóng nến BOS/CHoCH — chưa đảo chiều`,
          stateBias: st.stateBias, lastEv: null
        };
      }
      return {
        label: 'CHỜ XÁC NHẬN',
        cls: 'neutral',
        smcTag,
        detail: `Sóng cũ đã phá A, chờ BOS/CHoCH xác nhận hướng mới`,
        stateBias: st.stateBias, lastEv
      };
    }

    // Sóng đang chạy / đạt 1.414
    const bias = st.stateBias || 'UNKNOWN';
    if (ext.side === 'long' && bias === 'BULLISH') {
      return { label: 'ĐỒNG THUẬN TĂNG', cls: 'up', smcTag, detail: 'Sóng BUY thuận cấu trúc BULLISH', stateBias: bias, lastEv };
    }
    if (ext.side === 'short' && bias === 'BEARISH') {
      return { label: 'ĐỒNG THUẬN GIẢM', cls: 'dn', smcTag, detail: 'Sóng SELL thuận cấu trúc BEARISH', stateBias: bias, lastEv };
    }
    if ((ext.side === 'long' && bias === 'BEARISH') || (ext.side === 'short' && bias === 'BULLISH')) {
      return { label: 'NGƯỢC CẤU TRÚC', cls: 'sweep', smcTag, detail: `Sóng ${ext.side === 'long' ? 'BUY' : 'SELL'} ngược bias ${bias}`, stateBias: bias, lastEv };
    }
    return { label: ext.side === 'long' ? 'THIÊN TĂNG' : 'THIÊN GIẢM', cls: 'neutral', smcTag, detail: `Bias: ${bias}`, stateBias: bias, lastEv };
  }

  // V13.8: Dự phóng hướng mới khi C phá A:
  // - Ưu tiên Pivot hồi xác nhận sau C (theo L của từng khung).
  // - Nếu C là Pivot mới nhất (chưa có Pivot sau C), tự quét RÂU nến sau C + giá live để lấy % hồi max ngay (không kẹt "Chờ Pivot").
  // - Ghi rõ % max râu nến hồi (VD: 73.0%) và quy về mốc Fibo quan trọng cao nhất đã chạm (VD: 70.5%) để neo Fib Ext hướng mới.
  function _evalCBrokeAProjection(ext, arr, curPrice, tfKey = '') {
    if (!ext || ext.brokenType !== 'c_broke_a' || !ext.B || !ext.C) return null;
    const origLong = ext.side === 'long'; // A(L)->B(H)->C(L phá A) => xu hướng mới là GIẢM (short)
    const newSide = origLong ? 'short' : 'long';
    const bPrice = Number(ext.B.price);
    const cPrice = Number(ext.C.price);
    const projLeg = Math.abs(bPrice - cPrice);
    if (!Number.isFinite(projLeg) || projLeg <= 0) return null;

    const proj0618 = newSide === 'short' ? (cPrice + projLeg * 0.618) : (cPrice - projLeg * 0.618);
    const proj05   = newSide === 'short' ? (cPrice + projLeg * 0.500) : (cPrice - projLeg * 0.500);

    const bBody = newSide === 'short'
      ? (Number.isFinite(ext.B.bodyHi) ? ext.B.bodyHi : bPrice)
      : (Number.isFinite(ext.B.bodyLo) ? ext.B.bodyLo : bPrice);
    const cBody = newSide === 'short'
      ? (Number.isFinite(ext.C.bodyLo) ? ext.C.bodyLo : cPrice)
      : (Number.isFinite(ext.C.bodyHi) ? ext.C.bodyHi : cPrice);

    const cT = Number(ext.C.t || ext.invalidatedAT || 0);
    const usedTf = tfKey || ext.tf || state.tf;
    const pLen = (typeof _getPivotLenForTf === 'function')
      ? _getPivotLenForTf(usedTf, state.cfg?.swingLen || 5)
      : (state.cfg?.swingLen || 5);
    const bars = Array.isArray(arr) ? arr : [];
    const { pivs } = (typeof _getLockedSwingPivotsPdf === 'function' && bars.length >= 10)
      ? _getLockedSwingPivotsPdf(bars, { maxBars: Number(ext.maxBars) || 0, pivotLen: pLen })
      : { pivs: [] };

    const prev2 = pivs.length >= 2 ? pivs.slice(-2) : pivs.slice();
    const prev2Lbl = prev2.map(p => `${p.tag}(${fmtP(p.price)})`).join(' → ');

    const pullKind = newSide === 'short' ? 'H' : 'L';
    const contKind = newSide === 'short' ? 'L' : 'H';
    const postPivs = pivs.filter(p => Number(p.t || 0) > cT);
    const pullPivs = postPivs.filter(p => p.kind === pullKind);

    let pullPiv = null;
    for (const p of pullPivs) {
      if (!pullPiv) { pullPiv = p; continue; }
      if (newSide === 'short' ? p.price > pullPiv.price : p.price < pullPiv.price) pullPiv = p;
    }

    const FIB_KEY_LVLS = [0.236, 0.382, 0.5, 0.618, 0.705, 0.786, 0.886];
    let status = 'waiting_bar', statusCls = 'waiting', statusLbl = '⏳ Chờ nến sau C';
    let detail = `L=${pLen} · Tham chiếu 0.618: ${fmtP(proj0618)}${prev2Lbl ? ` · 2 Piv cuối: ${prev2Lbl}` : ''}`;
    let maxRetrPct = 0, maxRetrPrice = NaN, maxRetrT = 0;
    let invB = false, brokeC = false, touchedC = false, srcTag = 'Pivot', newExt = null;

    if (pullPiv) {
      // Ưu tiên Pivot hồi xác nhận sau C
      const pullBody = newSide === 'short'
        ? (Number.isFinite(pullPiv.bodyHi) ? pullPiv.bodyHi : pullPiv.price)
        : (Number.isFinite(pullPiv.bodyLo) ? pullPiv.bodyLo : pullPiv.price);
      invB = newSide === 'short' ? pullBody > bBody : pullBody < bBody;
      maxRetrPrice = pullPiv.price;
      maxRetrT = Number(pullPiv.t || 0);
      const maxRetr = newSide === 'short' ? (pullPiv.price - cPrice) / projLeg : (cPrice - pullPiv.price) / projLeg;
      maxRetrPct = Math.max(0, maxRetr * 100);

      // Kiểm tra Pivot / nến sau Pivot hồi có phá/chạm qua C không
      const contAfterPull = postPivs.filter(p => p.kind === contKind && Number(p.t || 0) > maxRetrT);
      for (const cp of contAfterPull) {
        const cpBody = newSide === 'short' ? (Number.isFinite(cp.bodyLo) ? cp.bodyLo : cp.price) : (Number.isFinite(cp.bodyHi) ? cp.bodyHi : cp.price);
        if (newSide === 'short' ? cpBody < cBody : cpBody > cBody) { brokeC = true; break; }
        if (newSide === 'short' ? cp.price <= cPrice : cp.price >= cPrice) touchedC = true;
      }
      for (let k = 0; k < bars.length; k++) {
        const bar = bars[k];
        if (!bar || Number(bar.t || 0) <= maxRetrT) continue;
        if (newSide === 'short' ? Number(bar.c) < cBody : Number(bar.c) > cBody) brokeC = true;
        if (newSide === 'short' ? Number(bar.l) <= cPrice : Number(bar.h) >= cPrice) touchedC = true;
      }
      if (Number.isFinite(curPrice) && curPrice > 0) {
        if (newSide === 'short' ? curPrice < cBody : curPrice > cBody) brokeC = true;
        if (newSide === 'short' ? curPrice <= cPrice : curPrice >= cPrice) touchedC = true;
      }
    } else {
      // Fallback: chưa có Pivot sau C -> quét RÂU nến sau C (gồm cả nến live) để không bị kẹt "Chờ Pivot"
      srcTag = 'Râu';
      let maxRetr = -Infinity;
      const postBars = bars.filter(bar => bar && Number(bar.t || 0) > cT);
      for (const bar of postBars) {
        const retr = newSide === 'short' ? (Number(bar.h) - cPrice) / projLeg : (cPrice - Number(bar.l)) / projLeg;
        if (Number.isFinite(retr) && retr > maxRetr) {
          maxRetr = retr;
          maxRetrPrice = newSide === 'short' ? Number(bar.h) : Number(bar.l);
          maxRetrT = Number(bar.t || 0);
        }
        if (newSide === 'short' ? Number(bar.c) > bBody : Number(bar.c) < bBody) invB = true;
      }
      if (Number.isFinite(curPrice) && curPrice > 0) {
        const liveRetr = newSide === 'short' ? (curPrice - cPrice) / projLeg : (cPrice - curPrice) / projLeg;
        if (Number.isFinite(liveRetr) && liveRetr > maxRetr) {
          maxRetr = liveRetr;
          maxRetrPrice = curPrice;
          maxRetrT = Date.now();
        }
      }
      if (Number.isFinite(maxRetr) && maxRetr > 0) {
        maxRetrPct = maxRetr * 100;
        // Quét các nến từ sau đỉnh/đáy hồi max xem râu hoặc thân đã chạm/phá C chưa
        for (const bar of postBars) {
          if (Number(bar.t || 0) < maxRetrT) continue;
          if (newSide === 'short' ? Number(bar.c) < cBody : Number(bar.c) > cBody) brokeC = true;
          if (newSide === 'short' ? Number(bar.l) <= cPrice : Number(bar.h) >= cPrice) touchedC = true;
        }
        if (Number.isFinite(curPrice) && curPrice > 0) {
          if (newSide === 'short' ? curPrice < cBody : curPrice > cBody) brokeC = true;
          if (newSide === 'short' ? curPrice <= cPrice : curPrice >= cPrice) touchedC = true;
        }
      } else if (postBars.length > 0) {
        // Trường hợp giá chạy thẳng qua C luôn sau khi phá A (chưa có nến hồi ngược lên)
        for (const bar of postBars) {
          if (newSide === 'short' ? Number(bar.c) < cBody : Number(bar.c) > cBody) brokeC = true;
          if (newSide === 'short' ? Number(bar.l) <= cPrice : Number(bar.h) >= cPrice) touchedC = true;
        }
        maxRetrPct = 0;
        maxRetrPrice = cPrice;
        maxRetrT = Number(postBars[0]?.t || cT);
      }
    }

    if (Number.isFinite(maxRetrPrice)) {
      const rawRetr = maxRetrPct / 100;
      // Quy về mốc Fibo quan trọng cao nhất đã chạm (VD: 73% -> 70.5%, 53% -> 50%)
      let fibRatio = 0;
      for (const r of FIB_KEY_LVLS) {
        if (rawRetr >= r) fibRatio = r;
      }
      const useRatio = fibRatio > 0 ? fibRatio : (rawRetr > 0 ? Math.min(0.99, rawRetr) : 0);
      const anchorLbl = fibRatio > 0
        ? `${(fibRatio * 100).toFixed(fibRatio === 0.5 ? 0 : 1)}%`
        : (rawRetr > 0 ? `${maxRetrPct.toFixed(1)}%` : '0%');
      const anchorC = newSide === 'short' ? (cPrice + projLeg * useRatio) : (cPrice - projLeg * useRatio);
      const extSign = newSide === 'short' ? -1 : 1;

      newExt = {
        anchorLabel: anchorLbl,
        fibRatio: useRatio,
        anchorC,
        anchorT: maxRetrT,
        pullPivPrice: maxRetrPrice,
        srcTag,
        sign: extSign,
        leg: projLeg,
        ext085:  anchorC + extSign * projLeg * 0.85,
        ext1:    anchorC + extSign * projLeg * 1.0,
        ext1272: anchorC + extSign * projLeg * 1.272,
        ext1414: anchorC + extSign * projLeg * 1.414,
        ext1886: anchorC + extSign * projLeg * 1.886,
        ext2618: anchorC + extSign * projLeg * 2.618
      };

      if (invB) {
        status = 'invalidated_b';
        statusCls = 'invalid';
        statusLbl = '✕ Hủy (phá B)';
        detail = `${srcTag} max ${maxRetrPct.toFixed(1)}% vượt thân B (${fmtP(bBody)}) · L=${pLen}`;
      } else if (brokeC || touchedC) {
        status = 'confirmed_pivot';
        statusCls = 'confirmed';
        const hitTxt = brokeC ? 'Phá C' : 'Chạm C';
        statusLbl = `✓ ${hitTxt} · Fib ${anchorLbl}`;
        detail = `${srcTag} max ${maxRetrPct.toFixed(1)}% → neo ${anchorLbl} (${fmtP(anchorC)}) · ${hitTxt} · L=${pLen}`;
      } else {
        status = 'pivot_projected';
        statusCls = 'shallow';
        statusLbl = `📐 Max ${maxRetrPct.toFixed(0)}% → ${anchorLbl}`;
        detail = `${srcTag} hồi max ${maxRetrPct.toFixed(1)}% → neo ${anchorLbl} (${fmtP(anchorC)}) · chờ qua C · L=${pLen}`;
      }
    }

    return {
      newSide,
      newDirLbl: newSide === 'short' ? '▼ GIẢM MỚI' : '▲ TĂNG MỚI',
      projLeg, proj0618, proj05,
      bPrice, cPrice, bBody, cBody,
      maxRetrPct, maxRetrPrice, maxRetrT,
      invB, brokeC, touchedC, srcTag, pLen, prev2Lbl,
      status, statusCls, statusLbl, detail, newExt
    };
  }

  function _fibExtEvalFrame(tfCfg, livePrice) {
    const arr = state.candles[keyOf(state.sym, tfCfg.tf)] || [];
    const extOpts = tfCfg.maxBars ? { maxBars: tfCfg.maxBars } : {};
    const ext = (typeof detectH1FibExtension === 'function' && arr.length >= 10)
      ? detectH1FibExtension(arr, state.cfg?.swingLen || 5, state.sym, tfCfg.tf, extOpts)
      : null;
    const curPrice = isFinite(livePrice) && livePrice > 0
      ? livePrice
      : (arr.length ? arr[arr.length - 1].c : NaN);

    const slot = `${state.sym}_${tfCfg.tf}${tfCfg.maxBars ? '_sw' + tfCfg.maxBars : ''}`;
    const hist = _fxLoadHist();
    const rec = hist[slot] || { current: null, lastCompleted: null, lastBroken: null };

    if (!ext) {
      return { ...tfCfg, ext: null, price: curPrice, status: 'expired', statusLbl: 'HẾT SÓNG', reason: 'Chưa đủ sóng nến khoá hợp lệ', pct: 0, waveRec: rec, trend: _fibExtAssessTrend(tfCfg.tf, arr, null, true) };
    }

    const wKey = _fxWaveKey(ext);
    const isLong = ext.side === 'long';
    const hit1414 = !!ext.completed1414 || (isFinite(curPrice) && (isLong ? curPrice >= ext.ext1414 : curPrice <= ext.ext1414));
    // V12.9.2 / V13.0: Chỉ tính nến ĐÃ ĐÓNG sau C phá cực A (trước khi chạm 1.414) — áp dụng chung BTC & XAU
    const slHit = !!ext.invalidatedA && !ext.completed1414;
    const isBroken = !hit1414 && (!!ext.waitingNewWave || !!ext.brokenWave || slHit);
    const overExt = isFinite(curPrice) && (isLong ? curPrice >= ext.ext1886 : curPrice <= ext.ext1886);
    const before085 = isFinite(curPrice) && (isLong ? curPrice < ext.ext085 : curPrice > ext.ext085);
    const pct = _fibExtProgressPct(ext, curPrice);
    const trend = _fibExtAssessTrend(tfCfg.tf, arr, ext, isBroken);
    const proj0618 = (isBroken && ext.brokenType === 'c_broke_a') ? _evalCBrokeAProjection(ext, arr, curPrice, tfCfg.tf) : null;
    if (proj0618) ext.proj0618 = proj0618;

    const _mergeHitTimes = (base, inc) => {
      const keys = ['m085', 'm1', 'm1272', 'm1414', 'm1886', 'm2618'];
      const out = {};
      let changed = false;
      for (const k of keys) {
        const b = Number(base?.[k] || 0);
        const n = Number(inc?.[k] || 0);
        const pick = (b > 0 && n > 0) ? Math.min(b, n) : (b || n || 0);
        out[k] = pick;
        if (pick !== b) changed = true;
      }
      return { out, changed };
    };
    const _calcLiveHitTimes = (w, px, prev) => {
      const baseHt = { ...(prev || {}), ...(w?.hitTimes || {}) };
      if (!w || !isFinite(px)) return baseHt;
      const nowT = (arr.length ? (arr[arr.length - 1].t || Date.now()) : Date.now());
      const lng = w.side === 'long';
      const checks = [
        ['m085', w.ext085], ['m1', w.ext1], ['m1272', w.ext1272],
        ['m1414', w.ext1414], ['m1886', w.ext1886], ['m2618', w.ext2618]
      ];
      for (const [k, lv] of checks) {
        if (!Number(baseHt[k]) && isFinite(lv) && (lng ? px >= lv : px <= lv)) {
          baseHt[k] = nowT;
        }
      }
      return baseHt;
    };

    let dirty = false;
    if (ext.lastCompleted1414) {
      const lcSrc = ext.lastCompleted1414;
      if (!rec.lastCompleted || rec.lastCompleted.key !== lcSrc.key) {
        rec.lastCompleted = {
          ...lcSrc,
          tf: tfCfg.tf,
          label: tfCfg.label,
          maxBars: tfCfg.maxBars || 0,
          savedAt: Date.now()
        };
        dirty = true;
      } else {
        const needsBackfill = !Number.isFinite(Number(rec.lastCompleted.ext2618)) || !rec.lastCompleted.hitTimes;
        if (needsBackfill) {
          rec.lastCompleted.tA = rec.lastCompleted.tA || lcSrc.tA || 0;
          rec.lastCompleted.tB = rec.lastCompleted.tB || lcSrc.tB || 0;
          rec.lastCompleted.tC = rec.lastCompleted.tC || lcSrc.tC || 0;
          rec.lastCompleted.ext085 = lcSrc.ext085;
          rec.lastCompleted.ext1 = lcSrc.ext1;
          rec.lastCompleted.ext1272 = lcSrc.ext1272;
          rec.lastCompleted.ext1414 = lcSrc.ext1414;
          rec.lastCompleted.ext1886 = lcSrc.ext1886;
          rec.lastCompleted.ext2618 = lcSrc.ext2618;
          rec.lastCompleted.tf = rec.lastCompleted.tf || tfCfg.tf;
          rec.lastCompleted.label = rec.lastCompleted.label || tfCfg.label;
          rec.lastCompleted.maxBars = rec.lastCompleted.maxBars ?? (tfCfg.maxBars || 0);
          dirty = true;
        }
        if (rec.lastCompleted.tracking !== lcSrc.tracking && !lcSrc.tracking) {
          rec.lastCompleted.tracking = false;
          rec.lastCompleted.stoppedAt = lcSrc.stoppedAt || ext.confirmT || Date.now();
          dirty = true;
        }
        const m = _mergeHitTimes(rec.lastCompleted.hitTimes, lcSrc.hitTimes);
        if ((m.changed || needsBackfill) && (rec.lastCompleted.tracking !== false || needsBackfill)) {
          rec.lastCompleted.hitTimes = m.out;
          rec.lastCompleted.hit1414T = m.out.m1414 || rec.lastCompleted.hit1414T || 0;
          rec.lastCompleted.hit1886T = m.out.m1886 || rec.lastCompleted.hit1886T || 0;
          rec.lastCompleted.hit2618T = m.out.m2618 || rec.lastCompleted.hit2618T || 0;
          dirty = true;
        }
      }
    }
    // Nếu đã sang sóng mới (khác key), dừng theo dõi sóng cũ đã lưu
    if (rec.lastCompleted && rec.lastCompleted.key !== wKey && rec.lastCompleted.tracking !== false) {
      rec.lastCompleted.tracking = false;
      rec.lastCompleted.stoppedAt = ext.confirmT || Date.now();
      dirty = true;
    }
    if (isBroken) {
      const brokenAt = ext.invalidatedAT || ext.C?.t || Date.now();
      if (!rec.lastBroken || rec.lastBroken.key !== wKey || rec.lastBroken.trend?.label !== trend.label || rec.lastBroken.proj0618?.status !== proj0618?.status) {
        rec.lastBroken = {
          key: wKey,
          tf: tfCfg.tf,
          label: tfCfg.label,
          maxBars: tfCfg.maxBars || 0,
          side: ext.side,
          pattern: ext.pattern,
          retrace: ext.retrace,
          brokenType: ext.brokenType || 'broken_wick_close',
          brokenAt,
          brokenReason: ext.brokenReason || '',
          A: { price: ext.A.price, t: ext.A.t, label: ext.A.label, kind: ext.A.kind },
          B: { price: ext.B.price, t: ext.B.t, label: ext.B.label, kind: ext.B.kind },
          C: { price: ext.C.price, t: ext.C.t, label: ext.C.label, kind: ext.C.kind },
          trend,
          proj0618,
          extSnapshot: ext,
          savedAt: Date.now()
        };
        rec.lastBrokenT = brokenAt;
        dirty = true;
      }
      if (!rec.current || rec.current.key !== wKey || rec.current.status !== 'broken') {
        rec.current = { key: wKey, side: ext.side, pattern: ext.pattern, C: ext.C.price, ext1414: NaN, status: 'broken' };
        dirty = true;
      }
    } else if (hit1414) {
      const liveHt = _calcLiveHitTimes(ext, curPrice, rec.lastCompleted?.key === wKey ? rec.lastCompleted.hitTimes : null);
      if (!rec.lastCompleted || rec.lastCompleted.key !== wKey) {
        rec.lastCompleted = {
          key: wKey, tf: tfCfg.tf, label: tfCfg.label, maxBars: tfCfg.maxBars || 0,
          side: ext.side, pattern: ext.pattern,
          A: ext.A.price, B: ext.B.price, C: ext.C.price,
          tA: ext.A.t || 0, tB: ext.B.t || 0, tC: ext.C.t || 0,
          ext085: ext.ext085, ext1: ext.ext1, ext1272: ext.ext1272,
          ext1414: ext.ext1414, ext1886: ext.ext1886, ext2618: ext.ext2618,
          hit1414T: liveHt.m1414 || ext.hit1414T || Date.now(),
          hit1886T: liveHt.m1886 || 0,
          hit2618T: liveHt.m2618 || 0,
          hitTimes: liveHt,
          tracking: true,
          stoppedAt: 0,
          savedAt: Date.now()
        };
        dirty = true;
      } else {
        const m = _mergeHitTimes(rec.lastCompleted.hitTimes, liveHt);
        if (m.changed || !rec.lastCompleted.tracking || !isFinite(rec.lastCompleted.ext2618)) {
          rec.lastCompleted.hitTimes = m.out;
          rec.lastCompleted.hit1414T = m.out.m1414 || rec.lastCompleted.hit1414T || 0;
          rec.lastCompleted.hit1886T = m.out.m1886 || 0;
          rec.lastCompleted.hit2618T = m.out.m2618 || 0;
          rec.lastCompleted.ext085 = ext.ext085;
          rec.lastCompleted.ext1 = ext.ext1;
          rec.lastCompleted.ext1272 = ext.ext1272;
          rec.lastCompleted.ext1414 = ext.ext1414;
          rec.lastCompleted.ext1886 = ext.ext1886;
          rec.lastCompleted.ext2618 = ext.ext2618;
          rec.lastCompleted.tracking = true;
          rec.lastCompleted.stoppedAt = 0;
          dirty = true;
        }
      }
      if (!rec.current || rec.current.key !== wKey || rec.current.status !== 'completed_1414') {
        rec.current = { key: wKey, side: ext.side, pattern: ext.pattern, C: ext.C.price, ext1414: ext.ext1414, status: 'completed_1414' };
        dirty = true;
      }
    } else if (!rec.current || rec.current.key !== wKey || rec.current.status !== 'active') {
      rec.current = { key: wKey, side: ext.side, pattern: ext.pattern, C: ext.C.price, ext1414: ext.ext1414, status: 'active' };
      dirty = true;
    }
    if (dirty) { hist[slot] = rec; _fxSaveHist(hist); }

    // V12.9.2 / V13.0: Ưu tiên sóng ĐÃ CHẠM 1.414 trước — không bao giờ lật ngược thành PHÁ SÓNG khi giá đảo chiều về sau
    if (hit1414) {
      return { ...tfCfg, ext, waveKey: wKey, price: curPrice, status: 'done1414', statusLbl: 'ĐÃ CHẠM 1.414', reason: `Đã chạm 1.414 (${fmtP(ext.ext1414)}) · hồi ${(ext.retrace * 100 || 0).toFixed(1)}% — tự cập nhật khi có sóng mới`, pct: Math.max(pct, 60), waveRec: rec, trend };
    }
    if (isBroken) {
      const brkMsg = ext.brokenReason || `Nến đã đóng phá cực A (${fmtP(ext.A?.price ?? ext.sl)}) — chờ sóng mới`;
      const stLbl = ext.brokenType === 'c_broke_a' ? 'C PHÁ A' : 'PHÁ SÓNG';
      return { ...tfCfg, ext, waveKey: wKey, price: curPrice, status: 'expired', statusLbl: stLbl, reason: brkMsg, pct: 0, waveRec: rec, trend };
    }
    if (overExt) {
      return { ...tfCfg, ext, waveKey: wKey, price: curPrice, status: 'overext', statusLbl: 'QUÁ EXT', reason: `Đã vượt 1.886 (${fmtP(ext.ext1886)}), hạn chế đuổi giá`, pct, waveRec: rec, trend };
    }
    if (before085) {
      const rr1 = Math.abs(ext.ext1272 - curPrice) / Math.max(1e-6, Math.abs(curPrice - ext.sl));
      return { ...tfCfg, ext, waveKey: wKey, price: curPrice, status: 'ready', statusLbl: 'VÀO ĐƯỢC', reason: `Trước 0.85 · R:R tới 1.272 ≈ 1:${rr1.toFixed(1)}`, pct, waveRec: rec, trend };
    }
    return { ...tfCfg, ext, waveKey: wKey, price: curPrice, status: 'wait', statusLbl: 'CHỜ / ĐANG CHẠY', reason: `Đang chạy về 1.414 (${fmtP(ext.ext1414)})`, pct, waveRec: rec, trend };
  }

  function renderFibExtLiveCard() {
    const host = $('#fibExtLiveCard');
    if (!host) return;
    const _swBarsCard = Math.max(15, Math.min(300, Math.floor(Number(state.cfg?.swingFibBars) || 50)));
    const tfs = [
      { tf: '4h',  label: 'H4', indKey: 'fibext_h4' },
      { tf: '1h',  label: 'H1', indKey: 'fibext' },
      { tf: '15m', label: 'M15', indKey: 'fibext_m15' },
      { tf: '1d',  label: 'D1', indKey: 'fibext_d1' },
      { tf: '4h',  label: `SW${_swBarsCard} H4`,  indKey: 'fibext_swing50', maxBars: _swBarsCard },
      { tf: '1h',  label: `SW${_swBarsCard} H1`,  indKey: 'fibext_swing50', maxBars: _swBarsCard },
      { tf: '15m', label: `SW${_swBarsCard} M15`, indKey: 'fibext_swing50', maxBars: _swBarsCard }
    ];
    const tickerPrice = state.ticker[state.sym]?.price;
    const rows = tfs.map(c => _fibExtEvalFrame(c, tickerPrice));
    const liveDisp = rows.find(r => isFinite(r.price))?.price;
    const validRows = rows.filter(r => r.status !== 'expired');
    const longs = validRows.filter(r => r.ext && r.ext.side === 'long' && r.status !== 'done1414').length;
    const shorts = validRows.filter(r => r.ext && r.ext.side === 'short' && r.status !== 'done1414').length;
    const doneCnt = validRows.filter(r => r.status === 'done1414').length;

    let bannerCls = 'idle', bannerTag = 'ĐANG QUAN SÁT', bannerText = 'Chưa có khung nào có sóng nến khoá còn hiệu lực.';
    if (longs > 0 && shorts > 0) {
      bannerCls = 'warn';
      bannerTag = `NGƯỢC PHA (${longs}▲ / ${shorts}▼)`;
      bannerText = 'Các khung đang chạy trái chiều — đánh giá độc lập từng khung.';
    } else if (longs + shorts >= 2) {
      bannerCls = 'ok';
      bannerTag = `ĐỒNG THUẬN ${longs + shorts}/${tfs.length} ${longs > 0 ? '▲ BUY' : '▼ SELL'}`;
      bannerText = 'Các khung đang chạy cùng chiều theo nến khoá cứng.';
    } else if (longs + shorts === 1) {
      const only = validRows.find(r => r.status !== 'done1414');
      bannerCls = 'warn';
      bannerTag = `ĐỘC LẬP (${only ? only.label : ''})`;
      bannerText = 'Chỉ 1 khung đang chạy sóng chưa chạm 1.414.';
    } else if (doneCnt > 0) {
      bannerCls = 'mix';
      bannerTag = `ĐÃ CHẠM 1.414 (${doneCnt}/${tfs.length})`;
      bannerText = 'Vẫn tự cập nhật ngay khi có sóng mới (không chờ 1.414).';
    }

    const filter = state.fibExtLiveFilter === 'all' ? 'all' : 'valid';
    const shown = filter === 'all' ? rows : validRows;

    const isSolo = (indKey) => {
      const onM15 = !!state.indicators.fibext_m15;
      const onH1 = state.indicators.fibext !== false;
      const onH4 = !!state.indicators.fibext_h4;
      const onD1 = !!state.indicators.fibext_d1;
      const onSw = !!state.indicators.fibext_swing50;
      const cnt = (onM15 ? 1 : 0) + (onH1 ? 1 : 0) + (onH4 ? 1 : 0) + (onD1 ? 1 : 0) + (onSw ? 1 : 0);
      if (cnt !== 1) return false;
      if (indKey === 'fibext') return onH1;
      return !!state.indicators[indKey];
    };

    const cardsHtml = shown.length ? shown.map(r => {
      const ext = r.ext;
      const dirCls = !ext ? 'none' : (ext.side === 'long' ? 'long' : 'short');
      const dirTxt = !ext ? '—' : (ext.side === 'long' ? '▲ BUY' : '▼ SELL');
      const patTxt = ext ? ext.pattern : 'Chưa có sóng';
      const solo = isSolo(r.indKey);
      const isOn = r.indKey === 'fibext' ? (state.indicators.fibext !== false) : !!state.indicators[r.indKey];
      const lc = r.waveRec?.lastCompleted;
      const cur = r.waveRec?.current;
      return `
        <div class="fx-frame-card st-${r.status} ${solo ? 'is-solo' : ''}">
          <div class="fx-fc-top">
            <div class="fx-fc-left">
              <span class="fx-tf-badge">${r.label}</span>
              <span class="fx-dir-badge ${dirCls}">${dirTxt}</span>
              <span class="fx-wave-pat">${patTxt}</span>
            </div>
            <div class="fx-fc-right">
              <span class="fx-st-pill ${r.status}">${r.statusLbl}</span>
              <button type="button" class="fx-eye-btn ${solo ? 'active' : ''}" data-fx-solo="${r.indKey}" data-fx-tf="${r.tf}" title="Chỉ hiện Swing Fib Ext ${r.label} trên Canvas">${isOn ? '👁' : '🚫'}</button>
            </div>
          </div>
          <div class="fx-track-wrap">
            <div class="fx-track">
              <span class="fx-tick" style="left:20%"></span>
              <span class="fx-tick" style="left:45%"></span>
              <span class="fx-tick" style="left:60%;background:#0284c7;width:2px"></span>
              <span class="fx-tick" style="left:80%"></span>
              <span class="fx-dot ${r.status}" style="left:${r.pct.toFixed(1)}%"></span>
            </div>
            <div class="fx-ticks-lbl"><span>C</span><span>0.85</span><span>1.272</span><span style="color:#0284c7;font-weight:800">1.414</span><span>1.886</span><span>2.618</span></div>
          </div>
          <div class="fx-fc-meta">
            <span>${r.reason}</span>
            ${ext ? `<span class="mono">C: <b>${fmtP(ext.C.price)}</b> · SL: <b style="color:#dc2626">${fmtP(ext.sl)}</b></span>` : ''}
          </div>
          ${ext ? `<div class="fx-abc-strip ${r.status === 'expired' ? 'is-broken' : ''}">
            <span>A: <b class="mono">${fmtP(ext.A.price)}</b>${ext.A.t ? ` (${_fxFmtT(ext.A.t)})` : ''}</span>
            <span>→ B: <b class="mono">${fmtP(ext.B.price)}</b>${ext.B.t ? ` (${_fxFmtT(ext.B.t)})` : ''}</span>
            <span>→ C: <b class="mono">${fmtP(ext.C.price)}</b>${ext.C.t ? ` (${_fxFmtT(ext.C.t)})` : ''}</span>
            <span>· Hồi <b>${((ext.retrace || 0) * 100).toFixed(1)}%</b></span>
            ${r.trend ? `<span class="fx-tr-pill ${r.trend.cls}">${r.trend.label}</span>` : ''}
            ${r.status === 'expired' ? `<button type="button" class="fx-inspect-btn ${(state.fxInspectWave && state.fxInspectWave.sym === state.sym && state.fxInspectWave.tf === r.tf && (Number(state.fxInspectWave.maxBars) || 0) === (Number(r.maxBars) || 0)) ? 'active' : ''}" data-fx-inspect="${r.tf}|${r.maxBars || 0}|${r.label}">${(state.fxInspectWave && state.fxInspectWave.sym === state.sym && state.fxInspectWave.tf === r.tf && (Number(state.fxInspectWave.maxBars) || 0) === (Number(r.maxBars) || 0)) ? '✕ Ẩn sóng cũ' : '👁 Soi sóng cũ'}</button>` : ''}
          </div>` : ''}
          ${lc ? (() => {
            const ht = lc.hitTimes || {};
            const topLbl = ht.m2618 ? '2.618' : (ht.m1886 ? '1.886' : '1.414');
            const topPx = ht.m2618 ? lc.ext2618 : (ht.m1886 ? lc.ext1886 : lc.ext1414);
            const topT = ht.m2618 || ht.m1886 || ht.m1414 || lc.hit1414T || 0;
            const stTxt = lc.tracking === false ? ' · đã chuyển sóng mới' : '';
            return `<div style="font-size:10px;color:#0f766e;margin-top:4px">✔ Vừa hoàn thành ${topLbl}: <b>${lc.pattern}</b> (${lc.side === 'long' ? 'BUY' : 'SELL'} · ${fmtP(topPx)}${topT ? ' · ' + _fxFmtT(topT) : ''}${stTxt})</div>`;
          })() : ''}
          ${cur && cur.status === 'active' ? `<div style="font-size:10px;color:var(--text-2);margin-top:2px">● Sóng hiện tại: <b>${cur.pattern}</b> (C: ${fmtP(cur.C)} → 1.414: ${fmtP(cur.ext1414)})</div>` : ''}
        </div>
      `;
    }).join('') : `<div style="font-size:10.5px;color:var(--text-3);text-align:center;padding:8px 0">Không có khung nào đang hiệu lực. Chuyển sang <b>Tất cả (${tfs.length})</b> để xem đủ ${tfs.map(x => x.label).join('/')}.</div>`;

    const _fxTblStatusHtml = (r) => {
      if (!r || !r.ext) return '<span class="fx-st-mini waitnew">CHỜ SÓNG MỚI</span>';
      if (r.status === 'expired') return `<span class="fx-st-mini broken">${r.ext?.brokenType === 'c_broke_a' ? 'C PHÁ A' : 'PHÁ SÓNG'}</span>`;
      if (r.status === 'done1414') return '<span class="fx-st-mini done">ĐẠT 1.414</span>';
      return '<span class="fx-st-mini valid">CÒN HIỆU LỰC</span>';
    };
    const _fxEndTimeHtml = (r) => {
      const ext = r?.ext;
      if (!ext) return '—';
      if (r.status === 'expired') {
        const tBrk = ext.invalidatedAT || r.waveRec?.lastBrokenT || 0;
        return tBrk ? `<span style="color:#b91c1c">Phá ${_fxFmtT(tBrk)}</span>` : '<span style="color:#b91c1c">Đã phá</span>';
      }
      if (r.status === 'done1414') {
        const tDone = ext.hit1414T || r.waveRec?.lastCompleted?.hit1414T || 0;
        return tDone ? `<span style="color:#0369a1">HT ${_fxFmtT(tDone)}</span>` : '<span style="color:#0369a1">Đạt 1.414</span>';
      }
      return '<span style="color:#047857">Đang chạy</span>';
    };

    const tblRows = rows.map(r => {
      const ext = r.ext;
      if (!ext) {
        return `<tr><td><b>${r.label}</b></td><td>—</td><td>${_fxTblStatusHtml(r)}</td><td class="fx-t-cell">—</td><td class="fx-t-cell">—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td></tr>`;
      }
      const dTxt = ext.side === 'long' ? '<span style="color:#047857;font-weight:800">▲</span>' : '<span style="color:#b91c1c;font-weight:800">▼</span>';
      const confTxt = ext.confirmT ? _fxFmtT(ext.confirmT) : '—';
      return `<tr>
        <td><b>${r.label}</b></td>
        <td>${dTxt}</td>
        <td>${_fxTblStatusHtml(r)}</td>
        <td class="fx-t-cell mono">${confTxt}</td>
        <td class="fx-t-cell mono">${_fxEndTimeHtml(r)}</td>
        <td class="mono">${fmtP(ext.C.price)}</td>
        <td class="mono fx-c-sl">${fmtP(ext.sl)}</td>
        <td class="mono fx-c-tp">${fmtP(ext.ext085)}</td>
        <td class="mono fx-c-tp">${fmtP(ext.ext1)}</td>
        <td class="mono fx-c-tp">${fmtP(ext.ext1272)}</td>
        <td class="mono fx-c-tp" style="color:#0284c7;font-weight:800">${fmtP(ext.ext1414)}</td>
        <td class="mono fx-c-tp">${fmtP(ext.ext1886)}</td>
        <td class="mono fx-c-tp">${fmtP(ext.ext2618)}</td>
      </tr>`;
    }).join('');

    const _prevFxScrollLefts = Array.from(host.querySelectorAll('.fx-tbl-wrap')).map(el => el.scrollLeft || 0);
    host.innerHTML = `
      <div class="fx-live-hd">
        <div>
          <div class="fx-live-title">📐 Fib Ext Trực Tiếp V14.2 (M15 · H1 · H4 · D1 · SW${_swBarsCard} riêng)</div>
          <div class="fx-live-sub">${symMeta().label} · Hồi ≥ <b>${(Math.max(0.1, Math.min(0.786, Number(state.cfg?.fibExtMinRetrace) || 0.236)) * 100).toFixed(1)}%</b> · Nến đóng · ${isFinite(liveDisp) ? `Giá: <b class="mono">${fmtP(liveDisp)}</b>` : 'Đang chờ giá'}</div>
        </div>
        <div class="fx-filter-pills">
          <button type="button" class="fx-pill ${filter === 'valid' ? 'active' : ''}" data-fx-filter="valid">Hiệu lực (${validRows.length})</button>
          <button type="button" class="fx-pill ${filter === 'all' ? 'active' : ''}" data-fx-filter="all">Tất cả (${tfs.length})</button>
        </div>
      </div>
      <div class="fx-live-banner ${bannerCls}">
        <div>
          <span class="fx-banner-tag">${bannerTag}</span>
          <span class="fx-banner-note">${bannerText}</span>
        </div>
      </div>
      <div class="fx-frame-list">${cardsHtml}</div>
      <div class="fx-tbl-wrap">
        <table class="fx-tbl">
          <thead>
            <tr><th>Khung</th><th>Hướng</th><th>Trạng thái</th><th>XN sóng</th><th>HT / Phá</th><th>C</th><th>SL</th><th>0.85</th><th>1</th><th>1.272</th><th style="color:#0284c7">1.414★</th><th>1.886</th><th>2.618</th></tr>
          </thead>
          <tbody>${tblRows}</tbody>
        </table>
      </div>
      ${(() => {
        const brkList = [];
        rows.forEach(r => {
          const lb = r.status === 'expired' && r.ext ? {
            key: r.waveKey, tf: r.tf, label: r.label, maxBars: r.maxBars || 0,
            side: r.ext.side, pattern: r.ext.pattern, retrace: r.ext.retrace,
            brokenType: r.ext.brokenType || 'broken_wick_close',
            brokenAt: r.ext.invalidatedAT || r.ext.C?.t || 0,
            A: r.ext.A, B: r.ext.B, C: r.ext.C,
            trend: r.trend, proj0618: r.ext.proj0618 || null, extSnapshot: r.ext, isCurrent: true
          } : r.waveRec?.lastBroken;
          if (lb && lb.A && lb.B && lb.C) brkList.push(lb);
        });
        if (!brkList.length) return '';
        const brkRows = brkList.map(lb => {
          const isInsp = !!(state.fxInspectWave && state.fxInspectWave.sym === state.sym && state.fxInspectWave.tf === lb.tf && (Number(state.fxInspectWave.maxBars) || 0) === (Number(lb.maxBars) || 0));
          const dirTxt = lb.side === 'long' ? '<span style="color:#047857;font-weight:800">▲BUY</span>' : '<span style="color:#b91c1c;font-weight:800">▼SELL</span>';
          const brkLbl = lb.brokenType === 'c_broke_a' ? 'C phá A' : 'Nến phá A';
          const tr = lb.trend || { label: 'CHỜ XÁC NHẬN', cls: 'neutral', smcTag: '—' };
          return `<tr class="fx-brk-row ${isInsp ? 'is-inspecting' : ''}" data-fx-inspect="${lb.tf}|${lb.maxBars || 0}|${lb.label || lb.tf.toUpperCase()}" title="Chạm để bật/tắt sóng cũ ${lb.label || lb.tf.toUpperCase()} trên biểu đồ">
            <td><b>${lb.label || lb.tf.toUpperCase()}</b><div>${dirTxt}</div></td>
            <td class="mono" style="text-align:left;font-size:8.6px">A:${fmtP(lb.A.price)} → B:${fmtP(lb.B.price)} → C:${fmtP(lb.C.price)}<div style="color:var(--text-3)">${lb.pattern || ''} · hồi ${((lb.retrace || 0) * 100).toFixed(1)}%</div></td>
            <td class="fx-t-cell mono"><span class="fx-st-mini broken">${brkLbl}</span><div>${lb.brokenAt ? _fxFmtT(lb.brokenAt) : '—'}</div></td>
            <td style="text-align:center"><span class="fx-smc-tag">${tr.smcTag || '—'}</span></td>
            <td style="text-align:right"><span class="fx-tr-pill ${tr.cls}">${tr.label}</span></td>
          </tr>`;
        }).join('');
        return `<div class="fx-brk-wrap">
          <div class="fx-brk-hd">
            <span>⚠️ Tóm tắt sóng vừa phá qua (× BOS / CHoCH)</span>
            <span class="fx-brk-sub">Chạm hàng để soi sóng cũ trên chart</span>
          </div>
          <div class="fx-tbl-wrap">
            <table class="fx-tbl">
              <thead>
                <tr><th>Khung</th><th style="text-align:left">A → B → C (% hồi)</th><th>Kiểu / Giờ phá</th><th style="text-align:center">SMC</th><th>Xu hướng</th></tr>
              </thead>
              <tbody>${brkRows}</tbody>
            </table>
          </div>
        </div>`;
      })()}
    `;

    Array.from(host.querySelectorAll('.fx-tbl-wrap')).forEach((el, idx) => { if (_prevFxScrollLefts[idx] > 0) el.scrollLeft = _prevFxScrollLefts[idx]; });

    host.querySelectorAll('[data-fx-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.fibExtLiveFilter = btn.dataset.fxFilter;
        renderFibExtLiveCard();
      });
    });
    host.querySelectorAll('[data-fx-solo]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.fxSolo;
        const alreadySolo = isSolo(target);
        if (alreadySolo) {
          state.indicators[target] = false;
        } else {
          state.indicators.fibext_m15 = (target === 'fibext_m15');
          state.indicators.fibext = (target === 'fibext');
          state.indicators.fibext_h4 = (target === 'fibext_h4');
          state.indicators.fibext_d1 = (target === 'fibext_d1');
          state.indicators.fibext_swing50 = (target === 'fibext_swing50');
        }
        storage.set('t49_inds_v31', state.indicators);
        if ($('#indCount')) $('#indCount').textContent = `(${Object.values(state.indicators).filter(Boolean).length})`;
        renderChart();
        renderFibExtLiveCard();
        if (typeof toast === 'function') {
          toast(alreadySolo ? `Đã tắt lớp Fib Ext ${btn.dataset.fxTf.toUpperCase()}` : `Chỉ hiện Swing Fib Ext ${btn.dataset.fxTf.toUpperCase()} trên Canvas`);
        }
      });
    });

    host.querySelectorAll('.fx-done-wrap [data-sw-tf]').forEach(tr => {
      tr.addEventListener('click', () => {
        const tfTarget = tr.dataset.swTf;
        if (tfTarget && typeof switchTf === 'function') switchTf(tfTarget);
      });
    });

    // V13.0: Bấm nút "Soi sóng cũ" hoặc hàng bảng sóng vừa phá để vẽ lại sóng A-B-C cũ trên Canvas
    host.querySelectorAll('[data-fx-inspect]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const [tfTarget, rawMaxB, lbl] = String(el.dataset.fxInspect || '').split('|');
        const maxB = Number(rawMaxB) || 0;
        const cur = state.fxInspectWave;
        const same = cur && cur.sym === state.sym && cur.tf === tfTarget && (Number(cur.maxBars) || 0) === maxB;
        if (same) {
          state.fxInspectWave = null;
          renderChart();
          renderFibExtLiveCard();
          if (typeof toast === 'function') toast(`Đã ẩn sóng cũ ${lbl || tfTarget.toUpperCase()}`);
          return;
        }
        const matchedRow = rows.find(rr => rr.tf === tfTarget && (Number(rr.maxBars) || 0) === maxB);
        const snapExt = (matchedRow?.status === 'expired' && matchedRow?.ext) ? matchedRow.ext : (matchedRow?.waveRec?.lastBroken?.extSnapshot || null);
        state.fxInspectWave = { sym: state.sym, tf: tfTarget, maxBars: maxB, label: lbl || tfTarget.toUpperCase(), ext: snapExt };
        if (tfTarget && state.tf !== tfTarget && typeof switchTf === 'function') {
          switchTf(tfTarget);
        } else {
          renderChart();
        }
        renderFibExtLiveCard();
        if (typeof toast === 'function') toast(`Đang soi sóng cũ ${lbl || tfTarget.toUpperCase()} trên biểu đồ — bấm lại để ẩn`);
      });
    });

    if (typeof renderSwingFibListCard === 'function') renderSwingFibListCard();
  }

  function renderSwingFibListCard() {
    const host = $('#swingFibListCard');
    if (host) host.remove();
    return;
    const swBars = Math.max(15, Math.min(300, Math.floor(Number(state.cfg?.swingFibBars) || 50)));
    const swTfs = [
      { tf: '5m',  label: 'M5' },
      { tf: '15m', label: 'M15' },
      { tf: '30m', label: 'M30' },
      { tf: '1h',  label: 'H1' },
      { tf: '4h',  label: 'H4' },
      { tf: '1d',  label: 'D1' }
    ];
    const tickerPrice = state.ticker[state.sym]?.price;
    const logKey = 't49_sw_fibext_list_v1';
    let allLog = {};
    try { allLog = storage.get(logKey, {}) || {}; } catch (_) { allLog = {}; }
    const symLog = allLog[state.sym] || {};

    let cntValid = 0, cntDone = 0, cntBroken = 0, cntWait = 0;
    const rows = swTfs.map(t => {
      const ev = _fibExtEvalFrame({ tf: t.tf, label: t.label, indKey: 'fibext_swing50', maxBars: swBars }, tickerPrice);
      const ext = ev.ext;
      let stCls = 'waitnew', stLbl = 'CHỜ SÓNG MỚI', endTxt = '—';
      if (!ext) {
        cntWait++;
      } else if (ev.status === 'expired') {
        stCls = 'broken'; stLbl = ext?.brokenType === 'c_broke_a' ? 'C PHÁ A' : 'PHÁ SÓNG';
        const tBrk = ext.invalidatedAT || 0;
        endTxt = tBrk ? `<span style="color:#b91c1c">Phá ${_fxFmtT(tBrk)}</span>` : '<span style="color:#b91c1c">Đã phá A</span>';
        cntBroken++;
      } else if (ev.status === 'done1414') {
        stCls = 'done'; stLbl = 'ĐẠT 1.414';
        const tDone = ext.hit1414T || 0;
        endTxt = tDone ? `<span style="color:#0369a1">HT ${_fxFmtT(tDone)}</span>` : '<span style="color:#0369a1">Đạt 1.414</span>';
        cntDone++;
      } else {
        stCls = 'valid'; stLbl = 'CÒN HIỆU LỰC';
        endTxt = '<span style="color:#047857">Đang chạy</span>';
        cntValid++;
      }
      const confT = ext?.confirmT || 0;
      symLog[t.tf] = {
        tf: t.tf, label: t.label, bars: swBars,
        side: ext?.side || null, pattern: ext?.pattern || '',
        status: stLbl, confirmT: confT,
        hit1414T: ext?.hit1414T || 0, invalidatedAT: ext?.invalidatedAT || 0,
        updatedAt: Date.now()
      };
      return { ...t, ev, ext, stCls, stLbl, confT, endTxt };
    });

    allLog[state.sym] = symLog;
    try { storage.set(logKey, allLog); } catch (_) {}

    const trHtml = rows.map(r => {
      const ext = r.ext;
      const isCur = state.tf === r.tf;
      const badgeTf = `<b style="${isCur ? 'color:#be123c' : ''}">${r.label}</b><div style="font-size:8.5px;color:var(--text-3)">SW${swBars}</div>`;
      if (!ext) {
        return `<tr class="fx-sw-row" data-sw-tf="${r.tf}">
          <td>${badgeTf}</td><td>—</td>
          <td><span class="fx-st-mini ${r.stCls}">${r.stLbl}</span></td>
          <td class="fx-t-cell mono">—</td><td class="fx-t-cell mono">—</td>
          <td>—</td><td>—</td><td>—</td><td>—</td><td>—</td>
        </tr>`;
      }
      const dTxt = ext.side === 'long' ? '<span style="color:#047857;font-weight:800">▲</span>' : '<span style="color:#b91c1c;font-weight:800">▼</span>';
      const _trMini = r.ev?.trend ? `<div style="margin-top:2px"><span class="fx-tr-pill ${r.ev.trend.cls}" style="font-size:7.8px;padding:1px 4px">${r.ev.trend.label}</span></div>` : '';
      const _abcTip = `A:${fmtP(ext.A.price)} B:${fmtP(ext.B.price)} C:${fmtP(ext.C.price)} (hồi ${((ext.retrace || 0) * 100).toFixed(1)}%)`;
      return `<tr class="fx-sw-row" data-sw-tf="${r.tf}" data-sw-broken="${r.stCls === 'broken' ? '1' : '0'}" title="Chạm để mở khung ${r.label} kèm SWING ${swBars}n · ${_abcTip}">
        <td>${badgeTf}</td>
        <td>${dTxt}</td>
        <td><span class="fx-st-mini ${r.stCls}">${r.stLbl}</span>${_trMini}</td>
        <td class="fx-t-cell mono">${r.confT ? _fxFmtT(r.confT) : '—'}</td>
        <td class="fx-t-cell mono">${r.endTxt}</td>
        <td class="mono">${fmtP(ext.C.price)}</td>
        <td class="mono fx-c-sl">${fmtP(ext.sl)}</td>
        <td class="mono fx-c-tp">${fmtP(ext.ext085)}</td>
        <td class="mono fx-c-tp">${fmtP(ext.ext1)}</td>
        <td class="mono fx-c-tp">${fmtP(ext.ext1272)}</td>
        <td class="mono fx-c-tp" style="color:#0284c7;font-weight:800">${fmtP(ext.ext1414)}</td>
        <td class="mono fx-c-tp">${fmtP(ext.ext1886)}</td>
        <td class="mono fx-c-tp">${fmtP(ext.ext2618)}</td>
      </tr>`;
    }).join('');

    const _prevSwScrollLeft = host.querySelector('.fx-tbl-wrap')?.scrollLeft || 0;
    host.innerHTML = `
      <div class="fx-live-hd">
        <div>
          <div class="fx-live-title">📌 Danh sách SWING FIBONACCI EXT (${swBars} nến)</div>
          <div class="fx-live-sub">${symMeta().label} · Tự động M5 · M15 · M30 · H1 · H4 · D1 · Chạm hàng để xem biểu đồ</div>
        </div>
      </div>
      <div class="fx-sw-pills">
        <span class="fx-st-mini valid">Còn hiệu lực: ${cntValid}</span>
        <span class="fx-st-mini done">Đạt 1.414: ${cntDone}</span>
        <span class="fx-st-mini broken">Phá sóng: ${cntBroken}</span>
        <span class="fx-st-mini waitnew">Chờ sóng mới: ${cntWait}</span>
      </div>
      <div class="fx-tbl-wrap">
        <table class="fx-tbl">
          <thead>
            <tr><th>Khung</th><th>Hướng</th><th>Trạng thái</th><th>XN sóng</th><th>HT / Phá</th><th>C</th><th>SL</th><th>0.85</th><th>1</th><th>1.272</th><th style="color:#0284c7">1.414★</th><th>1.886</th><th>2.618</th></tr>
          </thead>
          <tbody>${trHtml}</tbody>
        </table>
      </div>
    `;

    const _newSwWrap = host.querySelector('.fx-tbl-wrap');
    if (_newSwWrap && _prevSwScrollLeft > 0) _newSwWrap.scrollLeft = _prevSwScrollLeft;

    host.querySelectorAll('[data-sw-tf]').forEach(tr => {
      tr.addEventListener('click', () => {
        const tfTarget = tr.dataset.swTf;
        const isBrk = tr.dataset.swBroken === '1';
        if (!state.indicators.fibext_swing50) {
          state.indicators.fibext_swing50 = true;
          storage.set('t49_inds_v31', state.indicators);
        }
        if (isBrk) {
          const mr = rows.find(rr => rr.tf === tfTarget);
          state.fxInspectWave = { sym: state.sym, tf: tfTarget, maxBars: swBars, label: `SW${swBars} ${tfTarget.toUpperCase()}`, ext: mr?.ext || null };
        }
        if (typeof switchTf === 'function') switchTf(tfTarget);
        if (typeof toast === 'function') toast(isBrk ? `Đang soi sóng cũ ${tfTarget.toUpperCase()} · SWING ${swBars}n` : `Đã mở ${tfTarget.toUpperCase()} · SWING ${swBars}n`);
      });
    });
  }

  function renderSignalsPanel() {
    const activeSigTf = state.sigTf || state.tf;
    const sigTfs = ['15m', '30m', '45m', '1h', '2h', '4h', '1d', '1w'];
    const sigTfBarHtml = `<div class="sig-tf-bar">${sigTfs.map(t => {
      const s = evaluateSignal(state.sym, t);
      let cls = '';
      let evTxt = '—';
      if (s) {
        if (s.status === 'valid') {
          cls = s.side === 'long' ? 'stf-valid-long' : 'stf-valid-short';
          evTxt = `${s.side === 'long' ? '▲' : '▼'} ${s.score}/7`;
        } else if (s.status === 'wait') {
          cls = 'stf-wait';
          evTxt = `Chờ ${s.score}/7`;
        } else {
          evTxt = `Bỏ ${s.score}/7`;
        }
      }
      return `<button type="button" class="sig-tf-btn ${cls} ${t === activeSigTf ? 'active' : ''}" data-sigtf="${t}"><span class="stf-name">${TF_LBL[t]}</span><span class="stf-eval">${evTxt}</span></button>`;
    }).join('')}</div>`;
    const sig = evaluateSignal(state.sym, activeSigTf);
    renderFibExtLiveCard();
    renderIndicatorConfluenceCard();
    if (!sig) {
      $('#activeSignalCard').innerHTML = `<div class="verdict-box">
        <div style="font-weight:800;font-size:13px">${symMeta().label} · ${TF_LBL[activeSigTf]}</div>
        ${sigTfBarHtml}
        <div style="font-size:11.5px;color:var(--text-3)">Đang tải nến khung ${TF_LBL[activeSigTf]}…</div>
      </div>`;
      $$('[data-sigtf]').forEach(b => b.addEventListener('click', () => selectSignalTf(b.dataset.sigtf)));
      return;
    }
    logLiveSignalIfValid(sig);
    const boxCls = sig.status === 'valid' ? (sig.side === 'long' ? 'valid-long' : 'valid-short') : (sig.status === 'wait' ? 'wait' : '');
    const badgeCls = sig.status === 'valid' ? sig.side : sig.status;
    const tfBias = getBias(state.candles[keyOf(state.sym, activeSigTf)] || []);
    const tfBiasTxt = tfBias === 'up' ? '<span class="up">↑ Tăng</span>' : (tfBias === 'dn' ? '<span class="down">↓ Giảm</span>' : '<span class="gold">→ Đi ngang</span>');
    const curPriceNow = state.ticker[state.sym]?.price || sig.entry;
    $('#activeSignalCard').innerHTML = `
      <div class="verdict-box ${boxCls}">
        <div class="v-head">
          <div>
            <div style="font-weight:800;font-size:13.5px">${symMeta().label} · ${TF_LBL[activeSigTf]}</div>
            <div style="font-size:11px;color:var(--text-2)">${sig.side === 'long' ? 'Ưu tiên MUA (Long)' : 'Ưu tiên BÁN (Short)'} · ${sig.mtfSummary}</div>
          </div>
          <span class="v-badge ${badgeCls}">${sig.statusLbl} ${sig.score}/7 · ${sig.grade || 'B'}</span>
        </div>
        ${sigTfBarHtml}
        <div class="sig-tf-status">
          <span>Trạng thái <b>${TF_LBL[activeSigTf]}</b>: ${tfBiasTxt}</span>
          <span>Giá hiện tại: <b class="mono">${fmtP(curPriceNow)}</b></span>
        </div>
      ${(() => {
        const cf = calcTrendContinuationFromHistory(state.sym, activeSigTf);
        const sw = detectSidewayTargetDir(state.candles[keyOf(state.sym, activeSigTf)] || []);
        return `<div class="cont-pill ${cf.dir}">🔮 Dự đoán lịch sử: ${cf.label} (${cf.prob}%) · ${cf.basis}</div>` +
          (sw.isSideway ? `<div class="sw-pill">↔ Đang biên hẹp/Sideway · ${sw.label} (${sw.conf}%) · RSI ${sw.rsi}${sw.atrExpanding ? ' · ATR mở rộng' : ''}</div>` : '') + (checkNewDayOrKillzoneRefresh(false) || state._lastKzRefreshMsg ? `<div class="kz-refresh-pill">🔄 ${state._lastKzRefreshMsg || getActiveKillzoneUtc7().label}</div>` : '') + (() => { const ez = checkEmaPullbackZone(state.candles[keyOf(state.sym, activeSigTf)] || [], (state.candles[keyOf(state.sym, activeSigTf)] || []).length - 1, sig.side === 'long', getAtrForTf(state.sym, activeSigTf, 14).atr); const _arrIct = state.candles[keyOf(state.sym, activeSigTf)] || []; const _ictNow = detectIctSmcSetups(_arrIct, _arrIct.length - 1, sig.side === 'long', getAtrForTf(state.sym, activeSigTf, 14).atr, Boolean(sig.matchFvg), Boolean(sig.matchOb)); return (ez.nearZone ? `<div class="ema-pill ${ez.strongRetrace ? 'warn' : ''}">EMA: ${ez.label}</div>` : '') + (_ictNow ? `<div class="ict-pill">⚡ ${_ictNow.name} (${_ictNow.grade})</div>` : ''); })();
      })()}
        <div class="v-levels">
          <div class="v-lv"><span>Entry đề xuất</span><b>${fmtP(sig.entry)}</b></div>
          <div class="v-lv"><span>SL (${sig.matchOb ? (sig.side === 'long' ? 'dưới OB' : 'trên OB') : 'theo vùng'})</span><b class="down">${fmtP(sig.sl)}</b></div>
          <div class="v-lv"><span>TP1 · ${sig.tp1Label}</span><b class="up">${fmtP(sig.tp1)}</b></div>
          <div class="v-lv"><span>TP2 · ${sig.tp2Label}</span><b class="up">${fmtP(sig.tp2)}</b></div>
          <div class="v-lv" style="grid-column:span 2"><span>TP3 · ${sig.tp3Label}</span><b class="up">${fmtP(sig.tp3)}</b></div>
        </div>
        ${sig.matchOb && sig.ltfObRx ? `
        <div style="margin-top:7px;padding:6px 8px;border-radius:6px;background:var(--bg-2);border:1px solid var(--line)">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;margin-bottom:3px">
            <span style="font-weight:700;color:var(--text-2)">OB Hold Score (${TF_LBL[sig.ltfObRx.ltfKey] || sig.ltfObRx.ltfKey})</span>
            <span class="acc-pill ${sig.ltfObRx.holdTone}">${sig.ltfObRx.holdScore}% · ${sig.ltfObRx.holdLabel}</span>
          </div>
          <div class="acc-meter" style="margin:3px 0 4px"><i style="width:${sig.ltfObRx.holdScore}%;background:${sig.ltfObRx.holdScore >= 65 ? 'var(--up)' : (sig.ltfObRx.holdScore >= 40 ? 'var(--gold)' : 'var(--down)')}"></i></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:2px 8px;font-size:9.8px;color:var(--text-3)">
            ${sig.ltfObRx.breakdown.map(b => `<span>${b.label}: <b style="color:${b.score >= b.max * 0.5 ? 'var(--text)' : 'var(--down-t)'}">${b.score}/${b.max}</b></span>`).join('')}
          </div>
        </div>` : ''}
        <div class="v-reason ${sig.status === 'valid' ? 'ok' : ((sig.ltfObRx && sig.ltfObRx.obBroken) ? 'warn' : '')}">${sig.reason}</div>
        <div class="act-row">
          <button class="btn-primary" id="btnApplySigChart">↗ Vẽ lên Canvas</button>
          <button class="btn-sec" id="btnCopySig">📋 Chép Entry/SL/TP</button>
        </div>
        <button class="btn-sec" id="btnSendSigPaper" style="width:100%;margin-top:6px">🌍 Đối chiếu Vĩ mô · Lạm phát &amp; DXY</button>
      </div>
    `;
    $('#btnApplySigChart').addEventListener('click', () => applySignalToChart(sig));
    $('#btnCopySig').addEventListener('click', () => {
      const txt = `${symMeta().label} ${TF_LBL[activeSigTf]} | ${sig.side.toUpperCase()} (${sig.statusLbl} ${sig.score}/7)\nEntry (${sig.entryType}): ${fmtP(sig.entry)}\nSL: ${fmtP(sig.sl)}\nTP1 (${sig.tp1Label}): ${fmtP(sig.tp1)}\nTP2 (${sig.tp2Label}): ${fmtP(sig.tp2)}\nTP3 (${sig.tp3Label}): ${fmtP(sig.tp3)}`;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(() => toast('Đã sao chép Entry / SL / TP')).catch(() => fallbackCopy(txt));
      } else { fallbackCopy(txt); }
    });
    $$('[data-sigtf]').forEach(b => b.addEventListener('click', () => selectSignalTf(b.dataset.sigtf)));
    $('#btnSendSigPaper').addEventListener('click', () => {
      switchSideTab('macro');
      if (window.XAUPRO_MACRO?.render) window.XAUPRO_MACRO.render();
      toast('Đã mở dữ liệu Lạm phát Mỹ & chỉ số DXY');
    });

    renderSmcEntryFilter();
    if ($('#sigScoreLbl')) $('#sigScoreLbl').textContent = `${sig.score}/7`;
    if ($('#sigChecklist')) $('#sigChecklist').innerHTML = '';

    $('#dataTech').innerHTML = `
      <div class="kv-row"><span>EMA 50</span><b>${fmtP(sig.e50)}</b></div>
      <div class="kv-row"><span>RSI 14</span><b>${sig.rsi.toFixed(1)}</b></div>
      <div class="kv-row"><span>ATR 14 (${TF_LBL[activeSigTf]})</span><b>${fmtP(getAtrForTf(state.sym, activeSigTf, 14).atr || sig.atr)}</b></div>
      <div class="kv-row"><span>FVG / OTE gần</span><b>${sig.fvgLabel}</b></div>
      <div class="kv-row"><span>Thanh khoản</span><b>${sig.liqLabel}</b></div>
      ${(() => { const _db = computeDailyBias(state.sym); return _db ? `<div class="kv-row"><span>Bias Daily</span><b><span class="bias-pill ${_db.bias}">${_db.label}</span></b></div>` : ''; })()}
    `;

    // Multi-TF ATR 14 table inside Data tab
    const atrBox = $('#atrTfTable');
    if (atrBox) {
      const atrTfs = ['5m', '15m', '30m', '45m', '1h', '2h', '4h', '1d', '1w'];
      atrBox.innerHTML = `<table class="atr-tbl">
        <thead><tr><th>Khung</th><th>ATR 14</th><th>% giá</th><th>SL tối thiểu</th><th>TP1 (1.5R)</th></tr></thead>
        <tbody>
          ${atrTfs.map(t => {
            const info = getAtrForTf(state.sym, t, 14);
            return `<tr class="${t === state.tf ? 'atr-active' : ''}">
              <td><b>${TF_LBL[t]}</b></td>
              <td>${info.ok ? fmtP(info.atr) : '—'}</td>
              <td>${info.ok ? info.atrPct.toFixed(2) + '%' : '—'}</td>
              <td class="down">${fmtP(info.minSl)}</td>
              <td class="up">${fmtP(info.minTp1)}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>`;
    }
    // Killzone status (UTC+7)
    const h = (new Date().getUTCHours() + 7) % 24;
    let kz = 'Ngoài Killzone', kzCol = 'var(--text-3)';
    if (h >= 14 && h < 17) { kz = '● London KZ'; kzCol = 'var(--up-t)'; }
    else if (h >= 19 && h < 23) { kz = '● NY KZ'; kzCol = 'var(--gold)'; }
    else if (h >= 7 && h < 14) { kz = 'Phiên Á'; kzCol = 'var(--blue)'; }
    $('#killzoneBadge').innerHTML = `<span style="color:${kzCol};font-weight:700">${kz}</span>`;
  }

  function applySignalToChart(sig) {
    pushUndo();
    const arr = getActiveCandles();
    const i1 = Math.max(0, arr.length - 14);
    const i2 = Math.max(i1 + 10, arr.length - 1);
    getDraws(sig.sym).push({
      id: uid(),
      type: sig.side,
      i1, i2,
      entry: sig.entry,
      sl: sig.sl,
      tp: sig.tp2 || sig.tp1
    });
    state.hideDraw = false;
    state.viewOffset = 0;
    state.viewCount = Math.max(60, Math.min(arr.length, 95));
    state.pricePadScale = 1.25;
    saveDraws();
    if (state.chartMode === 'tv') setChartMode('canvas');
    setTimeout(renderChart, 60);
    toast(`Đã vẽ setup ${sig.side.toUpperCase()} lên SMC Canvas`);
  }

  function computeAllSignalsTable() {
    const rows = [];
    for (const s of SYMBOLS) {
      for (const tf of ['15m', '1h', '4h']) {
        const sig = evaluateSignal(s.id, tf);
        if (sig) rows.push(sig);
      }
    }
    rows.sort((a, b) => b.score - a.score);
    state.allSignals = rows;
    renderFullSignalsTable();
  }

  function renderFullSignalsTable() {
    const filtered = state.allSignals.filter(r => {
      if (state.sigFilter === 'valid') return r.status === 'valid';
      if (state.sigFilter === 'long') return r.side === 'long';
      if (state.sigFilter === 'short') return r.side === 'short';
      return true;
    });
    if (!filtered.length) {
      $('#fullSigTbody').innerHTML = '<tr><td colspan="15" style="text-align:center;color:var(--text-3);padding:20px">Không có tín hiệu phù hợp bộ lọc hiện tại.</td></tr>';
      return;
    }
    $('#fullSigTbody').innerHTML = filtered.map((r, i) => {
      const bCls = r.status === 'valid' ? r.side : r.status;
      return `<tr>
        <td><b>${symMeta(r.sym).label}</b></td>
        <td>${TF_LBL[r.tf]}</td>
        <td><span class="v-badge ${bCls}">${r.statusLbl}</span></td>
        <td><b>${r.score}/7</b></td>
        <td><span class="acc-pill ${r.accuracyPct >= 70 ? 'high' : (r.accuracyPct >= 45 ? 'mid' : 'low')}">${r.accuracyPct || 0}%</span></td>
        <td class="${r.side === 'long' ? 'up' : 'down'}"><b>${r.side === 'long' ? '▲ LONG' : '▼ SHORT'}</b></td>
        <td>${fmtP(r.entry, r.sym)}</td>
        <td class="down">${fmtP(r.sl, r.sym)}</td>
        <td class="up">${fmtP(r.tp1, r.sym)}</td>
        <td class="up">${fmtP(r.tp2, r.sym)}</td>
        <td class="up">${fmtP(r.tp3 ?? r.tp2, r.sym)}</td>
        <td>${r.mtfSummary}</td>
        <td>${r.fvgLabel}</td>
        <td>${r.liqLabel}</td>
        <td><button class="btn-sec" style="height:25px;font-size:11px;padding:0 8px" data-jump="${r.sym}|${r.tf}">Xem & Vẽ</button></td>
      </tr>`;
    }).join('');
    $$('#fullSigTbody [data-jump]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const [sym, tf] = btn.dataset.jump.split('|');
        closeModal('modalSignals');
        state.sym = sym; state.tf = tf;
        await loadAllForCurrent();
        const sig = evaluateSignal(sym, tf);
        if (sig) applySignalToChart(sig);
      });
    });
  }

  // ==================== SIGNAL HISTORY (100 GẦN NHẤT) ====================
  // Gộp 2 nến M5 thành nến M10 chuẩn UTC để lọc đảo chiều mạnh ưu tiên M10/M15
  function build10mFrom5m(m5) {
    if (!Array.isArray(m5) || m5.length < 2) return [];
    const out = [];
    for (let i = 0; i < m5.length; i++) {
      const b = m5[i];
      const bucket = Math.floor(b.t / 600000) * 600000;
      const last = out[out.length - 1];
      if (!last || last.t !== bucket) {
        out.push({ t: bucket, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0 });
      } else {
        if (b.h > last.h) last.h = b.h;
        if (b.l < last.l) last.l = b.l;
        last.c = b.c;
        last.v += (b.v || 0);
      }
    }
    return out;
  }

  // Cho phép ngược hướng MTF nếu nến khung nhỏ (ưu tiên M10, M15) đảo chiều mạnh VÀ chạm/trùng đường EMA (20/34/50/89/200)
  function checkCounterMtfReversalWithEma(sym, entryTime, isLong, curArr, curIdx) {
    const c = curArr[curIdx];
    if (!c) return { ok: false, tag: '' };
    const m5 = state.candles[keyOf(sym, '5m')] || [];
    const m10 = build10mFrom5m(m5);
    const m15 = state.candles[keyOf(sym, '15m')] || [];
    const checkTf = (tfArr, tfLbl) => {
      if (!tfArr || tfArr.length < 35) return null;
      let idx = -1;
      for (let k = tfArr.length - 1; k >= 2; k--) {
        if (tfArr[k].t <= entryTime) { idx = k; break; }
      }
      if (idx < 25) return null;
      const bar = tfArr[idx], prev = tfArr[idx - 1];
      const rng = Math.max(1e-6, bar.h - bar.l);
      const body = Math.abs(bar.c - bar.o);
      const lw = (Math.min(bar.o, bar.c) - bar.l) / rng;
      const uw = (bar.h - Math.max(bar.o, bar.c)) / rng;
      const atrLocal = calcATR(tfArr.slice(Math.max(0, idx - 20), idx + 1), 14).slice(-1)[0] || (rng * 1.1);
      const strongRev = isLong
        ? ((bar.c > bar.o && prev.c < prev.o && bar.c >= prev.o && body >= atrLocal * 0.72) || (lw >= 0.48 && bar.c >= bar.o) || (bar.c > bar.o && body >= atrLocal * 0.90 && body / rng >= 0.62))
        : ((bar.c < bar.o && prev.c > prev.o && bar.c <= prev.o && body >= atrLocal * 0.72) || (uw >= 0.48 && bar.c <= bar.o) || (bar.c < bar.o && body >= atrLocal * 0.90 && body / rng >= 0.62));
      if (!strongRev) return null;
      // Kiểm tra trùng cụm đường EMA (20/34/50/89/200)
      const slice = tfArr.slice(Math.max(0, idx - 210), idx + 1);
      const tol = Math.max(atrLocal * 0.50, bar.c * 0.0012);
      for (const per of [20, 34, 50, 89, 200]) {
        if (slice.length < per) continue;
        const emaVal = calcEMA(slice, per).slice(-1)[0];
        if (!emaVal) continue;
        if (bar.l - tol <= emaVal && bar.h + tol >= emaVal) {
          return `${tfLbl}·EMA${per}`;
        }
      }
      return null;
    };
    const r10 = checkTf(m10, 'M10');
    if (r10) return { ok: true, tag: `Đảo chiều ${r10}` };
    const r15 = checkTf(m15, 'M15');
    if (r15) return { ok: true, tag: `Đảo chiều ${r15}` };
    return { ok: false, tag: '' };
  }

  function buildRecentSignalHistoryForSym(sym, limit = 100, setup = 'h4') {
    if (sym === 'PAXGUSDT' && !isXauSourceUnified()) return [];
    const items = [];
    const _tfSpecV126 = getSetupTfSpec(setup); // V12.6 P0: Nguồn mapping duy nhất (loại bỏ H2 khỏi active path)
    const tfs = [_tfSpecV126.entryTf];
    const setupAtrTf = _tfSpecV126.atrTf;
    // 1. Live logged signals for this specific symbol & setup
    for (const s of (state.sigHistory || [])) {
      if (s.sym === sym && isSignalPriceSane(s) && inferSetupForLiveSignal(s) === setup) {
        items.push({ ...s, setup });
      }
    }

    // 2. Backfill lịch sử không dùng bias tương lai (chỉ dựa vào quá khứ tại đúng nến i)
    for (const tf of tfs) {
        const arr = state.candles[keyOf(sym, tf)] || [];
        if (arr.length < 65) continue;
        const atrArr = calcATR(arr, 14);
        const ema50 = calcEMA(arr, 50);
        const ema20 = calcEMA(arr, 20);
        const rsiArr = calcRSI(arr, 14);
        const macdObj = calcMACD(arr, 12, 26, 9);
        const _h1ArrFilt = state.candles[keyOf(sym, '1h')] || [];
        const _h1Ema14Filt = calcEMA(_h1ArrFilt, 14);
        const _h1Rsi14Filt = calcRSI(_h1ArrFilt, 14);
        // V10.4 P0: Chỉ dùng nến H1 ĐÃ ĐÓNG hoàn toàn trước thời điểm M15 (chống look-ahead)
        const _getH1IdxAtFilt = (targetT) => {
          for (let _k = _h1ArrFilt.length - 1; _k >= 0; _k--) {
            if ((_h1ArrFilt[_k].t + 3600000) <= targetT) return _k;
          }
          return -1;
        };
        let lastEntryIdx = -99;
        let tfHasOpen = false;
        for (let i = 52; i < arr.length - 2; i += 1) {
          if (i - lastEntryIdx < 6) continue;
          const c = arr[i], p = arr[i - 1];
          // V196/V12.6: Không lọc giờ chết (isDeadHourUtc7() luôn trả về false)
          const atr = atrArr[i] || (c.c * 0.004);
          const e50 = ema50[i] || c.c;
          const e50Prev = ema50[i - 8] || e50;
          const e20 = ema20[i] || c.c;
          const rsi = rsiArr[i] || 50;
          const body = Math.abs(c.c - c.o);
          const rng = Math.max(1e-6, c.h - c.l);
          // Đồng thuận xu hướng HTF tại đúng thời điểm quá khứ + nhận diện hướng sideway (tránh đánh ngược trend gây SL)
          const htfArrForSetup = state.candles[keyOf(sym, setupAtrTf)] || [];
          const htfBiasAtT = getHtfBiasAtTime(htfArrForSetup, c.t);
          const swAtI = detectSidewayTargetDir(arr, i);
          let isLong = e20 >= e50;
          if (swAtI.isSideway && swAtI.dir !== 'flat') {
            isLong = swAtI.dir === 'up';
          }
          // Cho phép ngược hướng MTF nếu nến khung nhỏ (ưu tiên M10/M15) đảo chiều mạnh VÀ trùng đường EMA
          let counterMtfTag = '';
          const isCounterMtf = (htfBiasAtT === 'up' && !isLong) || (htfBiasAtT === 'dn' && isLong);
          // V122: Cấm tuyệt đối đánh ngược xu hướng H4 (Strict Trend)
          if (isCounterMtf) continue;
          // V7.2: Lọc thêm H1 giá so với EMA14 + RSI14 khung H1 so với mốc 50 (tăng WR H4/M15 lên ~55.4%, PF 1.52)
          if (_h1ArrFilt.length >= 20) {
            const _h1i = _getH1IdxAtFilt(c.t);
            if (_h1i >= 0 && _h1Ema14Filt[_h1i] != null && _h1Rsi14Filt[_h1i] != null) {
              if (isLong && (_h1ArrFilt[_h1i].c <= _h1Ema14Filt[_h1i] || _h1Rsi14Filt[_h1i] <= 50)) continue;
              if (!isLong && (_h1ArrFilt[_h1i].c >= _h1Ema14Filt[_h1i] || _h1Rsi14Filt[_h1i] >= 50)) continue;
            }
          }
          // Tránh vào ngược nhịp hồi mạnh tại cụm EMA 20/34/50/89/200
          const emaZoneI = checkEmaPullbackZone(arr, i, isLong, atr);
          if (emaZoneI.blockEntry) continue;
          const pastWin = arr.slice(Math.max(0, i - 20), i - 2);
          const prevHigh20 = pastWin.length ? Math.max(...pastWin.map(b => b.h)) : c.h;
          const prevLow20 = pastWin.length ? Math.min(...pastWin.map(b => b.l)) : c.l;
          const mid20 = (prevHigh20 + prevLow20) / 2;
          const slopeOk = isLong ? (e50 >= e50Prev) : (e50 <= e50Prev);
          const trendOk = slopeOk && (isLong ? (c.c >= e50 && c.c >= mid20 * 0.996) : (c.c <= e50 && c.c <= mid20 * 1.004));
          const rsiOk = isLong ? (rsi >= 36 && rsi <= 68) : (rsi <= 64 && rsi >= 32);
          const pullbackOk = Math.abs(c.c - e20) <= atr * 2.0;
          const prevHighs = Math.max(arr[i - 2].h, arr[i - 3].h, arr[i - 4].h, p.h);
          const prevLows = Math.min(arr[i - 2].l, arr[i - 3].l, arr[i - 4].l, p.l);
          const sweepLike = isLong
            ? (c.l < prevLows && c.c > p.l)
            : (c.h > prevHighs && c.c < p.h);
          const dispLike = isLong ? (c.c > c.o && body >= atr * 0.7) : (c.c < c.o && body >= atr * 0.7);
          const lw = (Math.min(c.o, c.c) - c.l) / rng;
          const uw = (c.h - Math.max(c.o, c.c)) / rng;
          const confirmCandle = isLong
            ? ((c.c > c.o && p.c < p.o && c.c >= p.o) || (lw >= 0.4 && c.c >= c.o) || (c.c > c.o && body / rng >= 0.52))
            : ((c.c < c.o && p.c > p.o && c.c <= p.o) || (uw >= 0.4 && c.c <= c.o) || (c.c < c.o && body / rng >= 0.52));
          const entry = c.c;
          // Tìm FVG / OB gần nhất TRƯỚC khi lọc ICT/SMC để tránh tín hiệu ảo làm tuột Winrate (đặc biệt M5·H1)
          let nearFvg = null, nearOb = null;
          for (let k = i; k >= Math.max(2, i - 14); k--) {
            if (!nearFvg) {
              if (isLong && arr[k].l > arr[k - 2].h) nearFvg = { origBot: arr[k - 2].h, origTop: arr[k].l };
              if (!isLong && arr[k].h < arr[k - 2].l) nearFvg = { origBot: arr[k].h, origTop: arr[k - 2].l };
            }
            if (!nearOb && k >= 1) {
              if (isLong && arr[k - 1].c < arr[k - 1].o && arr[k].c > arr[k - 1].h) nearOb = { bot: arr[k - 1].l, top: arr[k - 1].h };
              if (!isLong && arr[k - 1].c > arr[k - 1].o && arr[k].c < arr[k - 1].l) nearOb = { bot: arr[k - 1].l, top: arr[k - 1].h };
            }
            if (nearFvg && nearOb) break;
          }
          // V5.3: Bắt buộc ưu tiên OB mới + tín hiệu MSS rõ ràng theo đúng hướng lệnh
          // V6.5 (Tối ưu Cân bằng): Không cho phân kỳ M15 lật chiều ngược H4 ngay sau bộ lọc HTF (đã tách riêng 1H PK kép)
          const _divSig = null;
          const _subWin = arr.slice(Math.max(0, i - 45), i + 1);
          const _subStruct = detectStructure(_subWin, Math.min(4, state.cfg?.swingLen || 5));
          const _hasMss = Boolean(_subStruct.events.slice(-4).some(e => (e.isMss || e.type === 'choch') && (isLong ? e.dir === 'up' : e.dir === 'dn')));
          const _freshObs = detectOBs(_subWin, 1.05, 6);
          const _obMaxIdx = _subWin.length - 1;
          // Fix bug: detectOBs() trả về o.type ('bull'|'bear'), không phải o.dir
          const _hasNewOb = Boolean(nearOb || _freshObs.some(o => (isLong ? o.type === 'bull' : o.type === 'bear') && (_obMaxIdx - (o.idx ?? 0)) <= 12));
          const _obMssOk = _hasNewOb && _hasMss;
          const _preIct = detectIctSmcSetups(arr, i, isLong, atr, nearFvg, nearOb);
          const _stdOk = trendOk && rsiOk && pullbackOk && confirmCandle && (sweepLike || dispLike);
          if (!_divSig && !_obMssOk && !counterMtfTag && !_preIct && !_stdOk) continue;
          const _entryTriggerTag = _divSig ? _divSig.tag : (_obMssOk ? 'OB mới + MSS' : (_preIct ? _preIct.tag : 'SMC Pullback'));
          const look = arr.slice(Math.max(0, i - 36), i);
          const histPools = look.length ? [
            { dir: 'up', price: Math.max(...look.map(b => b.h)), shortLbl: 'BSL', kind: 'SH' },
            { dir: 'dn', price: Math.min(...look.map(b => b.l)), shortLbl: 'SSL', kind: 'SL' }
          ] : [];
          const hLook = arr.slice(Math.max(0, i - 36), i + 1);
          const hSwH = hLook.length ? Math.max(...hLook.map(b => b.h)) : entry;
          const hSwL = hLook.length ? Math.min(...hLook.map(b => b.l)) : entry;
          // Fix look-ahead bias: dùng ATR khung HTF tại đúng thời điểm nến c.t thay vì ATR mới nhất hiện tại
          let atrForSetup = atr;
          if (htfArrForSetup.length >= 16) {
            let _htfIdx = -1;
            for (let _k = htfArrForSetup.length - 1; _k >= 0; _k--) {
              if (htfArrForSetup[_k].t <= c.t) { _htfIdx = _k; break; }
            }
            if (_htfIdx >= 14) {
              const _htfSlice = htfArrForSetup.slice(Math.max(0, _htfIdx - 40), _htfIdx + 1);
              const _htfAtrArr = calcATR(_htfSlice, 14);
              const _histHtfAtr = _htfAtrArr[_htfAtrArr.length - 1];
              if (Number.isFinite(_histHtfAtr) && _histHtfAtr > 0) atrForSetup = _histHtfAtr;
            }
          }
          const smartH = computeSmartSlTp(isLong, entry, atrForSetup, nearFvg, nearOb, histPools, tf, setupAtrTf, hSwH, hSwL, { sym, atrTf: setupAtrTf, allowTightRange: true, slAtrMult: setup === 'm5_h1' ? 1.05 : (setup === 'h1' ? 1.25 : 1.45), minRr1: 1.20, allFvgs: detectFVGs(arr.slice(Math.max(0, i - 60), i + 1)), allObs: _freshObs, swingHigh: hSwH, swingLow: hSwL });
          const _divBuf = Math.max(atr * 0.15, entry * 0.0006);
          const sl = _divSig
            ? (isLong ? (_divSig.swingExtreme - _divBuf) : (_divSig.swingExtreme + _divBuf))
            : smartH.sl;
          const slDist = Math.max(entry * 0.0008, Math.abs(entry - sl));
          // V5.6: Không dùng điểm xoay — mục tiêu TP từ vùng Fibonacci 0.5 trở lên (>= $10 USD @ 0.005 lot)
          const _fibTp = getFibRetracementTargets(sym, arr, i, isLong, entry, BOT_MIN_PROFIT_USD);
          const _pivTp = { tp1: _fibTp.tp1, tp2: _fibTp.tp2, tp3: _fibTp.tp3, tpTag: _fibTp.tpLabel };
          const tp1 = _pivTp.tp1;
          const tp2 = _pivTp.tp2;
          const tp3 = _pivTp.tp3;
          const rr = Math.abs(tp1 - entry) / Math.max(1e-6, slDist);
          const _rr2 = Math.abs(tp2 - entry) / Math.max(1e-6, slDist);
          const _rr3 = Math.abs(tp3 - entry) / Math.max(1e-6, slDist);
          let activeSl = sl;
          let beMoved = false;
          let hitTp1 = false, hitTp2 = false, hitTp3 = false;

          // Theo dõi tới TP/SL hoặc thoát sớm ngay khi xác nhận đổi cấu trúc CHoCH / đảo chiều mạnh
          let status = 'open';
          let closeTime = null, closePrice = null, closeReason = '';
          const maxBars = setup === 'm5_h1' ? 288 : (setup === 'h1' ? 288 : 576);
          const endScan = Math.min(arr.length - 1, i + maxBars);
          for (let j = i + 1; j <= endScan; j++) {
            // V5.8: Không kéo SL về BE — chốt WIN tại TP1, vẫn tiếp tục đo xem sóng có chạm TP2/TP3 không
            if (isLong) {
              if (!hitTp1 && arr[j].l <= activeSl) { status = 'loss'; closePrice = activeSl; closeTime = arr[j].t; closeReason = 'Chạm SL'; break; }
              if (!hitTp1 && arr[j].h >= tp1) { hitTp1 = true; closePrice = tp1; closeTime = arr[j].t; closeReason = 'Chạm TP1'; status = 'win'; }
              if (hitTp1 && !hitTp2 && arr[j].h >= tp2) hitTp2 = true;
              if (hitTp2 && !hitTp3 && arr[j].h >= tp3) { hitTp3 = true; break; }
              if (hitTp1 && arr[j].l <= activeSl) break;
            } else {
              if (!hitTp1 && arr[j].h >= activeSl) { status = 'loss'; closePrice = activeSl; closeTime = arr[j].t; closeReason = 'Chạm SL'; break; }
              if (!hitTp1 && arr[j].l <= tp1) { hitTp1 = true; closePrice = tp1; closeTime = arr[j].t; closeReason = 'Chạm TP1'; status = 'win'; }
              if (hitTp1 && !hitTp2 && arr[j].l <= tp2) hitTp2 = true;
              if (hitTp2 && !hitTp3 && arr[j].l <= tp3) { hitTp3 = true; break; }
              if (hitTp1 && arr[j].h >= activeSl) break;
            }
            // Cắt/Chốt sớm cân đối: giữ tối thiểu 4 nến (1h), bỏ qua Killzone & Sideway, chỉ đóng khi CHoCH 2 nến rõ lực
            // Quy tắc V4.0: cho phép giữ qua ngày (XAU & BTC); KHÔNG giữ qua tuần (reset 00:00 UTC Thứ Hai)
            if (utcWeekKey(arr[j].t) !== utcWeekKey(c.t)) {
              const eowP = arr[j - 1] ? arr[j - 1].c : arr[j].o;
              const eowD = isLong ? (eowP - entry) : (entry - eowP);
              closePrice = eowP;
              closeTime = arr[j - 1] ? arr[j - 1].t : arr[j].t;
              status = (hitTp1 || eowD >= 0) ? 'win' : 'loss';
              closeReason = 'Đóng cuối tuần (00:00 UTC)';
              break;
            }
            if (j >= i + 4) {
              const shift = detectEarlyExitShift(arr, j, isLong, atrArr[j] || atr, { respectKillzone: true });
              if (shift) {
                const tmpDelta = isLong ? (arr[j].c - entry) : (entry - arr[j].c);
                const tmpR = Math.abs(tmpDelta) / Math.max(1e-6, slDist);
                if (tmpR >= 0.25) {
                  closePrice = arr[j].c;
                  closeTime = arr[j].t;
                  status = (hitTp1 || tmpDelta >= 0) ? 'win' : 'loss';
                  closeReason = (tmpDelta >= 0 ? 'Chốt sớm: ' : 'Cắt sớm: ') + shift;
                  break;
                }
              }
            }
          }
          if (status === 'open' && hitTp1) status = 'win';
          const priceDelta = closePrice != null ? (isLong ? (closePrice - entry) : (entry - closePrice)) : null;
          const cancelCond = isLong
            ? `Đóng nến < SL ${fmtP(sl, sym)} · chạm TP1 ${fmtP(tp1, sym)} trước Entry · CHoCH Giảm (${TF_LBL[setupAtrTf]})`
            : `Đóng nến > SL ${fmtP(sl, sym)} · chạm TP1 ${fmtP(tp1, sym)} trước Entry · CHoCH Tăng (${TF_LBL[setupAtrTf]})`;
          if (status === 'open') {
            const curLive = state.ticker[sym]?.price || (arr[arr.length - 1]?.c || entry);
            const touchedAfter = arr.slice(i + 1).some(b => b.l <= entry && b.h >= entry);
            const nearEntryNow = Math.abs(curLive - entry) <= Math.max(slDist * 0.15, entry * 0.0012);
            if (!touchedAfter && !nearEntryNow) status = 'pending';
            if (tfHasOpen && status === 'open') continue;
            if (status === 'open') tfHasOpen = true;
          }
          lastEntryIdx = i;
          const tpReachedPct = hitTp3 ? 100 : (hitTp2 ? 67 : (hitTp1 ? 33 : 0));
          const achievedR = (closeReason && closeReason.includes('sớm') && priceDelta != null) ? (priceDelta / Math.max(1e-6, slDist)) : (hitTp3 ? smartH.rr3 : (hitTp2 ? smartH.rr2 : (hitTp1 ? smartH.rr1 : (status === 'loss' ? -1.0 : 0))));
          const sess = getSessionNameUtc7(c.t);
          const ictSetup = detectIctSmcSetups(arr, i, isLong, atr, nearFvg, nearOb);
          const grade = _obMssOk ? 'A+' : (ictSetup ? ictSetup.grade : ((nearFvg && nearOb && sweepLike && rr >= 1.5) ? 'A+' : ((nearFvg || nearOb) && rr >= 1.5 ? 'A' : 'B')));
          items.push({
            id: `bt_${sym}_${setup}_${tf}_${c.t}`,
            sym, tf, setup, atrTf: setupAtrTf,
            side: isLong ? 'long' : 'short',
            entry, sl, tp1, tp2, tp3,
            hitTp1, hitTp2, hitTp3, beMoved, tpReachedPct,
            tpLabel: _pivTp.tpTag,
            entryTrigger: _entryTriggerTag,
            rr: achievedR || rr,
            rr1: rr, rr2: _rr2, rr3: _rr3,
            status,
            session: sess,
            grade,
            ictTag: ictSetup ? ictSetup.tag : _entryTriggerTag,
            ictName: ictSetup ? ictSetup.name : '',
            time: c.t,
            cancelCond,
            closeTime,
            closePrice,
            closeReason,
            priceDelta,
            isSideway: swAtI.isSideway,
            tightRange: Boolean(smartH.tightRange),
            source: 'auto'
          });
        }
    }

    // V6.5 (Tối ưu Cân bằng): Đã bỏ vòng lặp daySeen ép đủ 1 lệnh/ngày (tránh neo cứng eq=3660 & TP-trước-SL)

    // Deduplicate by id, sort newest first, cap at 100
    const seen = new Set();
    const out = [];
    items.sort((a, b) => (b.time || 0) - (a.time || 0));
    for (const it of items) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      out.push(it);
      if (out.length >= limit) break;
    }
    // Khử trùng lệnh ĐANG MỞ: cùng mã + cùng chiều mà trùng/gần giống Entry hoặc mở gần nhau -> giữ 1 lệnh tốt nhất, huỷ lệnh kia
    const rankOrder = (o) => {
      const gScore = o.grade === 'A+' ? 3 : (o.grade === 'A' ? 2 : 1);
      const srcBonus = o.source === 'live' ? 2 : 0;
      return gScore * 10 + srcBonus;
    };
    // Chỉ coi là trùng khi MỞ CÙNG SÓNG (cách nhau <= 3 giờ) VÀ giá Entry sát nhau (<= 0.22%)
    // Không bao giờ gộp/huỷ lệnh cách nhau sang ngày khác!
    const isNearOpenDup = (a, b) => {
      if (a.sym !== b.sym || a.side !== b.side) return false;
      const timeDiff = Math.abs((a.time || 0) - (b.time || 0));
      const priceDiff = Math.abs((a.entry || 0) - (b.entry || 0));
      const samePriceBand = priceDiff <= (a.entry || 1) * 0.0022;
      const sameWaveTime = timeDiff <= 3 * 3600 * 1000;
      return sameWaveTime && samePriceBand;
    };
    const isSameDayDupOpen = (a, b) => {
      if (a.sym !== b.sym || a.side !== b.side) return false;
      const timeDiff = Math.abs((a.time || 0) - (b.time || 0));
      const priceDiff = Math.abs((a.entry || 0) - (b.entry || 0));
      return timeDiff <= 6 * 3600 * 1000 && priceDiff <= (a.entry || 1) * 0.0030;
    };
    const keptOpen = [];
    // Khử trùng cụm lệnh cùng sóng (cách <= 3h VÀ chênh Entry <= 0.22%), giữ lại lệnh tốt nhất
    const keptCluster = [];
    for (const item of out) {
      if (item.status === 'open') continue;
      const dupIdx = keptCluster.findIndex(k => isNearOpenDup(k, item));
      if (dupIdx === -1) {
        keptCluster.push(item);
      } else {
        const prev = keptCluster[dupIdx];
        if (rankOrder(item) > rankOrder(prev) || (rankOrder(item) === rankOrder(prev) && (item.time || 0) > (prev.time || 0))) {
          prev.status = 'expired';
          prev.cancelReason = 'Trùng sóng (≤ 3h · cùng Entry)';
          keptCluster[dupIdx] = item;
        } else {
          item.status = 'expired';
          item.cancelReason = 'Trùng sóng (≤ 3h · cùng Entry)';
        }
      }
    }
    for (const item of out) {
      if (item.status !== 'open') continue;
      const dupIdx = keptOpen.findIndex(k => isSameDayDupOpen(k, item));
      if (dupIdx === -1) {
        keptOpen.push(item);
      } else {
        const prev = keptOpen[dupIdx];
        if (rankOrder(item) > rankOrder(prev) || (rankOrder(item) === rankOrder(prev) && (item.time || 0) > (prev.time || 0))) {
          prev.status = 'expired';
          prev.cancelReason = 'Trùng / gần giống lệnh đang mở';
          keptOpen[dupIdx] = item;
        } else {
          item.status = 'expired';
          item.cancelReason = 'Trùng / gần giống lệnh đang mở';
        }
      }
    }
    return out;
  }

  // Khóa tuần UTC (bắt đầu Thứ Hai 00:00 UTC) — reset toàn bộ lệnh & lưu hiệu quả tuần cũ
  function utcWeekKey(ts = Date.now()) {
    const d = new Date(ts);
    const day = d.getUTCDay(); // 0=CN, 1=T2...
    const diffToMon = (day === 0 ? -6 : 1 - day);
    const mon = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + diffToMon));
    const y = mon.getUTCFullYear();
    const jan1 = new Date(Date.UTC(y, 0, 1));
    const wn = Math.ceil((((mon - jan1) / 86400000) + jan1.getUTCDay() + 1) / 7);
    return `${y}-W${String(wn).padStart(2, '0')}`;
  }
  function getBotWeeklyArchive() {
    return storage.get('t49_bot_weekly_archive_v1', []);
  }
  function saveBotWeeklyArchive(list) {
    storage.set('t49_bot_weekly_archive_v1', (list || []).slice(0, 8));
  }
  function archiveWeekIfChanged(curWk) {
    const lastWk = storage.get('t49_active_week_utc_v1', '');
    if (!lastWk) {
      storage.set('t49_active_week_utc_v1', curWk);
      return;
    }
    if (lastWk === curWk) return;
    // Đã sang tuần mới (sau 00:00 UTC Thứ Hai) -> lưu hiệu quả 2 bot tuần cũ rồi reset
    const arch = getBotWeeklyArchive();
    if (!arch.some(a => a.week === lastWk)) {
      const snap = {};
      for (const s of ['PAXGUSDT', 'BTCUSDT']) {
        const b = state.autoPaper?.[s];
        const h = b?.hist || [];
        const wins = h.filter(x => x.pnl > 0).length;
        const tot = h.length;
        const st = calcPerfStats(h);
        snap[s] = {
          trades: tot,
          wins,
          losses: tot - wins,
          wr: tot ? Math.round((wins / tot) * 100) : 0,
          pnl: +(st.totalPnl || 0).toFixed(2),
          pf: st.pf,
          maxDd: st.maxDd,
          balance: +(b?.balance || 10000).toFixed(2)
        };
      }
      arch.unshift({ week: lastWk, savedAt: Date.now(), bots: snap });
      saveBotWeeklyArchive(arch);
    }
    // Reset active week state
    storage.set('t49_active_week_utc_v1', curWk);
    for (const s of ['PAXGUSDT', 'BTCUSDT']) {
      if (state.autoPaper?.[s]) {
        state.autoPaper[s].balance = 10000;
        state.autoPaper[s].hist = [];
        state.autoPaper[s].open = null;
        state.autoPaper[s].openList = [];
      }
    }
    saveAutoBots();
  }
  function isSignalPriceSane(s) {
    if (!s) return false;
    const e = Number(s.entry), sl = Number(s.sl), tp1 = Number(s.tp1);
    if (!Number.isFinite(e) || !Number.isFinite(sl) || !Number.isFinite(tp1)) return false;
    if (e <= 0 || sl <= 0 || tp1 <= 0) return false;
    const isXau = s.sym === 'PAXGUSDT';
    const maxSlPct = isXau ? 0.08 : 0.22;
    const maxTpPct = isXau ? 0.20 : 0.45;
    if (Math.abs(e - sl) / e > maxSlPct) return false;
    if (Math.abs(tp1 - e) / e > maxTpPct) return false;
    const ref = state.ticker?.[s.sym]?.price;
    if (ref && Number.isFinite(ref) && ref > 0) {
      if (Math.abs(e - ref) / ref > (isXau ? 0.20 : 0.35)) return false;
    }
    return true;
  }
  function inferSetupForLiveSignal(s) {
    if (s && (s.setup === 'm5_h1' || s.setup === 'h1' || s.setup === 'h4')) return s.setup;
    const tf = s?.tf || '';
    if (tf === '5m') return 'm5_h1';
    if (tf === '15m' || tf === '30m' || tf === '45m' || tf === '1h' || tf === '2h') return 'h1';
    return 'h4';
  }
  function logLiveSignalIfValid(sig) {
    if (!sig || (sig.status !== 'valid' && sig.status !== 'wait')) return;
    if (!isSignalPriceSane(sig)) return; // Chặn tuyệt đối lệnh lỗi giá/SL âm (vd E 1,514 / SL -6,444)
    if (!DIRECT_ENTRY_TF_SET.has(sig.tf)) return; // V4.1: Chỉ vào lệnh trực tiếp từ M5, M15, H1
    const arr = state.candles[keyOf(sig.sym, sig.tf)] || [];
    const lastT = arr.length ? arr[arr.length - 1].t : Date.now();
    const sigSetup = inferSetupForLiveSignal(sig);
    const id = `live_${sig.sym}_${sig.tf}_${sigSetup}_${lastT}`;
    if (!state.sigHistory) state.sigHistory = [];
    if (state.sigHistory.some(x => x.id === id)) return;
    if (state.sigHistory.some(x => (x.status === 'open' || x.status === 'pending') && x.sym === sig.sym && inferSetupForLiveSignal(x) === sigSetup && x.side === sig.side && Math.abs((x.entry || 0) - sig.entry) <= sig.entry * 0.0035)) return;
    state.sigHistory.unshift({
      id, sym: sig.sym, tf: sig.tf, setup: sigSetup, side: sig.side,
      entry: sig.entry, sl: sig.sl, tp1: sig.tp1, tp2: sig.tp2, tp3: sig.tp3,
      rr1: sig.rr1, rr2: sig.rr2, rr3: sig.rr3,
      tpLabel: sig.tp1Label || (sig.side === 'long' ? 'BSL' : 'SSL'),
      rr: sig.rr1,
      grade: sig.grade,
      status: (sig.status === 'valid' && (!state.ticker[sig.sym]?.price || Math.abs(state.ticker[sig.sym].price - sig.entry) <= Math.abs(sig.entry - sig.sl) * 0.15)) ? 'open' : 'pending',
      time: Date.now(),
      source: 'live'
    });
    if (state.sigHistory.length > 100) state.sigHistory.length = 100;
    storage.set('t49_sig_hist_v48', state.sigHistory);
  }

  function _v144MapTradeStatus(rawStatus) {
    const s = String(rawStatus || '').toLowerCase();
    if (s === 'open') return 'OPEN';
    if (s === 'win') return 'WIN';
    if (s === 'loss') return 'LOSS';
    if (s === 'expired') return 'EXPIRED';
    if (s === 'cancelled' || s === 'canceled') return 'CANCELLED';
    return 'PENDING';
  }

  function _v144CheckGeometry(s) {
    const entry = Number(s.plannedEntry ?? s.entry);
    const sl = Number(s.sl);
    const tp1 = Number(s.tp1);
    const isLong = s.side === 'long' || s.side === 'buy';
    if (!Number.isFinite(entry) || !Number.isFinite(sl) || !Number.isFinite(tp1)) {
      return { valid: false, riskDistance: null, tp1R: null };
    }
    const valid = isLong ? (sl < entry && entry < tp1) : (tp1 < entry && entry < sl);
    const riskDistance = Math.abs(entry - sl);
    const tp1R = riskDistance > 0 ? Math.abs(tp1 - entry) / riskDistance : null;
    return { valid, riskDistance, tp1R };
  }

  function _v144QualityRank(s) {
    const mtfPts = s.mtfState === 'ALIGNED' ? 300 : (s.mtfState === 'PARTIAL' ? 100 : (s.mtfState === 'UNKNOWN' ? 50 : 0));
    const tfPts = s.tf === '15m' ? 30 : (s.tf === '1h' ? 25 : 15);
    const setupPts = Number(s.setupScore ?? s.score ?? 0) * 2;
    const rrPts = Math.min(20, Number(s.tp1R ?? s.rr1 ?? 0) * 6);
    const timeBonus = Math.floor(Number(s.time || 0) / 600000) * 0.001; // tie-breaker cuối cùng
    return mtfPts + tfPts + setupPts + rrPts + timeBonus;
  }

  function runSignalConflictFilterV144(list) {
    if (!Array.isArray(list)) return { list: [], audit: { mode: SIGNAL_FILTER_CONFIG_V144.mode, total: 0 } };
    const cfg = SIGNAL_FILTER_CONFIG_V144;
    const nowIso = new Date().toISOString();
    const audit = {
      version: cfg.version,
      mode: cfg.mode,
      updatedAt: nowIso,
      total: list.length,
      VALID: 0, WAIT: 0, CONFLICT: 0, INVALID: 0, DUPLICATE: 0,
      openProtected: 0,
      byReason: {}
    };
    const addReason = (arr, code) => {
      if (!arr.includes(code)) arr.push(code);
      audit.byReason[code] = (audit.byReason[code] || 0) + 1;
    };

    // Step 1–5: Adapter, Data Gate, MTF Gate, CHoCH Gate, Geometry Gate (independent signalStatus vs tradeStatus)
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (!s || typeof s !== 'object') continue;
      const tStatus = _v144MapTradeStatus(s.status);
      s.tradeStatus = tStatus;
      s.tradeReasons = Array.isArray(s.tradeReasons) ? s.tradeReasons : [];
      s.signalReasons = [];
      s.resolverVersion = cfg.version;
      s.resolverAt = nowIso;
      if (!s.signalId) s.signalId = `${s.sym || 'SYM'}_${s.tf || 'tf'}_${s.side || 'x'}_${s.time || i}`;
      if (!s.canonicalTradeId) s.canonicalTradeId = s.signalId;
      if (!s.tpMethod) s.tpMethod = s.setup ? `${s.setup}_tp` : 'native_strategy';

      const geom = _v144CheckGeometry(s);
      s.riskDistance = geom.riskDistance;
      s.geometryValid = geom.valid;
      if (geom.tp1R != null && s.tp1R == null) s.tp1R = Number(geom.tp1R.toFixed(2));

      const entryVal = Number(s.plannedEntry ?? s.entry);
      const tolBucket = Number.isFinite(entryVal) && entryVal > 0
        ? Math.round(entryVal / Math.max(1e-6, entryVal * cfg.dedupEntryTolPct))
        : 'na';
      const waveKey = s.waveId || s.reEntryId || s.structEvent || s.setup || 'gen';
      s.duplicateKey = `${s.sym}|${s.side}|${waveKey}|${tolBucket}`;

      // MTF State classification
      if (s.biasMatrixV95) {
        const isLong = s.side === 'long' || s.side === 'buy';
        const bm = s.biasMatrixV95;
        if (bm.aligned && ((isLong && bm.action === 'buy_ok') || (!isLong && bm.action === 'sell_ok'))) s.mtfState = 'ALIGNED';
        else if (bm.h4 === 'flat' && bm.h1 === 'flat') s.mtfState = 'UNKNOWN';
        else if ((isLong && bm.h4 === 'dn' && bm.h1 === 'dn') || (!isLong && bm.h4 === 'up' && bm.h1 === 'up')) s.mtfState = 'COUNTER';
        else s.mtfState = 'PARTIAL';
      } else if (!s.mtfState) {
        s.mtfState = 'UNKNOWN';
      }

      // Base signalStatus (shadow classification; does NOT mutate tradeStatus)
      let sStatus = 'VALID';
      if (!Number.isFinite(entryVal) || entryVal <= 0 || !geom.valid) {
        sStatus = 'INVALID';
        addReason(s.signalReasons, 'INVALID_SL_TP_GEOMETRY');
      } else if (s.source === 'live' && !SIGNAL_TF_POLICY.directEntrySet.has(s.tf)) {
        sStatus = 'WAIT';
        addReason(s.signalReasons, 'CONTEXT_TF_ONLY');
      }

      // CHoCH Conflict Gate: distinguish PENDING vs OPEN
      const hasOppChoch = !!(s.oppositeChoch || s.hasOppChochFlag || (typeof s.note === 'string' && s.note.includes('CHoCHngược')));
      if (hasOppChoch) {
        if (tStatus === 'OPEN') {
          addReason(s.tradeReasons, 'STRUCTURE_REVERSAL');
          addReason(s.tradeReasons, 'OPEN_TRADE_PROTECTED');
        } else if (tStatus === 'PENDING') {
          sStatus = 'CONFLICT';
          addReason(s.signalReasons, 'OPPOSITE_CHOCH_BEFORE_FILL');
        }
      }

      if (sStatus === 'VALID') {
        if (s.mtfState === 'COUNTER') {
          sStatus = 'WAIT';
          addReason(s.signalReasons, 'MTF_COUNTER');
        } else if (s.mtfState === 'PARTIAL') {
          sStatus = 'WAIT';
          addReason(s.signalReasons, 'MTF_PARTIAL');
        } else if (s.mtfState === 'UNKNOWN') {
          addReason(s.signalReasons, 'MTF_UNKNOWN');
        }
      }
      if (geom.tp1R != null && geom.tp1R < 1.0) {
        addReason(s.signalReasons, 'LOW_RR');
      }
      if (tStatus === 'OPEN') {
        audit.openProtected++;
        addReason(s.tradeReasons, 'OPEN_TRADE_PROTECTED');
      }

      s.signalStatus = sStatus;
      s.resolverDecision = cfg.mode === 'shadow' ? `SHADOW_${sStatus}` : `ENFORCE_${sStatus}`;
    }

    // Step 6: Cross-builder Duplicate Resolver (PENDING only; keeps distinct reEntryId/waveId)
    const pendingList = list.filter(x => x && x.tradeStatus === 'PENDING' && x.signalStatus !== 'INVALID');
    const seenDup = new Map();
    for (const s of pendingList) {
      const k = s.duplicateKey;
      if (!seenDup.has(k)) {
        seenDup.set(k, s);
      } else {
        const prev = seenDup.get(k);
        const dt = Math.abs((s.time || 0) - (prev.time || 0));
        if (dt <= cfg.dedupWindowMs && (!s.reEntryId || s.reEntryId === prev.reEntryId)) {
          const keep = _v144QualityRank(s) > _v144QualityRank(prev) ? s : prev;
          const dup = keep === s ? prev : s;
          keep.mergedSources = Array.from(new Set([...(keep.mergedSources || [keep.setup || keep.source || 'builder']), dup.setup || dup.source || 'builder']));
          dup.signalStatus = 'DUPLICATE';
          dup.parentSignalId = keep.signalId;
          addReason(dup.signalReasons, 'DUPLICATE_SETUP');
          dup.resolverDecision = cfg.mode === 'shadow' ? 'SHADOW_DUPLICATE' : 'ENFORCE_DUPLICATE';
          seenDup.set(k, keep);
        }
      }
    }

    // Step 7: BUY/SELL Conflict Resolver (PENDING ONLY — OPEN is NEVER touched!)
    const sortedPend = pendingList.filter(x => x.signalStatus !== 'DUPLICATE' && x.signalStatus !== 'INVALID')
      .sort((a, b) => _v144QualityRank(b) - _v144QualityRank(a));
    let grpSeq = 1;
    for (let i = 0; i < sortedPend.length; i++) {
      const a = sortedPend[i];
      for (let j = i + 1; j < sortedPend.length; j++) {
        const b = sortedPend[j];
        if (a.sym !== b.sym || a.side === b.side) continue;
        const dt = Math.abs((a.time || 0) - (b.time || 0));
        if (dt <= cfg.conflictWindowMs) {
          const ra = _v144QualityRank(a);
          const rb = _v144QualityRank(b);
          const gid = a.conflictGroupId || b.conflictGroupId || `CF_${a.sym}_${grpSeq++}`;
          a.conflictGroupId = gid;
          b.conflictGroupId = gid;
          if (Math.abs(ra - rb) < 10) {
            a.signalStatus = 'CONFLICT';
            b.signalStatus = 'CONFLICT';
            addReason(a.signalReasons, 'OPPOSITE_SIGNAL_PENDING');
            addReason(b.signalReasons, 'OPPOSITE_SIGNAL_PENDING');
            a.resolverDecision = cfg.mode === 'shadow' ? 'SHADOW_CONFLICT_TIE' : 'ENFORCE_CONFLICT_TIE';
            b.resolverDecision = cfg.mode === 'shadow' ? 'SHADOW_CONFLICT_TIE' : 'ENFORCE_CONFLICT_TIE';
          } else {
            b.signalStatus = 'CONFLICT';
            addReason(b.signalReasons, 'OPPOSITE_SIGNAL_PENDING');
            b.resolverDecision = cfg.mode === 'shadow' ? 'SHADOW_CONFLICT_LOWER_RANK' : 'ENFORCE_CONFLICT_LOWER_RANK';
          }
        }
      }
    }

    // Tally final audit counts
    for (const s of list) {
      if (!s || !s.signalStatus) continue;
      if (audit[s.signalStatus] !== undefined) audit[s.signalStatus]++;
    }
    window.XAUPRO_V144_AUDIT = audit;
    return { list, audit };
  }

  function enforceConflictAndPriorityRules(list) {
    if (!Array.isArray(list) || !list.length) return list;
    let changed = false;
    // V14.4: Always run Shadow/Enforce audit layer first (protects OPEN trades)
    try { runSignalConflictFilterV144(list); } catch (_) {}

    // In enforce mode, apply conflict filter decisions to PENDING ONLY (never OPEN)
    if (SIGNAL_FILTER_CONFIG_V144.mode === 'enforce') {
      for (const s of list) {
        if (s.status === 'open') continue; // P0-05: OPEN strictly protected
        if (s.status === 'pending' && (s.signalStatus === 'CONFLICT' || s.signalStatus === 'INVALID' || s.signalStatus === 'DUPLICATE')) {
          s.status = 'expired';
          s.cancelReason = `V14.4 ${s.signalStatus}: ${(s.signalReasons || []).join(', ')}`;
          changed = true;
        }
      }
    }

    // P0-05: Rule 0, 1, 2 apply ONLY to PENDING signals — NEVER expire OPEN trades!
    const pendingActive = list.filter(x => x.status === 'pending');
    // Rule 0: Cancel leftover direct PENDING entries from H2/H4/D1/W1 (outside SIGNAL_TF_POLICY)
    for (const s of pendingActive) {
      if (s.source === 'live' && !DIRECT_ENTRY_TF_SET.has(s.tf)) {
        s.status = 'expired';
        s.cancelReason = `Khung định hướng (chỉ vào trực tiếp ${SIGNAL_TF_POLICY.label})`;
        changed = true;
      }
    }
    const stillPending = list
      .filter(x => x.status === 'pending')
      .sort((a, b) => _v144QualityRank(b) - _v144QualityRank(a)); // Ưu tiên chất lượng thay vì chỉ thời gian
    // Rule 1 (V14.4): Trong cùng khung giờ (<= 90 phút) chỉ giải quyết giữa PENDING — bảo vệ OPEN
    for (let i = 0; i < stillPending.length; i++) {
      const a = stillPending[i];
      if (a.status !== 'pending') continue;
      for (let j = i + 1; j < stillPending.length; j++) {
        const b = stillPending[j];
        if (b.status !== 'pending') continue;
        if (a.sym !== b.sym) continue;
        const dt = Math.abs((a.time || 0) - (b.time || 0));
        if (dt <= SIGNAL_FILTER_CONFIG_V144.conflictWindowMs && a.side !== b.side) {
          if (SIGNAL_FILTER_CONFIG_V144.mode === 'enforce') {
            b.status = 'expired';
            b.cancelReason = 'OPPOSITE_SIGNAL_PENDING (V14.4 giữ setup chất lượng cao hơn)';
            changed = true;
          } else {
            b.shadowConflictNote = 'V14.4 Shadow: OPPOSITE_SIGNAL_PENDING (giữ nguyên do đang ở chế độ Shadow)';
          }
        }
      }
    }
    // Rule 2 (V14.4): H1 và M15 cùng hướng (trong 4h) -> liên kết parent-child, không tự xoá H1 khi khác vùng entry
    const act2 = list.filter(x => x.status === 'pending');
    for (const m15 of act2) {
      if (m15.tf !== '15m') continue;
      for (const h1 of act2) {
        if (h1.tf !== '1h') continue;
        if (h1.sym !== m15.sym || h1.side !== m15.side) continue;
        const dt = Math.abs((m15.time || 0) - (h1.time || 0));
        if (dt <= SIGNAL_FILTER_CONFIG_V144.h1M15WindowMs) {
          m15.parentSignalId = h1.signalId || h1.id || `${h1.sym}_1h_${h1.time}`;
        }
      }
    }
    // Rule 3 (V4.3): Nếu M5 và M15 ngược hướng (trong 4h) -> ưu tiên M15, M5 chuyển sang Huỷ
    const act3 = list.filter(x => x.status === 'pending' || x.status === 'open');
    for (const m15 of act3) {
      if (m15.tf !== '15m') continue;
      for (const m5 of act3) {
        if (m5.tf !== '5m') continue;
        if (m5.sym !== m15.sym || m5.side === m15.side) continue;
        const dt = Math.abs((m15.time || 0) - (m5.time || 0));
        if (dt <= 4 * 3600 * 1000 && (m5.status === 'pending' || m5.status === 'open')) {
          m5.status = 'expired';
          m5.cancelReason = 'Ngược hướng M15 (ưu tiên M15)';
          changed = true;
        }
      }
    }
    return { list, changed };
  }

  function updateLiveSignalHistoryOutcomes() {
    if (!state.sigHistory || !state.sigHistory.length) return;
    let changed = false;
    const beforeLen = state.sigHistory.length;
    // Tự xoá ngay các lệnh Live bị lỗi giá/SL âm (vd XAUUSD SL -6,444) trong bộ nhớ máy
    state.sigHistory = state.sigHistory.filter(s => isSignalPriceSane(s));
    if (state.sigHistory.length !== beforeLen) changed = true;
    const todayKey = utc7DayKey(Date.now());
    for (const s of state.sigHistory) {
      if (!s.setup) { s.setup = inferSetupForLiveSignal(s); changed = true; }
      const cur = state.ticker[s.sym]?.price;
      // Quy tắc giữ lệnh V4.0: cho phép giữ qua ngày cho CẢ BTC & XAU; qua 00:00 UTC Thứ Hai (tuần mới) reset toàn bộ
      const _curWk = utcWeekKey(Date.now());
      archiveWeekIfChanged(_curWk);
      if ((s.status === 'pending' || s.status === 'open') && s.time && utcWeekKey(s.time) !== _curWk) {
        if (s.status === 'pending') {
          s.status = 'expired';
          s.cancelReason = 'Reset tuần mới (00:00 UTC)';
        } else {
          const exitP = cur || s.entry;
          const delta = s.side === 'long' ? (exitP - s.entry) : (s.entry - exitP);
          s.status = (s.hitTp1 || delta >= 0) ? 'win' : 'loss';
          s.closeTime = Date.now();
          s.closePrice = exitP;
          s.priceDelta = delta;
          s.closeReason = 'Đóng cuối tuần (00:00 UTC)';
        }
        changed = true;
        continue;
      }
      if (!cur) continue;
      if (s.status === 'pending') {
        const tol = Math.abs((s.entry || cur) - (s.sl || cur)) * 0.18;
        if (Math.abs(cur - s.entry) <= tol) { s.status = 'open'; changed = true; }
        continue;
      }
      if (s.status !== 'open') continue;
      const activeSl = s.sl;
      const fillTs = Number(s.fillTime || s.time || 0);
      if (s.signalEntry == null) s.signalEntry = s.entry;
      if (s.plannedEntry == null) s.plannedEntry = s.entry;
      if (s.actualEntry == null) s.actualEntry = s.entry;
      // V12.6 P1: Ưu tiên kiểm tra OHLC nến M15 đã đóng sau thời điểm khớp (tránh bỏ sót râu chạm TP/SL giữa 2 lần poll)
      const _closedM15 = typeof getClosedCandlesStrict === 'function'
        ? (getClosedCandlesStrict(state.candles[keyOf(s.sym, '15m')] || [], '15m', Date.now())?.candles || [])
        : [];
      let _resolvedByBar = false;
      for (const _b of _closedM15) {
        if ((_b.t || 0) <= fillTs) continue;
        const _hSl = s.side === 'long' ? _b.l <= activeSl : _b.h >= activeSl;
        const _hTp = s.tp1 ? (s.side === 'long' ? _b.h >= s.tp1 : _b.l <= s.tp1) : false;
        if (_hSl && _hTp) {
          s.status = 'loss'; s.ambiguousBar = true; s.closeTime = _b.t; s.closePrice = activeSl;
          s.priceDelta = s.side === 'long' ? (activeSl - s.actualEntry) : (s.actualEntry - activeSl);
          s.closeReason = 'AMBIGUOUS_BAR (Chạm cả SL & TP trên cùng nến — bảo thủ tính SL)';
          changed = true; _resolvedByBar = true; break;
        }
        if (_hSl) {
          s.status = 'loss'; s.closeTime = _b.t; s.closePrice = activeSl;
          s.priceDelta = s.side === 'long' ? (activeSl - s.actualEntry) : (s.actualEntry - activeSl);
          s.closeReason = 'Chạm SL (OHLC nến đóng)';
          changed = true; _resolvedByBar = true; break;
        }
        if (_hTp) {
          s.hitTp1 = true; s.status = 'win'; s.closeTime = _b.t; s.closePrice = s.tp1;
          s.priceDelta = s.side === 'long' ? (s.tp1 - s.actualEntry) : (s.actualEntry - s.tp1);
          s.closeReason = 'Chạm TP1 (OHLC nến đóng)';
          changed = true; _resolvedByBar = true; break;
        }
      }
      if (_resolvedByBar) continue;
      if (s.side === 'long') {
        if (s.tp1 && cur >= s.tp1) { s.hitTp1 = true; s.status = 'win'; s.closeTime = Date.now(); s.closePrice = cur; s.priceDelta = cur - s.actualEntry; s.closeReason = 'Chạm TP1 (live)'; changed = true; }
        else if (cur <= activeSl) { s.status = 'loss'; s.closeTime = Date.now(); s.closePrice = activeSl; s.priceDelta = activeSl - s.actualEntry; s.closeReason = 'Chạm SL (live)'; changed = true; }
      } else {
        if (s.tp1 && cur <= s.tp1) { s.hitTp1 = true; s.status = 'win'; s.closeTime = Date.now(); s.closePrice = cur; s.priceDelta = s.actualEntry - cur; s.closeReason = 'Chạm TP1 (live)'; changed = true; }
        else if (cur >= activeSl) { s.status = 'loss'; s.closeTime = Date.now(); s.closePrice = activeSl; s.priceDelta = s.actualEntry - activeSl; s.closeReason = 'Chạm SL (live)'; changed = true; }
      }
    }
    const _cf = enforceConflictAndPriorityRules(state.sigHistory);
    if (_cf.changed) changed = true;
    if (changed) storage.set('t49_sig_hist_v48', state.sigHistory);
  }

  function getActiveKillzoneUtc7(ts = Date.now()) {
    const d = new Date(ts + 7 * 3600 * 1000);
    const hr = d.getUTCHours();
    if (hr >= 7 && hr < 10) return { id: 'asia', label: 'Á KZ (07–10h)' };
    if (hr >= 14 && hr < 17) return { id: 'london', label: 'London KZ (14–17h)' };
    if (hr >= 19 && hr < 23) return { id: 'ny', label: 'NY KZ (19–23h)' };
    return { id: 'off', label: 'Ngoài KZ' };
  }

  function detectEarlyExitShift(arr, j, isLong, atrNow, opts = {}) {
    if (!arr || j < 10 || !arr[j] || !arr[j - 1] || !arr[j - 2]) return null;
    const c = arr[j], p = arr[j - 1];
    // 1. Đang nằm trong Killzone -> để thuận theo sóng đẩy, KHÔNG chốt/cắt sớm
    if (opts.respectKillzone !== false && getActiveKillzoneUtc7(c.t || Date.now()).id !== 'off') {
      return null;
    }
    // 2. Thị trường đang sideway/biên hẹp -> dễ tạo CHoCH giả & quét thanh khoản, KHÔNG cắt sớm
    const sw = typeof detectSidewayTargetDir === 'function' ? detectSidewayTargetDir(arr, j) : { isSideway: false };
    if (sw && sw.isSideway) return null;

    const atr = Math.max(1e-6, atrNow || c.c * 0.003);
    const rng = Math.max(1e-6, c.h - c.l);
    const body = Math.abs(c.c - c.o);
    const bodyPct = body / rng;
    // Bỏ qua nến râu dài (nghi quét thanh khoản / fakeout)
    const lowerWick = (Math.min(c.o, c.c) - c.l) / rng;
    const upperWick = (c.h - Math.max(c.o, c.c)) / rng;

    // 3. Yêu cầu phá vỡ cấu trúc 8 nến trước + XÁC NHẬN 2 nến đóng cửa ngược hướng liên tiếp (tránh fake CHoCH)
    const swingBars = arr.slice(Math.max(0, j - 10), j - 2);
    if (swingBars.length < 6) return null;
    const prevLo8 = Math.min(...swingBars.map(b => b.l));
    const prevHi8 = Math.max(...swingBars.map(b => b.h));

    if (isLong) {
      const twoBearCloses = (c.c < c.o && p.c < p.o);
      const brokeClean = (c.c < prevLo8 && p.c < prevLo8);
      const strongDisp = (body >= atr * 0.9 && bodyPct >= 0.58 && lowerWick <= 0.25);
      if (twoBearCloses && brokeClean && strongDisp) return 'CHoCH Giảm xác nhận (2 nến)';
    } else {
      const twoBullCloses = (c.c > c.o && p.c > p.o);
      const brokeClean = (c.c > prevHi8 && p.c > prevHi8);
      const strongDisp = (body >= atr * 0.9 && bodyPct >= 0.58 && upperWick <= 0.25);
      if (twoBullCloses && brokeClean && strongDisp) return 'CHoCH Tăng xác nhận (2 nến)';
    }
    return null;
  }

  function checkNewDayOrKillzoneRefresh(force = false) {
    const now = Date.now();
    const dayKey = utc7DayKey(now);
    const kz = getActiveKillzoneUtc7(now);
    const stamp = `${dayKey}_${kz.id}`;
    if (!force && state._lastKzStamp === stamp) return false;
    const isNewDay = state._lastDayKey && state._lastDayKey !== dayKey;
    state._lastDayKey = dayKey;
    state._lastKzStamp = stamp;
    const reason = isNewDay ? `Ngày mới · ${kz.label}` : `Mở ${kz.label}`;
    state._lastKzRefreshMsg = `Đã quét lại: ${reason} (${fmtTimeUtc7(now).slice(-11)})`;
    return true;
  }

  function detectIctSmcSetups(arr, i, isLong, atr, nearFvg, nearOb) {
    if (!arr || i < 24 || !arr[i]) return null;
    const c = arr[i], p = arr[i - 1] || c;
    const safeAtr = Math.max(1e-6, atr || c.c * 0.003);
    const body = Math.abs(c.c - c.o);
    const hr7 = new Date((c.t || Date.now()) + 7 * 3600 * 1000).getUTCHours();

    // 1. ICT Silver Bullet (London 14–17h hoặc NY AM 20–22h UTC+7): Sweep + Displacement + FVG
    const inSbWindow = (hr7 >= 14 && hr7 < 17) || (hr7 >= 20 && hr7 < 22);
    const win12 = arr.slice(Math.max(0, i - 12), i);
    const hi12 = win12.length ? Math.max(...win12.map(b => b.h)) : c.h;
    const lo12 = win12.length ? Math.min(...win12.map(b => b.l)) : c.l;
    const p2 = arr[i - 2] || p;
    const sweptLiq12 = isLong
      ? (c.l < lo12 || p.l < lo12 || p2.l < lo12) && c.c > lo12
      : (c.h > hi12 || p.h > hi12 || p2.h > hi12) && c.c < hi12;
    const dispOk = isLong ? (c.c > c.o && body >= safeAtr * 0.60) : (c.c < c.o && body >= safeAtr * 0.60);
    if (inSbWindow && sweptLiq12 && dispOk && (nearFvg || nearOb)) {
      return { id: 'SB', tag: 'ICT SB', name: 'ICT Silver Bullet (Sweep + FVG)', grade: 'A+' };
    }

    // 2. ICT Judas Swing (Mở cửa London 14–16h hoặc NY 19–21h UTC+7): phá giả biên 20 nến rồi đảo mạnh
    const inJudasWindow = (hr7 >= 14 && hr7 < 16) || (hr7 >= 19 && hr7 < 21);
    const win20 = arr.slice(Math.max(0, i - 22), Math.max(1, i - 2));
    if (inJudasWindow && win20.length >= 12) {
      const hi20 = Math.max(...win20.map(b => b.h));
      const lo20 = Math.min(...win20.map(b => b.l));
      const fakeBreakLo = (p.l < lo20 || c.l < lo20) && c.c > lo20 && c.c > c.o && body >= safeAtr * 0.6;
      const fakeBreakHi = (p.h > hi20 || c.h > hi20) && c.c < hi20 && c.c < c.o && body >= safeAtr * 0.6;
      if ((isLong && fakeBreakLo) || (!isLong && fakeBreakHi)) {
        return { id: 'JS', tag: 'Judas', name: 'ICT Judas Swing (Phá giả đầu phiên)', grade: 'A+' };
      }
    }

    // 3. ICT OTE 0.705 (Vùng hồi 0.618–0.786 của con sóng đẩy 28 nến gần nhất)
    const win28 = arr.slice(Math.max(0, i - 28), i);
    if (win28.length >= 16) {
      const swH = Math.max(...win28.map(b => b.h));
      const swL = Math.min(...win28.map(b => b.l));
      const rng = swH - swL;
      if (rng >= safeAtr * 1.8) {
        const fibPos = isLong ? (swH - c.c) / rng : (c.c - swL) / rng;
        if (fibPos >= 0.60 && fibPos <= 0.80) {
          const confirmDir = isLong ? (c.c >= c.o) : (c.c <= c.o);
          if (confirmDir && (nearFvg || nearOb)) {
            return { id: 'OTE', tag: 'OTE 0.705', name: 'ICT OTE 0.705 + FVG/OB', grade: 'A+' };
          }
          if (confirmDir) {
            return { id: 'OTE', tag: 'OTE 0.705', name: 'ICT OTE 0.705', grade: 'A' };
          }
        }
      }
    }
    return null;
  }

  function checkEmaPullbackZone(arr, idx, isLong, atrNow) {
    if (!arr || idx < 60) return { blockEntry: false, nearZone: null, strongRetrace: false, label: 'Chưa đủ dữ liệu EMA' };
    const sub = arr.slice(Math.max(0, idx - 240), idx + 1);
    const n = sub.length - 1;
    const c = sub[n], p = sub[n - 1] || c;
    const atr = Math.max(1e-6, atrNow || c.c * 0.003);
    const emas = [
      { k: 'EMA20',  v: calcEMA(sub, 20)[n]  },
      { k: 'EMA34',  v: calcEMA(sub, 34)[n]  },
      { k: 'EMA50',  v: calcEMA(sub, 50)[n]  },
      { k: 'EMA89',  v: calcEMA(sub, 89)[n]  },
      { k: 'EMA200', v: calcEMA(sub, Math.min(200, sub.length))[n] },
    ].filter(x => Number.isFinite(x.v));

    // Tìm các đường EMA đang nằm sát giá (<= 0.85 ATR)
    const touched = emas.filter(x => Math.abs(c.c - x.v) <= atr * 0.85);
    const bigBody = Math.abs(c.c - c.o) >= atr * 0.85;
    const isBullBar = c.c > c.o;
    const isBearBar = c.c < c.o;
    const prevBull = p.c > p.o;
    const prevBear = p.c < p.o;

    // 1. Tránh vào ngược vùng giá đang hồi MẠNH chạm cụm EMA (20/34/50/89/200)
    //    Ví dụ: Muốn SELL nhưng giá vừa đạp mạnh chạm hỗ trợ EMA34/50/89/200 có râu bật tăng
    //    Hoặc muốn BUY nhưng giá vừa sập mạnh xuyên xuống / hồi mạnh đâm vào kháng cự EMA
    const lowerWick = (Math.min(c.o, c.c) - c.l) / Math.max(1e-6, c.h - c.l);
    const upperWick = (c.h - Math.max(c.o, c.c)) / Math.max(1e-6, c.h - c.l);
    const bounceUpAtEma = touched.some(x => x.v <= c.c + atr * 0.25) && ((isBullBar && bigBody) || (lowerWick >= 0.45 && c.c >= p.c));
    const rejectDnAtEma = touched.some(x => x.v >= c.c - atr * 0.25) && ((isBearBar && bigBody) || (upperWick >= 0.45 && c.c <= p.c));
    const emaStackUp = emas.length >= 4 && emas[0].v >= emas[1].v && emas[1].v >= emas[2].v;
    const emaStackDn = emas.length >= 4 && emas[0].v <= emas[1].v && emas[1].v <= emas[2].v;

    // Nếu định SELL mà cụm EMA lớn (34/50/89/200) xếp tăng & giá đang bật mạnh ở EMA -> CHẶN
    if (!isLong && touched.length >= 1 && (bounceUpAtEma || (emaStackUp && prevBull && isBullBar))) {
      const names = touched.map(x => x.k).join('/');
      return { blockEntry: true, strongRetrace: true, nearZone: names, label: `Tránh SELL: giá hồi bật mạnh tại ${names}` };
    }
    // Nếu định BUY mà cụm EMA lớn (34/50/89/200) xếp giảm & giá đang bị đạp mạnh ở EMA -> CHẶN
    if (isLong && touched.length >= 1 && (rejectDnAtEma || (emaStackDn && prevBear && isBearBar))) {
      const names = touched.map(x => x.k).join('/');
      return { blockEntry: true, strongRetrace: true, nearZone: names, label: `Tránh BUY: giá bị từ chối mạnh tại ${names}` };
    }

    // 2. Xác nhận vùng hồi đẹp thuận xu hướng (giá test nhẹ EMA20/34/50/89/200)
    if (touched.length >= 1) {
      const names = touched.map(x => x.k).join('/');
      return { blockEntry: false, strongRetrace: false, nearZone: names, label: `Vùng hồi đẹp tại ${names}` };
    }
    return { blockEntry: false, strongRetrace: false, nearZone: null, label: 'Ngoài cụm EMA (20/34/50/89/200)' };
  }

  function detectSidewayTargetDir(arr, idx = null) {
    const end = idx == null ? arr.length - 1 : Math.min(idx, arr.length - 1);
    if (!arr || end < 25) return { isSideway: false, dir: 'flat', score: 0, conf: 50, label: 'Chưa đủ dữ liệu' };
    const winStart = Math.max(0, end - 20);
    const slice = arr.slice(winStart, end + 1);
    const atrArr = calcATR(arr.slice(Math.max(0, end - 40), end + 1), 14);
    const atrNow = atrArr[atrArr.length - 1] || (arr[end].c * 0.003);
    const atrPrev = atrArr.length >= 6 ? (atrArr[atrArr.length - 6] || atrNow) : atrNow;
    const hi = Math.max(...slice.map(b => b.h));
    const lo = Math.min(...slice.map(b => b.l));
    const rng = Math.max(1e-6, hi - lo);
    const ema20Arr = calcEMA(arr.slice(Math.max(0, end - 45), end + 1), 20);
    const ema50Arr = calcEMA(arr.slice(Math.max(0, end - 65), end + 1), 50);
    const e20 = ema20Arr[ema20Arr.length - 1] || arr[end].c;
    const e50 = ema50Arr[ema50Arr.length - 1] || arr[end].c;
    const rsiArr = calcRSI(arr.slice(Math.max(0, end - 40), end + 1), 14);
    const rsi = rsiArr[rsiArr.length - 1] || 50;

    // Nhận diện biên hẹp / sideway: biên 20 nến <= 4.5 ATR hoặc EMA20 sát EMA50 <= 0.4 ATR
    const isSideway = (rng <= atrNow * 4.5) || (Math.abs(e20 - e50) <= atrNow * 0.4);
    let score = 0;

    // (1) Volume delta: khối lượng nến tăng vs nến giảm trong 12 nến gần nhất
    let bullVol = 0, bearVol = 0;
    for (let k = Math.max(0, end - 11); k <= end; k++) {
      const v = Number(arr[k].v || 1);
      if (arr[k].c >= arr[k].o) bullVol += v;
      else bearVol += v;
    }
    if (bullVol > bearVol * 1.12) score += 2;
    else if (bearVol > bullVol * 1.12) score -= 2;

    // (2) Động lượng ROC 5 nến + vị trí giá đóng cửa trong biên độ
    const cNow = arr[end].c;
    const cBack = arr[Math.max(0, end - 5)].c;
    if (cNow > cBack + atrNow * 0.25) score += 1.5;
    else if (cNow < cBack - atrNow * 0.25) score -= 1.5;
    const posInRange = (cNow - lo) / rng;
    if (posInRange >= 0.62) score += 1;
    else if (posInRange <= 0.38) score -= 1;

    // (3) RSI14 midline bias
    if (rsi >= 53) score += 1;
    else if (rsi <= 47) score -= 1;

    // (4) Độ mở rộng ATR (breakout lực mạnh theo nến gần nhất)
    if (atrNow > atrPrev * 1.05) {
      if (cNow > arr[end].o) score += 1.2;
      else if (cNow < arr[end].o) score -= 1.2;
    }

    // (5) Quét thanh khoản (râu nến từ chối biên dưới -> ưu tiên tăng, biên trên -> ưu tiên giảm)
    const last3 = arr.slice(Math.max(0, end - 2), end + 1);
    const sweptLo = last3.some(b => b.l <= lo + rng * 0.08 && b.c > lo + rng * 0.25);
    const sweptHi = last3.some(b => b.h >= hi - rng * 0.08 && b.c < hi - rng * 0.25);
    if (sweptLo && !sweptHi) score += 1.5;
    else if (sweptHi && !sweptLo) score -= 1.5;

    const dir = score >= 1.2 ? 'up' : (score <= -1.2 ? 'dn' : 'flat');
    const conf = Math.min(88, Math.max(45, Math.round(50 + Math.abs(score) * 5.8)));
    const label = dir === 'up' ? 'Hướng muốn đến: TĂNG ↑' : (dir === 'dn' ? 'Hướng muốn đến: GIẢM ↓' : 'Sideway trung lập');
    return { isSideway, dir, score: +score.toFixed(1), conf, label, rsi: +rsi.toFixed(1), atrExpanding: atrNow > atrPrev * 1.05 };
  }

  function getHtfBiasAtTime(htfArr, targetT) {
    if (!htfArr || htfArr.length < 30) return 'flat';
    // V8.0 Section 7: Closed-candle HTF Bias (exclude unclosed/forming HTF candle)
    const diffs = [];
    const sampleStart = Math.max(1, htfArr.length - 12);
    for (let j = sampleStart; j < htfArr.length; j++) {
      const d = (htfArr[j].t || 0) - (htfArr[j - 1].t || 0);
      if (d > 0) diffs.push(d);
    }
    diffs.sort((a, b) => a - b);
    const stepMs = diffs.length ? diffs[Math.floor(diffs.length / 2)] : 14400000;
    let idx = -1;
    for (let k = htfArr.length - 1; k >= 0; k--) {
      if ((htfArr[k].t + stepMs) <= targetT) { idx = k; break; }
    }
    if (idx < 25) return 'flat';
    const sub = htfArr.slice(Math.max(0, idx - 60), idx + 1);
    const e20 = calcEMA(sub, 20);
    const e50 = calcEMA(sub, 50);
    const n = sub.length - 1;
    const sw = detectSidewayTargetDir(sub, n);
    if (sw.isSideway && sw.dir !== 'flat') return sw.dir;
    if (e20[n] > e50[n] && sub[n].c >= e50[n] * 0.998) return 'up';
    if (e20[n] < e50[n] && sub[n].c <= e50[n] * 1.002) return 'dn';
    return 'flat';
  }

  function calcTrendContinuationFromHistory(sym, tf = '1h') {
    const arr = state.candles[keyOf(sym, tf)] || [];
    if (arr.length < 30) return { dir: 'flat', prob: 50, label: 'Chưa đủ dữ liệu', basis: '' };
    const e20 = calcEMA(arr, 20);
    const e50 = calcEMA(arr, 50);
    const last = arr.length - 1;
    const isUpNow = (e20[last] || arr[last].c) >= (e50[last] || arr[last].c);
    // Đếm độ bền xu hướng qua 20 nến gần nhất
    let sameTrendBars = 0, hhhl = 0, lhlh = 0;
    const start = Math.max(2, last - 20);
    for (let i = start; i <= last; i++) {
      const up = (e20[i] || arr[i].c) >= (e50[i] || arr[i].c);
      if (up === isUpNow) sameTrendBars++;
      if (arr[i].h >= arr[i - 1].h && arr[i].l >= arr[i - 1].l) hhhl++;
      if (arr[i].h <= arr[i - 1].h && arr[i].l <= arr[i - 1].l) lhlh++;
    }
    const barPersist = sameTrendBars / (last - start + 1);
    const structScore = isUpNow ? (hhhl / Math.max(1, hhhl + lhlh)) : (lhlh / Math.max(1, hhhl + lhlh));
    // Kết hợp tỷ lệ thắng lịch sử thuận xu hướng từ buildRecentSignalHistoryForSym
    const h2 = buildRecentSignalHistoryForSym(sym, 60, 'h1');
    const wantSide = isUpNow ? 'long' : 'short';
    const closedSame = h2.filter(x => x.side === wantSide && (x.status === 'win' || x.status === 'loss'));
    const wrSame = closedSame.length >= 3
      ? (closedSame.filter(x => x.status === 'win').length / closedSame.length)
      : 0.55;
    const prob = Math.round(Math.min(92, Math.max(35, (barPersist * 0.4 + structScore * 0.3 + wrSame * 0.3) * 100)));
    const label = prob >= 58 ? (isUpNow ? 'Tiếp diễn Tăng' : 'Tiếp diễn Giảm') : 'Đi ngang / Giằng co';
    const basis = closedSame.length >= 3
      ? `Quá khứ ${Math.round(wrSame * 100)}% WR (${closedSame.filter(x => x.status === 'win').length}/${closedSame.length}) · ${sameTrendBars}/${last - start + 1} nến giữ xu hướng`
      : `${sameTrendBars}/${last - start + 1} nến giữ xu hướng · cấu trúc ${isUpNow ? 'HH/HL' : 'LH/LL'}`;
    return { dir: prob >= 58 ? (isUpNow ? 'up' : 'dn') : 'flat', prob, label, basis };
  }

  function calcTpRates(list) {
    const resolved = (list || []).filter(x => x.status === 'win' || x.status === 'loss');
    const n = resolved.length;
    const t1 = resolved.filter(x => x.hitTp1 || x.status === 'win').length;
    const t2 = resolved.filter(x => x.hitTp2).length;
    const t3 = resolved.filter(x => x.hitTp3).length;
    const be = resolved.filter(x => x.hitTp1 && x.beMoved && !x.hitTp2).length;
    return {
      n, t1, t2, t3, be,
      p1: n ? Math.round((t1 / n) * 100) : 0,
      p2: n ? Math.round((t2 / n) * 100) : 0,
      p3: n ? Math.round((t3 / n) * 100) : 0
    };
  }

  function evaluateIctM15H4(sym) {
    const h4 = state.candles[keyOf(sym, '4h')] || [];
    const m15 = state.candles[keyOf(sym, '15m')] || [];
    if (h4.length < 30 || m15.length < 30) return null;
    // V8.5: Chỉ dùng nến H4 ĐÃ ĐÓNG (loại bỏ nến H4 cuối đang hình thành) để bias, range & DOL không repaint
    const h4Closed = h4.length > 30 ? h4.slice(0, -1) : h4;
    const h4Last = h4Closed.length - 1;
    const m15Last = m15.length - 1;
    const h4Bias = getHtfBiasAtTime(h4Closed, h4Closed[h4Last].t + 14400000);
    const h4Sw = detectSidewayTargetDir(h4Closed, h4Last);
    const dir = h4Bias !== 'flat' ? h4Bias : (h4Sw.dir !== 'flat' ? h4Sw.dir : (h4Closed[h4Last].c >= h4Closed[Math.max(0, h4Last - 10)].c ? 'up' : 'dn'));
    const isLong = dir === 'up';

    // Vùng Premium / Discount & Draw on Liquidity (DOL) trên nến H4 đã đóng
    const h4Win = h4Closed.slice(-30);
    const h4High = Math.max(...h4Win.map(b => b.h));
    const h4Low = Math.min(...h4Win.map(b => b.l));
    const h4Eq = (h4High + h4Low) / 2;
    const curP = m15[Math.max(0, m15Last - 1)].c;
    const zoneLbl = curP >= h4Eq ? 'Premium (Vùng bán)' : 'Discount (Vùng mua)';
    const zoneAligned = isLong ? (curP <= h4Eq * 1.002) : (curP >= h4Eq * 0.998);
    const dolPrice = isLong ? h4High : h4Low;
    const dolName = isLong ? 'BSL H4 (Đỉnh gần)' : 'SSL H4 (Đáy gần)';

    // Tìm cò vào lệnh M15 (FVG / OB / ICT SB / Judas / OTE 0.705)
    const m15Atr = getAtrForTf(sym, '15m', 14).atr || curP * 0.003;
    const h4Atr = getAtrForTf(sym, '4h', 14).atr || m15Atr * 2.5;
    const m15Fvgs = detectFVGs(m15.slice(-60));
    const m15Obs = detectOBs(m15.slice(-60), 1.05, 6);
    const nearFvg = m15Fvgs.slice().reverse().find(f => (isLong ? f.type === 'bull' : f.type === 'bear') && Math.abs(curP - f.ce) <= m15Atr * 2.5) || null;
    const nearOb = m15Obs.slice().reverse().find(o => (isLong ? o.type === 'bull' : o.type === 'bear') && Math.abs(curP - o.mid) <= m15Atr * 3.0) || null;
    const ictHit = detectIctSmcSetups(m15, m15Last, isLong, m15Atr, Boolean(nearFvg), Boolean(nearOb));
    const emaChk = checkEmaPullbackZone(m15, m15Last, isLong, m15Atr);
    const kz = getActiveKillzoneUtc7(m15[m15Last].t);
    const hr7 = new Date(Date.now() + 7 * 3600 * 1000).getUTCHours();
    const inDeadHr = hr7 >= 23 || hr7 < 7;

    const entry = nearOb ? nearOb.mid : (nearFvg ? nearFvg.ce : curP);
    const smart = computeSmartSlTp(isLong, entry, h4Atr, nearFvg, nearOb, [{ dir: isLong ? 'up' : 'dn', price: dolPrice, shortLbl: dolName, kind: 'DOL' }], '15m', '4h', h4High, h4Low, { sym, atrTf: '4h', allowTightRange: true, slAtrMult: 1.35, minRr1: 1.20 });

    let status = 'wait', statusLbl = 'CHỜ HỒI M15';
    if (inDeadHr) {
      status = 'skip'; statusLbl = 'NGOÀI GIỜ (23–07h)';
    } else if (emaChk.blockEntry) {
      status = 'wait'; statusLbl = 'CHỜ QUA HỒI EMA';
    } else if (ictHit && zoneAligned) {
      status = 'go'; statusLbl = `VÀO ĐƯỢC · ${ictHit.grade}`;
    } else if ((nearOb || nearFvg) && zoneAligned && kz.id !== 'off') {
      status = 'go'; statusLbl = 'VÀO ĐƯỢC · A';
    } else if ((nearOb || nearFvg) && zoneAligned) {
      status = 'wait'; statusLbl = 'CHỜ KILLZONE';
    }

    const triggerLbl = ictHit ? ictHit.name : (nearOb ? 'Order Block M15' : (nearFvg ? 'FVG M15' : 'Chờ OB / FVG / Sweep M15'));
    return {
      sym, isLong, sideLbl: isLong ? 'BUY (Long)' : 'SELL (Short)',
      h4BiasLbl: isLong ? '↑ TĂNG' : '↓ GIẢM',
      zoneLbl, zoneAligned, h4Eq, dolName, dolPrice,
      triggerLbl, kzLbl: kz.label, emaLbl: emaChk.label,
      status, statusLbl,
      entry, sl: smart.sl, tp1: smart.tp1, tp2: smart.tp2, tp3: smart.tp3,
      rr1: smart.rr1, rr2: smart.rr2, rr3: smart.rr3
    };
  }

  function renderIctM15H4Card() {
    const el = $('#ictM15H4Card');
    if (!el) return;
    const d = evaluateIctM15H4(state.sym);
    if (!d) {
      el.innerHTML = `<div class="ict-m15h4-box"><div class="ict-m15h4-hd"><b>⚡ GỢI Ý SMC/ICT · H4 → M15</b><span class="ict-status-pill skip">Đang tải</span></div><div style="font-size:10.5px;color:var(--text-3)">Chờ dữ liệu H4 và M15…</div></div>`;
      return;
    }
    el.innerHTML = `<div class="ict-m15h4-box">
      <div class="ict-m15h4-hd">
        <b>⚡ SMC/ICT ĐỊNH HƯỚNG H4 → M15</b>
        <span class="ict-status-pill ${d.status}">${d.statusLbl}</span>
      </div>
      <div class="ict-m15h4-grid">
        <div class="ict-m15h4-kv"><span>Định hướng H4</span><b class="${d.isLong ? 'up' : 'down'}">${d.h4BiasLbl} · ${d.sideLbl}</b></div>
        <div class="ict-m15h4-kv"><span>Vùng H4 (EQ ${fmtP(d.h4Eq, d.sym)})</span><b>${d.zoneLbl}</b></div>
        <div class="ict-m15h4-kv"><span>DOL Mục tiêu H4</span><b>${d.dolName}: ${fmtP(d.dolPrice, d.sym)}</b></div>
        <div class="ict-m15h4-kv"><span>Cò vào lệnh M15</span><b>${d.triggerLbl}</b></div>
      </div>
      <div class="ict-m15h4-grid">
        <div class="ict-m15h4-kv"><span>Entry gợi ý (M15)</span><b>${fmtP(d.entry, d.sym)}</b></div>
        <div class="ict-m15h4-kv"><span>SL (ATR H4)</span><b class="down">${fmtP(d.sl, d.sym)}</b></div>
      </div>
      <div class="ict-m15h4-tp">
        <div class="ict-m15h4-kv"><span>TP1 (${d.rr1.toFixed(1)}R · ${fmtP(Math.abs(d.tp1 - d.entry), d.sym)} giá)</span><b class="up">${fmtP(d.tp1, d.sym)}</b></div>
        <div class="ict-m15h4-kv"><span>TP2 (${d.rr2.toFixed(1)}R · ${fmtP(Math.abs(d.tp2 - d.entry), d.sym)} giá)</span><b class="up">${fmtP(d.tp2, d.sym)}</b></div>
        <div class="ict-m15h4-kv"><span>TP3 (${d.rr3.toFixed(1)}R · ${fmtP(Math.abs(d.tp3 - d.entry), d.sym)} giá)</span><b class="up">${fmtP(d.tp3, d.sym)}</b></div>
      </div>
      <div class="ict-m15h4-why">
        <b>Phiên:</b> ${d.kzLbl} · <b>EMA:</b> ${d.emaLbl} · <b>Khớp vùng P/D:</b> ${d.zoneAligned ? '✓ Đúng vùng' : '× Chưa đúng vùng (tránh đuổi giá)'}
      </div>
    </div>`;
  }

  function scoreIntradayCandidate(c) {
    let sc = 0;
    sc += c.grade === 'A+' ? 30 : (c.grade === 'A' ? 20 : 8);
    if (c.ictTag === 'ICT SB') sc += 18;
    else if (c.ictTag === 'Judas') sc += 16;
    else if (c.ictTag === 'OTE 0.705') sc += 14;
    if (c.session && /KZ|London|NY/i.test(c.session)) sc += 10;
    const rrVal = Math.min(4.0, Math.max(0.8, Number(c.rr2 || c.rr1 || c.rr || 1.2)));
    sc += rrVal * 5;
    if (c.setup === 'h4') sc += 18; // V4.7: Ưu tiên mạnh H4 (M15·ATR H4) nếu cùng sóng với H1
    else if (c.setup === 'm5_h1') sc += (c.ictTag ? 6 : 2); // H1 (M5·ATR H1)
    if (c.source === 'live') sc += 6;
    return Math.min(99, Math.round(sc));
  }


  // V5.7: Khung 1H — Nến đảo chiều + Phân kỳ kép RSI(14) & MACD(12,26,9), SL dưới đáy/trên đỉnh, TP Fib >= 0.5 (>= $10 @ 0.005 lot)
  // V195: Đa khung M15 · M30 · 1H · 4H Phân kỳ kép RSI+MACD (giữ hàm buildH1DivSignalsForSym tương thích ngược)
  function buildMtfDivSignalsForSym(sym, limit = 100, tfFilter = 'all') {
    if (sym === 'PAXGUSDT' && !isXauSourceUnified()) return [];
    const h4Arr = state.candles[keyOf(sym, '4h')] || [];
    const getH4SimpleBiasAt = (targetT) => {
      if (h4Arr.length < 30) return 'flat';
      let idx = -1;
      for (let k = h4Arr.length - 1; k >= 0; k--) {
        if (h4Arr[k].t <= targetT) { idx = k; break; }
      }
      if (idx < 25) return 'flat';
      const sub = h4Arr.slice(Math.max(0, idx - 60), idx + 1);
      const e20 = calcEMA(sub, 20);
      const e50 = calcEMA(sub, 50);
      const n = sub.length - 1;
      if (e20[n] != null && e50[n] != null) {
        if (e20[n] > e50[n] && sub[n].c >= e50[n] * 0.998) return 'up';
        if (e20[n] < e50[n] && sub[n].c <= e50[n] * 1.002) return 'dn';
      }
      return 'flat';
    };

    const tfDefs = [
      { key: '15m', lbl: 'M15', maxBars: 180, checkDead: false, checkH4Bias: true },
      { key: '30m', lbl: 'M30', maxBars: 180, checkDead: false, checkH4Bias: true },
      { key: '1h',  lbl: '1H',  maxBars: 180, checkDead: false, checkH4Bias: true },
      { key: '4h',  lbl: '4H',  maxBars: 120, checkDead: false, checkH4Bias: false }
    ].filter(d => tfFilter === 'all' || d.key === tfFilter);

    const out = [];
    for (const td of tfDefs) {
      const arr = state.candles[keyOf(sym, td.key)] || [];
      if (arr.length < 65) continue;
      const rsi = calcRSI(arr, 14);
      const macdObj = calcMACD(arr, 12, 26, 9);
      const atr = calcATR(arr, 14);
      let lastIdx = -99;

      for (let i = 60; i < arr.length - 1; i++) {
        if (i - lastIdx < 10) continue;
        const div = detectRsiMacdDivAt(arr, rsi, macdObj, i);
        if (!div) continue;
        const c = arr[i];
        // V196: Đã bỏ lọc giờ chết
        const isLong = div.isLong;
        if (td.checkH4Bias) {
          const h4Bias = getH4SimpleBiasAt(c.t);
          if ((isLong && h4Bias === 'dn') || (!isLong && h4Bias === 'up')) continue;
        }
        const entry = c.c;
        const a = atr[i] || entry * 0.004;
        const buf = Math.max(a * 0.15, entry * 0.0006);
        const sl = isLong ? (div.swingExtreme - buf) : (div.swingExtreme + buf);
        const slDist = Math.abs(entry - sl);
        if (slDist <= entry * 0.0008) continue;
        const fib = getFibRetracementTargets(sym, arr, i, isLong, entry, BOT_MIN_PROFIT_USD);
        let status = 'open', closeTime = null, closePrice = null, closeReason = '';
        let hitTp1 = false, hitTp2 = false, hitTp3 = false;
        for (let j = i + 1; j < Math.min(arr.length, i + td.maxBars); j++) {
          if (isLong) {
            if (!hitTp1 && arr[j].l <= sl) { status = 'loss'; closePrice = sl; closeTime = arr[j].t; closeReason = 'Chạm SL'; break; }
            if (!hitTp1 && arr[j].h >= fib.tp1) { status = 'win'; hitTp1 = true; closePrice = fib.tp1; closeTime = arr[j].t; closeReason = 'Chạm TP1 (Fib)'; }
            if (hitTp1 && !hitTp2 && arr[j].h >= fib.tp2) hitTp2 = true;
            if (hitTp2 && !hitTp3 && arr[j].h >= fib.tp3) { hitTp3 = true; break; }
            if (hitTp1 && arr[j].l <= sl) break;
          } else {
            if (!hitTp1 && arr[j].h >= sl) { status = 'loss'; closePrice = sl; closeTime = arr[j].t; closeReason = 'Chạm SL'; break; }
            if (!hitTp1 && arr[j].l <= fib.tp1) { status = 'win'; hitTp1 = true; closePrice = fib.tp1; closeTime = arr[j].t; closeReason = 'Chạm TP1 (Fib)'; }
            if (hitTp1 && !hitTp2 && arr[j].l <= fib.tp2) hitTp2 = true;
            if (hitTp2 && !hitTp3 && arr[j].l <= fib.tp3) { hitTp3 = true; break; }
            if (hitTp1 && arr[j].h >= sl) break;
          }
          if (utcWeekKey(arr[j].t) !== utcWeekKey(c.t)) {
            const eowP = arr[j - 1] ? arr[j - 1].c : arr[j].o;
            const eowD = isLong ? (eowP - entry) : (entry - eowP);
            closePrice = eowP;
            closeTime = arr[j - 1] ? arr[j - 1].t : arr[j].t;
            status = (hitTp1 || eowD >= 0) ? 'win' : 'loss';
            closeReason = 'Đóng cuối tuần (00:00 UTC)';
            break;
          }
        }
        const priceDelta = closePrice != null ? (isLong ? closePrice - entry : entry - closePrice) : null;
        const rr1 = Math.abs(fib.tp1 - entry) / Math.max(1e-6, slDist);
        const tagLbl = `${td.lbl} PK kép`;
        out.push({
          id: `mtfdiv_${td.key}_${sym}_${c.t}`,
          sym, tf: td.key, setup: 'h1_div', atrTf: td.key, divTf: td.key,
          side: isLong ? 'long' : 'short',
          entry, sl, tp1: fib.tp1, tp2: fib.tp2, tp3: fib.tp3,
          hitTp1, hitTp2, hitTp3, beMoved: false, tpReachedPct: hitTp3 ? 100 : (hitTp2 ? 67 : (hitTp1 ? 33 : 0)),
          tpLabel: fib.tpLabel,
          entryTrigger: `${td.lbl} · ${div.tag}`,
          ictTag: tagLbl,
          srcSetupLbl: tagLbl,
          rr: rr1, rr1, rr2: Math.abs(fib.tp2 - entry) / Math.max(1e-6, slDist), rr3: Math.abs(fib.tp3 - entry) / Math.max(1e-6, slDist),
          status, session: getSessionNameUtc7(c.t), grade: 'A+',
          time: c.t, closeTime, closePrice, closeReason, priceDelta, source: `mtfdiv_${td.key}`
        });
        lastIdx = i;
      }
    }
    out.sort((a, b) => (b.time || 0) - (a.time || 0));
    return out.slice(0, limit);
  }

  function buildH1DivSignalsForSym(sym, limit = 100) {
    return buildMtfDivSignalsForSym(sym, limit, 'all');
  }

  function renderMtfDivFilterBarHtml(sym) {
    const cur = state.divTfFilter || 'all';
    const allDiv = buildMtfDivSignalsForSym(sym, 200, 'all');
    const cnt = (tf) => tf === 'all' ? allDiv.length : allDiv.filter(x => x.tf === tf).length;
    const pill = (val, label) => `<button type="button" class="div-tf-flt-btn${cur === val ? ' active' : ''}" data-divtf="${val}" style="font-size:8.9px;padding:2px 8px;border-radius:999px;border:1px solid ${cur === val ? 'var(--gold,#d97706)' : 'var(--border)'};background:${cur === val ? 'var(--gold,#d97706)' : 'var(--bg-1,#fff)'};color:${cur === val ? '#fff' : 'var(--text-2)'};cursor:pointer;font-weight:700">${label} (${cnt(val)})</button>`;
    return `<div style="margin:5px 0 6px;padding:6px 8px;border:1px solid var(--border);border-radius:8px;background:var(--surface-2,rgba(148,163,184,0.08));display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:9.3px">
      <b style="margin-right:2px">Lọc khung PK kép:</b>
      ${pill('all', 'Tất cả 4TF')}
      ${pill('15m', 'M15')}
      ${pill('30m', 'M30')}
      ${pill('1h', '1H')}
      ${pill('4h', '4H')}
    </div>`;
  }

    // V9.4: Tín hiệu theo FVG H1 (non-repainting)
  // 1. Có CHoCH / BOS rõ trên H1 + bật từ OB tạo FVG 100% chưa bị lấp trước nến xác nhận.
  // 2. Râu nến quay về chạm/gần mép FVG (biên <= 0.25 × ATR(14) H1) rồi đóng nến xác nhận cùng chiều.
  // 3. Chặn kèo sát cản: tìm OB đối nghịch phía trước, chỉ nhận khi RR >= 1:1.5.
  function _buildObsUpToIdxH1(arr, structEvents, atrArr, upToIdx) {
    const obs = [];
    const seen = new Set();
    for (const ev of structEvents) {
      if (!ev || (ev.type !== 'bos' && ev.type !== 'choch')) continue;
      const bIdx = ev.breakIdx;
      const pIdx = ev.pivotIdx;
      if (bIdx == null || pIdx == null || bIdx <= pIdx || bIdx > upToIdx || bIdx >= arr.length) continue;
      const dir = ev.dir === 'up' ? 'bull' : (ev.dir === 'dn' ? 'bear' : null);
      if (!dir) continue;
      let obIdx = pIdx;
      let extreme = dir === 'bull' ? Infinity : -Infinity;
      for (let i = Math.max(0, pIdx); i < bIdx; i++) {
        const bar = arr[i];
        const atr = atrArr[i] || (bar.c * 0.004);
        const isHighVol = (bar.h - bar.l) >= (2 * atr);
        const parsedH = isHighVol ? bar.l : bar.h;
        const parsedL = isHighVol ? bar.h : bar.l;
        if (dir === 'bull' && parsedL < extreme) { extreme = parsedL; obIdx = i; }
        if (dir === 'bear' && parsedH > extreme) { extreme = parsedH; obIdx = i; }
      }
      if (seen.has(obIdx)) continue;
      const obBar = arr[obIdx];
      const top = obBar.h, bot = obBar.l;
      let broken = false;
      for (let j = bIdx + 1; j <= upToIdx; j++) {
        if (dir === 'bull' ? (arr[j].c < bot) : (arr[j].c > top)) { broken = true; break; }
      }
      if (!broken) {
        seen.add(obIdx);
        obs.push({ type: dir, idx: obIdx, top, bot, mid: (top + bot) / 2, breakIdx: bIdx });
      }
    }
    return obs;
  }


  // ==================== V9.6: MODULE FVG H1 -> XÁC NHẬN M15 -> AUDIT (BỔ SUNG, BẬT/TẮT ĐƯỢC) ====================
  if (typeof state !== 'undefined' && typeof state.fvgH1V96Enabled === 'undefined') {
    state.fvgH1V96Enabled = true;
  }
  function _normalizeClosedCandlesV96(rawArr, tf = '15m') {
    return getClosedCandlesStrict(rawArr, tf).candles;
  }

  function _computeCoverageV96(closedArr) {
    if (!closedArr || !closedArr.length) {
      return { bars: 0, startMs: null, endMs: null, startStr: '—', endStr: '—', actualDays: 0, has90Days: false, statusLabel: 'KHÔNG CÓ DỮ LIỆU' };
    }
    const startMs = closedArr[0].t;
    const endMs = closedArr[closedArr.length - 1].t;
    const actualDays = +((endMs - startMs) / 86400000).toFixed(1);
    const has90Days = actualDays >= 88.5;
    const fmtD = (ms) => new Date(ms + 7 * 3600 * 1000).toISOString().slice(0, 10);
    return {
      bars: closedArr.length,
      startMs,
      endMs,
      startStr: fmtD(startMs),
      endStr: fmtD(endMs),
      actualDays,
      has90Days,
      statusLabel: has90Days ? 'ĐỦ 90 NGÀY' : `THIẾU DỮ LIỆU (${actualDays}/90 ngày)`
    };
  }

  function buildFvgH1AuditV96(sym, opts = {}) {
    const rawH1 = opts.h1Candles || (state.candles[keyOf(sym, '1h')] || []);
    const rawM15 = opts.m15Candles || (state.candles[keyOf(sym, '15m')] || []);
    const h1 = _normalizeClosedCandlesV96(rawH1);
    const m15 = _normalizeClosedCandlesV96(rawM15);
    const covH1 = _computeCoverageV96(h1);
    const covM15 = _computeCoverageV96(m15);
    const emptyStats = () => ({
      total: 0, active: 0, completed: 0,
      h1Linked: 0, h1Unlinked: 0,
      retested: 0, notRetested: 0,
      confirmed: 0, unconfirmed: 0,
      untouched: 0, partial: 0, filled: 0, invalidated: 0, expired: 0
    });
    const result = {
      version: 'V9.6',
      sym,
      generatedAt: new Date().toISOString(),
      closedCandlesOnly: true,
      coverage: { h1: covH1, m15: covM15 },
      stats: { bull: emptyStats(), bear: emptyStats() },
      events: [],
      activeEvents: [],
      completedEvents: [],
      signals: []
    };
    if (sym === 'PAXGUSDT' && !opts.h1Candles && !isXauSourceUnified()) return result;
    if (h1.length < 30) return result;

    const dec = (typeof symMeta === 'function' ? symMeta(sym).dec : 2) || 2;
    const isXau = sym === 'PAXGUSDT';
    const atrH1 = calcATR(h1, 14);
    const swLenH1 = Math.max(5, (typeof state !== 'undefined' && state?.cfg?.swingLen) ? state.cfg.swingLen : 5);
    const stH1 = detectStructure(h1, swLenH1, { symbol: sym, timeframe: '1h', level: 'MAJOR' });
    const h1Events = (stH1.events || []).filter(e => e && (e.type === 'bos' || e.type === 'choch') && (e.dir === 'up' || e.dir === 'dn'));

    const stM15 = m15.length >= 25
      ? detectStructure(m15, 3, { symbol: sym, timeframe: '15m', level: 'INTERMEDIATE' })
      : { events: [] };
    const m15Events = (stM15.events || []).filter(e => e && (e.type === 'bos' || e.type === 'choch') && (e.dir === 'up' || e.dir === 'dn'));

    const MAX_CONFIRM_MS = 24 * 3600 * 1000;
    const seenIds = new Set();
    const lastClosedH1T = h1[h1.length - 1].t;
    const lastClosedM15T = m15.length ? m15[m15.length - 1].t : lastClosedH1T;

    for (let i = 2; i < h1.length; i++) {
      const a = h1[i - 2], cBar = h1[i];
      let dir = null, origTop = NaN, origBot = NaN;
      if (cBar.l > a.h) {
        dir = 'bull'; origTop = cBar.l; origBot = a.h;
      } else if (cBar.h < a.l) {
        dir = 'bear'; origTop = a.l; origBot = cBar.h;
      }
      if (!dir || !(origTop > origBot)) continue;

      const isLong = dir === 'bull';
      const formedAt = cBar.t;
      const eventId = `fvgh1_${sym}_${dir}_${formedAt}`;
      if (seenIds.has(eventId)) continue;
      seenIds.add(eventId);

      // Cấu trúc H1 liên kết (không loại khỏi audit nếu không liên kết)
      const linkedEv = h1Events.find(ev =>
        ev.dir === (isLong ? 'up' : 'dn') &&
        ev.breakIdx >= i - 3 && ev.pivotIdx <= i
      ) || null;
      const h1Linked = Boolean(linkedEv);
      const h1StructType = linkedEv ? (linkedEv.eventType === 'MSS' ? 'MSS' : (linkedEv.type === 'choch' ? 'CHoCH' : 'BOS')) : 'NONE';

      // Vòng đời FVG theo trình tự thời gian: untouched -> partial -> filled | invalidated
      // Quy ước khi 1 nến vừa xuyên toàn vùng vừa đóng vượt biên vô hiệu: ƯU TIÊN invalidated
      let lifecycle = 'untouched';
      let partialAt = null, completedAt = null;
      for (let j = i + 1; j < h1.length; j++) {
        const b = h1[j];
        const invalidClose = isLong ? (b.c < origBot) : (b.c > origTop);
        const fullFill = isLong ? (b.l <= origBot) : (b.h >= origTop);
        const partialTouch = isLong ? (b.l < origTop) : (b.h > origBot);
        if (invalidClose) {
          lifecycle = 'invalidated';
          completedAt = b.t;
          break;
        }
        if (fullFill) {
          lifecycle = 'filled';
          completedAt = b.t;
          break;
        }
        if (partialTouch && lifecycle === 'untouched') {
          lifecycle = 'partial';
          partialAt = b.t;
        }
      }

      // Kiểm tra retest & xác nhận M15 trong cửa sổ 24h sau khi FVG H1 hình thành
      const atr = atrH1[i] || (cBar.c * 0.004);
      const tol = 0.25 * atr;
      const deadlineMs = formedAt + MAX_CONFIRM_MS;
      let retestTime = null, retestIdx = -1, retestPrice = null;
      for (let m = 0; m < m15.length; m++) {
        const mb = m15[m];
        if (mb.t <= formedAt) continue;
        if (mb.t > deadlineMs) break;
        const touched = isLong
          ? (mb.l <= origTop + tol && mb.c >= origBot)
          : (mb.h >= origBot - tol && mb.c <= origTop);
        if (touched) {
          retestTime = mb.t;
          retestIdx = m;
          retestPrice = isLong ? mb.l : mb.h;
          break;
        }
      }

      // Xác nhận BOS/CHoCH/MSS M15 STRICTLY SAU retest và <= 24h
      let confirmEv = null;
      if (retestTime != null) {
        confirmEv = m15Events.find(ev =>
          ev.dir === (isLong ? 'up' : 'dn') &&
          ev.candleTime > retestTime &&
          ev.candleTime <= deadlineMs
        ) || null;
      }

      const isExpired = Math.max(lastClosedH1T, lastClosedM15T) > deadlineMs;
      let confirmed = false, confirmTime = null, confirmType = null, displacementMetrics = null;
      let unconfirmedReason = '';

      if (confirmEv) {
        confirmed = true;
        confirmTime = confirmEv.candleTime;
        confirmType = confirmEv.eventType === 'MSS' ? 'MSS' : (confirmEv.type === 'choch' ? 'CHoCH' : 'BOS');
        displacementMetrics = confirmEv.displacementMetrics || null;
      } else {
        if (m15.length < 25) unconfirmedReason = 'Thiếu dữ liệu M15 đóng nến';
        else if (lifecycle === 'invalidated' && retestTime == null) unconfirmedReason = 'Bị vô hiệu hóa (invalidated) trước retest';
        else if (lifecycle === 'filled' && retestTime == null) unconfirmedReason = 'Đã lấp (filled) trước retest';
        else if (retestTime == null) unconfirmedReason = isExpired ? 'Quá hạn 24h — chưa retest' : 'Đang chờ retest M15';
        else unconfirmedReason = isExpired ? 'Quá hạn 24h — đã retest nhưng chưa có BOS/CHoCH/MSS M15 sau retest' : 'Đã retest — chờ BOS/CHoCH/MSS M15';
      }

      const record = {
        eventId,
        sym,
        dir,
        formedAt,
        top: +origTop.toFixed(dec),
        bot: +origBot.toFixed(dec),
        size: +(origTop - origBot).toFixed(dec),
        h1Linked,
        h1StructType,
        lifecycle,
        isActive: lifecycle === 'untouched' || lifecycle === 'partial',
        partialAt,
        completedAt,
        retested: retestTime != null,
        retestTime,
        retestPrice: retestPrice != null ? +retestPrice.toFixed(dec) : null,
        confirmed,
        confirmTime,
        confirmType,
        displacementMetrics,
        expired: !confirmed && isExpired,
        finalStatus: confirmed ? 'confirmed' : (lifecycle === 'invalidated' || lifecycle === 'filled' ? lifecycle : (isExpired ? 'expired' : lifecycle)),
        unconfirmedReason: confirmed ? '' : unconfirmedReason
      };
      result.events.push(record);
      if (record.isActive) result.activeEvents.push(record);
      else result.completedEvents.push(record);

      const st = result.stats[dir];
      st.total++;
      if (record.isActive) st.active++; else st.completed++;
      if (h1Linked) st.h1Linked++; else st.h1Unlinked++;
      if (record.retested) st.retested++; else st.notRetested++;
      if (confirmed) st.confirmed++; else st.unconfirmed++;
      st[lifecycle] = (st[lifecycle] || 0) + 1;
      if (record.expired) st.expired++;

      // Tạo signal chuẩn cho bảng Tín hiệu gợi ý khi đã confirmed trên M15 (đúng trình tự)
      if (confirmed && confirmEv) {
        const cIdx = confirmEv.breakIdx;
        const entryBar = m15[cIdx];
        if (!entryBar) continue;
        const entry = entryBar.c;
        const slBuf = Math.max(atr * 0.15, entry * 0.0005);
        let sl = isLong
          ? (Math.min(retestPrice != null ? retestPrice : origBot, origBot) - slBuf)
          : (Math.max(retestPrice != null ? retestPrice : origTop, origTop) + slBuf);
        const minRisk = Math.max(atr * 0.25, entry * 0.0006);
        if (isLong && (entry - sl) < minRisk) sl = entry - minRisk;
        if (!isLong && (sl - entry) < minRisk) sl = entry + minRisk;
        const risk = Math.abs(entry - sl);
        if (risk <= 0) continue;

        const tp1 = isLong ? (entry + risk * 1.5) : (entry - risk * 1.5);
        const tp2 = isLong ? (entry + risk * 2.5) : (entry - risk * 2.5);
        const tp3 = isLong ? (entry + risk * 3.5) : (entry - risk * 3.5);

        let status = 'open', closeTime = null, closePrice = null, closeReason = 'Đang mở';
        let hitTp1 = false, hitTp2 = false, hitTp3 = false;
        for (let j = cIdx + 1; j < Math.min(m15.length, cIdx + 240); j++) {
          if (isLong) {
            if (!hitTp1 && m15[j].l <= sl) { status = 'loss'; closePrice = sl; closeTime = m15[j].t; closeReason = 'Chạm SL'; break; }
            if (!hitTp1 && m15[j].h >= tp1) { status = 'win'; hitTp1 = true; closePrice = tp1; closeTime = m15[j].t; closeReason = 'Chạm TP1 (1.5R)'; }
            if (hitTp1 && !hitTp2 && m15[j].h >= tp2) hitTp2 = true;
            if (hitTp2 && !hitTp3 && m15[j].h >= tp3) { hitTp3 = true; break; }
            if (hitTp1 && m15[j].l <= sl) break;
          } else {
            if (!hitTp1 && m15[j].h >= sl) { status = 'loss'; closePrice = sl; closeTime = m15[j].t; closeReason = 'Chạm SL'; break; }
            if (!hitTp1 && m15[j].l <= tp1) { status = 'win'; hitTp1 = true; closePrice = tp1; closeTime = m15[j].t; closeReason = 'Chạm TP1 (1.5R)'; }
            if (hitTp1 && !hitTp2 && m15[j].l <= tp2) hitTp2 = true;
            if (hitTp2 && !hitTp3 && m15[j].l <= tp3) { hitTp3 = true; break; }
            if (hitTp1 && m15[j].h >= sl) break;
          }
        }
        const dispTxt = displacementMetrics ? ` · disp ${displacementMetrics.bodyToAtr}ATR` : '';
        result.signals.push({
          id: eventId,
          sym, tf: '15m', setup: 'fvg_h1', atrTf: '1h',
          side: isLong ? 'long' : 'short',
          entry: +entry.toFixed(dec), sl: +sl.toFixed(dec),
          tp1: +tp1.toFixed(dec), tp2: +tp2.toFixed(dec), tp3: +tp3.toFixed(dec),
          hitTp1, hitTp2, hitTp3, beMoved: false,
          tpReachedPct: hitTp3 ? 100 : (hitTp2 ? 67 : (hitTp1 ? 33 : 0)),
          tpLabel: '1.5R / 2.5R / 3.5R',
          entryTrigger: `FVG H1 (${h1StructType}) → Retest → M15 ${confirmType}${dispTxt}`,
          ictTag: 'FVG H1 V9.6',
          srcSetupLbl: 'FVG H1',
          rr: 1.5, rr1: 1.5, rr2: 2.5, rr3: 3.5,
          status, session: typeof getSessionNameUtc7 === 'function' ? getSessionNameUtc7(confirmTime) : '',
          grade: h1Linked ? 'A+' : 'A',
          time: confirmTime,
          closeTime, closePrice: closePrice != null ? +closePrice.toFixed(dec) : null,
          closeReason,
          priceDelta: closePrice != null ? +(isLong ? closePrice - entry : entry - closePrice).toFixed(dec) : null,
          source: isXau ? (state.candleSource[keyOf(sym, '1h')] || state.xauActiveSource || 'Twelve Data XAU/USD') : 'Binance BTCUSDT',
          v96Record: record
        });
      }
    }

    result.events.sort((a, b) => (b.formedAt || 0) - (a.formedAt || 0));
    result.signals.sort((a, b) => (b.time || 0) - (a.time || 0));
    if (typeof state !== 'undefined') {
      state._fvgH1AuditV96 = state._fvgH1AuditV96 || {};
      state._fvgH1AuditV96[sym] = result;
    }
    return result;
  }

  function renderFvgH1AuditPanelHtmlV96(sym) {
    const enabled = state.fvgH1V96Enabled !== false;
    if (!enabled) {
      return `<div style="margin:5px 0;padding:6px 8px;border-radius:6px;background:var(--bg-2);border:1px dashed var(--border);font-size:9.5px;display:flex;justify-content:space-between;align-items:center">
        <span>Đang chạy <b>FVG H1 V9.4</b> (đã tắt V9.6).</span>
        <button type="button" id="btnToggleFvgV96" style="font-size:9px;padding:2px 6px;border-radius:4px;border:1px solid var(--accent);background:var(--bg-1);color:var(--text);cursor:pointer">Bật V9.6</button>
      </div>`;
    }
    const aud = (state._fvgH1AuditV96 && state._fvgH1AuditV96[sym]) || buildFvgH1AuditV96(sym);
    const ch = aud.coverage.h1, cm = aud.coverage.m15;
    const sb = aud.stats.bull, sr = aud.stats.bear;
    const fmtT = (ms) => ms ? new Date(ms + 7 * 3600 * 1000).toISOString().slice(5, 16).replace('T', ' ') : '—';
    const rows = aud.events.slice(0, 20).map(ev => `
      <tr>
        <td style="font-family:monospace;font-size:8.4px">${ev.dir === 'bull' ? '<b class="up">BULL</b>' : '<b class="down">BEAR</b>'}</td>
        <td style="font-size:8.4px">${fmtT(ev.formedAt)}</td>
        <td style="font-size:8.4px">${ev.bot}–${ev.top}</td>
        <td style="font-size:8.4px">${ev.h1StructType}</td>
        <td style="font-size:8.4px">${fmtT(ev.retestTime)}</td>
        <td style="font-size:8.4px">${ev.confirmed ? `<b class="up">${ev.confirmType}</b> ${fmtT(ev.confirmTime)}` : '—'}</td>
        <td style="font-size:8.4px">${ev.finalStatus}</td>
        <td style="font-size:8.2px;color:var(--text-3)">${ev.unconfirmedReason || 'OK'}</td>
      </tr>`).join('');
    return `<div style="margin:5px 0;padding:6px 7px;border-radius:6px;background:var(--bg-2);border:1px solid var(--border);font-size:9.3px;line-height:1.35">
      <div style="display:flex;align-items:center;gap:5px;margin-bottom:4px;flex-wrap:wrap">
        <b>FVG H1 Audit V9.6</b>
        <span class="acc-pill ${cm.has90Days ? 'high' : 'low'}" style="font-size:8.5px;padding:1px 5px">${cm.statusLabel}</span>
        <button type="button" id="btnExportFvgV96Json" style="margin-left:auto;font-size:8.6px;padding:1px 6px;border-radius:4px;border:1px solid var(--border);background:var(--bg-1);color:var(--text);cursor:pointer">Xuất JSON V9.6</button>
        <button type="button" id="btnToggleFvgV96" style="font-size:8.6px;padding:1px 6px;border-radius:4px;border:1px solid var(--border);background:var(--bg-1);color:var(--text);cursor:pointer">Quay về V9.4</button>
      </div>
      <div style="font-size:8.8px;color:var(--text-2);margin-bottom:4px">
        Độ phủ (nến đã đóng): H1 <b>${ch.bars}</b> nến (${ch.startStr} → ${ch.endStr}, <b>${ch.actualDays}d</b>) · M15 <b>${cm.bars}</b> nến (${cm.startStr} → ${cm.endStr}, <b>${cm.actualDays}d</b>)
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:5px;font-size:8.8px">
        <div style="padding:4px 5px;border-radius:4px;background:var(--bg-1);border-left:2px solid var(--up)">
          <b class="up">BULL (${sb.total})</b> · Active <b>${sb.active}</b> / Done <b>${sb.completed}</b><br>
          H1 link: ${sb.h1Linked}/${sb.h1Unlinked} · Retest: ${sb.retested}/${sb.notRetested}<br>
          M15 OK: <b>${sb.confirmed}</b> · Fill/Inv: ${sb.filled}/${sb.invalidated} · Hết hạn: ${sb.expired}
        </div>
        <div style="padding:4px 5px;border-radius:4px;background:var(--bg-1);border-left:2px solid var(--down)">
          <b class="down">BEAR (${sr.total})</b> · Active <b>${sr.active}</b> / Done <b>${sr.completed}</b><br>
          H1 link: ${sr.h1Linked}/${sr.h1Unlinked} · Retest: ${sr.retested}/${sr.notRetested}<br>
          M15 OK: <b>${sr.confirmed}</b> · Fill/Inv: ${sr.filled}/${sr.invalidated} · Hết hạn: ${sr.expired}
        </div>
      </div>
      <div style="max-height:170px;overflow:auto;border:1px solid var(--border);border-radius:4px;background:var(--bg-1)">
        <table style="width:100%;border-collapse:collapse;font-size:8.4px">
          <thead><tr style="background:var(--bg-2);text-align:left">
            <th style="padding:2px 3px">Hướng</th><th style="padding:2px 3px">Tạo H1</th><th style="padding:2px 3px">Biên FVG</th>
            <th style="padding:2px 3px">H1</th><th style="padding:2px 3px">Retest</th><th style="padding:2px 3px">M15</th>
            <th style="padding:2px 3px">TT</th><th style="padding:2px 3px">Lý do</th>
          </tr></thead>
          <tbody>${rows || '<tr><td colspan="8" style="padding:6px;text-align:center;color:var(--text-3)">Chưa có FVG H1 đóng nến.</td></tr>'}</tbody>
        </table>
      </div>
    </div>`;
  }


  // ============================================================================
  // SMC SYSTEM (He-thong-Smart-Money-Concept-SMC.pdf — TraderViet / finfin)
  // Ký hiệu: SMC (setup: 'smc', srcSetupLbl: 'SMC', độc lập, tính WR & Giả lập)
  // 1) Top-Down 3 khung: H4 -> H1 -> M15 (Cấu trúc trong cấu trúc)
  // 2) Đỉnh/Đáy chuẩn PDF (nến giảm cuối trước phá đỉnh / nến tăng cuối trước phá đáy)
  // 3) BOS đóng thân nến (Body Close Break — lọc râu giả)
  // 4) Liquidity (EQL/EQH) + Imbalance (FVG) xác nhận
  // 5) 2 loại OB: OB thông thường (2 nến ngược màu, nến 2 > nến 1) & Breaker Block
  // 6) Ngữ cảnh Wyckoff A-B-C-D (Spring / UTAD / LPS / LPSY)
  // 7) 3 loại điểm vào: Thông thường (mép OB), Rủi ro (50% OB), Thận trọng (BOS nến mạnh ít râu -> OB mới)
  // ============================================================================
  // V193: Cấu hình chuẩn hoá hệ thống SMC theo tài liệu PDF (TraderViet / finfin)
  // Trọng tâm: đồng thuận H4->H1->M15, BOS thân nến rõ ràng, OB/Breaker, Imbalance FVG,
  // Thanh khoản/Wyckoff A-D, LOẠI BỎ lệnh quá ngắn / SL quá sát Entry, cân đối R:R.
  const _SMC_PDF_CFG = {
    blockFilters: false,        // V194: BỎ bộ lọc chặn để hiển thị đầy đủ mọi kèo SMC (chỉ chấm điểm & gắn nhãn)
    minFitScore: 0,             // Không chặn theo điểm phù hợp mặc định
    minRr1: 1.5,                // Ngưỡng tham chiếu R:R TP1
    minSlAtrMult: 0.90,         // Ngưỡng tham chiếu gắn nhãn SL sát
    maxSlAtrMult: 3.80,         // Ngưỡng tham chiếu gắn nhãn SL rộng
    minSlPrice: {
      PAXGUSDT: 4.0,            // Tham chiếu XAU/USD $4.00
      BTCUSDT: 180.0            // Tham chiếu BTC/USDT $180
    },
    maxObAtrMult: 4.50,
    minClearBosBodyRatio: 0.58, // Clear BOS (PDF tr. 20, 81): thân nến lớn
    maxClearBosWickRatio: 0.25  // Clear BOS (PDF tr. 81): ít/không đuôi nến phá vỡ
  };

  function _smcPdfEvaluateFit({
    strictAligned, isClearBos, obType, obEngulfRatio, hasFvg, liq, entryType, slAtrMult, rr1T,
    sameImpulseCluster = false, pdAligned = false, pdZone = 'EQ', pdhPdlSweep = false,
    isChochToBos = false, dolRoomOk = true, isSilverBullet = false
  }) {
    const checklist = [];
    // 1. Cấu trúc đa khung H4 -> H1 -> M15 & CHoCH→BOS (20đ)
    const p1 = strictAligned ? 20 : (isChochToBos ? 15 : 12);
    checklist.push({
      label: 'Cấu trúc đa khung (H4→H1→M15)',
      ok: strictAligned,
      pts: p1,
      maxPts: 20,
      note: (strictAligned ? 'Đồng thuận 3 khung H4+H1+M15' : 'Chưa đồng thuận đủ 3 khung') + (isChochToBos ? ' · Xác nhận CHoCH→BOS' : '')
    });
    // 2 & 4. Chống đếm trùng (PDF 18 mô hình tr. 11): Clear BOS + Displacement + FVG cùng 1 nhịp impulse
    const rawP2 = isClearBos ? 15 : 9;
    const rawP4 = hasFvg ? 15 : 0;
    let p2 = rawP2;
    let p4 = rawP4;
    let antiDoubleCountApplied = false;
    if (sameImpulseCluster && isClearBos && hasFvg) {
      // Giới hạn tổng 2 mục cùng impulse tối đa 22/30 để không thổi phồng điểm từ 1 cây nến duy nhất
      p2 = 12;
      p4 = 10;
      antiDoubleCountApplied = true;
    }
    checklist.push({
      label: 'Clear BOS đóng thân (ít râu)',
      ok: isClearBos,
      pts: p2,
      maxPts: 15,
      note: (isClearBos ? 'Nến động lượng mạnh, ít râu phá vỡ' : 'Đóng thân thường') + (antiDoubleCountApplied ? ' · Chống đếm trùng impulse' : '')
    });
    // 3. Order Block chuẩn / Breaker / IFVG / Mitigation / Rejection (15đ)
    const highZone = obType === 'Breaker' || obType === 'IFVG' || obType === 'Rejection';
    const obOk = highZone || obEngulfRatio >= 1.15;
    const p3 = highZone ? 15 : (obEngulfRatio >= 1.35 ? 15 : (obEngulfRatio >= 1.15 ? 13 : 10));
    checklist.push({
      label: 'Order Block / Breaker / IFVG',
      ok: obOk,
      pts: p3,
      maxPts: 15,
      note: obType === 'Breaker' ? 'Breaker Block đảo chiều'
        : (obType === 'IFVG' ? 'IFVG (FVG ngược bị phá & đổi vai)'
          : (obType === 'Rejection' ? 'Rejection Block (râu từ chối ≥45%)'
            : (obType === 'Mitigation' ? 'Mitigation Block (hồi không quét đỉnh/đáy)' : `OB 2 nến (nến 2 / nến 1 = ${obEngulfRatio.toFixed(2)}×)`)))
    });
    // 4. Vùng cân bằng Imbalance / FVG (15đ)
    checklist.push({
      label: 'Imbalance / FVG 3 nến',
      ok: hasFvg,
      pts: p4,
      maxPts: 15,
      note: hasFvg
        ? (antiDoubleCountApplied ? 'Có FVG cùng nhịp BOS (đã khử đếm trùng)' : 'Có khoảng trống mất cân bằng độc lập')
        : 'Chưa có FVG kèm BOS'
    });
    // 5. Thanh khoản EQL/EQH, PDH/PDL, Premium/Discount & DOL (15đ)
    const liqBase = (liq.swept || pdhPdlSweep) ? 11 : (liq.hasEq ? 8 : 5);
    const contextBonus = (pdAligned ? 2 : 0) + (dolRoomOk ? 1 : 0) + (isSilverBullet ? 1 : 0);
    const p5 = Math.min(15, liqBase + contextBonus);
    checklist.push({
      label: 'Thanh khoản, PDH/PDL & Premium/Discount',
      ok: !!(liq.swept || pdhPdlSweep || liq.hasEq) && pdAligned,
      pts: p5,
      maxPts: 15,
      note: `${liq.wyckoff}${pdhPdlSweep ? ' · Quét PDH/PDL✓' : (liq.swept ? ' · Quét SL✓' : '')} · ${pdZone}${pdAligned ? '✓' : '⚠'}${isSilverBullet ? ' · SB✓' : ''}${dolRoomOk ? ' · DOL thoáng' : ' · DOL gần⚠'}`
    });
    // 6. Kiểu vào lệnh, độ bền SL & R:R (20đ)
    const entryPts = entryType === 'conservative' ? 10 : 6;
    const slRrOk = slAtrMult >= _SMC_PDF_CFG.minSlAtrMult && slAtrMult <= _SMC_PDF_CFG.maxSlAtrMult && rr1T >= _SMC_PDF_CFG.minRr1;
    const slPts = slRrOk ? (slAtrMult >= 1.15 ? 10 : 8) : 0;
    checklist.push({
      label: 'Entry, SL an toàn & R:R cân đối',
      ok: entryType === 'conservative' && slRrOk,
      pts: entryPts + slPts,
      maxPts: 20,
      note: `${entryType === 'conservative' ? 'Thận trọng (mini-BOS)' : 'Thông thường (mép OB)'} · SL ${slAtrMult.toFixed(2)} ATR · TP1 ${rr1T}R`
    });
    const score = Math.min(100, checklist.reduce((a, c) => a + c.pts, 0));
    const tier = score >= 85 ? 'Rất cao' : (score >= 75 ? 'Cao' : (score >= 60 ? 'Đạt chuẩn' : 'Thấp'));
    return { score, tier, checklist, antiDoubleCountApplied };
  }

  function _smcPdfCalcPdhPdl(bars, refIdx) {
    if (!bars || refIdx < 5) return { pdh: null, pdl: null, prevDayKey: null };
    const toDayKey = (ts) => new Date((Number(ts) || 0) + 7 * 3600000).toISOString().slice(0, 10);
    const curDay = toDayKey(bars[refIdx].t);
    let prevDay = null, pdh = -Infinity, pdl = Infinity;
    for (let k = refIdx - 1; k >= 0; k--) {
      const dk = toDayKey(bars[k].t);
      if (dk === curDay) continue;
      if (prevDay === null) prevDay = dk;
      if (dk !== prevDay) break;
      if (bars[k].h > pdh) pdh = bars[k].h;
      if (bars[k].l < pdl) pdl = bars[k].l;
    }
    return prevDay && Number.isFinite(pdh) && Number.isFinite(pdl)
      ? { pdh, pdl, prevDayKey: prevDay }
      : { pdh: null, pdl: null, prevDayKey: null };
  }

  function _smcPdfDetectSilverBullet(ts, hasFvg, isClearBos) {
    if (!ts || !hasFvg || !isClearBos) return '';
    // Chuẩn hoá theo múi giờ Việt Nam (UTC+7): London SB 14:00–17:00, NY AM SB 20:00–22:00
    const d = new Date(Number(ts) + 7 * 3600 * 1000);
    const hh = d.getUTCHours();
    if (hh >= 14 && hh < 17) return 'SB-London';
    if (hh >= 20 && hh < 22) return 'SB-NY';
    return '';
  }

  function _smcPdfDetectIfvgInRange(bars, obIdx, bosIdx, isLong) {
    // IFVG: FVG ngược chiều trước đó bị đóng nến xuyên qua và đảo vai trò thành vùng hỗ trợ/kháng cự
    const s = Math.max(0, obIdx - 18);
    const e = Math.min(bars.length - 3, obIdx - 1);
    for (let k = e; k >= s; k--) {
      if (isLong && bars[k].l > bars[k + 2].h) {
        // Bearish FVG prior to bullish break
        const gapTop = bars[k].l;
        for (let m = k + 2; m <= bosIdx; m++) {
          if (bars[m].c > gapTop) return { idx: k + 1, bot: bars[k + 2].h, top: gapTop };
        }
      }
      if (!isLong && bars[k + 2].l > bars[k].h) {
        // Bullish FVG prior to bearish break
        const gapBot = bars[k].h;
        for (let m = k + 2; m <= bosIdx; m++) {
          if (bars[m].c < gapBot) return { idx: k + 1, bot: gapBot, top: bars[k + 2].l };
        }
      }
    }
    return null;
  }

  function _smcPdfFindDol(bars, bosIdx, isLong, entry, risk) {
    const lookStart = Math.max(0, bosIdx - 48);
    let dolPrice = null;
    for (let k = lookStart; k < bosIdx - 1; k++) {
      if (isLong && bars[k].h > entry && (k === 0 || bars[k].h >= bars[k - 1].h) && bars[k].h >= bars[k + 1].h) {
        if (dolPrice === null || bars[k].h < dolPrice) dolPrice = bars[k].h;
      }
      if (!isLong && bars[k].l < entry && (k === 0 || bars[k].l <= bars[k - 1].l) && bars[k].l <= bars[k + 1].l) {
        if (dolPrice === null || bars[k].l > dolPrice) dolPrice = bars[k].l;
      }
    }
    const dolDistR = (dolPrice != null && risk > 0) ? Math.abs(dolPrice - entry) / risk : null;
    const dolRoomOk = dolDistR == null || dolDistR >= 1.2;
    return { dolPrice, dolDistR, dolRoomOk };
  }

  function _smcPdfClosedBars(sym, tf) {
    const raw = (state.candles && state.candles[keyOf(sym, tf)]) || [];
    return getClosedCandlesStrict(raw, tf).candles;
  }

  function _smcPdfCalcAtr(bars, period = 14) {
    if (!bars || bars.length < 2) return 1;
    const out = new Array(bars.length).fill(0);
    let sum = 0;
    for (let i = 1; i < bars.length; i++) {
      const tr = Math.max(
        bars[i].h - bars[i].l,
        Math.abs(bars[i].h - bars[i - 1].c),
        Math.abs(bars[i].l - bars[i - 1].c)
      );
      if (i <= period) {
        sum += tr;
        out[i] = sum / i;
      } else {
        out[i] = (out[i - 1] * (period - 1) + tr) / period;
      }
    }
    out[0] = out[1] || (bars[0].h - bars[0].l) || 1;
    return out;
  }

  function _smcPdfAnalyzeStructure(bars) {
    const n = bars.length;
    const biasAt = new Array(n).fill('range');
    const bosEvents = [];
    if (n < 15) return { biasAt, bosEvents, lastBias: 'range', lastHigh: null, lastLow: null };

    const atrArr = _smcPdfCalcAtr(bars, 14);
    let trend = 'range';
    let lastSwH = null; // { i, p, t }
    let lastSwL = null; // { i, p, t }
    const leftR = 2, rightR = 2;

    // Track last opposite candle before impulse (PDF pp. 9-15)
    let pendingBearCandleLow = null;
    let pendingBullCandleHigh = null;

    for (let i = 0; i < n; i++) {
      const b = bars[i];
      if (b.c < b.o) pendingBearCandleLow = { i, p: b.l, t: b.t };
      if (b.c > b.o) pendingBullCandleHigh = { i, p: b.h, t: b.t };

      // Confirm pivot swing strictly in the past (no lookahead)
      const pIdx = i - rightR;
      if (pIdx >= leftR) {
        let isH = true, isL = true;
        const pb = bars[pIdx];
        for (let k = pIdx - leftR; k <= pIdx + rightR; k++) {
          if (k === pIdx) continue;
          if (k < pIdx) {
            if (bars[k].h > pb.h) isH = false;
            if (bars[k].l < pb.l) isL = false;
          } else {
            if (bars[k].h >= pb.h) isH = false;
            if (bars[k].l <= pb.l) isL = false;
          }
        }
        if (isH) {
          lastSwH = { i: pIdx, p: pb.h, t: pb.t };
        }
        if (isL) {
          lastSwL = { i: pIdx, p: pb.l, t: pb.t };
        }
      }

      // BOS by BODY CLOSE (PDF p. 20)
      if (lastSwH && b.c > lastSwH.p) {
        const isChoch = trend === 'bear';
        bosEvents.push({
          i, t: b.t, dir: 'bull', type: isChoch ? 'choch' : 'bos',
          level: lastSwH.p, refIdx: lastSwH.i,
          protectIdx: (pendingBearCandleLow && pendingBearCandleLow.i >= Math.max(0, lastSwH.i - 3))
            ? pendingBearCandleLow.i : (lastSwL ? lastSwL.i : Math.max(0, i - 4)),
          protectPrice: (pendingBearCandleLow && pendingBearCandleLow.i >= Math.max(0, lastSwH.i - 3))
            ? pendingBearCandleLow.p : (lastSwL ? lastSwL.p : b.l),
          atr: atrArr[i] || 1
        });
        trend = 'bull';
        lastSwH = { i, p: b.h, t: b.t };
      } else if (lastSwL && b.c < lastSwL.p) {
        const isChoch = trend === 'bull';
        bosEvents.push({
          i, t: b.t, dir: 'bear', type: isChoch ? 'choch' : 'bos',
          level: lastSwL.p, refIdx: lastSwL.i,
          protectIdx: (pendingBullCandleHigh && pendingBullCandleHigh.i >= Math.max(0, lastSwL.i - 3))
            ? pendingBullCandleHigh.i : (lastSwH ? lastSwH.i : Math.max(0, i - 4)),
          protectPrice: (pendingBullCandleHigh && pendingBullCandleHigh.i >= Math.max(0, lastSwL.i - 3))
            ? pendingBullCandleHigh.p : (lastSwH ? lastSwH.p : b.h),
          atr: atrArr[i] || 1
        });
        trend = 'bear';
        lastSwL = { i, p: b.l, t: b.t };
      }

      biasAt[i] = trend;
    }

    return {
      biasAt,
      bosEvents,
      lastBias: trend,
      lastHigh: lastSwH,
      lastLow: lastSwL
    };
  }

  function _smcPdfBiasAtTime(bars, biasAt, ts) {
    if (!bars.length) return 'range';
    let lo = 0, hi = bars.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (bars[mid].t <= ts) { ans = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    return ans >= 0 ? biasAt[ans] : 'range';
  }

  function _smcPdfDetectFvgInRange(bars, startIdx, endIdx, isLong) {
    const s = Math.max(0, startIdx);
    const e = Math.min(bars.length - 3, endIdx);
    const evalEnd = Math.min(bars.length - 1, endIdx);
    let bestPartial = null;
    for (let k = e; k >= s; k--) {
      let bot = null, top = null;
      if (isLong && bars[k + 2].l > bars[k].h) {
        bot = bars[k].h; top = bars[k + 2].l;
      } else if (!isLong && bars[k].l > bars[k + 2].h) {
        bot = bars[k + 2].h; top = bars[k].l;
      }
      if (bot === null || top === null || top <= bot) continue;
      const gap = top - bot;
      let maxFill = 0;
      let invalidated = false;
      for (let m = k + 3; m <= evalEnd; m++) {
        const b = bars[m];
        if (!b) continue;
        if (isLong) {
          if (b.c < bot) { invalidated = true; maxFill = 1; break; }
          if (b.l < top) maxFill = Math.max(maxFill, Math.min(1, (top - b.l) / gap));
        } else {
          if (b.c > top) { invalidated = true; maxFill = 1; break; }
          if (b.h > bot) maxFill = Math.max(maxFill, Math.min(1, (b.h - bot) / gap));
        }
      }
      if (invalidated || maxFill >= 1) continue;
      const fillPct = Math.round(maxFill * 100);
      const cand = { bot, top, idx: k + 1, status: fillPct > 0 ? 'partial' : 'fresh', fillPct, invalidated: false };
      if (cand.status === 'fresh') return cand;
      if (!bestPartial) bestPartial = cand;
    }
    return bestPartial;
  }

  function _smcPdfDetectLiquidityAndWyckoff(bars, obIdx, bosIdx, isLong, atr) {
    const lookStart = Math.max(0, obIdx - 28);
    const lookEnd = Math.max(lookStart + 1, obIdx);
    let rHigh = -Infinity, rLow = Infinity;
    for (let k = lookStart; k < lookEnd; k++) {
      if (bars[k].h > rHigh) rHigh = bars[k].h;
      if (bars[k].l < rLow) rLow = bars[k].l;
    }
    const tol = Math.max(0.05, atr * 0.25);

    // Equal Lows (EQL) / Equal Highs (EQH) detection
    let hasEq = false;
    const pivots = [];
    for (let k = lookStart + 1; k < lookEnd - 1; k++) {
      if (isLong && bars[k].l <= bars[k - 1].l && bars[k].l <= bars[k + 1].l) pivots.push(bars[k].l);
      if (!isLong && bars[k].h >= bars[k - 1].h && bars[k].h >= bars[k + 1].h) pivots.push(bars[k].h);
    }
    for (let a = 0; a < pivots.length && !hasEq; a++) {
      for (let b = a + 1; b < pivots.length; b++) {
        if (Math.abs(pivots[a] - pivots[b]) <= tol) { hasEq = true; break; }
      }
    }

    // Sweep check between OB and BOS (Spring / UTAD)
    let swept = false;
    for (let k = Math.max(0, obIdx - 3); k <= Math.min(bars.length - 1, bosIdx); k++) {
      if (isLong && bars[k].l < rLow && bars[k].c > rLow) { swept = true; break; }
      if (!isLong && bars[k].h > rHigh && bars[k].c < rHigh) { swept = true; break; }
    }

    // Wyckoff phase classification (PDF pp. 56-76)
    let wyckoff = isLong ? 'LPS (D)' : 'LPSY (D)';
    if (swept && isLong) wyckoff = 'Spring (C)';
    else if (swept && !isLong) wyckoff = 'UTAD (C)';
    else if (hasEq) wyckoff = isLong ? 'Quét EQL' : 'Quét EQH';

    return { hasEq, swept, wyckoff, rHigh, rLow };
  }

  function getSmcPdfContextSnapshot(sym) {
    const h4 = _smcPdfClosedBars(sym, '4h');
    const h1 = _smcPdfClosedBars(sym, '1h');
    const m15 = _smcPdfClosedBars(sym, '15m');
    const sH4 = _smcPdfAnalyzeStructure(h4);
    const sH1 = _smcPdfAnalyzeStructure(h1);
    const sM15 = _smcPdfAnalyzeStructure(m15);
    const lbl = (b) => b === 'bull' ? 'TĂNG' : (b === 'bear' ? 'GIẢM' : 'SIDEWAY');
    const aligned = (sH4.lastBias === 'bull' && sH1.lastBias === 'bull')
      || (sH4.lastBias === 'bear' && sH1.lastBias === 'bear');
    return {
      h4Bias: sH4.lastBias, h1Bias: sH1.lastBias, m15Bias: sM15.lastBias,
      h4Lbl: lbl(sH4.lastBias), h1Lbl: lbl(sH1.lastBias), m15Lbl: lbl(sM15.lastBias),
      aligned
    };
  }

  function buildSmcSignalsForSym(sym, limit = 100) {
    if (sym === 'PAXGUSDT' && typeof isXauSourceUnified === 'function' && !isXauSourceUnified()) return [];
    const h4 = _smcPdfClosedBars(sym, '4h');
    const h1 = _smcPdfClosedBars(sym, '1h');
    const m15 = _smcPdfClosedBars(sym, '15m');
    if (m15.length < 40 || h1.length < 20 || h4.length < 15) return [];

    const dec = (typeof symMeta === 'function' ? symMeta(sym).dec : 2) || 2;
    const sH4 = _smcPdfAnalyzeStructure(h4);
    const sH1 = _smcPdfAnalyzeStructure(h1);
    const sM15 = _smcPdfAnalyzeStructure(m15);
    const atrM15 = _smcPdfCalcAtr(m15, 14);

    const out = [];
    const usedObKeys = new Set();
    const fStats = {
      accepted: 0,
      filteredTightSl: 0,
      filteredWideSl: 0,
      filteredRisk50: 0,
      filteredLowFit: 0,
      filteredOppChoch: 0,
      pdAlignedCount: 0,
      pdhPdlSweepCount: 0,
      chochToBosCount: 0,
      antiDoubleCount: 0,
      silverBulletCount: 0,
      dolTightCount: 0,
      sumFit: 0,
      sumSlPts: 0,
      sumSlAtr: 0
    };

    // Scan confirmed M15 body-close BOS events chronologically
    const events = sM15.bosEvents;
    for (let eIdx = 0; eIdx < events.length; eIdx++) {
      const ev = events[eIdx];
      const bosIdx = ev.i;
      if (bosIdx < 20 || bosIdx >= m15.length - 1) continue;
      const isLong = ev.dir === 'bull';

      // Step 1: Top-down 3TF alignment (H4 -> H1 -> M15)
      const h4B = _smcPdfBiasAtTime(h4, sH4.biasAt, ev.t);
      const h1B = _smcPdfBiasAtTime(h1, sH1.biasAt, ev.t);
      const targetBias = isLong ? 'bull' : 'bear';
      const strictAligned = (h4B === targetBias && h1B === targetBias);
      const structInStruct = (h4B === targetBias && ev.type === 'choch');
      // V194: KHÔNG chặn khi chưa đồng thuận H4/H1 — vẫn xuất lệnh để đối chiếu & chấm điểm

      const atr = Math.max(0.1, atrM15[bosIdx] || 1);

      // Clear BOS evaluation (PDF pp. 20, 81-83)
      const bosC = m15[bosIdx];
      const bosRng = Math.max(1e-6, bosC.h - bosC.l);
      const bosBodyRatio = Math.abs(bosC.c - bosC.o) / bosRng;
      const bosBreakWick = isLong ? (bosC.h - bosC.c) / bosRng : (bosC.c - bosC.l) / bosRng;
      const isClearBos = (bosBodyRatio >= _SMC_PDF_CFG.minClearBosBodyRatio && bosBreakWick <= _SMC_PDF_CFG.maxClearBosWickRatio);

      // Step 2: Find Regular OB (2 opposite candles, candle 2 > candle 1 — PDF p. 43)
      // Tip 2 (PDF p. 52): Buy OB below BOS level; Sell OB above BOS level
      let obIdx = -1;
      let obType = 'OB thường';
      let obEngulfRatio = 1.0;
      for (let k = bosIdx - 1; k >= Math.max(1, bosIdx - 14); k--) {
        const c1 = m15[k];
        const c2 = m15[k + 1];
        if (!c2) continue;
        const body1 = Math.max(1e-6, Math.abs(c1.c - c1.o));
        const body2 = Math.abs(c2.c - c2.o);
        if (isLong) {
          const isOpp = c1.c < c1.o && c2.c > c2.o && body2 > body1;
          if (isOpp && c1.l < ev.level) { obIdx = k; obEngulfRatio = body2 / body1; break; }
        } else {
          const isOpp = c1.c > c1.o && c2.c < c2.o && body2 > body1;
          if (isOpp && c1.h > ev.level) { obIdx = k; obEngulfRatio = body2 / body1; break; }
        }
      }
      if (obIdx < 0) continue;

      const obC = m15[obIdx];
      const obTop = obC.h;
      const obBot = obC.l;
      const obHeight = obTop - obBot;
      if (obHeight <= 0 || obHeight > atr * _SMC_PDF_CFG.maxObAtrMult) continue;

      // Detect Breaker Block / Mitigation / Rejection / IFVG (PDF 18 mô hình nhóm B)
      const prevEv = eIdx > 0 ? events[eIdx - 1] : null;
      const isChochToBos = Boolean(prevEv && prevEv.dir === ev.dir && prevEv.type === 'choch' && ev.type === 'bos');
      const obRange = Math.max(1e-6, obC.h - obC.l);
      const obRejWick = isLong ? (Math.min(obC.o, obC.c) - obC.l) / obRange : (obC.h - Math.max(obC.o, obC.c)) / obRange;
      const ifvgZone = _smcPdfDetectIfvgInRange(m15, obIdx, bosIdx, isLong);
      if (prevEv && prevEv.dir !== ev.dir && (bosIdx - prevEv.i) <= 20) {
        obType = 'Breaker';
      } else if (ifvgZone) {
        obType = 'IFVG';
      } else if (obRejWick >= 0.45) {
        obType = 'Rejection';
      } else if (prevEv && prevEv.dir === ev.dir && prevEv.type === 'bos' && (bosIdx - prevEv.i) <= 24) {
        obType = 'Mitigation';
      }

      const obKey = `${sym}_${ev.dir}_${obC.t}`;
      if (usedObKeys.has(obKey)) continue;

      // Step 3: Liquidity (EQL/EQH) + Imbalance (FVG) + PDH/PDL + Silver Bullet confluence
      const fvg = _smcPdfDetectFvgInRange(m15, obIdx, Math.min(m15.length - 1, bosIdx + 1), isLong);
      const liq = _smcPdfDetectLiquidityAndWyckoff(m15, obIdx, bosIdx, isLong, atr);
      const sameImpulseCluster = Boolean(fvg && Math.abs(fvg.idx - bosIdx) <= 3);
      const pdhPdl = _smcPdfCalcPdhPdl(m15, bosIdx);
      let pdhPdlSweep = false;
      if (pdhPdl.pdh != null && pdhPdl.pdl != null) {
        for (let k = Math.max(0, obIdx - 2); k <= bosIdx; k++) {
          // Close-back-inside rule (không đếm râu chạm suông)
          if (isLong && m15[k].l < pdhPdl.pdl && m15[k].c > pdhPdl.pdl) { pdhPdlSweep = true; break; }
          if (!isLong && m15[k].h > pdhPdl.pdh && m15[k].c < pdhPdl.pdh) { pdhPdlSweep = true; break; }
        }
      }
      const silverBulletTag = _smcPdfDetectSilverBullet(ev.t, !!fvg, isClearBos);

      // Chặn vào lệnh ngược khi có CHoCH đảo chiều trước khi khớp
      let oppChochAfterBos = null;
      for (let e2 = eIdx + 1; e2 < events.length; e2++) {
        if (events[e2].dir !== ev.dir && events[e2].type === 'choch') {
          oppChochAfterBos = events[e2];
          break;
        }
      }

      // Step 4: Entry types per PDF pp. 76-85 (ưu tiên Thận trọng -> Thông thường; loại bỏ Rủi ro 50% SL sát)
      const maxWaitIdx = Math.min(m15.length - 1, bosIdx + 48);
      let touchIdx = -1;
      for (let j = bosIdx + 1; j <= maxWaitIdx; j++) {
        const b = m15[j];
        if (isLong && b.l <= obTop && b.h >= obBot) { touchIdx = j; break; }
        if (!isLong && b.h >= obBot && b.l <= obTop) { touchIdx = j; break; }
      }

      const midOb = (obTop + obBot) / 2;
      let entryType = 'standard';
      let entryTypeLbl = 'Thông thường';
      let entry = isLong ? obTop : obBot;
      let fillIdx = -1;
      let confirmIdx = bosIdx;

      if (touchIdx >= 0) {
        let hitMid = false;
        for (let j = touchIdx; j <= Math.min(m15.length - 1, touchIdx + 6); j++) {
          const b = m15[j];
          if (b.l <= midOb && b.h >= midOb) { hitMid = true; break; }
        }

        // Conservative Entry (PDF pp. 80-84): strong impulsive candle, minimal wick,
        // closing beyond recent 3-bar local swing (real mini-BOS, not just 1 bar!)
        let consIdx = -1;
        for (let j = touchIdx; j <= Math.min(m15.length - 1, touchIdx + 10); j++) {
          const b = m15[j];
          const rng = Math.max(1e-6, b.h - b.l);
          const body = Math.abs(b.c - b.o);
          const bodyRatio = body / rng;
          const prevStart = Math.max(0, j - 3);
          let localHigh = -Infinity, localLow = Infinity;
          for (let p = prevStart; p < j; p++) {
            if (m15[p].h > localHigh) localHigh = m15[p].h;
            if (m15[p].l < localLow) localLow = m15[p].l;
          }
          if (isLong) {
            const topWick = (b.h - b.c) / rng;
            if (b.c > b.o && bodyRatio >= 0.60 && topWick <= 0.25 && b.c > localHigh) {
              consIdx = j; break;
            }
          } else {
            const botWick = (b.c - b.l) / rng;
            if (b.c < b.o && bodyRatio >= 0.60 && botWick <= 0.25 && b.c < localLow) {
              consIdx = j; break;
            }
          }
        }

        if (consIdx >= 0) {
          entryType = 'conservative';
          entryTypeLbl = 'Thận trọng';
          entry = m15[consIdx].c;
          fillIdx = consIdx;
          confirmIdx = consIdx;
        } else if (hitMid) {
          entryType = 'risk';
          entryTypeLbl = 'Rủi ro 50%';
          entry = midOb;
          fillIdx = touchIdx;
          confirmIdx = touchIdx;
          fStats.filteredRisk50++; // Đếm số kèo Rủi ro 50% (KHÔNG chặn)
        } else {
          entryType = 'standard';
          entryTypeLbl = 'Thông thường';
          entry = isLong ? obTop : obBot;
          fillIdx = touchIdx;
          confirmIdx = touchIdx;
        }
      } else {
        if (m15.length - 1 - bosIdx > 24) continue;
      }

      const hasOppChochFlag = !!(oppChochAfterBos && (fillIdx < 0 || oppChochAfterBos.i <= fillIdx));
      if (hasOppChochFlag) fStats.filteredOppChoch++;

      // Step 5: SL cấu trúc an toàn (PDF pp. 35, 54, 75) + Lọc chống SL quá sát / lệnh quá ngắn
      const buf = atr * 0.25;
      const absMinSl = _SMC_PDF_CFG.minSlPrice[sym] || (atr * _SMC_PDF_CFG.minSlAtrMult);
      const minRisk = Math.max(absMinSl, atr * _SMC_PDF_CFG.minSlAtrMult);
      const maxRisk = Math.max(minRisk * 1.4, atr * _SMC_PDF_CFG.maxSlAtrMult);

      // V194: SL đặt gọn ngay ngoài biên OB + đệm nhỏ 0.25 ATR (không kéo quá xa tới protectPrice)
      // Không chặn lệnh dù SL sát hay rộng — chỉ đếm và gắn nhãn cảnh báo
      const structBase = isLong ? obBot : obTop;
      const sl = isLong
        ? +(structBase - buf).toFixed(dec)
        : +(structBase + buf).toFixed(dec);
      const risk = Math.max(0.01, Math.abs(entry - sl));
      const slAtrMult = risk / atr;
      const isTightSl = risk < minRisk;
      const isWideSl = risk > maxRisk;
      if (isTightSl) fStats.filteredTightSl++;
      if (isWideSl) fStats.filteredWideSl++;

      // Balanced Profit / Risk ladder (không kéo TP quá xa viển vông, không lấy TP quá ngắn)
      const rr1T = entryType === 'conservative' ? 1.8 : 1.5;
      const rr2T = entryType === 'conservative' ? 3.0 : 2.5;
      const rr3T = entryType === 'conservative' ? 4.0 : 3.5;
      const tp1 = +(isLong ? entry + risk * rr1T : entry - risk * rr1T).toFixed(dec);
      const tp2 = +(isLong ? entry + risk * rr2T : entry - risk * rr2T).toFixed(dec);
      const tp3 = +(isLong ? entry + risk * rr3T : entry - risk * rr3T).toFixed(dec);

      // Dealing range Premium / Discount (Equilibrium 50%) & DOL opposing liquidity
      const drSpan = Math.max(1e-6, liq.rHigh - liq.rLow);
      const eq50 = (liq.rHigh + liq.rLow) / 2;
      const pdPos = (entry - liq.rLow) / drSpan;
      const pdZone = pdPos < 0.45 ? 'DISCOUNT' : (pdPos > 0.55 ? 'PREMIUM' : 'EQ');
      const pdAligned = (isLong && pdZone === 'DISCOUNT') || (!isLong && pdZone === 'PREMIUM');
      const dolInfo = _smcPdfFindDol(m15, bosIdx, isLong, entry, risk);

      // Step 6: Chấm điểm mức độ phù hợp hệ thống SMC (0-100%) có chống đếm trùng impulse
      const fit = _smcPdfEvaluateFit({
        strictAligned,
        isClearBos,
        obType,
        obEngulfRatio,
        hasFvg: !!fvg,
        liq,
        entryType,
        slAtrMult,
        rr1T,
        sameImpulseCluster,
        pdAligned,
        pdZone,
        pdhPdlSweep,
        isChochToBos,
        dolRoomOk: dolInfo.dolRoomOk,
        isSilverBullet: !!silverBulletTag
      });
      const isLowFit = fit.score < 60;
      if (isLowFit) fStats.filteredLowFit++;
      if (pdAligned) fStats.pdAlignedCount++;
      if (pdhPdlSweep) fStats.pdhPdlSweepCount++;
      if (isChochToBos) fStats.chochToBosCount++;
      if (fit.antiDoubleCountApplied) fStats.antiDoubleCount++;
      if (silverBulletTag) fStats.silverBulletCount++;
      if (!dolInfo.dolRoomOk) fStats.dolTightCount++;

      // Step 7: Mô phỏng kết quả tương lai với kiểm tra AMBIGUOUS_BAR
      let status = fillIdx >= 0 ? 'open' : 'pending';
      let closeTime = null, closePrice = null, closeReason = fillIdx >= 0 ? 'Đang mở' : 'Chờ hồi OB';
      let hitTp1 = false, hitTp2 = false, hitTp3 = false;
      let ambiguousBar = false;
      let lossCause = '';

      if (fillIdx >= 0) {
        for (let j = fillIdx + 1; j < m15.length; j++) {
          const b = m15[j];
          const slHitNow = isLong ? (b.l <= sl) : (b.h >= sl);
          const tp1HitNow = isLong ? (b.h >= tp1) : (b.l <= tp1);
          const tp2HitNow = isLong ? (b.h >= tp2) : (b.l <= tp2);
          const tp3HitNow = isLong ? (b.h >= tp3) : (b.l <= tp3);
          if (!hitTp1 && slHitNow && tp1HitNow) {
            status = 'loss';
            ambiguousBar = true;
            closePrice = sl;
            closeTime = b.t;
            lossCause = 'AMBIGUOUS_BAR';
            closeReason = 'AMBIGUOUS_BAR (nến chạm cả SL & TP1)';
            break;
          }
          if (!hitTp1 && slHitNow) {
            status = 'loss'; closePrice = sl; closeTime = b.t; lossCause = 'SL_HIT'; closeReason = 'Chạm SL'; break;
          }
          if (!hitTp1 && tp1HitNow) {
            status = 'win'; hitTp1 = true; closePrice = tp1; closeTime = b.t; lossCause = 'TP_HIT'; closeReason = `Chạm TP1 (${rr1T}R)`;
          }
          if (hitTp1 && !hitTp2 && tp2HitNow) hitTp2 = true;
          if (hitTp2 && !hitTp3 && tp3HitNow) { hitTp3 = true; break; }
          if (hitTp1 && slHitNow) break;
        }
      }

      const barTime = m15[confirmIdx] ? m15[confirmIdx].t : ev.t;
      const grade = fit.score >= 85 ? 'A+' : (fit.score >= 75 ? 'A' : (fit.score >= 60 ? 'B' : 'C'));
      const structLbl = isChochToBos ? 'CHoCH→BOS✓' : (ev.type === 'choch' ? 'CHoCH' : (isClearBos ? 'ClearBOS✓' : 'BOS'));
      const confTags = [
        obType,
        structLbl,
        pdZone + (pdAligned ? '✓' : ''),
        liq.wyckoff,
        fvg ? (fit.antiDoubleCountApplied ? 'FVG(gộp)' : 'FVG✓') : '',
        pdhPdlSweep ? 'PDH/PDL✓' : (liq.swept ? 'Sweep✓' : (liq.hasEq ? 'EQL/EQH' : '')),
        silverBulletTag,
        !dolInfo.dolRoomOk ? 'DOLgần⚠' : '',
        strictAligned ? 'H4+H1✓' : (h4B === targetBias ? 'H4✓' : 'NgượcHTF⚠'),
        hasOppChochFlag ? 'CHoCHngược⚠' : '',
        isTightSl ? 'SLsát⚠' : (isWideSl ? 'SLrộng⚠' : '')
      ].filter(Boolean).join(' · ');

      const priceDelta = closePrice != null
        ? +(isLong ? closePrice - entry : entry - closePrice).toFixed(dec)
        : null;

      fStats.accepted++;
      fStats.sumFit += fit.score;
      fStats.sumSlPts += risk;
      fStats.sumSlAtr += slAtrMult;

      usedObKeys.add(obKey);
      out.push({
        id: `smc_${sym}_${ev.dir}_${obC.t}`,
        sym, tf: '15m', setup: 'smc', atrTf: '15m',
        side: isLong ? 'long' : 'short',
        entry: +entry.toFixed(dec),
        sl, tp1, tp2, tp3,
        hitTp1, hitTp2, hitTp3, beMoved: false,
        tpReachedPct: hitTp3 ? 100 : (hitTp2 ? 67 : (hitTp1 ? 33 : 0)),
        tpLabel: `${rr1T}R / ${rr2T}R / ${rr3T}R`,
        entryTrigger: `SMC · ${entryTypeLbl} · Phù hợp ${fit.score}% · ${confTags}`,
        ictTag: 'SMC',
        srcSetupLbl: 'SMC',
        entryType, entryTypeLbl,
        obType, wyckoffPhase: liq.wyckoff,
        isClearBos,
        isChochToBos,
        structureTag: isChochToBos ? 'CHoCH→BOS' : ev.type.toUpperCase(),
        protectedLevel: ev.protectPrice != null ? +Number(ev.protectPrice).toFixed(dec) : null,
        pdZone, pdAligned, eq50: +eq50.toFixed(dec),
        pdhPdlSweep, silverBulletTag,
        dolPrice: dolInfo.dolPrice != null ? +dolInfo.dolPrice.toFixed(dec) : null,
        dolDistR: dolInfo.dolDistR != null ? +dolInfo.dolDistR.toFixed(2) : null,
        dolRoomOk: dolInfo.dolRoomOk,
        antiDoubleCountApplied: fit.antiDoubleCountApplied,
        barFormedAt: obC.t,
        confirmedAt: barTime,
        isClosedBarConfirmed: true,
        hasFvg: !!fvg, hasLiqSweep: !!liq.swept,
        smcFitScore: fit.score,
        smcFitTier: fit.tier,
        smcFitChecklist: fit.checklist,
        slDistPts: +risk.toFixed(dec),
        slAtrMult: +slAtrMult.toFixed(2),
        obTop: +obTop.toFixed(dec), obBot: +obBot.toFixed(dec),
        duplicateStatus: 'independent_setup',
        countsInWr: true,
        rr: rr1T, rr1: rr1T, rr2: rr2T, rr3: rr3T,
        status,
        session: typeof getSessionNameUtc7 === 'function' ? getSessionNameUtc7(barTime) : '',
        grade,
        time: barTime,
        closeTime,
        closePrice: closePrice != null ? +closePrice.toFixed(dec) : null,
        closeReason,
        priceDelta,
        ambiguousBar,
        lossCause: lossCause || (status === 'open' ? 'OPEN' : 'PENDING'),
        lifecycleState: ambiguousBar ? 'AMBIGUOUS' : ((status === 'win' || status === 'loss') ? 'CLOSED' : (status === 'open' ? 'ENTRY_FILLED' : 'ENTRY_PENDING')),
        signalCreatedAt: ev.t,
        pendingAt: ev.t,
        filledAt: fillIdx >= 0 ? m15[fillIdx].t : null,
        closedAt: closeTime,
        plannedEntry: +entry.toFixed(dec),
        actualSimulatedFill: fillIdx >= 0 ? +entry.toFixed(dec) : null,
        initialSL: sl,
        sl_source: 'SMC_OB_0.25ATR',
        realizedR: status === 'win' ? rr1T : (status === 'loss' ? -1 : null),
        waveId: `wave_${sym}_${ev.dir}_${ev.t}`,
        decisionTrace: buildV10DecisionTrace({
          setupId: 'smc',
          symbol: sym === 'PAXGUSDT' ? 'XAUUSD' : sym,
          timeframe: '15m',
          candleIds: [obC.t, ev.t],
          biasSnapshot: { h4: h4B, h1: h1B, m15: ev.dir },
          poiIds: [obKey],
          structureEvents: [`${ev.type.toUpperCase()}_${ev.dir}`],
          filters: [
            { name: 'CLOSED_CANDLES_ONLY', passed: true, reason: 'getClosedCandlesStrict OK' },
            { name: 'MTF_ALIGNMENT', passed: strictAligned || structInStruct, reason: `H4=${h4B}, H1=${h1B}` },
            { name: 'CLEAR_BOS_BODY', passed: isClearBos, reason: `body=${Math.round(bosBodyRatio * 100)}%, wick=${Math.round(bosBreakWick * 100)}%` },
            { name: 'SAFE_SL_DISTANCE', passed: true, reason: `SL=${risk.toFixed(dec)} (${slAtrMult.toFixed(2)} ATR >= ${minRisk.toFixed(dec)})` },
            { name: 'FVG_CONFLUENCE', passed: !!fvg, reason: fvg ? 'Có Imbalance FVG' : 'Không có FVG' },
            { name: 'LIQUIDITY_CONTEXT', passed: !!(liq.swept || liq.hasEq), reason: liq.wyckoff }
          ],
          score: fit.score,
          decision: 'ACCEPTED',
          createdAt: barTime
        }),
        source: sym === 'PAXGUSDT' ? (state.candleSource[keyOf(sym, '15m')] || state.xauActiveSource || 'Twelve Data XAU/USD') : 'Twelve Data'
      });
    }

    if (!state._smcPdfFilterStats) state._smcPdfFilterStats = {};
    state._smcPdfFilterStats[sym] = {
      ...fStats,
      minSlAbs: _SMC_PDF_CFG.minSlPrice[sym] || 0,
      avgFitScore: fStats.accepted > 0 ? Math.round(fStats.sumFit / fStats.accepted) : 0,
      avgSlPts: fStats.accepted > 0 ? +(fStats.sumSlPts / fStats.accepted).toFixed(dec) : 0,
      avgSlAtr: fStats.accepted > 0 ? +(fStats.sumSlAtr / fStats.accepted).toFixed(2) : 0
    };

    out.sort((a, b) => (b.time || 0) - (a.time || 0));
    return out.slice(0, limit);
  }

  function renderSmcPdfStatusBarHtml(sym) {
    const ctx = getSmcPdfContextSnapshot(sym);
    const col = (b) => b === 'bull' ? '#16a34a' : (b === 'bear' ? '#dc2626' : '#64748b');
    const alnTxt = ctx.aligned ? 'ĐỒNG THUẬN H4+H1 ✓' : 'CHƯA ĐỒNG THUẬN';
    const alnBg = ctx.aligned ? '#dcfce7' : '#f1f5f9';
    const alnCol = ctx.aligned ? '#166534' : '#475569';
    const minFit = state.smcMinFitFilter != null ? Number(state.smcMinFitFilter) : 0;
    const sigs = buildSmcSignalsForSym(sym, 100);
    const fs = (state._smcPdfFilterStats && state._smcPdfFilterStats[sym]) || {
      accepted: sigs.length, filteredTightSl: 0, filteredWideSl: 0, filteredRisk50: 0, filteredLowFit: 0, filteredOppChoch: 0,
      minSlAbs: _SMC_PDF_CFG.minSlPrice[sym] || 0, avgFitScore: 0, avgSlPts: 0, avgSlAtr: 0
    };
    const g = checkV10DataGate(sym, ['15m', '1h', '4h']);
    const st = computeV10AuditStats(sigs.filter(x => (x.smcFitScore || 0) >= minFit));
    const fc = g.ok ? '#166534' : '#991b1b';
    const slLbl = sym === 'BTCUSDT' ? `$${fs.minSlAbs}` : `$${fs.minSlAbs.toFixed(1)}`;
    const pill = (val, label) => `<button type="button" class="smc-fit-flt-btn${minFit === val ? ' active' : ''}" data-smcfit="${val}" style="font-size:8.8px;padding:2px 7px;border-radius:999px;border:1px solid ${minFit === val ? 'var(--gold,#d97706)' : 'var(--border)'};background:${minFit === val ? 'var(--gold,#d97706)' : 'var(--bg-1,#fff)'};color:${minFit === val ? '#fff' : 'var(--text-2)'};cursor:pointer;font-weight:700">${label}</button>`;
    return `<div style="margin:5px 0 6px;padding:7px 8px;border:1px solid var(--border);border-radius:8px;background:var(--surface-2,rgba(148,163,184,0.08));font-size:9.5px;line-height:1.45">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px;gap:6px;flex-wrap:wrap">
        <b>🧭 Hệ thống SMC chuẩn PDF (H4 → H1 → M15)</b>
        <span style="padding:1px 6px;border-radius:999px;font-weight:700;font-size:8.8px;background:${alnBg};color:${alnCol}">${alnTxt}</span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:3px">
        <span>H4: <b style="color:${col(ctx.h4Bias)}">${ctx.h4Lbl}</b></span>
        <span>H1: <b style="color:${col(ctx.h1Bias)}">${ctx.h1Lbl}</b></span>
        <span>M15: <b style="color:${col(ctx.m15Bias)}">${ctx.m15Lbl}</b></span>
        <span>• Phù hợp TB: <b class="gold">${fs.avgFitScore}%</b></span>
        <span>• SL TB: <b>${fs.avgSlPts} (${fs.avgSlAtr} ATR)</b></span>
      </div>
      <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin:4px 0">
        <span style="font-size:8.8px;color:var(--text-3)">Lọc độ phù hợp:</span>
        ${pill(0, 'Tất cả (0% - Không chặn)')}
        ${pill(60, '≥60%')}
        ${pill(75, '≥75%')}
        ${pill(85, '≥85%')}
      </div>
      <div style="color:var(--text-3);font-size:8.8px;margin-top:2px">
        Chế độ <b>KHÔNG CHẶN</b> (chỉ gắn nhãn): <b class="down">${fs.filteredTightSl}</b> SL sát (&lt;${slLbl}/0.9 ATR) · <b>${fs.filteredWideSl}</b> SL rộng · <b>${fs.filteredRisk50}</b> Rủi ro 50% · <b>${fs.filteredLowFit}</b> Phù hợp &lt;60% · <b>${fs.filteredOppChoch}</b> CHoCH ngược
      </div>
      <div style="color:var(--text-2);font-size:8.7px;margin-top:2px;display:flex;gap:7px;flex-wrap:wrap">
        <span>CHoCH→BOS: <b>${fs.chochToBosCount || 0}</b></span>
        <span>P/D chuẩn: <b class="up">${fs.pdAlignedCount || 0}</b></span>
        <span>PDH/PDL Sweep: <b>${fs.pdhPdlSweepCount || 0}</b></span>
        <span>Silver Bullet: <b>${fs.silverBulletCount || 0}</b></span>
        <span>Khử trùng Impulse: <b>${fs.antiDoubleCount || 0}</b></span>
        ${fs.dolTightCount ? `<span style="color:#b45309">DOL gần: <b>${fs.dolTightCount}</b></span>` : ''}
      </div>
      <div style="margin-top:4px;padding-top:3px;border-top:1px dashed var(--border);font-size:8.8px;display:flex;gap:8px;flex-wrap:wrap;color:var(--text-2)">
        <span>V10 Feed: <b style="color:${fc}">${g.status}</b></span>
        <span>Khớp (≥${minFit}%): <b>${st.filledTradeCount}/${st.signalCount}</b></span>
        <span>WR: <b>${st.winRate != null ? st.winRate + '%' : '--'}</b></span>
        <span>PF: <b>${st.profitFactor}</b></span>
        <span>Exp: <b>${st.expectancyR}R</b></span>
        <span>DD: <b>${st.maxDrawdownR}R</b></span>
        ${st.ambiguousCount > 0 ? `<span style="color:#b45309">Ambiguous: <b>${st.ambiguousCount}</b></span>` : ''}
      </div>
    </div>`;
  }

    function buildFvgH1SignalsForSym(sym, limit = 100) { return []; } // V11.4: Đã gỡ toàn bộ tín hiệu FVG H1
  function _removedFvgH1(sym, limit = 100) {
    if (typeof state !== 'undefined' && state.fvgH1V96Enabled !== false) {
      return buildFvgH1AuditV96(sym).signals.slice(0, limit);
    }
    if (sym === 'PAXGUSDT' && !isXauSourceUnified()) return [];
    const h1 = state.candles[keyOf(sym, '1h')] || [];
    if (h1.length < 60) return [];
    const dec = symMeta(sym).dec || 2;
    const isXau = sym === 'PAXGUSDT';
    const atrArr = calcATR(h1, 14);
    const swLen = Math.max(5, state?.cfg?.swingLen || 5);
    const struct = detectStructure(h1, swLen, { symbol: sym, timeframe: '1h', level: 'MAJOR' });
    const events = (struct.events || []).filter(ev => ev && (ev.type === 'bos' || ev.type === 'choch') && (ev.dir === 'up' || ev.dir === 'dn'));
    if (!events.length) return [];

    const out = [];
    const usedFvgKeys = new Set();
    const usedConfirmIdxs = new Set();

    for (const ev of events) {
      const bIdx = ev.breakIdx;
      const pIdx = ev.pivotIdx;
      if (bIdx == null || pIdx == null || bIdx <= pIdx || bIdx >= h1.length - 1) continue;
      const isLong = ev.dir === 'up';
      const dir = isLong ? 'bull' : 'bear';

      // 1a. Tìm OB gốc giữa pivotIdx và breakIdx
      let obIdx = pIdx;
      let extreme = isLong ? Infinity : -Infinity;
      for (let i = Math.max(0, pIdx); i < bIdx; i++) {
        const bar = h1[i];
        const atr = atrArr[i] || (bar.c * 0.004);
        const isHighVol = (bar.h - bar.l) >= (2 * atr);
        const parsedH = isHighVol ? bar.l : bar.h;
        const parsedL = isHighVol ? bar.h : bar.l;
        if (isLong && parsedL < extreme) { extreme = parsedL; obIdx = i; }
        if (!isLong && parsedH > extreme) { extreme = parsedH; obIdx = i; }
      }
      const obBar = h1[obIdx];
      const obTop = obBar.h, obBot = obBar.l;

      // 1b. Tìm FVG cùng chiều sinh ra từ nhịp bật OB -> phá vỡ cấu trúc CHoCH/BOS
      const scanStart = Math.max(obIdx + 2, 2);
      const scanEnd = Math.min(h1.length - 2, bIdx + 3);
      let pickedFvg = null;
      for (let f = scanStart; f <= scanEnd; f++) {
        const a = h1[f - 2], cBar = h1[f];
        if (isLong && cBar.l > a.h) {
          pickedFvg = { idx: f, origTop: cBar.l, origBot: a.h, size: cBar.l - a.h };
        } else if (!isLong && cBar.h < a.l) {
          pickedFvg = { idx: f, origTop: a.l, origBot: cBar.h, size: a.l - cBar.h };
        }
      }
      if (!pickedFvg || pickedFvg.size <= 0) continue;
      const fvgKey = `${dir}_${pickedFvg.idx}`;
      if (usedFvgKeys.has(fvgKey)) continue;

      // 2. Quét nến xác nhận sau khi FVG & CHoCH/BOS đã hình thành
      const confirmStart = Math.max(pickedFvg.idx + 1, bIdx + 1);
      const confirmEnd = Math.min(h1.length - 1, pickedFvg.idx + 48);
      for (let cIdx = confirmStart; cIdx <= confirmEnd; cIdx++) {
        if (usedConfirmIdxs.has(cIdx)) continue;
        const c = h1[cIdx];
        const atr = atrArr[cIdx] || (c.c * 0.004);
        const tol = 0.25 * atr;

        // Kiểm tra OB gốc còn nguyên (chưa bị đóng nến xuyên phá) trước nến xác nhận
        let obBrokenBefore = false;
        for (let k = bIdx + 1; k < cIdx; k++) {
          if (isLong ? (h1[k].c < obBot) : (h1[k].c > obTop)) { obBrokenBefore = true; break; }
        }
        if (obBrokenBefore) break;

        // Kiểm tra FVG 100% chưa bị lấp trước nến xác nhận (không có nến nào trước cIdx đi vào vùng FVG)
        let fvgTouchedBefore = false;
        for (let k = pickedFvg.idx + 1; k < cIdx; k++) {
          if (isLong ? (h1[k].l <= pickedFvg.origTop) : (h1[k].h >= pickedFvg.origBot)) {
            fvgTouchedBefore = true;
            break;
          }
        }
        if (fvgTouchedBefore) break;

        // Kiểm tra râu nến chạm/gần mép FVG (<= 0.25 * ATR14 H1) rồi đóng nến xác nhận cùng chiều
        const edgeDist = isLong ? (c.l - pickedFvg.origTop) : (pickedFvg.origBot - c.h);
        const wickNearOrTouch = isLong
          ? (c.l <= pickedFvg.origTop + tol && c.c >= pickedFvg.origBot)
          : (c.h >= pickedFvg.origBot - tol && c.c <= pickedFvg.origTop);
        const confirmCloseSameDir = isLong
          ? (c.c > c.o && c.c > pickedFvg.origTop)
          : (c.c < c.o && c.c < pickedFvg.origBot);

        if (!wickNearOrTouch || !confirmCloseSameDir) continue;

        const entry = c.c;
        const slBuf = Math.max(atr * 0.15, entry * 0.0005);
        let sl = isLong
          ? (Math.min(c.l, pickedFvg.origBot) - slBuf)
          : (Math.max(c.h, pickedFvg.origTop) + slBuf);
        const minRisk = Math.max(atr * 0.25, entry * 0.0006);
        if (isLong && (entry - sl) < minRisk) sl = entry - minRisk;
        if (!isLong && (sl - entry) < minRisk) sl = entry + minRisk;
        const risk = Math.abs(entry - sl);
        if (risk <= 0) continue;

        // 3. Chặn kèo sát cản: tìm OB đối nghịch phía trước (tại thời điểm cIdx), chỉ nhận khi RR >= 1:1.5
        const obsNow = _buildObsUpToIdxH1(h1, events, atrArr, cIdx);
        let oppOb = null;
        if (isLong) {
          const bearsAbove = obsNow.filter(o => o.type === 'bear' && o.bot > entry);
          if (bearsAbove.length) {
            bearsAbove.sort((a1, a2) => a1.bot - a2.bot);
            oppOb = bearsAbove[0];
          }
        } else {
          const bullsBelow = obsNow.filter(o => o.type === 'bull' && o.top < entry);
          if (bullsBelow.length) {
            bullsBelow.sort((a1, a2) => a2.top - a1.top);
            oppOb = bullsBelow[0];
          }
        }

        const oppEdge = oppOb ? (isLong ? oppOb.bot : oppOb.top) : null;
        const rrToOpp = oppEdge != null ? (Math.abs(oppEdge - entry) / risk) : null;
        if (oppEdge != null && rrToOpp < 1.5) {
          // Bị chặn do sát cản OB đối nghịch (RR < 1:1.5)
          usedFvgKeys.add(fvgKey);
          break;
        }

        let tp1, tp2, tp3, tpLabel;
        if (oppEdge != null) {
          tp1 = oppEdge;
          tp2 = isLong ? Math.max(oppOb.top, entry + risk * 2.0) : Math.min(oppOb.bot, entry - risk * 2.0);
          tp3 = isLong ? (entry + risk * 3.0) : (entry - risk * 3.0);
          tpLabel = `OB đối nghịch (${rrToOpp.toFixed(2)}R)`;
        } else {
          tp1 = isLong ? (entry + risk * 1.5) : (entry - risk * 1.5);
          tp2 = isLong ? (entry + risk * 2.5) : (entry - risk * 2.5);
          tp3 = isLong ? (entry + risk * 3.5) : (entry - risk * 3.5);
          tpLabel = '1.5R / 2.5R / 3.5R';
        }

        // Mô phỏng kết quả từ nến tiếp theo cIdx + 1 (ưu tiên check SL trước để bảo thủ)
        let status = 'open', closeTime = null, closePrice = null, closeReason = 'Đang mở';
        let hitTp1 = false, hitTp2 = false, hitTp3 = false;
        for (let j = cIdx + 1; j < Math.min(h1.length, cIdx + 180); j++) {
          if (isLong) {
            if (!hitTp1 && h1[j].l <= sl) { status = 'loss'; closePrice = sl; closeTime = h1[j].t; closeReason = 'Chạm SL'; break; }
            if (!hitTp1 && h1[j].h >= tp1) { status = 'win'; hitTp1 = true; closePrice = tp1; closeTime = h1[j].t; closeReason = oppEdge != null ? 'Chạm TP1 (OB đối nghịch)' : 'Chạm TP1 (1.5R)'; }
            if (hitTp1 && !hitTp2 && h1[j].h >= tp2) hitTp2 = true;
            if (hitTp2 && !hitTp3 && h1[j].h >= tp3) { hitTp3 = true; break; }
            if (hitTp1 && h1[j].l <= sl) break;
          } else {
            if (!hitTp1 && h1[j].h >= sl) { status = 'loss'; closePrice = sl; closeTime = h1[j].t; closeReason = 'Chạm SL'; break; }
            if (!hitTp1 && h1[j].l <= tp1) { status = 'win'; hitTp1 = true; closePrice = tp1; closeTime = h1[j].t; closeReason = oppEdge != null ? 'Chạm TP1 (OB đối nghịch)' : 'Chạm TP1 (1.5R)'; }
            if (hitTp1 && !hitTp2 && h1[j].l <= tp2) hitTp2 = true;
            if (hitTp2 && !hitTp3 && h1[j].l <= tp3) { hitTp3 = true; break; }
            if (hitTp1 && h1[j].h >= sl) break;
          }
        }

        const rr1 = +(Math.abs(tp1 - entry) / risk).toFixed(2);
        const rr2 = +(Math.abs(tp2 - entry) / risk).toFixed(2);
        const rr3 = +(Math.abs(tp3 - entry) / risk).toFixed(2);
        const priceDelta = closePrice != null ? +(isLong ? closePrice - entry : entry - closePrice).toFixed(dec) : null;
        const distAtr = +(Math.max(0, edgeDist) / Math.max(1e-6, atr)).toFixed(2);
        const evLbl = ev.eventType === 'MSS' ? 'MSS' : (ev.type === 'choch' ? 'CHoCH' : 'BOS');

        out.push({
          id: `fvgh1_${sym}_${c.t}`,
          sym, tf: '1h', setup: 'fvg_h1', atrTf: '1h',
          side: isLong ? 'long' : 'short',
          entry: +entry.toFixed(dec),
          sl: +sl.toFixed(dec),
          tp1: +tp1.toFixed(dec),
          tp2: +tp2.toFixed(dec),
          tp3: +tp3.toFixed(dec),
          hitTp1, hitTp2, hitTp3, beMoved: false,
          tpReachedPct: hitTp3 ? 100 : (hitTp2 ? 67 : (hitTp1 ? 33 : 0)),
          tpLabel,
          entryTrigger: `${evLbl} H1 · OB→FVG 100% · biên ${distAtr} ATR · RR 1:${rr1}`,
          ictTag: 'FVG H1',
          srcSetupLbl: 'FVG H1',
          fvgTop: +pickedFvg.origTop.toFixed(dec),
          fvgBot: +pickedFvg.origBot.toFixed(dec),
          obTop: +obTop.toFixed(dec),
          obBot: +obBot.toFixed(dec),
          oppObPrice: oppEdge != null ? +oppEdge.toFixed(dec) : null,
          distAtr,
          rr: rr1, rr1, rr2, rr3,
          status, session: getSessionNameUtc7(c.t),
          grade: (ev.type === 'choch') ? 'A+' : 'A',
          time: c.t, closeTime, closePrice: closePrice != null ? +closePrice.toFixed(dec) : null,
          closeReason, priceDelta,
          source: isXau ? (state.candleSource[keyOf(sym, '1h')] || state.xauActiveSource || 'Twelve Data XAU/USD') : 'Binance BTCUSDT'
        });
        usedFvgKeys.add(fvgKey);
        usedConfirmIdxs.add(cIdx);
        break;
      }
    }

    out.sort((a, b) => (b.time || 0) - (a.time || 0));
    return out.slice(0, limit);
  }


  // V6.0: Chiến lược riêng SMC M15 (port trực tiếp từ LuxAlgo SMC [IFVG/MSS/Liq] Pine v5)
  // BSL Sweep -> MSS Giảm -> SELL (TP1 = PDL, TP2 = PWL)
  // SSL Sweep -> MSS Tăng -> BUY  (TP1 = PDH, TP2 = PWH)
  // Khóa xu hướng: chỉ đảo chiều khi có quét BSL/SSL + MSS ngược lại; nhịp hồi vẫn vào thuận xu hướng.
  function _utcDayKey(ms) {
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }
  function _computePrevDayWeekLevels(m15, h4) {
    const dayMap = new Map();
    const wkMap = new Map();
    const addBar = (map, key, b) => {
      const cur = map.get(key);
      if (!cur) map.set(key, { h: b.h, l: b.l });
      else { if (b.h > cur.h) cur.h = b.h; if (b.l < cur.l) cur.l = b.l; }
    };
    if (Array.isArray(h4)) {
      for (const b of h4) {
        if (!b || !Number.isFinite(b.t)) continue;
        addBar(wkMap, utcWeekKey(b.t), b);
      }
    }
    for (const b of m15) {
      if (!b || !Number.isFinite(b.t)) continue;
      addBar(dayMap, _utcDayKey(b.t), b);
      addBar(wkMap, utcWeekKey(b.t), b);
    }
    const dayKeys = [...dayMap.keys()].sort();
    const wkKeys = [...wkMap.keys()].sort();
    const prevDay = {};
    for (let i = 1; i < dayKeys.length; i++) prevDay[dayKeys[i]] = dayMap.get(dayKeys[i - 1]);
    const prevWk = {};
    for (let i = 1; i < wkKeys.length; i++) prevWk[wkKeys[i]] = wkMap.get(wkKeys[i - 1]);
    return { prevDay, prevWk };
  }

  function buildSmcM15SignalsForSym(sym, limit = 100) {
    // V7.2–V9.2: Chủ động tắt SMC M15 (chỉ giữ Swing H4/M15, Intraday H4-H1-M15, Fibonacci, 1H PK kép)
    return [];
    // V6.3: Khớp 100% cài đặt TradingView của bạn (LuxAlgo Swing = 25, Simple MSS Pivot = 3, Break = Close, FVG Filter)
    // Độc lập hoàn toàn (không khóa hướng, không cắt cuối tuần), ĐÓNG LỆNH NGAY khi hoàn thành BSL/SSL ngược lại rồi chờ tín hiệu mới.
    const m15 = state.candles[keyOf(sym, '15m')] || [];
    if (m15.length < 60) return [];
    const dec = symMeta(sym).dec || 2;
    const isXau = sym === 'PAXGUSDT';
    const { prevDay, prevWk } = _computePrevDayWeekLevels(m15, null);

    const atrArr = new Array(m15.length).fill(0);
    let trSum = 0;
    for (let k = 0; k < m15.length; k++) {
      const tr = k === 0 ? (m15[k].h - m15[k].l) : Math.max(m15[k].h - m15[k].l, Math.abs(m15[k].h - m15[k - 1].c), Math.abs(m15[k].l - m15[k - 1].c));
      if (k < 14) { trSum += tr; atrArr[k] = trSum / (k + 1); }
      else atrArr[k] = (atrArr[k - 1] * 13 + tr) / 14;
    }

    const SW_LEN = 25; // khớp LuxAlgo 1,500 25 Historical trên TradingView
    let leg = 0;
    let swingH = NaN, swingHCrossed = false;
    let swingL = NaN, swingLCrossed = false;

    const PV_LEN = 3; // khớp Simple MSS 3 Close trên TradingView
    let lastMssH = NaN, lastMssL = NaN;
    let simpleTrend = 0;
    let lastBullFvgBar = -999, lastBearFvgBar = -999;

    let lastBsl = null; // { price, idx }
    let lastSsl = null; // { price, idx }
    let active = null;
    const signals = [];

    const finalizeActive = (closeTime, closePrice, closeReason, statusOverride = null) => {
      if (!active) return;
      const isL = active.side === 'long';
      const delta = isL ? (closePrice - active.entry) : (active.entry - closePrice);
      active.status = statusOverride || (delta >= 0 ? 'win' : 'loss');
      active.closeTime = closeTime;
      active.closePrice = +closePrice.toFixed(dec);
      active.closeReason = closeReason;
      active.priceDelta = +delta.toFixed(dec);
      signals.push(active);
      active = null;
    };

    for (let i = SW_LEN + 2; i < m15.length; i++) {
      const b = m15[i];
      const atr = Number.isFinite(atrArr[i]) && atrArr[i] > 0 ? atrArr[i] : Math.max(0.5, b.c * 0.002);

      // 1. LuxAlgo leg(SW_LEN = 25)
      let isHigh = true, isLow = true;
      const candH = m15[i - SW_LEN].h;
      const candL = m15[i - SW_LEN].l;
      for (let k = i - SW_LEN + 1; k <= i; k++) {
        if (m15[k].h >= candH) isHigh = false;
        if (m15[k].l <= candL) isLow = false;
      }
      const prevLeg = leg;
      if (isHigh) leg = 0;
      else if (isLow) leg = 1;
      if (leg !== prevLeg) {
        if (leg === 1) { swingL = candL; swingLCrossed = false; }
        else { swingH = candH; swingHCrossed = false; }
      }

      // 2. Phát hiện quét thanh khoản BSL / SSL
      let bslNow = false, sslNow = false;
      if (Number.isFinite(swingH) && !swingHCrossed && b.h > swingH && b.c < swingH) {
        bslNow = true;
        lastBsl = { price: b.h, idx: i };
      } else if (Number.isFinite(swingH) && !swingHCrossed && b.c > swingH) {
        swingHCrossed = true;
      }
      if (Number.isFinite(swingL) && !swingLCrossed && b.l < swingL && b.c > swingL) {
        sslNow = true;
        lastSsl = { price: b.l, idx: i };
      } else if (Number.isFinite(swingL) && !swingLCrossed && b.c < swingL) {
        swingLCrossed = true;
      }

      // 3. FVG Filter (lookback = 5, minFvg = 0.2 * ATR14)
      const minFvg = atr * 0.2;
      if (i >= 2) {
        if (b.l > m15[i - 2].h && (b.l - m15[i - 2].h) >= minFvg) lastBullFvgBar = i;
        if (b.h < m15[i - 2].l && (m15[i - 2].l - b.h) >= minFvg) lastBearFvgBar = i;
      }
      const bullFvgOk = (i - lastBullFvgBar) <= 5;
      const bearFvgOk = (i - lastBearFvgBar) <= 5;

      // 4. Pivot High / Low (PV_LEN = 3)
      const pIdx = i - PV_LEN;
      if (pIdx >= PV_LEN) {
        const phC = m15[pIdx].h, plC = m15[pIdx].l;
        let okH = true, okL = true;
        for (let k = pIdx - PV_LEN; k <= pIdx + PV_LEN; k++) {
          if (k === pIdx) continue;
          if (m15[k].h >= phC) okH = false;
          if (m15[k].l <= plC) okL = false;
        }
        if (okH) lastMssH = phC;
        if (okL) lastMssL = plC;
      }

      // 5. Simple MSS Break (Close)
      let bullMss = false, bearMss = false;
      if (Number.isFinite(lastMssH) && b.c > lastMssH) {
        if (simpleTrend <= 0 && bullFvgOk) { bullMss = true; simpleTrend = 1; lastMssH = NaN; }
        else if (simpleTrend === 0) { simpleTrend = 1; lastMssH = NaN; }
        else lastMssH = NaN;
      }
      if (Number.isFinite(lastMssL) && b.c < lastMssL) {
        if (simpleTrend >= 0 && bearFvgOk) { bearMss = true; simpleTrend = -1; lastMssL = NaN; }
        else if (simpleTrend === 0) { simpleTrend = -1; lastMssL = NaN; }
        else lastMssL = NaN;
      }

      // 6. Quản lý lệnh đang mở: ĐÓNG NGAY khi hoàn thành SSL (cho SELL) / BSL (cho BUY), chạm SL, hoặc đảo chiều MSS ngược lại
      if (active) {
        if (active.side === 'short') {
          if (b.h >= active.sl) {
            finalizeActive(b.t, active.sl, 'Chạm SL', 'loss');
          } else if (sslNow) {
            finalizeActive(b.t, b.c, 'Hoàn thành SSL (chờ tín hiệu mới)');
          } else if (b.l <= active.tp1) {
            active.hitTp1 = true;
            if (b.l <= active.tp2) active.hitTp2 = true;
            if (b.l <= active.tp3) active.hitTp3 = true;
            active.tpReachedPct = active.hitTp3 ? 100 : (active.hitTp2 ? 67 : 33);
            finalizeActive(b.t, active.tp1, `Chạm TP1 (${active.tpLabel.split(' ')[0]})`, 'win');
          } else if (bullMss) {
            finalizeActive(b.t, b.c, 'Đảo chiều MSS Tăng');
          }
        } else {
          if (b.l <= active.sl) {
            finalizeActive(b.t, active.sl, 'Chạm SL', 'loss');
          } else if (bslNow) {
            finalizeActive(b.t, b.c, 'Hoàn thành BSL (chờ tín hiệu mới)');
          } else if (b.h >= active.tp1) {
            active.hitTp1 = true;
            if (b.h >= active.tp2) active.hitTp2 = true;
            if (b.h >= active.tp3) active.hitTp3 = true;
            active.tpReachedPct = active.hitTp3 ? 100 : (active.hitTp2 ? 67 : 33);
            finalizeActive(b.t, active.tp1, `Chạm TP1 (${active.tpLabel.split(' ')[0]})`, 'win');
          } else if (bearMss) {
            finalizeActive(b.t, b.c, 'Đảo chiều MSS Giảm');
          }
        }
      }

      // 7. Vào lệnh mới khi đang KHÔNG có lệnh mở: MSS Giảm (+ưu tiên sau quét BSL) -> SELL | MSS Tăng (+ưu tiên sau quét SSL) -> BUY
      if (!active) {
        const freshBsl = lastBsl && (i - lastBsl.idx) <= 40;
        const freshSsl = lastSsl && (i - lastSsl.idx) <= 40;
        let side = null, trigger = '', refExtreme = NaN;
        if (bearMss && freshBsl) {
          side = 'short'; trigger = 'Quét BSL + MSS Giảm'; refExtreme = Math.max(lastBsl.price, b.h); lastBsl = null;
        } else if (bullMss && freshSsl) {
          side = 'long'; trigger = 'Quét SSL + MSS Tăng'; refExtreme = Math.min(lastSsl.price, b.l); lastSsl = null;
        } else if (bearMss) {
          side = 'short'; trigger = 'Simple MSS Giảm (M15)'; refExtreme = Math.max(b.h, m15[i - 1].h, m15[Math.max(0, i - 2)].h);
        } else if (bullMss) {
          side = 'long'; trigger = 'Simple MSS Tăng (M15)'; refExtreme = Math.min(b.l, m15[i - 1].l, m15[Math.max(0, i - 2)].l);
        }
        if (!side) continue;

        const pDay = prevDay[_utcDayKey(b.t)];
        const pWk = prevWk[utcWeekKey(b.t)];
        const entry = b.c;
        let sl, tp1, tp2, tp3, tpLabel;

        if (side === 'short') {
          sl = +(refExtreme + atr * 0.25).toFixed(dec);
          if (sl <= entry) sl = +(entry + atr * 1.2).toFixed(dec);
          const pdl = pDay ? pDay.l : NaN;
          const pwl = pWk ? pWk.l : NaN;
          if (Number.isFinite(pdl) && pdl < entry) {
            tp1 = +pdl.toFixed(dec);
            tp2 = (Number.isFinite(pwl) && pwl < tp1) ? +pwl.toFixed(dec) : +(tp1 - Math.abs(entry - tp1) * 0.6).toFixed(dec);
            tpLabel = 'PDL / PWL';
          } else if (Number.isFinite(pwl) && pwl < entry) {
            tp1 = +pwl.toFixed(dec);
            tp2 = +(tp1 - Math.abs(entry - tp1) * 0.6).toFixed(dec);
            tpLabel = 'PWL';
          } else {
            const rd = Math.abs(sl - entry);
            tp1 = +(entry - rd * 1.5).toFixed(dec);
            tp2 = +(entry - rd * 2.5).toFixed(dec);
            tpLabel = '1.5R / 2.5R';
          }
          tp3 = +(tp2 - Math.abs(entry - tp1) * 0.5).toFixed(dec);
        } else {
          sl = +(refExtreme - atr * 0.25).toFixed(dec);
          if (sl >= entry) sl = +(entry - atr * 1.2).toFixed(dec);
          const pdh = pDay ? pDay.h : NaN;
          const pwh = pWk ? pWk.h : NaN;
          if (Number.isFinite(pdh) && pdh > entry) {
            tp1 = +pdh.toFixed(dec);
            tp2 = (Number.isFinite(pwh) && pwh > tp1) ? +pwh.toFixed(dec) : +(tp1 + Math.abs(tp1 - entry) * 0.6).toFixed(dec);
            tpLabel = 'PDH / PWH';
          } else if (Number.isFinite(pwh) && pwh > entry) {
            tp1 = +pwh.toFixed(dec);
            tp2 = +(tp1 + Math.abs(tp1 - entry) * 0.6).toFixed(dec);
            tpLabel = 'PWH';
          } else {
            const rd = Math.abs(entry - sl);
            tp1 = +(entry + rd * 1.5).toFixed(dec);
            tp2 = +(entry + rd * 2.5).toFixed(dec);
            tpLabel = '1.5R / 2.5R';
          }
          tp3 = +(tp2 + Math.abs(tp1 - entry) * 0.5).toFixed(dec);
        }

        const risk = Math.abs(entry - sl);
        const rew1 = Math.abs(tp1 - entry);
        if (risk <= 0) continue;
        const rr1 = +(rew1 / risk).toFixed(2);
        const rr2 = +(Math.abs(tp2 - entry) / risk).toFixed(2);
        const rr3 = +(Math.abs(tp3 - entry) / risk).toFixed(2);
        active = {
          id: `smcm15_${sym}_${b.t}`,
          sym, tf: '15m', setup: 'smc_m15', atrTf: '15m',
          side, entry: +entry.toFixed(dec), sl, tp1, tp2, tp3,
          hitTp1: false, hitTp2: false, hitTp3: false, beMoved: false,
          tpReachedPct: 0,
          tpLabel,
          entryTrigger: trigger,
          ictTag: 'SMC M15',
          srcSetupLbl: 'SMC M15',
          rr: rr1, rr1, rr2, rr3,
          status: 'open',
          session: getSessionNameUtc7(b.t),
          grade: trigger.startsWith('Quét') ? 'A+' : 'A',
          time: b.t, closeTime: null, closePrice: null, closeReason: 'Đang mở',
          priceDelta: null,
          source: isXau ? (state.candleSource[keyOf(sym, '15m')] || state.xauActiveSource || 'Twelve Data XAU/USD') : 'Binance BTCUSDT'
        };
      }
    }
    if (active) signals.push(active);

    // Giữ cửa sổ 2 tuần liền kề (tuần hiện tại + tuần trước đó) + mọi lệnh đang mở (không cắt cuối tuần)
    const nowMs = m15[m15.length - 1].t;
    const curWk = utcWeekKey(nowMs);
    const prevWkKey = utcWeekKey(nowMs - 7 * 86400 * 1000);
    const twoWkSignals = signals.filter(s => {
      const wk = utcWeekKey(s.time);
      return wk === curWk || wk === prevWkKey || s.status === 'open';
    });
    twoWkSignals.sort((a, b) => (b.time || 0) - (a.time || 0));
    return twoWkSignals.slice(0, limit);
  }

  // V6.7: Chỉ báo SMC Fibonacci Extension khung H1 dùng AUTO Pivot 5 (detectPivots)
  // Giữ nguyên toàn bộ nhãn HH/LH/HL/LL của SMC — KHÔNG gộp đỉnh LH với đỉnh HH cao hơn trước đó!
  // Giảm: LH (gần nhất trước LL) -> LL -> LH (TP1 = Ext 1.0, TP2 = Ext 1.272)
  // Tăng: HL (gần nhất trước HH) -> HH -> HL (TP1 = Ext 1.0, TP2 = Ext 1.272)
  // V113: Theo tài liệu Market Structure (PDF):
  // 1. Pivot Engine: Major Pivot L/L (mặc định 5/5)
  // 2. Swing Filter: Lọc trùng cùng phía (giữ cực trị), lọc dao động nhỏ (< 1.0 ATR14 độ dịch chuyển giữa các swing)
  // 3. Structure Engine: Gắn lại nhãn HH/LH/HL/LL trên chuỗi swing hợp lệ xen kẽ H <-> L
  function _getSmcTaggedPivots(arr, swingLen = 5, atrMult = 1.0) {
    const L = Math.max(2, Math.min(20, (swingLen || 5) | 0));
    if (!arr || arr.length < Math.max(15, L * 3)) return [];
    const pv = detectPivots(arr, L);
    const atrArr = calcATR(arr, 14);
    const raw = [
      ...pv.highs.map(p => ({ idx: p.idx, price: p.price, bodyPrice: p.bodyPrice ?? Math.max(Number(arr[p.idx].o), Number(arr[p.idx].c)), kind: 'H', t: arr[p.idx]?.t || 0 })),
      ...pv.lows.map(p => ({ idx: p.idx, price: p.price, bodyPrice: p.bodyPrice ?? Math.min(Number(arr[p.idx].o), Number(arr[p.idx].c)), kind: 'L', t: arr[p.idx]?.t || 0 }))
    ].sort((a, b) => a.idx - b.idx);

    const alt = [];
    for (const p of raw) {
      const last = alt[alt.length - 1];
      if (!last) { alt.push({ ...p }); continue; }
      if (last.kind === p.kind) {
        if (p.kind === 'H' ? p.bodyPrice > last.bodyPrice : p.bodyPrice < last.bodyPrice) alt[alt.length - 1] = { ...p };
      } else {
        alt.push({ ...p });
      }
    }

    const filt = [];
    for (const p of alt) {
      const last = filt[filt.length - 1];
      if (!last) { filt.push({ ...p }); continue; }
      if (last.kind === p.kind) {
        if (p.kind === 'H' ? p.bodyPrice > last.bodyPrice : p.bodyPrice < last.bodyPrice) filt[filt.length - 1] = { ...p };
        continue;
      }
      const atrNow = atrArr[p.idx] || (p.bodyPrice * 0.004);
      if (Math.abs(p.bodyPrice - last.bodyPrice) < atrNow * atrMult) {
        const prevSame = filt.length >= 2 ? filt[filt.length - 2] : null;
        if (prevSame && prevSame.kind === p.kind && (p.kind === 'H' ? p.bodyPrice > prevSame.bodyPrice : p.bodyPrice < prevSame.bodyPrice)) {
          filt[filt.length - 2] = { ...p };
        }
        continue;
      }
      filt.push({ ...p });
    }

    let prevH = null, prevL = null;
    return filt.map(p => {
      if (p.kind === 'H') {
        const bp = p.bodyPrice ?? p.price;
        const tag = prevH == null ? 'SH' : (bp > prevH ? 'HH' : 'LH');
        prevH = bp;
        return { ...p, tag };
      }
      const bp = p.bodyPrice ?? p.price;
      const tag = prevL == null ? 'SL' : (bp < prevL ? 'LL' : 'HL');
      prevL = bp;
      return { ...p, tag };
    });
  }

  // V12.1: Xác định nến hình thành SWING & nhãn HH/HL/LL/LH HOÀN TOÀN bằng thân nến (body = open/close);
  // CHỈ khi kéo Fibonacci mới dùng râu nến (price = high/low).
  function _getSmcCloseConfirmedPivotsM15(arr, swingLen = 5, atrMult = 1.0) {
    const L = Math.max(2, Math.min(20, (swingLen || 5) | 0));
    if (!arr || arr.length < Math.max(15, L * 3)) return [];
    const atrArr = calcATR(arr, 14);
    const bodyHi = (b) => Math.max(Number(b.o), Number(b.c));
    const bodyLo = (b) => Math.min(Number(b.o), Number(b.c));

    const raw = [];
    for (let i = L; i < arr.length - L; i++) {
      const bHi = bodyHi(arr[i]);
      const bLo = bodyLo(arr[i]);
      let isHi = true, isLo = true;
      for (let j = i - L; j <= i + L; j++) {
        if (j === i) continue;
        if (bodyHi(arr[j]) > bHi) isHi = false;
        if (bodyLo(arr[j]) < bLo) isLo = false;
      }
      if (isHi) {
        raw.push({
          idx: i,
          t: arr[i]?.t || 0,
          price: Number(arr[i].h),   // Râu nến CHỈ dùng khi kéo Fibonacci
          bodyPrice: bHi,            // Thân nến (open/close) dùng xác định SWING & HH/LH
          closePrice: Number(arr[i].c),
          wickIdx: i,
          kind: 'H'
        });
      }
      if (isLo) {
        raw.push({
          idx: i,
          t: arr[i]?.t || 0,
          price: Number(arr[i].l),   // Râu nến CHỈ dùng khi kéo Fibonacci
          bodyPrice: bLo,            // Thân nến (open/close) dùng xác định SWING & HL/LL
          closePrice: Number(arr[i].c),
          wickIdx: i,
          kind: 'L'
        });
      }
    }
    raw.sort((a, b) => a.idx - b.idx);

    const alt = [];
    for (const p of raw) {
      const last = alt[alt.length - 1];
      if (!last) { alt.push({ ...p }); continue; }
      if (last.kind === p.kind) {
        const better = p.kind === 'H'
          ? (p.bodyPrice > last.bodyPrice || (p.bodyPrice === last.bodyPrice && p.price > last.price))
          : (p.bodyPrice < last.bodyPrice || (p.bodyPrice === last.bodyPrice && p.price < last.price));
        if (better) alt[alt.length - 1] = { ...p };
      } else {
        alt.push({ ...p });
      }
    }

    const filt = [];
    for (const p of alt) {
      const last = filt[filt.length - 1];
      if (!last) { filt.push({ ...p }); continue; }
      if (last.kind === p.kind) {
        const better = p.kind === 'H'
          ? (p.bodyPrice > last.bodyPrice)
          : (p.bodyPrice < last.bodyPrice);
        if (better) filt[filt.length - 1] = { ...p };
        continue;
      }
      const atrNow = atrArr[p.idx] || (p.bodyPrice * 0.004);
      if (Math.abs(p.bodyPrice - last.bodyPrice) < atrNow * atrMult) {
        const prevSame = filt.length >= 2 ? filt[filt.length - 2] : null;
        if (prevSame && prevSame.kind === p.kind && (p.kind === 'H' ? p.bodyPrice > prevSame.bodyPrice : p.bodyPrice < prevSame.bodyPrice)) {
          filt[filt.length - 2] = { ...p };
        }
        continue;
      }
      filt.push({ ...p });
    }

    let prevH = null, prevL = null;
    return filt.map(p => {
      if (p.kind === 'H') {
        const tag = prevH == null ? 'SH' : (p.bodyPrice > prevH ? 'HH' : 'LH');
        prevH = p.bodyPrice;
        return { ...p, tag };
      }
      const tag = prevL == null ? 'SL' : (p.bodyPrice < prevL ? 'LL' : 'HL');
      prevL = p.bodyPrice;
      return { ...p, tag };
    });
  }

  function _pickSmc3PointAt(pivs, cPos, allowFallback = true) {
    const C = pivs[cPos];
    if (!C || cPos < 2) return null;

    if (C.kind === 'H') {
      // Tìm B (đáy gần nhất ngay trước C có giá < C)
      let bPos = -1;
      for (let j = cPos - 1; j >= 0; j--) {
        if (pivs[j].kind === 'L' && pivs[j].price < C.price && (C.idx - pivs[j].idx) >= 3) { bPos = j; break; }
      }
      if (bPos <= 0) return null;
      const B = pivs[bPos];

      // Tìm A: CHỈ lấy đỉnh gần nhất ngay trước B (KHÔNG bỏ qua sóng trung gian để nhảy ngược xa về quá khứ)
      let aPos = -1;
      for (let k = bPos - 1; k >= 0; k--) {
        if (pivs[k].kind === 'H' && pivs[k].price > B.price) { aPos = k; break; }
      }
      if (aPos < 0) return null;
      const A = pivs[aPos];
      const isTrendShort = A.tag === 'LH' && B.tag === 'LL' && C.tag === 'LH' && A.price > C.price;
      const isRevShort = A.tag === 'HH' && B.tag === 'HL' && C.tag === 'LH';
      const isContShort = C.tag === 'LH' && A.price > C.price && B.price < C.price && B.price < A.price;
      if (isTrendShort || isRevShort || isContShort) {
        const pat = isTrendShort ? 'LH–LL–LH' : (isRevShort ? 'HH–HL–LH' : `${A.tag}–${B.tag}–${C.tag}`);
        return { side: 'short', pattern: pat, extType: `SELL · Bearish Ext (${pat})`, isStrict: true, A, B, C };
      }
      if (!allowFallback) return null;
      return { side: 'short', pattern: 'Swing H–L–H', isStrict: false, A, B, C };
    }

    if (C.kind === 'L') {
      // Tìm B (đỉnh gần nhất ngay trước C có giá > C)
      let bPos = -1;
      for (let j = cPos - 1; j >= 0; j--) {
        if (pivs[j].kind === 'H' && pivs[j].price > C.price && (C.idx - pivs[j].idx) >= 3) { bPos = j; break; }
      }
      if (bPos <= 0) return null;
      const B = pivs[bPos];

      // Tìm A: CHỈ lấy đáy gần nhất ngay trước B (KHÔNG bỏ qua sóng trung gian để nhảy ngược xa về quá khứ)
      let aPos = -1;
      for (let k = bPos - 1; k >= 0; k--) {
        if (pivs[k].kind === 'L' && pivs[k].price < B.price) { aPos = k; break; }
      }
      if (aPos < 0) return null;
      const A = pivs[aPos];
      const isTrendLong = A.tag === 'HL' && B.tag === 'HH' && C.tag === 'HL' && A.price < C.price;
      const isRevLong = A.tag === 'LL' && B.tag === 'LH' && C.tag === 'HL';
      const isContLong = C.tag === 'HL' && A.price < C.price && B.price > C.price && B.price > A.price;
      if (isTrendLong || isRevLong || isContLong) {
        const pat = isTrendLong ? 'HL–HH–HL' : (isRevLong ? 'LL–LH–HL' : `${A.tag}–${B.tag}–${C.tag}`);
        return { side: 'long', pattern: pat, extType: `BUY · Bullish Ext (${pat})`, isStrict: true, A, B, C };
      }
      if (!allowFallback) return null;
      return { side: 'long', pattern: 'Swing L–H–L', isStrict: false, A, B, C };
    }
    return null;
  }

  // V12.8: Quy tắc Nến khoá cứng swing (áp dụng chung cho cả XAU/USD và BTC/USDT)
  // - CHỈ dùng nến đã đóng (bỏ nến cuối đang chạy)
  // - Đỉnh swing: cao hơn 2 nến trái & 2 nến phải + có nến đã đóng cửa dưới đáy nến đỉnh (lockIdx)
  // - Đáy swing: thấp hơn 2 nến trái & 2 nến phải + có nến đã đóng cửa trên đỉnh nến đáy (lockIdx)
  // V13.2: Thông số Pivot (L/R) theo từng khung thời gian (có thể chỉnh trong Chỉ báo SMC)
  function _getPivotLenForTf(tfKey, fallback = 5) {
    const k = String(tfKey || '').toLowerCase();
    const cfg = state.cfg || {};
    let v;
    if (k === '15m' || k === 'm15') v = cfg.fibExtPivotM15 ?? 5;
    else if (k === '1h' || k === 'h1') v = cfg.fibExtPivotH1 ?? 3;
    else if (k === '4h' || k === 'h4') v = cfg.fibExtPivotH4 ?? 2;
    else if (k === '1d' || k === 'd1' || k === 'd') v = cfg.fibExtPivotD1 ?? 2;
    else v = Number(fallback) || 5;
    return Math.max(2, Math.min(20, Math.floor(Number(v) || 5)));
  }

  // V13.2: Dùng trực tiếp các Pivot đã xác nhận từ detectPivots(closed, L) (theo THÂN NẾN bodyPrice),
  // KHÔNG quét/khoá bằng nến liền kề; chỉ giữ râu nến (h/l) ở .price để kéo Fibonacci Extension.
  function _getLockedSwingPivotsPdf(arr, opts = {}) {
    if (!arr || arr.length < 8) return { pivs: [], closed: [], winStartIdx: 0, pivotLen: 2 };
    const allClosed = arr.slice(0, -1); // Bỏ nến đang chạy cuối cùng
    const maxBars = Number(opts?.maxBars) > 0 ? Math.floor(Number(opts.maxBars)) : 0;
    const winStartIdx = (maxBars > 0 && allClosed.length > maxBars) ? (allClosed.length - maxBars) : 0;
    const closed = winStartIdx > 0 ? allClosed.slice(winStartIdx) : allClosed;
    const n = closed.length;
    const L = Math.max(2, Math.min(20, Math.floor(Number(opts?.pivotLen) || 5)));
    if (n < L * 2 + 1) return { pivs: [], closed, winStartIdx, pivotLen: L };

    const pv = detectPivots(closed, L);
    const _bHiOf = (b) => Math.max(Number(b.o), Number(b.c));
    const _bLoOf = (b) => Math.min(Number(b.o), Number(b.c));
    const raw = [];
    for (const p of (pv.highs || [])) {
      const bar = closed[p.idx];
      if (!bar) continue;
      const bodyLo = _bLoOf(bar), bodyHi = _bHiOf(bar);
      const confirmIdx = Math.min(n - 1, p.idx + L);
      raw.push({
        idx: p.idx, globalIdx: winStartIdx + p.idx, t: bar.t || 0, kind: 'H',
        price: Number(bar.h),                // râu cao nhất CHỈ dùng khi kéo Fib
        bodyPrice: Number(p.bodyPrice ?? bodyHi),
        bodyLo, bodyHi,
        lockIdx: confirmIdx, lockT: closed[confirmIdx]?.t || bar.t || 0,
        confirmIdx
      });
    }
    for (const p of (pv.lows || [])) {
      const bar = closed[p.idx];
      if (!bar) continue;
      const bodyLo = _bLoOf(bar), bodyHi = _bHiOf(bar);
      const confirmIdx = Math.min(n - 1, p.idx + L);
      raw.push({
        idx: p.idx, globalIdx: winStartIdx + p.idx, t: bar.t || 0, kind: 'L',
        price: Number(bar.l),                // râu thấp nhất CHỈ dùng khi kéo Fib
        bodyPrice: Number(p.bodyPrice ?? bodyLo),
        bodyLo, bodyHi,
        lockIdx: confirmIdx, lockT: closed[confirmIdx]?.t || bar.t || 0,
        confirmIdx
      });
    }
    raw.sort((a, b) => a.idx - b.idx || (a.kind === 'L' ? -1 : 1));
    const alt = [];
    for (const p of raw) {
      const last = alt[alt.length - 1];
      if (!last) { alt.push({ ...p }); continue; }
      if (last.kind === p.kind) {
        if (p.kind === 'H' ? p.bodyHi > last.bodyHi : p.bodyLo < last.bodyLo) alt[alt.length - 1] = { ...p };
      } else {
        alt.push({ ...p });
      }
    }
    let prevH = null, prevL = null;
    const pivs = alt.map(p => {
      if (p.kind === 'H') {
        const tag = prevH == null ? 'SH' : (p.bodyHi > prevH ? 'HH' : 'LH');
        prevH = p.bodyHi;
        return { ...p, tag };
      }
      const tag = prevL == null ? 'SL' : (p.bodyLo < prevL ? 'LL' : 'HL');
      prevL = p.bodyLo;
      return { ...p, tag };
    });
    return { pivs, closed, winStartIdx, pivotLen: L };
  }

  // V12.9.2 (v=205): Chuẩn Trend-Based Fibonacci Extension (A→B→C) áp dụng thống nhất cho CẢ BTC/USDT và XAU/USD:
  // - Long: A(L) < C(L) < B(H) | Short: B(L) < C(H) < A(H)
  // - Tỷ lệ hồi quy C = |B-C| / |B-A| phải đạt ngưỡng tối thiểu minRetrace (cấu hình được, mặc định 0.236) và < 1.0
  // - Vô hiệu sóng: chỉ quét nến ĐÃ ĐÓNG sau C, so sánh close với cực râu A.price (không dùng thân nến A chặt hơn râu)
  // - Dừng ngay khi chạm TP 1.414 trước khi phá A: sóng đã đạt 1.414 KHÔNG BAO GIỜ bị lật ngược thành PHÁ SÓNG
  function detectH1FibExtension(h1Arr, swingLen = 5, sym = '', tfKey = '1h', opts = {}) {
    if (!h1Arr || h1Arr.length < 10) return null;
    const maxBars = Number(opts?.maxBars) > 0 ? Math.floor(Number(opts.maxBars)) : 0;
    const rawMinRetr = opts?.minRetrace != null ? Number(opts.minRetrace) : Number(state.cfg?.fibExtMinRetrace);
    const minRetrace = Number.isFinite(rawMinRetr) ? Math.max(0.10, Math.min(0.786, rawMinRetr)) : 0.236;
    const pLen = opts?.pivotLen ? Math.max(2, Math.min(20, Math.floor(Number(opts.pivotLen)))) : _getPivotLenForTf(tfKey, swingLen);
    const { pivs, closed, winStartIdx, pivotLen: usedPLen } = _getLockedSwingPivotsPdf(h1Arr, { maxBars, pivotLen: pLen });
    if (pivs.length < 3) return null;

    const buildWave = (A, B, C, allowBroken = false, endScanIdx = closed.length) => {
      let side = null, leg = 0;
      if (A.kind === 'L' && B.kind === 'H' && C.kind === 'L') {
        leg = B.price - A.price;
        if (leg <= 0) return null;
        side = 'long';
      } else if (A.kind === 'H' && B.kind === 'L' && C.kind === 'H') {
        leg = A.price - B.price;
        if (leg <= 0) return null;
        side = 'short';
      } else {
        return null;
      }
      const isLong = side === 'long';
      // V13.1: Xác nhận phá A & so sánh cấu trúc bằng THÂN NẾN (body); râu nến (.price) chỉ dùng để kéo Fib (leg & ext)
      const aBody = isLong ? (Number.isFinite(A.bodyLo) ? A.bodyLo : A.price) : (Number.isFinite(A.bodyHi) ? A.bodyHi : A.price);
      const bBody = isLong ? (Number.isFinite(B.bodyHi) ? B.bodyHi : B.price) : (Number.isFinite(B.bodyLo) ? B.bodyLo : B.price);
      const cBody = isLong ? (Number.isFinite(C.bodyLo) ? C.bodyLo : C.price) : (Number.isFinite(C.bodyHi) ? C.bodyHi : C.price);
      const retrace = isLong ? (B.price - C.price) / leg : (C.price - B.price) / leg;
      const bodyBrokeA = isLong ? (cBody <= aBody) : (cBody >= aBody);

      // V13.2: Xác định hoàn toàn theo bộ Pivot A -> B -> C đã xác nhận (không quét nến liền kề sau B)
      if (bodyBrokeA) {
        if (!allowBroken) return null;
        const firstBrkIdx = C.idx;
        const _symFmt = sym || state.sym;
        const _pC = typeof fmtP === 'function' ? fmtP(cBody, _symFmt) : cBody.toFixed(2);
        const _pA = typeof fmtP === 'function' ? fmtP(aBody, _symFmt) : aBody.toFixed(2);
        const _pB = typeof fmtP === 'function' ? fmtP(bBody, _symFmt) : bBody.toFixed(2);
        const pat = `${A.tag}→${B.tag}→${C.tag}`;
        return {
          side, pattern: pat, isStrict: true, lockedPdf: true,
          maxBars, winStartIdx,
          winStartT: closed[0]?.t || 0,
          A: { ...A, label: A.tag },
          B: { ...B, label: B.tag },
          C: { ...C, label: C.tag },
          leg, retrace, minRetrace,
          ext085: NaN, ext1: NaN, ext1272: NaN, ext1414: NaN, ext1886: NaN, ext2618: NaN,
          sl: A.price,
          invalidatedBodyLvl: aBody,
          confirmIdx: firstBrkIdx,
          confirmT: closed[firstBrkIdx]?.t || C.t || 0,
          completed1414: false, hit1414Idx: -1, hit1414T: 0,
          invalidatedAIdx: firstBrkIdx, invalidatedAT: closed[firstBrkIdx]?.t || C.t || 0,
          brokenType: 'c_broke_a',
          invalidatedA: true,
          brokenWave: true,
          waitingNewWave: true,
          brokenReason: `Pivot C (${_pC}) phá thân Pivot A (${_pA}) · B (${_pB}) — chờ sóng mới`
        };
      }

      // Lọc nhiễu: nhịp hồi C chưa đạt ngưỡng tối thiểu minRetrace (VD: 0.236)
      if (retrace < minRetrace) return null;

      const ext085  = isLong ? (C.price + leg * 0.85)  : (C.price - leg * 0.85);
      const ext1    = isLong ? (C.price + leg * 1.0)   : (C.price - leg * 1.0);
      const ext1272 = isLong ? (C.price + leg * 1.272) : (C.price - leg * 1.272);
      const ext1414 = isLong ? (C.price + leg * 1.414) : (C.price - leg * 1.414);
      const ext1886 = isLong ? (C.price + leg * 1.886) : (C.price - leg * 1.886);
      const ext2618 = isLong ? (C.price + leg * 2.618) : (C.price - leg * 2.618);
      const sl = A.price;

      // Quét theo trình tự thời gian TỪ SAU C: lưu thời gian chạm đủ các mốc 0.85 → 2.618, dừng khi tạo sóng mới (endScanIdx)
      const startK = Math.max(C.confirmIdx ?? (C.idx + usedPLen), C.idx + 1);
      const scanLimit = Math.max(startK, Math.min(closed.length, Number.isFinite(endScanIdx) ? endScanIdx : closed.length));
      let hit085Idx = -1, hit1Idx = -1, hit1272Idx = -1, hit1414Idx = -1, hit1886Idx = -1, hit2618Idx = -1;
      let invalidatedAIdx = -1;
      for (let k = startK; k < scanLimit; k++) {
        const bar = closed[k];
        const hi = Number(bar.h), lo = Number(bar.l), cl = Number(bar.c);
        if (hit085Idx === -1  && (isLong ? hi >= ext085  : lo <= ext085))  hit085Idx  = k;
        if (hit1Idx === -1    && (isLong ? hi >= ext1    : lo <= ext1))    hit1Idx    = k;
        if (hit1272Idx === -1 && (isLong ? hi >= ext1272 : lo <= ext1272)) hit1272Idx = k;
        if (hit1414Idx === -1 && (isLong ? hi >= ext1414 : lo <= ext1414)) hit1414Idx = k;
        if (hit1886Idx === -1 && (isLong ? hi >= ext1886 : lo <= ext1886)) hit1886Idx = k;
        if (hit2618Idx === -1 && (isLong ? hi >= ext2618 : lo <= ext2618)) hit2618Idx = k;
        if (hit1414Idx === -1) {
          const brkA = isLong ? cl < aBody : cl > aBody;
          if (brkA) { invalidatedAIdx = k; break; }
        }
        if (hit2618Idx !== -1) break;
      }
      if (invalidatedAIdx !== -1 && !allowBroken) return null;

      const _tAt = (idx) => (idx !== -1 && closed[idx] ? (closed[idx].t || 0) : 0);
      const hitTimes = {
        m085:  _tAt(hit085Idx),
        m1:    _tAt(hit1Idx),
        m1272: _tAt(hit1272Idx),
        m1414: _tAt(hit1414Idx),
        m1886: _tAt(hit1886Idx),
        m2618: _tAt(hit2618Idx)
      };

      const brokenWave = invalidatedAIdx !== -1 && hit1414Idx === -1;
      const pat = `${A.tag}→${B.tag}→${C.tag}`;
      return {
        side, pattern: pat, isStrict: true, lockedPdf: true,
        maxBars, winStartIdx,
        winStartT: closed[0]?.t || 0,
        A: { ...A, label: A.tag },
        B: { ...B, label: B.tag },
        C: { ...C, label: C.tag },
        leg, retrace, minRetrace,
        ext085, ext1, ext1272, ext1414, ext1886, ext2618, sl,
        invalidatedBodyLvl: aBody,
        confirmIdx: startK,
        confirmT: closed[Math.min(closed.length - 1, startK)]?.t || C.lockT || C.t || 0,
        completed1414: hit1414Idx !== -1,
        hit1414Idx,
        hit1414T: hitTimes.m1414,
        completed1886: hit1886Idx !== -1,
        hit1886T: hitTimes.m1886,
        completed2618: hit2618Idx !== -1,
        hit2618T: hitTimes.m2618,
        hitTimes,
        invalidatedAIdx,
        invalidatedAT: invalidatedAIdx !== -1 ? (closed[invalidatedAIdx].t || 0) : 0,
        brokenType: brokenWave ? 'broken_wick_close' : '',
        invalidatedA: brokenWave,
        brokenWave,
        waitingNewWave: brokenWave,
        brokenReason: brokenWave
          ? `Nến đóng sau C phá thân A (${typeof fmtP === 'function' ? fmtP(aBody, sym || state.sym) : aBody.toFixed(2)}) trước 1.414 · A:${typeof fmtP === 'function' ? fmtP(A.price, sym || state.sym) : A.price.toFixed(2)} B:${typeof fmtP === 'function' ? fmtP(B.price, sym || state.sym) : B.price.toFixed(2)} C:${typeof fmtP === 'function' ? fmtP(C.price, sym || state.sym) : C.price.toFixed(2)} — chờ sóng mới`
          : ''
      };
    };

    // Tìm bộ 3 pivot MỚI NHẤT đạt ngưỡng hồi tối thiểu (bỏ qua nhịp nhiễu quá nông < minRetrace)
    let latest = null;
    let latestPivIdx = -1;
    for (let i = pivs.length - 1; i >= 2; i--) {
      const w = buildWave(pivs[i - 2], pivs[i - 1], pivs[i], true, closed.length);
      if (w) { latest = w; latestPivIdx = i; break; }
    }
    if (!latest) return null;

    // Lưu lịch sử sóng gần nhất đã chạm 1.414 — theo dõi mốc 0.85 → 2.618 nhưng DỪNG NGAY khi tạo sóng mới
    let lastCompleted1414 = null;
    let lastCompletedMeta = null;
    for (let i = latestPivIdx; i >= 2; i--) {
      // Nếu là sóng mới hơn bị hủy/chuyển thì sóng cũ chỉ được quét tới lúc sóng kế tiếp được xác nhận
      let endScanIdx = closed.length;
      let stoppedAt = 0;
      let isCurrentWave = (i === latestPivIdx);
      if (!isCurrentWave) {
        for (let j = i + 1; j <= latestPivIdx; j++) {
          const nw = buildWave(pivs[j - 2], pivs[j - 1], pivs[j], true, closed.length);
          if (nw) {
            endScanIdx = Math.max(0, Number.isFinite(nw.confirmIdx) ? nw.confirmIdx : closed.length);
            stoppedAt = nw.confirmT || closed[Math.min(closed.length - 1, endScanIdx)]?.t || 0;
            break;
          }
        }
      }
      const w = isCurrentWave ? latest : buildWave(pivs[i - 2], pivs[i - 1], pivs[i], false, endScanIdx);
      if (w && w.completed1414) {
        lastCompleted1414 = w;
        lastCompletedMeta = { tracking: isCurrentWave, stoppedAt };
        break;
      }
    }

    latest.lastCompleted1414 = lastCompleted1414 ? {
      side: lastCompleted1414.side,
      pattern: lastCompleted1414.pattern,
      A: lastCompleted1414.A.price, B: lastCompleted1414.B.price, C: lastCompleted1414.C.price,
      tA: lastCompleted1414.A.t || 0, tB: lastCompleted1414.B.t || 0, tC: lastCompleted1414.C.t || 0,
      ext085: lastCompleted1414.ext085,
      ext1: lastCompleted1414.ext1,
      ext1272: lastCompleted1414.ext1272,
      ext1414: lastCompleted1414.ext1414,
      ext1886: lastCompleted1414.ext1886,
      ext2618: lastCompleted1414.ext2618,
      hit1414T: lastCompleted1414.hit1414T || 0,
      hit1886T: lastCompleted1414.hit1886T || 0,
      hit2618T: lastCompleted1414.hit2618T || 0,
      hitTimes: { ...(lastCompleted1414.hitTimes || {}) },
      tracking: !!lastCompletedMeta?.tracking,
      stoppedAt: lastCompletedMeta?.stoppedAt || 0,
      key: `${lastCompleted1414.side}|${lastCompleted1414.A.t}|${lastCompleted1414.B.t}|${lastCompleted1414.C.t}`
    } : null;
    return latest;
  }

  function detectSwingFibExt(arr, bars = 50, sym = '', tfKey = '') {
    const nBars = Math.max(15, Math.min(300, Math.floor(Number(bars) || 50)));
    const pLen = _getPivotLenForTf(tfKey || state.tf, state.cfg?.swingLen || 5);
    return detectH1FibExtension(arr, pLen, sym, tfKey || state.tf, { maxBars: nBars, pivotLen: pLen });
  }

  function buildBtcFibExtSignalsForSym(sym, limit = 100) {
    const h1 = state.candles[keyOf(sym, '1h')] || [];
    const m15 = state.candles[keyOf(sym, '15m')] || [];
    const h4Btc = state.candles[keyOf(sym, '4h')] || [];
    const getBtcH4BiasAt = (ts) => {
      if (h4Btc.length < 30) return 'flat';
      let idx = -1;
      for (let k = h4Btc.length - 1; k >= 0; k--) {
        if (h4Btc[k].t <= ts) { idx = k; break; }
      }
      if (idx < 25) return 'flat';
      const sub = h4Btc.slice(Math.max(0, idx - 60), idx + 1);
      const e20 = calcEMA(sub, 20);
      const e50 = calcEMA(sub, 50);
      const n = sub.length - 1;
      if (e20[n] != null && e50[n] != null) {
        if (e20[n] > e50[n] && sub[n].c >= e50[n] * 0.998) return 'up';
        if (e20[n] < e50[n] && sub[n].c <= e50[n] * 1.002) return 'dn';
      }
      return 'flat';
    };
    const swingLen = state.cfg?.swingLen || 5;
    if (h1.length < Math.max(55, swingLen * 3) || m15.length < 30) return [];
    const dec = symMeta(sym).dec || 2;
    const atr1h = calcATR(h1, 14);
    const ema50h1 = calcEMA(h1, 50);
    const atr15 = calcATR(m15, 14);
    const pivs = _getSmcTaggedPivots(h1, swingLen);
    if (pivs.length < 3) return [];
    const confirmedPivs = pivs.filter(p => (p.idx + swingLen) < h1.length);
    if (confirmedPivs.length < 3) return [];
    const st15 = typeof detectStructure === 'function' ? detectStructure(m15, 5) : { events: [] };
    const structByBar = new Map();
    for (const e of (st15.events || [])) {
      if (!structByBar.has(e.breakIdx)) structByBar.set(e.breakIdx, []);
      structByBar.get(e.breakIdx).push(e);
    }
    // V119: Swing OB chuẩn LuxAlgo (structLen=5, KHÔNG dùng IOB) dùng để đặt SL
    const atr200m15 = calcATR(m15, Math.min(200, Math.max(14, Math.floor(m15.length / 2))));
    const allSwingObs = [];
    const _seenSwOb = new Set();
    for (const e of (st15.events || [])) {
      const bIdx = e.breakIdx, pIdx = e.pivotIdx;
      if (bIdx == null || pIdx == null || bIdx <= pIdx || bIdx >= m15.length) continue;
      const isBull = e.dir === 'bull' || e.side === 'bull' || (e.kind && e.kind.includes('bull')) || e.type?.includes('Bull');
      const dir = isBull ? 'bull' : 'bear';
      let obIdx = pIdx;
      let extreme = dir === 'bull' ? Infinity : -Infinity;
      for (let i = Math.max(0, pIdx); i < bIdx; i++) {
        const bar = m15[i];
        const aBar = atr200m15[i] || (bar.c * 0.004);
        const isHighVol = (bar.h - bar.l) >= (2 * aBar);
        const parsedH = isHighVol ? bar.l : bar.h;
        const parsedL = isHighVol ? bar.h : bar.l;
        if (dir === 'bull' && parsedL < extreme) { extreme = parsedL; obIdx = i; }
        if (dir === 'bear' && parsedH > extreme) { extreme = parsedH; obIdx = i; }
      }
      if (_seenSwOb.has(obIdx)) continue;
      _seenSwOb.add(obIdx);
      const obBar = m15[obIdx];
      allSwingObs.push({ type: dir, idx: obIdx, top: obBar.h, bot: obBar.l, mid: (obBar.h + obBar.l) / 2, bornIdx: bIdx, obT: obBar.t });
    }

    const findH1IdxAt = (ts) => {
      for (let k = h1.length - 1; k >= 0; k--) {
        if (h1[k].t <= ts) return k;
      }
      return -1;
    };

    const out = [];
    const usedWaveKeys = new Set();
    const usedObKeys = new Set(); // V118: chỉ tính lệnh đầu tiên chạm/gần mỗi OB
    const usedEntryKeys = new Set();
    let lastLongLockCpos = -1;  // V117: chỉ khóa cùng chiều sau TP3/HH (cho phép vào lệnh ngược chiều nếu hợp lệ)
    let lastShortLockCpos = -1; // V117: chỉ khóa cùng chiều sau TP3/LL
    let heldPending = null;

    for (let cPos = 2; cPos < confirmedPivs.length; cPos++) {
      const pick = _pickSmc3PointAt(confirmedPivs, cPos, false); // V112: chỉ nhận swing chuẩn SMC
      if (!pick) continue;
      const { side, pattern, A, B, C } = pick;
      const waveKey = `${B.t}_${C.t}`;
      if (usedWaveKeys.has(waveKey)) continue;

      const isLong = side === 'long';
      const leg = Math.abs(B.price - A.price);
      if (leg <= 0) continue;
      const aVal = atr1h[C.idx] || (C.price * 0.004);
      const buf = Math.max(aVal * 0.25, C.price * 0.0008);
      const tp1 = +(isLong ? (C.price + leg * 1.272) : (C.price - leg * 1.272)).toFixed(dec);
      const tp2 = +(isLong ? (C.price + leg * 1.886) : (C.price - leg * 1.886)).toFixed(dec);
      const tp3 = +(isLong ? (C.price + leg * 2.618) : (C.price - leg * 2.618)).toFixed(dec);
      let sl = +(isLong ? (Math.min(C.price, A.price) - buf) : (Math.max(C.price, A.price) + buf)).toFixed(dec);

      const confIdx = C.idx + swingLen;
      if (confIdx >= h1.length) continue;
      // V117: Không giữ lệnh chặn ngược chiều — chỉ khóa CÙNG CHIỀU sau khi đạt TP3 và chưa đủ 2 swing xác nhận sau HH/LL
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

      // V109: Dò Swing OB M15 từ 2 swing trước (từ điểm A của sóng A->B->C, kể cả OB ở chân sóng A->B)
      // Khi giá về tạo HL (BUY) / LH (SELL) chạm biên OB đó -> vào lệnh ngay phía trên OB (BUY) / dưới OB (SELL)
      const obPool = [];
      let activeOb = null;
      let entry = null, entryIdx = -1, entryTag = '';
      const scanStart = Math.max(5, mA >= 0 ? mA : (mB >= 0 ? mB : (mC + 1)));
      const scanEnd = Math.min(m15.length, mConf + 192);
      const triggerFrom = Math.max(scanStart + 1, mB >= 0 ? mB : mC);

      for (let k = scanStart; k < scanEnd; k++) {
        const cur = m15[k];
        const atr = atr15[k] || (cur.c * 0.004);
        if ((isLong && cur.l <= sl) || (!isLong && cur.h >= sl)) break;

        // Phát hiện Swing OB M15 (nến ngược chiều gần nhất trong 1-3 nến trước xung lực >= 0.9 ATR15)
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
              const obj = { top: ob.h, bot: ob.l, mid: (ob.h + ob.l) / 2, bornIdx: k, obT: ob.t };
              obPool.push(obj);
              activeOb = obj;
              if (obPool.length > 6) obPool.shift();
            }
          }
        }

        // Loại bỏ OB đã bị đóng nến xuyên thủng
        for (let p = obPool.length - 1; p >= 0; p--) {
          const z = obPool[p];
          if (k <= z.bornIdx) continue;
          if ((isLong && cur.c < z.bot) || (!isLong && cur.c > z.top)) {
            obPool.splice(p, 1);
          }
        }
        activeOb = obPool.length ? obPool[obPool.length - 1] : null;
        if (!obPool.length || k < triggerFrom) continue;

        // Kiểm tra chạm/test lại OB cũ (từ 2 swing trước) ngay quanh vùng tạo HL/LH (kể cả trước mConf)
        let matched = null, candEntry = null, candTag = '';
        for (let p = obPool.length - 1; p >= 0; p--) {
          const z = obPool[p];
          if (k <= z.bornIdx) continue;
          if (usedObKeys.has(`${side}_${z.obT}`)) continue;
          if (usedEntryKeys.has(`${side}_${cur.t}`)) continue;
          const hitOb = isLong ? (cur.l <= z.top && cur.c >= z.bot) : (cur.h >= z.bot && cur.c <= z.top);
          const nearOb = isLong
            ? (cur.l > z.top && (cur.l - z.top) <= atr * 0.5 && cur.c > cur.o)
            : (cur.h < z.bot && (z.bot - cur.h) <= atr * 0.5 && cur.c < cur.o);
          if (hitOb) {
            matched = z;
            candEntry = isLong ? z.top : z.bot;
            candTag = k < mConf ? 'M15 OB (2 Swing) tại C' : 'M15 OB (2 Swing) Retest';
            break;
          } else if (nearOb) {
            matched = z;
            candEntry = cur.c;
            candTag = 'M15 Hồi gần OB (≤0.5 ATR)';
            break;
          }
        }
        if (candEntry != null) {
          // V122: Cấm đánh ngược xu hướng H4 (Strict Trend, đồng bộ với XAU)
          const h4BiasNow = getBtcH4BiasAt(cur.t);
          if ((isLong && h4BiasNow === 'dn') || (!isLong && h4BiasNow === 'up')) continue;
          // V119: Đặt SL sau Swing OB chuẩn LuxAlgo gần nhất còn hiệu lực (close-only, KHÔNG dùng IOB)
          const liveSw = allSwingObs.filter(so => {
            if (so.type !== (isLong ? 'bull' : 'bear')) return false;
            if (so.bornIdx >= k) return false;
            for (let j = so.bornIdx + 1; j < k; j++) {
              if (isLong ? (m15[j].c < so.bot) : (m15[j].c > so.top)) return false;
            }
            return isLong ? (so.bot < candEntry) : (so.top > candEntry);
          });
          if (!liveSw.length) continue;
          const sw = liveSw[liveSw.length - 1];
          const candSl = +(isLong ? (sw.bot - atr * 0.3) : (sw.top + atr * 0.3)).toFixed(dec);
          const validGeom = isLong ? (candEntry > candSl && candEntry < tp1) : (candEntry < candSl && candEntry > tp1);
          if (!validGeom) continue;
          // V109: Không chặn H1 EMA50 ngay tại cú chạm OB (khi tạo HL/LH giá thường nằm dưới/trên EMA50)
          entry = +candEntry.toFixed(dec);
          sl = candSl;
          entryIdx = k;
          entryTag = `${candTag} · SL Swing OB`;
          activeOb = matched;
          break;
        }
      }

      if (entry == null) {
        // Chỉ giữ pending nếu đang trong cửa sổ 10 nến H1 sau C xác nhận và thuận H1 EMA50
        const hiNow = findH1IdxAt(m15[m15.length - 1].t);
        const within10 = (h1.length - 1 - confIdx) <= 48;
        const emaOkNow = hiNow >= 0 && ema50h1[hiNow] != null && (isLong ? (h1[hiNow].c > ema50h1[hiNow]) : (h1[hiNow].c < ema50h1[hiNow]));
        if (activeOb && within10 && emaOkNow) {
          const pEntry = +(isLong ? activeOb.top : activeOb.bot).toFixed(dec);
          const validP = isLong ? (pEntry > sl && pEntry < tp1) : (pEntry < sl && pEntry > tp1);
          if (validP) {
            const risk = Math.max(1e-6, Math.abs(pEntry - sl));
            heldPending = {
              id: `fibext_${sym}_${C.t}`,
              sym, tf: '15m', setup: 'fib_ext', atrTf: '1h',
              side, entry: pEntry, sl, tp1, tp2, tp3,
              hitTp1: false, hitTp2: false, hitTp3: false, beMoved: false, tpReachedPct: 0,
              tpLabel: 'Ext 1.272 / 1.886 / 2.618',
              entryTrigger: `${pattern} (${A.tag}→${B.tag}→${C.tag}) · H1 EMA50 · Chờ OB (48H)`,
              ictTag: 'BTC EMA50+Ext',
              srcSetupLbl: 'Fibonacci',
              rr: +(Math.abs(tp1 - pEntry) / risk).toFixed(2),
              rr1: +(Math.abs(tp1 - pEntry) / risk).toFixed(2),
              rr2: +(Math.abs(tp2 - pEntry) / risk).toFixed(2),
              rr3: +(Math.abs(tp3 - pEntry) / risk).toFixed(2),
              status: 'pending',
              session: getSessionNameUtc7(h1[confIdx].t),
              grade: (pattern === 'LH–LL–LH' || pattern === 'HL–HH–HL' || pattern === 'HH–HL–LH' || pattern === 'LL–LH–HL') ? 'A+' : 'A',
              time: h1[confIdx].t, closeTime: null, closePrice: null, closeReason: 'Giữ 48H · Chờ OB / gần sát biên',
              priceDelta: null,
              source: 'Binance BTCUSDT'
            };
          }
        }
        continue;
      }

      const risk = Math.max(1e-6, Math.abs(entry - sl));
      let status = 'open', closeTime = null, closePrice = null, closeReason = 'Đang mở';
      let hitTp1 = false, hitTp2 = false, hitTp3 = false;
      const endJ = Math.min(m15.length, entryIdx + 384);
      for (let j = entryIdx + 1; j < endJ; j++) {
        const bar = m15[j];
        if (isLong) {
          if (!hitTp1 && bar.l <= sl) { status = 'loss'; closePrice = sl; closeTime = bar.t; closeReason = 'Chạm SL (dưới Swing OB)'; break; }
          if (!hitTp1 && bar.h >= tp1) { status = 'win'; hitTp1 = true; closePrice = tp1; closeTime = bar.t; closeReason = 'Chạm TP1 (Ext 1.272)'; }
          if (hitTp1 && !hitTp2 && bar.h >= tp2) hitTp2 = true;
          if (hitTp2 && !hitTp3 && bar.h >= tp3) { hitTp3 = true; break; }
          if (hitTp1 && bar.l <= sl) break;
        } else {
          if (!hitTp1 && bar.h >= sl) { status = 'loss'; closePrice = sl; closeTime = bar.t; closeReason = 'Chạm SL (trên Swing OB)'; break; }
          if (!hitTp1 && bar.l <= tp1) { status = 'win'; hitTp1 = true; closePrice = tp1; closeTime = bar.t; closeReason = 'Chạm TP1 (Ext 1.272)'; }
          if (hitTp1 && !hitTp2 && bar.l <= tp2) hitTp2 = true;
          if (hitTp2 && !hitTp3 && bar.l <= tp3) { hitTp3 = true; break; }
          if (hitTp1 && bar.h >= sl) break;
        }
      }
      if (status === 'open' && (entryIdx + 384) <= m15.length) {
        const ex = m15[endJ - 1];
        closePrice = ex.c; closeTime = ex.t;
        const dp = isLong ? (closePrice - entry) : (entry - closePrice);
        status = dp >= 0 ? 'win' : 'loss';
        closeReason = 'Quá hạn 4 ngày';
      }
      const priceDelta = closePrice != null ? +(isLong ? (closePrice - entry) : (entry - closePrice)).toFixed(dec) : null;
      out.push({
        id: `fibext_${sym}_${C.t}`,
        sym, tf: '15m', setup: 'fib_ext', atrTf: '1h',
        side, entry, sl, tp1, tp2, tp3,
        hitTp1, hitTp2, hitTp3, beMoved: false,
        tpReachedPct: hitTp3 ? 100 : (hitTp2 ? 67 : (hitTp1 ? 33 : 0)),
        tpLabel: 'Ext 1.272 / 1.886 / 2.618',
        entryTrigger: `${pattern} (${A.tag}→${B.tag}→${C.tag}) · H1 EMA50 · ${entryTag}`,
        ictTag: 'BTC EMA50+Ext',
        srcSetupLbl: 'Fibonacci',
        rr: +(Math.abs(tp1 - entry) / risk).toFixed(2),
        rr1: +(Math.abs(tp1 - entry) / risk).toFixed(2),
        rr2: +(Math.abs(tp2 - entry) / risk).toFixed(2),
        rr3: +(Math.abs(tp3 - entry) / risk).toFixed(2),
        status,
        session: getSessionNameUtc7(m15[entryIdx].t),
        grade: (pattern === 'LH–LL–LH' || pattern === 'HL–HH–HL' || pattern === 'HH–HL–LH' || pattern === 'LL–LH–HL') ? 'A+' : 'A',
        time: m15[entryIdx].t, closeTime, closePrice, closeReason,
        priceDelta,
        source: 'Binance BTCUSDT'
      });
      usedWaveKeys.add(waveKey);
      if (activeOb && activeOb.obT != null) usedObKeys.add(`${side}_${activeOb.obT}`);
      usedEntryKeys.add(`${side}_${m15[entryIdx].t}`);
      heldPending = null;
      // V117: Sau khi đạt TP3, chỉ khóa CÙNG CHIỀU cho đến khi có thêm 2 swing sau HH/LL (chiều ngược lại vẫn vào bình thường)
      if (hitTp3) {
        const wantTag = isLong ? 'HH' : 'LL';
        let extPos = -1;
        for (let p = cPos + 1; p < confirmedPivs.length; p++) {
          if (confirmedPivs[p].tag === wantTag) { extPos = p; break; }
        }
        const nextAllowed = extPos >= 0 ? (extPos + 3) : (confirmedPivs.length + 1);
        if (isLong) lastLongLockCpos = Math.max(lastLongLockCpos, nextAllowed);
        else lastShortLockCpos = Math.max(lastShortLockCpos, nextAllowed);
      }
    }

    if (!out.some(x => x.status === 'open') && heldPending) {
      out.push(heldPending);
    }
    return out.sort((a, b) => (b.time || 0) - (a.time || 0)).slice(0, limit);
  }

  // V11.4: Engine thống nhất Fibonacci Extension cho M15 / H1 / H4:
  // - Pivot 5 nến, râu kéo SWING & giá đóng cửa xác nhận HH/HL/LL/LH
  // - Giữ sóng Fibonacci sau HH/LL mới cho tới khi đủ 2 đỉnh/đáy xác nhận (holdUntilIdx)
  // - Lệnh chờ Limit tại 0.705 (đo sóng B->C), cho phép khớp trong vùng 0.618-0.705
  // - SL = Fib Retracement 0.79 (kéo A->B); TP1/TP2/TP3 = Ext 0.85 / 1.272 / 1.886
  // - Đồng bộ 1-1 với sóng đang kẻ trên biểu đồ & cắt sớm/huỷ lệnh cũ khi có setup mới phía sau
  // V11.6: Helper xác định hướng cấu trúc H4 (EMA20/50 + phá đỉnh/đáy gần nhất) áp dụng cho M15, H1, H4
  function getFibHtfBiasAt(sym, tfKey, tsMs) {
    const checkTf = (k, barMs) => {
      const raw = state.candles[keyOf(sym, k)] || [];
      if (!raw || raw.length < 30) return 'neutral';
      let hi = -1;
      for (let i = raw.length - 1; i >= 0; i--) {
        if ((raw[i].t + barMs) <= tsMs) { hi = i; break; }
      }
      if (hi < 25) return 'neutral';
      const sub = raw.slice(Math.max(0, hi - 80), hi + 1);
      const e20 = calcEMA(sub, 20), e50 = calcEMA(sub, 50), n = sub.length - 1;
      if (e20[n] == null || e50[n] == null) return 'neutral';
      // Ưu tiên cấu trúc CHoCH/BOS trên các pivot gần nhất
      const pv = (typeof _getSmcCloseConfirmedPivotsM15 === 'function' ? _getSmcCloseConfirmedPivotsM15(sub, 4) : []);
      if (pv.length >= 2) {
        const lastH = [...pv].reverse().find(p => p.kind === 'H');
        const lastL = [...pv].reverse().find(p => p.kind === 'L');
        const curC = sub[n].c;
        if (lastH && curC > lastH.price && e20[n] >= e50[n] * 0.999) return 'long';
        if (lastL && curC < lastL.price && e20[n] <= e50[n] * 1.001) return 'short';
      }
      if (e20[n] > e50[n]) return 'long';
      if (e20[n] < e50[n]) return 'short';
      return 'neutral';
    };
    // V12.6: H1/H4 tự lấy bias từ chính timeframe của nó.
    // Chỉ M15 mới dùng H4 rồi H1 làm bối cảnh; H4 không được phủ quyết cấu trúc H1.
    if (tfKey === '1h') return checkTf('1h', 3600000);
    if (tfKey === '4h') return checkTf('4h', 14400000);
    const b4 = checkTf('4h', 14400000);
    if (b4 !== 'neutral') return b4;
    if (tfKey === '15m') return checkTf('1h', 3600000);
    return 'neutral';
  }

  // V11.6: Khử trùng sóng Fib Ext giữa các khung (H4 > H1 > M15) — tính CẢ lệnh đã đóng lẫn đang mở/chờ
  function dedupCrossTfFibExt(list) {
    const rank = (tf) => tf === '4h' ? 3 : (tf === '1h' ? 2 : 1);
    const items = (list || []).filter(Boolean).slice();
    items.sort((a, b) => rank(b.tf) - rank(a.tf) || (b.time || 0) - (a.time || 0));
    const kept = [];
    const maxWaveGapMs = 7 * 24 * 3600 * 1000;
    for (const cand of items) {
      const slTol = Math.max(12, (cand.entry || 0) * 0.003);
      const enTol = Math.max(10, (cand.entry || 0) * 0.0025);
      const dup = kept.some(k =>
        k.side === cand.side &&
        Math.abs((k.signalTime || k.time || 0) - (cand.signalTime || cand.time || 0)) <= maxWaveGapMs &&
        (Math.abs((k.sl || 0) - (cand.sl || 0)) <= slTol || Math.abs((k.entry || 0) - (cand.entry || 0)) <= enTol)
      );
      if (!dup) kept.push(cand);
    }
    capPullbackTpAgainstHtfPending(kept, 2);
    return kept.sort((a, b) => (b.time || 0) - (a.time || 0));
  }

  // V11.8: Nếu khung lớn (H1/H4) có lệnh chờ ngược chiều, chặn TP sóng hồi M15 không vượt qua Entry lệnh chờ khung lớn
  // V12.0: Xác nhận CHoCH/BOS/MSS đảo chiều bằng giá đóng cửa phá qua mốc cấu trúc B (giữ lệnh sớm M15 hồi tăng/hồi giảm)
  function hasChochBosMssReversal(arr, startIdx, isLong, breakLevel) {
    if (!Array.isArray(arr) || !Number.isFinite(breakLevel)) return false;
    const s = Math.max(0, Math.floor(startIdx || 0));
    for (let i = s; i < arr.length; i++) {
      const c = Number(arr[i]?.c);
      if (!Number.isFinite(c)) continue;
      if (isLong ? (c > breakLevel) : (c < breakLevel)) return true;
    }
    return false;
  }

  function capPullbackTpAgainstHtfPending(list, dec = 2) {
    const items = (list || []).filter(Boolean);
    const htfPending = items.filter(x => (x.tf === '1h' || x.tf === '4h') && x.status === 'pending' && Number.isFinite(x.entry));
    if (!htfPending.length) return items;
    for (const s of items) {
      if (s.tf !== '15m' || !s.isCounterTrend) continue;
      if (!Number.isFinite(s.entry) || !Number.isFinite(s.sl)) continue;
      const isLong = s.side === 'long';
      const blockers = htfPending
        .filter(h => h.side !== s.side && (isLong ? (h.entry > s.entry) : (h.entry < s.entry)))
        .map(h => ({ entry: h.entry, tf: h.tf }));
      if (!blockers.length) continue;
      blockers.sort((a, b) => isLong ? (a.entry - b.entry) : (b.entry - a.entry));
      const cap = +blockers[0].entry.toFixed(dec);
      const capTf = blockers[0].tf === '4h' ? 'H4' : 'H1';
      let changed = false;
      if (Number.isFinite(s.tp1) && (isLong ? s.tp1 > cap : s.tp1 < cap)) { s.tp1 = cap; changed = true; }
      if (Number.isFinite(s.tp2) && (isLong ? s.tp2 > cap : s.tp2 < cap)) { s.tp2 = cap; changed = true; }
      if (Number.isFinite(s.tp3) && (isLong ? s.tp3 > cap : s.tp3 < cap)) { s.tp3 = cap; changed = true; }
      if (changed) {
        const slDist = Math.abs(s.entry - s.sl);
        s.rr = slDist > 0 ? +(Math.abs(s.tp1 - s.entry) / slDist).toFixed(2) : s.rr;
        s.tpCappedByHtfPending = cap;
        s.tpCappedByTf = capTf;
        if (s.entryTrigger && !s.entryTrigger.includes('TP chặn lệnh chờ')) {
          s.entryTrigger += ` · TP chặn lệnh chờ ${capTf} ${cap}`;
        }
      }
    }
    return items;
  }

  function buildFibExtForTfSignals(sym, tfKey = '15m', tfLbl = 'M15', limit = 100) {
    if (sym === 'BTCUSDT') return [];
    if (sym === 'PAXGUSDT' && !isXauSourceUnified()) return [];
    const rawArr = state.candles[keyOf(sym, tfKey)] || [];
    const arr = (typeof getClosedCandlesStrict === 'function' ? getClosedCandlesStrict(rawArr, tfKey).candles : rawArr);
    const swingLen = 5;
    if (arr.length < Math.max(30, swingLen * 4)) return [];
    const dec = symMeta(sym).dec || 2;
    const atrArr = calcATR(arr, 14);
    const pivs = (typeof _getSmcCloseConfirmedPivotsM15 === 'function' ? _getSmcCloseConfirmedPivotsM15(arr, swingLen) : _getSmcTaggedPivots(arr, swingLen));
    if (pivs.length < 3) return [];

    // V12.5 PATCH: hướng BUY/SELL phải đồng thuận với BOS/CHoCH mới nhất của chính timeframe.
    // Giữ nguyên toàn bộ Swing State, Pivot, HH/HL/LH/LL và vị trí đánh dấu Swing.
    // allEvents được dùng để kiểm tra cả tín hiệu lịch sử, không chỉ 14 event đang hiển thị.
    const tfStructure = (typeof detectStructure === 'function')
      ? detectStructure(arr, swingLen, { symbol: sym, timeframe: tfKey, level: 'MAJOR' })
      : { allEvents: [], events: [] };
    const tfStructureEvents = (tfStructure.allEvents || tfStructure.events || [])
      .filter(e => e && (e.type === 'bos' || e.type === 'choch') && (e.dir === 'up' || e.dir === 'dn'));
    const latestBosChochAt = (barIdx) => {
      let latest = null;
      for (const e of tfStructureEvents) {
        if (e.breakIdx == null || e.breakIdx > barIdx) continue;
        if (!latest || e.breakIdx > latest.breakIdx ||
            (e.breakIdx === latest.breakIdx && (e.confirmedAt || 0) > (latest.confirmedAt || 0))) latest = e;
      }
      return latest;
    };
    const conflictsWithLatestBosChoch = (isLong, barIdx) => {
      const ev = latestBosChochAt(barIdx);
      return Boolean(ev && ev.dir !== (isLong ? 'up' : 'dn'));
    };

    const confirmedPivs = pivs.filter(p => (p.idx + swingLen) < arr.length);
    const maxScanBars = tfKey === '15m' ? 32 : (tfKey === '1h' ? 24 : 18);
    const out = [];
    const usedCTs = new Set();
    let holdUntilIdx = -1, lockCIdx = -1, lockSl = null, lockSide = null;

    const calcOteBC = (B, C) => {
      const bc = C.price - B.price;
      const z618 = B.price + bc * 0.618;
      const z705 = B.price + bc * 0.705;
      return { z618, z705, lo: Math.min(z618, z705), hi: Math.max(z618, z705) };
    };

    const evalOutcomeFromFill = (isLong, entry, sl, tp1, tp2, tp3, filledIdx, filledThenSlSameBar) => {
      if (filledThenSlSameBar) {
        return {
          status: 'loss', hitTp1: false, hitTp2: false, hitTp3: false, slHitAfterTp1: false,
          closePrice: sl, closeTime: arr[filledIdx]?.t || null,
          closeReason: 'AMBIGUOUS_BAR (chạm Entry rồi SL cùng nến)',
          priceDelta: +((isLong ? sl - entry : entry - sl)).toFixed(dec),
          realizedR: -1.05
        };
      }
      let status = 'open', hitTp1 = false, hitTp2 = false, hitTp3 = false, slHitAfterTp1 = false;
      let closePrice = null, closeTime = null, closeReason = '';
      for (let j = filledIdx + 1; j < arr.length; j++) {
        const b = arr[j];
        const hitSlBar = isLong ? (b.l <= sl) : (b.h >= sl);
        const h1Bar = isLong ? (b.h >= tp1) : (b.l <= tp1);
        const h2Bar = isLong ? (b.h >= tp2) : (b.l <= tp2);
        const h3Bar = isLong ? (b.h >= tp3) : (b.l <= tp3);
        if (hitSlBar && (h1Bar || h2Bar || h3Bar) && !hitTp1) {
          status = 'loss'; closePrice = sl; closeTime = b.t; closeReason = 'AMBIGUOUS_BAR (ưu tiên SL)'; break;
        }
        if (!hitTp1 && hitSlBar) {
          status = 'loss'; closePrice = sl; closeTime = b.t; closeReason = 'Chạm SL (sau A)'; break;
        }
        // V11.6 Audit: nếu giá chạm SL SAU khi đã đạt TP1 thì DỪNG ngay, không cộng tiếp TP2/TP3 phía sau
        if (hitTp1 && hitSlBar) {
          slHitAfterTp1 = true;
          break;
        }
        if (h1Bar) hitTp1 = true;
        if (h2Bar) hitTp2 = true;
        if (h3Bar) hitTp3 = true;
        if (hitTp1 && status === 'open') {
          status = 'win'; closePrice = tp1; closeTime = b.t; closeReason = 'Chạm TP1 (Ext 0.85)';
        }
      }
      const slDist = Math.abs(entry - sl);
      const priceDelta = closePrice != null ? +((isLong ? closePrice - entry : entry - closePrice)).toFixed(dec) : null;
      const realizedR = (status === 'loss')
        ? -1.05
        : (status === 'win' && slDist > 0 ? +(Math.abs(tp1 - entry) / slDist - 0.05).toFixed(2) : null);
      return { status, hitTp1, hitTp2, hitTp3, slHitAfterTp1, closePrice, closeTime, closeReason, priceDelta, realizedR };
    };

    const makeOrderFromWave = (A, B, C, isLong, pattern, extTypeTxt, confIdx) => {
      // V12.8: OB goc la nen cuoi cung nguoc mau; nen ke tiep phai dong cua khac mau moi xac nhan.
      // BUY: nen goc giam + nen xac nhan tang. SELL: nen goc tang + nen xac nhan giam.
      const obIdx = Math.max(1, confIdx);
      const confirmIdx = obIdx + 1;
      if (confirmIdx >= arr.length) return null;
      const ob = arr[obIdx], confirm = arr[confirmIdx];
      if (!ob || !confirm || ![ob.o,ob.h,ob.l,ob.c,confirm.o,confirm.h,confirm.l,confirm.c].every(Number.isFinite)) return null;
      const obBear = ob.c < ob.o, obBull = ob.c > ob.o;
      const cfBull = confirm.c > confirm.o, cfBear = confirm.c < confirm.o;
      if (isLong ? !(obBear && cfBull) : !(obBull && cfBear)) return null;
      // Entry 30% do tu mep OB gan gia hien tai: BUY tinh tu dinh, SELL tinh tu day.
      const obRange = ob.h - ob.l;
      if (!(obRange > 0)) return null;
      const entry = +(isLong ? (ob.h - obRange * 0.30) : (ob.l + obRange * 0.30)).toFixed(dec);
      const aVal = atrArr[obIdx] || (ob.c * 0.002);
      const buf = Math.max(aVal * 0.10, ob.c * 0.00015);
      const sl = +(isLong ? (ob.l - buf) : (ob.h + buf)).toFixed(dec);
      const leg = Math.abs(B.price - A.price);
      if (!(leg > 0)) return null;
      const tp1 = +(isLong ? (entry + leg * 0.85) : (entry - leg * 0.85)).toFixed(dec);
      const tp2 = +(isLong ? (entry + leg * 1.272) : (entry - leg * 1.272)).toFixed(dec);
      const tp3 = +(isLong ? (entry + leg * 1.886) : (entry - leg * 1.886)).toFixed(dec);
      const slDist = Math.abs(entry - sl), tp1Dist = Math.abs(tp1 - entry);
      if (!(slDist > 0 && tp1Dist > 0)) return null;
      if ((isLong && !(sl < entry && entry < tp1)) || (!isLong && !(sl > entry && entry > tp1))) return null;
      // Tin hieu duoc tao ngay khi nen xac nhan OB dong; lenh limit tai Entry 30% se o trang thai pending neu chua duoc cham.
      const filledIdx = -1;
      const rejectionIdx = confirmIdx;
      const cancelReason = '';
      const isExpired = false;
      const suggestedLotScale = Math.min(1, +(20 / Math.max(1, slDist)).toFixed(2));
      return {
        entry, sl, tp1, tp2, tp3, slDist, tp1Dist,
        ote: { lo: ob.l, hi: ob.h, z618: ob.l, z786: ob.h },
        obIdx, confirmIdx, filledIdx, rejectionIdx,
        rejectionTime: confirm.t || null, filledThenSlSameBar: false,
        cancelReason, isExpired, suggestedLotScale, extTypeTxt, pattern,
        isLong, A, B, C, confIdx
      };
    };

    for (let cPos = 1; cPos < confirmedPivs.length; cPos++) {
      let side = null, pattern = '', A = null, B = null, C = null;
      const pCur = confirmedPivs[cPos];
      // Sóng tăng (BUY): A = LL, B = HH -> kẻ từ A (LL) lên B (HH), nến rejection trong vùng Fib 0.618–0.786, SL sau A
      if (pCur.tag === 'HH' && cPos >= 1) {
        let aLL = null;
        for (let q = cPos - 1; q >= Math.max(0, cPos - 4); q--) {
          if (confirmedPivs[q].tag === 'LL' && confirmedPivs[q].price < pCur.price) { aLL = confirmedPivs[q]; break; }
        }
        if (aLL) {
          side = 'long'; A = aLL; B = pCur; C = pCur;
          pattern = 'LL–HH';
        }
      }
      // Sóng giảm (SELL): khi giá tạo HH -> HL -> LH -> LL, đo từ HH (A) đến LL đầu tiên sau LH (B), kẻ từ LL về HH
      if (!A && pCur.tag === 'LL' && cPos >= 3) {
        let lhIdx = -1, hlIdx = -1, hhIdx = -1;
        for (let q = cPos - 1; q >= Math.max(0, cPos - 6); q--) {
          if (lhIdx < 0 && confirmedPivs[q].tag === 'LH') { lhIdx = q; continue; }
          if (lhIdx >= 0 && hlIdx < 0 && confirmedPivs[q].tag === 'HL') { hlIdx = q; continue; }
          if (hlIdx >= 0 && confirmedPivs[q].tag === 'HH') { hhIdx = q; break; }
        }
        if (hhIdx >= 0 && confirmedPivs[hhIdx].price > pCur.price) {
          side = 'short'; A = confirmedPivs[hhIdx]; B = pCur; C = pCur;
          pattern = 'HH–HL–LH–LL';
        }
      }
      if (!A || !B || !C) continue;
      const pick = { side, pattern, A, B, C, extType: side === 'long' ? `BUY · Fib 0.618–0.786 Rejection (${pattern})` : `SELL · Fib 0.618–0.786 Rejection (${pattern})` };
      const cConf = C.idx + swingLen;
      if (cConf >= arr.length) continue;
      // Chặn BUY khi BOS/CHoCH gần nhất của timeframe là giảm; chặn SELL khi là tăng.
      if (conflictsWithLatestBosChoch(side === 'long', cConf)) continue;
      // V11.9: Mở toàn bộ cơ chế cho M15 — không khoá sóng holdUntilIdx, M15 đi theo toàn bộ sóng chỉ báo
      if (tfKey !== '15m' && holdUntilIdx >= 0 && lockSl != null) {
        let broken = false;
        for (let h = Math.max(lockCIdx + 1, 0); h <= cConf; h++) {
          if (lockSide === 'long' ? (arr[h].c <= lockSl) : (arr[h].c >= lockSl)) { broken = true; break; }
        }
        if (!broken && cConf <= holdUntilIdx) continue;
      }
      if (usedCTs.has(C.t)) continue;
      // V196: Đã bỏ lọc giờ chết

      const isLong = (side === 'long');
      const aVal = atrArr[C.idx] || (C.price * 0.002);
      if (Math.abs(B.price - A.price) < aVal * 0.8) continue;

      // V12.6: H1/H4 được xác nhận bởi BOS/CHoCH cùng khung (đã kiểm tra ở trên).
      // Chỉ M15 mới gắn nhãn hồi theo bias HTF; không dùng bias H4 để loại tín hiệu H1.
      const htfBias = getFibHtfBiasAt(sym, tfKey, arr[cConf].t);
      const isCounterTrend = (tfKey === '15m' && htfBias !== 'neutral' &&
        ((isLong && htfBias === 'short') || (!isLong && htfBias === 'long')));
      const pullbackLabel = isCounterTrend ? (isLong ? 'Hồi tăng' : 'Hồi giảm') : '';

      const extTypeTxt = pick.extType || (isLong ? `BUY · Bullish Ext (${pattern})` : `SELL · Bearish Ext (${pattern})`);
      const m = makeOrderFromWave(A, B, C, isLong, pattern, extTypeTxt, cConf);
      if (!m) continue;

      const id = `fib${tfKey}_${sym}_${C.t}`;
      if (m.cancelReason) {
        out.push({
          id, sym, tf: tfKey, setup: tfKey === '15m' ? 'fib_ext_m15' : `fib_ext_${tfKey}`, atrTf: tfKey,
          side: isLong ? 'long' : 'short', pattern, status: 'cancelled',
          time: arr[cConf].t, signalTime: C.t,
          entry: m.entry, sl: m.sl, tp1: m.tp1, tp2: m.tp2, tp3: m.tp3,
          closeTime: arr[Math.min(arr.length - 1, cConf + 1)]?.t || arr[cConf].t,
          closeReason: `Huỷ trước khi khớp: ${m.cancelReason}`,
          entryTrigger: `${extTypeTxt} · OB 2 nến khác màu · Entry 30%`
        });
        continue;
      }
      usedCTs.add(C.t);
      lockCIdx = C.idx; lockSl = m.sl; lockSide = isLong ? 'long' : 'short';
      const wantTag = isLong ? 'HH' : 'LL';
      let extPos = -1;
      for (let p = cPos + 1; p < confirmedPivs.length; p++) {
        if (confirmedPivs[p].tag === wantTag) { extPos = p; break; }
      }
      // V12.6: Không dùng arr.length + 10 vì arr tăng theo mỗi lần nạp nến,
      // khiến mốc khóa bị đẩy liên tục và H1/H4 có thể không bao giờ mở khóa.
      // Nếu chưa đủ 2 swing sau breakout, dùng mốc cố định theo dữ liệu hiện tại.
      holdUntilIdx = extPos >= 0
        ? (confirmedPivs.length - 1 < extPos + 2
            ? Math.max(cConf + 10, confirmedPivs[extPos].idx + swingLen)
            : (confirmedPivs[extPos + 2].idx + swingLen))
        : (cConf + 10);

      const rr = +(m.tp1Dist / Math.max(1e-6, m.slDist)).toFixed(2);
      const baseScore = Math.min(96, Math.round(74 + (rr >= 1.5 ? 12 : (rr >= 1.2 ? 7 : 3)) + (tfKey === '4h' ? 8 : (tfKey === '1h' ? 5 : 2))));
      const grade = baseScore >= 88 ? 'A+' : (baseScore >= 80 ? 'A' : 'B');
      const wideSlNote = m.slDist > 60 ? ` · SL rộng (${m.slDist.toFixed(1)} giá, giảm vol x${m.suggestedLotScale})` : '';
      const pbTag = pullbackLabel ? ` · ${pullbackLabel}` : '';
      const trigTxt = `${extTypeTxt}${pbTag} · OB 2 nến khác màu · Entry 30% · SL sau A (HH/LL)${wideSlNote}`;

      if (m.filledIdx < 0) {
        if (m.isExpired) {
          out.push({
            id, sym, tf: tfKey, setup: tfKey === '15m' ? 'fib_ext_m15' : `fib_ext_${tfKey}`, atrTf: tfKey,
            side: isLong ? 'long' : 'short', pattern, status: 'expired',
            time: arr[cConf].t, signalTime: C.t,
            entry: m.entry, sl: m.sl, tp1: m.tp1, tp2: m.tp2, tp3: m.tp3, rr,
            oteLo: +m.ote.lo.toFixed(dec), oteHi: +m.ote.hi.toFixed(dec),
            suggestedLotScale: m.suggestedLotScale, htfBias, isCounterTrend, pullbackLabel,
            grade, intradayScore: baseScore, entryTrigger: trigTxt,
            closeTime: arr[arr.length - 1]?.t || arr[cConf].t,
            closeReason: `Hết hạn: không chạm nến rejection trong vùng Fib 0.618–0.786 trong ${maxScanBars} nến ${tfLbl}`,
            hitTp1: false, hitTp2: false, hitTp3: false
          });
          continue;
        }
        out.push({
          id, sym, tf: tfKey, setup: tfKey === '15m' ? 'fib_ext_m15' : `fib_ext_${tfKey}`, atrTf: tfKey,
          side: isLong ? 'long' : 'short', pattern, status: 'pending',
          time: arr[cConf].t, signalTime: C.t,
          entry: m.entry, sl: m.sl, tp1: m.tp1, tp2: m.tp2, tp3: m.tp3, rr,
          oteLo: +m.ote.lo.toFixed(dec), oteHi: +m.ote.hi.toFixed(dec),
          suggestedLotScale: m.suggestedLotScale, htfBias, isCounterTrend, pullbackLabel, waveRole: isCounterTrend ? 'pullback' : 'trend',
          grade, intradayScore: baseScore,
          ictTag: pullbackLabel ? `Fib Ext ${tfLbl} · ${pullbackLabel}` : `Fib Ext ${tfLbl}`, srcSetupLbl: pullbackLabel ? `Fib ${tfLbl} (${pullbackLabel})` : `Fib ${tfLbl}`,
          entryTrigger: trigTxt,
          tpLabel: 'Ext 0.85 / 1.272 / 1.886',
          hitTp1: false, hitTp2: false, hitTp3: false,
        });
        continue;
      }

      const ev = evalOutcomeFromFill(isLong, m.entry, m.sl, m.tp1, m.tp2, m.tp3, m.filledIdx, m.filledThenSlSameBar);
      out.push({
        id, sym, tf: tfKey, setup: tfKey === '15m' ? 'fib_ext_m15' : `fib_ext_${tfKey}`, atrTf: tfKey,
        side: isLong ? 'long' : 'short', pattern, status: ev.status,
        time: arr[m.filledIdx].t, signalTime: C.t,
        entry: m.entry, sl: m.sl, tp1: m.tp1, tp2: m.tp2, tp3: m.tp3, rr,
        oteLo: +m.ote.lo.toFixed(dec), oteHi: +m.ote.hi.toFixed(dec),
        suggestedLotScale: m.suggestedLotScale, htfBias,
        grade, intradayScore: baseScore,
        ictTag: pullbackLabel ? `Fib Ext ${tfLbl} · ${pullbackLabel}` : `Fib Ext ${tfLbl}`, srcSetupLbl: pullbackLabel ? `Fib ${tfLbl} (${pullbackLabel})` : `Fib ${tfLbl}`,
        entryTrigger: trigTxt,
        tpLabel: 'Ext 0.85 / 1.272 / 1.886',
        hitTp1: ev.hitTp1, hitTp2: ev.hitTp2, hitTp3: ev.hitTp3,
        slHitAfterTp1: ev.slHitAfterTp1,
        closePrice: ev.closePrice, closeTime: ev.closeTime, closeReason: ev.closeReason,
        priceDelta: ev.priceDelta, realizedR: ev.realizedR,
      });
    }

    // Đồng bộ 1-1 sóng đang kẻ trên biểu đồ cho khung này (BẮT BUỘC xét SL/TP/hết hạn)
    if (typeof detectH1FibExtension === 'function') {
      const drawn = detectH1FibExtension(arr, _getPivotLenForTf(tfKey, state.cfg?.swingLen || 5), sym, tfKey);
      // Đối chiếu cả cấu trúc mới nhất tại nến đã đóng, không chỉ tại thời điểm C.
      const drawnDirectionAllowed = Boolean(drawn && drawn.C && !conflictsWithLatestBosChoch(
        drawn.side === 'long', arr.length - 1
      ));
      if (drawn && drawn.C && !drawn.waitingNewWave && !drawn.invalidatedA && drawnDirectionAllowed) {
        for (const ox of out) {
          if (ox.side !== drawn.side && (ox.status === 'pending' || ox.status === 'open')) {
            const lastPxNow = Number(arr[arr.length - 1]?.c ?? drawn.C.price);
            if (ox.status === 'pending') {
              ox.status = 'cancelled'; ox.earlyCut = true; ox.closeTime = drawn.C.t; ox.closePrice = +lastPxNow.toFixed(dec);
              ox.closeReason = `✂️ Huỷ: ngược chỉ báo Fib ${tfLbl} đang kẻ (${drawn.side === 'long' ? 'BUY' : 'SELL'})`;
            } else {
              const dPx = ox.side === 'long' ? (lastPxNow - ox.entry) : (ox.entry - lastPxNow);
              const sd = Math.abs(ox.entry - ox.sl);
              ox.status = 'closed_early'; ox.earlyCut = true; ox.closeTime = drawn.C.t;
              ox.closePrice = +lastPxNow.toFixed(dec); ox.priceDelta = +dPx.toFixed(dec);
              ox.realizedR = sd > 0 ? +(dPx / sd - 0.05).toFixed(2) : null;
              ox.closeReason = `✂️ Cắt sớm: ngược chỉ báo Fib ${tfLbl} đang kẻ (${drawn.side === 'long' ? 'BUY' : 'SELL'})`;
            }
          }
        }
        if (!out.some(x => x.signalTime === drawn.C.t && x.side === drawn.side)) {
          const dLong = drawn.side === 'long';
          const dConf = Math.min(arr.length - 1, drawn.C.idx + 5);
          const dHtfBias = getFibHtfBiasAt(sym, tfKey, arr[dConf]?.t || drawn.C.t);
          const dIsCounter = (dHtfBias !== 'neutral' && ((dLong && dHtfBias === 'short') || (!dLong && dHtfBias === 'long')));
          const dHasChoch = hasChochBosMssReversal(arr, Math.max(drawn.B.idx, drawn.C.idx), dLong, drawn.B.price);
          const dPullbackLbl = (tfKey === '15m' && dIsCounter) ? (dLong ? 'Hồi tăng' : 'Hồi giảm') : '';
          const dEarlyTag = (tfKey === '15m' && dHasChoch) ? ' · CHoCH/MSS sớm' : '';
          // V12.0: Với sóng hồi sớm trên M15 ngược HTF, yêu cầu có CHoCH/BOS/MSS đóng cửa phá B mới giữ lệnh chờ
          const allowSynced = (tfKey !== '15m' || !dIsCounter || dHasChoch);
          if (allowSynced) {
            // V12.1: Khi có CHoCH/MSS đảo chiều trên M15, neo điểm B vào râu cực trị thật sau A (LL cho SELL, HH cho BUY) để khớp đúng vùng 0.705
            let syncA = drawn.A, syncB = drawn.B;
            if (tfKey === '15m' && dHasChoch && drawn.A && drawn.B) {
              let extIdx = drawn.B.idx, extPx = dLong ? Number(arr[drawn.B.idx]?.h ?? drawn.B.price) : Number(arr[drawn.B.idx]?.l ?? drawn.B.price);
              for (let k = Math.max(0, drawn.B.idx); k < arr.length; k++) {
                const v = dLong ? Number(arr[k].h) : Number(arr[k].l);
                if (dLong ? (v > extPx) : (v < extPx)) { extPx = v; extIdx = k; }
              }
              syncB = { ...drawn.B, idx: extIdx, t: arr[extIdx]?.t || drawn.B.t, price: extPx };
              let aExtIdx = drawn.A.idx, aExtPx = dLong ? Number(arr[drawn.A.idx]?.l ?? drawn.A.price) : Number(arr[drawn.A.idx]?.h ?? drawn.A.price);
              const aEnd = Math.min(arr.length - 1, extIdx);
              for (let k = Math.max(0, drawn.A.idx - 2); k <= aEnd; k++) {
                const v = dLong ? Number(arr[k].l) : Number(arr[k].h);
                if (dLong ? (v < aExtPx) : (v > aExtPx)) { aExtPx = v; aExtIdx = k; }
              }
              syncA = { ...drawn.A, idx: aExtIdx, t: arr[aExtIdx]?.t || drawn.A.t, price: aExtPx };
            }
            const dm = makeOrderFromWave(syncA, syncB, drawn.C, dLong, drawn.pattern, `${dLong ? 'BUY · Fib 0.618–0.786 Rejection' : 'SELL · Fib 0.618–0.786 Rejection'} (${drawn.pattern})`, dConf);
            if (dm && !dm.cancelReason && !dm.isExpired) {
              const rr = +(dm.tp1Dist / Math.max(1e-6, dm.slDist)).toFixed(2);
              const wideSlNote = dm.slDist > 60 ? ` · SL rộng (${dm.slDist.toFixed(1)} giá, giảm vol x${dm.suggestedLotScale})` : '';
              const dPbSeg = dPullbackLbl ? ` · ${dPullbackLbl}` : '';
              const trigTxt = `${dm.extTypeTxt}${dPbSeg}${dEarlyTag} · OB 2 nến khác màu · Entry 30% · SL sau A (HH/LL)${wideSlNote}`;
              const dIct = dPullbackLbl ? `Fib Ext ${tfLbl} · ${dPullbackLbl}` : `Fib Ext ${tfLbl}`;
              const dSrc = dPullbackLbl ? `Fib ${tfLbl} (${dPullbackLbl})` : `Fib ${tfLbl}`;
              if (dm.filledIdx >= 0) {
                const dev = evalOutcomeFromFill(dLong, dm.entry, dm.sl, dm.tp1, dm.tp2, dm.tp3, dm.filledIdx, dm.filledThenSlSameBar);
                out.push({
                  id: `fib${tfKey}_${sym}_${drawn.C.t}`,
                  sym, tf: tfKey, setup: tfKey === '15m' ? 'fib_ext_m15' : `fib_ext_${tfKey}`, atrTf: tfKey,
                  side: drawn.side, pattern: drawn.pattern, status: dev.status,
                  time: arr[dm.filledIdx].t, signalTime: drawn.C.t,
                  entry: dm.entry, sl: dm.sl, tp1: dm.tp1, tp2: dm.tp2, tp3: dm.tp3, rr,
                  oteLo: +dm.ote.lo.toFixed(dec), oteHi: +dm.ote.hi.toFixed(dec),
                  suggestedLotScale: dm.suggestedLotScale, htfBias: dHtfBias,
                  isCounterTrend: dIsCounter, pullbackLabel: dPullbackLbl,
                  hasChochReversal: dHasChoch, waveRole: dIsCounter ? 'pullback' : 'trend',
                  grade: 'A', intradayScore: tfKey === '4h' ? 88 : (tfKey === '1h' ? 86 : 84),
                  ictTag: dIct, srcSetupLbl: dSrc,
                  entryTrigger: trigTxt,
                  tpLabel: 'Ext 0.85 / 1.272 / 1.886',
                  hitTp1: dev.hitTp1, hitTp2: dev.hitTp2, hitTp3: dev.hitTp3,
                  slHitAfterTp1: dev.slHitAfterTp1,
                  closePrice: dev.closePrice, closeTime: dev.closeTime, closeReason: dev.closeReason,
                  priceDelta: dev.priceDelta, realizedR: dev.realizedR,
                  syncedFromChart: true
                });
              } else {
                out.push({
                  id: `fib${tfKey}_${sym}_${drawn.C.t}`,
                  sym, tf: tfKey, setup: tfKey === '15m' ? 'fib_ext_m15' : `fib_ext_${tfKey}`, atrTf: tfKey,
                  side: drawn.side, pattern: drawn.pattern, status: 'pending',
                  time: arr[dConf].t, signalTime: drawn.C.t,
                  entry: dm.entry, sl: dm.sl, tp1: dm.tp1, tp2: dm.tp2, tp3: dm.tp3, rr,
                  oteLo: +dm.ote.lo.toFixed(dec), oteHi: +dm.ote.hi.toFixed(dec),
                  suggestedLotScale: dm.suggestedLotScale, htfBias: dHtfBias,
                  isCounterTrend: dIsCounter, pullbackLabel: dPullbackLbl,
                  hasChochReversal: dHasChoch, waveRole: dIsCounter ? 'pullback' : 'trend',
                  grade: 'A', intradayScore: tfKey === '4h' ? 88 : (tfKey === '1h' ? 86 : 84),
                  ictTag: dIct, srcSetupLbl: dSrc,
                  entryTrigger: trigTxt,
                  tpLabel: 'Ext 0.85 / 1.272 / 1.886',
                  hitTp1: false, hitTp2: false, hitTp3: false,
                  syncedFromChart: true
                });
              }
            }
          }
        }
      }
    }

    // V12.6: Vô hiệu hóa lệnh CHỜ nếu sau thời điểm xác nhận C đã có BOS/CHoCH
    // ngược chiều trên chính timeframe. Lệnh đã khớp không tự đóng; chỉ gắn cảnh báo cấu trúc.
    const idxByTs = new Map(arr.map((b, i) => [b.t, i]));
    const latestStructureNow = latestBosChochAt(arr.length - 1);
    if (latestStructureNow) {
      for (const order of out) {
        if (order.status !== 'pending' && order.status !== 'open') continue;
        const sigTs = order.signalTime || order.time || 0;
        let sigIdx = idxByTs.get(sigTs);
        if (sigIdx == null) {
          sigIdx = arr.findIndex(b => b.t >= sigTs);
          if (sigIdx < 0) continue;
        }
        const opposite = latestStructureNow.dir !== (order.side === 'long' ? 'up' : 'dn');
        if (!opposite || latestStructureNow.breakIdx <= sigIdx) continue;
        const eventBar = arr[latestStructureNow.breakIdx];
        const eventTime = eventBar?.t || order.time;
        const eventLabel = latestStructureNow.type === 'choch' ? 'CHoCH' : 'BOS';
        if (order.status === 'pending') {
          order.status = 'cancelled';
          order.earlyCut = true;
          order.closeTime = eventTime;
          order.closePrice = Number(eventBar?.c ?? arr[arr.length - 1]?.c ?? order.entry);
          order.invalidatedByStructure = true;
          order.structureEvent = eventLabel;
          order.structureBreakIdx = latestStructureNow.breakIdx;
          order.closeReason = `Huỷ lệnh chờ: ${eventLabel} ${latestStructureNow.dir === 'up' ? 'tăng' : 'giảm'} mới trên ${tfLbl}, ngược hướng setup`;
        } else {
          const fillIdx = idxByTs.get(order.time) ?? sigIdx;
          if (latestStructureNow.breakIdx > fillIdx) {
            order.structureWarning = true;
            order.structureEvent = eventLabel;
            order.structureBreakIdx = latestStructureNow.breakIdx;
            order.structureWarningText = `${eventLabel} ${latestStructureNow.dir === 'up' ? 'tăng' : 'giảm'} ngược hướng sau khi khớp`;
          }
        }
      }
    }

    // V11.6 Audit: CHỈ huỷ lệnh chờ / cắt sớm lệnh mở cũ khi setup mới NGƯỢC CHIỀU cùng khung
    out.sort((a, b) => (a.time || 0) - (b.time || 0));
    const barByTs = new Map(arr.map(b => [b.t, b]));
    for (let i = 0; i < out.length; i++) {
      const older = out[i];
      if (older.status !== 'pending' && older.status !== 'open') continue;
      for (let j = i + 1; j < out.length; j++) {
        const newer = out[j];
        if ((newer.time || 0) <= (older.time || 0)) continue;
        if (newer.side === older.side) continue;
        const nSideLbl = newer.side === 'long' ? 'BUY' : 'SELL';
        if (older.status === 'pending') {
          older.status = 'cancelled'; older.earlyCut = true; older.earlyCutById = newer.id;
          older.closeTime = newer.time; older.closePrice = newer.entry;
          older.closeReason = `✂️ Huỷ lệnh chờ: có setup mới ${nSideLbl} ngược chiều`;
          break;
        }
        const cutBar = barByTs.get(newer.time);
        const cutPx = cutBar ? Number(cutBar.c) : Number(newer.entry);
        const delta = older.side === 'long' ? (cutPx - older.entry) : (older.entry - cutPx);
        const sd = Math.abs(older.entry - older.sl);
        older.status = 'closed_early'; older.earlyCut = true; older.earlyCutById = newer.id;
        older.closeTime = newer.time; older.closePrice = +cutPx.toFixed(dec); older.priceDelta = +delta.toFixed(dec);
        older.realizedR = sd > 0 ? +(delta / sd - 0.05).toFixed(2) : null;
        older.closeReason = `✂️ Cắt sớm: có setup mới ${nSideLbl} ngược chiều`;
        break;
      }
    }
    return out.sort((a, b) => (b.time || 0) - (a.time || 0)).slice(0, limit);
  }

  function buildFibExtM15SignalsForSym(sym, limit = 100) {
    return buildFibExtForTfSignals(sym, '15m', 'M15', limit);
  }
  function buildFibExtH1NewSignalsForSym(sym, limit = 100) {
    return buildFibExtForTfSignals(sym, '1h', 'H1', limit);
  }
  function buildFibExtH4NewSignalsForSym(sym, limit = 100) {
    return buildFibExtForTfSignals(sym, '4h', 'H4', limit);
  }

  function buildFibExtSignalsForSym(sym, limit = 100) {
    if (sym === 'BTCUSDT') return buildBtcFibExtSignalsForSym(sym, limit);
    if (sym === 'PAXGUSDT' && !isXauSourceUnified()) return [];
    const h1 = state.candles[keyOf(sym, '1h')] || [];
    const m15 = state.candles[keyOf(sym, '15m')] || [];
    const swingLen = state.cfg?.swingLen || 5; // AUTO Pivot 5 theo SMC
    if (h1.length < Math.max(25, swingLen * 3) || m15.length < 30) return [];
    const dec = symMeta(sym).dec || 2;
    const isXau = sym === 'PAXGUSDT';
    const atr1h = calcATR(h1, 14);
    const rsi1h = calcRSI(h1, 14);
    const ema14h1 = calcEMA(h1, 14);
    const getH1IdxAt = (targetT) => {
      for (let k = h1.length - 1; k >= 0; k--) {
        if (h1[k].t <= targetT) return k;
      }
      return -1;
    };
    const pivs = _getSmcTaggedPivots(h1, swingLen);
    if (pivs.length < 3) return [];

    const out = [];
    const usedCTs = new Set();
    for (let cPos = 2; cPos < pivs.length; cPos++) {
      const pick = _pickSmc3PointAt(pivs, cPos, false); // V112: chỉ nhận swing chuẩn SMC
      if (!pick) continue;
      const { side, pattern, A, B, C } = pick;
      if (usedCTs.has(C.t)) continue;

      const isLong = side === 'long';
      const leg = Math.abs(B.price - A.price);
      if (leg <= 0) continue;
      const aVal = atr1h[C.idx] || (C.price * 0.004);
      const buf = Math.max(aVal * 0.25, C.price * 0.0008);
      const tp1Full = isLong ? (C.price + leg * 1.0) : (C.price - leg * 1.0);
      const tp1 = +tp1Full.toFixed(dec);
      const tp2 = +(isLong ? (C.price + leg * 1.272) : (C.price - leg * 1.272)).toFixed(dec);
      const tp3 = +(isLong ? (C.price + leg * 1.414) : (C.price - leg * 1.414)).toFixed(dec);
      // V124: Lọc Strict H4 Trend cho Fib Ext XAU (tránh BUY ngược xu hướng H4)
      const _h4ArrFib = state.candles[keyOf(sym, '4h')] || [];
      if (_h4ArrFib.length >= 30) {
        let _hi4 = -1;
        for (let _k = _h4ArrFib.length - 1; _k >= 0; _k--) {
          if (_h4ArrFib[_k].t <= C.t) { _hi4 = _k; break; }
        }
        if (_hi4 >= 25) {
          const _sub4 = _h4ArrFib.slice(Math.max(0, _hi4 - 60), _hi4 + 1);
          const _e20 = calcEMA(_sub4, 20), _e50 = calcEMA(_sub4, 50), _n4 = _sub4.length - 1;
          if (_e20[_n4] != null && _e50[_n4] != null) {
            const _up4 = _e20[_n4] > _e50[_n4] && _sub4[_n4].c >= _e50[_n4] * 0.998;
            const _dn4 = _e20[_n4] < _e50[_n4] && _sub4[_n4].c <= _e50[_n4] * 1.002;
            if ((isLong && _dn4) || (!isLong && _up4)) continue;
          }
        }
      }
      // V6.8: Đặt SL sau điểm A (LH/HL đầu tiên) ± 0.25 ATR1H
      let sl = +(isLong ? (Math.min(C.price, A.price) - buf) : (Math.max(C.price, A.price) + buf)).toFixed(dec);
      // V125: Khi SL quá rộng (ATR cao / > 2.2 ATR1H), dời SL về sát trên/dưới OB/IOB H1 thuận xu hướng ± 0.25 ATR1H
      // Tìm trên toàn bộ cửa sổ H1 tới tận lúc xác nhận (không cắt hẹp 80 nến); thêm fallback nến OB H1 gần nhất nếu chưa có BOS mới
      const _pickTightH1ObSl = (refPrice, h1EndIdx, curSl) => {
        const curDist = Math.abs(refPrice - curSl);
        const aRef = atr1h[Math.min(h1.length - 1, Math.max(0, h1EndIdx))] || aVal;
        if (curDist <= aRef * 2.2 && curDist <= (isXau ? 45 : Infinity)) return curSl;
        const h1Sub = h1.slice(0, Math.min(h1.length, Math.max(25, h1EndIdx + 1)));
        const dirWant = isLong ? 'bull' : 'bear';
        const h1Obs = (typeof detectOBs === 'function' ? detectOBs(h1Sub, 1.05, 12) : []).filter(o => o.type === dirWant);
        const h1Iobs = (typeof detectIOBs === 'function' ? detectIOBs(h1Sub, 3) : []).filter(o => o.type === dirWant);
        let cands = [...h1Obs, ...h1Iobs].filter(o => isLong ? (o.bot < refPrice) : (o.top > refPrice));
        if (!cands.length) {
          // Fallback: nến ngược chiều H1 gần nhất trước nhịp đẩy (tránh SL kẹt tận đỉnh/đáy cũ cách >100 giá)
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
      sl = _pickTightH1ObSl(C.price, C.idx + swingLen, sl);

      const confIdx = C.idx + swingLen;
      if (confIdx >= h1.length) continue;
      const confT = h1[confIdx].t;

      // Tìm chỉ số M15 tương ứng với điểm C và thời điểm xác nhận trên H1
      let mC = -1, mConf = -1;
      for (let k = 0; k < m15.length; k++) {
        if (mC === -1 && m15[k].t >= C.t) mC = k;
        if (mConf === -1 && m15[k].t >= confT) { mConf = k; break; }
      }
      if (mC < 0 || mConf < 0 || mC >= mConf) continue;

      // Vùng hồi Fibonacci M15 (0.618 - 0.786, ưu tiên OTE 0.705)
      let mExt = isLong ? -Infinity : Infinity;
      for (let k = mC; k <= mConf; k++) {
        if (isLong && m15[k].h > mExt) mExt = m15[k].h;
        if (!isLong && m15[k].l < mExt) mExt = m15[k].l;
      }
      const mLeg = isLong ? (mExt - C.price) : (C.price - mExt);
      if (mLeg <= 0) continue;

      const z618 = isLong ? (mExt - mLeg * 0.618) : (mExt + mLeg * 0.618);
      const ote705 = isLong ? (mExt - mLeg * 0.705) : (mExt + mLeg * 0.705);
      const z786 = isLong ? (mExt - mLeg * 0.786) : (mExt + mLeg * 0.786);

      let entry = null, entryIdx = -1, entryTag = '';
      const scanEnd = Math.min(m15.length, mConf + 192);
      for (let k = mConf; k < scanEnd; k++) {
        const bar = m15[k];
        if (isLong) {
          if (bar.l <= sl || bar.h >= tp1) break;
          if (bar.l <= ote705) { entry = ote705; entryIdx = k; entryTag = 'M15 OTE 0.705'; break; }
          if (bar.l <= z618) { entry = z618; entryIdx = k; entryTag = 'M15 Fib 0.618'; break; }
        } else {
          if (bar.h >= sl || bar.l <= tp1) break;
          if (bar.h >= ote705) { entry = ote705; entryIdx = k; entryTag = 'M15 OTE 0.705'; break; }
          if (bar.h >= z618) { entry = z618; entryIdx = k; entryTag = 'M15 Fib 0.618'; break; }
        }
      }

      // V7.3 (Option D - Reclaim): Nếu giá chạm OTE khi H1 đang kéo tạm qua EMA14, giữ theo dõi tối đa 6h (24 nến M15) chờ H1 đóng lại đúng phía EMA14 + RSI 50
      let _h1IdxNow = getH1IdxAt(entryIdx >= 0 ? m15[entryIdx].t : h1[confIdx].t);
      let _reclaimed = false;
      if (entry != null && entryIdx >= 0) {
        let _reIdx = -1;
        const _reEnd = Math.min(m15.length, entryIdx + 24);
        for (let _k2 = entryIdx; _k2 < _reEnd; _k2++) {
          const _b2 = m15[_k2];
          if ((isLong && _b2.l <= sl) || (!isLong && _b2.h >= sl)) break;
          const _hi2 = getH1IdxAt(_b2.t);
          if (_hi2 < 0 || ema14h1[_hi2] == null || rsi1h[_hi2] == null) continue;
          const _emaOk = isLong ? (h1[_hi2].c > ema14h1[_hi2]) : (h1[_hi2].c < ema14h1[_hi2]);
          const _rsiOk = isLong ? (rsi1h[_hi2] > 50) : (rsi1h[_hi2] < 50);
          if (_emaOk && _rsiOk) {
            _reIdx = _k2;
            _h1IdxNow = _hi2;
            if (_k2 > entryIdx) {
              entry = +_b2.c.toFixed(dec);
              entryTag = 'Reclaim H1 EMA14';
              _reclaimed = true;
            }
            entryIdx = _k2;
            break;
          }
        }
        if (_reIdx < 0) continue;
      } else {
        if (_h1IdxNow < 0 || ema14h1[_h1IdxNow] == null || rsi1h[_h1IdxNow] == null) continue;
        if (isLong && (h1[_h1IdxNow].c <= ema14h1[_h1IdxNow] || rsi1h[_h1IdxNow] <= 50)) continue;
        if (!isLong && (h1[_h1IdxNow].c >= ema14h1[_h1IdxNow] || rsi1h[_h1IdxNow] >= 50)) continue;
      }
      const _h1RsiVal = rsi1h[_h1IdxNow];
      const _rsiTag = `${_reclaimed ? 'Reclaim' : (isLong ? 'H1>EMA14' : 'H1<EMA14')} · RSI ${_h1RsiVal.toFixed(1)}`;

      if (entry == null) {
        if (cPos === pivs.length - 1) {
          const pEntry = +ote705.toFixed(dec);
          const pTp1 = +(pEntry + (tp1Full - pEntry) * 0.85).toFixed(dec);
          const risk = Math.max(1e-6, Math.abs(pEntry - sl));
          out.push({
            id: `fibext_${sym}_${C.t}`,
            sym, tf: '15m', setup: 'fib_ext', atrTf: '1h',
            side, entry: pEntry, sl, tp1: pTp1, tp2, tp3,
            hitTp1: false, hitTp2: false, hitTp3: false, beMoved: false, tpReachedPct: 0,
            tpLabel: '0.85 TP1 / 1.272 / 1.414',
            entryTrigger: `${pattern} (${A.tag}→${B.tag}→${C.tag}) · ${_rsiTag} · Chờ M15 OTE (${fmtP(Math.min(z618, z786), sym)}–${fmtP(Math.max(z618, z786), sym)})`,
            ictTag: 'Fib Ext H1',
            srcSetupLbl: 'Fibonacci',
            rr: +(Math.abs(pTp1 - pEntry) / risk).toFixed(2),
            rr1: +(Math.abs(pTp1 - pEntry) / risk).toFixed(2),
            rr2: +(Math.abs(tp2 - pEntry) / risk).toFixed(2),
            rr3: +(Math.abs(tp3 - pEntry) / risk).toFixed(2),
            status: 'pending',
            session: getSessionNameUtc7(h1[confIdx].t),
            grade: (pattern === 'LH–LL–LH' || pattern === 'HL–HH–HL' || pattern === 'HH–HL–LH' || pattern === 'LL–LH–HL') ? 'A+' : 'A',
            time: h1[confIdx].t, closeTime: null, closePrice: null, closeReason: 'Chờ hồi M15 0.618–0.786',
            priceDelta: null,
            source: isXau ? (state.candleSource[keyOf(sym, '1h')] || state.xauActiveSource || 'Twelve Data XAU/USD') : 'Binance BTCUSDT'
          });
          usedCTs.add(C.t);
        }
        continue;
      }

      entry = +entry.toFixed(dec);
      const tp1Eff = +(entry + (tp1Full - entry) * 0.85).toFixed(dec);
      // V125: Kiểm tra lại SL theo giá Entry thực tế tại nến vào lệnh trên H1
      const _entH1Idx = getH1IdxAt(m15[entryIdx]?.t || C.t);
      if (_entH1Idx >= 20) sl = _pickTightH1ObSl(entry, _entH1Idx, sl);
      const risk = Math.max(1e-6, Math.abs(entry - sl));
      let status = 'open', closeTime = null, closePrice = null, closeReason = 'Đang mở';
      let hitTp1 = false, hitTp2 = false, hitTp3 = false;
      for (let j = entryIdx + 1; j < Math.min(m15.length, entryIdx + 384); j++) {
        const bar = m15[j];
        if (isLong) {
          if (!hitTp1 && bar.l <= sl) { status = 'loss'; closePrice = sl; closeTime = bar.t; closeReason = 'Chạm SL'; break; }
          if (!hitTp1 && bar.h >= tp1Eff) { status = 'win'; hitTp1 = true; closePrice = tp1Eff; closeTime = bar.t; closeReason = 'Chạm TP1 (0.85)'; }
          if (hitTp1 && !hitTp2 && bar.h >= tp2) hitTp2 = true;
          if (hitTp2 && !hitTp3 && bar.h >= tp3) { hitTp3 = true; break; }
          if (hitTp1 && bar.l <= sl) break;
        } else {
          if (!hitTp1 && bar.h >= sl) { status = 'loss'; closePrice = sl; closeTime = bar.t; closeReason = 'Chạm SL'; break; }
          if (!hitTp1 && bar.l <= tp1Eff) { status = 'win'; hitTp1 = true; closePrice = tp1Eff; closeTime = bar.t; closeReason = 'Chạm TP1 (0.85)'; }
          if (hitTp1 && !hitTp2 && bar.l <= tp2) hitTp2 = true;
          if (hitTp2 && !hitTp3 && bar.l <= tp3) { hitTp3 = true; break; }
          if (hitTp1 && bar.h >= sl) break;
        }
      }
      const priceDelta = closePrice != null ? +(isLong ? (closePrice - entry) : (entry - closePrice)).toFixed(dec) : null;
      out.push({
        id: `fibext_${sym}_${C.t}`,
        sym, tf: '15m', setup: 'fib_ext', atrTf: '1h',
        side, entry, sl, tp1: tp1Eff, tp2, tp3,
        hitTp1, hitTp2, hitTp3, beMoved: false,
        tpReachedPct: hitTp3 ? 100 : (hitTp2 ? 67 : (hitTp1 ? 33 : 0)),
        tpLabel: '0.85 TP1 / 1.272 / 1.414',
        entryTrigger: `${pattern} (${A.tag}→${B.tag}→${C.tag}) · ${_rsiTag} · ${entryTag}`,
        ictTag: 'Fib Ext H1',
        srcSetupLbl: 'Fibonacci',
        rr: +(Math.abs(tp1Eff - entry) / risk).toFixed(2),
        rr1: +(Math.abs(tp1Eff - entry) / risk).toFixed(2),
        rr2: +(Math.abs(tp2 - entry) / risk).toFixed(2),
        rr3: +(Math.abs(tp3 - entry) / risk).toFixed(2),
        status,
        session: getSessionNameUtc7(m15[entryIdx].t),
        grade: (pattern === 'LH–LL–LH' || pattern === 'HL–HH–HL' || pattern === 'HH–HL–LH' || pattern === 'LL–LH–HL') ? 'A+' : 'A',
        time: m15[entryIdx].t, closeTime, closePrice, closeReason, priceDelta,
        source: isXau ? (state.candleSource[keyOf(sym, '1h')] || state.xauActiveSource || 'Twelve Data XAU/USD') : 'Binance BTCUSDT'
      });
      usedCTs.add(C.t);
    }
    out.sort((a, b) => (b.time || 0) - (a.time || 0));
    return out.slice(0, limit);
  }

  function isXauSourceUnified() {
    const wantExt = state.xauFeed && state.xauFeed.provider !== 'paxg' && ((state.xauFeed.apiKey || '').trim() || state.xauFeed.provider === 'exness');
    if (!wantExt) return true;
    return ['15m', '1h', '4h'].every(tf => {
      const src = state.candleSource[keyOf('PAXGUSDT', tf)];
      return src === 'twelvedata' || src === 'exness';
    });
  }

  function _fibOteClosedBars(sym, tf) {
    const raw = state.candles[keyOf(sym, tf)] || [];
    return raw.length > 1 ? raw.slice(0, -1) : [];
  }

  function _fibOteCalcAtr(bars, len = 14) {
    const out = new Array(bars.length).fill(0);
    if (!bars.length) return out;
    let trSum = 0;
    for (let i = 0; i < bars.length; i++) {
      const h = Number(bars[i].h), l = Number(bars[i].l);
      const pc = i > 0 ? Number(bars[i - 1].c) : Number(bars[i].o);
      const tr = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
      if (i < len) {
        trSum += tr;
        out[i] = trSum / (i + 1);
      } else {
        out[i] = (out[i - 1] * (len - 1) + tr) / len;
      }
    }
    return out;
  }

  function _fibOteFindSwings(bars, left = 4, right = 4) {
    const pivs = [];
    for (let i = left; i < bars.length - right; i++) {
      const h = Number(bars[i].h), l = Number(bars[i].l);
      let isHi = true, isLo = true;
      for (let k = i - left; k <= i + right; k++) {
        if (k === i) continue;
        if (Number(bars[k].h) >= h) isHi = false;
        if (Number(bars[k].l) <= l) isLo = false;
        if (!isHi && !isLo) break;
      }
      if (isHi) pivs.push({ i, t: Number(bars[i].t), type: 'H', p: h });
      else if (isLo) pivs.push({ i, t: Number(bars[i].t), type: 'L', p: l });
    }
    // Clean consecutive same-type pivots keeping the most extreme
    const clean = [];
    for (const p of pivs) {
      const last = clean[clean.length - 1];
      if (!last || last.type !== p.type) {
        clean.push(p);
      } else if ((p.type === 'H' && p.p > last.p) || (p.type === 'L' && p.p < last.p)) {
        clean[clean.length - 1] = p;
      }
    }
    return clean;
  }

  function _fibOteDetectAmdWyckoff(bars, aIdx, bIdx, isLong, atr) {
    // Phát hiện AMD & Wyckoff (PDF OTF/AMD tr. 3-5): yêu cầu đóng nến quay lại vào range, không tính râu chạm suông
    const lookEnd = Math.max(2, aIdx);
    const lookStart = Math.max(0, lookEnd - 24);
    if (lookEnd - lookStart < 6) return { amdState: 'None', wyckoffTag: 'None', isBreakout: false };
    let rHi = -Infinity, rLo = Infinity;
    for (let k = lookStart; k < lookEnd; k++) {
      if (bars[k].h > rHi) rHi = bars[k].h;
      if (bars[k].l < rLo) rLo = bars[k].l;
    }
    const rSpan = rHi - rLo;
    if (!Number.isFinite(rSpan) || rSpan <= 0) return { amdState: 'None', wyckoffTag: 'None', isBreakout: false };
    const scanStart = Math.max(lookStart, aIdx - 3);
    const scanEnd = Math.min(bars.length - 1, bIdx);
    let sweptAndClosedIn = false;
    let brokeWithoutReturn = false;
    for (let k = scanStart; k <= scanEnd; k++) {
      const b = bars[k];
      if (isLong) {
        if (b.l < rLo && b.c > rLo) sweptAndClosedIn = true;
        else if (b.c < rLo - atr * 0.2) brokeWithoutReturn = true;
      } else {
        if (b.h > rHi && b.c < rHi) sweptAndClosedIn = true;
        else if (b.c > rHi + atr * 0.2) brokeWithoutReturn = true;
      }
    }
    if (sweptAndClosedIn) {
      return {
        amdState: isLong ? 'AMD-Bull' : 'AMD-Bear',
        wyckoffTag: isLong ? 'Spring' : 'UT',
        isBreakout: false
      };
    }
    if (brokeWithoutReturn) {
      return {
        amdState: 'Breakout',
        wyckoffTag: isLong ? 'SOS' : 'SOW',
        isBreakout: true
      };
    }
    return { amdState: 'None', wyckoffTag: 'None', isBreakout: false };
  }

  function buildFibOteForTf(sym, tfKey, pivLen = 4, limit = 50) {
    const bars = _fibOteClosedBars(sym, tfKey);
    const liveBars = state.candles[keyOf(sym, tfKey)] || [];
    if (bars.length < 30) return [];
    const atrArr = _fibOteCalcAtr(bars, 14);
    const pivs = _fibOteFindSwings(bars, pivLen, pivLen);
    if (pivs.length < 2) return [];

    // Higher TF bias reference (simple EMA21/EMA50 slope check)
    const htfKey = tfKey === '15m' ? '1h' : (tfKey === '1h' ? '4h' : '1d');
    const htfBars = _fibOteClosedBars(sym, htfKey);
    const htfEma = htfBars.length >= 21 ? calcEMA(htfBars, 21) : [];
    const htfBiasAt = (t) => {
      if (htfBars.length < 22 || !htfEma.length) return 'neutral';
      let idx = -1;
      for (let k = htfBars.length - 1; k >= 0; k--) {
        if (Number(htfBars[k].t) <= t) { idx = k; break; }
      }
      if (idx < 1) return 'neutral';
      const c = Number(htfBars[idx].c), eNow = Number(htfEma[idx]), ePrev = Number(htfEma[idx - 1]);
      if (!Number.isFinite(eNow) || !Number.isFinite(ePrev)) return 'neutral';
      if (c > eNow && eNow >= ePrev) return 'bull';
      if (c < eNow && eNow <= ePrev) return 'bear';
      return 'neutral';
    };

    const dec = (typeof symMeta === 'function' ? symMeta(sym).dec : 2) || 2;
    const out = [];

    for (let k = 1; k < pivs.length; k++) {
      const A = pivs[k - 1];
      const B = pivs[k];
      if (!A || !B || A.type === B.type) continue;
      const isLong = A.type === 'L' && B.type === 'H';
      const range = Math.abs(B.p - A.p);
      const atr = Math.max(1e-6, atrArr[B.i] || (B.p * 0.002));
      // Filter weak sideways legs: displacement must be at least 1.5x ATR
      if (range < atr * 1.5) continue;

      const fib618 = isLong ? (B.p - range * 0.618) : (B.p + range * 0.618);
      const fib705 = isLong ? (B.p - range * 0.705) : (B.p + range * 0.705);
      const fib786 = isLong ? (B.p - range * 0.786) : (B.p + range * 0.786);
      const entry = fib705;
      const slBuf = Math.max(atr * 0.15, range * 0.04);
      const sl = isLong ? (A.p - slBuf) : (A.p + slBuf);
      const tp1 = B.p;
      const tp2 = isLong ? (B.p + range * 0.272) : (B.p - range * 0.272);
      const tp3 = isLong ? (B.p + range * 0.618) : (B.p - range * 0.618);
      const risk = Math.abs(entry - sl);
      const reward1 = Math.abs(tp1 - entry);
      if (risk <= 1e-8) continue;
      const rr1 = Number((reward1 / risk).toFixed(2));
      if (rr1 < 1.5) continue;

      // Geometry hard check
      if (isLong && !(sl < entry && entry < tp1)) continue;
      if (!isLong && !(sl > entry && entry > tp1)) continue;

      // Walk forward after swing B to track lifecycle & freeze C anchor for OTF Extension
      let status = 'pending';
      let openedAt = null;
      let closedAt = null;
      let closePrice = null;
      let closeReason = '';
      let hitTp1 = false, hitTp2 = false, hitTp3 = false;
      let hasRejection = false;
      let cPrice = entry; // Neo C tạm thời tại 0.705; cập nhật cực trị thực khi chạm OTE rồi khoá cứng

      const scanEnd = liveBars.length;
      for (let j = B.i + 1; j < scanEnd; j++) {
        const bar = liveBars[j];
        if (!bar) continue;
        const hi = Number(bar.h), lo = Number(bar.l), o = Number(bar.o), c = Number(bar.c);
        const bt = Number(bar.t);
        if (!Number.isFinite(hi) || !Number.isFinite(lo)) continue;

        if (status === 'pending') {
          const hitOte = isLong ? (lo <= fib618 && hi >= fib786) : (hi >= fib618 && lo <= fib786);
          if (isLong ? lo <= sl : hi >= sl) {
            status = 'cancelled';
            closedAt = bt;
            closePrice = sl;
            closeReason = 'Phá qua SL trước khi vào vùng OTE (OTF-C Failed)';
            cPrice = isLong ? lo : hi;
            break;
          }
          if (hitOte) {
            status = 'open';
            openedAt = bt;
            cPrice = isLong ? Math.min(fib618, lo) : Math.max(fib618, hi);
            const br = Math.max(1e-6, hi - lo);
            const wick = isLong ? (Math.min(o, c) - lo) / br : (hi - Math.max(o, c)) / br;
            if (wick >= 0.38 || (isLong ? c > o : c < o)) hasRejection = true;
          } else if (isLong ? hi > B.p + atr * 0.25 : lo < B.p - atr * 0.25) {
            status = 'expired';
            closedAt = bt;
            closePrice = isLong ? hi : lo;
            closeReason = 'Giá phá đỉnh/đáy B tạo sóng mới (chưa hồi OTE)';
            break;
          }
        } else if (status === 'open') {
          const hitSl = isLong ? lo <= sl : hi >= sl;
          const h1 = isLong ? hi >= tp1 : lo <= tp1;
          const h2 = isLong ? hi >= tp2 : lo <= tp2;
          const h3 = isLong ? hi >= tp3 : lo <= tp3;
          if (h1) hitTp1 = true;
          if (h2) hitTp2 = true;
          if (h3) hitTp3 = true;
          // Conservative rule: if SL & TP1 hit in same bar -> loss
          if (hitSl) {
            status = 'loss';
            closedAt = bt;
            closePrice = sl;
            closeReason = 'Chạm SL (OTF-C Failed Extension)';
            break;
          }
          if (h1) {
            status = 'win';
            closedAt = bt;
            closePrice = tp1;
            closeReason = hitTp3 ? 'Chạm TP3 (Fib -0.618)' : (hitTp2 ? 'Chạm TP2 (Fib -0.272)' : 'Chạm TP1 (Đỉnh/Đáy B)');
            break;
          }
        }
      }

      if (status === 'expired') continue;

      // Tính OTF Fibonacci Extension (A-B-C) tách biệt hoàn toàn với Retracement (0.618-0.786)
      const extRatios = {};
      [1.000, 1.272, 1.414, 1.618, 2.000, 2.618].forEach(r => {
        const px = isLong ? (cPrice + range * r) : (cPrice - range * r);
        extRatios[r.toFixed(3)] = Number(px.toFixed(dec));
      });
      const otfExt = {
        a: Number(A.p.toFixed(dec)),
        b: Number(B.p.toFixed(dec)),
        c: Number(cPrice.toFixed(dec)),
        ratios: extRatios,
        frozen: (status === 'cancelled' || status === 'loss' || status === 'win')
      };

      const htfB = htfBiasAt(B.t);
      const htfAligned = (isLong && htfB === 'bull') || (!isLong && htfB === 'bear');
      const dispRatio = range / atr;
      const otfFailed = (status === 'cancelled' || status === 'loss');
      let otfVariant = 'OTF-A';
      if (otfFailed) otfVariant = 'OTF-C';
      else if (htfAligned && hasRejection) otfVariant = 'OTF-D';
      else if (dispRatio >= 2.2) otfVariant = 'OTF-B';

      const amdInfo = _fibOteDetectAmdWyckoff(bars, A.i, B.i, isLong, atr);
      const grade = (htfAligned && hasRejection && dispRatio >= 2.2) ? 'A+' : ((htfAligned || hasRejection) ? 'A' : 'B');
      const lastPx = liveBars.length ? Number(liveBars[liveBars.length - 1]?.c) : null;

      // Lưu OTF-C (Failed Extension) với status 'loss' nếu bị cancelled trước khi khớp để không mất dấu lịch sử
      const finalStatus = status === 'cancelled' ? 'expired' : status;

      out.push({
        id: `fib_ote_${sym}_${tfKey}_${B.t}_${isLong ? 'L' : 'S'}`,
        sym,
        tf: tfKey,
        setup: 'fib_ote',
        srcSetupLbl: `Fib OTE ${(TF_LBL[tfKey] || tfKey).toUpperCase()}`,
        side: isLong ? 'long' : 'short',
        time: openedAt || B.t,
        created_at: B.t,
        openedAt,
        closedAt,
        closePrice,
        closeReason,
        entry: Number(entry.toFixed(dec)),
        plannedEntry: Number(entry.toFixed(dec)),
        sl: Number(sl.toFixed(dec)),
        tp1: Number(tp1.toFixed(dec)),
        tp2: Number(tp2.toFixed(dec)),
        tp3: Number(tp3.toFixed(dec)),
        rr1,
        rr: rr1,
        grade,
        hitTp1,
        hitTp2,
        hitTp3,
        status: finalStatus,
        otfVariant,
        otfFailed,
        otfExt,
        amdState: amdInfo.amdState,
        wyckoffTag: amdInfo.wyckoffTag,
        tpLabel: 'B / -0.272 / -0.618',
        entryTrigger: `OTE 0.705 (Retrace 0.618–0.786) · ${otfVariant}${otfFailed ? ' (Failed)' : ''} · Ext 1.272=${extRatios['1.272']} / 1.618=${extRatios['1.618']}${amdInfo.amdState !== 'None' ? ' · ' + amdInfo.amdState : ''}${amdInfo.wyckoffTag !== 'None' ? '/' + amdInfo.wyckoffTag : ''}${hasRejection ? ' · Từ chối' : ''}${htfAligned ? ` · Thuận ${htfKey.toUpperCase()}` : ''}`,
        priceDelta: (finalStatus === 'open' && Number.isFinite(lastPx)) ? (isLong ? (lastPx - entry) : (entry - lastPx)) : 0,
        fib618: Number(fib618.toFixed(dec)),
        fib705: Number(fib705.toFixed(dec)),
        fib786: Number(fib786.toFixed(dec))
      });
    }

    return out.sort((a, b) => (b.time || 0) - (a.time || 0)).slice(0, limit);
  }

  function buildFibOteSignalsForSym(sym, limit = 100) {
    if (sym === 'PAXGUSDT' && typeof isXauSourceUnified === 'function' && !isXauSourceUnified()) return [];
    const m15 = buildFibOteForTf(sym, '15m', 5, 45);
    const h1 = buildFibOteForTf(sym, '1h', 4, 45);
    const h4 = buildFibOteForTf(sym, '4h', 4, 30);
    const all = [...m15, ...h1, ...h4];
    all.sort((a, b) => (b.time || 0) - (a.time || 0));
    return all.slice(0, limit);
  }

  function renderFibOteFilterBarHtml(sym) {
    const flt = state.fibOteTfFilter || 'all';
    const otfFlt = state.fibOteOtfFilter || 'all';
    const sigs = buildFibOteSignalsForSym(sym, 100);
    const nActive = sigs.filter(x => !x.otfFailed).length;
    const nFail = sigs.filter(x => x.otfFailed).length;
    const nAmd = sigs.filter(x => x.amdState && x.amdState !== 'None').length;
    const nWy = sigs.filter(x => x.wyckoffTag === 'Spring' || x.wyckoffTag === 'UT').length;
    const mk = (id, lbl) => `<button type="button" class="fibote-tf-btn ${flt === id ? 'active' : ''}" data-fibotetf="${id}" style="padding:2px 7px;border-radius:5px;border:1px solid var(--border);background:${flt === id ? '#0ea5e9' : 'var(--bg-1)'};color:${flt === id ? '#fff' : 'var(--text-2)'};font-size:9.3px;font-weight:700;cursor:pointer">${lbl}</button>`;
    const mkOtf = (id, lbl) => `<button type="button" class="fibote-otf-btn ${otfFlt === id ? 'active' : ''}" data-fiboteotf="${id}" style="padding:2px 6px;border-radius:5px;border:1px solid var(--border);background:${otfFlt === id ? '#0284c7' : 'var(--bg-1)'};color:${otfFlt === id ? '#fff' : 'var(--text-2)'};font-size:8.9px;font-weight:700;cursor:pointer">${lbl}</button>`;
    return `<div style="margin:6px 0 4px;padding:6px 7px;border-radius:7px;background:rgba(14,165,233,0.08);border:1px solid rgba(14,165,233,0.22);font-size:9.3px;display:flex;flex-direction:column;gap:4px">
      <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap">
        <span>📐 <b>Fib OTE 0.618–0.786</b> (Retrace · RR ≥ 1.5) + <b>OTF Extension A-B-C</b></span>
        <div style="display:flex;gap:4px;margin-left:auto">${mk('all','Tất cả')}${mk('15m','M15')}${mk('1h','H1')}${mk('4h','H4')}</div>
      </div>
      <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;font-size:8.8px;color:var(--text-2)">
        <span>OTF Active: <b class="up">${nActive}</b></span>
        <span>OTF-C Failed: <b class="down">${nFail}</b></span>
        <span>AMD: <b>${nAmd}</b></span>
        <span>Spring/UT: <b>${nWy}</b></span>
        <div style="display:flex;gap:3px;margin-left:auto">${mkOtf('all','OTF: Tất cả')}${mkOtf('active','Active (A/B/D)')}${mkOtf('failed','OTF-C Failed')}</div>
      </div>
    </div>`;
  }

  function buildAiAutoSignalsForSym(sym, limit = 100) {
    const normSym = String(sym || 'PAXGUSDT').toUpperCase().includes('BTC') ? 'BTCUSDT' : 'PAXGUSDT';
    let raw = [];
    try {
      if (window.XAUPRO_AI_AUTO?.getSignals) {
        raw = window.XAUPRO_AI_AUTO.getSignals(normSym) || [];
      } else {
        const stored = JSON.parse(localStorage.getItem('t49_ai_auto_signals_v1') || '{}');
        raw = Array.isArray(stored?.[normSym]) ? stored[normSym] : [];
      }
    } catch (e) { raw = []; }
    if (!raw.length) return [];

    const liveCandles15 = state.candles[keyOf(normSym, '15m')] || [];
    const lastLivePrice = liveCandles15.length ? Number(liveCandles15[liveCandles15.length - 1]?.c) : null;
    const out = [];

    for (const orig of raw) {
      if (!orig || (orig.side !== 'long' && orig.side !== 'short')) continue;
      const s = { ...orig, sym: normSym, setup: 'ai_auto', srcSetupLbl: orig.srcSetupLbl || 'AI Auto (Gemini)' };
      const isLong = s.side === 'long';
      const entry = Number(s.entry ?? s.plannedEntry);
      const sl = Number(s.sl);
      const tp1 = Number(s.tp1);
      if (!Number.isFinite(entry) || !Number.isFinite(sl) || !Number.isFinite(tp1)) continue;
      s.entry = entry;
      s.plannedEntry = Number.isFinite(Number(s.plannedEntry)) ? Number(s.plannedEntry) : entry;

      // Update status against candles created after signal time if not already closed
      if (s.status !== 'win' && s.status !== 'loss' && s.status !== 'expired' && s.status !== 'cancelled') {
        const tfCandles = state.candles[keyOf(normSym, s.tf || '15m')] || liveCandles15;
        const afterBars = tfCandles.filter(b => Number(b.t) >= (Number(s.time) || 0) - 15 * 60 * 1000);
        for (const bar of afterBars) {
          const hi = Number(bar.h), lo = Number(bar.l);
          if (!Number.isFinite(hi) || !Number.isFinite(lo)) continue;
          if (s.status === 'pending') {
            const tol = Math.max(1e-6, entry * 0.0008);
            const hitEntry = isLong ? (lo <= entry + tol && hi >= entry - tol) : (hi >= entry - tol && lo <= entry + tol);
            if (hitEntry) {
              s.status = 'open';
              s.openedAt = s.openedAt || bar.t;
            } else if ((isLong && lo <= sl) || (!isLong && hi >= sl)) {
              s.status = 'cancelled';
              s.closedAt = bar.t;
              s.closePrice = sl;
              s.closeReason = 'Giá chạm SL trước khi khớp Entry';
              break;
            }
          }
          if (s.status === 'open') {
            if (Number.isFinite(tp1) && (isLong ? hi >= tp1 : lo <= tp1)) s.hitTp1 = true;
            if (Number.isFinite(Number(s.tp2)) && (isLong ? hi >= Number(s.tp2) : lo <= Number(s.tp2))) s.hitTp2 = true;
            if (Number.isFinite(Number(s.tp3)) && (isLong ? hi >= Number(s.tp3) : lo <= Number(s.tp3))) s.hitTp3 = true;
            if (isLong ? lo <= sl : hi >= sl) {
              s.status = 'loss';
              s.closedAt = bar.t;
              s.closePrice = sl;
              s.closeReason = 'Chạm SL';
              break;
            }
            if (isLong ? hi >= tp1 : lo <= tp1) {
              s.status = 'win';
              s.closedAt = bar.t;
              s.closePrice = tp1;
              s.closeReason = s.hitTp3 ? 'Chạm TP3' : (s.hitTp2 ? 'Chạm TP2' : 'Chạm TP1');
              break;
            }
          }
        }
        if (s.status === 'open' && Number.isFinite(lastLivePrice)) {
          s.priceDelta = isLong ? (lastLivePrice - entry) : (entry - lastLivePrice);
        }
      }
      out.push(s);
    }

    out.sort((a, b) => (b.time || 0) - (a.time || 0));
    return out.slice(0, limit);
  }

  function buildIntradaySignalsForSym(sym, limit = 100) {
    if (sym === 'PAXGUSDT' && !isXauSourceUnified()) return [];
    // V10.1: Intraday gom toàn bộ các phương pháp còn lại trong ngày (H4/M15, 1H PK kép, FVG H1, SMC, Fibonacci)
    const h4 = buildRecentSignalHistoryForSym(sym, 100, 'h4').filter(x => x.status !== 'expired');
    const h1d = buildH1DivSignalsForSym(sym, 100).filter(x => x.status !== 'expired');
    const fvg = (typeof buildFvgH1SignalsForSym === 'function' ? buildFvgH1SignalsForSym(sym, 100) : []).filter(x => x.status !== 'expired');
    const smc = (typeof buildSmcSignalsForSym === 'function' ? buildSmcSignalsForSym(sym, 100) : []).filter(x => x.status !== 'expired');
    const aiAuto = (typeof buildAiAutoSignalsForSym === 'function' ? buildAiAutoSignalsForSym(sym, 50) : []).filter(x => x.status !== 'expired' && x.status !== 'cancelled');
    const h4Clean = h4.filter(x => !(String(x.entryTrigger || '').includes('OTE') || String(x.ictTag || '').includes('OTE') || String(x.entryTrigger || '').includes('OB mới + MSS')));
    const labelOf = (x) => x.srcSetupLbl || (x.setup === 'ai_auto' ? 'AI Auto (Gemini)' : (x.setup === 'h1_div' ? `${(TF_LBL[x.tf] || '1H').toUpperCase()} PK kép` : (x.setup === 'fvg_h1' ? 'FVG H1' : (x.setup === 'smc' ? 'SMC' : 'H4/M15'))));
    const pool = [...h4Clean, ...h1d, ...fvg, ...smc, ...aiAuto].map(x => ({
      ...x,
      srcSetupLbl: labelOf(x),
      intradayScore: scoreIntradayCandidate(x) // V10.5 Audit: bỏ nâng sàn nhân tạo 92
    }));
    // V7.3: Bỏ cửa sổ dedup 2h (tránh cắt nhầm lệnh H4/M15 đang lãi), chỉ loại trùng sát cùng chiều & cùng giá
    pool.sort((a, b) => (b.time || 0) - (a.time || 0));
    const kept = [];
    for (const cand of pool) {
      const idx = kept.findIndex(k =>
        k.sym === cand.sym &&
        k.side === cand.side &&
        Math.abs((k.time || 0) - (cand.time || 0)) <= 15 * 60 * 1000 &&
        Math.abs((k.entry || 0) - (cand.entry || 0)) <= (cand.entry || 1) * 0.0015
      );
      if (idx === -1) {
        kept.push(cand);
      } else if (cand.intradayScore > kept[idx].intradayScore) {
        kept[idx] = cand;
      }
    }
    const saneKept = kept.filter(x => isSignalPriceSane(x));
    enforceConflictAndPriorityRules(saneKept);
    saneKept.sort((a, b) => (b.time || 0) - (a.time || 0));
    // V10.3: Luôn giữ toàn bộ lệnh đang mở (kể cả từ các ngày trước chưa đóng) trong danh sách Intraday
    const _top = saneKept.slice(0, limit);
    const _topIds = new Set(_top.map(x => x.id));
    const _extraOpen = saneKept.slice(limit).filter(x => x.status === 'open' && !_topIds.has(x.id));
    return [..._extraOpen, ..._top];
  }


  // V12.7: Ba bang theo doi Fib Extension doc lap, dong bo truc tiep tu bo tao lenh M15/H1/H4.
  function renderFibExtWatchBoxes() {
    return; // v191: Đã bỏ toàn bộ Fib Ext M15/H1/H4 khỏi tab Danh sách (giữ nguyên tab Tín hiệu)
    const defs = [
      { id: 'fibExtWatchM15', tf: '15m', label: 'M15', build: buildFibExtM15SignalsForSym },
      { id: 'fibExtWatchH1', tf: '1h', label: 'H1', build: buildFibExtH1NewSignalsForSym },
      { id: 'fibExtWatchH4', tf: '4h', label: 'H4', build: buildFibExtH4NewSignalsForSym }
    ];
    const sym = state.shSym || 'PAXGUSDT';
    const mode = state.shTimeFilter || 'day';
    const today = utc7DayKey(Date.now());
    const week = utcWeekKey(Date.now());
    const rank = st => st === 'pending' ? 0 : (st === 'open' ? 1 : 2);
    for (const d of defs) {
      const box = $('#' + d.id);
      if (!box) continue;
      let allRows = [];
      try { allRows = (d.build(sym, 100) || []).filter(s => s && isSignalPriceSane(s)); } catch (e) { allRows = []; }
      const wins = allRows.filter(s => s.status === 'win').length;
      const losses = allRows.filter(s => s.status === 'loss').length;
      const open = allRows.filter(s => s.status === 'open').length;
      const pending = allRows.filter(s => s.status === 'pending').length;
      let rows = allRows.filter(s => {
        if (mode === 'day') return utc7DayKey(s.time || 0) === today || s.status === 'open';
        if (mode === 'week') return utcWeekKey(s.time || 0) === week;
        return true;
      }).filter(s => {
        const f = state.shFilter || 'all';
        if (f === 'all') return true;
        if (f === 'expired') return s.status === 'expired' || s.status === 'cancelled';
        return s.status === f;
      }).sort((a,b) => rank(a.status)-rank(b.status) || (b.time||0)-(a.time||0)).slice(0, 12);
      const title = `<div class="fibext-watch-title">FIB EXT ${d.label} · ${symMeta(sym).label}</div>`;
      const summary = `<div class="fibext-watch-summary"><span>Tổng ${allRows.length}</span><span>Chờ ${pending}</span><span>Mở ${open}</span><span class="up">WIN ${wins}</span><span class="down">LOSS ${losses}</span></div>`;
      const body = rows.length ? rows.map(s => {
        const statusText = s.status === 'pending' ? 'CHỜ KHỚP' : s.status === 'open' ? 'ĐANG MỞ' : s.status === 'win' ? 'WIN' : s.status === 'loss' ? 'LOSS' : s.status === 'expired' || s.status === 'cancelled' ? 'ĐÃ HUỶ/HẾT HẠN' : String(s.status || '—').toUpperCase();
        const side = s.side === 'long' ? 'BUY' : 'SELL';
        const trigger = s.entryTrigger || s.closeReason || 'OB 2 nến khác màu · Entry 30%';
        return `<div class="fibext-watch-item">
          <div class="fibext-watch-top"><b class="${s.side === 'long' ? 'up' : 'down'}">${side} · ${statusText}</b><span>${fmtTimeUtc7(s.time || 0)}</span></div>
          <div style="color:var(--text-2);margin-top:3px">${trigger}</div>
          <div class="fibext-watch-levels">
            <span><small>ENTRY</small><b>${fmtP(s.entry,s.sym)}</b></span>
            <span><small>SL</small><b class="down">${fmtP(s.sl,s.sym)}</b></span>
            <span><small>TP1</small><b class="up">${fmtP(s.tp1,s.sym)}</b></span>
            <span><small>TP2</small><b class="up">${fmtP(s.tp2,s.sym)}</b></span>
          </div>
          <div style="display:flex;justify-content:flex-end;margin-top:5px"><button class="fibext-watch-open" data-fibwatch="${d.tf}|${s.id || ''}|${s.time || 0}">Mở khung ${d.label}</button></div>
        </div>`;
      }).join('') : `<div style="font-size:10px;color:var(--text-3);padding:7px 0">Không có lệnh ${d.label} theo bộ lọc thời gian/trạng thái.</div>`;
      box.innerHTML = title + summary + `<div class="fibext-watch-body">${body}</div>`;
    }
    $$('.fibext-watch-open').forEach(btn => {
      btn.addEventListener('click', async () => {
        const [tf, id, time] = btn.dataset.fibwatch.split('|');
        state.sym = state.shSym || 'PAXGUSDT';
        state.tf = tf;
        await loadAllForCurrent();
        const build = tf === '15m' ? buildFibExtM15SignalsForSym : (tf === '1h' ? buildFibExtH1NewSignalsForSym : buildFibExtH4NewSignalsForSym);
        const sig = (build(state.sym, 100) || []).find(x => (id && x.id === id) || String(x.time || 0) === time);
        if (sig) applySignalToChart(sig);
        renderChart();
        $$('.mnav-btn').forEach(b => b.classList.toggle('active', b.dataset.mtab === 'chart'));
        $('#app').classList.remove('m-tab-panel');
      });
    });
  }

  // ==================== AE TRADING INTRADAY PLAN & SIGNAL ENGINE (V2: CLOSED-CANDLE + AUTO-LOCK) ====================
  function _aeGetClosedBars(sym, tf) {
    const raw = (state.candles && state.candles[keyOf(sym, tf)]) || [];
    if (typeof getClosedCandlesStrict === 'function') {
      const strict = getClosedCandlesStrict(raw, tf)?.candles || [];
      if (strict.length >= 10) return strict;
    }
    return raw.length > 1 ? raw.slice(0, -1) : raw;
  }

  function _aeCalcAtr(bars, period = 14) {
    if (!bars || bars.length < 2) return 1;
    let sum = 0, cnt = 0;
    const start = Math.max(1, bars.length - period);
    for (let i = start; i < bars.length; i++) {
      const tr = Math.max(
        bars[i].h - bars[i].l,
        Math.abs(bars[i].h - bars[i - 1].c),
        Math.abs(bars[i].l - bars[i - 1].c)
      );
      sum += tr; cnt++;
    }
    return Math.max(1e-6, cnt ? sum / cnt : 1);
  }

  function _aeCalcPrevDayRange(h1Bars) {
    if (!h1Bars || h1Bars.length < 10) return null;
    const toDayKey = (ts) => new Date((Number(ts) || 0) + 7 * 3600000).toISOString().slice(0, 10);
    const lastDay = toDayKey(h1Bars[h1Bars.length - 1].t);
    let prevDay = null, hi = -Infinity, lo = Infinity, cl = null;
    for (let i = h1Bars.length - 1; i >= 0; i--) {
      const b = h1Bars[i];
      const dk = toDayKey(b.t);
      if (dk === lastDay) continue;
      if (prevDay === null) { prevDay = dk; cl = Number(b.c); }
      if (dk !== prevDay) break;
      if (Number(b.h) > hi) hi = Number(b.h);
      if (Number(b.l) < lo) lo = Number(b.l);
    }
    if (!prevDay || !Number.isFinite(hi) || !Number.isFinite(lo)) return null;
    return { prevDay, p1DHigh: hi, p1DLow: lo, p1DClose: cl };
  }

  function _aeFindSwings(bars, len = 2) {
    const highs = [], lows = [];
    for (let i = len; i < bars.length - len; i++) {
      const b = bars[i];
      let isH = true, isL = true;
      for (let k = i - len; k <= i + len; k++) {
        if (k === i) continue;
        if (bars[k].h >= b.h) isH = false;
        if (bars[k].l <= b.l) isL = false;
      }
      if (isH) highs.push({ i, p: Number(b.h), t: Number(b.t) });
      if (isL) lows.push({ i, p: Number(b.l), t: Number(b.t) });
    }
    return { highs, lows };
  }

  function _aeDescribeClosedCandle(bar, prevBar, label) {
    if (!bar) return null;
    const o = Number(bar.o), h = Number(bar.h), l = Number(bar.l), c = Number(bar.c);
    const rng = Math.max(1e-6, h - l);
    const body = Math.abs(c - o);
    const bodyPct = Math.round((body / rng) * 100);
    const upWickPct = Math.round(((h - Math.max(o, c)) / rng) * 100);
    const dnWickPct = Math.round(((Math.min(o, c) - l) / rng) * 100);
    const isBull = c > o;
    const isBear = c < o;
    let pattern = isBull ? 'Nến tăng thường' : (isBear ? 'Nến giảm thường' : 'Doji lưỡng lự');
    if (bodyPct <= 18) pattern = 'Doji lưỡng lự';
    else if (dnWickPct >= 42 && upWickPct <= 25) pattern = 'Pin bar rút chân (tăng)';
    else if (upWickPct >= 42 && dnWickPct <= 25) pattern = 'Pin bar râu trên (từ chối giảm)';
    else if (prevBar) {
      const pBody = Math.abs(Number(prevBar.c) - Number(prevBar.o));
      if (isBull && Number(prevBar.c) < Number(prevBar.o) && c >= Number(prevBar.o) && o <= Number(prevBar.c) && body >= pBody) {
        pattern = 'Bullish Engulfing (nhấn chìm tăng)';
      } else if (isBear && Number(prevBar.c) > Number(prevBar.o) && c <= Number(prevBar.o) && o >= Number(prevBar.c) && body >= pBody) {
        pattern = 'Bearish Engulfing (nhấn chìm giảm)';
      } else if (bodyPct >= 62) {
        pattern = isBull ? 'Nến động lượng tăng mạnh' : 'Nến động lượng giảm mạnh';
      }
    } else if (bodyPct >= 62) {
      pattern = isBull ? 'Nến động lượng tăng mạnh' : 'Nến động lượng giảm mạnh';
    }
    return { label, t: Number(bar.t), o, h, l, c, bodyPct, upWickPct, dnWickPct, isBull, isBear, pattern };
  }

  function _aeCheckClosedReaction(bars, lo, hi, side, tfLbl) {
    // V14.2: chỉ dùng nến M15 đã đóng; không fallback sang H1 và không dùng nến đang chạy.
    if (!Array.isArray(bars) || !bars.length) {
      return { confirmed: false, accepted: false, status: 'waiting', note: `Chưa có nến ${tfLbl} đóng`, bar: null };
    }
    const zoneLo = Math.min(Number(lo), Number(hi));
    const zoneHi = Math.max(Number(lo), Number(hi));
    const tol = Math.max((zoneHi - zoneLo) * 0.08, Math.abs(zoneHi) * 0.00005);
    // Quét các nến đóng gần nhất để không bỏ lỡ phản ứng nếu lần render bị trễ.
    const tailStart = Math.max(0, bars.length - 8);
    for (let i = bars.length - 1; i >= tailStart; i--) {
      const b = bars[i];
      const prev = bars[i - 1] || null;
      if (![b?.t, b?.o, b?.h, b?.l, b?.c].every(v => Number.isFinite(Number(v)))) continue;
      const rng = Math.max(1e-9, Number(b.h) - Number(b.l));
      const bodyPct = (Math.abs(Number(b.c) - Number(b.o)) / rng) * 100;
      const upperWickPct = ((Number(b.h) - Math.max(Number(b.o), Number(b.c))) / rng) * 100;
      const lowerWickPct = ((Math.min(Number(b.o), Number(b.c)) - Number(b.l)) / rng) * 100;
      const touched = Number(b.h) >= zoneLo - tol && Number(b.l) <= zoneHi + tol;

      // Acceptance = nến đóng xuyên cạnh ngoài sau khi tiếp cận vùng (kể cả nến phá có thân mở/đóng vượt vùng).
      // Với setup SELL, đóng trên kháng cự là acceptance tăng; với BUY, đóng dưới hỗ trợ là acceptance giảm.
      const accepted = side === 'short'
        ? Number(b.c) > zoneHi + tol && (Number(b.o) <= zoneHi + tol || (prev && Number(prev.c) <= zoneHi + tol))
        : Number(b.c) < zoneLo - tol && (Number(b.o) >= zoneLo - tol || (prev && Number(prev.c) >= zoneLo - tol));
      if (accepted) {
        return {
          confirmed: false, accepted: true, status: 'acceptance', bar: b, tfLbl,
          triggerPrice: Number(b.c), triggerTime: Number(b.t),
          note: side === 'short'
            ? `${tfLbl} Acceptance: đóng trên vùng kháng cự — SELL bị vô hiệu tại vùng này`
            : `${tfLbl} Acceptance: đóng dưới vùng hỗ trợ — BUY bị vô hiệu tại vùng này`
        };
      }

      if (!touched) continue;
      if (side === 'short') {
        const isEng = !!(prev && Number(b.c) < Number(b.o) && Number(prev.c) > Number(prev.o) && Number(b.c) <= Number(prev.o) && Number(b.o) >= Number(prev.c));
        const rejected = Number(b.c) < zoneHi + tol && (
          upperWickPct >= 38 || isEng || (Number(b.c) < Number(b.o) && bodyPct >= 55 && Number(b.c) <= (zoneLo + zoneHi) / 2)
        );
        if (rejected) {
          return {
            confirmed: true, accepted: false, status: 'rejection', bar: b, tfLbl,
            triggerPrice: Number(b.c), triggerTime: Number(b.t),
            note: isEng ? `${tfLbl} Bearish Engulfing đóng từ chối` : (upperWickPct >= 38 ? `${tfLbl} râu trên ${Math.round(upperWickPct)}% · Bearish Rejection` : `${tfLbl} nến giảm thân ${Math.round(bodyPct)}% · đóng từ chối`)
          };
        }
      } else {
        const isEng = !!(prev && Number(b.c) > Number(b.o) && Number(prev.c) < Number(prev.o) && Number(b.c) >= Number(prev.o) && Number(b.o) <= Number(prev.c));
        const rejected = Number(b.c) > zoneLo - tol && (
          lowerWickPct >= 38 || isEng || (Number(b.c) > Number(b.o) && bodyPct >= 55 && Number(b.c) >= (zoneLo + zoneHi) / 2)
        );
        if (rejected) {
          return {
            confirmed: true, accepted: false, status: 'rejection', bar: b, tfLbl,
            triggerPrice: Number(b.c), triggerTime: Number(b.t),
            note: isEng ? `${tfLbl} Bullish Engulfing đóng từ chối` : (lowerWickPct >= 38 ? `${tfLbl} rút chân ${Math.round(lowerWickPct)}% · Bullish Rejection` : `${tfLbl} nến tăng thân ${Math.round(bodyPct)}% · đóng xác nhận`)
          };
        }
      }
    }
    return {
      confirmed: false, accepted: false, status: 'waiting',
      note: side === 'short' ? `Chờ nến ${tfLbl} đóng từ chối hoặc phá lên vùng` : `Chờ nến ${tfLbl} đóng từ chối hoặc phá xuống vùng`,
      bar: null
    };
  }

  function _aeLoadLocked() {
    try { return JSON.parse(localStorage.getItem('t49_ae_locked_v1') || '{}') || {}; } catch (e) { return {}; }
  }
  function _aeSaveLocked(map) {
    try { localStorage.setItem('t49_ae_locked_v1', JSON.stringify(map || {})); } catch (e) {}
  }

  function _aeSyncLockedOutcome(sym, lockedItem, m15Bars, curPrice) {
    if (!lockedItem) return null;
    const isLong = lockedItem.side === 'long';
    let status = lockedItem.status || 'open';
    let exitPrice = lockedItem.exitPrice || null;
    let closeReason = lockedItem.closeReason || '';
    if (status === 'open') {
      const scan = m15Bars.filter(b => Number(b.t) > Number(lockedItem.lockedAt || 0));
      for (const b of scan) {
        if (isLong ? b.l <= lockedItem.sl : b.h >= lockedItem.sl) {
          status = 'loss'; exitPrice = lockedItem.sl; closeReason = 'Chạm SL'; break;
        }
        if (isLong ? b.h >= lockedItem.tp1 : b.l <= lockedItem.tp1) {
          status = 'win'; exitPrice = lockedItem.tp1; closeReason = `Chạm TP1 (${lockedItem.rr1}R)`; break;
        }
      }
      if (status === 'open' && curPrice > 0) {
        if (isLong ? curPrice <= lockedItem.sl : curPrice >= lockedItem.sl) {
          status = 'loss'; exitPrice = lockedItem.sl; closeReason = 'Chạm SL';
        } else if (isLong ? curPrice >= lockedItem.tp1 : curPrice <= lockedItem.tp1) {
          status = 'win'; exitPrice = lockedItem.tp1; closeReason = `Chạm TP1 (${lockedItem.rr1}R)`;
        }
      }
    }
    const refPx = status === 'open' ? curPrice : (exitPrice || curPrice);
    const delta = refPx ? (isLong ? refPx - lockedItem.entry : lockedItem.entry - refPx) : 0;
    return { ...lockedItem, status, exitPrice, closeReason, delta };
  }

  function _aeDrawLevelsOnChart(plan) {
    if (!plan || typeof getDraws !== 'function') return;
    const draws = getDraws();
    // Xoá đường AE cũ (giữ nguyên mọi hình vẽ tay của người dùng)
    for (let i = draws.length - 1; i >= 0; i--) {
      if (draws[i] && draws[i].aeAutoTag) draws.splice(i, 1);
    }
    const addH = (price) => {
      if (Number.isFinite(Number(price))) {
        draws.push({ id: uid(), type: 'hline', p1: Number(price), aeAutoTag: true });
      }
    };
    addH(plan.pivot);
    plan.plans.forEach(p => {
      addH(p.mid);
    });
    if (typeof saveDraws === 'function') saveDraws();
    if (typeof renderChart === 'function') renderChart();
    toast('Đã vẽ mốc AE Trading (Pivot, RS1, RS2, SP1) lên biểu đồ!');
  }

  function buildAeTradingDailyPlan(sym) {
    const h1 = _aeGetClosedBars(sym, '1h');
    const m15 = _aeGetClosedBars(sym, '15m');
    const dec = (typeof symMeta === 'function' ? symMeta(sym).dec : 2) || 2;
    const round = (v) => Number(Number(v).toFixed(dec));
    const curRaw = state.ticker[sym]?.price || (m15.length ? m15[m15.length - 1].c : (h1.length ? h1[h1.length - 1].c : 0));
    const cur = Number(curRaw || 0);
    if (!cur || h1.length < 24) return null;

    const atrH1 = _aeCalcAtr(h1, 14);
    const atrM15 = m15.length >= 10 ? _aeCalcAtr(m15, 14) : atrH1 * 0.55;
    const isXau = sym === 'PAXGUSDT';
    const zoneHalf = isXau ? Math.max(1.8, Math.min(3.0, atrM15 * 0.35)) : Math.max(cur * 0.0012, atrM15 * 0.35);
    const slBuf = isXau ? Math.max(6.5, Math.min(10.0, atrH1 * 0.68)) : Math.max(cur * 0.0035, atrH1 * 0.65);

    const pdr = _aeCalcPrevDayRange(h1);
    const recH1 = h1.slice(-72);
    const sw = _aeFindSwings(recH1, 2);

    const lastH1 = h1[h1.length - 1];
    const prevH1 = h1[h1.length - 2] || lastH1;
    const lastM15 = m15.length ? m15[m15.length - 1] : null;
    const prevM15 = m15.length >= 2 ? m15[m15.length - 2] : null;
    const h1Desc = _aeDescribeClosedCandle(lastH1, prevH1, 'H1');
    const m15Desc = _aeDescribeClosedCandle(lastM15, prevM15, 'M15');

    const ema21 = typeof calcEMA === 'function' ? calcEMA(h1, 21) : [];
    const eNow = ema21.length ? Number(ema21[ema21.length - 1]) : lastH1.c;
    const lastSwH = sw.highs.length ? sw.highs[sw.highs.length - 1].p : Math.max(...recH1.slice(-24).map(b => b.h));
    const prevSwH = sw.highs.length >= 2 ? sw.highs[sw.highs.length - 2].p : lastSwH;
    const lastSwL = sw.lows.length ? sw.lows[sw.lows.length - 1].p : Math.min(...recH1.slice(-24).map(b => b.l));
    const prevSwL = sw.lows.length >= 2 ? sw.lows[sw.lows.length - 2].p : lastSwL;

    const lowerHighs = lastSwH < prevSwH;
    const lowerLows = lastSwL < prevSwL;
    let h1Bias = 'range';
    if (lastH1.c < eNow || (lowerHighs && lowerLows)) h1Bias = 'bearish';
    else if (lastH1.c > eNow || (!lowerHighs && !lowerLows)) h1Bias = 'bullish';

    const classicPivot = pdr ? (pdr.p1DHigh + pdr.p1DLow + pdr.p1DClose) / 3 : ((lastSwH + lastSwL + cur) / 3);
    const allSwPrices = [...sw.highs, ...sw.lows].map(x => x.p);
    let pivot = classicPivot;
    let bestDist = atrH1 * 0.7;
    for (const sp of allSwPrices) {
      const d = Math.abs(sp - classicPivot);
      if (d < bestDist && Math.abs(sp - cur) <= atrH1 * 1.8) { bestDist = d; pivot = sp; }
    }

    const upCandidates = sw.highs.map(x => x.p).filter(p => p > Math.max(pivot, cur - atrH1 * 0.15)).sort((a, b) => a - b);
    const p1DH = pdr ? pdr.p1DHigh : Math.max(...recH1.slice(-36).map(b => b.h));
    const rs2Center = Math.max(p1DH, upCandidates.find(p => p > cur + atrH1 * 0.8) || (cur + atrH1 * 1.8));
    const rs1Raw = upCandidates.find(p => p > cur + atrH1 * 0.25 && p < rs2Center - atrH1 * 0.35);
    const rs1Center = rs1Raw != null ? rs1Raw : (cur + (rs2Center - cur) * 0.48);

    let fvgLo = round(rs2Center + zoneHalf * 1.8), fvgHi = round(rs2Center + zoneHalf * 2.8);
    let hasLiveFvg = false;
    for (let i = h1.length - 3; i >= Math.max(0, h1.length - 48); i--) {
      const c1 = h1[i], c3 = h1[i + 2];
      if (c1.l > c3.h && c3.h >= rs2Center - atrH1 * 0.2) {
        fvgLo = round(c3.h);
        fvgHi = round(c1.l);
        hasLiveFvg = true;
        break;
      }
    }
    const maxRecentH = Math.max(...recH1.map(b => b.h));
    const eqhPrice = round(Math.max(fvgHi + zoneHalf * 1.5, maxRecentH));

    const p1DL = pdr ? pdr.p1DLow : Math.min(...recH1.slice(-36).map(b => b.l));
    const dnCandidates = sw.lows.map(x => x.p).filter(p => p < Math.min(pivot, cur + atrH1 * 0.15)).sort((a, b) => b - a);
    const sp1Center = Math.min(p1DL, dnCandidates.find(p => p < pivot - atrH1 * 0.35) || (pivot - atrH1 * 0.95));
    const sp2Raw = dnCandidates.find(p => p < sp1Center - atrH1 * 0.5);
    const sp2Price = round(sp2Raw != null ? sp2Raw : (sp1Center - atrH1 * 1.0));
    const minRecentL = Math.min(...recH1.map(b => b.l));
    const strongLow = round(Math.min(minRecentL, sp2Price - atrH1 * 0.85));

    const pivotR = round(pivot);
    const rs1Lo = round(rs1Center - zoneHalf), rs1Hi = round(rs1Center + zoneHalf);
    const rs2Lo = round(rs2Center - zoneHalf * 0.85), rs2Hi = round(rs2Center + zoneHalf * 0.85);
    const sp1Lo = round(sp1Center - zoneHalf), sp1Hi = round(sp1Center + zoneHalf);

    const h1ClosedBelowPivot = lastH1.c < pivotR;
    const h1RetestFailed = h1ClosedBelowPivot && (lastH1.h >= pivotR - zoneHalf * 0.6 || prevH1.c >= pivotR);
    const abovePivot = cur >= pivotR;

    const zoneTol = isXau ? 2.5 : cur * 0.0015;
    const inZone = (lo, hi) => cur >= lo - zoneTol && cur <= hi + zoneTol;
    const touchingAny = inZone(rs1Lo, rs1Hi) || inZone(rs2Lo, rs2Hi) || inZone(pivotR - zoneHalf * 0.6, pivotR + zoneHalf * 0.6) || inZone(sp1Lo, sp1Hi);
    const chasingWarn = !touchingAny;

    const mkPlan = (id, side, title, lo, hi, sl, tp1, tp2, desc) => {
      const mid = (lo + hi) / 2;
      const risk = Math.max(1e-6, Math.abs(mid - sl));
      const rr1 = Number((Math.abs(tp1 - mid) / risk).toFixed(2));
      const rr2 = Number((Math.abs(tp2 - mid) / risk).toFixed(2));
      const active = inZone(lo, hi);
      // V14.2: M15 là khung xác nhận duy nhất; chỉ nến đã đóng mới được xét.
      const rx = _aeCheckClosedReaction(m15, lo, hi, side, 'M15');
      const dist = mid - cur;
      const distLbl = active ? '● ĐANG TRONG VÙNG' : `${dist >= 0 ? '+' : ''}${round(dist)} giá`;
      return {
        id, side, title, lo: round(lo), hi: round(hi), mid: round(mid),
        sl: round(sl), tp1: round(tp1), tp2: round(tp2), rr1, rr2, desc,
        active, confirmed: rx.status === 'rejection', accepted: rx.status === 'acceptance',
        confirmStatus: rx.status, rxNote: rx.note,
        triggerPrice: (rx.status === 'rejection' || rx.status === 'acceptance') ? round(rx.triggerPrice) : null,
        triggerTime: (rx.status === 'rejection' || rx.status === 'acceptance') ? rx.triggerTime : null,
        triggerTf: rx.tfLbl || 'M15',
        distLbl
      };
    };

    const plans = [
      mkPlan('sell_rs1', 'short', 'BÁN (SELL) tại kháng cự cấu trúc (RS1)', rs1Lo, rs1Hi, rs1Hi + slBuf, pivotR, round((sp1Lo + sp1Hi) / 2), 'Khi có tín hiệu từ chối giá (bearish rejection) từ nến đóng cửa tại vùng hỗ trợ cấu trúc đã bị phá vỡ.'),
      mkPlan('sell_rs2', 'short', 'BÁN (SELL) tại đỉnh ngày / Swing High (RS2)', rs2Lo, rs2Hi, rs2Hi + slBuf, round((rs1Lo + rs1Hi) / 2), pivotR, 'Khi có tín hiệu từ chối giá tại khu vực đỉnh ngày hôm trước (p1D High) và thanh khoản đỉnh swing.'),
      mkPlan('buy_pivot', 'long', 'MUA (BUY) tại điểm xoay (Pivot Point)', pivotR - zoneHalf * 0.45, pivotR + zoneHalf * 0.45, pivotR - slBuf * 0.85, round((rs1Lo + rs1Hi) / 2), round((rs2Lo + rs2Hi) / 2), 'Khi có nến đóng cửa phản ứng tăng (bullish reaction) tại điểm xoay trong ngày.'),
      mkPlan('buy_sp1', 'long', 'MUA (BUY) tại hỗ trợ cấu trúc / p1D Low (SP1)', sp1Lo, sp1Hi, sp1Lo - slBuf, pivotR, round((rs1Lo + rs1Hi) / 2), 'Khi có nến đóng cửa xác nhận tăng tại hỗ trợ cấu trúc và đáy ngày hôm trước (p1D Low).')
    ];

    // AUTO-LOCK ("CHỐT LUÔN") nếu phát hiện nến ĐÃ ĐÓNG phản ứng tại bất kỳ vùng quan trọng nào
    const lockedMap = _aeLoadLocked();
    const confirmedHit = plans.find(p => p.confirmed && p.triggerTime);
    if (confirmedHit) {
      const lockKey = `${sym}_${confirmedHit.id}_${confirmedHit.triggerTime}`;
      if (!lockedMap[sym] || lockedMap[sym].lockKey !== lockKey) {
        const entryPx = confirmedHit.triggerPrice || confirmedHit.mid;
        const r = Math.max(1e-6, Math.abs(entryPx - confirmedHit.sl));
        lockedMap[sym] = {
          lockKey,
          sym,
          planId: confirmedHit.id,
          side: confirmedHit.side,
          title: confirmedHit.title,
          zone: `${fmtP(confirmedHit.lo, sym)}–${fmtP(confirmedHit.hi, sym)}`,
          entry: round(entryPx),
          sl: confirmedHit.sl,
          tp1: confirmedHit.tp1,
          tp2: confirmedHit.tp2,
          rr1: Number((Math.abs(confirmedHit.tp1 - entryPx) / r).toFixed(2)),
          rr2: Number((Math.abs(confirmedHit.tp2 - entryPx) / r).toFixed(2)),
          tfLbl: confirmedHit.triggerTf || 'M15',
          rxNote: confirmedHit.rxNote,
          lockedAt: confirmedHit.triggerTime,
          status: 'open'
        };
        _aeSaveLocked(lockedMap);
      }
    }
    const lockedNow = lockedMap[sym] ? _aeSyncLockedOutcome(sym, lockedMap[sym], m15, cur) : null;
    if (lockedNow && lockedMap[sym] && lockedNow.status !== lockedMap[sym].status) {
      lockedMap[sym].status = lockedNow.status;
      lockedMap[sym].exitPrice = lockedNow.exitPrice;
      lockedMap[sym].closeReason = lockedNow.closeReason;
      _aeSaveLocked(lockedMap);
    }

    const levels = {
      res: [
        { lbl: 'RS1 (Hỗ trợ cũ vỡ)', val: `${fmtP(rs1Lo, sym)}–${fmtP(rs1Hi, sym)}` },
        { lbl: 'RS2 (p1D High / Swing High)', val: `${fmtP(rs2Lo, sym)}–${fmtP(rs2Hi, sym)}` },
        { lbl: hasLiveFvg ? 'FVG H1 chưa lấp' : 'Vùng FVG dự kiến', val: `${fmtP(fvgLo, sym)}–${fmtP(fvgHi, sym)}` },
        { lbl: 'Equal Highs (Thanh khoản)', val: `${fmtP(eqhPrice, sym)}` }
      ],
      sup: [
        { lbl: 'Pivot Point (Điểm xoay)', val: `${fmtP(pivotR, sym)}` },
        { lbl: 'SP1 (p1D Low / Swing Low)', val: `${fmtP(sp1Lo, sym)}–${fmtP(sp1Hi, sym)}` },
        { lbl: 'SP2 (Hỗ trợ cấu trúc)', val: `${fmtP(sp2Price, sym)}` },
        { lbl: 'Strong Low (Đáy mạnh)', val: `${fmtP(strongLow, sym)}` }
      ]
    };

    // Tạo câu nhận định súc tích từ nến H1 & M15 đóng cửa
    const candleComment = [
      h1Desc ? `<b>H1 đóng (${fmtTimeUtc7(h1Desc.t)}):</b> ${h1Desc.pattern} (thân ${h1Desc.bodyPct}% · râu trên ${h1Desc.upWickPct}% / dưới ${h1Desc.dnWickPct}%) — đóng tại <b>${fmtP(h1Desc.c, sym)}</b> (${h1Desc.c >= pivotR ? 'TRÊN' : 'DƯỚI'} Pivot ${fmtP(pivotR, sym)}).` : '',
      m15Desc ? `<b>M15 đóng (${fmtTimeUtc7(m15Desc.t)}):</b> ${m15Desc.pattern} (thân ${m15Desc.bodyPct}% · râu trên ${m15Desc.upWickPct}% / dưới ${m15Desc.dnWickPct}%) — đóng tại <b>${fmtP(m15Desc.c, sym)}</b>.` : ''
    ].filter(Boolean).join('<br/>');

    const dateStr = new Date().toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
    return {
      sym, dec, cur: round(cur), h1Bias, pivot: pivotR, abovePivot,
      h1ClosedBelowPivot, h1RetestFailed, chasingWarn, plans, levels,
      dateStr, hasLiveFvg, h1Desc, m15Desc, candleComment, lockedNow
    };
  }

  function _aeBuildCopyText(plan) {
    const symLbl = typeof symMeta === 'function' ? symMeta(plan.sym).label : plan.sym;
    const biasTxt = plan.h1Bias === 'bearish' ? 'GIẢM (Bearish)' : (plan.h1Bias === 'bullish' ? 'TĂNG (Bullish)' : 'SIDEWAY');
    const lockLine = plan.lockedNow
      ? `\n🔒 ĐÃ CHỐT LỆNH: ${plan.lockedNow.side === 'short' ? 'SELL' : 'BUY'} @ ${fmtP(plan.lockedNow.entry, plan.sym)} | SL: ${fmtP(plan.lockedNow.sl, plan.sym)} | TP1: ${fmtP(plan.lockedNow.tp1, plan.sym)} (${plan.lockedNow.rr1}R) — ${plan.lockedNow.rxNote}\n`
      : '';
    return [
      `🟡 DỰ BÁO XU HƯỚNG AE TRADING (${symLbl})`,
      `${plan.dateStr}`,
      lockLine,
      `Giá hiện tại: ${fmtP(plan.cur, plan.sym)} · Cấu trúc H1: ${biasTxt}.`,
      plan.h1Desc ? `• Nến H1 đóng: ${plan.h1Desc.pattern} (thân ${plan.h1Desc.bodyPct}%, đóng ${fmtP(plan.h1Desc.c, plan.sym)})` : '',
      plan.m15Desc ? `• Nến M15 đóng: ${plan.m15Desc.pattern} (thân ${plan.m15Desc.bodyPct}%, đóng ${fmtP(plan.m15Desc.c, plan.sym)})` : '',
      ``,
      `Kháng cự: ${plan.levels.res.map(x => `${x.val} (${x.lbl})`).join(' → ')}`,
      `Hỗ trợ: ${plan.levels.sup.map(x => `${x.val} (${x.lbl})`).join(' → ')}`,
      ``,
      `🚀 CHIẾN LƯỢC GIAO DỊCH`,
      ...plan.plans.map(p => `${p.side === 'short' ? '✅ BÁN (SELL)' : '✅ MUA (BUY)'} tại ${fmtP(p.lo, plan.sym)}–${fmtP(p.hi, plan.sym)}\n${p.desc}\nSL: ${fmtP(p.sl, plan.sym)} | TP1: ${fmtP(p.tp1, plan.sym)} (${p.rr1}R)`),
      ``,
      `⚠️ Lưu ý: Nếu nến H1 đóng cửa dưới ${fmtP(plan.pivot, plan.sym)} và retest thất bại, chuyển sang ưu tiên SHORT. Tránh đuổi giá giữa các mức quan trọng.`
    ].filter(Boolean).join('\n');
  }

  function renderSignalHistoryCard() {
    const listBox = $('#shList');
    const sumBox = $('#shSummary');
    const badge = $('#shWinBadge');
    if (!listBox || !sumBox) return;

    if (state.shSym !== 'BTCUSDT' && state.shSym !== 'PAXGUSDT') state.shSym = state.sym || 'PAXGUSDT';
    $$('.sh-sym-btn').forEach(b => b.classList.toggle('active', b.dataset.shsym === state.shSym));
    const sym = state.shSym;
    const plan = buildAeTradingDailyPlan(sym);

    if (!plan) {
      if (badge) { badge.className = 'acc-pill mid'; badge.textContent = 'Đang tải H1…'; }
      sumBox.innerHTML = `<div style="font-size:10px;color:var(--text-3);padding:6px">Đang tải dữ liệu nến H1/M15 để lập kế hoạch AE Trading…</div>`;
      listBox.innerHTML = '';
      return;
    }

    const activePlan = plan.plans.find(p => p.confirmed) || plan.plans.find(p => p.active);
    if (badge) {
      if (plan.lockedNow && plan.lockedNow.status === 'open') { badge.className = 'acc-pill high'; badge.textContent = `🔒 CHỐT ${plan.lockedNow.side === 'short' ? 'SELL' : 'BUY'}`; }
      else if (activePlan) { badge.className = 'acc-pill high'; badge.textContent = '● Đang phản ứng'; }
      else { badge.className = 'acc-pill mid'; badge.textContent = 'Tránh đuổi giá'; }
    }
    const pXau = sym === 'PAXGUSDT' ? plan : buildAeTradingDailyPlan('PAXGUSDT');
    const pBtc = sym === 'BTCUSDT' ? plan : buildAeTradingDailyPlan('BTCUSDT');
    if ($('#wrSymXau')) $('#wrSymXau').textContent = pXau ? (pXau.h1Bias === 'bearish' ? 'H1 GIẢM' : (pXau.h1Bias === 'bullish' ? 'H1 TĂNG' : 'RANGE')) : 'H1';
    if ($('#wrSymBtc')) $('#wrSymBtc').textContent = pBtc ? (pBtc.h1Bias === 'bearish' ? 'H1 GIẢM' : (pBtc.h1Bias === 'bullish' ? 'H1 TĂNG' : 'RANGE')) : 'H1';

    const biasCol = plan.h1Bias === 'bearish' ? 'var(--down)' : (plan.h1Bias === 'bullish' ? 'var(--up)' : 'var(--gold)');
    const biasLbl = plan.h1Bias === 'bearish' ? 'GIẢM (Bearish)' : (plan.h1Bias === 'bullish' ? 'TĂNG (Bullish)' : 'SIDEWAY');

    const flipAlertHtml = plan.h1RetestFailed
      ? `<div style="margin-top:5px;padding:5px 7px;border-radius:6px;background:rgba(220,38,38,0.12);border:1px solid rgba(220,38,38,0.35);color:var(--down);font-size:9.3px"><b>⚠ KỊCH BẢN ĐẢO CHIỀU KÍCH HOẠT:</b> Nến H1 đã đóng cửa dưới Pivot <b>${fmtP(plan.pivot, sym)}</b> — ưu tiên các vị thế <b>SELL</b> khi retest thất bại.</div>`
      : (plan.chasingWarn
        ? `<div style="margin-top:5px;padding:5px 7px;border-radius:6px;background:rgba(234,179,8,0.10);border:1px solid rgba(234,179,8,0.3);color:#b45309;font-size:9.3px"><b>⚠ Lưu ý:</b> Giá đang nằm giữa các vùng quan trọng — <b>tránh đuổi giá (chasing entries)</b>, kiên nhẫn chờ nến đóng cửa phản ứng.</div>`
        : `<div style="margin-top:5px;padding:5px 7px;border-radius:6px;background:rgba(22,163,74,0.10);border:1px solid rgba(22,163,74,0.3);color:var(--up);font-size:9.3px"><b>✓ Đang chạm vùng quan trọng:</b> Hệ thống đang theo dõi nến đóng cửa M15/H1 để <b>tự động chốt lệnh</b> khi có xác nhận.</div>`);

    const lk = plan.lockedNow;
    const lockedBannerHtml = lk ? `<div style="margin-top:6px;padding:7px 8px;border-radius:8px;border:1.5px solid ${lk.side === 'short' ? '#dc2626' : '#16a34a'};background:${lk.side === 'short' ? 'rgba(220,38,38,0.09)' : 'rgba(22,163,74,0.09)'};font-size:9.4px;line-height:1.45">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
        <b style="color:${lk.side === 'short' ? '#991b1b' : '#166534'}">🔒 ĐÃ CHỐT LỆNH ${lk.side === 'short' ? 'SELL' : 'BUY'} (${lk.tfLbl} đóng xác nhận)</b>
        <span style="font-size:8.6px;font-weight:700;padding:1px 6px;border-radius:999px;background:${lk.status === 'win' ? '#dcfce7' : (lk.status === 'loss' ? '#fee2e2' : '#fef3c7')};color:${lk.status === 'win' ? '#166534' : (lk.status === 'loss' ? '#991b1b' : '#92400e')}">${lk.status === 'win' ? 'WIN TP1 ✓' : (lk.status === 'loss' ? 'SL' : 'ĐANG MỞ')}</span>
      </div>
      <div style="margin-top:2px">Entry chốt: <b>${fmtP(lk.entry, sym)}</b> · SL: <b class="down">${fmtP(lk.sl, sym)}</b> · TP1: <b class="up">${fmtP(lk.tp1, sym)}</b> (${lk.rr1}R) · TP2: <b class="gold">${fmtP(lk.tp2, sym)}</b></div>
      <div style="margin-top:2px;font-size:8.8px;color:var(--text-2)">Lý do: <b>${lk.rxNote}</b> · Chênh lệch: <b class="${lk.delta >= 0 ? 'up' : 'down'}">${lk.delta >= 0 ? '+' : ''}${fmtP(lk.delta, sym)} giá</b> · <button type="button" id="btnAeClearLock" style="border:none;background:none;color:var(--down);text-decoration:underline;cursor:pointer;font-size:8.7px;padding:0">Bỏ chốt</button></div>
    </div>` : '';

    sumBox.innerHTML = `<div style="padding:7px 8px;border:1px solid var(--border);border-radius:8px;background:var(--surface-2,rgba(148,163,184,0.08));font-size:9.6px;line-height:1.45">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <span>Giá: <b>${fmtP(plan.cur, sym)}</b> · H1: <b style="color:${biasCol}">${biasLbl}</b></span>
        <div style="display:flex;gap:4px">
          <button type="button" id="btnAeDrawChart" style="font-size:8.8px;padding:2px 6px;border-radius:5px;border:1px solid var(--border);background:var(--bg-1);color:var(--text-1);cursor:pointer;font-weight:700">📐 Vẽ lên chart</button>
          <button type="button" id="btnCopyAePlan" style="font-size:8.8px;padding:2px 6px;border-radius:5px;border:1px solid var(--border);background:var(--bg-1);color:var(--text-1);cursor:pointer;font-weight:700">📋 Copy</button>
        </div>
      </div>
      <div style="margin-top:3px;color:var(--text-2)">
        Pivot: <b>${fmtP(plan.pivot, sym)}</b> — <b style="color:${plan.abovePivot ? 'var(--up)' : 'var(--down)'}">${plan.abovePivot ? 'TRÊN PIVOT (canh hồi lên kháng cự)' : 'DƯỚI PIVOT (ưu tiên SELL khi retest lỗi)'}</b>
      </div>
      <div style="margin-top:4px;padding:5px 6px;border-radius:6px;background:var(--bg-1);border:1px solid var(--border);font-size:8.9px;color:var(--text-2);line-height:1.45">
        <div style="font-weight:700;margin-bottom:2px;color:var(--text-1)">🕯 Nhận định nến đã đóng cửa (không repaint):</div>
        ${plan.candleComment}
      </div>
      ${flipAlertHtml}
      ${lockedBannerHtml}
    </div>`;

    const _drawBtn = $('#btnAeDrawChart');
    if (_drawBtn) _drawBtn.onclick = () => _aeDrawLevelsOnChart(plan);

    const _clearLockBtn = $('#btnAeClearLock');
    if (_clearLockBtn) {
      _clearLockBtn.onclick = () => {
        const m = _aeLoadLocked();
        delete m[sym];
        _aeSaveLocked(m);
        toast('Đã bỏ kèo chốt hiện tại');
        renderSignalHistoryCard();
      };
    }

    const _copyBtn = $('#btnCopyAePlan');
    if (_copyBtn) {
      _copyBtn.onclick = () => {
        const txt = _aeBuildCopyText(plan);
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(txt).then(() => toast('Đã copy kế hoạch AE Trading!')).catch(() => toast('Không thể copy tự động'));
        } else {
          toast('Trình duyệt không hỗ trợ copy tự động');
        }
      };
    }

    const fltMode = state.shFilter || 'all';
    const confirmMode = state.shConfirmFilter || 'all';
    $$('.sh-flt-btn').forEach(b => b.classList.toggle('active', b.dataset.shflt === fltMode));

    if (fltMode === 'levels') {
      listBox.innerHTML = `<div style="display:grid;gap:6px;margin-top:6px">
        <div style="padding:7px 8px;border:1px solid rgba(220,38,38,0.28);border-radius:8px;background:rgba(220,38,38,0.05)">
          <div style="font-size:9.6px;font-weight:700;color:var(--down);margin-bottom:4px">🔴 Các vùng Kháng cự (Resistance)</div>
          ${plan.levels.res.map(r => `<div style="display:flex;justify-content:space-between;font-size:9.5px;padding:2px 0;border-bottom:1px dashed var(--border)"><span>${r.lbl}</span><b>${r.val}</b></div>`).join('')}
        </div>
        <div style="padding:7px 8px;border:1px solid rgba(22,163,74,0.28);border-radius:8px;background:rgba(22,163,74,0.05)">
          <div style="font-size:9.6px;font-weight:700;color:var(--up);margin-bottom:4px">🟢 Các vùng Hỗ trợ (Support)</div>
          ${plan.levels.sup.map(r => `<div style="display:flex;justify-content:space-between;font-size:9.5px;padding:2px 0;border-bottom:1px dashed var(--border)"><span>${r.lbl}</span><b>${r.val}</b></div>`).join('')}
        </div>
      </div>`;
      return;
    }

    const confirmCounts = {
      all: plan.plans.length,
      rejection: plan.plans.filter(p => p.confirmStatus === 'rejection').length,
      acceptance: plan.plans.filter(p => p.confirmStatus === 'acceptance').length,
      waiting: plan.plans.filter(p => p.confirmStatus === 'waiting').length
    };
    const confirmBar = `<div class="sh-confirm-filter" style="display:flex;gap:5px;flex-wrap:wrap;margin:6px 0 7px">
      ${[
        ['all', `Tất cả (${confirmCounts.all})`],
        ['rejection', `Rejection (${confirmCounts.rejection})`],
        ['acceptance', `Acceptance (${confirmCounts.acceptance})`],
        ['waiting', `Chờ xác nhận (${confirmCounts.waiting})`]
      ].map(([key, label]) => `<button type="button" class="sh-confirm-btn ${confirmMode === key ? 'active' : ''}" data-shconfirm="${key}" style="border:1px solid var(--border);border-radius:7px;padding:5px 8px;font-size:9px;font-weight:700;background:${confirmMode === key ? 'var(--gold)' : 'var(--bg-1)'};color:${confirmMode === key ? '#fff' : 'var(--text-2)'};cursor:pointer">${label}</button>`).join('')}
    </div>`;
    const showPlans = plan.plans.filter(p => {
      const sideOk = fltMode === 'all' || p.side === fltMode;
      const confirmOk = confirmMode === 'all' || p.confirmStatus === confirmMode;
      return sideOk && confirmOk;
    });
    listBox.innerHTML = confirmBar + (showPlans.length ? showPlans.map(p => {
      const sideCls = p.side === 'short' ? 'down' : 'up';
      const borderCol = p.confirmed ? (p.side === 'short' ? '#dc2626' : '#16a34a') : (p.accepted ? '#b45309' : (p.active ? '#d97706' : 'var(--border)'));
      const stTxt = p.confirmed ? '✓ REJECTION' : (p.accepted ? '⚠ ACCEPTANCE · VÔ HIỆU' : (p.active ? 'ĐANG CHẠM VÙNG' : p.distLbl));
      const stBg = p.confirmed ? (p.side === 'short' ? '#fee2e2' : '#dcfce7') : (p.accepted ? '#fef3c7' : (p.active ? '#fef3c7' : 'var(--bg-2)'));
      const stCol = p.confirmed ? (p.side === 'short' ? '#991b1b' : '#166534') : (p.accepted || p.active ? '#92400e' : 'var(--text-3)');
      const timeLine = p.triggerTime ? ` · Thời gian đóng: <b>${fmtTimeUtc7(p.triggerTime)}</b> · Giá đóng: <b>${fmtP(p.triggerPrice, sym)}</b>` : '';
      return `<div class="sh-row ${p.active ? 'open' : 'pending'}" style="border-left:3px solid ${borderCol}">
        <div class="sh-top">
          <b><span class="${sideCls}">${p.side === 'short' ? 'SELL' : 'BUY'}</span> · ${fmtP(p.lo, sym)}–${fmtP(p.hi, sym)}</b>
          <span style="font-size:8.7px;font-weight:700;padding:1px 6px;border-radius:999px;background:${stBg};color:${stCol}">${stTxt}</span>
        </div>
        <div style="font-size:9.4px;font-weight:700;margin:2px 0">${p.title}</div>
        <div style="font-size:9px;color:var(--text-2);line-height:1.4;margin-bottom:4px">${p.desc}</div>
        <div class="sh-tp-grid">
          <div class="sh-tp-cell"><span>SL</span><b class="down">${fmtP(p.sl, sym)}</b><small>Dừng lỗ</small></div>
          <div class="sh-tp-cell"><span>TP1</span><b class="up">${fmtP(p.tp1, sym)}</b><small>${p.rr1}R</small></div>
          <div class="sh-tp-cell"><span>TP2</span><b class="gold">${fmtP(p.tp2, sym)}</b><small>${p.rr2}R</small></div>
        </div>
        <div style="margin-top:3px;font-size:8.8px;color:${p.confirmed ? sideCls : (p.accepted ? '#b45309' : 'var(--text-3)')}">
          M15 đóng cửa: <b>${p.rxNote}</b>${timeLine}
        </div>
      </div>`;
    }).join('') : `<div style="font-size:10px;color:var(--text-3);padding:10px;text-align:center">Không có setup phù hợp bộ lọc xác nhận M15.</div>`);
    $$('#shList [data-shconfirm]').forEach(btn => btn.addEventListener('click', () => {
      state.shConfirmFilter = btn.dataset.shconfirm;
      renderSignalHistoryCard();
    }));
  }

  // ==================== PAPER TRADING ====================

  // ==================== AUTO PAPER BOTS (XAU & BTC) ====================
  function ensureAutoBots() {
    if (!state.autoPaper) state.autoPaper = {};
    for (const sym of ['PAXGUSDT', 'BTCUSDT']) {
      if (!state.autoPaper[sym]) {
        state.autoPaper[sym] = { enabled: true, setup: 'unified', balance: 10000, riskPct: 1, open: null, hist: [], lastBarT: 0 };
      }
    }
  }
  function saveAutoBots() { storage.set('t49_autopaper_v39', state.autoPaper); }

  function closeAutoBotOrder(sym, closePrice, reasonTag) {
    ensureAutoBots();
    const bot = state.autoPaper[sym];
    if (!bot.open) return;
    const o = bot.open;
    const pnl = (o.side === 'long' ? closePrice - o.entry : o.entry - closePrice) * o.qty;
    bot.balance = +(bot.balance + pnl).toFixed(2);
    bot.hist.unshift({ ...o, closePrice, pnl, reason: reasonTag, closeTime: Date.now() });
    if (bot.hist.length > 500) bot.hist.pop();
    bot.open = null;
    saveAutoBots();
    toast(`🤖 Bot ${symMeta(sym).label} ${reasonTag}: ${pnl >= 0 ? '+$' : '-$'}${Math.abs(pnl).toFixed(2)}`);
  }

  function runAutoBots() {
    ensureAutoBots();
    for (const sym of ['PAXGUSDT', 'BTCUSDT']) {
      const bot = state.autoPaper[sym];
      const curArr = state.candles[keyOf(sym, '15m')] || state.candles[keyOf(sym, '1h')] || state.candles[keyOf(sym, state.tf)] || [];
      const lastBar = curArr[curArr.length - 1];
      const curPrice = state.ticker[sym]?.price || lastBar?.c;
      if (!Number.isFinite(curPrice) || curPrice <= 0) continue;

      // 1. V4.1: Giữ lệnh qua ngày cho CẢ XAU & BTC; chỉ đóng cuối tuần khi qua 00:00 UTC Thứ Hai
      if (bot.open) {
        const o = bot.open;
        if (o.setup !== 'smc_m15' && utcWeekKey(o.openTime || o.barT) !== utcWeekKey(Date.now())) {
          closeAutoBotOrder(sym, curPrice, 'Đóng cuối tuần (00:00 UTC)');
          continue;
        }
        const hi = Math.max(curPrice, lastBar && lastBar.t >= (o.barT || 0) ? lastBar.h : curPrice);
        const lo = Math.min(curPrice, lastBar && lastBar.t >= (o.barT || 0) ? lastBar.l : curPrice);
        // V5.3: Bỏ kéo SL về BE — bot tự chạy tới khi đạt ít nhất TP1 hoặc chạm SL gốc
        if (o.side === 'long') {
          if (lo <= o.sl) closeAutoBotOrder(sym, o.sl, 'SL');
          else if (hi >= o.tp1) closeAutoBotOrder(sym, o.tp1, 'TP1');
        } else {
          if (hi >= o.sl) closeAutoBotOrder(sym, o.sl, 'SL');
          else if (lo <= o.tp1) closeAutoBotOrder(sym, o.tp1, 'TP1');
        }
        continue;
      }

      // 2. If enabled and no open order, scan signals and auto-open on VALID signal
      if (!bot.enabled) continue;
      const tfs = ['1h', '15m'].filter((v) => isSignalTfAllowed(v));
      for (const tf of tfs) {
        const sig = evaluateSignal(sym, tf);
        if (!sig || sig.status !== 'valid') continue;
        const sArr = state.candles[keyOf(sym, tf)] || [];
        const sBarT = sArr.length ? sArr[sArr.length - 1].t : 0;
        if (sBarT && sBarT === bot.lastBarT) break;
        const dist = Math.abs(sig.entry - sig.sl);
        if (!dist) continue;
        const contract = symMeta(sym).contract || 1;
        const lot = BOT_FIXED_LOT;
        const qty = lot * contract;
        const riskUsd = dist * qty;
        const _bArr = state.candles[keyOf(sym, tf)] || [];
        const _fibBot = getFibRetracementTargets(sym, _bArr, Math.max(0, _bArr.length - 1), sig.side === 'long', sig.entry, BOT_MIN_PROFIT_USD);
        const _pivBot = { tp1: _fibBot.tp1, tp2: _fibBot.tp2, tp3: _fibBot.tp3, tpTag: _fibBot.tpLabel };
        bot.open = {
          id: uid(), sym, tf, side: sig.side,
          entry: sig.entry, sl: sig.sl, tp1: _pivBot.tp1, tp2: _pivBot.tp2, tp3: _pivBot.tp3,
          tpLabel: _pivBot.tpTag,
          lot, qty, riskUsd, barT: sBarT, openTime: Date.now()
        };
        bot.lastBarT = sBarT;
        logLiveSignalIfValid(sig);
        saveAutoBots();
        toast(`🤖 Bot ${symMeta(sym).label} tự mở ${sig.side.toUpperCase()} (${TF_LBL[tf]})`);
        break;
      }
    }
  }


  // V9.8: Smart SL/TP Audit helper (SL/ATR ratio & chuẩn mã trạng thái)
  function evaluateSlTpAuditV98(sig, atrVal, atrTf = '1h') {
    const entry = Number(sig.entry);
    const sl = Number(sig.sl);
    const tp1 = Number(sig.tp1);
    if (!Number.isFinite(entry) || !Number.isFinite(sl) || !Number.isFinite(atrVal) || atrVal <= 0) {
      return { sl_atr_ratio: null, sl_class: 'UNKNOWN', tp_sl_status: 'UNKNOWN', label: 'Chưa đủ ATR' };
    }
    const slDist = Math.abs(entry - sl);
    const ratio = +(slDist / atrVal).toFixed(2);
    const rr1 = (Number.isFinite(tp1) && slDist > 0) ? +(Math.abs(tp1 - entry) / slDist).toFixed(2) : null;
    let sl_class = 'SL_TARGET', tp_sl_status = 'VALID_SIGNAL', label = `SL/ATR ${ratio} (${atrTf.toUpperCase()} chuẩn)`;
    if (ratio < 0.50) { sl_class = 'SL_TOO_TIGHT'; tp_sl_status = 'SL_TOO_TIGHT'; label = `SL quá sát (${ratio} ATR < 0.50)`; }
    else if (ratio < 0.80) { sl_class = 'SL_TIGHT'; label = `SL sát (${ratio} ATR)`; }
    else if (ratio > 2.00) { sl_class = 'SL_TOO_WIDE'; tp_sl_status = 'SL_TOO_WIDE'; label = `SL quá rộng (${ratio} ATR > 2.00)`; }
    else if (ratio > 1.50) { sl_class = 'SL_WIDE'; label = `SL rộng (${ratio} ATR)`; }
    if (tp_sl_status === 'VALID_SIGNAL' && rr1 != null && rr1 < 1.20) {
      tp_sl_status = 'TP_TOO_CLOSE';
      label += ` · TP1 ${rr1}R < 1.20`;
    }
    return { sl_atr_ratio: ratio, sl_class, tp_sl_status, rr1, label };
  }

  // V9.8: Mở bảng lịch sử lệnh theo từng phương pháp + Tổng lợi nhuận tính theo giá
  function showBotMethodHistoryModalV98(methodKey, methodLabel) {
    const card = $('#botMethodHistCard');
    const title = $('#bmhTitle');
    const body = $('#bmhBody');
    if (!card || !title || !body) return;
    card.style.display = 'block';
    title.textContent = `📜 Lịch sử · ${methodLabel}`;

    let orders = [];
    const _bmhSyms = [state.sym || 'PAXGUSDT'];
    for (const sym of _bmhSyms) {
      let arr = [];
      if (methodKey === 'smc') arr = buildSmcSignalsForSym(sym, 100);
      else if (methodKey === 'fvg_h1') arr = buildFvgH1SignalsForSym(sym, 100);
      else if (methodKey === 'h1_div') arr = buildH1DivSignalsForSym(sym, 100);
      else if (methodKey === 'intraday') arr = buildIntradaySignalsForSym(sym, 100);
      else arr = (buildRecentSignalHistoryForSym(sym, 100, methodKey) || []);
      for (const s of arr) orders.push({ ...s, sym: s.sym || sym });
    }
    orders.sort((a, b) => (b.time || 0) - (a.time || 0));

    const closed = orders.filter(x => x.status === 'win' || x.status === 'loss');
    const wins = closed.filter(x => x.status === 'win').length;
    const losses = closed.filter(x => x.status === 'loss').length;
    const wr = closed.length ? Math.round((wins / closed.length) * 100) : 0;

    // Tổng lợi nhuận tính theo GIÁ (tách XAU & BTC cho chính xác đơn vị giá)
    const sumPtsBySym = (sym) => closed
      .filter(x => x.sym === sym)
      .reduce((acc, x) => {
        const isL = x.side === 'long';
        const cp = Number(x.closePrice != null ? x.closePrice : (x.status === 'win' ? x.tp1 : x.sl));
        const d = Number.isFinite(Number(x.priceDelta)) ? Number(x.priceDelta) : (isL ? cp - x.entry : x.entry - cp);
        return acc + (Number.isFinite(d) ? d : 0);
      }, 0);
    const xauPts = sumPtsBySym('PAXGUSDT');
    const btcPts = sumPtsBySym('BTCUSDT');
    const totalUsd = closed.reduce((acc, x) => {
      const ct = symMeta(x.sym).contract || 1;
      const isL = x.side === 'long';
      const cp = Number(x.closePrice != null ? x.closePrice : (x.status === 'win' ? x.tp1 : x.sl));
      const d = Number.isFinite(Number(x.priceDelta)) ? Number(x.priceDelta) : (isL ? cp - x.entry : x.entry - cp);
      return acc + (Number.isFinite(d) ? d : 0) * BOT_FIXED_LOT * ct;
    }, 0);

    const rowsHtml = orders.slice(0, 60).map(o => {
      const isL = o.side === 'long';
      const cp = o.closePrice != null ? Number(o.closePrice) : null;
      const d = Number.isFinite(Number(o.priceDelta))
        ? Number(o.priceDelta)
        : (cp != null ? (isL ? cp - o.entry : o.entry - cp) : null);
      const ptsTxt = d != null ? `${d >= 0 ? '+' : ''}${d.toFixed(2)} giá` : (o.status === 'pending' ? 'Chờ khớp' : 'Đang mở');
      const dCls = d != null ? (d >= 0 ? 'up' : 'down') : '';
      return `<div class="kv-row" style="align-items:flex-start;padding:4px 0">
        <span style="font-size:10px;line-height:1.35">
          <b>${symMeta(o.sym).label}</b> <span class="${isL ? 'up' : 'down'}">${isL ? 'BUY' : 'SELL'}</span> · <b>${String(o.status).toUpperCase()}</b><br>
          <small style="color:var(--text-3)">E ${fmtP(o.entry, o.sym)} → ${cp != null ? fmtP(cp, o.sym) : '—'} · ${o.closeReason || '—'}</small><br>
          <small style="color:var(--text-3)">🕒 ${fmtTimeUtc7(o.time)}</small>
        </span>
        <b class="${dCls}" style="font-size:10.5px;white-space:nowrap">${ptsTxt}</b>
      </div>`;
    }).join('');

    body.innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-bottom:6px;font-size:10px">
        <div style="padding:5px 7px;border-radius:5px;background:var(--bg-2)">
          <div style="color:var(--text-3)">XAUUSD (Tổng giá)</div>
          <b class="${xauPts >= 0 ? 'up' : 'down'}">${xauPts >= 0 ? '+' : ''}${xauPts.toFixed(2)} giá</b>
        </div>
        <div style="padding:5px 7px;border-radius:5px;background:var(--bg-2)">
          <div style="color:var(--text-3)">Số lệnh (Mở / Chờ)</div>
          <b>${orders.filter(x => x.status === 'open').length} / ${orders.filter(x => x.status === 'pending').length}</b>
        </div>
        <div style="padding:5px 7px;border-radius:5px;background:var(--bg-2)">
          <div style="color:var(--text-3)">Win / Loss (WR)</div>
          <b class="gold">${wins}W / ${losses}L (${wr}%)</b>
        </div>
        <div style="padding:5px 7px;border-radius:5px;background:var(--bg-2)">
          <div style="color:var(--text-3)">Quy đổi (0.005 lot)</div>
          <b class="${totalUsd >= 0 ? 'up' : 'down'}">${totalUsd >= 0 ? '+$' : '-$'}${Math.abs(totalUsd).toFixed(2)}</b>
        </div>
      </div>
      <div style="max-height:260px;overflow-y:auto;border-top:1px solid var(--border);padding-top:4px">
        ${rowsHtml || '<div style="font-size:10.5px;color:var(--text-3);padding:8px 0">Chưa có lệnh cho phương pháp này.</div>'}
      </div>
    `;
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function syncAutoBotFromAllSignals(botObj, sym) {
    const riskPct = botObj.riskPct || 1;
    const curWk = utcWeekKey(Date.now());
    const _intradayRaw = buildIntradaySignalsForSym(sym, 100);
    const _fibRaw = [];
    const _fvgH1Raw = (typeof buildFvgH1SignalsForSym === 'function' ? buildFvgH1SignalsForSym(sym, 100) : []).map(x => ({
      ...x,
      setup: 'fvg_h1',
      srcSetupLbl: 'FVG H1'
    }));
    const _smcRaw = (typeof buildSmcSignalsForSym === 'function' ? buildSmcSignalsForSym(sym, 100) : []).map(x => ({
      ...x,
      setup: 'smc',
      srcSetupLbl: 'SMC'
    }));
    // V10.3: Khử trùng triệt để khi đồng bộ Bot (tránh tính lặp FVG H1 / SMC / Fib đã nằm trong Intraday)
    const _seenBotSync = new Set();
    const allRaw = [];
    for (const x of [..._intradayRaw, ..._fibRaw, ..._fvgH1Raw, ..._smcRaw]) {
      if (!x || x.status === 'expired') continue;
      const _idKey = x.id || `${sym}_${x.side}_${x.time || 0}_${Math.round((Number(x.entry) || 0) * 10)}`;
      const _geoKey = `${sym}_${x.side}_${Math.round((Number(x.entry) || 0) * 10)}_${Math.round((x.time || 0) / 900000)}`;
      if (_seenBotSync.has(_idKey) || _seenBotSync.has(_geoKey)) continue;
      _seenBotSync.add(_idKey);
      _seenBotSync.add(_geoKey);
      allRaw.push(x);
    }
    // Tự động lưu hiệu quả các tuần cũ trong lịch sử để so sánh với tuần hiện tại
    const prevWeeks = {};
    for (const s of allRaw) {
      const wk = utcWeekKey(s.time || Date.now());
      if (wk !== curWk) {
        if (!prevWeeks[wk]) prevWeeks[wk] = [];
        prevWeeks[wk].push(s);
      }
    }
    const arch = getBotWeeklyArchive();
    let archChanged = false;
    const contractA = symMeta(sym).contract || 1;
    for (const [wk, list] of Object.entries(prevWeeks)) {
      let existing = arch.find(a => a.week === wk);
      if (!existing) { existing = { week: wk, savedAt: Date.now(), bots: {} }; arch.push(existing); archChanged = true; }
      const closed = list.filter(x => x.status === 'win' || x.status === 'loss');
      let wBal = 10000, wHist = [];
      for (const s of closed) {
        const isL = s.side === 'long';
        const q = BOT_FIXED_LOT * contractA;
        const cp = Number(s.closePrice != null ? s.closePrice : (s.status === 'win' ? s.tp1 : s.sl));
        const pnl = (isL ? cp - s.entry : s.entry - cp) * q;
        wBal += pnl;
        wHist.push({ pnl });
      }
      const wins = wHist.filter(x => x.pnl > 0).length;
      const st = calcPerfStats(wHist);
      existing.bots[sym] = {
        trades: wHist.length,
        wins,
        losses: wHist.length - wins,
        wr: wHist.length ? Math.round((wins / wHist.length) * 100) : 0,
        pnl: +(st.totalPnl || 0).toFixed(2),
        pf: st.pf,
        maxDd: st.maxDd,
        balance: +wBal.toFixed(2)
      };
      archChanged = true;
    }
    if (archChanged) {
      arch.sort((a, b) => (b.week || '').localeCompare(a.week || ''));
      saveBotWeeklyArchive(arch);
    }
    const allSigs = allRaw.filter(x => utcWeekKey(x.time || Date.now()) === curWk);
    // Sắp xếp cũ -> mới để tính số dư lũy kế chính xác
    const chrono = [...allSigs].sort((a, b) => (a.time || 0) - (b.time || 0));
    let bal = 10000;
    const hist = [];
    const openList = [];
    for (const s of chrono) {
      const isLong = s.side === 'long';
      const entry = Number(s.entry) || 0;
      const sl = Number(s.sl) || entry;
      const slDist = Math.max(1e-6, Math.abs(entry - sl));
      const contract = symMeta(sym).contract || 1;
      const lot = BOT_FIXED_LOT; // V5.3: Bot đi lot cố định 0.005
      const qty = lot * contract;
      const riskUsd = Math.max(1e-6, slDist * qty);
      if (s.status === 'win' || s.status === 'loss') {
        const closeP = Number(s.closePrice != null ? s.closePrice : (s.status === 'win' ? s.tp1 : s.sl));
        let pnl = (isLong ? closeP - entry : entry - closeP) * qty;
        if (s.status === 'win' && pnl <= 0) pnl = riskUsd * (Number(s.rr1 || s.rr || 1.2));
        if (s.status === 'loss' && pnl >= 0) pnl = -riskUsd;
        bal = Math.max(100, bal + pnl);
        hist.unshift({
          id: s.id || uid(),
          sym,
          tf: s.tf || '15m',
          setup: s.setup || 'intraday',
          srcSetupLbl: s.srcSetupLbl || (s.setup === 'm5_h1' ? 'M5·H1' : (s.setup === 'h1' ? 'H2' : 'H4')),
          side: s.side,
          entry, sl,
          tp1: s.tp1, tp2: s.tp2, tp3: s.tp3,
          lot, qty,
          closePrice: closeP,
          reason: s.closeReason || (s.status === 'win' ? (s.hitTp3 ? 'TP3' : (s.hitTp2 ? 'TP2' : 'TP1')) : 'SL'),
          pnl: +pnl.toFixed(2),
          openTime: s.time,
          closeTime: s.closeTime || s.time,
          ictTag: s.ictTag || ''
        });
      } else if (s.status === 'open' || s.status === 'pending') {
        openList.unshift({
          id: s.id || uid(),
          sym,
          tf: s.tf || '15m',
          setup: s.setup || 'intraday',
          srcSetupLbl: s.srcSetupLbl || (s.setup === 'm5_h1' ? 'M5·H1' : (s.setup === 'h1' ? 'H2' : 'H4')),
          side: s.side,
          status: s.status,
          entry, sl,
          tp1: s.tp1, tp2: s.tp2, tp3: s.tp3,
          lot, qty,
          openTime: s.time,
          barT: s.time,
          ictTag: s.ictTag || ''
        });
      }
    }
    openList.sort((a, b) => (a.status === 'pending' ? 1 : 0) - (b.status === 'pending' ? 1 : 0) || (b.openTime || 0) - (a.openTime || 0));
    if (sym === 'BTCUSDT' && openList.length > 1) {
      const firstOpen = openList.find(x => x.status !== 'pending');
      openList.splice(0, openList.length, firstOpen || openList[0]);
    }
    botObj.balance = +bal.toFixed(2);
    botObj.hist = hist;
    botObj.openList = openList;
    botObj.open = openList.find(o => o.status !== 'pending') || null;
  }

  // V4.3: Quét đủ TOÀN BỘ 6 tháng nến 1H (≈4,320 nến) dùng ATR H4 chốt lãi để báo cáo Tuần/Tháng đủ ~26 tuần & 6 tháng
  function buildFull6MonthTradesForSym(sym) {
    const out = [];
    const seenIds = new Set();
    // 1. Lấy các lệnh Intraday gần đây (M15/M5 độ phân giải cao)
    const recent = buildIntradaySignalsForSym(sym, 300).filter(x => x.status === 'win' || x.status === 'loss');
    let oldestRecentT = Date.now();
    for (const r of recent) {
      if ((r.time || 0) < oldestRecentT) oldestRecentT = r.time;
      seenIds.add(r.id || `${sym}_${r.time}`);
      out.push({
        id: r.id || `${sym}_${r.time}`,
        sym,
        tf: r.tf || '15m',
        srcSetupLbl: r.srcSetupLbl || (r.setup === 'm5_h1' ? 'M5·H1' : (r.setup === 'h1' ? 'M15·H2' : 'M15·H4')),
        side: r.side,
        entry: Number(r.entry),
        sl: Number(r.sl),
        tp1: Number(r.tp1),
        tp2: Number(r.tp2 || r.tp1),
        tp3: Number(r.tp3 || r.tp2 || r.tp1),
        closePrice: Number(r.closePrice != null ? r.closePrice : (r.status === 'win' ? r.tp1 : r.sl)),
        closeTime: r.closeTime || r.time,
        closeReason: r.closeReason || (r.status === 'win' ? 'TP1' : 'SL'),
        status: r.status,
        time: r.time || Date.now()
      });
    }
    // 2. Backfill quá khứ từ toàn bộ chuỗi 1H (6 tháng) trước oldestRecentT (chốt lãi theo ATR H4)
    const h1 = state.candles[keyOf(sym, '1h')] || [];
    const h4 = state.candles[keyOf(sym, '4h')] || [];
    if (h1.length >= 60) {
      const atr1 = calcATR(h1, 14);
      const ema20 = calcEMA(h1, 20);
      const ema50 = calcEMA(h1, 50);
      const rsi1 = calcRSI(h1, 14);
      const h4AtrArr = h4.length >= 20 ? calcATR(h4, 14) : [];
      const h4AtrAt = (ts) => {
        for (let k = h4.length - 1; k >= 1; k--) {
          if (h4[k].t <= ts && h4AtrArr[k]) return h4AtrArr[k];
        }
        return null;
      };
      let lastI = -99;
      for (let i = 52; i < h1.length - 4; i++) {
        const c = h1[i], p = h1[i - 1];
        if (c.t >= oldestRecentT - 6 * 3600 * 1000) break;
        if (i - lastI < 10) continue;
        const hr7 = new Date(c.t + 7 * 3600 * 1000).getUTCHours();
        if (hr7 >= 1 && hr7 < 7) continue;
        const a1 = atr1[i] || (c.c * 0.004);
        const a4 = h4AtrAt(c.t) || (a1 * 2.0);
        const e20 = ema20[i] || c.c, e50 = ema50[i] || c.c, e50p = ema50[i - 6] || e50;
        const rsi = rsi1[i] || 50;
        const isLong = e20 >= e50;
        const hBias = getHtfBiasAtTime(h4, c.t);
        if ((hBias === 'up' && !isLong) || (hBias === 'dn' && isLong)) continue;
        const slopeOk = isLong ? (e50 >= e50p) : (e50 <= e50p);
        const rsiOk = isLong ? (rsi >= 38 && rsi <= 68) : (rsi <= 62 && rsi >= 32);
        const body = Math.abs(c.c - c.o);
        const rng = Math.max(1e-6, c.h - c.l);
        const conf = isLong
          ? (c.c > c.o && (body / rng >= 0.45 || c.c > p.h))
          : (c.c < c.o && (body / rng >= 0.45 || c.c < p.l));
        if (!(slopeOk && rsiOk && conf && Math.abs(c.c - e20) <= a1 * 1.8)) continue;
        const entry = c.c;
        const slDist = Math.max(entry * 0.0025, Math.min(entry * (sym === 'PAXGUSDT' ? 0.04 : 0.08), a4 * 0.95));
        const sl = isLong ? entry - slDist : entry + slDist;
        const _minTpD = getBotTpMinPriceDist(sym);
        const _tp1D = Math.max(slDist * 1.2, _minTpD);
        const tp1 = isLong ? entry + _tp1D : entry - _tp1D;
        const tp2 = isLong ? entry + _tp1D * 1.6 : entry - _tp1D * 1.6;
        const tp3 = isLong ? entry + _tp1D * 2.2 : entry - _tp1D * 2.2;
        let hitTp1 = false, status = null, closeP = entry, closeT = c.t, closeR = '';
        const wk0 = utcWeekKey(c.t);
        for (let j = i + 1; j < Math.min(h1.length, i + 120); j++) {
          const b = h1[j];
          if (utcWeekKey(b.t) !== wk0) {
            const ep = h1[j - 1] ? h1[j - 1].c : b.o;
            const d = isLong ? (ep - entry) : (entry - ep);
            closeP = ep; closeT = b.t; status = (hitTp1 || d >= 0) ? 'win' : 'loss'; closeR = 'Cuối tuần';
            break;
          }
          // V5.3: Bỏ kéo SL về BE — chạy đến khi đạt tối thiểu TP1 hoặc chạm SL gốc
          if (isLong) {
            if (b.h >= tp1) { hitTp1 = true; closeP = tp1; closeT = b.t; closeR = 'TP1'; status = 'win'; break; }
            if (b.l <= sl) { status = 'loss'; closeP = sl; closeT = b.t; closeR = 'SL'; break; }
          } else {
            if (b.l <= tp1) { hitTp1 = true; closeP = tp1; closeT = b.t; closeR = 'TP1'; status = 'win'; break; }
            if (b.h >= sl) { status = 'loss'; closeP = sl; closeT = b.t; closeR = 'SL'; break; }
          }
        }
        if (!status) continue;
        lastI = i;
        out.push({
          id: `6m_${sym}_${c.t}`,
          sym,
          tf: '15m',
          srcSetupLbl: 'M15·H4',
          side: isLong ? 'long' : 'short',
          entry, sl, tp1, tp2, tp3,
          closePrice: closeP,
          closeTime: closeT,
          closeReason: closeR,
          status,
          time: c.t
        });
      }
    }
    const _cutoff2m = Date.now() - 60 * 86400000;
    const _out2m = out.filter(x => (x.time || 0) >= _cutoff2m);
    _out2m.sort((a, b) => (b.time || 0) - (a.time || 0));
    return _out2m;
  }

  // ==================== V4.7: KEY LEVEL ENGINE (CANVAS + PHẢN ỨNG + NẾN XÁC NHẬN M15/M5) ====================
  function getKeyLevelsForSym(sym) {
    const isXau = sym === 'PAXGUSDT';
    const cur = state.ticker[sym]?.price || ((state.candles[keyOf(sym, '15m')] || []).slice(-1)[0]?.c) || 0;
    if (isXau) {
      return [
        { type: 'sell',  name: 'BÁN 2 · Đỉnh cấu trúc gần', short: 'KL BÁN 2', lo: 3712, hi: 3715, sl: 3725, note: 'Từ chối giảm tại đỉnh 3715' },
        { type: 'sell',  name: 'BÁN 1 · Kháng cự & FVG trên', short: 'KL BÁN 1', lo: 3691, hi: 3695, sl: 3704, note: 'Bearish rejection trong FVG' },
        { type: 'pivot', name: 'XOAY CẤU TRÚC · Structural Pivot', short: 'PIVOT 3660', lo: 3659, hi: 3661, sl: null, note: 'Giữ trên→Tăng H1 · Gãy dưới→canh FVG sâu' },
        { type: 'buy',   name: 'MUA 1 · FVG + Retest Trendline', short: 'KL MUA 1', lo: 3650, hi: 3653, sl: 3645, note: 'Phản ứng tăng sau phá trendline giảm' },
        { type: 'buy',   name: 'MUA 2 · Hỗ trợ cấu trúc sâu (FVG)', short: 'KL MUA 2', lo: 3635, hi: 3638, sl: 3625, note: 'Đợi xác nhận đảo chiều tại FVG sâu' }
      ];
    }
    const h1 = state.candles[keyOf(sym, '1h')] || [];
    const h4 = state.candles[keyOf(sym, '4h')] || h1;
    if (h4.length < 25 || !cur) return [];
    const win = h4.slice(-36);
    const hi = Math.max(...win.map(b => b.h));
    const lo = Math.min(...win.map(b => b.l));
    const piv = (hi + lo) / 2;
    const atr = calcATR(h4, 14).slice(-1)[0] || (cur * 0.015);
    return [
      { type: 'sell',  name: 'BÁN 2 · Đỉnh cấu trúc H4', short: 'KL BÁN 2', lo: hi - atr * 0.15, hi: hi + atr * 0.15, sl: hi + atr * 0.65, note: 'Từ chối giảm tại đỉnh' },
      { type: 'sell',  name: 'BÁN 1 · FVG / Kháng cự gần', short: 'KL BÁN 1', lo: piv + atr * 0.85, hi: piv + atr * 1.15, sl: piv + atr * 1.65, note: 'Bearish rejection' },
      { type: 'pivot', name: 'XOAY CẤU TRÚC · Structural Pivot', short: 'PIVOT H1', lo: piv - atr * 0.1, hi: piv + atr * 0.1, sl: null, note: 'Giữ trên→Tăng · Gãy dưới→canh hỗ trợ sâu' },
      { type: 'buy',   name: 'MUA 1 · FVG + Retest Trendline', short: 'KL MUA 1', lo: piv - atr * 1.15, hi: piv - atr * 0.85, sl: piv - atr * 1.65, note: 'Phản ứng tăng' },
      { type: 'buy',   name: 'MUA 2 · Hỗ trợ cấu trúc sâu', short: 'KL MUA 2', lo: lo - atr * 0.15, hi: lo + atr * 0.15, sl: lo - atr * 0.65, note: 'Đảo chiều tại FVG sâu' }
    ];
  }

  // Phân tích cách giá đang phản ứng + bắt nến đảo chiều xác nhận (M15 chuẩn, M5 bắt buộc có lực đẩy mạnh!)
  function analyzeKeyLevelReaction(sym, z) {
    const isSell = z.type === 'sell';
    const isBuy = z.type === 'buy';
    const checkTf = (tf, requireStrongPush) => {
      const arr = state.candles[keyOf(sym, tf)] || [];
      if (arr.length < 20) return null;
      const bar = arr[arr.length - 1], prev = arr[arr.length - 2];
      const atr = calcATR(arr.slice(-22), 14).slice(-1)[0] || Math.max(1e-6, (bar.h - bar.l) * 1.1);
      const rng = Math.max(1e-6, bar.h - bar.l);
      const body = Math.abs(bar.c - bar.o);
      const uw = (bar.h - Math.max(bar.o, bar.c)) / rng;
      const lw = (Math.min(bar.o, bar.c) - bar.l) / rng;
      const strongPush = body >= atr * 0.90 && (body / rng) >= 0.60;
      // Kiểm tra breakout xuyên hẳn qua vùng (bỏ qua đảo chiều)
      if (isSell && bar.c > z.hi + atr * 0.25 && body / rng >= 0.62) {
        return { kind: 'breakout', tf: TF_LBL[tf] || tf, candle: 'Breakout thân đặc', prob: 0, comment: `Nến ${TF_LBL[tf]} đóng xuyên hẳn lên trên vùng → không bắt đỉnh.` };
      }
      if (isBuy && bar.c < z.lo - atr * 0.25 && body / rng >= 0.62) {
        return { kind: 'breakout', tf: TF_LBL[tf] || tf, candle: 'Breakout thân đặc', prob: 0, comment: `Nến ${TF_LBL[tf]} đóng xuyên hẳn xuống dưới vùng → không bắt đáy.` };
      }
      // Mẫu nến xác nhận từ chối / đảo chiều
      let candle = '', prob = 0;
      if (isSell) {
        if (bar.h >= z.lo && bar.c < z.hi && uw >= 0.50) { candle = 'Pin Bar Giảm'; prob = 72; }
        else if (bar.c < bar.o && prev.c > prev.o && bar.c <= prev.o && body >= atr * 0.65) { candle = 'Engulfing Giảm'; prob = 78; }
        else if (bar.h > prev.h && bar.c < bar.o && body / rng >= 0.58) { candle = 'Sweep + Displacement'; prob = 82; }
        else if (bar.c < bar.o && prev.c > prev.o && bar.c <= (prev.o + prev.c) / 2) { candle = '2-Bar Reversal Giảm'; prob = 65; }
      } else if (isBuy) {
        if (bar.l <= z.hi && bar.c > z.lo && lw >= 0.50) { candle = 'Pin Bar Tăng'; prob = 72; }
        else if (bar.c > bar.o && prev.c < prev.o && bar.c >= prev.o && body >= atr * 0.65) { candle = 'Engulfing Tăng'; prob = 78; }
        else if (bar.l < prev.l && bar.c > bar.o && body / rng >= 0.58) { candle = 'Sweep + Displacement'; prob = 82; }
        else if (bar.c > bar.o && prev.c < prev.o && bar.c >= (prev.o + prev.c) / 2) { candle = '2-Bar Reversal Tăng'; prob = 65; }
      }
      if (!candle) {
        return { kind: 'wait', tf: TF_LBL[tf] || tf, candle: '', prob: 0, comment: `Giá đang chạm vùng trên ${TF_LBL[tf]} nhưng chưa có nến từ chối rõ lực (chờ xác nhận).` };
      }
      if (requireStrongPush && !strongPush) {
        return { kind: 'wait', tf: TF_LBL[tf] || tf, candle: `${candle} (chưa đủ lực)`, prob: Math.max(40, prob - 22), comment: `M5 có ${candle} nhưng thiếu lực đẩy mạnh (body ≥ 0.9 ATR & ≥ 60% biên độ) — chưa xác nhận.` };
      }
      if (strongPush) prob = Math.min(92, prob + 6);
      const dirTxt = isSell ? 'từ chối giảm' : 'phản ứng tăng';
      return { kind: 'confirmed', tf: TF_LBL[tf] || tf, candle, prob, comment: `${TF_LBL[tf]} xác nhận ${dirTxt} rõ tại biên vùng${strongPush ? ' kèm lực đẩy mạnh' : ''}.` };
    };
    const r15 = checkTf('15m', false);
    if (r15 && (r15.kind === 'confirmed' || r15.kind === 'breakout')) return r15;
    const r5 = checkTf('5m', true); // M5 bắt buộc có lực đẩy mạnh xác nhận kèm theo
    if (r5 && (r5.kind === 'confirmed' || r5.kind === 'breakout')) return r5;
    return r15 || r5 || { kind: 'wait', tf: 'M15', candle: '', prob: 0, comment: 'Đang theo dõi phản ứng giá tại biên vùng.' };
  }


  // V4.9: Đánh giá mức độ phản ứng (Mạnh/Trung bình/Yếu) + dự đoán hướng đi
  function evalReactionStrength(sym, z) {
    const arr = state.candles[keyOf(sym, '15m')] || state.candles[keyOf(sym, '1h')] || [];
    if (arr.length < 18) return { lvl: 'Chờ dữ liệu', cls: 'mid', dir: '→ Theo dõi thêm' };
    const bar = arr[arr.length - 1];
    const atr = calcATR(arr.slice(-20), 14).slice(-1)[0] || Math.max(1e-6, bar.h - bar.l);
    const rng = Math.max(1e-6, bar.h - bar.l);
    const body = Math.abs(bar.c - bar.o);
    const uw = (bar.h - Math.max(bar.o, bar.c)) / rng;
    const lw = (Math.min(bar.o, bar.c) - bar.l) / rng;
    const isStrong = (rng >= atr * 1.15 && (uw >= 0.45 || lw >= 0.45 || body / rng >= 0.62));
    const isMed = (rng >= atr * 0.75);
    const lvl = isStrong ? 'MẠNH' : (isMed ? 'TRUNG BÌNH' : 'YẾU');
    const cls = isStrong ? 'high' : (isMed ? 'mid' : 'low');
    let dir = '→ Giằng co / chờ xác nhận';
    if (z.type === 'sell') {
      if (bar.c > z.hi + atr * 0.2 && body / rng >= 0.6) dir = '↗ Breakout lên (bỏ qua bán)';
      else if (uw >= 0.45 || bar.c < bar.o) dir = '↘ Dự đoán hồi giảm về Pivot/FVG dưới';
    } else if (z.type === 'buy') {
      if (bar.c < z.lo - atr * 0.2 && body / rng >= 0.6) dir = '↘ Breakout xuống (bỏ qua mua)';
      else if (lw >= 0.45 || bar.c > bar.o) dir = '↗ Dự đoán bật tăng về Pivot/FVG trên';
    } else {
      const mid = (z.lo + z.hi) / 2;
      dir = bar.c >= mid ? '↗ Giữ trên Pivot — ưu tiên hướng lên KL BÁN' : '↘ Thủng dưới Pivot — ưu tiên về FVG hỗ trợ sâu';
    }
    return { lvl, cls, dir };
  }


  // ==================== V14.5: HTF STRUCTURAL PIVOT & FIBONACCI RETRACEMENT (D1 · W1 · MN) ====================
  const _htfUiState = {
    pivotTf: '1d',         // '4h' | '1d' | '1w' | '1M' | 'compare'
    fibTf: '1d',           // '15m' | '1h' | '4h' | '1d' | '1w' | '1M' | 'compare'
    fibFlip: false,        // Đảo chiều swing thủ công nếu cần
    fibRevFilter: 'all',   // 'all' | 'bull' | 'bear' | 'fib'
    fibRevSelectedIdx: -1, // Chỉ số nến đảo chiều đang được chọn trên biểu đồ soi giá
    fibCompareRevTf: null, // Khung thời gian đang mở lịch sử nến đảo chiều trong tab Tổng quan
    showFibo: true,
    showPivot: true,
    showZones: true,
    chartOpen: true,
    loading: false,
    hoverIdx: -1
  };

  const _FIB_TF_LIST = ['15m', '1h', '4h', '1d', '1w', '1M'];

  const _HTF_META = {
    '15m': { id: '15m', label: 'M15', full: '15 Phút (M15)', lookback: 60, prevMin: 2 },
    '1h':  { id: '1h',  label: 'H1',  full: '1 Giờ (H1)', lookback: 60, prevMin: 2 },
    '4h':  { id: '4h',  label: 'H4',  full: '4 Giờ (H4)', lookback: 48, prevMin: 2 },
    '1d':  { id: '1d',  label: 'Ngày (D1)', full: 'Khung Ngày (D1)', lookback: 60, prevMin: 2 },
    '1w':  { id: '1w',  label: 'Tuần (W1)', full: 'Khung Tuần (W1)', lookback: 40, prevMin: 2 },
    '1M':  { id: '1M',  label: 'Tháng (MN)', full: 'Khung Tháng (MN)', lookback: 24, prevMin: 2 }
  };

  function _aggregateBarsByBucket(bars, bucketFn) {
    if (!Array.isArray(bars) || !bars.length) return [];
    const map = new Map();
    for (const b of bars) {
      if (!b || !Number.isFinite(b.t)) continue;
      const k = bucketFn(b.t);
      const ex = map.get(k);
      if (!ex) {
        map.set(k, { t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0 });
      } else {
        if (b.h > ex.h) ex.h = b.h;
        if (b.l < ex.l) ex.l = b.l;
        ex.c = b.c;
        ex.v += (b.v || 0);
      }
    }
    return [...map.values()].sort((a, b) => a.t - b.t);
  }

  function _dayBucketUtc(ms) {
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
  }

  function _weekBucketUtc(ms) {
    const d = new Date(ms);
    const day = d.getUTCDay() || 7;
    const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 1));
    return `${monday.getUTCFullYear()}-${monday.getUTCMonth() + 1}-${monday.getUTCDate()}`;
  }

  function _monthBucketUtc(ms) {
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}`;
  }

  // Trả về chuỗi nến HTF ưu tiên dữ liệu gốc, fallback tổng hợp từ khung nhỏ hơn nếu chưa tải
  function getHtfBars(sym, tf) {
    const raw = state.candles[keyOf(sym, tf)] || [];
    if (raw.length >= 2) return { bars: raw, source: 'live', sourceLabel: `Live ${tf === '1M' ? 'MN' : tf.toUpperCase()}` };

    const d1 = state.candles[keyOf(sym, '1d')] || [];
    const h4 = state.candles[keyOf(sym, '4h')] || [];
    const h1 = state.candles[keyOf(sym, '1h')] || [];

    if (tf === '1M') {
      if (d1.length >= 10) {
        const agg = _aggregateBarsByBucket(d1, _monthBucketUtc);
        if (agg.length >= 2) return { bars: agg, source: 'synth', sourceLabel: 'Tổng hợp từ D1' };
      }
      if (h4.length >= 20) {
        const agg = _aggregateBarsByBucket(h4, _monthBucketUtc);
        if (agg.length >= 2) return { bars: agg, source: 'synth', sourceLabel: 'Tổng hợp từ H4' };
      }
    }
    if (tf === '1w') {
      if (d1.length >= 5) {
        const agg = _aggregateBarsByBucket(d1, _weekBucketUtc);
        if (agg.length >= 2) return { bars: agg, source: 'synth', sourceLabel: 'Tổng hợp từ D1' };
      }
      if (h4.length >= 12) {
        const agg = _aggregateBarsByBucket(h4, _weekBucketUtc);
        if (agg.length >= 2) return { bars: agg, source: 'synth', sourceLabel: 'Tổng hợp từ H4' };
      }
    }
    if (tf === '1d') {
      if (h4.length >= 6) {
        const agg = _aggregateBarsByBucket(h4, _dayBucketUtc);
        if (agg.length >= 2) return { bars: agg, source: 'synth', sourceLabel: 'Tổng hợp từ H4' };
      }
      if (h1.length >= 24) {
        const agg = _aggregateBarsByBucket(h1, _dayBucketUtc);
        if (agg.length >= 2) return { bars: agg, source: 'synth', sourceLabel: 'Tổng hợp từ H1' };
      }
    }
    if (tf === '4h') {
      if (h1.length >= 8) {
        const agg = _aggregateBarsByBucket(h1, ms => Math.floor(ms / 14400000));
        if (agg.length >= 2) return { bars: agg, source: 'synth', sourceLabel: 'Tổng hợp từ H1' };
      }
    }
    return { bars: [], source: 'none', sourceLabel: 'Chưa có dữ liệu' };
  }

  function _getLiveCurPrice(sym) {
    return state.ticker[sym]?.price
      || ((state.candles[keyOf(sym, '15m')] || []).slice(-1)[0]?.c)
      || ((state.candles[keyOf(sym, '1h')] || []).slice(-1)[0]?.c)
      || ((state.candles[keyOf(sym, '4h')] || []).slice(-1)[0]?.c)
      || 0;
  }

  function _fmtDateShortUtc7(ms) {
    if (!Number.isFinite(ms)) return '—';
    const d = new Date(ms + 7 * 3600 * 1000);
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const yy = String(d.getUTCFullYear()).slice(-2);
    return `${dd}/${mm}/${yy}`;
  }

  function _fmtDateTimeUtc7(ms, tf = '1d') {
    if (!Number.isFinite(ms)) return '—';
    const isIntraday = tf === '15m' || tf === '1h' || tf === '4h';
    if (!isIntraday) return _fmtDateShortUtc7(ms);
    const d = new Date(ms + 7 * 3600 * 1000);
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mi = String(d.getUTCMinutes()).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const yy = String(d.getUTCFullYear()).slice(-2);
    return `${hh}:${mi} ${dd}/${mm}/${yy}`;
  }

  function _fmtTimeAgoUtc7(ms) {
    if (!Number.isFinite(ms)) return '—';
    const diffMs = Math.max(0, Date.now() - ms);
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'Vừa xong';
    if (mins < 60) return `${mins} phút trước`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hours < 24) return remMins > 0 ? `${hours} giờ ${remMins}p trước` : `${hours} giờ trước`;
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    if (days < 30) return remHours > 0 ? `${days} ngày ${remHours}g trước` : `${days} ngày trước`;
    const months = Math.floor(days / 30);
    const remDays = days % 30;
    return remDays > 0 ? `${months} tháng ${remDays}n trước` : `${months} tháng trước`;
  }

  // Tính Classic Floor Structural Pivot từ nến HTF đã đóng gần nhất
  function computeHtfStructuralPivot(sym, tf = '1d') {
    const isXau = sym === 'PAXGUSDT';
    const { bars, source, sourceLabel } = getHtfBars(sym, tf);
    const cur = _getLiveCurPrice(sym);
    if (!bars.length || !cur) return null;

    const prev = bars.length >= 2 ? bars[bars.length - 2] : bars[bars.length - 1];
    const currBar = bars[bars.length - 1];
    const H = prev.h, L = prev.l, C = prev.c;
    const rng = Math.max(isXau ? 1e-3 : 1e-6, H - L);
    const P = (H + L + C) / 3;
    const R1 = 2 * P - L;
    const S1 = 2 * P - H;
    const R2 = P + rng;
    const S2 = P - rng;
    const R3 = H + 2 * (P - L);
    const S3 = L - 2 * (H - P);

    const tol = isXau
      ? (tf === '1M' ? 5.0 : (tf === '1w' ? 3.5 : 2.5))
      : Math.max(15, cur * (tf === '1M' ? 0.004 : (tf === '1w' ? 0.003 : 0.0022)));

    const mk = (id, label, price, kind, note) => {
      const diff = cur - price;
      const pct = price ? (diff / price) * 100 : 0;
      const isTouch = Math.abs(diff) <= tol;
      const status = isTouch ? 'ĐANG CHẠM' : (diff > 0 ? 'GIỮ TRÊN' : 'GÃY DƯỚI');
      const stCls = isTouch ? 'sp-st-eq' : (diff > 0 ? 'sp-st-up' : 'sp-st-dn');
      return { id, label, price, kind, note, diff, pct, isTouch, status, stCls };
    };

    const ladder = [
      mk('R3', 'Kháng cự cực đại R3', R3, 'res', 'Chốt lời / đảo chiều sâu'),
      mk('R2', 'Kháng cự mạnh R2', R2, 'res', 'Canh phản ứng bán R2'),
      mk('R1', 'Kháng cự gần R1', R1, 'res', 'Vùng cản đầu tiên'),
      mk('EQ', 'Pivot Cân Bằng (P)', P, 'eq', 'Ranh giới Tăng / Giảm'),
      mk('S1', 'Hỗ trợ gần S1', S1, 'sup', 'Vùng đỡ đầu tiên'),
      mk('S2', 'Hỗ trợ mạnh S2', S2, 'sup', 'Canh phản ứng mua S2'),
      mk('S3', 'Hỗ trợ cực đại S3', S3, 'sup', 'Hỗ trợ quá bán sâu')
    ];

    let zoneText = 'Giằng co tại P';
    if (cur >= R3) zoneText = 'Trên R3 (Quá mua cực đại)';
    else if (cur >= R2) zoneText = 'R2 – R3 (Quá mua)';
    else if (cur >= R1) zoneText = 'R1 – R2 (Tăng mạnh)';
    else if (cur >= P) zoneText = 'P – R1 (Phe Mua chiếm ưu thế)';
    else if (cur >= S1) zoneText = 'S1 – P (Phe Bán chiếm ưu thế)';
    else if (cur >= S2) zoneText = 'S2 – S1 (Giảm mạnh)';
    else if (cur >= S3) zoneText = 'S3 – S2 (Quá bán)';
    else zoneText = 'Dưới S3 (Quá bán cực đại)';

    const span = Math.max(1e-6, R3 - S3);
    const gaugePct = Math.max(0, Math.min(100, ((cur - S3) / span) * 100));
    const bias = Math.abs(cur - P) <= tol ? 'neutral' : (cur > P ? 'bull' : 'bear');

    return {
      tf, meta: _HTF_META[tf] || _HTF_META['1d'],
      source, sourceLabel, bars, prev, currBar, cur,
      P, R1, R2, R3, S1, S2, S3, rng, tol,
      diffP: cur - P, gaugePct, zoneText, bias, ladder
    };
  }

  // V5.0/V14.5: Giữ tương thích ngược cho AI Analyzer, Telegram & overlay biểu đồ chính (không còn hardcode eq=3660)
  function getStructuralPivotLadder(sym) {
    const pv = computeHtfStructuralPivot(sym, _htfUiState.pivotTf === 'compare' ? '1d' : _htfUiState.pivotTf);
    if (pv && pv.ladder && pv.ladder.length) return pv.ladder;
    const isXau = sym === 'PAXGUSDT';
    const cur = _getLiveCurPrice(sym);
    const h4 = state.candles[keyOf(sym, '4h')] || state.candles[keyOf(sym, '1h')] || [];
    if (!cur) return [];
    let eq = cur, step = isXau ? 20 : cur * 0.012;
    if (h4.length >= 12) {
      const win = h4.slice(-36);
      const hi = Math.max(...win.map(b => b.h));
      const lo = Math.min(...win.map(b => b.l));
      eq = (hi + lo) / 2;
      step = Math.max(isXau ? 10 : cur * 0.008, (hi - lo) / 6);
    }
    const tol = isXau ? 2.5 : Math.max(15, cur * 0.0022);
    const mk = (id, label, price, kind) => {
      const diff = cur - price;
      const status = Math.abs(diff) <= tol ? 'ĐANG CHẠM' : (diff > 0 ? 'GIỮ TRÊN' : 'GÃY DƯỚI');
      const stCls = Math.abs(diff) <= tol ? 'sp-st-eq' : (diff > 0 ? 'sp-st-up' : 'sp-st-dn');
      return { id, label, price, kind, diff, status, stCls };
    };
    return [
      mk('R3', 'Bán tại R3', eq + step * 3, 'res'),
      mk('R2', 'Bán tại R2', eq + step * 2, 'res'),
      mk('R1', 'Bán tại R1', eq + step * 1, 'res'),
      mk('EQ', 'Vùng cân bằng chờ phản ứng', eq, 'eq'),
      mk('S1', 'Mua tại S1', eq - step * 1, 'sup'),
      mk('S2', 'Mua tại S2', eq - step * 2, 'sup'),
      mk('S3', 'Mua tại S3', eq - step * 3, 'sup')
    ];
  }

  // Tính Fibonacci Retracement theo khung lớn (D1 / W1 / MN) + phát hiện phản ứng rút râu
  function computeHtfFibRetracement(sym, tf = '1d', flip = false) {
    const meta = _HTF_META[tf] || _HTF_META['1d'];
    const { bars, source, sourceLabel } = getHtfBars(sym, tf);
    const cur = _getLiveCurPrice(sym);
    if (bars.length < 3 || !cur) return null;

    const win = bars.slice(-meta.lookback);
    let hiIdx = 0, loIdx = 0;
    for (let i = 1; i < win.length; i++) {
      if (win[i].h >= win[hiIdx].h) hiIdx = i;
      if (win[i].l <= win[loIdx].l) loIdx = i;
    }
    const swingHigh = win[hiIdx];
    const swingLow = win[loIdx];
    const range = swingHigh.h - swingLow.l;
    if (!(range > 0)) return null;

    // Auto: Nếu đáy trước đỉnh -> sóng TĂNG (hồi giảm từ High về Low)
    let isUp = loIdx < hiIdx;
    if (flip) isUp = !isUp;

    const ratios = [
      { r: 0.000, lbl: '0.000', role: isUp ? 'Đỉnh Swing' : 'Đáy Swing', kind: 'edge' },
      { r: 0.236, lbl: '0.236', role: 'Hồi nông', kind: 'norm' },
      { r: 0.382, lbl: '0.382', role: 'Hồi kỹ thuật', kind: 'norm' },
      { r: 0.500, lbl: '0.500', role: 'EQ Cân bằng', kind: 'eq' },
      { r: 0.618, lbl: '0.618', role: 'Golden Ratio', kind: 'ote' },
      { r: 0.705, lbl: '0.705', role: 'OTE (ICT)', kind: 'ote' },
      { r: 0.786, lbl: '0.786', role: 'Hồi sâu', kind: 'ote' },
      { r: 1.000, lbl: '1.000', role: isUp ? 'Gốc sóng (Đáy)' : 'Gốc sóng (Đỉnh)', kind: 'edge' }
    ];

    const isXau = sym === 'PAXGUSDT';
    const tol = Math.max(range * 0.025, isXau ? 2.5 : cur * 0.0025);
    const tailAfter = win.slice(Math.max(hiIdx, loIdx));

    const levels = ratios.map(item => {
      const price = isUp ? (swingHigh.h - range * item.r) : (swingLow.l + range * item.r);
      const diff = cur - price;
      const isTouch = Math.abs(diff) <= tol;
      // Kiểm tra phản ứng nến đã từng chạm / rút râu tại mốc Fibo
      let touchedCount = 0;
      for (const b of tailAfter) {
        if (b.l <= price + tol * 0.6 && b.h >= price - tol * 0.6) touchedCount++;
      }
      let tag = 'HỖ TRỢ', tagCls = 'sup';
      if (isTouch) { tag = '● PHẢN ỨNG'; tagCls = 'touch'; }
      else if (touchedCount >= 2 && item.r > 0 && item.r < 1) { tag = `TEST x${touchedCount}`; tagCls = 'tested'; }
      else if (item.r === 0.5) { tag = 'EQ 50%'; tagCls = 'eq'; }
      else if (diff < 0) { tag = 'KHÁNG CỰ'; tagCls = 'res'; }
      return { ...item, price, diff, isTouch, touchedCount, tag, tagCls };
    });

    // % hồi hiện tại (0 = ở đỉnh/đáy mới, 100 = về gốc sóng)
    const rawRetrPct = isUp ? ((swingHigh.h - cur) / range) * 100 : ((cur - swingLow.l) / range) * 100;
    const retrPctClamped = Math.max(0, Math.min(100, rawRetrPct));
    const inOte = rawRetrPct >= 61.8 && rawRetrPct <= 78.6;

    // Xác định Premium / Discount (so với giá tuyệt đối trong biên High–Low)
    const absPosPct = ((cur - swingLow.l) / range) * 100;
    let zoneType = 'eq', zoneLabel = 'EQUILIBRIUM (~50%)', zoneAction = 'Quan sát chờ phá vỡ biên';
    if (absPosPct < 45) {
      zoneType = 'discount';
      zoneLabel = 'DISCOUNT (Vùng Rẻ)';
      zoneAction = isUp ? 'Thuận xu hướng TĂNG · Ưu tiên canh MUA' : 'Đang gần đáy sóng GIẢM · Tránh bán đuổi';
    } else if (absPosPct > 55) {
      zoneType = 'premium';
      zoneLabel = 'PREMIUM (Vùng Đắt)';
      zoneAction = !isUp ? 'Thuận xu hướng GIẢM · Ưu tiên canh BÁN' : 'Đang gần đỉnh sóng TĂNG · Tránh mua đuổi';
    }

    let nearest = levels[0];
    for (const lv of levels) {
      if (Math.abs(lv.diff) < Math.abs(nearest.diff)) nearest = lv;
    }

    return {
      tf, meta, source, sourceLabel, win, hiIdx, loIdx,
      swingHigh, swingLow, range, isUp, flip, cur,
      levels, rawRetrPct, retrPctClamped, absPosPct, inOte,
      zoneType, zoneLabel, zoneAction, nearest, tol
    };
  }

  async function refreshHtfCandles(sym) {
    if (_htfUiState.loading) return;
    _htfUiState.loading = true;
    renderStructuralPivotCard();
    renderHtfFibRetraceCard();
    try {
      const targetSym = sym || state.sym || 'PAXGUSDT';
      await fetchKlines(targetSym, '15m', 120);
      await fetchKlines(targetSym, '1h', 120);
      await fetchKlines(targetSym, '4h', 120);
      await fetchKlines(targetSym, '1d', 120);
      await fetchKlines(targetSym, '1w', 60);
      await fetchKlines(targetSym, '1M', 36);
    } catch (e) {
      console.warn('refreshHtfCandles warning:', e);
    } finally {
      _htfUiState.loading = false;
      renderStructuralPivotCard();
      renderHtfFibRetraceCard();
      if (typeof drawChart === 'function') drawChart();
    }
  }

  function renderStructuralPivotCard() {
    const box = $('#structPivotBody');
    const badge = $('#spBadge');
    if (!box) return;
    const sym = state.sym || 'PAXGUSDT';
    const curTf = _htfUiState.pivotTf || '1d';

    const tabsHtml = `<div class="htf-tabs">
      ${[
        { id: '4h', lbl: 'H4' },
        { id: '1d', lbl: 'Ngày' },
        { id: '1w', lbl: 'Tuần' },
        { id: '1M', lbl: 'Tháng' },
        { id: 'compare', lbl: 'So sánh' }
      ].map(t => `<button class="htf-tab ${curTf === t.id ? 'active' : ''}" data-sp-tf="${t.id}">${t.lbl}</button>`).join('')}
      <button class="htf-refresh-btn" data-htf-refresh title="Tải trực tiếp nến D1 / W1 / MN">${_htfUiState.loading ? '⏳' : '🔄'} D1–MN</button>
    </div>`;

    if (curTf === 'compare') {
      const list = ['1d', '1w', '1M'].map(tf => computeHtfStructuralPivot(sym, tf)).filter(Boolean);
      if (!list.length) {
        box.innerHTML = tabsHtml + '<div style="font-size:10px;color:var(--text-3)">Chưa đủ dữ liệu khung lớn. Bấm <b>🔄 D1–MN</b> để tải.</div>';
        _bindHtfPivotEvents(sym);
        return;
      }
      const bullCnt = list.filter(x => x.bias === 'bull').length;
      const bearCnt = list.filter(x => x.bias === 'bear').length;
      const summary = bullCnt === list.length ? `✅ ĐỒNG THUẬN TĂNG (${bullCnt}/${list.length} TRÊN PIVOT) → Ưu tiên canh Mua`
        : (bearCnt === list.length ? `⚠️ ĐỒNG THUẬN GIẢM (${bearCnt}/${list.length} DƯỚI PIVOT) → Ưu tiên canh Bán`
        : `⚖️ ĐA KHUNG PHÂN HÓA (${bullCnt} Tăng · ${bearCnt} Giảm) → Chờ xác nhận tại vùng P`);
      if (badge) {
        badge.className = `acc-pill ${bullCnt === list.length ? 'high' : (bearCnt === list.length ? 'low' : 'mid')}`;
        badge.textContent = `${bullCnt}/${list.length} TRÊN P`;
      }
      box.innerHTML = tabsHtml + `<div class="sp-box">
        <table class="htf-matrix">
          <thead><tr><th>Khung</th><th>Pivot (P)</th><th>Vị trí</th><th>Vùng giá</th></tr></thead>
          <tbody>
            ${list.map(pv => `<tr>
              <td>${pv.meta.label}<br><span class="htf-src-pill ${pv.source === 'live' ? 'live' : 'synth'}">${pv.sourceLabel}</span></td>
              <td><b>${fmtP(pv.P, sym)}</b></td>
              <td class="${pv.diffP >= 0 ? 'up' : 'down'}"><b>${pv.bias === 'neutral' ? 'CHẠM' : (pv.diffP > 0 ? 'TRÊN' : 'DƯỚI')}</b><br><small>${pv.diffP >= 0 ? '+' : ''}${fmtP(pv.diffP, sym)}</small></td>
              <td style="font-size:8.8px">${pv.zoneText}</td>
            </tr>`).join('')}
          </tbody>
        </table>
        <div class="htf-confluence"><b>Tổng hợp HTF:</b> ${summary}</div>
      </div>`;
      _bindHtfPivotEvents(sym);
      return;
    }

    const pv = computeHtfStructuralPivot(sym, curTf);
    if (!pv) {
      box.innerHTML = tabsHtml + `<div style="font-size:10px;color:var(--text-3)">Đang thiếu nến ${curTf.toUpperCase()}. Bấm <b>🔄 D1–MN</b> để tải dữ liệu khung lớn.</div>`;
      _bindHtfPivotEvents(sym);
      return;
    }

    const isTouch = Math.abs(pv.diffP) <= pv.tol;
    const posTxt = isTouch ? 'CHẠM PIVOT' : (pv.diffP > 0 ? `TRÊN +${fmtP(pv.diffP, sym)}` : `DƯỚI ${fmtP(pv.diffP, sym)}`);
    if (badge) {
      badge.className = `acc-pill ${isTouch ? 'mid' : (pv.diffP >= 0 ? 'high' : 'low')}`;
      badge.textContent = `${pv.meta.label.split(' ')[0]} · ${isTouch ? 'CHẠM P' : (pv.diffP >= 0 ? 'TRÊN P' : 'DƯỚI P')}`;
    }

    const span = Math.max(1e-6, pv.R3 - pv.S3);
    const pctOf = v => Math.max(0, Math.min(100, ((v - pv.S3) / span) * 100));

    box.innerHTML = tabsHtml + `<div class="sp-box">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <div><b>${pv.meta.full}</b> <span class="htf-src-pill ${pv.source === 'live' ? 'live' : 'synth'}">${pv.sourceLabel}</span></div>
        <b style="color:#38bdf8">P: ${fmtP(pv.P, sym)}</b>
      </div>
      <div class="sp-gauge-wrap">
        <div class="sp-gauge-head">
          <span>S3 ${fmtP(pv.S3, sym)}</span>
          <b style="color:var(--gold)">📍 ${fmtP(pv.cur, sym)}</b>
          <span>R3 ${fmtP(pv.R3, sym)}</span>
        </div>
        <div class="sp-gauge-track">
          ${[pv.S2, pv.S1, pv.P, pv.R1, pv.R2].map((val, idx) => `<span class="sp-gauge-tick ${idx === 2 ? 'eq' : ''}" style="left:${pctOf(val)}%"></span>`).join('')}
          <span class="sp-gauge-pin" style="left:${pv.gaugePct}%" title="Giá hiện tại: ${fmtP(pv.cur, sym)}"></span>
        </div>
        <div class="sp-gauge-labels">
          <span class="sp-gauge-lbl" style="left:${pctOf(pv.S2)}%">S2</span>
          <span class="sp-gauge-lbl" style="left:${pctOf(pv.S1)}%">S1</span>
          <span class="sp-gauge-lbl eq" style="left:${pctOf(pv.P)}%">P</span>
          <span class="sp-gauge-lbl" style="left:${pctOf(pv.R1)}%">R1</span>
          <span class="sp-gauge-lbl" style="left:${pctOf(pv.R2)}%">R2</span>
        </div>
      </div>
      <div class="sp-grid">
        <div class="sp-cell"><small>Vị trí vs P</small><b class="${pv.diffP >= 0 ? 'up' : 'down'}">${posTxt}</b></div>
        <div class="sp-cell"><small>Biên nến trước</small><b>${fmtP(pv.rng, sym)}</b></div>
        <div class="sp-cell"><small>Nến gốc</small><b>${_fmtDateShortUtc7(pv.prev.t)}</b></div>
      </div>
      <div class="sp-pred">Vùng hiện tại: <b>${pv.zoneText}</b></div>
      <table class="sp-lad">
        <thead><tr><th>Mốc</th><th>Giá</th><th>Trạng thái</th><th>Cách giá</th></tr></thead>
        <tbody>
          ${pv.ladder.map(lv => `<tr style="${lv.isTouch ? 'background:rgba(212,165,55,.16);font-weight:700' : ''}">
            <td style="color:${lv.kind === 'eq' ? '#38bdf8' : (lv.kind === 'res' ? '#f87171' : '#34d399')}"><b>${lv.id}</b> · <small style="color:var(--text-3)">${lv.kind === 'eq' ? 'Cân bằng' : (lv.kind === 'res' ? 'Kháng cự' : 'Hỗ trợ')}</small></td>
            <td><b>${fmtP(lv.price, sym)}</b></td>
            <td class="${lv.stCls}">${lv.status}</td>
            <td>${lv.diff >= 0 ? '+' : ''}${fmtP(lv.diff, sym)}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
    _bindHtfPivotEvents(sym);
  }

  function _bindHtfPivotEvents(sym) {
    const box = $('#structPivotBody');
    if (!box) return;
    box.querySelectorAll('[data-sp-tf]').forEach(btn => {
      btn.onclick = () => {
        _htfUiState.pivotTf = btn.dataset.spTf;
        renderStructuralPivotCard();
        if (typeof drawChart === 'function') drawChart();
      };
    });
    box.querySelectorAll('[data-htf-refresh]').forEach(btn => {
      btn.onclick = () => refreshHtfCandles(sym);
    });
  }

  // ==================== BẢNG FIBONACCI RETRACEMENT ĐA KHUNG & BIỂU ĐỒ SOI GIÁ (V14.8) ====================
  function getReversalHistoryForFib(fib, sym) {
    if (!fib || !Array.isArray(fib.win) || fib.win.length < 3) return [];
    const revs = detectReversalCandles(fib.win) || [];
    const lastIdx = fib.win.length - 1;
    const tolFib = Math.max(fib.tol * 1.15, (fib.range || 0) * 0.025);
    const items = [];
    for (const r of revs) {
      const b = fib.win[r.idx];
      if (!b) continue;
      const rng = Math.max(1e-6, b.h - b.l);
      const lwPct = Math.round(((Math.min(b.o, b.c) - b.l) / rng) * 100);
      const uwPct = Math.round(((b.h - Math.max(b.o, b.c)) / rng) * 100);
      const retrPct = fib.isUp ? ((fib.swingHigh.h - b.c) / fib.range) * 100 : ((b.c - fib.swingLow.l) / fib.range) * 100;
      let nearFib = null;
      let bestDist = Infinity;
      for (const lv of (fib.levels || [])) {
        if (lv.r < 0.236 || lv.r > 1.0) continue;
        const hit = (b.l <= lv.price + tolFib && b.h >= lv.price - tolFib);
        if (hit) {
          const d = Math.abs(b.c - lv.price);
          if (d < bestDist) {
            bestDist = d;
            nearFib = { lbl: lv.lbl, price: lv.price, isOte: lv.r >= 0.618 && lv.r <= 0.786, role: lv.role };
          }
        }
      }
      const reaction = r.dir === 'bull'
        ? `Rút râu dưới ${lwPct}%`
        : (r.dir === 'bear' ? `Rút râu trên ${uwPct}%` : `Doji (${uwPct}%/${lwPct}%)`);
      items.push({
        idx: r.idx,
        barsAgo: lastIdx - r.idx,
        t: b.t,
        timeAgo: _fmtTimeAgoUtc7(b.t),
        timeLabel: _fmtDateTimeUtc7(b.t, fib.tf),
        dir: r.dir,
        tag: r.tag || 'REV',
        name: r.name || 'Nến đảo chiều',
        price: r.price ?? b.c,
        o: b.o, h: b.h, l: b.l, c: b.c,
        retrPct,
        nearFib,
        reaction
      });
    }
    // Sắp xếp từ gần nhất đến cũ nhất
    items.sort((a, b) => b.idx - a.idx);
    return items;
  }

  function _renderFibReversalHistoryHtml(fib, sym, opts = {}) {
    if (!fib) return '';
    const allItems = getReversalHistoryForFib(fib, sym);
    const flt = _htfUiState.fibRevFilter || 'all';
    const filtered = allItems.filter(it => {
      if (flt === 'bull') return it.dir === 'bull';
      if (flt === 'bear') return it.dir === 'bear';
      if (flt === 'fib') return !!it.nearFib;
      return true;
    });
    const activeIdx = _htfUiState.fibRevSelectedIdx;
    const isCompareBox = !!opts.isCompareBox;
    const listHtml = filtered.length
      ? filtered.map(it => {
          const isAct = (!isCompareBox && it.idx === activeIdx);
          const dirLbl = it.dir === 'bull' ? 'TĂNG' : (it.dir === 'bear' ? 'GIẢM' : 'DOJI');
          const fibBadge = it.nearFib
            ? `<span class="htf-rev-fib-pill ${it.nearFib.isOte ? 'ote' : ''}">${it.nearFib.isOte ? '★ ' : ''}Fib ${it.nearFib.lbl}</span>`
            : `<span style="color:var(--text-3)">Hồi ${it.retrPct.toFixed(1)}%</span>`;
          return `<button type="button" class="htf-rev-item ${isAct ? 'active' : ''}" data-hf-rev-idx="${it.idx}" data-hf-rev-tf="${fib.tf}">
            <div class="htf-rev-left">
              <div class="htf-rev-top">
                <span class="htf-rev-tag ${it.dir}">${it.tag} · ${dirLbl}</span>
                <span class="htf-rev-name">${it.name}</span>
              </div>
              <div class="htf-rev-meta">${it.reaction} · ${fibBadge} · ${it.barsAgo === 0 ? 'Nến hiện tại' : `${it.barsAgo} nến trước`}</div>
            </div>
            <div class="htf-rev-right">
              <span class="htf-rev-price">${fmtP(it.c, sym)}</span>
              <span class="htf-rev-time">${it.timeAgo}</span>
              <span class="htf-rev-date">${it.timeLabel}</span>
            </div>
          </button>`;
        }).join('')
      : `<div class="htf-rev-empty">Không có nến đảo chiều ${flt === 'all' ? '' : `(${flt.toUpperCase()}) `}trong ${fib.win.length} nến ${fib.meta.label} gần nhất.</div>`;

    return `<div class="htf-rev-box">
      <div class="htf-rev-hd">
        <span>🕯 Lịch sử nến đảo chiều · ${fib.meta.label}<span class="htf-rev-sub">(gần nhất → hiện tại)</span></span>
        <span class="acc-pill ${filtered.length ? 'high' : 'mid'}" style="font-size:8.4px">${filtered.length}/${allItems.length}</span>
      </div>
      <div class="htf-rev-flt-row">
        ${[
          { id: 'all', lbl: 'Tất cả' },
          { id: 'bull', lbl: 'TĂNG' },
          { id: 'bear', lbl: 'GIẢM' },
          { id: 'fib', lbl: 'Tại Fibo' }
        ].map(f => `<button type="button" class="htf-rev-flt ${flt === f.id ? 'active' : ''}" data-hf-rev-flt="${f.id}">${f.lbl}</button>`).join('')}
        ${isCompareBox ? `<button type="button" class="htf-rev-jump-btn" data-hf-jump-tf="${fib.tf}">Mở biểu đồ ${fib.meta.label} →</button>` : ''}
      </div>
      <div class="htf-rev-list">${listHtml}</div>
    </div>`;
  }

  function renderHtfFibRetraceCard() {
    const box = $('#htfFibRetraceBody');
    const badge = $('#htfFibBadge');
    if (!box) return;
    const sym = state.sym || 'PAXGUSDT';
    const curTf = _htfUiState.fibTf || '1d';

    const tabsHtml = `<div class="htf-tabs htf-tabs-fib">
      ${[
        { id: '15m', lbl: 'M15' },
        { id: '1h', lbl: 'H1' },
        { id: '4h', lbl: 'H4' },
        { id: '1d', lbl: 'D1' },
        { id: '1w', lbl: 'W1' },
        { id: '1M', lbl: 'MN' },
        { id: 'compare', lbl: 'Tổng quan' }
      ].map(t => `<button class="htf-tab ${curTf === t.id ? 'active' : ''}" data-hf-tf="${t.id}">${t.lbl}</button>`).join('')}
      <button class="htf-refresh-btn" data-hf-flip title="Đảo chiều Swing High/Low">⇅ Đảo</button>
    </div>`;

    if (curTf === 'compare') {
      const list = _FIB_TF_LIST.map(tf => computeHtfFibRetracement(sym, tf, _htfUiState.fibFlip)).filter(Boolean);
      if (!list.length) {
        box.innerHTML = tabsHtml + '<div style="font-size:10px;color:var(--text-3)">Chưa đủ dữ liệu đa khung. Bấm <b>🔄 D1–MN</b> ở thẻ trên để tải.</div>';
        _bindHtfFibEvents(sym, null, null);
        return;
      }
      const discCnt = list.filter(x => x.zoneType === 'discount').length;
      const premCnt = list.filter(x => x.zoneType === 'premium').length;
      if (badge) {
        badge.className = `acc-pill ${discCnt >= 4 ? 'high' : (premCnt >= 4 ? 'low' : 'mid')}`;
        badge.textContent = discCnt >= 4 ? `${discCnt}/${list.length} DISCOUNT` : (premCnt >= 4 ? `${premCnt}/${list.length} PREMIUM` : `${list.length} KHUNG`);
      }
      const selCmpTf = _htfUiState.fibCompareRevTf;
      const selCmpFib = selCmpTf ? list.find(x => x.tf === selCmpTf) : null;
      box.innerHTML = tabsHtml + `<table class="htf-matrix">
        <thead><tr><th>Khung</th><th>Sóng</th><th>% Hồi</th><th>Vùng</th><th>Gần nhất</th></tr></thead>
        <tbody>
          ${list.map(f => {
            const revCnt = getReversalHistoryForFib(f, sym).length;
            const isSel = selCmpTf === f.tf;
            return `<tr class="hf-cmp-row ${isSel ? 'active' : ''}" data-hf-cmp-tf="${f.tf}" title="Ấn để xem lịch sử nến đảo chiều ${f.meta.label}">
              <td><b>${f.meta.label}</b><br><span class="htf-src-pill ${f.source === 'live' ? 'live' : 'synth'}">${revCnt} nến ĐC</span></td>
              <td class="${f.isUp ? 'up' : 'down'}"><b>${f.isUp ? '↗ TĂNG' : '↘ GIẢM'}</b></td>
              <td><b>${f.rawRetrPct.toFixed(1)}%</b>${f.inOte ? '<br><span class="htf-tag touch">OTE</span>' : ''}</td>
              <td style="font-size:8.6px;color:${f.zoneType === 'discount' ? 'var(--up-t)' : (f.zoneType === 'premium' ? 'var(--down-t)' : 'var(--blue)')}"><b>${f.zoneType === 'discount' ? 'DISCOUNT' : (f.zoneType === 'premium' ? 'PREMIUM' : 'EQ 50%')}</b></td>
              <td><b>${f.nearest.lbl}</b><br><small>${fmtP(f.nearest.price, sym)}</small></td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
      <div class="htf-confluence">
        <b>Đọc vị trí đa khung:</b>
        ${discCnt >= Math.ceil(list.length * 0.6) ? `Giá đang nằm ở <b>DISCOUNT (vùng rẻ)</b> trên ${discCnt}/${list.length} khung — ưu tiên tìm tín hiệu xác nhận MUA tại mốc 0.618–0.786.`
          : (premCnt >= Math.ceil(list.length * 0.6) ? `Giá đang nằm ở <b>PREMIUM (vùng đắt)</b> trên ${premCnt}/${list.length} khung — thận trọng mua đuổi, ưu tiên canh phản ứng BÁN.`
          : `Giá đang nằm quanh vùng <b>CÂN BẰNG / PHÂN HÓA</b> (${discCnt} Discount · ${premCnt} Premium) — chờ quét thanh khoản hoặc phản ứng rõ tại Fib 0.5–0.618.`)}
      </div>
      ${selCmpFib ? _renderFibReversalHistoryHtml(selCmpFib, sym, { isCompareBox: true }) : `<div class="htf-cmp-hint">👆 Ấn vào một khung thời gian (<b>M15 · H1 · H4 · D1 · W1 · MN</b>) ở bảng trên để xem lịch sử nến đảo chiều.</div>`}`;
      _bindHtfFibEvents(sym, null, null);
      return;
    }

    const fib = computeHtfFibRetracement(sym, curTf, _htfUiState.fibFlip);
    const pv = computeHtfStructuralPivot(sym, curTf);
    if (!fib) {
      box.innerHTML = tabsHtml + `<div style="font-size:10px;color:var(--text-3)">Chưa đủ dữ liệu nến ${curTf.toUpperCase()} để tính Fibonacci Retracement. Bấm <b>🔄 D1–MN</b> ở thẻ trên để tải.</div>`;
      _bindHtfFibEvents(sym, null, null);
      return;
    }

    if (badge) {
      badge.className = `acc-pill ${fib.inOte ? 'mid' : (fib.zoneType === 'discount' ? 'high' : (fib.zoneType === 'premium' ? 'low' : 'mid'))}`;
      badge.textContent = fib.inOte ? `★ OTE ${fib.rawRetrPct.toFixed(1)}%` : `${fib.zoneType === 'discount' ? 'DISCOUNT' : (fib.zoneType === 'premium' ? 'PREMIUM' : 'EQ')} · ${fib.rawRetrPct.toFixed(0)}%`;
    }

    box.innerHTML = tabsHtml + `
      <div class="htf-swing-row">
        <span><b class="${fib.isUp ? 'up' : 'down'}">${fib.isUp ? '↗ Sóng TĂNG' : '↘ Sóng GIẢM'}</b> (${fib.win.length} nến) <span class="htf-src-pill ${fib.source === 'live' ? 'live' : 'synth'}">${fib.sourceLabel}</span></span>
        <span>H: <b>${fmtP(fib.swingHigh.h, sym)}</b> · L: <b>${fmtP(fib.swingLow.l, sym)}</b></span>
      </div>
      <div class="htf-zone-banner ${fib.zoneType} ${fib.inOte ? 'ote' : ''}">
        <div>
          <b>${fib.inOte ? '★ VÙNG VÀNG OTE (0.618–0.786) · ' : ''}${fib.zoneLabel}</b><br>
          <small style="opacity:.9">${fib.zoneAction}</small>
        </div>
        <div style="text-align:right;white-space:nowrap">
          <b>${fib.rawRetrPct.toFixed(1)}%</b><br>
          <small>hồi về ${fib.nearest.lbl}</small>
        </div>
      </div>
      <div class="htf-fib-bar-wrap">
        <div class="htf-fib-track">
          <span class="htf-fib-pin" style="left:${fib.retrPctClamped}%" title="Hồi ${fib.rawRetrPct.toFixed(1)}%"></span>
        </div>
        <div class="htf-fib-scale"><span>0%</span><span>38.2%</span><span>50% EQ</span><span>61.8–78.6% OTE</span><span>100%</span></div>
      </div>
      <table class="htf-fib-tbl">
        <thead><tr><th>Mức Fib</th><th>Giá</th><th>Vai trò</th><th>Phản ứng</th><th>Cách giá</th></tr></thead>
        <tbody>
          ${fib.levels.map(lv => {
            const rCls = lv.isTouch ? 'htf-row-touch' : (lv.kind === 'ote' ? 'htf-row-ote' : (lv.kind === 'eq' ? 'htf-row-eq' : ''));
            return `<tr class="${rCls}">
              <td><b>${lv.lbl}</b></td>
              <td><b>${fmtP(lv.price, sym)}</b></td>
              <td class="htf-left" style="font-size:8.6px;color:var(--text-2)">${lv.role}</td>
              <td><span class="htf-tag ${lv.tagCls}">${lv.tag}</span></td>
              <td style="color:${lv.diff >= 0 ? 'var(--up-t)' : 'var(--down-t)'}">${lv.diff >= 0 ? '+' : ''}${fmtP(lv.diff, sym)}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
      <div class="htf-chart-controls">
        <b>📊 Biểu đồ soi giá ${fib.meta.label}</b>
        <div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap">
          <label class="htf-chk"><input type="checkbox" data-hf-opt="showFibo" ${_htfUiState.showFibo ? 'checked' : ''} />Fibo</label>
          <label class="htf-chk"><input type="checkbox" data-hf-opt="showPivot" ${_htfUiState.showPivot ? 'checked' : ''} />Pivot</label>
          <label class="htf-chk"><input type="checkbox" data-hf-opt="showZones" ${_htfUiState.showZones ? 'checked' : ''} />P/D</label>
        </div>
      </div>
      <div class="htf-canvas-wrap" id="htfChartWrap">
        <canvas id="htfConfluenceCanvas"></canvas>
        <div class="htf-chart-tip" id="htfChartTip"></div>
      </div>
      ${_renderFibReversalHistoryHtml(fib, sym, { isCompareBox: false })}
    `;
    _bindHtfFibEvents(sym, fib, pv);
    requestAnimationFrame(() => renderHtfConfluenceCanvas(sym, fib, pv));
  }

  function _bindHtfFibEvents(sym, fib, pv) {
    const box = $('#htfFibRetraceBody');
    if (!box) return;
    box.querySelectorAll('[data-hf-tf]').forEach(btn => {
      btn.onclick = () => {
        _htfUiState.fibTf = btn.dataset.hfTf;
        _htfUiState.hoverIdx = -1;
        _htfUiState.fibRevSelectedIdx = -1;
        renderHtfFibRetraceCard();
      };
    });
    const flipBtn = box.querySelector('[data-hf-flip]');
    if (flipBtn) {
      flipBtn.onclick = () => {
        _htfUiState.fibFlip = !_htfUiState.fibFlip;
        renderHtfFibRetraceCard();
      };
    }
    box.querySelectorAll('[data-hf-opt]').forEach(chk => {
      chk.onchange = () => {
        _htfUiState[chk.dataset.hfOpt] = chk.checked;
        renderHtfConfluenceCanvas(sym, fib, pv);
      };
    });
    // Chọn khung thời gian trong tab Tổng quan để bung lịch sử nến đảo chiều
    box.querySelectorAll('[data-hf-cmp-tf]').forEach(row => {
      row.onclick = () => {
        const tf = row.dataset.hfCmpTf;
        _htfUiState.fibCompareRevTf = (_htfUiState.fibCompareRevTf === tf) ? null : tf;
        renderHtfFibRetraceCard();
      };
    });
    // Nút mở thẳng biểu đồ soi giá của khung đang xem trong Tổng quan
    box.querySelectorAll('[data-hf-jump-tf]').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        _htfUiState.fibTf = btn.dataset.hfJumpTf;
        _htfUiState.hoverIdx = -1;
        _htfUiState.fibRevSelectedIdx = -1;
        renderHtfFibRetraceCard();
      };
    });
    // Lọc lịch sử nến đảo chiều (Tất cả / TĂNG / GIẢM / Tại Fibo)
    box.querySelectorAll('[data-hf-rev-flt]').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        _htfUiState.fibRevFilter = btn.dataset.hfRevFlt;
        renderHtfFibRetraceCard();
      };
    });
    // Ấn vào 1 nến đảo chiều -> soi thẳng nến đó trên biểu đồ canvas
    box.querySelectorAll('[data-hf-rev-idx]').forEach(btn => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.hfRevIdx);
        const targetTf = btn.dataset.hfRevTf;
        if (_htfUiState.fibTf === 'compare' && targetTf) {
          _htfUiState.fibTf = targetTf;
          _htfUiState.fibRevSelectedIdx = idx;
          _htfUiState.hoverIdx = idx;
          renderHtfFibRetraceCard();
          return;
        }
        _htfUiState.fibRevSelectedIdx = (_htfUiState.fibRevSelectedIdx === idx) ? -1 : idx;
        _htfUiState.hoverIdx = _htfUiState.fibRevSelectedIdx;
        box.querySelectorAll('[data-hf-rev-idx]').forEach(el => {
          el.classList.toggle('active', Number(el.dataset.hfRevIdx) === _htfUiState.fibRevSelectedIdx);
        });
        renderHtfConfluenceCanvas(sym, fib, pv);
      };
    });
    const cv = $('#htfConfluenceCanvas');
    if (cv && fib) {
      const handleMove = (clientX) => {
        const rect = cv.getBoundingClientRect();
        const x = clientX - rect.left;
        const padL = 6, padR = 64;
        const plotW = Math.max(20, rect.width - padL - padR);
        const n = fib.win.length;
        const idx = Math.max(0, Math.min(n - 1, Math.floor(((x - padL) / plotW) * n)));
        if (idx !== _htfUiState.hoverIdx) {
          _htfUiState.hoverIdx = idx;
          renderHtfConfluenceCanvas(sym, fib, pv);
        }
      };
      cv.onmousemove = e => handleMove(e.clientX);
      cv.ontouchmove = e => { if (e.touches && e.touches[0]) handleMove(e.touches[0].clientX); };
      cv.onmouseleave = () => { _htfUiState.hoverIdx = _htfUiState.fibRevSelectedIdx; renderHtfConfluenceCanvas(sym, fib, pv); };
      cv.ontouchend = () => { _htfUiState.hoverIdx = _htfUiState.fibRevSelectedIdx; renderHtfConfluenceCanvas(sym, fib, pv); };
    }
  }

  function renderHtfConfluenceCanvas(sym, fib, pv) {
    const cv = $('#htfConfluenceCanvas');
    const wrap = $('#htfChartWrap');
    const tip = $('#htfChartTip');
    if (!cv || !wrap || !fib || !fib.win.length) return;

    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const W = Math.max(220, wrap.clientWidth || 300);
    const H = Math.max(160, wrap.clientHeight || 218);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const colBg = isDark ? '#132128' : '#ffffff';
    const colGrid = isDark ? 'rgba(233,227,211,0.06)' : 'rgba(19,35,42,0.06)';
    const colText = isDark ? '#cbd5e1' : '#334155';
    const colMuted = isDark ? '#7d8f94' : '#64767d';
    const colUp = isDark ? '#2bb38a' : '#12936d';
    const colDn = isDark ? '#e5533d' : '#d23f2a';
    const colGold = isDark ? '#f0c75e' : '#b7861c';
    const colCyan = '#38bdf8';

    ctx.fillStyle = colBg;
    ctx.fillRect(0, 0, W, H);

    const padL = 6, padR = 64, padT = 10, padB = 18;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const bars = fib.win;
    let minP = Infinity, maxP = -Infinity;
    for (const b of bars) { if (b.l < minP) minP = b.l; if (b.h > maxP) maxP = b.h; }
    if (_htfUiState.showPivot && pv) {
      for (const lv of [pv.S1, pv.R1, pv.P]) {
        if (lv < minP) minP = lv;
        if (lv > maxP) maxP = lv;
      }
    }
    if (fib.cur > 0) {
      if (fib.cur < minP) minP = fib.cur;
      if (fib.cur > maxP) maxP = fib.cur;
    }
    const padP = Math.max((maxP - minP) * 0.08, fib.cur * 0.002);
    minP -= padP; maxP += padP;
    const yOf = p => padT + ((maxP - p) / Math.max(1e-6, maxP - minP)) * plotH;
    const stepX = plotW / Math.max(1, bars.length);
    const xOf = i => padL + (i + 0.5) * stepX;

    // 1. Vùng Premium / Discount & Golden Pocket OTE
    if (_htfUiState.showZones) {
      const yTop = yOf(fib.swingHigh.h);
      const yBot = yOf(fib.swingLow.l);
      const yEq = yOf((fib.swingHigh.h + fib.swingLow.l) / 2);
      ctx.fillStyle = isDark ? 'rgba(229,83,61,0.09)' : 'rgba(210,63,42,0.07)';
      ctx.fillRect(padL, yTop, plotW, Math.max(0, yEq - yTop));
      ctx.fillStyle = isDark ? 'rgba(43,179,138,0.09)' : 'rgba(18,147,109,0.07)';
      ctx.fillRect(padL, yEq, plotW, Math.max(0, yBot - yEq));

      const lv618 = fib.levels.find(l => l.lbl === '0.618');
      const lv786 = fib.levels.find(l => l.lbl === '0.786');
      if (lv618 && lv786) {
        const yA = yOf(lv618.price), yB = yOf(lv786.price);
        ctx.fillStyle = isDark ? 'rgba(212,165,55,0.20)' : 'rgba(183,134,28,0.16)';
        ctx.fillRect(padL, Math.min(yA, yB), plotW, Math.max(2, Math.abs(yB - yA)));
      }
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = isDark ? 'rgba(244,117,96,0.75)' : 'rgba(168,44,26,0.7)';
      ctx.fillText('PREMIUM', padL + 4, Math.max(padT + 9, yTop + 10));
      ctx.fillStyle = isDark ? 'rgba(60,199,155,0.75)' : 'rgba(10,106,78,0.7)';
      ctx.fillText('DISCOUNT', padL + 4, Math.min(padT + plotH - 4, yBot - 4));
    }

    // 2. Lưới ngang nhẹ
    ctx.strokeStyle = colGrid;
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const yy = Math.round(padT + (plotH * i) / 4) + 0.5;
      ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(padL + plotW, yy); ctx.stroke();
    }

    // 3. Đường Fibonacci Retracement
    if (_htfUiState.showFibo) {
      for (const lv of fib.levels) {
        const y = Math.round(yOf(lv.price)) + 0.5;
        if (y < padT - 4 || y > padT + plotH + 4) continue;
        ctx.strokeStyle = lv.kind === 'ote' ? colGold : (lv.kind === 'eq' ? colCyan : (isDark ? 'rgba(148,163,184,0.35)' : 'rgba(100,116,125,0.32)'));
        ctx.lineWidth = (lv.lbl === '0.618' || lv.lbl === '0.500') ? 1.2 : 0.85;
        ctx.setLineDash(lv.kind === 'edge' ? [] : [4, 3]);
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = lv.kind === 'ote' ? colGold : (lv.kind === 'eq' ? colCyan : colMuted);
        ctx.font = (lv.kind === 'ote' || lv.kind === 'eq') ? 'bold 8.2px sans-serif' : '7.8px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`${lv.lbl} ${fmtP(lv.price, sym)}`, padL + plotW + 3, y + 3);
      }
    }

    // 4. Đường Structural Pivot (R2, R1, P, S1, S2 nếu nằm trong khung nhìn)
    if (_htfUiState.showPivot && pv) {
      const pLevels = [
        { k: 'R2', v: pv.R2, c: 'rgba(229,83,61,0.55)' },
        { k: 'R1', v: pv.R1, c: 'rgba(229,83,61,0.75)' },
        { k: 'P',  v: pv.P,  c: colCyan },
        { k: 'S1', v: pv.S1, c: 'rgba(43,179,138,0.75)' },
        { k: 'S2', v: pv.S2, c: 'rgba(43,179,138,0.55)' }
      ];
      for (const pl of pLevels) {
        const y = Math.round(yOf(pl.v)) + 0.5;
        if (y < padT || y > padT + plotH) continue;
        ctx.strokeStyle = pl.c;
        ctx.lineWidth = pl.k === 'P' ? 1.5 : 1;
        ctx.setLineDash([2, 3]);
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = pl.c;
        ctx.font = 'bold 7.6px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(pl.k, padL + 4, y - 2);
      }
    }

    // 5. Vẽ nến OHLC khung lớn
    const bw = Math.max(1.8, Math.min(8, stepX * 0.66));
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      const x = xOf(i);
      const isBull = b.c >= b.o;
      ctx.strokeStyle = isBull ? colUp : colDn;
      ctx.fillStyle = isBull ? colUp : colDn;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, yOf(b.h));
      ctx.lineTo(x, yOf(b.l));
      ctx.stroke();
      const yO = yOf(b.o), yC = yOf(b.c);
      const top = Math.min(yO, yC);
      const bh = Math.max(1.2, Math.abs(yC - yO));
      ctx.fillRect(x - bw / 2, top, bw, bh);
    }

    // 6. Đường neo Swing High <-> Low
    ctx.strokeStyle = colGold;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    ctx.moveTo(xOf(fib.loIdx), yOf(fib.swingLow.l));
    ctx.lineTo(xOf(fib.hiIdx), yOf(fib.swingHigh.h));
    ctx.stroke();
    ctx.setLineDash([]);
    // Chấm tròn đầu mút Swing
    for (const pt of [
      { x: xOf(fib.hiIdx), y: yOf(fib.swingHigh.h), c: colDn },
      { x: xOf(fib.loIdx), y: yOf(fib.swingLow.l), c: colUp }
    ]) {
      ctx.fillStyle = pt.c;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2); ctx.fill();
    }

    // 7. Đường Giá hiện tại + Badge nổi bật
    if (fib.cur > 0) {
      const yCur = Math.round(yOf(fib.cur)) + 0.5;
      ctx.strokeStyle = colGold;
      ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(padL, yCur); ctx.lineTo(padL + plotW, yCur); ctx.stroke();
      ctx.fillStyle = colGold;
      ctx.fillRect(padL + plotW + 1, yCur - 7, padR - 2, 14);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 8.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(fmtP(fib.cur, sym), padL + plotW + padR / 2, yCur + 3);
    }

    // 7b. Đánh dấu nến đảo chiều trên biểu đồ soi giá
    const revOnChart = detectReversalCandles(bars) || [];
    const revMap = new Map();
    for (const rv of revOnChart) {
      revMap.set(rv.idx, rv);
      const b = bars[rv.idx];
      if (!b) continue;
      const rx = xOf(rv.idx);
      const isSel = rv.idx === _htfUiState.fibRevSelectedIdx;
      if (rv.dir === 'bull') {
        const ry = Math.min(padT + plotH - 3, yOf(b.l) + 6);
        ctx.fillStyle = isSel ? colGold : colUp;
        ctx.beginPath(); ctx.moveTo(rx, ry - 4); ctx.lineTo(rx - 3.5, ry + 2.5); ctx.lineTo(rx + 3.5, ry + 2.5); ctx.closePath(); ctx.fill();
      } else if (rv.dir === 'bear') {
        const ry = Math.max(padT + 3, yOf(b.h) - 6);
        ctx.fillStyle = isSel ? colGold : colDn;
        ctx.beginPath(); ctx.moveTo(rx, ry + 4); ctx.lineTo(rx - 3.5, ry - 2.5); ctx.lineTo(rx + 3.5, ry - 2.5); ctx.closePath(); ctx.fill();
      } else {
        const ry = Math.max(padT + 4, yOf(b.h) - 5);
        ctx.fillStyle = colGold;
        ctx.beginPath(); ctx.arc(rx, ry, isSel ? 3 : 2, 0, Math.PI * 2); ctx.fill();
      }
      if (isSel) {
        ctx.strokeStyle = colGold;
        ctx.lineWidth = 1.4;
        ctx.strokeRect(rx - Math.max(3.5, bw / 2 + 2), padT, Math.max(7, bw + 4), plotH);
      }
    }

    // 8. Trục thời gian dưới cùng
    ctx.fillStyle = colMuted;
    ctx.font = '7.6px monospace';
    ctx.textAlign = 'center';
    const marks = [0, Math.floor((bars.length - 1) / 2), bars.length - 1];
    for (const mi of marks) {
      if (bars[mi]) ctx.fillText(_fmtDateTimeUtc7(bars[mi].t, fib.tf), Math.max(34, Math.min(padL + plotW - 34, xOf(mi))), H - 5);
    }

    // 9. Crosshair tương tác khi rê chuột / chạm màn hình / chọn nến đảo chiều
    const hi = _htfUiState.hoverIdx;
    if (hi >= 0 && hi < bars.length) {
      const b = bars[hi];
      const hx = xOf(hi);
      const hy = yOf(b.c);
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.45)' : 'rgba(15,23,42,0.4)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(hx, padT); ctx.lineTo(hx, padT + plotH); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(padL, hy); ctx.lineTo(padL + plotW, hy); ctx.stroke();
      ctx.setLineDash([]);
      if (tip) {
        const retrB = fib.isUp ? ((fib.swingHigh.h - b.c) / fib.range) * 100 : ((b.c - fib.swingLow.l) / fib.range) * 100;
        const pTxt = pv ? ` | vs P: ${(b.c - pv.P >= 0 ? '+' : '')}${fmtP(b.c - pv.P, sym)}` : '';
        const rv = revMap.get(hi);
        const rvTxt = rv ? `<br><span style="color:${rv.dir === 'bull' ? '#34d399' : (rv.dir === 'bear' ? '#f87171' : '#f0c75e')}">🕯 ${rv.name} (${rv.tag}) · ${_fmtTimeAgoUtc7(b.t)}</span>` : '';
        tip.style.display = 'block';
        tip.innerHTML = `${_fmtDateTimeUtc7(b.t, fib.tf)} · O:${fmtP(b.o, sym)} H:${fmtP(b.h, sym)} L:${fmtP(b.l, sym)} C:<b>${fmtP(b.c, sym)}</b><br>Fib: <b>${retrB.toFixed(1)}%</b>${pTxt}${rvTxt}`;
      }
    } else if (tip) {
      tip.style.display = 'none';
    }
  }

    function renderAeKeyLevelsCard() {
    const box = $('#aeKeyLevelsBody');
    const badge = $('#aeKlBadge');
    if (!box) return;
    const sym = state.sym || 'PAXGUSDT';
    const cur = state.ticker[sym]?.price || ((state.candles[keyOf(sym, '15m')] || []).slice(-1)[0]?.c) || 0;
    const isXau = sym === 'PAXGUSDT';
    const zones = getKeyLevelsForSym(sym);
    if (!zones.length) {
      box.innerHTML = '<div style="font-size:10px;color:var(--text-3)">Đang tải dữ liệu H4 để xác định vùng phản ứng…</div>';
      return;
    }
    const tol = isXau ? 2.5 : Math.max(10, cur * 0.0025);
    const touching = zones.find(z => cur >= z.lo - tol && cur <= z.hi + tol);
    if (badge) {
      badge.className = `acc-pill ${touching ? 'high' : 'mid'}`;
      badge.textContent = touching ? '● Đang phản ứng' : 'Chờ giá về biên';
    }
    const klOnly = zones.filter(z => z.type !== 'pivot');
    box.innerHTML = klOnly.map(z => {
      const isTouch = cur >= z.lo - tol && cur <= z.hi + tol;
      const mid = (z.lo + z.hi) / 2;
      const dist = cur ? (mid - cur) : 0;
      const dTxt = cur ? `${dist >= 0 ? '+' : ''}${fmtP(dist, sym)} giá` : '';
      let reactHtml = '';
      if (isTouch && z.type === 'pivot') {
        const above = cur >= (z.lo + z.hi) / 2;
        reactHtml = `<div class="ae-kl-react"><span class="ae-kl-rev-pill">${above ? 'TRÊN PIVOT' : 'DƯỚI PIVOT'}</span>${above ? 'Cấu trúc tăng H1 còn giữ — canh phản ứng mua FVG gần, chưa vội đuổi bán.' : 'Đã xuyên dưới Pivot — ưu tiên chờ tín hiệu xác nhận tại hỗ trợ FVG sâu hơn.'}</div>`;
      } else if (isTouch && (z.type === 'sell' || z.type === 'buy')) {
        const rx = analyzeKeyLevelReaction(sym, z);
        const pillCls = rx.kind === 'breakout' ? 'warn' : '';
        const pillTxt = rx.candle
          ? `<span class="ae-kl-rev-pill ${pillCls}">${rx.tf} · ${rx.candle}${rx.prob ? ' · XS ' + rx.prob + '%' : ''}</span>`
          : '';
        const _rs = evalReactionStrength(sym, z); reactHtml = `<div class="ae-kl-react">${pillTxt}<b>Phản ứng: ${_rs.lvl}</b> · ${rx.comment}<br><span style="color:var(--gold)"><b>${_rs.dir}</b></span></div>`;
      }
      return `<div class="ae-kl-row ${z.type} ${isTouch ? 'touch' : ''}" style="display:block">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
          <div>
            <b>${z.name}</b><br>
            <small style="color:var(--text-3)">${z.note}${z.sl ? ` · SL: <b>${fmtP(z.sl, sym)}</b>` : ''}</small>
          </div>
          <div style="text-align:right;white-space:nowrap">
            <b>${fmtP(z.lo, sym)}–${fmtP(z.hi, sym)}</b><br>
            <small style="color:${isTouch ? 'var(--gold)' : 'var(--text-3)'}">${isTouch ? '● ĐANG PHẢN ỨNG' : dTxt}</small>
          </div>
        </div>
        ${reactHtml}
      </div>`;
    }).join('') + `<div class="ae-kl-note">
      <b>Cấu trúc H1 CHoCH + Structural Pivot</b> · Tránh đuổi đà bán giữa range. Xác nhận đảo chiều áp dụng cho <b>M15</b>; riêng <b>M5</b> bắt buộc có <b>lực đẩy mạnh (≥0.9 ATR &amp; thân ≥60%)</b> kèm theo.
    </div>`;
  }

  function renderAutoBots() {
    const wrap = $('#autoBotsWrap');
    if (!wrap) return;
    ensureAutoBots();
    for (const bSym of ['PAXGUSDT', 'BTCUSDT']) {
      if (state.candles[keyOf(bSym, '15m')]?.length >= 65 || state.candles[keyOf(bSym, '5m')]?.length >= 65) {
        syncAutoBotFromAllSignals(state.autoPaper[bSym], bSym);
        if (typeof syncTelegramLifecycleAlerts === 'function') try { syncTelegramLifecycleAlerts(bSym); } catch (_) {}
      }
    }
    const _curBotSym = state.sym || 'PAXGUSDT';
    const botDefs = [
      _curBotSym === 'BTCUSDT'
        ? { sym: 'BTCUSDT', title: '🤖 Bot BTC/USDT (Auto · Binance)' }
        : { sym: 'PAXGUSDT', title: '🤖 Bot XAUUSD (Auto)' }
    ];
    let botsHtml = botDefs.map(({ sym, title }) => {
      const bot = state.autoPaper[sym];
      const cur = state.ticker[sym]?.price || (bot.open?.entry ?? 0);
      const openList = Array.isArray(bot.openList) ? bot.openList : (bot.open ? [bot.open] : []);
      const openActive = openList.filter(o => o.status !== 'pending');
      const openPending = openList.filter(o => o.status === 'pending');
      const unreal = openActive.reduce((acc, o) => acc + (o.side === 'long' ? cur - o.entry : o.entry - cur) * o.qty, 0);
      const wins = bot.hist.filter(h => h.pnl > 0).length;
      const tot = bot.hist.length;
      const wr = tot ? Math.round((wins / tot) * 100) : 0;
      const renderBotOrderCard = (o, isPend) => {
        const uo = isPend ? 0 : (o.side === 'long' ? cur - o.entry : o.entry - cur) * o.qty;
        const badgeLbl = isPend ? 'CHỜ KHỚP' : 'ĐANG MỞ';
        return `<div class="bot-open" style="${isPend ? 'border-left:2px solid var(--gold);opacity:.95' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <b><span class="bot-open-badge" style="${isPend ? 'background:rgba(234,179,8,.18);color:var(--gold)' : ''}">${badgeLbl}</span><span class="${o.side === 'long' ? 'up' : 'down'}">${o.side.toUpperCase()}</span> ${TF_LBL[o.tf] || o.tf} <small style="color:var(--gold)">[${o.srcSetupLbl || ''}]</small> <small style="color:var(--text-3)">(${o.lot.toFixed(3)} lot)</small></b>
            <b class="${uo >= 0 ? 'up' : 'down'} mono">${isPend ? 'Chờ' : ((uo >= 0 ? '+$' : '-$') + Math.abs(uo).toFixed(2))}</b>
          </div>
          <div style="font-size:9.8px;color:var(--text-2);margin:2px 0">Entry <b>${fmtP(o.entry, sym)}</b> · SL <b class="down">${fmtP(o.sl, sym)}</b> · TP1 <b class="up">${fmtP(o.tp1, sym)}</b>${o.tp2 ? ` · TP2 <b class="gold">${fmtP(o.tp2, sym)}</b>` : ''}</div>
          <div style="font-size:9.4px;color:var(--text-3)">🕒 ${fmtTimeUtc7(o.openTime || o.barT)}${o.ictTag ? ' · ' + o.ictTag : ''}</div>
        </div>`;
      };
      const activeHtml = openActive.length
        ? `<div class="bot-open-list">${openActive.map(o => renderBotOrderCard(o, false)).join('')}</div>`
        : `<div style="font-size:10.2px;color:var(--text-3);margin-bottom:4px">${bot.enabled ? 'Chưa có lệnh đang mở.' : 'Bot đang tạm dừng.'}</div>`;
      const pendingHtml = openPending.length
        ? `<div style="font-size:10px;font-weight:700;color:var(--gold);margin:6px 0 3px">⏳ Lệnh chờ khớp (${openPending.length})</div><div class="bot-open-list">${openPending.map(o => renderBotOrderCard(o, true)).join('')}</div>`
        : '';
      const openHtml = activeHtml + pendingHtml;

      const bSt = calcPerfStats(bot.hist || []);
      const totalPnl = +bSt.totalPnl.toFixed(2);
      const pnlRowHtml = `<div class="bot-pnl-row"><div class="bot-pnl-box"><span>Tổng: ${tot + openList.length} (${tot} đóng · ${openList.length} mở) · PnL</span><b class="${totalPnl >= 0 ? 'up' : 'down'}">${totalPnl >= 0 ? '+$' : '-$'}${Math.abs(totalPnl).toFixed(2)}</b></div><div class="bot-pnl-box"><span>PF / DD</span><b>${bSt.pf} / ${bSt.maxDd}%</b></div></div>`;
      const histOpenRow = openList.map(o => {
        const uo = o.status === 'pending' ? 0 : (o.side === 'long' ? cur - o.entry : o.entry - cur) * o.qty;
        const bLbl = o.status === 'pending' ? 'CHỜ' : 'MỞ';
        return `<div class="bot-hist-item expanded" data-bhist-toggle>
          <div class="bot-hist-row"><span><span class="bot-open-badge">${bLbl}</span>${o.side.toUpperCase()} ${TF_LBL[o.tf] || o.tf} <small style="color:var(--gold)">[${o.srcSetupLbl || ''}]</small><br><small style="color:var(--text-3);font-size:9px">🕒 ${fmtTimeUtc7(o.openTime || o.barT)}</small></span><b class="${uo >= 0 ? 'up' : 'down'} mono">${o.status === 'pending' ? 'Chờ' : ((uo >= 0 ? '+$' : '-$') + Math.abs(uo).toFixed(2))}</b></div>
          <div class="bot-hist-detail">
            <span>Vào: <b>${fmtTimeUtc7(o.openTime || o.barT)}</b></span>
            <span>Entry: <b>${fmtP(o.entry, sym)}</b></span>
            <span>SL: <b class="down">${fmtP(o.sl, sym)}</b></span>
            <span>TP1: <b class="up">${fmtP(o.tp1, sym)}</b></span>
          </div>
        </div>`;
      }).join('');
      const histHtml = histOpenRow + bot.hist.map(h =>
        `<div class="bot-hist-item" data-bhist-toggle>
          <div class="bot-hist-row"><span>${h.side.toUpperCase()} ${TF_LBL[h.tf] || h.tf} · ${h.reason} <small style="color:var(--text-3)">▾</small><br><small style="color:var(--text-3);font-size:9px">🕒 ${fmtTimeUtc7(h.openTime || h.closeTime)}</small></span><b class="${h.pnl >= 0 ? 'up' : 'down'} mono">${h.pnl >= 0 ? '+$' : '-$'}${Math.abs(h.pnl).toFixed(2)}</b></div>
          <div class="bot-hist-detail">
            <span>Vào: <b>${fmtTimeUtc7(h.openTime || h.closeTime)}</b></span>
            <span>Đóng: <b>${fmtTimeUtc7(h.closeTime)}</b></span>
            <span>Entry: <b>${fmtP(h.entry, h.sym || sym)}</b></span>
            <span>SL: <b class="down">${fmtP(h.sl, h.sym || sym)}</b></span>
            <span>TP: <b class="up">${fmtP(h.tp1, h.sym || sym)}</b></span>
            <span>Giá đóng: <b>${fmtP(h.closePrice, h.sym || sym)}</b></span>
          </div>
        </div>`
      ).join('');

      return `<div class="bot-card ${bot.enabled ? '' : 'off'}">
        <div class="bot-hd">
          <div class="bot-title">${title}</div>
          <div class="bot-actions">
            <span class="bot-unified-tag" title="Đồng bộ TOÀN BỘ lệnh Win / Loss / Đang mở từ Intraday (H4 ưu tiên + H1)">0.005 lot · TP ${sym === 'BTCUSDT' ? 'BTC' : 'XAU'} $${BOT_TP_USD[sym] || 10}</span>
            <button class="bot-toggle ${bot.enabled ? 'on' : ''}" data-bot-toggle="${sym}">${bot.enabled ? '● BẬT' : 'TẮT'}</button>
            <button class="btn-sec" style="height:21px;font-size:9.5px;padding:0 6px" data-bot-scan="${sym}" data-bottf="15m" title="Quét tín hiệu quá khứ">Quét</button>
            <button class="btn-sec" style="height:21px;font-size:9.5px;padding:0 6px" data-bot-reset="${sym}" title="Đặt lại $10k">↺</button>
          </div>
        </div>
        <div class="bot-stats">
          <div class="bot-stat"><span>Số dư</span><b>$${Math.round(bot.balance).toLocaleString('en-US')}</b></div>
          <div class="bot-stat"><span>PnL mở</span><b class="${unreal >= 0 ? 'up' : 'down'}">${unreal >= 0 ? '+$' : '-$'}${Math.abs(unreal).toFixed(1)}</b></div>
          <div class="bot-stat"><span>Winrate</span><b class="gold">${wr}% (${wins}/${tot})</b></div>
        </div>
        ${pnlRowHtml}
        ${openHtml}
        ${histHtml ? `<div class="bot-hist">${histHtml}</div>` : ''}
      </div>`;
    }).join('');
    const customListTop = state.customBots || [];
    if (customListTop.length) {
      const dowNames = ['CN','T2','T3','T4','T5','T6','T7'];
      botsHtml += customListTop.map(cb => {
        const wins = (cb.hist || []).filter(h => h.pnl > 0).length;
        const tot = (cb.hist || []).length;
        const wr = tot ? Math.round((wins / tot) * 100) : 0;
        const dLbl = (cb.days || [0,1,2,3,4,5,6]).map(d => dowNames[d]).join(',');
        return `<div class="bot-card ${cb.enabled ? '' : 'off'}">
          <div class="bot-hd">
            <div class="bot-title">🛠️ ${cb.name} <small style="color:var(--text-3)">(${symMeta(cb.sym).label}·${TF_LBL[cb.tf] || cb.tf})</small></div>
            <div class="bot-actions">
              <button class="bot-toggle ${cb.enabled ? 'on' : ''}" data-cbot-toggle="${cb.id}">${cb.enabled ? '● BẬT' : 'TẮT'}</button>
              <button class="btn-sec" style="height:21px;font-size:9.5px;padding:0 6px" data-cbot-scan="${cb.id}" title="Quét quá khứ">↻</button>
              <button class="btn-sec" style="height:21px;font-size:9.5px;padding:0 6px;color:var(--down-t)" data-cbot-del="${cb.id}" title="Xoá bot">×</button>
            </div>
          </div>
          <span class="bot-sched-tag">Lịch: ${dLbl} · ${String(cb.startHr).padStart(2,'0')}:00–${String(cb.endHr).padStart(2,'0')}:00 UTC+7 · Risk ${cb.riskPct}%</span>
          <div class="bot-stats">
            <div class="bot-stat"><span>Số dư</span><b>$${(cb.balance || 10000).toFixed(0)}</b></div>
            <div class="bot-stat"><span>Số lệnh</span><b>${tot}</b></div>
            <div class="bot-stat"><span>Winrate</span><b class="gold">${wr}% (${wins}/${tot})</b></div>
          </div>
          ${(cb.hist && cb.hist.length) ? `<div class="bot-hist">${cb.hist.map(h => `<div class="bot-hist-item" data-bhist-toggle><div class="bot-hist-row"><span>${h.side.toUpperCase()} ${TF_LBL[h.tf] || h.tf} · ${h.reason} <small style="color:var(--text-3)">▾</small><br><small style="color:var(--text-3);font-size:9px">🕒 ${fmtTimeUtc7(h.openTime || h.closeTime)}</small></span><b class="${h.pnl >= 0 ? 'up' : 'down'} mono">${h.pnl >= 0 ? '+$' : '-$'}${Math.abs(h.pnl).toFixed(2)}</b></div><div class="bot-hist-detail"><span>Vào: <b>${fmtTimeUtc7(h.openTime || h.closeTime)}</b></span><span>Entry: <b>${fmtP(h.entry, h.sym || cb.sym)}</b></span><span>SL: <b class="down">${fmtP(h.sl, h.sym || cb.sym)}</b></span><span>TP: <b class="up">${fmtP(h.tp1, h.sym || cb.sym)}</b></span></div></div>`).join('')}</div>` : ''}
        </div>`;
      }).join('');
    }
    const _curWk = utcWeekKey(Date.now());
    const _repMode = state.repMode || 'week';

    // V9.9.2: Gom TOÀN BỘ lệnh MỞ và ĐÓNG (loại bỏ lệnh HUỶ/EXPIRED/PENDING) của TẤT CẢ phương pháp
    const _collectAllMethodsActiveClosedV992 = (sId) => {
      const curPx = state.ticker?.[sId]?.price || ((state.candles[keyOf(sId, '15m')] || []).slice(-1)[0]?.c) || null;
      const pool = [];
      const addList = (arr, fallbackLbl) => {
        if (!Array.isArray(arr)) return;
        for (const s of arr) {
          if (!s) continue;
          const st = String(s.status || '').toLowerCase();
          if (st !== 'win' && st !== 'loss' && st !== 'open') continue;
          const entry = Number(s.entry);
          if (!Number.isFinite(entry) || entry <= 0) continue;
          let cp = st === 'open'
            ? (Number.isFinite(curPx) && curPx > 0 ? curPx : entry)
            : Number(s.closePrice != null ? s.closePrice : (st === 'win' ? s.tp1 : s.sl));
          if (!Number.isFinite(cp)) cp = entry;
          pool.push({
            ...s,
            sym: s.sym || sId,
            status: st,
            entry,
            closePrice: cp,
            srcSetupLbl: s.srcSetupLbl || fallbackLbl,
            time: s.time || s.openTime || s.barT || Date.now()
          });
        }
      };
      addList(typeof buildFull6MonthTradesForSym === 'function' ? buildFull6MonthTradesForSym(sId) : [], 'H4/M15');
      addList(typeof buildIntradaySignalsForSym === 'function' ? buildIntradaySignalsForSym(sId, 200) : [], 'Intraday');
      addList(typeof buildMtfDivSignalsForSym === 'function' ? buildMtfDivSignalsForSym(sId, 200) : [], 'M15·M30·1H·4H PK kép');
      addList(typeof buildSmcSignalsForSym === 'function' ? buildSmcSignalsForSym(sId, 200) : [], 'SMC');
      addList(typeof buildRecentSignalHistoryForSym === 'function' ? buildRecentSignalHistoryForSym(sId, 200, 'h4') : [], 'H4/M15');
      // V12.6 P0: Dedup thống nhất theo canonicalTradeId (đã loại bỏ nguồn FVG H1 inactive)
      return dedupCanonicalSignalsV126(pool, sId).list;
    };
    const _repSym = state.sym || 'PAXGUSDT';
    const _repLbl = symMeta(_repSym).label;
    const _buildPeriodStats = (mode) => {
      const buckets = {};
      const keyFn = (ts) => mode === 'month' ? new Date(ts).toISOString().slice(0, 7) : utcWeekKey(ts);
      for (const sId of [_repSym]) {
        const contract = symMeta(sId).contract || 1;
        const q = BOT_FIXED_LOT * contract;
        const list = _collectAllMethodsActiveClosedV992(sId);
        for (const s of list) {
          const pk = keyFn(s.time || Date.now());
          if (!buckets[pk]) buckets[pk] = { key: pk, [_repSym]: { w: 0, l: 0, o: 0, pnl: 0 } };
          if (!buckets[pk][sId]) buckets[pk][sId] = { w: 0, l: 0, o: 0, pnl: 0 };
          const isL = s.side === 'long';
          const pnl = (isL ? s.closePrice - s.entry : s.entry - s.closePrice) * q;
          buckets[pk][sId].pnl += pnl;
          if (s.status === 'win') buckets[pk][sId].w++;
          else if (s.status === 'loss') buckets[pk][sId].l++;
          else buckets[pk][sId].o++;
        }
      }
      return Object.values(buckets).sort((a, b) => b.key.localeCompare(a.key)).slice(0, mode === 'month' ? 6 : 12);
    };
    const _rows = _buildPeriodStats(_repMode);
    const _tot = { xw: 0, xl: 0, xo: 0, xp: 0 };
    for (const r of _rows) {
      const cell = r[_repSym] || { w: 0, l: 0, o: 0, pnl: 0 };
      _tot.xw += cell.w; _tot.xl += cell.l; _tot.xo += cell.o; _tot.xp += cell.pnl;
    }
    const _fmtCell = (o) => {
      const cl = o.w + o.l;
      const tot = cl + (o.o || 0);
      if (!tot) return '<span style="color:var(--text-3)">—</span>';
      const wr = cl ? Math.round((o.w / cl) * 100) + '%' : '—';
      const cls = o.pnl >= 0 ? 'up' : 'down';
      const oTxt = o.o ? ` · ${o.o} mở` : '';
      return `<b>${wr}</b> <small>(${o.w}/${cl}${oTxt})</small><br><span class="${cls}">${o.pnl >= 0 ? '+$' : '-$'}${Math.abs(o.pnl).toFixed(1)}</span>`;
    };
    const _h1Len = Math.max((state.candles[keyOf('PAXGUSDT', '1h')] || []).length, (state.candles[keyOf('BTCUSDT', '1h')] || []).length);
    const _monthsEst = _h1Len ? (_h1Len / 720).toFixed(1) : '—';
    const archHtml = `<div class="bot-week-archive">
      <div class="bot-week-hd" style="flex-wrap:wrap;gap:4px">
        <span>📊 Báo cáo Bot (0.005 lot · ${_repMode === 'week' ? _rows.length + ' tuần' : _rows.length + ' tháng'})</span>
        <span style="font-size:9.5px;color:var(--text-3)">${_curWk}</span>
      </div>
      <div class="rep-mode-tabs">
        <button class="rep-mode-btn ${_repMode === 'week' ? 'active' : ''}" data-repmode="week">📅 Theo Tuần</button>
        <button class="rep-mode-btn ${_repMode === 'month' ? 'active' : ''}" data-repmode="month">🗓 Theo Tháng</button>
      </div>
      <div class="rep-tbl-wrap">
        <table class="rep-tbl">
          <thead><tr><th>${_repMode === 'week' ? 'Tuần' : 'Tháng'}</th><th>${_repLbl}</th><th>Tổng PnL</th></tr></thead>
          <tbody>
            ${_rows.length ? _rows.map(r => {
              const cell = r[_repSym] || { w: 0, l: 0, o: 0, pnl: 0 };
              const tp = cell.pnl;
              return `<tr><td>${r.key}</td><td>${_fmtCell(cell)}</td><td class="${tp >= 0 ? 'up' : 'down'}"><b>${tp >= 0 ? '+$' : '-$'}${Math.abs(tp).toFixed(1)}</b></td></tr>`;
            }).join('') : '<tr><td colspan="3" style="text-align:center;color:var(--text-3);padding:8px">Chưa đủ dữ liệu lịch sử.</td></tr>'}
            <tr class="rep-total">
              <td>TỔNG</td>
              <td>${_fmtCell({ w: _tot.xw, l: _tot.xl, o: _tot.xo, pnl: _tot.xp })}</td>
              <td class="${_tot.xp >= 0 ? 'up' : 'down'}">${_tot.xp >= 0 ? '+$' : '-$'}${Math.abs(_tot.xp).toFixed(1)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>`;
    wrap.innerHTML = botsHtml + archHtml;
    wrap.querySelectorAll('[data-repmode]').forEach(btn => {
      btn.addEventListener('click', () => { state.repMode = btn.dataset.repmode; renderAutoBots(); });
    });
    // V4.3: Hiển thị kết quả từng tuần theo từng loại tài sản ở mục "Lịch sử gần đây" (#ptHistList), ấn vào mở bảng lệnh đầy đủ
    const ptHistEl = $('#ptHistList');
    const ptHistCnt = $('#ptHistCnt');
    if (ptHistEl) {
      const grp = {};
      let totTrades = 0;
      for (const sId of [state.sym || 'PAXGUSDT']) {
        const contract = symMeta(sId).contract || 1;
        const q = BOT_FIXED_LOT * contract;
        const lbl = symMeta(sId).label;
        const trades = _collectAllMethodsActiveClosedV992(sId);
        totTrades += trades.length;
        for (const t of trades) {
          const wk = utcWeekKey(t.time || Date.now());
          const gKey = `${wk}__${sId}`;
          if (!grp[gKey]) grp[gKey] = { wk, sym: sId, lbl, trades: [], w: 0, l: 0, o: 0, pnl: 0 };
          const isL = t.side === 'long';
          const pnl = (isL ? t.closePrice - t.entry : t.entry - t.closePrice) * q;
          grp[gKey].pnl += pnl;
          if (t.status === 'win') grp[gKey].w++;
          else if (t.status === 'loss') grp[gKey].l++;
          else grp[gKey].o++;
          grp[gKey].trades.push({ ...t, pnl });
        }
      }
      const gArr = Object.values(grp).sort((a, b) => b.wk.localeCompare(a.wk) || a.sym.localeCompare(b.sym)).slice(0, 16);
      if (ptHistCnt) ptHistCnt.textContent = `${gArr.length} mục · ${totTrades} lệnh`;
      ptHistEl.innerHTML = gArr.map((g, idx) => {
        const n = g.w + g.l;
        const wr = n ? Math.round((g.w / n) * 100) : 0;
        const pCls = g.pnl >= 0 ? 'up' : 'down';
        return `<div class="wk-acc-item ${idx < 2 ? 'open' : ''}">
          <div class="wk-acc-hd" data-wk-toggle>
            <span><b>${g.wk}</b> · <span style="color:var(--gold);font-weight:700">${g.lbl}</span> <small style="color:var(--text-3)">(${g.w}W/${g.l}L · ${wr}%)</small></span>
            <span class="${pCls}"><b>${g.pnl >= 0 ? '+$' : '-$'}${Math.abs(g.pnl).toFixed(2)}</b> ▾</span>
          </div>
          <div class="wk-acc-bd">
            <table class="wk-acc-tbl">
              <thead><tr><th>Thời gian</th><th>Setup</th><th>Lệnh</th><th>Entry</th><th>SL</th><th>TP1</th><th>Đóng</th><th>KQ</th><th>PnL</th></tr></thead>
              <tbody>
                ${g.trades.map(tr => {
                  const tc = tr.pnl >= 0 ? 'up' : 'down';
                  return `<tr>
                    <td>${fmtTimeUtc7(tr.time).slice(0, 11)}</td>
                    <td>${tr.srcSetupLbl || tr.tf}</td>
                    <td class="${tr.side === 'long' ? 'up' : 'down'}"><b>${tr.side.toUpperCase()}</b></td>
                    <td>${fmtP(tr.entry, g.sym)}</td>
                    <td class="down">${fmtP(tr.sl, g.sym)}</td>
                    <td class="up">${fmtP(tr.tp1, g.sym)}</td>
                    <td>${fmtP(tr.closePrice, g.sym)}</td>
                    <td>${tr.closeReason || tr.status}</td>
                    <td class="${tc}"><b>${tr.pnl >= 0 ? '+$' : '-$'}${Math.abs(tr.pnl).toFixed(2)}</b></td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
      }).join('');
      ptHistEl.querySelectorAll('[data-wk-toggle]').forEach(hd => {
        hd.addEventListener('click', () => hd.parentElement.classList.toggle('open'));
      });
    }

    $$('[data-bot-setup]').forEach(sel => sel.addEventListener('change', (e) => {
      const sym = sel.dataset.botSetup;
      const newSetup = e.target.value;
      state.autoPaper[sym].setup = newSetup;
      const scanTf = newSetup === 'h1' ? '45m' : '4h';
      runBotBacktestPast(state.autoPaper[sym], sym, scanTf, [0,1,2,3,4,5,6], 0, 24, state.autoPaper[sym].riskPct || 1);
      saveAutoBots();
      renderAutoBots();
    }));
    $$('[data-bot-toggle]').forEach(b => b.addEventListener('click', () => {
      const sym = b.dataset.botToggle;
      state.autoPaper[sym].enabled = !state.autoPaper[sym].enabled;
      saveAutoBots();
      renderAutoBots();
      toast(`${state.autoPaper[sym].enabled ? 'Bật' : 'Tắt'} Bot ${symMeta(sym).label}`);
    }));
    $$('[data-bot-reset]').forEach(b => b.addEventListener('click', () => {
      const sym = b.dataset.botReset;
      state.autoPaper[sym] = { enabled: true, setup: 'unified', balance: 10000, riskPct: 1, open: null, hist: [], lastBarT: 0 };
      saveAutoBots();
      renderAutoBots();
      toast(`Đã đặt lại Bot ${symMeta(sym).label} về $10,000`);
    }));
    $$('[data-bot-close]').forEach(b => b.addEventListener('click', () => {
      const sym = b.dataset.botClose;
      const cur = state.ticker[sym]?.price || state.autoPaper[sym].open?.entry;
      if (cur) closeAutoBotOrder(sym, cur, 'Đóng tay');
      renderAutoBots();
    }));
    $$('[data-bot-scan]').forEach(b => b.addEventListener('click', () => {
      const sym = b.dataset.botScan;
      syncAutoBotFromAllSignals(state.autoPaper[sym], sym); saveAutoBots(); renderAutoBots(); toast('Đã đồng bộ toàn bộ lệnh cho ' + symMeta(sym).label);
      saveAutoBots();
      renderAutoBots();
    }));

    // Bind User Custom Bots actions
    if (customListTop.length) {
      $$('[data-cbot-toggle]').forEach(b => b.addEventListener('click', () => {
        const cb = state.customBots.find(x => x.id === b.dataset.cbotToggle);
        if (cb) { cb.enabled = !cb.enabled; storage.set('t49_custom_bots_v30', state.customBots); renderAutoBots(); }
      }));
      $$('[data-cbot-del]').forEach(b => b.addEventListener('click', () => {
        state.customBots = state.customBots.filter(x => x.id !== b.dataset.cbotDel);
        storage.set('t49_custom_bots_v30', state.customBots);
        renderAutoBots();
        toast('Đã xoá bot tự cài đặt');
      }));
      $$('[data-cbot-scan]').forEach(b => b.addEventListener('click', () => {
        const cb = state.customBots.find(x => x.id === b.dataset.cbotScan);
        if (cb) {
          runBotBacktestPast(cb, cb.sym, cb.tf, cb.days, cb.startHr, cb.endHr, cb.riskPct);
          storage.set('t49_custom_bots_v30', state.customBots);
          renderAutoBots();
        }
      }));
    }
    $$('#autoBotsWrap [data-bhist-toggle]').forEach(el => el.addEventListener('click', () => el.classList.toggle('expanded')));
  }

  function isTimeInSchedule(tsMs, days, startHr, endHr) {
    const u7 = new Date(tsMs + 7 * 3600000);
    const dow = u7.getUTCDay();
    const hr = u7.getUTCHours();
    const dayOk = !days || !days.length || days.includes(dow);
    const hrOk = startHr <= endHr ? (hr >= startHr && hr < endHr) : (hr >= startHr || hr < endHr);
    return dayOk && hrOk;
  }

  function runBotBacktestPast(botObj, sym, tf, days, startHr, endHr, riskPct = 1) {
    if (!isSignalTfAllowed(tf)) { toast('Khung vào lệnh trực tiếp: ' + SIGNAL_TF_POLICY.label); return; }
    const arr = state.candles[keyOf(sym, tf)] || state.candles[keyOf(sym, '15m')] || state.candles[keyOf(sym, '1h')] || [];
    if (arr.length < 65) { toast('Chưa đủ nến lịch sử để quét cho ' + symMeta(sym).label); return; }
    const atrArr = calcATR(arr, 14);
    const ema50 = calcEMA(arr, 50);
    const ema20 = calcEMA(arr, 20);
    const rsiArr = calcRSI(arr, 14);
    const contract = symMeta(sym).contract || 1;
    let bal = 10000;
    const hist = [];

    let nextFreeIdx = 52;
    for (let i = 52; i < arr.length - 6; i += 2) {
      if (i < nextFreeIdx) continue; // Strictly 1 trade at a time, no overlapping orders
      const c = arr[i], p = arr[i - 1];
      if (!isTimeInSchedule(c.t, days, startHr, endHr)) continue;
      const atr = atrArr[i] || (c.c * 0.004);
      const e50 = ema50[i] || c.c;
      const e50Prev = ema50[i - 6] || e50;
      const e20 = ema20[i] || c.c;
      const rsi = rsiArr[i] || 50;
      const body = Math.abs(c.c - c.o);
      const rng = Math.max(1e-6, c.h - c.l);
      const htfArrB = state.candles[keyOf(sym, '4h')] || [];
      const htfBiasB = getHtfBiasAtTime(htfArrB, c.t);
      const swB = detectSidewayTargetDir(arr, i);
      let isLong = e20 >= e50;
      if (swB.isSideway && swB.dir !== 'flat') isLong = swB.dir === 'up';
      const hrBot7 = new Date(c.t + 7 * 3600 * 1000).getUTCHours();
      if (hrBot7 >= 23 || hrBot7 < 7) continue;
      if (htfBiasB === 'up' && !isLong) continue;
      if (htfBiasB === 'dn' && isLong) continue;
      if (checkEmaPullbackZone(arr, i, isLong, atr).blockEntry) continue;
      // Chặn đuổi giá quá xa vùng cân bằng Equilibrium 4H (giảm SL BTC H4)
      const h4WinB = htfArrB.slice(-30);
      if (h4WinB.length >= 10) {
        const h4HiB = Math.max(...h4WinB.map(b => b.h));
        const h4LoB = Math.min(...h4WinB.map(b => b.l));
        const h4EqB = (h4HiB + h4LoB) / 2;
        const h4SpanB = Math.max(1e-6, h4HiB - h4LoB);
        if (isLong && c.c > h4EqB + h4SpanB * 0.35) continue;
        if (!isLong && c.c < h4EqB - h4SpanB * 0.35) continue;
      }
      const bMtf = {
        '15m': getBias(state.candles[keyOf(sym, '15m')]),
        '1h':  getBias(state.candles[keyOf(sym, '1h')]),
        '4h':  getBias(state.candles[keyOf(sym, '4h')]),
        '1d':  getBias(state.candles[keyOf(sym, '1d')])
      };
      const bUp = Object.values(bMtf).filter(x => x === 'up').length;
      const bDn = Object.values(bMtf).filter(x => x === 'dn').length;
      const bLock = bDn >= 3 ? 'short' : (bUp >= 3 ? 'long' : null);
      if (bLock && (isLong ? 'long' : 'short') !== bLock) continue;
      const slopeOk = isLong ? (e50 >= e50Prev) : (e50 <= e50Prev);
      const trendOk = slopeOk && (isLong ? (c.c > e50 && p.c >= e50 * 0.998) : (c.c < e50 && p.c <= e50 * 1.002));
      const rsiOk = isLong ? (rsi >= 38 && rsi <= 63) : (rsi <= 62 && rsi >= 37);
      const pullbackOk = Math.abs(c.c - e20) <= atr * 1.55;
      const prevH = Math.max(arr[i-2].h, arr[i-3].h, arr[i-4].h, p.h);
      const prevL = Math.min(arr[i-2].l, arr[i-3].l, arr[i-4].l, p.l);
      const sweepLike = isLong ? (c.l < prevL && c.c > p.l) : (c.h > prevH && c.c < p.h);
      const dispLike = isLong ? (c.c > c.o && body >= atr * 0.85) : (c.c < c.o && body >= atr * 0.85);
      const lw = (Math.min(c.o, c.c) - c.l) / rng;
      const uw = (c.h - Math.max(c.o, c.c)) / rng;
      const confirmCandle = isLong
        ? ((c.c > c.o && p.c < p.o && c.c >= p.o) || (lw >= 0.45 && c.c >= c.o) || (c.c > c.o && body / rng >= 0.58))
        : ((c.c < c.o && p.c > p.o && c.c <= p.o) || (uw >= 0.45 && c.c <= c.o) || (c.c < c.o && body / rng >= 0.58));
      if (!(trendOk && rsiOk && pullbackOk && confirmCandle && (sweepLike || dispLike))) continue;

      const entry = c.c;
      let nearFvg = null, nearOb = null;
      for (let k = i; k >= Math.max(2, i - 14); k--) {
        if (!nearFvg) {
          if (isLong && arr[k].l > arr[k - 2].h) nearFvg = { origBot: arr[k - 2].h, origTop: arr[k].l };
          if (!isLong && arr[k].h < arr[k - 2].l) nearFvg = { origBot: arr[k].h, origTop: arr[k - 2].l };
        }
        if (!nearOb && k >= 1) {
          if (isLong && arr[k - 1].c < arr[k - 1].o && arr[k].c > arr[k - 1].h) nearOb = { bot: arr[k - 1].l, top: arr[k - 1].h };
          if (!isLong && arr[k - 1].c > arr[k - 1].o && arr[k].c < arr[k - 1].l) nearOb = { bot: arr[k - 1].l, top: arr[k - 1].h };
        }
        if (nearFvg && nearOb) break;
      }
      if (!nearFvg && !nearOb && !sweepLike) continue;
      const look = arr.slice(Math.max(0, i - 36), i);
      const botPools = look.length ? [
        { dir: 'up', price: Math.max(...look.map(b => b.h)), shortLbl: 'BSL', kind: 'SH' },
        { dir: 'dn', price: Math.min(...look.map(b => b.l)), shortLbl: 'SSL', kind: 'SL' }
      ] : [];
      const bLook = arr.slice(Math.max(0, i - 36), i + 1);
      const bSwH = bLook.length ? Math.max(...bLook.map(b => b.h)) : entry;
      const bSwL = bLook.length ? Math.min(...bLook.map(b => b.l)) : entry;
      const _botSetup = botObj.setup || 'h4';
      const _botAtrTf = _botSetup === 'h1' ? '2h' : '4h';
      const _botAtr = getAtrForTf(sym, _botAtrTf, 14).atr || atr;
      const smartB = computeSmartSlTp(isLong, entry, _botAtr, nearFvg, nearOb, botPools, tf, _botAtrTf, bSwH, bSwL, { sym, atrTf: _botAtrTf, allFvgs: detectFVGs(arr.slice(Math.max(0, i - 60), i + 1)), allObs: detectOBs(arr.slice(Math.max(0, i - 60), i + 1), 1.05, 6), swingHigh: bSwH, swingLow: bSwL });
      const slDist = smartB.slDist;
      const sl = smartB.sl;
      const _pivBack = getBrokenStructuralPivotTargets(sym, isLong, entry, getBotTpMinPriceDist(sym));
      const tp1 = _pivBack.tp1;
      const tp2 = _pivBack.tp2;
      const tp3 = _pivBack.tp3;
      let activeSl = sl;
      let hitTp1 = false;

      const maxBotBars = botObj.setup === 'h1' ? 288 : 576;
      let closeP = null, reason = '', closeIdx = i + 8;
      for (let j = i + 1; j <= Math.min(arr.length - 1, i + maxBotBars); j++) {
        // V5.3: Bỏ kéo SL về BE — bot tự chạy tới khi đạt ít nhất TP1 hoặc chạm SL gốc
        if (isLong) {
          if (arr[j].h >= tp1) { hitTp1 = true; closeP = tp1; reason = 'TP1'; closeIdx = j; break; }
          if (arr[j].l <= activeSl) { closeP = activeSl; reason = 'SL'; closeIdx = j; break; }
        } else {
          if (arr[j].l <= tp1) { hitTp1 = true; closeP = tp1; reason = 'TP1'; closeIdx = j; break; }
          if (arr[j].h >= activeSl) { closeP = activeSl; reason = 'SL'; closeIdx = j; break; }
        }
      }
      if (closeP == null) { nextFreeIdx = Math.max(closeIdx, i + 4); continue; }
      nextFreeIdx = Math.max(closeIdx + 2, i + 8);
      const qty = BOT_FIXED_LOT * contract;
      const pnl = (isLong ? closeP - entry : entry - closeP) * qty;
      bal = +(bal + pnl).toFixed(2);
      hist.unshift({ id: uid(), sym, tf, side: isLong ? 'long' : 'short', entry, sl, tp1, closePrice: closeP, pnl, reason, openTime: c.t, closeTime: arr[closeIdx]?.t || c.t });
    }
    botObj.balance = bal;
    botObj.hist = hist.slice(0, 500);
    const _st = calcPerfStats(botObj.hist);
    botObj.totalPnl = +_st.totalPnl.toFixed(2);
    botObj.pf = _st.pf;
    botObj.maxDd = _st.maxDd;
    toast(`🤖 Quét quá khứ ${symMeta(sym).label}: ${hist.length} lệnh · Số dư $${bal.toFixed(2)}`);
  }

  function prefillPaperFromSignal(force) {
    const sig = evaluateSignal(state.sym, state.tf);
    if (!sig) return;
    if ($('#ptEntry') && (force || !$('#ptEntry').value)) {
      $('#ptEntry').value = sig.entry.toFixed(symMeta().dec);
      $('#ptSl').value = sig.sl.toFixed(symMeta().dec);
      $('#ptTp').value = sig.tp2.toFixed(symMeta().dec);
    }
  }

  function openPaperOrder(side) {
    const entry = +($('#ptEntry')?.value) || (state.ticker[state.sym]?.price || symMeta().base);
    const sl = +($('#ptSl')?.value) || 0;
    const tp = +($('#ptTp')?.value) || 0;
    const riskPct = Math.max(0.1, Math.min(10, +($('#ptRiskPct')?.value) || 1));
    if (!sl || sl === entry) { toast('Vui lòng nhập Stop Loss hợp lệ khác Entry'); return; }
    const riskUsd = state.paper.balance * (riskPct / 100);
    const contract = symMeta().contract || 1;
    const lot = riskUsd / (Math.abs(entry - sl) * contract);
    const qty = lot * contract;
    state.paper.open.unshift({
      id: uid(), sym: state.sym, side, entry, sl, tp: tp || 0, qty, lot, riskUsd, time: Date.now()
    });
    storage.set('t49_paper', state.paper);
    renderPaper();
    toast(`Đã mở lệnh giả lập ${side.toUpperCase()} ${symMeta().label}`);
  }

  function closePaperOrder(id) {
    const idx = state.paper.open.findIndex(o => o.id === id);
    if (idx < 0) return;
    const o = state.paper.open.splice(idx, 1)[0];
    const cur = state.ticker[o.sym]?.price || o.entry;
    const pnl = (o.side === 'long' ? cur - o.entry : o.entry - cur) * o.qty;
    state.paper.balance += pnl;
    state.paper.hist.unshift({ ...o, closePrice: cur, pnl, closeTime: Date.now() });
    if (state.paper.hist.length > 500) state.paper.hist.pop();
    storage.set('t49_paper', state.paper);
    renderPaper();
    toast(`Đã đóng lệnh: ${pnl >= 0 ? '+$' : '-$'}${Math.abs(pnl).toFixed(2)}`);
  }

  function renderPaperAllSummary() {
    const body = $('#paperAllSummaryBody');
    const badge = $('#ptAllWrBadge');
    if (!body || !badge) return;
    $$('.pt-all-setup-btn').forEach(b => b.classList.toggle('active', b.dataset.ptsetup === state.ptAllSetup));
    const setups = state.ptAllSetup === 'all' ? ['h4', 'm5_h1'] : [state.ptAllSetup === 'h1' ? 'intraday' : state.ptAllSetup];
    const perSym = [];
    let combined = [];
    const _activePaperSym = state.sym || 'PAXGUSDT';
    if ($('#ptAllSymLbl')) $('#ptAllSymLbl').textContent = symMeta(_activePaperSym).label;
    if ($('#ptHistSymLbl')) $('#ptHistSymLbl').textContent = symMeta(_activePaperSym).label;
    for (const s of SYMBOLS.filter(x => x.id === _activePaperSym)) {
      let arrS = [];
      arrS = state.ptAllSetup === 'intraday'
        ? buildIntradaySignalsForSym(s.id, 100)
        : (state.ptAllSetup === 'h1_div'
            ? buildH1DivSignalsForSym(s.id, 100)
            : (state.ptAllSetup === 'fvg_h1' ? buildFvgH1SignalsForSym(s.id, 100) : (state.ptAllSetup === 'smc' ? buildSmcSignalsForSym(s.id, 100) : (state.ptAllSetup === 'smc_m15' ? buildSmcM15SignalsForSym(s.id, 100) : []))));
      if (state.ptAllSetup !== 'intraday' && state.ptAllSetup !== 'h1_div' && state.ptAllSetup !== 'fvg_h1' && state.ptAllSetup !== 'smc' && state.ptAllSetup !== 'smc_m15') {
        for (const stp of setups) arrS = arrS.concat(buildRecentSignalHistoryForSym(s.id, 100, stp));
      }
      const w = arrS.filter(x => x.status === 'win').length;
      const l = arrS.filter(x => x.status === 'loss').length;
      const cl = w + l;
      const tpr = calcTpRates(arrS);
      perSym.push({ sym: s.id, label: s.label, total: arrS.length, w, l, cl, wr: cl ? Math.round((w / cl) * 100) : 0, tpr });
      combined = combined.concat(arrS);
    }
    const totW = combined.filter(x => x.status === 'win').length;
    const totL = combined.filter(x => x.status === 'loss').length;
    const totCl = totW + totL;
    const totWr = totCl ? Math.round((totW / totCl) * 100) : 0;
    const allTp = calcTpRates(combined);
    badge.className = `acc-pill ${totWr >= 60 ? 'high' : (totWr >= 45 ? 'mid' : 'low')}`;
    badge.textContent = totCl ? `${totWr}% WR` : '--%';
    body.innerHTML = `
      <div class="sh-stats">
        <div class="sh-stat"><span>Tổng lệnh</span><b>${combined.length}</b></div>
        <div class="sh-stat"><span>WIN</span><b class="up">${totW}</b></div>
        <div class="sh-stat"><span>LOSS</span><b class="down">${totL}</b></div>
        <div class="sh-stat"><span>Winrate</span><b class="gold">${totCl ? totWr + '%' : '—'}</b></div>
      </div>
      <div class="tp-rates-row">
        <div class="tp-rate-box"><span>Đạt TP1 (Mục tiêu)</span><b class="up">${allTp.p1}%</b><small>${allTp.t1}/${allTp.n}</small></div>
        <div class="tp-rate-box"><span>Đạt TP2</span><b class="gold">${allTp.p2}%</b><small>${allTp.t2}/${allTp.n}</small></div>
        <div class="tp-rate-box"><span>Đạt TP3</span><b style="color:#0ea5e9">${allTp.p3}%</b><small>${allTp.t3}/${allTp.n}</small></div>
      </div>
      ${perSym.map(r => `<div class="pt-all-sym-row">
        <b>${r.label} <small style="color:var(--text-3)">(${r.w}/${r.cl})</small></b>
        <span>TP1 <b class="up">${r.tpr.p1}%</b> · TP2 <b class="gold">${r.tpr.p2}%</b> · TP3 <b style="color:#0ea5e9">${r.tpr.p3}%</b></span>
      </div>`).join('')}
      <div style="margin-top:6px;padding-top:5px;border-top:1px dashed var(--border)">
        <div style="font-size:9.3px;color:var(--text-3);margin-bottom:4px">Nhấn phương pháp để xem lịch sử lệnh &amp; tổng lợi nhuận theo giá:</div>
        <div style="display:flex;flex-wrap:wrap;gap:4px">
          <button type="button" class="btn-sec" data-bmh="intraday" style="height:22px;font-size:9.5px;padding:0 7px">Intraday</button>
          <button type="button" class="btn-sec" data-bmh="h1_div" style="height:22px;font-size:9.5px;padding:0 7px">M15·M30·1H·4H PK kép</button>
          <button type="button" class="btn-sec" data-bmh="smc" style="height:22px;font-size:9.5px;padding:0 7px">SMC</button>
        </div>
      </div>
    `;
    $$('[data-bmh]').forEach(btn => btn.addEventListener('click', () => showBotMethodHistoryModalV98(btn.dataset.bmh, btn.textContent.trim())));
    if ($('#btnCloseBmh')) $('#btnCloseBmh').onclick = () => { if ($('#botMethodHistCard')) $('#botMethodHistCard').style.display = 'none'; };
  }

  function renderPaper() {
    if (!$('#ptOpenList') || !$('#ptHistList')) return;
    ensureAutoBots();
    let unreal = 0;
    for (const bSym of ['PAXGUSDT', 'BTCUSDT']) {
      if (state.candles[keyOf(bSym, '15m')]?.length >= 65 || state.candles[keyOf(bSym, '5m')]?.length >= 65) {
        syncAutoBotFromAllSignals(state.autoPaper[bSym], bSym);
      }
    }
    const botAllOrders = [];
    const seenBotKey = new Set();
    const _paperSyms = [state.sym || 'PAXGUSDT'];
    for (const bSym of _paperSyms) {
      const bList = Array.isArray(state.autoPaper[bSym]?.openList) ? state.autoPaper[bSym].openList : (state.autoPaper[bSym]?.open ? [state.autoPaper[bSym].open] : []);
      const iList = (buildIntradaySignalsForSym(bSym, 50) || []).filter(x => x.status === 'open' || x.status === 'pending');
      const fvgH1List = (typeof buildFvgH1SignalsForSym === 'function' ? buildFvgH1SignalsForSym(bSym, 50) : []).filter(x => x.status === 'open' || x.status === 'pending');
      const smcList = (typeof buildSmcSignalsForSym === 'function' ? buildSmcSignalsForSym(bSym, 50) : []).filter(x => x.status === 'open' || x.status === 'pending');
      const rawSymList = [...bList, ...iList, ...fvgH1List, ...smcList];
      for (const s of rawSymList) {
        const kId = s.id || '';
        const kGeo = `${bSym}_${s.side}_${Math.round((Number(s.entry) || 0) * 10)}_${Math.round(((s.time || s.openTime || 0)) / 900000)}`;
        if ((kId && seenBotKey.has(kId)) || seenBotKey.has(kGeo)) continue;
        if (kId) seenBotKey.add(kId);
        const k = kGeo;
        if (seenBotKey.has(k)) continue;
        seenBotKey.add(k);
        const contract = symMeta(bSym).contract || 1;
        botAllOrders.push({
          ...s,
          sym: s.sym || bSym,
          setup: s.setup || 'intraday',
          srcSetupLbl: s.srcSetupLbl || (s.setup === 'fib_ext' ? 'Fib' : (s.setup === 'fvg_h1' ? 'FVG H1' : (s.setup === 'smc' ? 'SMC' : (s.setup === 'h1_div' ? '1H PK' : 'H4/M15')))),
          lot: s.lot || BOT_FIXED_LOT,
          qty: s.qty || (BOT_FIXED_LOT * contract),
          openTime: s.openTime || s.time || s.barT
        });
      }
    }
    const botOpens = botAllOrders.filter(o => o.status !== 'pending').sort((a, b) => (b.openTime || 0) - (a.openTime || 0));
    const botPendings = botAllOrders.filter(o => o.status === 'pending').sort((a, b) => (b.openTime || 0) - (a.openTime || 0));
    $('#ptOpenCnt').textContent = state.paper.open.length + (botOpens.length ? ` (+${botOpens.length} Bot)` : '');
    const manualHtml = state.paper.open.map(o => {
      const cur = state.ticker[o.sym]?.price || o.entry;
      const pnl = (o.side === 'long' ? cur - o.entry : o.entry - cur) * o.qty;
      unreal += pnl;
      return `<div class="pos-item">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <b><span class="bot-open-badge">TAY</span><span class="${o.side === 'long' ? 'up' : 'down'}">${o.side.toUpperCase()}</span> ${symMeta(o.sym).label} ${o.lot ? `<small style="color:var(--gold)">(${o.lot.toFixed(3)} lot)</small>` : ''}</b>
          <b class="${pnl >= 0 ? 'up' : 'down'} mono">${pnl >= 0 ? '+$' : '-$'}${Math.abs(pnl).toFixed(2)}</b>
        </div>
        <div style="color:var(--text-3);font-size:11px">Entry ${fmtP(o.entry, o.sym)} · SL ${fmtP(o.sl, o.sym)} ${o.tp ? `· TP ${fmtP(o.tp, o.sym)}` : ''}</div>
        <div style="color:var(--text-3);font-size:10px">🕒 Vào lệnh: ${fmtTimeUtc7(o.time)}</div>
        <button class="btn-sec" style="height:24px;font-size:11px" data-close-pos="${o.id}">Đóng theo giá hiện tại (${fmtP(cur, o.sym)})</button>
      </div>`;
    }).join('');
    const botOpenHtml = botOpens.map(o => {
      const cur = state.ticker[o.sym]?.price || o.entry;
      const pnl = (o.side === 'long' ? cur - o.entry : o.entry - cur) * o.qty; // Bot PnL kept separate from manual account
      return `<div class="pos-item">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <b><span class="bot-open-badge">BOT</span><span class="${o.side === 'long' ? 'up' : 'down'}">${o.side.toUpperCase()}</span> ${symMeta(o.sym).label} <small style="color:var(--gold)">[${o.srcSetupLbl}]</small></b>
          <b class="${pnl >= 0 ? 'up' : 'down'} mono">${pnl >= 0 ? '+$' : '-$'}${Math.abs(pnl).toFixed(2)}</b>
        </div>
        <div style="color:var(--text-3);font-size:11px">Entry ${fmtP(o.entry, o.sym)} · SL ${fmtP(o.sl, o.sym)} · TP1 ${fmtP(o.tp1, o.sym)}${o.tp2 ? ` · TP2 ${fmtP(o.tp2, o.sym)}` : ''}</div>
        <div style="color:var(--text-3);font-size:10px">🕒 Vào lệnh: ${fmtTimeUtc7(o.openTime || o.barT)} · ${TF_LBL[o.tf] || o.tf}</div>
      </div>`;
    }).join('');
    const ptOpenListEl = $('#ptOpenList');
    ptOpenListEl.innerHTML = (manualHtml + botOpenHtml) || '<div style="font-size:11.5px;color:var(--text-3)">Chưa có lệnh đang mở.</div>';

    // Bổ sung khu vực ⏳ Lệnh chờ khớp ngay phía dưới #ptOpenList
    let ptPendWrap = $('#ptPendingWrap');
    if (!ptPendWrap && ptOpenListEl && ptOpenListEl.parentElement) {
      ptPendWrap = document.createElement('div');
      ptPendWrap.id = 'ptPendingWrap';
      ptPendWrap.style.marginTop = '10px';
      ptOpenListEl.insertAdjacentElement('afterend', ptPendWrap);
    }
    if (ptPendWrap) {
      const pendHtml = botPendings.map(o => `<div class="pos-item" style="border-left:2px solid var(--gold)">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <b><span class="bot-open-badge" style="background:rgba(234,179,8,.18);color:var(--gold)">CHỜ</span><span class="${o.side === 'long' ? 'up' : 'down'}">${o.side.toUpperCase()}</span> ${symMeta(o.sym).label} <small style="color:var(--gold)">[${o.srcSetupLbl}]</small></b>
          <b class="gold mono" style="font-size:10.5px">Chờ khớp</b>
        </div>
        <div style="color:var(--text-3);font-size:11px">Entry ${fmtP(o.entry, o.sym)} · SL ${fmtP(o.sl, o.sym)} · TP1 ${fmtP(o.tp1, o.sym)}${o.tp2 ? ` · TP2 ${fmtP(o.tp2, o.sym)}` : ''}</div>
        <div style="color:var(--text-3);font-size:10px">🕒 Tạo lúc: ${fmtTimeUtc7(o.openTime || o.barT)} · ${TF_LBL[o.tf] || o.tf}</div>
      </div>`).join('');
      ptPendWrap.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:700;color:var(--gold);margin-bottom:5px"><span>⏳ Lệnh chờ khớp</span><span>${botPendings.length}</span></div>${pendHtml || '<div style="font-size:11px;color:var(--text-3)">Chưa có lệnh chờ khớp.</div>'}`;
    }

    $$('#ptOpenList [data-close-pos]').forEach(b => b.addEventListener('click', () => closePaperOrder(b.dataset.closePos)));

    if ($('#ptBalance')) $('#ptBalance').textContent = `$${state.paper.balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const uEl = $('#ptUnrealized');
    if (uEl) {
      uEl.textContent = `${unreal >= 0 ? '+$' : '-$'}${Math.abs(unreal).toFixed(2)}`;
      uEl.className = `mono ${unreal >= 0 ? 'up' : 'down'}`;
    }

    const wins = state.paper.hist.filter(h => h.pnl > 0).length;
    const tot = state.paper.hist.length;
    if ($('#ptWinrate')) $('#ptWinrate').textContent = `${tot ? Math.round((wins / tot) * 100) : 0}% (${wins}/${tot})`;
    $('#ptHistCnt').textContent = tot;
    $('#ptHistList').classList.add('pt-hist-scroll');
    $('#ptHistList').innerHTML = state.paper.hist.map(h =>
      `<div class="kv-row"><span>${h.side.toUpperCase()} ${symMeta(h.sym).label}<br><small style="color:var(--text-3);font-size:9.5px">🕒 ${fmtTimeUtc7(h.time || h.closeTime)}</small></span><b class="${h.pnl >= 0 ? 'up' : 'down'}">${h.pnl >= 0 ? '+$' : '-$'}${Math.abs(h.pnl).toFixed(2)}</b></div>`
    ).join('') || '<div style="font-size:11.5px;color:var(--text-3)">Chưa có lịch sử.</div>';
  }

  // ==================== INTERACTIONS (CHART + DRAWING) ====================
  function snapOHLC(idx, price) {
    if (!state.magnet) return price;
    const arr = getActiveCandles();
    const c = arr[Math.max(0, Math.min(arr.length - 1, idx))];
    if (!c) return price;
    const pts = [c.o, c.h, c.l, c.c];
    return pts.reduce((best, p) => Math.abs(p - price) < Math.abs(best - price) ? p : best, pts[0]);
  }

  function pointerToData(ev) {
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    const layout = getLayout();
    const arr = getActiveCandles();
    const b = getVisibleBounds(arr);
    const { idxOfX, pOfY } = makeCoords(layout, b);
    const idx = Math.max(0, Math.min(arr.length - 1, idxOfX(x)));
    const price = snapOHLC(idx, pOfY(y));
    return { x, y, idx, price, b };
  }

  const TOOL_HINTS = {
    trendline: 'Trendline: chạm điểm 1 → chạm điểm 2',
    hline: 'Đường ngang: chạm vị trí giá cần kẻ',
    channel: 'Kênh song song: chạm điểm 1 → điểm 2',
    fib: 'Fibo (0.618–0.705 OTE): chạm đầu sóng → cuối sóng',
    rect: 'Hộp / Order Block: chạm góc 1 → góc 2',
    fvg: 'FVG 50%: chạm góc 1 → góc 2',
    long: 'Vị thế LONG: chạm điểm Entry → điểm TP',
    short: 'Vị thế SHORT: chạm điểm Entry → điểm TP',
    plan49: 'Kế hoạch lệnh: chạm vị trí Entry để tính lot',
    text: 'Ghi chú: chạm vị trí muốn chèn chữ',
    ruler: 'Thước đo: chạm điểm đầu → điểm cuối'
  };
  function setTool(tool) {
    state.tool = tool;
    state.draft = null;
    $$('[data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === tool));
    canvas.style.cursor = tool === 'cursor' ? 'crosshair' : 'cell';
    const hint = $('#drawHint');
    if (hint && TOOL_HINTS[tool]) {
      $('#drawHintText').textContent = TOOL_HINTS[tool];
      hint.classList.add('show');
    } else if (hint) {
      hint.classList.remove('show');
    }
  }

  function openPlan49(entry) {
    const sig = evaluateSignal(state.sym, state.tf);
    const atr = sig?.atr || entry * 0.006;
    const side = sig?.side || 'long';
    $('#p49Side').value = side;
    $('#p49Entry').value = entry.toFixed(symMeta().dec);
    $('#p49Sl').value = (side === 'long' ? entry - atr * 1.4 : entry + atr * 1.4).toFixed(symMeta().dec);
    $('#p49Tp').value = (side === 'long' ? entry + atr * 3.0 : entry - atr * 3.0).toFixed(symMeta().dec);
    calcPlan49();
    openModal('modalPlan49');
  }

  function calcPlan49() {
    const cap = +$('#p49Cap').value || 10000;
    const risk = +$('#p49Risk').value || 1;
    const entry = +$('#p49Entry').value || 0;
    const sl = +$('#p49Sl').value || 0;
    const tp = +$('#p49Tp').value || 0;
    const riskUsd = cap * (risk / 100);
    const dist = Math.abs(entry - sl);
    const contract = symMeta().contract || 1;
    const lot = dist > 0 ? riskUsd / (dist * contract) : 0;
    const rr = dist > 0 ? Math.abs(tp - entry) / dist : 0;
    const profitUsd = riskUsd * rr;
    $('#p49Result').innerHTML = `
      <div class="kv-row"><span>Số tiền rủi ro</span><b class="down">-$${riskUsd.toFixed(2)}</b></div>
      <div class="kv-row"><span>Khoảng cách SL</span><b>${fmtP(dist)}</b></div>
      <div class="kv-row"><span>Khối lượng chuẩn (lot)</span><b class="gold">${lot.toFixed(2)} lot</b></div>
      <div class="kv-row"><span>Quy ước hợp đồng</span><b>1 lot = ${contract} ${symMeta().unit}</b></div>
      <div class="kv-row"><span>Tỷ lệ R:R</span><b>1 : ${rr.toFixed(2)}</b></div>
      <div class="kv-row"><span>Lợi nhuận dự kiến (TP)</span><b class="up">+$${profitUsd.toFixed(2)}</b></div>
    `;
  }

  function hitTestDrawing(x, y) {
    if (state.hideDraw) return null;
    const arr = getActiveCandles();
    if (arr.length < 2) return null;
    const layout = getLayout();
    const b = getVisibleBounds(arr);
    const { xOf, yOf } = makeCoords(layout, b);
    const list = getDraws();
    const tol = 11;
    const distSeg = (px, py, x1, y1, x2, y2) => {
      const dx = x2 - x1, dy = y2 - y1;
      const len2 = dx * dx + dy * dy;
      if (len2 < 1) return Math.hypot(px - x1, py - y1);
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    };
    for (let k = list.length - 1; k >= 0; k--) {
      const d = list[k];
      if (d.type === 'hline' && Math.abs(y - yOf(d.p1)) <= tol) return d;
      if ((d.type === 'trendline' || d.type === 'channel') && distSeg(x, y, xOf(d.i1), yOf(d.p1), xOf(d.i2), yOf(d.p2)) <= tol) return d;
      if (d.type === 'fibext') {
        if (distSeg(x, y, xOf(d.i1), yOf(d.p1), xOf(d.i2), yOf(d.p2)) <= tol) return d;
        if (d.i3 != null && d.p3 != null) {
          if (distSeg(x, y, xOf(d.i2), yOf(d.p2), xOf(d.i3), yOf(d.p3)) <= tol) return d;
          const xC = xOf(d.i3), yC = yOf(d.p3);
          const leg = Math.abs(d.p2 - d.p1);
          const sign = d.p2 >= d.p1 ? 1 : -1;
          const xE = Math.min(PAD.left + layout.plotW - 4, Math.max(xC + 90, xC + 110));
          const y0 = yC, yMax = yOf(d.p3 + sign * leg * 2.618);
          if (x >= xC - tol && x <= xE + tol && y >= Math.min(y0, yMax) - tol && y <= Math.max(y0, yMax) + tol) return d;
        }
      }
      if (d.type === 'rect' || d.type === 'fvg' || d.type === 'ruler' || d.type === 'fib') {
        const x1 = Math.min(xOf(d.i1), xOf(d.i2)), x2 = Math.max(xOf(d.i1), xOf(d.i2));
        const y1 = Math.min(yOf(d.p1), yOf(d.p2)), y2 = Math.max(yOf(d.p1), yOf(d.p2));
        if (x >= x1 - tol && x <= x2 + tol && y >= y1 - tol && y <= y2 + tol) return d;
      }
      if (d.type === 'long' || d.type === 'short') {
        const maxR = PAD.left + layout.plotW - 6;
        const x1 = Math.max(PAD.left + 4, Math.min(Math.min(xOf(d.i1), xOf(d.i2)), maxR - 96));
        const w = Math.max(76, Math.min(maxR - x1, Math.abs(xOf(d.i2) - xOf(d.i1))));
        const yMin = Math.min(yOf(d.entry), yOf(d.sl), yOf(d.tp));
        const yMax = Math.max(yOf(d.entry), yOf(d.sl), yOf(d.tp));
        if (x >= x1 - tol && x <= x1 + w + tol && y >= yMin - tol && y <= yMax + tol) return d;
      }
      if (d.type === 'text') {
        const tx = xOf(d.i1), ty = yOf(d.p1);
        if (x >= tx - 10 && x <= tx + 130 && y >= ty - 18 && y <= ty + 8) return d;
      }
    }
    return null;
  }

  function hitTestHandle(d, x, y) {
    if (!d || d.locked) return null;
    const arr = getActiveCandles();
    if (arr.length < 2) return null;
    const layout = getLayout();
    const b = getVisibleBounds(arr);
    const { xOf, yOf } = makeCoords(layout, b);
    const tol = 12;
    if (d.type === 'hline' && Math.abs(y - yOf(d.p1)) <= tol) return 'p1';
    if (d.type === 'long' || d.type === 'short') {
      const maxR = PAD.left + layout.plotW - 6;
      const x1 = Math.max(PAD.left + 4, Math.min(Math.min(xOf(d.i1), xOf(d.i2)), maxR - 96));
      const w = Math.max(76, Math.min(maxR - x1, Math.abs(xOf(d.i2) - xOf(d.i1))));
      if (x >= x1 - tol && x <= x1 + w + tol) {
        if (Math.abs(y - yOf(d.tp)) <= tol) return 'tp';
        if (Math.abs(y - yOf(d.sl)) <= tol) return 'sl';
        if (Math.abs(y - yOf(d.entry)) <= tol) return 'entry';
      }
      return null;
    }
    if (d.i1 != null && d.p1 != null && Math.hypot(x - xOf(d.i1), y - yOf(d.p1)) <= tol) return 'pt1';
    if (d.i2 != null && d.p2 != null && Math.hypot(x - xOf(d.i2), y - yOf(d.p2)) <= tol) return 'pt2';
    if (d.i3 != null && d.p3 != null && Math.hypot(x - xOf(d.i3), y - yOf(d.p3)) <= tol) return 'pt3';
    return null;
  }

  function updateSelDrawBar() {
    const bar = $('#selDrawBar');
    if (!bar) return;
    const obj = getDraws().find(d => d.id === state.selectedDrawId);
    if (!obj) { bar.classList.remove('show'); return; }
    const names = { hline: 'Đường ngang', trendline: 'Trendline', channel: 'Kênh song song', rect: 'Hộp / OB', fvg: 'FVG', fib: 'Fibonacci', fibext: 'Fibo Extension', long: 'Vị thế LONG', short: 'Vị thế SHORT', text: 'Ghi chú', ruler: 'Thước đo' };
    $('#selDrawLbl').textContent = `${obj.locked ? '🔒 ' : ''}${names[obj.type] || obj.type}`;
    const lockBtn = $('#btnLockSelected');
    if (lockBtn) lockBtn.textContent = obj.locked ? '🔓 Mở khoá' : '🔒 Khoá';
    const delBtn = $('#btnDelSelected');
    if (delBtn) delBtn.style.opacity = obj.locked ? '0.45' : '1';
    bar.classList.add('show');
  }

  canvas.addEventListener('pointerdown', (ev) => {
    const pt = pointerToData(ev);
    const layout = getLayout();
    const onPriceAxis = pt.x >= PAD.left + layout.plotW;

    if (state.tool === 'cursor') {
      // Kéo dọc cột giá để co/giãn tỷ lệ trục Y
      if (onPriceAxis) {
        state.drag = { mode: 'priceScale', startY: ev.clientY, startScale: state.pricePadScale };
        canvas.setPointerCapture(ev.pointerId);
        return;
      }
      const hit = hitTestDrawing(pt.x, pt.y);
      state.selectedDrawId = hit ? hit.id : null;
      updateSelDrawBar();
      if (hit && !hit.locked) {
        const handle = hitTestHandle(hit, pt.x, pt.y);
        pushUndo();
        state.drag = {
          mode: handle ? 'drawHandle' : 'drawMove',
          drawId: hit.id,
          handle,
          startIdx: pt.idx,
          startPrice: pt.price,
          orig: { ...hit }
        };
        canvas.setPointerCapture(ev.pointerId);
        renderChart();
        return;
      }
      // Kéo tự do 2 chiều (ngang + dọc) trên biểu đồ
      state.drag = {
        mode: 'pan',
        startX: ev.clientX,
        startY: ev.clientY,
        startOffset: state.viewOffset,
        startPan: state.pricePan || 0,
        startMinP: pt.b.minP,
        startMaxP: pt.b.maxP
      };
      canvas.setPointerCapture(ev.pointerId);
      renderChart();
      return;
    }
    if (state.tool === 'hline') {
      pushUndo();
      getDraws().push({ id: uid(), type: 'hline', p1: pt.price });
      saveDraws(); renderChart();
      toast('Đã kẻ đường ngang tại ' + fmtP(pt.price));
      if (!state.stayDraw) setTool('cursor');
      return;
    }
    if (state.tool === 'text') {
      state.pendingTextPos = { i1: pt.idx, p1: pt.price };
      $('#txtDrawInput').value = '';
      openModal('modalText');
      return;
    }
    if (state.tool === 'plan49') {
      state.pendingPlan49 = { i1: pt.idx };
      openPlan49(pt.price);
      return;
    }
    if (!state.draft) {
      if (state.tool === 'long' || state.tool === 'short') {
        const isLong = state.tool === 'long';
        const arr = getActiveCandles();
        const atr = (calcATR(arr, 14)[arr.length - 1]) || pt.price * 0.005;
        state.draft = {
          id: uid(), type: state.tool, i1: pt.idx, i2: pt.idx + 12,
          entry: pt.price,
          sl: isLong ? pt.price - atr * 1.4 : pt.price + atr * 1.4,
          tp: isLong ? pt.price + atr * 2.8 : pt.price - atr * 2.8
        };
      } else if (state.tool === 'fibext') {
        state.draft = { id: uid(), type: 'fibext', i1: pt.idx, p1: pt.price, i2: pt.idx, p2: pt.price, i3: null, p3: null, step: 2 };
        toast('Chọn điểm B (kết thúc sóng đẩy A→B)');
      } else {
        state.draft = { id: uid(), type: state.tool, i1: pt.idx, p1: pt.price, i2: pt.idx, p2: pt.price };
      }
      renderChart();
    } else if (state.draft.type === 'fibext' && state.draft.step === 2) {
      state.draft.i2 = pt.idx;
      state.draft.p2 = pt.price;
      state.draft.i3 = pt.idx;
      state.draft.p3 = pt.price;
      state.draft.step = 3;
      toast('Chọn điểm C (điểm hồi quy để chiếu Fibo Ext)');
      renderChart();
    } else {
      // Complete drawing (2-click or 3-click fibext)
      pushUndo();
      const finished = { ...state.draft };
      delete finished.step;
      getDraws().push(finished);
      state.draft = null;
      saveDraws(); renderChart();
      if (!state.stayDraw) setTool('cursor');
    }
  });

  canvas.addEventListener('pointermove', (ev) => {
    const pt = pointerToData(ev);
    state.cross = { x: pt.x, y: pt.y, idx: pt.idx, price: pt.price };

    if (state.drag && state.tool === 'cursor') {
      const layout = getLayout();
      if (state.drag.mode === 'priceScale') {
        const dy = ev.clientY - state.drag.startY;
        const factor = Math.exp(dy * 0.006);
        state.pricePadScale = Math.max(0.25, Math.min(6, state.drag.startScale * factor));
        state.scaleAuto = false;
        $('#btnScaleAuto')?.classList.remove('active');
      } else if (state.drag.mode === 'drawHandle' || state.drag.mode === 'drawMove') {
        const d = getDraws().find(x => x.id === state.drag.drawId);
        if (d && !d.locked) {
          const orig = state.drag.orig;
          const di = pt.idx - state.drag.startIdx;
          const dp = pt.price - state.drag.startPrice;
          if (state.drag.mode === 'drawHandle') {
            if (state.drag.handle === 'p1') d.p1 = pt.price;
            else if (state.drag.handle === 'pt1') { d.i1 = pt.idx; d.p1 = pt.price; }
            else if (state.drag.handle === 'pt2') { d.i2 = pt.idx; d.p2 = pt.price; }
            else if (state.drag.handle === 'pt3') { d.i3 = pt.idx; d.p3 = pt.price; }
            else if (state.drag.handle === 'entry') d.entry = pt.price;
            else if (state.drag.handle === 'sl') d.sl = pt.price;
            else if (state.drag.handle === 'tp') d.tp = pt.price;
          } else {
            if (d.type === 'hline') d.p1 = orig.p1 + dp;
            else if (d.type === 'text') { d.i1 = orig.i1 + di; d.p1 = orig.p1 + dp; }
            else if (d.type === 'long' || d.type === 'short') {
              d.i1 = orig.i1 + di; d.i2 = orig.i2 + di;
              d.entry = orig.entry + dp; d.sl = orig.sl + dp; d.tp = orig.tp + dp;
            } else {
              d.i1 = orig.i1 + di; d.i2 = orig.i2 + di;
              d.p1 = orig.p1 + dp; d.p2 = orig.p2 + dp;
              if (d.type === 'fibext' && orig.i3 != null && orig.p3 != null) {
                d.i3 = orig.i3 + di; d.p3 = orig.p3 + dp;
              }
            }
          }
          saveDraws();
        }
      } else {
        // Kéo tự do 2 chiều ngang & dọc (cho phép kéo cả sang vùng trống tương lai)
        const dx = ev.clientX - state.drag.startX;
        const dy = ev.clientY - state.drag.startY;
        const barsPerPx = state.viewCount / Math.max(1, layout.plotW);
        const deltaBars = Math.round(dx * barsPerPx);
        const maxOff = Math.max(0, getActiveCandles().length - 12);
        const minFutureOff = -Math.round(state.viewCount * 0.65);
        state.viewOffset = Math.max(minFutureOff, Math.min(maxOff, state.drag.startOffset + deltaBars));
        const priceRange = state.drag.startMaxP - state.drag.startMinP;
        if (Number.isFinite(priceRange) && priceRange > 0 && !state.scaleLog) {
          state.pricePan = state.drag.startPan + (dy / Math.max(1, layout.plotH)) * priceRange;
          if (Math.abs(dy) > 3) {
            state.scaleAuto = false;
            $('#btnScaleAuto')?.classList.remove('active');
          }
        }
      }
    }
    if (state.draft) {
      if (state.draft.type === 'long' || state.draft.type === 'short') {
        state.draft.i2 = Math.max(state.draft.i1 + 3, pt.idx);
        state.draft.tp = pt.price;
      } else if (state.draft.type === 'fibext' && state.draft.step === 3) {
        state.draft.i3 = pt.idx;
        state.draft.p3 = pt.price;
      } else {
        state.draft.i2 = pt.idx;
        state.draft.p2 = pt.price;
      }
    }
    renderChart();
  });

  canvas.addEventListener('pointerup', () => { state.drag = null; });
  canvas.addEventListener('dblclick', () => { state.pricePadScale = 1; state.pricePan = 0; state.scaleAuto = true; $('#btnScaleAuto')?.classList.add('active'); renderChart(); toast('Đã căn lại trục giá tự động'); });
  canvas.addEventListener('pointerleave', () => { state.cross = null; if (!state.drag) renderChart(); });

  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const factor = ev.deltaY > 0 ? 1.14 : 0.88;
    const maxLen = Math.max(40, getActiveCandles().length);
    state.viewCount = Math.max(20, Math.min(maxLen, Math.round(state.viewCount * factor)));
    // Giữ nến trong khung nhìn khi phóng to / thu nhỏ
    const minFutureOff = -Math.round(state.viewCount * 0.65);
    const maxOff = Math.max(0, getActiveCandles().length - 12);
    state.viewOffset = Math.max(minFutureOff, Math.min(maxOff, state.viewOffset));
    state.pricePan = 0;
    renderChart();
  }, { passive: false });

  // ==================== NAVIGATION & CONTROLS ====================
  async function switchSymbol(sym) {
    if (sym === state.sym) return;
    stopReplay();
    state.sym = sym;
    state.sigTf = null;
    state.viewOffset = 0;
    state.selectedDrawId = null;
    // Cập nhật ngay tab Dữ liệu / Active button để tránh cảm giác bị đứng khung 4H khi mạng chậm
    if ($('#btnSymXau')) $('#btnSymXau').classList.toggle('active', sym === 'PAXGUSDT');
    if ($('#btnSymBtc')) $('#btnSymBtc').classList.toggle('active', sym === 'BTCUSDT');
    state.shSym = sym;
    $$('[data-sympage]').forEach(b => b.classList.toggle('active', b.dataset.sympage === sym));
    if ($('#dataSymTitle')) $('#dataSymTitle').textContent = `OHLCV · ${symMeta(sym).label} · ${TF_LBL[state.tf] || state.tf} (đang tải...)`;
    refreshUI();
    await loadAllForCurrent();
    refreshUI();
    if (state.chartMode === 'tv') renderTradingView();
  }
  async function switchTf(tf) {
    if (!tf) return;
    stopReplay();
    state.tf = tf;
    state.sigTf = tf;
    state.viewOffset = 0;
    syncTfButtonsUI();
    try { renderChart(); } catch (e) { console.error('renderChart error:', e); }
    if (state.chartMode === 'tv') renderTradingView();
    await loadAllForCurrent();
    refreshUI();
  }
  function switchSideTab(name) {
    $$('.side-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
    $$('.side-pane').forEach(p => {
      const act = p.id === `pane-${name}`;
      p.classList.toggle('active', act);
      if (act) p.scrollTop = 0;
    });
    const sp = document.querySelector('.side-panel, #sidePanel');
    if (sp) sp.scrollTop = 0;
  }

  function openModal(id) { $('#' + id).classList.add('show'); }
  function closeModal(id) { $('#' + id).classList.remove('show'); }

  // Replay
  function startReplay() {
    const arr = state.candles[keyOf()] || [];
    if (arr.length < 40) return;
    state.replay.active = true;
    state.replay.idx = Math.max(30, Math.floor(arr.length * 0.6));
    state.replay.playing = false;
    $('#replayBar').classList.add('show');
    updateReplayInfo();
    renderChart();
  }
  function stopReplay() {
    clearInterval(state.replay.timer);
    state.replay.active = false;
    state.replay.playing = false;
    $('#replayBar').classList.remove('show');
    $('#rpPlay').textContent = '▶ Chạy';
  }
  function updateReplayInfo() {
    const len = (state.candles[keyOf()] || []).length;
    $('#rpInfo').textContent = `${state.replay.idx}/${len}`;
  }
  function toggleReplayPlay() {
    if (state.replay.playing) {
      clearInterval(state.replay.timer);
      state.replay.playing = false;
      $('#rpPlay').textContent = '▶ Chạy';
    } else {
      state.replay.playing = true;
      $('#rpPlay').textContent = '⏸ Dừng';
      const ms = +$('#rpSpeed').value || 450;
      clearInterval(state.replay.timer);
      state.replay.timer = setInterval(() => {
        const len = (state.candles[keyOf()] || []).length;
        if (state.replay.idx >= len) { toggleReplayPlay(); return; }
        state.replay.idx++;
        updateReplayInfo();
        renderChart();
        renderSignalsPanel();
      }, ms);
    }
  }

  function renderIndModal() {
    if ($('#cfgSwingLen')) $('#cfgSwingLen').value = state.cfg?.swingLen || 5;
    if ($('#cfgFibLen')) $('#cfgFibLen').value = state.cfg?.fibLen || 5;
    if ($('#cfgIobLen')) $('#cfgIobLen').value = state.cfg?.iobLen || 3;
    if ($('#cfgSwingFibBars')) $('#cfgSwingFibBars').value = state.cfg?.swingFibBars || 50;
    if ($('#cfgFibExtMinRetrace')) $('#cfgFibExtMinRetrace').value = state.cfg?.fibExtMinRetrace ?? 0.236;
    if ($('#cfgPivotM15')) $('#cfgPivotM15').value = state.cfg?.fibExtPivotM15 ?? 5;
    if ($('#cfgPivotH1')) $('#cfgPivotH1').value = state.cfg?.fibExtPivotH1 ?? 3;
    if ($('#cfgPivotH4')) $('#cfgPivotH4').value = state.cfg?.fibExtPivotH4 ?? 2;
    if ($('#cfgPivotD1')) $('#cfgPivotD1').value = state.cfg?.fibExtPivotD1 ?? 2;
    $('#indGrid').innerHTML = INDICATOR_DEFS.map(d => {
      const on = Boolean(state.indicators[d.id]);
      return `<div class="ind-item ${on ? 'on' : ''}" data-ind="${d.id}">
        <div><div class="ind-name" style="color:${on ? d.color : 'inherit'}">${d.name}</div><div class="ind-desc">${d.desc}</div></div>
        <b style="font-size:11px;color:${on ? 'var(--gold)' : 'var(--text-3)'}">${on ? 'BẬT' : 'TẮT'}</b>
      </div>`;
    }).join('');
    $$('#indGrid .ind-item').forEach(el => {
      el.addEventListener('click', () => {
        const id = el.dataset.ind;
        state.indicators[id] = !state.indicators[id];
        storage.set('t49_inds_v31', state.indicators);
        renderIndModal();
        refreshUI();
      });
    });
  }

  function renderObjListModal() {
    const list = getDraws();
    const names = { hline: 'Đường ngang', trendline: 'Trendline', channel: 'Kênh song song', rect: 'Hộp / OB', fvg: 'FVG 50%', fib: 'Fibonacci OTE', fibext: 'Fibo Extension (A-B-C)', long: 'Vị thế LONG', short: 'Vị thế SHORT', text: 'Ghi chú', ruler: 'Thước đo' };
    $('#objListBody').innerHTML = list.length ? list.map((d, i) => `
      <div class="kv-row" style="align-items:center">
        <span><b>${i + 1}. ${d.locked ? '🔒 ' : ''}${names[d.type] || d.type}</b> ${d.text ? `“${d.text}”` : ''}</span>
        <div style="display:flex;gap:4px">
          <button class="btn-sec" style="height:24px;font-size:11px;padding:0 7px" data-lock-obj="${d.id}">${d.locked ? 'Mở' : 'Khoá'}</button>
          <button class="btn-sec" style="height:24px;font-size:11px;color:var(--down-t);padding:0 7px" data-del-obj="${d.id}">Xoá</button>
        </div>
      </div>
    `).join('') : '<div style="font-size:12px;color:var(--text-3)">Chưa có hình vẽ nào trên mã này.</div>';
    $$('#objListBody [data-lock-obj]').forEach(b => b.addEventListener('click', () => {
      const obj = getDraws().find(x => x.id === b.dataset.lockObj);
      if (!obj) return;
      obj.locked = !obj.locked;
      saveDraws(); updateSelDrawBar(); renderObjListModal(); renderChart();
      toast(obj.locked ? 'Đã khoá đối tượng' : 'Đã mở khoá đối tượng');
    }));
    $$('#objListBody [data-del-obj]').forEach(b => b.addEventListener('click', () => {
      pushUndo();
      state.drawings[state.sym] = getDraws().filter(x => x.id !== b.dataset.delObj);
      if (state.selectedDrawId === b.dataset.delObj) state.selectedDrawId = null;
      state.draft = null;
      saveDraws(); renderObjListModal(); renderChart();
      toast('Đã xoá đối tượng');
    }));
  }

  function doUndo() {
    const st = state.undoStack[state.sym] || [];
    if (!st.length) return;
    if (!state.redoStack[state.sym]) state.redoStack[state.sym] = [];
    state.redoStack[state.sym].push(JSON.stringify(getDraws()));
    state.drawings[state.sym] = JSON.parse(st.pop());
    saveDraws(); renderChart(); toast('Đã hoàn tác');
  }
  function doRedo() {
    const st = state.redoStack[state.sym] || [];
    if (!st.length) return;
    if (!state.undoStack[state.sym]) state.undoStack[state.sym] = [];
    state.undoStack[state.sym].push(JSON.stringify(getDraws()));
    state.drawings[state.sym] = JSON.parse(st.pop());
    saveDraws(); renderChart(); toast('Đã làm lại');
  }

  // ==================== WIRE EVENTS ====================
  $('#btnModeTV').addEventListener('click', () => setChartMode('tv'));
  $('#btnModeCanvas').addEventListener('click', () => setChartMode('canvas'));
  if ($('#btnFeedPrimary')) $('#btnFeedPrimary').addEventListener('click', () => renderTradingView());
  if ($('#btnFeedAlt')) $('#btnFeedAlt').addEventListener('click', () => renderTradingView());
  $('#btnSymXau').addEventListener('click', () => switchSymbol('PAXGUSDT'));
  if ($('#btnSymBtc')) $('#btnSymBtc').addEventListener('click', () => switchSymbol('BTCUSDT'));
  $$('[data-sympage]').forEach(b => b.addEventListener('click', () => switchSymbol(b.dataset.sympage)));
  $$('.tf-btn').forEach(b => b.addEventListener('click', () => switchTf(b.dataset.tf)));
  $$('.flt-side-btn').forEach(b => b.addEventListener('click', () => {
    state.entryFilterSide = b.dataset.fside;
    renderSmcEntryFilter();
  }));
  $$('.rev-flt-btn').forEach(b => b.addEventListener('click', () => { state.revFilter = b.dataset.revflt; renderReversalListCard(); }));
  (() => {
    const firstPtBtn = document.querySelector('.pt-all-setup-btn');
    if (false) { // V11.4: removed FVG H1 button
      const fvgPtBtn = document.createElement('button');
      fvgPtBtn.type = 'button';
      fvgPtBtn.className = 'pt-all-setup-btn';
      fvgPtBtn.dataset.ptsetup = 'fvg_h1';
      fvgPtBtn.textContent = 'FVG H1';
      firstPtBtn.parentElement.appendChild(fvgPtBtn);
    }
    if (firstPtBtn && firstPtBtn.parentElement && !firstPtBtn.parentElement.querySelector('[data-ptsetup="fib_ext"]')) {
      const fibPtBtn = document.createElement('button');
      fibPtBtn.type = 'button';
      fibPtBtn.className = 'pt-all-setup-btn';
      fibPtBtn.dataset.ptsetup = 'fib_ext';
      fibPtBtn.textContent = 'Fibonacci';
      firstPtBtn.parentElement.appendChild(fibPtBtn);
    }
  })();
  $$('.pt-all-setup-btn').forEach(b => b.addEventListener('click', () => { state.ptAllSetup = b.dataset.ptsetup; renderPaperAllSummary(); }));
  $$('.sh-time-btn').forEach(b => b.addEventListener('click', () => {
    state.shTimeFilter = b.dataset.shtime;
    renderSignalHistoryCard();
  }));
  $$('.sh-flt-btn').forEach(b => b.addEventListener('click', () => {
    state.shFilter = b.dataset.shflt;
    renderSignalHistoryCard();
  }));
  $$('.sh-sym-btn').forEach(b => b.addEventListener('click', () => {
    state.shSym = b.dataset.shsym;
    renderSignalHistoryCard();
  }));
  $$('.setup-rep-btn').forEach(b => b.addEventListener('click', () => {
    state.activeSetupReport = b.dataset.srep;
    renderSmcEntryFilter();
  }));
  // V6.6: Tự động thêm nút tab "Fibonacci" vào thanh mục tín hiệu nếu HTML chưa có
  (() => {
    const firstShBtn = document.querySelector('.sh-setup-btn');
    // Ẩn nút tab SMC M15 nếu HTML vẫn còn nút cũ
    document.querySelectorAll('[data-shsetup="smc_m15"], [data-ptsetup="smc_m15"]').forEach(el => { el.style.display = 'none'; });
    state.sym = 'PAXGUSDT'; state.shSym = 'PAXGUSDT';
    if (!['smc', 'fib_ote', 'ai_auto'].includes(state.shSetup)) state.shSetup = 'smc';
    if (state.ptAllSetup === 'smc_m15') state.ptAllSetup = 'intraday';
    if (false) { // V11.4: removed FVG H1 button
      const fvgBtn = document.createElement('button');
      fvgBtn.type = 'button';
      fvgBtn.className = 'sh-setup-btn';
      fvgBtn.dataset.shsetup = 'fvg_h1';
      fvgBtn.textContent = 'FVG H1';
      firstShBtn.parentElement.appendChild(fvgBtn);
    }
    if (firstShBtn && firstShBtn.parentElement) {
      const bar = firstShBtn.parentElement;
      // V12.5 BTC-Sync: Gỡ sạch nút Fib Ext khỏi danh sách tín hiệu gợi ý
      bar.querySelectorAll('[data-shsetup="fib_ext"],[data-shsetup="fib_ext_m15"],[data-shsetup="fib_ext_h1"],[data-shsetup="fib_ext_h4"]').forEach(x => x.remove());
    }
  })();
  $$('.sh-setup-btn').forEach(b => b.addEventListener('click', () => {
    state.shSetup = b.dataset.shsetup;
    renderSignalHistoryCard();
  }));
  if ($('#topTfSelect')) $('#topTfSelect').addEventListener('change', (e) => switchTf(e.target.value));
  if ($('#canvasTfSelect')) $('#canvasTfSelect').addEventListener('change', (e) => switchTf(e.target.value));
  if ($('#rngZoom')) $('#rngZoom').addEventListener('input', (e) => {
    state.viewCount = +e.target.value;
    const minFutureOff = -Math.round(state.viewCount * 0.65);
    const maxOff = Math.max(0, getActiveCandles().length - 12);
    state.viewOffset = Math.max(minFutureOff, Math.min(maxOff, state.viewOffset));
    state.pricePan = 0;
    if ($('#lblZoomVal')) $('#lblZoomVal').textContent = e.target.value;
    renderChart();
  });
  if ($('#rngPan')) $('#rngPan').addEventListener('input', (e) => {
    const maxOff = Math.max(0, getActiveCandles().length - 18);
    state.viewOffset = Math.max(0, Math.min(maxOff, maxOff - (+e.target.value)));
    renderChart();
  });
  if ($('#btnScanAllBotsPast')) $('#btnScanAllBotsPast').addEventListener('click', () => {
    for (const s of ['PAXGUSDT', 'BTCUSDT']) { const b = state.autoPaper[s]; runBotBacktestPast(b, s, b.setup === 'h1' ? '45m' : '4h', [0,1,2,3,4,5,6], 0, 24, b.riskPct || 1); }
    for (const cb of (state.customBots || [])) runBotBacktestPast(cb, cb.sym, cb.tf, cb.days, cb.startHr, cb.endHr, cb.riskPct);
    saveAutoBots();
    storage.set('t49_custom_bots_v30', state.customBots);
    renderAutoBots();
    toast('Đã quét quá khứ cho toàn bộ Bot');
  });
  if ($('#btnAddCustomBot')) $('#btnAddCustomBot').addEventListener('click', async () => {
    const sym = $('#nbSym').value;
    const tf = $('#nbTf').value;
    if (!isSignalTfAllowed(tf)) { toast('Khung vào lệnh trực tiếp: ' + SIGNAL_TF_POLICY.label); return; }
    const setup = ($('#nbSetup') && $('#nbSetup').value) || 'h4';
    const startHr = Math.max(0, Math.min(23, +$('#nbStartHr').value || 0));
    const endHr = Math.max(0, Math.min(23, +$('#nbEndHr').value || 23));
    const riskPct = Math.max(0.1, Math.min(10, +$('#nbRisk').value || 1));
    const name = ($('#nbName').value || '').trim() || `Bot ${symMeta(sym).label} ${TF_LBL[tf]}`;
    const days = Array.from(document.querySelectorAll('#nbDowRow input:checked')).map(x => +x.value);
    if (!days.length) { toast('Hãy chọn ít nhất 1 ngày trong tuần'); return; }
    if (!state.candles[keyOf(sym, tf)] || state.candles[keyOf(sym, tf)].length < 65) {
      await fetchKlines(sym, tf, 1000);
    }
    const cb = { id: uid(), name, sym, tf, setup, days, startHr, endHr, riskPct, enabled: true, balance: 10000, hist: [] };
    runBotBacktestPast(cb, sym, tf, days, startHr, endHr, riskPct);
    state.customBots.unshift(cb);
    storage.set('t49_custom_bots_v30', state.customBots);
    renderAutoBots();
  });
  $$('.side-tab').forEach(b => b.addEventListener('click', () => switchSideTab(b.dataset.tab)));
  $$('[data-tool]').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
  $$('[data-close]').forEach(b => b.addEventListener('click', () => closeModal(b.dataset.close)));
  $$('.modal-back').forEach(m => m.addEventListener('click', (e) => { if (e.target === m) m.classList.remove('show'); }));

  $('#btnTheme').addEventListener('click', () => {
    const next = THEMES[(THEMES.indexOf(state.theme) + 1) % THEMES.length];
    applyTheme(next);
  });

  // ==================== FULLSCREEN ====================
  function toggleFullscreen(force) {
    const app = $('#app');
    const next = typeof force === 'boolean' ? force : !app.classList.contains('fullscreen-mode');
    app.classList.toggle('fullscreen-mode', next);
    if (next) {
      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else if (document.documentElement.webkitRequestFullscreen) {
        try { document.documentElement.webkitRequestFullscreen(); } catch {}
      }
    } else {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }
    setTimeout(() => {
      renderChart();
      if (state.chartMode === 'tv') renderTradingView();
    }, 100);
  }
  $('#btnFullscreen').addEventListener('click', () => toggleFullscreen());
  if ($('#btnTvFs')) $('#btnTvFs').addEventListener('click', () => toggleFullscreen(true));
  if ($('#btnQuickFull')) $('#btnQuickFull').addEventListener('click', () => toggleFullscreen());
  $('#btnExitFs').addEventListener('click', () => toggleFullscreen(false));
  $('#btnCancelDraw').addEventListener('click', () => setTool('cursor'));

  $('#btnToggleRight').addEventListener('click', () => {
    $('#app').classList.toggle('hide-right');
    setTimeout(renderChart, 60);
  });
  $('#connPill').addEventListener('click', async () => {
    toast('Đang làm mới dữ liệu...');
    await loadAllForCurrent();
  });

  $('#btnIndicators').addEventListener('click', () => { renderIndModal(); openModal('modalInd'); });
  $('#btnSignalModal').addEventListener('click', async () => { openModal('modalSignals'); computeAllSignalsTable(); await scanAllSignals(); });
  $('#btnOpenFullSigTable').addEventListener('click', async () => { openModal('modalSignals'); computeAllSignalsTable(); await scanAllSignals(); });
  $('#btnRefreshAllSignals').addEventListener('click', async () => { toast('Đang quét XAU, BTC đa khung...'); await scanAllSignals(); toast('Đã cập nhật bảng tín hiệu'); });
  $$('.sig-flt').forEach(b => b.addEventListener('click', () => {
    state.sigFilter = b.dataset.flt;
    $$('.sig-flt').forEach(x => x.classList.toggle('active', x === b));
    renderFullSignalsTable();
  }));

  $('#btnUndo').addEventListener('click', doUndo);
  $('#btnRedo').addEventListener('click', doRedo);
  $('#btnMagnet').addEventListener('click', () => { state.magnet = !state.magnet; $('#btnMagnet').classList.toggle('active', state.magnet); toast(state.magnet ? 'Bật nam châm OHLC' : 'Tắt nam châm OHLC'); });
  $('#btnStayDraw').addEventListener('click', () => { state.stayDraw = !state.stayDraw; $('#btnStayDraw').classList.toggle('active', state.stayDraw); toast(state.stayDraw ? 'Giữ công cụ vẽ' : 'Tắt giữ công cụ vẽ'); });
  $('#btnToggleFav').addEventListener('click', () => { state.showFav = !state.showFav; $('#favBar').classList.toggle('hidden', !state.showFav); });
  $('#btnHideDraw').addEventListener('click', () => { state.hideDraw = !state.hideDraw; $('#btnHideDraw').classList.toggle('active', state.hideDraw); renderChart(); });
  $('#btnObjList').addEventListener('click', () => { renderObjListModal(); openModal('modalObjs'); });
  $('#btnClearDraw').addEventListener('click', () => { $('#clrSymName').textContent = symMeta().label; openModal('modalClear'); });
  $('#btnConfirmClear').addEventListener('click', () => {
    pushUndo();
    state.drawings[state.sym] = [];
    state.draft = null;
    state.selectedDrawId = null;
    const chk = $('#chkClearAutoLayers');
    if (chk && chk.checked) {
      state.indicators.fvg = false;
      state.indicators.liq = false;
      state.indicators.fibmtf = false;
      state.indicators.ifvg = false;
      state.indicators.ob = false;
      state.indicators.iob = false;
      state.indicators.swing = false;
      state.indicators.bos = false;
      state.indicators.sweep = false;
      state.indicators.fibauto = false;
      state.indicators.fibext_m15 = false;
      state.indicators.fibext = false;
      state.indicators.fibext_h4 = false;
      state.indicators.chartpat = false;
      state.indicators.reversal = false;
      state.indicators.dailybias = false;
      storage.set('t49_inds_v31', state.indicators);
    }
    saveDraws();
    refreshUI();
    closeModal('modalClear');
    toast(chk && chk.checked ? 'Đã xoá hình vẽ & tắt lớp tự động' : 'Đã xoá toàn bộ hình vẽ');
  });

  $('#btnConfirmText').addEventListener('click', () => {
    const val = $('#txtDrawInput').value.trim();
    if (val && state.pendingTextPos) {
      pushUndo();
      getDraws().push({ id: uid(), type: 'text', ...state.pendingTextPos, text: val });
      saveDraws(); renderChart();
    }
    closeModal('modalText');
    if (!state.stayDraw) setTool('cursor');
  });

  ['p49Cap', 'p49Risk', 'p49Entry', 'p49Sl', 'p49Tp', 'p49Side'].forEach(id => $('#' + id).addEventListener('input', calcPlan49));
  $('#btnP49Place').addEventListener('click', () => {
    const entry = +$('#p49Entry').value, sl = +$('#p49Sl').value, tp = +$('#p49Tp').value, side = $('#p49Side').value;
    if (!entry || !sl || !tp) return;
    pushUndo();
    const i1 = state.pendingPlan49?.i1 ?? Math.max(0, getActiveCandles().length - 6);
    getDraws().push({ id: uid(), type: side, i1, i2: i1 + 18, entry, sl, tp });
    saveDraws(); renderChart(); closeModal('modalPlan49');
    if (!state.stayDraw) setTool('cursor');
    toast('Đã vẽ Kế hoạch lệnh lên biểu đồ');
  });

  // Replay
  $('#btnReplayToggle').addEventListener('click', () => { if (state.replay.active) stopReplay(); else startReplay(); renderChart(); });
  $('#rpPlay').addEventListener('click', toggleReplayPlay);
  $('#rpExit').addEventListener('click', () => { stopReplay(); renderChart(); renderSignalsPanel(); });
  $('#rpBack').addEventListener('click', () => { state.replay.idx = Math.max(20, state.replay.idx - 1); updateReplayInfo(); renderChart(); renderSignalsPanel(); });
  $('#rpStep').addEventListener('click', () => { const len = (state.candles[keyOf()] || []).length; state.replay.idx = Math.min(len, state.replay.idx + 1); updateReplayInfo(); renderChart(); renderSignalsPanel(); });
  $('#rpSpeed').addEventListener('change', () => { if (state.replay.playing) { toggleReplayPlay(); toggleReplayPlay(); } });

  // Paper
  if ($('#btnPaperLong')) $('#btnPaperLong').addEventListener('click', () => openPaperOrder('long'));
  if ($('#btnPaperShort')) $('#btnPaperShort').addEventListener('click', () => openPaperOrder('short'));
  if ($('#btnResetPaper')) $('#btnResetPaper').addEventListener('click', () => {
    state.paper = { balance: 10000, open: [], hist: [] };
    storage.set('t49_paper', state.paper);
    renderPaper();
    toast('Đã đặt lại tài khoản giả lập về $10,000');
  });

  // Chart nav & bottom bar
  $('#navZoomIn').addEventListener('click', () => {
    state.viewCount = Math.max(20, Math.round(state.viewCount * 0.8));
    state.viewOffset = Math.max(-Math.round(state.viewCount * 0.65), state.viewOffset);
    state.pricePan = 0;
    renderChart();
  });
  $('#navZoomOut').addEventListener('click', () => {
    state.viewCount = Math.min(getActiveCandles().length, Math.round(state.viewCount * 1.25));
    state.pricePan = 0;
    renderChart();
  });
  $('#navLeft').addEventListener('click', () => { state.viewOffset = Math.min(Math.max(0, getActiveCandles().length - 18), state.viewOffset + 10); renderChart(); });
  $('#navRight').addEventListener('click', () => { state.viewOffset = Math.max(0, state.viewOffset - 10); renderChart(); });
  $('#navReset').addEventListener('click', () => {
    state.viewCount = 110;
    state.viewOffset = 0;
    state.pricePadScale = 1;
    state.pricePan = 0;
    state.scalePct = false;
    state.scaleLog = false;
    state.scaleAuto = true;
    $('#btnScalePct')?.classList.remove('active');
    $('#btnScaleLog')?.classList.remove('active');
    $('#btnScaleAuto')?.classList.add('active');
    $$('.range-btn').forEach(x => x.classList.toggle('active', +x.dataset.bars === 110));
    syncCanvasSliders(getActiveCandles().length);
    renderChart();
    toast('Đã khôi phục kích thước biểu đồ mặc định (110 nến)');
  });

  $$('.range-btn').forEach(b => b.addEventListener('click', () => {
    state.viewCount = +b.dataset.bars;
    state.viewOffset = 0;
    $$('.range-btn').forEach(x => x.classList.toggle('active', x === b));
    renderChart();
  }));
  $('#btnScalePct').addEventListener('click', () => { state.scalePct = !state.scalePct; $('#btnScalePct').classList.toggle('active', state.scalePct); renderChart(); });
  $('#btnScaleLog').addEventListener('click', () => { state.scaleLog = !state.scaleLog; $('#btnScaleLog').classList.toggle('active', state.scaleLog); renderChart(); });
  $('#btnScaleAuto').addEventListener('click', () => { state.scaleAuto = true; state.pricePadScale = 1; state.pricePan = 0; $('#btnScaleAuto').classList.add('active'); renderChart(); });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedDrawId) { e.preventDefault(); pushUndo(); state.drawings[state.sym] = getDraws().filter(d => d.id !== state.selectedDrawId); state.selectedDrawId = null; updateSelDrawBar(); saveDraws(); renderChart(); toast('Đã xoá hình đang chọn'); }
    if (e.key === 'Escape') { setTool('cursor'); if ($('#app').classList.contains('fullscreen-mode')) toggleFullscreen(false); $$('.modal-back.show').forEach(m => m.classList.remove('show')); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); doRedo(); }
  });

  // Live Clock UTC+7
  function tickClock() {
    const now = new Date();
    const utc7 = new Date(now.getTime() + 7 * 3600000);
    const pad = (n) => String(n).padStart(2, '0');
    $('#clockUtc7').textContent = `${pad(utc7.getUTCHours())}:${pad(utc7.getUTCMinutes())}:${pad(utc7.getUTCSeconds())} UTC+7`;
  }
  setInterval(() => { tickClock(); if (checkNewDayOrKillzoneRefresh(false)) { if (typeof renderSignalsPanel === 'function') renderSignalsPanel(); renderSignalHistoryCard(); renderPaperAllSummary(); } }, 1000); tickClock(); checkNewDayOrKillzoneRefresh(true);

  // Resize observer
  new ResizeObserver(() => renderChart()).observe($('#mainArea'));

  // Mobile bottom navigation
  $$('.mnav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.mtab;
      $$('.mnav-btn').forEach(b => b.classList.toggle('active', b === btn));
      if (tab === 'chart') {
        $('#app').classList.remove('m-tab-panel');
        setTimeout(() => { renderChart(); if (state.chartMode === 'tv') renderTradingView(); }, 60);
      } else {
        $('#app').classList.add('m-tab-panel');
        switchSideTab(tab);
      }
    });
  });

  // v2.5 Pivot config inputs & quick indicator button
  if ($('#btnIndDisableAll')) {
    $('#btnIndDisableAll').addEventListener('click', () => {
      INDICATOR_DEFS.forEach(d => { state.indicators[d.id] = false; });
      storage.set('t49_inds_v31', state.indicators);
      renderIndModal();
      refreshUI();
      toast('Đã tắt toàn bộ chỉ báo SMC');
    });
  }
  if ($('#btnIndDefaultSmc')) {
    $('#btnIndDefaultSmc').addEventListener('click', () => {
      INDICATOR_DEFS.forEach(d => { state.indicators[d.id] = false; });
      ['swing', 'bos', 'sweep', 'fvg', 'ifvg', 'ob', 'iob', 'fibauto', 'fibext_m15', 'fibext', 'fibext_h4', 'fibext_d1', 'fibext_swing50', 'liq', 'chartpat', 'reversal', 'dailybias', 'ema50', 'vol', 'rsi', 'atr'].forEach(k => { state.indicators[k] = true; });
      storage.set('t49_inds_v31', state.indicators);
      renderIndModal();
      refreshUI();
      toast('Đã bật lại bộ chỉ báo SMC mặc định');
    });
  }
  if ($('#btnQuickInd')) $('#btnQuickInd').addEventListener('click', () => { renderIndModal(); openModal('modalInd'); });
  ['cfgSwingLen', 'cfgFibLen', 'cfgIobLen', 'cfgSwingFibBars', 'cfgFibExtMinRetrace', 'cfgPivotM15', 'cfgPivotH1', 'cfgPivotH4', 'cfgPivotD1'].forEach(id => {
    const el = $('#' + id);
    if (!el) return;
    el.addEventListener('change', () => {
      if (!state.cfg) state.cfg = { swingLen: 5, fibLen: 5, iobLen: 3, swingFibBars: 50, fibExtMinRetrace: 0.236, fibExtPivotM15: 5, fibExtPivotH1: 3, fibExtPivotH4: 2, fibExtPivotD1: 2 };
      if (id === 'cfgSwingFibBars') {
        const v = Math.max(15, Math.min(300, Math.floor(+el.value || 50)));
        el.value = v;
        state.cfg.swingFibBars = v;
        storage.set('t49_cfg_v25', state.cfg);
        renderChart();
        if (typeof renderFibExtLiveCard === 'function') renderFibExtLiveCard();
        toast(`Đã cập nhật SWING FIBONACCI EXT (${v} nến)`);
        return;
      }
      if (id === 'cfgFibExtMinRetrace') {
        const raw = Number(el.value);
        const v = Number.isFinite(raw) ? +Math.max(0.10, Math.min(0.786, raw)).toFixed(3) : 0.236;
        el.value = v;
        state.cfg.fibExtMinRetrace = v;
        storage.set('t49_cfg_v25', state.cfg);
        renderChart();
        if (typeof renderFibExtLiveCard === 'function') renderFibExtLiveCard();
        if (typeof renderSignalsPanel === 'function') renderSignalsPanel();
        toast(`Đã cập nhật hồi tối thiểu Fib Ext: ${(v * 100).toFixed(1)}% (BTC & XAU)`);
        return;
      }
      const v = Math.max(2, Math.min(20, +el.value || 5));
      el.value = v;
      if (id === 'cfgSwingLen') state.cfg.swingLen = v;
      if (id === 'cfgFibLen') state.cfg.fibLen = v;
      if (id === 'cfgIobLen') state.cfg.iobLen = v;
      if (id === 'cfgPivotM15') state.cfg.fibExtPivotM15 = v;
      if (id === 'cfgPivotH1') state.cfg.fibExtPivotH1 = v;
      if (id === 'cfgPivotH4') state.cfg.fibExtPivotH4 = v;
      if (id === 'cfgPivotD1') state.cfg.fibExtPivotD1 = v;
      storage.set('t49_cfg_v25', state.cfg);
      renderChart();
      if (typeof renderFibExtLiveCard === 'function') renderFibExtLiveCard();
      if (typeof renderSignalsPanel === 'function') renderSignalsPanel();
      toast('Đã cập nhật thông số Pivot');
    });
  });

  // ==================== LIVE WEBSOCKET STREAM (AUTO-UPDATE CANVAS) ====================
  let liveWs = null;
  let liveWsKey = '';
  let _wsSigLastTs = 0;

  function closeLiveWs() {
    if (liveWs) { try { liveWs.close(); } catch {} liveWs = null; }
    liveWsKey = '';
  }

  // ==================== EXNESS LIVE BRIDGE WEBSOCKET (V15.0) ====================
  let exnessWs = null;
  let exnessWsUrlActive = '';
  let exnessWsConnected = false;
  let exnessReconnectTimer = null;
  let exnessLastTickTs = 0;
  let exnessLastBid = null;
  let exnessLastAsk = null;
  let exnessTicksBySym = {}; // PAXGUSDT / BTCUSDT -> { bid, ask, price, time, instrument }
  let exnessStatusMsg = '';
  let _exnessSigLastTs = 0;

  function disconnectExnessWs() {
    clearTimeout(exnessReconnectTimer);
    exnessReconnectTimer = null;
    exnessWsConnected = false;
    exnessWsUrlActive = '';
    if (exnessWs) {
      try { exnessWs.onclose = null; exnessWs.close(); } catch (e) {}
      exnessWs = null;
    }
  }

  function resolveExnessSym(rawInst) {
    const inst = String(rawInst || '').trim().toUpperCase();
    const xauInst = (state.xauFeed?.exness?.instrument || 'XAUUSD').trim().toUpperCase();
    const btcInst = (state.xauFeed?.exness?.btcInstrument || 'BTCUSD').trim().toUpperCase();
    if (inst === btcInst || inst.startsWith('BTC')) return 'BTCUSDT';
    if (inst === xauInst || inst.startsWith('XAU') || !inst) return 'PAXGUSDT';
    return null;
  }

  function applyExnessTickToCandles(tick) {
    if (!tick || state.replay.active) return;
    const sym = resolveExnessSym(tick.instrument);
    if (!sym) return;
    const bid = Number.isFinite(+tick.bid) ? +tick.bid : null;
    const ask = Number.isFinite(+tick.ask) ? +tick.ask : null;
    const rawPrice = Number.isFinite(+tick.price) ? +tick.price : (bid !== null && ask !== null ? (bid + ask) / 2 : (bid ?? ask));
    if (!Number.isFinite(rawPrice) || rawPrice <= 0) return;

    const ts = Number.isFinite(+tick.time) && +tick.time > 0
      ? (+tick.time < 1e12 ? +tick.time * 1000 : +tick.time)
      : Date.now();

    const inst = String(tick.instrument || (sym === 'BTCUSDT' ? (state.xauFeed?.exness?.btcInstrument || 'BTCUSD') : (state.xauFeed?.exness?.instrument || 'XAUUSD'))).toUpperCase();
    exnessTicksBySym[sym] = { bid, ask, price: rawPrice, time: ts, instrument: inst };
    if (sym === 'PAXGUSDT') {
      exnessLastTickTs = ts;
      if (bid !== null) exnessLastBid = bid;
      if (ask !== null) exnessLastAsk = ask;
      if (bid !== null && ask !== null) state.spotXau = (bid + ask) / 2;
      state.xauActiveSource = `Exness Live (${inst})`;
    }
    state.xauFeedLastErr = '';

    const tfs = ['1m', '5m', '15m', '30m', '1h', '2h', '4h', '1d'];
    if (!state.lastSuccessfulFetch) state.lastSuccessfulFetch = {};
    if (!state.candleLastTimestamp) state.candleLastTimestamp = {};
    if (!state.feedStale) state.feedStale = {};

    for (const tf of tfs) {
      const k = keyOf(sym, tf);
      const arr = state.candles[k];
      if (!arr || !arr.length) continue;
      const ms = TF_MS[tf] || 900000;
      const bucket = Math.floor(ts / ms) * ms;
      const last = arr[arr.length - 1];
      if (bucket === last.t) {
        last.c = rawPrice;
        if (rawPrice > last.h) last.h = rawPrice;
        if (rawPrice < last.l) last.l = rawPrice;
        last.v = (last.v || 0) + 1;
      } else if (bucket > last.t) {
        arr.push({ t: bucket, o: rawPrice, h: rawPrice, l: rawPrice, c: rawPrice, v: 1 });
        if (arr.length > 1050) arr.shift();
      }
      state.isLive[k] = true;
      state.candleSource[k] = 'exness';
      state.lastSuccessfulFetch[k] = Date.now();
      state.candleLastTimestamp[k] = arr[arr.length - 1].t;
      state.feedStale[k] = false;
    }

    const activeArr = state.candles[keyOf(sym, state.tf)] || state.candles[keyOf(sym, '1h')];
    if (activeArr && activeArr.length) {
      updateTickerFromCandles(sym, activeArr);
    } else {
      state.ticker[sym] = { price: rawPrice, chg: 0, pct: 0 };
    }

    // Luôn cập nhật watchlist theo giá trực tiếp từ Exness
    renderWatchlist();

    if (state.sym === sym) {
      updateConnPill();
      updateXauFeedStatus();
      if (state.chartMode === 'canvas' && !state.drag) renderChart();
      if (typeof renderDataTab === 'function') renderDataTab();
      const now = Date.now();
      if (!_exnessSigLastTs || now - _exnessSigLastTs > 2500) {
        _exnessSigLastTs = now;
        renderSignalsPanel();
        runAutoBots();
        renderPaper();
        renderAutoBots();
        renderSignalHistoryCard();
      }
    }
  }

  function connectExnessWs() {
    if (state.xauFeed?.provider !== 'exness') { disconnectExnessWs(); return; }
    const ex = state.xauFeed?.exness || {};
    const url = (ex.bridgeUrl || '').trim();
    if (!url) {
      exnessStatusMsg = 'Chưa nhập Bridge URL';
      updateXauFeedStatus();
      return;
    }
    if (exnessWs && exnessWsUrlActive === url && (exnessWs.readyState === 0 || exnessWs.readyState === 1)) return;
    disconnectExnessWs();
    exnessWsUrlActive = url;
    exnessStatusMsg = 'Đang kết nối Bridge...';
    updateXauFeedStatus();

    try {
      const ws = new WebSocket(url);
      exnessWs = ws;
      ws.onopen = () => {
        if (ws !== exnessWs) return;
        exnessWsConnected = true;
        exnessStatusMsg = 'Đã nối Bridge · đang xác thực Exness...';
        updateXauFeedStatus();
        const xauInst = (ex.instrument || 'XAUUSD').trim().toUpperCase() || 'XAUUSD';
        const btcInst = (ex.btcInstrument || 'BTCUSD').trim().toUpperCase() || 'BTCUSD';
        ws.send(JSON.stringify({
          type: 'auth_and_subscribe',
          accountId: (ex.accountId || '').trim(),
          apiKey: (ex.apiKey || '').trim(),
          secretKey: (ex.secretKey || '').trim(),
          instrument: xauInst,
          btcInstrument: btcInst,
          instruments: [xauInst, btcInst]
        }));
      };
      ws.onmessage = (ev) => {
        if (ws !== exnessWs) return;
        try {
          const msg = JSON.parse(ev.data);
          if (!msg) return;
          if (msg.type === 'tick') {
            exnessStatusMsg = '';
            applyExnessTickToCandles(msg);
          } else if (msg.type === 'status') {
            exnessStatusMsg = msg.message || msg.state || '';
            if (msg.state === 'error') state.xauFeedLastErr = exnessStatusMsg;
            else if (msg.state === 'connected' || msg.state === 'subscribed') state.xauFeedLastErr = '';
            updateXauFeedStatus();
            updateConnPill();
          } else if (msg.type === 'ai_signal' && msg.signal) {
            if (window.XAUPRO_AI_AUTO?.addSignalFromServer) {
              window.XAUPRO_AI_AUTO.addSignalFromServer(msg.signal);
            } else {
              renderSignalHistoryCard();
            }
          } else if (msg.type === 'ai_signals_sync' && Array.isArray(msg.signals)) {
            if (window.XAUPRO_AI_AUTO?.syncSignalsFromServer) {
              window.XAUPRO_AI_AUTO.syncSignalsFromServer(msg.sym, msg.signals);
            }
          } else if (msg.type === 'error') {
            state.xauFeedLastErr = msg.message || 'Lỗi từ Exness Bridge';
            exnessStatusMsg = state.xauFeedLastErr;
            updateXauFeedStatus();
          }
        } catch (e) {}
      };
      ws.onerror = () => {
        if (ws !== exnessWs) return;
        exnessStatusMsg = 'Lỗi kết nối WebSocket Bridge';
        updateXauFeedStatus();
      };
      ws.onclose = () => {
        if (ws !== exnessWs) return;
        exnessWsConnected = false;
        exnessWs = null;
        if (state.xauFeed?.provider === 'exness' && !exnessReconnectTimer) {
          exnessStatusMsg = 'Mất kết nối Bridge · đang thử lại...';
          updateXauFeedStatus();
          exnessReconnectTimer = setTimeout(() => {
            exnessReconnectTimer = null;
            if (state.xauFeed?.provider === 'exness') connectExnessWs();
          }, 4000);
        }
      };
    } catch (e) {
      exnessWsConnected = false;
      exnessStatusMsg = e?.message || 'URL Bridge không hợp lệ';
      updateXauFeedStatus();
    }
  }

  function connectLiveWs() {
    if (state.xauFeed?.provider === 'exness') {
      closeLiveWs();
      connectExnessWs();
      return;
    }
    disconnectExnessWs();
    if (state.sym === 'PAXGUSDT') {
      closeLiveWs();
      return;
    }
    if (state.tf === '45m') { closeLiveWs(); return; }
    const k = keyOf();
    if (liveWs && liveWsKey === k && (liveWs.readyState === 0 || liveWs.readyState === 1)) return;
    closeLiveWs();
    liveWsKey = k;
    try {
      const stream = `${state.sym.toLowerCase()}@kline_${state.tf}`;
      const ws = new WebSocket(`wss://stream.binance.com:9443/ws/${stream}`);
      liveWs = ws;
      ws.onmessage = (ev) => {
        if (state.replay.active) return;
        try {
          const msg = JSON.parse(ev.data);
          const kl = msg && msg.k;
          if (!kl) return;
          const rawBar = { t: +kl.t, o: +kl.o, h: +kl.h, l: +kl.l, c: +kl.c, v: +kl.v };
          if (state.sym === 'PAXGUSDT') {
            const rk = keyOf();
            if (!state.rawCandles[rk]) state.rawCandles[rk] = [];
            const rArr = state.rawCandles[rk];
            if (rArr.length && rawBar.t === rArr[rArr.length - 1].t) rArr[rArr.length - 1] = rawBar;
            else if (!rArr.length || rawBar.t > rArr[rArr.length - 1].t) { rArr.push(rawBar); if (rArr.length > 1050) rArr.shift(); }
          }
          const off = state.sym === 'PAXGUSDT' ? (state.xauOffset || 0) : 0;
          const bar = { t: rawBar.t, o: rawBar.o + off, h: rawBar.h + off, l: rawBar.l + off, c: rawBar.c + off, v: rawBar.v };
          const arr = state.candles[keyOf()];
          if (!arr || !arr.length) return;
          const last = arr[arr.length - 1];
          if (bar.t === last.t) {
            arr[arr.length - 1] = bar;
          } else if (bar.t > last.t) {
            arr.push(bar);
            if (arr.length > 1050) arr.shift();
          }
          state.isLive[keyOf()] = true;
          updateTickerFromCandles(state.sym, arr);
          updateConnPill();
          if (state.chartMode === 'canvas' && !state.drag) renderChart();
          renderWatchlist();
          const _nowWs = Date.now();
          if (!_nowWs || !_wsSigLastTs || _nowWs - _wsSigLastTs > 3000) { _wsSigLastTs = _nowWs; renderSignalsPanel(); }
          runAutoBots();
          renderPaper();
          renderAutoBots();
          renderSignalHistoryCard();
        } catch {}
      };
      ws.onerror = () => { try { ws.close(); } catch {} };
    } catch {}
  }

  // Touch pinch-to-zoom on mobile Safari/Brave
  let pinchDist = null, pinchStartCount = null;
  canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchDist = Math.hypot(dx, dy);
      pinchStartCount = state.viewCount;
    }
  }, { passive: true });
  canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && pinchDist) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const d = Math.hypot(dx, dy);
      if (d > 10) {
        const scale = pinchDist / d;
        const maxLen = Math.max(40, getActiveCandles().length);
        state.viewCount = Math.max(20, Math.min(maxLen, Math.round(pinchStartCount * scale)));
        renderChart();
      }
    }
  }, { passive: false });
  canvas.addEventListener('touchend', () => { pinchDist = null; }, { passive: true });

  // Redraw countdown timer every second when on Canvas
  setInterval(() => {
    if (state.chartMode === 'canvas' && !state.replay.active && !state.drag) renderChart();
  }, 1000);

  // v2.7 Draw bar toggle (hidden by default) & delete selected drawing
  if ($('#btnQuickDraw')) {
    $('#btnQuickDraw').addEventListener('click', () => {
      state.showDrawBar = !state.showDrawBar;
      $('#app').classList.toggle('hide-draw-bar', !state.showDrawBar);
      $('#btnQuickDraw').classList.toggle('active', state.showDrawBar);
      setTimeout(renderChart, 50);
    });
  }
  if ($('#btnLockSelected')) {
    $('#btnLockSelected').addEventListener('click', () => {
      const d = getDraws().find(x => x.id === state.selectedDrawId);
      if (!d) return;
      d.locked = !d.locked;
      saveDraws();
      updateSelDrawBar();
      renderChart();
      toast(d.locked ? 'Đã khoá đối tượng trên biểu đồ' : 'Đã mở khoá đối tượng');
    });
  }
  if ($('#btnDelSelected')) {
    $('#btnDelSelected').addEventListener('click', () => {
      if (!state.selectedDrawId) return;
      const d = getDraws().find(x => x.id === state.selectedDrawId);
      if (d && d.locked) { toast('Đối tượng đang khoá — nhấn Mở khoá trước khi xoá'); return; }
      pushUndo();
      state.drawings[state.sym] = getDraws().filter(d => d.id !== state.selectedDrawId);
      state.selectedDrawId = null;
      updateSelDrawBar();
      saveDraws();
      renderChart();
      toast('Đã xoá hình đang chọn');
    });
  }
  if ($('#btnDeselDraw')) {
    $('#btnDeselDraw').addEventListener('click', () => {
      state.selectedDrawId = null;
      updateSelDrawBar();
      renderChart();
    });
  }

  // Unified 1-click full data scan (Tín hiệu & Danh sách)
  let _isScanningAll = false;
  async function scanAllDataUnified() {
    if (_isScanningAll) return;
    _isScanningAll = true;
    const btns = $$('[data-scan-all]');
    btns.forEach(b => { b.disabled = true; b.textContent = '⏳ Đang quét toàn bộ…'; });
    try {
      await loadAllForCurrent();
      await scanAllSignals();
      ensureAutoBots();
      for (const bSym of ['PAXGUSDT', 'BTCUSDT']) {
        const b = state.autoPaper[bSym];
        const sTf = b.setup === 'h1' ? '45m' : '4h';
        runBotBacktestPast(b, bSym, sTf, [0,1,2,3,4,5,6], 0, 24, b.riskPct || 1);
      }
      saveAutoBots();
      runAutoBots();
      refreshUI();
      if (state.chartMode === 'canvas') renderChart();
      toast('✅ Đã quét xong toàn bộ dữ liệu XAU · BTC');
    } catch {
      toast('⚠️ Có lỗi khi quét dữ liệu, vui lòng thử lại');
    } finally {
      _isScanningAll = false;
      btns.forEach(b => { b.disabled = false; b.textContent = '🔄 Quét toàn bộ dữ liệu'; });
    }
  }
  $$('[data-scan-all]').forEach(b => b.addEventListener('click', scanAllDataUnified));

  function updateXauFeedStatus() {
    const el = $('#xauFeedStatus');
    if (!el) return;
    if (state.xauFeed?.provider === 'exness') {
      const curTick = exnessTicksBySym[state.sym] || null;
      const ba = (curTick && curTick.bid !== null && curTick.ask !== null)
        ? ` · B:${curTick.bid.toFixed(2)}/A:${curTick.ask.toFixed(2)}`
        : '';
      const st = exnessWsConnected
        ? (curTick ? `Live (${curTick.instrument})${ba}` : (exnessStatusMsg || 'Đã nối Bridge'))
        : (exnessStatusMsg || 'Chưa nối Bridge');
      const errNote = state.xauFeedLastErr ? ` · ${state.xauFeedLastErr}` : '';
      el.textContent = `Exness: ${st}${errNote}`;
      return;
    }
    const _hl = getXauFeedHealth(state.tf || '15m');
    const _ageTxt = _hl.staleAgeSec != null ? ` · Tuổi cache: ${_hl.staleAgeSec}s` : '';
    const _stTag = _hl.stale && _hl.lastSuccessfulFetch ? ' [STALE]' : '';
    const errNote = state.xauFeedLastErr ? ` · Lỗi API: ${state.xauFeedLastErr}` : '';
    el.textContent = `Đang dùng: ${state.xauActiveSource || 'Twelve Data XAU/USD'}${_stTag}${_ageTxt}${errNote}`;
  }

  function syncXauFeedFormUI() {
    const prov = $('#xauFeedProvider')?.value || state.xauFeed?.provider || 'twelvedata';
    const isEx = prov === 'exness';
    if ($('#exnessConfigWrap')) $('#exnessConfigWrap').style.display = isEx ? 'block' : 'none';
    if ($('#btnSaveXauFeed')) $('#btnSaveXauFeed').textContent = isEx ? 'Lưu & Kết nối Exness' : 'Lưu & Tải lại Twelve Data';
    if ($('#btnTestXauFeed')) $('#btnTestXauFeed').textContent = isEx ? 'Kiểm tra Bridge' : 'Kiểm tra API';
  }

  // Init XAU feed config UI (V15.0: Twelve Data + Exness Trading API qua Bridge)
  if ($('#xauFeedProvider')) {
    const ex = state.xauFeed?.exness || {};
    $('#xauFeedProvider').value = state.xauFeed?.provider === 'exness' ? 'exness' : 'twelvedata';
    if ($('#xauApiKey')) $('#xauApiKey').value = state.xauFeed?.apiKey || '';
    if ($('#exnessBridgeUrl')) $('#exnessBridgeUrl').value = ex.bridgeUrl || 'ws://localhost:8787';
    if ($('#exnessAccountId')) $('#exnessAccountId').value = ex.accountId || '';
    if ($('#exnessApiKey')) $('#exnessApiKey').value = ex.apiKey || '';
    if ($('#exnessSecretKey')) $('#exnessSecretKey').value = ex.secretKey || '';
    if ($('#exnessInstrument')) $('#exnessInstrument').value = ex.instrument || 'XAUUSD';
    if ($('#exnessBtcInstrument')) $('#exnessBtcInstrument').value = ex.btcInstrument || 'BTCUSD';
    syncXauFeedFormUI();
    updateXauFeedStatus();

    $('#xauFeedProvider').addEventListener('change', syncXauFeedFormUI);
    $('#btnTestXauFeed')?.addEventListener('click', () => testXauFeedConnection());
    $('#btnSaveXauFeed')?.addEventListener('click', async () => {
      const prov = $('#xauFeedProvider').value === 'exness' ? 'exness' : 'twelvedata';
      state.xauFeed = {
        provider: prov,
        apiKey: ($('#xauApiKey')?.value || '').trim(),
        exness: {
          bridgeUrl: ($('#exnessBridgeUrl')?.value || '').trim() || 'ws://localhost:8787',
          accountId: ($('#exnessAccountId')?.value || '').trim(),
          apiKey: ($('#exnessApiKey')?.value || '').trim(),
          secretKey: ($('#exnessSecretKey')?.value || '').trim(),
          instrument: ($('#exnessInstrument')?.value || 'XAUUSD').trim().toUpperCase() || 'XAUUSD',
          btcInstrument: ($('#exnessBtcInstrument')?.value || 'BTCUSD').trim().toUpperCase() || 'BTCUSD'
        }
      };
      storage.set('t49_xau_feed_v43', state.xauFeed);
      state.xauOffset = 0;
      syncXauFeedFormUI();
      if (prov === 'exness') {
        if (!state.xauFeed.exness.bridgeUrl) {
          toast('Vui lòng nhập Bridge WebSocket URL');
          return;
        }
        toast('Đang kết nối Exness Live Bridge...');
        closeLiveWs();
        disconnectExnessWs();
        if (state.xauFeed.apiKey) await loadAllForCurrent();
        connectExnessWs();
        updateXauFeedStatus();
      } else {
        disconnectExnessWs();
        if (!state.xauFeed.apiKey) {
          toast('Vui lòng nhập API key Twelve Data');
          return;
        }
        toast('Đang tải lại dữ liệu Twelve Data XAU/USD...');
        closeLiveWs();
        await loadAllForCurrent();
        toast(`Đã cập nhật nguồn XAU: ${state.xauActiveSource}`);
      }
    });
  }

  // Init — immediately paint chart and refresh all data on HTML open
  applyTheme(state.theme);
  updateModeUI();
  if (state.chartMode === 'tv') renderTradingView();
  requestAnimationFrame(() => renderChart());
  setTimeout(() => renderChart(), 180);
  loadAllForCurrent().then(() => {
    refreshUI();
    if (state.chartMode === 'canvas') renderChart();
    scanAllSignals();
  });
  // Auto refresh every 30s
  clearInterval(state.refreshTimer);
  state.refreshTimer = setInterval(() => {
    if (state.replay.active) return;
    const _exTick = exnessTicksBySym[state.sym];
    const _exFresh = state.xauFeed?.provider === 'exness' && _exTick && (Date.now() - _exTick.time) < 30000 && (state.candles[keyOf()]?.length >= 30);
    if (_exFresh) return;
    loadAllForCurrent();
  }, 15000);
  
  function buildFibExtLiveTgText(sym = 'PAXGUSDT') {
    const tfs = [
      { tf: '4h', label: 'H4', indKey: 'fibext_h4' },
      { tf: '1h', label: 'H1', indKey: 'fibext' },
      { tf: '15m', label: 'M15', indKey: 'fibext_m15' }
    ];
    const tickerPrice = state.ticker?.[sym]?.price;
    const rows = tfs.map(c => _fibExtEvalFrame(c, tickerPrice));
    const liveDisp = rows.find(r => Number.isFinite(r.price))?.price;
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
      `Giá: <code>${Number.isFinite(liveDisp) ? fmtP(liveDisp, sym) : '—'}</code> · <b>${banner}</b>`
    ];
    for (const r of rows) {
      if (!r.ext) {
        lines.push(`• <b>${r.label}</b>: — (${r.statusLbl})`);
        continue;
      }
      const d = r.ext.side === 'long' ? '🟢 BUY' : '🔴 SELL';
      const pat = `${r.ext.A.label}→${r.ext.B.label}→${r.ext.C.label}`;
      lines.push(`• <b>${r.label}</b> [${r.statusLbl}] ${d} (${pat})`);
      lines.push(`  C:<code>${fmtP(r.ext.C.price, sym)}</code> SL:<code>${fmtP(r.ext.sl, sym)}</code> | 0.85:<code>${fmtP(r.ext.ext085, sym)}</code> · 1.272:<code>${fmtP(r.ext.ext1272, sym)}</code> · 1.886:<code>${fmtP(r.ext.ext1886, sym)}</code>`);
    }
    return lines.join('\n');
  }

  async function sendTelegramFullReport() {
    const cfg = typeof getTgConfig === 'function' ? getTgConfig() : (state.tgCfg || {});
    const token = (document.getElementById('tgBotToken')?.value || cfg.token || '').trim();
    const chatId = (document.getElementById('tgChatId')?.value || cfg.chatId || '').trim();
    const msgEl = document.getElementById('tgTestMsg') || document.getElementById('tgStatusMsg');
    if (!token || !chatId) {
      if (msgEl) msgEl.textContent = '⚠ Vui lòng nhập Bot Token và Chat ID trước.';
      return;
    }
    const fmtVnLocal = (ms) => {
      if (!ms) return '—';
      const d = new Date(ms + 7 * 3600 * 1000);
      return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
    };
    const vnDay = (ms) => {
      const d = new Date(ms + 7 * 3600 * 1000);
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    };
    const todayK = vnDay(Date.now());
    const fmtUsdSigned = (n) => {
      const v = Number(n) || 0;
      return `${v >= 0 ? '+' : '-'}$${Math.abs(v).toFixed(2)}`;
    };

    const sym = 'PAXGUSDT';
    const meta = symMeta(sym);
    const label = meta.label;
    const contract = meta.contract || 1;
    const _rawPool = [
      ...(typeof buildIntradaySignalsForSym === 'function' ? buildIntradaySignalsForSym(sym, 150) : []),
      ...(typeof buildSmcSignalsForSym === 'function' ? buildSmcSignalsForSym(sym, 100) : []),
      ...(typeof buildFibExtSignalsForSym === 'function' ? buildFibExtSignalsForSym(sym, 100) : []),
      ...(typeof buildFibExtM15SignalsForSym === 'function' ? buildFibExtM15SignalsForSym(sym, 100) : []),
      ...(typeof buildFibExtH1NewSignalsForSym === 'function' ? buildFibExtH1NewSignalsForSym(sym, 100) : []),
      ...(typeof buildFibExtH4NewSignalsForSym === 'function' ? buildFibExtH4NewSignalsForSym(sym, 100) : []),
      ...(typeof buildMtfDivSignalsForSym === 'function' ? buildMtfDivSignalsForSym(sym, 100) : [])
    ].filter(x => x && x.status !== 'expired');
    const dedupRes = dedupCanonicalSignalsV126(_rawPool, sym);
    const combined = dedupRes.list.filter(x => x.validationStatus !== 'reject');

    const allOpen = combined.filter(x => x.status === 'open');
    const allPending = combined.filter(x => x.status === 'pending');

    // Yêu cầu người dùng: Nếu KHÔNG CÓ LỆNH (đang mở / chờ khớp), chỉ cần gửi 📐 Fib Ext Trực Tiếp (M15 · H1 · H4)
    let textToSend = '';
    if (!allOpen.length && !allPending.length) {
      textToSend = [
        buildFibExtLiveTgText(sym),
        `<i>🕒 ${fmtVnLocal(Date.now())} UTC+7 · XAUUSD V12.6</i>`
      ].join('\n');
    } else {
      const lines = [`<b>📊 BÁO CÁO XAUPRO V12.6 (${fmtVnLocal(Date.now())} UTC+7)</b>`];
      const curWk = utcWeekKey(Date.now());
      const stToday = computeCanonicalStatsV126(combined.filter(x => (x.status === 'win' || x.status === 'loss') && vnDay(x.closeTime || x.signalTime) === todayK), contract, BOT_FIXED_LOT);
      const stWeek = computeCanonicalStatsV126(combined.filter(x => (x.status === 'win' || x.status === 'loss') && utcWeekKey(x.closeTime || x.signalTime) === curWk), contract, BOT_FIXED_LOT);
      const lastPx = state.ticker?.[sym]?.price;
      const openPts = allOpen.reduce((a, o) => a + (Number.isFinite(lastPx) && lastPx > 0 ? (o.side === 'long' ? lastPx - o.entry : o.entry - lastPx) : 0), 0);
      const openUsd = openPts * BOT_FIXED_LOT * contract;

      lines.push(`<b>▸ ${label}</b> · Giá: <code>${Number.isFinite(lastPx) ? fmtP(lastPx, sym) : '—'}</code>`);
      lines.push(`• Hôm nay: <b>${stToday.totalClosed} lệnh (${stToday.wins}W/${stToday.losses}L)</b> · WR <b>${Math.round(stToday.winRate)}%</b> · <b>${fmtUsdSigned(stToday.closedPnlUsd)}</b>`);
      lines.push(`• Tuần này: <b>${stWeek.totalClosed} lệnh (${stWeek.wins}W/${stWeek.losses}L)</b> · WR <b>${Math.round(stWeek.winRate)}%</b> · PF <b>${Number.isFinite(stWeek.profitFactor) ? stWeek.profitFactor.toFixed(2) : '∞'}</b> · <b>${fmtUsdSigned(stWeek.closedPnlUsd)}</b>`);

      if (allOpen.length) {
        lines.push(`• <b>Đang mở (${allOpen.length}):</b> Tạm tính <b>${openPts >= 0 ? '+' : ''}${openPts.toFixed(2)} giá (${fmtUsdSigned(openUsd)})</b>`);
        for (const o of allOpen) {
          const sd = o.side === 'long' ? '🟢 BUY' : '🔴 SELL';
          const flt = Number.isFinite(lastPx) && lastPx > 0 ? (o.side === 'long' ? lastPx - o.entry : o.entry - lastPx) : 0;
          lines.push(`  - [${o.srcSetupLbl || o.setupId}] ${sd} ${fmtVnLocal(o.signalTime)} | E:<code>${fmtP(o.entry, sym)}</code> SL:<code>${fmtP(o.sl, sym)}</code> TP1:<code>${fmtP(o.tp1, sym)}</code> | <b>${flt >= 0 ? '+' : ''}${flt.toFixed(2)} giá</b>`);
        }
      }
      if (allPending.length) {
        lines.push(`• <b>Lệnh chờ (${allPending.length}):</b>`);
        for (const p of allPending.slice(0, 12)) {
          const sd = p.side === 'long' ? '🟡 BUY LIMIT' : '🟡 SELL LIMIT';
          lines.push(`  - [${p.srcSetupLbl || p.setupId}] ${sd} E:<code>${fmtP(p.entry, sym)}</code> SL:<code>${fmtP(p.sl, sym)}</code> TP1:<code>${fmtP(p.tp1, sym)}</code>`);
        }
      }
      lines.push('');
      lines.push(buildFibExtLiveTgText(sym));
      lines.push(`<i>Dedup loại: ${dedupRes.duplicateCount} · Reject: ${combined.length < dedupRes.list.length ? dedupRes.list.length - combined.length : 0}</i>`);
      textToSend = lines.join('\n');
    }

    if (msgEl) msgEl.textContent = 'Đang gửi báo cáo Telegram V12.6...';
    try {
      const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: textToSend, parse_mode: 'HTML', disable_web_page_preview: true })
      });
      const d = await res.json();
      if (d?.ok) {
        if (msgEl) msgEl.textContent = (!allOpen.length && !allPending.length)
          ? '✓ Không có lệnh — đã gửi 📐 Fib Ext Trực Tiếp (M15 · H1 · H4)!'
          : '✓ Đã gửi báo cáo V12.6 đầy đủ vào Telegram!';
      } else {
        if (msgEl) msgEl.textContent = '❌ Lỗi: ' + (d?.description || 'Không gửi được');
      }
    } catch (err) {
      if (msgEl) msgEl.textContent = '❌ Lỗi mạng: ' + (err?.message || 'Thử lại sau');
    }
  }

  document.getElementById('btnReportTg')?.addEventListener('click', sendTelegramFullReport);
  try { initTelegramUI(); } catch (_) {}

  // =========================================================================
  // XAUPRO AI BRIDGE (Read-only snapshot for Local Rule AI & Gemini API)
  // =========================================================================
  function _aiSafe(fn, fallback = null) {
    try {
      const v = fn();
      return v === undefined ? fallback : v;
    } catch (_) {
      return fallback;
    }
  }

  function _aiNum(v, dec = null) {
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    return dec != null ? Number(n.toFixed(dec)) : n;
  }

  function _aiTrimFibRow(r, dec) {
    if (!r) return null;
    const ext = r.ext || null;
    const proj = ext?.proj0618 || null;
    return {
      label: r.label || r.tf,
      tf: r.tf,
      status: r.status || 'expired',
      statusLbl: r.statusLbl || '—',
      reason: r.reason || '',
      pct: _aiNum(r.pct, 1),
      trend: r.trend ? (typeof r.trend === 'string' ? r.trend : (r.trend.label || r.trend.dir || r.trend.bias || null)) : null,
      wave: ext ? {
        side: ext.side,
        pattern: ext.pattern || null,
        A: _aiNum(ext.A?.price, dec),
        B: _aiNum(ext.B?.price, dec),
        C: _aiNum(ext.C?.price, dec),
        sl: _aiNum(ext.sl, dec),
        retracePct: _aiNum(Number(ext.retrace || 0) * 100, 1),
        ext085: _aiNum(ext.ext085, dec),
        ext1: _aiNum(ext.ext1, dec),
        ext1272: _aiNum(ext.ext1272, dec),
        ext1414: _aiNum(ext.ext1414, dec),
        ext1886: _aiNum(ext.ext1886, dec),
        ext2618: _aiNum(ext.ext2618, dec),
        brokenType: ext.brokenType || null,
        completed1414: !!ext.completed1414,
        invalidatedA: !!ext.invalidatedA,
        proj0618: proj ? {
          side: proj.side || null,
          entry: _aiNum(proj.entry ?? proj.p0618 ?? proj.level0618 ?? proj.price, dec),
          target: _aiNum(proj.target ?? proj.tp ?? proj.ext1414, dec),
          sl: _aiNum(proj.sl ?? proj.invalidation, dec),
          status: proj.status || proj.label || null
        } : null
      } : null
    };
  }

  function _aiTrimSignal(sig, dec) {
    if (!sig) return null;
    const checks = Array.isArray(sig.checks)
      ? sig.checks.map(c => ({ label: c?.label || c?.name || '', ok: !!c?.ok, detail: c?.detail || c?.val || '' }))
      : [];
    return {
      side: sig.side || null,
      tf: sig.tf || state.tf,
      grade: sig.grade || null,
      score: _aiNum(sig.score, 0),
      entry: _aiNum(sig.entry, dec),
      sl: _aiNum(sig.sl, dec),
      tp1: _aiNum(sig.tp1, dec),
      tp2: _aiNum(sig.tp2, dec),
      tp3: _aiNum(sig.tp3, dec),
      rr1: _aiNum(sig.rr1, 2),
      rr2: _aiNum(sig.rr2, 2),
      rsi: _aiNum(sig.rsi, 1),
      oppositeChoch: !!sig.oppositeChoch,
      obBroken: !!(sig.ltfObRx && sig.ltfObRx.obBroken),
      reason: sig.reason || sig.summary || sig.note || '',
      checks
    };
  }

  function _aiTrimSetup(obj, dec) {
    if (!obj || typeof obj !== 'object') return null;
    const out = {};
    const keepKeys = ['status', 'state', 'side', 'bias', 'dir', 'direction', 'grade', 'score', 'title', 'label', 'summary', 'reason', 'note', 'ready', 'valid', 'aligned', 'action', 'entry', 'sl', 'tp1', 'tp2', 'tp3', 'rr', 'rr1', 'rr2', 'zone', 'poi'];
    for (const k of keepKeys) {
      if (obj[k] !== undefined && obj[k] !== null) {
        if (typeof obj[k] === 'number') out[k] = _aiNum(obj[k], dec);
        else if (typeof obj[k] === 'string' || typeof obj[k] === 'boolean') out[k] = obj[k];
      }
    }
    return Object.keys(out).length ? out : null;
  }

  function _aiGetSnapshot(symOverride = null) {
    const sym = symOverride || state.sym || 'PAXGUSDT';
    const meta = _aiSafe(() => symMeta(sym), { id: sym, label: sym, dec: 2 });
    const dec = Number.isFinite(meta?.dec) ? meta.dec : 2;
    const tf = state.tf || '15m';
    const arr = _aiSafe(() => state.candles?.[keyOf(sym, tf)] || [], []);
    const livePrice = _aiSafe(() => {
      const tp = Number(state.ticker?.[sym]?.price);
      if (Number.isFinite(tp) && tp > 0) return tp;
      return arr.length ? Number(arr[arr.length - 1].c) : null;
    }, null);

    const nowMs = Date.now();
    const utcStr = new Date(nowMs).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
    const utc7Str = new Date(nowMs + 7 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC+7';

    const mtfMatrix = _aiSafe(() => evaluateMtfBiasMatrixV95(sym), null);
    const activeSigRaw = _aiSafe(() => evaluateSignal(sym, tf), null);
    const twoTier = _aiSafe(() => (activeSigRaw && mtfMatrix) ? evaluateTwoTierScoreV95(activeSigRaw, mtfMatrix) : null, null);
    const dailyBias = _aiSafe(() => computeDailyBias(sym, arr), null);
    const killzone = _aiSafe(() => getActiveKillzoneUtc7(nowMs), null);

    const fibTfs = [
      { tf: '15m', label: 'M15', indKey: 'fibext_m15' },
      { tf: '1h', label: 'H1', indKey: 'fibext' },
      { tf: '4h', label: 'H4', indKey: 'fibext_h4' },
      { tf: '1d', label: 'D1', indKey: 'fibext_d1' },
      { tf: '1h', label: 'SW50', indKey: 'fibext_swing50', maxBars: 50 }
    ];
    const fibExtLive = {};
    for (const cfg of fibTfs) {
      const prevSym = state.sym;
      const evalRes = _aiSafe(() => {
        if (prevSym !== sym) return null;
        return _fibExtEvalFrame(cfg, livePrice);
      }, null);
      if (evalRes) fibExtLive[cfg.label] = _aiTrimFibRow(evalRes, dec);
    }

    const atr = {
      m15: _aiNum(_aiSafe(() => getAtrForTf(sym, '15m', 14), null), dec),
      h1: _aiNum(_aiSafe(() => getAtrForTf(sym, '1h', 14), null), dec),
      h4: _aiNum(_aiSafe(() => getAtrForTf(sym, '4h', 14), null), dec),
      d1: _aiNum(_aiSafe(() => getAtrForTf(sym, '1d', 14), null), dec)
    };

    const smcD1H4M15 = _aiTrimSetup(_aiSafe(() => evaluateSmcD1H4M15Setup(sym), null), dec);
    const intradayH1M15 = _aiTrimSetup(_aiSafe(() => evaluateIntradayH1M15(sym), null), dec);
    const indicatorsMTF = _aiSafe(() => computeIndicatorsMTF(sym), null);

    const keyLevelsRaw = _aiSafe(() => getKeyLevelsForSym(sym), null);
    const keyLevels = Array.isArray(keyLevelsRaw)
      ? keyLevelsRaw.slice(0, 8).map(lv => ({
          label: lv?.label || lv?.name || lv?.type || '',
          price: _aiNum(lv?.price ?? lv?.level, dec),
          type: lv?.side || lv?.kind || lv?.type || ''
        })).filter(x => x.price != null)
      : (keyLevelsRaw && typeof keyLevelsRaw === 'object' ? {
          support: Array.isArray(keyLevelsRaw.support) ? keyLevelsRaw.support.slice(0, 4).map(x => _aiNum(x?.price ?? x, dec)).filter(x => x != null) : [],
          resistance: Array.isArray(keyLevelsRaw.resistance) ? keyLevelsRaw.resistance.slice(0, 4).map(x => _aiNum(x?.price ?? x, dec)).filter(x => x != null) : []
        } : null);

    const pivotRaw = _aiSafe(() => getStructuralPivotLadder(sym), null);
    const structuralPivot = _aiTrimSetup(pivotRaw, dec);

    // V14.6: Snapshot Structural Pivot & Fibonacci Retracement đa khung (D1 · W1 · MN) cho AI
    const _htfKeys = ['1d', '1w', '1M'];
    const structuralPivotMTF = {};
    let _pvBull = 0, _pvBear = 0, _pvTotal = 0;
    for (const htf of _htfKeys) {
      const pv = _aiSafe(() => computeHtfStructuralPivot(sym, htf), null);
      if (!pv) continue;
      _pvTotal++;
      if (pv.bias === 'bull') _pvBull++;
      else if (pv.bias === 'bear') _pvBear++;
      structuralPivotMTF[htf] = {
        label: pv.meta?.label || htf,
        source: pv.source,
        sourceLabel: pv.sourceLabel,
        P: _aiNum(pv.P, dec),
        R1: _aiNum(pv.R1, dec),
        R2: _aiNum(pv.R2, dec),
        R3: _aiNum(pv.R3, dec),
        S1: _aiNum(pv.S1, dec),
        S2: _aiNum(pv.S2, dec),
        S3: _aiNum(pv.S3, dec),
        diffP: _aiNum(pv.diffP, dec),
        bias: pv.bias,
        zoneText: pv.zoneText,
        gaugePct: _aiNum(pv.gaugePct, 1)
      };
    }

    const fibRetracementMTF = {};
    let _fibDisc = 0, _fibPrem = 0, _fibTotal = 0;
    for (const htf of _htfKeys) {
      const f = _aiSafe(() => computeHtfFibRetracement(sym, htf, false), null);
      if (!f) continue;
      _fibTotal++;
      if (f.zoneType === 'discount') _fibDisc++;
      else if (f.zoneType === 'premium') _fibPrem++;
      fibRetracementMTF[htf] = {
        label: f.meta?.label || htf,
        source: f.source,
        sourceLabel: f.sourceLabel,
        isUp: !!f.isUp,
        swingHigh: _aiNum(f.swingHigh?.h, dec),
        swingLow: _aiNum(f.swingLow?.l, dec),
        range: _aiNum(f.range, dec),
        retrPct: _aiNum(f.rawRetrPct, 1),
        absPosPct: _aiNum(f.absPosPct, 1),
        inOte: !!f.inOte,
        zoneType: f.zoneType,
        zoneLabel: f.zoneLabel,
        zoneAction: f.zoneAction,
        nearest: f.nearest ? { lbl: f.nearest.lbl, price: _aiNum(f.nearest.price, dec), diff: _aiNum(f.nearest.diff, dec), tag: f.nearest.tag } : null,
        levels: (f.levels || []).map(lv => ({
          lbl: lv.lbl,
          r: lv.r,
          role: lv.role,
          kind: lv.kind,
          price: _aiNum(lv.price, dec),
          diff: _aiNum(lv.diff, dec),
          isTouch: !!lv.isTouch,
          touchedCount: lv.touchedCount || 0,
          tag: lv.tag
        }))
      };
    }

    const _revSlice = arr.slice(-30);
    const reversalsRaw = _aiSafe(() => detectReversalCandles(_revSlice), []);
    const recentReversals = Array.isArray(reversalsRaw)
      ? reversalsRaw.slice(-5).map(r => {
          const bar = _revSlice[r?.idx];
          return {
            type: r?.name || r?.type || r?.tag || '',
            tag: r?.tag || '',
            side: r?.dir || r?.side || (r?.bull ? 'bull' : (r?.bear ? 'bear' : '')),
            price: _aiNum(r?.price ?? bar?.c, dec),
            time: bar?.t || r?.t || r?.time || null
          };
        })
      : [];

    // V14.6: Soi giá & Quét nến đảo chiều (M15 / H1 / H4 / D1) ngay tại các vùng Fibo Retracement D1/W1/MN
    const fibReversalScan = [];
    const _scanTfs = [
      { tf: '15m', lbl: 'M15' },
      { tf: '1h', lbl: 'H1' },
      { tf: '4h', lbl: 'H4' },
      { tf: '1d', lbl: 'D1' }
    ];
    for (const sc of _scanTfs) {
      const barsSc = state.candles[keyOf(sym, sc.tf)] || [];
      if (barsSc.length < 10) continue;
      const tail = barsSc.slice(-14);
      const revs = _aiSafe(() => detectReversalCandles(tail), []);
      if (!Array.isArray(revs) || !revs.length) continue;
      // Chỉ xét 8 nến gần nhất
      const freshRevs = revs.filter(r => r && r.idx >= tail.length - 8 && (r.dir === 'bull' || r.dir === 'bear'));
      for (const r of freshRevs.slice(-3)) {
        const b = tail[r.idx];
        if (!b) continue;
        const rng = Math.max(1e-6, b.h - b.l);
        const lwPct = Math.round(((Math.min(b.o, b.c) - b.l) / rng) * 100);
        const uwPct = Math.round(((b.h - Math.max(b.o, b.c)) / rng) * 100);
        const isBull = r.dir === 'bull';
        const barsAgo = (tail.length - 1) - r.idx;
        for (const htf of _htfKeys) {
          const fObj = fibRetracementMTF[htf];
          if (!fObj || !Array.isArray(fObj.levels)) continue;
          const tolSc = Math.max((fObj.range || 0) * 0.032, sym === 'PAXGUSDT' ? 3.5 : (livePrice || 1) * 0.003);
          for (const lv of fObj.levels) {
            if (lv.r < 0.236 || lv.r > 1.0) continue;
            const hit = (b.l <= lv.price + tolSc && b.h >= lv.price - tolSc);
            if (!hit) continue;
            const isOte = (lv.r >= 0.618 && lv.r <= 0.786);
            const isAligned = (isBull && fObj.zoneType === 'discount') || (!isBull && fObj.zoneType === 'premium');
            const priority = (isOte ? 3 : (lv.r === 0.5 ? 2 : 1)) + (isAligned ? 2 : 0) + (barsAgo <= 2 ? 1 : 0);
            const reaction = r.tag && (r.tag.includes('ENG') || (r.name || '').toLowerCase().includes('engulf'))
              ? 'Nhấn chìm đảo chiều'
              : (isBull ? `Rút râu dưới ${lwPct}% từ chối giảm` : `Rút râu trên ${uwPct}% từ chối tăng`);
            fibReversalScan.push({
              htf,
              htfLbl: fObj.label,
              fibLbl: lv.lbl,
              fibRole: lv.role,
              fibPrice: lv.price,
              isOte,
              zoneType: fObj.zoneType,
              candleTf: sc.lbl,
              barsAgo,
              pattern: r.name || r.tag || 'Reversal',
              tag: r.tag || '',
              dir: r.dir,
              candlePrice: _aiNum(r.price ?? b.c, dec),
              candleHigh: _aiNum(b.h, dec),
              candleLow: _aiNum(b.l, dec),
              candleClose: _aiNum(b.c, dec),
              distFromNow: _aiNum((livePrice || b.c) - lv.price, dec),
              reaction,
              isAligned,
              priority,
              grade: priority >= 5 ? 'CAO' : (priority >= 3 ? 'TRUNG BÌNH' : 'THEO DÕI')
            });
          }
        }
      }
    }
    fibReversalScan.sort((a, b) => (b.priority - a.priority) || (a.barsAgo - b.barsAgo));
    const fibReversalTop = fibReversalScan.slice(0, 6);

    const htfPriceReaction = {
      pivotSummary: { bull: _pvBull, bear: _pvBear, total: _pvTotal },
      fibSummary: { discount: _fibDisc, premium: _fibPrem, total: _fibTotal },
      touchingFibLevels: _htfKeys.flatMap(htf => {
        const f = fibRetracementMTF[htf];
        if (!f) return [];
        return (f.levels || []).filter(lv => lv.isTouch && lv.r >= 0.236).map(lv => ({
          htf, htfLbl: f.label, fibLbl: lv.lbl, price: lv.price, role: lv.role, zoneType: f.zoneType
        }));
      }).slice(0, 6),
      hasReversalAtFib: fibReversalTop.length > 0
    };

    const openPositions = _aiSafe(() => {
      const list = state.autoPaper?.positions || state.paper?.positions || [];
      return Array.isArray(list) ? list.filter(p => p && (!p.sym || p.sym === sym) && (!p.status || p.status === 'open')).slice(0, 5).map(p => ({
        side: p.side || p.dir || null,
        entry: _aiNum(p.entry, dec),
        sl: _aiNum(p.sl, dec),
        tp1: _aiNum(p.tp1 ?? p.tp, dec),
        status: p.status || 'open'
      })) : [];
    }, []);

    return {
      version: 'XAUPRO_V14.9_AI',
      macroDxy: (window.XAUPRO_MACRO?.getSnapshot ? _aiSafe(() => window.XAUPRO_MACRO.getSnapshot(sym), null) : null),
      symbol: sym,
      label: meta?.label || sym,
      activeTf: tf,
      activeTfLbl: (typeof TF_LBL === 'object' && TF_LBL?.[tf]) ? TF_LBL[tf] : tf,
      dec,
      price: _aiNum(livePrice, dec),
      timestampUtc: utcStr,
      timestampUtc7: utc7Str,
      killzone: killzone ? (typeof killzone === 'string' ? killzone : (killzone.name || killzone.label || JSON.stringify(killzone))) : null,
      dailyBias: dailyBias ? (typeof dailyBias === 'string' ? { bias: dailyBias } : {
        bias: dailyBias.bias || dailyBias.dir || dailyBias.side || null,
        label: dailyBias.label || dailyBias.title || null,
        note: dailyBias.note || dailyBias.reason || null
      }) : null,
      mtfMatrix: mtfMatrix ? {
        h4: mtfMatrix.h4,
        h1: mtfMatrix.h1,
        h4Lbl: mtfMatrix.h4Lbl,
        h1Lbl: mtfMatrix.h1Lbl,
        action: mtfMatrix.action,
        aligned: !!mtfMatrix.aligned,
        title: mtfMatrix.title,
        note: mtfMatrix.note
      } : null,
      activeSignal: _aiTrimSignal(activeSigRaw, dec),
      twoTierScore: twoTier ? {
        tierAPass: !!twoTier.tierAPass,
        score100: _aiNum(twoTier.score100, 0),
        tierGrade: twoTier.tierGrade || null,
        verdict: twoTier.verdict || null,
        rsiSoftDelta: _aiNum(twoTier.rsiSoftDelta, 0),
        rsiExt: !!twoTier.rsiExt,
        failedA: Array.isArray(twoTier.failedA) ? twoTier.failedA.map(x => `${x.label}: ${x.detail}`) : [],
        breakdown: Array.isArray(twoTier.breakdown) ? twoTier.breakdown : []
      } : null,
      fibExtLive,
      smcD1H4M15,
      intradayH1M15,
      indicatorsMTF,
      keyLevels,
      structuralPivot,
      structuralPivotMTF,
      fibRetracementMTF,
      fibReversalScan: fibReversalTop,
      htfPriceReaction,
      atr,
      recentReversals,
      openPositions,
      v144Audit: window.XAUPRO_V144_AUDIT || null,
      v144Policy: {
        mode: SIGNAL_FILTER_CONFIG_V144.mode,
        directEntryTfs: SIGNAL_TF_POLICY.directEntry,
        rsiMode: SIGNAL_FILTER_CONFIG_V144.rsiMode
      }
    };
  }

  window.XAUPRO_V144 = {
    SIGNAL_TF_POLICY,
    SIGNAL_FILTER_CONFIG_V144,
    runSignalConflictFilterV144,
    getAudit: () => window.XAUPRO_V144_AUDIT || null
  };

  window.XAUPRO_AI_BRIDGE = {
    getSnapshot: _aiGetSnapshot,
    fmtP: (v, sym) => _aiSafe(() => fmtP(v, sym || state.sym), String(v ?? '—')),
    toast: (msg) => _aiSafe(() => toast(msg), null),
    getActiveSymbol: () => state.sym || 'PAXGUSDT',
    getActiveTf: () => state.tf || '15m',
    onAiSignalAdded: (sig, silentOnly = false) => _aiSafe(() => {
      renderSignalHistoryCard();
      if (sig && !silentOnly && typeof maybeNotifyTelegramSignal === 'function') {
        try { maybeNotifyTelegramSignal(sig); } catch (_) {}
      }
      if (sig && !silentOnly) {
        const dir = sig.side === 'long' ? 'BUY' : 'SELL';
        toast(`🤖 AI Auto thêm lệnh ${dir} ${symMeta(sig.sym).label} (${sig.aiConfidence ?? '—'}%)`);
      }
    }, null)
  };

})();
