// Development only: mounts the race over a running workshop page from a test script, before the
// workshop page mounts it itself (window.wk is the loop handle the page exposes on localhost).
//   const m = await import('/result/race.dev.tsx'); await m.mountRace();

import { createRoot } from 'react-dom/client';
import type { InitResponse } from '../../shared/api';
import { Race, type RaceWorkshop } from './Race';

export async function mountRace(): Promise<void> {
  const wk = (window as unknown as { wk?: RaceWorkshop }).wk ?? null;
  const init = (await (await fetch('/api/init')).json()) as InitResponse;
  const host = document.createElement('div');
  document.querySelector('.wk')?.appendChild(host);
  createRoot(host).render(<Race workshop={wk} init={init} />);
}
