import { notFound } from "next/navigation";

import type { Metadata } from "next";

import { getTicketTransferVerificationAction } from "@/server/ticket-transfer-actions";

import { TicketTransferVerifyView } from "./_components/ticket-transfer-verify-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verify Ticket Transfer Document | Google Developer Group Jakarta",
  description:
    "Verify the authenticity and SHA-256 cryptographic integrity of a Google Developer Group (GDG) Jakarta ticket transfer acknowledgement PDF.",
};

interface TicketTransferVerifyPageProps {
  params: Promise<{ transferId: string }>;
}

export default async function TicketTransferVerifyPage({ params }: TicketTransferVerifyPageProps) {
  const { transferId } = await params;
  if (!transferId) {
    notFound();
  }

  const res = await getTicketTransferVerificationAction(transferId);
  if (!res.success || !res.verification) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md rounded-lg border border-destructive/30 bg-destructive/5 p-6">
          <h1 className="text-xl font-bold text-destructive">Transfer Record Not Found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {res.error || "This ticket transfer verification record could not be found or is no longer active."}
          </p>
          <p className="mt-4 text-xs text-muted-foreground">
            Please reach out to the Google Developer Group (GDG) Jakarta team at info@gdgjakarta.org for assistance.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted/30 py-8 px-4 sm:px-6 lg:px-8">
      <TicketTransferVerifyView verification={res.verification} />
    </div>
  );
}
