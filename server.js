const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const pty = require('node-pty');
const os = require('os');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = 3000;
const SESSIONS_DIR = path.join(__dirname, 'sessions');

// Ensure sessions directory exists
if (!fs.existsSync(SESSIONS_DIR)) {
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
}

app.use(express.static(path.join(__dirname, 'public')));

// API: list session log files
app.get('/api/sessions', (req, res) => {
  fs.readdir(SESSIONS_DIR, (err, files) => {
    if (err) return res.json([]);
    const sessions = files
      .filter(f => f.endsWith('.log'))
      .map(f => {
        const filePath = path.join(SESSIONS_DIR, f);
        const stat = fs.statSync(filePath);
        return {
          id: f.replace('.log', ''),
          name: f.replace('.log', ''),
          size: stat.size,
          createdAt: stat.birthtime,
          modifiedAt: stat.mtime
        };
      })
      .sort((a, b) => b.modifiedAt - a.modifiedAt);
    res.json(sessions);
  });
});

// API: get session log content
app.get('/api/sessions/:id', (req, res) => {
  const filePath = path.join(SESSIONS_DIR, `${req.params.id}.log`);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Not found' });
  res.sendFile(filePath);
});

// API: delete session log
app.delete('/api/sessions/:id', (req, res) => {
  const filePath = path.join(SESSIONS_DIR, `${req.params.id}.log`);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Not found' });
  fs.unlinkSync(filePath);
  res.json({ ok: true });
});

io.on('connection', (socket) => {
  console.log(`[connect] ${socket.id}`);

  const sessionId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const logPath = path.join(SESSIONS_DIR, `${sessionId}.log`);
  const logStream = fs.createWriteStream(logPath);

  socket.emit('session-id', sessionId);

  const shell = os.platform() === 'win32' ? 'cmd.exe' : '/bin/bash';
  const shellArgs = os.platform() === 'win32' ? [] : [];

  // Sanitize env: remove VS Code terminal env vars that inject shell integration scripts
  const env = Object.assign({}, process.env);
  delete env.VSCODE_INJECTION;
  delete env.TERM_PROGRAM;
  delete env.TERM_PROGRAM_VERSION;
  env.TERM = 'xterm-256color';

  const ptyProcess = pty.spawn(shell, shellArgs, {
    name: 'xterm-256color',
    cols: 100,
    rows: 35,
    cwd: env.HOME || env.USERPROFILE || process.cwd(),
    env: env
  });

  console.log(`[pty] session=${sessionId} pid=${ptyProcess.pid}`);

  // Send "claude" command to start Claude Code
  ptyProcess.write('claude\r');

  // PTY output → browser + log file
  ptyProcess.onData((data) => {
    socket.emit('pty-output', data);
    logStream.write(data);
  });

  // PTY exit
  ptyProcess.onExit(({ exitCode, signal }) => {
    console.log(`[pty] session=${sessionId} exited code=${exitCode} signal=${signal}`);
    socket.emit('pty-exit', { exitCode, signal });
    logStream.end();
    // Kill the socket to clean up frontend state
    socket.disconnect(true);
  });

  // Browser input → PTY
  socket.on('pty-input', (data) => {
    ptyProcess.write(data);
  });

  // Browser resize → PTY resize
  socket.on('pty-resize', ({ cols, rows }) => {
    try {
      ptyProcess.resize(cols, rows);
    } catch (e) {
      // ignore resize errors on dead PTY
    }
  });

  // Browser disconnect → kill PTY
  socket.on('disconnect', () => {
    console.log(`[disconnect] ${socket.id}`);
    try {
      ptyProcess.kill();
    } catch (e) {
      // already dead
    }
    logStream.end();
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Claude Code GUI running at http://localhost:${PORT}`);
});
