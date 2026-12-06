import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, RotateCcw, X } from 'lucide-react';

type ImageLightboxProps = {
  src: string;
  alt: string;
  onClose: () => void;
};

function distance(a: React.Touch, b: React.Touch) {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

export default function ImageLightbox({ src, alt, onClose }: ImageLightboxProps) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef({ x: 0, y: 0, offsetX: 0, offsetY: 0 });
  const pinchStart = useRef<{ distance: number; scale: number } | null>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
      if (event.key === '+' || event.key === '=') setScale(value => Math.min(5, value + 0.25));
      if (event.key === '-') setScale(value => Math.max(1, value - 0.25));
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  function zoom(next: number) {
    setScale(Math.max(1, Math.min(5, next)));
    if (next <= 1) setOffset({ x: 0, y: 0 });
  }

  function onWheel(event: React.WheelEvent<HTMLDivElement>) {
    event.preventDefault();
    zoom(scale + (event.deltaY < 0 ? 0.2 : -0.2));
  }

  function onTouchStart(event: React.TouchEvent<HTMLDivElement>) {
    if (event.touches.length === 2) {
      pinchStart.current = { distance: distance(event.touches[0], event.touches[1]), scale };
    }
  }

  function onTouchMove(event: React.TouchEvent<HTMLDivElement>) {
    if (event.touches.length === 2 && pinchStart.current) {
      event.preventDefault();
      const ratio = distance(event.touches[0], event.touches[1]) / pinchStart.current.distance;
      zoom(pinchStart.current.scale * ratio);
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="نمایش بزرگ تصویر"
      className="fixed inset-0 z-[100] flex flex-col bg-black/95 p-3"
      onClick={onClose}
      onWheel={onWheel}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
    >
      <div className="flex items-center justify-between gap-2 text-white" onClick={event => event.stopPropagation()}>
        <p className="min-w-0 truncate text-sm">{alt}</p>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" className="rounded-lg p-2 hover:bg-white/15" title="کوچک‌نمایی" aria-label="کوچک‌نمایی" onClick={() => zoom(scale - 0.25)}><Minus size={19} /></button>
          <span className="min-w-12 text-center text-xs tabular-nums">{Math.round(scale * 100)}٪</span>
          <button type="button" className="rounded-lg p-2 hover:bg-white/15" title="بزرگ‌نمایی" aria-label="بزرگ‌نمایی" onClick={() => zoom(scale + 0.25)}><Plus size={19} /></button>
          <button type="button" className="rounded-lg p-2 hover:bg-white/15" title="اندازه اصلی" aria-label="بازنشانی بزرگ‌نمایی" onClick={() => { setScale(1); setOffset({ x: 0, y: 0 }); }}><RotateCcw size={18} /></button>
          <button type="button" className="rounded-lg p-2 hover:bg-white/15" title="بستن" aria-label="بستن تصویر" onClick={onClose}><X size={21} /></button>
        </div>
      </div>
      <div
        className={`flex min-h-0 flex-1 items-center justify-center overflow-hidden ${scale > 1 ? 'cursor-grab' : 'cursor-zoom-in'} ${dragging ? 'cursor-grabbing' : ''}`}
        onClick={event => event.stopPropagation()}
        onPointerDown={event => {
          if (scale <= 1) return;
          setDragging(true);
          dragOrigin.current = { x: event.clientX, y: event.clientY, offsetX: offset.x, offsetY: offset.y };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
          if (!dragging) return;
          setOffset({ x: dragOrigin.current.offsetX + event.clientX - dragOrigin.current.x, y: dragOrigin.current.offsetY + event.clientY - dragOrigin.current.y });
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onDoubleClick={() => zoom(scale === 1 ? 2 : 1)}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          className="max-h-full max-w-full select-none object-contain"
          style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`, transformOrigin: 'center', transition: dragging ? 'none' : 'transform 100ms ease-out', touchAction: 'none' }}
        />
      </div>
      <p className="pb-1 pt-2 text-center text-xs text-white/70">چرخ ماوس یا دکمه‌ها برای زوم · دو بار لمس/کلیک برای بزرگ‌نمایی · کشیدن تصویر برای جابه‌جایی</p>
    </div>,
    document.body,
  );
}
