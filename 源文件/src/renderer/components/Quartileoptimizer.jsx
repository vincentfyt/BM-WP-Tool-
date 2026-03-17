import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';

// ─────────────────────────────────────────────────────────
// Math utilities
// ─────────────────────────────────────────────────────────

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return lo === hi ? sorted[lo] : sorted[lo] * (1 - (i % 1)) + sorted[hi] * (i % 1);
}

function calcQ(vals) {
  const sorted = vals.filter(v => v != null && !isNaN(v)).sort((a, b) => a - b);
  if (!sorted.length) return { q1: null, median: null, q3: null, n: 0, _vals: [] };
  return {
    q1:     percentile(sorted, 0.25),
    median: percentile(sorted, 0.50),
    q3:     percentile(sorted, 0.75),
    n:      sorted.length,
    _vals:  sorted,
  };
}

function getWtd(c) {
  const v = c['Wtd. Avg.'];
  if (v == null || v === '') return null;
  const n = Number(v);
  return isNaN(n) ? null : n;
}

function fmt(val, ind) {
  if (val == null || isNaN(val)) return '—';
  if (ind === 'BR') return val.toFixed(2);
  return (Math.abs(val) < 2 ? (val * 100).toFixed(2) : val.toFixed(2)) + '%';
}

function parseInput(s) {
  if (!s || !s.trim()) return null;
  const n = parseFloat(s.replace('%', ''));
  if (isNaN(n)) return null;
  return Math.abs(n) > 2 ? n / 100 : n;
}

function getId(c) {
  return String(c['#'] ?? c['Company Name'] ?? '');
}

// ─────────────────────────────────────────────────────────
// Range bar
// ─────────────────────────────────────────────────────────

function RangeBar({ value, tMin, tMax }) {
  if (value == null || tMin == null || tMax == null) return null;
  const span   = tMax - tMin || 0.001;
  const margin = span * 0.6;
  const dMin   = tMin - margin;
  const dMax   = tMax + margin;
  const range  = dMax - dMin || 1;
  const zoneLeft  = ((tMin - dMin) / range) * 100;
  const zoneWidth = (span / range) * 100;
  const dotPos    = Math.max(1, Math.min(99, ((value - dMin) / range) * 100));
  const inZone    = value >= tMin && value <= tMax;

  return (
    <div className="rbar-wrap">
      <div className="rbar-track">
        <div className="rbar-zone" style={{ left: `${zoneLeft}%`, width: `${zoneWidth}%` }} />
        <div className={`rbar-dot ${inZone ? 'in' : 'out'}`} style={{ left: `${dotPos}%` }} />
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────
// Target range input row
// ─────────────────────────────────────────────────────────

function TargetRow({ label, color, minVal, maxVal, onMinChange, onMaxChange, phMin, phMax }) {
  return (
    <div className="tgt-row">
      <span className="tgt-row-label" style={{ color }}>{label}</span>
      <div className="tgt-row-inputs">
        <input
          className="tgt-inp"
          placeholder={phMin}
          value={minVal}
          onChange={e => onMinChange(e.target.value)}
        />
        <span className="tgt-row-dash">—</span>
        <input
          className="tgt-inp"
          placeholder={phMax}
          value={maxVal}
          onChange={e => onMaxChange(e.target.value)}
        />
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────
// Optimizer engine
// ─────────────────────────────────────────────────────────

function runOptimizer({ companies, mustKeepIds, tQ1, tMedian, tQ3, minCount, maxResults = 30 }) {
  const locked = companies.filter(c => mustKeepIds.has(getId(c)));
  const free   = companies.filter(c => !mustKeepIds.has(getId(c)));
  const freeN  = free.length;

  const score = (q) => {
    const vals = q._vals;
    if (!vals || vals.length < 2) return Infinity;
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    return vals.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / vals.length;
  };

  const check = (q) => {
    if (q.q1 == null) return false;
    if (tQ1.min     != null && q.q1     < tQ1.min)     return false;
    if (tQ1.max     != null && q.q1     > tQ1.max)     return false;
    if (tMedian.min != null && q.median < tMedian.min) return false;
    if (tMedian.max != null && q.median > tMedian.max) return false;
    if (tQ3.min     != null && q.q3     < tQ3.min)     return false;
    if (tQ3.max     != null && q.q3     > tQ3.max)     return false;
    return true;
  };

  const results = [];

  if (freeN <= 20) {
    const total      = 1 << freeN;
    const lockedVals = locked.map(getWtd).filter(v => v != null);
    for (let mask = 0; mask < total; mask++) {
      const subset = lockedVals.slice();
      const picked = [];
      for (let i = 0; i < freeN; i++) {
        if (mask & (1 << i)) {
          const v = getWtd(free[i]);
          if (v != null) subset.push(v);
          picked.push(free[i]);
        }
      }
      if (locked.length + picked.length < minCount) continue;
      const q = calcQ(subset);
      if (!check(q)) continue;
      results.push({ members: [...locked, ...picked], q, score: score(q) });
    }
    results.sort((a, b) => a.score - b.score);
  } else {
    let current = [...locked, ...free];
    for (let iter = 0; iter < freeN; iter++) {
      const vals = current.map(getWtd).filter(v => v != null);
      const q = calcQ(vals);
      if (current.length >= minCount && check(q)) {
        results.push({ members: [...current], q, score: score(q) });
      }
      if (current.length <= minCount) break;
      let bestIdx = -1, bestScore = Infinity;
      for (let i = 0; i < current.length; i++) {
        if (mustKeepIds.has(getId(current[i]))) continue;
        const testVals = current.filter((_, j) => j !== i).map(getWtd).filter(v => v != null);
        if (current.length - 1 < minCount) continue;
        const tq = calcQ(testVals);
        const s  = score(tq);
        if (s < bestScore) { bestScore = s; bestIdx = i; }
      }
      if (bestIdx === -1) break;
      current = current.filter((_, i) => i !== bestIdx);
    }
    results.sort((a, b) => a.score - b.score);
  }

  return results.slice(0, maxResults);
}

// ─────────────────────────────────────────────────────────
// Main component
// ─────────────────────────────────────────────────────────

export default function QuartileOptimizer({ companies = [], indicator = '' }) {
  const [mode, setMode] = useState('calc');

  // ── Target range state (optimizer only) ──
  const [tQ1Min,  setTQ1Min]  = useState('');
  const [tQ1Max,  setTQ1Max]  = useState('');
  const [tMedMin, setTMedMin] = useState('');
  const [tMedMax, setTMedMax] = useState('');
  const [tQ3Min,  setTQ3Min]  = useState('');
  const [tQ3Max,  setTQ3Max]  = useState('');

  const parsedTarget = useMemo(() => ({
    q1:     { min: parseInput(tQ1Min),  max: parseInput(tQ1Max)  },
    median: { min: parseInput(tMedMin), max: parseInput(tMedMax) },
    q3:     { min: parseInput(tQ3Min),  max: parseInput(tQ3Max)  },
  }), [tQ1Min, tQ1Max, tMedMin, tMedMax, tQ3Min, tQ3Max]);

  const hasTarget =
    Object.values(parsedTarget.q1).some(v => v != null)     ||
    Object.values(parsedTarget.median).some(v => v != null) ||
    Object.values(parsedTarget.q3).some(v => v != null);

  const clearTargets = () => {
    setTQ1Min(''); setTQ1Max('');
    setTMedMin(''); setTMedMax('');
    setTQ3Min(''); setTQ3Max('');
  };

  // ── Mode 1: Calculator ──
  const allIds = useMemo(() => new Set(companies.map(getId)), [companies]);
  const [selectedIds, setSelectedIds] = useState(() => new Set(companies.map(getId)));

  useEffect(() => {
    setSelectedIds(new Set(companies.map(getId)));
  }, [companies]);

  const prevQRef   = useRef(null);
  const [deltaQ, setDeltaQ] = useState(null);
  const deltaTimer = useRef(null);

  const currentQ = useMemo(() => {
    const vals = companies
      .filter(c => selectedIds.has(getId(c)))
      .map(getWtd).filter(v => v != null);
    return calcQ(vals);
  }, [companies, selectedIds]);

  useEffect(() => {
    if (!prevQRef.current) { prevQRef.current = currentQ; return; }
    const prev = prevQRef.current;
    if (prev.q1 == null && currentQ.q1 == null) return;
    setDeltaQ({
      q1:     (currentQ.q1     != null && prev.q1     != null) ? currentQ.q1     - prev.q1     : null,
      median: (currentQ.median != null && prev.median != null) ? currentQ.median - prev.median : null,
      q3:     (currentQ.q3     != null && prev.q3     != null) ? currentQ.q3     - prev.q3     : null,
    });
    prevQRef.current = currentQ;
    clearTimeout(deltaTimer.current);
    deltaTimer.current = setTimeout(() => setDeltaQ(null), 2200);
  }, [currentQ]);

  const handleToggle = useCallback((id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  const removeImpact = useMemo(() => {
    const map = {};
    for (const c of companies) {
      const id = getId(c);
      if (!selectedIds.has(id)) { map[id] = null; continue; }
      const vals = companies
        .filter(cc => selectedIds.has(getId(cc)) && getId(cc) !== id)
        .map(getWtd).filter(v => v != null);
      if (vals.length < 2) { map[id] = null; continue; }
      const q = calcQ(vals);
      map[id] = {
        q1:     q.q1     - currentQ.q1,
        q3:     q.q3     - currentQ.q3,
        median: q.median - currentQ.median,
      };
    }
    return map;
  }, [companies, selectedIds, currentQ]);

  const sortedCompanies = useMemo(() =>
    [...companies].sort((a, b) => (Number(a['#']) || 0) - (Number(b['#']) || 0)),
    [companies]
  );

  // ── Mode 2: Optimizer ──
  const [mustKeepIds,   setMustKeepIds]   = useState(new Set());
  const [minCount,      setMinCount]      = useState(8);
  const [optResults,    setOptResults]    = useState(null);
  const [isRunning,     setIsRunning]     = useState(false);
  const [showScoreInfo, setShowScoreInfo] = useState(false);

  const toggleMustKeep = (id) => setMustKeepIds(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const handleRunOpt = () => {
    setIsRunning(true);
    setOptResults(null);
    setTimeout(() => {
      const res = runOptimizer({
        companies,
        mustKeepIds,
        tQ1:     parsedTarget.q1,
        tMedian: parsedTarget.median,
        tQ3:     parsedTarget.q3,
        minCount: Math.max(1, Number(minCount) || 1),
      });
      setOptResults(res);
      setIsRunning(false);
    }, 16);
  };

  const loadResult = (r) => {
    const ids = new Set(r.members.map(getId));
    prevQRef.current = null;
    setDeltaQ(null);
    setSelectedIds(ids);
    setMode('calc');
  };

  // Q card definitions — calculator mode, no target range logic
  const qCardDefs = [
    { key: 'q1',     label: 'Q1',     val: currentQ.q1,     dv: deltaQ?.q1     },
    { key: 'median', label: 'Median', val: currentQ.median, dv: deltaQ?.median },
    { key: 'q3',     label: 'Q3',     val: currentQ.q3,     dv: deltaQ?.q3     },
  ];

  // ─────────────────────────
  // Render
  // ─────────────────────────

  return (
    <div className="opt-wrap">

      {/* ── Top bar ── */}
      <div className="opt-topbar">
        <div className="opt-title">
          <span className="opt-title-icon">🔧</span>
          <span>四分位优化器</span>
          <span className="opt-sel-badge">{selectedIds.size} / {companies.length} 家</span>
        </div>
        <div className="opt-tabs">
          <button className={`opt-tab ${mode === 'calc' ? 'active' : ''}`} onClick={() => setMode('calc')}>
            📊 计算器
          </button>
          <button className={`opt-tab ${mode === 'opt' ? 'active' : ''}`} onClick={() => setMode('opt')}>
            🎯 优化器
          </button>
        </div>
      </div>

      {/* ════════════ MODE 1: Calculator ════════════ */}
      {mode === 'calc' && (
        <div className="calc-body">

          {/* Q cards — pure display, no target range */}
          <div className="q-cards">
            {qCardDefs.map(({ key, label, val, dv }) => (
              <div key={key} className="q-card">
                <div className="q-card-lbl">{label}</div>
                <div className="q-card-val-row">
                  <span className="q-card-val ok">
                    {fmt(val, indicator)}
                  </span>
                  {dv != null && Math.abs(dv) > 1e-9 && (
                    <span className={`q-delta ${dv > 0 ? 'q-delta-up' : 'q-delta-dn'}`}>
                      {dv > 0 ? '↑' : '↓'} {fmt(Math.abs(dv), indicator)}
                    </span>
                  )}
                </div>
              </div>
            ))}
            <div className="q-card q-card-n">
              <div className="q-card-lbl">样本数</div>
              <div className="q-card-val-row">
                <span className="q-card-val ok">{currentQ.n}</span>
              </div>
            </div>
          </div>

          {/* Controls */}
          <div className="calc-ctrl-row">
            <button className="calc-ctrl-btn" onClick={() => { prevQRef.current = null; setSelectedIds(new Set(allIds)); }}>全选</button>
            <button className="calc-ctrl-btn" onClick={() => setSelectedIds(new Set())}>清空</button>
            <button className="calc-ctrl-btn" onClick={() => { prevQRef.current = null; setDeltaQ(null); setSelectedIds(new Set(allIds)); }}>重置</button>
            <span className="calc-ctrl-hint">点击公司行切换选中 · 右侧为移除该公司后 ΔQ1 / ΔQ3</span>
          </div>

          {/* Company list */}
          <div className="chk-list">
            <div className="chk-list-header">
              <span className="chk-c-sel">✓</span>
              <span className="chk-c-name">公司</span>
              <span className="chk-c-val">Wtd.Avg</span>
              <span className="chk-c-impact">移除后 ΔQ1 / ΔQ3</span>
            </div>
            {sortedCompanies.map((c, i) => {
              const id      = getId(c);
              const checked = selectedIds.has(id);
              const wtd     = getWtd(c);
              const imp     = removeImpact[id];
              return (
                <div key={id + i} className={`chk-row ${checked ? 'chk-on' : 'chk-off'}`} onClick={() => handleToggle(id)}>
                  <span className="chk-c-sel">
                    <span className={`chk-box ${checked ? 'chk-box-on' : ''}`}>{checked ? '✓' : ''}</span>
                  </span>
                  <span className="chk-c-name">
                    <span className="chk-name-text">{c['Company Name']}</span>
                    {c['Country'] && <span className="chk-country">{c['Country']}</span>}
                  </span>
                  <span className="chk-c-val">{fmt(wtd, indicator)}</span>
                  <span className="chk-c-impact">
                    {checked && imp ? (
                      <span className="imp-pair">
                        <span className={`imp-v ${imp.q1 > 0.0001 ? 'imp-pos' : imp.q1 < -0.0001 ? 'imp-neg' : 'imp-zero'}`}>
                          {imp.q1 > 0.0001 ? '+' : ''}{fmt(imp.q1, indicator)}
                        </span>
                        <span className="imp-sep">/</span>
                        <span className={`imp-v ${imp.q3 > 0.0001 ? 'imp-pos' : imp.q3 < -0.0001 ? 'imp-neg' : 'imp-zero'}`}>
                          {imp.q3 > 0.0001 ? '+' : ''}{fmt(imp.q3, indicator)}
                        </span>
                      </span>
                    ) : (
                      <span className="imp-na">—</span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ════════════ MODE 2: Optimizer ════════════ */}
      {mode === 'opt' && (
        <div className="opt-body">

          {/* ── Target range panel — optimizer only ── */}
          <div className="tgt-panel">
            <div className="tgt-panel-header">
              <span className="tgt-panel-title">🎯 目标区间</span>
              <span className="tgt-panel-hint">百分比直接填数字，如 7.5，支持只填单侧</span>
              {hasTarget && (
                <button className="tgt-clear-btn" onClick={clearTargets}>✕ 清除全部</button>
              )}
            </div>
            <div className="tgt-panel-grid">
              <TargetRow
                label="Q1" color="#2563eb"
                minVal={tQ1Min} maxVal={tQ1Max}
                onMinChange={setTQ1Min} onMaxChange={setTQ1Max}
                phMin="下限 e.g. 7" phMax="上限 e.g. 9"
              />
              <TargetRow
                label="Median" color="#7c3aed"
                minVal={tMedMin} maxVal={tMedMax}
                onMinChange={setTMedMin} onMaxChange={setTMedMax}
                phMin="下限 e.g. 9" phMax="上限 e.g. 11"
              />
              <TargetRow
                label="Q3" color="#A32020"
                minVal={tQ3Min} maxVal={tQ3Max}
                onMinChange={setTQ3Min} onMaxChange={setTQ3Max}
                phMin="下限 e.g. 13" phMax="上限 e.g. 16"
              />
            </div>
          </div>

          <div className="opt-config-grid">
            <div className="opt-cfg-item">
              <label className="opt-cfg-label">最少公司数</label>
              <input
                type="number" min={1} max={companies.length}
                className="opt-ti opt-ti-sm"
                value={minCount}
                onChange={e => setMinCount(e.target.value)}
              />
            </div>
            <div className="opt-cfg-item opt-cfg-full">
              <label className="opt-cfg-label">必须保留（点击选中）</label>
              <div className="must-keep-wrap">
                {sortedCompanies.map((c, i) => {
                  const id   = getId(c);
                  const kept = mustKeepIds.has(id);
                  return (
                    <span key={id + i} className={`mk-tag ${kept ? 'mk-on' : ''}`} onClick={() => toggleMustKeep(id)}>
                      {kept ? '🔒 ' : ''}{c['Company Name']}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Score explanation */}
          <div className="score-info-block">
            <button className="score-info-toggle" onClick={() => setShowScoreInfo(v => !v)}>
              ℹ️ 排序原则说明 {showScoreInfo ? '▲' : '▼'}
            </button>
            {showScoreInfo && (
              <div className="score-info-body">
                <p>结果按<strong>方差从小到大</strong>排列——方差越小，说明所有可比公司的 Wtd. Avg. 越集中。</p>
                <p className="score-info-note">目标区间作为筛选条件，只有同时满足所有约束的组合才会出现在列表中。</p>
              </div>
            )}
          </div>

          <button className="opt-run-btn" onClick={handleRunOpt} disabled={isRunning}>
            {isRunning ? '⏳ 搜索中...' : '🚀 开始搜索最优组合'}
          </button>

          {optResults !== null && (
            <div className="opt-results-wrap">
              <div className="opt-results-hd">
                {optResults.length > 0
                  ? <>找到 <strong>{optResults.length}</strong> 个符合条件的组合 · 按综合得分从优到劣排列 · 点击任意行载入计算器</>
                  : <span className="opt-empty">没有找到符合条件的组合，请尝试放宽目标区间或降低最少公司数</span>
                }
              </div>
              {optResults.map((r, i) => (
                <div key={i} className="opt-res-row" onClick={() => loadResult(r)}>
                  <span className="opt-res-rank">#{i + 1}</span>
                  <span className="opt-res-n">{r.members.length} 家</span>
                  <span className="opt-res-q"><span className="opt-res-ql">Q1</span><strong>{fmt(r.q.q1, indicator)}</strong></span>
                  <span className="opt-res-q"><span className="opt-res-ql">Median</span><strong>{fmt(r.q.median, indicator)}</strong></span>
                  <span className="opt-res-q"><span className="opt-res-ql">Q3</span><strong>{fmt(r.q.q3, indicator)}</strong></span>
                  <span className="opt-res-iqr">IQR {fmt(r.q.q3 - r.q.q1, indicator)}</span>
                  <span className="opt-res-load">载入 →</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}