// ============================================
// مسارات التوثيق - تسجيل / دخول
// ============================================

const express = require('express');
const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
const router  = express.Router();
const { userQueries } = require('../utils/database');

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password)
      return res.status(400).json({ error: 'اسم المستخدم وكلمة السر مطلوبين' });

    if (username.length < 3 || username.length > 20)
      return res.status(400).json({ error: 'اسم المستخدم بين 3 و 20 حرف' });

    if (password.length < 6)
      return res.status(400).json({ error: 'كلمة السر 6 أحرف على الأقل' });

    // التحقق من عدم وجود المستخدم
    const existing = userQueries.findByUsername.get(username);
    if (existing)
      return res.status(409).json({ error: 'اسم المستخدم موجود بالفعل' });

    // تشفير كلمة السر
    const hashed = await bcrypt.hash(password, 10);
    const result = userQueries.create.run(username, hashed, 'user');

    const token = jwt.sign(
      { id: result.lastInsertRowid, username, role: 'user' },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({ token, username, role: 'user', id: result.lastInsertRowid });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password)
      return res.status(400).json({ error: 'اسم المستخدم وكلمة السر مطلوبين' });

    const user = userQueries.findByUsername.get(username);
    if (!user)
      return res.status(401).json({ error: 'اسم المستخدم أو كلمة السر غلط' });

    if (user.banned)
      return res.status(403).json({ error: 'تم حظرك من الشات' });

    const valid = await bcrypt.compare(password, user.password);
    if (!valid)
      return res.status(401).json({ error: 'اسم المستخدم أو كلمة السر غلط' });

    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({ token, username: user.username, role: user.role, id: user.id });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'خطأ في السيرفر' });
  }
});

module.exports = router;
