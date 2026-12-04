const fs = require('fs');
const https = require('https');
const path = require('path');
const { execFile } = require('child_process');
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
const ffprobePath = require('ffprobe-static').path;
const { getSettings, OUTPUTS_DIR } = require('./storage');

const VOICE_CATALOG = [
  { id: 'th-TH-NiwatNeural', label: 'ไทย (ชาย - นิวัฒน์ ทุ้มจริงจัง เหมาะช่องทหาร/หนัง)', lang: 'th' },
  { id: 'th-TH-PremwadeeNeural', label: 'ไทย (หญิง - เปรมวดี ชัดใส เหมาะเล่าเรื่อง/ขายของ)', lang: 'th' },
  { id: 'en-US-GuyNeural', label: 'English US (Male - Guy)', lang: 'en' },
  { id: 'en-US-JennyNeural', label: 'English US (Female - Jenny)', lang: 'en' },
  { id: 'zh-CN-YunxiNeural', label: 'จีนกลาง (ชาย - Yunxi)', lang: 'zh' },
  { id: 'zh-CN-XiaoxiaoNeural', label: 'จีนกลาง (หญิง - Xiaoxiao)', lang: 'zh' },
  { id: 'ja-JP-KeitaNeural', label: 'ญี่ปุ่น (ชาย - Keita)', lang: 'ja' },
  { id: 'ja-JP-NanamiNeural', label: 'ญี่ปุ่น (หญิง - Nanami)', lang: 'ja' },
  { id: 'ko-KR-InJoonNeural', label: 'เกาหลี (ชาย - InJoon)', lang: 'ko' },
  { id: 'ko-KR-SunHiNeural', label: 'เกาหลี (หญิง - SunHi)', lang: 'ko' },
  { id: 'vi-VN-NamMinhNeural', label: 'เวียดนาม (ชาย - NamMinh)', lang: 'vi' },
  { id: 'vi-VN-HoaiMyNeural', label: 'เวียดนาม (หญิง - HoaiMy)', lang: 'vi' },
  { id: 'lo-LA-ChanthavongNeural', label: 'ลาว (ชาย - Chanthavong)', lang: 'lo' },
  { id: 'lo-LA-KeomanyNeural', label: 'ลาว (หญิง - Keomany)', lang: 'lo' },
  { id: 'fr-FR-HenriNeural', label: 'ฝรั่งเศส (ชาย - Henri)', lang: 'fr' },
  { id: 'fr-FR-DeniseNeural', label: 'ฝรั่งเศส (หญิง - Denise)', lang: 'fr' },
  { id: 'es-ES-AlvaroNeural', label: 'สเปน (ชาย - Alvaro)', lang: 'es' },
  { id: 'de-DE-ConradNeural', label: 'เยอรมัน (ชาย - Conrad)', lang: 'de' },
  { id: 'ru-RU-DmitryNeural', label: 'รัสเซีย (ชาย - Dmitry)', lang: 'ru' },
  { id: 'ar-SA-HamedNeural', label: 'อาหรับ (ชาย - Hamed)', lang: 'ar' }
];

function getDefaultVoiceForLanguage(targetLang) {
  const lower = (targetLang || 'thai').toLowerCase();
  if (lower.includes('thai') || lower.includes('ไทย') || lower === 'th') return 'th-TH-NiwatNeural';
  if (lower.includes('eng') || lower.includes('อังกฤษ') || lower === 'en') return 'en-US-GuyNeural';
  if (lower.includes('chin') || lower.includes('จีน') || lower === 'zh') return 'zh-CN-YunxiNeural';
  if (lower.includes('jap') || lower.includes('ญี่ปุ่น') || lower === 'ja') return 'ja-JP-KeitaNeural';
  if (lower.includes('kor') || lower.includes('เกาหลี') || lower === 'ko') return 'ko-KR-SunHiNeural';
  if (lower.includes('viet') || lower.includes('เวียดนาม') || lower === 'vi') return 'vi-VN-HoaiMyNeural';
  if (lower.includes('lao') || lower.includes('ลาว') || lower === 'lo') return 'lo-LA-ChanthavongNeural';
  if (lower.includes('fren') || lower.includes('ฝรั่งเศส') || lower === 'fr') return 'fr-FR-HenriNeural';
  if (lower.includes('span') || lower.includes('สเปน') || lower === 'es') return 'es-ES-AlvaroNeural';
  if (lower.includes('germ') || lower.includes('เยอรมัน') || lower === 'de') return 'de-DE-ConradNeural';
  if (lower.includes('russ') || lower.includes('รัสเซีย') || lower === 'ru') return 'ru-RU-DmitryNeural';
  if (lower.includes('arab') || lower.includes('อาหรับ') || lower === 'ar') return 'ar-SA-HamedNeural';
  return 'th-TH-NiwatNeural';
}

function probeAudioDuration(filePath) {
  return new Promise((resolve) => {
    execFile(
      ffprobePath,
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
      (err, stdout) => {
        if (err) return resolve(0);
        const val = parseFloat(String(stdout).trim());
        resolve(Number.isFinite(val) ? Number(val.toFixed(2)) : 0);
      }
    );
  });
}

function splitLongText(text, maxChars = 600) {
  const cleaned = String(text || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const chunks = [];
  let remaining = cleaned;
  while (remaining.length > maxChars) {
    let splitIdx = remaining.lastIndexOf(' ', maxChars);
    if (splitIdx < maxChars * 0.4) splitIdx = maxChars;
    chunks.push(remaining.slice(0, splitIdx).trim());
    remaining = remaining.slice(splitIdx).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

function synthesizeEdgeChunk(text, voice, rate = '+0%', pitch = '+0Hz') {
  return new Promise(async (resolve, reject) => {
    const tts = new MsEdgeTTS({ connectionTimeoutMs: 15000, synthesisTimeoutMs: 45000 });
    try {
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      const safeText = text.replace(/[<>&]/g, ' ');
      const { audioStream } = tts.toStream(safeText, { rate, pitch });
      const buffers = [];
      audioStream.on('data', (chunk) => buffers.push(chunk));
      audioStream.on('end', () => {
        try {
          tts.close();
        } catch (_) {}
        resolve(Buffer.concat(buffers));
      });
      audioStream.on('error', (err) => {
        try {
          tts.close();
        } catch (_) {}
        reject(err);
      });
    } catch (err) {
      try {
        tts.close();
      } catch (_) {}
      reject(err);
    }
  });
}

function fetchGoogleTtsChunk(chunk, langCode = 'th') {
  return new Promise((resolve, reject) => {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(chunk)}&tl=${encodeURIComponent(langCode)}&client=tw-ob`;
    https
      .get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
        if (res.statusCode !== 200) return reject(new Error(`Google TTS status ${res.statusCode}`));
        const buffers = [];
        res.on('data', (d) => buffers.push(d));
        res.on('end', () => resolve(Buffer.concat(buffers)));
      })
      .on('error', reject);
  });
}

async function synthesizeElevenLabs(text, destPath, apiKey, voiceId) {
  const targetVoice = voiceId || '21m00Tcm4TlvDq8ikWAM';
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(targetVoice)}`, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg'
    },
    body: JSON.stringify({
      text,
      model_id: 'eleven_multilingual_v2',
      voice_settings: { stability: 0.5, similarity_boost: 0.75 }
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`ElevenLabs error (${res.status}): ${errText.slice(0, 200)}`);
  }
  const arrayBuf = await res.arrayBuffer();
  fs.writeFileSync(destPath, Buffer.from(arrayBuf));
}

/**
 * Synthesize speech to an MP3 file in OUTPUTS_DIR (or custom destPath).
 */
async function synthesizeSpeech(
  text,
  {
    voice,
    rate,
    pitch,
    engine = 'edge', // 'edge' | 'elevenlabs'
    destPath = null,
    filenamePrefix = 'voice'
  } = {}
) {
  const settings = getSettings();
  const cleanText = String(text || '').trim();
  if (!cleanText) {
    throw new Error('ไม่มีข้อความสำหรับสร้างเสียงพากย์');
  }

  const finalVoice = voice || settings.defaultVoice || 'th-TH-NiwatNeural';
  const finalRate = rate || settings.defaultVoiceRate || '+0%';
  const finalPitch = pitch || settings.defaultVoicePitch || '+0Hz';

  const filename = `${filenamePrefix}_${Date.now()}_${Math.floor(Math.random() * 10000)}.mp3`;
  const targetPath = destPath || path.join(OUTPUTS_DIR, filename);

  // Optional ElevenLabs Pro engine
  if (engine === 'elevenlabs' && settings.elevenLabsApiKey) {
    await synthesizeElevenLabs(cleanText, targetPath, settings.elevenLabsApiKey, settings.elevenLabsVoiceId);
    const durationSec = await probeAudioDuration(targetPath);
    return {
      filePath: targetPath,
      filename: path.basename(targetPath),
      url: `/outputs/${path.basename(targetPath)}`,
      durationSec,
      engine: 'elevenlabs',
      voice: settings.elevenLabsVoiceId || 'default'
    };
  }

  // Primary Free Engine: Microsoft Edge Neural TTS
  try {
    const chunks = splitLongText(cleanText, 550);
    const buffers = [];
    for (const chunk of chunks) {
      const buf = await synthesizeEdgeChunk(chunk, finalVoice, finalRate, finalPitch);
      buffers.push(buf);
    }
    fs.writeFileSync(targetPath, Buffer.concat(buffers));
    const durationSec = await probeAudioDuration(targetPath);
    return {
      filePath: targetPath,
      filename: path.basename(targetPath),
      url: `/outputs/${path.basename(targetPath)}`,
      durationSec,
      engine: 'edge-tts',
      voice: finalVoice
    };
  } catch (edgeErr) {
    console.warn('[TTS] Edge-TTS failed, attempting Google TTS fallback:', edgeErr.message);
    const langCode = finalVoice.slice(0, 2).toLowerCase() || 'th';
    const smallChunks = splitLongText(cleanText.replace(/[()[\]:;"'\\/]/g, ' '), 80);
    const buffers = [];
    for (const chunk of smallChunks) {
      const buf = await fetchGoogleTtsChunk(chunk, langCode);
      buffers.push(buf);
    }
    fs.writeFileSync(targetPath, Buffer.concat(buffers));
    const durationSec = await probeAudioDuration(targetPath);
    return {
      filePath: targetPath,
      filename: path.basename(targetPath),
      url: `/outputs/${path.basename(targetPath)}`,
      durationSec,
      engine: 'google-tts-fallback',
      voice: langCode
    };
  }
}

module.exports = {
  VOICE_CATALOG,
  getDefaultVoiceForLanguage,
  probeAudioDuration,
  synthesizeSpeech
};
