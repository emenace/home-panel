const form = document.getElementById('login-form');
const usernameInput = document.getElementById('username');
const passwordInput = document.getElementById('password');
const submitBtn = document.getElementById('login-submit');
const errorBanner = document.getElementById('login-error');
const expiredNotice = document.getElementById('session-notice');
const themeToggle = document.getElementById('theme-toggle');

function syncThemeButton() {
  const isDark = document.documentElement.dataset.theme === 'dark';
  themeToggle.textContent = isDark ? 'Light mode' : 'Dark mode';
  themeToggle.setAttribute('aria-pressed', String(isDark));
}

themeToggle.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('hp_theme', next);
  } catch {
    // Ignore storage restriction errors.
  }
  syncThemeButton();
});

syncThemeButton();

if (new URLSearchParams(window.location.search).get('expired') === '1') {
  expiredNotice.hidden = false;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorBanner.hidden = true;
  errorBanner.textContent = '';

  const username = usernameInput.value.trim();
  const password = passwordInput.value;

  if (!username || !password) {
    errorBanner.textContent = 'Enter both username and password.';
    errorBanner.hidden = false;
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Signing in...';

  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    if (res.ok) {
      window.location.assign('/');
      return;
    }

    let message = 'Sign in failed. Check your credentials and try again.';
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // Keep generic error message on non-JSON response.
    }

    errorBanner.textContent = message;
    errorBanner.hidden = false;
  } catch {
    errorBanner.textContent = 'Could not reach the home-panel server. Check that the service is running.';
    errorBanner.hidden = false;
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Sign in';
  }
});
