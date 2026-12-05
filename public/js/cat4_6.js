// ============================================================================
// FREE IN-BROWSER WHISPER AI (ZERO API KEY, ZERO SERVER RAM)
// ============================================================================
window._whisperTranscriber = null;

function decodePcm16WavToFloat32(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  // Locate 'data' chunk in WAV header
  let offset = 12;
  while (offset + 8 <= view.byteLength) {
    const id =
      String.fromCharCode(view.getUint8(offset)) +
      String.fromCharCode(view.getUint8(offset + 1)) +
      String.fromCharCode(view.getUint8(offset + 2)) +
      String.fromCharCode(view.getUint8(offset + 3));
    const size = view.getUint32(offset + 4, true);
    if (id === 'data') {
      const start = offset + 8;
      const samples = Math.min(Math.floor(size / 2), Math.floor((view.byteLength - start) / 2));
      const out = new Float32Array(samples);
      for (let i = 0; i < samples; i++) {
        out[i] = view.getInt16(start + i * 2, true) / 32768.0;
      }
      return out;
    }
    offset += 8 + size;
  }
  // Fallback skip standard 44-byte header
  const samples = Math.floor((view.byteLength - 44) / 2);
  const out = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    out[i] = view.getInt16(44 + i * 2, true) / 32768.0;
  }
  return out;
}

function mapWhisperLang(hint) {
  const l = String(hint || 'auto').toLowerCase();
  if (!l || l === 'auto') return null;
  if (l === 'th' || l.includes('thai')) return 'thai';
  if (l === 'en' || l.includes('eng')) return 'english';
  if (l === 'zh' || l.includes('chin')) return 'chinese';
  if (l === 'ja' || l.includes('jap')) return 'japanese';
  if (l === 'ko' || l.includes('kor')) return 'korean';
  if (l === 'fr' || l.includes('fren')) return 'french';
  if (l === 'es' || l.includes('span')) return 'spanish';
  return null;
}

async function runBrowserWhisperSTT(filename, languageHint, onStatus) {
  onStatus('⏳ กำลังดึงเสียงจากวิดีโอ (16kHz)...');
  const wavRes = await fetch('/api/cat4/extract-wav', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename })
  });
  if (!wavRes.ok) {
    const err = await wavRes.json().catch(() => ({}));
    throw new Error(err.error || 'ไม่สามารถดึงเสียงจากวิดีโอได้');
  }
  const wavBuf = await wavRes.arrayBuffer();
  const audioFloat32 = decodePcm16WavToFloat32(wavBuf);

  if (!window._whisperTranscriber) {
    onStatus('⏳ โหลดโมเดล Whisper ฟรีครั้งแรก (~30 วิ)...');
    const { pipeline, env } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1');
    env.allowLocalModels = false;
    const loadModel = async (modelId) =>
      await pipeline('automatic-speech-recognition', modelId, {
        dtype: 'q8',
        device: 'wasm',
        progress_callback: (p) => {
          if (p && p.status === 'progress' && typeof p.progress === 'number') {
            onStatus(`⏳ โหลด Whisper ฟรี ${Math.round(p.progress)}%`);
          }
        }
      });
    try {
      window._whisperTranscriber = await loadModel('onnx-community/whisper-base');
    } catch (e1) {
      console.warn('whisper-base failed, trying whisper-tiny:', e1);
      onStatus('⏳ สลับโหลดโมเดล Whisper ขนาดเล็ก...');
      window._whisperTranscriber = await loadModel('onnx-community/whisper-tiny');
    }
  }

  onStatus('🎙️ Whisper AI กำลังฟังและถอดข้อความ...');
  const lang = mapWhisperLang(languageHint);
  const opts = {
    return_timestamps: true,
    chunk_length_s: 30,
    stride_length_s: 5,
    task: 'transcribe'
  };
  if (lang) opts.language = lang;

  const out = await window._whisperTranscriber(audioFloat32, opts);
  const rawChunks = Array.isArray(out.chunks) && out.chunks.length > 0 ? out.chunks : [{ text: out.text || '', timestamp: [0, 5] }];
  const segments = rawChunks
    .filter((c) => c && String(c.text || '').trim().length > 0)
    .map((c, idx) => {
      const start = Number(c.timestamp?.[0] ?? idx * 3);
      const end = Number(c.timestamp?.[1] ?? start + 3);
      return {
        id: idx + 1,
        start: Number(Math.max(0, start).toFixed(2)),
        end: Number(Math.max(start + 0.5, end).toFixed(2)),
        speaker: 'ผู้พูด',
        text: String(c.text || '').trim()
      };
    });

  if (segments.length === 0) {
    throw new Error('ถอดเสียงเสร็จแล้วแต่ไม่พบคำพูดชัดเจนในคลิปนี้ (อาจเป็นคลิปดนตรี/เสียงเบา สามารถกด "+ เพิ่มบรรทัด" หรือใส่ Gemini API Key ฟรีในหน้าตั้งค่าได้ครับ)');
  }

  return {
    provider: 'Whisper AI ฟรีในเบราว์เซอร์ (ไม่ต้องใช้คีย์)',
    fullText: String(out.text || segments.map((s) => s.text).join(' ')).trim(),
    segments
  };
}

// ============================================================================
// MODULE 4: วิเคราะห์คลิป ถอดวิดีโอเป็นข้อความ & ตัดต่อ
// ============================================================================
window.Cat4State = {
  filename: null,
  url: null,
  probe: null,
  segments: [] // [{ id, start, end, text, keep: true }]
};

async function cat4UploadVideo(event) {
  const file = event.target.files[0];
  if (!file) return;
  const form = new FormData();
  form.append('file', file);
  showToast('📹 กำลังอัปโหลดวิดีโอ...');
  try {
    const res = await fetch('/api/media/upload', { method: 'POST', body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed');

    window.Cat4State.filename = data.filename;
    window.Cat4State.url = data.url;
    window.Cat4State.probe = data.probe;

    const p = data.probe || {};
    document.getElementById('c4-file-meta').textContent = `${data.originalName} (${p.duration || 0}วิ • ${p.width || 0}x${p.height || 0})`;
    const player = document.getElementById('c4-player');
    player.src = `${data.url}?t=${Date.now()}`;
    player.classList.remove('hidden');
    showToast('✅ อัปโหลดวิดีโอเรียบร้อย พร้อมถอดเสียงหรือตัดต่อได้เลย');
  } catch (err) {
    showToast('❌ ' + err.message, true);
  }
  event.target.value = '';
}

async function cat4Transcribe() {
  if (!window.Cat4State.filename) return showToast('กรุณาอัปโหลดวิดีโอก่อนครับ', true);
  setBtnLoading('btn-c4-stt', true, '⏳ กำลังถอดเสียง...');
  const lang = document.getElementById('c4-lang').value;
  try {
    let res;
    try {
      res = await apiJson('/api/cat4/transcribe', {
        method: 'POST',
        body: JSON.stringify({
          filename: window.Cat4State.filename,
          languageHint: lang
        })
      });
    } catch (serverErr) {
      if (serverErr.code === 'NO_STT_KEY') {
        showToast('🎙️ สลับใช้ Whisper AI ฟรีในเบราว์เซอร์อัตโนมัติ (ไม่ต้องใช้ API Key)');
        res = await runBrowserWhisperSTT(window.Cat4State.filename, lang, (msg) => {
          const btn = document.getElementById('btn-c4-stt');
          if (btn) btn.textContent = msg;
        });
      } else {
        throw serverErr;
      }
    }
    window.Cat4State.segments = (res.segments || []).map((s) => ({ ...s, keep: true }));
    document.getElementById('c4-fulltext').value = res.fullText || '';
    cat4RenderSegments();
    showToast(`✅ ถอดเสียงสำเร็จ (${res.segments.length} ประโยค • ${res.provider})`);
  } catch (err) {
    showToast('❌ ' + err.message, true, 6500);
  } finally {
    setBtnLoading('btn-c4-stt', false);
  }
}

async function cat4ParseSrt() {
  const srtText = document.getElementById('c4-srt-paste').value.trim();
  if (!srtText) return showToast('กรุณาวางข้อความ .SRT ก่อนครับ', true);
  try {
    const res = await apiJson('/api/cat4/parse-srt', { method: 'POST', body: JSON.stringify({ srtText }) });
    window.Cat4State.segments = (res.segments || []).map((s) => ({ ...s, keep: true }));
    document.getElementById('c4-fulltext').value = res.fullText || '';
    cat4RenderSegments();
    showToast(`✅ นำเข้าซับ ${res.segments.length} ช่วงเวลาเรียบร้อย`);
  } catch (err) {
    showToast('❌ ' + err.message, true);
  }
}

function cat4RenderSegments() {
  const box = document.getElementById('c4-segments-list');
  const segs = window.Cat4State.segments || [];
  if (segs.length === 0) {
    box.innerHTML = `<div class="text-slate-500">ยังไม่มีช่วงเวลา — กดถอดเสียง หรือกด "+ เพิ่มช่วงเวลาตัดต่อเอง"</div>`;
    return;
  }
  box.innerHTML = segs
    .map(
      (s, i) => `
    <div class="flex flex-wrap items-center gap-2 p-2.5 rounded-xl border ${s.keep ? 'bg-slate-950 border-slate-800' : 'bg-rose-950/20 border-rose-900/40 opacity-55'}">
      <input type="checkbox" ${s.keep ? 'checked' : ''} onchange="cat4ToggleSeg(${i}, this.checked)" class="accent-sky-500 w-4 h-4" title="ติ๊กเพื่อเก็บท่อนนี้ไว้ในคลิป" />
      <button onclick="cat4Seek(${s.start})" class="px-2 py-1 rounded bg-slate-800 hover:bg-sky-800 text-[11px] font-mono text-sky-300 shrink-0" title="คลิกเพื่อข้ามไปดูวินาทีนี้">▶ ${formatSec(s.start)}</button>
      <input type="number" step="0.1" value="${s.start}" onchange="window.Cat4State.segments[${i}].start=Number(this.value)" class="w-16 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[11px] font-mono text-white" />
      <span class="text-slate-500">→</span>
      <input type="number" step="0.1" value="${s.end}" onchange="window.Cat4State.segments[${i}].end=Number(this.value)" class="w-16 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[11px] font-mono text-white" />
      <input type="text" value="${escapeHtml(s.text)}" oninput="window.Cat4State.segments[${i}].text=this.value; cat4SyncFulltext();" class="flex-1 min-w-[180px] bg-slate-900 border border-slate-800 rounded px-2.5 py-1 text-xs text-slate-100" />
      <button onclick="cat4DeleteSeg(${i})" class="text-slate-500 hover:text-rose-400 px-1">✕</button>
    </div>`
    )
    .join('');
}

function cat4ToggleSeg(idx, checked) {
  window.Cat4State.segments[idx].keep = checked;
  cat4RenderSegments();
  cat4SyncFulltext();
}

function cat4DeleteSeg(idx) {
  window.Cat4State.segments.splice(idx, 1);
  cat4RenderSegments();
  cat4SyncFulltext();
}

function cat4SyncFulltext() {
  const txt = window.Cat4State.segments
    .filter((s) => s.keep)
    .map((s) => s.text)
    .join(' ');
  document.getElementById('c4-fulltext').value = txt;
}

function cat4AddManualSegment() {
  const segs = window.Cat4State.segments;
  const lastEnd = segs.length > 0 ? Number(segs[segs.length - 1].end) : 0;
  const maxDur = window.Cat4State.probe?.duration || lastEnd + 5;
  segs.push({
    id: segs.length + 1,
    start: Number(lastEnd.toFixed(1)),
    end: Number(Math.min(maxDur, lastEnd + 5).toFixed(1)),
    text: `ช่วงที่ ${segs.length + 1}`,
    keep: true
  });
  cat4RenderSegments();
}

function cat4Seek(sec) {
  const player = document.getElementById('c4-player');
  if (player && !player.classList.contains('hidden')) {
    player.currentTime = Number(sec) || 0;
    player.play().catch(() => {});
  }
}

function cat4CopyText(withTime) {
  if (!withTime) {
    const txt = document.getElementById('c4-fulltext').value.trim();
    if (!txt) return showToast('ยังไม่มีข้อความให้คัดลอก', true);
    return copyText(txt, 'ข้อความล้วน');
  }
  const lines = window.Cat4State.segments
    .filter((s) => s.keep)
    .map((s) => `[${formatSec(s.start)} - ${formatSec(s.end)}] ${s.text}`)
    .join('\n');
  if (!lines) return showToast('ยังไม่มีช่วงเวลาให้คัดลอก', true);
  copyText(lines, 'ข้อความพร้อมเวลา');
}

function cat4DownloadSrt() {
  const segs = window.Cat4State.segments.filter((s) => s.keep);
  if (segs.length === 0) return showToast('ยังไม่มีข้อความสำหรับสร้าง .SRT', true);
  const toSrtTime = (sec) => {
    const t = Math.max(0, Number(sec) || 0);
    const h = String(Math.floor(t / 3600)).padStart(2, '0');
    const m = String(Math.floor((t % 3600) / 60)).padStart(2, '0');
    const s = String(Math.floor(t % 60)).padStart(2, '0');
    const ms = String(Math.floor((t - Math.floor(t)) * 1000)).padStart(3, '0');
    return `${h}:${m}:${s},${ms}`;
  };
  const srt = segs.map((s, i) => `${i + 1}\n${toSrtTime(s.start)} --> ${toSrtTime(s.end)}\n${s.text}\n`).join('\n');
  downloadTextFile('transcript.srt', srt);
  showToast('💾 ดาวน์โหลดไฟล์ transcript.srt เรียบร้อย');
}

async function cat4Analyze() {
  const fullText = document.getElementById('c4-fulltext').value.trim();
  if (!fullText) return showToast('กรุณาถอดเสียงหรือวางข้อความก่อนวิเคราะห์', true);
  setBtnLoading('btn-c4-analyze', true, '⏳ กำลังวิเคราะห์คลิป...');
  try {
    const payload = {
      fullText,
      segments: window.Cat4State.segments,
      durationSec: window.Cat4State.probe?.duration || 0
    };
    const res = window.StudioState.hasServerAiKey
      ? await apiJson('/api/cat4/analyze', { method: 'POST', body: JSON.stringify(payload) })
      : await browserFreeGenerateJson('/api/cat4/analyze/prompt', payload);
    const d = res.data || {};
    const box = document.getElementById('c4-analysis-box');
    box.classList.remove('hidden');
    box.innerHTML = `
      <div class="flex items-center justify-between">
        <span class="font-bold text-indigo-300">🧠 ผลวิเคราะห์โครงสร้างคลิป (${escapeHtml(res.provider)})</span>
        <button onclick="copyText(${JSON.stringify(d.summary + '\n\nHook: ' + d.hookAnalysis + '\n\nไอเดียต่อยอด: ' + d.repurposeIdea)}, 'ผลวิเคราะห์')" class="text-[11px] text-cyan-400">📋 คัดลอก</button>
      </div>
      <div><strong>สรุปแก่นเรื่อง:</strong> ${escapeHtml(d.summary || '')}</div>
      <div><strong>วิเคราะห์ Hook 3 วิแรก:</strong> ${escapeHtml(d.hookAnalysis || '')}</div>
      ${
        (d.keyTakeaways || []).length
          ? `<div><strong>จุดเด่น/ประเด็นสำคัญ:</strong><ul class="list-disc pl-5 mt-0.5">${d.keyTakeaways.map((k) => `<li>${escapeHtml(k)}</li>`).join('')}</ul></div>`
          : ''
      }
      <div class="text-emerald-300"><strong>💡 ไอเดียต่อยอดทำคลิปใหม่:</strong> ${escapeHtml(d.repurposeIdea || '')}</div>
    `;
    showToast('✅ วิเคราะห์โครงสร้างคลิปเสร็จแล้ว!');
  } catch (err) {
    showToast('❌ ' + err.message, true, 6000);
  } finally {
    setBtnLoading('btn-c4-analyze', false);
  }
}

async function cat4RenderCut() {
  if (!window.Cat4State.filename) return showToast('กรุณาอัปโหลดวิดีโอก่อนตัดต่อ', true);
  const keepSegments = window.Cat4State.segments.filter((s) => s.keep);
  if (keepSegments.length === 0) return showToast('กรุณาติ๊กเลือกอย่างน้อย 1 ช่วงเวลาที่ต้องการเก็บไว้', true);

  setBtnLoading('btn-c4-cut', true, '⏳ กำลังตัดต่อด้วย FFmpeg...');
  const outBox = document.getElementById('c4-cut-output');
  outBox.classList.remove('hidden');
  outBox.innerHTML = `<div class="p-4 rounded-xl bg-slate-950 border border-sky-700 processing-ring text-xs text-sky-300">⏳ กำลังตัดต่อและรวม ${keepSegments.length} ช่วงเวลาด้วย FFmpeg...</div>`;

  try {
    const burnSub = document.getElementById('c4-cut-burnsub').checked;
    const res = await apiJson('/api/cat4/cut', {
      method: 'POST',
      body: JSON.stringify({
        filename: window.Cat4State.filename,
        keepSegments,
        aspectRatio: document.getElementById('c4-cut-ratio').value,
        burnSegments: burnSub ? keepSegments : null,
        subStyle: { fontName: 'Leelawadee UI', fontSize: 42, textColor: '#FFFFFF', boxBackground: true }
      })
    });

    pollJob(
      res.jobId,
      (pct, msg) => {
        outBox.innerHTML = `<div class="p-4 rounded-xl bg-slate-950 border border-sky-700 text-xs text-sky-300">⏳ ${escapeHtml(msg)} (${pct}%)</div>`;
      },
      (result) => {
        setBtnLoading('btn-c4-cut', false);
        outBox.innerHTML = `
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-sm font-bold text-emerald-400">✅ ตัดต่อวิดีโอเรียบร้อยแล้ว! (${result.duration} วินาที • ${result.width}x${result.height})</span>
            <a href="${escapeHtml(result.url)}" download class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold">💾 ดาวน์โหลดวิดีโอที่ตัดแล้ว</a>
          </div>
          <video src="${escapeHtml(result.url)}?t=${Date.now()}" controls class="w-full max-w-2xl aspect-video rounded-xl bg-black border border-slate-700"></video>
        `;
        showToast('✅ ตัดต่อวิดีโอเสร็จเรียบร้อย!');
      },
      (err) => {
        setBtnLoading('btn-c4-cut', false);
        outBox.innerHTML = `<div class="p-3 rounded-xl bg-rose-950 border border-rose-700 text-xs text-rose-200">❌ ตัดต่อไม่สำเร็จ: ${escapeHtml(err.message)}</div>`;
      }
    );
  } catch (err) {
    setBtnLoading('btn-c4-cut', false);
    showToast('❌ ' + err.message, true);
  }
}

function cat4SendToCat5() {
  if (!window.Cat4State.filename) return showToast('ยังไม่มีวิดีโอในหมวด 4', true);
  window.Cat5State.filename = window.Cat4State.filename;
  window.Cat5State.url = window.Cat4State.url;
  window.Cat5State.probe = window.Cat4State.probe;
  window.Cat5State.segments = window.Cat4State.segments.filter((s) => s.keep).map((s, i) => ({
    id: i + 1,
    start: s.start,
    end: s.end,
    text: s.text,
    translatedText: ''
  }));
  document.getElementById('c5-file-meta').textContent = document.getElementById('c4-file-meta').textContent;
  const p5 = document.getElementById('c5-player');
  p5.src = `${window.Cat5State.url}?t=${Date.now()}`;
  p5.classList.remove('hidden');
  cat5RenderSegments();
  switchModule('cat5');
  showToast('🌐 ส่งวิดีโอและข้อความมาหมวด 5 เรียบร้อย! กดปุ่ม "แปลภาษาทั้งหมด" ได้เลย');
}

// ============================================================================
// MODULE 5: แปลภาษาจากวิดีโอ + ใส่ซับทุกภาษา + ปิดเสียงพูดต้นฉบับ
// ============================================================================
window.Cat5State = {
  filename: null,
  url: null,
  probe: null,
  segments: [] // [{ id, start, end, text, translatedText }]
};

async function cat5UploadVideo(event) {
  const file = event.target.files[0];
  if (!file) return;
  const form = new FormData();
  form.append('file', file);
  showToast('🎥 กำลังอัปโหลดวิดีโอ...');
  try {
    const res = await fetch('/api/media/upload', { method: 'POST', body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed');

    window.Cat5State.filename = data.filename;
    window.Cat5State.url = data.url;
    window.Cat5State.probe = data.probe;

    const p = data.probe || {};
    document.getElementById('c5-file-meta').textContent = `${data.originalName} (${p.duration || 0}วิ • ${p.width || 0}x${p.height || 0})`;
    const player = document.getElementById('c5-player');
    player.src = `${data.url}?t=${Date.now()}`;
    player.classList.remove('hidden');
    showToast('✅ อัปโหลดวิดีโอเรียบร้อย');
  } catch (err) {
    showToast('❌ ' + err.message, true);
  }
  event.target.value = '';
}

async function cat5Transcribe() {
  if (!window.Cat5State.filename) return showToast('กรุณาอัปโหลดวิดีโอก่อนถอดเสียง', true);
  setBtnLoading('btn-c5-stt', true, '⏳ กำลังถอดเสียง...');
  const lang = document.getElementById('c5-src-lang').value;
  try {
    let res;
    try {
      res = await apiJson('/api/cat4/transcribe', {
        method: 'POST',
        body: JSON.stringify({
          filename: window.Cat5State.filename,
          languageHint: lang
        })
      });
    } catch (serverErr) {
      if (serverErr.code === 'NO_STT_KEY') {
        showToast('🎙️ สลับใช้ Whisper AI ฟรีในเบราว์เซอร์อัตโนมัติ (ไม่ต้องใช้ API Key)');
        res = await runBrowserWhisperSTT(window.Cat5State.filename, lang, (msg) => {
          const btn = document.getElementById('btn-c5-stt');
          if (btn) btn.textContent = msg;
        });
      } else {
        throw serverErr;
      }
    }
    window.Cat5State.segments = (res.segments || []).map((s) => ({ ...s, translatedText: '' }));
    cat5RenderSegments();
    showToast(`✅ ถอดเสียงสำเร็จ (${res.segments.length} บรรทัด • ${res.provider}) — กด "2. แปลภาษาทั้งหมด" ต่อได้เลย`);
  } catch (err) {
    showToast('❌ ' + err.message, true, 6500);
  } finally {
    setBtnLoading('btn-c5-stt', false);
  }
}

async function cat5Translate() {
  if (window.Cat5State.segments.length === 0) return showToast('กรุณาถอดเสียงหรือเพิ่มบรรทัดซับก่อนแปลภาษา', true);
  setBtnLoading('btn-c5-trans', true, '⏳ กำลังแปลภาษา...');
  const targetLanguage = document.getElementById('c5-tgt-lang').value.trim() || 'Thai';
  try {
    let res;
    if (window.StudioState.hasServerAiKey) {
      res = await apiJson('/api/cat5/translate', {
        method: 'POST',
        body: JSON.stringify({
          segments: window.Cat5State.segments,
          sourceLanguage: document.getElementById('c5-src-lang').value,
          targetLanguage
        })
      });
    } else {
      // Translate directly from the user's clean browser IP (avoids Render cloud IP rate limits!)
      res = await browserFreeTranslateSegments(window.Cat5State.segments, targetLanguage);
    }
    window.Cat5State.segments = res.segments || [];
    cat5RenderSegments();
    showToast(`✅ แปลเป็น ${res.targetLanguage} สำเร็จ (${res.provider})`);
  } catch (err) {
    showToast('❌ ' + err.message, true, 6500);
  } finally {
    setBtnLoading('btn-c5-trans', false);
  }
}

function cat5RenderSegments() {
  const list = document.getElementById('c5-segments-list');
  const segs = window.Cat5State.segments || [];
  if (segs.length === 0) {
    list.innerHTML = `<div class="text-slate-500">ยังไม่มีบรรทัดซับ — กดถอดเสียง หรือกด "+ เพิ่มบรรทัด"</div>`;
    return;
  }
  list.innerHTML = segs
    .map(
      (s, i) => `
    <div class="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 text-[11px] font-mono">
          <span class="px-1.5 py-0.5 rounded bg-indigo-950 text-indigo-300 font-bold">#${i + 1}</span>
          <input type="number" step="0.1" value="${s.start}" onchange="window.Cat5State.segments[${i}].start=Number(this.value)" class="w-16 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-white" />
          <span class="text-slate-500">→</span>
          <input type="number" step="0.1" value="${s.end}" onchange="window.Cat5State.segments[${i}].end=Number(this.value)" class="w-16 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-white" />
        </div>
        <div class="flex items-center gap-2">
          <button onclick="copyText(window.Cat5State.segments[${i}].translatedText || window.Cat5State.segments[${i}].text, 'บรรทัดที่ ${i + 1}')" class="text-[11px] text-cyan-400 hover:underline">📋 คัดลอก</button>
          <button onclick="window.Cat5State.segments.splice(${i},1); cat5RenderSegments();" class="text-slate-500 hover:text-rose-400">✕</button>
        </div>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
        <input type="text" value="${escapeHtml(s.text)}" oninput="window.Cat5State.segments[${i}].text=this.value" placeholder="ข้อความต้นฉบับ" class="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-300" />
        <input type="text" value="${escapeHtml(s.translatedText || '')}" oninput="window.Cat5State.segments[${i}].translatedText=this.value" placeholder="คำแปลที่จะขึ้นซับบนวิดีโอ..." class="w-full bg-slate-900 border border-indigo-800/70 rounded-lg px-2.5 py-1.5 text-xs text-amber-200 font-medium" />
      </div>
    </div>`
    )
    .join('');
}

function cat5AddRow() {
  const segs = window.Cat5State.segments;
  const lastEnd = segs.length > 0 ? Number(segs[segs.length - 1].end) : 0;
  segs.push({
    id: segs.length + 1,
    start: Number(lastEnd.toFixed(1)),
    end: Number((lastEnd + 4).toFixed(1)),
    text: '',
    translatedText: ''
  });
  cat5RenderSegments();
}

function cat5Copy(mode) {
  const segs = window.Cat5State.segments;
  if (segs.length === 0) return showToast('ยังไม่มีข้อความให้คัดลอก', true);
  if (mode === 'translated') {
    const txt = segs.map((s) => s.translatedText || s.text).join('\n');
    return copyText(txt, 'คำแปลทั้งหมด');
  }
  const txt = segs.map((s) => `[${formatSec(s.start)}-${formatSec(s.end)}]\nต้นฉบับ: ${s.text}\nคำแปล: ${s.translatedText || ''}`).join('\n\n');
  copyText(txt, 'ข้อความ 2 ภาษา');
}

function cat5DownloadSrt() {
  const segs = window.Cat5State.segments;
  if (segs.length === 0) return showToast('ยังไม่มีซับให้ดาวน์โหลด', true);
  const toSrtTime = (sec) => {
    const t = Math.max(0, Number(sec) || 0);
    const h = String(Math.floor(t / 3600)).padStart(2, '0');
    const m = String(Math.floor((t % 3600) / 60)).padStart(2, '0');
    const s = String(Math.floor(t % 60)).padStart(2, '0');
    const ms = String(Math.floor((t - Math.floor(t)) * 1000)).padStart(3, '0');
    return `${h}:${m}:${s},${ms}`;
  };
  const srt = segs
    .map((s, i) => `${i + 1}\n${toSrtTime(s.start)} --> ${toSrtTime(s.end)}\n${s.translatedText || s.text}\n`)
    .join('\n');
  downloadTextFile('translated_subtitles.srt', srt);
  showToast('💾 ดาวน์โหลดไฟล์ซับ .SRT เรียบร้อย');
}

async function cat5RenderVideo() {
  if (!window.Cat5State.filename) return showToast('กรุณาอัปโหลดวิดีโอก่อนเรนเดอร์', true);
  setBtnLoading('btn-c5-render', true, '⏳ กำลังเรนเดอร์วิดีโอแปลภาษา...');
  const outBox = document.getElementById('c5-render-output');
  outBox.classList.remove('hidden');
  outBox.innerHTML = `<div class="p-4 rounded-xl bg-slate-950 border border-indigo-700 processing-ring text-xs text-indigo-300">⏳ กำลังประมวลผลเสียงต้นฉบับ ฝังซับ และเรนเดอร์วิดีโอด้วย FFmpeg...</div>`;

  try {
    const payload = {
      filename: window.Cat5State.filename,
      segments: window.Cat5State.segments,
      audioMode: document.getElementById('c5-audio-mode').value,
      burnSubtitles: document.getElementById('c5-burn-sub').checked,
      enableDubbing: document.getElementById('c5-dub-enable').checked,
      dubVoice: document.getElementById('c5-dub-voice').value,
      dubRate: document.getElementById('c5-dub-rate').value,
      targetLanguage: document.getElementById('c5-tgt-lang').value,
      subStyle: {
        fontName: document.getElementById('c5-font').value,
        fontSize: Number(document.getElementById('c5-fontsize').value || 44),
        position: document.getElementById('c5-pos').value,
        textColor: document.getElementById('c5-color').value,
        outlineColor: document.getElementById('c5-outline').value,
        boxBackground: document.getElementById('c5-boxbg').checked,
        bilingual: document.getElementById('c5-bilingual').checked
      }
    };

    const res = await apiJson('/api/cat5/render', { method: 'POST', body: JSON.stringify(payload) });
    pollJob(
      res.jobId,
      (pct, msg) => {
        outBox.innerHTML = `<div class="p-4 rounded-xl bg-slate-950 border border-indigo-700 text-xs text-indigo-300">⏳ ${escapeHtml(msg)} (${pct}%)</div>`;
      },
      (result) => {
        setBtnLoading('btn-c5-render', false);
        outBox.innerHTML = `
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-sm font-bold text-emerald-400">✅ เรนเดอร์วิดีโอแปลภาษา & ซับเสร็จสมบูรณ์! (${result.duration} วิ • ${result.width}x${result.height})</span>
            <a href="${escapeHtml(result.url)}" download class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold">💾 ดาวน์โหลดวิดีโอ MP4</a>
          </div>
          <video src="${escapeHtml(result.url)}?t=${Date.now()}" controls class="w-full aspect-video rounded-xl bg-black border border-slate-700"></video>
        `;
        showToast('✅ สร้างวิดีโอแปลภาษาพร้อมซับเสร็จเรียบร้อย!');
      },
      (err) => {
        setBtnLoading('btn-c5-render', false);
        outBox.innerHTML = `<div class="p-3 rounded-xl bg-rose-950 border border-rose-700 text-xs text-rose-200">❌ เรนเดอร์ไม่สำเร็จ: ${escapeHtml(err.message)}</div>`;
      }
    );
  } catch (err) {
    setBtnLoading('btn-c5-render', false);
    showToast('❌ ' + err.message, true);
  }
}

// ============================================================================
// MODULE 6: อัตโนมัติสร้างวิดีโอพากย์เสียง AI รายเฟรมจาก Claude
// ============================================================================
window.Cat6State = {
  projectTitle: '',
  frames: [], // [{ frameNumber, title, durationSec, narration, subtitleText, visualPrompt, motion, mediaUrl, mediaFilename, mediaType, audioUrl, audioFilename }]
  bgmFilename: null
};

window.cat6LoadExternalFrames = function (title, frames, aspectRatio = '16:9') {
  window.Cat6State.projectTitle = title;
  window.Cat6State.frames = frames.map((f, idx) => ({ ...f, frameNumber: idx + 1 }));
  document.getElementById('c6-topic').value = title;
  document.getElementById('c6-ratio').value = aspectRatio;
  cat6RenderFrames();
  switchModule('cat6');
  showToast(`🚀 นำเข้า ${frames.length} เฟรมมาที่หมวด 6 เรียบร้อย! กด "🎙️ พากย์เสียงทุกเฟรม" และใส่รูป/คลิปแล้วเรนเดอร์ได้เลย`);
};

async function cat6CopyPrompt() {
  const topic = document.getElementById('c6-topic').value.trim();
  if (!topic) return showToast('กรุณากรอกหัวข้อก่อนคัดลอก Prompt', true);
  const res = await apiJson('/api/cat6/plan/prompt', {
    method: 'POST',
    body: JSON.stringify({
      topic,
      categoryStyle: document.getElementById('c6-style').value.trim(),
      frameCount: Number(document.getElementById('c6-count').value || 6),
      aspectRatio: document.getElementById('c6-ratio').value
    })
  });
  openPromptPreviewModal('📋 Master Prompt หมวด 6 — นำไปสั่งใน Claude.ai แล้ววาง JSON กลับมา', res.fullPrompt);
}

async function cat6GeneratePlan() {
  const topic = document.getElementById('c6-topic').value.trim();
  if (!topic) return showToast('กรุณากรอกหัวข้อ/เรื่องราวสำหรับสร้างวิดีโอ', true);
  setBtnLoading('btn-c6-plan', true, '⏳ กำลังแตกเฟรม...');
  try {
    const payload = {
      topic,
      categoryStyle: document.getElementById('c6-style').value.trim(),
      frameCount: Number(document.getElementById('c6-count').value || 6),
      aspectRatio: document.getElementById('c6-ratio').value,
      provider: document.getElementById('c6-provider').value
    };
    const res = window.StudioState.hasServerAiKey
      ? await apiJson('/api/cat6/plan/generate', { method: 'POST', body: JSON.stringify(payload) })
      : await browserFreeGenerateJson('/api/cat6/plan/prompt', payload);
    cat6ApplyPlan(res.data);
    showToast(`✅ ${res.provider} แตกเฟรมเสร็จแล้ว ${window.Cat6State.frames.length} เฟรม!`);
  } catch (err) {
    showToast('❌ ' + err.message, true, 6500);
  } finally {
    setBtnLoading('btn-c6-plan', false);
  }
}

function cat6ApplyPlan(plan) {
  window.Cat6State.projectTitle = plan.projectTitle || document.getElementById('c6-topic').value;
  window.Cat6State.frames = (plan.frames || []).map((f, i) => ({
    frameNumber: i + 1,
    title: f.title || `เฟรมที่ ${i + 1}`,
    durationSec: Number(f.durationSec || 6),
    narration: f.narration || '',
    subtitleText: f.subtitleText || f.narration || '',
    visualPrompt: f.visualPrompt || '',
    motion: f.motion || 'zoom_in',
    sfxNote: f.sfxNote || '',
    mediaUrl: null,
    mediaFilename: null,
    mediaType: null,
    audioUrl: null,
    audioFilename: null
  }));
  if (plan.recommendedVoice) {
    const sel = document.getElementById('c6-voice');
    if (sel) sel.value = plan.recommendedVoice;
  }
  cat6RenderFrames();
}

function cat6AddFrame() {
  const n = window.Cat6State.frames.length + 1;
  window.Cat6State.frames.push({
    frameNumber: n,
    title: `เฟรมที่ ${n}`,
    durationSec: 5,
    narration: '',
    subtitleText: '',
    visualPrompt: '',
    motion: 'zoom_in',
    sfxNote: '',
    mediaUrl: null,
    mediaFilename: null,
    mediaType: null,
    audioUrl: null,
    audioFilename: null
  });
  cat6RenderFrames();
}

function cat6LoadDemo() {
  document.getElementById('c6-topic').value = 'เดโม 3 เฟรม: ขีปนาวุธมินิทแมน สาม และเทคโนโลยีป้องกันประเทศ';
  cat6ApplyPlan({
    projectTitle: 'เดโม 3 เฟรม พร้อมทดสอบพากย์เสียงและเรนเดอร์',
    recommendedVoice: 'th-TH-NiwatNeural',
    frames: [
      {
        frameNumber: 1,
        title: 'เฟรมที่ 1: เปิดตัว Hook',
        durationSec: 5,
        narration: 'ขีปนาวุธที่ยืนเวรอยู่ใต้ดินมาตลอดห้าสิบหกปี โดยหวังว่าจะไม่ต้องถูกใช้เลยครับ',
        subtitleText: 'ขีปนาวุธที่ยืนเวรอยู่ใต้ดินมาตลอด 56 ปี โดยหวังว่าจะไม่ต้องถูกใช้เลย',
        visualPrompt: 'ภาพแนวภาพยนตร์ ฝาไซโลคอนกรีตใต้ดินเปิดออกยามค่ำคืน แสงไฟฉุกเฉินส่องสว่าง หมอกควันลอยต่ำ',
        motion: 'zoom_in'
      },
      {
        frameNumber: 2,
        title: 'เฟรมที่ 2: จุดเด่นเชื้อเพลิงแข็ง',
        durationSec: 5,
        narration: 'จุดเด่นทางวิศวกรรมคือเชื้อเพลิงแข็งที่บรรจุไว้พร้อมใช้งานได้ตลอดยี่สิบสี่ชั่วโมง',
        subtitleText: 'จุดเด่นทางวิศวกรรมคือเชื้อเพลิงแข็ง พร้อมใช้งานตลอด 24 ชั่วโมง',
        visualPrompt: 'ภาพกราฟิก 3 มิติตัดขวางท่อนจรวดเชื้อเพลิงแข็ง แสงเรืองสีฟ้าวิ่งผ่านโครงสร้าง',
        motion: 'pan_right'
      },
      {
        frameNumber: 3,
        title: 'เฟรมที่ 3: บทสรุปและสโลแกน',
        durationSec: 5,
        narration: 'นี่คือเทคโนโลยีที่ถูกสร้างมาเพื่อไม่ถูกใช้ โลกมันเครียด อย่าไปซีเรียสกับมันครับ',
        subtitleText: 'เทคโนโลยีที่ถูกสร้างมาเพื่อ "ไม่ถูกใช้" • โลกมันเครียด อย่าไปซีเรียสกับมัน',
        visualPrompt: 'ภาพไซโลใต้ดินสงบนิ่ง แสงสปอตไลต์ส่องลงมาแล้วค่อยๆ เฟดดำเข้าโลโก้ช่อง',
        motion: 'zoom_out'
      }
    ]
  });
  showToast('⚡ โหลดเดโม 3 เฟรมแล้ว — กด "🎙️ พากย์เสียงทุกเฟรม" แล้วกด "🚀 เรนเดอร์วิดีโอ MP4" ทดสอบได้เลย!');
}

function cat6RenderFrames() {
  const list = document.getElementById('c6-frames-list');
  const frames = window.Cat6State.frames || [];
  if (frames.length === 0) {
    list.innerHTML = `<div class="glass-card rounded-2xl p-10 text-center text-xs text-slate-400">ยังไม่มีเฟรมในไทม์ไลน์</div>`;
    return;
  }

  list.innerHTML = frames
    .map(
      (f, i) => `
    <div class="glass-card rounded-2xl p-4 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div class="flex items-center gap-2 flex-1 min-w-[200px]">
          <span class="px-2.5 py-1 rounded-lg bg-cyan-950 border border-cyan-800 text-cyan-300 text-xs font-bold">เฟรม #${i + 1}</span>
          <input type="text" value="${escapeHtml(f.title)}" oninput="window.Cat6State.frames[${i}].title=this.value" class="flex-1 bg-transparent border-b border-transparent focus:border-cyan-500 text-sm font-bold text-white outline-none" />
        </div>
        <div class="flex items-center gap-2 text-xs">
          <span class="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono">${f.durationSec || 5} วิ</span>
          <select onchange="window.Cat6State.frames[${i}].motion=this.value" class="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-slate-200">
            <option value="zoom_in" ${f.motion === 'zoom_in' ? 'selected' : ''}>🔍 ซูมเข้า</option>
            <option value="zoom_out" ${f.motion === 'zoom_out' ? 'selected' : ''}>🔭 ซูมออก</option>
            <option value="pan_left" ${f.motion === 'pan_left' ? 'selected' : ''}>⬅️ แพนซ้าย</option>
            <option value="pan_right" ${f.motion === 'pan_right' ? 'selected' : ''}>➡️ แพนขวา</option>
            <option value="static" ${f.motion === 'static' ? 'selected' : ''}>🧘 ภาพนิ่ง</option>
          </select>
          <button onclick="cat6MoveFrame(${i}, -1)" class="px-1.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300">↑</button>
          <button onclick="cat6MoveFrame(${i}, 1)" class="px-1.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300">↓</button>
          <button onclick="window.Cat6State.frames.splice(${i},1); cat6RenderFrames();" class="px-1.5 py-1 rounded bg-rose-950/60 hover:bg-rose-900 text-rose-300">🗑️</button>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <!-- Media Preview & Upload -->
        <div class="lg:col-span-4 space-y-2">
          <div class="aspect-video rounded-xl bg-slate-950 border border-slate-800 overflow-hidden flex items-center justify-center relative">
            ${
              f.mediaUrl
                ? f.mediaType === 'video'
                  ? `<video src="${escapeHtml(f.mediaUrl)}" controls class="w-full h-full object-cover"></video>`
                  : `<img src="${escapeHtml(f.mediaUrl)}" class="w-full h-full object-cover" />`
                : `<div class="text-center p-3 text-[11px] text-slate-500">
                    <div class="text-2xl mb-1">🖼️</div>
                    <div>ยังไม่ได้ใส่ภาพ/คลิป<br/>(ถ้าไม่ใส่ ระบบจะสร้างพื้นหลังสีเข้มพร้อมซับให้อัตโนมัติ)</div>
                   </div>`
            }
          </div>
          <input id="c6-media-in-${i}" type="file" accept="image/*,video/*" onchange="cat6UploadFrameMedia(event, ${i})" class="hidden" />
          <div class="flex gap-1.5">
            <button onclick="document.getElementById('c6-media-in-${i}').click()" class="flex-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-white font-medium">
              📁 ใส่ภาพ / คลิปเฟรมนี้
            </button>
            ${
              f.mediaUrl
                ? `<button onclick="window.Cat6State.frames[${i}].mediaUrl=null; window.Cat6State.frames[${i}].mediaFilename=null; cat6RenderFrames();" class="px-2.5 py-1.5 rounded-lg bg-rose-950 text-rose-300 text-[11px]">ลบสื่อ</button>`
                : ''
            }
          </div>
        </div>

        <!-- Narration, Subtitle, Voice & Visual Prompt -->
        <div class="lg:col-span-8 space-y-2.5">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div>
              <label class="text-[11px] font-semibold text-emerald-300 block mb-1">🎙️ บทพากย์ AI เฟรมนี้</label>
              <textarea rows="2" oninput="window.Cat6State.frames[${i}].narration=this.value" class="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-xs text-white">${escapeHtml(f.narration || '')}</textarea>
            </div>
            <div>
              <label class="text-[11px] font-semibold text-cyan-300 block mb-1">💬 ซับไตเติลขึ้นจอ</label>
              <textarea rows="2" oninput="window.Cat6State.frames[${i}].subtitleText=this.value" class="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-xs text-slate-200">${escapeHtml(f.subtitleText || '')}</textarea>
            </div>
          </div>

          <div class="bg-slate-950 border border-slate-800 rounded-lg p-2.5 space-y-1">
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-bold text-purple-300">🎨 Prompt สร้างภาพ / วิดีโอ (จาก Claude)</span>
              <button onclick="copyText(window.Cat6State.frames[${i}].visualPrompt, ' Prompt เฟรม ${i + 1} ')" class="text-[10px] text-cyan-400 hover:underline font-semibold">📋 คัดลอก Prompt</button>
            </div>
            <textarea rows="2" oninput="window.Cat6State.frames[${i}].visualPrompt=this.value" class="w-full bg-transparent text-[11px] text-slate-300 outline-none">${escapeHtml(f.visualPrompt || '')}</textarea>
          </div>

          <div class="flex flex-wrap items-center gap-2 pt-0.5">
            <button onclick="cat6SynthesizeSingle(${i})" id="btn-c6-tts-${i}" class="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-semibold">
              🔊 เจนเสียงพากย์เฟรมนี้
            </button>
            ${
              f.audioUrl
                ? `<audio src="${escapeHtml(f.audioUrl)}?t=${Date.now()}" controls class="h-8 flex-1 min-w-[180px]"></audio>`
                : `<span class="text-[11px] text-slate-500">ยังไม่ได้เจนเสียงเฟรมนี้</span>`
            }
          </div>
        </div>
      </div>
    </div>`
    )
    .join('');
}

function cat6MoveFrame(idx, delta) {
  const arr = window.Cat6State.frames;
  const target = idx + delta;
  if (target < 0 || target >= arr.length) return;
  [arr[idx], arr[target]] = [arr[target], arr[idx]];
  cat6RenderFrames();
}

async function cat6UploadFrameMedia(event, idx) {
  const file = event.target.files[0];
  if (!file) return;
  const form = new FormData();
  form.append('file', file);
  showToast(`📁 กำลังอัปโหลดสื่อสำหรับเฟรม #${idx + 1}...`);
  try {
    const res = await fetch('/api/media/upload', { method: 'POST', body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed');
    window.Cat6State.frames[idx].mediaUrl = data.url;
    window.Cat6State.frames[idx].mediaFilename = data.filename;
    window.Cat6State.frames[idx].mediaType = data.mediaType;
    cat6RenderFrames();
    showToast(`✅ ใส่${data.mediaType === 'video' ? 'วิดีโอ' : 'รูปภาพ'}ในเฟรม #${idx + 1} แล้ว`);
  } catch (err) {
    showToast('❌ ' + err.message, true);
  }
  event.target.value = '';
}

async function cat6UploadBgm(event) {
  const file = event.target.files[0];
  if (!file) return;
  const form = new FormData();
  form.append('file', file);
  try {
    const res = await fetch('/api/media/upload', { method: 'POST', body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed');
    window.Cat6State.bgmFilename = data.filename;
    document.getElementById('c6-bgm-label').textContent = file.name.slice(0, 22);
    showToast('🎵 อัปโหลดเพลงประกอบ BGM เรียบร้อย');
  } catch (err) {
    showToast('❌ ' + err.message, true);
  }
  event.target.value = '';
}

async function cat6SynthesizeSingle(idx) {
  const f = window.Cat6State.frames[idx];
  if (!f?.narration?.trim()) return showToast('กรุณากรอกบทพากย์ของเฟรมนี้ก่อน', true);
  setBtnLoading(`btn-c6-tts-${idx}`, true, '⏳...');
  try {
    const res = await synthesizeAndPlay(
      f.narration,
      document.getElementById('c6-voice').value,
      document.getElementById('c6-rate').value
    );
    if (res) {
      f.audioUrl = res.url;
      f.audioFilename = res.filename;
      f.durationSec = Math.max(2, Number((res.durationSec + 0.35).toFixed(2)));
      cat6RenderFrames();
    }
  } catch (err) {
    showToast('❌ ' + err.message, true);
  } finally {
    setBtnLoading(`btn-c6-tts-${idx}`, false);
  }
}

async function cat6SynthesizeAll() {
  if (window.Cat6State.frames.length === 0) return showToast('ยังไม่มีเฟรมในไทม์ไลน์', true);
  setBtnLoading('btn-c6-tts-all', true, '⏳ กำลังพากย์ทุกเฟรม...');
  try {
    const res = await apiJson('/api/cat6/tts-all', {
      method: 'POST',
      body: JSON.stringify({
        frames: window.Cat6State.frames,
        voice: document.getElementById('c6-voice').value,
        rate: document.getElementById('c6-rate').value
      })
    });
    window.Cat6State.frames = res.frames;
    cat6RenderFrames();
    showToast(`✅ พากย์เสียง AI ครบทั้ง ${res.frames.length} เฟรมเรียบร้อย! กด "🚀 เรนเดอร์วิดีโอ MP4" ได้เลย`);
  } catch (err) {
    showToast('❌ ' + err.message, true);
  } finally {
    setBtnLoading('btn-c6-tts-all', false);
  }
}

async function cat6RenderVideo() {
  if (window.Cat6State.frames.length === 0) return showToast('กรุณาสร้างหรือเพิ่มเฟรมก่อนเรนเดอร์', true);
  setBtnLoading('btn-c6-render', true, '⏳ กำลังเรนเดอร์...');
  const outBox = document.getElementById('c6-render-output');
  outBox.classList.remove('hidden');
  outBox.innerHTML = `<div class="space-y-2"><div class="text-xs text-cyan-300 font-semibold">⏳ เริ่มเรนเดอร์วิดีโออัตโนมัติ...</div><div class="w-full h-2 bg-slate-800 rounded-full overflow-hidden"><div class="h-full bg-gradient-to-r from-cyan-400 to-purple-500 w-[10%] transition-all"></div></div></div>`;

  try {
    const res = await apiJson('/api/cat6/render', {
      method: 'POST',
      body: JSON.stringify({
        frames: window.Cat6State.frames,
        aspectRatio: document.getElementById('c6-ratio').value,
        burnSubtitles: document.getElementById('c6-burn-sub').checked,
        bgmFilename: window.Cat6State.bgmFilename,
        bgmVolume: Number(document.getElementById('c6-bgm-vol').value || 0.15),
        subStyle: {
          fontName: document.getElementById('c6-font').value,
          fontSize: 42,
          textColor: document.getElementById('c6-sub-color').value,
          outlineColor: '#000000',
          boxBackground: true,
          position: 'bottom'
        }
      })
    });

    pollJob(
      res.jobId,
      (pct, msg) => {
        outBox.innerHTML = `
          <div class="space-y-2">
            <div class="flex justify-between text-xs"><span class="text-cyan-300 font-semibold">⏳ ${escapeHtml(msg)}</span><span class="font-mono text-purple-300">${pct}%</span></div>
            <div class="w-full h-2 bg-slate-800 rounded-full overflow-hidden"><div class="h-full bg-gradient-to-r from-cyan-400 to-purple-500 transition-all" style="width:${pct}%"></div></div>
          </div>`;
      },
      (result) => {
        setBtnLoading('btn-c6-render', false);
        outBox.innerHTML = `
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-sm font-bold text-emerald-400">🎬 เรนเดอร์วิดีโออัตโนมัติสำเร็จ! (${result.frameCount} เฟรม • ยาว ${result.duration} วิ • ${result.width}x${result.height})</span>
            <a href="${escapeHtml(result.url)}" download class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold">💾 ดาวน์โหลดวิดีโอ MP4</a>
          </div>
          <video src="${escapeHtml(result.url)}?t=${Date.now()}" controls class="w-full max-w-2xl aspect-video rounded-xl bg-black border border-slate-700"></video>
        `;
        showToast('🎉 เรนเดอร์วิดีโอ MP4 เสร็จสมบูรณ์!');
      },
      (err) => {
        setBtnLoading('btn-c6-render', false);
        outBox.innerHTML = `<div class="p-3 rounded-xl bg-rose-950 border border-rose-700 text-xs text-rose-200">❌ เรนเดอร์ไม่สำเร็จ: ${escapeHtml(err.message)}</div>`;
      }
    );
  } catch (err) {
    setBtnLoading('btn-c6-render', false);
    showToast('❌ ' + err.message, true);
  }
}
