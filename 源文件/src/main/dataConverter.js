/**
 * 数据转换器
 * 将 excelHandler 的输出转换为 aiService 需要的格式
 */

/**
 * 查找指标对应的实际 sheet 数据
 * @param {Object} dataframes - 所有的 dataframes
 * @param {string} indicator - 指标名称 (GM, OM, BR, CP, FCMU, ROCE)
 * @returns {Object|null} { sheetName, data } 或 null
 */
function findIndicatorData(dataframes, indicator) {
  // 指标名称到可能的 sheet 名称的映射
  const metricToSheet = {
    'GM': ['GM'],
    'OM': ['OM', 'OM(ROS)', 'ROS'],
    'BR': ['BR'],
    'CP': ['CP'],
    'FCMU': ['FCMU'],
    'ROCE': ['ROCE']
  };

  // 获取可能的 sheet 名称列表
  const possibleNames = metricToSheet[indicator] || [indicator];

  for (const [sheetName, data] of Object.entries(dataframes)) {
    // 检查是否匹配任何可能的名称
    const isMatch = possibleNames.some(possible => 
      sheetName === possible || 
      sheetName.startsWith(possible + '(') ||
      sheetName === `${possible}(ROS)`
    );
    
    if (isMatch) {
      console.log(`✅ 指标 ${indicator} 匹配到 sheet: ${sheetName}`);
      return { sheetName, data };
    }
  }

  return null;
}

/**
 * 从 Industry Codes 中提取 SIC code
 * @param {string} industryCodes - Industry Codes 字符串，如 "SIC:5311, NAICS:..."
 * @returns {string} SIC code 或空字符串
 */
function extractSICCode(industryCodes) {
  if (!industryCodes) return '';
  const match = String(industryCodes).match(/SIC:(\d+)/);
  return match ? match[1] : '';
}

/**
 * 转换为 AI 服务格式
 * @param {Object} excelData - excelHandler.readFile() 的输出
 * @param {string} indicator - 选择的指标 (GM, OM, BR, CP, FCMU, ROCE)
 * @returns {Object} AI 服务需要的格式
 */
function convertForAI(excelData, indicator) {
  // 查找指标对应的实际 sheet
  const found = findIndicatorData(excelData.dataframes, indicator);
  
  if (!found) {
    const availableSheets = Object.keys(excelData.dataframes).join(', ');
    throw new Error(`指标 ${indicator} 不存在。可用的 sheets: ${availableSheets}`);
  }

  const indicatorData = found.data;
  
  // 获取 Exclusion Matrix 数据（用于关联 Comments）
  const exclusionMatrix = excelData.dataframes['Exclusion Matrix'];
  
  // 获取 Raw Data（用于关联 Country 和 SIC code）
  const rawData = excelData.dataframes['Raw Data'];
  
  // 提取公司列表（包含 Comments, Country, SIC code）
  const companies = extractCompanies(indicatorData, exclusionMatrix, rawData);
  
  // 动态提取年份（从列名中提取）
  const years = extractYears(indicatorData.columns);
  
  // 计算四分位数
  const quartiles = calculateQuartiles(indicatorData, years, indicator);
  
  // 提取每家公司的指标数据（包含 Country, SIC code）
  const companyData = extractCompanyData(indicatorData, years, indicator, rawData);
  
  // ========== 新增：提取被拒绝的公司（对齐多年对比功能）==========
  const rejectedCompanies = extractRejectedCompanies(excelData);
  // ========== 新增结束 ==========
  
  return {
    companies: companies,
    years: years,
    quartiles: quartiles,
    companyData: companyData,
    rejectedCompanies: rejectedCompanies  // 新增
  };
}

/**
 * 提取公司列表（关联 Exclusion Matrix 的 Comments 和 Raw Data 的 Country/SIC）
 * @private
 */
function extractCompanies(indicatorData, exclusionMatrix, rawData) {
  // 构建 Company Name -> Comments 的映射
  const commentsMap = {};
  
  if (exclusionMatrix && exclusionMatrix.data) {
    for (const row of exclusionMatrix.data) {
      const companyName = row['Company Name'];
      const comments = row['Comments'];
      
      if (companyName && comments) {
        commentsMap[String(companyName).trim()] = String(comments).trim();
      }
    }
  }
  
  // 构建 Company Name -> { country, sicCode } 的映射
  const rawDataMap = {};
  
  if (rawData && rawData.data) {
    for (const row of rawData.data) {
      const companyName = row['Company Name'];
      if (companyName) {
        const cleanName = String(companyName).trim();
        rawDataMap[cleanName] = {
          country: row['Country'] || '',
          sicCode: extractSICCode(row['Industry Codes'])
        };
      }
    }
  }
  
  // 提取公司列表并关联所有信息
  return indicatorData.data.map(row => {
    const name = row['Company Name'];
    const cleanName = name ? String(name).trim() : '';
    const rawInfo = rawDataMap[cleanName] || {};
    
    return {
      name: cleanName,
      comment: commentsMap[cleanName] || null,
      country: rawInfo.country || '',
      sicCode: rawInfo.sicCode || ''
    };
  });
}

/**
 * 提取每家公司的指标数据（包含 Country, SIC code）
 * @private
 */
function extractCompanyData(indicatorData, years, indicator, rawData) {
  // 构建 Company Name -> { country, sicCode } 的映射
  const rawDataMap = {};
  
  if (rawData && rawData.data) {
    for (const row of rawData.data) {
      const companyName = row['Company Name'];
      if (companyName) {
        const cleanName = String(companyName).trim();
        rawDataMap[cleanName] = {
          country: row['Country'] || '',
          sicCode: extractSICCode(row['Industry Codes'])
        };
      }
    }
  }
  
  return indicatorData.data.map(row => {
    const companyName = row['Company Name'];
    const cleanName = companyName ? String(companyName).trim() : '';
    const wtdAvg = parseNumericValue(row['Wtd. Avg.']);
    const rawInfo = rawDataMap[cleanName] || {};
    
    // 提取每年数据
    const yearlyData = {};
    for (const year of years) {
      yearlyData[year] = parseNumericValue(row[String(year)]);
    }
    
    return {
      name: cleanName,
      wtdAvg: wtdAvg,
      yearly: yearlyData,
      country: rawInfo.country || '',
      sicCode: rawInfo.sicCode || ''
    };
  });
}

/**
 * 解析数值（处理百分比格式）
 * @private
 */
function parseNumericValue(val) {
  if (val === null || val === undefined || val === '') return null;
  
  if (typeof val === 'string' && val.includes('%')) {
    return parseFloat(val.replace('%', '')) / 100;
  }
  return parseFloat(val);
}

/**
 * 动态提取年份列
 * @private
 */
function extractYears(columns) {
  const years = [];
  
  for (const col of columns) {
    // 检查列名是否为年份（4位数字）
    if (/^\d{4}$/.test(String(col))) {
      years.push(parseInt(col));
    }
  }
  
  // 按年份排序（升序）
  years.sort((a, b) => a - b);
  
  return years;
}

/**
 * 计算四分位数
 * @private
 */
function calculateQuartiles(indicatorData, years, indicator) {
  const result = {
    [indicator]: {
      upper: {},
      median: {},
      lower: {}
    }
  };
  
  // 为 Wtd. Avg. 和每个年份计算四分位数
  const columns = ['Wtd. Avg.', ...years.map(y => String(y))];
  
  for (const col of columns) {
    const values = indicatorData.data
      .map(row => {
        const val = row[col];
        if (val === null || val === undefined || val === '') return null;
        
        // 处理百分比格式
        if (typeof val === 'string' && val.includes('%')) {
          return parseFloat(val.replace('%', '')) / 100;
        }
        return parseFloat(val);
      })
      .filter(val => val !== null && !isNaN(val))
      .sort((a, b) => a - b);
    
    if (values.length > 0) {
      result[indicator].upper[col] = getPercentile(values, 0.75);
      result[indicator].median[col] = getPercentile(values, 0.50);
      result[indicator].lower[col] = getPercentile(values, 0.25);
    }
  }
  
  // 添加 weighted 键（指向 Wtd. Avg.）
  if (result[indicator].upper['Wtd. Avg.'] !== undefined) {
    result[indicator].upper.weighted = result[indicator].upper['Wtd. Avg.'];
    result[indicator].median.weighted = result[indicator].median['Wtd. Avg.'];
    result[indicator].lower.weighted = result[indicator].lower['Wtd. Avg.'];
  }
  
  return result;
}

/**
 * 计算百分位数
 * @private
 */
function getPercentile(sortedArray, percentile) {
  const index = (sortedArray.length - 1) * percentile;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  const weight = index % 1;

  if (lower === upper) {
    return sortedArray[lower];
  }

  return sortedArray[lower] * (1 - weight) + sortedArray[upper] * weight;
}

/**
 * 格式化数据摘要（用于 AI prompt）
 * @param {Object} aiData - convertForAI() 的输出
 * @param {string} indicator - 指标名称
 * @param {string} language - 语言 ('cn' 或 'en')
 * @returns {string} 格式化的数据摘要
 */
function formatDataSummary(aiData, indicator, language = 'cn') {
  const lines = [];
  
  // 格式化数值的辅助函数
  const formatValue = (val) => {
    if (typeof val === 'number') {
      return indicator === 'BR' 
        ? val.toFixed(2)  // BR 不是百分比
        : `${(val * 100).toFixed(2)}%`;  // 其他指标是百分比
    }
    return val;
  };
  
  if (language === 'cn') {
    // 基本信息
    lines.push(`可比公司数量: ${aiData.companies.length}`);
    
    if (aiData.years.length > 0) {
      lines.push(`数据年度: ${aiData.years.join(', ')}`);
    }
    
    // 四分位数
    const quartiles = aiData.quartiles[indicator];
    if (quartiles) {
      lines.push('');
      lines.push('【四分位数区间】');
      if (quartiles.upper.weighted !== undefined) {
        lines.push(`上四分位数 (Q3): ${formatValue(quartiles.upper.weighted)}`);
      }
      if (quartiles.median.weighted !== undefined) {
        lines.push(`中位数 (Q2): ${formatValue(quartiles.median.weighted)}`);
      }
      if (quartiles.lower.weighted !== undefined) {
        lines.push(`下四分位数 (Q1): ${formatValue(quartiles.lower.weighted)}`);
      }
    }
    
    // 公司详细信息（包含 Comments, Country, SIC code）
    if (aiData.companies.length > 0) {
      lines.push('');
      lines.push('【可比公司详情】');
      lines.push('以下是全部可比公司及其业务描述（如有）：');
      lines.push('');
      
      for (let i = 0; i < aiData.companies.length; i++) {
        const company = aiData.companies[i];
        const data = aiData.companyData ? aiData.companyData[i] : null;
        
        lines.push(`${i + 1}. ${company.name}`);
        
        // 显示国家和 SIC code
        if (company.country || company.sicCode) {
          const locationInfo = [company.country, company.sicCode ? `SIC: ${company.sicCode}` : ''].filter(Boolean).join(', ');
          lines.push(`   - 地区/行业: ${locationInfo}`);
        }
        
        // 显示加权平均值
        if (data && data.wtdAvg !== null) {
          lines.push(`   - 加权平均${indicator}: ${formatValue(data.wtdAvg)}`);
        }
        
        // 显示业务描述（来自 Exclusion Matrix 的 Comments）
        if (company.comment) {
          lines.push(`   - 业务描述: ${company.comment}`);
        } else {
          lines.push(`   - 业务描述: (无)`);
        }
      }
    }
    
  } else {
    // English version
    lines.push(`Number of Comparable Companies: ${aiData.companies.length}`);
    
    if (aiData.years.length > 0) {
      lines.push(`Data Years: ${aiData.years.join(', ')}`);
    }
    
    const quartiles = aiData.quartiles[indicator];
    if (quartiles) {
      lines.push('');
      lines.push('【Interquartile Range】');
      if (quartiles.upper.weighted !== undefined) {
        lines.push(`Upper Quartile (Q3): ${formatValue(quartiles.upper.weighted)}`);
      }
      if (quartiles.median.weighted !== undefined) {
        lines.push(`Median (Q2): ${formatValue(quartiles.median.weighted)}`);
      }
      if (quartiles.lower.weighted !== undefined) {
        lines.push(`Lower Quartile (Q1): ${formatValue(quartiles.lower.weighted)}`);
      }
    }
    
    // Company details with Comments, Country, SIC code
    if (aiData.companies.length > 0) {
      lines.push('');
      lines.push('【Comparable Company Details】');
      lines.push('Below are all comparable companies with their business descriptions (if available):');
      lines.push('');
      
      for (let i = 0; i < aiData.companies.length; i++) {
        const company = aiData.companies[i];
        const data = aiData.companyData ? aiData.companyData[i] : null;
        
        lines.push(`${i + 1}. ${company.name}`);
        
        // Show country and SIC code
        if (company.country || company.sicCode) {
          const locationInfo = [company.country, company.sicCode ? `SIC: ${company.sicCode}` : ''].filter(Boolean).join(', ');
          lines.push(`   - Location/Industry: ${locationInfo}`);
        }
        
        if (data && data.wtdAvg !== null) {
          lines.push(`   - Weighted Avg ${indicator}: ${formatValue(data.wtdAvg)}`);
        }
        
        if (company.comment) {
          lines.push(`   - Business Description: ${company.comment}`);
        } else {
          lines.push(`   - Business Description: (N/A)`);
        }
      }
    }
  }
  
  return lines.join('\n');
}

/**
 * 验证转换后的数据
 * @param {Object} aiData - convertForAI() 的输出
 * @returns {Object} 验证结果
 */
function validateAIData(aiData) {
  const issues = [];
  
  // 检查公司数量
  if (!aiData.companies || aiData.companies.length === 0) {
    issues.push('没有可比公司数据');
  }
  
  // 检查年份
  if (!aiData.years || aiData.years.length === 0) {
    issues.push('没有年份数据');
  }
  
  // 检查四分位数
  if (!aiData.quartiles || Object.keys(aiData.quartiles).length === 0) {
    issues.push('没有四分位数数据');
  } else {
    const indicator = Object.keys(aiData.quartiles)[0];
    const q = aiData.quartiles[indicator];
    
    if (!q.upper || !q.median || !q.lower) {
      issues.push('四分位数数据不完整');
    }
  }
  
  // 检查 Comments 覆盖率
  if (aiData.companies && aiData.companies.length > 0) {
    const withComments = aiData.companies.filter(c => c.comment).length;
    if (withComments === 0) {
      issues.push('所有公司都缺少业务描述（Comments）');
    } else if (withComments < aiData.companies.length) {
      issues.push(`${aiData.companies.length - withComments}/${aiData.companies.length} 家公司缺少业务描述`);
    }
    
    // 检查 Country 覆盖率
    const withCountry = aiData.companies.filter(c => c.country).length;
    if (withCountry === 0) {
      issues.push('所有公司都缺少国家信息（可能 Raw Data sheet 不存在）');
    }
  }
  
  return {
    valid: issues.length === 0,
    issues: issues
  };
}

// ==========================================================================
// 新增：提取被拒绝的公司（对齐多年对比 comparisonService._extractRejectedCompanies）
// ==========================================================================

/**
 * 从 Exclusion Matrix 提取 Rejected 的公司及剔除原因
 * - 遍历除固定列外的所有列，找到标记为 X 的列
 * - 列名作为拒绝分类，Comments 作为补充说明
 * @param {Object} excelData - excelHandler.readFile() 的输出
 * @returns {Array} 被拒绝的公司列表
 */
function extractRejectedCompanies(excelData) {
  const rejectedCompanies = [];

  const FIXED_COLUMNS = [
    'Data Vendor', 'Vendor ID', 'Company Name',
    'Listing Type', 'Accepted', 'Comments'
  ];

  const exclusionMatrix = excelData.dataframes['Exclusion Matrix'];
  const rawData = excelData.dataframes['Raw Data'];

  if (!exclusionMatrix || !exclusionMatrix.data) {
    return rejectedCompanies;
  }

  // 构建 Raw Data 查找表
  const rawDataMap = new Map();
  if (rawData && rawData.data) {
    for (const row of rawData.data) {
      const vendorId = row['Vendor ID'];
      if (vendorId) {
        rawDataMap.set(String(vendorId).trim(), row);
      }
    }
  }

  for (const row of exclusionMatrix.data) {
    // 跳过 Accepted 的公司
    const accepted = row['Accepted'];
    const isAccepted = ['X', 'x', '✓', '√', 'Y', 'y', 'TRUE', 'true', '1', 1, true].includes(accepted);
    if (isAccepted) continue;

    const vendorId = row['Vendor ID'];
    const companyName = row['Company Name'];
    if (!vendorId && !companyName) continue;

    // 找标记为 X 的列 → 列名 = 拒绝分类
    let rejectCategory = null;
    for (const [colName, value] of Object.entries(row)) {
      if (FIXED_COLUMNS.includes(colName)) continue;
      if (['X', 'x'].includes(String(value).trim())) {
        rejectCategory = colName;
        break;
      }
    }

    // 没有标记 X 的列就跳过（可能是汇总行等）
    if (!rejectCategory) continue;

    // 关联 Raw Data
    const rawInfo = rawDataMap.get(String(vendorId).trim()) || {};

    rejectedCompanies.push({
      vendorId: String(vendorId || '').trim(),
      name: String(companyName || '').trim(),
      rejectCategory,
      comments: row['Comments'] || '',
      dataVendor: row['Data Vendor'] || '',
      listingType: row['Listing Type'] || '',
      country: rawInfo['Country'] || '',
      industryCodes: rawInfo['Industry Codes'] || '',
      sicCode: extractSICCode(rawInfo['Industry Codes'])
    });
  }

  console.log(`   ✗ 提取到 ${rejectedCompanies.length} 家被拒绝公司`);
  return rejectedCompanies;
}

module.exports = {
  convertForAI,
  findIndicatorData,
  formatDataSummary,
  validateAIData,
  extractYears,
  calculateQuartiles,
  extractSICCode,
  extractRejectedCompanies  // 新增
};