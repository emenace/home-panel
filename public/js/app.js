import { connectStream, fetchSnapshot, logout } from './api.js';
import { renderDashboard } from './render.js';

const phoneMedia = window.matchMedia('(max-width: 639px)');

const state = {
  connectionState: 'connecting',
  paused: false,
  isPhoneViewport: phoneMedia.matches,
  expandedCards: new Set(),
  host: null,
  latest: null,
  history: []
};

const themeToggle = document.getElementById('theme-toggle');
const pauseToggle = document.getElementById('pause-toggle');
const signoutBtn = document.getElementById('signout-btn');
const retryBtn = document.getElementById('retry-btn');

function syncThemeButton() {
  const isDark = document.documentElement.dataset.theme === 'dark';
  themeToggle.textContent = isDark ? 'Light mode' : 'Dark mode';
  themeToggle.setAttribute('aria-pressed', String(isDark));
}

function redirectToExpiredLogin() {
  window.location.assign('/login?expired=1');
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

pauseToggle.addEventListener('click', async () => {
  state.paused = !state.paused;
  renderDashboard(state);

  // Sync missed history immediately when resuming live updates.
  if (!state.paused) {
    try {
      const snap = await fetchSnapshot();
      state.host = snap.host;
      state.latest = snap.latest;
      state.history = snap.history;
      renderDashboard(state);
    } catch (err) {
      if (err?.status === 401) redirectToExpiredLogin();
    }
  }
});

signoutBtn.addEventListener('click', async () => {
  signoutBtn.disabled = true;
  try {
    await logout();
  } finally {
    window.location.assign('/login');
  }
});

const stream = connectStream({
  onStateChange(nextState) {
    state.connectionState = nextState;
    renderDashboard(state);
  },
  onInit(payload) {
    state.host = payload.host;
    if (!state.paused) {
      state.latest = payload.latest;
      state.history = payload.history || [];
    }
    renderDashboard(state);
  },
  onSample(payload) {
    if (state.paused) return;
    state.latest = payload.latest;
    if (payload.point) {
      state.history.push(payload.point);
      if (state.history.length > 300) state.history.shift();
    }
    renderDashboard(state);
  },
  onUnauthorized: redirectToExpiredLogin
});

retryBtn.addEventListener('click', () => {
  stream.reconnect();
});

function toggleCardGraph(cardId) {
  if (!cardId) return;
  if (state.expandedCards.has(cardId)) {
    state.expandedCards.delete(cardId);
  } else {
    state.expandedCards.add(cardId);
  }
  renderDashboard(state);
}

for (const btn of document.querySelectorAll('.graph-toggle')) {
  btn.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleCardGraph(btn.dataset.graphCard);
  });
}

for (const card of document.querySelectorAll('.card[data-card]')) {
  card.addEventListener('click', (event) => {
    if (!state.isPhoneViewport || card.dataset.expandable !== 'true') return;
    // Keep chart touch scrubbing, interactive controls, and text selection usable inside cards.
    if (event.target.closest('.graph-panel, button, a, input')) return;
    if (window.getSelection?.().toString()) return;
    toggleCardGraph(card.dataset.card);
  });
}

phoneMedia.addEventListener('change', (event) => {
  state.isPhoneViewport = event.matches;
  renderDashboard(state);
});

window.addEventListener('beforeunload', () => {
  stream.close();
});

syncThemeButton();
renderDashboard(state);
