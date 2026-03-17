import React, { useState, useMemo } from 'react';
import QuartileOptimizer from './QuartileOptimizer';

// ========== 功能开关 ==========
const SHOW_EMAIL_SECTION   = false;
const SHOW_REPORT_DETAILS  = false;
// ==============================

/**
 * 把数值格式化成百分比或普通数字
 */
function fmtVal(val, indicator) {
  if (val === null || val === undefined || val === '' || isNaN(Number(val))) return '—';
  const n = Number(val);
  if (indicator === 'BR') return n.toFixed(2);
  // 如果已经是小数形式（< 2），乘 100 再显示
  return (Math.abs(n) < 2 ? (n * 100).toFixed(2) : n.toFixed(2)) + '%';
}

/**
 * 把四分位数值格式化
 */
function fmtQ(val, indicator) {
  if (typeof val !== 'number') return 'N/A';
  return indicator === 'BR' ? val.toFixed(2) : `${(val * 100).toFixed(2)}%`;
}

// ── 公司预览表 ──────────────────────────────────────────
function CompanyPreviewTable({ companies, years, indicator }) {
  const [sortKey, setSortKey]   = useState('num');
  const [sortDir, setSortDir]   = useState('asc');
  const [search,  setSearch]    = useState('');
  const [expanded, setExpanded] = useState(null); // company name

  const topYears = useMemo(() =>
    [...(years || [])].sort((a, b) => b - a).slice(0, 3),
    [years]
  );

  const handleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('desc'); }
  };

  const getSortVal = (c, key) => {
    if (key === 'name')   return (c['Company Name'] || '').toLowerCase();
    if (key === 'num')    return Number(c['#']) || 0;
    if (key === 'wtdAvg') return Number(c['Wtd. Avg.']) || -Infinity;
    return Number(c[key]) || -Infinity;
  };

  const filtered = useMemo(() => {
    if (!Array.isArray(companies)) return [];
    let list = companies.filter(c =>
      !search || (c['Company Name'] || '').toLowerCase().includes(search.toLowerCase())
    );
    list = [...list].sort((a, b) => {
      const va = getSortVal(a, sortKey);
      const vb = getSortVal(b, sortKey);
      if (va < vb) return sortDir === 'asc' ? -1 : 1;
      if (va > vb) return sortDir === 'asc' ?  1 : -1;
      return 0;
    });
    return list;
  }, [companies, search, sortKey, sortDir]);

  const SortIcon = ({ k }) => {
    if (sortKey !== k) return <span style={{ opacity: 0.3 }}>⇅</span>;
    return <span>{sortDir === 'asc' ? '↑' : '↓'}</span>;
  };

  if (!Array.isArray(companies) || companies.length === 0) return null;

  return (
    <div className="company-preview-section">
      <div className="preview-header">
        <h4 className="preview-title">
          <span>🏢</span> 可比公司详情
          <span className="preview-count">{filtered.length} / {companies.length}</span>
        </h4>
        <input
          className="preview-search"
          placeholder="搜索公司名..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      <div className="preview-table-wrap">
        <table className="preview-table">
          <thead>
            <tr>
              <th className="col-num sortable" onClick={() => handleSort('num')}>
                # <SortIcon k="num" />
              </th>
              <th className="col-name sortable" onClick={() => handleSort('name')}>
                公司名称 <SortIcon k="name" />
              </th>
              <th className="col-num sortable" onClick={() => handleSort('wtdAvg')}>
                Wtd.Avg <SortIcon k="wtdAvg" />
              </th>
              {topYears.map(y => (
                <th key={y} className="col-num sortable" onClick={() => handleSort(String(y))}>
                  {y} <SortIcon k={String(y)} />
                </th>
              ))}
              <th className="col-desc">Business Description</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c, i) => {
              const name   = c['Company Name'] || '—';
              const desc   = c['Business description'] || c['comments'] || c['Comments'] || '';
              const isOpen = expanded === name;
              const SHORT  = 80;

              return (
                <tr key={name + i} className={i % 2 === 0 ? 'row-even' : 'row-odd'}>
                  <td className="col-num">{c['#'] ?? i + 1}</td>
                  <td className="col-name">
                    <span className="company-name-text">{name}</span>
                    {c['Country'] && (
                      <span className="company-country">{c['Country']}</span>
                    )}
                  </td>
                  <td className="col-num val-cell">{fmtVal(c['Wtd. Avg.'], indicator)}</td>
                  {topYears.map(y => (
                    <td key={y} className="col-num val-cell">{fmtVal(c[String(y)], indicator)}</td>
                  ))}
                  <td className="col-desc">
                    {desc ? (
                      <>
                        <span className="desc-text">
                          {isOpen ? desc : desc.slice(0, SHORT) + (desc.length > SHORT ? '…' : '')}
                        </span>
                        {desc.length > SHORT && (
                          <button
                            className="desc-toggle"
                            onClick={() => setExpanded(isOpen ? null : name)}
                          >
                            {isOpen ? '收起' : '展开'}
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="desc-empty">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── 主组件 ─────────────────────────────────────────────
function ResultsPanel({ results }) {
  const [saving,       setSaving]       = useState(false);
  const [savedPath,    setSavedPath]    = useState(null);
  const [sendingEmail, setSendingEmail] = useState(null);
  const [clientEmail,  setClientEmail]  = useState('');
  const [internalEmail,setInternalEmail]= useState('');

  const [showOptimizer, setShowOptimizer] = useState(true);
  const handleSaveAs = async () => {
    if (!window.electronAPI || !results?.excelPath) return;
    setSaving(true);
    try {
      const fileName  = results.excelPath.split(/[/\\]/).pop();
      const targetPath = await window.electronAPI.showSaveDialog(fileName);
      if (targetPath) {
        const res = await window.electronAPI.copyFile(results.excelPath, targetPath);
        if (res.success) {
          setSavedPath(targetPath);
        } else {
          alert('保存失败: ' + res.error);
        }
      }
    } catch (err) {
      alert('保存失败: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  // ── 打开目录 ──
  const handleOpenDir = async (filePath) => {
    if (!window.electronAPI) return;
    try { await window.electronAPI.openFileLocation(filePath); }
    catch (err) { alert('打开目录失败: ' + err.message); }
  };

  // ── 发送邮件 ──
  const handleSendEmail = async (version) => {
    const email = version === 'client' ? clientEmail : internalEmail;
    if (!email.trim())                    { alert('请输入收件人邮箱'); return; }
    if (!window.electronAPI?.sendEmailOnly){ alert('邮件功能不可用'); return; }

    setSendingEmail(version);
    try {
      const indicator  = Object.keys(results.aiData?.quartiles || {})[0] || '';
      const emailConfig = results.emailConfig || {};
      const res = await window.electronAPI.sendEmailOnly({
        version,
        language:       results.language || 'cn',
        reportContent:  results.reports?.[version] || '',
        excelPath:      results.excelPath,
        indicator,
        quartiles:      results.aiData?.quartiles || {},
        aiData:         results.aiData,
        recipientEmail: email.trim(),
        companyName:    emailConfig.companyName  || '',
        fiscalYear:     emailConfig.fiscalYear   || '',
        tpiLink:        emailConfig.tpiLink      || '',
        industryDesc:   emailConfig.industryDesc || '',
        emailCC:        emailConfig.emailCC      || '',
      });
      if (!res.success) alert('打开 Outlook 失败: ' + res.error);
    } catch (err) {
      alert('发送邮件失败: ' + err.message);
    } finally {
      setSendingEmail(null);
    }
  };

  // ── 空状态 ──
  if (!results) {
    return (
      <div className="results-panel panel">
        <div className="panel-header">
          <span className="panel-header-icon">📋</span>
          <span className="panel-header-title">生成结果</span>
        </div>
        <div className="panel-body">
          <div className="empty-state">
            <div className="empty-state-icon">📊</div>
            <p className="empty-state-text">生成完成后，结果将显示在这里</p>
          </div>
        </div>
      </div>
    );
  }

  // ── 准备数据 ──
  const indicator       = Object.keys(results.aiData?.quartiles || {})[0] || '';
  const companies       = Array.isArray(results.aiData?.companies) ? results.aiData.companies : [];
  const years           = results.aiData?.years || [];
  const availableVer    = Object.keys(results.reportPaths || {});

  return (
    <div className="results-panel panel">
      <div className="panel-header">
        <span className="panel-header-icon">📋</span>
        <span className="panel-header-title">生成结果</span>
      </div>

      <div className="panel-body">

        {/* ── 统计数字 ── */}
        <div className="stats-grid">
          <div className="stat-card blue">
            <p className="stat-label">可比公司</p>
            <p className="stat-value">{companies.length || results.aiData?.companies || 0}</p>
          </div>
          <div className="stat-card green">
            <p className="stat-label">数据年份</p>
            <p className="stat-value" style={{ fontSize: '16px' }}>
              {years.length ? years.join(', ') : 'N/A'}
            </p>
          </div>
        </div>

        {/* ── 四分位数 ── */}
        {results.aiData?.quartiles && Object.keys(results.aiData.quartiles).length > 0 && (
          <div className="quartiles-section">
            <h4>四分位数区间</h4>
            {Object.entries(results.aiData.quartiles).map(([ind, data]) => (
              <div key={ind} className="quartiles-card">
                <div className="quartile-row">
                  <span className="quartile-label">上四分位 (Q3)</span>
                  <span className="quartile-value">{fmtQ(data.upper?.weighted, ind)}</span>
                </div>
                <div className="quartile-row median">
                  <span className="quartile-label">中位数 (Q2)</span>
                  <span className="quartile-value">{fmtQ(data.median?.weighted, ind)}</span>
                </div>
                <div className="quartile-row">
                  <span className="quartile-label">下四分位 (Q1)</span>
                  <span className="quartile-value">{fmtQ(data.lower?.weighted, ind)}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── 公司预览表（核心新功能） ── */}
        <CompanyPreviewTable
          companies={companies}
          years={years}
          indicator={indicator}
        />

        {/* ── 四分位优化器 ── */}
        {companies.length > 0 && (
          <>
            <button
              className="optimizer-toggle-btn"
              onClick={() => setShowOptimizer(v => !v)}
            >
              {showOptimizer ? '▲ 收起优化器' : '🔧 打开四分位优化器'}
            </button>
            {showOptimizer && (
              <QuartileOptimizer companies={companies} indicator={indicator} />
            )}
          </>
        )}

        {/* ── 邮件发送区（开关控制） ── */}
        {SHOW_EMAIL_SECTION && availableVer.length > 0 && (
          <div className="email-section">
            {/* ...与旧版一致，省略 */}
          </div>
        )}

        {/* ── Excel 保存区 ── */}
        {results.excelPath && (
          <div className="excel-output">
            <div className="excel-output-header">
              <span className="excel-output-icon">📊</span>
              <div className="excel-output-info">
                <h5>Excel 分析文件已就绪</h5>
                <p className="excel-output-path excel-path-small">
                  {results.excelPath}
                </p>
              </div>
            </div>

            {/* 未保存：主操作是"选择保存位置" */}
            {!savedPath && (
              <div className="excel-actions">
                <button
                  className="btn-action primary save-btn"
                  onClick={handleSaveAs}
                  disabled={saving}
                >
                  {saving ? '⏳ 保存中...' : '💾 选择保存位置'}
                </button>
                <p className="save-hint">文件已生成到临时目录，请选择位置另存</p>
              </div>
            )}

            {/* 已保存：显示路径 + 打开目录 */}
            {savedPath && (
              <div className="save-success">
                <span className="save-success-icon">✅</span>
                <div className="save-success-body">
                  <span className="save-success-label">已保存至</span>
                  <code className="save-success-path">{savedPath}</code>
                </div>
                <div className="save-success-actions">
                  <button
                    className="btn-action"
                    onClick={() => handleOpenDir(savedPath)}
                  >
                    📂 打开目录
                  </button>
                  <button
                    className="btn-action"
                    onClick={() => { setSavedPath(null); handleSaveAs(); }}
                  >
                    🔄 另存副本
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── 报告详情（开关控制） ── */}
        {SHOW_REPORT_DETAILS && results.reportPaths &&
          Object.keys(results.reportPaths).length > 0 && (
          <div className="reports-section">
            {/* ...与旧版一致 */}
          </div>
        )}

      </div>
    </div>
  );
}

export default ResultsPanel;