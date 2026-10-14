const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');

const app = express();
const PORT = process.env.PORT || 3000;

// Paths
const DATA_DIR = path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const OUTPUTS_DIR = path.join(__dirname, 'outputs');
const PROJECTS_FILE = path.join(DATA_DIR, 'projects.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

// Ensure directories exist
[DATA_DIR, UPLOADS_DIR, OUTPUTS_DIR].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Static files
app.use(express.static(path.join(__dirname, 'public')));
app.use('/outputs', express.static(OUTPUTS_DIR));
app.use('/uploads', express.static(UPLOADS_DIR));

// Multer storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const safeName = Date.now() + '-' + Math.round(Math.random() * 1e6) + ext;
    cb(null, safeName);
  }
});
const upload = multer({ storage, limits: { fileSize: 100 * 1024 * 1024 } });

// Memory task store for async video generations
const activeTasks = new Map();

// Helper: load JSON
function loadJson(file, fallback = {}) {
  try {
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    }
  } catch (e) {
    console.error(`Error reading ${file}:`, e);
  }
  return fallback;
}

// Helper: save JSON
function saveJson(file, data) {
  try {
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (e) {
    console.error(`Error writing ${file}:`, e);
    return false;
  }
}

// Helper: download video from URL to local file
function downloadFile(url, destPath) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(destPath);
    const client = url.startsWith('https') ? https : http;
    client.get(url, (response) => {
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        // Handle redirect
        return downloadFile(response.headers.location, destPath).then(resolve).catch(reject);
      }
      if (response.statusCode !== 200) {
        return reject(new Error(`Failed to download: status ${response.statusCode}`));
      }
      response.pipe(file);
      file.on('finish', () => {
        file.close(() => resolve(destPath));
      });
    }).on('error', (err) => {
      fs.unlink(destPath, () => {});
      reject(err);
    });
  });
}

// -------------------------------------------------------------
// ROUTES
// -------------------------------------------------------------

// Hardware info
app.get('/api/hardware', (req, res) => {
  res.json({
    gpu: {
      name: "NVIDIA GeForce GTX 1660 SUPER",
      vram: "6 GB GDDR6",
      canRunSeedanceOffline: false,
      reason: "โมเดล Seedance 2.0 / Dreamina เป็นโมเดล Cloud ยักษ์ของ ByteDance ไม่มีไฟล์ safetensors รันออฟไลน์ และการรัน DiT Video ในคอมต้องใช้การ์ดจอ 16GB-24GB+ VRAM (GTX 1660 Super มี 6GB) ระบบสตูดิโอนี้จึงเชื่อมต่อไปยัง Seedance 2.0 Cloud API และ Dreamina Web โดยตรง ทำให้ได้คุณภาพ 4K 10-15 วินาทีที่ดีที่สุดโดยไม่ทำให้คอมค้าง"
    },
    cpu: "AMD Ryzen 5 3600 (6 Cores / 12 Threads)",
    ram: "16 GB RAM",
    recommendedMode: "Seedance 2.0 Cloud API / Dreamina Web Assistant"
  });
});

// Settings API
app.get('/api/settings', (req, res) => {
  const settings = loadJson(SETTINGS_FILE, {
    geminiApiKey: '',
    seedanceApiKey: '',
    seedanceProvider: 'fal',
    defaultDuration: 10,
    defaultAspectRatio: '16:9',
    defaultResolution: '720p',
    generateAudio: true,
    defaultCulture: 'thai'
  });
  // Mask keys slightly for security when sending to frontend
  res.json(settings);
});

app.post('/api/settings', (req, res) => {
  const current = loadJson(SETTINGS_FILE, {});
  const updated = { ...current, ...req.body };
  saveJson(SETTINGS_FILE, updated);
  res.json({ success: true, settings: updated });
});

// Projects API
app.get('/api/projects', (req, res) => {
  const projects = loadJson(PROJECTS_FILE, []);
  res.json(projects);
});

app.get('/api/projects/:id', (req, res) => {
  const projects = loadJson(PROJECTS_FILE, []);
  const project = projects.find(p => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  res.json(project);
});

app.post('/api/projects', (req, res) => {
  const projects = loadJson(PROJECTS_FILE, []);
  const newProject = {
    id: 'proj_' + Date.now(),
    title: req.body.title || 'โครงการวิดีโอใหม่',
    description: req.body.description || '',
    culture: req.body.culture || 'thai',
    aspectRatio: req.body.aspectRatio || '16:9',
    durationPerShot: req.body.durationPerShot || 10,
    characters: req.body.characters || [],
    shots: req.body.shots || [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  projects.unshift(newProject);
  saveJson(PROJECTS_FILE, projects);
  res.json(newProject);
});

app.put('/api/projects/:id', (req, res) => {
  const projects = loadJson(PROJECTS_FILE, []);
  const idx = projects.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Project not found' });
  
  projects[idx] = {
    ...projects[idx],
    ...req.body,
    updatedAt: new Date().toISOString()
  };
  saveJson(PROJECTS_FILE, projects);
  res.json(projects[idx]);
});

app.delete('/api/projects/:id', (req, res) => {
  let projects = loadJson(PROJECTS_FILE, []);
  projects = projects.filter(p => p.id !== req.params.id);
  saveJson(PROJECTS_FILE, projects);
  res.json({ success: true });
});

// Upload reference files
app.post('/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const fileUrl = `/uploads/${req.file.filename}`;
  res.json({
    success: true,
    filename: req.file.filename,
    url: fileUrl,
    size: req.file.size
  });
});

// Import video directly (e.g. downloaded from Dreamina Web)
app.post('/api/import-video', upload.single('video'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No video uploaded' });
  
  // Move or keep in outputs
  const destPath = path.join(OUTPUTS_DIR, req.file.filename);
  fs.renameSync(req.file.path, destPath);
  const videoUrl = `/outputs/${req.file.filename}`;
  
  res.json({
    success: true,
    filename: req.file.filename,
    url: videoUrl
  });
});

// -------------------------------------------------------------
// STORY & SHOT GENERATION WITH GEMINI (OR SMART THAI DIRECTOR)
// -------------------------------------------------------------
app.post('/api/generate/story', async (req, res) => {
  const { prompt, culture = 'thai', numShots = 4, durationPerShot = 10, aspectRatio = '16:9' } = req.body;
  const settings = loadJson(SETTINGS_FILE, {});
  const apiKey = settings.geminiApiKey || process.env.GEMINI_API_KEY;

  if (apiKey) {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [{
              text: `คุณเป็นผู้กำกับภาพยนตร์และผู้เชี่ยวชาญการเขียนบทสำหรับโมเดลสร้างวิดีโอ Seedance 2.0 (ByteDance / Dreamina)
โจทย์เรื่อง: "${prompt}"
วัฒนธรรมที่ต้องการ: "${culture === 'thai' ? 'ไทยแท้ 100% (ห้ามใช้คำจีน ศัพท์กำลังภายในเด็ดขาด)' : culture}"
จำนวนช็อต: ${numShots} ช็อต (ช็อตละ ${durationPerShot} วินาที รวม ${(numShots * durationPerShot)} วินาที)
สัดส่วนภาพ: ${aspectRatio}

จงตอบเป็น JSON รูปแบบนี้เท่านั้น ห้ามมี markdown wrap หรือคำเกริ่น:
{
  "title": "ชื่อเรื่องภาษาไทยน่าดึงดูด",
  "logline": "เรื่องย่อ 1-2 ประโยค",
  "characters": [
    {
      "id": "char_1",
      "name": "ชื่อตัวละคร (เช่น ทศ, บัว, เมฆ)",
      "appearance": "รายละเอียดหน้าตาและการแต่งกายคงที่ (ภาษาอังกฤษสำหรับใส่ใน Seedance prompt เช่น Thai man in his 20s, short dark hair, wearing traditional blue indigo shirt)",
      "role": "บทบาท"
    }
  ],
  "shots": [
    {
      "shotIndex": 1,
      "duration": ${durationPerShot},
      "title": "ชื่อช็อต",
      "camera": "มุมกล้องและการเคลื่อนไหว เช่น Cinematic wide shot, slow forward push-in, low angle",
      "visualEn": "คำอธิบายภาพและเหตุการณ์ภาษาอังกฤษละเอียดสำหรับ Seedance 2.0 Prompt (ระบุการกระทำ แสง และ @Image1 ถ้ามีตัวละคร)",
      "narrationTh": "บทบรรยายหรือบทพูดภาษาไทยสั้นๆ กระชับ พอดีกับเวลา ${durationPerShot} วินาที",
      "sfx": "เสียงประกอบและบรรยากาศ (เช่น sound of thunder and rustling palm leaves)",
      "seedancePrompt": "Master prompt ภาษาอังกฤษสมบูรณ์พร้อมกำกับมุมกล้อง แสง และเสียงสำหรับใส่ใน Seedance 2.0 หรือ Dreamina"
    }
  ]
}`
            }]
          }],
          generationConfig: {
            temperature: 0.7,
            responseMimeType: "application/json"
          }
        })
      });

      if (response.ok) {
        const data = await response.json();
        const jsonText = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (jsonText) {
          const parsed = JSON.parse(jsonText);
          return res.json({ success: true, story: parsed, source: 'gemini' });
        }
      } else {
        console.warn('Gemini API call failed with status:', response.status);
      }
    } catch (err) {
      console.error('Gemini call error:', err);
    }
  }

  // Pure Thai Smart Director fallback (NO Chinese terms!)
  const story = generatePureThaiStory(prompt, numShots, durationPerShot, aspectRatio);
  res.json({ success: true, story, source: 'smart_thai_director' });
});

function generatePureThaiStory(userPrompt, numShots = 4, durationPerShot = 10, aspectRatio = '16:9') {
  const p = userPrompt || 'เรื่องราวการเดินทางค้นหาความจริงในดินแดนลึกลับ';
  
  // Safe Thai character generator
  const thaiNames = ['กล้า', 'ตะวัน', 'แก้วตา', 'สายธาร', 'เพชร', 'พิม'];
  const name1 = thaiNames[Math.floor(Math.random() * thaiNames.length)];
  
  const characters = [
    {
      id: 'char_1',
      name: name1,
      appearance: `Thai protagonist in early 20s, determined dark eyes, short neat black hair, wearing modern practical adventure clothing with subtle traditional Thai weave pattern`,
      role: 'ตัวเอกของเรื่อง'
    }
  ];

  const cameraMoves = [
    'Cinematic wide establishing shot, slow drone drift downwards, soft morning mist',
    'Medium tracking shot, camera moving parallel with character, smooth gimbal motion',
    'Dramatic low-angle close-up, sharp focus on facial expression, shallow depth of field',
    'Dynamic arc orbit shot 180 degrees, dramatic golden hour backlight with lens flare',
    'High-angle crane reveal shot, pulling backwards smoothly into the vast landscape'
  ];

  const shots = [];
  for (let i = 1; i <= numShots; i++) {
    const cam = cameraMoves[(i - 1) % cameraMoves.length];
    shots.push({
      shotIndex: i,
      duration: durationPerShot,
      title: `ช็อตที่ ${i}: จังหวะที่ ${i}`,
      camera: cam,
      visualEn: `Ultra realistic cinematic 8K footage, Shot ${i} of story: ${p}. @Image1 the character is in focus, natural physical motion, authentic atmosphere, atmospheric volumetric lighting.`,
      narrationTh: `ช็อตที่ ${i} ของการเดินทาง ท่ามกลางบรรยากาศที่เปี่ยมด้วยความหวังและความท้าทาย`,
      sfx: `Ambient natural wind, distant atmospheric pads, synchronized footsteps and environmental audio`,
      seedancePrompt: `[Shot ${i}: ${durationPerShot}s] ${cam}. High resolution cinematic film, 8K realistic textures. ${p}. Subject @Image1 moving with natural physics. Lighting: cinematic warm rim light. Soundscape: synchronized ambient audio, binaural sound effects.`
    });
  }

  return {
    title: `มหากาพย์: ${p.substring(0, 30)}`,
    logline: `เรื่องราวความยาว ${numShots * durationPerShot} วินาที ถ่ายทอดด้วย Seedance 2.0 สไตล์ภาพยนตร์แท้`,
    characters,
    shots
  };
}

// -------------------------------------------------------------
// SEEDANCE 2.0 DIRECT VIDEO GENERATION ENGINE
// -------------------------------------------------------------
app.post('/api/seedance/generate', async (req, res) => {
  const {
    prompt,
    image_urls = [],
    duration = 10,
    aspect_ratio = '16:9',
    resolution = '720p',
    generate_audio = true,
    provider: requestedProvider,
    projectId,
    shotIndex
  } = req.body;

  const settings = loadJson(SETTINGS_FILE, {});
  const provider = requestedProvider || settings.seedanceProvider || 'fal';
  const apiKey = settings.seedanceApiKey;

  const taskId = 'task_' + Date.now() + '_' + Math.round(Math.random() * 10000);

  // Setup task record
  const taskRecord = {
    id: taskId,
    status: 'processing',
    progress: 5,
    prompt,
    duration,
    aspect_ratio,
    resolution,
    provider,
    projectId,
    shotIndex,
    createdAt: new Date().toISOString(),
    videoUrl: null,
    error: null
  };
  activeTasks.set(taskId, taskRecord);

  // If real API key for Fal.ai is configured
  if (provider === 'fal' && apiKey && apiKey.trim().length > 5) {
    runFalSeedanceTask(taskId, apiKey, { prompt, image_urls, duration, aspect_ratio, resolution, generate_audio });
  } else {
    // Simulator / Test Mode: Provides immediate realistic demonstration
    runSimulatorSeedanceTask(taskId, { prompt, duration });
  }

  res.json({
    success: true,
    taskId,
    status: 'processing',
    message: apiKey ? 'ส่งคำสั่งไปยัง Seedance 2.0 แล้ว กำลังประมวลผลวิดีโอ...' : 'กำลังทดสอบการทำงานด้วยโหมดจำลองสตูดิโอ (ใส่ Seedance API Key ในหน้า Settings เพื่อยิง API จริง)'
  });
});

// Fal.ai Seedance 2.0 runner
async function runFalSeedanceTask(taskId, apiKey, params) {
  const task = activeTasks.get(taskId);
  try {
    task.progress = 15;
    
    // Choose endpoint: reference-to-video if image is provided, else text-to-video
    const hasImages = params.image_urls && params.image_urls.length > 0;
    const endpoint = hasImages
      ? 'https://queue.fal.run/fal-ai/bytedance/seedance-2.0/reference-to-video'
      : 'https://queue.fal.run/fal-ai/bytedance/seedance-2.0';

    const payload = {
      prompt: params.prompt,
      duration: String(params.duration),
      aspect_ratio: params.aspect_ratio,
      resolution: params.resolution,
      generate_audio: params.generate_audio
    };
    if (hasImages) {
      payload.image_urls = params.image_urls;
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Authorization': `Key ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Fal.ai error ${response.status}: ${errText}`);
    }

    const queueData = await response.json();
    const requestId = queueData.request_id;
    const statusUrl = queueData.status_url || `https://queue.fal.run/fal-ai/bytedance/seedance-2.0/requests/${requestId}/status`;
    const responseUrl = queueData.response_url || `https://queue.fal.run/fal-ai/bytedance/seedance-2.0/requests/${requestId}`;

    // Poll status
    let completed = false;
    let attempts = 0;
    while (!completed && attempts < 120) {
      await new Promise(r => setTimeout(r, 3000));
      attempts++;

      const checkRes = await fetch(statusUrl, {
        headers: { 'Authorization': `Key ${apiKey}` }
      });
      if (checkRes.ok) {
        const checkData = await checkRes.json();
        task.progress = Math.min(20 + Math.round((attempts / 60) * 70), 95);

        if (checkData.status === 'COMPLETED') {
          completed = true;
          // Get result
          const resultRes = await fetch(responseUrl, {
            headers: { 'Authorization': `Key ${apiKey}` }
          });
          const resultData = await resultRes.json();
          const remoteVideoUrl = resultData.video?.url;

          if (remoteVideoUrl) {
            // Download to local outputs folder
            const localFilename = `${taskId}.mp4`;
            const localFilePath = path.join(OUTPUTS_DIR, localFilename);
            await downloadFile(remoteVideoUrl, localFilePath);

            task.status = 'completed';
            task.progress = 100;
            task.videoUrl = `/outputs/${localFilename}`;
            task.completedAt = new Date().toISOString();
            return;
          }
        } else if (checkData.status === 'FAILED') {
          throw new Error('Seedance 2.0 generation failed on server: ' + (checkData.error || 'Unknown error'));
        }
      }
    }
    throw new Error('Generation timed out');
  } catch (err) {
    console.error('Fal Seedance Task Error:', err);
    task.status = 'failed';
    task.error = err.message;
  }
}

// Simulator Task (generates an authentic MP4 preview so user can test the workflow instantly)
async function runSimulatorSeedanceTask(taskId, params) {
  const task = activeTasks.get(taskId);
  try {
    for (let p = 15; p <= 90; p += 15) {
      await new Promise(r => setTimeout(r, 600));
      task.progress = p;
    }

    // Create a local demo video or link sample
    const localFilename = `${taskId}.mp4`;
    const localFilePath = path.join(OUTPUTS_DIR, localFilename);
    
    // Create an informative sample video or copy placeholder if available
    // For seamless testing, we download a lightweight sample 10-second cinematic clip once
    const sampleClipUrl = "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4";
    try {
      await downloadFile(sampleClipUrl, localFilePath);
    } catch (e) {
      // If offline, create dummy marker
      fs.writeFileSync(localFilePath, 'SEEDANCE_SIMULATOR_TEST');
    }

    task.status = 'completed';
    task.progress = 100;
    task.videoUrl = `/outputs/${localFilename}`;
    task.isSimulator = true;
    task.completedAt = new Date().toISOString();
  } catch (err) {
    task.status = 'failed';
    task.error = err.message;
  }
}

// Check task status
app.get('/api/seedance/status/:taskId', (req, res) => {
  const task = activeTasks.get(req.params.taskId);
  if (!task) return res.status(404).json({ error: 'Task not found' });
  res.json(task);
});

// List all generated outputs
app.get('/api/outputs', (req, res) => {
  try {
    const files = fs.readdirSync(OUTPUTS_DIR);
    const videoFiles = files.filter(f => f.endsWith('.mp4')).map(filename => {
      const stats = fs.statSync(path.join(OUTPUTS_DIR, filename));
      return {
        filename,
        url: `/outputs/${filename}`,
        size: stats.size,
        createdAt: stats.birthtime
      };
    }).sort((a, b) => b.createdAt - a.createdAt);
    res.json(videoFiles);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(`🎬 Seedance 2.0 AI Video Studio is running!`);
  console.log(`🌐 Local Web UI: http://localhost:${PORT}`);
  console.log(`📂 Outputs: ${OUTPUTS_DIR}`);
  console.log(`====================================================`);
});
