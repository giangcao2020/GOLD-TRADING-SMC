(() => {
  'use strict';

  const KEY_STORAGE = 't49_gemini_api_key_v1';
  const MODEL_STORAGE = 't49_gemini_model_v1';
  const DEFAULT_MODEL = 'gemini-helium';
  const MODELS = [
    { id: 'gemini-helium', label: 'Gemini Helium (Mặc định · Nhanh & Chính xác)' },
    { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Dự phòng nhanh)' },
    { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash (Ổn định khi quá tải)' },
    { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash Lite (Siêu nhanh · Ít nghẽn)' },
    { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Phân tích sâu)' }
  ];
  const FALLBACK_MODELS = [
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-2.5-flash-lite',
    'gemini-2.0-flash-lite',
    'gemini-1.5-flash'
  ];

  function isRetryableGeminiErr(status, msg) {
    if ([429, 500, 502, 503, 504, 404].includes(Number(status))) return true;
    return /high demand|overloaded|unavailable|try again later|resource_exhausted|quota|not found/i.test(String(msg || ''));
  }

  // ==================== AI AUTO SCAN (GEMINI · v7) ====================
  const AUTO_CFG_STORAGE = 't49_ai_auto_cfg_v1';
  const AUTO_SIG_STORAGE = 't49_ai_auto_signals_v1';
  const FEED_CFG_STORAGE = 't49_xau_feed_v43';
  const AUTO_MAX_PER_SYM = 100;
  const AUTO_DEDUPE_MS = 15 * 60 * 1000;
  const AUTO_COOLDOWN_MS = 3 * 60 * 1000;

  let isAutoScanning = false;
  let autoTimerHandle = null;
  let autoLastScanAt = 0;
  let autoLastStatus = '';
  let autoLastTone = ''; // 'ok' | 'warn' | 'err' | ''
  let autoLastSource = ''; // 'bridge' | 'browser'
  const autoCooldownMap = {};

  let lastLocalResult = null;
  let lastGeminiText = '';
  let lastGeminiMeta = '';
  let lastError = '';
  let isLoadingGemini = false;
  let settingsOpen = false;
  let activeTab = 'local'; // 'local' | 'gemini'

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getSavedKey() {
    try { return (localStorage.getItem(KEY_STORAGE) || '').trim(); } catch (_) { return ''; }
  }

  function saveKey(k) {
    try {
      if (k) localStorage.setItem(KEY_STORAGE, k.trim());
      else localStorage.removeItem(KEY_STORAGE);
    } catch (_) {}
  }

  function getSavedModel() {
    try {
      const m = (localStorage.getItem(MODEL_STORAGE) || '').trim();
      return MODELS.some(x => x.id === m) ? m : DEFAULT_MODEL;
    } catch (_) {
      return DEFAULT_MODEL;
    }
  }

  function saveModel(m) {
    try { localStorage.setItem(MODEL_STORAGE, m); } catch (_) {}
  }

  function fmtNum(v, dec = 2) {
    const n = Number(v);
    if (!Number.isFinite(n)) return '—';
    return n.toFixed(dec);
  }

  function toast(msg) {
    if (window.XAUPRO_AI_BRIDGE?.toast) window.XAUPRO_AI_BRIDGE.toast(msg);
  }

  function getSnapshot() {
    if (!window.XAUPRO_AI_BRIDGE?.getSnapshot) return null;
    try {
      const s = window.XAUPRO_AI_BRIDGE.getSnapshot();
      if (s && !s.macroDxy && window.XAUPRO_MACRO?.getSnapshot) {
        s.macroDxy = window.XAUPRO_MACRO.getSnapshot(s.symbol);
      }
      return s;
    } catch (_) { return null; }
  }

  // Safe lightweight Markdown -> HTML for Gemini response
  function renderSimpleMarkdown(md) {
    const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let inList = false;

    const inlineFmt = (s) => {
      let t = esc(s);
      t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
      t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      t = t.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
      return t;
    };

    for (const raw of lines) {
      const line = raw.trim();
      if (!line) {
        if (inList) { out.push('</ul>'); inList = false; }
        continue;
      }
      if (/^#{1,4}\s+/.test(line)) {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push(`<div class="ai-md-h">${inlineFmt(line.replace(/^#{1,4}\s+/, ''))}</div>`);
        continue;
      }
      if (/^[-*•]\s+/.test(line)) {
        if (!inList) { out.push('<ul class="ai-md-ul">'); inList = true; }
        out.push(`<li>${inlineFmt(line.replace(/^[-*•]\s+/, ''))}</li>`);
        continue;
      }
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<p class="ai-md-p">${inlineFmt(line)}</p>`);
    }
    if (inList) out.push('</ul>');
    return out.join('');
  }

  // =========================================================================
  // METHOD 3: LOCAL RULE-BASED AI ENGINE (0đ · Chạy trực tiếp trên trình duyệt)
  // =========================================================================
  function runLocalRuleAi(snap) {
    if (!snap) {
      return {
        bias: 'WAIT',
        biasLbl: 'CHƯA CÓ DỮ LIỆU',
        score: 0,
        bullPts: 0,
        bearPts: 0,
        agreements: [],
        conflicts: ['Chưa lấy được snapshot từ biểu đồ. Hãy bấm "Quét toàn bộ dữ liệu" rồi thử lại.'],
        plan: ['Đứng ngoài chờ dữ liệu nến tải đầy đủ.'],
        levels: null
      };
    }

    const dec = Number.isFinite(snap.dec) ? snap.dec : 2;
    let bull = 0;
    let bear = 0;
    const agreements = [];
    const conflicts = [];

    // 1. Tổ hợp Chỉ báo Kỹ thuật đa khung (MACD · RSI · EMA×SMA · ADX · Stoch · BB · ST · VWAP — tối đa 38 điểm)
    const indMtf = snap.indicatorsMTF;
    const indSum = indMtf?.summary || null;
    if (indMtf && indMtf.byTf && indSum && indSum.activeTfs > 0) {
      const byTf = indMtf.byTf;
      const focusTf = byTf[snap.activeTf] || byTf['1h'] || byTf['15m'] || Object.values(byTf)[0];
      // 1a. EMA × SMA Crossover đa khung (tối đa 12 điểm)
      let maBull = 0, maBear = 0;
      const recentMaCross = [];
      for (const k of ['15m', '1h', '4h', '1d']) {
        const d = byTf[k];
        if (!d?.maCross) continue;
        if (d.maCross.dir === 'bull') maBull++;
        else if (d.maCross.dir === 'bear') maBear++;
        if (d.maCross.recentCross) recentMaCross.push(`${d.tfLbl} (${d.maCross.recentCross.name} ${d.maCross.recentCross.label})`);
      }
      if (maBull > maBear) {
        bull += Math.min(12, maBull * 3 + (recentMaCross.length ? 2 : 0));
        agreements.push(`EMA×SMA giao cắt: ${maBull}/${indSum.activeTfs} khung nghiêng TĂNG${recentMaCross.length ? ` · Mới cắt: ${recentMaCross.slice(0, 2).join(', ')}` : ''}.`);
      } else if (maBear > maBull) {
        bear += Math.min(12, maBear * 3 + (recentMaCross.length ? 2 : 0));
        agreements.push(`EMA×SMA giao cắt: ${maBear}/${indSum.activeTfs} khung nghiêng GIẢM${recentMaCross.length ? ` · Mới cắt: ${recentMaCross.slice(0, 2).join(', ')}` : ''}.`);
      } else {
        conflicts.push(`EMA×SMA giao cắt phân hóa (${maBull}▲ / ${maBear}▼) — chưa đồng thuận xu hướng.`);
      }

      // 1b. MACD (12,26,9) đa khung (tối đa 8 điểm)
      let macdBull = 0, macdBear = 0;
      const macdCrossList = [];
      for (const k of ['15m', '1h', '4h', '1d']) {
        const d = byTf[k];
        if (!d?.macd) continue;
        if (d.macd.dir === 'bull') macdBull++;
        else if (d.macd.dir === 'bear') macdBear++;
        if (d.macd.cross !== 'none') macdCrossList.push(`${d.tfLbl} ${d.macd.note}`);
      }
      if (macdBull > macdBear) {
        bull += Math.min(8, macdBull * 2 + (macdCrossList.length ? 2 : 0));
        agreements.push(`MACD (12,26,9): ${macdBull}/${indSum.activeTfs} khung động lượng TĂNG${macdCrossList.length ? ` · ${macdCrossList[0]}` : ''}.`);
      } else if (macdBear > macdBull) {
        bear += Math.min(8, macdBear * 2 + (macdCrossList.length ? 2 : 0));
        agreements.push(`MACD (12,26,9): ${macdBear}/${indSum.activeTfs} khung động lượng GIẢM${macdCrossList.length ? ` · ${macdCrossList[0]}` : ''}.`);
      }

      // 1c. RSI (14) & Phân kỳ (tối đa 6 điểm)
      if (focusTf?.rsi && focusTf.rsi.value != null) {
        const rv = focusTf.rsi.value;
        if (focusTf.rsi.divergence) {
          conflicts.push(`Phát hiện phân kỳ RSI/MACD trên ${focusTf.tfLbl}: ${focusTf.rsi.divergence}.`);
        }
        if (rv >= 70) {
          bear += 4;
          conflicts.push(`RSI ${focusTf.tfLbl} quá mua (${rv}) — tránh BUY đuổi đỉnh.`);
        } else if (rv <= 30) {
          bull += 4;
          conflicts.push(`RSI ${focusTf.tfLbl} quá bán (${rv}) — tránh SELL đuổi đáy.`);
        } else if (rv >= 55) {
          bull += 6;
          agreements.push(`RSI ${focusTf.tfLbl}: ${rv} (${focusTf.rsi.zone}).`);
        } else if (rv <= 45) {
          bear += 6;
          agreements.push(`RSI ${focusTf.tfLbl}: ${rv} (${focusTf.rsi.zone}).`);
        }
      }

      // 1d. SuperTrend + VWAP + Stoch + Bollinger %B trên khung trọng tâm (tối đa 8 điểm)
      if (focusTf) {
        let fBull = 0, fBear = 0;
        for (const sub of [focusTf.supertrend, focusTf.vwap, focusTf.stoch, focusTf.bb]) {
          if (!sub) continue;
          if (sub.dir === 'bull') fBull++;
          else if (sub.dir === 'bear') fBear++;
        }
        if (fBull >= 3) {
          bull += 8;
          agreements.push(`Bộ xác nhận ${focusTf.tfLbl} (SuperTrend·VWAP·Stoch·BB): ${fBull}/4 đồng thuận MUA.`);
        } else if (fBear >= 3) {
          bear += 8;
          agreements.push(`Bộ xác nhận ${focusTf.tfLbl} (SuperTrend·VWAP·Stoch·BB): ${fBear}/4 đồng thuận BÁN.`);
        }
      }

      // 1e. ADX (14) Filter — lọc sức mạnh xu hướng (tối đa 4 điểm)
      if (focusTf?.adx && focusTf.adx.value != null) {
        if (focusTf.adx.isTrending) {
          if (focusTf.adx.dir === 'bull') { bull += 4; agreements.push(`ADX ${focusTf.tfLbl} = ${focusTf.adx.value} (${focusTf.adx.strength} · +DI > -DI).`); }
          else if (focusTf.adx.dir === 'bear') { bear += 4; agreements.push(`ADX ${focusTf.tfLbl} = ${focusTf.adx.value} (${focusTf.adx.strength} · -DI > +DI).`); }
        } else if (focusTf.adx.isSideway) {
          conflicts.push(`ADX ${focusTf.tfLbl} = ${focusTf.adx.value} < 20 (Sideway yếu) — ưu tiên đánh biên/Fibo OTE, tránh Breakout giả.`);
        }
      }
    }

    // 2. Daily Bias (10 điểm)
    const db = (snap.dailyBias?.bias || snap.dailyBias?.label || '').toLowerCase();
    if (db.includes('up') || db.includes('bull') || db.includes('tăng')) {
      bull += 10;
      agreements.push(`Daily Bias: Nghiêng TĂNG.`);
    } else if (db.includes('dn') || db.includes('down') || db.includes('bear') || db.includes('giảm')) {
      bear += 10;
      agreements.push(`Daily Bias: Nghiêng GIẢM.`);
    }

    // 3. Tín hiệu chủ động & Tầng A/B (25 điểm)
    const sig = snap.activeSignal;
    const t2 = snap.twoTierScore;
    if (sig && sig.side) {
      const isLong = sig.side === 'long';
      const dirTxt = isLong ? 'BUY ▲' : 'SELL ▼';
      if (t2) {
        if (t2.tierAPass) {
          if (isLong) bull += 25; else bear += 25;
          agreements.push(`Tín hiệu ${dirTxt} (${snap.activeTfLbl}) ĐẠT Tầng A · Điểm ${t2.score100}/100 (Hạng ${t2.tierGrade}).`);
        } else {
          if (isLong) bull += 8; else bear += 8;
          const failStr = (t2.failedA || []).slice(0, 2).join('; ');
          conflicts.push(`Tầng A CHƯA ĐẠT (${t2.verdict || 'NO TRADE'}): ${failStr || 'Thiếu điều kiện lọc cứng.'}`);
        }
        if (t2.rsiExt) {
          conflicts.push(`RSI đang ở vùng cực trị (${fmtNum(sig.rsi, 1)}) — cẩn trọng nhịp hồi kỹ thuật.`);
        }
      } else {
        if (isLong) bull += 14; else bear += 14;
        agreements.push(`Tín hiệu ${snap.activeTfLbl}: ${dirTxt}${sig.grade ? ` (Hạng ${sig.grade})` : ''}.`);
      }
      if (sig.oppositeChoch) conflicts.push(`Cảnh báo: Có CHoCH ngược chiều gần nhất.`);
      if (sig.obBroken) conflicts.push(`Cảnh báo: OB/POI đã bị đóng nến xuyên phá.`);
    } else {
      conflicts.push(`Khung ${snap.activeTfLbl} chưa có tín hiệu vào lệnh chủ động rõ ràng.`);
    }

    // 4. Fib Ext Live đa khung M15 · H1 · H4 · D1 (20 điểm)
    const fib = snap.fibExtLive || {};
    const fibKeys = ['M15', 'H1', 'H4', 'D1'];
    let fLong = 0, fShort = 0, fDone = 0, fOver = 0, fBroken = 0;
    const cBrokeAItems = [];
    for (const k of fibKeys) {
      const r = fib[k];
      if (!r || !r.wave) continue;
      if (r.status === 'done1414') { fDone++; continue; }
      if (r.status === 'expired') {
        fBroken++;
        if (r.wave.brokenType === 'c_broke_a' && r.wave.proj0618) {
          cBrokeAItems.push(`${k} (${r.wave.proj0618.entry != null ? fmtNum(r.wave.proj0618.entry, dec) : '—'})`);
        }
        continue;
      }
      if (r.status === 'overext') fOver++;
      if (r.wave.side === 'long') fLong++;
      if (r.wave.side === 'short') fShort++;
    }
    if (fLong > 0 && fShort === 0) {
      const pts = Math.min(20, fLong * 6);
      bull += pts;
      agreements.push(`Fib Ext Live: ${fLong} khung đang hiệu lực cùng hướng BUY ▲.`);
    } else if (fShort > 0 && fLong === 0) {
      const pts = Math.min(20, fShort * 6);
      bear += pts;
      agreements.push(`Fib Ext Live: ${fShort} khung đang hiệu lực cùng hướng SELL ▼.`);
    } else if (fLong > 0 && fShort > 0) {
      bull += fLong * 3;
      bear += fShort * 3;
      conflicts.push(`Fib Ext Live ngược pha giữa các khung (${fLong}▲ / ${fShort}▼).`);
    }
    if (fOver > 0) conflicts.push(`Có ${fOver} khung Fib Ext đã QUÁ 1.886 — hạn chế đuổi giá.`);
    if (fDone > 0) conflicts.push(`Có ${fDone} khung đã CHẠM 1.414 — ưu tiên chờ sóng mới hoặc quản trị chốt lời.`);
    if (cBrokeAItems.length > 0) {
      conflicts.push(`C phá A (chờ dự phóng 0.618) ở khung: ${cBrokeAItems.join(', ')}.`);
    }

    // 5. Bộ setup SMC / Intraday / ICT (15 điểm)
    const checkDir = (obj, label) => {
      if (!obj) return;
      const raw = `${obj.side || ''} ${obj.bias || ''} ${obj.dir || ''} ${obj.direction || ''} ${obj.title || ''}`.toLowerCase();
      if (raw.includes('long') || raw.includes('buy') || raw.includes('bull') || raw.includes('tăng')) {
        bull += 5;
        agreements.push(`${label}: Nghiêng BUY.`);
      } else if (raw.includes('short') || raw.includes('sell') || raw.includes('bear') || raw.includes('giảm')) {
        bear += 5;
        agreements.push(`${label}: Nghiêng SELL.`);
      }
    };
    checkDir(snap.smcD1H4M15, 'SMC D1→H4→M15');
    checkDir(snap.intradayH1M15, 'Intraday H1/M15');

    // 6. Structural Pivot đa khung D1 · W1 · MN (12 điểm)
    const pvMtf = snap.structuralPivotMTF || {};
    const pvList = ['1d', '1w', '1M'].map(k => pvMtf[k]).filter(Boolean);
    if (pvList.length) {
      const pBull = pvList.filter(x => x.bias === 'bull').length;
      const pBear = pvList.filter(x => x.bias === 'bear').length;
      if (pBull >= 2 && pBull > pBear) {
        bull += (pBull === 3 ? 12 : 7);
        agreements.push(`Structural Pivot HTF: ${pBull}/${pvList.length} khung giữ TRÊN P (ưu tiên Tăng).`);
      } else if (pBear >= 2 && pBear > pBull) {
        bear += (pBear === 3 ? 12 : 7);
        agreements.push(`Structural Pivot HTF: ${pBear}/${pvList.length} khung nằm DƯỚI P (ưu tiên Giảm).`);
      } else {
        conflicts.push(`Structural Pivot HTF phân hóa (${pBull} trên P · ${pBear} dưới P) — dễ giằng co.`);
      }
    }

    // 7. Fibonacci Retracement đa khung D1 · W1 · MN (12 điểm)
    const frMtf = snap.fibRetracementMTF || {};
    const frList = ['1d', '1w', '1M'].map(k => frMtf[k]).filter(Boolean);
    if (frList.length) {
      const discUp = frList.filter(x => x.zoneType === 'discount' && x.isUp).length;
      const premDn = frList.filter(x => x.zoneType === 'premium' && !x.isUp).length;
      const oteItems = frList.filter(x => x.inOte);
      if (discUp > 0 && premDn === 0) {
        bull += Math.min(12, discUp * 6);
        agreements.push(`Fib Retracement HTF: ${discUp}/${frList.length} khung ở DISCOUNT thuận sóng TĂNG.`);
      } else if (premDn > 0 && discUp === 0) {
        bear += Math.min(12, premDn * 6);
        agreements.push(`Fib Retracement HTF: ${premDn}/${frList.length} khung ở PREMIUM thuận sóng GIẢM.`);
      }
      if (oteItems.length) {
        const lbls = oteItems.map(x => `${x.label} (${x.retrPct}%)`).join(', ');
        agreements.push(`★ Giá đang trong vùng vàng OTE (0.618–0.786): ${lbls}.`);
      }
    }

    // 8. ƯU TIÊN CAO: Nến đảo chiều ngay tại vùng giá Fibonacci Retracement (22 điểm)
    const fibRevs = Array.isArray(snap.fibReversalScan) ? snap.fibReversalScan : [];
    const htfReact = snap.htfPriceReaction || {};
    let topFibRev = null;
    if (fibRevs.length > 0) {
      topFibRev = fibRevs[0];
      const isRevBull = topFibRev.dir === 'bull';
      const bonus = topFibRev.grade === 'CAO' ? 22 : (topFibRev.grade === 'TRUNG BÌNH' ? 15 : 8);
      if (isRevBull) bull += bonus; else bear += bonus;
      agreements.unshift(
        `★ ƯU TIÊN · Nến đảo chiều ${topFibRev.candleTf} (${topFibRev.pattern}) tại Fib ${topFibRev.fibLbl} [${topFibRev.htfLbl}: ${fmtNum(topFibRev.fibPrice, dec)}] — ${topFibRev.reaction}.`
      );
    } else if (Array.isArray(htfReact.touchingFibLevels) && htfReact.touchingFibLevels.length > 0) {
      const t0 = htfReact.touchingFibLevels[0];
      conflicts.unshift(
        `Giá đang chạm Fib ${t0.fibLbl} [${t0.htfLbl}: ${fmtNum(t0.price, dec)}] nhưng CHƯA có nến đảo chiều xác nhận — chờ đóng nến trước khi vào lệnh.`
      );
    }

    // 9. Vĩ mô Mỹ: Chỉ số DXY & Dữ liệu Lạm phát (CPI / Core PCE / PPI / Fed / US10Y) — tối đa ±18 điểm
    const macro = snap.macroDxy || null;
    if (macro && macro.impact) {
      const ms = Number(macro.impact.score) || 0;
      const isBtcSym = String(snap.symbol || '').toUpperCase().includes('BTC');
      const maxMacroPts = isBtcSym ? 12 : 18;
      const macroPts = Math.round((Math.abs(ms) / 100) * maxMacroPts);
      const dxyVal = macro.dxy?.value != null ? fmtNum(macro.dxy.value, 2) : '—';
      const cpiVal = macro.inflationUS?.cpiYoy != null ? fmtNum(macro.inflationUS.cpiYoy, 1) : '—';
      const pceVal = macro.inflationUS?.corePceYoy != null ? fmtNum(macro.inflationUS.corePceYoy, 1) : '—';
      const y10Val = macro.yields?.us10y != null ? fmtNum(macro.yields.us10y, 2) : '—';
      if (ms <= -15) {
        bear += Math.max(4, macroPts);
        conflicts.push(`Vĩ mô & DXY ngược gió (${ms}/100): DXY ${dxyVal} · US10Y ${y10Val}% · CPI ${cpiVal}% · Core PCE ${pceVal}% → ${macro.impact.biasLbl}.`);
      } else if (ms >= 15) {
        bull += Math.max(4, macroPts);
        agreements.push(`Vĩ mô & DXY thuận gió (+${ms}/100): DXY ${dxyVal} · US10Y ${y10Val}% · CPI ${cpiVal}% · Core PCE ${pceVal}% → ${macro.impact.biasLbl}.`);
      } else {
        agreements.push(`Vĩ mô & DXY trung tính (${ms >= 0 ? '+' : ''}${ms}/100): DXY ${dxyVal} · CPI ${cpiVal}% · Core PCE ${pceVal}%.`);
      }
    }

    // Tính điểm & kết luận
    const totalActive = Math.max(1, bull + bear);
    const diff = bull - bear;
    const dominant = Math.max(bull, bear);
    const rawConf = Math.round((dominant / totalActive) * 100);
    const strengthBonus = Math.min(20, Math.round(Math.abs(diff) / 3));
    const confidence = Math.max(15, Math.min(96, Math.round((rawConf * 0.7) + strengthBonus + (t2?.tierAPass ? 10 : -8))));

    let bias = 'WAIT';
    let biasLbl = 'ĐỨNG NGOÀI / CHỜ';
    const hardBlock = t2 && !t2.tierAPass;

    if (Math.abs(diff) >= 18 && !hardBlock && confidence >= 60) {
      bias = diff > 0 ? 'BUY' : 'SELL';
      biasLbl = diff > 0 ? 'ƯU TIÊN TĂNG (BUY ▲)' : 'ƯU TIÊN GIẢM (SELL ▼)';
    } else if (Math.abs(diff) >= 12) {
      bias = diff > 0 ? 'LEAN_BUY' : 'LEAN_SELL';
      biasLbl = diff > 0 ? 'NGHIÊNG TĂNG — CHỜ XÁC NHẬN' : 'NGHIÊNG GIẢM — CHỜ XÁC NHẬN';
    }

    // Kế hoạch hành động
    const plan = [];
    let levels = null;
    if (topFibRev && topFibRev.grade === 'CAO' && topFibRev.candleHigh != null && topFibRev.candleLow != null) {
      const isB = topFibRev.dir === 'bull';
      const entryRef = topFibRev.candleClose ?? snap.price;
      const buf = Math.max(Math.abs(topFibRev.candleHigh - topFibRev.candleLow) * 0.25, snap.symbol === 'PAXGUSDT' ? 2.5 : entryRef * 0.002);
      const slRef = isB ? (topFibRev.candleLow - buf) : (topFibRev.candleHigh + buf);
      const risk = Math.max(1e-6, Math.abs(entryRef - slRef));
      levels = {
        side: isB ? 'BUY (Fibo Rev)' : 'SELL (Fibo Rev)',
        entry: fmtNum(entryRef, dec),
        sl: fmtNum(slRef, dec),
        tp1: fmtNum(isB ? entryRef + risk * 1.5 : entryRef - risk * 1.5, dec),
        tp2: fmtNum(isB ? entryRef + risk * 2.5 : entryRef - risk * 2.5, dec),
        rr1: '1.50R'
      };
    } else if (sig && sig.entry != null && sig.sl != null) {
      levels = {
        side: sig.side === 'long' ? 'BUY' : 'SELL',
        entry: fmtNum(sig.entry, dec),
        sl: fmtNum(sig.sl, dec),
        tp1: sig.tp1 != null ? fmtNum(sig.tp1, dec) : null,
        tp2: sig.tp2 != null ? fmtNum(sig.tp2, dec) : null,
        rr1: sig.rr1 != null ? `${fmtNum(sig.rr1, 2)}R` : null
      };
    }

    if (bias === 'BUY' || bias === 'SELL') {
      plan.push(`Kịch bản chính: ${bias === 'BUY' ? 'Canh BUY' : 'Canh SELL'} thuận dòng tiền khi nến M15/H1 đóng cửa xác nhận.`);
      if (levels) {
        plan.push(`Mốc tham chiếu: Entry ${levels.entry} · SL ${levels.sl}${levels.tp1 ? ` · TP1 ${levels.tp1}` : ''}${levels.tp2 ? ` · TP2 ${levels.tp2}` : ''}.`);
      }
      plan.push(`Điều kiện hủy: Nến đóng ngược qua SL hoặc gãy cấu trúc H1 hiện tại.`);
    } else if (bias === 'LEAN_BUY' || bias === 'LEAN_SELL') {
      plan.push(`Xu hướng đang ${bias === 'LEAN_BUY' ? 'nghiêng TĂNG' : 'nghiêng GIẢM'} nhưng còn mâu thuẫn/chưa qua đủ lọc Tầng A.`);
      plan.push(`Chỉ giải ngân khi giá hồi về POI/OB hoặc vùng Fibo Retracement sạch và chỉ báo (MACD·EMA×SMA·RSI) đồng thuận trở lại.`);
      if (levels) {
        plan.push(`Vùng theo dõi gần nhất: ${levels.side} ${levels.entry} (SL ${levels.sl}).`);
      }
    } else {
      plan.push(`Ưu tiên bảo toàn vốn — đứng ngoài quan sát vì tín hiệu phân tán hoặc vi phạm cổng NO TRADE.`);
      plan.push(`Chờ tổ hợp chỉ báo (MACD·RSI·EMA×SMA·ADX) đồng thuận rõ ràng hoặc có nến đảo chiều tại vùng Fibo Retracement.`);
    }

    if (snap.killzone) {
      plan.push(`Phiên hiện tại: ${snap.killzone}.`);
    }

    return {
      bias,
      biasLbl,
      score: confidence,
      bullPts: bull,
      bearPts: bear,
      agreements: agreements.slice(0, 8),
      conflicts: conflicts.slice(0, 6),
      fibReversalScan: fibRevs.slice(0, 4),
      touchingFibLevels: (htfReact.touchingFibLevels || []).slice(0, 3),
      indicatorSummary: indSum,
      macroSummary: macro ? { dxy: macro.dxy?.value, cpi: macro.inflationUS?.cpiYoy, corePce: macro.inflationUS?.corePceYoy, us10y: macro.yields?.us10y, score: macro.impact?.score ?? 0, biasLbl: macro.impact?.biasLbl || '' } : null,
      plan,
      levels
    };
  }

  // =========================================================================
  // METHOD 2: GEMINI API (Key lưu cục bộ trong localStorage trình duyệt)
  // =========================================================================
  async function askGeminiAi(snap, apiKey, model) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const systemText = [
      'Bạn là chuyên gia phân tích giao dịch SMC, Vĩ mô (Lạm phát Mỹ, Fed, DXY, US10Y), Structural Pivot đa khung (D1/W1/MN) & Fibonacci Retracement/Extension (XAU/USD, BTC/USDT).',
      'Chỉ dựa ĐÚNG vào dữ liệu JSON snapshot được cung cấp bên dưới. TUYỆT ĐỐI KHÔNG tự bịa mức giá hoặc số liệu vĩ mô không có trong dữ liệu.',
      'QUY TẮC ƯU TIÊN CAO NHẤT: Luôn kiểm tra `fibReversalScan` trước — nếu có nến đảo chiều tại vùng Fibonacci Retracement (nhất là OTE 0.618–0.786), kết hợp đối chiếu ngay với `macroDxy` (áp lực từ DXY, US10Y, CPI, Core PCE, PPI và lập trường Fed) để xác định tín hiệu đang THUẬN hay NGƯỢC gió vĩ mô.',
      'Trả lời ngắn gọn, súc tích bằng tiếng Việt, tối ưu đọc trên màn hình điện thoại theo đúng 6 mục sau:',
      '### 1. Bias tổng & Điểm tin cậy (Kỹ thuật + Vĩ mô)',
      '(Ghi rõ: BUY / SELL / ĐỨNG NGOÀI, điểm tin cậy /100 và nêu rõ Kỹ thuật có đang thuận hay ngược với DXY & Lạm phát.)',
      '### 2. Đánh giá Vĩ mô: Chỉ số DXY & Dữ liệu Lạm phát Mỹ',
      '(Phân tích trực tiếp `macroDxy`: DXY hiện tại, US10Y & Real Yield, CPI/Core CPI, Core PCE, PPI và chính sách Fed — đánh giá tác động ngắn hạn & trung hạn lên XAU/USD hoặc BTC/USDT.)',
      '### 3. Soi giá tại vùng Fibo Retracement & Nến đảo chiều (ƯU TIÊN)',
      '(Phân tích `fibReversalScan`, `fibRetracementMTF` và `htfPriceReaction`: giá ở Discount/Premium/OTE nào? Đã có nến đảo chiều xác nhận chưa?)',
      '### 4. Đồng thuận Chỉ báo & Đa khung (MACD · RSI · EMA×SMA · ADX · Pivot D1–MN · Fib Ext)',
      '(Đánh giá `indicatorsMTF`, `structuralPivotMTF`, Tầng A và Fib Ext.)',
      '### 5. Kịch bản ưu tiên (Entry / SL / TP)',
      '(Ưu tiên mốc giá nến đảo chiều tại Fibo Retracement nếu có; điều chỉnh kỳ vọng TP/quản trị rủi ro chặt hơn nếu ngược gió DXY/Fed.)',
      '### 6. Điều kiện hủy & Rủi ro vĩ mô cần tránh',
      '(1-2 gạch đầu dòng thật thực tế để bảo toàn vốn.)'
    ].join('\n');

    const genCfg = {
      maxOutputTokens: 4096
    };
    if (model === 'gemini-helium') {
      // Helium defaults to thinkingLevel="high", which can exhaust small maxOutputTokens before outputting text.
      genCfg.thinkingConfig = { thinkingLevel: 'low' };
    } else {
      genCfg.temperature = 0.25;
    }

    const payload = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: `${systemText}\n\nDỮ LIỆU SNAPSHOT:\n\`\`\`json\n${JSON.stringify(snap)}\n\`\`\`` }
          ]
        }
      ],
      generationConfig: genCfg
    };

    const candidates = [...new Set([model, ...FALLBACK_MODELS])];
    let lastErr = null;
    for (const useModel of candidates) {
      const ep = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(useModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const cfg = { maxOutputTokens: 4096 };
      if (useModel === 'gemini-helium') cfg.thinkingConfig = { thinkingLevel: 'low' };
      else cfg.temperature = 0.25;
      try {
        const res = await fetch(ep, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: payload.contents, generationConfig: cfg })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = data?.error?.message || `HTTP ${res.status}`;
          lastErr = new Error(msg);
          if (isRetryableGeminiErr(res.status, msg)) continue;
          throw lastErr;
        }
        const cand = data?.candidates?.[0];
        const parts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
        const text = parts.filter(p => !p?.thought && typeof p?.text === 'string').map(p => p.text).join('').trim();
        if (!text) {
          const reason = cand?.finishReason || data?.promptFeedback?.blockReason || 'NO_CONTENT';
          lastErr = new Error(`Gemini (${useModel}) không trả về nội dung (${reason}).`);
          continue;
        }
        return text;
      } catch (err) {
        lastErr = err;
        if (!isRetryableGeminiErr(0, err?.message)) throw err;
      }
    }
    throw lastErr || new Error('Tất cả model Gemini đang quá tải. Vui lòng thử lại sau ít phút.');
  }


  // =========================================================================
  // AI AUTO SCAN ENGINE (Bridge Render -> Fallback trình duyệt Gemini API)
  // =========================================================================
  function normSymKey(sym) {
    const s = String(sym || 'PAXGUSDT').toUpperCase();
    return s.includes('BTC') ? 'BTCUSDT' : 'PAXGUSDT';
  }

  function getAutoCfg() {
    const def = { enabled: false, intervalMin: 5, minConfidence: 70 };
    try {
      const raw = JSON.parse(localStorage.getItem(AUTO_CFG_STORAGE) || '{}');
      if (!raw || typeof raw !== 'object') return def;
      return {
        enabled: Boolean(raw.enabled),
        intervalMin: [3, 5, 15, 30].includes(Number(raw.intervalMin)) ? Number(raw.intervalMin) : 5,
        minConfidence: [60, 70, 80].includes(Number(raw.minConfidence)) ? Number(raw.minConfidence) : 70
      };
    } catch (_) {
      return def;
    }
  }

  function saveAutoCfg(cfg) {
    try { localStorage.setItem(AUTO_CFG_STORAGE, JSON.stringify(cfg)); } catch (_) {}
  }

  function getStoredSignalsMap() {
    try {
      const raw = JSON.parse(localStorage.getItem(AUTO_SIG_STORAGE) || '{}');
      if (raw && typeof raw === 'object') {
        return {
          PAXGUSDT: Array.isArray(raw.PAXGUSDT) ? raw.PAXGUSDT : [],
          BTCUSDT: Array.isArray(raw.BTCUSDT) ? raw.BTCUSDT : []
        };
      }
    } catch (_) {}
    return { PAXGUSDT: [], BTCUSDT: [] };
  }

  function saveStoredSignalsMap(map) {
    try {
      localStorage.setItem(AUTO_SIG_STORAGE, JSON.stringify(map));
    } catch (_) {}
  }

  function getAiAutoSignals(sym) {
    const map = getStoredSignalsMap();
    if (!sym) return [...map.PAXGUSDT, ...map.BTCUSDT].sort((a, b) => (b.time || 0) - (a.time || 0));
    const key = normSymKey(sym);
    return (map[key] || []).slice().sort((a, b) => (b.time || 0) - (a.time || 0));
  }

  function getBridgeHttpBase() {
    try {
      const feed = JSON.parse(localStorage.getItem(FEED_CFG_STORAGE) || '{}');
      const raw = String(feed?.exness?.bridgeUrl || '').trim();
      if (!raw) return '';
      if (/^wss:\/\//i.test(raw)) return raw.replace(/^wss:\/\//i, 'https://').replace(/\/+$/, '');
      if (/^ws:\/\//i.test(raw)) return raw.replace(/^ws:\/\//i, 'http://').replace(/\/+$/, '');
      if (/^https?:\/\//i.test(raw)) return raw.replace(/\/+$/, '');
      return '';
    } catch (_) {
      return '';
    }
  }

  function isValidAiGeometry(side, entry, sl, tp1) {
    if (!Number.isFinite(entry) || !Number.isFinite(sl) || !Number.isFinite(tp1)) return false;
    if (entry <= 0 || sl <= 0 || tp1 <= 0) return false;
    if (side === 'long') return sl < entry && entry < tp1;
    if (side === 'short') return sl > entry && entry > tp1;
    return false;
  }

  function isDuplicateLocalAi(list, tf, side, entry, now) {
    return (list || []).some(s => {
      if (!s || s.side !== side) return false;
      const sameEntry = Math.abs((Number(s.entry) || 0) - entry) <= Math.max(1e-6, entry * 0.0015);
      if (!sameEntry) return false;
      if (s.status === 'pending' || s.status === 'open') return true;
      return Math.abs(now - (Number(s.time) || 0)) <= AUTO_DEDUPE_MS && String(s.tf || '') === String(tf || '');
    });
  }

  function extractJsonObj(text) {
    const s = String(text || '').trim();
    if (!s) return null;
    try { return JSON.parse(s); } catch (_) {}
    const cleaned = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    try { return JSON.parse(cleaned); } catch (_) {}
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (m) {
      try { return JSON.parse(m[0]); } catch (_) {}
    }
    return null;
  }

  function upsertAiSignal(sig, notify = true) {
    if (!sig || !sig.id || (sig.side !== 'long' && sig.side !== 'short')) return false;
    const key = normSymKey(sig.sym);
    const map = getStoredSignalsMap();
    const list = map[key] || [];
    const idx = list.findIndex(x => x && x.id === sig.id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...sig, sym: key, setup: 'ai_auto' };
      map[key] = list;
      saveStoredSignalsMap(map);
      if (notify && window.XAUPRO_AI_BRIDGE?.onAiSignalAdded) {
        try { window.XAUPRO_AI_BRIDGE.onAiSignalAdded(list[idx], true); } catch (_) {}
      }
      return false;
    }
    const clean = {
      ...sig,
      sym: key,
      setup: 'ai_auto',
      srcSetupLbl: sig.srcSetupLbl || 'AI Auto (Gemini)',
      status: sig.status || 'pending',
      plannedEntry: Number(sig.plannedEntry ?? sig.entry)
    };
    list.unshift(clean);
    map[key] = list.slice(0, AUTO_MAX_PER_SYM);
    saveStoredSignalsMap(map);
    if (notify && window.XAUPRO_AI_BRIDGE?.onAiSignalAdded) {
      try { window.XAUPRO_AI_BRIDGE.onAiSignalAdded(clean, false); } catch (_) {}
    }
    return true;
  }

  function syncSignalsFromServer(sym, signals) {
    if (!Array.isArray(signals)) return;
    const key = normSymKey(sym);
    const map = getStoredSignalsMap();
    const cur = map[key] || [];
    const byId = new Map(cur.map(x => [x.id, x]));
    for (const s of signals) {
      if (!s || !s.id) continue;
      if (byId.has(s.id)) byId.set(s.id, { ...byId.get(s.id), ...s, sym: key, setup: 'ai_auto' });
      else byId.set(s.id, { ...s, sym: key, setup: 'ai_auto' });
    }
    const merged = Array.from(byId.values()).sort((a, b) => (b.time || 0) - (a.time || 0)).slice(0, AUTO_MAX_PER_SYM);
    map[key] = merged;
    saveStoredSignalsMap(map);
    if (window.XAUPRO_AI_BRIDGE?.onAiSignalAdded && merged[0]) {
      try { window.XAUPRO_AI_BRIDGE.onAiSignalAdded(merged[0], true); } catch (_) {}
    }
  }

  async function clearAiAutoSignals(sym) {
    const map = getStoredSignalsMap();
    if (sym) {
      map[normSymKey(sym)] = [];
    } else {
      map.PAXGUSDT = [];
      map.BTCUSDT = [];
    }
    saveStoredSignalsMap(map);
    const httpBase = getBridgeHttpBase();
    if (httpBase) {
      try {
        const q = sym ? `?sym=${encodeURIComponent(normSymKey(sym))}` : '';
        await fetch(`${httpBase}/api/ai-signals${q}`, { method: 'DELETE' });
      } catch (_) {}
    }
    autoLastStatus = 'Đã xoá danh sách tín hiệu AI Auto.';
    autoLastTone = '';
    if (window.XAUPRO_AI_BRIDGE?.onAiSignalAdded) {
      try { window.XAUPRO_AI_BRIDGE.onAiSignalAdded(null, true); } catch (_) {}
    }
    render();
  }

  async function askGeminiSignalJsonDirect(snap, apiKey, model) {
    const primary = (model || DEFAULT_MODEL).trim();
    const candidates = [...new Set([primary, ...FALLBACK_MODELS])];
    const prompt = [
      'Bạn là AI quét tín hiệu giao dịch tự động (SMC + Fibonacci + Chỉ báo MTF + Vĩ mô DXY/Lạm phát Mỹ) cho XAUUSD và BTCUSDT.',
      'CHỈ dựa vào dữ liệu JSON snapshot được cung cấp. TUYỆT ĐỐI KHÔNG tự bịa mức giá cách xa giá hiện tại.',
      'Chỉ trả BUY hoặc SELL khi đồng thuận rõ ràng. Nếu mâu thuẫn/rủi ro cao thì trả WAIT.',
      'Nếu BUY: BẮT BUỘC sl < entry < tp1. Nếu SELL: BẮT BUỘC sl > entry > tp1.',
      'Trả về DUY NHẤT JSON object (không kèm markdown):',
      '{"action":"BUY|SELL|WAIT","grade":"A+|A|B|C","confidence":0,"entry":0,"sl":0,"tp1":0,"tp2":0,"tp3":0,"setupTag":"tên ngắn gọn","reason":"lý do ngắn gọn tiếng Việt (<=200 ký tự)","invalidation":"điều kiện hủy"}'
    ].join('\n');

    let lastErr = null;
    for (const useModel of candidates) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(useModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const genCfg = {
        maxOutputTokens: 1024,
        responseMimeType: 'application/json'
      };
      if (useModel === 'gemini-helium') {
        genCfg.thinkingConfig = { thinkingLevel: 'low' };
      } else {
        genCfg.temperature = 0.2;
      }

      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: `${prompt}\n\nSNAPSHOT:\n${JSON.stringify(snap)}` }] }],
            generationConfig: genCfg
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = data?.error?.message || `Gemini HTTP ${res.status}`;
          lastErr = new Error(msg);
          if (isRetryableGeminiErr(res.status, msg)) continue;
          throw lastErr;
        }
        const cand = data?.candidates?.[0];
        const parts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
        const txt = parts.filter(p => !p?.thought && typeof p?.text === 'string').map(p => p.text).join('').trim();
        const parsed = extractJsonObj(txt);
        if (!parsed || typeof parsed !== 'object') {
          lastErr = new Error(`Gemini (${useModel}) không trả về JSON hợp lệ cho Auto Scan.`);
          continue;
        }
        return { parsed, model: useModel };
      } catch (err) {
        lastErr = err;
        if (!isRetryableGeminiErr(0, err?.message)) throw err;
      }
    }
    throw lastErr || new Error('Tất cả model Gemini đang quá tải. Vui lòng thử lại sau ít phút.');
  }

  async function runAutoScanOnce(force = false) {
    if (isAutoScanning) return { ok: false, reason: 'Đang quét...' };
    const snap = getSnapshot();
    if (!snap || snap.price == null) {
      autoLastStatus = 'Chưa có dữ liệu nến để quét.';
      autoLastTone = 'warn';
      render();
      return { ok: false, reason: autoLastStatus };
    }

    const cfg = getAutoCfg();
    const symKey = normSymKey(snap.symbol);
    const tf = String(snap.activeTf || '15m').toLowerCase();
    const cdKey = `${symKey}|${tf}`;
    const now = Date.now();
    if (!force && (now - (autoCooldownMap[cdKey] || 0)) < AUTO_COOLDOWN_MS) {
      const waitSec = Math.ceil((AUTO_COOLDOWN_MS - (now - (autoCooldownMap[cdKey] || 0))) / 1000);
      autoLastStatus = `Đang nghỉ cooldown ${waitSec}s (${symKey} ${tf}).`;
      autoLastTone = '';
      render();
      return { ok: true, added: false, cooldown: true };
    }

    isAutoScanning = true;
    autoLastStatus = '⏳ Gemini đang quét tín hiệu tự động...';
    autoLastTone = '';
    render();

    const savedKey = getSavedKey();
    const savedModel = getSavedModel();
    const httpBase = getBridgeHttpBase();
    let handledByBridge = false;

    try {
      // 1) Ưu tiên gọi Render Bridge nếu có cấu hình Bridge URL
      if (httpBase) {
        try {
          const bridgeRes = await fetch(`${httpBase}/api/ai-scan`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              snapshot: snap,
              apiKey: savedKey || undefined,
              model: savedModel === 'gemini-helium' ? 'gemini-2.5-flash' : savedModel,
              minConfidence: cfg.minConfidence,
              force
            })
          });
          const bData = await bridgeRes.json().catch(() => null);
          if (bridgeRes.ok && bData && bData.ok) {
            handledByBridge = true;
            autoCooldownMap[cdKey] = Date.now();
            autoLastScanAt = Date.now();
            autoLastSource = 'bridge';
            if (bData.added && bData.signal) {
              upsertAiSignal(bData.signal, true);
              autoLastStatus = `✅ Đã thêm ${bData.signal.side === 'long' ? 'BUY' : 'SELL'} ${symKey === 'BTCUSDT' ? 'BTC' : 'XAU'} (${bData.signal.aiConfidence}%) · ${bData.model || bData.signal.aiModel || 'Gemini'} (Bridge).`;
              autoLastTone = 'ok';
              toast(autoLastStatus);
              return bData;
            }
            autoLastStatus = bData.reason || 'Gemini khuyến nghị WAIT (chưa thêm lệnh).';
            autoLastTone = bData.duplicate || bData.cooldown ? '' : 'warn';
            return bData;
          }
          // If bridge says missing GEMINI_API_KEY and we have no local key, show message
          if (!savedKey && bData?.error) {
            throw new Error(bData.error);
          }
        } catch (bridgeErr) {
          if (!savedKey) {
            throw bridgeErr;
          }
          // Có key cục bộ -> fallback gọi trực tiếp Gemini từ trình duyệt
        }
      }

      if (handledByBridge) return { ok: true };

      // 2) Fallback gọi trực tiếp Gemini từ trình duyệt (dùng localStorage key)
      if (!savedKey) {
        throw new Error('Chưa có Gemini API Key. Hãy dán key ở mục ⚙️ Key hoặc thêm GEMINI_API_KEY trên Render.');
      }

      autoCooldownMap[cdKey] = Date.now();
      const { parsed, model } = await askGeminiSignalJsonDirect(snap, savedKey, savedModel);
      autoLastScanAt = Date.now();
      autoLastSource = 'browser';

      const action = String(parsed.action || 'WAIT').toUpperCase();
      const confidence = Math.max(0, Math.min(100, Math.round(Number(parsed.confidence) || 0)));
      const side = action === 'BUY' ? 'long' : (action === 'SELL' ? 'short' : null);

      if (!side) {
        autoLastStatus = `WAIT · ${parsed.reason || 'Chưa có setup đủ mạnh.'}`;
        autoLastTone = '';
        return { ok: true, added: false, reason: autoLastStatus };
      }
      if (confidence < cfg.minConfidence) {
        autoLastStatus = `Bỏ qua ${action} (${confidence}% < ngưỡng ${cfg.minConfidence}%).`;
        autoLastTone = 'warn';
        return { ok: true, added: false, reason: autoLastStatus };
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
        autoLastStatus = 'Bỏ qua: mức Entry/SL/TP từ Gemini không hợp lệ.';
        autoLastTone = 'warn';
        return { ok: true, added: false, reason: autoLastStatus };
      }

      const curList = getAiAutoSignals(symKey);
      if (isDuplicateLocalAi(curList, tf, side, entry, Date.now())) {
        autoLastStatus = 'Bỏ qua: trùng vùng giá với tín hiệu AI gần đây.';
        autoLastTone = '';
        return { ok: true, added: false, duplicate: true, reason: autoLastStatus };
      }

      const rr1 = risk > 1e-8 ? Number((Math.abs(tp1 - entry) / risk).toFixed(2)) : 0;
      const sig = {
        id: `ai_auto_${symKey}_${tf}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        sym: symKey,
        tf,
        setup: 'ai_auto',
        srcSetupLbl: 'AI Auto (Gemini)',
        side,
        time: Date.now(),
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
        source: 'gemini_browser'
      };
      upsertAiSignal(sig, true);
      autoLastStatus = `✅ Đã thêm ${action} ${symKey === 'BTCUSDT' ? 'BTC' : 'XAU'} (${confidence}%) · ${model}.`;
      autoLastTone = 'ok';
      toast(autoLastStatus);
      return { ok: true, added: true, signal: sig };
    } catch (err) {
      autoLastStatus = `❌ ${err?.message || 'Lỗi quét AI Auto'}`;
      autoLastTone = 'err';
      return { ok: false, error: autoLastStatus };
    } finally {
      isAutoScanning = false;
      render();
    }
  }

  function startAutoLoop() {
    if (autoTimerHandle) clearInterval(autoTimerHandle);
    autoTimerHandle = setInterval(() => {
      const cfg = getAutoCfg();
      if (!cfg.enabled || isAutoScanning) return;
      const intervalMs = cfg.intervalMin * 60 * 1000;
      if ((Date.now() - autoLastScanAt) < intervalMs) return;
      if (document.hidden) return;
      runAutoScanOnce(false);
    }, 30000);
  }

  // =========================================================================
  // UI RENDER & EVENTS
  // =========================================================================
  function getBiasClass(bias) {
    if (bias === 'BUY' || bias === 'LEAN_BUY') return 'up';
    if (bias === 'SELL' || bias === 'LEAN_SELL') return 'dn';
    return 'flat';
  }

  function render() {
    const root = document.getElementById('aiAnalyzerCard');
    if (!root) return;

    const savedKey = getSavedKey();
    const savedModel = getSavedModel();
    const hasKey = Boolean(savedKey);
    const snap = getSnapshot();
    const symLbl = snap?.label || snap?.symbol || '—';
    const pxStr = snap?.price != null ? fmtNum(snap.price, snap.dec ?? 2) : '—';

    const local = lastLocalResult;
    const tone = local ? getBiasClass(local.bias) : 'flat';

    root.innerHTML = `
      <div class="ai-hd">
        <div>
          <div class="ai-title">🤖 Trợ Lý AI Tổng Hợp Tín Hiệu</div>
          <div class="ai-sub">${esc(symLbl)} · Giá ${esc(pxStr)} · ${hasKey ? 'Gemini sẵn sàng' : 'Chế độ Nội bộ (0đ)'}</div>
        </div>
        <button type="button" class="ai-icon-btn" id="aiBtnToggleSettings" title="Cài đặt Gemini API">⚙️ ${hasKey ? 'Key ✓' : 'Key'}</button>
      </div>

      ${settingsOpen ? `
      <div class="ai-settings">
        <div class="ai-set-note">🔒 API Key chỉ lưu cục bộ trong <code>localStorage</code> trình duyệt của bạn, không gửi lên GitHub.</div>
        <div class="ai-row">
          <input type="password" id="aiInputKey" class="ai-input" placeholder="Dán Gemini API key (AIza...)" value="${esc(savedKey)}" autocomplete="off" />
          <button type="button" class="ai-btn-mini" id="aiBtnEye">👁</button>
        </div>
        <div class="ai-row">
          <select id="aiSelectModel" class="ai-select">
            ${MODELS.map(m => `<option value="${esc(m.id)}" ${m.id === savedModel ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
          </select>
        </div>
        <div class="ai-row-actions">
          <button type="button" class="ai-btn-mini primary" id="aiBtnSaveKey">Lưu cài đặt</button>
          <button type="button" class="ai-btn-mini danger" id="aiBtnClearKey">Xoá Key</button>
          <button type="button" class="ai-btn-mini" id="aiBtnCopyJson">📋 Copy JSON</button>
        </div>
      </div>
      ` : ''}

      <div class="ai-actions">
        <button type="button" class="ai-btn ai-btn-local ${activeTab === 'local' ? 'active' : ''}" id="aiBtnRunLocal">⚡ Phân tích nhanh (0đ)</button>
        <button type="button" class="ai-btn ai-btn-gemini ${activeTab === 'gemini' ? 'active' : ''}" id="aiBtnRunGemini" ${isLoadingGemini ? 'disabled' : ''}>
          ${isLoadingGemini ? '⏳ Đang hỏi Gemini…' : '✨ Phân tích Gemini AI'}
        </button>
      </div>

      ${(() => {
        const ac = getAutoCfg();
        const sigCount = getAiAutoSignals(snap?.symbol).length;
        const lastTimeStr = autoLastScanAt ? new Date(autoLastScanAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'Chưa quét';
        const srcBadge = autoLastSource === 'bridge' ? 'Render Bridge' : (autoLastSource === 'browser' ? 'Trình duyệt' : (getBridgeHttpBase() ? 'Bridge/Web' : 'Web'));
        return `
        <div class="ai-auto-box ${ac.enabled ? 'on' : ''}">
          <div class="ai-auto-hd">
            <label class="ai-auto-toggle">
              <input type="checkbox" id="aiAutoEnabled" ${ac.enabled ? 'checked' : ''} />
              <span><b>🤖 Tự động quét AI (Gemini)</b></span>
            </label>
            <span class="ai-auto-pill">${sigCount} lệnh · ${esc(srcBadge)}</span>
          </div>
          <div class="ai-auto-controls">
            <select id="aiAutoInterval" class="ai-auto-sel" title="Chu kỳ quét">
              ${[3, 5, 15, 30].map(m => `<option value="${m}" ${ac.intervalMin === m ? 'selected' : ''}>Mỗi ${m}p</option>`).join('')}
            </select>
            <select id="aiAutoMinConf" class="ai-auto-sel" title="Ngưỡng tin cậy tối thiểu">
              ${[60, 70, 80].map(c => `<option value="${c}" ${ac.minConfidence === c ? 'selected' : ''}>≥ ${c}%</option>`).join('')}
            </select>
            <button type="button" class="ai-btn-mini primary" id="aiBtnAutoScanNow" ${isAutoScanning ? 'disabled' : ''}>
              ${isAutoScanning ? '⏳ Đang quét…' : 'Quét & thêm'}
            </button>
          </div>
          <div class="ai-auto-status ${esc(autoLastTone)}">
            ${autoLastStatus ? esc(autoLastStatus) : `Tự động thêm setup đạt chuẩn vào tab <b>🤖 AI Auto</b> &amp; <b>Intraday</b> (Lần cuối: ${esc(lastTimeStr)})`}
          </div>
        </div>`;
      })()}

      <div class="ai-tabs">
        <button type="button" class="ai-tab ${activeTab === 'local' ? 'active' : ''}" id="aiTabLocal">Nội bộ (Rule-based)</button>
        <button type="button" class="ai-tab ${activeTab === 'gemini' ? 'active' : ''}" id="aiTabGemini">Gemini AI</button>
      </div>

      ${activeTab === 'local' ? (local ? `
      <div class="ai-body">
        <div class="ai-verdict-row ${tone}">
          <span class="ai-verdict-lbl">${esc(local.biasLbl)}</span>
          <span class="ai-score-pill">${local.score}/100</span>
        </div>
        <div class="ai-meter"><div class="ai-meter-fill ${tone}" style="width:${local.score}%"></div></div>
        <div class="ai-meta-pts">Lực Tăng: <b>${local.bullPts}</b> · Lực Giảm: <b>${local.bearPts}</b></div>

        ${local.levels ? `
        <div class="ai-lv-grid">
          <div class="ai-lv"><span>${esc(local.levels.side)}</span><b>${esc(local.levels.entry)}</b></div>
          <div class="ai-lv"><span>SL</span><b>${esc(local.levels.sl)}</b></div>
          <div class="ai-lv"><span>TP1</span><b>${esc(local.levels.tp1 || '—')}</b></div>
          <div class="ai-lv"><span>TP2</span><b>${esc(local.levels.tp2 || '—')}</b></div>
        </div>
        ` : ''}

        ${local.indicatorSummary ? `
        <div class="ai-ind-bar">
          <span>📊 Chỉ báo (4 khung): <b class="${local.indicatorSummary.verdict === 'bull' ? 'up' : (local.indicatorSummary.verdict === 'bear' ? 'dn' : '')}">${esc(local.indicatorSummary.verdictLbl)}</b></span>
          <span><b>${local.indicatorSummary.totalBull}▲</b> / <b>${local.indicatorSummary.totalBear}▼</b> / ${local.indicatorSummary.totalNeut}–</span>
        </div>` : ''}

        ${local.macroSummary ? `
        <div class="ai-macro-bar">
          <span>🌍 <b>DXY ${fmtNum(local.macroSummary.dxy, 2)}</b> · CPI ${fmtNum(local.macroSummary.cpi, 1)}% · PCE ${fmtNum(local.macroSummary.corePce, 1)}%</span>
          <b class="${local.macroSummary.score >= 15 ? 'up' : (local.macroSummary.score <= -15 ? 'dn' : '')}">${local.macroSummary.score >= 0 ? '+' : ''}${local.macroSummary.score}</b>
        </div>` : ''}

        ${(local.fibReversalScan && local.fibReversalScan.length) ? `
        <div class="ai-fib-scan">
          <div class="ai-fib-scan-hd"><span>🕯 Soi giá · Nến đảo chiều tại Fibo Retracement</span><span>${local.fibReversalScan.length} tín hiệu</span></div>
          ${local.fibReversalScan.map(rv => `
            <div class="ai-fib-scan-item">
              <span class="ai-fib-pill ${rv.dir === 'bull' ? 'bull' : 'bear'}">${rv.dir === 'bull' ? 'BUY ▲' : 'SELL ▼'}</span>
              ${rv.isOte ? '<span class="ai-fib-pill ote">OTE</span>' : ''}
              <b>${esc(rv.candleTf)} · ${esc(rv.pattern)}</b> tại <b>Fib ${esc(rv.fibLbl)}</b> (${esc(rv.htfLbl)}: <b>${fmtNum(rv.fibPrice, snap?.dec ?? 2)}</b>)<br>
              <small style="opacity:.85">${esc(rv.reaction)} · Cách ${rv.barsAgo} nến · Độ tin cậy: <b>${esc(rv.grade)}</b></small>
            </div>
          `).join('')}
        </div>` : ((local.touchingFibLevels && local.touchingFibLevels.length) ? `
        <div class="ai-fib-scan">
          <div class="ai-fib-scan-hd"><span>🕯 Soi giá vùng Fibo Retracement</span><span>Chờ nến</span></div>
          ${local.touchingFibLevels.map(t => `<div class="ai-fib-scan-item">Đang chạm <b>Fib ${esc(t.fibLbl)}</b> (${esc(t.htfLbl)}: <b>${fmtNum(t.price, snap?.dec ?? 2)}</b> · ${esc(t.role)}) — <i>chưa có nến đảo chiều xác nhận</i>.</div>`).join('')}
        </div>` : '')}

        ${local.agreements.length ? `
        <div class="ai-sec">
          <div class="ai-sec-hd ok">✅ Điểm đồng thuận</div>
          <ul class="ai-list">${local.agreements.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        </div>` : ''}

        ${local.conflicts.length ? `
        <div class="ai-sec">
          <div class="ai-sec-hd warn">⚠️ Mâu thuẫn / Cảnh báo</div>
          <ul class="ai-list">${local.conflicts.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        </div>` : ''}

        <div class="ai-sec">
          <div class="ai-sec-hd">🎯 Kế hoạch hành động</div>
          <ul class="ai-list">${local.plan.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        </div>
      </div>
      ` : `<div class="ai-empty">Bấm <b>⚡ Phân tích nhanh (0đ)</b> để tổng hợp chỉ báo đa khung, Pivot D1–MN, Fibo, SMC cùng dữ liệu Lạm phát Mỹ &amp; chỉ số DXY tức thì.</div>`) : ''}

      ${activeTab === 'gemini' ? `
      <div class="ai-body">
        ${isLoadingGemini ? `<div class="ai-empty">⏳ Gemini đang đọc tín hiệu đa khung, Fibo, dữ liệu Lạm phát &amp; chỉ số DXY…</div>` : ''}
        ${!isLoadingGemini && lastError ? `<div class="ai-err">❌ ${esc(lastError)}</div>` : ''}
        ${!isLoadingGemini && !lastError && lastGeminiText ? `
          <div class="ai-gemini-meta">${esc(lastGeminiMeta)}</div>
          <div class="ai-md">${renderSimpleMarkdown(lastGeminiText)}</div>
        ` : ''}
        ${!isLoadingGemini && !lastError && !lastGeminiText ? `
          <div class="ai-empty">${hasKey
            ? 'Bấm <b>✨ Phân tích Gemini AI</b> để gửi snapshot tín hiệu hiện tại cho Gemini tổng hợp.'
            : 'Chưa có Gemini API Key. Bấm <b>⚙️ Key</b> ở góc trên để dán key (chỉ lưu trên máy bạn) hoặc dùng <b>⚡ Phân tích nhanh (0đ)</b>.'}</div>
        ` : ''}
      </div>
      ` : ''}
    `;

    bindEvents();
  }

  function bindEvents() {
    document.getElementById('aiBtnToggleSettings')?.addEventListener('click', () => {
      settingsOpen = !settingsOpen;
      render();
    });

    document.getElementById('aiBtnEye')?.addEventListener('click', () => {
      const inp = document.getElementById('aiInputKey');
      if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
    });

    document.getElementById('aiBtnSaveKey')?.addEventListener('click', () => {
      const k = document.getElementById('aiInputKey')?.value || '';
      const m = document.getElementById('aiSelectModel')?.value || DEFAULT_MODEL;
      saveKey(k);
      saveModel(m);
      settingsOpen = false;
      toast(k.trim() ? 'Đã lưu Gemini API Key trên máy bạn' : 'Đã lưu lựa chọn model');
      render();
    });

    document.getElementById('aiBtnClearKey')?.addEventListener('click', () => {
      saveKey('');
      lastGeminiText = '';
      lastError = '';
      toast('Đã xoá Gemini API Key khỏi trình duyệt');
      render();
    });

    document.getElementById('aiBtnCopyJson')?.addEventListener('click', async () => {
      const snap = getSnapshot();
      if (!snap) { toast('Chưa có dữ liệu snapshot'); return; }
      const txt = JSON.stringify(snap, null, 2);
      try {
        await navigator.clipboard.writeText(txt);
        toast('Đã copy JSON snapshot tín hiệu');
      } catch (_) {
        const ta = document.createElement('textarea');
        ta.value = txt;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); toast('Đã copy JSON snapshot tín hiệu'); } catch (__) {}
        ta.remove();
      }
    });

    document.getElementById('aiTabLocal')?.addEventListener('click', () => {
      activeTab = 'local';
      render();
    });

    document.getElementById('aiTabGemini')?.addEventListener('click', () => {
      activeTab = 'gemini';
      render();
    });

    document.getElementById('aiBtnRunLocal')?.addEventListener('click', () => {
      activeTab = 'local';
      lastLocalResult = runLocalRuleAi(getSnapshot());
      render();
    });

    document.getElementById('aiBtnRunGemini')?.addEventListener('click', async () => {
      const key = getSavedKey();
      if (!key) {
        activeTab = 'gemini';
        settingsOpen = true;
        lastError = 'Bạn chưa nhập Gemini API Key. Hãy dán key vào ô cài đặt ở trên rồi bấm Lưu.';
        render();
        return;
      }
      const snap = getSnapshot();
      if (!snap) {
        activeTab = 'gemini';
        lastError = 'Chưa lấy được dữ liệu biểu đồ. Hãy bấm "Quét toàn bộ dữ liệu" trước.';
        render();
        return;
      }
      const model = getSavedModel();
      activeTab = 'gemini';
      isLoadingGemini = true;
      lastError = '';
      render();

      try {
        const reply = await askGeminiAi(snap, key, model);
        lastGeminiText = reply;
        lastGeminiMeta = `${model} · ${snap.label} (${snap.activeTfLbl}) · ${snap.timestampUtc7}`;
      } catch (err) {
        lastError = err?.message || 'Không gọi được Gemini API. Kiểm tra lại Key hoặc kết nối mạng.';
      } finally {
        isLoadingGemini = false;
        render();
      }
    });

    document.getElementById('aiAutoEnabled')?.addEventListener('change', (e) => {
      const cfg = getAutoCfg();
      cfg.enabled = Boolean(e.target.checked);
      saveAutoCfg(cfg);
      if (cfg.enabled) {
        toast(`Đã bật tự động quét AI mỗi ${cfg.intervalMin} phút`);
        autoLastScanAt = 0;
        runAutoScanOnce(false);
      } else {
        toast('Đã tắt tự động quét AI');
        render();
      }
    });

    document.getElementById('aiAutoInterval')?.addEventListener('change', (e) => {
      const cfg = getAutoCfg();
      cfg.intervalMin = Number(e.target.value) || 5;
      saveAutoCfg(cfg);
      toast(`Chu kỳ quét AI: mỗi ${cfg.intervalMin} phút`);
      render();
    });

    document.getElementById('aiAutoMinConf')?.addEventListener('change', (e) => {
      const cfg = getAutoCfg();
      cfg.minConfidence = Number(e.target.value) || 70;
      saveAutoCfg(cfg);
      toast(`Ngưỡng tin cậy AI: ≥ ${cfg.minConfidence}%`);
      render();
    });

    document.getElementById('aiBtnAutoScanNow')?.addEventListener('click', () => {
      runAutoScanOnce(true);
    });
  }

  function init() {
    if (!document.getElementById('aiAnalyzerCard')) return;
    render();
    // Auto-run lightweight local rule summary once data warms up
    startAutoLoop();
    setTimeout(() => {
      const snap = getSnapshot();
      if (snap && snap.price != null && !lastLocalResult) {
        lastLocalResult = runLocalRuleAi(snap);
        render();
      }
    }, 1800);
  }

  window.XAUPRO_AI_AUTO = {
    getSignals: getAiAutoSignals,
    scanNow: (force = true) => runAutoScanOnce(force),
    clearSignals: (sym) => clearAiAutoSignals(sym),
    addSignalFromServer: (sig) => upsertAiSignal(sig, true),
    syncSignalsFromServer: (sym, signals) => syncSignalsFromServer(sym, signals),
    getConfig: getAutoCfg
  };

  window.XAUPRO_AI_UI = {
    refreshLocal: () => {
      lastLocalResult = runLocalRuleAi(getSnapshot());
      render();
    },
    render
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
