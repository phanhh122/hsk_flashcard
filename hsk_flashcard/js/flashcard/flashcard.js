// flashcard/flashcard.js
import { getStudied, markStudied, recordStudyDay } from '../storage/storage.js';
import { speakText } from '../components/tts.js';
import { showToast } from '../components/toast.js';

let _words    = [];
let _filtered = [];
let _idx      = 0;
let _flipped  = false;
let _currentLevel = 0; // 0 = all

export async function initFlashcard() {
    _words = window._allWords || [];
    if (!_words.length) {
        try {
            const res = await fetch(`${window.API}/api/words`);
            if (res.ok) { _words = await res.json(); window._allWords = _words; }
        } catch {}
    }
    applyFilter();
}

export function setFlashcardMode(mode) {
    _currentLevel = 0;
    document.querySelectorAll('#view-flashcard .tab-btn').forEach(b => b.classList.remove('active'));
    event?.target?.classList?.add('active');
    applyFilter();
}

export function setLevel(lvl) {
    _currentLevel = lvl;
    document.querySelectorAll('#view-flashcard .tab-btn').forEach(b => b.classList.remove('active'));
    event?.target?.classList?.add('active');
    applyFilter();
}

function applyFilter() {
    _filtered = _currentLevel ? _words.filter(w => w.difficulty == _currentLevel) : [..._words];
    // Shuffle
    for (let i = _filtered.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [_filtered[i], _filtered[j]] = [_filtered[j], _filtered[i]];
    }
    _idx = 0;
    renderCard();
}

// Jump to a specific word by ID (called from dashboard/progress)
window._jumpToFlashcard = function(wordId) {
    _currentLevel = 0;
    _filtered = [..._words];
    const found = _filtered.findIndex(w => String(w.id) === String(wordId));
    if (found !== -1) {
        // Move the target word to the front so it shows first
        const [target] = _filtered.splice(found, 1);
        _filtered.unshift(target);
    }
    _idx = 0;
    // Reset tab buttons
    document.querySelectorAll('#view-flashcard .tab-btn').forEach((b, i) => {
        b.classList.toggle('active', i === 0);
    });
    renderCard();
};

function renderCard() {
    if (!_filtered.length) {
        document.getElementById('fc-hanzi').textContent        = '暂无';
        document.getElementById('fc-back-hanzi').textContent   = '暂无';
        document.getElementById('fc-pinyin').textContent       = '';
        document.getElementById('fc-meaning').textContent      = 'Không có từ nào';
        document.getElementById('fc-example-zh').textContent   = '';
        document.getElementById('fc-example-pinyin').textContent = '';
        document.getElementById('fc-example-meaning').textContent = '';
        return;
    }

    const w = _filtered[_idx];
    document.getElementById('fc-hanzi').textContent         = w.hanzi;
    document.getElementById('fc-back-hanzi').textContent    = w.hanzi;
    document.getElementById('fc-pinyin').textContent        = w.pinyin;
    document.getElementById('fc-meaning').textContent       = w.meaning;
    document.getElementById('fc-example-zh').textContent    = w.example || '';
    document.getElementById('fc-example-pinyin').textContent= w.example_pinyin || '';
    document.getElementById('fc-example-meaning').textContent = w.example_meaning || '';

    document.getElementById('fc-current').textContent = _idx + 1;
    document.getElementById('fc-total').textContent   = _filtered.length;

    const pct = (_idx / Math.max(_filtered.length - 1, 1)) * 100;
    document.getElementById('fc-progress').style.width = pct + '%';

    // Reset flip
    if (_flipped) {
        const card = document.getElementById('flashcard');
        card.classList.remove('flipped');
        _flipped = false;
    }
}

export function flipCard() {
    const card = document.getElementById('flashcard');
    _flipped = !_flipped;
    card.classList.toggle('flipped', _flipped);

    if (_flipped && _filtered[_idx]) {
        setTimeout(() => speakText(_filtered[_idx].hanzi), 400);
    }
}

export function nextCard() {
    if (!_filtered.length) return;
    _idx = (_idx + 1) % _filtered.length;
    renderCard();
    recordStudyDay();
}

export function prevCard() {
    if (!_filtered.length) return;
    _idx = (_idx - 1 + _filtered.length) % _filtered.length;
    renderCard();
}

export function markCard(known) {
    if (!_filtered.length) return;
    const w = _filtered[_idx];
    if (known) {
        markStudied(String(w.id));
        showToast(`✓ Đã đánh dấu "${w.hanzi}" là đã nhớ`, 'success');
    } else {
        showToast(`↺ "${w.hanzi}" sẽ lặp lại sau`, 'info');
    }
    // Không gọi recordStudyDay() ở đây nữa — nextCard() bên dưới đã tự gọi,
    // gọi 2 lần liên tiếp là dư thừa và từng là nguyên nhân gây stress lên
    // API streak/sync (xem storage.js).
    nextCard();
}
