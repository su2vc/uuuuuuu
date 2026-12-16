import { MAX_MAP_ZOOM } from './map/config.js';
import { cleanRegion, sameCity } from './regions.js';

import { cleanDiaryDays, getDiaryDays, validateDiaryDate } from './diary.js';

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
