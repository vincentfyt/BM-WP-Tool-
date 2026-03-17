// comparison 模块统一导出
export { default as ModeSelector } from './ModeSelector';
export { default as ComparisonConfig } from './ComparisonConfig';
export { default as ComparisonResults } from './ComparisonResults';


// 新增：带 Tab 切换的面板（包含原有功能 + 可视化）
// 如果要禁用可视化，把下面这行注释掉，用上面的 ComparisonResults 即可
//export { default as ComparisonResultsPanel } from './ComparisonResultsPanel';

// KPI 仪表盘
export { default as KPIDashboard, CircularProgress } from './KPIDashboard';


// 四分位数趋势图
export { default as QuartileTrendChart } from './QuartileTrendChart';



export { default as CompanyFlowChart } from './CompanyFlowChart';


// 带 Tab 切换的面板（包含原有功能 + 可视化）
export { default as ComparisonResultsPanel } from './ComparisonResultsPanel'









