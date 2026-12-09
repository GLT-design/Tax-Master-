import React from 'react';

const prefersReducedMotion = (): boolean => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
};

export function handleAuraMove(
  e: React.PointerEvent<HTMLElement> | React.MouseEvent<HTMLElement>,
  maxTilt = 3.2,
  liftPx = -2.5,
  scale = 1.004
): void {
  if (prefersReducedMotion()) return;
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  el.style.setProperty('--mx', `${x.toFixed(1)}px`);
  el.style.setProperty('--my', `${y.toFixed(1)}px`);

  if (el.closest('.suite-workspace')) {
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--ty', '0px');
    el.style.setProperty('--sc', '1');
    return;
  }

  const px = Math.max(-0.5, Math.min(0.5, x / rect.width - 0.5));
  const py = Math.max(-0.5, Math.min(0.5, y / rect.height - 0.5));
  const rx = (-py * maxTilt * 2).toFixed(2);
  const ry = (px * maxTilt * 2).toFixed(2);
  el.style.setProperty('--rx', `${rx}deg`);
  el.style.setProperty('--ry', `${ry}deg`);
  el.style.setProperty('--ty', `${liftPx}px`);
  el.style.setProperty('--sc', `${scale}`);
}

export function handleAuraLeave(
  e: React.PointerEvent<HTMLElement> | React.MouseEvent<HTMLElement>
): void {
  const el = e.currentTarget;
  el.style.setProperty('--mx', '50%');
  el.style.setProperty('--my', '50%');
  el.style.setProperty('--rx', '0deg');
  el.style.setProperty('--ry', '0deg');
  el.style.setProperty('--ty', '0px');
  el.style.setProperty('--sc', '1');
}

export function getAuraCardProps(maxTilt = 3.2, liftPx = -2.5, scale = 1.004) {
  return {
    onMouseMove: (e: React.MouseEvent<HTMLElement>) => handleAuraMove(e, maxTilt, liftPx, scale),
    onMouseLeave: (e: React.MouseEvent<HTMLElement>) => handleAuraLeave(e),
  };
}
