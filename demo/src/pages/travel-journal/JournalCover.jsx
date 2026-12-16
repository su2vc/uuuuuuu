import { ArrowRight, MapPin, PencilSimpleLine } from '@phosphor-icons/react';
import { regionLevelLabel } from './regions.js';
import illustration from './journal-cover.webp';

export function JournalCover({ candidate, picking, disabled, onStart }) {
  const selecting = picking && !candidate;
  return <div className="travel-empty-journal">
    <img src={illustration} alt="" width="564" height="376" decoding="async" fetchPriority="low" />
    <div className="travel-cover-copy">
      <div className="travel-cover-kicker">
        {candidate ? '选中的地点' : selecting ? '选择地点' : '手帐 · 第一页'}
      </div>
      {(candidate || selecting) && <>
        <h1>{candidate ? candidate.place : '旅程从哪里开始？'}</h1>
        <p>{candidate ? candidate.country + ' · ' + regionLevelLabel(candidate.region)
          : '搜索地名，或在地图上选择国家和地区。'}</p>
      </>}
      {!selecting && <button className="travel-cover-action" disabled={disabled} onClick={onStart}>
        {candidate ? <PencilSimpleLine size={20} /> : <MapPin size={20} weight="duotone" />}
        {candidate ? '记录这里的旅行' : '选择旅行地点'}<ArrowRight size={17} />
      </button>}
    </div>
  </div>;
}
