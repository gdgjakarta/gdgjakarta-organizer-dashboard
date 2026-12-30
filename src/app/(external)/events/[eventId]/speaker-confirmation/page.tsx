import { notFound } from "next/navigation";

import { getFirestoreEventByIdServer } from "@/server/firestore-admin";

import { SpeakerConfirmationForm } from "./_components/speaker-confirmation-form";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ token?: string }>;
}

export default async function SpeakerConfirmationPage({ params, searchParams }: PageProps) {
  const { eventId } = await params;
  const { token } = await searchParams;

  const event = await getFirestoreEventByIdServer(String(eventId));
  if (!event) {
    notFound();
  }

  // Verify token matches event's speaker share token
  const expectedToken = event.speaker_config?.share_token;
  const isEnabled = event.speaker_config?.enabled !== false;

  if (!token || !expectedToken || token !== expectedToken || !isEnabled) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md rounded-lg border border-destructive/30 bg-destructive/5 p-6">
          <h1 className="break-words font-bold text-destructive text-xl">
            Invalid or Expired Speaker Confirmation Link
          </h1>
          <p className="mt-2 text-muted-foreground text-sm">
            This speaker confirmation form link is invalid, has expired, or confirmations have been closed by the event
            organizers.
          </p>
          <p className="mt-4 break-words text-muted-foreground text-xs">
            If you were invited to speak at <strong>{event.title}</strong>, please contact the GDG Jakarta organizing
            team.
          </p>
        </div>
      </div>
    );
  }

  const {
    vouchers: _vouchers,
    webhook_url: _webhookUrl,
    payment_webhook_url: _paymentWebhookUrl,
    printer_config: _printerConfig,
    email_templates: _emailTemplates,
    drive_workspace: _driveWorkspace,
    registration_late_invite_token_hash: _inviteHash,
    sponsor_config: _sponsorConfig,
    cfp_config: _cfpConfig,
    volunteer_config: _volunteerConfig,
    speaker_config: rawSpeakerConfig,
    ...rest
  } = event;
  const safeEvent = {
    ...rest,
    ...(rawSpeakerConfig
      ? {
          speaker_config: {
            ...rawSpeakerConfig,
            share_token: "",
            calendar_webhook_url: undefined,
          },
        }
      : {}),
  };

  return (
    <div className="mx-auto max-w-5xl py-8 px-4 sm:px-6 lg:px-8">
      <SpeakerConfirmationForm event={safeEvent} token={token} />
    </div>
  );
}
