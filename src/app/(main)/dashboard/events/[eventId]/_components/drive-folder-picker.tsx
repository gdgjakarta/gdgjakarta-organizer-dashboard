"use client";

import { useState } from "react";

import { ExternalLink, FolderOpen, Link2, Loader2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { clearCachedDocsAccessToken, requestDocsAndDriveAccessToken } from "@/lib/google-drive/event-report-docs";
import { pickDriveFolder } from "@/lib/google-drive/picker";

interface DriveFolderPickerProps {
  valueUrl?: string;
  valueName?: string;
  placeholder?: string;
  allowRootDefault?: boolean;
  userEmail?: string | null;
  onSelect: (folder: { url: string; name: string } | null) => void;
}

function isAuthError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /unauthenticated|invalid credentials|unauthorized|forbidden|401|403/i.test(msg);
}

export function DriveFolderPicker({
  valueUrl,
  valueName,
  placeholder = "Select Google Drive Folder...",
  allowRootDefault = false,
  userEmail,
  onSelect,
}: DriveFolderPickerProps) {
  const [isPicking, setIsPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showManualInput, setShowManualInput] = useState(false);
  const [manualUrl, setManualUrl] = useState("");

  const handleOpenPicker = async (forceConsent = false) => {
    setIsPicking(true);
    setError(null);
    try {
      if (forceConsent) clearCachedDocsAccessToken();
      let token = await requestDocsAndDriveAccessToken(userEmail, forceConsent);
      try {
        const picked = await pickDriveFolder({ accessToken: token });
        if (picked) {
          onSelect({ url: picked.url, name: picked.name });
          setShowManualInput(false);
        }
      } catch (err) {
        if (!forceConsent && isAuthError(err)) {
          clearCachedDocsAccessToken();
          token = await requestDocsAndDriveAccessToken(userEmail, true);
          const picked = await pickDriveFolder({ accessToken: token });
          if (picked) {
            onSelect({ url: picked.url, name: picked.name });
            setShowManualInput(false);
          }
        } else {
          throw err;
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to open Google Drive Picker.");
    } finally {
      setIsPicking(false);
    }
  };

  const handleApplyManualUrl = () => {
    const trimmed = manualUrl.trim();
    if (!trimmed) {
      if (allowRootDefault) onSelect(null);
      setShowManualInput(false);
      return;
    }
    onSelect({ url: trimmed, name: trimmed });
    setManualUrl("");
    setShowManualInput(false);
    setError(null);
  };

  const displayLabel = valueName || (valueUrl ? valueUrl : null);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          disabled={isPicking}
          onClick={() => void handleOpenPicker(false)}
          className="h-9 flex-1 justify-between px-3 font-normal text-xs"
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            {isPicking ? (
              <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
            ) : (
              <FolderOpen className="size-3.5 shrink-0 text-muted-foreground" />
            )}
            <span className="truncate">
              {displayLabel ?? (
                <span className="text-muted-foreground">
                  {allowRootDefault ? `${placeholder} (Default: My Drive)` : placeholder}
                </span>
              )}
            </span>
          </span>
          <span className="ml-2 shrink-0 text-[11px] text-muted-foreground">{isPicking ? "Opening..." : "Browse"}</span>
        </Button>

        <Button
          type="button"
          variant={showManualInput ? "secondary" : "ghost"}
          size="icon-sm"
          onClick={() => {
            setShowManualInput((prev) => {
              const next = !prev;
              if (next) setManualUrl(valueUrl ?? "");
              return next;
            });
          }}
          title="Paste Google Drive folder URL"
          aria-label="Paste Google Drive folder URL"
        >
          <Link2 className="size-3.5 text-muted-foreground" />
        </Button>

        {valueUrl ? (
          <>
            <Button asChild type="button" variant="ghost" size="icon-sm" title="Open Google Drive Folder">
              <a href={valueUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="size-3.5 text-muted-foreground" />
              </a>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                onSelect(null);
                setError(null);
              }}
              title="Clear selected folder"
              aria-label="Clear selected folder"
            >
              <X className="size-3.5 text-muted-foreground" />
            </Button>
          </>
        ) : null}
      </div>

      {showManualInput && (
        <div className="flex items-center gap-1.5">
          <Input
            type="url"
            value={manualUrl}
            onChange={(e) => setManualUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleApplyManualUrl();
              }
            }}
            placeholder="https://drive.google.com/drive/folders/..."
            className="h-8 flex-1 text-xs"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-8 px-2.5 text-xs"
            onClick={handleApplyManualUrl}
          >
            Apply
          </Button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-1.5 text-xs">
          <p className="min-w-0 truncate text-destructive">{error}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-6 shrink-0 px-2 text-[11px]"
            onClick={() => void handleOpenPicker(true)}
          >
            Reconnect Drive
          </Button>
        </div>
      )}
    </div>
  );
}
