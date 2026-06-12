// ============================================
// حكاوي شات - الفرونت اند الكامل
// ============================================

// ========== متغيرات عامة ==========
let socket       = null;
let currentUser  = null;    // { id, username, role, token }
let activeRoomId = null;    // الغرفة المفتوحة حالياً
let allRooms     = [];      // كل الغرف
let openRooms    = new Map(); // الغرف المفتوحة في تابات { roomId => { name, unread } }
let authMode     = 'login';

// ========== التوثيق ==========
function switchAuthTab(mode) {
  authMode = mode;
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  event.target.classList.add('active');
  document.getElementById('auth-btn').textContent = mode === 'login' ? 'دخول' : 'تسجيل';
  document.getElementById('auth-error').textContent = '';
}

async function submitAuth() {
  const username = document.getElementById('auth-username').value.trim();
  const password = document.getElementById('auth-password').value;
  const errEl    = document.getElementById('auth-error');
  errEl.textContent = '';

  if (!username || !password) {
    errEl.textContent = 'اكتب اسم المستخدم وكلمة السر';
    return;
  }

  const url = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';

  try {
    const res  = await fetch(url, {
      method  : 'POST',
      headers : { 'Content-Type': 'application/json' },
      body    : JSON.stringify({ username, password })
    });
    const data = await res.json();

    if (!res.ok) {
      errEl.textContent = data.error || 'خطأ';
      return;
    }

    // حفظ البيانات
    currentUser = { id: data.id, username: data.username, role: data.role, token: data.token };
    localStorage.setItem('hakawi_token', data.token);
    localStorage.setItem('hakawi_user', JSON.stringify({ id: data.id, username: data.username, role: data.role }));

    startChat();
  } catch (err) {
    errEl.textContent = 'خطأ في الاتصال بالسيرفر';
  }
}

// Enter key في auth
document.addEventListener('DOMContentLoaded', () => {
  ['auth-username', 'auth-password'].forEach(id => {
    document.getElementById(id).addEventListener('keydown', e => {
      if (e.key === 'Enter') submitAuth();
    });
  });

  // تحقق من توكن محفوظ
  const savedToken = localStorage.getItem('hakawi_token');
  const savedUser  = localStorage.getItem('hakawi_user');
  if (savedToken && savedUser) {
    currentUser = { ...JSON.parse(savedUser), token: savedToken };
    startChat();
  }
});

function logout() {
  if (socket) socket.disconnect();
  localStorage.removeItem('hakawi_token');
  localStorage.removeItem('hakawi_user');
  currentUser  = null;
  activeRoomId = null;
  openRooms.clear();
  allRooms = [];

  document.getElementById('rooms-tabs').innerHTML  = '';
  document.getElementById('rooms-list').innerHTML  = '';
  document.getElementById('members-list').innerHTML = '';
  document.getElementById('chat-area').innerHTML   = '<div id="no-room-msg">اختار غرفة من اليسار</div>';

  document.getElementById('chat-screen').classList.add('hidden');
  document.getElementById('auth-screen').classList.remove('hidden');
}

// ========== بدء الشات ==========
async function startChat() {
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('chat-screen').classList.remove('hidden');
  document.getElementById('header-username').textContent =
    `${getRoleIcon(currentUser.role)} ${currentUser.username}`;

  // تحميل الغرف
  await loadRooms();

  // الاتصال بالسوكت
  connectSocket();
}

async function loadRooms() {
  try {
    const res   = await fetch('/api/rooms', {
      headers: { 'Authorization': `Bearer ${currentUser.token}` }
    });
    allRooms = await res.json();
    renderRoomsList();
  } catch (err) {
    console.error('خطأ في تحميل الغرف:', err);
  }
}

function renderRoomsList() {
  const list = document.getElementById('rooms-list');
  list.innerHTML = '';
  allRooms.forEach(room => {
    const div = document.createElement('div');
    div.className   = 'room-item' + (room.id === activeRoomId ? ' active' : '');
    div.textContent = '#' + room.name;
    div.dataset.id  = room.id;
    div.onclick     = () => joinRoom(room.id, room.name);
    list.appendChild(div);
  });
}

// ========== Socket.io ==========
function connectSocket() {
  socket = io({ auth: { token: currentUser.token } });

  socket.on('connect', () => {
    console.log('✅ متصل بالسيرفر');
  });

  socket.on('connect_error', (err) => {
    if (err.message === 'توكن منتهي' || err.message === 'مش مسجل دخول') {
      logout();
    }
  });

  // رسالة جديدة
  socket.on('new-message', (msg) => {
    appendMessage(msg.roomId, msg);
    if (msg.roomId !== activeRoomId) {
      markUnread(msg.roomId);
    }
  });

  // رسالة نظام
  socket.on('system-message', (msg) => {
    appendSystemMessage(msg.roomId, msg);
  });

  // تاريخ الغرفة
  socket.on('room-history', ({ roomId, messages }) => {
    const box = document.getElementById(`messages-${roomId}`);
    if (!box) return;
    box.innerHTML = '';
    messages.forEach(m => appendMessage(roomId, m, false));
    box.scrollTop = box.scrollHeight;
  });

  // قائمة الأعضاء
  socket.on('member-list', ({ roomId, members }) => {
    if (roomId === activeRoomId) renderMembers(members);
  });

  // غرفة جديدة اتعملت
  socket.on('room-created', (room) => {
    if (!allRooms.find(r => r.id === room.id)) {
      allRooms.push(room);
      renderRoomsList();
    }
  });

  // غرفة اتحذفت
  socket.on('room-deleted', ({ roomId }) => {
    allRooms = allRooms.filter(r => r.id !== roomId);
    renderRoomsList();
    if (openRooms.has(roomId)) {
      closeRoomTab(roomId);
    }
  });

  // تم إخراجك
  socket.on('kicked', ({ roomId, by }) => {
    closeRoomTab(roomId);
    alert(`تم إخراجك من الغرفة بواسطة ${by}`);
  });

  // خطأ
  socket.on('error', ({ msg }) => {
    console.error('خطأ:', msg);
  });

  // غرفة إنشاء ناجح
  socket.on('room-create-success', (room) => {
    hideCreateRoom();
    joinRoom(room.id, room.name);
  });
}

// ========== الغرف ==========
function joinRoom(roomId, roomName) {
  // لو الغرفة مفتوحة بالفعل، فقط اعرضها
  if (openRooms.has(roomId)) {
    switchToRoom(roomId);
    return;
  }

  // إنشاء التاب والـ pane
  openRooms.set(roomId, { name: roomName, unread: 0 });
  createRoomTab(roomId, roomName);
  createRoomPane(roomId);

  // انضمام للغرفة
  socket.emit('join-room', { roomId });

  switchToRoom(roomId);
}

function switchToRoom(roomId) {
  activeRoomId = roomId;

  // تحديث التابات
  document.querySelectorAll('.room-tab').forEach(t => {
    t.classList.toggle('active', parseInt(t.dataset.id) === roomId);
  });

  // تحديث قائمة الغرف
  document.querySelectorAll('.room-item').forEach(i => {
    i.classList.toggle('active', parseInt(i.dataset.id) === roomId);
  });

  // إظهار الـ pane الصح
  document.querySelectorAll('.room-pane').forEach(p => p.classList.remove('active'));
  document.getElementById(`no-room-msg`)?.remove();
  const pane = document.getElementById(`pane-${roomId}`);
  if (pane) pane.classList.add('active');

  // مسح الـ unread
  if (openRooms.has(roomId)) {
    openRooms.get(roomId).unread = 0;
    const tab = document.querySelector(`.room-tab[data-id="${roomId}"]`);
    if (tab) tab.classList.remove('has-notification');
  }

  // تركيز على الإدخال
  setTimeout(() => {
    document.getElementById(`input-${roomId}`)?.focus();
  }, 50);
}

function createRoomTab(roomId, roomName) {
  const tabs = document.getElementById('rooms-tabs');
  const tab  = document.createElement('button');
  tab.className    = 'room-tab';
  tab.dataset.id   = roomId;
  tab.innerHTML    = `#${roomName} <span class="tab-close" onclick="closeRoomTab(${roomId}, event)">✕</span>`;
  tab.onclick      = (e) => {
    if (!e.target.classList.contains('tab-close')) switchToRoom(roomId);
  };
  tabs.appendChild(tab);
}

function createRoomPane(roomId) {
  const chatArea = document.getElementById('chat-area');
  const pane     = document.createElement('div');
  pane.className = 'room-pane';
  pane.id        = `pane-${roomId}`;
  pane.innerHTML = `
    <div class="messages-box" id="messages-${roomId}"></div>
    <div class="input-area">
      <input type="text" id="input-${roomId}" placeholder="اكتب رسالتك..." autocomplete="off"/>
      <button onclick="sendMessage(${roomId})">إرسال</button>
    </div>
  `;

  // Enter للإرسال
  pane.querySelector('input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendMessage(roomId);
  });

  chatArea.appendChild(pane);
}

function closeRoomTab(roomId, e) {
  if (e) e.stopPropagation();

  socket.emit('leave-room', { roomId });
  openRooms.delete(roomId);

  // حذف التاب
  document.querySelector(`.room-tab[data-id="${roomId}"]`)?.remove();

  // حذف الـ pane
  document.getElementById(`pane-${roomId}`)?.remove();

  // لو كانت الغرفة المفتوحة
  if (activeRoomId === roomId) {
    activeRoomId = null;
    document.getElementById('members-list').innerHTML = '';

    if (openRooms.size > 0) {
      const firstId = openRooms.keys().next().value;
      switchToRoom(firstId);
    } else {
      const chatArea = document.getElementById('chat-area');
      chatArea.innerHTML = '<div id="no-room-msg">اختار غرفة من اليسار</div>';
    }
  }
}

// ========== الرسائل ==========
function sendMessage(roomId) {
  const input   = document.getElementById(`input-${roomId}`);
  const content = input.value.trim();
  if (!content) return;

  socket.emit('send-message', { roomId, content });
  input.value = '';
}

function appendMessage(roomId, msg, scroll = true) {
  const box = document.getElementById(`messages-${roomId}`);
  if (!box) return;

  const div  = document.createElement('div');
  div.className = 'msg';

  const icon  = msg.icon || '';
  const color = msg.color || '#ddd';
  const name  = msg.username || '';

  div.innerHTML = `<span class="msg-user" style="color:${color}">${icon} ${name}</span><span class="msg-content">${escapeHtml(msg.content)}</span>`;
  box.appendChild(div);

  if (scroll) box.scrollTop = box.scrollHeight;
}

function appendSystemMessage(roomId, msg) {
  const box = document.getElementById(`messages-${roomId}`);
  if (!box) return;

  const div       = document.createElement('div');
  div.className   = `msg-system ${msg.subtype || ''}`;
  div.textContent = msg.text;
  box.appendChild(div);
  box.scrollTop   = box.scrollHeight;
}

function markUnread(roomId) {
  const tab = document.querySelector(`.room-tab[data-id="${roomId}"]`);
  if (tab) tab.classList.add('has-notification');

  const item = document.querySelector(`.room-item[data-id="${roomId}"]`);
  if (item) item.classList.add('has-notification');
}

// ========== الأعضاء ==========
function renderMembers(members) {
  const list = document.getElementById('members-list');
  list.innerHTML = '';
  members.forEach(m => {
    const div  = document.createElement('div');
    div.className = 'member-item';
    div.style.color = m.color || '#ddd';
    div.innerHTML = `<span class="member-icon">${m.icon || ''}</span><span class="member-name">${escapeHtml(m.username)}</span>`;
    list.appendChild(div);
  });
}

// ========== إنشاء غرفة ==========
function showCreateRoom() {
  document.getElementById('create-room-modal').classList.remove('hidden');
  document.getElementById('new-room-name').focus();
}

function hideCreateRoom() {
  document.getElementById('create-room-modal').classList.add('hidden');
  document.getElementById('new-room-name').value = '';
  document.getElementById('new-room-desc').value = '';
  document.getElementById('create-room-error').textContent = '';
}

function createRoom() {
  const name = document.getElementById('new-room-name').value.trim();
  const desc = document.getElementById('new-room-desc').value.trim();
  const err  = document.getElementById('create-room-error');

  if (!name) { err.textContent = 'اكتب اسم الغرفة'; return; }

  socket.emit('create-room', { name, description: desc });
  err.textContent = '';
}

// ========== مساعدات ==========
function getRoleIcon(role) {
  const icons = { manager:'👑', admin:'♛', owner:'⭐', host:'💠', vip:'💎', user:'' };
  return icons[role] || '';
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
