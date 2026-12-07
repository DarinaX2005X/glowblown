// The workshop loop. The simulation advances in exact 1/60 s ticks whatever the frame rate, so
// the log the server replays is the physics the player saw; held gestures are sampled once per
// tick. Frames keep running before and after the piece (the drop idles, the glass cools, the
// camera carries it to the sill). A hidden tab stops the ticks.
//
// One Workshop lives for the whole page; start() begins a new piece on the same scene.

import { workshopAudio, type AudioFrame } from '../audio';
import { createSession, TICK_HZ, type Order, type Outcome, type Session, type SimEventType, type SimView } from '../../shared/sim';
import { applyIntents, releaseAll, techniquesOf, type Technique } from './input/controls';
import type { GestureKind } from './input/gestures';
import { Input } from './input/index';
import { markSeen, restoreSession, saveLive, seenTechniques, type LiveAttempt } from './input/persist';
import { World, type Anchor } from './input/world';
import { Coach, type FinishState, type Hint } from './hud/coach';
import { drawingSvg, glowColor, heatAmount } from './hud/kit';
import { drainEvents, orderProfile, pieceProfile, readout, type Readout } from './hud/readout';
import { setLoadStage } from './hud/loading';
import { createGovernor, initialTier, type Tier } from './quality';
import type { Scene } from './scene';

const TICK_MS = 1000 / TICK_HZ;
const MAX_TICKS_PER_FRAME = 8;
/** Ticks between saves of the attempt in progress (one second). */
const SAVE_EVERY = TICK_HZ;

export type Mode = 'apprentice' | 'order';
export type Stage = 'idle' | 'play' | 'settling' | 'done';

/** What the HUD shows. Changes a few times a second, not every frame. */
export type HudSnap = {
  stage: Stage;
  mode: Mode;
  /** The clock runs (first gesture made). */
  armed: boolean;
  seconds: number;
  fill: number;
  over: boolean;
  tempC: number;
  blowing: boolean;
  danger: boolean;
  finish: FinishState;
  hint: (Hint & { x: number; y: number; r: number }) | null;
  breathTop: number;
  sal: Anchor | null;
  techniques: Technique[];
  outcome: Outcome | null;
  desktop: boolean;
};

/**
 * The ghost highlight and the fill read `fit()`, which walks the whole profile (about a
 * millisecond on a phone). It only matters every few frames: between recomputations the same
 * object comes back, and a finished piece always gets the exact answer.
 */
const FIT_EVERY = 3;
function throttleFit(session: Session): void {
  const live = session as Session & { fit?: () => ReturnType<Session['fit']> };
  const exact = live.fit;
  if (!exact) return;
  let calls = FIT_EVERY;
  let last: ReturnType<Session['fit']> | null = null;
  live.fit = () => {
    if (last && calls++ < FIT_EVERY && !session.done()) return last;
    calls = 1;
    last = exact.call(session);
    return last;
  };
}

/** Anything stepped in lockstep with the player's session (a ghost replay). */
export type Companion = { step(): void; done(): boolean; view?(): SimView };

/** HUD elements that change every frame: written directly, never through React. */
export type FastEls = { mouth?: HTMLElement | null; gauge?: HTMLElement | null; drawing?: HTMLElement | null };

export type WorkshopEvents = {
  onSnap(s: HudSnap): void;
  /** The piece ended (Finish, burst, drop, time). Send it now; the cooling plays meanwhile. */
  onEnded(session: Session, mode: Mode): void;
  /** The cooling and the carry to the sill have played. */
  onSettled(session: Session, mode: Mode): void;
};

export class Workshop {
  private scene: Scene | null = null;
  private world: World | null = null;
  private input: Input | null = null;
  private session: Session | null = null;
  private order: Order | null = null;
  private mode: Mode = 'order';
  private stage: Stage = 'idle';
  private armed = false;
  private enabled = new Set<Technique>();
  private coach: Coach | null = null;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private stopped = false;
  private attempt = 0;
  private ended = false;
  private wallT = 0;
  private governor = createGovernor('medium');
  private snapKey = '';
  private r: Readout | null = null;
  private salPoint: string | null = null;
  private charges = '';
  private wasFlaming = false;
  private fillMark = 0;
  private heatKey = '';
  private fast: FastEls = {};
  private frameNo = 0;
  private frameCount = 0;
  private cpuMs = 0;
  private held = false;
  private lastP = '';
  private lastFill = '';
  private lastSvg = '';
  private lastMouth: HTMLElement | null = null;
  private lastGauge: HTMLElement | null = null;
  private audioFrame: AudioFrame = { ...QUIET };
  private lastDrawing: HTMLElement | null = null;
  private renderFailed = false;
  private companion: Companion | null = null;
  private desktop = false;
  private detachResize: (() => void) | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private layer: HTMLElement,
    private events: WorkshopEvents
  ) {}

  /** Loads three.js and the scene, binds the hands, starts the frame loop. */
  async init(): Promise<void> {
    setLoadStage('modules');
    const { createScene } = await import('./scene');
    setLoadStage('build');
    // let the loading screen paint the new stage before the long synchronous build
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    const scene = createScene(this.canvas, 'medium');
    const tier: Tier = initialTier(scene.gl);
    scene.setTier(tier);
    this.governor = createGovernor(tier);
    this.scene = scene;
    const world = new World(scene);
    this.world = world;
    this.desktop = matchMedia('(pointer: fine)').matches;
    const measure = () => {
      scene.resize();
      world.measure(this.canvas.clientWidth, this.canvas.clientHeight);
      this.snapKey = '';
    };
    measure();
    const onResize = () => measure();
    window.addEventListener('resize', onResize);
    this.detachResize = () => window.removeEventListener('resize', onResize);
    this.input = new Input({
      world,
      enabled: () => this.enabled,
      playing: () => this.stage === 'play',
      onStart: (k, p) => this.onGesture(k, p),
      onFireChange: (on) => this.onFire(on),
      onFinish: () => this.finish(),
      onMute: () => workshopAudio.toggleMute(),
      onRetry: () => {
        if (this.stage === 'done' && this.order) this.start(this.order, this.mode);
      },
      onFirstGesture: () => {
        workshopAudio.unlock();
        if (this.stage === 'play' && !this.armed) this.arm();
      },
      spinSpeed: () => Math.abs(this.session?.state.omega ?? 0),
    });
    this.input.attach(this.layer);
    workshopAudio.armOnGesture();
    // the poster stays up while the shaders compile in parallel; the first frames then draw
    // without stalls instead of freezing on each new program
    setLoadStage('shaders');
    await scene.ready;
    setLoadStage('ready');
    if (this.stopped) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  /** Element whose CSS variables carry per-frame values (pressure ring, fill gauge). */
  bindFast(els: FastEls): void {
    this.fast = els;
  }

  /**
   * Starts a piece. The clock starts with the first touch, for the apprentice ball too (its big
   * order sheet waits taped up until then). A restored attempt continues where the refresh cut
   * it, waiting for a touch.
   */
  start(order: Order, mode: Mode, restore?: LiveAttempt): void {
    if (!this.world || !this.input) return;
    this.attempt++;
    this.order = order;
    this.mode = mode;
    this.session = restore ? restoreSession(order, restore) : createSession(order);
    throttleFit(this.session);
    this.enabled = new Set(techniquesOf(order));
    this.coach = new Coach(seenTechniques(), this.enabled, mode === 'apprentice');
    this.stage = 'play';
    this.ended = false;
    this.armed = false;
    this.companion = null;
    this.scene?.setRival(null);
    this.acc = 0;
    this.wallT = 0;
    this.fillMark = 0;
    this.salPoint = null;
    this.charges = '';
    this.input.reset();
    this.world.reset(order);
    const sal = this.world.sal;
    sal?.react('reset');
    sal?.point(null);
    this.snapKey = '';
    // a piece finished before a refresh goes straight to cooling and is sent again
    if (this.session.done()) {
      this.armed = true;
      this.end(this.session);
    }
  }

  /** Finish: the gaffer breaks the piece off. Ignored twice, ignored before the clock runs. */
  finish(): void {
    if (this.stage !== 'play' || !this.armed || !this.session || this.ended) return;
    this.input?.requestFinish();
  }

  /**
   * A recorded attempt that plays tick for tick beside the player's (the rival in a Challenge,
   * the master's piece): sim's createGhost(). It starts with the player's clock. Cleared on start().
   */
  setCompanion(ghost: Companion | null): void {
    this.companion = ghost;
    // the rival's glass on its own pipe beside the player's; refreshed every frame in frame()
    this.scene?.setRival(ghost?.view ? ghost.view() : null);
  }

  /** Where the rival's piece is on screen (for its name tag), or null without a race. */
  rivalAnchor(): Anchor | null {
    return this.companion && this.scene ? this.scene.rivalAnchor() : null;
  }

  get current(): { session: Session | null; order: Order | null; mode: Mode; stage: Stage } {
    return { session: this.session, order: this.order, mode: this.mode, stage: this.stage };
  }

  dispose(): void {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.detachResize?.();
    this.input?.dispose();
    this.scene?.dispose();
    workshopAudio.frame({ ...QUIET });
  }

  private arm(): void {
    this.armed = true;
    this.last = performance.now();
    this.acc = 0;
  }

  /**
   * An opaque sheet covers the whole scene (the shelf, the leaderboard): no frames are drawn
   * under it, as with a hidden tab. Off: the loop picks up where it stopped.
   */
  hold(on: boolean): void {
    if (on === this.held) return;
    this.held = on;
    cancelAnimationFrame(this.raf);
    if (!on && !this.stopped && !document.hidden) this.resume();
  }

  private resume(): void {
    this.last = performance.now();
    this.acc = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  private onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(this.raf);
      if (this.session && this.stage === 'play' && this.mode === 'order') saveLive(this.session, false);
    } else if (!this.stopped && !this.held) {
      cancelAnimationFrame(this.raf);
      this.resume();
    }
  };

  private onGesture(kind: GestureKind, power: number): void {
    this.coach?.saw(kind);
    if (kind === 'spin') workshopAudio.play({ kind: 'flick', power: 0.3 + power * 0.7 });
  }

  /** Things the glass did by itself, from the sim's event queue. */
  private onSimEvent(type: SimEventType): void {
    if (type === 'fuelOut') {
      workshopAudio.play({ kind: 'fireEnd' });
    } else if (type === 'shock') {
      workshopAudio.play({ kind: 'crack', size: 0.8 });
    } else if (type === 'jacksOn') {
      workshopAudio.play({ kind: 'pinch' });
    } else if (type === 'marverOn') {
      workshopAudio.play({ kind: 'marver' });
    }
  }

  private onFire(on: boolean): void {
    const sal = this.world?.sal;
    if (sal) sal.breatheFire(on && this.stage === 'play');
    if (on) this.coach?.saw('fire');
  }

  private frame = () => {
    if (this.stopped) return;
    // one clock for everything (rAF timestamps can predate a performance.now() taken in between)
    const now = performance.now();
    const dtMs = Math.max(0, Math.min(now - this.last, 250));
    this.last = now;
    this.raf = requestAnimationFrame(this.frame);
    const change = this.governor.sample(dtMs, this.scene ? this.scene.gpuMs : -1, this.cpuMs);
    if (change && this.scene) {
      this.scene.setTier(change.tier);
      this.scene.setScale(change.scale);
    }
    const session = this.session;
    const order = this.order;
    const world = this.world;
    const input = this.input;
    if (!session || !order || !world || !input) return;

    input.frame(now);
    const sal = world.sal;
    if (this.stage === 'play') this.wallT += dtMs / 1000;
    if (this.stage === 'play' && this.armed && !session.done()) {
      this.acc += dtMs;
      let steps = 0;
      while (this.acc >= TICK_MS && steps < MAX_TICKS_PER_FRAME && !session.done()) {
        const it = input.intents();
        // Sal inhales before the flame reaches the glass: the sim heats only while it does
        const fire = sal ? sal.flaming : it.fire;
        applyIntents(session, { ...it, fire }, input.takeFlick(), this.enabled);
        session.step();
        if (this.companion && !this.companion.done()) this.companion.step();
        this.acc -= TICK_MS;
        steps++;
        if (this.mode === 'order' && session.state.tick % SAVE_EVERY === 0) saveLive(session, false);
      }
      if (steps === MAX_TICKS_PER_FRAME) this.acc = 0; // slow device: slow motion, never a skipped tick
      if (session.done()) this.end(session);
    }
    // the view is a copy: the scene gets the rival's latest tick before it draws
    if (this.companion?.view && this.scene) this.scene.setRival(this.companion.view());

    const r = readout(order, session);
    this.r = r;
    for (const e of drainEvents(session)) this.onSimEvent(e.type);
    const firing = sal ? sal.flaming : input.intents().fire;
    try {
      world.render(session, this.stage === 'play' ? (this.armed ? 'play' : 'idle') : this.stage === 'settling' ? 'cooling' : 'done', firing);
    } catch (e) {
      // a drawing error must not take the hands, the clock or the attempt with it
      if (!this.renderFailed) console.error('[workshop] render failed', e);
      this.renderFailed = true;
    }

    const it = input.intents();
    const coach = this.coach?.frame(dtMs / 1000, { armed: this.armed, t: this.wallT, blowing: it.blow, r });
    if (coach && this.stage === 'play') {
      for (const t of coach.learned) markSeen(t);
      if (sal) {
        const want = coach.salPoint ?? null;
        if (want !== this.salPoint) {
          this.salPoint = want;
          sal.point(want);
        }
        for (const e of coach.sal) {
          if (e === 'puff') sal.puff();
          else sal.react(e);
        }
      }
      for (const e of coach.sal) {
        if (e === 'strain') workshopAudio.sal('worried', 0.8);
        else if (e === 'perfect') workshopAudio.sal('delighted', 0.6);
        else if (e === 'spin') workshopAudio.sal('ack', 0.5);
      }
    }
    if (sal) {
      const key = `${r.charges.left}/${r.charges.total}`;
      if (key !== this.charges) {
        this.charges = key;
        sal.setCharges(r.charges.left, r.charges.total);
      }
    }
    if (firing !== this.wasFlaming) {
      this.wasFlaming = firing;
      workshopAudio.play(firing ? { kind: 'ignite' } : { kind: 'fireEnd' });
    }
    // the ghost lights up in steps as the glass reaches it
    const mark = Math.floor(r.fill * 4);
    if (this.stage === 'play' && mark > this.fillMark && mark <= 4) {
      this.fillMark = mark;
      workshopAudio.play({ kind: 'targetLit', fill: r.fill });
    }

    const playing = this.stage === 'play' && this.armed;
    // one frame object for the whole session: nothing is allocated here
    const f = this.audioFrame;
    f.playing = this.stage === 'play';
    f.heat = heatAmount(r.maxC);
    f.blow = playing && it.blow ? Math.max(0.3, r.pressure) : 0;
    f.growth = Math.min(1, r.fill);
    f.strain = playing ? r.danger : 0;
    f.spin = playing ? r.spin : 0;
    f.salFire = sal ? sal.fireLevel : firing ? 1 : 0;
    f.pinch = playing && it.jacksMm >= 0 ? 1 : 0;
    f.marver = playing && it.marver ? 1 : 0;
    workshopAudio.frame(f);

    this.paintFast(r, it.blow);
    // the HUD snapshot changes a few times a second: building and comparing it every other
    // frame is plenty (a forced refresh, snapKey '', goes out at once)
    if (this.snapKey === '' || (++this.frameCount & 1) === 0) this.publish(r, coach?.finish ?? 'hidden', coach?.hint ?? null, it.blow);
    // script time of this frame, for the governor's next sample
    this.cpuMs = performance.now() - now;
  };

  /** Per-frame values go straight into CSS variables; React only sees discrete changes. */
  private paintFast(r: Readout, blowing: boolean): void {
    // every write of a style or of markup costs a style pass for the page: write only changes
    const el = this.fast;
    const p = (blowing ? Math.max(0.12, r.pressure) : r.pressure).toFixed(3);
    if (el.mouth && (p !== this.lastP || el.mouth !== this.lastMouth)) {
      this.lastP = p;
      this.lastMouth = el.mouth;
      el.mouth.style.setProperty('--p', p);
    }
    const fill = Math.min(1.1, r.fill).toFixed(3);
    if (el.gauge && (fill !== this.lastFill || el.gauge !== this.lastGauge)) {
      this.lastFill = fill;
      this.lastGauge = el.gauge;
      el.gauge.style.setProperty('--fill', fill);
    }
    if (el.drawing && this.session && this.order && this.frameNo++ % 12 === 0) {
      const svg = drawingSvg({
        order: orderProfile(this.order),
        yours: pieceProfile(this.session),
        width: 34,
        height: 46,
        pad: 3,
        className: 'ticket__drawing',
      });
      if (svg !== this.lastSvg || el.drawing !== this.lastDrawing) {
        this.lastSvg = svg;
        this.lastDrawing = el.drawing;
        el.drawing.innerHTML = svg;
      }
    }
    const heat = heatAmount(r.maxC);
    const key = heat.toFixed(2);
    if (key !== this.heatKey) {
      this.heatKey = key;
      const root = document.documentElement.style;
      root.setProperty('--heat', key);
      root.setProperty('--heat-color', glowColor(r.maxC) ?? '#2b0703');
    }
  }

  private publish(r: Readout, finish: FinishState, hint: Hint | null, blowing: boolean): void {
    const world = this.world;
    const session = this.session;
    if (!world || !session) return;
    let hintAt: HudSnap['hint'] = null;
    if (hint && this.stage === 'play') {
      const a = world.anchor(hintAnchor(hint.kind));
      if (a) hintAt = { ...hint, x: Math.round(a.x / 4) * 4, y: Math.round(a.y / 4) * 4, r: Math.round(a.r / 4) * 4 };
    }
    const salA = world.anchor('sal');
    const snap: HudSnap = {
      stage: this.stage,
      mode: this.mode,
      armed: this.armed,
      seconds: Math.floor(session.state.tick / TICK_HZ),
      // coarse on purpose: the gauge follows the fill through a CSS variable every frame, and each
      // new snapshot is a React render of the whole HUD (2 % steps were 10 renders a second)
      fill: Math.round(Math.min(1.2, r.fill) * 10) / 10,
      over: r.over,
      // the heat word follows how hot the glass looks (a thin bubble darkens before the gather)
      tempC: Math.round(r.glowC / 10) * 10,
      blowing,
      danger: r.danger > 0.6,
      finish: this.stage === 'play' ? finish : 'hidden',
      hint: hintAt,
      breathTop: world.breathTop,
      sal: salA ? { x: Math.round(salA.x), y: Math.round(salA.y), r: Math.round(salA.r) } : null,
      techniques: [...this.enabled],
      outcome: session.state.outcome,
      desktop: this.desktop,
    };
    const key = JSON.stringify(snap);
    if (key === this.snapKey) return;
    this.snapKey = key;
    this.events.onSnap(snap);
  }

  private end(session: Session): void {
    if (this.ended) return;
    this.ended = true;
    const id = this.attempt;
    this.input?.reset();
    releaseAll(session);
    const world = this.world;
    const sal = world?.sal;
    sal?.breatheFire(false);
    sal?.point(null);
    this.salPoint = null;
    this.stage = 'settling';
    const outcome = session.state.outcome;
    if (this.mode === 'order') saveLive(session, true);
    if (outcome === 'burst') workshopAudio.play({ kind: 'burst', size: Math.min(1, this.r?.fill ?? 0.6) });
    else if (outcome === 'dropped') workshopAudio.play({ kind: 'drop' });
    else {
      workshopAudio.play({ kind: 'done' });
      workshopAudio.play({ kind: 'quench', size: Math.min(1, this.r?.fill ?? 0.6) });
    }
    this.events.onEnded(session, this.mode);
    void (async () => {
      if (!world) return;
      await world.settled();
      if (id !== this.attempt) return;
      const res = session.result();
      if (sal) sal.react(salOutcome(res.outcome, res.matchPm));
      if (res.outcome === 'intact') workshopAudio.play({ kind: 'ring', quality: res.matchPm / 1000 });
      else if (res.outcome === 'cracked') workshopAudio.play({ kind: 'crack', size: 0.6 });
      else if (res.outcome === 'shattered') workshopAudio.play({ kind: 'shatter' });
      workshopAudio.sal(res.outcome === 'intact' ? 'delighted' : 'sad', 0.7);
      await world.toSill();
      if (id !== this.attempt) return;
      if (res.outcome === 'intact' || res.outcome === 'cracked') workshopAudio.play({ kind: 'place' });
      this.stage = 'done';
      this.snapKey = '';
      this.events.onSettled(session, this.mode);
    })();
  }
}

const QUIET: AudioFrame = { playing: false, heat: 0, blow: 0, growth: 0, strain: 0, spin: 0, salFire: 0, pinch: 0, marver: 0 };

function hintAnchor(kind: Hint['kind']): 'glass' | 'sal' | 'marver' | 'tip' {
  if (kind === 'fire') return 'sal';
  if (kind === 'marver') return 'marver';
  if (kind === 'jacks') return 'tip';
  return 'glass';
}

function salOutcome(o: Outcome, matchPm: number) {
  if (o === 'intact') return matchPm >= 900 ? ('perfect' as const) : ('intact' as const);
  if (o === 'cracked') return 'cracked' as const;
  if (o === 'shattered') return 'shattered' as const;
  if (o === 'burst') return 'burst' as const;
  if (o === 'dropped') return 'dropped' as const;
  return 'reset' as const;
}
