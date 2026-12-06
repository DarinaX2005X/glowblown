// Sal, the salamander who lives in the furnace. Charcoal skin, ember spots.
// Its spots behave like hot glass: they burn bright when the work goes well and
// fade to cherry and then to grey when it goes wrong, so its mood is the same
// grammar as the glass (hot = alive, cherry = hurry, grey = set or broken).

import { glowColor } from './heat';

export type Mood = 'idle' | 'watch' | 'worried' | 'delighted' | 'startled' | 'sad';

const SPOT_TEMP: Record<Mood, number> = { idle: 960, watch: 990, worried: 760, delighted: 1140, startled: 1180, sad: 520 };

export interface SalOpts {
  mood?: Mood;
  size?: number;
  id: string;
  look?: [number, number];   // pupil offset -1..1
  holding?: string;          // svg markup of a piece, drawn between the hands (local box 84x100 at 78,104)
  label?: string;
}

export function salamanderSvg(o: SalOpts): string {
  const mood = o.mood ?? 'idle';
  const id = o.id;
  const size = o.size ?? 160;
  const t = SPOT_TEMP[mood];
  const spot = glowColor(t) ?? '#6f6a66';
  const spotCore = glowColor(t + 90) ?? '#8b8682';
  const sadSpot = mood === 'sad';
  const [lx, ly] = o.look ?? (mood === 'worried' ? [0.2, 0.55] : [0, 0.1]);

  const skin = `
    <radialGradient id="${id}-skin" cx="0.55" cy="0.95" r="0.95">
      <stop offset="0" stop-color="#5a3f35"/><stop offset="0.45" stop-color="#2f2522"/><stop offset="1" stop-color="#1a1414"/>
    </radialGradient>
    <radialGradient id="${id}-belly" cx="0.5" cy="0.8" r="0.7">
      <stop offset="0" stop-color="#6b4a3c"/><stop offset="1" stop-color="#33282a" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${id}-spot" cx="0.45" cy="0.4" r="0.6">
      <stop offset="0" stop-color="${sadSpot ? '#9a948f' : spotCore}"/><stop offset="1" stop-color="${sadSpot ? '#5c5753' : spot}"/>
    </radialGradient>
    <filter id="${id}-bloom" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
    <linearGradient id="${id}-rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b9c8ff" stop-opacity="0.55"/><stop offset="0.4" stop-color="#b9c8ff" stop-opacity="0"/></linearGradient>`;

  // silhouettes (viewBox 240 x 210, sitting, facing us)
  const tail = 'M168 168 C196 176 222 168 226 142 C229 120 214 108 200 114 C190 119 192 132 202 133 C210 134 212 124 207 121';
  const body = 'M66 158 C60 128 84 110 120 110 C156 110 180 128 174 158 C170 184 150 196 120 196 C90 196 70 184 66 158 Z';
  const head = 'M44 92 C40 62 62 40 96 38 C108 37 132 37 144 38 C178 40 200 62 196 92 C193 118 166 132 120 132 C74 132 47 118 44 92 Z';
  const legs = o.holding
    ? ['M70 160 C62 166 64 180 76 180 C86 180 92 172 90 164 Z', 'M170 160 C178 166 176 180 164 180 C154 180 148 172 150 164 Z']
    : ['M80 176 C70 182 66 196 76 200 C86 203 98 198 100 188 Z', 'M160 176 C170 182 174 196 164 200 C154 203 142 198 140 188 Z'];
  const toes = o.holding
    ? [[88, 172], [90, 165], [84, 178], [152, 172], [150, 165], [156, 178]]
    : [[72, 200], [80, 202], [89, 201], [168, 200], [160, 202], [151, 201]];

  const spots = [
    'M108 52 C114 46 126 46 131 53 C134 59 126 63 119 62 C111 62 104 58 108 52 Z',
    'M64 86 C68 80 77 82 77 89 C77 95 69 97 65 93 Z',
    'M172 82 C178 80 183 86 180 92 C177 96 170 94 170 89 Z',
    'M86 140 C92 134 102 138 100 146 C98 152 88 152 86 147 Z',
    'M146 132 C154 130 160 138 155 144 C150 148 142 144 143 139 Z',
    'M213 135 C217 131 223 135 220 140 C218 143 213 141 213 138 Z',
    'M186 165 C191 162 197 167 193 171 C190 174 184 171 186 167 Z',
  ];

  const eye = (cx: number) => {
    if (mood === 'delighted') return `<path d="M${cx - 11} ${58} Q${cx} ${46} ${cx + 11} ${58}" fill="none" stroke="#0d0a09" stroke-width="4.5" stroke-linecap="round"/>`;
    const r = mood === 'startled' ? 15 : 13;
    const pr = mood === 'startled' ? 6 : 10;
    const lid = mood === 'worried' || mood === 'sad'
      ? `<path d="M${cx - 16} ${44} H${cx + 16} V${mood === 'sad' ? 57 : 53} Q${cx} ${mood === 'sad' ? 62 : 49} ${cx - 16} ${mood === 'sad' ? 53 : 57} Z" fill="#2a211f"/>`
      : '';
    return `<g><circle cx="${cx}" cy="56" r="${r + 5}" fill="url(#${id}-skin)"/><circle cx="${cx}" cy="56" r="${r}" fill="#efe6da"/>
      <circle cx="${cx + lx * 4}" cy="${56 + ly * 4}" r="${pr}" fill="#0d0a09"/>
      <circle cx="${cx + lx * 4 - 3}" cy="${56 + ly * 4 - 4}" r="3" fill="#fff"/>${lid}</g>`;
  };

  const mouths: Record<Mood, string> = {
    idle: 'M92 104 Q120 116 148 104',
    watch: 'M96 105 Q120 113 144 105',
    worried: 'M94 108 Q104 102 114 108 Q124 114 134 108 Q140 104 146 107',
    delighted: 'M86 100 Q120 128 154 100 Q120 110 86 100 Z',
    startled: 'M112 106 Q120 98 128 106 Q120 116 112 106 Z',
    sad: 'M96 112 Q120 102 144 112',
  };
  const filledMouth = mood === 'delighted' || mood === 'startled';
  // when holding, the hands go over the piece so it sits in front of the chest
  const limbs = `${legs.map((d) => `<path d="${d}" fill="url(#${id}-skin)"/>`).join('')}${toes.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.2" fill="#3b2d28"/>`).join('')}`;

  const bloom = sadSpot ? '' : `<g filter="url(#${id}-bloom)" opacity="0.75">${spots.map((d) => `<path d="${d}" fill="${spot}"/>`).join('')}</g>`;
  const a11y = o.label ? `role="img" aria-label="${o.label}"` : 'aria-hidden="true"';
  const W = 240, H = 214;
  return `<svg class="sal sal--${mood}" viewBox="0 0 ${W} ${H}" width="${size}" height="${(size * H / W).toFixed(0)}" ${a11y} style="overflow:visible">
  <defs>${skin}</defs>
  <ellipse cx="124" cy="204" rx="84" ry="8" fill="#050302" opacity="0.55"/>
  <path d="${tail}" fill="none" stroke="url(#${id}-skin)" stroke-width="22" stroke-linecap="round"/>
  <path d="${tail}" fill="none" stroke="#3a2c27" stroke-width="22" stroke-linecap="round" stroke-opacity="0.5"/>
  <path d="${body}" fill="url(#${id}-skin)"/>
  <path d="${body}" fill="url(#${id}-belly)"/>
  ${o.holding ? '' : limbs}
  <path d="${head}" fill="url(#${id}-skin)"/>
  <path d="${head}" fill="url(#${id}-rim)"/>
  <ellipse cx="120" cy="120" rx="50" ry="10" fill="#6b4a3c" opacity="0.28"/>
  ${bloom}
  <g class="sal-spots">${spots.map((d) => `<path d="${d}" fill="url(#${id}-spot)"/>`).join('')}</g>
  ${eye(84)}${eye(156)}
  <path d="${mouths[mood]}" fill="${filledMouth ? '#120c0b' : 'none'}" stroke="#0d0a09" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="106" cy="92" r="2" fill="#0d0a09" opacity="0.7"/><circle cx="134" cy="92" r="2" fill="#0d0a09" opacity="0.7"/>
  ${o.holding ? `<g class="sal-holding" transform="translate(78 104)">${o.holding}</g>${limbs}` : ''}
</svg>`;
}
