// The gallery thumbnails, scene materials and interactions use the same swatches.
export const palettes = {
  default: { box: '#b5a5d4', ribbon: '#d2df89', outline: '#59536f', light: '#c4bcd8', sky: '#faf9f6', ink: '#51465f', gold: '#eda348' },
  christmas: {
    box: '#277460', ribbon: '#d74046', outline: '#173f38', light: '#c1dfda',
    sky: '#d8ebe3', ink: '#184f43', gold: '#cc9341', paper: '#fbfaf3',
    nav: ['#dcebe1', '#cde6dc', '#e4eddf'], symbols: ['❄','✦','✳'], emoji: ['🎄','🔔','🍊','🎁'],
    notes: [987.77, 1318.51, 1567.98, 1975.53]
  },
  newYear: {
    box: '#44529c', ribbon: '#ffcd73', outline: '#19204f', light: '#c7caff',
    sky: '#111935', ink: '#36427c', gold: '#ffd382', paper: '#f8f8ff',
    nav: ['#dadff5', '#d2daf6', '#e4e0fb'], symbols: ['✦','✴','✧'], emoji: ['✨','🎇','🍊','🎆'],
    notes: [523.25, 783.99, 1174.66, 1318.51]
  },
  spring: {
    box: '#c3342a', ribbon: '#ffbd50', outline: '#801f1e', light: '#ffc3a0',
    sky: '#ffe6c9', ink: '#972d24', gold: '#da932b', paper: '#fff9f0',
    nav: ['#f9dfc7', '#fbd4bf', '#ffe8d1'], symbols: ['❀','✦','✿'], emoji: ['🧧','🍊','🏮','🧨'],
    notes: [587.33, 659.25, 880, 1174.66, 1318.51]
  }
};
export function swatches(id) {
  return Object.fromEntries(Object.entries(palettes[id]).filter(([,value]) => typeof value === 'string')
    .map(([key,value]) => ['--fest-' + key, value]));
}
