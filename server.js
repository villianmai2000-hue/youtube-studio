require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const {
  UPLOADS_DIR,
  OUTPUTS_DIR,
  getSettings,
  updateSettings
} = require('./src/services/storage');
const contentRoutes = require('./src/routes/contentRoutes');
const mediaRoutes = require('./src/routes/mediaRoutes');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Optional password lock when STUDIO_PASSWORD env var is configured on Render/Server
app.use((req, res, next) => {
  const requiredPass = (process.env.STUDIO_PASSWORD || '').trim();
  if (!requiredPass || req.path === '/api/health') return next();
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Basic ')) {
    const decoded = Buffer.from(auth.slice(6), 'base64').toString('utf8');
    const pass = decoded.includes(':') ? decoded.slice(decoded.indexOf(':') + 1) : decoded;
    if (pass === requiredPass) return next();
  }
  res.setHeader('WWW-Authenticate', 'Basic realm="Creator AI Studio 6-in-1"');
  return res.status(401).send('กรุณากรอกรหัสผ่านเพื่อเข้าใช้งาน Creator AI Studio');
});

// Static frontend assets
app.use(express.static(path.join(__dirname, 'public')));

// Range-capable streaming for videos & audio in /outputs and /uploads
function serveMediaFile(baseDir) {
  return (req, res) => {
    const safeName = path.basename(req.params.filename);
    const filePath = path.join(baseDir, safeName);
    if (!fs.existsSync(filePath)) {
      return res.status(404).send('File not found');
    }

    const ext = path.extname(safeName).toLowerCase();
    const mimeMap = {
      '.mp4': 'video/mp4',
      '.webm': 'video/webm',
      '.mov': 'video/quicktime',
      '.mp3': 'audio/mpeg',
      '.wav': 'audio/wav',
      '.m4a': 'audio/mp4',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.srt': 'text/plain; charset=utf-8'
    };
    const contentType = mimeMap[ext] || 'application/octet-stream';
    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    if (range && (contentType.startsWith('video/') || contentType.startsWith('audio/'))) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunksize = end - start + 1;
      const stream = fs.createReadStream(filePath, { start, end });
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunksize,
        'Content-Type': contentType
      });
      stream.pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes'
      });
      fs.createReadStream(filePath).pipe(res);
    }
  };
}

app.get('/outputs/:filename', serveMediaFile(OUTPUTS_DIR));
app.get('/uploads/:filename', serveMediaFile(UPLOADS_DIR));

// Health & System Status
app.get('/api/health', (req, res) => {
  const s = getSettings();
  res.json({
    ok: true,
    hasClaudeKey: Boolean((s.claudeApiKey || process.env.ANTHROPIC_API_KEY || '').trim()),
    hasGeminiKey: Boolean((s.geminiApiKey || process.env.GEMINI_API_KEY || '').trim()),
    hasGroqKey: Boolean((s.groqApiKey || process.env.GROQ_API_KEY || '').trim()),
    hasOpenaiKey: Boolean((s.openaiApiKey || process.env.OPENAI_API_KEY || '').trim()),
    preferredProvider: s.preferredProvider
  });
});

// Global Settings API
app.get('/api/settings', (req, res) => {
  res.json(getSettings());
});

app.post('/api/settings', (req, res) => {
  const updated = updateSettings(req.body || {});
  res.json({ success: true, settings: updated });
});

// Outputs Library
app.get('/api/outputs', (req, res) => {
  try {
    const files = fs
      .readdirSync(OUTPUTS_DIR)
      .filter((f) => /\.(mp4|mp3|wav|srt)$/i.test(f))
      .map((filename) => {
        const st = fs.statSync(path.join(OUTPUTS_DIR, filename));
        return {
          filename,
          url: `/outputs/${filename}`,
          type: filename.endsWith('.mp4') ? 'video' : filename.endsWith('.srt') ? 'subtitle' : 'audio',
          size: st.size,
          createdAt: st.mtime
        };
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json(files);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/outputs/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const target = path.join(OUTPUTS_DIR, safeName);
  if (fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
  res.json({ success: true });
});

// Mount 6-Module APIs
app.use('/api', contentRoutes);
app.use('/api', mediaRoutes);

// Redirect legacy URLs (e.g. /project/proj-...) and serve Studio UI cleanly
app.get('/project/*', (req, res) => {
  res.redirect('/');
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log('================================================================');
  console.log('🎬 Creator AI Studio 6-in-1 is LIVE!');
  console.log(`🌐 Open Web UI: http://localhost:${PORT} (listening on ${HOST})`);
  console.log('📁 Categories: 1.ทหาร | 2.หนัง3D | 3.ขายของ | 4.วิเคราะห์/ตัดต่อ | 5.แปล/ซับ | 6.Claude Auto');
  console.log('================================================================');
});
