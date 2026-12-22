'use client';

import { useEffect } from 'react';

/**
 * One delegated pointer listener for every spotlight card. It only updates the
 * card-local CSS variables; the ring itself is rendered by SpotlightRing.
 */
export function SpotlightTracker() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(hover: none)').matches) return;

    let frame = 0;
    let last: PointerEvent | null = null;
    let active: HTMLElement | null = null;

    const activate = (next: HTMLElement | null) => {
      if (active === next) return;
      active?.removeAttribute('data-spotlight-active');
      active = next;
      if (active) active.setAttribute('data-spotlight-active', '');
    };

    const apply = () => {
      frame = 0;
      const event = last;
      last = null;
      if (!event) return;
      if (document.documentElement.dataset.lowPower === 'true') {
        activate(null);
        return;
      }
      if (!(event.target instanceof Element)) {
        activate(null);
        return;
      }

      const card = event.target.closest<HTMLElement>('[data-spotlight]');
      activate(card);
      if (!card) return;
      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      card.style.setProperty('--spot-x', `${event.clientX - rect.left}px`);
      card.style.setProperty('--spot-y', `${event.clientY - rect.top}px`);
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      last = event;
      if (!frame) frame = window.requestAnimationFrame(apply);
    };

    const clearActive = () => activate(null);

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });
    window.addEventListener('blur', clearActive);
    document.documentElement.addEventListener('pointerleave', clearActive);
    return () => {
      activate(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onMove);
      window.removeEventListener('blur', clearActive);
      document.documentElement.removeEventListener('pointerleave', clearActive);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}

/** A masked border ring whose highlight follows the pointer variables. */
export function SpotlightRing() {
  return <span aria-hidden className="spotlight-ring" />;
}
