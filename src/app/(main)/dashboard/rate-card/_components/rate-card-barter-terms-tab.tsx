"use client";

import { useState } from "react";

import { Plus } from "lucide-react";

import { HtmlEditText } from "@/components/html-edit-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { RateCardContent, RateCardTerm } from "@/lib/rate-card/types";

import { RateCardCollapsibleCard } from "./rate-card-collapsible-card";

interface RateCardBarterTermsTabProps {
  content: RateCardContent;
  onChange: (next: RateCardContent) => void;
}

function createEmptyTerm(index: number): RateCardTerm {
  return {
    id: `term-${Date.now()}-${index}`,
    number: index + 1,
    title: `Term ${index + 1}`,
    body: "",
  };
}

export function RateCardBarterTermsTab({ content, onChange }: RateCardBarterTermsTabProps) {
  const [lastAddedId, setLastAddedId] = useState<string | null>(null);

  const patchBarter = (patch: Partial<RateCardContent["barterProgram"]>) =>
    onChange({ ...content, barterProgram: { ...content.barterProgram, ...patch } });

  const renumberTerms = (terms: RateCardTerm[]) =>
    terms.map((term, idx) => ({
      ...term,
      number: idx + 1,
    }));

  const patchTerm = (index: number, patch: Partial<RateCardTerm>) => {
    const terms = content.terms.map((term, idx) => (idx === index ? { ...term, ...patch, number: idx + 1 } : term));
    onChange({ ...content, terms });
  };

  const removeTerm = (index: number) => {
    onChange({ ...content, terms: renumberTerms(content.terms.filter((_, idx) => idx !== index)) });
  };

  const addTerm = () => {
    const nextTerm = createEmptyTerm(content.terms.length);
    setLastAddedId(nextTerm.id);
    onChange({ ...content, terms: renumberTerms([...content.terms, nextTerm]) });
  };

  return (
    <div className="space-y-4">
      <Card className="border-border/70">
        <CardHeader className="gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Non-Profit &amp; Community Barter Program</CardTitle>
            <Badge variant={content.barterProgram.enabled ? "default" : "outline"}>
              {content.barterProgram.enabled ? "Shown" : "Hidden"}
            </Badge>
          </div>
          <CardDescription>Highlighted callout for non-profit communities and campus events.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-2">
            <Switch
              id="rate-card-barter-enabled"
              checked={content.barterProgram.enabled}
              onCheckedChange={(checked) => patchBarter({ enabled: checked })}
            />
            <Label htmlFor="rate-card-barter-enabled" className="text-sm">
              Show this section on the public page
            </Label>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rate-card-barter-title">Title</Label>
            <Input
              id="rate-card-barter-title"
              value={content.barterProgram.title}
              maxLength={120}
              onChange={(event) => patchBarter({ title: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Description</Label>
            <HtmlEditText
              value={content.barterProgram.description}
              onChange={(description) => patchBarter({ description })}
              placeholder="Describe the barter / community support program..."
              minHeight="min-h-[88px]"
            />
          </div>
        </CardContent>
      </Card>

      {content.terms.map((term, index) => (
        <RateCardCollapsibleCard
          key={term.id}
          title={`${index + 1}. ${term.title || "Untitled term"}`}
          description="Terms are rendered as a 2-column grid on the public page."
          defaultOpen={term.id === lastAddedId}
          onRemove={() => removeTerm(index)}
        >
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor={`term-${index}-title`}>Title</Label>
              <Input
                id={`term-${index}-title`}
                value={term.title}
                maxLength={120}
                onChange={(event) => patchTerm(index, { title: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Body</Label>
              <HtmlEditText
                value={term.body}
                onChange={(body) => patchTerm(index, { body })}
                placeholder="Term details..."
                minHeight="min-h-[88px]"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Consequence (optional)</Label>
              <HtmlEditText
                value={term.consequence ?? ""}
                onChange={(consequence) => patchTerm(index, { consequence })}
                placeholder="Optional consequence if this term is not met..."
                minHeight="min-h-[72px]"
              />
            </div>
          </div>
        </RateCardCollapsibleCard>
      ))}

      <Button type="button" variant="outline" onClick={addTerm} className="w-full">
        <Plus className="size-4" aria-hidden="true" />
        Add Term
      </Button>
    </div>
  );
}
