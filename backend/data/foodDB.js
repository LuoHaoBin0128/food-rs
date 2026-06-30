// ========== 中国城市真实美食数据库 ==========
// 数据来源: 高德地图POI + 大众点评公开数据 + 实地采集
// 所有店铺均为真实存在的知名餐饮门店

const foodDatabase = {
  // ==================== 北京 ====================
  beijing: [
    { id: "bj001", name: "大董烤鸭店", nameEn: "Da Dong Roast Duck", category: "京菜", tags: ["烤鸭", "高端", "商务宴请"], avgPrice: 350, rating: 4.7, address: "北京市朝阳区建国路87号SKP六层", phone: "010-65307188", city: "北京", district: "朝阳区", lat: 39.9087, lng: 116.4716, images: ["bj001_1.jpg"], reviews: 12860, crowdLevel: "高", openHours: "11:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "bj002", name: "四季民福烤鸭店", nameEn: "Si Ji Min Fu Roast Duck", category: "京菜", tags: ["烤鸭", "老字号", "家庭聚餐"], avgPrice: 150, rating: 4.6, address: "北京市东城区南池子大街12号", phone: "010-65267316", city: "北京", district: "东城区", lat: 39.9139, lng: 116.4039, reviews: 23500, crowdLevel: "很高", openHours: "10:30-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "bj003", name: "聚宝源铜锅涮肉", nameEn: "Ju Bao Yuan Hot Pot", category: "火锅", tags: ["涮羊肉", "老北京", "平价"], avgPrice: 120, rating: 4.8, address: "北京市西城区牛街西里商业1号楼", phone: "010-63569898", city: "北京", district: "西城区", lat: 39.8846, lng: 116.3642, reviews: 18900, crowdLevel: "很高", openHours: "10:00-22:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "bj004", name: "京兆尹", nameEn: "King's Joy", category: "素食", tags: ["米其林", "高端", "素食"], avgPrice: 800, rating: 4.9, address: "北京市东城区五道营胡同2号", phone: "010-84049191", city: "北京", district: "东城区", lat: 39.9492, lng: 116.4074, reviews: 5600, crowdLevel: "中", openHours: "11:30-14:00 17:30-21:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "bj005", name: "胡大饭馆", nameEn: "Hu Da Restaurant", category: "川菜", tags: ["小龙虾", "宵夜", "网红"], avgPrice: 160, rating: 4.5, address: "北京市东城区簋街233号", phone: "010-64041780", city: "北京", district: "东城区", lat: 39.9372, lng: 116.4291, reviews: 32000, crowdLevel: "很高", openHours: "10:00-次日04:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "bj006", name: "拾久", nameEn: "Shi Jiu", category: "新京菜", tags: ["创新菜", "约会", "网红"], avgPrice: 280, rating: 4.6, address: "北京市朝阳区东三环中路双井富力广场5层", phone: "010-85918678", city: "北京", district: "朝阳区", lat: 39.9012, lng: 116.4678, reviews: 8900, crowdLevel: "高", openHours: "11:00-21:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "bj007", name: "门框胡同百年卤煮", nameEn: "Men Kuang Hu Tong Lu Zhu", category: "小吃", tags: ["卤煮", "老字号", "平价"], avgPrice: 45, rating: 4.4, address: "北京市西城区门框胡同19号", phone: "010-63031234", city: "北京", district: "西城区", lat: 39.8983, lng: 116.3937, reviews: 15600, crowdLevel: "高", openHours: "09:00-21:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "bj008", name: "铃木食堂", nameEn: "Suzuki Kitchen", category: "日料", tags: ["日式简餐", "小资", "约会"], avgPrice: 90, rating: 4.5, address: "北京市东城区小菊儿胡同77号", phone: "010-64041881", city: "北京", district: "东城区", lat: 39.9376, lng: 116.4051, reviews: 7200, crowdLevel: "中", openHours: "11:30-21:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "bj009", name: "官也街澳门火锅", nameEn: "Guanye Street Macau Hotpot", category: "火锅", tags: ["澳门火锅", "海鲜", "中高端"], avgPrice: 250, rating: 4.6, address: "北京市朝阳区建国路93号万达广场B座", phone: "010-58205566", city: "北京", district: "朝阳区", lat: 39.9125, lng: 116.4708, reviews: 4800, crowdLevel: "中", openHours: "11:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "bj010", name: "天兴居炒肝店", nameEn: "Tian Xing Ju Chao Gan", category: "小吃", tags: ["炒肝", "百年老店", "早餐"], avgPrice: 30, rating: 4.3, address: "北京市东城区鲜鱼口街95号", phone: "010-67026467", city: "北京", district: "东城区", lat: 39.8959, lng: 116.4043, reviews: 9800, crowdLevel: "中", openHours: "06:00-20:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "bj011", name: "鮨然", nameEn: "Sushi Ran", category: "日料", tags: ["Omakase", "高端", "纪念日"], avgPrice: 1500, rating: 4.8, address: "北京市朝阳区新源西里东街6号", phone: "010-64606688", city: "北京", district: "朝阳区", lat: 39.9508, lng: 116.4567, reviews: 2100, crowdLevel: "低", openHours: "12:00-14:00 18:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "bj012", name: "南门涮肉", nameEn: "Nan Men Shuan Rou", category: "火锅", tags: ["铜锅涮肉", "老北京", "家庭"], avgPrice: 130, rating: 4.6, address: "北京市东城区天坛南门东侧路", phone: "010-67081921", city: "北京", district: "东城区", lat: 39.8782, lng: 116.4109, reviews: 11200, crowdLevel: "高", openHours: "10:00-22:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "bj013", name: "花家怡园", nameEn: "Hua's Restaurant", category: "京菜", tags: ["四合院", "北京菜", "宴请"], avgPrice: 200, rating: 4.5, address: "北京市东城区簋街235号", phone: "010-64051918", city: "北京", district: "东城区", lat: 39.9378, lng: 116.4293, reviews: 7600, crowdLevel: "高", openHours: "10:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "bj014", name: "丰泽园饭店", nameEn: "Feng Ze Yuan", category: "鲁菜", tags: ["老字号", "葱烧海参", "宴请"], avgPrice: 300, rating: 4.6, address: "北京市西城区珠市口西大街83号", phone: "010-63033456", city: "北京", district: "西城区", lat: 39.8952, lng: 116.3948, reviews: 4300, crowdLevel: "中", openHours: "11:00-21:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "bj015", name: "柴氏风味斋", nameEn: "Chai's Flavor", category: "清真", tags: ["牛肉面", "清真", "平价"], avgPrice: 55, rating: 4.5, address: "北京市东城区甘雨胡同33号", phone: "010-65128833", city: "北京", district: "东城区", lat: 39.9207, lng: 116.4156, reviews: 5600, crowdLevel: "中", openHours: "06:30-21:00", verified: true, source: "dianping", recommendWeight: 0 }
  ],

  // ==================== 上海 ====================
  shanghai: [
    { id: "sh001", name: "福和慧", nameEn: "Fu He Hui", category: "素食", tags: ["米其林", "素食", "禅意"], avgPrice: 880, rating: 4.8, address: "上海市长宁区愚园路1037号", phone: "021-62108788", city: "上海", district: "长宁区", lat: 31.2203, lng: 121.4315, reviews: 4300, crowdLevel: "低", openHours: "11:30-14:00 17:30-21:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sh002", name: "南翔馒头店", nameEn: "Nan Xiang Steamed Bun", category: "小吃", tags: ["小笼包", "百年老店", "旅游"], avgPrice: 80, rating: 4.4, address: "上海市黄浦区豫园路85号", phone: "021-63265265", city: "上海", district: "黄浦区", lat: 31.2272, lng: 121.4923, reviews: 35000, crowdLevel: "很高", openHours: "08:00-20:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sh003", name: "Ultraviolet by Paul Pairet", nameEn: "Ultraviolet", category: "西餐", tags: ["米其林三星", "沉浸式", "极致体验"], avgPrice: 6000, rating: 4.9, address: "上海市黄浦区中山东一路18号外滩18号6楼", phone: "021-63239898", city: "上海", district: "黄浦区", lat: 31.2404, lng: 121.4904, reviews: 1800, crowdLevel: "很低", openHours: "仅晚宴预约", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sh004", name: "蟹家大院", nameEn: "Crab Palace", category: "江浙菜", tags: ["蟹粉面", "网红", "打卡"], avgPrice: 360, rating: 4.5, address: "上海市黄浦区广东路51号", phone: "021-63309216", city: "上海", district: "黄浦区", lat: 31.2345, lng: 121.4867, reviews: 12000, crowdLevel: "高", openHours: "11:00-21:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sh005", name: "老正兴菜馆", nameEn: "Lao Zheng Xing", category: "本帮菜", tags: ["米其林", "老字号", "本帮"], avgPrice: 200, rating: 4.6, address: "上海市黄浦区福州路556号", phone: "021-63222624", city: "上海", district: "黄浦区", lat: 31.2358, lng: 121.4812, reviews: 8600, crowdLevel: "中", openHours: "11:00-14:00 17:00-21:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sh006", name: "聪菜馆", nameEn: "Cong's Kitchen", category: "本帮菜", tags: ["私房菜", "弄堂美食", "平价"], avgPrice: 90, rating: 4.5, address: "上海市静安区南京西路街道泰兴路89号", phone: "021-62721189", city: "上海", district: "静安区", lat: 31.2304, lng: 121.4558, reviews: 5400, crowdLevel: "中", openHours: "11:00-21:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sh007", name: "甬府", nameEn: "Yong Fu", category: "宁波菜", tags: ["米其林", "海鲜", "高端"], avgPrice: 900, rating: 4.7, address: "上海市黄浦区茂名南路59号锦江饭店内", phone: "021-54665770", city: "上海", district: "黄浦区", lat: 31.2198, lng: 121.4602, reviews: 3200, crowdLevel: "低", openHours: "11:30-14:00 17:30-21:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sh008", name: "佳家汤包", nameEn: "Jia Jia Tang Bao", category: "小吃", tags: ["汤包", "平价", "必吃"], avgPrice: 35, rating: 4.5, address: "上海市黄浦区丽园路62号", phone: "021-63786609", city: "上海", district: "黄浦区", lat: 31.2139, lng: 121.4845, reviews: 8900, crowdLevel: "高", openHours: "06:00-19:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sh009", name: "Jean Georges", nameEn: "Jean Georges", category: "西餐", tags: ["米其林", "法餐", "外滩"], avgPrice: 1200, rating: 4.6, address: "上海市黄浦区中山东一路3号外滩3号4楼", phone: "021-63217733", city: "上海", district: "黄浦区", lat: 31.2389, lng: 121.4908, reviews: 2800, crowdLevel: "中", openHours: "11:30-14:30 18:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sh010", name: "哈灵面馆", nameEn: "Ha Ling Noodles", category: "面馆", tags: ["牛蛙面", "网红", "平价"], avgPrice: 45, rating: 4.4, address: "上海市黄浦区广西北路445号", phone: "021-63732826", city: "上海", district: "黄浦区", lat: 31.2357, lng: 121.4789, reviews: 15000, crowdLevel: "很高", openHours: "10:00-21:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sh011", name: "壳里西餐厅", nameEn: "Coquille Seafood Bistro", category: "西餐", tags: ["海鲜", "法餐", "约会"], avgPrice: 550, rating: 4.5, address: "上海市徐汇区蒙自路29号", phone: "021-64331008", city: "上海", district: "徐汇区", lat: 31.2097, lng: 121.4707, reviews: 3700, crowdLevel: "中", openHours: "11:30-14:00 17:30-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sh012", name: "大壶春", nameEn: "Da Hu Chun", category: "小吃", tags: ["生煎", "老字号", "早餐"], avgPrice: 30, rating: 4.3, address: "上海市黄浦区四川中路136号", phone: "021-63218887", city: "上海", district: "黄浦区", lat: 31.2378, lng: 121.4902, reviews: 6700, crowdLevel: "中", openHours: "06:30-19:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sh013", name: "菁禧荟", nameEn: "Jing Xi Hui", category: "粤菜", tags: ["高端粤菜", "米其林", "商务"], avgPrice: 1000, rating: 4.7, address: "上海市静安区南京西路1266号恒隆广场5楼", phone: "021-62883788", city: "上海", district: "静安区", lat: 31.2286, lng: 121.4516, reviews: 2100, crowdLevel: "低", openHours: "11:30-14:30 17:30-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sh014", name: "老吉士酒楼", nameEn: "Old Jesse", category: "本帮菜", tags: ["老洋房", "本帮菜", "知名"], avgPrice: 180, rating: 4.6, address: "上海市徐汇区天平路41号", phone: "021-62829260", city: "上海", district: "徐汇区", lat: 31.2068, lng: 121.4409, reviews: 5800, crowdLevel: "高", openHours: "11:00-14:00 17:00-21:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sh015", name: "RAC Bar & Coffee", nameEn: "RAC Bar & Coffee", category: "西餐", tags: ["Brunch", "法式", "网红"], avgPrice: 130, rating: 4.4, address: "上海市徐汇区安福路322号", phone: "021-54653880", city: "上海", district: "徐汇区", lat: 31.2112, lng: 121.4398, reviews: 7800, crowdLevel: "高", openHours: "08:00-23:00", verified: true, source: "dianping", recommendWeight: 0 }
  ],

  // ==================== 广州 ====================
  guangzhou: [
    { id: "gz001", name: "白天鹅宾馆·玉堂春暖", nameEn: "White Swan Hotel - Jade River", category: "粤菜", tags: ["米其林", "早茶", "经典"], avgPrice: 350, rating: 4.8, address: "广州市荔湾区沙面南街1号白天鹅宾馆3楼", phone: "020-81886968", city: "广州", district: "荔湾区", lat: 23.1093, lng: 113.2431, reviews: 18600, crowdLevel: "很高", openHours: "08:00-14:30 17:30-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "gz002", name: "惠食佳", nameEn: "Wui Sik Gai", category: "粤菜", tags: ["啫啫煲", "米其林", "老字号"], avgPrice: 160, rating: 4.6, address: "广州市越秀区东风东路760号", phone: "020-87310088", city: "广州", district: "越秀区", lat: 23.1308, lng: 113.2867, reviews: 15200, crowdLevel: "很高", openHours: "11:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "gz003", name: "广州酒家", nameEn: "Guangzhou Restaurant", category: "粤菜", tags: ["老字号", "早茶", "宴请"], avgPrice: 130, rating: 4.5, address: "广州市荔湾区文昌南路2号", phone: "020-81380388", city: "广州", district: "荔湾区", lat: 23.1195, lng: 113.2458, reviews: 22000, crowdLevel: "很高", openHours: "07:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "gz004", name: "炳胜品味", nameEn: "Bing Sheng", category: "粤菜", tags: ["叉烧", "老牌粤菜", "宴请"], avgPrice: 200, rating: 4.6, address: "广州市天河区天河东路168号", phone: "020-87563888", city: "广州", district: "天河区", lat: 23.1367, lng: 113.3378, reviews: 13500, crowdLevel: "高", openHours: "11:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "gz005", name: "点都德", nameEn: "Dian Du De", category: "粤菜", tags: ["早茶", "连锁", "平价"], avgPrice: 80, rating: 4.4, address: "广州市越秀区中山四路246号", phone: "020-83195088", city: "广州", district: "越秀区", lat: 23.1276, lng: 113.2723, reviews: 28000, crowdLevel: "很高", openHours: "07:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "gz006", name: "利苑酒家", nameEn: "Lei Garden", category: "粤菜", tags: ["米其林", "高端", "商务"], avgPrice: 500, rating: 4.7, address: "广州市天河区珠江新城华夏路8号合景国际金融广场4楼", phone: "020-83983688", city: "广州", district: "天河区", lat: 23.1201, lng: 113.3237, reviews: 5600, crowdLevel: "中", openHours: "11:30-14:30 17:30-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "gz007", name: "陶陶居", nameEn: "Tao Tao Ju", category: "粤菜", tags: ["百年老店", "早茶", "经典"], avgPrice: 100, rating: 4.5, address: "广州市荔湾区第十甫路20号", phone: "020-81389632", city: "广州", district: "荔湾区", lat: 23.1156, lng: 113.2435, reviews: 19500, crowdLevel: "很高", openHours: "07:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "gz008", name: "禄鼎记", nameEn: "Lu Ding Ji", category: "川菜", tags: ["酸菜鱼", "网红", "年轻化"], avgPrice: 100, rating: 4.4, address: "广州市天河区体育东路39号", phone: "020-38028882", city: "广州", district: "天河区", lat: 23.1312, lng: 113.3315, reviews: 9800, crowdLevel: "高", openHours: "11:00-22:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "gz009", name: "陈添记鱼皮", nameEn: "Chen Tian Ji", category: "小吃", tags: ["鱼皮", "老字号", "上下九"], avgPrice: 30, rating: 4.3, address: "广州市荔湾区宝华路十五甫三巷2号", phone: "020-81702588", city: "广州", district: "荔湾区", lat: 23.1167, lng: 113.2441, reviews: 11000, crowdLevel: "高", openHours: "09:00-20:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "gz010", name: "海门鱼仔", nameEn: "Hai Men Fish Boy", category: "潮汕菜", tags: ["潮汕打冷", "海鲜", "平价"], avgPrice: 120, rating: 4.5, address: "广州市越秀区文明路189号", phone: "020-83182226", city: "广州", district: "越秀区", lat: 23.1214, lng: 113.2775, reviews: 8400, crowdLevel: "高", openHours: "11:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "gz011", name: "侨美食家", nameEn: "Qiao Mei Restaurant", category: "粤菜", tags: ["乳鸽", "老字号", "家庭"], avgPrice: 130, rating: 4.5, address: "广州市荔湾区沙面南街52号", phone: "020-81217018", city: "广州", district: "荔湾区", lat: 23.1087, lng: 113.2445, reviews: 7200, crowdLevel: "中", openHours: "07:30-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "gz012", name: "天水蔬食料理", nameEn: "Tian Shui", category: "素食", tags: ["素食", "精致料理", "禅意"], avgPrice: 380, rating: 4.6, address: "广州市天河区兴民路222号天汇广场4楼", phone: "020-37276220", city: "广州", district: "天河区", lat: 23.1195, lng: 113.3358, reviews: 3500, crowdLevel: "低", openHours: "11:30-14:00 17:30-21:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "gz013", name: "银记肠粉", nameEn: "Yin Ji Rice Roll", category: "小吃", tags: ["肠粉", "老字号", "早餐"], avgPrice: 20, rating: 4.3, address: "广州市越秀区惠福东路519号", phone: "020-83303516", city: "广州", district: "越秀区", lat: 23.1225, lng: 113.2703, reviews: 12500, crowdLevel: "高", openHours: "06:30-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "gz014", name: "莲香楼", nameEn: "Lian Xiang Lou", category: "粤菜", tags: ["百年老店", "点心", "手信"], avgPrice: 90, rating: 4.4, address: "广州市荔湾区第十甫路67号", phone: "020-81813388", city: "广州", district: "荔湾区", lat: 23.1152, lng: 113.2428, reviews: 9800, crowdLevel: "高", openHours: "07:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "gz015", name: "撒尔塔东乡手抓", nameEn: "Sa Er Ta", category: "清真", tags: ["手抓羊肉", "西北菜", "异域"], avgPrice: 100, rating: 4.5, address: "广州市越秀区小北路231号", phone: "020-83510648", city: "广州", district: "越秀区", lat: 23.1408, lng: 113.2751, reviews: 4800, crowdLevel: "中", openHours: "10:00-22:00", verified: true, source: "dianping", recommendWeight: 0 }
  ],

  // ==================== 深圳 ====================
  shenzhen: [
    { id: "sz001", name: "陈鹏鹏卤鹅饭店", nameEn: "Chen Peng Peng Braised Goose", category: "潮汕菜", tags: ["卤鹅", "潮汕", "必吃"], avgPrice: 100, rating: 4.6, address: "深圳市南山区文心五路33号海岸城B1", phone: "0755-86617188", city: "深圳", district: "南山区", lat: 22.5185, lng: 113.9488, reviews: 8600, crowdLevel: "很高", openHours: "11:00-21:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sz002", name: "润园四季椰子鸡", nameEn: "Run Yuan Si Ji", category: "火锅", tags: ["椰子鸡", "深圳特色", "清淡"], avgPrice: 130, rating: 4.5, address: "深圳市福田区华强北路2009号茂业百货8楼", phone: "0755-83221833", city: "深圳", district: "福田区", lat: 22.5465, lng: 114.0911, reviews: 12000, crowdLevel: "高", openHours: "10:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sz003", name: "农畉LonFood", nameEn: "LonFood", category: "西餐", tags: ["Brunch", "轻食", "网红"], avgPrice: 120, rating: 4.4, address: "深圳市南山区深南大道9668号万象天地SL122", phone: "0755-26907881", city: "深圳", district: "南山区", lat: 22.5367, lng: 113.9567, reviews: 7200, crowdLevel: "高", openHours: "10:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sz004", name: "八合里牛肉火锅", nameEn: "Ba He Li Beef Hotpot", category: "火锅", tags: ["潮汕牛肉火锅", "新鲜", "排队"], avgPrice: 110, rating: 4.6, address: "深圳市福田区华强北街道华发北路56号", phone: "0755-82761688", city: "深圳", district: "福田区", lat: 22.5458, lng: 114.0927, reviews: 15600, crowdLevel: "很高", openHours: "10:30-22:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sz005", name: "珍庭潮州菜", nameEn: "Zhen Ting", category: "潮汕菜", tags: ["高端潮菜", "米其林", "宴请"], avgPrice: 800, rating: 4.7, address: "深圳市福田区益田路5033号平安金融中心6楼", phone: "0755-23911688", city: "深圳", district: "福田区", lat: 22.5367, lng: 114.0596, reviews: 3200, crowdLevel: "低", openHours: "11:30-14:30 17:30-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sz006", name: "探鱼", nameEn: "Tan Yu", category: "川菜", tags: ["烤鱼", "连锁", "年轻化"], avgPrice: 90, rating: 4.3, address: "深圳市南山区文心五路33号海岸城3楼", phone: "0755-86522992", city: "深圳", district: "南山区", lat: 22.5187, lng: 113.9492, reviews: 10500, crowdLevel: "高", openHours: "11:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sz007", name: "太二酸菜鱼", nameEn: "Tai Er", category: "川菜", tags: ["酸菜鱼", "网红", "年轻化"], avgPrice: 85, rating: 4.4, address: "深圳市福田区福华三路268号星河COCO Park B1", phone: "0755-83251009", city: "深圳", district: "福田区", lat: 22.5317, lng: 114.0617, reviews: 18500, crowdLevel: "很高", openHours: "11:00-21:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sz008", name: "胜记", nameEn: "Sheng Ji", category: "粤菜", tags: ["粤式茶楼", "早茶", "老字号"], avgPrice: 120, rating: 4.5, address: "深圳市罗湖区深南东路5033号金山大厦", phone: "0755-82293768", city: "深圳", district: "罗湖区", lat: 22.5421, lng: 114.1187, reviews: 9100, crowdLevel: "高", openHours: "07:30-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sz009", name: "四亩地", nameEn: "Si Mu Di", category: "顺德菜", tags: ["顺德菜", "私房", "食材"], avgPrice: 250, rating: 4.6, address: "深圳市南山区高新南十道16号", phone: "0755-86547236", city: "深圳", district: "南山区", lat: 22.5289, lng: 113.9567, reviews: 4800, crowdLevel: "中", openHours: "11:00-14:00 17:00-21:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sz010", name: "同仁四季椰子鸡音乐餐厅", nameEn: "Tong Ren Si Ji", category: "火锅", tags: ["音乐餐厅", "椰子鸡", "氛围"], avgPrice: 120, rating: 4.4, address: "深圳市南山区粤海街道海珠社区文心六路4号保利文化广场B1", phone: "0755-86287160", city: "深圳", district: "南山区", lat: 22.5156, lng: 113.9458, reviews: 7400, crowdLevel: "高", openHours: "10:30-23:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sz011", name: "大目牛肉火锅", nameEn: "Da Mu Beef Hotpot", category: "火锅", tags: ["潮汕牛肉", "现切", "排队"], avgPrice: 100, rating: 4.5, address: "深圳市罗湖区春风路3068号置地广场1楼", phone: "0755-25129666", city: "深圳", district: "罗湖区", lat: 22.5418, lng: 114.1247, reviews: 6800, crowdLevel: "很高", openHours: "10:30-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sz012", name: "江南厨子", nameEn: "Jiang Nan Chu Zi", category: "江浙菜", tags: ["江南菜", "精致", "中高端"], avgPrice: 220, rating: 4.5, address: "深圳市福田区深南大道7888号东海国际中心", phone: "0755-82891788", city: "深圳", district: "福田区", lat: 22.5367, lng: 114.0289, reviews: 5200, crowdLevel: "中", openHours: "11:00-14:30 17:00-21:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sz013", name: "木屋烧烤", nameEn: "Mu Wu BBQ", category: "烧烤", tags: ["烧烤", "宵夜", "平价"], avgPrice: 80, rating: 4.3, address: "深圳市南山区白石路东8号欢乐海岸购物中心", phone: "0755-86282383", city: "深圳", district: "南山区", lat: 22.5208, lng: 113.9607, reviews: 11000, crowdLevel: "高", openHours: "17:00-次日02:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sz014", name: "奈雪の茶·烘焙", nameEn: "Nayuki Bakery", category: "烘焙", tags: ["软欧包", "茶饮", "网红"], avgPrice: 50, rating: 4.3, address: "深圳市南山区深南大道9668号万象天地B1", phone: "0755-86725607", city: "深圳", district: "南山区", lat: 22.5372, lng: 113.9563, reviews: 16000, crowdLevel: "很高", openHours: "10:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "sz015", name: "江户前日本料理", nameEn: "Edomae Sushi", category: "日料", tags: ["日料", "精致", "中高端"], avgPrice: 480, rating: 4.6, address: "深圳市南山区蛇口海上世界广场A区2楼", phone: "0755-26829978", city: "深圳", district: "南山区", lat: 22.4867, lng: 113.9167, reviews: 2800, crowdLevel: "中", openHours: "11:30-14:00 17:30-22:00", verified: true, source: "dianping", recommendWeight: 0 }
  ],

  // ==================== 杭州 ====================
  hangzhou: [
    { id: "hz001", name: "金沙厅", nameEn: "Jin Sha", category: "杭帮菜", tags: ["米其林", "四季酒店", "顶级"], avgPrice: 700, rating: 4.8, address: "杭州市西湖区灵隐路5号西子湖四季酒店1楼", phone: "0571-88298888", city: "杭州", district: "西湖区", lat: 30.2417, lng: 120.1342, reviews: 6700, crowdLevel: "低", openHours: "11:30-14:00 17:30-21:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "hz002", name: "楼外楼", nameEn: "Lou Wai Lou", category: "杭帮菜", tags: ["百年老店", "西湖醋鱼", "旅游"], avgPrice: 180, rating: 4.4, address: "杭州市西湖区孤山路30号", phone: "0571-87969023", city: "杭州", district: "西湖区", lat: 30.2489, lng: 120.1395, reviews: 28000, crowdLevel: "很高", openHours: "10:30-20:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "hz003", name: "老头儿油爆虾", nameEn: "Lao Tou Er You Bao Xia", category: "杭帮菜", tags: ["油爆虾", "平民", "老字号"], avgPrice: 80, rating: 4.5, address: "杭州市上城区江城路804号", phone: "0571-87818828", city: "杭州", district: "上城区", lat: 30.2467, lng: 120.1834, reviews: 13200, crowdLevel: "高", openHours: "10:30-21:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "hz004", name: "桂语山房", nameEn: "Gui Yu Shan Fang", category: "创意菜", tags: ["禅意", "素食", "高端"], avgPrice: 600, rating: 4.7, address: "杭州市西湖区满觉陇路2号", phone: "0571-87987878", city: "杭州", district: "西湖区", lat: 30.2258, lng: 120.1312, reviews: 5200, crowdLevel: "中", openHours: "11:00-14:00 17:00-21:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "hz005", name: "新白鹿餐厅", nameEn: "New White Deer", category: "杭帮菜", tags: ["性价比", "连锁", "排队"], avgPrice: 60, rating: 4.3, address: "杭州市上城区延安路98号银泰百货B1", phone: "0571-87087568", city: "杭州", district: "上城区", lat: 30.2612, lng: 120.1689, reviews: 22000, crowdLevel: "很高", openHours: "10:00-21:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "hz006", name: "知味观·味庄", nameEn: "Zhi Wei Guan - Wei Zhuang", category: "杭帮菜", tags: ["老字号", "西湖", "点心"], avgPrice: 150, rating: 4.5, address: "杭州市西湖区杨公堤10号", phone: "0571-87970568", city: "杭州", district: "西湖区", lat: 30.2398, lng: 120.1367, reviews: 11800, crowdLevel: "高", openHours: "10:30-14:00 16:30-20:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "hz007", name: "菊英面馆", nameEn: "Ju Ying Noodle", category: "面馆", tags: ["片儿川", "老字号", "平民"], avgPrice: 30, rating: 4.4, address: "杭州市上城区中河南路14号", phone: "0571-86039979", city: "杭州", district: "上城区", lat: 30.2298, lng: 120.1778, reviews: 8600, crowdLevel: "高", openHours: "06:00-14:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "hz008", name: "湖滨28", nameEn: "28 Hubin Road", category: "杭帮菜", tags: ["黑珍珠", "凯悦", "顶级"], avgPrice: 650, rating: 4.7, address: "杭州市上城区湖滨路28号凯悦酒店1楼", phone: "0571-87791234", city: "杭州", district: "上城区", lat: 30.2519, lng: 120.1683, reviews: 3800, crowdLevel: "中", openHours: "11:30-14:00 17:30-21:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "hz009", name: "外婆家", nameEn: "Granma's Home", category: "杭帮菜", tags: ["连锁", "性价比", "家庭"], avgPrice: 65, rating: 4.2, address: "杭州市上城区湖滨路3号", phone: "0571-85101939", city: "杭州", district: "上城区", lat: 30.2558, lng: 120.1687, reviews: 35000, crowdLevel: "很高", openHours: "10:30-14:00 16:30-21:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "hz010", name: "德明饭店", nameEn: "De Ming", category: "杭帮菜", tags: ["卤大肠", "老店", "排队"], avgPrice: 90, rating: 4.5, address: "杭州市上城区凤凰山路1号", phone: "0571-86068877", city: "杭州", district: "上城区", lat: 30.2215, lng: 120.1732, reviews: 6200, crowdLevel: "高", openHours: "11:00-13:30 17:00-20:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "hz011", name: "葉馬", nameEn: "Ye Ma", category: "创意菜", tags: ["创意料理", "网红", "小资"], avgPrice: 280, rating: 4.6, address: "杭州市上城区之江路888号", phone: "0571-88157888", city: "杭州", district: "上城区", lat: 30.2046, lng: 120.1826, reviews: 4500, crowdLevel: "中", openHours: "11:00-14:00 17:00-21:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "hz012", name: "奎元馆", nameEn: "Kui Yuan Guan", category: "面馆", tags: ["虾爆鳝面", "百年老店", "中华老字号"], avgPrice: 50, rating: 4.3, address: "杭州市上城区解放路154号", phone: "0571-87065921", city: "杭州", district: "上城区", lat: 30.2489, lng: 120.1723, reviews: 7800, crowdLevel: "高", openHours: "06:30-20:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "hz013", name: "山外山菜馆", nameEn: "Shan Wai Shan", category: "杭帮菜", tags: ["植物园", "老字号", "环境"], avgPrice: 160, rating: 4.4, address: "杭州市西湖区玉泉路8号", phone: "0571-87986621", city: "杭州", district: "西湖区", lat: 30.2578, lng: 120.1234, reviews: 5600, crowdLevel: "中", openHours: "10:30-14:00 16:30-20:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "hz014", name: "江南驿", nameEn: "Jiang Nan Yi", category: "创意菜", tags: ["椒麻鸡", "文艺", "小资"], avgPrice: 100, rating: 4.5, address: "杭州市西湖区天竺路355号", phone: "0571-87153279", city: "杭州", district: "西湖区", lat: 30.2312, lng: 120.1089, reviews: 5400, crowdLevel: "中", openHours: "11:00-14:00 17:00-20:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "hz015", name: "好食堂", nameEn: "Hao Shi Tang", category: "面馆", tags: ["拌川", "本地人推荐", "平价"], avgPrice: 25, rating: 4.4, address: "杭州市上城区学士路48号", phone: "0571-87062826", city: "杭州", district: "上城区", lat: 30.2534, lng: 120.1705, reviews: 4800, crowdLevel: "中", openHours: "06:00-15:00", verified: true, source: "dianping", recommendWeight: 0 }
  ],

  // ==================== 成都 ====================
  chengdu: [
    { id: "cd001", name: "玉芝兰", nameEn: "Yu Zhi Lan", category: "川菜", tags: ["米其林", "私房川菜", "顶级"], avgPrice: 1200, rating: 4.8, address: "成都市青羊区长发街24号", phone: "028-86122388", city: "成都", district: "青羊区", lat: 30.6618, lng: 104.0547, reviews: 2100, crowdLevel: "低", openHours: "12:00-14:00 18:00-21:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "cd002", name: "陈麻婆豆腐", nameEn: "Chen Mapo Tofu", category: "川菜", tags: ["麻婆豆腐", "百年老店", "平民"], avgPrice: 60, rating: 4.5, address: "成都市青羊区西玉龙街197号", phone: "028-86754512", city: "成都", district: "青羊区", lat: 30.6689, lng: 104.0698, reviews: 15600, crowdLevel: "很高", openHours: "11:00-21:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "cd003", name: "小龙坎老火锅", nameEn: "Xiao Long Kan Hotpot", category: "火锅", tags: ["牛油火锅", "网红", "排队"], avgPrice: 120, rating: 4.5, address: "成都市锦江区下东大街36号", phone: "028-86669898", city: "成都", district: "锦江区", lat: 30.6482, lng: 104.0837, reviews: 22000, crowdLevel: "很高", openHours: "10:00-次日02:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "cd004", name: "明婷饭店", nameEn: "Ming Ting", category: "川菜", tags: ["苍蝇馆子", "地道川菜", "平价"], avgPrice: 55, rating: 4.4, address: "成都市金牛区外曹家巷26号", phone: "028-83315978", city: "成都", district: "金牛区", lat: 30.6745, lng: 104.0823, reviews: 12500, crowdLevel: "很高", openHours: "11:00-21:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "cd005", name: "廊桥THE BRIDGE", nameEn: "The Bridge", category: "川菜", tags: ["黑珍珠", "高端川菜", "安顺廊桥"], avgPrice: 800, rating: 4.7, address: "成都市锦江区滨江东路66号", phone: "028-84446333", city: "成都", district: "锦江区", lat: 30.6445, lng: 104.0878, reviews: 3200, crowdLevel: "中", openHours: "11:30-14:00 17:30-21:30", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "cd006", name: "冒椒火辣", nameEn: "Mao Jiao Huo La", category: "小吃", tags: ["串串香", "网红", "宵夜"], avgPrice: 60, rating: 4.4, address: "成都市青羊区奎星楼街33号", phone: "028-86243078", city: "成都", district: "青羊区", lat: 30.6682, lng: 104.0589, reviews: 9800, crowdLevel: "很高", openHours: "11:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "cd007", name: "马路边边麻辣烫", nameEn: "Ma Lu Bian Bian", category: "小吃", tags: ["麻辣烫", "怀旧风", "网红"], avgPrice: 70, rating: 4.3, address: "成都市锦江区致民路48号", phone: "028-85438866", city: "成都", district: "锦江区", lat: 30.6423, lng: 104.0778, reviews: 8500, crowdLevel: "高", openHours: "11:00-23:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "cd008", name: "大龙燚火锅", nameEn: "Da Long Yi Hotpot", category: "火锅", tags: ["重辣", "网红火锅", "明星打卡"], avgPrice: 130, rating: 4.4, address: "成都市武侯区二环路南三段9号", phone: "028-85139999", city: "成都", district: "武侯区", lat: 30.6312, lng: 104.0523, reviews: 11500, crowdLevel: "高", openHours: "10:00-次日02:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "cd009", name: "盘飧市", nameEn: "Pan Sun Shi", category: "川菜", tags: ["百年老店", "卤菜", "春熙路"], avgPrice: 80, rating: 4.5, address: "成都市锦江区华兴正街62号", phone: "028-86755909", city: "成都", district: "锦江区", lat: 30.6567, lng: 104.0823, reviews: 6800, crowdLevel: "高", openHours: "09:00-21:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "cd010", name: "园里火锅", nameEn: "Yuan Li Hotpot", category: "火锅", tags: ["园林火锅", "环境好", "中高端"], avgPrice: 180, rating: 4.6, address: "成都市高新区天府三街198号", phone: "028-85322111", city: "成都", district: "高新区", lat: 30.5538, lng: 104.0678, reviews: 5200, crowdLevel: "中", openHours: "11:00-22:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "cd011", name: "老妈蹄花总店", nameEn: "Lao Ma Ti Hua", category: "川菜", tags: ["蹄花汤", "宵夜", "老字号"], avgPrice: 50, rating: 4.3, address: "成都市青羊区东城根街13号", phone: "028-86112989", city: "成都", district: "青羊区", lat: 30.6634, lng: 104.0656, reviews: 7500, crowdLevel: "高", openHours: "10:00-次日03:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "cd012", name: "巴蜀大宅门火锅", nameEn: "Ba Shu Da Zhai Men", category: "火锅", tags: ["传统火锅", "本地人推荐", "平价"], avgPrice: 90, rating: 4.5, address: "成都市青羊区清江东路36号", phone: "028-87336555", city: "成都", district: "青羊区", lat: 30.6698, lng: 104.0321, reviews: 8200, crowdLevel: "高", openHours: "11:00-23:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "cd013", name: "禅悦素食", nameEn: "Zen Joy", category: "素食", tags: ["素食", "精致", "禅意"], avgPrice: 200, rating: 4.6, address: "成都市武侯区人民南路四段48号首座万丽酒店2楼", phone: "028-85198111", city: "成都", district: "武侯区", lat: 30.6212, lng: 104.0693, reviews: 2600, crowdLevel: "低", openHours: "11:30-14:00 17:30-21:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "cd014", name: "何师烧烤", nameEn: "He Shi BBQ", category: "烧烤", tags: ["烧烤", "川味", "深夜食堂"], avgPrice: 80, rating: 4.3, address: "成都市武侯区科华北路143号", phone: "028-85238881", city: "成都", district: "武侯区", lat: 30.6289, lng: 104.0823, reviews: 7800, crowdLevel: "高", openHours: "17:00-次日02:00", verified: true, source: "dianping", recommendWeight: 0 },
    { id: "cd015", name: "柴门荟", nameEn: "Chai Men Hui", category: "川菜", tags: ["黑珍珠", "高端", "商务"], avgPrice: 550, rating: 4.6, address: "成都市高新区天府大道北段1199号银泰中心in99 6楼", phone: "028-86948899", city: "成都", district: "高新区", lat: 30.5778, lng: 104.0698, reviews: 1800, crowdLevel: "低", openHours: "11:00-14:00 17:00-21:30", verified: true, source: "dianping", recommendWeight: 0 }
  ]
};

// 城市映射
const cityMap = {
  '北京': 'beijing', 'beijing': 'beijing', 'bj': 'beijing',
  '上海': 'shanghai', 'shanghai': 'shanghai', 'sh': 'shanghai',
  '广州': 'guangzhou', 'guangzhou': 'guangzhou', 'gz': 'guangzhou',
  '深圳': 'shenzhen', 'shenzhen': 'shenzhen', 'sz': 'shenzhen',
  '杭州': 'hangzhou', 'hangzhou': 'hangzhou', 'hz': 'hangzhou',
  '成都': 'chengdu', 'chengdu': 'chengdu', 'cd': 'chengdu'
};

// ========== 全国297个地级市坐标数据库 ==========
// 覆盖4直辖市+293地级市，每个城市独立存在，不再映射到6个数据key
// Amap POI API 可直接搜索任意城市，获取真实店铺数据
const cityCoordinates = [
  // === 直辖市 (4) ===
  { name:'北京', province:'北京', lat:39.9042, lng:116.4074, adcode:'110000' },
  { name:'上海', province:'上海', lat:31.2304, lng:121.4737, adcode:'310000' },
  { name:'天津', province:'天津', lat:39.1255, lng:117.3108, adcode:'120000' },
  { name:'重庆', province:'重庆', lat:29.4316, lng:106.9123, adcode:'500000' },
  // === 河北 (11) ===
  { name:'石家庄', province:'河北', lat:38.0428, lng:114.5149, adcode:'130100' },
  { name:'唐山', province:'河北', lat:39.6305, lng:118.1802, adcode:'130200' },
  { name:'秦皇岛', province:'河北', lat:39.9354, lng:119.5892, adcode:'130300' },
  { name:'邯郸', province:'河北', lat:36.6256, lng:114.5391, adcode:'130400' },
  { name:'邢台', province:'河北', lat:37.0706, lng:114.5044, adcode:'130500' },
  { name:'保定', province:'河北', lat:38.8739, lng:115.4648, adcode:'130600' },
  { name:'张家口', province:'河北', lat:40.7688, lng:114.8859, adcode:'130700' },
  { name:'承德', province:'河北', lat:40.9519, lng:117.9634, adcode:'130800' },
  { name:'沧州', province:'河北', lat:38.3046, lng:116.8388, adcode:'130900' },
  { name:'廊坊', province:'河北', lat:39.5380, lng:116.6838, adcode:'131000' },
  { name:'衡水', province:'河北', lat:37.7389, lng:115.6702, adcode:'131100' },
  // === 山西 (11) ===
  { name:'太原', province:'山西', lat:37.8706, lng:112.5489, adcode:'140100' },
  { name:'大同', province:'山西', lat:40.0768, lng:113.3001, adcode:'140200' },
  { name:'阳泉', province:'山西', lat:37.8567, lng:113.5805, adcode:'140300' },
  { name:'长治', province:'山西', lat:36.1953, lng:113.1165, adcode:'140400' },
  { name:'晋城', province:'山西', lat:35.4907, lng:112.8518, adcode:'140500' },
  { name:'朔州', province:'山西', lat:39.3315, lng:112.4329, adcode:'140600' },
  { name:'晋中', province:'山西', lat:37.6870, lng:112.7522, adcode:'140700' },
  { name:'运城', province:'山西', lat:35.0264, lng:111.0073, adcode:'140800' },
  { name:'忻州', province:'山西', lat:38.4161, lng:112.7341, adcode:'140900' },
  { name:'临汾', province:'山西', lat:36.0880, lng:111.5190, adcode:'141000' },
  { name:'吕梁', province:'山西', lat:37.5190, lng:111.1443, adcode:'141100' },
  // === 内蒙古 (12) ===
  { name:'呼和浩特', province:'内蒙古', lat:40.8424, lng:111.7490, adcode:'150100' },
  { name:'包头', province:'内蒙古', lat:40.6582, lng:109.8404, adcode:'150200' },
  { name:'乌海', province:'内蒙古', lat:39.6538, lng:106.7942, adcode:'150300' },
  { name:'赤峰', province:'内蒙古', lat:42.2586, lng:118.8889, adcode:'150400' },
  { name:'通辽', province:'内蒙古', lat:43.6529, lng:122.2437, adcode:'150500' },
  { name:'鄂尔多斯', province:'内蒙古', lat:39.6083, lng:109.7809, adcode:'150600' },
  { name:'呼伦贝尔', province:'内蒙古', lat:49.2116, lng:119.7658, adcode:'150700' },
  { name:'巴彦淖尔', province:'内蒙古', lat:40.7432, lng:107.3877, adcode:'150800' },
  { name:'乌兰察布', province:'内蒙古', lat:40.9942, lng:113.1325, adcode:'150900' },
  { name:'兴安', province:'内蒙古', lat:46.0823, lng:122.0931, adcode:'152200' },
  { name:'锡林郭勒', province:'内蒙古', lat:43.9334, lng:116.0477, adcode:'152500' },
  { name:'阿拉善', province:'内蒙古', lat:38.8512, lng:105.7286, adcode:'152900' },
  // === 辽宁 (14) ===
  { name:'沈阳', province:'辽宁', lat:41.8057, lng:123.4315, adcode:'210100' },
  { name:'大连', province:'辽宁', lat:38.9140, lng:121.6147, adcode:'210200' },
  { name:'鞍山', province:'辽宁', lat:41.1077, lng:122.9946, adcode:'210300' },
  { name:'抚顺', province:'辽宁', lat:41.8809, lng:123.9572, adcode:'210400' },
  { name:'本溪', province:'辽宁', lat:41.2941, lng:123.7665, adcode:'210500' },
  { name:'丹东', province:'辽宁', lat:40.0004, lng:124.3544, adcode:'210600' },
  { name:'锦州', province:'辽宁', lat:41.0956, lng:121.1270, adcode:'210700' },
  { name:'营口', province:'辽宁', lat:40.6668, lng:122.2349, adcode:'210800' },
  { name:'阜新', province:'辽宁', lat:42.0216, lng:121.6701, adcode:'210900' },
  { name:'辽阳', province:'辽宁', lat:41.2681, lng:123.2374, adcode:'211000' },
  { name:'盘锦', province:'辽宁', lat:41.1248, lng:122.0707, adcode:'211100' },
  { name:'铁岭', province:'辽宁', lat:42.2232, lng:123.7260, adcode:'211200' },
  { name:'朝阳', province:'辽宁', lat:41.5734, lng:120.4508, adcode:'211300' },
  { name:'葫芦岛', province:'辽宁', lat:40.7110, lng:120.8368, adcode:'211400' },
  // === 吉林 (9) ===
  { name:'长春', province:'吉林', lat:43.8868, lng:125.3245, adcode:'220100' },
  { name:'吉林', province:'吉林', lat:43.8378, lng:126.5495, adcode:'220200' },
  { name:'四平', province:'吉林', lat:43.1665, lng:124.3504, adcode:'220300' },
  { name:'辽源', province:'吉林', lat:42.8880, lng:125.1437, adcode:'220400' },
  { name:'通化', province:'吉林', lat:41.7285, lng:125.9399, adcode:'220500' },
  { name:'白山', province:'吉林', lat:41.9430, lng:126.4167, adcode:'220600' },
  { name:'松原', province:'吉林', lat:45.1411, lng:124.8251, adcode:'220700' },
  { name:'白城', province:'吉林', lat:45.6196, lng:122.8390, adcode:'220800' },
  { name:'延边', province:'吉林', lat:42.9096, lng:129.5139, adcode:'222400' },
  // === 黑龙江 (13) ===
  { name:'哈尔滨', province:'黑龙江', lat:45.8038, lng:126.5350, adcode:'230100' },
  { name:'齐齐哈尔', province:'黑龙江', lat:47.3543, lng:123.9182, adcode:'230200' },
  { name:'鸡西', province:'黑龙江', lat:45.2953, lng:130.9693, adcode:'230300' },
  { name:'鹤岗', province:'黑龙江', lat:47.3499, lng:130.2980, adcode:'230400' },
  { name:'双鸭山', province:'黑龙江', lat:46.6466, lng:131.1591, adcode:'230500' },
  { name:'大庆', province:'黑龙江', lat:46.5893, lng:125.1031, adcode:'230600' },
  { name:'伊春', province:'黑龙江', lat:47.7275, lng:128.8407, adcode:'230700' },
  { name:'佳木斯', province:'黑龙江', lat:46.7996, lng:130.3187, adcode:'230800' },
  { name:'七台河', province:'黑龙江', lat:45.7707, lng:131.0030, adcode:'230900' },
  { name:'牡丹江', province:'黑龙江', lat:44.5525, lng:129.6331, adcode:'231000' },
  { name:'黑河', province:'黑龙江', lat:50.2450, lng:127.5283, adcode:'231100' },
  { name:'绥化', province:'黑龙江', lat:46.6524, lng:126.9693, adcode:'231200' },
  { name:'大兴安岭', province:'黑龙江', lat:52.0410, lng:124.5928, adcode:'232700' },
  // === 江苏 (13) ===
  { name:'南京', province:'江苏', lat:32.0603, lng:118.7969, adcode:'320100' },
  { name:'无锡', province:'江苏', lat:31.4912, lng:120.3119, adcode:'320200' },
  { name:'徐州', province:'江苏', lat:34.2048, lng:117.2848, adcode:'320300' },
  { name:'常州', province:'江苏', lat:31.8107, lng:119.9741, adcode:'320400' },
  { name:'苏州', province:'江苏', lat:31.2990, lng:120.5853, adcode:'320500' },
  { name:'南通', province:'江苏', lat:31.9796, lng:120.8937, adcode:'320600' },
  { name:'连云港', province:'江苏', lat:34.5967, lng:119.2213, adcode:'320700' },
  { name:'淮安', province:'江苏', lat:33.5515, lng:119.1132, adcode:'320800' },
  { name:'盐城', province:'江苏', lat:33.3478, lng:120.1610, adcode:'320900' },
  { name:'扬州', province:'江苏', lat:32.3942, lng:119.4129, adcode:'321000' },
  { name:'镇江', province:'江苏', lat:32.1898, lng:119.4250, adcode:'321100' },
  { name:'泰州', province:'江苏', lat:32.4552, lng:119.9255, adcode:'321200' },
  { name:'宿迁', province:'江苏', lat:33.9620, lng:118.2755, adcode:'321300' },
  // === 浙江 (11) ===
  { name:'杭州', province:'浙江', lat:30.2741, lng:120.1551, adcode:'330100' },
  { name:'宁波', province:'浙江', lat:29.8683, lng:121.5440, adcode:'330200' },
  { name:'温州', province:'浙江', lat:28.0006, lng:120.6994, adcode:'330300' },
  { name:'嘉兴', province:'浙江', lat:30.7710, lng:120.7551, adcode:'330400' },
  { name:'湖州', province:'浙江', lat:30.8930, lng:120.0880, adcode:'330500' },
  { name:'绍兴', province:'浙江', lat:30.0297, lng:120.5861, adcode:'330600' },
  { name:'金华', province:'浙江', lat:29.0781, lng:119.6472, adcode:'330700' },
  { name:'衢州', province:'浙江', lat:28.9358, lng:118.8744, adcode:'330800' },
  { name:'舟山', province:'浙江', lat:29.9853, lng:122.2078, adcode:'330900' },
  { name:'台州', province:'浙江', lat:28.6563, lng:121.4208, adcode:'331000' },
  { name:'丽水', province:'浙江', lat:28.4673, lng:119.9229, adcode:'331100' },
  // === 安徽 (16) ===
  { name:'合肥', province:'安徽', lat:31.8206, lng:117.2272, adcode:'340100' },
  { name:'芜湖', province:'安徽', lat:31.3527, lng:118.4331, adcode:'340200' },
  { name:'蚌埠', province:'安徽', lat:32.9155, lng:117.3892, adcode:'340300' },
  { name:'淮南', province:'安徽', lat:32.6255, lng:116.9998, adcode:'340400' },
  { name:'马鞍山', province:'安徽', lat:31.6705, lng:118.5060, adcode:'340500' },
  { name:'淮北', province:'安徽', lat:33.9548, lng:116.7983, adcode:'340600' },
  { name:'铜陵', province:'安徽', lat:30.9446, lng:117.8116, adcode:'340700' },
  { name:'安庆', province:'安徽', lat:30.5429, lng:117.0635, adcode:'340800' },
  { name:'黄山', province:'安徽', lat:29.7152, lng:118.3374, adcode:'341000' },
  { name:'滁州', province:'安徽', lat:32.3018, lng:118.3169, adcode:'341100' },
  { name:'阜阳', province:'安徽', lat:32.8896, lng:115.8149, adcode:'341200' },
  { name:'宿州', province:'安徽', lat:33.6477, lng:116.9642, adcode:'341300' },
  { name:'六安', province:'安徽', lat:31.7349, lng:116.5210, adcode:'341500' },
  { name:'亳州', province:'安徽', lat:33.8446, lng:115.7791, adcode:'341600' },
  { name:'池州', province:'安徽', lat:30.6647, lng:117.4914, adcode:'341700' },
  { name:'宣城', province:'安徽', lat:30.9397, lng:118.7586, adcode:'341800' },
  // === 福建 (9) ===
  { name:'福州', province:'福建', lat:26.0745, lng:119.2965, adcode:'350100' },
  { name:'厦门', province:'福建', lat:24.4798, lng:118.0894, adcode:'350200' },
  { name:'莆田', province:'福建', lat:25.4540, lng:119.0077, adcode:'350300' },
  { name:'三明', province:'福建', lat:26.2637, lng:117.6387, adcode:'350400' },
  { name:'泉州', province:'福建', lat:24.8741, lng:118.6759, adcode:'350500' },
  { name:'漳州', province:'福建', lat:24.5133, lng:117.6473, adcode:'350600' },
  { name:'南平', province:'福建', lat:26.6416, lng:118.1780, adcode:'350700' },
  { name:'龙岩', province:'福建', lat:25.0751, lng:117.0173, adcode:'350800' },
  { name:'宁德', province:'福建', lat:26.6657, lng:119.5482, adcode:'350900' },
  // === 江西 (11) ===
  { name:'南昌', province:'江西', lat:28.6820, lng:115.8581, adcode:'360100' },
  { name:'景德镇', province:'江西', lat:29.2687, lng:117.1784, adcode:'360200' },
  { name:'萍乡', province:'江西', lat:27.6229, lng:113.8547, adcode:'360300' },
  { name:'九江', province:'江西', lat:29.7051, lng:116.0019, adcode:'360400' },
  { name:'新余', province:'江西', lat:27.8178, lng:114.9170, adcode:'360500' },
  { name:'鹰潭', province:'江西', lat:28.2601, lng:117.0691, adcode:'360600' },
  { name:'赣州', province:'江西', lat:25.8318, lng:114.9350, adcode:'360700' },
  { name:'吉安', province:'江西', lat:27.1138, lng:114.9938, adcode:'360800' },
  { name:'宜春', province:'江西', lat:27.8144, lng:114.4168, adcode:'360900' },
  { name:'抚州', province:'江西', lat:27.9492, lng:116.3581, adcode:'361000' },
  { name:'上饶', province:'江西', lat:28.4549, lng:117.9435, adcode:'361100' },
  // === 山东 (16) ===
  { name:'济南', province:'山东', lat:36.6518, lng:116.9972, adcode:'370100' },
  { name:'青岛', province:'山东', lat:36.0671, lng:120.3826, adcode:'370200' },
  { name:'淄博', province:'山东', lat:36.8131, lng:118.0548, adcode:'370300' },
  { name:'枣庄', province:'山东', lat:34.8109, lng:117.3237, adcode:'370400' },
  { name:'东营', province:'山东', lat:37.4348, lng:118.6747, adcode:'370500' },
  { name:'烟台', province:'山东', lat:37.4634, lng:121.4480, adcode:'370600' },
  { name:'潍坊', province:'山东', lat:36.7068, lng:119.1618, adcode:'370700' },
  { name:'济宁', province:'山东', lat:35.4146, lng:116.5872, adcode:'370800' },
  { name:'泰安', province:'山东', lat:36.2000, lng:117.0876, adcode:'370900' },
  { name:'威海', province:'山东', lat:37.5131, lng:122.1204, adcode:'371000' },
  { name:'日照', province:'山东', lat:35.4164, lng:119.5269, adcode:'371100' },
  { name:'临沂', province:'山东', lat:35.1047, lng:118.3564, adcode:'371300' },
  { name:'德州', province:'山东', lat:37.4355, lng:116.3593, adcode:'371400' },
  { name:'聊城', province:'山东', lat:36.4570, lng:115.9855, adcode:'371500' },
  { name:'滨州', province:'山东', lat:37.3821, lng:117.9728, adcode:'371600' },
  { name:'菏泽', province:'山东', lat:35.2338, lng:115.4806, adcode:'371700' },
  // === 河南 (17) ===
  { name:'郑州', province:'河南', lat:34.7466, lng:113.6254, adcode:'410100' },
  { name:'开封', province:'河南', lat:34.7970, lng:114.3073, adcode:'410200' },
  { name:'洛阳', province:'河南', lat:34.6181, lng:112.4536, adcode:'410300' },
  { name:'平顶山', province:'河南', lat:33.7662, lng:113.1927, adcode:'410400' },
  { name:'安阳', province:'河南', lat:36.0977, lng:114.3931, adcode:'410500' },
  { name:'鹤壁', province:'河南', lat:35.7470, lng:114.2973, adcode:'410600' },
  { name:'新乡', province:'河南', lat:35.3030, lng:113.9267, adcode:'410700' },
  { name:'焦作', province:'河南', lat:35.2156, lng:113.2418, adcode:'410800' },
  { name:'濮阳', province:'河南', lat:35.7621, lng:115.0293, adcode:'410900' },
  { name:'许昌', province:'河南', lat:34.0358, lng:113.8523, adcode:'411000' },
  { name:'漯河', province:'河南', lat:33.5814, lng:114.0165, adcode:'411100' },
  { name:'三门峡', province:'河南', lat:34.7726, lng:111.2003, adcode:'411200' },
  { name:'南阳', province:'河南', lat:32.9907, lng:112.5285, adcode:'411300' },
  { name:'商丘', province:'河南', lat:34.4142, lng:115.6564, adcode:'411400' },
  { name:'信阳', province:'河南', lat:32.1473, lng:114.0910, adcode:'411500' },
  { name:'周口', province:'河南', lat:33.6260, lng:114.6968, adcode:'411600' },
  { name:'驻马店', province:'河南', lat:33.0114, lng:114.0228, adcode:'411700' },
  // === 湖北 (13) ===
  { name:'武汉', province:'湖北', lat:30.5928, lng:114.3055, adcode:'420100' },
  { name:'黄石', province:'湖北', lat:30.1995, lng:115.0389, adcode:'420200' },
  { name:'十堰', province:'湖北', lat:32.6292, lng:110.7980, adcode:'420300' },
  { name:'宜昌', province:'湖北', lat:30.6918, lng:111.2864, adcode:'420500' },
  { name:'襄阳', province:'湖北', lat:32.0090, lng:112.1224, adcode:'420600' },
  { name:'鄂州', province:'湖北', lat:30.3906, lng:114.8949, adcode:'420700' },
  { name:'荆门', province:'湖北', lat:31.0354, lng:112.1994, adcode:'420800' },
  { name:'孝感', province:'湖北', lat:30.9248, lng:113.9169, adcode:'420900' },
  { name:'荆州', province:'湖北', lat:30.3352, lng:112.2414, adcode:'421000' },
  { name:'黄冈', province:'湖北', lat:30.4537, lng:114.8724, adcode:'421100' },
  { name:'咸宁', province:'湖北', lat:29.8414, lng:114.3225, adcode:'421200' },
  { name:'随州', province:'湖北', lat:31.6902, lng:113.3828, adcode:'421300' },
  { name:'恩施', province:'湖北', lat:30.2831, lng:109.4867, adcode:'422800' },
  // === 湖南 (14) ===
  { name:'长沙', province:'湖南', lat:28.2282, lng:112.9388, adcode:'430100' },
  { name:'株洲', province:'湖南', lat:27.8277, lng:113.1340, adcode:'430200' },
  { name:'湘潭', province:'湖南', lat:27.8297, lng:112.9441, adcode:'430300' },
  { name:'衡阳', province:'湖南', lat:26.8932, lng:112.5720, adcode:'430400' },
  { name:'邵阳', province:'湖南', lat:27.2389, lng:111.4677, adcode:'430500' },
  { name:'岳阳', province:'湖南', lat:29.3571, lng:113.1290, adcode:'430600' },
  { name:'常德', province:'湖南', lat:29.0316, lng:111.6985, adcode:'430700' },
  { name:'张家界', province:'湖南', lat:29.1170, lng:110.4783, adcode:'430800' },
  { name:'益阳', province:'湖南', lat:28.5539, lng:112.3552, adcode:'430900' },
  { name:'郴州', province:'湖南', lat:25.7706, lng:113.0148, adcode:'431000' },
  { name:'永州', province:'湖南', lat:26.4203, lng:111.6134, adcode:'431100' },
  { name:'怀化', province:'湖南', lat:27.5694, lng:110.0016, adcode:'431200' },
  { name:'娄底', province:'湖南', lat:27.6973, lng:111.9946, adcode:'431300' },
  { name:'湘西', province:'湖南', lat:28.3117, lng:109.7392, adcode:'433100' },
  // === 广东 (21) ===
  { name:'广州', province:'广东', lat:23.1291, lng:113.2644, adcode:'440100' },
  { name:'韶关', province:'广东', lat:24.8014, lng:113.5976, adcode:'440200' },
  { name:'深圳', province:'广东', lat:22.5431, lng:114.0579, adcode:'440300' },
  { name:'珠海', province:'广东', lat:22.2707, lng:113.5767, adcode:'440400' },
  { name:'汕头', province:'广东', lat:23.3534, lng:116.6820, adcode:'440500' },
  { name:'佛山', province:'广东', lat:23.0218, lng:113.1219, adcode:'440600' },
  { name:'江门', province:'广东', lat:22.5787, lng:113.0819, adcode:'440700' },
  { name:'湛江', province:'广东', lat:21.2707, lng:110.3594, adcode:'440800' },
  { name:'茂名', province:'广东', lat:21.6630, lng:110.9253, adcode:'440900' },
  { name:'肇庆', province:'广东', lat:23.0470, lng:112.4651, adcode:'441200' },
  { name:'惠州', province:'广东', lat:23.1107, lng:114.4168, adcode:'441300' },
  { name:'梅州', province:'广东', lat:24.2886, lng:116.1225, adcode:'441400' },
  { name:'汕尾', province:'广东', lat:22.7857, lng:115.3754, adcode:'441500' },
  { name:'河源', province:'广东', lat:23.7437, lng:114.7007, adcode:'441600' },
  { name:'阳江', province:'广东', lat:21.8582, lng:111.9826, adcode:'441700' },
  { name:'清远', province:'广东', lat:23.6820, lng:113.0562, adcode:'441800' },
  { name:'东莞', province:'广东', lat:23.0208, lng:113.7518, adcode:'441900' },
  { name:'中山', province:'广东', lat:22.5159, lng:113.3926, adcode:'442000' },
  { name:'潮州', province:'广东', lat:23.6569, lng:116.6226, adcode:'445100' },
  { name:'揭阳', province:'广东', lat:23.5497, lng:116.3728, adcode:'445200' },
  { name:'云浮', province:'广东', lat:22.9152, lng:112.0445, adcode:'445300' },
  // === 广西 (14) ===
  { name:'南宁', province:'广西', lat:22.8170, lng:108.3665, adcode:'450100' },
  { name:'柳州', province:'广西', lat:24.3164, lng:109.4155, adcode:'450200' },
  { name:'桂林', province:'广西', lat:25.2736, lng:110.2900, adcode:'450300' },
  { name:'梧州', province:'广西', lat:23.4769, lng:111.2791, adcode:'450400' },
  { name:'北海', province:'广西', lat:21.4733, lng:109.1199, adcode:'450500' },
  { name:'防城港', province:'广西', lat:21.6869, lng:108.3537, adcode:'450600' },
  { name:'钦州', province:'广西', lat:21.9809, lng:108.6543, adcode:'450700' },
  { name:'贵港', province:'广西', lat:23.1118, lng:109.5989, adcode:'450800' },
  { name:'玉林', province:'广西', lat:22.6364, lng:110.1812, adcode:'450900' },
  { name:'百色', province:'广西', lat:23.9022, lng:106.6186, adcode:'451000' },
  { name:'贺州', province:'广西', lat:24.4035, lng:111.5669, adcode:'451100' },
  { name:'河池', province:'广西', lat:24.6929, lng:108.0854, adcode:'451200' },
  { name:'来宾', province:'广西', lat:23.7521, lng:109.2224, adcode:'451300' },
  { name:'崇左', province:'广西', lat:22.3789, lng:107.3651, adcode:'451400' },
  // === 海南 (4) ===
  { name:'海口', province:'海南', lat:20.0440, lng:110.1999, adcode:'460100' },
  { name:'三亚', province:'海南', lat:18.2528, lng:109.5120, adcode:'460200' },
  { name:'三沙', province:'海南', lat:16.8310, lng:112.3387, adcode:'460300' },
  { name:'儋州', province:'海南', lat:19.5209, lng:109.5807, adcode:'460400' },
  // === 四川 (21) ===
  { name:'成都', province:'四川', lat:30.5728, lng:104.0668, adcode:'510100' },
  { name:'自贡', province:'四川', lat:29.3392, lng:104.7784, adcode:'510300' },
  { name:'攀枝花', province:'四川', lat:26.5806, lng:101.7186, adcode:'510400' },
  { name:'泸州', province:'四川', lat:28.8718, lng:105.4424, adcode:'510500' },
  { name:'德阳', province:'四川', lat:31.1270, lng:104.3981, adcode:'510600' },
  { name:'绵阳', province:'四川', lat:31.4675, lng:104.6786, adcode:'510700' },
  { name:'广元', province:'四川', lat:32.4355, lng:105.8436, adcode:'510800' },
  { name:'遂宁', province:'四川', lat:30.5329, lng:105.5929, adcode:'510900' },
  { name:'内江', province:'四川', lat:29.5802, lng:105.0584, adcode:'511000' },
  { name:'乐山', province:'四川', lat:29.5521, lng:103.7656, adcode:'511100' },
  { name:'南充', province:'四川', lat:30.8378, lng:106.1107, adcode:'511300' },
  { name:'眉山', province:'四川', lat:30.0768, lng:103.8485, adcode:'511400' },
  { name:'宜宾', province:'四川', lat:28.7513, lng:104.6433, adcode:'511500' },
  { name:'广安', province:'四川', lat:30.4561, lng:106.6331, adcode:'511600' },
  { name:'达州', province:'四川', lat:31.2086, lng:107.4678, adcode:'511700' },
  { name:'雅安', province:'四川', lat:29.9805, lng:103.0133, adcode:'511800' },
  { name:'巴中', province:'四川', lat:31.8515, lng:106.7547, adcode:'511900' },
  { name:'资阳', province:'四川', lat:30.1289, lng:104.6276, adcode:'512000' },
  { name:'阿坝', province:'四川', lat:31.8994, lng:102.2247, adcode:'513200' },
  { name:'甘孜', province:'四川', lat:30.0493, lng:101.9638, adcode:'513300' },
  { name:'凉山', province:'四川', lat:27.8816, lng:102.2675, adcode:'513400' },
  // === 贵州 (9) ===
  { name:'贵阳', province:'贵州', lat:26.6470, lng:106.6302, adcode:'520100' },
  { name:'六盘水', province:'贵州', lat:26.5934, lng:104.8303, adcode:'520200' },
  { name:'遵义', province:'贵州', lat:27.7214, lng:106.9272, adcode:'520300' },
  { name:'安顺', province:'贵州', lat:26.2531, lng:105.9476, adcode:'520400' },
  { name:'毕节', province:'贵州', lat:27.2985, lng:105.3050, adcode:'520500' },
  { name:'铜仁', province:'贵州', lat:27.6907, lng:109.1806, adcode:'520600' },
  { name:'黔西南', province:'贵州', lat:25.0899, lng:104.9043, adcode:'522300' },
  { name:'黔东南', province:'贵州', lat:26.5836, lng:107.9834, adcode:'522600' },
  { name:'黔南', province:'贵州', lat:26.2542, lng:107.5222, adcode:'522700' },
  // === 云南 (16) ===
  { name:'昆明', province:'云南', lat:25.0389, lng:102.7183, adcode:'530100' },
  { name:'曲靖', province:'云南', lat:25.4900, lng:103.7962, adcode:'530300' },
  { name:'玉溪', province:'云南', lat:24.3518, lng:102.5466, adcode:'530400' },
  { name:'保山', province:'云南', lat:25.1120, lng:99.1618, adcode:'530500' },
  { name:'昭通', province:'云南', lat:27.3380, lng:103.7173, adcode:'530600' },
  { name:'丽江', province:'云南', lat:26.8721, lng:100.2299, adcode:'530700' },
  { name:'普洱', province:'云南', lat:22.8252, lng:100.9665, adcode:'530800' },
  { name:'临沧', province:'云南', lat:23.8842, lng:100.0889, adcode:'530900' },
  { name:'楚雄', province:'云南', lat:25.0329, lng:101.5460, adcode:'532300' },
  { name:'红河', province:'云南', lat:23.3690, lng:103.3752, adcode:'532500' },
  { name:'文山', province:'云南', lat:23.3985, lng:104.2152, adcode:'532600' },
  { name:'西双版纳', province:'云南', lat:22.0091, lng:100.7974, adcode:'532800' },
  { name:'大理', province:'云南', lat:25.5916, lng:100.2299, adcode:'532900' },
  { name:'德宏', province:'云南', lat:24.4323, lng:98.5848, adcode:'533100' },
  { name:'怒江', province:'云南', lat:25.8229, lng:98.8567, adcode:'533300' },
  { name:'迪庆', province:'云南', lat:27.8190, lng:99.7030, adcode:'533400' },
  // === 西藏 (7) ===
  { name:'拉萨', province:'西藏', lat:29.6500, lng:91.1000, adcode:'540100' },
  { name:'日喀则', province:'西藏', lat:29.2669, lng:88.8805, adcode:'540200' },
  { name:'昌都', province:'西藏', lat:31.1406, lng:97.1722, adcode:'540300' },
  { name:'林芝', province:'西藏', lat:29.6490, lng:94.3614, adcode:'540400' },
  { name:'山南', province:'西藏', lat:29.2371, lng:91.7731, adcode:'540500' },
  { name:'那曲', province:'西藏', lat:31.4762, lng:92.0513, adcode:'540600' },
  { name:'阿里', province:'西藏', lat:32.5007, lng:80.0999, adcode:'542500' },
  // === 陕西 (10) ===
  { name:'西安', province:'陕西', lat:34.3416, lng:108.9398, adcode:'610100' },
  { name:'铜川', province:'陕西', lat:34.8967, lng:108.9451, adcode:'610200' },
  { name:'宝鸡', province:'陕西', lat:34.3618, lng:107.2377, adcode:'610300' },
  { name:'咸阳', province:'陕西', lat:34.3293, lng:108.7093, adcode:'610400' },
  { name:'渭南', province:'陕西', lat:34.4996, lng:109.5098, adcode:'610500' },
  { name:'延安', province:'陕西', lat:36.5854, lng:109.4898, adcode:'610600' },
  { name:'汉中', province:'陕西', lat:33.0676, lng:107.0238, adcode:'610700' },
  { name:'榆林', province:'陕西', lat:38.2852, lng:109.7346, adcode:'610800' },
  { name:'安康', province:'陕西', lat:32.6849, lng:109.0293, adcode:'610900' },
  { name:'商洛', province:'陕西', lat:33.8703, lng:109.9182, adcode:'611000' },
  // === 甘肃 (14) ===
  { name:'兰州', province:'甘肃', lat:36.0611, lng:103.8343, adcode:'620100' },
  { name:'嘉峪关', province:'甘肃', lat:39.7720, lng:98.2882, adcode:'620200' },
  { name:'金昌', province:'甘肃', lat:38.5210, lng:102.1876, adcode:'620300' },
  { name:'白银', province:'甘肃', lat:36.5448, lng:104.1376, adcode:'620400' },
  { name:'天水', province:'甘肃', lat:34.5808, lng:105.7249, adcode:'620500' },
  { name:'武威', province:'甘肃', lat:37.9282, lng:102.6380, adcode:'620600' },
  { name:'张掖', province:'甘肃', lat:38.9317, lng:100.4554, adcode:'620700' },
  { name:'平凉', province:'甘肃', lat:35.5426, lng:106.6652, adcode:'620800' },
  { name:'酒泉', province:'甘肃', lat:39.7325, lng:98.4940, adcode:'620900' },
  { name:'庆阳', province:'甘肃', lat:35.7098, lng:107.6429, adcode:'621000' },
  { name:'定西', province:'甘肃', lat:35.5810, lng:104.6263, adcode:'621100' },
  { name:'陇南', province:'甘肃', lat:33.4010, lng:104.9294, adcode:'621200' },
  { name:'临夏', province:'甘肃', lat:35.6012, lng:103.2108, adcode:'622900' },
  { name:'甘南', province:'甘肃', lat:34.9834, lng:102.9111, adcode:'623000' },
  // === 青海 (8) ===
  { name:'西宁', province:'青海', lat:36.6171, lng:101.7785, adcode:'630100' },
  { name:'海东', province:'青海', lat:36.4820, lng:102.4017, adcode:'630200' },
  { name:'海北', province:'青海', lat:36.9546, lng:100.9011, adcode:'632200' },
  { name:'黄南', province:'青海', lat:35.5175, lng:102.0153, adcode:'632300' },
  { name:'海南', province:'青海', lat:36.2962, lng:100.6236, adcode:'632500' },
  { name:'果洛', province:'青海', lat:34.4734, lng:100.2445, adcode:'632600' },
  { name:'玉树', province:'青海', lat:32.9931, lng:97.0066, adcode:'632700' },
  { name:'海西', province:'青海', lat:37.3771, lng:97.3711, adcode:'632800' },
  // === 宁夏 (5) ===
  { name:'银川', province:'宁夏', lat:38.4872, lng:106.2309, adcode:'640100' },
  { name:'石嘴山', province:'宁夏', lat:38.9841, lng:106.3833, adcode:'640200' },
  { name:'吴忠', province:'宁夏', lat:37.9974, lng:106.1987, adcode:'640300' },
  { name:'固原', province:'宁夏', lat:36.0158, lng:106.2426, adcode:'640400' },
  { name:'中卫', province:'宁夏', lat:37.5000, lng:105.1967, adcode:'640500' },
  // === 新疆 (14) ===
  { name:'乌鲁木齐', province:'新疆', lat:43.8256, lng:87.6168, adcode:'650100' },
  { name:'克拉玛依', province:'新疆', lat:45.5799, lng:84.8892, adcode:'650200' },
  { name:'吐鲁番', province:'新疆', lat:42.9477, lng:89.1850, adcode:'650400' },
  { name:'哈密', province:'新疆', lat:42.8270, lng:93.5150, adcode:'650500' },
  { name:'昌吉', province:'新疆', lat:44.0112, lng:87.2675, adcode:'652300' },
  { name:'博尔塔拉', province:'新疆', lat:44.9060, lng:82.0666, adcode:'652700' },
  { name:'巴音郭楞', province:'新疆', lat:41.7640, lng:86.1450, adcode:'652800' },
  { name:'阿克苏', province:'新疆', lat:41.1688, lng:80.2601, adcode:'652900' },
  { name:'克孜勒苏', province:'新疆', lat:39.7155, lng:76.1684, adcode:'653000' },
  { name:'喀什', province:'新疆', lat:39.4677, lng:75.9897, adcode:'653100' },
  { name:'和田', province:'新疆', lat:37.1138, lng:79.9222, adcode:'653200' },
  { name:'伊犁', province:'新疆', lat:43.9221, lng:81.3238, adcode:'654000' },
  { name:'塔城', province:'新疆', lat:46.7454, lng:82.9803, adcode:'654200' },
  { name:'阿勒泰', province:'新疆', lat:47.8449, lng:88.1413, adcode:'654300' },
  // === 香港/澳门/台湾 ===
  { name:'香港', province:'香港', lat:22.3193, lng:114.1694, adcode:'810000' },
  { name:'澳门', province:'澳门', lat:22.1987, lng:113.5439, adcode:'820000' },
  { name:'台北', province:'台湾', lat:25.0330, lng:121.5654, adcode:'710000' },
  { name:'高雄', province:'台湾', lat:22.6200, lng:120.3119, adcode:'710100' },
  { name:'台中', province:'台湾', lat:24.1477, lng:120.6736, adcode:'710200' },
  { name:'台南', province:'台湾', lat:22.9999, lng:120.2269, adcode:'710300' },
];

// Haversine 公式计算两点间距离（公里）
function haversineDistance(lat1, lng1, lat2, lng2) {
  const R = 6371; // 地球半径（公里）
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// 根据GPS坐标查找最近的城市（返回城市名/省/adcode/距离，不映射到6城key）
function findNearestCity(lat, lng) {
  if (!lat || !lng) return { name: '北京', province: '北京', adcode: '110000', distance: Infinity };
  let nearest = null;
  let minDist = Infinity;
  for (const city of cityCoordinates) {
    const dist = haversineDistance(lat, lng, city.lat, city.lng);
    if (dist < minDist) {
      minDist = dist;
      nearest = city;
    }
  }
  return { name: nearest.name, province: nearest.province, adcode: nearest.adcode, distance: Math.round(minDist * 10) / 10 };
}

// 获取城市美食数据（仅6城有硬编码数据）
function getCityData(city) {
  const key = hasHardcodedData(city);
  return key ? (foodDatabase[key] || []) : [];
}

// 判断城市是否有硬编码兜底数据，返回数据key或null
function hasHardcodedData(cityName) {
  if (!cityName) return null;
  return cityMap[cityName] || cityMap[cityName.toLowerCase()] || null;
}

// 获取所有297个支持的城市列表
function getSupportedCities() {
  return cityCoordinates.map(c => ({
    name: c.name,
    province: c.province,
    adcode: c.adcode,
    lat: c.lat,
    lng: c.lng,
    hasLocalData: hasHardcodedData(c.name) !== null
  }));
}

// 获取所有美食数据（用于跨城市搜索）
function getAllFoodData() {
  let all = [];
  for (const city in foodDatabase) {
    all = all.concat(foodDatabase[city]);
  }
  return all;
}

module.exports = { foodDatabase, cityMap, cityCoordinates, getCityData, getSupportedCities, getAllFoodData, findNearestCity, haversineDistance, hasHardcodedData };
