/**
 * 多年对比邮件服务
 * 独立于单年分析，专门处理多年对比的邮件生成和发送
 * 
 * v2: 支持展示所有年份的变化
 */

const { exec } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');

/**
 * 发送多年对比邮件
 */
async function sendComparisonEmail(options) {
  const {
    to,
    cc = '',
    companyName = '',
    fiscalYear = '',
    comparisonResult,
    aiAnalysis = '',
    industryDesc = '',
    tpiLink = '',
    attachments = []  // [{ path, name }]
  } = options;

  // ========== 调试日志 ==========
  console.log('\n' + '='.repeat(60));
  console.log('📧 sendComparisonEmail - 接收到的数据:');
  console.log('   to:', to);
  console.log('   cc:', cc);
  console.log('   industryDesc:', industryDesc);
  console.log('   tpiLink:', tpiLink);
  console.log('   aiAnalysis 长度:', aiAnalysis?.length || 0);
  console.log('   attachments:', attachments?.length || 0);
  console.log('   comparisonResult keys:', Object.keys(comparisonResult || {}));
  console.log('   years:', comparisonResult?.years);
  console.log('   yearOverYear 数量:', comparisonResult?.companyChanges?.yearOverYear?.length || 0);
  console.log('='.repeat(60) + '\n');

  // 生成邮件内容
  const subject = generateComparisonSubject(comparisonResult,companyName, fiscalYear);
  const htmlBody = generateComparisonHtml({
    comparisonResult,
    aiAnalysis,
    industryDesc,
    tpiLink
  });

  // 通过 Outlook 发送
  if (os.platform() === 'win32') {
    return sendViaOutlook({ to, cc, subject, htmlBody, attachments });
  } else {
    console.warn('⚠️  Outlook 仅支持 Windows');
    return { success: false, error: 'Outlook 仅支持 Windows 系统' };
  }
}

/**
 * 生成邮件主题
 */
function generateComparisonSubject(comparisonResult, companyName = '', fiscalYear = '') {
  const { indicator } = comparisonResult || {};
  const companyPart = companyName?.trim() ? `${companyName.trim()} ` : '';
  const fyPart = fiscalYear?.trim() ? normalizeFY(fiscalYear.trim()) : ''; // 见下方 normalizeFY

  const indicatorPart = indicator ? ` (${indicator})` : '';
  return `${companyPart}Benchmarking Study Update${fyPart ? ' - ' + fyPart : ''} (${indicator})`;
}

// normalize input function
function normalizeFY(fy) {
  // 允许用户输入：24 / FY24 / fy24 / 2024（你想支持哪种自己选）
  // 这里给一个最稳的：输入 24 -> FY24；输入 FY24 -> FY24
  const m = fy.match(/(\d{2})$/);
  if (m) return `FY${m[1]}`;
  if (/^FY/i.test(fy)) return fy.toUpperCase();
  return fy; // 实在不匹配就原样
}

/**
 * 生成多年对比邮件 HTML（支持所有年份变化）
 * v3: AI 总结加标注 + 始终显示公司变化详情
 */
function generateComparisonHtml({ comparisonResult, aiAnalysis, industryDesc, tpiLink }) {
  const { 
    years, 
    indicator, 
    companyChanges, 
    quartileTrends, 
    stabilityAnalysis,
    summary 
  } = comparisonResult;

  const sortedYears = [...years].sort((a, b) => b - a);
  const totalYears = sortedYears.length;
  
  // 生成四分位数表格
  const quartileTableHtml = generateQuartileTable(comparisonResult);
  
  // 生成四分位数趋势图表
  const quartileChartHtml = generateQuartileChart(comparisonResult);
  
  // 生成公司变化详情（始终生成）
  const changesHtml = generateChangesHtml(comparisonResult);
  
  // AI 分析部分（带明确标注）
  let aiSectionHtml = '';
  if (aiAnalysis) {
    const aiContentHtml = markdownToHtml(aiAnalysis);
    aiSectionHtml = `
  <div class="ai-section" style="margin: 20px 0; padding: 15px; background: #f8f9fa; border-left: 4px solid #A32020;">
    <p style="margin: 0 0 10px 0; font-size: 12px; color: #666; font-style: italic;">
      📝 Summary (AI-generated, please review before sending)
    </p>
    <div style="margin: 0;">
      ${aiContentHtml}
    </div>
  </div>`;
  }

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
    .company-item { margin: 5px 0; padding-left: 20px; }
    .company-name { font-weight: bold; }
    .company-desc { color: #666; }
    .highlight { background: #fff3cd; padding: 2px 5px; }
    .link-section { margin: 15px 0; }
  </style>
</head>
<body>
  <p>Hi,</p>

  <p>Please find below the benchmarking study update for ${totalYears} years comparison.</p>

  ${industryDesc ? `
  <div class="link-section">
    <strong>Set Description:</strong> ${industryDesc}
  </div>
  ` : ''}

  ${tpiLink ? `
  <div class="link-section">
    <a href="${tpiLink}">${tpiLink}</a>
  </div>
  ` : ''}

  ${aiSectionHtml}

  ${changesHtml}

  <h2>Interquartile Range</h2>
  ${quartileTableHtml}
  ${quartileChartHtml}

  <p>Please feel free to reach out if you have any questions.</p>

  <p>Thanks,</p>
</body>
</html>`;
}

/**
 * 生成所有年份变化的 HTML（Bullet Point 格式）
 * 参考前端 ComparisonResults.jsx 的逻辑，匹配 rejectedCompanies 获取剔除原因
 */
function generateChangesHtml(comparisonResult) {
  const { companyChanges, years, indicator, rawData } = comparisonResult;
  
  // 按时间顺序排列变化（旧→新）
  const sortedChanges = [...(companyChanges?.yearOverYear || [])].sort((a, b) => a.to - b.to);
  
  if (sortedChanges.length === 0) {
    return '<p>No year-over-year change data available.</p>';
  }

  // 获取某年度的 rejectedCompanies 查找表（参考前端逻辑）
  const getRejectedMap = (year) => {
    const yearData = rawData?.find(d => d.year === year);
    if (!yearData || !yearData.rejectedCompanies) return new Map();
    return new Map(yearData.rejectedCompanies.map(c => [c.vendorId, c]));
  };

  let html = '<h2>Year-over-Year Changes</h2>';
  
  // 为每个年度变化生成 bullet point
  sortedChanges.forEach(change => {
    const fromFY = toFiscalYear(change.from);
    const toFY = toFiscalYear(change.to);
    
    const removedCompanies = change.removed || [];
    const addedCompanies = change.added || [];
    
    // 如果没有任何变化
    if (removedCompanies.length === 0 && addedCompanies.length === 0) {
      html += `<p><strong>${fromFY} → ${toFY}:</strong> No changes</p>`;
      return;
    }
    
    html += `<h3>${fromFY} → ${toFY}</h3>`;
    
    // ========== 新增公司 ==========
    if (addedCompanies.length > 0) {
      html += `<p><strong>Newly Selected (${addedCompanies.length}):</strong></p>`;
      html += '<ul style="margin: 5px 0 15px 20px; padding-left: 0;">';
      for (const company of addedCompanies) {
        const comment = company.comments ? `: ${company.comments}` : '';
        html += `<li style="margin: 3px 0;">${company.name}${comment}</li>`;
      }
      html += '</ul>';
    }
    
    // ========== 剔除公司（参考前端 renderRemovedCompanyCard 逻辑）==========
    if (removedCompanies.length > 0) {
      const rejectedMap = getRejectedMap(change.to);
      
      html += `<p><strong>Selected in ${fromFY}, but rejected in ${toFY} (${removedCompanies.length}):</strong></p>`;
      html += '<ul style="margin: 5px 0 15px 20px; padding-left: 0;">';
      
      for (const company of removedCompanies) {
        const rejectInfo = rejectedMap.get(company.vendorId);
        
        let reasonText;
        if (rejectInfo && rejectInfo.rejectCategory) {
          // 有匹配到拒绝信息
          reasonText = `Due to: ${rejectInfo.rejectCategory}`;
          if (rejectInfo.comments) {
            reasonText += ` (${rejectInfo.comments})`;
          }
        } else {
          // 没有拒绝理由 - 使用默认文本
          reasonText = `Rejected before quantitative screening, further check is required in TPI system`;
        }
        html += `<li style="margin: 3px 0;">${company.name}: <span style="color:#666;">${reasonText}</span></li>`;
      }
      html += '</ul>';
    }
  });
  
  return html;
}

/**
 * 生成四分位数对比表格（支持多年）
 */
function generateQuartileTable(comparisonResult) {
  const { years, indicator, quartileTrends, summary } = comparisonResult;
  const sortedYears = [...years].sort((a, b) => b - a);

  // 构建表头 - 使用财年显示
  let headerRow = `<th>${indicator}</th>`;
  for (const year of sortedYears) {
    headerRow += `<th>${toFiscalYear(year)}</th>`;
  }

  // 构建 Count 行
  let countRow = `<td>Count</td>`;
  for (const year of sortedYears) {
    const count = summary?.companyCounts?.[year] || '-';
    countRow += `<td>${count}</td>`;
  }

  // 构建 Upper 行
  let upperRow = `<td>Upper</td>`;
  for (const year of sortedYears) {
    const val = quartileTrends?.upper?.find(d => d.year === year)?.value;
    upperRow += `<td>${formatValue(val, indicator)}</td>`;
  }

  // 构建 Median 行
  let medianRow = `<td>Median</td>`;
  for (const year of sortedYears) {
    const val = quartileTrends?.median?.find(d => d.year === year)?.value;
    medianRow += `<td>${formatValue(val, indicator)}</td>`;
  }

  // 构建 Lower 行
  let lowerRow = `<td>Lower</td>`;
  for (const year of sortedYears) {
    const val = quartileTrends?.lower?.find(d => d.year === year)?.value;
    lowerRow += `<td>${formatValue(val, indicator)}</td>`;
  }

  return `
    <table>
      <tr>${headerRow}</tr>
      <tr>${countRow}</tr>
      <tr>${upperRow}</tr>
      <tr>${medianRow}</tr>
      <tr>${lowerRow}</tr>
    </table>
  `;
}

/**
 * 生成四分位数趋势图表（使用 QuickChart）
 * @param {Object} comparisonResult - 对比结果
 * @returns {string} - 图表 img 标签 HTML
 */
function generateQuartileChart(comparisonResult) {
  const { years, indicator, quartileTrends } = comparisonResult;
  
  if (!quartileTrends || !quartileTrends.median || quartileTrends.median.length < 2) {
    return '';
  }

  // 按年份升序排列（图表从左到右）
  const sortedYears = [...years].sort((a, b) => a - b);
  
  // 提取数据
  const labels = sortedYears.map(y => `FY${String(y + 1).slice(-2)}`);
  
  const upperData = sortedYears.map(year => {
    const val = quartileTrends.upper?.find(d => d.year === year)?.value;
    return val !== null && val !== undefined ? (indicator === 'BR' ? val : val * 100) : null;
  });
  
  const medianData = sortedYears.map(year => {
    const val = quartileTrends.median?.find(d => d.year === year)?.value;
    return val !== null && val !== undefined ? (indicator === 'BR' ? val : val * 100) : null;
  });
  
  const lowerData = sortedYears.map(year => {
    const val = quartileTrends.lower?.find(d => d.year === year)?.value;
    return val !== null && val !== undefined ? (indicator === 'BR' ? val : val * 100) : null;
  });

  // 构建 QuickChart 配置
  const chartConfig = {
    type: 'line',
    data: {
      labels: labels,
      datasets: [
        {
          label: 'Upper',
          data: upperData,
          borderColor: '#8b5cf6',
          backgroundColor: 'rgba(139, 92, 246, 0.1)',
          borderWidth: 2,
          pointRadius: 4,
          pointBackgroundColor: '#8b5cf6',
          fill: false
        },
        {
          label: 'Median',
          data: medianData,
          borderColor: '#10b981',
          backgroundColor: 'rgba(16, 185, 129, 0.1)',
          borderWidth: 3,
          pointRadius: 5,
          pointBackgroundColor: '#10b981',
          fill: false
        },
        {
          label: 'Lower',
          data: lowerData,
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59, 130, 246, 0.1)',
          borderWidth: 2,
          pointRadius: 4,
          pointBackgroundColor: '#3b82f6',
          fill: false
        }
      ]
    },
    options: {
      title: {
        display: true,
        text: `${indicator} Interquartile Range Trend`,
        fontSize: 14,
        fontColor: '#333'
      },
      legend: {
        position: 'bottom',
        labels: {
          fontSize: 11,
          usePointStyle: true
        }
      },
      scales: {
        yAxes: [{
          ticks: {
            callback: function(value) {
              return indicator === 'BR' ? value.toFixed(2) : value.toFixed(1) + '%';
            }
          },
          gridLines: {
            color: 'rgba(0,0,0,0.1)'
          }
        }],
        xAxes: [{
          gridLines: {
            display: false
          }
        }]
      }
    }
  };

  // URL encode 配置
  const chartUrl = `https://quickchart.io/chart?c=${encodeURIComponent(JSON.stringify(chartConfig))}&w=500&h=250&bkg=white`;

  return `
    <div style="margin: 20px 0; text-align: center;">
      <img src="${chartUrl}" alt="${indicator} Trend Chart" style="max-width: 100%; height: auto; border: 1px solid #ddd; border-radius: 4px;" />
      <p style="font-size: 11px; color: #666; margin-top: 8px; font-style: italic;">
        Chart: Interquartile range trend over the analysis period
      </p>
    </div>
  `;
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
    // 标题
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    // 粗体
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    // 列表项
    .replace(/^- (.+)$/gm, '<div class="company-item">• $1</div>')
    // 段落
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br>');

  return `<div>${html}</div>`;
}

/**
 * 格式化数值
 */
function formatValue(val, indicator) {
  if (val === null || val === undefined || isNaN(val)) return '-';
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

/**
 * 通过 Outlook 发送（Windows PowerShell）
 */
async function sendViaOutlook({ to, cc, subject, htmlBody, attachments }) {
  return new Promise((resolve, reject) => {
    console.log('📧 正在打开 Outlook（多年对比邮件）...');
    console.log(`   To: ${to || '(空)'}`);
    console.log(`   CC: ${cc || '(空)'}`);
    console.log(`   附件数: ${attachments?.length || 0}`);

    // 保存 HTML 到临时文件
    const tempHtmlPath = path.join(os.tmpdir(), `comparison_email_${Date.now()}.html`);
    fs.writeFileSync(tempHtmlPath, htmlBody, 'utf-8');

    // 构建附件添加代码
    let attachmentCode = '';
    if (attachments && attachments.length > 0) {
      for (const att of attachments) {
        const attPath = path.resolve(att.path || att).replace(/\\/g, '\\\\');
        attachmentCode += `$mail.Attachments.Add("${attPath}") | Out-Null\n`;
      }
    }

    const tempPsPath = path.join(os.tmpdir(), `send_comparison_email_${Date.now()}.ps1`);
    
    const psScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$outlook = New-Object -ComObject Outlook.Application
$mail = $outlook.CreateItem(0)
$mail.To = "${to || ''}"
${cc ? `$mail.CC = "${cc}"` : ''}
$mail.Subject = "${subject.replace(/"/g, '`"')}"
$htmlPath = "${tempHtmlPath.replace(/\\/g, '\\\\')}"
$mail.HTMLBody = Get-Content -Path $htmlPath -Raw -Encoding UTF8
${attachmentCode}
$mail.Display()
Write-Host "OK"
`;

    fs.writeFileSync(tempPsPath, '\ufeff' + psScript, 'utf-8');

    exec(`powershell -ExecutionPolicy Bypass -File "${tempPsPath}"`, { encoding: 'utf-8' }, (error, stdout, stderr) => {
      // 清理临时文件
      try {
        fs.unlinkSync(tempHtmlPath);
        fs.unlinkSync(tempPsPath);
      } catch (e) { /* ignore */ }

      if (error) {
        console.error('❌ Outlook 启动失败:', error.message);
        if (stderr) console.error('   stderr:', stderr);
        reject(error);
      } else {
        console.log('✅ Outlook 邮件窗口已打开（多年对比）');
        console.log('   请检查内容后手动发送');
        resolve({ success: true, method: 'outlook', status: 'draft_opened' });
      }
    });
  });
}

module.exports = {
  sendComparisonEmail,
  generateComparisonSubject,
  generateComparisonHtml,
  generateChangesHtml,
  generateQuartileTable,
  generateQuartileChart,
  markdownToHtml,
  formatValue,
  toFiscalYear
};