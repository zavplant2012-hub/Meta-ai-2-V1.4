import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

declare global {
  interface Window {
    __META2_BOOTED__?: boolean;
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>,
  );
  window.__META2_BOOTED__ = true;
  try {
    window.sessionStorage?.removeItem('meta2_boot_recovered');
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

if (typeof window !== 'undefined') {
  let touchStartY = 0;
  let touchStartX = 0;

  const isFormControl = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return target.isContentEditable;
  };

  const getScrollableAncestor = (target: EventTarget | null): HTMLElement | null => {
    let el = target instanceof HTMLElement ? target : null;
    while (el && el !== document.body && el !== document.documentElement) {
      const style = window.getComputedStyle(el);
      const canScrollY =
        (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
        el.scrollHeight > el.clientHeight + 1;
      if (canScrollY) return el;
      el = el.parentElement;
    }
    return null;
  };

  const canScrollUpFrom = (target: EventTarget | null): boolean => {
    let el = target instanceof HTMLElement ? target : null;
    while (el && el !== document.body && el !== document.documentElement) {
      const style = window.getComputedStyle(el);
      const canScrollY =
        (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
        el.scrollHeight > el.clientHeight + 1;
      if (canScrollY && el.scrollTop > 0) return true;
      el = el.parentElement;
    }
    return false;
  };

  document.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 1) {
        touchStartY = e.touches[0].clientY;
        touchStartX = e.touches[0].clientX;
      }
    },
    { passive: true },
  );

  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length !== 1 || !e.cancelable) return;
      if (isFormControl(e.target)) return;

      const currentY = e.touches[0].clientY;
      const currentX = e.touches[0].clientX;
      const deltaY = currentY - touchStartY;
      const deltaX = Math.abs(currentX - touchStartX);

      // Ignore predominantly horizontal gestures (e.g. horizontal button strip scrolling)
      if (deltaX > Math.abs(deltaY)) return;

      const scrollEl = getScrollableAncestor(e.target);

      // If touching a non-scrollable area (header, empty screen, chrome), block vertical pull-to-refresh
      if (!scrollEl) {
        e.preventDefault();
        return;
      }

      // If dragging downward when already at the very top of every scrollable ancestor, block pull-to-refresh
      if (deltaY > 0 && !canScrollUpFrom(e.target)) {
        e.preventDefault();
      }
    },
    { passive: false },
  );
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => registration.update().catch(() => {}))
      .catch(() => {});
  });
}
