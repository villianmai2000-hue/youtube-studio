// ============================================================================
// MODULE 1: ช่องทหาร (MILITARY CHANNEL)
// ============================================================================
window.Cat1Data = null;

function cat1UpdateCalc() {
  const totalSec = Number(document.getElementById('c1-duration')?.value || 210);
  const sceneSec = Math.max(5, Number(document.getElementById('c1-scene-sec')?.value || 10));
  const count = Math.max(1, Math.round(totalSec / sceneSec));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const label = `${m}:${String(s).padStart(2, '0')}`;
  const badge = document.getElementById('c1-calc-badge');
  if (badge) badge.textContent = `แผนผลิต: ความยาว ${label} นาที = แบ่งเป็น ${count} ฉาก (ฉากละ ${sceneSec} วินาที)`;
}

function cat1GetPayload() {
  return {
    topic: document.getElementById('c1-topic').value.trim(),
    factSheet: document.getElementById('c1-facts').value.trim(),
    totalDurationSec: Number(document.getElementById('c1-duration').value || 210),
    sceneDurationSec: Number(document.getElementById('c1-scene-sec').value || 10),
    aspectRatio: document.getElementById('c1-ratio').value,
    channelName: document.getElementById('c1-channel').value.trim() || 'หลอนแค่นี้หรอ',
    slogan: document.getElementById('c1-slogan').value.trim() || 'โลกมันเครียด อย่าไปซีเรียสกับมัน',
    openingStyle: document.getElementById('c1-opening').value.trim()
  };
}

async function cat1CopyPrompt() {
  const payload = cat1GetPayload();
  if (!payload.topic) return showToast('กรุณากรอกหัวข้ออาวุธก่อนคัดลอก Prompt', true);
  try {
    const res = await apiJson('/api/military/prompt', { method: 'POST', body: JSON.stringify(payload) });
    openPromptPreviewModal('📋 Master Prompt หมวด 1 (ช่องทหาร) — นำไปวางใน Claude.ai ได้เลย', res.fullPrompt);
  } catch (err) {
    showToast('❌ ' + err.message, true);
  }
}

async function cat1Generate() {
  const payload = cat1GetPayload();
  if (!payload.topic) return showToast('กรุณาระบุหัวข้ออาวุธ/เรื่องราวทางทหาร', true);
  setBtnLoading('btn-c1-gen', true, '⏳ กำลังเขียนบทและแตกฉาก...');
  try {
    let res;
    if (window.StudioState.hasServerAiKey) {
      res = await apiJson('/api/military/generate', { method: 'POST', body: JSON.stringify(payload) });
    } else {
      res = await browserFreeGenerateJson('/api/military/prompt', payload);
    }
    cat1RenderData(res.data, `${res.provider} (${res.model})`);
    showToast('✅ สร้างสคริปต์ช่องทหารเรียบร้อย!');
  } catch (err) {
    showToast('❌ ' + err.message, true, 6500);
  } finally {
    setBtnLoading('btn-c1-gen', false);
  }
}

function cat1FormatScenePlaintext(sc) {
  const lines = [
    `ยานพาหนะ: ${sc.vehicleOrSubject || ''}`,
    `ฉาก: ${sc.setting || ''}`,
    sc.firstHalf || '',
    sc.secondHalf || '',
    sc.sound || ''
  ].filter(Boolean);
  return lines.join('\n');
}

function cat1RenderData(data, sourceBadge = 'AI') {
  window.Cat1Data = data;
  const box = document.getElementById('c1-result');
  box.classList.remove('hidden');

  const scenes = data.scenes || [];
  const titles = data.videoTitles || (data.title ? [data.title] : []);
  const hashtags = (data.hashtags || []).join(' ');

  box.innerHTML = `
    <div class="glass-card rounded-2xl p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <span class="px-2.5 py-0.5 rounded-full bg-amber-950 border border-amber-700 text-amber-300 text-[10px] font-semibold">แหล่งสร้าง: ${escapeHtml(sourceBadge)}</span>
          <h3 class="text-lg font-bold text-white mt-1">🎬 ${escapeHtml(data.title || 'สคริปต์ช่องทหาร')} (${scenes.length} ฉาก / ${escapeHtml(data.durationLabel || '')} นาที)</h3>
        </div>
        <div class="flex flex-wrap gap-2">
          <button onclick="cat1SynthesizeFullVoice()" id="btn-c1-tts" class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold">
            🎙️ เจนเสียงพากย์ทั้งเรื่อง (Edge-TTS ฟรี)
          </button>
          <button onclick="cat1SendToCat6()" class="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold">
            🚀 ส่งทุกฉากไปสร้างวิดีโอ (หมวด 6)
          </button>
        </div>
      </div>

      <!-- Full TTS-ready Voiceover -->
      <div class="bg-slate-950/90 border border-slate-800 rounded-xl p-4 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold text-amber-300">🎤 บทพากย์เต็มเรื่องพร้อมเจนเสียง (แปลงตัวเลข & ตัวย่อเป็นคำอ่านไทยแล้ว)</span>
          <button onclick="copyText(window.Cat1Data.fullVoiceoverScript, 'บทพากย์เต็ม')" class="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-cyan-300 font-semibold">📋 คัดลอกบทพากย์</button>
        </div>
        <div class="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap max-h-60 overflow-y-auto custom-scroll">${escapeHtml(data.fullVoiceoverScript || '')}</div>
        <div id="c1-full-audio-box" class="hidden pt-2"></div>
      </div>

      <!-- Global Prompt -->
      <div class="bg-slate-950/90 border border-slate-800 rounded-xl p-4 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold text-cyan-300">🎨 สไตล์ภาพรวม (Global Prompt + Safe Content)</span>
          <button onclick="copyText(window.Cat1Data.globalPrompt, ' Global Prompt ')" class="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-cyan-300 font-semibold">📋 คัดลอก Global Prompt</button>
        </div>
        <div class="prompt-box text-xs text-slate-300 bg-slate-900/70 p-3 rounded-lg">${escapeHtml(data.globalPrompt || '')}</div>
      </div>

      <!-- Titles & Hashtags -->
      <div class="bg-slate-950/90 border border-slate-800 rounded-xl p-4 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold text-emerald-300">🏷️ ไอเดียชื่อคลิปและแฮชแท็ก</span>
          <button onclick="copyText(${JSON.stringify(titles.join('\n') + '\n\n' + hashtags)}, 'ชื่อคลิปและแฮชแท็ก')" class="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-emerald-300 font-semibold">📋 คัดลอกทั้งหมด</button>
        </div>
        <div class="space-y-1 text-xs text-white font-medium">${titles.map((t) => `<div>• ${escapeHtml(t)}</div>`).join('')}</div>
        <div class="text-xs text-sky-400 pt-1">${escapeHtml(hashtags)}</div>
      </div>
    </div>

    <!-- Scene-by-Scene Cards -->
    <div class="space-y-3">
      <div class="flex items-center justify-between">
        <h4 class="text-sm font-bold text-white">🎞️ สคริปต์กำกับภาพและเสียงรายฉาก (${scenes.length} ฉาก)</h4>
        <button onclick="cat1CopyAllScenes()" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-amber-300 font-semibold">📋 คัดลอกสคริปต์ทุกฉาก</button>
      </div>
      ${scenes
        .map((sc, idx) => {
          const plain = cat1FormatScenePlaintext(sc);
          return `
        <div class="glass-card rounded-2xl p-4 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="px-2.5 py-1 rounded-lg bg-amber-950 border border-amber-800 text-amber-300 text-xs font-bold">ฉากที่ ${sc.sceneNumber || idx + 1} (${escapeHtml(sc.timeRange || '')})</span>
              <span class="text-xs font-semibold text-white">[${escapeHtml(sc.sceneTitle || '')}]</span>
            </div>
            <div class="flex gap-1.5">
              <button onclick="synthesizeAndPlay(window.Cat1Data.scenes[${idx}].voiceover)" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-emerald-300">🔊 ฟังเสียงฉากนี้</button>
              <button onclick="copyText(cat1FormatScenePlaintext(window.Cat1Data.scenes[${idx}]), ' Prompt ฉากที่ ${idx + 1} ')" class="px-2.5 py-1 rounded-lg bg-blue-900/60 hover:bg-blue-800 border border-blue-700 text-[11px] text-blue-200 font-semibold">📋 คัดลอก Prompt</button>
            </div>
          </div>
          <div class="text-xs text-slate-200 bg-slate-950/70 p-2.5 rounded-lg border border-slate-800">
            <span class="text-amber-400 font-semibold">เสียงพากย์:</span> "${escapeHtml(sc.voiceover || '')}"
          </div>
          <div class="prompt-box text-xs text-cyan-100 bg-slate-950 p-3 rounded-lg border border-slate-800">${escapeHtml(plain)}</div>
        </div>`;
        })
        .join('')}
    </div>
  `;
}

function cat1CopyAllScenes() {
  if (!window.Cat1Data) return;
  const text = (window.Cat1Data.scenes || [])
    .map((sc) => `ฉากที่ ${sc.sceneNumber} (${sc.timeRange}) [${sc.sceneTitle}]\nเสียงพากย์: "${sc.voiceover}"\n\n${cat1FormatScenePlaintext(sc)}`)
    .join('\n\n====================\n\n');
  copyText(text, 'สคริปต์ทุกฉาก');
}

async function cat1SynthesizeFullVoice() {
  if (!window.Cat1Data?.fullVoiceoverScript) return;
  setBtnLoading('btn-c1-tts', true, '⏳ กำลังเจนเสียงทั้งเรื่อง...');
  try {
    const res = await synthesizeAndPlay(window.Cat1Data.fullVoiceoverScript, 'th-TH-NiwatNeural');
    const box = document.getElementById('c1-full-audio-box');
    if (box && res) {
      box.classList.remove('hidden');
      box.innerHTML = `
        <div class="flex flex-wrap items-center gap-3 bg-slate-900 p-2.5 rounded-xl border border-emerald-800">
          <audio src="${escapeHtml(res.url)}" controls class="flex-1 h-8"></audio>
          <span class="text-[11px] text-emerald-300 font-mono">ความยาว: ${res.durationSec} วิ</span>
          <a href="${escapeHtml(res.url)}" download class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold">💾 โหลด MP3</a>
        </div>`;
    }
  } catch (err) {
    showToast('❌ ' + err.message, true);
  } finally {
    setBtnLoading('btn-c1-tts', false);
  }
}

function cat1SendToCat6() {
  if (!window.Cat1Data?.scenes?.length) return;
  const frames = window.Cat1Data.scenes.map((sc, i) => ({
    frameNumber: i + 1,
    title: `ฉาก ${sc.sceneNumber || i + 1}: ${sc.sceneTitle || ''}`,
    durationSec: 10,
    narration: sc.voiceover || '',
    subtitleText: sc.voiceover || '',
    visualPrompt: cat1FormatScenePlaintext(sc),
    motion: i % 2 === 0 ? 'zoom_in' : 'pan_right',
    sfxNote: sc.sound || ''
  }));
  window.cat6LoadExternalFrames(window.Cat1Data.title || 'สคริปต์ช่องทหาร', frames, document.getElementById('c1-ratio').value);
}

function cat1LoadExample() {
  document.getElementById('c1-topic').value = 'LGM-30G Minuteman III ขีปนาวุธข้ามทวีปใต้ดินของสหรัฐฯ';
  document.getElementById('c1-facts').value =
    'ประจำการปี 1970, เชื้อเพลิงแข็ง 3 ท่อน, ราว 400 ลูกใน 5 รัฐ 3 ฐานบิน (Malmstrom, Minot, F.E. Warren), ทดสอบยิงจาก Vandenberg ข้ามแปซิฟิก 6,800 กม. ไปเกาะ Kwajalein, โครงการยืดอายุ 7,000 ล้านดอลลาร์เสร็จปี 2015, ผู้สืบทอด LGM-35A Sentinel โดย Northrop Grumman 634 ลูก 141,000 ล้านดอลลาร์';
  const sample = {
    title: 'LGM-30G Minuteman III ICBM ขีปนาวุธที่ยืนเวรใต้ดิน 56 ปี',
    durationLabel: '3:30',
    sceneCount: 6,
    fullVoiceoverScript:
      'ขีปนาวุธที่ยืนเวรอยู่ใต้ดินมาตลอดห้าสิบหกปี โดยหวังว่าจะไม่ต้องถูกใช้เลย ฟังดูขัดแย้ง แต่นั่นคือแนวคิดของมันครับ วันนี้เรามาดู แอลจีเอ็ม สามศูนย์ จี มินิทแมน สาม ขีปนาวุธข้ามทวีปของสหรัฐฯ ในมุมของประวัติศาสตร์และวิศวกรรมล้วนๆ\n\nจุดเด่นทางวิศวกรรมคือ เชื้อเพลิงแข็ง ขีปนาวุธเชื้อเพลิงเหลวต้องเติมก่อนยิง แต่เชื้อเพลิงแข็งเหมือนพลุที่บรรจุไว้พร้อมแล้ว เก็บได้นาน พร้อมตลอดเวลา\n\nที่ต้องย้ำคือ คลิปนี้เล่าเพื่อความรู้ด้านประวัติศาสตร์และเทคโนโลยีเท่านั้น สรุปสั้นๆ มินิทแมน สาม คือเทคโนโลยีที่ถูกสร้างมาเพื่อไม่ถูกใช้ โลกมันเครียด อย่าไปซีเรียสกับมัน',
    globalPrompt:
      'High-quality horizontal HD video (16:9). Epic cinematic strategic missile aesthetic, underground launch silos, fiery rocket exhausts, Pacific Ocean test impacts, dark moody underground control rooms, dynamic camera movements. Safe content: targeting empty test zones, ocean splash impacts, and test launches only. No human casualties, no gore.',
    scenes: [
      {
        sceneNumber: 1,
        timeRange: '0:00-0:10',
        sceneTitle: 'เปิดตัวด้วยฉากยิงมิสไซล์พุ่งจากไซโลใต้ดินเดือดพล่าน',
        voiceover: 'ขีปนาวุธที่ยืนเวรอยู่ใต้ดินมาตลอดห้าสิบหกปี โดยหวังว่าจะไม่ต้องถูกใช้เลย ฟังดูเหมือนขัดแย้ง แต่นั่นคือแนวคิดของมันครับ',
        vehicleOrSubject: 'ขีปนาวุธ Minuteman III พุ่งออกจากไซโลใต้ดิน (วางบล็อกเปิดตัวสุดเดือด)',
        setting: 'ฐานยิงใต้ดินยามค่ำคืน มีเปลวไฟและควันพวยพุ่ง แนวภาพยนตร์',
        firstHalf: '0.0-5.0 วินาที: ภาพแนวภาพยนตร์ (Cinematic) ฝาไซโลคอนกรีตขนาดยักษ์เปิดออก ขีปนาวุธ Minuteman III ถูกจุดชนวนพุ่งพรวดขึ้นจากใต้ดินด้วยแรงขับมหาศาล',
        secondHalf: '5.0-10.0 วินาที: กล้องซูมตามก้นจรวดที่พุ่งแหวกอากาศทะลุชั้นเมฆขึ้นสู่ท้องฟ้าด้วยความเร็วสูง ดุดันและทรงพลังสุดขีด',
        sound: 'เสียง: เสียงจรวดพุ่งทะยาน "ซู่มมม!" กึกก้องสะใจ และดนตรีเร่งเร้าอารมณ์'
      },
      {
        sceneNumber: 2,
        timeRange: '0:10-0:20',
        sceneTitle: 'เปิดตัว LGM-30G Minuteman III และที่มาของชื่อ',
        voiceover: 'วันนี้เรามาดู แอลจีเอ็ม สามศูนย์ จี มินิทแมน สาม ขีปนาวุธข้ามทวีปของสหรัฐฯ ชื่อ มินิทแมน มาจากทหารอาสายุคก่อตั้งสหรัฐฯ ที่พร้อมในหนึ่งนาที',
        vehicleOrSubject: 'กราฟิกขีปนาวุธ Minuteman III (วางบล็อกมินิทแมน สาม)',
        setting: 'ห้องควบคุมยุทธศาสตร์แสงไฟนีออน แนวภาพยนตร์',
        firstHalf: '0.0-5.0 วินาที: ภาพแนวภาพยนตร์ (Cinematic) โมเดล 3 มิติของขีปนาวุธ Minuteman III หมุนตัวโชว์โครงสร้างอันแข็งแกร่ง',
        secondHalf: '5.0-10.0 วินาที: ตัวอักษรโฮโลแกรม 3 มิติ "LGM-30G MINUTEMAN III" สว่างวาบขึ้นกลางหน้าจอ',
        sound: 'เสียง: เสียงซาวด์เอฟเฟกต์ดิจิทัลไฮเทค และดนตรีตื่นเต้น'
      },
      {
        sceneNumber: 3,
        timeRange: '0:20-0:30',
        sceneTitle: 'จุดเด่นทางวิศวกรรม: เชื้อเพลิงแข็ง Solid Fuel',
        voiceover: 'จุดเด่นทางวิศวกรรมคือ เชื้อเพลิงแข็ง ขีปนาวุธเชื้อเพลิงเหลวต้องเติมก่อนยิง แต่เชื้อเพลิงแข็งเหมือนพลุที่บรรจุพร้อมแล้ว เก็บได้นาน พร้อมตลอดเวลา',
        vehicleOrSubject: 'ภาพตัดขวางเนื้อเชื้อเพลิงแข็ง (วางบล็อกขุมพลังเชื้อเพลิงแข็ง)',
        setting: 'กราฟิกเอกซเรย์ภายในตัวจรวด แนวภาพยนตร์',
        firstHalf: '0.0-5.0 วินาที: ภาพแนวภาพยนตร์ (Cinematic) ภาพตัดขวางท่อนจรวด เผยให้เห็นเนื้อสารขับดันเชื้อเพลิงแข็งอัดแน่นเต็มกระบอกสูบ',
        secondHalf: '5.0-10.0 วินาที: แสงเรืองแสงสีฟ้าวิ่งผ่านท่อนจรวด แสดงถึงความพร้อมสแตนด์บายตลอด 24 ชั่วโมง',
        sound: 'เสียง: เสียงซาวด์เอฟเฟกต์พลังงานสแตนด์บาย (Energy hum)'
      },
      {
        sceneNumber: 4,
        timeRange: '0:30-0:40',
        sceneTitle: 'สโลแกนประจำช่องและโลโก้ Outro',
        voiceover: 'สรุปสั้นๆ มินิทแมน สาม คือเทคโนโลยีที่ถูกสร้างมาเพื่อไม่ถูกใช้ โลกมันเครียด อย่าไปซีเรียสกับมัน',
        vehicleOrSubject: "โลโก้ช่อง 'หลอนแค่นี้หรอ'",
        setting: 'หน้าจอสีดำสนิท (Fade to Black)',
        firstHalf: "0.0-10.0 วินาที: โลโก้ช่อง 'หลอนแค่นี้หรอ' สว่างเรืองแสงขึ้นมากลางหน้าจอ ก่อนจะค่อยๆ มืดดับสนิทลงในวินาทีสุดท้าย",
        secondHalf: '',
        sound: 'เสียง: เสียงเอฟเฟกต์ไฟนีออนสว่างวาบ แล้วเสียงทุกอย่างเงียบสนิทลง'
      }
    ],
    videoTitles: ['ขีปนาวุธใต้ดิน 56 ปี ที่สร้างมาเพื่อให้ "ไม่ถูกใช้"! เจาะลึก Minuteman III ไอซีบีเอ็มระดับตำนาน... หลอนแค่นี้หรอ?'],
    hashtags: ['#หลอนแค่นี้หรอ', '#สารคดีอาวุธ', '#เล่าเรื่องอาวุธ', '#MinutemanIII', '#ICBM', '#เทคโนโลยีการทหาร']
  };
  cat1RenderData(sample, 'ตัวอย่างพร้อมทดสอบ (กดเจนเสียง/ส่งหมวด 6 ได้เลย)');
  showToast('📖 โหลดตัวอย่าง Minuteman III แล้ว — ลองกดเจนเสียงพากย์หรือส่งไปหมวด 6 ได้เลย!');
}

// ============================================================================
// MODULE 2: ช่องหนัง 3D (SERIES CALCULATOR + 3 STEPS + FINALE)
// ============================================================================
window.Cat2State = {
  calc: null,
  step1Data: null,
  step2Data: null,
  generatedClips: {}, // key: "ep_clip" -> step3Data
  finaleData: null
};

function cat2GetInputs() {
  return {
    totalMinutes: Number(document.getElementById('c2-total-min').value || 60),
    episodeCount: Number(document.getElementById('c2-ep-count').value || 8),
    sceneDurationSec: Number(document.getElementById('c2-scene-sec').value || 10),
    scenesPerClip: Number(document.getElementById('c2-scenes-clip').value || 8),
    title: document.getElementById('c2-title').value.trim(),
    realStoryBasis: document.getElementById('c2-real-basis').value.trim(),
    eraOrSetting: document.getElementById('c2-era').value.trim(),
    visualStyle: document.getElementById('c2-style').value.trim(),
    tone: document.getElementById('c2-tone').value.trim(),
    outroCta: document.getElementById('c2-cta').value.trim()
  };
}

async function cat2Recalc() {
  const inputs = cat2GetInputs();
  const clipDurationSec = inputs.sceneDurationSec * inputs.scenesPerClip;
  const totalClips = Math.ceil((inputs.totalMinutes * 60) / clipDurationSec);
  const totalScenes = totalClips * inputs.scenesPerClip;
  const avgMinutesPerEp = (inputs.totalMinutes / inputs.episodeCount).toFixed(1);
  const avgClipsPerEp = (totalClips / inputs.episodeCount).toFixed(1);
  const m = Math.floor(clipDurationSec / 60);
  const s = clipDurationSec % 60;
  const clipDurationLabel = `${m}:${String(s).padStart(2, '0')}`;

  window.Cat2State.calc = {
    ...inputs,
    clipDurationSec,
    clipDurationLabel,
    totalClips,
    totalScenes,
    avgMinutesPerEp,
    avgClipsPerEp
  };

  const rows = [
    ['ความยาวต่อคลิป (วินาที)', `${clipDurationSec} วินาที`, 'ความยาวต่อฉาก × ฉากต่อคลิป'],
    ['ความยาวต่อคลิป (นาที:วินาที)', clipDurationLabel, 'เวลาต่อ 1 คลิปย่อย'],
    ['จำนวนคลิปทั้งเรื่อง', `${totalClips} คลิป`, 'ปัดขึ้นอัตโนมัติ'],
    ['จำนวนฉากทั้งเรื่อง', `${totalScenes} ฉาก`, 'ภาพ/วิดีโอที่ต้องเจนทั้งหมด'],
    ['ความยาวเฉลี่ยต่อตอน', `${avgMinutesPerEp} นาที`, `รวม ${inputs.episodeCount} ตอน`],
    ['จำนวนคลิปเฉลี่ยต่อตอน', `${avgClipsPerEp} คลิป/ตอน`, 'แบ่งตามแผ่นโครงเรื่อง']
  ];

  const tbody = document.getElementById('c2-calc-table');
  if (tbody) {
    tbody.innerHTML = rows
      .map(
        ([k, v, note]) => `
      <tr>
        <td class="px-3 py-1.5 text-slate-300">${k}</td>
        <td class="px-3 py-1.5 text-right font-bold text-purple-300 font-mono">${v}</td>
        <td class="px-3 py-1.5 text-slate-500 text-[10px] hidden sm:table-cell">${note}</td>
      </tr>`
      )
      .join('');
  }
  cat2CheckMissing();
}

function cat2CheckMissing() {
  const inp = cat2GetInputs();
  const missing = [];
  const tips = [];
  if (!inp.title) missing.push('ชื่อเรื่อง / แนวคิดหลัก');
  if (!inp.realStoryBasis || inp.realStoryBasis.length < 15) missing.push('เค้าโครงเรื่องจริงที่จะนำมาแต่ง (ข้อ 9)');
  if (!inp.eraOrSetting) tips.push('ระบุยุคสมัย/ฉากหลังเพื่อคุมสไตล์ 3D Guofeng');
  if (!inp.tone) tips.push('ระบุอารมณ์เรื่องและแนวข้อคิด/คติเตือนใจ');

  const box = document.getElementById('c2-advisor-box');
  if (!box) return;
  if (missing.length === 0) {
    box.className = 'p-3 rounded-xl bg-emerald-950/40 border border-emerald-700/70 text-xs text-emerald-200';
    box.innerHTML = `✅ <strong>ตรวจข้อมูลก่อนสร้างครบถ้วน!</strong> พร้อมสร้างขั้นที่ 1 (ความยาว ${inp.totalMinutes} นาที / ${inp.episodeCount} ตอน / ${window.Cat2State.calc?.totalClips || 0} คลิป / ${window.Cat2State.calc?.totalScenes || 0} ฉาก)`;
  } else {
    box.className = 'p-3 rounded-xl bg-amber-950/40 border border-amber-700/70 text-xs text-amber-200 space-y-1';
    box.innerHTML = `
      <div class="font-bold">⚠️ คำแนะนำก่อนเริ่มสร้าง (ข้อ 8): ข้อมูลที่ยังขาดอยู่ ${missing.length} รายการ</div>
      <ul class="list-disc pl-5 text-[11px] space-y-0.5">${missing.map((m) => `<li>กรุณากรอก: <strong>${escapeHtml(m)}</strong></li>`).join('')}${tips.map((t) => `<li class="text-amber-300/80">แนะนำเพิ่ม: ${escapeHtml(t)}</li>`).join('')}</ul>`;
  }
}

function cat2SwitchStep(stepNum) {
  [1, 2, 3, 4].forEach((n) => {
    document.getElementById(`c2-step-${n}`).classList.toggle('hidden', n !== stepNum);
    const tab = document.getElementById(`c2-tab-${n}`);
    if (n === stepNum) {
      tab.className = 'px-4 py-2 rounded-xl text-xs font-bold bg-purple-600 text-white';
    } else {
      tab.className = 'px-4 py-2 rounded-xl text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700';
    }
  });
}

async function cat2CopyStepPrompt(stepNum) {
  const inp = cat2GetInputs();
  try {
    if (stepNum === 1) {
      const res = await apiJson('/api/movie/step1/prompt', { method: 'POST', body: JSON.stringify(inp) });
      openPromptPreviewModal('📋 Prompt ขั้นที่ 1: ชีตตัวละคร & โลก (ช่องหนัง 3D)', res.fullPrompt);
    } else if (stepNum === 2) {
      if (!window.Cat2State.step1Data) return showToast('กรุณาสร้างขั้นที่ 1 ก่อน', true);
      const res = await apiJson('/api/movie/step2/prompt', {
        method: 'POST',
        body: JSON.stringify({ step1Data: window.Cat2State.step1Data, calc: inp })
      });
      openPromptPreviewModal('📋 Prompt ขั้นที่ 2: โครงเรื่องทั้งซีซัน', res.fullPrompt);
    } else if (stepNum === 3) {
      const ctx = cat2GetSelectedClipContext();
      if (!ctx) return showToast('กรุณาสร้างขั้นที่ 2 และเลือกตอน/คลิปก่อน', true);
      const res = await apiJson('/api/movie/step3/prompt', { method: 'POST', body: JSON.stringify(ctx) });
      openPromptPreviewModal(`📋 Prompt ขั้นที่ 3: EP ${ctx.episode.epNumber} คลิปที่ ${ctx.clipPlan.clipNumberInEp}`, res.fullPrompt);
    }
  } catch (err) {
    showToast('❌ ' + err.message, true);
  }
}

async function cat2RunStep1() {
  const inp = cat2GetInputs();
  if (!inp.title || !inp.realStoryBasis || inp.realStoryBasis.length < 15) {
    return showToast('กรุณากรอกชื่อเรื่อง และเค้าโครงเรื่องจริงก่อนเริ่มสร้างครับ', true);
  }
  setBtnLoading('btn-c2-s1', true, '⏳ กำลังสร้างชีตตัวละคร...');
  try {
    const res = window.StudioState.hasServerAiKey
      ? await apiJson('/api/movie/step1/generate', { method: 'POST', body: JSON.stringify(inp) })
      : await browserFreeGenerateJson('/api/movie/step1/prompt', inp);
    cat2ApplyStep1(res.data);
    showToast('✅ สร้างขั้นที่ 1 (ชีตตัวละครและโลกของเรื่อง) สำเร็จ!');
  } catch (err) {
    showToast('❌ ' + err.message, true, 6500);
  } finally {
    setBtnLoading('btn-c2-s1', false);
  }
}

function cat2ApplyStep1(data) {
  window.Cat2State.step1Data = data;
  const out = document.getElementById('c2-step1-out');
  const chars = data.characters || [];
  const wb = data.worldBible || {};

  out.innerHTML = `
    <div class="bg-slate-950/90 border border-purple-800/60 rounded-xl p-4 space-y-2">
      <div class="flex items-center justify-between">
        <h4 class="text-base font-bold text-white">🌏 ${escapeHtml(data.seriesTitle || '')}</h4>
        <button onclick="copyText(window.Cat2State.step1Data.worldBible?.visualStyleTh || '', 'สไตล์ภาพ 3D')" class="px-2.5 py-1 rounded-lg bg-slate-800 text-purple-300 text-[11px]">📋 คัดลอกสไตล์ภาพรวม</button>
      </div>
      <p class="text-xs text-slate-200">${escapeHtml(data.logline || '')}</p>
      <div class="text-[11px] text-slate-400"><strong>อ้างอิงเรื่องจริง:</strong> ${escapeHtml(data.realStoryNote || '')}</div>
      <div class="text-[11px] text-purple-300"><strong>แก่นข้อคิดหลัก:</strong> ${escapeHtml(wb.coreMoralTheme || '')}</div>
      <div class="text-[11px] text-cyan-300"><strong>สไตล์ภาพ:</strong> ${escapeHtml(wb.visualStyleTh || '')}</div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
      ${chars
        .map(
          (ch, idx) => `
        <div class="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
          <div class="flex items-center justify-between">
            <div>
              <span class="text-sm font-bold text-white">👤 ${escapeHtml(ch.name)}</span>
              <span class="ml-1.5 px-2 py-0.5 rounded bg-purple-950 text-purple-300 text-[10px]">${escapeHtml(ch.role || '')}</span>
            </div>
            <button onclick="cat2DeleteChar(${idx})" class="text-slate-500 hover:text-rose-400 text-xs">🗑️</button>
          </div>
          <div class="grid grid-cols-2 gap-1 text-[11px] text-slate-300">
            <div><strong>เพศ/อายุ:</strong> ${escapeHtml(ch.gender || '')} • ${escapeHtml(ch.age || '')}</div>
            <div><strong>สไตล์พูด:</strong> ${escapeHtml(ch.speechStyle || '')}</div>
          </div>
          <div class="text-[11px] text-slate-300"><strong>นิสัย:</strong> ${escapeHtml(ch.personality || '')}</div>
          <div class="text-[11px] text-amber-300"><strong>ความสามารถพิเศษ:</strong> ${escapeHtml(ch.specialAbility || '-')}</div>
          <div class="bg-slate-900 border border-slate-800 rounded-lg p-2.5 space-y-1.5">
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-bold text-cyan-300">Prompt ภาพตัวละครคงที่ (ภาษาไทย)</span>
              <button onclick="copyText(window.Cat2State.step1Data.characters[${idx}].characterImagePromptTh, ' Prompt ตัวละคร ${escapeHtml(ch.name)} ')" class="px-2 py-0.5 rounded bg-cyan-900/60 text-cyan-200 text-[10px] font-semibold">📋 คัดลอก</button>
            </div>
            <div class="prompt-box text-[11px] text-slate-200">${escapeHtml(ch.characterImagePromptTh || ch.appearanceTh || '')}</div>
          </div>
        </div>`
        )
        .join('')}
    </div>
  `;
}

function cat2AddManualChar() {
  if (!window.Cat2State.step1Data) {
    window.Cat2State.step1Data = {
      seriesTitle: document.getElementById('c2-title').value.trim() || 'ซีรีส์ใหม่',
      logline: document.getElementById('c2-real-basis').value.trim(),
      worldBible: { visualStyleTh: document.getElementById('c2-style').value.trim() },
      characters: []
    };
  }
  const name = prompt('ชื่อตัวละคร:');
  if (!name) return;
  const role = prompt('บทบาท (เช่น พระเอก / นางเอก / อาจารย์):', 'ตัวละครสำคัญ') || '';
  const age = prompt('อายุและเพศ (เช่น ชาย อายุ 22 ปี):', '') || '';
  const ability = prompt('นิสัยและความสามารถพิเศษ:', '') || '';
  const appearance = prompt('ลักษณะหน้าตาและเครื่องแต่งกาย (สำหรับ Prompt 3D Guofeng):', '') || '';
  window.Cat2State.step1Data.characters.push({
    id: `char_${Date.now()}`,
    name,
    role,
    gender: age,
    age: '',
    personality: ability,
    specialAbility: ability,
    appearanceTh: appearance,
    characterImagePromptTh: `ภาพ 3D เสมือนจริง สไตล์ 3D Guofeng (国风) ตัวละคร ${name} (${age}) ${appearance} แสงเงาละเอียดระดับภาพยนตร์ พื้นหลังเรียบเพื่อคุมหน้าตาคงที่`
  });
  cat2ApplyStep1(window.Cat2State.step1Data);
}

function cat2DeleteChar(idx) {
  if (!window.Cat2State.step1Data?.characters) return;
  window.Cat2State.step1Data.characters.splice(idx, 1);
  cat2ApplyStep1(window.Cat2State.step1Data);
}

async function cat2RunStep2() {
  if (!window.Cat2State.step1Data) return showToast('กรุณาสร้างขั้นที่ 1 (ชีตตัวละคร) ก่อนครับ', true);
  setBtnLoading('btn-c2-s2', true, '⏳ กำลังวางโครงเรื่องทุกตอน...');
  try {
    const payload = { step1Data: window.Cat2State.step1Data, calc: cat2GetInputs() };
    const res = window.StudioState.hasServerAiKey
      ? await apiJson('/api/movie/step2/generate', { method: 'POST', body: JSON.stringify(payload) })
      : await browserFreeGenerateJson('/api/movie/step2/prompt', payload);
    cat2ApplyStep2(res.data);
    showToast('✅ สร้างโครงเรื่องทั้งซีซันเรียบร้อย! ตรวจแล้วไปขั้นที่ 3 ได้เลย');
  } catch (err) {
    showToast('❌ ' + err.message, true, 6500);
  } finally {
    setBtnLoading('btn-c2-s2', false);
  }
}

function cat2ApplyStep2(data) {
  window.Cat2State.step2Data = data;
  const out = document.getElementById('c2-step2-out');
  const eps = data.episodes || [];

  out.innerHTML = `
    <div class="bg-slate-950 border border-slate-800 rounded-xl p-4 text-xs text-slate-200">
      <strong class="text-purple-300">ภาพรวมทั้งซีซัน:</strong> ${escapeHtml(data.seasonArcSummary || '')}
    </div>
    <div class="space-y-3">
      ${eps
        .map(
          (ep) => `
        <div class="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="font-bold text-white text-sm">EP ${ep.epNumber}: ${escapeHtml(ep.title)}</div>
            <span class="px-2 py-0.5 rounded bg-purple-950 text-purple-300 text-[11px]">${(ep.clips || []).length} คลิปย่อย</span>
          </div>
          <p class="text-xs text-slate-300">${escapeHtml(ep.summary || '')}</p>
          <div class="text-[11px] text-emerald-300">💡 <strong>ข้อคิดท้ายตอน:</strong> ${escapeHtml(ep.moralLesson || '')}</div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
            ${(ep.clips || [])
              .map(
                (cl) => `
              <div class="p-2.5 rounded-lg bg-slate-900 border border-slate-800 flex items-start justify-between gap-2">
                <div class="text-[11px] space-y-0.5">
                  <div class="font-bold text-cyan-300">คลิป ${cl.clipNumberInEp} (#${cl.globalClipNumber}): ${escapeHtml(cl.clipTitle || '')}</div>
                  <div class="text-slate-400">${escapeHtml(cl.beatSummary || '')}</div>
                </div>
                <button onclick="cat2JumpToClip(${ep.epNumber}, ${cl.clipNumberInEp})" class="shrink-0 px-2 py-1 rounded bg-purple-700 hover:bg-purple-600 text-white text-[10px] font-bold">เขียนคลิปนี้</button>
              </div>`
              )
              .join('')}
          </div>
        </div>`
        )
        .join('')}
    </div>
  `;

  // Populate Step 3 dropdowns
  const epSel = document.getElementById('c2-sel-ep');
  epSel.innerHTML = eps.map((ep) => `<option value="${ep.epNumber}">EP ${ep.epNumber}: ${escapeHtml(ep.title)}</option>`).join('');
  cat2UpdateClipDropdown();
}

function cat2UpdateClipDropdown() {
  const eps = window.Cat2State.step2Data?.episodes || [];
  const epNum = Number(document.getElementById('c2-sel-ep').value);
  const ep = eps.find((e) => Number(e.epNumber) === epNum);
  const clipSel = document.getElementById('c2-sel-clip');
  if (!ep || !clipSel) return;
  clipSel.innerHTML = (ep.clips || [])
    .map((c) => {
      const done = window.Cat2State.generatedClips[`${ep.epNumber}_${c.clipNumberInEp}`] ? ' ✅' : '';
      return `<option value="${c.clipNumberInEp}">คลิป ${c.clipNumberInEp} (#${c.globalClipNumber}): ${escapeHtml(c.clipTitle || '')}${done}</option>`;
    })
    .join('');
}

function cat2JumpToClip(epNum, clipNum) {
  cat2SwitchStep(3);
  document.getElementById('c2-sel-ep').value = String(epNum);
  cat2UpdateClipDropdown();
  document.getElementById('c2-sel-clip').value = String(clipNum);
}

function cat2GetSelectedClipContext() {
  const eps = window.Cat2State.step2Data?.episodes || [];
  const epNum = Number(document.getElementById('c2-sel-ep').value);
  const clipNum = Number(document.getElementById('c2-sel-clip').value);
  const episode = eps.find((e) => Number(e.epNumber) === epNum);
  if (!episode) return null;
  const clipPlan = (episode.clips || []).find((c) => Number(c.clipNumberInEp) === clipNum);
  if (!clipPlan) return null;

  // Automatic continuity memory from previous clip
  let previousClipEnding = '';
  const prevKey = `${epNum}_${clipNum - 1}`;
  if (window.Cat2State.generatedClips[prevKey]?.endingStateForNextClip) {
    previousClipEnding = window.Cat2State.generatedClips[prevKey].endingStateForNextClip;
  } else if (clipNum > 1) {
    const prevPlan = (episode.clips || []).find((c) => Number(c.clipNumberInEp) === clipNum - 1);
    if (prevPlan?.endState) previousClipEnding = prevPlan.endState;
  }

  return {
    step1Data: window.Cat2State.step1Data,
    episode,
    clipPlan,
    calc: cat2GetInputs(),
    previousClipEnding,
    isLastClipOfEpisode: clipNum === (episode.clips || []).length,
    outroCta: document.getElementById('c2-cta').value.trim()
  };
}

async function cat2RunStep3() {
  const ctx = cat2GetSelectedClipContext();
  if (!ctx) return showToast('กรุณาสร้างขั้นที่ 2 และเลือกตอน/คลิปก่อน', true);
  setBtnLoading('btn-c2-s3', true, '⏳ กำลังเขียนบท 8 ฉากต่อเนื่อง...');
  try {
    const res = window.StudioState.hasServerAiKey
      ? await apiJson('/api/movie/step3/generate', { method: 'POST', body: JSON.stringify(ctx) })
      : await browserFreeGenerateJson('/api/movie/step3/prompt', ctx);
    cat2ApplyStep3(res.data);
    showToast(`✅ สร้างสคริปต์ EP ${ctx.episode.epNumber} คลิป ${ctx.clipPlan.clipNumberInEp} สำเร็จ!`);
  } catch (err) {
    showToast('❌ ' + err.message, true, 6500);
  } finally {
    setBtnLoading('btn-c2-s3', false);
  }
}

function cat2ApplyStep3(data) {
  const key = `${data.epNumber || 1}_${data.clipNumberInEp || 1}`;
  window.Cat2State.generatedClips[key] = data;
  window.Cat2ActiveClip = data;
  cat2UpdateClipDropdown();

  const out = document.getElementById('c2-step3-out');
  const scenes = data.scenes || [];
  out.innerHTML = `
    <div class="bg-slate-950 border border-fuchsia-800/60 rounded-xl p-4 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 class="text-base font-bold text-white">🎬 EP ${data.epNumber} คลิป ${data.clipNumberInEp}: ${escapeHtml(data.clipTitle || '')}</h4>
          <div class="text-xs text-fuchsia-300 mt-0.5">⚡ ฮุก 3 วิแรก: "${escapeHtml(data.hook3s || '')}"</div>
        </div>
        <div class="flex flex-wrap gap-2">
          <button onclick="synthesizeAndPlay(window.Cat2ActiveClip.fullVoiceoverScript)" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold">🔊 เจนเสียงคลิปนี้</button>
          <button onclick="copyText(window.Cat2ActiveClip.fullVoiceoverScript, 'บทเล่าเต็มคลิป')" class="px-3 py-1.5 rounded-lg bg-slate-800 text-cyan-300 text-xs font-semibold">📋 คัดลอกบทเล่าเต็ม</button>
          <button onclick="cat2SendClipToCat6()" class="px-3 py-1.5 rounded-lg bg-cyan-600 text-white text-xs font-bold">🚀 ส่งคลิปนี้ไปหมวด 6</button>
        </div>
      </div>

      <div class="text-xs text-slate-200 bg-slate-900 p-3 rounded-lg whitespace-pre-wrap leading-relaxed">${escapeHtml(data.fullVoiceoverScript || '')}</div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
        <div class="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-800/60 text-emerald-200">
          <strong>💡 ข้อคิด/คติเตือนใจ:</strong> ${escapeHtml(data.moralLesson || '')}
        </div>
        <div class="p-2.5 rounded-lg bg-blue-950/40 border border-blue-800/60 text-blue-200">
          <strong>🔔 บทชวนติดตาม:</strong> ${escapeHtml(data.outroCta || '')}
        </div>
      </div>
    </div>

    <div class="space-y-3">
      ${scenes
        .map(
          (sc, i) => `
        <div class="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="px-2.5 py-1 rounded-lg bg-purple-950 text-purple-300 text-xs font-bold">ฉากที่ ${sc.sceneNumber || i + 1} (${escapeHtml(sc.timeRange || '')})</span>
            <span class="text-[11px] text-slate-400">🔗 ต่อเนื่อง: ${escapeHtml(sc.continuityFromPrev || '')}</span>
          </div>
          <div class="text-xs text-white bg-slate-900 p-2.5 rounded-lg"><strong>บทเล่า:</strong> ${escapeHtml(sc.narration || '')}</div>
          ${
            (sc.dialogues || []).length > 0
              ? `<div class="text-xs text-amber-200 bg-amber-950/30 border border-amber-800/50 p-2.5 rounded-lg space-y-1">
                  <div class="font-bold text-amber-300">💬 บทพูดตัวละคร:</div>
                  ${sc.dialogues.map((d) => `<div>• <strong>${escapeHtml(d.speaker)}</strong> (${escapeHtml(d.tone || '')}): "${escapeHtml(d.line)}"</div>`).join('')}
                 </div>`
              : ''
          }
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div class="bg-slate-900 p-2.5 rounded-lg border border-slate-800 space-y-1">
              <div class="flex items-center justify-between">
                <span class="text-[10px] font-bold text-cyan-300">🖼️ Prompt สร้างภาพ (ภาษาไทย)</span>
                <button onclick="copyText(window.Cat2ActiveClip.scenes[${i}].imagePromptTh, ' Prompt ภาพฉาก ${i + 1} ')" class="text-[10px] text-cyan-400 hover:underline">📋 คัดลอก</button>
              </div>
              <div class="prompt-box text-[11px] text-slate-200">${escapeHtml(sc.imagePromptTh || '')}</div>
            </div>
            <div class="bg-slate-900 p-2.5 rounded-lg border border-slate-800 space-y-1">
              <div class="flex items-center justify-between">
                <span class="text-[10px] font-bold text-fuchsia-300">🎥 Prompt สร้างวิดีโอ 10 วิ (ภาษาไทย)</span>
                <button onclick="copyText(window.Cat2ActiveClip.scenes[${i}].videoPromptTh, ' Prompt วิดีโอฉาก ${i + 1} ')" class="text-[10px] text-fuchsia-400 hover:underline">📋 คัดลอก</button>
              </div>
              <div class="prompt-box text-[11px] text-slate-200">${escapeHtml(sc.videoPromptTh || '')}</div>
            </div>
          </div>
          <div class="text-[11px] text-slate-400">🔊 เสียงประกอบ: ${escapeHtml(sc.sfx || '')}</div>
        </div>`
        )
        .join('')}
    </div>
  `;
}

function cat2SendClipToCat6() {
  const d = window.Cat2ActiveClip;
  if (!d?.scenes?.length) return;
  const frames = d.scenes.map((sc, i) => ({
    frameNumber: i + 1,
    title: `EP${d.epNumber}-คลิป${d.clipNumberInEp} ฉาก ${sc.sceneNumber || i + 1}`,
    durationSec: 10,
    narration: sc.narration || '',
    subtitleText: sc.narration || '',
    visualPrompt: `${sc.imagePromptTh || ''}\n\n[วิดีโอ] ${sc.videoPromptTh || ''}`,
    motion: i % 2 === 0 ? 'zoom_in' : 'zoom_out',
    sfxNote: sc.sfx || ''
  }));
  window.cat6LoadExternalFrames(`EP${d.epNumber} คลิป ${d.clipNumberInEp}: ${d.clipTitle}`, frames, '16:9');
}

async function cat2RunFinale() {
  if (!window.Cat2State.step1Data || !window.Cat2State.step2Data) {
    return showToast('กรุณาสร้างขั้นที่ 1 และขั้นที่ 2 ก่อนครับ', true);
  }
  setBtnLoading('btn-c2-s4', true, '⏳ กำลังสร้างชื่อคลิปทั้งซีรีส์...');
  try {
    const res = await apiJson('/api/movie/finale/generate', {
      method: 'POST',
      body: JSON.stringify({ step1Data: window.Cat2State.step1Data, step2Data: window.Cat2State.step2Data })
    });
    window.Cat2State.finaleData = res.data;
    const out = document.getElementById('c2-step4-out');
    const masterTags = (res.data.masterHashtags || []).join(' ');
    out.innerHTML = `
      <div class="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
        <div class="flex items-center justify-between">
          <h4 class="text-sm font-bold text-white">🏷️ ${escapeHtml(res.data.seriesPlaylistTitle || '')}</h4>
          <button onclick="copyText(${JSON.stringify(masterTags)}, 'แฮชแท็กทั้งซีรีส์')" class="px-3 py-1 rounded-lg bg-slate-800 text-cyan-300 text-xs">📋 คัดลอกแฮชแท็กหลัก</button>
        </div>
        <p class="text-xs text-slate-300">${escapeHtml(res.data.seriesDescription || '')}</p>
        <div class="text-xs text-sky-400">${escapeHtml(masterTags)}</div>
        <div class="space-y-2 pt-2">
          ${(res.data.episodeTitles || [])
            .map(
              (ep) => `
            <div class="p-3 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
              <div class="text-xs">
                <div class="font-bold text-white">EP ${ep.epNumber}: ${escapeHtml(ep.viralTitle)}</div>
                <div class="text-[11px] text-slate-400">สำรอง: ${escapeHtml(ep.altTitle || '')}</div>
                <div class="text-[11px] text-sky-400">${escapeHtml((ep.hashtags || []).join(' '))}</div>
              </div>
              <button onclick="copyText(${JSON.stringify(ep.viralTitle + '\n' + (ep.hashtags || []).join(' '))}, 'ชื่อคลิป EP ${ep.epNumber}')" class="px-2.5 py-1 rounded bg-slate-800 text-xs text-cyan-300 shrink-0">📋 คัดลอก</button>
            </div>`
            )
            .join('')}
        </div>
      </div>`;
    showToast('✅ สร้างชื่อคลิปและแฮชแท็กทั้งซีรีส์เรียบร้อย!');
  } catch (err) {
    showToast('❌ ' + err.message, true);
  } finally {
    setBtnLoading('btn-c2-s4', false);
  }
}

async function cat2SaveProject() {
  try {
    await apiJson('/api/movie/save', {
      method: 'POST',
      body: JSON.stringify({
        title: window.Cat2State.step1Data?.seriesTitle || document.getElementById('c2-title').value || 'ซีรีส์ 3D',
        state: window.Cat2State
      })
    });
    showToast('💾 บันทึกข้อมูลซีรีส์ลงเครื่องแล้ว');
  } catch (err) {
    showToast('❌ ' + err.message, true);
  }
}

function cat2ExportCsv() {
  const calc = window.Cat2State.calc;
  if (!calc) return;
  const rows = [
    ['รายการ', 'ค่า'],
    ['ความยาวเรื่องรวม (นาที)', calc.totalMinutes],
    ['จำนวนตอน (EP)', calc.episodeCount],
    ['ความยาวต่อฉาก (วินาที)', calc.sceneDurationSec],
    ['จำนวนฉากต่อคลิป', calc.scenesPerClip],
    ['ความยาวต่อคลิป', calc.clipDurationLabel],
    ['จำนวนคลิปทั้งเรื่อง', calc.totalClips],
    ['จำนวนฉากทั้งเรื่อง', calc.totalScenes],
    [''],
    ['ตอนที่', 'ชื่อตอน', 'คลิปที่', 'ชื่อคลิป', 'เรื่องย่อคลิป']
  ];
  (window.Cat2State.step2Data?.episodes || []).forEach((ep) => {
    (ep.clips || []).forEach((cl) => {
      rows.push([ep.epNumber, ep.title, cl.clipNumberInEp, cl.clipTitle, cl.beatSummary]);
    });
  });
  const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  downloadTextFile('movie_series_plan.csv', csv, 'text/csv;charset=utf-8');
  showToast('📊 ดาวน์โหลดตารางซีรีส์ (CSV) เรียบร้อยแล้ว');
}

// ============================================================================
// MODULE 3: ช่องขายของ (MULTI-IMAGE VIRAL SOFT-SELL AD)
// ============================================================================
window.Cat3State = {
  images: [], // [{ filename, url, originalName }]
  productInfo: null,
  scriptData: null
};

async function cat3UploadImages(event) {
  const files = Array.from(event.target.files || []);
  if (files.length === 0) return;
  const form = new FormData();
  files.forEach((f) => form.append('images', f));

  try {
    showToast(`📸 กำลังอัปโหลดรูปสินค้า ${files.length} รูป...`);
    const res = await fetch('/api/ecommerce/upload-images', { method: 'POST', body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed');
    window.Cat3State.images.push(...(data.images || []));
    cat3RenderGallery();
    showToast(`✅ อัปโหลดรูปสินค้าสำเร็จ (รวม ${window.Cat3State.images.length} รูป)`);
  } catch (err) {
    showToast('❌ ' + err.message, true);
  }
  event.target.value = '';
}

function cat3RenderGallery() {
  const gal = document.getElementById('c3-img-gallery');
  document.getElementById('c3-img-count').textContent = `${window.Cat3State.images.length} รูป`;
  gal.innerHTML = window.Cat3State.images
    .map(
      (img, idx) => `
    <div class="relative aspect-square rounded-xl overflow-hidden border border-slate-700 bg-slate-950 group">
      <img src="${escapeHtml(img.url)}" class="w-full h-full object-cover" />
      <button onclick="cat3RemoveImg(${idx})" class="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/80 text-rose-400 text-[10px] opacity-0 group-hover:opacity-100 transition">✕</button>
    </div>`
    )
    .join('');
}

function cat3RemoveImg(idx) {
  window.Cat3State.images.splice(idx, 1);
  cat3RenderGallery();
}

async function cat3AnalyzeImages() {
  if (window.Cat3State.images.length === 0) {
    return showToast('กรุณาอัปโหลดรูปภาพสินค้าอย่างน้อย 1 รูปก่อนวิเคราะห์', true);
  }
  setBtnLoading('btn-c3-vision', true, '⏳ AI กำลังอ่านสเปกจากรูป...');
  try {
    const res = await apiJson('/api/ecommerce/analyze-images', {
      method: 'POST',
      body: JSON.stringify({
        imageFilenames: window.Cat3State.images.map((i) => i.filename),
        extraNote: document.getElementById('c3-extra-note').value.trim()
      })
    });
    const d = res.data || {};
    window.Cat3State.productInfo = d;
    document.getElementById('c3-prod-name').value = d.productName || '';
    document.getElementById('c3-prod-price').value = d.price || '';
    document.getElementById('c3-prod-masked').value = d.maskedPrice || '';
    document.getElementById('c3-prod-specs').value = [d.specsAndVisuals, ...(d.keySellingPoints || [])].filter(Boolean).join(' • ');
    showToast(`✅ วิเคราะห์สินค้าจาก ${res.imageCount} รูปสำเร็จ (${res.provider})`);
  } catch (err) {
    showToast('❌ ' + err.message, true, 6000);
  } finally {
    setBtnLoading('btn-c3-vision', false);
  }
}

function cat3GetScriptPayload() {
  const productInfo = {
    ...(window.Cat3State.productInfo || {}),
    productName: document.getElementById('c3-prod-name').value.trim(),
    price: document.getElementById('c3-prod-price').value.trim(),
    maskedPrice: document.getElementById('c3-prod-masked').value.trim(),
    specsAndVisuals: document.getElementById('c3-prod-specs').value.trim()
  };
  return {
    productInfo,
    imageFilenames: window.Cat3State.images.map((i) => i.filename),
    adStyle: document.getElementById('c3-style').value,
    noTextOnScreen: document.getElementById('c3-notext').checked,
    dialect: document.getElementById('c3-dialect').value,
    characterGroup: document.getElementById('c3-chars').value.trim(),
    sceneDurationSec: Number(document.getElementById('c3-scene-sec').value || 8)
  };
}

async function cat3CopyPrompt() {
  const payload = cat3GetScriptPayload();
  if (!payload.productInfo.productName) return showToast('กรุณากรอกชื่อสินค้าก่อน', true);
  const res = await apiJson('/api/ecommerce/script/prompt', { method: 'POST', body: JSON.stringify(payload) });
  openPromptPreviewModal('📋 Prompt หมวด 3 (ช่องขายของ 4 ฉากขายเนียน)', res.fullPrompt);
}

async function cat3GenerateScript() {
  const payload = cat3GetScriptPayload();
  if (!payload.productInfo.productName) return showToast('กรุณากรอกชื่อสินค้า หรือวิเคราะห์จากรูปก่อนครับ', true);
  setBtnLoading('btn-c3-gen', true, '⏳ กำลังแต่งละครสั้นขายเนียน 4 ฉาก...');
  try {
    const res = window.StudioState.hasServerAiKey
      ? await apiJson('/api/ecommerce/script/generate', { method: 'POST', body: JSON.stringify(payload) })
      : await browserFreeGenerateJson('/api/ecommerce/script/prompt', payload);
    cat3RenderScript(res.data, `${res.provider} (${res.model})`);
    showToast('✅ สร้างสคริปต์ขายของ 4 ฉากเรียบร้อย!');
  } catch (err) {
    showToast('❌ ' + err.message, true, 6500);
  } finally {
    setBtnLoading('btn-c3-gen', false);
  }
}

function cat3FormatScenePlaintext(sc) {
  const beats = (sc.beats || []).map((b) => `${b.range}: ${b.action}`).join('\n');
  const dials = (sc.dialogues || []).map((d) => ` - ${d.time} ${d.speaker}${d.tone ? ' ' + d.tone : ''}: "${d.line}"`).join('\n');
  return [
    `ฉาก ${sc.sceneNumber} (${sc.timeRange}): ${sc.phaseTitle}`,
    `สินค้า: ${sc.productNote}`,
    `สไตล์: ${sc.styleNote}`,
    `ฉาก: ${sc.setting}`,
    `ตัวละคร: ${sc.characters}`,
    beats,
    `เสียงพูด:\n${dials}`,
    `เสียง: ${sc.sfx}`
  ].join('\n');
}

function cat3RenderScript(data, sourceBadge = 'AI') {
  window.Cat3State.scriptData = data;
  const box = document.getElementById('c3-result');
  box.classList.remove('hidden');
  const scenes = data.scenes || [];
  const tags = (data.hashtags || []).join(' ');

  box.innerHTML = `
    <div class="glass-card rounded-2xl p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <span class="px-2.5 py-0.5 rounded-full bg-emerald-950 border border-emerald-700 text-emerald-300 text-[10px] font-semibold">แหล่งสร้าง: ${escapeHtml(sourceBadge)}</span>
          <h3 class="text-lg font-bold text-white mt-1">🛒 สคริปต์โฆษณาขายเนียน 4 ฉาก</h3>
          <p class="text-xs text-slate-400">${escapeHtml(data.conceptSummary || '')}</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button onclick="cat3CopyAllScenes()" class="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 text-xs font-semibold border border-slate-700">📋 คัดลอกทั้ง 4 ฉาก</button>
          <button onclick="cat3SendToCat6()" class="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold">🚀 ส่งไปสร้างคลิป (หมวด 6)</button>
        </div>
      </div>

      ${
        data.policyCheck
          ? `<div class="p-3 rounded-xl text-xs ${data.policyCheck.isSafe ? 'bg-emerald-950/40 border border-emerald-800 text-emerald-200' : 'bg-amber-950/40 border border-amber-800 text-amber-200'}">
              🛡️ <strong>ตรวจกฎ TikTok Shop / Shopee:</strong> ${escapeHtml(data.policyCheck.notes || 'ปลอดภัย ไม่มีคำโอ้อวดเกินจริง')}
             </div>`
          : ''
      }

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${scenes
          .map((sc, i) => {
            const plain = cat3FormatScenePlaintext(sc);
            return `
          <div class="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
            <div class="flex items-center justify-between">
              <span class="px-2.5 py-1 rounded-lg bg-emerald-950 text-emerald-300 text-xs font-bold">ฉาก ${sc.sceneNumber} (${escapeHtml(sc.timeRange)}): ${escapeHtml(sc.phaseTitle)}</span>
              <button onclick="copyText(cat3FormatScenePlaintext(window.Cat3State.scriptData.scenes[${i}]), ' Prompt ฉาก ${sc.sceneNumber} ')" class="px-2.5 py-1 rounded-lg bg-blue-900/60 hover:bg-blue-800 text-blue-200 text-[11px] font-semibold">📋 คัดลอกฉากนี้</button>
            </div>
            <div class="prompt-box text-xs text-slate-200 bg-slate-900/70 p-3 rounded-lg leading-relaxed">${escapeHtml(plain)}</div>
          </div>`;
          })
          .join('')}
      </div>

      <!-- Title, Caption, Hashtags -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-3 pt-2">
        <div class="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-amber-300">📌 ชื่อคลิป</span>
            <button onclick="copyText(window.Cat3State.scriptData.videoTitle, 'ชื่อคลิป')" class="text-[11px] text-cyan-400">📋 คัดลอก</button>
          </div>
          <div class="text-xs text-white font-medium">${escapeHtml(data.videoTitle || '')}</div>
        </div>

        <div class="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-emerald-300">📝 แคปชันพร้อมลงขาย</span>
            <button onclick="copyText(window.Cat3State.scriptData.caption, 'แคปชัน')" class="text-[11px] text-cyan-400">📋 คัดลอก</button>
          </div>
          <div class="text-xs text-slate-200 whitespace-pre-wrap">${escapeHtml(data.caption || '')}</div>
        </div>

        <div class="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-sky-300">#️⃣ แฮชแท็ก</span>
            <button onclick="copyText(${JSON.stringify(tags)}, 'แฮชแท็ก')" class="text-[11px] text-cyan-400">📋 คัดลอก</button>
          </div>
          <div class="text-xs text-sky-400 leading-relaxed">${escapeHtml(tags)}</div>
        </div>
      </div>
    </div>
  `;
}

function cat3CopyAllScenes() {
  if (!window.Cat3State.scriptData) return;
  const txt = (window.Cat3State.scriptData.scenes || []).map(cat3FormatScenePlaintext).join('\n\n====================\n\n');
  copyText(txt, 'สคริปต์ขายของทั้ง 4 ฉาก');
}

function cat3SendToCat6() {
  const d = window.Cat3State.scriptData;
  if (!d?.scenes?.length) return;
  const frames = d.scenes.map((sc, i) => {
    const spoken = (sc.dialogues || []).map((dl) => dl.line).join(' ');
    return {
      frameNumber: i + 1,
      title: `ฉาก ${sc.sceneNumber}: ${sc.phaseTitle}`,
      durationSec: 8,
      narration: spoken,
      subtitleText: spoken,
      visualPrompt: cat3FormatScenePlaintext(sc),
      motion: 'zoom_in',
      sfxNote: sc.sfx || ''
    };
  });
  window.cat6LoadExternalFrames(d.videoTitle || 'โฆษณาขายเนียน', frames, '9:16');
}

function cat3LoadExample() {
  document.getElementById('c3-prod-name').value = 'จักรยานแม่บ้าน KINGKONG รุ่น UT2401WH';
  document.getElementById('c3-prod-price').value = '1,590 บาท';
  document.getElementById('c3-prod-masked').value = '159X.-';
  document.getElementById('c3-prod-specs').value = 'ขนาด 24 นิ้ว สีขาว ตะกร้าหน้าสานสีน้ำตาล เบาะน้ำตาล เบาะซ้อนท้ายน้ำตาล ขาตั้งข้าง เก็บเงินปลายทางได้';

  cat3RenderScript(
    {
      conceptSummary: 'ละครสั้นผัวเมียอีสานไปตลาด ไข่แตกผัวนั่งขำ สุดท้ายรถผัวน้ำมันหมด ลูกสาวขี่จักรยานแม่บ้านคันใหม่โผล่มาแบบเนียนๆ',
      policyCheck: { isSafe: true, notes: 'ผ่านเกณฑ์ Shopee Video / TikTok Shop — ไม่มีการเคลมโอ้อวดเกินจริง ราคาซ่อนหลักท้ายเรียบร้อย' },
      scenes: [
        {
          sceneNumber: 1,
          timeRange: '0-8 วินาที',
          phaseTitle: 'ปัญหา',
          productNote: 'ยังไม่โชว์สินค้าที่ขาย (ใช้จักรยานเก่าสนิมเขรอะแทนในฉากนี้)',
          styleNote: 'โฆษณาทีวีไทยยุค 90 ภาพสีเพี้ยนเหมือนเทปวิดีโอ มีเส้นสแกน ภาพสั่นเล็กน้อย ห้ามมีตัวหนังสือ ซับไตเติล หรือโลโก้ซ้อนบนจอ',
          setting: 'ถนนลูกรังหน้าตลาดเช้าในหมู่บ้านอีสาน มีแผงขายผักและเสียงคนพลุกพล่าน',
          characters: 'เมียวัย 45 ผมม้วนมัดหลวมๆ เสื้อลายดอก ผ้าซิ่น หมวกกันแดดใบกว้าง / ผัววัย 50 หนวดบาง เสื้อกล้าม กางเกงขาสั้น นั่งอยู่บนมอเตอร์ไซค์เก่าริมถนน',
          beats: [
            { range: '0.0-3.0 วินาที', action: 'เมียขี่จักรยานเก่าสนิมเขรอะ ถุงของเต็มสองข้างแฮนด์เอียงซ้ายเอียงขวา ทรงตัวสั่นเทา' },
            { range: '3.0-6.0 วินาที', action: 'โซ่หลุด จักรยานเซ ล้มลงไปกับพื้น ผักกับไข่หล่นเกลื่อนถนน ไข่แตกเละ' },
            { range: '6.0-8.0 วินาที', action: 'ผัวนั่งบนมอเตอร์ไซค์ริมถนน หัวเราะลั่นตัวโยก ชี้มือไปที่เมีย' }
          ],
          dialogues: [
            { time: '2.0 วินาที', speaker: 'เมีย', tone: 'เสียงหอบ', line: 'ไข่ๆๆ! อย่าแตกเด้อ!' },
            { time: '4.5 วินาที', speaker: 'เมีย', tone: 'เสียงหมดหวัง', line: 'ไข่แตกหมดแล้ว!' },
            { time: '6.0 วินาที', speaker: 'ผัว', tone: 'เสียงขำ', line: 'บ่เป็นหยัง กินไข่เจียวไปก่อน!' }
          ],
          sfx: 'เสียงตลาดเช้าไกลๆ / เสียงโซ่หลุด "แกร๊ก" / เสียงไข่แตก "แปะ" / เสียงผัวหัวเราะ'
        },
        {
          sceneNumber: 2,
          timeRange: '8-16 วินาที',
          phaseTitle: 'หักมุมกวนๆ',
          productNote: 'ยังไม่โชว์สินค้าที่ขาย',
          styleNote: 'เหมือนฉาก 1 ห้ามมีตัวหนังสือบนจอ',
          setting: 'ถนนลูกรังเดิม แสงแดดจัดตอนสาย',
          characters: 'เมีย / ผัว',
          beats: [
            { range: '8.0-11.0 วินาที', action: 'เมียลุกขึ้นปัดฝุ่น ยืนเท้าสะเอว จ้องผัวด้วยสายตาเอาเรื่อง' },
            { range: '11.0-14.0 วินาที', action: 'ผัวรีบสตาร์ทมอเตอร์ไซค์เพื่อทำท่าจะไปช่วย แต่เครื่องไม่ติด สตาร์ทหลายครั้งหน้าเอ๋อ' },
            { range: '14.0-16.0 วินาที', action: 'เมียหัวเราะลั่น ผัวหน้าเจื่อน ลงจากรถมาเข็นมอเตอร์ไซค์ด้วยท่าทางหมดอาลัย' }
          ],
          dialogues: [
            { time: '8.5 วินาที', speaker: 'เมีย', tone: 'เสียงตะโกนดุ', line: 'บักควาย! เจ้านั่งหัวเราะอยู่นั่น บ่ช่วยข่อยบ้างเลย!' },
            { time: '11.5 วินาที', speaker: 'ผัว', tone: 'เสียงตกใจ', line: 'ข่อยสิไปช่วยอยู่นี่... เอ๊ะ รถสตาร์ทบ่ติด!' },
            { time: '13.5 วินาที', speaker: 'เมีย', tone: 'เสียงขำ', line: 'น้ำมันหมดอีกแล้วแม่นบ่?' },
            { time: '15.0 วินาที', speaker: 'ผัว', tone: 'เสียงเอือม', line: '...แม่นอยู่' }
          ],
          sfx: 'เสียงสตาร์ทรถ "แกร๊กๆ" ไม่ติด / เสียงเมียหัวเราะ / เสียงล้อมอเตอร์ไซค์กลิ้งบนถนนลูกรัง'
        },
        {
          sceneNumber: 3,
          timeRange: '16-24 วินาที',
          phaseTitle: 'สินค้าโผล่เนียนๆ',
          productNote: 'จักรยานแม่บ้าน KINGKONG รุ่น UT2401WH ขนาด 24 นิ้ว สีขาว ตะกร้าหน้าสานสีน้ำตาล เบาะน้ำตาล เบาะซ้อนท้ายน้ำตาล ขาตั้งข้าง (ใช้ภาพสินค้าเป็นภาพอ้างอิง)',
          styleNote: 'เหมือนเดิม ห้ามมีตัวหนังสือซ้อนบนจอ',
          setting: 'ถนนลูกรังเดิม แสงแดดอบอุ่น',
          characters: 'ลูกสาววัย 25 ผมรวบสูง เสื้อยืดสีพาสเทล กางเกงยีนส์ ขี่จักรยานสีขาว / เมีย / ผัว (ยังเข็นมอเตอร์ไซค์อยู่ไกลๆ ในฉากหลัง)',
          beats: [
            { range: '16.0-19.0 วินาที', action: 'ลูกสาวขี่จักรยานสีขาวเข้ามาจากหลังกล้องอย่างช้าๆ ตะกร้าหน้าสานสีน้ำตาลเต็มไปด้วยผัก ยิ้มสดใส เบรกหยุดข้างแม่' },
            { range: '19.0-22.0 วินาที', action: 'ลูกสาวชี้ไปที่ตะกร้าหน้าและเบาะซ้อนท้าย ตบเบาะเบาๆ โชว์ ขาตั้งข้างกางลงมาเสียงแกร๊กๆ' },
            { range: '22.0-24.0 วินาที', action: 'แม่เดินวนรอบจักรยาน ลูบตะกร้าสานอย่างชื่นชม ตาลุกวาว' }
          ],
          dialogues: [
            { time: '16.5 วินาที', speaker: 'ลูกสาว', tone: 'เสียงสดใส', line: 'แม่! ลองคันนี้เด้อ จักรยานแม่บ้านสีขาว 24 นิ้ว!' },
            { time: '19.5 วินาที', speaker: 'ลูกสาว', tone: '', line: 'ตะกร้าหน้าใหญ่ ใส่ของได้หลาย มีเบาะซ้อนท้ายด้วย!' },
            { time: '22.5 วินาที', speaker: 'เมีย', tone: 'เสียงตื่นเต้น', line: 'โอ้โฮ ตะกร้าอีหลีใหญ่เด้อ!' }
          ],
          sfx: 'เสียงกระดิ่งจักรยาน "กริ๊ง" / เสียงล้อหมุนเบาๆ / เสียงขาตั้งกางลง "แกร๊ก"'
        },
        {
          sceneNumber: 4,
          timeRange: '24-32 วินาที',
          phaseTitle: 'ขายเนียนๆ + หักมุมท้าย',
          productNote: 'จักรยานแม่บ้านสีขาว 24 นิ้ว (ตามภาพอ้างอิง)',
          styleNote: 'เหมือนเดิม ห้ามมีตัวหนังสือซ้อนบนจอ',
          setting: 'ถนนลูกรังเดิม แสงบ่ายอบอุ่น',
          characters: 'ลูกสาว / เมีย / ผัว',
          beats: [
            { range: '24.0-27.0 วินาที', action: 'ลูกสาวยื่นมือถือให้แม่ดูหน้าสินค้า แม่พยักหน้าหงึกๆ ยิ้มกว้าง' },
            { range: '27.0-30.0 วินาที', action: 'แม่ขึ้นนั่งบนจักรยานคันใหม่ ถีบออกไปอย่างคล่องแคล่ว ตะกร้าหน้าสะท้อนแสง ผมปลิวไสว' },
            { range: '30.0-32.0 วินาที', action: 'ผัวเข็นมอเตอร์ไซค์ตามมาหอบแฮ่กๆ ยื่นมือไปข้างหน้า ทำหน้าอ้อนวอน ลูกสาวยืนหัวเราะลั่น ภาพหยุดนิ่งแบบเฟรมโฆษณาเก่า' }
          ],
          dialogues: [
            { time: '24.5 วินาที', speaker: 'ลูกสาว', tone: '', line: 'ราคาเริ่มต้นเพียง 1,590 บาท เก็บเงินปลายทางได้เด้อ' },
            { time: '27.5 วินาที', speaker: 'เมีย', tone: 'เสียงสนุก', line: 'ข่อยไปตลาดก่อนเด้อ!' },
            { time: '29.0 วินาที', speaker: 'ผัว', tone: 'เสียงหอบ', line: 'รอข่อยแหน่! ข่อยเข็นรถอยู่นี่!' },
            { time: '31.0 วินาที', speaker: 'ลูกสาว', tone: '', line: 'กดตะกร้าเลยเด้อ!' }
          ],
          sfx: 'เสียงกระดิ่งจักรยาน "กริ๊งๆ" / เสียงฝีเท้าผัววิ่งตุบๆ / กลองรัวสั้นๆ ปิดฉาก'
        }
      ],
      videoTitle: 'ไข่แตกหมดถุง ผัวนั่งหัวเราะ แต่รถผัวน้ำมันหมด! 😂 จักรยานแม่บ้านสีขาว 24 นิ้ว ตะกร้าหน้าใหญ่ เริ่มเพียง 159X.-',
      caption:
        'ไปตลาดเช้า ไข่แตกหมดถุง ผัวนั่งหัวเราะ แต่สุดท้ายรถผัวน้ำมันหมดต้องเข็น 🤣\nเมียขี่จักรยานคันใหม่ไปตลาดก่อน ทิ้งผัวไว้ข้างหลัง 😂\n\n🚲 จักรยานแม่บ้าน KINGKONG รุ่น UT2401WH\n✅ ขนาด 24 นิ้ว สีขาว\n✅ ตะกร้าหน้าสานใหญ่ ใส่ของได้เยอะ\n✅ มีเบาะซ้อนท้าย และขาตั้งข้าง\n✅ เก็บเงินปลายทางได้\n💰 ราคาเริ่มต้นเพียง 159X บาท\n\n🛒 กดสั่งซื้อที่นี่ 👉 [ใส่ลิงก์ของคุณตรงนี้]',
      hashtags: ['#จักรยาน', '#จักรยานแม่บ้าน', '#จักรยานสีขาว', '#จักรยานไปตลาด', '#อีสาน', '#ผัวเมีย', '#ของมันต้องมี', '#ปักตะกร้า', '#ShopeeVideo', '#คลิปฮา']
    },
    'ตัวอย่างพร้อมใช้งาน'
  );
  showToast('📖 โหลดตัวอย่าง จักรยานแม่บ้าน KINGKONG เรียบร้อย!');
}
