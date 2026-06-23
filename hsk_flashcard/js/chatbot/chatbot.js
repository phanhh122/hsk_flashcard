// chatbot/chatbot.js
import { getToken } from '../auth/auth.js';
import { speakText, stopSpeech } from '../components/tts.js';
import { showToast } from '../components/toast.js';

let _mode = 'explain';
let _loading = false;
let _inited = false;

const SUGGESTIONS = {
    explain: [
        { zh: '你好吗？', label: 'Bạn có khỏe không?' },
        { zh: '我叫小明', label: 'Tôi tên Tiểu Minh' },
        { zh: '谢谢你', label: 'Cảm ơn bạn' },
        { zh: '学习汉语', label: 'Học tiếng Trung' },
        { zh: '你在哪里？', label: 'Bạn ở đâu?' },
    ],
    correct: [
        { zh: '我明天去商店买东西', label: 'Kiểm tra câu này' },
        { zh: '他很好的朋友', label: 'Sửa lỗi ngữ pháp' },
        { zh: '我爱你中国', label: 'Đặt câu đúng không?' },
    ],
    roleplay: [
        { zh: '去餐厅点菜', label: 'Gọi đồ ăn nhà hàng' },
        { zh: '在机场问路', label: 'Hỏi đường ở sân bay' },
        { zh: '购物砍价', label: 'Mặc cả khi mua sắm' },
    ],
};

const QUICK_SUGGESTIONS = [
    { zh: '你好，请问去哪里？', tip: 'Hỏi đường cơ bản' },
    { zh: '这个多少钱？', tip: 'Hỏi giá' },
    { zh: '我想学汉语', tip: 'Khai báo mục tiêu học' },
    { zh: '请再说一遍', tip: 'Nhờ nhắc lại' },
    { zh: '我不明白', tip: 'Nói không hiểu' },
    { zh: '可以帮助我吗？', tip: 'Nhờ giúp đỡ' },
];

export function initChatbot() {
    if (!_inited) {
        setupInput();
        renderQuickSuggestions();
        _inited = true;
    }
    renderSuggestionChips();
}

function setupInput() {
    const input = document.getElementById('chat-input');
    const sendBtn = document.getElementById('chat-send-btn');
    if (!input) return;

    input.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendChat();
        }
    });
    input.addEventListener('input', () => {
        input.style.height = 'auto';
        input.style.height = Math.min(input.scrollHeight, 160) + 'px';
    });
}

export function setChatMode(mode) {
    _mode = mode;
    document.querySelectorAll('.chat-mode-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.mode === mode);
    });
    renderSuggestionChips();
}

function renderSuggestionChips() {
    const el = document.getElementById('chat-suggestion-chips');
    const list = SUGGESTIONS[_mode] || [];
    el.innerHTML = list.map(s => `
        <button class="chat-suggestion-chip" onclick="window._chatInsert('${esc(s.zh)}')">
            ${s.zh} — ${s.label}
        </button>`).join('');
}

function renderQuickSuggestions() {
    const el = document.getElementById('suggestion-list');
    if (!el) return;
    el.innerHTML = QUICK_SUGGESTIONS.map(s => `
        <div class="suggestion-item" onclick="window._chatInsert('${esc(s.zh)}')">
            <div class="suggestion-zh">${s.zh}</div>
            <div style="font-size:12px;color:var(--text3);margin-top:3px">${s.tip}</div>
        </div>`).join('');
}

window._chatInsert = function(text) {
    const inp = document.getElementById('chat-input');
    if (inp) {
        inp.value = text;
        inp.focus();
    }
};

export async function sendChat() {
    const inp = document.getElementById('chat-input');
    const text = inp ? .value.trim();
    if (!text || _loading) return;

    appendMessage('user', text);
    inp.value = '';
    inp.style.height = 'auto';

    _loading = true;
    document.getElementById('chat-send-btn').disabled = true;

    const typingId = appendTyping();

    try {
        const systemPrompt = getSystemPrompt();
        const res = await fetch(`${window.API}/api/chat`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${getToken()}`
            },
            body: JSON.stringify({ message: text, mode: _mode, system: systemPrompt })
        });

        removeTyping(typingId);

        if (!res.ok) throw new Error('Server error');
        const data = await res.json();
        appendMessage('bot', data.reply || 'Xin lỗi, có lỗi xảy ra.');
    } catch {
        removeTyping(typingId);
        appendMessage('bot', '❌ Không thể kết nối máy chủ. Vui lòng thử lại.');
    }

    _loading = false;
    document.getElementById('chat-send-btn').disabled = false;
}

function getSystemPrompt() {
    const prompts = {
        explain: `Bạn là gia sư tiếng Trung chuyên nghiệp. Khi người dùng gửi từ/câu tiếng Trung, hãy:
            1. Phân tích từng từ (Hán tự, Pinyin, nghĩa)
            2. Giải thích ngữ pháp nếu có
            3. Cho ví dụ thực tế
            4. Mẹo ghi nhớ
            5. Không sử dụng Markdown.
            6. Không dùng **, *, #, -,  hoặc bảng.
            7. Chỉ trả lời bằng văn bản thuần.
            Trả lời bằng tiếng Việt, thân thiện và dễ hiểu.`,
        correct: `Bạn là giáo viên sửa lỗi tiếng Trung. Khi người dùng gửi câu, hãy:
            1. Xác định câu đúng/sai
            2. Nếu sai: chỉ ra lỗi và sửa lại
            3. Giải thích lý do
            4. Cho thêm ví dụ đúng
            5. Không sử dụng Markdown.
            6. Không dùng **, *, #, -,  hoặc bảng.
            7. Chỉ trả lời bằng văn bản thuần.
            Phản hồi bằng tiếng Việt.`,
        roleplay: `Bạn là người bản ngữ tiếng Trung tham gia hội thoại thực tế. Hãy:
            1. Phản hồi tự nhiên bằng tiếng Trung
            2. Dùng từ vựng phù hợp cấp độ người học
            3. Sau mỗi câu tiếng Trung, thêm Pinyin và dịch nghĩa sang tiếng Việt
            4. Khuyến khích người học tiếp tục
            5. Không sử dụng Markdown.
            6. Không dùng **, *, #, -,  hoặc bảng.
            7. Chỉ trả lời bằng văn bản thuần.`
    };
    return prompts[_mode] || prompts.explain;
}

function appendMessage(role, text) {
    const el = document.getElementById('chat-messages');
    const id = 'msg-' + Date.now();
    const isBot = role === 'bot';
    const safeText = text.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');

    const actions = isBot ? `
        <div class="message-actions">
            <button class="msg-action-btn" onclick="window._copyMsg('${esc(text)}')">📋 Sao chép</button>
            <button class="msg-action-btn" onclick="window._speakMsg(this, '${esc(text)}')">🔊 Nghe</button>
        </div>` : '';

    el.insertAdjacentHTML('beforeend', `
        <div class="message ${role}" id="${id}">
            <div class="message-avatar">${isBot ? '汉' : '你'}</div>
            <div class="message-content">
                <div class="message-bubble">${safeText}</div>
                ${actions}
            </div>
        </div>`);

    scrollChat();
    return id;
}

function appendTyping() {
    const el = document.getElementById('chat-messages');
    const id = 'typing-' + Date.now();
    el.insertAdjacentHTML('beforeend', `
        <div class="message bot" id="${id}">
            <div class="message-avatar">汉</div>
            <div class="message-content">
                <div class="chat-typing">
                    <div class="typing-dot"></div>
                    <div class="typing-dot"></div>
                    <div class="typing-dot"></div>
                </div>
            </div>
        </div>`);
    scrollChat();
    return id;
}

function removeTyping(id) {
    document.getElementById(id) ? .remove();
}

function scrollChat() {
    const el = document.getElementById('chat-messages');
    if (el) el.scrollTop = el.scrollHeight;
}

window._copyMsg = function(text) {
    navigator.clipboard.writeText(text).then(() => showToast('Đã sao chép!', 'success'));
};

window._speakMsg = function(btn, text) {
    // Extract Chinese characters from text
    const zhMatch = text.match(/[\u4e00-\u9fff\uff00-\uffef，。！？、；：""''【】（）《》]+/g);
    const zhText = zhMatch ? zhMatch.join('') : text;
    speakText(zhText);
    btn.textContent = '⏹ Dừng';
    btn.onclick = function() {
        stopSpeech();
        btn.textContent = '🔊 Nghe';
        btn.onclick = function() { window._speakMsg(btn, text); };
    };
};

function esc(s) { return (s || '').replace(/'/g, "\\'").replace(/\n/g, ' '); }