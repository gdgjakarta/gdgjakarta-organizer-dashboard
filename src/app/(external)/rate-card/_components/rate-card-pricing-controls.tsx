import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  RATE_CARD_DURATION_KEYS,
  RATE_CARD_DURATION_LABELS,
  type RateCardDurationKey,
  type RateCardProductionMode,
} from "@/lib/rate-card/types";

interface RateCardPricingControlsProps {
  duration: RateCardDurationKey;
  productionMode: RateCardProductionMode;
  onDurationChange: (value: RateCardDurationKey) => void;
  onProductionModeChange: (value: RateCardProductionMode) => void;
}

export function RateCardPricingControls({
  duration,
  productionMode,
  onDurationChange,
  onProductionModeChange,
}: RateCardPricingControlsProps) {
  return (
    <div className="flex max-w-full min-w-0 flex-col gap-3 rounded-2xl border border-border/70 bg-muted/40 p-3 sm:flex-row sm:flex-wrap sm:items-end sm:gap-4 lg:flex-nowrap print:hidden">
      <div className="min-w-0 space-y-1.5">
        <p className="px-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Display Duration
        </p>
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={duration}
          onValueChange={(value) => {
            if (value) onDurationChange(value as RateCardDurationKey);
          }}
          aria-label="Feed display duration"
          className="max-w-full flex-wrap bg-background shadow-xs"
        >
          {RATE_CARD_DURATION_KEYS.map((key) => (
            <ToggleGroupItem key={key} value={key} aria-label={RATE_CARD_DURATION_LABELS[key]} className="px-3">
              {RATE_CARD_DURATION_LABELS[key]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <div className="min-w-0 space-y-1.5">
        <p className="px-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Production Mode
        </p>
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={productionMode}
          onValueChange={(value) => {
            if (value) onProductionModeChange(value as RateCardProductionMode);
          }}
          aria-label="Production mode"
          className="max-w-full flex-wrap bg-background shadow-xs"
        >
          <ToggleGroupItem value="partner_assets" className="px-3">
            Partner Assets
          </ToggleGroupItem>
          <ToggleGroupItem value="gdg_production" className="h-auto min-h-8 px-3 py-1.5 whitespace-normal text-left">
            + Production from GDG Jakarta
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
    </div>
  );
}
