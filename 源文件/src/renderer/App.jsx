import React, { useState, useEffect } from 'react';
import ConfigPanel from './components/ConfigPanel';
import ProgressPanel from './components/ProgressPanel';
import ResultsPanel from './components/ResultsPanel';
//import { ModeSelector, ComparisonConfig, ComparisonResults } from './components/comparison';
import { ModeSelector, ComparisonConfig, ComparisonResultsPanel as ComparisonResults } from './components/comparison';
import './styles/index.css';
import './styles/comparison.css';
import './styles/comparison-visualization.css'; 
import './styles/kpi-dashboard.css';
import './styles/quartile-chart.css';
import './styles/sankey-chart.css';


// 默认配置
const DEFAULT_CONFIG = {
  filePath: '',
  mode: 'single_year',
  indicator: 'GM',
  language: 'cn',
  versions: ['client'],
  sendEmail: false,
  emails: {
    client: '',
    internal: ''
  },
  apiKey: '',
  reasoningEffort: 'medium'
};

// 对比模式默认配置
const DEFAULT_COMPARISON_CONFIG = {
  files: [],  // [{filePath, preview, year}]
  indicator: 'GM',
  // 邮件设置
  emailTo: '',
  emailCC: '',
  industryDesc: '',
  tpiLink: ''
};

function App() {
  // ==================== 通用状态 ====================
  const [isProcessing, setIsProcessing] = useState(false);
  
  // 模式切换: 'single' | 'comparison'
  const [appMode, setAppMode] = useState('single');

  // ==================== 单年分析状态 ====================
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [filePreview, setFilePreview] = useState(null);
  const [progress, setProgress] = useState([]);
  const [results, setResults] = useState(null);

  // ==================== 多年对比状态 ====================
  const [comparisonConfig, setComparisonConfig] = useState(DEFAULT_COMPARISON_CONFIG);
  const [comparisonResults, setComparisonResults] = useState(null);

  // ==================== 初始化 ====================
  
  // 加载保存的配置
  useEffect(() => {
    const loadSavedConfig = async () => {
      if (window.electronAPI) {
        try {
          const savedConfig = await window.electronAPI.loadConfig();
          if (savedConfig?.apiKey) {
            setConfig(prev => ({ ...prev, apiKey: savedConfig.apiKey }));
          }
        } catch (error) {
          console.error('加载配置失败:', error);
        }
      }
    };
    loadSavedConfig();
  }, []);

  // 监听进度更新
  useEffect(() => {
    if (window.electronAPI) {
      window.electronAPI.onProgressUpdate((data) => {
        setProgress(prev => [...prev, data]);
        
        // 如果是完成或错误，停止处理状态
        if (data.step === 7 || data.step === -1) {
          setIsProcessing(false);
        }
      });

      return () => {
        window.electronAPI.removeProgressListener();
      };
    }
  }, []);

  // ==================== 单年分析函数 ====================

  // 选择文件
  const handleSelectFile = async () => {
    if (!window.electronAPI) {
      alert('请在 Electron 环境中运行');
      return;
    }

    try {
      const filePath = await window.electronAPI.selectFile();
      if (filePath) {
        setConfig(prev => ({ ...prev, filePath }));
        
        // 预览文件
        const previewResult = await window.electronAPI.previewExcel(filePath);
        if (previewResult.success) {
          setFilePreview(previewResult.data);
          
          // 自动选择第一个可用指标
          if (previewResult.data.metrics?.length > 0) {
            const firstMetric = previewResult.data.metrics[0];
            setConfig(prev => ({ ...prev, indicator: firstMetric }));
          }
        } else {
          alert('文件预览失败: ' + previewResult.error);
        }
      }
    } catch (error) {
      console.error('选择文件失败:', error);
      alert('选择文件失败: ' + error.message);
    }
  };

  // 更新配置
  const handleConfigChange = (key, value) => {
    setConfig(prev => ({ ...prev, [key]: value }));
  };

  // 更新嵌套配置
  const handleNestedConfigChange = (parentKey, childKey, value) => {
    setConfig(prev => ({
      ...prev,
      [parentKey]: {
        ...prev[parentKey],
        [childKey]: value
      }
    }));
  };

  // 切换报告版本
  const handleVersionToggle = (version) => {
    setConfig(prev => {
      const versions = prev.versions.includes(version)
        ? prev.versions.filter(v => v !== version)
        : [...prev.versions, version];
      
      // 确保至少选择一个版本
      if (versions.length === 0) {
        return prev;
      }
      
      return { ...prev, versions };
    });
  };

  // 开始生成
  const handleGenerate = async () => {
    if (!window.electronAPI) {
      alert('请在 Electron 环境中运行');
      return;
    }

    // 验证配置
    if (!config.filePath) {
      alert('请先选择 Excel 文件');
      return;
    }

    if (!config.indicator) {
      alert('请选择财务指标');
      return;
    }

    // 重置状态
    setProgress([]);
    setResults(null);
    setIsProcessing(true);

    try {
      const result = await window.electronAPI.generateReport(config);
      
      if (result.success) {
        setResults(result);
      } else {
        alert('生成失败: ' + result.error);
      }
    } catch (error) {
      console.error('生成报告失败:', error);
      alert('生成报告失败: ' + error.message);
    } finally {
      setIsProcessing(false);
    }
  };

  // ==================== 多年对比函数 ====================

  // 添加对比文件（支持多选 + 拖拽传入）
  const handleAddComparisonFile = async (droppedPath) => {
    if (!window.electronAPI) {
      alert('请在 Electron 环境中运行');
      return;
    }

    try {
      let filePaths;

      // 如果是拖拽传入的路径（字符串），直接用；否则弹对话框
      if (typeof droppedPath === 'string' && droppedPath.length > 0) {
        filePaths = [droppedPath];
      } else {
        // 使用多选文件对话框
        filePaths = await window.electronAPI.selectMultipleFiles();
      }
      
      if (!filePaths || filePaths.length === 0) {
        return;
      }

      // 过滤已添加的文件
      const existingPaths = new Set(comparisonConfig.files.map(f => f.filePath));
      const newPaths = filePaths.filter(p => !existingPaths.has(p));
      
      if (newPaths.length === 0) {
        alert('所选文件已全部添加');
        return;
      }

      // 检查是否超过最大数量
      const maxFiles = 5;
      const availableSlots = maxFiles - comparisonConfig.files.length;
      const pathsToAdd = newPaths.slice(0, availableSlots);
      
      if (newPaths.length > availableSlots) {
        alert(`最多支持 ${maxFiles} 个文件，已添加前 ${availableSlots} 个`);
      }

      // 批量预览并添加
      const newFiles = [];
      for (const filePath of pathsToAdd) {
        try {
          const previewResult = await window.electronAPI.previewExcel(filePath);
          if (previewResult.success) {
            newFiles.push({
              filePath,
              preview: previewResult.data,
              year: previewResult.data.years?.[0] || '未知'
            });
          } else {
            console.warn(`文件预览失败: ${filePath}`, previewResult.error);
          }
        } catch (err) {
          console.warn(`文件预览出错: ${filePath}`, err);
        }
      }

      if (newFiles.length > 0) {
        setComparisonConfig(prev => ({
          ...prev,
          files: [...prev.files, ...newFiles].sort((a, b) => b.year - a.year)
        }));

        // 自动选择指标
        if (!comparisonConfig.indicator && newFiles[0]?.preview?.metrics?.length > 0) {
          setComparisonConfig(prev => ({
            ...prev,
            indicator: newFiles[0].preview.metrics[0]
          }));
        }
      }

    } catch (error) {
      console.error('选择文件失败:', error);
      alert('选择文件失败: ' + error.message);
    }
  };

  // 移除对比文件
  const handleRemoveComparisonFile = (filePath) => {
    setComparisonConfig(prev => ({
      ...prev,
      files: prev.files.filter(f => f.filePath !== filePath)
    }));
  };

  // 更新对比配置
  const handleComparisonConfigChange = (key, value) => {
    setComparisonConfig(prev => ({ ...prev, [key]: value }));
  };

  // 开始对比
  const handleCompare = async () => {
    if (!window.electronAPI) {
      alert('请在 Electron 环境中运行');
      return;
    }

    // 验证配置
    if (comparisonConfig.files.length < 2) {
      alert('请至少选择 2 个年度文件进行对比');
      return;
    }

    setIsProcessing(true);
    setComparisonResults(null);

    try {
      const config = {
        files: comparisonConfig.files.map(f => ({
          filePath: f.filePath,
          year: f.year
        })),
        indicator: comparisonConfig.indicator
      };

      const result = await window.electronAPI.compareFiles(config);
      
      if (result.success) {
        setComparisonResults(result);
      } else {
        alert('对比分析失败: ' + result.error);
      }
    } catch (error) {
      console.error('对比失败:', error);
      alert('对比失败: ' + error.message);
    } finally {
      setIsProcessing(false);
    }
  };

  // ==================== 渲染 ====================

  return (
    <div className="app-container">
      {/* 左侧：配置面板 */}
      <div className="app-left">
        {/* 模式切换 */}
        <ModeSelector
          mode={appMode}
          onModeChange={setAppMode}
          disabled={isProcessing}
        />

        {/* 根据模式显示不同配置面板 */}
        {appMode === 'single' ? (
          <ConfigPanel
            config={config}
            filePreview={filePreview}
            onSelectFile={handleSelectFile}
            onConfigChange={handleConfigChange}
            onNestedConfigChange={handleNestedConfigChange}
            onVersionToggle={handleVersionToggle}
            onGenerate={handleGenerate}
            disabled={isProcessing}
            isProcessing={isProcessing}
            results={results}
          />
        ) : (
          <ComparisonConfig
            config={comparisonConfig}
            onConfigChange={handleComparisonConfigChange}
            onAddFile={handleAddComparisonFile}
            onRemoveFile={handleRemoveComparisonFile}
            onCompare={handleCompare}
            disabled={isProcessing}
            isProcessing={isProcessing}
            comparisonResults={comparisonResults}
          />
        )}
      </div>

      {/* 右侧：进度和结果 */}
      <div className="app-right">
        {appMode === 'single' ? (
          <>
            <ProgressPanel
              progress={progress}
              isProcessing={isProcessing}
            />
            <ResultsPanel
              results={results}
            />
          </>
        ) : (
          <ComparisonResults
            results={comparisonResults}
          />
        )}
      </div>
    </div>
  );
}

export default App;