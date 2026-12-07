// For the HUD's mute button: `const [muted, toggle] = useMuted();`

import { useSyncExternalStore } from 'react';
import { workshopAudio } from './index';

export function useMuted(): [muted: boolean, toggle: () => void] {
  const muted = useSyncExternalStore(
    workshopAudio.subscribeMuted,
    () => workshopAudio.muted,
    () => false,
  );
  return [muted, () => void workshopAudio.toggleMute()];
}
