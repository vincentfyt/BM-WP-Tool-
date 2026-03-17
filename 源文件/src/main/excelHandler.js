/**
 * Excel文件处理模块 v2
 * 用于转让定价可比公司分析的数据提取
 * 
 * v2 修复：处理重复列名问题（如 FCMU sheet 中有多组相同年份列）
 */

const XLSX = require('xlsx');
const path = require('path');
const fs = require('fs');

// 引入预处理器（修复非标准 Excel 文件）
const preprocessor = require('./excelPreprocessor');

class ExcelHandler {
  constructor() {
    // 允许的指标 sheet 名称
    this.allowedSheets = [
      'GM', 'OM(ROS)', 'BR', 'CP', 'FCMU', 'ROCE', 
      'Raw Data', 'Averages', 'Exclusion Matrix'
    ];
    
    // 财务指标 sheet 列表（用于年份检测和指标筛选）
    this.metricSheetNames = ['GM', 'OM', 'OM(ROS)', 'ROS', 'BR', 'CP', 'FCMU', 'ROCE'];
    
    // 非财务指标 sheet（需要过滤掉）
    this.excludeSheets = ['Raw Data', 'Averages', 'Exclusion Matrix'];
    
    // 目标列名（用于查找表头）
    this.targetColumns = ['Company Name', 'Wtd. Avg.'];
    
    // Raw Data sheet 的目标列
    this.rawDataColumns = ['#', 'Company Name', 'Vendor ID', 'Country', 'Website', 'Industry Codes'];
    
    // Averages sheet 的目标列
    this.averagesColumns = ['#', 'Company Name', 'Vendor ID'];
    
    // Exclusion Matrix sheet 的目标列
    this.exclusionMatrixColumns = ['Data Vendor', 'Vendor ID', 'Company Name'];
  }

  /**
   * 读取 Excel 文件
   * @param {string} filePath - Excel文件路径
   * @returns {Object} 包含所有解析数据的对象
   */
  async readFile(filePath) {
    try {
      // 检查文件是否存在
      if (!fs.existsSync(filePath)) {
        throw new Error(`文件不存在: ${filePath}`);
      }

      console.log(`📖 开始读取文件: ${path.basename(filePath)}`);

      // ========== 新增：预处理修复非标准文件 ==========
      let readablePath = filePath;
      try {
        const preResult = await preprocessor.ensureReadable(filePath);
        readablePath = preResult.path;
        if (preResult.repaired) {
          console.log('   🔧 已修复非标准 Excel 格式');
        }
      } catch (preErr) {
        console.warn('   ⚠️ 预处理跳过:', preErr.message);
      }
      // ========== 新增结束 ==========

      // 读取工作簿
      const workbook = XLSX.readFile(readablePath);
      
      const result = {
        fileName: path.basename(filePath),
        filePath: filePath,
        sheets: {},
        dataframes: {},
        years: [],
        availableMetrics: []
      };

      // 读取所有允许的 sheet
      for (const sheetName of this.allowedSheets) {
        if (!workbook.Sheets[sheetName]) {
          console.log(`⚠️  Sheet不存在: ${sheetName}`);
          continue;
        }

        // 根据不同的 sheet 类型选择处理方法
        let sheetDf = null;
        
        if (sheetName === 'Raw Data') {
          // 特殊处理 Raw Data
          sheetDf = this._readRawDataSheet(workbook, sheetName);
        } else if (sheetName === 'Averages') {
          // 特殊处理 Averages
          sheetDf = this._readAveragesSheet(workbook, sheetName);
        } else if (sheetName === 'Exclusion Matrix') {
          // 特殊处理 Exclusion Matrix
          sheetDf = this._readExclusionMatrixSheet(workbook, sheetName);
        } else {
          // 读取其他指标 sheet
          sheetDf = this._readSheetData(workbook, sheetName);
        }

        if (sheetDf) {
          result.dataframes[sheetName] = sheetDf;
          console.log(`✅ 成功读取 ${sheetName}: ${sheetDf.data.length} 行, ${sheetDf.columns.length} 列`);
        }

        // 保存原始 sheet 数据（用于缓存和调试）
        const worksheet = workbook.Sheets[sheetName];
        result.sheets[sheetName] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: null });
      }

      // 检测年份（只从财务指标表）
      result.years = this.detectYears(result.dataframes);
      console.log(`📅 检测到的年份: ${result.years.join(', ')}`);

      // 获取可用指标（只返回财务指标）
      result.availableMetrics = this.getAvailableMetricTypes(result.dataframes);
      console.log(`📊 可用指标: ${result.availableMetrics.join(', ')}`);

      console.log(`✅ 总共读取 ${Object.keys(result.dataframes).length} 个sheets`);

      // 清理预处理临时文件
      preprocessor.cleanup();

      return result;

    } catch (error) {
      console.error('❌ 读取文件时发生错误:', error.message);
      preprocessor.cleanup();
      throw error;
    }
  }

  /**
   * 读取 Raw Data sheet
   * @private
   */
  _readRawDataSheet(workbook, sheetName) {
    try {
      const worksheet = workbook.Sheets[sheetName];
      const rawData = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: null });

      // 查找包含目标列的表头行
      let headerRowIdx = null;
      for (let i = 0; i < rawData.length; i++) {
        const row = rawData[i];
        const matchCount = this.rawDataColumns.filter(targetCol => 
          row.some(cell => cell && String(cell).includes(targetCol))
        ).length;

        // 至少匹配 70% 的目标列
        if (matchCount >= this.rawDataColumns.length * 0.7) {
          headerRowIdx = i;
          break;
        }
      }

      if (headerRowIdx === null) {
        console.warn(`⚠️  Raw Data sheet 中未找到目标列`);
        return null;
      }

      // 获取表头行
      const headerRow = rawData[headerRowIdx];
      
      // 找到目标列的索引（只取第一次出现的）
      const columnIndices = {};
      const seenColumns = new Set();
      
      for (const targetCol of this.rawDataColumns) {
        for (let colIdx = 0; colIdx < headerRow.length; colIdx++) {
          const cell = headerRow[colIdx];
          if (cell && String(cell).includes(targetCol) && !seenColumns.has(targetCol)) {
            columnIndices[targetCol] = colIdx;
            seenColumns.add(targetCol);
            break;
          }
        }
      }

      if (Object.keys(columnIndices).length === 0) {
        console.warn(`⚠️  Raw Data sheet 中未找到任何目标列`);
        return null;
      }

      // 提取数据
      const dataStartRow = headerRowIdx + 1;
      const headers = Object.keys(columnIndices);
      const data = [];

      for (let i = dataStartRow; i < rawData.length; i++) {
        const row = rawData[i];
        const rowData = {};
        let hasData = false;

        for (const [colName, colIdx] of Object.entries(columnIndices)) {
          const value = row[colIdx];
          rowData[colName] = value;
          if (value !== null && value !== undefined && value !== '') {
            hasData = true;
          }
        }

        // 只添加非空行
        if (hasData) {
          data.push(rowData);
        }
      }

      return {
        columns: headers,
        data: data
      };

    } catch (error) {
      console.error(`❌ 读取 Raw Data sheet 时发生错误:`, error.message);
      return null;
    }
  }

  /**
   * 读取 Averages sheet
   * @private
   */
  _readAveragesSheet(workbook, sheetName) {
    try {
      const worksheet = workbook.Sheets[sheetName];
      const rawData = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: null });

      // 查找包含目标列的表头行
      let headerRowIdx = null;
      for (let i = 0; i < rawData.length; i++) {
        const row = rawData[i];
        const matchCount = this.averagesColumns.filter(targetCol => 
          row.some(cell => cell && String(cell).includes(targetCol))
        ).length;

        // 至少匹配 70% 的目标列
        if (matchCount >= this.averagesColumns.length * 0.7) {
          headerRowIdx = i;
          break;
        }
      }

      if (headerRowIdx === null) {
        console.warn(`⚠️  Averages sheet 中未找到目标列`);
        return null;
      }

      // 获取表头行
      const headerRow = rawData[headerRowIdx];
      
      // 找到目标列的索引
      const columnIndices = {};
      for (const targetCol of this.averagesColumns) {
        const colIdx = headerRow.findIndex(cell => cell && String(cell).includes(targetCol));
        if (colIdx >= 0) {
          columnIndices[targetCol] = colIdx;
        }
      }

      if (Object.keys(columnIndices).length === 0) {
        console.warn(`⚠️  Averages sheet 中未找到任何目标列`);
        return null;
      }

      // 提取数据
      const dataStartRow = headerRowIdx + 1;
      const headers = Object.keys(columnIndices);
      const data = [];

      for (let i = dataStartRow; i < rawData.length; i++) {
        const row = rawData[i];
        const rowData = {};
        let hasData = false;

        for (const [colName, colIdx] of Object.entries(columnIndices)) {
          const value = row[colIdx];
          rowData[colName] = value;
          if (value !== null && value !== undefined && value !== '') {
            hasData = true;
          }
        }

        // 只添加非空行
        if (hasData) {
          data.push(rowData);
        }
      }

      return {
        columns: headers,
        data: data
      };

    } catch (error) {
      console.error(`❌ 读取 Averages sheet 时发生错误:`, error.message);
      return null;
    }
  }

  /**
   * 读取 Exclusion Matrix sheet
   * @private
   */
  _readExclusionMatrixSheet(workbook, sheetName) {
    try {
      const worksheet = workbook.Sheets[sheetName];
      const rawData = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: null });

      // 查找包含目标列的表头行
      let headerRowIdx = null;
      for (let i = 0; i < rawData.length; i++) {
        const row = rawData[i];
        const matchCount = this.exclusionMatrixColumns.filter(targetCol => 
          row.some(cell => cell && String(cell).includes(targetCol))
        ).length;

        // 至少匹配所有目标列
        if (matchCount >= this.exclusionMatrixColumns.length) {
          headerRowIdx = i;
          break;
        }
      }

      if (headerRowIdx === null) {
        console.warn(`⚠️  Exclusion Matrix sheet 中未找到目标列`);
        return null;
      }

      // 获取表头行
      const headerRow = rawData[headerRowIdx];
      
      // 提取整行所有列（不只是目标列，但跳过重复列名）
      const columnIndices = {};
      const headers = [];
      const seenColumns = new Set();
      
      for (let colIdx = 0; colIdx < headerRow.length; colIdx++) {
        const cellValue = headerRow[colIdx];
        if (cellValue && String(cellValue).trim() !== '') {
          const colName = String(cellValue).trim();
          // 只取第一次出现的列名
          if (!seenColumns.has(colName)) {
            seenColumns.add(colName);
            columnIndices[colName] = colIdx;
            headers.push(colName);
          }
        }
      }

      if (headers.length === 0) {
        console.warn(`⚠️  Exclusion Matrix sheet 中未找到任何列`);
        return null;
      }
      
      console.log(`📋 Exclusion Matrix 读取到 ${headers.length} 列`);

      // 提取数据
      const dataStartRow = headerRowIdx + 1;
      const data = [];

      for (let i = dataStartRow; i < rawData.length; i++) {
        const row = rawData[i];
        const rowData = {};
        let hasData = false;

        for (const [colName, colIdx] of Object.entries(columnIndices)) {
          const value = row[colIdx];
          rowData[colName] = value;
          if (value !== null && value !== undefined && value !== '') {
            hasData = true;
          }
        }

        // 只添加非空行
        if (hasData) {
          data.push(rowData);
        }
      }

      return {
        columns: headers,
        data: data
      };

    } catch (error) {
      console.error(`❌ 读取 Exclusion Matrix sheet 时发生错误:`, error.message);
      return null;
    }
  }

  /**
   * 读取指标 sheet（GM, OM, BR等）
   * v2 修复：只取第一次出现的列名，避免重复列覆盖
   * @private
   */
  _readSheetData(workbook, sheetName) {
    try {
      const worksheet = workbook.Sheets[sheetName];
      const rawData = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: null });

      // 查找包含 "Company Name" 和 "Wtd. Avg." 的表头行
      const headerRowIdx = this._findHeaderRow(rawData);
      
      if (headerRowIdx === null) {
        console.warn(`⚠️  ${sheetName} sheet 中未找到表头行`);
        return null;
      }

      // 获取表头行
      const headerRow = rawData[headerRowIdx];

      // 查找 # 列和 Company Name 列的位置
      const idColIdx = this._findColumnIndex(headerRow, '#');
      const companyNameColIdx = this._findColumnIndex(headerRow, 'Company Name');

      if (companyNameColIdx === null) {
        console.warn(`⚠️  ${sheetName} sheet 中未找到 Company Name 列`);
        return null;
      }

      // 确定起始列（优先从 # 列开始）
      const startColIdx = idColIdx !== null ? idColIdx : companyNameColIdx;

      // 提取表头（修复：只取第一次出现的列名）
      const { headers, columnIndices } = this._extractHeadersWithIndices(headerRow, startColIdx);
      
      if (headers.length === 0) {
        console.warn(`⚠️  ${sheetName} sheet 中未找到有效表头`);
        return null;
      }

      // 提取数据（使用列索引映射，避免重复列覆盖）
      const dataStartRow = headerRowIdx + 1;
      const data = [];

      for (let i = dataStartRow; i < rawData.length; i++) {
        const row = rawData[i];
        const rowData = {};
        let hasData = false;

        for (const [colName, colIdx] of Object.entries(columnIndices)) {
          let value = row[colIdx];

          // 处理数值数据
          if (colName !== '#' && colName !== 'Company Name' && colName !== 'Wtd. Avg.') {
            // 年份列，转换为数值
            if (value !== null && value !== undefined && value !== '') {
              value = this._parseNumeric(value);
            }
          }

          rowData[colName] = value;
          
          if (value !== null && value !== undefined && value !== '') {
            hasData = true;
          }
        }

        // 只添加非空行
        if (hasData) {
          data.push(rowData);
        }
      }

      return {
        columns: headers,
        data: data
      };

    } catch (error) {
      console.error(`❌ 读取 ${sheetName} sheet 时发生错误:`, error.message);
      return null;
    }
  }

  /**
   * 查找包含目标列的表头行
   * @private
   */
  _findHeaderRow(rawData) {
    for (let i = 0; i < rawData.length; i++) {
      const row = rawData[i];
      const hasAllTargets = this.targetColumns.every(target =>
        row.some(cell => cell && String(cell).includes(target))
      );
      
      if (hasAllTargets) {
        return i;
      }
    }
    return null;
  }

  /**
   * 查找特定列的索引
   * @private
   */
  _findColumnIndex(row, columnName) {
    for (let i = 0; i < row.length; i++) {
      const cell = row[i];
      if (cell && String(cell).trim() === columnName) {
        return i;
      }
    }
    return null;
  }

  /**
   * 从表头行提取列名（修复版：只取第一次出现的列名）
   * 返回 headers 数组和 columnIndices 映射
   * @private
   */
  _extractHeadersWithIndices(row, startColIdx) {
    const headers = [];
    const columnIndices = {}; // { 列名: 列索引 }
    const seenColumns = new Set();
    
    for (let i = startColIdx; i < row.length; i++) {
      const cell = row[i];
      
      // 遇到空列就停止
      if (cell === null || cell === undefined || String(cell).trim() === '') {
        break;
      }

      let headerStr = String(cell).trim();

      // 处理年份格式（如 2023.0 -> 2023）
      if (this._isNumericString(headerStr)) {
        try {
          const num = parseFloat(headerStr);
          if (Number.isInteger(num)) {
            headerStr = String(Math.floor(num));
          }
        } catch (e) {
          // 保持原值
        }
      }

      // 关键修复：只取第一次出现的列名
      if (!seenColumns.has(headerStr)) {
        seenColumns.add(headerStr);
        headers.push(headerStr);
        columnIndices[headerStr] = i;
      } else {
        // 遇到重复列名，说明已经到了下一组数据，停止读取
        console.log(`   ⚠️ 遇到重复列名 "${headerStr}"，停止读取后续列`);
        break;
      }
    }

    return { headers, columnIndices };
  }

  /**
   * 从表头行提取列名（旧版，保持兼容）
   * @private
   */
  _extractHeaders(row, startColIdx) {
    const { headers } = this._extractHeadersWithIndices(row, startColIdx);
    return headers;
  }

  /**
   * 检查是否为财务指标 sheet
   * @private
   */
  _isMetricSheet(sheetName) {
    return this.metricSheetNames.some(m => 
      sheetName === m || sheetName.startsWith(m + '(')
    );
  }

  /**
   * 检测所有年份（只从财务指标表中提取）
   * @param {Object} dataframes - 所有的 dataframes
   * @returns {Array} 排序后的年份数组
   */
  detectYears(dataframes) {
    const yearsSet = new Set();
    const yearPattern = /\b(20\d{2})\b/g;

    for (const [sheetName, df] of Object.entries(dataframes)) {
      if (!df || !df.columns) continue;
      
      // 跳过非财务指标表（Raw Data, Averages, Exclusion Matrix 等）
      if (!this._isMetricSheet(sheetName)) {
        continue;
      }

      // 从列名中提取年份
      for (const col of df.columns) {
        const matches = String(col).match(yearPattern);
        if (matches) {
          matches.forEach(year => yearsSet.add(parseInt(year)));
        }
      }
    }

    // 按年份排序（降序）
    return Array.from(yearsSet).sort((a, b) => b - a);
  }

  /**
   * 获取可用的指标类型（只返回财务指标）
   * @param {Object} dataframes - 所有的 dataframes
   * @returns {Array} 可用指标名称列表
   */
  getAvailableMetricTypes(dataframes) {
    const metrics = [];
    
    for (const sheetName of Object.keys(dataframes)) {
      // 只返回财务指标 sheet
      if (this._isMetricSheet(sheetName)) {
        // 标准化指标名称
        let metricName = sheetName;
        if (sheetName === 'OM(ROS)') {
          metricName = 'OM';
        }
        
        if (!metrics.includes(metricName)) {
          metrics.push(metricName);
        }
      }
    }
    
    return metrics;
  }

  /**
   * 自动推断主要指标
   * @param {Object} dataframes - 所有的 dataframes
   * @returns {string} 主要指标名称
   */
  determinePrimaryMetric(dataframes) {
    // 优先级: OM > GM > BR > CP > FCMU > ROCE
    const priority = ['OM', 'GM', 'BR', 'CP', 'FCMU', 'ROCE'];
    const availableMetrics = this.getAvailableMetricTypes(dataframes);
    
    for (const metric of priority) {
      if (availableMetrics.includes(metric)) {
        return metric;
      }
    }
    
    // 如果都没有，返回第一个可用的
    return availableMetrics[0];
  }

  /**
   * 验证数据完整性
   * @param {Object} dataframes - 所有的 dataframes
   * @returns {Object} 验证结果
   */
  validateData(dataframes) {
    const issues = [];
    let valid = true;

    // 检查是否有至少一个指标 sheet
    const metricSheets = Object.keys(dataframes).filter(
      name => !this.excludeSheets.includes(name)
    );
    
    if (metricSheets.length === 0) {
      issues.push('没有找到任何指标 sheet');
      valid = false;
    }

    // 检查 Raw Data
    if (!dataframes['Raw Data']) {
      issues.push('缺少 Raw Data sheet');
    } else {
      const rawData = dataframes['Raw Data'];
      if (!rawData.data || rawData.data.length === 0) {
        issues.push('Raw Data sheet 为空');
      }
    }

    // 检查每个 sheet
    for (const [sheetName, df] of Object.entries(dataframes)) {
      // 跳过特殊 sheet 的验证
      if (this.excludeSheets.includes(sheetName)) {
        continue;
      }

      if (!df.data || df.data.length === 0) {
        issues.push(`${sheetName} sheet 为空`);
        continue;
      }

      // 检查必需列
      if (!df.columns.includes('Company Name')) {
        issues.push(`${sheetName} sheet 缺少 Company Name 列`);
        valid = false;
      }

      // 只对指标sheet检查 Wtd. Avg. 列
      if (!df.columns.includes('Wtd. Avg.')) {
        issues.push(`${sheetName} sheet 缺少 Wtd. Avg. 列`);
      }
    }

    return {
      valid: valid,
      issues: issues,
      totalSheets: Object.keys(dataframes).length,
      metricSheets: metricSheets.length
    };
  }

  // ==================== 辅助方法 ====================

  /**
   * 判断字符串是否为数字
   * @private
   */
  _isNumericString(str) {
    return /^-?\d*\.?\d+$/.test(str.trim());
  }

  /**
   * 解析数值
   * @private
   */
  _parseNumeric(value) {
    if (value === null || value === undefined || value === '') {
      return null;
    }
    
    const num = parseFloat(value);
    return isNaN(num) ? null : num;
  }

  /**
   * 计算中位数
   * @private
   */
  _calculateMedian(arr) {
    const sorted = arr.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[mid];
  }

  /**
   * 计算平均值
   * @private
   */
  _calculateMean(arr) {
    return arr.reduce((sum, val) => sum + val, 0) / arr.length;
  }

  /**
   * 计算标准差
   * @private
   */
  _calculateStd(arr) {
    const mean = this._calculateMean(arr);
    const variance = arr.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / arr.length;
    return Math.sqrt(variance);
  }

  // ==================== 文件操作方法 ====================

  /**
   * 复制 Excel 文件（用于缓存原始文件）
   */
  copyExcelFile(sourcePath, targetPath = null) {
    try {
      if (!targetPath) {
        const dir = path.dirname(sourcePath);
        const ext = path.extname(sourcePath);
        const baseName = path.basename(sourcePath, ext);
        const timestamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        targetPath = path.join(dir, `${baseName}_copy_${timestamp}${ext}`);
      }

      fs.copyFileSync(sourcePath, targetPath);
      console.log(`✅ Excel 文件复制成功: ${path.basename(targetPath)}`);
      
      return targetPath;
    } catch (error) {
      console.error(`❌ Excel 文件复制失败:`, error.message);
      throw error;
    }
  }

  /**
   * 将解析后的数据转换为 JSON 格式
   */
  toJSON(result, options = {}) {
    const {
      includeRawSheets = false,
      pretty = true,
      indent = 2
    } = options;

    const exportData = {
      fileName: result.fileName,
      filePath: result.filePath,
      years: result.years,
      availableMetrics: result.availableMetrics,
      dataframes: result.dataframes
    };

    if (includeRawSheets) {
      exportData.rawSheets = result.sheets;
    }

    if (pretty) {
      return JSON.stringify(exportData, null, indent);
    } else {
      return JSON.stringify(exportData);
    }
  }

  /**
   * 导出为 JSON 文件
   */
  exportToJSON(result, outputPath, options = {}) {
    const jsonStr = this.toJSON(result, options);
    fs.writeFileSync(outputPath, jsonStr, 'utf-8');
    console.log(`✅ JSON 导出成功: ${outputPath}`);
    return outputPath;
  }

  /**
   * 从 JSON 文件加载数据
   */
  loadFromJSON(jsonPath) {
    try {
      const jsonStr = fs.readFileSync(jsonPath, 'utf-8');
      const data = JSON.parse(jsonStr);
      console.log(`✅ JSON 加载成功: ${path.basename(jsonPath)}`);
      return data;
    } catch (error) {
      console.error(`❌ JSON 加载失败:`, error.message);
      throw error;
    }
  }
}

module.exports = ExcelHandler;