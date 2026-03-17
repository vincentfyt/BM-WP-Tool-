import React from 'react';

/**
 * 模式切换组件
 * 单年分析 / 多年对比
 */
function ModeSelector({ mode, onModeChange, disabled }) {
  return (
    <div className="mode-selector">
      <button
        className={`mode-btn ${mode === 'single' ? 'active' : ''}`}
        onClick={() => onModeChange('single')}
        disabled={disabled}
      >
        <span className="mode-icon">📊</span>
        <span className="mode-label">单年分析</span>
      </button>
      <button
        className={`mode-btn ${mode === 'comparison' ? 'active' : ''}`}
        onClick={() => onModeChange('comparison')}
        disabled={disabled}
      >
        <span className="mode-icon">🔄</span>
        <span className="mode-label">多年对比</span>
      </button>
    </div>
  );
}

export default ModeSelector;