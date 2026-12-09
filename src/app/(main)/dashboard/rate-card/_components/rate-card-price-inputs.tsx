"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { RateCardPricePair } from "@/lib/rate-card/types";

interface PricePairInputsProps {
  idPrefix: string;
  value: RateCardPricePair;
  onChange: (value: RateCardPricePair) => void;
  productionLabel?: string;
}

const MAX_IDR = 1_000_000_000;

function formatIdrInput(amount: number): string {
  const safe = Number.isFinite(amount) && amount > 0 ? Math.min(MAX_IDR, Math.round(amount)) : 0;
  return `Rp${new Intl.NumberFormat("id-ID").format(safe)}`;
}

function parseIdrInput(raw: string): number {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(MAX_IDR, parsed);
}

export function PricePairInputs({ idPrefix, value, onChange, productionLabel }: PricePairInputsProps) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-partner`} className="text-[11px] text-muted-foreground">
          Partner Assets (IDR)
        </Label>
        <Input
          id={`${idPrefix}-partner`}
          type="text"
          inputMode="numeric"
          className="tabular-nums"
          value={formatIdrInput(value.readyToPostIdr)}
          onChange={(event) => onChange({ ...value, readyToPostIdr: parseIdrInput(event.target.value) })}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-gdg`} className="text-[11px] text-muted-foreground">
          {productionLabel ?? "+ GDG Design & Production"} (IDR)
        </Label>
        <Input
          id={`${idPrefix}-gdg`}
          type="text"
          inputMode="numeric"
          className="tabular-nums"
          value={formatIdrInput(value.withGdgProductionIdr)}
          onChange={(event) => onChange({ ...value, withGdgProductionIdr: parseIdrInput(event.target.value) })}
        />
      </div>
    </div>
  );
}
