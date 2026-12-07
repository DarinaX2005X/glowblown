// The slip a coupon opens: what will be posted from the player's account, written out before it
// goes, with the picture of the piece. Its stub posts it (Reddit asks for consent on that click);
// the printed word under it closes the slip without posting anything.

import { useEffect, useRef, useState } from 'react';
import { context, navigateTo } from '@devvit/web/client';
import type { DayKey } from '../../shared/day';
import { api, isError } from '../lib/api';
import { hand, shopMark } from '../game/hud/kit';
import { postFromAccount, type PostKind } from './actions';
import { html, layerKeys } from './format';

type Props = {
  kind: PostKind;
  day: DayKey;
  title: string;
  username: string | null;
  /** The picture of the piece (data URL), still being drawn while null. */
  card: string | null;
  fit: number;
  /** Address of what was already posted from this slip. */
  done: string | null;
  onPosted(url: string): void;
  onClose(): void;
};

const HEAD: Record<PostKind, string> = {
  comment: 'Your comment',
  challenge: 'Your challenge',
  commission: 'Your piece as an order',
};

const STUB: Record<PostKind, [idle: string, busy: string]> = {
  comment: ['Post the comment', 'Posting'],
  challenge: ['Post the challenge', 'Posting'],
  commission: ['Post the order', 'Posting'],
};

export function Slip({ kind, day, title, username, card, fit, done, onPosted, onClose }: Props) {
  const [preview, setPreview] = useState<{ text: string; prompt: string } | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [message, setMessage] = useState('');
  const sub = (context as { subredditName?: string }).subredditName;
  const who = username ? `u/${username}` : 'you';

  useEffect(() => {
    if (kind !== 'comment') return;
    let alive = true;
    void api.commentPreview(day).then((r) => {
      if (!alive) return;
      if (isError(r)) {
        setState('failed');
        setMessage(r.error.message);
      } else setPreview({ text: r.text, prompt: r.prompt });
    });
    return () => {
      alive = false;
    };
  }, [kind, day]);

  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus({ preventScroll: true }), []);

  const post = async (e: React.MouseEvent) => {
    if (state === 'busy' || done || (kind === 'comment' && !preview)) return;
    setState('busy');
    setMessage('');
    const r = await postFromAccount(kind, e.nativeEvent, day, card);
    if (r === null) {
      setState('failed');
      setMessage('Nothing was posted. Allow the app to post for you to use this button.');
    } else if (!r.ok) {
      setState('failed');
      setMessage(`${r.message}`);
    } else {
      setState('idle');
      onPosted(r.url);
    }
  };

  const where =
    kind === 'comment'
      ? `Posts from your account, ${who}, as a reply under today’s pinned comment`
      : `Posts from your account, ${who}, as a new post${sub ? ` in r/${sub}` : ''}`;

  return (
    <div ref={box} tabIndex={-1} className="af-slipwrap" role="dialog" aria-modal="true" aria-labelledby="af-slip-title" onKeyDown={layerKeys(onClose)}>
      <button type="button" className="af-scrim" aria-label="Close without posting" tabIndex={-1} onClick={onClose} />
      <article className="paper sheet af-slip" style={{ ['--tilt' as string]: '-1.2deg' }}>
        <span className="tape tape--top" aria-hidden="true" />
        <div className="order__head">
          <span className="order__shop">
            <i dangerouslySetInnerHTML={html(shopMark())} />
            Glowblown hot shop
          </span>
        </div>
        <h2 id="af-slip-title" className="sheet__title">
          {HEAD[kind]}
        </h2>

        <div className="af-slip__body">
          <figure className="af-slip__card">
            {card ? <img src={card} alt={`Your ${title.toLowerCase()} on the sill, ${fit}%`} /> : <span className="af-slip__drawing" aria-hidden="true" />}
          </figure>
          <div className="af-slip__words">
            {kind === 'comment' && <p className="sheet__preview af-slip__pre">{preview ? preview.text : ' '}</p>}
            {kind === 'challenge' && (
              <>
                <p className="af-slip__ask">Can you blow a better one?</p>
                <p className="af-slip__line">
                  Your {title.toLowerCase()} at {fit}%. Whoever opens the post blows the same order and races your run.
                </p>
              </>
            )}
            {kind === 'commission' && (
              <>
                <p className="af-slip__ask">
                  {username ? `u/${username}’s order: ` : ''}blow my {title.toLowerCase()}
                </p>
                <p className="af-slip__line">Everyone can blow your piece as their order. The order played most this week becomes Sunday’s order of the day.</p>
              </>
            )}
          </div>
        </div>

        <p className="sheet__who">{where}</p>
        {message && (
          <p className="af-slip__error" role="alert">
            {message}
          </p>
        )}

        <div className="af-slip__foot">
          {done ? (
            <>
              <p className="af-slip__done">
                <i aria-hidden="true" dangerouslySetInnerHTML={html(hand.tick())} />
                Posted
              </p>
              <div className="stub-pair">
                <button type="button" className="btn btn--paper stub" onClick={() => navigateTo(done)}>
                  <span>Open it</span>
                </button>
                <button type="button" className="btn btn--paper stub" onClick={onClose}>
                  <span>Back to your piece</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn--hot stub"
                aria-busy={state === 'busy' || undefined}
                aria-disabled={(kind === 'comment' && !preview) || undefined}
                onClick={(e) => void post(e)}
              >
                <span>{state === 'busy' ? STUB[kind][1] : state === 'failed' ? 'Try again' : STUB[kind][0]}</span>
              </button>
              <button type="button" className="btn btn--paper stub" onClick={onClose}>
                <span>Not now</span>
              </button>
            </>
          )}
        </div>
      </article>
    </div>
  );
}
