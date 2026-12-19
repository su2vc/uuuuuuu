export const themes = {
  default: { name: '默认' },
  christmas: { name: '圣诞', greeting: '圣诞快乐', schedule: { enabled: true, start: '12-15', end: '12-26' } },
  newYear: { name: '元旦跨年', greeting: '新年快乐', schedule: { enabled: true, start: '12-27', end: '01-03' } },
  spring: { name: '春节除夕', greeting: '新春快乐', schedule: { enabled: true, lunar: true, start: 0, end: 15 } }
};
export const holidays = Object.keys(themes).filter(id => themes[id].schedule);
export const defaults = {
  auto: false, manual: 'default', greetings: {},
  schedule: Object.fromEntries(holidays.map(id => [id, themes[id].schedule]))
};

export const daysPerMonth = [31,29,31,30,31,30,31,31,30,31,30,31];
const validDate = md => typeof md === 'string' && /^\d{2}-\d{2}$/.test(md)
  && +md.slice(3) >= 1 && +md.slice(3) <= daysPerMonth[+md.slice(0,2) - 1];
const includes = ({start, end}, date) => start <= end
  ? start <= date && date <= end : start <= date || date <= end;
const valid = value => value && typeof value === 'object' && !Array.isArray(value);

function parseSchedule(input = defaults.schedule) {
  if (!valid(input) || Object.keys(input).some(id => !holidays.includes(id))) throw new Error('节日安排无效');
  const schedule = {};
  for (const id of holidays) {
    const rule = Object.hasOwn(input, id) ? input[id] : defaults.schedule[id];
    const name = themes[id].name;
    if (!valid(rule) || typeof rule.enabled !== 'boolean' ||
        (rule.lunar !== undefined && (id !== 'spring' || typeof rule.lunar !== 'boolean')))
      throw new Error(name + '设置无效');
    const { enabled, start, end } = rule;
    if (rule.lunar) {
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 15 || start > end)
        throw new Error('春节起止顺序有误');
      schedule[id] = { enabled, lunar: true, start, end };
      continue;
    }
    if (!validDate(start) || !validDate(end)) throw new Error(name + '日期无效');
    const next = { enabled, start, end };
    // Two inclusive arcs on the yearly calendar overlap if either contains the other's start.
    for (const [other, prior] of Object.entries(schedule)) {
      if (enabled && prior.enabled && !prior.lunar && (includes(prior, start) || includes(next, prior.start)))
        throw new Error(themes[other].name + '和' + name + '的日期重叠，请调整日期或停用其中一个');
    }
    schedule[id] = next;
  }
  return schedule;
}

export function parseTheme(data) {
  if (!valid(data) || typeof data.auto !== 'boolean' || typeof data.manual !== 'string'
      || !Object.hasOwn(themes, data.manual) || !valid(data.greetings)) throw new Error('主题设置无效');
  const greetings = {};
  for (const [id, message] of Object.entries(data.greetings)) {
    if (!Object.hasOwn(themes, id) || !themes[id].greeting || typeof message !== 'string' || message.length > 36)
      throw new Error('节日祝福无效');
    if (message.trim()) greetings[id] = message.trim();
  }
  return { auto: data.auto, manual: data.manual, greetings, schedule: parseSchedule(data.schedule) };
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

// The lunar interval moves each year. It takes precedence on shared days.
export function resolveTheme(config = defaults, time = Date.now()) {
  if (!config.auto) return config.manual;
  const schedule = config.schedule ?? defaults.schedule;
  const spring = schedule.spring;
  if (spring?.enabled && spring.lunar && includes(spring, springDay(time))) return 'spring';
  const date = beijing(time).toISOString().slice(5, 10);
  return holidays.find(id => {
    const rule = schedule[id];
    return rule?.enabled && !rule.lunar && includes(rule, date);
  }) ?? 'default';
}

// Use the current or next Spring Festival to seed the annual Gregorian selectors.
export function springDates(rule, time = Date.now()) {
  const today = beijing(time);
  const currentYear = today.getUTCFullYear();
  for (const year of [currentYear, currentYear + 1]) {
    let first = firstDays[year] ? Date.parse(year + '-' + firstDays[year]) : null;
    if (!first) {
      for (let t = Date.UTC(year,0,21); t <= Date.UTC(year,1,20); t += day) {
        if (springDay(t) === 1) { first = t; break; }
      }
    }
    if (!first || +today >= first + 15 * day) continue;
    const md = n => new Date(first + (n-1)*day).toISOString().slice(5,10);
    return { year, start: md(rule.start), end: md(rule.end) };
  }
  return null;
}

export function lunarOverlap(schedule, dates) {
  if (!schedule.spring.enabled || !schedule.spring.lunar || !dates) return null;
  return holidays.find(id => {
    const rule = schedule[id];
    return rule.enabled && !rule.lunar && (includes(rule, dates.start) || includes(dates, rule.start));
  });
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
