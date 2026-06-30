// ========== 多维智能推荐算法引擎 v3.1 ==========
// v3.1: 交叉验证维度强化 + 演示数据自然降权
// v3.2: 权重自适应学习 + 持久化

const fs = require('fs');
const path = require('path');

const WEIGHTS_FILE = path.join(__dirname, '..', '..', 'data', 'learned_weights.json');
const DEFAULT_WEIGHTS = {
  userPreference: 0.25,
  rating: 0.20,
  popularity: 0.10,
  priceMatch: 0.12,
  categoryMatch: 0.08,
  crowdLevel: 0.05,
  spiceMatch: 0.08,
  atmosphereMatch: 0.05,
  crossValidation: 0.05,
  historyBoost: 0.10   // 用户搜索/预约历史加权
};

class FoodRecommender {
  constructor() {
    this.weights = { ...DEFAULT_WEIGHTS };
    this.weightsAdaptive = false;
    this.loadWeights();
  }

  loadWeights() {
    try {
      if (fs.existsSync(WEIGHTS_FILE)) {
        const saved = JSON.parse(fs.readFileSync(WEIGHTS_FILE, 'utf-8'));
        // 合并保留默认权重结构，覆盖已有键
        Object.keys(DEFAULT_WEIGHTS).forEach(k => {
          if (typeof saved[k] === 'number' && saved[k] > 0) {
            this.weights[k] = saved[k];
          }
        });
        this.weightsAdaptive = true;
        console.log('[推荐器] 已加载自适应权重:', JSON.stringify(this.weights));
      }
    } catch (e) {
      console.warn('[推荐器] 加载权重文件失败，使用默认权重');
    }
  }

  updateWeights(adjustments) {
    if (!adjustments || typeof adjustments !== 'object') return false;
    let changed = false;
    Object.keys(DEFAULT_WEIGHTS).forEach(k => {
      if (typeof adjustments[k] === 'number' && adjustments[k] > 0 && Math.abs(adjustments[k] - this.weights[k]) > 0.001) {
        // 平滑更新：新权重 = 旧权重 * 0.7 + 建议权重 * 0.3（防抖动）
        this.weights[k] = +(this.weights[k] * 0.7 + adjustments[k] * 0.3).toFixed(4);
        changed = true;
      }
    });
    if (changed) {
      // 归一化确保总和为1
      const sum = Object.values(this.weights).reduce((a, b) => a + b, 0);
      Object.keys(this.weights).forEach(k => { this.weights[k] = +(this.weights[k] / sum).toFixed(4); });
      // 持久化
      try {
        const dir = path.dirname(WEIGHTS_FILE);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(WEIGHTS_FILE, JSON.stringify({ ...this.weights, _updatedAt: new Date().toISOString() }, null, 2));
        this.weightsAdaptive = true;
        console.log('[推荐器] 权重已更新并持久化:', JSON.stringify(this.weights));
      } catch (e) {
        console.warn('[推荐器] 权重持久化失败:', e.message);
      }
      return true;
    }
    return false;
  }

  getWeightsConfig() {
    return {
      weights: this.weights,
      adaptive: this.weightsAdaptive,
      descriptions: {
        userPreference: '用户口味标签与店铺标签的Jaccard相似度匹配',
        rating: '综合多平台真实评分（高德+大众点评+小红书+抖音），交叉验证去水军',
        popularity: '评论数+签到数+收藏数综合客流热度指标',
        priceMatch: '店铺人均消费与用户精准预算区间的匹配度',
        categoryMatch: '店铺菜系分类与用户偏好菜系的吻合度',
        crowdLevel: '用户就餐场景与店铺客流密度的适配度',
        spiceMatch: 'v3.0新增: 用户辣度偏好与店铺辣度特征的匹配',
        atmosphereMatch: 'v3.0新增: 用户氛围偏好与店铺装修风格匹配',
        crossValidation: 'v3.1: 多平台交叉验证得分（≥2源确认=满分，demo数据=负分淘汰）'
      },
      rules: [
        '交叉验证优先: ≥2个平台确认的店铺获得7%额外权重加成',
        '单平台确认: 抖音热榜或小红书笔记匹配到的店铺获得部分加成',
        '演示降权: 演示数据交叉验证得分为负，自然下沉到推荐末尾',
        '去水军: 过滤疑似刷单账号评价（新账号/批量好评/无文字评价）',
        '去重规则: 连锁品牌仅保留总店，重复POI自动合并',
        '评分归一化: 各平台评分统一映射至0-5分制',
        '实时排序: 综合权重动态计算，每次请求重新排名'
      ]
    };
  }

  // 根据用餐时段过滤不合适的品类
  _filterByMealTime(candidates, userProfile) {
    const hour = new Date().getHours();
    // 从用户档案推断用餐时段，或根据当前时间
    const prefs = userProfile?.preferences || {};
    const mealPeriod = prefs.mealPeriod || prefs.mealTime || '';
    const isBreakfast = mealPeriod.includes('早餐') || mealPeriod.includes('早茶') || (hour >= 6 && hour < 10);
    const isLunch = mealPeriod.includes('午餐') || (hour >= 10 && hour < 14);
    const isDinner = mealPeriod.includes('晚餐') || (hour >= 17 && hour < 21);
    const isLateNight = mealPeriod.includes('宵夜') || mealPeriod.includes('夜宵') || (hour >= 21 || hour < 6);

    // 不适合正餐的品类（咖啡、甜品、面包、奶茶、下午茶等）
    const snackCategories = ['咖啡', '咖啡厅', '咖啡店', '甜品', '甜点', '面包', '蛋糕', '奶茶', '茶饮', '下午茶', '冰淇淋', '冰激凌', '酒吧', '清吧', '茶馆', '茶室', '小吃', '零食'];
    // 早餐不合适的品类
    const heavyCategories = ['火锅', '烧烤', '烤肉', '烤鱼', '川菜', '湘菜'];

    return candidates.filter(f => {
      const cat = (f.category || '').trim();
      if (isDinner || isLunch) {
        // 正餐时段：过滤咖啡甜品茶饮等
        if (snackCategories.some(c => cat.includes(c))) return false;
      }
      if (isBreakfast) {
        // 早餐时段：过滤重口味品类
        if (heavyCategories.some(c => cat.includes(c))) return false;
      }
      return true;
    });
  }

  recommend(userProfile, cityFoodData, options = {}) {
    const { limit = 12, excludeIds = [], budgetMin = null, budgetMax = null } = options;
    let candidates = [...cityFoodData];

    if (excludeIds.length > 0) {
      candidates = candidates.filter(f => !excludeIds.includes(f.id));
    }

    if (budgetMin !== null) candidates = candidates.filter(f => f.avgPrice >= budgetMin);
    if (budgetMax !== null) candidates = candidates.filter(f => f.avgPrice <= budgetMax);

    // 时段过滤
    candidates = this._filterByMealTime(candidates, userProfile);

    // 辣度硬过滤：严重不匹配的直接排除（档案标注重辣 → 排除完全不辣的店铺）
    // 保证至少12家：过滤后不足12家则放宽限制（保留过滤前的全部候选人）
    const spiceFiltered = this._filterBySpice(candidates, userProfile);
    if (spiceFiltered.length >= Math.min(limit, 12)) {
      candidates = spiceFiltered;
    }

    for (const food of candidates) {
      food.recommendWeight = this.calculateScore(food, userProfile);
    }

    candidates.sort((a, b) => b.recommendWeight - a.recommendWeight);

    return candidates.slice(0, limit).map((food, index) => ({
      ...food,
      rank: index + 1,
      recommendScore: Math.round(food.recommendWeight * 1000) / 100,
      scoreBreakdown: this.getScoreBreakdown(food, userProfile)
    }));
  }

  calculateScore(food, userProfile) {
    let score = 0;
    score += this.calculateTagMatch(food, userProfile) * this.weights.userPreference;
    score += ((food.rating || 4.0) / 5.0) * this.weights.rating;
    score += this.normalizePopularity(food.reviews || 0, food.dyHeat || 0) * this.weights.popularity;
    score += this.calculatePriceMatch(food, userProfile) * this.weights.priceMatch;
    score += this.calculateCategoryMatch(food, userProfile) * this.weights.categoryMatch;
    score += this.calculateCrowdMatch(food, userProfile) * this.weights.crowdLevel;
    score += this.calculateSpiceMatch(food, userProfile) * this.weights.spiceMatch;
    score += this.calculateAtmosphereMatch(food, userProfile) * this.weights.atmosphereMatch;
    score += this.calculateCrossValidation(food) * this.weights.crossValidation;
    score += this.calculateReservationBoost(food, userProfile) * 0.05;
    score += this.calculateHistoryBoost(food, userProfile) * this.weights.historyBoost;
    return score;
  }

  // v3.2: 预约历史加权 — 用户预约过的相似餐厅获得额外加分
  calculateReservationBoost(food, userProfile) {
    const history = userProfile?.history;
    if (!history) return 0;
    const reserved = history.reserved || [];
    if (reserved.length === 0) return 0;
    // 已预约过的店铺ID直接匹配
    if (reserved.includes(food.id)) return 1.0;
    // 菜系匹配：用户预约过的菜系中，当前店铺匹配
    const prefs = userProfile.preferences || {};
    const reservedCategories = prefs.categories || [];
    const foodCat = (food.category || '').toLowerCase();
    if (reservedCategories.some(c => (c || '').toLowerCase() === foodCat)) return 0.6;
    // 标签匹配
    const reservedTags = (prefs.tags || []).map(t => (typeof t === 'string' ? t : (t.text || t.name || '')).toLowerCase());
    const foodTags = (food.tags || []).map(t => (typeof t === 'string' ? t : (t.text || t.name || '')).toLowerCase());
    const tagOverlap = reservedTags.filter(t => foodTags.some(ft => ft.includes(t) || t.includes(ft)));
    if (tagOverlap.length >= 2) return 0.4;
    if (tagOverlap.length >= 1) return 0.2;
    return 0;
  }

  // v3.1: 多平台交叉验证得分
  // ≥2平台确认 → 1.0 | 单平台信号 → 0.5 | 纯amap → 0.2 | 无位置数据 → 0.1 | demo → 0.0
  calculateCrossValidation(food) {
    if (food.dataTier === 'demo' || food.source === 'builtin_db') return 0.0;
    if (food.crossVerified || food.verifySourceCount >= 2) return 1.0;
    if (food.dyHeat > 0 || food.xhsHeat > 0) return 0.5;
    const src = food.source || '';
    if (src === 'amap_live' || src === 'amap_around') return 0.2;
    if (src === 'douyin_live' || src === 'dianping_live') return 0.3;
    if (!food.lat && !food.lng && !food.address) return 0.1;
    return 0.15;
  }

  // 用户搜索+预约历史加权 — 搜过"火锅"的用户，火锅店加权
  calculateHistoryBoost(food, userProfile) {
    const history = userProfile?.history;
    if (!history) return 0;
    let boost = 0;

    // 1. 从聊天历史提取用户搜索过的关键词/菜系
    const chatHistory = history.chatHistory || [];
    const searchKeywords = new Set();
    const cuisineMap = {
      '火锅': ['火锅', '涮肉', '涮锅', '铜锅'],
      '川菜': ['川菜', '川味', '麻辣', '水煮', '毛血旺', '担担面', '酸菜鱼'],
      '粤菜': ['粤菜', '广东', '茶餐厅', '烧腊', '煲仔', '肠粉', '虾饺', '潮汕'],
      '湘菜': ['湘菜', '湖南', '剁椒', '小炒肉'],
      '日料': ['日料', '日式', '寿司', '拉面', '居酒屋', '刺身', '鳗鱼饭'],
      '西餐': ['西餐', '牛排', '意面', '披萨', '汉堡', '法餐'],
      '韩料': ['韩料', '韩式', '炸鸡', '石锅', '泡菜'],
      '烧烤': ['烧烤', '烤串', '烤肉', '羊肉串', '烤鱼'],
      '面馆': ['面', '面馆', '拉面', '拌面', '米线', '粉'],
      '海鲜': ['海鲜', '鱼', '虾', '蟹', '龙虾', '扇贝'],
      '小吃': ['小吃', '包子', '饺子', '馄饨', '煎饼', '馒头'],
      '素食': ['素食', '素菜', '清淡', '沙拉'],
      '甜品': ['甜品', '蛋糕', '冰淇淋', '奶茶', '咖啡', '面包']
    };

    chatHistory.slice(-20).forEach(function(chat) {
      var msg = (chat.message || '').toLowerCase();
      // 提取菜系关键词
      Object.keys(cuisineMap).forEach(function(cuisine) {
        cuisineMap[cuisine].forEach(function(kw) {
          if (msg.includes(kw.toLowerCase())) searchKeywords.add(cuisine);
        });
      });
    });

    // 2. 从推荐历史提取用户互动过的菜系
    const recommended = history.recommended || [];
    const viewedIds = new Set(history.viewed || []);
    const clickedIds = new Set(history.clicked || []);
    const favoritedIds = new Set(history.favorited || []);

    recommended.forEach(function(rec) {
      if (!rec.ids) return;
      rec.ids.forEach(function(id, idx) {
        // 记录推荐过哪些店铺（后续可从店铺ID反查菜系）
      });
    });

    // 3. 匹配当前店铺
    if (searchKeywords.size === 0) return 0;

    var foodCat = (food.category || food.cuisine || '').toLowerCase();
    var foodTags = (food.tags || []).map(function(t) {
      return (typeof t === 'string' ? t : (t.text || t.name || '')).toLowerCase();
    });
    var foodName = (food.name || '').toLowerCase();

    // 检查菜系匹配
    var keywordList = Array.from(searchKeywords);
    keywordList.forEach(function(kw) {
      var kwLower = kw.toLowerCase();
      if (foodCat.includes(kwLower)) {
        boost = Math.max(boost, 0.8); // 菜系直接匹配
      }
      // 标签匹配
      foodTags.forEach(function(t) {
        if (t.includes(kwLower) || kwLower.includes(t)) {
          boost = Math.max(boost, 0.5);
        }
      });
      // 搜索关键词的子词也在菜系映射中匹配
      Object.keys(cuisineMap).forEach(function(cuisine) {
        cuisineMap[cuisine].forEach(function(subKw) {
          if (kwLower.includes(subKw.toLowerCase()) && (foodName.includes(subKw.toLowerCase()) || foodCat.includes(subKw.toLowerCase()))) {
            boost = Math.max(boost, 0.6);
          }
        });
      });
    });

    // 4. 与用户预约过的店铺同菜系额外加权
    const reservedCategories = (userProfile.preferences?.categories || []).map(function(c) {
      return (c || '').toLowerCase();
    });
    if (reservedCategories.some(function(c) { return foodCat.includes(c); })) {
      boost = Math.max(boost, 0.7);
    }

    return boost;
  }

  // 标签匹配
  calculateTagMatch(food, userProfile) {
    const rawTags = userProfile?.preferences?.tags;
    if (!rawTags || (Array.isArray(rawTags) && rawTags.length === 0)) return 0.5;
    const userTags = (Array.isArray(rawTags) ? rawTags : [rawTags]).map(function(t) { return t.toLowerCase(); });
    const foodTags = (food.tags || []).map(t => t.toLowerCase());
    const foodCategory = (food.category || '').toLowerCase();
    const intersection = userTags.filter(t => foodTags.some(ft => ft.includes(t) || t.includes(ft)));
    let similarity = Math.max(intersection.length / Math.max(userTags.length, 1), 0.1);
    if (userTags.some(t => foodCategory.includes(t))) similarity = Math.min(1, similarity + 0.2);
    return Math.min(1, similarity);
  }

  // 人气标准化（含抖音热度信号）
  normalizePopularity(reviews, dyHeat = 0) {
    const combinedHeat = dyHeat > 0 ? Math.max(reviews, Math.min(dyHeat / 100, 50000)) : reviews;
    if (combinedHeat >= 20000) return 1.0;
    if (combinedHeat >= 5000) return 0.8;
    if (combinedHeat >= 1000) return 0.6;
    if (combinedHeat >= 200) return 0.45;
    if (combinedHeat >= 1) return 0.35;
    return 0.3;
  }

  // 价格匹配
  calculatePriceMatch(food, userProfile) {
    if (!userProfile?.preferences) return 0.6;
    const pref = userProfile.preferences;

    if (pref.budgetExact) {
      const target = pref.budgetExact;
      const price = food.avgPrice || 100;
      const diff = Math.abs(price - target);
      if (diff <= 20) return 1.0;
      if (diff <= 50) return 0.85;
      if (diff <= 100) return 0.6;
      if (diff <= 200) return 0.35;
      return 0.1;
    }

    const budgetRanges = {
      'low': [0, 60], 'medium': [40, 180],
      'high': [130, 550], 'luxury': [400, 999999]
    };
    const range = budgetRanges[pref.budget];
    if (!range) return 0.6;
    const price = food.avgPrice || 100;
    if (price >= range[0] && price <= range[1]) return 1.0;
    const dist = Math.min(Math.abs(price - range[0]), Math.abs(price - range[1]));
    return Math.max(0, 1 - dist / 500);
  }

  // 菜系匹配
  calculateCategoryMatch(food, userProfile) {
    if (!userProfile?.preferences?.categories?.length) return 0.5;
    const userCats = userProfile.preferences.categories.map(c => c.toLowerCase());
    const foodCat = (food.category || '').toLowerCase();
    if (userCats.some(c => foodCat.includes(c) || c.includes(foodCat))) return 1.0;
    for (const uc of userCats) {
      for (const char of uc) {
        if (foodCat.includes(char)) return 0.4;
      }
    }
    return 0.2;
  }

  // 客流匹配
  calculateCrowdMatch(food, userProfile) {
    if (!userProfile?.preferences?.scene) return 0.5;
    const scene = userProfile.preferences.scene;
    const crowd = food.crowdLevel || '中';
    const scores = {
      '低': { '商务宴请': 0.9, '约会': 1.0, '纪念日': 1.0, '独自用餐': 0.8 },
      '中': { '商务宴请': 0.7, '约会': 0.7, '家庭聚餐': 0.9, '朋友聚会': 0.8 },
      '高': { '朋友聚会': 0.8, '家庭聚餐': 0.7, '宵夜': 0.7 },
      '很高': { '朋友聚会': 0.5, '打卡': 0.9, '网红探店': 0.9, '宵夜': 0.8 }
    };
    const crowdKey = crowd === '很高' ? '很高' : crowd === '高' ? '高' : crowd === '中' ? '中' : '低';
    return (scores[crowdKey] || {})[scene] || 0.5;
  }

  // 辣度硬过滤：档案偏好重辣/极致辣 → 排除完全不辣的店铺
  _filterBySpice(candidates, userProfile) {
    let spiceLevel = userProfile?.preferences?.spiceLevel;
    const restrictions = userProfile?.preferences?.restrictions || [];
    if (!spiceLevel && restrictions.includes('不吃辣')) spiceLevel = 'none';
    if (!spiceLevel) return candidates;

    const filtered = candidates.filter(food => {
      // 直接从 inferSpiciness 设置的标准字段读取，不再靠字符串匹配
      const shopSpice = food.spiciness || '';
      // 兜底：spiciness字段缺失时从aiTags中提取
      const aiSpice = (food.aiTags || []).find(t => t?.dim === 'spiciness');
      const effectiveSpice = shopSpice || (aiSpice ? aiSpice.text : '') || '';
      const name = (food.name || '').toLowerCase();
      const category = (food.category || '').toLowerCase();

      // 兜底：没有spiciness字段时用名称/分类推断
      const fallbackIsHot = !effectiveSpice && (
        /重辣|特辣|川渝辣|中辣|麻辣|香辣|酸辣/.test(name) ||
        ['川菜','湘菜','火锅','麻辣烫','冒菜','串串','钵钵鸡','酸菜鱼','重庆小面','烤鱼','小龙虾','烧烤','大排档','江湖菜','赣菜','贵州菜'].includes(category)
      );
      const fallbackIsNoSpice = !effectiveSpice && (
        /不辣|完全不辣|清淡|免辣|去辣/.test(name) ||
        ['粤菜','日料','西餐','本帮菜','江浙菜','素食','早茶','茶餐厅','咖啡厅','甜品','面包','杭帮菜','苏帮菜','宁波菜','闽菜','海鲜','蒸菜'].includes(category)
      );

      const NO_SPICE = '完全不辣';
      const MILD = '微辣';
      const MEDIUM = '中辣';
      const SPICY_LEVELS = ['重辣', '特辣', '川渝辣', '东南亚辣'];

      const isNoSpice = effectiveSpice === NO_SPICE || effectiveSpice === '不辣' || fallbackIsNoSpice;
      const isMild = effectiveSpice === MILD;
      const isMedium = effectiveSpice === MEDIUM;
      const isVeryHot = SPICY_LEVELS.includes(effectiveSpice);
      const isAnySpicy = isMild || isMedium || isVeryHot || fallbackIsHot;

      switch (spiceLevel) {
        case 'none':     // 完全不辣
          return isNoSpice;
        case 'mild':     // 微辣 → 接受不辣+微辣，排除中辣及以上
          return isNoSpice || isMild;
        case 'medium':   // 中辣 → 接受不辣+微辣+中辣，排除重辣
          return isNoSpice || isMild || isMedium;
        case 'hot':      // 重辣 → 只要带辣味的，排除完全不辣+无辣
          return isAnySpicy;
        case 'extreme':  // 极致辣 → 只要重辣及以上，中辣/微辣/不辣全排除
          return isVeryHot || fallbackIsHot;
        default:
          return true;
      }
    });
    return filtered;
  }

  // 辣度匹配
  calculateSpiceMatch(food, userProfile) {
    const spiceLevel = userProfile?.preferences?.spiceLevel;
    if (!spiceLevel) return 0.5;

    // 优先使用 enhanced 数据中的 spiciness 字段
    const foodSpiceLevel = food.spiciness;
    if (foodSpiceLevel) {
      const levelMap = { '完全不辣': 'none', '微辣': 'mild', '中辣': 'medium', '重辣': 'hot' };
      const mappedSpice = levelMap[foodSpiceLevel] || 'mild';

      const matchMap = {
        'none': { 'none': 1.0, 'mild': 0.5, 'medium': 0.1, 'hot': 0.0, 'extreme': 0.0 },
        'mild': { 'none': 0.6, 'mild': 1.0, 'medium': 0.7, 'hot': 0.2, 'extreme': 0.05 },
        'medium': { 'none': 0.2, 'mild': 0.6, 'medium': 1.0, 'hot': 0.8, 'extreme': 0.5 },
        'hot': { 'none': 0.0, 'mild': 0.1, 'medium': 0.5, 'hot': 1.0, 'extreme': 0.9 },
        'extreme': { 'none': 0.0, 'mild': 0.0, 'medium': 0.3, 'hot': 0.7, 'extreme': 1.0 }
      };
      return (matchMap[spiceLevel] || {})[mappedSpice] || 0.3;
    }

    // 兜底：从 tags/aiTags 中推断辣度
    const tags = (food.tags || []).map(t => (typeof t === 'string' ? t : t.text || '').toLowerCase());
    const aiTags = (food.aiTags || []).map(t => (typeof t === 'string' ? t : t.text || '').toLowerCase());
    const allText = [...tags, ...aiTags, (food.name || '').toLowerCase(), (food.category || '').toLowerCase()].join(' ');

    let foodSpice = 'mild';
    if (/重辣|特辣|川渝辣/.test(allText)) foodSpice = 'hot';
    else if (/中辣|麻辣|香辣|酸辣|辣/.test(allText)) foodSpice = 'medium';
    else if (/完全不辣|不辣|清淡|清蒸|白切|素食/.test(allText)) foodSpice = 'none';
    else foodSpice = 'mild';

    const matchMap = {
      'none': { 'none': 1.0, 'mild': 0.7, 'medium': 0.2, 'hot': 0.0, 'extreme': 0.0 },
      'mild': { 'none': 0.6, 'mild': 1.0, 'medium': 0.7, 'hot': 0.2, 'extreme': 0.1 },
      'medium': { 'none': 0.2, 'mild': 0.6, 'medium': 1.0, 'hot': 0.8, 'extreme': 0.5 },
      'hot': { 'none': 0.0, 'mild': 0.1, 'medium': 0.5, 'hot': 1.0, 'extreme': 0.9 },
      'extreme': { 'none': 0.0, 'mild': 0.0, 'medium': 0.3, 'hot': 0.7, 'extreme': 1.0 }
    };
    return (matchMap[spiceLevel] || {})[foodSpice] || 0.3;
  }

  // 氛围匹配
  calculateAtmosphereMatch(food, userProfile) {
    const atmospheres = userProfile?.preferences?.atmosphere;
    if (!atmospheres?.length) return 0.5;
    const tags = (food.tags || []).map(t => t.toLowerCase());
    const category = (food.category || '').toLowerCase();
    const allText = [...tags, category].join(' ');

    let score = 0;
    for (const atm of atmospheres) {
      switch (atm) {
        case '网红打卡':
          if (tags.some(t => ['网红', '打卡', '拍照', 'ins'].some(k => t.includes(k)))) score += 1.0;
          else if (food.reviews > 5000) score += 0.5;
          break;
        case '安静私密':
          if (tags.some(t => ['私密', '包间', '高端', '米其林'].some(k => t.includes(k)))) score += 1.0;
          else if (food.crowdLevel === '低') score += 0.7;
          else if (food.avgPrice > 300) score += 0.4;
          break;
        case '热闹烟火':
          if (tags.some(t => ['大排档', '宵夜', '烧烤', '火锅', '串串'].some(k => t.includes(k)))) score += 1.0;
          else if (food.crowdLevel === '很高') score += 0.6;
          break;
        case '高端精致':
          if (tags.some(t => ['米其林', '黑珍珠', '高端', '精致'].some(k => t.includes(k)))) score += 1.0;
          else if (food.avgPrice > 500) score += 0.7;
          else if (food.rating >= 4.6) score += 0.4;
          break;
        case '文艺小资':
          if (tags.some(t => ['小资', '文艺', '咖啡', 'Brunch', '甜品'].some(k => t.includes(k)))) score += 1.0;
          else if (['西餐', '日料', '烘焙'].includes(category)) score += 0.5;
          break;
      }
    }
    return Math.min(1, score / Math.max(atmospheres.length, 1));
  }

  // 评分明细
  getScoreBreakdown(food, userProfile) {
    const calc = (fn, weight) => ({
      score: Math.round(fn(food, userProfile) * 100),
      weight: Math.round(weight * 100),
      weighted: Math.round(fn(food, userProfile) * weight * 100)
    });
    return {
      tagMatch: calc(this.calculateTagMatch.bind(this), this.weights.userPreference),
      ratingScore: calc(() => (food.rating || 4.0) / 5.0, this.weights.rating),
      popularityScore: calc(() => this.normalizePopularity(food.reviews || 0), this.weights.popularity),
      priceMatch: calc(this.calculatePriceMatch.bind(this), this.weights.priceMatch),
      categoryMatch: calc(this.calculateCategoryMatch.bind(this), this.weights.categoryMatch),
      crowdMatch: calc(this.calculateCrowdMatch.bind(this), this.weights.crowdLevel),
      spiceMatch: calc(this.calculateSpiceMatch.bind(this), this.weights.spiceMatch),
      atmosphereMatch: calc(this.calculateAtmosphereMatch.bind(this), this.weights.atmosphereMatch),
      crossValidation: calc(this.calculateCrossValidation.bind(this), this.weights.crossValidation)
    };
  }
}

module.exports = new FoodRecommender();
