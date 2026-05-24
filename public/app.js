/* ── State ── */
let currentSessionId = null;
let active = false;       // true when live PTY session is connected
let historyMode = false;  // true when viewing a past session log

/* ── DOM refs ── */
const sessionList = document.getElementById('session-list');
const sessionName = document.getElementById('session-name');
const sessionStatus = document.getElementById('session-status');
const connStatus = document.getElementById('conn-status');
const btnNew = document.getElementById('btn-new-session');
const termContainer = document.getElementById('terminal-container');

/* ── xterm.js init ── */
const term = new Terminal({
  cursorBlink: true,
  cursorStyle: 'bar',
  fontFamily: '"Cascadia Code", "JetBrains Mono", "Fira Code", Consolas, "Microsoft YaHei", monospace',
  fontSize: 14,
  lineHeight: 1.4,
  theme: {
    background: '#0d0d0d',
    foreground: '#c1c2c5',
    cursor: '#d4a574',
    selectionBackground: '#3b4a5e',
    black: '#1a1b1e',
    red: '#ff6b6b',
    green: '#69db7c',
    yellow: '#fcc419',
    blue: '#74c0fc',
    magenta: '#da77f2',
    cyan: '#63e6be',
    white: '#c1c2c5',
    brightBlack: '#5c5f66',
    brightRed: '#ff8787',
    brightGreen: '#8ce99a',
    brightYellow: '#ffd43b',
    brightBlue: '#91caff',
    brightMagenta: '#e599f7',
    brightCyan: '#7df3cc',
    brightWhite: '#e9ecef'
  },
  allowProposedApi: true,
  allowTransparency: false,
  scrollback: 10000
});

const fitAddon = new FitAddon.FitAddon();
const webLinksAddon = new WebLinksAddon.WebLinksAddon();

term.loadAddon(fitAddon);
term.loadAddon(webLinksAddon);

term.open(termContainer);
fitAddon.fit();

/* ── Socket.io ── */
const socket = io();

socket.on('connect', () => {
  connStatus.textContent = '● Connected';
  connStatus.className = 'connected';
});

socket.on('disconnect', () => {
  connStatus.textContent = '● Disconnected';
  connStatus.className = 'disconnected';
  active = false;
  sessionStatus.textContent = 'disconnected';
});

socket.on('session-id', (id) => {
  currentSessionId = id;
  active = true;
  historyMode = false;
  sessionName.textContent = 'Session · ' + new Date().toLocaleString();
  sessionStatus.innerHTML = '<span class="loading"></span> Claude Code running';
  loadSessionList();
});

socket.on('pty-output', (data) => {
  if (!historyMode) {
    term.write(data);
  }
});

socket.on('pty-exit', ({ exitCode }) => {
  active = false;
  sessionStatus.textContent = exitCode === 0 ? 'session ended' : 'exited (code ' + exitCode + ')';
  loadSessionList();
});

/* ── Terminal → PTY ── */
term.onData((data) => {
  if (!active || historyMode) return;
  socket.emit('pty-input', data);
});

/* ── Resize ── */
function handleResize() {
  try {
    fitAddon.fit();
    socket.emit('pty-resize', { cols: term.cols, rows: term.rows });
  } catch (e) {
    // ignore
  }
}

window.addEventListener('resize', handleResize);

if (window.ResizeObserver) {
  new ResizeObserver(() => {
    handleResize();
  }).observe(termContainer);
}

/* ── Session List ── */
async function loadSessionList() {
  try {
    const res = await fetch('/api/sessions');
    const sessions = await res.json();
    renderSessionList(sessions);
  } catch (e) {
    sessionList.innerHTML = '<div class="empty-state">Failed to load sessions</div>';
  }
}

function renderSessionList(sessions) {
  if (sessions.length === 0) {
    sessionList.innerHTML = '<div class="empty-state">No sessions yet.<br>Open a new tab to start one.</div>';
    return;
  }

  sessionList.innerHTML = sessions.map(function(s) {
    const date = new Date(s.createdAt);
    const timeStr = date.toLocaleString();
    const isActive = s.id === currentSessionId && active;
    const cls = isActive ? 'session-item active' : 'session-item';
    return '<div class="' + cls + '" data-id="' + s.id + '">' +
      '<div class="info">' +
        '<div class="title">' + escapeHtml(s.id) + '</div>' +
        '<div class="meta">' + timeStr + ' · ' + formatSize(s.size) + '</div>' +
      '</div>' +
      '<button class="btn-delete" data-id="' + s.id + '" title="Delete">×</button>' +
    '</div>';
  }).join('');

  // Click: view session
  sessionList.querySelectorAll('.session-item').forEach(function(el) {
    el.addEventListener('click', function(e) {
      if (e.target.classList.contains('btn-delete')) return;
      const id = el.dataset.id;
      if (id === currentSessionId && active) return;
      viewSessionLog(id);
    });
  });

  // Delete button
  sessionList.querySelectorAll('.btn-delete').forEach(function(btn) {
    btn.addEventListener('click', async function(e) {
      e.stopPropagation();
      const id = btn.dataset.id;
      await fetch('/api/sessions/' + id, { method: 'DELETE' });
      if (id === currentSessionId) {
        currentSessionId = null;
      }
      loadSessionList();
    });
  });
}

async function viewSessionLog(id) {
  historyMode = true;
  sessionName.textContent = 'Session · ' + id + ' (history)';
  sessionStatus.textContent = 'read-only replay';

  try {
    const res = await fetch('/api/sessions/' + id);
    const text = await res.text();
    term.reset();
    term.write(text);
  } catch (e) {
    term.write('\r\n\x1b[31mFailed to load session log\x1b[0m\r\n');
  }

  document.querySelectorAll('.session-item').forEach(function(el) {
    el.classList.toggle('active', el.dataset.id === id);
  });
}

/* ── New Session ── */
btnNew.addEventListener('click', function() {
  location.reload();
});

/* ── Helpers ── */
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

/* ── Init ── */
loadSessionList();
