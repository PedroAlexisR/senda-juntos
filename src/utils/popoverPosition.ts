import type { CSSProperties } from 'react';

interface PopoverPositionOptions {
  preferredWidth: number;
  preferredMaxHeight: number;
  align?: 'left' | 'right';
  offset?: number;
  margin?: number;
}

export function getViewportClampedPopoverStyle(
  triggerEl: HTMLElement | null,
  options: PopoverPositionOptions
): CSSProperties {
  const {
    preferredWidth,
    preferredMaxHeight,
    align = 'right',
    offset = 6,
    margin = 12,
  } = options;

  if (!triggerEl || typeof window === 'undefined') {
    return {
      position: 'fixed',
      top: 64,
      right: margin,
      width: preferredWidth,
      maxWidth: `calc(100vw - ${margin * 2}px)`,
      maxHeight: preferredMaxHeight,
    };
  }

  const rect = triggerEl.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const width = Math.min(preferredWidth, vw - margin * 2);
  const rawLeft = align === 'right' ? rect.right - width : rect.left;
  const left = Math.max(margin, Math.min(rawLeft, vw - width - margin));

  const spaceBelow = vh - rect.bottom - offset - margin;
  const spaceAbove = rect.top - offset - margin;

  if (spaceBelow >= Math.min(preferredMaxHeight, 220) || spaceBelow >= spaceAbove) {
    const top = Math.max(margin, rect.bottom + offset);
    const maxHeight = Math.max(140, Math.min(preferredMaxHeight, vh - top - margin));
    return {
      position: 'fixed',
      top,
      left,
      width,
      maxHeight,
    };
  }

  const bottom = Math.max(margin, vh - rect.top + offset);
  const maxHeight = Math.max(140, Math.min(preferredMaxHeight, rect.top - offset - margin));
  return {
    position: 'fixed',
    bottom,
    left,
    width,
    maxHeight,
  };
}
