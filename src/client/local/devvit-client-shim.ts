// Local development only. vite.local.config.ts aliases '@devvit/web/client' to this file, so app
// code keeps importing the real module and still runs on http://localhost without Reddit.
// Implements the subset the app uses; add a function here when the app starts using a new one.

// The post and the player come from the local dev server (src/server/local/scene.ts), which also
// seeds a few rivals and the posts the page may open. The page's query picks them:
//   ?day=YYYY-MM-DD  ?post=daily|challenge|commission|sunday  ?user=anon|<name>  ?crowd=0..4

type SceneAnswer = {
  day: string;
  kind: 'daily' | 'challenge' | 'commission';
  postId: string;
  postData: unknown;
  userId: string | null;
  username: string | null;
};

/** Synchronous on purpose: `context` is a plain object that the app reads at import time, as on Reddit. */
function loadScene(): SceneAnswer {
  const request = new XMLHttpRequest();
  request.open('GET', `/api/_local/scene${window.location.search}`, false);
  request.send();
  if (request.status !== 200) throw new Error(`Local scene failed (${request.status}). See the dev server log.`);
  return JSON.parse(request.responseText) as SceneAnswer;
}

const scene = loadScene();

export const context = {
  postId: scene.postId,
  postData: scene.postData,
  userId: scene.userId ?? undefined,
  username: scene.username ?? undefined,
  subredditName: 'glowblown_local',
  appName: 'glowblown',
};

function banner(text: string): void {
  const el = document.createElement('div');
  el.textContent = text;
  el.style.cssText =
    'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);background:#222;color:#fff;' +
    'padding:8px 14px;border-radius:8px;font:14px system-ui;z-index:9999;max-width:90vw';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2500);
}

export function showToast(toast: string | { text: string }): void {
  banner(typeof toast === 'string' ? toast : toast.text);
}

export function getWebViewMode(): 'inline' | 'expanded' {
  return window.location.pathname.includes('game') ? 'expanded' : 'inline';
}

export function requestExpandedMode(_event: MouseEvent, entry: string): void {
  const page = entry === 'default' ? 'splash.html' : `${entry}.html`;
  window.location.href = `/${page}${window.location.search}`;
}

export function exitExpandedMode(_event: MouseEvent): void {
  window.location.href = `/splash.html${window.location.search}`;
}

export function navigateTo(target: string | { url: string }): void {
  const url = typeof target === 'string' ? target : target.url;
  banner(`Would navigate to ${url}`);
}

export async function canRunAsUser(_event: Event): Promise<boolean> {
  return scene.userId !== null;
}

export async function showShareSheet(opts: { title?: string; text?: string; data?: string }): Promise<void> {
  banner(`Share sheet: ${opts.text ?? opts.title ?? ''}`);
}

export function getShareData(): string | undefined {
  return new URLSearchParams(window.location.search).get('share') ?? undefined;
}

export function showLoginPrompt(): void {
  banner('Would show the Reddit login prompt');
}
