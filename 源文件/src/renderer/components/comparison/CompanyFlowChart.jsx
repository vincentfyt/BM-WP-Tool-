import React, { useMemo, useState } from 'react';

/**
 * Sankey 风格的公司流动图
 * 展示各年度之间公司的新增、剔除、保留情况
 * 支持同年对比时显示公司分布概览
 */
function CompanyFlowChart({ results }) {
  const [tooltip, setTooltip] = useState({ show: false, x: 0, y: 0, companies: [], type: '' });
  
  const flowData = useMemo(() => {
    const { companyChanges, years, stabilityAnalysis } = results || {};
    
    // 获取 yearOverYear 数组（兼容两种数据结构）
    const yearOverYear = Array.isArray(companyChanges) 
      ? companyChanges 
      : companyChanges?.yearOverYear;
    
    // 检查是否是同一年（所有年份相同）
    const uniqueYears = [...new Set(years || [])];
    const isSameYear = uniqueYears.length <= 1;
    
    // 情况1: 有年度间流动数据且不是同一年
    if (Array.isArray(yearOverYear) && yearOverYear.length > 0 && !isSameYear) {
      const sortedYears = [...(years || [])].sort((a, b) => a - b);
      
      const flows = yearOverYear.map(change => ({
        fromYear: change.from,
        toYear: change.to,
        fromFY: `FY${String(parseInt(change.from) + 1).slice(-2)}`,
        toFY: `FY${String(parseInt(change.to) + 1).slice(-2)}`,
        retained: change.retainedCount || 0,
        added: change.added?.length || 0,
        removed: change.removed?.length || 0,
        addedCompanies: change.added || [],
        removedCompanies: change.removed || [],
        fromTotal: (change.retainedCount || 0) + (change.removed?.length || 0),
        toTotal: (change.retainedCount || 0) + (change.added?.length || 0),
      }));

      return { flows, years: sortedYears, isSameYear: false };
    }
    
    // 情况2: 同年对比（从 stabilityAnalysis 提取信息）
    if (stabilityAnalysis) {
      const year = uniqueYears[0] || '未知';
      const totalCompanies = stabilityAnalysis.totalCompaniesEverAppeared || 0;
      const coreCount = stabilityAnalysis.coreCompanies?.length || 0;
      const frequentCount = stabilityAnalysis.frequentCompanies?.length || 0;
      const occasionalCount = stabilityAnalysis.occasionalCompanies?.length || 0;
      const volatileCount = stabilityAnalysis.volatileCompanies?.length || 0;
      
      return {
        isSameYear: true,
        year,
        fiscalYear: `FY${String(parseInt(year) + 1).slice(-2)}`,
        totalCompanies,
        coreCount,
        frequentCount,
        occasionalCount,
        volatileCount,
        fileCount: years?.length || 0,
      };
    }
    
    return null;
  }, [results]);

  // 没有任何数据
  if (!flowData) {
    return (
      <div className="sankey-chart-empty">
        <span className="empty-icon">🔄</span>
        <p>暂无公司数据</p>
      </div>
    );
  }
  
  // 同年对比视图
  if (flowData.isSameYear) {
    return (
      <div className="sankey-chart-container">
        <h3 className="section-title">
          <span className="title-icon">📊</span>
          公司分布概览 ({flowData.fiscalYear})
        </h3>
        
        <div className="same-year-view">
          <div className="year-summary-card">
            <div className="year-badge">{flowData.fiscalYear}</div>
            <div className="company-count">
              <span className="count-number">{flowData.totalCompanies}</span>
              <span className="count-label">家可比公司</span>
            </div>
            {flowData.fileCount > 1 && (
              <div className="file-count-badge">
                对比 {flowData.fileCount} 份文件
              </div>
            )}
          </div>
          
          {(flowData.coreCount > 0 || flowData.frequentCount > 0 || flowData.occasionalCount > 0 || flowData.volatileCount > 0) && (
            <div className="stability-breakdown">
              {flowData.coreCount > 0 && (
                <div className="breakdown-item core">
                  <span className="item-icon">⭐</span>
                  <span className="item-count">{flowData.coreCount}</span>
                  <span className="item-label">核心公司</span>
                </div>
              )}
              {flowData.frequentCount > 0 && (
                <div className="breakdown-item frequent">
                  <span className="item-icon">🔄</span>
                  <span className="item-count">{flowData.frequentCount}</span>
                  <span className="item-label">频繁出现</span>
                </div>
              )}
              {flowData.occasionalCount > 0 && (
                <div className="breakdown-item occasional">
                  <span className="item-icon">📅</span>
                  <span className="item-count">{flowData.occasionalCount}</span>
                  <span className="item-label">偶尔出现</span>
                </div>
              )}
              {flowData.volatileCount > 0 && (
                <div className="breakdown-item volatile">
                  <span className="item-icon">📈</span>
                  <span className="item-count">{flowData.volatileCount}</span>
                  <span className="item-label">波动公司</span>
                </div>
              )}
            </div>
          )}
          
          <div className="same-year-note">
            <span className="note-icon">💡</span>
            <span>同一年度多份文件对比，无年度间流动变化</span>
          </div>
        </div>
      </div>
    );
  }

  // 多年对比视图（原有的 Sankey 图）
  const { flows } = flowData;
  
  // SVG 尺寸
  const width = 700;
  const height = 280;
  const nodeWidth = 90;
  const paddingX = 50;
  const centerY = 140;

  // 计算节点位置
  const totalNodes = flows.length + 1;
  const nodeSpacing = (width - 2 * paddingX - nodeWidth) / (totalNodes - 1);

  // 计算最大值用于比例
  const maxTotal = Math.max(
    ...flows.map(f => Math.max(f.fromTotal, f.toTotal)),
    1
  );

  // 生成 Sankey 曲线路径
  const generateSankeyPath = (x1, y1, h1, x2, y2, h2) => {
    const midX = (x1 + x2) / 2;
    return `
      M ${x1} ${y1}
      C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}
      L ${x2} ${y2 + h2}
      C ${midX} ${y2 + h2}, ${midX} ${y1 + h1}, ${x1} ${y1 + h1}
      Z
    `;
  };

  return (
    <div className="sankey-chart-container">
      <h3 className="section-title">
        <span className="title-icon">🔀</span>
        公司流动 Sankey 图
      </h3>

      <div className="sankey-wrapper">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
          <defs>
            {/* 渐变定义 */}
            <linearGradient id="retainGradient" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.6" />
            </linearGradient>
            <linearGradient id="addGradient" x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.3" />
            </linearGradient>
            <linearGradient id="removeGradient" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#ef4444" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#ef4444" stopOpacity="0.3" />
            </linearGradient>
          </defs>

          {/* 绘制每个年度转换 */}
          {flows.map((flow, index) => {
            const x1 = paddingX + index * nodeSpacing + nodeWidth;
            const x2 = paddingX + (index + 1) * nodeSpacing;
            const midX = (x1 + x2) / 2;

            // 计算各流动的高度比例
            const retainedHeight = Math.max(20, (flow.retained / maxTotal) * 80);
            const addedHeight = Math.max(10, (flow.added / maxTotal) * 50);
            const removedHeight = Math.max(10, (flow.removed / maxTotal) * 50);

            // 保留流的位置
            const retainedY = centerY - retainedHeight / 2;

            return (
              <g key={index}>
                {/* 保留公司流 - 主干道 */}
                {flow.retained > 0 && (
                  <path
                    d={generateSankeyPath(x1, retainedY, retainedHeight, x2, retainedY, retainedHeight)}
                    fill="url(#retainGradient)"
                  />
                )}

                {/* 剔除公司流 - 向下流出 */}
                {flow.removed > 0 && (
                  <g>
                    <path
                      d={`M ${x1} ${retainedY + retainedHeight}
                          Q ${x1 + 20} ${retainedY + retainedHeight + 30}, ${x1 + 45} ${retainedY + retainedHeight + 50}
                          L ${x1 + 45} ${retainedY + retainedHeight + 50 + removedHeight}
                          Q ${x1 + 20} ${retainedY + retainedHeight + 30 + removedHeight}, ${x1} ${retainedY + retainedHeight + removedHeight * 0.3}
                          Z`}
                      fill="url(#removeGradient)"
                    />
                    <text
                      x={x1 + 55}
                      y={retainedY + retainedHeight + 55}
                      fill="#ef4444"
                      fontSize="13"
                      fontWeight="700"
                      style={{ cursor: 'pointer' }}
                      onMouseEnter={(e) => setTooltip({
                        show: true,
                        x: e.clientX,
                        y: e.clientY,
                        companies: flow.removedCompanies,
                        type: '剔除'
                      })}
                      onMouseLeave={() => setTooltip(prev => ({ ...prev, show: false }))}
                    >
                      -{flow.removed}
                    </text>
                  </g>
                )}

                {/* 新增公司流 - 从上方进入 */}
                {flow.added > 0 && (
                  <g>
                    <path
                      d={`M ${x2} ${retainedY}
                          Q ${x2 - 20} ${retainedY - 30}, ${x2 - 45} ${retainedY - 50}
                          L ${x2 - 45} ${retainedY - 50 - addedHeight}
                          Q ${x2 - 20} ${retainedY - 30 - addedHeight}, ${x2} ${retainedY - addedHeight * 0.3}
                          Z`}
                      fill="url(#addGradient)"
                    />
                    <text
                      x={x2 - 55}
                      y={retainedY - 55}
                      fill="#3b82f6"
                      fontSize="13"
                      fontWeight="700"
                      textAnchor="end"
                      style={{ cursor: 'pointer' }}
                      onMouseEnter={(e) => setTooltip({
                        show: true,
                        x: e.clientX,
                        y: e.clientY,
                        companies: flow.addedCompanies,
                        type: '新增'
                      })}
                      onMouseLeave={() => setTooltip(prev => ({ ...prev, show: false }))}
                    >
                      +{flow.added}
                    </text>
                  </g>
                )}

                {/* 起点年份节点 */}
                {index === 0 && (
                  <g>
                    <rect
                      x={paddingX}
                      y={centerY - 28}
                      width={nodeWidth}
                      height={56}
                      rx="8"
                      fill="rgba(30, 41, 59, 0.9)"
                      stroke="#3b82f6"
                      strokeWidth="2"
                    />
                    <text
                      x={paddingX + nodeWidth / 2}
                      y={centerY - 5}
                      textAnchor="middle"
                      fill="#fff"
                      fontSize="15"
                      fontWeight="700"
                    >
                      {flow.fromFY}
                    </text>
                    <text
                      x={paddingX + nodeWidth / 2}
                      y={centerY + 15}
                      textAnchor="middle"
                      fill="rgba(255,255,255,0.6)"
                      fontSize="12"
                    >
                      {flow.fromTotal} 家
                    </text>
                  </g>
                )}

                {/* 终点年份节点 */}
                <g>
                  <rect
                    x={paddingX + (index + 1) * nodeSpacing}
                    y={centerY - 28}
                    width={nodeWidth}
                    height={56}
                    rx="8"
                    fill="rgba(30, 41, 59, 0.9)"
                    stroke="#3b82f6"
                    strokeWidth="2"
                  />
                  <text
                    x={paddingX + (index + 1) * nodeSpacing + nodeWidth / 2}
                    y={centerY - 5}
                    textAnchor="middle"
                    fill="#fff"
                    fontSize="15"
                    fontWeight="700"
                  >
                    {flow.toFY}
                  </text>
                  <text
                    x={paddingX + (index + 1) * nodeSpacing + nodeWidth / 2}
                    y={centerY + 15}
                    textAnchor="middle"
                    fill="rgba(255,255,255,0.6)"
                    fontSize="12"
                  >
                    {flow.toTotal} 家
                  </text>
                </g>

                {/* 中间的保留数量标签 */}
                {flow.retained > 0 && (
                  <text
                    x={midX}
                    y={centerY + 5}
                    textAnchor="middle"
                    fill="#10b981"
                    fontSize="13"
                    fontWeight="700"
                  >
                    {flow.retained} 保留
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {/* Tooltip */}
        {tooltip.show && (
          <div
            style={{
              position: 'fixed',
              left: tooltip.x + 10,
              top: tooltip.y + 10,
              background: 'rgba(15, 23, 42, 0.95)',
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: '8px',
              padding: '12px',
              fontSize: '12px',
              color: '#fff',
              maxWidth: '250px',
              zIndex: 1000,
              pointerEvents: 'none'
            }}
          >
            <div style={{ 
              fontWeight: 700, 
              marginBottom: '8px', 
              color: tooltip.type === '新增' ? '#3b82f6' : '#ef4444' 
            }}>
              {tooltip.type}公司 ({tooltip.companies.length})
            </div>
            {tooltip.companies.slice(0, 10).map((c, i) => (
              <div key={i} style={{ 
                padding: '2px 0', 
                borderBottom: '1px solid rgba(255,255,255,0.1)' 
              }}>
                {c.name}
              </div>
            ))}
            {tooltip.companies.length > 10 && (
              <div style={{ color: 'rgba(255,255,255,0.5)', marginTop: '4px' }}>
                ...还有 {tooltip.companies.length - 10} 家
              </div>
            )}
          </div>
        )}
      </div>

      {/* 图例 */}
      <div className="sankey-legend">
        <div className="legend-item">
          <span className="legend-box retain"></span>
          <span>保留公司</span>
        </div>
        <div className="legend-item">
          <span className="legend-box add"></span>
          <span>新增公司</span>
        </div>
        <div className="legend-item">
          <span className="legend-box remove"></span>
          <span>剔除公司</span>
        </div>
      </div>

      {/* 统计摘要卡片 */}
      <div className="sankey-summary">
        {flows.map((flow, index) => (
          <div key={index} className="summary-card">
            <div className="card-header">{flow.fromFY} → {flow.toFY}</div>
            <div className="card-stats">
              <div className="stat-item retain">
                <span className="stat-value">{flow.retained}</span>
                <span className="stat-label">保留</span>
              </div>
              <div className="stat-item add">
                <span className="stat-value">+{flow.added}</span>
                <span className="stat-label">新增</span>
              </div>
              <div className="stat-item remove">
                <span className="stat-value">-{flow.removed}</span>
                <span className="stat-label">剔除</span>
              </div>
            </div>
            <div className="card-rate">
              留存率 <strong>{flow.fromTotal > 0 ? ((flow.retained / flow.fromTotal) * 100).toFixed(0) : 0}%</strong>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default CompanyFlowChart;