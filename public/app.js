// State
let currentProject = null;
let allProjects = [];
let appSettings = {};
let directRefImageUrl = null;
let activePollingTask = null;

// Initialization
document.addEventListener('DOMContentLoaded', async () => {
  await loadSettings();
  await loadProjectsList();
  await loadHardwareInfo();
  await loadRecentOutputs();
});

// Toast notification
function showToast(msg, duration = 3000) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.remove('translate-y-20', 'opacity-0');
  setTimeout(() => {
    toast.classList.add('translate-y-20', 'opacity-0');
  }, duration);
}

// Tab Switching
function switchTab(tabId) {
  const tabs = ['studio', 'generator', 'dreamina', 'hardware', 'settings'];
  tabs.forEach(t => {
    const section = document.getElementById(`tab-${t}`);
    const btn = document.getElementById(`tab-btn-${t}`);
    if (section && btn) {
      if (t === tabId) {
        section.classList.remove('hidden');
        btn.classList.add('text-white', 'bg-blue-600', 'shadow-sm');
        btn.classList.remove('text-gray-400', 'hover:text-white');
      } else {
        section.classList.add('hidden');
        btn.classList.remove('text-white', 'bg-blue-600', 'shadow-sm');
        btn.classList.add('text-gray-400', 'hover:text-white');
      }
    }
  });
}

// -------------------------------------------------------------
// SETTINGS
// -------------------------------------------------------------
async function loadSettings() {
  try {
    const res = await fetch('/api/settings');
    appSettings = await res.json();
    document.getElementById('setting-gemini-key').value = appSettings.geminiApiKey || '';
    document.getElementById('setting-seedance-key').value = appSettings.seedanceApiKey || '';
    document.getElementById('setting-seedance-provider').value = appSettings.seedanceProvider || 'fal';
    document.getElementById('setting-default-duration').value = appSettings.defaultDuration || 10;
    document.getElementById('setting-default-culture').value = appSettings.defaultCulture || 'thai';
  } catch (err) {
    console.error('Failed to load settings:', err);
  }
}

async function saveSettings() {
  const payload = {
    geminiApiKey: document.getElementById('setting-gemini-key').value.trim(),
    seedanceApiKey: document.getElementById('setting-seedance-key').value.trim(),
    seedanceProvider: document.getElementById('setting-seedance-provider').value,
    defaultDuration: parseInt(document.getElementById('setting-default-duration').value) || 10,
    defaultCulture: document.getElementById('setting-default-culture').value
  };

  try {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      appSettings = data.settings;
      showToast('✅ บันทึกการตั้งค่าเรียบร้อยแล้ว');
    }
  } catch (err) {
    showToast('❌ ไม่สามารถบันทึกการตั้งค่าได้');
  }
}

// -------------------------------------------------------------
// HARDWARE
// -------------------------------------------------------------
async function loadHardwareInfo() {
  try {
    const res = await fetch('/api/hardware');
    const data = await res.json();
    // Rendered statically in template with dynamic verification
  } catch (err) {
    console.error('Failed to fetch hardware info:', err);
  }
}

// -------------------------------------------------------------
// PROJECTS MANAGEMENT
// -------------------------------------------------------------
async function loadProjectsList() {
  try {
    const res = await fetch('/api/projects');
    allProjects = await res.json();
    const selector = document.getElementById('project-selector');
    selector.innerHTML = '<option value="">-- เลือกโปรเจกต์ที่บันทึกไว้ --</option>';
    
    allProjects.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `${p.title} (${p.shots?.length || 0} ช็อต)`;
      selector.appendChild(opt);
    });

    if (allProjects.length > 0 && !currentProject) {
      loadSelectedProject(allProjects[0].id);
      selector.value = allProjects[0].id;
    }
  } catch (err) {
    console.error('Failed to load projects list:', err);
  }
}

async function loadSelectedProject(id) {
  if (!id) return;
  try {
    const res = await fetch(`/api/projects/${id}`);
    currentProject = await res.json();
    renderCurrentProject();
  } catch (err) {
    showToast('❌ ไม่พบโปรเจกต์');
  }
}

function renderCurrentProject() {
  if (!currentProject) return;

  document.getElementById('proj-title').textContent = currentProject.title;
  document.getElementById('proj-desc').textContent = currentProject.description || 'โครงการวิดีโอ Seedance 2.0';
  document.getElementById('proj-culture-badge').textContent = `วัฒนธรรม: ${currentProject.culture === 'thai' ? 'ไทยแท้ 100%' : currentProject.culture}`;
  document.getElementById('proj-ratio-badge').textContent = `${currentProject.aspectRatio || '16:9'}`;

  // Logline & Summary
  const synopsisBar = document.getElementById('project-synopsis-bar');
  if (currentProject.logline) {
    synopsisBar.classList.remove('hidden');
    document.getElementById('proj-logline').textContent = currentProject.logline;
  } else {
    synopsisBar.classList.add('hidden');
  }

  const shotCount = currentProject.shots?.length || 0;
  const totalDuration = currentProject.shots?.reduce((acc, s) => acc + (s.duration || 10), 0) || 0;
  document.getElementById('proj-shot-count').textContent = `${shotCount} ช็อต`;
  document.getElementById('proj-total-duration').textContent = `ความยาวรวม: ${totalDuration} วินาที`;

  document.getElementById('btn-add-shot').classList.remove('hidden');

  // Render Characters
  renderCharacters();

  // Render Shots
  renderShots();
}

function renderCharacters() {
  const container = document.getElementById('characters-container');
  const card = document.getElementById('character-sheet-card');
  if (!currentProject.characters || currentProject.characters.length === 0) {
    card.classList.add('hidden');
    return;
  }
  card.classList.remove('hidden');
  container.innerHTML = '';

  currentProject.characters.forEach((char, idx) => {
    const div = document.createElement('div');
    div.className = 'bg-gray-950 border border-gray-800 rounded-xl p-3 flex gap-3 items-center';
    div.innerHTML = `
      <div class="w-14 h-14 rounded-lg bg-gray-900 border border-gray-800 flex items-center justify-center text-xl flex-shrink-0 overflow-hidden relative group">
        ${char.imageUrl ? `<img src="${char.imageUrl}" class="w-full h-full object-cover">` : `👤`}
        <input type="file" id="char-file-${idx}" accept="image/*" class="hidden" onchange="uploadCharacterImage(event, ${idx})">
        <button onclick="document.getElementById('char-file-${idx}').click()" class="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 flex items-center justify-center text-xs text-cyan-400 transition-opacity">
          เปลี่ยนรูป
        </button>
      </div>
      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-1.5">
          <h4 class="text-xs font-bold text-white truncate">${char.name}</h4>
          <span class="text-[10px] text-cyan-400 font-mono">@Image${idx+1}</span>
        </div>
        <p class="text-[11px] text-gray-400 truncate mt-0.5">${char.appearance || char.role || ''}</p>
      </div>
    `;
    container.appendChild(div);
  });
}

async function uploadCharacterImage(event, charIndex) {
  const file = event.target.files[0];
  if (!file) return;

  const formData = new FormData();
  formData.append('file', file);

  try {
    showToast('กำลังอัปโหลดรูปตัวละคร...');
    const res = await fetch('/api/upload', { method: 'POST', body: formData });
    const data = await res.json();
    if (data.success) {
      currentProject.characters[charIndex].imageUrl = data.url;
      await saveCurrentProject();
      renderCharacters();
      showToast('✅ บันทึกรูปอ้างอิงตัวละครสำเร็จ');
    }
  } catch (err) {
    showToast('❌ อัปโหลดรูปล้มเหลว');
  }
}

function renderShots() {
  const container = document.getElementById('shots-container');
  const emptyState = document.getElementById('shots-empty-state');

  if (!currentProject.shots || currentProject.shots.length === 0) {
    container.innerHTML = '';
    container.appendChild(emptyState);
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  container.innerHTML = '';

  currentProject.shots.forEach((shot, idx) => {
    const card = document.createElement('div');
    card.className = 'bg-gray-900 border border-gray-800 rounded-2xl p-5 shadow-xl space-y-4';
    
    card.innerHTML = `
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-800 pb-3">
        <div class="flex items-center gap-2.5">
          <span class="w-8 h-8 rounded-lg bg-blue-950 text-blue-400 border border-blue-800 flex items-center justify-center font-bold text-sm">
            #${shot.shotIndex || (idx + 1)}
          </span>
          <div>
            <h4 class="text-sm font-bold text-white">${shot.title || `ช็อตที่ ${idx + 1}`}</h4>
            <span class="text-xs text-gray-400">${shot.camera || 'Cinematic shot'}</span>
          </div>
        </div>
        <div class="flex items-center gap-2 text-xs">
          <span class="px-2.5 py-1 rounded bg-gray-800 text-cyan-400 font-mono font-medium">${shot.duration || 10} วินาที</span>
          <button onclick="deleteShot(${idx})" class="p-1 text-gray-500 hover:text-red-400 transition-colors" title="ลบช็อตนี้">🗑️</button>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <!-- Visual & Prompt Info -->
        <div class="lg:col-span-7 space-y-3">
          <!-- Thai Narration -->
          <div class="bg-gray-950 p-3 rounded-xl border border-gray-800 text-xs space-y-1.5">
            <div class="flex items-center justify-between">
              <span class="text-gray-400 font-semibold">บทบรรยาย / บทพูด (ไทยแท้):</span>
              <div class="flex items-center gap-2">
                <button onclick="playShotSpeech('${escapeJs(shot.narrationTh)}')" class="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1 font-medium">
                  <span>🔊</span> ฟังเสียงพูด
                </button>
                ${shot.videoUrl ? `
                  <button onclick="voiceoverShotVideo(${idx})" class="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1 font-medium">
                    <span>🎙️</span> พากย์เสียงลงคลิปนี้
                  </button>
                ` : ''}
              </div>
            </div>
            <p class="text-gray-200 text-sm leading-relaxed">${shot.narrationTh || 'ไม่มีบทบรรยาย'}</p>
          </div>

          <!-- SFX & Audio -->
          <div class="flex items-center gap-2 text-xs text-gray-400">
            <span class="text-purple-400">🔊 เสียงสังเคราะห์:</span>
            <span>${shot.sfx || 'Ambient sound effects and atmospheric background'}</span>
          </div>

          <!-- Seedance Master Prompt -->
          <div>
            <div class="flex items-center justify-between mb-1">
              <span class="text-xs font-semibold uppercase tracking-wider text-cyan-400">Seedance 2.0 Master Prompt</span>
              <button onclick="copyToClipboard('${escapeJs(shot.seedancePrompt || shot.visualEn)}')" class="text-xs text-blue-400 hover:text-blue-300 font-medium flex items-center gap-1">
                📋 คัดลอก Prompt
              </button>
            </div>
            <div class="bg-gray-950 p-2.5 rounded-xl border border-gray-800 font-mono text-[11px] text-gray-300 leading-relaxed break-words">
              ${shot.seedancePrompt || shot.visualEn || 'Visual prompt'}
            </div>
          </div>

          <!-- Actions: Direct Generate & Dreamina -->
          <div class="flex flex-wrap items-center gap-2 pt-1">
            <button onclick="generateShotWithSeedance(${idx})" id="btn-gen-shot-${idx}" class="px-3.5 py-2 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-semibold rounded-lg shadow-md transition-all flex items-center gap-1.5">
              <span>⚡</span> สั่งเจนช็อตนี้ด้วย Seedance 2.0
            </button>
            <button onclick="copyAndOpenDreamina('${escapeJs(shot.seedancePrompt || shot.visualEn)}')" class="px-3.5 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs font-medium rounded-lg border border-gray-700 transition-all flex items-center gap-1.5">
              <span>✨</span> คัดลอกไปทำใน Dreamina ฟรี
            </button>
          </div>
        </div>

        <!-- Video Player or Dropzone Slot -->
        <div class="lg:col-span-5 flex flex-col justify-center">
          <div class="aspect-video bg-gray-950 border border-gray-800 rounded-xl overflow-hidden relative flex items-center justify-center group" id="shot-video-box-${idx}">
            ${shot.videoUrl ? `
              <video src="${shot.videoUrl}" controls playsinline preload="auto" class="w-full h-full object-cover"></video>
            ` : `
              <div class="text-center p-4">
                <div class="w-10 h-10 rounded-full bg-gray-900 border border-gray-800 flex items-center justify-center text-xl mx-auto mb-2 text-gray-600">📽️</div>
                <p class="text-xs text-gray-500 mb-2">ยังไม่มีวิดีโอสำหรับช็อตนี้</p>
                <input type="file" id="shot-video-input-${idx}" accept="video/mp4" class="hidden" onchange="uploadShotVideo(event, ${idx})">
                <button onclick="document.getElementById('shot-video-input-${idx}').click()" class="px-2.5 py-1 bg-gray-800 hover:bg-gray-700 text-[11px] text-gray-300 rounded border border-gray-700 transition-all">
                  📥 นำเข้าไฟล์ MP4 ที่เจนมา
                </button>
              </div>
            `}
            <div id="shot-loader-${idx}" class="absolute inset-0 bg-gray-950/90 flex flex-col items-center justify-center p-4 hidden">
              <div class="w-8 h-8 border-3 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin mb-2"></div>
              <span class="text-xs text-cyan-400 font-medium" id="shot-loader-text-${idx}">กำลังเจนวิดีโอ...</span>
            </div>
          </div>
        </div>
      </div>
    `;

    container.appendChild(card);
  });
}

function escapeJs(str) {
  if (!str) return '';
  return str.replace(/'/g, "\\'").replace(/"/g, '&quot;').replace(/\n/g, ' ');
}

function copyToClipboard(text) {
  navigator.clipboard.writeText(text);
  showToast('📋 คัดลอก Prompt ลงคลิปบอร์ดแล้ว');
}

function copyAndOpenDreamina(promptText) {
  copyToClipboard(promptText);
  window.open('https://dreamina.capcut.com', '_blank');
}

async function uploadShotVideo(event, shotIndex) {
  const file = event.target.files[0];
  if (!file) return;

  const formData = new FormData();
  formData.append('video', file);

  try {
    showToast('กำลังนำเข้าไฟล์วิดีโอ...');
    const res = await fetch('/api/import-video', { method: 'POST', body: formData });
    const data = await res.json();
    if (data.success) {
      currentProject.shots[shotIndex].videoUrl = data.url;
      await saveCurrentProject();
      renderShots();
      showToast('✅ นำเข้าวิดีโอเข้าช็อตสำเร็จ');
    }
  } catch (err) {
    showToast('❌ นำเข้าวิดีโอล้มเหลว');
  }
}

async function generateShotWithSeedance(shotIndex) {
  const shot = currentProject.shots[shotIndex];
  if (!shot) return;

  const loader = document.getElementById(`shot-loader-${shotIndex}`);
  const loaderText = document.getElementById(`shot-loader-text-${shotIndex}`);
  if (loader) loader.classList.remove('hidden');

  // Collect character reference image if available
  const imageUrls = [];
  if (currentProject.characters && currentProject.characters.length > 0) {
    currentProject.characters.forEach(c => {
      if (c.imageUrl) imageUrls.push(window.location.origin + c.imageUrl);
    });
  }

  try {
    const res = await fetch('/api/seedance/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: shot.seedancePrompt || shot.visualEn,
        image_urls: imageUrls,
        duration: shot.duration || 10,
        aspect_ratio: currentProject.aspectRatio || '16:9',
        projectId: currentProject.id,
        shotIndex: shotIndex
      })
    });
    const data = await res.json();
    if (data.success) {
      showToast(data.message);
      pollShotTask(data.taskId, shotIndex);
    } else {
      if (loader) loader.classList.add('hidden');
      showToast('❌ ไม่สามารถเริ่มการเจนได้');
    }
  } catch (err) {
    if (loader) loader.classList.add('hidden');
    showToast('❌ เกิดข้อผิดพลาด');
  }
}

async function pollShotTask(taskId, shotIndex) {
  const loader = document.getElementById(`shot-loader-${shotIndex}`);
  const loaderText = document.getElementById(`shot-loader-text-${shotIndex}`);

  let attempts = 0;
  const interval = setInterval(async () => {
    attempts++;
    try {
      const res = await fetch(`/api/seedance/status/${taskId}`);
      const task = await res.json();

      if (loaderText) {
        loaderText.textContent = `Seedance 2.0 กำลังสร้าง... (${task.progress}%)`;
      }

      if (task.status === 'completed') {
        clearInterval(interval);
        if (loader) loader.classList.add('hidden');
        currentProject.shots[shotIndex].videoUrl = task.videoUrl;
        await saveCurrentProject();
        renderShots();
        showToast('🎬 สร้างวิดีโอช็อตนี้สำเร็จแล้ว!');
        loadRecentOutputs();
      } else if (task.status === 'failed') {
        clearInterval(interval);
        if (loader) loader.classList.add('hidden');
        showToast(`❌ สร้างไม่สำเร็จ: ${task.error || 'Unknown error'}`);
      } else if (attempts > 120) {
        clearInterval(interval);
        if (loader) loader.classList.add('hidden');
        showToast('❌ หมดเวลาการรอประมวลผล');
      }
    } catch (e) {
      console.error(e);
    }
  }, 2000);
}

async function deleteShot(idx) {
  if (!confirm('ยืนยันลบช็อตนี้หรือไม่?')) return;
  currentProject.shots.splice(idx, 1);
  await saveCurrentProject();
  renderShots();
}

async function addNewShotToCurrentProject() {
  if (!currentProject) return;
  const nextIdx = (currentProject.shots?.length || 0) + 1;
  const newShot = {
    shotIndex: nextIdx,
    duration: currentProject.durationPerShot || 10,
    title: `ช็อตที่ ${nextIdx}`,
    camera: 'Cinematic medium shot, smooth slow motion',
    visualEn: `Ultra realistic 8K footage, natural lighting and authentic cinematic motion.`,
    narrationTh: `ช็อตที่ ${nextIdx} ดำเนินเรื่องราวต่อเนื่อง`,
    sfx: 'Ambient sound effects',
    seedancePrompt: `[Shot ${nextIdx}: 10s] Cinematic medium shot. Natural lighting, 8K ultra realistic textures. Synchronized ambient audio.`
  };
  currentProject.shots = currentProject.shots || [];
  currentProject.shots.push(newShot);
  await saveCurrentProject();
  renderShots();
}

async function saveCurrentProject() {
  if (!currentProject) return;
  try {
    await fetch(`/api/projects/${currentProject.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(currentProject)
    });
  } catch (e) {
    console.error('Failed to save project:', e);
  }
}

// -------------------------------------------------------------
// MODALS: NEW PROJECT & AI DIRECTOR
// -------------------------------------------------------------
function openNewProjectModal() {
  document.getElementById('modal-new-project').classList.remove('hidden');
}
function closeNewProjectModal() {
  document.getElementById('modal-new-project').classList.add('hidden');
}

async function submitNewProject() {
  const title = document.getElementById('modal-proj-title').value.trim();
  const culture = document.getElementById('modal-proj-culture').value;
  const aspectRatio = document.getElementById('modal-proj-ratio').value;
  const durationPerShot = parseInt(document.getElementById('modal-proj-duration').value) || 10;

  if (!title) {
    showToast('กรุณาระบุชื่อเรื่อง');
    return;
  }

  try {
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, culture, aspectRatio, durationPerShot })
    });
    const newProj = await res.json();
    closeNewProjectModal();
    await loadProjectsList();
    loadSelectedProject(newProj.id);
    document.getElementById('project-selector').value = newProj.id;
    showToast('✅ สร้างโปรเจกต์ใหม่เรียบร้อยแล้ว');
  } catch (err) {
    showToast('❌ ไม่สามารถสร้างโปรเจกต์ได้');
  }
}

function openAiDirectorModal() {
  if (!currentProject) {
    openNewProjectModal();
    return;
  }
  document.getElementById('modal-ai-director').classList.remove('hidden');
}
function closeAiDirectorModal() {
  document.getElementById('modal-ai-director').classList.add('hidden');
}

async function submitAiDirector() {
  const prompt = document.getElementById('modal-director-prompt').value.trim();
  const numShots = parseInt(document.getElementById('modal-director-shots').value) || 4;
  const durationPerShot = parseInt(document.getElementById('modal-director-duration').value) || 10;

  if (!prompt) {
    showToast('กรุณาระบุแนวคิดหรือพล็อตเรื่อง');
    return;
  }

  const btn = document.getElementById('btn-submit-director');
  btn.innerHTML = '<span>⏳</span> กำลังแต่งบท...';
  btn.disabled = true;

  try {
    const res = await fetch('/api/generate/story', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        culture: currentProject.culture || 'thai',
        numShots,
        durationPerShot,
        aspectRatio: currentProject.aspectRatio || '16:9'
      })
    });
    const data = await res.json();
    if (data.success && data.story) {
      currentProject.logline = data.story.logline;
      currentProject.characters = data.story.characters || [];
      currentProject.shots = data.story.shots || [];
      await saveCurrentProject();
      closeAiDirectorModal();
      renderCurrentProject();
      showToast('🪄 AI แต่งบทและวางช็อตสำเร็จแล้ว!');
    }
  } catch (err) {
    showToast('❌ เกิดข้อผิดพลาดในการแต่งบท');
  } finally {
    btn.innerHTML = '<span>🪄</span> เริ่มสร้างบท & ไทม์ไลน์';
    btn.disabled = false;
  }
}

// -------------------------------------------------------------
// TAB 2: DIRECT GENERATOR
// -------------------------------------------------------------
function insertCameraPrompt(text) {
  const area = document.getElementById('gen-prompt');
  area.value = area.value ? `${area.value}\n${text}.` : `${text}.`;
  showToast('เพิ่มคำสั่งมุมกล้องแล้ว');
}

async function handleDirectRefUpload(event) {
  const file = event.target.files[0];
  if (!file) return;

  const formData = new FormData();
  formData.append('file', file);

  try {
    showToast('กำลังอัปโหลดรูปอ้างอิง...');
    const res = await fetch('/api/upload', { method: 'POST', body: formData });
    const data = await res.json();
    if (data.success) {
      directRefImageUrl = data.url;
      const previewBox = document.getElementById('gen-ref-preview');
      previewBox.innerHTML = `<img src="${data.url}" class="w-full h-full object-cover">`;
      showToast('✅ อัปโหลดรูปอ้างอิงสำเร็จ (@Image1)');
    }
  } catch (err) {
    showToast('❌ อัปโหลดรูปล้มเหลว');
  }
}

let currentAudioPlayer = null;

// Test and play Thai speech
async function testPlayThaiSpeech() {
  const text = document.getElementById('gen-speech-text').value.trim() || document.getElementById('gen-prompt').value.trim();
  if (!text) {
    showToast('กรุณาพิมพ์ข้อความที่ต้องการให้พูด');
    return;
  }
  showToast('🔊 กำลังสังเคราะห์เสียงพูดภาษาไทย...');
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    const data = await res.json();
    if (data.success && data.audioUrl) {
      if (currentAudioPlayer) currentAudioPlayer.pause();
      currentAudioPlayer = new Audio(data.audioUrl + '?t=' + Date.now());
      currentAudioPlayer.play();
      showToast('🔊 กำลังเล่นเสียงพูดภาษาไทย');
    }
  } catch (err) {
    showToast('❌ ไม่สามารถสร้างเสียงพูดได้');
  }
}

async function playShotSpeech(text) {
  if (!text) return;
  showToast('🔊 กำลังสังเคราะห์เสียงพูดไทย...');
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    const data = await res.json();
    if (data.success && data.audioUrl) {
      if (currentAudioPlayer) currentAudioPlayer.pause();
      currentAudioPlayer = new Audio(data.audioUrl + '?t=' + Date.now());
      currentAudioPlayer.play();
      showToast('🔊 กำลังเล่นเสียงบรรยายภาษาไทย');
    }
  } catch (e) {
    showToast('❌ ไม่สามารถเล่นเสียงได้');
  }
}

async function voiceoverShotVideo(shotIndex) {
  const shot = currentProject.shots[shotIndex];
  if (!shot || !shot.videoUrl) return;

  const text = shot.narrationTh;
  if (!text) {
    showToast('ไม่มีบทบรรยายภาษาไทยสำหรับช็อตนี้');
    return;
  }

  showToast('🎙️ กำลังพากย์เสียงภาษาไทยลงในวิดีโอ...');
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, videoUrl: shot.videoUrl })
    });
    const data = await res.json();
    if (data.success && data.mergedVideoUrl) {
      currentProject.shots[shotIndex].videoUrl = data.mergedVideoUrl;
      await saveCurrentProject();
      renderShots();
      showToast('✅ พากย์เสียงไทยลงในคลิปเรียบร้อยแล้ว!');
    }
  } catch (e) {
    showToast('❌ พากย์เสียงไม่สำเร็จ');
  }
}

async function startDirectGeneration() {
  const prompt = document.getElementById('gen-prompt').value.trim();
  const speech_text = document.getElementById('gen-speech-text').value.trim();
  const duration = parseInt(document.getElementById('gen-duration').value) || 10;
  const aspect_ratio = document.getElementById('gen-ratio').value;
  const generate_audio = document.getElementById('gen-audio').value === 'true';

  if (!prompt && !speech_text) {
    showToast('กรุณากรอก Prompt หรือบทพูดก่อนเริ่มสร้าง');
    return;
  }

  const imageUrls = directRefImageUrl ? [window.location.origin + directRefImageUrl] : [];

  // Show loading box
  const loadingBox = document.getElementById('gen-loading-box');
  const progressBar = document.getElementById('gen-progress-bar');
  const progressText = document.getElementById('gen-progress-text');
  const player = document.getElementById('gen-video-player');
  const actionsBox = document.getElementById('gen-actions-box');
  const statusBadge = document.getElementById('gen-status-badge');

  loadingBox.classList.remove('hidden');
  player.classList.add('hidden');
  actionsBox.classList.add('hidden');
  statusBadge.textContent = 'กำลังประมวลผล...';
  progressBar.style.width = '10%';
  progressText.textContent = '10%';

  try {
    const res = await fetch('/api/seedance/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: prompt || 'วิดีโอภาพยนตร์',
        speech_text: speech_text || '',
        image_urls: imageUrls,
        duration,
        aspect_ratio,
        generate_audio
      })
    });
    const data = await res.json();
    if (data.success) {
      showToast(data.message);
      pollDirectTask(data.taskId);
    } else {
      loadingBox.classList.add('hidden');
      showToast('❌ ไม่สามารถสร้างงานได้');
    }
  } catch (err) {
    loadingBox.classList.add('hidden');
    showToast('❌ เกิดข้อผิดพลาด');
  }
}

async function pollDirectTask(taskId) {
  const loadingBox = document.getElementById('gen-loading-box');
  const progressBar = document.getElementById('gen-progress-bar');
  const progressText = document.getElementById('gen-progress-text');
  const player = document.getElementById('gen-video-player');
  const placeholder = document.getElementById('gen-video-placeholder');
  const actionsBox = document.getElementById('gen-actions-box');
  const statusBadge = document.getElementById('gen-status-badge');

  let attempts = 0;
  const interval = setInterval(async () => {
    attempts++;
    try {
      const res = await fetch(`/api/seedance/status/${taskId}`);
      const task = await res.json();

      progressBar.style.width = `${task.progress}%`;
      progressText.textContent = `${task.progress}%`;

      if (task.status === 'completed') {
        clearInterval(interval);
        loadingBox.classList.add('hidden');
        placeholder.classList.add('hidden');
        player.classList.remove('hidden');
        actionsBox.classList.remove('hidden');
        statusBadge.textContent = 'เจนเสร็จสิ้น';

        // Set video source with cache buster to completely prevent black screen
        player.src = `${task.videoUrl}?t=${Date.now()}`;
        player.load();
        player.play().catch(e => {
          console.log('Autoplay prevented, click play to watch', e);
        });

        document.getElementById('btn-download-video').href = task.videoUrl;
        document.getElementById('gen-meta-duration').textContent = `${task.duration} วินาที`;
        document.getElementById('gen-meta-date').textContent = new Date().toLocaleTimeString();

        showToast('🎬 สร้างวิดีโอพร้อมเสียงพากย์ไทยสำเร็จแล้ว!');
        loadRecentOutputs();
      } else if (task.status === 'failed') {
        clearInterval(interval);
        loadingBox.classList.add('hidden');
        statusBadge.textContent = 'ล้มเหลว';
        showToast(`❌ สร้างไม่สำเร็จ: ${task.error}`);
      } else if (attempts > 120) {
        clearInterval(interval);
        loadingBox.classList.add('hidden');
        statusBadge.textContent = 'หมดเวลา';
        showToast('❌ หมดเวลารอผลลัพธ์');
      }
    } catch (e) {
      console.error(e);
    }
  }, 1500);
}

async function loadRecentOutputs() {
  try {
    const res = await fetch('/api/outputs');
    const files = await res.json();
    const list = document.getElementById('recent-outputs-list');
    if (!list) return;

    if (files.length === 0) {
      list.innerHTML = '<span class="text-gray-600 italic">ยังไม่มีไฟล์ใน outputs/</span>';
      return;
    }

    list.innerHTML = '';
    files.slice(0, 5).forEach(f => {
      const item = document.createElement('div');
      item.className = 'flex items-center justify-between p-2 rounded bg-gray-950 border border-gray-800 text-[11px]';
      item.innerHTML = `
        <span class="text-gray-300 truncate max-w-[180px] font-mono">${f.filename}</span>
        <div class="flex items-center gap-2">
          <a href="${f.url}" target="_blank" class="text-cyan-400 hover:underline">ดูวิดีโอ</a>
          <a href="${f.url}" download class="text-blue-400 hover:underline">ดาวน์โหลด</a>
        </div>
      `;
      list.appendChild(item);
    });
  } catch (err) {
    console.error(err);
  }
}

// -------------------------------------------------------------
// TAB 3: DREAMINA DROPZONE
// -------------------------------------------------------------
async function handleDreaminaVideoUpload(event) {
  const file = event.target.files[0];
  if (!file) return;

  const formData = new FormData();
  formData.append('video', file);

  try {
    showToast('กำลังนำเข้าไฟล์วิดีโอจาก Dreamina...');
    const res = await fetch('/api/import-video', { method: 'POST', body: formData });
    const data = await res.json();
    if (data.success) {
      showToast('✅ บันทึกวิดีโอลงในโฟลเดอร์ outputs/ สำเร็จ');
      loadRecentOutputs();
      switchTab('studio');
    }
  } catch (err) {
    showToast('❌ นำเข้าวิดีโอล้มเหลว');
  }
}
