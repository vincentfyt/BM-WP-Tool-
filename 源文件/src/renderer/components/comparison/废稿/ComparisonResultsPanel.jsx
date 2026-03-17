import React, { useState, useMemo } from 'react';
import ComparisonResults from './ComparisonResults';
import CompanyWorldMap from './CompanyWorldMap';

/**
 * 多年对比结果面板 - 带 Tab 切换
 * PwC 风格 - 集成 Leaflet 地图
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
  const { stabilityAnalysis, summary, companyChanges } = results;
  const [highlightCountries, setHighlightCountries] = useState([]);

  // 计算国家分布
  const countryStats = useMemo(() => {
    const countryMap = {};
    const allCompanies = [
      ...(stabilityAnalysis?.coreCompanies || []),
      ...(stabilityAnalysis?.frequentCompanies || []),
      ...(stabilityAnalysis?.volatileCompanies || [])
    ];

    allCompanies.forEach(company => {
      const country = company.country || 'Unknown';
      if (!countryMap[country]) {
        countryMap[country] = { count: 0, companies: [] };
      }
      countryMap[country].count++;
      countryMap[country].companies.push(company.name);
    });

    return Object.entries(countryMap)
      .map(([country, data]) => ({ country, ...data }))
      .sort((a, b) => b.count - a.count);
  }, [stabilityAnalysis]);

  const totalCompanies = countryStats.reduce((sum, c) => sum + c.count, 0);

  // 年度流动数据
  const flowData = useMemo(() => {
    if (!companyChanges || !Array.isArray(companyChanges)) return [];
    return companyChanges.map(change => ({
      year: change.year,
      previousYear: change.previousYear,
      added: change.added?.length || 0,
      removed: change.removed?.length || 0,
      retained: change.retainedCount || 0
    }));
  }, [companyChanges]);

  const toFiscalYear = (year) => {
    const y = parseInt(year);
    if (isNaN(y)) return '?';
    return `FY${String(y + 1).slice(-2)}`;
  };

  // 点击国家时高亮
  const handleCountryClick = (country, data) => {
    setHighlightCountries(prev => 
      prev.includes(country) 
        ? prev.filter(c => c !== country)
        : [...prev, country]
    );
  };

  return (
    <div className="visualization-view">
      {/* 快速统计卡片 */}
      <div className="viz-section">
        <h3 className="section-title">📊 快速统计</h3>
        <div className="viz-summary-cards">
          <div className="viz-card">
            <span className="viz-card-icon">📅</span>
            <div className="viz-card-content">
              <span className="viz-card-value">{summary?.totalYears || '-'}</span>
              <span className="viz-card-label">对比年数</span>
            </div>
          </div>
          <div className="viz-card highlight-gold">
            <span className="viz-card-icon">🏆</span>
            <div className="viz-card-content">
              <span className="viz-card-value">{stabilityAnalysis?.coreCompanies?.length || 0}</span>
              <span className="viz-card-label">核心公司</span>
              <span className="viz-card-sub">连续入选所有年度</span>
            </div>
          </div>
          <div className="viz-card highlight-green">
            <span className="viz-card-icon">🏢</span>
            <div className="viz-card-content">
              <span className="viz-card-value">{summary?.latestCompanyCount || '-'}</span>
              <span className="viz-card-label">最新公司数</span>
            </div>
          </div>
          <div className="viz-card highlight-orange">
            <span className="viz-card-icon">📈</span>
            <div className="viz-card-content">
              <span className="viz-card-value">{stabilityAnalysis?.coreRate || '-'}</span>
              <span className="viz-card-label">核心公司率</span>
            </div>
          </div>
        </div>
      </div>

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

      {/* 🌍 世界地图 - 使用 CompanyWorldMap 组件 */}
      <div className="viz-section">
        <CompanyWorldMap 
          results={results}
          onCountryClick={handleCountryClick}
          highlightCountries={highlightCountries}
        />
      </div>

      {/* 年度公司流动 */}
      {flowData.length > 0 && (
        <div className="viz-section">
          <h3 className="section-title">🔄 年度公司流动</h3>
          <div className="flow-timeline">
            {flowData.map((item, index) => (
              <div key={index} className="flow-item">
                <div className="flow-year-badge">
                  {toFiscalYear(item.previousYear)} → {toFiscalYear(item.year)}
                </div>
                <div className="flow-stats">
                  <span className="flow-stat added">
                    <span className="stat-num">+{item.added}</span>
                    <span className="stat-text">新增</span>
                  </span>
                  <span className="flow-stat removed">
                    <span className="stat-num">-{item.removed}</span>
                    <span className="stat-text">剔除</span>
                  </span>
                  <span className="flow-stat retained">
                    <span className="stat-num">{item.retained}</span>
                    <span className="stat-text">保留</span>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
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