(() => {
  'use strict';

  const STORAGE_KEY = 't49_macro_dxy_v1';
  const DXY_CACHE_KEY = 't49_dxy_live_cache_v1';

  // Dữ liệu vĩ mô Mỹ chính thức cập nhật đến 29/12/2026 (BLS · BEA · Federal Reserve · US Treasury)
  const DEFAULT_MACRO = {
    updatedLabel: '29/12/2026',
    dxy: 106.15,
    dxySource: 'Placeholder/tham chiếu 27/12/2026 (chưa live)',
    dxyPrev: 106.06,
    dxyMonthLow: 104.64,
    dxyMonthHigh: 106.65,
    dxyTrend: 'bull', // 'bull' (USD mạnh) | 'bear' (USD yếu) | 'sideway'
    us10y: 5.09,
    us10yPrev: 5.04,
    cpiYoy: 3.7,
    cpiMom: -0.1,
    coreCpiYoy: 2.9,
    coreCpiMom: 0.2,
    cpiPeriod: 'T11/2026',
    pceYoy: 3.8,
    pceMom: 0.1,
    corePceYoy: 3.4,
    corePcePrevYoy: 3.3,
    corePceMom: 0.2,
    pcePeriod: 'T11/2026',
    ppiYoy: 5.7,
    ppiMom: -0.1,
    corePpiYoy: 4.9,
    corePpiMom: 0.4,
    ppiPeriod: 'T11/2026',
    fedMin: 4.00,
    fedMax: 4.25,
    fedStance: 'hawkish', // 'hawkish' | 'neutral' | 'dovish'
    fedLastMove: '+25 bps (09/12/2026)',
    fedNote: 'FOMC tăng lãi suất lần 2 trong năm 2026 (biểu quyết 12-0). Lạm phát lõi dính cao khiến Fed duy trì lập trường thắt chặt.',
    unemployment: 4.0
  };

  const UPCOMING_EVENTS = [
    { name: 'US CPI T12/2026', date: 'Giữa T01/2027', impact: 'Rất cao', note: 'Theo dõi Core CPI & giá dịch vụ/nhà ở.' },
    { name: 'US PPI T12/2026', date: 'Giữa T01/2027', impact: 'Cao', note: 'Chỉ báo sớm áp lực chi phí đầu vào.' },
    { name: 'US Core PCE T12/2026', date: '28/01/2027', impact: 'Rất cao', note: 'Thước đo lạm phát ưa thích của Fed (mục tiêu 2%).' },
    { name: 'FOMC Rate Decision', date: 'Cuối T01/2027', impact: 'Rất cao', note: 'Thị trường định giá rủi ro Fed giữ cao hoặc tăng thêm.' }
  ];

  let state = loadState();
  let editOpen = false;
  let tvOpen = false;
  let tvSym = 'TVC:DXY';
  let isFetchingDxy = false;
  let lastFetchNote = '';

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return { ...DEFAULT_MACRO, ...parsed };
        }
      }
    } catch (_) {}
    return { ...DEFAULT_MACRO };
  }

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmt(v, dec = 2) {
    const n = Number(v);
    if (!Number.isFinite(n)) return '—';
    return n.toFixed(dec);
  }

  function fmtSigned(v, dec = 2, suffix = '') {
    const n = Number(v);
    if (!Number.isFinite(n)) return '—';
    return `${n >= 0 ? '+' : ''}${n.toFixed(dec)}${suffix}`;
  }

  function toast(msg) {
    if (window.XAUPRO_AI_BRIDGE?.toast) window.XAUPRO_AI_BRIDGE.toast(msg);
  }

  // Công thức ICE chuẩn tính DXY từ rổ 6 đồng tiền (EUR, JPY, GBP, CAD, SEK, CHF)
  // open.er-api.com trả về 1 USD = rates[CUR]
  async function refreshDxy(silent = false) {
    if (isFetchingDxy) return;
    isFetchingDxy = true;
    if (!silent) render();
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/USD', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const r = data?.rates;
      if (!r || !r.EUR || !r.JPY || !r.GBP || !r.CAD || !r.SEK || !r.CHF) {
        throw new Error('Thiếu tỷ giá rổ tiền tệ');
      }
      // EURUSD = 1/r.EUR, GBPUSD = 1/r.GBP, USDJPY = r.JPY, USDCAD = r.CAD, USDSEK = r.SEK, USDCHF = r.CHF
      const eurusd = 1 / Number(r.EUR);
      const gbpusd = 1 / Number(r.GBP);
      const usdjpy = Number(r.JPY);
      const usdcad = Number(r.CAD);
      const usdsek = Number(r.SEK);
      const usdchf = Number(r.CHF);
      const dxyCalc = 50.14348112
        * Math.pow(eurusd, -0.576)
        * Math.pow(usdjpy, 0.136)
        * Math.pow(gbpusd, -0.119)
        * Math.pow(usdcad, 0.091)
        * Math.pow(usdsek, 0.042)
        * Math.pow(usdchf, 0.036);

      if (Number.isFinite(dxyCalc) && dxyCalc > 70 && dxyCalc < 140) {
        const nowStr = new Date().toLocaleString('vi-VN', {
          timeZone: 'Asia/Ho_Chi_Minh',
          hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit'
        });
        state.dxyPrev = state.dxy;
        state.dxy = Number(dxyCalc.toFixed(2));
        state.dxySource = `DXY-derived proxy (open.er-api · ${nowStr})`;
        state.dxyTrend = state.dxy >= 105.5 ? 'bull' : (state.dxy <= 102.5 ? 'bear' : 'sideway');
        lastFetchNote = `Đã cập nhật DXY-derived proxy ≈ ${fmt(state.dxy, 2)} (tính từ tỷ giá open.er-api)`;
        try {
          localStorage.setItem(DXY_CACHE_KEY, JSON.stringify({
            dxy: state.dxy,
            ts: Date.now(),
            source: state.dxySource
          }));
        } catch (_) {}
        saveState();
        if (!silent) toast(lastFetchNote);
      } else {
        throw new Error('Giá trị DXY tính được không hợp lệ');
      }
    } catch (err) {
      lastFetchNote = 'Không lấy được tỷ giá live, đang dùng DXY placeholder/nhập tay.';
      if (!silent) toast(lastFetchNote);
    } finally {
      isFetchingDxy = false;
      render();
      if (window.XAUPRO_AI_UI?.refreshLocal) {
        try { window.XAUPRO_AI_UI.refreshLocal(); } catch (_) {}
      }
    }
  }

  function evaluateMacro(sym = 'PAXGUSDT') {
    const isBtc = String(sym).toUpperCase().includes('BTC');
    const dxy = Number(state.dxy);
    const us10y = Number(state.us10y);
    const cpi = Number(state.cpiYoy);
    const corePce = Number(state.corePceYoy);
    const corePcePrev = Number(state.corePcePrevYoy);
    const ppi = Number(state.ppiYoy);
    const realYield = Number((us10y - cpi).toFixed(2));

    // Điểm áp lực vĩ mô lên Vàng/BTC (-100: Rất bất lợi / Áp lực GIẢM mạnh; +100: Rất thuận lợi / Hỗ trợ TĂNG mạnh)
    let score = 0;
    const factors = [];

    // 1. DXY (tương quan nghịch với XAU/USD và thường nghịch với BTC)
    if (dxy >= 106.0) {
      score -= isBtc ? 22 : 32;
      factors.push({ tone: 'dn', text: `DXY cao (${fmt(dxy, 2)} ≥ 106) gây sức ép mạnh lên ${isBtc ? 'BTC' : 'Vàng'}.` });
    } else if (dxy >= 104.5) {
      score -= isBtc ? 12 : 18;
      factors.push({ tone: 'dn', text: `DXY ở vùng cao (${fmt(dxy, 2)}), bất lợi ngắn hạn cho ${isBtc ? 'BTC' : 'Vàng'}.` });
    } else if (dxy <= 101.5) {
      score += isBtc ? 22 : 30;
      factors.push({ tone: 'up', text: `DXY suy yếu (${fmt(dxy, 2)} ≤ 101.5), hỗ trợ lực tăng cho ${isBtc ? 'BTC' : 'Vàng'}.` });
    } else if (dxy <= 103.0) {
      score += isBtc ? 10 : 15;
      factors.push({ tone: 'up', text: `DXY hạ nhiệt (${fmt(dxy, 2)}), giảm áp lực bán.` });
    } else {
      factors.push({ tone: 'mid', text: `DXY trung tính (${fmt(dxy, 2)}) — theo dõi phá vỡ biên 103.0–104.5.` });
    }

    // 2. Lợi suất trái phiếu Mỹ 10Y & Lãi suất thực (Real Yield)
    if (us10y >= 4.9 || realYield >= 1.2) {
      score -= isBtc ? 14 : 26;
      factors.push({ tone: 'dn', text: `US10Y ${fmt(us10y, 2)}% (Real Yield ~${fmtSigned(realYield, 2)}%) làm tăng chi phí cơ hội giữ ${isBtc ? 'BTC' : 'Vàng'}.` });
    } else if (us10y <= 4.0 || realYield <= 0.5) {
      score += isBtc ? 12 : 22;
      factors.push({ tone: 'up', text: `US10Y hạ (${fmt(us10y, 2)}% · Real Yield ~${fmtSigned(realYield, 2)}%) hỗ trợ giá.` });
    } else {
      factors.push({ tone: 'mid', text: `US10Y ${fmt(us10y, 2)}% (Real Yield ~${fmtSigned(realYield, 2)}%) ở mức vừa phải.` });
    }

    // 3. Lạm phát Mỹ (Core PCE & CPI)
    const pceHot = corePce > corePcePrev;
    if (corePce >= 3.0 || cpi >= 3.5) {
      // Lạm phát cao -> Fed có xu hướng Hawkish (giảm điểm ngắn hạn), nhưng cũng tạo nhu cầu phòng hộ dài hạn
      score -= isBtc ? 10 : 12;
      factors.push({
        tone: 'warn',
        text: `Lạm phát dính cao (CPI ${fmt(cpi, 1)}% · Core PCE ${fmt(corePce, 1)}%${pceHot ? ' tăng tốc' : ''}) → giữ Fed thận trọng/Hawkish; dài hạn vẫn là lý do phòng hộ.`
      });
    } else if (corePce <= 2.4 && cpi <= 2.6) {
      score += 18;
      factors.push({ tone: 'up', text: `Lạm phát hạ nhiệt gần mục tiêu 2% (CPI ${fmt(cpi, 1)}% · Core PCE ${fmt(corePce, 1)}%), mở đường Fed nới lỏng.` });
    } else {
      factors.push({ tone: 'mid', text: `Lạm phát ở vùng trung bình (CPI ${fmt(cpi, 1)}% · Core PCE ${fmt(corePce, 1)}%).` });
    }

    // 4. Chính sách Fed
    if (state.fedStance === 'hawkish') {
      score -= isBtc ? 16 : 20;
      factors.push({ tone: 'dn', text: `Fed Hawkish (${fmt(state.fedMin, 2)}–${fmt(state.fedMax, 2)}%, ${state.fedLastMove}) kìm hãm đà hồi mạnh.` });
    } else if (state.fedStance === 'dovish') {
      score += isBtc ? 20 : 24;
      factors.push({ tone: 'up', text: `Fed Dovish (${fmt(state.fedMin, 2)}–${fmt(state.fedMax, 2)}%) tạo lực đẩy mạnh cho Vàng & Crypto.` });
    } else {
      factors.push({ tone: 'mid', text: `Fed trung lập (${fmt(state.fedMin, 2)}–${fmt(state.fedMax, 2)}%).` });
    }

    score = Math.max(-100, Math.min(100, Math.round(score)));
    let bias = 'NEUTRAL';
    let biasLbl = 'TRUNG TÍNH / GIẰNG CO';
    let tone = 'mid';
    if (score <= -35) {
      bias = 'HEADWIND_STRONG';
      biasLbl = 'NGƯỢC GIÓ MẠNH (ÁP LỰC GIẢM)';
      tone = 'dn';
    } else if (score <= -15) {
      bias = 'HEADWIND';
      biasLbl = 'NGƯỢC GIÓ NHẸ (ƯU TIÊN THẬN TRỌNG)';
      tone = 'dn';
    } else if (score >= 35) {
      bias = 'TAILWIND_STRONG';
      biasLbl = 'THUẬN GIÓ MẠNH (HỖ TRỢ TĂNG)';
      tone = 'up';
    } else if (score >= 15) {
      bias = 'TAILWIND';
      biasLbl = 'THUẬN GIÓ NHẸ (HỖ TRỢ MUA)';
      tone = 'up';
    }

    return {
      symbol: sym,
      score,
      bias,
      biasLbl,
      tone,
      realYield,
      ppiHigh: ppi >= 4.0,
      factors
    };
  }

  function getSnapshot(sym) {
    const activeSym = sym || window.XAUPRO_AI_BRIDGE?.getActiveSymbol?.() || 'PAXGUSDT';
    const ev = evaluateMacro(activeSym);
    return {
      updatedLabel: state.updatedLabel,
      dxy: {
        value: Number(state.dxy),
        prev: Number(state.dxyPrev),
        delta: Number((state.dxy - state.dxyPrev).toFixed(2)),
        monthRange: `${fmt(state.dxyMonthLow, 2)} – ${fmt(state.dxyMonthHigh, 2)}`,
        trend: state.dxyTrend,
        source: state.dxySource
      },
      yields: {
        us10y: Number(state.us10y),
        us10yPrev: Number(state.us10yPrev),
        realYieldEst: ev.realYield
      },
      inflationUS: {
        cpiPeriod: state.cpiPeriod,
        cpiYoy: Number(state.cpiYoy),
        cpiMom: Number(state.cpiMom),
        coreCpiYoy: Number(state.coreCpiYoy),
        coreCpiMom: Number(state.coreCpiMom),
        pcePeriod: state.pcePeriod,
        pceYoy: Number(state.pceYoy),
        pceMom: Number(state.pceMom),
        corePceYoy: Number(state.corePceYoy),
        corePcePrevYoy: Number(state.corePcePrevYoy),
        corePceMom: Number(state.corePceMom),
        ppiPeriod: state.ppiPeriod,
        ppiYoy: Number(state.ppiYoy),
        ppiMom: Number(state.ppiMom),
        corePpiYoy: Number(state.corePpiYoy),
        corePpiMom: Number(state.corePpiMom)
      },
      fed: {
        rateRange: `${fmt(state.fedMin, 2)}% – ${fmt(state.fedMax, 2)}%`,
        stance: state.fedStance,
        lastMove: state.fedLastMove,
        unemployment: Number(state.unemployment),
        note: state.fedNote
      },
      impact: {
        symbol: activeSym,
        score: ev.score,
        bias: ev.bias,
        biasLbl: ev.biasLbl,
        summaryFactors: ev.factors.map(f => f.text)
      }
    };
  }

  function renderStrip() {
    const strip = document.getElementById('macroQuickStrip');
    if (!strip) return;
    const sym = window.XAUPRO_AI_BRIDGE?.getActiveSymbol?.() || 'PAXGUSDT';
    const ev = evaluateMacro(sym);
    const dxyDelta = Number(state.dxy) - Number(state.dxyPrev);
    const cls = ev.tone === 'up' ? 'up' : (ev.tone === 'dn' ? 'dn' : 'mid');
    strip.innerHTML = `
      <div class="mqs-row">
        <span class="mqs-item"><b>DXY</b> <span class="mono">${fmt(state.dxy, 2)}</span> <small class="${dxyDelta >= 0 ? 'dn' : 'up'}">${dxyDelta >= 0 ? '▲' : '▼'}</small></span>
        <span class="mqs-item"><b>CPI</b> <span class="mono">${fmt(state.cpiYoy, 1)}%</span></span>
        <span class="mqs-item"><b>Core PCE</b> <span class="mono">${fmt(state.corePceYoy, 1)}%</span></span>
        <span class="mqs-item"><b>10Y</b> <span class="mono">${fmt(state.us10y, 2)}%</span></span>
        <span class="mqs-badge ${cls}">${ev.score >= 0 ? '+' : ''}${ev.score}</span>
      </div>
    `;
  }

  function renderTvWidget(container) {
    if (!container) return;
    const theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const src = `https://s.tradingview.com/embed-widget/mini-symbol-overview/?locale=vi_VN#${encodeURIComponent(JSON.stringify({
      symbol: tvSym,
      width: '100%',
      height: 220,
      dateRange: '1M',
      colorTheme: theme,
      isTransparent: false,
      autosize: false,
      largeChartUrl: ''
    }))}`;
    container.innerHTML = `<iframe title="${esc(tvSym)}" src="${src}" style="width:100%;height:220px;border:0;border-radius:8px;display:block;" loading="lazy"></iframe>`;
  }

  function render() {
    renderStrip();
    const pane = document.getElementById('pane-macro');
    if (!pane) return;

    const sym = window.XAUPRO_AI_BRIDGE?.getActiveSymbol?.() || 'PAXGUSDT';
    const symLbl = sym === 'BTCUSDT' ? 'BTC/USDT' : 'XAU/USD';
    const ev = evaluateMacro(sym);
    const dxyDelta = Number(state.dxy) - Number(state.dxyPrev);
    const yDelta = Number(state.us10y) - Number(state.us10yPrev);
    const pceDelta = Number(state.corePceYoy) - Number(state.corePcePrevYoy);
    const toneCls = ev.tone === 'up' ? 'up' : (ev.tone === 'dn' ? 'dn' : 'mid');
    const meterPct = Math.round((ev.score + 100) / 2);

    const stanceBadge = state.fedStance === 'hawkish'
      ? '<span class="acc-pill low">HAWKISH (Thắt chặt)</span>'
      : (state.fedStance === 'dovish'
        ? '<span class="acc-pill high">DOVISH (Nới lỏng)</span>'
        : '<span class="acc-pill mid">TRUNG LẬP</span>');

    pane.innerHTML = `
      <div class="card macro-hero-card">
        <div class="card-hd">
          <span>🌍 Vĩ mô Mỹ · Lạm phát &amp; DXY</span>
          <span class="acc-pill ${ev.tone === 'up' ? 'high' : (ev.tone === 'dn' ? 'low' : 'mid')}">${esc(symLbl)} · ${ev.score >= 0 ? '+' : ''}${ev.score}/100</span>
        </div>
        <div class="macro-verdict ${toneCls}">
          <div class="macro-verdict-lbl">${esc(ev.biasLbl)}</div>
          <div class="macro-meter"><div class="macro-meter-fill ${toneCls}" style="width:${meterPct}%"></div></div>
          <div class="macro-meta-sub">Áp lực vĩ mô lên <b>${esc(symLbl)}</b> · Dữ liệu: <b>${esc(state.updatedLabel)}</b></div>
        </div>
        <div class="macro-actions">
          <button type="button" class="ai-btn-mini primary" id="btnMacroRefreshDxy" ${isFetchingDxy ? 'disabled' : ''}>${isFetchingDxy ? '⏳ Đang lấy DXY…' : '🔄 Cập nhật DXY Live'}</button>
          <button type="button" class="ai-btn-mini" id="btnMacroToggleEdit">${editOpen ? 'Đóng chỉnh sửa' : '✏️ Nhập số mới'}</button>
          <button type="button" class="ai-btn-mini" id="btnMacroSendAi">✨ Phân tích Gemini</button>
        </div>
        ${lastFetchNote ? `<div class="macro-note-line">${esc(lastFetchNote)}</div>` : ''}
      </div>

      ${editOpen ? `
      <div class="card macro-edit-card">
        <div class="card-hd">
          <span>✏️ Cập nhật số liệu DXY &amp; Lạm phát</span>
          <button type="button" class="ai-btn-mini danger" id="btnMacroResetDefault">↺ Mặc định 12/2026</button>
        </div>
        <div class="macro-form-grid">
          <label>DXY hiện tại<input type="number" step="0.01" id="mInDxy" value="${esc(state.dxy)}" /></label>
          <label>US 10Y (%)<input type="number" step="0.01" id="mInUs10y" value="${esc(state.us10y)}" /></label>
          <label>CPI YoY (%)<input type="number" step="0.1" id="mInCpiYoy" value="${esc(state.cpiYoy)}" /></label>
          <label>Core CPI YoY (%)<input type="number" step="0.1" id="mInCoreCpiYoy" value="${esc(state.coreCpiYoy)}" /></label>
          <label>Core PCE YoY (%)<input type="number" step="0.1" id="mInCorePceYoy" value="${esc(state.corePceYoy)}" /></label>
          <label>PPI YoY (%)<input type="number" step="0.1" id="mInPpiYoy" value="${esc(state.ppiYoy)}" /></label>
          <label>Fed Min (%)<input type="number" step="0.25" id="mInFedMin" value="${esc(state.fedMin)}" /></label>
          <label>Fed Max (%)<input type="number" step="0.25" id="mInFedMax" value="${esc(state.fedMax)}" /></label>
          <label style="grid-column:span 2">Lập trường Fed
            <select id="mInFedStance">
              <option value="hawkish" ${state.fedStance === 'hawkish' ? 'selected' : ''}>Hawkish (Thắt chặt / Tăng hoặc giữ cao)</option>
              <option value="neutral" ${state.fedStance === 'neutral' ? 'selected' : ''}>Neutral (Trung lập / Chờ dữ liệu)</option>
              <option value="dovish" ${state.fedStance === 'dovish' ? 'selected' : ''}>Dovish (Nới lỏng / Cắt lãi suất)</option>
            </select>
          </label>
        </div>
        <div style="display:flex;gap:6px;margin-top:8px">
          <button type="button" class="ai-btn-mini primary" style="flex:1" id="btnMacroSave">💾 Lưu &amp; Đồng bộ AI</button>
        </div>
      </div>` : ''}

      <div class="card">
        <div class="card-hd">
          <span>💵 Chỉ số DXY &amp; Lợi suất Mỹ</span>
          <button type="button" class="ai-btn-mini" id="btnMacroToggleTv">${tvOpen ? 'Ẩn chart' : '📈 Chart Live'}</button>
        </div>
        <div class="macro-kpi-grid">
          <div class="macro-kpi">
            <div class="mk-lbl">US Dollar Index (DXY)</div>
            <div class="mk-val mono">${fmt(state.dxy, 2)}</div>
            <div class="mk-sub ${dxyDelta >= 0 ? 'down' : 'up'}">${fmtSigned(dxyDelta, 2)} so trước · Biên T12: ${fmt(state.dxyMonthLow, 2)}–${fmt(state.dxyMonthHigh, 2)}</div>
          </div>
          <div class="macro-kpi">
            <div class="mk-lbl">Lợi suất TP Mỹ 10Y</div>
            <div class="mk-val mono">${fmt(state.us10y, 2)}%</div>
            <div class="mk-sub ${yDelta >= 0 ? 'down' : 'up'}">${fmtSigned(yDelta, 2)}% · Real Yield ≈ ${fmtSigned(ev.realYield, 2)}%</div>
          </div>
        </div>
        <div class="macro-src-note">Nguồn DXY: ${esc(state.dxySource)}</div>
        ${tvOpen ? `
        <div class="macro-tv-tabs">
          <button type="button" class="ai-tab ${tvSym === 'TVC:DXY' ? 'active' : ''}" data-mtv="TVC:DXY">DXY</button>
          <button type="button" class="ai-tab ${tvSym === 'TVC:US10Y' ? 'active' : ''}" data-mtv="TVC:US10Y">US10Y</button>
        </div>
        <div id="macroTvBox" style="margin-top:6px"></div>` : ''}
      </div>

      <div class="card">
        <div class="card-hd">
          <span>🔥 Dữ liệu Lạm phát Mỹ (BLS · BEA)</span>
          <span style="font-size:9.5px;color:var(--text-3)">Mục tiêu Fed: 2.0%</span>
        </div>
        <table class="macro-tbl">
          <thead>
            <tr>
              <th>Chỉ số</th>
              <th>Kỳ</th>
              <th style="text-align:right">YoY</th>
              <th style="text-align:right">MoM</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><b>CPI</b> (Headline)</td>
              <td>${esc(state.cpiPeriod)}</td>
              <td class="mono" style="text-align:right;color:${state.cpiYoy > 3 ? 'var(--down)' : 'var(--up)'}"><b>${fmt(state.cpiYoy, 1)}%</b></td>
              <td class="mono" style="text-align:right">${fmtSigned(state.cpiMom, 1, '%')}</td>
            </tr>
            <tr>
              <td><b>Core CPI</b> (Lõi)</td>
              <td>${esc(state.cpiPeriod)}</td>
              <td class="mono" style="text-align:right;color:${state.coreCpiYoy > 2.5 ? 'var(--down)' : 'var(--up)'}"><b>${fmt(state.coreCpiYoy, 1)}%</b></td>
              <td class="mono" style="text-align:right">${fmtSigned(state.coreCpiMom, 1, '%')}</td>
            </tr>
            <tr class="macro-row-hl">
              <td><b>Core PCE</b> ★ (Fed)</td>
              <td>${esc(state.pcePeriod)}</td>
              <td class="mono" style="text-align:right;color:${state.corePceYoy > 2.5 ? 'var(--down)' : 'var(--up)'}"><b>${fmt(state.corePceYoy, 1)}%</b> <small>(${pceDelta >= 0 ? '▲' : '▼'})</small></td>
              <td class="mono" style="text-align:right">${fmtSigned(state.corePceMom, 1, '%')}</td>
            </tr>
            <tr>
              <td><b>PCE</b> (Headline)</td>
              <td>${esc(state.pcePeriod)}</td>
              <td class="mono" style="text-align:right"><b>${fmt(state.pceYoy, 1)}%</b></td>
              <td class="mono" style="text-align:right">${fmtSigned(state.pceMom, 1, '%')}</td>
            </tr>
            <tr>
              <td><b>PPI</b> (Sản xuất)</td>
              <td>${esc(state.ppiPeriod)}</td>
              <td class="mono" style="text-align:right;color:${state.ppiYoy > 3.5 ? 'var(--down)' : 'var(--up)'}"><b>${fmt(state.ppiYoy, 1)}%</b></td>
              <td class="mono" style="text-align:right">${fmtSigned(state.ppiMom, 1, '%')}</td>
            </tr>
            <tr>
              <td><b>Core PPI</b> (Lõi)</td>
              <td>${esc(state.ppiPeriod)}</td>
              <td class="mono" style="text-align:right"><b>${fmt(state.corePpiYoy, 1)}%</b></td>
              <td class="mono" style="text-align:right">${fmtSigned(state.corePpiMom, 1, '%')}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="card">
        <div class="card-hd">
          <span>🏦 Chính sách Fed &amp; Tác động ${esc(symLbl)}</span>
          ${stanceBadge}
        </div>
        <div class="kv-row"><span>Lãi suất Fed Funds</span><b class="mono">${fmt(state.fedMin, 2)}% – ${fmt(state.fedMax, 2)}%</b></div>
        <div class="kv-row"><span>Quyết định gần nhất</span><b>${esc(state.fedLastMove)}</b></div>
        <div class="kv-row"><span>Tỷ lệ thất nghiệp Mỹ</span><b class="mono">${fmt(state.unemployment, 1)}%</b></div>
        <div class="macro-factors">
          ${ev.factors.map(f => `<div class="mf-item ${f.tone}">${esc(f.text)}</div>`).join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-hd"><span>📅 Lịch công bố vĩ mô tiếp theo</span></div>
        <div class="macro-cal">
          ${UPCOMING_EVENTS.map(u => `
            <div class="mcal-row">
              <div><b>${esc(u.name)}</b><div class="mcal-note">${esc(u.note)}</div></div>
              <div style="text-align:right;white-space:nowrap"><div class="mono" style="font-size:10.5px;font-weight:700">${esc(u.date)}</div><span class="acc-pill low" style="font-size:8.5px">${esc(u.impact)}</span></div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    if (tvOpen) renderTvWidget(document.getElementById('macroTvBox'));
    bindEvents();
  }

  function bindEvents() {
    document.getElementById('btnMacroRefreshDxy')?.addEventListener('click', () => refreshDxy(false));
    document.getElementById('btnMacroToggleEdit')?.addEventListener('click', () => {
      editOpen = !editOpen;
      render();
    });
    document.getElementById('btnMacroToggleTv')?.addEventListener('click', () => {
      tvOpen = !tvOpen;
      render();
    });
    document.querySelectorAll('[data-mtv]').forEach(btn => {
      btn.addEventListener('click', () => {
        tvSym = btn.dataset.mtv || 'TVC:DXY';
        render();
      });
    });
    document.getElementById('btnMacroResetDefault')?.addEventListener('click', () => {
      state = { ...DEFAULT_MACRO };
      lastFetchNote = 'Đã khôi phục bộ số liệu chuẩn 29/12/2026.';
      saveState();
      render();
      if (window.XAUPRO_AI_UI?.refreshLocal) window.XAUPRO_AI_UI.refreshLocal();
      toast('Đã khôi phục số liệu vĩ mô mặc định');
    });
    document.getElementById('btnMacroSave')?.addEventListener('click', () => {
      const num = (id, fallback) => {
        const v = Number(document.getElementById(id)?.value);
        return Number.isFinite(v) ? v : fallback;
      };
      const newDxy = num('mInDxy', state.dxy);
      state.dxyPrev = state.dxy !== newDxy ? state.dxy : state.dxyPrev;
      state.dxy = newDxy;
      state.dxySource = 'Cập nhật thủ công';
      state.us10yPrev = state.us10y;
      state.us10y = num('mInUs10y', state.us10y);
      state.cpiYoy = num('mInCpiYoy', state.cpiYoy);
      state.coreCpiYoy = num('mInCoreCpiYoy', state.coreCpiYoy);
      state.corePcePrevYoy = state.corePceYoy;
      state.corePceYoy = num('mInCorePceYoy', state.corePceYoy);
      state.ppiYoy = num('mInPpiYoy', state.ppiYoy);
      state.fedMin = num('mInFedMin', state.fedMin);
      state.fedMax = num('mInFedMax', state.fedMax);
      state.fedStance = document.getElementById('mInFedStance')?.value || state.fedStance;
      state.updatedLabel = new Date().toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + ' (chỉnh tay)';
      editOpen = false;
      saveState();
      render();
      if (window.XAUPRO_AI_UI?.refreshLocal) window.XAUPRO_AI_UI.refreshLocal();
      toast('Đã lưu DXY & Lạm phát · AI đã cập nhật');
    });
    document.getElementById('btnMacroSendAi')?.addEventListener('click', () => {
      const sigTab = document.querySelector('.side-tab[data-tab="signals"]');
      if (sigTab) sigTab.click();
      const mBtn = document.querySelector('.mnav-btn[data-mtab="signals"]');
      if (mBtn && window.innerWidth <= 900) mBtn.click();
      setTimeout(() => {
        const aiBtn = document.getElementById('aiBtnRunGemini');
        if (aiBtn) {
          aiBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
          aiBtn.click();
        }
      }, 150);
    });
  }

  function init() {
    // Khôi phục cache DXY live nếu dưới 30 phút
    try {
      const cached = JSON.parse(localStorage.getItem(DXY_CACHE_KEY) || 'null');
      if (cached && cached.dxy && (Date.now() - (cached.ts || 0)) < 30 * 60 * 1000) {
        state.dxy = Number(cached.dxy);
        if (cached.source) state.dxySource = cached.source;
      }
    } catch (_) {}

    // Click strip ở tab Tín hiệu -> nhảy sang tab Vĩ mô & DXY
    const strip = document.getElementById('macroQuickStrip');
    if (strip) {
      strip.addEventListener('click', () => {
        const t = document.querySelector('.side-tab[data-tab="macro"]');
        if (t) t.click();
        const mt = document.querySelector('.mnav-btn[data-mtab="macro"]');
        if (mt && window.innerWidth <= 900) mt.click();
      });
    }

    render();
    // Tự động lấy DXY live nhẹ nhàng sau khi UI khởi động
    setTimeout(() => refreshDxy(true), 1200);
    // Làm mới mỗi 15 phút
    setInterval(() => refreshDxy(true), 15 * 60 * 1000);
  }

  window.XAUPRO_MACRO = {
    getSnapshot,
    refreshDxy,
    render,
    evaluateMacro
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
