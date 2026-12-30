import Link from "next/link";

import { ArrowLeft, MessageSquareOff } from "lucide-react";
import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPublicFeedbackFormAction } from "@/server/feedback-actions";

import { PublicFeedbackForm } from "./_components/public-feedback-form";

export const dynamic = "force-dynamic";

interface AttendeeFeedbackPageProps {
  params: Promise<{ eventId: string }>;
}

export async function generateMetadata({ params }: AttendeeFeedbackPageProps): Promise<Metadata> {
  const { eventId } = await params;
  const res = await getPublicFeedbackFormAction(eventId, "attendee");

  if (!res.success || !res.data) {
    return {
      title: "Event Feedback | GDG Jakarta",
      description: "Share your feedback for this Google Developer Group (GDG) Jakarta event.",
    };
  }

  return {
    title: `${res.data.form.title} — ${res.data.event.title} | GDG Jakarta`,
    description:
      res.data.form.description ||
      `Share your attendee feedback for ${res.data.event.title} with Google Developer Group (GDG) Jakarta.`,
  };
}

export default async function AttendeeFeedbackPage({ params }: AttendeeFeedbackPageProps) {
  const { eventId } = await params;
  const res = await getPublicFeedbackFormAction(eventId, "attendee");

  if (!res.success || !res.data || !res.data.form.enabled) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <Card>
          <CardHeader className="items-center text-center">
            <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <MessageSquareOff className="size-6" />
            </div>
            <Badge variant="secondary" className="mb-1">
              Attendee Feedback
            </Badge>
            <CardTitle className="break-words">
              {!res.success || !res.data ? "Feedback Form Unavailable" : "Feedback Form Closed"}
            </CardTitle>
            <CardDescription className="max-w-md break-words">
              {!res.success || !res.data
                ? res.error || "We could not find the feedback form for this event."
                : `Attendee feedback for ${res.data.event.title} is currently closed. Thank you for being part of GDG Jakarta!`}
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
