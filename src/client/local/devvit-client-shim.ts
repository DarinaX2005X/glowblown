// Local development only. vite.local.config.ts aliases '@devvit/web/client' to this file, so app
// code keeps importing the real module and still runs on http://localhost without Reddit.
// Implements the subset the app uses; add a function here when the app starts using a new one.

import { localScene } from '../../shared/localScene';

const scene = localScene(window.location.search);

export const context = {
  postId: scene.postId,
  postData: scene.postData,
  userId: scene.userId ?? undefined,
  username: scene.username ?? undefined,
  subredditName: 'gaffer_local',
  appName: 'gaffer',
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
