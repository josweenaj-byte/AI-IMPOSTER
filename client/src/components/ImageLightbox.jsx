import React, { useEffect } from 'react';

export function ImageLightbox({ open, src, caption, onClose }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !src) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Enlarged artwork view"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-ink/85 backdrop-blur-sm flex flex-col items-center justify-center p-gutter-lg gap-gutter-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-w-[92vw] max-h-[80vh] rounded-lg border-2 border-light-surface-bright bg-light-surface-bright p-gutter-xs arcade-shadow flex flex-col items-center gap-gutter-xs"
      >
        <img
          src={src}
          alt={caption || 'Enlarged artwork'}
          className="max-w-full max-h-[70vh] rounded-sm object-contain"
        />
        <span className="font-mono text-label-sm text-light-on-surface">
          {caption || 'MYSTERY ARTWORK'}
        </span>
      </div>
      <span className="font-mono text-label-sm px-gutter-md py-gutter-xs bg-light-surface-bright text-light-on-surface border-2 border-ink rounded-full arcade-shadow-sm cursor-pointer">
        TAP OUTSIDE TO RETURN
      </span>
    </div>
  );
}
