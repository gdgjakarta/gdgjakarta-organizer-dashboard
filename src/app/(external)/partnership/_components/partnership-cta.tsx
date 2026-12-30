"use client";

import { useEffect, useState } from "react";

import { Check, Copy, ExternalLink, HelpCircle, Mail, Phone, Send, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { usePartnershipContent } from "@/lib/content/hooks";
import { type EventTokenContext, hasEventTokens, resolveEventTokens } from "@/lib/content/token-resolver";
import { fetchBevyEventDetailForSpotlightAction } from "@/server/bevy-actions";

function InstagramIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

export function PartnershipCta() {
  const { content, loading: contentLoading } = usePartnershipContent();
  const contact = content.contact;
  const officialEmail = contact.contactEmail || "hello@gdgjakarta.org";
  const instagramUrl = contact.instagramUrl || "https://instagram.com/gdgjakarta";
  const featuredEventTitle = content.devfest.title || "Featured Event";

  const [eventContext, setEventContext] = useState<EventTokenContext>({
    title: content.devfest.title || "DevFest Jakarta 2026",
    formattedDate: "Sun, 1 Nov 2026",
    formattedHours: "09:00 - 18:00 WIB",
    venueName: "Jakarta, Indonesia",
    totalCapacity: "1,500+",
  });
  const [eventLoading, setEventLoading] = useState(true);

  useEffect(() => {
    if (contentLoading) return;
    if (!content.devfest.eventId) {
      setEventContext({
        title: content.devfest.title || "DevFest Jakarta 2026",
        formattedDate: "Sun, 1 Nov 2026",
        formattedHours: "09:00 - 18:00 WIB",
        venueName: "Jakarta, Indonesia",
        totalCapacity: "1,500+",
      });
      setEventLoading(false);
      return;
    }
    let isCancelled = false;
    setEventLoading(true);
    fetchBevyEventDetailForSpotlightAction(content.devfest.eventId)
      .then((res) => {
        if (!isCancelled && res.success && res.data) {
          setEventContext({
            title: res.data.title || content.devfest.title || "Featured Event",
            formattedDate: res.data.formattedDate || "Coming Soon",
            formattedHours: res.data.formattedHours || "Full Day",
            venueName: res.data.venueName || "Jakarta, Indonesia",
            venueAddress: res.data.venueAddress || "",
            totalCapacity: res.data.totalCapacity || "1,500+",
            totalAttendees: res.data.totalAttendees || 0,
          });
        }
      })
      .catch((err) => {
        console.warn("[PartnershipCta] Failed to fetch event details for FAQ tokenization:", err);
      })
      .finally(() => {
        if (!isCancelled) setEventLoading(false);
      });
    return () => {
      isCancelled = true;
    };
  }, [contentLoading, content.devfest.eventId, content.devfest.title]);

  const isResolvingTokens = contentLoading || eventLoading;

  const [copied, setCopied] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [contactName, setContactName] = useState("");
  const [selectedInterest, setSelectedInterest] = useState(
    contact.interestOptions?.[0] || `${featuredEventTitle} - Sponsorship Tier`,
  );
  const [message, setMessage] = useState("");

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(officialEmail);
      setCopied(true);
      toast.success("Email copied to clipboard!", {
        description: `${officialEmail} is ready to paste into your mail app.`,
      });
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("Could not copy automatically", {
        description: `Please email us directly at ${officialEmail}`,
      });
    }
  };

  const handleLaunchEmail = (e: React.FormEvent) => {
    e.preventDefault();
    const subject = `[Partnership Inquiry] ${companyName ? `${companyName} x ` : ""}GDG Jakarta (${selectedInterest})`;
    const bodyLines = [
      "Hi GDG Jakarta Team,",
      "",
      "We are interested in collaborating with GDG Jakarta and receiving the sponsorship proposal deck.",
      "",
      `Company / Organization: ${companyName || "-"}`,
      `Contact Person: ${contactName || "-"}`,
      `Interest Area: ${selectedInterest}`,
      "",
      `Message / Details:`,
      message || `Please share your ${featuredEventTitle} sponsorship deck and packages.`,
      "",
      "Best regards,",
      contactName || "Prospective Partner",
    ];

    const mailtoUrl = `mailto:${officialEmail}?subject=${encodeURIComponent(
      subject,
    )}&body=${encodeURIComponent(bodyLines.join("\n"))}`;

    window.location.href = mailtoUrl;
    toast.success("Opening your mail application...", {
      description: `Drafting proposal inquiry to ${officialEmail}`,
    });
  };

  const interestOptions =
    contact.interestOptions && contact.interestOptions.length > 0
      ? contact.interestOptions
      : [
          `${featuredEventTitle} - Diamond`,
          `${featuredEventTitle} - Platinum`,
          `${featuredEventTitle} - Gold`,
          `${featuredEventTitle} - Silver`,
          "Road to DevFest Workshop Series Co-Host",
          "Brand-Led Interactive Activation or Booth",
          "Custom Bespoke Collaboration",
        ];

  return (
    <section id="inquiry" className="container mx-auto px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
      {/* Main CTA Container */}
      <div
        className="relative overflow-hidden rounded-3xl border p-5 shadow-xl sm:rounded-[2.5rem] sm:p-12 lg:p-16"
        style={{
          backgroundColor: "var(--theme-bg-subtle)",
          borderColor: "var(--theme-border)",
        }}
      >
        <div
          className="pointer-events-none absolute -bottom-32 -left-20 size-96 rounded-full opacity-25 blur-3xl"
          style={{
            background: "radial-gradient(circle, var(--theme-primary) 0%, transparent 70%)",
          }}
          aria-hidden="true"
        />

        <div className="relative mx-auto max-w-4xl text-center">
          <div
            className="inline-flex max-w-full items-center gap-2 rounded-full border px-4 py-1.5 font-medium text-xs shadow-xs"
            style={{
              borderColor: "var(--theme-border)",
              backgroundColor: "var(--background)",
              color: "var(--theme-text)",
            }}
          >
            <Sparkles className="size-3.5 shrink-0" style={{ color: "var(--theme-primary)" }} />
            <span>Connect with Our Partnership Team</span>
          </div>

          <h2 className="mt-6 break-words font-extrabold text-2xl text-foreground tracking-tight sm:text-4xl lg:text-5xl">
            {contact.heading || "Let’s Build Something Impactful Together!"}
          </h2>

          <p className="mx-auto mt-4 max-w-2xl text-foreground/80 text-sm leading-relaxed sm:text-base">
            {contact.subheading ||
              "Ready to align your brand with Jakarta’s premier developer community? Drop us an email or send us a DM to receive our complete sponsorship proposal deck."}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button
              asChild
              size="lg"
              className="h-auto min-h-10 max-w-full rounded-full px-5 py-2 whitespace-normal break-all text-center font-semibold shadow-[var(--theme-shadow)] sm:px-6"
              style={{
                backgroundColor: "var(--theme-primary)",
                color: "var(--theme-primary-foreground)",
              }}
            >
              <a href={`mailto:${officialEmail}`} className="gap-2">
                <Mail className="size-4 shrink-0" />
                <span>Email {officialEmail}</span>
              </a>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={handleCopyEmail}
              className="rounded-full border-[var(--theme-border)] bg-background/80 px-5 font-medium backdrop-blur-xs"
            >
              {copied ? (
                <>
                  <Check className="size-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="size-4" />
                  <span>Copy Email</span>
                </>
              )}
            </Button>

            <Button
              asChild
              variant="outline"
              size="lg"
              className="max-w-full rounded-full border-[var(--theme-border)] bg-background/80 px-5"
            >
              <a href={instagramUrl} target="_blank" rel="noopener noreferrer" className="gap-2">
                <InstagramIcon className="size-4 shrink-0" />
                <span>DM @gdgjakarta</span>
                <ExternalLink className="size-3 shrink-0" />
              </a>
            </Button>

            {contact.phoneOrWhatsapp && (
              <Button
                asChild
                variant="outline"
                size="lg"
                className="h-auto min-h-10 max-w-full rounded-full border-[var(--theme-border)] bg-background/80 px-5 py-2 whitespace-normal text-center"
              >
                <a
                  href={`https://wa.me/${contact.phoneOrWhatsapp.replace(/[^0-9]/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gap-2"
                >
                  <Phone className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span className="break-words">
                    {contact.contactPerson
                      ? `Chat with ${contact.contactPerson}`
                      : `WhatsApp: ${contact.phoneOrWhatsapp}`}
                  </span>
                  <ExternalLink className="size-3 shrink-0" />
                </a>
              </Button>
            )}
          </div>
        </div>

        {/* Quick Inquiry Form Box */}
        <div className="relative mx-auto mt-12 max-w-2xl rounded-2xl border bg-background p-4 shadow-md sm:p-8">
          <div className="mb-6">
            <h3 className="font-bold text-foreground text-lg sm:text-xl">Request Sponsorship Proposal Deck</h3>
            <p className="mt-1 text-muted-foreground text-xs sm:text-sm">
              Fill in your details to quickly prepare and draft your partnership inquiry email.
            </p>
          </div>

          <form onSubmit={handleLaunchEmail} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 text-left">
                <Label htmlFor="companyName" className="font-semibold text-xs">
                  Company / Organization <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="companyName"
                  placeholder="e.g. Acme Cloud Corp"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5 text-left">
                <Label htmlFor="contactName" className="font-semibold text-xs">
                  Your Name / Role <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="contactName"
                  placeholder="e.g. Alex (DevRel Lead)"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5 text-left">
              <Label htmlFor="interest" className="font-semibold text-xs">
                Area of Collaboration
              </Label>
              <select
                id="interest"
                value={selectedInterest}
                onChange={(e) => setSelectedInterest(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                {interestOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5 text-left">
              <Label htmlFor="message" className="font-semibold text-xs">
                Message or Specific Questions (Optional)
              </Label>
              <Textarea
                id="message"
                placeholder="Tell us about what you'd like to achieve or any questions regarding dates, booth sizes, or proposal details..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={3}
                className="text-xs"
              />
            </div>

            <Button
              type="submit"
              className="w-full gap-2 rounded-xl font-semibold"
              style={{
                backgroundColor: "var(--theme-primary)",
                color: "var(--theme-primary-foreground)",
              }}
            >
              <Send className="size-4" />
              <span>Send Inquiry</span>
            </Button>
          </form>
        </div>

        {/* Sponsor FAQ Accordion */}
        {content.faqs && content.faqs.length > 0 && (
          <div className="mx-auto mt-16 max-w-3xl">
            <div className="mb-6 flex items-center justify-center gap-2 text-center">
              <HelpCircle className="size-4 text-[var(--theme-primary)]" />
              <h3 className="font-bold text-foreground text-lg sm:text-xl">Partnership Frequently Asked Questions</h3>
            </div>

            <Accordion type="single" collapsible className="w-full rounded-2xl border bg-background/80 p-2 shadow-xs">
              {content.faqs.map((faq, i) => {
                const questionPending = isResolvingTokens && hasEventTokens(faq.question);
                const answerPending = isResolvingTokens && hasEventTokens(faq.answer);
                const resolvedQuestion = resolveEventTokens(faq.question, eventContext);
                const resolvedAnswer = resolveEventTokens(faq.answer, eventContext);

                return (
                  <AccordionItem
                    key={faq.id || i}
                    value={`faq-${faq.id || i}`}
                    className="border-b px-4 last:border-b-0"
                  >
                    <AccordionTrigger className="text-left font-semibold text-xs hover:no-underline sm:text-sm">
                      {questionPending ? <Skeleton className="h-4 w-64 max-w-full" /> : resolvedQuestion}
                    </AccordionTrigger>
                    <AccordionContent className="text-muted-foreground text-xs leading-relaxed whitespace-pre-line">
                      {answerPending ? (
                        <div className="space-y-1.5" aria-busy="true">
                          <Skeleton className="h-3.5 w-full" />
                          <Skeleton className="h-3.5 w-4/5" />
                        </div>
                      ) : (
                        resolvedAnswer
                      )}
                    </AccordionContent>
                  </AccordionItem>
                );
              })}
            </Accordion>
          </div>
        )}
      </div>
    </section>
  );
}
