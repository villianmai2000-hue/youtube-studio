const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const ffprobePath = require('ffprobe-static').path;
const { OUTPUTS_DIR, TEMP_DIR } = require('./storage');
const { synthesizeSpeech, getDefaultVoiceForLanguage } = require('./tts');

function runFfmpeg(args, { cwd = TEMP_DIR } = {}) {
  return new Promise((resolve, reject) => {
    execFile(ffmpegPath, args, { cwd, maxBuffer: 50 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const tail = String(stderr || err.message).slice(-800);
        return reject(new Error(`FFmpeg error: ${tail}`));
      }
      resolve({ stdout, stderr });
    });
  });
}

function probeMedia(filePath) {
  return new Promise((resolve, reject) => {
    execFile(
      ffprobePath,
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      (err, stdout) => {
        if (err) return reject(new Error(`FFprobe error: ${err.message}`));
        try {
          const info = JSON.parse(stdout);
          const videoStream = (info.streams || []).find((s) => s.codec_type === 'video');
          const audioStream = (info.streams || []).find((s) => s.codec_type === 'audio');
          let fps = 25;
          if (videoStream && videoStream.r_frame_rate) {
            const [num, den] = videoStream.r_frame_rate.split('/').map(Number);
            if (num && den) fps = Number((num / den).toFixed(2));
          }
          resolve({
            duration: Number(parseFloat(info.format?.duration || 0).toFixed(2)),
            size: Number(info.format?.size || 0),
            width: videoStream ? Number(videoStream.width) : 0,
            height: videoStream ? Number(videoStream.height) : 0,
            fps,
            hasVideo: Boolean(videoStream),
            hasAudio: Boolean(audioStream),
            audioChannels: audioStream ? Number(audioStream.channels || 1) : 0,
            codec: videoStream?.codec_name || audioStream?.codec_name || 'unknown'
          });
        } catch (parseErr) {
          reject(parseErr);
        }
      }
    );
  });
}

/**
 * Extract compact mono MP3 audio from a video file for STT transcription.
 */
async function extractAudioForSTT(videoPath) {
  const outName = `stt_${Date.now()}_${Math.floor(Math.random() * 10000)}.mp3`;
  const outPath = path.join(TEMP_DIR, outName);
  await runFfmpeg([
    '-y',
    '-i', videoPath,
    '-vn',
    '-ac', '1',
    '-ar', '16000',
    '-b:a', '48k',
    outPath
  ]);
  return outPath;
}

/**
 * Extract 16kHz mono 16-bit PCM WAV for free in-browser Whisper STT.
 */
async function extractWav16kForBrowser(videoPath) {
  const outName = `wav16k_${Date.now()}_${Math.floor(Math.random() * 10000)}.wav`;
  const outPath = path.join(TEMP_DIR, outName);
  await runFfmpeg([
    '-y',
    '-i', videoPath,
    '-vn',
    '-ac', '1',
    '-ar', '16000',
    '-c:a', 'pcm_s16le',
    outPath
  ]);
  return outPath;
}

/**
 * Convert hex color #RRGGBB + alpha(00=opaque..FF=transparent) into ASS &HAABBGGRR.
 */
function hexToAssColor(hex = '#FFFFFF', alphaHex = '00') {
  const clean = String(hex || '#FFFFFF').replace('#', '').padEnd(6, 'F');
  const r = clean.slice(0, 2).toUpperCase();
  const g = clean.slice(2, 4).toUpperCase();
  const b = clean.slice(4, 6).toUpperCase();
  return `&H${alphaHex.toUpperCase()}${b}${g}${r}`;
}

function formatAssTime(sec) {
  const total = Math.max(0, Number(sec) || 0);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = Math.floor(total % 60);
  const cs = Math.floor((total - Math.floor(total)) * 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function formatSrtTime(sec) {
  const total = Math.max(0, Number(sec) || 0);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = Math.floor(total % 60);
  const ms = Math.floor((total - Math.floor(total)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function buildSrtContent(segments, useTranslated = false) {
  return (segments || [])
    .map((seg, idx) => {
      const txt = useTranslated ? (seg.translatedText || seg.text || '') : (seg.text || '');
      return `${idx + 1}\n${formatSrtTime(seg.start)} --> ${formatSrtTime(seg.end)}\n${txt.trim()}\n`;
    })
    .join('\n');
}

function parseSrtContent(srtText) {
  const blocks = String(srtText || '')
    .replace(/\r/g, '')
    .trim()
    .split(/\n\n+/);
  const segments = [];
  const timeRe = /(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/;

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const timeIdx = lines.findIndex((l) => timeRe.test(l));
    if (timeIdx === -1) continue;
    const m = lines[timeIdx].match(timeRe);
    const start = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
    const end = Number(m[5]) * 3600 + Number(m[6]) * 60 + Number(m[7]) + Number(m[8]) / 1000;
    const text = lines.slice(timeIdx + 1).join(' ').trim();
    if (text) {
      segments.push({
        id: segments.length + 1,
        start: Number(start.toFixed(2)),
        end: Number(end.toFixed(2)),
        speaker: 'ผู้พูด',
        text
      });
    }
  }
  return segments;
}

function escapeAssText(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '(')
    .replace(/\}/g, ')')
    .replace(/\r?\n/g, '\\N');
}

function wrapSubtitleText(text, maxChars = 38) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  const words = clean.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > maxChars && cur) {
      lines.push(cur.trim());
      cur = w;
    } else {
      cur = (cur ? cur + ' ' : '') + w;
    }
  }
  if (cur) lines.push(cur.trim());
  // Handle single ultra-long Thai token with no spaces
  const finalLines = [];
  for (const line of lines) {
    if (line.length <= maxChars + 8) {
      finalLines.push(line);
    } else {
      for (let i = 0; i < line.length; i += maxChars) {
        finalLines.push(line.slice(i, i + maxChars));
      }
    }
  }
  return finalLines.slice(0, 3).join('\\N');
}

/**
 * Create an ASS subtitle file in TEMP_DIR with an ASCII filename (Windows FFmpeg safe!).
 */
function createAssSubtitleFile(segments, style = {}, width = 1280, height = 720) {
  let fontName = style.fontName || 'Prompt';
  // On Linux servers (e.g. Render), Windows-only fonts are unavailable; map cleanly to bundled Thai fonts
  if (process.platform !== 'win32' && /^(leelawadee ui|tahoma|th sarabun new)$/i.test(fontName)) {
    fontName = /sarabun/i.test(fontName) ? 'Sarabun' : 'Prompt';
  }
  const fontSize = Number(style.fontSize) || (height > width ? 42 : 44);
  const primaryColor = hexToAssColor(style.textColor || '#FFFFFF', '00');
  const outlineColor = hexToAssColor(style.outlineColor || '#000000', '00');
  const backColor = hexToAssColor(style.bgColor || '#000000', style.boxBackground ? '55' : '90');
  const borderStyle = style.boxBackground ? 3 : 1;
  const outline = style.boxBackground ? 10 : 3;
  const shadow = style.boxBackground ? 0 : 2;
  const alignment = style.position === 'top' ? 8 : style.position === 'middle' ? 5 : 2;
  const marginV = style.position === 'middle' ? 20 : Math.round(height * 0.07);
  const maxChars = width < height ? 26 : 40;

  const bilingual = Boolean(style.bilingual);
  const secondarySize = Math.max(22, Math.round(fontSize * 0.72));

  let content = `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
ScaledBorderAndShadow: yes
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${fontName},${fontSize},${primaryColor},${primaryColor},${outlineColor},${backColor},-1,0,0,0,100,100,0,0,${borderStyle},${outline},${shadow},${alignment},40,40,${marginV},1
Style: Orig,${fontName},${secondarySize},&H00D4D4D8,&H00D4D4D8,&H00000000,&H77000000,0,0,0,0,100,100,0,0,${borderStyle},${Math.max(2, Math.round(outline * 0.6))},1,${alignment},40,40,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  for (const seg of segments || []) {
    const start = formatAssTime(seg.start);
    const end = formatAssTime(seg.end);
    const mainRaw = seg.translatedText || seg.text || '';
    const mainWrapped = escapeAssText(wrapSubtitleText(mainRaw, maxChars));

    if (!mainWrapped) continue;

    if (bilingual && seg.text && seg.translatedText && seg.text.trim() !== seg.translatedText.trim()) {
      const origWrapped = escapeAssText(wrapSubtitleText(seg.text, maxChars + 6));
      content += `Dialogue: 0,${start},${end},Default,,0,0,0,,${mainWrapped}\\N{\\fs${secondarySize}\\c&H00E2E8F0&}${origWrapped}\n`;
    } else {
      content += `Dialogue: 0,${start},${end},Default,,0,0,0,,${mainWrapped}\n`;
    }
  }

  const asciiFilename = `sub_${Date.now()}_${Math.floor(Math.random() * 10000)}.ass`;
  const fullPath = path.join(TEMP_DIR, asciiFilename);
  fs.writeFileSync(fullPath, '\uFEFF' + content, 'utf8');
  return { asciiFilename, fullPath };
}

/**
 * Category 4: Cut and concatenate selected time segments from a video using FFmpeg.
 */
async function cutAndConcatVideo(videoPath, keepSegments, { aspectRatio = 'original', burnSegments = null, subStyle = {} } = {}) {
  const probe = await probeMedia(videoPath);
  const validSegs = (keepSegments || [])
    .map((s) => ({ start: Math.max(0, Number(s.start) || 0), end: Math.min(probe.duration || 99999, Number(s.end) || 0) }))
    .filter((s) => s.end - s.start >= 0.2)
    .sort((a, b) => a.start - b.start);

  if (validSegs.length === 0) {
    throw new Error('กรุณาเลือกอย่างน้อย 1 ช่วงเวลาที่ต้องการเก็บไว้ในคลิป');
  }

  let targetW = probe.width || 1280;
  let targetH = probe.height || 720;
  let scaleFilter = '';
  if (aspectRatio === '9:16') {
    targetW = 720;
    targetH = 1280;
    scaleFilter = ',scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280';
  } else if (aspectRatio === '16:9') {
    targetW = 1280;
    targetH = 720;
    scaleFilter = ',scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720';
  }

  const filterParts = [];
  const concatInputs = [];

  validSegs.forEach((seg, idx) => {
    filterParts.push(`[0:v]trim=start=${seg.start}:end=${seg.end},setpts=PTS-STARTPTS${scaleFilter}[v${idx}]`);
    if (probe.hasAudio) {
      filterParts.push(`[0:a]atrim=start=${seg.start}:end=${seg.end},asetpts=PTS-STARTPTS[a${idx}]`);
      concatInputs.push(`[v${idx}][a${idx}]`);
    } else {
      concatInputs.push(`[v${idx}]`);
    }
  });

  const aFlag = probe.hasAudio ? 1 : 0;
  filterParts.push(`${concatInputs.join('')}concat=n=${validSegs.length}:v=1:a=${aFlag}[vcat]${probe.hasAudio ? '[acat]' : ''}`);

  let finalVLabel = '[vcat]';
  let subInfo = null;

  // Optionally burn remapped subtitles
  if (Array.isArray(burnSegments) && burnSegments.length > 0) {
    let cursor = 0;
    const remapped = [];
    for (const seg of validSegs) {
      const segDur = seg.end - seg.start;
      for (const b of burnSegments) {
        const ovStart = Math.max(seg.start, b.start);
        const ovEnd = Math.min(seg.end, b.end);
        if (ovEnd - ovStart > 0.15) {
          remapped.push({
            start: cursor + (ovStart - seg.start),
            end: cursor + (ovEnd - seg.start),
            text: b.text
          });
        }
      }
      cursor += segDur;
    }
    if (remapped.length > 0) {
      subInfo = createAssSubtitleFile(remapped, subStyle, targetW, targetH);
      filterParts.push(`[vcat]ass=${subInfo.asciiFilename}:fontsdir=../assets/fonts[vsub]`);
      finalVLabel = '[vsub]';
    }
  }

  const outFilename = `cut_${Date.now()}.mp4`;
  const outPath = path.join(OUTPUTS_DIR, outFilename);

  const args = [
    '-y',
    '-i', videoPath,
    '-filter_complex', filterParts.join(';'),
    '-map', finalVLabel
  ];
  if (probe.hasAudio) {
    args.push('-map', '[acat]', '-c:a', 'aac', '-b:a', '128k');
  }
  args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outPath);

  try {
    await runFfmpeg(args, { cwd: TEMP_DIR });
  } finally {
    if (subInfo && fs.existsSync(subInfo.fullPath)) fs.unlink(subInfo.fullPath, () => {});
  }

  const outProbe = await probeMedia(outPath);
  return {
    filename: outFilename,
    url: `/outputs/${outFilename}`,
    duration: outProbe.duration,
    width: outProbe.width,
    height: outProbe.height
  };
}

/**
 * Category 5: Render video with translated subtitles, original speech removal/mute, and optional AI dubbing!
 */
async function processTranslatedVideo(
  videoPath,
  {
    segments = [],
    audioMode = 'mute', // 'mute' | 'vocal_remove' | 'keep'
    burnSubtitles = true,
    subStyle = {},
    enableDubbing = false,
    dubVoice = null,
    dubRate = '+0%',
    targetLanguage = 'Thai'
  } = {}
) {
  const probe = await probeMedia(videoPath);
  const width = probe.width || 1280;
  const height = probe.height || 720;

  let subInfo = null;
  if (burnSubtitles && segments.length > 0) {
    subInfo = createAssSubtitleFile(segments, subStyle, width, height);
  }

  const tempFilesToClean = [];
  if (subInfo) tempFilesToClean.push(subInfo.fullPath);

  const inputs = ['-i', videoPath];
  const filterParts = [];

  // Video chain
  let finalVideoMap = '0:v';
  if (subInfo) {
    filterParts.push(`[0:v]ass=${subInfo.asciiFilename}:fontsdir=../assets/fonts[vout]`);
    finalVideoMap = '[vout]';
  }

  // Optional AI Dubbing track generation
  const dubAudioInputs = [];
  if (enableDubbing && segments.length > 0) {
    const voice = dubVoice || getDefaultVoiceForLanguage(targetLanguage);
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const spoken = (seg.translatedText || seg.text || '').trim();
      if (!spoken) continue;
      const tempMp3 = path.join(TEMP_DIR, `dub_${Date.now()}_${i}.mp3`);
      try {
        await synthesizeSpeech(spoken, {
          voice,
          rate: dubRate || '+5%',
          destPath: tempMp3
        });
        tempFilesToClean.push(tempMp3);
        const inputIndex = inputs.length / 2;
        inputs.push('-i', tempMp3);
        const delayMs = Math.max(0, Math.round((Number(seg.start) || 0) * 1000));
        dubAudioInputs.push({ inputIndex, delayMs });
      } catch (e) {
        console.warn(`[Dub] Skipping segment ${i}:`, e.message);
      }
    }
  }

  // Audio chain construction
  let finalAudioMap = null;
  const mixLabels = [];

  if (probe.hasAudio && audioMode === 'keep') {
    const vol = dubAudioInputs.length > 0 ? '0.18' : '1.0';
    filterParts.push(`[0:a]volume=${vol},aresample=44100[orig_a]`);
    mixLabels.push('[orig_a]');
  } else if (probe.hasAudio && audioMode === 'vocal_remove') {
    // Center-channel vocal cancellation (removes speech centered in mix while keeping stereo music/SFX)
    const vol = dubAudioInputs.length > 0 ? '0.45' : '1.0';
    if (probe.audioChannels >= 2) {
      filterParts.push(
        `[0:a]pan=stereo|c0=c0-c1|c1=c1-c0,highpass=f=70,equalizer=f=1200:t=q:w=1.5:g=-6,volume=${vol},aresample=44100[novocal_a]`
      );
    } else {
      // Mono fallback: heavy vocal frequency notch attenuation
      filterParts.push(
        `[0:a]equalizer=f=300:t=q:w=1.0:g=-14,equalizer=f=1000:t=q:w=1.0:g=-18,equalizer=f=2800:t=q:w=1.2:g=-16,volume=${vol},aresample=44100[novocal_a]`
      );
    }
    mixLabels.push('[novocal_a]');
  }

  dubAudioInputs.forEach((d, idx) => {
    filterParts.push(`[${d.inputIndex}:a]aresample=44100,adelay=${d.delayMs}|${d.delayMs},volume=1.15[dub${idx}]`);
    mixLabels.push(`[dub${idx}]`);
  });

  if (mixLabels.length === 1) {
    finalAudioMap = mixLabels[0];
  } else if (mixLabels.length > 1) {
    filterParts.push(`${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=longest:normalize=0[aout]`);
    finalAudioMap = '[aout]';
  }

  const outFilename = `translated_${Date.now()}.mp4`;
  const outPath = path.join(OUTPUTS_DIR, outFilename);

  const args = ['-y', ...inputs];
  if (filterParts.length > 0) {
    args.push('-filter_complex', filterParts.join(';'));
  }

  args.push('-map', finalVideoMap);
  if (finalAudioMap) {
    args.push('-map', finalAudioMap, '-c:a', 'aac', '-b:a', '128k');
  } else {
    args.push('-an');
  }

  // Re-encode video if subtitles burned, else fast copy!
  if (subInfo) {
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p');
  } else {
    args.push('-c:v', 'copy');
  }
  args.push('-shortest', '-movflags', '+faststart', outPath);

  try {
    await runFfmpeg(args, { cwd: TEMP_DIR });
  } finally {
    tempFilesToClean.forEach((f) => {
      if (f && fs.existsSync(f)) fs.unlink(f, () => {});
    });
  }

  const outProbe = await probeMedia(outPath);
  return {
    filename: outFilename,
    url: `/outputs/${outFilename}`,
    duration: outProbe.duration,
    width: outProbe.width,
    height: outProbe.height,
    hasAudio: outProbe.hasAudio
  };
}

/**
 * Category 6: Render multi-frame automated video with AI voiceovers, Ken Burns/video clips, BGM, and Thai subtitles!
 */
async function renderAutoFrameVideo(
  frames,
  {
    aspectRatio = '16:9',
    burnSubtitles = true,
    subStyle = {},
    bgmPath = null,
    bgmVolume = 0.15
  } = {},
  onProgress = () => {}
) {
  if (!Array.isArray(frames) || frames.length === 0) {
    throw new Error('ไม่มีเฟรมสำหรับเรนเดอร์วิดีโอ');
  }

  const width = aspectRatio === '9:16' ? 720 : 1280;
  const height = aspectRatio === '9:16' ? 1280 : 720;
  const fps = 25;

  const jobId = `auto_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const tempFiles = [];
  const renderedClips = [];
  const subtitleSegments = [];
  let timelineCursor = 0;

  try {
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      onProgress(Math.round(((i + 0.2) / (frames.length + 1)) * 85), `กำลังเรนเดอร์เฟรมที่ ${i + 1}/${frames.length}...`);

      // Determine frame duration from audio or explicit duration
      let audioDuration = 0;
      const hasAudioFile = f.audioPath && fs.existsSync(f.audioPath);
      if (hasAudioFile) {
        const aProbe = await probeMedia(f.audioPath);
        audioDuration = aProbe.duration || 0;
      }

      const padTail = 0.35;
      const duration = Math.max(
        2.0,
        audioDuration > 0 ? Number((audioDuration + padTail).toFixed(2)) : Number(f.durationSec || 5)
      );
      const totalFrames = Math.max(25, Math.round(duration * fps));

      const clipPath = path.join(TEMP_DIR, `${jobId}_frame_${i}.mp4`);
      tempFiles.push(clipPath);

      const hasMedia = f.mediaPath && fs.existsSync(f.mediaPath);
      const isVideoMedia = hasMedia && /\.(mp4|mov|mkv|webm)$/i.test(f.mediaPath);
      const isImageMedia = hasMedia && !isVideoMedia;

      const args = ['-y'];
      let vf = '';

      if (isImageMedia) {
        // Animated Ken Burns motion on image
        args.push('-loop', '1', '-i', f.mediaPath);
        const motion = f.motion || (i % 2 === 0 ? 'zoom_in' : 'zoom_out');
        let zp = `zoompan=z='min(zoom+0.0012,1.22)':d=${totalFrames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${width}x${height}:fps=${fps}`;
        if (motion === 'zoom_out') {
          zp = `zoompan=z='if(lte(zoom,1.0),1.22,max(1.0,zoom-0.0012))':d=${totalFrames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${width}x${height}:fps=${fps}`;
        } else if (motion === 'pan_left') {
          zp = `zoompan=z='1.15':d=${totalFrames}:x='max(0,(iw-iw/zoom)*(1-on/${totalFrames}))':y='ih/2-(ih/zoom/2)':s=${width}x${height}:fps=${fps}`;
        } else if (motion === 'pan_right') {
          zp = `zoompan=z='1.15':d=${totalFrames}:x='min(iw-iw/zoom,(iw-iw/zoom)*(on/${totalFrames}))':y='ih/2-(ih/zoom/2)':s=${width}x${height}:fps=${fps}`;
        } else if (motion === 'static') {
          zp = `zoompan=z='1.0':d=${totalFrames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${width}x${height}:fps=${fps}`;
        }
        vf = `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase,crop=${width * 2}:${height * 2},${zp},format=yuv420p`;
      } else if (isVideoMedia) {
        args.push('-stream_loop', '-1', '-i', f.mediaPath);
        vf = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=${fps},format=yuv420p`;
      } else {
        // Sleek dark cinematic fallback frame canvas (when user hasn't uploaded media for a frame)
        const bgColors = ['#0f172a', '#111827', '#1e1b4b', '#172554', '#0c1929'];
        const bg = bgColors[i % bgColors.length];
        args.push('-f', 'lavfi', '-i', `color=c=${bg}:s=${width}x${height}:r=${fps}:d=${duration}`);
        vf = `vignette=PI/4,format=yuv420p`;
      }

      // Add audio input (voiceover or clean silence)
      if (hasAudioFile) {
        args.push('-i', f.audioPath);
        args.push(
          '-vf', vf,
          '-filter_complex', `[1:a]aresample=44100,aformat=channel_layouts=stereo,apad=whole_dur=${duration}[aout]`,
          '-map', '0:v',
          '-map', '[aout]'
        );
      } else {
        args.push('-f', 'lavfi', '-i', `anullsrc=channel_layout=stereo:sample_rate=44100:d=${duration}`);
        args.push('-vf', vf, '-map', '0:v', '-map', '1:a');
      }

      args.push(
        '-t', String(duration),
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '22',
        '-c:a', 'aac',
        '-b:a', '128k',
        '-ar', '44100',
        '-ac', '2',
        clipPath
      );

      await runFfmpeg(args, { cwd: TEMP_DIR });
      renderedClips.push(clipPath);

      // Add subtitle segment synced to this frame
      const subText = (f.subtitleText || f.narration || '').trim();
      if (subText) {
        subtitleSegments.push({
          start: Number(timelineCursor.toFixed(2)),
          end: Number((timelineCursor + Math.max(1.5, duration - 0.15)).toFixed(2)),
          text: subText
        });
      }

      timelineCursor += duration;
    }

    onProgress(88, 'กำลังรวมเฟรมทั้งหมด ใส่ซับไตเติล และผสมเสียงประกอบ...');

    // Build FFmpeg concat list using ASCII filenames inside TEMP_DIR
    const listFile = path.join(TEMP_DIR, `${jobId}_concat.txt`);
    tempFiles.push(listFile);
    const listContent = renderedClips.map((p) => `file '${path.basename(p)}'`).join('\n');
    fs.writeFileSync(listFile, listContent, 'utf8');

    const mergedRawPath = path.join(TEMP_DIR, `${jobId}_merged.mp4`);
    tempFiles.push(mergedRawPath);

    await runFfmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', path.basename(listFile), '-c', 'copy', mergedRawPath], {
      cwd: TEMP_DIR
    });

    // Final pass: burn subtitles + mix optional BGM
    const finalFilename = `studio_video_${Date.now()}.mp4`;
    const finalPath = path.join(OUTPUTS_DIR, finalFilename);

    let subInfo = null;
    if (burnSubtitles && subtitleSegments.length > 0) {
      subInfo = createAssSubtitleFile(subtitleSegments, subStyle, width, height);
      tempFiles.push(subInfo.fullPath);
    }

    const hasBgm = bgmPath && fs.existsSync(bgmPath);
    if (!subInfo && !hasBgm) {
      fs.copyFileSync(mergedRawPath, finalPath);
    } else {
      const finalArgs = ['-y', '-i', mergedRawPath];
      const filters = [];
      let vMap = '0:v';
      let aMap = '0:a';

      if (subInfo) {
        filters.push(`[0:v]ass=${subInfo.asciiFilename}:fontsdir=../assets/fonts[vfinal]`);
        vMap = '[vfinal]';
      }

      if (hasBgm) {
        finalArgs.push('-stream_loop', '-1', '-i', bgmPath);
        const safeVol = Math.min(0.6, Math.max(0.02, Number(bgmVolume) || 0.15));
        filters.push(
          `[1:a]aresample=44100,volume=${safeVol}[bgm];[0:a][bgm]amix=inputs=2:duration=first:normalize=0[afinal]`
        );
        aMap = '[afinal]';
      }

      if (filters.length > 0) {
        finalArgs.push('-filter_complex', filters.join(';'));
      }
      finalArgs.push('-map', vMap, '-map', aMap);
      if (subInfo) {
        finalArgs.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p');
      } else {
        finalArgs.push('-c:v', 'copy');
      }
      finalArgs.push('-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', finalPath);

      await runFfmpeg(finalArgs, { cwd: TEMP_DIR });
    }

    onProgress(100, 'เรนเดอร์วิดีโอเสร็จสมบูรณ์!');
    const finalProbe = await probeMedia(finalPath);
    return {
      filename: finalFilename,
      url: `/outputs/${finalFilename}`,
      duration: finalProbe.duration,
      width: finalProbe.width,
      height: finalProbe.height,
      frameCount: frames.length
    };
  } finally {
    tempFiles.forEach((f) => {
      if (f && fs.existsSync(f)) fs.unlink(f, () => {});
    });
  }
}

module.exports = {
  probeMedia,
  extractAudioForSTT,
  extractWav16kForBrowser,
  buildSrtContent,
  parseSrtContent,
  createAssSubtitleFile,
  cutAndConcatVideo,
  processTranslatedVideo,
  renderAutoFrameVideo
};
