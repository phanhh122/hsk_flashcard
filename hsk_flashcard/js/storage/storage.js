// storage/storage.js — localStorage helpers
//
// QUAN TRỌNG: Mọi dữ liệu học (từ đã học, streak cache, lịch sử quiz, thời
// gian học...) phải được lưu RIÊNG cho từng user, không dùng chung 1 key cho
// mọi tài khoản trên cùng máy/trình duyệt.
const PREFIX = 'hsk_';

function _currentUserId() {
    try {
        const u = localStorage.getItem('hsk_user');
        if (!u) return 'guest';
        const parsed = JSON.parse(u);
        return parsed?.id != null ? String(parsed.id) : 'guest';
    } catch { return 'guest'; }
}

function _namespacedKey(key) {
    return `${PREFIX}u${_currentUserId()}_${key}`;
}

export function get(key, def = null) {
    try {
        const v = localStorage.getItem(_namespacedKey(key));
        return v !== null ? JSON.parse(v) : def;
    } catch { return def; }
}

export function set(key, val) {
    try { localStorage.setItem(_namespacedKey(key), JSON.stringify(val)); } catch {}
}

export function remove(key) {
    localStorage.removeItem(_namespacedKey(key));
}

export function clearAllUserData() {
    const uid = _currentUserId();
    const prefix = `${PREFIX}u${uid}_`;
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefix)) toRemove.push(k);
    }
    toRemove.forEach(k => localStorage.removeItem(k));
}

const _OLD_KEYS = ['studied', 'quiz_history', 'study_days', 'study_time', 'server_streak', 'last_streak_sync_day'];

function _migrateLegacyDataOnce() {
    try {
        if (localStorage.getItem(PREFIX + 'migrated_v2') === '1') return;
        const uid = _currentUserId();
        if (uid === 'guest') return;
        _OLD_KEYS.forEach(key => {
            const oldRaw = localStorage.getItem(PREFIX + key);
            if (oldRaw === null) return;
            const newKey = `${PREFIX}u${uid}_${key}`;
            if (localStorage.getItem(newKey) === null) {
                localStorage.setItem(newKey, oldRaw);
            }
        });
        _OLD_KEYS.forEach(key => localStorage.removeItem(PREFIX + key));
        localStorage.setItem(PREFIX + 'migrated_v2', '1');
    } catch {}
}
_migrateLegacyDataOnce();

export function retryMigrationAfterLogin() {
    _migrateLegacyDataOnce();
}

// Studied words: Set of word IDs
export function getStudied() {
    return new Set(get('studied', []).map(String));
}

export function markStudied(id) {
    const s = getStudied();
    s.add(String(id));
    set('studied', [...s]);
    // FIX: Sync words_learned lên server ngay lập tức khi đánh dấu từ mới,
    // không chờ đến lần sync streak. Điều này đảm bảo admin thấy đúng số từ đã học.
    _syncWordsLearnedToServer(s.size).catch(() => {});
}

// Quiz history
export function saveQuizResult(score, total, level) {
    const hist = get('quiz_history', []);
    hist.push({ score, total, level, date: new Date().toISOString() });
    if (hist.length > 100) hist.shift();
    set('quiz_history', hist);
}
export function getQuizHistory() { return get('quiz_history', []); }

// Study sessions — track date strings
export function recordStudyDay() {
    const today = new Date().toISOString().split('T')[0];
    const days  = get('study_days', []);
    if (!days.includes(today)) {
        days.push(today);
        set('study_days', days);
    }

    // Chỉ gọi sync streak lên server MỘT LẦN cho mỗi ngày
    const lastSyncedDay = get('last_streak_sync_day', null);
    if (lastSyncedDay !== today) {
        set('last_streak_sync_day', today);
        _syncStreakToServer().catch(() => {
            // Nếu sync lỗi, cho phép thử lại ở lần gọi kế tiếp
            set('last_streak_sync_day', lastSyncedDay);
        });
    }
}
export function getStudyDays() { return get('study_days', []); }

// Study time tracking
let _sessionStart = null;

export function startStudySession() {
    _sessionStart = Date.now();
}

export function endStudySession() {
    if (_sessionStart === null) return;
    const elapsedSec = Math.round((Date.now() - _sessionStart) / 1000);
    _sessionStart = null;
    if (elapsedSec < 2 || elapsedSec > 3 * 3600) return;
    const today = new Date().toISOString().split('T')[0];
    const times = get('study_time', {});
    times[today] = (times[today] || 0) + elapsedSec;
    set('study_time', times);
}

export function getTotalStudySeconds() {
    const times = get('study_time', {});
    return Object.values(times).reduce((a, b) => a + b, 0);
}

export function getStudySecondsForDay(dateStr) {
    const times = get('study_time', {});
    return times[dateStr] || 0;
}

// Streak — tính từ server nếu có, fallback localStorage
export function getStreak() {
    const cached = get('server_streak', null);
    if (cached !== null) return cached;
    return _calcLocalStreak();
}

function _calcLocalStreak() {
    const days = getStudyDays().sort().reverse();
    if (!days.length) return 0;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    const todayStr = today.toISOString().split('T')[0];
    const yestStr  = yesterday.toISOString().split('T')[0];

    if (!days.includes(todayStr) && !days.includes(yestStr)) return 0;

    let streak = 0;
    let cursor = new Date(today);

    for (const day of days) {
        const dd = new Date(day + 'T00:00:00');
        const diff = Math.round((cursor - dd) / 86400000);
        if (diff === 0) { streak++; cursor.setDate(cursor.getDate() - 1); }
        else if (diff === 1 && streak === 0) {
            streak++;
            cursor = new Date(dd);
            cursor.setDate(cursor.getDate() - 1);
        }
        else if (diff > 1) break;
    }
    return streak;
}

// FIX: Tách hàm sync words_learned riêng để có thể gọi ngay khi markStudied()
async function _syncWordsLearnedToServer(count) {
    const token = _getToken();
    if (!token) return;
    const api = window.API || (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
        ? 'http://localhost:3000' : '');
    if (!api && api !== '') return;
    try {
        await fetch(`${api}/api/progress/words`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ words_learned: count })
        });
    } catch {}
}

// Sync streak lên server (gọi 1 lần / ngày)
async function _syncStreakToServer() {
    const token = _getToken();
    if (!token) return;
    const api = window.API || (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
        ? 'http://localhost:3000' : '');
    const studied = getStudied();
    try {
        const res = await fetch(`${api}/api/streak/sync`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ words_learned: studied.size })
        });
        if (res.ok) {
            const data = await res.json();
            set('server_streak', data.streak);
        }
    } catch {}
}

function _getToken() {
    try {
        const u = localStorage.getItem('hsk_user');
        return u ? JSON.parse(u).token : null;
    } catch { return null; }
}

export async function loadStreakFromServer() {
    const token = _getToken();
    if (!token) return;
    const api = window.API || (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
        ? 'http://localhost:3000' : '');
    try {
        const res = await fetch(`${api}/api/profile`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
            const data = await res.json();
            if (data.streak != null) set('server_streak', data.streak);
            // FIX: Cũng cập nhật words_learned từ server nếu server có nhiều hơn localStorage
            // (trường hợp user dùng nhiều thiết bị)
            if (data.words_learned != null) {
                const localStudied = getStudied();
                if (data.words_learned > localStudied.size) {
                    // Server có nhiều hơn — không thể sync ngược lại localStorage từ ID
                    // nhưng ít nhất cập nhật số đếm cho đúng
                    set('server_words_learned', data.words_learned);
                }
            }
        }
    } catch {}
}
