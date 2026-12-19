import { useTheme } from './Theme.jsx';
import { Ornament } from './Illustrations.jsx';

export function Scenery() {
  const { id } = useTheme();
  if (id === 'default') return null;
  return <div aria-hidden="true" className="fest-scenery">
    <Ornament id={id} side="left"/><Ornament id={id} side="right"/>
    {Array.from({length: id === 'christmas' ? 48 : 32}, (_, i) => <i key={i} style={{
      left: (i*37%101) + '%', '--star-y': (i*47%97) + '%',
      animationDelay: -(i*1.71) + 's', animationDuration: (id === 'newYear' ? 2+i%4 : 10+i%9) + 's',
      width: 3+i%5
    }}/>)}
  </div>;
}
