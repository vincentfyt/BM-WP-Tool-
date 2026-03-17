const { contextBridge, ipcRenderer } = require('electron');

// 暴露安全的 API 给渲染进程
contextBridge.exposeInMainWorld('electronAPI', {
  // ==================== 文件操作 ====================
  
  // 选择文件
  selectFile: () => ipcRenderer.invoke('select-file'),
  
  // 预览 Excel 数据（不生成报告）
  previewExcel: (filePath) => ipcRenderer.invoke('preview-excel', filePath),
  
  // 获取可用指标列表
  getAvailableMetrics: (filePath) => ipcRenderer.invoke('get-available-metrics', filePath),
  
  // ==================== 报告生成 ====================
  
  // 生成报告（完整流程）
  generateReport: (config) => ipcRenderer.invoke('generate-report', config),
  
  // ==================== 进度监听 ====================
  
  // 监听进度更新
  onProgressUpdate: (callback) => {
    ipcRenderer.on('progress-update', (event, data) => callback(data));
  },
  
  // 移除进度监听
  removeProgressListener: () => {
    ipcRenderer.removeAllListeners('progress-update');
  },
  
  // ==================== 配置管理 ====================
  
  // 保存配置
  saveConfig: (config) => ipcRenderer.invoke('save-config', config),
  
  // 加载配置
  loadConfig: () => ipcRenderer.invoke('load-config'),


  // 打开文件所在目录
  openFileLocation: (filePath) => ipcRenderer.invoke('open-file-location', filePath),

  // 另存为对话框
  showSaveDialog: (defaultPath) => ipcRenderer.invoke('show-save-dialog', defaultPath),

  // 复制文件
  copyFile: (sourcePath, targetPath) => ipcRenderer.invoke('copy-file', sourcePath, targetPath),

  // 单独发送邮件
  sendEmailOnly: (options) => ipcRenderer.invoke('send-email-only', options),

  // 多年对比分析 
  compareFiles: (config) => ipcRenderer.invoke('comparison:analyze', config),

  // 选择多年文件
  selectMultipleFiles: () => ipcRenderer.invoke('select-multiple-files'),

  // 导出对比文件
  compareFiles: (config) => ipcRenderer.invoke('comparison:analyze', config),
  exportComparison: (options) => ipcRenderer.invoke('comparison:export', options),
  openFileLocation: (filePath) => ipcRenderer.invoke('open-file-location', filePath),
  showSaveDialog: (defaultPath) => ipcRenderer.invoke('show-save-dialog', defaultPath),
  showMessageBox: (options) => ipcRenderer.invoke('show-message-box', options),
  openFile: (filePath) => ipcRenderer.invoke('open-file', filePath),

  // ==================== 多年对比邮件相关 ====================

  // 生成多年对比 AI 分析
  generateComparisonAI: (options) => ipcRenderer.invoke('comparison:generate-ai', options),

  // 发送多年对比邮件
  sendComparisonEmail: (options) => ipcRenderer.invoke('comparison:send-email', options),

});

// 打印加载成功信息（调试用）
console.log('Preload script loaded successfully');