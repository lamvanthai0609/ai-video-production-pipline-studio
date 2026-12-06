# AI Video Production Pipeline Studio

Local desktop-oriented end-to-end AI video creation workflow built with **Electron**, **React + Vite**, **Node.js + Express**, and a **Python FastAPI TTS** microservice.

## Project Structure

```text
.
├── electron/          # Electron main process (main.cjs) & desktop packaging
├── client/            # Frontend (React 18, TypeScript, Vite, Tailwind CSS, Jotai, TanStack Query)
├── services/
│   ├── main/          # Main backend API (Node.js, Express, TypeScript, Mongoose, @google/genai, Sharp)
│   └── tts/           # TTS & SRT microservice (Python FastAPI, VieNeu-TTS v3 Turbo & Coqui TTS)
├── bin/               # Optional local binaries (ffmpeg.exe, ffprobe.exe, qjs.exe)
├── package.json       # Root workspace scripts & electron-builder config
└── .env               # Local environment variables (ignored by git)
```

For service-specific details, see:
- [TTS & SRT Microservice](services/tts/README.md)
- [Local Binaries Directory](bin/README.md)

## Prerequisites

- **Node.js** (v18+ / v22 recommended) & **npm**
- **MongoDB** (local or remote instance)
- **FFmpeg & FFprobe** (either placed in `bin/` or available in your system `PATH`)
- **Python 3** (optional/for local TTS microservice in `services/tts/`)

## Installation

Install dependencies for root, `client`, and `services/main`:

```bash
npm run install:all
```

## Environment Variables

Create a `.env` file at the project root with the following keys:

```env
PORT=
CLIENT_URL=
MONGODB_URI=
GEMINI_API_KEY=
DEFAULT_GEMINI_MODEL=
DEFAULT_PROJECTS_ROOT_DIR=
```

## Available Scripts

Run from the project root:

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start `services/main` and `client` concurrently in development mode |
| `npm run electron:start` | Launch the Electron desktop app |
| `npm run build` | Build both `services/main` and `client` for production |
| `npm run start` | Run built `services/main` and preview `client` concurrently |
| `npm run electron:build` | Build and package Windows installers (NSIS & portable) into `release/` |
