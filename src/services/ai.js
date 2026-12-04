const fs = require('fs');
const path = require('path');
const { getSettings } = require('./storage');

class AiServiceError extends Error {
  constructor(message, code = 'AI_ERROR', status = 400) {
    super(message);
    this.name = 'AiServiceError';
    this.code = code;
    this.status = status;
  }
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.ogg': 'audio/ogg',
    '.mp4': 'video/mp4'
  };
  return map[ext] || 'application/octet-stream';
}

function extractJsonFromText(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new AiServiceError('AI ไม่ได้ส่งข้อความกลับมา', 'EMPTY_RESPONSE', 502);
  }
  const trimmed = rawText.trim();

  // 1. Direct JSON parse
  try {
    return JSON.parse(trimmed);
  } catch (_) {}

  // 2. Fenced code block ```json ... ```
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch (_) {}
  }

  // 3. First outermost {...} or [...]
  const firstObj = trimmed.indexOf('{');
  const firstArr = trimmed.indexOf('[');
  let startIdx = -1;
  let endChar = '}';

  if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) {
    startIdx = firstObj;
    endChar = '}';
  } else if (firstArr !== -1) {
    startIdx = firstArr;
    endChar = ']';
  }

  if (startIdx !== -1) {
    const endIdx = trimmed.lastIndexOf(endChar);
    if (endIdx > startIdx) {
      const candidate = trimmed.slice(startIdx, endIdx + 1);
      try {
        return JSON.parse(candidate);
      } catch (e) {
        // Attempt light trailing-comma cleanup
        const cleaned = candidate.replace(/,\s*([}\]])/g, '$1');
        try {
          return JSON.parse(cleaned);
        } catch (_) {}
      }
    }
  }

  throw new AiServiceError(
    'ไม่สามารถแปลงผลลัพธ์จาก AI เป็น JSON ได้ (กรุณาลองกดสร้างใหม่อีกครั้ง)',
    'JSON_PARSE_FAILED',
    502
  );
}

/**
 * Resolve which provider to use based on request override + saved settings.
 */
function resolveProvider(requestedProvider) {
  const settings = getSettings();
  const claudeKey = (settings.claudeApiKey || process.env.ANTHROPIC_API_KEY || '').trim();
  const geminiKey = (settings.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();

  if (requestedProvider === 'claude') {
    if (!claudeKey) {
      throw new AiServiceError(
        'ยังไม่ได้ใส่ Claude API Key — กรุณาไปที่ "⚙️ ตั้งค่า" เพื่อใส่ Anthropic Claude API Key หรือใช้ปุ่ม "📋 คัดลอก Prompt ไปวางใน Claude.ai" แล้วนำผลลัพธ์กลับมาวางได้เลยครับ',
        'NO_API_KEY',
        400
      );
    }
    return { provider: 'claude', apiKey: claudeKey, model: settings.claudeModel || 'claude-sonnet-4-20250514' };
  }

  if (requestedProvider === 'gemini') {
    if (!geminiKey) {
      throw new AiServiceError(
        'ยังไม่ได้ใส่ Gemini API Key — กรุณาไปที่ "⚙️ ตั้งค่า" เพื่อใส่ Gemini API Key (ขอฟรีได้ที่ Google AI Studio)',
        'NO_API_KEY',
        400
      );
    }
    return { provider: 'gemini', apiKey: geminiKey, model: settings.geminiModel || 'gemini-2.5-flash' };
  }

  // Auto select based on preferredProvider
  const pref = settings.preferredProvider || 'claude';
  if (pref === 'claude' && claudeKey) {
    return { provider: 'claude', apiKey: claudeKey, model: settings.claudeModel || 'claude-sonnet-4-20250514' };
  }
  if (pref === 'gemini' && geminiKey) {
    return { provider: 'gemini', apiKey: geminiKey, model: settings.geminiModel || 'gemini-2.5-flash' };
  }
  if (claudeKey) {
    return { provider: 'claude', apiKey: claudeKey, model: settings.claudeModel || 'claude-sonnet-4-20250514' };
  }
  if (geminiKey) {
    return { provider: 'gemini', apiKey: geminiKey, model: settings.geminiModel || 'gemini-2.5-flash' };
  }

  throw new AiServiceError(
    'ยังไม่ได้ใส่ API Key (Claude หรือ Gemini) — กรุณาใส่คีย์ในหน้า "⚙️ ตั้งค่า" หรือใช้โหมด "📋 คัดลอก Prompt ไปสั่ง Claude/Gemini เองแล้ววาง JSON กลับมา" ได้ฟรีทันทีครับ',
    'NO_API_KEY',
    400
  );
}

/**
 * Call Claude Messages API (supports text + multi-image vision).
 */
async function callClaude({ apiKey, model, systemPrompt, userPrompt, imagePaths = [], maxTokens = 8192, temperature = 0.7 }) {
  const content = [];

  for (const imgPath of imagePaths) {
    if (fs.existsSync(imgPath)) {
      const data = fs.readFileSync(imgPath).toString('base64');
      const mediaType = getMimeType(imgPath);
      content.push({
        type: 'image',
        source: { type: 'base64', media_type: mediaType, data }
      });
    }
  }
  content.push({ type: 'text', text: userPrompt });

  const body = {
    model,
    max_tokens: maxTokens,
    temperature,
    messages: [{ role: 'user', content }]
  };
  if (systemPrompt) body.system = systemPrompt;

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new AiServiceError(`Claude API ตอบกลับผิดพลาด (${res.status}): ${errText.slice(0, 300)}`, 'CLAUDE_API_ERROR', res.status);
  }

  const data = await res.json();
  const text = (data.content || [])
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n');

  return { text, provider: 'claude', model };
}

/**
 * Call Gemini GenerateContent API (supports text + multi-image vision + audio inlineData).
 */
async function callGemini({
  apiKey,
  model,
  systemPrompt,
  userPrompt,
  imagePaths = [],
  audioPath = null,
  expectJson = false,
  temperature = 0.7,
  maxTokens = 8192
}) {
  const parts = [];

  for (const imgPath of imagePaths) {
    if (fs.existsSync(imgPath)) {
      parts.push({
        inlineData: {
          mimeType: getMimeType(imgPath),
          data: fs.readFileSync(imgPath).toString('base64')
        }
      });
    }
  }

  if (audioPath && fs.existsSync(audioPath)) {
    const size = fs.statSync(audioPath).size;
    if (size > 18 * 1024 * 1024) {
      throw new AiServiceError('ไฟล์เสียงใหญ่เกิน 18MB สำหรับการส่งตรง กรุณาตัดคลิปให้สั้นลงหรือใช้ Groq Whisper API', 'AUDIO_TOO_LARGE', 400);
    }
    parts.push({
      inlineData: {
        mimeType: getMimeType(audioPath),
        data: fs.readFileSync(audioPath).toString('base64')
      }
    });
  }

  parts.push({ text: userPrompt });

  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature,
      maxOutputTokens: maxTokens
    }
  };

  if (systemPrompt) {
    body.systemInstruction = { parts: [{ text: systemPrompt }] };
  }
  if (expectJson) {
    body.generationConfig.responseMimeType = 'application/json';
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new AiServiceError(`Gemini API ตอบกลับผิดพลาด (${res.status}): ${errText.slice(0, 300)}`, 'GEMINI_API_ERROR', res.status);
  }

  const data = await res.json();
  const text = (data.candidates?.[0]?.content?.parts || [])
    .map((p) => p.text || '')
    .join('\n');

  if (!text) {
    throw new AiServiceError('Gemini ไม่ได้ส่งข้อความกลับมา (อาจติด Safety Filter)', 'EMPTY_RESPONSE', 502);
  }

  return { text, provider: 'gemini', model };
}

/**
 * Unified text/vision JSON generation helper.
 */
async function generateJson({
  provider: requestedProvider,
  systemPrompt,
  userPrompt,
  imagePaths = [],
  temperature = 0.7,
  maxTokens = 8192
}) {
  const { provider, apiKey, model } = resolveProvider(requestedProvider);
  let result;

  if (provider === 'claude') {
    result = await callClaude({ apiKey, model, systemPrompt, userPrompt, imagePaths, maxTokens, temperature });
  } else {
    result = await callGemini({
      apiKey,
      model,
      systemPrompt,
      userPrompt,
      imagePaths,
      expectJson: true,
      maxTokens,
      temperature
    });
  }

  const json = extractJsonFromText(result.text);
  return {
    data: json,
    provider: result.provider,
    model: result.model,
    rawText: result.text
  };
}

/**
 * Transcribe audio file to timestamped segments using Gemini Multimodal Audio OR Groq/OpenAI Whisper.
 */
async function transcribeAudio(audioPath, { languageHint = 'auto', providerOverride = null } = {}) {
  const settings = getSettings();
  const sttProvider = providerOverride || settings.sttProvider || 'gemini';

  const groqKey = (settings.groqApiKey || process.env.GROQ_API_KEY || '').trim();
  const openaiKey = (settings.openaiApiKey || process.env.OPENAI_API_KEY || '').trim();
  const geminiKey = (settings.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();

  // 1. Groq Whisper (ultra-fast & generous free tier)
  if ((sttProvider === 'groq' && groqKey) || (sttProvider === 'gemini' && !geminiKey && groqKey)) {
    return await callWhisperCompatible({
      endpoint: 'https://api.groq.com/openai/v1/audio/transcriptions',
      apiKey: groqKey,
      model: 'whisper-large-v3-turbo',
      audioPath,
      languageHint,
      providerName: 'groq-whisper'
    });
  }

  // 2. OpenAI Whisper
  if ((sttProvider === 'openai' && openaiKey) || (!geminiKey && !groqKey && openaiKey)) {
    return await callWhisperCompatible({
      endpoint: 'https://api.openai.com/v1/audio/transcriptions',
      apiKey: openaiKey,
      model: 'whisper-1',
      audioPath,
      languageHint,
      providerName: 'openai-whisper'
    });
  }

  // 3. Gemini Multimodal Audio STT (default — accurate Thai & 100+ languages)
  if (geminiKey) {
    const model = settings.geminiModel || 'gemini-2.5-flash';
    const langInstruction =
      languageHint && languageHint !== 'auto'
        ? `ภาษาหลักในเสียงคือ "${languageHint}"`
        : 'ตรวจจับภาษาอัตโนมัติตามที่พูดจริงในคลิป';

    const prompt = `คุณคือระบบถอดเสียงวิดีโอระดับมืออาชีพ (Accurate Speech-to-Text with Timestamps)
${langInstruction}
งานของคุณ: ฟังไฟล์เสียงทั้งหมดอย่างละเอียด แล้วถอดคำพูดทุกประโยคตามจริงพร้อมเวลาเริ่ม-จบ (เป็นวินาที ทศนิยม 1 ตำแหน่ง)
ห้ามแต่งเรื่องเพิ่ม ห้ามข้ามท่อน ให้แบ่งเป็นช่วงประโยคสั้นๆ ช่วงละประมาณ 2-6 วินาที เพื่อเหมาะกับการทำซับไตเติลและตัดต่อ

ตอบเป็น JSON เท่านั้นตามรูปแบบนี้:
{
  "detectedLanguage": "ชื่อภาษาหลักที่ตรวจพบ เช่น Thai, English, Chinese, Japanese",
  "fullText": "ข้อความถอดเสียงทั้งหมดเรียงต่อกันเป็นย่อหน้าอ่านง่าย",
  "segments": [
    {
      "id": 1,
      "start": 0.0,
      "end": 3.5,
      "speaker": "ผู้พูด 1",
      "text": "คำพูดจริงในช่วงเวลานี้"
    }
  ]
}`;

    const res = await callGemini({
      apiKey: geminiKey,
      model,
      userPrompt: prompt,
      audioPath,
      expectJson: true,
      temperature: 0.1,
      maxTokens: 8192
    });

    const parsed = extractJsonFromText(res.text);
    const segments = normalizeSegments(parsed.segments || []);
    return {
      provider: `gemini (${model})`,
      detectedLanguage: parsed.detectedLanguage || 'unknown',
      fullText: parsed.fullText || segments.map((s) => s.text).join(' '),
      segments
    };
  }

  throw new AiServiceError(
    'ยังไม่ได้ใส่คีย์สำหรับถอดเสียง (Gemini API Key หรือ Groq Whisper Key หรือ OpenAI Key) — กรุณาไปตั้งค่าในหน้า "⚙️ ตั้งค่า" (แนะนำ Gemini API Key หรือ Groq API Key สมัครใช้ฟรีได้ครับ) หรือวางไฟล์ซับ .srt เองเพื่อใช้งานได้ทันที',
    'NO_STT_KEY',
    400
  );
}

async function callWhisperCompatible({ endpoint, apiKey, model, audioPath, languageHint, providerName }) {
  const buffer = fs.readFileSync(audioPath);
  const blob = new Blob([buffer], { type: getMimeType(audioPath) });
  const form = new FormData();
  form.append('file', blob, path.basename(audioPath));
  form.append('model', model);
  form.append('response_format', 'verbose_json');
  if (languageHint && languageHint !== 'auto' && languageHint.length === 2) {
    form.append('language', languageHint);
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new AiServiceError(`${providerName} error (${res.status}): ${errText.slice(0, 300)}`, 'STT_ERROR', res.status);
  }

  const data = await res.json();
  const segments = normalizeSegments(
    (data.segments || []).map((seg, idx) => ({
      id: idx + 1,
      start: Number(seg.start || 0),
      end: Number(seg.end || 0),
      speaker: 'ผู้พูด',
      text: (seg.text || '').trim()
    }))
  );

  return {
    provider: `${providerName} (${model})`,
    detectedLanguage: data.language || 'unknown',
    fullText: (data.text || segments.map((s) => s.text).join(' ')).trim(),
    segments
  };
}

function normalizeSegments(rawSegments) {
  return rawSegments
    .filter((s) => s && typeof s.text === 'string' && s.text.trim().length > 0)
    .map((s, i) => {
      const start = Math.max(0, Number(s.start) || 0);
      const end = Math.max(start + 0.3, Number(s.end) || start + 2.5);
      return {
        id: i + 1,
        start: Number(start.toFixed(2)),
        end: Number(end.toFixed(2)),
        speaker: s.speaker || 'ผู้พูด',
        text: s.text.trim()
      };
    });
}

module.exports = {
  AiServiceError,
  extractJsonFromText,
  resolveProvider,
  generateJson,
  transcribeAudio,
  normalizeSegments
};
