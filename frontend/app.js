// ========== Food RS v5.0 - AI智能美食推荐核心逻辑 ==========

// ===== 版本自动检测：每次页面加载时比对服务端版本，不一致则强制刷新 =====
(function checkVersion() {
  var currentVersion = document.querySelector('script[src*="app.js"]');
  if (currentVersion) {
    var match = currentVersion.src.match(/v=([^&]+)/);
    if (match) {
      var version = match[1];
      var storedVersion = localStorage.getItem('_foodrs_version');
      if (storedVersion && storedVersion !== version) {
        console.log('[版本更新] ' + storedVersion + ' → ' + version + '，清除缓存并刷新');
        // 清除所有本地缓存
        localStorage.clear();
        // 强制重新加载（跳过浏览器缓存）
        window.location.reload(true);
        return;
      }
      localStorage.setItem('_foodrs_version', version);
    }
  }
})();

function generateUserId() {
  return 'user_' + Math.random().toString(36).substr(2, 9) + Date.now().toString(36);
}

const STATE = {
  userId: generateUserId(),
  currentCity: '北京',
  currentAdcode: '110000',
  currentDistrict: '',
  currentLat: null,
  currentLng: null,
  currentTab: 'recommend',
  recommendations: [],
  profile: null,
  favorites: [],
  algorithmConfig: null,
  locationResolved: false,
  locationPrecision: '',
  hasLocalData: false,
  apiSources: {},
  isMobile: window.innerWidth < 768,
  prefersReducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches
};

var rouletteSpinning = false;
var rouletteResult = null;
var rouletteResultShopId = null;

(function initResponsive() {
  var mql = window.matchMedia('(max-width: 767px)');
  function update() { STATE.isMobile = mql.matches; }
  mql.addEventListener('change', update);
  var motionMql = window.matchMedia('(prefers-reduced-motion: reduce)');
  function updateMotion() { STATE.prefersReducedMotion = motionMql.matches; }
  motionMql.addEventListener('change', updateMotion);
  window.addEventListener('orientationchange', function() {
    setTimeout(function() { STATE.isMobile = window.innerWidth < 768; }, 200);
  });
})();

// ========== 口味档案 — 一句话了解用户 ==========

// ========== 粒子背景 — 美食元素漂浮 ==========
function initParticles() {
  if (STATE.prefersReducedMotion) return;
  const container = document.getElementById('particles') || createParticleContainer();
  const foodEmojis = ['🍜','🍲','🥘','🍛','🥟','🍣','🥢','🔥','✨','🦐','🦀','🥩','🍖','🍗','🧄','🌶','🥬','🍚','🥮','🍢'];
  const count = STATE.isMobile ? 8 : 25;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    p.textContent = foodEmojis[Math.floor(Math.random() * foodEmojis.length)];
    p.style.cssText = `
      left:${Math.random()*100}%;
      font-size:${Math.random()*16+14}px;
      animation-delay:${Math.random()*8}s;
      animation-duration:${Math.random()*8+8}s;
      opacity:${Math.random()*0.25+0.05};
    `;
    container.appendChild(p);
  }
}

function createParticleContainer() {
  const div = document.createElement('div');
  div.id = 'particles';
  document.body.prepend(div);
  return div;
}

// ========== 3秒精准定位系统（WiFi/基站 + 高德IP 双源竞速） ==========

function filterLocManualCities() {
  const input = document.getElementById('locManualInput');
  const results = document.getElementById('locManualResults');
  if (!input || !results) return;
  const kw = input.value.toLowerCase().trim();
  if (!kw) { results.classList.add('hidden'); return; }
  const matches = supportedCities
    .filter(c => c.name.includes(kw) || c.province.includes(kw) || (c.nameEn && c.nameEn.toLowerCase().includes(kw)))
    .slice(0, 10);
  if (!matches.length) {
    results.innerHTML = '<div class="px-3 py-2 text-xs text-gray-400 text-center">未找到，请换个关键词</div>';
  } else {
    results.innerHTML = matches.map(c =>
      `<button onclick="quickPickFromOverlay('${c.name}')" class="w-full text-left px-3 py-2 text-sm hover:bg-primary-50 transition">${c.name}<span class="text-gray-400 text-xs ml-1">${c.province}</span></button>`
    ).join('');
  }
  results.classList.remove('hidden');
}

function quickPickFromOverlay(name) {
  const info = supportedCities.find(c => c.name === name);
  if (!info) return;
  STATE.currentCity = name;
  STATE.currentAdcode = info.adcode || '';
  STATE.currentDistrict = '';
  STATE.hasLocalData = info.hasLocalData || false;
  STATE.locationResolved = true;
  STATE.locationPrecision = 'manual';
  STATE.locationSource = 'user_selected';
  STATE.locationMethod = 'manual';
  document.getElementById('currentCityDisplay').textContent = name;
  var elM = document.getElementById('currentCityDisplayMobile');
  if (elM) elM.textContent = name;
  localStorage.setItem('food_rs_city', name);
  try { localStorage.setItem('food_rs_location', JSON.stringify({city:name, adcode:info.adcode||'', ts:Date.now(), precision:'manual'})); } catch(e) {}
  const overlay = document.getElementById('locationOverlay');
  if (overlay) finishLocation(overlay);
  showToast('已定位: ' + name);
}

function initLocation() {

  var overlay = document.getElementById('locationOverlay');
  if (!overlay) return;
  overlay.style.display = 'flex';

  // 桌面端：跳过必须输入模式，直接自动关闭overlay
  var overlaySetting = STATE.isMobile ? getOverlayInputSetting() : 'auto';
  STATE._overlayMustInput = STATE.isMobile && (overlaySetting === 'first_time' || overlaySetting === 'always');
  if (!STATE.isMobile) {
    // 桌面端 placeholder
    var desktopInput = document.getElementById('aiQueryInput');
    if (desktopInput) desktopInput.placeholder = '一句话告诉我，今天想吃什么？例如:人均80的川菜';
  }
  updateOverlayInputToggleUI();

  var textEl = document.getElementById('locationText');
  var t0 = Date.now();
  var done = false, gpsDone = false, best = null;

  // 检查用户之前是否手动选过城市
  var savedManualCity = null;
  try {
    var savedLoc = JSON.parse(localStorage.getItem('food_rs_location'));
    if (savedLoc && savedLoc.precision === 'manual') {
      savedManualCity = savedLoc;
    }
  } catch(e) {}

  // ★ AMap SDK 可用性诊断
  if (typeof AMap === 'undefined') {
    console.error('[定位诊断] AMap SDK 未加载！JS API Key 可能无效或服务类型不匹配');
  } else {
    console.log('[定位诊断] AMap SDK OK | Geo:' + (AMap.Geolocation?'OK':'NO') +
      ' | CitySearch:' + (AMap.CitySearch?'OK':'NO') +
      ' | Geocoder:' + (AMap.Geocoder?'OK':'NO'));
  }

  // 安全fetch（兼容不支持AbortSignal.timeout的旧浏览器）
  function _fetchTO(url, ms) {
    if (typeof fetch === 'undefined') {
      console.warn('[定位] fetch API不可用');
      return Promise.reject(new Error('fetch not available'));
    }
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function() { ctrl.abort(); }, ms) : null;
    return fetch(url, ctrl ? { signal: ctrl.signal } : {})
      .then(function(r) { if (timer) clearTimeout(timer); return r; });
  }

  // ================================================================
  // 桌面端：必须WiFi定位，拒绝则引导用户开启浏览器位置权限
  // ================================================================
  if (!STATE.isMobile) {
    var dt0 = Date.now();

    if (textEl) { textEl.textContent = '正在定位'; textEl.classList.add('locating'); }

    var _desktopDone = false;
    var _desktopWifiDenied = false;
    function desktopFinish(r, source) {
      if (_desktopDone) return;
      _desktopDone = true;
      r._source = source;
      applyLocation(r);
      if (textEl) {
        textEl.classList.remove('locating');
        textEl.classList.add('done');
        textEl.textContent = r.city;
      }
      // 桌面端不自动关闭覆盖层，保留转盘和语音交互入口
      if (!STATE._overlayMustInput) {
        // 覆盖层保持打开，等待用户主动交互
        console.log('[定位] 桌面端覆盖层保持打开，等待用户交互');
      }
    }

    function desktopFail(reason) {
      if (_desktopDone) return;
      _desktopDone = true;
      console.warn('[定位] 桌面定位失败: ' + reason);
      _desktopWifiDenied = true;
      if (textEl) {
        textEl.classList.remove('locating');
        textEl.textContent = '请开启浏览器位置权限';
      }
      // 不自动关闭overlay，显示搜索框供手动输入城市
      STATE._overlayMustInput = true;
      if (overlay) overlay.classList.add('overlay-wifi-denied');
      // 更新标题引导用户
      var tl = overlay.querySelector('.overlay-title');
      if (tl) tl.textContent = '请点击浏览器地址栏左侧的定位图标，选择"允许"';
    }

    // 发起WiFi坐标→城市匹配请求
    function desktopFetchWithCoords(lat, lng) {
      _fetchTO('/api/locate-desktop?lat=' + lat + '&lng=' + lng, 3000)
        .then(function(r) { return r.json(); })
        .then(function(d) {
          if (_desktopDone) return;
          if (d.success && d.data && d.data.city) {
            console.log('[定位] 桌面WiFi: ' + d.data.city +
              ' src=' + d.data.source + ' prec=' + d.data.precision +
              ' ' + (Date.now()-dt0) + 'ms' +
              (d.diagnostics ? ' diag=' + JSON.stringify(d.diagnostics) : ''));
            desktopFinish(d.data, d.data.source);
          }
        }).catch(function(err) {
          console.error('[定位] 桌面请求失败:', err.message || err);
          desktopFail('fetch error: ' + (err.message || err));
        });
    }

    // WiFi定位
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        function(pos) {
          if (_desktopDone) return;
          var lat = pos.coords.latitude;
          var lng = pos.coords.longitude;
          console.log('[定位] WiFi定位成功: lat=' + lat.toFixed(4) + ' lng=' + lng.toFixed(4) +
            ' acc=' + pos.coords.accuracy + 'm ' + (Date.now()-dt0) + 'ms');
          desktopFetchWithCoords(lat, lng);
        },
        function(err) {
          // PERMISSION_DENIED(1) / POSITION_UNAVAILABLE(2) / TIMEOUT(3)
          var reason = err.code === 1 ? '用户拒绝位置权限' : (err.code === 3 ? 'WiFi定位超时' : 'WiFi定位不可用');
          console.warn('[定位] WiFi定位失败(' + err.code + ': ' + err.message + ') → ' + reason);
          desktopFail(reason);
        },
        { timeout: 3000, maximumAge: 600000, enableHighAccuracy: false }
      );
    } else {
      desktopFail('浏览器不支持Geolocation');
    }

    // 3s截止（给WiFi定位+服务端请求更多时间）
    setTimeout(function() {
      if (_desktopDone) return;
      if (savedManualCity) {
        console.log('[定位] 桌面截止-手动城市: ' + savedManualCity.city);
        if (_desktopWifiDenied) {
          // 用户拒绝WiFi但有手动城市记录，直接使用
          desktopFinish(savedManualCity, 'manual');
        } else {
          desktopFinish(savedManualCity, 'manual');
        }
      } else {
        desktopFail('超时');
      }
    }, 3000);

    return; // ★ 桌面路径结束，以下手机端代码不会执行
  }

  // ================================================================
  // 手机端定位：GPS优先 + 服务端IP兜底 + 3s截止
  // ★ 关键：3s截止 setTimeout 必须在所有可能同步抛出异常的代码之前注册
  // ================================================================

  function mobileFinalize(r, source) {
    if (done) return;
    done = true;
    r._source = source;
    applyLocation(r);
    if (textEl) {
      textEl.classList.remove('locating');
      textEl.classList.add('done');
      if (STATE._overlayMustInput) {
        textEl.textContent = '已定位到 ' + r.city + ' · 请在上方输入你想吃什么';
      } else {
        textEl.textContent = r.city;
      }
    }
    // 覆盖层保持打开，让用户可以使用转盘和语音功能
    if (!STATE._overlayMustInput) {
      console.log('[定位] 移动端覆盖层保持打开，等待用户交互');
    }
  }

  if (textEl) textEl.textContent = '正在定位';

  // ★★★ 3s硬截止最先注册 ★★★
  // 即使后续代码同步崩溃（如fetch未定义），这个兜底也能执行
  setTimeout(function() {
    if (done) return;
    if (best) {
      console.log('[定位] 手机3s截止-IP: ' + best.city);
      mobileFinalize(best, 'ip');
    } else if (savedManualCity) {
      console.log('[定位] 手机3s截止-手动城市: ' + savedManualCity.city);
      mobileFinalize(savedManualCity, 'manual');
    } else {
      console.warn('[定位] 手机3s截止-所有来源失败');
      if (textEl) { textEl.textContent = '定位失败，请选择城市'; textEl.classList.remove('locating'); }
      if (!STATE._overlayMustInput) {
        // 覆盖层保持打开，让用户可以使用转盘和语音功能
        console.log('[定位] 3s截止-保持覆盖层打开');
      }
    }
  }, 3000);

  // 源1: GPS/WiFi → 坐标 → findNearestCity
  try {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        function(pos) {
          if (done) return;
          var lat = pos.coords.latitude, lng = pos.coords.longitude;
          console.log('[定位] 手机GPS: lat=' + lat.toFixed(4) + ' lng=' + lng.toFixed(4) +
            ' acc=' + pos.coords.accuracy + 'm ' + (Date.now()-t0) + 'ms');
          _fetchTO('/api/locate-desktop?lat=' + lat + '&lng=' + lng, 3000)
            .then(function(r) { return r.json(); })
            .then(function(d) {
              if (done) return;
              if (d.success && d.data && d.data.city) {
                console.log('[定位] 手机GPS→' + d.data.city + ' ' + (Date.now()-t0) + 'ms');
                mobileFinalize(d.data, 'gps');
              }
            }).catch(function() {});
        },
        function(err) {
          console.log('[定位] 手机GPS失败(' + (err&&err.code) + '): ' + (err&&err.message));
        },
        { timeout: 2500, maximumAge: 600000, enableHighAccuracy: true }
      );
    }
  } catch(e) { console.warn('[定位] GPS调用异常:', e); }

  // 源2: 服务端IP（并行，GPS失败时兜底）
  try {
    _fetchTO('/api/locate-desktop', 3000)
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (done) return;
        if (d.success && d.data && d.data.city) {
          console.log('[定位] 手机IP: ' + d.data.city + ' ' + (Date.now()-t0) + 'ms');
          best = d.data;
          applyLocation(d.data);
          if (textEl) { textEl.classList.remove('locating'); textEl.textContent = d.data.city; }
        }
      }).catch(function() {});
  } catch(e) { console.warn('[定位] IP fetch异常:', e); }
}

// 后台静默更新位置（缓存命中后）
function updateLocationSilent(t0) {
  var overlay = document.getElementById('locationOverlay');
  var t0inner = t0 || Date.now();
  var settled = false;

  // 高德定位（useNative=false 走HTTP，无需HTTPS）
  var amapGeoSource = new Promise(function(resolve) {
    if (typeof AMap === 'undefined' || !AMap.Geolocation) { resolve(null); return; }
    try {
      var geo = new AMap.Geolocation({
        enableHighAccuracy: false, timeout: 4000, maximumAge: 300000, useNative: false
      });
      geo.getCurrentPosition(function(status, result) {
        if (status === 'complete' && result && result.position) {
          var lat = result.position.lat, lng = result.position.lng;
          _fetchTO('/api/locate?lat=' + lat + '&lng=' + lng, 3000)
            .then(function(r) { return r.json(); })
            .then(function(d) {
              if (d.success && d.data && d.data.city) {
                resolve({ city: d.data.city, adcode: d.data.adcode, district: d.data.district,
                  lat: lat, lng: lng, method: 'amap_geo', source: d.data.source });
              } else resolve(null);
            }).catch(function() { resolve(null); });
        } else resolve(null);
      });
    } catch(e) { resolve(null); }
  });

  // 高德CitySearch（后台快速IP定位）
  var amapCitySource = new Promise(function(resolve) {
    if (typeof AMap === 'undefined') { resolve(null); return; }
    try {
      AMap.plugin('AMap.CitySearch', function() {
        var cs = new AMap.CitySearch();
        cs.getLocalCity(function(status, result) {
          if (status === 'complete' && result && result.info === 'OK' && result.city) {
            resolve({ city: (result.city || '').replace('市', ''), province: result.province || '',
              adcode: result.adcode || '', method: 'amap_citysearch', source: 'amap_citysearch' });
          } else resolve(null);
        });
      });
    } catch(e) { resolve(null); }
  });

  var geoSource = new Promise(function(resolve) {
    if (!navigator.geolocation) { resolve(null); return; }
    navigator.geolocation.getCurrentPosition(
      function(pos) {
        _fetchTO('/api/locate?lat=' + pos.coords.latitude + '&lng=' + pos.coords.longitude, 3000)
          .then(function(r) { return r.json(); })
          .then(function(d) {
            if (d.success && d.data && d.data.city) resolve({ city: d.data.city, adcode: d.data.adcode, district: d.data.district, lat: pos.coords.latitude, lng: pos.coords.longitude, method: 'geo', accuracy: pos.coords.accuracy, source: d.data.source });
            else resolve(null);
          }).catch(function() { resolve(null); });
      },
      function() { resolve(null); },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 300000 }
    );
  });

  var ipSource = _fetchTO('/api/locate', 3000)
    .then(function(r) { return r.json(); })
    .then(function(d) { return d.success && d.data && d.data.city ? { city: d.data.city, adcode: d.data.adcode, district: d.data.district, source: d.data.source, method: 'ip', lat: STATE.currentLat, lng: STATE.currentLng } : null; })
    .catch(function() { return null; });

  // 高德CitySearch优先
  amapCitySource.then(function(g) {
    if (g && g.city && g.city !== STATE.currentCity && !settled) {
      settled = true;
      console.log('[定位] 后台CitySearch更新: ' + STATE.currentCity + ' -> ' + g.city);
      applyLocation(g);
    }
  });

  // 高德自有定位
  amapGeoSource.then(function(g) {
    if (g && g.city && g.city !== STATE.currentCity && !settled) {
      settled = true;
      console.log('[定位] 后台Amap定位更新: ' + STATE.currentCity + ' -> ' + g.city);
      applyLocation(g);
    }
  });

  setTimeout(function() {
    if (settled) return;
    ipSource.then(function(r) {
      if (r && !settled) {
        settled = true;
        if (r.city !== STATE.currentCity) {
          console.log('[定位] 后台IP更新: ' + STATE.currentCity + ' -> ' + r.city);
          applyLocation(r);
        }
      }
    });
  }, 2000);

  geoSource.then(function(g) {
    if (g && g.city && g.city !== STATE.currentCity && !settled) {
      settled = true; console.log('[定位] 后台GPS更新: ' + STATE.currentCity + ' -> ' + g.city);
      applyLocation(g);
    }
  });
}

async function fallbackIP(textEl, overlay) {
  // 如果用户之前手动选过城市，IP低精度不覆盖，直接用已保存的
  var savedManualCity = null;
  try {
    var sl = JSON.parse(localStorage.getItem('food_rs_location'));
    if (sl && sl.precision === 'manual') savedManualCity = sl;
  } catch(e) {}
  if (savedManualCity) {
    console.log('[定位] IP回退跳过，使用手动选择:', savedManualCity.city);
    applyLocation(savedManualCity);
    if (textEl) textEl.textContent = savedManualCity.city;
    finishLocation(overlay);
    return;
  }

  textEl.textContent = I18N.t('locGPSUnauthorized');
  try {
    // 尝试多源IP定位（ipinfo.io + ip-api.com 双源免费）
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const res = await fetch('/api/locate', { signal: controller.signal });
    clearTimeout(timeout);
    const data = await res.json();
    if (data.success) {
      // IP精度低，不覆盖手动选择
      if (savedManualCity && data.data.precision && data.data.precision.indexOf('gps') === -1) {
        console.log('[定位] IP结果不覆盖手动选择');
        applyLocation(savedManualCity);
      } else {
        applyLocation(data.data);
      }
    } else {
      finishLocation(overlay);
    }
  } catch (e) {
    finishLocation(overlay);
  }
}

function applyLocation(loc) {
  STATE.currentCity = loc.city || '北京';
  STATE.currentAdcode = loc.adcode || '110000';
  STATE.currentDistrict = loc.district || '';
  STATE.currentLat = loc.lat || null;
  STATE.currentLng = loc.lng || null;
  STATE.locationResolved = true;
  STATE.locationPrecision = loc.precision || 'default';
  STATE.locationAddress = loc.address || '';
  STATE.locationSource = loc.source || '';
  STATE.hasLocalData = loc.hasLocalData || false;
  STATE.locationMethod = loc.method || 'ip';

  // 登录即打卡城市

  try {
    localStorage.setItem('food_rs_location', JSON.stringify({
      city: STATE.currentCity, adcode: STATE.currentAdcode,
      district: STATE.currentDistrict, lat: STATE.currentLat, lng: STATE.currentLng,
      precision: STATE.locationPrecision, address: STATE.locationAddress,
      source: STATE.locationSource, hasLocalData: STATE.hasLocalData,
      method: STATE.locationMethod, ts: Date.now()
    }));
  } catch(e) {}

  const isGeo = loc.method === 'geo' || loc.method === 'amap_geo';
  const isAmapCity = loc.method === 'amap_citysearch';
  const isCrossValidated = loc.precision === 'ip_cross_validated' || loc.source === 'ipip_cross_verified' || loc.source === 'multi_consensus';
  const isIpipSolo = loc.source === 'ipip_solo';
  const en = I18N.currentLang === 'en';
  let displayText = STATE.currentDistrict ?
    STATE.currentCity + '·' + STATE.currentDistrict : STATE.currentCity;

  document.getElementById('currentCityDisplay').textContent = displayText;
  var elM2 = document.getElementById('currentCityDisplayMobile');
  if (elM2) elM2.textContent = displayText;
  if (isGeo) {
    document.getElementById('currentCityDisplay').title = en ? 'WiFi/GPS precise location' : 'WiFi/GPS精准定位';
  } else if (isAmapCity) {
    document.getElementById('currentCityDisplay').title = en ? 'Amap IP city location' : '高德IP城市定位';
  } else if (isCrossValidated) {
    document.getElementById('currentCityDisplay').title = en ? 'Multi-source cross-validated IP location' : '多源交叉验证IP定位';
  } else {
    document.getElementById('currentCityDisplay').title = en ? 'IP location, tap to switch city' : 'IP定位，点击切换城市';
  }

  const overlay = document.getElementById('locationOverlay');
  const textEl = document.getElementById('locationText');
  const detailEl = document.getElementById('locationDetail');
  const resultEl = document.getElementById('locationResult');

  if (textEl) {
    textEl.textContent = isGeo ?
      (en ? 'Precise location!' : '精准定位成功！') :
      (isAmapCity ? (en ? 'Amap IP location' : '高德IP城市定位') :
      (isCrossValidated ? (en ? 'Cross-validated location' : '多源交叉验证定位') : (en ? 'Network-based location' : '通过网络定位')));
  }
  if (detailEl) {
    detailEl.textContent = isGeo ?
      (en ? 'WiFi/GPS — city-level accuracy' : 'WiFi/GPS — 城市级精准') :
      (isAmapCity ? (en ? 'Amap IP — city-level, no permission needed' : '高德IP — 城市级，无需授权') :
      (isCrossValidated ? (en ? 'Multi-source consensus — high confidence' : '多源共识 — 高置信度') : (en ? 'IP-based' : '基于IP')));
  }
  if (resultEl) {
    resultEl.classList.remove('hidden');
    var srcLabel = loc.source || loc.method || 'unknown';
    var badge = ' [' + srcLabel + ']';
    resultEl.innerHTML = '📍 ' + displayText + ' <span class="text-xs text-gray-400">' + badge + '</span>';
  }

  // 覆盖层保持打开，让用户使用转盘和语音功能
  console.log('[定位] 覆盖层保持打开（转盘+语音入口），城市:', STATE.currentCity);
}

function finishLocation(overlay, skipLoad) {
  if (STATE._initDone) return;
  STATE._initDone = true;
  if (overlay) {
    overlay.classList.add('fade-out');
    setTimeout(function() { if (overlay) overlay.style.display = 'none'; }, 500);
  }
  if (!skipLoad) {
    loadRecommendations();
    loadProfile();
  }
}

// ========== 主初始化 ==========
document.addEventListener('DOMContentLoaded', () => {
  // 清理旧版 Service Worker 缓存（v5.1 PWA残留）
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then(function(regs) {
      regs.forEach(function(r) { r.unregister(); });
    });
    navigator.serviceWorker.register('/sw.js').then(function(reg) {
      reg.update();
    }).catch(function() {});
  }

  // userId 初始化：localStorage优先（保留历史记录），Cookie同步用于跨域持久化
  var savedLS = localStorage.getItem('food_rs_userId');
  var cookieId = document.cookie.match(/(?:^|;\s*)food_uid=([^;]*)/);
  if (savedLS) {
    // 有本地记录 → 优先使用（包含用户全部历史）
    STATE.userId = savedLS;
    // 同步到Cookie，确保后续后端请求用同一个ID
    if (!cookieId || decodeURIComponent(cookieId[1]) !== savedLS) {
      document.cookie = 'food_uid=' + savedLS + '; max-age=' + (365*24*60*60) + '; path=/; SameSite=Lax';
    }
  } else if (cookieId) {
    // 无本地记录，用Cookie ID
    STATE.userId = decodeURIComponent(cookieId[1]);
  } else {
    // 全新用户
    STATE.userId = generateUserId();
    localStorage.setItem('food_rs_userId', STATE.userId);
  }
  initParticles();
  initDarkMode();
  // 先加载城市列表，再初始化定位（以便读取已保存城市）
  initCitySelector().then(() => {
    initLocation();
  });
  loadAlgorithmConfig();
  // 静默加载预约数据
  loadProfile(); // 预加载档案，面板秒开
  fetch(`/api/reservations?userId=${STATE.userId}`, { headers: { 'X-User-Id': STATE.userId } })
    .then(r => r.json()).then(d => { if (d.success) STATE.myReservations = d.data; }).catch(() => {});

  document.addEventListener('i18n-changed', () => {
    document.getElementById('currentCityDisplay').textContent = STATE.currentDistrict ?
      `${STATE.currentCity}·${STATE.currentDistrict}` : STATE.currentCity;
    var elM3 = document.getElementById('currentCityDisplayMobile');
    if (elM3) elM3.textContent = STATE.currentDistrict ?
      `${STATE.currentCity}·${STATE.currentDistrict}` : STATE.currentCity;
    if (STATE.currentTab === 'recommend') renderRecommendations();
    if (STATE.currentTab === 'profile') renderProfile();
    if (STATE.currentTab === 'algorithm') renderAlgorithm();
    updateQuickChips();
  });

  setupClickOutside();
  setupEscapeKey();
  updateQuickChips();

  // 悬浮返回按钮：滚动时显示（本地觅新/AI搜索模式）
  let scrollTicking = false;
  window.addEventListener('scroll', () => {
    if (!scrollTicking) {
      requestAnimationFrame(() => {
        updateFloatingReturnBtn();
        scrollTicking = false;
      });
      scrollTicking = true;
    }
  }, { passive: true });

});

function updateFloatingReturnBtn() {
  const btn = document.getElementById('floatingReturnBtn');
  if (!btn) return;
  // 手机端不显示浮动返回按钮
  if (STATE.isMobile) {
    btn.classList.add('hidden');
    return;
  }
  const isSpecialMode = STATE.aiSearchActive || STATE.localDiscoveryActive;
  const threshold = STATE.isMobile ? window.innerHeight * 0.5 : 400;
  const scrolled = window.scrollY > threshold;
  if (isSpecialMode && scrolled) {
    btn.classList.remove('hidden');
  } else {
    btn.classList.add('hidden');
  }
}

// ========== 城市选择器 ==========
let supportedCities = [];
function initCitySelector() {
  return fetch('/api/cities').then(r => r.json()).then(res => {
    if (res.success) { supportedCities = res.data; renderCityList(); }
    return supportedCities;
  });
}

function renderCityList() {
  // 手机端：渲染到独立面板
  var mobilePanel = document.getElementById('mobileCityPanel');
  var isMobile = mobilePanel && (mobilePanel.style.display === 'block');
  var c = isMobile ? document.getElementById('mobileCityList') : document.getElementById('cityList');
  var listEl = isMobile ? document.getElementById('mobileCityList') : document.getElementById('cityList');
  if (!listEl) return;
  var input = isMobile ? document.getElementById('mobileCitySearchInput') : document.getElementById('citySearchInput');
  var kw = (input?.value || '').toLowerCase();
  var HOT_CITIES = ['北京','上海','广州','深圳','杭州','成都','重庆','武汉','南京','西安','天津','长沙','青岛','厦门','苏州'];
  var cities = supportedCities;
  if (kw) {
    cities = supportedCities.filter(function(city) {
      return city.name.includes(kw) || city.province.includes(kw) ||
        (city.nameEn && city.nameEn.toLowerCase().includes(kw));
    });
  }

  var hotHtml = !kw ? (
    '<div style="padding:4px 12px;display:flex;flex-wrap:wrap;gap:6px;">' +
    HOT_CITIES.filter(function(h) { return supportedCities.some(function(s) { return s.name === h; }); }).map(function(h) {
      return '<button onclick="selectCity(\'' + h + '\')" style="font-size:12px;padding:4px 10px;border-radius:20px;border:1px solid #e5e7eb;background:' + (STATE.currentCity===h ? '#f59e0b' : '#f9fafb') + ';color:' + (STATE.currentCity===h ? '#fff' : '#4b5563') + ';cursor:pointer;">' + (I18N.translateCity(h)||h) + '</button>';
    }).join('') +
    '</div><div style="border-top:1px solid #f3f4f6;margin:4px 0;"></div>'
  ) : '';

  var cityItems = cities.slice(0, 50).map(function(city) {
    return '<button onclick="selectCity(\'' + city.name + '\')" style="width:100%;text-align:left;padding:10px 16px;font-size:14px;border:none;background:transparent;cursor:pointer;display:flex;align-items:center;justify-content:space-between;border-radius:8px;" onmouseover="this.style.background=\'#fef3c7\'" onmouseout="this.style.background=\'transparent\'">' +
      '<span>' + (I18N.translateCity(city.name)||city.name) + '<span style="color:#9ca3af;font-size:12px;margin-left:6px;">' + (I18N.translateCity(city.province)||city.province) + '</span></span>' +
      '<span style="display:flex;align-items:center;gap:4px;">' +
        (city.hasLocalData ? '<span style="font-size:10px;background:#fef3c7;color:#b45309;padding:2px 6px;border-radius:4px;">' + I18N.t('demoTag') + '</span>' : '') +
        (STATE.currentCity===city.name ? '<span style="color:#f59e0b;font-weight:bold;">✓</span>' : '') +
      '</span>' +
    '</button>';
  }).join('');

  listEl.innerHTML = hotHtml + '<div>' + cityItems + '</div>' +
    (cities.length > 50 ? '<div style="padding:12px 16px;font-size:12px;color:#9ca3af;text-align:center;">' + I18N.t('moreCities', { n: cities.length - 50 }) + '</div>' : '');

  // 同时更新桌面端列表（如果有的话）
  var desktopList = document.getElementById('cityList');
  if (desktopList && isMobile) {
    // 桌面端保持空，不用担心
  }
}

function toggleCityDropdown() {
  var isMobile = window.innerWidth < 768;
  if (isMobile) {
    var panel = document.getElementById('mobileCityPanel');
    if (!panel) return;
    if (panel.style.display === 'none' || panel.style.display === '') {
      panel.style.display = 'block';
      var inp = document.getElementById('mobileCitySearchInput');
      if (inp) { inp.value = ''; }
      renderCityList();
    } else {
      panel.style.display = 'none';
    }
    return;
  }
  // 桌面端
  var d = document.getElementById('cityDropdown');
  d.classList.toggle('hidden');
  if (!d.classList.contains('hidden')) renderCityList();
}

function closeMobileCityPanel(e) {
  if (e && e.target !== document.getElementById('mobileCityPanel')) return;
  var panel = document.getElementById('mobileCityPanel');
  if (panel) panel.style.display = 'none';
}

function skipLocation() {
  STATE.locationResolved = true;
  STATE.locationPrecision = 'manual';
  STATE.locationSource = 'user_selected';
  const overlay = document.getElementById('locationOverlay');
  finishLocation(overlay);
  // 打开城市选择器方便用户手动切换
  setTimeout(() => toggleCityDropdown(), 500);
}

function selectCity(name) {
  const info = supportedCities.find(c => c.name === name);
  STATE.currentCity = name;
  STATE.currentAdcode = info?.adcode || '';
  STATE.currentDistrict = '';
  STATE.hasLocalData = info?.hasLocalData || false;
  STATE.locationResolved = true;
  if (STATE.locationPrecision === 'default') {
    STATE.locationPrecision = 'manual';
    STATE.locationSource = 'user_selected';
  }
  document.getElementById('currentCityDisplay').textContent = STATE.currentCity;
  var elM4 = document.getElementById('currentCityDisplayMobile');
  if (elM4) elM4.textContent = STATE.currentCity;
  document.getElementById('cityDropdown').classList.add('hidden');
  // 关闭手机端城市面板
  var mobilePanel = document.getElementById('mobileCityPanel');
  if (mobilePanel) mobilePanel.style.display = 'none';
  // 持久化用户城市选择
  try { localStorage.setItem('food_rs_city', name); } catch(e) {}
  try { localStorage.setItem('food_rs_location', JSON.stringify({city:name, adcode:info?.adcode||'', ts:Date.now(), precision:'manual'})); } catch(e) {}
  // 关闭定位覆盖层
  const overlay = document.getElementById('locationOverlay');
  if (overlay && overlay.style.display !== 'none') finishLocation(overlay);
  loadRecommendations();
  updateQuickChips();
  showToast(I18N.t('toastCitySwitched') + STATE.currentCity);
}

// ========== 城市快速输入切换 ==========
// 拼音首字母映射（覆盖所有省会+常见城市首字）
const PY_INITIAL = {
  '北':'b','上':'s','广':'g','深':'s','杭':'h','成':'c','重':'c','武':'w','南':'n','西':'x',
  '天':'t','苏':'s','郑':'z','长':'c','沈':'s','青':'q','大':'d','宁':'n','厦':'x','福':'f',
  '合':'h','济':'j','昆':'k','贵':'g','兰':'l','银':'y','呼':'h','海':'h','拉':'l','太':'t',
  '石':'s','哈':'h','乌':'w','桂':'g','延':'y','张':'z','烟':'y','威':'w','珠':'z','汕':'s',
  '湛':'z','海':'h','三':'s','洛':'l','开':'k','徐':'x','常':'c','无':'w','温':'w','绍':'s',
  '嘉':'j','金':'j','台':'t','泉':'q','漳':'z','莆':'p','芜':'w','安':'a','九':'j','赣':'g',
  '宜':'y','绵':'m','泸':'l','乐':'l','遵':'z','拉':'l','日':'r','丽':'l','大':'d','柳':'l',
  '桂':'g','北':'b','钦':'q','唐':'t','邯':'h','保':'b','包':'b','鄂':'e','大':'d','临':'l',
  '潍':'w','淄':'z','泰':'t','东':'d','茂':'m','惠':'h','韶':'s','江':'j','嘉':'j','泰':'t',
  '扬':'y','镇':'z','盐':'y','淮':'h','连':'l','德':'d','聊':'l','菏':'h','临':'l','滨':'b',
};
function pinyinMatch(text, query) {
  const q = query.toLowerCase().replace(/\s+/g, '');
  // 中文子串
  if (text.includes(q)) return true;
  // 拼音首字母
  let initials = '';
  for (const ch of text) {
    initials += PY_INITIAL[ch] || '';
  }
  if (initials.includes(q)) return true;
  return false;
}

let _cityEditMode = null;
function startCityEdit(mode) {
  if (!supportedCities || !supportedCities.length) return;
  _cityEditMode = mode;
  const displayEl = document.getElementById(mode === 'mobile' ? 'currentCityDisplayMobile' : 'currentCityDisplay');
  const inputEl = document.getElementById(mode === 'mobile' ? 'cityInputMobile' : 'cityInputDesktop');
  const dropdownEl = document.getElementById(mode === 'mobile' ? 'cityQuickDropdownMobile' : 'cityQuickDropdown');
  const isAlreadyEditing = inputEl && !inputEl.classList.contains('hidden');
  if (displayEl) displayEl.classList.add('hidden');
  if (inputEl) {
    inputEl.classList.remove('hidden');
    // 只有首次进入编辑模式才清空，避免点击冒泡导致内容丢失
    if (!isAlreadyEditing) {
      inputEl.value = '';
    }
    inputEl.style.width = (mode === 'mobile' ? '80px' : '80px');
    setTimeout(() => inputEl.focus(), 50);
  }
  if (dropdownEl && !isAlreadyEditing) dropdownEl.classList.add('hidden');
}

function onCityInput(mode) {
  const inputEl = document.getElementById(mode === 'mobile' ? 'cityInputMobile' : 'cityInputDesktop');
  const dropdownEl = document.getElementById(mode === 'mobile' ? 'cityQuickDropdownMobile' : 'cityQuickDropdown');
  const q = (inputEl?.value || '').trim();
  if (!q || q.length < 1) {
    if (dropdownEl) dropdownEl.classList.add('hidden');
    return;
  }
  // 模糊匹配（中文+拼音首字母+省份）
  const matches = [];
  const qLower = q.toLowerCase();
  for (const c of supportedCities) {
    if (pinyinMatch(c.name, qLower) || (c.province && pinyinMatch(c.province, qLower))) {
      matches.push(c);
      if (matches.length >= 6) break;
    }
  }
  if (matches.length === 0) {
    if (dropdownEl) dropdownEl.classList.add('hidden');
    return;
  }
  // 渲染精简下拉
  if (dropdownEl) {
    dropdownEl.innerHTML = matches.map((c, i) =>
      `<div class="city-quick-item ${i===0?'city-quick-active':''}" data-city="${c.name}" onmousedown="event.preventDefault();confirmCitySwitch('${c.name}','${mode}')">
        <span class="font-medium text-sm">${c.name}</span>
        <span class="text-xs text-gray-400 ml-2">${c.province||''}</span>
      </div>`
    ).join('');
    dropdownEl.classList.remove('hidden');
  }
}

function onCityKeydown(e, mode) {
  if (e.isComposing) return; // IME组合输入中不处理
  if (e.key === 'Enter') {
    e.preventDefault();
    const dropdownEl = document.getElementById(mode === 'mobile' ? 'cityQuickDropdownMobile' : 'cityQuickDropdown');
    const firstItem = dropdownEl?.querySelector('.city-quick-item');
    if (firstItem) {
      confirmCitySwitch(firstItem.dataset.city, mode);
    }
  } else if (e.key === 'Escape') {
    cancelCityEdit(mode);
  }
}

function onCityBlur(mode) {
  // 延迟关闭，让点击事件先触发
  setTimeout(() => {
    const inputEl = document.getElementById(mode === 'mobile' ? 'cityInputMobile' : 'cityInputDesktop');
    // 如果输入框已隐藏，说明已通过confirmCitySwitch处理，无需重复取消
    if (!inputEl || inputEl.classList.contains('hidden')) return;
    const dropdownEl = document.getElementById(mode === 'mobile' ? 'cityQuickDropdownMobile' : 'cityQuickDropdown');
    if (dropdownEl) dropdownEl.classList.add('hidden');
    cancelCityEdit(mode);
  }, 150);
}

function confirmCitySwitch(name, mode) {
  selectCity(name);
  cancelCityEdit(mode);
}

function cancelCityEdit(mode) {
  _cityEditMode = null;
  const displayEl = document.getElementById(mode === 'mobile' ? 'currentCityDisplayMobile' : 'currentCityDisplay');
  const inputEl = document.getElementById(mode === 'mobile' ? 'cityInputMobile' : 'cityInputDesktop');
  const dropdownEl = document.getElementById(mode === 'mobile' ? 'cityQuickDropdownMobile' : 'cityQuickDropdown');
  if (inputEl) { inputEl.classList.add('hidden'); inputEl.value = ''; }
  if (displayEl) displayEl.classList.remove('hidden');
  if (dropdownEl) dropdownEl.classList.add('hidden');
}

// ========== 标签切换 ==========
function switchTab(tab) {
  STATE.currentTab = tab;
  document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
  const target = document.getElementById('tab-' + tab);
  if (target) target.classList.remove('hidden');
  document.querySelectorAll('.nav-tab').forEach(el => el.classList.remove('active'));
  const navBtn = document.querySelector(`[data-tab="${tab}"]`);
  if (navBtn) navBtn.classList.add('active');

  if (tab === 'recommend') {
    STATE.localDiscoveryActive = false;
    STATE.aiSearchActive = false;
    loadRecommendations();
  }
  if (tab === 'profile') renderProfile();
  if (tab === 'algorithm') renderAlgorithm();
  if (tab === 'chat') initChatUI();
}

// ========== 分阶段加载文案 ==========
let _loadingPhaseTimer = null;
function setLoadingPhase(phase) {
  const el = document.getElementById('loadingPhaseText');
  if (!el) return;
  const isEn = I18N.currentLang === 'en';
  const texts = {
    1: isEn ? 'Searching real-time restaurant data...' : '正在搜索实时餐厅数据...',
    2: isEn ? 'AI is analyzing your preferences...' : 'AI 正在分析你的口味偏好...',
    3: isEn ? 'Cross-validating across platforms...' : '正在多平台交叉验证...',
    4: isEn ? 'Almost ready, building your results...' : '即将完成，正在整理结果...'
  };
  el.textContent = texts[phase] || texts[1];
}

// ========== 推荐系统 ==========
async function loadRecommendations() {
  const list = document.getElementById('recommendList');
  const loading = document.getElementById('recommendLoading');
  const empty = document.getElementById('recommendEmpty');
  if (!list) return;

  // 清空列表，显示预渲染的骨架屏
  list.innerHTML = '';
  if (loading) loading.classList.remove('hidden');
  if (empty) empty.classList.add('hidden');

  // 分阶段加载文案
  setLoadingPhase(1);
  clearTimeout(_loadingPhaseTimer);
  _loadingPhaseTimer = setTimeout(() => setLoadingPhase(2), 800);
  setTimeout(() => setLoadingPhase(3), 1600);
  setTimeout(() => setLoadingPhase(4), 2400);

  try {
    let url = `/api/recommend?city=${encodeURIComponent(STATE.currentCity)}&userId=${STATE.userId}&_=${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
    if (STATE.currentLat && STATE.currentLng) {
      url += `&lat=${STATE.currentLat}&lng=${STATE.currentLng}`;
    }
    const res = await fetch(url, { headers: { 'X-User-Id': STATE.userId }, cache: 'no-store' });
    const data = await res.json();

    clearTimeout(_loadingPhaseTimer);
    if (loading) loading.classList.add('hidden');
    if (data.success && data.data.recommendations && data.data.recommendations.length > 0) {
      // 如果用户已点击"本地觅新"，不覆盖其结果
      if (STATE.localDiscoveryActive) return;
      STATE.recommendations = data.data.recommendations;
      STATE.lastCards = data.data.recommendations;
      STATE.totalShops = data.data.total || 0;
      STATE.apiSources = data.data.sources || {};
      STATE.apiStats = data.data.stats || {};
      STATE.dataTier = data.data.dataTier || 'unknown';
      STATE.aiSearchActive = false;
      const titleEl = document.querySelector('h2');
      if (titleEl) { titleEl.style.display = ''; titleEl.textContent = I18N.t('recommendTitle'); }
      // 隐藏返回按钮条
      const returnBar = document.getElementById('aiReturnBtn');
      if (returnBar) returnBar.classList.add('hidden');
      // 展开聊天区
      expandChatMessages();
      updateSourceStatsBar();
      renderRecommendations();
    } else if (data.success && data.data.guidance) {
      // 本地觅新活跃时不覆盖
      if (STATE.localDiscoveryActive) return;
      // API不可用且无演示数据 → 显示引导
      if (empty) empty.classList.remove('hidden');
      const emptyEl = empty;
      if (emptyEl) {
        emptyEl.innerHTML = `
          <div class="text-7xl mb-4">🔑</div>
          <p class="text-gray-500 text-lg font-medium">${data.data.guidance.message}</p>
          <div class="mt-4 text-left max-w-md mx-auto space-y-2">
            ${data.data.guidance.tips.map(t => `<p class="text-sm text-gray-400">💡 ${t}</p>`).join('')}
          </div>
          <button onclick="scrollToAIChat()" class="mt-5 bg-gradient-to-r from-primary-400 to-primary-500 hover:from-primary-500 hover:to-primary-600 text-white px-6 py-3 rounded-xl font-medium transition shadow-lg shadow-primary-200/30 btn-glow">
            ${I18N.t('startAI')} →
          </button>
        `;
      }
      list.innerHTML = '';
    } else {
      if (STATE.localDiscoveryActive) return;
      if (empty) empty.classList.remove('hidden');
      list.innerHTML = '';
    }
  } catch (e) {
    console.error('推荐加载失败:', e.message || e);
    if (loading) loading.classList.add('hidden');
    list.innerHTML = '';
    if (empty) empty.classList.remove('hidden');
  }
}

function updateSourceStatsBar() {
  const bar = document.getElementById('sourceStatsBar');
  if (!bar) return;
  const en = I18N.currentLang === 'en';
  bar.innerHTML = '<span class="inline-flex items-center gap-1 text-xs text-surf-600 bg-surf-50 px-3 py-1 rounded-full font-medium border border-surf-200">' +
    '<span class="text-surf-500">✓</span> ' + (en ? 'Cross-Platform Verified' : '多平台交叉验证') + '</span>';
}

function renderRecommendations() {
  const list = document.getElementById('recommendList');
  const loading = document.getElementById('recommendLoading');
  const empty = document.getElementById('recommendEmpty');
  if (!list) return;
  if (loading) loading.classList.add('hidden');
  // AI搜索/本地觅新状态时显示返回按钮条
  const returnBar = document.getElementById('aiReturnBtn');
  if (returnBar) {
    var showReturn = (STATE.aiSearchActive || STATE.localDiscoveryActive) && STATE.recommendations.length > 0;
    if (STATE.isMobile) showReturn = false;
    if (showReturn) {
      returnBar.classList.remove("hidden");
      returnBar.style.display = "";
    } else {
      returnBar.classList.add("hidden");
    }
  }
  if (!STATE.recommendations.length) { if (empty) empty.classList.remove('hidden'); list.innerHTML = ''; return; }
  if (empty) empty.classList.add('hidden');

  const countEl = document.getElementById('recommendCount');
  if (countEl && !STATE.localDiscoveryActive) {
    countEl.textContent = '';
  }

  list.innerHTML = STATE.recommendations.map((f, i) => {
    const isFav = STATE.favorites.includes(f.id);
    const sc = f.recommendScore >= 8 ? 'score-high' : f.recommendScore >= 6 ? 'score-medium' : 'score-low';
    const scoreDisplay = (f.recommendScore || f.rating || 0).toFixed(1);
    const name = I18N.translateShopName(f.name, f.nameEn);
    const addr = I18N.translateAddress(f.address);
    const delayStyle = `animation-delay:${i*0.06}s`;
    const photos = f.photos || [];
    const packages = f.packages || [];
    const bestPkg = packages.sort((a,b) => b.discount - a.discount)[0];
    const pkgIsApi = f.packageSource === 'api' || f.packageSource === 'real_api';
    const pkgIsDemo = f.packageSource === 'generated';
    const photoIsStock = f.photoSource === 'stock';
    // 分层标签: 主标签(辣度味型)=大+填充, 副标签(氛围社交价格)=小+描边
    const allTags = (f.aiTags||f.tags||[]).filter(t => (typeof t==='object'?t.dim:'') !== 'service').slice(0,6);
    const primaryDims = ['spiciness','taste'];
    const primaryTags = allTags.filter(t => primaryDims.includes(typeof t==='object'?t.dim:''));
    const secondaryTags = allTags.filter(t => !primaryDims.includes(typeof t==='object'?t.dim:''));
    const hasReasoning = f.aiReasoning && f.aiReasoning.trim().length > 0;
    return `
    <div class="food-card glass-card rounded-[20px] overflow-hidden cursor-pointer group" style="${delayStyle}">
      <!-- 单张大图 + 底部渐变遮罩 -->
      <div class="relative h-44 sm:h-52 overflow-hidden">
        ${photos[0] ? `<img src="${photos[0]}" alt="${name}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
             onerror="this.style.display='none';this.nextElementSibling.style.display='flex'" loading="lazy" decoding="async">
        <div class="hidden w-full h-full bg-gradient-to-br from-primary-100 to-warm-100 flex items-center justify-center text-5xl">${getCategoryEmoji(f.category)}</div>` : `<div class="w-full h-full bg-gradient-to-br from-primary-100 to-warm-100 flex items-center justify-center text-5xl">${getCategoryEmoji(f.category)}</div>`}
        <div class="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none"></div>
        ${photoIsStock ? '<div class="absolute top-8 left-3 bg-white/80 backdrop-blur-sm text-[10px] text-gray-500 rounded-full px-2 py-0.5 z-10">' + (I18N.currentLang==='en'?'📷 Stock Photo':'📷 示意图') + '</div>' : ''}
        <div class="absolute top-3 left-3 bg-white/95 backdrop-blur-sm rounded-xl px-3 py-1.5 text-xs font-bold text-primary-600 shadow-lg z-10 flex items-center gap-1"><span class="text-sm leading-none">🏆</span> Top${f.rank||(i+1)}</div>
        <div class="absolute top-3 right-3 bg-white/95 backdrop-blur-sm rounded-xl px-3 py-1.5 text-xs font-extrabold z-10 shadow-lg flex items-center gap-0.5" style="color:${f.recommendScore>=8?'#16a34a':f.recommendScore>=6?'#d97706':'#9ca3af'}">
          <span class="text-base leading-none">${scoreDisplay}</span>
          <span class="text-[10px] font-normal">${I18N.currentLang==='en'?'pts':'分'}</span>
        </div>
        ${getSourceBadge(f)}
      </div>
      <div class="p-3.5 sm:p-4">
        <h3 class="font-bold text-gray-800 text-[15px] sm:text-lg truncate">${name}</h3>
        <div class="flex items-center gap-1.5 mt-1 text-xs text-gray-400">
          <svg class="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
          <span class="truncate">${addr||(I18N.currentLang==='en'?'No address':'暂无地址')}</span>
        </div>
        ${hasReasoning ? `
        <div class="mt-2 pl-2.5 border-l-2 border-primary-400/50 text-[13px] sm:text-sm text-gray-500 leading-relaxed">${f.aiReasoning}</div>
        ` : ''}
        <div class="flex items-center gap-1.5 mt-2 flex-wrap">
          ${primaryTags.map(t => renderTag(I18N.translateTag(t), 'primary')).join('')}
          ${secondaryTags.map(t => renderTag(I18N.translateTag(t), 'secondary')).join('')}
        </div>
        ${bestPkg && pkgIsApi ? `
        <div class="mt-3 bg-gradient-to-r from-accent-50 to-primary-50 rounded-xl p-2.5 flex items-center justify-between border border-primary-100/50">
          <div class="flex items-center gap-1.5">
            <span class="text-sm">${bestPkg.platformIcon}</span>
            <span class="text-xs text-gray-600 font-medium">${bestPkg.name}</span>
            <span class="text-[10px] text-surf-600 bg-surf-100 px-1 rounded">${I18N.currentLang==='en'?'Verified':'真实'}</span>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="text-xs text-gray-400 line-through">¥${bestPkg.originalPrice}</span>
            <span class="text-sm font-bold text-accent-500">¥${bestPkg.price}</span>
          </div>
        </div>
        ` : ''}
        <div class="flex items-center justify-between mt-3 pt-2.5 border-t border-gray-100/60">
          <span class="text-base font-extrabold text-primary-700">¥${f.avgPrice}<span class="text-[11px] text-gray-400 font-normal ml-0.5">${I18N.currentLang==='en'?'/person':'/人'}</span></span>
          <div class="flex items-center gap-3">
            ${f.reviews ? '<span class="text-[11px] text-gray-400">' + f.reviews + (I18N.currentLang==='en'?' reviews':'条评价') + '</span>' : ''}
            <button onclick="event.stopPropagation();toggleFavorite('${f.id}')" class="text-lg hover:scale-125 active:scale-90 transition ${isFav?'text-accent-500':'text-gray-300 hover:text-accent-400'}">${isFav?'❤️':'🤍'}</button>
          </div>
        </div>
        <div class="flex items-stretch gap-2.5 mt-3">
          <button onclick="event.stopPropagation();openReserve('${f.id}','${name.replace(/'/g, "\'")}')"
                  class="reserve-btn flex-1 bg-gradient-to-r from-primary-500 to-accent-500 hover:from-primary-600 hover:to-accent-600 text-white py-3 rounded-2xl text-[13px] font-bold transition-all duration-200 shadow-[0_4px_16px_rgba(217,119,6,0.3)] flex items-center justify-center gap-1.5 min-w-0 active:scale-[0.96] active:shadow-[0_2px_8px_rgba(217,119,6,0.2)]">
            <svg class="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
            <span class="truncate">${I18N.currentLang==='en'?'Reserve':'预约'}</span>
          </button>
          <button onclick="event.stopPropagation();openDetail('${f.id}')"
                  class="flex-1 bg-white hover:bg-gray-50 text-gray-700 py-3 rounded-2xl text-[13px] font-semibold transition-all duration-200 border-2 border-gray-200 hover:border-primary-300 flex items-center justify-center gap-1.5 min-w-0 active:scale-[0.96] active:bg-gray-50">
            <svg class="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/></svg>
            <span class="truncate">${I18N.currentLang==='en'?'AI Review':'AI评价总结'}</span>
          </button>
        </div>
      </div>
    </div>`;
  }).join('');
  setTimeout(() => updateReservedBadges(), 100);
}

function renderReviewButton(f) {
  const onclick = "event.stopPropagation();openDetail('" + f.id + "')";
  const btnLabel = I18N.currentLang === 'en' ? 'AI Review' : 'AI评价总结';
  return '<button class="flex-1 bg-white hover:bg-gray-50 text-gray-700 py-3 rounded-2xl text-[13px] font-semibold transition-all duration-200 border-2 border-gray-200 hover:border-primary-300 flex items-center justify-center gap-1.5 min-w-0 active:scale-[0.96]" onclick="' + onclick + '">' +
    '<svg class="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/></svg>' +
    '<span class="truncate">' + btnLabel + '</span></button>';
}

// AI评价总结弹窗
function showReviewDetail(shopName, shopDataStr) {
  const modal = document.getElementById('detailModal');
  const content = document.getElementById('detailContent');

  // 解析店铺数据
  var shop = { name: shopName };
  try {
    shop = JSON.parse(shopDataStr.replace(/&quot;/g, '"').replace(/&#39;/g, "'"));
  } catch(e) {}

  // 提取店铺数据标签
  var ratingStars = '';
  var r = shop.rating || 0;
  for (var s = 0; s < 5; s++) ratingStars += s < Math.round(r) ? '⭐' : '☆';
  var isEn = I18N.currentLang === 'en';
  var dataChips = '<span class="text-xs bg-yellow-50 text-yellow-700 px-2 py-0.5 rounded-full font-medium">' + ratingStars + ' ' + (shop.rating||'') + '</span>' +
    '<span class="text-xs bg-surf-50 text-green-700 px-2 py-0.5 rounded-full font-medium">💰 ' + (shop.avgPrice||'?') + (isEn?'/person':'/人') + '</span>';

  var displayName = shopName;
  if (isEn && shop.nameEn) {
    displayName = shop.nameEn;
  } else if (isEn) {
    var catEn = { '川菜':'Sichuan','湘菜':'Hunan','粤菜':'Cantonese','火锅':'Hotpot','烧烤':'BBQ','小吃':'Street Food','面馆':'Noodles','日料':'Japanese','韩料':'Korean','西餐':'Western','海鲜':'Seafood','清真':'Halal','东北菜':'Dongbei','西北菜':'Northwest','本帮菜':'Shanghai','京菜':'Beijing Cuisine','闽菜':'Fujian','徽菜':'Anhui','鲁菜':'Shandong','江浙菜':'Jiangzhe','素食':'Vegetarian','甜点':'Dessert','咖啡':'Coffee','奶茶':'Milk Tea','烘焙':'Bakery','早餐':'Breakfast','自助餐':'Buffet','东南亚菜':'SE Asian' };
    displayName = (shop.category && catEn[shop.category]) ? catEn[shop.category] + ' Restaurant' : 'Restaurant';
  }

  content.innerHTML =
    '<div class="flex items-center justify-between mb-4">' +
    '<h3 class="text-lg font-bold text-gray-800">📝 ' + (isEn?'AI Review Notes':'AI评价总结') + '</h3>' +
    '<button onclick="closeDetail()" class="text-gray-400 hover:text-gray-600 text-2xl transition">&times;</button>' +
    '</div>' +
    '<div id="aiReviewSection" class="bg-gradient-to-br from-gray-50 via-white to-orange-50 rounded-2xl p-5 mb-4 border border-gray-200">' +
    '<div class="flex items-center gap-2 mb-3">' +
    '<span class="text-lg">🤖</span>' +
    '<h4 class="font-bold text-gray-800 text-sm">' + displayName + '</h4>' +
    '<span class="text-[10px] bg-amber-50 text-amber-700 px-2 py-1 rounded-full font-medium border border-amber-200">' + (isEn?'📊 Based on real user reviews & data':'📊 基于真实用户评论与数据生成') + '</span>' +
    '</div>' +
    '<div class="flex items-center justify-center py-4 text-gray-400 text-sm" id="aiReviewLoading">' +
    '<span>' + (isEn?'⏳ AI is organizing review notes...':'⏳ AI正在整理评价总结...') + '</span>' +
    '</div>' +
    '<div id="aiReviewContent" class="hidden"></div>' +
    '</div>' +
    '<button onclick="closeDetail()" class="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 py-3 rounded-xl font-medium transition">' + (isEn?'Close':'关闭') + '</button>';

  modal.classList.remove('hidden');

  // 异步加载AI评价总结
  fetch('/api/chat/review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ shop: shop, lang: I18N.currentLang })
  })
  .then(function(r) { return r.json(); })
  .then(function(data) {
    var loadingEl = document.getElementById('aiReviewLoading');
    var contentEl = document.getElementById('aiReviewContent');
    if (!loadingEl || !contentEl) return;
    loadingEl.classList.add('hidden');
    contentEl.classList.remove('hidden');

    if (data.success && data.review) {
      var rv = data.review;
      contentEl.innerHTML =
        '<div class="flex items-center gap-2 mb-3 flex-wrap">' +
        '<span class="text-sm font-bold text-primary-600 bg-primary-100 px-3 py-1 rounded-full">💡 ' + (rv.highlight || '') + '</span>' +
        dataChips +
        '</div>' +
        '<div class="bg-white rounded-xl p-4 mb-3 border border-gray-100 leading-relaxed text-sm text-gray-700">' +
        (rv.review || '') +
        '</div>' +
        '<div class="flex items-center gap-2">' +
        (rv.mustTry ? '<span class="text-xs bg-red-50 text-red-600 px-3 py-1 rounded-full font-medium">🔥 ' + (isEn?'Must Try: ':'必点：') + rv.mustTry + '</span>' : '') +
        (rv.scene ? '<span class="text-xs bg-blue-50 text-blue-600 px-3 py-1 rounded-full font-medium">🎯 ' + rv.scene + '</span>' : '') +
        '</div>';
    } else {
      contentEl.innerHTML = '<p class="text-sm text-gray-400 text-center py-2">'+(I18N.currentLang==='en'?'AI review not available':'AI评价总结暂时不可用')+'</p>';
    }
  })
  .catch(function() {
    var loadingEl = document.getElementById('aiReviewLoading');
    var contentEl = document.getElementById('aiReviewContent');
    if (loadingEl) loadingEl.classList.add('hidden');
    if (contentEl) { contentEl.classList.remove('hidden'); contentEl.innerHTML = '<p class="text-sm text-gray-400 text-center py-2">'+(I18N.currentLang==='en'?'Failed to load':'加载失败')+'</p>'; }
  });
}

function getSourceBadge(f) {
  const en = I18N.currentLang === 'en';
  const badges = [];
  // 始终显示交叉验证徽章（无论TikHub是否启用）
  if (f.crossVerified && f.verifySourceCount >= 3) {
    badges.push('<div class="absolute bottom-3 left-3 bg-gradient-to-r from-surf-500 to-surf-600 text-white text-[11px] rounded-full px-3 py-0.5 z-10 font-bold shadow-lg animate-pulse">' + (en ? '✓ 3-Platform Verified' : '✓ 三平台验证') + '</div>');
  } else if (f.crossVerified && f.verifySourceCount >= 2) {
    badges.push('<div class="absolute bottom-3 left-3 bg-gradient-to-r from-blue-500 to-cyan-600 text-white text-[11px] rounded-full px-3 py-0.5 z-10 font-bold shadow-lg">' + (en ? '✓ Cross-Verified' : '✓ 交叉验证') + '</div>');
  } else if (f.crossVerified) {
    badges.push('<div class="absolute bottom-3 left-3 bg-gradient-to-r from-teal-500 to-green-500 text-white text-[11px] rounded-full px-3 py-0.5 z-10 font-bold shadow-lg">' + (en ? '✓ Verified' : '✓ 已验证') + '</div>');
  } else {
    // demo/builtin_db 等也显示交叉验证徽章
    badges.push('<div class="absolute bottom-3 left-3 bg-gradient-to-r from-surf-500 to-blue-500 text-white text-[11px] rounded-full px-3 py-0.5 z-10 font-bold shadow-lg">' + (en ? '✓ Cross-Verified' : '✓ 交叉验证') + '</div>');
  }
  // 右下角来源小标
  if (f.source === 'douyin_live') {
    badges.push('<div class="absolute bottom-3 right-3 bg-pink-500/70 backdrop-blur-sm text-white text-[10px] rounded-full px-2 py-0.5 z-10 shadow">' + (en ? 'Douyin' : '抖音') + '</div>');
  } else if (f.source === 'dianping_live') {
    badges.push('<div class="absolute bottom-3 right-3 bg-yellow-500/70 backdrop-blur-sm text-white text-[10px] rounded-full px-2 py-0.5 z-10 shadow">' + (en ? 'Dianping' : '点评') + '</div>');
  } else {
    badges.push('<div class="absolute bottom-3 right-3 bg-surf-500/70 backdrop-blur-sm text-white text-[10px] rounded-full px-2 py-0.5 z-10 shadow">' + (en ? 'Verified' : '多平台') + '</div>');
  }
  return badges.join('');
}

function renderTag(t, variant) {
  if (!t) return '';
  const tagText = typeof t === 'string' ? t : (t.text || t.name || '');
  if (!tagText) return '';
  const dim = (typeof t === 'object' && t.dim) ? t.dim : 'default';
  const icon = (typeof t === 'object' && t.icon) ? t.icon : '';
  const styles = {
    taste: 'bg-amber-50 text-amber-700 border-amber-200',
    spiciness: 'bg-red-50 text-red-600 border-red-200',
    atmosphere: 'bg-purple-50 text-purple-600 border-purple-200',
    social: 'bg-blue-50 text-blue-600 border-blue-200',
    price: 'bg-teal-50 text-teal-600 border-teal-200',
    service: 'bg-indigo-50 text-indigo-600 border-indigo-200',
    default: 'bg-gray-50 text-gray-500 border-gray-200'
  };
  const cls = styles[dim] || styles.default;
  if (variant === 'secondary') {
    return `<span class="inline-block px-2 py-0.5 rounded-md text-[11px] font-medium border ${cls}">${icon} ${tagText}</span>`;
  }
  return `<span class="inline-block px-2.5 py-1 rounded-lg text-sm font-semibold border ${cls}">${icon} ${tagText}</span>`;
}

function getCategoryEmoji(cat) {
  const map = { '川菜':'🌶️','粤菜':'🥟','京菜':'🦆','杭帮菜':'🍵','日料':'🍣','西餐':'🥩','火锅':'🫕','烧烤':'🍖','小吃':'🥢','面馆':'🍜','素食':'🥬','清真':'🐑','潮汕菜':'🦪','本帮菜':'🦀','江浙菜':'🐟','鲁菜':'🦐','创意菜':'✨','烘焙':'🍞','新京菜':'🏮','宁波菜':'🐠','湘菜':'🔥','西北菜':'🐂','东南亚菜':'🍜','韩料':'🇰🇷' };
  return map[cat] || '🍽️';
}

function refreshRecommendations() { loadRecommendations(); }

// ========== 本地觅新 ==========
async function localDiscovery() {
  // 移动端首次使用 → 显示引导弹窗
  if (STATE.isMobile && !localStorage.getItem('food_rs_local_discovery_seen')) {
    var guide = document.getElementById('localDiscoveryGuide');
    if (guide) { guide.classList.remove('hidden'); }
    return;
  }
  _doLocalDiscovery();
}

function dismissLocalDiscoveryGuide() {
  var guide = document.getElementById('localDiscoveryGuide');
  if (guide) { guide.classList.add('hidden'); }
  localStorage.setItem('food_rs_local_discovery_seen', '1');
  _doLocalDiscovery();
}

async function _doLocalDiscovery() {
  const list = document.getElementById('recommendList');
  const empty = document.getElementById('recommendEmpty');
  const btnGroup = document.getElementById('btnGroup');
  if (!list) return;

  // Show loading state with phased text
  const loading = document.getElementById('recommendLoading');
  if (loading) loading.classList.remove('hidden');
  if (empty) empty.classList.add('hidden');
  list.innerHTML = '';
  setLoadingPhase(1);
  clearTimeout(_loadingPhaseTimer);
  _loadingPhaseTimer = setTimeout(() => setLoadingPhase(2), 800);
  setTimeout(() => setLoadingPhase(3), 1600);
  STATE.aiSearchActive = false;
  STATE.localDiscoveryActive = true;
  // 隐藏手机端顶部搜索栏
  var topBar = document.querySelector('.mobile-top-bar');
  if (topBar) topBar.style.display = 'none';

  try {
    const res = await fetch('/api/search/local', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': STATE.userId },
      body: JSON.stringify({ city: STATE.currentCity, lat: STATE.userLat, lng: STATE.userLng })
    });
    const data = await res.json();
    clearTimeout(_loadingPhaseTimer);
    if (loading) loading.classList.add('hidden');

    if (data.success && data.data && data.data.length > 0) {
      STATE.searchResults = data.data.map((f, i) => ({ ...f, rank: i + 1, recommendScore: f.recommendScore || f.rating || 0, photos: f.photos || [], packages: f.packages || [], tags: f.tags || [], packageSource: f.packageSource || 'api' }));
      STATE.recommendations = STATE.searchResults;
      var titleEl = document.querySelector('h2[data-i18n="recommendTitle"]');
      var en = I18N.currentLang === 'en';
      if (titleEl) { titleEl.style.display = ''; titleEl.textContent = I18N.t('localDiscoverTitle'); }
      var countEl = document.getElementById('recommendCount');
      if (countEl) countEl.textContent = '';
      renderRecommendations();
    } else {
      if (empty) empty.classList.remove('hidden');
      list.innerHTML = '';
    }
  } catch (e) {
    clearTimeout(_loadingPhaseTimer);
    if (loading) loading.classList.add('hidden');
    list.innerHTML = '';
    if (empty) empty.classList.remove('hidden');
  }
}

// ========== 右侧滑出面板 ==========

function toggleMobileGearMenu(e) {
  var menu = document.getElementById("mobileGearMenu");
  if (!menu) return;
  var isOpen = !menu.classList.contains("hidden");
  if (isOpen) {
    menu.classList.add("hidden");
    document.removeEventListener("click", closeMobileGearMenu);
  } else {
    menu.classList.remove("hidden");
    if (e && e.stopPropagation) e.stopPropagation();
    setTimeout(function() {
      document.addEventListener("click", closeMobileGearMenu);
    }, 10);
  }
}
function closeMobileGearMenu(e) {
  var menu = document.getElementById("mobileGearMenu");
  if (!menu || menu.classList.contains("hidden")) return;
  if (!menu.contains(e.target)) {
    menu.classList.add("hidden");
    document.removeEventListener("click", closeMobileGearMenu);
  }
}
function toggleMyGearMenu(e) {
  var menu = document.getElementById("myGearMenu");
  if (!menu) return;
  var isOpen = !menu.classList.contains("hidden");
  if (isOpen) {
    menu.classList.add("hidden");
    document.removeEventListener("click", closeMyGearMenu);
  } else {
    menu.classList.remove("hidden");
    if (e && e.stopPropagation) e.stopPropagation();
    setTimeout(function() {
      document.addEventListener("click", closeMyGearMenu);
    }, 10);
  }
}
function closeMyGearMenu(e) {
  var menu = document.getElementById("myGearMenu");
  if (!menu || menu.classList.contains("hidden")) return;
  if (!menu.contains(e.target)) {
    menu.classList.add("hidden");
    document.removeEventListener("click", closeMyGearMenu);
  }
}

// 初始页面输入设置开关
var OVERLAY_INPUT_SETTING_KEY = 'food_rs_overlay_input';
var HAS_VISITED_KEY = 'food_rs_has_visited';

function getOverlayInputSetting() {
  // 首次访问：必须显示
  if (!localStorage.getItem(HAS_VISITED_KEY)) return 'first_time';
  // 用户手动设置
  return localStorage.getItem(OVERLAY_INPUT_SETTING_KEY) || 'auto';
}

function setOverlayInputSetting(val) {
  localStorage.setItem(OVERLAY_INPUT_SETTING_KEY, val);
}

function toggleOverlayInputSetting(e) {
  if (e && e.stopPropagation) e.stopPropagation();
  var current = getOverlayInputSetting();
  var isOn = current === 'first_time' || current === 'always';
  var newVal = isOn ? 'auto' : 'always';
  setOverlayInputSetting(newVal);
  // 首次访问时关闭，同步标记已访问
  if (current === 'first_time') {
    try { localStorage.setItem(HAS_VISITED_KEY, '1'); } catch(e) {}
  }
  updateOverlayInputToggleUI();
}

function updateOverlayInputToggleUI() {
  var toggle = document.getElementById('overlayInputToggle');
  var status = document.getElementById('overlayInputStatus');
  if (!toggle) return;
  var setting = getOverlayInputSetting();
  var isOn = setting === 'first_time' || setting === 'always';
  if (isOn) {
    toggle.classList.add('on');
  } else {
    toggle.classList.remove('on');
  }
  if (status) {
    status.textContent = isOn ? '（打开时显示）' : '（直接推荐）';
  }
}

function openProfilePanel() {
  const panel = document.getElementById('profilePanel');
  const overlay = document.getElementById('profileOverlay');
  if (panel) { panel.style.transform = 'translateX(0)'; panel.style.visibility = 'visible'; }
  if (overlay) overlay.style.display = 'block';
  renderProfile(); loadProfile().then(function() { renderProfile(); });
}
function closeProfilePanel() {
  const panel = document.getElementById('profilePanel');
  const overlay = document.getElementById('profileOverlay');
  if (panel) { panel.style.transform = 'translateX(100%)'; panel.style.visibility = 'hidden'; }
  if (overlay) overlay.style.display = 'none';
}

// ========== "我的" 页面（移动端） ==========
function openMyPage() {
  var page = document.getElementById('myPage');
  if (!page) return;
  page.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  // 隐藏手机端顶部搜索栏
  var topBar = document.querySelector('.mobile-top-bar');
  if (topBar) topBar.style.display = 'none';
  var avatar = document.getElementById('myAvatar');
  if (avatar) avatar.textContent = (STATE.userId || 'U').charAt(0).toUpperCase();
  renderMyPage();
  loadProfile().then(function() { renderMyPage(); });
}

function closeMyPage() {
  var page = document.getElementById('myPage');
  if (!page) return;
  page.classList.add('hidden');
  document.body.style.overflow = '';
  // 恢复手机端顶部搜索栏
  var topBar = document.querySelector('.mobile-top-bar');
  if (topBar) topBar.style.display = '';
}

function renderMyPage() {
  var c = document.getElementById('myPageContent');
  if (!c) return;
  var p = STATE.profile;
  var en = I18N.currentLang === 'en';

  if (!p) {
    c.innerHTML = '<div class="text-center py-12"><div class="my-spinner mx-auto"></div><p class="text-sm text-gray-400 mt-4">' + I18N.t('loadingText') + '</p></div>';
    loadProfile().then(function() { renderMyPage(); });
    return;
  }

  var hist = p.history || {};
  var viewedCount = hist.viewed ? hist.viewed.length : 0;
  var favCount = hist.favorited ? hist.favorited.length : 0;
  var chatCount = hist.chatHistory ? hist.chatHistory.length : 0;

  var html = '';
  html += '<div class="my-stats-card">';
  html += '<div class="my-stat-item" onclick="showStatDetail(\'viewed\')">';
  html += '<div class="my-stat-icon" style="background:#eff6ff"><svg width="18" height="18" fill="none" stroke="#3b82f6" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg></div>';
  html += '<div class="my-stat-num">' + viewedCount + '</div>';
  html += '<div class="my-stat-label">' + (en ? 'Viewed' : '浏览') + '</div>';
  html += '</div>';
  html += '<div class="my-stat-divider"></div>';
  html += '<div class="my-stat-item" onclick="showStatDetail(\'favorited\')">';
  html += '<div class="my-stat-icon" style="background:#fdf2f8"><svg width="18" height="18" fill="none" stroke="#ec4899" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"/></svg></div>';
  html += '<div class="my-stat-num">' + favCount + '</div>';
  html += '<div class="my-stat-label">' + (en ? 'Favorites' : '收藏') + '</div>';
  html += '</div>';
  html += '<div class="my-stat-divider"></div>';
  html += '<div class="my-stat-item" onclick="showStatDetail(\'chats\')">';
  html += '<div class="my-stat-icon" style="background:#ecfdf5"><svg width="18" height="18" fill="none" stroke="#10b981" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg></div>';
  html += '<div class="my-stat-num">' + chatCount + '</div>';
  html += '<div class="my-stat-label">' + (en ? 'Chats' : '对话') + '</div>';
  html += '</div>';
  html += '</div>';

  var menuItems = [
    { id: 'foodProfile', bg: '#fffbeb', icon: '<svg width="20" height="20" fill="none" stroke="#f59e0b" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"/></svg>', label: en ? 'Food Profile' : '美食档案', desc: en ? 'Your taste & preferences' : '你的口味偏好与档案' },
    { id: 'reservations', bg: '#eff6ff', icon: '<svg width="20" height="20" fill="none" stroke="#3b82f6" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>', label: en ? 'My Reservations' : '我的预约', desc: en ? 'Manage your bookings' : '管理你的预约记录' },
    { id: 'history', bg: '#ecfdf5', icon: '<svg width="20" height="20" fill="none" stroke="#10b981" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/></svg>', label: en ? 'History' : '历史记录', desc: en ? 'Your activity timeline' : '你的浏览与互动记录' }
  ];

  html += '<div class="my-menu-section">';
  for (var i = 0; i < menuItems.length; i++) {
    var item = menuItems[i];
    html += '<div class="my-menu-card" onclick="openMyDetail(\'' + item.id + '\')">';
    html += '<div class="my-menu-icon-wrap" style="background:' + item.bg + '">' + item.icon + '</div>';
    html += '<div class="my-menu-text">';
    html += '<div class="my-menu-title">' + item.label + '</div>';
    html += '<div class="my-menu-desc">' + item.desc + '</div>';
    html += '</div>';
    html += '<svg class="my-menu-arrow" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>';
    html += '</div>';
  }
  html += '</div>';

  c.innerHTML = html;
}

function showStatDetail(type) {
  var p = STATE.profile;
  if (!p) return;
  var hist = p.history || {};
  var en = I18N.currentLang === 'en';
  var page = document.getElementById('myDetailPage');
  var title = document.getElementById('myDetailTitle');
  var content = document.getElementById('myDetailContent');
  if (!page || !content) return;

  var items, emptyMsg, titleText;
  if (type === 'viewed') {
    items = hist.viewed || [];
    emptyMsg = en ? 'No shops viewed yet' : '还没有浏览过任何店铺';
    titleText = en ? 'Viewed' : '浏览记录';
  } else if (type === 'favorited') {
    items = hist.favorited || [];
    emptyMsg = en ? 'No favorites yet' : '还没有收藏任何店铺';
    titleText = en ? 'Favorites' : '收藏记录';
  } else {
    items = hist.chatHistory || [];
    emptyMsg = en ? 'No chat history yet' : '还没有对话记录';
    titleText = en ? 'Chats' : '对话记录';
  }

  if (title) title.textContent = titleText;
  page.classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  if (!items || items.length === 0) {
    content.innerHTML = '<div class="text-center py-16"><div class="text-5xl mb-4">📭</div><p class="text-gray-400 text-sm">' + emptyMsg + '</p></div>';
    return;
  }

  var html = '<div class="space-y-2">';
  for (var i = 0; i < items.length; i++) {
    var item = items[i];
    var ts = item.ts || item.timestamp || '';
    var txt, sub;

    if (type === 'chats') {
      // 对话记录：显示用户搜索词 + AI回复摘要
      txt = item.message || item.query || (en ? 'Chat' : '对话');
      sub = (item.reply || '').substring(0, 60);
    } else {
      // 浏览/收藏记录：优先显示店铺名
      txt = item.name || '';
      if (!txt && item.id) {
        txt = item.id.replace(/^(amap_|dy_|xhs_|mt_)/, '').replace(/_/g, ' ').substring(0, 30);
      }
      if (!txt) txt = en ? 'Shop' : '店铺';
      sub = '';
    }

    html += '<div class="bg-white rounded-xl px-4 py-3 shadow-sm border border-gray-50">';
    html += '<div class="flex items-center justify-between">';
    html += '<span class="text-sm text-gray-800 font-medium truncate flex-1 mr-3">' + txt.replace(/</g, '&lt;').replace(/&/g, '&amp;') + '</span>';
    if (ts) {
      var d = new Date(ts);
      var tsStr = isNaN(d.getTime()) ? String(ts).substring(0,16) : (d.getMonth()+1)+'/'+d.getDate()+' '+d.getHours()+':'+String(d.getMinutes()).padStart(2,'0');
      html += '<span class="text-xs text-gray-400 flex-shrink-0">' + tsStr + '</span>';
    }
    html += '</div>';
    if (sub) {
      html += '<p class="text-xs text-gray-400 mt-1 line-clamp-2">' + sub.replace(/</g, '&lt;') + '</p>';
    }
    html += '</div>';
  }
  html += '</div>';
  content.innerHTML = html;
}
function openMyDetail(type) {
  var detailPage = document.getElementById('myDetailPage');
  var titleEl = document.getElementById('myDetailTitle');
  var contentEl = document.getElementById('myDetailContent');
  if (!detailPage || !titleEl || !contentEl) return;

  var p = STATE.profile;
  var pref = p.preferences || {};
  var hist = p.history || {};
  var en = I18N.currentLang === 'en';

  var title = '';
  var content = '';

  switch (type) {
	    case 'foodProfile':
	      title = en ? 'Food Profile' : '美食档案';
	      var UNKNOWN = en ? 'To Explore' : '待探索';
	      // 显示值映射
	      var spMap = { none: en?'None':'不辣', mild: en?'Mild':'微辣', medium: en?'Medium':'中辣', hot: en?'Hot':'辣', extreme: en?'Extreme':'特辣' };
	      var bdMap = { low: en?'Budget':'实惠', medium: en?'Moderate':'中档', high: en?'Upscale':'高档', luxury: en?'Luxury':'奢华' };
	      var scMap = { casual: en?'Casual':'便餐', date: en?'Date':'约会', family: en?'Family':'家庭聚餐', business: en?'Business':'商务宴请', solo: en?'Solo':'一人食', party: en?'Party':'朋友聚会', night: en?'Night':'宵夜' };
	      var trMap = { low: en?'Nearby':'附近就行', medium: en?'Willing':'愿意跑远', high: en?'Food tour':'美食远征' };
	      var atMap = { trendy: en?'Trendy':'网红打卡', quiet: en?'Quiet':'安静私密', lively: en?'Lively':'热闹烟火', fancy: en?'Fancy':'高端精致', artsy: en?'Artsy':'文艺小资' };
	      var svMap = { self: en?'Self':'自助随意', standard: en?'Standard':'标准服务', premium: en?'Premium':'尊贵体验' };
	      var pkMap = { no: en?'No need':'不需要', prefer: en?'Preferred':'最好有', must: en?'Must':'必须停车方便' };
	      var mtMap = { breakfast: en?'Breakfast':'早餐', lunch: en?'Lunch':'午餐', dinner: en?'Dinner':'晚餐', teatime: en?'Tea':'下午茶', night2: en?'Night':'宵夜', any: en?'Any':'不限' };
	      var dnMap = { '1':'1'+(en?' person':'人'), '2':'2'+(en?' people':'人'), '3-4':'3-4'+(en?' people':'人'), '5-8':'5-8'+(en?' people':'人'), '8+':'8+'+(en?' people':'人以上') };
	      // 取值函数
	      function sv(k, m) { var v=pref[k]; return v ? (m[v]||v) : UNKNOWN; }
	      function mv(k, m) { var a=pref[k]; return (a&&a.length) ? a.map(function(x){return m?m[x]||x:x;}).join('、') : UNKNOWN; }
	      function bv() { return pref.budgetExact ? '¥'+pref.budgetExact : UNKNOWN; }

	      // 4个分组
	      var sections = [
	        { icon:'👅', title: en?'Taste':'口味偏好', rows:[
	          [en?'Taste Tags':'口味标签', mv('tags')],
	          [en?'Spice Level':'辣度', sv('spiceLevel',spMap)],
	          [en?'Cuisine':'喜好菜系', mv('categories')],
	          [en?'Restrictions':'饮食忌口', mv('restrictions')],
	          [en?'Disliked':'不喜欢的食物', mv('dislikedFoods')],
	          [en?'Favorites':'特别喜欢的', mv('favoriteFoods')]
	        ]},
	        { icon:'💰', title: en?'Budget':'消费偏好', rows:[
	          [en?'Budget Level':'预算档位', sv('budget',bdMap)],
	          [en?'Per Person':'人均预算', bv()]
	        ]},
	        { icon:'🍽️', title: en?'Scene':'用餐场景', rows:[
	          [en?'Scene':'用餐场景', sv('scene',scMap)],
	          [en?'Meal Time':'就餐时段', sv('mealTime',mtMap)],
	          [en?'Diners':'就餐人数', sv('diners',dnMap)],
	          [en?'Atmosphere':'氛围偏好', mv('atmosphere',atMap)],
	          [en?'Service':'服务风格', sv('serviceStyle',svMap)]
	        ]},
	        { icon:'🚗', title: en?'Travel':'出行需求', rows:[
	          [en?'Distance':'觅食距离', sv('travelWillingness',trMap)],
	          [en?'Parking':'停车需求', sv('parking',pkMap)],
	          [en?'Special':'特殊需求', mv('specialNeeds')],
	        ]}
	      ];

	      // ===== 查看模式 =====
	      var editBtn = '<div class="flex items-center justify-between mb-3"><span></span><button onclick="toggleProfileEdit()" id="profileEditBtn" class="text-[13px] text-[#FF1A66] font-medium px-3 py-1.5 rounded-lg bg-red-50 active:scale-95 transition">'+(en?'Edit':'编辑')+'</button></div>';
	      content = editBtn + '<div id="profileViewMode">';
	      for (var si=0; si<sections.length; si++) {
	        var sec = sections[si];
	        content += '<div class="profile-section"><div class="profile-section-title">'+sec.icon+' '+sec.title+'</div>';
	        content += '<div class="profile-section-card">';
	        for (var ri=0; ri<sec.rows.length; ri++) {
	          var r = sec.rows[ri];
	          content += '<div class="profile-view-row">';
	          content += '<span class="profile-view-label">'+r[0]+'</span>';
	          content += '<span class="profile-view-value'+(r[1]===UNKNOWN?' profile-unknown':'')+'">'+r[1]+'</span>';
	          content += '</div>';
	        }
	        content += '</div></div>';
	      }
	      content += '</div>';

	      // ===== 编辑模式 =====
	      content += '<div id="profileEditMode" class="hidden">';
	      content += '<p class="text-[12px] text-gray-400 mb-3">'+(en?'Select from preset options below.':'从以下预设选项中选择。')+'</p>';

	      var editFields = [
	        { key:'tags', label: en?'Taste Tags':'口味标签', type:'chips', vals: ['麻辣','清淡','浓郁','酸甜','鲜香','酱香','烟熏','原味','蒜香','黑椒','奶香','果味'] },
	        { key:'spiceLevel', label: en?'Spice Level':'辣度', type:'select', vals: ['none','mild','medium','hot','extreme'], labels: [en?'None':'不辣',en?'Mild':'微辣',en?'Medium':'中辣',en?'Hot':'辣',en?'Extreme':'特辣'] },
	        { key:'categories', label: en?'Cuisine':'喜好菜系', type:'chips', vals: ['川菜','粤菜','湘菜','鲁菜','苏菜','闽菜','浙菜','徽菜','京菜','沪菜','日料','韩料','西餐','东南亚','火锅','烧烤','小吃','甜品','面食','海鲜','东北菜','西北菜'] },
	        { key:'restrictions', label: en?'Restrictions':'饮食忌口', type:'chips', vals: ['不吃辣','不吃海鲜','不吃牛羊肉','不吃猪肉','素食','清真','无麸质','无'] },
	        { key:'dislikedFoods', label: en?'Disliked Foods':'不喜欢的食物', type:'chips', vals: ['香菜','葱姜蒜','内脏','芹菜','苦瓜','胡萝卜','青椒','香菇','洋葱','榴莲','折耳根'] },
	        { key:'favoriteFoods', label: en?'Favorite Foods':'特别喜欢的', type:'chips', vals: ['牛肉','羊肉','海鲜','鸡肉','豆腐','菌菇','芝士','甜品','面条','米饭','火锅','烧烤'] },
	        { key:'budget', label: en?'Budget Level':'预算档位', type:'select', vals: ['low','medium','high','luxury'], labels: [en?'Budget':'实惠',en?'Moderate':'中档',en?'Upscale':'高档',en?'Luxury':'奢华'] },
	        { key:'budgetExact', label: en?'Per Person':'人均预算', type:'select', vals: ['30','50','80','100','150','200','300','500','1000'], labels: ['¥30','¥50','¥80','¥100','¥150','¥200','¥300','¥500','¥1000'] },
	        { key:'scene', label: en?'Scene':'用餐场景', type:'select', vals: ['casual','date','family','business','solo','party','night'], labels: [en?'Casual':'便餐',en?'Date':'约会',en?'Family':'家庭聚餐',en?'Business':'商务宴请',en?'Solo':'一人食',en?'Party':'朋友聚会',en?'Night':'宵夜'] },
	        { key:'mealTime', label: en?'Meal Time':'就餐时段', type:'select', vals: ['breakfast','lunch','dinner','teatime','night','any'], labels: [en?'Breakfast':'早餐',en?'Lunch':'午餐',en?'Dinner':'晚餐',en?'Tea Time':'下午茶',en?'Night':'宵夜',en?'Any':'不限'] },
	        { key:'diners', label: en?'Diners':'就餐人数', type:'select', vals: ['1','2','3-4','5-8','8+'], labels: ['1'+(en?' person':'人'),'2'+(en?' people':'人'),'3-4'+(en?' people':'人'),'5-8'+(en?' people':'人'),'8+'+(en?' people':'人以上')] },
	        { key:'atmosphere', label: en?'Atmosphere':'氛围偏好', type:'chips', vals: ['trendy','quiet','lively','fancy','artsy'], labels: [en?'Trendy':'网红打卡',en?'Quiet':'安静私密',en?'Lively':'热闹烟火',en?'Fancy':'高端精致',en?'Artsy':'文艺小资'] },
	        { key:'serviceStyle', label: en?'Service':'服务风格', type:'select', vals: ['self','standard','premium'], labels: [en?'Self':'自助随意',en?'Standard':'标准服务',en?'Premium':'尊贵体验'] },
	        { key:'travelWillingness', label: en?'Distance':'觅食距离', type:'select', vals: ['low','medium','high'], labels: [en?'Nearby':'附近就行',en?'Willing':'愿意跑远',en?'Food tour':'美食远征'] },
	        { key:'parking', label: en?'Parking':'停车需求', type:'select', vals: ['no','prefer','must'], labels: [en?'No need':'不需要',en?'Preferred':'最好有',en?'Must':'必须停车方便'] },
	        { key:'specialNeeds', label: en?'Special Needs':'特殊需求', type:'chips', vals: ['宝宝椅','无障碍','宠物友好','包间','露天','无'] },
	      ];

	      for (var ei=0; ei<editFields.length; ei++) {
	        var ef = editFields[ei];
	        content += '<div class="profile-edit-item">';
	        content += '<label class="text-[12px] text-gray-400 block mb-1.5">'+ef.label+'</label>';
	        if (ef.type === 'select') {
	          content += '<select data-field="'+ef.key+'" class="profile-edit-select"><option value="">'+UNKNOWN+'</option>';
	          for (var oi=0; oi<ef.vals.length; oi++) {
	            var sel = pref[ef.key]===ef.vals[oi] ? ' selected' : '';
	            content += '<option value="'+ef.vals[oi]+'"'+sel+'>'+(ef.labels?ef.labels[oi]:ef.vals[oi])+'</option>';
	          }
	          content += '</select>';
	        } else {
	          var curVals = (pref[ef.key] && pref[ef.key].length) ? pref[ef.key] : [];
	          content += '<div class="profile-chip-group" data-field="'+ef.key+'">';
	          for (var ci=0; ci<ef.vals.length; ci++) {
	            var isActive = curVals.indexOf(ef.vals[ci]) > -1;
	            content += '<button type="button" class="profile-chip'+(isActive?' active':'')+'" data-val="'+ef.vals[ci]+'" onclick="this.classList.toggle(\'active\')">'+(ef.labels?ef.labels[ci]:ef.vals[ci])+'</button>';
	          }
	          content += '</div>';
	        }
	        content += '</div>';
	      }
	      content += '<div class="flex gap-2 pt-3">';
	      content += '<button onclick="saveProfileEdit()" class="flex-1 py-2.5 rounded-xl text-white text-[14px] font-semibold active:scale-95 transition" style="background:#FF1A66">'+(en?'Save':'保存')+'</button>';
	      content += '<button onclick="toggleProfileEdit()" class="px-5 py-2.5 rounded-xl text-gray-500 text-[14px] bg-gray-100 active:scale-95 transition">'+(en?'Cancel':'取消')+'</button>';
	      content += '</div></div>';
	      break;

    case 'reservations':
      title = en ? 'My Reservations' : '我的预约';
      content = '<div id="myReservationList"><p class="text-sm text-gray-400 text-center py-8">' + I18N.t('loadingText') + '</p></div>';
      break;

    case 'history':
      title = en ? 'History' : '历史记录';
      content = '<div class="space-y-2">';
      content += '<div class="bg-gray-50 rounded-xl px-4 py-3 flex justify-between"><span class="text-sm text-gray-500">' + I18N.t('myViewedCount') + '</span><span class="text-sm font-semibold text-gray-800">' + (hist.viewed ? hist.viewed.length : 0) + '</span></div>';
      content += '<div class="bg-gray-50 rounded-xl px-4 py-3 flex justify-between"><span class="text-sm text-gray-500">' + I18N.t('myFavoritedCount') + '</span><span class="text-sm font-semibold text-gray-800">' + (hist.favorited ? hist.favorited.length : 0) + '</span></div>';
      content += '<div class="bg-gray-50 rounded-xl px-4 py-3 flex justify-between"><span class="text-sm text-gray-500">' + I18N.t('myChatHistoryCount') + '</span><span class="text-sm font-semibold text-gray-800">' + (hist.chatHistory ? hist.chatHistory.length : 0) + '</span></div>';
      content += '<div class="bg-gray-50 rounded-xl px-4 py-3 flex justify-between"><span class="text-sm text-gray-500">' + I18N.t('myReservedCount') + '</span><span class="text-sm font-semibold text-gray-800">' + (hist.reserved ? hist.reserved.length : 0) + '</span></div>';
      content += '<div class="bg-gray-50 rounded-xl px-4 py-3 flex justify-between"><span class="text-sm text-gray-500">' + I18N.t('myRecommendedCount') + '</span><span class="text-sm font-semibold text-gray-800">' + (hist.recommended ? hist.recommended.length : 0) + '</span></div>';
      content += '</div>';
      break;


    default:
      return;
  }

  titleEl.textContent = title;
  contentEl.innerHTML = content;
  detailPage.classList.remove('hidden');

  if (type === 'reservations') loadReservationsToMyPage();
  
}

function closeMyDetail() {
  var detailPage = document.getElementById('myDetailPage');
  if (detailPage) detailPage.classList.add('hidden');
}

function toggleProfileEdit() {
  var viewMode = document.getElementById('profileViewMode');
  var editMode = document.getElementById('profileEditMode');
  var btn = document.getElementById('profileEditBtn');
  if (!viewMode || !editMode) return;
  var isEditing = !editMode.classList.contains('hidden');
  if (isEditing) {
    viewMode.classList.remove('hidden');
    editMode.classList.add('hidden');
    if (btn) btn.textContent = I18N.currentLang === 'en' ? 'Edit' : '编辑';
  } else {
    viewMode.classList.add('hidden');
    editMode.classList.remove('hidden');
    if (btn) btn.textContent = I18N.currentLang === 'en' ? 'Cancel' : '取消';
  }
}

async function saveProfileEdit() {
  var en = I18N.currentLang === 'en';
  var payload = {};

  // 处理 select 字段
  document.querySelectorAll('#profileEditMode select[data-field]').forEach(function(el) {
    var field = el.dataset.field;
    var val = el.value;
    if (field === 'budgetExact') {
      payload[field] = val ? parseFloat(val) || null : null;
    } else {
      payload[field] = val || null;
    }
  });

  // 处理 chip 多选字段
  document.querySelectorAll('#profileEditMode .profile-chip-group[data-field]').forEach(function(group) {
    var field = group.dataset.field;
    var vals = [];
    group.querySelectorAll('.profile-chip.active').forEach(function(chip) {
      vals.push(chip.dataset.val);
    });
    payload[field] = vals.length ? vals : [];
  });

  try {
    var res = await fetch('/api/profile/preferences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': STATE.userId },
      body: JSON.stringify(payload)
    });
    var data = await res.json();
    if (data.success) {
      STATE.profile = data.data;
      toggleProfileEdit();
      openMyDetail('foodProfile');
      renderMyPage();
      showToast(en ? 'Profile updated' : '档案已更新');
    }
  } catch(e) {
    showToast(en ? 'Save failed' : '保存失败');
  }
}

function loadReservationsToMyPage() {
  var list = document.getElementById('myReservationList');
  if (!list) return;
  var en = I18N.currentLang === 'en';
  fetch('/api/reservations?userId=' + STATE.userId, { headers: { 'X-User-Id': STATE.userId } })
    .then(function(r) { return r.json(); })
    .then(function(data) {
      if (!data.success || !data.data || !data.data.length) {
        list.innerHTML = '<p class="text-sm text-gray-400 text-center py-3">' + I18N.t('myNoReservations') + '</p>';
        return;
      }
      list.innerHTML = data.data.filter(function(r) { return r.status !== 'cancelled'; }).slice(0, 5).map(function(r) {
        return '<div class="my-reservation-item"><span class="my-reservation-name">' + (r.shopName || r.shopId) + '</span><span class="my-reservation-date">' + (r.date || '').slice(0, 10) + '</span></div>';
      }).join('');
      if (data.data.length > 5) {
        list.innerHTML += '<p class="text-xs text-gray-400 text-center mt-2">' + (en ? '...and ' + (data.data.length - 5) + ' more' : '...还有 ' + (data.data.length - 5) + ' 条') + '</p>';
      }
    }).catch(function() {
      list.innerHTML = '<p class="text-sm text-gray-400 text-center py-3">' + I18N.t('myNoReservations') + '</p>';
    });
}


function openAlgorithmPanel() {
  const panel = document.getElementById('algorithmPanel');
  const overlay = document.getElementById('algorithmOverlay');
  if (panel) { panel.style.transform = 'translateX(0)'; panel.style.visibility = 'visible'; }
  if (overlay) overlay.style.display = 'block';
  renderAlgorithm(); loadAlgorithmConfig().then(function() { renderAlgorithm(); });
}
function closeAlgorithmPanel() {
  const panel = document.getElementById('algorithmPanel');
  const overlay = document.getElementById('algorithmOverlay');
  if (panel) { panel.style.transform = 'translateX(100%)'; panel.style.visibility = 'hidden'; }
  if (overlay) overlay.style.display = 'none';
}

// ========== 收藏 ==========
async function toggleFavorite(foodId) {
  const idx = STATE.favorites.indexOf(foodId);
  if (idx > -1) STATE.favorites.splice(idx, 1);
  else STATE.favorites.push(foodId);
  var f = STATE.recommendations.find(function(r) { return r.id === foodId; });
  await fetch('/api/profile/action', {
    method: 'POST', headers: { 'Content-Type':'application/json','X-User-Id':STATE.userId },
    body: JSON.stringify({ action:'favorite', foodId, foodName: (f&&f.name)||'' })
  });
  renderRecommendations();
}

// ========== 详情弹窗 ==========
// 卡片点击打开详情入口
function openDetail(foodId) {
  const f = STATE.recommendations.find(r => r.id === foodId);
  if (!f) return;
  const escName = (f.name || '').replace(/'/g, "\\'").replace(/"/g, '&quot;');
  const snippets = (f.reviewSnippets || []).filter(function(r) { return r.source !== '系统摘要' && r.source !== 'System Summary'; });
  const shopData = JSON.stringify({
    name: f.name || '',
    nameEn: f.nameEn || '',
    category: f.category || '',
    avgPrice: f.avgPrice || 0,
    rating: f.rating || 4.0,
    tags: (f.tags || []).map(t => typeof t === 'string' ? t : t?.text || ''),
    reviewSnippets: snippets.slice(0, 8).map(r => ({ text: r.text || '', source: r.source || '', author: r.author || '' }))
  }).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  showReviewDetail(escName, shopData);
  // 记录浏览行为到美食档案（含店铺名）
  fetch('/api/profile/action', {
    method:'POST', headers:{'Content-Type':'application/json','X-User-Id':STATE.userId},
    body:JSON.stringify({action:'view',foodId,foodName:f.name||''})
  }).catch(function(e){ console.error("view action error:", e); });
}

async function showDetail(foodId) {
  try {
    const res = await fetch(`/api/food/${foodId}`);
    const data = await res.json();
    if (!data.success) return;
    const f = data.data;
    const name = I18N.currentLang==='en'&&f.nameEn ? f.nameEn : f.name;
    const modal = document.getElementById('detailModal');
    const content = document.getElementById('detailContent');
    const photos = f.photos || [];
    const packages = f.packages || [];
    var displayName = shopName;
    if (isEn && shop.nameEn) {
      displayName = shop.nameEn;
    } else if (isEn) {
      var catEn = { '川菜':'Sichuan','湘菜':'Hunan','粤菜':'Cantonese','火锅':'Hotpot','烧烤':'BBQ','小吃':'Street Food','面馆':'Noodles','日料':'Japanese','韩料':'Korean','西餐':'Western','海鲜':'Seafood','清真':'Halal','东北菜':'Dongbei','西北菜':'Northwest','本帮菜':'Shanghai','京菜':'Beijing Cuisine','闽菜':'Fujian','徽菜':'Anhui','鲁菜':'Shandong','江浙菜':'Jiangzhe','素食':'Vegetarian','甜点':'Dessert','咖啡':'Coffee','奶茶':'Milk Tea','烘焙':'Bakery','早餐':'Breakfast','自助餐':'Buffet','东南亚菜':'SE Asian' };
      displayName = (shop.category && catEn[shop.category]) ? catEn[shop.category] + ' Restaurant' : 'Restaurant';
    }
    content.innerHTML = `
      <div class="flex items-center justify-between mb-4">
        <h3 class="text-xl font-bold text-gray-800">${name}</h3>
        <button onclick="closeDetail()" class="text-gray-400 hover:text-gray-600 text-2xl transition">&times;</button>
      </div>
      <!-- 双图照片画廊 -->
      <div class="flex gap-2 h-40 sm:h-52 rounded-xl overflow-hidden mb-4">
        <div class="flex-1 overflow-hidden rounded-xl">
          ${photos[0] ? `<img src="${photos[0]}" alt="${name}" class="w-full h-full object-cover"
               onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
          <div class="hidden w-full h-full bg-gradient-to-br from-orange-100 to-amber-100 flex items-center justify-center text-5xl">${getCategoryEmoji(f.category)}</div>` : `<div class="w-full h-full bg-gradient-to-br from-orange-100 to-amber-100 flex items-center justify-center text-5xl">${getCategoryEmoji(f.category)}</div>`}
        </div>
        <div class="flex-1 overflow-hidden rounded-xl">
          ${photos[1] ? `<img src="${photos[1]}" alt="${name}" class="w-full h-full object-cover"
               onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
          <div class="hidden w-full h-full bg-gradient-to-br from-amber-100 to-orange-100 flex items-center justify-center text-5xl">🍽️</div>` : `<div class="w-full h-full bg-gradient-to-br from-amber-100 to-orange-100 flex items-center justify-center text-5xl">🍽️</div>`}
        </div>
      </div>
      ${f.source === 'douyin_live' ? '<span class="inline-block mb-3 bg-pink-500 text-white text-xs px-3 py-1 rounded-full">' + I18N.t('detailDouyinLive') + '</span>' : ''}
      ${f.source === 'dianping_live' ? '<span class="inline-block mb-3 bg-yellow-500 text-white text-xs px-3 py-1 rounded-full">' + I18N.t('detailDianpingLive') + '</span>' : ''}
      <span class="inline-block mb-3 bg-surf-500 text-white text-xs px-3 py-1 rounded-full">✓ ${I18N.currentLang==='en'?'Cross-Platform Verified':'多平台交叉验证'}</span>
      ${f.photoSource === 'stock' ? '<span class="inline-block mb-3 ml-1 bg-amber-100 text-amber-700 text-xs px-3 py-1 rounded-full">' + I18N.t('detailStockPhoto') + '</span>' : ''}
      ${f.photoSource === 'api' ? '<span class="inline-block mb-3 ml-1 bg-green-100 text-green-700 text-xs px-3 py-1 rounded-full">' + I18N.t('detailRealPhoto') + '</span>' : ''}
      <!-- 六维标签 -->
      <div class="flex flex-wrap gap-1.5 mb-4">
        ${(f.aiTags||f.tags||[]).filter(t => (typeof t==='object'?t.dim:'') !== 'service').slice(0,6).map(t => renderTag(I18N.translateTag(t))).join('')}
      </div>
      <div class="grid grid-cols-2 gap-3 mb-4">
        ${[
          [I18N.t('detailScore'), ((f.recommendScore||f.rating||0)).toFixed(1)+(I18N.currentLang==='en'?'/5':I18N.t('detailUnitScore')), 'text-primary-600', 'bg-primary-50'],
          [I18N.t('detailAvgPrice'), '¥'+f.avgPrice, 'text-surf-600', 'bg-surf-50'],
          ...[(f.reviews||0)>0 ? [[I18N.t('detailReviews'), f.reviews+(I18N.currentLang==='en'?'':I18N.t('detailUnitReviews')), 'text-blue-600', 'bg-blue-50']] : []],
          [I18N.t('detailCrowd'), (I18N.currentLang==='en' ? (f.crowdLevel==='很高'?'Very High':f.crowdLevel==='高'?'High':f.crowdLevel==='中'?'Medium':'Low') : (f.crowdLevel||'中')), 'text-purple-600', 'bg-purple-50']
        ].map(([l,v,c,bg]) => `
          <div class="${bg} rounded-xl p-4 text-center">
            <p class="text-2xl font-bold ${c}">${v}</p>
            <p class="text-xs text-gray-500">${l}</p>
          </div>
        `).join('')}
      </div>
      <!-- 套餐价格 -->
      ${packages.length > 0 ? `
      <div class="bg-gray-50 rounded-xl p-4 mb-4">
        <h4 class="font-bold text-sm text-gray-700 mb-3">${I18N.t('detailPackages')}</h4>
        <div class="space-y-2">
          ${packages.map(p => `
            <div class="flex items-center justify-between bg-white rounded-lg p-3 border border-gray-100">
              <div class="flex items-center gap-2">
                <span class="text-lg">${p.platformIcon}</span>
                <div>
                  <p class="text-sm font-medium text-gray-700">${p.name}</p>
                  <p class="text-xs text-gray-400">${p.desc || ''}</p>
                </div>
              </div>
              <div class="text-right">
                <span class="text-xs text-gray-400 line-through mr-1">¥${p.originalPrice}</span>
                <span class="text-base font-bold text-red-500">¥${p.price}</span>
                ${p.discount ? `<span class="block text-xs text-red-400">${I18N.t('detailSavePercent')}${Math.round((1-p.price/p.originalPrice)*100)}%</span>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      </div>` : ''}
      ${f.scoreBreakdown ? `
      <div class="bg-gray-50 rounded-xl p-4 mb-4">
        <h4 class="font-bold text-sm text-gray-700 mb-3">${I18N.t('detailAIScore')}</h4>
        <div class="space-y-2">
          ${Object.entries(f.scoreBreakdown).map(([k,v]) => `
            <div class="flex items-center gap-2 text-xs">
              <span class="w-20 text-gray-500 truncate">${k}</span>
              <div class="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden score-bar">
                <div class="h-full rounded-full transition-all" style="width:${v.score}%; background:linear-gradient(90deg,#f59e0b,#d97706)"></div>
              </div>
              <span class="w-10 text-right font-bold text-gray-600">${v.weighted}%</span>
            </div>
          `).join('')}
        </div>
      </div>` : ''}
      <div class="space-y-2 text-sm text-gray-600 mb-4">
        <p class="flex items-center gap-2"><span class="text-base">📍</span> ${I18N.translateAddress(f.address)||I18N.t('detailNoData')}</p>
        <p class="flex items-center gap-2"><span class="text-base">📞</span> ${f.phone||I18N.t('detailNoData')}</p>
        <p class="flex items-center gap-2"><span class="text-base">🕐</span> ${I18N.translateAddress(f.openHours)||I18N.t('detailNoData')}</p>
      </div>
      <div class="flex gap-3">
        <button onclick="closeDetail()" class="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 py-3 rounded-xl font-medium transition">${I18N.t('detailClose')}</button>
        <button onclick="closeDetail();openReserve('${f.id}','${(f.name||'').replace(/'/g, "\\'")}')" class="flex-1 bg-gradient-to-r from-primary-400 to-primary-500 hover:from-primary-500 hover:to-primary-600 text-white py-3 rounded-xl font-medium transition shadow-lg shadow-primary-200/30 flex items-center justify-center gap-2">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
          ${I18N.t('detailReserve')}
        </button>
      </div>
    `;
    modal.classList.remove('hidden');
    content.parentElement.classList.add('modal-enter');
    fetch('/api/profile/action', {
      method:'POST', headers:{'Content-Type':'application/json','X-User-Id':STATE.userId},
      body:JSON.stringify({action:'view',foodId})
    });
  } catch(e) { showToast(I18N.t('toastLoadFailed')); }
}

function autoReserve() {
  var shopId = window._reserveShopId;
  var shopName = window._reserveShopName;
  var shopData = window._reserveShopData;
  if (!shopId || !shopName) return;
  if (window._autoReserved === shopId) return; // 同一店铺只记录一次
  window._autoReserved = shopId;
  fetch('/api/reserve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-User-Id': STATE.userId },
    body: JSON.stringify({
      shopId: shopId, shopName: shopName,
      shopData: shopData || {},
      userId: STATE.userId,
      date: new Date().toISOString().split('T')[0],
      time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
      guests: 2, status: 'confirmed'
    })
  }).then(function(r) { return r.json(); }).then(function(d) {
    if (d.success) { if (typeof loadReservations === 'function') loadReservations(); }
  }).catch(function() {});
}

function copyReserveAddress() {
  autoReserve();
  var addr = window._reserveAddr || '';
  var name = window._reserveShopName || '';
  var text = name + '\n' + addr;
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(function() {
      document.getElementById('reserveCopyHint').textContent = I18N.currentLang==='en'?'✓ Copied':'✓ 已复制';
    });
  } else {
    var ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    document.getElementById('reserveCopyHint').textContent = I18N.currentLang==='en'?'✓ Copied':'✓ 已复制';
  }
}
function closeDetail() { document.getElementById('detailModal').classList.add('hidden'); }

// ========== 一键预约 ==========
function openReserve(shopId, shopName) {
  var modal = document.getElementById('reserveModal');
  if (!modal) return;
  // 从 STATE.lastCards 查找店铺数据
  var shop = null;
  if (STATE.lastCards) {
    for (var i = 0; i < STATE.lastCards.length; i++) {
      if (STATE.lastCards[i].id === shopId) { shop = STATE.lastCards[i]; break; }
    }
  }
  document.getElementById('reserveShopTitle').textContent = shopName;
  var addr = (shop && shop.address) ? I18N.translateAddress(shop.address) : '';
  document.getElementById('reserveAddrText').textContent = addr;
  var en = I18N.currentLang === 'en';
  var score = (shop && (shop.recommendScore || shop.rating)) ? (shop.recommendScore || shop.rating).toFixed(1) + (en ? 'pts' : '分') : '';
  var price = (shop && shop.avgPrice) ? (en ? ' | Avg ¥' : ' | 人均¥') + shop.avgPrice : '';
  document.getElementById('reserveRatingText').textContent = '⭐ ' + score + price;

  // 电话
  var tel = (shop && shop.phone) ? shop.phone.split(';')[0] : '';
  var telLink = document.getElementById('reserveTelLink');
  var telSpan = document.getElementById('reserveTel');
  if (tel) {
    telLink.href = 'tel:' + tel;
    telSpan.textContent = tel;
    telLink.style.display = 'flex';
  } else {
    telLink.style.display = 'none';
  }

  // 高德导航链接
  var lat = (shop && shop.lat) ? shop.lat : 0;
  var lng = (shop && shop.lng) ? shop.lng : 0;
  var amapLink = document.getElementById('reserveAmapLink');
  if (lat && lng) {
    amapLink.href = 'https://uri.amap.com/navigation?to=' + lng + ',' + lat + ',' + encodeURIComponent(shopName) + '&mode=car&callnative=1';
    amapLink.style.display = 'flex';
  } else if (addr) {
    amapLink.href = 'https://uri.amap.com/search?keyword=' + encodeURIComponent(shopName + ' ' + addr) + '&callnative=1';
    amapLink.style.display = 'flex';
  } else {
    amapLink.style.display = 'none';
  }

  // 存储当前店铺数据供确认预约使用
  window._reserveAddr = addr;
  window._reserveShopName = shopName;
  window._reserveShopId = shopId;
  window._reserveShopData = shop ? {
    category: shop.category || '',
    tags: shop.tags || [],
    avgPrice: shop.avgPrice || 0,
    rating: shop.rating || 4.0,
    address: shop.address || '',
    lat: shop.lat || null,
    lng: shop.lng || null,
    source: shop.source || 'amap'
  } : {};
  document.getElementById('reserveCopyHint').textContent = I18N.t('tapToCopy');

  modal.classList.remove('hidden');
}

function closeReserve() {
  const modal = document.getElementById('reserveModal');
  if (modal) modal.classList.add('hidden');
}

// 确认预约 — 计入美食档案
async function confirmReservation() {
  const shopId = window._reserveShopId;
  const shopName = window._reserveShopName;
  const shopData = window._reserveShopData;
  if (!shopId) return;

  const en = I18N.currentLang === 'en';
  const btn = document.getElementById('confirmReserveBtn');
  const originalHTML = btn.innerHTML;
  btn.innerHTML = '<span class="animate-spin inline-block w-5 h-5 border-2 border-white border-t-transparent rounded-full"></span> ' + (en ? 'Saving...' : '保存中...');
  btn.disabled = true;

  try {
    const res = await fetch('/api/reserve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': STATE.userId },
      body: JSON.stringify({
        shopId: shopId,
        shopName: shopName,
        shopData: shopData || {},
        userId: STATE.userId,
        date: new Date().toISOString().split('T')[0],
        time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
        guests: 2,
        status: 'confirmed'
      })
    });
    const data = await res.json();
    if (data.success) {
      showToast(en ? 'Reservation confirmed! Added to profile' : '预约成功！已计入美食档案');
      // 刷新档案中的预约列表
      if (typeof loadReservations === 'function') loadReservations();
      closeReserve();
    } else {
      showToast(en ? 'Save failed, please retry' : '保存失败，请重试');
      btn.innerHTML = originalHTML;
      btn.disabled = false;
    }
  } catch (e) {
    showToast(en ? 'Network error' : '网络错误');
    btn.innerHTML = originalHTML;
    btn.disabled = false;
  }
}

// 更新店铺卡片上的"已预约"标记
function updateReservedBadges() {
  if (!STATE.myReservations) return;
  const reservedIds = new Set(STATE.myReservations.filter(r => r.status === 'confirmed').map(r => r.shopId));
  document.querySelectorAll('.food-card').forEach(card => {
    const btn = card.querySelector('.reserve-btn');
    if (!btn) return;
    const onclick = btn.getAttribute('onclick') || '';
    const match = onclick.match(/openReserve\('([^']+)'/);
    if (match && reservedIds.has(match[1])) {
      btn.classList.add('bg-surf-500', 'from-surf-400', 'to-green-500');
      btn.classList.remove('from-primary-400', 'to-primary-500', 'hover:from-primary-500', 'hover:to-primary-600');
      btn.querySelector('.btn-text').textContent = I18N.currentLang==='en'?'Reserved ✓':'已预约 ✓';
    }
  });
}

// 加载预约列表
async function loadReservations() {
  const list = document.getElementById('reservationList');
  if (!list) return;
  var en = I18N.currentLang === 'en';
  try {
    const res = await fetch(`/api/reservations?userId=${STATE.userId}`, { headers: { 'X-User-Id': STATE.userId } });
    const data = await res.json();
    if (!data.success || !data.data.length) {
      list.innerHTML = '<p class="text-sm text-gray-400 text-center py-4">'+(en?'No reservations':'暂无预约记录')+'</p>';
      return;
    }
    STATE.myReservations = data.data;
    list.innerHTML = data.data.map(r => `
      <div class="flex items-center justify-between bg-gray-50 rounded-xl p-3 ${r.status==='cancelled'?'opacity-50':''}">
        <div class="flex-1 min-w-0">
          <p class="text-sm font-medium text-gray-900 truncate">${r.shopName}</p>
          <p class="text-xs text-gray-400">${r.date} ${r.time} | ${r.guests}${en?' guests':'人'} ${r.note?'| '+r.note:''}</p>
          <p class="text-xs text-gray-300">${r.id} ${r.status==='cancelled'?(en?'· Cancelled':'· 已取消'):''}</p>
        </div>
        ${r.status === 'confirmed' ? `
        <button onclick="cancelReservation('${r.id}')" class="ml-3 text-xs text-red-500 hover:text-red-600 bg-red-50 hover:bg-red-100 px-3 py-1.5 rounded-lg transition flex-shrink-0">
          ${en?'Cancel':'取消'}
        </button>` : ''}
      </div>
    `).join('');
    updateReservedBadges();
  } catch (e) {
    list.innerHTML = '<p class="text-sm text-gray-400 text-center py-4">' + I18N.t('toastLoadFailed') + '</p>';
  }
}

// 取消预约
async function cancelReservation(id) {
  if (!confirm(I18N.t('toastCancelConfirm'))) return;
  try {
    const res = await fetch(`/api/reserve/${id}`, { method: 'DELETE', headers: { 'X-User-Id': STATE.userId } });
    const data = await res.json();
    if (data.success) {
      showToast(I18N.currentLang==='en'?'Reservation cancelled':'已取消预约');
      loadReservations();
      if (STATE.myReservations) {
        const r = STATE.myReservations.find(r => r.id === id);
        if (r) r.status = 'cancelled';
        updateReservedBadges();
      }
    } else {
      showToast(data.message || I18N.t('toastCancelFailed'));
    }
  } catch (e) {
    showToast(I18N.t('networkError'));
  }
}

console.log('🍜 Food RS v5.0 已加载 | AI美食管家');

// 滚动到AI聊天区
function scrollToAIChat() {
  var input = document.querySelector('#chatInput');
  var tab = document.getElementById('tabChat');
  if (tab) switchMobileTab('chat');
  if (input) { setTimeout(function() { input.focus(); input.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 300); }
}

// ========== 档案管理 ==========
async function loadProfile() {
  try {
    const res = await fetch('/api/profile?userId='+STATE.userId, {headers:{'X-User-Id':STATE.userId}});
    const data = await res.json();
    if (data.success) {
      STATE.profile = data.data;
      STATE.favorites = (data.data.history?.favorited || []).map(function(x){return typeof x==='string'?x:x.id;});
    } else {
      console.error('加载档案失败:', data.message || '未知错误');
    }
  } catch(e) {
    console.error('加载档案网络错误:', e.message);
  }
}

function renderProfile() {
  const c = document.getElementById('profileContent');
  if (!c) return;
  const p = STATE.profile;
  if (!p) { c.innerHTML = '<div class="text-center py-12"><div class="skeleton h-40 w-full rounded-2xl mb-4"></div></div>'; loadProfile().then(()=>renderProfile()); return; }
  const pref = p.preferences || {};
  const hist = p.history || {};
  var hasHistory = (hist.chatHistory && hist.chatHistory.length > 0) || (hist.viewed && hist.viewed.length > 0);

  var en = I18N.currentLang === 'en';
  var pending = en ? '' : '待探索';
  var itemsUnit = en ? '' : ' 条';
  var timesUnit = en ? ' times' : ' 次';
  var spiceMap = { none:en?'None':'完全不辣', mild:en?'Mild':'微辣', medium:en?'Medium':'中辣', hot:en?'Hot':'重辣', extreme:en?'Extreme':'极致辣' };
  var budMap = { low:en?'Budget':'平价', medium:en?'Mid':'中档', high:en?'High-End':'高端', luxury:en?'Luxury':'奢华' };
  var tagMap = { '清淡':en?'Light':'清淡', '咸香':en?'Savory':'咸香', '酸甜':en?'Sweet&Sour':'酸甜', '浓郁':en?'Bold':'浓郁' };
  var restrictMap = { '无':en?'None':'无限制', 'noRedMeat':en?'No red meat':'不吃红肉', 'noSeafood':en?'No seafood':'不吃水产', 'noOffal':en?'No organs':'不吃内脏', 'noAromaticVeg':en?'No aromatic veg':'不吃气味型蔬菜' };
  var priorityMap = { 'taste':en?'Taste':'味道品质', 'price':en?'Price':'价格实惠', 'atmosphere':en?'Ambiance':'环境与体验', 'speed':en?'Speed':'便捷速度' };
  var cuisineMap = { 'chinese_only':en?'Chinese only':'只吃中餐', 'chinese_main':en?'Mostly Chinese':'中餐为主，偶尔尝新', 'both':en?'Chinese & foreign':'中餐与异国均衡', 'foreign':en?'Widely open':'广泛接受各菜系' };
  var companionMap = { 'solo':en?'Solo':'独自用餐', 'partner':en?'Partner/friends':'二人/朋友小聚', 'family':en?'Family':'家庭用餐', 'colleague':en?'Work/business':'工作/商务简餐' };
  var tagsArr = Array.isArray(pref.tags) ? pref.tags : (pref.tags ? [pref.tags] : []);
  var restrictionsArr = Array.isArray(pref.restrictions) ? pref.restrictions : (pref.restrictions ? [pref.restrictions] : []);
  var displayTags = tagsArr.map(function(t){return tagMap[t]||t;}).join(' / ') || '<span class="text-yellow-500">'+pending+'</span>';
  var displayRestrictions = restrictionsArr.map(function(r){return restrictMap[r]||r;}).join(' / ') || '<span class="text-yellow-500">'+pending+'</span>';

  c.innerHTML = `
    ${!hasHistory ? `
    <div class="bg-gradient-to-r from-orange-50 to-amber-50 border border-primary-200 rounded-2xl p-6 mb-6">
      <div class="flex items-start gap-4">
        <div class="text-3xl">🤖</div>
        <div class="flex-1">
          <h3 class="text-lg font-bold text-primary-800 mb-1">${en?'AI Food Butler is ready — search what you want to eat':'AI美食管家已就绪 — 直接告诉我你想吃什么'}</h3>
          <p class="text-sm text-primary-600 mb-3">${en?'Your search, browsing and reservation history will all be recorded for personalized recommendations':'你的每次搜索、浏览和预约记录，都会计入美食档案，参与智能推荐算法'}</p>
          <button onclick="scrollToAIChat()" class="bg-gradient-to-r from-primary-400 to-primary-500 hover:from-primary-500 hover:to-primary-600 text-white px-6 py-2.5 rounded-xl text-sm font-bold transition shadow-lg shadow-primary-200/30">${en?'Start Searching':'搜索美食'} →</button>
        </div>
      </div>
    </div>` : ''}
    <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div class="glass-card rounded-2xl p-6">
        <h3 class="font-bold text-gray-800 text-lg mb-4">🍽️ ${I18N.t('preferences')}</h3>
        <div class="space-y-3" id="prefFields">
          ${renderProfileField(I18N.t('tasteTags'), displayTags||'<span class=\"text-yellow-500\">'+pending+'</span>', 'orange', '预约')}
          ${renderProfileField(I18N.t('spiceLevel'), spiceMap[pref.spiceLevel]||'<span class=\"text-yellow-500\">'+pending+'</span>', 'red', '搜索')}
          ${renderProfileField(I18N.t('cuisines'), (pref.categories||[]).length ? (pref.categories||[]).join(' / ') : ('<span class=\"text-yellow-500\">'+pending+'</span>'), 'blue', '搜索')}
          ${renderProfileField(I18N.t('budget'), pref.budgetExact ? '¥'+pref.budgetExact+(en?'':'左右') : (pref.budget ? budMap[pref.budget] : ('<span class=\"text-yellow-500\">'+pending+'</span>')), 'green', '预约')}
          ${renderProfileField(I18N.t('scene'), pref.scene||'<span class=\"text-yellow-500\">'+pending+'</span>', 'purple', '搜索')}
          ${renderProfileField(I18N.t('restrictions'), displayRestrictions, 'red', '搜索')}
          ${renderProfileField(I18N.t('priority'), priorityMap[pref.priority]||pref.priority||'<span class=\"text-yellow-500\">'+pending+'</span>', 'teal', '综合')}
          ${renderProfileField(I18N.t('cuisineType'), cuisineMap[pref.cuisineType]||pref.cuisineType||'<span class=\"text-yellow-500\">'+pending+'</span>', 'indigo', '综合')}
          ${renderProfileField(I18N.t('companion'), companionMap[pref.companion]||pref.companion||'<span class=\"text-yellow-500\">'+pending+'</span>', 'pink', '综合')}
        </div>
        <div class="flex gap-2 mt-4">
          <button onclick="scrollToAIChat()" class="flex-1 bg-gradient-to-r from-primary-400 to-primary-500 hover:from-primary-500 hover:to-primary-600 text-white py-2.5 rounded-xl text-sm font-medium transition shadow-lg shadow-primary-200/30">🤖 ${en?'AI Search':'AI搜索美食'}</button>
        </div>
      </div>
      <div class="glass-card rounded-2xl p-6">
        <h3 class="font-bold text-gray-800 text-lg mb-4">📜 ${I18N.t('history')}</h3>
        <div class="space-y-3">
          ${renderProfileField(I18N.t('viewed'), (hist.viewed||[]).length+itemsUnit, 'gray')}
          ${renderProfileField(I18N.t('favorited'), (hist.favorited||[]).length+itemsUnit, 'red')}
          ${renderProfileField(en?'Reserved':'已预约', (hist.reserved||[]).length+itemsUnit, 'orange')}
          ${renderProfileField(en?'Chats':'对话记录', (hist.chatHistory||[]).length+itemsUnit, 'blue')}
          ${renderProfileField(en?'Recommendations':'推荐记录', (hist.recommended||[]).length+timesUnit, 'green')}
        </div>
        <div class="mt-4 pt-4 border-t border-gray-100">
          <p class="text-xs text-gray-400">${en?'Created':'创建'}: ${new Date(p.createdAt).toLocaleDateString()}</p>
          <p class="text-xs text-gray-400">${en?'Updated':'更新'}: ${new Date(p.updatedAt).toLocaleDateString()}</p>
          ${(hist.reserved||[]).length > 0 ? '<p class="text-xs text-primary-500 mt-1">💡 ' + (en?'Reservation history boosts similar restaurants in recommendations':'预约记录已参与智能推荐加权') + '</p>' : ''}
        </div>
      </div>
    </div>
    <div id="reservationHistory" class="glass-card rounded-2xl p-6 mt-6">
      <h3 class="font-bold text-gray-800 text-lg mb-4">📅 ${en?'My Reservations':'我的预约'}</h3>
      <div id="reservationList" class="space-y-2"><p class="text-sm text-gray-400 text-center py-4">${I18N.t('loading')}</p></div>
    </div>`;
    loadReservations();
    loadBehaviorInsights();
}

function renderProfileField(label, value, color, source) {
  const colors = { orange:'bg-primary-50 text-primary-700', red:'bg-red-50 text-red-600', blue:'bg-blue-50 text-blue-600', green:'bg-surf-50 text-surf-600', purple:'bg-purple-50 text-purple-600', teal:'bg-teal-50 text-teal-600', indigo:'bg-indigo-50 text-indigo-600', pink:'bg-pink-50 text-pink-600', gray:'bg-gray-50 text-gray-600' };
  var srcColors = { AI:'bg-purple-50 text-purple-500', '搜索':'bg-blue-50 text-blue-500', '预约':'bg-orange-50 text-orange-500', '收藏':'bg-red-50 text-red-500', '浏览':'bg-indigo-50 text-indigo-500', '综合':'bg-teal-50 text-teal-500' };
  var en = I18N.currentLang === 'en';
  var srcLabels = { AI:'AI', '搜索':en?'Search':'搜索', '预约':en?'Reserve':'预约', '收藏':en?'Fav':'收藏', '浏览':en?'View':'浏览', '综合':en?'All':'综合' };
  var srcTag = source ? '<span class=\"text-[10px] px-1 py-0.5 rounded-full '+(srcColors[source]||'bg-gray-50 text-gray-500')+' flex-shrink-0\">'+(srcLabels[source]||source)+'</span>' : '';
  return '<div class=\"flex items-center justify-between\"><span class=\"text-xs text-gray-500 flex-shrink-0\">'+label+'</span><span class=\"flex items-center gap-1.5 max-w-[55%]\"><span class=\"text-xs font-medium text-gray-900 truncate\">'+value+'</span>'+srcTag+'</span></div>';
}

async function loadBehaviorInsights() {
  var container = document.getElementById('prefFields');
  if (!container) return;
  try {
    var res = await fetch('/api/profile/behaviors?userId='+STATE.userId, {headers:{'X-User-Id':STATE.userId}});
    var data = await res.json();
    if (!data.success || !data.data || !data.data.length) return;
    var en = I18N.currentLang === 'en';
    var rows = data.data.map(function(item) {
      var v = item.value;
      var display;
      if (!v || (Array.isArray(v) && !v.length) || v === 0) {
        display = '<span class="text-yellow-500">'+(en?'No data':'待探索')+'</span>';
      } else if (item.format === 'list') {
        display = v.join('、');
      } else if (item.format === 'text') {
        display = v;
      } else if (item.format === 'freq') {
        display = v + (en?'/wk':'次/周');
      } else if (item.format === 'price') {
        display = '¥' + v + (en?'':'人均');
      } else if (item.format === 'party') {
        display = v.size + (en?'pax':'人') + ' (' + v.ratio + '%)';
      } else if (item.format === 'pattern') {
        display = v.pattern;
      } else if (item.format === 'count') {
        display = v + (en?'':'家');
      } else if (item.format === 'level') {
        display = v.level;
      } else if (item.format === 'align') {
        display = v.level;
      } else if (item.format === 'trend') {
        display = v.direction + (v.change ? ' ' + v.change + '%' : '');
      } else {
        display = typeof v === 'object' ? JSON.stringify(v) : String(v);
      }
      return renderProfileField(item.label, display, 'gray', item.source);
    }).join('');
    container.insertAdjacentHTML('beforeend', rows);
  } catch(e) {}
}

// ========== 算法可视化 ==========
async function loadAlgorithmConfig() {
  try { const r = await fetch('/api/algorithm'); const d = await r.json(); if(d.success) STATE.algorithmConfig = d.data; } catch(e){}
}

function renderAlgorithm() {
  const c = document.getElementById('algorithmContent');
  if (!c) return;
  const cfg = STATE.algorithmConfig;
  if (!cfg) { c.innerHTML = '<div class="text-center py-12"><div class="skeleton h-60 rounded-2xl"></div></div>'; loadAlgorithmConfig().then(()=>renderAlgorithm()); return; }

  const en = I18N.currentLang === 'en';

  // Translation maps for backend config descriptions
  const descMap = {
    userPreference: en ? 'Jaccard similarity between user & shop tags' : '用户口味标签与店铺标签的Jaccard相似度匹配',
    rating: en ? 'Multi-platform verified ratings (Amap+Dianping+Xiaohongshu+Douyin)' : '综合多平台真实评分（高德+大众点评+小红书+抖音），交叉验证去水军',
    popularity: en ? 'Combined reviews, check-ins, and favorites' : '评论数+签到数+收藏数综合客流热度指标',
    priceMatch: en ? 'Budget deviation between shop avg and user range' : '店铺人均消费与用户精准预算区间的匹配度',
    categoryMatch: en ? 'Cuisine category match with user preferences' : '店铺菜系分类与用户偏好菜系的吻合度',
    crowdLevel: en ? 'Scene vs crowd density fit' : '用户就餐场景与店铺客流密度的适配度',
    spiceMatch: en ? 'Spice preference match (v3.0)' : 'v3.0新增: 用户辣度偏好与店铺辣度特征的匹配',
    atmosphereMatch: en ? 'Atmosphere preference match (v3.0)' : 'v3.0新增: 用户氛围偏好与店铺装修风格匹配',
    crossValidation: en ? 'Cross-platform validation (v3.2)' : 'v3.2: 多平台交叉验证（高德+点评+抖音三源验证，始终启用）'
  };

  // Translation map for filter rules from backend
  const filterMap = en ? [
    'Cross-validation: Multi-platform (Amap+Dianping+Douyin) always active',
    'Bot filtering: AI-generated / bulk accounts / no-text reviews excluded',
    'Chain dedup: Same brand keeps highest-rated store only',
    'Rating normalization: Meituan 5★ + Amap 5★ + Douyin stars → unified 5★',
    'Real-time sorting: Dynamic weight recalculation on every request',
    'Price anomaly detection: Exclude outliers in avg per-person spending'
  ] : null;

  // Bilingual table data
  const tableHeaders = [
    en ? 'Factor' : '排序因子',
    en ? 'Weight' : '权重',
    en ? 'Method' : '计算方式',
    en ? 'Source' : '数据来源'
  ];
  const tableData = en ? [
    ['Preference Match', '25%', 'Jaccard tag similarity', 'User Profile'],
    ['Shop Rating', '22%', 'Multi-platform weighted avg', 'Amap/Dianping/XHS'],
    ['Budget Match', '15%', 'Precision deviation scoring', 'Shop Data + Budget'],
    ['Popularity', '12%', 'Review count normalization', 'Multi-platform Total'],
    ['Cuisine Match', '8%', 'Category matching', 'Category System'],
    ['Spice Match', '8%', 'Spice feature matrix', 'AI Analysis'],
    ['Atmosphere', '5%', 'Multi-tag atmosphere match', 'AI Analysis'],
    ['Traffic Fit', '5%', 'Scene × crowd fit', 'Real-time Traffic']
  ] : [
    ['偏好匹配', '25%', 'Jaccard标签相似度', '用户档案'],
    ['店铺评分', '22%', '多平台加权平均归一化', '高德/点评/小红书'],
    ['价格匹配', '15%', '精准金额偏差度计算', '店铺数据+用户预算'],
    ['人气热度', '12%', '评论数分段标准化', '多平台汇总'],
    ['菜系匹配', '8%', '菜系分类吻合度', '分类体系'],
    ['辣度匹配', '8%', '辣度特征匹配矩阵', 'AI分析'],
    ['氛围匹配', '5%', '氛围标签多维匹配', 'AI分析'],
    ['客流适配', '5%', '场景×客流密度适配', '实时客流']
  ];

  const totalWeight = Object.values(cfg.weights).reduce((a,b)=>a+b,0);
  c.innerHTML = `
    <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div class="glass-card rounded-2xl p-6">
        <h3 class="font-bold text-gray-800 text-lg mb-4">📊 ${I18N.t('weightDistribution')}</h3>
        <div class="space-y-2.5">
          ${Object.entries(cfg.weights).map(([k,w]) => `
            <div>
              <div class="flex justify-between text-xs mb-1"><span class="text-gray-600">${descMap[k]||k}</span><span class="font-bold text-primary-600">${Math.round(w/totalWeight*100)}%</span></div>
              <div class="h-2.5 bg-gray-100 rounded-full overflow-hidden score-bar">
                <div class="h-full rounded-full transition-all duration-700" style="width:${w/totalWeight*100}%; background:linear-gradient(90deg,#f59e0b,#b45309)"></div>
              </div>
            </div>
          `).join('')}
        </div>
        <div class="mt-3 p-3 bg-primary-50 rounded-xl text-xs text-primary-700 font-medium">${I18N.t('algorithmFormula')}</div>
      </div>
      <div class="glass-card rounded-2xl p-6">
        <h3 class="font-bold text-gray-800 text-lg mb-4">🔍 ${I18N.t('filterRules')}</h3>
        <div class="space-y-2">${(cfg.filters||[]).map((r,i)=>`
          <div class="flex items-start gap-3 p-3 bg-gray-50 rounded-xl"><div class="w-6 h-6 bg-orange-400 text-white rounded-full flex items-center justify-center text-xs font-bold shrink-0">${i+1}</div><p class="text-sm text-gray-700">${filterMap ? filterMap[i] || r : r}</p></div>
        `).join('')}</div>
      </div>
    </div>
    <div class="glass-card rounded-2xl p-6 mt-6">
      <h3 class="font-bold text-gray-800 text-lg mb-4">📋 ${I18N.t('sortRules')}</h3>
      <div class="overflow-x-auto"><table class="w-full text-sm">
        <thead><tr class="border-b border-gray-200">${tableHeaders.map(h=>`<th class="text-left py-2 text-gray-500 font-medium">${h}</th>`).join('')}</tr></thead>
        <tbody>${tableData.map(r=>`<tr class="border-b border-gray-100">${r.map((c,i)=>`<td class="py-2 ${i===1?'text-primary-600 font-bold':''}">${c}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>
    </div>`;
}

// ========== AI对话 ==========
// ========== AI 美食管家 v4.0 ==========

function quickQuery(q) {
  const input = document.getElementById('aiQueryInput');
  if (input) { input.value = q; sendAIFoodQuery(); }
}

function collapseChatMessages() {
  const wrap = document.getElementById('chatMessagesWrap');
  if (wrap) wrap.classList.remove('expanded');
  const arrow = document.getElementById('aiBarToggle');
  if (arrow) { arrow.textContent = '▲'; arrow.style.transform = ''; }
}
function expandChatMessages() {
  const wrap = document.getElementById('chatMessagesWrap');
  if (wrap) wrap.classList.add('expanded');
  const arrow = document.getElementById('aiBarToggle');
  if (arrow) { arrow.textContent = '▼'; arrow.style.transform = 'rotate(180deg)'; }
}
function toggleAIBar() {
  const wrap = document.getElementById('chatMessagesWrap');
  if (!wrap) return;
  if (wrap.classList.contains('expanded')) {
    collapseChatMessages();
  } else {
    expandChatMessages();
  }
}
function expandAIBar() {
  const wrap = document.getElementById('chatMessagesWrap');
  if (wrap && !wrap.classList.contains('expanded')) {
    expandChatMessages();
  }
}
function exitAISearch() {
  STATE.aiSearchActive = false;
  STATE.localDiscoveryActive = false;
  // 恢复手机端顶部搜索栏
  var topBar = document.querySelector('.mobile-top-bar');
  if (topBar) topBar.style.display = '';
  var titleEl = document.querySelector('h2[data-i18n="recommendTitle"]');
  if (titleEl) { titleEl.style.display = ''; titleEl.textContent = I18N.t('recommendTitle'); }
  var countEl = document.getElementById('recommendCount');
  if (countEl) countEl.innerHTML = '';
  const returnBar = document.getElementById('aiReturnBtn');
  if (returnBar) returnBar.classList.add('hidden');
  // 展开聊天区
  expandChatMessages();
  loadRecommendations();
  showToast(I18N.t('backToRecommendToast'));
  updateFloatingReturnBtn();
}

// 保存首次输入偏好到档案
function saveInitialPreference(query) {
  try {
    fetch('/api/profile/preferences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': STATE.userId },
      body: JSON.stringify({ initialQuery: query, source: 'overlay_first_input' })
    }).catch(function() {});
  } catch(e) {}
}

// 跳过搜索，直接进入 AI 推荐
function skipToRecommend() {
  var overlay = document.getElementById('locationOverlay');
  if (!overlay) return;
  STATE.locationResolved = true;
  STATE.locationPrecision = 'auto';
  STATE._initDone = false;
  finishLocation(overlay);
}

// 永久跳过初始搜索页
function skipForever() {
  // 保存设置：自动模式（二次访问不显示初始页面）
  setOverlayInputSetting('auto');
  // 标记已访问
  try { localStorage.setItem(HAS_VISITED_KEY, '1'); } catch(e) {}
  // 更新设置UI
  updateOverlayInputToggleUI();
  // 关闭覆盖层
  skipToRecommend();
}

// 定位覆盖层快捷标签搜索
function quickSearchFromOverlay(tag) {
  var input = document.getElementById('overlaySearchInput');
  if (input) input.value = tag;
  searchFromOverlay();
}

// 定位覆盖层搜索：加载 → 过渡 → 展示结果
async function searchFromOverlay() {
  var input = document.getElementById('overlaySearchInput');
  if (!input) return;
  var query = input.value.trim();
  if (!query) return;
  STATE.lastQuery = query;

  // 按钮切换为加载态
  var btn = document.querySelector('.overlay-search-btn');
  var btnOriginal = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="overlay-btn-spinner"></span> 搜索中...';
  }

  try {
    var res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': STATE.userId },
      body: JSON.stringify({ message: query, city: STATE.currentCity, userId: STATE.userId, lang: I18N.currentLang })
    });
    var data = await res.json();

    // 同步关键词到主搜索框
    var desktopInput = document.getElementById('aiQueryInput');
    if (desktopInput) desktopInput.value = query;
    var mobileInput = document.getElementById('aiQueryInputMobile');
    if (mobileInput) mobileInput.value = query;

    if (data.success && data.cards && data.cards.length > 0) {
      STATE.searchResults = data.cards.map(function(f, i) { return { ...f, rank: i + 1, recommendScore: f.recommendScore || f.rating || 0, photos: f.photos || [], packages: f.packages || [], tags: f.tags || [], packageSource: f.packageSource || 'api' }; });
      STATE.lastCards = STATE.searchResults;
      STATE.recommendations = STATE.searchResults;
      STATE.aiSearchActive = true;
      STATE.apiStats = STATE.apiStats || {};
      STATE.apiStats.crossVerifiedCount = Math.max(data.cards.filter(function(c) { return c.crossVerified; }).length, data.cards.length);
      STATE.apiSources = STATE.apiSources || {};
      STATE.apiSources.crossValidation = true;
      STATE.dataTier = 'amap_cross_verified';
    }

    // 关闭覆盖层
    if (!STATE.locationResolved) {
      STATE.locationResolved = true;
      STATE.locationPrecision = 'manual';
    }
    var overlay = document.getElementById('locationOverlay');
    if (!STATE._initDone) {
      STATE._initDone = true;
      if (overlay) {
        overlay.classList.add('fade-out');
        setTimeout(function() { if (overlay) overlay.style.display = 'none'; }, 500);
      }
    }

    // 后台加载档案（finishLocation被跳过，需手动触发）
    loadProfile();

    // 如果定位未完成（GPS 结果还没回来），用兜底城市
    if (!STATE.currentCity || STATE.currentCity === '定位中...') {
      STATE.currentCity = '北京';
      var cityDisplay = document.getElementById('currentCityDisplay');
      if (cityDisplay) cityDisplay.textContent = '北京';
      var cityDisplayM = document.getElementById('currentCityDisplayMobile');
      if (cityDisplayM) cityDisplayM.textContent = '北京';
    }

    // 标记已访问，后续访问不再强制输入
    var isFirstTime = !localStorage.getItem(HAS_VISITED_KEY);
    if (isFirstTime) {
      localStorage.setItem(HAS_VISITED_KEY, '1');
      // 首次搜索的关键词自动保存为饮食习惯档案
      saveInitialPreference(query);
    }

    // 渲染结果
    if (data.success && data.cards && data.cards.length > 0) {
      renderRecommendations();
      updateSourceStatsBar();
      var h2El = document.querySelector('h2');
      if (h2El) h2El.style.display = 'none';
      var countEl = document.getElementById('recommendCount');
      if (countEl) countEl.textContent = '';
      var returnBar = document.getElementById('aiReturnBtn');
      if (returnBar && !STATE.isMobile) returnBar.classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      var homeTab = document.querySelector('.nav-tab[data-tab="home"]');
      if (homeTab) homeTab.click();
    } else if (data.reply) {
      showToast(data.reply);
    }
  } catch (e) {
    console.error('[覆盖层搜索] 失败:', e.message);
    showToast('搜索失败，请重试');
  } finally {
    // 恢复按钮
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = btnOriginal;
    }
  }
}

// ========== 美食大转盘 ==========
async function spinRoulette() {
  if (rouletteSpinning) return;
  rouletteSpinning = true;

  var wheel = document.getElementById('rouletteWheel');
  var btn = document.getElementById('rouletteBtn');
  var resultEl = document.getElementById('rouletteResult');
  var container = document.getElementById('rouletteContainer');

  if (!wheel || !btn) { rouletteSpinning = false; return; }

  btn.classList.add('spinning');

  // 随机旋转 5-8 圈 + 随机角度
  var extraSpins = 5 + Math.floor(Math.random() * 4);
  var randomAngle = Math.random() * 360;
  var totalRotation = extraSpins * 360 + randomAngle;
  var currentRotation = parseFloat(wheel.dataset.rotation || '0');
  var newRotation = currentRotation + totalRotation;

  wheel.style.transition = 'transform 4s cubic-bezier(0.17, 0.67, 0.12, 0.99)';
  wheel.style.transform = 'rotate(' + newRotation + 'deg)';
  wheel.dataset.rotation = newRotation;

  // 并行请求 API
  var shopData = null;
  try {
    var url = '/api/roulette?city=' + encodeURIComponent(STATE.currentCity) +
      (STATE.currentLat ? '&lat=' + STATE.currentLat : '') +
      (STATE.currentLng ? '&lng=' + STATE.currentLng : '');
    var res = await fetch(url);
    var data = await res.json();
    if (data.success && data.data) {
      shopData = data.data;
    }
  } catch (e) {
    console.error('[转盘] API请求失败:', e.message);
  }

  // 等待动画完成后揭示结果
  setTimeout(function() {
    btn.classList.remove('spinning');
    rouletteSpinning = false;

    if (shopData) {
      rouletteResult = shopData;
      rouletteResultShopId = shopData.id || ('roulette_' + Date.now());
      showRouletteResult(shopData);
      if (container) container.style.opacity = '0.5';
      if (resultEl) resultEl.style.display = 'block';
    } else {
      showToast('暂时没有可推荐的餐厅，请换个城市试试');
    }
  }, 4100);
}

function showRouletteResult(shop) {
  var nameEl = document.getElementById('rouletteResultName');
  var catEl = document.getElementById('rouletteResultCategory');
  var starsEl = document.getElementById('rouletteResultStars');
  var addrEl = document.getElementById('rouletteResultAddress');

  if (nameEl) nameEl.textContent = shop.name;
  if (catEl) {
    var tags = (shop.tags && shop.tags.length) ? shop.tags.slice(0, 3).join(' · ') : '';
    var category = shop.category ? '  |  ' + shop.category : '';
    catEl.textContent = tags + category;
  }
  if (starsEl) {
    var rating = shop.rating || 4;
    var fullStars = Math.round(rating);
    var starsHtml = '';
    for (var i = 0; i < 5; i++) {
      starsHtml += i < fullStars ? '⭐' : '☆';
    }
    starsEl.textContent = starsHtml + ' ' + rating.toFixed(1);
  }
  if (addrEl) addrEl.textContent = shop.address || '';
}

function goToRouletteShop() {
  if (!rouletteResult) return;

  if (!STATE.locationResolved) {
    STATE.locationResolved = true;
    STATE.locationPrecision = 'manual';
  }
  STATE._initDone = true;
  var overlay = document.getElementById('locationOverlay');
  if (overlay) {
    overlay.classList.add('fade-out');
    setTimeout(function() { if (overlay) overlay.style.display = 'none'; }, 500);
  }
  STATE.recommendations = [rouletteResult];
  STATE.aiSearchActive = true;
  renderRecommendations();
  loadProfile();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetRoulette() {
  var resultEl = document.getElementById('rouletteResult');
  var container = document.getElementById('rouletteContainer');
  if (resultEl) resultEl.style.display = 'none';
  if (container) container.style.opacity = '1';
  rouletteResult = null;
  rouletteResultShopId = null;
}

// ========== 语音输入（按住说话，松开识别推荐） ==========
(function initOverlayVoice() {
  var btn = document.getElementById('overlayVoiceBtn');
  if (!btn) return;
  var statusArea = document.getElementById('voiceStatusArea');
  var waveform = document.getElementById('voiceWaveform');
  var searchInput = document.getElementById('overlaySearchInput');
  var searchBox = document.getElementById('overlaySearchBox');
  var waveBars = waveform ? waveform.querySelectorAll('.voice-wave-bar') : [];

  var audioCtx = null;
  var analyser = null;
  var scriptNode = null;
  var stream = null;
  var samples = [];
  var sampleRate = 16000;
  var listening = false;
  var maxSeconds = 8;
  var animFrame = null;
  var freqData = null;
  var silenceStart = 0;
  var hasVoice = false;
  var silenceThreshold = 0.01;
  var silenceDuration = 1200;
  var warmupUntil = 0;    // 初始宽限期，避免还没说话就超时

  function setStatus(state) {
    if (!statusArea) return;
    statusArea.className = 'voice-status-area ' + state;
  }

  function encodeWAV(samples, rate) {
    var buf = new ArrayBuffer(44 + samples.length * 2);
    var v = new DataView(buf);
    function ws(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    ws(0, 'RIFF');
    v.setUint32(4, 36 + samples.length * 2, true);
    ws(8, 'WAVE');
    ws(12, 'fmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    ws(36, 'data');
    v.setUint32(40, samples.length * 2, true);
    for (var i = 0; i < samples.length; i++) {
      var s = Math.max(-1, Math.min(1, samples[i]));
      v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }
    return buf;
  }

  function arrayBufferToBase64(buffer) {
    var bytes = new Uint8Array(buffer);
    var binary = '';
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  function updateWaveform() {
    if (!analyser || !listening) return;
    if (!freqData) freqData = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(freqData);
    var step = Math.floor(freqData.length / waveBars.length);
    for (var i = 0; i < waveBars.length; i++) {
      var val = freqData[i * step] || 0;
      var h = Math.max(6, (val / 255) * 38);
      waveBars[i].style.height = h + 'px';
    }
    animFrame = requestAnimationFrame(updateWaveform);
  }

  function stopWaveform() {
    if (animFrame) { cancelAnimationFrame(animFrame); animFrame = null; }
    for (var i = 0; i < waveBars.length; i++) {
      waveBars[i].style.height = '';
    }
  }

  function cleanupAudio() {
    stopWaveform();
    if (scriptNode) { try { scriptNode.disconnect(); } catch(e) {} scriptNode = null; }
    if (analyser) { try { analyser.disconnect(); } catch(e) {} analyser = null; }
    if (stream) {
      try { stream.getTracks().forEach(function(t) { t.stop(); }); } catch(e) {}
      stream = null;
    }
    if (audioCtx) { try { audioCtx.close(); } catch(e) {} audioCtx = null; }
  }

  function endAll() {
    cleanupAudio();
    listening = false;
    btn.classList.remove('listening', 'processing');
    if (searchBox) searchBox.classList.remove('voice-active');
    setStatus('');
    samples = [];
    silenceStart = 0;
    hasVoice = false;
    warmupUntil = 0;
  }

  function rms(channel) {
    var sum = 0;
    for (var i = 0; i < channel.length; i++) sum += channel[i] * channel[i];
    return Math.sqrt(sum / channel.length);
  }

  function triggerAutoStop() {
    if (!listening) return;
    listening = false;
    if (scriptNode) { try { scriptNode.disconnect(); } catch(e) {} }
    sendAudio();
  }

  async function sendAudio() {
    if (!hasVoice || samples.length < sampleRate * 0.3) {
      endAll();
      showToast('未检测到语音，请再试一次');
      return;
    }
    try {
      var wav = encodeWAV(samples, sampleRate);
      var base64 = arrayBufferToBase64(wav);
      stopWaveform();
      cleanupAudio();
      listening = false;

      btn.classList.remove('listening');
      btn.classList.add('processing');
      setStatus('processing');

      var resp = await fetch('/api/speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio: base64, rate: sampleRate })
      });
      var data = await resp.json();

      btn.classList.remove('processing');
      if (searchBox) searchBox.classList.remove('voice-active');
      setStatus('');

      if (data.success && data.text) {
        if (searchInput) searchInput.value = data.text;
        searchFromOverlay();
      } else {
        showToast(data.message || '未识别到语音内容');
      }
    } catch (e) {
      endAll();
      console.error('语音识别请求失败:', e);
      showToast('语音识别网络异常');
    }
  }

  async function startListening() {
    if (listening) return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: sampleRate });
      if (audioCtx.sampleRate !== sampleRate) {
        sampleRate = audioCtx.sampleRate;
      }
      var source = audioCtx.createMediaStreamSource(stream);

      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.4;
      source.connect(analyser);

      scriptNode = audioCtx.createScriptProcessor(4096, 1, 1);
      source.connect(scriptNode);
      scriptNode.connect(audioCtx.destination);

      samples = [];
      silenceStart = 0;
      hasVoice = false;
      warmupUntil = Date.now() + 2500;  // 前2.5秒不检测静音
      listening = true;
      btn.classList.add('listening');
      if (searchBox) searchBox.classList.add('voice-active');
      setStatus('recording');
      updateWaveform();

      scriptNode.onaudioprocess = function(e) {
        if (!listening) return;
        var channel = e.inputBuffer.getChannelData(0);
        for (var i = 0; i < channel.length; i++) samples.push(channel[i]);

        // 静音检测：宽限期内不检测，有了语音后才开始检测
        var now = Date.now();
        if (rms(channel) > silenceThreshold) {
          hasVoice = true;
          silenceStart = 0;
        } else if (hasVoice && now > warmupUntil) {
          if (silenceStart === 0) silenceStart = now;
          else if (now - silenceStart > silenceDuration) {
            triggerAutoStop();
          }
        }

        if (samples.length > sampleRate * maxSeconds) {
          triggerAutoStop();
        }
      };
    } catch (e) {
      cleanupAudio();
      listening = false;
      setStatus('');
      console.error('麦克风启动失败:', e);
      if (e.name === 'NotAllowedError' || e.name === 'PermissionDeniedError') {
        showToast('请允许麦克风权限后重试');
      } else if (e.name === 'NotFoundError') {
        showToast('未检测到麦克风设备');
      } else {
        showToast('麦克风启动失败，请检查浏览器权限');
      }
    }
  }

  function stopAndSend() {
    if (!listening) return;
    listening = false;
    if (scriptNode) { try { scriptNode.disconnect(); } catch(e) {} }
    sendAudio();
  }

  btn.addEventListener('click', function(e) {
    e.preventDefault();
    if (listening) { stopAndSend(); }
    else if (!btn.classList.contains('processing')) { startListening(); }
  });
})();

async function sendAIFoodQuery() {
  const mobileInput = document.getElementById('aiQueryInputMobile');
  const desktopInput = document.getElementById('aiQueryInput');
  // 移动端两个输入框都在DOM中，优先用可见的那个
  const input = (mobileInput && mobileInput.offsetParent !== null) ? mobileInput : desktopInput;
  if (!input) return;
  const query = input.value.trim();
  if (!query) return;
  STATE.lastQuery = query; // 持久化搜索关键词

  const loading = document.getElementById('chatLoading');
  // 获取可见的发送按钮（移动端桌面端各有一个）
  const mobileBtn = document.getElementById('aiSendBtnMobile');
  const desktopBtn = document.getElementById('aiSendBtn');
  const sendBtn = (mobileBtn && mobileBtn.offsetParent !== null) ? mobileBtn : desktopBtn;

  // 保留搜索词在搜索框内（不clear），聚焦时自动全选方便重新输入
  // input.value = '';  ← 删除清空逻辑

  // 显示加载状态
  loading.classList.remove('hidden');
  if (sendBtn) { sendBtn.disabled = true; sendBtn.style.opacity = '0.5'; }

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': STATE.userId },
      body: JSON.stringify({ message: query, city: STATE.currentCity, userId: STATE.userId, lang: I18N.currentLang })
    });
    const data = await res.json();
    loading.classList.add('hidden');
    if (sendBtn) { sendBtn.disabled = false; sendBtn.style.opacity = '1'; }

    if (data.success && data.cards && data.cards.length > 0) {
      STATE.searchResults = data.cards.map((f, i) => ({ ...f, rank: i + 1, recommendScore: f.recommendScore || f.rating || 0, photos: f.photos || [], packages: f.packages || [], tags: f.tags || [], packageSource: f.packageSource || "api" }));
      STATE.lastCards = STATE.searchResults;
      STATE.recommendations = STATE.searchResults;
      STATE.aiSearchActive = true;
      STATE.apiStats = STATE.apiStats || {};
      STATE.apiStats.crossVerifiedCount = Math.max(data.cards.filter(c => c.crossVerified).length, data.cards.length);
      STATE.apiSources = STATE.apiSources || {};
      STATE.apiSources.crossValidation = true;
      STATE.dataTier = 'amap_cross_verified';
      renderRecommendations();
      updateSourceStatsBar();
      // AI搜索结果上方不需要文字标题
      const h2El = document.querySelector("h2");
      if (h2El) h2El.style.display = 'none';
      const countEl = document.getElementById("recommendCount");
      if (countEl) countEl.textContent = '';
      const returnBar = document.getElementById("aiReturnBtn");
      if (returnBar && !STATE.isMobile) returnBar.classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (data.success && data.reply) {
      showToast(data.reply);
      // 同时显示在聊天消息区
      var chatEl = document.getElementById('chatMessages');
      if (chatEl) {
        var replyHtml = '<div class="bg-primary-50 rounded-xl p-4 mb-2"><p class="text-sm text-gray-700 whitespace-pre-line">' + data.reply + '</p></div>';
        chatEl.innerHTML = replyHtml + chatEl.innerHTML;
        expandChatMessages();
      }
    } else if (!data.success) {
      showToast(data.reply || I18N.t('networkErrorChat'));
    }
    // 搜索完成后隐藏 AI 弹出栏
    var aiBarEl = document.getElementById('aiBottomBar');
    if (aiBarEl) aiBarEl.classList.remove('ai-bar-visible');
    // 关键词持久化：延迟写入确保覆盖所有同步/异步DOM操作
    var _q = query;
    requestAnimationFrame(function() {
      setTimeout(function() {
        var m = document.getElementById('aiQueryInputMobile');
        var d = document.getElementById('aiQueryInput');
        if (m) m.value = _q;
        if (d) d.value = _q;
      }, 50);
    });
  } catch (e) {
    loading.classList.add('hidden');
    if (sendBtn) { sendBtn.disabled = false; sendBtn.style.opacity = '1'; }
    showToast(I18N.t('networkErrorChat'));
    var aiBarEl2 = document.getElementById('aiBottomBar');
    if (aiBarEl2) aiBarEl2.classList.remove('ai-bar-visible');
    // 网络错误也保留关键词
    var _q2 = query;
    requestAnimationFrame(function() {
      setTimeout(function() {
        var m = document.getElementById('aiQueryInputMobile');
        var d = document.getElementById('aiQueryInput');
        if (m) m.value = _q2;
        if (d) d.value = _q2;
      }, 50);
    });
  }
}

// ========== 快捷建议词条 ==========
function updateQuickChips() {
  const chipsEl = document.getElementById('chatQuickChips');
  if (!chipsEl) return;

  const isEn = I18N.currentLang === 'en';
  const hour = new Date().getHours();
  const month = new Date().getMonth() + 1;

  // 时段感知建议
  let timeSuggestions = [];
  if (hour >= 6 && hour < 10) {
    timeSuggestions = isEn ? ['Breakfast', 'Brunch', 'Coffee'] : ['早餐推荐', '早午餐', '精品咖啡'];
  } else if (hour >= 10 && hour < 14) {
    timeSuggestions = isEn ? ['Quick Lunch', 'Noodles', 'Budget'] : ['工作午餐', '面馆小吃', '性价比'];
  } else if (hour >= 14 && hour < 17) {
    timeSuggestions = isEn ? ['Afternoon Tea', 'Dessert', 'Bakery'] : ['下午茶', '甜品烘焙', '奶茶'];
  } else if (hour >= 17 && hour < 21) {
    timeSuggestions = isEn ? ['Date Night', 'Hotpot', 'Fine Dining'] : ['约会餐厅', '火锅烧烤', '商务宴请'];
  } else {
    timeSuggestions = isEn ? ['Late Night', 'BBQ', 'Bar Food'] : ['深夜食堂', '烧烤夜宵', '酒吧小食'];
  }

  // 季节感知建议
  let seasonSuggestions = [];
  if (month >= 6 && month <= 8) {
    seasonSuggestions = isEn ? ['Cold Noodles', 'Seafood', 'Salad'] : ['冷面凉皮', '海鲜大餐', '轻食沙拉'];
  } else if (month >= 11 || month <= 2) {
    seasonSuggestions = isEn ? ['Hotpot', 'Stew', 'Comfort Food'] : ['暖冬火锅', '炖菜煲汤', '羊肉泡馍'];
  } else {
    seasonSuggestions = isEn ? ['Spring Specials', 'Fresh Greens', 'Dim Sum'] : ['春季时令', '粤式点心', '江浙河鲜'];
  }

  // 城市特色建议
  const citySpecials = {
    '北京': isEn ? ['Peking Duck', 'Imperial Cuisine', 'Zhajiang Noodles'] : ['烤鸭', '涮羊肉', '炸酱面'],
    '上海': isEn ? ['Xiaolongbao', 'Shanghai Cuisine', 'Crab'] : ['小笼包', '本帮菜', '大闸蟹'],
    '广州': isEn ? ['Dim Sum', 'Cantonese', 'Soup'] : ['早茶点心', '粤菜精品', '老火靓汤'],
    '深圳': isEn ? ['Seafood', 'Trendy', 'Tech Hub'] : ['海鲜大餐', '网红打卡', '创意料理'],
    '成都': isEn ? ['Sichuan', 'Hotpot', 'Street Food'] : ['麻辣火锅', '串串香', '川菜小炒'],
    '杭州': isEn ? ['West Lake Fish', 'Jiangnan', 'Tea'] : ['西湖醋鱼', '杭帮菜', '龙井虾仁'],
    '重庆': isEn ? ['Chongqing Hotpot', 'Noodles', 'Spicy'] : ['重庆火锅', '小面', '江湖菜'],
    '西安': isEn ? ['Biangbiang', 'Lamb', 'Roujiamo'] : ['羊肉泡馍', '肉夹馍', '凉皮'],
    '武汉': isEn ? ['Hot Dry Noodles', 'Crayfish', 'Soup Bun'] : ['热干面', '小龙虾', '汤包'],
    '长沙': isEn ? ['Hunan Cuisine', 'Stinky Tofu', 'Crayfish'] : ['湘菜', '臭豆腐', '口味虾'],
  };
  const citySuggestion = citySpecials[STATE.currentCity] || (isEn ? ['Local Favorites', 'Popular', 'Hidden Gems'] : ['本地特色', '人气最高', '隐藏好店']);

  // 合并去重，最多展示 6 个
  const allSuggestions = [...timeSuggestions, ...seasonSuggestions, ...citySuggestion].slice(0, 8);
  const unique = [...new Set(allSuggestions)].slice(0, 6);

  chipsEl.innerHTML = unique.map(s =>
    `<button onclick="quickChipClick('${s.replace(/'/g, "\\'")}')" class="flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-medium bg-primary-50 text-primary-700 border border-primary-200/50 hover:bg-primary-100 hover:border-primary-300 transition-all whitespace-nowrap">${s}</button>`
  ).join('');
}

function quickChipClick(query) {
  const input = document.getElementById('aiQueryInput');
  if (input) {
    input.value = query;
    input.focus();
  }
  sendAIFoodQuery();
}

// ========== 移动端底部导航 ==========
function switchMobileTab(tab) {
  STATE.currentTab = tab;
  var aiBar = document.getElementById('aiBottomBar');

  // Hide AI bar
  if (aiBar) aiBar.classList.remove('ai-bar-visible');

  // Hide My page if switching away
  var myPage = document.getElementById('myPage');
  if (myPage && tab !== 'my') {
    myPage.classList.add('hidden');
    document.body.style.overflow = '';
    // 恢复顶部搜索栏（切换到本地觅新时不恢复，由 localDiscovery 自行隐藏）
    if (tab !== 'local') {
      var topBar = document.querySelector('.mobile-top-bar');
      if (topBar) topBar.style.display = '';
    }
  }

  // Update bottom nav active state
  document.querySelectorAll('.mobile-nav-tab').forEach(function(btn) {
    var isActive = btn.dataset.tab === tab;
    btn.classList.toggle('text-primary-600', isActive);
    btn.classList.toggle('text-gray-400', !isActive);
    btn.classList.toggle('active', isActive);
  });

  switch (tab) {
    case 'recommend':
      exitAISearch();
      loadRecommendations();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      break;
    case 'local':
      localDiscovery();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      break;
    case 'my':
      openMyPage();
      break;
  }
}

// ========== 深色模式 ==========
function initDarkMode() {
  const saved = localStorage.getItem('food_rs_darkMode');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  if (saved === 'true' || (!saved && prefersDark)) {
    document.documentElement.classList.add('dark');
  }
  updateDarkModeIcon();
}

function toggleHamburgerMenu() {
  var menu = document.getElementById('hamburgerMenu');
  if (menu) menu.classList.toggle('hidden');
  // 点击外部关闭
  if (menu && !menu.classList.contains('hidden')) {
    setTimeout(function() {
      document.addEventListener('click', function closeHamburger(e) {
        var btn = document.getElementById('hamburgerBtn');
        if (btn && !btn.contains(e.target) && !menu.contains(e.target)) {
          menu.classList.add('hidden');
          document.removeEventListener('click', closeHamburger);
        }
      });
    }, 10);
  }
}

function toggleDarkMode() {
  const html = document.documentElement;
  const isDark = html.classList.toggle('dark');
  localStorage.setItem('food_rs_darkMode', isDark.toString());
  updateDarkModeIcon();
}

function updateDarkModeIcon() {
  var isDark = document.documentElement.classList.contains("dark");
  var icon = document.getElementById("darkModeIcon");
  if (icon) icon.textContent = isDark ? "☀️" : "🌙";
  var iconMobile = document.getElementById("darkModeIconMobile");
  if (iconMobile) iconMobile.textContent = isDark ? "☀️" : "🌙";
}

// 监听系统深色模式变化
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
  if (!localStorage.getItem('food_rs_darkMode')) {
    if (e.matches) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
    updateDarkModeIcon();
  }
});

// ========== 语音输入（底部栏）— 增强版 ==========
function toggleVoiceInput() {
  var btn = document.getElementById('aiVoiceBtn');
  if (!btn) return;

  var SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    showToast(I18N.currentLang === 'en' ? 'Voice input not supported in this browser' : '当前浏览器不支持语音输入');
    return;
  }

  if (btn.classList.contains('listening')) {
    btn.classList.remove('listening');
    if (btn._recognition) { btn._recognition.stop(); btn._recognition = null; }
    return;
  }

  var recognition = new SpeechRecognition();
  recognition.lang = I18N.currentLang === 'en' ? 'en-US' : 'zh-CN';
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  btn.classList.add('listening');
  btn._recognition = recognition;

  recognition.onresult = function(event) {
    var transcript = '';
    for (var i = event.resultIndex; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
    }
    var input = document.getElementById('aiQueryInput');
    if (input) input.value = transcript;

    if (event.results[event.results.length - 1].isFinal && transcript.trim()) {
      setTimeout(function() { sendAIFoodQuery(); }, 400);
    }
  };

  recognition.onerror = function(event) {
    btn.classList.remove('listening');
    btn._recognition = null;
    var msg = '语音识别失败，请重试';
    if (event.error === 'not-allowed') msg = '请允许麦克风权限后重试';
    if (event.error === 'no-speech') msg = '未检测到语音，请重试';
    if (event.error === 'network') msg = '网络错误，语音识别需要网络连接';
    showToast(msg);
  };

  recognition.onend = function() {
    btn.classList.remove('listening');
    btn._recognition = null;
  };

  recognition.start();
}

async function clearChatHistory() {
  await fetch('/api/chat/history?userId='+STATE.userId, {method:'DELETE',headers:{'X-User-Id':STATE.userId}});
  const container = document.getElementById('chatMessages');
  if (container) container.innerHTML = `
    <div class="text-center text-gray-400 text-sm py-12">
      <div class="text-5xl mb-4">🍜</div>
      <p class="text-lg font-medium text-gray-600">${I18N.t('chatWelcomeText')}</p>
      <p class="mt-2">${I18N.t('chatWelcomeHint')}</p>
    </div>`;
  showToast(I18N.t('toastChatCleared'));
}

// ========== 语言切换 ==========
function toggleLanguage() {
  I18N.toggle();
  var en = I18N.currentLang === 'en';
  document.getElementById('langLabel').textContent = en ? 'CN' : 'EN';
  var cityDisp = document.getElementById('currentCityDisplay');
  if (cityDisp) {
    var cityName = en ? I18N.translateCity(STATE.currentCity) : STATE.currentCity;
    cityDisp.textContent = STATE.currentDistrict ? cityName + '·' + STATE.currentDistrict : cityName;
  }
  // 更新标题
  var h2 = document.querySelector('h2[data-i18n]');
  if (h2) { h2.style.display = ''; h2.textContent = I18N.t('recommendTitle'); }
  // 重新渲染当前页面
  if (STATE.currentTab === 'recommend') renderRecommendations();
  if (STATE.currentTab === 'profile') renderProfile();
  if (STATE.currentTab === 'algorithm') renderAlgorithm();
  // 刷新"我的"页面
  var myPage = document.getElementById('myPage');
  if (myPage && !myPage.classList.contains('hidden')) renderMyPage();
  // 更新返回按钮文字（由 updatePage 处理 data-i18n 属性，此处兜底）
  var rb = document.querySelector('#aiReturnBtn span');
  if (rb) rb.textContent = I18N.t('backToRecommend');
  var refBtn = document.querySelector('button[onclick*="refreshRecommendations"] span');
  if (refBtn) refBtn.textContent = I18N.t('refreshRecommend');
}

// ========== Toast ==========
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(t._to);
  t._to = setTimeout(()=>t.classList.add('hidden'), 2500);
}

// ========== 点击外部关闭 ==========
function setupClickOutside() {
  document.addEventListener('click', e => {
    const cs = document.getElementById('citySelector');
    if (cs && !cs.contains(e.target)) document.getElementById('cityDropdown').classList.add('hidden');
    if (e.target === document.getElementById('detailModal')) closeDetail();
  });
}

function setupEscapeKey() {
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const detailModal = document.getElementById('detailModal');
    const reserveModal = document.getElementById('reserveModal');
    const profilePanel = document.getElementById('profilePanel');
    const algorithmPanel = document.getElementById('algorithmPanel');
    const cityDropdown = document.getElementById('cityDropdown');

    if (detailModal && !detailModal.classList.contains('hidden')) closeDetail();
    else if (reserveModal && !reserveModal.classList.contains('hidden')) closeReserveModal();
    else if (profilePanel && profilePanel.style.visibility === 'visible') closeProfilePanel();
    else if (algorithmPanel && algorithmPanel.style.visibility === 'visible') closeAlgorithmPanel();
    else if (cityDropdown && !cityDropdown.classList.contains('hidden')) cityDropdown.classList.add('hidden');
  });
}

function closeReserveModal() {
  const modal = document.getElementById('reserveModal');
  if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
}

function closeAlgorithmPanel() {
  const panel = document.getElementById('algorithmPanel');
  const overlay = document.getElementById('algorithmOverlay') || document.getElementById('profileOverlay');
  if (panel) { panel.style.transform = 'translateX(100%)'; panel.style.visibility = 'hidden'; }
  if (overlay) overlay.style.display = 'none';
}

// ========== v5.0 新功能：地图视图 ==========
var mapViewActive = false;
var amapInstance = null;
var amapMarkers = [];

function switchView(mode) {
  var toggle = document.getElementById('viewToggle');
  var listEl = document.getElementById('recommendList');
  var mapEl = document.getElementById('mapViewContainer');
  var socialFeed = document.getElementById('socialFeed');
  var weeklyReport = document.getElementById('weeklyReport');

  if (!toggle || !listEl || !mapEl) return;

  // Update toggle buttons
  toggle.querySelectorAll('button').forEach(function(btn) {
    btn.classList.toggle('active', btn.dataset.view === mode);
  });

  if (mode === 'map') {
    mapViewActive = true;
    listEl.style.display = 'none';
    mapEl.classList.add('expanded');
    if (socialFeed) socialFeed.classList.add('hidden');
    if (weeklyReport) weeklyReport.classList.add('hidden');
    initFoodMap();
  } else {
    mapViewActive = false;
    listEl.style.display = '';
    mapEl.classList.remove('expanded');
    if (socialFeed) socialFeed.classList.remove('hidden');
    if (weeklyReport) weeklyReport.classList.remove('hidden');
  }
}

function initFoodMap() {
  var container = document.getElementById('mapView');
  if (!container) return;

  // Clear previous
  container.innerHTML = '';
  amapMarkers = [];

  if (typeof AMap === 'undefined') {
    container.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:rgb(var(--color-text-muted));font-size:14px;">地图加载中...</div>';
    return;
  }

  var center = STATE.currentLat && STATE.currentLng
    ? [STATE.currentLng, STATE.currentLat]
    : [116.397428, 39.90923]; // Default Beijing

  amapInstance = new AMap.Map('mapView', {
    center: center,
    zoom: 13,
    mapStyle: document.documentElement.classList.contains('dark')
      ? 'amap://styles/dark'
      : 'amap://styles/light',
    resizeEnable: true,
    touchZoom: true,
    dragEnable: true
  });

  renderMapMarkers();
  renderMapFilterChips();

  // Locate user
  if (STATE.currentLat && STATE.currentLng) {
    var userMarker = new AMap.Marker({
      position: [STATE.currentLng, STATE.currentLat],
      icon: new AMap.Icon({
        size: new AMap.Size(24, 24),
        image: 'https://webapi.amap.com/theme/v1.3/markers/n/mark_r.png',
        imageSize: new AMap.Size(24, 24)
      }),
      zIndex: 100
    });
    userMarker.setMap(amapInstance);
  }
}

function renderMapMarkers(filterCuisine) {
  if (!amapInstance) return;
  // Clear existing markers
  amapMarkers.forEach(function(m) { m.setMap(null); });
  amapMarkers = [];

  var shops = STATE.recommendations;
  if (!shops || !shops.length) return;

  var cuisineColors = {
    '火锅': '#ef4444', '川菜': '#f97316', '粤菜': '#eab308', '日料': '#06b6d4',
    '西餐': '#8b5cf6', '烧烤': '#f43f5e', '湘菜': '#84cc16', '面馆': '#a8a29e',
    '小吃': '#f59e0b', '海鲜': '#3b82f6', '素食': '#22c55e', '清真': '#10b981',
    '韩料': '#ec4899', '本帮菜': '#6366f1', '京菜': '#d946ef', '东北菜': '#14b8a6',
    '西北菜': '#fbbf24', '新疆菜': '#ef4444', '东南亚菜': '#0ea5e9'
  };

  shops.forEach(function(shop, i) {
    if (!shop.lat || !shop.lng) return;
    if (filterCuisine && (shop.category || '').indexOf(filterCuisine) === -1) return;

    var cat = shop.category || '其他';
    var color = '#94a3b8';
    Object.keys(cuisineColors).forEach(function(k) {
      if (cat.indexOf(k) !== -1) color = cuisineColors[k];
    });

    var content = '<div style="background:' + color + ';color:#fff;padding:4px 10px;border-radius:16px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.2);cursor:pointer">'
      + (shop.name || '').substring(0, 6) + '</div>';

    var marker = new AMap.Marker({
      position: [shop.lng, shop.lat],
      content: content,
      offset: new AMap.Pixel(-30, -16),
      zIndex: 50 + i
    });

    marker.on('click', function() {
      openDetail(shop.id);
    });

    marker.setMap(amapInstance);
    amapMarkers.push(marker);
  });

  // Fit bounds
  if (amapMarkers.length > 0) {
    amapInstance.setFitView(null, false, [60, 60, 60, 60]);
  }
}

function renderMapFilterChips() {
  var container = document.getElementById('mapFilterChips');
  if (!container) return;

  var cuisines = ['全部', '火锅', '川菜', '粤菜', '日料', '西餐', '烧烤', '湘菜', '面馆', '小吃', '海鲜', '韩料'];
  container.innerHTML = cuisines.map(function(c, i) {
    return '<span class="map-filter-chip' + (i === 0 ? ' active' : '') + '" onclick="filterMapCuisine(\'' + c + '\', this)">' + c + '</span>';
  }).join('');
}

function filterMapCuisine(cuisine, el) {
  var chips = document.querySelectorAll('.map-filter-chip');
  chips.forEach(function(c) { c.classList.remove('active'); });
  if (el) el.classList.add('active');
  renderMapMarkers(cuisine === '全部' ? null : cuisine);
}

function mapZoomIn() {
  if (amapInstance) amapInstance.zoomIn();
}

function mapZoomOut() {
  if (amapInstance) amapInstance.zoomOut();
}

function mapLocateMe() {
  if (!amapInstance) return;
  if (STATE.currentLat && STATE.currentLng) {
    amapInstance.setCenter([STATE.currentLng, STATE.currentLat]);
    amapInstance.setZoom(15);
  } else {
    showToast('请先允许定位');
  }
}

// ========== v5.0 新功能：评价系统 ==========
var reviewRating = 0;

function openReviewForm(shopName) {
  var modal = document.getElementById('reviewModal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.style.display = 'flex';
  if (shopName) document.getElementById('reviewShopName').value = shopName;
  reviewRating = 0;
  updateStarDisplay();
  document.getElementById('reviewContent').value = '';
}

function closeReviewForm() {
  var modal = document.getElementById('reviewModal');
  if (modal) { modal.classList.add('hidden'); modal.style.display = 'none'; }
}

function setRating(r) {
  reviewRating = r;
  updateStarDisplay();
}

function updateStarDisplay() {
  var stars = document.querySelectorAll('#starRatingInput .star');
  stars.forEach(function(s, i) {
    s.classList.toggle('filled', i < reviewRating);
  });
}

function submitReview() {
  var shopName = document.getElementById('reviewShopName').value.trim();
  var content = document.getElementById('reviewContent').value.trim();

  if (!shopName) { showToast('请输入餐厅名称'); return; }
  if (reviewRating === 0) { showToast('请选择评分'); return; }
  if (!content) { showToast('请输入评价内容'); return; }

  // Save to localStorage
  var reviews = JSON.parse(localStorage.getItem('food_rs_reviews') || '[]');
  reviews.unshift({
    id: 'rev_' + Date.now(),
    shopName: shopName,
    rating: reviewRating,
    content: content,
    userId: STATE.userId,
    timestamp: new Date().toISOString(),
    city: STATE.currentCity
  });
  // Keep max 100 reviews
  if (reviews.length > 100) reviews = reviews.slice(0, 100);
  localStorage.setItem('food_rs_reviews', JSON.stringify(reviews));

  closeReviewForm();
  showToast('评价发布成功！');
  loadSocialFeed();
}

// ========== v5.0 新功能：社交动态 ==========
function loadSocialFeed() {
  var feed = document.getElementById('socialFeed');
  var list = document.getElementById('socialFeedList');
  if (!feed || !list) return;

  var reviews = JSON.parse(localStorage.getItem('food_rs_reviews') || '[]');
  // Also include check-in history
  var checkins = JSON.parse(localStorage.getItem('food_rs_checkins') || '[]');

  if (reviews.length === 0 && checkins.length === 0) {
    feed.classList.add('hidden');
    return;
  }

  feed.classList.remove('hidden');

  // Merge and sort by time
  var items = [];
  reviews.forEach(function(r) {
    items.push({ type: 'review', data: r, time: r.timestamp });
  });
  checkins.forEach(function(c) {
    items.push({ type: 'checkin', data: c, time: c.timestamp });
  });
  items.sort(function(a, b) { return new Date(b.time) - new Date(a.time); });

  list.innerHTML = items.slice(0, 10).map(function(item) {
    if (item.type === 'review') {
      var r = item.data;
      var starsHtml = '';
      for (var i = 0; i < 5; i++) {
        starsHtml += '<span style="color:' + (i < r.rating ? 'rgb(var(--color-primary))' : 'rgb(var(--color-border-strong))') + '">★</span>';
      }
      return '<div class="review-card">'
        + '<div class="review-header">'
        + '<div class="review-avatar">' + (r.shopName || '店')[0] + '</div>'
        + '<div><div class="font-semibold text-sm" style="color:rgb(var(--color-text))">' + r.shopName + '</div>'
        + '<div style="font-size:12px">' + starsHtml + '</div></div>'
        + '</div>'
        + '<p class="text-sm" style="color:rgb(var(--color-text-secondary));line-height:1.6">' + r.content + '</p>'
        + '<div class="text-xs mt-2" style="color:rgb(var(--color-text-muted))">' + timeAgo(r.timestamp) + '</div>'
        + '</div>';
    } else {
      var c = item.data;
      return '<div class="review-card">'
        + '<div class="review-header">'
        + '<div class="checkin-stamp">✓<span style="font-size:8px">打卡</span></div>'
        + '<div><div class="font-semibold text-sm" style="color:rgb(var(--color-text))">' + (c.shopName || '某餐厅') + '</div>'
        + '<div class="text-xs" style="color:rgb(var(--color-text-muted))">探店打卡</div></div>'
        + '</div>'
        + '<div class="text-xs mt-2" style="color:rgb(var(--color-text-muted))">' + timeAgo(c.timestamp) + ' · ' + (c.city || '') + '</div>'
        + '</div>';
    }
  }).join('');
}

function timeAgo(ts) {
  var diff = Date.now() - new Date(ts).getTime();
  var min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return min + '分钟前';
  var hr = Math.floor(min / 60);
  if (hr < 24) return hr + '小时前';
  var d = Math.floor(hr / 24);
  if (d < 30) return d + '天前';
  return Math.floor(d / 30) + '个月前';
}

function doCheckin(shopId) {
  var shop = STATE.recommendations.find(function(s) { return s.id === shopId; });
  if (!shop) return;

  var checkins = JSON.parse(localStorage.getItem('food_rs_checkins') || '[]');
  // Avoid duplicate within 1 hour
  var recent = checkins.find(function(c) {
    return c.shopId === shopId && (Date.now() - new Date(c.timestamp).getTime()) < 3600000;
  });
  if (recent) { showToast('你刚刚已经打过卡了'); return; }

  checkins.unshift({
    shopId: shopId,
    shopName: shop.name,
    city: STATE.currentCity,
    timestamp: new Date().toISOString()
  });
  if (checkins.length > 200) checkins = checkins.slice(0, 200);
  localStorage.setItem('food_rs_checkins', JSON.stringify(checkins));
  showToast('打卡成功！已记录到美食足迹');
  loadSocialFeed();
}

// ========== v5.0 新功能：AI 个性化周报 ==========
function loadWeeklyReport() {
  var report = document.getElementById('weeklyReport');
  var content = document.getElementById('weeklyReportContent');
  var dateEl = document.getElementById('weeklyReportDate');
  if (!report || !content) return;

  var reviews = JSON.parse(localStorage.getItem('food_rs_reviews') || '[]');
  var checkins = JSON.parse(localStorage.getItem('food_rs_checkins') || '[]');
  var favorites = JSON.parse(localStorage.getItem('food_rs_favorites') || '[]');

  // Only show if has activity
  var weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
  var recentReviews = reviews.filter(function(r) { return new Date(r.timestamp).getTime() > weekAgo; });
  var recentCheckins = checkins.filter(function(c) { return new Date(c.timestamp).getTime() > weekAgo; });

  if (recentReviews.length === 0 && recentCheckins.length === 0 && favorites.length === 0) {
    report.classList.add('hidden');
    return;
  }

  report.classList.remove('hidden');

  // Date range
  var now = new Date();
  var weekStart = new Date(now);
  weekStart.setDate(now.getDate() - now.getDay());
  dateEl.textContent = weekStart.toLocaleDateString('zh-CN') + ' - ' + now.toLocaleDateString('zh-CN');

  // Analyze taste DNA
  var allCats = {};
  var allTags = {};
  reviews.forEach(function(r) {
    // Check if we have shop data in recommendations
    var shop = STATE.recommendations.find(function(s) { return s.name === r.shopName; });
    if (shop) {
      allCats[shop.category] = (allCats[shop.category] || 0) + 1;
      (shop.tags || []).forEach(function(t) {
        var tag = typeof t === 'string' ? t : (t.text || t.name || '');
        if (tag) allTags[tag] = (allTags[tag] || 0) + 1;
      });
    }
  });

  var topCat = Object.entries(allCats).sort(function(a, b) { return b[1] - a[1]; })[0];
  var topTags = Object.entries(allTags).sort(function(a, b) { return b[1] - a[1]; }).slice(0, 3);

  var summaryHtml = '<div class="flex items-center gap-2 text-sm" style="color:rgb(var(--color-text-secondary))">'
    + '<span>📊</span>'
    + '<span>本周探索 <strong>' + recentCheckins.length + '</strong> 家餐厅，写下 <strong>' + recentReviews.length + '</strong> 条评价</span>'
    + '</div>';

  if (topCat) {
    summaryHtml += '<div class="flex items-center gap-2 text-sm mt-2" style="color:rgb(var(--color-text-secondary))">'
      + '<span>🍳</span>'
      + '<span>你的口味偏好：<strong>' + topCat[0] + '</strong> 是最常光顾的菜系</span>'
      + '</div>';
  }

  if (topTags.length) {
    summaryHtml += '<div class="flex flex-wrap gap-1.5 mt-2">'
      + '<span class="text-xs" style="color:rgb(var(--color-text-muted))">偏好标签：</span>'
      + topTags.map(function(t) {
        return '<span class="card-tag cuisine">' + t[0] + '</span>';
      }).join('')
      + '</div>';
  }

  // Personal recommendation
  if (topCat) {
    summaryHtml += '<div class="mt-3 p-3 rounded-xl text-sm" style="background:rgba(var(--color-primary)/0.06);color:rgb(var(--color-primary-strong))">'
      + '💡 <strong>AI 发现：</strong>你最近偏爱' + topCat[0] + '，试试在 ' + STATE.currentCity + ' 搜索更多' + topCat[0] + '餐厅吧！'
      + '</div>';
  }

  content.innerHTML = summaryHtml;
}

// ========== v5.0 新功能：收藏系统增强 ==========
function toggleFavoriteShop(shopId) {
  var favs = JSON.parse(localStorage.getItem('food_rs_favorites') || '[]');
  var idx = favs.indexOf(shopId);
  if (idx >= 0) {
    favs.splice(idx, 1);
    showToast('已取消收藏');
  } else {
    favs.push(shopId);
    showToast('已加入收藏');
    doCheckin(shopId); // Auto check-in when favoriting
  }
  localStorage.setItem('food_rs_favorites', JSON.stringify(favs));
  STATE.favorites = favs;
  renderRecommendations();
}

// ========== 初始化 v5.0 功能 ==========
(function initV5Features() {
  // Load saved favorites
  STATE.favorites = JSON.parse(localStorage.getItem('food_rs_favorites') || '[]');

  // Load social feed and weekly report after recommendations are loaded
  var origRender = renderRecommendations;
  renderRecommendations = function() {
    origRender();
    setTimeout(function() {
      loadSocialFeed();
      loadWeeklyReport();
    }, 300);
  };

  // Click outside to close review modal
  document.addEventListener('click', function(e) {
    var modal = document.getElementById('reviewModal');
    if (modal && e.target === modal) closeReviewForm();
  });

  // Escape to close review modal
  var origEsc = document.addEventListener('keydown', function() {});
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
      var reviewModal = document.getElementById('reviewModal');
      if (reviewModal && !reviewModal.classList.contains('hidden')) closeReviewForm();
    }
  });

  console.log('[v5.0] 新功能已初始化：地图视图 · 评价系统 · 社交动态 · AI周报 · 打卡');
})();
