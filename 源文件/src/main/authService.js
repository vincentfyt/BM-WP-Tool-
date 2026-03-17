/**
 * 白名单验证模块 v3.0
 * 
 * 白名单来源优先级：
 *   1. 本地缓存（24小时有效，秒级响应）
 *   2. SharePoint List（缓存过期时，通过 Electron SSO 获取）
 *   3. 过期缓存（SharePoint 不可用时继续用旧数据）
 *   4. whitelist.encrypted 文件（兜底）
 *   5. 硬编码 ENCRYPTED_WHITELIST（最后兜底）
 * 
 * SSO 策略：
 *   - 先检查 Electron session 是否已有 FedAuth（进程内复用）
 *   - 没有才弹隐藏 BrowserWindow 做 SSO
 *   - 监听 FedAuth cookie 出现即完成（不等页面加载完）
 *   - 一个进程生命周期内最多尝试一次 SSO
 */

const os = require('os');
const fs = require('fs');
const path = require('path');
const https = require('https');
const { URL } = require('url');
const { decrypt, encrypt } = require('./configEncryptor');

// ==================== 配置 ====================

const SHAREPOINT_CONFIG = {
  siteUrl: 'https://cnpwc.sharepoint.cn/sites/TPConnect-TeamSite/AI',
  listName: 'AI tools testing group',
  usernameField: 'StaffName',
  timeout: 45000,  // SSO 最长等 45 秒（PwC ADFS 比较慢）
};

const CACHE_CONFIG = {
  validHours: 24,
  fileName: 'whitelist_cache.json',
};

const WHITELIST_FILE_PATH = path.resolve(__dirname, '../../whitelist.encrypted');

const ENCRYPTED_WHITELIST = [
  // 硬编码兜底
];

// 进程级状态：本次启动是否已尝试过 SSO
let _ssoAttempted = false;

// ==================== 工具函数 ====================

function getAppDir() {
  if (process.resourcesPath) return path.dirname(process.resourcesPath);
  return path.resolve(__dirname, '../..');
}

function getCachePath() {
  return path.join(getAppDir(), CACHE_CONFIG.fileName);
}

function getCurrentUsername() {
  return process.env.USERNAME || os.userInfo().username;
}

// ==================== 缓存管理 ====================

function loadCache() {
  try {
    const p = getCachePath();
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf-8'));
  } catch (e) {
    console.warn(`⚠️ 读取缓存失败: ${e.message}`);
  }
  return null;
}

function saveCache(whitelist) {
  try {
    fs.writeFileSync(getCachePath(), JSON.stringify({
      updated_at: new Date().toISOString(),
      whitelist,
    }, null, 2), 'utf-8');
    console.log(`✅ 白名单缓存已更新 (${whitelist.length} 人)`);
  } catch (e) {
    console.warn(`⚠️ 保存缓存失败: ${e.message}`);
  }
}

function isCacheValid(data) {
  if (!data?.updated_at || !data?.whitelist?.length) return false;
  try {
    return (Date.now() - new Date(data.updated_at).getTime()) / 3600000 < CACHE_CONFIG.validHours;
  } catch { return false; }
}

// ==================== SharePoint SSO ====================

/**
 * 检查 session 是否已有 FedAuth（进程内复用）
 */
async function hasValidSession() {
  try {
    const { session } = require('electron');
    const cookies = await session.defaultSession.cookies.get({
      url: SHAREPOINT_CONFIG.siteUrl,
      name: 'FedAuth',
    });
    return cookies.length > 0;
  } catch { return false; }
}

/**
 * 隐藏 BrowserWindow 做 SSO
 * 
 * 认证链（PowerShell 验证过的）:
 *   SharePoint → Azure AD (login.partner.microsoftonline.cn)
 *   → PwC ADFS (fedsvc.cn.pwc.com) → Azure AD → SharePoint
 *   → 写入 FedAuth + rtFa cookies
 *   约 30-35 秒
 */
async function doSsoAuth() {
  let BrowserWindow, session;
  try {
    ({ BrowserWindow, session } = require('electron'));
  } catch {
    console.warn('⚠️ 非 Electron 环境');
    return false;
  }

  const { siteUrl, timeout } = SHAREPOINT_CONFIG;
  console.log('🔐 SSO 认证中（首次启动或 session 过期）...');
  const start = Date.now();

  return new Promise((resolve) => {
    let done = false;
    const ses = session.defaultSession;

    const win = new BrowserWindow({
      show: true,
      width: 400,
      height: 600,
      webPreferences: { nodeIntegration: false, contextIsolation: true },
    });

    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        console.warn(`⚠️ SSO 超时 (${timeout / 1000}s)`);
        ses.cookies.removeListener('changed', onCookie);
        win.close();
        resolve(false);
      }
    }, timeout);

    const onCookie = (_event, cookie, _cause, removed) => {
      if (done || removed) return;
      if (cookie.name === 'FedAuth' && cookie.domain.includes('sharepoint.cn')) {
        // 等 500ms 让 rtFa 也写入
        setTimeout(() => {
          if (!done) {
            done = true;
            clearTimeout(timer);
            ses.cookies.removeListener('changed', onCookie);
            console.log(`✅ SSO 完成 (${((Date.now() - start) / 1000).toFixed(1)}s)`);
            win.close();
            resolve(true);
          }
        }, 500);
      }
    };

    ses.cookies.on('changed', onCookie);
    win.loadURL(siteUrl);
  });
}

/**
 * 确保有有效 session
 * - 已有 FedAuth → 直接用
 * - 没有且没试过 → 做 SSO
 * - 没有但试过了 → 放弃（用缓存/本地兜底）
 */
async function ensureAuth() {
  if (await hasValidSession()) return true;
  if (_ssoAttempted) {
    console.log('⚠️ 本次启动已尝试过 SSO，跳过');
    return false;
  }
  _ssoAttempted = true;
  return await doSsoAuth();
}

// ==================== SharePoint API ====================

async function fetchWhitelistFromSharePoint() {
  const { siteUrl, listName, usernameField } = SHAREPOINT_CONFIG;
  if (!siteUrl || !listName) return [];

  if (!(await ensureAuth())) return [];

  const apiUrl = `${siteUrl}/_api/web/lists/getbytitle('${encodeURIComponent(listName)}')/items?$select=${usernameField}`;
  console.log('📡 请求 SharePoint API...');

  // 方式A: Electron net（自动带 session cookies）
  let users = await requestViaNet(apiUrl, usernameField);
  if (users.length > 0) return users;

  // 方式B: 手动 cookie 兜底
  console.log('   尝试手动 cookie 方式...');
  return await requestViaHttps(apiUrl, usernameField);
}

function requestViaNet(apiUrl, field) {
  return new Promise((resolve) => {
    try {
      const { net } = require('electron');
      const req = net.request({ url: apiUrl, useSessionCookies: true });
      req.setHeader('Accept', 'application/json;odata=nometadata');

      let body = '';
      let resolved = false;

      // ======= 加超时 =======
      const timer = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          console.warn('⚠️ net.request 超时 (15s)');
          req.abort();
          resolve([]);
        }
      }, 15000);
      // =======================

      req.on('response', (res) => {
        console.log(`   net.request 状态码: ${res.statusCode}`);
        console.log(`   headers:`, JSON.stringify(res.headers));
        
        if (res.statusCode !== 200) {
          clearTimeout(timer);
          resolved = true;
          console.warn(`⚠️ API 返回 ${res.statusCode}`);
          resolve([]);
          return;
        }
        res.on('data', (c) => { body += c.toString(); });
        res.on('end', () => {
          if (!resolved) {
            clearTimeout(timer);
            resolved = true;
            console.log(`   响应体长度: ${body.length}`);
            resolve(parseUsers(body, field));
          }
        });
      });
      req.on('error', (e) => {
        if (!resolved) {
          clearTimeout(timer);
          resolved = true;
          console.warn(`⚠️ net: ${e.message}`);
          resolve([]);
        }
      });
      req.end();
    } catch (e) {
      console.warn(`⚠️ net.request 异常: ${e.message}`);
      resolve([]);
    }
  });
}

async function requestViaHttps(apiUrl, field) {
  try {
    const { session } = require('electron');
    const cookies = await session.defaultSession.cookies.get({ url: SHAREPOINT_CONFIG.siteUrl });
    if (!cookies.length) return [];

    const cookieStr = cookies.map(c => `${c.name}=${c.value}`).join('; ');
    const u = new URL(apiUrl);

    return new Promise((resolve) => {
      const req = https.request({
        hostname: u.hostname, path: u.pathname + u.search, method: 'GET',
        headers: { 'Accept': 'application/json;odata=nometadata', 'Cookie': cookieStr },
        rejectUnauthorized: false, timeout: 10000,
      }, (res) => {
        let body = '';
        if (res.statusCode !== 200) { resolve([]); return; }
        res.on('data', (c) => { body += c.toString(); });
        res.on('end', () => resolve(parseUsers(body, field)));
      });
      req.on('error', () => resolve([]));
      req.on('timeout', () => { req.destroy(); resolve([]); });
      req.end();
    });
  } catch { return []; }
}

function parseUsers(body, field) {
  try {
    const users = (JSON.parse(body).value || [])
      .map(item => item[field])
      .filter(n => n && typeof n === 'string');
    if (users.length) console.log(`✅ 获取到 ${users.length} 个用户`);
    return users;
  } catch { return []; }
}

// ==================== 本地白名单 ====================

function loadWhitelistFromFile() {
  try {
    if (fs.existsSync(WHITELIST_FILE_PATH)) {
      const data = JSON.parse(fs.readFileSync(WHITELIST_FILE_PATH, 'utf-8'));
      return data.users || [];
    }
  } catch {} return [];
}

function decryptLocalWhitelist() {
  let list = loadWhitelistFromFile();
  if (!list.length) list = ENCRYPTED_WHITELIST;
  if (list.length) console.log('📋 使用本地白名单');
  return list.map(e => { try { return decrypt(e).toLowerCase(); } catch { return ''; } })
    .filter(n => n.length > 0);
}

// ==================== 主接口 ====================

/**
 * 获取白名单（异步）
 * 正常路径：读缓存 → 秒级返回
 * 缓存过期：SSO + API → 30-40 秒（仅首次）
 */
async function getWhitelistAsync() {
  const cache = loadCache();

  // 1. 有效缓存 → 秒回
  if (isCacheValid(cache)) {
    console.log(`📋 使用缓存 (${cache.whitelist.length} 人)`);
    return cache.whitelist.map(n => n.toLowerCase());
  }

  // [临时] 跳过 SharePoint SSO，直接用本地白名单
  // TODO: 恢复 SharePoint 验证时删除此段
  if (cache?.whitelist?.length) {
    console.log('📋 使用本地缓存 (跳过 SharePoint)');
    return cache.whitelist.map(n => n.toLowerCase());
  }
  console.log('📋 使用本地白名单 (跳过 SharePoint)');
  return decryptLocalWhitelist();
}

function getWhitelist() {
  const cache = loadCache();
  if (cache?.whitelist?.length) return cache.whitelist.map(n => n.toLowerCase());
  return decryptLocalWhitelist();
}

// ==================== 验证接口 ====================

function matchUser(username, whitelist) {
  if (!whitelist.length) return true;
  const clean = username.toLowerCase().replace(/[\s.]/g, '');
  return whitelist.some(name => {
    const nc = name.replace(/[\s.]/g, '');
    return clean.includes(nc) || nc.includes(clean);
  });
}

async function validateUserAsync() {
  const username = getCurrentUsername();
  const whitelist = await getWhitelistAsync();
  if (!whitelist.length) {
    console.log('⚠️ 白名单为空，开发模式');
    return { authorized: true, username, message: '开发模式' };
  }
  if (matchUser(username, whitelist)) {
    console.log(`✅ 验证通过: ${username}`);
    return { authorized: true, username, message: '验证通过' };
  }
  console.log(`❌ 未授权: ${username}`);
  return { authorized: false, username, message: `用户 "${username}" 未获得授权使用此工具，请联系管理员。` };
}

function validateUser() {
  const username = getCurrentUsername();
  const whitelist = getWhitelist();
  if (!whitelist.length) return { authorized: true, username, message: '开发模式' };
  if (matchUser(username, whitelist)) return { authorized: true, username, message: '验证通过' };
  return { authorized: false, username, message: `用户 "${username}" 未获得授权使用此工具，请联系管理员。` };
}

async function isAuthorizedAsync() { return (await validateUserAsync()).authorized; }
function isAuthorized() { return validateUser().authorized; }

async function refreshWhitelist() {
  console.log('🔄 强制刷新...');
  _ssoAttempted = false;
  const users = await fetchWhitelistFromSharePoint();
  if (users.length > 0) { saveCache(users); return users; }
  return [];
}

// ==================== 工具函数 ====================

function encryptUsername(u) { return encrypt(u.toLowerCase()); }
function encryptWhitelist(arr) { return arr.map(n => encrypt(n.toLowerCase())); }

function saveWhitelistToFile(usernames, filePath = null) {
  const p = filePath || WHITELIST_FILE_PATH;
  const enc = encryptWhitelist(usernames);
  fs.writeFileSync(p, JSON.stringify({
    _comment: 'PwC TP Tool Whitelist - DO NOT EDIT',
    _updated: new Date().toISOString(),
    _count: enc.length, users: enc,
  }, null, 2), 'utf-8');
  console.log(`✅ 白名单已保存: ${p} (${enc.length} 人)`);
  return p;
}

function printEncryptedWhitelist(usernames) {
  const enc = encryptWhitelist(usernames);
  console.log('\nconst ENCRYPTED_WHITELIST = [');
  enc.forEach(e => console.log(`  '${e}',`));
  console.log('];\n');
  return enc;
}

// ==================== 导出 ====================

module.exports = {
  getCurrentUsername, validateUser, validateUserAsync,
  isAuthorized, isAuthorizedAsync,
  getWhitelist, getWhitelistAsync, refreshWhitelist,
  encryptUsername, encryptWhitelist,
  saveWhitelistToFile, printEncryptedWhitelist, loadWhitelistFromFile,
  WHITELIST_FILE_PATH, ENCRYPTED_WHITELIST, SHAREPOINT_CONFIG, CACHE_CONFIG,
};