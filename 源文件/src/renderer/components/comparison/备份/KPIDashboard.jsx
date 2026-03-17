import React from 'react';

/**
 * 环形进度条 KPI 组件
 * PwC 风格 - 用于展示核心指标
 */

/**
 * 单个环形进度条
 */
function CircularProgress({ 
  value, 
  max = 100, 
  size = 120, 
  strokeWidth = 10,
  color = '#f59e0b',
  bgColor = 'rgba(255,255,255,0.1)',
  label,
  sublabel,
  format = 'percent' // 'percent' | 'number' | 'custom'
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const percent = Math.min(Math.max(value / max, 0), 1);
  const offset = circumference - percent * circumference;

  // 格式化显示值
  const displayValue = format === 'percent' 
    ? `${Math.round(percent * 100)}%`
    : format === 'number'
    ? value
    : value;

  return (
    <div className="circular-progress-item">
      <div className="circular-progress-ring" style={{ width: size, height: size }}>
        <svg width={size} height={size}>
          {/* 背景圆环 */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={bgColor}
            strokeWidth={strokeWidth}
          />
          {/* 进度圆环 */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{
              transform: 'rotate(-90deg)',
              transformOrigin: '50% 50%',
              transition: 'stroke-dashoffset 0.8s ease-out'
            }}
          />
        </svg>
        <div className="circular-progress-value">
          <span className="progress-number">{displayValue}</span>
        </div>
      </div>
      {label && <div className="circular-progress-label">{label}</div>}
      {sublabel && <div className="circular-progress-sublabel">{sublabel}</div>}
    </div>
  );
}

/**
 * KPI 仪表盘 - 多个环形进度条
 */
function KPIDashboard({ results }) {
  if (!results?.stabilityAnalysis) {
    return null;
  }

  const { stabilityAnalysis, summary, companyChanges } = results;

  // 计算各项指标
  const totalCompanies = (stabilityAnalysis.coreCompanies?.length || 0) +
    (stabilityAnalysis.frequentCompanies?.length || 0) +
    (stabilityAnalysis.volatileCompanies?.length || 0);

  const coreCount = stabilityAnalysis.coreCompanies?.length || 0;
  const coreRate = totalCompanies > 0 ? (coreCount / totalCompanies) * 100 : 0;

  // 计算平均留存率
  let avgRetentionRate = 0;
  if (companyChanges && companyChanges.length > 0) {
    const retentionRates = companyChanges.map(change => {
      const total = (change.retainedCount || 0) + (change.removed?.length || 0);
      return total > 0 ? (change.retainedCount / total) * 100 : 0;
    });
    avgRetentionRate = retentionRates.reduce((a, b) => a + b, 0) / retentionRates.length;
  }

  // 计算稳定公司率（核心 + 频繁）
  const stableCount = coreCount + (stabilityAnalysis.frequentCompanies?.length || 0);
  const stableRate = totalCompanies > 0 ? (stableCount / totalCompanies) * 100 : 0;

  // 计算年度一致性（所有年份都有数据的公司比例）
  const consistencyRate = coreRate; // 核心公司率即为完全一致的公司

  return (
    <div className="kpi-dashboard">
      <h3 className="section-title">
        <span className="title-icon">📊</span>
        核心指标
      </h3>
      
      <div className="kpi-grid">
        <CircularProgress
          value={coreRate}
          max={100}
          size={110}
          strokeWidth={10}
          color="#f59e0b"
          label="核心公司率"
          sublabel={`${coreCount} / ${totalCompanies} 家`}
        />
        
        <CircularProgress
          value={avgRetentionRate}
          max={100}
          size={110}
          strokeWidth={10}
          color="#10b981"
          label="平均留存率"
          sublabel="年均保留比例"
        />
        
        <CircularProgress
          value={stableRate}
          max={100}
          size={110}
          strokeWidth={10}
          color="#3b82f6"
          label="稳定公司率"
          sublabel="核心+频繁出现"
        />
        
        <CircularProgress
          value={summary?.totalYears || 0}
          max={5}
          size={110}
          strokeWidth={10}
          color="#8b5cf6"
          label="对比年数"
          sublabel={`最多支持 5 年`}
          format="number"
        />
      </div>

      {/* 补充说明 */}
      <div className="kpi-legend">
        <div className="kpi-legend-item">
          <span className="legend-dot" style={{ backgroundColor: '#f59e0b' }}></span>
          <span>核心公司：连续入选所有年度</span>
        </div>
        <div className="kpi-legend-item">
          <span className="legend-dot" style={{ backgroundColor: '#10b981' }}></span>
          <span>留存率：每年保留的公司比例</span>
        </div>
        <div className="kpi-legend-item">
          <span className="legend-dot" style={{ backgroundColor: '#3b82f6' }}></span>
          <span>稳定公司：出现 2 次及以上</span>
        </div>
      </div>
    </div>
  );
}

export { CircularProgress, KPIDashboard };
export default KPIDashboard;
