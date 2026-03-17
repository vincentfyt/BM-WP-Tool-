import React, { useState } from 'react';

/**
 * 多年对比结果展示面板
 * 
 * 注意：TP 报告的财年 = 数据年份 + 1
 * 例如：2023 年数据 → FY24 报告
 */
function ComparisonResults({ results }) {
  // 用于跟踪展开的公司详情
  const [expandedCompanies, setExpandedCompanies] = useState(new Set());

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

  const { 
    years, 
    indicator, 
    companyChanges, 
    quartileTrends, 
    stabilityAnalysis, 
    summary,
    rawData  // ========== 新增：获取 rawData（yearsData）==========
  } = results;

  // ========== 新增：获取某年度的 rejectedCompanies 查找表 ==========
  const getRejectedMap = (year) => {
    const yearData = rawData?.find(d => d.year === year);
    if (!yearData || !yearData.rejectedCompanies) return new Map();
    return new Map(yearData.rejectedCompanies.map(c => [c.vendorId, c]));
  };
  // ========== 新增结束 ==========

  /**
   * 将数据年份转换为财年显示
   * 数据年份 2023 → FY24
   */
  const toFiscalYear = (dataYear) => {
    const year = parseInt(dataYear);
    if (isNaN(year)) return '未知';
    return `FY${String(year + 1).slice(-2)}`;
  };

  /**
   * 切换公司详情展开状态
   */
  const toggleCompanyDetail = (vendorId) => {
    setExpandedCompanies(prev => {
      const newSet = new Set(prev);
      if (newSet.has(vendorId)) {
        newSet.delete(vendorId);
      } else {
        newSet.add(vendorId);
      }
      return newSet;
    });
  };

  /**
   * 渲染可点击的公司卡片
   */
  const renderCompanyCard = (company, type = 'core') => {
    const isExpanded = expandedCompanies.has(company.vendorId);
    const typeClass = {
      'core': 'core',
      'frequent': 'frequent',
      'added': 'added',
      'removed': 'removed',
      'volatile': 'volatile'
    }[type] || 'default';

    return (
      <div 
        key={company.vendorId} 
        className={`company-card ${typeClass} ${isExpanded ? 'expanded' : ''}`}
      >
        {/* 只有头部可点击切换 */}
        <div 
          className="company-card-header"
          onClick={() => toggleCompanyDetail(company.vendorId)}
          style={{ cursor: 'pointer' }}
        >
          <span className="company-name">{company.name}</span>
          <span className="company-expand-icon">{isExpanded ? '▼' : '▶'}</span>
        </div>
        
        {/* 详情区域 - 点击不会收起，方便复制 */}
        {isExpanded && (
          <div 
            className="company-card-details"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="detail-row">
              <span className="detail-label">Vendor ID:</span>
              <span className="detail-value">{company.vendorId || '-'}</span>
            </div>
            {company.country && (
              <div className="detail-row">
                <span className="detail-label">Country:</span>
                <span className="detail-value">{company.country}</span>
              </div>
            )}
            {company.industryCodes && (
              <div className="detail-row">
                <span className="detail-label">Industry:</span>
                <span className="detail-value">{company.industryCodes}</span>
              </div>
            )}
            {company.allNames && company.allNames.length > 1 && (
              <div className="detail-row">
                <span className="detail-label">曾用名:</span>
                <span className="detail-value name-history">
                  {company.allNames.join(' → ')}
                </span>
              </div>
            )}
            {company.appearanceRate && (
              <div className="detail-row">
                <span className="detail-label">出现率:</span>
                <span className="detail-value">{company.appearanceRate}</span>
              </div>
            )}
            {company.years && (
              <div className="detail-row">
                <span className="detail-label">入选年度:</span>
                <span className="detail-value">
                  {company.years.map(y => toFiscalYear(y)).join(', ')}
                </span>
              </div>
            )}
            {company.comments && (
              <div className="detail-row">
                <span className="detail-label">备注:</span>
                <span className="detail-value comments">{company.comments}</span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  // ========== 新增：渲染被剔除的公司（含拒绝原因）==========
  /**
   * 渲染被剔除公司卡片，显示拒绝原因
   * @param {Object} company - 被剔除的公司
   * @param {Object|null} rejectInfo - 从 rejectedCompanies 找到的拒绝信息
   */
  const renderRemovedCompanyCard = (company, rejectInfo) => {
    const isExpanded = expandedCompanies.has(company.vendorId);

    // 判断拒绝原因
    let rejectReason = '经定量筛选后未检索到相关记录，建议进入 TPI 系统继续搜索。';
    let rejectComments = '';
    
    if (rejectInfo) {
      rejectReason = rejectInfo.rejectCategory || '未知原因';
      rejectComments = rejectInfo.comments || '';
    }

    return (
      <div 
        key={company.vendorId} 
        className={`company-card removed ${isExpanded ? 'expanded' : ''}`}
      >
        {/* 只有头部可点击切换 */}
        <div 
          className="company-card-header"
          onClick={() => toggleCompanyDetail(company.vendorId)}
          style={{ cursor: 'pointer' }}
        >
          <span className="company-name">{company.name}</span>
          <span className="company-expand-icon">{isExpanded ? '▼' : '▶'}</span>
        </div>
        
        {/* 始终显示拒绝原因摘要 */}
        <div className="reject-reason-summary">
          <span className="reject-label">剔除原因：</span>
          <span className="reject-category">{rejectReason}</span>
        </div>
        
        {/* 详情区域 - 点击不会收起，方便复制 */}
        {isExpanded && (
          <div 
            className="company-card-details"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="detail-row">
              <span className="detail-label">Vendor ID:</span>
              <span className="detail-value">{company.vendorId || '-'}</span>
            </div>
            {company.country && (
              <div className="detail-row">
                <span className="detail-label">Country:</span>
                <span className="detail-value">{company.country}</span>
              </div>
            )}
            {rejectComments && (
              <div className="detail-row">
                <span className="detail-label">详细说明:</span>
                <span className="detail-value comments">{rejectComments}</span>
              </div>
            )}
            {company.comments && company.comments !== rejectComments && (
              <div className="detail-row">
                <span className="detail-label">原备注:</span>
                <span className="detail-value comments">{company.comments}</span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };
  // ========== 新增结束 ==========

  // 计算财年范围
  const sortedYears = [...years].sort((a, b) => a - b);
  const fiscalYearRange = `${toFiscalYear(sortedYears[0])} - ${toFiscalYear(sortedYears[sortedYears.length - 1])}`;

  return (
    <div className="comparison-results">
      <h2 className="panel-title">
        对比结果：{fiscalYearRange} ({indicator})
      </h2>

      {/* 摘要卡片 */}
      <div className="comparison-summary">
        <div className="summary-card">
          <span className="summary-value">{summary.totalYears}</span>
          <span className="summary-label">对比年数</span>
        </div>
        <div className="summary-card">
          <span className="summary-value">{stabilityAnalysis.coreCompanies.length}</span>
          <span className="summary-label">核心公司</span>
        </div>
        <div className="summary-card added">
          <span className="summary-value">{summary.latestCompanyCount}</span>
          <span className="summary-label">最新年度公司数</span>
        </div>
        <div className="summary-card">
          <span className="summary-value">{stabilityAnalysis.coreRate}</span>
          <span className="summary-label">核心公司率</span>
        </div>
      </div>

      {/* 关键洞察 */}
      {summary.keyInsights && summary.keyInsights.length > 0 && (
        <div className="comparison-section">
          <h3 className="section-title">📊 关键洞察</h3>
          <ul className="insights-list">
            {summary.keyInsights.map((insight, idx) => (
              <li key={idx} className="insight-item">{insight}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 四分位数趋势表 */}
      {quartileTrends.median.length > 0 && (
        <div className="comparison-section">
          <h3 className="section-title">四分位数趋势</h3>
          <table className="comparison-table">
            <thead>
              <tr>
                <th>指标</th>
                {quartileTrends.median.map(d => (
                  <th key={d.year}>{toFiscalYear(d.year)}</th>
                ))}
                <th>趋势</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Upper Quartile</td>
                {quartileTrends.upper.map(d => (
                  <td key={d.year}>{formatPercent(d.value)}</td>
                ))}
                <td>{getTrendIcon(quartileTrends.upper)}</td>
              </tr>
              <tr>
                <td>Median</td>
                {quartileTrends.median.map(d => (
                  <td key={d.year}><strong>{formatPercent(d.value)}</strong></td>
                ))}
                <td>{getTrendIcon(quartileTrends.median)}</td>
              </tr>
              <tr>
                <td>Lower Quartile</td>
                {quartileTrends.lower.map(d => (
                  <td key={d.year}>{formatPercent(d.value)}</td>
                ))}
                <td>{getTrendIcon(quartileTrends.lower)}</td>
              </tr>
              <tr>
                <td>IQR (四分位距)</td>
                {quartileTrends.iqr.map(d => (
                  <td key={d.year}>{formatPercent(d.value)}</td>
                ))}
                <td>{getTrendIcon(quartileTrends.iqr)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* 逐年公司变化 */}
      <div className="comparison-section">
        <h3 className="section-title">逐年公司变化</h3>
        {companyChanges.yearOverYear.map((change, idx) => (
          <div key={idx} className="year-change-card">
            <div className="year-change-header">
              <span className="year-range">
                {toFiscalYear(change.from)} → {toFiscalYear(change.to)}
              </span>
              <span className="change-rate">变动率: {change.changeRate}</span>
            </div>
            <div className="year-change-stats">
              <span className="stat-item retained">
                保留 <strong>{change.retainedCount}</strong>
              </span>
              <span className="stat-item added">
                新增 <strong>+{change.addedCount}</strong>
              </span>
              <span className="stat-item removed">
                剔除 <strong>-{change.removedCount}</strong>
              </span>
              {change.nameChangeCount > 0 && (
                <span className="stat-item name-change">
                  更名 <strong>{change.nameChangeCount}</strong>
                </span>
              )}
            </div>
            
            {/* 始终显示详情，不用折叠 */}
            <div className="year-change-all-details">
              {/* 新增公司 */}
              {change.added.length > 0 && (
                <div className="company-change-group">
                  <h4 className="change-group-title added">
                    ➕ 新增公司 ({change.added.length})
                  </h4>
                  <div className="company-cards-grid">
                    {change.added.map(company => renderCompanyCard(company, 'added'))}
                  </div>
                </div>
              )}
              
              {/* 剔除公司 - 新增：显示拒绝原因 */}
              {change.removed.length > 0 && (
                <div className="company-change-group">
                  <h4 className="change-group-title removed">
                    ➖ 剔除公司 ({change.removed.length})
                  </h4>
                  <div className="company-cards-grid">
                    {(() => {
                      // 获取今年的 rejectedCompanies 查找表
                      const rejectedMap = getRejectedMap(change.to);
                      return change.removed.map(company => {
                        const rejectInfo = rejectedMap.get(company.vendorId);
                        return renderRemovedCompanyCard(company, rejectInfo);
                      });
                    })()}
                  </div>
                </div>
              )}
              
              {/* 公司更名 */}
              {change.nameChanges && change.nameChanges.length > 0 && (
                <div className="company-change-group">
                  <h4 className="change-group-title name-change">
                    ✏️ 公司更名 ({change.nameChanges.length})
                  </h4>
                  <div className="name-changes-list">
                    {change.nameChanges.map((c, i) => (
                      <div key={i} className="name-change-item">
                        <span className="vendor-id">[{c.vendorId}]</span>
                        <span className="old-name">{c.previousName}</span>
                        <span className="arrow">→</span>
                        <span className="new-name">{c.name}</span>
                      </div>
                    ))}
                    <div>
                      <p className="section-hint" style={{fontSize: '12px', color: '#888', marginTop: '8px'}}>
                        💡 注：部分更名可能仅为数据库导出格式变化（如标点、空格），Vendor ID 保持不变
                      </p>
                    </div>
                  </div>
                </div>
              )}
              
              {/* 保留公司（折叠） */}
              {change.retained.length > 0 && (
                <details className="retained-details">
                  <summary className="change-group-title retained">
                    ✓ 保留公司 ({change.retainedCount}) - 点击展开
                  </summary>
                  <div className="company-cards-grid">
                    {change.retained.map(company => renderCompanyCard({
                      ...company,
                      name: company.name,
                      vendorId: company.vendorId,
                      country: company.country
                    }, 'core'))}
                  </div>
                </details>
              )}
              
              {/* 无变化提示 */}
              {change.added.length === 0 && change.removed.length === 0 && 
               (!change.nameChanges || change.nameChanges.length === 0) && (
                <div className="no-changes-hint">
                  ✅ 该年度可比公司池无变化，{change.retainedCount} 家公司全部保留
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* 公司稳定性分析 */}
      <div className="comparison-section">
        <h3 className="section-title">公司稳定性分析</h3>
        <p className="section-hint">💡 点击公司卡片查看详细信息</p>
        
        {/* 核心公司（全部年度出现） */}
        {stabilityAnalysis.coreCompanies.length > 0 && (
          <div className="stability-group">
            <h4 className="stability-title core">
              🏆 核心公司（连续 {years.length} 年入选）
              <span className="count">{stabilityAnalysis.coreCompanies.length} 家</span>
            </h4>
            <div className="company-cards-grid">
              {stabilityAnalysis.coreCompanies.map(company => 
                renderCompanyCard(company, 'core')
              )}
            </div>
          </div>
        )}

        {/* 频繁出现的公司 */}
        {stabilityAnalysis.frequentCompanies.length > 0 && (
          <div className="stability-group">
            <h4 className="stability-title frequent">
              📈 频繁出现（超过一半年度）
              <span className="count">{stabilityAnalysis.frequentCompanies.length} 家</span>
            </h4>
            <div className="company-cards-grid">
              {stabilityAnalysis.frequentCompanies.map(company => 
                renderCompanyCard(company, 'frequent')
              )}
            </div>
          </div>
        )}

        {/* 波动公司（进进出出） */}
        {stabilityAnalysis.volatileCompanies.length > 0 && (
          <div className="stability-group">
            <h4 className="stability-title volatile">
              🔄 波动公司（进进出出）
              <span className="count">{stabilityAnalysis.volatileCompanies.length} 家</span>
            </h4>
            <div className="company-cards-grid">
              {stabilityAnalysis.volatileCompanies.map(company => 
                renderCompanyCard(company, 'volatile')
              )}
            </div>
          </div>
        )}
      </div>

      {/* 导出按钮 */}
      <div className="comparison-actions">
        <button 
          className="export-btn"
          onClick={async () => {
            if (!window.electronAPI || !window.electronAPI.exportComparison) {
              alert('导出功能需要在 Electron 环境中运行');
              return;
            }
            
            try {
              // 生成默认文件名
              const fiscalYearRange = `${toFiscalYear(sortedYears[0])}-${toFiscalYear(sortedYears[sortedYears.length - 1])}`;
              const timestamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
              const defaultFileName = `Comparison_${fiscalYearRange}_${indicator}_${timestamp}.xlsx`;
              
              // 让用户选择保存位置
              const savePath = await window.electronAPI.showSaveDialog(defaultFileName);
              
              if (!savePath) {
                // 用户取消了保存
                return;
              }
              
              const result = await window.electronAPI.exportComparison({
                comparisonResult: results,
                outputPath: savePath  // 使用用户选择的完整路径
              });
              
              if (result.success) {
                // 使用更好看的系统对话框
                const action = await window.electronAPI.showMessageBox({
                  type: 'info',
                  title: '导出成功',
                  message: '对比报告已成功导出！',
                  detail: `文件名: ${result.fileName}\n保存位置: ${result.filePath}`,
                  buttons: ['打开文件', '打开文件夹', '关闭'],
                  defaultId: 0,
                  cancelId: 2
                });
                
                // 根据用户选择执行操作
                if (action.response === 0) {
                  // 打开文件
                  window.electronAPI.openFile?.(result.filePath);
                } else if (action.response === 1) {
                  // 打开文件夹
                  window.electronAPI.openFileLocation?.(result.filePath);
                }
              } else {
                window.electronAPI.showMessageBox?.({
                  type: 'error',
                  title: '导出失败',
                  message: '导出过程中出现错误',
                  detail: result.error,
                  buttons: ['确定']
                }) || alert('导出失败: ' + result.error);
              }
            } catch (error) {
              window.electronAPI.showMessageBox?.({
                type: 'error',
                title: '导出失败',
                message: '导出过程中出现错误',
                detail: error.message,
                buttons: ['确定']
              }) || alert('导出失败: ' + error.message);
            }
          }}
        >
          📊 导出 Excel 报告
        </button>
      </div>
    </div>
  );
}

// 辅助函数：格式化百分比
function formatPercent(value) {
  if (value === null || value === undefined) return '-';
  return (value * 100).toFixed(2) + '%';
}

// 辅助函数：获取趋势图标
function getTrendIcon(data) {
  if (!data || data.length < 2) return '-';
  
  const sorted = [...data].sort((a, b) => a.year - b.year);
  const first = sorted[0].value;
  const last = sorted[sorted.length - 1].value;
  const change = ((last - first) / first) * 100;
  
  if (Math.abs(change) < 5) return '➡️';
  return change > 0 ? '📈' : '📉';
}

export default ComparisonResults;