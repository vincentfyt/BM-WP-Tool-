
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');



app.commandLine.appendSwitch('auth-server-whitelist', '*.sharepoint.cn,*.microsoftonline.cn,*.cn.pwc.com,*.pwc.com');
app.commandLine.appendSwitch('auth-negotiate-delegate-whitelist', '*.sharepoint.cn,*.microsoftonline.cn,*.cn.pwc.com,*.pwc.com');

const path = require('path');
const fs = require('fs');
const os = require('os');

// ==================== 日志文件输出 ====================
const logPath = path.join(os.homedir(), 'tp-workpaper-generator.log');
const logStream = fs.createWriteStream(logPath, { flags: 'a' });

// 重写 console.log 和 console.error
const originalLog = console.log;
const originalError = console.error;
const originalWarn = console.warn;

console.log = (...args) => {
  const msg = `[${new Date().toISOString()}] ${args.map(a => typeof a === 'object' ? JSON.stringify(a) : a).join(' ')}\n`;
  logStream.write(msg);
  originalLog.apply(console, args);
};

console.error = (...args) => {
  const msg = `[${new Date().toISOString()}] ERROR: ${args.map(a => typeof a === 'object' ? JSON.stringify(a) : a).join(' ')}\n`;
  logStream.write(msg);
  originalError.apply(console, args);
};

console.warn = (...args) => {
  const msg = `[${new Date().toISOString()}] WARN: ${args.map(a => typeof a === 'object' ? JSON.stringify(a) : a).join(' ')}\n`;
  logStream.write(msg);
  originalWarn.apply(console, args);
};

console.log('========== 应用启动 ==========');
console.log('日志文件路径:', logPath);

// ==================== 加载安全模块 ====================
const { loadEncryptedEnv } = require('./configEncryptor');
const { validateUser, validateUserAsync, isAuthorized, getCurrentUsername } = require('./authService');
const { trackReportGeneration, trackAppStart } = require('./tracker');

// 加载加密配置（替代 dotenv）
// 路径: 从 src/main 往上两级到项目根目录
const encryptedEnvPath = path.resolve(__dirname, '../../.env.encrypted');
const decryptedConfig = loadEncryptedEnv(encryptedEnvPath);

// 如果加密配置存在，设置到环境变量
if (Object.keys(decryptedConfig).length > 0) {
  Object.assign(process.env, decryptedConfig);
  console.log('✅ 已加载加密配置');
  // 打印配置（脱敏）
  console.log('   ARK_API_ENDPOINT:', process.env.ARK_API_ENDPOINT);
  console.log('   ARK_MODEL:', process.env.ARK_MODEL);
  console.log('   ARK_API_KEY:', process.env.ARK_API_KEY ? '****' + process.env.ARK_API_KEY.slice(-4) : 'undefined');
} else {
  // 回退到 dotenv（开发模式）
  require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
  console.log('⚠️ 使用 .env 文件（开发模式）');
}





// 导入服务模块
const ExcelHandler = require('./excelHandler');
const ExcelExporter = require('./excelExport');
const { convertForAI, validateAIData } = require('./dataConverter');
const { generateReport } = require('./aiService');
const { sendEmail } = require('./emailService');
const ComparisonService = require('./comparisonService');
const ComparisonExporter = require('./comparisonExport');
const { generateComparisonAnalysis } = require('./comparisonAiService');
const { sendComparisonEmail } = require('./comparisonEmailService');



// 实例化对比服务
const comparisonService = new ComparisonService();
const comparisonExporter = new ComparisonExporter();


let mainWindow;

async function createWindow() {
  // ==================== 白名单验证 ====================
  const authResult = await validateUserAsync();
  
  if (!authResult.authorized) {
    // 显示未授权对话框
    dialog.showErrorBox(
      '未授权访问',
      authResult.message + '\n\n当前用户: ' + authResult.username
    );
    app.quit();
    return;
  }

  mainWindow = new BrowserWindow({
    width: 900,
    height: 750,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    icon: path.join(__dirname, '../../public/icon.png')
  });

  // 开发环境加载Vite服务器，生产环境加载打包文件
  if (process.env.NODE_ENV === 'development' || !app.isPackaged) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  // ==================== 追踪应用启动 ====================
  trackAppStart().catch(err => {
    console.warn('追踪启动失败:', err.message);
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// ==================== IPC 处理 ====================

// 选择文件对话框
ipcMain.handle('select-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [
      { name: 'Excel Files', extensions: ['xlsx', 'xls'] }
    ]
  });
  return result.canceled ? null : result.filePaths[0];
});

// 选择多个文件（用于多年对比）
ipcMain.handle('select-multiple-files', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Excel Files', extensions: ['xlsx', 'xls'] }
    ]
  });
  return result.canceled ? [] : result.filePaths;
});

// 生成报告主流程
ipcMain.handle('generate-report', async (event, config) => {
  const handler = new ExcelHandler();
  const exporter = new ExcelExporter();
  
  // ==================== 记录开始时间（用于追踪）====================
  const startTime = new Date();
  
  try {
    // 发送进度更新的辅助函数
    const sendProgress = (step, message, details = null) => {
      mainWindow.webContents.send('progress-update', { step, message, details });
    };

    // ═══════════════════════════════════════════════════════════
    // 步骤 1: 读取 Excel 文件
    // ═══════════════════════════════════════════════════════════
    sendProgress(1, '正在读取 Excel 文件...');
    
    const excelData = await handler.readFile(config.filePath);
    
    console.log('📋 excelData 结构检查:');
    console.log('   dataframes:', Object.keys(excelData.dataframes || {}).join(', '));
    console.log('   years:', excelData.years);
    console.log('   availableMetrics:', excelData.availableMetrics);
    
    sendProgress(1, `Excel 读取成功`, {
      sheets: Object.keys(excelData.dataframes).length,
      years: excelData.years,
      metrics: excelData.availableMetrics
    });

    // ═══════════════════════════════════════════════════════════
    // 步骤 2: 转换数据格式
    // ═══════════════════════════════════════════════════════════
    sendProgress(2, '正在转换数据格式...');
    
    console.log('📊 调用 convertForAI, indicator:', config.indicator);
    const aiData = convertForAI(excelData, config.indicator);
    console.log('📊 convertForAI 返回:', aiData ? 'success' : 'null');
    
    // 验证数据
    const validation = validateAIData(aiData);
    if (!validation.valid) {
      console.warn('数据验证警告:', validation.issues);
    }
    
    sendProgress(2, `数据转换完成`, {
      companies: aiData.companies.length,
      years: aiData.years
    });

    // ═══════════════════════════════════════════════════════════
    // 步骤 3: 生成 AI 报告
    // ═══════════════════════════════════════════════════════════
    const reports = {};
    const versions = config.versions || ['client'];
    
    for (const version of versions) {
        reports[version] = '';  // 空字符串，邮件模板会自动跳过 Detailed Analysis 区块
    }

    sendProgress(3, '数据准备完成');
    // ═══════════════════════════════════════════════════════════
    // 步骤 4: 导出 Excel（添加 Analysis Result sheet）
    // ═══════════════════════════════════════════════════════════
    sendProgress(4, '正在生成 Excel 分析结果...');

    // 创建缓存文件
    const dir = path.dirname(config.filePath);
    const baseName = path.basename(config.filePath, path.extname(config.filePath));
    const timestamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const cacheFileName = `${baseName}_analysis_${timestamp}.xlsx`;
    const cachePath = path.join(dir, cacheFileName);

    console.log('📁 源文件路径:', config.filePath);
    console.log('📁 缓存文件路径:', cachePath);

    // 检查源文件是否存在
    if (!fs.existsSync(config.filePath)) {
      throw new Error(`源文件不存在: ${config.filePath}`);
    }

    // 复制原文件
    try {
      fs.copyFileSync(config.filePath, cachePath);
      console.log('✅ 文件复制成功');
    } catch (copyError) {
      console.error('❌ 文件复制失败:', copyError.message);
      throw new Error(`文件复制失败，请确保 Excel 文件未被其他程序打开: ${copyError.message}`);
    }

    // 验证复制后的文件
    if (!fs.existsSync(cachePath)) {
      throw new Error('缓存文件创建失败');
    }

    const stats = fs.statSync(cachePath);
    console.log('📊 缓存文件大小:', stats.size, 'bytes');

    if (stats.size === 0) {
      throw new Error('缓存文件为空，复制可能失败');
    }

    // 调用导出器
    console.log('📊 调用 exporter.generateResultSheet...');
    console.log('   参数 excelData:', excelData ? 'exists' : 'undefined');
    console.log('   参数 metric:', config.indicator);
    console.log('   参数 cacheFilePath:', cachePath);
    
    const exportResult = await exporter.generateResultSheet({
      excelData,
      metric: config.indicator,
      cacheFilePath: cachePath,
      rejectedCompanies: aiData.rejectedCompanies || []
    });
    
    console.log('📊 exportResult:', exportResult);


    const enrichResult = exporter._enrichCompanyData(
      exporter._extractMetricData(excelData, config.indicator),
      excelData.dataframes['Raw Data'],
      excelData.dataframes['Exclusion Matrix'],
      excelData.years
    );

    const enrichedCompanies = enrichResult?.data || [];

    // 提取结果
    const excelOutputPath = exportResult.outputPath || cachePath;
    const exportMethod = exportResult.method || 'unknown';
    const exportMessage = exportResult.message || 'Excel 导出完成';
    const totalSheets = exportResult.totalSheets || 0;
    const isStandalone = exportResult.isStandalone || false;
    
    // 如果是独立模式，发送警告
    if (isStandalone) {
      sendProgress(4, `⚠️ ${exportMessage}`, {
        path: excelOutputPath,
        method: exportMethod,
        totalSheets: totalSheets,
        isStandalone: true
      });
    } else {
      sendProgress(4, `✅ ${exportMessage}`, { 
        path: excelOutputPath,
        method: exportMethod,
        totalSheets: totalSheets
      });
    }

    // ═══════════════════════════════════════════════════════════
    // 步骤 5: 保存报告文件
    // ═══════════════════════════════════════════════════════════
    sendProgress(5, '正在保存报告文件...');
    
    const reportPaths = {};
    for (const [version, report] of Object.entries(reports)) {
      const reportFileName = `${baseName}_${config.indicator}_${version}_${timestamp}.md`;
      const reportPath = path.join(dir, reportFileName);
      fs.writeFileSync(reportPath, report, 'utf-8');
      reportPaths[version] = reportPath;
    }
    
    sendProgress(5, '报告文件保存完成');

    // ═══════════════════════════════════════════════════════════
    // 步骤 6: 发送邮件（如果启用）
    // ═══════════════════════════════════════════════════════════
    if (config.sendEmail && config.emails) {
      for (const version of versions) {
        const email = config.emails[version];
        if (email) {
          const versionName = version === 'client' ? '客户版' : '内部版';
          sendProgress(6, `正在打开 ${versionName} 邮件...`);
          
          try {
            await sendEmail({
              to: email,
              version,
              language: config.language || 'cn',
              reportContent: reports[version],
              attachmentPath: excelOutputPath,
              indicator: config.indicator,
              quartiles: aiData.quartiles,
              aiData: aiData,
              emailProvider: config.emailProvider || 'outlook',
              // ========== 新增参数 ==========
              companyName: config.companyName || '',
              fiscalYear: config.fiscalYear || '',
              tpiLink: config.tpiLink || '',
              industryDesc: config.industryDesc || '',
              emailCC: config.emailCC || ''  // 抄送
              // ==============================
            });
            sendProgress(6, `${versionName} 邮件已打开`);
          } catch (emailError) {
            console.error('邮件发送错误:', emailError);
            sendProgress(6, `${versionName} 邮件打开失败: ${emailError.message}`);
          }
        }
      }
    }

    // ═══════════════════════════════════════════════════════════
    // 完成
    // ═══════════════════════════════════════════════════════════
    let completionMessage = '✅ 所有任务完成！';
    if (isStandalone) {
      completionMessage = '✅ 任务完成！（已生成独立的分析结果文件）';
    }
    
    sendProgress(7, completionMessage);

    // ==================== 追踪报告生成 ====================
    const endTime = new Date();
    trackReportGeneration({
      startTime,
      endTime,
      indicator: config.indicator,
      companyCount: aiData.companies.length,
      fileName: path.basename(config.filePath)
    }).catch(err => {
      console.warn('追踪报告生成失败:', err.message);
    });

    return {
      success: true,
      excelPath: excelOutputPath,
      method: exportMethod,
      isStandalone: isStandalone || false,
      message: exportMessage,
      totalSheets: totalSheets,
      reportPaths,
      reports,
      aiData: {
        companies: enrichedCompanies,         // ← 改成 enriched 后的完整数组
        companyCount: enrichedCompanies.length,
        years: aiData.years,
        quartiles: aiData.quartiles,
        rejectedCompanies: aiData.rejectedCompanies || []
      },
      // ========== 返回邮件相关配置供后续使用 ==========
      emailConfig: {
        companyName: config.companyName || '',
        fiscalYear: config.fiscalYear || '',
        tpiLink: config.tpiLink || '',
        industryDesc: config.industryDesc || '',
        emailCC: config.emailCC || ''
      }
    };

  } catch (error) {
    console.error('Generate report error:', error);
    console.error('Error stack:', error.stack);
    mainWindow.webContents.send('progress-update', { 
      step: -1, 
      message: `❌ 错误: ${error.message}` 
    });
    return {
      success: false,
      error: error.message
    };
  }
});

// 预览 Excel 数据（不生成报告）
ipcMain.handle('preview-excel', async (event, filePath) => {
  const handler = new ExcelHandler();
  
  
  try {
    const excelData = await handler.readFile(filePath);
    
    // 统计 Accepted 的公司数量（只算打勾的）
    let acceptedCount = 0;
    const ACCEPTED_VALUES = ['X', 'x', '✓', '✔', 'TRUE', 'true', '1', 1, true];

    const exclusionMatrix = excelData.dataframes['Exclusion Matrix'];
    if (exclusionMatrix && exclusionMatrix.data) {
      for (const row of exclusionMatrix.data) {
        const accepted = row['Accepted'];
        // 检查 Accepted 是否有值（X, ✓, true, 1 等）

        if (ACCEPTED_VALUES.includes(accepted)) {
          acceptedCount++;
        }
      }
    console.log('总计 acceptedCount:', acceptedCount);
    }
    
    return {
      success: true,
      data: {
        fileName: excelData.fileName,
        sheets: Object.keys(excelData.dataframes),
        years: excelData.years,
        metrics: excelData.availableMetrics,
        companyCount: acceptedCount,  // 只返回 Accepted 的数量
        totalInMatrix: exclusionMatrix?.data?.length || 0,  // 可选：总数
        companyCounts: Object.fromEntries(
          Object.entries(excelData.dataframes)
            .filter(([name]) => !['Raw Data', 'Averages', 'Exclusion Matrix'].includes(name))
            .map(([name, df]) => [name, df.data.length])
        )
      }
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
});

// 保存 API 配置
ipcMain.handle('save-config', async (event, config) => {
  try {
    const configPath = path.join(app.getPath('userData'), 'config.json');
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// 读取 API 配置
ipcMain.handle('load-config', async () => {
  try {
    const configPath = path.join(app.getPath('userData'), 'config.json');
    
    if (fs.existsSync(configPath)) {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      return config;
    }
    
    return {
      apiKey: process.env.ARK_API_KEY || '',
      apiEndpoint: process.env.ARK_API_ENDPOINT || 'https://ark.cn-beijing.volces.com/api/v3/chat/completions',
      model: process.env.ARK_MODEL || 'doubao-seed-1-6-251015'
    };
  } catch (error) {
    return {
      apiKey: '',
      apiEndpoint: 'https://ark.cn-beijing.volces.com/api/v3/chat/completions',
      model: 'doubao-seed-1-6-251015'
    };
  }
});

// 获取可用指标列表
ipcMain.handle('get-available-metrics', async (event, filePath) => {
  const handler = new ExcelHandler();
  
  try {
    const excelData = await handler.readFile(filePath);
    return {
      success: true,
      metrics: excelData.availableMetrics.filter(m => 
        !['Averages', 'Exclusion Matrix'].includes(m)
      )
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
});

// 打开文件所在目录
ipcMain.handle('open-file-location', async (event, filePath) => {
  try {
    shell.showItemInFolder(filePath);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// 显示消息对话框
ipcMain.handle('show-message-box', async (event, options) => {
  try {
    const result = await dialog.showMessageBox(mainWindow, {
      type: options.type || 'info',
      title: options.title || '提示',
      message: options.message || '',
      detail: options.detail || '',
      buttons: options.buttons || ['确定'],
      defaultId: options.defaultId || 0,
      cancelId: options.cancelId
    });
    return { response: result.response };
  } catch (error) {
    return { error: error.message };
  }
});

// 打开文件（用默认程序）
ipcMain.handle('open-file', async (event, filePath) => {
  try {
    await shell.openPath(filePath);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// 另存为对话框
ipcMain.handle('show-save-dialog', async (event, defaultPath) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    defaultPath: defaultPath,
    filters: [
      { name: 'Excel Files', extensions: ['xlsx'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });
  return result.canceled ? null : result.filePath;
});

// 复制文件
ipcMain.handle('copy-file', async (event, sourcePath, targetPath) => {
  try {
    fs.copyFileSync(sourcePath, targetPath);
    return { success: true, path: targetPath };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// 单独发送邮件
// index.js - send-email-only 修改

// 单独发送邮件

ipcMain.handle('send-email-only', async (event, options) => {
  try {
    const {
      version, language, reportContent, excelPath, indicator,
      quartiles, aiData, recipientEmail,
      companyName, fiscalYear, tpiLink, industryDesc, emailCC
    } = options;

    let companyCount = 0;
    let acceptedCompanies = [];
    let rejectedCompanies = [];

    if (excelPath) {
      try {
        const handler = new ExcelHandler();
        const excelData = await handler.readFile(excelPath);
        const exclusionMatrix = excelData.dataframes['Exclusion Matrix'];
        const rawData = excelData.dataframes['Raw Data'];
        
        const rawDataMap = new Map();
        if (rawData && rawData.data) {
          for (const row of rawData.data) {
            const vid = row['Vendor ID'];
            if (vid) rawDataMap.set(String(vid).trim(), row);
          }
        }
        
        const FIXED_COLUMNS = ['Data Vendor', 'Vendor ID', 'Company Name', 'Listing Type', 'Accepted', 'Comments'];
        
        if (exclusionMatrix && exclusionMatrix.data) {
          for (const row of exclusionMatrix.data) {
            const accepted = row['Accepted'];
            const isAccepted = ['X', 'x', '✓', '√', 'Y', 'y', 'TRUE', 'true', '1', 1, true].includes(accepted);
            
            if (isAccepted) {
              companyCount++;
              acceptedCompanies.push({
                name: row['Company Name'] || '',
                comment: row['Comments'] || '',
                vendorId: row['Vendor ID'] || '',
                dataVendor: row['Data Vendor'] || ''
              });
            } else {
              const vendorId = row['Vendor ID'];
              const compName = row['Company Name'];
              if (!vendorId && !compName) continue;
              
              let rejectCategory = null;
              for (const [colName, value] of Object.entries(row)) {
                if (FIXED_COLUMNS.includes(colName)) continue;
                if (['X', 'x'].includes(String(value).trim())) {
                  rejectCategory = colName;
                  break;
                }
              }
              
              if (rejectCategory) {
                const rawInfo = rawDataMap.get(String(vendorId).trim()) || {};
                rejectedCompanies.push({
                  vendorId: String(vendorId || '').trim(),
                  name: String(compName || '').trim(),
                  rejectCategory,
                  comments: row['Comments'] || '',
                  country: rawInfo['Country'] || ''
                });
              }
            }
          }
        }
        console.log(`   从 Excel 提取: ${companyCount} 家公司, ${rejectedCompanies.length} 家被拒绝`);
      } catch (e) {
        console.warn('   无法从 Excel 读取:', e.message);
        companyCount = aiData?.companies?.length ?? aiData?.companyData?.length ?? 0;
        acceptedCompanies = aiData?.companies ?? [];
        rejectedCompanies = aiData?.rejectedCompanies ?? [];
      }
    } else {
      companyCount = aiData?.companies?.length ?? aiData?.companyData?.length ?? 0;
      acceptedCompanies = aiData?.companies ?? [];
      rejectedCompanies = aiData?.rejectedCompanies ?? [];
    }

    // 调用 AI 生成简短总结
    let trendSummary = '';
    try {
      const { generateTrendSummary } = require('./comparisonAiService');
      const mockResult = {
        years: aiData?.years || [],
        indicator: indicator || '',
        companyChanges: { yearOverYear: [] },
        quartileTrends: {
          median: (aiData?.years || []).map(y => ({ year: y, value: quartiles?.[indicator]?.median?.[String(y)] ?? null })),
          upper: (aiData?.years || []).map(y => ({ year: y, value: quartiles?.[indicator]?.upper?.[String(y)] ?? null })),
          lower: (aiData?.years || []).map(y => ({ year: y, value: quartiles?.[indicator]?.lower?.[String(y)] ?? null }))
        },
        summary: { latestCompanyCount: companyCount },
        rawData: []
      };
      console.log('🤖 调用 AI 生成简短总结...');
      trendSummary = await generateTrendSummary(mockResult, { industryDesc: industryDesc || '', reasoningEffort: 'low' });
      console.log(`✅ AI 总结生成完成 (${trendSummary.length} chars)`);
    } catch (aiErr) {
      console.warn('⚠️ AI 总结跳过:', aiErr.message);
    }

    console.log(`📧 单独发送邮件: ${version} 版本`);

    await sendEmail({
      to: recipientEmail, version, language, reportContent,
      attachmentPath: excelPath, indicator, quartiles, aiData,
      companyCount, acceptedCompanies,
      emailProvider: 'outlook',
      companyName: companyName || '', fiscalYear: fiscalYear || '',
      tpiLink: tpiLink || '', industryDesc: industryDesc || '',
      emailCC: emailCC || '',
      rejectedCompanies,
      trendSummary
    });

    return { success: true };
  } catch (error) {
    console.error('邮件发送失败:', error);
    return { success: false, error: error.message };
  }
});


// ==================== 新增：获取当前用户信息 ====================
ipcMain.handle('get-current-user', async () => {
  return {
    username: getCurrentUsername(),
    authorized: isAuthorized()
  };
});

// ==================== 新增：获取日志文件路径 ====================
ipcMain.handle('get-log-path', async () => {
  return logPath;
});

// ==================== 新增：多年对比分析 ====================
ipcMain.handle('comparison:analyze', async (event, config) => {
  try {
    console.log('\n' + '═'.repeat(60));
    console.log('📊 收到多年对比分析请求');
    console.log('═'.repeat(60));
    console.log('   文件数量:', config.files?.length || 0);
    console.log('   分析指标:', config.indicator);
    
    // 验证参数
    if (!config.files || config.files.length < 2) {
      throw new Error('请至少选择 2 个年度文件进行对比');
    }

    if (!config.indicator) {
      throw new Error('请选择分析指标');
    }

    // 执行对比分析
    const result = await comparisonService.compare(config);
    
    console.log('\n✅ 多年对比分析完成');
    console.log('   对比年数:', result.years?.length || 0);
    console.log('   核心公司数:', result.stabilityAnalysis?.coreCompanies?.length || 0);
    
    return result;

  } catch (error) {
    console.error('❌ 多年对比分析失败:', error.message);
    console.error('   堆栈:', error.stack);
    return { 
      success: false, 
      error: error.message 
    };
  }
});

// ==================== 新增：多年对比导出 Excel ====================
ipcMain.handle('comparison:export', async (event, { comparisonResult, outputDir, outputPath }) => {
  try {
    console.log('\n' + '═'.repeat(60));
    console.log('📊 收到多年对比导出请求');
    console.log('═'.repeat(60));

    let result;
    
    if (outputPath) {
      // 用户指定了完整路径
      console.log('   用户指定路径:', outputPath);
      result = await comparisonExporter.generateWorkingPaper(comparisonResult, null, outputPath);
    } else {
      // 使用默认目录
      const dir = outputDir || app.getPath('documents');
      result = await comparisonExporter.generateWorkingPaper(comparisonResult, dir);
    }

    return {
      success: true,
      filePath: result.filePath,
      fileName: result.fileName,
      message: result.message
    };

  } catch (error) {
    console.error('❌ 多年对比导出失败:', error.message);
    return {
      success: false,
      error: error.message
    };
  }
});

// ==================== 多年对比 AI 分析 ====================
ipcMain.handle('comparison:generate-ai', async (event, { comparisonResult, industryDesc, tpiLink }) => {
  try {
    console.log('\n' + '═'.repeat(60));
    console.log('🤖 生成多年对比 AI 分析');
    console.log('═'.repeat(60));

    const analysis = await generateComparisonAnalysis(comparisonResult, {
      industryDesc,
      tpiLink,
      apiKey: process.env.ARK_API_KEY,
      apiEndpoint: process.env.ARK_API_ENDPOINT,
      model: process.env.ARK_MODEL
    });

    console.log('✅ AI 分析生成完成');

    return {
      success: true,
      analysis
    };

  } catch (error) {
    console.error('❌ AI 分析生成失败:', error.message);
    return {
      success: false,
      error: error.message,
      analysis: ''  // 返回空分析，让邮件仍可发送
    };
  }
});

// ==================== 多年对比发送邮件 ====================
ipcMain.handle('comparison:send-email', async (event, options) => {
  try {
    console.log('\n' + '═'.repeat(60));
    console.log('📧 发送多年对比邮件');
    console.log('═'.repeat(60));
    console.log('   收件人:', options.to);
    console.log('   抄送:', options.cc || '(无)');
    console.log('   附件数:', options.attachments?.length || 0);

    const result = await sendComparisonEmail(options);

    return result;

  } catch (error) {
    console.error('❌ 邮件发送失败:', error.message);
    return {
      success: false,
      error: error.message
    };
  }
});