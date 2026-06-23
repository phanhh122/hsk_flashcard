// ==============================================
// admin-routes.js — Admin API routes
// Them vao server.js: const adminRoutes = require('./admin-routes');
//                     app.use('/api/admin', adminRoutes);
// ==============================================

const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const db = require('./db');

const SECRET = process.env.JWT_SECRET || 'hsk_secret_2024';

// ==============================================
// MIDDLEWARE: kiem tra quyen admin
// Xac thuc bang JWT token (Bearer), khong tin header tu client gui truc tiep
// vi header x-admin-id/x-admin-role co the bi gia mao boi bat ky ai.
// ==============================================
function requireAdmin(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) {
    return res.status(401).json({ message: 'Can dang nhap' });
  }

  let payload;
  try {
    payload = jwt.verify(token, SECRET);
  } catch {
    return res.status(401).json({ message: 'Token khong hop le' });
  }

  if (payload.role !== 'admin') {
    return res.status(403).json({ message: 'Khong co quyen truy cap' });
  }

  // Verify admin thuc su ton tai trong DB (phong truong hop role doi sau khi token duoc cap)
  db.query('SELECT id, role FROM users WHERE id = ? AND role = ?', [payload.id, 'admin'], (err, rows) => {
    if (err || !rows || rows.length === 0) {
      return res.status(403).json({ message: 'Tai khoan admin khong hop le' });
    }
    req.adminUser = rows[0];
    next();
  });
}

// ==============================================
// GET /api/admin/stats
// ==============================================
router.get('/stats', requireAdmin, (req, res) => {
  // FIX: Dùng CURDATE() của MySQL thay vì new Date() của Node.js để tránh lệch timezone.
  // Node.js trả về UTC còn MySQL có thể dùng timezone local (Asia/Ho_Chi_Minh = UTC+7).
  // Dùng CURDATE() của chính MySQL đảm bảo tính đúng "hôm nay" theo timezone server DB.

  db.query('SELECT COUNT(*) AS total FROM users', (err, r1) => {
    if (err) return res.status(500).json({ message: 'Loi DB' });

    db.query('SELECT COUNT(*) AS total FROM vocabulary', (err, r2) => {
      if (err) return res.status(500).json({ message: 'Loi DB' });

      // Active today: dùng CURDATE() của MySQL, không dùng new Date() của Node
      db.query(
        "SELECT COUNT(*) AS total FROM users WHERE DATE(last_active_date) = CURDATE()",
        [],
        (err, r3) => {
          if (err) return res.status(500).json({ message: 'Loi DB' });

          // Tong so tu da hoc (sum progress counts)
          db.query('SELECT SUM(words_learned) AS total FROM users', (err, r4) => {
            if (err) return res.status(500).json({ message: 'Loi DB' });

            // Recent users
            db.query(
              'SELECT id, COALESCE(fullname, name, username) AS name, username, email, role, streak, words_learned, created_at FROM users ORDER BY created_at DESC LIMIT 6',
              (err, recentUsers) => {
                if (err) return res.status(500).json({ message: 'Loi DB' });

                // Vocab by level
                db.query(
                  'SELECT hsk_level AS level, COUNT(*) AS count FROM vocabulary GROUP BY hsk_level ORDER BY hsk_level',
                  (err, vocabByLevel) => {
                    if (err) return res.status(500).json({ message: 'Loi DB' });

                    res.json({
                      totalUsers:   r1[0].total,
                      totalVocab:   r2[0].total,
                      activeToday:  r3[0].total,
                      totalLearned: r4[0].total || 0,
                      recentUsers,
                      vocabByLevel
                    });
                  }
                );
              }
            );
          });
        }
      );
    });
  });
});

// ==============================================
// GET /api/admin/users
// Trả về danh sách user kèm tổng số từ vựng hiện có trong hệ thống,
// để admin có thể hiển thị "đã học X / tổng Y từ" cho mỗi user.
// ==============================================
router.get('/users', requireAdmin, (req, res) => {
  db.query(
    'SELECT id, COALESCE(fullname, name, username) AS name, username, email, role, streak, words_learned, created_at, last_active_date FROM users ORDER BY id DESC',
    (err, rows) => {
      if (err) return res.status(500).json({ message: 'Loi DB' });
      db.query('SELECT COUNT(*) AS total FROM vocabulary', (err2, r2) => {
        if (err2) return res.status(500).json({ message: 'Loi DB' });
        const totalWords = r2[0]?.total || 0;
        res.json({ users: rows, totalWords });
      });
    }
  );
});

// ==============================================
// PUT /api/admin/users/:id  — doi role hoac reset progress
// ==============================================
router.put('/users/:id', requireAdmin, (req, res) => {
  const userId = parseInt(req.params.id);
  const { role, reset_progress } = req.body;

  if (reset_progress) {
    db.query(
      'UPDATE users SET words_learned = 0, streak = 0, last_active_date = NULL WHERE id = ?',
      [userId],
      (err) => {
        if (err) return res.status(500).json({ message: 'Loi reset' });
        res.json({ success: true, message: 'Da reset tien do' });
      }
    );
    return;
  }

  if (role && ['admin', 'user'].includes(role)) {
    if (userId === req.adminUser.id && role !== 'admin') {
      return res.status(400).json({ message: 'Khong the tu ha quyen chinh minh' });
    }
    db.query(
      'UPDATE users SET role = ? WHERE id = ?',
      [role, userId],
      (err) => {
        if (err) return res.status(500).json({ message: 'Loi cap nhat role' });
        res.json({ success: true, message: 'Da doi role' });
      }
    );
    return;
  }

  res.status(400).json({ message: 'Thieu thong tin cap nhat' });
});

// ==============================================
// DELETE /api/admin/users/:id
// ==============================================
router.delete('/users/:id', requireAdmin, (req, res) => {
  const userId = parseInt(req.params.id);

  if (userId === req.adminUser.id) {
    return res.status(400).json({ message: 'Khong the tu xoa chinh minh' });
  }

  db.query('DELETE FROM users WHERE id = ?', [userId], (err) => {
    if (err) return res.status(500).json({ message: 'Loi xoa user' });
    res.json({ success: true });
  });
});

// ==============================================
// GET /api/admin/vocab
// ==============================================
router.get('/vocab', requireAdmin, (req, res) => {
  db.query('SELECT * FROM vocabulary ORDER BY hsk_level ASC, id ASC', (err, rows) => {
    if (err) return res.status(500).json({ message: 'Loi DB' });
    res.json(rows);
  });
});

// ==============================================
// POST /api/admin/vocab — them tu moi
// ==============================================
router.post('/vocab', requireAdmin, (req, res) => {
  const { hanzi, pinyin, meaning, level, word_type, example, example_pinyin, example_meaning } = req.body;

  if (!hanzi || !pinyin || !meaning || !level) {
    return res.status(400).json({ message: 'Thieu thong tin bat buoc' });
  }

  db.query(
    `INSERT INTO vocabulary (word, pinyin, meaning, hsk_level, word_type, example_sentence, example_pinyin, example_meaning)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [hanzi, pinyin, meaning, parseInt(level), word_type || null, example || null, example_pinyin || null, example_meaning || null],
    (err, result) => {
      if (err) return res.status(500).json({ message: 'Loi them tu: ' + err.message });
      res.json({ success: true, id: result.insertId });
    }
  );
});

// ==============================================
// PUT /api/admin/vocab/:id — sua tu
// ==============================================
router.put('/vocab/:id', requireAdmin, (req, res) => {
  const vocabId = parseInt(req.params.id);
  const { hanzi, pinyin, meaning, level, word_type, example, example_pinyin, example_meaning } = req.body;

  if (!hanzi || !pinyin || !meaning || !level) {
    return res.status(400).json({ message: 'Thieu thong tin bat buoc' });
  }

  db.query(
    `UPDATE vocabulary SET word = ?, pinyin = ?, meaning = ?, hsk_level = ?,
     word_type = ?, example_sentence = ?, example_pinyin = ?, example_meaning = ?
     WHERE id = ?`,
    [hanzi, pinyin, meaning, parseInt(level), word_type || null, example || null, example_pinyin || null, example_meaning || null, vocabId],
    (err) => {
      if (err) return res.status(500).json({ message: 'Loi cap nhat: ' + err.message });
      res.json({ success: true });
    }
  );
});

// ==============================================
// DELETE /api/admin/vocab/:id
// ==============================================
router.delete('/vocab/:id', requireAdmin, (req, res) => {
  const vocabId = parseInt(req.params.id);
  db.query('DELETE FROM vocabulary WHERE id = ?', [vocabId], (err) => {
    if (err) return res.status(500).json({ message: 'Loi xoa tu' });
    res.json({ success: true });
  });
});

module.exports = router;
