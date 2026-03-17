import React, { useState, useRef, useEffect } from 'react';

const STEPS = [
  { id: 1, name: '读取 Excel',  icon: '📖' },
  { id: 2, name: '转换数据',    icon: '🔄' },
  { id: 3, name: 'AI 生成报告', icon: '🤖' },
  { id: 4, name: '导出 Excel',  icon: '📊' },
  { id: 5, name: '保存报告',    icon: '💾' },
  { id: 6, name: '发送邮件',    icon: '📧' },
  { id: 7, name: '完成',        icon: '✅' },
];

function ProgressPanel({ progress, isProcessing }) {
  const [expanded, setExpanded] = useState(false);

  const currentStep = progress.length > 0 ? progress[progress.length - 1].step : 0;
  const hasError    = progress.some(p => p.step === -1);
  const isComplete  = currentStep === 7 && !hasError;
  const progressPct = Math.min(100, Math.round((Math.abs(currentStep) / STEPS.length) * 100));

  const getStepStatus = (id) => {
    if (hasError && id === Math.abs(currentStep)) return 'error';
    if (id < currentStep) return 'completed';
    if (id === currentStep) return 'current';
    return 'pending';
  };

  const currentStepObj = STEPS.find(s => s.id === Math.abs(currentStep));
  const latestMessage  = progress.length > 0 ? progress[progress.length - 1].message : null;

  // 没有任何活动时不渲染
  if (progress.length === 0 && !isProcessing) return null;

  return (
    <div className="progress-compact">
      {/* ── 主条：始终可见 ── */}
      <div className="progress-compact-bar-row">
        {/* 步骤点 */}
        <div className="progress-dots">
          {STEPS.map(s => {
            const st = getStepStatus(s.id);
            return (
              <div
                key={s.id}
                className={`progress-dot ${st}`}
                title={s.name}
              >
                {st === 'completed' ? '✓' : st === 'error' ? '✗' : s.id}
              </div>
            );
          })}
        </div>

        {/* 进度条 */}
        <div className="progress-bar-slim">
          <div
            className={`progress-bar-slim-fill ${hasError ? 'error' : isComplete ? 'success' : ''}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* 百分比 + 展开按钮 */}
        <span className="progress-pct">{progressPct}%</span>
        <button
          className="progress-expand-btn"
          onClick={() => setExpanded(v => !v)}
          title={expanded ? '收起详情' : '展开详情'}
        >
          {expanded ? '▲' : '▼'}
        </button>
      </div>

      {/* 当前状态文字 */}
      <div className="progress-status-line">
        {isComplete && <span className="status-ok">🎉 全部完成</span>}
        {hasError    && <span className="status-err">⚠️ 处理失败，请检查配置</span>}
        {isProcessing && !hasError && !isComplete && (
          <span className="status-running">
            <span className="blink-dot" /> {currentStepObj?.icon} {currentStepObj?.name}
            {latestMessage && <span className="status-msg"> — {latestMessage}</span>}
          </span>
        )}
      </div>

      {/* ── 展开的步骤详情 ── */}
      {expanded && (
        <div className="progress-detail-list">
          {STEPS.map(s => {
            const st  = getStepStatus(s.id);
            const msg = progress.filter(p => p.step === s.id).slice(-1)[0]?.message;
            return (
              <div key={s.id} className={`step-row ${st}`}>
                <span className="step-row-icon">
                  {st === 'completed' ? '✓' : st === 'error' ? '✗' : st === 'current' ? '⟳' : '·'}
                </span>
                <span className="step-row-name">{s.icon} {s.name}</span>
                {msg && st !== 'pending' && (
                  <span className="step-row-msg">{msg}</span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default ProgressPanel;