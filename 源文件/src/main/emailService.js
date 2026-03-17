/**
 * 邮件服务模块
 * 支持 Outlook 本地发送（默认）和其他邮箱接口（预留）
 * 
 * 更新：支持自定义邮件主题（公司名 + 财年）和新邮件正文格式
 */

const { exec } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');

/**
 * 发送邮件
 */
async function sendEmail(options) {
  const {
    to,
    version = 'client',
    language = 'cn',
    reportContent,
    attachmentPath,
    indicator = '',
    quartiles = null,
    aiData = null,
    companyCount = null,
    acceptedCompanies = null,  // 新增：从 Excel 提取的公司列表
    businessSummary = null,
    emailProvider = 'outlook',
    smtpConfig = null,
    // ========== 新增参数 ==========
    companyName = '',       // 公司名称
    fiscalYear = '',        // 财年
    tpiLink = '',           // TPI 链接
    industryDesc = '',      // 行业描述
    emailCC = '',           // 抄送
    rejectedCompanies = [], // 新增：被拒绝的公司列表
    trendSummary = ''       // 新增：AI 简短趋势总结（2-3句）
    // ==============================
  } = options;

  // 生成邮件内容
  const subject = generateSubject({ version, language, indicator, companyName, fiscalYear });
  const htmlBody = generateHtmlBody({
    version,
    language,
    reportContent,
    indicator,
    quartiles,
    aiData,
    businessSummary,
    companyName,
    fiscalYear,
    tpiLink,
    industryDesc,
    companyCount,
    acceptedCompanies,
    rejectedCompanies,  // 新增
    trendSummary         // 新增
  });

  // 根据邮件提供商选择发送方式
  switch (emailProvider) {
    case 'outlook':
      if (os.platform() === 'win32') {
        return sendViaOutlook({ to, cc: emailCC, subject, htmlBody, attachmentPath });
      } else {
        console.warn('⚠️  Outlook 仅支持 Windows，尝试打开默认邮件客户端');
        return openMailClient({ to, subject, attachmentPath });
      }

    case 'gmail':
      return sendViaGmail({ to, subject, htmlBody, attachmentPath, config: smtpConfig });

    case 'smtp':
      return sendViaSMTP({ to, subject, htmlBody, attachmentPath, smtpConfig });

    default:
      return sendViaOutlook({ to, subject, htmlBody, attachmentPath });
  }
}

/**
 * 生成邮件主题
 * 新格式：{公司名} FY{财年} Benchmarking Analysis Summary
 */
function generateSubject({ version, language, indicator, companyName, fiscalYear }) {
  // 如果提供了公司名和财年，使用新格式
  if (companyName || fiscalYear) {
    const company = companyName || 'Company';
    const fy = fiscalYear || 'XX';
    return `${company} FY${fy} Benchmarking Analysis Summary`;
  }
  
  // 否则使用旧格式（兼容）
  const date = new Date();
  const dateStr = date.toLocaleDateString('en-US', { year: 'numeric', month: 'long' });

  const indicatorStr = indicator ? ` - ${indicator}` : '';

  return version === 'client'
    ? `Transfer Pricing Comparable Analysis${indicatorStr} - ${dateStr}`
    : `[Internal] TP Analysis${indicatorStr} - ${dateStr}`;
}

/**
 * 生成 HTML 邮件正文
 */
function generateHtmlBody({ version, language, reportContent, indicator, quartiles, aiData, businessSummary, companyName, fiscalYear, tpiLink, industryDesc, companyCount, acceptedCompanies, rejectedCompanies, trendSummary }) {
  const reportHtml = markdownToHtml(reportContent);

  if (version === 'client') {
    return generateClientEmailHtml(language, reportHtml, indicator, quartiles, aiData, businessSummary, companyName, tpiLink, industryDesc, companyCount, acceptedCompanies, rejectedCompanies, trendSummary);
  } else {
    return generateInternalEmailHtml(language, reportHtml, indicator, quartiles, aiData, businessSummary, companyName, tpiLink, industryDesc, companyCount, acceptedCompanies, rejectedCompanies, trendSummary);
  }
}

/**
 * 简易 Markdown 转 HTML
 */
function markdownToHtml(markdown) {
  if (!markdown) return '';

  let html = markdown
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/^### (.+)$/gm, '<h4 style="color:#333;margin:15px 0 8px 0;font-size:14px;">$1</h4>')
    .replace(/^## (.+)$/gm, '<h3 style="color:#333;margin:20px 0 10px 0;font-size:16px;">$1</h3>')
    .replace(/^# (.+)$/gm, '<h2 style="color:#A32020;margin:25px 0 15px 0;font-size:18px;">$1</h2>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/^- (.+)$/gm, '<li style="margin:5px 0;">$1</li>')
    .replace(/^---$/gm, '<hr style="border:none;border-top:1px solid #ddd;margin:20px 0;">')
    .replace(/\n\n/g, '</p><p style="margin:10px 0;line-height:1.6;">')
    .replace(/\n/g, '<br>');

  html = html.replace(/(<li[^>]*>.*<\/li>\s*)+/g, '<ul style="margin:10px 0;padding-left:20px;">$&</ul>');
  html = `<p style="margin:10px 0;line-height:1.6;">${html}</p>`;

  return html;
}

/**
 * 格式化数值（百分比或普通数字）
 */
function formatValue(val, indicator) {
  if (val === null || val === undefined || isNaN(val)) return '';
  if (indicator === 'BR') {
    return val.toFixed(2);
  }
  return (val * 100).toFixed(2) + '%';
}

/**
 * 获取 PLI 的完整描述
 */
function getPLIDescription(indicator) {
  const descriptions = {
    'GM': 'Gross Margin',
    'OM': 'Operating Margin',
    'OM(ROS)': 'Operating Margin / ROS',
    'BR': 'Berry Ratio',
    'CP': 'Cost Plus Ratio',
    'FCMU': 'Full Cost Mark-Up Ratio',
    'ROCE': 'Return on Capital Employed'
  };
  return descriptions[indicator] || indicator;
}

/**
 * 生成 Summary Table HTML（四分位数表格）
 * 修改：PLI 不在表格内，在表格上方显示
 * 显示 Wtd. Avg. + 最近 3 年数据
 */
function generateSummaryTable(indicator, quartiles, aiData, language, companyCount = null) {
  if (!quartiles || !quartiles[indicator]) {
    return '';
  }

  const q = quartiles[indicator];
  const count = companyCount ?? aiData?.companies?.length ?? aiData?.companyData?.length ?? 0;
  
  // 获取年份列（倒序，显示所有年份）
  const years = (aiData?.years && Array.isArray(aiData.years)) ? [...aiData.years].sort((a, b) => b - a) : [];

  // 表格样式
  const tableStyle = `
    border-collapse: collapse; 
    margin: 15px 0; 
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 12px;
  `;
  
  const thStyle = `
    border: 1px solid #000; 
    padding: 8px 20px; 
    text-align: center; 
    background: #A32020; 
    color: #FFFFFF;
    font-weight: bold;
  `;
  
  const tdStyle = `
    border: 1px solid #000; 
    padding: 8px 20px; 
    text-align: center;
    background: #FFFFFF;
  `;
  
  const labelStyle = `
    border: 1px solid #000; 
    padding: 8px 20px; 
    text-align: left;
    background: #FFFFFF;
    font-weight: bold;
  `;

  // 构建表头 - 不包含 PLI 列
  let headerRow = `<th style="${thStyle}"></th>`;  // 空白标签列
  headerRow += `<th style="${thStyle}">Wtd. Avg.</th>`;
  for (const year of years) {
    headerRow += `<th style="${thStyle}">${year}</th>`;
  }

  // 构建 Count 行
  const colspanValue = 1 + years.length;
  let countRow = `<td style="${labelStyle}">Count</td>`;
  countRow += `<td style="${tdStyle}" colspan="${colspanValue}">${count}</td>`;

  // 构建 Upper 行
  let upperRow = `<td style="${labelStyle}">Upper</td>`;
  upperRow += `<td style="${tdStyle}">${formatValue(q.upper?.weighted, indicator)}</td>`;
  for (const year of years) {
    upperRow += `<td style="${tdStyle}">${formatValue(q.upper?.[String(year)], indicator)}</td>`;
  }

  // 构建 Median 行
  let medianRow = `<td style="${labelStyle}">Median</td>`;
  medianRow += `<td style="${tdStyle}">${formatValue(q.median?.weighted, indicator)}</td>`;
  for (const year of years) {
    medianRow += `<td style="${tdStyle}">${formatValue(q.median?.[String(year)], indicator)}</td>`;
  }

  // 构建 Lower 行
  let lowerRow = `<td style="${labelStyle}">Lower</td>`;
  lowerRow += `<td style="${tdStyle}">${formatValue(q.lower?.weighted, indicator)}</td>`;
  for (const year of years) {
    lowerRow += `<td style="${tdStyle}">${formatValue(q.lower?.[String(year)], indicator)}</td>`;
  }

  return `
    <table style="${tableStyle}">
      <tr>${headerRow}</tr>
      <tr>${countRow}</tr>
      <tr>${upperRow}</tr>
      <tr>${medianRow}</tr>
      <tr>${lowerRow}</tr>
    </table>
  `;
}

/**
 * 生成公司详情表格 HTML（完整 Analysis Result 样式）
 */
function generateCompanyDetailsTable(indicator, aiData, language) {
  // 加强类型检查
  if (!aiData || !aiData.companies || !Array.isArray(aiData.companies) || aiData.companies.length === 0) {
    return '';
  }

  const years = aiData?.years && Array.isArray(aiData.years) ? [...aiData.years].sort((a, b) => b - a) : [];
  const companyData = Array.isArray(aiData.companyData) ? aiData.companyData : [];
  const companies = aiData.companies;

  // 表格样式
  const tableStyle = `
    border-collapse: collapse; 
    margin: 20px 0; 
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 10px;
    width: 100%;
  `;
  
  const thStyle = `
    border: 1px solid #000; 
    padding: 6px 10px; 
    text-align: center; 
    background: #A32020; 
    color: #FFFFFF;
    font-weight: bold;
    white-space: nowrap;
  `;
  
  const tdStyle = `
    border: 1px solid #000; 
    padding: 6px 10px; 
    text-align: center;
    background: #FFFFFF;
  `;
  
  const tdLeftStyle = `
    border: 1px solid #000; 
    padding: 6px 10px; 
    text-align: left;
    background: #FFFFFF;
  `;

  // 构建表头
  let headerRow = `<th style="${thStyle}">#</th>`;
  headerRow += `<th style="${thStyle}">Company Name</th>`;
  headerRow += `<th style="${thStyle}">SIC code</th>`;
  headerRow += `<th style="${thStyle}">Country</th>`;
  headerRow += `<th style="${thStyle}">Wtd. Avg.</th>`;
  for (const year of years) {
    headerRow += `<th style="${thStyle}">${year}</th>`;
  }
  headerRow += `<th style="${thStyle}">Business Description</th>`;

  // 构建数据行
  let dataRows = '';
  for (let i = 0; i < companies.length; i++) {
    const company = companies[i];
    const data = companyData[i] || {};
    
    let row = `<td style="${tdStyle}">${i + 1}</td>`;
    row += `<td style="${tdLeftStyle}">${company.name || ''}</td>`;
    row += `<td style="${tdStyle}">${company.sicCode || data.sicCode || ''}</td>`;
    row += `<td style="${tdStyle}">${company.country || data.country || ''}</td>`;
    
    // Wtd. Avg.
    const wtdAvg = data.wtdAvg;
    row += `<td style="${tdStyle}">${formatValue(wtdAvg, indicator)}</td>`;
    
    // 年份数据
    for (const year of years) {
      const yearVal = data.yearly?.[year];
      row += `<td style="${tdStyle}">${formatValue(yearVal, indicator)}</td>`;
    }
    
    // Business Description (来自 Exclusion Matrix 的 Comments)
    const description = company.comment || '';
    row += `<td style="${tdLeftStyle}">${description}</td>`;
    
    dataRows += `<tr>${row}</tr>`;
  }

  return `
    <table style="${tableStyle}">
      <tr>${headerRow}</tr>
      ${dataRows}
    </table>
  `;
}

/**
 * 生成简短的 AI 分析摘要
 * 基于四分位数据给出初步判断
 */
function generateQuickAISummary(indicator, quartiles, aiData, language) {
  if (!quartiles || !quartiles[indicator]) {
    return '';
  }

  const q = quartiles[indicator];
  const companyCount = (aiData?.companies && Array.isArray(aiData.companies)) ? aiData.companies.length : 0;
  const years = (aiData?.years && Array.isArray(aiData.years)) ? [...aiData.years].sort((a, b) => b - a) : [];
  const latestYear = years[0];
  
  // 获取关键数据
  const medianWtd = q.median?.weighted;
  const upperWtd = q.upper?.weighted;
  const lowerWtd = q.lower?.weighted;
  const medianLatest = latestYear ? q.median?.[String(latestYear)] : null;
  
  if (!medianWtd) return '';

  // 计算四分位区间宽度
  const iqrWidth = upperWtd && lowerWtd ? (upperWtd - lowerWtd) * 100 : null;
  
  // 判断趋势
  let trendAnalysis = '';
  if (medianWtd && medianLatest) {
    const diff = (medianLatest - medianWtd) * 100;
    if (Math.abs(diff) > 0.5) {
      if (diff > 0) {
        trendAnalysis = `The ${latestYear} median is approximately ${Math.abs(diff).toFixed(1)} percentage points higher than the weighted average, potentially indicating improved recent industry performance.`;
      } else {
        trendAnalysis = `The ${latestYear} median is approximately ${Math.abs(diff).toFixed(1)} percentage points lower than the weighted average, potentially indicating recent industry pressure.`;
      }
    }
  }

  // 判断区间宽窄
  let rangeAnalysis = '';
  if (iqrWidth !== null) {
    if (iqrWidth > 15) {
      rangeAnalysis = `The interquartile range is relatively wide (${iqrWidth.toFixed(1)}%), indicating significant variation among comparables. Consider reviewing specific business model differences.`;
    } else if (iqrWidth < 5) {
      rangeAnalysis = `The interquartile range is narrow (${iqrWidth.toFixed(1)}%), indicating consistent profitability levels among comparables.`;
    }
  }

  // 组合分析
  const pliName = getPLIDescription(indicator);
  let summary = `Selected ${companyCount} comparable companies for ${pliName} analysis. The weighted average median is ${(medianWtd * 100).toFixed(2)}%, with an interquartile range of ${(lowerWtd * 100).toFixed(2)}% to ${(upperWtd * 100).toFixed(2)}%.`;
  if (trendAnalysis) summary += ' ' + trendAnalysis;
  if (rangeAnalysis) summary += ' ' + rangeAnalysis;

  return summary;
}

/**
 * 生成可比公司业务描述列表
 * 优先使用 acceptedCompanies（从 Excel 提取），fallback 到 aiData.companies
 */
function generateCompanyDescriptionList(aiData, acceptedCompanies = null) {
  // 优先用 acceptedCompanies
  const companies = acceptedCompanies ?? aiData?.companies;
  
  if (!companies || !Array.isArray(companies) || companies.length === 0) {
    return '';
  }

  const companiesWithDesc = companies.filter(c => c && c.comment);
  
  if (companiesWithDesc.length === 0) {
    return '';
  }

  let html = '<div style="margin: 15px 0;">';
  html += '<p style="font-weight: bold; margin-bottom: 10px;">Selected Comparable Companies:</p>';
  html += '<ul style="margin: 0; padding-left: 20px; list-style-type: disc;">';
  
  for (const company of companiesWithDesc) {
    html += `<li style="margin: 6px 0;"><strong>${company.name || 'Unknown'}</strong>: ${company.comment}</li>`;
  }
  
  html += '</ul>';
  html += '</div>';
  return html;
}

/**
 * 生成分析概要（Analysis Summary）
 */
function generateAnalysisSummary(indicator, quartiles, aiData, businessSummary, language) {
  if (!quartiles || !quartiles[indicator]) {
    return '';
  }

  const q = quartiles[indicator];
  const companyCount = (aiData?.companies && Array.isArray(aiData.companies)) ? aiData.companies.length : 0;
  const median = formatValue(q.median?.weighted, indicator);
  const lower = formatValue(q.lower?.weighted, indicator);
  const upper = formatValue(q.upper?.weighted, indicator);

  return `
    <div style="background:#f8f9fa;padding:15px;border-radius:4px;margin:15px 0;">
      <p style="margin:0;"><strong>Analysis Summary:</strong></p>
      <p style="margin:8px 0 0 0;">
        This analysis is based on <strong>${companyCount}</strong> comparable companies.
        The interquartile range for ${indicator} is <strong>${lower} - ${upper}</strong>,
        with a median of <strong>${median}</strong>.
      </p>
      ${businessSummary ? `<p style="margin:8px 0 0 0;"><strong>Industry Characteristics:</strong> ${businessSummary}</p>` : ''}
    </div>
  `;
}

/**
 * 生成被拒绝公司 HTML（bullet points，对齐多年对比邮件格式）
 */
function generateRejectedCompaniesHtml(rejectedCompanies) {
  if (!rejectedCompanies || rejectedCompanies.length === 0) return '';

  // 按拒绝原因分组
  const byReason = {};
  for (const company of rejectedCompanies) {
    const reason = company.rejectCategory || 'Other';
    if (!byReason[reason]) byReason[reason] = [];
    byReason[reason].push(company);
  }

  let html = `<h2>Rejected Companies (${rejectedCompanies.length})</h2>`;

  for (const [reason, companies] of Object.entries(byReason)) {
    html += `<p><strong>${reason} (${companies.length}):</strong></p>`;
    html += '<ul style="margin: 5px 0 15px 20px; padding-left: 0;">';
    for (const c of companies) {
      const comment = c.comments ? `: ${c.comments}` : '';
      html += `<li style="margin: 3px 0;">${c.name}${comment}</li>`;
    }
    html += '</ul>';
  }

  return html;
}

/**
 * 生成客户版邮件 HTML
 * 整合 AI 分析判断，明确标注来源
 */
function generateClientEmailHtml(language, reportHtml, indicator, quartiles, aiData, businessSummary, companyName, tpiLink, industryDesc, companyCount, acceptedCompanies, rejectedCompanies, trendSummary) {
  const tableHtml = generateSummaryTable(indicator, quartiles, aiData, language, companyCount);
  const companyListHtml = generateCompanyDescriptionList(aiData, acceptedCompanies);
  const rejectedHtml = generateRejectedCompaniesHtml(rejectedCompanies);  // 新增
  const pliDesc = getPLIDescription(indicator);
  
  // 使用 AI trendSummary（如有），否则生成本地简短摘要
  const aiSummary = trendSummary || generateQuickAISummary(indicator, quartiles, aiData, 'en');
  const aiLabel = trendSummary ? 'AI-generated summary' : 'Auto-generated summary';

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    body { 
      font-family: Georgia, 'Times New Roman', serif; 
      line-height: 1.6; 
      color: #333; 
      font-size: 14px;
    }
    h2 { 
      color: #A32020; 
      margin: 20px 0 10px 0; 
      font-size: 16px;
      border-bottom: 1px solid #A32020;
      padding-bottom: 5px;
    }
    h3 { 
      color: #333; 
      margin: 15px 0 8px 0; 
      font-size: 14px;
    }
    a { color: #A32020; }
    table { 
      border-collapse: collapse; 
      margin: 15px 0;
      font-family: Georgia, 'Times New Roman', serif;
    }
    th { 
      border: 1px solid #000; 
      padding: 8px 15px; 
      background: #A32020; 
      color: #fff;
      text-align: center;
    }
    td { 
      border: 1px solid #000; 
      padding: 8px 15px; 
      text-align: center;
    }
    td:first-child {
      text-align: left;
      font-weight: bold;
    }
    .section { margin: 20px 0; }
    .ai-insight { background: #f8f9fa; padding: 15px; margin: 15px 0; border-left: 4px solid #A32020; }
    .ai-badge { display: inline-block; background: #A32020; color: white; padding: 2px 8px; border-radius: 3px; font-size: 10px; vertical-align: middle; margin-left: 8px; }
    .ai-analysis { background: #f8f9fa; padding: 15px; margin: 20px 0; border-left: 4px solid #A32020; }
    .attachment-note { background: #fff3cd; padding: 10px 15px; margin: 20px 0; }
    .pli-label { background: #f0f0f0; padding: 8px 15px; display: inline-block; margin: 10px 0; font-weight: bold; }
    .disclaimer { font-size: 11px; color: #888; margin-top: 8px; }
    .link-section { margin: 15px 0; }
  </style>
</head>
<body>
  <p>Hi,</p>

  <p>
    Please find the benchmarking results${companyName ? ` for <strong>${companyName}</strong>` : ''} below. Please let us know if any adjustments are needed. Thanks!
  </p>

  ${industryDesc ? `<p>${industryDesc}</p>` : ''}
  ${tpiLink ? `<p><a href="${tpiLink}">${tpiLink}</a></p>` : ''}

  ${aiSummary ? `
  <div class="ai-insight">
    <strong>📊 Quick Analysis</strong><span class="ai-badge">${aiLabel}</span>
    <p style="margin: 10px 0 5px 0;">${aiSummary}</p>
    <p class="disclaimer">* ${aiLabel}, for reference only.</p>
  </div>
  ` : ''}

  <h2>📊 Summary Table</h2>
  
  <p class="pli-label">PLI: ${indicator} (${pliDesc})</p>
  
  ${tableHtml}

  ${companyListHtml}

  ${reportHtml ? `
  <div class="ai-analysis">
    <strong>📝 Detailed Analysis</strong><span class="ai-badge">AI Generated</span>
    <div style="margin-top: 10px;">
      ${reportHtml}
    </div>
    <p class="disclaimer">* AI-generated analysis. Please use professional judgment.</p>
  </div>
  ` : ''}

  <div class="attachment-note">
     <strong>Attachment:</strong> Please see the attached Excel file for detailed data analysis.
  </div>

  <p>Please feel free to reach out if you have any questions.</p>

  <p>Thanks,</p>
</body>
</html>`;
}

/**
 * 生成内部版邮件 HTML
 */
function generateInternalEmailHtml(language, reportHtml, indicator, quartiles, aiData, businessSummary, companyName, tpiLink, industryDesc, companyCount, acceptedCompanies, rejectedCompanies, trendSummary) {
  const summaryHtml = generateAnalysisSummary(indicator, quartiles, aiData, businessSummary, language);
  const tableHtml = generateSummaryTable(indicator, quartiles, aiData, language, companyCount);
  const companyDetailsHtml = generateCompanyDetailsTable(indicator, aiData, language);
  const companyListHtml = generateCompanyDescriptionList(aiData, acceptedCompanies);
  const rejectedHtml = generateRejectedCompaniesHtml(rejectedCompanies);  // 新增
  const pliDesc = getPLIDescription(indicator);

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    body { 
      font-family: Georgia, 'Times New Roman', serif; 
      line-height: 1.6; 
      color: #333; 
      font-size: 14px;
    }
    h2 { 
      color: #A32020; 
      margin: 20px 0 10px 0; 
      font-size: 16px;
      border-bottom: 1px solid #A32020;
      padding-bottom: 5px;
    }
    h3 { 
      color: #333; 
      margin: 15px 0 8px 0; 
      font-size: 14px;
    }
    h4 {
      color: #333;
      margin: 15px 0 8px 0;
      font-size: 14px;
    }
    a { color: #A32020; }
    table { 
      border-collapse: collapse; 
      margin: 15px 0;
      font-family: Georgia, 'Times New Roman', serif;
    }
    th { 
      border: 1px solid #000; 
      padding: 8px 15px; 
      background: #A32020; 
      color: #fff;
      text-align: center;
    }
    td { 
      border: 1px solid #000; 
      padding: 8px 15px; 
      text-align: center;
    }
    td:first-child {
      text-align: left;
      font-weight: bold;
    }
    .section { margin: 20px 0; }
    .ai-analysis { background: #f8f9fa; padding: 15px; margin: 15px 0; border-left: 4px solid #A32020; }
    .ai-tag { display: inline-block; background: #A32020; color: white; padding: 2px 8px; font-size: 11px; margin-bottom: 10px; }
    .pli-label { background: #f0f0f0; padding: 6px 12px; display: inline-block; margin: 8px 0; font-weight: bold; }
    .link-section { margin: 15px 0; }
  </style>
</head>
<body>
  <p>Hi Team,</p>

  <p>
    Comparable analysis completed${companyName ? ` for <strong>${companyName}</strong>` : ''}.
  </p>

  ${industryDesc ? `<p>${industryDesc}</p>` : ''}
  ${tpiLink ? `<p><a href="${tpiLink}">${tpiLink}</a></p>` : ''}

  ${trendSummary ? `
  <div style="margin: 15px 0; padding: 12px; background: #f8f9fa; border-left: 4px solid #A32020;">
    <p style="margin: 0 0 8px 0; font-size: 12px; color: #666; font-style: italic;">
      📝 Summary (AI-generated, please review before sending)
    </p>
    <div style="margin: 0;">${trendSummary}</div>
  </div>
  ` : ''}

  <h4>📊 Summary Table</h4>
  
  <p class="pli-label">PLI: ${indicator} (${pliDesc})</p>
  
  ${tableHtml}

  ${summaryHtml}

  ${companyListHtml}

  ${companyDetailsHtml}

  ${reportHtml ? `
  <div class="ai-analysis">
    <span class="ai-tag">🤖 AI Analysis</span>
    <div style="margin-top: 8px;">
      ${reportHtml}
    </div>
    <p style="font-size: 11px; color: #888; margin-top: 12px; margin-bottom: 0;">
      * The above analysis is AI-generated for reference only.
    </p>
  </div>
  ` : ''}

  <p> See attached Excel for detailed data.</p>

  <p><strong>Next steps:</strong></p>
  <ul>
    <li>Review AI analysis for accuracy</li>
    <li>Wait for client's actual data</li>
    <li>Determine if comparable companies need adjustment</li>
  </ul>

  <p>Best,<br>[Your Name]</p>
</body>
</html>`;
}

/**
 * 通过 Outlook 发送（Windows PowerShell）
 */
async function sendViaOutlook({ to, cc, subject, htmlBody, attachmentPath }) {
  return new Promise((resolve, reject) => {
    console.log('📧 正在打开 Outlook...');
    console.log(`   To: ${to || '(空)'}`);
    console.log(`   CC: ${cc || '(空)'}`);

    const tempHtmlPath = path.join(os.tmpdir(), `email_body_${Date.now()}.html`);
    fs.writeFileSync(tempHtmlPath, htmlBody, 'utf-8');

    const attachmentFullPath = attachmentPath ? path.resolve(attachmentPath) : '';

    const tempPsPath = path.join(os.tmpdir(), `send_email_${Date.now()}.ps1`);
    
    const psScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$outlook = New-Object -ComObject Outlook.Application
$mail = $outlook.CreateItem(0)
$mail.To = "${to || ''}"
${cc ? `$mail.CC = "${cc}"` : ''}
$mail.Subject = "${subject.replace(/"/g, '`"')}"
$htmlPath = "${tempHtmlPath.replace(/\\/g, '\\\\')}"
$mail.HTMLBody = Get-Content -Path $htmlPath -Raw -Encoding UTF8
${attachmentFullPath ? `$attachPath = "${attachmentFullPath.replace(/\\/g, '\\\\')}"\n$mail.Attachments.Add($attachPath) | Out-Null` : ''}
$mail.Display()
Write-Host "OK"
`;

    fs.writeFileSync(tempPsPath, '\ufeff' + psScript, 'utf-8');

    exec(`powershell -ExecutionPolicy Bypass -File "${tempPsPath}"`, { encoding: 'utf-8' }, (error, stdout, stderr) => {
      try {
        fs.unlinkSync(tempHtmlPath);
        fs.unlinkSync(tempPsPath);
      } catch (e) { /* ignore */ }

      if (error) {
        console.error('❌ Outlook 启动失败:', error.message);
        if (stderr) console.error('   stderr:', stderr);
        reject(error);
      } else {
        console.log('✅ Outlook 邮件窗口已打开');
        console.log('   请检查内容后手动发送');
        resolve({ success: true, method: 'outlook', status: 'draft_opened' });
      }
    });
  });
}

/**
 * 通过 Gmail 发送（接口预留）
 */
async function sendViaGmail({ to, subject, htmlBody, attachmentPath, config }) {
  console.log('⚠️  Gmail 接口尚未实现');
  return { success: false, method: 'gmail', error: 'Gmail 接口尚未实现' };
}

/**
 * 通过 SMTP 发送（接口预留）
 */
async function sendViaSMTP({ to, subject, htmlBody, attachmentPath, smtpConfig }) {
  console.log('⚠️  SMTP 接口尚未实现');
  return { success: false, method: 'smtp', error: 'SMTP 接口尚未实现' };
}

/**
 * 打开默认邮件客户端（macOS/Linux 备选）
 */
async function openMailClient({ to, subject, attachmentPath }) {
  return new Promise((resolve) => {
    const mailtoUrl = `mailto:${to || ''}?subject=${encodeURIComponent(subject)}`;
    const cmd = os.platform() === 'darwin' ? `open "${mailtoUrl}"` : `xdg-open "${mailtoUrl}"`;

    exec(cmd, (error) => {
      if (error) console.error('⚠️  无法打开邮件客户端:', error.message);
      console.log('📧 已尝试打开默认邮件客户端');
      resolve({ success: true, method: 'mailto', note: 'attachment_not_supported' });
    });
  });
}

module.exports = {
  sendEmail,
  generateSubject,
  generateHtmlBody,
  generateSummaryTable,
  generateCompanyDetailsTable,
  generateCompanyDescriptionList,
  generateRejectedCompaniesHtml,  // 新增
  generateAnalysisSummary,
  generateQuickAISummary,
  markdownToHtml,
  sendViaOutlook,
  sendViaGmail,
  sendViaSMTP,
  getPLIDescription
};