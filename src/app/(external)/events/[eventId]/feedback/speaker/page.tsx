import Link from "next/link";

import { ArrowLeft, MessageSquareOff } from "lucide-react";
import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPublicFeedbackFormAction } from "@/server/feedback-actions";

import { PublicFeedbackForm } from "../_components/public-feedback-form";

export const dynamic = "force-dynamic";

interface SpeakerFeedbackPageProps {
  params: Promise<{ eventId: string }>;
}

export async function generateMetadata({ params }: SpeakerFeedbackPageProps): Promise<Metadata> {
  const { eventId } = await params;
  const res = await getPublicFeedbackFormAction(eventId, "speaker");

  if (!res.success || !res.data) {
    return {
      title: "Speaker Feedback | GDG Jakarta",
      description: "Share your speaker experience feedback with Google Developer Group (GDG) Jakarta.",
    };
  }

  return {
    title: `${res.data.form.title} — ${res.data.event.title} | GDG Jakarta`,
    description:
      res.data.form.description ||
      `Share your speaker feedback for ${res.data.event.title} with Google Developer Group (GDG) Jakarta.`,
  };
}

export default async function SpeakerFeedbackPage({ params }: SpeakerFeedbackPageProps) {
  const { eventId } = await params;
  const res = await getPublicFeedbackFormAction(eventId, "speaker");

  if (!res.success || !res.data || !res.data.form.enabled) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <Card>
          <CardHeader className="items-center text-center">
            <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <MessageSquareOff className="size-6" />
            </div>
            <Badge variant="secondary" className="mb-1">
              Speaker Feedback
            </Badge>
            <CardTitle className="break-words">
              {!res.success || !res.data ? "Feedback Form Unavailable" : "Feedback Form Closed"}
            </CardTitle>
            <CardDescription className="max-w-md break-words">
              {!res.success || !res.data
                ? res.error || "We could not find the speaker feedback form for this event."
                : `Speaker feedback for ${res.data.event.title} is currently closed. Thank you for speaking at GDG Jakarta!`}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center pb-6">
            <Button asChild variant="outline">
              <Link href={`/events/${eventId}`}>
                <ArrowLeft className="mr-2 size-4" />
                Return to Event Page
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <PublicFeedbackForm payload={res.data} />;
}
