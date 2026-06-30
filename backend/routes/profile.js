// ========== 用户美食档案管理 v2.0 - 增强版 ==========
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', '..', 'data', 'users');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function createDefaultProfile(userId) {
  return {
    userId,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    questionnaireCompleted: false,
    questionnaireVersion: '2.0',
    preferences: {
      // 基础偏好
      tags: [],               // 口味标签
      categories: [],         // 喜好菜系
      budget: null,           // 预算档位: low/medium/high/luxury
      budgetExact: null,      // 精准人均预算金额
      scene: null,            // 用餐场景
      diners: null,           // 就餐人数
      mealTime: null,         // 就餐时段
      travelWillingness: null, // 觅食距离意愿
      restrictions: [],       // 饮食忌口
      // 增强偏好 v2.0
      spiceLevel: null,       // 辣度: none/mild/medium/hot/extreme
      atmosphere: [],         // 氛围偏好: 网红打卡/安静私密/热闹烟火/高端精致/文艺小资
      serviceStyle: null,     // 服务风格: 自助随意/标准服务/尊贵体验
      parking: null,          // 停车需求: 不需要/最好有/必须停车方便
      specialNeeds: [],       // 特殊需求: 宝宝椅/无障碍/宠物友好/包间/露天
      favoriteCities: [],     // 偏爱城市
      dislikedFoods: [],      // 不喜欢的食物
      favoriteFoods: []       // 特别喜欢的食物
    },
    history: {
      viewed: [],
      clicked: [],
      favorited: [],
      recommended: [],
      chatHistory: [],
      imported_xiaohongshu: [],
      imported_douyin: [],
      footprints: []  // 城市足迹: [{city, adcode, firstVisit, lastVisit, visitCount}]
    }
  };
}

function loadProfile(userId) {
  const safeId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filePath = path.join(DATA_DIR, `${safeId}.json`);
  try {
    if (fs.existsSync(filePath)) {
      const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      // 迁移旧版本档案
      if (!data.questionnaireVersion) {
        data.preferences.spiceLevel = data.preferences.spiceLevel || null;
        data.preferences.atmosphere = data.preferences.atmosphere || [];
        data.preferences.travelWillingness = data.preferences.travelWillingness || null;
        data.preferences.budgetExact = data.preferences.budgetExact || null;
        data.preferences.dislikedFoods = data.preferences.dislikedFoods || [];
        data.preferences.favoriteFoods = data.preferences.favoriteFoods || [];
        data.questionnaireVersion = '2.0';
      }
      // 迁移行为数组：纯字符串 → {id, ts} 对象
      ['viewed','clicked','favorited','reserved'].forEach(function(key) {
        var arr = data.history && data.history[key];
        if (arr && arr.length > 0 && typeof arr[0] === 'string') {
          data.history[key] = arr.map(function(id) { return { id: id, ts: data.updatedAt }; });
        }
      });
      return data;
    }
  } catch (e) {
    console.error(`读取档案失败 [${safeId}]:`, e.message);
  }
  return createDefaultProfile(userId);
}

function saveProfile(profile) {
  const safeId = profile.userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filePath = path.join(DATA_DIR, `${safeId}.json`);
  try {
    profile.updatedAt = new Date().toISOString();
    fs.writeFileSync(filePath, JSON.stringify(profile, null, 2), 'utf-8');
    return true;
  } catch (e) {
    console.error(`保存档案失败 [${safeId}]:`, e.message);
    return false;
  }
}

const profileCache = {};

function getUserProfile(userId) {
  if (!profileCache[userId]) profileCache[userId] = loadProfile(userId);
  return profileCache[userId];
}

function refreshCache(userId) {
  profileCache[userId] = loadProfile(userId);
  return profileCache[userId];
}

// ========== 标签智能合并 v2.0 ==========

// 非菜系黑名单：食物类型/餐厅类型，不是菜系，不应出现在"喜好菜系"
const NON_CUISINE = new Set([
  '火锅', '烧烤', '面馆', '海鲜', '小吃', '麻辣烫', '串串',
  '早茶', '甜品', '烘焙', '咖啡', '咖啡厅', '冷饮', '奶茶',
  '自助餐', '快餐', '大排档', '茶艺馆', '烤鱼', '酸菜鱼', '小龙虾',
  '炸鸡', '卤味', '面包', '冰淇淋', '下午茶',
  '中餐厅', '快餐厅', '外国餐厅', '休闲餐饮', '小吃快餐', '美食', '其他'
]);

// 菜系别名归一化 + 非菜系过滤
function normalizeCuisineTags(tags) {
  const aliasMap = {
    '川菜':'川菜','四川菜':'川菜','川味':'川菜','成都菜':'川菜',
    '粤菜':'粤菜','广东菜':'粤菜','广式':'粤菜','港式':'粤菜','茶餐厅':'粤菜',
    '湘菜':'湘菜','湖南菜':'湘菜',
    '日料':'日料','日式':'日料','日本料理':'日料','居酒屋':'日料','寿司':'日料',
    '韩料':'韩料','韩式':'韩料','韩国料理':'韩料',
    '京菜':'京菜','北京菜':'京菜','烤鸭':'京菜',
    '本帮菜':'本帮菜','上海菜':'本帮菜',
    '东北菜':'东北菜','锅包肉':'东北菜',
    '西北菜':'西北菜','兰州拉面':'西北菜','肉夹馍':'西北菜','凉皮':'西北菜',
    '新疆菜':'新疆菜','大盘鸡':'新疆菜','羊肉串':'新疆菜',
    '东南亚菜':'东南亚菜','泰式':'东南亚菜','越南':'东南亚菜','泰国菜':'东南亚菜',
    '江浙菜':'江浙菜','苏帮菜':'江浙菜','宁波菜':'江浙菜',
    '火锅':'火锅','涮肉':'火锅','涮羊肉':'火锅','铜锅':'火锅',
    '烧烤':'烧烤','烤串':'烧烤','烤肉':'烧烤',
    '海鲜':'海鲜','龙虾':'海鲜','螃蟹':'海鲜','生蚝':'海鲜',
    '小吃':'小吃','炸鸡':'小吃','卤味':'小吃','串串':'小吃','麻辣烫':'小吃',
    '面馆':'面馆','面':'面馆','拉面':'面馆','粉面':'面馆','米线':'面馆',
    '素食':'素食','素菜':'素食','斋':'素食',
    '清真':'清真','回民':'清真',
    '早茶':'早茶','点心':'早茶','虾饺':'早茶','肠粉':'早茶',
    '咖啡':'咖啡','奶茶':'咖啡','甜品':'咖啡','烘焙':'咖啡','面包':'咖啡','冰淇淋':'咖啡','下午茶':'咖啡',
    '自助餐':'自助餐','自助':'自助餐',
    '西餐':'西餐','牛排':'西餐','意面':'西餐','披萨':'西餐','汉堡':'西餐',
  };
  const normalized = [];
  const seen = new Set();
  for (const t of (tags || [])) {
    const canon = aliasMap[t] || t;
    // 过滤非菜系类型 + 去重
    if (!NON_CUISINE.has(canon) && !seen.has(canon)) {
      seen.add(canon);
      normalized.push(canon);
    }
  }
  return normalized;
}

// 口味标签智能合并：同义取频次最高，不同标签按频次排序
function mergeTasteTags(existingTags, newTags) {
  const synonymGroups = [
    { canon: '重辣', aliases: ['重辣','特辣','爆辣','变态辣','高辣','超辣'] },
    { canon: '微辣', aliases: ['微辣','小辣','轻辣','一点点辣','稍微辣'] },
    { canon: '中辣', aliases: ['中辣','中等辣','一般辣'] },
    { canon: '偏甜', aliases: ['偏甜','甜','甜度高','爱吃甜','喜甜'] },
    { canon: '酸辣', aliases: ['酸辣','酸汤','爱吃酸','偏酸'] },
    { canon: '重口', aliases: ['重口','重口味','咸','重盐','下饭'] },
    { canon: '清淡', aliases: ['清淡','清爽','轻食','不辣','免辣'] },
    { canon: '重麻', aliases: ['重麻','麻','麻度高','爱吃麻'] },
    { canon: '鲜美', aliases: ['鲜美','鲜','原味','本味'] },
  ];
  const allFreq = {};
  // 统计频次：现有标签和新标签合并计数
  for (const t of (existingTags || [])) { allFreq[t] = (allFreq[t] || 0) + 1; }
  for (const t of (newTags || [])) { allFreq[t] = (allFreq[t] || 0) + 2; } // 新标签权重更高
  // 同义合并：每组取频次最高的表述
  const resolved = new Map();
  const ungrouped = new Set(Object.keys(allFreq));
  for (const group of synonymGroups) {
    const best = group.aliases.reduce((a, b) => (allFreq[a] || 0) >= (allFreq[b] || 0) ? a : b, group.canon);
    if (allFreq[best]) { resolved.set(group.canon, allFreq[best]); }
    for (const a of group.aliases) ungrouped.delete(a);
  }
  // 未分组的保持原样
  for (const t of ungrouped) { resolved.set(t, allFreq[t] || 0); }
  // 按频次排序取top-5
  return [...resolved.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(e => e[0]);
}

// 标签上限控制
function enforceTagLimits(preferences) {
  if (preferences.categories && preferences.categories.length > 5) {
    preferences.categories = preferences.categories.slice(0, 5);
  }
  if (preferences.tags && preferences.tags.length > 5) {
    preferences.tags = preferences.tags.slice(0, 5);
  }
  if (preferences.atmosphere && preferences.atmosphere.length > 3) {
    preferences.atmosphere = preferences.atmosphere.slice(0, 3);
  }
}

function setupProfileRoutes(app) {
  app.get('/api/profile', async (req, res) => {
    const profile = getUserProfile(req.userId);
    res.json({ success: true, data: profile });

    // 后台异步AI智能分析（不阻塞响应）
    try {
      const analyzer = require('../services/behaviorAnalyzer');
      const changes = await analyzer.analyzePreferencesWithAI(profile);
      if (changes) {
        var applied = [];
        // 只应用非 null 的推断结果（保留用户手动设置的值优先级）
        if (changes.tags && changes.tags.length) {
          profile.preferences.tags = mergeTasteTags(profile.preferences.tags || [], changes.tags);
          applied.push('tags');
        }
        if (changes.spiceLevel && !profile.preferences.spiceLevel) {
          profile.preferences.spiceLevel = changes.spiceLevel;
          applied.push('spiceLevel');
        }
        if (changes.budget && !profile.preferences.budget) {
          profile.preferences.budget = changes.budget;
          applied.push('budget');
        }
        if (changes.scene && !profile.preferences.scene) {
          profile.preferences.scene = changes.scene;
          applied.push('scene');
        }
        if (changes.atmosphere && changes.atmosphere.length) {
          profile.preferences.atmosphere = [...new Set([...profile.preferences.atmosphere, ...changes.atmosphere])];
          applied.push('atmosphere');
        }
        if (changes.cuisineType && !profile.preferences.cuisineType) {
          profile.preferences.cuisineType = changes.cuisineType;
          applied.push('cuisineType');
        }
        enforceTagLimits(profile.preferences);
        saveProfile(profile);
        refreshCache(req.userId);
        if (applied.length) {
          console.log('[AI分析] 自动填充偏好:', applied.join(', '), '置信度:', changes.confidence);
        }
      }
    } catch (e) {
      // 静默失败，不响应用户
    }
  });

  // 更新偏好（智能合并：数组字段合并+归一化，标量字段覆盖）
  app.post('/api/profile/preferences', (req, res) => {
    const profile = getUserProfile(req.userId);
    const scalarFields = ['budget','budgetExact','scene','diners','mealTime','travelWillingness',
                          'spiceLevel','serviceStyle','parking','priority','cuisineType','companion'];
    // 标量字段：直接覆盖
    for (const field of scalarFields) {
      if (req.body[field] !== undefined) profile.preferences[field] = req.body[field];
    }
    // 数组字段：智能合并（并集→归一化→上限截取）
    if (req.body.categories !== undefined) {
      const merged = [...new Set([...profile.preferences.categories, ...req.body.categories])];
      profile.preferences.categories = normalizeCuisineTags(merged);
    }
    if (req.body.tags !== undefined) {
      profile.preferences.tags = mergeTasteTags(profile.preferences.tags, req.body.tags);
    }
    if (req.body.atmosphere !== undefined) {
      profile.preferences.atmosphere = [...new Set([...profile.preferences.atmosphere, ...req.body.atmosphere])];
    }
    if (req.body.restrictions !== undefined) {
      profile.preferences.restrictions = [...new Set([...profile.preferences.restrictions, ...req.body.restrictions])];
    }
    if (req.body.favoriteFoods !== undefined) {
      profile.preferences.favoriteFoods = [...new Set([...profile.preferences.favoriteFoods, ...req.body.favoriteFoods])].slice(0, 8);
    }
    if (req.body.dislikedFoods !== undefined) {
      profile.preferences.dislikedFoods = [...new Set([...profile.preferences.dislikedFoods, ...req.body.dislikedFoods])].slice(0, 8);
    }
    if (req.body.favoriteCities !== undefined) {
      profile.preferences.favoriteCities = [...new Set([...profile.preferences.favoriteCities, ...req.body.favoriteCities])].slice(0, 10);
    }
    // 首次输入偏好：从一句话"今天想吃什么"提取关键词记录到档案
    if (req.body.initialQuery && req.body.source === 'overlay_first_input') {
      if (!profile.preferences._initialQuery) {
        profile.preferences._initialQuery = req.body.initialQuery;
        // 从关键词中提取菜系/口味类别
        const cuMap = ['火锅','川菜','粤菜','湘菜','日料','韩料','烧烤','西餐','海鲜','面馆','小吃','素食','清真','早茶','自助餐','大排档','麻辣烫','串串','烤鱼','酸菜鱼','小龙虾','咖啡','甜品','奶茶','面包','牛排','披萨','汉堡','炸鸡','卤味'];
        const matched = cuMap.filter(c => req.body.initialQuery.includes(c));
        if (matched.length) {
          profile.preferences.categories = normalizeCuisineTags([...new Set([...matched, ...profile.preferences.categories])]);
        }
      }
    }
    enforceTagLimits(profile.preferences);
    profile.questionnaireCompleted = true;
    saveProfile(profile);
    refreshCache(req.userId);
    res.json({ success: true, data: profile, message: '偏好已更新' });
  });

  // 完成增强问卷
  app.post('/api/profile/questionnaire', (req, res) => {
    const profile = getUserProfile(req.userId);
    Object.assign(profile.preferences, req.body);
    // 规范化 tags: 问卷存的是字符串（如"浓郁"），统一转数组以兼容推荐引擎
    if (typeof profile.preferences.tags === 'string') {
      profile.preferences.tags = [profile.preferences.tags];
    }
    profile.questionnaireCompleted = true;
    profile.questionnaireVersion = '2.0';
    saveProfile(profile);
    refreshCache(req.userId);
    res.json({ success: true, data: profile, message: '增强问卷已完成' });
  });

  // 自然语言口味解析（一句话了解用户，替代6题问卷）
  app.post('/api/profile/taste-parse', async (req, res) => {
    const { userMessage } = req.body;
    if (!userMessage || userMessage.trim().length < 3) {
      return res.json({ success: false, message: '请多描述一点你的口味偏好，至少3个字' });
    }
    try {
      const ai = require('../services/ai');
      const parsed = await ai.parseTasteProfile(userMessage.trim());
      const profile = getUserProfile(req.userId);
      // 智能合并解析结果到偏好（非覆盖，保留旧值）
      if (parsed.spiceLevel) profile.preferences.spiceLevel = parsed.spiceLevel;
      if (parsed.tags?.length) profile.preferences.tags = mergeTasteTags(profile.preferences.tags || [], parsed.tags);
      if (parsed.restrictions?.length) profile.preferences.restrictions = [...new Set([...profile.preferences.restrictions, ...parsed.restrictions])];
      if (parsed.priority) profile.preferences.priority = parsed.priority;
      if (parsed.cuisineType) profile.preferences.cuisineType = parsed.cuisineType;
      if (parsed.companion) profile.preferences.companion = parsed.companion;
      enforceTagLimits(profile.preferences);
      profile.questionnaireCompleted = true;
      profile.questionnaireVersion = '3.0';
      saveProfile(profile);
      refreshCache(req.userId);
      res.json({ success: true, data: { profile, parsed } });
    } catch (e) {
      console.error('[口味解析] 失败:', e.message);
      res.json({ success: false, message: '解析失败，请换个方式描述试试' });
    }
  });

  // 行为记录
  app.post('/api/profile/action', (req, res) => {
    const profile = getUserProfile(req.userId);
    const { action, foodId, foodName } = req.body;
    if (!action || !foodId) return res.json({ success: false, message: '缺少参数' });
    var entry = { id: foodId, ts: new Date().toISOString() };
    if (foodName) entry.name = foodName;
    switch (action) {
      case 'view': if (!profile.history.viewed.some(function(x){return (x.id||x)===foodId;})) profile.history.viewed.push(entry); break;
      case 'click': if (!profile.history.clicked.some(function(x){return (x.id||x)===foodId;})) profile.history.clicked.push(entry); break;
      case 'favorite':
        var favIdx = profile.history.favorited.findIndex(function(x){return (x.id||x)===foodId;});
        if (favIdx > -1) profile.history.favorited.splice(favIdx, 1);
        else profile.history.favorited.push(entry);
        break;
      default: return res.json({ success: false, message: '未知行为' });
    }
    saveProfile(profile);
    refreshCache(req.userId);
    res.json({ success: true, message: '已记录' });
  });

  // 编辑档案
  app.put('/api/profile', (req, res) => {
    const profile = getUserProfile(req.userId);
    const allowed = ['preferences', 'history'];
    for (const key of Object.keys(req.body)) {
      if (allowed.includes(key)) profile[key] = { ...profile[key], ...req.body[key] };
    }
    saveProfile(profile);
    refreshCache(req.userId);
    res.json({ success: true, data: profile });
  });

  // 删除字段
  app.delete('/api/profile/field', (req, res) => {
    const profile = getUserProfile(req.userId);
    const { field, value } = req.body;
    if (profile.preferences[field] !== undefined) {
      if (Array.isArray(profile.preferences[field])) {
        profile.preferences[field] = profile.preferences[field].filter(v => v !== value);
      } else {
        profile.preferences[field] = null;
      }
    }
    saveProfile(profile);
    refreshCache(req.userId);
    res.json({ success: true, data: profile });
  });

  // 一键重置
  app.post('/api/profile/reset', (req, res) => {
    const newProfile = createDefaultProfile(req.userId);
    saveProfile(newProfile);
    refreshCache(req.userId);
    res.json({ success: true, data: newProfile, message: '档案已重置' });
  });

  // 所有用户列表
  app.get('/api/profiles', (req, res) => {
    try {
      const files = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json'));
      const profiles = files.map(f => {
        const data = JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf-8'));
        return { userId: data.userId, updatedAt: data.updatedAt, questionnaireCompleted: data.questionnaireCompleted };
      });
      res.json({ success: true, data: profiles });
    } catch (e) { res.json({ success: true, data: [] }); }
  });

  // 行为分析指标
  app.get('/api/profile/behaviors', (req, res) => {
    try {
      const profile = getUserProfile(req.userId);
      const reservePath = require('path').join(__dirname, '..', '..', 'data', 'reservations.json');
      let reservations = [];
      try { reservations = JSON.parse(require('fs').readFileSync(reservePath, 'utf-8') || '[]'); } catch(e) {}
      reservations = reservations.filter(r => r.userId === req.userId);
      const analyzer = require('../services/behaviorAnalyzer');
      const indicators = analyzer.analyze(profile, reservations);
      res.json({ success: true, data: indicators });
    } catch (e) {
      console.error('[行为分析] 失败:', e.message);
      res.json({ success: false, message: '分析失败' });
    }
  });

  // 足迹追踪 - 获取用户打卡城市列表
  app.get('/api/profile/footprints', (req, res) => {
    try {
      const profile = getUserProfile(req.userId);
      const footprints = (profile.history && profile.history.footprints) || [];
      footprints.sort((a, b) => new Date(b.lastVisit) - new Date(a.lastVisit));
      res.json({ success: true, data: footprints });
    } catch (e) {
      res.json({ success: false, message: '获取失败' });
    }
  });

  // 足迹追踪 - 城市打卡
  app.post('/api/profile/footprint', (req, res) => {
    try {
      const { city, adcode } = req.body;
      if (!city) return res.json({ success: false, message: '缺少城市名称' });
      const profile = getUserProfile(req.userId);
      profile.history = profile.history || {};
      profile.history.footprints = profile.history.footprints || [];

      const existing = profile.history.footprints.find(f => f.city === city);
      if (existing) {
        existing.lastVisit = new Date().toISOString();
        existing.visitCount = (existing.visitCount || 1) + 1;
        if (adcode) existing.adcode = adcode;
      } else {
        profile.history.footprints.push({
          city, adcode: adcode || '',
          firstVisit: new Date().toISOString(),
          lastVisit: new Date().toISOString(),
          visitCount: 1
        });
      }

      saveProfile(profile);
      refreshCache(req.userId);
      res.json({ success: true, data: profile.history.footprints });
    } catch (e) {
      res.json({ success: false, message: '打卡失败' });
    }
  });

  // 导入外部平台数据
  app.post('/api/profile/import', (req, res) => {
    const profile = getUserProfile(req.userId);
    const { source, data } = req.body;
    if (!source || !data) return res.json({ success: false, message: '缺少参数' });
    const key = `imported_${source}`;
    if (!profile.history[key]) profile.history[key] = [];
    if (Array.isArray(data)) profile.history[key] = profile.history[key].concat(data);
    saveProfile(profile);
    refreshCache(req.userId);
    res.json({ success: true, message: `已导入${source}数据${data.length}条` });
  });

  // ========== v5.1: 成就&积分系统 ==========
  var achievement = require('../services/achievement');

  // 获取用户游戏化档案（积分、等级、成就、人格标签）
  app.get('/api/profile/gamification', (req, res) => {
    var userId = req.query.userId || req.userId || 'anonymous';
    try {
      var profile = achievement.getGamificationProfile(userId);
      res.json({ success: true, data: profile });
    } catch (e) {
      res.json({ success: false, message: e.message });
    }
  });

  // 增加积分（打卡/评价/分享等行为触发）
  app.post('/api/profile/points', (req, res) => {
    var userId = req.body.userId || req.userId || 'anonymous';
    var action = req.body.action; // checkin, review, photo, reserve, share, search
    var metadata = req.body.metadata || {};
    try {
      var result = achievement.addPoints(userId, action, metadata);
      res.json({ success: true, data: result });
    } catch (e) {
      res.json({ success: false, message: e.message });
    }
  });

  // 获取成就列表
  app.get('/api/profile/achievements', (req, res) => {
    var userId = req.query.userId || req.userId || 'anonymous';
    try {
      var achievements = achievement.getAllAchievements(userId);
      var data = achievement.loadGamification(userId);
      res.json({ success: true, data: { achievements: achievements, points: data.points || 0, level: achievement.getLevel(data.points || 0) } });
    } catch (e) {
      res.json({ success: false, message: e.message });
    }
  });
}

module.exports = { setupProfileRoutes, getUserProfile, loadProfile, saveProfile, normalizeCuisineTags, mergeTasteTags, enforceTagLimits };
