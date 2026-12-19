export const themes = {
  default: { name: '默认', period: '其他时间' },
  christmas: { name: '圣诞', period: '12.15 – 12.26', greeting: '圣诞快乐' },
  newYear: { name: '元旦跨年', period: '12.27 – 01.03', greeting: '新年快乐' },
  spring: { name: '春节除夕', period: '除夕至正月十五', greeting: '新春快乐' }
};
export const defaults = { auto: false, manual: 'default', greetings: {} };

export function parseTheme(data) {
  const valid = value => value && typeof value === 'object' && !Array.isArray(value);
  if (!valid(data) || typeof data.auto !== 'boolean' || typeof data.manual !== 'string'
      || !Object.hasOwn(themes, data.manual) || !valid(data.greetings)) throw new Error('主题设置无效');
  const greetings = {};
  for (const [id, message] of Object.entries(data.greetings)) {
    if (!Object.hasOwn(themes, id) || !themes[id].greeting || typeof message !== 'string' || message.length > 36)
      throw new Error('节日祝福无效');
    if (message.trim()) greetings[id] = message.trim();
  }
  return { auto: data.auto, manual: data.manual, greetings };
}

const day = 86400000;
export const beijing = time => new Date(Number(time) + 8 * 3600000);
// ICU versions disagree on near-midnight new moons (e.g. 2027).
// Hong Kong Observatory, Table 1, https://www.hko.gov.hk/sc/天文台网志/109092/
const firstDays = { 2025: '01-29', 2026: '02-17', 2027: '02-06', 2028: '01-26',
  2029: '02-13', 2030: '02-03', 2031: '01-23', 2032: '02-11', 2033: '01-31', 2034: '02-19' };

export function springDay(time) {
  const date = beijing(time);
  const year = date.getUTCFullYear();
  if (date.getUTCMonth() > 2) return -1;
  if (firstDays[year]) {
    const distance = Math.floor((date - Date.parse(year + '-' + firstDays[year])) / day) + 1;
    return distance >= 0 && distance <= 15 ? distance : -1;
  }
  try {
    const calendar = new Intl.DateTimeFormat('en-u-ca-chinese', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric' });
    if (calendar.resolvedOptions().calendar !== 'chinese') return -1;
    const lunar = t => {
      const parts = Object.fromEntries(calendar.formatToParts(t).map(p => [p.type, +p.value]));
      return parts.month === 1 && parts.day <= 15 ? parts.day : -1;
    };
    return lunar(+time + day) === 1 ? 0 : lunar(time);
  } catch { return -1; }
}

export function resolveTheme(config = defaults, time = Date.now()) {
  if (!config.auto) return config.manual;
  const date = beijing(time);
  const md = (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
  if (md >= 1215 && md <= 1226) return 'christmas';
  if (md >= 1227 || md <= 103) return 'newYear';
  return springDay(time) >= 0 ? 'spring' : 'default';
}

// Seconds remaining in the last minute and the first eight seconds of the new year.
export function countdown(id, time) {
  const d = beijing(time);
  const seconds = (d.getUTCHours() * 60 + d.getUTCMinutes()) * 60 + d.getUTCSeconds();
  if (seconds < 86340 && seconds >= 8) return null;
  const midnight = seconds < 8 ? 0 : 86400;
  const target = +time + (midnight - seconds) * 1000;
  if (id === 'spring' && springDay(target) === 1) return midnight - seconds;
  const next = beijing(target);
  if (id === 'newYear' && next.getUTCMonth() === 0 && next.getUTCDate() === 1) return midnight - seconds;
  return null;
}
