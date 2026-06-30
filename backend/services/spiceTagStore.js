// ========== 口味标签持久化存储 ==========
// 每家的口味标签一旦计算完成就永久固定，绝不重新推断
const fs = require('fs');
const path = require('path');

const STORE_PATH = path.join(__dirname, '..', '..', 'data', 'shop_spice_tags.json');

let store = {};
let loaded = false;

function load() {
  if (loaded) return;
  try {
    if (fs.existsSync(STORE_PATH)) {
      store = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8'));
    }
  } catch (e) {
    store = {};
  }
  loaded = true;
}

function save() {
  try {
    const dir = path.dirname(STORE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2));
  } catch (e) {
    // ignore
  }
}

function getShopKey(shop) {
  // 优先用amap id，其次店名+城市作为key
  if (shop.id && shop.id.startsWith('amap_')) return shop.id;
  const name = (shop.name || '').replace(/[（(][^)）]*[)）]/g, '').trim();
  const city = (shop.city || '').replace(/市/g, '').trim();
  return `${name}@${city || 'unknown'}`;
}

function get(shop) {
  load();
  const key = getShopKey(shop);
  return store[key] || null;
}

function set(shop, spiceResult) {
  load();
  const key = getShopKey(shop);
  if (store[key]) return; // 已有则不覆盖
  store[key] = {
    level: spiceResult.level,
    text: spiceResult.text,
    icon: spiceResult.icon,
    dim: spiceResult.dim,
    fixedAt: new Date().toISOString()
  };
  save();
}

function setBatch(shops, spiceResults) {
  let changed = false;
  for (let i = 0; i < shops.length; i++) {
    const key = getShopKey(shops[i]);
    if (!store[key]) {
      store[key] = {
        level: spiceResults[i].level,
        text: spiceResults[i].text,
        icon: spiceResults[i].icon,
        dim: spiceResults[i].dim,
        fixedAt: new Date().toISOString()
      };
      changed = true;
    }
  }
  if (changed) save();
}

module.exports = { get, set, setBatch, getShopKey };
