const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const mysql = require('mysql2/promise');
const path = require('path');
const adminRoutes = require('./admin-routes');
const fs = require("fs");
const dotenv = require("dotenv");
const envPath = path.resolve(__dirname, "..", ".env");

console.log("ENV PATH =", envPath);
console.log("EXISTS =", fs.existsSync(envPath));

const result = dotenv.config({ path: envPath });

console.log(result);

const app = express();
const PORT = process.env.PORT || 3000;
const SECRET = process.env.JWT_SECRET || 'hsk_secret_2024';

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// FIX: Mount API routes BEFORE static middleware.
// express.static runs first and could theoretically interfere;
// placing all /api/* routes before it guarantees they are matched first.
app.use('/api/admin', adminRoutes);

app.use(express.static(path.join(__dirname, '..')));

// ── MySQL Pool ──
const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'hsk_flashcard',
    waitForConnections: true,
    connectionLimit: 10,
    charset: 'utf8mb4',
});

async function q(sql, params = []) {
    const [rows] = await pool.execute(sql, params);
    return rows;
}
async function q1(sql, params = []) {
    const rows = await q(sql, params);
    return rows[0] || null;
}

// ── Test kết nối ──
pool.getConnection()
    .then(conn => {
        console.log('✅ MySQL kết nối thành công');
        conn.release();
    })
    .catch(err => {
        console.error('❌ MySQL lỗi kết nối:', err.message);
        process.exit(1);
    });

// ── Auth Middleware ──
function auth(req, res, next) {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    if (!token) return res.status(401).json({ message: 'Cần đăng nhập' });
    try {
        req.user = jwt.verify(token, SECRET);
        next();
    } catch { res.status(401).json({ message: 'Token không hợp lệ' }); }
}

function adminOnly(req, res, next) {
    if (req.user.role !== 'admin') return res.status(403).json({ message: 'Không có quyền' });
    next();
}

// ── Map user row → safe object (chuẩn hóa tên cột ra ngoài) ──
function safeUser(u) {
    if (!u) return null;
    const { password, ...rest } = u;
    // Đổi fullname → name để frontend dùng thống nhất
    return {...rest, name: u.fullname || u.name || '' };
}

// ════════════════════════════════════════
//  AUTH
// ════════════════════════════════════════
app.post('/api/login', async(req, res) => {
    try {
        const { username, password } = req.body;
        if (!username || !password) return res.status(400).json({ message: 'Thiếu thông tin' });

        const user = await q1('SELECT * FROM users WHERE username = ?', [username]);
        if (!user || !bcrypt.compareSync(password, user.password))
            return res.status(401).json({ message: 'Sai tên đăng nhập hoặc mật khẩu' });

        const token = jwt.sign({ id: user.id, username: user.username, role: user.role || 'user' },
            SECRET, { expiresIn: '30d' }
        );
        res.json({...safeUser(user), token });
    } catch (e) {
        console.error(e);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

app.post('/api/register', async(req, res) => {
    try {
        const { username, password, name } = req.body;
        if (!username || !password || !name)
            return res.status(400).json({ message: 'Vui lòng nhập đầy đủ thông tin' });
        if (password.length < 6)
            return res.status(400).json({ message: 'Mật khẩu tối thiểu 6 ký tự' });

        const exists = await q1('SELECT id FROM users WHERE username = ?', [username]);
        if (exists) return res.status(409).json({ message: 'Tên đăng nhập đã tồn tại' });

        const hash = bcrypt.hashSync(password, 10);
        const result = await q(
            'INSERT INTO users (username, password, fullname, name, role) VALUES (?,?,?,?,?)', [username, hash, name, name, 'user']
        );
        const user = await q1('SELECT * FROM users WHERE id = ?', [result.insertId]);
        const token = jwt.sign({ id: user.id, username: user.username, role: user.role || 'user' },
            SECRET, { expiresIn: '30d' }
        );
        res.status(201).json({...safeUser(user), token });
    } catch (e) {
        console.error(e);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ════════════════════════════════════════
//  PROFILE  (bảng users)
//  Cột thực tế: fullname, email, birthday, gender, learning_goal, avatar
//               streak, words_learned, last_active_date
// ════════════════════════════════════════
app.get('/api/profile', auth, async(req, res) => {
    try {
        // FIX: Cập nhật last_active_date mỗi khi user xác thực phiên (login/refresh).
        // Điều này đảm bảo admin thấy đúng số user "active hôm nay",
        // không cần chờ user trigger streak sync.
        await q('UPDATE users SET last_active_date = NOW() WHERE id = ?', [req.user.id]);

        const user = await q1(
            `SELECT id, username, fullname, name, email, birthday, gender,
                    learning_goal, avatar, role, streak, words_learned, last_active_date
             FROM users WHERE id = ?`, [req.user.id]
        );
        if (!user) return res.status(404).json({ message: 'Không tìm thấy người dùng' });
        res.json(safeUser(user));
    } catch (e) {
        console.error(e);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

app.put('/api/profile', auth, async(req, res) => {
    try {
        const { name, email, birthday, gender, learning_goal, avatar } = req.body;

        // Kiểm tra email trùng
        if (email) {
            const dup = await q1('SELECT id FROM users WHERE email = ? AND id != ?', [email, req.user.id]);
            if (dup) return res.status(409).json({ message: 'Email đã được dùng bởi tài khoản khác' });
        }

        const fields = [],
            vals = [];
        // Cập nhật cả fullname lẫn name để tương thích
        if (name !== undefined) {
            fields.push('fullname = ?');
            vals.push(name);
            fields.push('name = ?');
            vals.push(name);
        }
        if (email !== undefined) {
            fields.push('email = ?');
            vals.push(email);
        }
        if (birthday !== undefined) {
            fields.push('birthday = ?');
            vals.push(birthday || null);
        }
        if (gender !== undefined) {
            fields.push('gender = ?');
            vals.push(gender);
        }
        if (learning_goal !== undefined) {
            fields.push('learning_goal = ?');
            vals.push(learning_goal);
        }
        if (avatar !== undefined) {
            fields.push('avatar = ?');
            vals.push(avatar);
        }

        if (!fields.length) return res.status(400).json({ message: 'Không có dữ liệu cập nhật' });

        vals.push(req.user.id);
        await q(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, vals);

        const updated = await q1(
            `SELECT id, username, fullname, name, email, birthday, gender,
                    learning_goal, avatar, role, streak, words_learned, last_active_date
             FROM users WHERE id = ?`, [req.user.id]
        );
        res.json(safeUser(updated));
    } catch (e) {
        console.error(e);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

app.put('/api/profile/password', auth, async(req, res) => {
    try {
        const { oldPassword, newPassword } = req.body;
        if (!oldPassword || !newPassword) return res.status(400).json({ message: 'Thiếu thông tin' });
        if (newPassword.length < 6) return res.status(400).json({ message: 'Mật khẩu mới tối thiểu 6 ký tự' });

        const user = await q1('SELECT * FROM users WHERE id = ?', [req.user.id]);
        if (!bcrypt.compareSync(oldPassword, user.password))
            return res.status(401).json({ message: 'Mật khẩu hiện tại không đúng' });

        const hash = bcrypt.hashSync(newPassword, 10);
        await q('UPDATE users SET password = ? WHERE id = ?', [hash, req.user.id]);
        res.json({ message: 'Đổi mật khẩu thành công' });
    } catch (e) {
        console.error(e);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ════════════════════════════════════════
//  PROGRESS — Cập nhật số từ đã học ngay lập tức (không cần qua streak sync)
//  Route này được gọi mỗi khi user đánh dấu một từ là "đã nhớ" trong flashcard.
//  Đảm bảo admin admin luôn thấy số từ đúng, không phải 0.
// ════════════════════════════════════════
app.post('/api/progress/words', auth, async(req, res) => {
    try {
        const { words_learned } = req.body;
        if (words_learned == null || isNaN(Number(words_learned))) {
            return res.status(400).json({ message: 'Thiếu words_learned' });
        }
        // Chỉ cập nhật nếu giá trị mới >= giá trị cũ (không bao giờ giảm số từ đã học)
        await q(
            'UPDATE users SET words_learned = GREATEST(words_learned, ?) WHERE id = ?', [Number(words_learned), req.user.id]
        );
        res.json({ ok: true });
    } catch (e) {
        console.error(e);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ════════════════════════════════════════
//  STREAK SYNC
//  Ghi nhận ngày học và tính streak phía server.
//
//  Lưu ý quan trọng (đã từng là nguyên nhân gây bug "streak nhảy lên mỗi khi
//  học 1 từ"):
//  1) Dùng CURDATE() / DATE() của MySQL làm chuẩn duy nhất để xác định "hôm
//     nay", KHÔNG dùng new Date() của Node, để tránh lệch ngày do timezone
//     khác nhau giữa Node process và MySQL session.
//  2) Dùng transaction + "SELECT ... FOR UPDATE" để lock đúng dòng user này
//     lại trong lúc đọc-rồi-ghi. Nếu không lock, khi client gửi nhiều request
//     sync gần như đồng thời (vd: do nhiều tab, double-click, hoặc do code
//     cũ gọi recordStudyDay() 2 lần liên tiếp), các request có thể cùng đọc
//     được last_active_date "chưa cập nhật" và mỗi request đều tưởng "hôm
//     nay chưa học" rồi cùng +1 streak → streak tăng vọt trong 1 ngày.
// ════════════════════════════════════════
app.post('/api/streak/sync', auth, async(req, res) => {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();

        // Lock dòng user này để các request đồng thời khác phải chờ,
        // đảm bảo chỉ 1 request được tăng streak cho "hôm nay".
        const [rows] = await conn.execute(
            `SELECT streak, words_learned,
                    DATE(last_active_date) AS last_active_date,
                    (DATE(last_active_date) = CURDATE()) AS is_today,
                    (DATE(last_active_date) = CURDATE() - INTERVAL 1 DAY) AS is_yesterday
             FROM users WHERE id = ? FOR UPDATE`, [req.user.id]
        );
        const user = rows[0];
        if (!user) {
            await conn.rollback();
            return res.status(404).json({ message: 'Không tìm thấy người dùng' });
        }

        const { words_learned: wl } = req.body || {};
        const newWordsLearned = wl != null ? wl : user.words_learned;

        if (user.is_today) {
            // Đã ghi nhận hôm nay rồi — không tăng streak thêm,
            // nhưng vẫn có thể cập nhật words_learned mới nhất.
            await conn.execute(
                'UPDATE users SET words_learned = ? WHERE id = ?', [newWordsLearned, req.user.id]
            );
            await conn.commit();
            return res.json({ streak: user.streak, words_learned: newWordsLearned });
        }

        let newStreak;
        if (user.is_yesterday) {
            // Học liên tiếp từ hôm qua
            newStreak = (user.streak || 0) + 1;
        } else {
            // Lần đầu học, hoặc bị ngắt quãng — bắt đầu lại streak từ 1
            newStreak = 1;
        }

        await conn.execute(
            'UPDATE users SET streak = ?, last_active_date = CURDATE(), words_learned = ? WHERE id = ?', [newStreak, newWordsLearned, req.user.id]
        );
        await conn.commit();
        res.json({ streak: newStreak, words_learned: newWordsLearned });
    } catch (e) {
        await conn.rollback().catch(() => {});
        console.error(e);
        res.status(500).json({ message: 'Lỗi server' });
    } finally {
        conn.release();
    }
});

// ════════════════════════════════════════
//  VOCABULARY  (bảng vocabulary)
//  Cột: id, word, pinyin, word_type, meaning,
//       example_sentence, example_pinyin, example_meaning, hsk_level
//
//  Frontend dùng: hanzi→word, difficulty→hsk_level, category→word_type,
//                 example→example_sentence
// ════════════════════════════════════════

// Map row từ DB → object frontend quen dùng
function mapWord(v) {
    if (!v) return null;
    return {
        id: v.id,
        hanzi: v.word,
        word: v.word,
        pinyin: v.pinyin || '',
        meaning: v.meaning || '',
        category: v.word_type || 'Khác',
        word_type: v.word_type || '',
        difficulty: v.hsk_level || 1,
        hsk_level: v.hsk_level || 1,
        example: v.example_sentence || '',
        example_sentence: v.example_sentence || '',
        example_pinyin: v.example_pinyin || '',
        example_meaning: v.example_meaning || '',
    };
}

app.get('/api/words', async(req, res) => {
    try {
        const rows = await q('SELECT * FROM vocabulary ORDER BY hsk_level, id');
        res.json(rows.map(mapWord));
    } catch (e) {
        console.error(e);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

app.get('/api/words/all', auth, async(req, res) => {
    try {
        const rows = await q('SELECT * FROM vocabulary ORDER BY hsk_level, id');
        res.json(rows.map(mapWord));
    } catch (e) {
        console.error(e);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

app.get('/api/words/:id', async(req, res) => {
    try {
        const row = await q1('SELECT * FROM vocabulary WHERE id = ?', [req.params.id]);
        if (!row) return res.status(404).json({ message: 'Không tìm thấy' });
        res.json(mapWord(row));
    } catch (e) { res.status(500).json({ message: 'Lỗi server' }); }
});

app.post('/api/words', auth, adminOnly, async(req, res) => {
    try {
        const {
            hanzi,
            word,
            pinyin,
            meaning,
            category,
            word_type,
            difficulty,
            hsk_level,
            example,
            example_sentence,
            example_pinyin,
            example_meaning
        } = req.body;

        const _word = word || hanzi;
        const _type = word_type || category || '';
        const _level = hsk_level || difficulty || 1;
        const _example = example_sentence || example || '';

        if (!_word || !meaning)
            return res.status(400).json({ message: 'Thiếu từ hoặc nghĩa' });

        const result = await q(
            `INSERT INTO vocabulary
                (word, pinyin, word_type, meaning, example_sentence, example_pinyin, example_meaning, hsk_level)
             VALUES (?,?,?,?,?,?,?,?)`, [_word, pinyin || '', _type, meaning, _example, example_pinyin || '', example_meaning || '', _level]
        );
        const newRow = await q1('SELECT * FROM vocabulary WHERE id = ?', [result.insertId]);
        res.status(201).json(mapWord(newRow));
    } catch (e) {
        console.error(e);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

app.put('/api/words/:id', auth, adminOnly, async(req, res) => {
    try {
        const {
            hanzi,
            word,
            pinyin,
            meaning,
            category,
            word_type,
            difficulty,
            hsk_level,
            example,
            example_sentence,
            example_pinyin,
            example_meaning
        } = req.body;

        const _word = word || hanzi;
        const _type = word_type || category || '';
        const _level = hsk_level || difficulty || 1;
        const _example = example_sentence || example || '';

        await q(
            `UPDATE vocabulary SET
                word=?, pinyin=?, word_type=?, meaning=?,
                example_sentence=?, example_pinyin=?, example_meaning=?, hsk_level=?
             WHERE id=?`, [_word, pinyin || '', _type, meaning, _example,
                example_pinyin || '', example_meaning || '', _level, req.params.id
            ]
        );
        const updated = await q1('SELECT * FROM vocabulary WHERE id = ?', [req.params.id]);
        res.json(mapWord(updated));
    } catch (e) {
        console.error(e);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

app.delete('/api/words/:id', auth, adminOnly, async(req, res) => {
    try {
        await q('DELETE FROM vocabulary WHERE id = ?', [req.params.id]);
        res.json({ message: 'Đã xóa' });
    } catch (e) { res.status(500).json({ message: 'Lỗi server' }); }
});

// ════════════════════════════════════════
//  CHAT
// ════════════════════════════════════════
app.post('/api/chat', auth, async(req, res) => {
    try {
        const { message, system } = req.body;

        if (!message) {
            return res.status(400).json({
                message: "Thiếu nội dung"
            });
        }

        // Nếu có Gemini API
        if (process.env.GEMINI_API_KEY) {
            const response = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        contents: [{
                            role: "user",
                            parts: [{
                                text: `${system || "Bạn là gia sư tiếng Trung."}

Người dùng:
${message}`
                            }]
                        }]
                    })
                }
            );

            const data = await response.json();

            if (data.error) {
                console.log(data.error);
                return res.status(500).json(data.error);
            }

            let reply = "Không có phản hồi.";

            if (
                data.candidates &&
                data.candidates.length > 0 &&
                data.candidates[0].content &&
                data.candidates[0].content.parts &&
                data.candidates[0].content.parts.length > 0
            ) {
                reply = data.candidates[0].content.parts[0].text;
            }

            return res.json({
                reply
            });
        }

        // Không có API Key
        res.json({
            reply: "Gemini API chưa được cấu hình."
        });

    } catch (err) {
        console.log(err);

        res.status(500).json({
            message: err.message
        });
    }
});

app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'index.html'));
});

console.log("Gemini:", process.env.GEMINI_API_KEY ? "OK" : "Missing");

app.listen(PORT, () => {
    console.log(`Server running on ${PORT}`);
});

module.exports = app;