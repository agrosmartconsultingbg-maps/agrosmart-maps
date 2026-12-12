"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";

export function MobileSheet({ open, onOpen, onClose, onClear, title, children }: {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onClear?: () => void;
  title: ReactNode;
  children: ReactNode;
}) {
  const startY = useRef(0);
  const moved = useRef(0);
  const dragging = useRef(false);
  const body = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const [keyboard, setKeyboard] = useState(0);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const sync = () => {
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      setKeyboard(inset);
    };
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function onFocus(event: FocusEvent) {
      const target = event.target;
      if (!(target instanceof HTMLElement) || !body.current?.contains(target)) return;
      window.setTimeout(() => target.scrollIntoView({ block: "center", behavior: "smooth" }), 80);
    }
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, [open]);

  function finish() {
    if (!dragging.current) return;
    dragging.current = false;
    const dy = moved.current;
    setOffset(0);
    if (Math.abs(dy) < 12) {
      if (open) onClose();
      else onOpen();
      return;
    }
    if (dy < -36) onOpen();
    else if (dy > 36) onClose();
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    dragging.current = true;
    startY.current = event.clientY;
    moved.current = 0;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!dragging.current) return;
    const dy = event.clientY - startY.current;
    moved.current = dy;
    if (!open && dy > 0) { setOffset(0); return; }
    if (open && dy < 0) { setOffset(0); return; }
    setOffset(dy);
  }

  return (
    <div
      className={`safe-bottom absolute inset-x-0 z-[550] flex flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl ${open ? "h-[88%]" : "h-28"}`}
      style={{
        bottom: keyboard,
        transform: offset ? `translateY(${offset}px)` : undefined,
        transition: offset ? "none" : "transform 0.18s ease",
      }}
    >
      <div
        className="flex w-full shrink-0 touch-none cursor-grab items-center gap-2 px-3 py-2 active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finish}
        onPointerCancel={finish}
      >
        <div className="min-w-0 flex-1 text-center">
          <span className="mx-auto block h-1.5 w-12 rounded-full bg-black/25" />
          <span className="mt-1 block truncate text-sm">{title}</span>
        </div>
        {onClear ? <button className="shrink-0 rounded border border-black/10 px-2 py-1 text-xs" type="button" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onClear(); }}>Махни</button> : null}
      </div>
      {open ? <div ref={body} className="min-h-0 flex-1 overflow-auto">{children}</div> : null}
    </div>
  );
}
