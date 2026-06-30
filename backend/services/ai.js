// ========== AI 美食管家 v1.0 — DeepSeek 驱动的智能编排引擎 ==========
// 这不是一个"AI功能"，而是整个推荐系统的编排者。
// AI负责：意图解析 → 动态搜索策略 → 推理排序 → 对话管理

const https = require('https');

class AIFoodConcierge {
  constructor() {
    this.apiKey = process.env.DEEPSEEK_API_KEY || '';
    this.baseUrl = 'api.deepseek.com';
    this.model = 'deepseek-chat';
    this.enabled = !!this.apiKey;
    if (!this.enabled) console.log('[AI] ⚠️ DEEPSEEK_API_KEY 未配置，AI功能将降级为规则引擎');
    else console.log('[AI] ✅ DeepSeek API 已就绪');
  }

  // 通用 JSON 模式调用
  async callWithJSON(prompt, options = {}) {
    if (!this.enabled) return null;
    const { temperature = 0.3, maxTokens = 800 } = options;
    const messages = [{ role: 'user', content: prompt }];
    try {
      const result = await this._callDeepSeek(messages, { temperature, maxTokens, jsonMode: true });
      var text = '';
      if (typeof result === 'string') { text = result; }
      else if (result && result.content) { text = result.content; }
      else if (result && result.choices) { text = result.choices[0].message.content; }
      var jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) return JSON.parse(jsonMatch[0]);
      return JSON.parse(text);
    } catch (e) {
      console.error('[callWithJSON] 失败:', e.message);
      return null;
    }
  }

  // ==================== 底层 API 调用 ====================
  async _callDeepSeek(messages, options = {}) {
    const { temperature = 0.7, maxTokens = 2000, jsonMode = false, stream = false } = options;
    const body = JSON.stringify({
      model: this.model, messages, temperature, max_tokens: maxTokens,
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
      ...(stream ? { stream: true } : {})
    });
    return new Promise((resolve, reject) => {
      const req = https.request({
        hostname: this.baseUrl, path: '/v1/chat/completions', method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${this.apiKey}`, 'Accept': stream ? 'text/event-stream' : 'application/json' },
        timeout: 30000
      }, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            if (stream) {
              const lines = data.split('\n').filter(l => l.startsWith('data: '));
              const text = lines.map(l => { try { const j = JSON.parse(l.slice(6)); return j.choices?.[0]?.delta?.content || ''; } catch { return ''; } }).join('');
              resolve({ content: text, stream: true });
            } else {
              const json = JSON.parse(data);
              if (json.error) reject(new Error(json.error.message));
              else resolve({ content: json.choices?.[0]?.message?.content || '', stream: false });
            }
          } catch (e) { reject(e); }
        });
      });
      req.on('error', e => reject(e));
      req.on('timeout', () => { req.destroy(); reject(new Error('AI请求超时')); });
      req.write(body); req.end();
    });
  }

  // ==================== AI 美食周报 ====================
  async generateWeeklyReport(userData) {
    const { city, checkins, reviews, favorites, searchedCuisines, userLevel, totalPoints } = userData;
    if (this.enabled) {
      try {
        const systemPrompt = '你是"味来时光"的AI美食管家。根据用户本周的美食活动数据，生成一份温暖、个性化、有洞察的周报。返回JSON格式：{"title":"周报标题","summary":"一句话总结本周","insight":"深度洞察","topCuisine":"本周最爱菜系","topScene":"最常去的场景","recommendation":"基于本周偏好的下周推荐","funFact":"一个有趣的美食冷知识","nextWeekTip":"下周美食探索建议"}。语言简洁温暖，像朋友聊天。';
        const userPrompt = '城市：' + city + '，本周打卡' + (checkins||0) + '家餐厅，写下' + (reviews||0) + '条评价，收藏' + (favorites||0) + '家店，搜索过的菜系：' + (searchedCuisines||'无') + '，用户等级：' + (userLevel||'美食新手') + '，总积分：' + (totalPoints||0);
        const result = await this.callWithJSON(systemPrompt + '\n' + userPrompt, 0.8, 600);
        if (result) return result;
      } catch (e) { console.log('[AI周报] AI生成失败，使用兜底:', e.message); }
    }
    return this._generateWeeklyReportFallback(userData);
  }

  _generateWeeklyReportFallback(userData) {
    const { city, checkins, reviews, favorites, searchedCuisines, userLevel, totalPoints } = userData;
    const cCount = checkins || 0, rCount = reviews || 0;
    var title, summary, insight, topCuisine, topScene, recommendation, funFact, nextWeekTip;
    if (cCount === 0 && rCount === 0) {
      title = '新的一周，新的美味'; summary = '本周你还没有开始美食探索之旅呢！';
      insight = '数据显示，你是一个很有潜力的美食探索者。勇敢迈出第一步，你会发现' + city + '有太多惊喜等你发现！';
      topCuisine = '待发现'; topScene = '待探索';
      recommendation = '试试搜索"' + city + '必吃榜"，让AI为你打开美食世界的大门';
      funFact = '人类舌头上的味蕾大约每10-14天就会更新一次，所以你的口味真的会在两周内改变哦！';
      nextWeekTip = '下周不妨尝试一种你从未吃过的菜系，比如日料、川菜或粤菜～';
    } else if (cCount <= 2) {
      title = '美食雷达已开启'; summary = '本周你迈出了探索的第一步，打卡了' + cCount + '家餐厅！';
      insight = '你似乎更喜欢尝试不同类型的餐厅，这种探索精神很棒。继续保持，你的美食地图会越来越丰富！';
      topCuisine = searchedCuisines || '多元探索'; topScene = '独自探索';
      recommendation = '基于你的探索精神，推荐你试试' + city + '评分最高的隐藏小店';
      funFact = '在中国，每3秒就有一个人搜索"附近有什么好吃的"，你并不孤单！';
      nextWeekTip = '下周可以约上朋友一起，你会发现分享美食的快乐加倍～';
    } else {
      title = '美食猎人的精彩一周'; summary = '本周你一共打卡了' + cCount + '家餐厅，写下了' + rCount + '条评价，是个认真的美食家！';
      insight = '通过你的打卡记录，我们发现你是一个注重品质的美食爱好者。你选择的餐厅大多口碑很好，说明你有独到的美食眼光！';
      topCuisine = searchedCuisines || '多元美食'; topScene = rCount >= 3 ? '认真品鉴' : '积极打卡';
      recommendation = '你已经积累了' + totalPoints + '积分，离下一等级越来越近了！继续在' + city + '探索更多好店吧';
      funFact = '科学家发现，吃饭前拍照能让你更享受美食——因为"仪式感"会提升大脑对美味的感知！';
      nextWeekTip = '下周试试给每家去的餐厅写一段评价，你的美食档案会越来越有价值';
    }
    return { title, summary, insight, topCuisine, topScene, recommendation, funFact, nextWeekTip };
  }

  // ==================== AI 店铺评价总结 ====================
  async generateShopReview(shop, lang) {
    const isEn = lang === 'en';
    if (this.enabled) {
      try {
        const prompt = `你是美食评论家。根据以下餐厅数据生成简短评价总结(50字内)。返回JSON：{"highlight":"一句话亮点","review":"评价正文","mustTry":"必点菜品","scene":"适合场景"}
餐厅名：${shop.name || ''}，菜系：${shop.category || ''}，人均：¥${shop.avgPrice || '?'}，评分：${shop.rating || 0}，标签：${(shop.tags || []).join(',')}，评价数：${shop.reviews || 0}，地址：${shop.address || ''}`;
        const result = await this.callWithJSON(prompt, 0.7, 400);
        if (result && result.review) return result;
      } catch (e) { console.log('[AI点评] AI生成失败，使用规则引擎:', e.message); }
    }
    return this._generateShopReviewFallback(shop, lang);
  }

  _generateShopReviewFallback(shop, lang) {
    const isEn = lang === 'en';
    const name = shop.name || '';
    const cat = shop.category || '';
    const rating = shop.rating || 4.0;
    const price = shop.avgPrice || 80;
    const tags = shop.tags || [];
    const reviews = shop.reviews || 0;

    const highlights = rating >= 4.5 ? (isEn ? 'Highly Rated · Local Favorite' : '口碑爆棚 · 本地人强推') :
                       rating >= 4.0 ? (isEn ? 'Well Reviewed · Worth a Visit' : '好评如潮 · 值得专程前往') :
                       reviews > 200  ? (isEn ? 'Popular Hotspot · Always Busy' : '人气热店 · 饭点必排队') :
                       (isEn ? 'Hidden Gem · Quality Pick' : '宝藏小店 · 品质之选');

    const catReviews = {
      '火锅': {
        zh: '这家店锅底是灵魂所在，红油翻滚间麻辣鲜香扑面而来。食材新鲜度肉眼可见，毛肚七上八下脆嫩弹牙，牛肉切片薄厚均匀入口即化。蘸料台种类丰富，可以根据自己口味随意搭配。吃完浑身暖洋洋的，特别适合三五好友围坐在一起边涮边聊，氛围感拉满。',
        en: 'The broth is the soul of this place — rich, aromatic, and perfectly spiced. Every ingredient is visibly fresh: tripe that crunches with the right bite, beef sliced paper-thin that melts in your mouth. The sauce bar offers endless combinations to customize your dip. The warm, lively atmosphere makes it perfect for gathering friends around a bubbling pot. Expect to leave full, happy, and already planning your next visit.'
      },
      '川菜': {
        zh: '一进门就能闻到那种让人瞬间饿了的麻辣香气。师傅手艺扎实，麻婆豆腐麻辣烫嘴却停不下筷子，回锅肉肥而不腻焦香四溢，水煮鱼上桌时热油还在滋滋作响。每道菜都是下饭神器，不知不觉就干掉两碗米饭。价格亲民分量足，是那种会反复光顾的日常食堂。',
        en: 'The moment you walk in, that irresistible mala aroma hits you. The chef knows their craft — mapo tofu delivers that numbing-spicy kick, twice-cooked pork is crispy-edged and rich without being greasy, and the sizzling oil over boiled fish is pure theater. Every dish is engineered to make rice disappear fast. Generous portions at honest prices make this a repeat-visit kind of place.'
      },
      '粤菜': {
        zh: '真正的粤菜功夫藏在细节里。虾饺皮薄如蝉翼透着粉嫩的虾仁，烧鹅皮脆肉嫩咬下去汁水四溢，白切鸡骨头带血但肉已熟透——火候精准到令人赞叹。蒸点现点现做，端上桌时还冒着热气。清淡却不寡淡，鲜美全在食材本身的味道里，吃完整个人都很舒服。',
        en: 'True Cantonese mastery lives in the details. Har gow wrappers are translucent and delicate, revealing plump shrimp within. The roast goose cracks audibly when you bite through the skin, releasing aromatic juices. The poached chicken is textbook — bone-pink, meat-tender, timing absolutely flawless. Dim sum is made to order, arriving steaming hot. Clean, pure flavors that leave you feeling nourished and content.'
      },
      '日料': {
        zh: '推开木门仿佛瞬间穿越到东京小巷。刺身拼盘里的每一片鱼生都透着新鲜的光泽，师傅刀工利落，厚薄恰到好处。寿司米粒粒分明，醋饭温度刚刚好。烤鳗鱼外皮微焦内里软糯，酱汁甜咸适中。整个用餐过程像一场安静的仪式，让人不自觉地放慢节奏细细品味。',
        en: 'Slide open the wooden door and you are transported to a quiet Tokyo alleyway. The sashimi platter glistens with freshness — each slice cut with precision, thick enough for substance yet thin enough for delicacy. Sushi rice is perfectly seasoned and body-temperature. Unagi is caramelized on the outside, meltingly tender within, lacquered in a balanced sweet-savory glaze. The entire meal feels like a quiet ritual that rewards slowing down.'
      },
      '烧烤': {
        zh: '烟火气十足的地道烧烤摊，还没走近就闻到孜然和炭火的焦香。羊肉串肥瘦相间烤得滋滋冒油，撒上辣椒面一口下去满嘴留香。烤鸡翅外皮焦脆肉质鲜嫩，烤茄子铺满蒜蓉香气扑鼻。配上一瓶冰啤酒，夏天的夜晚就该这么过。环境虽然嘈杂但那种热闹的氛围恰恰是烧烤的灵魂。',
        en: 'The smoky aroma of cumin and charcoal draws you in from blocks away. Lamb skewers alternate fat and lean, sizzling and dripping, finished with chili flakes for a mouth-filling punch. Chicken wings are charred-crisp outside, juicy inside. Whole eggplant buried under a mountain of garlic is intoxicating. Crack open an ice-cold beer — this is how summer nights are meant to be spent. Noisy? Absolutely. That is exactly the point.'
      },
      '湘菜': {
        zh: '湘菜的辣和川菜不同，是那种直接、纯粹、让人额头冒汗的香辣。剁椒鱼头是招牌，鲜红的剁椒铺满整个鱼头，鱼肉嫩滑吸饱了汤汁，吃完鱼头用剩下的汤汁拌面是隐藏吃法。小炒肉看似简单但火候和调味都到位，辣椒比肉还香。每一道菜都是米饭杀手，吃饱了还想再夹一筷子。',
        en: 'Hunan spice hits differently from Sichuan — it is direct, pure, forehead-sweating heat that also tastes incredible. The chopped chili fish head is iconic: a whole head blanketed in bright red chilies, the meat spoon-tender and soaked in flavor. Pro move: mix noodles into the remaining sauce. The stir-fried pork with peppers is deceptively simple but perfectly executed — the peppers might even outshine the meat. Every dish is a rice-destroyer.'
      },
      '面馆': {
        zh: '一碗好面的标准这里全占了：汤头熬得浓白鲜香，面条筋道有嚼劲，浇头量足味正。红烧牛肉面里的牛肉块大软烂，每一口都能吃到肉香和汤汁的交融。桌上还有油泼辣子和醋可以自己调味。价格实惠分量实在，附近的上班族都把这儿当食堂。简简单单的一碗面，却能吃出幸福感。',
        en: 'This bowl checks every box for a great noodle: the broth is milky-rich from hours of simmering, the noodles have that perfect chewy bounce, and the toppings are generous and well-seasoned. Braised beef chunks are fall-apart tender, each bite saturated with broth. DIY seasoning with chili oil and vinegar at the table. Affordable, substantial, and the local office crowd treats it as their canteen. Simple noodles, genuine happiness.'
      },
      '海鲜': {
        zh: '海鲜吃的就是一个"鲜"字，这家做到了。进门的海鲜池里虾蟹活蹦乱跳，现点现捞现做。清蒸鱼火候精准，鱼肉刚刚离骨，淋上蒸鱼豉油和热葱油，鲜味被激发到极致。蒜蓉粉丝蒸扇贝个个饱满，一口一个超级满足。环境宽敞适合请客，人均虽然不算便宜但吃得值。',
        en: 'Seafood is all about freshness, and this place nails it. The tanks at the entrance hold lively shrimp and crab — you pick, they cook. Steamed fish is timed to perfection: the flesh just releases from the bone, finished with sizzling scallion oil and soy sauce that amplifies the natural sweetness. Scallops with garlic vermicelli are plump and satisfying one-bite wonders. Spacious setting ideal for hosting. Not cheap, but worth every yuan.'
      },
      '韩料': {
        zh: '推门就是韩剧里的氛围感，墙上贴着韩文海报，电视里放着K-pop。小菜先上七八碟摆满半张桌子，光吃小菜就让人心情大好。烤五花肉在铁板上滋滋作响，包上生菜加蒜片和辣酱，一口咬下去层次丰富。石锅拌饭端上来时还在噼啪响，挖到锅底的锅巴是隐藏福利。炸鸡外酥里嫩裹着甜辣酱，配啤酒简直是犯规级美味。',
        en: 'Walking in feels like stepping onto a K-drama set — posters on the wall, K-pop on the screen. Banchan arrives first: seven or eight little dishes covering half the table, and they are delightful on their own. Samgyeopsal sizzles on the hot plate, ready to be wrapped in lettuce with garlic and ssamjang for a perfect bite. The dolsot bibimbap arrives crackling — dig to the bottom for the crispy nurungji. Korean fried chicken coated in sweet-spicy sauce paired with beer? Dangerously good.'
      },
      '西餐': {
        zh: '氛围感拿捏得死死的，烛光暖黄、桌布雪白、刀叉锃亮。前菜的摆盘像艺术品，主菜的火候体现了厨房功力——牛排切开是漂亮的粉红色，肉汁锁得完美。酱汁不是流水线的预制货，能吃出用心熬制的层次感。甜品是这顿饭的惊叹号，不甜腻但让人回味无穷。适合纪念日和重要约会。',
        en: 'The atmosphere is dialed in: warm candlelight, crisp white tablecloths, polished silverware. Starters arrive looking like gallery pieces. The mains showcase kitchen confidence — steak cuts to a beautiful rosy pink, juices perfectly sealed. Sauces taste built from scratch, layered and intentional, not from a packet. Dessert puts an exclamation point on the meal: restrained sweetness, lingering finish. Ideal for anniversaries and date nights that matter.'
      },
      '甜品': {
        zh: '甜食爱好者的天堂。橱窗里的每一款甜品都像精致的珠宝，让人每个都想点。招牌千层蛋糕的饼皮薄得透光，奶油轻盈不腻，叉子切下去的触感极度舒适。提拉米苏入口即化，咖啡和可可的苦甜平衡恰到好处。环境安静舒适，适合一个人发呆或者闺蜜下午茶。搭配一杯手冲咖啡，可以坐一整个下午。',
        en: 'A paradise for anyone with a sweet tooth. Every pastry in the display case looks like jewelry, making it impossible to choose just one. The signature mille crepe has translucent-thin layers and cream so light it almost floats — the fork glides through. Tiramisu dissolves on the tongue, the bitter-sweet coffee-cocoa balance hitting just right. Quiet and cozy, perfect for solo contemplation or a long catch-up over dessert and pour-over coffee.'
      },
      '咖啡': {
        zh: '还没推门就闻到咖啡豆的香气。咖啡师拉花手法娴熟，拿铁的奶泡绵密细腻，第一口就能喝出豆子的品质。手冲单品会附赠一张小卡片写着产地和风味描述，细节满分。店里放着恰到好处的爵士乐，座位之间有足够的距离感。Wi-Fi快插座多，是附近最舒服的移动办公空间。',
        en: 'The aroma of fresh beans greets you before you even open the door. The barista pulls latte art with practiced ease, and the microfoam is silky-smooth — you can taste the bean quality in the first sip. Pour-over singles come with a card noting origin and tasting notes: attention to detail at its finest. Jazz plays at just the right volume, and tables are well-spaced. Fast Wi-Fi and plentiful outlets make this the neighborhood\'s most comfortable workspace.'
      },
      '西北菜': {
        zh: '西北菜的豪爽劲儿在这家体现得淋漓尽致。手抓羊肉只用清水煮，蘸点椒盐就香得不行，吃的就是羊肉本身的品质。大盘鸡里的土豆比鸡还好吃，宽面吸饱了汤汁精华。BiangBiang面一根面条能装满一碗，油泼辣子滋啦一声香气炸开。分量大得惊人，建议空腹来并且多带几个人。',
        en: 'Northwest cuisine\'s generous spirit is on full display here. Hand-grabbed lamb is boiled in nothing but water with a pinch of salt — the fact that it tastes incredible speaks to the meat quality. The potatoes in da pan ji might outshine the chicken, and the wide belt noodles soak up every drop of that glorious sauce. Biangbiang noodles: one strand fills a whole bowl, finished with a dramatic sizzle of hot chili oil. Portions are enormous — come hungry and bring reinforcements.'
      },
      '素食': {
        zh: '颠覆你对素食的刻板印象。这里的每一道菜都充满创意，用豆制品和菌菇模拟出肉的质感，但味道完全自成一派。松茸汤清澈见底却鲜美无比，素狮子头松软入味，连"肉皮"都是花功夫做出来的。摆盘精美程度不输高端餐厅。吃完身体毫无负担感，反而有一种轻盈的满足。',
        en: 'This place shatters every vegetarian stereotype. Each dish brims with creativity — tofu and mushroom preparations mimic meaty textures but taste entirely original. Matsutake broth is crystal-clear yet intensely savory. The "lion\'s head" meatball is tender and flavorful, made painstakingly from plant ingredients. Plating rivals high-end restaurants. You leave feeling light, satisfied, and curiously energized rather than weighed down.'
      },
      '自助餐': {
        zh: '种类多到让人眼花缭乱，从海鲜刺身到铁板烧烤，从精致甜品到现切水果，整整一排取餐台望不到头。三文鱼刺身不限量随便吃，厚切的那种。铁板区的师傅现场煎牛排，火候可以按自己喜好来。服务员收空盘特别勤快，桌面始终干干净净。性价比在同价位自助里属于天花板水平。',
        en: 'The variety is dizzying — sashimi to teppanyaki, delicate pastries to freshly cut fruit, a buffet line that seems to stretch forever. Salmon sashimi is unlimited and properly thick-cut. The teppanyaki chef cooks your steak to order right in front of you. Staff clear empty plates with ninja-like efficiency, keeping your table pristine. Value-for-money is off the charts in its price bracket.'
      },
      '东北菜': {
        zh: '东北菜的实在劲儿让人感动。锅包肉外酥里嫩，酸甜汁挂得均匀，咬下去能听到脆响。地三鲜虽然名字朴素但土豆茄子青椒的组合就是下饭铁三角。酱骨架直接上手啃才过瘾，肉炖得软烂脱骨。菜量是南方餐厅的两三倍，服务员还会提醒你"够吃了别多点"，太实诚了。',
        en: 'Dongbei cooking\'s honest, generous soul shines here. Guo bao rou is crispy-shelled and tender inside, coated in a glossy sweet-sour sauce that crackles on the bite. Di san xian sounds humble — potatoes, eggplant, green peppers — but together they form an unbeatable rice-pairing trio. Pick up the soy-braised pork bones with your hands and gnaw every last bit off. Portions are 2-3x what southern restaurants serve, and the staff will warn you not to over-order. Refreshingly honest.'
      },
      '清真': {
        zh: '清真美食的魅力在于食材的纯粹和烹饪的真诚。手抓羊肉清水白煮却鲜香无比，肉质细嫩不带膻味。拉面师傅现场抻面，面条粗细均匀弹牙，牛肉汤清澈见底却醇厚浓郁。烤包子外皮酥脆内馅多汁，刚出炉时冒着热气最好吃。环境干净整洁，吃着放心。',
        en: 'The beauty of halal cuisine lies in ingredient purity and cooking honesty. Hand-grabbed lamb is boiled simply yet tastes rich and clean — tender, with none of the gaminess you might expect. The noodle master stretches dough by hand into perfectly even strands; the beef broth is crystal-clear yet deeply savory. Baked samsa are crispy-shelled with juicy filling, best devoured hot from the oven. Spotlessly clean throughout. Eat with complete peace of mind.'
      },
      '小吃': {
        zh: '本地人才知道的宝藏小吃聚集地。菜单密密麻麻一面墙，每样都不贵可以放心滚菜单。招牌的几样闭眼点都不会踩雷，味道就是那种"小时候"的记忆。出餐速度快到惊人，坐下来没几分钟就摆满一桌。环境虽然谈不上精致，但那种街头烟火气和热闹劲才是最正宗的市井味道。',
        en: 'A treasure trove of local snacks that only insiders know about. The menu covers an entire wall, and everything is cheap enough to order recklessly. The signature items are bulletproof — close your eyes and point, you will not be disappointed. Food arrives with astonishing speed; within minutes the table is covered. The setting is far from fancy, but that street-side energy and bustle is exactly where the most authentic flavors live.'
      },
      '京菜': {
        zh: '老字号的底蕴体现在每一个细节。烤鸭是绝对的招牌，师傅推车到桌边现场片鸭，刀起刀落间108片薄厚均匀，鸭皮蘸白糖入口即化，鸭肉卷饼配上甜面酱和葱丝黄瓜，一口下去层次丰富。芥末墩、芥末鸭掌这些传统凉菜做得也地道。装修是那种沉稳大气的京味儿风格，宴请长辈和外地朋友特别有面子。',
        en: 'The weight of heritage is felt in every detail. Peking duck is the undisputed star: the chef carves tableside with surgical precision, producing 108 even slices. Dip the crackling skin in sugar and watch it dissolve. Wrap the meat in a pancake with sweet bean sauce, scallions, and cucumber — one bite contains multitudes. Traditional cold dishes like mustard cabbage and mustard duck webs are equally authentic. The decor is stately, classic Beijing style. Perfect for hosting elders or out-of-town guests with serious face.'
      },
    };

    const defReview = isEn
      ? 'A well-regarded restaurant that consistently delivers quality food and good service. Regulars keep coming back for the reliable flavors, reasonable prices, and comfortable atmosphere. Worth adding to your personal food map.'
      : '口碑扎实的好店，品质稳定从不让人失望。回头客居多，说明味道经过了时间检验。环境舒服、服务到位，是那种可以放心推荐给朋友的靠谱选择。值得收入你的个人美食地图。';

    const catR = catReviews[cat] || { zh: defReview, en: defReview };
    const reviewText = isEn ? catR.en : catR.zh;

    const mustTryMap = {
      '火锅': isEn ? '鲜切牛肉、毛肚、鸭肠、手工虾滑' : 'Hand-Sliced Beef, Tripe, Duck Intestine, Handmade Shrimp Paste',
      '川菜': isEn ? '麻婆豆腐、回锅肉、水煮鱼、蒜泥白肉' : 'Mapo Tofu, Twice-Cooked Pork, Boiled Fish, Garlic White Pork',
      '粤菜': isEn ? '虾饺、烧鹅、白切鸡、杨枝甘露' : 'Shrimp Dumplings, Roast Goose, Poached Chicken, Mango Pomelo Sago',
      '日料': isEn ? '三文鱼刺身、烤鳗鱼、天妇罗、抹茶甜品' : 'Salmon Sashimi, Grilled Eel, Tempura, Matcha Dessert',
      '烧烤': isEn ? '羊肉串、烤鸡翅、蒜蓉烤茄子、烤生蚝' : 'Lamb Skewers, Chicken Wings, Garlic Eggplant, Grilled Oysters',
      '湘菜': isEn ? '剁椒鱼头、小炒肉、辣椒炒肉、擂辣椒皮蛋' : 'Chopped Chili Fish Head, Stir-Fried Pork, Chili Pork, Smashed Chili Century Egg',
      '面馆': isEn ? '红烧牛肉面、炸酱面、油泼面、酸辣粉' : 'Braised Beef Noodles, Zhajiang Noodles, Oil-Splashed Noodles, Hot & Sour Noodles',
      '海鲜': isEn ? '清蒸鱼、蒜蓉粉丝蒸扇贝、椒盐皮皮虾、姜葱炒蟹' : 'Steamed Fish, Garlic Scallop Vermicelli, Salt-Pepper Mantis Shrimp, Ginger-Scallion Crab',
      '韩料': isEn ? '烤五花肉、石锅拌饭、韩式炸鸡、部队锅' : 'BBQ Pork Belly, Stone Pot Bibimbap, Korean Fried Chicken, Army Stew',
      '西餐': isEn ? '肉眼牛排、黑松露薯条、凯撒沙拉、提拉米苏' : 'Ribeye Steak, Truffle Fries, Caesar Salad, Tiramisu',
      '甜品': isEn ? '千层蛋糕、提拉米苏、杨枝甘露、手工冰淇淋' : 'Mille Crepe, Tiramisu, Mango Sago, Artisan Gelato',
      '咖啡': isEn ? '拿铁、手冲单品、冷萃、提拉米苏' : 'Latte, Pour-Over Single Origin, Cold Brew, Tiramisu',
      '西北菜': isEn ? '手抓羊肉、大盘鸡、BiangBiang面、羊肉泡馍' : 'Hand-Grabbed Lamb, Big Plate Chicken, Biangbiang Noodles, Lamb Paomo',
      '素食': isEn ? '松茸汤、素狮子头、干煸四季豆、菌菇煲' : 'Matsutake Soup, Vegetarian Lion\'s Head, Dry-Fried Green Beans, Mushroom Clay Pot',
      '自助餐': isEn ? '三文鱼刺身、铁板牛排、芝士焗龙虾、法式甜品' : 'Salmon Sashimi, Teppanyaki Steak, Cheese-Baked Lobster, French Pastries',
      '东北菜': isEn ? '锅包肉、地三鲜、酱骨架、酸菜炖粉条' : 'Guo Bao Rou, Di San Xian, Soy-Braised Pork Bones, Pickled Cabbage Stew',
      '清真': isEn ? '手抓羊肉、兰州拉面、烤包子、大盘鸡' : 'Hand-Grabbed Lamb, Lanzhou Hand-Pulled Noodles, Baked Samsa, Big Plate Chicken',
      '小吃': isEn ? '小笼包、生煎、锅贴、臭豆腐' : 'Soup Dumplings, Pan-Fried Buns, Potstickers, Stinky Tofu',
      '京菜': isEn ? '北京烤鸭、炸酱面、芥末墩、宫廷糕点' : 'Peking Duck, Zhajiang Noodles, Mustard Cabbage, Imperial Pastries',
    };

    const mustTry = mustTryMap[cat] || (isEn ? '招牌菜品 · Signature Dishes' : 'Signature Dishes · 招牌菜品');

    const sceneMap = {
      '火锅': isEn ? '朋友聚会 · 家庭聚餐 · 冬日暖心首选' : '朋友聚会、家庭聚餐、冬日暖心首选',
      '川菜': isEn ? '嗜辣星人聚集地 · 下饭首选 · 朋友小聚' : '嗜辣星人聚集地、下饭首选、朋友小聚',
      '粤菜': isEn ? '家庭早茶 · 商务宴请 · 清淡养生' : '家庭早茶、商务宴请、清淡养生之选',
      '日料': isEn ? '浪漫约会 · 一人食 · 安静小聚' : '浪漫约会、一人食、安静小聚',
      '烧烤': isEn ? '深夜撸串 · 朋友聚会 · 夏日宵夜' : '深夜撸串、朋友聚会、夏日宵夜首选',
      '湘菜': isEn ? '无辣不欢 · 米饭杀手 · 实惠聚餐' : '无辣不欢的下饭首选、实惠聚餐',
      '面馆': isEn ? '一人食 · 工作餐 · 快速解决' : '一人食、工作餐、快速解决一顿',
      '海鲜': isEn ? '宴请聚餐 · 庆祝时刻 · 商务招待' : '宴请聚餐、庆祝时刻、商务招待',
      '韩料': isEn ? '闺蜜聚餐 · 韩剧同款 · 周末放松' : '闺蜜聚餐、韩剧同款、周末放松',
      '西餐': isEn ? '浪漫约会 · 纪念日 · 仪式感时刻' : '浪漫约会、纪念日、仪式感时刻',
      '甜品': isEn ? '下午茶 · 治愈时刻 · 闺蜜打卡' : '下午茶时光、治愈时刻、闺蜜打卡',
      '咖啡': isEn ? '办公小憩 · 独自放空 · 朋友聊天' : '办公小憩、独自放空、朋友聊天',
      '西北菜': isEn ? '豪爽聚餐 · 大口吃肉 · 面食爱好者' : '豪爽聚餐、大口吃肉、面食爱好者天堂',
      '素食': isEn ? '健康轻食 · 清净用餐 · 养生选择' : '健康轻食、清净用餐、养生之选',
      '自助餐': isEn ? '大快朵颐 · 聚会有排面 · 性价比之选' : '大快朵颐、聚会有排面、性价比之选',
      '东北菜': isEn ? '实在聚餐 · 大口吃肉 · 家庭聚会' : '实在聚餐、大口吃肉、家庭聚会',
      '清真': isEn ? '清真美食 · 地道风味 · 干净放心' : '清真美食、地道风味、干净放心',
      '小吃': isEn ? '逛吃逛吃 · 边走边吃 · 地道烟火气' : '逛吃逛吃、边走边吃、地道烟火气',
      '京菜': isEn ? '宴请长辈 · 外地朋友接待 · 讲究排面' : '宴请长辈、外地朋友接待、讲究排面',
    };

    const scene = sceneMap[cat] || (isEn ? '适合各种场景 · 品质之选' : '适合各种场景的品质之选');

    return {
      highlight: isEn ? (highlights + ' · ¥' + price + '/person') : (highlights + ' · 人均¥' + price),
      review: reviewText,
      mustTry: mustTry,
      scene: scene
    };
  }

  // ==================== AI 健康饮食分析 ====================
  async analyzeHealth(healthData) {
    const { height, weight, age, diseases, other } = healthData;
    // 计算BMI
    var bmi = '', bmiLevel = '';
    if (height && weight) {
      var h = parseFloat(height) / 100;
      var bmiVal = parseFloat(weight) / (h * h);
      bmi = bmiVal.toFixed(1);
      if (bmiVal < 18.5) bmiLevel = '偏瘦';
      else if (bmiVal < 24) bmiLevel = '正常';
      else if (bmiVal < 28) bmiLevel = '偏胖';
      else bmiLevel = '肥胖';
    }

    // 基于疾病的饮食禁忌映射
    var diseaseCautionMap = {
      '糖尿病': { caution: ['甜品','奶茶','烘焙','蛋糕','冰淇淋','含糖饮料','糯米类'], reason: '高糖/高GI食物会导致血糖波动' },
      '高血压': { caution: ['火锅','烧烤','油炸','咸菜','卤味','腊味','高盐'], reason: '高盐高油食物会升高血压' },
      '高血脂': { caution: ['油炸','烧烤','肥肉','内脏','奶油','黄油','高胆固醇'], reason: '高脂肪食物会加重血脂异常' },
      '痛风': { caution: ['海鲜','火锅','内脏','啤酒','龙虾','螃蟹','贝类'], reason: '高嘌呤食物会诱发痛风发作' },
      '胃病': { caution: ['川菜','湘菜','麻辣','重辣','生冷','酒类'], reason: '辛辣刺激食物会损伤胃黏膜' },
      '过敏体质': { caution: ['海鲜','坚果','牛奶','鸡蛋','芒果'], reason: '常见过敏原需谨慎尝试' },
      '减脂期': { caution: ['油炸','烧烤','火锅','自助餐','甜品','奶茶','快餐'], reason: '高热量食物不利于减脂目标' }
    };

    var allCaution = new Set();
    var allSafe = new Set(['日料','素食','清蒸','粤菜','沙拉','轻食','粥品']);
    var reasons = [];

    (diseases || []).forEach(function(d) {
      var map = diseaseCautionMap[d];
      if (map) {
        map.caution.forEach(function(c) { allCaution.add(c); });
        reasons.push(d + '：' + map.reason);
      }
    });

    // 如果有AI，使用AI增强分析
    if (this.enabled) {
      try {
        var prompt = '你是医学饮食顾问。根据以下用户健康数据，分析饮食建议。返回JSON：{"summary":"一句话健康饮食总结","cautionCuisines":["需谨慎的饮食类型"],"safeCuisines":["推荐的饮食类型"],"advice":"具体饮食建议(50字以内)","bmiLevel":"体重等级"}。';
        prompt += ' 身高' + (height || '未知') + 'cm，体重' + (weight || '未知') + 'kg，年龄' + (age || '未知') + '，疾病：' + ((diseases || []).join(',') || '无') + '，其他说明：' + (other || '无');
        var result = await this.callWithJSON(prompt, 0.5, 500);
        if (result) {
          result.bmi = bmi;
          result.bmiLevel = result.bmiLevel || bmiLevel;
          return result;
        }
      } catch (e) { console.log('[健康分析] AI增强失败，使用规则引擎:', e.message); }
    }

    // 规则引擎兜底
    var summary = '';
    if (diseases && diseases.length) {
      summary = '根据你的健康状况（' + diseases.join('、') + '），以下餐饮类型需谨慎选择，同时为你推荐了安全的饮食方向。';
    } else if (bmi) {
      summary = '你的BMI为' + bmi + '（' + bmiLevel + '）。请保持均衡饮食，享受美食的同时关注健康。';
    } else {
      summary = '请填写更多健康信息以获得精准的饮食建议。';
    }

    var advice = '';
    if (bmiLevel === '肥胖' || bmiLevel === '偏胖') {
      advice = '建议优先选择低脂、高蛋白的餐厅，如日料、轻食沙拉、蒸菜等。减少油炸和高热量食物摄入。';
    } else if (bmiLevel === '偏瘦') {
      advice = '建议增加优质蛋白和健康脂肪摄入，均衡搭配主食、肉类和蔬菜。';
    } else {
      advice = '保持多样化饮食，注意荤素搭配，适量即可。';
    }

    return {
      summary: summary,
      bmi: bmi,
      bmiLevel: bmiLevel,
      cautionCuisines: [...allCaution].slice(0, 8),
      safeCuisines: [...allSafe].slice(0, 6),
      advice: advice
    };
  }
}

// 单例
const aiConcierge = new AIFoodConcierge();
module.exports = aiConcierge;
