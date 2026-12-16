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
