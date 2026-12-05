// Global state shared across modules
window.StudioState = {
  settings: {},
  voices: [],
  activeAudio: null,
  jsonImportTarget: null,
  hasServerAiKey: false
};

document.addEventListener('DOMContentLoaded', async () => {
  await loadVoices();
  await loadGlobalSettings();
  await refreshApiStatus();
  if (typeof cat1UpdateCalc === 'function') cat1UpdateCalc();
  if (typeof cat2Recalc === 'function') cat2Recalc();
});

function showToast(message, isError = false, duration = 3800) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.className = `fixed bottom-5 right-5 z-50 max-w-md px-4 py-3 rounded-xl text-xs font-medium shadow-2xl transition-all duration-300 ${
    isError
      ? 'bg-rose-950 border border-rose-600 text-rose-100'
      : 'bg-slate-800 border border-cyan-600/60 text-white'
  }`;
  requestAnimationFrame(() => {
    el.classList.remove('translate-y-24', 'opacity-0');
  });
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => {
    el.classList.add('translate-y-24', 'opacity-0');
  }, duration);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function copyText(text, label = 'ข้อความ') {
  try {
    await navigator.clipboard.writeText(String(text || ''));
    showToast(`📋 คัดลอก${label}เรียบร้อยแล้ว`);
  } catch (err) {
    const ta = document.createElement('textarea');
    ta.value = String(text || '');
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast(`📋 คัดลอก${label}เรียบร้อยแล้ว`);
  }
}

function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob(['\uFEFF' + content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function formatSec(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const r = (s % 60).toFixed(1).padStart(4, '0');
  return `${m}:${r}`;
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.code = data.code;
    err.data = data;
    throw err;
  }
  return data;
}

function setBtnLoading(btnId, isLoading, loadingText = '⏳ กำลังประมวลผล...') {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  if (isLoading) {
    btn.dataset.origHtml = btn.innerHTML;
    btn.innerHTML = loadingText;
    btn.disabled = true;
    btn.classList.add('opacity-70', 'cursor-wait');
  } else {
    if (btn.dataset.origHtml) btn.innerHTML = btn.dataset.origHtml;
    btn.disabled = false;
    btn.classList.remove('opacity-70', 'cursor-wait');
  }
}

// ============================================================================
// NAVIGATION
// ============================================================================
function switchModule(modId) {
  document.querySelectorAll('.module-panel').forEach((el) => el.classList.add('hidden'));
  document.querySelectorAll('.nav-item').forEach((el) => el.classList.remove('active'));

  const panel = document.getElementById(`mod-${modId}`);
  const nav = document.getElementById(`nav-${modId}`);
  if (panel) panel.classList.remove('hidden');
  if (nav) nav.classList.add('active');

  if (modId === 'outputs') loadOutputsLibrary();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ============================================================================
// SETTINGS & VOICES
// ============================================================================
async function loadVoices() {
  try {
    const data = await apiJson('/api/tts/voices');
    window.StudioState.voices = data.voices || [];
    document.querySelectorAll('.voice-select').forEach((sel) => {
      const currentVal = sel.value;
      sel.innerHTML = window.StudioState.voices
        .map((v) => `<option value="${escapeHtml(v.id)}">${escapeHtml(v.label)}</option>`)
        .join('');
      if (currentVal) sel.value = currentVal;
    });
  } catch (err) {
    console.error('Failed to load voices:', err);
  }
}

async function loadGlobalSettings() {
  try {
    let s = await apiJson('/api/settings');
    // Restore saved personal settings from browser localStorage if server restarted (e.g., Render free tier)
    try {
      const localSaved = JSON.parse(localStorage.getItem('creator_studio_settings') || 'null');
      if (localSaved && (!s.claudeApiKey && !s.geminiApiKey && !s.groqApiKey) && (localSaved.claudeApiKey || localSaved.geminiApiKey || localSaved.groqApiKey)) {
        const synced = await apiJson('/api/settings', { method: 'POST', body: JSON.stringify(localSaved) });
        s = synced.settings || { ...s, ...localSaved };
      }
    } catch (_) {}
    window.StudioState.settings = s;
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el && val !== undefined && val !== null) el.value = val;
    };
    setVal('set-provider', s.preferredProvider);
    setVal('set-stt', s.sttProvider);
    setVal('set-claude-key', s.claudeApiKey);
    setVal('set-claude-model', s.claudeModel);
    setVal('set-gemini-key', s.geminiApiKey);
    setVal('set-gemini-model', s.geminiModel);
    setVal('set-groq-key', s.groqApiKey);
    setVal('set-openai-key', s.openaiApiKey);
    setVal('set-voice', s.defaultVoice);
    setVal('set-el-key', s.elevenLabsApiKey);
    setVal('set-el-voice', s.elevenLabsVoiceId);

    setVal('c1-channel', s.militaryChannelName || 'หลอนแค่นี้หรอ');
    setVal('c1-slogan', s.militarySlogan || 'โลกมันเครียด อย่าไปซีเรียสกับมัน');
    setVal('c2-cta', s.movieOutroCta);
    setVal('c6-voice', s.defaultVoice || 'th-TH-NiwatNeural');
  } catch (err) {
    console.error('Failed to load settings:', err);
  }
}

async function saveGlobalSettings() {
  const payload = {
    preferredProvider: document.getElementById('set-provider').value,
    sttProvider: document.getElementById('set-stt').value,
    claudeApiKey: document.getElementById('set-claude-key').value.trim(),
    claudeModel: document.getElementById('set-claude-model').value.trim() || 'claude-sonnet-4-20250514',
    geminiApiKey: document.getElementById('set-gemini-key').value.trim(),
    geminiModel: document.getElementById('set-gemini-model').value.trim() || 'gemini-2.5-flash',
    groqApiKey: document.getElementById('set-groq-key').value.trim(),
    openaiApiKey: document.getElementById('set-openai-key').value.trim(),
    defaultVoice: document.getElementById('set-voice').value,
    elevenLabsApiKey: document.getElementById('set-el-key').value.trim(),
    elevenLabsVoiceId: document.getElementById('set-el-voice').value.trim()
  };

  try {
    localStorage.setItem('creator_studio_settings', JSON.stringify(payload));
    const res = await apiJson('/api/settings', { method: 'POST', body: JSON.stringify(payload) });
    window.StudioState.settings = res.settings;
    await refreshApiStatus();
    showToast('✅ บันทึกการตั้งค่า API & เสียงพากย์เรียบร้อยแล้ว');
  } catch (err) {
    showToast('❌ บันทึกไม่สำเร็จ: ' + err.message, true);
  }
}

async function refreshApiStatus() {
  try {
    const h = await apiJson('/api/health');
    window.StudioState.hasServerAiKey = Boolean(h.hasClaudeKey || h.hasGeminiKey || h.hasGroqKey);
    const pill = document.getElementById('api-status-pill');
    if (!pill) return;
    if (h.hasClaudeKey && h.hasGeminiKey) {
      pill.textContent = 'Claude + Gemini พร้อม';
      pill.className = 'px-2 py-0.5 text-[10px] rounded-full bg-emerald-950 text-emerald-300 border border-emerald-700 font-semibold';
    } else if (h.hasClaudeKey) {
      pill.textContent = 'Claude พร้อม';
      pill.className = 'px-2 py-0.5 text-[10px] rounded-full bg-emerald-950 text-emerald-300 border border-emerald-700 font-semibold';
    } else if (h.hasGeminiKey) {
      pill.textContent = 'Gemini พร้อม';
      pill.className = 'px-2 py-0.5 text-[10px] rounded-full bg-cyan-950 text-cyan-300 border border-cyan-700 font-semibold';
    } else if (h.hasGroqKey) {
      pill.textContent = 'Groq พร้อม';
      pill.className = 'px-2 py-0.5 text-[10px] rounded-full bg-cyan-950 text-cyan-300 border border-cyan-700 font-semibold';
    } else {
      pill.textContent = '● AI ฟรีพร้อมใช้';
      pill.className = 'px-2 py-0.5 text-[10px] rounded-full bg-emerald-950 text-emerald-300 border border-emerald-700 font-semibold';
    }
  } catch (_) {}
}

// ============================================================================
// BROWSER-DIRECT FREE AI & TRANSLATION (AVOIDS RENDER SHARED DATACENTER IP 429!)
// ============================================================================
function mapLangIsoClient(langName) {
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
  return 'th';
}

async function browserFreeTranslateSegments(segments, targetLanguage) {
  const tl = mapLangIsoClient(targetLanguage);
  const out = segments.map((s) => ({ ...s, translatedText: String(s.text || '').trim() }));

  // Batched Google Translate GTX directly from the user's clean home IP (CORS ACAO: *)
  const batchSize = 15;
  for (let i = 0; i < out.length; i += batchSize) {
    const slice = out.slice(i, i + batchSize).filter((s) => s.translatedText.length > 0);
    if (slice.length === 0) continue;
    const joined = slice.map((s) => s.translatedText.replace(/\r?\n/g, ' ')).join('\n');
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(joined)}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('GTX ' + res.status);
      const json = await res.json();
      const fullOut = Array.isArray(json?.[0]) ? json[0].map((p) => p?.[0] || '').join('') : '';
      const lines = fullOut.split('\n').map((l) => l.trim());
      if (lines.length === slice.length) {
        slice.forEach((seg, idx) => {
          seg.translatedText = lines[idx] || seg.translatedText;
        });
        continue;
      }
      throw new Error('Line count mismatch');
    } catch (_) {
      // Fallback per-line via MyMemory directly from browser (CORS ACAO: *)
      for (const seg of slice) {
        try {
          const r2 = await fetch(
            `https://api.mymemory.translated.net/get?q=${encodeURIComponent(seg.text.slice(0, 480))}&langpair=autodetect|${encodeURIComponent(tl)}`
          );
          if (r2.ok) {
            const j2 = await r2.json();
            if (j2?.responseStatus === 200 && j2?.responseData?.translatedText) {
              seg.translatedText = j2.responseData.translatedText.trim();
            }
          }
        } catch (__) {}
      }
    }
  }
  return {
    provider: 'Google Translate ฟรี (เชื่อมต่อตรง 100+ ภาษา)',
    targetLanguage,
    segments: out
  };
}

async function browserFreeGenerateJson(promptEndpoint, payload) {
  // 1. Get exact structured prompt from our server
  const pRes = await apiJson(promptEndpoint, { method: 'POST', body: JSON.stringify(payload) });
  const fullPrompt = pRes.fullPrompt || '';
  if (!fullPrompt) throw new Error('ไม่สามารถเตรียม Prompt ได้');

  // 2. Call Pollinations directly from user's own browser IP (avoids Render shared datacenter IP 429!)
  const messages = [
    {
      role: 'system',
      content:
        'You are an expert Thai video script director. Return ONLY valid JSON matching the requested schema. Never include unescaped double quotes inside JSON strings. Keep descriptions concise and complete so the JSON fits within 1,350 tokens without truncation.'
    },
    { role: 'user', content: fullPrompt }
  ];

  let rawText = '';
  let modelName = 'openai-fast';
  let wasTruncated = false;

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openai-fast',
        messages,
        temperature: 0.7,
        response_format: { type: 'json_object' }
      })
    });

    if (res.ok) {
      const data = await res.json();
      rawText = data.choices?.[0]?.message?.content || '';
      modelName = data.model || 'pollinations-free';
      wasTruncated = data.choices?.[0]?.finish_reason === 'length';
      break;
    }

    const errTxt = await res.text();
    const waitMatch = errTxt.match(/Retry after (\d+)s/i);
    const waitSec = waitMatch ? Number(waitMatch[1]) : 15;
    if (attempt === 0 && waitSec <= 16) {
      showToast(`⏳ AI ฟรีขอพัก ${waitSec} วินาที กำลังลองให้อัตโนมัติ...`);
      await new Promise((r) => setTimeout(r, (waitSec + 1) * 1000));
      continue;
    }
    throw new Error(
      `AI ฟรีจำกัด 1 ครั้งทุก 45 วินาที (รออีก ${waitSec} วิแล้วกดใหม่ หรือขอ Gemini API Key ฟรี 20 วิในหน้า "⚙️ ตั้งค่า" เพื่อสร้างรัวๆ ไม่ต้องรอครับ)`
    );
  }

  // 3. Parse & auto-repair JSON via our server's rock-solid parser
  const parsed = await apiJson('/api/parse-json', { method: 'POST', body: JSON.stringify({ rawText }) });
  return {
    data: parsed.data,
    provider: wasTruncated
      ? 'AI ฟรีในตัว (กระชับอัตโนมัติ — ใส่ Gemini Key ฟรีเพื่อเต็มความยาว)'
      : 'AI ฟรีในตัว (เชื่อมต่อตรงไม่ต้องใช้คีย์)',
    model: modelName
  };
}

// ============================================================================
// QUICK VOICE SYNTHESIS HELPER
// ============================================================================
async function synthesizeAndPlay(text, voice, rate = '+0%') {
  if (!text || !text.trim()) {
    showToast('ไม่มีข้อความสำหรับสร้างเสียงพากย์', true);
    return null;
  }
  showToast('🎙️ กำลังสร้างเสียงพากย์ AI (Edge-TTS)...');
  const data = await apiJson('/api/tts/synthesize', {
    method: 'POST',
    body: JSON.stringify({
      text,
      voice: voice || window.StudioState.settings.defaultVoice || 'th-TH-NiwatNeural',
      rate
    })
  });
  if (window.StudioState.activeAudio) {
    window.StudioState.activeAudio.pause();
  }
  const audio = new Audio(`${data.url}?t=${Date.now()}`);
  window.StudioState.activeAudio = audio;
  audio.play().catch(() => {});
  showToast(`🔊 สร้างเสียงเสร็จแล้ว (${data.durationSec} วินาที • ${data.engine})`);
  return data;
}

// ============================================================================
// JOB POLLING HELPER (FFmpeg async tasks)
// ============================================================================
function pollJob(jobId, onProgress, onDone, onError) {
  const timer = setInterval(async () => {
    try {
      const job = await apiJson(`/api/jobs/${jobId}`);
      if (onProgress) onProgress(job.progress || 10, job.message || 'กำลังประมวลผล...');
      if (job.status === 'completed') {
        clearInterval(timer);
        if (onDone) onDone(job.result);
      } else if (job.status === 'failed') {
        clearInterval(timer);
        if (onError) onError(new Error(job.error || 'ประมวลผลไม่สำเร็จ'));
      }
    } catch (err) {
      clearInterval(timer);
      if (onError) onError(err);
    }
  }, 1200);
}

// ============================================================================
// OUTPUTS LIBRARY
// ============================================================================
async function loadOutputsLibrary() {
  const grid = document.getElementById('outputs-grid');
  if (!grid) return;
  try {
    const files = await apiJson('/api/outputs');
    if (files.length === 0) {
      grid.innerHTML = `<div class="col-span-full glass-card rounded-2xl p-10 text-center text-xs text-slate-400">ยังไม่มีไฟล์วิดีโอหรือเสียงที่สร้างในเครื่อง</div>`;
      return;
    }
    grid.innerHTML = files
      .map(
        (f) => `
      <div class="glass-card rounded-2xl p-4 space-y-3 flex flex-col justify-between">
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-mono text-cyan-300 truncate">${escapeHtml(f.filename)}</span>
            <span class="text-[10px] text-slate-400 shrink-0">${formatBytes(f.size)}</span>
          </div>
          ${
            f.type === 'video'
              ? `<video src="${escapeHtml(f.url)}" controls preload="metadata" class="w-full aspect-video rounded-xl bg-black"></video>`
              : f.type === 'audio'
              ? `<audio src="${escapeHtml(f.url)}" controls class="w-full mt-2"></audio>`
              : `<div class="p-4 rounded-xl bg-slate-950 text-center text-xs text-slate-400">ไฟล์ซับไตเติล .SRT</div>`
          }
        </div>
        <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
          <a href="${escapeHtml(f.url)}" download class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold">💾 ดาวน์โหลด</a>
          <button onclick="deleteOutputFile('${escapeHtml(f.filename)}')" class="px-2.5 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 text-[11px]">🗑️ ลบ</button>
        </div>
      </div>`
      )
      .join('');
  } catch (err) {
    grid.innerHTML = `<div class="col-span-full text-xs text-rose-400">โหลดคลังไฟล์ไม่สำเร็จ: ${escapeHtml(err.message)}</div>`;
  }
}

async function deleteOutputFile(filename) {
  if (!confirm(`ต้องการลบไฟล์ ${filename} หรือไม่?`)) return;
  await apiJson(`/api/outputs/${encodeURIComponent(filename)}`, { method: 'DELETE' });
  showToast('🗑️ ลบไฟล์แล้ว');
  loadOutputsLibrary();
}

// ============================================================================
// UNIVERSAL PROMPT-COPY / JSON-IMPORT MODAL
// ============================================================================
function openPromptPreviewModal(title, promptText) {
  window.StudioState.jsonImportTarget = null;
  document.getElementById('json-modal-title').textContent = title;
  document.getElementById('json-modal-desc').textContent =
    'คัดลอก Master Prompt นี้ไปวางใน Claude.ai หรือ Gemini แล้วนำผลลัพธ์ JSON กลับมากดปุ่ม "📥 วาง JSON" เพื่อจัดหน้าและใช้งานต่อในสตูดิโอได้ทันที!';
  document.getElementById('json-modal-text').value = promptText;
  document.getElementById('json-modal-copy-btn').classList.remove('hidden');
  document.getElementById('json-modal-apply-btn').classList.add('hidden');
  const modal = document.getElementById('json-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function openJsonImportModal(target) {
  window.StudioState.jsonImportTarget = target;
  document.getElementById('json-modal-title').textContent = '📥 วางผลลัพธ์ JSON จาก Claude / Gemini';
  document.getElementById('json-modal-desc').textContent =
    'วางข้อความทั้งหมดที่ Claude หรือ Gemini ตอบกลับมา (มี ```json ครอบก็ได้ ระบบจะดึง JSON ออกให้อัตโนมัติ)';
  document.getElementById('json-modal-text').value = '';
  document.getElementById('json-modal-copy-btn').classList.add('hidden');
  document.getElementById('json-modal-apply-btn').classList.remove('hidden');
  const modal = document.getElementById('json-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function closeJsonModal() {
  const modal = document.getElementById('json-modal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function copyModalText() {
  copyText(document.getElementById('json-modal-text').value, ' Master Prompt ');
}

async function applyImportedJson() {
  const rawText = document.getElementById('json-modal-text').value.trim();
  if (!rawText) {
    showToast('กรุณาวางข้อความ JSON ก่อนกดยืนยัน', true);
    return;
  }
  try {
    const res = await apiJson('/api/parse-json', { method: 'POST', body: JSON.stringify({ rawText }) });
    const target = window.StudioState.jsonImportTarget;
    closeJsonModal();

    if (target === 'cat1' && typeof cat1RenderData === 'function') {
      cat1RenderData(res.data, 'นำเข้าจาก Claude/JSON');
    } else if (target === 'cat2_step1' && typeof cat2ApplyStep1 === 'function') {
      cat2ApplyStep1(res.data);
    } else if (target === 'cat2_step2' && typeof cat2ApplyStep2 === 'function') {
      cat2ApplyStep2(res.data);
    } else if (target === 'cat2_step3' && typeof cat2ApplyStep3 === 'function') {
      cat2ApplyStep3(res.data);
    } else if (target === 'cat3' && typeof cat3RenderScript === 'function') {
      cat3RenderScript(res.data, 'นำเข้าจาก Claude/JSON');
    } else if (target === 'cat6' && typeof cat6ApplyPlan === 'function') {
      cat6ApplyPlan(res.data);
    }
    showToast('✅ นำเข้าข้อมูล JSON สู่สตูดิโอเรียบร้อยแล้ว!');
  } catch (err) {
    showToast('❌ ' + err.message, true);
  }
}
