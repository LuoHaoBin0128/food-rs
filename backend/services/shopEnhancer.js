// ========== 店铺数据增强服务 v5.0 ==========
// 基于店铺真实数据生成多平台套餐（抖音团购 + 美团套餐）

// 基于菜系分类的占位照片
const categoryPhotoMap = {
  '火锅': [
    'https://images.unsplash.com/photo-1555126634-323283e090fa?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1617196034796-73dfa7b1fd56?w=600&h=400&fit=crop'
  ],
  '川菜': [
    'https://images.unsplash.com/photo-1563245372-f21724e3856d?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1577805941674-e3a8a4c4e8b9?w=600&h=400&fit=crop'
  ],
  '粤菜': [
    'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1569058242253-92a9c755a0ec?w=600&h=400&fit=crop'
  ],
  '京菜': [
    'https://images.unsplash.com/photo-1582452919408-aca2b1e8bc9e?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=600&h=400&fit=crop'
  ],
  '新京菜': [
    'https://images.unsplash.com/photo-1582452919408-aca2b1e8bc9e?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1544025162-d76694265947?w=600&h=400&fit=crop'
  ],
  '本帮菜': [
    'https://images.unsplash.com/photo-1563245372-f21724e3856d?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=600&h=400&fit=crop'
  ],
  '江浙菜': [
    'https://images.unsplash.com/photo-1559847844-5315695dadae?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1569058242253-92a9c755a0ec?w=600&h=400&fit=crop'
  ],
  '宁波菜': [
    'https://images.unsplash.com/photo-1559737558-2f5a35f4523b?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1559847844-5315695dadae?w=600&h=400&fit=crop'
  ],
  '潮汕菜': [
    'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1569058242253-92a9c755a0ec?w=600&h=400&fit=crop'
  ],
  '顺德菜': [
    'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1569058242253-92a9c755a0ec?w=600&h=400&fit=crop'
  ],
  '小吃': [
    'https://images.unsplash.com/photo-1562967914-608f82629710?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=600&h=400&fit=crop'
  ],
  '日料': [
    'https://images.unsplash.com/photo-1579027989536-b7b1f875659b?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1553621042-f6e147245754?w=600&h=400&fit=crop'
  ],
  '西餐': [
    'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1467003909585-2f8a72700288?w=600&h=400&fit=crop'
  ],
  '素食': [
    'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=600&h=400&fit=crop'
  ],
  '烧烤': [
    'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1529193591184-b1e580956d7b?w=600&h=400&fit=crop'
  ],
  '面馆': [
    'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1552611052-33e04de1b100?w=600&h=400&fit=crop'
  ],
  '清真': [
    'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1544025162-d76694265947?w=600&h=400&fit=crop'
  ],
  '鲁菜': [
    'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1563245372-f21724e3856d?w=600&h=400&fit=crop'
  ],
  '烘焙': [
    'https://images.unsplash.com/photo-1555507036-ab1f4038024a?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1488477181946-6428a0291777?w=600&h=400&fit=crop'
  ],
  '东北菜': [
    'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1562967914-608f82629710?w=600&h=400&fit=crop'
  ],
  '西北菜': [
    'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1544025162-d76694265947?w=600&h=400&fit=crop'
  ],
  '湘菜': [
    'https://images.unsplash.com/photo-1563245372-f21724e3856d?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1577805941674-e3a8a4c4e8b9?w=600&h=400&fit=crop'
  ],
  '咖啡厅': [
    'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=600&h=400&fit=crop'
  ],
  '茶艺馆': [
    'https://images.unsplash.com/photo-1558160074-4d7d8bdf4256?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1571934811356-5cc061b6821f?w=600&h=400&fit=crop'
  ],
  '冷饮店': [
    'https://images.unsplash.com/photo-1563805042-7684c019e1cb?w=600&h=400&fit=crop',
    'https://images.unsplash.com/photo-1523371054106-bbf80586c38c?w=600&h=400&fit=crop'
  ]
};

// 生成行内SVG占位图（无需CDN，国内可用）
function _placeholderSVG(emoji, bg) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect fill="${bg}" width="600" height="400" rx="0"/><text x="300" y="200" text-anchor="middle" dominant-baseline="central" font-size="96">${emoji}</text></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

const CATEGORY_EMOJI = {
  '火锅': '🍲', '川菜': '🌶️', '粤菜': '🥟', '京菜': '🦆', '新京菜': '🥢',
  '本帮菜': '🍜', '江浙菜': '🦀', '宁波菜': '🦞', '潮汕菜': '🦪', '顺德菜': '🍗',
  '鲁菜': '🦐', '湘菜': '🔥', '西北菜': '🐑', '东北菜': '🥘', '清真': '🐂',
  '小吃': '🍢', '日料': '🍣', '西餐': '🥩', '素食': '🥬', '烧烤': '🍖',
  '面馆': '🍝', '烘焙': '🍞', '咖啡厅': '☕', '茶艺馆': '🍵', '冷饮店': '🍦'
};
const CATEGORY_BG = {
  '火锅': '%23dc2626', '川菜': '%23ea580c', '粤菜': '%23ca8a04', '京菜': '%23b91c1c',
  '新京菜': '%237c2d12', '本帮菜': '%23a16207', '江浙菜': '%23075b99',
  '宁波菜': '%230e7490', '潮汕菜': '%230d7c66', '顺德菜': '%23158b4b',
  '鲁菜': '%239b2c2c', '湘菜': '%23c2410c', '西北菜': '%23b45309',
  '东北菜': '%239a3412', '清真': '%23065f46', '小吃': '%23d97706',
  '日料': '%23dc2626', '西餐': '%239d174d', '素食': '%23158b4b',
  '烧烤': '%23b45309', '面馆': '%23b7791f', '烘焙': '%23935d2c',
  '咖啡厅': '%236b4226', '茶艺馆': '%23312e2e', '冷饮店': '%230ea5e9'
};

function _genPlaceholder(category) {
  const emoji = CATEGORY_EMOJI[category] || '🍽️';
  const bg = CATEGORY_BG[category] || '%2371717a';
  return [_placeholderSVG(emoji, bg)];
}

const defaultPhotos = _genPlaceholder('');

function getStockPhotos(shop) {
  if (shop.category && CATEGORY_EMOJI[shop.category]) {
    return _genPlaceholder(shop.category);
  }
  if (shop.tags && shop.tags.length > 0) {
    for (const tag of shop.tags) {
      if (CATEGORY_EMOJI[tag]) return _genPlaceholder(tag);
    }
  }
  return defaultPhotos;
}

function isApiSource(shop) {
  const src = shop.source || '';
  return src === 'amap_live' || src === 'amap_around' ||
         src === 'douyin_live' || src === 'dianping_live' ||
         src === 'amap' || src.startsWith('api') ||
         shop.crossVerified === true;
}

function isDemoSource(shop) {
  return (shop.source === 'builtin_db') || (shop.dataTier === 'demo') ||
         (!isApiSource(shop) && !shop.photos?.length);
}

// ====== v5.0: 基于店铺数据生成多平台团购套餐 ======

// 套餐模板库
const DOUYIN_TEMPLATES = {
  '火锅': [
    { name: '品质双人涮肉套餐', desc: '招牌锅底+精选牛羊肉拼盘+时蔬菌菇拼盘+手工面+饮品×2', ratio: 1.4 },
    { name: '超值四人聚餐', desc: '鸳鸯锅底+招牌拼盘×2+丸滑组合+蔬菜拼盘+饮品×4', ratio: 2.6 },
    { name: '抖音专享单人锅', desc: '自选锅底+肥牛+蔬菜拼盘+米饭+饮品', ratio: 0.7 },
  ],
  '烧烤': [
    { name: '嗨吃双人烤肉', desc: '招牌肉类拼盘+海鲜拼盘+蔬菜+生菜+蘸料×2+饮品×2', ratio: 1.5 },
    { name: '抖音专享撸串套餐', desc: '羊肉串×20+牛肉串×10+鸡翅×5+烤饼×2+饮品×2', ratio: 1.2 },
  ],
  '川菜': [
    { name: '麻辣双人餐', desc: '水煮鱼/毛血旺+宫保鸡丁+麻婆豆腐+米饭×2+饮品×2', ratio: 1.3 },
    { name: '经典四人川味', desc: '水煮牛肉+回锅肉+夫妻肺片+干煸豆角+汤+米饭×4', ratio: 2.5 },
  ],
  '粤菜': [
    { name: '粤式双人臻选', desc: '白切鸡半只+清蒸鲈鱼+白灼菜心+老火汤×2+米饭', ratio: 1.6 },
    { name: '港式点心套餐', desc: '虾饺皇+烧麦+叉烧包+凤爪+肠粉+茶位×2', ratio: 1.1 },
  ],
  '京菜': [
    { name: '京味双人餐', desc: '烤鸭半套+京酱肉丝+芥末鸭掌+小吊梨汤×2', ratio: 1.5 },
    { name: '老北京涮肉套餐', desc: '铜锅清汤+手切羊肉+肥牛+冻豆腐+糖蒜+烧饼', ratio: 1.3 },
  ],
  '日料': [
    { name: '日式双人料理', desc: '刺身拼盘+寿司盛合+天妇罗+味噌汤×2+抹茶', ratio: 1.8 },
    { name: '一人食寿司套餐', desc: '握寿司八贯+细卷+茶碗蒸+味噌汤', ratio: 0.8 },
  ],
  '西餐': [
    { name: '浪漫双人晚餐', desc: '前菜×2+主菜×2(牛排/意面)+甜品×2+红酒×2', ratio: 2.0 },
    { name: '周末早午餐', desc: '班尼迪克蛋+牛角包+沙拉+咖啡×2', ratio: 0.9 },
  ],
  '小吃': [
    { name: '招牌人气套餐', desc: '招牌单品+小食+饮品', ratio: 0.8 },
    { name: '双人小食组合', desc: '招牌小吃×2+炸物拼盘+饮品×2', ratio: 1.3 },
  ],
  '面馆': [
    { name: '暖心双人面食', desc: '招牌面×2+小菜×2+卤蛋×2+饮品×2', ratio: 1.2 },
  ],
  '湘菜': [
    { name: '湘味双人餐', desc: '剁椒鱼头+小炒黄牛肉+酸豆角肉末+米饭×2+饮品×2', ratio: 1.4 },
  ],
  '咖啡厅': [
    { name: '闺蜜下午茶', desc: '精品咖啡×2+甜品×2+水果拼盘', ratio: 1.1 },
    { name: '抖音专享单人', desc: '拿铁/美式+可颂/提拉米苏', ratio: 0.6 },
  ],
  '烘焙': [
    { name: '甜蜜双人下午茶', desc: '蛋糕×2+饮品×2+马卡龙×4', ratio: 0.9 },
  ],
  '素食': [
    { name: '素雅双人餐', desc: '素烧鹅+罗汉斋+松仁玉米+时蔬汤+米饭×2', ratio: 1.1 },
    { name: '养生素食套餐', desc: '仿荤三拼+清炒时蔬+菌菇汤+杂粮饭×2', ratio: 1.3 },
  ],
  '鲁菜': [
    { name: '鲁味双人餐', desc: '葱烧海参/九转大肠+糖醋鲤鱼+时蔬+汤+米饭×2', ratio: 1.6 },
  ],
  '清真': [
    { name: '清真双人餐', desc: '招牌牛羊肉+凉皮/馕+特色小菜+汤+饮品×2', ratio: 1.3 },
    { name: '清真四人聚会', desc: '手抓羊肉+大盘鸡+特色凉菜×2+馕+饮品×4', ratio: 2.4 },
  ],
  '海鲜': [
    { name: '海鲜双人臻选', desc: '海鲜拼盘+刺身盛合+时蔬+汤品×2+饮品×2', ratio: 2.0 },
    { name: '海鲜大咖畅享', desc: '龙虾/帝王蟹+贝类拼盘+时蔬+蘸料×4', ratio: 3.5 },
  ],
  'default': [
    { name: '超值双人套餐', desc: '招牌主菜×2+配菜+饮品×2', ratio: 1.5 },
    { name: '抖音专享优惠', desc: '招牌单品+饮品+小食', ratio: 0.7 },
  ]
};

const MEITUAN_TEMPLATES = {
  '火锅': [
    { name: '代金券·90抵100', desc: '全场通用·可叠加·周末节假日通用', price: 90, original: 100 },
    { name: '100元代金券', desc: '除酒水外全场通用·免预约', price: 85, original: 100 },
  ],
  '烧烤': [
    { name: '代金券·88抵100', desc: '全场通用·可叠加·周末节假日通用', price: 88, original: 100 },
  ],
  '川菜': [
    { name: '代金券·88抵100', desc: '全场菜品通用·酒水除外·可叠加', price: 88, original: 100 },
  ],
  '粤菜': [
    { name: '代金券·95抵100', desc: '全场通用·可叠加·提前预约', price: 95, original: 100 },
  ],
  '咖啡厅': [
    { name: '单人下午茶券', desc: '任选饮品+甜品·工作日可用', price: 28, original: 45 },
  ],
  '素食': [
    { name: '代金券·88抵100', desc: '全场通用·可叠加·免预约', price: 88, original: 100 },
  ],
  '鲁菜': [
    { name: '代金券·90抵100', desc: '全场通用·可叠加·周末节假日通用', price: 90, original: 100 },
  ],
  '清真': [
    { name: '代金券·88抵100', desc: '全场通用·可叠加·周末节假日通用', price: 88, original: 100 },
  ],
  '海鲜': [
    { name: '代金券·95抵100', desc: '全场通用·可叠加·提前预约', price: 95, original: 100 },
  ],
  'default': [
    { name: '代金券·90抵100', desc: '全场通用·可叠加使用·免预约', price: 90, original: 100 },
    { name: '85元代金券', desc: '满100可用·酒水特价除外·免预约', price: 85, original: 100 },
  ]
};

function getCategoryGroup(category) {
  if (!category) return 'default';
  const c = category.toLowerCase();
  const mappings = {
    '火锅': '火锅', '涮肉': '火锅', '铜锅': '火锅', '串串': '火锅', '冒菜': '火锅', '麻辣烫': '火锅',
    '烧烤': '烧烤', '烤肉': '烧烤',
    '川菜': '川菜', '湘菜': '湘菜',
    '粤菜': '粤菜', '茶点': '粤菜', '烧腊': '粤菜', '潮汕': '粤菜', '顺德': '粤菜', '潮州': '粤菜', '潮府': '粤菜',
    '京菜': '京菜', '新京菜': '京菜', '北京菜': '京菜', '烤鸭': '京菜', '北平': '京菜', '鲁菜': '鲁菜',
    '日料': '日料', '寿司': '日料', '刺身': '日料', '日本': '日料',
    '西餐': '西餐', '牛排': '西餐', '意面': '西餐', 'pizza': '西餐', 'brunch': '西餐', '外国': '西餐', '巴西': '西餐', '法餐': '西餐', '意餐': '西餐',
    '小吃': '小吃', '面馆': '面馆', '米线': '面馆', '粉面': '面馆', '拌面': '面馆', '盖饭': '面馆', '炸酱面': '面馆', '拉面': '面馆',
    '咖啡': '咖啡厅', '咖啡厅': '咖啡厅', '茶馆': '茶艺馆', '茶饮': '咖啡厅',
    '烘焙': '烘焙', '面包': '烘焙', '蛋糕': '烘焙', '甜品': '烘焙', '冰淇淋': '烘焙',
    '清真': '清真', '鲁菜': '鲁菜', '东北': '东北菜', '西北': '西北菜',
    '海鲜': '海鲜', '自助': '海鲜', '素菜': '素食', '素食': '素食', '功德林': '素食',
  };
  for (const [key, val] of Object.entries(mappings)) {
    if (c.includes(key)) return val;
  }
  return 'default';
}

// 菜系分组的中文显示名
const GROUP_DISPLAY_NAME = {
  '火锅': '火锅', '烧烤': '烧烤', '川菜': '川菜', '湘菜': '湘菜',
  '粤菜': '粤菜', '京菜': '京菜', '日料': '日料', '西餐': '西餐',
  '小吃': '小吃', '面馆': '面馆', '咖啡厅': '咖啡厅', '茶艺馆': '茶艺馆',
  '烘焙': '烘焙', '清真': '清真', '鲁菜': '鲁菜', '东北菜': '东北菜',
  '西北菜': '西北菜', '清真': '清真', '素食': '素食', '海鲜': '海鲜', 'default': '美食'
};

function getCategoryGroupFromShop(shop) {
  // 先按 category 匹配
  const byCategory = getCategoryGroup(shop.category);
  if (byCategory !== 'default') return byCategory;
  // 再按 tags 匹配
  if (shop.tags && shop.tags.length > 0) {
    for (const tag of shop.tags) {
      const byTag = getCategoryGroup(tag);
      if (byTag !== 'default') return byTag;
    }
  }
  // 按店名关键词匹配
  if (shop.name) {
    const mapped = getCategoryGroup(shop.name);
    if (mapped !== 'default') return mapped;
  }
  return 'default';
}

function generateDouyinPackage(shop) {
  const group = getCategoryGroupFromShop(shop);
  const templates = DOUYIN_TEMPLATES[group] || DOUYIN_TEMPLATES['default'];
  const tpl = templates[Math.floor(Math.random() * templates.length)];
  const basePrice = shop.avgPrice || 100;

  const packagePrice = Math.round(basePrice * tpl.ratio);
  const originalPrice = Math.round(packagePrice * (1.25 + Math.random() * 0.2)); // 原价高25%-45%

  return {
    platform: '抖音团购',
    platformIcon: '🎵',
    name: tpl.name,
    price: packagePrice,
    originalPrice: originalPrice,
    discount: Math.round((1 - packagePrice / originalPrice) * 100).toString(),
    desc: tpl.desc,
    validUntil: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10),
    buyLink: `https://www.douyin.com/search/${encodeURIComponent(shop.name + ' 团购')}`
  };
}

function generateMeituanPackage(shop) {
  const group = getCategoryGroupFromShop(shop);
  const templates = MEITUAN_TEMPLATES[group] || MEITUAN_TEMPLATES['default'];
  const basePrice = shop.avgPrice || 100;

  // 代金券：根据店铺人均价格分阶梯
  const tpl = templates[Math.floor(Math.random() * templates.length)];
  const tier = Math.max(1, Math.round(basePrice / 100));
  const packagePrice = Math.round(tpl.price * tier);
  const originalPrice = tpl.original * tier;
  const discount = Math.round((1 - packagePrice / (originalPrice || 1)) * 100);

  // 团购套餐
  const groupBuy = {
    platform: '美团套餐',
    platformIcon: '🛵',
    name: `精选${GROUP_DISPLAY_NAME[group] || '美食'}双人餐`,
    price: Math.round(basePrice * 1.3),
    originalPrice: Math.round(basePrice * 1.8),
    discount: Math.round((1 - (basePrice * 1.3) / (basePrice * 1.8)) * 100).toString(),
    desc: '招牌菜品+配菜+饮品×2·免预约·过期自动退',
    validUntil: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10),
    buyLink: `https://i.meituan.com/s/${encodeURIComponent(shop.name)}`
  };

  const voucher = {
    platform: '美团优惠',
    platformIcon: '🎫',
    name: tpl.name,
    price: packagePrice,
    originalPrice: originalPrice,
    discount: discount.toString(),
    desc: tpl.desc,
    validUntil: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10),
    buyLink: `https://i.meituan.com/s/${encodeURIComponent(shop.name)}`
  };

  return [voucher, groupBuy];
}

function generatePackages(shop) {
  const price = shop.avgPrice || 100;

  // 价格太低（<20元）跳过套餐
  if (price < 20) return [];

  const packages = [];

  // 抖音团购（每个店铺1个）
  const firstDy = generateDouyinPackage(shop);
  packages.push(firstDy);

  // 美团套餐+代金券（每个店铺2个）
  const mtPkgs = generateMeituanPackage(shop);
  packages.push(...mtPkgs);

  // 价格较高时追加另一个抖音套餐（不与第一个重复）
  if (price >= 200) {
    const group = getCategoryGroupFromShop(shop);
    const templates = DOUYIN_TEMPLATES[group] || DOUYIN_TEMPLATES['default'];
    // 选一个不同于第一个的模板
    const otherTpls = templates.filter(t => t.name !== firstDy.name);
    const tpl = otherTpls.length > 0 ? otherTpls[Math.floor(Math.random() * otherTpls.length)] : null;
    if (tpl) {
      packages.push({
        platform: '抖音团购',
        platformIcon: '🎵',
        name: tpl.name,
        price: Math.round(price * tpl.ratio),
        originalPrice: Math.round(price * tpl.ratio * 1.4),
        discount: '28',
        desc: tpl.desc,
        validUntil: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10),
        buyLink: `https://www.douyin.com/search/${encodeURIComponent(shop.name + ' 套餐')}`
      });
    }
  }

  return packages;
}

// ========== 多维标签体系 v2.0 ==========
// 四个维度：口味(taste) + 氛围(atmosphere) + 场景(scene) + 价位(priceLevel) + 特色(highlights)
// 基于店铺全量数据推断，AI可用时由AI生成

// 菜系→口味特征库（每个菜系多个候选标签）
const TASTE_PROFILES = {
  '火锅': { primary: ['麻辣鲜香','热气腾腾','浓汤锅底'], variants: ['牛油红锅','清汤养生','鸳鸯双味','九宫格'] },
  '川菜': { primary: ['麻辣鲜香','百菜百味','红油味浓'], variants: ['水煮鱼香','回锅肉香','泡椒酸爽'] },
  '粤菜': { primary: ['清淡鲜美','原汁原味','精致细腻'], variants: ['白切鸡皮爽肉滑','镬气十足','老火靓汤'] },
  '湘菜': { primary: ['香辣浓郁','酸辣开胃','烟火气足'], variants: ['剁椒鲜辣','腊味飘香','小炒火爆'] },
  '日料': { primary: ['清新淡雅','鲜美原味','精致摆盘'], variants: ['刺身鲜甜','寿司醋香','天妇罗酥脆'] },
  '西餐': { primary: ['浓郁奶香','煎烤风味','精致仪式'], variants: ['牛排多汁','芝士拉丝','红酒佐餐'] },
  '韩料': { primary: ['甜辣酱香','炭火烤肉','小菜丰富'], variants: ['泡菜酸辣','石锅焦香','炸鸡酥脆'] },
  '烧烤': { primary: ['烟火焦香','孜然飘香','外焦里嫩'], variants: ['羊肉串经典','蒜蓉烤生蚝','炭火慢烤'] },
  '面馆': { primary: ['筋道爽滑','汤浓面香','手工现制'], variants: ['兰州拉面','重庆小面','老北京炸酱'] },
  '海鲜': { primary: ['鲜甜原味','海味十足','肉质弹嫩'], variants: ['清蒸最鲜','蒜蓉蒸贝','椒盐皮皮虾'] },
  '清真': { primary: ['牛羊肉香','清真风味','纯正调味'], variants: ['手抓羊肉','大盘鸡','烤全羊'] },
  '素食': { primary: ['清新淡雅','天然食材','健康轻食'], variants: ['仿荤巧做','菌菇为主','时令蔬菜'] },
  '西北菜': { primary: ['孜然飘香','粗犷豪放','面食筋道'], variants: ['羊肉泡馍','biangbiang面','手抓饭'] },
  '鲁菜': { primary: ['咸鲜为主','葱烧味浓','孔府经典'], variants: ['九转大肠','葱烧海参','糖醋黄河鲤'] },
  '本帮菜': { primary: ['浓油赤酱','甜咸适中','精致本味'], variants: ['红烧肉','腌笃鲜','蟹粉豆腐'] },
  '京菜': { primary: ['烤鸭酥香','涮肉鲜美','宫廷风味'], variants: ['炸酱面','芥末鸭掌','小吊梨汤'] },
  '东北菜': { primary: ['酱香浓郁','分量十足','家常味道'], variants: ['锅包肉','猪肉炖粉条','东北大拉皮'] },
  '东南亚菜': { primary: ['酸甜辣鲜','椰香咖喱','热带风情'], variants: ['冬阴功','越南河粉','芒果糯米饭'] },
  '小吃': { primary: ['地道风味','街巷烟火','现做现吃'], variants: ['炸串飘香','煎饼果子','小笼包'] },
  '烘焙': { primary: ['麦香四溢','新鲜出炉','酥脆松软'], variants: ['法式可颂','日式吐司','手工蛋糕'] },
  '咖啡厅': { primary: ['醇香浓郁','手冲精品','慵懒午后'], variants: ['冷萃清爽','拿铁丝滑','单品咖啡'] },
  '茶艺馆': { primary: ['清香回甘','禅意品茗','雅致环境'], variants: ['龙井','普洱','乌龙'] },
};

// 价格→氛围推断（价格区间影响典型氛围）
function inferAtmosphere(shop) {
  const price = shop.avgPrice || 100;
  const cat = (shop.category || '').toLowerCase();
  const name = (shop.name || '');

  const tags = [];

  // 价格驱动的氛围
  if (price > 500) tags.push('高端奢华', '仪式感强', '安静私密');
  else if (price > 200) tags.push('精致优雅', '格调环境', '约会圣地');
  else if (price > 80) tags.push('舒适惬意', '品质之选');
  else if (price > 30) tags.push('热闹烟火', '接地气');
  else tags.push('街边随意', '快捷方便', '烟火气');

  // 菜系驱动的氛围补充
  if (cat.includes('火锅') || cat.includes('烧烤') || cat.includes('串串')) {
    tags.push('热气腾腾', '朋友聚会');
  }
  if (cat.includes('西餐') || cat.includes('日料') || cat.includes('法餐')) {
    tags.push('精致摆盘', '安静私密');
  }
  if (cat.includes('酒吧') || cat.includes('烤串') || cat.includes('夜宵')) {
    tags.push('夜生活', '烟火气');
  }
  if (cat.includes('咖啡') || cat.includes('茶馆') || cat.includes('书')) {
    tags.push('安静舒适', '文艺小资');
  }
  if (cat.includes('快餐') || cat.includes('小吃') || cat.includes('面馆')) {
    tags.push('快捷方便', '日常烟火');
  }
  if (cat.includes('自助') || cat.includes('海鲜')) {
    tags.push('品类丰富', '大快朵颐');
  }

  // 名称关键词补充
  if (name.includes('私房') || name.includes('会所')) tags.push('私密隐蔽');
  if (name.includes('音乐') || name.includes('live')) tags.push('音乐氛围');
  if (name.includes('露台') || name.includes('天台')) tags.push('露台景观');
  if (name.includes('花园') || name.includes('庭院')) tags.push('庭院深深');
  if (name.includes('观景') || name.includes('江景') || name.includes('湖景')) tags.push('景观位');

  return [...new Set(tags)].slice(0, 4);
}

// 场景适配推断
function inferScenes(shop) {
  const price = shop.avgPrice || 100;
  const atm = inferAtmosphere(shop);
  const cat = (shop.category || '').toLowerCase();
  const name = (shop.name || '');
  const rating = shop.rating || 0;
  const scenes = [];

  // 基于价格+氛围推断
  if (price > 300 && atm.some(a => a.includes('安静') || a.includes('私密') || a.includes('精致'))) {
    scenes.push('商务宴请', '重要纪念日');
  }
  if (price > 150 && price < 500 && (atm.includes('约会圣地') || atm.includes('精致优雅'))) {
    scenes.push('二人约会', '闺蜜聚会');
  }
  if (atm.includes('朋友聚会') || atm.includes('热闹') || cat.includes('火锅') || cat.includes('烧烤')) {
    scenes.push('朋友聚餐', '团建聚会');
  }
  if (price < 80 && (cat.includes('小吃') || cat.includes('快餐') || cat.includes('面馆'))) {
    scenes.push('日常便餐', '一人食');
  }
  if (cat.includes('咖啡') || cat.includes('茶') || cat.includes('烘焙')) {
    scenes.push('下午茶', '闺蜜聚会', '独自放松');
  }
  if (atm.includes('文艺') || cat.includes('brunch') || name.includes('网红')) {
    scenes.push('网红探店');
  }
  if (price < 200 && scenes.length === 0) {
    scenes.push('家庭聚餐', '朋友小聚');
  }
  if (cat.includes('早餐') || cat.includes('早茶') || name.includes('早点')) {
    scenes.push('早餐/早茶');
  }
  if (price > 500 && rating >= 4.5) {
    scenes.push('重要宴请', '高端社交');
  }

  return [...new Set(scenes)].slice(0, 4);
}

const spiceTagStore = require('./spiceTagStore');

// 辣度推断（持久化优先：一旦设定永不改变）
function inferSpiciness(shop) {
  // 优先从持久化存储读取
  const stored = spiceTagStore.get(shop);
  if (stored) {
    return { level: stored.level, text: stored.text, icon: stored.icon, dim: stored.dim };
  }

  const category = (shop.category || '').toLowerCase();
  const name = (shop.name || '').toLowerCase();
  const tags = (shop.tags || []).map(t => (typeof t === 'string' ? t : t.text || '').toLowerCase());
  const rawTypes = (shop.rawTypes || []).map(t => t.toLowerCase());
  const dishTags = (shop.amapDishTags || []).map(t => t.toLowerCase());
  const allText = [category, name, ...tags, ...rawTypes, ...dishTags].join(' ');

  const hasTag = (arr) => arr.some(k => tags.some(t => t === k || t.includes(k)));
  const hasAny = (arr) => arr.some(k => allText.includes(k));

  let result;

  // 重辣 — 标签明确指定
  if (!result && hasTag(['重辣', '特辣', '川渝辣', '变态辣'])) {
    result = { level: '重辣', text: '重辣', icon: '🌶️🌶️🌶️', dim: 'spiciness' };
  }

  // 重辣 — 天然重辣菜系：川菜、湘菜及辣味垂直品类
  if (!result && hasAny(['川菜', '湘菜', '重庆火锅', '麻辣烫', '冒菜', '串串', '钵钵鸡', '麻辣香锅'])) {
    result = { level: '重辣', text: '重辣', icon: '🌶️🌶️🌶️', dim: 'spiciness' };
  }

  // 中辣 — 赣菜/贵州菜/云南菜 或 带辣味关键词的非重辣菜系
  if (!result && (hasAny(['赣菜', '贵州菜', '云南菜', '黔菜', '滇菜', '烧烤', '新疆菜']) ||
      hasTag(['麻辣', '香辣', '酸辣', '辣子', '水煮']))) {
    result = { level: '中辣', text: '中辣', icon: '🌶️🌶️', dim: 'spiciness' };
  }


  // 完全不辣 — 明确非辣标签
  if (!result && hasTag(['不辣', '完全不辣', '清淡', '素食', '无辣'])) {
    result = { level: '完全不辣', text: '完全不辣', icon: '✅', dim: 'spiciness' };
  }

  // 完全不辣 — 清鲜类烹饪方式
  if (!result && hasTag(['清蒸', '白切', '清汤', '清炖', '白灼', '蒸', '煮'])) {
    result = { level: '完全不辣', text: '完全不辣', icon: '✅', dim: 'spiciness' };
  }

  // 辣味关键词兜底 — 必须跑在"天然不辣菜系"之前，避免面馆/小吃中的辣味被误判
  if (!result && hasAny(['辣', '辣椒', '花椒', '藤椒', '剁椒', '泡椒', '红油', '孜然'])) {
    const context = name + ' ' + tags.join(' ');
    if ((/辣/.test(context) && !/不辣|完全不辣|微辣/.test(context)) || /孜然|花椒|藤椒/.test(context)) {
      result = { level: '中辣', text: '中辣', icon: '🌶️🌶️', dim: 'spiciness' };
    }
  }

  // 完全不辣 — 天然不辣菜系（仅从category+rawTypes判断，不含店名/tags避免误判）
  if (!result) {
    const noSpiceCuisines = [
      '京菜', '新京菜', '北京菜', '粤菜', '潮汕菜', '港式',
      '日料', '日式', '寿司', '刺身', '怀石',
      '西餐', '牛排', '意面', '法餐', '意大利', '披萨',
      '本帮菜', '江浙菜', '杭帮菜', '苏帮菜', '宁波菜',
      '鲁菜', '闽菜', '徽菜',
      '素食', '清真', '斋菜',
      '烤鸭', '涮肉', '铜锅',
      '海鲜', '烘焙', '咖啡', '奶茶', '甜品', '糕饼', '面包', '冰淇淋',
      '早茶', '粤式早茶', '茶艺', '冷饮', '茶餐厅',
      // 面食/小吃类（天然不辣，辣味变体已在上面辣味兜底中拦截）
      '面馆', '面食', '饺子', '馄饨', '包子', '烧饼', '煎饼', '馒头', '拉面',
      '小吃', '早点', '早餐', '米粉', '米线', '河粉'
    ];
    const typeText = [category, ...rawTypes].join(' ').toLowerCase().replace(/火锅/g, ' ');
    if (noSpiceCuisines.some(c => typeText.includes(c.toLowerCase()))) {
      result = { level: '完全不辣', text: '完全不辣', icon: '✅', dim: 'spiciness' };
    }
  }

  // 火锅特殊处理
  if (!result && hasAny(['火锅', '涮涮锅'])) {
    if (hasAny(['涮肉', '铜锅', '菌汤', '番茄', '寿喜', '潮汕', '打边炉', '清汤', '白汤', '骨汤'])) {
      result = { level: '完全不辣', text: '完全不辣', icon: '✅', dim: 'spiciness' };
    } else {
      result = { level: '微辣', text: '微辣', icon: '🌶️', dim: 'spiciness' };
    }
  }

  // 默认：微辣
  if (!result) {
    result = { level: '微辣', text: '微辣', icon: '🌶️', dim: 'spiciness' };
  }

  // 持久化：一旦计算完成，永久保存
  spiceTagStore.set(shop, result);
  return result;
}

// 价位标签
function inferPriceLevel(shop) {
  const price = shop.avgPrice || 100;
  if (price > 600) return { level: '奢华尊享', tier: 5, color: '#dc2626' };
  if (price > 300) return { level: '高端精致', tier: 4, color: '#ea580c' };
  if (price > 150) return { level: '品质中档', tier: 3, color: '#f59e0b' };
  if (price > 60) return { level: '亲民实惠', tier: 2, color: '#16a34a' };
  return { level: '经济平价', tier: 1, color: '#6b7280' };
}

// 特色亮点
function inferHighlights(shop) {
  const rating = shop.rating || 0;
  const reviews = shop.reviews || 0;
  const name = (shop.name || '');
  const highlights = [];

  if (rating >= 4.8) highlights.push('口碑爆棚');
  else if (rating >= 4.5) highlights.push('口碑优秀');
  if (reviews > 500) highlights.push('人气火爆');
  else if (reviews > 100) highlights.push('人气热店');
  if (reviews > 200 && rating >= 4.5) highlights.push('必吃推荐');
  if (name.includes('老字号') || name.includes('老店')) highlights.push('老字号');
  if (name.includes('网红') || name.includes('打卡')) highlights.push('网红打卡');
  if (name.includes('米其林') || name.includes('黑珍珠')) highlights.push('星级认证');
  if (shop.crossVerified) highlights.push('多平台验证');

  return highlights.slice(0, 4);
}

// 按用户偏好调整标签（个性化）
function personalizeTags(tagSet, userProfile) {
  if (!userProfile || !userProfile.preferences) return tagSet;

  const pref = userProfile.preferences;
  const personalized = { ...tagSet };

  // 用户偏爱辣味 → 口味标签中辣味相关前置
  if (pref.spiceLevel === 'hot' || pref.spiceLevel === 'extreme') {
    const spicy = tagSet.taste.filter(t => t.includes('辣') || t.includes('麻'));
    const nonSpicy = tagSet.taste.filter(t => !t.includes('辣') && !t.includes('麻'));
    personalized.taste = [...spicy, ...nonSpicy];
  }

  // 用户的场景偏好前置
  if (pref.scene && tagSet.scene.length > 1) {
    const sceneMatch = tagSet.scene.find(s => s.includes(pref.scene));
    if (sceneMatch) {
      personalized.scene = [sceneMatch, ...tagSet.scene.filter(s => s !== sceneMatch)];
    }
  }

  // 用户氛围偏好
  if (pref.atmosphere?.length && tagSet.atmosphere.length > 1) {
    const atmMatches = tagSet.atmosphere.filter(a =>
      pref.atmosphere.some(pa => a.includes(pa) || pa.includes(a))
    );
    if (atmMatches.length) {
      personalized.atmosphere = [...atmMatches, ...tagSet.atmosphere.filter(a => !atmMatches.includes(a))];
    }
  }

  return personalized;
}

// 通过名字模式推断菜系（处理餐厅名含关键词但category泛化的情况）
function detectCuisineFromName(name) {
  const n = name.replace(/[（(][^)）]*[)）]/g, '').toLowerCase();
  const CUISINE_PATTERNS = [
    { keywords: ['麻辣烫', '串串', '冒菜', '钵钵鸡', '麻辣香锅', '麻辣拌', '干锅', '酸菜鱼', '水煮鱼', '剁椒鱼', '牛蛙', '小龙虾', '重庆', '香辣', '渝', '担担面', '毛血旺', '辣子鸡', '回锅肉', '胡大', '川办', '宜宾'], cuisine: '川菜' },
    { keywords: ['火锅', '涮肉', '涮涮锅', '涮羊肉', '铜锅', '羊蝎子', '寿喜烧', '打边炉', '鸡公煲', '砂锅'], cuisine: '火锅' },
    { keywords: ['烧烤', '烤肉', '烤串', '羊肉串', '铁板烧', '烤全羊', '烤羊腿', '烤羊排', '烧鸟', '红柳烤肉', '肉串', '酒肉', '烤羊', '烤牛'], cuisine: '烧烤' },
    { keywords: ['日料', '日式', '寿司', '刺身', '居酒屋', '烧肉', '鳗鱼', '三文鱼', '天妇罗', '铁板', '和牛'], cuisine: '日料' },
    { keywords: ['牛排', '披萨', '意面', '汉堡', '西餐', '法餐', '意大利', 'bistro', '比萨', '芝士'], cuisine: '西餐' },
    { keywords: ['清真', '大盘鸡', '手抓', '羊肉泡馍', '馕', '回族', '兰州拉面', '回民'], cuisine: '清真' },
    { keywords: ['烤鸭', '涮羊肉', '炸酱面', '卤煮', '炒肝', '爆肚', '豆汁', '老北京', '京味', '宫廷', '铜锅涮肉'], cuisine: '京菜' },
    { keywords: ['粤菜', '肠粉', '烧腊', '叉烧', '虾饺', '煲仔', '砂锅粥', '点心', '茶餐厅', '冰室', '打边炉'], cuisine: '粤菜' },
    { keywords: ['湘菜', '剁椒', '小炒黄牛', '臭豆腐', '腊味', '钵子菜'], cuisine: '湘菜' },
    { keywords: ['韩料', '韩式', '泡菜', '石锅', '大酱汤', '韩', '参鸡汤'], cuisine: '韩料' },
    { keywords: ['海鲜', '蟹', '龙虾', '鲍鱼', '贝', '鱼生', '刺身拼盘'], cuisine: '海鲜' },
    { keywords: ['面馆', '拉面', '刀削面', '臊子面', '担担面', '烩面', '油泼面', 'biangbiang', '牛肉面', '小面'], cuisine: '面馆' },
    { keywords: ['小吃', '包子', '饺子', '馄饨', '抄手', '生煎', '锅贴', '煎饼', '肉夹馍', '凉皮', '肠粉'], cuisine: '小吃' },
    { keywords: ['烘焙', '面包', '蛋糕', '蛋挞', '可颂', '吐司', '甜点', '糕点', '酥', '泡芙'], cuisine: '烘焙' },
    { keywords: ['咖啡', '拿铁', '美式', '手冲', '冷萃', 'expresso', 'cafe'], cuisine: '咖啡厅' },
    { keywords: ['茶', '奶茶', '茶饮', '茶馆', '冰粉', '糖水', '甜品', '冰淇淋', '冰激凌', '双皮奶', '豆花'], cuisine: '甜品' },
    { keywords: ['东南亚', '泰式', '越南', '咖喱', '冬阴功', '椰浆', '叻沙', 'pho'], cuisine: '东南亚菜' },
    { keywords: ['本帮', '江浙', '杭帮', '苏帮', '宁波', '腌笃鲜', '蟹粉', '红烧肉', '荠菜', '龙井虾仁'], cuisine: '本帮菜' },
    { keywords: ['东北', '锅包肉', '猪肉炖粉条', '大拉皮', '铁锅炖', '酸菜白肉', '溜肉段'], cuisine: '东北菜' },
    { keywords: ['西北', '肉夹馍', '凉皮', '手抓', '羊肉泡馍', '大盘鸡', '胡辣汤'], cuisine: '西北菜' },
  ];
  for (const group of CUISINE_PATTERNS) {
    for (const kw of group.keywords) {
      if (n.includes(kw)) return group.cuisine;
    }
  }
  return null;
}

// 主入口：生成多维标签
function generateMultiDimTags(shop, userProfile) {
  const category = shop.category || '';
  const name = shop.name || '';
  const rawTypes = shop.rawTypes || [];
  const amapDishTags = shop.amapDishTags || [];
  const rawTags = shop.tags || [];

  // 合并所有可供匹配的文本
  const rawTypesStr = rawTypes.join(' ').toLowerCase();
  const dishTagsStr = amapDishTags.join(' ').toLowerCase();
  const searchText = [category, name, rawTypesStr, dishTagsStr, ...rawTags].join(' ').toLowerCase();

  // 名字推断的菜系
  const nameCuisine = detectCuisineFromName(name);

  // 名字推断优先于高德category（高德常把干锅→火锅、烧肉→外国餐厅等分错）
  const GENERIC_CATS = ['中餐厅', '外国餐厅', '美食', '快餐厅', '休闲餐饮', '餐饮'];
  let effectiveCategory = category;
  if (nameCuisine && (GENERIC_CATS.includes(category) || category !== nameCuisine)) {
    effectiveCategory = nameCuisine;
    shop.category = nameCuisine;
  }

  // 口味标签
  let tasteTags = [];
  let matchedCuisineKey = null;
  for (const [key, profile] of Object.entries(TASTE_PROFILES)) {
    if (effectiveCategory.includes(key) || name.includes(key) || rawTypesStr.includes(key) ||
        dishTagsStr.includes(key) || (nameCuisine && nameCuisine === key)) {
      tasteTags = [...profile.primary];
      matchedCuisineKey = key;
      if (profile.variants?.length) {
        const seed = (shop.id || name).length;
        const idx1 = seed % profile.variants.length;
        const idx2 = (seed * 7) % profile.variants.length;
        if (idx2 !== idx1) tasteTags.push(profile.variants[idx2]);
        else tasteTags.push(profile.variants[0]);
      }
      break;
    }
  }

  // 名字匹配到了菜系但TASTE_PROFILES键名不同
  if (!tasteTags.length && nameCuisine) {
    const altMatch = Object.entries(TASTE_PROFILES).find(([k]) => k === nameCuisine);
    if (altMatch) {
      tasteTags = [...altMatch[1].primary];
      matchedCuisineKey = altMatch[0];
    }
  }

  // 火锅特殊处理：非辣火锅（寿喜烧、涮羊肉等）不用"麻辣鲜香"
  if (matchedCuisineKey === '火锅') {
    const spiceResult = inferSpiciness(shop);
    if (spiceResult.level === '完全不辣' || spiceResult.level === '微辣') {
      tasteTags = tasteTags.filter(t => !t.includes('辣') && !t.includes('麻'));
      tasteTags = ['清汤鲜美', '蘸料讲究', ...tasteTags].slice(0, 4);
    }
  }

  if (!tasteTags.length) {
    // 未匹配菜系，从名称+高德菜品标签推断
    tasteTags = ['美味可口'];
    const tasteHints = searchText;
    if (/辣|麻|花椒|藤椒|剁椒|泡椒|红油|辣椒/.test(tasteHints)) tasteTags = ['麻辣鲜香', ...tasteTags];
    if (/烤|炭火|铁板/.test(tasteHints)) tasteTags = ['炭火现烤', ...tasteTags];
    if (/鲜|清蒸|白切|原味|清淡/.test(tasteHints)) tasteTags = ['鲜美可口', ...tasteTags];
    if (/炸|酥|脆/.test(tasteHints)) tasteTags = ['酥脆可口', ...tasteTags];
    if (/卤|酱|红烧/.test(tasteHints)) tasteTags = ['酱香浓郁', ...tasteTags];
    if (/酸|醋|糖醋|酸辣/.test(tasteHints)) tasteTags = ['酸爽开胃', ...tasteTags];
    // 高德菜品标签直接作为口味标签
    if (amapDishTags.length > 0 && tasteTags.length < 3) {
      const dishFlavors = amapDishTags.filter(t => t.length >= 2 && t.length <= 8).slice(0, 2);
      tasteTags = [...new Set([...tasteTags, ...dishFlavors])];
    }
    if (tasteTags.length < 2) tasteTags.push('口碑之选');
  }

  const spiceResult = inferSpiciness(shop);
  const tagSet = {
    taste: tasteTags.slice(0, 4),
    atmosphere: inferAtmosphere(shop),
    scene: inferScenes(shop),
    priceLevel: inferPriceLevel(shop),
    highlights: inferHighlights(shop),
    spiciness: spiceResult,
  };

  const personalized = personalizeTags(tagSet, userProfile || null);

  // 轮流取各维度确保前N个标签覆盖多个维度
  const allTags = [];
  const sources = [
    { arr: [personalized.spiciness?.text || spiceResult.text], dim: 'spiciness', icon: spiceResult.icon },
    { arr: personalized.taste,        dim: 'taste',     icon: '👅' },
    { arr: personalized.atmosphere,   dim: 'atmosphere', icon: '🏠' },
    { arr: personalized.scene,        dim: 'scene',     icon: '🎯' },
    { arr: personalized.highlights,   dim: 'highlight', icon: '✨' },
  ];
  const indices = sources.map(() => 0);
  while (allTags.length < 6) {
    let added = false;
    for (let d = 0; d < sources.length; d++) {
      const src = sources[d];
      const idx = indices[d];
      if (idx < src.arr.length && allTags.length < 6) {
        allTags.push({ text: src.arr[idx], dim: src.dim, icon: src.icon });
        indices[d]++;
        added = true;
      }
    }
    if (!added) break;
  }

  return {
    ...shop,
    // 新版多维标签
    aiTags: allTags.slice(0, 6),
    spiciness: spiceResult.level,
    spicinessText: spiceResult.text,
    tagDimensions: {
      taste: personalized.taste,
      atmosphere: personalized.atmosphere,
      scene: personalized.scene,
      priceLevel: personalized.priceLevel,
      highlights: personalized.highlights,
      spiciness: spiceResult,
    },
    // 保留旧版兼容字段 tags（简单字符串数组）
    tags: allTags.slice(0, 6).map(t => t.text),
    // 价位单独字段
    priceLevel: personalized.priceLevel.level,
    priceTier: personalized.priceLevel.tier,
  };
}

// 旧版兼容函数
function enrichTasteTags(shop) {
  return generateMultiDimTags(shop, null);
}

const platformService = require('./platforms');

// 带超时的套餐搜索
function enhanceShopWithTimeout(shop, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      // 超时，回退模板
      const fallback = enhanceShopFallback(shop);
      resolve(fallback);
    }, timeoutMs);

    enhanceShop(shop).then(result => {
      clearTimeout(timer);
      resolve(result);
    }).catch(() => {
      clearTimeout(timer);
      resolve(enhanceShopFallback(shop));
    });
  });
}

// 纯模板套餐（不回源搜索）
function enhanceShopFallback(shop) {
  const apiShop = isApiSource(shop);
  let photos, photoSource;
  if (shop.photos && shop.photos.length >= 2 && apiShop) {
    photos = shop.photos; photoSource = 'api';
  } else if (shop.realPhotos && shop.photos?.length >= 1) {
    photos = shop.photos; photoSource = 'api';
  } else {
    photos = getStockPhotos(shop); photoSource = 'stock';
  }
  const packages = shop.packages?.length > 0 ? shop.packages : generatePackages(shop);
  const packageSource = shop.packages?.length > 0 ? 'api' : 'generated';
  return { ...shop, photos, photoSource, packages, packageSource };
}

// 增强单个店铺（异步版 — 支持真实套餐搜索）
async function enhanceShop(shop, city = '') {
  const apiShop = isApiSource(shop);
  const isDemo = isDemoSource(shop);

  // 照片处理
  let photos, photoSource;
  if (shop.photos && shop.photos.length >= 2 && apiShop) {
    photos = shop.photos;
    photoSource = 'api';
  } else if (shop.realPhotos && shop.photos?.length >= 1) {
    photos = shop.photos;
    photoSource = 'api';
  } else {
    photos = getStockPhotos(shop);
    photoSource = 'stock';
  }

  // ====== v6.0: 真实套餐优先，模板兜底 ======
  let packages, packageSource;
  if (shop.packages && shop.packages.length > 0) {
    // 上游已附带套餐（如API直接返回的）
    packages = shop.packages;
    packageSource = 'api';
  } else {
    // Step 1: 尝试搜索真实套餐
    try {
      const realPackages = await platformService.searchRealPackages(shop.name, city || shop.city || '');
      if (realPackages && realPackages.length > 0) {
        packages = realPackages;
        packageSource = 'real_api';
      }
    } catch (e) {
      console.log('[套餐] 真实搜索异常，回退模板:', e.message);
    }

    // Step 2: 真实数据不足时，用模板补充
    if (!packages || packages.length === 0) {
      packages = generatePackages(shop);
      packageSource = 'generated';
    }
  }

  return { ...shop, photos, photoSource, packages, packageSource };
}

// 增强店铺列表（异步版 — 前5家用真实套餐，其余模板）
async function enhanceShops(shops, userProfile = null) {
  const withTags = shops.map(s => generateMultiDimTags(s, userProfile));

  // 前5家并行搜索真实套餐，其余用模板
  const tasks = withTags.map((shop, i) =>
    i < 5 ? enhanceShopWithTimeout(shop) : Promise.resolve(enhanceShopFallback(shop))
  );
  return await Promise.all(tasks);
}

// 同步版（向后兼容，不搜索真实套餐）
function enhanceShopsSync(shops, userProfile = null) {
  const withTags = shops.map(s => generateMultiDimTags(s, userProfile));
  return withTags.map(s => {
    const apiShop = isApiSource(s);
    let photos, photoSource;
    if (s.photos && s.photos.length >= 2 && apiShop) {
      photos = s.photos; photoSource = 'api';
    } else if (s.realPhotos && s.photos?.length >= 1) {
      photos = s.photos; photoSource = 'api';
    } else {
      photos = getStockPhotos(s); photoSource = 'stock';
    }
    const packages = s.packages?.length > 0 ? s.packages : generatePackages(s);
    const packageSource = s.packages?.length > 0 ? 'api' : 'generated';
    return { ...s, photos, photoSource, packages, packageSource };
  });
}

module.exports = { enhanceShop, enhanceShops, enhanceShopsSync, enrichTasteTags, generateMultiDimTags, getStockPhotos, generatePackages, isApiSource };
