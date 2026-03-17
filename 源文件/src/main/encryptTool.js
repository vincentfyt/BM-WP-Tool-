#!/usr/bin/env node
/**
 * 加密工具脚本
 * 
 * 使用方法:
 *   node encryptTool.js env          # 加密 .env 文件
 *   node encryptTool.js whitelist    # 加密 whitelist.txt 文件
 *   node encryptTool.js view         # 查看当前白名单
 *   node encryptTool.js test         # 测试加解密
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');

const { encrypt, decrypt, saveEncryptedEnv } = require('./configEncryptor');
const { saveWhitelistToFile } = require('./authService');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const question = (prompt) => new Promise(resolve => rl.question(prompt, resolve));

// ==================== 加密 .env 文件 ====================
async function encryptEnvFile() {
  console.log('\n========== 加密 .env 文件 ==========\n');
  
  const envPath = path.resolve(__dirname, '../../.env');
  
  if (fs.existsSync(envPath)) {
    console.log(`发现 .env 文件: ${envPath}`);
    const content = fs.readFileSync(envPath, 'utf-8');
    
    const config = {};
    content.split('\n').forEach(line => {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#')) {
        const [key, ...valueParts] = trimmed.split('=');
        if (key) {
          config[key.trim()] = valueParts.join('=').trim();
        }
      }
    });
    
    console.log('\n解析到的配置项:');
    Object.keys(config).forEach(key => {
      const value = config[key];
      const masked = value.length > 8 
        ? value.substring(0, 4) + '****' + value.substring(value.length - 4)
        : '****';
      console.log(`  ${key} = ${masked}`);
    });
    
    const outputPath = path.resolve(__dirname, '../../.env.encrypted');
    saveEncryptedEnv(config, outputPath);
    
    console.log('\n✅ 加密完成！');
    console.log(`   原文件: ${envPath}`);
    console.log(`   加密文件: ${outputPath}`);
    console.log('\n⚠️  分发时只保留 .env.encrypted，删除原始 .env 文件');
    
  } else {
    console.log(`❌ 未找到 .env 文件: ${envPath}`);
  }
}

// ==================== 加密白名单 ====================
async function encryptWhitelistCmd() {
  console.log('\n========== 加密 whitelist.txt 文件 ==========\n');
  
  // 查找 whitelist.txt 文件
  const whitelistTxtPath = path.resolve(__dirname, '../../whitelist.txt');
  const outputPath = path.resolve(__dirname, '../../whitelist.encrypted');
  
  if (!fs.existsSync(whitelistTxtPath)) {
    console.log(`❌ 未找到 whitelist.txt 文件`);
    console.log(`   预期位置: ${whitelistTxtPath}`);
    console.log('\n请在项目根目录创建 whitelist.txt，每行一个用户名');
    return;
  }
  
  // 读取 txt 文件
  const content = fs.readFileSync(whitelistTxtPath, 'utf-8');
  
  // 解析用户名（每行一个，忽略空行和注释）
  const users = content
    .split('\n')
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#'));
  
  if (users.length === 0) {
    console.log('❌ whitelist.txt 文件为空或没有有效用户名');
    return;
  }
  
  console.log(`📄 读取文件: ${whitelistTxtPath}`);
  console.log(`👥 发现 ${users.length} 个用户:\n`);
  users.forEach((u, i) => console.log(`   ${i + 1}. ${u}`));
  
  // 保存加密文件
  console.log('\n正在加密...\n');
  saveWhitelistToFile(users, outputPath);
  
  console.log('\n========================================');
  console.log('✅ 白名单加密完成！');
  console.log(`   原文件: ${whitelistTxtPath}`);
  console.log(`   加密文件: ${outputPath}`);
  console.log('\n⚠️  分发时只保留 whitelist.encrypted');
  console.log('========================================\n');
}

// ==================== 查看白名单 ====================
async function viewWhitelist() {
  console.log('\n========== 查看当前白名单 ==========\n');
  
  const whitelistPath = path.resolve(__dirname, '../../whitelist.encrypted');
  
  if (!fs.existsSync(whitelistPath)) {
    console.log('❌ 白名单文件不存在');
    console.log(`   预期位置: ${whitelistPath}`);
    return;
  }
  
  try {
    const content = JSON.parse(fs.readFileSync(whitelistPath, 'utf-8'));
    
    console.log(`文件: ${whitelistPath}`);
    console.log(`更新时间: ${content._updated || '未知'}`);
    console.log(`用户数量: ${content._count || content.users?.length || 0}\n`);
    
    console.log('授权用户列表:');
    (content.users || []).forEach((encrypted, i) => {
      try {
        const username = decrypt(encrypted);
        console.log(`  ${i + 1}. ${username}`);
      } catch {
        console.log(`  ${i + 1}. [解密失败]`);
      }
    });
  } catch (error) {
    console.log('❌ 读取白名单失败:', error.message);
  }
}

// ==================== 测试加解密 ====================
async function testEncryption() {
  console.log('\n========== 测试加解密 ==========\n');
  
  const testStr = await question('请输入测试字符串: ');
  
  console.log(`\n原始字符串: ${testStr}`);
  
  const encrypted = encrypt(testStr);
  console.log(`加密结果:   ${encrypted}`);
  
  const decrypted = decrypt(encrypted);
  console.log(`解密结果:   ${decrypted}`);
  
  console.log(`\n验证: ${testStr === decrypted ? '✅ 通过' : '❌ 失败'}`);
  rl.close();
}

// ==================== 帮助 ====================
function showHelp() {
  console.log(`
========================================
  PwC TP Tool 加密工具
========================================

使用方法:
  node encryptTool.js <command>

命令:
  env         加密 .env → .env.encrypted
  whitelist   加密 whitelist.txt → whitelist.encrypted
  view        查看当前白名单（解密显示）
  test        测试加解密功能

文件位置（项目根目录）:
  .env              → .env.encrypted
  whitelist.txt     → whitelist.encrypted

whitelist.txt 格式:
  # 这是注释
  zhangsan
  lisi
  wangwu
  `);
}

// ==================== 主程序 ====================
async function main() {
  const command = process.argv[2]?.toLowerCase();
  
  try {
    switch (command) {
      case 'env':
        await encryptEnvFile();
        break;
      case 'whitelist':
        await encryptWhitelistCmd();
        break;
      case 'view':
        await viewWhitelist();
        break;
      case 'test':
        await testEncryption();
        return; // test 自己关闭 rl
      default:
        showHelp();
    }
  } catch (error) {
    console.error('❌ 错误:', error.message);
  } finally {
    rl.close();
  }
}

main();