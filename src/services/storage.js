const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '../..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const UPLOADS_DIR = path.join(ROOT_DIR, 'uploads');
const OUTPUTS_DIR = path.join(ROOT_DIR, 'outputs');
const TEMP_DIR = path.join(ROOT_DIR, 'temp');

const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const HISTORY_FILE = path.join(DATA_DIR, 'history.json');

const DEFAULT_SETTINGS = {
  preferredProvider: 'claude', // 'claude' | 'gemini'
  claudeApiKey: '',
  claudeModel: 'claude-sonnet-4-20250514',
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  groqApiKey: '',
  openaiApiKey: '',
  elevenLabsApiKey: '',
  elevenLabsVoiceId: '',
  sttProvider: 'gemini', // 'gemini' | 'groq' | 'openai'
  defaultVoice: 'th-TH-NiwatNeural',
  defaultVoiceRate: '+0%',
  defaultVoicePitch: '+0Hz',
  defaultFont: 'Leelawadee UI',
  militaryChannelName: 'หลอนแค่นี้หรอ',
  militarySlogan: 'โลกมันเครียด อย่าไปซีเรียสกับมัน',
  movieOutroCta: 'ถ้าหากไม่อยากพลาดเรื่องราวดีๆ แบบนี้ ให้กดไลก์ กดติดตาม กดแชร์ เพื่อเป็นกำลังใจในการทำคลิปต่อไปด้วยนะครับ'
};

function ensureDirs() {
  [DATA_DIR, UPLOADS_DIR, OUTPUTS_DIR, TEMP_DIR].forEach((dir) => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  });
}

function loadJson(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (err) {
    console.error(`[Storage] Error reading ${filePath}:`, err.message);
  }
  return fallback;
}

function saveJson(filePath, data) {
  ensureDirs();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  return true;
}

function getSettings() {
  ensureDirs();
  const saved = loadJson(SETTINGS_FILE, {});
  return { ...DEFAULT_SETTINGS, ...saved };
}

function updateSettings(partial) {
  const current = getSettings();
  const merged = { ...current, ...partial };
  saveJson(SETTINGS_FILE, merged);
  return merged;
}

function getHistory() {
  ensureDirs();
  return loadJson(HISTORY_FILE, {
    military: [],
    movie: [],
    ecommerce: [],
    autoStudio: []
  });
}

function saveHistoryItem(category, item) {
  const history = getHistory();
  if (!Array.isArray(history[category])) history[category] = [];
  const existingIdx = history[category].findIndex((x) => x.id === item.id);
  const record = {
    ...item,
    updatedAt: new Date().toISOString()
  };
  if (existingIdx >= 0) {
    history[category][existingIdx] = record;
  } else {
    history[category].unshift({
      ...record,
      createdAt: record.createdAt || new Date().toISOString()
    });
    history[category] = history[category].slice(0, 30);
  }
  saveJson(HISTORY_FILE, history);
  return record;
}

function deleteHistoryItem(category, id) {
  const history = getHistory();
  if (!Array.isArray(history[category])) return false;
  history[category] = history[category].filter((x) => x.id !== id);
  saveJson(HISTORY_FILE, history);
  return true;
}

ensureDirs();

module.exports = {
  ROOT_DIR,
  DATA_DIR,
  UPLOADS_DIR,
  OUTPUTS_DIR,
  TEMP_DIR,
  DEFAULT_SETTINGS,
  ensureDirs,
  getSettings,
  updateSettings,
  getHistory,
  saveHistoryItem,
  deleteHistoryItem
};
