// main.js — Entry point
import { initAuth, logout as authLogout, getCurrentUser } from './auth/auth.js';
import { initDashboard } from './dashboard/dashboard.js';
import { initFlashcard, setFlashcardMode, setLevel, flipCard, prevCard, nextCard, markCard } from './flashcard/flashcard.js';
import { initSearch } from './search/search.js';
import { initQuiz, setQuizMode, setQuizLevel, beginQuiz, restartQuiz } from './quiz/quiz.js';
import { initProgress } from './progress/progress.js';
import { initChatbot, sendChat, setChatMode } from './chatbot/chatbot.js';
import { initProfile, saveProfile, changePassword, handleAvatarChange } from './profile/profile.js';
import { initAdmin, openWordModal, closeWordModal, saveWord } from './admin/admin.js';
import { showToast } from './components/toast.js';
import { speakText } from './components/tts.js';
import { startStudySession, endStudySession } from './storage/storage.js';

/* ── Global API base ── */
window.API = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' ?
    'http://localhost:3000' :
    '';

/* ── Expose globals for inline onclick handlers ── */
window.navigate = navigate;
window.logout = logout;
window.setFlashcardMode = setFlashcardMode;
window.setLevel = setLevel;
window.flipCard = flipCard;
window.prevCard = prevCard;
window.nextCard = nextCard;
window.markCard = markCard;
window.setQuizMode = setQuizMode;
window.setQuizLevel = setQuizLevel;
window.beginQuiz = beginQuiz;
window.restartQuiz = restartQuiz;
window.sendChat = sendChat;
window.setChatMode = setChatMode;
window.saveProfile = saveProfile;
window.changePassword = changePassword;
window.handleAvatarChange = handleAvatarChange;
window.openWordModal = openWordModal;
window.closeWordModal = closeWordModal;
window.saveWord = saveWord;
window.showToast = showToast;
window.speakText = speakText;

/* ── Router ── */
let currentView = 'dashboard';

// Các view được tính là "đang học" để đo thời gian học
const STUDY_VIEWS = ['flashcard', 'quiz'];

export function navigate(view) {
    // Kết thúc session học của view trước đó (nếu có)
    if (STUDY_VIEWS.includes(currentView) && currentView !== view) {
        endStudySession();
    }

    // Close sidebar on mobile
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-overlay').classList.remove('open');

    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

    const el = document.getElementById('view-' + view);
    if (el) el.classList.add('active');

    const navEl = document.querySelector(`.nav-item[data-view="${view}"]`);
    if (navEl) navEl.classList.add('active');

    currentView = view;

    // Lazy-init views
    switch (view) {
        case 'dashboard':
            initDashboard();
            break;
        case 'flashcard':
            initFlashcard();
            break;
        case 'search':
            initSearch();
            break;
        case 'quiz':
            initQuiz();
            break;
        case 'progress':
            initProgress();
            break;
        case 'chatbot':
            initChatbot();
            break;
        case 'profile':
            initProfile();
            break;
        case 'admin':
            initAdmin();
            break;
    }

    // Bắt đầu session mới nếu view này là view "đang học"
    if (STUDY_VIEWS.includes(view)) {
        startStudySession();
    }
}

// Khi tab bị ẩn (chuyển tab khác, minimize) → tạm dừng tính giờ,
// khi quay lại → tính tiếp một phiên mới để không cộng nhầm thời gian rời tab.
document.addEventListener('visibilitychange', () => {
    if (!STUDY_VIEWS.includes(currentView)) return;
    if (document.hidden) {
        endStudySession();
    } else {
        startStudySession();
    }
});

// Khi đóng tab / rời trang → chốt phiên học đang chạy để không mất dữ liệu
window.addEventListener('beforeunload', () => {
    if (STUDY_VIEWS.includes(currentView)) endStudySession();
});

function logout() {
    authLogout();
    document.getElementById('app').style.display = 'none';
    document.getElementById('auth-screen').style.display = 'none';
    document.getElementById('landing-screen').style.display = 'block';
    window.scrollTo(0, 0);
}

/* ── Bootstrap ── */
async function boot() {
    // Auth init - passes callbacks
    await initAuth({
        onLogin: (user) => {
            document.getElementById('landing-screen').style.display = 'none';
            document.getElementById('auth-screen').style.display = 'none';
            document.getElementById('app').style.cssText = 'display:flex !important; flex-direction:row;';

            // Update sidebar user info
            document.getElementById('user-display-name').textContent = user.name || user.username;
            document.getElementById('user-display-role').textContent = user.role === 'admin' ? 'Quản trị viên' : 'Học viên';
            document.getElementById('welcome-name').textContent = user.name || user.username;

            // Avatar
            const avatarEl = document.getElementById('user-avatar');
            if (user.avatar) {
                avatarEl.innerHTML = `<img src="${user.avatar}" alt="avatar">`;
            } else {
                avatarEl.textContent = (user.name || user.username || 'U')[0].toUpperCase();
            }

            // Admin nav
            if (user.role === 'admin') {
                document.getElementById('admin-nav').style.display = 'block';
            }

            navigate('dashboard');
        }
    });

    window._authReady = true;
    if (window._pendingAuthTab) {
        window._switchAuthTabImpl(window._pendingAuthTab);
    }
}

boot();