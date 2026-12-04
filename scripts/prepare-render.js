const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');

// 1. Ensure runtime directories exist
['data', 'uploads', 'outputs', 'temp', 'assets/fonts'].forEach((rel) => {
  const dir = path.join(root, rel);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// 2. Verify bundled Thai fonts
const fontDir = path.join(root, 'assets', 'fonts');
const fonts = fs.readdirSync(fontDir).filter((f) => f.endsWith('.ttf'));
console.log('[Build] Bundled Thai fonts:', fonts.join(', ') || 'NONE');

// 3. Ensure ffmpeg-static binary exists (trigger install.js if skipped by npm)
const ffmpegPath = require('ffmpeg-static');
if (!ffmpegPath || !fs.existsSync(ffmpegPath)) {
  console.log('[Build] ffmpeg-static binary missing, running install script...');
  const installScript = path.join(root, 'node_modules', 'ffmpeg-static', 'install.js');
  if (fs.existsSync(installScript)) {
    execFileSync(process.execPath, [installScript], { stdio: 'inherit' });
  }
}

const ffprobePath = require('ffprobe-static').path;
console.log('[Build] ffmpeg:', ffmpegPath, fs.existsSync(ffmpegPath));
console.log('[Build] ffprobe:', ffprobePath, fs.existsSync(ffprobePath));
console.log('[Build] Creator AI Studio 6-in-1 build check complete!');
