// ============================================
// إعداد قاعدة البيانات - حكاوي شات
// ============================================

const Database = require('better-sqlite3');
const path     = require('path');
const db       = new Database(process.env.DB_PATH || './hakawi.db');

// تفعيل الأداء
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ============================================
// الغرف الثابتة
// ============================================
const FIXED_ROOMS = [
  { id: 1,  name: 'كل_العرب',       description: 'غرفة للجميع' },
  { id: 2,  name: 'شباب_و_بنات',    description: 'شباب وبنات' },
  { id: 3,  name: 'رومانسية',        description: 'غرفة رومانسية' },
  { id: 4,  name: 'فرفشة',           description: 'فرفشة ومرح' },
  { id: 5,  name: 'مصر',             description: 'غرفة مصر' },
  { id: 6,  name: 'مساعد_شكاوي',    description: 'مساعدة وشكاوي' },
  { id: 7,  name: 'سوريا_و_لبنان',  description: 'سوريا ولبنان' },
  { id: 8,  name: 'فلسطين',          description: 'غرفة فلسطين' },
  { id: 9,  name: 'الخليج',          description: 'غرفة الخليج' },
  { id: 10, name: 'السعودية',        description: 'غرفة السعودية' },
  { id: 11, name: 'العراق',          description: 'غرفة العراق' },
  { id: 12, name: 'الجزائر',         description: 'غرفة الجزائر' },
  { id: 13, name: 'ليبيا',           description: 'غرفة ليبيا' }
];

// ============================================
// إنشاء الجداول
// ============================================
function initDB() {
  // جدول المستخدمين
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      username    TEXT    UNIQUE NOT NULL,
      password    TEXT    NOT NULL,
      role        TEXT    NOT NULL DEFAULT 'user',
      banned      INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // جدول الغرف
  db.exec(`
    CREATE TABLE IF NOT EXISTS rooms (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      name        TEXT    UNIQUE NOT NULL,
      description TEXT,
      is_fixed    INTEGER NOT NULL DEFAULT 0,
      owner_id    INTEGER,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (owner_id) REFERENCES users(id)
    )
  `);

  // جدول الرسائل
  db.exec(`
    CREATE TABLE IF NOT EXISTS messages (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id     INTEGER NOT NULL,
      user_id     INTEGER NOT NULL,
      username    TEXT    NOT NULL,
      role        TEXT    NOT NULL DEFAULT 'user',
      content     TEXT    NOT NULL,
      type        TEXT    NOT NULL DEFAULT 'text',
      created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (room_id) REFERENCES rooms(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  // جدول الرتب في الغرف
  db.exec(`
    CREATE TABLE IF NOT EXISTS room_roles (
      room_id     INTEGER NOT NULL,
      user_id     INTEGER NOT NULL,
      role        TEXT    NOT NULL DEFAULT 'user',
      assigned_by INTEGER,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (room_id, user_id),
      FOREIGN KEY (room_id) REFERENCES rooms(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  // إضافة الغرف الثابتة
  const insertRoom = db.prepare(`
    INSERT OR IGNORE INTO rooms (id, name, description, is_fixed)
    VALUES (@id, @name, @description, 1)
  `);
  const insertMany = db.transaction(() => {
    for (const room of FIXED_ROOMS) insertRoom.run(room);
  });
  insertMany();

  console.log('✅ قاعدة البيانات جاهزة');
}

// ============================================
// دوال المستخدمين
// ============================================
const userQueries = {
  findByUsername : db.prepare('SELECT * FROM users WHERE username = ?'),
  findById       : db.prepare('SELECT * FROM users WHERE id = ?'),
  create         : db.prepare('INSERT INTO users (username, password, role) VALUES (?, ?, ?)'),
  updateRole     : db.prepare('UPDATE users SET role = ? WHERE id = ?'),
  ban            : db.prepare('UPDATE users SET banned = ? WHERE id = ?')
};

// ============================================
// دوال الغرف
// ============================================
const roomQueries = {
  getAll      : db.prepare('SELECT * FROM rooms ORDER BY is_fixed DESC, id ASC'),
  findById    : db.prepare('SELECT * FROM rooms WHERE id = ?'),
  findByName  : db.prepare('SELECT * FROM rooms WHERE name = ?'),
  create      : db.prepare('INSERT INTO rooms (name, description, is_fixed, owner_id) VALUES (?, ?, 0, ?)'),
  delete      : db.prepare('DELETE FROM rooms WHERE id = ? AND is_fixed = 0')
};

// ============================================
// دوال الرسائل
// ============================================
const messageQueries = {
  getByRoom : db.prepare('SELECT * FROM messages WHERE room_id = ? ORDER BY created_at DESC LIMIT 50'),
  insert    : db.prepare('INSERT INTO messages (room_id, user_id, username, role, content, type) VALUES (?, ?, ?, ?, ?, ?)')
};

// ============================================
// دوال الرتب في الغرف
// ============================================
const roomRoleQueries = {
  get    : db.prepare('SELECT * FROM room_roles WHERE room_id = ? AND user_id = ?'),
  set    : db.prepare('INSERT OR REPLACE INTO room_roles (room_id, user_id, role, assigned_by) VALUES (?, ?, ?, ?)'),
  delete : db.prepare('DELETE FROM room_roles WHERE room_id = ? AND user_id = ?')
};

module.exports = {
  db, initDB, FIXED_ROOMS,
  userQueries, roomQueries, messageQueries, roomRoleQueries
};
