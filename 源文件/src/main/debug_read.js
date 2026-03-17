/**
 * 调试脚本 - 检查 ExcelJS 读取数据的情况
 * 
 * 使用方法: node debug_read.js <excel文件路径> [sheet名称]
 */

const path = require('path');
const fs = require('fs');

let ExcelJS;
try {
  ExcelJS = require('exceljs');
} catch (e) {
  console.log('❌ ExcelJS 未安装');
  process.exit(1);
}

async function debugRead(filePath, targetSheet) {
  console.log('='.repeat(60));
  console.log('调试: ExcelJS 读取分析');
  console.log('='.repeat(60));
  console.log(`文件: ${filePath}`);
  console.log(`目标 Sheet: ${targetSheet || '所有'}`);
  
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  
  console.log(`\n📋 所有 Sheets: ${workbook.worksheets.map(ws => ws.name).join(', ')}`);
  
  const sheetsToCheck = targetSheet 
    ? workbook.worksheets.filter(ws => ws.name === targetSheet)
    : workbook.worksheets.filter(ws => ['FCMU', 'GM', 'OM(ROS)', 'BR', 'CP', 'ROCE'].includes(ws.name));
  
  for (const ws of sheetsToCheck) {
    console.log(`\n${'='.repeat(60)}`);
    console.log(`📊 Sheet: ${ws.name}`);
    console.log('='.repeat(60));
    
    // 找表头行
    let headerRowIdx = null;
    let headerRow = null;
    
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (headerRowIdx) return;
      
      let hasCompanyName = false;
      row.eachCell((cell) => {
        const val = getCellDisplayValue(cell);
        if (val && String(val).includes('Company Name')) {
          hasCompanyName = true;
        }
      });
      
      if (hasCompanyName) {
        headerRowIdx = rowNumber;
        headerRow = row;
      }
    });
    
    if (!headerRowIdx) {
      console.log('   ⚠️ 未找到表头行');
      continue;
    }
    
    console.log(`\n📍 表头在第 ${headerRowIdx} 行`);
    
    // 打印表头
    console.log('\n【表头列】');
    const columns = {};
    headerRow.eachCell((cell, colNumber) => {
      const val = getCellDisplayValue(cell);
      if (val) {
        columns[colNumber] = String(val).trim();
        console.log(`   列 ${colNumber} (${getColumnLetter(colNumber)}): "${val}"`);
      }
    });
    
    // 检查前 3 行数据
    console.log('\n【前 3 行数据详情】');
    
    let dataRowCount = 0;
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber <= headerRowIdx) return;
      if (dataRowCount >= 3) return;
      dataRowCount++;
      
      console.log(`\n--- 第 ${rowNumber} 行 ---`);
      
      row.eachCell((cell, colNumber) => {
        const colName = columns[colNumber] || `未知列${colNumber}`;
        
        // 只显示关键列
        if (!['#', 'Company Name', 'Wtd. Avg.', '2024', '2023', '2022', '2021', '2020'].some(key => colName.includes(key))) {
          return;
        }
        
        console.log(`\n   [${colName}] (列 ${getColumnLetter(colNumber)}${rowNumber}):`);
        console.log(`      cell.value 类型: ${typeof cell.value}`);
        console.log(`      cell.value 内容: ${JSON.stringify(cell.value)}`);
        
        if (cell.value && typeof cell.value === 'object') {
          if (cell.value.formula) {
            console.log(`      ⚡ 公式: ${cell.value.formula}`);
            console.log(`      📊 结果: ${cell.value.result}`);
          }
          if (cell.value.sharedFormula) {
            console.log(`      ⚡ 共享公式引用: ${cell.value.sharedFormula}`);
          }
        }
        
        console.log(`      cell.text: ${cell.text}`);
        console.log(`      cell.type: ${cell.type}`);
        
        // 获取最终显示值
        const displayVal = getCellDisplayValue(cell);
        console.log(`      → 最终值: ${displayVal}`);
      });
    });
  }
  
  console.log('\n' + '='.repeat(60));
  console.log('调试完成');
  console.log('='.repeat(60));
}

/**
 * 获取单元格的显示值
 */
function getCellDisplayValue(cell) {
  if (cell.value === null || cell.value === undefined) {
    return null;
  }
  
  // 如果是公式对象
  if (typeof cell.value === 'object') {
    // 有结果就用结果
    if (cell.value.result !== undefined) {
      return cell.value.result;
    }
    // 有 sharedFormula 但没结果，尝试用 text
    if (cell.value.sharedFormula !== undefined) {
      return cell.text || null;
    }
    // 其他对象类型（如日期）
    if (cell.value instanceof Date) {
      return cell.value;
    }
    // 富文本
    if (cell.value.richText) {
      return cell.value.richText.map(rt => rt.text).join('');
    }
    return null;
  }
  
  return cell.value;
}

function getColumnLetter(colNum) {
  let letter = '';
  while (colNum > 0) {
    const remainder = (colNum - 1) % 26;
    letter = String.fromCharCode(65 + remainder) + letter;
    colNum = Math.floor((colNum - 1) / 26);
  }
  return letter;
}

// 运行
const filePath = process.argv[2];
const targetSheet = process.argv[3];

if (!filePath) {
  console.log('使用方法: node debug_read.js <excel文件路径> [sheet名称]');
  console.log('例如: node debug_read.js test.xlsx FCMU');
  process.exit(1);
}

if (!fs.existsSync(filePath)) {
  console.log(`❌ 文件不存在: ${filePath}`);
  process.exit(1);
}

debugRead(filePath, targetSheet).catch(err => {
  console.error('❌ 错误:', err.message);
  console.error(err.stack);
});