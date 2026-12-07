// Signs of the day's techniques on the work order: the kit's family (kit/src/ui/icons.ts).

import { technique, TECHNIQUE_NAME as NAMES } from '@kit/ui/icons';
import type { Technique } from '../input/controls';

export function markSvg(t: Technique): string {
  return technique[t]();
}

export const TECHNIQUE_NAME: Record<Technique, string> = NAMES;
