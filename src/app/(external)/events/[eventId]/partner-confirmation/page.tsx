import { notFound } from "next/navigation";

import { getFirestoreEventByIdServer } from "@/server/firestore-admin";

import { SponsorConfirmationForm } from "./_components/sponsor-confirmation-form";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ token?: string }>;
}

export default async function SponsorConfirmationPage({ params, searchParams }: PageProps) {
  const { eventId } = await params;
  const { token } = await searchParams;

  const event = await getFirestoreEventByIdServer(String(eventId));
  if (!event) {
    notFound();
  }

  // Verify token matches event's sponsor share token
  const expectedToken = event.sponsor_config?.share_token;
  const isEnabled = event.sponsor_config?.enabled !== false;

  if (!token || !expectedToken || token !== expectedToken || !isEnabled) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md rounded-lg border border-destructive/30 bg-destructive/5 p-6">
          <h1 className="break-words font-bold text-destructive text-xl">
            Invalid or Expired Sponsor Confirmation Link
          </h1>
          <p className="mt-2 text-muted-foreground text-sm">
            This sponsor confirmation form link is invalid, has expired, or sponsor confirmations have been closed by
            the event organizers.
          </p>
          <p className="mt-4 break-words text-muted-foreground text-xs">
            If your organization is partnering with GDG Jakarta for <strong>{event.title}</strong>, please contact the
            organizing team.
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
    speaker_config: _speakerConfig,
    cfp_config: _cfpConfig,
    volunteer_config: _volunteerConfig,
    sponsor_config: rawSponsorConfig,
    ...rest
  } = event;
  const safeEvent = {
    ...rest,
    ...(rawSponsorConfig
      ? {
          sponsor_config: {
            ...rawSponsorConfig,
            share_token: "",
          },
        }
      : {}),
  };

  return (
    <div className="mx-auto max-w-4xl py-8 px-4 sm:px-6 lg:px-8">
      <SponsorConfirmationForm event={safeEvent} token={token} />
    </div>
  );
}
