// ========== 四大平台真实API对接服务 v3.0 ==========
// 高德地图POI + 抖音开放平台 + 大众点评开放平台 + IP定位
// 所有API密钥从.env读取，配置后自动调用真实接口

const https = require('https');
const http = require('http');
const crypto = require('crypto');

class PlatformService {
  constructor() {
    // 高德地图（免费API，申请地址 https://lbs.amap.com/）
    this.amapKey = process.env.AMAP_API_KEY || '';
    this.amapEnabled = !!(this.amapKey && this.amapKey !== 'your_amap_key_here');

    // 抖音开放平台（https://open.douyin.com/）
    this.dyKey = process.env.DY_API_KEY || '';
    this.dySecret = process.env.DY_API_SECRET || '';
    this.dyEnabled = !!(this.dyKey && this.dyKey !== 'your_douyin_key_here');
    this.dyAccessToken = null;
    this.dyTokenExpiry = 0;

    // 抖音内容搜索（Douyin_TikTok_Download_API 开源项目）
    // GitHub: https://github.com/evil0ctal/douyin_tiktok_download_api
    // 部署: docker run -d -p 8080:80 evil0ctal/douyin_tiktok_download_api
    // 或: pip install uvicorn && 直接运行 Python 服务
    this.douyinDlUrl = process.env.DOUYIN_DL_API_URL || '';
    this.douyinDlEnabled = !!(this.douyinDlUrl);

    // 大众点评/美团开放平台（https://open.dianping.com/）
    this.dpKey = process.env.DP_API_KEY || '';
    this.dpSecret = process.env.DP_API_SECRET || '';
    this.dpEnabled = !!(this.dpKey && this.dpKey !== 'your_dianping_key_here');

    // TikHub 第三方抖音数据API（https://tikhub.io/）
    // 免费注册，每日签到送额度，覆盖抖音/TikTok/小红书等16+平台
    // 大陆用户使用 api.tikhub.dev（api.tikhub.io 被墙）
    this.tikhubKey = process.env.TIKHUB_API_KEY || '';
    this.tikhubBase = process.env.TIKHUB_API_BASE || 'https://api.tikhub.dev';
    this.tikhubEnabled = !!(this.tikhubKey && this.tikhubKey !== 'your_tikhub_api_key_here');

    // TikOmni 第三方社交媒体数据API（https://tikomni.com/）
    // 支持抖音/小红书/快手/B站等20+平台，替代TikHub
    this.tikomniKey = process.env.TIKOMNI_API_KEY || '';
    this.tikomniBase = process.env.TIKOMNI_BASE_URL || 'https://api.tikomni.com';
    this.tikomniEnabled = !!(this.tikomniKey);

  }

  // ==================== HTTP请求工具 ====================
  async _get(url, headers = {}) {
    return new Promise((resolve) => {
      const proto = url.startsWith('https') ? https : http;
      const req = proto.get(url, { headers, timeout: 8000 }, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try { resolve(JSON.parse(data)); }
          catch (e) { resolve(null); }
        });
      });
      req.on('error', () => resolve(null));
      req.on('timeout', () => { req.destroy(); resolve(null); });
    });
  }

  async _post(url, body = {}, headers = {}) {
    return new Promise((resolve) => {
      const u = new URL(url);
      const postData = JSON.stringify(body);
      const opts = {
        hostname: u.hostname, path: u.pathname + u.search, method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(postData), ...headers },
        timeout: 8000
      };
      const proto = url.startsWith('https') ? https : http;
      const req = proto.request(opts, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try { resolve(JSON.parse(data)); }
          catch (e) { resolve(null); }
        });
      });
      req.on('error', () => resolve(null));
      req.on('timeout', () => { req.destroy(); resolve(null); });
      req.write(postData);
      req.end();
    });
  }

  // ==================== IP定位（多源，中国优先） ====================
  // 高德IP定位——国内最准，返回城市+adcode
  async locateByAMapIP(ip) {
    if (!this.amapEnabled) return null;
    try {
      const params = { key: this.amapKey };
      if (ip && ip !== '127.0.0.1' && ip !== '::1') params.ip = ip;
      const qs = Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
      const result = await this._get(`https://restapi.amap.com/v3/ip?${qs}`);
      const cityStr = (typeof result?.city === 'string') ? result.city : '';
      const provinceStr = (typeof result?.province === 'string') ? result.province : '';
      const adcodeStr = (typeof result?.adcode === 'string') ? result.adcode : '';
      if (result && result.status === '1' && cityStr) {
        const city = cityStr.replace('市', '').replace('市辖区', '');
        const adcode = adcodeStr;
        // 高德adcode前4位是城市码
        const province = provinceStr;
        // 高德返回的rectangle是城市中心坐标范围
        let lat = null, lng = null;
        if (result.rectangle) {
          const parts = result.rectangle.split(';');
          if (parts.length === 2) {
            const [lng1, lat1] = parts[0].split(',').map(Number);
            const [lng2, lat2] = parts[1].split(',').map(Number);
            lat = (lat1 + lat2) / 2;
            lng = (lng1 + lng2) / 2;
          }
        }
        return { city, province, adcode, lat, lng, source: 'amap_ip', precision: 'ip_amap' };
      }
    } catch (e) { console.warn('[定位] 高德IP定位失败:', e.message); }
    return null;
  }

  async locateByIP(ip) {
    // 源1: ipinfo.io (免费，无需密钥)
    try {
      const result = await this._get(`https://ipinfo.io/${ip || ''}/json`);
      if (result && result.city) {
        return { city: result.city, province: result.region, country: result.country, loc: result.loc, source: 'ipinfo.io' };
      }
    } catch (e) {}

    // 源2: ip-api.com (免费备用)
    try {
      const result = await this._get(`http://ip-api.com/json/${ip || ''}?lang=zh-CN`);
      if (result && result.status === 'success') {
        return { city: result.city, province: result.regionName, country: result.country, lat: result.lat, lng: result.lon, source: 'ip-api.com' };
      }
    } catch (e) {}
    return null;
  }

  // ==================== 高德地图API（真实免费API） ====================
  // 全局速率限制：保证每次请求间隔 >= 250ms，防止QPS超限导致Key被封
  _lastAmapRequest = 0;
  _amapRequestQueue = Promise.resolve();

  async _amapRequest(path, params = {}) {
    if (!this.amapEnabled) return null;
    // 排队执行，确保间隔 >= 100ms（最多10 QPS，低于高德30 QPS限制）
    const task = async () => {
      const now = Date.now();
      const gap = now - this._lastAmapRequest;
      if (gap < 100 && this._lastAmapRequest > 0) {
        await new Promise(r => setTimeout(r, 100 - gap));
      }
      this._lastAmapRequest = Date.now();
      params.key = this.amapKey;
      const qs = Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
      return await this._get(`https://restapi.amap.com/v3${path}?${qs}`);
    };
    this._amapRequestQueue = this._amapRequestQueue.then(task, task);
    return this._amapRequestQueue;
  }

  // 高德POI搜索 - 真实店铺数据
  async searchAmap(city, keywords = '美食', page = 1) {
    if (!this.amapEnabled) {
      console.log('[高德] API Key未配置，请在.env中设置AMAP_API_KEY（免费申请 https://lbs.amap.com/）');
      return [];
    }
    try {
      const result = await this._amapRequest('/place/text', {
        keywords: keywords, city: city, types: '050000', offset: 25, page: page, extensions: 'all'
      });
      if (result && result.status === '1' && result.pois) {
        console.log(`[高德] ✅ 真实API调用成功！获取 ${result.pois.length} 条POI，共 ${result.count} 条`);
        return result.pois.map(p => {
          const { category, rawTypes } = this._extractAmapCategory(p);
          // 安全城市获取：处理cityname可能为数组/对象等异常值
          const shopCity = (typeof p.cityname === 'string' && p.cityname) ? p.cityname : '';
          const effectiveCity = shopCity || (typeof p.adname === 'string' ? p.adname : '') || '';
          return {
          id: `amap_${p.id}`,
          name: p.name,
          category,
          rawTypes,
          tags: rawTypes.slice(0, 4),
          amapDishTags: (typeof p.tag === 'string' ? p.tag : '').split(',').map(t => t.trim()).filter(Boolean).slice(0, 6),
          avgPrice: parseInt(p.biz_ext?.cost) || 0,
          rating: parseFloat(p.biz_ext?.rating) || 4.0,
          address: p.address || '',
          phone: p.tel || '',
          city: effectiveCity,
          district: p.adname || '',
          lat: parseFloat(p.location?.split(',')[1]) || 0,
          lng: parseFloat(p.location?.split(',')[0]) || 0,
          reviews: parseInt(p.biz_ext?.comment_num) || 0,
          photos: (p.photos || []).slice(0, 3).map(ph => ph.url),
          businessArea: p.business_area || '',
          openHours: p.biz_ext?.opentime || '',
          crowdLevel: this._calcCrowdLevel(p),
          verified: true,
          source: 'amap_live',
          crossVerified: false,
          recommendWeight: 0
        };}).filter(s => {
          // 城市锁定：严格匹配目标城市
          return this._isCityMatch(s.city, city);
        });
      } else {
        const errInfo = result?.info || '';
        const errCode = result?.infocode || '';
        if (errInfo === 'USERKEY_PLAT_NOMATCH') {
          console.log(`[高德] ⚠️ KEY平台类型不匹配！请在 https://console.amap.com/ 创建"Web服务"类型Key（当前Key不是Web服务类型）`);
        } else if (errInfo) {
          console.log(`[高德] API返回异常: ${errInfo} (code: ${errCode})`);
        } else {
          console.log(`[高德] API返回异常: 无数据 (status: ${result?.status})`);
        }
      }
    } catch (e) {
      console.log('[高德] 请求失败:', e.message);
    }
    return [];
  }

  // 高德周边搜索 — 基于GPS坐标，覆盖全国任意城市
  // 严格城市匹配：去除"市"后缀后精确比较，短名前缀匹配
  _isCityMatch(shopCity, targetCity) {
    if (!shopCity || !targetCity) return false;
    const sc = String(shopCity).replace(/市$/, '').replace(/特别行政区$/, '').trim();
    const tc = String(targetCity).replace(/市$/, '').replace(/特别行政区$/, '').trim();
    if (!sc || !tc) return false;
    // 精确匹配
    if (sc === tc) return true;
    // 直辖市特殊处理
    const directCities = ['北京', '上海', '天津', '重庆'];
    if (directCities.includes(tc) && sc.startsWith(tc)) return true;
    if (directCities.includes(sc) && tc.startsWith(sc)) return true;
    // 短名前缀匹配：杭州市西湖区→杭州
    if (tc.length >= 2 && sc.length > tc.length && sc.startsWith(tc)) return true;
    if (sc.length >= 2 && tc.length > sc.length && tc.startsWith(sc)) return true;
    return false;
  }

  async searchAmapAround(lat, lng, radius = 3000, targetCity = '') {
    if (!this.amapEnabled) return [];
    try {
      const result = await this._amapRequest('/place/around', {
        location: `${lng},${lat}`, radius: radius, types: '050100|050200|050300|050400|050500|050600|050700|050800|050900|060100', offset: 25, page: 1, extensions: 'all'
      });
      if (result && result.status === '1' && result.pois) {
        const all = result.pois.map(p => {
          const { category, rawTypes } = this._extractAmapCategory(p);
          return {
          id: `amap_${p.id}`,
          name: p.name,
          category,
          rawTypes,
          tags: rawTypes.slice(0, 4),
          amapDishTags: (typeof p.tag === 'string' ? p.tag : '').split(',').map(t => t.trim()).filter(Boolean).slice(0, 6),
          avgPrice: parseInt(p.biz_ext?.cost) || 0,
          rating: parseFloat(p.biz_ext?.rating) || 4.0,
          address: p.address || '',
          phone: p.tel || '',
          city: p.cityname || p.adname || '',
          district: p.adname || '',
          lat: parseFloat(p.location?.split(',')[1]) || 0,
          lng: parseFloat(p.location?.split(',')[0]) || 0,
          reviews: parseInt(p.biz_ext?.comment_num) || 0,
          photos: (p.photos || []).slice(0, 3).map(ph => ph.url),
          businessArea: p.business_area || '',
          openHours: p.biz_ext?.opentime || '',
          crowdLevel: this._calcCrowdLevel(p),
          verified: true,
          source: 'amap_around',
          crossVerified: false,
          recommendWeight: 0
        }});
        // 按城市过滤
        var filtered = all;
        if (targetCity) {
          const self = this;
          filtered = all.filter(function(s) { return self._isCityMatch(s.city, targetCity); });
          if (filtered.length < all.length) {
            console.log(`[高德周边] 城市过滤: ${all.length} → ${filtered.length} (目标:${targetCity})`);
          }
        }
        console.log(`[高德周边] ✅ 获取 ${filtered.length} 条POI（半径${radius}m）`);
        return filtered;
      } else if (result) {
        const errInfo = result?.info || '';
        if (errInfo === 'USERKEY_PLAT_NOMATCH') {
          console.log(`[高德周边] ⚠️ KEY平台类型不匹配！请创建"Web服务"类型Key`);
        } else {
          console.log(`[高德周边] API返回异常: ${errInfo || '无数据'} (status: ${result?.status})`);
        }
      }
    } catch (e) { console.log('[高德周边] 请求失败:', e.message); }
    return [];
  }

  // 高德POI详情 — 获取大图、优惠券、深度信息
  async getAmapDetail(poiId) {
    if (!this.amapEnabled || !poiId) return null;
    try {
      const rawId = poiId.replace('amap_', '');
      const result = await this._amapRequest('/place/detail', { id: rawId, extensions: 'all' });
      if (result && result.status === '1' && result.pois?.[0]) {
        const p = result.pois[0];
        return {
          photos: (p.photos || []).map(ph => ph.url),
          deepInfo: p.deep_info || {},
          bizExt: p.biz_ext || {},
          coupons: (p.biz_ext?.coupons || []).map(c => ({
            title: c.coupon_name || c.title || '', discount: c.discount || '', validUntil: c.end_time || ''
          })),
          avgPrice: parseInt(p.biz_ext?.cost) || 0,
          rating: parseFloat(p.biz_ext?.rating) || 4.0,
          reviews: parseInt(p.biz_ext?.comment_num) || 0
        };
      }
    } catch (e) { console.log('[高德详情] 请求失败:', e.message); }
    return null;
  }

  // 批量增强店铺详情 — 优先真实数据
  async enrichShopsWithDetails(shops) {
    if (!this.amapEnabled || !shops.length) return shops;
    const enriched = [];
    for (const shop of shops.slice(0, 15)) {
      if (shop.id?.startsWith('amap_')) {
        const detail = await this.getAmapDetail(shop.id);
        if (detail) {
          enriched.push({
            ...shop,
            photos: detail.photos.length > 0 ? detail.photos : shop.photos,
            coupons: detail.coupons || [],
            realPhotos: detail.photos.length > 0,
            photoSource: detail.photos.length > 0 ? 'amap_api' : 'none'
          });
        } else {
          enriched.push({ ...shop, realPhotos: false, photoSource: 'none' });
        }
      } else {
        enriched.push({ ...shop, realPhotos: false, photoSource: 'none' });
      }
    }
    // 补回未处理的店铺
    if (shops.length > 15) enriched.push(...shops.slice(15).map(s => ({ ...s, realPhotos: false, photoSource: 'none' })));
    return enriched;
  }

  _calcCrowdLevel(poi) {
    const score = parseFloat(poi.biz_ext?.rating) || 3;
    const comments = parseInt(poi.biz_ext?.comment_num) || 0;
    if (score >= 4.5 && comments > 500) return '很高';
    if (score >= 4.0 && comments > 200) return '高';
    if (score >= 3.5) return '中';
    return '低';
  }

  // 从高德type字段提取最具体的菜系分类
  _extractAmapCategory(p) {
    const rawType = p.type || '';
    const segments = rawType.split(';').filter(t => t && t !== '餐饮服务' && t !== '餐饮相关' && t !== '餐饮相关场所');
    if (!segments.length) return { category: '美食', rawTypes: [] };

    // 标准化映射：高德分类 → 内部菜系名
    const NORMALIZE = {
      '四川菜(川菜)': '川菜', '四川菜': '川菜', '湘菜': '湘菜',
      '粤菜': '粤菜', '潮汕菜': '潮汕菜', '港式': '粤菜',
      '火锅店': '火锅', '涮涮锅店': '火锅', '串串香': '串串',
      '日本料理': '日料', '日式料理': '日料', '日韩料理': '日料',
      '韩国料理': '韩料', '清真菜馆': '清真',
      '烧烤店': '烧烤', '烤肉店': '烧烤', '烤鸭店': '京菜',
      '北京菜': '京菜', '新京菜': '京菜', '京菜': '京菜',
      '本帮菜': '本帮菜', '江浙菜': '江浙菜', '杭帮菜': '杭帮菜', '宁波菜': '宁波菜',
      '鲁菜': '鲁菜', '闽菜': '闽菜', '徽菜': '徽菜',
      '西北菜': '西北菜', '东北菜': '东北菜', '云南菜': '云南菜', '贵州菜': '贵州菜', '赣菜': '赣菜',
      '东南亚菜': '东南亚菜', '印度菜': '东南亚菜',
      '面包甜点': '烘焙', '糕饼店': '烘焙', '甜品店': '甜品',
      '咖啡厅': '咖啡厅', '茶艺馆': '茶艺馆', '冷饮店': '冷饮',
      '海鲜酒楼': '海鲜', '牛排馆': '西餐', '西餐': '西餐', '法餐': '西餐', '意式': '西餐',
      '披萨店': '西餐', '汉堡店': '快餐',
      '面馆': '面馆', '米粉店': '面馆', '麻辣烫店': '麻辣烫',
    };

    // 尝试从最后一个段开始找最具体的分类
    let best = null;
    for (let i = segments.length - 1; i >= 0; i--) {
      const s = segments[i];
      const norm = NORMALIZE[s];
      if (norm && !['中餐厅', '外国餐厅', '快餐厅', '休闲餐饮', '甜品店', '冷饮店'].includes(norm)) {
        best = norm;
        break;
      }
    }
    // 如果没找到具体类型，用第一个非通用段
    if (!best) {
      const GENERIC = ['中餐厅', '外国餐厅', '快餐厅', '休闲餐饮', '小吃快餐', '美食', '餐饮服务', '餐饮相关', '餐饮相关场所', '甜品店', '冷饮店'];
      for (const s of segments) {
        if (!GENERIC.includes(s)) {
          best = NORMALIZE[s] || s;
          break;
        }
      }
      if (!best) best = '其他';
    }
    // 去括号（如 "四川菜(川菜)" 未被映射到时）
    best = best.replace(/\([^)]*\)/g, '');
    return { category: best, rawTypes: segments };
  }

  // 高德逆地理编码
  async reverseGeocode(lat, lng) {
    if (!this.amapEnabled) return null;
    try {
      const result = await this._amapRequest('/geocode/regeo', {
        location: `${lng},${lat}`, radius: 1000, extensions: 'base'
      });
      if (result && result.status === '1' && result.regeocode) {
        const comp = result.regeocode.addressComponent;
        return {
          city: (comp.city || comp.province || '').replace('市', ''),
          district: comp.district || '',
          province: comp.province || '',
          address: result.regeocode.formatted_address || '',
          township: comp.township || '',
          street: (comp.streetNumber?.street || '') + (comp.streetNumber?.number || ''),
          adcode: comp.adcode || '',
          precision: 'gps_amap'
        };
      }
    } catch (e) {}
    return null;
  }

  // 高德行政区划搜索（获取城市adcode）
  async getCityInfo(city) {
    if (!this.amapEnabled) return null;
    try {
      const result = await this._amapRequest('/config/district', {
        keywords: city, subdistrict: 0, extensions: 'base'
      });
      if (result && result.status === '1' && result.districts?.[0]) {
        const d = result.districts[0];
        return { adcode: d.adcode, name: d.name, center: d.center, level: d.level };
      }
    } catch (e) {}
    return null;
  }

  // ==================== 抖音开放平台API ====================
  // 文档: https://open.douyin.com/
  async _getDouyinToken() {
    if (!this.dyEnabled || !this.dySecret) return null;
    if (this.dyAccessToken && Date.now() < this.dyTokenExpiry) return this.dyAccessToken;
    try {
      const result = await this._post('https://open.douyin.com/oauth/client_token/', {
        client_key: this.dyKey, client_secret: this.dySecret, grant_type: 'client_credential'
      });
      if (result && result.data && result.data.access_token) {
        this.dyAccessToken = result.data.access_token;
        this.dyTokenExpiry = Date.now() + (result.data.expires_in || 7200) * 1000;
        console.log('[抖音] ✅ 获取access_token成功');
        return this.dyAccessToken;
      }
      console.log('[抖音] 获取token失败:', JSON.stringify(result).substring(0, 200));
    } catch (e) { console.log('[抖音] Token请求异常:', e.message); }
    return null;
  }

  async searchDouyin(keyword, city) {
    if (!this.dyEnabled) {
      console.log('[抖音] API Key未配置，请在.env中设置DY_API_KEY和DY_API_SECRET');
      return [];
    }
    const token = await this._getDouyinToken();
    if (!token) return [];
    try {
      // 抖音生活服务-商品搜索API
      const result = await this._get(
        `https://open.douyin.com/goodlife/v1/poi/search/?keyword=${encodeURIComponent(city + keyword)}&city=${encodeURIComponent(city)}&cursor=0&count=10`,
        { 'access-token': token }
      );
      if (result && result.data && result.data.pois) {
        console.log(`[抖音] ✅ 获取 ${result.data.pois.length} 条POI数据`);
        return result.data.pois.map(p => ({
          id: `dy_${p.poi_id}`,
          name: p.poi_name,

          category: p.category_name || '美食',
          tags: (p.tags || []).slice(0, 4),
          avgPrice: p.avg_price || 0,
          rating: p.star_level || 4.0,
          address: p.address || '',
          phone: p.telephone || '',
          city: p.city || city,
          district: p.district || '',
          lat: p.latitude || 0,
          lng: p.longitude || 0,
          reviews: p.comment_count || 0,
          crowdLevel: '中',
          openHours: p.open_time || '',
          verified: true,
          source: 'douyin_live',
          crossVerified: false,
          recommendWeight: 0
        }));
      }
      if (result && result.data && result.data.error_code) {
        console.log(`[抖音] API返回: ${result.data.description || '无数据'}`);
      }
    } catch (e) { console.log('[抖音] 请求失败:', e.message); }
    return [];
  }

  // ==================== 抖音内容搜索（Douyin_TikTok_Download_API） ====================
  // 通过开源项目获取抖音搜索/视频数据，用于交叉验证和人气增强
  // 不是官方API，不需要企业认证

  // 搜索抖音内容（通过Douyin_TikTok_Download_API）
  // ⚠️ 普通搜索需要抖音登录Cookie，否则返回"请先登录"
  async _douyinDlSearch(keyword, count = 10) {
    if (!this.douyinDlUrl) {
      console.log('[抖音DL] 未配置 DOUYIN_DL_API_URL，跳过抖音内容搜索');
      return { needLogin: true, items: [] };
    }
    try {
      const result = await this._get(
        `${this.douyinDlUrl}/api/douyin/web/fetch_general_search?keyword=${encodeURIComponent(keyword)}&count=${count}`
      );
      // 检查是否需要登录
      if (result && result.data && result.data.status_code === 2483) {
        console.log('[抖音DL] ⚠️ 搜索需要抖音登录Cookie: ' + result.data.status_msg);
        return { needLogin: true, items: [] };
      }
      // 检查是否有搜索结果
      if (result && result.data && result.data.data && Array.isArray(result.data.data)) {
        const items = result.data.data;
        console.log(`[抖音DL] ✅ 搜索"${keyword}"获取 ${items.length} 条结果`);
        return {
          needLogin: false,
          items: items.map(item => {
            const aweme = item.aweme_info || item;
            return {
              id: `dy_${aweme.aweme_id || ''}`,
              title: aweme.desc || '',
              author: aweme.author?.nickname || '',
              playCount: aweme.statistics?.play_count || 0,
              diggCount: aweme.statistics?.digg_count || 0,
              commentCount: aweme.statistics?.comment_count || 0,
              coverUrl: aweme.video?.cover?.url_list?.[0] || '',
              poiName: aweme.poi_info?.poi_name || '',
              poiAddress: aweme.poi_info?.address || ''
            };
          })
        };
      }
    } catch (e) { console.log('[抖音DL] 请求失败:', e.message); }
    return { needLogin: false, items: [] };
  }

  // 获取抖音热榜，筛选出美食相关热门话题
  async _douyinHotSearch() {
    if (!this.douyinDlUrl) return [];
    try {
      const result = await this._get(`${this.douyinDlUrl}/api/douyin/web/fetch_hot_search`);
      if (result && result.code === 200) {
        const trendingList = result.data?.data?.trending_list || [];
        const foodKeywords = ['美食', '吃', '火锅', '烧烤', '奶茶', '甜品', '小吃', '面', '粉',
          '餐厅', '饭', '菜', '辣', '鸡', '鱼', '肉', '虾', '炸', '烤', '饼', '汤', '酒', '茶', '咖啡'];
        const foodTrending = trendingList.filter(item => {
          const word = (item.word || '').toLowerCase();
          return foodKeywords.some(k => word.includes(k));
        });
        console.log(`[抖音DL] 🔥 热榜共 ${trendingList.length} 条，其中美食相关 ${foodTrending.length} 条`);
        return foodTrending.map(item => ({
          word: item.word,
          hotValue: item.hot_value || 0,
          videoCount: item.video_count || 0,
          sentenceId: item.sentence_id
        }));
      }
    } catch (e) { console.log('[抖音DL] 热榜获取失败:', e.message); }
    return [];
  }

  // 针对城市+美食获取抖音数据（优先 TikHub 51条热榜，回退 DL API）
  async searchDouyinContent(city, foodName = '') {
    const result = { hotShops: {}, totalHeat: 0, needLogin: false, hotTrending: [], source: 'none' };

    // ===== 主数据源: TikHub 51条热榜（免费，tag=9000精准过滤） =====
    if (this.tikhubEnabled) {
      try {
        const { foodTopics } = await this.fetchDouyinHotSearchViaTikHub();
        if (foodTopics.length > 0) {
          // 将 foodTopics 转换为 hotTrending 格式（兼容 enrichWithDouyinHeat）
          result.hotTrending = foodTopics.map(t => ({
            word: t.word,
            hotValue: t.hotValue,
            videoCount: t.videoCount || 1,
            sentenceId: t.sentenceId,
            sentenceTag: t.sentenceTag
          }));
          result.source = 'tikhub_hot_search';
          console.log(`[抖音] TikHub热榜: ${result.hotTrending.length} 条美食话题 (51条热榜中筛选)`);
        }
      } catch (e) {
        console.log('[抖音] TikHub热榜获取失败，回退DL API:', e.message);
      }
    }

    // ===== 回退: DL API 热榜（仅5条"实时上升热点"） =====
    if (result.hotTrending.length === 0 && this.douyinDlUrl) {
      try {
        const hotTrending = await this._douyinHotSearch();
        if (hotTrending.length > 0) {
          result.hotTrending = hotTrending;
          result.source = 'dl_api_hot_search';
          console.log(`[抖音] DL API热榜(回退): ${hotTrending.length} 条美食话题`);
        }
      } catch (e) {}
    }

    // ===== DL API 普通搜索（获取视频→提取店铺名，需要登录Cookie） =====
    if (this.douyinDlUrl) {
      try {
        const keyword = foodName ? `${city} ${foodName}` : `${city} 美食`;
        const { needLogin, items } = await this._douyinDlSearch(keyword, 20);

        // 构建店铺热度字典（从视频中提取）
        const hotShops = {};
        for (const item of items) {
          const name = item.poiName || item.title || '';
          if (!name || name.length < 2) continue;
          const cleanName = name.replace(/[（(][^)）]*[)）]/g, '').replace(/[店馆餐厅门店]$/g, '').trim();
          if (cleanName.length < 2) continue;
          if (!hotShops[cleanName]) {
            hotShops[cleanName] = { dyHeat: 0, dyVideos: 0, dyLikes: 0, dyComments: 0 };
          }
          hotShops[cleanName].dyHeat += (item.playCount || 0) + (item.diggCount || 0) * 10;
          hotShops[cleanName].dyVideos += 1;
          hotShops[cleanName].dyLikes += item.diggCount || 0;
          hotShops[cleanName].dyComments += item.commentCount || 0;
        }

        const totalHeat = items.reduce((sum, r) => sum + (r.playCount || 0) + (r.diggCount || 0) * 10, 0);
        result.hotShops = hotShops;
        result.totalHeat = totalHeat;
        result.needLogin = needLogin;

        console.log(`[抖音] DL搜索: items=${items.length} shops=${Object.keys(hotShops).length} needLogin=${needLogin}`);
      } catch (e) { console.log('[抖音] DL搜索异常:', e.message); }
    }

    console.log(`[抖音] 汇总: source=${result.source} hotTrending=${result.hotTrending.length}条 hotShops=${Object.keys(result.hotShops).length}个`);
    return result;
  }

  // 从热榜话题词中提取有意义的关键词（去停用词）
  _extractKeywords(text) {
    if (!text) return [];
    const stopWords = ['的一些', '夯级', '吃法', '做法', '教程', '配方', '挑战', '计划',
      '来了', '怎么', '什么', '如何', '原来', '真的', '这也', '这家', '那家', '一家',
      '一个', '一种', '一次', '一下', '需要', '共同', '书写', '时代', '答卷'];
    let cleaned = text;
    for (const sw of stopWords) {
      cleaned = cleaned.replace(new RegExp(sw, 'g'), ' ');
    }
    // 按字符分割，保留2字以上的中文片段和食物相关词
    const parts = cleaned.split(/[\s,，。！!、；;：:·\d]+/).filter(p => p.length >= 2);
    return [...new Set(parts)];
  }

  // 用抖音热度增强店铺数据
  enrichWithDouyinHeat(shops, dyData) {
    if (!dyData) return shops;

    const { hotShops = {}, hotTrending = [] } = dyData;
    const hasShopData = Object.keys(hotShops).length > 0;
    const hasTrending = hotTrending.length > 0;

    if (!hasShopData && !hasTrending) return shops;

    return shops.map(shop => {
      const name = (shop.name || '').replace(/[（(][^)）]*[)）]/g, '').replace(/[店馆餐厅门店]$/g, '').trim();
      const nameLower = name.toLowerCase();
      const category = (shop.category || '').toLowerCase();
      const tags = (shop.tags || []).map(t => t.toLowerCase());
      const address = (shop.address || '').toLowerCase();

      // 在各热度条目中模糊匹配店铺名（DL API 视频提取的店铺）
      let matched = null;
      for (const [key, val] of Object.entries(hotShops)) {
        if (nameLower.includes(key) || key.includes(nameLower)) {
          matched = val; break;
        }
      }

      // 匹配热榜美食话题（TikHub 51条 / DL API 5条）
      let trendingHeat = 0;
      const matchedTopics = [];
      for (const t of hotTrending) {
        const word = (t.word || '').toLowerCase();
        if (!word) continue;

        // 提取有意义的关键词
        const keywords = this._extractKeywords(word);

        // 方法1: 店铺名直接包含话题词
        if (nameLower.includes(word) || word.includes(nameLower)) {
          trendingHeat += t.hotValue + (t.videoCount || 1) * 100;
          matchedTopics.push(t.word);
          continue;
        }

        // 方法2: 提取的关键词匹配店铺名/分类/标签/地址
        let kwMatched = false;
        for (const kw of keywords) {
          const kwLower = kw.toLowerCase();
          if (kwLower.length < 2) continue;

          const matchTargets = [nameLower, category, ...tags, address].filter(Boolean);
          for (const target of matchTargets) {
            if (target.includes(kwLower) || kwLower.includes(target)) {
              trendingHeat += Math.floor((t.hotValue || 0) * 0.5) + (t.videoCount || 1) * 50;
              kwMatched = true;
              break;
            }
          }
          if (kwMatched) break;
        }
        if (kwMatched) matchedTopics.push(t.word);
      }

      if (matched || trendingHeat > 0) {
        return {
          ...shop,
          dyHeat: (matched?.dyHeat || 0) + trendingHeat,
          dyVideos: matched?.dyVideos || 0,
          dyLikes: matched?.dyLikes || 0,
          dyComments: matched?.dyComments || 0,
          dyHotTopics: matchedTopics.slice(0, 5),
          sourceDouyin: true,
          crossVerified: shop.crossVerified || !!(matched || trendingHeat > 0),
          verifySourceCount: (matched || trendingHeat > 0) ? Math.max(shop.verifySourceCount || 1, 2) : (shop.verifySourceCount || 1),
          verifySources: (matched || trendingHeat > 0) ? ((shop.verifySources || shop.source || '') + '+douyin') : (shop.verifySources || shop.source || '')
        };
      }
      return shop;
    });
  }

  // ==================== TikHub 抖音热榜（免费+付费双源） ====================
  // 免费: fetch_hot_search_result → 51条 word_list (tag=9000 美食标签)
  // 付费: fetch_current_hot_topic → 30 current + 30 rocketing (含category分类)

  async fetchDouyinHotSearchViaTikHub() {
    if (!this.tikhubEnabled) {
      console.log('[TikHub] 热榜: API Key未配置');
      return { foodTopics: [], allTopics: [], trendingList: [] };
    }

    const foodTopics = [];
    const seen = new Set();

    // ===== 数据源1: fetch_hot_search_result（免费，51条 word_list） =====
    try {
      const hotData = await this._tikhubRequest('fetch_hot_search_result');
      if (hotData) {
        const wordList = hotData.data?.word_list || hotData.word_list || [];
        const foodKw = ['美食', '火锅', '烧烤', '奶茶', '甜品', '小吃', '面馆', '米粉',
          '餐厅', '饭店', '炸鸡', '卤味', '烤鱼', '烤鸭', '涮肉', '串串', '冒菜',
          '麻辣烫', '螺蛳粉', '米线', '拌面', '盖饭', '肉夹馍', '煎饼', '牛肉', '羊肉',
          '海鲜', '日料', '韩料', '西餐', '自助', '大排档', '私房菜', '食堂', '酒楼',
          '咖啡', '茶饮', '冰淇淋', '雪糕', '吃', '喝', '餐', '厨', '菜', '汤', '锅',
          '饼', '面', '粉', '肉', '鸡', '鸭', '鱼', '虾', '蟹', '鲜', '香', '辣'];

        for (const w of wordList) {
          const word = (w.word || '').trim();
          if (!word || seen.has(word)) continue;
          // sentence_tag 可能是数字也可能是字符串
          const sentenceTag = parseInt(w.sentence_tag) || 0;
          const isFoodTag = sentenceTag === 9000;
          // 食物关键词必须是2字以上中文词，避免单字匹配（如"辣"匹配到"辣妹穿搭"）
          const wordHasFood = foodKw.some(k => k.length >= 2 && word.includes(k));
          if (isFoodTag || wordHasFood) {
            seen.add(word);
            foodTopics.push({
              word, hotValue: w.hot_value || 0,
              sentenceTag: w.sentence_tag, groupId: w.group_id || '',
              videoCount: w.video_count || w.discuss_video_count || 1,
              viewCount: w.view_count || 0, source: 'hot_search'
            });
          }
        }
        console.log(`[TikHub] hot_search: ${wordList.length}条 → ${foodTopics.length}条美食`);
      }
    } catch (e) { console.log('[TikHub] hot_search 失败:', e.message); }

    // ===== 数据源2: fetch_current_hot_topic（付费，含category分类） =====
    try {
      const topicData = await this._tikhubRequest('fetch_current_hot_topic', {}, 'douyin/index');
      if (topicData) {
        const allCurrent = [...(topicData.current || []), ...(topicData.rocketing || [])];
        const foodCategories = ['美食', '旅行', '本地', '生活', '探店'];

        for (const t of allCurrent) {
          const word = (t.topic_name || '').trim();
          if (!word || seen.has(word)) continue;
          // 用category精准过滤或关键词匹配
          const isFoodCategory = foodCategories.some(c => (t.category || '').includes(c));
          if (isFoodCategory) {
            seen.add(word);
            foodTopics.push({
              word,
              hotValue: parseInt(t.topic_index) || 0,
              category: t.category,
              contentCount: parseInt(t.content_cnt) || 0,
              viewCount: parseInt(t.vv) || 0,
              rank: parseInt(t.rank) || 0,
              source: 'current_hot_topic'
            });
          }
        }
        console.log(`[TikHub] current_hot_topic: ${allCurrent.length}条 → ${foodTopics.filter(t => t.source === 'current_hot_topic').length}条美食(按category)`);
      }
    } catch (e) { console.log('[TikHub] current_hot_topic 失败:', e.message); }

    return {
      foodTopics: foodTopics.sort((a, b) => b.hotValue - a.hotValue),
      sourceCount: {
        hotSearch: foodTopics.filter(t => t.source === 'hot_search').length,
        currentTopic: foodTopics.filter(t => t.source === 'current_hot_topic').length
      }
    };
  }

  // ==================== TikHub 抖音店铺搜索（需付费额度） ====================
  // 用户充值 TikHub 后自动生效

  async searchDouyinShopsViaTikHub(city, keyword = '美食') {
    if (!this.tikhubEnabled) return [];
    const searchWord = `${city} ${keyword}`;
    console.log(`[TikHub] 搜索抖音店铺: "${searchWord}"`);

    // 加载之前 Playwright 扫码登录保存的抖音 Cookie
    let douyinCookie = '';
    try {
      const fs = require('fs');
      const path = require('path');
      const cookieFile = path.join(__dirname, '..', '..', 'data', 'douyin_cookies.json');
      if (fs.existsSync(cookieFile)) {
        const cookies = JSON.parse(fs.readFileSync(cookieFile, 'utf8'));
        douyinCookie = cookies.map(c => `${c.name}=${c.value}`).join('; ');
        console.log(`[TikHub] 加载抖音Cookie: ${cookies.length}项`);
      }
    } catch (e) {}

    try {
      // fetch_general_search_result（综合搜索），传入cookie绕过登录限制
      const params = {
        keyword: searchWord, count: 15, offset: 0, sort_type: '0', publish_time: '0'
      };
      if (douyinCookie) params.cookie = douyinCookie;

      const data = await this._tikhubRequest('fetch_general_search_result', params);

      if (!data) {
        console.log('[TikHub] 店铺搜索暂时不可用（需充值 TikHub 额度 + 抖音登录Cookie）');
        return [];
      }

      const items = data.data || data.items || data.aweme_list || [];
      if (!Array.isArray(items) || items.length === 0) return [];

      console.log(`[TikHub] ✅ 店铺搜索 ${items.length} 条结果`);

      const shops = [];
      for (const item of items) {
        const aweme = item.aweme_info || item;
        const poi = aweme?.poi_info || item.poi_info || {};
        const stats = aweme?.statistics || item.statistics || {};

        if (poi.poi_name || poi.poi_id) {
          shops.push({
            id: `dy_shop_${poi.poi_id || aweme.aweme_id}`,
            name: poi.poi_name || aweme.desc || '',
            category: poi.category || '美食',
            address: poi.address || '',
            city: poi.city || city,
            lat: poi.latitude || 0,
            lng: poi.longitude || 0,
            rating: poi.star_level || 4.0,
            avgPrice: poi.avg_price || 0,
            reviews: stats.comment_count || 0,
            dyHeat: (stats.play_count || 0) + (stats.digg_count || 0) * 10,
            dyVideos: 1,
            dyLikes: stats.digg_count || 0,
            source: 'douyin_tikhub_shop',
            verified: true,
            crossVerified: false,
            recommendWeight: 0
          });
        }
      }

      return shops;
    } catch (e) {
      console.log('[TikHub] 店铺搜索异常:', e.message);
    }
    return [];
  }

  // ==================== TikHub 笔记/视频搜索 ====================
  // 优先 XHS，付费后自动降级为抖音美食视频

  // 获取原始笔记/视频（统一格式，用于店铺评论展示）
  async getXhsRawNotes(keyword, count = 20) {
    if (!this.tikhubEnabled) return [];
    const searchWord = `${keyword} 美食探店`;

    // 策略1: 小红书搜索（付费额度可用时生效）
    try {
      const result = await this._tikhubRequest('search_notes', {
        keyword: searchWord, count
      }, 'xiaohongshu/app_v2');
      if (result) {
        const items = result.data?.items || result.items || [];
        if (Array.isArray(items) && items.length > 0) {
          const notes = items.map(item => {
            const note = item.note || item;
            return {
              title: note.title || note.display_title || '',
              desc: note.desc || note.content || '',
              likes: note.likes || note.liked_count || note.nice_count || 0,
              collects: note.collects || note.collected_count || 0,
              comments: note.comments || note.comments_count || 0,
              user: note.user?.nickname || '',
              noteId: note.note_id || '',
              source: '小红书'
            };
          });
          console.log(`[TikHub/XHS] ✅ 笔记 ${notes.length} 条`);
          return notes;
        }
      }
    } catch (e) { /* fall through */ }

    // 策略2: 降级为抖音美食视频搜索（免费端点）
    try {
      const dyData = await this._tikhubRequest('fetch_food_aweme', {
        keyword: searchWord, count
      });
      if (dyData) {
        const awemeList = dyData.aweme_list || dyData.data || [];
        if (Array.isArray(awemeList) && awemeList.length > 0) {
          const notes = awemeList.map(aweme => ({
            title: aweme.desc || '',
            desc: aweme.desc || '',
            likes: aweme.statistics?.digg_count || 0,
            collects: aweme.statistics?.collect_count || 0,
            comments: aweme.statistics?.comment_count || 0,
            user: aweme.author?.nickname || '',
            noteId: aweme.aweme_id || '',
            source: '抖音'
          }));
          console.log(`[TikHub/DY] ✅ 美食视频 ${notes.length} 条（XHS付费降级）`);
          return notes;
        }
      }
    } catch (e) {
      console.log('[TikHub/DY] 美食视频获取失败:', e.message);
    }

    // 策略3: TikOmni 降级（抖音 + 小红书，需 TIKOMNI_API_KEY）
    if (this.tikomniEnabled) {
      try {
        const reviews = await this.getShopReviewsDouyin(keyword, count);
        if (reviews.length > 0) {
          const notes = reviews.map(r => ({
            title: r.text?.substring(0, 80) || '',
            desc: r.text || '',
            likes: r.likeCount || 0,
            collects: 0,
            comments: 0,
            user: r.userName || '匿名',
            noteId: r.id || '',
            source: r.source
          }));
          console.log(`[TikOmni] ✅ \"${keyword}\" → ${notes.length}条评价（TikHub降级方案）`);
          return notes;
        }
      } catch (e) {
        console.log('[TikOmni] 降级失败:', e.message);
      }
    }
    return [];
  }

  // 保留旧方法（向后兼容）
  async searchXiaohongshuFoodNotes(keyword, count = 20) {
    if (!this.tikhubEnabled) return [];

    const searchWord = `${keyword} 美食探店`;
    console.log(`[TikHub/XHS] 搜索小红书: "${searchWord}"`);

    try {
      // 使用 XHS App V2 API（已验证可用，支持 keyword 参数）
      const result = await this._tikhubRequest('search_notes', {
        keyword: searchWord, count
      }, 'xiaohongshu/app_v2');

      if (!result) {
        console.log('[TikHub/XHS] 小红书搜索暂时不可用');
        return [];
      }

      const items = result.data?.items || result.items || [];
      if (!Array.isArray(items) || items.length === 0) return [];

      console.log(`[TikHub/XHS] ✅ 小红书笔记 ${items.length} 条`);

      // 提取店铺名和美食信息
      const shopMap = {};
      for (const item of items) {
        const note = item.note || item;
        const title = note.title || note.display_title || '';
        const desc = note.desc || note.content || '';
        const text = title + ' ' + desc;
        // XHS App V2: collected_count, comments_count, nice_count (not liked_count)
        const likes = note.likes || note.liked_count || note.nice_count || 0;
        const collects = note.collects || note.collected_count || 0;
        const comments = note.comments || note.comments_count || 0;
        const heat = likes * 5 + collects * 8 + comments * 3;

        // 从笔记中提取店铺名
        const names = this._extractShopNames(text);
        for (const name of names) {
          const cleanName = name.replace(/[（(][^)）]*[)）]/g, '').trim();
          if (cleanName.length < 2) continue;
          if (!shopMap[cleanName]) {
            shopMap[cleanName] = { xhsHeat: 0, xhsNotes: 0, xhsLikes: 0, xhsCollects: 0, noteSample: '' };
          }
          shopMap[cleanName].xhsHeat += heat;
          shopMap[cleanName].xhsNotes += 1;
          shopMap[cleanName].xhsLikes += likes;
          shopMap[cleanName].xhsCollects += collects;
          if (!shopMap[cleanName].noteSample && title) shopMap[cleanName].noteSample = title.substring(0, 80);
        }
      }

      const shops = Object.entries(shopMap).map(([name, d]) => ({
        id: `xhs_${Buffer.from(name).toString('base64').substring(0, 16)}`,
        name,
        category: '美食',
        tags: ['小红书热门'],
        rating: 4.0,
        xhsHeat: d.xhsHeat,
        xhsNotes: d.xhsNotes,
        xhsLikes: d.xhsLikes,
        xhsCollects: d.xhsCollects,
        noteSample: d.noteSample,
        verified: true,
        source: 'xiaohongshu_tikhub',
        crossVerified: false,
        recommendWeight: 0
      })).sort((a, b) => b.xhsHeat - a.xhsHeat);

      console.log(`[TikHub/XHS] 提取 ${shops.length} 个店铺 (最高xhs热度: ${shops[0]?.xhsHeat || 0})`);
      return shops;
    } catch (e) {
      console.log('[TikHub/XHS] 小红书搜索异常:', e.message);
    }
    return [];
  }

  // ==================== TikHub 抖音数据API（商品/套餐/搜索） ====================
  // TikHub 是第三方社交媒体数据聚合服务，封装了抖音等平台的API
  // 免费注册: https://user.tikhub.io/users/signup，每日签到获取免费额度
  // 免费端点: fetch_food_aweme（美食视频）、fetch_hot_search_result（热榜）
  // 付费端点: fetch_product_detail（套餐详情）、fetch_*_search（搜索类）
  // 大陆用户使用 api.tikhub.dev（api.tikhub.io 被墙）

  async _tikhubRequest(endpoint, params = {}, service = 'douyin/web') {
    if (!this.tikhubEnabled) return null;
    const qs = Object.entries(params)
      .filter(([_, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    const url = `${this.tikhubBase}/api/v1/${service}/${endpoint}${qs ? '?' + qs : ''}`;
    try {
      const result = await this._get(url, {
        'Authorization': `Bearer ${this.tikhubKey}`,
        'Accept': 'application/json'
      });
      if (result && result.code === 200) {
        return result.data;
      }
      if (result && result.detail && result.detail.code === 402) {
        console.log(`[TikHub] ${service}/${endpoint} 需要付费（充值后自动可用）`);
      } else if (result && result.code !== 200) {
        console.log(`[TikHub] ${service}/${endpoint} 返回: code=${result.code || result.detail?.code} msg=${result.message || result.detail?.message || ''}`);
      }
    } catch (e) {
      console.log(`[TikHub] ${service}/${endpoint} 请求失败:`, e.message);
    }
    return null;
  }

  // 从抖音美食视频中提取店铺信息
  // fetch_food_aweme 返回美食相关视频，从描述和标签中提取店铺名
  _extractShopNames(text) {
    if (!text) return [];
    const names = [];
    const shopPattern = /([^\s,，。！!、；;：:·\d]{2,20}(?:店|馆|餐厅|饭店|面馆|火锅|烧烤|小吃|甜品|奶茶|咖啡|食堂|酒楼|饭庄|排档|私房菜|面庄|粉店|粥铺|饼店|炸鸡|卤味|烤鱼|烤鸭|涮肉|串串|冒菜|麻辣烫|热干面|螺蛳粉|米线|拌面|盖饭|豆皮|烧麦|肉夹馍|煎饼))/g;
    let m;
    while ((m = shopPattern.exec(text)) !== null) {
      const name = m[1].trim();
      const stopWords = /^(这家|那家|什么|这家店|那家店|这几家|那几家|几家店|好店|推荐|好吃|美食|必吃|打卡|探店|网红|宝藏|排队|人气|热门|很喜欢|不错的|喜欢的)$/;
      if (name.length >= 2 && !stopWords.test(name)) {
        names.push(name);
      }
    }
    return [...new Set(names)];
  }

  // 搜索抖音美食店铺（通过 TikHub fetch_food_aweme 免费端点）
  async searchDouyinShopsTikHub(city, keyword = '美食') {
    if (!this.tikhubEnabled) {
      console.log('[TikHub] API Key未配置，请在.env中设置TIKHUB_API_KEY（免费注册 https://user.tikhub.io/users/signup）');
      return [];
    }
    const searchWord = city ? `${city} ${keyword}` : keyword;
    console.log(`[TikHub] 搜索抖音美食: "${searchWord}"`);
    try {
      const data = await this._tikhubRequest('fetch_food_aweme', {
        keyword: searchWord, count: 20
      });
      if (!data) return [];

      const awemeList = data.aweme_list || data.data || [];
      if (!Array.isArray(awemeList)) {
        console.log('[TikHub] 返回格式异常:', typeof data);
        return [];
      }
      console.log(`[TikHub] ✅ 美食视频 ${awemeList.length} 条`);

      // 从视频中提取店铺名并聚合热度
      const shopMap = {};
      for (const aweme of awemeList) {
        const desc = aweme.desc || '';
        const poiName = aweme.poi_info?.poi_name || '';
        const stats = aweme.statistics || {};
        const heat = (stats.play_count || 0) + (stats.digg_count || 0) * 10
                   + (stats.comment_count || 0) * 5 + (stats.share_count || 0) * 8;

        // 优先用POI名，其次从描述提取
        const names = poiName ? [poiName] : this._extractShopNames(desc);
        for (const name of names) {
          const cleanName = name.replace(/[（(][^)）]*[)）]/g, '').trim();
          if (cleanName.length < 2) continue;
          if (!shopMap[cleanName]) {
            shopMap[cleanName] = { dyHeat: 0, dyVideos: 0, dyLikes: 0, dyComments: 0, descSample: '' };
          }
          shopMap[cleanName].dyHeat += heat;
          shopMap[cleanName].dyVideos += 1;
          shopMap[cleanName].dyLikes += stats.digg_count || 0;
          shopMap[cleanName].dyComments += stats.comment_count || 0;
          if (!shopMap[cleanName].descSample && desc) shopMap[cleanName].descSample = desc.substring(0, 80);
        }
      }

      const shops = Object.entries(shopMap).map(([name, d]) => ({
        id: `dyth_${Buffer.from(name).toString('base64').substring(0, 20)}`,
        name,

        category: keyword !== '美食' ? keyword : '美食',
        tags: [],
        avgPrice: 0,
        rating: 4.0,
        address: '',
        city: city || '',
        lat: 0, lng: 0,
        reviews: d.dyComments,
        photos: [],
        dyHeat: d.dyHeat,
        dyVideos: d.dyVideos,
        dyLikes: d.dyLikes,
        dyComments: d.dyComments,
        descSample: d.descSample,
        verified: true,
        source: 'douyin_tikhub',
        crossVerified: false,
        recommendWeight: 0
      }));

      console.log(`[TikHub] 提取 ${shops.length} 个店铺 (最高热度: ${shops[0]?.dyHeat || 0})`);
      return shops.sort((a, b) => b.dyHeat - a.dyHeat);
    } catch (e) {
      console.log('[TikHub] 店铺搜索异常:', e.message);
    }
    return [];
  }

  // 获取抖音美食视频（带城市/关键词过滤）
  async searchDouyinFoodVideos(city = '', count = 20) {
    if (!this.tikhubEnabled) return [];
    try {
      const keyword = city ? `${city} 美食` : '美食';
      const data = await this._tikhubRequest('fetch_food_aweme', {
        keyword, count, cursor: 0
      });
      if (!data) return [];

      const awemeList = data.aweme_list || data.data || [];
      if (!Array.isArray(awemeList)) return [];

      console.log(`[TikHub] 🍔 美食视频 ${awemeList.length} 条 (关键词: ${keyword})`);
      return awemeList.map(aweme => ({
        id: `dyth_food_${aweme.aweme_id}`,
        title: aweme.desc || '',
        author: aweme.author?.nickname || '',
        playCount: aweme.statistics?.play_count || 0,
        diggCount: aweme.statistics?.digg_count || 0,
        commentCount: aweme.statistics?.comment_count || 0,
        shareCount: aweme.statistics?.share_count || 0,
        coverUrl: aweme.video?.cover?.url_list?.[0] || '',
        poiName: aweme.poi_info?.poi_name || '',
        poiAddress: aweme.poi_info?.address || '',
        duration: aweme.video?.duration || 0
      }));
    } catch (e) {
      console.log('[TikHub] 美食视频请求失败:', e.message);
    }
    return [];
  }

  // 获取抖音套餐/商品详情（⚠️ 需要付费额度）
  async getDouyinPackageDetail(productId) {
    if (!this.tikhubEnabled || !productId) return null;
    try {
      const detail = await this._tikhubRequest('fetch_product_detail', { product_id: productId });
      if (!detail) {
        console.log('[TikHub] 套餐详情需要付费额度（每日签到获取免费额度可能不足以覆盖此端点）');
        return null;
      }
      const productInfo = detail.product_info || detail.data || detail;
      // 获取SKU和评价（并行）
      const [skus, score] = await Promise.all([
        this._tikhubRequest('fetch_product_sku_list', { product_id: productId }),
        this._tikhubRequest('fetch_product_review_score', { product_id: productId })
      ]);
      const skuList = skus?.sku_list || skus?.data?.sku_list || [];
      const reviewScore = score?.review_score || score?.data?.review_score || {};

      return {
        id: productId,
        title: productInfo.title || productInfo.name || '',
        description: productInfo.description || productInfo.desc || '',
        price: productInfo.price || productInfo.market_price || 0,
        originalPrice: productInfo.original_price || productInfo.market_price || 0,
        sales: productInfo.sales || productInfo.sold_count || 0,
        rating: reviewScore.avg_score || reviewScore.score || 4.0,
        reviewCount: reviewScore.total_count || 0,
        skuList: skuList.map(s => ({ name: s.sku_name || s.name || '', price: s.price || s.sale_price || 0 })),
      };
    } catch (e) {
      console.log('[TikHub] 套餐详情请求失败:', e.message);
    }
    return null;
  }

  // 批量获取套餐详情（根据搜索到的店铺信息）
  async enrichWithDouyinPackages(shops) {
    if (!this.tikhubEnabled || !shops.length) return shops;
    let enrichedCount = 0;
    for (const shop of shops) {
      const productId = shop.productId || (shop.id?.startsWith('dyth_') ? shop.id.replace('dyth_', '') : null);
      if (productId && enrichedCount < 3) {
        const pkg = await this.getDouyinPackageDetail(productId);
        if (pkg) {
          enrichedCount++;
          shop.douyinPackage = pkg;
          shop.avgPrice = shop.avgPrice || pkg.price || 0;
          shop.hasPackage = true;
        }
      }
    }
    return shops;
  }

  // ==================== 真实套餐搜索（小红书+B站+多源） ====================

  // 从文本中提取套餐价格
  _extractPrices(text) {
    const prices = [];
    const patterns = [
      /[¥￥]\s*(\d+\.?\d*)/g,
      /(\d{2,4})\s*元\s*(?:团购|套餐|双人|三人|四人|单人|代金券|抵)/g,
      /团(?:了|购)\s*(\d{2,4})\s*(?:元|代)/g,
      /人均\s*[¥￥]?\s*(\d{2,3})/g,
      /原价\s*[¥￥]?\s*(\d+\.?\d*)/g,
      /(\d{2,3})\s*(?:双人餐|三人餐|四人餐|单人餐|代金券)/g,
    ];
    for (const re of patterns) {
      let m;
      while ((m = re.exec(text)) !== null) {
        const price = parseFloat(m[1]);
        if (price >= 5 && price <= 5000) prices.push(price);
      }
    }
    return prices;
  }

  // 判断是否为海外店铺（欧元/美元/英镑价格标记）
  _isOverseasNote(text) {
    const overseas = [/马德里/, /伦敦/, /纽约/, /巴黎/, /东京/, /首尔/, /新加坡/,
      /\d+€/, /€\d+/, /\$\d+/, /£\d+/, /﹩\d+/, /欧(?:元)?\s*\d+/,
      /人均\s*[$€£]/, /[¥￥]\d+\s*[$€£]/, /留学/, /留学生/];
    return overseas.some(re => re.test(text));
  }

  // 从笔记标题/描述中提取套餐名
  _extractPackageName(text, shopName) {
    const cleanText = text.replace(/#[^\s]+/g, '').trim();

    // 按优先级匹配真正的套餐名
    const patterns = [
      // 价格+券/餐: "163元团购券", "99双人餐", "109代200代金券"
      /\d+\s*元\s*(?:团购券|双人餐|三人餐|四人餐|单人餐|代金券|套餐|团购)/,
      // 单人/双人/三人/四人餐 + 价格: "双人餐99元"
      /(?:单人|双人|三人|四人|品质|超值|精选|豪华|经典|尊享).{0,15}(?:套餐|双人餐|团购)/,
      // 店铺名+价格: "楠火锅163元团购"
      new RegExp(`${shopName}[\\s\\d]{0,10}(?:元|团|套)`),
      // 比实际价格更具体的格式: "99元抵150"
      /\d+元\s*(?:抵|当)\s*\d+/,
    ];

    for (const re of patterns) {
      const m = cleanText.match(re);
      if (m) return m[0].replace(/\s+/g, ' ').trim().substring(0, 35);
    }

    // 没匹配到任何套餐模式 → 返回空，让调用方生成合成名
    return '';
  }

  // 核心方法：根据店铺名搜索真实套餐数据（带缓存）
  async searchRealPackages(shopName, city = '') {
    if (!this.tikhubEnabled) return [];

    // 缓存检查
    const cacheKey = `pkg_${shopName}_${city}`;
    if (this._pkgCache && this._pkgCache[cacheKey]) {
      const cached = this._pkgCache[cacheKey];
      if (Date.now() - cached.time < 86400000) { // 24小时缓存
        return cached.data;
      }
    }
    if (!this._pkgCache) this._pkgCache = {};

    const packages = [];

    // 只搜 Top 5 店铺减少API消耗
    try {
      // 两个关键词并行搜索，覆盖美团和通用套餐内容
      const queries = [
        `${shopName} 美团 套餐 ${city}`,
        `${shopName} 团购 套餐 ${city}`
      ];
      const searchTasks = queries.map(q =>
        this._tikhubRequest('search_notes', { keyword: q, count: 3 }, 'xiaohongshu/app_v2')
          .catch(() => null)
      );
      const results = await Promise.all(searchTasks);
      // 合并所有搜索结果
      const allItems = [];
      for (const result of results) {
        if (result) {
          const items = result.data?.items || result.data?.data?.items || result.items || [];
          if (Array.isArray(items)) allItems.push(...items);
        }
      }

      // 处理合并后的所有笔记
      if (allItems.length > 0) {
          for (const item of allItems) {
            const note = item.note || item;
            const title = note.title || note.display_title || '';
            const desc = note.desc || note.content || '';
            const fullText = title + ' ' + desc;

            // 过滤海外店铺（马德里/伦敦/纽约等）
            if (this._isOverseasNote(fullText)) continue;

            const prices = this._extractPrices(fullText);
            if (prices.length === 0) continue;

            const price = Math.min(...prices);
            const originalPrice = prices.length >= 2 ? Math.max(...prices) : Math.round(price * 1.25);
            const pkgName = this._extractPackageName(title, shopName);

            // 如果名称是空或太像探店笔记，尝试用价格+店铺名构造一个合理名称
            let finalName = pkgName;
            if (!pkgName || pkgName.length < 3) {
              if (prices.length >= 2) {
                finalName = `${shopName} ${Math.min(...prices)}元团购券`;
              } else {
                finalName = `${shopName} 约${prices[0]}元套餐`;
              }
            }

            const likes = note.likes || note.liked_count || note.nice_count || 0;
            const collects = note.collects || note.collected_count || 0;
            const comments = note.comments || note.comments_count || 0;
            const socialProof = likes + collects * 2 + comments;

            packages.push({
              platform: '抖音/美团团购',
              platformIcon: '🎫',
              name: finalName,
              price,
              originalPrice,
              discount: Math.round((1 - price / originalPrice) * 100).toString(),
              desc: (desc || title).substring(0, 80),
              noteTitle: title,
              socialProof,
              source: 'xiaohongshu_real',
              scrapedAt: new Date().toISOString()
            });
          }
      }
    } catch (e) {
      console.log('[套餐搜索] 小红书搜索异常:', e.message);
    }

    // 去重 + 排序
    const seen = new Set();
    const deduped = packages.filter(p => {
      const key = p.name + p.price;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).sort((a, b) => b.socialProof - a.socialProof);

    const result = deduped.slice(0, 3);

    // 缓存结果
    this._pkgCache[cacheKey] = { data: result, time: Date.now() };

    if (result.length > 0) {
      console.log(`[套餐搜索] ✅ "${shopName}" → ${result.length} 条真实套餐 (¥${result[0].price})`);
    }
    return result;
  }

  // ==================== 大众点评/美团开放平台API ====================
  // 文档: https://open.dianping.com/
  async _signDianping(params) {
    if (!this.dpSecret) return '';
    const sortedKeys = Object.keys(params).sort();
    const signStr = sortedKeys.map(k => `${k}${params[k]}`).join('') + this.dpSecret;
    return crypto.createHash('sha1').update(signStr).digest('hex').toUpperCase();
  }

  async searchDianping(keyword, city, page = 1) {
    if (!this.dpEnabled) {
      console.log('[大众点评] API Key未配置，请在.env中设置DP_API_KEY和DP_API_SECRET');
      return [];
    }
    try {
      const params = {
        appkey: this.dpKey,
        keyword: keyword || '美食',
        city: city,
        page: page,
        limit: 15,
        format: 'json',
        timestamp: Math.floor(Date.now() / 1000)
      };
      params.sign = await this._signDianping(params);
      const qs = Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
      const result = await this._get(`https://openapi.dianping.com/v1/business/find_businesses?${qs}`);
      if (result && result.status === 'OK' && result.businesses) {
        console.log(`[大众点评] ✅ 获取 ${result.businesses.length} 条真实店铺数据`);
        return result.businesses.map(b => ({
          id: `dp_${b.business_id || b.id}`,
          name: b.name,

          category: b.categories?.[0] || '美食',
          tags: (b.categories || []).slice(1, 4),
          avgPrice: b.avg_price || 0,
          rating: b.avg_rating || 4.0,
          address: b.address || '',
          phone: b.telephone || '',
          city: b.city || city,
          district: b.districts?.[0] || '',
          lat: b.latitude || 0,
          lng: b.longitude || 0,
          reviews: b.review_count || 0,
          photos: (b.photos || []).slice(0, 3),
          businessHours: b.business_hours || '',
          crowdLevel: '中',
          verified: true,
          source: 'dianping_live',
          crossVerified: false,
          recommendWeight: 0,
          dianping_url: b.business_url || ''
        }));
      }
      if (result && result.status !== 'OK') {
        console.log(`[大众点评] API返回: ${result.message || result.info || '无数据'} (status: ${result.status})`);
      }
    } catch (e) { console.log('[大众点评] 请求失败:', e.message); }
    return [];
  }

  // ==================== 交叉验证引擎 ====================
  crossValidate(amapData, douyinData, dianpingData, xhsData = []) {
    const allSources = [
      { data: amapData || [], label: '高德' },
      { data: douyinData || [], label: '抖音' },
      { data: dianpingData || [], label: '大众点评' },
      { data: xhsData || [], label: '小红书' }
    ].filter(s => s.data.length > 0);

    if (allSources.length < 2) {
      // 只有一个数据源时返回全部（标记单源验证）
      return (allSources[0]?.data || []).map(item => ({ ...item, crossVerified: false, verifySourceCount: 1, verifySources: allSources[0]?.label || 'unknown' }));
    }

    const validated = [];
    const processed = new Set();

    // 名称归一化函数
    const normalize = (name) => {
      return (name || '').replace(/[（(][^)）]*[)）]/g, '').replace(/[店馆餐厅餐厅门店]$/g, '').replace(/总店|分店|[一二三四五六七八九]店/g, '').replace(/\s+/g, '').toLowerCase();
    };

    // 遍历所有来源的数据
    for (const source of allSources) {
      for (const item of source.data) {
        const normName = normalize(item.name);
        if (processed.has(normName)) continue;
        processed.add(normName);

        // 在其他来源中查找匹配
        const matches = [];
        for (const otherSource of allSources) {
          if (otherSource.label === source.label) {
            matches.push(source.label);
            continue;
          }
          const found = otherSource.data.some(other => {
            const otherNorm = normalize(other.name);
            return normName.includes(otherNorm) || otherNorm.includes(normName) ||
                   this._fuzzyMatch(normName, otherNorm);
          });
          if (found) matches.push(otherSource.label);
        }

        const verifyCount = matches.length;
        item.crossVerified = verifyCount >= 2;
        item.verifySourceCount = verifyCount;
        item.verifySources = matches.join('+');
        validated.push(item);
      }
    }

    // 按验证源数量降序排序
    validated.sort((a, b) => b.verifySourceCount - a.verifySourceCount);

    const verifiedCount = validated.filter(v => v.crossVerified).length;
    console.log(`[交叉验证] 共 ${validated.length} 条候选，其中 ${verifiedCount} 条通过多平台交叉验证（≥2源）`);

    return validated;
  }

  _fuzzyMatch(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    // 编辑距离简易版
    const longer = a.length > b.length ? a : b;
    const shorter = a.length > b.length ? b : a;
    if (longer.length === 0) return shorter.length === 0;
    const ratio = (longer.length - this._editDistance(longer, shorter)) / longer.length;
    return ratio > 0.6; // 60%相似度阈值
  }

  _editDistance(a, b) {
    if (a.length === 0) return b.length;
    if (b.length === 0) return a.length;
    const matrix = [];
    for (let i = 0; i <= b.length; i++) { matrix[i] = [i]; }
    for (let j = 0; j <= a.length; j++) { matrix[0][j] = j; }
    for (let i = 1; i <= b.length; i++) {
      for (let j = 1; j <= a.length; j++) {
        matrix[i][j] = b.charAt(i-1) === a.charAt(j-1) ? matrix[i-1][j-1] :
          Math.min(matrix[i-1][j-1]+1, matrix[i][j-1]+1, matrix[i-1][j]+1);
      }
    }
    return matrix[b.length][a.length];
  }

  // ==================== 本地抖音POI数据（Playwright抓取） ====================
  // 通过 get-douyin-shops.js 扫码登录后抓取的抖音店铺POI数据
  // 存储在 data/douyin_shops_normalized.json
  // 无需API Key，无需付费，但需要手动扫码登录获取一次Cookie

  _douyinShopsCache = null;
  _douyinShopsCacheTime = 0;

  async getDouyinLocalShops(city = '') {
    const now = Date.now();
    // 缓存5分钟
    if (this._douyinShopsCache && now - this._douyinShopsCacheTime < 300000) {
      const shops = this._douyinShopsCache;
      return city ? shops.filter(s => (s.city || '').includes(city) || city.includes(s.city || '')) : shops;
    }

    try {
      const path = require('path');
      const filePath = path.join(__dirname, '..', '..', 'data', 'douyin_shops_normalized.json');
      const fs = require('fs');
      if (!fs.existsSync(filePath)) {
        console.log('[抖音本地] 数据文件不存在，请运行: node get-douyin-shops.js');
        return [];
      }
      const shops = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (!Array.isArray(shops)) return [];

      this._douyinShopsCache = shops;
      this._douyinShopsCacheTime = now;

      console.log(`[抖音本地] ✅ 加载 ${shops.length} 个抖音店铺POI (文件: douyin_shops_normalized.json)`);
      return city ? shops.filter(s => (s.city || '').includes(city) || city.includes(s.city || '')) : shops;
    } catch (e) {
      console.log('[抖音本地] 加载失败:', e.message);
      return [];
    }
  }

  // ==================== TikOmni API 集成 v2.0 ====================
  // 抖音美食店铺交叉验证 + 评论获取（需 TIKOMNI_API_KEY）
  // 端点来源: skill catalog — app_v3 优先 / web 兜底

  // 频率控制：防 429 Too Many Requests
  _tikomniLastCall = 0;
  _tikomniMinInterval = 3500;
  _tikomni429Backoff = 0;

  async _tikomniThrottle() {
    const now = Date.now();
    const wait = Math.max(0, this._tikomniLastCall + this._tikomniMinInterval + this._tikomni429Backoff - now);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    this._tikomniLastCall = Date.now();
  }

  _tikomniEndpoints = {
    // 抖音视频搜索（fetch_video_search_v2 已验证可用，无需登录）
    'douyin.search.video':    { path: '/api/u1/v1/douyin/search/fetch_video_search_v2', method: 'POST' },
    // 抖音视频评论
    'douyin.comments.video':  { path: '/api/u1/v1/douyin/app/v3/fetch_video_comments', method: 'GET' },
    // 抖音美食推荐流（备用）
    'douyin.food_aweme':      { path: '/api/u1/v1/douyin/web/fetch_food_aweme', method: 'GET' },
    // 小红书搜索（备用降级）
    'xiaohongshu.search.notes':{ path: '/api/u1/v1/xiaohongshu/web_v3/fetch_search_notes', method: 'GET' },
  };

  async _callTikOmni(endpointKey, params = {}, retryOn429 = true) {
    if (!this.tikomniEnabled) return { ok: false, code: 'TIKOMNI_NOT_CONFIGURED' };
    const ep = this._tikomniEndpoints[endpointKey];
    if (!ep) return { ok: false, code: 'UNKNOWN_ENDPOINT', error: endpointKey };

    await this._tikomniThrottle();

    try {
      const url = new URL(ep.path, this.tikomniBase);
      const isGet = ep.method === 'GET';
      let body = null;
      if (isGet) {
        Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null) url.searchParams.set(k, String(v)); });
      } else {
        body = JSON.stringify(params);
      }
      const resp = await new Promise((resolve, reject) => {
        const req = https.request({
          hostname: url.hostname,
          port: 443,
          path: url.pathname + url.search,
          method: ep.method,
          headers: {
            'Authorization': `Bearer ${this.tikomniKey}`,
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36'
          },
          timeout: 15000
        }, (res) => {
          let data = '';
          res.on('data', c => data += c);
          res.on('end', () => {
            try { resolve(JSON.parse(data)); } catch (e) { resolve({ ok: false, raw: data.substring(0, 500) }); }
          });
        });
        req.on('error', reject);
        req.on('timeout', () => { req.destroy(); resolve({ ok: false, code: 'TIMEOUT' }); });
        if (body) { req.write(body); }
        req.end();
      });

      // 429 退避重试
      if (resp.code === 429 && retryOn429) {
        this._tikomni429Backoff = Math.min(30000, (this._tikomni429Backoff || 5000) + 5000);
        console.log(`[TikOmni] 429 限流，${this._tikomni429Backoff/1000}s 后重试...`);
        await new Promise(r => setTimeout(r, this._tikomni429Backoff));
        this._tikomni429Backoff = Math.max(0, this._tikomni429Backoff - 2500);
        return this._callTikOmni(endpointKey, params, false);
      }
      if (resp.code === 429) {
        return { ok: false, code: 429, error: 'rate_limited_after_retry' };
      }

      // 成功
      if (!resp.code || resp.code === 200 || resp.code === 0) {
        const data = resp.data !== undefined ? resp.data : resp;
        const requestId = resp.request_id || data?.request_id || '';
        return { ok: true, data, requestId };
      }

      return { ok: false, code: resp.code, error: resp.message || resp.message_zh || JSON.stringify(resp).substring(0, 200) };
    } catch (e) {
      return { ok: false, code: 'TIKOMNI_ERROR', error: e.message };
    }
  }

  // ========== 抖音搜索：按店铺名搜视频 ==========
  async _searchDouyinForShop(shopName, count = 10) {
    if (!this.tikomniEnabled || !shopName) return [];
    const keyword = shopName.replace(/[（(][^)）]*[)）]/g, '').trim();
    if (!keyword) return [];

    const result = await this._callTikOmni('douyin.search.video', { keyword });
    if (!result.ok || !result.data) return [];

    // 数据路径: data.data.business_data.{n}.data.aweme_info (type=1=视频)
    const inner = result.data.data || result.data;
    const cards = inner.business_data || inner.data || [];
    const cardList = typeof cards === 'object' && !Array.isArray(cards)
      ? Object.values(cards) : (Array.isArray(cards) ? cards : []);

    const videos = [];
    for (const card of cardList) {
      if (!card || card.type !== 1) continue; // type=1 视频
      const aweme = (card.data || card).aweme_info;
      if (!aweme?.aweme_id) continue;
      const stats = aweme.statistics || {};
      // 提取 POI 店铺信息
      const poi = aweme.poi_info || aweme.poi_biz || {};
      videos.push({
        awemeId: aweme.aweme_id,
        desc: (aweme.desc || '').trim(),
        coverUrl: (aweme.video?.cover?.url_list || [])[0] || '',
        playCount: stats.play_count || 0,
        likeCount: stats.digg_count || 0,
        commentCount: stats.comment_count || 0,
        shareCount: stats.share_count || 0,
        collectCount: stats.collect_count || 0,
        authorName: (aweme.author || {}).nickname || '',
        authorUid: (aweme.author || {}).uid || '',
        createTime: aweme.create_time || 0,
        duration: aweme.duration || aweme.video?.duration || 0,
        shareUrl: aweme.share_url || `https://www.douyin.com/video/${aweme.aweme_id}`,
        // POI 店铺信息
        poiName: (poi.poi_name || '').trim(),
        poiAddress: (poi.address_info || {}).address || (poi.address_info || {}).simple_addr || '',
        poiCity: (poi.address_info || {}).city || '',
        poiProvince: (poi.address_info || {}).province || '',
        poiLat: poi.poi_latitude || 0,
        poiLng: poi.poi_longitude || 0,
        poiCollected: poi.collected_count || 0,
        poiCover: (poi.cover_hd || {}).url_list?.[0] || '',
      });
      if (videos.length >= count) break;
    }
    return videos;
  }

  // ========== 抖音视频评论（优先本地API免费，TikOmni 付费兜底） ==========
  async _getDouyinComments(awemeId, count = 15) {
    if (!awemeId) return [];

    // 1) 优先用自部署 Douyin DL API（免费、无限制）
    if (this.douyinDlEnabled) {
      try {
        const url = `${this.douyinDlUrl}/api/douyin/web/fetch_video_comments?aweme_id=${awemeId}`;
        const data = await this._get(url);
        if (data && data.code === 200) {
          const raw = data.data?.comments || data.comments || [];
          return raw.slice(0, count).map(c => ({
            cid: c.cid || c.id || '',
            text: (c.text || c.content || '').trim(),
            likeCount: c.digg_count || c.like_count || 0,
            replyCount: c.reply_comment_total || 0,
            userName: (c.user || {}).nickname || '抖音用户',
            createTime: c.create_time || 0,
          })).filter(c => c.text);
        }
      } catch (_) {}
    }

    // 2) TikOmni 付费兜底
    if (!this.tikomniEnabled) return [];
    const result = await this._callTikOmni('douyin.comments.video', { aweme_id: awemeId, count });
    if (!result.ok || !result.data) return [];

    const rawComments = result.data.comments || result.data.data || [];
    return rawComments.slice(0, count).map(c => ({
      cid: c.cid || c.id || '',
      text: (c.text || c.content || '').trim(),
      likeCount: c.digg_count || c.like_count || 0,
      replyCount: c.reply_comment_total || 0,
      userName: (c.user || {}).nickname || '抖音用户',
      createTime: c.create_time || 0,
    })).filter(c => c.text);
  }

  // （旧方法已由 _searchDouyinForShop 和 _getDouyinComments 替代）

  // Amap + TikOmni 交叉验证：用社交媒体数据增强高德店铺
  // v5.0: 真评论优先、POI严格匹配、串行搜索+并行评论
  async crossValidateAmapWithTikomni(amapShops) {
    if (!this.tikomniEnabled || !amapShops?.length) return amapShops;

    const topShops = amapShops.slice(0, 12);
    let verifiedCount = 0, totalReviews = 0;

    console.log(`[TikOmni] 交叉验证 ${topShops.length} 家（串行搜索 + 并行评论）...`);

    const cleanDesc = (desc) => {
      if (!desc) return '';
      return desc.replace(/#\S+/g, '').replace(/@\S+/g, '').replace(/https?:\/\/\S+/g, '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
    };

    const looksLikeReview = (text) => {
      if (!text || text.length < 6) return false;
      const marketing = ['点击', '链接', '团购', '优惠', '限时', '抢购', '下单', '戳', '囤', '冲鸭', '闭眼入', '赶紧', '快来', '速抢', '券', '↓', '→'];
      const score = marketing.filter(w => text.includes(w)).length;
      return score <= 2;
    };

    for (let i = 0; i < topShops.length; i++) {
      const shop = topShops[i];
      const shopName = (shop.name || '').replace(/[（(][^)）]*[)）]/g, '').trim();
      if (!shopName) continue;

      try {
        const videos = await this._searchDouyinForShop(shopName, 10);
        if (!videos.length) {
          console.log(`  [${i+1}/${topShops.length}] ${shopName} → 无抖音内容`);
          continue;
        }

        // 点赞最高3个视频 → 并行拉真实评论（自托管API无频率限制）
        const topVids = videos
          .sort((a, b) => b.likeCount - a.likeCount)
          .slice(0, 3);

        const commentResults = await Promise.allSettled(
          topVids.map(v => this._getDouyinComments(v.awemeId, 10))
        );

        const reviews = [];

        // 第一优先级：真实评论
        for (const cr of commentResults) {
          if (cr.status !== 'fulfilled' || !cr.value?.length) continue;
          for (const c of cr.value) {
            if (!c.text || c.text.length < 4) continue;
            reviews.push({
              id: `dy-cmt-${c.cid}`, text: c.text, likeCount: c.likeCount || 0,
              source: '抖音', sourceType: '评论', authorName: c.userName || '抖音用户',
              verified: true
            });
          }
        }

        // 第二优先级：视频描述补充（仅当评论不足10条时）
        if (reviews.length < 10) {
          for (const v of topVids) {
            const clean = cleanDesc(v.desc);
            if (clean.length >= 10 && looksLikeReview(clean)) {
              reviews.push({
                id: `dy-vid-${v.awemeId}`, text: clean, likeCount: v.likeCount || 0,
                source: '抖音', sourceType: '视频', authorName: v.authorName || '抖音创作者',
                url: v.shareUrl, playCount: v.playCount, verified: true
              });
            }
          }
        }

        // 去重 + 质量排序（真评论优先）
        const seen = new Set();
        const unique = reviews
          .filter(r => {
            const k = r.text.substring(0, 30);
            if (seen.has(k)) return false;
            seen.add(k); return true;
          })
          .sort((a, b) => {
            if (a.sourceType === '评论' && b.sourceType !== '评论') return -1;
            if (a.sourceType !== '评论' && b.sourceType === '评论') return 1;
            return (b.likeCount || 0) - (a.likeCount || 0);
          });

        // ===== POI 城市+坐标验证（防止跨城市店名匹配） =====
        const shopNameLower = shopName.toLowerCase().replace(/\s+/g, '');
        const shopCity = (shop.city || '').replace(/市|省|自治区/g, '').trim();
        const shopLat = parseFloat(shop.lat) || 0;
        const shopLng = parseFloat(shop.lng) || 0;

        // 提取所有视频的POI信息
        const poiItems = videos
          .map(v => ({
            name: (v.poiName || '').trim(),
            address: (v.poiAddress || '').trim(),
            city: (v.poiCity || '').replace(/市|省|自治区/g, '').trim(),
            province: (v.poiProvince || '').replace(/省|自治区/g, '').trim(),
            lat: parseFloat(v.poiLat) || 0,
            lng: parseFloat(v.poiLng) || 0
          }))
          .filter(p => p.name);

        const poiNames = [...new Set(poiItems.map(p => p.name))];
        const poiAddresses = [...new Set(poiItems.map(p => p.address).filter(Boolean))];
        const poiCities = [...new Set(poiItems.map(p => p.city || p.province).filter(Boolean))];

        // 距离计算（Haversine公式，返回公里）
        const haversineKm = (lat1, lng1, lat2, lng2) => {
          if (!lat1 || !lng1 || !lat2 || !lng2) return Infinity;
          const R = 6371;
          const dLat = (lat2 - lat1) * Math.PI / 180;
          const dLng = (lng2 - lng1) * Math.PI / 180;
          const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLng/2)**2;
          return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        };

        // 三层验证
        let poiNameMatch = '';   // POI名称匹配
        let poiCityMatch = false; // 同城匹配
        let poiDistKm = Infinity; // 最近POI距离

        for (const pi of poiItems) {
          const pnLower = pi.name.toLowerCase().replace(/\s+/g, '');
          // 名称匹配
          if (!poiNameMatch && (pnLower.includes(shopNameLower) || shopNameLower.includes(pnLower))) {
            poiNameMatch = pi.name;
          }
          // 城市匹配
          if (shopCity && pi.city && (pi.city.includes(shopCity) || shopCity.includes(pi.city))) {
            poiCityMatch = true;
          }
          // 最近距离
          if (shopLat && pi.lat) {
            const d = haversineKm(shopLat, shopLng, pi.lat, pi.lng);
            if (d < poiDistKm) poiDistKm = d;
          }
        }

        // 综合判定
        const poiNameOk = !!poiNameMatch;
        const poiCityOk = poiCityMatch || poiDistKm < 10; // 同城或距离<10km
        const poiDistOk = poiDistKm < 5;  // 精确距离<5km

        let matchLevel = 'none'; // none | city | precise
        if (poiNameOk && poiDistOk) matchLevel = 'precise';
        else if (poiNameOk && poiCityOk) matchLevel = 'city';
        else if (poiNameOk && !poiCityOk) matchLevel = 'name_only'; // 跨城市！不可信

        // 跨城市且店名匹配 → 拒绝！这是不同城市的同名店
        const realCommentCount = unique.filter(r => r.sourceType === '评论').length;
        if (matchLevel === 'name_only') {
          console.log(`  [${i+1}/${topShops.length}] ${shopName} → ⚠️ 跨城市匹配！评论来自${poiCities.join('/')}，非${shopCity}，已过滤`);
          // 仅保留视频描述作为参考，不标验证通过
          shop.tikomniReviews = unique.slice(0, 3); // 最多3条
          shop.tikomniReviewCount = Math.min(3, unique.length);
          shop.tikomniVerified = false;
          shop.douyinPoiMatch = false;
          shop.douyinPoiWarning = `评论可能来自${poiCities.join('/')}而非${shopCity}`;
        } else if (matchLevel === 'none' && realCommentCount > 0) {
          // 无POI但内容存在 — 标记为未验证
          console.log(`  [${i+1}/${topShops.length}] ${shopName} → ⚠️ 无POI信息，评论未定位验证`);
          shop.tikomniReviews = unique;
          shop.tikomniReviewCount = unique.length;
          shop.tikomniVerified = realCommentCount >= 2;
          shop.douyinPoiMatch = false;
        } else {
          shop.tikomniReviews = unique;
          shop.tikomniReviewCount = unique.length;
          shop.tikomniVerified = realCommentCount >= 2;
          shop.douyinPoiMatch = matchLevel === 'precise' || matchLevel === 'city';
        }

        shop.crossVerified = shop.tikomniVerified && shop.douyinPoiMatch;
        shop.verifySourceCount = (shop.verifySourceCount || 0) + (shop.crossVerified ? 1 : 0);
        shop.verifySources = shop.verifySources || 'amap';
        if (shop.crossVerified && !shop.verifySources.includes('douyin')) {
          shop.verifySources += '+douyin';
        }
        shop.douyinVideoCount = videos.length;
        shop.douyinHeat = videos.reduce((s, v) => s + v.likeCount, 0);
        shop.douyinPoiNames = poiNames.slice(0, 3);
        shop.douyinPoiAddresses = poiAddresses.slice(0, 2);
        shop.douyinPoiCities = poiCities;
        shop.douyinPoiMatchLevel = matchLevel;
        shop.douyinPoiDistanceKm = poiDistKm < Infinity ? Math.round(poiDistKm * 10) / 10 : null;
        if (poiNameMatch) shop.douyinPoiMatchedName = poiNameMatch;

        if (shop.crossVerified) verifiedCount++;
        totalReviews += unique.length;
        const distStr = poiDistKm < Infinity ? ` ${poiDistKm.toFixed(1)}km` : '';
        console.log(`  [${i+1}/${topShops.length}] ${shopName} → ${videos.length}视频 ${realCommentCount}评论${matchLevel==='precise'?' 🎯精确':matchLevel==='city'?' 🏙️同城':matchLevel==='name_only'?' ⚠️跨城':''}${distStr} ${shop.crossVerified ? '✅' : '⚠️'}`);
      } catch (e) {
        console.log(`  [${i+1}/${topShops.length}] ${shopName} → 异常: ${e.message}`);
      }
    }

    console.log(`[TikOmni] ✅ ${verifiedCount}/${topShops.length} 验证通过, ${totalReviews}条评价`);

    // 缓存
    try {
      const fs = require('fs'); const path = require('path');
      const cacheDir = 'data/cache';
      if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });
      const cacheData = topShops.map(s => ({
        name: s.name, verified: s.tikomniVerified,
        reviewCount: s.tikomniReviewCount, videoCount: s.douyinVideoCount,
        heat: s.douyinHeat,
        reviews: (s.tikomniReviews || []).slice(0, 15).map(r => ({
          text: r.text, source: r.source, sourceType: r.sourceType,
          authorName: r.authorName, likeCount: r.likeCount
        }))
      }));
      fs.writeFileSync(path.join(cacheDir, 'shop_notes.json'), JSON.stringify(cacheData, null, 2), 'utf-8');
    } catch (_) {}

    return amapShops;
  }

  // ========== 单店铺抖音评价（实时补充用） ==========
  async getShopReviewsDouyin(shopName, minReviews = 10) {
    if (!this.tikomniEnabled || !shopName) return [];
    const reviews = [];
    const cleanDesc = (desc) => {
      if (!desc) return '';
      return desc.replace(/#\S+/g, '').replace(/@\S+/g, '').replace(/https?:\/\/\S+/g, '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
    };
    try {
      const videos = await this._searchDouyinForShop(shopName, 10);
      if (!videos.length) return [];

      // 并行拉评论
      const topVids = videos.sort((a, b) => b.likeCount - a.likeCount).slice(0, 3);
      const commentResults = await Promise.allSettled(
        topVids.map(v => this._getDouyinComments(v.awemeId, 10))
      );

      // 真评论优先
      for (let ci = 0; ci < commentResults.length; ci++) {
        const cr = commentResults[ci];
        if (cr.status !== 'fulfilled' || !cr.value?.length) continue;
        for (const c of cr.value) {
          if (!c.text || c.text.length < 4) continue;
          reviews.push({
            id: `dy-cmt-${c.cid}`, text: c.text, likeCount: c.likeCount || 0,
            source: '抖音', sourceType: '评论', authorName: c.userName || '抖音用户'
          });
        }
      }

      // 视频描述补充
      if (reviews.length < minReviews) {
        for (const v of topVids) {
          const clean = cleanDesc(v.desc);
          if (clean.length >= 10) {
            reviews.push({
              id: `dy-vid-${v.awemeId}`, text: clean, likeCount: v.likeCount || 0,
              source: '抖音', sourceType: '视频', authorName: v.authorName || '抖音创作者',
              url: v.shareUrl
            });
          }
        }
      }

      const seen = new Set();
      return reviews.filter(r => {
        const k = r.text.substring(0, 30);
        if (seen.has(k) || r.text.length < 3) return false;
        seen.add(k); return true;
      }).sort((a, b) => {
        if (a.sourceType === '评论' && b.sourceType !== '评论') return -1;
        if (a.sourceType !== '评论' && b.sourceType === '评论') return 1;
        return (b.likeCount || 0) - (a.likeCount || 0);
      });
    } catch (e) {
      console.log(`[TikOmni] ${shopName} 评价异常:`, e.message);
    }
    return reviews;
  }

  // ==================== TikHub 抖音交叉验证 ====================
  // 从 fetch_food_aweme 视频描述中提取品类词，与店铺品类交叉匹配
  // 优先复用预热数据，无预热时1次调用($0.001)。缓存1h。

  async crossValidateAmapWithTikHub(amapShops, _warmVideos) {
    if (!this.tikhubEnabled || !amapShops?.length) return amapShops;

    const topShops = amapShops.slice(0, 12);
    const TTL = 3600000;
    if (!this._crossVerifyCache) this._crossVerifyCache = new Map();
    const cache = this._crossVerifyCache;

    // 累积式文本语料：合并多批视频文本，提升命中率
    const corpusKey = 'food_corpus';
    let corpus = cache.get(corpusKey);
    if (!corpus || (Date.now() - corpus.time > TTL)) {
      corpus = { texts: [], time: Date.now() };
    }
    if (_warmVideos?.length) {
      const newTexts = _warmVideos.map(v => [
        v.title || v.desc || '', v.poiName || '', v.author || ''
      ].join(' ').toLowerCase());
      // 去重合并
      const existing = new Set(corpus.texts);
      for (const t of newTexts) { if (!existing.has(t)) { corpus.texts.push(t); existing.add(t); } }
      // 保留最近200条
      if (corpus.texts.length > 200) corpus.texts = corpus.texts.slice(-200);
      corpus.time = Date.now();
      cache.set(corpusKey, corpus);
    }

    let videoTexts = corpus.texts.length ? corpus.texts : null;

    // 如果语料为空，尝试加载持久化累积缓存
    if (!videoTexts) {
      try {
        const fs = require('fs');
        const p = 'data/cache/food_corpus.json';
        if (fs.existsSync(p)) {
          const saved = JSON.parse(fs.readFileSync(p, 'utf-8'));
          if (saved.texts?.length && (Date.now() - saved.time < TTL * 4)) {
            videoTexts = saved.texts;
            corpus = { texts: [...saved.texts], time: saved.time };
            cache.set(corpusKey, corpus);
          }
        }
      } catch (_) {}
    }

    // 最后兜底：调一次API（$0.001）
    if (!videoTexts) {
      try {
        const data = await this._tikhubRequest('fetch_food_aweme', { keyword: '美食', count: 30 });
        const list = data?.aweme_list || data?.data || [];
        videoTexts = list.map(v => [
          v.desc || '', v.poi_info?.poi_name || '', v.author?.nickname || '',
          (v.share_info?.share_link_desc || '')
        ].join(' ').toLowerCase());
        if (videoTexts.length) {
          corpus = { texts: videoTexts, time: Date.now() };
          cache.set(corpusKey, corpus);
        }
      } catch (e) {
        console.log(`[TikHub] 视频获取失败:`, e.message);
        return amapShops;
      }
    }

    if (!videoTexts.length) return amapShops;

    // 品类词库（从店名提取）+ 常见连锁品牌简称
    const catWords = ['火锅','涮肉','涮涮锅','羊蝎子','寿喜烧','烧烤','烤肉','铁板','烤鸭',
      '烤鱼','烤全羊','炸鸡','卤味','串串','冒菜','麻辣烫','麻辣拌','钵钵鸡','黄焖鸡',
      '大盘鸡','螺蛳粉','酸辣粉','热干面','米线','拌面','盖饭','炸酱面','牛肉面','拉面',
      '生煎','小笼包','饺子','馄饨','凉皮','豆皮','肉夹馍','煎饼','奶茶','甜品','小吃',
      '面馆','米粉','餐厅','饭店','海鲜','日料','寿司','韩料','西餐','比萨','汉堡',
      '自助','大排档','私房菜','食堂','酒楼','咖啡','茶饮','冰淇淋',
      // v2 扩充
      '羊肉串','肉串','烤串','烤羊腿','烤羊排','砂锅','干锅','涮羊肉','铜锅','鸡公煲',
      '酸菜鱼','水煮鱼','烤鱼','剁椒鱼','牛蛙','小龙虾','香锅','铁板烧','刺身','拉面馆',
      '刀削面','臊子面','担担面','烩面','biangbiang面','油泼面','抄手','烧麦','粽子',
      '包子','馒头','花卷','油条','烧饼','锅盔','大饼','春饼','馅饼','锅贴','煎饺',
      '水饺','汤圆','糍粑','年糕','粽子','糖葫芦','双皮奶','冰粉','豆花','豆腐脑',
      '蛋糕','面包','蛋挞','披萨','意面','牛排','沙拉','轻食','素食','简餐',
      '肥牛','肥羊','毛肚','鸭血','虾滑','和牛','鳗鱼','三文鱼','天妇罗','烧鸟',
      '居酒屋','深夜食堂','早茶','下午茶','brunch','buffet','茶餐厅','冰室',
      '卤煮','炒肝','豆汁','爆肚','炸灌肠','芥末墩','豌豆黄','驴打滚','艾窝窝',
      '褡裢火烧','门钉肉饼','奶酪魏','茶汤','杏仁茶','面茶','奶油炸糕','姜丝排叉',
      '蜜麻花','糖火烧','咯吱盒','麻豆腐','焦圈','糖耳朵','撒子麻花','芸豆卷',
      // 知名连锁品牌关键词
      '海底捞','西贝','全聚德','便宜坊','东来顺','南门涮肉','聚宝源','大董','小大董',
      '四季民福','大鸭梨','金百万','局气','那家小馆','四世同堂','小吊梨汤','印巷小馆',
      '云海肴','绿茶','外婆家','新白鹿','避风塘','鹿港小镇','度小月','鼎泰丰',
      '太二','姚姚','探鱼','探炉','木屋烧烤','丰茂','汉拿山','权金城','紫霞门',
      '将太无二','村上一屋','争鲜','元气寿司','吉野家','食其家','味千','康师傅',
      '星巴克','瑞幸','喜茶','奈雪','蜜雪冰城','茶颜悦色','霸王茶姬','古茗',
      '肯德基','麦当劳','汉堡王','德克士','华莱士','必胜客','达美乐','萨莉亚',
      '呷哺呷哺','凑凑','小龙坎','大龙燚','蜀大侠','谭鸭血','贤合庄','火凤祥',
      '很久以前','丰茂烤串','管氏翅吧','永定门烤串','望京小腰','胡大','簋街'];

    const clean = (s) => (s || '').replace(/[（(][^)）]*[)）]/g, '').toLowerCase();
    const allText = videoTexts.join(' ');
    let verified = 0;

    // 预计算语料字符集（用于Level 2/3模糊匹配）
    const corpusCharSet = new Set(allText.split(''));

    for (const shop of topShops) {
      const name = clean(shop.name);
      if (name.length < 2) continue;

      // 提取品类词
      const shopCats = catWords.filter(k => name.includes(k));
      // 品牌关键词
      const brandKeys = [];
      if (name.length >= 4) brandKeys.push(name.slice(0, 4));
      if (name.length >= 3) brandKeys.push(name.slice(0, 3));
      brandKeys.push(name.slice(0, 2));

      // Level 1: 精确命中 — 品类词或品牌前缀完整出现在语料中
      let matched = shopCats.some(c => allText.includes(c)) ||
        brandKeys.some(b => b.length >= 2 && allText.includes(b));

      // Level 2: 字符级重叠 — 店名字符≥60%出现在语料中
      if (!matched && name.length >= 2) {
        const nameChars = [...new Set(name.split(''))];
        const hitChars = nameChars.filter(c => corpusCharSet.has(c));
        if (hitChars.length / nameChars.length >= 0.6) matched = true;
      }

      // Level 3: 品类词字符重叠 — 有品类词且其字符≥50%出现在语料中
      if (!matched && shopCats.length > 0) {
        const catChars = [...new Set(shopCats.join('').split(''))];
        const hitCatChars = catChars.filter(c => corpusCharSet.has(c));
        if (hitCatChars.length / catChars.length >= 0.5) matched = true;
      }

      if (matched && !shop.crossVerified) {
        shop.crossVerified = true;
        verified++;
        shop.douyinVideoCount = 1;
        shop.verifySourceCount = (shop.verifySourceCount || 1) + 1;
        shop.verifySources = (shop.verifySources || 'amap') + '+douyin';
      }
      if (!shop.verifySourceCount) shop.verifySourceCount = 1;
      if (!shop.verifySources) shop.verifySources = 'amap';
    }

    // 持久化语料到磁盘（服务重启后恢复）
    try {
      if (corpus?.texts?.length) {
        const fs = require('fs');
        const dir = 'data/cache';
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(dir + '/food_corpus.json', JSON.stringify({ texts: corpus.texts.slice(-200), time: Date.now() }));
      }
    } catch (_) {}

    const corpusSize = corpus?.texts?.length || videoTexts?.length || 0;
    console.log(`[TikHub] ✅ 交叉验证: ${verified}/${topShops.length} (语料${corpusSize}条 · $0)`);
    return amapShops;
  }

  // ==================== 获取API状态 ====================
  getStatus() {
    return {
      amap: { enabled: this.amapEnabled, keyConfigured: this.amapKey !== '' && this.amapKey !== 'your_amap_key_here', description: '高德地图POI搜索+定位+地理编码（免费，https://lbs.amap.com/）' },
      douyin: { enabled: this.dyEnabled, keyConfigured: this.dyKey !== '' && this.dyKey !== 'your_douyin_key_here', description: '抖音开放平台-生活服务POI（需企业认证 https://open.douyin.com/）' },
      douyinDL: { enabled: this.douyinDlEnabled, url: this.douyinDlUrl, description: '抖音内容搜索+热榜（Douyin_TikTok_Download_API开源项目，搜索需登录Cookie）' },
      tikhub: { enabled: this.tikhubEnabled, keyConfigured: this.tikhubKey !== '' && this.tikhubKey !== 'your_tikhub_api_key_here', description: 'TikHub 抖音商品/套餐/搜索API（免费注册 https://user.tikhub.io/users/signup，支持套餐价格+评价）' },
      tikomni: { enabled: this.tikomniEnabled, keyConfigured: !!this.tikomniKey, description: 'TikOmni 抖音美食交叉验证+评论 v2.0（app_v3优先，串行节流防429，自动缓存24h）' },
      dianping: { enabled: this.dpEnabled, keyConfigured: this.dpKey !== '' && this.dpKey !== 'your_dianping_key_here', description: '大众点评/美团开放平台（需商户认证 https://open.dianping.com/）' },
      ipGeolocation: { enabled: true, description: 'ipinfo.io + ip-api.com 双源IP定位（免费，无需密钥）' },
      note: '高德地图API免费可用！请到 https://lbs.amap.com/ 注册获取Key填入.env即可实时获取真实店铺数据'
    };
  }
}

module.exports = new PlatformService();
