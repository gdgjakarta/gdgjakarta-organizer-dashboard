"use client";

import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  GDE_EXPERTISE_BY_PILLAR,
  GDE_PILLARS,
  getEcosystemDetailKind,
} from "@/lib/speakers/google-ecosystem";

export interface GoogleEcosystemDetailsFieldProps {
  ecosystem?: string | null;
  chapterValue: string;
  onChapterChange: (value: string) => void;
  gdeSelected: ReadonlyArray<string>;
  onGdeSelectedChange: (next: string[]) => void;
  gdeOtherEnabled: boolean;
  onGdeOtherEnabledChange: (enabled: boolean) => void;
  gdeOtherText: string;
  onGdeOtherTextChange: (value: string) => void;
  googlerValue?: string;
  onGooglerChange?: (value: string) => void;
  showGooglerField?: boolean;
  chapterHintSuffix?: string;
  gdeHintSuffix?: string;
  error?: string;
  disabled?: boolean;
  idPrefix: string;
}

export function GoogleEcosystemDetailsField({
  ecosystem,
  chapterValue,
  onChapterChange,
  gdeSelected,
  onGdeSelectedChange,
  gdeOtherEnabled,
  onGdeOtherEnabledChange,
  gdeOtherText,
  onGdeOtherTextChange,
  googlerValue = "",
  onGooglerChange,
  showGooglerField = false,
  chapterHintSuffix,
  gdeHintSuffix,
  error,
  disabled = false,
  idPrefix,
}: GoogleEcosystemDetailsFieldProps) {
  const kind = getEcosystemDetailKind(ecosystem);

  if (kind === "chapter") {
    const chapterInputId = `${idPrefix}-chapter`;
    const chapterHelpId = `${idPrefix}-chapter-help`;
    return (
      <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3.5">
        <Label htmlFor={chapterInputId} className="font-semibold text-xs sm:text-sm">
          Chapter{" "}
          {chapterHintSuffix && (
            <span className="font-normal text-muted-foreground text-xs">{chapterHintSuffix}</span>
          )}
        </Label>
        <Input
          id={chapterInputId}
          name="chapter"
          value={chapterValue}
          onChange={(e) => onChapterChange(e.target.value)}
          maxLength={200}
          disabled={disabled}
          placeholder="e.g. GDG Jakarta / GDGoC ITB / WTM Melbourne"
          aria-describedby={chapterHelpId}
          className="bg-background text-xs sm:text-sm"
        />
        <p id={chapterHelpId} className="text-[11px] text-muted-foreground">
          Enter the chapter you are part of (e.g. GDG Jakarta / GDGoC ITB / WTM Melbourne).
        </p>
      </div>
    );
  }

  if (kind === "gde") {
    const helpId = `${idPrefix}-gde-help`;
    const errorId = `${idPrefix}-gde-error`;
    const otherToggleId = `${idPrefix}-gde-other-toggle`;
    const otherInputId = `${idPrefix}-gde-other-input`;
    const hasCustomOther = gdeOtherEnabled && gdeOtherText.trim().length > 0;
    const otherEntriesCount = hasCustomOther
      ? gdeOtherText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean).length
      : 0;
    const totalSelected = gdeSelected.length + otherEntriesCount;

    const handleToggleOption = (optionValue: string, checked: boolean | "indeterminate") => {
      if (checked === true) {
        onGdeSelectedChange(Array.from(new Set([...gdeSelected, optionValue])));
      } else {
        onGdeSelectedChange(gdeSelected.filter((item) => item !== optionValue));
      }
    };

    return (
      <FieldSet
        disabled={disabled}
        className="gap-3 rounded-lg border border-border bg-muted/20 p-3.5"
        aria-describedby={error ? errorId : helpId}
      >
        <FieldLegend
          variant="label"
          className="mb-0 flex w-full flex-wrap items-center justify-between gap-2 font-semibold text-xs sm:text-sm"
        >
          <span>
            Google Developer Expert (GDE) Expertise{" "}
            {gdeHintSuffix && (
              <span className="font-normal text-muted-foreground text-xs">{gdeHintSuffix}</span>
            )}{" "}
            <span className="text-destructive" aria-hidden="true">
              *
            </span>
          </span>
          {totalSelected > 0 && (
            <Badge variant="secondary" className="font-normal text-[11px] tabular-nums">
              {totalSelected} selected
            </Badge>
          )}
        </FieldLegend>

        <p id={helpId} className="text-[11px] text-muted-foreground">
          Select one or more official GDE specialization areas.
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {GDE_PILLARS.map((pillar) => {
            const options = GDE_EXPERTISE_BY_PILLAR[pillar];
            return (
              <div
                key={pillar}
                className="space-y-2 rounded-md border border-border/70 bg-background/70 p-3"
              >
                <p className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wide">
                  {pillar}
                </p>
                <div className="space-y-2">
                  {options.map((opt) => {
                    const checkboxId = `${idPrefix}-gde-${opt.value
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, "-")}`;
                    const checked = gdeSelected.includes(opt.value);
                    const displayLabel = opt.subcategory
                      ? `${opt.technologyArea} — ${opt.subcategory}`
                      : opt.label;
                    return (
                      <div key={opt.value} className="flex items-start gap-2.5">
                        <Checkbox
                          id={checkboxId}
                          checked={checked}
                          disabled={disabled}
                          onCheckedChange={(c) => handleToggleOption(opt.value, c)}
                          className="mt-0.5"
                        />
                        <Label
                          htmlFor={checkboxId}
                          className="cursor-pointer font-normal text-foreground text-xs leading-snug"
                        >
                          {displayLabel}
                        </Label>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="space-y-2 rounded-md border border-border/70 bg-background/70 p-3">
          <div className="flex items-start gap-2.5">
            <Checkbox
              id={otherToggleId}
              checked={gdeOtherEnabled}
              disabled={disabled}
              onCheckedChange={(c) => onGdeOtherEnabledChange(c === true)}
              className="mt-0.5"
            />
            <Label
              htmlFor={otherToggleId}
              className="cursor-pointer font-normal text-foreground text-xs leading-snug"
            >
              Other GDE expertise (specify)
            </Label>
          </div>

          {gdeOtherEnabled && (
            <div className="space-y-1.5 pl-6">
              <Label htmlFor={otherInputId} className="sr-only">
                Other GDE expertise area
              </Label>
              <Input
                id={otherInputId}
                name="gde_other_expertise"
                value={gdeOtherText}
                onChange={(e) => onGdeOtherTextChange(e.target.value)}
                maxLength={200}
                disabled={disabled}
                placeholder="e.g. Google Maps Platform, Payments, Earth Engine"
                aria-invalid={Boolean(error && !gdeOtherText.trim())}
                required
                className="bg-background text-xs"
              />
            </div>
          )}
        </div>

        {error && (
          <p id={errorId} role="alert" className="font-medium text-destructive text-xs">
            {error}
          </p>
        )}
      </FieldSet>
    );
  }

  if (kind === "googler" && showGooglerField && onGooglerChange) {
    const googlerInputId = `${idPrefix}-googler`;
    return (
      <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3.5">
        <Label htmlFor={googlerInputId} className="font-semibold text-xs sm:text-sm">
          Googler Team / Expertise{" "}
          {chapterHintSuffix && (
            <span className="font-normal text-muted-foreground text-xs">{chapterHintSuffix}</span>
          )}
        </Label>
        <Input
          id={googlerInputId}
          name="googler_details"
          placeholder="e.g. Google Developer Relations, Google Cloud Indonesia"
          value={googlerValue}
          onChange={(e) => onGooglerChange(e.target.value)}
          maxLength={200}
          disabled={disabled}
          className="bg-background text-xs sm:text-sm"
        />
      </div>
    );
  }

  return null;
}
