// Global state shared across modules
window.StudioState = {
  settings: {},
  voices: [],
  activeAudio: null,
  jsonImportTarget: null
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
    const s = await apiJson('/api/settings');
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
    } else {
      pill.textContent = '● AI ฟรีพร้อมใช้';
      pill.className = 'px-2 py-0.5 text-[10px] rounded-full bg-emerald-950 text-emerald-300 border border-emerald-700 font-semibold';
    }
  } catch (_) {}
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
