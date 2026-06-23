// quiz/quiz.js
import { saveQuizResult, getStudied, recordStudyDay } from '../storage/storage.js';
import { speakText } from '../components/tts.js';

let _words    = [];
let _pool     = [];
let _questions= [];
let _qi       = 0;
let _score    = 0;
let _mode     = 'all';
let _levels   = new Set(); // start empty, user must select
let _answered = false;

export function initQuiz() {
    _words = window._allWords || [];
}

export function setQuizMode(mode) {
    _mode = mode;
    // Cập nhật UI tab active
    document.querySelectorAll('#quiz-mode-tabs .tab-btn').forEach(b => {
        const btnMode = b.getAttribute('onclick')?.match(/setQuizMode\('(\w+)'\)/)?.[1];
        b.classList.toggle('active', btnMode === mode);
    });
}

export function setQuizLevel(lvl) {
    // Toggle in set
    if (_levels.has(lvl)) _levels.delete(lvl);
    else _levels.add(lvl);
    document.querySelectorAll('#quiz-level-tabs .tab-btn').forEach(b => {
        const l = parseInt(b.textContent.replace('HSK ',''));
        b.classList.toggle('active', _levels.has(l));
    });
}

export function beginQuiz() {
    if (_levels.size === 0) {
        alert('Vui lòng chọn ít nhất một cấp độ HSK để bắt đầu!');
        return;
    }
    let pool = _words.filter(w => _levels.has(Number(w.difficulty)));
    if (_mode === 'studied') {
        const studied = getStudied(); // đã là Set<String>
        pool = pool.filter(w => studied.has(String(w.id)));
        if (pool.length < 4) {
            alert(`Bạn mới học ${pool.length} từ ở cấp độ đã chọn. Cần ít nhất 4 từ để làm bài. Hãy học thêm flashcard!`);
            return;
        }
    }
    if (pool.length < 4) {
        alert('Cần ít nhất 4 từ vựng trong nhóm đã chọn. Hãy chọn thêm cấp độ HSK!');
        return;
    }

    // Build 10 questions
    shuffle(pool);
    _questions = pool.slice(0, 10).map(correct => {
        const distractors = pool.filter(w => w.id !== correct.id);
        shuffle(distractors);
        const opts = shuffle([correct, ...distractors.slice(0, 3)]);
        return { correct, opts };
    });

    _qi = 0; _score = 0;
    document.getElementById('quiz-setup').style.display  = 'none';
    document.getElementById('quiz-active').style.display = 'block';
    document.getElementById('quiz-result').style.display = 'none';
    renderQuestion();
    recordStudyDay();
}

function renderQuestion() {
    if (_qi >= _questions.length) { showResult(); return; }
    const q = _questions[_qi];
    _answered = false;

    document.getElementById('q-num').textContent      = _qi + 1;
    document.getElementById('q-score').textContent    = _score;
    document.getElementById('q-progress').style.width = (_qi / _questions.length * 100) + '%';
    document.getElementById('q-hanzi').textContent    = q.correct.hanzi;

    const type = Math.random() > 0.5 ? 'meaning' : 'hanzi';
    document.getElementById('q-label').textContent = type === 'meaning'
        ? 'Chọn nghĩa đúng của từ trên'
        : 'Chọn cách đọc Pinyin đúng';

    const optEl = document.getElementById('q-options');
    optEl.innerHTML = q.opts.map((w, i) => `
        <button class="quiz-option" onclick="window._answerQuiz(${i})" data-idx="${i}">
            ${type === 'meaning' ? w.meaning : w.pinyin}
        </button>`).join('');

    // Auto-speak question
    setTimeout(() => speakText(q.correct.hanzi), 200);
}

window._answerQuiz = function(idx) {
    if (_answered) return;
    _answered = true;
    const q       = _questions[_qi];
    const chosen  = q.opts[idx];
    const correct = q.correct;
    const isRight = chosen.id === correct.id;

    if (isRight) _score++;

    const btns = document.querySelectorAll('.quiz-option');
    btns.forEach((b, i) => {
        if (q.opts[i].id === correct.id) b.classList.add('correct');
        else if (i === idx && !isRight) b.classList.add('wrong');
        b.disabled = true;
    });

    setTimeout(() => {
        _qi++;
        renderQuestion();
    }, 1200);
};

function showResult() {
    document.getElementById('quiz-active').style.display = 'none';
    document.getElementById('quiz-result').style.display = 'block';
    document.getElementById('quiz-setup').style.display  = 'none';

    const total = _questions.length;
    const pct   = Math.round(_score / total * 100);
    let label   = pct >= 90 ? '🏆 Xuất sắc!' : pct >= 70 ? '👍 Làm tốt lắm!' : pct >= 50 ? '📚 Cần luyện thêm!' : '💪 Hãy cố gắng hơn!';

    document.getElementById('result-score').textContent = `${_score}/${total}`;
    document.getElementById('result-label').textContent = label;
    document.getElementById('result-accuracy').textContent = `Độ chính xác: ${pct}%`;
    saveQuizResult(_score, total, [..._levels].join(','));
}

// FIX: exported so HTML can call it — resets quiz state and shows setup screen
// keeping the previously selected levels intact so user can retry immediately
export function restartQuiz() {
    _qi = 0; _score = 0; _questions = [];
    document.getElementById('quiz-result').style.display = 'none';
    document.getElementById('quiz-active').style.display = 'none';
    document.getElementById('quiz-setup').style.display  = 'block';
}

function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}
