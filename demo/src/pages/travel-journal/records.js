import { MAX_MAP_ZOOM } from './map/config.js';
import { cleanRegion, sameCity } from './regions.js';

import { cleanDiaryDays, getDiaryDays, validateDiaryDate } from './diary.js';
export { PHOTO_LIMIT, MAX_FILE_BYTES, IMAGE_TYPES } from './diary.js';
const image = (id, path, caption) => ({ id, src: `assets/travel/${path}.webp`, caption });

// Illustrative seed records, never represented as the owner's actual journeys.
export const exampleRecords = [
  {
    id: 'example-kyoto', place: '京都', country: '日本', title: '把秋天留在京都',
    longitude: 135.7788, latitude: 35.0032, startDate: '2026-09-18', endDate: '2026-09-23',
    note: '走过小巷，记住了风的颜色。\n\n清晨沿着鸭川散步，午后在街角喝一杯咖啡。那些没有赶路的时刻，是这趟旅行最喜欢的部分。',
    photos: [image('kyoto-main', 'kyoto-street', '慢慢走过京都的小巷'), image('kyoto-maple', 'kyoto-maple', '红叶正好'), image('kyoto-garden', 'kyoto-garden', '庭院里的一点安静')],
    isExample: true, updatedAt: '2026-09-23T10:00:00.000Z',
  },
  {
    id: 'example-dali', place: '大理', country: '中国', title: '在洱海边，慢一点',
    longitude: 100.2257, latitude: 25.6985, startDate: '2026-06-12', endDate: '2026-06-16',
    note: '把闹钟关掉，沿着湖岸走走。\n\n山和云都很远，今天的风刚刚好。',
    photos: [image('dali-main', 'dali-lake', '苍山、洱海，和不赶时间的下午')],
    isExample: true, updatedAt: '2026-06-16T10:00:00.000Z',
  },
  {
    id: 'example-paris', place: '巴黎', country: '法国', title: '收好一束巴黎的光',
    longitude: 2.2945, latitude: 48.8584, startDate: '2025-10-08', endDate: '2025-10-13',
    note: '沿着塞纳河散步，看光一点点落在水面上。\n\n想把这一刻写成明信片，寄给未来的自己。',
    photos: [image('paris-main', 'paris-tower', '傍晚的铁塔和塞纳河')],
    isExample: true, updatedAt: '2025-10-13T10:00:00.000Z',
  },
];

export function normalizeLongitude(longitude) {
  return ((longitude + 180) % 360 + 360) % 360 - 180;
}

function validateFields(record) {
  if (!record || typeof record !== 'object') throw new Error('旅行记录格式不正确。');
  for (const [key, label] of [['id', '记录编号'], ['place', '地点'], ['title', '旅行标题']]) {
    if (typeof record[key] !== 'string' || !record[key].trim()) throw new Error(`请填写${label}。`);
  }
  if (record.place.length > 120 || record.title.length > 120 || (!record.days && (record.note?.length ?? 0) > 20000)) throw new Error('标题、地点或文字过长，请精简后再保存。');
  if (!Number.isFinite(record.longitude) || Math.abs(record.longitude) > 180 || !Number.isFinite(record.latitude) || Math.abs(record.latitude) > 85) throw new Error('请选择有效的地图位置。');
  if (record.updatedAt !== undefined && typeof record.updatedAt !== 'string') throw new Error('旅行记录更新时间无效。');
  for (const field of ['startDate', 'endDate']) validateDiaryDate(record[field] || '');
  if (record.startDate && record.endDate && record.endDate < record.startDate) throw new Error('结束日期不能早于出发日期。');

  return record;
}

export function validateRecord(record) {
  validateFields(record);
  cleanDiaryDays(getDiaryDays(record));
  return record;
}

export function cleanRecord(record) {
  validateFields(record);
  const days = cleanDiaryDays(getDiaryDays(record));
  const dates = days.map(day => day.date).filter(Boolean);
  const entries = days.flatMap(day => day.entries);
  return {
    id: record.id, place: record.place.trim(), country: String(record.country || '').trim(), title: record.title.trim(),
    longitude: record.longitude, latitude: record.latitude, startDate: dates[0] || '', endDate: dates.at(-1) || '', days,
    ...(record.region ? { region: cleanRegion(record.region) } : {}),
    note: entries.map(entry => entry.note).filter(Boolean).join('\n\n'), isExample: Boolean(record.isExample), updatedAt: record.updatedAt || new Date().toISOString(),
    photos: entries.flatMap(entry => entry.photos),
  };
}

export function formatTravelDates(record) {
  const start = record.startDate?.replaceAll('-', '.');
  const end = record.endDate?.replaceAll('-', '.');
  return start ? end && end !== start ? `${start} — ${end}` : start : '日期待补充';
}

export function mapStage(zoom) {
  return zoom < 4 ? '世界手帐' : zoom < 5.3 ? '区域足迹' : '城市足迹';
}

// Group nearby on-screen photos; coordinates remain geographic at every scale.
export function groupMapRecords(records, project, zoom) {
  const groups = [];
  for (const record of records) {
    const point = project([record.longitude, record.latitude]);
    const group = groups.find(item => sameCity(item.records[0], record) || (zoom < MAX_MAP_ZOOM - 0.01 && Math.hypot(item.x - point.x, item.y - point.y) < 92));
    if (group) group.records.push(record);
    else groups.push({ x: point.x, y: point.y, records: [record] });
  }
  return groups;
}
