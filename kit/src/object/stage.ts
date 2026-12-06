// The working image: the piece on its pipe inside the ghost of the order, both at one scale,
// sharing the mouth point. This is the product's signature picture: the feed post, the start
// screen and the 2D fallback of the workshop all show it. The pipe comes in from the upper
// left like a gaffer's arm, and the hot drop sags toward the floor.

import { targetGroup } from './drawing';
import { glassGroup } from './glass';
import type { GlassKey, Profile } from './profiles';

export interface StageOpts {
  id: string;
  order: Profile;
  piece: Profile;
  width: number;
  height: number;
  temp: number;
  glass?: GlassKey;
  pad?: number;
  pipeRoom?: number;      // space above the mouth where the pipe runs to the frame edge
  fitSegments?: number[];
  showTarget?: boolean;
  cracked?: boolean;
  label?: string;
  tilt?: number;          // degrees; negative brings the pipe in from the upper left
  sag?: number;           // 0..1, how far the hot drop has slumped
  crop?: number;          // 0..0.5, share of the order allowed below the frame edge (reads larger)
  alive?: boolean;        // slow slump and recovery of the hot drop (SMIL, off under reduced motion)
}

export function stageSvg(o: StageOpts): string {
  const pad = o.pad ?? 12;
  const pipeRoom = o.pipeRoom ?? Math.round(o.height * 0.14);
  const tilt = o.tilt ?? 0;
  const a = (Math.abs(tilt) * Math.PI) / 180;
  const rmax = Math.max(...o.order.rings.map((r) => r.r), ...o.piece.rings.map((r) => r.r));
  const len = Math.max(o.order.length, o.piece.length) * (1 - (o.crop ?? 0));
  // fit the rotated body: along the axis len, across it 2 * rmax
  const s = Math.min(
    (o.width - pad * 2) / (len * Math.sin(a) + rmax * 2.1 * Math.cos(a)),
    (o.height - pad - pipeRoom) / (len * Math.cos(a) + rmax * Math.sin(a)),
  );
  const dx = tilt < 0 ? -(len * s * Math.sin(a)) / 2 : (len * s * Math.sin(a)) / 2;
  const target = o.showTarget === false ? '' : targetGroup(o.order, s, o.fitSegments);
  // in the piece's own frame, world-down has a sideways part when the pipe is tilted
  const sagPx = (o.sag ?? 0) * s * 1.1 * (tilt < 0 ? -1 : 1) * Math.max(0.35, Math.sin(a) * 2);
  const glass = glassGroup({ profile: o.piece, id: o.id, temp: o.temp, glass: o.glass, scale: s, pipe: pipeRoom / Math.cos(a) + 40, cracked: o.cracked, sag: sagPx });
  const a11y = o.label ? `role="img" aria-label="${o.label}"` : 'aria-hidden="true"';
  // the drop is never still: it slumps toward the floor and the unseen hand turns the pipe back
  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ease = 'keyTimes="0;0.55;1" calcMode="spline" keySplines="0.45 0 0.15 1;0.45 0 0.15 1"';
  const life = o.alive && !still && o.temp > 700
    ? `<animateTransform attributeName="transform" type="skewX" values="0;${tilt < 0 ? -4 : 4};0" dur="5.2s" repeatCount="indefinite" ${ease}/><animateTransform attributeName="transform" type="scale" values="1 1;0.97 1.05;1 1" dur="5.2s" repeatCount="indefinite" additive="sum" ${ease}/>`
    : '';
  return `<svg class="stage-svg" viewBox="0 0 ${o.width} ${o.height}" width="${o.width}" height="${o.height}" ${a11y} style="overflow:visible"><g transform="translate(${(o.width / 2 + dx).toFixed(1)} ${pipeRoom}) rotate(${tilt})">${target}<g class="stage-drop">${glass}${life}</g></g></svg>`;
}
