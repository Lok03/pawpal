// Turns what you type into a note ("10m tea", "15:00 meeting", "3pm call",
// "明天下午3点 开会", "半小时后 休息", "every day 9:00 vitamins", "每天 9:00 吃药") into { at: <ms timestamp>, text }.
// Returns null when there's no time in it.

const CN_NUM = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
function cnToNumber(s) {
  if (/^\d+$/.test(s)) return Number(s);
  if (s === '十') return 10;
  if (s.length === 2 && s[0] === '十') return 10 + CN_NUM[s[1]];
  if (s.length === 2 && s[1] === '十') return CN_NUM[s[0]] * 10;
  if (s.length === 3 && s[1] === '十') return CN_NUM[s[0]] * 10 + CN_NUM[s[2]];
  if (s.length === 1 && s in CN_NUM) return CN_NUM[s];
  return NaN;
}
const NUM = '(\\d+|[零一二两三四五六七八九十]{1,3})';

function clean(text) { return text.replace(/^[\s,，:：后以之]+|[\s,，]+$/g, '').replace(/^(后|以后|之后)\s*/, '').trim(); }

function parseRelative(s, now) {
  // ---- relative: "10m", "10 min", "1h", "1.5 hours", "10分钟", "半小时", "1小时20分"
  let m = s.match(/^(半)\s*(?:个)?\s*(小时|钟头)\s*(后|以后|之后)?\s*/);
  if (m) return { at: now.getTime() + 30 * 60e3, text: clean(s.slice(m[0].length)) || '' };
  m = s.match(new RegExp(`^${NUM}\\s*(?:个)?\\s*(小时|钟头)(?:\\s*${NUM}\\s*分(?:钟)?)?\\s*(后|以后|之后)?\\s*`));
  if (m) {
    const h = cnToNumber(m[1]); const mins = m[3] ? cnToNumber(m[3]) : 0;
    if (!Number.isNaN(h)) return { at: now.getTime() + (h * 60 + (mins || 0)) * 60e3, text: clean(s.slice(m[0].length)) };
  }
  m = s.match(new RegExp(`^${NUM}\\s*(分钟|分)\\s*(后|以后|之后)?\\s*`));
  if (m && !/^\d+\s*分\s*\d/.test(s)) {
    const n = cnToNumber(m[1]);
    if (!Number.isNaN(n)) return { at: now.getTime() + n * 60e3, text: clean(s.slice(m[0].length)) };
  }
  m = s.match(/^(?:in\s+)?(\d+(?:\.\d+)?)\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours|s|sec|secs|seconds)\b\s*/i);
  if (m) {
    const n = Number(m[1]); const u = m[2].toLowerCase();
    const ms = u.startsWith('h') ? n * 3600e3 : u.startsWith('s') ? n * 1e3 : n * 60e3;
    return { at: now.getTime() + ms, text: clean(s.slice(m[0].length)) };
  }
  return null;
}

function parseTime(input, now = new Date()) {
  let s = input.trim();
  const every = s.match(/^(every\s*day|daily|每天|每日|天天)(\s+at\b)?\s*/i);
  if (every) s = s.slice(every[0].length);
  if (!s) return null;
  const relative = parseRelative(s, now);
  if (relative) return every ? null : relative; // "every day 10m" makes no sense

  // ---- clock times
  let day = 0; // days from today
  let dayGiven = false;
  const dayWords = [[/^(今天|今日|today)\s*/i, 0], [/^(明天|明日|tomorrow)\s*/i, 1], [/^(后天)\s*/, 2]];
  for (const [re, d] of dayWords) { const dm = s.match(re); if (dm) { day = d; dayGiven = true; s = s.slice(dm[0].length); break; } }

  let pm = null; // true = afternoon/evening, false = morning
  const part = s.match(/^(凌晨|早上|早晨|上午|中午|下午|傍晚|晚上|夜里|今晚)\s*/);
  if (part) {
    pm = ['中午', '下午', '傍晚', '晚上', '夜里', '今晚'].includes(part[1]);
    if (part[1] === '今晚') { day = 0; dayGiven = true; }
    s = s.slice(part[0].length);
  }

  let m;
  let hour = null; let minute = 0;
  // 15:00 / 3:30pm / 3pm / 3 pm
  m = s.match(/^(\d{1,2})(?::|：)(\d{2})\s*(am|pm|a\.m\.|p\.m\.)?\s*/i) || s.match(/^(\d{1,2})\s*(am|pm|a\.m\.|p\.m\.)\s*/i);
  if (m) {
    hour = Number(m[1]);
    if (m[2] && /^\d{2}$/.test(m[2])) { minute = Number(m[2]); }
    const ap = (m[3] || (m[2] && !/^\d/.test(m[2]) ? m[2] : '') || '').toLowerCase();
    if (ap.startsWith('p')) pm = true;
    if (ap.startsWith('a')) pm = false;
    s = s.slice(m[0].length);
  } else {
    // 3点 / 3点半 / 3点15 / 3点15分 / 十点
    m = s.match(new RegExp(`^${NUM}\\s*[点點时](?:\\s*(半|一刻|三刻|${NUM})\\s*分?)?\\s*`));
    if (m) {
      hour = cnToNumber(m[1]);
      if (m[2] === '半') minute = 30;
      else if (m[2] === '一刻') minute = 15;
      else if (m[2] === '三刻') minute = 45;
      else if (m[2]) minute = cnToNumber(m[2]);
      s = s.slice(m[0].length);
    }
  }
  if (hour === null || Number.isNaN(hour) || Number.isNaN(minute) || hour > 24 || minute > 59) return null;

  if (pm === true && hour < 12) hour += 12;
  if (pm === false && hour === 12) hour = 0;
  const at = new Date(now);
  at.setDate(at.getDate() + day);
  at.setHours(hour % 24, minute, 0, 0);
  if (!dayGiven && at.getTime() <= now.getTime()) {
    // "3点" with no 上午/下午 that already passed this morning: try the afternoon first
    if (!every && pm === null && hour < 12 && at.getTime() + 12 * 3600e3 > now.getTime()) at.setHours(hour + 12);
    else at.setDate(at.getDate() + 1);
  }
  return { at: at.getTime(), text: clean(s), ...(every ? { daily: true } : {}) };
}

module.exports = { parseTime };
