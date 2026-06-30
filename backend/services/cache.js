// ========== 持久化缓存服务 v1.0 ==========
// 城市POI数据文件缓存，24小时TTL，服务器重启不丢失

const fs = require('fs');
const path = require('path');

class PersistentCache {
  constructor() {
    this.cacheDir = path.join(__dirname, '..', '..', 'data', 'cache');
    if (!fs.existsSync(this.cacheDir)) fs.mkdirSync(this.cacheDir, { recursive: true });
    this.memCache = new Map();
    this.stats = { hits: 0, misses: 0, writes: 0 };
    console.log(`[缓存] 持久化缓存就绪 | 目录: ${this.cacheDir}`);
  }

  _cachePath(key) {
    const safe = key.replace(/[<>:"/\\|?*]/g, '_').slice(0, 200);
    return path.join(this.cacheDir, `${safe}.json`);
  }

  get(key, ttlMs = 86400000) {
    // 先查内存
    const mem = this.memCache.get(key);
    if (mem && Date.now() - mem.ts < ttlMs) {
      this.stats.hits++;
      return mem.data;
    }

    // 查文件
    try {
      const filePath = this._cachePath(key);
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const entry = JSON.parse(raw);
        if (Date.now() - entry.ts < ttlMs) {
          this.memCache.set(key, entry);
          this.stats.hits++;
          return entry.data;
        }
      }
    } catch (e) {}

    this.stats.misses++;
    return null;
  }

  set(key, data) {
    const entry = { data, ts: Date.now() };
    this.memCache.set(key, entry);

    // 异步写文件
    try {
      const filePath = this._cachePath(key);
      fs.writeFileSync(filePath, JSON.stringify(entry), 'utf-8');
      this.stats.writes++;
    } catch (e) {
      console.log(`[缓存] 写入失败: ${key}`);
    }

    // 内存缓存上限
    if (this.memCache.size > 200) {
      const oldest = [...this.memCache.entries()].sort((a, b) => a[1].ts - b[1].ts)[0];
      if (oldest) this.memCache.delete(oldest[0]);
    }
  }

  // 批量获取 — 用于从缓存重建推荐结果
  // 过期回退 — 忽略TTL，返回内存或磁盘缓存
  getStale(key) {
    const mem = this.memCache.get(key);
    if (mem) return mem.data;
    try {
      const filePath = this._cachePath(key);
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const entry = JSON.parse(raw);
        this.memCache.set(key, entry);
        return entry.data;
      }
    } catch (e) {}
    return null;
  }

  getMulti(keys, ttlMs = 86400000) {
    const results = [];
    const missing = [];
    for (const key of keys) {
      const hit = this.get(key, ttlMs);
      if (hit) results.push(...hit);
      else missing.push(key);
    }
    return { results, missing };
  }

  // 预热城市数据 — 启动时调用
  preloadCity(city) {
    let count = 0;
    try {
      const files = fs.readdirSync(this.cacheDir);
      for (const f of files) {
        if (f.includes(city) && f.endsWith('.json')) {
          try {
            const raw = fs.readFileSync(path.join(this.cacheDir, f), 'utf-8');
            const entry = JSON.parse(raw);
            const key = f.replace('.json', '');
            this.memCache.set(key, entry);
            count++;
          } catch (e) {}
        }
      }
    } catch (e) {}
    if (count > 0) console.log(`[缓存] 预热 ${city}: ${count} 条已加载`);
    return count;
  }

  // 清除过期缓存
  cleanExpired(maxAge = 86400000) {
    let cleaned = 0;
    try {
      const files = fs.readdirSync(this.cacheDir);
      for (const f of files) {
        if (!f.endsWith('.json')) continue;
        const filePath = path.join(this.cacheDir, f);
        try {
          const raw = fs.readFileSync(filePath, 'utf-8');
          const entry = JSON.parse(raw);
          if (Date.now() - entry.ts > maxAge) {
            fs.unlinkSync(filePath);
            cleaned++;
          }
        } catch (e) { fs.unlinkSync(filePath); cleaned++; }
      }
    } catch (e) {}
    if (cleaned > 0) console.log(`[缓存] 清理 ${cleaned} 条过期数据`);
    return cleaned;
  }

  getStats() {
    return { ...this.stats, memSize: this.memCache.size };
  }
}

// 单例
const cache = new PersistentCache();
module.exports = cache;
