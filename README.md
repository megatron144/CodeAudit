# CodeAudit

> **Stateless, real-time repository security scanning & repo-aware conversational code review platform.**

[![Vite](https://img.shields.io/badge/Vite-5.4-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![React](https://img.shields.io/badge/React-18.3-61DAFB?logo=react&logoColor=black)](https://reactjs.org/)
[![Node.js](https://img.shields.io/badge/Node.js-18+-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.21-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Atlas%20%2F%20In--Memory-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Redis](https://img.shields.io/badge/Redis-ioredis-DC382D?logo=redis&logoColor=white)](https://redis.io/)
[![Google Gemini](https://img.shields.io/badge/Gemini-3.5%20%2F%203.6%20Flash-4285F4?logo=google&logoColor=white)](https://ai.google.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)

---

## 📌 Overview

**CodeAudit** turns any public GitHub repository into a stateless audit and code-intelligence workbench. Paste an `owner/repo`, GitHub URL, or username to inspect the repository with a streaming repo-aware AI assistant or trigger a full **Security Scan** powered by **Vanguard-CI** with automatic **Google Gemini** fallback.

No user accounts, passwords, or signup flows are required.

---

## ✨ Key Features

- **Instant GitHub Ingestion**:
  - Resolve any public repository (`owner/repo` or URL) or browse a user's repositories from the landing search bar.
  - Backend-proxied GitHub search/profile/repo endpoints with Redis caching and conditional ETags to preserve API rate limits.
- **One-Click Repository Security Scan**:
  - Launch a full-repository security scan directly from the repository header (**Run Security Scan**).
  - Evaluates CWE categories (`CWE-78`, `CWE-89`, `CWE-79`, `CWE-798`, `CWE-22`, `CWE-639`), lists findings by severity (`critical`, `warning`, `notice`) with file/line references and suggested patches, and supports applying or dismissing findings.
- **Vanguard-CI Integration + Gemini Fallback**:
  - Connects to an external [Vanguard-CI](https://github.com/megatron144/Vanguard-CI) security gatekeeper service (`VANGUARD_API_URL`) and automatically falls back to CodeAudit's built-in Gemini + static rule analyzer (`llmService`) if Vanguard-CI is unavailable or disabled.
- **Repo-Aware Streaming AI Assistant**:
  - Real-time responses streamed over WebSockets (`socket.io`) with multi-turn `fetchFileContent` tool inspection.
  - **`@` File Scoping**: Type `@filename` to scope questions to specific files in the repository.
  - **Interactive File Tree**: Browse repository structure visually and click files to reference them in chat.
  - **Multi-line Input**: Press `Shift+Enter` for a new line and `Enter` to send.
  - **Smart Model Routing**: Routes lookup questions to `gemini-3.5-flash-lite` and complex architecture/security queries to `gemini-3.6-flash` (with `gemini-4-hydrogen` / `gemini-3.5-flash` fallbacks, or override via `GEMINI_MODEL`).
- **Zero-Config Resilience**:
  - Automatically falls back to local MongoDB or an in-memory store (`withMemoryFallback`) when MongoDB Atlas is unreachable, and runs analyses directly in-process when Redis/BullMQ is unavailable.

---

## 🏗️ Architecture & Pipeline

```text
[01 Ingestion] ─────► [02 Queue / Direct] ─────► [03 Sandbox] ─────► [04 Security Engine] ─────► [05 Workbench]
 GitHub REST API       BullMQ + Redis             Micro-sandbox       Vanguard-CI API             Findings & CWEs
 Proxied + ETags       In-process fallback        stdout/logs         or Gemini + Rules           Streaming Chat
```

1. **Ingestion Layer**: Resolves repositories, file trees, commits, and diffs via GitHub's REST API with Redis caching.
2. **Job Dispatch**: Enqueues audits via BullMQ (`worker.js`), falling back to the in-process pipeline when Redis isn't ready.
3. **Micro-Sandbox**: Captures sandbox execution checks and logs.
4. **Security & AI Engine**: Submits full-repo or diff scans to **Vanguard-CI** (`vanguardService.js`), falling back to **Gemini + deterministic rules** (`llmService.js`).
5. **Interactive Client**: React + Vite UI renders the full-page repo chatbot, live pipeline stepper, CWE checklist, security findings with remediation patches, and docked audit assistant.

---

## 🛠️ Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite, Tailwind CSS, Socket.io Client, Axios, React Router v6 |
| **Backend** | Node.js, Express, Socket.io, BullMQ, ioredis, Mongoose, Axios, Dockerode |
| **Security & AI** | Vanguard-CI (`VANGUARD_API_URL`), Google Gemini (`gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.5-flash`, `gemini-4-hydrogen`) |
| **Database** | MongoDB Atlas (with automatic local MongoDB & in-memory fallback) |
| **Cache & Queue** | Redis / Render Key Value / Upstash |
| **Deployment** | Vercel (Frontend SPA) + Render (Backend Web Service & Redis) |

---

## 🚀 Quick Start (Local Development)

### Prerequisites
- Node.js (v18 or higher)
- Redis server (`brew install redis` or Docker)
- MongoDB (optional — uses `MONGODB_URI`, local MongoDB, or automatic in-memory fallback)
- Google Gemini API key ([Google AI Studio](https://aistudio.google.com/))

### 1. Clone the Repository
```bash
git clone https://github.com/megatron144/CodeAudit.git
cd CodeAudit
```

### 2. Configure Environment Variables

Create `server/.env` (see `.env.example`):
```env
PORT=5050
MONGODB_URI=your_mongodb_connection_string
GEMINI_API_KEY=your_gemini_api_key
# GEMINI_MODEL=gemini-3.6-flash
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
RUN_WORKER_IN_PROCESS=true
CLIENT_URL=http://localhost:5173
JWT_SECRET=your_jwt_secret_key
GITHUB_TOKEN=your_github_personal_access_token # Increases GitHub API limit to 5000/hr

# Vanguard-CI Security Gate Integration (optional)
VANGUARD_ENABLED=true
VANGUARD_API_URL=http://localhost:4000
VANGUARD_API_KEY=
```

### 3. Start Redis
```bash
# Using Homebrew
brew services start redis

# Or using Docker
docker run -d -p 6379:6379 redis:alpine
```

### 4. Start the Backend Server
```bash
cd server
npm install
npm run dev
```
*Backend runs at `http://localhost:5050`.*

### 5. Start the Frontend Client
In a new terminal window:
```bash
cd client
npm install
npm run dev
```
*Frontend runs at `http://localhost:5173`.*

---

## 🌐 Production Deployment

### Backend on [Render](https://render.com)
1. Create a **Web Service** pointing to your repository with **Root Directory** set to `server`.
2. Build Command: `npm install` | Start Command: `npm start`.
3. Create a **Key Value** instance (Redis) on Render and set its internal connection string as `REDIS_URL`.
4. Add environment variables:
   - `GEMINI_API_KEY`
   - `REDIS_URL`
   - `RUN_WORKER_IN_PROCESS=true`
   - `PORT=5050`
   - `CLIENT_URL=https://your-app.vercel.app`
   - `GITHUB_TOKEN` *(recommended to avoid the 60 req/hr unauthenticated GitHub limit)*
   - `MONGODB_URI` *(optional — omit if you want pure in-memory stateless operation)*
   - `VANGUARD_ENABLED` (`true` if pointing `VANGUARD_API_URL` to a hosted Vanguard-CI service, or `false` to use Gemini/static fallback directly)
   - `VANGUARD_API_URL` / `VANGUARD_API_KEY` *(if Vanguard-CI is deployed)*

### Frontend on [Vercel](https://vercel.com)
1. Import repository on Vercel.
2. Select Framework: **Vite**, Root Directory: **`client`**.
3. Add Environment Variable:
   - `VITE_API_URL`: `https://your-render-backend.onrender.com`
4. Deploy!

---

## 📂 Project Structure

```text
CodeAudit/
├── client/                     # Vite + React Frontend
│   ├── src/
│   │   ├── components/         # RepoChatbot, Header, FindingsSummary, SandboxTerminal, StatusStepper, Illustrations
│   │   ├── context/            # SocketContext (real-time WebSocket connection)
│   │   ├── pages/              # Landing, RepoDetail, AnalysisView, HowItWorksDetail
│   │   └── index.css           # Custom styling & typography tokens
│   ├── vercel.json             # SPA routing rewrite configuration
│   └── vite.config.js          # Vite configuration & dev proxy
│
├── server/                     # Node.js + Express Backend
│   ├── config/                 # MongoDB (with local fallback) & Redis/ioredis setup
│   ├── models/                 # Mongoose schemas wrapped with in-memory fallback
│   ├── queue/                  # BullMQ analysis queue and inline worker
│   ├── routes/                 # Express API routes (repos, analysis, history, settings)
│   ├── sandbox/                # Micro-sandbox execution runner
│   ├── services/               # githubService, vanguardService, llmService, chatService
│   ├── utils/                  # withMemoryFallback model proxy
│   └── server.js               # HTTP & WebSocket initialization
│
├── .env.example                # Sample environment variables
├── .gitignore                  # Git tracking exclusions
├── docker-compose.yml          # Containerized local environment
└── README.md                   # Project documentation
```

---

## 📄 License
This project is open-source and available under the [MIT License](LICENSE).
