// ============================================
// مسارات الغرف
// ============================================

const express = require('express');
const router  = express.Router();
const jwt     = require('jsonwebtoken');
const { roomQueries, messageQueries } = require('../utils/database');

// Middleware التحقق من التوكن
function auth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'مش مسجل دخول' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'توكن منتهي أو غلط' });
  }
}

// GET /api/rooms - كل الغرف
router.get('/', auth, (req, res) => {
  const rooms = roomQueries.getAll.all();
  res.json(rooms);
});

// POST /api/rooms - إنشاء غرفة جديدة
router.post('/', auth, (req, res) => {
  try {
    const { name, description } = req.body;
    if (!name) return res.status(400).json({ error: 'اسم الغرفة مطلوب' });

    const existing = roomQueries.findByName.get(name);
    if (existing) return res.status(409).json({ error: 'الغرفة موجودة' });

    const result = roomQueries.create.run(name, description || '', req.user.id);
    const room   = roomQueries.findById.get(result.lastInsertRowid);
    res.json(room);
  } catch (err) {
    console.error('Create room error:', err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// GET /api/rooms/:id/messages - آخر 50 رسالة
router.get('/:id/messages', auth, (req, res) => {
  const messages = messageQueries.getByRoom.all(req.params.id);
  res.json(messages.reverse());
});

module.exports = router;
