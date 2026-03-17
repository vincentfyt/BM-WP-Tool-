import React, { useState, useRef } from 'react';
import EmailAutocomplete from '../EmailAutocomplete';

/**
 * 多年对比配置面板 - 重新设计
 * 卡片式模块化布局，与 ConfigPanel 保持一致
 * 
 * 注意：TP 报告的财年 = 数据年份 + 1
 * 例如：2023 年数据 → FY24 报告
 */
function ComparisonConfig({ 
  config, 
  onConfigChange,
  onAddFile,
  onRemoveFile,
  onCompare,
  disabled,
  isProcessing,
  comparisonResults
}) {
  const files = config.files || [];
  const maxFiles = 5;
  
  const [isSendingEmail, setIsSendingEmail] = useState(false);

  const [isDragOver, setIsDragOver] = useState(false);
  const justDropped = useRef(false);

  const handleDragOver = (e) => { e.preventDefault(); e.stopPropagation(); if (!disabled) setIsDragOver(true); };
  const handleDragLeave = (e) => { e.preventDefault(); e.stopPropagation(); setIsDragOver(false); };
  const handleDrop = (e) => {
    e.preventDefault(); e.stopPropagation(); setIsDragOver(false);
    if (disabled) return;
    const excelFiles = Array.from(e.dataTransfer.files).filter(f => /\.xlsx?$/i.test(f.name));
    if (!excelFiles.length) return alert('请拖入 .xlsx 文件');
    const remaining = maxFiles - files.length;
    if (excelFiles.length > remaining) alert(`最多还能添加 ${remaining} 个文件`);
    excelFiles.slice(0, remaining).forEach(f => {
      if (f.path && onAddFile) onAddFile(f.path);
    });
    justDropped.current = true;
    setTimeout(() => { justDropped.current = false; }, 300);
  };
  /**
   * 将数据年份转换为财年显示
   */
  const toFiscalYear = (dataYear) => {
    const year = parseInt(dataYear);
    if (isNaN(year)) return '未知';
    return `FY${String(year + 1).slice(-2)}`;
  };

  /**
   * 处理发送邮件 - 不再强制要求收件人，直接打开 Outlook
   */
  const handleSendEmail = async () => {
    if (!window.electronAPI) {
      alert('请在 Electron 环境中运行');
      return;
    }

    if (!comparisonResults) {
      alert('请先执行对比分析');
      return;
    }

    setIsSendingEmail(true);

    try {
      // 1. 先导出 Working Paper
      const exportResult = await window.electronAPI.exportComparison({
        comparisonResult: comparisonResults,
        outputDir: null
      });
      
      if (!exportResult.success) {
        throw new Error('导出 Working Paper 失败: ' + exportResult.error);
      }

      // 2. 调用 AI 生成分析
      const aiResult = await window.electronAPI.generateComparisonAI({
        comparisonResult: comparisonResults,
        industryDesc: config.industryDesc || '',
        tpiLink: config.tpiLink || ''
      });

      // 3. 收集附件路径
      const attachments = [exportResult.filePath];
      
      if (files && files.length > 0) {
        for (const file of files) {
          if (file.filePath) {
            attachments.push(file.filePath);
          }
        }
      }

      // 4. 发送邮件 - 收件人可以为空，直接打开 Outlook
      const emailResult = await window.electronAPI.sendComparisonEmail({
        to: config.emailTo || '',  // 允许为空
        cc: config.emailCC || '',
        companyName: config.companyName || '',
        fiscalYear: config.fiscalYear || '',
        comparisonResult: comparisonResults,
        aiAnalysis: aiResult.analysis || '',
        industryDesc: config.industryDesc || '',
        tpiLink: config.tpiLink || '',
        attachments
      });

      if (emailResult.success) {
        window.electronAPI.showMessageBox?.({
          type: 'info',
          title: '邮件已准备',
          message: 'Outlook 邮件窗口已打开',
          detail: '请检查内容后手动发送',
          buttons: ['确定']
        });
      } else {
        throw new Error(emailResult.error || '发送失败');
      }

    } catch (error) {
      console.error('发送邮件失败:', error);
      window.electronAPI.showMessageBox?.({
        type: 'error',
        title: '发送失败',
        message: '邮件发送过程中出现错误',
        detail: error.message,
        buttons: ['确定']
      }) || alert('发送失败: ' + error.message);
    } finally {
      setIsSendingEmail(false);
    }
  };

  // 生成邮件主题预览
  const getSubjectPreview = () => {
    const company = config.companyName || 'XXX公司';
    const fy = config.fiscalYear || 'xx';
    return `${company} FY${fy} Benchmarking Comparison Summary`;
  };

  return (
    <div className="config-panel-v2">
      {/* PWC 品牌标识 */}
      <div className="pwc-brand-header">
        <span className="pwc-brand-text">PwC</span>
        <span className="pwc-brand-subtitle">TP BM-WP Tool - 多年对比</span>
      </div>

      <div className="config-cards-container">
        {/* 卡片 1: 文件选择 */}
        <div 
          className={`config-card ${isDragOver ? 'drag-over' : ''}`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <div className="config-card-header">
            <h3 className="config-card-title">
              <span className="card-icon">📁</span>
              已选文件
            </h3>
            <span className="config-card-badge">{files.length} / {maxFiles}</span>
          </div>
          <div className="config-card-body">
            {files.length > 0 ? (
              <div className="file-list">
                {files.map((file, index) => (
                  <div key={file.filePath} className="file-list-item">
                    <div className="file-list-info">
                      <span className="file-year-badge">{toFiscalYear(file.year)}</span>
                      <span className="file-list-name">
                        {file.filePath.split(/[/\\]/).pop()}
                      </span>
                    </div>
                    <div className="file-list-meta">
                      <span className="file-meta-tag">
                        {file.preview?.companyCount || '?'} 家公司
                      </span>
                      <button
                        className="file-remove-btn"
                        onClick={() => onRemoveFile(file.filePath)}
                        disabled={disabled}
                        title="移除"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="file-list-empty">
                <span className="file-list-empty-icon">📂</span>
                拖入文件到此处，或点击下方按钮添加
              </div>
            )}

            {files.length < maxFiles && (
              <button
                className="add-file-btn"
                onClick={() => { if (!justDropped.current) onAddFile(); }}
                disabled={disabled}
              >
                + 添加年度文件
              </button>
            )}
          </div>
        </div>

        {/* 卡片 2: 对比设置 */}
        <div className="config-card">
          <div className="config-card-header">
            <h3 className="config-card-title">
              <span className="card-icon">📊</span>
              对比设置
            </h3>
          </div>
          <div className="config-card-body">
            <div className="config-select-wrapper">
              <select
                className="config-select"
                value={config.indicator || 'GM'}
                onChange={(e) => onConfigChange('indicator', e.target.value)}
                disabled={disabled}
              >
                <option value="GM">GM (毛利率)</option>
                <option value="OM">OM (营业利润率)</option>
                <option value="CP">CP (成本加成率)</option>
                <option value="BR">BR (贝里比率)</option>
                <option value="FCMU">FCMU (完全成本加成率)</option>
                <option value="ROCE">ROCE (资本回报率)</option>
              </select>
              <span className="config-select-icon">▼</span>
            </div>
          </div>
        </div>

        {/* 卡片 3: 操作按钮 */}
        <div className="config-card">
          <div className="config-card-body">
            <button
              className="btn-generate-v2"
              onClick={onCompare}
              disabled={disabled || files.length < 2}
            >
              {isProcessing ? '⏳ 对比分析中...' : `🔄 开始对比 (${files.length} 年)`}
            </button>

            {files.length < 2 && (
              <div className="config-hint">
                <span className="config-hint-icon">💡</span>
                <span>请至少选择 2 个年度的 Exclusion Matrix 文件进行对比，最多支持 {maxFiles} 年</span>
              </div>
            )}

            {files.length >= 2 && !comparisonResults && !isProcessing && (
              <div className="config-hint success">
                <span className="config-hint-icon">✓</span>
                <span>已选择 {files.length} 个年度，可以开始对比分析</span>
              </div>
            )}
          </div>
        </div>

        {/* 卡片 4: 邮件设置 */}
        <div className="config-card email-config-card">
          <div className="config-card-header">
            <h3 className="config-card-title">
              <span className="card-icon">📧</span>
              邮件设置
            </h3>
          </div>
          <div className="config-card-body">
            <div className="email-config-group">
              {/* 公司名称 + 财年 - 用于邮件主题 */}
              <div className="input-row">
                <div className="input-group flex-2">
                  <label>公司名称</label>
                  <input
                    type="text"
                    value={config.companyName || ''}
                    onChange={(e) => onConfigChange('companyName', e.target.value)}
                    placeholder="例如：ABC公司"
                    disabled={disabled || isSendingEmail}
                    className="config-input"
                  />
                </div>
                <div className="input-group flex-1">
                  <label>财年 (FY)</label>
                  <input
                    type="text"
                    value={config.fiscalYear || ''}
                    onChange={(e) => onConfigChange('fiscalYear', e.target.value)}
                    placeholder="例如：24"
                    disabled={disabled || isSendingEmail}
                    className="config-input"
                  />
                </div>
              </div>

              {/* 邮件主题预览 */}
              <div className="subject-preview">
                📧 主题: {getSubjectPreview()}
              </div>

              {/* 行业描述 */}
              <div className="input-group">
                <label>行业描述 (可选)</label>
                <input
                  type="text"
                  value={config.industryDesc || ''}
                  onChange={(e) => onConfigChange('industryDesc', e.target.value)}
                  placeholder="例如：生产消费电子产品"
                  disabled={disabled || isSendingEmail}
                  className="config-input"
                />
              </div>

              {/* TPI 链接 */}
              <div className="input-group">
                <label>TPI 链接 (可选)</label>
                <input
                  type="text"
                  value={config.tpiLink || ''}
                  onChange={(e) => onConfigChange('tpiLink', e.target.value)}
                  placeholder="https://tpi.pwcinternal.com/..."
                  disabled={disabled || isSendingEmail}
                  className="config-input"
                />
              </div>

              <div className="email-divider"></div>

              {/* 收件人 - 可选 */}
              <EmailAutocomplete
                value={config.emailTo || ''}
                onChange={(val) => onConfigChange('emailTo', val)}
                placeholder="输入姓名搜索（可选，也可在 Outlook 中填写）"
                disabled={disabled || isSendingEmail}
                label="收件人 (To) - 可选"
                multiple={true}
              />

              {/* 抄送 - 可选 */}
              <EmailAutocomplete
                value={config.emailCC || ''}
                onChange={(val) => onConfigChange('emailCC', val)}
                placeholder="输入姓名搜索添加抄送..."
                disabled={disabled || isSendingEmail}
                label="抄送 (CC) - 可选"
                multiple={true}
              />

              {/* 发送邮件按钮 */}
              <button
                className="btn-send-email"
                onClick={handleSendEmail}
                disabled={disabled || isSendingEmail || !comparisonResults}
              >
                {isSendingEmail ? '⏳ 正在处理...' : '📧 打开邮件（带附件）'}
              </button>

              {/* 根据状态显示不同提示 */}
              {!comparisonResults ? (
                <div className="config-hint warning">
                  <span className="config-hint-icon">⚠️</span>
                  <span>请先执行对比分析，然后才能发送邮件</span>
                </div>
              ) : (
                <div className="config-hint">
                  <span className="config-hint-icon">💡</span>
                  <span>点击后将打开 Outlook 邮件窗口，附件和内容已自动填入</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* PWC 底部信息 */}
      <div className="pwc-footer-v2">
        <div className="footer-line"></div>
        <p className="footer-text">
          © {new Date().getFullYear()} PwC. All rights reserved.<br/>
          TP BM-WP Tool v1.4.7 - Developed by Erin Zhu & Vincent
        </p>
      </div>
    </div>
  );
}

export default ComparisonConfig;