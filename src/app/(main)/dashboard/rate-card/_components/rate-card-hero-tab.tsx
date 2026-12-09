"use client";

import { HtmlEditText } from "@/components/html-edit-text";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { RateCardContent } from "@/lib/rate-card/types";

interface RateCardHeroTabProps {
  content: RateCardContent;
  onChange: (next: RateCardContent) => void;
}

export function RateCardHeroTab({ content, onChange }: RateCardHeroTabProps) {
  const patchHeader = (patch: Partial<RateCardContent["header"]>) =>
    onChange({ ...content, header: { ...content.header, ...patch } });

  const patchMetrics = (patch: Partial<RateCardContent["metricsOverride"]>) =>
    onChange({ ...content, metricsOverride: { ...content.metricsOverride, ...patch } });

  const patchCta = (patch: Partial<RateCardContent["cta"]>) =>
    onChange({ ...content, cta: { ...content.cta, ...patch } });

  return (
    <div className="space-y-4">
      <Card className="border-border/70">
        <CardHeader className="gap-1">
          <CardTitle className="text-base">Header</CardTitle>
          <CardDescription>Title, badge, and supporting copy shown at the top of the public page.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="rate-card-badge">Badge</Label>
              <Input
                id="rate-card-badge"
                value={content.header.badge}
                maxLength={80}
                onChange={(event) => patchHeader({ badge: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rate-card-audience">Audience label</Label>
              <Input
                id="rate-card-audience"
                value={content.header.audienceLabel}
                maxLength={120}
                onChange={(event) => patchHeader({ audienceLabel: event.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rate-card-title">Title</Label>
            <Input
              id="rate-card-title"
              value={content.header.title}
              maxLength={140}
              onChange={(event) => patchHeader({ title: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Subtitle</Label>
            <HtmlEditText
              value={content.header.subtitle}
              onChange={(subtitle) => patchHeader({ subtitle })}
              placeholder="Supporting copy shown at the top of the public page..."
              minHeight="min-h-[88px]"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rate-card-updated">Updated label</Label>
            <Input
              id="rate-card-updated"
              value={content.header.updatedLabel}
              maxLength={80}
              onChange={(event) => patchHeader({ updatedLabel: event.target.value })}
            />
          </div>
        </CardContent>
      </Card>

      <Card className="border-border/70">
        <CardHeader className="gap-1">
          <CardTitle className="text-base">Reach Captions</CardTitle>
          <CardDescription>
            Captions under the live Instagram numbers and the third ecosystem card. The numbers themselves come from the
            Instagram Reach card above.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="rate-card-followers-caption">Followers caption</Label>
            <Input
              id="rate-card-followers-caption"
              value={content.metricsOverride.followersCaption}
              maxLength={160}
              onChange={(event) => patchMetrics({ followersCaption: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rate-card-reels-caption">Reels views caption</Label>
            <Input
              id="rate-card-reels-caption"
              value={content.metricsOverride.reelsCaption}
              maxLength={160}
              onChange={(event) => patchMetrics({ reelsCaption: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rate-card-ecosystem-value">Ecosystem value</Label>
            <Input
              id="rate-card-ecosystem-value"
              value={content.metricsOverride.ecosystemValue}
              maxLength={60}
              onChange={(event) => patchMetrics({ ecosystemValue: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rate-card-ecosystem-label">Ecosystem label</Label>
            <Input
              id="rate-card-ecosystem-label"
              value={content.metricsOverride.ecosystemLabel}
              maxLength={60}
              onChange={(event) => patchMetrics({ ecosystemLabel: event.target.value })}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="rate-card-ecosystem-caption">Ecosystem caption</Label>
            <Input
              id="rate-card-ecosystem-caption"
              value={content.metricsOverride.ecosystemCaption}
              maxLength={160}
              onChange={(event) => patchMetrics({ ecosystemCaption: event.target.value })}
            />
          </div>
        </CardContent>
      </Card>

      <Card className="border-border/70">
        <CardHeader className="gap-1">
          <CardTitle className="text-base">Call to Action</CardTitle>
          <CardDescription>
            The contact button is restricted to <code className="font-mono text-xs">https:</code>,{" "}
            <code className="font-mono text-xs">mailto:</code>, or <code className="font-mono text-xs">tel:</code>{" "}
            links.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="rate-card-cta-heading">Heading</Label>
            <Input
              id="rate-card-cta-heading"
              value={content.cta.heading}
              maxLength={160}
              onChange={(event) => patchCta({ heading: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rate-card-cta-email">Contact email</Label>
            <Input
              id="rate-card-cta-email"
              type="email"
              value={content.cta.contactEmail}
              maxLength={160}
              onChange={(event) => patchCta({ contactEmail: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rate-card-cta-instagram">Instagram handle</Label>
            <Input
              id="rate-card-cta-instagram"
              value={content.cta.instagramHandle}
              maxLength={60}
              onChange={(event) => patchCta({ instagramHandle: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rate-card-cta-label">Button label</Label>
            <Input
              id="rate-card-cta-label"
              value={content.cta.ctaLabel}
              maxLength={60}
              onChange={(event) => patchCta({ ctaLabel: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rate-card-cta-url">Button URL</Label>
            <Input
              id="rate-card-cta-url"
              value={content.cta.ctaUrl}
              maxLength={400}
              onChange={(event) => patchCta({ ctaUrl: event.target.value })}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
