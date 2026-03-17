/**
 * 简单验证脚本
 * 测试 ExcelJS 能否读取文件
 */

const ExcelJS = require('exceljs');
const path = require('path');

async function verify(filePath) {
  console.log(`\n🔍 验证文件: ${filePath}\n`);
  
  const workbook = new ExcelJS.Workbook();
  
  try {
    await workbook.xlsx.readFile(filePath);
    
    console.log('✅ ExcelJS 读取成功！');
    console.log(`   Sheet 数量: ${workbook.worksheets.length}`);
    console.log(`   Sheets:`);
    
    workbook.worksheets.forEach((ws, index) => {
      console.log(`      ${index + 1}. ${ws.name} (${ws.rowCount} 行)`);
    });
    
    // 检查第一个 sheet 的一些数据
    const firstSheet = workbook.worksheets[0];
    if (firstSheet) {
      console.log(`\n   第一个 sheet "${firstSheet.name}" 预览:`);
      for (let row = 1; row <= Math.min(5, firstSheet.rowCount); row++) {
        const rowData = [];
        firstSheet.getRow(row).eachCell({ includeEmpty: false }, (cell, colNumber) => {
          if (colNumber <= 3) {
            rowData.push(cell.value);
          }
        });
        if (rowData.length > 0) {
          console.log(`      行 ${row}: ${rowData.join(' | ')}`);
        }
      }
    }
    
    return true;
    
  } catch (error) {
    console.log(`❌ ExcelJS 读取失败: ${error.message}`);
    return false;
  }
}

const filePath = process.argv[2];

if (!filePath) {
  console.log('使用方法: node verify_excel.js <文件路径>');
  process.exit(1);
}

verify(filePath);