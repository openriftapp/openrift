import type { ImageOriginalOutput, ImageQuad } from "@openrift/shared/contracts/admin/card-images";
import { CropIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { StraightenEditor } from "@/components/straighten-editor";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogForm } from "@/components/ui/dialog-form";
import {
  useEnsurePrintingImageOriginal,
  useSetPrintingImageQuad,
} from "@/features/admin/hooks/use-admin-image-mutations";
import type { RunWrite } from "@/features/admin/lib/run-write";
import { runWriteDirectly } from "@/features/admin/lib/run-write";
import { detectQuadInOriginal } from "@/features/admin/lib/straighten-detect";
import { useScanServing } from "@/features/scan/hooks/use-scan-serving";
import { clampQuad, defaultQuad } from "@/lib/straighten-quad";
import { cn } from "@/lib/utils";

/** `error` is null when the write ran out of time; the queue that ran it has said so already. */
async function ensureOriginal(
  runWrite: RunWrite,
  run: (imageId: string, options: { signal?: AbortSignal }) => Promise<ImageOriginalOutput>,
  imageId: string,
): Promise<{ original: ImageOriginalOutput | null; error: string | null }> {
  let original: ImageOriginalOutput | undefined;
  let sentSignal: AbortSignal | undefined;
  const ok = await runWrite(async (signal) => {
    sentSignal = signal;
    original = await run(imageId, { signal });
  });
  if (ok && original) {
    return { original, error: null };
  }
  return {
    original: null,
    error: sentSignal?.aborted === true ? null : "The original could not be prepared.",
  };
}

async function detectQuad(
  boardDetectorUrl: string,
  url: string,
): Promise<{ quad: ImageQuad | null; error: string | null }> {
  try {
    return { quad: await detectQuadInOriginal(boardDetectorUrl, url), error: null };
  } catch {
    return { quad: null, error: "Card detection is unavailable. Place the corners by hand." };
  }
}

export function StraightenImageDialog({
  imageId,
  quad,
  open: openProp,
  onOpenChange,
  runWrite = runWriteDirectly,
}: {
  imageId: string;
  quad: ImageQuad | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  runWrite?: RunWrite;
}) {
  const [selfOpen, setSelfOpen] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : selfOpen;
  const setOpen = controlled ? (onOpenChange ?? setSelfOpen) : setSelfOpen;

  return (
    <>
      {!controlled && (
        <Button
          variant="ghost"
          size="icon"
          className="size-6"
          title={quad === null ? "Straighten" : "Straighten (corners set)"}
          onClick={() => setOpen(true)}
        >
          <CropIcon className={cn("size-3", quad !== null && "text-success")} />
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-3xl">
          {open && (
            <StraightenDialogBody
              imageId={imageId}
              quad={quad}
              runWrite={runWrite}
              onDone={() => setOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function StraightenDialogBody({
  imageId,
  quad,
  runWrite,
  onDone,
}: {
  imageId: string;
  quad: ImageQuad | null;
  runWrite: RunWrite;
  onDone: () => void;
}) {
  const serving = useScanServing();
  const boardDetectorUrl = serving.assets?.boardDetectorUrl ?? null;
  const prepareOriginal = useEnsurePrintingImageOriginal();
  const setQuad = useSetPrintingImageQuad();
  const prepare = prepareOriginal.mutateAsync;

  const [original, setOriginal] = useState<ImageOriginalOutput | null>(null);
  const [corners, setCorners] = useState<ImageQuad | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [awaitingDetection, setAwaitingDetection] = useState(false);

  async function detect(source: ImageOriginalOutput): Promise<void> {
    if (boardDetectorUrl === null) {
      setStatus("Card detection is unavailable. Place the corners by hand.");
      return;
    }
    setDetecting(true);
    setStatus("Looking for the card…");
    const result = await detectQuad(boardDetectorUrl, source.url);
    setDetecting(false);
    if (result.error !== null) {
      setStatus(result.error);
      return;
    }
    if (result.quad === null) {
      setStatus("No card found. Drag the corners onto it.");
      return;
    }
    setStatus(null);
    setCorners(clampQuad(result.quad, source.width, source.height));
  }

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      setStatus("Preparing the original…");
      const result = await ensureOriginal(runWrite, prepare, imageId);
      if (cancelled) {
        return;
      }
      if (result.original === null && result.error === null) {
        onDone();
        return;
      }
      if (result.original === null) {
        setStatus(result.error);
        return;
      }
      setStatus(null);
      setOriginal(result.original);
      if (quad !== null) {
        setCorners(clampQuad(quad, result.original.width, result.original.height));
        return;
      }
      setCorners(defaultQuad(result.original.width, result.original.height));
      setAwaitingDetection(true);
    }
    void load();
    return () => {
      cancelled = true;
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps, react/exhaustive-effect-dependencies -- runs once per opened image; the stored quad is read as it was on open
  }, [imageId]);

  // Detection waits for the scan manifest, which can still be loading when the original lands.
  useEffect(() => {
    if (!awaitingDetection || original === null || serving.status === "loading") {
      return;
    }
    // oxlint-disable-next-line react/set-state-in-effect -- clears the flag that waits on the async scan manifest
    setAwaitingDetection(false);
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- detect is a render-local closure over the inputs listed below
    void detect(original);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- detect is a render-local closure over the inputs listed here
  }, [awaitingDetection, original, serving.status, boardDetectorUrl]);

  async function saveQuad(next: ImageQuad | null) {
    if (await runWrite((signal) => setQuad.mutateAsync({ imageId, quad: next }, { signal }))) {
      onDone();
    }
  }

  return (
    <DialogForm
      onSubmit={() => {
        if (corners !== null) {
          void saveQuad(corners);
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>Straighten image</DialogTitle>
      </DialogHeader>
      {original !== null && corners !== null && (
        <StraightenEditor
          url={original.url}
          width={original.width}
          height={original.height}
          corners={corners}
          onCornersChange={setCorners}
        />
      )}
      {status !== null && <p className="text-muted-foreground text-sm">{status}</p>}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          className="sm:mr-auto"
          disabled={original === null || detecting}
          onClick={() => {
            if (original !== null) {
              void detect(original);
            }
          }}
        >
          Detect card
        </Button>
        {quad !== null && (
          <Button
            type="button"
            variant="ghost-destructive"
            disabled={setQuad.isPending}
            pending={setQuad.isPending && setQuad.variables?.quad === null}
            onClick={() => void saveQuad(null)}
          >
            Remove straightening
          </Button>
        )}
        <DialogCancel />
        <Button
          type="submit"
          disabled={corners === null || setQuad.isPending}
          pending={setQuad.isPending && setQuad.variables?.quad !== null}
        >
          Save
        </Button>
      </DialogFooter>
    </DialogForm>
  );
}
