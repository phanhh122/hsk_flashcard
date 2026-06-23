// progress/progress.js
import { getStudied, getStreak, getStudyDays, getQuizHistory, loadStreakFromServer, getTotalStudySeconds } from '../storage/storage.js';

export async function initProgress() {
    await loadStreakFromServer();
    const words   = window._allWords || [];
    const studied = getStudied();
    const qhist   = getQuizHistory();
    const days    = getStudyDays();
    const streak  = getStreak();

    const accuracy = qhist.length
        ? Math.round(qhist.reduce((a,b) => a + b.score/b.total, 0) / qhist.length * 100)
        : 0;

    // Stats
    document.getElementById('p-days').textContent     = days.length;
    document.getElementById('p-quiz').textContent     = qhist.length;
    document.getElementById('p-mastered').textContent = studied.size;
    document.getElementById('p-time').textContent     = formatStudyTime(getTotalStudySeconds());
    document.getElementById('p-total').textContent    = words.length;
    document.getElementById('p-accuracy').textContent = accuracy + '%';

    // Category progress — group by HSK level
    const catEl = document.getElementById('category-progress');
    if (catEl) {
        const hskGroups = {};
        for (let i = 1; i <= 6; i++) hskGroups[i] = { total: 0, done: 0 };
        words.forEach(w => {
            const lvl = Number(w.difficulty) || 1;
            if (!hskGroups[lvl]) hskGroups[lvl] = { total: 0, done: 0 };
            hskGroups[lvl].total++;
            if (studied.has(String(w.id))) hskGroups[lvl].done++;
        });
        catEl.innerHTML = Object.entries(hskGroups)
            .filter(([, v]) => v.total > 0)
            .map(([lvl, v]) => {
                const pct = v.total ? Math.round(v.done / v.total * 100) : 0;
                return `<div class="progress-bar-wrap">
                    <div class="progress-bar-label">
                        <span>HSK ${lvl}</span>
                        <span style="color:var(--primary)">${v.done}/${v.total} · ${pct}%</span>
                    </div>
                    <div class="progress-bar">
                        <div class="progress-bar-fill" style="width:${pct}%"></div>
                    </div>
                </div>`;
            }).join('');
    }

    // Calendar
    const calEl = document.getElementById('study-calendar');
    if (calEl) {
        let html = '';
        const today = new Date();
        for (let i = 29; i >= 0; i--) {
            const d   = new Date(today);
            d.setDate(today.getDate() - i);
            const key = d.toISOString().split('T')[0];
            html += `<div class="cal-day ${days.includes(key) ? 'studied' : ''}" title="${key}"></div>`;
        }
        calEl.innerHTML = html;
    }

    // Word list — show studied first, then unlearned, paginated
    const pwEl = document.getElementById('progress-word-list');
    if (pwEl) {
        const studiedWords   = words.filter(w => studied.has(String(w.id)));
        const unstudiedWords = words.filter(w => !studied.has(String(w.id)));
        const PAGE = 30;
        let page = 0;

        function renderWordPage() {
            const all   = [...studiedWords, ...unstudiedWords];
            const slice = all.slice(0, (page + 1) * PAGE);
            const rows  = slice.map(w => {
                const isStudied = studied.has(String(w.id));
                if (isStudied) {
                    return `<div class="word-item">
                        <span class="word-zh">${w.hanzi}</span>
                        <div style="flex:1">
                            <div class="word-pinyin">${w.pinyin}</div>
                            <div class="word-meaning">${w.meaning}</div>
                        </div>
                        <span class="word-level" style="background:rgba(16,185,129,.1);color:#059669;border-color:rgba(16,185,129,.2)">✓ Đã học</span>
                    </div>`;
                } else {
                    return `<div class="word-item word-item-clickable" onclick="navigateToFlashcard(${w.id})" style="cursor:pointer" title="Học từ này ngay">
                        <span class="word-zh">${w.hanzi}</span>
                        <div style="flex:1">
                            <div class="word-pinyin">${w.pinyin}</div>
                            <div class="word-meaning">${w.meaning}</div>
                        </div>
                        <span class="word-level word-badge-unlearned">Chưa học</span>
                    </div>`;
                }
            }).join('');

            const hasMore = slice.length < all.length;
            const moreBtn = hasMore
                ? `<div style="text-align:center;padding:16px">
                    <button class="btn btn-secondary" id="prog-load-more">Xem thêm (${all.length - slice.length} từ)</button>
                   </div>`
                : `<div style="text-align:center;padding:16px;font-size:13px;color:var(--text3)">Đã hiển thị tất cả ${all.length} từ</div>`;

            pwEl.innerHTML = rows + moreBtn;
            if (hasMore) {
                document.getElementById('prog-load-more').addEventListener('click', () => { page++; renderWordPage(); });
            }
        }
        renderWordPage();
    }
}

// Định dạng tổng số giây học thành chuỗi dễ đọc (vd: "45m", "2h30m", "0m")
function formatStudyTime(totalSeconds) {
    const totalMinutes = Math.floor(totalSeconds / 60);
    if (totalMinutes < 1) return '0m';
    if (totalMinutes < 60) return `${totalMinutes}m`;
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return m > 0 ? `${h}h${m}m` : `${h}h`;
}
