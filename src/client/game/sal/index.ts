// Sal, the fire salamander: a procedural 3D model that sits on the bench next to the glass,
// watches it, breathes fire on it when touched, and shows each technique with a gesture.
// The scene creates it and calls update() every frame; the game drives it through the Sal API.

import { SalRig } from './rig';
import type { Sal, SalContext } from './types';

export type { Sal, SalContext, SalEvent, SalGesture, SalGlass } from './types';

export function createSal(ctx: SalContext, tier: 'high' | 'medium' | 'low' = 'medium'): Sal {
  const sal = new SalRig(ctx, tier);
  // development only: lets checkpoint scripts drive Sal from the page (absent from builds)
  const env = (import.meta as unknown as { env?: { DEV?: boolean } }).env;
  if (env?.DEV) (window as unknown as { __sal?: Sal }).__sal = sal;
  return sal;
}
