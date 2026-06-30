// ========== v5.0 社交功能 API 路由 ==========
// 用户评价、探店打卡、AI 图片识菜、美食 DNA 周报

const ai = require('../services/ai');

function setupSocialRoutes(app) {

  // ========== 评价管理 ==========

  // 获取评价列表（公开）
  app.get('/api/social/reviews', (req, res) => {
    const { city, limit = 20 } = req.query;
    // 评价存储在客户端 localStorage，服务端仅做聚合
    // 返回空数组，客户端自行加载
    res.json({ success: true, data: [], message: '评价数据在客户端本地存储' });
  });

  // 获取用户打卡记录
  app.get('/api/social/checkins', (req, res) => {
    const userId = req.userId || 'anonymous';
    res.json({ success: true, data: [], message: '打卡数据在客户端本地存储' });
  });

  // ========== AI 图片识菜 ==========
  // 接收 base64 图片，调用 DeepSeek Vision 识别菜品
  app.post('/api/ai/recognize-food', async (req, res) => {
    try {
      const { image, lang } = req.body;
      const isEn = lang === 'en';

      if (!image) {
        return res.json({ success: false, message: isEn ? 'No image provided' : '请上传图片' });
      }

      if (!ai.enabled) {
        return res.json({
          success: true,
          data: {
            dishName: isEn ? 'Unknown Dish' : '未知菜品',
            confidence: 0,
            category: isEn ? 'Unknown' : '未知',
            calories: null,
            recommendations: [],
            note: isEn ? 'AI service not configured' : 'AI 服务未配置'
          }
        });
      }

      // 调用 DeepSeek Vision 进行图片识别
      const prompt = isEn
        ? 'Identify this food dish. Return JSON: {dishName, category, cuisine, estimatedCalories, description(under 50 chars), tags[]}'
        : '识别这张图片中的菜品。返回JSON格式：{dishName(菜名), category(菜系分类), cuisine(菜系), estimatedCalories(估算热量kcal), description(一句话描述,50字以内), tags(口味标签数组)}';

      const result = await ai._callDeepSeek([
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: image } }
          ]
        }
      ], { temperature: 0.3, maxTokens: 500, jsonMode: true });

      let parsed = null;
      try {
        parsed = JSON.parse(result.content);
      } catch (e) {
        // Extract JSON from markdown code block
        const match = result.content.match(/\{[\s\S]*\}/);
        if (match) {
          try { parsed = JSON.parse(match[0]); } catch (e2) {}
        }
      }

      if (!parsed) {
        return res.json({
          success: true,
          data: {
            dishName: isEn ? 'Unrecognized' : '未能识别',
            confidence: 0,
            description: result.content.substring(0, 100)
          }
        });
      }

      // Search for similar restaurants
      const { getCityData } = require('../data/foodDB');
      const city = req.body.city || '北京';
      const cityData = getCityData(city);
      const cat = parsed.category || parsed.cuisine || '';
      const similarShops = cityData
        .filter(s => (s.category || '').includes(cat))
        .sort((a, b) => (b.rating || 0) - (a.rating || 0))
        .slice(0, 5)
        .map(s => ({ id: s.id, name: s.name, category: s.category, rating: s.rating, avgPrice: s.avgPrice }));

      res.json({
        success: true,
        data: {
          dishName: parsed.dishName || parsed.name || (isEn ? 'Unknown' : '未知'),
          category: parsed.category || parsed.cuisine || '',
          calories: parsed.estimatedCalories || parsed.calories || null,
          description: parsed.description || '',
          tags: parsed.tags || [],
          confidence: 0.85,
          recommendations: similarShops
        }
      });
    } catch (e) {
      console.error('[AI识菜] 失败:', e.message);
      res.json({ success: false, message: '识别失败，请重试' });
    }
  });

  // ========== AI 个性化周报 ==========
  app.post('/api/ai/weekly-report', async (req, res) => {
    try {
      const { userId, city, lang } = req.body;
      const isEn = lang === 'en';
      const profile = req.userProfile;

      if (!ai.enabled) {
        return res.json({
          success: true,
          data: {
            summary: isEn ? 'AI service not available' : 'AI 服务暂不可用',
            tasteDNA: {},
            suggestion: ''
          }
        });
      }

      // 收集用户本周活动数据
      const history = (profile && profile.history) || {};
      const chatHistory = (history.chatHistory || []).slice(-50);
      const prefs = (profile && profile.preferences) || {};

      const prompt = isEn
        ? `Based on this user's food profile and recent search history, generate a weekly food report in JSON: {summary(one sentence), tasteDNA:{topCuisine, avgBudget, favoriteTags[]}, insight(one sentence about their taste evolution), suggestion(what they should try next)}`
        : `基于这个用户的美食档案和近期搜索历史，生成一份美食周报，JSON格式：{summary(一句话总结本周), tasteDNA:{topCuisine(最常搜菜系), avgBudget(平均预算), favoriteTags(偏好标签数组)}, insight(关于口味变化的一句话洞察), suggestion(下周建议尝试的美食)}`;

      const userData = {
        categories: prefs.categories || [],
        tags: prefs.tags || [],
        budget: prefs.budget || '',
        spiceLevel: prefs.spiceLevel || '',
        recentSearches: chatHistory.map(h => h.message).slice(-10),
        city: city || '北京'
      };

      const messages = [
        { role: 'system', content: prompt },
        { role: 'user', content: JSON.stringify(userData) }
      ];

      const result = await ai._callDeepSeek(messages, { temperature: 0.5, maxTokens: 600, jsonMode: true });

      let parsed = null;
      try {
        parsed = JSON.parse(result.content);
      } catch (e) {
        const match = result.content.match(/\{[\s\S]*\}/);
        if (match) {
          try { parsed = JSON.parse(match[0]); } catch (e2) {}
        }
      }

      res.json({
        success: true,
        data: parsed || {
          summary: isEn ? 'Enjoy your food journey!' : '享受你的美食之旅！',
          tasteDNA: { topCuisine: prefs.categories?.[0] || '未知', avgBudget: '中等', favoriteTags: prefs.tags || [] },
          insight: '',
          suggestion: ''
        }
      });
    } catch (e) {
      console.error('[AI周报] 生成失败:', e.message);
      res.json({ success: false, message: '周报生成失败' });
    }
  });

  console.log('[Social] 社交功能路由已注册');
}

module.exports = { setupSocialRoutes };
