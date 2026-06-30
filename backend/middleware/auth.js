// ========== 用户识别中间件 ==========
const { getUserProfile } = require('../routes/profile');

function generateId() {
  return 'user_' + Math.random().toString(36).substr(2, 9) + Date.now().toString(36);
}

function parseCookies(cookieHeader) {
  var cookies = {};
  if (!cookieHeader) return cookies;
  cookieHeader.split(';').forEach(function(pair) {
    var eq = pair.indexOf('=');
    if (eq > 0) cookies[pair.substring(0, eq).trim()] = decodeURIComponent(pair.substring(eq + 1).trim());
  });
  return cookies;
}

function userAuth(req, res, next) {
  var cookies = parseCookies(req.headers.cookie);
  // 1. X-User-Id 请求头优先（localStorage记录，历史最久）
  var userId = req.headers['x-user-id'] || req.query.userId;
  // 2. Cookie其次（持久化备份）
  if (!userId || userId === 'default_user' || userId === 'undefined') {
    userId = cookies.food_uid;
  }
  // 3. 都没有则生成新ID并写入Cookie（1年有效期）
  if (!userId || userId === 'default_user' || userId === 'undefined') {
    userId = generateId();
  }
  // 同步Cookie：确保浏览器Cookie=当前使用的userId
  if (cookies.food_uid !== userId) {
    var cookieVal = 'food_uid=' + userId
      + '; Max-Age=' + (365 * 24 * 60 * 60)
      + '; Path=/'
      + '; SameSite=Lax'
      + (req.secure ? '; Secure' : '');
    res.setHeader('Set-Cookie', cookieVal);
  }
  req.userId = userId;
  req.userProfile = getUserProfile(userId);
  next();
}

module.exports = { userAuth };
