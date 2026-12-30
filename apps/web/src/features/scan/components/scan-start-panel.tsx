import { CameraIcon, LayersIcon, ScanSquareIcon, SunIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { QrCode } from "@/components/ui/qr-code";
import { ScanShutter } from "@/features/scan/components/scan-shutter";
import type { DownloadProgress } from "@/features/scan/lib/scan-load-progress";
import { scanLoadProgress } from "@/features/scan/lib/scan-load-progress";
import { getSiteUrl } from "@/lib/site-config";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

const BRACKET_SIZE = "18%";
// Same geometry as centeredGuideQuad: 70% of the height, capped at 90% of the width.
const FRAME_SIZE = "aspect-card w-[min(90%,calc(70cqh*var(--aspect-card)))]";

function ScanTips({ className }: { className?: string }) {
  const tips = [
    { icon: SunIcon, label: m.scan_tips_light() },
    { icon: ScanSquareIcon, label: m.scan_tips_fill() },
    { icon: LayersIcon, label: m.scan_tips_one_card() },
  ];
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs", className)}>
      {tips.map((tip) => (
        <li key={tip.label} className="flex items-center gap-1.5">
          <tip.icon className="size-3.5" />
          {tip.label}
        </li>
      ))}
    </ul>
  );
}

function ScanStartHint({ className }: { className?: string }) {
  return (
    <p className={cn("max-w-80 text-center text-white/70", className)}>
      <span className="md:hidden">{m.scan_start_hint_below()}</span>
      <span className="hidden md:inline">{m.scan_start_hint_right()}</span>
    </p>
  );
}

interface ScanLoadingProps {
  engineProgress: DownloadProgress;
}

function ScanLoading({ engineProgress }: ScanLoadingProps) {
  const { percent, phase } = scanLoadProgress(engineProgress);
  return (
    <div className="flex w-64 max-w-full flex-col items-center gap-3 text-center">
      <p>{m.scan_loading_title()}</p>
      <Progress value={percent} aria-label={m.scan_loading_progress_label()} className="w-full" />
      <p className="text-sm text-white/60">
        {phase === "downloading" ? m.scan_loading_downloading() : m.scan_loading_starting()}
      </p>
    </div>
  );
}

interface ScanStartPanelProps extends ScanLoadingProps {
  ready: boolean;
  cameraAvailable: boolean | null;
  /** Path the QR code opens on the phone; null shows no code. */
  phonePath: string | null;
  immersive: boolean;
  shutter: boolean;
  onStart: () => void;
}

export function ScanStartPanel({
  ready,
  cameraAvailable,
  phonePath,
  immersive,
  shutter,
  onStart,
  ...load
}: ScanStartPanelProps) {
  return (
    <div className="from-card-blank to-card-blank-deep [container-type:size] absolute inset-0 grid place-items-center overflow-hidden bg-radial text-white">
      <div aria-hidden className={cn("absolute border-2 border-white/15", FRAME_SIZE)}>
        <Bracket className="-top-0.5 -left-0.5 border-t-2 border-l-2" />
        <Bracket className="-top-0.5 -right-0.5 border-t-2 border-r-2" />
        <Bracket className="-bottom-0.5 -left-0.5 border-b-2 border-l-2" />
        <Bracket className="-right-0.5 -bottom-0.5 border-r-2 border-b-2" />
      </div>

      <div
        className={cn("relative flex flex-col items-center justify-center gap-4 p-4", FRAME_SIZE)}
      >
        {ready ? (
          <>
            <ScanStartHint />
            {immersive ? (
              <ScanTips className="justify-center text-white/60" />
            ) : (
              <Button onClick={onStart} disabled={cameraAvailable !== true}>
                <CameraIcon />
                {m.scan_controls_start_camera()}
              </Button>
            )}
          </>
        ) : (
          <ScanLoading {...load} />
        )}
        {shutter && (
          <div className="absolute top-full left-1/2 -translate-x-1/2 -translate-y-9">
            <ScanShutter
              icon={<CameraIcon />}
              label={m.scan_controls_start_camera()}
              disabled={!ready || cameraAvailable !== true}
              onClick={onStart}
            />
          </div>
        )}
      </div>

      {/* The tray lives in this browser's local storage; the QR code does
          not carry the scanning session to the phone. */}
      {phonePath !== null && (
        <div className="absolute bottom-3 left-3 flex max-w-64 items-center gap-3 rounded-lg bg-white/5 p-2 text-left">
          <QrCode value={`${getSiteUrl()}${phonePath}`} size={64} label={m.scan_phone_qr_label()} />
          <span className="min-w-0">
            <span className="block font-medium">{m.scan_phone_title()}</span>
            <span className="block text-xs text-white/60">{m.scan_phone_description()}</span>
          </span>
        </div>
      )}

      {!immersive && (
        <ScanTips className="absolute right-3 bottom-3 justify-end pl-3 text-white/60" />
      )}
    </div>
  );
}

function Bracket({ className }: { className: string }) {
  return (
    <div
      className={cn("absolute border-white/45", className)}
      style={{ width: BRACKET_SIZE, height: BRACKET_SIZE }}
    />
  );
}
