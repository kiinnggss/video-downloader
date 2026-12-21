# Crystal Video Downloader

Mobile-first video extraction and private media management PWA built with FastAPI, React 19, `yt-dlp`, Server-Sent Events live telemetry, HTTP 206 byte-range streaming, and a device-isolated PIN vault with IndexedDB caching.

## Live app

- Live URL: https://kiinnggss.prod.page/
- Short link: https://is.gd/6zRQY4
- Health endpoint: https://kiinnggss.prod.page/healthz

## Stack

- Backend: FastAPI, Python 3.12, `yt-dlp`, SQLite, SSE progress streaming, HTTP 206 range playback
- Frontend: React 19, Vite, Tailwind CSS, PWA manifest and service worker, IndexedDB local vault
- Container: Docker multi-stage build (`Dockerfile`), published to `ghcr.io/kiinnggss/video-downloader`
