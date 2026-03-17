const axios = require('axios');
const https = require('https');

const { formatDataSummary } = require('./dataConverter');

// 默认配置
const DEFAULT_ENDPOINT = process.env.ARK_API_ENDPOINT || 'https://genai-sharedservice-uat.cn.asia.pwcinternal.com/v1/chat/completions';
const DEFAULT_MODEL = process.env.ARK_MODEL || 'saas.doubao-seed-1.8';
const DEFAULT_API_KEY = process.env.ARK_API_KEY || '';

// 跳过 SSL 验证（PwC 内网代理环境）
const httpsAgent = new https.Agent({ rejectUnauthorized: false });

/**
 * 生成简短分析（关注点 + 公司类型总结）
 */
async function generateReport(options) {
  const {
    aiData,
    mode,
    indicator,
    language = 'cn',  // 默认中文，保留参数兼容性
    version = 'client',
    apiKey = DEFAULT_API_KEY,
    apiEndpoint = DEFAULT_ENDPOINT,
    model = DEFAULT_MODEL,
    reasoningEffort = 'medium'
  } = options;

  // 构建提示词
  const { systemPrompt, userPrompt } = buildPrompts({ aiData, indicator });

  // 判断是否为 reasoning 模型
  const isReasoningModel = model.includes('seed') || model.includes('thinking');

  // 构建请求体
  const requestBody = {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ]
  };

  if (isReasoningModel) {
    requestBody.max_completion_tokens = 2048;  // 简短输出不需要太多
    requestBody.reasoning_effort = reasoningEffort;
  } else {
    requestBody.max_tokens = 1024;
    requestBody.temperature = 0.7;
  }

  try {
    console.log(`📡 调用豆包 API...`);
    console.log(`   模型: ${model}`);
    
    const response = await axios.post(
      apiEndpoint,
      requestBody,
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        timeout: 120000,
        httpsAgent  // 跳过 SSL 证书验证
      }
    );

    console.log(`✅ AI 分析生成成功`);
    
    if (response.data.usage) {
      const usage = response.data.usage;
      console.log(`   Token 使用: prompt=${usage.prompt_tokens}, completion=${usage.completion_tokens}, total=${usage.total_tokens}`);
    }

    return response.data.choices[0].message.content;

  } catch (error) {
    console.error('❌ AI API Error:', error.message);
    
    if (error.response) {
      console.error('   状态码:', error.response.status);
      console.error('   响应:', JSON.stringify(error.response.data, null, 2));
    }
    
    // 开发模式返回模拟数据
    if (process.env.NODE_ENV === 'development') {
      console.log('⚠️  使用模拟数据（开发模式）');
      return getMockReport(aiData, indicator);
    }
    
    throw new Error(`AI生成失败: ${error.message}`);
  }
}

/**
 * 构建提示词
 */
function buildPrompts({ aiData, indicator }) {
  const systemPrompt = `You are a senior transfer pricing consultant writing an email summary.

【Output Requirements】
- Write in English only
- Maximum 150 words total
- Use professional TP terminology: "arm's length range", "interquartile range", "comparable set", "profit level indicator (PLI)", "benchmarking study", "tested party"
- Be concise and professional
- No bullet points, no markdown headers
- No fabricated information

【Output Format】
1. Key observations (2-3 short sentences on the arm's length range and comparable set)
2. Industry summary (1 sentence describing the comparable companies' business profiles)

【Example Tone】
"The arm's length range for the comparable set shows a relatively tight interquartile range, suggesting consistent profitability levels among the comparables. The tested party's margin should be evaluated against this benchmark. The comparable set primarily consists of distributors engaged in wholesale trading of electronic components."`;

  // 格式化数据
  const dataSummary = formatDataSummary(aiData, indicator, 'en');
  
  // 提取公司业务描述列表
  const companyDescriptions = aiData.companies
    .filter(c => c.comment)
    .map(c => `- ${c.name}: ${c.comment}`)
    .join('\n');

  const userPrompt = `【Benchmarking Study Data】
- Comparable set size: ${aiData.companies.length} companies
- Profit level indicator (PLI): ${indicator}
- Financial years: ${aiData.years.join(', ')}

【Interquartile Range (Weighted Average)】
- Upper quartile: ${formatValue(aiData.quartiles[indicator]?.upper?.weighted, indicator)}
- Median: ${formatValue(aiData.quartiles[indicator]?.median?.weighted, indicator)}
- Lower quartile: ${formatValue(aiData.quartiles[indicator]?.lower?.weighted, indicator)}

【Comparable Companies Business Descriptions】
${companyDescriptions || '(No business descriptions available)'}

Please provide:
1. Key observations on the arm's length range (2-3 sentences)
2. Industry summary of the comparable set (1 sentence)`;

  return { systemPrompt, userPrompt };
}

/**
 * 格式化数值
 */
function formatValue(val, indicator) {
  if (typeof val === 'number') {
    return indicator === 'BR' 
      ? val.toFixed(2)
      : `${(val * 100).toFixed(2)}%`;
  }
  return 'N/A';
}

/**
 * 模拟报告（开发测试用）
 */
function getMockReport(aiData, indicator) {
  const quartiles = aiData.quartiles[indicator];
  const median = formatValue(quartiles?.median?.weighted, indicator);
  const lower = formatValue(quartiles?.lower?.weighted, indicator);
  const upper = formatValue(quartiles?.upper?.weighted, indicator);
  
  // 统计有业务描述的公司
  const withDesc = aiData.companies.filter(c => c.comment);
  
  return `The arm's length range for the comparable set of ${aiData.companies.length} companies shows an interquartile range of ${lower} to ${upper}, with a median ${indicator} of ${median}. The tested party's profit level indicator should be evaluated against this benchmark to assess arm's length compliance.

${withDesc.length > 0 
  ? `The comparable set primarily consists of companies engaged in ${withDesc.slice(0, 2).map(c => c.comment?.slice(0, 30)).join(', ')}.`
  : `The comparable set comprises ${aiData.companies.length} companies selected based on functional and risk comparability criteria.`
}`;
}

module.exports = {
  generateReport,
  buildPrompts,
  getMockReport
};