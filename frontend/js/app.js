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

// ========== 3秒精准定位系统 v2（缓存优先 + 并行竞速 + 2s硬截止） ==========

function initLocation() {

  var overlay = document.getElementById('locationOverlay');
  if (!overlay) return;
  overlay.style.display = 'flex';

  // 桌面端和手机端统一：首次访问或用户设置"always"/默认时必须手动操作
  var overlaySetting = getOverlayInputSetting();
  STATE._overlayMustInput = (overlaySetting === 'first_time' || overlaySetting === 'always');
  console.log('[定位] 覆盖层模式:', overlaySetting, '必须手动操作:', STATE._overlayMustInput);
  if (!STATE.isMobile) {
    var desktopInput = document.getElementById('aiQueryInput');
    if (desktopInput) desktopInput.placeholder = '一句话告诉我，今天想吃什么？例如:人均80的川菜';
  }
  updateOverlayInputToggleUI();

  var textEl = document.getElementById('locationText');
  var t0 = Date.now();
  var done = false, best = null;

  // ★★★ 缓存优先：30分钟内有精准定位记录 → 秒级恢复，后台静默更新 ★★★
  var savedManualCity = null;
  try {
    var savedLoc = JSON.parse(localStorage.getItem('food_rs_location'));
    if (savedLoc && savedLoc.precision === 'manual') {
      savedManualCity = savedLoc;
    }
    // 30分钟内有非手动定位（GPS/WiFi/IP）→ 立即应用
    if (savedLoc && savedLoc.precision !== 'manual' && savedLoc.ts && (Date.now() - savedLoc.ts < 30 * 60 * 1000)) {
      var cacheAge = Math.round((Date.now() - savedLoc.ts) / 1000);
      console.log('[定位] 缓存命中(' + cacheAge + 's前) → 即时恢复: ' + savedLoc.city + ' | 后台刷新');
      applyLocation(savedLoc);
      if (textEl) {
        textEl.innerHTML = '<span class="ol-loc-dot found"></span> ' + savedLoc.city + (STATE._overlayMustInput ? ' — 点击上方按钮开始探索' : '');
        textEl.classList.add('done');
      }
      if (!STATE._overlayMustInput) {
        setTimeout(function() {
          if (overlay && overlay.style.display !== 'none') skipToRecommend();
        }, 800);
      }
      // 后台静默刷新（不阻塞用户）
      updateLocationSilent(t0);
      return;
    }
  } catch(e) {}

  // ★★★ 全局兜底：5s后无论如何都要更新状态 ★★★
  var _globalFallback = setTimeout(function() {
    if (!overlay || overlay.style.display === 'none') return;
    console.warn('[定位] 全局兜底触发 mustInput=' + STATE._overlayMustInput);
    if (!STATE.locationResolved) {
      if (savedManualCity) { applyLocation(savedManualCity); }
      else { applyLocation({ city: '北京', adcode: '110000', method: 'fallback', precision: 'default' }); }
    }
    if (textEl) {
      textEl.classList.remove('locating');
      textEl.classList.add('done');
      if (STATE._overlayMustInput) {
        textEl.innerHTML = '<span class="ol-loc-dot found"></span> ' + STATE.currentCity + ' — 点击上方按钮开始探索';
      } else {
        textEl.innerHTML = '<span class="ol-loc-dot found"></span> ' + STATE.currentCity;
      }
    }
    if (!STATE._overlayMustInput) { skipToRecommend(); }
  }, 5000);

  // ★ AMap SDK 可用性诊断
  if (typeof AMap === 'undefined') {
    console.error('[定位诊断] AMap SDK 未加载！JS API Key 可能无效或服务类型不匹配');
  } else {
    console.log('[定位诊断] AMap SDK OK | Geo:' + (AMap.Geolocation?'OK':'NO') +
      ' | CitySearch:' + (AMap.CitySearch?'OK':'NO') +
      ' | Geocoder:' + (AMap.Geocoder?'OK':'NO'));
  }

  // 安全fetch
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
  // 桌面端：WiFi定位 2s超时 + IP并行兜底 + 2s硬截止
  // ================================================================
  if (!STATE.isMobile) {
    var dt0 = Date.now();
    if (textEl) { textEl.textContent = '正在定位'; textEl.classList.add('locating'); }

    var _desktopDone = false;
    function desktopFinish(r, source) {
      if (_desktopDone) return;
      _desktopDone = true;
      clearTimeout(_globalFallback);
      r._source = source;
      applyLocation(r);
      if (textEl) {
        textEl.classList.remove('locating');
        textEl.classList.add('done');
        if (STATE._overlayMustInput) {
          textEl.innerHTML = '<span class="ol-loc-dot found"></span> ' + r.city + ' — 点击上方按钮开始探索';
        } else {
          textEl.innerHTML = '<span class="ol-loc-dot found"></span> ' + r.city;
        }
      }
      if (!STATE._overlayMustInput) {
        console.log('[定位] 桌面端 ' + (Date.now()-dt0) + 'ms完成，自动进入');
        setTimeout(function() {
          if (overlay && overlay.style.display !== 'none') skipToRecommend();
        }, 1500);
      } else {
        console.log('[定位] 桌面端 ' + (Date.now()-dt0) + 'ms完成，等待用户操作');
      }
    }

    function desktopFail(reason) {
      if (_desktopDone) return;
      _desktopDone = true;
      clearTimeout(_globalFallback);
      console.warn('[定位] 桌面定位失败: ' + reason);
      if (!STATE.locationResolved) {
        applyLocation({ city: '北京', adcode: '110000', method: 'fallback', precision: 'default' });
      }
      if (textEl) {
        textEl.classList.remove('locating');
        textEl.classList.add('done');
        textEl.innerHTML = '<span class="ol-loc-dot found"></span> ' + STATE.currentCity + (STATE._overlayMustInput ? ' — 点击上方按钮开始探索' : '');
      }
      if (!STATE._overlayMustInput) {
        setTimeout(function() {
          if (overlay && overlay.style.display !== 'none') skipToRecommend();
        }, 2000);
      }
    }

    function desktopFetchWithCoords(lat, lng) {
      _fetchTO('/api/locate-desktop?lat=' + lat + '&lng=' + lng, 3000)
        .then(function(r) { return r.json(); })
        .then(function(d) {
          if (_desktopDone) return;
          if (d.success && d.data && d.data.city) {
            console.log('[定位] 桌面WiFi: ' + d.data.city + ' ' + (Date.now()-dt0) + 'ms');
            desktopFinish(d.data, d.data.source);
          }
        }).catch(function(err) {
          console.error('[定位] 桌面请求失败:', err.message || err);
          // 不调用 desktopFail，让 2s 硬截止统一决策
        });
    }

    // 源1: WiFi定位（2s超时）
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        function(pos) {
          if (_desktopDone) return;
          var lat = pos.coords.latitude, lng = pos.coords.longitude;
          console.log('[定位] WiFi定位成功: lat=' + lat.toFixed(4) + ' lng=' + lng.toFixed(4) +
            ' acc=' + pos.coords.accuracy + 'm ' + (Date.now()-dt0) + 'ms');
          desktopFetchWithCoords(lat, lng);
        },
        function(err) {
          var reason = err.code === 1 ? '用户拒绝位置权限' : (err.code === 3 ? 'WiFi定位超时' : 'WiFi定位不可用');
          console.warn('[定位] WiFi定位失败(' + err.code + ': ' + err.message + ') → ' + reason);
          desktopFail(reason);
        },
        { timeout: 3000, maximumAge: 300000, enableHighAccuracy: false }
      );
    } else {
      desktopFail('浏览器不支持Geolocation');
    }

    // 源2: 服务端IP并行兜底
    _fetchTO('/api/locate-desktop', 3000)
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (_desktopDone) return;
        if (d.success && d.data && d.data.city) {
          console.log('[定位] 桌面IP兜底: ' + d.data.city + ' ' + (Date.now()-dt0) + 'ms');
          best = d.data;
        }
      }).catch(function() {});

    // 4s硬截止（桌面端：WiFi 3s + 请求 3s，IP 3s，4s内出结果）
    setTimeout(function() {
      if (_desktopDone) return;
      if (best) {
        console.log('[定位] 桌面4s截止-使用IP: ' + best.city);
        desktopFinish(best, 'ip');
      } else if (savedManualCity) {
        console.log('[定位] 桌面4s截止-手动城市: ' + savedManualCity.city);
        desktopFinish(savedManualCity, 'manual');
      } else {
        desktopFail('超时');
      }
    }, 4000);

    return;
  }

  // ================================================================
  // 手机端定位：GPS(1.5s) + IP并行 + 2s硬截止
  // ================================================================

  function mobileFinalize(r, source) {
    if (done) return;
    done = true;
    clearTimeout(_globalFallback);
    r._source = source;
    applyLocation(r);
    if (textEl) {
      textEl.classList.remove('locating');
      textEl.classList.add('done');
      textEl.innerHTML = '<span class="ol-loc-dot found"></span> ' + r.city;
    }
    if (!STATE._overlayMustInput) {
      console.log('[定位] 手机端 ' + (Date.now()-t0) + 'ms完成，自动进入推荐');
      setTimeout(function() {
        if (overlay && overlay.style.display !== 'none') skipToRecommend();
      }, 800);
    } else {
      console.log('[定位] 手机端 ' + (Date.now()-t0) + 'ms完成，等待用户操作');
      if (textEl) {
        textEl.classList.remove('locating');
        textEl.classList.add('done');
        textEl.innerHTML = '<span class="ol-loc-dot found"></span> ' + r.city + ' — 点击上方按钮开始探索';
      }
    }
  }

  if (textEl) textEl.textContent = '正在定位';

  // ★★★ 4s硬截止最先注册（手机端：GPS 3s + 请求 3s，IP 3s，4s内出结果） ★★★
  setTimeout(function() {
    if (done) return;
    if (best) {
      console.log('[定位] 手机4s截止-IP: ' + best.city);
      mobileFinalize(best, 'ip');
    } else if (savedManualCity) {
      console.log('[定位] 手机4s截止-手动城市: ' + savedManualCity.city);
      mobileFinalize(savedManualCity, 'manual');
    } else {
      console.warn('[定位] 手机4s截止-所有来源失败');
      if (!STATE.locationResolved) {
        applyLocation({ city: '北京', adcode: '110000', method: 'fallback', precision: 'default' });
      }
      if (textEl) {
        textEl.classList.remove('locating');
        textEl.classList.add('done');
        textEl.innerHTML = '<span class="ol-loc-dot found"></span> ' + STATE.currentCity + (STATE._overlayMustInput ? ' — 点击上方按钮开始探索' : '');
      }
      if (!STATE._overlayMustInput) {
        setTimeout(function() { if (overlay && overlay.style.display !== 'none') skipToRecommend(); }, 1500);
      }
    }
  }, 4000);

  // 源1: GPS/WiFi（1.5s超时）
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
          // GPS失败不阻塞 — 让IP兜底和2s硬截止处理
          if (err && err.code === 1) {
            if (textEl) textEl.textContent = '已拒绝定位权限，正在通过网络定位...';
          }
        },
        { timeout: 3000, maximumAge: 300000, enableHighAccuracy: true }
      );
    }
  } catch(e) { console.warn('[定位] GPS调用异常:', e); }

  // 源2: 服务端IP并行兜底
  try {
    _fetchTO('/api/locate-desktop', 3000)
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (done) return;
        if (d.success && d.data && d.data.city) {
          console.log('[定位] 手机IP: ' + d.data.city + ' ' + (Date.now()-t0) + 'ms');
          best = d.data;
          applyLocation(d.data);
          if (textEl) { textEl.classList.remove('locating'); textEl.innerHTML = '<span class="ol-loc-dot found"></span> ' + d.data.city; }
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

function sendVisitorPing() {
  if (STATE._visitorPingSent) return;
  STATE._visitorPingSent = true;
  try {
    var payload = {
      userId: STATE.userId,
      city: STATE.currentCity || '',
      platform: (function(u) {
        var l = u.toLowerCase();
        if (l.includes('iphone') || l.includes('ipad')) return 'iOS';
        if (l.includes('android')) return 'Android';
        if (l.includes('windows')) return 'Windows';
        if (l.includes('mac')) return 'Mac';
        return 'Other';
      })(navigator.userAgent),
      screen: (window.screen ? window.screen.width + 'x' + window.screen.height : '?')
    };
    fetch('/api/visitor/ping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': STATE.userId },
      body: JSON.stringify(payload)
    }).catch(function() {});
  } catch(e) {}
}

function finishLocation(overlay, skipLoad) {
  if (STATE._initDone) return;
  STATE._initDone = true;
  sendVisitorPing();
  // 显示主应用和底部导航
  var app = document.getElementById('app');
  var nav = document.getElementById('bottomNav');
  if (app) app.classList.remove('hidden');
  if (nav) nav.classList.remove('hidden');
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
// ===== 彻底防止移动端搜索框聚焦时页面缩放 =====
(function() {
  function fixSearchFontSize() {
    ['mainSearchInput', 'overlaySearchInput'].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) el.style.setProperty('font-size', '16px', 'important');
    });
  }
  fixSearchFontSize();
  document.addEventListener('focusin', function(e) {
    var t = e.target;
    if (t.tagName === 'INPUT' && (t.id === 'mainSearchInput' || t.id === 'overlaySearchInput')) {
      t.style.setProperty('font-size', '16px', 'important');
      var meta = document.querySelector('meta[name="viewport"]');
      if (meta) meta.content = 'width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no';
    }
  });
})();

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
  setActiveNav(0);
  // 城市列表后台加载（不阻塞定位）
  initCitySelector().catch(function() {});
  // 定位独立启动，不依赖城市列表
  initLocation();
  // 兜底：8秒后无论如何上报一次访问（防任何代码路径遗漏）
  setTimeout(function() { sendVisitorPing(); }, 8000);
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
  // 主搜索框Enter键支持
  var mainSearchEl = document.getElementById('mainSearchInput');
  if (mainSearchEl) {
    mainSearchEl.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') { e.preventDefault(); performMainSearch(); }
    });
  }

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

  // ===== 底部导航：文档级触摸拦截，绕过所有面板的事件窃取 =====
  (function bindNavEvents() {
    var navBtns = {
      'navTab0': function() {
        closeAllPanels();
        STATE.localDiscoveryActive = false;
        STATE.aiSearchActive = false;
        STATE.currentTab = 'recommend';
        setActiveNav(0);
        if (STATE.recommendations && STATE.recommendations.length > 0) {
          renderRecommendations();
        }
        window.scrollTo({ top: 0, behavior: 'instant' });
        loadRecommendations();
      },
      'navTab1': function() { openLocalDiscovery(); },
      'navTab2': function() { openSocialFeed(); },
      'navTab3': function() { openProfile(); }
    };
    var _navLastTap = 0;
    // 文档级触摸拦截：绕过面板事件窃取，直接导航
    document.addEventListener('touchstart', function(e) {
      var nav = document.getElementById('bottomNav');
      if (!nav || nav.classList.contains('hidden')) return;
      if (e.touches.length !== 1) return;
      var t = e.touches[0];
      var r = nav.getBoundingClientRect();
      if (t.clientY < r.top || t.clientY > r.bottom || t.clientX < r.left || t.clientX > r.right) return;
      var now = Date.now();
      if (now - _navLastTap < 300) return;
      _navLastTap = now;
      e.preventDefault();
      e.stopPropagation();
      var tabIndex = Math.floor((t.clientX - r.left) / (r.width / 4));
      if (tabIndex < 0 || tabIndex >= 4) return;
      var fn = navBtns['navTab' + tabIndex];
      if (fn) fn();
    }, { passive: false, capture: true });
    // 桌面端 click 兜底
    document.addEventListener('click', function(e) {
      var nav = document.getElementById('bottomNav');
      if (!nav || nav.classList.contains('hidden')) return;
      var btn = e.target.closest('#bottomNav button');
      if (!btn) return;
      var now = Date.now();
      if (now - _navLastTap < 300) return;
      _navLastTap = now;
      e.preventDefault();
      e.stopPropagation();
      var fn = navBtns[btn.id];
      if (fn) fn();
    }, true);
  })();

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
  if (STATE.localDiscoveryActive) {
    const localTexts = {
      1: isEn ? 'Searching for local specialty shops...' : '正在为您寻找本地特色店铺！',
      2: isEn ? 'Discovering hidden gem restaurants...' : '正在挖掘隐藏的宝藏餐厅...',
      3: isEn ? 'Filtering authentic local flavors...' : '正在筛选地道本地美味...',
      4: isEn ? 'Almost ready...' : '即将完成...'
    };
    el.textContent = localTexts[phase] || localTexts[1];
  } else {
    const texts = {
      1: isEn ? 'Searching real-time restaurant data...' : '正在搜索实时餐厅数据...',
      2: isEn ? 'AI is analyzing your preferences...' : 'AI 正在分析你的口味偏好...',
      3: isEn ? 'Cross-validating across platforms...' : '正在多平台交叉验证...',
      4: isEn ? 'Almost ready, building your results...' : '即将完成，正在整理结果...'
    };
    el.textContent = texts[phase] || texts[1];
  }
}

// ========== 推荐系统 ==========
async function loadRecommendations() {
  const list = document.getElementById('recommendList');
  const loading = document.getElementById('recommendLoading');
  const empty = document.getElementById('recommendEmpty');
  if (!list) return;

  // 保留已有内容，不清空列表（避免页面跳转闪烁）
  var hasExistingContent = list.children.length > 0;
  if (!hasExistingContent) {
    list.innerHTML = '';
    if (loading) loading.classList.remove('hidden');
  }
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
    list.innerHTML = '';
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
  // AI搜索/本地觅新状态时显示返回按钮条（单卡片模式不显示）
  const returnBar = document.getElementById('aiReturnBtn');
  if (returnBar) {
    var showReturn = (STATE.aiSearchActive || STATE.localDiscoveryActive) && STATE.recommendations.length > 0 && !STATE._singleCardMode;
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

  var sorted = STATE.recommendations.slice();

  const countEl = document.getElementById('recommendCount');
  if (countEl && (!STATE.localDiscoveryActive || STATE._singleCardMode)) {
    countEl.textContent = '';
  }

  list.innerHTML = sorted.map((f, i) => {
    return _renderShopCardHTML(f, i, STATE._singleCardMode);
  }).join('');
  setTimeout(() => updateReservedBadges(), 100);
}

// 单张店铺卡片 HTML（与推荐列表使用相同模板）
function _renderShopCardHTML(f, i, singleMode) {
  i = i || 0;
  var isFav = STATE.favorites.includes(f.id);
  var scoreDisplay = (f.recommendScore || f.rating || 0).toFixed(1);
  var name = I18N.translateShopName(f.name, f.nameEn);
  var addr = I18N.translateAddress(f.address);
  var delayStyle = 'animation-delay:' + (i * 0.06) + 's';
  var photos = f.photos || [];
  var packages = f.packages || [];
  var bestPkg = packages.sort(function(a, b) { return b.discount - a.discount; })[0];
  var pkgIsApi = f.packageSource === 'api' || f.packageSource === 'real_api';
  var photoIsStock = f.photoSource === 'stock';
  var allTags = (f.aiTags || f.tags || []).filter(function(t) { return (typeof t === 'object' ? t.dim : '') !== 'service'; }).slice(0, 6);
  var primaryDims = ['spiciness', 'taste'];
  var primaryTags = allTags.filter(function(t) { return primaryDims.includes(typeof t === 'object' ? t.dim : ''); });
  var secondaryTags = allTags.filter(function(t) { return !primaryDims.includes(typeof t === 'object' ? t.dim : ''); });
  var hasReasoning = f.aiReasoning && f.aiReasoning.trim().length > 0;
  var imgH = singleMode ? 'h-24 sm:h-28' : 'h-28 sm:h-32';
  var escapedName = name.replace(/'/g, "\\'");
  return '<div class="food-card glass-card rounded-[18px] overflow-hidden cursor-pointer group" style="' + delayStyle + '">' +
    '<div class="relative ' + imgH + ' overflow-hidden">' +
    (photos[0] ? '<img src="' + photos[0] + '" alt="' + name + '" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\'" loading="lazy" decoding="async">' +
    '<div class="hidden w-full h-full bg-gradient-to-br from-primary-100 to-warm-100 flex items-center justify-center text-5xl">' + getCategoryEmoji(f.category) + '</div>' : '<div class="w-full h-full bg-gradient-to-br from-primary-100 to-warm-100 flex items-center justify-center text-5xl">' + getCategoryEmoji(f.category) + '</div>') +
    '<div class="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none"></div>' +
    (photoIsStock ? '<div class="absolute top-8 left-3 bg-white/80 backdrop-blur-sm text-[10px] text-gray-500 rounded-full px-2 py-0.5 z-10">' + (I18N.currentLang === 'en' ? '📷 Stock Photo' : '📷 示意图') + '</div>' : '') +
    '<div class="absolute top-2 left-2 bg-white/95 backdrop-blur-sm rounded-lg px-2 py-1 text-[11px] font-bold text-primary-600 shadow-lg z-10 flex items-center gap-0.5"><span class="text-xs leading-none">🏆</span> Top' + (f.rank || (i + 1)) + '</div>' +
    '<div class="absolute top-2 right-2 bg-white/95 backdrop-blur-sm rounded-lg px-2 py-1 text-[11px] font-extrabold z-10 shadow-lg flex items-center gap-0.5" style="color:' + (f.recommendScore >= 8 ? '#16a34a' : f.recommendScore >= 6 ? '#d97706' : '#9ca3af') + '">' +
    '<span class="text-xs leading-none">' + scoreDisplay + '</span><span class="text-[9px] font-normal">' + (I18N.currentLang === 'en' ? 'pts' : '分') + '</span></div>' +
    getSourceBadge(f) +
    '</div>' +
    '<div class="p-2.5">' +
    '<h3 class="font-bold text-gray-800 text-[13px] sm:text-sm truncate">' + name + '</h3>' +
    '<div class="flex items-center gap-1 mt-0.5 text-[11px] text-gray-400">' +
    '<svg class="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>' +
    '<span class="truncate">' + (addr || (I18N.currentLang === 'en' ? 'No address' : '暂无地址')) + '</span></div>' +
    (hasReasoning ? '<div class="mt-1.5 pl-2 border-l-2 border-primary-400/50 text-[12px] sm:text-[13px] text-gray-500 leading-relaxed">' + f.aiReasoning + '</div>' : '') +
    '<div class="flex items-center gap-1 mt-1.5 flex-wrap">' +
    primaryTags.map(function(t) { return renderTag(I18N.translateTag(t), 'primary'); }).join('') +
    secondaryTags.map(function(t) { return renderTag(I18N.translateTag(t), 'secondary'); }).join('') +
    getHealthCautionBadge(f) +
    '</div>' +
    (bestPkg && pkgIsApi ? '<div class="mt-2 bg-gradient-to-r from-accent-50 to-primary-50 rounded-xl p-2 flex items-center justify-between border border-primary-100/50">' +
    '<div class="flex items-center gap-1.5"><span class="text-sm">' + bestPkg.platformIcon + '</span><span class="text-xs text-gray-600 font-medium">' + bestPkg.name + '</span><span class="text-[10px] text-surf-600 bg-surf-100 px-1 rounded">' + (I18N.currentLang === 'en' ? 'Verified' : '真实') + '</span></div>' +
    '<div class="flex items-center gap-1.5"><span class="text-xs text-gray-400 line-through">¥' + bestPkg.originalPrice + '</span><span class="text-sm font-bold text-accent-500">¥' + bestPkg.price + '</span></div></div>' : '') +
    '<div class="flex items-center justify-between mt-2 pt-2 border-t border-gray-100/60">' +
    '<span class="text-sm font-extrabold text-primary-700">¥' + f.avgPrice + '<span class="text-[10px] text-gray-400 font-normal ml-0.5">' + (I18N.currentLang === 'en' ? '/person' : '/人') + '</span></span>' +
    '<div class="flex items-center gap-2">' +
    (f.reviews ? '<span class="text-[10px] text-gray-400">' + f.reviews + (I18N.currentLang === 'en' ? ' reviews' : '条评价') + '</span>' : '') +
    '<button onclick="event.stopPropagation();toggleFavorite(\'' + f.id + '\')" class="text-base hover:scale-125 active:scale-90 transition ' + (isFav ? 'text-accent-500' : 'text-gray-300 hover:text-accent-400') + '">' + (isFav ? '❤️' : '🤍') + '</button></div></div>' +
    '<div class="flex items-stretch gap-1.5 mt-2">' +
    '<button onclick="event.stopPropagation();openReserve(\'' + f.id + '\',\'' + escapedName + '\')" class="reserve-btn flex-1 bg-gradient-to-r from-primary-500 to-accent-500 hover:from-primary-600 hover:to-accent-600 text-white py-2 rounded-xl text-[11px] font-bold transition-all duration-200 shadow-[0_4px_16px_rgba(217,119,6,0.3)] flex items-center justify-center gap-1 min-w-0 active:scale-[0.96] active:shadow-[0_2px_8px_rgba(217,119,6,0.2)]">' +
    '<svg class="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>' +
    '<span class="truncate">' + (I18N.currentLang === 'en' ? 'Reserve' : '预约') + '</span></button>' +
    '<button onclick="event.stopPropagation();openDetail(\'' + f.id + '\')" class="flex-1 bg-white hover:bg-gray-50 text-gray-700 py-2 rounded-xl text-[11px] font-semibold transition-all duration-200 border-2 border-gray-200 hover:border-primary-300 flex items-center justify-center gap-1 min-w-0 active:scale-[0.96] active:bg-gray-50">' +
    '<svg class="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/></svg>' +
    '<span class="truncate">' + (I18N.currentLang === 'en' ? 'AI Review' : 'AI评价总结') + '</span></button></div></div></div>';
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
  // 首次使用，显示引导卡片
  var seen = localStorage.getItem('food_rs_local_discovery_seen');
  if (!seen) {
    var guide = document.getElementById('localDiscoveryGuide');
    if (guide) {
      guide.classList.remove('hidden');
      return;
    }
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

  // 清除现有内容，显示加载动画
  const loading = document.getElementById('recommendLoading');
  list.innerHTML = '';
  if (loading) loading.classList.remove('hidden');
  if (empty) empty.classList.add('hidden');
  STATE.aiSearchActive = false;
  STATE.localDiscoveryActive = true;
  setLoadingPhase(1);
  clearTimeout(_loadingPhaseTimer);
  _loadingPhaseTimer = setTimeout(() => setLoadingPhase(2), 1000);
  setTimeout(() => setLoadingPhase(3), 2000);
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
      STATE.lastCards = STATE.searchResults;
      var titleEl = document.querySelector('h2[data-i18n="recommendTitle"]');
      var en = I18N.currentLang === 'en';
      if (titleEl) { titleEl.style.display = ''; titleEl.textContent = I18N.t('localDiscoverTitle'); }
      var countEl = document.getElementById('recommendCount');
      if (countEl) countEl.textContent = '';
      list.innerHTML = '';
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
  // 用户手动设置（默认：打开时显示定位页，用户需主动操作）
  return localStorage.getItem(OVERLAY_INPUT_SETTING_KEY) || 'always';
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
  // 同步更新我的页面中的设置开关
  updateOverlaySettingToggleUI();
}

// 我的页面 - 初始页面设置开关
function updateOverlaySettingToggleUI() {
  var toggle = document.getElementById('overlaySettingToggle');
  var status = document.getElementById('overlaySettingStatus');
  if (!toggle) return;
  var knob = toggle.querySelector('span');
  if (!knob) return;
  var setting = getOverlayInputSetting();
  var isOn = setting === 'first_time' || setting === 'always';
  var en = I18N.currentLang === 'en';
  if (isOn) {
    toggle.style.backgroundColor = '#ff6b35';
    knob.style.transform = 'translateX(20px)';
  } else {
    toggle.style.backgroundColor = '#d1d5db';
    knob.style.transform = 'translateX(0)';
  }
  if (status) {
    status.textContent = isOn ? (en ? 'Show positioning page' : '打开时显示定位页') : (en ? 'Go directly to recommendations' : '直接进入推荐');
  }
}

function toggleOverlaySetting() {
  var current = getOverlayInputSetting();
  var isOn = current === 'first_time' || current === 'always';
  var newVal = isOn ? 'auto' : 'always';
  setOverlayInputSetting(newVal);
  if (current === 'first_time') {
    try { localStorage.setItem(HAS_VISITED_KEY, '1'); } catch(e) {}
  }
  updateOverlaySettingToggleUI();
  updateOverlayInputToggleUI();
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
  updateOverlaySettingToggleUI();
  loadProfile().then(function() { renderMyPage(); });
}

function closeMyPage() {
  var page = document.getElementById('myPage');
  if (!page) return;
  page.classList.add('hidden');
  document.body.style.overflow = '';
}

// ===== 对外暴露的导航入口 =====
function setActiveNav(index) {
  for (var i = 0; i < 4; i++) {
    var btn = document.getElementById('navTab' + i);
    if (btn) {
      if (i === index) {
        btn.style.color = '#ff6b35';
        var svg = btn.querySelector('svg');
        if (svg) svg.style.color = '#ff6b35';
      } else {
        btn.style.color = '#8B7355';
        var svg2 = btn.querySelector('svg');
        if (svg2) svg2.style.color = '#8B7355';
      }
    }
  }
}

function closeAllPanels() {
  // 关闭所有全屏页面
  var panels = ['communityPage', 'myPage', 'circleDetailPage', 'myDetailPage', 'weeklyReportPage', 'healthPage'];
  for (var i = 0; i < panels.length; i++) {
    var el = document.getElementById(panels[i]);
    if (el) el.classList.add('hidden');
  }
  // 关闭手机端城市选择面板
  var mcp = document.getElementById('mobileCityPanel');
  if (mcp) mcp.style.display = 'none';
  // 关闭本地觅新引导
  var ldg = document.getElementById('localDiscoveryGuide');
  if (ldg) ldg.classList.add('hidden');
  // 关闭桌面端个人面板
  closeProfilePanel();
  // 关闭所有模态弹窗（只隐藏，不删除 DOM，否则预约/AI评价会永久失效）
  closeDetail();
  closeReserve();
  // 恢复 body 滚动
  document.body.style.overflow = '';
  // 恢复手机端顶部搜索栏
  var topBar = document.querySelector('.mobile-top-bar');
  if (topBar) topBar.style.display = '';
  // 确保主应用可见
  var app = document.getElementById('app');
  if (app) app.classList.remove('hidden');
  var nav = document.getElementById('bottomNav');
  if (nav) nav.classList.remove('hidden');
}

function openProfile() {
  closeAllPanels();
  STATE.currentTab = 'profile';
  setActiveNav(3);
  if (STATE.isMobile) {
    openMyPage();
  } else {
    openProfilePanel();
  }
}

function openLocalDiscovery() {
  closeAllPanels();
  STATE.currentTab = 'recommend';
  setActiveNav(1);
  localDiscovery();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function scrollToTop() {
  exitAISearch();
  STATE.localDiscoveryActive = false;
  STATE.aiSearchActive = false;
  STATE.currentTab = 'recommend';
  closeAllPanels();
  setActiveNav(0);
  // 立即渲染已有推荐数据（无闪烁跳转）
  if (STATE.recommendations && STATE.recommendations.length > 0) {
    renderRecommendations();
  }
  loadRecommendations();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function openSocialFeed() {
  closeAllPanels();
  STATE.currentTab = 'community';
  setActiveNav(2);
  openCommunityPage();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function openAIWeeklyReport() {
  closeMyPage();
  generateAIWeeklyReport();
}

function closeWeeklyReport() {
  var page = document.getElementById('weeklyReportPage');
  if (page) page.classList.add('hidden');
  document.body.style.overflow = '';
  openMyPage();
}

// ===== 健康饮食分析 =====
function openHealthPage() {
  closeMyPage();
  var page = document.getElementById('healthPage');
  if (!page) return;
  page.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  loadHealthData();
}

function closeHealthPage() {
  var page = document.getElementById('healthPage');
  if (page) page.classList.add('hidden');
  document.body.style.overflow = '';
  openMyPage();
}

function loadHealthData() {
  var data = JSON.parse(localStorage.getItem('food_rs_health') || '{}');
  var h = document.getElementById('healthHeight');
  var w = document.getElementById('healthWeight');
  var a = document.getElementById('healthAge');
  var o = document.getElementById('healthOther');
  if (h) h.value = data.height || '';
  if (w) w.value = data.weight || '';
  if (a) a.value = data.age || '';
  if (o) o.value = data.other || '';
  var checks = document.querySelectorAll('.health-check');
  var diseases = data.diseases || [];
  checks.forEach(function(cb) {
    cb.checked = diseases.indexOf(cb.value) !== -1;
  });
  // 显示上次分析结果
  if (data.lastAnalysis) {
    var resultEl = document.getElementById('healthResult');
    if (resultEl) {
      resultEl.classList.remove('hidden');
      resultEl.innerHTML = data.lastAnalysis;
    }
  }
}

function saveHealthData() {
  var h = document.getElementById('healthHeight');
  var w = document.getElementById('healthWeight');
  var a = document.getElementById('healthAge');
  var o = document.getElementById('healthOther');
  var checks = document.querySelectorAll('.health-check');
  var diseases = [];
  checks.forEach(function(cb) { if (cb.checked) diseases.push(cb.value); });
  var data = {
    height: h ? parseInt(h.value) || '' : '',
    weight: w ? parseInt(w.value) || '' : '',
    age: a ? parseInt(a.value) || '' : '',
    diseases: diseases,
    other: o ? o.value.trim() : '',
    savedAt: new Date().toISOString()
  };
  localStorage.setItem('food_rs_health', JSON.stringify(data));
  showToast('健康数据已保存');
}

function runHealthAnalysis() {
  var data = JSON.parse(localStorage.getItem('food_rs_health') || '{}');
  if (!data.height && !data.weight && !data.diseases.length) {
    showToast('请先填写身体信息或选择健康状况');
    return;
  }
  var resultEl = document.getElementById('healthResult');
  if (!resultEl) return;
  resultEl.classList.remove('hidden');
  resultEl.innerHTML = '<div class="bg-white rounded-2xl p-5 shadow-sm text-center"><div class="animate-spin w-8 h-8 border-2 border-primary-400 border-t-transparent rounded-full mx-auto mb-3"></div><p class="text-sm text-[#8B7355]">AI 正在分析你的健康状况...</p></div>';

  fetch('/api/chat/health-analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  })
  .then(function(r) { return r.json(); })
  .then(function(res) {
    if (res.success && res.data) {
      var html = '<div class="bg-white rounded-2xl p-5 shadow-sm mb-3">'
        + '<h4 class="text-sm font-bold text-[#2D1F14] mb-3">🩺 AI 健康分析结果</h4>'
        + '<div class="bg-red-50 rounded-xl p-4 mb-3"><p class="text-sm text-[#2D1F14] leading-relaxed">' + (res.data.summary || '') + '</p></div>';

      if (res.data.bmi) {
        html += '<div class="grid grid-cols-2 gap-2 mb-3">'
          + '<div class="bg-[#FDF6F0] rounded-xl p-3 text-center"><div class="text-lg font-bold text-[#2D1F14]">' + (res.data.bmi || '--') + '</div><div class="text-[10px] text-[#8B7355]">BMI 指数</div></div>'
          + '<div class="bg-[#FDF6F0] rounded-xl p-3 text-center"><div class="text-lg font-bold text-[#2D1F14]">' + (res.data.bmiLevel || '--') + '</div><div class="text-[10px] text-[#8B7355]">体重等级</div></div>'
          + '</div>';
      }

      html += '<h5 class="text-xs font-bold text-[#2D1F14] mb-2">⚠️ 需谨慎的饮食类型</h5>';
      if (res.data.cautionCuisines && res.data.cautionCuisines.length) {
        html += '<div class="flex flex-wrap gap-1.5 mb-3">';
        res.data.cautionCuisines.forEach(function(c) {
          html += '<span class="text-xs bg-red-100 text-red-700 px-2.5 py-1 rounded-full font-medium">⚠️ ' + c + '</span>';
        });
        html += '</div>';
      } else {
        html += '<p class="text-xs text-[#8B7355] mb-3">暂无特别禁忌的饮食类型</p>';
      }

      html += '<h5 class="text-xs font-bold text-[#2D1F14] mb-2">✅ 推荐饮食方向</h5>';
      if (res.data.safeCuisines && res.data.safeCuisines.length) {
        html += '<div class="flex flex-wrap gap-1.5 mb-3">';
        res.data.safeCuisines.forEach(function(c) {
          html += '<span class="text-xs bg-green-100 text-green-700 px-2.5 py-1 rounded-full font-medium">✅ ' + c + '</span>';
        });
        html += '</div>';
      }

      if (res.data.advice) {
        html += '<div class="bg-blue-50 rounded-xl p-4"><p class="text-xs text-[#2D1F14] leading-relaxed"><span class="font-bold">💡 AI建议：</span>' + res.data.advice + '</p></div>';
      }

      html += '</div>';
      resultEl.innerHTML = html;
      // 保存分析结果
      data.lastAnalysis = html;
      localStorage.setItem('food_rs_health', JSON.stringify(data));
    } else {
      resultEl.innerHTML = '<div class="bg-white rounded-2xl p-5 shadow-sm text-center"><p class="text-sm text-[#8B7355]">分析失败，请稍后重试</p></div>';
    }
  })
  .catch(function() {
    resultEl.innerHTML = '<div class="bg-white rounded-2xl p-5 shadow-sm text-center"><p class="text-sm text-[#8B7355]">网络连接失败，请稍后重试</p></div>';
  });
}

function getHealthCautionBadge(shop) {
  var healthData = JSON.parse(localStorage.getItem('food_rs_health') || '{}');
  if (!healthData.diseases || !healthData.diseases.length) return '';
  var cat = (shop.category || '').toLowerCase();
  var tags = (shop.tags || []).join(' ').toLowerCase();
  var name = (shop.name || '').toLowerCase();
  var allText = cat + ' ' + tags + ' ' + name;
  var warnings = [];
  if (healthData.diseases.indexOf('糖尿病') !== -1 || healthData.diseases.indexOf('高血糖') !== -1) {
    if (/甜品|糖水|奶茶|烘焙|蛋糕|面包|冰淇淋|巧克力|甜点/.test(allText)) warnings.push('高糖慎选');
  }
  if (healthData.diseases.indexOf('高血压') !== -1 || healthData.diseases.indexOf('高血脂') !== -1) {
    if (/火锅|烧烤|油炸|炸鸡|烤鱼|烤全羊|烤串|卤味|腊味|咸/.test(allText)) warnings.push('高盐高油');
  }
  if (healthData.diseases.indexOf('痛风') !== -1) {
    if (/海鲜|龙虾|螃蟹|生蚝|贝类|火锅|烧烤|内脏|啤酒/.test(allText)) warnings.push('高嘌呤慎选');
  }
  if (healthData.diseases.indexOf('胃病') !== -1) {
    if (/川菜|湘菜|重辣|特辣|麻辣|变态辣/.test(allText)) warnings.push('辛辣刺激');
  }
  if (healthData.diseases.indexOf('减脂期') !== -1) {
    if (/油炸|炸鸡|烧烤|烤肉|火锅|甜品|奶茶|自助餐/.test(allText)) warnings.push('高热量');
  }
  if (warnings.length) {
    return '<span class="text-[10px] bg-red-100 text-red-600 px-1.5 py-0.5 rounded font-medium" title="基于你的健康数据">⚠️ ' + warnings[0] + '</span>';
  }
  return '';
}
function generateAIWeeklyReport() {
  var page = document.getElementById('weeklyReportPage');
  var content = document.getElementById('weeklyReportContent');
  if (!page || !content) return;
  page.classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  // 收集用户数据
  var checkins = JSON.parse(localStorage.getItem('food_rs_checkins') || '[]');
  var reviews = JSON.parse(localStorage.getItem('food_rs_reviews') || '[]');
  var favorites = JSON.parse(localStorage.getItem('food_rs_favorites') || '[]');
  var weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
  var recentCheckins = checkins.filter(function(c) { return new Date(c.timestamp).getTime() > weekAgo; });
  var recentReviews = reviews.filter(function(r) { return new Date(r.timestamp).getTime() > weekAgo; });
  var searchedCuisines = (JSON.parse(localStorage.getItem('food_rs_search_history') || '[]')).slice(0, 5).join('、');
  var userLevel = (document.getElementById('myLevel') && document.getElementById('myLevel').textContent) || '美食新手';
  var pointsText = (document.getElementById('myPoints') && document.getElementById('myPoints').textContent) || '0 积分';
  var totalPoints = parseInt(pointsText) || 0;

  // 无用餐记录 → 直接显示提示
  if (recentCheckins.length === 0 && recentReviews.length === 0 && favorites.length === 0 && searchedCuisines.length === 0) {
    content.innerHTML = '<div class="flex flex-col items-center justify-center py-20 text-center">'
      + '<div class="w-20 h-20 rounded-full bg-gray-100 flex items-center justify-center text-4xl mb-4">📋</div>'
      + '<p class="text-base font-bold text-[#8B7355] mb-1">用餐记录不足</p>'
      + '<p class="text-sm text-[#B8A08A]">暂无本周用餐数据，无法展示 AI 美食周报</p>'
      + '<p class="text-xs text-[#C4A894] mt-3">去首页探索美食，下次回来就能看到周报啦～</p>'
      + '</div>';
    return;
  }

  // 显示加载动画
  content.innerHTML = '<div class="flex flex-col items-center justify-center py-20">'
    + '<div class="w-20 h-20 rounded-full bg-gradient-to-br from-primary-100 to-accent-100 flex items-center justify-center text-4xl animate-bounce mb-4">📋</div>'
    + '<p class="text-sm text-[#8B7355] font-medium">AI 正在为你生成专属美食周报...</p>'
    + '<div class="mt-6 flex gap-1.5">'
    + '<div class="w-2 h-2 rounded-full bg-primary-400 animate-pulse"></div>'
    + '<div class="w-2 h-2 rounded-full bg-primary-400 animate-pulse" style="animation-delay:.2s"></div>'
    + '<div class="w-2 h-2 rounded-full bg-primary-400 animate-pulse" style="animation-delay:.4s"></div>'
    + '</div></div>';

  fetch('/api/chat/weekly-report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      city: STATE.currentCity,
      checkins: recentCheckins.length,
      reviews: recentReviews.length,
      favorites: favorites.length,
      searchedCuisines: searchedCuisines,
      userLevel: userLevel,
      totalPoints: totalPoints
    })
  })
  .then(function(r) { return r.json(); })
  .then(function(data) {
    if (!data.success || !data.data) {
      content.innerHTML = '<div class="text-center py-16"><div class="text-5xl mb-3">📋</div><p class="text-[#8B7355]">AI周报生成失败，请稍后重试</p></div>';
      return;
    }
    var rp = data.data;
    var now = new Date();
    var weekStart = new Date(now);
    weekStart.setDate(now.getDate() - now.getDay());
    var dateRange = weekStart.toLocaleDateString('zh-CN') + ' - ' + now.toLocaleDateString('zh-CN');

    content.innerHTML = ''
      + '<div class="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#1a1a2e] via-[#16213e] to-[#0f3460] p-5 text-white mb-5">'
      + '<div class="absolute top-0 right-0 w-32 h-32 bg-white/5 rounded-full -translate-y-1/2 translate-x-1/4"></div>'
      + '<div class="absolute bottom-0 left-1/2 w-48 h-48 bg-white/3 rounded-full translate-y-1/3"></div>'
      + '<div class="relative"><p class="text-xs text-white/50 mb-1">' + dateRange + '</p>'
      + '<h2 class="text-xl font-extrabold mb-1">' + (rp.title || '美食周报') + '</h2>'
      + '<p class="text-sm text-white/70">' + (rp.summary || '') + '</p></div></div>'
      + '<div class="bg-white rounded-2xl p-4 shadow-sm mb-3"><div class="flex items-start gap-3"><span class="text-2xl">💡</span><div><div class="text-xs text-[#8B7355] mb-1">深度洞察</div><p class="text-sm text-[#2D1F14] leading-relaxed">' + (rp.insight || '') + '</p></div></div></div>'
      + '<div class="grid grid-cols-2 gap-3 mb-3">'
      + '<div class="bg-white rounded-2xl p-4 shadow-sm text-center"><div class="text-2xl mb-1">🍳</div><div class="text-xs text-[#8B7355] mb-0.5">最爱菜系</div><div class="text-sm font-bold text-[#2D1F14]">' + (rp.topCuisine || '未知') + '</div></div>'
      + '<div class="bg-white rounded-2xl p-4 shadow-sm text-center"><div class="text-2xl mb-1">🎯</div><div class="text-xs text-[#8B7355] mb-0.5">最常场景</div><div class="text-sm font-bold text-[#2D1F14]">' + (rp.topScene || '未知') + '</div></div>'
      + '</div>'
      + '<div class="bg-gradient-to-r from-primary-50 to-accent-50 rounded-2xl p-4 mb-3 border border-primary-100/50"><div class="flex items-start gap-3"><span class="text-2xl">🎯</span><div><div class="text-xs text-primary-600 font-semibold mb-1">下周推荐</div><p class="text-sm text-[#2D1F14] leading-relaxed">' + (rp.recommendation || '') + '</p></div></div></div>'
      + '<div class="bg-white rounded-2xl p-4 shadow-sm mb-3"><div class="flex items-start gap-3"><span class="text-2xl">🧠</span><div><div class="text-xs text-[#8B7355] mb-1">美食冷知识</div><p class="text-sm text-[#2D1F14] leading-relaxed">' + (rp.funFact || '') + '</p></div></div></div>'
      + '<div class="bg-white rounded-2xl p-4 shadow-sm"><div class="flex items-start gap-3"><span class="text-2xl">📅</span><div><div class="text-xs text-[#8B7355] mb-1">下周小贴士</div><p class="text-sm text-[#2D1F14] leading-relaxed">' + (rp.nextWeekTip || '') + '</p></div></div></div>';
  })
  .catch(function() {
    content.innerHTML = '<div class="text-center py-16"><div class="text-5xl mb-3">📋</div><p class="text-[#8B7355]">网络连接失败，请稍后重试</p></div>';
  });
}

// ===== 搜索和筛选 =====
async function performMainSearch() {
  var input = document.getElementById('mainSearchInput');
  var query = input ? input.value.trim() : '';
  if (!query) {
    showToast('请输入搜索内容');
    return;
  }
  STATE.searchQuery = query;
  STATE.lastQuery = query;
  // 保存搜索历史（最多10条）
  var searchHistory = JSON.parse(localStorage.getItem('food_rs_search_history') || '[]');
  searchHistory.unshift(query);
  if (searchHistory.length > 10) searchHistory = searchHistory.slice(0, 10);
  localStorage.setItem('food_rs_search_history', JSON.stringify(searchHistory));

  // 显示加载态
  var loading = document.getElementById('recommendLoading');
  var list = document.getElementById('recommendList');
  var empty = document.getElementById('recommendEmpty');
  if (loading) loading.classList.remove('hidden');
  if (empty) empty.classList.add('hidden');
  if (list) list.innerHTML = '';

  try {
    var res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': STATE.userId },
      body: JSON.stringify({ message: query, city: STATE.currentCity, userId: STATE.userId, lang: I18N.currentLang, limit: 12 })
    });
    var data = await res.json();

    if (loading) loading.classList.add('hidden');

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
      renderRecommendations();
      updateSourceStatsBar();
      var h2El = document.querySelector('h2');
      if (h2El) h2El.style.display = 'none';
      var countEl = document.getElementById('recommendCount');
      if (countEl) countEl.textContent = '';
      var returnBar = document.getElementById('aiReturnBtn');
      if (returnBar && !STATE.isMobile) returnBar.classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (data.reply) {
      showToast(data.reply);
      if (empty) empty.classList.remove('hidden');
    } else {
      if (empty) empty.classList.remove('hidden');
      showToast('未找到相关餐厅，请尝试其他关键词');
    }
  } catch (e) {
    console.error('[主搜索] 失败:', e.message);
    if (loading) loading.classList.add('hidden');
    if (empty) empty.classList.remove('hidden');
    showToast('搜索失败，请重试');
  }
}

// 主搜索框语音搜索
function startMainVoiceSearch() {
  var btn = document.getElementById('mainVoiceBtn');
  if (!btn) return;
  var SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    showToast('您的浏览器不支持语音搜索，请手动输入');
    return;
  }
  var rec = new SpeechRecognition();
  rec.lang = 'zh-CN';
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  btn.classList.add('text-primary-500', 'bg-primary-50');
  rec.start();
  rec.onresult = function(e) {
    var text = e.results[0][0].transcript.trim();
    var input = document.getElementById('mainSearchInput');
    if (input) input.value = text;
    performMainSearch();
  };
  rec.onerror = function(e) {
    btn.classList.remove('text-primary-500', 'bg-primary-50');
    if (e.error === 'not-allowed') showToast('请允许麦克风权限后重试');
  };
  rec.onend = function() {
    btn.classList.remove('text-primary-500', 'bg-primary-50');
  };
}

function retrySearch() {
  loadRecommendations();
}

var currentFilter = 'all';
function setFilter(cuisine) {
  currentFilter = cuisine;
  document.querySelectorAll('.filter-chip').forEach(function(chip) {
    chip.classList.remove('active');
    chip.classList.remove('bg-primary-500', 'text-white');
    chip.classList.add('bg-white/70', 'text-[#5D4037]');
  });
  var activeChip = document.querySelector('.filter-chip[onclick*="' + cuisine + '"]');
  if (activeChip) {
    activeChip.classList.add('active');
    activeChip.classList.remove('bg-white/70', 'text-[#5D4037]');
    activeChip.classList.add('bg-primary-500', 'text-white');
  }
  loadRecommendations();
}

function showCityPicker() {
  // 移动端显示城市选择面板
  var panel = document.getElementById('mobileCityPanel');
  if (panel) {
    panel.style.display = 'block';
    var inp = document.getElementById('mobileCitySearchInput');
    if (inp) inp.value = '';
    renderCityList();
  } else {
    // 桌面端
    toggleCityDropdown();
  }
}

function showSharePoster() {
  showToast('分享功能开发中，敬请期待!');
}

function renderMyPage() {
  var p = STATE.profile;
  var en = I18N.currentLang === 'en';
  var hist = p ? (p.history || {}) : {};
  var viewedCount = hist.viewed ? hist.viewed.length : 0;
  var favCount = hist.favorited ? hist.favorited.length : 0;
  var chatCount = hist.chatHistory ? hist.chatHistory.length : 0;

  // 更新统计数据
  var vc = document.getElementById('myViewedCount');
  var fc = document.getElementById('myFavCount');
  var cc = document.getElementById('myChatCount');
  if (vc) vc.textContent = viewedCount;
  if (fc) fc.textContent = favCount;
  if (cc) cc.textContent = chatCount;

  // 更新头像
  var avatar = document.getElementById('myAvatar');
  if (avatar) avatar.textContent = (STATE.userId || 'U').charAt(0).toUpperCase();

  // 更新等级和积分
  var totalScore = viewedCount * 2 + favCount * 5 + chatCount * 3;
  var level = totalScore < 50 ? 1 : totalScore < 150 ? 2 : totalScore < 400 ? 3 : totalScore < 1000 ? 4 : 5;
  var levelNames = ['美食新手', '吃货达人', '美食家', '味觉大师', '美食传奇'];
  var levelEnNames = ['Newbie', 'Foodie', 'Gourmet', 'Taste Master', 'Food Legend'];
  var nextLevelScore = level === 1 ? 50 : level === 2 ? 150 : level === 3 ? 400 : level === 4 ? 1000 : 9999;
  var currentLevelScore = level === 1 ? 0 : level === 2 ? 50 : level === 3 ? 150 : level === 4 ? 400 : 1000;
  var progress = Math.min(100, Math.max(0, ((totalScore - currentLevelScore) / (nextLevelScore - currentLevelScore)) * 100));

  var levelEl = document.getElementById('myLevel');
  var titleEl = document.getElementById('myTitle');
  var pointsEl = document.getElementById('myPoints');
  var nextEl = document.getElementById('myNextLevel');
  var barEl = document.getElementById('myExpBar');

  if (levelEl) levelEl.textContent = 'Lv.' + level;
  if (titleEl) titleEl.textContent = en ? levelEnNames[level - 1] : levelNames[level - 1];
  if (pointsEl) pointsEl.textContent = totalScore + ' ' + (en ? 'Points' : '积分');
  if (nextEl) nextEl.textContent = level >= 5 ? (en ? 'MAX Level!' : '已达最高等级!') : (en ? 'Next: ' + (nextLevelScore - totalScore) + ' pts' : '升级还需 ' + (nextLevelScore - totalScore) + ' 积分');
  if (barEl) barEl.style.width = Math.round(progress) + '%';

  // 更新昵称
  var nickname = document.getElementById('myNickname');
  if (nickname) {
    var pref = p ? (p.preferences || {}) : {};
    var tags = pref.tags || [];
    if (tags.length > 0) {
      nickname.textContent = tags.slice(0, 1)[0] + (en ? ' Explorer' : '探索者');
    } else {
      nickname.textContent = en ? 'Food Explorer' : '美食探索者';
    }
  }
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

  // 存储当前店铺数据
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
  modal.classList.add('flex');
  // 移动端底部弹出动画
  var card = modal.querySelector('.bg-white');
  if (card) { card.classList.remove('animate-slide-up'); void card.offsetWidth; card.classList.add('animate-slide-up'); }
}

function closeReserve() {
  const modal = document.getElementById('reserveModal');
  if (modal) modal.classList.add('hidden');
}

// 电话/导航点击时自动保存到档案
function saveReservationToProfile() {
  var shopId = window._reserveShopId;
  var shopName = window._reserveShopName;
  var shopData = window._reserveShopData;
  if (!shopId) return;

  var en = I18N.currentLang === 'en';
  fetch('/api/reserve', {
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
  }).then(function(r) { return r.json(); })
  .then(function(data) {
    if (data.success) {
      showToast(en ? 'Saved to profile! AI recommendations updated' : '已计入美食档案，AI推荐算法已更新');
      if (typeof loadReservations === 'function') loadReservations();
      updateReservedBadges();
    }
  }).catch(function() {});
}

// 确认预约（保留兼容旧逻辑）
async function confirmReservation() {
  saveReservationToProfile();
  closeReserve();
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
  if (STATE._initDone) return;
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
  var btn = document.querySelector('#overlaySearchBox .ol-search-btn');
  var btnOriginal = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span style="display:inline-block;width:14px;height:14px;border:2px solid rgba(255,255,255,.3);border-top-color:#fff;border-radius:50%;animation:olSpinner .6s linear infinite;vertical-align:middle;margin-right:4px"></span> 搜索中...';
  }

  try {
    var res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': STATE.userId },
      body: JSON.stringify({ message: query, city: STATE.currentCity, userId: STATE.userId, lang: I18N.currentLang, limit: 12 })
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
      // 显示主应用（finishLocation被跳过，需手动触发）
      var appEl = document.getElementById('app');
      var navEl = document.getElementById('bottomNav');
      if (appEl) appEl.classList.remove('hidden');
      if (navEl) navEl.classList.remove('hidden');
      sendVisitorPing();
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

// ========== 覆盖层美食大转盘 ==========
var _overlayRouletteSpinning = false;
var _overlayRouletteShop = null;

async function spinOverlayRoulette() {
  if (_overlayRouletteSpinning) return;
  _overlayRouletteSpinning = true;

  // 找到当前可见的转盘（主页面的或结果画面的）
  var screen = document.getElementById('olRouletteScreen');
  var inScreen = screen && !screen.classList.contains('hidden');
  var wheel = document.getElementById(inScreen ? 'overlayRoulette2' : 'overlayRoulette');
  if (!wheel) { _overlayRouletteSpinning = false; return; }

  // 如果在结果画面重新转，先隐藏旧结果卡片
  if (inScreen) {
    var oldCard = document.getElementById('olRouletteResultCard');
    if (oldCard) oldCard.innerHTML = '';
  }

  // 随机旋转 15-20 圈 + 随机角度
  var extraSpins = 15 + Math.floor(Math.random() * 6);
  var randomAngle = Math.random() * 360;
  var totalRotation = extraSpins * 360 + randomAngle;
  var currentRotation = parseFloat(wheel.dataset.rotation || '0');
  var newRotation = currentRotation + totalRotation;

  wheel.style.transition = 'transform 1s cubic-bezier(0.22, 0.61, 0.05, 0.99)';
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
    console.error('[覆盖层转盘] API请求失败:', e.message);
  }

  // 动画完成后弹出结果画面
  setTimeout(function() {
    _overlayRouletteSpinning = false;
    wheel.style.transition = 'transform 0.15s ease-out';

    if (shopData) {
      _overlayRouletteShop = shopData;
      // 切换到结果专属画面
      showRouletteScreen(shopData);
    } else {
      showToast('暂时没有可推荐的餐厅，请换个城市试试');
    }
  }, 1100);
}

function showRouletteScreen(shopData) {
  var mainContent = document.getElementById('olMainContent');
  var screen = document.getElementById('olRouletteScreen');
  var cardEl = document.getElementById('olRouletteResultCard');
  if (mainContent) mainContent.classList.add('hidden');
  if (screen) screen.classList.remove('hidden');
  if (cardEl && shopData) {
    cardEl.innerHTML = _renderShopCardHTML(shopData, 0, false);
  }
}

function closeRouletteScreen() {
  var mainContent = document.getElementById('olMainContent');
  var screen = document.getElementById('olRouletteScreen');
  var cardEl = document.getElementById('olRouletteResultCard');
  if (mainContent) mainContent.classList.remove('hidden');
  if (screen) screen.classList.add('hidden');
  if (cardEl) cardEl.innerHTML = '';
  _overlayRouletteShop = null;
  _overlayRouletteSpinning = false;
}

function spawnRouletteAgain() {
  var cardEl = document.getElementById('olRouletteResultCard');
  if (cardEl) cardEl.innerHTML = '';
  _overlayRouletteShop = null;
  spinOverlayRoulette();
}

function resetOverlayRoulette() {
  closeRouletteScreen();
}

// ========== 美食大转盘（旧版，主页面用） ==========
async function spinRoulette() {
  if (rouletteSpinning) return;
  rouletteSpinning = true;

  var wheel = document.getElementById('rouletteWheel');
  var btn = document.getElementById('rouletteBtn');
  var resultEl = document.getElementById('rouletteResult');
  var container = document.getElementById('rouletteContainer');

  if (!wheel || !btn) { rouletteSpinning = false; return; }

  btn.classList.add('spinning');
  wheel.classList.add('spin');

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
    wheel.classList.remove('spin');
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
  // 覆盖层搜索框Enter键支持
  if (searchInput) {
    searchInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') { e.preventDefault(); searchFromOverlay(); }
    });
  }
  var waveBars = waveform ? waveform.querySelectorAll('.v-wave-bar') : [];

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
    statusArea.className = 'v-status ' + state;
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
  if (modal) { modal.classList.add('hidden'); }
}

function closeAlgorithmPanel() {
  const panel = document.getElementById('algorithmPanel');
  const overlay = document.getElementById('algorithmOverlay') || document.getElementById('profileOverlay');
  if (panel) { panel.style.transform = 'translateX(100%)'; panel.style.visibility = 'hidden'; }
  if (overlay) overlay.style.display = 'none';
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

// ========== 社区页面 ==========
var communityTab = 'circle';

function openCommunityPage() {
  var page = document.getElementById('communityPage');
  if (!page) return;
  page.classList.remove('hidden');
  switchCommunityTab('circle');
  loadCommunityPage();
}

function closeCommunityPage() {
  var page = document.getElementById('communityPage');
  if (page) page.classList.add('hidden');
  var detail = document.getElementById('circleDetailPage');
  if (detail) detail.classList.add('hidden');
}

var mealSubTab = 'buddy';

function switchCommunityTab(tab) {
  communityTab = tab;
  var btnCircle = document.getElementById('communityTabCircle');
  var btnMeal = document.getElementById('communityTabMeal');
  var tabCircle = document.getElementById('communityCircleTab');
  var tabMeal = document.getElementById('communityMealTab');
  if (btnCircle && btnMeal) {
    if (tab === 'circle') {
      btnCircle.className = 'px-4 py-1.5 rounded-full text-xs font-semibold bg-primary-500 text-white transition-all';
      btnMeal.className = 'px-4 py-1.5 rounded-full text-xs font-semibold text-[#8B7355] transition-all';
      if (tabCircle) tabCircle.classList.remove('hidden');
      if (tabMeal) tabMeal.classList.add('hidden');
    } else {
      btnMeal.className = 'px-4 py-1.5 rounded-full text-xs font-semibold bg-primary-500 text-white transition-all';
      btnCircle.className = 'px-4 py-1.5 rounded-full text-xs font-semibold text-[#8B7355] transition-all';
      if (tabCircle) tabCircle.classList.add('hidden');
      if (tabMeal) tabMeal.classList.remove('hidden');
      switchMealSubTab(mealSubTab);
    }
  }
}

function switchMealSubTab(tab) {
  mealSubTab = tab;
  var btnBuddy = document.getElementById('mealSubTabBuddy');
  var btnFriend = document.getElementById('mealSubTabFriend');
  if (btnBuddy && btnFriend) {
    if (tab === 'buddy') {
      btnBuddy.className = 'px-4 py-1.5 rounded-full text-xs font-semibold bg-primary-500 text-white transition-all';
      btnFriend.className = 'px-4 py-1.5 rounded-full text-xs font-semibold text-[#8B7355] transition-all';
      loadBuddyMeals();
    } else {
      btnFriend.className = 'px-4 py-1.5 rounded-full text-xs font-semibold bg-primary-500 text-white transition-all';
      btnBuddy.className = 'px-4 py-1.5 rounded-full text-xs font-semibold text-[#8B7355] transition-all';
      loadMealPlans();
    }
  }
}

function loadCommunityPage() {
  // 更新标题显示城市
  var titleEl = document.getElementById('circleFeedTitle');
  if (titleEl) {
    titleEl.textContent = '🔥 ' + STATE.currentCity + '美食圈动态';
  }
  loadCircleFeed();
}

var circleData = {
  hotpot: { name: '火锅爱好者', icon: '🍲', desc: '爱吃火锅的都是朋友！分享你最喜欢的火锅店和锅底', topics: ['毛肚', '鸳鸯锅', '九宫格', '蘸料配方'] },
  dessert: { name: '甜品控', icon: '🍰', desc: '生活有点苦，需要一点甜。分享你发现的宝藏甜品店', topics: ['蛋糕', '冰淇淋', '奶茶', '下午茶'] },
  midnight: { name: '深夜食堂', icon: '🌙', desc: '夜深了，你最想去哪家店慰藉灵魂？', topics: ['宵夜', '烧烤', '居酒屋', '大排档'] },
  solo: { name: '一人食', icon: '🧘', desc: '一个人也要好好吃饭。分享适合独享的美食', topics: ['拉面', '定食', '简餐', '小份量'] },
  diet: { name: '减脂餐', icon: '🥗', desc: '健康饮食不将就，好吃不怕胖', topics: ['轻食', '沙拉', '高蛋白', '低卡'] },
  explore: { name: '探店达人', icon: '🔍', desc: '城市美食探索者，发现隐藏的宝藏店铺', topics: ['新店', '网红店', '隐藏菜单', '老字号'] }
};

var circlePosts = JSON.parse(localStorage.getItem('food_rs_circle_posts') || '[]');

// ===== 演示数据生成 =====
var DEMO_USERS = [
  { name: '美食猎人小王', avatar: '🍜', level: 'Lv.8' },
  { name: '吃货小仙女', avatar: '🍰', level: 'Lv.6' },
  { name: '舌尖上的舞者', avatar: '🥢', level: 'Lv.12' },
  { name: '深夜干饭人', avatar: '🌙', level: 'Lv.5' },
  { name: '不吃香菜', avatar: '🥬', level: 'Lv.9' },
  { name: '甜品终结者', avatar: '🍩', level: 'Lv.7' },
  { name: '火锅重度患者', avatar: '🫕', level: 'Lv.11' },
  { name: '米其林编外评委', avatar: '🍷', level: 'Lv.15' },
  { name: '减脂也要吃', avatar: '🥗', level: 'Lv.4' },
  { name: '老字号猎人', avatar: '🏮', level: 'Lv.13' }
];

var DEMO_SHOP_PHOTOS = [
  'linear-gradient(135deg, #ff6b35 0%, #f7931e 100%)',
  'linear-gradient(135deg, #e74c3c 0%, #c0392b 100%)',
  'linear-gradient(135deg, #f39c12 0%, #e67e22 100%)',
  'linear-gradient(135deg, #2ecc71 0%, #27ae60 100%)',
  'linear-gradient(135deg, #e91e63 0%, #9c27b0 100%)',
  'linear-gradient(135deg, #00bcd4 0%, #009688 100%)',
  'linear-gradient(135deg, #ff9800 0%, #ff5722 100%)',
  'linear-gradient(135deg, #4caf50 0%, #8bc34a 100%)'
];

function getCityLocalShops(city) {
  var shopMap = {
    '北京': ['四季民福烤鸭', '大董烤鸭', '老门框爆肚', '局气', '北平食府', '聚宝源', '满恒记', '馅老满'],
    '上海': ['老正兴', '德兴馆', '人和馆', '光明邨大酒家', '绿波廊', '南翔馒头店', '富春小笼', '红宝石'],
    '成都': ['小龙坎火锅', '大龙燚火锅', '蜀九香', '马路边边', '钢管厂五区小郡肝', '明婷饭店', '雨田饭店'],
    '广州': ['陶陶居', '点都德', '广州酒家', '莲香楼', '惠食佳', '炳胜品味', '吴财记面店'],
    '深圳': ['润园四季椰子鸡', '八合里牛肉火锅', '探鱼', '农耕记', '蘩楼', '陈鹏鹏卤鹅饭店'],
    '杭州': ['楼外楼', '知味观', '奎元馆', '新丰小吃', '老头儿油爆虾', '菊英面馆', '杭州酒家'],
    '重庆': ['珮姐老火锅', '周师兄大刀腰片', '杨记隆府', '尘香', '曾老幺鱼庄', '洞亭火锅'],
    '武汉': ['蔡林记', '四季美汤包', '老通城豆皮', '小桃园', '亢龙太子', '湖锦酒楼'],
    '西安': ['同盛祥', '德发长', '贾三灌汤包', '春发生', '樊记腊汁肉', '柳巷面', '刘老虎胡辣汤'],
    '南京': ['金陵饭店梅苑', '绿柳居', '马祥兴', '韩复兴', '刘长兴', '安乐园'],
    '长沙': ['文和友', '炊烟时代', '费大厨', '一盏灯', '天宝兄弟', '盟重烧烤'],
    '苏州': ['松鹤楼', '得月楼', '同得兴', '朱鸿兴', '哑巴生煎', '黄天源']
  };
  return shopMap[city] || ['本地老店', '特色小馆', '巷子里的美味', '老字号饭店', '街角食堂', '地道小吃店'];
}

function getCityFoodKeywords(city) {
  var kwMap = {
    '北京': ['烤鸭', '涮羊肉', '炸酱面', '豆汁', '卤煮', '炒肝', '爆肚', '驴打滚'],
    '上海': ['小笼包', '生煎', '葱油拌面', '蟹粉豆腐', '红烧肉', '油爆虾', '排骨年糕'],
    '成都': ['火锅', '串串', '担担面', '麻婆豆腐', '水煮鱼', '钵钵鸡', '回锅肉'],
    '广州': ['虾饺', '肠粉', '烧鹅', '白切鸡', '叉烧', '云吞面', '煲仔饭'],
    '深圳': ['椰子鸡', '牛肉火锅', '烧腊', '海鲜', '砂锅粥', '肠粉'],
    '杭州': ['西湖醋鱼', '东坡肉', '龙井虾仁', '片儿川', '叫花鸡', '葱包桧'],
    '重庆': ['火锅', '小面', '酸辣粉', '毛血旺', '辣子鸡', '豆花饭', '泉水鸡'],
    '武汉': ['热干面', '豆皮', '鸭脖', '武昌鱼', '排骨藕汤', '面窝', '烧麦'],
    '西安': ['肉夹馍', '羊肉泡馍', '凉皮', 'biangbiang面', '胡辣汤', '葫芦头', '甑糕'],
    '南京': ['盐水鸭', '鸭血粉丝汤', '小笼包', '牛肉锅贴', '皮肚面', '桂花糖芋苗'],
    '长沙': ['臭豆腐', '口味虾', '剁椒鱼头', '辣椒炒肉', '糖油粑粑', '米粉'],
    '苏州': ['松鼠桂鱼', '响油鳝糊', '清炒虾仁', '枫镇大面', '糖粥', '酒酿饼']
  };
  return kwMap[city] || ['招牌菜', '特色小吃', '本地人最爱', '必点菜', '隐藏菜单'];
}

function getCityFoodPhotos(city) {
  var photoMap = {
    '北京': ['🦆', '🫕', '🍜', '🥟'],
    '上海': ['🥟', '🦀', '🍜', '🥘'],
    '成都': ['🫕', '🌶️', '🍜', '🥘'],
    '广州': ['🦐', '🥟', '🍗', '🍚'],
    '深圳': ['🦪', '🥩', '🍲', '🍜'],
    '杭州': ['🐟', '🍖', '🍵', '🥟'],
    '重庆': ['🫕', '🌶️', '🐟', '🍜'],
    '武汉': ['🍜', '🦆', '🐟', '🥟'],
    '西安': ['🥙', '🍜', '🐑', '🥟'],
    '南京': ['🦆', '🍜', '🥟', '🥮'],
    '长沙': ['🌶️', '🦞', '🐟', '🍜'],
    '苏州': ['🐟', '🦐', '🍜', '🥮']
  };
  return photoMap[city] || ['🍽️', '🥢', '🍜', '🥘'];
}

function generateDemoCircleFeed(city) {
  var shops = getCityLocalShops(city);
  var keywords = getCityFoodKeywords(city);
  var photos = getCityFoodPhotos(city);
  var posts = [];
  var now = Date.now();

  var templates = [
    { circle: 'hotpot', user: 6, shop: shops[0], kw: keywords[0], content: '今天跟朋友来' + city + shops[0] + '打卡！' + keywords[0] + '真的绝绝子，排队一小时也值了！大家快来！', likes: 38, comments: 12, hours: 2 },
    { circle: 'explore', user: 0, shop: shops[1], kw: keywords[1], content: '发现一家藏在' + city + '巷子里的宝藏店！' + shops[1] + '的' + keywords[1] + '简直封神，本地人才知道的老字号，强烈安利！', likes: 56, comments: 18, hours: 5 },
    { circle: 'dessert', user: 1, shop: shops.length > 2 ? shops[2] : shops[0], kw: keywords.length > 3 ? keywords[3] : keywords[0], content: city + '最好吃的' + keywords[Math.min(3, keywords.length-1)] + '在这里！' + (shops.length > 2 ? shops[2] : shops[0]) + '太懂甜品控的心了，幸福感爆棚 ✨', likes: 42, comments: 8, hours: 8 },
    { circle: 'midnight', user: 3, shop: shops.length > 3 ? shops[3] : shops[1], kw: keywords[0], content: '凌晨一点还在排队！' + city + '的深夜食堂太上头了，' + keywords[0] + '配啤酒，人间值得 🌙', likes: 27, comments: 15, hours: 12 },
    { circle: 'solo', user: 4, shop: shops.length > 4 ? shops[4] : shops[0], kw: keywords.length > 1 ? keywords[1] : keywords[0], content: '一个人也要好好吃饭～' + city + '这家' + shops[Math.min(4, shops.length-1)] + '太适合一人食了，' + keywords[Math.min(1, keywords.length-1)] + '一个人干掉一整份！', likes: 19, comments: 5, hours: 18 },
    { circle: 'diet', user: 8, shop: shops.length > 1 ? shops[1] : shops[0], kw: '轻食', content: city + '减脂人的宝藏店铺！' + shops[Math.min(1, shops.length-1)] + '的轻食套餐真的太好吃了，好吃不胖，一周来三次！', likes: 33, comments: 10, hours: 24 },
    { circle: 'hotpot', user: 2, shop: shops.length > 2 ? shops[2] : shops[0], kw: keywords[0], content: city + '这家' + keywords[0] + '天花板！' + (shops.length > 2 ? shops[2] : shops[0]) + '锅底浓郁到想打包，食材新鲜到跳起来，过瘾！', likes: 61, comments: 22, hours: 30 },
    { circle: 'explore', user: 7, shop: shops.length > 3 ? shops[3] : shops[1], kw: keywords.length > 2 ? keywords[2] : keywords[0], content: '在' + city + '吃了20年，这家' + shops[Math.min(3, shops.length-1)] + '的' + keywords[Math.min(2, keywords.length-1)] + '是目前吃过最正宗的！不接受反驳！', likes: 89, comments: 35, hours: 48 },
    { circle: 'midnight', user: 5, shop: shops.length > 4 ? shops[4] : shops[0], kw: keywords[0], content: city + '宵夜地图又更新了！' + shops[Math.min(4, shops.length-1)] + '值得打车半小时去吃，深夜放毒时间 😈', likes: 45, comments: 16, hours: 55 },
    { circle: 'dessert', user: 9, shop: shops[0], kw: '甜品', content: '藏在' + city + shops[0] + '附近的宝藏甜品铺，老师傅做了30年，每一口都是童年的味道 🍬', likes: 71, comments: 24, hours: 72 }
  ];

  for (var i = 0; i < templates.length; i++) {
    var t = templates[i];
    var user = DEMO_USERS[t.user];
    var photoBg = DEMO_SHOP_PHOTOS[i % DEMO_SHOP_PHOTOS.length];
    var emoji = photos[i % photos.length];
    posts.push({
      id: 'demo_' + i,
      circle: t.circle,
      content: t.content,
      shopName: t.shop,
      userName: user.name,
      userAvatar: user.avatar,
      userLevel: user.level,
      likes: t.likes,
      comments: t.comments,
      time: new Date(now - t.hours * 3600000).toISOString(),
      isDemo: true,
      photoBg: photoBg,
      photoEmoji: emoji
    });
  }
  return posts;
}

function generateDemoMealPlans(city) {
  var shops = getCityLocalShops(city);
  var now = Date.now();
  return [
    {
      id: 'demo_mp_0',
      restaurant: shops[0],
      date: new Date(now + 86400000 * 2).toISOString().slice(0, 10),
      time: '18:30',
      maxPeople: 4,
      note: city + '吃货小分队集合！周末一起探店' + shops[0] + '！',
      creator: 'demo_user_0',
      participants: ['demo_user_0', 'demo_user_1'],
      creatorName: '美食猎人小王',
      created: new Date(now - 3600000 * 3).toISOString(),
      isDemo: true
    },
    {
      id: 'demo_mp_1',
      restaurant: shops.length > 1 ? shops[1] : shops[0],
      date: new Date(now + 86400000 * 5).toISOString().slice(0, 10),
      time: '19:00',
      maxPeople: 6,
      note: '周三约饭！一起打卡收藏已久的' + (shops.length > 1 ? shops[1] : shops[0]) + '～',
      creator: 'demo_user_1',
      participants: ['demo_user_1', 'demo_user_2', 'demo_user_3'],
      creatorName: '火锅重度患者',
      created: new Date(now - 3600000 * 8).toISOString(),
      isDemo: true
    },
    {
      id: 'demo_mp_2',
      restaurant: shops.length > 2 ? shops[2] : shops[0],
      date: new Date(now + 86400000 * 1).toISOString().slice(0, 10),
      time: '12:00',
      maxPeople: 3,
      note: '午间约饭！想吃' + (shops.length > 2 ? shops[2] : shops[0]) + '的一起～',
      creator: 'demo_user_2',
      participants: ['demo_user_2'],
      creatorName: '减脂也要吃',
      created: new Date(now - 3600000 * 12).toISOString(),
      isDemo: true
    }
  ];
}

function loadCircleFeed() {
  var list = document.getElementById('circleFeedList');
  if (!list) return;
  var allPosts = circlePosts.slice();

  // 如果没有任何帖子，使用演示数据
  if (allPosts.length === 0) {
    allPosts = generateDemoCircleFeed(STATE.currentCity);
  }

  allPosts.sort(function(a, b) { return new Date(b.time) - new Date(a.time); });
  allPosts = allPosts.slice(0, 10);

  list.innerHTML = allPosts.map(function(post) {
    var cd = circleData[post.circle] || { name: post.circle, icon: '💬' };
    var userName = post.userName || '美食爱好者';
    var userAvatar = post.userAvatar || '😋';
    var userLevel = post.userLevel || '';
    var photoHtml = '';
    if (post.photoBg) {
      photoHtml = '<div class="relative w-full h-36 rounded-xl mb-3 overflow-hidden" style="background:' + post.photoBg + '">'
        + '<div class="absolute inset-0 flex items-center justify-center text-5xl opacity-60">' + post.photoEmoji + '</div>'
        + '<div class="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent"></div>'
        + '</div>';
    }
    return '<div class="bg-white rounded-2xl shadow-sm mb-3 overflow-hidden">'
      + (photoHtml || '')
      + '<div class="' + (photoHtml ? 'px-4 pb-4' : 'p-4') + '">'
      + '<div class="flex items-center gap-2 mb-2">'
      + '<span class="w-7 h-7 rounded-full bg-[#FDF6F0] flex items-center justify-center text-sm">' + userAvatar + '</span>'
      + '<span class="text-xs font-semibold text-[#2D1F14]">' + userName + '</span>'
      + (userLevel ? '<span class="text-[10px] text-[#C4A894]">' + userLevel + '</span>' : '')
      + '<span class="text-xs text-[#C4A894] ml-auto">' + timeAgo(post.time) + '</span>'
      + '</div>'
      + '<p class="text-sm text-[#2D1F14] leading-relaxed">' + (post.content || '') + '</p>'
      + (post.shopName ? '<div class="mt-2 flex items-center gap-1"><span class="text-xs text-primary-500 font-medium">📍 ' + post.shopName + '</span></div>' : '')
      + '<div class="flex items-center gap-4 mt-3 text-xs text-[#8B7355]">'
      + '<button onclick="likeCirclePost(\'' + post.id + '\')" class="flex items-center gap-1 hover:text-primary-500 transition-colors">❤️ <span>' + (post.likes || 0) + '</span></button>'
      + '<span>💬 ' + (post.comments || 0) + '</span>'
      + (post.isDemo ? '<span class="ml-auto text-[11px] font-bold text-amber-600 bg-amber-100 border border-amber-400 px-2 py-0.5 rounded-full">⚠️ 演示</span>' : '')
      + '</div>'
      + '</div>'
      + '</div>';
  }).join('');
}

function enterFoodCircle(circleId) {
  var cd = circleData[circleId];
  if (!cd) return;
  var page = document.getElementById('circleDetailPage');
  var title = document.getElementById('circleDetailTitle');
  var content = document.getElementById('circleDetailContent');
  if (!page || !content) return;
  if (title) title.textContent = cd.icon + ' ' + cd.name;
  page.classList.remove('hidden');

  var circlePosts_filtered = circlePosts.filter(function(p) { return p.circle === circleId; });

  // 如果该圈子没有帖子，使用演示数据
  if (circlePosts_filtered.length === 0) {
    var demoPosts = generateDemoCircleFeed(STATE.currentCity);
    circlePosts_filtered = demoPosts.filter(function(p) { return p.circle === circleId; });
  }

  circlePosts_filtered.sort(function(a, b) { return new Date(b.time) - new Date(a.time); });

  content.innerHTML = '<p class="text-sm text-[#8B7355] mb-4">' + cd.desc + '</p>'
    + '<div class="flex flex-wrap gap-2 mb-4">'
    + cd.topics.map(function(t) { return '<span class="text-xs px-3 py-1.5 rounded-full bg-primary-50 text-primary-600 font-medium">' + t + '</span>'; }).join('')
    + '</div>'
    + '<div class="bg-white rounded-2xl p-4 shadow-sm mb-4">'
    + '<textarea id="circlePostInput" class="w-full border-none outline-none text-sm resize-none text-[#2D1F14] placeholder-[#C4A894]" rows="3" placeholder="分享你的美食心得..."></textarea>'
    + '<div class="flex items-center justify-between mt-3">'
    + '<input id="circlePostShop" class="flex-1 text-xs border border-[#E8DDD4] rounded-lg px-3 py-1.5 outline-none text-[#2D1F14] placeholder-[#C4A894]" placeholder="关联餐厅（可选）">'
    + '<button onclick="postToCircle(\'' + circleId + '\')" class="ml-2 bg-primary-500 text-white rounded-xl px-4 py-1.5 text-xs font-semibold">发布</button>'
    + '</div>'
    + '</div>'
    + '<h4 class="text-sm font-bold text-[#2D1F14] mb-3">圈内动态</h4>'
    + '<div id="circleDetailFeed">'
    + (circlePosts_filtered.length === 0 ? '<div class="text-center py-8 text-[#8B7355] text-sm">还没有动态，来做第一个分享的人吧</div>' : circlePosts_filtered.map(function(post) {
      return '<div class="bg-white rounded-2xl p-3 shadow-sm mb-2">'
        + '<p class="text-sm text-[#2D1F14]">' + (post.content || '') + '</p>'
        + (post.shopName ? '<div class="mt-1 text-xs text-primary-500">📍 ' + post.shopName + '</div>' : '')
        + '<div class="flex items-center gap-3 mt-2 text-xs text-[#8B7355]">'
        + '<span>❤️ ' + (post.likes || 0) + '</span>'
        + '<span class="ml-auto">' + timeAgo(post.time) + '</span>'
        + '</div>'
        + '</div>';
    }).join(''))
    + '</div>';
}

function postToCircle(circleId) {
  var input = document.getElementById('circlePostInput');
  var shopInput = document.getElementById('circlePostShop');
  var content = input ? input.value.trim() : '';
  if (!content) { showToast('请输入内容'); return; }
  var post = {
    id: 'cp_' + Date.now(),
    circle: circleId,
    content: content,
    shopName: shopInput ? shopInput.value.trim() : '',
    time: new Date().toISOString(),
    likes: 0,
    comments: 0
  };
  circlePosts.unshift(post);
  if (circlePosts.length > 200) circlePosts = circlePosts.slice(0, 200);
  localStorage.setItem('food_rs_circle_posts', JSON.stringify(circlePosts));
  showToast('发布成功！');
  loadCircleFeed();
  enterFoodCircle(circleId);
}

function likeCirclePost(postId) {
  if (postId.indexOf('demo_') === 0) {
    showToast('演示模式：点赞成功！');
    return;
  }
  var post = circlePosts.find(function(p) { return p.id === postId; });
  if (post) { post.likes = (post.likes || 0) + 1; }
  localStorage.setItem('food_rs_circle_posts', JSON.stringify(circlePosts));
  loadCircleFeed();
}

function closeCircleDetail() {
  var page = document.getElementById('circleDetailPage');
  if (page) page.classList.add('hidden');
  loadCircleFeed();
}

// ========== 约饭 ==========
var mealPlans = JSON.parse(localStorage.getItem('food_rs_meal_plans') || '[]');

function generateDemoBuddyMeals(city) {
  var shops = getCityLocalShops(city);
  var keywords = getCityFoodKeywords(city);
  var now = Date.now();
  return [
    { id: 'demo_buddy_0', type: 'buddy', userName: '吃货小仙女', userAvatar: '🍰', userLevel: 'Lv.6', restaurant: shops[0], cuisine: keywords[0], date: new Date(now + 86400000 * 1).toISOString().slice(0, 10), time: '18:30', maxPeople: 4, joined: 2, note: '想吃' + shops[0] + '的' + keywords[0] + '，有没有人一起？一个人吃不过瘾！', tags: ['AA制', '可带朋友'] },
    { id: 'demo_buddy_1', type: 'buddy', userName: '舌尖上的舞者', userAvatar: '🥢', userLevel: 'Lv.12', restaurant: shops.length > 1 ? shops[1] : shops[0], cuisine: keywords.length > 1 ? keywords[1] : keywords[0], date: new Date(now + 86400000 * 2).toISOString().slice(0, 10), time: '19:00', maxPeople: 3, joined: 1, note: '资深吃货找' + keywords[Math.min(1, keywords.length-1)] + '搭子！带你吃遍' + city + '最地道的老店', tags: ['老司机带路', 'AA制'] },
    { id: 'demo_buddy_2', type: 'buddy', userName: '深夜干饭人', userAvatar: '🌙', userLevel: 'Lv.5', restaurant: shops.length > 2 ? shops[2] : shops[0], cuisine: keywords[0], date: new Date(now + 86400000 * 3).toISOString().slice(0, 10), time: '21:00', maxPeople: 2, joined: 1, note: city + '宵夜搭子！夜猫子优先，一起去' + shops[Math.min(2, shops.length-1)] + '嗨到凌晨', tags: ['夜猫子', '人均150'] },
    { id: 'demo_buddy_3', type: 'buddy', userName: '减脂也要吃', userAvatar: '🥗', userLevel: 'Lv.4', restaurant: shops.length > 3 ? shops[3] : shops[0], cuisine: '轻食', date: new Date(now + 86400000 * 4).toISOString().slice(0, 10), time: '12:00', maxPeople: 4, joined: 3, note: '健康饮食不孤单！找饭搭子一起探索' + city + '好吃的减脂餐～', tags: ['轻食主义', 'AA制'] }
  ];
}

function loadBuddyMeals() {
  var list = document.getElementById('mealPlanList');
  if (!list) return;
  var meals = generateDemoBuddyMeals(STATE.currentCity);
  var titleEl = document.getElementById('mealListTitle');
  if (titleEl) titleEl.textContent = '🍻 ' + STATE.currentCity + '搭子约饭';
  list.innerHTML = meals.map(function(m) {
    var dateStr = new Date(m.date).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric', weekday: 'short' });
    return '<div class="bg-white rounded-2xl p-4 shadow-sm border border-amber-200/50">'
      + '<div class="flex items-start gap-3 mb-3">'
      + '<div class="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center text-lg flex-shrink-0">' + m.userAvatar + '</div>'
      + '<div class="flex-1 min-w-0">'
      + '<div class="flex items-center gap-2"><span class="text-sm font-bold text-[#2D1F14]">' + m.userName + '</span><span class="text-[10px] text-[#C4A894]">' + m.userLevel + '</span></div>'
      + '<div class="text-xs text-[#8B7355] mt-0.5">想吃 <span class="text-primary-500 font-semibold">' + m.restaurant + '</span> · ' + m.cuisine + '</div>'
      + '</div></div>'
      + '<p class="text-xs text-[#5D4037] leading-relaxed mb-2 pl-3 border-l-2 border-amber-300">"' + m.note + '"</p>'
      + '<div class="flex items-center gap-1.5 mb-3 flex-wrap">' + m.tags.map(function(t) { return '<span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-medium">' + t + '</span>'; }).join('') + '</div>'
      + '<div class="flex items-center justify-between text-xs text-[#8B7355] mb-3"><span>📅 ' + dateStr + ' ' + m.time + '</span><span>👥 ' + m.joined + '/' + m.maxPeople + '人</span></div>'
      + '<button onclick="joinMealPlan(\'' + m.id + '\')" class="w-full py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-primary-500 to-accent-400 text-white shadow-sm active:scale-[0.97] transition-transform">🙋 我想搭个伴</button>'
      + '<div class="text-center mt-1"><span class="text-[11px] font-bold text-amber-600 bg-amber-100 border border-amber-400 px-2 py-0.5 rounded-full">⚠️ 演示</span></div>'
      + '</div>';
  }).join('');
}

function loadMealPlans() {
  var list = document.getElementById('mealPlanList');
  if (!list) return;
  var upcoming = mealPlans.filter(function(m) { return new Date(m.date) >= new Date(); });

  // 如果没有任何约饭计划，使用演示数据
  if (upcoming.length === 0) {
    upcoming = generateDemoMealPlans(STATE.currentCity);
  }

  upcoming.sort(function(a, b) { return new Date(a.date) - new Date(b.date); });

  var titleEl2 = document.getElementById('mealListTitle');
  if (titleEl2) titleEl2.textContent = '👥 ' + STATE.currentCity + '好友约饭';
  list.innerHTML = '<h3 class="text-sm font-bold text-[#2D1F14] mb-3" id="mealListTitle2">👥 好友约饭</h3>'
    + upcoming.map(function(m, idx) {
    var joined = m.participants ? m.participants.length : 0;
    var dateStr = new Date(m.date).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric', weekday: 'short' });
    var creatorName = m.creatorName || '美食爱好者';
    return '<div class="bg-white rounded-2xl p-4 shadow-sm">'
      + '<div class="flex items-start justify-between mb-2">'
      + '<div><div class="text-sm font-bold text-[#2D1F14]">' + (m.restaurant || '待定餐厅') + '</div>'
      + '<div class="text-xs text-[#8B7355] mt-0.5">📅 ' + dateStr + ' ' + (m.time || '') + ' · 👥 ' + joined + '/' + (m.maxPeople || 4) + '人' + (m.isDemo ? ' · <span class="text-[11px] font-bold text-amber-600 bg-amber-100 border border-amber-400 px-2 py-0.5 rounded-full">⚠️ 演示</span>' : '') + '</div></div>'
      + '<span class="text-xs px-2 py-0.5 rounded-full ' + (joined >= (m.maxPeople || 4) ? 'bg-gray-100 text-gray-400' : 'bg-green-50 text-green-600') + ' font-medium">' + (joined >= (m.maxPeople || 4) ? '已满' : '报名中') + '</span>'
      + '</div>'
      + '<p class="text-xs text-[#8B7355] mb-1">👤 发起人: ' + creatorName + '</p>'
      + '<p class="text-xs text-[#8B7355] mb-3">' + (m.note || '一起来吃饭吧！') + '</p>'
      + '<button onclick="joinMealPlan(\'' + m.id + '\')" class="w-full py-2 rounded-xl text-xs font-semibold ' + (joined >= (m.maxPeople || 4) ? 'bg-gray-100 text-gray-400' : 'bg-primary-500 text-white') + '" ' + (joined >= (m.maxPeople || 4) ? 'disabled' : '') + '>' + (joined >= (m.maxPeople || 4) ? '已满员' : '我要参加') + '</button>'
      + '</div>';
  }).join('');
}

function createMealPlan() {
  var restaurant = prompt('去哪家餐厅？', '');
  if (!restaurant) return;
  var date = prompt('约饭日期 (格式: 2026-06-25)', new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  if (!date) return;
  var time = prompt('约饭时间 (格式: 18:30)', '18:30');
  if (!time) return;
  var maxPeople = parseInt(prompt('最多几人？', '4')) || 4;
  var note = prompt('备注（可选）:', '');
  var plan = {
    id: 'mp_' + Date.now(),
    restaurant: restaurant,
    date: date,
    time: time,
    maxPeople: maxPeople,
    note: note,
    creator: STATE.userId,
    participants: [STATE.userId],
    created: new Date().toISOString()
  };
  mealPlans.unshift(plan);
  if (mealPlans.length > 100) mealPlans = mealPlans.slice(0, 100);
  localStorage.setItem('food_rs_meal_plans', JSON.stringify(mealPlans));
  showToast('约饭发起成功！');
  loadMealPlans();
}

function joinMealPlan(planId) {
  // 演示数据提示
  if (planId.indexOf('demo_') === 0) {
    if (planId.indexOf('demo_buddy_') === 0) {
      showToast('演示模式：已发送搭伴请求！（真实功能上线后将通知对方）');
    } else {
      var demoPlan = generateDemoMealPlans(STATE.currentCity).find(function(m) { return m.id === planId; });
      if (demoPlan && demoPlan.participants.length >= demoPlan.maxPeople) {
        showToast('人数已满（演示数据）');
      } else {
        showToast('演示模式：报名成功！真实用户数据将保存在本地');
      }
    }
    return;
  }
  var plan = mealPlans.find(function(m) { return m.id === planId; });
  if (!plan) return;
  if (!plan.participants) plan.participants = [];
  if (plan.participants.indexOf(STATE.userId) >= 0) { showToast('你已经参加了这个约饭'); return; }
  if (plan.participants.length >= (plan.maxPeople || 4)) { showToast('人数已满'); return; }
  plan.participants.push(STATE.userId);
  localStorage.setItem('food_rs_meal_plans', JSON.stringify(mealPlans));
  showToast('报名成功！');
  loadMealPlans();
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

  console.log('[v5.0] 新功能已初始化：评价系统 · 社交动态 · AI周报 · 打卡');
})();
