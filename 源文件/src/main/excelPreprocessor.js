/**
 * Excel 预处理修复模块
 * 
 * 修复非标准 Excel 文件，使其兼容 ExcelJS：
 * 1. BOM 前缀
 * 2. 非标准 sheet 文件名 (sheet.xml, sheeta.xml, sheetb.xml)
 * 3. 非标准命名空间前缀 (x:, ap:, a:)
 * 
 * 使用方式:
 *   const preprocessor = require('./excelPreprocessor');
 *   
 *   // 读取前修复（返回临时文件路径）
 *   const result = await preprocessor.ensureReadable(filePath);
 *   const safePath = result.path;
 *   
 *   // 写入后修复（覆盖原文件）
 *   await preprocessor.repair(filePath, filePath);
 *   
 *   // 清理临时文件
 *   preprocessor.cleanup();
 * 
 * 命令行:
 *   node excelPreprocessor.js <输入文件> [输出文件]
 */

const AdmZip = require('adm-zip');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

class ExcelPreprocessor {
  constructor() {
    this.tempDir = os.tmpdir();
    this.tempFiles = [];
  }

  /**
   * 确保文件可被 ExcelJS 正确读取
   * @param {string} filePath - 输入文件路径
   * @param {Object} options - 选项
   * @param {boolean} options.verbose - 是否输出日志
   * @param {string} options.outputPath - 输出路径（不指定则使用临时文件）
   * @returns {Promise<{path: string, repaired: boolean, issues: string[]}>}
   */
  async ensureReadable(filePath, options = {}) {
    const { verbose = false, outputPath = null } = options;
    const log = verbose ? console.log.bind(console) : () => {};

    try {
      log(`🔍 检查文件: ${path.basename(filePath)}`);
      const diagnosis = this.diagnose(filePath);

      if (!diagnosis.needsRepair) {
        log('   ✅ 文件格式正常');
        return { path: filePath, repaired: false, issues: [] };
      }

      log(`   ⚠️  发现 ${diagnosis.issues.length} 个问题:`);
      diagnosis.issues.forEach(issue => log(`      - ${issue}`));

      let repairedPath = outputPath;
      if (!repairedPath) {
        const randomId = crypto.randomBytes(8).toString('hex');
        repairedPath = path.join(this.tempDir, `excel_fixed_${randomId}.xlsx`);
        this.tempFiles.push(repairedPath);
      }

      log('   🔧 正在修复...');
      const repairResult = await this.repair(filePath, repairedPath, { verbose });
      log(`   ✅ 修复完成`);

      return {
        path: repairedPath,
        repaired: true,
        issues: diagnosis.issues,
        originalPath: filePath,
        repairDetails: repairResult
      };

    } catch (error) {
      console.error(`❌ 预处理失败: ${error.message}`);
      throw error;
    }
  }

  /**
   * 诊断文件问题
   * @param {string} filePath
   * @returns {{needsRepair: boolean, issues: string[], details: Object}}
   */
  diagnose(filePath) {
    const issues = [];
    const details = {
      nonStandardSheets: [],
      bomCount: 0,
      hasNonStandardNamespace: false,
      worksheetFiles: []
    };

    try {
      const zip = new AdmZip(filePath);
      const entries = zip.getEntries();

      // 收集 worksheet 文件
      details.worksheetFiles = entries
        .filter(e => e.entryName.startsWith('xl/worksheets/sheet') && e.entryName.endsWith('.xml'))
        .map(e => path.basename(e.entryName))
        .sort((a, b) => this._getSheetOrder(a) - this._getSheetOrder(b));

      // 检查非标准命名
      details.nonStandardSheets = details.worksheetFiles.filter(f => !/^sheet\d+\.xml$/.test(f));
      if (details.nonStandardSheets.length > 0) {
        issues.push(`非标准sheet命名: ${details.nonStandardSheets.join(', ')}`);
      }

      // 检查 BOM 和命名空间
      for (const entry of entries) {
        if (entry.entryName.endsWith('.xml') || entry.entryName.endsWith('.rels')) {
          const content = entry.getData().toString('utf8');

          if (content.charCodeAt(0) === 0xFEFF) {
            details.bomCount++;
          }

          if (content.includes('<x:') || content.includes('<ap:') || content.includes('<a:')) {
            details.hasNonStandardNamespace = true;
          }
        }
      }

      if (details.bomCount > 0) {
        issues.push(`BOM前缀: ${details.bomCount}个文件`);
      }

      if (details.hasNonStandardNamespace) {
        issues.push('非标准命名空间前缀');
      }

      return { needsRepair: issues.length > 0, issues, details };

    } catch (error) {
      return { needsRepair: false, issues: [], details, error: error.message };
    }
  }

  /**
   * 修复文件
   * @param {string} inputPath - 输入文件路径
   * @param {string} outputPath - 输出文件路径（可以和输入相同，覆盖原文件）
   * @param {Object} options - 选项
   * @returns {Promise<{bomRemoved: number, filesRenamed: number, refsUpdated: number, namespacesFixed: number}>}
   */
  async repair(inputPath, outputPath, options = {}) {
    const { verbose = false } = options;
    const log = verbose ? console.log.bind(console) : () => {};

    const zip = new AdmZip(inputPath);
    const entries = zip.getEntries();

    const mapping = this._generateSheetNameMapping(entries);

    if (mapping && verbose) {
      log('   📝 Sheet 文件名映射:');
      for (const [oldName, newName] of Object.entries(mapping)) {
        log(`      ${oldName} -> ${newName}`);
      }
    }

    const newZip = new AdmZip();
    let stats = { bomRemoved: 0, filesRenamed: 0, refsUpdated: 0, namespacesFixed: 0 };

    for (const entry of entries) {
      let entryName = entry.entryName;
      let data = entry.getData();

      // 处理 worksheet 文件重命名
      if (mapping && entryName.startsWith('xl/worksheets/sheet') && entryName.endsWith('.xml')) {
        const fileName = path.basename(entryName);
        if (mapping[fileName]) {
          entryName = `xl/worksheets/${mapping[fileName]}`;
          stats.filesRenamed++;
        }
      }

      // 处理 XML 文件
      if (entryName.endsWith('.xml') || entryName.endsWith('.rels')) {
        let content = data.toString('utf8');
        let modified = false;

        // 移除 BOM
        if (content.charCodeAt(0) === 0xFEFF) {
          content = content.substring(1);
          modified = true;
          stats.bomRemoved++;
        }

        // 更新 sheet 文件引用
        if (mapping) {
          const updated = this._updateAllReferences(content, mapping);
          if (updated !== content) {
            content = updated;
            modified = true;
            stats.refsUpdated++;
          }
        }

        // 修复命名空间
        const fixedContent = this._fixNamespaceByFileType(content, entryName);
        if (fixedContent !== content) {
          content = fixedContent;
          modified = true;
          stats.namespacesFixed++;
        }

        if (modified) {
          data = Buffer.from(content, 'utf8');
        }
      }

      newZip.addFile(entryName, data);
    }

    newZip.writeZip(outputPath);
    return stats;
  }

  /**
   * 获取 sheet 文件的排序顺序
   * @private
   */
  _getSheetOrder(filename) {
    const match = filename.match(/^sheet(.*)\.xml$/);
    if (!match) return 999;
    const suffix = match[1];
    if (suffix === '') return 0;                         // sheet.xml -> 0
    if (/^\d+$/.test(suffix)) return parseInt(suffix);   // sheet2.xml -> 2
    return 9 + suffix.charCodeAt(0) - 'a'.charCodeAt(0) + 1;  // sheeta.xml -> 10
  }

  /**
   * 生成 sheet 文件名映射
   * @private
   */
  _generateSheetNameMapping(entries) {
    const mapping = {};
    const worksheetFiles = entries
      .filter(e => e.entryName.startsWith('xl/worksheets/sheet') && e.entryName.endsWith('.xml'))
      .map(e => path.basename(e.entryName));

    const nonStandard = worksheetFiles.filter(f => !/^sheet\d+\.xml$/.test(f));
    if (nonStandard.length === 0) return null;

    worksheetFiles.sort((a, b) => this._getSheetOrder(a) - this._getSheetOrder(b));

    worksheetFiles.forEach((oldName, index) => {
      const newName = `sheet${index + 1}.xml`;
      if (oldName !== newName) {
        mapping[oldName] = newName;
      }
    });

    return Object.keys(mapping).length > 0 ? mapping : null;
  }

  /**
   * 更新所有引用
   * @private
   */
  _updateAllReferences(content, mapping) {
    let updated = content;
    for (const [oldName, newName] of Object.entries(mapping)) {
      updated = updated.replace(
        new RegExp(`worksheets/${this._escapeRegex(oldName)}`, 'g'),
        `worksheets/${newName}`
      );
      updated = updated.replace(
        new RegExp(`/xl/worksheets/${this._escapeRegex(oldName)}`, 'g'),
        `/xl/worksheets/${newName}`
      );
    }
    return updated;
  }

  /**
   * 根据文件类型修复命名空间
   * @private
   */
  _fixNamespaceByFileType(content, entryName) {
    // xl/*.xml: x: -> 默认，保留 r:
    if (entryName.startsWith('xl/') && entryName.endsWith('.xml') && !entryName.includes('theme')) {
      return this._fixSpreadsheetML(content);
    }

    // docProps/app.xml: ap: -> 默认，保留 vt:
    if (entryName === 'docProps/app.xml') {
      return this._fixAppXml(content);
    }

    // theme.xml: a: -> 默认
    if (entryName.includes('theme') && entryName.endsWith('.xml')) {
      return this._fixThemeXml(content);
    }

    return content;
  }

  /**
   * 修复 SpreadsheetML 文件的命名空间
   * @private
   */
  _fixSpreadsheetML(content) {
    if (!content.includes('<x:') && !content.includes('xmlns:x=')) {
      return content;
    }

    let fixed = content;
    fixed = fixed.replace(
      /xmlns:x="(http:\/\/schemas\.openxmlformats\.org\/spreadsheetml\/2006\/main)"/g,
      'xmlns="$1"'
    );
    fixed = fixed.replace(/<x:([a-zA-Z])/g, '<$1');
    fixed = fixed.replace(/<\/x:([a-zA-Z])/g, '</$1');
    return fixed;
  }

  /**
   * 修复 app.xml 的命名空间
   * @private
   */
  _fixAppXml(content) {
    if (!content.includes('<ap:') && !content.includes('xmlns:ap=')) {
      return content;
    }

    let fixed = content;
    fixed = fixed.replace(
      /xmlns:ap="(http:\/\/schemas\.openxmlformats\.org\/officeDocument\/2006\/extended-properties)"/g,
      'xmlns="$1"'
    );
    fixed = fixed.replace(/<ap:([a-zA-Z])/g, '<$1');
    fixed = fixed.replace(/<\/ap:([a-zA-Z])/g, '</$1');
    return fixed;
  }

  /**
   * 修复 theme.xml 的命名空间
   * @private
   */
  _fixThemeXml(content) {
    if (!content.includes('<a:') && !content.includes('xmlns:a=')) {
      return content;
    }

    let fixed = content;
    fixed = fixed.replace(
      /xmlns:a="(http:\/\/schemas\.openxmlformats\.org\/drawingml\/2006\/main)"/g,
      'xmlns="$1"'
    );
    fixed = fixed.replace(/<a:([a-zA-Z])/g, '<$1');
    fixed = fixed.replace(/<\/a:([a-zA-Z])/g, '</$1');
    return fixed;
  }

  /**
   * 转义正则表达式特殊字符
   * @private
   */
  _escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * 清理临时文件
   */
  cleanup() {
    for (const tempFile of this.tempFiles) {
      try {
        if (fs.existsSync(tempFile)) {
          fs.unlinkSync(tempFile);
        }
      } catch (e) { /* ignore */ }
    }
    this.tempFiles = [];
  }

  /**
   * 命令行模式：修复文件并保存
   */
  async repairToFile(inputPath, outputPath = null) {
    if (!outputPath) {
      const dir = path.dirname(inputPath);
      const baseName = path.basename(inputPath, '.xlsx');
      outputPath = path.join(dir, `${baseName}_FIXED.xlsx`);
    }

    console.log('\n🔧 Excel 预处理修复工具');
    console.log('═'.repeat(50));
    console.log(`输入: ${path.basename(inputPath)}`);
    console.log(`输出: ${path.basename(outputPath)}`);

    const result = await this.ensureReadable(inputPath, { outputPath, verbose: true });

    if (result.repaired && result.repairDetails) {
      console.log('\n📊 修复统计:');
      console.log(`   BOM 移除: ${result.repairDetails.bomRemoved} 个文件`);
      console.log(`   文件重命名: ${result.repairDetails.filesRenamed} 个`);
      console.log(`   引用更新: ${result.repairDetails.refsUpdated} 个文件`);
      console.log(`   命名空间修复: ${result.repairDetails.namespacesFixed} 个文件`);
    }

    return result;
  }
}

// ============== 导出 ==============

const preprocessor = new ExcelPreprocessor();

module.exports = preprocessor;
module.exports.ExcelPreprocessor = ExcelPreprocessor;

// ============== 命令行入口 ==============

if (require.main === module) {
  const inputPath = process.argv[2];
  const outputPath = process.argv[3];

  if (!inputPath) {
    console.log('\n使用方法: node excelPreprocessor.js <输入文件> [输出文件]');
    console.log('\n示例:');
    console.log('  node excelPreprocessor.js problem.xlsx');
    console.log('  node excelPreprocessor.js problem.xlsx fixed.xlsx');
    process.exit(1);
  }

  if (!fs.existsSync(inputPath)) {
    console.log(`\n❌ 文件不存在: ${inputPath}`);
    process.exit(1);
  }

  preprocessor.repairToFile(inputPath, outputPath)
    .then(result => {
      console.log('\n═'.repeat(50));
      console.log(result.repaired ? `✅ 完成！` : '✅ 文件无需修复');
      console.log('═'.repeat(50));
    })
    .catch(err => {
      console.error('\n❌ 出错:', err.message);
      process.exit(1);
    });
}