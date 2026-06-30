// ========== 味来时光 v5.1 — 成就 & 积分系统 ==========
// 徽章 · 等级 · 积分 · 美食人格

var fs = require('fs');
var path = require('path');

var DATA_DIR = path.join(__dirname, '..', '..', 'data', 'users');

// ===== 成就定义 =====
var ACHIEVEMENTS = [
  { id: 'checkin_10', name: '美食新星', desc: '打卡10家餐厅', emoji: '⭐', category: 'checkin', target: 10 },
  { id: 'checkin_50', name: '资深吃货', desc: '打卡50家餐厅', emoji: '🌟', category: 'checkin', target: 50 },
  { id: 'checkin_100', name: '美食猎人', desc: '打卡100家餐厅', emoji: '🏆', category: 'checkin', target: 100 },
  { id: 'cuisine_5', name: '美食探险家', desc: '尝试5种以上菜系', emoji: '🗺️', category: 'cuisine', target: 5 },
  { id: 'cuisine_10', name: '环球美食家', desc: '尝试10种以上菜系', emoji: '🌍', category: 'cuisine', target: 10 },
  { id: 'review_10', name: '美食评论家', desc: '写10条评价', emoji: '✍️', category: 'review', target: 10 },
  { id: 'review_30', name: '专业食评人', desc: '写30条评价', emoji: '📝', category: 'review', target: 30 },
  { id: 'late_night', name: '深夜食客', desc: '凌晨0-5点搜索美食', emoji: '🌙', category: 'special', target: 1 },
  { id: 'city_20', name: '城市美食通', desc: '同一城市打卡20家', emoji: '🏙️', category: 'special', target: 20 },
  { id: 'spicy_master', name: '辣味勇士', desc: '搜索5次以上辣味美食', emoji: '🌶️', category: 'special', target: 5 },
  { id: 'reserve_5', name: '行动派', desc: '预约/导航5次', emoji: '📅', category: 'reserve', target: 5 },
  { id: 'share_5', name: '美食传播者', desc: '分享5次', emoji: '📤', category: 'share', target: 5 }
];

// ===== 等级定义 =====
var LEVELS = [
  { name: '美食新手', emoji: '🌱', minPoints: 0 },
  { name: '吃货达人', emoji: '🍜', minPoints: 100 },
  { name: '美食家', emoji: '🥘', minPoints: 500 },
  { name: '味觉大师', emoji: '👨‍🍳', minPoints: 1000 },
  { name: '美食传奇', emoji: '👑', minPoints: 5000 }
];

// ===== 积分规则 =====
var POINT_RULES = {
  checkin: 10,
  review: 20,
  photo: 15,
  reserve: 5,
  share: 5,
  search: 1
};

// ===== 美食人格标签 =====
function getPersonalityTags(stats) {
  var tags = [];
  if (!stats) return tags;

  var totalCheckins = stats.totalCheckins || 0;
  var cuisineCounts = stats.cuisineCounts || {};
  var searchHistory = stats.searchHistory || [];

  // 按菜系统计
  var topCuisine = '';
  var topCount = 0;
  for (var c in cuisineCounts) {
    if (cuisineCounts[c] > topCount) { topCount = cuisineCounts[c]; topCuisine = c; }
  }

  if (topCuisine === '火锅' && topCount >= 3) tags.push({ type: 'hotpot-hunter', label: '火锅猎手', emoji: '🫕' });
  if (topCuisine === '甜品' && topCount >= 3) tags.push({ type: 'dessert-lover', label: '甜点控', emoji: '🍰' });
  if (topCuisine === '日料' && topCount >= 3) tags.push({ type: 'japanese-expert', label: '日料达人', emoji: '🍣' });
  if (topCuisine === '川菜' && topCount >= 3) tags.push({ type: 'spice-king', label: '辣味之王', emoji: '🌶️' });

  var uniqueCuisines = Object.keys(cuisineCounts).length;
  if (uniqueCuisines >= 7) tags.push({ type: 'explorer', label: '美食探险家', emoji: '🧭' });

  if (totalCheckins >= 50) tags.push({ type: 'veteran', label: '资深老饕', emoji: '🍷' });

  return tags;
}

// ===== 加载用户游戏化数据 =====
function loadGamification(userId) {
  var filePath = path.join(DATA_DIR, userId + '_game.json');
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (e) {
    return { points: 0, achievements: {}, stats: { totalCheckins: 0, totalReviews: 0, cuisineCounts: {}, searchHistory: [], cityCheckins: {} } };
  }
}

// ===== 保存游戏化数据 =====
function saveGamification(userId, data) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    var filePath = path.join(DATA_DIR, userId + '_game.json');
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e) {
    console.error('[成就] 保存失败:', e.message);
  }
}

// ===== 增加积分 =====
function addPoints(userId, action, metadata) {
  var points = POINT_RULES[action] || 0;
  if (!points) return { points: 0 };

  var data = loadGamification(userId);
  data.points = (data.points || 0) + points;

  // 更新统计
  if (!data.stats) data.stats = { totalCheckins: 0, totalReviews: 0, cuisineCounts: {}, searchHistory: [], cityCheckins: {} };
  if (action === 'checkin') {
    data.stats.totalCheckins = (data.stats.totalCheckins || 0) + 1;
    if (metadata && metadata.cuisine) {
      data.stats.cuisineCounts = data.stats.cuisineCounts || {};
      data.stats.cuisineCounts[metadata.cuisine] = (data.stats.cuisineCounts[metadata.cuisine] || 0) + 1;
    }
    if (metadata && metadata.city) {
      data.stats.cityCheckins = data.stats.cityCheckins || {};
      data.stats.cityCheckins[metadata.city] = (data.stats.cityCheckins[metadata.city] || 0) + 1;
    }
  }
  if (action === 'review') data.stats.totalReviews = (data.stats.totalReviews || 0) + 1;
  if (action === 'search' && metadata && metadata.keyword) {
    data.stats.searchHistory = data.stats.searchHistory || [];
    data.stats.searchHistory.push({ keyword: metadata.keyword, time: Date.now() });
    if (data.stats.searchHistory.length > 50) data.stats.searchHistory = data.stats.searchHistory.slice(-50);
  }

  // 检查新成就
  var newAchievements = checkAchievements(data);
  saveGamification(userId, data);

  return { points: points, totalPoints: data.points, newAchievements: newAchievements, level: getLevel(data.points) };
}

// ===== 检查成就 =====
function checkAchievements(data) {
  var unlocked = [];
  var stats = data.stats;
  if (!data.achievements) data.achievements = {};

  var checks = {
    checkin_10: stats.totalCheckins >= 10,
    checkin_50: stats.totalCheckins >= 50,
    checkin_100: stats.totalCheckins >= 100,
    cuisine_5: Object.keys(stats.cuisineCounts || {}).length >= 5,
    cuisine_10: Object.keys(stats.cuisineCounts || {}).length >= 10,
    review_10: stats.totalReviews >= 10,
    review_30: stats.totalReviews >= 30,
    spicy_master: (stats.searchHistory || []).filter(function(h) { return /辣|麻辣|火锅/.test(h.keyword); }).length >= 5
  };

  for (var id in checks) {
    if (checks[id] && !data.achievements[id]) {
      data.achievements[id] = { unlockedAt: Date.now() };
      var ach = ACHIEVEMENTS.find(function(a) { return a.id === id; });
      if (ach) unlocked.push(ach);
    }
  }

  return unlocked;
}

// ===== 获取等级 =====
function getLevel(points) {
  var level = LEVELS[0];
  for (var i = LEVELS.length - 1; i >= 0; i--) {
    if (points >= LEVELS[i].minPoints) { level = LEVELS[i]; break; }
  }
  var nextLevel = LEVELS[LEVELS.indexOf(level) + 1] || level;
  return {
    current: level,
    next: nextLevel,
    progress: nextLevel.minPoints > level.minPoints ? Math.round((points - level.minPoints) / (nextLevel.minPoints - level.minPoints) * 100) : 100,
    points: points
  };
}

// ===== 获取所有成就列表（含进度） =====
function getAllAchievements(userId) {
  var data = loadGamification(userId);
  var stats = data.stats || {};
  var achievements = data.achievements || {};

  return ACHIEVEMENTS.map(function(a) {
    var unlocked = !!achievements[a.id];
    var current = 0;
    if (a.id.startsWith('checkin_')) current = stats.totalCheckins || 0;
    else if (a.id.startsWith('cuisine_')) current = Object.keys(stats.cuisineCounts || {}).length;
    else if (a.id.startsWith('review_')) current = stats.totalReviews || 0;
    else if (a.id === 'spicy_master') current = (stats.searchHistory || []).filter(function(h) { return /辣|麻辣|火锅/.test(h.keyword); }).length;

    return {
      id: a.id,
      name: a.name,
      desc: a.desc,
      emoji: a.emoji,
      category: a.category,
      unlocked: unlocked,
      current: current,
      target: a.target,
      progress: Math.min(Math.round(current / a.target * 100), 100)
    };
  });
}

// ===== 获取用户完整游戏化档案 =====
function getGamificationProfile(userId) {
  var data = loadGamification(userId);
  var level = getLevel(data.points || 0);
  var achievements = getAllAchievements(userId);
  var personalityTags = getPersonalityTags(data.stats);

  return {
    points: data.points || 0,
    level: level,
    achievements: achievements,
    personalityTags: personalityTags,
    stats: data.stats || {},
    unlockedCount: achievements.filter(function(a) { return a.unlocked; }).length,
    totalAchievements: ACHIEVEMENTS.length
  };
}

module.exports = {
  ACHIEVEMENTS, LEVELS, POINT_RULES,
  loadGamification, saveGamification,
  addPoints, getLevel, checkAchievements,
  getAllAchievements, getGamificationProfile,
  getPersonalityTags
};
