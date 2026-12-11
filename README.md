# 🎵 Phynex Lyric Studio

> **AI-Powered Synchronized Lyric Video Creator**  
> Turn your MP3 songs and LRC lyrics into stunning, frame-accurate Full HD 1080p MP4 videos.  
> Native typography shaping for **தமிழ் (Tamil)**, **Sanskrit / Devanagari**, and **English**.

---

## 🌟 Key Features

- **Frame-Accurate Synchronization**: Reads standard `[MM:SS.xx]` and `[MM:SS]` timestamps and supports multi-timestamp repeated lines.
- **High-Speed Slide Pipeline**: Renders unique lyric slides with Pillow and encodes directly using FFmpeg's concat demuxer at 50x–100x realtime speed.
- **Native Tamil Unicode Typography**: Bundled with Google's `Noto Sans Tamil` and `Noto Sans` with Windows `Nirmala UI` fallback for flawless conjuncts and vowel glyphs.
- **Video Customization**:
  - **Resolution**: 1920 × 1080 Full HD (16:9) & 1280 × 720 HD
  - **Framerate**: 30 FPS & 60 FPS
  - **Background**: Solid colors, 4 curated gradient themes, or custom uploaded image with dimming control
  - **Typography**: Font family, font size, active-line highlight color, glow pill background, drop shadow, alignment, vertical positioning, and visible lines (1, 2, 3, or 5 lines).
- **Persistent Storage**: Project metadata, uploaded files, and style presets survive server restarts and reloads in `uploads/projects.json`.
- **Integrated Lyrics Editor**: Inline lyrics and timestamp editing, sorting, validation, and `.lrc` download.
- **In-Browser Preview & Playback**: Real-time audio sync preview in editor and direct MP4 playback on the export screen.

---

## 📋 Prerequisites

1. **Python 3.10+** (Python 3.13 or 3.14 recommended)
2. **Node.js 18+** & npm
3. **FFmpeg & FFprobe** (version 5.0+ or 7.x/8.x/9.x)

---

## 🚀 Windows FFmpeg Installation

If FFmpeg is not already detected on your Windows machine, install the official Gyan Essentials build via Windows Package Manager (**winget**):

```powershell
winget install Gyan.FFmpeg.Essentials
```

*Note: Once installed, restart your terminal or PowerShell window so the new `PATH` environment variable takes effect.*

Alternatively, you can manually set the binary paths in your environment:
```powershell
$env:FFMPEG_PATH  = "C:\ffmpeg\bin\ffmpeg.exe"
$env:FFPROBE_PATH = "C:\ffmpeg\bin\ffprobe.exe"
```

The application automatically checks standard Windows install paths including:
- `%LOCALAPPDATA%\Microsoft\WinGet\Links\ffmpeg.exe`
- `%LOCALAPPDATA%\Microsoft\WinGet\Packages\...\ffmpeg.exe`
- `C:\ffmpeg\bin\ffmpeg.exe`
- `C:\Program Files\ffmpeg\bin\ffmpeg.exe`

---

## ⚡ Quick Start (Manual)

### 1. Backend (FastAPI + Uvicorn)

Open a terminal in `backend`:
```powershell
cd "F:\This PC\Volume E\Projects\Android Apps\mp3+lrc\backend"

# Install Python requirements
py -m pip install -r requirements.txt

# Start backend server
py -m uvicorn app.main:app --port 8000 --reload
```
Backend API will be live at: **`http://localhost:8000`**  
Interactive Swagger API docs: **`http://localhost:8000/docs`**  
Health Check endpoint: **`http://localhost:8000/api/health`**

### 2. Frontend (Vite + React + Tailwind)

Open a second terminal in `frontend`:
```powershell
cd "F:\This PC\Volume E\Projects\Android Apps\mp3+lrc\frontend"

# Install Node dependencies (first time only)
npm install

# Start Vite dev server
npm run dev
```
Frontend web application will be live at: **`http://localhost:5173`**

---

## 🖱️ One-Click Windows Startup Scripts

We provide convenient launcher scripts in the project root:

- **`start-studio.bat`**: Double-click to launch both Backend and Frontend in separate windows and open the browser.
- **`start-studio.ps1`**: PowerShell equivalent with automated health check.

---

## 📖 Step-by-Step Workflow

1. **Open Dashboard**: Go to `http://localhost:5173`. Check that the System Health indicator displays green dots for **FFmpeg**, **FFprobe**, and **Pillow**.
2. **Create Project**: Click **New Project**.
3. **Upload Files**: Select or drag-and-drop your `.mp3` audio file and matching `.lrc` lyrics file. Click **Continue to Editor**.
4. **Interactive Preview**: Click Play to listen to the song and preview synchronized lyric animations. Scrub the timeline to jump to any timestamp.
5. **Edit Lyrics & Timestamps**: Switch to the **Lyrics** tab to tweak verses, add/delete lines, adjust timestamps, or sort lines chronologically. Save your edits to update the video and download corrected `.lrc` files.
6. **Customize Visuals**: Use the **Video Settings** panel on the right:
   - Pick background color, gradient, or upload a custom background photo.
   - Choose font (e.g. `Noto Sans Tamil`), font size, highlight color, and active line background pill.
   - Set output resolution (1080p / 720p) and frame rate (30 / 60 FPS).
7. **Export Video**: Click **Export Video**. Watch live progress stages:
   - *Generating lyric slides*
   - *Encoding video with FFmpeg*
   - *Verifying output streams*
8. **Preview & Download**:
   - Play the finished MP4 directly in the browser.
   - Click **Download MP4 Video** to save the file.
   - Click **Download LRC** to keep the synced lyrics.

---

## 🧪 Running Automated Tests

Run the backend unit and integration test suite:

```powershell
cd "F:\This PC\Volume E\Projects\Android Apps\mp3+lrc\backend"
py -m unittest tests/test_studio.py
```

Run the end-to-end real sample verification test:
```powershell
py test_e2e_render.py
```

---

## 🛠️ Troubleshooting

| Issue | Cause | Solution |
| :--- | :--- | :--- |
| **FFmpeg missing indicator** | FFmpeg not in PATH | Run `winget install Gyan.FFmpeg.Essentials` and restart your terminal. |
| **Port 8000 already in use** | A previous Python instance is running | Run in PowerShell: `Get-NetTCPConnection -LocalPort 8000 \| % { Stop-Process -Id $_.OwningProcess -Force }` |
| **Tamil glyphs showing as boxes** | Missing Tamil font | Noto Sans Tamil is bundled inside `backend/fonts`. Ensure `NotoSansTamil-Regular.ttf` is present. |
| **Upload rejects audio** | File is not an MP3 | Provide standard MP3 format audio files under 500 MB. |
| **Upload rejects lyrics** | File is not `.lrc` | Ensure the lyrics file has standard LRC timestamp tags like `[00:15.20]`. |

---

## 📄 License

Proprietary © 2026 Phynex Studio. All Rights Reserved.
