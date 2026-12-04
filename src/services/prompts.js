/**
 * Master Prompt Builders for all 6 Creator Studio Categories.
 * Every prompt is usable BOTH via live API (Claude / Gemini) AND via 1-click "Copy Prompt -> Paste JSON back".
 */

function formatMinSec(totalSec) {
  const s = Math.max(0, Math.round(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

// ============================================================================
// CATEGORY 1: ช่องทหาร (MILITARY CHANNEL)
// ============================================================================
function buildMilitaryPrompt({
  topic,
  factSheet = '',
  totalDurationSec = 210,
  sceneDurationSec = 10,
  aspectRatio = '16:9',
  channelName = 'หลอนแค่นี้หรอ',
  slogan = 'โลกมันเครียด อย่าไปซีเรียสกับมัน',
  openingStyle = 'เปิดตัวด้วยการยิง/ทะยานของยุทโธปกรณ์สุดดุดันเดือดพล่าน'
}) {
  const sceneCount = Math.max(3, Math.round(totalDurationSec / sceneDurationSec));
  const durationLabel = formatMinSec(totalDurationSec);
  const outroCount = sceneCount >= 12 ? 3 : sceneCount >= 6 ? 2 : 1;

  const systemPrompt = `คุณคือนักเขียนบทสารคดีอาวุธยุทโธปกรณ์และผู้กำกับคลิป YouTube/TikTok มืออาชีพ
กฎเหล็กที่ต้องปฏิบัติตาม 100%:
1. เขียนบทพากย์เต็มเรื่อง (fullVoiceoverScript) โดยแปลงตัวเลขและตัวย่อภาษาอังกฤษทั้งหมดเป็นคำอ่านภาษาไทยสำหรับ AI TTS เช่น "LGM-30G" -> "แอลจีเอ็ม สามศูนย์ จี", "1970" -> "หนึ่งพันเก้าร้อยเจ็ดสิบ", "400" -> "สี่ร้อย", "6,800" -> "หกพันแปดร้อย", "2026" -> "สองพันยี่สิบหก" ห้ามใส่ตัวเลขอารบิกหรือตัวย่อภาษาอังกฤษปนในบทพากย์เต็ม
2. ตรวจสอบคำอ่านระหว่างบทพากย์เต็มและเสียงพากย์รายฉากให้สะกดตรงกัน 100% ห้ามเพี้ยน (เช่น ห้ามสลับ จี กับ เจ)
3. ยึดข้อเท็จจริงและตัวเลขจาก Fact Sheet ที่ผู้ใช้ให้เป็นหลัก ห้ามแต่งสเปกอาวุธมั่ว
4. เนื้อหาต้องปลอดภัย (Safe Content): เน้นประวัติศาสตร์ วิศวกรรม และเทคโนโลยีการทดสอบเท่านั้น ไม่มีภาพความรุนแรงหรือการบาดเจ็บของมนุษย์ และใส่ประโยคย้ำเพื่อความรู้ก่อนสรุปจบ
5. ตอบกลับเป็น JSON ที่ถูกต้องตามโครงสร้างเท่านั้น ห้ามมีข้อความเกริ่นนำนอก JSON`;

  const userPrompt = `สร้างสคริปต์ช่องทหารครบชุดสำหรับหัวข้อ: "${topic}"
${factSheet ? `\nข้อมูลข้อเท็จจริง / สเปกที่ต้องยึดเป็นหลัก (Fact Sheet):\n${factSheet}\n` : ''}
ข้อกำหนดการผลิต:
- ความยาวเสียงรวมเป้าหมาย: ${durationLabel} นาที (${totalDurationSec} วินาที)
- แบ่งเป็นทั้งหมด ${sceneCount} ฉาก (ฉากละ ${sceneDurationSec} วินาที ตั้งแต่ 0:00 ถึง ${durationLabel})
- สัดส่วนภาพ: ${aspectRatio}
- ฉากที่ 1: ${openingStyle}
- ${outroCount} ฉากสุดท้าย: ปิดด้วยสโลแกน "${slogan}" และโลโก้ช่อง "${channelName}" (Fade to Black)

จงตอบกลับเป็น JSON ตามรูปแบบนี้เป๊ะๆ:
{
  "title": "ชื่อเรื่องหลัก",
  "durationLabel": "${durationLabel}",
  "sceneCount": ${sceneCount},
  "fullVoiceoverScript": "บทพากย์เต็มเรื่องสำหรับนำไปเจนเสียง (แปลงตัวเลขและตัวย่อเป็นคำอ่านภาษาไทยทั้งหมด ย่อหน้าอ่านง่าย รวมข้อความย้ำเพื่อความรู้และสโลแกนปิดท้าย '${slogan}')",
  "globalPrompt": "High-quality ${aspectRatio === '9:16' ? 'vertical' : 'horizontal'} HD video (${aspectRatio}). Epic cinematic military documentary aesthetic ... Safe content: test launches and technical showcase only. No human casualties, no gore.",
  "scenes": [
    {
      "sceneNumber": 1,
      "timeRange": "0:00-0:10",
      "sceneTitle": "ชื่อฉากสั้นๆ ในวงเล็บเหลี่ยม",
      "voiceover": "บทพากย์ของฉากนี้ (ตรงกับบทพากย์เต็ม)",
      "vehicleOrSubject": "ยานพาหนะ/วัตถุหลัก (วางบล็อก...)",
      "setting": "ฉาก/สถานที่ แนวภาพยนตร์",
      "firstHalf": "0.0-5.0 วินาที: ภาพแนวภาพยนตร์ (Cinematic) ...",
      "secondHalf": "5.0-10.0 วินาที: ...",
      "sound": "เสียง: ..."
    }
  ],
  "videoTitles": [
    "ไอเดียชื่อคลิปหลักแนวสารคดีอาวุธดึงดูดคลิก ... ${channelName}?",
    "ไอเดียชื่อคลิปทางเลือกที่ 2"
  ],
  "hashtags": ["#${channelName.replace(/\s+/g, '')}", "#สารคดีอาวุธ", "#เล่าเรื่องอาวุธ", "#ยุทโธปกรณ์"]
}

หมายเหตุสำคัญ: ต้องสร้างอาเรย์ scenes ให้ครบทั้ง ${sceneCount} ฉาก (ฉากที่ 1 ถึงฉากที่ ${sceneCount}) ห้ามย่อหรือข้ามฉากเด็ดขาด`;

  return { systemPrompt, userPrompt, sceneCount, durationLabel };
}

// ============================================================================
// CATEGORY 2: ช่องหนัง (3D GUOFENG / REALISTIC 3D SERIES STUDIO)
// ============================================================================
function calculateMovieSeries({
  totalMinutes = 60,
  episodeCount = 8,
  sceneDurationSec = 10,
  scenesPerClip = 8
}) {
  const safeMinutes = Math.max(1, Number(totalMinutes) || 60);
  const safeEps = Math.max(1, Number(episodeCount) || 8);
  const safeSceneSec = Math.max(3, Number(sceneDurationSec) || 10);
  const safeScenesPerClip = Math.max(1, Number(scenesPerClip) || 8);

  const clipDurationSec = safeSceneSec * safeScenesPerClip;
  const totalClips = Math.ceil((safeMinutes * 60) / clipDurationSec);
  const totalScenes = totalClips * safeScenesPerClip;
  const avgMinutesPerEp = Number((safeMinutes / safeEps).toFixed(1));
  const avgClipsPerEp = Number((totalClips / safeEps).toFixed(1));

  // Distribute totalClips evenly across episodes
  const baseClips = Math.floor(totalClips / safeEps);
  const extraClips = totalClips % safeEps;
  const episodePlan = [];
  let runningClip = 1;
  for (let ep = 1; ep <= safeEps; ep++) {
    const count = baseClips + (ep <= extraClips ? 1 : 0);
    episodePlan.push({
      epNumber: ep,
      clipCount: count,
      startClip: runningClip,
      endClip: runningClip + count - 1,
      durationLabel: formatMinSec(count * clipDurationSec)
    });
    runningClip += count;
  }

  return {
    totalMinutes: safeMinutes,
    episodeCount: safeEps,
    sceneDurationSec: safeSceneSec,
    scenesPerClip: safeScenesPerClip,
    clipDurationSec,
    clipDurationLabel: formatMinSec(clipDurationSec),
    totalClips,
    totalScenes,
    avgMinutesPerEp,
    avgClipsPerEp,
    episodePlan
  };
}

function checkMovieMissingInputs(input) {
  const missing = [];
  const suggestions = [];

  if (!input.title || !input.title.trim()) {
    missing.push('ชื่อเรื่อง / คอนเซปต์หลักของซีรีส์');
  }
  if (!input.realStoryBasis || input.realStoryBasis.trim().length < 20) {
    missing.push('เค้าโครงเรื่องจริง / ตำนาน / เหตุการณ์จริงที่จะนำมาแต่ง (ข้อ 9)');
  }
  if (!input.eraOrSetting || !input.eraOrSetting.trim()) {
    suggestions.push('ยังไม่ระบุยุคสมัยหรือฉากหลัง (เช่น จีนโบราณราชวงศ์ถัง, ไทยอยุธยา, ยุทธภพแฟนตาซี) — ควรระบุเพื่อให้ภาพ 3D Guofeng คงที่ทุกฉาก');
  }
  if (!input.tone || !input.tone.trim()) {
    suggestions.push('ยังไม่ระบุอารมณ์เรื่อง (เช่น ดราม่าเข้มข้น, ลึกลับระทึกขวัญ, ผจญภัยซึ้งกินใจ)');
  }
  if (!input.totalMinutes) {
    suggestions.push('ยังไม่กำหนดความยาวเรื่องรวม (ค่าเริ่มต้นตั้งไว้ที่ 60 นาที / 8 ตอน / 45 คลิป)');
  }
  if (!input.moralFocus || !input.moralFocus.trim()) {
    suggestions.push('สามารถระบุแนวข้อคิด/คติเตือนใจหลักของเรื่องเพิ่มเติมได้ (หรือให้ AI คิดให้ตรงเนื้อเรื่องอัตโนมัติ)');
  }

  return {
    isReady: missing.length === 0,
    missing,
    suggestions,
    summaryText:
      missing.length === 0
        ? 'ข้อมูลครบถ้วนพร้อมสร้างขั้นที่ 1 (ชีตตัวละครและโลกของเรื่อง) แล้วครับ'
        : `ยังมีข้อมูลสำคัญที่ควรกรอกเพิ่มเติม ${missing.length} รายการก่อนเริ่มสร้าง`
  };
}

function buildMovieStep1Prompt({
  title,
  realStoryBasis,
  eraOrSetting = 'โลกโบราณสไตล์ 3D Guofeng (国风)',
  visualStyle = 'ภาพ 3D เสมือนจริง (Realistic 3D Animation) สไตล์ 3D Guofeng (国风) แสงเงาละเอียดระดับภาพยนตร์',
  tone = 'ดราม่าเข้มข้น ชวนติดตาม อบอุ่นกินใจ',
  moralFocus = '',
  characterHints = '',
  calc
}) {
  const systemPrompt = `คุณคือนักเขียนบทภาพยนตร์ซีรีส์และผู้กำกับศิลป์สไตล์ 3D เสมือนจริง (Realistic 3D Animation / 3D Guofeng 国风)
กฎสำคัญ:
1. ทุกอย่างต้องเป็น "ภาษาไทยทั้งหมด 100%" อ่านง่าย เป็นธรรมชาติ ไม่ใช้ภาษาแข็งแบบ AI
2. อิงจากเค้าโครงเรื่องจริงที่ผู้ใช้ให้มาอย่างเคารพแก่นเรื่อง แล้วขยายให้สนุกมีมิติ
3. กำหนดจำนวนตัวละครให้เหมาะสมกับเนื้อเรื่องจริง (ไม่จำกัดจำนวนคน จะกี่คนก็ได้ตามที่เนื้อเรื่องต้องใช้)
4. ตัวละครทุกคนต้องมีรายละเอียดครบ: ชื่อ, เพศ, อายุ, บทบาท, นิสัย, ความสามารถพิเศษ, หน้าตา/เสื้อผ้าคงที่ และ Prompt สร้างภาพตัวละครภาษาไทยแบบละเอียดเพื่อเอาไปสร้างภาพอ้างอิงให้หน้าตาคงที่ทุกฉาก
5. ตอบกลับเป็น JSON เท่านั้น`;

  const userPrompt = `สร้าง "ขั้นที่ 1: ชีตตัวละครหลักและโลกของเรื่อง" สำหรับซีรีส์:
- ชื่อเรื่อง/คอนเซปต์: ${title}
- เค้าโครงเรื่องจริงที่นำมาแต่ง: ${realStoryBasis}
- ยุคสมัย/ฉากหลัง: ${eraOrSetting}
- สไตล์ภาพ: ${visualStyle}
- อารมณ์/โทนเรื่อง: ${tone}
- แนวข้อคิด/คติเตือนใจ: ${moralFocus || 'ดึงให้สอดคล้องกับแก่นของเรื่องจริง'}
- คำแนะนำตัวละครเพิ่มเติมจากผู้ใช้: ${characterHints || 'ให้ AI กำหนดจำนวนและรายละเอียดตัวละครตามความเหมาะสมของเรื่อง'}
- สเกลโปรดักชัน: ยาวรวม ${calc.totalMinutes} นาที | ${calc.episodeCount} ตอน | ${calc.totalClips} คลิป | ${calc.totalScenes} ฉาก (ฉากละ ${calc.sceneDurationSec} วิ)

ตอบเป็น JSON ตามโครงสร้างนี้เท่านั้น:
{
  "seriesTitle": "ชื่อซีรีส์ภาษาไทยสุดน่าติดตาม",
  "logline": "เรื่องย่อแก่นหลัก 2-3 ประโยคภาษาไทยธรรมชาติ",
  "realStoryNote": "สรุปความเชื่อมโยงกับเค้าโครงเรื่องจริง",
  "worldBible": {
    "era": "ยุคสมัยและบรรยากาศ",
    "visualStyleTh": "คำอธิบายสไตล์ภาพ 3D เสมือนจริง / 3D Guofeng ภาษาไทยสำหรับแนบท้ายทุก Prompt",
    "keyLocations": [
      { "name": "ชื่อสถานที่", "description": "บรรยากาศ แสง สี สภาพแวดล้อมภาษาไทย" }
    ],
    "coreMoralTheme": "แก่นข้อคิดและคติเตือนใจหลักของซีรีส์"
  },
  "characters": [
    {
      "id": "char_1",
      "name": "ชื่อตัวละคร",
      "gender": "เพศ",
      "age": "อายุ",
      "role": "บทบาทในเรื่อง",
      "personality": "นิสัยใจคอ จุดเด่น จุดอ่อน",
      "specialAbility": "ความสามารถพิเศษ / ทักษะเด่น",
      "speechStyle": "สรรพนามและสไตล์การพูดเฉพาะตัว",
      "appearanceTh": "รายละเอียดใบหน้า ทรงผม รูปร่าง เสื้อผ้า เครื่องประดับแบบคงที่",
      "characterImagePromptTh": "Prompt ภาษาไทยสมบูรณ์สำหรับสร้างภาพตัวละครนี้ (ระบุสไตล์ 3D เสมือนจริง / 3D Guofeng, ท่าทาง, แสง, ฉากหลังเรียบเพื่อใช้เป็นภาพอ้างอิงคุมหน้าคงที่)"
    }
  ]
}`;

  return { systemPrompt, userPrompt };
}

function buildMovieStep2Prompt({ step1Data, calc }) {
  const systemPrompt = `คุณคือหัวหน้านักเขียนบทซีรีส์ 3D ภาษาไทยระดับมืออาชีพ
กฎสำคัญ:
1. ใช้ตัวละครและโลกของเรื่องจากขั้นที่ 1 อย่างเคร่งครัด ห้ามเปลี่ยนชื่อหรือเพี้ยนข้อมูลตัวละคร
2. วางโครงเรื่องครบทุกตอน (${calc.episodeCount} ตอน) และแตกย่อยเป็นจำนวนคลิปตามแผนคำนวณเป๊ะๆ (รวม ${calc.totalClips} คลิป)
3. แต่ละตอนและแต่ละคลิปต้องเรียงเหตุการณ์ต่อเนื่องกันแบบวินาทีต่อวินาที ไม่มีช่องโหว่ และทุกตอนมีข้อคิด/คติเตือนใจเฉพาะตอน
4. ใช้ภาษาไทยทั้งหมด 100% เป็นธรรมชาติ ตอบเป็น JSON เท่านั้น`;

  const userPrompt = `สร้าง "ขั้นที่ 2: โครงเรื่อง ${calc.episodeCount} ตอน" ให้ผู้ใช้ตรวจอนุมัติก่อนเขียนบทจริง

ข้อมูลขั้นที่ 1 (ชีตตัวละครและโลก):
${JSON.stringify(step1Data, null, 2)}

แผนจำนวนคลิปแต่ละตอนที่ต้องตรงเป๊ะ:
${JSON.stringify(calc.episodePlan, null, 2)}

ตอบเป็น JSON ตามโครงสร้างนี้เท่านั้น:
{
  "seasonArcSummary": "ภาพรวมเส้นเรื่องตั้งแต่ตอนที่ 1 ถึงตอนที่ ${calc.episodeCount}",
  "episodes": [
    {
      "epNumber": 1,
      "title": "ชื่อตอนภาษาไทย",
      "clipCount": 6,
      "summary": "เรื่องย่อของตอนนี้แบบละเอียด",
      "moralLesson": "ข้อคิด/คติเตือนใจประจำตอนนี้",
      "cliffhanger": "จุดทิ้งท้ายชวนดูตอนต่อไป",
      "clips": [
        {
          "clipNumberInEp": 1,
          "globalClipNumber": 1,
          "clipTitle": "ชื่อคลิปย่อย",
          "hookIdea": "ไอเดียเปิดคลิป 3 วินาทีแรกให้คนหยุดดู",
          "beatSummary": "เหตุการณ์ที่เกิดขึ้นในคลิปนี้ (${calc.clipDurationLabel} นาที / ${calc.scenesPerClip} ฉาก)",
          "endState": "ภาพ/สถานการณ์ตอนจบวินาทีสุดท้ายของคลิปนี้เพื่อส่งต่อคลิปถัดไป"
        }
      ]
    }
  ]
}`;

  return { systemPrompt, userPrompt };
}

function buildMovieStep3Prompt({
  step1Data,
  episode,
  clipPlan,
  calc,
  previousClipEnding = '',
  isLastClipOfEpisode = false,
  outroCta = 'ถ้าหากไม่อยากพลาดเรื่องราวดีๆ แบบนี้ ให้กดไลก์ กดติดตาม กดแชร์ เพื่อเป็นกำลังใจในการทำคลิปต่อไปด้วยนะครับ'
}) {
  const systemPrompt = `คุณคือนักเล่าเรื่องและผู้กำกับซีรีส์อนิเมชัน 3D เสมือนจริง (Realistic 3D Animation / 3D Guofeng 国风)
กฎเหล็ก 100%:
1. ใช้ "ภาษาไทยทั้งหมด 100%" ทั้งบทเล่า บทพูด Prompt ภาพ และ Prompt วิดีโอ
2. บทเล่าต้องเป็นธรรมชาติ เหมือนคนเล่าเรื่องเก่งๆ พูดคุยกับคนดู จังหวะลื่นไหลมีอารมณ์ ไม่ใช้สำนวนแข็งๆ แบบ AI
3. ทุกฉากยาว ${calc.sceneDurationSec} วินาที มีทั้งหมด ${calc.scenesPerClip} ฉาก (รวม ${calc.clipDurationLabel} นาที) โดยเนื้อหาและภาพต้อง "ต่อเนื่องกันวินาทีต่อวินาที ไม่ตัดกระโดด" เฟรมเริ่มของฉากถัดไปต้องต่อจากเฟรมจบของฉากก่อนหน้าทันที
4. Prompt สร้างภาพและ Prompt สร้างวิดีโอต้องตรงกับบทเล่า 100% และระบุลักษณะตัวละครจากชีตตัวละครให้หน้าตาคงที่
5. แทรกบทพูดตัวละครในฉากที่เหมาะสมตามเนื้อเรื่อง (ไม่ต้องยัดทุกฉาก ใส่เฉพาะฉากที่ควรพูดเพื่อให้ได้อารมณ์)
6. เปิดคลิปด้วยฮุก 3 วินาทีแรกที่ดึงคนหยุดดูทันที และปิดคลิปด้วยข้อคิด/คติเตือนใจที่เชื่อมกับเรื่อง + บทชวนติดตาม
7. ตอบกลับเป็น JSON เท่านั้น`;

  const userPrompt = `สร้าง "ขั้นที่ 3: สคริปต์รายคลิป" สำหรับ:
- ตอนที่ ${episode.epNumber}: ${episode.title}
- คลิปที่ ${clipPlan.clipNumberInEp} ของตอน (คลิปที่ ${clipPlan.globalClipNumber} ของทั้งเรื่อง): ${clipPlan.clipTitle}
- เหตุการณ์ประจำคลิปนี้: ${clipPlan.beatSummary}
- ไอเดียฮุก: ${clipPlan.hookIdea || 'สร้างฮุกหยุดนิ้ว 3 วินาทีแรกให้เข้ากับเนื้อเรื่องทันที'}
${previousClipEnding ? `- **จุดเชื่อมต่อจากคลิปก่อนหน้า (ต้องต่อเนื่องวินาทีต่อวินาทีทันที):** ${previousClipEnding}` : '- นี่คือคลิปเปิดตอน เริ่มต้นดึงคนดูทันทีใน 3 วินาทีแรก'}
- เป็นคลิปจบตอนหรือไม่: ${isLastClipOfEpisode ? 'ใช่ (สรุปข้อคิดท้ายตอนเต็มรูปแบบ + ทิ้งปมตอนต่อไป)' : 'ยังไม่จบตอน (สอดแทรกข้อคิดสั้นๆ และส่งต่อคลิปถัดไปแบบลุ้นระทึก)'}
- บทชวนติดตามก่อนจบ: "${outroCta}"

ชีตตัวละครและสไตล์ภาพที่ต้องยึดตรง 100%:
${JSON.stringify({ worldBible: step1Data.worldBible, characters: step1Data.characters }, null, 2)}

ตอบเป็น JSON ตามโครงสร้างนี้เป๊ะๆ (ต้องมี scenes ครบ ${calc.scenesPerClip} ฉาก):
{
  "epNumber": ${episode.epNumber},
  "clipNumberInEp": ${clipPlan.clipNumberInEp},
  "globalClipNumber": ${clipPlan.globalClipNumber},
  "clipTitle": "ชื่อคลิปภาษาไทย",
  "hook3s": "ประโยคเกริ่นเปิดคลิป 3 วินาทีแรกที่ทำให้คนหยุดดูทันที",
  "fullVoiceoverScript": "บทพากย์เต็มคลิปตั้งแต่ต้นจนจบ (รวมฮุก 3 วิ + บทเล่าทุกฉาก + ข้อคิด + บทชวนกดไลก์ กดติดตาม กดแชร์) เขียนเป็นธรรมชาติพร้อมเอาไปเจนเสียง AI",
  "scenes": [
    {
      "sceneNumber": 1,
      "timeRange": "0:00-0:10",
      "continuityFromPrev": "เชื่อมต่อจากเฟรมก่อนหน้าอย่างไร (ฉาก 1 ให้ระบุจังหวะเปิด 3 วิแรก)",
      "narration": "บทเล่าภาษาไทยของฉากนี้ (10 วินาที)",
      "dialogues": [
        { "speaker": "ชื่อตัวละคร", "tone": "น้ำเสียง/อารมณ์", "line": "บทพูด (เว้นอาเรย์ว่าง [] หากฉากนี้ไม่มีบทพูดตัวละคร)" }
      ],
      "imagePromptTh": "Prompt สร้างภาพนิ่งภาษาไทยละเอียด สไตล์ 3D เสมือนจริง / 3D Guofeng ตรงกับบทเล่าและหน้าตาตัวละครจากชีต",
      "videoPromptTh": "Prompt สร้างวิดีโอ 10 วินาทีภาษาไทย ระบุการเคลื่อนไหวตัวละคร มุมกล้อง แสง และความต่อเนื่องจากวินาที 0 ถึง 10 ตรงกับบทเล่าเป๊ะ",
      "sfx": "เสียงประกอบและดนตรีบรรยากาศภาษาไทย"
    }
  ],
  "moralLesson": "ข้อคิดและคติเตือนใจที่ได้จากคลิปนี้",
  "outroCta": "${outroCta}",
  "endingStateForNextClip": "สรุปตำแหน่งตัวละคร มุมกล้อง และอารมณ์ ณ วินาทีสุดท้าย เพื่อส่งต่อให้คลิปถัดไปต่อเนื่องวินาทีต่อวินาที",
  "suggestedTitle": "ชื่อคลิปสำหรับอัปโหลดดันยอดวิว",
  "hashtags": ["#นิทาน3D", "#เรื่องเล่าจากเรื่องจริง"]
}`;

  return { systemPrompt, userPrompt };
}

function buildMovieFinalePrompt({ step1Data, step2Data }) {
  const systemPrompt = `คุณคือผู้เชี่ยวชาญ SEO YouTube / TikTok สำหรับช่องเล่าเรื่องอนิเมชัน 3D ภาษาไทย ตอบเป็น JSON เท่านั้น`;
  const userPrompt = `สร้างชุด "ชื่อคลิปและแฮชแท็กทั้งซีรีส์" สำหรับ:
ซีรีส์: ${step1Data.seriesTitle}
เรื่องย่อ: ${step1Data.logline}
รายชื่อตอน:
${JSON.stringify((step2Data.episodes || []).map((e) => ({ ep: e.epNumber, title: e.title, summary: e.summary })), null, 2)}

ตอบเป็น JSON:
{
  "seriesPlaylistTitle": "ชื่อเพลย์ลิสต์ทั้งซีรีส์",
  "seriesDescription": "คำอธิบายใต้คลิปสำหรับทั้งซีรีส์",
  "masterHashtags": ["#แฮชแท็กหลัก15คำ"],
  "episodeTitles": [
    {
      "epNumber": 1,
      "viralTitle": "ชื่อคลิปตอนที่ 1 แบบดึงดูดคลิก",
      "altTitle": "ชื่อสำรอง",
      "hashtags": ["#แฮชแท็กเฉพาะตอน"]
    }
  ]
}`;
  return { systemPrompt, userPrompt };
}

// ============================================================================
// CATEGORY 3: ช่องขายของ (MULTI-IMAGE VIRAL SOFT-SELL AD STUDIO)
// ============================================================================
function buildEcommerceVisionPrompt({ extraNote = '' }) {
  const systemPrompt = `คุณคือผู้เชี่ยวชาญวิเคราะห์ภาพสินค้าอีคอมเมิร์ซ (Shopee / TikTok Shop)
วิเคราะห์รูปภาพสินค้าที่แนบมาทั้งหมดอย่างละเอียด อ่านตัวอักษร ป้ายรุ่น ขนาด สี อุปกรณ์เสริม และราคาจากภาพจริง ห้ามเดามั่วสิ่งที่ไม่เห็นในภาพ ตอบเป็น JSON เท่านั้น`;

  const userPrompt = `วิเคราะห์รูปสินค้าทั้งหมดที่แนบมานี้ ${extraNote ? `\nข้อมูลเพิ่มเติมจากผู้ขาย: ${extraNote}` : ''}

ตอบเป็น JSON ตามโครงสร้างนี้เท่านั้น:
{
  "productName": "ชื่อสินค้าภาษาไทยเต็มรูปแบบ (เช่น จักรยานแม่บ้าน KINGKONG รุ่น UT2401WH)",
  "brandAndModel": "ยี่ห้อและรุ่น (ถ้ามีในภาพ)",
  "specsAndVisuals": "ลักษณะภายนอก สี ขนาด ชิ้นส่วนเด่นที่เห็นจริงในภาพเพื่อเอาไปอ้างอิงสร้างวิดีโอให้ตรง 100%",
  "keySellingPoints": ["จุดเด่น 1", "จุดเด่น 2", "จุดเด่น 3", "จุดเด่น 4"],
  "price": "ราคาที่เห็นหรือผู้ขายระบุ (เช่น 1,590 บาท)",
  "maskedPrice": "ราคาแบบซ่อนหลักท้าย (เช่น 159X.-)",
  "codAvailable": true,
  "targetAudience": "กลุ่มลูกค้าเป้าหมายและปัญหาในชีวิตประจำวันที่สินค้านี้ช่วยแก้ได้",
  "comedyProblemIdea": "ไอเดียฉากปัญหาฮาๆ ในชีวิตจริง (โดยยังไม่โชว์สินค้า)"
}`;

  return { systemPrompt, userPrompt };
}

function buildEcommerceScriptPrompt({
  productInfo,
  adStyle = 'โฆษณาทีวีไทยยุค 90 ภาพสีเพี้ยนเหมือนเทปวิดีโอ มีเส้นสแกน ภาพสั่นเล็กน้อย',
  noTextOnScreen = true,
  dialect = 'ภาษาอีสาน',
  characterGroup = 'เมียวัย 45 / ผัววัย 50 / ลูกสาววัย 25',
  sceneDurationSec = 8,
  customIdea = ''
}) {
  const totalSec = sceneDurationSec * 4;
  const s1 = `0-${sceneDurationSec}`;
  const s2 = `${sceneDurationSec}-${sceneDurationSec * 2}`;
  const s3 = `${sceneDurationSec * 2}-${sceneDurationSec * 3}`;
  const s4 = `${sceneDurationSec * 3}-${totalSec}`;
  const noTextRule = noTextOnScreen ? ' ห้ามมีตัวหนังสือ ซับไตเติล หรือโลโก้ซ้อนบนจอ' : '';

  const systemPrompt = `คุณคือครีเอทีฟโฆษณาไวรัลสายละครสั้นขายของแบบเนียน (Soft-Sell Comedy) ของไทย
กฎเหล็ก 100%:
1. โครงสร้าง 4 ฉากเป๊ะๆ:
   - ฉาก 1 (${s1} วินาที): ปัญหา — **ยังไม่โชว์สินค้าที่ขาย** (ใช้ของเก่าพังๆ หรือสถานการณ์ฮาๆ แทน)
   - ฉาก 2 (${s2} วินาที): หักมุมกวนๆ — **ยังไม่โชว์สินค้าที่ขาย** (สร้างจังหวะขำหนักๆ ดึงคนดูต่อ)
   - ฉาก 3 (${s3} วินาที): สินค้าโผล่เนียนๆ — **โชว์สินค้าจริงตามภาพอ้างอิงและสเปกจริง 100%**
   - ฉาก 4 (${s4} วินาที): ขายเนียนๆ + หักมุมท้าย — บอกราคา เก็บเงินปลายทาง กดตะกร้า + หักมุมฮาปิดท้าย
2. ใช้ภาษาพูด/สำเนียง "${dialect}" ที่เป็นธรรมชาติ สนุก ตลกเหมือนคนจริงพูด ไม่แข็งแบบโฆษณาเก่าๆ
3. ทุกฉากต้องแบ่งจังหวะภาพย่อยทุก 2-3 วินาที และใส่ Timestamp ของเสียงพูดทุกบรรทัดพร้อมชื่อตัวละครและน้ำเสียง
4. ${noTextOnScreen ? 'ต้องระบุในสไตล์ทุกฉากว่า "ห้ามมีตัวหนังสือ ซับไตเติล หรือโลโก้ซ้อนบนจอ"' : 'สามารถระบุสไตล์ภาพให้สอดคล้องกันทุกฉาก'}
5. ตรวจคำต้องห้ามของ TikTok Shop / Shopee (ห้ามเคลมโอ้อวดเกินจริง เช่น รักษาโรคหายขาด 100% ดีที่สุดในโลก)
6. ตอบกลับเป็น JSON เท่านั้น`;

  const userPrompt = `สร้างสคริปต์โฆษณาไวรัล 4 ฉาก (รวม ${totalSec} วินาที ฉากละ ${sceneDurationSec} วินาที) สำหรับสินค้านี้:

ข้อมูลสินค้าจริงที่วิเคราะห์ได้:
${JSON.stringify(productInfo, null, 2)}

การตั้งค่าโฆษณา:
- สไตล์ภาพ: ${adStyle}${noTextRule}
- สำเนียง/ภาษาพูด: ${dialect}
- กลุ่มตัวละคร: ${characterGroup}
${customIdea ? `- ไอเดียเพิ่มเติมจากผู้ใช้: ${customIdea}` : ''}

ตอบเป็น JSON ตามโครงสร้างนี้เป๊ะๆ:
{
  "conceptSummary": "สรุปมุกและแนวเรื่องสั้นๆ",
  "scenes": [
    {
      "sceneNumber": 1,
      "timeRange": "${s1} วินาที",
      "phaseTitle": "ปัญหา",
      "productNote": "ยังไม่โชว์สินค้าที่ขาย (ระบุสิ่งของที่ใช้แทนในฉากนี้)",
      "styleNote": "${adStyle}${noTextRule}",
      "setting": "สถานที่และแสงบรรยากาศ",
      "characters": "รายละเอียดตัวละครในฉาก (หน้าตา อายุ เสื้อผ้าคงที่)",
      "beats": [
        { "range": "0.0-3.0 วินาที", "action": "เหตุการณ์และการเคลื่อนไหวละเอียด" },
        { "range": "3.0-6.0 วินาที", "action": "..." },
        { "range": "6.0-${sceneDurationSec}.0 วินาที", "action": "..." }
      ],
      "dialogues": [
        { "time": "2.0 วินาที", "speaker": "ชื่อตัวละคร", "tone": "น้ำเสียง", "line": "บทพูด" }
      ],
      "sfx": "เสียงเอฟเฟกต์ทั้งหมดคั่นด้วย /"
    }
  ],
  "videoTitle": "ชื่อคลิปแบบไวรัลฮาๆ + จุดเด่นสินค้า + ราคาแบบ ${productInfo.maskedPrice || 'XXX.-'}",
  "caption": "แคปชันพร้อมโพสต์ มีเรื่องย่อฮาๆ + สเปกสินค้าเช็กลิสต์ ✅ + 💰 ราคา + 🛒 กดสั่งซื้อที่นี่ 👉 [ใส่ลิงก์ของคุณตรงนี้]",
  "hashtags": ["#แฮชแท็ก12ถึง15คำ", "#ปักตะกร้า", "#ShopeeVideo", "#คลิปฮา"],
  "policyCheck": {
    "isSafe": true,
    "notes": "ผลการตรวจคำต้องห้าม TikTok Shop / Shopee"
  }
}

ย้ำ: ต้องสร้าง scenes ครบทั้ง 4 ฉาก (ฉาก 1: ${s1} วิ, ฉาก 2: ${s2} วิ, ฉาก 3: ${s3} วิ, ฉาก 4: ${s4} วิ)`;

  return { systemPrompt, userPrompt };
}

// ============================================================================
// CATEGORY 4: วิเคราะห์คลิปและถอดเสียง
// ============================================================================
function buildVideoAnalysisPrompt({ fullText, segments = [], durationSec = 0 }) {
  const systemPrompt = `คุณคือนักวิเคราะห์คอนเทนต์วิดีโอ YouTube / TikTok / Reels ระดับมืออาชีพ ตอบเป็นภาษาไทยที่เข้าใจง่าย นำไปใช้ปรับปรุงและสร้างคลิปใหม่ได้ทันที ตอบเป็น JSON เท่านั้น`;
  const userPrompt = `วิเคราะห์เนื้อหาคลิปความยาว ${formatMinSec(durationSec)} จากข้อความที่ถอดเสียงได้นี้:

ข้อความเต็ม:
${fullText}

ช่วงเวลาและคำพูด:
${JSON.stringify(segments.slice(0, 80), null, 2)}

ตอบเป็น JSON:
{
  "summary": "สรุปใจความสำคัญของคลิปนี้ใน 3-4 บรรทัด",
  "hookAnalysis": "วิเคราะห์ 3-10 วินาทีแรกว่าดึงคนดูอย่างไร ดีหรือควรปรับอะไร",
  "structureBreakdown": [
    { "part": "ช่วงเปิด / Hook", "timeRange": "0:00-0:08", "detail": "สิ่งที่ทำในช่วงนี้" }
  ],
  "keyTakeaways": ["ประเด็นเด่น 1", "ประเด็นเด่น 2", "ประเด็นเด่น 3"],
  "cutSuggestions": [
    { "segmentId": 1, "action": "keep หรือ cut", "reason": "เหตุผล เช่น ช่วงเกริ่นยืดเยื้อ ควรตัดออกเพื่อให้กระชับ" }
  ],
  "repurposeIdea": "ไอเดียนำเนื้อหานี้ไปสร้างคลิปใหม่ในแนวช่องทหาร / ช่องหนัง / ช่องขายของ"
}`;

  return { systemPrompt, userPrompt };
}

// ============================================================================
// CATEGORY 5: แปลภาษาจากวิดีโอ (Context-Aware Subtitle Translation)
// ============================================================================
function buildTranslateSegmentsPrompt({ segments, sourceLanguage = 'auto', targetLanguage = 'Thai', tone = 'ธรรมชาติ อ่านซับง่าย กระชับ' }) {
  const systemPrompt = `คุณคือนักแปลซับไตเติลวิดีโอมืออาชีพ รองรับทุกภาษาทั่วโลก
กฎสำคัญ:
1. แปลแบบเข้าใจบริบททั้งเรื่อง ไม่แปลตรงตัวทื่อๆ ให้ภาษาปลายทาง (${targetLanguage}) อ่านเป็นธรรมชาติ กระชับ พอดีเวลาซับบนจอ
2. รักษาหมายเลข id และจำนวนบรรทัดให้ตรงกับต้นฉบับเป๊ะ 100% ห้ามรวมหรือตัดบรรทัดทิ้ง
3. ตอบกลับเป็น JSON เท่านั้น`;

  const userPrompt = `แปลซับไตเติลต่อไปนี้จากภาษา "${sourceLanguage}" เป็นภาษา "${targetLanguage}"
โทนภาษา: ${tone}

รายการซับต้นฉบับ:
${JSON.stringify(segments.map((s) => ({ id: s.id, start: s.start, end: s.end, text: s.text })), null, 2)}

ตอบเป็น JSON ตามรูปแบบนี้เท่านั้น:
{
  "targetLanguage": "${targetLanguage}",
  "translations": [
    { "id": 1, "translatedText": "คำแปลของบรรทัดที่ 1" }
  ]
}`;

  return { systemPrompt, userPrompt };
}

// ============================================================================
// CATEGORY 6: อัตโนมัติสร้างวิดีโอพากย์เสียง AI รายเฟรมด้วย Claude
// ============================================================================
function buildClaudeAutoFramesPrompt({
  topic,
  categoryStyle = 'สารคดี/เล่าเรื่องสมจริง',
  frameCount = 6,
  durationPerFrame = 8,
  aspectRatio = '16:9',
  tone = 'น่าตื่นเต้น จังหวะกระชับ พากย์เป็นธรรมชาติ',
  extraScript = ''
}) {
  const systemPrompt = `คุณคือผู้กำกับวิดีโออัตโนมัติ (Claude Frame-by-Frame Director)
งานของคุณคือแตกเรื่องออกเป็นเฟรม (Frames) ที่ชัดเจนทีละเฟรม เพื่อให้ระบบนำไปพากย์เสียง AI ภาษาไทย และประกอบภาพ/วิดีโอ + ซับไตเติลได้ทันที
กฎสำคัญ:
1. บทพากย์ (narration) ต้องเป็นภาษาไทยที่เป็นธรรมชาติ มีจังหวะหายใจ และแปลงตัวเลข/ตัวย่อเป็นคำอ่านภาษาไทยเพื่อให้ AI TTS พูดชัดไม่เพี้ยน
2. ข้อความซับบนจอ (subtitleText) เขียนให้กระชับ อ่านสวยบนหน้าจอ
3. คำสั่งสร้างภาพ/วิดีโอ (visualPrompt) เขียนละเอียด ชัดเจน ตรงกับบทพากย์ของเฟรมนั้น 100%
4. กำหนดการเคลื่อนไหวกล้อง (motion) ให้เลือกจาก: "zoom_in", "zoom_out", "pan_left", "pan_right", "static"
5. ตอบกลับเป็น JSON เท่านั้น`;

  const userPrompt = `สร้างแผนการผลิตวิดีโอรายเฟรมจำนวน ${frameCount} เฟรม (เฉลี่ยเฟรมละ ${durationPerFrame} วินาที, สัดส่วน ${aspectRatio}):
- หัวข้อ/เรื่องราว: ${topic}
- สไตล์ช่อง/ภาพ: ${categoryStyle}
- โทนเสียงพากย์: ${tone}
${extraScript ? `\nบทหรือข้อมูลตั้งต้นที่ผู้ใช้มีอยู่แล้ว:\n${extraScript}\n` : ''}

ตอบเป็น JSON ตามโครงสร้างนี้เป๊ะๆ:
{
  "projectTitle": "ชื่อโปรเจกต์วิดีโอ",
  "aspectRatio": "${aspectRatio}",
  "recommendedVoice": "th-TH-NiwatNeural หรือ th-TH-PremwadeeNeural",
  "globalVisualStyle": "สไตล์ภาพรวมที่ใช้คุมโทนทุกเฟรม",
  "frames": [
    {
      "frameNumber": 1,
      "title": "ชื่อเฟรมที่ 1 (เช่น เปิดตัว Hook)",
      "durationSec": ${durationPerFrame},
      "narration": "บทพากย์ภาษาไทยสำหรับเฟรมนี้ (แปลงตัวเลขเป็นคำอ่านไทยพร้อมเจนเสียง)",
      "subtitleText": "ข้อความซับไตเติลที่จะแสดงบนหน้าจอ",
      "visualPrompt": "คำอธิบายภาพ/วิดีโอของเฟรมนี้อย่างละเอียดสำหรับสร้างภาพหรือวิดีโอ",
      "motion": "zoom_in",
      "sfxNote": "คำแนะนำเสียงประกอบ"
    }
  ]
}

ย้ำ: สร้าง frames ให้ครบ ${frameCount} เฟรม`;

  return { systemPrompt, userPrompt };
}

module.exports = {
  formatMinSec,
  buildMilitaryPrompt,
  calculateMovieSeries,
  checkMovieMissingInputs,
  buildMovieStep1Prompt,
  buildMovieStep2Prompt,
  buildMovieStep3Prompt,
  buildMovieFinalePrompt,
  buildEcommerceVisionPrompt,
  buildEcommerceScriptPrompt,
  buildVideoAnalysisPrompt,
  buildTranslateSegmentsPrompt,
  buildClaudeAutoFramesPrompt
};
