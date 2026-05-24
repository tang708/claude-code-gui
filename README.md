# Claude Code GUI

Claude Code CLI 的浏览器端可视化终端包装器。不改变 CLI 本身，只是在浏览器里提供一个更友好的终端体验。

## 技术栈

- **后端**: Node.js + Express + node-pty（伪终端）
- **前端**: xterm.js（终端模拟器）+ Socket.io（实时通信）
- **通信**: WebSocket 双向流式传输

## 工作原理

```
浏览器 ←→ WebSocket ←→ node-pty ←→ Claude Code CLI 进程
```

xterm.js 在浏览器中渲染完整的终端界面，你的键盘输入直接透传给 Claude Code，就像在本地终端里一样。额外提供会话列表、历史回放功能。

## 快速开始

```bash
npm install
npm start
# 或双击 start.bat
```

访问 `http://localhost:3000`

## 项目结构

```
├── server.js          # Express + Socket.io + PTY 管理
├── public/
│   ├── index.html     # 主页面
│   ├── style.css      # 暗色主题
│   └── app.js         # xterm.js + Socket.io 前端
└── sessions/          # 会话日志
```
