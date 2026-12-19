export const themes = {
  default: { name: '默认' },
  christmas: { name: '圣诞', greeting: '圣诞快乐', day: '12-25', schedule: { enabled: true, start: '12-15', end: '12-26' } },
  newYear: { name: '元旦跨年', greeting: '新年快乐', day: '01-01', schedule: { enabled: true, start: '12-27', end: '01-03' } },
  spring: { name: '春节除夕', greeting: '新春快乐', day: springFestival, schedule: { enabled: true, start: '02-05', end: '02-20' } }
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
    const { enabled } = rule;
    let { start, end } = rule;
    // Migrate old day offsets once to the dates shown for the 2027 season.
    if (rule.lunar) {
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 15 || start > end)
        throw new Error('春节起止顺序有误');
      const toDate = n => '02-' + String(n + 5).padStart(2, '0');
      start = toDate(start);
      end = toDate(end);
    }
    if (!validDate(start) || !validDate(end)) throw new Error(name + '日期无效');
    const next = { enabled, start, end };
    // Two inclusive arcs on the yearly calendar overlap if either contains the other's start.
    for (const [other, prior] of Object.entries(schedule)) {
      if (enabled && prior.enabled && (includes(prior, start) || includes(next, prior.start)))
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

export const beijing = time => new Date(Number(time) + 8 * 3600000);

export function resolveTheme(config = defaults, time = Date.now()) {
  if (!config.auto) return config.manual;
  const schedule = config.schedule ?? defaults.schedule;
  const date = beijing(time).toISOString().slice(5, 10);
  return holidays.find(id => {
    const rule = schedule[id];
    return rule?.enabled && includes(rule, date);
  }) ?? 'default';
}

// Greeting dates are independent of the editable season. ICU versions disagree
// on 2027, so reuse the verified dates from the Hong Kong Observatory table.
// https://www.hko.gov.hk/sc/天文台网志/109092/
const springDays = {
  2025: '01-29', 2026: '02-17', 2027: '02-06', 2028: '01-26', 2029: '02-13',
  2030: '02-03', 2031: '01-23', 2032: '02-11', 2033: '01-31', 2034: '02-19'
};

function springFestival(date) {
  const known = springDays[date.getUTCFullYear()];
  if (known) return known;
  try {
    const calendar = new Intl.DateTimeFormat('en-u-ca-chinese', { timeZone: 'UTC', month: 'numeric', day: 'numeric' });
    if (calendar.resolvedOptions().calendar !== 'chinese') return null;
    const parts = Object.fromEntries(calendar.formatToParts(date).map(p => [p.type, p.value]));
    return +parts.month === 1 && +parts.day === 1 ? date.toISOString().slice(5, 10) : null;
  } catch { return null; }
}

export function isGreetingDay(id, time = Date.now()) {
  const day = themes[id]?.day;
  const date = beijing(time);
  return date.toISOString().slice(5, 10) === (typeof day === 'function' ? day(date) : day);
}
