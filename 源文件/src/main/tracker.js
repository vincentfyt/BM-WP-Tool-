/**
 * Tracker 使用追踪模块（完整版）
 * 记录工具使用情况到内网 API
 *
 * 依赖: npm i axios
 * 运行环境: Node.js
 */

const axios = require("axios");
const os = require("os");

// ==================== 配置 ====================

// 内网 API 地址
const TRACKER_API_URL =
  "http://10.158.14.78:9001/WebServiceTimeStatistics.asmx/NoteSavingTime";

// 工具信息
const TOOL_INFO = {
  name: "TP_BM_WP_Tool",
  author: "Erin Zhu & Vincent",
  version: "1.3.5",
};

// ==================== 工具函数 ====================

/** 获取当前 Windows 用户名 */
function getOperator() {
  return process.env.USERNAME || os.userInfo().username;
}

/** 获取当前时间戳（毫秒） */
function getCurrentTimestamp() {
  return Date.now();
}

/**
 * 格式化时间为 Unix 时间戳（毫秒）
 * API 要求整型时间戳，不是 ISO 字符串
 */
function formatTime(date) {
  if (date == null) return getCurrentTimestamp();
  if (date instanceof Date) return date.getTime();
  if (typeof date === "number" && Number.isFinite(date)) return date;

  if (typeof date === "string") {
    const parsed = new Date(date).getTime();
    return Number.isFinite(parsed) ? parsed : getCurrentTimestamp();
  }
  return getCurrentTimestamp();
}

/** CustomData 限长（文档要求 < 500） */
function clampCustomData(v) {
  const s = v == null ? "" : String(v);
  return s.length <= 500 ? s : s.slice(0, 500);
}

/** 解析 .asmx XML 返回的 NoteSavingTimeResult 码 */
function parseResultCode(xmlText) {
  const xml = String(xmlText || "");
  const m = xml.match(
    /<NoteSavingTimeResult>\s*(-?\d+)\s*<\/NoteSavingTimeResult>/i
  );
  if (!m) return null;
  return parseInt(m[1], 10);
}

/** 返回码含义 */
function explainCode(code) {
  const meanings = {
    0: "✅ 操作成功",
    "-1": "❌ JSON 参数转换有误（字段类型/格式不对最常见）",
    "-2": "❌ 必填参数缺失（Operator/StartTime/EndTime/ToolName）",
    "-3": "❌ 写入数据库失败（服务端写库异常）",
  };
  return meanings[String(code)] || `未知返回码: ${code}`;
}

/** 强制把 SType 变成整数（符合 guide：整形） */
function normalizeSType(stype, fallback = 1) {
  // 允许传 1 / "1" 这种
  const n = parseInt(stype, 10);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * 发送追踪数据到内网 API
 * @returns {Promise<number|null>} 0 表示成功；否则抛错（你也可以改成返回 null）
 */
async function addSavingTime({
  startTime,
  endTime,
  toolName = TOOL_INFO.name,
  amountOfItems = 1,
  func = "",
  author = TOOL_INFO.author,
  stype = 1, // ✅ 默认整数
  customData = "",
  timeoutMs = 10000,
  debug = true,
} = {}) {
  const operator = getOperator();

  const itemDict = {
    Operator: operator,
    StartTime: formatTime(startTime),
    EndTime: formatTime(endTime),
    ToolName: String(toolName || "").slice(0, 128), // 文档<128
    AmountOfItems: Number.isFinite(Number(amountOfItems))
      ? parseInt(amountOfItems, 10)
      : 1,
    Func: String(func || "").slice(0, 45), // 文档<45
    Author: String(author || "").slice(0, 45), // 文档<45
    SType: normalizeSType(stype, 1), // ✅ 强制整形
    CustomData: clampCustomData(customData),
  };

  const jsonEncoded = encodeURIComponent(JSON.stringify(itemDict));
  const url = `${TRACKER_API_URL}?json=${jsonEncoded}`;

  if (debug) {
    console.log("\n========== Tracker Call ==========");
    console.log("URL:", TRACKER_API_URL);
    console.log("Payload:", JSON.stringify(itemDict, null, 2));
  }

  try {
    const response = await axios.get(url, {
      timeout: timeoutMs,
      headers: { Accept: "text/xml" },
    });

    const code = parseResultCode(response.data);

    if (debug) {
      console.log("HTTP Status:", response.status);
      console.log("Raw XML:", response.data);
      console.log("Result Code:", code, "-", explainCode(code));
      console.log("==================================\n");
    }

    if (code !== 0) {
      // 这里抛错是为了让你主流程能看到失败原因
      throw new Error(`Tracker failed: code=${code} (${explainCode(code)})`);
    }

    return code;
  } catch (error) {
    // 追踪失败通常不影响主流程，但你现在需要定位问题，所以保留详细日志
    const msg = error?.message || String(error);
    console.warn(`⚠️ Tracker request failed: ${msg}`);

    // axios 网络错误时常见 code: ECONNABORTED/ECONNREFUSED/ENOTFOUND
    if (error && error.code) {
      console.warn("Error code:", error.code);
    }

    // 如果有响应，也打印响应体（很关键）
    if (error && error.response) {
      console.warn("HTTP Status:", error.response.status);
      console.warn("Response data:", error.response.data);
      const code = parseResultCode(error.response.data);
      console.warn("Parsed Result Code:", code, "-", explainCode(code));
    }

    return null;
  }
}

// ==================== 便捷方法 ====================

/** 追踪报告生成 */
async function trackReportGeneration({
  startTime,
  endTime,
  indicator,
  companyCount,
  fileName,
  debug = false,
} = {}) {
  return addSavingTime({
    startTime,
    endTime,
    toolName: TOOL_INFO.name,
    amountOfItems: companyCount ?? 1,
    func: "GenerateReport",
    author: TOOL_INFO.author,
    stype: 1, // ✅ 不要传字符串！用整数分类
    customData: JSON.stringify({
      indicator,
      companyCount,
      fileName,
      version: TOOL_INFO.version,
    }),
    debug,
  });
}

/** 追踪应用启动 */
async function trackAppStart({ debug = true } = {}) {
  const now = getCurrentTimestamp();
  return addSavingTime({
    startTime: now,
    endTime: now,
    func: "AppStart",
    amountOfItems: 1,
    stype: 1, // ✅ 整数
    customData: JSON.stringify({
      event: "startup",
      platform: os.platform(),
      version: TOOL_INFO.version,
    }),
    debug,
  });
}

/** 追踪邮件发送 */
async function trackEmailSent({ version, indicator, debug = false } = {}) {
  const now = getCurrentTimestamp();
  return addSavingTime({
    startTime: now,
    endTime: now,
    func: "SendEmail",
    amountOfItems: 1,
    stype: 1, // ✅ 整数
    customData: JSON.stringify({ indicator, version }),
    debug,
  });
}

module.exports = {
  addSavingTime,
  trackReportGeneration,
  trackAppStart,
  trackEmailSent,
  getOperator,
  getCurrentTimestamp,
  TOOL_INFO,
  TRACKER_API_URL,
};
