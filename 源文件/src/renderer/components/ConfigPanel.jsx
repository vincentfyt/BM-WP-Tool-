import React, { useState, useRef } from 'react';
import EmailAutocomplete from './EmailAutocomplete';

// 财务指标选项
const INDICATORS = [
  { value: 'GM', label: 'GM', fullLabel: '毛利率' },
  { value: 'OM(ROS)', label: 'OM', fullLabel: '营业利润率' },
  { value: 'BR', label: 'BR', fullLabel: '贝里比率' },
  { value: 'CP', label: 'CP', fullLabel: '成本加成率' },
  { value: 'FCMU', label: 'FCMU', fullLabel: '完全成本加成率' },
  { value: 'ROCE', label: 'ROCE', fullLabel: '资本回报率' }
];

/**
 * 单年度配置面板 - 重新设计
 * 卡片式布局，邮件设置在生成报告后显示
 */
function ConfigPanel({
  config = {},
  filePreview,
  onSelectFile,
  onConfigChange,
  onNestedConfigChange,
  onVersionToggle,
  onGenerate,
  onSendEmail,  // 新增：发送邮件回调
  disabled,
  isProcessing,
  results  // 新增：生成结果，用于判断是否显示邮件设置
}) {
  const [isSendingEmail, setIsSendingEmail] = useState(false);


  const [isDragOver, setIsDragOver] = useState(false);
  const justDropped = useRef(false);

  const handleDragOver = (e) => { e.preventDefault(); e.stopPropagation(); if (!disabled) setIsDragOver(true); };
  const handleDragLeave = (e) => { e.preventDefault(); e.stopPropagation(); setIsDragOver(false); };
  const handleDrop = (e) => {
    e.preventDefault(); e.stopPropagation(); setIsDragOver(false);
    if (disabled) return;
    const file = Array.from(e.dataTransfer.files).find(f => /\.xlsx?$/i.test(f.name));
    if (!file?.path) return alert('请拖入 .xlsx 文件');
    onConfigChange('filePath', file.path);
    justDropped.current = true;
    setTimeout(() => { justDropped.current = false; }, 300);
  };



  // 防御性检查：确保 config 有默认值
  const safeConfig = {
    filePath: '',
    mode: 'single_year',
    indicator: 'GM',
    language: 'cn',
    versions: ['client'],
    emails: { client: '', internal: '' },
    emailCC: '',
    companyName: '',
    fiscalYear: '',
    tpiLink: '',
    industryDesc: '',
    ...config
  };

  // 获取文件名
  const getFileName = (filePath) => {
    if (!filePath) return '';
    return filePath.split(/[/\\]/).pop();
  };

  // 生成邮件主题预览
  const getSubjectPreview = () => {
    const company = safeConfig.companyName || 'XXX公司';
    const fy = safeConfig.fiscalYear || 'xx';
    return `${company} FY${fy} Benchmarking Analysis Summary`;
  };

  // 处理发送邮件
  const handleSendEmail = async () => {
    if (!window.electronAPI?.sendEmailOnly) {
      alert('邮件功能不可用，请确保应用已更新');
      return;
    }

    if (!results) {
      alert('请先生成报告');
      return;
    }

    setIsSendingEmail(true);
    
    try {
      const indicator = Object.keys(results.aiData?.quartiles || {})[0] || '';
      
      const result = await window.electronAPI.sendEmailOnly({
        version: 'client',
        language: safeConfig.language || 'cn',
        reportContent: results.reports?.client || '',
        excelPath: results.excelPath,
        indicator,
        quartiles: results.aiData?.quartiles || {},
        aiData: results.aiData,
        recipientEmail: safeConfig.emails?.client || '',
        companyName: safeConfig.companyName || '',
        fiscalYear: safeConfig.fiscalYear || '',
        tpiLink: safeConfig.tpiLink || '',
        industryDesc: safeConfig.industryDesc || '',
        emailCC: safeConfig.emailCC || ''
      });

      if (result.success) {
        window.electronAPI.showMessageBox?.({
          type: 'info',
          title: '邮件已准备',
          message: 'Outlook 邮件窗口已打开',
          detail: '请检查内容后手动发送',
          buttons: ['确定']
        });
      } else {
        alert('打开 Outlook 失败: ' + result.error);
      }
    } catch (error) {
      console.error('发送邮件失败:', error);
      alert('发送邮件失败: ' + error.message);
    } finally {
      setIsSendingEmail(false);
    }
  };

  return (
    <div className="config-panel-v2">
      {/* PWC 品牌标识 */}
      <div className="pwc-brand-header">
        <span className="pwc-brand-text">PwC</span>
        <span className="pwc-brand-subtitle">TP BM-WP Tool</span>
      </div>

      <div className="config-cards-container">
        {/* 卡片 1: 文件选择 */}
        <div className="config-card">
          <div className="config-card-header">
            <h3 className="config-card-title">
              <span className="card-icon">📁</span>
              上传 Excel 文件
            </h3>
          </div>
          <div className="config-card-body">
            <div 
              className={`file-upload-area ${isDragOver ? 'drag-over' : ''}`}
              onClick={!disabled ? () => { if (!justDropped.current) onSelectFile(); } : undefined}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              {safeConfig.filePath ? (
                <div className="file-selected">
                  <span className="file-icon">📊</span>
                  <div className="file-info">
                    <span className="file-name">{getFileName(safeConfig.filePath)}</span>
                    <span className="file-path">{safeConfig.filePath}</span>
                  </div>
                  <button 
                    className="file-change-btn"
                    onClick={(e) => { e.stopPropagation(); onSelectFile(); }}
                    disabled={disabled}
                  >
                    更换
                  </button>
                </div>
              ) : (
                <div className="file-placeholder">
                  <span className="upload-icon">📤</span>
                  <span className="upload-text">点击选择或拖入 TNMM 导出文件</span>
                  <span className="upload-hint">支持 .xlsx 格式</span>
                </div>
              )}
            </div>

            {/* 文件预览信息 */}
            {filePreview && (
              <div className="file-preview-info">
                <span className="preview-tag">
                  📅 {filePreview.years?.join(', ') || '未知年份'}
                </span>
                <span className="preview-tag">
                  🏢 {filePreview.companyCount || '?'} 家公司
                </span>
              </div>
            )}
          </div>
        </div>

        {/* 卡片 2: 财务指标选择 */}
        <div className="config-card">
          <div className="config-card-header">
            <h3 className="config-card-title">
              <span className="card-icon">📊</span>
              选择财务指标
            </h3>
          </div>
          <div className="config-card-body">
            <div className="indicator-grid">
              {INDICATORS.map(ind => (
                <label 
                  key={ind.value} 
                  className={`indicator-option ${safeConfig.indicator === ind.value ? 'selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="indicator"
                    value={ind.value}
                    checked={safeConfig.indicator === ind.value}
                    onChange={(e) => onConfigChange('indicator', e.target.value)}
                    disabled={disabled}
                  />
                  <span className="indicator-label">{ind.label}</span>
                  <span className="indicator-desc">{ind.fullLabel}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* 卡片 3: 操作按钮 */}
        <div className="config-card">
          <div className="config-card-body">
            <button
              className="btn-generate-v2"
              onClick={onGenerate}
              disabled={disabled || !safeConfig.filePath || isProcessing}
            >
              {isProcessing ? (
                <>⏳ 生成中...</>
              ) : (
                <>🚀 开始分析</>
              )}
            </button>

            {!safeConfig.filePath && (
              <div className="config-hint">
                <span className="config-hint-icon">💡</span>
                <span>请先选择 Excel 文件</span>
              </div>
            )}

            {safeConfig.filePath && !results && !isProcessing && (
              <div className="config-hint success">
                <span className="config-hint-icon">✓</span>
                <span>文件已选择，可以开始生成报告</span>
              </div>
            )}
          </div>
        </div>

        {/* 卡片 4: 邮件设置 - 始终显示 */}
        <div className="config-card email-config-card">
          <div className="config-card-header">
            <h3 className="config-card-title">
              <span className="card-icon">📧</span>
              邮件设置
            </h3>
          </div>
          <div className="config-card-body">
            <div className="email-config-group">
              {/* 公司名称 + 财年 */}
              <div className="input-row">
                <div className="input-group flex-2">
                  <label>公司名称</label>
                  <input
                    type="text"
                    value={safeConfig.companyName || ''}
                    onChange={(e) => onConfigChange('companyName', e.target.value)}
                    placeholder="例如：xx公司"
                    disabled={disabled || isSendingEmail}
                    className="config-input"
                  />
                </div>
                <div className="input-group flex-1">
                  <label>财年 (FY)</label>
                  <input
                    type="text"
                    value={safeConfig.fiscalYear || ''}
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
                  value={safeConfig.industryDesc || ''}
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
                  value={safeConfig.tpiLink || ''}
                  onChange={(e) => onConfigChange('tpiLink', e.target.value)}
                  placeholder="https://tpi.pwcinternal.com/..."
                  disabled={disabled || isSendingEmail}
                  className="config-input"
                />
              </div>

              <div className="email-divider"></div>

              {/* 收件人 - 可选 */}
              <EmailAutocomplete
                value={safeConfig.emails?.client || ''}
                onChange={(val) => onNestedConfigChange('emails', 'client', val)}
                placeholder="输入姓名搜索（可选，也可在 Outlook 中填写）"
                disabled={disabled || isSendingEmail}
                label="收件人 (To) - 可选"
                multiple={true}
              />

              {/* 抄送 - 可选 */}
              <EmailAutocomplete
                value={safeConfig.emailCC || ''}
                onChange={(val) => onConfigChange('emailCC', val)}
                placeholder="输入姓名搜索添加抄送..."
                disabled={disabled || isSendingEmail}
                label="抄送 (CC) - 可选"
                multiple={true}
              />

              {/* 发送邮件按钮 - 没有结果时禁用 */}
              <button
                className="btn-send-email"
                onClick={handleSendEmail}
                disabled={disabled || isSendingEmail || !results}
              >
                {isSendingEmail ? '⏳ 正在处理...' : '📧 打开邮件（带附件）'}
              </button>

              {/* 根据状态显示不同提示 */}
              {!results ? (
                <div className="config-hint warning">
                  <span className="config-hint-icon">⚠️</span>
                  <span>请先生成报告，然后才能发送邮件</span>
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
          TP BM-WP Tool v1.3.5 - Developed by Erin Zhu & Vincent
        </p>
      </div>
    </div>
  );
}

export default ConfigPanel;