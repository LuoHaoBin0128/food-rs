// ========== 味来时光 - AI美食管家 v5.2 ==========
// 后端入口 - Node.js + Express

require('dotenv').config();
const express = require('express');
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { userAuth } = require('./backend/middleware/auth');
const { setupProfileRoutes } = require('./backend/routes/profile');
const { setupApiRoutes } = require('./backend/routes/api');
const { setupChatRoutes } = require('./backend/routes/chat');
const { setupSocialRoutes } = require('./backend/routes/social');
const { setupAnalyticsRoutes } = require('./backend/routes/analytics');
const cache = require('./backend/services/cache');
const ai = require('./backend/services/ai');

const app = express();
const PORT = process.env.PORT || 3000;
// AI学习助手反向代理：检测 Host 头，自动转发 ai.foodrs.top 请求
app.use((req, res, next) => {
  const host = (req.headers.host || '');
  if (host.startsWith('ai.') || host.startsWith('ai-')) {
    const proxy = http.request({
      hostname: '127.0.0.1',
      port: 3456,
      path: req.url,
      method: req.method,
      headers: { ...req.headers },
    }, (proxyRes) => {
      res.writeHead(proxyRes.statusCode, proxyRes.headers);
      proxyRes.pipe(res);
    });
    proxy.on('error', (err) => {
      console.error('[ai-proxy] error:', err.message);
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('服务暂不可用');
      }
    });
    req.pipe(proxy);
    return;
  }
  next();
});


// ===== 自动版本号：基于前端文件修改时间生成，确保每次更新自动刷新缓存 =====
function getFileMtime(filePath) {
  try { return fs.statSync(filePath).mtimeMs; } catch(e) { return 0; }
}
function generateBuildVersion() {
  const frontendDir = path.join(__dirname, 'frontend');
  const files = [
    path.join(frontendDir, 'index.html'),
    path.join(frontendDir, 'css', 'style.css'),
    path.join(frontendDir, 'js', 'app.js'),
    path.join(frontendDir, 'js', 'i18n.js')
  ];
  const maxMtime = Math.max(...files.map(getFileMtime));
  const hash = crypto.createHash('md5').update(String(maxMtime)).digest('hex').slice(0, 8);
  return hash;
}
const BUILD_VERSION = generateBuildVersion();
console.log('[版本] 构建版本: ' + BUILD_VERSION);

// 全局未捕获异常处理，防止进程崩溃
process.on('uncaughtException', function(err) {
  console.error('[致命错误]', err.message || err);
  console.error(err.stack);
});
process.on('unhandledRejection', function(reason) {
  console.error('[未处理的Promise拒绝]', reason);
});

// 中间件配置
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// 全局禁用缓存（包括 CDN/Cloudflare 隧道）
app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  // 告诉 Cloudflare 等 CDN 不要缓存
  res.setHeader('CDN-Cache-Control', 'no-cache, no-store');
  res.setHeader('Surrogate-Control', 'no-store');
  next();
});

// HTTP→HTTPS重定向 — 页面必须HTTPS（GPS定位需要安全上下文），API允许HTTP
app.use((req, res, next) => {
  if (sslOptions && !req.secure) {
    // API请求允许HTTP，避免POST→GET重定向导致请求体丢失
    if (req.path.startsWith('/api/')) return next();
    // 页面请求强制跳转HTTPS，浏览器GPS才能工作
    return res.redirect(301, 'https://foodrs.top' + req.url);
  }
  next();
});

// 静态文件服务（开发模式禁用缓存）
app.use(express.static(path.join(__dirname, 'frontend'), {
  setHeaders: (res, filePath) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  }
}));
app.use('/data/users', express.static(path.join(__dirname, 'data', 'users')));

// 用户识别中间件
app.use(userAuth);

// 设置路由
setupProfileRoutes(app);
setupApiRoutes(app);
setupChatRoutes(app);
setupSocialRoutes(app);
setupAnalyticsRoutes(app);

// API状态页面
app.get('/api/status', (req, res) => {
  const platformService = require('./backend/services/platforms');
  const ai = require('./backend/services/ai');
  const { getSupportedCities } = require('./backend/data/foodDB');
  const allCities = getSupportedCities();
  const withData = allCities.filter(c => c.hasLocalData).length;
  res.json({
    success: true,
    data: {
      server: 'running',
      version: '5.2.0',
      architecture: 'AI管家 — DeepSeek编排 + 高德POI(主) + 多平台交叉验证 + 智能地图 + UGC社交',
      uptime: process.uptime(),
      ai: { enabled: ai.enabled, model: ai.model },
      cache: cache.getStats(),
      platformAPIs: platformService.getStatus(),
      supportedCities: `${allCities.length}个地级市（${withData}个有本地演示数据）`,
      dataTier: 'AI驱动搜索 · 持久化缓存 · 全国297城',
      features: [
        'AI美食管家 — 自然语言驱动的餐厅发现',
        'DeepSeek意图解析 + 动态搜索编排',
        'AI推理排序 + 个性化推荐理由',
        '全国297个地级市精准定位（GPS+IP多源）',
        '高德POI API实时搜索（免费5000次/天，覆盖全国）',
        '多平台数据交叉验证（高德+抖音+大众点评+小红书）',
        '智能美食地图 — 菜系可视化 + 交互探索',
        '美食社交 — UGC评价 + 探店打卡 + 排行榜',
        'AI拍照识菜 — 图片识别菜品并推荐餐厅',
        'AI美食DNA周报 — 每周个性化口味分析',
        '持久化城市缓存（24h TTL，重启不丢失）',
        '一键预约 + 日历导出',
        '用户个性化饮食档案',
        '中英文双语切换',
        '流式AI对话',
        '算法规则可视化',
        '动态时间段主题系统',
        '成就&徽章成长体系',
        '积分&等级系统',
        '3D卡片倾斜微交互',
        'PWA离线缓存支持',
        'AI场景智能推荐（时间/天气/节日）',
        '美食人格标签',
        '心情标签推荐',
        'Lottie风格加载动画'
      ]
    }
  });
});

// 健康检查
app.get('/health', (req, res) => {
  const checks = {
    server: 'ok',
    ai: ai.enabled ? 'ok' : 'disabled',
    amap: !!(process.env.AMAP_API_KEY && process.env.AMAP_API_KEY !== 'your_amap_key_here') ? 'ok' : 'disabled',
    uptime: process.uptime()
  };
  const allOk = Object.values(checks).every(v => v === 'ok' || v === 'disabled' || typeof v === 'number');
  res.status(allOk ? 200 : 503).json({ status: allOk ? 'healthy' : 'degraded', checks });
});

// 默认首页 — 自动注入版本号，确保手机端每次更新都能拿到最新资源
app.get('/', (req, res) => {
  const htmlPath = path.join(__dirname, 'frontend', 'index.html');
  let html = fs.readFileSync(htmlPath, 'utf-8');
  html = html.replace(/__BUILD_VERSION__/g, BUILD_VERSION);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
});

// 构建版本号 API — 前端可据此检测是否需要强制刷新
app.get('/api/version', (req, res) => {
  res.json({
    success: true,
    data: {
      version: BUILD_VERSION,
      buildTime: new Date().toISOString(),
      serverStart: new Date(Date.now() - process.uptime() * 1000).toISOString()
    }
  });
});

// 404处理
app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    res.status(404).json({ success: false, message: 'API接口不存在' });
  } else {
    res.sendFile(path.join(__dirname, 'frontend', 'index.html'));
  }
});

// SSL证书
let sslOptions = null;
try {
  sslOptions = {
    key: fs.readFileSync('/etc/letsencrypt/live/foodrs.top/privkey.pem'),
    cert: fs.readFileSync('/etc/letsencrypt/live/foodrs.top/fullchain.pem')
  };
} catch(e) {
  console.log('  ⚠️ SSL证书未找到，HTTPS未启用');
}

// 启动服务器
app.listen(PORT, () => {
  console.log(`
  ╔══════════════════════════════════════════════╗
  ║        🍜  味来时光 AI美食管家               ║
  ║        v5.1.0  |  DeepSeek驱动 · 全国297城   ║
  ╠══════════════════════════════════════════════╣
  ║  本地访问: http://localhost:${PORT}              ║
  ║  HTTPS:    https://foodrs.top                    ║
  ║  API状态:  http://localhost:${PORT}/api/status   ║
  ║  AI状态:   ${ai.enabled ? '✅ 已连接DeepSeek' : '⚠️ 需配置DEEPSEEK_API_KEY'}     ║
  ╚══════════════════════════════════════════════╝
  `);

  // 预热热门城市缓存
  const hotCities = (process.env.PRECOMPUTE_CITIES || '北京,上海,广州,深圳,成都,杭州').split(',');
  for (const c of hotCities) {
    const loaded = cache.preloadCity(c.trim());
    if (loaded > 0) console.log(`  📦 ${c.trim()}: ${loaded}条缓存已预热`);
  }

  // 定期清理过期缓存（每小时）
  setInterval(() => cache.cleanExpired(86400000), 3600000);
});

// HTTPS服务器（浏览器GPS定位要求安全上下文）
if (sslOptions) {
  https.createServer(sslOptions, app).listen(3443, () => {
    console.log('  🔒 HTTPS: https://foodrs.top');
    console.log('       (Let\'s Encrypt 正式证书，自动续期)');
  });
}
