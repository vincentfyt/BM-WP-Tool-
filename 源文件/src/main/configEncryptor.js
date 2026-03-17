/**
 * 配置加密/解密模块
 * 使用 Base64 + XOR 混淆，防止普通用户直接查看
 */

const fs = require('fs');
const path = require('path');

// 混淆密钥（可以改成你喜欢的字符串）
const OBFUSCATE_KEY = 'PwC_TP_Tool_2026_Erin';

/**
 * XOR 混淆
 * @param {string} str - 原始字符串
 * @param {string} key - 密钥
 * @returns {string} 混淆后的字符串
 */
function xorObfuscate(str, key) {
  let result = '';
  for (let i = 0; i < str.length; i++) {
    result += String.fromCharCode(
      str.charCodeAt(i) ^ key.charCodeAt(i % key.length)
    );
  }
  return result;
}

/**
 * 加密字符串
 * @param {string} plainText - 明文
 * @returns {string} 加密后的字符串
 */
function encrypt(plainText) {
  const xored = xorObfuscate(plainText, OBFUSCATE_KEY);
  return Buffer.from(xored, 'binary').toString('base64');
}

/**
 * 解密字符串
 * @param {string} encrypted - 加密后的字符串
 * @returns {string} 解密后的明文
 */
function decrypt(encrypted) {
  const xored = Buffer.from(encrypted, 'base64').toString('binary');
  return xorObfuscate(xored, OBFUSCATE_KEY);
}

/**
 * 加密整个配置对象
 * @param {Object} config - 配置对象 { key: value }
 * @returns {Object} 加密后的配置对象
 */
function encryptConfig(config) {
  const encrypted = {};
  for (const [key, value] of Object.entries(config)) {
    encrypted[key] = encrypt(String(value));
  }
  return encrypted;
}

/**
 * 解密整个配置对象
 * @param {Object} encryptedConfig - 加密后的配置对象
 * @returns {Object} 解密后的配置对象
 */
function decryptConfig(encryptedConfig) {
  const decrypted = {};
  for (const [key, value] of Object.entries(encryptedConfig)) {
    decrypted[key] = decrypt(value);
  }
  return decrypted;
}

/**
 * 从加密的 .env.encrypted 文件加载配置
 * @param {string} filePath - 加密配置文件路径
 * @returns {Object} 解密后的配置对象
 */
function loadEncryptedEnv(filePath) {
  if (!fs.existsSync(filePath)) {
    console.warn(`⚠️ 加密配置文件不存在: ${filePath}`);
    return {};
  }
  
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    const encryptedConfig = JSON.parse(content);
    return decryptConfig(encryptedConfig);
  } catch (error) {
    console.error('❌ 加载加密配置失败:', error.message);
    return {};
  }
}

/**
 * 将配置加密后保存到文件
 * @param {Object} config - 配置对象
 * @param {string} filePath - 输出文件路径
 */
function saveEncryptedEnv(config, filePath) {
  const encrypted = encryptConfig(config);
  fs.writeFileSync(filePath, JSON.stringify(encrypted, null, 2), 'utf-8');
  console.log(`✅ 加密配置已保存到: ${filePath}`);
}

module.exports = {
  encrypt,
  decrypt,
  encryptConfig,
  decryptConfig,
  loadEncryptedEnv,
  saveEncryptedEnv,
  OBFUSCATE_KEY
};
