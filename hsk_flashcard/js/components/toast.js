// components/toast.js
let _timer = null;

export function showToast(msg, type = 'success') {
    const el   = document.getElementById('toast');
    const icon = document.getElementById('toast-icon');
    const txt  = document.getElementById('toast-msg');

    icon.textContent = type === 'success' ? '✓' : type === 'error' ? '✕' : 'ℹ';
    txt.textContent  = msg;
    el.className     = `toast ${type}`;
    el.style.display = 'flex';

    if (_timer) clearTimeout(_timer);
    _timer = setTimeout(() => { el.style.display = 'none'; }, 3000);
}
