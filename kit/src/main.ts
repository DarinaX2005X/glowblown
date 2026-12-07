import './tokens.css';
import './base.css';
import './components.css';
import './scene.css';
import './workshop.css';
import './surfaces.css';

const page = document.body.dataset.page ?? 'index';

const loaders: Record<string, () => Promise<{ render: (root: HTMLElement) => void }>> = {
  index: () => import('./pages/kit'),
  inline: () => import('./pages/inline'),
  start: () => import('./pages/start'),
  hud: () => import('./pages/hud'),
  result: () => import('./pages/result'),
  challenge: () => import('./pages/challenge'),
  shelf: () => import('./pages/shelf'),
  leaderboard: () => import('./pages/leaderboard'),
};

loaders[page]().then((m) => {
  const root = document.getElementById('app')!;
  m.render(root);
  wireParallax();
  wireTabs();
});

/** Planes drift apart with the pointer, far least, near most. Fine pointers only. */
function wireParallax() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const planes = Array.from(document.querySelectorAll<HTMLElement>('.scene-plane'));
  if (!planes.length) return;
  let raf = 0;
  window.addEventListener('pointermove', (e) => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const nx = e.clientX / innerWidth - 0.5, ny = e.clientY / innerHeight - 0.5;
      for (const p of planes) {
        const d = Number(p.dataset.depth ?? 0.3);
        p.style.transform = `translate3d(${(-nx * 14 * d).toFixed(2)}px, ${(-ny * 8 * d).toFixed(2)}px, 0)`;
      }
    });
  }, { passive: true });
}

/** Tabs slide their thumb under stable labels. */
function wireTabs() {
  document.querySelectorAll<HTMLElement>('.tabs').forEach((t) => {
    const thumb = t.querySelector<HTMLElement>('.tabs__thumb');
    t.querySelectorAll<HTMLButtonElement>('.tab').forEach((b, i) => b.addEventListener('click', () => {
      t.querySelectorAll('.tab').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      if (thumb) thumb.style.transform = `translateX(${i * 100}%)`;
    }));
  });
}
