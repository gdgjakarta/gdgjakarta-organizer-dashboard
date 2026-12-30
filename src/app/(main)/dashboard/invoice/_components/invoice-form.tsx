import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { ClientSelector } from "./client-selector";
import { InvoiceAdjustments } from "./invoice-adjustments";
import { InvoiceDetails } from "./invoice-details";
import { InvoiceItems } from "./invoice-items";

export function InvoiceForm() {
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-xl bg-card p-4 shadow-xs">
      <Tabs defaultValue="invoice" className="min-w-0">
        <div className="scrollbar-none tabs-scroll-fade w-full max-w-full overflow-x-auto pb-1">
          <TabsList className="inline-flex w-max min-w-full sm:w-full">
            <TabsTrigger value="invoice" className="shrink-0">
              Invoice
            </TabsTrigger>
            <TabsTrigger value="payment" className="shrink-0">
              Payment
            </TabsTrigger>
            <TabsTrigger value="business" className="shrink-0">
              Business
            </TabsTrigger>
          </TabsList>
        </div>
      </Tabs>

      <InvoiceDetails />

      <Separator />

      <ClientSelector />

      <Separator />

      <InvoiceItems />

      <Separator />

      <InvoiceAdjustments />
    </div>
  );
}
