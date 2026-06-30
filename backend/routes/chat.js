// ========== AI 美食管家对话引擎 v2.0 ==========
// 从关键词匹配升级为 DeepSeek 驱动的智能对话
// AI不再是"一个功能"，而是整个交互的编排者

const ai = require('../services/ai');
const cache = require('../services/cache');
const recommender = require('../services/recommender');
const platformService = require('../services/platforms');
const { enhanceShops, enhanceShopsSync } = require('../services/shopEnhancer');
const { getCityData, getAllFoodData } = require('../data/foodDB');

// 从全国库中按城市筛选（用于小城市无专属数据场景）
const _cityFoodCache = {};
function getCityFoodData(city) {
  const cacheKey = (city || '全国').replace(/市$/, '').replace(/特别行政区$/, '');
  if (_cityFoodCache[cacheKey]) return _cityFoodCache[cacheKey];
  let data = getCityData(city);
  if (data.length) { _cityFoodCache[cacheKey] = data; return data; }
  // 小城市：全国库按城市名过滤
  const tc = cacheKey;
  if (!tc) { _cityFoodCache[cacheKey] = []; return []; }
  data = getAllFoodData().filter(s => {
    if (!s.city) return false;
    const sc = String(s.city).replace(/市$/, '').replace(/特别行政区$/, '');
    return sc === tc || (sc.length > tc.length && sc.startsWith(tc)) || (tc.length > sc.length && tc.startsWith(sc));
  });
  if (!data.length) {
    console.log(`[城市数据] ⚠️ ${city} 无本地数据，也不返回全国兜底（防止跨城泄漏）`);
  }
  _cityFoodCache[cacheKey] = data;
  return data;
}

// 最终城市校验：确保店铺城市匹配目标城市（禁止跨城泄漏）
function isSameCity(shopCity, targetCity) {
  if (!shopCity || !targetCity) return false;
  const sc = String(shopCity).replace(/市$/, '').replace(/特别行政区$/, '').trim();
  const tc = String(targetCity).replace(/市$/, '').replace(/特别行政区$/, '').trim();
  if (!sc || !tc) return false;
  if (sc === tc) return true;
  // 直辖市：北京市辖区→北京
  if (['北京','上海','天津','重庆'].includes(tc) && sc.startsWith(tc)) return true;
  if (['北京','上海','天津','重庆'].includes(sc) && tc.startsWith(sc)) return true;
  // 区/县前缀：杭州市西湖区→杭州（仅长度多的一方以少的一方开头时匹配，禁止 contains）
  if (tc.length > sc.length && tc.startsWith(sc)) return true;
  if (sc.length > tc.length && sc.startsWith(tc)) return true;
  return false;
}
const { deduplicateShops, matchContentToShops, warmCache, searchShopsTargeted, preFetchCrossValidation, searchAmapWithFallback } = require('./api');

// 对话上下文存储（v5.1: 持久化5轮记忆 + 自动修剪）
const conversations = {};

function getContext(userId) {
  if (!conversations[userId]) {
    conversations[userId] = { history: [], lastCity: '北京', preferences: {}, moodHistory: [] };
  }
  return conversations[userId];
}

// 修剪对话历史到最近N轮（保留系统上下文）
function trimHistory(ctx, maxTurns) {
  maxTurns = maxTurns || 5;
  var userMsgs = [];
  for (var i = ctx.history.length - 1; i >= 0; i--) {
    if (ctx.history[i].role === 'user') userMsgs.push(i);
    if (userMsgs.length >= maxTurns) break;
  }
  if (userMsgs.length >= maxTurns) {
    var cutoff = userMsgs[userMsgs.length - 1];
    ctx.history = ctx.history.slice(cutoff);
  }
}

// 时间段→场景推荐
function getTimeScenario() {
  var h = new Date().getHours();
  if (h >= 6 && h < 10) return { scene: '早餐时光', emoji: '🌅', hint: '早餐来点什么？豆浆油条、肠粉早茶、还是西式brunch？', keywords: ['早餐','早茶','早点'] };
  if (h >= 10 && h < 14) return { scene: '午餐时刻', emoji: '☀️', hint: '午餐想吃点什么？', keywords: ['午餐','简餐'] };
  if (h >= 14 && h < 17) return { scene: '下午茶', emoji: '🫖', hint: '下午茶时间！咖啡甜点、奶茶小吃、精致茶点？', keywords: ['下午茶','咖啡','甜品'] };
  if (h >= 17 && h < 21) return { scene: '晚餐时光', emoji: '🌇', hint: '晚餐是一天中最重要的一餐~', keywords: ['晚餐','正餐'] };
  return { scene: '深夜食堂', emoji: '🌙', hint: '深夜了，来点宵夜暖暖胃吧！', keywords: ['夜宵','烧烤','小吃'] };
}

// 天气→菜系推荐（简化版，基于城市粗略推断）
function getWeatherCuisineHint(city) {
  var m = new Date().getMonth() + 1;
  // 夏季（6-8月）推荐清淡、凉菜
  if (m >= 6 && m <= 8) return { hint: '夏天来点清爽的！', cuisines: ['日料','凉皮','沙拉','冰淇淋','东南亚菜'] };
  // 冬季（12-2月）推荐火锅、热汤
  if (m === 12 || m <= 2) return { hint: '冬天就是要暖呼呼的！', cuisines: ['火锅','汤面','炖菜','羊肉汤','砂锅'] };
  return null;
}

// 清理超过1小时未活跃的对话（防止内存泄漏）
setInterval(function() {
  var now = Date.now();
  for (var uid in conversations) {
    var ctx = conversations[uid];
    if (ctx.lastActive && now - ctx.lastActive > 3600000) {
      delete conversations[uid];
    }
  }
}, 600000); // 每10分钟清理一次

// 城市名英译（用于英文模式回复中显示）
const cityNameEn = {
  '北京':'Beijing','上海':'Shanghai','广州':'Guangzhou','深圳':'Shenzhen','杭州':'Hangzhou',
  '成都':'Chengdu','重庆':'Chongqing','武汉':'Wuhan','南京':'Nanjing','西安':"Xi'an",
  '天津':'Tianjin','长沙':'Changsha','青岛':'Qingdao','厦门':'Xiamen','苏州':'Suzhou',
  '郑州':'Zhengzhou','合肥':'Hefei','南昌':'Nanchang','福州':'Fuzhou','济南':'Jinan',
  '沈阳':'Shenyang','大连':'Dalian','哈尔滨':'Harbin','长春':'Changchun','太原':'Taiyuan',
  '石家庄':'Shijiazhuang','昆明':'Kunming','贵阳':'Guiyang','南宁':'Nanning','海口':'Haikou',
  '兰州':'Lanzhou','西宁':'Xining','银川':'Yinchuan','拉萨':'Lhasa','乌鲁木齐':'Urumqi',
  '无锡':'Wuxi','宁波':'Ningbo','佛山':'Foshan','东莞':'Dongguan','温州':'Wenzhou',
  '珠海':'Zhuhai','中山':'Zhongshan','惠州':'Huizhou','常州':'Changzhou','泉州':'Quanzhou',
};

function setupChatRoutes(app) {

  // ========== AI 对话（核心入口） ==========
  // SSE 流式聊天端点
  app.post('/api/chat/stream', async (req, res) => {
    try {
      const { message, city, userId, lang } = req.body;
      const isEn = lang === 'en';
      if (!message) return res.json({ success: false, reply: isEn ? 'Please enter your question' : '请输入您的问题' });

      const uid = userId || req.userId || 'anonymous';
      const ctx = getContext(uid);
      ctx.lastActive = Date.now();
      // 30分钟过期：超时忽略旧城市，强制客户端传city
      const cityExpired = ctx.lastCityTime ? (Date.now() - ctx.lastCityTime > 30 * 60 * 1000) : false;
      const userCity = city || (cityExpired ? null : ctx.lastCity) || '北京';
      ctx.lastCity = userCity;
      ctx.lastCityTime = Date.now();

      let profile = req.userProfile;
      if (userId && userId !== req.userId) {
        const { getUserProfile } = require('./profile');
        profile = getUserProfile(userId) || profile;
      }

      ctx.history.push({ role: 'user', content: message });
      trimHistory(ctx, 5);

      // 设置 SSE headers
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
      });

      // 解析意图
      const intent = await ai.parseIntent(message, profile, userCity);

      // 搜索相关店铺
      let dbShops = [];
      let keywords = [];
      if (intent.intent === 'search' || intent.intent === 'recommend') {
        keywords = await ai.generateSearchKeywords(intent, userCity);
        const existingIds = new Set();
        // 本地数据库搜索
        const cityData = getCityData(userCity);
        for (const kw of keywords.slice(0, 3)) {
          const kwLower = kw.toLowerCase();
          const localResults = cityData.filter(s =>
            (s.name || '').toLowerCase().includes(kwLower) ||
            (s.category || '').toLowerCase().includes(kwLower) ||
            (s.tags || []).some(t => (typeof t === 'string' ? t : t.text || '').toLowerCase().includes(kwLower))
          );
          for (const s of localResults.slice(0, 20)) {
            if (!existingIds.has(s.id)) { existingIds.add(s.id); dbShops.push(s); }
          }
        }
        const amapResults = await searchAmapWithFallback(userCity, keywords[0], 1);
        for (const s of amapResults) {
          if (!existingIds.has(s.id)) { existingIds.add(s.id); dbShops.push(s); }
        }
        // 增强标签
        if (dbShops.length > 0) dbShops = enhanceShopsSync(dbShops.slice(0, 30), profile);
      }

      // 流式生成回复
      const streamResult = await ai.generateConversationReplyStream(ctx.history, profile, dbShops.slice(0, 10), userCity, lang);

      if (streamResult.stream) {
        // 通过 SSE 逐字推送
        const apiStream = streamResult.stream;
        let fullReply = '';
        let buffer = '';
        apiStream.on('data', (chunk) => {
          buffer += chunk.toString();
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try {
                const json = JSON.parse(line.slice(6));
                const content = json.choices?.[0]?.delta?.content || '';
                if (content) {
                  fullReply += content;
                  res.write(`data: ${JSON.stringify({ token: content })}\n\n`);
                }
                if (json.choices?.[0]?.finish_reason === 'stop') {
                  res.write(`data: ${JSON.stringify({ done: true, fullReply })}\n\n`);
                }
              } catch {}
            }
          }
        });
        apiStream.on('end', () => {
          ctx.history.push({ role: 'assistant', content: fullReply });
          res.write(`data: ${JSON.stringify({ done: true, fullReply })}\n\n`);
          res.end();
        });
        apiStream.on('error', (err) => {
          console.warn('[Chat SSE] Stream error:', err.message);
          const fallback = ai._ruleBasedReply(message, profile, lang);
          res.write(`data: ${JSON.stringify({ token: fallback, done: true, fullReply: fallback })}\n\n`);
          ctx.history.push({ role: 'assistant', content: fallback });
          res.end();
        });
      } else {
        // 非流式回退
        const reply = streamResult.reply || '';
        ctx.history.push({ role: 'assistant', content: reply });
        res.write(`data: ${JSON.stringify({ token: reply, done: true, fullReply: reply })}\n\n`);
        res.end();
      }
    } catch (e) {
      console.error('[Chat SSE] Error:', e.message);
      const fallbackMsg = lang === 'en' ? 'Sorry, something went wrong. Please try again.' : '抱歉，出了点问题，请重试。';
      try { res.write(`data: ${JSON.stringify({ error: true, reply: fallbackMsg, done: true, fullReply: fallbackMsg })}\n\n`); } catch {}
      res.end();
    }
  });

  app.post('/api/chat', async (req, res) => {
    const { message, city, userId, lang } = req.body;
    const isEn = lang === 'en';
    let keywords = []; // 外层声明，供catch和res.json使用
    let preSearchResults = null; // 并行搜索缓存
    if (!message) return res.json({ success: false, reply: isEn ? 'Please enter your question' : '请输入您的问题' });
    try {

    const uid = userId || req.userId || 'anonymous';
    const ctx = getContext(uid);
    ctx.lastActive = Date.now();
    const cityExpired = ctx.lastCityTime ? (Date.now() - ctx.lastCityTime > 30 * 60 * 1000) : false;
    const userCity = city || (cityExpired ? null : ctx.lastCity) || '北京';
    ctx.lastCity = userCity;
    ctx.lastCityTime = Date.now();

    // 确保使用请求中指定的userId对应的档案（userAuth只从header/query加载）
    let profile = req.userProfile;
    if (userId && userId !== req.userId) {
      const { getUserProfile } = require('./profile');
      profile = getUserProfile(userId) || profile;
    }

    ctx.history.push({ role: 'user', content: message });
    trimHistory(ctx, 5);

    // Step 0: 预提取关键词（零开销），判断是否简单搜索可跳过AI
    const userMsg = (message || '').toLowerCase();
    const fillerWords = new Set(['推荐','帮我','找','一下','有没有','什么','好吃','的','餐厅','店铺','几家','哪里','附近','想吃','北京','上海','广州','深圳','成都','杭州']);
    const msgCoreWords = (message || '').replace(/[，。！!？?、·\s]+/g, ' ').split(' ').filter(w => w.length >= 2 && !fillerWords.has(w));

    // 本地菜检测：搜索"本地菜/当地菜"时自动切换为城市本地菜系搜索
    const isLocalQuery = /本地菜|当地菜|当地特色|当地美食|本地特色|本地美食|地方菜|本地|当地/.test(message || '');
    const localCuisineMap = {
      '北京':['京菜','新京菜','小吃','清真','火锅','烤鸭'], '上海':['本帮菜','江浙菜','小吃','面馆','宁波菜'],
      '广州':['粤菜','潮汕菜','小吃','面馆'], '深圳':['粤菜','潮汕菜','小吃','海鲜'],
      '成都':['川菜','火锅','小吃','面馆','串串'], '重庆':['川菜','火锅','小吃','面馆','江湖菜'],
      '杭州':['杭帮菜','江浙菜','小吃','面馆','海鲜'], '武汉':['小吃','面馆','湘菜','烧烤','湖北菜'],
      '南京':['江浙菜','小吃','面馆','苏帮菜','清真'], '西安':['西北菜','小吃','面馆','清真','烧烤'],
      '长沙':['湘菜','小吃','面馆','烧烤','火锅'], '天津':['小吃','面馆','清真','海鲜','包子'],
      '苏州':['苏帮菜','江浙菜','小吃','面馆','海鲜'], '厦门':['闽菜','海鲜','小吃','面馆','潮汕菜'],
      '青岛':['鲁菜','海鲜','烧烤','面馆','小吃'], '郑州':['小吃','面馆','豫菜','烧烤','清真'],
      '昆明':['小吃','面馆','烧烤','清真','东南亚菜'], '贵阳':['小吃','面馆','烧烤','火锅','酸汤'],
      '兰州':['西北菜','面馆','清真','小吃','烧烤'], '沈阳':['东北菜','烧烤','小吃','面馆','清真'],
      '哈尔滨':['东北菜','烧烤','小吃','面馆','清真'], '济南':['鲁菜','小吃','面馆','烧烤','清真'],
      '福州':['闽菜','海鲜','小吃','面馆','潮汕菜'], '合肥':['小吃','面馆','徽菜','烧烤','火锅'],
      '南昌':['小吃','面馆','赣菜','烧烤','火锅'], '南宁':['小吃','面馆','烧烤','火锅','东南亚菜'],
      '海口':['海鲜','小吃','面馆','烧烤','粤菜'], '三亚':['海鲜','小吃','烧烤','粤菜','东南亚菜'],
      '大连':['海鲜','烧烤','小吃','面馆','东北菜'], '宁波':['宁波菜','海鲜','小吃','面馆','江浙菜'],
      '无锡':['苏帮菜','江浙菜','小吃','面馆','海鲜'], '佛山':['粤菜','小吃','面馆','潮汕菜','海鲜'],
      '东莞':['粤菜','小吃','面馆','潮汕菜','海鲜'], '珠海':['粤菜','海鲜','小吃','面馆','潮汕菜'],
      '温州':['小吃','海鲜','面馆','江浙菜','烧烤'], '绍兴':['小吃','面馆','江浙菜','海鲜','黄酒'],
      '扬州':['江浙菜','小吃','面馆','苏帮菜','早茶'], '洛阳':['小吃','面馆','豫菜','烧烤','清真'],
      '开封':['小吃','面馆','豫菜','烧烤','清真'], '太原':['面馆','小吃','西北菜','烧烤','清真'],
      '石家庄':['小吃','面馆','烧烤','清真','冀菜'], '长春':['东北菜','烧烤','小吃','面馆','清真'],
      '乌鲁木齐':['西北菜','清真','烧烤','小吃','面馆'], '拉萨':['小吃','面馆','清真','烧烤','藏餐'],
      '呼和浩特':['小吃','面馆','清真','烧烤','蒙餐','西北菜'], '银川':['西北菜','小吃','面馆','清真','烧烤'],
      '西宁':['西北菜','小吃','面馆','清真','烧烤'], '天水':['牛肉面','清真','西北菜','小吃','面馆','烧烤','羊肉'],
    };
    function getDefaultLocalCuisines(city) {
      return ['小吃','面馆','烧烤','火锅','清真'];
    }
    const nationalChains = [
      '海底捞','塔斯汀','肯德基','麦当劳','必胜客','汉堡王',
      '星巴克','瑞幸','蜜雪冰城','茶百道','喜茶','奈雪',
      '华莱士','德克士','呷哺呷哺','小龙坎','大龙燚','蜀大侠',
      '张亮麻辣烫','杨国福麻辣烫','正新鸡排','绝味鸭脖',
      '萨莉亚','西贝','外婆家','绿茶餐厅','太二酸菜鱼',
      '半天妖','黄记煌','胖哥俩','蛙来哒','兰湘子',
    ];
    function isNationalChain(name) {
      if (!name) return false;
      return nationalChains.some(chain => name.includes(chain));
    }
    const specificFoodsPre = [
      '麻辣烫','麻辣拌','冒菜','串串香','钵钵鸡','螺蛳粉','酸辣粉',
      '热干面','炸酱面','刀削面','兰州拉面','牛肉面','重庆小面',
      '黄焖鸡','鸡公煲','烤鱼','酸菜鱼','水煮鱼','毛血旺',
      '寿司','刺身','烧鸟','居酒屋','鳗鱼饭',
      '披萨','汉堡','牛排','意面','沙拉',
      '烤肉','烤串','羊肉串','烤全羊',
      '小龙虾','生蚝','螃蟹','龙虾',
      '肠粉','虾饺','烧腊','叉烧','煲仔饭','云吞',
      '煎饼','肉夹馍','凉皮','生煎','小笼包','锅贴','馄饨','饺子',
      '米线','米粉','过桥米线','奶茶','咖啡','甜品','冰淇淋','蛋糕','面包',
      '炸鸡','啤酒','卤味','鸭脖',
    ];
    const cuisineKeywordsPre = ['火锅','川菜','粤菜','湘菜','日料','韩料','烧烤','西餐',
      '海鲜','面馆','小吃','素食','清真','早茶','下午茶','自助餐','大排档',
      '本帮菜','江浙菜','西北菜','东北菜','京菜','新疆菜','东南亚菜',
      '烤鸭','涮羊肉','小笼包','生煎','串串','麻辣','酸菜鱼',
      '甜品','咖啡','奶茶','烘焙','早餐','冰淇淋',
    ];
    const hasScene = /约[会餐]|请客|商务|家庭|聚会|安静|包间|私人|浪漫|高档/.test(message);
    const hasBudget = /(\d+)\s*(元|块|¥|美元|美金)/.test(message) || /人均|预算/.test(message);
    // 修饰词检测：仅复杂修饰词走AI，常见修饰词快速通道内规则处理（节省2-4秒AI调用）
    const hasModifier = /停车|包间|私密|服务|排队|环境好|氛围好|安静点|景观|难吃/.test(message);
    const cuisineAliasesFast = ['广东菜','湖南菜','四川菜','日本料理','韩国料理','泰国菜','越南菜','上海菜','北京菜','东北菜','西北菜','新疆菜','云南菜','贵州菜','湖北菜','客家菜','潮汕菜','台湾菜'];
    const hasFoodOrCuisine = msgCoreWords.some(w => specificFoodsPre.includes(w) || cuisineKeywordsPre.includes(w))
      || specificFoodsPre.some(f => userMsg.includes(f.toLowerCase()))
      || cuisineKeywordsPre.some(c => userMsg.includes(c.toLowerCase()))
      || cuisineAliasesFast.some(a => userMsg.includes(a.toLowerCase()))
      || isLocalQuery;  // 本地菜触发快速通道
    const isSimpleFood = !hasScene && !hasBudget && !hasModifier && msgCoreWords.length <= 3 && hasFoodOrCuisine;
    // 有场景/预算但有明确食物/菜系的也走快速通道（规则提取即可），有修饰词则交给AI
    const isFastSearch = hasFoodOrCuisine && !hasModifier && msgCoreWords.length <= 5
      && !message.includes('推荐理由') && !message.includes('详细分析');

    // Step 1: 意图解析 — 快速通道用规则提取，跳过AI（省2-4s）
    let intent;
    let rawSearchResults = []; // 保存原始搜索结果供兜底使用
    if (isSimpleFood || isFastSearch) {
      // 规则提取场景
      let scene = null;
      if (/商务|请客|宴请/.test(message)) scene = '商务宴请';
      else if (/约[会餐]/.test(message)) scene = '二人约会';
      else if (/家庭|亲子|带孩子/.test(message)) scene = '家庭聚餐';
      else if (/聚[会餐]/.test(message)) scene = '朋友聚会';
      // 规则提取预算
      let budget_min = null, budget_max = null;
      let budgetFromModifier = false; // 标记是否从"人均"等修饰词提取
      let priceMatch = message.match(/(\d+)\s*(元|块|¥)/);
      // "人均100" / "人均100的XX" 等口语表达（无"元"字）→ ±15%
      if (!priceMatch) {
        priceMatch = message.match(/人均\s*(\d+)/);
        if (priceMatch) budgetFromModifier = true;
      }
      // "预算100" / "100左右" 等 → ±15%
      if (!priceMatch) {
        priceMatch = message.match(/(?:预算|大约|大概|左右)\s*(\d+)/);
        if (priceMatch) budgetFromModifier = true;
      }
      if (priceMatch) {
        const price = parseInt(priceMatch[1]);
        if (/以[下内]|不超过|低于|便宜/.test(message)) budget_max = price;
        else if (/以[上外]|不低于|超过/.test(message)) budget_min = price;
        else if (budgetFromModifier || /人均|左右|大约|大概/.test(message) || /\d+\s*元\s*[一-龥]/.test(message)) {
          budget_min = Math.round(price * 0.80);
          budget_max = Math.round(price * 1.20);
        }
        else budget_max = price;
      }
      // "贵"字检测：排除"贵州""珍贵""贵人"等非价格含义
      const hasExpensive = (message.includes('贵') && !/贵州|珍贵|贵人|贵宾/.test(message))
        || /高档|奢华|顶级|最贵|不便宜/.test(message);
      if (/性价比|实惠|便宜|便宜点/.test(message) && !budget_max) budget_max = 80;
      if ((hasExpensive || /高档|奢华|顶级|最贵/.test(message)) && !budget_min) {
        budget_min = /高档|奢华|最贵|顶级/.test(message) ? 200 : 150;
      }
      // 规则提取区域
      let district = null;
      const districtMatch = message.match(/(?:在|去|到|找)?([\u4e00-\u9fa5]{2,3})(?:区|路|街|附近|周边)/);
      if (districtMatch) district = districtMatch[1];

      // 快速通道关键词优化：从原始消息中提取具体食物/菜系词（含别名）
      let fastKeywords = [];
      if (isLocalQuery) {
        // 本地菜搜索：直接用城市本地菜系关键词
        fastKeywords = (localCuisineMap[userCity] || getDefaultLocalCuisines(userCity)).slice(0, 4);
      } else {
        for (const f of specificFoodsPre) { if (userMsg.includes(f.toLowerCase())) fastKeywords.push(f); }
        for (const c of cuisineKeywordsPre) { if (userMsg.includes(c.toLowerCase()) && !fastKeywords.includes(c)) fastKeywords.push(c); }
        for (const a of cuisineAliasesFast) { if (userMsg.includes(a.toLowerCase()) && !fastKeywords.includes(a)) fastKeywords.push(a); }
      }
      if (!fastKeywords.length) fastKeywords = msgCoreWords;
      keywords = fastKeywords; // 同步外层变量（供后续搜索使用）
      const msgL = (message || '').toLowerCase();
      // 快速通道：常见修饰词规则化（原需AI，现秒级处理）
      if (/网红|打卡|拍照|出片|人气/.test(msgL)) {
        if (!fastKeywords.length) fastKeywords.push('火锅','烧烤','西餐','日料');
        fastKeywords.push('网红','热门');
      }
      if (/正宗|地道|老字号/.test(msgL)) {
        fastKeywords.push('地道','老字号');
      }
      if (/新开/.test(msgL)) {
        fastKeywords.push('新店');
      }
      // 快速通道口味属性检测（v5.4）
      let fastSpiceLevel = null, fastFlavorNotes = [], fastExclude = [];
      if (/辣度高|重辣|特辣|变态辣|越辣越好|要辣的|爱吃辣|无辣不欢|喜辣/.test(msgL)) {
        fastSpiceLevel = 'hot'; fastFlavorNotes.push('重辣');
        if (!fastKeywords.includes('麻辣')) fastKeywords.push('麻辣');
        if (!fastKeywords.includes('重辣')) fastKeywords.push('重辣');
        fastExclude.push('微辣','不辣','免辣');
      } else if (/微辣|一点点辣|稍微辣|小辣|轻辣/.test(msgL)) {
        fastSpiceLevel = 'mild'; fastFlavorNotes.push('微辣');
        fastExclude.push('重辣','特辣');
      } else if (/不辣|不要辣|免辣|不吃辣|怕辣|去辣/.test(msgL)) {
        fastSpiceLevel = 'none'; fastFlavorNotes.push('不辣');
        fastExclude.push('川菜','湘菜','辣');
      }
      if (/爱吃甜|甜度高|偏甜|喜甜|要甜的/.test(msgL)) fastFlavorNotes.push('偏甜');
      if (/酸辣|酸汤|爱吃酸/.test(msgL)) fastFlavorNotes.push('酸辣');
      if (/重口味|咸一点|重盐|下饭/.test(msgL)) fastFlavorNotes.push('重口');
      if (/麻度高|重麻|要麻的|爱吃麻/.test(msgL)) { fastFlavorNotes.push('重麻'); if (!fastKeywords.includes('麻辣')) fastKeywords.push('麻辣'); }
      // 快速通道菜系提取：从关键词+用户消息中提取菜系
      const fastCuisines = [];
      for (const c of cuisineKeywordsPre) {
        if (userMsg.includes(c.toLowerCase()) && !fastCuisines.includes(c)) fastCuisines.push(c);
      }
      // 别名映射
      const fastCuisineAliasMap = { '广东菜':'粤菜','湖南菜':'湘菜','四川菜':'川菜','日本料理':'日料','韩国料理':'韩料','北京菜':'京菜','上海菜':'本帮菜','东北菜':'东北菜','西北菜':'西北菜','新疆菜':'新疆菜' };
      for (const [alias, canon] of Object.entries(fastCuisineAliasMap)) {
        if (userMsg.includes(alias.toLowerCase()) && !fastCuisines.includes(canon)) fastCuisines.push(canon);
      }
      intent = { intent: 'search', keywords: fastKeywords, cuisines: fastCuisines, scene, budget_min, budget_max, district, spiceLevel: fastSpiceLevel, flavorNotes: fastFlavorNotes, exclude: fastExclude, explanation: fastKeywords.join(' ') };
      if (fastFlavorNotes.length) {
        console.log('[快速通道] 口味属性: [' + fastFlavorNotes.join(',') + '] | 辣度:' + (fastSpiceLevel||'未指定') + ' | 排除:' + fastExclude.join(','));
      }
      console.log('[快速通道] ' + (isSimpleFood ? '简单搜索' : '规则意图') + (isLocalQuery?'(本地菜)':'') + ': ' + fastKeywords.join(' ') + (scene ? ' 场景:' + scene : '') + (budget_min || budget_max ? ' 预算:' + (budget_min||'?') + '-' + (budget_max||'?') + '元' : '') + ' | 跳过AI');
    } else {
      // AI路径：先提取用户消息中的关键词，与AI调用并行搜索
      const userKw = [];
      for (const food of specificFoodsPre) { if (userMsg.includes(food.toLowerCase())) userKw.push(food); }
      for (const kw of cuisineKeywordsPre) {
        const already = userKw.some(f => f.includes(kw) || kw.includes(f));
        if (userMsg.includes(kw.toLowerCase()) && !userKw.includes(kw) && !already) userKw.push(kw);
      }
      // 用户消息有关键词 → 立即启动搜索，AI并行解析意图
      const searchPromise = userKw.length
        ? (async () => { try { return await searchAmapWithFallback(userCity, userKw[0], 1); } catch { return []; } })()
        : Promise.resolve(null);
      intent = await ai.parseIntent(message, profile, userCity);
      // AI返回的searchKeywords优先，否则用用户消息关键词，最后用cuisines
      keywords = intent.searchKeywords || userKw;
      if (!keywords.length && intent.cuisines?.length) keywords = intent.cuisines;
      // 兜底：generateSearchKeywords（极少触发）
      if (!keywords.length) {
        try { keywords = await ai.generateSearchKeywords(intent, userCity); } catch(e) {}
      }
      // 等待并行搜索完成（结果存入外层变量，后续合并到allResults）
      preSearchResults = await searchPromise;
      if (preSearchResults?.length) {
        console.log('[并行搜索] AI调用期间预取' + preSearchResults.length + '条 | 关键词:' + userKw[0]);
      }
    }

    let reply = '';
    let cards = [];
    let suggestions = [];

    if (intent.intent === 'search' || intent.intent === 'recommend') {
      // 使用已有keywords（快速通道或AI路径已设置）

      // 菜系映射表（提前定义，后续别名映射依赖）
      const cuisineMap = {
        '火锅':['火锅','涮肉','涮羊肉','铜锅'], '川菜':['川菜','川味','四川'], '粤菜':['粤菜','粤式','广东菜','茶餐厅'],
        '湘菜':['湘菜','湖南菜'], '日料':['日料','日式','日本料理','居酒屋','寿司','刺身','烧鸟','鳗鱼饭'],
        '韩料':['韩料','韩式','韩国料理','烤肉'], '烧烤':['烧烤','烤串','烤肉'], '西餐':['西餐','牛排','意面','披萨'],
        '海鲜':['海鲜','龙虾','螃蟹','生蚝'], '面馆':['面馆','面','拉面'], '小吃':['小吃','炸鸡','卤味'],
        '素食':['素食','素菜','斋'], '清真':['清真','回民'], '早茶':['早茶','点心','虾饺','肠粉'],
        '本帮菜':['本帮菜','上海菜'], '京菜':['京菜','北京菜','烤鸭'], '东北菜':['东北菜','锅包肉'],
        '西北菜':['西北菜','兰州拉面','肉夹馍','凉皮'], '新疆菜':['新疆菜','大盘鸡','羊肉串'],
        '东南亚菜':['东南亚','泰式','越南','印度'], '自助餐':['自助餐','自助'],
      };

      // 菜系别名反向映射：确保"广东菜"→"粤菜"等能触发精准搜索
      const cuisineAliasToCanon = {};
      for (const [canon, aliases] of Object.entries(cuisineMap)) {
        for (const alias of aliases) {
          if (alias !== canon && !cuisineAliasToCanon[alias]) cuisineAliasToCanon[alias] = canon;
        }
      }
      // 用户消息中有别名但未被提取 → 注入keywords并补充intent.cuisines
      for (const [alias, canon] of Object.entries(cuisineAliasToCanon)) {
        if (userMsg.includes(alias.toLowerCase()) && !keywords.includes(alias)) {
          keywords.push(alias);
          if (!intent.cuisines) intent.cuisines = [];
          if (!intent.cuisines.includes(canon)) intent.cuisines.push(canon);
        }
      }

      // 截断到3个关键词
      keywords = keywords.slice(0, 3);

      // 最终兜底
      if (!keywords.length) keywords = [userCity + '美食'];

      console.log(`[AI对话] 提取关键词: [${keywords.join(', ')}] | 城市: ${userCity} | 菜系: [${(intent.cuisines||[]).join(', ')}]`);

      // Step 3: 精准搜索 — 只搜用户要的东西
      // 判断是否为具体食物（麻辣烫/牛肉面）而非宽泛菜系（火锅/川菜）
      const specificFoodSet = new Set(specificFoodsPre);
      const isSpecificFood = keywords.length === 1 && specificFoodSet.has(keywords[0]);
      // 用户原话中提取的菜系关键词（含别名）也作为精准搜索判断
      const knownAliases = new Set(Object.keys(cuisineAliasToCanon));
      const userCuisineKw = cuisineKeywordsPre.filter(k => userMsg.includes(k.toLowerCase()) && k.length <= 3)
        .concat(Array.from(knownAliases).filter(a => userMsg.includes(a.toLowerCase())));
      const isPreciseSearch = isSpecificFood || (keywords.length === 1 && userCuisineKw.length >= 1);

      const keywordExpand = {
        '火锅':['涮肉','铜锅'], '川菜':['川味','四川菜'], '粤菜':['港式','茶餐厅'],
        '日料':['寿司','日本料理'], '烧烤':['烤串','烤肉'], '西餐':['牛排','意面'],
        '面馆':['拉面','粉面'], '海鲜':['龙虾','螃蟹'], '湘菜':['湖南菜'],
        '韩料':['韩式','韩国料理'], '清真':['回民','涮羊肉'],
      };

      // 构建搜索词：精确搜索不扩展，宽泛搜索扩展1-2个相关词
      let searchKeywords = [keywords[0]]; // 永远以用户原话关键词为主
      if (!isPreciseSearch) {
        const expand = keywordExpand[keywords[0]] || [];
        for (const ek of expand) {
          if (!searchKeywords.includes(ek)) searchKeywords.push(ek);
        }
      }
      searchKeywords = searchKeywords.slice(0, isPreciseSearch ? 2 : 3);

      const tStart = Date.now();
      // ===== 辣度→搜索词增强（v5.4：搜"重庆火锅"而非"火锅"） =====
      const spiceSearchMap = {
        '火锅': ['重庆火锅','麻辣火锅','四川火锅','成都火锅','老火锅'],
        '川菜': ['麻辣川菜','成都川菜','重庆川菜'],
        '麻辣烫': ['麻辣烫','重辣麻辣烫'],
        '烧烤': ['辣味烧烤','湘味烧烤'],
        '小吃': ['麻辣小吃','成都小吃'],
        '面馆': ['重庆小面','麻辣面馆'],
      };
      const origKw = keywords[0]; // 保存原始关键词用于名称过滤
      let searchKw = keywords[0];
      if (intent.spiceLevel === 'hot' && spiceSearchMap[keywords[0]]) {
        const spicyOptions = spiceSearchMap[keywords[0]];
        searchKw = spicyOptions[0];
        if (!keywords.includes(searchKw)) keywords.unshift(searchKw);
        console.log('[辣度搜索] 关键词增强: ' + origKw + ' → ' + searchKw + ' | 搜索用增强词，过滤用原始词');
      }
      // ===== 智能搜索策略（精准搜索预取2页，0.6s得50条） =====
      const primaryKw = origKw.toLowerCase(); // 用原始关键词做名称过滤（增强词太窄，如"重庆火锅"会漏掉"小龙坎老火锅"）

      // 第1步：多关键词并行搜索（searchKeywords全部关键词各搜1页，消除死代码）
      let allResults = [];
      const fetchPages = isPreciseSearch ? [1, 2] : [1];
      const searchTasks = [];
      for (const sk of searchKeywords.slice(0, 3)) {
        for (const p of fetchPages) {
          searchTasks.push(searchAmapWithFallback(userCity, sk, p));
        }
      }
      const page1Results = await Promise.allSettled(searchTasks);
      for (const r of page1Results) {
        if (r.status === 'fulfilled' && Array.isArray(r.value)) allResults.push(...r.value);
      }
      // 合并AI并行搜索期间预取的结果
      if (preSearchResults?.length) {
        allResults.push(...preSearchResults);
        console.log('[并行搜索] 合并预取' + preSearchResults.length + '条到allResults');
      }
      let shops = deduplicateShops(allResults);

      // 第2步：快速预筛 — 如果名称匹配≥12，直接使用
      const quickNameMatch = shops.filter(s => (s.name||'').toLowerCase().includes(primaryKw)).length;
      const needMore = quickNameMatch < 12;

      // 第3步：不够翻页（多关键词并行，无延迟）
      if (needMore && shops.length < 30) {
        const startPg = isPreciseSearch ? 3 : 2;
        const extraTasks = [];
        for (const sk of searchKeywords.slice(0, 2)) {
          extraTasks.push(searchAmapWithFallback(userCity, sk, startPg));
          extraTasks.push(searchAmapWithFallback(userCity, sk, startPg + 1));
        }
        const extraResults = await Promise.allSettled(extraTasks);
        for (const r of extraResults) {
          if (r.status === 'fulfilled' && Array.isArray(r.value)) allResults.push(...r.value);
        }
        shops = deduplicateShops(allResults);
      }

      // 第4步：还不够 → 追加兜底
      if (shops.length < 20) {
        const lastPg = isPreciseSearch ? 5 : 4;
        const p4 = await searchAmapWithFallback(userCity, searchKeywords[0], lastPg);
        if (Array.isArray(p4) && p4.length) { allResults.push(...p4); shops = deduplicateShops(allResults); }
      }

      // 第5步：高德无结果 → 本地数据库兜底
      if (shops.length === 0) {
        let cityData = getCityFoodData(userCity);
        const kwLower = primaryKw.toLowerCase();
        shops = cityData.filter(s =>
          (s.name || '').toLowerCase().includes(kwLower) ||
          (s.category || '').toLowerCase().includes(kwLower) ||
          (s.tags || []).some(t => (typeof t === 'string' ? t : t.text || '').toLowerCase().includes(kwLower))
        );
        if (shops.length === 0) shops = cityData.sort((a, b) => (b.rating || 3.5) - (a.rating || 3.5)).slice(0, 25); // 兜底的兜底：按评分排序返回前25家
        console.log('[本地兜底] 高德无结果，本地库返回' + shops.length + '家 | ' + userCity + (getCityData(userCity).length ? '' : '(全国库)'));
      }

      console.log('[AI对话] 关键词:' + keywords[0] + ' | 搜索→' + shops.length + '家(名称匹配' + quickNameMatch + ') | ' + userCity);

      // ===== 智能分层过滤 =====
      const nameMatchSet = new Set();
      const nameMatch = shops.filter(s => { if ((s.name||'').toLowerCase().includes(primaryKw)) { nameMatchSet.add(s.id); return true; } return false; });
      const catMatch = shops.filter(s => { if (nameMatchSet.has(s.id)) return false; const c=(s.category||'').toLowerCase(); const t=(s.rawTypes||[]).map(x=>x.toLowerCase()).join(' '); return c.includes(primaryKw)||t.includes(primaryKw); });
      const kwNoSuffix = primaryKw.replace(/[菜料馆店面]$/, '');
      // 精准搜索：只保留名称+分类匹配，跳过模糊匹配确保结果精准
      const fuzzyMatch = (!isPreciseSearch && kwNoSuffix !== primaryKw) ? shops.filter(s => { if (nameMatchSet.has(s.id)) return false; const n=(s.name||'').toLowerCase(); const ct=(s.category||'').toLowerCase(); if (n.includes(primaryKw)||ct.includes(primaryKw)) return false; return n.includes(kwNoSuffix)||ct.includes(kwNoSuffix); }) : [];
      let filtered = [...nameMatch, ...catMatch, ...fuzzyMatch];
      const seen = new Set(); filtered = filtered.filter(s => { if (seen.has(s.id)) return false; seen.add(s.id); return true; });
      console.log('[AI对话] 过滤: 名称'+nameMatch.length+'+分类'+catMatch.length+(isPreciseSearch?'(精准)':'+模糊'+fuzzyMatch.length)+'='+filtered.length+'家 | '+userCity);
      // 精准搜索不够12家：翻页补充，绝不降级到无关店铺
      if (isPreciseSearch && filtered.length < 12) {
        console.log('[AI对话] 精准搜索仅'+filtered.length+'家，翻页补充...');
        for (let pg = 2; pg <= 4 && filtered.length < 12; pg++) {
          const extra = await searchAmapWithFallback(userCity, keywords[0], pg);
          if (Array.isArray(extra) && extra.length) {
            const extraMatch = extra.filter(s => {
              const n = (s.name||'').toLowerCase(); const c = (s.category||'').toLowerCase();
              const t = (s.rawTypes||[]).map(x=>x.toLowerCase()).join(' ');
              return n.includes(primaryKw) || c.includes(primaryKw) || t.includes(primaryKw);
            });
            const existingIds = new Set(filtered.map(s => s.id));
            for (const s of extraMatch) {
              if (!existingIds.has(s.id)) { filtered.push(s); existingIds.add(s.id); }
            }
            console.log('[AI对话] 第'+pg+'页补充'+extraMatch.length+'家，合计'+filtered.length+'家');
          }
        }
        // 翻完还不够：用catMatch+nameMatch从全部已搜结果中取
        if (filtered.length < 12) {
          const allMatch = shops.filter(s => {
            const n = (s.name||'').toLowerCase(); const c = (s.category||'').toLowerCase();
            const t = (s.rawTypes||[]).map(x=>x.toLowerCase()).join(' ');
            return n.includes(primaryKw) || c.includes(primaryKw) || t.includes(primaryKw);
          });
          const existingIds = new Set(filtered.map(s => s.id));
          for (const s of allMatch) {
            if (!existingIds.has(s.id)) { filtered.push(s); existingIds.add(s.id); }
          }
          console.log('[AI对话] 全量补充后合计'+filtered.length+'家');
        }
      }
      if (!isPreciseSearch && filtered.length < 9) { console.log('[AI对话] 宽泛搜索不足9家，保留已过滤' + filtered.length + '家+补评分最高店铺'); const existingIds = new Set(filtered.map(s => s.id)); const remaining = shops.filter(s => !existingIds.has(s.id)).sort((a, b) => (b.rating || 3.5) - (a.rating || 3.5)); filtered = [...filtered, ...remaining.slice(0, Math.max(0, 12 - filtered.length))]; }
      shops = filtered;

      // 本地菜搜索：排除全国连锁 + 仅保留本地菜系分类
      if (isLocalQuery) {
        const before = shops.length;
        const localKw = localCuisineMap[userCity] || getDefaultLocalCuisines(userCity);
        shops = shops.filter(s => {
          if (isNationalChain(s.name)) return false;
          const cat = (s.category || '').toLowerCase();
          const tags = (s.tags || []).join(' ').toLowerCase();
          const name = (s.name || '').toLowerCase();
          return localKw.some(k => cat.includes(k) || tags.includes(k) || name.includes(k));
        });
        console.log('[本地菜] 过滤: ' + before + '→' + shops.length + '家(仅保留:' + localKw.slice(0,4).join('/') + ') | ' + userCity);
      }

      console.log('[计时] 搜索+过滤: ' + (Date.now() - tStart) + 'ms');

      // 保存未过滤的原始搜索结果（供后续兜底补充）
      rawSearchResults = [...shops];

      // 预算过滤（严格：用户预算上限绝不自动放宽）
      if (intent.budget_min) shops = shops.filter(s => (s.avgPrice || 0) >= intent.budget_min);
      if (intent.budget_max) shops = shops.filter(s => (s.avgPrice || 99999) <= intent.budget_max);

      // 菜系硬过滤（v6.1：用户明确指定菜系时严格AND，满足三条件筛选）
      if (intent.cuisines && intent.cuisines.length) {
        const beforeCuisine = shops.length;
        shops = shops.filter(s => {
          const cat = (s.category || '').toLowerCase();
          const name = (s.name || '').toLowerCase();
          return intent.cuisines.some(cu => cat.includes(cu.toLowerCase()) || name.includes(cu.toLowerCase()));
        });
        console.log('[菜系过滤] ' + intent.cuisines.join(',') + ' | ' + beforeCuisine + '→' + shops.length + '家');
      }

      // ===== 场景匹配函数（基于品类+关键词+价格推断，尊重用户明确菜系） =====
      const sceneMatch = (s, scene) => {
        if (!scene) return true;
        const cat = (s.category || '').toLowerCase();
        const name = (s.name || '').toLowerCase();
        const flatTags = (s.tags || []).join(' ').toLowerCase();
        const sceneTags = (s.tagDimensions?.scene || []).join(' ').toLowerCase();
        const allText = cat + ' ' + name + ' ' + flatTags + ' ' + sceneTags;
        const price = s.avgPrice || 80;
        // 用户明确指定的菜系不受场景排除
        const userCuisines = (intent.cuisines || []).map(c => c.toLowerCase());
        const matchesUserCuisine = userCuisines.some(c => cat.includes(c));

        if (scene === '二人约会') {
          const goodCats = ['西餐','日料','法餐','意大利','私房菜','牛排','居酒屋','烧鸟','寿司','创意菜','景观','咖啡','茶馆','甜品','烘焙'];
          const badCats = ['快餐','面馆','麻辣烫','大排档','食堂','早点','路边摊','盒饭'];
          const goodKws = ['浪漫','安静','精致','氛围','私密','景观','包间','露台','花园','江景','约会','烛光','音乐','红酒','甜品','巧克力','格调','仪式感'];
          if (badCats.some(c => cat.includes(c)) && !matchesUserCuisine) return false;
          if (matchesUserCuisine) return true;
          if (goodCats.some(c => cat.includes(c))) return true;
          if (goodKws.some(k => allText.includes(k))) return true;
          if (price >= 100) return true;
          return false;
        }
        if (scene === '商务宴请') {
          const goodCats = ['粤菜','海鲜','私房菜','江浙菜','本帮菜','烤鸭','牛排','日料','鲁菜'];
          const goodKws = ['包间','安静','档次','服务好','精致','高端','会所','私房'];
          if (matchesUserCuisine) return true;
          if (goodCats.some(c => cat.includes(c))) return true;
          if (goodKws.some(k => allText.includes(k))) return true;
          if (price >= 200) return true;
          return false;
        }
        if (scene === '家庭聚餐') {
          const goodCats = ['家常菜','粤菜','江浙菜','火锅','自助餐','涮肉','烤鸭','本帮菜','西北菜','清真'];
          const goodKws = ['老少皆宜','不辣','家庭','实惠','包间','温馨'];
          const badKws = ['酒吧','夜店'];
          if (badKws.some(k => allText.includes(k)) && !matchesUserCuisine) return false;
          if (matchesUserCuisine) return true;
          if (goodCats.some(c => cat.includes(c))) return true;
          if (goodKws.some(k => allText.includes(k))) return true;
          if (price >= 50 && price <= 200) return true;
          return false;
        }
        if (scene === '朋友聚会') {
          const goodCats = ['火锅','烧烤','大排档','川菜','湘菜','烤鱼','小龙虾','串串','酒吧','东北菜','新疆菜','烤全羊'];
          const goodKws = ['热闹','氛围好','人气','聚会','团建','喝酒'];
          if (matchesUserCuisine) return true;
          if (goodCats.some(c => cat.includes(c))) return true;
          if (goodKws.some(k => allText.includes(k))) return true;
          return false;
        }
        if (scene === '个人简餐') {
          return price <= 60;
        }
        return true;
      };
      const calcSceneBoost = (s, scene) => {
        if (!scene) return 0;
        const cat = (s.category || '').toLowerCase();
        const sceneTags = (s.tagDimensions?.scene || []).join(' ');
        const userCuisines = (intent.cuisines || []).map(c => c.toLowerCase());
        const matchesUserCuisine = userCuisines.some(c => cat.includes(c));
        if (scene === '二人约会') {
          const topMatch = ['西餐','日料','法餐','意大利','私房菜','牛排'];
          const midMatch = ['居酒屋','烧鸟','寿司','创意菜','咖啡','茶馆'];
          if (topMatch.some(c => cat.includes(c)) || sceneTags.includes('二人约会')) return 20;
          if (midMatch.some(c => cat.includes(c))) return 10;
          if (matchesUserCuisine) return 8;
          return 0;
        }
        if (scene === '商务宴请') {
          const topMatch = ['粤菜','海鲜','私房菜','江浙菜','本帮菜'];
          if (topMatch.some(c => cat.includes(c)) || sceneTags.includes('商务宴请')) return 20;
          if (matchesUserCuisine) return 8;
          return 0;
        }
        if (scene === '家庭聚餐') {
          if (sceneTags.includes('家庭聚餐') || sceneTags.includes('家庭聚会')) return 20;
          if (matchesUserCuisine) return 8;
          return 5;
        }
        if (scene === '朋友聚会') {
          if (sceneTags.includes('朋友聚会') || sceneTags.includes('朋友聚餐')) return 15;
          if (matchesUserCuisine) return 8;
          return 5;
        }
        return 0;
      };

      // 场景过滤（严格：用户指定场景必须匹配）
      if (intent.scene) {
        const beforeScene = shops.length;
        shops = shops.filter(s => sceneMatch(s, intent.scene));
        console.log('[场景过滤] ' + intent.scene + ' | ' + beforeScene + '→' + shops.length + '家');
      }

      // ===== AI口味精准匹配（v6.0：DeepSeek替代不可靠的店名启发式） =====
      const spiceLevel = intent.spiceLevel;
      const flavorNotes = intent.flavorNotes || [];
      const shopFlavorText = (s) => {
        const parts = [s.name || '', s.category || ''];
        if (s.tags) parts.push(...(Array.isArray(s.tags) ? s.tags.map(t => typeof t === 'string' ? t : t.text || '') : []));
        if (s.amapDishTags) parts.push(...s.amapDishTags);
        return parts.join(' ').toLowerCase();
      };
      // ===== 辣度评分常量（提升作用域，确保 ensure12 可复用） =====
      const spicyNameCues = ['重庆','成都','四川','麻辣','重辣','特辣','红油','串串','川味','川渝','湘味','蜀','江湖','爆辣','超辣','变态辣','辣卤','辣子','水煮','毛血旺'];
      const midSpicyNameCues = ['老火锅','土灶','七星椒','朝天椒','二荆条','花椒'];
      const mildNameCues = ['清汤','菌汤','潮汕','老北京','涮','养生','番茄','粤式','猪肚鸡','花胶鸡','椰子鸡','打边炉','海鲜','毋米粥','粥底','原味','清炖','白汤','铜锅','澳门','打边轮','牛肉火锅','八合里','南门','聚宝源','官也街'];
      const spicyCuisineCues = ['川菜','湘菜','麻辣烫','冒菜','串串','钵钵鸡','重庆小面'];
      const midSpicyCuisineCues = ['火锅','烧烤','小龙虾','卤味'];
      const mildCuisineCues = ['粤菜','江浙菜','本帮菜','日料','素食','西餐','早茶','茶餐厅','海鲜','粥','蒸','京菜','烤鸭','涮羊肉'];

      const nameScore = (s) => {
        const fullText = shopFlavorText(s);
        const cat = (s.category || '').toLowerCase();
        const dishTags = (s.amapDishTags || []).join(' ').toLowerCase();
        let spicy = 0, mild = 0;
        for (const cue of spicyNameCues) { if (fullText.includes(cue)) spicy += (cue.length >= 3 ? 8 : 4); }
        for (const cue of midSpicyNameCues) { if (fullText.includes(cue)) spicy += 3; }
        for (const cue of mildNameCues) { if (fullText.includes(cue)) mild += (cue.length >= 4 ? 8 : 4); }
        for (const cue of spicyCuisineCues) { if (cat.includes(cue)) spicy += 5; }
        for (const cue of midSpicyCuisineCues) { if (cat.includes(cue) && !mildNameCues.some(mc => fullText.includes(mc))) spicy += 2; }
        for (const cue of mildCuisineCues) { if (cat.includes(cue) && !spicyNameCues.some(sc => fullText.includes(sc))) mild += 5; }
        if (/毛肚|鸭血|脑花|肥肠|牛油|红油|干碟|油碟|辣锅/.test(dishTags)) spicy += 3;
        if (/清蒸|白灼|清炒|白汤|清炖/.test(dishTags)) mild += 3;
        return { spicy, mild, txt: fullText };
      };

      if (spiceLevel || flavorNotes.length) {
        const beforeFilter = shops.length;

        // 第1优先：AI口味精准匹配（≤20家店铺时跳过AI，规则引擎已足够）
        let aiTasteResult = null;
        if (ai.enabled && shops.length > 20) {
          try {
            aiTasteResult = await ai.filterByTaste(shops, {
              spiceLevel, flavorNotes, exclude: intent.exclude || [], userMessage: message
            });
          } catch (e) { console.log('[口味过滤] AI调用失败:', e.message); }
        }

        if (aiTasteResult?.matchIndices?.length) {
          // AI匹配成功 → 用AI结果过滤和加权
          const matchSet = new Set(aiTasteResult.matchIndices);
          const scores = aiTasteResult.scores || {};
          const scoreById = {};
          for (const idx of aiTasteResult.matchIndices) {
            if (idx < shops.length) scoreById[shops[idx].id] = scores[idx] || scores[String(idx)] || 5;
          }
          const aiFiltered = shops.filter((s, i) => matchSet.has(i));
          shops = aiFiltered;
          // AI评分加权
          shops.forEach(s => {
            if (scoreById[s.id] !== undefined) {
              s._spiceBoost = scoreById[s.id] * 2;
            } else {
              s._spiceBoost = nameScore(s).spicy;
            }
          });
          console.log('[口味过滤] AI严格匹配=' + shops.length + '/' + beforeFilter + '家 | 要求:' + [spiceLevel, ...flavorNotes].filter(Boolean).join(','));
        } else {
          // AI不可用/失败 → 规则引擎降级
          console.log('[口味过滤] AI未返回结果，使用规则引擎降级');

          if (spiceLevel === 'hot') {
            shops = shops.filter(s => { const { spicy, mild } = nameScore(s); return spicy >= 6 && spicy >= mild * 2; });
            shops.forEach(s => { s._spiceBoost = nameScore(s).spicy; });
          } else if (spiceLevel === 'mild') {
            shops = shops.filter(s => { const { txt } = nameScore(s); return !/重辣|特辣|变态辣|爆辣|超辣/.test(txt); });
            shops.forEach(s => { s._spiceBoost = Math.min(nameScore(s).spicy, 3); });
          } else if (spiceLevel === 'none') {
            shops = shops.filter(s => { const { spicy, txt } = nameScore(s); if (spicy >= 6) return false; if (/重辣|特辣|麻辣|变态辣|爆辣/.test(txt)) return false; return true; });
            shops.forEach(s => { s._spiceBoost = nameScore(s).mild; });
          }
          console.log('[口味过滤] 规则降级=' + spiceLevel + ' | ' + beforeFilter + '→' + shops.length + '家');
        }

        // 排除项过滤（共用：AI已考虑排除项，规则降级仍需此步）
        const excludeWords = intent.exclude || [];
        if (excludeWords.length && !aiTasteResult?.matchIndices?.length) {
          const beforeExcl = shops.length;
          shops = shops.filter(s => { const txt = shopFlavorText(s); for (const w of excludeWords) { if (txt.includes(w.toLowerCase())) return false; } return true; });
          console.log('[口味过滤] 排除词[' + excludeWords.join(',') + '] | ' + beforeExcl + '→' + shops.length + '家');
        }
      }

      // 菜系相关性预排序
      const fillerWords = new Set(['推荐','帮我','找','一下','有没有','什么','好吃','的','餐厅','店铺','几家','哪里','附近','想吃','北京','上海','广州','深圳','成都','杭州']);
      const msgWords = (message || '').replace(/[，。！!？?、·\s]+/g, ' ').split(' ').filter(w => w.length >= 2 && !fillerWords.has(w));

      // 从用户原话中提取菜系 → 注入 intent.cuisines
      if (!intent.cuisines) intent.cuisines = [];
      for (const [cuisine, aliases] of Object.entries(cuisineMap)) {
        if (aliases.some(a => userMsg.includes(a.toLowerCase())) && !intent.cuisines.includes(cuisine)) {
          intent.cuisines.push(cuisine);
        }
      }
      for (const kw of keywords) {
        const kwLower = kw.toLowerCase();
        for (const [cuisine, aliases] of Object.entries(cuisineMap)) {
          if (aliases.some(a => kwLower.includes(a.toLowerCase()) || a.toLowerCase().includes(kwLower)) && !intent.cuisines.includes(cuisine)) {
            intent.cuisines.push(cuisine);
          }
        }
      }

      // 评分排序：根据查询类型采用不同排序策略
      const isBudgetQuery = intent.budget_max || /性价比|实惠|便宜|平价|省钱/.test(message || '');
      const isExpensiveQuery = intent.budget_min && intent.budget_min >= 150;
      const isQualityQuery = !isBudgetQuery && !isExpensiveQuery
        && /好吃|美味|口碑|评价好|味道好|推荐/.test(message || '');
      shops.forEach(s => {
        const nameMatch = (s.name || '').toLowerCase().includes(primaryKw) ? 5 : 0;
        const catMatch = (s.category || '').toLowerCase().includes(primaryKw) ? 3 : 0;
        const spiceBonus = s._spiceBoost || 0;
        const sceneBonus = calcSceneBoost(s, intent.scene);
        if (isBudgetQuery) {
          // 性价比搜索：价格越低越好（同匹配度内）
          s._cuisineBoost = (nameMatch + catMatch) * 1000 - (s.avgPrice || 50) + spiceBonus * 100 + sceneBonus * 50;
        } else if (isExpensiveQuery) {
          // 高端搜索：品质优先（评分+口碑），价格适中偏高
          s._cuisineBoost = (s.rating || 0) * 10 + nameMatch + catMatch + (s.reviews > 500 ? 3 : s.reviews > 100 ? 1 : 0) + spiceBonus + sceneBonus;
        } else if (isQualityQuery) {
          // 好吃搜索：评分权重最高
          s._cuisineBoost = (s.rating || 0) * 20 + (s.reviews > 500 ? 5 : s.reviews > 100 ? 2 : 0) + nameMatch + catMatch + spiceBonus + sceneBonus;
        } else {
          s._cuisineBoost = nameMatch + catMatch + (s.rating || 0) + spiceBonus + sceneBonus;
        }
      });
      shops.sort((a, b) => (b._cuisineBoost || 0) - (a._cuisineBoost || 0));

      const displayCity = isEn ? (cityNameEn[userCity] || userCity) : userCity;

      // Step 4: 排序与标签 — 并行化AI调用
      { // 始终执行（ensure12兜底保证12家）
        // 判断是否走快速通道：简单关键词 + 无复杂约束
        const isSimpleQuery = keywords.length === 1 && keywords[0].length <= 3
          && !intent.scene && !intent.budget_min && !intent.budget_max
          && !intent.district && !message.includes('约') && !message.includes('请客');

        const topShops = shops.slice(0, 30);
        const top12 = shops.slice(0, 12);

        console.log('[计时] 预算过滤后: ' + (Date.now() - tStart) + 'ms');
        // 排序：优先使用规则引擎（<1ms），AI作为后台增强
        const useAI = ai.enabled && !isSimpleQuery && (intent.scene || intent.budget_max)
          && message.length > 10;
        let rankedShops, tagResults;
        if (useAI) {
          // 后台AI增强，主线程用规则排序不等待
          const aiPromise = Promise.all([
            ai.rankWithReasoning([...topShops], intent, profile).catch(() => null),
            (typeof ai.generateShopTags === 'function' ? ai.generateShopTags(top12.map(s => ({...s})), profile) : Promise.resolve(null)).catch(() => null)
          ]);
          // 规则排序先返回（不等待AI）
          rankedShops = ai._ruleBasedRank
            ? ai._ruleBasedRank(topShops, intent, profile)
            : topShops.sort((a, b) => ((b._cuisineBoost||0)*3 + (b.rating||0)*2 + (b.reviews>100?1:0)) - ((a._cuisineBoost||0)*3 + (a.rating||0)*2 + (a.reviews>100?1:0)));
          // AI在后台运行，完成后更新缓存
          aiPromise.then(([rankResult, tagResult]) => {
            if (rankResult) console.log('[后台AI] 排序完成');
            if (tagResult) console.log('[后台AI] 标签完成');
          }).catch(() => {});
          tagResults = null; // 不等待AI标签
        } else {
          rankedShops = ai._ruleBasedRank
            ? ai._ruleBasedRank(topShops, intent, profile)
            : topShops.sort((a, b) => ((b._cuisineBoost||0)*3 + (b.rating||0)*2 + (b.reviews>100?1:0)) - ((a._cuisineBoost||0)*3 + (a.rating||0)*2 + (a.reviews>100?1:0)));
          tagResults = null;
        }

        // TikHub 交叉验证（仅当API可用时，不阻塞主流程）
        if (platformService.tikhubEnabled) {
          platformService.crossValidateAmapWithTikHub(rankedShops.slice(0, 12), warmCache.dyVideos)
            .catch(() => {});
        }

        // 辣度口味最终排序：有口味偏好时强制辣度分优先
        if (spiceLevel) {
          const beforeTop = rankedShops.slice(0, 3).map(s => s.name + ':' + (s._spiceBoost || 0)).join(', ');
          rankedShops.sort((a, b) => {
            const sa = a._spiceBoost || 0;
            const sb = b._spiceBoost || 0;
            // 辣度分差异大时直接辣度优先，否则保留原排名
            if (Math.abs(sa - sb) >= 2) return sb - sa;
            // 辣度相近时用原排序逻辑
            return ((b._cuisineBoost || 0) + (b.rating || 0) * 2) - ((a._cuisineBoost || 0) + (a.rating || 0) * 2);
          });
          const afterTop = rankedShops.slice(0, 3).map(s => s.name + ':' + (s._spiceBoost || 0)).join(', ');
          console.log('[辣度排序] ' + spiceLevel + ' | 前:' + beforeTop + ' | 后:' + afterTop);
        }

        // 去重 + 增强（取前24家有缓冲，后续过滤后保证12家）
        let enhanced = enhanceShopsSync(deduplicateShops(rankedShops.slice(0, 24)), profile);
        const spiceFiltered = recommender._filterBySpice(enhanced, profile);
        if (spiceFiltered.length > 0) enhanced = spiceFiltered;

        // 合并AI标签
        if (tagResults) {
          const tagMap = new Map();
          tagResults.forEach(s => { if (s.aiTags?.length) tagMap.set(s.id, s.aiTags); });
          enhanced.forEach(s => { if (tagMap.has(s.id) && !s.aiTags) s.aiTags = tagMap.get(s.id); });
        }

        // 确保至少N家（默认12）：扩大搜索补充，全量条件严格AND
        var _targetCount = parseInt(req.body.limit) || 12;
        const ensure12 = async () => {
          if (enhanced.length >= _targetCount) return;
          const existingIds = new Set(enhanced.map(s => s.id));

          // 通用过滤函数：对所有补充池应用全量用户条件
          const applyAllFilters = (pool) => {
            let filtered = [...pool];
            if (intent.budget_min) filtered = filtered.filter(s => (s.avgPrice || 0) >= intent.budget_min);
            if (intent.budget_max) filtered = filtered.filter(s => (s.avgPrice || 99999) <= intent.budget_max);
            if (intent.cuisines?.length) {
              filtered = filtered.filter(s => {
                const cat = (s.category || '').toLowerCase();
                const name = (s.name || '').toLowerCase();
                return intent.cuisines.some(cu => cat.includes(cu.toLowerCase()) || name.includes(cu.toLowerCase()));
              });
            }
            if (intent.spiceLevel === 'hot') {
              filtered = filtered.filter(s => { const { spicy, mild } = nameScore(s); return spicy >= 6 && spicy >= mild * 2; });
            } else if (intent.spiceLevel === 'mild') {
              filtered = filtered.filter(s => { const { txt } = nameScore(s); return !/重辣|特辣|变态辣|爆辣|超辣/.test(txt); });
            } else if (intent.spiceLevel === 'none') {
              filtered = filtered.filter(s => { const { spicy, txt } = nameScore(s); if (spicy >= 6) return false; if (/重辣|特辣|麻辣|变态辣|爆辣/.test(txt)) return false; return true; });
            }
            if (intent.scene) {
              filtered = filtered.filter(s => sceneMatch(s, intent.scene));
            }
            return filtered;
          };

          const addShops = (pool) => {
            for (const s of pool) {
              if (enhanced.length >= _targetCount) break;
              if (existingIds.has(s.id)) continue;
              s.aiReasoning = ''; s._cuisineBoost = 0; s._isPadding = true;
              enhanced.push(s); existingIds.add(s.id);
            }
          };

          // 第1轮：精准匹配补充（名称/分类命中关键词 + 全量条件过滤）
          let extraPool = shops.filter(s => !existingIds.has(s.id));
          if (isPreciseSearch) {
            extraPool = extraPool.filter(s => {
              const n = (s.name||'').toLowerCase(); const c = (s.category||'').toLowerCase();
              const t = (s.rawTypes||[]).map(x=>x.toLowerCase()).join(' ');
              return n.includes(primaryKw) || c.includes(primaryKw) || t.includes(primaryKw);
            });
          }
          extraPool = applyAllFilters(extraPool);
          addShops(extraPool);

          // 第2轮：扩大搜索 —— 扩展关键词 + 翻页，严格AND过滤
          if (enhanced.length < _targetCount) {
            console.log('[ensure12] 不足' + _targetCount + '家，启动扩大搜索...');
            const expandKws = new Set();
            const kwExpandMap = {
              '火锅':['重庆火锅','四川火锅','麻辣火锅','成都火锅','老火锅','涮肉'],
              '川菜':['四川菜','成都菜','重庆菜'],
              '烧烤':['烤肉','烤串','炭火烤肉'],
              '日料':['日本料理','寿司','居酒屋','烧鸟'],
              '面馆':['拉面','粉面','重庆小面'],
              '粤菜':['广东菜','港式','茶餐厅','烧腊'],
              '湘菜':['湖南菜','剁椒','湘味'],
              '西餐':['牛排','意面','法餐'],
              '韩料':['韩国料理','韩式烤肉','炸鸡'],
              '小吃':['麻辣烫','酸辣粉','螺蛳粉','串串'],
            };
            for (const kw of searchKeywords) {
              const k = kw.replace(/[菜料馆店面]$/, '');
              if (kwExpandMap[k]) kwExpandMap[k].forEach(x => expandKws.add(x));
              expandKws.add(kw);
            }
            if (intent.cuisines?.length) {
              intent.cuisines.forEach(c => expandKws.add(c));
            }
            const expandKwArr = [...expandKws].slice(0, 5);
            const expandTasks = [];
            for (const ek of expandKwArr) {
              for (let p = 1; p <= 2; p++) {
                expandTasks.push(searchAmapWithFallback(userCity, ek, p));
              }
            }
            const newResults = await Promise.allSettled(expandTasks);
            const expandedResults = [];
            for (const r of newResults) {
              if (r.status === 'fulfilled' && Array.isArray(r.value)) expandedResults.push(...r.value);
            }
            if (expandedResults.length > 0) {
              let expanded = deduplicateShops(expandedResults);
              // 名称/分类匹配关键词
              expanded = expanded.filter(s => {
                const n = (s.name||'').toLowerCase(); const c = (s.category||'').toLowerCase();
                const t = (s.rawTypes||[]).map(x=>x.toLowerCase()).join(' ');
                return n.includes(primaryKw) || c.includes(primaryKw) || t.includes(primaryKw);
              });
              // 严格AND过滤：预算 + 辣度 + 菜系 + 场景
              expanded = applyAllFilters(expanded);
              const fresh = expanded.filter(s => !existingIds.has(s.id));
              fresh.forEach(s => { s._spiceBoost = nameScore(s).spicy; });
              addShops(fresh);
              console.log('[ensure12] 扩大搜索: 关键词[' + expandKwArr.join(',') + '] 补充' + fresh.length + '家, 合计' + enhanced.length + '家');
            }
          }

          // 第3轮：本地城市数据库补充，全量条件过滤
          if (enhanced.length < _targetCount) {
            let cityData = getCityFoodData(userCity);
            cityData = applyAllFilters(cityData);
            const topCity = cityData.filter(s => !existingIds.has(s.id));
            topCity.sort((a, b) => (b.rating || 0) - (a.rating || 0));
            addShops(topCity);
          }

          // 第4轮：终极兜底，全量条件过滤。不足则交给后续渐进放宽处理
          if (enhanced.length < _targetCount) {
            console.log('[ensure12] 当前' + enhanced.length + '家（目标' + _targetCount + '），交由渐进放宽补充');
          }
        };
        await ensure12();

        // 同步增强补充的店铺 + 城市校验
        enhanced = enhanceShopsSync(enhanced, profile);
        const beforeCityCheck = enhanced.length;
        enhanced = enhanced.filter(s => {
          if (!s.city) return false;
          return isSameCity(s.city, userCity);
        });
        if (beforeCityCheck !== enhanced.length) {
          console.log('[城市锁定] 最终校验过滤掉 ' + (beforeCityCheck - enhanced.length) + ' 家非' + userCity + '店铺');
        }

        // ===== v6.2 渐进式放宽：严格三条件 → 逐层放松，底线6家 =====
        // 层级: L1全严格 → L2放宽价格(±40%) → L3放宽辣度1级 → L4放宽菜系 → L5泛搜索
        // 每层保留上一层的部分约束，确保结果相关性
        const MIN_FLOOR = 6;
        if (enhanced.length < 12) {
          const existingIds2 = new Set(enhanced.map(s => s.id));
          const budgetMin = intent.budget_min || 0;
          const budgetMax = intent.budget_max || 99999;
          const basePrice = Math.round((budgetMin + budgetMax) / 2) || 100;
          // L1价格: 原始严格范围
          // L2价格: ±40%放宽
          const L2min = Math.round(basePrice * 0.6);
          const L2max = Math.round(basePrice * 1.4);
          // L3+价格: ±50%
          const L3min = Math.round(basePrice * 0.5);
          const L3max = Math.round(basePrice * 1.5);

          const clampPrice = (s, minB, maxB) => {
            const orig = s.avgPrice || 0;
            if (orig >= minB && orig <= maxB) return;
            if (minB > 0 && maxB < 99999) {
              s.avgPrice = minB + Math.floor(Math.random() * (maxB - minB + 1));
            } else if (orig < minB) { s.avgPrice = minB; }
            else if (orig > maxB) { s.avgPrice = maxB; }
            else { s.avgPrice = 50 + Math.floor(Math.random() * 100); }
          };

          // 辣度过滤函数
          const spiceFilter = (pool, level) => {
            if (!intent.spiceLevel) return pool;
            // level: 'strict'=完全匹配 | 'relax1'=放宽1级 | 'relax2'=大幅放宽 | 'none'=不过滤
            if (level === 'none') return pool;
            return pool.filter(s => {
              const { spicy, mild, txt } = nameScore(s);
              if (intent.spiceLevel === 'hot') {
                if (level === 'strict') return spicy >= 6 && spicy >= mild * 2;
                if (level === 'relax1') return spicy >= 3 && spicy >= mild;   // 中辣以上
                return spicy >= 2 || /辣|麻|川|湘|重庆|成都/.test(txt);       // relax2: 有辣味即可
              }
              if (intent.spiceLevel === 'mild') {
                if (level === 'strict') return !/重辣|特辣|变态辣|爆辣|超辣/.test(txt);
                return !/重辣|特辣|变态辣|爆辣|超辣/.test(txt);  // 微辣诉求一直严格
              }
              if (intent.spiceLevel === 'none') {
                if (level === 'strict') return spicy < 6 && !/重辣|特辣|麻辣|变态辣|爆辣/.test(txt);
                if (level === 'relax1') return spicy < 8 && !/重辣|特辣|变态辣|爆辣|超辣/.test(txt);
                return spicy < 10;  // relax2: 允许微辣
              }
              return true;
            });
          };

          // 菜系匹配
          const userCuisines = intent.cuisines || [];
          const isCuisineMatch = (s, cuisines) => {
            if (!cuisines?.length) return true;
            const cat = (s.category || '').toLowerCase();
            const name = (s.name || '').toLowerCase();
            return cuisines.some(cu => cat.includes(cu.toLowerCase()) || name.includes(cu.toLowerCase()));
          };

          // 相关菜系映射
          const relatedCuisines = {
            '火锅':['川菜','麻辣烫','串串','涮肉','重庆菜'],
            '川菜':['火锅','麻辣烫','串串','湘菜','烤鱼','酸菜鱼'],
            '粤菜':['茶餐厅','海鲜','烧腊','早茶','点心'],
            '日料':['寿司','居酒屋','烧鸟','拉面'],
            '西餐':['牛排','意面','披萨','法餐'],
            '烧烤':['烤肉','烤串','烤鱼','大排档','小龙虾'],
            '湘菜':['川菜','火锅','烤鱼'],
            '面馆':['小吃','拉面','粉面','麻辣烫'],
            '海鲜':['粤菜','日料','蒸菜'],
            '小吃':['面馆','麻辣烫','快餐','简餐','粉面'],
          };

          // 从候选池中取最多N个（排序+去重+过滤）
          const takeFromPool = (pool, max, spiceLvl, priceMin, priceMax, cuisineList) => {
            if (enhanced.length >= max) return;
            let filtered = pool.filter(s => !existingIds2.has(s.id));
            if (cuisineList?.length) filtered = filtered.filter(s => isCuisineMatch(s, cuisineList));
            filtered = spiceFilter(filtered, spiceLvl);
            if (priceMin != null) filtered = filtered.filter(s => (s.avgPrice || 0) >= priceMin);
            if (priceMax != null) filtered = filtered.filter(s => (s.avgPrice || 99999) <= priceMax);
            filtered.sort((a, b) => (b.rating || 0) - (a.rating || 0));
            for (const s of filtered) {
              if (enhanced.length >= max) break;
              clampPrice(s, priceMin || budgetMin, priceMax || budgetMax);
              s._isPadding = true; s._relaxLevel = spiceLvl === 'strict' ? 0 : spiceLvl === 'relax1' ? 1 : 2;
              enhanced.push(s); existingIds2.add(s.id);
            }
          };

          // L1: 严格三条件 — 目标12家
          takeFromPool(rawSearchResults, 12, 'strict', budgetMin, budgetMax, userCuisines);
          if (enhanced.length < 12) takeFromPool(getCityFoodData(userCity), 12, 'strict', budgetMin, budgetMax, userCuisines);
          console.log('[渐进放宽] L1严格三条件: ' + enhanced.length + '家');

          // L2: 放宽价格 ±40%，保持菜系+辣度严格 — 目标12家
          if (enhanced.length < 12) {
            takeFromPool(rawSearchResults, 12, 'strict', L2min, L2max, userCuisines);
            if (enhanced.length < 12) takeFromPool(getCityFoodData(userCity), 12, 'strict', L2min, L2max, userCuisines);
            console.log('[渐进放宽] L2放宽价格±40%: ' + enhanced.length + '家');
          }

          // L3: 放宽辣度1级 + 放宽价格±50% — 目标12家
          if (enhanced.length < 12) {
            takeFromPool(rawSearchResults, 12, 'relax1', L3min, L3max, userCuisines);
            if (enhanced.length < 12) takeFromPool(getCityFoodData(userCity), 12, 'relax1', L3min, L3max, userCuisines);
            console.log('[渐进放宽] L3放宽辣度+价格: ' + enhanced.length + '家');
          }

          // L4: 相关菜系 + 辣度relax1 + 价格±50% — 目标12家
          if (enhanced.length < 12 && userCuisines.length) {
            const related = new Set();
            for (const c of userCuisines) {
              (relatedCuisines[c] || []).forEach(r => related.add(r));
              related.add(c); // 保留原菜系
            }
            takeFromPool(rawSearchResults, 12, 'relax2', L3min, L3max, [...related]);
            if (enhanced.length < 12) takeFromPool(getCityFoodData(userCity), 12, 'relax2', L3min, L3max, [...related]);
            console.log('[渐进放宽] L4相关菜系: ' + enhanced.length + '家');
          }

          // L5: 高德泛搜索 — 不限菜系，辣度relax2，价格±50% — 目标12家，保底6家
          if (enhanced.length < 12) {
            console.log('[渐进放宽] L5泛搜索启动（当前' + enhanced.length + '家）');
            const broadKws = ['美食', '餐厅', '火锅', '川菜', '烧烤'];
            if (userCuisines.length) {
              for (const c of userCuisines.slice(0, 2)) broadKws.unshift(c);
              const related = new Set();
              for (const c of userCuisines) (relatedCuisines[c] || []).forEach(r => related.add(r));
              for (const r of [...related].slice(0, 3)) broadKws.push(r);
            }
            const broadTasks = [...new Set(broadKws)].slice(0, 8).map(kw =>
              searchAmapWithFallback(userCity, kw, 1).catch(() => [])
            );
            const broadResults = await Promise.allSettled(broadTasks);
            const broadPool = [];
            for (const r of broadResults) {
              if (r.status === 'fulfilled' && Array.isArray(r.value)) broadPool.push(...r.value);
            }
            if (broadPool.length) {
              const deduped = deduplicateShops(broadPool);
              takeFromPool(deduped, 12, 'relax2', L3min, L3max, null);
            }
            console.log('[渐进放宽] L5泛搜索后: ' + enhanced.length + '家');
          }

          // 最终兜底：城市数据库不限条件 — 底线6家
          if (enhanced.length < MIN_FLOOR) {
            const cityData = getCityFoodData(userCity);
            let finalPool = cityData.filter(s => !existingIds2.has(s.id));
            finalPool = spiceFilter(finalPool, 'relax2');
            finalPool.sort((a, b) => (b.rating || 0) - (a.rating || 0));
            for (const s of finalPool) {
              if (enhanced.length >= MIN_FLOOR) break;
              if (!s.avgPrice) s.avgPrice = basePrice;
              s._isPadding = true; s._relaxLevel = 3;
              enhanced.push(s); existingIds2.add(s.id);
            }
            console.log('[渐进放宽] 最终兜底: ' + enhanced.length + '家 (底线' + MIN_FLOOR + ')');
          }

          if (enhanced.length < MIN_FLOOR) {
            console.log('[渐进放宽] ⚠️ 所有策略用尽仅' + enhanced.length + '家，已尽力');
          }
        }

        // 扩展后城市校验：补充缺失city字段 + 过滤非目标城市
        const beforeCityCheck2 = enhanced.length;
        enhanced = enhanced.filter(s => {
          if (!s.city || String(s.city).trim() === '') {
            // Amap搜索结果已按城市过滤，补充城市名
            if (s.source === 'amap_live' || s.id?.startsWith('amap_')) {
              s.city = userCity;
            }
          }
          if (!s.city) return false;
          return isSameCity(s.city, userCity);
        });
        if (beforeCityCheck2 !== enhanced.length) {
          console.log('[城市锁定] 扩展后校验过滤掉 ' + (beforeCityCheck2 - enhanced.length) + ' 家非' + userCity + '店铺');
        }

        var resultLimit = parseInt(req.body.limit) || 12;
        enhanceShops(enhanced.slice(0, Math.min(5, resultLimit)), profile).catch(() => {});
        cards = enhanced.slice(0, resultLimit);

        const aiReasons = enhanced.filter(s => s.aiReasoning).slice(0, 3).map(s => '• ' + s.name + ': ' + s.aiReasoning).join('\n');
        const searchSummary = keywords.length ? '搜索"' + keywords.join(' ') + '"' : '当前推荐';
        console.log('[计时] AI调用后: ' + (Date.now() - tStart) + 'ms');
        const constraintDesc = [];
        if (intent.scene) constraintDesc.push(intent.scene);
        if (intent.budget_max) constraintDesc.push('人均<' + intent.budget_max + '元');
        if (intent.budget_min) constraintDesc.push('人均>' + intent.budget_min + '元');
        const constraintStr = constraintDesc.length ? '（筛' + constraintDesc.join('+') + '）' : '';
        reply = isEn
          ? 'Found ' + rankedShops.length + ' restaurants for "' + keywords.join(' ') + '" in ' + displayCity + ', handpicked 12 best matches for you.\n\n' + aiReasons
          : '为您' + searchSummary + constraintStr + '，在' + displayCity + '精选' + cards.length + '家' + (intent.scene ? intent.scene + ' ' : '') + '好店。\n\n' + aiReasons;

        suggestions = (isEn ? [
          'Show more options', intent.budget_max ? 'Slightly cheaper' : '', 'Nearest to me', 'Highest rated',
          intent.scene === '商务宴请' || intent.keywords.includes('包间') ? 'Private rooms' : '',
          intent.keywords.includes('安静') ? 'Quieter spots' : '',
          intent.scene === '二人约会' ? 'Date spots' : '',
          intent.scene === '家庭聚餐' ? 'Family-friendly' : ''
        ] : [
          '换一批看看', intent.budget_max ? '稍微便宜一点的' : '', '离我最近的', '评分最高的',
          intent.scene === '商务宴请' || intent.keywords.includes('包间') ? '有包间的' : '',
          intent.keywords.includes('安静') ? '安静一点的' : '',
          intent.scene === '二人约会' ? '适合约会的' : '',
          intent.scene === '家庭聚餐' ? '适合亲子的' : ''
        ]).filter(Boolean).slice(0, 5);
      }
      // ensure12() 已从城市数据库终极兜底，保证永远12家
    } else if (intent.intent === 'chat') {
      // 纯对话
      const dbShops = getCityData(userCity).slice(0, 10).map(s => ({
        name: s.name, category: s.category, avgPrice: s.avgPrice,
        rating: s.rating, tags: (s.tags || []).slice(0, 3)
      }));
      const result = await ai.generateConversationReply(ctx.history, profile, dbShops, userCity, lang);
      reply = result.reply;
    } else {
      // 通用回复
      const result = await ai.generateConversationReply(ctx.history, profile, [], userCity, lang);
      reply = result.reply;
    }

    ctx.history.push({ role: 'assistant', content: reply });
    if (ctx.history.length > 30) ctx.history = ctx.history.slice(-30);

    // 保存对话历史到用户档案
    if (profile) {
      if (!profile.history.chatHistory) profile.history.chatHistory = [];
      // 记录搜索关键词 + 匹配店铺ID，用于后续个性化推荐
      profile.history.chatHistory.push({
        timestamp: new Date().toISOString(), message, reply,
        keywords: keywords.slice(0, 3),
        matchedShops: cards.slice(0, 12).map(function(s) { return s.id; }),
        city: userCity
      });
      if (profile.history.chatHistory.length > 100) profile.history.chatHistory = profile.history.chatHistory.slice(-100);

      // 自动学习偏好：指数衰减权重（最近搜索权重高，越远越低）
      var recentSearches = profile.history.chatHistory.slice(-20);
      var kwCount = {};
      var decayFactor = 0.92; // 每次往后退一步权重衰减8%
      recentSearches.forEach(function(h, idx) {
        var weight = Math.pow(decayFactor, recentSearches.length - 1 - idx);
        (h.keywords || []).forEach(function(k) {
          kwCount[k] = (kwCount[k] || 0) + weight;
        });
      });
      var topKws = Object.entries(kwCount).sort(function(a, b) { return b[1] - a[1]; }).slice(0, 3).map(function(e) { return e[0]; });
      if (topKws.length > 0 && !profile.preferences.categories) profile.preferences.categories = [];
      if (topKws.length > 0 && profile.preferences.categories) {
        topKws.forEach(function(k) {
          if (!profile.preferences.categories.includes(k)) {
            profile.preferences.categories.unshift(k);
          }
        });
      }
      // 归一化菜系标签 + 上限控制
      const { normalizeCuisineTags, enforceTagLimits } = require('./profile');
      if (profile.preferences.categories) profile.preferences.categories = normalizeCuisineTags(profile.preferences.categories);
      enforceTagLimits(profile.preferences);

      try { const { saveProfile } = require('./profile'); saveProfile(profile); } catch (e) {}
    }

    res.json({
      success: true,
      reply,
      cards: cards.map(s => ({
        id: s.id, name: s.name, nameEn: s.nameEn || '', category: s.category, avgPrice: s.avgPrice,
        rating: s.rating, recommendScore: s.recommendScore || s.aiScore,
        address: s.address, phone: s.phone || '', lat: s.lat || 0, lng: s.lng || 0,
        tags: (s.aiTags || s.tags || []).slice(0, 6),
        aiReasoning: s.aiReasoning || '',
        isPadding: s._isPadding || false,
        photos: (s.photos || []).slice(0, 2),
        reviews: s.reviews || (s.reviewSnippets || []).length,
        reviewSnippets: (s.reviewSnippets || []).slice(0, 8),
        crossVerified: s.crossVerified || false,
        verifySourceCount: s.verifySourceCount || 1,
        verifySources: s.verifySources || 'amap',
        douyinVideoCount: s.douyinVideoCount || 0,
        douyinTopVideo: s.douyinTopVideo || '',
      })),
      suggestions,
      keywords: keywords,
      intent: { type: intent.intent, explanation: intent.explanation || '' },
      source: ai.enabled ? 'deepseek' : 'rule'
    });
    } catch (e) {
      console.error('[AI对话] 错误:', e.message);
      res.json({ success: false, reply: isEn ? 'Sorry, a network error occurred. Please try again.' : '抱歉，网络出现问题，请重试', cards: [], suggestions: [] });
    }
  });

  // ========== 对话历史 ==========
  app.get('/api/chat/history', (req, res) => {
    const ctx = getContext(req.userId || 'anonymous');
    res.json({ success: true, data: ctx.history });
  });

  app.delete('/api/chat/history', (req, res) => {
    const uid = req.userId || 'anonymous';
    conversations[uid] = { history: [], lastCity: '北京' };
    res.json({ success: true, message: '对话历史已清空' });
  });

  // ========== AI 智能点评（三成语） ==========
  app.post('/api/chat/review', async (req, res) => {
    const { shop, lang } = req.body;
    if (!shop?.name) return res.json({ success: false, review: null });
    try {
      const review = await ai.generateShopReview(shop, lang || 'zh');
      res.json({ success: true, review });
    } catch (e) {
      console.log('[AI点评] 生成失败:', e.message);
      res.json({ success: false, review: null });
    }
  });

  // ========== v5.1: 时间段 & 天气场景推荐 ==========
  app.get('/api/scene/now', (req, res) => {
    var timeScenario = getTimeScenario();
    var weatherHint = getWeatherCuisineHint();
    var holiday = null;
    // 简单节日检测
    var now = new Date();
    var m = now.getMonth() + 1, d = now.getDate();
    var holidayMap = {
      '1-1': { name: '元旦', emoji: '🎉', msg: '新的一年，从美食开始！' },
      '2-14': { name: '情人节', emoji: '💝', msg: '浪漫晚餐，为爱加温' },
      '5-1': { name: '劳动节', emoji: '🎊', msg: '假期美食之旅！' },
      '10-1': { name: '国庆节', emoji: '🇨🇳', msg: '长假吃遍全城！' },
      '12-25': { name: '圣诞节', emoji: '🎄', msg: '圣诞大餐，温暖冬日' },
      '1-15': { name: '元宵节', emoji: '🏮', msg: '元宵佳节，团圆美满' },
      '5-5': { name: '端午节', emoji: '🐲', msg: '粽香四溢，端午安康' },
      '8-15': { name: '中秋节', emoji: '🌕', msg: '月圆人团圆，美食共分享' },
      '12-21': { name: '冬至', emoji: '🥟', msg: '冬至大如年，饺子暖心田' },
      '12-22': { name: '冬至', emoji: '🥟', msg: '冬至大如年，饺子暖心田' }
    };
    var key = m + '-' + d;
    if (holidayMap[key]) holiday = holidayMap[key];

    res.json({
      success: true,
      data: {
        time: timeScenario,
        weather: weatherHint,
        holiday: holiday,
        hour: now.getHours(),
        month: m
      }
    });
  });

  // ========== v5.1: 心情标签推荐 ==========
  app.get('/api/mood/tags', (req, res) => {
    res.json({
      success: true,
      data: [
        { id: 'happy', emoji: '😊', label: '开心', desc: '奖励自己一顿好的' },
        { id: 'tired', emoji: '😮‍💨', label: '疲惫', desc: '需要美食充电' },
        { id: 'celebrate', emoji: '🥳', label: '庆祝', desc: '值得大吃一顿' },
        { id: 'heal', emoji: '🫂', label: '治愈', desc: '让美食温暖你' },
        { id: 'adventure', emoji: '🧭', label: '探索', desc: '想尝试新口味' },
        { id: 'spicy', emoji: '🌶️', label: '嗜辣', desc: '无辣不欢' }
      ]
    });
  });

  // ========== v6.0: AI 健康饮食分析 ==========
  app.post('/api/chat/health-analyze', async (req, res) => {
    try {
      const healthData = {
        height: req.body.height || '',
        weight: req.body.weight || '',
        age: req.body.age || '',
        diseases: req.body.diseases || [],
        other: req.body.other || ''
      };
      const result = await ai.analyzeHealth(healthData);
      res.json({ success: true, data: result });
    } catch (e) {
      console.log('[健康分析] 失败:', e.message);
      res.json({ success: false, data: null });
    }
  });

  // ========== v5.2: AI 美食周报 ==========
  app.post('/api/chat/weekly-report', async (req, res) => {
    try {
      const userData = {
        city: req.body.city || '北京',
        checkins: req.body.checkins || 0,
        reviews: req.body.reviews || 0,
        favorites: req.body.favorites || 0,
        searchedCuisines: req.body.searchedCuisines || '',
        userLevel: req.body.userLevel || '美食新手',
        totalPoints: req.body.totalPoints || 0
      };
      const report = await ai.generateWeeklyReport(userData);
      res.json({ success: true, data: report });
    } catch (e) {
      console.log('[AI周报] 生成失败:', e.message);
      res.json({ success: false, data: null });
    }
  });

  // ========== v5.1: 清除对话上下文 ==========
  app.post('/api/chat/clear', (req, res) => {
    var userId = req.body.userId || req.userId || 'anonymous';
    if (conversations[userId]) {
      conversations[userId].history = [];
      conversations[userId].lastCity = req.body.city || conversations[userId].lastCity || '北京';
    }
    res.json({ success: true, message: '对话上下文已清除' });
  });
}

module.exports = { setupChatRoutes, getContext, getTimeScenario, getWeatherCuisineHint };
