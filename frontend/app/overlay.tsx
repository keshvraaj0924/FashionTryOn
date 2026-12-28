import { cutout } from "./cutout";
import { useEffect, useRef } from "react";
// Remove connected white background only. The fixture remains a flat sticker.
export function Overlay({ src }: { src: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const c = ref.current;
      if (!c) return;
      cutout(c, img);
    };
    img.src = src;
    return () => {
      img.onload = null;
    };
  }, [src]);
  return (
    <canvas
      ref={ref}
      className="overlay"
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        const c = e.currentTarget;
        if (!c.hasPointerCapture(e.pointerId)) return;
        const r = c.parentElement!.getBoundingClientRect();
        c.style.left =
          Math.max(0, Math.min(r.width, e.clientX - r.left)) + "px";
        c.style.top = Math.max(0, Math.min(r.height, e.clientY - r.top)) + "px";
      }}
    />
  );
}
