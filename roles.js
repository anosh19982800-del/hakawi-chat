// ============================================
// نظام الرتب والأيقونات - حكاوي شات
// ============================================

const ROLES = {
  MANAGER : 'manager',  // مدير الشات - المستوى الأعلى
  ADMIN   : 'admin',    // أدمين
  OWNER   : 'owner',    // مالك الروم
  HOST    : 'host',     // هوست
  VIP     : 'vip',      // عضو مميز
  USER    : 'user'      // مستخدم عادي
};

const ROLE_LEVELS = {
  [ROLES.MANAGER] : 6,
  [ROLES.ADMIN]   : 5,
  [ROLES.OWNER]   : 4,
  [ROLES.HOST]    : 3,
  [ROLES.VIP]     : 2,
  [ROLES.USER]    : 1
};

const ROLE_ICONS = {
  [ROLES.MANAGER] : '👑',   // تاج ذهبي
  [ROLES.ADMIN]   : '♛',    // تاج أسود
  [ROLES.OWNER]   : '⭐',   // نجمة
  [ROLES.HOST]    : '💠',   // ماسة زرقاء
  [ROLES.VIP]     : '💎',   // ألماس
  [ROLES.USER]    : ''      // بدون أيقونة
};

const ROLE_COLORS = {
  [ROLES.MANAGER] : '#FF0000',  // أحمر
  [ROLES.ADMIN]   : '#0000FF',  // أزرق
  [ROLES.OWNER]   : '#FFD700',  // ذهبي
  [ROLES.HOST]    : '#FF6600',  // برتقالي
  [ROLES.VIP]     : '#9933FF',  // بنفسجي
  [ROLES.USER]    : '#333333'   // رمادي داكن
};

const ROLE_NAMES_AR = {
  [ROLES.MANAGER] : 'مدير',
  [ROLES.ADMIN]   : 'أدمين',
  [ROLES.OWNER]   : 'مالك',
  [ROLES.HOST]    : 'هوست',
  [ROLES.VIP]     : 'مميز',
  [ROLES.USER]    : 'عضو'
};

// أيقونات الدخول والخروج
const JOIN_ICON  = '➡️';
const LEAVE_ICON = '⬅️';

function getRoleLevel(role)  { return ROLE_LEVELS[role]  || ROLE_LEVELS[ROLES.USER]; }
function getRoleIcon(role)   { return ROLE_ICONS[role]   ?? ROLE_ICONS[ROLES.USER]; }
function getRoleColor(role)  { return ROLE_COLORS[role]  || ROLE_COLORS[ROLES.USER]; }
function getRoleNameAr(role) { return ROLE_NAMES_AR[role]|| ROLE_NAMES_AR[ROLES.USER]; }

function isHigherThan(role1, role2) {
  return getRoleLevel(role1) > getRoleLevel(role2);
}

function isHigherOrEqual(role1, role2) {
  return getRoleLevel(role1) >= getRoleLevel(role2);
}

function canPromote(actorRole, targetRole) {
  return isHigherThan(actorRole, targetRole);
}

function canKick(actorRole, targetRole) {
  return isHigherOrEqual(actorRole, ROLES.HOST) && isHigherThan(actorRole, targetRole);
}

function formatUser(username, role) {
  const icon = getRoleIcon(role);
  return icon ? `${icon} ${username}` : username;
}

module.exports = {
  ROLES, ROLE_LEVELS, ROLE_ICONS, ROLE_COLORS, ROLE_NAMES_AR,
  JOIN_ICON, LEAVE_ICON,
  getRoleLevel, getRoleIcon, getRoleColor, getRoleNameAr,
  isHigherThan, isHigherOrEqual, canPromote, canKick, formatUser
};
