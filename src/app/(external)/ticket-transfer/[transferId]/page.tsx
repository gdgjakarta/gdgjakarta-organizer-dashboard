import type { Metadata } from "next";

import { TicketTransferClaimView } from "./_components/ticket-transfer-claim-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Claim Ticket Transfer | Google Developer Group Jakarta",
  description: "Claim and sign your transferred event ticket acknowledgement for Google Developer Group (GDG) Jakarta.",
};

interface TicketTransferClaimPageProps {
  params: Promise<{ transferId: string }>;
  searchParams: Promise<{ token?: string }>;
}

export default async function TicketTransferClaimPage({ params, searchParams }: TicketTransferClaimPageProps) {
  const { transferId } = await params;
  const { token } = await searchParams;

  return (
    <div className="min-h-screen bg-muted/30 py-8 px-4 sm:px-6 lg:px-8">
      <TicketTransferClaimView transferId={transferId} token={token ?? ""} />
    </div>
  );
}
