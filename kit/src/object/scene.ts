// The hot shop at night, painted in layers. It stands in for the 3D workshop in the kit
// and is the real backdrop of the inline post and the Challenge post, where WebGL is not used.
// Planes: far (wall, window, shelf), stage (the glass), near (bench rails, cut by the frame).
// Two lights only: the furnace mouth (warm, low, right) and the window (cool, high, left).

import { glassGroup } from './glass';
import { FORMS, attempt, type FormKey, type GlassKey } from './profiles';

export interface SceneOpts {
  id: string;
  shelf?: Array<{ form: FormKey; glass: GlassKey; fit?: number }>;
  furnace?: boolean;
  rails?: boolean;
  sparks?: boolean;
  window?: boolean;
  windowRight?: boolean;  // move the window to the right when text needs the left wall
}

export function windowSvg(id: string): string {
  // industrial steel window, 3 x 4 panes, moon behind the upper right pane
  const panes: string[] = [];
  for (let c = 0; c < 3; c++) for (let r = 0; r < 4; r++) {
    const x = 14 + c * 62, y = 14 + r * 70;
    panes.push(`<rect x="${x}" y="${y}" width="56" height="64" fill="url(#${id}-pane)" opacity="${0.75 + ((c * 7 + r * 3) % 5) * 0.05}"/>`);
  }
  return `<svg class="scene-window-art" viewBox="0 0 214 310" preserveAspectRatio="xMidYMin meet" aria-hidden="true">
    <defs>
      <linearGradient id="${id}-pane" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="#3b5486"/><stop offset="1" stop-color="#1b2640"/></linearGradient>
      <radialGradient id="${id}-moon"><stop offset="0" stop-color="#e9efff"/><stop offset="0.25" stop-color="#bfd0ff" stop-opacity="0.8"/><stop offset="1" stop-color="#7d96d6" stop-opacity="0"/></radialGradient>
    </defs>
    <rect x="0" y="0" width="214" height="310" rx="3" fill="#0b0d12"/>
    ${panes.join('')}
    <circle cx="150" cy="58" r="48" fill="url(#${id}-moon)"/>
    <circle cx="150" cy="58" r="11" fill="#f1f4ff"/>
    <rect x="0" y="0" width="214" height="310" rx="3" fill="none" stroke="#2b3240" stroke-width="3"/>
    <rect x="-10" y="298" width="234" height="12" fill="#2a2522"/>
  </svg>`;
}

function furnaceSvg(id: string): string {
  // the reheating furnace seen from the front: a steel drum with a round mouth and a hinged door ring
  return `<svg class="scene-furnace-art" viewBox="0 0 400 400" aria-hidden="true">
    <defs>
      <radialGradient id="${id}-mouth" cx="0.48" cy="0.5" r="0.5">
        <stop offset="0" stop-color="#fff1cf"/><stop offset="0.35" stop-color="#ffc56e"/><stop offset="0.7" stop-color="#ff7a22"/><stop offset="1" stop-color="#b8300c"/>
      </radialGradient>
      <radialGradient id="${id}-drum" cx="0.35" cy="0.55" r="0.75">
        <stop offset="0" stop-color="#5a3a2a"/><stop offset="0.45" stop-color="#2c2421"/><stop offset="1" stop-color="#141113"/>
      </radialGradient>
      <linearGradient id="${id}-lip" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a2a22"/><stop offset="1" stop-color="#ff8b3d"/></linearGradient>
    </defs>
    <circle cx="200" cy="200" r="196" fill="url(#${id}-drum)"/>
    <circle cx="200" cy="200" r="196" fill="none" stroke="#5c4a40" stroke-opacity="0.6" stroke-width="3"/>
    <circle cx="200" cy="200" r="150" fill="none" stroke="#120e0e" stroke-width="10"/>
    ${Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return `<circle cx="${(200 + Math.cos(a) * 172).toFixed(1)}" cy="${(200 + Math.sin(a) * 172).toFixed(1)}" r="5" fill="#0f0c0c"/><circle cx="${(199 + Math.cos(a) * 172).toFixed(1)}" cy="${(199 + Math.sin(a) * 172).toFixed(1)}" r="2" fill="#7a5a48" opacity="0.6"/>`; }).join('')}
    <circle cx="200" cy="200" r="98" fill="url(#${id}-lip)"/>
    <circle class="scene-mouth" cx="200" cy="200" r="84" fill="url(#${id}-mouth)"/>
  </svg>`;
}

function railsSvg(id: string): string {
  // the gaffer's bench: two long steel arms the pipe rolls on, closest plane, out of focus
  return `<svg class="scene-rails-art" viewBox="0 0 1600 220" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="${id}-rail" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb27a" stop-opacity="0.85"/><stop offset="0.12" stop-color="#4a3c36"/><stop offset="1" stop-color="#0c0a0a"/></linearGradient>
      <filter id="${id}-defocus"><feGaussianBlur stdDeviation="1.4"/></filter>
    </defs>
    <g filter="url(#${id}-defocus)">
      <path d="M-20 120 L1620 40 L1620 74 L-20 160 Z" fill="url(#${id}-rail)"/>
      <path d="M-20 196 L1620 118 L1620 160 L-20 240 Z" fill="url(#${id}-rail)"/>
      <path d="M-20 121 L1620 41" stroke="#ffc896" stroke-width="2.5" stroke-opacity="0.8"/>
      <path d="M-20 197 L1620 119" stroke="#ffc896" stroke-width="3" stroke-opacity="0.85"/>
      ${[260, 820, 1380].map((x) => `<rect x="${x}" y="${(150 - x * 0.05).toFixed(0)}" width="26" height="90" fill="#0c0a0a"/>`).join('')}
    </g>
  </svg>`;
}

function shelfSvg(id: string, items: NonNullable<SceneOpts['shelf']>): string {
  const W = 420, H = 120;
  const slot = W / Math.max(items.length, 1);
  const pieces = items.map((it, i) => {
    const p = it.fit ? attempt(it.form, it.fit, i + 3) : FORMS[it.form]();
    const rmax = Math.max(...p.rings.map((r) => r.r));
    const s = Math.min((slot * 0.72) / (rmax * 2), 86 / p.length);
    const x = slot * (i + 0.5);
    const y = 104 - p.length * s;
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">${glassGroup({ profile: p, id: `${id}-p${i}`, temp: 20, glass: it.glass, scale: s, shelf: true, thumb: true })}</g>`;
  });
  return `<svg class="scene-shelf-art" viewBox="0 0 ${W} ${H}" aria-hidden="true" style="overflow:visible">
    ${pieces.join('')}
    <rect x="-8" y="104" width="${W + 16}" height="7" rx="1" fill="#3a2e28"/>
    <rect x="-8" y="104" width="${W + 16}" height="1.5" fill="#a9c1ff" opacity="0.35"/>
    <rect x="-8" y="111" width="${W + 16}" height="9" fill="#120d0b"/>
  </svg>`;
}

export function sceneHtml(o: SceneOpts): string {
  const layers: string[] = ['<div class="scene-field"></div>'];
  if (o.window !== false) {
    layers.push(`<div class="scene-plane scene-far" data-depth="0.15"><div class="scene-window">${windowSvg(o.id)}</div><div class="scene-shaft"></div>${o.shelf ? `<div class="scene-shelf">${shelfSvg(o.id, o.shelf)}</div>` : ''}</div>`);
  }
  if (o.furnace !== false) {
    layers.push(`<div class="scene-plane scene-mid" data-depth="0.4"><div class="scene-furnace">${furnaceSvg(o.id)}</div><div class="scene-heat"></div></div>`);
  }
  if (o.sparks) {
    layers.push(`<div class="scene-sparks" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => `<i style="--i:${i};--x:${(i * 37) % 100};--d:${3 + (i % 5) * 0.7}s;--delay:${-(i * 0.83).toFixed(2)}s"></i>`).join('')}</div>`);
  }
  if (o.rails) layers.push(`<div class="scene-plane scene-near" data-depth="1.2"><div class="scene-rails">${railsSvg(o.id)}</div></div>`);
  return `<div class="scene${o.windowRight ? ' scene--window-right' : ''}" aria-hidden="true">${layers.join('')}</div>`;
}
