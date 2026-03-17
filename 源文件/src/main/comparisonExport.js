/**
 * 多年对比 Excel 导出模块 v4
 * 
 * 功能：
 * - 读取最新年度的源文件（保留格式）
 * - 在源文件基础上新建 Analysis Result sheet 放第一页
 * - 保留源文件的所有其他 sheets
 * - 每个年度单独一个区域，垂直排列
 * - 新增 Reason 列：显示公司变化原因
 * - 高亮显示：新增公司黄色，被剔除公司绿色
 */

const ExcelJS = require('exceljs');
const path = require('path');
const fs = require('fs');

// 引入预处理器
const preprocessor = require('./excelPreprocessor');

class ComparisonExporter {
  constructor() {
    // PwC 红色
    this.PWC_Red = 'FFA32020';
    this.PWC_Orange = 'FFE3651D';
    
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
        vertical: 'middle',
        wrapText: true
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
      alignment: { horizontal: 'left', vertical: 'middle', wrapText: true },
      border: {
        top: { style: 'thin', color: { argb: 'FF000000' } },
        left: { style: 'thin', color: { argb: 'FF000000' } },
        bottom: { style: 'thin', color: { argb: 'FF000000' } },
        right: { style: 'thin', color: { argb: 'FF000000' } }
      }
    };

    // 区域标题样式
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

    // ========== 高亮样式 ==========
    // 新增公司：黄色高亮
    this.addedHighlightFill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFFFFF00' }  // 黄色
    };

    // 被剔除公司：绿色高亮
    this.removedHighlightFill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF90EE90' }  // 浅绿色 (LightGreen)
    };

    // 默认拒绝原因（当 vendorId 在下一年的 rejectedCompanies 中找不到时使用）
    this.DEFAULT_REJECT_REASON = 'Rejected before quantitative screening, further check is required in TPI system';
  }

  /**
   * 生成多年对比 Working Paper（合并到最新年度源文件）
   * @param {Object} comparisonResult - comparisonService.compare() 的返回结果
   * @param {string} outputDir - 输出目录
   * @param {string} customOutputPath - 自定义输出路径（可选）
   * @returns {Promise<{filePath: string, fileName: string}>}
   */
  async generateWorkingPaper(comparisonResult, outputDir, customOutputPath = null) {
    const {
      years,
      indicator,
      rawData  // yearsData 数组
    } = comparisonResult;

    console.log('\n' + '═'.repeat(60));
    console.log('📊 生成多年对比 Working Paper (v4 - 合并源文件)');
    console.log('═'.repeat(60));

    try {
      // 按年份降序排序 rawData
      const sortedYearsData = [...rawData].sort((a, b) => b.year - a.year);

      // 找到最新年度的源文件
      const latestYearData = sortedYearsData.find(d => d.isLatest) || sortedYearsData[0];
      const sourceFilePath = latestYearData.filePath;
      
      console.log(`   📁 最新年度源文件: ${path.basename(sourceFilePath)}`);

      // 生成输出路径
      let outputPath, fileName;
      
      if (customOutputPath) {
        outputPath = customOutputPath;
        fileName = path.basename(customOutputPath);
        console.log(`   📁 输出路径: ${outputPath}`);
      } else {
        const timestamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const fiscalYears = years.map(y => `FY${String(y + 1).slice(-2)}`).join('-');
        fileName = `TP_Comparison_${indicator}_${fiscalYears}_${timestamp}.xlsx`;
        outputPath = path.join(outputDir, fileName);
      }

      // 1. 预处理：确保源文件可被 ExcelJS 正确读取
      console.log('🔧 预处理源文件...');
      const preResult = await preprocessor.ensureReadable(sourceFilePath);
      const readablePath = preResult.path;
      
      if (preResult.repaired) {
        console.log('   ✅ 已修复非标准格式');
      }

      // 2. 使用 ExcelJS 读取源文件（保留格式）
      console.log('📖 读取源文件（保留格式）...');
      const workbook = new ExcelJS.Workbook();
      const fileBuffer = fs.readFileSync(readablePath);
      await workbook.xlsx.load(fileBuffer);
      
      const originalSheetNames = workbook.worksheets.map(ws => ws.name);
      console.log(`   原有 sheets: ${originalSheetNames.join(', ')}`);

      // 3. 删除旧的 Analysis Result sheet（如果存在）
      const sheetName = 'Analysis Result';
      const oldSheet = workbook.getWorksheet(sheetName);
      if (oldSheet) {
        console.log(`   ⚠️ 删除旧分析结果: ${sheetName}`);
        workbook.removeWorksheet(oldSheet.id);
      }
      
      // 同时检查其他 Analysis Result sheet
      for (const ws of workbook.worksheets) {
        if (ws.name.startsWith('Analysis Result')) {
          console.log(`   ⚠️ 删除其他分析结果: ${ws.name}`);
          workbook.removeWorksheet(ws.id);
        }
      }

      // 4. 创建新的 Analysis Result sheet
      console.log('📝 创建 Analysis Result sheet...');
      const resultSheet = workbook.addWorksheet(sheetName, {
        properties: { tabColor: { argb: this.PWC_Red } }
      });

      // 5. 计算每个年度的公司变化
      const changeInfo = this._calculateYearChanges(sortedYearsData);

      // 6. 写入多年对比数据
      let currentRow = 1;

      for (let i = 0; i < sortedYearsData.length; i++) {
        const yearData = sortedYearsData[i];
        const fiscalYear = `FY${String(yearData.year + 1).slice(-2)}`;
        
        console.log(`   📄 生成 ${fiscalYear} 区域...`);

        currentRow = await this._createYearSection(
          resultSheet, 
          yearData, 
          indicator, 
          fiscalYear,
          currentRow,
          changeInfo[yearData.year]
        );

        // 年度之间留3行空白
        currentRow += 3;
      }

      // 7. 设置列宽
      this._setColumnWidths(resultSheet);

      // 8. 将 Analysis Result sheet 移动到第一位
      this._moveWorksheetToFirst(workbook, resultSheet);

      // 9. 保存文件
      console.log('💾 保存文件（保留格式）...');
      await workbook.xlsx.writeFile(outputPath);

      // 10. 后处理：修复 ExcelJS 写入可能产生的问题
      console.log('🔧 后处理输出文件...');
      await preprocessor.repair(outputPath, outputPath);
      console.log('   ✅ 后处理完成');

      // 11. 清理临时文件
      preprocessor.cleanup();

      const finalSheetNames = workbook.worksheets.map(ws => ws.name);
      console.log(`✅ Working Paper 已生成: ${fileName}`);
      console.log(`   总 Sheet 数: ${finalSheetNames.length}`);
      console.log(`   Sheet 顺序: ${finalSheetNames.join(', ')}`);
      console.log('═'.repeat(60));

      return {
        filePath: outputPath,
        fileName,
        message: `多年对比 Working Paper 已生成（已合并源文件）`,
        totalSheets: finalSheetNames.length
      };

    } catch (error) {
      console.error('❌ 生成失败:', error.message);
      console.error('   堆栈:', error.stack);
      
      // 清理临时文件
      preprocessor.cleanup();
      
      throw error;
    }
  }

  /**
   * 将 worksheet 移动到第一位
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
   * 计算每个年度的公司变化
   * @private
   */
  _calculateYearChanges(sortedYearsData) {
    const changeInfo = {};

    for (let i = 0; i < sortedYearsData.length; i++) {
      const currentYearData = sortedYearsData[i];
      const currentYear = currentYearData.year;
      
      // 确保 vendorId 都是 trim 过的字符串
      const currentVendorIds = new Set(
        currentYearData.companies.map(c => String(c.vendorId || '').trim())
      );
      
      // 同时维护 companyName 映射
      const currentCompanyNames = new Set(
        currentYearData.companies.map(c => String(c.name || '').trim().toUpperCase())
      );
      
      // vendorId -> companyName 映射
      const vendorIdToName = new Map(
        currentYearData.companies.map(c => [
          String(c.vendorId || '').trim(), 
          String(c.name || '').trim().toUpperCase()
        ])
      );

      // 获取当前年度公司的 comments（用于新增公司显示）
      const currentCompanyComments = new Map(
        currentYearData.companies.map(c => [String(c.vendorId || '').trim(), c.comments || ''])
      );
      
      // companyName -> comments 映射
      const companyNameComments = new Map(
        currentYearData.companies.map(c => [String(c.name || '').trim().toUpperCase(), c.comments || ''])
      );

      changeInfo[currentYear] = {
        addedVendorIds: new Set(),
        removedVendorIds: new Map(),
        companyComments: currentCompanyComments,
        addedCompanyNames: new Set(),
        removedCompanyNames: new Map(),
        companyNameComments: companyNameComments,
        // 下一年度财年（用于生成 Reason 描述）
        nextFiscalYear: null
      };

      // 上一年度（数组中的下一个，因为是降序排列）
      const prevYearData = sortedYearsData[i + 1];
      if (prevYearData) {
        const prevVendorIds = new Set(
          prevYearData.companies.map(c => String(c.vendorId || '').trim())
        );
        const prevCompanyNames = new Set(
          prevYearData.companies.map(c => String(c.name || '').trim().toUpperCase())
        );
        
        // 新增的公司：当前年度有，上一年度没有
        for (const vendorId of currentVendorIds) {
          if (!prevVendorIds.has(vendorId)) {
            changeInfo[currentYear].addedVendorIds.add(vendorId);
            const companyName = vendorIdToName.get(vendorId);
            if (companyName) {
              changeInfo[currentYear].addedCompanyNames.add(companyName);
            }
          }
        }
      }

      // 下一年度（数组中的前一个，因为是降序排列）
      const nextYearData = sortedYearsData[i - 1];
      if (nextYearData) {
        // 记录下一年度财年
        changeInfo[currentYear].nextFiscalYear = `FY${String(nextYearData.year + 1).slice(-2)}`;
        
        const nextVendorIds = new Set(
          nextYearData.companies.map(c => String(c.vendorId || '').trim())
        );
        const nextCompanyNames = new Set(
          nextYearData.companies.map(c => String(c.name || '').trim().toUpperCase())
        );
        
        // 构建下一年度的 rejectedCompanies 查找表
        const nextRejectedMap = new Map();
        const nextRejectedByName = new Map();
        if (nextYearData.rejectedCompanies) {
          for (const rejected of nextYearData.rejectedCompanies) {
            const rejVendorId = String(rejected.vendorId || '').trim();
            const rejName = String(rejected.name || '').trim().toUpperCase();
            const rejectInfo = {
              rejectCategory: rejected.rejectCategory || '',
              comments: rejected.comments || ''
            };
            nextRejectedMap.set(rejVendorId, rejectInfo);
            if (rejName) {
              nextRejectedByName.set(rejName, rejectInfo);
            }
          }
        }

        // 被剔除的公司：当前年度有，下一年度没有
        for (const vendorId of currentVendorIds) {
          if (!nextVendorIds.has(vendorId)) {
            const rejectInfo = nextRejectedMap.get(vendorId) || {
              rejectCategory: this.DEFAULT_REJECT_REASON,
              comments: ''
            };
            changeInfo[currentYear].removedVendorIds.set(vendorId, rejectInfo);
            
            const companyName = vendorIdToName.get(vendorId);
            if (companyName) {
              const rejectInfoByName = nextRejectedByName.get(companyName) || rejectInfo;
              changeInfo[currentYear].removedCompanyNames.set(companyName, rejectInfoByName);
            }
          }
        }
      }

      // 打印统计
      const addedCount = changeInfo[currentYear].addedVendorIds.size;
      const removedCount = changeInfo[currentYear].removedVendorIds.size;
      console.log(`   📊 FY${currentYear + 1}: 新增 ${addedCount} 家, 下年剔除 ${removedCount} 家`);
      
      if (addedCount > 0) {
        console.log(`      新增: ${[...changeInfo[currentYear].addedVendorIds].slice(0, 3).join(', ')}${addedCount > 3 ? '...' : ''}`);
      }
      if (removedCount > 0) {
        const removedList = [...changeInfo[currentYear].removedVendorIds.entries()].slice(0, 3);
        console.log(`      剔除: ${removedList.map(([id, info]) => `${id}(${info.rejectCategory || 'N/A'})`).join(', ')}${removedCount > 3 ? '...' : ''}`);
      }
    }

    return changeInfo;
  }

  /**
   * 创建单个年度的区域
   * @private
   */
  async _createYearSection(sheet, yearData, indicator, fiscalYear, startRow, changeInfo) {
    let currentRow = startRow;

    // 调试：打印 changeInfo
    console.log(`   🔍 ${fiscalYear} changeInfo:`, changeInfo ? `新增${changeInfo.addedVendorIds.size}, 剔除${changeInfo.removedVendorIds.size}` : 'undefined');

    // 获取指标数据
    const metricData = this._getMetricSheet(yearData.dataframes, indicator);
    if (!metricData || !metricData.data || metricData.data.length === 0) {
      console.log(`   ⚠️ ${fiscalYear} 没有 ${indicator} 数据，跳过`);
      return currentRow;
    }

    // 获取辅助数据
    const rawDataSheet = yearData.dataframes['Raw Data'];
    const exclusionMatrix = yearData.dataframes['Exclusion Matrix'];

    // 确定年份列（取最近3年）
    const yearColumns = this._getYearColumns(yearData.allYears || [yearData.year]);

    // ========== 区域标题 ==========
    const totalColumns = 7 + yearColumns.length;  // #, Company, SIC, Country, Wtd.Avg, years..., Description, Reason
    const titleText = `Comparison Result - ${indicator} Indicator (${fiscalYear})`;
    
    sheet.mergeCells(currentRow, 1, currentRow, totalColumns);
    const titleCell = sheet.getCell(currentRow, 1);
    titleCell.value = titleText;
    titleCell.fill = this.sectionTitleStyle.fill;
    titleCell.font = this.sectionTitleStyle.font;
    titleCell.alignment = this.sectionTitleStyle.alignment;
    sheet.getRow(currentRow).height = 25;
    currentRow++;

    // ========== 表头 ==========
    const headers = [
      '#',
      'Company Name',
      'SIC code',
      'Country',
      'Wtd. Avg.',
      ...yearColumns,
      'Business description',
      'Change of Companies'
    ];

    const headerRow = sheet.getRow(currentRow);
    headers.forEach((header, idx) => {
      const cell = headerRow.getCell(idx + 1);
      cell.value = header;
      cell.fill = this.headerStyle.fill;
      cell.font = this.headerStyle.font;
      cell.alignment = this.headerStyle.alignment;
      cell.border = this.headerStyle.border;
    });
    headerRow.height = 22;
    currentRow++;

    // ========== 数据行 ==========
    const acceptedVendorIds = new Set(yearData.companies.map(c => c.vendorId));
    
    const dataStartRow = currentRow;
    
    let rowIndex = 1;
    for (const company of metricData.data) {
      const companyName = company['Company Name'];
      const vendorId = company['Vendor ID'];
      
      // 只输出 Accepted 的公司
      if (vendorId && !acceptedVendorIds.has(String(vendorId).trim())) {
        continue;
      }

      const vendorIdStr = String(vendorId || '').trim();
      const companyNameUpper = String(companyName || '').trim().toUpperCase();

      // 从 Raw Data 获取 Country 和 Industry Codes
      let country = '';
      let industryCodes = '';
      if (rawDataSheet && rawDataSheet.data) {
        const rawMatch = rawDataSheet.data.find(r => 
          r['Vendor ID'] === vendorId || r['Company Name'] === companyName
        );
        if (rawMatch) {
          country = rawMatch['Country'] || '';
          industryCodes = rawMatch['Industry Codes'] || '';
        }
      }
      const sicCode = this._extractSICCode(industryCodes);

      // 从 Exclusion Matrix 获取 Business description (Comments)
      let businessDescription = '';
      if (exclusionMatrix && exclusionMatrix.data) {
        const emMatch = exclusionMatrix.data.find(r => 
          r['Vendor ID'] === vendorId || r['Company Name'] === companyName
        );
        if (emMatch) {
          businessDescription = emMatch['Comments'] || '';
        }
      }

      // ========== 判断公司变化状态并生成 Reason ==========
      let reason = '';
      let highlightFill = null;

      if (changeInfo) {
        // 检查是否为新增公司（先用 vendorId，再用 companyName）
        let isAdded = changeInfo.addedVendorIds.has(vendorIdStr);
        if (!isAdded && companyNameUpper) {
          isAdded = changeInfo.addedCompanyNames.has(companyNameUpper);
        }
        
        if (isAdded) {
          let comments = changeInfo.companyComments.get(vendorIdStr) || '';
          if (!comments && companyNameUpper) {
            comments = changeInfo.companyNameComments.get(companyNameUpper) || '';
          }
          reason = comments ? `Newly selected - ${comments}` : 'Newly selected - 新增可比公司';
          highlightFill = this.addedHighlightFill;
          console.log(`      ✨ 新增: ${companyName} (${vendorIdStr})`);
        }
        
        // 检查是否为下一年被剔除的公司（先用 vendorId，再用 companyName）
        let isRemoved = changeInfo.removedVendorIds.has(vendorIdStr);
        let rejectInfo = null;
        
        if (isRemoved) {
          rejectInfo = changeInfo.removedVendorIds.get(vendorIdStr);
        } else if (companyNameUpper && changeInfo.removedCompanyNames.has(companyNameUpper)) {
          isRemoved = true;
          rejectInfo = changeInfo.removedCompanyNames.get(companyNameUpper);
        }
        
        if (isRemoved && rejectInfo) {
          const rejectReason = rejectInfo.rejectCategory || this.DEFAULT_REJECT_REASON;
          const nextFY = changeInfo.nextFiscalYear || 'next year';
          reason = `Selected in ${fiscalYear} but rejected in ${nextFY}: ${rejectReason}`;
          highlightFill = this.removedHighlightFill;
          console.log(`      🗑️ 剔除: ${companyName} (${vendorIdStr}) - ${reason}`);
        }
      }

      // 构建行数据
      const rowData = [
        rowIndex,
        companyName,
        sicCode,
        country,
        company['Wtd. Avg.'],
        ...yearColumns.map(year => company[year] ?? 'N/C'),
        businessDescription,
        reason
      ];

      const dataRow = sheet.getRow(currentRow);
      rowData.forEach((value, idx) => {
        const cell = dataRow.getCell(idx + 1);
        cell.value = value;
        
        // 公司名、描述、Reason 列：左对齐
        if (idx === 1 || idx === rowData.length - 2 || idx === rowData.length - 1) {
          cell.font = this.textCellStyle.font;
          cell.alignment = this.textCellStyle.alignment;
          cell.border = this.textCellStyle.border;
        } else {
          cell.font = this.cellStyle.font;
          cell.alignment = this.cellStyle.alignment;
          cell.border = this.cellStyle.border;
        }

        // 百分比格式（Wtd. Avg. 和年份列）
        if (idx >= 4 && idx < rowData.length - 2 && indicator !== 'BR' && typeof cell.value === 'number') {
          cell.numFmt = '0.00%';
        }

        // 应用高亮
        if (highlightFill) {
          cell.fill = highlightFill;
        }
      });
      dataRow.height = 20;
      
      rowIndex++;
      currentRow++;
    }
    
    const dataEndRow = currentRow - 1;

    // ========== 四分位数汇总 ==========
    currentRow++;

    // 四分位数表头
    const qHeaders = ['', 'Wtd. Avg.', ...yearColumns];
    const qHeaderRow = sheet.getRow(currentRow);
    qHeaders.forEach((header, idx) => {
      const cell = qHeaderRow.getCell(idx + 4);
      cell.value = header;
      cell.fill = this.headerStyle.fill;
      cell.font = this.headerStyle.font;
      cell.alignment = this.headerStyle.alignment;
      cell.border = this.headerStyle.border;
    });
    currentRow++;

    // 计算四分位数
    const quartileData = this._calculateQuartilesFromMetric(metricData, yearColumns, acceptedVendorIds);
    const quartileLabels = ['Upper', 'Median', 'Lower'];
    const quartileKeys = ['upper', 'median', 'lower'];
    const quartileNums = [3, 2, 1];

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

    for (let i = 0; i < quartileLabels.length; i++) {
      const qRow = sheet.getRow(currentRow);
      
      qRow.getCell(4).value = quartileLabels[i];
      qRow.getCell(4).font = { name: 'Georgia', bold: true, size: 10 };
      qRow.getCell(4).alignment = { horizontal: 'right', vertical: 'middle' };
      qRow.getCell(4).border = this.cellStyle.border;

      qRow.getCell(5).value = {
        formula: `QUARTILE(${wtdAvgCol}${dataStartRow}:${wtdAvgCol}${dataEndRow},${quartileNums[i]})`,
        result: quartileData.wtdAvg[quartileKeys[i]]
      };
      qRow.getCell(5).font = this.cellStyle.font;
      qRow.getCell(5).alignment = this.cellStyle.alignment;
      qRow.getCell(5).border = this.cellStyle.border;
      if (indicator !== 'BR') {
        qRow.getCell(5).numFmt = '0.00%';
      }

      yearColumns.forEach((year, yearIdx) => {
        const cell = qRow.getCell(6 + yearIdx);
        const colLetter = yearColLetters[yearIdx];
        cell.value = {
          formula: `QUARTILE(${colLetter}${dataStartRow}:${colLetter}${dataEndRow},${quartileNums[i]})`,
          result: quartileData.years[year] ? quartileData.years[year][quartileKeys[i]] : null
        };
        cell.font = this.cellStyle.font;
        cell.alignment = this.cellStyle.alignment;
        cell.border = this.cellStyle.border;
        if (indicator !== 'BR') {
          cell.numFmt = '0.00%';
        }
      });

      currentRow++;
    }
    
    console.log(`   📐 四分位数公式已写入 (数据范围: 行${dataStartRow}-${dataEndRow})`);

    return currentRow;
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
   * 获取年份列（最近3年）
   * @private
   */
  _getYearColumns(years) {
    return years
      .map(y => String(y))
      .sort((a, b) => parseInt(b) - parseInt(a))
      .slice(0, 3);
  }

  /**
   * 提取 SIC 代码
   * @private
   */
  _extractSICCode(industryCodes) {
    if (!industryCodes) return '';
    
    const str = String(industryCodes);
    
    const sicMatch = str.match(/SIC[:\s]*(\d{4})/i) || str.match(/\(SIC\)[:\s]*(\d{4})/i);
    if (sicMatch) {
      return sicMatch[1];
    }
    
    const fourDigit = str.match(/\b(\d{4})\b/);
    if (fourDigit) {
      return fourDigit[1];
    }
    
    return '';
  }

  /**
   * 从指标数据计算四分位数
   * @private
   */
  _calculateQuartilesFromMetric(metricData, yearColumns, acceptedVendorIds) {
    const result = {
      wtdAvg: { upper: null, median: null, lower: null },
      years: {}
    };

    const wtdAvgValues = [];
    const yearValues = {};
    yearColumns.forEach(y => yearValues[y] = []);

    for (const row of metricData.data) {
      const vendorId = row['Vendor ID'];
      
      if (vendorId && !acceptedVendorIds.has(String(vendorId).trim())) {
        continue;
      }

      const wtdAvg = this._parsePercent(row['Wtd. Avg.']);
      if (wtdAvg !== null) {
        wtdAvgValues.push(wtdAvg);
      }

      for (const year of yearColumns) {
        const val = this._parsePercent(row[year]);
        if (val !== null) {
          yearValues[year].push(val);
        }
      }
    }

    result.wtdAvg = this._getQuartiles(wtdAvgValues);
    
    for (const year of yearColumns) {
      result.years[year] = this._getQuartiles(yearValues[year]);
    }

    return result;
  }

  /**
   * 解析百分比值
   * @private
   */
  _parsePercent(value) {
    if (value === null || value === undefined || value === '') return null;
    
    if (typeof value === 'number') return value;
    
    if (typeof value === 'string') {
      const cleaned = value.replace('%', '').trim();
      const num = parseFloat(cleaned);
      if (!isNaN(num)) {
        return value.includes('%') ? num / 100 : num;
      }
    }
    
    return null;
  }

  /**
   * 计算四分位数
   * @private
   */
  _getQuartiles(values) {
    if (!values || values.length === 0) {
      return { upper: null, median: null, lower: null };
    }

    const sorted = [...values].sort((a, b) => a - b);
    
    return {
      upper: this._percentile(sorted, 0.75),
      median: this._percentile(sorted, 0.50),
      lower: this._percentile(sorted, 0.25)
    };
  }

  /**
   * 计算百分位数
   * @private
   */
  _percentile(sortedArray, p) {
    const index = (sortedArray.length - 1) * p;
    const lower = Math.floor(index);
    const upper = Math.ceil(index);
    const weight = index % 1;
    
    if (lower === upper) return sortedArray[lower];
    return sortedArray[lower] * (1 - weight) + sortedArray[upper] * weight;
  }

  /**
   * 设置列宽
   * @private
   */
  _setColumnWidths(sheet) {
    sheet.getColumn(1).width = 5;   // #
    sheet.getColumn(2).width = 40;  // Company Name
    sheet.getColumn(3).width = 10;  // SIC code
    sheet.getColumn(4).width = 14;  // Country
    sheet.getColumn(5).width = 10;  // Wtd. Avg.
    sheet.getColumn(6).width = 10;  // Year 1
    sheet.getColumn(7).width = 10;  // Year 2
    sheet.getColumn(8).width = 10;  // Year 3
    sheet.getColumn(9).width = 50;  // Business description
    sheet.getColumn(10).width = 45; // Reason
  }
}

module.exports = ComparisonExporter;