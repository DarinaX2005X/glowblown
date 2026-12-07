// The papers of the post, in the kit's language: the work order taped on the floor of the shop
// (its stub is the action), the customer's note beside Sal, the returned order after a piece,
// the challenger's note. Words sit only on paper and tape.

import type { ReactNode } from 'react';
import { drawingSvg } from '@kit/object/drawing';
import { hand, shopMark, technique, TECHNIQUE_NAME, type TechniqueKey } from '@kit/ui/icons';
import type { Profile } from '@kit/object/profiles';
import type { Rect } from './layout';

const svg = (html: string) => ({ __html: html });

export function Tape({ pos }: { pos: 'top' | 'tl' | 'tr' }) {
  return <span className={`tape tape--${pos}`} aria-hidden="true" />;
}

/** A name or a count in marker on a strip of tape. */
export function Tag({ text, r = -1.5, small, label, cls }: { text: string; r?: number; small?: boolean; label?: string; cls?: string }) {
  return (
    <span className={`tag${small ? ' tag--s' : ''}${cls ? ` ${cls}` : ''}`} style={{ ['--r' as string]: `${r}deg` }} aria-label={label}>
      {text}
    </span>
  );
}

export function Letterhead({ no }: { no?: number }) {
  return (
    <header className="order__head">
      <span className="order__shop">
        <span className="sp-mark" dangerouslySetInnerHTML={svg(shopMark())} />
        Glowblown hot shop
      </span>
      {no !== undefined && <span className="order__no">No. {no}</span>}
    </header>
  );
}

export function Signs({ list }: { list: Array<{ t: TechniqueKey; isNew: boolean }> }) {
  return (
    <ul className="signs" aria-label="Techniques today">
      {list.map(({ t, isNew }) => (
        <li key={t} className={isNew ? 'is-new' : ''}>
          <i dangerouslySetInnerHTML={svg(technique[t]() + (isNew ? hand.ring() : ''))} />
          <span>
            {TECHNIQUE_NAME[t]}
            {isNew && <span className="visually-hidden">, today's technique</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Drawing({ order, yours, w, h, label }: { order: Profile; yours?: Profile; w: number; h: number; label?: string }) {
  const html = drawingSvg({ order, ...(yours ? { yours } : {}), width: w, height: h, pad: 2, ...(label ? { label } : {}) });
  return <figure className="order__drawing" dangerouslySetInnerHTML={svg(html)} />;
}

export function Stub({ label, kind = 'hot', onPress }: { label: string; kind?: 'hot' | 'paper'; onPress: (e: React.MouseEvent) => void }) {
  return (
    <button type="button" className={`btn btn--${kind} stub`} onClick={onPress}>
      <span>{label}</span>
    </button>
  );
}

/** The paper: placed in its box from the bottom, taped at the corners, tilted a little. */
export function Paper({ box, postH, tilt, children, label, cls, tapes = ['tl', 'tr'] }: { box: Rect; postH: number; tilt: number; children: ReactNode; label: string; cls?: string; tapes?: Array<'top' | 'tl' | 'tr'> }) {
  return (
    <div className="sp-sheet" style={{ left: box.x, width: box.w, bottom: postH - box.y - box.h, maxHeight: box.h }}>
      <article className={`paper order${cls ? ` ${cls}` : ''}`} style={{ ['--tilt' as string]: `${tilt}deg` }} aria-label={label}>
        {tapes.map((t) => (
          <Tape key={t} pos={t} />
        ))}
        {children}
      </article>
    </div>
  );
}
