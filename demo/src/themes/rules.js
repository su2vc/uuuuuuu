export const themes = {
  default: { name: '默认' },
  christmas: { name: '圣诞', greeting: '圣诞快乐', schedule: { enabled: true, start: '12-15', end: '12-26' } },
  newYear: { name: '元旦跨年', greeting: '新年快乐', countdown: '01-01', schedule: { enabled: true, start: '12-27', end: '01-03' } },
  spring: { name: '春节除夕', greeting: '新春快乐', countdown: 'firstNight', schedule: { enabled: true, start: '02-05', end: '02-20' } }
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

// Seconds remaining in the last minute and the first eight seconds of the new year.
export function countdown(id, time, schedule = defaults.schedule) {
  const event = themes[id]?.countdown;
  if (!event) return null;
  const d = beijing(time);
  const seconds = (d.getUTCHours() * 60 + d.getUTCMinutes()) * 60 + d.getUTCSeconds();
  if (seconds < 86340 && seconds >= 8) return null;
  const midnight = seconds < 8 ? 0 : 86400;
  const target = +time + (midnight - seconds) * 1000;
  const firstNight = event === 'firstNight';
  const date = beijing(firstNight ? target - 86400000 : target).toISOString().slice(5, 10);
  return date === (firstNight ? schedule[id].start : event) ? midnight - seconds : null;
}
