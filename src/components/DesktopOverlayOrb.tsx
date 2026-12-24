import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

export const DesktopOverlayOrb: React.FC = () => {
  const dragRef = useRef<{ active: boolean; moved: boolean; lastX: number; lastY: number }>({
    active: false,
    moved: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    const prevHtmlBg = document.documentElement.style.background;
    const prevBodyBg = document.body.style.background;
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    document.body.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.background = prevHtmlBg;
      document.body.style.background = prevBodyBg;
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if ((e.target as HTMLElement).closest('[data-close-overlay]')) return;
    dragRef.current = {
      active: true,
      moved: false,
      lastX: e.screenX,
      lastY: e.screenY,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.screenX - dragRef.current.lastX;
    const dy = e.screenY - dragRef.current.lastY;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      dragRef.current.moved = true;
      dragRef.current.lastX = e.screenX;
      dragRef.current.lastY = e.screenY;
      window.zaraDesktop?.moveOverDisplayBy(dx, dy);
    }
  };

  const handlePointerUp = () => {
    const wasDrag = dragRef.current.moved;
    dragRef.current.active = false;
    dragRef.current.moved = false;
    if (!wasDrag) {
      window.zaraDesktop?.openMainWindow();
    }
  };

  return (
    <div className="w-screen h-screen flex items-center justify-center bg-transparent select-none overflow-hidden group">
      <div className="relative">
        <button
          type="button"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          title="Zara Over-Display — Drag anywhere on screen · Click to open Zara OS"
          className="relative w-16 h-16 rounded-full cursor-grab active:cursor-grabbing flex items-center justify-center border-2 border-sky-400/80 bg-[#050811]/90 shadow-[0_0_24px_rgba(14,165,233,0.6)] hover:scale-105 transition-transform"
        >
          <span className="absolute inset-0 rounded-full border border-sky-300/40 animate-ping" />
          <img
            src="/pwa-512x512.png"
            alt="Zara"
            draggable={false}
            className="w-12 h-12 rounded-full object-cover pointer-events-none"
          />
          <span className="sr-only">Open Zara OS</span>
        </button>
        <button
          type="button"
          data-close-overlay="true"
          onClick={() => {
            void window.zaraDesktop?.setOverDisplayVisible(false);
          }}
          title="Hide desktop Over-Display"
          className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-slate-900/95 border border-white/25 text-slate-200 hover:text-rose-400 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};
