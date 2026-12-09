import { useEffect, useRef } from 'react';

export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function getFocusableElements(container) {
  if (!container || typeof container.querySelectorAll !== 'function') return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true'
  );
}

export function computeNextFocusWrapIndex({ count, activeIndex, shiftKey }) {
  if (!Number.isInteger(count) || count <= 0) return -1;
  if (shiftKey) {
    return activeIndex <= 0 ? count - 1 : -1;
  }
  return activeIndex === -1 || activeIndex >= count - 1 ? 0 : -1;
}

export function useDialogAccessibility({ isOpen, dialogRef, initialFocusRef, onClose }) {
  const previousFocusRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;

    previousFocusRef.current = typeof document !== 'undefined' ? document.activeElement : null;
    if (initialFocusRef?.current) {
      initialFocusRef.current.focus();
    } else {
      const first = getFocusableElements(dialogRef?.current)[0];
      first?.focus();
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== 'Tab') return;
      const focusables = getFocusableElements(dialogRef?.current);
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }

      const activeIndex = focusables.indexOf(document.activeElement);
      const wrapIndex = computeNextFocusWrapIndex({
        count: focusables.length,
        activeIndex,
        shiftKey: event.shiftKey,
      });
      if (wrapIndex >= 0) {
        event.preventDefault();
        focusables[wrapIndex]?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === 'function' && prev.isConnected !== false) {
        prev.focus();
      }
      previousFocusRef.current = null;
    };
  }, [isOpen, dialogRef, initialFocusRef, onClose]);
}
