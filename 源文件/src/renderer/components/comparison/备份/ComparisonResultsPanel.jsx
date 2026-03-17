import React, { useState } from 'react';
import ComparisonResults from './ComparisonResults';
import KPIDashboard from './KPIDashboard';
import QuartileTrendChart from './QuartileTrendChart';
import CompanyFlowChart from './CompanyFlowChart';
// CSS 已在 App.jsx 中导入

/**
 * 多年对比结果面板 - 带 Tab 切换
 * PwC 风格 - KPI 仪表盘 + 可视化
 */
function ComparisonResultsPanel({ results }) {
  const [activeTab, setActiveTab] = useState('details');

  // 没有结果时显示空状态
  if (!results) {
    return (
      <div className="comparison-results empty">
        <div className="empty-state">
          <span className="empty-icon">🔄</span>
          <p>选择多个年度的文件后，点击"开始对比"查看结果</p>
        </div>
      </div>
    );
  }

  return (
    <div className="comparison-results-panel">
      {/* Tab 切换按钮 */}
      <div className="results-tabs">
        <button
          className={`results-tab ${activeTab === 'details' ? 'active' : ''}`}
          onClick={() => setActiveTab('details')}
        >
          📋 详情视图
        </button>
        <button
          className={`results-tab ${activeTab === 'visualization' ? 'active' : ''}`}
          onClick={() => setActiveTab('visualization')}
        >
          📊 可视化
        </button>
      </div>

      {/* Tab 内容 */}
      <div className="results-tab-content">
        {activeTab === 'details' && (
          <ComparisonResults results={results} />
        )}

        {activeTab === 'visualization' && (
          <VisualizationView results={results} />
        )}
      </div>
    </div>
  );
}

/**
 * 可视化视图
 */
function VisualizationView({ results }) {
  const { stabilityAnalysis } = results;

  // 计算总公司数
  const totalCompanies = (stabilityAnalysis?.coreCompanies?.length || 0) +
    (stabilityAnalysis?.frequentCompanies?.length || 0) +
    (stabilityAnalysis?.volatileCompanies?.length || 0);

  return (
    <div className="visualization-view">
      {/* KPI 环形进度条仪表盘 */}
      <KPIDashboard results={results} />

      {/* 公司稳定性分布 */}
      <div className="viz-section">
        <h3 className="section-title">🎯 公司稳定性分布</h3>
        <div className="stability-bars">
          <StabilityBar
            label="核心公司"
            count={stabilityAnalysis?.coreCompanies?.length || 0}
            total={totalCompanies}
            color="#f59e0b"
          />
          <StabilityBar
            label="频繁出现"
            count={stabilityAnalysis?.frequentCompanies?.length || 0}
            total={totalCompanies}
            color="#3b82f6"
          />
          <StabilityBar
            label="波动公司"
            count={stabilityAnalysis?.volatileCompanies?.length || 0}
            total={totalCompanies}
            color="#8b5cf6"
          />
        </div>
        <div className="stability-total">
          共 <strong>{totalCompanies}</strong> 家公司参与对比
        </div>
      </div>

      {/* Sankey 风格的公司流动图 */}
      <CompanyFlowChart results={results} />

      {/* 四分位数趋势图 */}
      <QuartileTrendChart results={results} />
    </div>
  );
}

/**
 * 稳定性条形图
 */
function StabilityBar({ label, count, total, color }) {
  const percent = total > 0 ? ((count / total) * 100).toFixed(1) : 0;

  return (
    <div className="stability-bar-row">
      <span className="bar-label">{label}</span>
      <div className="bar-track">
        <div
          className="bar-fill"
          style={{
            width: `${percent}%`,
            backgroundColor: color
          }}
        />
      </div>
      <span className="bar-value">{count} 家 ({percent}%)</span>
    </div>
  );
}

export default ComparisonResultsPanel;