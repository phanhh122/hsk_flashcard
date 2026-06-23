// admin/admin.js
import { getToken } from '../auth/auth.js';
import { showToast } from '../components/toast.js';
import { speakText } from '../components/tts.js';

let _words = [];

export async function initAdmin() {
    await loadWords();
    renderTable();
    document.getElementById('admin-search-input')?.addEventListener('input', renderTable);
}

async function loadWords() {
    try {
        const res = await fetch(`${window.API}/api/words/all`, {
            headers: { 'Authorization': `Bearer ${getToken()}` }
        });
        if (res.ok) { _words = await res.json(); window._allWords = _words; }
    } catch {}
}

function renderTable() {
    const q  = (document.getElementById('admin-search-input')?.value || '').toLowerCase();
    const filtered = q ? _words.filter(w =>
        w.hanzi.includes(q) || (w.pinyin||'').toLowerCase().includes(q) ||
        (w.meaning||'').toLowerCase().includes(q)
    ) : _words;

    document.getElementById('admin-count').textContent = filtered.length;
    const tbody = document.getElementById('admin-table-body');
    if (!tbody) return;

    tbody.innerHTML = filtered.map(w => `
        <tr>
            <td style="font-family:'Noto Serif SC',serif;font-size:20px;font-weight:700;color:var(--primary)">${w.hanzi}</td>
            <td style="color:var(--text2)">${w.pinyin||''}</td>
            <td>${w.meaning||''}</td>
            <td><span class="chip" style="padding:4px 10px;font-size:12px">${w.category||''}</span></td>
            <td><span class="word-level">HSK ${w.difficulty}</span></td>
            <td><button class="btn-speak" onclick="window.speakText('${esc(w.hanzi)}')">🔊</button></td>
            <td>
                <div style="display:flex;gap:8px">
                    <button class="btn btn-sm btn-secondary" onclick="window._adminEdit(${w.id})">✏️ Sửa</button>
                    <button class="btn btn-sm btn-danger" onclick="window._adminDelete(${w.id})">🗑️</button>
                </div>
            </td>
        </tr>`).join('');
}

export function openWordModal(id = null) {
    const modal = document.getElementById('word-modal');
    modal.classList.add('open');
    clearForm();
    document.getElementById('modal-title').textContent = id ? 'Chỉnh sửa từ vựng' : 'Thêm từ vựng mới';
    if (id) {
        const w = _words.find(x => x.id === id);
        if (w) fillForm(w);
    }
}

export function closeWordModal() {
    document.getElementById('word-modal').classList.remove('open');
}

export async function saveWord() {
    const id = document.getElementById('edit-word-id').value;
    const payload = {
        hanzi:           getValue('wf-hanzi'),
        pinyin:          getValue('wf-pinyin'),
        meaning:         getValue('wf-meaning'),
        category:        getValue('wf-category'),
        difficulty:      parseInt(getValue('wf-difficulty')),
        example:         getValue('wf-example'),
        example_pinyin:  getValue('wf-example-pinyin'),
        example_meaning: getValue('wf-example-meaning'),
    };

    if (!payload.hanzi || !payload.meaning) {
        showToast('Vui lòng nhập Hán tự và Nghĩa', 'error'); return;
    }

    const url    = id ? `${window.API}/api/words/${id}` : `${window.API}/api/words`;
    const method = id ? 'PUT' : 'POST';

    try {
        const res = await fetch(url, {
            method,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${getToken()}`
            },
            body: JSON.stringify(payload)
        });
        if (!res.ok) { const d = await res.json(); showToast(d.message || 'Lỗi lưu', 'error'); return; }
        showToast(id ? 'Đã cập nhật từ vựng!' : 'Đã thêm từ vựng mới!', 'success');
        closeWordModal();
        await loadWords();
        renderTable();
    } catch { showToast('Lỗi kết nối', 'error'); }
}

window._adminEdit = function(id) { openWordModal(id); };

window._adminDelete = async function(id) {
    if (!confirm('Xóa từ vựng này?')) return;
    try {
        const res = await fetch(`${window.API}/api/words/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${getToken()}` }
        });
        if (res.ok) {
            showToast('Đã xóa từ vựng', 'success');
            await loadWords(); renderTable();
        }
    } catch { showToast('Lỗi xóa', 'error'); }
};

function fillForm(w) {
    document.getElementById('edit-word-id').value = w.id;
    setValue('wf-hanzi',           w.hanzi);
    setValue('wf-pinyin',          w.pinyin);
    setValue('wf-meaning',         w.meaning);
    setValue('wf-category',        w.category);
    setValue('wf-difficulty',      w.difficulty);
    setValue('wf-example',         w.example);
    setValue('wf-example-pinyin',  w.example_pinyin);
    setValue('wf-example-meaning', w.example_meaning);
}

function clearForm() {
    ['edit-word-id','wf-hanzi','wf-pinyin','wf-meaning','wf-example','wf-example-pinyin','wf-example-meaning']
        .forEach(id => setValue(id, ''));
}

function getValue(id) { return document.getElementById(id)?.value || ''; }
function setValue(id, v) { const el = document.getElementById(id); if (el) el.value = v || ''; }
function esc(s) { return (s||'').replace(/'/g, "\\'"); }
