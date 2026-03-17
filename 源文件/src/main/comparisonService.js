/**
 * 多年对比分析服务 v2
 * 
 * 功能：
 * - 读取多个年度的 Exclusion Matrix 文件
 * - 只提取 Accepted 列打勾的公司（最终入选的可比公司）
 * - 使用 Vendor ID 作为匹配键（公司名可能变化）
 * - 关联 Raw Data 信息
 * - 对比公司变化（新增、剔除、保留）
 * - 分析四分位数趋势
 * - 公司稳定性分析
 */

const ExcelHandler = require('./excelHandler');
const preprocessor = require('./excelPreprocessor');
const path = require('path');

class ComparisonService {
  constructor() {
    this.excelHandler = new ExcelHandler();
  }

  /**
   * 执行多年对比分析
   * @param {Object} config - 配置
   * @param {Array} config.files - 文件列表 [{filePath, year}]
   * @param {string} config.indicator - 分析指标 (GM, OM, etc.)
   * @returns {Promise<Object>} 对比结果
   */
  async compare(config) {
    const { files, indicator } = config;

    console.log('\n' + '═'.repeat(60));
    console.log('📊 开始多年对比分析 (v2 - Accepted Only)');
    console.log('═'.repeat(60));
    console.log(`📁 文件数量: ${files.length}`);
    console.log(`📈 分析指标: ${indicator}`);

    try {
      // 1. 读取所有文件数据
      const yearsData = await this._readAllFiles(files);
      
      // 按年份降序排序
      yearsData.sort((a, b) => b.year - a.year);
      
      console.log(`\n✅ 成功读取 ${yearsData.length} 个年度数据`);
      yearsData.forEach(d => {
        console.log(`   FY${d.year + 1}: ${d.companies.length} 家入选公司 (Accepted)`);
      });

      // 2. 公司变化分析（基于 Vendor ID）
      const companyChanges = this._analyzeCompanyChanges(yearsData);
      
      // 3. 四分位数趋势分析
      const quartileTrends = this._analyzeQuartileTrends(yearsData, indicator);
      
      // 4. 公司稳定性分析
      const stabilityAnalysis = this._analyzeCompanyStability(yearsData);
      
      // 5. 生成摘要
      const summary = this._generateSummary(yearsData, companyChanges, quartileTrends, stabilityAnalysis);

      const result = {
        success: true,
        years: yearsData.map(d => d.year),
        indicator,
        companyChanges,
        quartileTrends,
        stabilityAnalysis,
        summary,
        rawData: yearsData  // 保留原始数据供 AI 分析
      };

      console.log('\n' + '═'.repeat(60));
      console.log('✅ 多年对比分析完成');
      console.log('═'.repeat(60));

      return result;

    } catch (error) {
      console.error('❌ 对比分析失败:', error.message);
      throw error;
    }
  }

  /**
   * 读取所有文件
   * @private
   */
  async _readAllFiles(files) {
    const yearsData = [];

    for (const file of files) {
      console.log(`\n📖 读取文件: ${path.basename(file.filePath)}`);
      
      // 预处理文件
      const preResult = await preprocessor.ensureReadable(file.filePath);
      const readablePath = preResult.path;
      
      if (preResult.repaired) {
        console.log('   🔧 已修复非标准格式');
      }

      // 读取 Excel 数据
      const excelData = await this.excelHandler.readFile(readablePath);
      
      // 提取入选公司列表（只提取 Accepted = ✓ 的）
      const companies = this._extractAcceptedCompanies(excelData);
      const year = file.year || excelData.years[0];

      // ========== 新增：提取被拒绝的公司 ==========
      const rejectedCompanies = this._extractRejectedCompanies(excelData);
      // ========== 新增结束 ==========

      console.log(`   ✓ 提取到 ${companies.length} 家入选公司`);
      // ========== 新增：打印 rejected 数量 ==========
      console.log(`   ✗ 提取到 ${rejectedCompanies.length} 家被拒绝公司`);
      // ========== 新增结束 ==========

      yearsData.push({
        year,
        filePath: file.filePath,
        fileName: path.basename(file.filePath),
        companies,
        companyCount: companies.length,
        // ========== 新增：rejected 公司数据 ==========
        rejectedCompanies,
        rejectedCount: rejectedCompanies.length,
        // ========== 新增结束 ==========
        dataframes: excelData.dataframes,
        availableMetrics: excelData.availableMetrics,
        allYears: excelData.years
      });
    }

    // 清理临时文件
    preprocessor.cleanup();
    
    // ========== 新增：标记最新年度文件 ==========
    if (yearsData.length > 0) {
      const maxYear = Math.max(...yearsData.map(d => d.year));
      yearsData.forEach(d => {
        d.isLatest = (d.year === maxYear);
      });
    }
    // ========== 新增结束 ==========
    return yearsData;
  }

  /**
   * 从 Exclusion Matrix 提取 Accepted 的公司，并关联 Raw Data
   * @private
   */
  _extractAcceptedCompanies(excelData) {
    const companies = [];
    
    const exclusionMatrix = excelData.dataframes['Exclusion Matrix'];
    const rawData = excelData.dataframes['Raw Data'];

    if (!exclusionMatrix || !exclusionMatrix.data) {
      console.warn('   ⚠️ Exclusion Matrix 为空');
      return companies;
    }

    // 构建 Raw Data 查找表（用 Vendor ID 作为键）
    const rawDataMap = new Map();
    if (rawData && rawData.data) {
      for (const row of rawData.data) {
        const vendorId = row['Vendor ID'];
        if (vendorId) {
          rawDataMap.set(String(vendorId).trim(), row);
        }
      }
    }

    // 遍历 Exclusion Matrix
    for (const row of exclusionMatrix.data) {
      // 检查 Accepted 列是否有值（打勾）
      const accepted = row['Accepted'];
      
      // Accepted 可能是 'X', 'x', '✓', true, 1 等
      const isAccepted = this._isAcceptedValue(accepted);
      
      if (!isAccepted) {
        continue;  // 跳过未入选的公司
      }

      const vendorId = row['Vendor ID'];
      const companyName = row['Company Name'];
      
      if (!vendorId && !companyName) {
        continue;  // 跳过无效行
      }

      // 从 Raw Data 获取更多信息
      const rawInfo = rawDataMap.get(String(vendorId).trim()) || {};

      companies.push({
        // 核心标识
        vendorId: String(vendorId || '').trim(),
        name: String(companyName || '').trim(),
        
        // Exclusion Matrix 信息
        dataVendor: row['Data Vendor'] || '',
        listingType: row['Listing Type'] || '',
        comments: row['Comments'] || '',
        
        // Raw Data 关联信息
        country: rawInfo['Country'] || '',
        website: rawInfo['Website'] || '',
        industryCodes: rawInfo['Industry Codes'] || '',
        
        // 原始行数据（供 AI 分析）
        _raw: {
          exclusionMatrix: row,
          rawData: rawInfo
        }
      });
    }

    return companies;
  }

  // ==========================================================================
  // 新增：提取被拒绝的公司
  // ==========================================================================
  /**
   * 从 Exclusion Matrix 提取 Rejected 的公司
   * - 遍历除固定列外的所有列，找到标记为 X 的列
   * - 列名作为拒绝分类，Comments 作为补充说明
   * @private
   */
  _extractRejectedCompanies(excelData) {
    const rejectedCompanies = [];
    
    // 固定列（不作为拒绝原因）
    const FIXED_COLUMNS = [
      'Data Vendor', 'Vendor ID', 'Company Name', 
      'Listing Type', 'Accepted', 'Comments'
    ];

    const exclusionMatrix = excelData.dataframes['Exclusion Matrix'];
    const rawData = excelData.dataframes['Raw Data'];

    if (!exclusionMatrix || !exclusionMatrix.data) {
      console.warn('   ⚠️ Exclusion Matrix 为空');
      return rejectedCompanies;
    }

    // 构建 Raw Data 查找表（用 Vendor ID 作为键）
    const rawDataMap = new Map();
    if (rawData && rawData.data) {
      for (const row of rawData.data) {
        const vendorId = row['Vendor ID'];
        if (vendorId) {
          rawDataMap.set(String(vendorId).trim(), row);
        }
      }
    }

    // 遍历 Exclusion Matrix
    for (const row of exclusionMatrix.data) {
      // 跳过 Accepted 的公司
      if (this._isAcceptedValue(row['Accepted'])) {
        continue;
      }

      const vendorId = row['Vendor ID'];
      const companyName = row['Company Name'];
      
      // 跳过无效行（没有 Vendor ID）
      if (!vendorId) {
        continue;
      }

      // 找到标记为 X 的拒绝原因列
      let rejectCategory = null;
      
      for (const [colName, value] of Object.entries(row)) {
        // 跳过固定列
        if (FIXED_COLUMNS.includes(colName)) continue;
        
        // 只认 X 标记
        if (this._isXMark(value)) {
          rejectCategory = colName;
          break;  // 每个公司只有一个拒绝原因
        }
      }

      // 如果找到了拒绝原因，记录该公司
      if (rejectCategory) {
        // 从 Raw Data 获取更多信息
        const rawInfo = rawDataMap.get(String(vendorId).trim()) || {};

        rejectedCompanies.push({
          // 核心标识
          vendorId: String(vendorId).trim(),
          name: String(companyName || '').trim(),
          
          // 拒绝相关
          rejectCategory,                        // 拒绝分类（列名）
          comments: row['Comments'] || '',       // 补充说明
          
          // Exclusion Matrix 其他信息
          dataVendor: row['Data Vendor'] || '',
          listingType: row['Listing Type'] || '',
          
          // Raw Data 关联信息
          country: rawInfo['Country'] || '',
          website: rawInfo['Website'] || '',
          industryCodes: rawInfo['Industry Codes'] || '',

          // 原始行数据（供 AI 分析）
          _raw: {
            exclusionMatrix: row,
            rawData: rawInfo
          }
        });
      }
    }

    return rejectedCompanies;
  }

  /**
   * 判断值是否为 X 标记
   * @private
   */
  _isXMark(value) {
    if (value === null || value === undefined || value === '') {
      return false;
    }
    const strValue = String(value).trim().toLowerCase();
    return strValue === 'x';
  }
  // ==========================================================================
  // 新增结束
  // ==========================================================================

  /**
   * 判断 Accepted 值是否表示"入选"
   * @private
   */
  _isAcceptedValue(value) {
    if (value === null || value === undefined || value === '') {
      return false;
    }
    
    // 布尔值
    if (typeof value === 'boolean') {
      return value;
    }
    
    // 数字（1 = true）
    if (typeof value === 'number') {
      return value === 1;
    }
    
    // 字符串
    const strValue = String(value).trim().toLowerCase();
    
    // 常见的"是"标记
    const acceptedMarkers = ['x', '✓', '✔', 'yes', 'true', '1', 'y', '是'];
    return acceptedMarkers.includes(strValue);
  }

  /**
   * 分析公司变化（基于 Vendor ID）
   * @private
   */
  _analyzeCompanyChanges(yearsData) {
    if (yearsData.length < 2) {
      return { yearOverYear: [], overall: {} };
    }

    const yearOverYear = [];
    
    // 逐年对比
    for (let i = 0; i < yearsData.length - 1; i++) {
      const current = yearsData[i];
      const previous = yearsData[i + 1];
      
      // 使用 Vendor ID 作为匹配键
      const currentIds = new Map(current.companies.map(c => [c.vendorId, c]));
      const previousIds = new Map(previous.companies.map(c => [c.vendorId, c]));

      const currentIdSet = new Set(currentIds.keys());
      const previousIdSet = new Set(previousIds.keys());

      // 新增的公司
      const addedIds = [...currentIdSet].filter(id => !previousIdSet.has(id));
      const added = addedIds.map(id => {
        const company = currentIds.get(id);
        return {
          vendorId: id,
          name: company.name,
          country: company.country,
          comments: company.comments
        };
      });

      // 剔除的公司
      const removedIds = [...previousIdSet].filter(id => !currentIdSet.has(id));
      const removed = removedIds.map(id => {
        const company = previousIds.get(id);
        return {
          vendorId: id,
          name: company.name,
          country: company.country,
          comments: company.comments
        };
      });

      // 保留的公司
      const retainedIds = [...currentIdSet].filter(id => previousIdSet.has(id));
      const retained = retainedIds.map(id => {
        const currentCompany = currentIds.get(id);
        const previousCompany = previousIds.get(id);
        return {
          vendorId: id,
          name: currentCompany.name,
          previousName: previousCompany.name,
          nameChanged: currentCompany.name !== previousCompany.name,
          country: currentCompany.country
        };
      });

      // 检测公司名变化
      const nameChanges = retained.filter(c => c.nameChanged);

      yearOverYear.push({
        from: previous.year,
        to: current.year,
        added,
        removed,
        retained,
        nameChanges,
        addedCount: added.length,
        removedCount: removed.length,
        retainedCount: retained.length,
        nameChangeCount: nameChanges.length,
        changeRate: ((added.length + removed.length) / previousIdSet.size * 100).toFixed(1) + '%'
      });
    }

    // 整体分析（首尾年度对比）
    const oldest = yearsData[yearsData.length - 1];
    const newest = yearsData[0];
    
    const oldestIds = new Set(oldest.companies.map(c => c.vendorId));
    const newestIds = new Set(newest.companies.map(c => c.vendorId));

    const survivedCount = [...newestIds].filter(id => oldestIds.has(id)).length;

    const overall = {
      fromYear: oldest.year,
      toYear: newest.year,
      totalYears: yearsData.length,
      startCount: oldest.companies.length,
      endCount: newest.companies.length,
      netChange: newest.companies.length - oldest.companies.length,
      survivedFromStart: survivedCount,
      survivalRate: ((survivedCount / oldestIds.size) * 100).toFixed(1) + '%'
    };

    return { yearOverYear, overall };
  }

  /**
   * 分析四分位数趋势
   * @private
   */
  _analyzeQuartileTrends(yearsData, indicator) {
    const trends = {
      upper: [],
      median: [],
      lower: [],
      iqr: []  // 四分位距
    };

    for (const yearData of yearsData) {
      // 获取指标 sheet
      const metricSheet = this._getMetricSheet(yearData.dataframes, indicator);
      if (!metricSheet) {
        console.log(`   ⚠️ FY${yearData.year} 未找到 ${indicator} 数据`);
        continue;
      }

      // 只提取入选公司的指标值（基于 Vendor ID 或 Company Name）
      const acceptedVendorIds = new Set(yearData.companies.map(c => c.vendorId));
      const acceptedNames = new Set(yearData.companies.map(c => c.name));
      
      const values = this._extractAcceptedMetricValues(
        metricSheet, 
        'Wtd. Avg.', 
        acceptedVendorIds,
        acceptedNames
      );
      
      if (values.length === 0) {
        console.log(`   ⚠️ FY${yearData.year} ${indicator} 入选公司数据为空`);
        continue;
      }

      // 计算四分位数
      const quartiles = this._calculateQuartiles(values);
      
      trends.upper.push({ year: yearData.year, value: quartiles.upper });
      trends.median.push({ year: yearData.year, value: quartiles.median });
      trends.lower.push({ year: yearData.year, value: quartiles.lower });
      trends.iqr.push({ year: yearData.year, value: quartiles.upper - quartiles.lower });
    }

    // 计算趋势方向
    const trendDirection = this._calculateTrendDirection(trends.median);

    return {
      ...trends,
      trendDirection,
      analysis: this._generateQuartileAnalysis(trends, trendDirection)
    };
  }

  /**
   * 获取指标 sheet
   * @private
   */
  _getMetricSheet(dataframes, indicator) {
    const metricToSheet = {
      'GM': ['GM'],
      'OM': ['OM', 'OM(ROS)', 'ROS'],
      'BR': ['BR'],
      'CP': ['CP'],
      'FCMU': ['FCMU'],
      'ROCE': ['ROCE']
    };

    const possibleNames = metricToSheet[indicator] || [indicator];

    for (const [sheetName, data] of Object.entries(dataframes)) {
      const isMatch = possibleNames.some(possible => 
        sheetName === possible || 
        sheetName.startsWith(possible + '(')
      );
      
      if (isMatch) {
        return data;
      }
    }

    return null;
  }

  /**
   * 提取入选公司的指标数值
   * @private
   */
  _extractAcceptedMetricValues(metricSheet, columnName, acceptedVendorIds, acceptedNames) {
    const values = [];
    
    for (const row of metricSheet.data) {
      const vendorId = row['Vendor ID'];
      const companyName = row['Company Name'];
      
      // 检查是否是入选公司
      const isAccepted = 
        (vendorId && acceptedVendorIds.has(String(vendorId).trim())) ||
        (companyName && acceptedNames.has(String(companyName).trim()));
      
      if (!isAccepted) {
        continue;
      }
      
      const val = row[columnName];
      if (val === null || val === undefined || val === '') continue;
      
      let numVal;
      if (typeof val === 'string' && val.includes('%')) {
        numVal = parseFloat(val.replace('%', '')) / 100;
      } else {
        numVal = parseFloat(val);
      }
      
      if (!isNaN(numVal)) {
        values.push(numVal);
      }
    }
    
    return values.sort((a, b) => a - b);
  }

  /**
   * 计算四分位数
   * @private
   */
  _calculateQuartiles(sortedValues) {
    const getPercentile = (arr, p) => {
      const index = (arr.length - 1) * p;
      const lower = Math.floor(index);
      const upper = Math.ceil(index);
      const weight = index % 1;
      
      if (lower === upper) return arr[lower];
      return arr[lower] * (1 - weight) + arr[upper] * weight;
    };

    return {
      upper: getPercentile(sortedValues, 0.75),
      median: getPercentile(sortedValues, 0.50),
      lower: getPercentile(sortedValues, 0.25)
    };
  }

  /**
   * 计算趋势方向
   * @private
   */
  _calculateTrendDirection(medianData) {
    if (medianData.length < 2) return 'insufficient_data';
    
    // 按年份排序（升序，看趋势）
    const sorted = [...medianData].sort((a, b) => a.year - b.year);
    
    const first = sorted[0].value;
    const last = sorted[sorted.length - 1].value;
    const change = last - first;
    const changePercent = (change / first) * 100;

    if (Math.abs(changePercent) < 5) return 'stable';
    return change > 0 ? 'increasing' : 'decreasing';
  }

  /**
   * 生成四分位数分析文字
   * @private
   */
  _generateQuartileAnalysis(trends, trendDirection) {
    if (trends.median.length < 2) {
      return '数据不足，无法进行趋势分析';
    }

    const sorted = [...trends.median].sort((a, b) => a.year - b.year);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const change = ((last.value - first.value) * 100).toFixed(2);

    const directionText = {
      'increasing': '上升',
      'decreasing': '下降',
      'stable': '稳定'
    }[trendDirection] || '变化';

    return `从 FY${first.year + 1} 到 FY${last.year + 1}，中位数${directionText}了 ${Math.abs(change)}%` +
           `（${(first.value * 100).toFixed(2)}% → ${(last.value * 100).toFixed(2)}%）`;
  }

  /**
   * 分析公司稳定性（基于 Vendor ID）
   * @private
   */
  _analyzeCompanyStability(yearsData) {
    const companyAppearances = new Map();  // vendorId -> 出现信息
    const totalYears = yearsData.length;

    // 统计每家公司出现的年份
    for (const yearData of yearsData) {
      for (const company of yearData.companies) {
        const vendorId = company.vendorId;
        if (!companyAppearances.has(vendorId)) {
          companyAppearances.set(vendorId, {
            vendorId,
            names: new Set(),  // 可能有多个名称（名称变化）
            country: company.country,
            industryCodes: company.industryCodes,
            website: company.website,
            dataVendor: company.dataVendor,
            listingType: company.listingType,
            comments: company.comments,
            years: []
          });
        }
        const info = companyAppearances.get(vendorId);
        info.names.add(company.name);
        info.years.push(yearData.year);
        // 更新信息（取最新的）
        if (company.country) info.country = company.country;
        if (company.industryCodes) info.industryCodes = company.industryCodes;
        if (company.comments) info.comments = company.comments;
      }
    }

    // 分类
    const coreCompanies = [];      // 全部年度都出现
    const frequentCompanies = [];  // 出现超过一半年度
    const occasionalCompanies = []; // 只出现一次或两次
    const volatileCompanies = [];  // 进进出出（非连续出现）

    for (const [vendorId, data] of companyAppearances) {
      const appearanceCount = data.years.length;
      const years = data.years.sort((a, b) => b - a);
      const namesArray = [...data.names];
      
      const companyInfo = {
        vendorId,
        name: namesArray[namesArray.length - 1],  // 最新名称
        allNames: namesArray,
        hasNameChange: namesArray.length > 1,
        country: data.country || '',
        industryCodes: data.industryCodes || '',
        website: data.website || '',
        dataVendor: data.dataVendor || '',
        listingType: data.listingType || '',
        comments: data.comments || '',
        appearanceCount,
        years,
        appearanceRate: ((appearanceCount / totalYears) * 100).toFixed(0) + '%'
      };

      if (appearanceCount === totalYears) {
        coreCompanies.push(companyInfo);
      } else if (appearanceCount > totalYears / 2) {
        frequentCompanies.push(companyInfo);
      } else if (appearanceCount <= 2) {
        occasionalCompanies.push(companyInfo);
      }
      
      // 检测是否为波动公司（非连续出现）
      if (appearanceCount > 1 && appearanceCount < totalYears) {
        const sortedYears = [...years].sort((a, b) => a - b);
        let isConsecutive = true;
        for (let i = 1; i < sortedYears.length; i++) {
          if (sortedYears[i] - sortedYears[i - 1] !== 1) {
            isConsecutive = false;
            break;
          }
        }
        if (!isConsecutive) {
          volatileCompanies.push(companyInfo);
        }
      }
    }

    return {
      totalCompaniesEverAppeared: companyAppearances.size,
      coreCompanies: coreCompanies.sort((a, b) => a.name.localeCompare(b.name)),
      frequentCompanies: frequentCompanies.sort((a, b) => b.appearanceCount - a.appearanceCount),
      occasionalCompanies: occasionalCompanies.sort((a, b) => a.name.localeCompare(b.name)),
      volatileCompanies,
      coreRate: ((coreCompanies.length / companyAppearances.size) * 100).toFixed(1) + '%'
    };
  }

  /**
   * 生成分析摘要
   * @private
   */
  _generateSummary(yearsData, companyChanges, quartileTrends, stabilityAnalysis) {
    const newest = yearsData[0];
    const oldest = yearsData[yearsData.length - 1];
    const companyCounts = {};
    yearsData.forEach(d => {
      companyCounts[d.year] = d.companyCount;
    });



    return {
      period: `FY${oldest.year + 1} - FY${newest.year + 1}`,
      totalYears: yearsData.length,
      companyCounts,
      
      // 最新年度信息
      latestYear: newest.year,
      latestCompanyCount: newest.companyCount,
      
      // 公司变化摘要
      overallNetChange: companyChanges.overall.netChange,
      overallSurvivalRate: companyChanges.overall.survivalRate,
      
      // 稳定性摘要
      coreCompanyCount: stabilityAnalysis.coreCompanies.length,
      coreCompanyRate: stabilityAnalysis.coreRate,
      
      // 趋势摘要
      trendDirection: quartileTrends.trendDirection,
      trendAnalysis: quartileTrends.analysis,

      // 用于 AI 分析的关键数据点
      keyInsights: this._generateKeyInsights(yearsData, companyChanges, quartileTrends, stabilityAnalysis, yearsData)
    };
  }

  /**
   * 生成关键洞察（供 AI 分析）
   * @private
   */
  _generateKeyInsights(yearsData, companyChanges, quartileTrends, stabilityAnalysis,rawYearsData) {
    const insights = [];

    // 公司池稳定性
    if (stabilityAnalysis.coreCompanies.length > 0) {
      const coreRate = parseFloat(stabilityAnalysis.coreRate);
      if (coreRate >= 50) {
        insights.push(`可比公司池较为稳定，${stabilityAnalysis.coreCompanies.length} 家公司连续 ${yearsData.length} 年入选（占比 ${stabilityAnalysis.coreRate}）`);
      } else {
        insights.push(`可比公司池变动较大，仅 ${stabilityAnalysis.coreCompanies.length} 家公司连续入选（占比 ${stabilityAnalysis.coreRate}）`);
      }
    }

    // 年度变化
    if (companyChanges.yearOverYear.length > 0) {
      const latestChange = companyChanges.yearOverYear[0];
      if (latestChange.addedCount > 0 || latestChange.removedCount > 0) {
        insights.push(`最新年度（FY${latestChange.to + 1}）新增 ${latestChange.addedCount} 家、剔除 ${latestChange.removedCount} 家公司`);
      }
      
      // 公司名变化
      if (latestChange.nameChangeCount > 0) {
        insights.push(`${latestChange.nameChangeCount} 家公司名称发生变化（Vendor ID 不变）`);
      }
    }

    // 四分位数趋势
    if (quartileTrends.trendDirection !== 'insufficient_data') {
      insights.push(quartileTrends.analysis);
    }

    // ========== 新增：剔除原因统计 ==========
    if (companyChanges.yearOverYear.length > 0 && rawYearsData) {
      const latestChange = companyChanges.yearOverYear[0];
      if (latestChange.removed.length > 0) {
        const latestYearData = rawYearsData.find(d => d.year === latestChange.to);
        const rejectedMap = new Map(
          (latestYearData?.rejectedCompanies || []).map(c => [c.vendorId, c])
        );
        
        // 统计拒绝原因
        const reasonStats = {};
        for (const company of latestChange.removed) {
          const rejectInfo = rejectedMap.get(company.vendorId);
          const reason = rejectInfo?.rejectCategory || '不在定量筛选数据库中';
          reasonStats[reason] = (reasonStats[reason] || 0) + 1;
        }
        
        // 生成描述
        const reasonText = Object.entries(reasonStats)
          .map(([reason, count]) => `${reason} (${count}家)`)
          .join('、');
        insights.push(`剔除原因分布：${reasonText}`);
      }
    }
    // ========== 新增结束 ==========
    // IQR 变化
    //insights.push(`四分位距从 ${(iqrFirst * 100).toFixed(2)}% 变为 ${(iqrLast * 100).toFixed(2)}%`);
    //if (quartileTrends.iqr.length >= 2) {
    //  const iqrSorted = [...quartileTrends.iqr].sort((a, b) => a.year - b.year);
    //  const iqrFirst = iqrSorted[0].value;
    //  const iqrLast = iqrSorted[iqrSorted.length - 1].value;
    //  const iqrChange = ((iqrLast - iqrFirst) / iqrFirst * 100).toFixed(1);
      
    //  if (Math.abs(iqrChange) > 10) {
    //    const direction = iqrChange > 0 ? '扩大' : '收窄';
    //    insights.push(`四分位距${direction}了 ${Math.abs(iqrChange)}%，表明可比公司利润率分布${iqrChange > 0 ? '更加分散' : '趋于集中'}`);
    //  }
    //}

    return insights;
  }
}

module.exports = ComparisonService;