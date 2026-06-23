// dashboard/dashboard.js
import { getStudied, getStreak, getStudyDays, getQuizHistory, loadStreakFromServer } from '../storage/storage.js';
import { getToken } from '../auth/auth.js';

let _words = [];
let _initialized = false;

export async function initDashboard() {
    await loadWords();
    await loadStreakFromServer();
    renderStats();
    renderTodayWords();
    renderWeekProgress();
    _initialized = true;
}

async function loadWords() {
    try {
        const res = await fetch(`${window.API}/api/words`, {
            headers: { 'Authorization': `Bearer ${getToken()}` }
        });
        if (res.ok) _words = await res.json();
    } catch {
        _words = getFallbackWords();
    }
    window._allWords = _words; // share across modules
}

function renderStats() {
    const studied   = getStudied();
    const quizHist  = getQuizHistory();
    const streak    = getStreak();
    const accuracy  = quizHist.length
        ? Math.round(quizHist.reduce((a,b) => a + b.score/b.total, 0) / quizHist.length * 100)
        : 0;

    document.getElementById('stat-total').textContent   = _words.length;
    document.getElementById('stat-learned').textContent = studied.size;
    document.getElementById('stat-streak').textContent  = streak;
    document.getElementById('stat-accuracy').textContent= accuracy + '%';
}

function renderTodayWords() {
    const el = document.getElementById('today-words');
    if (!el) return;

    // Chỉ lấy các từ CHƯA học (không có trong danh sách đã đánh dấu "đã nhớ").
    // Trước đây hàm này luôn lấy 6 từ đầu tiên của toàn bộ danh sách mà không
    // loại trừ từ đã học, nên khi bấm vào 1 từ trong "Từ mới hôm nay" rồi học
    // xong, quay lại vẫn thấy từ đó (vì nó vẫn nằm trong 6 từ đầu).
    const studied = getStudied();
    const newWords = _words.filter(w => !studied.has(String(w.id)));
    const today = newWords.slice(0, 6);

    if (!today.length) {
        el.innerHTML = `<div class="empty-state" style="padding:24px;text-align:center;color:var(--muted)">
            🎉 Bạn đã học hết từ vựng hiện có!
        </div>`;
        return;
    }

    el.innerHTML = today.map(w => `
        <div class="word-item word-item-clickable" onclick="navigateToFlashcard(${w.id})" style="cursor:pointer" title="Học từ này">
            <span class="word-zh">${w.hanzi}</span>
            <div style="flex:1">
                <div class="word-pinyin">${w.pinyin}</div>
                <div class="word-meaning">${w.meaning}</div>
            </div>
            <span class="word-level">HSK ${w.difficulty}</span>
        </div>`).join('');
}

function renderWeekProgress() {
    const el = document.getElementById('week-progress');
    if (!el) return;
    const days = getStudyDays();
    const labels = ['CN','T2','T3','T4','T5','T6','T7'];
    const today  = new Date();

    let html = '<div class="week-bar">';
    for (let i = 6; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        const key = d.toISOString().split('T')[0];
        const has = days.includes(key);
        const h   = has ? 72 : 8;
        html += `<div class="week-col">
            <div class="week-fill ${has ? 'has-data' : ''}" style="height:${h}px"></div>
            <div class="week-label">${labels[d.getDay()]}</div>
        </div>`;
    }
    html += '</div>';
    el.innerHTML = html;
}

// Navigate to flashcard and jump to specific word
window.navigateToFlashcard = function(wordId) {
    window.navigate('flashcard');
    setTimeout(() => {
        if (window._jumpToFlashcard) window._jumpToFlashcard(wordId);
    }, 300);
};

function getFallbackWords() {
    return [
        { id:1, hanzi:'你好', pinyin:'nǐ hǎo', meaning:'Xin chào', difficulty:1, category:'Giao tiếp', example:'你好，我是小明。', example_pinyin:'nǐ hǎo, wǒ shì xiǎo míng.', example_meaning:'Xin chào, tôi là Tiểu Minh.' },
        { id:2, hanzi:'谢谢', pinyin:'xiè xie', meaning:'Cảm ơn', difficulty:1, category:'Giao tiếp', example:'谢谢你！', example_pinyin:'xiè xie nǐ!', example_meaning:'Cảm ơn bạn!' },
        { id:3, hanzi:'再见', pinyin:'zài jiàn', meaning:'Tạm biệt', difficulty:1, category:'Giao tiếp', example:'再见，明天见！', example_pinyin:'zài jiàn, míng tiān jiàn!', example_meaning:'Tạm biệt, hẹn gặp lại ngày mai!' },
        { id:4, hanzi:'学习', pinyin:'xué xí', meaning:'Học tập', difficulty:2, category:'Học tập', example:'我喜欢学习汉语。', example_pinyin:'wǒ xǐ huān xué xí hàn yǔ.', example_meaning:'Tôi thích học tiếng Trung.' },
        { id:5, hanzi:'朋友', pinyin:'péng yǒu', meaning:'Bạn bè', difficulty:1, category:'Gia đình', example:'他是我的好朋友。', example_pinyin:'tā shì wǒ de hǎo péng yǒu.', example_meaning:'Anh ấy là bạn tốt của tôi.' },
        { id:6, hanzi:'中国', pinyin:'zhōng guó', meaning:'Trung Quốc', difficulty:1, category:'Du lịch', example:'中国是一个大国。', example_pinyin:'zhōng guó shì yī gè dà guó.', example_meaning:'Trung Quốc là một đất nước lớn.' },
        { id:7, hanzi:'工作', pinyin:'gōng zuò', meaning:'Công việc', difficulty:2, category:'Công việc', example:'你的工作怎么样？', example_pinyin:'nǐ de gōng zuò zěn me yàng?', example_meaning:'Công việc của bạn thế nào?' },
        { id:8, hanzi:'喜欢', pinyin:'xǐ huān', meaning:'Thích', difficulty:1, category:'Giao tiếp', example:'我喜欢吃中国菜。', example_pinyin:'wǒ xǐ huān chī zhōng guó cài.', example_meaning:'Tôi thích ăn đồ ăn Trung Quốc.' },
    ];
}
