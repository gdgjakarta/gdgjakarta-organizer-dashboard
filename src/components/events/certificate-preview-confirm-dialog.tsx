"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { AlertCircle, Award, Loader2, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

export interface CertificatePreviewResult {
  success: boolean;
  pdfBase64?: string;
  resolvedName?: string;
  error?: string;
}

export interface CertificatePreviewConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  initialName: string;
  /** Optional already-fetched preview PDF (base64) to avoid a duplicate initial round-trip. */
  initialPdfBase64?: string | null;
  confirmLabel?: string;
  footerHint?: string;
  /** Called to render a preview PDF for the given name (without persisting). */
  onLoadPreview: (name: string) => Promise<CertificatePreviewResult>;
  /** Called when the user confirms generation with the final adjusted name. */
  onConfirm: (finalName: string) => Promise<boolean | void>;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function CertificatePreviewConfirmDialog({
  open,
  onOpenChange,
  title = "Preview & Confirm Certificate",
  description = "Check how your name appears on the certificate before generating. If it wraps or looks too long, shorten or adjust it below and update the preview.",
  initialName,
  initialPdfBase64 = null,
  confirmLabel = "Confirm & Generate",
  footerHint = "Once generated, this name will be saved on the verified certificate.",
  onLoadPreview,
  onConfirm,
}: CertificatePreviewConfirmDialogProps) {
  const [nameInput, setNameInput] = useState(initialName);
  const [previewedName, setPreviewedName] = useState(initialName.trim());
  const [pdfBase64, setPdfBase64] = useState<string | null>(initialPdfBase64);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isRenderingCanvas, setIsRenderingCanvas] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const requestIdRef = useRef(0);

  const trimmedName = nameInput.replace(/\s+/g, " ").trim();
  const isNameChanged = trimmedName !== previewedName;

  const fetchPreview = useCallback(
    async (targetName: string) => {
      const cleanName = targetName.replace(/\s+/g, " ").trim();
      if (!cleanName) {
        setPreviewError("Please enter a name to appear on the certificate.");
        return;
      }

      const reqId = ++requestIdRef.current;
      setIsLoadingPreview(true);
      setPreviewError(null);

      try {
        const res = await onLoadPreview(cleanName);
        if (reqId !== requestIdRef.current) return;
        if (!res.success || !res.pdfBase64) {
          setPreviewError(res.error || "Failed to generate certificate preview.");
          return;
        }
        setPdfBase64(res.pdfBase64);
        setPreviewedName(res.resolvedName?.trim() || cleanName);
      } catch (err) {
        if (reqId !== requestIdRef.current) return;
        setPreviewError(err instanceof Error ? err.message : "Failed to load certificate preview.");
      } finally {
        if (reqId === requestIdRef.current) {
          setIsLoadingPreview(false);
        }
      }
    },
    [onLoadPreview],
  );

  // Sync initial state whenever dialog opens
  useEffect(() => {
    if (!open) {
      requestIdRef.current += 1;
      setIsConfirming(false);
      return;
    }

    const cleanInitial = initialName.replace(/\s+/g, " ").trim();
    setNameInput(initialName);
    setPreviewedName(cleanInitial);
    setPreviewError(null);

    if (initialPdfBase64) {
      setPdfBase64(initialPdfBase64);
      setIsLoadingPreview(false);
    } else {
      setPdfBase64(null);
      void fetchPreview(cleanInitial);
    }
  }, [open, initialName, initialPdfBase64, fetchPreview]);

  // Render preview PDF bytes onto responsive canvas via pdfjs-dist (reliable on desktop + iOS/Android)
  useEffect(() => {
    if (!open || !pdfBase64) return;
    let cancelled = false;
    let pdfDoc: { destroy?: () => Promise<void> | void } | null = null;

    async function renderPdfToCanvas() {
      setIsRenderingCanvas(true);
      setPreviewError(null);
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const loadingTask = pdfjs.getDocument({ data: base64ToUint8Array(pdfBase64!) });
        const doc = await loadingTask.promise;
        pdfDoc = doc;
        if (cancelled) return;

        const page = await doc.getPage(1);
        const baseViewport = page.getViewport({ scale: 1 });
        // Render at high resolution (~1400px wide capped) for crisp text on desktop and mobile retina screens
        const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
        const targetWidth = Math.min(1400, Math.max(960, Math.round(760 * dpr)));
        const scale = targetWidth / baseViewport.width;
        const viewport = page.getViewport({ scale });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      } catch (err) {
        if (!cancelled) {
          setPreviewError(err instanceof Error ? err.message : "Could not render certificate preview.");
        }
      } finally {
        if (!cancelled) {
          setIsRenderingCanvas(false);
        }
      }
    }

    void renderPdfToCanvas();
    return () => {
      cancelled = true;
      if (pdfDoc && typeof pdfDoc.destroy === "function") {
        void pdfDoc.destroy();
      }
    };
  }, [open, pdfBase64]);

  const handleConfirm = async () => {
    if (!trimmedName || isConfirming || isLoadingPreview) return;
    setIsConfirming(true);
    try {
      const result = await onConfirm(trimmedName);
      if (result !== false) {
        onOpenChange(false);
      }
    } finally {
      setIsConfirming(false);
    }
  };

  const showSkeleton = isLoadingPreview || (!pdfBase64 && !previewError);

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !isConfirming && onOpenChange(nextOpen)}>
      <DialogContent
        className="flex max-h-[92dvh] w-[calc(100vw-1rem)] max-w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden p-0 sm:w-[calc(100vw-2rem)] sm:max-w-4xl"
        onClick={(e) => e.stopPropagation()}
      >
        <DialogHeader className="shrink-0 border-b px-4 py-3.5 pr-11 sm:px-6">
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
            <Award className="size-4 shrink-0 text-primary sm:size-5" />
            <span className="truncate">{title}</span>
          </DialogTitle>
          <DialogDescription className="text-xs sm:text-sm">{description}</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
          {/* Name adjustment field */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="certificate-recipient-name" className="text-xs font-medium sm:text-sm">
                Name on Certificate
              </Label>
              <span className="text-[11px] text-muted-foreground tabular-nums">{nameInput.length}/120</span>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Input
                id="certificate-recipient-name"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && trimmedName && !isLoadingPreview && !isConfirming) {
                    e.preventDefault();
                    void fetchPreview(trimmedName);
                  }
                }}
                maxLength={120}
                placeholder="Enter full name as it should appear on the certificate"
                disabled={isConfirming}
                className="min-w-0 flex-1 text-sm"
              />
              <Button
                type="button"
                variant={isNameChanged ? "default" : "outline"}
                size="sm"
                onClick={() => void fetchPreview(trimmedName)}
                disabled={!trimmedName || isLoadingPreview || isConfirming}
                className="w-full shrink-0 sm:w-auto"
              >
                {isLoadingPreview ? (
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="mr-1.5 size-3.5" />
                )}
                {isLoadingPreview ? "Updating..." : "Update Preview"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {isNameChanged
                ? 'Name edited — click "Update Preview" to verify how it fits before generating.'
                : "Tip: If your name wraps onto two lines or overlaps text, shorten it or use initials and update the preview."}
            </p>
          </div>

          {/* Live rendered certificate preview */}
          <div className="w-full overflow-hidden rounded-lg border bg-muted/30">
            {previewError ? (
              <div className="flex flex-col items-center justify-center gap-3 p-6 text-center sm:p-10">
                <AlertCircle className="size-8 text-destructive" />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-destructive">Preview Unavailable</p>
                  <p className="max-w-md text-xs text-muted-foreground">{previewError}</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void fetchPreview(trimmedName)}
                  disabled={!trimmedName || isLoadingPreview}
                >
                  <RefreshCw className="mr-1.5 size-3.5" />
                  Retry Preview
                </Button>
              </div>
            ) : (
              <div className="relative w-full" aria-busy={showSkeleton || isRenderingCanvas}>
                {(showSkeleton || isRenderingCanvas) && (
                  <div className={pdfBase64 ? "absolute inset-0 z-10 bg-background/80 p-2 sm:p-3" : "p-2 sm:p-3"}>
                    <Skeleton className="aspect-[1.414/1] w-full rounded-md" />
                  </div>
                )}
                <canvas
                  ref={canvasRef}
                  className={pdfBase64 ? "block h-auto w-full" : "hidden"}
                  aria-label={`Certificate preview for ${previewedName || trimmedName}`}
                />
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="m-0 shrink-0 flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-center text-[11px] text-muted-foreground sm:text-left">{footerHint}</p>
          <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row sm:items-center">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isConfirming}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={!trimmedName || isLoadingPreview || isConfirming}
              className="w-full sm:w-auto"
            >
              {isConfirming ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Award className="mr-1.5 size-4" />}
              {isConfirming ? "Generating..." : confirmLabel}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
