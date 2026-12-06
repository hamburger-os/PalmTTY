import { useEffect, useRef } from "react";
import { useTheme } from "./theme.js";

/**
 * The single ambient backdrop.
 *
 * Liquid glass needs pixels behind it to bend: this canvas is rasterized once
 * per appearance/size change (never per frame) and marked as the glisse
 * backdrop, so the material refracts a real image instead of an empty box.
 * Its colours are read from the theme layer's `--backdrop-*` tokens, so the
 * ambient field has one owner and no palette of its own.
 */

type Blob = {
  x: number;
  y: number;
  radius: number;
  color: string;
};

type Backdrop = {
  base: string;
  blobs: Blob[];
};

function readToken(styles: CSSStyleDeclaration, name: string, fallback: string): string {
  return styles.getPropertyValue(name).trim() || fallback;
}

/**
 * Re-emit a colour with a different alpha.
 *
 * Canvas interpolates gradient stops in non-premultiplied RGBA, so fading to
 * the keyword `transparent` would darken through grey. The far stop must keep
 * the same channels at alpha 0.
 */
function withAlpha(color: string, alpha: number): string {
  const match = color.match(
    /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+[\d.]+)?\s*\)$/u
  );
  if (!match) return color;
  return `rgba(${match[1]}, ${match[2]}, ${match[3]}, ${alpha})`;
}

function readNumberToken(styles: CSSStyleDeclaration, name: string, fallback: number): number {
  const value = Number.parseFloat(styles.getPropertyValue(name));
  return Number.isFinite(value) ? value : fallback;
}

function currentBackdrop(): Backdrop {
  const styles = getComputedStyle(document.documentElement);
  const blobs: Blob[] = [];
  for (let index = 1; index <= 6; index += 1) {
    const color = readToken(styles, `--backdrop-blob-${index}-color`, "");
    if (!color) continue;
    blobs.push({
      x: readNumberToken(styles, `--backdrop-blob-${index}-x`, 0.5),
      y: readNumberToken(styles, `--backdrop-blob-${index}-y`, 0.5),
      radius: readNumberToken(styles, `--backdrop-blob-${index}-radius`, 0.8),
      color
    });
  }
  return {
    base: readToken(styles, "--backdrop-base", "transparent"),
    blobs
  };
}

function paint(canvas: HTMLCanvasElement): void {
  const context = canvas.getContext("2d");
  if (!context) return;

  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  context.setTransform(scale, 0, 0, scale, 0, 0);

  const backdrop = currentBackdrop();
  context.fillStyle = backdrop.base;
  context.fillRect(0, 0, width, height);

  const diagonal = Math.hypot(width, height);
  for (const blob of backdrop.blobs) {
    const radius = diagonal * blob.radius;
    const gradient = context.createRadialGradient(
      width * blob.x,
      height * blob.y,
      0,
      width * blob.x,
      height * blob.y,
      radius
    );
    gradient.addColorStop(0, blob.color);
    gradient.addColorStop(1, withAlpha(blob.color, 0));
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
  }
}

export function AmbientBackdrop() {
  const { resolvedAppearance } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => paint(canvas));
    };

    schedule();
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
    };
  }, [resolvedAppearance]);

  return (
    <canvas
      ref={canvasRef}
      className="ambient-backdrop"
      data-glisse-backdrop=""
      aria-hidden="true"
    />
  );
}
