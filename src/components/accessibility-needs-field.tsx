"use client";

import * as React from "react";
import { ShieldCheck } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import {
  ACCESSIBILITY_NEED_OPTIONS,
  ACCESSIBILITY_NOTES_MAX_LENGTH,
  type AccessibilityFields,
  type AccessibilityNeedOption,
  type AccessibilityStatus,
} from "@/lib/accessibility/schema";

export interface AccessibilityNeedsFieldProps {
  value: AccessibilityFields;
  onChange: (next: AccessibilityFields) => void;
  error?: string;
  disabled?: boolean;
  privacyNote?: string;
  idPrefix?: string;
}

const DEFAULT_PRIVACY_NOTE =
  "Shared only with GDG Jakarta organizers to prepare appropriate accommodations. Never displayed publicly.";

const STATUS_OPTIONS: ReadonlyArray<{
  value: AccessibilityStatus;
  label: string;
}> = [
  { value: "none", label: "No" },
  { value: "yes", label: "Yes, I have accessibility needs" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

export function AccessibilityNeedsField({
  value,
  onChange,
  error,
  disabled = false,
  privacyNote = DEFAULT_PRIVACY_NOTE,
  idPrefix = "accessibility",
}: AccessibilityNeedsFieldProps) {
  const status = value.accessibility_status;
  const selectedNeeds = value.accessibility_needs ?? [];
  const notes = value.accessibility_notes ?? "";
  const isYes = status === "yes";
  const isOtherSelected = selectedNeeds.includes("other");

  const handleStatusChange = (nextStatus: string) => {
    const typed = nextStatus as AccessibilityStatus;
    if (typed !== "yes") {
      onChange({
        accessibility_status: typed,
        accessibility_needs: [],
        accessibility_notes: "",
      });
      return;
    }
    onChange({
      accessibility_status: "yes",
      accessibility_needs: selectedNeeds,
      accessibility_notes: notes,
    });
  };

  const handleNeedToggle = (
    option: AccessibilityNeedOption,
    checked: boolean | "indeterminate",
  ) => {
    const isChecked = checked === true;
    const nextNeeds = isChecked
      ? Array.from(new Set([...selectedNeeds, option]))
      : selectedNeeds.filter((item) => item !== option);

    onChange({
      accessibility_status: "yes",
      accessibility_needs: nextNeeds,
      accessibility_notes: notes,
    });
  };

  const handleNotesChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    onChange({
      accessibility_status: "yes",
      accessibility_needs: selectedNeeds,
      accessibility_notes: e.target.value.slice(0, ACCESSIBILITY_NOTES_MAX_LENGTH),
    });
  };

  return (
    <FieldSet disabled={disabled} className="gap-3">
      <FieldLegend variant="label" className="mb-0">
        Do you have a disability or accessibility needs we should prepare for?{" "}
        <span className="text-destructive" aria-hidden="true">
          *
        </span>
      </FieldLegend>

      <Alert className="bg-muted/30 border-border text-muted-foreground">
        <ShieldCheck className="size-4" />
        <AlertDescription className="text-xs text-muted-foreground">
          {privacyNote}
        </AlertDescription>
      </Alert>

      <RadioGroup
        value={status ?? ""}
        onValueChange={handleStatusChange}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        className="gap-2.5"
      >
        {STATUS_OPTIONS.map((opt) => {
          const itemId = `${idPrefix}-status-${opt.value}`;
          return (
            <div key={opt.value} className="flex items-center gap-2.5">
              <RadioGroupItem value={opt.value} id={itemId} />
              <Label
                htmlFor={itemId}
                className="cursor-pointer font-normal text-foreground"
              >
                {opt.label}
              </Label>
            </div>
          );
        })}
      </RadioGroup>

      {isYes && (
        <div className="mt-1 space-y-3 rounded-lg border border-border bg-muted/20 p-3">
          <div className="space-y-2">
            <p className="text-xs font-medium text-foreground">
              Select all that apply <span className="text-destructive">*</span>
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {ACCESSIBILITY_NEED_OPTIONS.map((opt) => {
                const checkboxId = `${idPrefix}-need-${opt.value}`;
                const checked = selectedNeeds.includes(opt.value);
                return (
                  <div key={opt.value} className="flex items-start gap-2">
                    <Checkbox
                      id={checkboxId}
                      checked={checked}
                      disabled={disabled}
                      onCheckedChange={(c) => handleNeedToggle(opt.value, c)}
                      className="mt-0.5"
                    />
                    <Label
                      htmlFor={checkboxId}
                      className="cursor-pointer text-sm font-normal leading-snug text-foreground"
                    >
                      {opt.label}
                    </Label>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label
                htmlFor={`${idPrefix}-notes`}
                className="text-xs font-medium text-foreground"
              >
                Additional details{" "}
                {isOtherSelected ? (
                  <span className="text-destructive">*</span>
                ) : (
                  <span className="font-normal text-muted-foreground">
                    (optional)
                  </span>
                )}
              </Label>
              <span className="text-xs text-muted-foreground tabular-nums">
                {notes.length}/{ACCESSIBILITY_NOTES_MAX_LENGTH}
              </span>
            </div>
            <Textarea
              id={`${idPrefix}-notes`}
              value={notes}
              onChange={handleNotesChange}
              disabled={disabled}
              maxLength={ACCESSIBILITY_NOTES_MAX_LENGTH}
              rows={3}
              placeholder={
                isOtherSelected
                  ? "Please describe the accommodations you need..."
                  : "Any specific details that would help us prepare..."
              }
              aria-required={isOtherSelected}
            />
          </div>
        </div>
      )}

      {error && (
        <p className="text-xs font-medium text-destructive" role="alert">
          {error}
        </p>
      )}
    </FieldSet>
  );
}
