const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { UPLOADS_DIR, OUTPUTS_DIR, getSettings, saveHistoryItem } = require('../services/storage');
const { generateJson, resolveProvider, translateSegmentsFree, transcribeAudio, AiServiceError } = require('../services/ai');
const { VOICE_CATALOG, synthesizeSpeech } = require('../services/tts');
const {
  probeMedia,
  extractAudioForSTT,
  extractWav16kForBrowser,
  buildSrtContent,
  parseSrtContent,
  cutAndConcatVideo,
  processTranslatedVideo,
  renderAutoFrameVideo
} = require('../services/media');
const {
  buildVideoAnalysisPrompt,
  buildTranslateSegmentsPrompt,
  buildClaudeAutoFramesPrompt
} = require('../services/prompts');

const router = express.Router();

// Async render job tracker
const renderJobs = new Map();

const mediaStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '';
    cb(null, `media_${Date.now()}_${Math.floor(Math.random() * 100000)}${ext}`);
  }
});
const mediaUpload = multer({ storage: mediaStorage, limits: { fileSize: 500 * 1024 * 1024 } });

function handleRouteError(res, err) {
  if (err instanceof AiServiceError) {
    return res.status(err.status || 400).json({ error: err.message, code: err.code });
  }
  console.error('[MediaRoute Error]', err);
  return res.status(500).json({ error: err.message || 'เกิดข้อผิดพลาดระหว่างประมวลผลไฟล์สื่อ' });
}

function resolveUploadOrOutputPath(filenameOrUrl) {
  if (!filenameOrUrl) return null;
  const clean = String(filenameOrUrl).split('?')[0];
  const base = path.basename(clean);
  if (clean.includes('/outputs/')) {
    const p = path.join(OUTPUTS_DIR, base);
    if (fs.existsSync(p)) return p;
  }
  const up = path.join(UPLOADS_DIR, base);
  if (fs.existsSync(up)) return up;
  const out = path.join(OUTPUTS_DIR, base);
  if (fs.existsSync(out)) return out;
  return null;
}

// ============================================================================
// SHARED MEDIA UPLOAD, JOBS & TTS
// ============================================================================
function decodeOriginalName(name) {
  try {
    return Buffer.from(String(name || ''), 'latin1').toString('utf8');
  } catch (_) {
    return name || '';
  }
}

router.post('/media/upload', mediaUpload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'ไม่พบไฟล์ที่อัปโหลด' });
    const filePath = req.file.path;
    const ext = path.extname(req.file.filename).toLowerCase();
    const isImage = /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(ext);
    const isAudio = /\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(ext);
    const isVideo = /\.(mp4|mov|mkv|webm|avi)$/i.test(ext);

    let probe = null;
    if (isVideo || isAudio) {
      try {
        probe = await probeMedia(filePath);
      } catch (e) {
        console.warn('[Probe warn]', e.message);
      }
    }

    res.json({
      success: true,
      filename: req.file.filename,
      originalName: decodeOriginalName(req.file.originalname),
      url: `/uploads/${req.file.filename}`,
      size: req.file.size,
      mediaType: isVideo ? 'video' : isAudio ? 'audio' : isImage ? 'image' : 'file',
      probe
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

router.get('/jobs/:jobId', (req, res) => {
  const job = renderJobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: 'ไม่พบงานเรนเดอร์นี้' });
  res.json(job);
});

router.get('/tts/voices', (req, res) => {
  res.json({ voices: VOICE_CATALOG });
});

router.post('/tts/synthesize', async (req, res) => {
  try {
    const { text, voice, rate, pitch, engine } = req.body;
    const result = await synthesizeSpeech(text, { voice, rate, pitch, engine });
    res.json({ success: true, ...result });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// ============================================================================
// CATEGORY 4: วิเคราะห์คลิป ถอดวิดีโอเป็นข้อความ + ตัดต่อ
// ============================================================================
router.post('/cat4/extract-wav', async (req, res) => {
  let wavPath = null;
  try {
    const { filename } = req.body;
    const mediaPath = resolveUploadOrOutputPath(filename);
    if (!mediaPath) {
      return res.status(404).json({ error: 'ไม่พบไฟล์วิดีโอ/เสียง กรุณาอัปโหลดไฟล์ก่อนครับ' });
    }
    wavPath = await extractWav16kForBrowser(mediaPath);
    const buf = fs.readFileSync(wavPath);
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Content-Length', buf.length);
    res.send(buf);
  } catch (err) {
    handleRouteError(res, err);
  } finally {
    if (wavPath && fs.existsSync(wavPath)) fs.unlink(wavPath, () => {});
  }
});

router.post('/cat4/transcribe', async (req, res) => {
  let tempAudio = null;
  try {
    const { filename, languageHint = 'auto', sttProvider } = req.body;
    const mediaPath = resolveUploadOrOutputPath(filename);
    if (!mediaPath) {
      return res.status(404).json({ error: 'ไม่พบไฟล์วิดีโอ/เสียง กรุณาอัปโหลดไฟล์ก่อนครับ' });
    }

    tempAudio = await extractAudioForSTT(mediaPath);
    const result = await transcribeAudio(tempAudio, {
      languageHint,
      providerOverride: sttProvider || null
    });

    const srt = buildSrtContent(result.segments, false);
    res.json({
      success: true,
      provider: result.provider,
      detectedLanguage: result.detectedLanguage,
      fullText: result.fullText,
      segments: result.segments,
      srt
    });
  } catch (err) {
    handleRouteError(res, err);
  } finally {
    if (tempAudio && fs.existsSync(tempAudio)) fs.unlink(tempAudio, () => {});
  }
});

router.post('/cat4/parse-srt', (req, res) => {
  try {
    const { srtText } = req.body;
    const segments = parseSrtContent(srtText);
    if (segments.length === 0) {
      return res.status(400).json({ error: 'ไม่พบรูปแบบซับไตเติล .srt ที่ถูกต้อง กรุณาตรวจสอบเวลา 00:00:00,000 --> 00:00:03,000' });
    }
    const fullText = segments.map((s) => s.text).join(' ');
    res.json({ success: true, segments, fullText });
  } catch (err) {
    handleRouteError(res, err);
  }
});

router.post('/cat4/analyze/prompt', (req, res) => {
  const built = buildVideoAnalysisPrompt(req.body || {});
  res.json({ success: true, fullPrompt: `${built.systemPrompt}\n\n---\n\n${built.userPrompt}` });
});

router.post('/cat4/analyze', async (req, res) => {
  try {
    const { fullText, segments = [], durationSec = 0, provider } = req.body;
    if (!fullText || !fullText.trim()) {
      return res.status(400).json({ error: 'กรุณาถอดเสียงหรือวางข้อความจากคลิปก่อนวิเคราะห์ครับ' });
    }
    const built = buildVideoAnalysisPrompt({ fullText, segments, durationSec });
    const result = await generateJson({
      provider,
      systemPrompt: built.systemPrompt,
      userPrompt: built.userPrompt,
      maxTokens: 4096,
      temperature: 0.5
    });
    res.json({
      success: true,
      provider: result.provider,
      model: result.model,
      data: result.data
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

router.post('/cat4/cut', async (req, res) => {
  try {
    const { filename, keepSegments = [], aspectRatio = 'original', burnSegments = null, subStyle = {} } = req.body;
    const videoPath = resolveUploadOrOutputPath(filename);
    if (!videoPath) {
      return res.status(404).json({ error: 'ไม่พบไฟล์วิดีโอต้นฉบับ กรุณาอัปโหลดใหม่' });
    }

    const jobId = `cutjob_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const job = {
      id: jobId,
      status: 'processing',
      progress: 20,
      message: 'กำลังตัดต่อและรวมช่วงวิดีโอด้วย FFmpeg...',
      result: null,
      error: null
    };
    renderJobs.set(jobId, job);

    (async () => {
      try {
        const result = await cutAndConcatVideo(videoPath, keepSegments, { aspectRatio, burnSegments, subStyle });
        job.status = 'completed';
        job.progress = 100;
        job.message = 'ตัดต่อวิดีโอเสร็จเรียบร้อย!';
        job.result = result;
      } catch (err) {
        job.status = 'failed';
        job.error = err.message;
      }
    })();

    res.json({ success: true, jobId });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// ============================================================================
// CATEGORY 5: แปลภาษาจากวิดีโอ + ใส่ซับทุกภาษา + ปิดเสียงพูดต้นฉบับ
// ============================================================================
router.post('/cat5/translate/prompt', (req, res) => {
  const built = buildTranslateSegmentsPrompt(req.body || {});
  res.json({ success: true, fullPrompt: `${built.systemPrompt}\n\n---\n\n${built.userPrompt}` });
});

router.post('/cat5/translate', async (req, res) => {
  try {
    const { segments = [], sourceLanguage = 'auto', targetLanguage = 'Thai', tone, provider } = req.body;
    if (!Array.isArray(segments) || segments.length === 0) {
      return res.status(400).json({ error: 'กรุณาถอดเสียงวิดีโอหรือนำเข้าข้อความก่อนแปลภาษาครับ' });
    }

    const resolved = resolveProvider(provider);

    // If user has no Claude/Gemini key, use Cloud-Safe Free Translator (GTX -> MyMemory, 100+ languages!)
    if (resolved.provider === 'free-ai') {
      const freeRes = await translateSegmentsFree(segments, targetLanguage, sourceLanguage);
      const translatedFullText = freeRes.segments.map((s) => s.translatedText).join(' ');
      const translatedSrt = buildSrtContent(freeRes.segments, true);
      return res.json({
        success: true,
        provider: freeRes.provider,
        model: freeRes.model,
        targetLanguage,
        segments: freeRes.segments,
        translatedFullText,
        translatedSrt
      });
    }

    // Batch translate via Claude/Gemini when API key is present
    const chunkSize = 45;
    const translatedMap = new Map();
    let usedProvider = '';
    let usedModel = '';

    for (let i = 0; i < segments.length; i += chunkSize) {
      const batch = segments.slice(i, i + chunkSize);
      const built = buildTranslateSegmentsPrompt({ segments: batch, sourceLanguage, targetLanguage, tone });
      const result = await generateJson({
        provider,
        systemPrompt: built.systemPrompt,
        userPrompt: built.userPrompt,
        maxTokens: 8192,
        temperature: 0.3
      });
      usedProvider = result.provider;
      usedModel = result.model;
      const list = result.data?.translations || [];
      for (const item of list) {
        translatedMap.set(Number(item.id), String(item.translatedText || '').trim());
      }
    }

    const mergedSegments = segments.map((s) => ({
      ...s,
      translatedText: translatedMap.get(Number(s.id)) || s.translatedText || s.text
    }));

    const translatedFullText = mergedSegments.map((s) => s.translatedText).join(' ');
    const translatedSrt = buildSrtContent(mergedSegments, true);

    res.json({
      success: true,
      provider: usedProvider,
      model: usedModel,
      targetLanguage,
      segments: mergedSegments,
      translatedFullText,
      translatedSrt
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

router.post('/cat5/render', async (req, res) => {
  try {
    const {
      filename,
      segments = [],
      audioMode = 'mute', // 'mute' | 'vocal_remove' | 'keep'
      burnSubtitles = true,
      subStyle = {},
      enableDubbing = false,
      dubVoice = null,
      dubRate = '+5%',
      targetLanguage = 'Thai'
    } = req.body;

    const videoPath = resolveUploadOrOutputPath(filename);
    if (!videoPath) {
      return res.status(404).json({ error: 'ไม่พบไฟล์วิดีโอต้นฉบับ กรุณาอัปโหลดก่อนครับ' });
    }

    const jobId = `subjob_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const job = {
      id: jobId,
      status: 'processing',
      progress: 15,
      message: enableDubbing
        ? 'กำลังสังเคราะห์เสียงพากย์ภาษาใหม่ จัดการเสียงต้นฉบับ และฝังซับลงวิดีโอ...'
        : 'กำลังจัดการเสียงต้นฉบับและฝังซับไตเติลลงวิดีโอ...',
      result: null,
      error: null
    };
    renderJobs.set(jobId, job);

    (async () => {
      try {
        const result = await processTranslatedVideo(videoPath, {
          segments,
          audioMode,
          burnSubtitles,
          subStyle,
          enableDubbing,
          dubVoice,
          dubRate,
          targetLanguage
        });
        job.status = 'completed';
        job.progress = 100;
        job.message = 'เรนเดอร์วิดีโอแปลภาษาเสร็จสมบูรณ์!';
        job.result = result;
      } catch (err) {
        job.status = 'failed';
        job.error = err.message;
      }
    })();

    res.json({ success: true, jobId });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// ============================================================================
// CATEGORY 6: อัตโนมัติสร้างวิดีโอพากย์เสียง AI จาก Claude แต่ละเฟรม
// ============================================================================
router.post('/cat6/plan/prompt', (req, res) => {
  const built = buildClaudeAutoFramesPrompt(req.body || {});
  res.json({ success: true, fullPrompt: `${built.systemPrompt}\n\n---\n\n${built.userPrompt}` });
});

router.post('/cat6/plan/generate', async (req, res) => {
  try {
    const { topic, provider = 'claude' } = req.body;
    if (!topic || !topic.trim()) {
      return res.status(400).json({ error: 'กรุณาระบุหัวข้อหรือเรื่องราวสำหรับสร้างวิดีโอรายเฟรม' });
    }
    const built = buildClaudeAutoFramesPrompt(req.body);
    // Default explicitly to Claude for Category 6 unless user picks Gemini
    const result = await generateJson({
      provider: provider === 'auto' ? undefined : provider,
      systemPrompt: built.systemPrompt,
      userPrompt: built.userPrompt,
      maxTokens: 10000,
      temperature: 0.7
    });

    const saved = saveHistoryItem('autoStudio', {
      id: `auto_${Date.now()}`,
      title: result.data?.projectTitle || topic,
      provider: result.provider,
      model: result.model,
      plan: result.data
    });

    res.json({
      success: true,
      id: saved.id,
      provider: result.provider,
      model: result.model,
      data: result.data
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

router.post('/cat6/tts-all', async (req, res) => {
  try {
    const settings = getSettings();
    const { frames = [], voice, rate, pitch, engine = 'edge' } = req.body;
    if (!Array.isArray(frames) || frames.length === 0) {
      return res.status(400).json({ error: 'ไม่มีเฟรมสำหรับสร้างเสียงพากย์' });
    }

    const updatedFrames = [];
    for (let i = 0; i < frames.length; i++) {
      const f = { ...frames[i] };
      const text = (f.narration || '').trim();
      if (text) {
        const ttsRes = await synthesizeSpeech(text, {
          voice: f.voice || voice || settings.defaultVoice,
          rate: rate || settings.defaultVoiceRate,
          pitch: pitch || settings.defaultVoicePitch,
          engine,
          filenamePrefix: `frame_${i + 1}`
        });
        f.audioUrl = ttsRes.url;
        f.audioFilename = ttsRes.filename;
        f.durationSec = Math.max(2, Number((ttsRes.durationSec + 0.35).toFixed(2)));
        f.ttsEngine = ttsRes.engine;
      }
      updatedFrames.push(f);
    }

    res.json({ success: true, frames: updatedFrames });
  } catch (err) {
    handleRouteError(res, err);
  }
});

router.post('/cat6/render', async (req, res) => {
  try {
    const {
      frames = [],
      aspectRatio = '16:9',
      burnSubtitles = true,
      subStyle = {},
      bgmFilename = null,
      bgmVolume = 0.15
    } = req.body;

    if (!Array.isArray(frames) || frames.length === 0) {
      return res.status(400).json({ error: 'กรุณาเพิ่มเฟรมอย่างน้อย 1 เฟรมก่อนเรนเดอร์' });
    }

    const resolvedFrames = frames.map((f) => ({
      ...f,
      mediaPath: resolveUploadOrOutputPath(f.mediaFilename || f.mediaUrl),
      audioPath: resolveUploadOrOutputPath(f.audioFilename || f.audioUrl)
    }));

    const bgmPath = resolveUploadOrOutputPath(bgmFilename);

    const jobId = `autojob_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const job = {
      id: jobId,
      status: 'processing',
      progress: 5,
      message: 'เริ่มเตรียมเรนเดอร์วิดีโอรายเฟรม...',
      result: null,
      error: null
    };
    renderJobs.set(jobId, job);

    (async () => {
      try {
        const result = await renderAutoFrameVideo(
          resolvedFrames,
          { aspectRatio, burnSubtitles, subStyle, bgmPath, bgmVolume },
          (pct, msg) => {
            job.progress = pct;
            job.message = msg;
          }
        );
        job.status = 'completed';
        job.progress = 100;
        job.message = 'สร้างวิดีโออัตโนมัติเสร็จสมบูรณ์!';
        job.result = result;
      } catch (err) {
        job.status = 'failed';
        job.error = err.message;
      }
    })();

    res.json({ success: true, jobId });
  } catch (err) {
    handleRouteError(res, err);
  }
});

module.exports = router;
