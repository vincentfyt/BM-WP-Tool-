import React, { useMemo } from 'react';

/**
 * 四分位数趋势折线图
 * 从 results.quartileTrends 读取数据
 * 
 * 数据结构：
 * quartileTrends: {
 *   upper: [{year, value}, ...],
 *   median: [{year, value}, ...],
 *   lower: [{year, value}, ...],
 *   iqr: [{year, value}, ...]
 * }
 */
function QuartileTrendChart({ results }) {
  // 提取四分位数数据
  const chartData = useMemo(() => {
    const { quartileTrends } = results || {};
    
    if (!quartileTrends || !quartileTrends.median || quartileTrends.median.length < 2) {
      return null;
    }

    // 按年份排序
    const years = quartileTrends.median
      .map(d => d.year)
      .sort((a, b) => a - b);

    // 构建数据
    const data = years.map(year => {
      const upper = quartileTrends.upper?.find(d => d.year === year)?.value;
      const median = quartileTrends.median?.find(d => d.year === year)?.value;
      const lower = quartileTrends.lower?.find(d => d.year === year)?.value;
      const iqr = quartileTrends.iqr?.find(d => d.year === year)?.value;

      return {
        year,
        fiscalYear: `FY${String(parseInt(year) + 1).slice(-2)}`,
        q3: upper ?? null,
        median: median ?? null,
        q1: lower ?? null,
        iqr: iqr ?? null,
      };
    });

    // 过滤掉没有数据的年份
    const validData = data.filter(d => d.median !== null);
    if (validData.length < 2) return null;

    // 计算范围
    const allValues = validData.flatMap(d => [d.q1, d.median, d.q3].filter(v => v !== null));
    const minVal = Math.min(...allValues);
    const maxVal = Math.max(...allValues);
    const padding = (maxVal - minVal) * 0.15 || 0.01;

    return {
      data: validData,
      minVal: minVal - padding,
      maxVal: maxVal + padding,
    };
  }, [results]);

  if (!chartData) {
    return (
      <div className="quartile-chart-empty">
        <span className="empty-icon">📈</span>
        <p>需要至少 2 年数据才能显示趋势</p>
      </div>
    );
  }

  const { data, minVal, maxVal } = chartData;
  
  // SVG 尺寸
  const width = 600;
  const height = 280;
  const paddingLeft = 70;
  const paddingRight = 30;
  const paddingTop = 30;
  const paddingBottom = 50;
  const chartWidth = width - paddingLeft - paddingRight;
  const chartHeight = height - paddingTop - paddingBottom;

  // 坐标转换
  const xScale = (index) => paddingLeft + (index / (data.length - 1)) * chartWidth;
  const yScale = (value) => paddingTop + chartHeight - ((value - minVal) / (maxVal - minVal)) * chartHeight;

  // 生成折线路径
  const generatePath = (key) => {
    const points = data
      .map((d, i) => d[key] !== null ? `${xScale(i)},${yScale(d[key])}` : null)
      .filter(Boolean);
    return points.length > 1 ? `M ${points.join(' L ')}` : '';
  };

  // 生成填充区域（Q1 到 Q3）
  const generateAreaPath = () => {
    const upperPoints = data.map((d, i) => d.q3 !== null ? `${xScale(i)},${yScale(d.q3)}` : null).filter(Boolean);
    const lowerPoints = [...data].reverse().map((d, i) => d.q1 !== null ? `${xScale(data.length - 1 - i)},${yScale(d.q1)}` : null).filter(Boolean);
    
    if (upperPoints.length < 2 || lowerPoints.length < 2) return '';
    return `M ${upperPoints.join(' L ')} L ${lowerPoints.join(' L ')} Z`;
  };

  // Y 轴刻度
  const yTicks = 5;
  const yTickValues = Array.from({ length: yTicks }, (_, i) => 
    minVal + (maxVal - minVal) * (i / (yTicks - 1))
  );

  // 格式化百分比
  const formatPercent = (val) => {
    if (val === null || val === undefined) return '-';
    return `${(val * 100).toFixed(1)}%`;
  };

  return (
    <div className="quartile-chart-container">
      <h3 className="section-title">
        <span className="title-icon">📈</span>
        四分位数趋势
      </h3>

      <div className="chart-wrapper">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
          {/* 背景网格 */}
          <defs>
            <pattern id="grid-pattern" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="1"/>
            </pattern>
          </defs>
          <rect x={paddingLeft} y={paddingTop} width={chartWidth} height={chartHeight} fill="url(#grid-pattern)" />

          {/* Y 轴刻度线和标签 */}
          {yTickValues.map((val, i) => (
            <g key={i}>
              <line
                x1={paddingLeft}
                y1={yScale(val)}
                x2={paddingLeft + chartWidth}
                y2={yScale(val)}
                stroke="rgba(255,255,255,0.1)"
                strokeDasharray="4,4"
              />
              <text
                x={paddingLeft - 10}
                y={yScale(val)}
                textAnchor="end"
                dominantBaseline="middle"
                fill="rgba(255,255,255,0.6)"
                fontSize="11"
              >
                {formatPercent(val)}
              </text>
            </g>
          ))}

          {/* 区间填充（Q1 到 Q3） */}
          <path
            d={generateAreaPath()}
            fill="rgba(59, 130, 246, 0.15)"
          />

          {/* Q3 (Upper) 折线 */}
          <path
            d={generatePath('q3')}
            fill="none"
            stroke="#8b5cf6"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* Median 折线 */}
          <path
            d={generatePath('median')}
            fill="none"
            stroke="#10b981"
            strokeWidth="3"
            strokeLinecap="round"
          />

          {/* Q1 (Lower) 折线 */}
          <path
            d={generatePath('q1')}
            fill="none"
            stroke="#3b82f6"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* 数据点和标签 */}
          {data.map((d, i) => (
            <g key={d.year}>
              {/* Q3 点 */}
              {d.q3 !== null && (
                <>
                  <circle cx={xScale(i)} cy={yScale(d.q3)} r="6" fill="#8b5cf6" />
                  <text
                    x={xScale(i)}
                    y={yScale(d.q3) - 12}
                    textAnchor="middle"
                    fill="#8b5cf6"
                    fontSize="10"
                    fontWeight="600"
                  >
                    {formatPercent(d.q3)}
                  </text>
                </>
              )}
              {/* Median 点 */}

              {d.median !== null && (
                <>
                  <circle cx={xScale(i)} cy={yScale(d.median)} r="7" fill="#10b981" stroke="#fff" strokeWidth="2" />
                  <text
                    x={i === data.length - 1 ? xScale(i) - 10 : xScale(i) + 25}
                    y={yScale(d.median) + 4}
                    textAnchor={i === data.length - 1 ? "end" : "start"}
                    fill="#10b981"
                    fontSize="11"
                    fontWeight="700"
                    stroke="#1e293b"
                    strokeWidth="3"
                    paintOrder="stroke"
                  >
                    {formatPercent(d.median)}
                  </text>
                  </>
              )}
              
              {/* Q1 点 */}
              {d.q1 !== null && (
                <>
                  <circle cx={xScale(i)} cy={yScale(d.q1)} r="6" fill="#3b82f6" />
                  <text
                    x={xScale(i)}
                    y={yScale(d.q1) + 18}
                    textAnchor="middle"
                    fill="#3b82f6"
                    fontSize="10"
                    fontWeight="600"
                  >
                    {formatPercent(d.q1)}
                  </text>
                </>
              )}

              {/* X 轴标签 */}
              <text
                x={xScale(i)}
                y={height - paddingBottom + 25}
                textAnchor="middle"
                fill="#fff"
                fontSize="13"
                fontWeight="600"
              >
                {d.fiscalYear}
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* 图例 */}
      <div className="chart-legend">
        <div className="legend-item">
          <span className="legend-line" style={{ backgroundColor: '#8b5cf6' }}></span>
          <span className="legend-text">上四分位数 (Q3)</span>
        </div>
        <div className="legend-item">
          <span className="legend-line" style={{ backgroundColor: '#10b981' }}></span>
          <span className="legend-text">中位数</span>
        </div>
        <div className="legend-item">
          <span className="legend-line" style={{ backgroundColor: '#3b82f6' }}></span>
          <span className="legend-text">下四分位数 (Q1)</span>
        </div>
        <div className="legend-item">
          <span className="legend-area"></span>
          <span className="legend-text">四分位距 (IQR)</span>
        </div>
      </div>

      {/* 变化摘要 */}
      <div className="chart-summary">
        {data.length >= 2 && (
          <>
            <div className="summary-item">
              <span className="summary-label">中位数变化</span>
              <span className={`summary-value ${getChangeDirection(data[0]?.median, data[data.length-1]?.median)}`}>
                {getChangeText(data[0]?.median, data[data.length-1]?.median)}
              </span>
            </div>
            <div className="summary-item">
              <span className="summary-label">四分位距变化</span>
              <span className={`summary-value ${getChangeDirection(data[0]?.iqr, data[data.length-1]?.iqr)}`}>
                {data[data.length-1]?.iqr !== null && data[0]?.iqr !== null 
                  ? (data[data.length-1].iqr > data[0].iqr ? '区间扩大 📊' : data[data.length-1].iqr < data[0].iqr ? '区间收窄 📉' : '区间稳定 ➡️')
                  : '-'
                }
              </span>
            </div>
          </>
        )}
      </div>

      {/* 稳定性计算说明 */}
      <div className="chart-note">
        <div className="note-title">📐 趋势判定规则</div>
        <div className="note-content">
          <div className="note-item">
            <span className="note-icon up">📈</span>
            <span><strong>上升</strong>：变化 &gt; +0.5 个百分点</span>
          </div>
          <div className="note-item">
            <span className="note-icon down">📉</span>
            <span><strong>下降</strong>：变化 &lt; -0.5 个百分点</span>
          </div>
          <div className="note-item">
            <span className="note-icon stable">➡️</span>
            <span><strong>稳定</strong>：变化在 ±0.5 个百分点以内</span>
          </div>
        </div>
        <div className="note-formula">
          <code>变化 = (最新年度值 - 最早年度值) × 100</code>
          <span className="note-unit">单位：百分点</span>
        </div>
      </div>
    </div>
  );
}

// 计算变化文本
function getChangeText(first, last) {
  if (first === null || last === null || first === undefined || last === undefined) return '-';
  const diff = (last - first) * 100;
  const sign = diff >= 0 ? '+' : '';
  const icon = diff > 0.5 ? ' 📈' : diff < -0.5 ? ' 📉' : ' ➡️';
  return `${sign}${diff.toFixed(2)} 个百分点${icon}`;
}

function getChangeDirection(first, last) {
  if (first === null || last === null || first === undefined || last === undefined) return '';
  const diff = (last - first) * 100;
  if (diff > 0.5) return 'up';
  if (diff < -0.5) return 'down';
  return 'stable';
}

export default QuartileTrendChart;