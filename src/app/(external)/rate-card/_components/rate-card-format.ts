import type { RateCardPricePair, RateCardProductionMode } from "@/lib/rate-card/types";
import { formatCurrency } from "@/lib/utils";

export function formatRateCardCount(value: number): string {
  return new Intl.NumberFormat("en-US").format(Math.max(0, Math.round(value)));
}

export function pickRateCardPrice(pair: RateCardPricePair | null | undefined, mode: RateCardProductionMode): number {
  if (!pair) return 0;
  return mode === "gdg_production" ? pair.withGdgProductionIdr : pair.readyToPostIdr;
}

export function formatRateCardIdr(value: number): string {
  return formatCurrency(Math.max(0, Math.round(value)), {
    currency: "IDR",
    locale: "id-ID",
    noDecimals: true,
  });
}

export function formatRateCardSyncedAt(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(date);
}
