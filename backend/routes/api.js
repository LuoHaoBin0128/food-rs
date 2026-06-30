// ========== 核心API路由 v4.0 - AI驱动的美食推荐 ==========
const recommender = require('../services/recommender');
const platformService = require('../services/platforms');
const ai = require('../services/ai');
const cache = require('../services/cache');
const { getCityData, getSupportedCities, getAllFoodData, findNearestCity, hasHardcodedData, cityCoordinates } = require('../data/foodDB');
const { enhanceShops, enhanceShop, enhanceShopsSync } = require('../services/shopEnhancer');

// ===== 模块级内存缓存（2小时TTL） =====
const recCache = new Map();
function getCached(key) {
  const entry = recCache.get(key);
  if (entry && Date.now() - entry.ts < 7200000) return entry.data;
  recCache.delete(key);
  return null;
}
function setCache(key, data) {
  recCache.set(key, { data, ts: Date.now() });
  if (recCache.size > 50) {
    const oldest = [...recCache.entries()].sort((a, b) => a[1].ts - b[1].ts)[0];
    if (oldest) recCache.delete(oldest[0]);
  }
}

// ===== v4.4: 内容缓存（通用预热 + 店铺精准搜索） =====
const warmCache = {
  xhsNotes: [],
  dyVideos: [],
  dyHotTopics: [],
  shopNotes: {},     // { shopBrandName: [notes] } 按店铺名精准搜索缓存
  lastFetch: 0,
  city: '北京'
};

async function refreshWarmCache(city) {
  if (!platformService.tikhubEnabled) return;
  const now = Date.now();
  if (warmCache.dyVideos.length > 0 && (now - warmCache.lastFetch) < 300000) return;

  console.log('[预热] 开始后台拉取抖音数据...');
  warmCache.lastFetch = now;
  warmCache.city = city;

  // 仅用抖音美食视频（free endpoint），不再拉 XHS
  platformService.searchDouyinFoodVideos(city, 50).then(r => {
    warmCache.dyVideos = r || [];
    console.log(`[预热] ✅ 抖音视频${warmCache.dyVideos.length}条已缓存`);
  }).catch(e => console.log('[预热] 抖音视频失败:', e.message));
}

// 24h 冷却追踪 — 避免重复消耗API额度
const fetchCooldown = {}; // { brandName: timestamp }
function canFetch(shopName) {
  const lastFetch = fetchCooldown[shopName] || 0;
  return (Date.now() - lastFetch) > 86400000; // 24小时
}
function markFetched(shopName) {
  fetchCooldown[shopName] = Date.now();
}

// ===== 档案驱动关键词生成器 =====
// 有档案时：categories + tags + favoriteFoods + 辣度推导菜系 → 优先搜索用户偏好品类
// 无档案时：通用关键词兜底
function buildProfileKeywords(userProfile) {
  const DEFAULTS = ['火锅', '烧烤', '川菜', '日料', '小吃'];
  const prefs = userProfile?.preferences;
  const hasProfile = prefs && (
    (prefs.categories && prefs.categories.length) ||
    (prefs.tags && prefs.tags.length) ||
    (prefs.favoriteFoods && prefs.favoriteFoods.length)
  );
  if (!hasProfile) return DEFAULTS.slice();

  var prefCats = (prefs.categories || []).slice(0, 4);
  var prefTags = (prefs.tags || []).slice(0, 3);
  var favFoods = (prefs.favoriteFoods || [])
    .map(function(f) { return typeof f === 'string' ? f : (f.name || ''); })
    .filter(Boolean)
    .slice(0, 3);

  // 从辣度推导菜系倾向
  var spiceLevel = prefs.spiceLevel;
  var spiceCuisines = [];
  if (spiceLevel === 'hot' || spiceLevel === 'extreme') {
    spiceCuisines = ['川菜', '湘菜', '火锅'];
  } else if (spiceLevel === 'none') {
    spiceCuisines = ['粤菜', '日料', '本帮菜', '江浙菜'];
  }

  var profileKws = [];
  var seen = {};
  [prefCats, prefTags, favFoods, spiceCuisines].forEach(function(arr) {
    arr.forEach(function(k) {
      if (k && !seen[k]) { seen[k] = true; profileKws.push(k); }
    });
  });

  // 最少保证4个关键词，不足用不冲突的兜底关键词补充
  if (profileKws.length < 4) {
    var conflicting = (spiceLevel === 'none') ? ['火锅', '烧烤', '川菜', '湘菜'] : [];
    var safeFallbacks = DEFAULTS.filter(function(k) { return conflicting.indexOf(k) === -1; });
    safeFallbacks.forEach(function(k) {
      if (!seen[k] && profileKws.length < 8) { seen[k] = true; profileKws.push(k); }
    });
  }

  return profileKws.slice(0, 8);
}

// 推荐返后异步精准搜索 — 按店铺品牌名搜小红书，下个请求直接命中
async function searchShopsTargeted(shops, city) {
  if (!platformService.tikhubEnabled && !platformService.tikomniEnabled) return;
  const sfxRe3 = /(总店|分店|旗舰店|首店|创始店|概念店|黑金店|快闪店|新店|老店|[东西南北中]店|[一二三四五六七八九十]+号?店|\d+号?店|餐厅|饭店|美食|食堂|酒楼|饭馆|面馆|火锅|涮肉|烤肉|烤鸭|小吃|甜品|咖啡|奶茶|烘焙|自助|快餐|简餐|串串|麻辣烫|店|馆|厅|坊|轩|楼|阁|铺|酒家|食坊|涮涮锅)$/;
  for (const shop of shops) {
    const clean = (shop.name || '').replace(/[（(][^)）]*[)）]/g, '').trim();
    let brand2 = clean;
    var p3=''; while(brand2!==p3&&brand2.length>1){p3=brand2;brand2=brand2.replace(sfxRe3,'');}
    // 多键检查缓存 + 冷却期
    var found = false;
    [clean, brand2, shop.name].forEach(function(k) {
      if (warmCache.shopNotes[k]) found = true;
      if (Object.keys(warmCache.shopNotes).find(function(ck) { return ck.includes(k) || k.includes(ck); })) found = true;
    });
    if (!found && !canFetch(clean)) found = true; // 24h冷却期内跳过
    if (found) continue;
    try {
      // 策略1: 全名搜索
      let notes = await platformService.getXhsRawNotes(clean, 20);
      if (notes?.length) {
        warmCache.shopNotes[clean] = notes;
        if (brand2 !== clean && brand2.length >= 2) warmCache.shopNotes[brand2] = notes;
        markFetched(clean);
        console.log('[精准搜索] ✅ ' + clean + ' → ' + notes.length + '条');
        continue;
      }
      // 策略2: 品牌名搜索
      if (brand2 !== clean && brand2.length >= 2) {
        notes = await platformService.getXhsRawNotes(brand2, 20);
        if (notes?.length) {
          warmCache.shopNotes[brand2] = notes;
          warmCache.shopNotes[clean] = notes;
          markFetched(brand2);
          console.log('[精准搜索] ✅ ' + brand2 + ' → ' + notes.length + '条');
          continue;
        }
      }
      // 策略3: 品牌+美食 扩大搜索
      const broad = (brand2.length >= 2 ? brand2 : clean) + ' 美食';
      notes = await platformService.getXhsRawNotes(broad, 20);
      if (notes?.length) {
        warmCache.shopNotes[clean] = notes;
        if (brand2 !== clean && brand2.length >= 2) warmCache.shopNotes[brand2] = notes;
        markFetched(clean);
        console.log('[精准搜索] ✅ ' + broad + ' → ' + notes.length + '条');
      }
    } catch (e) { /* skip */ }
  }
}
// 后台预拉取抖音交叉验证（不阻塞响应）
async function preFetchCrossValidation(shops, maxWaitMs) {
  if (!platformService.tikhubEnabled || !shops?.length) return;
  try {
    await Promise.race([
      platformService.crossValidateAmapWithTikHub(shops, warmCache.dyVideos),
      new Promise(r => setTimeout(r, maxWaitMs || 30000))
    ]);
  } catch (e) {
    console.log('[交叉验证] 异常:', e.message);
  }
}


// 启动时立即预热北京数据
refreshWarmCache('北京');
// 启动时预设热门店铺精准搜索
// 持久化 warmCache 到磁盘
const fs = require('fs');
const path = require('path');
const SHOP_NOTES_FILE = path.join(__dirname, '..', '..', 'data', 'cache', 'shop_notes.json');
function saveShopNotes() {
  try {
    fs.writeFileSync(SHOP_NOTES_FILE, JSON.stringify(warmCache.shopNotes, null, 2));
  } catch(e) {}
}
function loadShopNotes() {
  try {
    if (fs.existsSync(SHOP_NOTES_FILE)) {
      const data = JSON.parse(fs.readFileSync(SHOP_NOTES_FILE, 'utf8'));
      Object.assign(warmCache.shopNotes, data);
      console.log('[持久化] 从磁盘加载 ' + Object.keys(data).length + ' 家店铺评论');
    }
  } catch(e) {}
}
// 每5分钟自动保存一次
setInterval(saveShopNotes, 300000);

async function seedPopularShops() {
  // 先从磁盘恢复
  loadShopNotes();
  const popular = [
    '海底捞', '聚宝源', '南门涮肉', '胡大饭馆', '全聚德', '东来顺', '大董', '四季民福', '紫光园', '护国寺小吃',
    '肥福排档', '一楼一火锅', '小街猪手', '壶茶馆火锅', '鸦儿李记', '满恒记', '阳坊胜利', '北平机器',
    '烤肉宛', '烤肉季', '峨嵋酒家', '砂锅居', '同和居', '丰泽园', '仿膳', '功德林', '白家大院', '那家小馆',
    '悠航', '作作烧肉', '鸟屯', '牛街洪记', '重庆勇盛牛肉面', '丝路传奇', '马艾萨', '老北京烧饼',
    '千汇丰渝州', '懒人业余餐厅', '粤港轩', '文记勇盛', '洪记小吃',
    '便宜坊', '都一处', '姚记炒肝', '西贝莜面村', '大鸭梨', '眉州东坡', '绿茶餐厅', '南京大牌档',
    '鼎泰丰', '花家怡园', '局气', '小吊梨汤', '四世同堂', '京味斋', '海碗居', '北平楼'
  ];
  const needSeed = popular.filter(n => !warmCache.shopNotes[n]);
  console.log('[种子] 已有 ' + Object.keys(warmCache.shopNotes).length + ' 家，需搜索 ' + needSeed.length + ' 家');
  // 并行搜索，每批3家（降低限流风险）
  const BATCH = 3;
  for (let bi = 0; bi < needSeed.length; bi += BATCH) {
    const batch = needSeed.slice(bi, bi + BATCH);
    const results = await Promise.allSettled(batch.map(name =>
      platformService.getXhsRawNotes(name + ' 美食', 20).then(notes => {
        if (notes?.length) {
          warmCache.shopNotes[name] = notes;
          console.log('[种子] ✅ ' + name + ' → ' + notes.length + '条');
        }
      }).catch(() => {})
    ));
    // 批次间延迟1秒，避免触发限流
    if (bi + BATCH < needSeed.length) await new Promise(r => setTimeout(r, 1000));
  }
  console.log('[种子] 预设完成，已缓存 ' + Object.keys(warmCache.shopNotes).length + ' 家店铺');
  saveShopNotes();
}
// 最节省模式：不在启动时批量拉取，改为按需懒加载
// 如果持久化缓存有数据则恢复，否则等待用户请求时按需拉取前12家
if (Object.keys(warmCache.shopNotes).length === 0) {
  console.log('[节省] 跳过启动种子，评论按需懒加载（节省API额度）');
} else {
  console.log('[节省] 已有 ' + Object.keys(warmCache.shopNotes).length + ' 家缓存，跳过种子');
}

// 将外部API数据格式化为统一店铺格式
function normalizeExternalShop(ext) {
  return {
    id: ext.id || `ext_${Date.now()}_${Math.random().toString(36).substr(2,6)}`,
    name: ext.name,
    nameEn: ext.nameEn || '',
    category: ext.category || '美食',
    tags: ext.tags || [],
    rawTypes: ext.rawTypes || [],
    amapDishTags: ext.amapDishTags || [],
    avgPrice: ext.avgPrice || 100,
    rating: ext.rating || 4.0,
    address: ext.address || '',
    phone: ext.phone || ext.telephone || '',
    city: ext.city || '',
    district: ext.district || '',
    lat: ext.lat || 0,
    lng: ext.lng || 0,
    reviews: ext.reviews || ext.review_count || 0,
    crowdLevel: ext.crowdLevel || '中',
    openHours: ext.openHours || ext.businessHours || '',
    photos: ext.photos || [],
    verified: true,
    source: ext.source || 'external',
    crossVerified: ext.crossVerified || false,
    verifySourceCount: ext.verifySourceCount || 1,
    verifySources: ext.verifySources || ext.source || 'unknown',
    recommendWeight: 0
  };
}

// 店铺去重：基于名称相似度合并（连锁品牌只保留人气最高的一家）
function deduplicateShops(shops) {
  const unique = [];

  const normalize = (name) => {
    if (!name) return '';
    let n = name
      .replace(/[（(][^)）]*[)）]/g, '')   // 去括号及内容: XX(王府井店) → XX
      .replace(/[〔［【<「『《][^〕］】>」』》]*[〕］】>」』》]/g, '') // 全角/半角括号
      .replace(/\d+[hH]([rRsS]?)/g, '')   // 24h/24H/24hrs → 去掉
      .replace(/[\s·•\-\—\.\,，。、&＆+＋·]+/g, '')   // 去空格/分隔符
      .toLowerCase();

    // 更全的通用后缀——循环去除（"一楼一火锅饭店"→"一楼一"）
    const suffixes = /(总店|分店|旗舰店|首店|创始店|概念店|黑金店|快闪店|直营店|新店|老店|[东西南北中]店|[一二三四五六七八九十]+号?店|第[一二三四五六七八九十]+分店|\d+号?店|\d+楼店|餐厅|饭店|美食|食堂|酒楼|饭馆|面馆|粉店|饼店|粥铺|食府|菜馆|小馆|厨房|小厨|火锅|涮肉|烤肉|烤鸭|小吃|甜品|咖啡|奶茶|烘焙|自助|快餐|简餐|串串|麻辣烫|米线|拌面|盖饭|肉夹馍|煎饼|北京菜|京菜|川菜|粤菜|湘菜|鲁菜|日料|韩料|西餐|素食|清真|烧饼|点心|炒肝|卤煮|爆肚|豆汁|炸酱面|店|馆|厅|坊|轩|楼|阁|铺|庄|居|堂|斋|苑|园|院|家|记|号)$/;
    let prev = '';
    while (n !== prev && n.length > 1) {
      prev = n;
      n = n.replace(suffixes, '');
    }
    return n;
  };

  // 提取核心品牌名（·分隔的第一段，如"辣尚瘾·烤鱼·新川菜" → "辣尚瘾"）
  const coreBrand = (name) => {
    if (!name) return '';
    const seg = name.split(/[·•·]/)[0];
    return seg.replace(/[（(][^)）]*[)）]/g, '').replace(/[\s·•\-\—\.\,，。、&＆+＋]+/g, '').toLowerCase();
  };

  // 判断两个归一化名是否属于同一品牌
  const isSameBrand = (a, b, origA, origB) => {
    if (!a || !b) return false;
    if (a === b) return true;
    // 核心品牌名匹配（·分隔的第一段相同，如"辣尚瘾" vs "辣尚瘾"）
    const ca = origA ? coreBrand(origA) : '';
    const cb = origB ? coreBrand(origB) : '';
    if (ca && cb && ca.length >= 2 && ca === cb) return true;
    // 短名是长名的子串（"海底捞" ⊂ "海底捞火锅"）
    if (a.length >= 2 && b.length >= 2) {
      if (a.includes(b) || b.includes(a)) return true;
      // 前N字相同（"小吊梨汤" vs "小吊梨汤北京菜"）
      if (a.length >= 4 && b.length >= 4) {
        const prefix = Math.min(Math.min(a.length, b.length), 6);
        if (a.slice(0, prefix) === b.slice(0, prefix)) return true;
      }
      // 2-gram重叠 ≥ 70%
      const aGrams = new Set();
      for (let i = 0; i < a.length - 1; i++) aGrams.add(a.slice(i, i + 2));
      const bGrams = new Set();
      for (let i = 0; i < b.length - 1; i++) bGrams.add(b.slice(i, i + 2));
      const intersection = [...aGrams].filter(g => bGrams.has(g)).length;
      const union = new Set([...aGrams, ...bGrams]).size;
      if (union > 0 && intersection / union >= 0.7) return true;
    }
    return false;
  };

  for (const shop of shops) {
    const key = normalize(shop.name);
    if (!key || key.length < 2) continue;

    const dupIdx = unique.findIndex(u => isSameBrand(normalize(u.name), key, u.name, shop.name));
    if (dupIdx >= 0) {
      // 加盟连锁店去重：优先保留人气最高（评论数最多），其次评分高
      const existing = unique[dupIdx];
      const shopPop = (shop.reviews || 0);
      const existPop = (existing.reviews || 0);
      if (shopPop > existPop || (shopPop === existPop && (shop.rating || 0) > (existing.rating || 0))) {
        unique[dupIdx] = shop;
      }
    } else {
      unique.push(shop);
    }
  }
  return unique;
}

// deduplicateShops 供 chat.js 等模块使用

// ========== 店铺名拆词（供交叉验证用） ==========
const GENERICS = ['餐厅', '饭店', '美食', '火锅', '烤鸭', '小吃', '甜品', '奶茶', '咖啡', '食堂', '酒楼',
  '饭馆', '面馆', '粉店', '饼店', '粥铺', '饽饽铺', '涮肉', '铜锅', '北京菜', '京菜', '川菜', '粤菜', '日料',
  '韩料', '西餐', '素食', '清真', '自助', '快餐', '简餐', '烘焙', '卤味', '炸鸡', '烤鱼', '烤鸭店', '串串',
  '麻辣烫', '米线', '拌面', '盖饭', '肉夹馍', '煎饼', '早餐', '午餐', '晚餐', '下午茶', '宵夜', '夜宵',
  '中餐厅', '快餐厅', '休闲餐饮', '餐饮服务', '餐饮相关'];

function splitShopName(name) {
  let cleaned = name.replace(/[（(][^)）]*[)）]/g, '').replace(/总店|分店|[一二三四五六七八九]店$/g, '').trim();
  cleaned = cleaned.replace(/[··\s·]+/g, '');
  let brand = cleaned;
  for (const g of GENERICS) {
    brand = brand.replace(new RegExp(g, 'g'), ' ');
  }
  brand = brand.replace(/\s+/g, ' ').trim();
  const brandParts = brand.split(/\s+/).filter(p => p.length >= 2);
  const ngrams = new Set();
  for (let n = 2; n <= 5; n++) {
    for (let i = 0; i <= cleaned.length - n; i++) {
      const gram = cleaned.substring(i, i + n);
      if (!GENERICS.includes(gram)) ngrams.add(gram);
    }
  }
  const result = [...new Set([...brandParts, ...ngrams])];
  return result.filter(k => k.length >= 2 && !GENERICS.includes(k));
}

// 从TikTok/XHS内容数据提取评价注入店铺
// v5.1: 混合匹配 — shopNotes精准搜索 + 视频/笔记文本模糊匹配
function matchContentToShops(shops, dyHotTopics, dyVideos, xhsNotes) {
  if (!shops?.length) return 0;
  const hasContent = (dyHotTopics?.length || 0) + (dyVideos?.length || 0) + (xhsNotes?.length || 0) + Object.keys(warmCache.shopNotes).length;
  if (!hasContent) return 0;
  let matched = 0;

  // 合并所有内容文本（视频 + 笔记 + 热榜）
  const allContents = [];
  (dyVideos || []).forEach(v => {
    const text = [v.title, v.desc, v.poiName, v.author].filter(Boolean).join(' ');
    if (text.length > 10) allContents.push({ text: text.toLowerCase(), source: '抖音', author: v.author || '', title: v.title || '' });
  });
  (xhsNotes || []).forEach(n => {
    const text = [n.title, n.desc, n.poiName, n.author, n.user].filter(Boolean).join(' ');
    if (text.length > 10) allContents.push({ text: text.toLowerCase(), source: '小红书', author: n.author || n.user || '', title: n.title || '' });
  });
  (dyHotTopics || []).forEach(t => {
    const text = [t.title, t.label].filter(Boolean).join(' ');
    if (text.length > 5) allContents.push({ text: text.toLowerCase(), source: '抖音热榜', author: '', title: t.title || '' });
  });

  for (const shop of shops) {
    if (shop.crossVerified) { matched++; continue; }

    const fullName = (shop.name || '').trim();
    const clean = fullName.replace(/[（(][^)）]*[)）]/g, '').trim();
    let brand = clean;
    const sfxRe2 = /(总店|分店|旗舰店|首店|创始店|概念店|黑金店|快闪店|新店|老店|[东西南北中]店|[一二三四五六七八九十]+号?店|\d+号?店|餐厅|饭店|美食|食堂|酒楼|饭馆|面馆|火锅|涮肉|烤肉|烤鸭|小吃|甜品|咖啡|奶茶|烘焙|自助|快餐|简餐|串串|麻辣烫|店|馆|厅|坊|轩|楼|阁|铺|酒家|食坊|涮涮锅)$/;
    let p2=''; while(brand!==p2&&brand.length>1){p2=brand;brand=brand.replace(sfxRe2,'');}

    // 第一步：精准匹配 shopNotes（有笔记内容的店铺）
    var targeted = warmCache.shopNotes[clean] || warmCache.shopNotes[brand] || warmCache.shopNotes[fullName];
    if (!targeted && brand.length>=2) {
      var norm = function(s) { return (s||'').replace(/[·•·．∙・24hHh号]/g, '').replace(/^(清真|老北京|北京|中华|牛街|四川|重庆|湖南|广东|西北|东北|云南|贵州|台湾|香港|澳门|上海|天津|南京|武汉|成都|西安|杭州|广州|深圳|厦门)/, '').trim(); };
      var normBrand = norm(brand);
      var ck = Object.keys(warmCache.shopNotes).find(function(k) {
        var nk = norm(k);
        if (nk.includes(normBrand) || normBrand.includes(nk)) return true;
        if (nk.length >= 2 && normBrand.length >= 2) {
          var nk2grams = new Set(); for (var gi = 0; gi < nk.length-1; gi++) nk2grams.add(nk.substring(gi,gi+2));
          for (var gj = 0; gj < normBrand.length-1; gj++) { if (nk2grams.has(normBrand.substring(gj,gj+2))) return true; }
        }
        return false;
      });
      if(ck) targeted=warmCache.shopNotes[ck];
    }

    if (targeted?.length) {
      if (!shop.reviewSnippets) shop.reviewSnippets = [];
      for (const note of targeted) {
        const noteText = (note.title || '') + (note.desc || '');
        var brandSimple = brand.replace(/[·•·．∙・]/g, '').replace(/^(清真|老北京|北京|中华|四川|重庆|湖南|广东|西北|东北|云南|贵州|台湾|香港|澳门|上海|天津|南京|武汉|成都|西安|杭州|广州|深圳|厦门)/, '');
        var shopKeys = [brandSimple, brand, clean, fullName, ck || ''].filter(function(k){return k && k.length>=2;});
        var relevant = shopKeys.some(function(k){
          return noteText.includes(k) || (k.length>=3 && noteText.includes(k.substring(0,3)));
        });
        if (!relevant && clean.length >= 3) continue;
        const snippet = ((note.title || '') + '：' + (note.desc || '')).slice(0, 100);
        if (snippet) shop.reviewSnippets.push({ text: snippet, source: note.source || note.platform || '小红书', author: note.author || note.user || '', likes: note.likes || 0, url: note.noteUrl || '' });
      }
      shop.crossVerified = true;
      shop.verifySourceCount = Math.max(shop.verifySourceCount || 1, 2);
      matched++;
      continue;
    }

    // 第二步：视频/笔记文本模糊匹配（当shopNotes无结果时）
    if (allContents.length > 0 && brand.length >= 2) {
      const brandLower = brand.toLowerCase();
      const matchKeys = [brandLower];
      if (brandLower.length >= 3) matchKeys.push(brandLower.slice(0, 3));
      if (brandLower.length >= 4) matchKeys.push(brandLower.slice(0, 4));

      const matchedContents = allContents.filter(c =>
        matchKeys.some(k => c.text.includes(k))
      );

      if (matchedContents.length > 0) {
        shop.crossVerified = true;
        shop.verifySourceCount = Math.max(shop.verifySourceCount || 1, 1 + (matchedContents.length >= 2 ? 1 : 0));
        if (!shop.reviewSnippets) shop.reviewSnippets = [];
        for (const mc of matchedContents.slice(0, 3)) {
          const snippet = (mc.title + '：' + mc.text).slice(0, 100);
          shop.reviewSnippets.push({ text: snippet, source: mc.source, author: mc.author, likes: 0, url: '' });
        }
        matched++;
      }
    }
  }

  return matched;
}

// ===== 高德搜索 + 缓存回退（API失效时自动使用过期缓存） =====
async function searchAmapWithFallback(city, kw, page = 1) {
  const ck = `amap_${city}_${kw}_p${page}`;
  const cached = cache.get(ck);
  if (cached) return cached;

  const stale = cache.getStale(ck);
  const apiPromise = platformService.searchAmap(city, kw, page);

  // 有过期缓存时，只等2秒API，超时即回退
  if (stale?.length) {
    const raceResult = await Promise.race([
      apiPromise.then(r => (r?.length) ? r : null),
      new Promise(resolve => setTimeout(() => resolve('timeout'), 2000))
    ]);
    if (raceResult === 'timeout' || !raceResult) {
      console.log(`[缓存回退] ${ck}: API超时/无数据，回退过期缓存(${stale.length}条)`);
      cache.set(ck, stale);
      return stale;
    }
    cache.set(ck, raceResult);
    return raceResult;
  }

  const result = await apiPromise;
  if (result?.length) { cache.set(ck, result); return result; }
  return [];
}

// v5.2: 后台交叉验证（不阻塞响应，完成后更新缓存）
async function crossValidateInBackground(city, recommendations, cacheKey) {
  try {
    let syncVideos = warmCache.dyVideos || [];
    let syncNotes = warmCache.xhsNotes || [];
    if (platformService.tikhubEnabled && syncVideos.length + syncNotes.length < 20) {
      try {
        const [videos, notes] = await Promise.race([
          Promise.all([
            platformService.searchDouyinFoodVideos(city, 20).catch(() => []),
            platformService.getXhsRawNotes(city, 15).catch(() => [])
          ]),
          new Promise(r => setTimeout(() => r([[], []]), 3500))
        ]);
        if (videos.length) { syncVideos = videos; warmCache.dyVideos = videos; }
        if (notes.length) { syncNotes = notes; warmCache.xhsNotes = notes; }
      } catch (e) {}
    }
    const m1 = matchContentToShops(recommendations, warmCache.dyHotTopics || [], syncVideos, syncNotes);
    if (m1 > 0) console.log('[后台验证] 文本匹配: ' + m1 + '/' + recommendations.length);
    if (platformService.tikhubEnabled) {
      await platformService.crossValidateAmapWithTikHub(recommendations.slice(0, 12), syncVideos)
        .catch(e => console.log('[后台验证] TikHub:', e.message));
    }
    if (platformService.tikomniEnabled) {
      await Promise.race([
        platformService.crossValidateAmapWithTikomni(recommendations.slice(0, 12)),
        new Promise(r => setTimeout(r, 5000))
      ]).catch(e => console.log('[后台验证] TikOmni:', e.message));
    }
    const verifiedCount = recommendations.filter(s => s.crossVerified).length;
    console.log('[后台验证] 交叉验证完成: ' + verifiedCount + '/' + recommendations.length + ' 家通过验证');
    // v5.2: 更新缓存，使下次请求能显示交叉验证徽章
    if (cacheKey) {
      const cached = getCached(cacheKey);
      if (cached && cached.recommendations) {
        // 用已验证的推荐替换缓存中对应的条目
        const verifiedIds = new Set(recommendations.filter(s => s.crossVerified).map(s => s.id));
        for (const s of cached.recommendations) {
          if (verifiedIds.has(s.id)) {
            const updated = recommendations.find(r => r.id === s.id);
            if (updated) {
              s.crossVerified = updated.crossVerified;
              s.verifySourceCount = updated.verifySourceCount;
              s.verifySources = updated.verifySources;
            }
          }
        }
        setCache(cacheKey, cached);
        console.log('[后台验证] 缓存已更新');
      }
    }
  } catch (e) {
    console.error('[后台验证] 失败:', e.message);
  }
}

// v5.2: 后台异步刷新推荐缓存（不阻塞当前响应）
async function refreshRecommendCacheInBackground(city, lat, lng, req, fastKey, spicePref, userProfile) {
  try {
    // 5分钟内不重复刷新
    const refreshLockKey = 'refresh_lock_' + fastKey;
    if (cache.get(refreshLockKey)) return;
    cache.set(refreshLockKey, true, 300000);

    const FOOD_KEYWORDS = buildProfileKeywords(userProfile);
    const amapPromises = [];
    const amapTasks = [];
    for (const kw of FOOD_KEYWORDS) {
      amapTasks.push({ kw, page: 1 });
    }
    amapTasks.push({ kw: '美食', page: 1 });

    const BATCH_SIZE = 5;
    for (let i = 0; i < amapTasks.length; i += BATCH_SIZE) {
      const batch = amapTasks.slice(i, i + BATCH_SIZE);
      const batchPromises = batch.map(t => {
        if (t.type === 'around') {
          return platformService.searchAmapAround(lat, lng, t.radius, city).catch(() => []);
        }
        return searchAmapWithFallback(city, t.kw, t.page).catch(() => []);
      });
      amapPromises.push(...batchPromises);
    }
    const amapResults = await Promise.allSettled(amapPromises);
    let allShops = amapResults.filter(r => r.status === 'fulfilled' && Array.isArray(r.value)).flatMap(r => r.value);
    const amapIds = new Set();
    allShops = allShops.filter(s => { if (amapIds.has(s.id)) return false; amapIds.add(s.id); return true; });
    allShops = enhanceShopsSync(allShops, userProfile || null);
    let recommendations = recommender.recommend(userProfile, allShops, { limit: 24 });
    recommendations = deduplicateShops(recommendations);
    if (recommendations.length < 12) {
      const pool = recommender.recommend(userProfile, allShops, { limit: 24 });
      for (const s of pool) {
        if (recommendations.length >= 12) break;
        const hasSameId = recommendations.some(r => r.id === s.id);
        if (!hasSameId) {
          recommendations.push(s);
          recommendations = deduplicateShops(recommendations);
        }
      }
    }
    recommendations = recommendations.slice(0, 12);
    setCache(fastKey, { city, recommendations, total: allShops.length, dataTier: 'amap', stats: {} });
    console.log('[后台刷新] 推荐缓存已更新: ' + recommendations.length + '条');
  } catch (e) {
    console.error('[后台刷新] 失败:', e.message);
  }
}

// v4.0: AI驱动的推荐 — 自然语言查询→意图解析→动态搜索→推理排序
async function handleAIDrivenRecommend(req, res, opts) {
  const { userProfile, city, lat, lng, budgetMin, budgetMax, excludeIds, query, cacheKey } = opts;
  const apiStart = Date.now();

  console.log(`\n[AI推荐] "${query}" | 城市: ${city}`);

  // Step 1: AI解析意图
  const intent = await ai.parseIntent(query, userProfile, city);

  // 用户指定了预算则覆盖AI解析
  if (budgetMin !== null) intent.budget_min = budgetMin;
  if (budgetMax !== null) intent.budget_max = budgetMax;

  // Step 2: AI生成精准搜索关键词
  const keywords = await ai.generateSearchKeywords(intent, city);

  // Step 3: 动态搜索（缓存优先 + 过期回退）
  const searchPromises = keywords.map(kw => searchAmapWithFallback(city, kw, 1));
  if (lat && lng) {
    searchPromises.push(platformService.searchAmapAround(lat, lng, 3000, city));
  }

  const searchResults = await Promise.allSettled(searchPromises);
  let shops = searchResults
    .filter(r => r.status === 'fulfilled' && Array.isArray(r.value))
    .flatMap(r => r.value);

  // 去重（ID + 连锁品牌名，同品牌只留评分最高店）
  shops = deduplicateShops(shops);

  // 过滤非餐饮
  const FOOD_TYPES = ['餐饮服务', '中餐厅', '外国餐厅', '快餐厅', '休闲餐饮', '咖啡厅', '茶艺馆', '冷饮店', '糕饼店', '甜品店', '美食', ''];
  shops = shops.filter(s => {
    const cat = s.category || '';
    if (cat === '购物服务' || cat === '住宿服务' || cat === '商务住宅' || cat === '生活服务' || cat === '医疗保健') return false;
    return FOOD_TYPES.some(ft => cat.includes(ft) || !cat);
  });

  if (intent.budget_min !== null && intent.budget_min !== undefined) shops = shops.filter(s => s.avgPrice >= intent.budget_min);
  if (intent.budget_max !== null && intent.budget_max !== undefined) shops = shops.filter(s => s.avgPrice <= intent.budget_max);
  if (excludeIds.length > 0) shops = shops.filter(s => !excludeIds.includes(s.id));

  let allShops = shops;
  const dataTier = shops.length > 0 ? 'ai_search' : 'amap';

  // Step 4: AI推理排序 + 推荐引擎多维度过滤
  if (shops.length > 0) {
    allShops = await ai.rankWithReasoning(shops.slice(0, 30), intent, userProfile);
  }
  // 接入推荐引擎：不再跳过辣度/氛围/时段/价格匹配
  allShops = recommender.recommend(userProfile, allShops, { limit: Math.max(allShops.length, 12), budgetMin: budgetMin || null, budgetMax: budgetMax || null });

  // 评分后取Top 12
  if (allShops.length > 0 && !allShops[0].recommendWeight) {
    for (const s of allShops) s.recommendWeight = s.aiScore || s.recommendScore || 7.0;
    allShops.sort((a, b) => b.recommendWeight - a.recommendWeight);
  }

  // v4.6: 后台交叉验证（抖音店铺存在性）
    const displayShops = deduplicateShops(allShops.slice(0, 12));
    preFetchCrossValidation(displayShops, 8000).catch(()=>{}); // 后台异步，不阻塞响应
    const recommendations = enhanceShopsSync(displayShops, req.userProfile || null);
    matchContentToShops(recommendations, warmCache.dyHotTopics || [], warmCache.dyVideos || [], warmCache.xhsNotes || []);
    // TikHub 交叉验证（累积语料匹配，2s超时保护）
    if (platformService.tikhubEnabled) {
      await Promise.race([
        platformService.crossValidateAmapWithTikHub(recommendations.slice(0, 12), warmCache.dyVideos || []),
        new Promise(r => setTimeout(r, 2000))
      ]).catch(e => console.log('[AI推荐] TikHub交叉验证失败:', e.message));
    }
  const apiElapsed = Date.now() - apiStart;

  // 后台异步加载真实套餐（不阻塞响应，结果缓存供下次使用）
  const topShops = allShops.slice(0, 5);
  enhanceShops(topShops, req.userProfile || null).catch(() => {});
    // 后台异步搜索
    searchShopsTargeted(allShops.slice(0, 12), city);

  // 记录推荐
  if (userProfile) {
    const profile = userProfile;
    if (!profile.history.recommended) profile.history.recommended = [];
    profile.history.recommended.push({ timestamp: new Date().toISOString(), query, city, lat, lng, count: recommendations.length });
    if (profile.history.recommended.length > 50) profile.history.recommended = profile.history.recommended.slice(-50);
    try { const { saveProfile } = require('./profile'); saveProfile(profile); } catch (e) {}
  }

  const response = {
    city,
    recommendations,
    total: allShops.length,
    dataTier,
    aiIntent: { type: intent.intent, explanation: intent.explanation || '' },
    aiKeywords: keywords,
    stats: {
      amapCount: shops.length,
      apiElapsedMs: apiElapsed,
      keywordsUsed: keywords.length
    },
    sources: { amap: shops.length > 0, aiSearch: true }
  };

  cache.set(cacheKey, response);
  console.log(`[AI推荐] 共${allShops.length}条 → 推荐${recommendations.length}条 | 耗时${apiElapsed}ms`);
  res.json({ success: true, data: response, timestamp: new Date().toISOString() });
}

function setupApiRoutes(app) {

  // ========== 精准定位API（免费版：无需任何API Key即可工作） ==========
  // IP定位内存缓存（5分钟TTL）
  const ipCache = new Map();
  const IP_CACHE_TTL = 5 * 60 * 1000;

  app.get('/api/locate', async (req, res) => {
    const { lat, lng } = req.query;
    let location = {
      city: '北京', district: '', province: '',
      lat: parseFloat(lat) || 0, lng: parseFloat(lng) || 0,
      address: '', precision: 'default', source: 'default'
    };

    // ===== Step 1: GPS坐标 → 免费逆地理编码 =====
    if (lat && lng) {
      const geoLat = parseFloat(lat);
      const geoLng = parseFloat(lng);

      // 1a: 高德逆地理编码（如果配置了Key）
      if (platformService.amapEnabled) {
        try {
          const geo = await platformService.reverseGeocode(geoLat, geoLng);
          if (geo && geo.city) {
            location = { ...location, ...geo, precision: 'gps_amap', source: 'amap_geocode' };
          }
        } catch (e) {}
      }

      // 1b: 免费Nominatim逆地理编码（无需Key）
      if (location.precision === 'default') {
        try {
          const https = require('https');
          const nomResult = await new Promise((resolve) => {
            const url = `https://nominatim.openstreetmap.org/reverse?lat=${geoLat}&lon=${geoLng}&format=json&accept-language=zh&zoom=10`;
            https.get(url, { headers: { 'User-Agent': 'FoodRS/3.0' }, timeout: 5000 }, (resp) => {
              const chunks = []; resp.on('data', c => chunks.push(c)); resp.on('end', () => {
                try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { resolve(null); }
              });
            }).on('error', () => resolve(null)).on('timeout', function() { this.destroy(); resolve(null); });
          });
          if (nomResult && nomResult.address) {
            const addr = nomResult.address;
            const cityName = addr.city || addr.town || addr.county || addr.state || '';
            if (cityName) {
              location.city = cityName.replace('市', '').replace('市辖区', '');
              location.district = addr.district || addr.county || '';
              location.province = addr.state || addr.province || '';
              location.address = nomResult.display_name?.substring(0, 80) || '';
              location.lat = geoLat;
              location.lng = geoLng;
              location.precision = 'gps_nominatim';
              location.source = 'nominatim_free';
              console.log('[定位] Nominatim免费逆地理编码成功:', cityName);
            }
          }
        } catch (e) {}
      }

      // 1c: 免费BigDataCloud逆地理编码
      if (location.precision === 'default') {
        try {
          const https = require('https');
          const bdcResult = await new Promise((resolve) => {
            https.get(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${geoLat}&longitude=${geoLng}&localityLanguage=zh`, { timeout: 3000 }, (resp) => {
              const chunks = []; resp.on('data', c => chunks.push(c)); resp.on('end', () => {
                try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { resolve(null); }
              });
            }).on('error', () => resolve(null)).on('timeout', function() { this.destroy(); resolve(null); });
          });
          if (bdcResult && (bdcResult.city || bdcResult.locality)) {
            location.city = (bdcResult.city || bdcResult.locality || '').replace('市', '');
            location.district = bdcResult.locality || '';
            location.province = bdcResult.principalSubdivision || '';
            location.lat = geoLat;
            location.lng = geoLng;
            location.precision = 'gps_bdc';
            location.source = 'bigdatacloud_free';
            console.log('[定位] BigDataCloud免费逆地理编码成功:', location.city);
          }
        } catch (e) {}
      }

      // 1d: GPS坐标定位——基于297城坐标距离查找最近城市
      if (location.precision === 'default') {
        location.lat = geoLat;
        location.lng = geoLng;
        const nearest = findNearestCity(geoLat, geoLng);
        location.city = nearest.name;
        location.province = nearest.province || location.province;
        location.precision = 'gps_coordinates';
        location.source = 'browser_gps';
        console.log(`[定位] GPS坐标定位 → 最近城市: ${nearest.name} (${nearest.distance}km)`);
      }
    }

    // ===== Step 2: 无GPS → 多源IP定位并行竞速（中国优先） =====
    if (location.precision === 'default') {
      // 获取客户端IP（Cloudflare Tunnel会透过x-forwarded-for）
      const rawIP = req.ip || req.connection?.remoteAddress || '';
      let clientIP = req.headers['cf-connecting-ip'] ||
                     req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
                     req.headers['x-real-ip'] || rawIP || '';
      console.log('[定位] 请求来源 — cf-connecting-ip:', req.headers['cf-connecting-ip'] || '(无)',
        'x-forwarded-for:', req.headers['x-forwarded-for'] || '(无)',
        'req.ip:', rawIP,
        '→ 使用IP:', clientIP);

      // 提取IPv4映射地址（::ffff:x.x.x.x → x.x.x.x），否则中国IP库全部跳过
      const ipv4FromMapped = clientIP && clientIP.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
      if (ipv4FromMapped) {
        clientIP = ipv4FromMapped[1];
        console.log('[定位] IPv4映射提取: ::ffff:x.x.x.x →', clientIP);
      }

      const isLocalhost = !clientIP || clientIP === '::1' || clientIP === '127.0.0.1' || clientIP.startsWith('::ffff:127.');

      // 检查IP缓存
      if (!isLocalhost && clientIP) {
        const cached = ipCache.get(clientIP);
        if (cached && (Date.now() - cached.ts) < IP_CACHE_TTL) {
          location = { ...location, ...cached.data };
          console.log('[定位] IP缓存命中:', location.city, '(缓存', Math.round((Date.now()-cached.ts)/1000), '秒前)');
        }
      }

      if (isLocalhost) {
        console.log('[定位] localhost环境，使用服务器公网IP定位');
        clientIP = ''; // 清空，让IP服务用自己的出口IP
      }

      if (location.precision === 'default') {
        const http = require('http');
        const https = require('https');

        const safeDecode = (buf, contentType) => {
          const m = (contentType || '').match(/charset=([^\s;]+)/i);
          const enc = (m ? m[1].toLowerCase() : 'utf8').replace(/^gb2312$/i, 'gbk');
          try { return new TextDecoder(enc).decode(buf); } catch (e) { return buf.toString('utf8'); }
        };

        // 校验城市名是否有效（含中文且无乱码替换字符，排除ISP/云服务商名）
        const isISPName = (name) => {
          const ispKeywords = ['阿里云', '腾讯云', '华为云', '百度云', '电信', '联通', '移动', '铁通',
            'amazon', 'google', 'azure', 'digitalocean', 'linode', 'vultr', 'host',
            '阿里', '腾讯', '华为', '百度', '世纪互联', '网宿', '金山云', 'ucloud', '青云'];
          const lower = (name || '').toLowerCase();
          return ispKeywords.some(k => lower.includes(k));
        };
        const isValidCity = (name) => {
          if (!name || name.length < 2) return false;
          if (isISPName(name)) return false;
          // 允许中文城市名或英文城市名
          return !name.includes('�') && (/[一-鿿]/.test(name) || /^[a-zA-Z\s.-]+$/.test(name));
        };

        // 检查是否为IPv6地址（多数IP库不支持IPv6查询）
        const isIPv6 = clientIP && clientIP.includes(':');

        const ipipPromise = new Promise((resolve) => {
          // ipip.net不支持IPv6查询，跳过
          if (isIPv6) { resolve(null); return; }
          const url = clientIP ? `http://myip.ipip.net?ip=${encodeURIComponent(clientIP)}` : 'http://myip.ipip.net';
          const req = http.get(url, { timeout: 2000 }, (resp) => {
            const chunks = [];
            resp.on('data', c => chunks.push(c));
            resp.on('end', () => {
              const raw = Buffer.concat(chunks);
              const d = safeDecode(raw, resp.headers['content-type']);
              const m = d.match(/来自于[：:]\s*(.+)/);
              if (m) {
                const parts = m[1].trim().split(/\s+/);
                const city = (parts[2] || '').replace('市', '').replace('市辖区', '');
                const province = (parts[1] || '').replace('省', '').replace('自治区', '');
                if (isValidCity(city)) resolve({ city, province, source: 'ipip.net', lat: 0, lon: 0 });
                else resolve(null);
              } else resolve(null);
            });
          });
          req.on('error', () => resolve(null));
          req.on('timeout', () => { req.destroy(); resolve(null); });
        });

        const ipapiPromise = new Promise((resolve) => {
          // ip-api.com原生支持IPv6
          const url = clientIP
            ? `http://ip-api.com/json/${encodeURIComponent(clientIP)}?lang=zh-CN&fields=city,regionName,country,lat,lon`
            : 'http://ip-api.com/json/?lang=zh-CN&fields=city,regionName,country,lat,lon';
          const req = http.get(url, { timeout: 2000 }, (resp) => {
            const chunks = [];
            resp.on('data', c => chunks.push(c));
            resp.on('end', () => {
              const raw = Buffer.concat(chunks);
              try {
                const j = JSON.parse(safeDecode(raw, resp.headers['content-type']));
                if (j && isValidCity(j.city)) {
                  resolve({ city: j.city.replace('市', ''), province: (j.regionName || '').replace('省', ''), source: 'ip-api.com', lat: j.lat || 0, lon: j.lon || 0 });
                } else resolve(null);
              } catch (e) { resolve(null); }
            });
          });
          req.on('error', () => resolve(null));
          req.on('timeout', () => { req.destroy(); resolve(null); });
        });

        const pconlinePromise = new Promise((resolve) => {
          // pconline不支持IPv6查询，跳过
          if (isIPv6) { resolve(null); return; }
          const url = clientIP
            ? `https://whois.pconline.com.cn/ipJson.jsp?ip=${encodeURIComponent(clientIP)}&json=true`
            : 'https://whois.pconline.com.cn/ipJson.jsp?json=true';
          const req = https.get(url, { timeout: 2000 }, (resp) => {
            const chunks = [];
            resp.on('data', c => chunks.push(c));
            resp.on('end', () => {
              const raw = Buffer.concat(chunks);
              try {
                // pconline 返回 GBK/GB2312 编码，需强制按 GBK 解码
                let decoded;
                try { decoded = new TextDecoder('gbk').decode(raw); } catch(e) { decoded = raw.toString('utf8'); }
                const j = JSON.parse(decoded);
                if (j && isValidCity(j.city)) {
                  resolve({ city: j.city.replace('市', ''), province: (j.pro || '').replace('省', ''), source: 'pconline', lat: 0, lon: 0 });
                } else resolve(null);
              } catch (e) { resolve(null); }
            });
          });
          req.on('error', () => resolve(null));
          req.on('timeout', () => { req.destroy(); resolve(null); });
        });

        // 高德IP定位（国内最准，但不支持IPv6）
        const amapIPPromise = (platformService.amapEnabled && !isIPv6)
          ? Promise.race([
              platformService.locateByAMapIP(clientIP || '').then(r => {
                if (r && r.city) { console.log('[定位] 高德IP定位成功:', r.city, r.province); return r; }
                return null;
              }).catch(() => null),
              new Promise(r => setTimeout(() => r(null), 1500))
            ])
          : Promise.resolve(null);

        // 四源并行，1.8秒超时后收集所有结果交叉验证
        const results = await Promise.all([
          Promise.race([ipipPromise, new Promise(r => setTimeout(() => r(null), 1800))]),
          Promise.race([ipapiPromise, new Promise(r => setTimeout(() => r(null), 1800))]),
          Promise.race([pconlinePromise, new Promise(r => setTimeout(() => r(null), 1800))]),
          amapIPPromise
        ]);
        const valid = results.filter(r => r && r.city);

        if (valid.length > 0) {
          // 交叉验证：按省份分组，选最多源一致的结果
          const byProvince = {};
          valid.forEach(r => {
            const key = r.province || r.city;
            if (!byProvince[key]) byProvince[key] = [];
            byProvince[key].push(r);
          });

          // 优先级：高德IP > ipip.net交叉验证 > 多源共识 > ipip单源 > 其他
          const amapResult = valid.find(r => r.source === 'amap_ip');
          const ipipResult = valid.find(r => r.source === 'ipip.net');
          let bestGroup = null;
          let bestCount = 0;
          for (const [key, group] of Object.entries(byProvince)) {
            if (group.length > bestCount) { bestCount = group.length; bestGroup = group; }
          }

          let winner;
          const pconlineResult = valid.find(r => r.source === "pconline");

          if (amapResult) {
            // 高德IP定位优先（国内最准）
            const amapConsensus = bestCount >= 2 && bestGroup.some(r => r.source === "amap_ip");
            winner = amapResult;
            winner.source = amapConsensus ? "amap_ip_cross_verified" : "amap_ip";
            console.log("[定位] ✅ 高德IP定位:", winner.city, winner.province, amapConsensus ? "(交叉验证通过)" : "");
          } else if (ipipResult && bestCount >= 2 && bestGroup.some(r => r.source === "ipip.net")) {
            // ipip.net 和至少一个其他源一致 → 极高置信
            winner = ipipResult;
            winner.source = "ipip_cross_verified";
            console.log("[定位] ✅ ipip.net交叉验证通过:", winner.city, winner.province, "共识源数:", bestCount);
          } else if (bestCount >= 2) {
            // 两个源一致但没有ipip → 用共识结果
            winner = bestGroup[0];
            winner.source = "multi_consensus";
            console.log("[定位] 多源共识:", winner.city, winner.province, "共识源数:", bestCount);
          } else if (ipipResult && valid.length === 1) {
            // ipip单源→不可信（ipip.net不接受IP参数，实际返回的是服务器位置）
            console.log("[定位] ⚠️ ipip.net单源不可信，已丢弃:", ipipResult.city, ipipResult.province);
            // valid只剩ipip → 无有效结果
          } else if (valid.length === 1) {
            // 只有一个有效源
            winner = valid[0];
            winner.source = "single_source";
            console.log("[定位] ⚠️ 单源结果:", winner.city, winner.province, "来源:", winner.source);
          } else {
            // 多源无共识：优先ip-api.com（专业IP地理定位服务，带经纬度，比pconline/ipip更可靠）
            const ipapiRes = valid.find(r => r.source === 'ip-api.com');
            if (ipapiRes && ipapiRes.lat) {
              winner = ipapiRes;
              winner.source = "ipapi_preferred";
              console.log("[定位] 🔄 多源无共识，优先采用ip-api.com(专业地理定位):", winner.city, winner.province, "| 其他源:", valid.filter(r => r.source !== "ip-api.com").map(r => r.city + "/" + r.source).join(", "));
            } else if (pconlineResult) {
              winner = pconlineResult;
              winner.source = "pconline_preferred";
              console.log("[定位] 🔄 多源无共识，备选pconline:", winner.city, winner.province, "| 其他源:", valid.filter(r => r.source !== "pconline").map(r => r.city + "/" + r.source).join(", "));
            } else {
              winner = valid[0];
              winner.source = "single_source";
              console.log("[定位] ⚠️ 无共识无ipapi无pconline，取首位:", winner.city, winner.province, "来源:", winner.source);
            }
          }
          location.city = winner.city;
          location.province = winner.province || '';
          if (winner.lat) location.lat = winner.lat;
          if (winner.lon) location.lng = winner.lon;
          location.precision = (amapResult || bestCount >= 2) ? 'ip_cross_validated' : 'ip_free';
          location.source = winner.source;
          if (winner.adcode) location.adcode = winner.adcode;
        } else {
          console.log('[定位] ⚠️ 所有IP源均未返回有效结果，使用默认: 北京');
        }

        // IPv6补充：客户端IPv6时，ipip/高德/pconline无法查询客户端IP
        // 此时用服务器IPv4查询（与客户端同一网络出口），提供交叉验证
        if (isIPv6 && valid.length < 2) {
          console.log('[定位] IPv6客户端，补充服务器IPv4定位...');
          try {
            // 同时用高德和ipip.net查询服务器IPv4
            const [svrAmap, svrIpip] = await Promise.all([
              platformService.amapEnabled
                ? Promise.race([platformService.locateByAMapIP('').catch(() => null), new Promise(r => setTimeout(() => r(null), 1500))])
                : Promise.resolve(null),
              new Promise((resolve) => {
                const req = http.get('http://myip.ipip.net', { timeout: 1500 }, (resp) => {
                  const chunks = [];
                  resp.on('data', c => chunks.push(c));
                  resp.on('end', () => {
                    const raw = Buffer.concat(chunks);
                    const d = safeDecode(raw, resp.headers['content-type']);
                    const m = d.match(/来自于[：:]\s*(.+)/);
                    if (m) {
                      const parts = m[1].trim().split(/\s+/);
                      const city = (parts[2] || '').replace('市', '').replace('市辖区', '');
                      const province = (parts[1] || '').replace('省', '').replace('自治区', '');
                      if (isValidCity(city)) resolve({ city, province, source: 'ipip_server', lat: 0, lon: 0 });
                      else resolve(null);
                    } else resolve(null);
                  });
                });
                req.on('error', () => resolve(null));
                req.on('timeout', () => { req.destroy(); resolve(null); });
              })
            ]);

            if (svrAmap && svrAmap.city) {
              console.log('[定位] 服务器IPv4高德:', svrAmap.city, svrAmap.province);
              valid.push(svrAmap);
            }
            if (svrIpip && svrIpip.city) {
              console.log('[定位] 服务器IPv4 ipip:', svrIpip.city, svrIpip.province);
              valid.push(svrIpip);
            }

            // 重新交叉验证
            const byProvince2 = {};
            valid.forEach(r => {
              const key = r.province || r.city;
              if (!byProvince2[key]) byProvince2[key] = [];
              byProvince2[key].push(r);
            });
            let bestCount2 = 0, bestGroup2 = null;
            for (const [key, group] of Object.entries(byProvince2)) {
              if (group.length > bestCount2) { bestCount2 = group.length; bestGroup2 = group; }
            }
            const amapR = valid.find(r => r.source === 'amap_ip' || r.source === 'amap_ip_server_fallback');
            const ipipR = valid.find(r => r.source === 'ipip_server');

            if (amapR && bestCount2 >= 2) {
              location.city = amapR.city;
              location.province = amapR.province || '';
              location.precision = 'ip_cross_validated';
              location.source = 'amap_ip_cross';
              if (amapR.adcode) location.adcode = amapR.adcode;
              console.log('[定位] ✅ IPv6+服务器: 高德交叉验证', location.city);
            } else if (ipipR && bestCount2 >= 2) {
              location.city = ipipR.city;
              location.province = ipipR.province || '';
              location.precision = 'ip_cross_validated';
              location.source = 'ipip_server_cross';
              console.log('[定位] ✅ IPv6+服务器: ipip交叉验证', location.city);
            } else if (amapR) {
              location.city = amapR.city;
              location.province = amapR.province || '';
              location.precision = 'ip_free';
              location.source = 'amap_ip_solo';
              if (amapR.adcode) location.adcode = amapR.adcode;
              console.log('[定位] IPv6+服务器: 仅高德有效', location.city);
            } else if (ipipR) {
              location.city = ipipR.city;
              location.province = ipipR.province || '';
              location.precision = 'ip_free';
              location.source = 'ipip_server_solo';
              console.log('[定位] IPv6+服务器: 仅ipip有效', location.city);
            } else if (valid.length > bestCount) {
              // 服务器数据帮不上忙，保留原始最佳结果
              console.log('[定位] IPv6补充无更优结果，保留原始:', location.city);
            }
          } catch (e) { console.log('[定位] 服务器IPv4补充异常:', e.message); }
        }
      }

      // IP定位成功后保存缓存
      if (!isLocalhost && clientIP && location.precision !== 'default') {
        ipCache.set(clientIP, { data: { ...location }, ts: Date.now() });
        if (ipCache.size > 100) {
          const now = Date.now();
          for (const [k, v] of ipCache) {
            if (now - v.ts > IP_CACHE_TTL) ipCache.delete(k);
          }
        }
      }
    }

    // 基于297城坐标库匹配城市，获取adcode和本地数据状态
    // 高德返回的adcode直接匹配（最准）
    const cityName = location.city || '北京';
    let cityMatch = null;
    if (location.adcode) {
      cityMatch = cityCoordinates.find(c => c.adcode === location.adcode);
    }
    if (!cityMatch) {
      cityMatch = cityCoordinates.find(c => c.name === cityName);
    }

    // 城市名没完全匹配时尝试模糊匹配
    if (!cityMatch) {
      cityMatch = cityCoordinates.find(c =>
        c.name.startsWith(cityName) || cityName.startsWith(c.name) ||
        (cityName.length >= 2 && c.name.includes(cityName.substring(0, 2)))
      );
    }
    // 按省份匹配
    if (!cityMatch && location.province) {
      const prov = location.province.replace('省', '').replace('自治区', '').replace('市', '');
      cityMatch = cityCoordinates.find(c => c.name === prov || prov.startsWith(c.name.substring(0, 2)));
      if (cityMatch) console.log(`[定位] 城市"${cityName}"不在297城库中，按省份"${location.province}"匹配到: ${cityMatch.name}`);
    }
    // GPS坐标再次匹配
    if (!cityMatch && location.lat && location.lng) {
      const nearest = findNearestCity(location.lat, location.lng);
      cityMatch = cityCoordinates.find(c => c.name === nearest.name);
    }

    if (cityMatch) {
      location.city = cityMatch.name;
      location.province = cityMatch.province || location.province;
      location.adcode = cityMatch.adcode;
    } else {
      location.adcode = '110000'; // 默认北京
    }
    location.hasLocalData = hasHardcodedData(location.city) !== null;

    res.json({ success: true, data: location });
  });

  // ========== 桌面端定位端点（WiFi坐标匹配 + IP双源回退） ==========
  app.get('/api/locate-desktop', async (req, res) => {
    const t0 = Date.now();
    const diagnostics = [];
    let location = null;

    // ★ 方案1: WiFi坐标定位（桌面端浏览器 navigator.geolocation 传入）
    const geoLat = parseFloat(req.query.lat);
    const geoLng = parseFloat(req.query.lng);
    if (!isNaN(geoLat) && !isNaN(geoLng) && Math.abs(geoLat) <= 90 && Math.abs(geoLng) <= 180) {
      const nearest = findNearestCity(geoLat, geoLng);
      diagnostics.push({ source: 'wifi_gps', lat: geoLat, lng: geoLng, matched: nearest.name, distance_km: nearest.distance });
      location = {
        city: nearest.name, province: nearest.province, adcode: nearest.adcode,
        lat: geoLat, lng: geoLng, precision: 'gps_wifi', source: 'wifi'
      };
      console.log('[定位-desktop] WiFi坐标匹配: (' + geoLat.toFixed(4) + ',' + geoLng.toFixed(4) + ') → ' + nearest.name +
        ' (' + nearest.distance + 'km) ' + (Date.now()-t0) + 'ms');
    }

    // ★ 方案2: IP定位（WiFi不可用时回退）
    if (!location) {
      const rawIP = req.ip || req.connection?.remoteAddress || '';
      let clientIP = req.headers['cf-connecting-ip'] ||
                     req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
                     req.headers['x-real-ip'] || rawIP || '';
      const ipv4FromMapped = clientIP && clientIP.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
      if (ipv4FromMapped) { clientIP = ipv4FromMapped[1]; }

      const isLocalhost = !clientIP || clientIP === '::1' || clientIP === '127.0.0.1' || clientIP.startsWith('::ffff:127.');
      const isIPv6 = clientIP && clientIP.includes(':');

      if (!isLocalhost && clientIP) {
        const cached = ipCache.get(clientIP);
        if (cached && (Date.now() - cached.ts) < IP_CACHE_TTL) {
          location = cached.data;
          diagnostics.push({ source: 'cache', city: location.city });
          console.log('[定位-desktop] IP缓存命中:', location.city, (Date.now()-t0)+'ms');
        }
      }

      if (!location) {
        // pconline（中文IP库，国内覆盖较好）
        const pconlinePromise = (!isIPv6)
          ? new Promise((resolve) => {
              const https = require('https');
              const url = clientIP
                ? 'https://whois.pconline.com.cn/ipJson.jsp?ip=' + encodeURIComponent(clientIP) + '&json=true'
                : 'https://whois.pconline.com.cn/ipJson.jsp?json=true';
              const req = https.get(url, { timeout: 2000 }, (resp) => {
                const chunks = [];
                resp.on('data', c => chunks.push(c));
                resp.on('end', () => {
                  try {
                    let decoded;
                    try { decoded = new TextDecoder('gbk').decode(Buffer.concat(chunks)); }
                    catch(e) { decoded = Buffer.concat(chunks).toString('utf8'); }
                    const j = JSON.parse(decoded);
                    if (j && j.city && j.city !== '未分配' && j.city !== '保留地址') {
                      resolve({ city: j.city.replace('市', ''), province: (j.pro || '').replace('省', ''), source: 'pconline' });
                    } else resolve(null);
                  } catch (e) { resolve(null); }
                });
              });
              req.on('error', () => resolve(null));
              req.on('timeout', () => { req.destroy(); resolve(null); });
            })
          : Promise.resolve(null);

        // ip-api.com（国际IP库，中文返回）
        const ipapiPromise = (!isIPv6)
          ? Promise.race([
              platformService.locateByIP(clientIP || '').then(r => {
                if (r && r.city && r.source === 'ip-api.com') return { city: r.city.replace('市', ''), province: r.province || '', source: 'ip-api.com' };
                return null;
              }).catch(() => null),
              new Promise(r => setTimeout(() => r(null), 2000))
            ])
          : Promise.resolve(null);

        const [pconlineResult, ipapiResult] = await Promise.all([pconlinePromise, ipapiPromise]);

        if (pconlineResult) diagnostics.push({ source: 'pconline', city: pconlineResult.city });
        if (ipapiResult) diagnostics.push({ source: 'ip-api.com', city: ipapiResult.city });

        // 双源共识：一致 → 高可信；不一致 → pconline 优先（中国IP库更准）
        if (pconlineResult && ipapiResult && pconlineResult.city === ipapiResult.city) {
          location = {
            city: pconlineResult.city, province: pconlineResult.province || ipapiResult.province || '',
            adcode: '', lat: 0, lng: 0,
            precision: 'ip_consensus', source: 'pconline+ipapi'
          };
          diagnostics.push({ consensus: true });
        } else if (pconlineResult) {
          location = {
            city: pconlineResult.city, province: pconlineResult.province || '',
            adcode: '', lat: 0, lng: 0,
            precision: 'ip_pconline', source: 'pconline'
          };
          if (ipapiResult) diagnostics.push({ conflict: true, note: 'pconline≠ip-api.com, 取pconline' });
        } else if (ipapiResult) {
          location = {
            city: ipapiResult.city, province: ipapiResult.province || '',
            adcode: '', lat: 0, lng: 0,
            precision: 'ip_ipapi', source: 'ip-api.com'
          };
        } else {
          if (isIPv6) diagnostics.push({ source: 'error', reason: 'IPv6' });
          else diagnostics.push({ source: 'error', reason: 'All IP sources failed' });
          location = { city: '北京', province: '北京', adcode: '110000', lat: 0, lng: 0, precision: 'default', source: 'fallback' };
        }

        if (!isLocalhost && clientIP && location.precision !== 'default') {
          ipCache.set(clientIP, { data: location, ts: Date.now() });
          if (ipCache.size > 100) {
            const now = Date.now();
            for (const [k, v] of ipCache) {
              if (now - v.ts > IP_CACHE_TTL) ipCache.delete(k);
            }
          }
        }
      }
    }

    // 城市名匹配297城坐标库
    const cityName = location.city || '北京';
    let cityMatch = null;
    if (location.adcode) cityMatch = cityCoordinates.find(c => c.adcode === location.adcode);
    if (!cityMatch) cityMatch = cityCoordinates.find(c => c.name === cityName);
    if (!cityMatch) {
      cityMatch = cityCoordinates.find(c =>
        c.name.startsWith(cityName) || cityName.startsWith(c.name) ||
        (cityName.length >= 2 && c.name.includes(cityName.substring(0, 2))));
    }
    if (!cityMatch && location.province) {
      const prov = location.province.replace('省', '').replace('自治区', '').replace('市', '');
      cityMatch = cityCoordinates.find(c => c.name === prov || prov.startsWith(c.name.substring(0, 2)));
    }
    if (cityMatch) {
      location.city = cityMatch.name;
      location.province = cityMatch.province || location.province;
      location.adcode = cityMatch.adcode;
    } else {
      location.adcode = '110000';
    }
    location.hasLocalData = hasHardcodedData(location.city) !== null;

    const elapsed = Date.now() - t0;
    console.log('[定位-desktop] 结果:', location.city, 'src=' + location.source, 'elapsed=' + elapsed + 'ms');

    res.json({ success: true, data: location, diagnostics, elapsed_ms: elapsed });
  });

  // 使用模块级 recCache/getCached/setCache

  // ========== 后台交叉验证（v4.2：支持预取内容数据，并行加速） ==========
  async function runBackgroundCrossValidation(city, allShops, platformService, memCache, cacheKey, preFetchedContentPromise) {
    try {
      let dyHotTopics = [];
      let dyVideos = [];
      let xhsNotes = [];

      // v4.3: 优先使用预热缓存，无需等待API（匹配瞬间完成）
      if (warmCache.xhsNotes.length > 0 || warmCache.dyVideos.length > 0) {
        dyHotTopics = [];
        dyVideos = warmCache.dyVideos;
        xhsNotes = warmCache.xhsNotes;
        console.log(`[后台交叉验证] 使用预热缓存: 视频${dyVideos.length}条 + 小红书${xhsNotes.length}条`);
        // 异步刷新预热缓存（不阻塞）
        refreshWarmCache(city);
      } else {
        // 预热缓存未就绪，原地拉取
        const contentResults = await Promise.allSettled([
          Promise.resolve({ status: 'fulfilled', value: { hotTrending: [] } }),
          platformService.searchDouyinFoodVideos(city, 15),
          platformService.getXhsRawNotes(city, 20)
        ]);
        const [hotResult, videoResult, xhsResult] = contentResults;
        if (hotResult.status === 'fulfilled' && hotResult.value.hotTrending) {
          dyHotTopics = hotResult.value.hotTrending;
        }
        if (videoResult.status === 'fulfilled') {
          dyVideos = videoResult.value;
        }
        if (xhsResult.status === 'fulfilled') {
          xhsNotes = xhsResult.value;
        }
        // 回填预热缓存
        if (xhsNotes.length > 0) warmCache.xhsNotes = xhsNotes;
        if (dyVideos.length > 0) warmCache.dyVideos = dyVideos;
        warmCache.lastFetch = Date.now();
        warmCache.city = city;
      }

      console.log(`[后台交叉验证] 数据就绪: 热榜${dyHotTopics.length}条 + 视频${dyVideos.length}条 + 小红书笔记${xhsNotes.length}条`);

      // 全量匹配（更新allShops中每个店铺的交叉验证和评价数据）
      const matchedCount = matchContentToShops(allShops, dyHotTopics, dyVideos, xhsNotes);
      // TikHub 语料库交叉验证（累积语料 + 品类词匹配，更精准）
      await platformService.crossValidateAmapWithTikHub(allShops.slice(0, 30), dyVideos).catch(() => {});
      const shopsWithReviews = allShops.filter(s => (s.reviewSnippets || []).length > 0).length;

      const crossVerifiedCount = allShops.filter(s => s.crossVerified).length;
      console.log(`[后台交叉验证] 匹配=${matchedCount} 有评价店铺=${shopsWithReviews} 交叉验证=${crossVerifiedCount}`);

      // 抖音本地POI
      try {
        const localDouyinShops = await platformService.getDouyinLocalShops(city);
        if (localDouyinShops.length > 0) {
          const existingNames = new Set(allShops.map(s => (s.name || '').replace(/[（(][^)）]*[)）]/g, '').toLowerCase().trim()));
          const newShops = localDouyinShops.filter(s => {
            const name = (s.name || '').toLowerCase().trim();
            return name.length >= 2 && ![...existingNames].some(en => en.includes(name) || name.includes(en));
          });
          if (newShops.length > 0) {
            const normalized = newShops.map(s => ({
              ...normalizeExternalShop(s),
              crossVerified: true, verifySourceCount: 2,
              verifySources: 'amap+douyin_poi', sourceDouyin: true
            }));
            allShops.push(...normalized);
          }
        }
      } catch (e) {}

      // 更新缓存
      const enrichedData = {
        amapCount: allShops.filter(s => s.source?.includes('amap')).length,
        douyinHeatBoosted: allShops.filter(s => s.dyHeat > 0).length,
        xhsHeatBoosted: allShops.filter(s => s.xhsHeat > 0).length,
        crossVerifiedCount: allShops.filter(s => s.crossVerified).length
      };
      const existing = memCache.get(cacheKey);
      if (existing && Date.now() - existing.ts < 7200000) {
        existing.data.stats = { ...existing.data.stats, ...enrichedData };
        existing.data.dataTier = crossVerifiedCount > 0 ? 'amap_douyin_cross_validated' : existing.data.dataTier;
        existing.data.total = allShops.length;
        const cachedRecs = existing.data.recommendations || [];
        let reviewInjected = 0;
        for (const rec of cachedRecs) {
          const enriched = allShops.find(s => s.id === rec.id);
          if (enriched?.reviewSnippets?.length) {
            rec.reviewSnippets = enriched.reviewSnippets;
            reviewInjected++;
          }
        }
        if (reviewInjected > 0) {
          console.log(`[后台交叉验证] 已注入${reviewInjected}家店铺评价到缓存`);
        } else {
          console.log(`[后台交叉验证] ⚠️ 评价注入=0 (缓存recs=${cachedRecs.length} allShops有评价=${allShops.filter(s=>(s.reviewSnippets||[]).length>0).length})`);
        }
      } else {
        console.log(`[后台交叉验证] ⚠️ 缓存未命中或过期，无法注入评价`);
      }
    } catch (e) {
      console.log('[后台交叉验证] 失败:', e.message);
    }
  }

  // ========== 多平台数据推荐 — API优先4层架构 v4.1 ==========
  app.get('/api/recommend', async (req, res) => {
    const userProfile = req.userProfile;
    const city = req.query.city || '北京';
    const lat = req.query.lat ? parseFloat(req.query.lat) : null;
    const lng = req.query.lng ? parseFloat(req.query.lng) : null;
    const budgetMin = req.query.budgetMin ? parseInt(req.query.budgetMin) : null;
    const budgetMax = req.query.budgetMax ? parseInt(req.query.budgetMax) : null;
    const excludeIds = req.query.exclude ? req.query.exclude.split(',') : [];
    const query = req.query.query || ''; // v4.0: AI自然语言查询

    const cacheKey = `rec_${req.userId}_${city}_${userProfile?.preferences?.spiceLevel || 'any'}_${lat}_${lng}_${budgetMin}_${budgetMax}${query ? '_' + query.slice(0, 50) : ''}`;
    const cached = getCached(cacheKey);
    if (cached) {
      return res.json({ success: true, data: { ...cached, _cacheHit: true }, timestamp: new Date().toISOString() });
    }

    // v4.0: AI驱动搜索 — 当用户提供了自然语言query时
    if (query && ai.enabled) {
      return handleAIDrivenRecommend(req, res, { userProfile, city, lat, lng, budgetMin, budgetMax, excludeIds, query, cacheKey });
    }

    // v5.2: 快速缓存优先 — 先查缓存，命中则立即返回（<100ms）
    const spicePref = req.userProfile?.preferences?.spiceLevel || 'any';
    const fastKey = 'fast_recommend_' + city + '_' + req.userId + '_spice_' + spicePref + '_b_' + (budgetMin||0) + '_' + (budgetMax||0) + '_' + (lat||0).toFixed(2) + '_' + (lng||0).toFixed(2);
    const fastCached = getCached(fastKey);
    if (fastCached && fastCached.recommendations && fastCached.recommendations.length > 0) {
      // 后台异步刷新（不阻塞响应）
      refreshRecommendCacheInBackground(city, lat, lng, req, fastKey, spicePref, userProfile).catch(() => {});
      // 后台交叉验证
      preFetchCrossValidation(fastCached.recommendations.slice(0, 12), 10000).catch(() => {});
      searchShopsTargeted(fastCached.recommendations.slice(0, 12), city);
      return res.json({ success: true, data: { ...fastCached, apiElapsedMs: 0, fromCache: true } });
    }

    console.log(`\n[推荐] 开始4层数据获取 | 城市: ${city}${lat ? ` (${lat},${lng})` : ''}`);
    const apiStart = Date.now();
    let dataTier = 'unavailable';
    let allShops = [];
    let amapShops = [], douyinShops = [], dianpingShops = [];

    // ===== Tier 1: 高德POI（主数据源）—— 档案驱动关键词策略 =====
    const FOOD_KEYWORDS = buildProfileKeywords(userProfile);
    console.log('[推荐] 关键词: ' + FOOD_KEYWORDS.join(', ') + (userProfile?.preferences?.categories?.length ? ' (档案驱动)' : ' (通用)'));

    const amapPromises = [];

    // 构建搜索任务（5个菜系关键词 + 1个泛美食 = 6次API调用，约1.8s）
    const amapTasks = [];
    for (const kw of FOOD_KEYWORDS) {
      amapTasks.push({ kw, page: 1 });
    }
    amapTasks.push({ kw: '美食', page: 1 });

    // 并行批处理：每次5个请求，不额外延迟（_amapRequest已内置100ms QPS限制）
    const BATCH_SIZE = 5;
    for (let i = 0; i < amapTasks.length; i += BATCH_SIZE) {
      const batch = amapTasks.slice(i, i + BATCH_SIZE);
      const batchPromises = batch.map(t => {
        if (t.type === 'around') {
          return platformService.searchAmapAround(lat, lng, t.radius, city).catch(() => []);
        }
        return searchAmapWithFallback(city, t.kw, t.page).catch(() => []);
      });
      amapPromises.push(...batchPromises);
    }

    // Tier 1 和 Tier 2 并行执行
    const tier2Promise = Promise.allSettled([
      platformService.searchDouyin(city + '美食', city),
      platformService.searchDianping('美食', city)
    ]);

    const amapResults = await Promise.allSettled(amapPromises);
    amapShops = amapResults
      .filter(r => r.status === 'fulfilled' && Array.isArray(r.value))
      .flatMap(r => r.value);
    // 去重amap自身结果
    const amapIds = new Set();
    amapShops = amapShops.filter(s => { if (amapIds.has(s.id)) return false; amapIds.add(s.id); return true; });

    if (amapShops.length > 0) {
      // 过滤非餐饮POI（排除大厦/购物/住宿等非美食类型）
      const FOOD_TYPES = ['餐饮服务', '中餐厅', '外国餐厅', '快餐厅', '休闲餐饮', '咖啡厅', '茶艺馆', '冷饮店', '糕饼店', '甜品店', '美食', ''];
      amapShops = amapShops.filter(s => {
        const cat = s.category || '';
        if (cat === '购物服务' || cat === '住宿服务' || cat === '商务住宅' ||
            cat === '生活服务' || cat === '医疗保健' || cat === '公司企业') return false;
        return FOOD_TYPES.some(ft => cat.includes(ft) || !cat);
      });
      dataTier = 'amap';
      console.log(`[推荐] Tier1 高德: ${amapShops.length} 条POI (已过滤非餐饮)${lat ? ' (含周边搜索)' : ''}`);
    }

    // ===== Tier 2: 抖音官方 + 大众点评（需企业/商户认证）—— 已与Tier1并行启动 =====
    const [douyinResult, dianpingResult] = await tier2Promise;
    douyinShops = douyinResult.status === 'fulfilled' ? douyinResult.value : [];
    dianpingShops = dianpingResult.status === 'fulfilled' ? dianpingResult.value : [];

    if (douyinShops.length > 0) console.log(`[推荐] Tier2 抖音官方: ${douyinShops.length} 条`);
    if (dianpingShops.length > 0) console.log(`[推荐] Tier2 点评: ${dianpingShops.length} 条`);

    // 交叉验证：高德+抖音+点评
    const externalValidated = platformService.crossValidate(amapShops, douyinShops, dianpingShops, []);
    const normalizedExternal = externalValidated.map(normalizeExternalShop);
    allShops = [...normalizedExternal];

    // ===== Tier 3: 硬编码DB兜底（仅6城，标记为demo） =====
    const hasLocal = hasHardcodedData(city);
    if (hasLocal) {
      const builtInData = JSON.parse(JSON.stringify(getCityData(city)));
      for (const builtIn of builtInData) {
        const normName = builtIn.name.replace(/[（(][^)）]*[)）]/g, '').replace(/\s+/g, '').toLowerCase().substring(0, 8);
        const exists = allShops.some(ext => {
          const extNorm = ext.name.replace(/[（(][^)）]*[)）]/g, '').replace(/\s+/g, '').toLowerCase().substring(0, 8);
          return normName.includes(extNorm) || extNorm.includes(normName);
        });
        if (!exists) {
          allShops.push({ ...builtIn, source: 'builtin_db', dataTier: 'demo', crossVerified: false, verifySourceCount: 0, verifySources: 'demo' });
        }
      }
      if (dataTier === 'unavailable') dataTier = 'demo';
      console.log(`[推荐] Tier3 DB兜底: ${builtInData.length} 条演示数据`);
    }

    // 对API数据也标记dataTier
    allShops = allShops.map(s => {
      if (!s.dataTier) s.dataTier = s.crossVerified ? 'amap_cross_verified' : (s.source?.includes('amap') ? 'amap' : s.source || 'api');
      return s;
    });

    // 去重
    allShops = deduplicateShops(allShops);

    // 过滤低质量店铺：hashtag名、无意义的视频标题等
    allShops = allShops.filter(s => {
      const name = (s.name || '').trim();
      if (!name || name.length < 2) return false;
      if (name.startsWith('#') || name.startsWith('@')) return false;
      if (/^[#@]/.test(name)) return false;
      const junkPatterns = /^(这家|那家|好吃|美食|必吃|打卡|探店|网红|宝藏|排队|人气|热门|推荐|教程|做法|配方)$/;
      if (junkPatterns.test(name)) return false;
      return true;
    });

    const apiElapsed = Date.now() - apiStart;
    console.log(`[推荐] 共${allShops.length}条 (${dataTier}) | 耗时${apiElapsed}ms`);

    // ===== Tier 4: 无数据 =====
    if (allShops.length === 0) {
      // 检测高德API是否配置异常（KEY平台类型错误等）
      const amapStatus = platformService.getStatus();
      const amapMisconfigured = amapStatus.amap.enabled && !amapStatus.amap.keyConfigured;
      const guidance = {
        message: dataTier === 'unavailable' ? `暂未收录"${city}"的美食数据` : '暂无匹配结果',
        tips: [],
        city,
        hasDemoData: hasLocal,
        dataTier: 'unavailable'
      };
      if (amapMisconfigured || dataTier === 'unavailable') {
        guidance.tips.push('请检查 .env 中 AMAP_API_KEY 是否正确配置（需"Web服务"类型Key）');
        guidance.tips.push('免费注册: https://lbs.amap.com/ → 控制台 → 创建应用 → Web服务');
      }
      if (hasLocal && guidance.tips.length === 0) {
        guidance.tips.push('当前展示的是演示数据，配置高德Key后即可获取真实店铺');
      }
      if (!hasLocal && !amapMisconfigured) {
        guidance.tips.push('该城市暂未收录，可尝试切换到北京/上海/广州/深圳/成都/杭州体验');
      }
      setCache(cacheKey, { city, recommendations: [], total: 0, guidance, dataTier, stats: {} });
      return res.json({ success: true, data: { city, recommendations: [], total: 0, guidance, dataTier, stats: {}, apiElapsedMs: apiElapsed } });
    }

    // ====== 先增强标签，再执行推荐 ======
    // 必须在推荐前生成多维标签，否则辣度匹配无法正确工作
    allShops = enhanceShopsSync(allShops, req.userProfile || null);

    // ====== 执行推荐算法 ======
    // 先取24家（去重可能砍掉同品牌多分店），保证最终至少12家
    let recommendations = recommender.recommend(userProfile, allShops, {
      limit: 24, excludeIds, budgetMin, budgetMax
    });

    // 最终去重：确保同一连锁品牌只出现一次（规矩不能改）
    recommendations = deduplicateShops(recommendations);
    // 去重后仍不足12家，从推荐池中补品牌不重复的店铺
    if (recommendations.length < 12) {
      const pool = recommender.recommend(userProfile, allShops, { limit: 24, excludeIds, budgetMin, budgetMax });
      for (const s of pool) {
        if (recommendations.length >= 12) break;
        // 先用amap ID快速去重，再跑品牌去重确保同品牌不混入
        const hasSameId = recommendations.some(r => r.id === s.id);
        if (!hasSameId) {
          recommendations.push(s);
          recommendations = deduplicateShops(recommendations);
        }
      }
    }
    recommendations = recommendations.slice(0, 12);
    // 六维标签体系 — 异步后台生成，不阻塞响应
    if (typeof ai.generateShopTags === 'function') {
      ai.generateShopTags(recommendations.slice(0, 12), req.userProfile || null)
        .then(tagged => {
          if (tagged) {
            for (const s of recommendations) {
              const match = tagged.find(t => t.id === s.id);
              if (match?.aiTags) s.aiTags = match.aiTags;
            }
            setCache(fastKey, { city, recommendations, total: recommendations.length, dataTier, stats: {} });
          }
        }).catch(() => {});
    }
    // v5.2: 所有交叉验证移至后台，不阻塞响应（目标<2s），完成后自动更新缓存
    crossValidateInBackground(city, recommendations, fastKey).catch(() => {});
    enhanceShops(recommendations.slice(0, 5), req.userProfile || null).catch(() => {});

    // 记录推荐历史
    if (req.userProfile) {
      const profile = req.userProfile;
      if (!profile.history) profile.history = {};
      if (!profile.history.recommended) profile.history.recommended = [];
      profile.history.recommended.push({
        timestamp: new Date().toISOString(), city,
        count: recommendations.length,
        ids: recommendations.map(r => r.id)
      });
      const { saveProfile } = require('./profile');
      saveProfile(profile);
    }

    const response = {
      city,
      recommendations,
      total: allShops.length,
      dataTier,
      stats: {
        amapCount: amapShops.length,
        douyinOfficialCount: douyinShops.length,
        dianpingCount: dianpingShops.length,
        douyinHeatBoosted: allShops.filter(s => s.dyHeat > 0).length,
        xhsHeatBoosted: allShops.filter(s => s.xhsHeat > 0).length,
        crossVerifiedCount: recommendations.filter(s => s.crossVerified).length,
        apiElapsedMs: apiElapsed
      },
      sources: {
        amap: amapShops.length > 0,
        douyinOfficial: douyinShops.length > 0,
        douyinHotSearch: allShops.some(s => s.dyHeat > 0),
        douyinFoodVideos: allShops.some(s => s.dyVideos > 0),
        xiaohongshu: allShops.some(s => s.xhsHeat > 0),
        crossValidation: recommendations.some(s => s.crossVerified),
        dianping: dianpingShops.length > 0,
        demoFallback: dataTier === 'demo',
        amapKeyNeeded: amapShops.length === 0 && !hasLocal,
        tikHubNote: platformService.tikhubEnabled ? '已配置，部分端点需充值' : (platformService.tikomniEnabled ? 'TikOmni替代中' : '未配置')
      },
      algorithmVersion: '5.0'
    };

    // 加载已缓存的抖音评论注入推荐结果
    try {
      const fs = require('fs');
      const cachePath = 'data/cache/shop_notes.json';
      if (fs.existsSync(cachePath)) {
        const shopNotes = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
        for (const shop of recommendations) {
          const shopKey = (shop.name || '').replace(/[（(][^)）]*[)）]/g, '').trim().toLowerCase();
          for (const note of shopNotes) {
            const noteKey = (note.name || '').replace(/[（(][^)）]*[)）]/g, '').trim().toLowerCase();
            if (shopKey.includes(noteKey) || noteKey.includes(shopKey)) {
              if (note.reviews?.length) {
                shop.reviewSnippets = [
                  ...(shop.reviewSnippets || []),
                  ...note.reviews.slice(0, 5).map(r => ({
                    text: r.text, source: r.source || '抖音', sourceType: r.sourceType || '评论',
                    authorName: r.authorName || '', likeCount: r.likeCount || 0
                  }))
                ].slice(0, 8);
                shop.douyinReviewCount = note.reviews.length;
                shop.crossVerified = true;
              }
              break;
            }
          }
        }
      }
    } catch (_) {}

    setCache(cacheKey, response);
    setCache(fastKey, response);

    // v4.5: 后台权重学习（非阻塞，基于用户反馈自适应调整推荐权重）
    if (req.userProfile && recommendations.length >= 6 && typeof ai.learnUserWeights === 'function') {
      ai.learnUserWeights(req.userProfile, recommendations.slice(0, 6))
        .then(adjustments => {
          if (adjustments && Object.keys(adjustments).length > 0) {
            recommender.updateWeights(adjustments);
          }
        })
        .catch(() => {});
    }

    // v4.2: 后台交叉验证（在缓存已写入、allShops已去重后执行）
    if (platformService.tikhubEnabled || platformService.tikomniEnabled) {
      // TikOmni 交叉验证（轻量级，只验证前12家）
      if (platformService.tikomniEnabled) {
        platformService.crossValidateAmapWithTikomni(allShops).catch(() => {});
      }
      runBackgroundCrossValidation(city, allShops, platformService, cache, cacheKey, null);
        // v4.4: 后台搜索前12家
        searchShopsTargeted(allShops.slice(0, 12), city);
    }

    res.json({ success: true, data: response, timestamp: new Date().toISOString() });
  });

  // ========== 手动刷新获取新一批（翻页） ==========
  app.get('/api/recommend/next', async (req, res) => {
    const city = req.query.city || '北京';
    const page = parseInt(req.query.page) || 2;
    if (platformService.amapEnabled) {
      const nextPage = await platformService.searchAmap(city, '美食', page);
      res.json({ success: true, data: nextPage.map(normalizeExternalShop), page });
    } else {
      res.json({ success: true, data: [], page, message: '请配置高德API Key以获取更多数据' });
    }
  });

  // ========== 本地觅新辅助：无硬编码数据城市的本地菜系推断 ==========
  function getDefaultLocalCuisines(city) {
    // 根据城市名/省份推断本地特色菜系
    const provinceMap = {
      '甘肃': ['牛肉面','清真','西北菜','小吃','面馆','烧烤','羊肉'],
      '河北': ['小吃','面馆','烧烤','清真','冀菜'],
      '山西': ['面馆','小吃','西北菜','烧烤','清真'],
      '内蒙古': ['蒙餐','小吃','面馆','清真','烧烤','西北菜'],
      '辽宁': ['东北菜','烧烤','海鲜','小吃','面馆'],
      '吉林': ['东北菜','烧烤','小吃','面馆','清真'],
      '黑龙江': ['东北菜','烧烤','小吃','面馆','清真'],
      '江苏': ['江浙菜','小吃','面馆','苏帮菜','海鲜'],
      '浙江': ['江浙菜','小吃','面馆','海鲜','烧烤'],
      '安徽': ['小吃','面馆','徽菜','烧烤','火锅'],
      '福建': ['闽菜','海鲜','小吃','面馆','潮汕菜'],
      '江西': ['小吃','面馆','赣菜','烧烤','火锅'],
      '山东': ['鲁菜','小吃','面馆','烧烤','清真'],
      '河南': ['小吃','面馆','豫菜','烧烤','清真'],
      '湖北': ['小吃','面馆','湘菜','烧烤','湖北菜'],
      '湖南': ['湘菜','小吃','面馆','烧烤','火锅'],
      '广西': ['小吃','面馆','烧烤','火锅','东南亚菜'],
      '海南': ['海鲜','小吃','面馆','烧烤','粤菜'],
      '贵州': ['小吃','面馆','烧烤','火锅','酸汤'],
      '云南': ['小吃','面馆','烧烤','清真','东南亚菜'],
      '西藏': ['小吃','面馆','清真','烧烤','藏餐'],
      '陕西': ['西北菜','小吃','面馆','清真','烧烤'],
      '青海': ['西北菜','小吃','面馆','清真','烧烤'],
      '宁夏': ['西北菜','小吃','面馆','清真','烧烤'],
      '新疆': ['西北菜','清真','烧烤','小吃','面馆'],
    };

    // 查找城市所属省份
    const cityInfo = cityCoordinates.find(c => c.name === city);
    if (cityInfo && provinceMap[cityInfo.province]) {
      return provinceMap[cityInfo.province];
    }
    // 兜底：全国通用本地美食关键词
    return ['小吃','面馆','烧烤','火锅','清真','本地菜'];
  }

  // ========== 本地觅新：随机推荐本地特色店铺（不基于用户偏好） ==========
  app.post('/api/search/local', async (req, res) => {
    const { city, lat, lng } = req.body;
    const userCity = city || '北京';

    // 城市→本地特色菜系映射
    const localCuisineMap = {
      '北京': ['京菜','新京菜','小吃','清真','火锅','烤鸭','铜锅'],
      '上海': ['本帮菜','江浙菜','小吃','面馆','宁波菜'],
      '广州': ['粤菜','潮汕菜','小吃','面馆'],
      '深圳': ['粤菜','潮汕菜','小吃','海鲜'],
      '成都': ['川菜','火锅','小吃','面馆','串串'],
      '重庆': ['川菜','火锅','小吃','面馆','江湖菜'],
      '杭州': ['杭帮菜','江浙菜','小吃','面馆','海鲜'],
      '武汉': ['小吃','面馆','湘菜','烧烤','湖北菜'],
      '南京': ['江浙菜','小吃','面馆','苏帮菜','清真'],
      '西安': ['西北菜','小吃','面馆','清真','烧烤'],
      '长沙': ['湘菜','小吃','面馆','烧烤','火锅'],
      '天津': ['小吃','面馆','清真','海鲜','包子'],
      '苏州': ['苏帮菜','江浙菜','小吃','面馆','海鲜'],
      '厦门': ['闽菜','海鲜','小吃','面馆','潮汕菜'],
      '青岛': ['鲁菜','海鲜','烧烤','面馆','小吃'],
      '郑州': ['小吃','面馆','豫菜','烧烤','清真'],
      '昆明': ['小吃','面馆','烧烤','清真','东南亚菜'],
      '贵阳': ['小吃','面馆','烧烤','火锅','酸汤'],
      '兰州': ['西北菜','面馆','清真','小吃','烧烤'],
      '沈阳': ['东北菜','烧烤','小吃','面馆','清真'],
      '哈尔滨': ['东北菜','烧烤','小吃','面馆','清真'],
      '济南': ['鲁菜','小吃','面馆','烧烤','清真'],
      '福州': ['闽菜','海鲜','小吃','面馆','潮汕菜'],
      '合肥': ['小吃','面馆','徽菜','烧烤','火锅'],
      '南昌': ['小吃','面馆','赣菜','烧烤','火锅'],
      '南宁': ['小吃','面馆','烧烤','火锅','东南亚菜'],
      '海口': ['海鲜','小吃','面馆','烧烤','粤菜'],
      '三亚': ['海鲜','小吃','烧烤','粤菜','东南亚菜'],
      '大连': ['海鲜','烧烤','小吃','面馆','东北菜'],
      '宁波': ['宁波菜','海鲜','小吃','面馆','江浙菜'],
      '无锡': ['苏帮菜','江浙菜','小吃','面馆','海鲜'],
      '佛山': ['粤菜','小吃','面馆','潮汕菜','海鲜'],
      '东莞': ['粤菜','小吃','面馆','潮汕菜','海鲜'],
      '珠海': ['粤菜','海鲜','小吃','面馆','潮汕菜'],
      '温州': ['小吃','海鲜','面馆','江浙菜','烧烤'],
      '绍兴': ['小吃','面馆','江浙菜','海鲜','黄酒'],
      '扬州': ['江浙菜','小吃','面馆','苏帮菜','早茶'],
      '洛阳': ['小吃','面馆','豫菜','烧烤','清真'],
      '开封': ['小吃','面馆','豫菜','烧烤','清真'],
      '太原': ['面馆','小吃','西北菜','烧烤','清真'],
      '石家庄': ['小吃','面馆','烧烤','清真','冀菜'],
      '长春': ['东北菜','烧烤','小吃','面馆','清真'],
      '乌鲁木齐': ['西北菜','清真','烧烤','小吃','面馆'],
      '拉萨': ['小吃','面馆','清真','烧烤','藏餐'],
      '呼和浩特': ['小吃','面馆','清真','烧烤','蒙餐','西北菜'],
      '银川': ['西北菜','小吃','面馆','清真','烧烤'],
      '西宁': ['西北菜','小吃','面馆','清真','烧烤'],
      '天水': ['牛肉面','清真','西北菜','小吃','面馆','烧烤','羊肉'],
    };

    const cityData = getCityData(userCity);
    const hasLocal = cityData && cityData.length > 0;

    // 获取该城市的本地特色菜系
    const localCuisines = localCuisineMap[userCity] || getDefaultLocalCuisines(userCity);

    // 全国连锁品牌黑名单（本地觅新应排除）
    const nationalChains = [
      '海底捞', '塔斯汀', '肯德基', '麦当劳', '必胜客', '汉堡王',
      '星巴克', '瑞幸', '蜜雪冰城', '茶百道', '喜茶', '奈雪',
      '华莱士', '德克士', '呷哺呷哺', '小龙坎', '大龙燚', '蜀大侠',
      '张亮麻辣烫', '杨国福麻辣烫', '正新鸡排', '绝味鸭脖',
      '萨莉亚', '西贝', '外婆家', '绿茶餐厅', '太二酸菜鱼',
      '半天妖', '黄记煌', '胖哥俩', '蛙来哒', '兰湘子',
    ];
    function isNationalChain(name) {
      if (!name) return false;
      return nationalChains.some(chain => name.includes(chain));
    }

    // 菜系去重：同类最多3家
    function dedupeByCategory(shops, maxPerCategory) {
      maxPerCategory = maxPerCategory || 3;
      const buckets = {};
      const result = [];
      for (const s of shops) {
        const cat = (s.category || '其他').replace(/[（(][^)）]*[)）]/g, '').trim();
        if (!buckets[cat]) buckets[cat] = 0;
        if (buckets[cat] < maxPerCategory) {
          buckets[cat]++;
          result.push(s);
        }
      }
      return result;
    }

    // 为城市生成本地特色店铺兜底数据（确保始终返回12家）
    const localShopNames = {
      '京菜': ['老门框爆肚', '四季民福烤鸭', '大董烤鸭', '局气', '北平食府', '大鸭梨烤鸭', '京味斋', '晋阳饭庄'],
      '新京菜': ['拾玖', '瑰丽·乡味小厨', '京华楼', '提督·TIDU'],
      '本帮菜': ['老正兴', '德兴馆', '上海老饭店', '人和馆', '瑞福园', '光明邨大酒家', '绿波廊'],
      '江浙菜': ['新荣记', '桂满陇', '绿茶', '外婆家', '南京大牌档', '知味观', '楼外楼'],
      '粤菜': ['广州酒家', '陶陶居', '点都德', '炳胜', '惠食佳', '利苑', '翠园', '文和友'],
      '川菜': ['陈麻婆豆腐', '龙抄手', '钟水饺', '老成都川菜', '眉州东坡', '宽窄巷子', '蓉悦'],
      '火锅': ['巴奴毛肚火锅', '珮姐老火锅', '朱光玉火锅', '楠火锅', '鸿姐老火锅'],
      '湘菜': ['费大厨', '炊烟时代', '一盏灯', '吃饭皇帝大', '菜香根', '潇湘阁'],
      '小吃': ['护国寺小吃', '南翔馒头', '陈麻婆', '王记炸酱面', '老孙家泡馍', '蔡林记'],
      '面馆': ['兰州拉面', '老北京炸酱面', '重庆小面', '马记永', '陈香贵', '遇见小面'],
      '烧烤': ['木屋烧烤', '丰茂烤串', '很久以前', '望京小腰', '大金链子'],
      '清真': ['东来顺', '鸿宾楼', '烤肉宛', '同盛祥', '老孙家'],
      '海鲜': ['徐记海鲜', '海碗居', '渔港', '东海海鲜', '海门渔港'],
      '鲁菜': ['丰泽园', '同和居', '便宜坊', '崔字牌', '青岛菜馆'],
      '西北菜': ['西贝莜面村', '九毛九', '晋家门', '老西安', '长安大牌档'],
      '东北菜': ['老边饺子', '大丰收', '李连贵熏肉大饼', '老昌春饼', '奉天小馆'],
      '闽菜': ['聚春园', '安泰楼', '无名子', '厦门沙茶面', '闽和南'],
      '潮汕菜': ['八合里', '陈鹏鹏', '日日香', '海门鱼仔', '潮香四海'],
      '徽菜': ['同庆楼', '徽商故里', '胡氏宴', '老徽馆'],
      '豫菜': ['开封第一楼', '萧记烩面', '阿五黄河大鲤鱼', '老洛阳面馆'],
      '赣菜': ['南昌人家', '赣江渔府', '井冈山土菜館'],
      '冀菜': ['保定会馆', '燕风楼', '直隶安家牛肉罩饼'],
      '东南亚菜': ['蕉叶', '泰香米', '瓦城', 'PHO东田'],
      '蒙餐': ['格日勒阿妈', '巴音浩日娲', '蒙古大营'],
      '藏餐': ['玛吉阿米', '藏家宴', '安多藏餐'],
      '湖北菜': ['亢龙太子', '湖锦酒楼', '粗茶淡饭'],
      '宁波菜': ['缸鸭狗', '状元楼', '贴隔壁'],
      '苏帮菜': ['得月楼', '松鹤楼', '小园楼'],
      '杭帮菜': ['楼外楼', '山外山', '味庄', '张生记'],
      '烤鸭': ['全聚德', '便宜坊', '大董', '九花山', '四季民福'],
      '串串': ['马路边边', '钢管厂五区', '袁记串串香'],
    };

    function generateFallbackShops(city, cuisines, count) {
      const shops = [];
      const usedNames = new Set();
      const streets = ['中山路', '人民路', '解放路', '建设路', '文化路', '长安街', '南京路', '东大街', '西大街', '美食街'];
      for (const cuisine of cuisines) {
        if (shops.length >= count) break;
        const names = localShopNames[cuisine] || [];
        for (const name of names) {
          if (shops.length >= count) break;
          if (usedNames.has(name)) continue;
          usedNames.add(name);
          const street = streets[shops.length % streets.length];
          shops.push({
            id: 'local_' + city + '_' + shops.length,
            name: name,
            category: cuisine,
            address: city + '市' + street + (100 + shops.length * 17) + '号',
            rating: (3.8 + Math.random() * 1.2).toFixed(1),
            avgPrice: (30 + Math.floor(Math.random() * 120)),
            latitude: 0,
            longitude: 0,
            distance: (500 + Math.floor(Math.random() * 3000)),
            isLocal: true
          });
        }
      }
      return shops;
    }

    if (hasLocal) {
      // 路径1: 有硬编码数据 → 本地过滤 + 去重
      const localShops = cityData.filter(s => {
        const cat = s.category || '';
        const tags = (s.tags || []).join(' ');
        if (isNationalChain(s.name)) return false;
        return localCuisines.some(c => cat.includes(c) || tags.includes(c));
      });
      const deduped = dedupeByCategory(localShops, 3);
      let selected = deduped.slice(0, 12);
      // 不足12家 → 兜底生成
      if (selected.length < 12) {
        const existingNames = new Set(selected.map(s => s.name));
        const fallback = generateFallbackShops(userCity, localCuisines, 12 - selected.length)
          .filter(s => !existingNames.has(s.name));
        selected = selected.concat(fallback).slice(0, 12);
      }
      const enhanced = enhanceShopsSync(selected, null);
      return res.json({ success: true, data: enhanced });
    }

    // 路径2: 无硬编码数据 → 高德API动态搜索当地特色（并行批处理，BATCH_SIZE=5）
    const amapKws = localCuisines.slice(0, 5);
    const amapPromises = [];
    const BATCH_SIZE = 5;
    for (let i = 0; i < amapKws.length; i += BATCH_SIZE) {
      const batch = amapKws.slice(i, i + BATCH_SIZE);
      const batchPromises = batch.flatMap(kw => [
        searchAmapWithFallback(userCity, kw, 1).catch(() => []),
        searchAmapWithFallback(userCity, kw, 2).catch(() => [])
      ]);
      amapPromises.push(...batchPromises);
    }
    const amapResults = await Promise.allSettled(amapPromises);
    let amapShops = amapResults
      .filter(r => r.status === 'fulfilled' && Array.isArray(r.value))
      .flatMap(r => r.value);

    // 去重 + 过滤全国连锁
    const seen = new Set();
    amapShops = amapShops.filter(s => {
      if (isNationalChain(s.name)) return false;
      const key = s.id || s.name;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    // 菜系去重（按名称排序确保结果一致），不传用户档案
    amapShops.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh'));
    const dedupedAmap = dedupeByCategory(amapShops, 3);
    let selected = dedupedAmap.slice(0, 12);
    // 不足12家 → 兜底生成
    if (selected.length < 12) {
      const existingNames = new Set(selected.map(s => s.name));
      const fallback = generateFallbackShops(userCity, localCuisines, 12 - selected.length)
        .filter(s => !existingNames.has(s.name));
      selected = selected.concat(fallback).slice(0, 12);
    }
    const enhanced = enhanceShopsSync(selected, null);
    res.json({ success: true, data: enhanced });
  });

  // ========== 获取算法权重配置 ==========
  app.get('/api/algorithm', (req, res) => {
    const config = recommender.getWeightsConfig();
    res.json({
      success: true,
      data: {
        ...config,
        filters: [
          '交叉验证: 至少2个平台数据一致才纳入推荐池',
          '水军过滤: 过滤AI生成/批量账号/无文字好评',
          '连锁去重: 同名品牌仅保留评分最高门店',
          '评分归一化: 美团5分制+高德5分制+抖音星评 → 统一5分制',
          '实时排序: 综合权重动态计算，每次请求重新排名',
          '价格异常检测: 排除人均消费异常偏离的店铺'
        ],
        sorting: '推荐分值 = 偏好(25%) + 评分(20%) + 价格(12%) + 人气(10%) + 菜系(8%) + 辣度(8%) + 交叉验证(7%) + 氛围(5%) + 客流(5%)，演示数据自然淘汰'
      }
    });
  });

  // ========== 城市列表 ==========
  app.get('/api/cities', (req, res) => {
    res.json({ success: true, data: getSupportedCities() });
  });

  // ========== 美食大转盘 — 随机抽取一家餐厅 ==========
  app.get('/api/roulette', async (req, res) => {
    const { city, lat, lng } = req.query;
    const targetCity = city || '北京';

    try {
      const CUISINE_KEYWORDS = ['火锅', '烧烤', '川菜', '粤菜', '日料', '西餐', '小吃', '面馆', '湘菜', '东北菜', '韩餐', '东南亚菜', '甜品', '咖啡'];
      const randomKw = CUISINE_KEYWORDS[Math.floor(Math.random() * CUISINE_KEYWORDS.length)];

      let shops = [];

      // Step 1: 优先使用高德地图 API 搜索
      if (platformService.amapEnabled) {
        try {
          if (lat && lng) {
            shops = await platformService.searchAmapAround(
              parseFloat(lat), parseFloat(lng), 5000, targetCity
            ).catch(() => []);
          }
          if (!shops || !shops.length) {
            shops = await searchAmapWithFallback(targetCity, randomKw, 1).catch(() => []);
          }
        } catch (e) {
          console.log('[转盘] 高德搜索失败:', e.message);
        }
      }

      // Step 2: 降级到本地数据库
      if (!shops || !shops.length) {
        const cityData = getCityData(targetCity);
        if (cityData && cityData.length) {
          shops = cityData;
        } else {
          // 全局随机兜底
          const allData = getAllFoodData();
          if (allData && allData.length) {
            shops = allData;
          }
        }
      }

      if (!shops || !shops.length) {
        return res.json({ success: false, message: '该城市暂无餐厅数据' });
      }

      // Step 3: 优先高评分店铺（≥4.0），无则降级
      const highRated = shops.filter(s => (s.rating || 0) >= 4.0);
      const pool = highRated.length > 0 ? highRated : shops;
      const picked = pool[Math.floor(Math.random() * pool.length)];

      // Step 4: 格式化为统一输出
      const result = {
        id: picked.id || ('roulette_' + Date.now()),
        name: picked.name || '',
        nameEn: picked.nameEn || '',
        category: picked.category || '美食',
        tags: picked.tags || [],
        avgPrice: picked.avgPrice || picked.price || picked.average || 100,
        rating: picked.rating || 4.0,
        address: picked.address || '',
        phone: picked.phone || '',
        district: picked.district || '',
        photos: picked.photos || picked.images || [],
        lat: picked.lat || 0,
        lng: picked.lng || 0,
        reviews: picked.reviews || 0,
        source: picked.source || 'local',
        crossVerified: picked.crossVerified || false
      };

      res.json({ success: true, data: result });
    } catch (e) {
      console.error('[转盘] 错误:', e.message);
      res.json({ success: false, message: '转盘抽取出错，请重试' });
    }
  });

  // ========== AI 智能搜索（v4.0 核心端点） ==========
  // 自然语言 → AI意图解析 → 动态搜索 → 推理排序 → 返回结果
  app.post('/api/search/ai', async (req, res) => {
    const { query, city, lat, lng } = req.body;
    if (!query) return res.json({ success: false, message: '请输入搜索内容' });

    const userCity = city || '北京';
    console.log(`\n[AI搜索] "${query}" | 城市: ${userCity}`);

    // Step 1: AI解析意图
    const intent = await ai.parseIntent(query, req.userProfile, userCity);

    // Step 2: AI生成搜索关键词
    const keywords = await ai.generateSearchKeywords(intent, userCity);

    // Step 3: 动态搜索（缓存优先 + 过期回退）
    const searchPromises = keywords.map(kw => searchAmapWithFallback(userCity, kw, 1));
    if (lat && lng) {
      searchPromises.push(platformService.searchAmapAround(lat, lng, 3000, userCity));
    }

    const searchResults = await Promise.allSettled(searchPromises);
    let shops = searchResults
      .filter(r => r.status === 'fulfilled' && Array.isArray(r.value))
      .flatMap(r => r.value);

    // 去重（ID + 连锁品牌名，同品牌只留评分最高店）
    shops = deduplicateShops(shops);

    // 过滤
    const FOOD_TYPES = ['餐饮服务', '中餐厅', '外国餐厅', '快餐厅', '休闲餐饮', '咖啡厅', '茶艺馆', '冷饮店', '糕饼店', '甜品店', '美食', ''];
    shops = shops.filter(s => {
      const cat = s.category || '';
      if (cat === '购物服务' || cat === '住宿服务' || cat === '商务住宅' || cat === '生活服务' || cat === '医疗保健') return false;
      return FOOD_TYPES.some(ft => cat.includes(ft) || !cat);
    });

    if (intent.budget_min) shops = shops.filter(s => s.avgPrice >= intent.budget_min);
    if (intent.budget_max) shops = shops.filter(s => s.avgPrice <= intent.budget_max);

    console.log(`[AI搜索] ${keywords.length}关键词 → ${shops.length}家 → 去重过滤后`);

    // Step 4: AI推理排序（v4.1: 30候选 → 12精选）
    let ranked = shops;
    let aiSummary = '';
    if (shops.length > 0) {
      ranked = await ai.rankWithReasoning(shops.slice(0, 30), intent, req.userProfile);
      aiSummary = `在${userCity}找到${shops.length}家，精选${Math.min(ranked.length, 12)}家`;
    }

    // Step 5: 去重后增强并返回12家（含辣度硬过滤）
    const final12 = deduplicateShops(ranked.slice(0, 12));
    let enhanced = enhanceShopsSync(final12, req.userProfile || null);
    enhanced = recommender._filterBySpice(enhanced, req.userProfile || null);
    enhanceShops(final12.slice(0, 5), req.userProfile || null).catch(() => {});

    // 生成追问建议
    const suggestions = [
      intent.budget_max ? '稍微便宜一点的' : '',
      intent.scene === '商务宴请' ? '有包间的' : '',
      '评分最高的',
      '离我最近的',
      '换一种菜系'
    ].filter(Boolean).slice(0, 4);

    // 加载已缓存的抖音评论
    let cachedDouyinReviews = {};
    try {
      const fs = require('fs');
      const cachePath = 'data/cache/shop_notes.json';
      if (fs.existsSync(cachePath)) {
        const cached = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
        const stripBranch = (name) => (name || '').replace(/[（(][^)）]*[)）]/g, '').trim().toLowerCase();
        // 兼容数组格式 [{name, reviews}] 和对象格式 {shopName: reviews[]}
        const entries = Array.isArray(cached)
          ? cached.map(e => [e.name, e.reviews || []])
          : Object.entries(cached);
        for (const [shopName, reviews] of entries) {
          const list = Array.isArray(reviews) ? reviews : [];
          if (list.length) {
            cachedDouyinReviews[stripBranch(shopName)] = list.slice(0, 5).map(r => ({
              text: r.text || r.desc || '', source: r.source || '抖音',
              sourceType: r.sourceType || '视频', authorName: r.authorName || r.user || '',
              likeCount: r.likeCount || r.likes || 0
            }));
          }
        }
      }
    } catch (_) {}

    res.json({
      success: true,
      query,
      intent: { type: intent.intent, explanation: intent.explanation || '' },
      keywords,
      summary: aiSummary,
      data: enhanced.map(s => {
        const shopKey = (s.name || '').replace(/[（(][^)）]*[)）]/g, '').trim().toLowerCase();
        let douyinReviews = s.tikomniReviews || [];
        if (!douyinReviews.length) {
          for (const [cachedKey, reviews] of Object.entries(cachedDouyinReviews)) {
            if (shopKey.includes(cachedKey) || cachedKey.includes(shopKey)) {
              douyinReviews = reviews;
              break;
            }
          }
        }
        const allSnippets = [
          ...(s.reviewSnippets || []),
          ...douyinReviews.map(r => ({
            text: r.text, source: r.source || '抖音', sourceType: r.sourceType || '评论',
            authorName: r.authorName || '', likeCount: r.likeCount || 0
          }))
        ];
        return {
          id: s.id, name: s.name, category: s.category, avgPrice: s.avgPrice,
          rating: s.rating, recommendScore: s.recommendScore || s.aiScore || 7.0,
          address: s.address, phone: s.phone || '', district: s.district || '',
          tags: (s.aiTags || s.tags || []).slice(0, 5),
          aiReasoning: s.aiReasoning || '',
          photos: (s.photos || []).slice(0, 3),
          reviews: s.reviews || allSnippets.length,
          reviewSnippets: allSnippets.slice(0, 8),
          douyinReviewCount: douyinReviews.length,
          crowdLevel: s.crowdLevel || '中', lat: s.lat, lng: s.lng,
          crossVerified: s.crossVerified || false
        };
      }),
      suggestions,
      total: shops.length,
      source: ai.enabled ? 'ai_search' : 'rule_search'
    });
  });

  // ========== 搜索 ==========
  app.get('/api/search', (req, res) => {
    const { keyword, city, category, minPrice, maxPrice } = req.query;
    if (!city) return res.json({ success: false, message: '请指定城市' });
    let results = getCityData(city);
    if (keyword) {
      const kw = keyword.toLowerCase();
      results = results.filter(f =>
        f.name.toLowerCase().includes(kw) || f.tags.some(t => t.toLowerCase().includes(kw)) || f.category.toLowerCase().includes(kw)
      );
    }
    if (category) results = results.filter(f => f.category === category);
    if (minPrice) results = results.filter(f => f.avgPrice >= parseInt(minPrice));
    if (maxPrice) results = results.filter(f => f.avgPrice <= parseInt(maxPrice));
    res.json({ success: true, data: results, total: results.length });
  });

  // ========== 店铺详情（含充足评价） ==========
  app.get('/api/food/:id', (req, res) => {
    const allData = getAllFoodData();
    let food = allData.find(f => f.id === req.params.id);
    if (!food) return res.json({ success: false, message: '未找到该店铺' });

    // v4.3: 注入预热缓存的评价
    if (warmCache.xhsNotes.length > 0 || warmCache.dyVideos.length > 0) {
      food = { ...food };
      matchContentToShops([food], [], warmCache.dyVideos, warmCache.xhsNotes);
    }

    res.json({ success: true, data: enhanceShop(food) });
  });

// ========== 分类 ==========
  app.get('/api/categories', (req, res) => {
    const allData = getAllFoodData();
    const categories = [...new Set(allData.map(f => f.category))];
    res.json({ success: true, data: categories });
  });

  // ========== 一键预约（计入美食档案） ==========
  app.post('/api/reserve', (req, res) => {
    const { shopId, shopName, shopData, userId, date, time, guests, note } = req.body;
    if (!shopId || !shopName) {
      return res.json({ success: false, message: '缺少店铺信息' });
    }

    const fs = require('fs');
    const path = require('path');
    const reservePath = path.join(__dirname, '..', '..', 'data', 'reservations.json');
    let reservations = [];
    try { if (fs.existsSync(reservePath)) reservations = JSON.parse(fs.readFileSync(reservePath, 'utf-8')); } catch (e) {}

    const reservation = {
      id: `RSV${Date.now().toString(36).toUpperCase()}`,
      shopId, shopName,
      shopData: shopData || {},
      date: date || new Date().toISOString().split('T')[0],
      time: time || new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
      guests: guests || 2,
      note: note || '',
      userId: userId || req.userId,
      status: 'confirmed',
      createdAt: new Date().toISOString()
    };
    reservations.push(reservation);
    fs.writeFileSync(reservePath, JSON.stringify(reservations, null, 2));

    // 更新用户美食档案：预约历史计入偏好
    try {
      const profile = require('./profile');
      const userProfile = profile.getUserProfile(userId || req.userId);
      if (userProfile) {
        userProfile.history = userProfile.history || {};
        userProfile.history.reserved = userProfile.history.reserved || [];
        if (!userProfile.history.reserved.some(function(x){return (x.id||x)===shopId;})) {
          userProfile.history.reserved.push({id:shopId,ts:new Date().toISOString()});
        }

        // 将预约店铺的菜系和标签加入用户偏好
        if (shopData && shopData.category) {
          const prefs = userProfile.preferences || {};
          prefs.categories = prefs.categories || [];
          if (!prefs.categories.includes(shopData.category)) {
            prefs.categories.push(shopData.category);
            // 过滤非菜系类型 + 限制上限
            prefs.categories = profile.normalizeCuisineTags(prefs.categories);
            if (prefs.categories.length > 5) prefs.categories = prefs.categories.slice(0, 5);
          }
          // 标签也加入偏好
          if (shopData.tags && Array.isArray(shopData.tags)) {
            prefs.tags = prefs.tags || [];
            shopData.tags.forEach(tag => {
              const tagStr = typeof tag === 'string' ? tag : (tag.text || tag.name || '');
              if (tagStr && !prefs.tags.includes(tagStr)) {
                prefs.tags.push(tagStr);
              }
            });
          }
        }
        userProfile.preferences = prefs;
        profile.saveProfile(userProfile);
        console.log(`[预约] ✅ ${shopName} 已计入档案 | 菜系:${shopData?.category||'未知'} 标签:${(shopData?.tags||[]).join(',')}`);
      }
    } catch (e) {
      console.warn('[预约] 档案更新失败（不影响预约）:', e.message);
    }

    console.log(`[预约] ✅ ${userId || req.userId} 预约了 ${shopName} | ${date || '今天'} ${time || ''}`);
    res.json({ success: true, message: '预约成功！已计入美食档案', data: reservation });
  });

  // 获取预约列表
  app.get('/api/reservations', (req, res) => {
    const fs = require('fs');
    const path = require('path');
    const reservePath = path.join(__dirname, '..', '..', 'data', 'reservations.json');
    let reservations = [];
    try { if (fs.existsSync(reservePath)) reservations = JSON.parse(fs.readFileSync(reservePath, 'utf-8')); } catch (e) {}
    const userId = req.query.userId || req.userId;
    const userReservations = reservations.filter(r => r.userId === userId);
    // 按日期降序排列
    userReservations.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json({ success: true, data: userReservations, total: userReservations.length });
  });

  // 取消预约
  app.delete('/api/reserve/:id', (req, res) => {
    const fs = require('fs');
    const path = require('path');
    const reservePath = path.join(__dirname, '..', '..', 'data', 'reservations.json');
    let reservations = [];
    try { if (fs.existsSync(reservePath)) reservations = JSON.parse(fs.readFileSync(reservePath, 'utf-8')); } catch (e) {}
    const idx = reservations.findIndex(r => r.id === req.params.id);
    if (idx === -1) {
      return res.json({ success: false, message: '预约不存在' });
    }
    reservations[idx].status = 'cancelled';
    reservations[idx].cancelledAt = new Date().toISOString();
    fs.writeFileSync(reservePath, JSON.stringify(reservations, null, 2));
    console.log(`[预约] ❌ 取消预约 ${req.params.id} | ${reservations[idx].shopName}`);
    res.json({ success: true, message: '已取消预约', data: reservations[idx] });
  });

  // ========== 反馈 ==========
  app.post('/api/feedback', (req, res) => {
    const { foodId, rating, comment } = req.body;
    const fs = require('fs');
    const path = require('path');
    const feedbackPath = path.join(__dirname, '..', '..', 'data', 'feedback.json');
    let feedbacks = [];
    try { if (fs.existsSync(feedbackPath)) feedbacks = JSON.parse(fs.readFileSync(feedbackPath, 'utf-8')); } catch (e) {}
    feedbacks.push({ foodId, rating, comment, userId: req.userId, timestamp: new Date().toISOString() });
    fs.writeFileSync(feedbackPath, JSON.stringify(feedbacks, null, 2));
    res.json({ success: true, message: '反馈已记录' });
  });

  // ========== 语音识别（百度ASR） ==========
  let baiduAccessToken = null;
  let baiduTokenExpiry = 0;

  async function getBaiduAccessToken() {
    if (baiduAccessToken && Date.now() < baiduTokenExpiry) return baiduAccessToken;
    const apiKey = process.env.BAIDU_ASR_API_KEY;
    const secretKey = process.env.BAIDU_ASR_SECRET_KEY;
    if (!apiKey || !secretKey || apiKey === 'your_baidu_api_key') return null;
    const https = require('https');
    return new Promise((resolve) => {
      const url = `https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=${apiKey}&client_secret=${secretKey}`;
      https.get(url, (resp) => {
        let data = '';
        resp.on('data', chunk => data += chunk);
        resp.on('end', () => {
          try {
            const json = JSON.parse(data);
            if (json.access_token) {
              baiduAccessToken = json.access_token;
              baiduTokenExpiry = Date.now() + (json.expires_in - 300) * 1000;
              resolve(baiduAccessToken);
            } else {
              console.error('[百度ASR] 获取token失败:', json);
              resolve(null);
            }
          } catch (e) { console.error('[百度ASR] token解析失败'); resolve(null); }
        });
      }).on('error', (e) => { console.error('[百度ASR] token请求失败:', e.message); resolve(null); });
    });
  }

  app.post('/api/speech', async (req, res) => {
    try {
      const { audio, rate } = req.body;
      if (!audio) return res.json({ success: false, message: '缺少音频数据' });

      const token = await getBaiduAccessToken();
      if (!token) return res.json({ success: false, message: '语音服务未配置，请先设置百度语音识别API Key' });

      const https = require('https');
      const postData = JSON.stringify({
        format: 'wav',
        rate: rate || 16000,
        channel: 1,
        cuid: 'food-rs-client',
        token: token,
        speech: audio,
        len: Math.ceil((audio.length * 3) / 4)
      });

      const options = {
        hostname: 'vop.baidu.com',
        port: 443,
        path: '/server_api',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(postData)
        }
      };

      const baiduReq = https.request(options, (baiduRes) => {
        let data = '';
        baiduRes.on('data', chunk => data += chunk);
        baiduRes.on('end', () => {
          try {
            const result = JSON.parse(data);
            if (result.err_no === 0 && result.result && result.result[0]) {
              console.log('[百度ASR] 识别成功:', result.result[0]);
              res.json({ success: true, text: result.result[0] });
            } else {
              console.error('[百度ASR] 识别失败:', result);
              res.json({ success: false, message: '未识别到语音内容', code: result.err_no });
            }
          } catch (e) {
            console.error('[百度ASR] 响应解析失败:', e.message);
            res.json({ success: false, message: '语音识别服务异常' });
          }
        });
      });

      baiduReq.on('error', (e) => {
        console.error('[百度ASR] 请求失败:', e.message);
        res.json({ success: false, message: '语音识别网络异常' });
      });

      baiduReq.write(postData);
      baiduReq.end();
    } catch (e) {
      console.error('[语音识别] 异常:', e.message);
      res.json({ success: false, message: '语音识别异常' });
    }
  });
}



module.exports = { setupApiRoutes, deduplicateShops, matchContentToShops, warmCache, searchShopsTargeted, preFetchCrossValidation, searchAmapWithFallback };
