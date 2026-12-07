// Start of the expanded game: the workshop itself, before the first touch. Today's order is taped
// up large in the quiet part of the frame; the first swipe across the glass starts the clock and the
// order flies up to its pin. Same as hud.html?s=intro.

import { render as workshop } from './hud';

export function render(root: HTMLElement) {
  workshop(root, 'intro');
}
