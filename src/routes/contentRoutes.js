const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { UPLOADS_DIR, saveHistoryItem, getHistory, deleteHistoryItem, getSettings } = require('../services/storage');
const { generateJson, extractJsonFromText, AiServiceError } = require('../services/ai');
const {
  buildMilitaryPrompt,
  calculateMovieSeries,
  checkMovieMissingInputs,
  buildMovieStep1Prompt,
  buildMovieStep2Prompt,
  buildMovieStep3Prompt,
  buildMovieFinalePrompt,
  buildEcommerceVisionPrompt,
  buildEcommerceScriptPrompt
} = require('../services/prompts');

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `img_${Date.now()}_${Math.floor(Math.random() * 100000)}${ext}`);
  }
});
const imageUpload = multer({ storage, limits: { fileSize: 25 * 1024 * 1024 } });

function handleAiError(res, err) {
  if (err instanceof AiServiceError) {
    return res.status(err.status || 400).json({ error: err.message, code: err.code });
  }
  console.error('[ContentRoute Error]', err);
  return res.status(500).json({ error: err.message || 'เกิดข้อผิดพลาดภายในระบบ' });
}

// ============================================================================
// HISTORY MANAGEMENT
// ============================================================================
router.get('/history', (req, res) => {
  res.json(getHistory());
});

router.delete('/history/:category/:id', (req, res) => {
  const ok = deleteHistoryItem(req.params.category, req.params.id);
  res.json({ success: ok });
});

// Universal JSON parser for Copy-Paste from Claude.ai / Gemini Web
router.post('/parse-json', (req, res) => {
  try {
    const parsed = extractJsonFromText(req.body.rawText || '');
    res.json({ success: true, data: parsed });
  } catch (err) {
    handleAiError(res, err);
  }
});

// ============================================================================
// CATEGORY 1: ช่องทหาร (MILITARY CHANNEL)
// ============================================================================
router.post('/military/prompt', (req, res) => {
  try {
    const settings = getSettings();
    const built = buildMilitaryPrompt({
      ...req.body,
      channelName: req.body.channelName || settings.militaryChannelName,
      slogan: req.body.slogan || settings.militarySlogan
    });
    res.json({
      success: true,
      fullPrompt: `${built.systemPrompt}\n\n---\n\n${built.userPrompt}`,
      sceneCount: built.sceneCount,
      durationLabel: built.durationLabel
    });
  } catch (err) {
    handleAiError(res, err);
  }
});

router.post('/military/generate', async (req, res) => {
  try {
    const settings = getSettings();
    const { topic, provider } = req.body;
    if (!topic || !topic.trim()) {
      return res.status(400).json({ error: 'กรุณาระบุหัวข้ออาวุธหรือเรื่องราวทางทหาร' });
    }

    const built = buildMilitaryPrompt({
      ...req.body,
      channelName: req.body.channelName || settings.militaryChannelName,
      slogan: req.body.slogan || settings.militarySlogan
    });

    const result = await generateJson({
      provider,
      systemPrompt: built.systemPrompt,
      userPrompt: built.userPrompt,
      maxTokens: 12000,
      temperature: 0.65
    });

    const saved = saveHistoryItem('military', {
      id: `mil_${Date.now()}`,
      topic,
      provider: result.provider,
      model: result.model,
      result: result.data
    });

    res.json({
      success: true,
      id: saved.id,
      source: 'ai',
      provider: result.provider,
      model: result.model,
      data: result.data
    });
  } catch (err) {
    handleAiError(res, err);
  }
});

// ============================================================================
// CATEGORY 2: ช่องหนัง 3D (SERIES CALCULATOR + PRE-CHECK + 3 STEPS + FINALE)
// ============================================================================
router.post('/movie/calculate', (req, res) => {
  const calc = calculateMovieSeries(req.body || {});
  const advisor = checkMovieMissingInputs(req.body || {});
  res.json({ success: true, calc, advisor });
});

router.post('/movie/step1/prompt', (req, res) => {
  const calc = calculateMovieSeries(req.body);
  const built = buildMovieStep1Prompt({ ...req.body, calc });
  res.json({ success: true, fullPrompt: `${built.systemPrompt}\n\n---\n\n${built.userPrompt}`, calc });
});

router.post('/movie/step1/generate', async (req, res) => {
  try {
    const advisor = checkMovieMissingInputs(req.body || {});
    if (!advisor.isReady) {
      return res.status(400).json({ error: advisor.summaryText, advisor });
    }
    const calc = calculateMovieSeries(req.body);
    const built = buildMovieStep1Prompt({ ...req.body, calc });
    const result = await generateJson({
      provider: req.body.provider,
      systemPrompt: built.systemPrompt,
      userPrompt: built.userPrompt,
      maxTokens: 8192,
      temperature: 0.75
    });
    res.json({
      success: true,
      source: 'ai',
      provider: result.provider,
      model: result.model,
      calc,
      data: result.data
    });
  } catch (err) {
    handleAiError(res, err);
  }
});

router.post('/movie/step2/prompt', (req, res) => {
  const calc = calculateMovieSeries(req.body.calc || req.body);
  const built = buildMovieStep2Prompt({ step1Data: req.body.step1Data, calc });
  res.json({ success: true, fullPrompt: `${built.systemPrompt}\n\n---\n\n${built.userPrompt}` });
});

router.post('/movie/step2/generate', async (req, res) => {
  try {
    if (!req.body.step1Data) {
      return res.status(400).json({ error: 'กรุณาสร้างหรือนำเข้าขั้นที่ 1 (ชีตตัวละคร) ก่อนครับ' });
    }
    const calc = calculateMovieSeries(req.body.calc || req.body);
    const built = buildMovieStep2Prompt({ step1Data: req.body.step1Data, calc });
    const result = await generateJson({
      provider: req.body.provider,
      systemPrompt: built.systemPrompt,
      userPrompt: built.userPrompt,
      maxTokens: 12000,
      temperature: 0.7
    });
    res.json({
      success: true,
      source: 'ai',
      provider: result.provider,
      model: result.model,
      data: result.data
    });
  } catch (err) {
    handleAiError(res, err);
  }
});

router.post('/movie/step3/prompt', (req, res) => {
  const settings = getSettings();
  const calc = calculateMovieSeries(req.body.calc || req.body);
  const built = buildMovieStep3Prompt({
    ...req.body,
    calc,
    outroCta: req.body.outroCta || settings.movieOutroCta
  });
  res.json({ success: true, fullPrompt: `${built.systemPrompt}\n\n---\n\n${built.userPrompt}` });
});

router.post('/movie/step3/generate', async (req, res) => {
  try {
    const settings = getSettings();
    const { step1Data, episode, clipPlan } = req.body;
    if (!step1Data || !episode || !clipPlan) {
      return res.status(400).json({ error: 'กรุณาเลือกตอนและคลิปที่ต้องการสร้างจากขั้นที่ 2 ก่อนครับ' });
    }
    const calc = calculateMovieSeries(req.body.calc || req.body);
    const built = buildMovieStep3Prompt({
      ...req.body,
      calc,
      outroCta: req.body.outroCta || settings.movieOutroCta
    });
    const result = await generateJson({
      provider: req.body.provider,
      systemPrompt: built.systemPrompt,
      userPrompt: built.userPrompt,
      maxTokens: 10000,
      temperature: 0.75
    });
    res.json({
      success: true,
      source: 'ai',
      provider: result.provider,
      model: result.model,
      data: result.data
    });
  } catch (err) {
    handleAiError(res, err);
  }
});

router.post('/movie/finale/generate', async (req, res) => {
  try {
    const { step1Data, step2Data, provider } = req.body;
    if (!step1Data || !step2Data) {
      return res.status(400).json({ error: 'กรุณาทำขั้นที่ 1 และขั้นที่ 2 ให้ครบก่อนสร้างชื่อคลิปทั้งซีรีส์' });
    }
    const built = buildMovieFinalePrompt({ step1Data, step2Data });
    const result = await generateJson({
      provider,
      systemPrompt: built.systemPrompt,
      userPrompt: built.userPrompt,
      maxTokens: 6000,
      temperature: 0.75
    });
    res.json({
      success: true,
      source: 'ai',
      provider: result.provider,
      model: result.model,
      data: result.data
    });
  } catch (err) {
    handleAiError(res, err);
  }
});

router.post('/movie/save', (req, res) => {
  const { id, title, state } = req.body;
  const saved = saveHistoryItem('movie', {
    id: id || `mov_${Date.now()}`,
    title: title || state?.step1Data?.seriesTitle || 'ซีรีส์ช่องหนัง 3D',
    state
  });
  res.json({ success: true, item: saved });
});

// ============================================================================
// CATEGORY 3: ช่องขายของ (MULTI-IMAGE PRODUCT ANALYSIS + VIRAL AD SCRIPT)
// ============================================================================
function decodeOriginalName(name) {
  try {
    return Buffer.from(String(name || ''), 'latin1').toString('utf8');
  } catch (_) {
    return name || '';
  }
}

router.post('/ecommerce/upload-images', imageUpload.array('images', 10), (req, res) => {
  const files = (req.files || []).map((f) => ({
    filename: f.filename,
    originalName: decodeOriginalName(f.originalname),
    url: `/uploads/${f.filename}`,
    size: f.size
  }));
  res.json({ success: true, images: files });
});

router.post('/ecommerce/analyze-images', async (req, res) => {
  try {
    const { imageFilenames = [], extraNote = '', provider } = req.body;
    if (!Array.isArray(imageFilenames) || imageFilenames.length === 0) {
      return res.status(400).json({ error: 'กรุณาอัปโหลดรูปภาพสินค้าอย่างน้อย 1 รูปก่อนวิเคราะห์' });
    }

    const imagePaths = imageFilenames
      .map((name) => path.join(UPLOADS_DIR, path.basename(name)))
      .filter((p) => fs.existsSync(p));

    if (imagePaths.length === 0) {
      return res.status(404).json({ error: 'ไม่พบไฟล์รูปภาพสินค้าบนเครื่อง กรุณาอัปโหลดใหม่' });
    }

    const built = buildEcommerceVisionPrompt({ extraNote });
    const result = await generateJson({
      provider,
      systemPrompt: built.systemPrompt,
      userPrompt: built.userPrompt,
      imagePaths,
      requireVision: true,
      maxTokens: 4096,
      temperature: 0.3
    });

    res.json({
      success: true,
      source: 'ai',
      provider: result.provider,
      model: result.model,
      imageCount: imagePaths.length,
      data: result.data
    });
  } catch (err) {
    handleAiError(res, err);
  }
});

router.post('/ecommerce/script/prompt', (req, res) => {
  const built = buildEcommerceScriptPrompt(req.body);
  res.json({ success: true, fullPrompt: `${built.systemPrompt}\n\n---\n\n${built.userPrompt}` });
});

router.post('/ecommerce/script/generate', async (req, res) => {
  try {
    const { productInfo, imageFilenames = [], provider } = req.body;
    if (!productInfo || !productInfo.productName) {
      return res.status(400).json({ error: 'กรุณาระบุชื่อและรายละเอียดสินค้า หรือกดวิเคราะห์จากรูปสินค้าก่อนครับ' });
    }

    const imagePaths = (imageFilenames || [])
      .slice(0, 4)
      .map((name) => path.join(UPLOADS_DIR, path.basename(name)))
      .filter((p) => fs.existsSync(p));

    const built = buildEcommerceScriptPrompt(req.body);
    const result = await generateJson({
      provider,
      systemPrompt: built.systemPrompt,
      userPrompt: built.userPrompt,
      imagePaths,
      maxTokens: 8192,
      temperature: 0.8
    });

    const saved = saveHistoryItem('ecommerce', {
      id: `eco_${Date.now()}`,
      productName: productInfo.productName,
      provider: result.provider,
      model: result.model,
      productInfo,
      result: result.data
    });

    res.json({
      success: true,
      id: saved.id,
      source: 'ai',
      provider: result.provider,
      model: result.model,
      data: result.data
    });
  } catch (err) {
    handleAiError(res, err);
  }
});

module.exports = router;
