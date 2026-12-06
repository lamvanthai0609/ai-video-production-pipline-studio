# Local Binaries Directory

Place external executables in this directory if you want the studio to use portable local binaries:

- `ffmpeg.exe` - FFmpeg command line tool for video encoding and slideshow assembly
- `ffprobe.exe` - FFprobe multimedia stream analyzer
- `qjs.exe` - QuickJS binary (optional)

### Fallback Behavior:
If these binaries are not located in this `/bin` directory, the backend automatically falls back to your system `PATH` (e.g. Gyan.FFmpeg / Winget installation).
