# 转让定价工作底稿AI生成器

基于 Electron + React 的桌面应用，用于转让定价可比公司分析报告的自动化生成。

## 技术栈

- **框架**: Electron 28 + React 18
- **构建**: Vite 5
- **Excel处理**: xlsx (SheetJS)
- **AI调用**: 豆包 (Doubao) API
- **邮件**: nodemailer + Outlook集成

## 项目结构

```
tp-electron-app/
├── package.json           # 项目配置
├── vite.config.js         # Vite构建配置
├── index.html             # HTML入口
│
├── src/
│   ├── main/              # Electron主进程
│   │   ├── index.js       # 主进程入口
│   │   ├── preload.js     # 预加载脚本
│   │   ├── excelHandler.js # Excel处理
│   │   ├── aiService.js   # 豆包API服务
│   │   └── emailService.js # 邮件服务
│   │
│   └── renderer/          # React渲染进程
│       ├── index.jsx      # React入口
│       ├── App.jsx        # 主组件
│       ├── components/
│       │   ├── ConfigPanel.jsx    # 配置面板
│       │   └── StatusDisplay.jsx  # 状态显示
│       └── styles/
│           └── index.css  # 样式文件
│
└── public/                # 静态资源
    └── icon.png           # 应用图标
```

## 快速开始

### 安装依赖

```bash
npm install
```

### 开发模式

```bash
npm run dev
```

这会同时启动 Vite 开发服务器和 Electron 应用。

### 打包构建

```bash
# 构建Windows安装包
npm run build:win
```

## 配置说明

### 豆包API配置

1. 登录 [火山引擎控制台](https://console.volcengine.com/)
2. 进入 "机器学习平台" > "模型推理"
3. 创建推理接入点，获取 Endpoint ID
4. 在应用中输入 API Key

### 年份自动检测

程序会自动从Excel文件中检测年份：
- 扫描所有sheet的表头
- 识别格式为 "20XX" 的年份
- 支持任意年份范围

## 功能特性

### 分析模式
- **单年分析**: 分析最新年度数据
- **多年对比**: 分析所有检测到的年份趋势

### 财务指标
- ROS (销售利润率)
- GM (毛利率)
- OM (营业利润率)
- BR (贝里比率)
- CP (成本加成率)
- FCMU (完全成本加成)
- ROCE (资本回报率)

### 报告版本
- **客户版**: 详细、正式，800-1200字
- **内部版**: 简洁、风险导向，300-500字

### 语言支持
- 中文
- English

### 邮件发送
- Windows: 自动调用Outlook
- 其他平台: SMTP发送

## IPC通信

### 渲染进程 → 主进程

```javascript
// 选择文件
const filePath = await window.electronAPI.selectFile();

// 生成报告
const result = await window.electronAPI.generateReport({
  filePath: '/path/to/input.xlsx',
  mode: 'multi_year',
  indicator: 'ROS',
  language: 'cn',
  versions: ['client', 'internal'],
  sendEmail: false,
  emails: { client: '', internal: '' },
  apiKey: 'your-api-key'
});
```

### 主进程 → 渲染进程

```javascript
// 监听进度更新
window.electronAPI.onProgressUpdate((data) => {
  console.log(data.step, data.message);
});
```

## Excel格式要求

程序期望的sheet名称：
- Summary
- Raw Data
- Exclusion Matrix
- Averages
- GM / OM (ROS) / BR / CP / FCMU / ROCE

关键列：
- Company Name (公司名称)
- Country (国家)
- 年度财务数据列 (如 "2023 (%)")

## 开发说明

### 添加新功能

1. 主进程功能: 在 `src/main/` 添加模块
2. IPC接口: 在 `index.js` 和 `preload.js` 中注册
3. UI组件: 在 `src/renderer/components/` 添加

### 调试

开发模式下会自动打开 DevTools，可以：
- 查看渲染进程日志
- 主进程日志在终端查看
- 使用 React DevTools

## 注意事项

1. **API Key安全**: 不要将API Key提交到代码仓库
2. **文件路径**: 支持中文路径
3. **Outlook集成**: 仅Windows系统支持
4. **打包大小**: 约100-150MB

## License

MIT
