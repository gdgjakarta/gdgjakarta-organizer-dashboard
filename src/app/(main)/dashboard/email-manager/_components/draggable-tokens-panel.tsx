"use client";

import { useEffect, useMemo, useState } from "react";

import { Calendar, Code, FileSpreadsheet, GripVertical, Loader2, Plus, Sparkles, User } from "lucide-react";

import { Shimmer } from "@/components/shimmer";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

import type { CustomPlaceholderDefinition } from "../_types/placeholders";

interface DraggableTokenItem {
  id: string;
  tag: string;
  label: string;
  description: string;
  snippet?: string;
}

export const EVENT_DATA_TOKENS: DraggableTokenItem[] = [
  { id: "event_name", tag: "[[EventName]]", label: "Event Title", description: "Name/title of the published event" },
  { id: "event_date", tag: "[[EventDate]]", label: "Event Date", description: "e.g. Friday, Oct 23, 2026" },
  { id: "event_time", tag: "[[EventTime]]", label: "Event Time", description: "e.g. 10:00 AM" },
  { id: "event_venue", tag: "[[EventVenue]]", label: "Venue Location", description: "Venue name and city" },
  {
    id: "event_venue_url",
    tag: "[[EventVenueUrl]]",
    label: "Venue URL",
    description: "Google Maps or venue directions URL from event data",
  },
  { id: "event_address", tag: "[[EventAddress]]", label: "Venue Address", description: "Full street address" },
  { id: "event_url", tag: "[[EventUrl]]", label: "Event Link", description: "URL to the event details page" },
  {
    id: "slide_templates",
    tag: "[[SlideTemplates]]",
    label: "Slide Decks Block",
    description: "Interactive slide templates action cards for speakers",
  },
  {
    id: "event_banner",
    tag: "[[EventBannerUrl]]",
    label: "Banner Image URL",
    description: "Direct link to event cover banner (1850 × 560 px)",
  },
  { id: "event_desc", tag: "[[EventDescription]]", label: "Description", description: "Brief overview of the event" },
  {
    id: "session_title",
    tag: "[[SessionTitle]]",
    label: "Session Title",
    description: "Speaker session topic or talk title",
  },
  {
    id: "presenter_role",
    tag: "[[PresenterRole]]",
    label: "Presenter / Speaker Role",
    description: "Speaker, Panelist, Facilitator, Mentor, Judge, Moderator, or Host",
  },
  {
    id: "speaker_handbook_url",
    tag: "[[SpeakerHandbookUrl]]",
    label: "Speaker Handbook URL",
    description: "Link to event's interactive Speaker Handbook & Slide Templates",
  },
  {
    id: "vehicle_ticket_url",
    tag: "[[VehicleTicketUrl]]",
    label: "Vehicle Ticket Link",
    description: "Link for vehicle entry or parking pass ticket",
  },
];

export const ATTENDEE_DATA_TOKENS: DraggableTokenItem[] = [
  { id: "name", tag: "[[Name]]", label: "Full Name", description: "Attendee's full name" },
  { id: "first_name", tag: "[[FirstName]]", label: "First Name", description: "Attendee's first name" },
  { id: "last_name", tag: "[[LastName]]", label: "Last Name", description: "Attendee's last name or family name" },
  { id: "email", tag: "[[Email]]", label: "Email Address", description: "Recipient's email address" },
  {
    id: "ticket_type",
    tag: "[[TicketType]]",
    label: "Ticket Category",
    description: "e.g. In-Person Ticket, VIP Pass",
  },
  {
    id: "ticket_code",
    tag: "[[TicketCode]]",
    label: "Ticket / Ref Code",
    description: "e.g. GDG-JKT-89241 or GOOGA263443955",
  },
  {
    id: "attendee_id",
    tag: "[[AttendeeId]]",
    label: "Attendee ID",
    description: "Numeric Bevy Attendee ID (e.g. 2793132)",
  },
  {
    id: "checkin_status",
    tag: "[[CheckinStatus]]",
    label: "Check-in Status",
    description: "Checked In or Not Checked In",
  },
  {
    id: "venue_ticket_url",
    tag: "[[VenueTicketUrl]]",
    label: "Venue Ticket Link",
    description: "Google Drive link to the participant's venue entry pass",
  },
];

export const PREBUILT_HTML_BLOCKS: DraggableTokenItem[] = [
  {
    id: "block_speaker_box",
    tag: "Speaker Session Card",
    label: "Speaker Session Card",
    description: "Highlighted session card featuring session title, date, time, and venue",
    snippet: `<div class="speaker-card" style="background-color: #f8f9fa; border: 2px dashed #4285f4; border-radius: 12px; padding: 20px; margin: 20px 0;">
  <div style="color: #4285f4; font-weight: 600; font-size: 0.85em; text-transform: uppercase; letter-spacing: 1px;">Proposed Session Topic</div>
  <div style="font-size: 1.2em; font-weight: 600; color: #202124; margin: 6px 0 14px 0;">[[SessionTitle]]</div>
  <p style="margin: 4px 0;"><strong>Event:</strong> [[EventName]]</p>
  <p style="margin: 4px 0;"><strong>Date &amp; Time:</strong> [[EventDate]] at [[EventTime]]</p>
  <p style="margin: 4px 0;"><strong>Venue:</strong> [[EventVenue]]</p>
</div>`,
  },
  {
    id: "block_speaker_handbook",
    tag: "Speaker Handbook Box",
    label: "Speaker Handbook Box",
    description: "Highlighted resource link to the GDG Jakarta Speaker Handbook and guidelines",
    snippet: `<div style="background-color: #e8f0fe; border-left: 4px solid #4285f4; border-radius: 4px; padding: 14px 18px; margin: 20px 0;">
  <p style="margin: 0; font-size: 0.9em; color: #1a73e8; line-height: 1.5;">
    📘 <strong>Speaker Resource:</strong> Access the full <a href="[[SpeakerHandbookUrl]]" target="_blank" style="color: #1a73e8; font-weight: 600; text-decoration: underline;">Speaker Handbook &amp; Guidelines</a> anytime for presentation tips, AV setup, and slide templates.
  </p>
</div>`,
  },
  {
    id: "block_event_box",
    tag: "Event Details Card",
    label: "Event Details Card",
    description: "Responsive card displaying date, time, and venue location",
    snippet: `<div class="checklist-box">
  <h3 style="margin-top: 0; color: #4285f4;">📅 [[EventName]]</h3>
  <p style="margin: 6px 0;"><strong>Date & Time:</strong> [[EventDate]] at [[EventTime]]</p>
  <p style="margin: 6px 0;"><strong>Location:</strong> [[EventVenue]]</p>
</div>`,
  },
  {
    id: "block_cta_button",
    tag: "RSVP Action Button",
    label: "RSVP Action Button",
    description: "Google Blue call-to-action button linking to the event page",
    snippet: `<a href="[[EventUrl]]" class="btn">See you at the venue! 🚀</a>`,
  },
  {
    id: "block_info_box",
    tag: "Notice Info Box",
    label: "Notice Info Box",
    description: "Highlighted alert box for important announcements or guidelines",
    snippet: `<div class="info-box">
  <p><strong>Notice:</strong> Please make sure to check in at least 15 minutes before the session starts.</p>
</div>`,
  },
  {
    id: "block_checklist",
    tag: "Checklist Box",
    label: "Checklist Box",
    description: "Important notes and reminders checklist box",
    snippet: `<div class="checklist-box">
  <h3 style="margin-top: 0; color: #4285f4;">📝 Attendee Checklist</h3>
  <div class="checklist-item">
    <div class="icon">✅</div>
    <div class="text">Arrive at least 15 minutes before the scheduled start time.</div>
  </div>
  <div class="checklist-item">
    <div class="icon">💻</div>
    <div class="text">Bring your laptop and charger if participating in hands-on workshops.</div>
  </div>
</div>`,
  },
  {
    id: "block_ticket_badge",
    tag: "Official Ticket Pass Card",
    label: "Official Ticket Pass Card",
    description: "Full dashed ticket card with attendee details and event location",
    snippet: `<div class="ticket-card">
  <div class="ticket-title">Official Entry Pass</div>
  <div class="attendee-name">[[Name]]</div>
  <div class="attendee-id">
    <div>Ref: [[TicketCode]]</div>
    <div style="margin-top: 2px;">ID: [[AttendeeId]]</div>
  </div>
  <div class="details-box">
    <div class="detail-row">
      <span class="detail-icon">📅</span>
      <div>
        <strong>Date</strong><br>
        [[EventDate]]
      </div>
    </div>
    <div class="detail-row">
      <span class="detail-icon">⏰</span>
      <div>
        <strong>Time</strong><br>
        [[EventTime]]
      </div>
    </div>
    <div class="detail-row">
      <span class="detail-icon">📍</span>
      <div>
        <strong>Location</strong><br>
        <a href="[[EventUrl]]" class="location-link" target="_blank">[[EventVenue]]</a>
      </div>
    </div>
  </div>
</div>`,
  },
  {
    id: "block_footer_bubble",
    tag: "Footer Bubble Logo",
    label: "Footer Bubble Logo",
    description: "GDG Jakarta bubble logo footer block",
    snippet: `<div class="center">
  <div class="footer">
    <img alt="GDG Jakarta" src="https://assets.gdgjakarta.org/gdg-jakarta/logo/gdg-sign-bubble-transparent.png" style="width: 113px; height: auto;" />
  </div>
</div>`,
  },
];

interface DraggableTokensPanelProps {
  onInsertToken: (tokenOrSnippet: string) => void;
  sheetTokens?: string[];
  isLoadingSheetTokens?: boolean;
  customEventTokens?: CustomPlaceholderDefinition[];
  customAttendeeTokens?: CustomPlaceholderDefinition[];
  onOpenAddPlaceholder?: (category: "event" | "attendee") => void;
  className?: string;
  hideAttendeeTokens?: boolean;
  hideSheetTokens?: boolean;
  hideBlocks?: boolean;
  defaultTab?: "event" | "attendee" | "sheet" | "blocks";
}

export function DraggableTokensPanel({
  onInsertToken,
  sheetTokens = [],
  isLoadingSheetTokens = false,
  customEventTokens = [],
  customAttendeeTokens = [],
  onOpenAddPlaceholder,
  className,
  hideAttendeeTokens = false,
  hideSheetTokens = false,
  hideBlocks = false,
  defaultTab = "event",
}: DraggableTokensPanelProps) {
  const [activeTab, setActiveTab] = useState<string>(defaultTab);

  const validSheetTokens = useMemo(() => {
    return sheetTokens.map((t) => t.trim()).filter((t) => t.length > 0);
  }, [sheetTokens]);

  // When sheet tokens are loaded and available, switch to sheet tab automatically
  useEffect(() => {
    if (!hideSheetTokens && validSheetTokens.length > 0) {
      setActiveTab("sheet");
    }
  }, [validSheetTokens.length, hideSheetTokens]);

  const handleDragStart = (e: React.DragEvent<HTMLElement>, content: string) => {
    e.dataTransfer.setData("text/plain", content);
    e.dataTransfer.effectAllowed = "copy";
  };

  const hasSheetTokens = !hideSheetTokens && (validSheetTokens.length > 0 || isLoadingSheetTokens);

  // Compute number of visible tabs for dynamic grid
  const visibleTabsCount = 1 + (!hideAttendeeTokens ? 1 : 0) + (hasSheetTokens ? 1 : 0) + (!hideBlocks ? 1 : 0);

  const getGridColsClass = (count: number) => {
    if (count === 4) return "sm:grid-cols-4";
    if (count === 3) return "sm:grid-cols-3";
    if (count === 2) return "sm:grid-cols-2";
    return "sm:grid-cols-1";
  };

  return (
    <div className={cn("flex min-w-0 flex-col rounded-lg border bg-card/60 p-3 shadow-xs", className)}>
      <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1.5">
          <Sparkles className="size-4 shrink-0 text-amber-500" />
          <span className="font-semibold text-foreground text-xs tracking-tight">Template Tokens &amp; Components</span>
        </div>
        <span className="text-[11px] text-muted-foreground">Drag &amp; drop into editor or click to insert</span>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full min-w-0">
        <div className="w-full max-w-full overflow-x-auto scrollbar-none tabs-scroll-fade pb-1">
          <TabsList
            className={cn(
              "inline-flex h-9 w-max min-w-full justify-start sm:grid sm:h-8 sm:w-full",
              getGridColsClass(visibleTabsCount),
            )}
          >
            <TabsTrigger value="event" className="shrink-0 flex-none whitespace-nowrap gap-1 px-2.5 text-[11px]">
              <Calendar className="size-3 text-sky-500" />
              Event Data
              {customEventTokens.length > 0 && (
                <Badge variant="secondary" className="h-4 px-1 font-normal text-[9px]">
                  +{customEventTokens.length}
                </Badge>
              )}
            </TabsTrigger>
            {!hideAttendeeTokens && (
              <TabsTrigger value="attendee" className="shrink-0 flex-none whitespace-nowrap gap-1 px-2.5 text-[11px]">
                <User className="size-3 text-emerald-500" />
                Attendee Data
                {customAttendeeTokens.length > 0 && (
                  <Badge variant="secondary" className="h-4 px-1 font-normal text-[9px]">
                    +{customAttendeeTokens.length}
                  </Badge>
                )}
              </TabsTrigger>
            )}
            {hasSheetTokens && (
              <TabsTrigger value="sheet" className="shrink-0 flex-none whitespace-nowrap gap-1 px-2.5 text-[11px]">
                <FileSpreadsheet className="size-3 text-teal-500" />
                Sheet Data
                {validSheetTokens.length > 0 && (
                  <Badge variant="secondary" className="h-4 px-1 font-normal text-[9px]">
                    {validSheetTokens.length}
                  </Badge>
                )}
              </TabsTrigger>
            )}
            {!hideBlocks && (
              <TabsTrigger value="blocks" className="shrink-0 flex-none whitespace-nowrap gap-1 px-2.5 text-[11px]">
                <Code className="size-3 text-indigo-500" />
                HTML Blocks
              </TabsTrigger>
            )}
          </TabsList>
        </div>

        {/* Tab 1: Event Data Tokens */}
        <TabsContent value="event" className="mt-2.5 space-y-2">
          <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:grid-cols-4">
            {EVENT_DATA_TOKENS.map((token) => (
              <button
                type="button"
                key={token.id}
                draggable
                onDragStart={(e) => handleDragStart(e, token.tag)}
                onClick={() => onInsertToken(token.tag)}
                title={`${token.description} (Drag to editor or click to insert)`}
                className="group flex cursor-grab items-center gap-1.5 rounded-md border border-sky-500/20 bg-sky-500/5 px-2 py-1.5 text-left transition-all hover:border-sky-500/40 hover:bg-sky-500/10 active:cursor-grabbing"
              >
                <GripVertical className="size-3 text-sky-500/50 group-hover:text-sky-500" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold text-[11px] text-sky-700 dark:text-sky-300">
                    {token.label}
                  </span>
                  <span className="truncate font-mono text-[9px] text-muted-foreground">{token.tag}</span>
                </div>
              </button>
            ))}

            {customEventTokens.map((token) => {
              const tag = `[[${token.key}]]`;
              return (
                <button
                  type="button"
                  key={`custom_event_${token.key}`}
                  draggable
                  onDragStart={(e) => handleDragStart(e, tag)}
                  onClick={() => onInsertToken(tag)}
                  title={`${token.description || token.label} (Custom Event Token - Drag or click to insert)`}
                  className="group flex cursor-grab items-center gap-1.5 rounded-md border border-sky-500/35 bg-sky-500/10 px-2 py-1.5 text-left transition-all hover:border-sky-500/60 hover:bg-sky-500/15 active:cursor-grabbing"
                >
                  <GripVertical className="size-3 text-sky-600/50 group-hover:text-sky-600 dark:text-sky-400" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="truncate font-semibold text-[11px] text-sky-700 dark:text-sky-300">
                        {token.label}
                      </span>
                      <Badge
                        variant="outline"
                        className="h-3.5 px-1 font-normal text-[8px] border-sky-500/40 text-sky-600 dark:text-sky-400"
                      >
                        Custom
                      </Badge>
                    </div>
                    <span className="truncate font-mono text-[9px] text-muted-foreground">{tag}</span>
                  </div>
                </button>
              );
            })}

            {onOpenAddPlaceholder && (
              <button
                type="button"
                onClick={() => onOpenAddPlaceholder("event")}
                className="flex items-center justify-center gap-1.5 rounded-md border border-dashed border-sky-500/40 bg-sky-500/5 px-2 py-1.5 text-xs text-sky-700 hover:bg-sky-500/10 dark:text-sky-300 transition-colors"
              >
                <Plus className="size-3.5" />
                <span className="text-[11px] font-medium">Add Event Token</span>
              </button>
            )}
          </div>
        </TabsContent>

        {/* Tab 2: Attendee Data Tokens */}
        {!hideAttendeeTokens && (
          <TabsContent value="attendee" className="mt-2.5 space-y-2">
            <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:grid-cols-3">
              {ATTENDEE_DATA_TOKENS.map((token) => (
                <button
                  type="button"
                  key={token.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, token.tag)}
                  onClick={() => onInsertToken(token.tag)}
                  title={`${token.description} (Drag to editor or click to insert)`}
                  className="group flex cursor-grab items-center gap-1.5 rounded-md border border-emerald-500/20 bg-emerald-500/5 px-2 py-1.5 text-left transition-all hover:border-emerald-500/40 hover:bg-emerald-500/10 active:cursor-grabbing"
                >
                  <GripVertical className="size-3 text-emerald-500/50 group-hover:text-emerald-500" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-semibold text-[11px] text-emerald-700 dark:text-emerald-300">
                      {token.label}
                    </span>
                    <span className="truncate font-mono text-[9px] text-muted-foreground">{token.tag}</span>
                  </div>
                </button>
              ))}

              {customAttendeeTokens.map((token) => {
                const tag = `[[${token.key}]]`;
                return (
                  <button
                    type="button"
                    key={`custom_attendee_${token.key}`}
                    draggable
                    onDragStart={(e) => handleDragStart(e, tag)}
                    onClick={() => onInsertToken(tag)}
                    title={`${token.description || token.label} (Custom Attendee Token - Drag or click to insert)`}
                    className="group flex cursor-grab items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-1.5 text-left transition-all hover:border-emerald-500/60 hover:bg-emerald-500/15 active:cursor-grabbing"
                  >
                    <GripVertical className="size-3 text-emerald-600/50 group-hover:text-emerald-600 dark:text-emerald-400" />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="truncate font-semibold text-[11px] text-emerald-700 dark:text-emerald-300">
                          {token.label}
                        </span>
                        <Badge
                          variant="outline"
                          className="h-3.5 px-1 font-normal text-[8px] border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                        >
                          Custom
                        </Badge>
                      </div>
                      <span className="truncate font-mono text-[9px] text-muted-foreground">{tag}</span>
                    </div>
                  </button>
                );
              })}

              {onOpenAddPlaceholder && (
                <button
                  type="button"
                  onClick={() => onOpenAddPlaceholder("attendee")}
                  className="flex items-center justify-center gap-1.5 rounded-md border border-dashed border-emerald-500/40 bg-emerald-500/5 px-2 py-1.5 text-xs text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300 transition-colors"
                >
                  <Plus className="size-3.5" />
                  <span className="text-[11px] font-medium">Add Attendee Token</span>
                </button>
              )}
            </div>
          </TabsContent>
        )}

        {/* Tab 3: Sheet Data Column Tokens */}
        {hasSheetTokens && (
          <TabsContent value="sheet" className="mt-2.5 space-y-1.5">
            {isLoadingSheetTokens && (
              <div
                className="grid grid-cols-2 gap-2 py-2 sm:grid-cols-3 md:grid-cols-4"
                role="status"
                aria-busy="true"
                aria-label="Loading column titles from sheet"
              >
                <Shimmer className="h-7 w-full" />
                <Shimmer className="h-7 w-full" />
                <Shimmer className="h-7 w-full" />
                <Shimmer className="h-7 w-full" />
              </div>
            )}
            {!isLoadingSheetTokens && validSheetTokens.length === 0 && (
              <div className="py-3 text-center text-muted-foreground text-xs">
                No non-empty column titles found in the configured row position.
              </div>
            )}
            {!isLoadingSheetTokens && validSheetTokens.length > 0 && (
              <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4">
                {validSheetTokens.map((title) => {
                  const tag = `[[${title}]]`;
                  return (
                    <button
                      type="button"
                      key={title}
                      draggable
                      onDragStart={(e) => handleDragStart(e, tag)}
                      onClick={() => onInsertToken(tag)}
                      title={`Insert ${tag} (Drag to editor or click to insert)`}
                      className="group flex cursor-grab items-center gap-1.5 rounded-md border border-teal-500/25 bg-teal-500/10 px-2 py-1.5 text-left transition-all hover:border-teal-500/50 hover:bg-teal-500/15 active:cursor-grabbing"
                    >
                      <GripVertical className="size-3 text-teal-600/50 group-hover:text-teal-600 dark:text-teal-400" />
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-semibold text-[11px] text-teal-700 dark:text-teal-300">
                          {title}
                        </span>
                        <span className="truncate font-mono text-[9px] text-muted-foreground">{tag}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </TabsContent>
        )}

        {/* Tab 4: Pre-built HTML Blocks */}
        {!hideBlocks && (
          <TabsContent value="blocks" className="mt-2.5 space-y-1.5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {PREBUILT_HTML_BLOCKS.map((block) => (
                <button
                  type="button"
                  key={block.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, block.snippet || block.tag)}
                  onClick={() => onInsertToken(block.snippet || block.tag)}
                  title={`${block.description} (Drag to editor or click to insert)`}
                  className="group flex cursor-grab items-center gap-2 rounded-md border border-indigo-500/20 bg-indigo-500/5 px-2.5 py-2 text-left transition-all hover:border-indigo-500/40 hover:bg-indigo-500/10 active:cursor-grabbing"
                >
                  <GripVertical className="size-3.5 text-indigo-500/50 group-hover:text-indigo-500" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-[11px] text-indigo-700 dark:text-indigo-300">
                        {block.label}
                      </span>
                      <Badge variant="outline" className="px-1 py-0 text-[9px]">
                        HTML
                      </Badge>
                    </div>
                    <span className="text-[10px] text-muted-foreground">{block.description}</span>
                  </div>
                </button>
              ))}
            </div>
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
