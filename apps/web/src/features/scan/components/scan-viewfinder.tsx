import type { RefObject } from "react";

import { ScanGhostPreview } from "@/features/scan/components/scan-ghost-preview";
import { ScanStartPanel } from "@/features/scan/components/scan-start-panel";
import type { DownloadProgress } from "@/features/scan/lib/scan-load-progress";
import { cn } from "@/lib/utils";

interface ScanViewfinderProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  overlayRef: RefObject<HTMLCanvasElement | null>;
  zoom: number;
  active: boolean;
  immersive: boolean;
  shutter: boolean;
  ghostImageId: string | null;
  ghostConfidence: number;
  ghostLandscape: boolean;
  ready: boolean;
  unavailable: boolean;
  cameraAvailable: boolean | null;
  engineProgress: DownloadProgress;
  phonePath: string | null;
  onStart: () => void;
}

export function ScanViewfinder({
  videoRef,
  overlayRef,
  zoom,
  active,
  immersive,
  shutter,
  ghostImageId,
  ghostConfidence,
  ghostLandscape,
  ready,
  unavailable,
  cameraAvailable,
  engineProgress,
  phonePath,
  onStart,
}: ScanViewfinderProps) {
  return (
    <>
      <video
        ref={videoRef}
        className="h-full w-full object-cover"
        style={zoom > 1 ? { transform: `scale(${zoom})` } : undefined}
        playsInline
        muted
      />
      <canvas ref={overlayRef} className="pointer-events-none absolute inset-0 h-full w-full" />
      <ScanGhostPreview
        imageId={ghostImageId}
        confidence={ghostConfidence}
        landscape={ghostLandscape}
        className={cn("absolute right-4", immersive ? "top-20" : "top-4")}
      />
      {!active && !unavailable && (
        <ScanStartPanel
          ready={ready}
          cameraAvailable={cameraAvailable}
          engineProgress={engineProgress}
          phonePath={phonePath}
          immersive={immersive}
          shutter={shutter}
          onStart={onStart}
        />
      )}
    </>
  );
}
