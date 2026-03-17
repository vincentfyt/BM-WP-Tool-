/**
 * Excel 导出模块 v11 (集成预处理器)
 * 
 * 修复内容：
 * - v10: 完全使用 ExcelJS 处理文件读取和合并，保留原始格式
 * - v11: 集成 excelPreprocessor，读取前/写入后自动修复非标准文件
 */

const ExcelJS = require('exceljs');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

// 引入预处理器
const preprocessor = require('./excelPreprocessor');

class ExcelExporter {
  constructor() {
    // PwC 红色
    this.PWC_Red = 'FFA32020';
    
    // 表头样式配置（深红色背景）
    this.headerStyle = {
      fill: {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFA32020' }
      },
      font: {
        name: 'Georgia',
        color: { argb: 'FFFFFFFF' },
        bold: true,
        size: 10
      },
      alignment: {
        horizontal: 'center',
        vertical: 'middle'
      },
      border: {
        top: { style: 'thin', color: { argb: 'FF000000' } },
        left: { style: 'thin', color: { argb: 'FF000000' } },
        bottom: { style: 'thin', color: { argb: 'FF000000' } },
        right: { style: 'thin', color: { argb: 'FF000000' } }
      }
    };

    // 数据单元格样式
    this.cellStyle = {
      font: { name: 'Georgia', size: 10 },
      alignment: { horizontal: 'center', vertical: 'middle' },
      border: {
        top: { style: 'thin', color: { argb: 'FF000000' } },
        left: { style: 'thin', color: { argb: 'FF000000' } },
        bottom: { style: 'thin', color: { argb: 'FF000000' } },
        right: { style: 'thin', color: { argb: 'FF000000' } }
      }
    };

    // 文本列样式（左对齐）
    this.textCellStyle = {
      font: { name: 'Georgia', size: 10 },
      alignment: { horizontal: 'left', vertical: 'middle' },
      border: {
        top: { style: 'thin', color: { argb: 'FF000000' } },
        left: { style: 'thin', color: { argb: 'FF000000' } },
        bottom: { style: 'thin', color: { argb: 'FF000000' } },
        right: { style: 'thin', color: { argb: 'FF000000' } }
      }
    };

    // ========== 新增：Rejected 区域样式 ==========
    // 被拒绝公司：浅灰色背景
    this.rejectedHighlightFill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE0E0E0' }  // 浅灰色
    };

    // 区域标题样式（深灰背景白字）
    this.sectionTitleStyle = {
      fill: {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF333333' }
      },
      font: {
        name: 'Georgia',
        color: { argb: 'FFFFFFFF' },
        bold: true,
        size: 11
      },
      alignment: {
        horizontal: 'center',
        vertical: 'middle'
      }
    };
    // ========== 新增结束 ==========
  }

  /**
   * 生成临时文件路径（纯英文）
   * @private
   */
  _getTempFilePath(suffix = '.xlsx') {
    const randomId = crypto.randomBytes(8).toString('hex');
    return path.join(os.tmpdir(), `tp_export_${randomId}${suffix}`);
  }

  /**
   * 生成分析结果 sheet（保留原始文件格式）
   */
  async generateResultSheet(params) {
    const {
      excelData,
      metric,
      cacheFilePath,
      outputPath = null,
      rejectedCompanies = []  // 新增：被拒绝的公司列表
    } = params;

    try {
      console.log(`📊 开始生成 ${metric} 分析结果...`);

      // 1. 提取和处理数据
      const metricData = this._extractMetricData(excelData, metric);
      if (!metricData) {
        throw new Error(`未找到 ${metric} 指标数据`);
      }

      const enrichResult = this._enrichCompanyData(
        metricData,
        excelData.dataframes['Raw Data'],
        excelData.dataframes['Exclusion Matrix'],
        excelData.years
      );
      
      const enrichedData = enrichResult.data;
      const yearColumns = enrichResult.yearColumns;
      const quartiles = this._calculateQuartiles(metricData, excelData.years);

      // 2. 预处理：确保文件可被 ExcelJS 正确读取
      console.log('🔧 预处理原始文件...');
      const preResult = await preprocessor.ensureReadable(cacheFilePath);
      const readablePath = preResult.path;
      
      if (preResult.repaired) {
        console.log('   ✅ 已修复非标准格式');
      }

      // 3. 使用 ExcelJS 读取原始文件（保留格式）
      console.log('📖 读取原始文件（ExcelJS，保留格式）...');
      const workbook = new ExcelJS.Workbook();
      const fileBuffer = fs.readFileSync(readablePath);
      await workbook.xlsx.load(fileBuffer);
      
      const originalSheetNames = workbook.worksheets.map(ws => ws.name);
      console.log(`   原有 sheets: ${originalSheetNames.join(', ')}`);

      // 4. 删除旧的分析结果 sheet（如果存在）
      const sheetName = `Analysis Result - ${metric}`;
      const oldSheet = workbook.getWorksheet(sheetName);
      if (oldSheet) {
        console.log(`   ⚠️ 删除旧分析结果: ${sheetName}`);
        workbook.removeWorksheet(oldSheet.id);
      }
      
      // 同时检查其他 Analysis Result sheet
      for (const ws of workbook.worksheets) {
        if (ws.name.startsWith('Analysis Result') && ws.name !== sheetName) {
          console.log(`   ⚠️ 删除其他分析结果: ${ws.name}`);
          workbook.removeWorksheet(ws.id);
        }
      }

      // 5. 创建新的分析结果 sheet
      console.log('📝 创建分析结果 sheet...');
      const resultSheet = workbook.addWorksheet(sheetName, {
        properties: { tabColor: { argb: this.PWC_Red } }
      });
      
      this._writeSheetData(resultSheet, enrichedData, quartiles, metric, yearColumns, rejectedCompanies);

      // 6. 将分析结果 sheet 移动到第一个位置
      this._moveWorksheetToFirst(workbook, resultSheet);

      // 7. 保存文件（保留原始格式）
      const finalPath = outputPath || cacheFilePath;
      console.log('💾 保存文件（保留格式）...');
      
      await workbook.xlsx.writeFile(finalPath);

      // 8. 后处理：修复 ExcelJS 写入可能产生的问题
      console.log('🔧 后处理输出文件...');
      await preprocessor.repair(finalPath, finalPath);
      console.log('   ✅ 后处理完成');

      // 9. 清理临时文件
      preprocessor.cleanup();
      
      const finalSheetNames = workbook.worksheets.map(ws => ws.name);
      console.log(`✅ 分析结果已写入: ${path.basename(finalPath)}`);
      console.log(`   总 Sheet 数: ${finalSheetNames.length}`);
      console.log(`   Sheet 顺序: ${finalSheetNames.join(', ')}`);

      return {
        filePath: finalPath,
        method: 'exceljs-preserve-format',
        message: '分析结果已添加到文件（格式已保留）',
        totalSheets: finalSheetNames.length,
        isStandalone: false
      };

    } catch (error) {
      console.error('❌ 生成结果失败:', error.message);
      console.error('   堆栈:', error.stack);
      
      // 清理临时文件
      preprocessor.cleanup();
      
      throw error;
    }
  }

  /**
   * 提取指标数据
   * @private
   */
  _extractMetricData(excelData, metric) {
    const metricToSheet = {
      'GM': ['GM'],
      'OM': ['OM', 'OM(ROS)', 'ROS'],
      'ROS': ['ROS', 'OM(ROS)', 'OM'],
      'BR': ['BR'],
      'CP': ['CP'],
      'FCMU': ['FCMU'],
      'ROCE': ['ROCE']
    };

    const possibleNames = metricToSheet[metric] || [metric];

    for (const [sheetName, data] of Object.entries(excelData.dataframes)) {
      const isMatch = possibleNames.some(possible => 
        sheetName === possible || 
        sheetName.startsWith(possible + '(') ||
        sheetName === `${possible}(ROS)`
      );
      
      if (isMatch) {
        console.log(`✅ 指标 ${metric} 匹配到 sheet: ${sheetName}`);
        return data;
      }
    }

    return null;
  }

  /**
   * 丰富公司数据
   * @private
   */
  _enrichCompanyData(metricData, rawData, exclusionMatrix, years) {
    const enrichedData = [];
    const yearColumns = years.map(y => String(y)).sort((a, b) => b - a).slice(0, 3);

    for (const company of metricData.data) {
      const companyName = company['Company Name'];
      
      let country = '';
      let industryCodes = '';
      
      if (rawData && rawData.data && rawData.data.length > 0) {
        const rawMatch = rawData.data.find(row => row['Company Name'] === companyName);
        if (rawMatch) {
          country = rawMatch['Country'] || '';
          industryCodes = rawMatch['Industry Codes'] || '';
        }
      }
      
      const sicCode = this._extractSICCode(industryCodes);
      
      let businessDescription = '';
      if (exclusionMatrix && exclusionMatrix.data && exclusionMatrix.data.length > 0) {
        const emMatch = exclusionMatrix.data.find(row => row['Company Name'] === companyName);
        if (emMatch) {
          businessDescription = emMatch['Comments'] || '';
        }
      }

      const companyData = {
        '#': company['#'],
        'Company Name': companyName,
        'SIC code': sicCode,
        'Country': country,
        'Wtd. Avg.': company['Wtd. Avg.'],
        'Business description': businessDescription
      };
      
      for (const year of yearColumns) {
        companyData[year] = company[year];
      }
      
      enrichedData.push(companyData);
    }

    return { data: enrichedData, yearColumns };
  }

  /**
   * 提取 SIC 代码
   * @private
   */
  _extractSICCode(industryCodes) {
    if (!industryCodes) return '';
    
    const str = String(industryCodes);
    
    // 提取 SIC 代码模式：SIC: XXXX 或 (SIC) XXXX
    const sicMatch = str.match(/SIC[:\s]*(\d{4})/i) || str.match(/\(SIC\)[:\s]*(\d{4})/i);
    if (sicMatch) {
      return sicMatch[1];
    }
    
    // 提取纯四位数字
    const fourDigit = str.match(/\b(\d{4})\b/);
    if (fourDigit) {
      return fourDigit[1];
    }
    
    return '';
  }

  /**
   * 计算四分位数
   * @private
   */
  _calculateQuartiles(metricData, years) {
    const quartiles = { 'Upper': {}, 'Median': {}, 'Lower': {} };
    const yearColumns = years.map(y => String(y)).sort((a, b) => b - a).slice(0, 3);
    const columns = ['Wtd. Avg.', ...yearColumns];

    for (const col of columns) {
      const values = metricData.data
        .map(row => {
          const val = row[col];
          if (val === null || val === undefined || val === '') return null;
          if (typeof val === 'string' && val.includes('%')) {
            return parseFloat(val.replace('%', '')) / 100;
          }
          return parseFloat(val);
        })
        .filter(val => val !== null && !isNaN(val))
        .sort((a, b) => a - b);

      if (values.length > 0) {
        quartiles['Upper'][col] = this._getPercentile(values, 0.75);
        quartiles['Median'][col] = this._getPercentile(values, 0.50);
        quartiles['Lower'][col] = this._getPercentile(values, 0.25);
      }
    }

    return quartiles;
  }

  _getPercentile(sortedArray, percentile) {
    const index = (sortedArray.length - 1) * percentile;
    const lower = Math.floor(index);
    const upper = Math.ceil(index);
    const weight = index % 1;

    if (lower === upper) return sortedArray[lower];
    return sortedArray[lower] * (1 - weight) + sortedArray[upper] * weight;
  }

  /**
   * 将 worksheet 移动到第一位
   * ExcelJS 的 _worksheets 是稀疏数组，不能直接 sort，需要重建
   * @private
   */
  _moveWorksheetToFirst(workbook, targetSheet) {
    // 获取所有有效的 worksheet（过滤掉 undefined）
    const allSheets = workbook._worksheets.filter(ws => ws !== undefined);
    
    // 找到目标 sheet 并从数组中移除
    const targetIndex = allSheets.findIndex(ws => ws.id === targetSheet.id);
    if (targetIndex === -1) {
      console.log('   ⚠️ 未找到目标 sheet，跳过排序');
      return;
    }
    
    // 移除目标 sheet
    allSheets.splice(targetIndex, 1);
    
    // 插入到开头
    allSheets.unshift(targetSheet);
    
    // 重建 _worksheets 数组
    // ExcelJS 的 _worksheets 索引从 1 开始（索引 0 是 undefined）
    workbook._worksheets = [undefined];
    
    allSheets.forEach((ws, index) => {
      const newId = index + 1;
      ws.id = newId;
      ws.orderNo = index;
      workbook._worksheets[newId] = ws;
    });
    
    console.log(`   ✅ Sheet 顺序已调整，Analysis Result 移至第一位`);
  }

  /**
   * 写入 sheet 数据和样式
   * @private
   */
  _writeSheetData(worksheet, enrichedData, quartiles, metric, yearColumns, rejectedCompanies = []) {
    const isBR = metric === 'BR' || metric.includes('BR');
    
    console.log(`📝 写入数据，年份列: ${yearColumns.join(', ')}`);
    
    // 1. 标题行
    const titleRow = worksheet.addRow([`Analysis Result - ${metric} Indicator`]);
    titleRow.font = { name: 'Georgia', bold: true, size: 12 };
    titleRow.height = 25;
    worksheet.mergeCells(1, 1, 1, 6 + yearColumns.length + 1);  // +1 for Reason column
    titleRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

    // 2. 空行
    worksheet.addRow([]);

    // 3. 表头（新增 Reason 列）
    const headers = ['#', 'Company Name', 'SIC code', 'Country', 'Wtd. Avg.', ...yearColumns, 'Business description'];
    const headerRow = worksheet.addRow(headers);
    const headerRowNum = 3;
    
    headerRow.eachCell((cell) => {
      cell.fill = this.headerStyle.fill;
      cell.font = this.headerStyle.font;
      cell.alignment = this.headerStyle.alignment;
      cell.border = this.headerStyle.border;
    });
    headerRow.height = 20;

    // 4. 数据行（Accepted 公司）
    const dataStartRow = headerRowNum + 1;
    const totalCols = 5 + yearColumns.length + 1;  // +2 for Business description + Reason
    
    for (const company of enrichedData) {
      const rowData = [
        company['#'],
        company['Company Name'],
        company['SIC code'],
        company['Country'],
        company['Wtd. Avg.'],
        ...yearColumns.map(year => company[year]?? 'N/C'),
        company['Business description'],
      ];
      
      const row = worksheet.addRow(rowData);
      row.height = 20;

      row.eachCell((cell, colNumber) => {
        // 文本列：Company Name, Business description, Reason
        if (colNumber === 2 || colNumber === totalCols) {
          cell.font = this.textCellStyle.font;
          cell.alignment = this.textCellStyle.alignment;
          cell.border = this.textCellStyle.border;
        } else {
          cell.font = this.cellStyle.font;
          cell.alignment = this.cellStyle.alignment;
          cell.border = this.cellStyle.border;
        }
        
        if (colNumber >= 5 && colNumber <= 5 + yearColumns.length && !isBR && typeof cell.value === 'number') {
          cell.numFmt = '0.00%';
        }
      });
    }

    const dataEndRow = dataStartRow + enrichedData.length - 1;
    console.log(`📊 数据范围: 第${dataStartRow}行 到 第${dataEndRow}行`);

    // 5. 空行
    worksheet.addRow([]);

    // 6. 四分位数表头
    const quartileHeaders = ['', '', '', '', 'Wtd. Avg.', ...yearColumns, '', ''];
    const quartileHeaderRow = worksheet.addRow(quartileHeaders);
    
    quartileHeaderRow.eachCell((cell, colNumber) => {
      if (colNumber >= 4 && colNumber <= 5 + yearColumns.length) {
        cell.fill = this.headerStyle.fill;
        cell.font = this.headerStyle.font;
        cell.alignment = this.headerStyle.alignment;
        cell.border = this.headerStyle.border;
      }
    });

    const getColumnLetter = (colNum) => {
      let letter = '';
      while (colNum > 0) {
        const remainder = (colNum - 1) % 26;
        letter = String.fromCharCode(65 + remainder) + letter;
        colNum = Math.floor((colNum - 1) / 26);
      }
      return letter;
    };

    const wtdAvgCol = getColumnLetter(5);
    const yearColLetters = yearColumns.map((_, i) => getColumnLetter(6 + i));

    // Upper
    const upperRow = worksheet.addRow(['', '', '', 'Upper']);
    upperRow.getCell(5).value = {
      formula: `QUARTILE(${wtdAvgCol}${dataStartRow}:${wtdAvgCol}${dataEndRow},3)`,
      result: quartiles['Upper']['Wtd. Avg.']
    };
    yearColLetters.forEach((colLetter, i) => {
      upperRow.getCell(6 + i).value = {
        formula: `QUARTILE(${colLetter}${dataStartRow}:${colLetter}${dataEndRow},3)`,
        result: quartiles['Upper'][yearColumns[i]]
      };
    });
    upperRow.getCell(6 + yearColumns.length).value = '';
    this._applyQuartileRowStyle(upperRow, isBR, yearColumns.length);

    // Median
    const medianRow = worksheet.addRow(['', '', '', 'Median']);
    medianRow.getCell(5).value = {
      formula: `QUARTILE(${wtdAvgCol}${dataStartRow}:${wtdAvgCol}${dataEndRow},2)`,
      result: quartiles['Median']['Wtd. Avg.']
    };
    yearColLetters.forEach((colLetter, i) => {
      medianRow.getCell(6 + i).value = {
        formula: `QUARTILE(${colLetter}${dataStartRow}:${colLetter}${dataEndRow},2)`,
        result: quartiles['Median'][yearColumns[i]]
      };
    });
    medianRow.getCell(6 + yearColumns.length).value = '';
    this._applyQuartileRowStyle(medianRow, isBR, yearColumns.length);

    // Lower
    const lowerRow = worksheet.addRow(['', '', '', 'Lower']);
    lowerRow.getCell(5).value = {
      formula: `QUARTILE(${wtdAvgCol}${dataStartRow}:${wtdAvgCol}${dataEndRow},1)`,
      result: quartiles['Lower']['Wtd. Avg.']
    };
    yearColLetters.forEach((colLetter, i) => {
      lowerRow.getCell(6 + i).value = {
        formula: `QUARTILE(${colLetter}${dataStartRow}:${colLetter}${dataEndRow},1)`,
        result: quartiles['Lower'][yearColumns[i]]
      };
    });
    lowerRow.getCell(6 + yearColumns.length).value = '';
    this._applyQuartileRowStyle(lowerRow, isBR, yearColumns.length);

    console.log(`📐 四分位数公式已写入`);

    // 7. 列宽（新增 Reason 列）
    worksheet.columns = [
      { width: 8 },
      { width: 50 },
      { width: 12 },
      { width: 15 },
      { width: 12 },
      ...yearColumns.map(() => ({ width: 12 })),
      { width: 50 },
    ];
  }

  _applyQuartileRowStyle(row, isBR = false, yearCount = 3) {
    row.height = 20;
    
    row.eachCell((cell, colNumber) => {
      if (colNumber === 4) {
        cell.font = { name: 'Georgia', bold: true, size: 10 };
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.border = this.cellStyle.border;  // 新增
      } else if (colNumber >= 5 && colNumber <= 5 + yearCount) {
        cell.font = { name: 'Georgia', bold: true, size: 10 };
        cell.alignment = this.cellStyle.alignment;
        cell.border = this.cellStyle.border;
        cell.numFmt = isBR ? '0.00' : '0.00%';
      }
    });
  }
}

module.exports = ExcelExporter;