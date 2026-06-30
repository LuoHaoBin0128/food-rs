// ========== 用户行为分析服务 ==========
// 12个行为指标，全部来源于搜索/预约/收藏/浏览

function extractIds(arr) {
  if (!arr || !arr.length) return [];
  return arr.map(function(x) { return typeof x === 'string' ? x : x.id; }).filter(Boolean);
}

// 1. 搜索偏好菜系 - chatHistory keywords 词频 Top3
function searchCuisines(profile) {
  var chatHistory = (profile.history && profile.history.chatHistory) || [];
  var freq = {};
  chatHistory.forEach(function(h) {
    (h.keywords || []).forEach(function(kw) {
      freq[kw] = (freq[kw] || 0) + 1;
    });
  });
  var sorted = Object.entries(freq).sort(function(a, b) { return b[1] - a[1]; });
  return sorted.slice(0, 3).map(function(x) { return x[0]; });
}

// 2. 搜索活跃时段
function searchTimeSlot(profile) {
  var chatHistory = (profile.history && profile.history.chatHistory) || [];
  var slots = { '凌晨(0-6点)':0, '上午(6-12点)':0, '下午(12-18点)':0, '晚间(18-24点)':0 };
  chatHistory.forEach(function(h) {
    if (!h.timestamp) return;
    var hour = new Date(h.timestamp).getHours();
    if (hour < 6) slots['凌晨(0-6点)']++;
    else if (hour < 12) slots['上午(6-12点)']++;
    else if (hour < 18) slots['下午(12-18点)']++;
    else slots['晚间(18-24点)']++;
  });
  var max = 0, maxSlot = null;
  for (var k in slots) { if (slots[k] > max) { max = slots[k]; maxSlot = k; } }
  return max > 0 ? maxSlot : null;
}

// 3. 搜索频率（最近30天，次/周）
function searchFrequency(profile) {
  var chatHistory = (profile.history && profile.history.chatHistory) || [];
  var now = Date.now();
  var recent = chatHistory.filter(function(h) {
    return h.timestamp && (now - new Date(h.timestamp).getTime()) < 30*24*3600*1000;
  });
  return recent.length > 0 ? +(recent.length / 4.3).toFixed(1) : 0;
}

// 4. 预约菜系偏好
function reserveCuisines(reservations) {
  var freq = {};
  reservations.forEach(function(r) {
    var cat = r.shopData && r.shopData.category;
    if (cat) freq[cat] = (freq[cat] || 0) + 1;
  });
  var sorted = Object.entries(freq).sort(function(a, b) { return b[1] - a[1]; });
  return sorted.slice(0, 3).map(function(x) { return x[0]; });
}

// 5. 平均预约预算
function averageBudget(reservations) {
  var prices = reservations.map(function(r) {
    return r.shopData && r.shopData.avgPrice;
  }).filter(function(p) { return p != null && p > 0; });
  if (!prices.length) return null;
  var sum = prices.reduce(function(a, b) { return a + b; }, 0);
  return Math.round(sum / prices.length);
}

// 6. 常用餐人数
function partySize(reservations) {
  if (!reservations.length) return null;
  var freq = {};
  reservations.forEach(function(r) {
    var g = r.guests || 1;
    freq[g] = (freq[g] || 0) + 1;
  });
  var max = 0, maxSize = null;
  for (var k in freq) { if (freq[k] > max) { max = freq[k]; maxSize = parseInt(k); } }
  return max > 0 ? { size: maxSize, ratio: Math.round(max / reservations.length * 100) } : null;
}

// 7. 预约时间偏好（周末/工作日）
function reserveDayPattern(reservations) {
  if (!reservations.length) return null;
  var weekday = 0, weekend = 0;
  reservations.forEach(function(r) {
    var d = r.date || r.createdAt;
    if (!d) return;
    var day = new Date(d).getDay();
    if (day === 0 || day === 6) weekend++;
    else weekday++;
  });
  var total = weekday + weekend;
  if (!total) return null;
  if (weekend > weekday) return { pattern: '周末居多', weekendRatio: Math.round(weekend/total*100) };
  if (weekday > weekend) return { pattern: '工作日居多', weekdayRatio: Math.round(weekday/total*100) };
  return { pattern: '均衡分布', ratio: 50 };
}

// 8. 收藏店铺数
function favoriteCount(profile) {
  return extractIds(profile.history && profile.history.favorited).length;
}

// 9. 浏览深度
function browseDepth(profile) {
  return extractIds(profile.history && profile.history.viewed).length;
}

// 10. 行为活跃度（综合评分）
function activityScore(profile, reservations) {
  var chatCount = (profile.history && profile.history.chatHistory || []).length;
  var viewCount = extractIds(profile.history && profile.history.viewed).length;
  var clickCount = extractIds(profile.history && profile.history.clicked).length;
  var favCount = extractIds(profile.history && profile.history.favorited).length;
  var reserveCount = reservations.length;
  var total = chatCount*2 + viewCount*1 + clickCount*2 + favCount*3 + reserveCount*5;
  if (total >= 50) return { level: '高活跃度', score: total };
  if (total >= 15) return { level: '中等活跃', score: total };
  if (total > 0) return { level: '轻度使用', score: total };
  return { level: '新用户', score: 0 };
}

// 11. 搜索-预约一致度
function searchReserveAlign(profile, reservations) {
  var chatHistory = (profile.history && profile.history.chatHistory) || [];
  var searchKeywords = [];
  chatHistory.forEach(function(h) { searchKeywords = searchKeywords.concat(h.keywords || []); });
  var reserveCats = [];
  reservations.forEach(function(r) {
    var cat = r.shopData && r.shopData.category;
    if (cat) reserveCats.push(cat);
    (r.shopData && r.shopData.tags || []).forEach(function(t) {
      reserveCats.push(typeof t === 'string' ? t : (t.text || t.name || ''));
    });
  });
  if (!searchKeywords.length || !reserveCats.length) return null;
  var searchSet = {};
  searchKeywords.forEach(function(k) { searchSet[k] = true; });
  var overlap = 0;
  reserveCats.forEach(function(c) { if (searchSet[c]) overlap++; });
  var ratio = overlap / Math.max(searchKeywords.length, reserveCats.length);
  if (ratio >= 0.3) return { level: '高度一致', ratio: Math.round(ratio*100) };
  if (ratio >= 0.1) return { level: '部分一致', ratio: Math.round(ratio*100) };
  return { level: '探索型', ratio: Math.round(ratio*100) };
}

// 12. 近期活跃趋势
function recentTrend(profile, reservations) {
  var now = Date.now();
  var week1 = 0, week2 = 0;
  var ms7 = 7*24*3600*1000, ms14 = 14*24*3600*1000;
  (profile.history && profile.history.chatHistory || []).forEach(function(h) {
    if (!h.timestamp) return;
    var t = new Date(h.timestamp).getTime();
    if (now - t < ms7) week1++;
    else if (now - t < ms14) week2++;
  });
  ['viewed','clicked','favorited'].forEach(function(key) {
    (profile.history && profile.history[key] || []).forEach(function(x) {
      var ts = typeof x === 'string' ? null : x.ts;
      if (!ts) return;
      var t = new Date(ts).getTime();
      if (now - t < ms7) week1++;
      else if (now - t < ms14) week2++;
    });
  });
  reservations.forEach(function(r) {
    var t = new Date(r.createdAt).getTime();
    if (now - t < ms7) week1++;
    else if (now - t < ms14) week2++;
  });
  if (week1 + week2 === 0) return null;
  if (week2 === 0) return { direction: '新用户', change: 0 };
  var change = Math.round((week1 - week2) / week2 * 100);
  if (change > 20) return { direction: '↑ 增长', change: change };
  if (change < -20) return { direction: '↓ 下降', change: Math.abs(change) };
  return { direction: '→ 持平', change: 0 };
}

function analyze(profile, reservations) {
  return [
    { key: 'searchCuisines', label: '搜索偏好菜系', source: '搜索', icon: '🔍', value: searchCuisines(profile), format: 'list' },
    { key: 'searchTimeSlot', label: '搜索活跃时段', source: '搜索', icon: '⏰', value: searchTimeSlot(profile), format: 'text' },
    { key: 'searchFrequency', label: '搜索频率', source: '搜索', icon: '📈', value: searchFrequency(profile), format: 'freq' },
    { key: 'reserveCuisines', label: '预约菜系偏好', source: '预约', icon: '📅', value: reserveCuisines(reservations), format: 'list' },
    { key: 'avgBudget', label: '平均预约预算', source: '预约', icon: '💰', value: averageBudget(reservations), format: 'price' },
    { key: 'partySize', label: '常用餐人数', source: '预约', icon: '👥', value: partySize(reservations), format: 'party' },
    { key: 'reserveDayPattern', label: '预约时间偏好', source: '预约', icon: '📊', value: reserveDayPattern(reservations), format: 'pattern' },
    { key: 'favoriteCount', label: '收藏店铺数', source: '收藏', icon: '❤️', value: favoriteCount(profile), format: 'count' },
    { key: 'browseDepth', label: '浏览深度', source: '浏览', icon: '👁️', value: browseDepth(profile), format: 'count' },
    { key: 'activityScore', label: '行为活跃度', source: '综合', icon: '⚡', value: activityScore(profile, reservations), format: 'level' },
    { key: 'searchReserveAlign', label: '搜索-预约一致度', source: '综合', icon: '🎯', value: searchReserveAlign(profile, reservations), format: 'align' },
    { key: 'recentTrend', label: '近期活跃趋势', source: '综合', icon: '📉', value: recentTrend(profile, reservations), format: 'trend' }
  ];
}

// ========== AI 智能偏好分析 ==========
// 收集用户全部行为数据，调用 DeepSeek 推断口味标签、辣度、预算、场景、氛围
// 在 profile 加载时自动触发，有冷却机制避免频繁调用

function _countDataPoints(profile) {
  var chatHistory = (profile.history && profile.history.chatHistory) || [];
  var viewed = (profile.history && profile.history.viewed) || [];
  var favorited = (profile.history && profile.history.favorited) || [];
  return chatHistory.length + viewed.length + favorited.length;
}

function _shouldAnalyze(profile) {
  var meta = profile._aiAnalysis || {};
  var totalData = _countDataPoints(profile);
  // 至少需要3条行为数据才开始分析
  if (totalData < 3) return false;
  // 数据量没变化，不重复分析
  if (meta.lastDataCount === totalData) return false;
  // 冷却时间：至少间隔30分钟
  if (meta.lastAnalyzedAt) {
    var elapsed = Date.now() - new Date(meta.lastAnalyzedAt).getTime();
    if (elapsed < 30 * 60 * 1000) return false;
  }
  return true;
}

async function analyzePreferencesWithAI(profile) {
  if (!_shouldAnalyze(profile)) return null;

  var chatHistory = (profile.history && profile.history.chatHistory) || [];
  var viewed = (profile.history && profile.history.viewed) || [];
  var favorited = (profile.history && profile.history.favorited) || [];
  var existingPrefs = profile.preferences || {};

  // 收集搜索关键词
  var allKeywords = [];
  chatHistory.slice(-30).forEach(function(h) {
    allKeywords = allKeywords.concat(h.keywords || []);
  });
  // 收集最近消息原文（截取前100字）
  var recentMessages = chatHistory.slice(-10).map(function(h) {
    return (h.message || '').substring(0, 100);
  }).filter(Boolean);

  // 收集收藏店铺的品类/标签
  var favCategories = [];
  favorited.slice(-20).forEach(function(f) {
    if (f.category) favCategories.push(f.category);
    if (f.name) favCategories.push(f.name);
    (f.tags || []).forEach(function(t) { favCategories.push(typeof t === 'string' ? t : (t.text || t.name || '')); });
  });

  // 收集浏览店铺的品类
  var viewCategories = [];
  viewed.slice(-20).forEach(function(v) {
    if (v.category) viewCategories.push(v.category);
    if (v.name) viewCategories.push(v.name);
  });

  // 已有偏好作为上下文
  var existingSummary = [];
  if (existingPrefs.categories && existingPrefs.categories.length) existingSummary.push('已有菜系: ' + existingPrefs.categories.join(', '));
  if (existingPrefs.tags && existingPrefs.tags.length) existingSummary.push('已有口味: ' + existingPrefs.tags.join(', '));
  if (existingPrefs.spiceLevel) existingSummary.push('已有辣度: ' + existingPrefs.spiceLevel);
  if (existingPrefs.budget) existingSummary.push('已有预算: ' + existingPrefs.budget);

  var prompt = [
    '你是一个美食偏好分析专家。根据以下用户行为数据，推断用户的口味偏好。',
    '',
    '=== 搜索关键词（最近30次） ===',
    allKeywords.length ? allKeywords.join(', ') : '(无)',
    '',
    '=== 最近搜索原文 ===',
    recentMessages.length ? recentMessages.join(' | ') : '(无)',
    '',
    '=== 收藏店铺品类/名称 ===',
    favCategories.length ? favCategories.slice(0, 30).join(', ') : '(无)',
    '',
    '=== 浏览店铺品类/名称 ===',
    viewCategories.length ? viewCategories.slice(0, 30).join(', ') : '(无)',
    '',
    '=== 现有偏好 ===',
    existingSummary.length ? existingSummary.join('; ') : '(尚无偏好)',
    '',
    '请分析并返回JSON（只返回JSON，不要其他文字）：',
    '{',
    '  "tags": ["口味标签1", "口味标签2", ...],    // 从以下选择：重辣/中辣/微辣/偏甜/酸辣/重口/清淡/重麻/鲜美/浓郁/香辣/麻辣/酱香/蒜香/孜然/咖喱/奶香/烟熏',
    '  "spiceLevel": "none/mild/medium/hot/extreme",',
    '  "budget": "low/medium/high/luxury",           // low=人均<50, medium=50-100, high=100-200, luxury=200+',
    '  "scene": "一人食/朋友聚餐/约会/家庭聚餐/商务宴请/随便吃点",',
    '  "atmosphere": ["网红打卡", "安静私密", "热闹烟火", "高端精致", "文艺小资"],  // 最多2个',
    '  "cuisineType": "川菜/粤菜/湘菜/日料/韩料/京菜/本帮菜/江浙菜/鲁菜/闽菜/徽菜/西北菜/东北菜/新疆菜/云南菜/东南亚菜/西餐/素食/清真/创意融合/无所谓",',
    '  "confidence": 0.8                            // 0-1，表示对分析结果的信心',
    '}',
    '',
    '规则：',
    '1. 如果数据不足以推断某项，填 null（tags/spiceLevel/budget/scene/atmosphere/cuisineType 都可为 null）',
    '2. 只推断有明确信号的项目，宁缺毋滥',
    '3. 如果用户多次搜索/收藏同一类店铺，confidence 应较高',
    '4. cuisineType 选最频繁出现的一个，如果分散则填"无所谓"'
  ].join('\n');

  try {
    var ai = require('./ai');
    var result = await ai.callWithJSON(prompt, { temperature: 0.3, maxTokens: 800 });
    if (!result || typeof result !== 'object') return null;

    // 验证结果字段
    var validSpice = ['none', 'mild', 'medium', 'hot', 'extreme'];
    var validBudget = ['low', 'medium', 'high', 'luxury'];
    var validScene = ['一人食', '朋友聚餐', '约会', '家庭聚餐', '商务宴请', '随便吃点'];
    var validAtmo = ['网红打卡', '安静私密', '热闹烟火', '高端精致', '文艺小资'];
    var validCuisine = ['川菜','粤菜','湘菜','日料','韩料','京菜','本帮菜','江浙菜','鲁菜','闽菜','徽菜','西北菜','东北菜','新疆菜','云南菜','东南亚菜','西餐','素食','清真','创意融合','无所谓'];

    var changes = {};

    if (result.spiceLevel && validSpice.includes(result.spiceLevel)) {
      changes.spiceLevel = result.spiceLevel;
    }
    if (result.budget && validBudget.includes(result.budget)) {
      changes.budget = result.budget;
    }
    if (result.scene && validScene.includes(result.scene)) {
      changes.scene = result.scene;
    }
    if (result.cuisineType && validCuisine.includes(result.cuisineType) && result.cuisineType !== '无所谓') {
      changes.cuisineType = result.cuisineType;
    }
    if (result.tags && Array.isArray(result.tags) && result.tags.length) {
      var validTags = ['重辣','中辣','微辣','偏甜','酸辣','重口','清淡','重麻','鲜美','浓郁','香辣','麻辣','酱香','蒜香','孜然','咖喱','奶香','烟熏'];
      changes.tags = result.tags.filter(function(t) { return validTags.includes(t); }).slice(0, 5);
    }
    if (result.atmosphere && Array.isArray(result.atmosphere) && result.atmosphere.length) {
      changes.atmosphere = result.atmosphere.filter(function(a) { return validAtmo.includes(a); }).slice(0, 3);
    }
    changes.confidence = typeof result.confidence === 'number' ? result.confidence : 0.5;

    // 更新分析元数据
    profile._aiAnalysis = {
      lastAnalyzedAt: new Date().toISOString(),
      lastDataCount: _countDataPoints(profile),
      confidence: changes.confidence
    };

    return changes;
  } catch (e) {
    console.error('[AI偏好分析] 失败:', e.message);
    return null;
  }
}

module.exports = { analyze, analyzePreferencesWithAI };
