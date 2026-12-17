const form = document.getElementById('login-form');
const errorBox = document.getElementById('login-error');
const submitBtn = document.getElementById('login-submit');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorBox.classList.add('hidden');
  errorBox.textContent = '';
  submitBtn.disabled = true;

  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      errorBox.textContent = data.error || 'Sign in failed';
      errorBox.classList.remove('hidden');
      return;
    }
    window.location.href = '/';
  } catch {
    errorBox.textContent = 'Unable to reach dashboard server';
    errorBox.classList.remove('hidden');
  } finally {
    submitBtn.disabled = false;
  }
});

