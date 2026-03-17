/**
 * 多年对比 AI 分析服务 v4
 * 
 * 功能：AI 生成 2-3 句趋势总结作为邮件开头
 * - 传入更详细的年度变化数据（每年 added/removed）
 * - 传入剔除原因统计
 * - 传入完整的四分位数变化
 * - 公司详细列表由 comparisonEmailService 的 generateChangesHtml 处理
 */

const axios = require('axios');
const https = require('https');

// 默认配置
const DEFAULT_ENDPOINT = process.env.ARK_API_ENDPOINT || 'https://genai-sharedservice-uat.cn.asia.pwcinternal.com/v1/chat/completions';
const DEFAULT_MODEL = process.env.ARK_MODEL || 'saas.doubao-seed-1.8';
const DEFAULT_API_KEY = process.env.ARK_API_KEY || '';

// 跳过 SSL 验证（PwC 内网代理环境）
const httpsAgent = new https.Agent({ rejectUnauthorized: false });

/**
 * 生成简短趋势总结（2-3句话）
 * @param {Object} comparisonResult - 对比分析结果
 * @param {Object} options - 配置选项
 * @returns {Promise<string>} - 趋势总结文本
 */
async function generateTrendSummary(comparisonResult, options = {}) {
  const {
    apiKey = DEFAULT_API_KEY,
    apiEndpoint = DEFAULT_ENDPOINT,
    model = DEFAULT_MODEL,
    reasoningEffort = 'low',
    industryDesc = ''
  } = options;

  // 构建提示词
  const { systemPrompt, userPrompt } = buildTrendPrompts(comparisonResult, industryDesc);

  // 判断是否为 reasoning 模型
  const isReasoningModel = model.includes('seed') || model.includes('thinking');

  // 构建请求体
  const requestBody = {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ]
  };

  if (isReasoningModel) {
    requestBody.max_completion_tokens = 512;
    requestBody.reasoning_effort = reasoningEffort;
  } else {
    requestBody.max_tokens = 256;
    requestBody.temperature = 0.5;
  }

  try {
    console.log(`📡 调用 AI 生成趋势总结...`);
    console.log(`   模型: ${model}`);
    
    const response = await axios.post(
      apiEndpoint,
      requestBody,
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        timeout: 60000,
        httpsAgent
      }
    );

    console.log(`✅ 趋势总结生成成功`);
    
    if (response.data.usage) {
      const usage = response.data.usage;
      console.log(`   Token: prompt=${usage.prompt_tokens}, completion=${usage.completion_tokens}`);
    }

    return response.data.choices[0].message.content;

  } catch (error) {
    console.error('❌ AI API Error:', error.message);
    
    if (error.response) {
      console.error('   状态码:', error.response.status);
    }
    
    // 返回基于数据的备用总结
    console.log('⚠️  使用备用总结');
    return generateFallbackSummary(comparisonResult);
  }
}

/**
 * 构建趋势总结提示词
 * v4: 传入更详细的年度变化数据，生成适合邮件开头的 overview
 */
function buildTrendPrompts(comparisonResult, industryDesc) {
  const { 
    years, 
    indicator, 
    companyChanges, 
    quartileTrends, 
    summary,
    rawData
  } = comparisonResult;

  const sortedYears = [...years].sort((a, b) => b - a);
  const totalYears = sortedYears.length;

  // 计算总体变化
  const yearOverYearChanges = companyChanges?.yearOverYear || [];
  const totalAdded = yearOverYearChanges.reduce((sum, c) => sum + (c.addedCount || 0), 0);
  const totalRemoved = yearOverYearChanges.reduce((sum, c) => sum + (c.removedCount || 0), 0);

  // 四分位数变化
  const firstYear = sortedYears[sortedYears.length - 1];
  const latestYear = sortedYears[0];
  
  const firstMedian = quartileTrends?.median?.find(d => d.year === firstYear)?.value;
  const latestMedian = quartileTrends?.median?.find(d => d.year === latestYear)?.value;
  const firstUpper = quartileTrends?.upper?.find(d => d.year === firstYear)?.value;
  const latestUpper = quartileTrends?.upper?.find(d => d.year === latestYear)?.value;
  const firstLower = quartileTrends?.lower?.find(d => d.year === firstYear)?.value;
  const latestLower = quartileTrends?.lower?.find(d => d.year === latestYear)?.value;
  
  // 构建每年变化详情
  let yearlyChangesText = '';
  const sortedChanges = [...yearOverYearChanges].sort((a, b) => a.to - b.to);
  
  for (const change of sortedChanges) {
    const fromFY = toFiscalYear(change.from);
    const toFY = toFiscalYear(change.to);
    yearlyChangesText += `\n  ${fromFY}→${toFY}: +${change.addedCount || 0} added, -${change.removedCount || 0} removed`;
  }

  // 统计剔除原因（从最新年度）
  let rejectReasonsText = '';
  if (rawData && sortedChanges.length > 0) {
    const latestChange = sortedChanges[sortedChanges.length - 1];
    const latestYearData = rawData.find(d => d.year === latestChange.to);
    
    if (latestYearData?.rejectedCompanies && latestChange.removed?.length > 0) {
      const rejectedMap = new Map(
        latestYearData.rejectedCompanies.map(c => [c.vendorId, c])
      );
      
      const reasonStats = {};
      for (const company of latestChange.removed) {
        const rejectInfo = rejectedMap.get(company.vendorId);
        const reason = rejectInfo?.rejectCategory || 'Not in database';
        reasonStats[reason] = (reasonStats[reason] || 0) + 1;
      }
      
      const reasonsList = Object.entries(reasonStats)
        .map(([reason, count]) => `${reason}: ${count}`)
        .join(', ');
      rejectReasonsText = `\n- Latest year rejection reasons: ${reasonsList}`;
    }
  }

  const systemPrompt = `You are a senior transfer pricing consultant writing an email summary for a benchmarking study update.

Requirements:
- Write exactly 2-3 sentences as an executive overview
- Use professional TP terminology: "arm's length range", "interquartile range", "comparable set", "profit level indicator"
- Focus on: (1) overall trend of the range, (2) key changes in comparable set composition
- Be concise and professional
- No bullet points, no headers, no markdown formatting
- English only

Example tone:
"The arm's length range for the comparable set has remained relatively stable over the 3-year period, with the median OM moving from 5.21% to 5.45%. The comparable set was refined with 3 companies added and 2 removed due to data availability and functional comparability considerations."`;

  const userPrompt = `Benchmarking study update: ${indicator} profit level indicator
Period: ${totalYears}-year analysis (${sortedYears.map(y => toFiscalYear(y)).join(' to ')})
${industryDesc ? `Industry: ${industryDesc}` : ''}

Comparable set changes:${yearlyChangesText}
- Total: +${totalAdded} added, -${totalRemoved} removed over the period
- Current comparable set size: ${summary?.latestCompanyCount || 'N/A'} companies${rejectReasonsText}

Interquartile range movement:
- Upper: ${formatValue(firstUpper, indicator)} → ${formatValue(latestUpper, indicator)}
- Median: ${formatValue(firstMedian, indicator)} → ${formatValue(latestMedian, indicator)}
- Lower: ${formatValue(firstLower, indicator)} → ${formatValue(latestLower, indicator)}

Write 2-3 sentences summarizing the overall trend and key changes for the email opening.`;

  return { systemPrompt, userPrompt };
}

/**
 * 备用趋势总结（当 AI 调用失败时）
 * v4: 更专业的英文表述，包含更多数据点
 */
function generateFallbackSummary(comparisonResult) {
  const { 
    years, 
    indicator, 
    companyChanges, 
    quartileTrends, 
    summary 
  } = comparisonResult;

  const sortedYears = [...years].sort((a, b) => b - a);
  const totalYears = sortedYears.length;
  const fiscalYearRange = `${toFiscalYear(sortedYears[sortedYears.length - 1])} to ${toFiscalYear(sortedYears[0])}`;
  
  // 计算总体变化
  const yearOverYearChanges = companyChanges?.yearOverYear || [];
  const totalAdded = yearOverYearChanges.reduce((sum, c) => sum + (c.addedCount || 0), 0);
  const totalRemoved = yearOverYearChanges.reduce((sum, c) => sum + (c.removedCount || 0), 0);

  // 四分位数趋势
  const firstYear = sortedYears[sortedYears.length - 1];
  const latestYear = sortedYears[0];
  const firstMedian = quartileTrends?.median?.find(d => d.year === firstYear)?.value;
  const latestMedian = quartileTrends?.median?.find(d => d.year === latestYear)?.value;

  // 判断趋势方向
  let trendDesc = '';
  if (firstMedian && latestMedian) {
    const change = latestMedian - firstMedian;
    const changePercent = Math.abs(change * 100).toFixed(2);
    if (Math.abs(change) < 0.005) {
      trendDesc = 'remained relatively stable';
    } else if (change > 0) {
      trendDesc = `showed an upward trend, with the median ${indicator} increasing by ${changePercent} percentage points`;
    } else {
      trendDesc = `showed a downward trend, with the median ${indicator} decreasing by ${changePercent} percentage points`;
    }
  } else {
    trendDesc = 'has been updated';
  }

  const companyCount = summary?.latestCompanyCount || 'N/A';

  // 构建更专业的总结
  let summaryText = `The arm's length range for the comparable set has ${trendDesc} over the ${totalYears}-year benchmarking study (${fiscalYearRange}).`;
  
  // 添加公司变化信息
  if (totalAdded > 0 || totalRemoved > 0) {
    summaryText += ` The comparable set was refined with ${totalAdded} ${totalAdded === 1 ? 'company' : 'companies'} added and ${totalRemoved} removed, resulting in a current set of ${companyCount} comparable companies.`;
  } else {
    summaryText += ` The comparable set remained unchanged at ${companyCount} companies.`;
  }

  return summaryText;
}

/**
 * 格式化数值
 */
function formatValue(val, indicator) {
  if (val === null || val === undefined || isNaN(val)) return 'N/A';
  if (indicator === 'BR') {
    return val.toFixed(2);
  }
  return (val * 100).toFixed(2) + '%';
}

/**
 * 转换为财年显示
 */
function toFiscalYear(dataYear) {
  const year = parseInt(dataYear);
  if (isNaN(year)) return 'Unknown';
  return `FY${String(year + 1).slice(-2)}`;
}

module.exports = {
  generateTrendSummary,
  generateComparisonAnalysis: generateTrendSummary,
  buildTrendPrompts,
  generateFallbackSummary,
  formatValue,
  toFiscalYear
};