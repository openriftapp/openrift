import type { ImageQuad, ImageRotation } from "@openrift/shared/contracts/admin/card-images";
import type { Point } from "@openrift/shared/scan/types";
import type { PointerEvent as ReactPointerEvent } from "react";
import { useEffect, useRef, useState } from "react";

import { StraightenLoupe } from "@/components/straighten-loupe";
import { ImgWithFallback } from "@/components/ui/img-with-fallback";
import { pointerToImagePoint, QUAD_CORNERS, useQuadHandles } from "@/hooks/use-quad-handles";
import type { PreviewSource } from "@/lib/straighten-preview";
import { drawStraightenedPreview, readPreviewSource } from "@/lib/straighten-preview";
import { imageToDisplayScale } from "@/lib/straighten-quad";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

const HANDLE_RADIUS = 11;
const HANDLE_HIT_RADIUS = 24;
const STROKE_WIDTH = 2;

/**
 * Drag four corners onto a card in a photo, beside a live preview of the stored result.
 * `previewQuad` defaults to the corners; null previews the whole photo uncropped.
 */
export function StraightenEditor({
  url,
  width,
  height,
  corners,
  onCornersChange,
  previewQuad = corners,
  rotation = 0,
}: {
  url: string;
  width: number;
  height: number;
  corners: ImageQuad;
  onCornersChange: (next: ImageQuad) => void;
  previewQuad?: ImageQuad | null;
  rotation?: ImageRotation;
}) {
  const [displayWidth, setDisplayWidth] = useState(0);
  const [pointer, setPointer] = useState<Point | null>(null);
  const [previewSource, setPreviewSource] = useState<PreviewSource | null>(null);
  const [previewUnreadable, setPreviewUnreadable] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);

  function readPreview(image: HTMLImageElement) {
    const source = readPreviewSource(image);
    setPreviewSource(source);
    setPreviewUnreadable(source === null);
  }

  useEffect(() => {
    const image = imageRef.current;
    if (image === null) {
      return;
    }
    const observer = new ResizeObserver(() => setDisplayWidth(image.getBoundingClientRect().width));
    observer.observe(image);
    setDisplayWidth(image.getBoundingClientRect().width);
    setPreviewSource(null);
    if (image.complete) {
      const source = readPreviewSource(image);
      setPreviewSource(source);
      setPreviewUnreadable(source === null);
    }
    return () => observer.disconnect();
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- restarts for each new photo; the image is read through a ref
  }, [url]);

  useEffect(() => {
    const canvas = previewRef.current;
    if (canvas === null || previewSource === null) {
      return;
    }
    const frame = requestAnimationFrame(() =>
      drawStraightenedPreview(canvas, previewSource, previewQuad, rotation),
    );
    return () => cancelAnimationFrame(frame);
  }, [previewSource, previewQuad, rotation]);

  const scale = imageToDisplayScale(width, displayWidth);
  const { surfaceRef, draggingCorner, handleProps } = useQuadHandles({
    quad: corners,
    width,
    height,
    onChange: onCornersChange,
  });

  function trackPointer(event: ReactPointerEvent<SVGSVGElement>): void {
    const surface = surfaceRef.current;
    if (surface === null) {
      return;
    }
    setPointer(
      pointerToImagePoint(event.clientX, event.clientY, surface.getBoundingClientRect(), width),
    );
  }

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start sm:justify-center">
      <div className="relative inline-block max-w-full">
        <ImgWithFallback
          fallback={
            <span className="text-muted-foreground block p-4">{m.straighten_image_failed()}</span>
          }
          ref={imageRef}
          src={url}
          alt={m.straighten_image_alt()}
          style={{ imageOrientation: "none" }}
          className="max-h-[60vh] w-auto max-w-full rounded-md select-none"
          onLoad={(event) => readPreview(event.currentTarget)}
        />
        <svg
          ref={surfaceRef}
          viewBox={`0 0 ${width} ${height}`}
          className="absolute inset-0 size-full overflow-visible"
          onPointerMove={trackPointer}
          onPointerDown={trackPointer}
          onPointerLeave={() => {
            if (draggingCorner === null) {
              setPointer(null);
            }
          }}
          onPointerUp={(event) => {
            if (event.pointerType !== "mouse") {
              setPointer(null);
            }
          }}
        >
          <polygon
            points={corners.map((point) => `${point.x},${point.y}`).join(" ")}
            className="fill-primary/15 stroke-primary"
            strokeWidth={STROKE_WIDTH / scale}
          />
          {QUAD_CORNERS.map((corner) => (
            <g key={corner} className="cursor-grab touch-none" {...handleProps(corner)}>
              <circle
                cx={corners[corner].x}
                cy={corners[corner].y}
                r={HANDLE_HIT_RADIUS / scale}
                className="fill-transparent"
              />
              <circle
                cx={corners[corner].x}
                cy={corners[corner].y}
                r={HANDLE_RADIUS / scale}
                strokeWidth={STROKE_WIDTH / scale}
                className={cn(
                  "stroke-background",
                  draggingCorner === corner ? "fill-primary" : "fill-primary/70",
                )}
              />
            </g>
          ))}
        </svg>
        {pointer !== null && (
          <StraightenLoupe
            url={url}
            point={pointer}
            quad={corners}
            width={width}
            height={height}
            displayWidth={displayWidth}
          />
        )}
      </div>
      <div className="w-36 shrink-0 space-y-1">
        <p className="text-muted-foreground text-sm">{m.straighten_result_label()}</p>
        {previewUnreadable ? (
          <p className="text-muted-foreground text-sm">{m.straighten_preview_unavailable()}</p>
        ) : (
          <canvas ref={previewRef} className="bg-muted h-auto w-full rounded-md" />
        )}
      </div>
    </div>
  );
}
