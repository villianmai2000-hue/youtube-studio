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

function repairTruncatedJson(raw) {
  let s = String(raw || '').trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*)/i);
  if (fence && fence[1]) s = fence[1].replace(/```\s*$/, '').trim();

  const firstObj = s.indexOf('{');
  const firstArr = s.indexOf('[');
  let start = -1;
  if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) start = firstObj;
  else if (firstArr !== -1) start = firstArr;
  if (start === -1) return null;
  s = s.slice(start);

  function closeOpenDelimiters(candidate) {
    let str = candidate.replace(/\\+$/, '');
    const stack = [];
    let inStr = false;
    let esc = false;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (esc) {
        esc = false;
        continue;
      }
      if (inStr) {
        if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
      } else {
        if (ch === '"') inStr = true;
        else if (ch === '{') stack.push('}');
        else if (ch === '[') stack.push(']');
        else if ((ch === '}' || ch === ']') && stack.length > 0 && stack[stack.length - 1] === ch) {
          stack.pop();
        }
      }
    }
    if (inStr) str += '"';
    // Strip trailing dangling comma or incomplete key-value separator
    str = str.replace(/,\s*$/, '');
    str = str.replace(/,\s*"[^"]*"\s*:\s*$/, '');
    str = str.replace(/,\s*"[^"]*"\s*$/, '');
    str = str.replace(/:\s*$/, ': ""');
    while (stack.length > 0) {
      str += stack.pop();
    }
    str = str.replace(/,\s*([}\]])/g, '$1');
    return str;
  }

  // Strategy A: Close truncated end directly
  try {
    return JSON.parse(closeOpenDelimiters(s));
  } catch (_) {}

  // Strategy B: Progressively roll back to previous comma outside strings
  let cutPos = s.length;
  for (let tries = 0; tries < 25; tries++) {
    const prevComma = s.lastIndexOf(',', cutPos - 1);
    if (prevComma <= 1) break;
    cutPos = prevComma;
    const sub = s.slice(0, prevComma);
    try {
      return JSON.parse(closeOpenDelimiters(sub));
    } catch (_) {}
  }

  return null;
}

function extractJsonFromText(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new AiServiceError('AI ไม่ได้ส่งข้อความกลับมา', 'EMPTY_RESPONSE', 502);
  }
  const trimmed = rawText.trim();

  try {
    return JSON.parse(trimmed);
  } catch (_) {}

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch (_) {}
  }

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
      } catch (_) {
        const cleaned = candidate.replace(/,\s*([}\]])/g, '$1');
        try {
          return JSON.parse(cleaned);
        } catch (_) {}
      }
    }
  }

  // Strategy C: Auto-repair truncated JSON (common on free-tier 1500-token cap)
  const repaired = repairTruncatedJson(trimmed);
  if (repaired && typeof repaired === 'object') {
    console.warn('[AI] Repaired truncated JSON cleanly!');
    return repaired;
  }

  throw new AiServiceError(
    'ไม่สามารถแปลงผลลัพธ์จาก AI เป็น JSON ได้ (กรุณาลองกดสร้างใหม่อีกครั้ง)',
    'JSON_PARSE_FAILED',
    502
  );
}

/**
 * Resolve AI provider.
 * Uses Claude or Gemini when API keys are set; seamlessly uses Built-in Free AI (Pollinations)
 * for text generation when no personal API key is configured!
 */
function resolveProvider(requestedProvider, { requireVision = false } = {}) {
  const settings = getSettings();
  const claudeKey = (settings.claudeApiKey || process.env.ANTHROPIC_API_KEY || '').trim();
  const geminiKey = (settings.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
  const groqKey = (settings.groqApiKey || process.env.GROQ_API_KEY || '').trim();

  if (requestedProvider === 'claude' && claudeKey) {
    return { provider: 'claude', apiKey: claudeKey, model: settings.claudeModel || 'claude-sonnet-4-20250514' };
  }
  if (requestedProvider === 'gemini' && geminiKey) {
    return { provider: 'gemini', apiKey: geminiKey, model: settings.geminiModel || 'gemini-2.5-flash' };
  }
  if (requestedProvider === 'groq' && groqKey && !requireVision) {
    return { provider: 'groq', apiKey: groqKey, model: 'llama-3.3-70b-versatile' };
  }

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
  if (groqKey && !requireVision) {
    return { provider: 'groq', apiKey: groqKey, model: 'llama-3.3-70b-versatile' };
  }

  if (requireVision) {
    throw new AiServiceError(
      'การวิเคราะห์รูปภาพอัตโนมัติต้องใช้ Gemini API Key (ขอฟรีได้ที่ aistudio.google.com/app/apikey) หรือ Claude API Key — แต่คุณสามารถพิมพ์ชื่อและจุดเด่นสินค้าในช่องขวาแล้วกดสร้างสคริปต์ฟรีได้ทันทีครับ',
      'NO_VISION_KEY',
      400
    );
  }

  // Zero-key Free AI Engine (Pollinations OpenAI-compatible text endpoint)
  return { provider: 'free-ai', apiKey: '', model: 'openai-fast' };
}

async function callGroqChat({ apiKey, model, systemPrompt, userPrompt, temperature = 0.7 }) {
  const messages = [];
  if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
  messages.push({ role: 'user', content: userPrompt });

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model,
      messages,
      temperature,
      response_format: { type: 'json_object' }
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new AiServiceError(`Groq API error (${res.status}): ${errText.slice(0, 250)}`, 'GROQ_ERROR', res.status);
  }

  const data = await res.json();
  const text = data.choices?.[0]?.message?.content || '';
  return { text, provider: 'groq', model };
}

async function callFreePollinations({ systemPrompt, userPrompt, temperature = 0.7 }) {
  const messages = [];
  if (systemPrompt) {
    messages.push({
      role: 'system',
      content: `${systemPrompt}\n\nIMPORTANT RULES FOR FREE TIER:\n1. Return ONLY valid JSON. Never include unescaped double quotes inside string values (use single quotes instead).\n2. Keep descriptions concise and punchy so the entire JSON fits cleanly within 1,350 tokens without truncation.`
    });
  }
  messages.push({ role: 'user', content: userPrompt });

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openai-fast',
        messages,
        temperature,
        response_format: { type: 'json_object' }
      })
    });

    if (res.ok) {
      const data = await res.json();
      const text = data.choices?.[0]?.message?.content || '';
      const finishReason = data.choices?.[0]?.finish_reason || '';
      if (!text) {
        throw new AiServiceError('AI ฟรีไม่ได้ส่งข้อความกลับมา กรุณาลองกดใหม่อีกครั้ง', 'EMPTY_RESPONSE', 502);
      }
      return {
        text,
        provider: finishReason === 'length'
          ? 'AI ฟรีในตัว (ตัดกระชับอัตโนมัติ — ใส่ Gemini Key ฟรีเพื่อยาวเต็มเรื่อง)'
          : 'AI ฟรีในตัว (ไม่ต้องใช้คีย์)',
        model: data.model || 'pollinations-free'
      };
    }

    const errText = await res.text();
    const waitMatch = errText.match(/Retry after (\d+)s/i);
    const waitSec = waitMatch ? Number(waitMatch[1]) : 10;

    if (attempt === 0 && (res.status === 402 || res.status === 429 || res.status === 503) && waitSec <= 16) {
      await new Promise((r) => setTimeout(r, (waitSec + 1) * 1000));
      continue;
    }

    throw new AiServiceError(
      `AI ฟรีในตัวติดคิวชั่วคราว กรุณารอประมาณ ${waitSec} วินาทีแล้วกดสร้างใหม่ (หรือใส่ Gemini API Key ฟรีในหน้า "⚙️ ตั้งค่า" เพื่อสร้างรัวๆ ไม่ต้องรอคิวครับ)`,
      'FREE_AI_RATE_LIMIT',
      429
    );
  }
}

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
  requireVision = false,
  temperature = 0.7,
  maxTokens = 8192
}) {
  const { provider, apiKey, model } = resolveProvider(requestedProvider, { requireVision });
  let result;

  if (provider === 'claude') {
    result = await callClaude({ apiKey, model, systemPrompt, userPrompt, imagePaths, maxTokens, temperature });
  } else if (provider === 'gemini') {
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
  } else if (provider === 'groq') {
    result = await callGroqChat({ apiKey, model, systemPrompt, userPrompt, temperature });
  } else {
    result = await callFreePollinations({ systemPrompt, userPrompt, temperature });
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
 * Free unlimited multilingual translation via Google Translate GTX (used when no LLM key is set, or as fast fallback).
 */
function mapLanguageToIso(langName) {
  const l = String(langName || 'thai').toLowerCase();
  if (l.includes('thai') || l.includes('ไทย') || l === 'th') return 'th';
  if (l.includes('eng') || l.includes('อังกฤษ') || l === 'en') return 'en';
  if (l.includes('chin') || l.includes('จีน') || l === 'zh') return 'zh-CN';
  if (l.includes('jap') || l.includes('ญี่ปุ่น') || l === 'ja') return 'ja';
  if (l.includes('kor') || l.includes('เกาหลี') || l === 'ko') return 'ko';
  if (l.includes('viet') || l.includes('เวียดนาม') || l === 'vi') return 'vi';
  if (l.includes('lao') || l.includes('ลาว') || l === 'lo') return 'lo';
  if (l.includes('fren') || l.includes('ฝรั่งเศส') || l === 'fr') return 'fr';
  if (l.includes('germ') || l.includes('เยอรมัน') || l === 'de') return 'de';
  if (l.includes('span') || l.includes('สเปน') || l === 'es') return 'es';
  if (l.includes('russ') || l.includes('รัสเซีย') || l === 'ru') return 'ru';
  if (l.includes('arab') || l.includes('อาหรับ') || l === 'ar') return 'ar';
  if (l.includes('burm') || l.includes('พม่า') || l === 'my') return 'my';
  if (l.includes('khmer') || l.includes('กัมพูชา') || l.includes('เขมร') || l === 'km') return 'km';
  if (l.includes('indo') || l.includes('อินโด') || l === 'id') return 'id';
  if (l.includes('malay') || l.includes('มาเลย์') || l === 'ms') return 'ms';
  if (/^[a-z]{2}(-[A-Za-z]{2})?$/.test(l.trim())) return l.trim();
  return 'th';
}

function detectSourceIso(text, hint) {
  if (hint && hint !== 'auto') {
    const mapped = mapLanguageToIso(hint);
    if (mapped) return mapped;
  }
  const s = String(text || '');
  if (/[\u0E00-\u0E7F]/.test(s)) return 'th';
  if (/[\u3040-\u30FF]/.test(s)) return 'ja';
  if (/[\uAC00-\uD7AF]/.test(s)) return 'ko';
  if (/[\u4E00-\u9FFF]/.test(s)) return 'zh-CN';
  if (/[\u0400-\u04FF]/.test(s)) return 'ru';
  if (/[\u0600-\u06FF]/.test(s)) return 'ar';
  if (/[\u0E80-\u0EFF]/.test(s)) return 'lo';
  return 'autodetect';
}

async function translateLineMyMemory(text, targetIso, sourceHint) {
  const srcIso = detectSourceIso(text, sourceHint);
  if (srcIso === targetIso) return text;
  const pair = `${srcIso}|${targetIso}`;
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 480))}&langpair=${encodeURIComponent(pair)}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`MyMemory ${res.status}`);
  const data = await res.json();
  const out = String(data?.responseData?.translatedText || '').trim();
  if (data.responseStatus === 200 && out && !out.includes('MYMEMORY WARNING')) {
    return out;
  }
  throw new Error('MyMemory empty or warning');
}

async function translateSegmentsFree(segments, targetLanguage, sourceLanguage = 'auto') {
  const tl = mapLanguageToIso(targetLanguage);
  const translated = segments.map((s) => ({ ...s, translatedText: String(s.text || '').trim() }));
  let usedProvider = 'Google Translate ฟรี (100+ ภาษา)';

  // Layer 1: Try Google Translate GTX batched
  let gtxSucceeded = false;
  const batchSize = 15;
  for (let i = 0; i < translated.length; i += batchSize) {
    const slice = translated.slice(i, i + batchSize);
    const nonEmpty = slice.filter((s) => s.translatedText.length > 0);
    if (nonEmpty.length === 0) continue;

    const joined = nonEmpty.map((s) => s.translatedText.replace(/\r?\n/g, ' ')).join('\n');
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(joined)}`;
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!res.ok) throw new Error(`GTX ${res.status}`);
      const json = await res.json();
      const fullOut = Array.isArray(json?.[0]) ? json[0].map((part) => part?.[0] || '').join('') : '';
      const lines = fullOut.split('\n').map((l) => l.trim());
      if (lines.length === nonEmpty.length && lines.some((l, idx) => l && l !== nonEmpty[idx].translatedText)) {
        nonEmpty.forEach((seg, idx) => {
          seg.translatedText = lines[idx] || seg.translatedText;
        });
        gtxSucceeded = true;
      } else {
        throw new Error('GTX returned unchanged/blocked output');
      }
    } catch (e) {
      // Layer 2: Cloud-safe MyMemory Free API (works reliably from Render Singapore!)
      usedProvider = 'MyMemory Translate ฟรี (รองรับออนไลน์ 24 ชม.)';
      for (const seg of nonEmpty) {
        try {
          seg.translatedText = await translateLineMyMemory(seg.text, tl, sourceLanguage);
        } catch (mmErr) {
          console.warn('[MyMemory warn]', mmErr.message);
        }
      }
    }
  }

  return {
    provider: gtxSucceeded ? 'Google Translate ฟรี (100+ ภาษา)' : usedProvider,
    model: `free-${tl}`,
    segments: translated
  };
}

/**
 * Transcribe audio file to timestamped segments using Gemini Audio OR Groq/OpenAI Whisper.
 * Throws code NO_STT_KEY when no server key is set so the browser automatically runs Free In-Browser Whisper!
 */
async function transcribeAudio(audioPath, { languageHint = 'auto', providerOverride = null } = {}) {
  const settings = getSettings();
  const sttProvider = providerOverride || settings.sttProvider || 'gemini';

  const groqKey = (settings.groqApiKey || process.env.GROQ_API_KEY || '').trim();
  const openaiKey = (settings.openaiApiKey || process.env.OPENAI_API_KEY || '').trim();
  const geminiKey = (settings.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();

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
    'ยังไม่ได้ใส่คีย์เซิร์ฟเวอร์ (ระบบจะสลับไปใช้ Whisper AI ฟรีในเบราว์เซอร์ให้อัตโนมัติ)',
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
  translateSegmentsFree,
  transcribeAudio,
  normalizeSegments
};
