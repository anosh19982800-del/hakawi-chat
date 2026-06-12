// ============================================
// حكاوي شات - السيرفر الرئيسي
// ============================================

require('dotenv').config();

const express   = require('express');
const http      = require('http');
const { Server} = require('socket.io');
const cors      = require('cors');
const path      = require('path');
const jwt       = require('jsonwebtoken');

const { initDB, roomQueries, messageQueries, roomRoleQueries, userQueries } = require('./utils/database');
const { ROLES, getRoleIcon, getRoleColor, getRoleNameAr,
        JOIN_ICON, LEAVE_ICON, isHigherThan, canKick } = require('./utils/roles');

const authRoutes  = require('./routes/auth');
const roomRoutes  = require('./routes/rooms');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

const PORT = process.env.PORT || 3000;

// ============================================
// Middleware
// ============================================
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// ============================================
// Routes
// ============================================
app.use('/api/auth',  authRoutes);
app.use('/api/rooms', roomRoutes);

// ============================================
// متابعة المتصلين في الغرف (في الذاكرة)
// roomUsers = { roomId: Map(socketId => { username, role, userId }) }
// userSockets = { userId: socketId }
// ============================================
const roomUsers   = {};  // غرف وأعضائها
const userSockets = {};  // يوزر ID => socket ID

// ============================================
// Socket.io - التحقق من التوكن عند الاتصال
// ============================================
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('مش مسجل دخول'));
  try {
    socket.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    next(new Error('توكن منتهي'));
  }
});

// ============================================
// Socket.io Events
// ============================================
io.on('connection', (socket) => {
  const { id: userId, username, role: globalRole } = socket.user;
  console.log(`✅ ${username} اتصل`);

  // تسجيل السوكت
  userSockets[userId] = socket.id;

  // -----------------------------------------------
  // انضمام لغرفة
  // -----------------------------------------------
  socket.on('join-room', ({ roomId }) => {
    const room = roomQueries.findById.get(roomId);
    if (!room) return socket.emit('error', { msg: 'الغرفة مش موجودة' });

    socket.join(`room-${roomId}`);

    // تحديد الرتبة في الغرفة
    const roomRole = roomRoleQueries.get.get(roomId, userId);
    const effectiveRole = roomRole?.role || globalRole;

    // حفظ في الذاكرة
    if (!roomUsers[roomId]) roomUsers[roomId] = new Map();
    roomUsers[roomId].set(socket.id, { username, role: effectiveRole, userId });

    // إرسال آخر 50 رسالة
    const history = messageQueries.getByRoom.all(roomId).reverse();
    socket.emit('room-history', { roomId, messages: history });

    // إرسال قائمة الأعضاء
    emitMemberList(roomId);

    // رسالة دخول
    const icon = getRoleIcon(effectiveRole);
    const joinMsg = {
      type      : 'system',
      subtype   : 'join',
      roomId,
      text      : `${JOIN_ICON} ${icon ? icon + ' ' : ''}${username} دخل الغرفة`,
      timestamp : new Date().toISOString()
    };
    io.to(`room-${roomId}`).emit('system-message', joinMsg);

    console.log(`📥 ${username} دخل الغرفة ${room.name}`);
  });

  // -----------------------------------------------
  // مغادرة غرفة
  // -----------------------------------------------
  socket.on('leave-room', ({ roomId }) => {
    leaveRoom(socket, roomId, username, userId);
  });

  // -----------------------------------------------
  // إرسال رسالة
  // -----------------------------------------------
  socket.on('send-message', ({ roomId, content }) => {
    if (!content || !content.trim()) return;

    const room = roomQueries.findById.get(roomId);
    if (!room) return socket.emit('error', { msg: 'الغرفة مش موجودة' });

    const roomRole     = roomRoleQueries.get.get(roomId, userId);
    const effectiveRole = roomRole?.role || globalRole;

    // حفظ في الداتابيز
    const result = messageQueries.insert.run(
      roomId, userId, username, effectiveRole, content.trim(), 'text'
    );

    const msg = {
      id        : result.lastInsertRowid,
      roomId,
      userId,
      username,
      role      : effectiveRole,
      icon      : getRoleIcon(effectiveRole),
      color     : getRoleColor(effectiveRole),
      content   : content.trim(),
      type      : 'text',
      timestamp : new Date().toISOString()
    };

    io.to(`room-${roomId}`).emit('new-message', msg);
  });

  // -----------------------------------------------
  // إنشاء غرفة جديدة
  // -----------------------------------------------
  socket.on('create-room', ({ name, description }) => {
    if (!name || !name.trim())
      return socket.emit('error', { msg: 'اسم الغرفة مطلوب' });

    const existing = roomQueries.findByName.get(name.trim());
    if (existing)
      return socket.emit('error', { msg: 'الغرفة موجودة بالفعل' });

    const result = roomQueries.create.run(name.trim(), description || '', userId);
    const room   = roomQueries.findById.get(result.lastInsertRowid);

    // مالك الغرفة يكون owner فيها
    roomRoleQueries.set.run(room.id, userId, ROLES.OWNER, userId);

    // إبلاغ الكل بالغرفة الجديدة
    io.emit('room-created', room);
    socket.emit('room-create-success', room);

    console.log(`🏠 ${username} أنشأ غرفة: ${name}`);
  });

  // -----------------------------------------------
  // كيك مستخدم
  // -----------------------------------------------
  socket.on('kick-user', ({ roomId, targetUsername }) => {
    const actorRoomRole  = roomRoleQueries.get.get(roomId, userId);
    const actorRole      = actorRoomRole?.role || globalRole;

    // إيجاد المستخدم المستهدف
    const members = roomUsers[roomId];
    if (!members) return;

    let targetSocket = null;
    let targetRole   = ROLES.USER;

    for (const [sid, info] of members.entries()) {
      if (info.username === targetUsername) {
        targetSocket = sid;
        targetRole   = info.role;
        break;
      }
    }

    if (!targetSocket)
      return socket.emit('error', { msg: 'المستخدم مش في الغرفة' });

    if (!canKick(actorRole, targetRole))
      return socket.emit('error', { msg: 'مش عندك صلاحية' });

    // إخراج المستخدم
    io.to(targetSocket).emit('kicked', { roomId, by: username });
    io.sockets.sockets.get(targetSocket)?.leave(`room-${roomId}`);
    members.delete(targetSocket);

    emitMemberList(roomId);

    io.to(`room-${roomId}`).emit('system-message', {
      type      : 'system',
      subtype   : 'kick',
      roomId,
      text      : `🚫 ${targetUsername} تم إخراجه من الغرفة بواسطة ${username}`,
      timestamp : new Date().toISOString()
    });
  });

  // -----------------------------------------------
  // قطع الاتصال
  // -----------------------------------------------
  socket.on('disconnect', () => {
    delete userSockets[userId];

    // إخراج من كل الغرف
    for (const roomId of Object.keys(roomUsers)) {
      if (roomUsers[roomId]?.has(socket.id)) {
        leaveRoom(socket, parseInt(roomId), username, userId, true);
      }
    }
    console.log(`❌ ${username} قطع الاتصال`);
  });
});

// ============================================
// دوال مساعدة
// ============================================
function emitMemberList(roomId) {
  const members = roomUsers[roomId];
  if (!members) return;

  const list = Array.from(members.values()).map(m => ({
    username : m.username,
    role     : m.role,
    icon     : getRoleIcon(m.role),
    color    : getRoleColor(m.role),
    nameAr   : getRoleNameAr(m.role)
  }));

  // ترتيب حسب الرتبة
  list.sort((a, b) => {
    const levels = { manager:6, admin:5, owner:4, host:3, vip:2, user:1 };
    return (levels[b.role] || 1) - (levels[a.role] || 1);
  });

  io.to(`room-${roomId}`).emit('member-list', { roomId, members: list });
}

function leaveRoom(socket, roomId, username, userId, isDisconnect = false) {
  const room = roomQueries.findById.get(roomId);
  if (!room) return;

  socket.leave(`room-${roomId}`);

  if (roomUsers[roomId]) {
    const member      = roomUsers[roomId].get(socket.id);
    const effectiveRole = member?.role || 'user';
    const icon          = getRoleIcon(effectiveRole);

    roomUsers[roomId].delete(socket.id);

    // رسالة خروج
    io.to(`room-${roomId}`).emit('system-message', {
      type      : 'system',
      subtype   : 'leave',
      roomId,
      text      : `${LEAVE_ICON} ${icon ? icon + ' ' : ''}${username} غادر الغرفة`,
      timestamp : new Date().toISOString()
    });

    emitMemberList(roomId);

    // حذف الغرفة المؤقتة لو فاضية
    if (!room.is_fixed && roomUsers[roomId].size === 0) {
      delete roomUsers[roomId];
      roomQueries.delete.run(roomId);
      io.emit('room-deleted', { roomId });
      console.log(`🗑️ غرفة ${room.name} اتحذفت (فاضية)`);
    }
  }
}

// ============================================
// تشغيل السيرفر
// ============================================
initDB();

server.listen(PORT, () => {
  console.log(`🚀 حكاوي شات شغال على http://localhost:${PORT}`);
});
