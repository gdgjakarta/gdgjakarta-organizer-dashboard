"use client";

import { useMemo, useRef, useState } from "react";

import Editor, { type OnMount } from "@monaco-editor/react";
import { Eye, Laptop, Smartphone, Wand2 } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

import type {
  AttendeeDynamicPlaceholders,
  CustomPlaceholderDefinition,
  EventDynamicPlaceholders,
  PublishedEventOption,
} from "../_types/placeholders";
import { DraggableTokensPanel } from "./draggable-tokens-panel";

type EditorInstance = Parameters<OnMount>[0];

interface HtmlEditorPreviewProps {
  value: string;
  onChange: (value: string) => void;
  language?: "html" | "markdown";
  editorTitle?: string;
  editorSubTitle?: string;
  customRender?: (value: string) => string;
  showTokenPanel?: boolean;
  hideSampleDataToggle?: boolean;
  selectedEvent?: PublishedEventOption;
  eventPlaceholders?: EventDynamicPlaceholders;
  attendeePlaceholders?: AttendeeDynamicPlaceholders;
  headerUrl?: string;
  availableTags?: string[];
  isLoadingTags?: boolean;
  sheetSampleData?: Record<string, string>;
  customEventTokens?: CustomPlaceholderDefinition[];
  customAttendeeTokens?: CustomPlaceholderDefinition[];
  onOpenAddPlaceholder?: (category: "event" | "attendee") => void;
  hideAttendeeTokens?: boolean;
  hideSheetTokens?: boolean;
  hideBlocks?: boolean;
}

export function HtmlEditorPreview({
  value,
  onChange,
  language = "html",
  editorTitle = "HTML Source Code",
  editorSubTitle,
  customRender,
  showTokenPanel = true,
  hideSampleDataToggle = false,
  selectedEvent,
  eventPlaceholders,
  attendeePlaceholders,
  headerUrl,
  availableTags = [],
  isLoadingTags = false,
  sheetSampleData,
  customEventTokens,
  customAttendeeTokens,
  onOpenAddPlaceholder,
  hideAttendeeTokens = false,
  hideSheetTokens = false,
  hideBlocks = false,
}: HtmlEditorPreviewProps) {
  const editorRef = useRef<EditorInstance | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { theme } = useTheme();
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const [interpolatePreview, setInterpolatePreview] = useState<boolean>(true);

  const handleEditorDidMount: OnMount = (editor) => {
    editorRef.current = editor;

    // Attach drop event listener on Monaco DOM node to handle HTML5 drop seamlessly
    const domNode = editor.getDomNode();
    if (domNode) {
      domNode.addEventListener("dragover", (e: DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer) {
          e.dataTransfer.dropEffect = "copy";
        }
      });

      domNode.addEventListener("drop", (e: DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const text = e.dataTransfer?.getData("text/plain");
        if (!text) return;

        const target = editor.getTargetAtClientPoint(e.clientX, e.clientY);
        if (target?.position) {
          editor.executeEdits("drop-token", [
            {
              range: {
                startLineNumber: target.position.lineNumber,
                startColumn: target.position.column,
                endLineNumber: target.position.lineNumber,
                endColumn: target.position.column,
              },
              text,
              forceMoveMarkers: true,
            },
          ]);
          editor.focus();
        } else {
          insertContent(text);
        }
      });
    }
  };

  const insertContent = (content: string) => {
    const selection = editorRef.current?.getSelection();
    if (!selection) return;

    const op = {
      range: selection,
      text: content,
      forceMoveMarkers: true,
    };

    editorRef.current?.executeEdits("insert-token", [op]);
    editorRef.current?.focus();
  };

  const formatDocument = () => {
    editorRef.current?.getAction("editor.action.formatDocument")?.run();
  };

  // Live rendered HTML with simulated or real event values
  const renderedHtml = useMemo(() => {
    if (customRender) {
      return customRender(value);
    }

    if (!interpolatePreview) return value;

    let result = value;

    // 1. Interpolate all event placeholders (standard + custom)
    if (eventPlaceholders) {
      if (!eventPlaceholders.VehicleTicketUrl.trim()) {
        result = result.replace(
          /<div\s+class=["']detail-row["'][^>]*>\s*<span\s+class=["']detail-icon["'][^>]*>\s*🚗\s*<\/span>[\s\S]*?\[\[\s*VehicleTicketUrl\s*\]\][\s\S]*?<\/div>\s*<\/div>/gi,
          "",
        );
      }
      for (const [key, val] of Object.entries(eventPlaceholders)) {
        if (val !== undefined && val !== null) {
          const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          result = result.replace(new RegExp(`\\[\\[\\s*${escaped}\\s*\\]\\]`, "gi"), String(val));
        }
      }
    } else {
      const eventName = selectedEvent?.title ?? "DevFest Jakarta 2026";
      const eventDate = selectedEvent?.formattedDate ?? "Friday, Oct 23, 2026";
      const eventTime = selectedEvent?.formattedTime ?? "10:00 AM - 05:00 PM";
      const eventVenue = selectedEvent?.venueName ?? "Jakarta Convention Center";
      const eventVenueUrl = selectedEvent?.venueUrl ?? "https://maps.google.com/?q=Jakarta+Convention+Center";
      const eventAddress = selectedEvent?.venueAddress ?? "Jl. Gatot Subroto, Jakarta";
      const eventUrl = selectedEvent?.url ?? "https://gdg.community.dev/gdg-jakarta/";
      const eventBannerUrl =
        headerUrl ??
        selectedEvent?.bannerUrl ??
        "https://assets.gdgjakarta.org/gdg-jakarta/email-header/gdg-jakarta-emailheaders-1244x388-blue.png";
      const eventDesc =
        selectedEvent?.descriptionShort ?? "Join the largest Google developer community conference in Jakarta!";
      const sessionTitle = "Keynote: Building Production AI Agents with Gemini";
      const vehicleTicketUrl = "https://drive.google.com/file/d/sample-vehicle-ticket/view";
      const speakerHandbookUrl = selectedEvent?.id
        ? `https://gdgjakarta.com/events/${selectedEvent.id}/speaker-handbook`
        : "https://gdgjakarta.com/speaker-handbook";

      result = result
        .replace(/\[\[EventName\]\]/g, eventName)
        .replace(/\[\[EventDate\]\]/g, eventDate)
        .replace(/\[\[EventTime\]\]/g, eventTime)
        .replace(/\[\[EventVenue\]\]/g, eventVenue)
        .replace(/\[\[EventVenueUrl\]\]/g, eventVenueUrl)
        .replace(/\[\[VenueGuideUrl\]\]/g, eventVenueUrl)
        .replace(/\[\[EventAddress\]\]/g, eventAddress)
        .replace(/\[\[EventUrl\]\]/g, eventUrl)
        .replace(/\[\[EventBannerUrl\]\]/g, eventBannerUrl)
        .replace(/\[\[EventDescription\]\]/g, eventDesc)
        .replace(/\[\[SessionTitle\]\]/g, sessionTitle)
        .replace(/\[\[VehicleTicketUrl\]\]/g, vehicleTicketUrl)
        .replace(/\[\[SpeakerHandbookUrl\]\]/g, speakerHandbookUrl)
        .replace(/\[\[PresenterRole\]\]/g, "Speaker");
    }

    if (headerUrl) {
      result = result.replace(/\[\[EventBannerUrl\]\]/g, headerUrl);
    }

    // 2. Interpolate all attendee placeholders (standard + custom)
    if (attendeePlaceholders) {
      for (const [key, val] of Object.entries(attendeePlaceholders)) {
        if (val !== undefined && val !== null) {
          const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          result = result.replace(new RegExp(`\\[\\[\\s*${escaped}\\s*\\]\\]`, "gi"), String(val));
        }
      }
    } else {
      result = result
        .replace(/\[\[Name\]\]/g, "Budi Santoso")
        .replace(/\[\[FirstName\]\]/g, "Budi")
        .replace(/\[\[LastName\]\]/g, "Santoso")
        .replace(/\[\[Email\]\]/g, "budi.santoso@example.com")
        .replace(/\[\[TicketType\]\]/g, "In-Person Pass (Free)")
        .replace(/\[\[CheckinStatus\]\]/g, "Checked In");
    }

    // 3. Interpolate sheet sample data if available
    if (sheetSampleData && Object.keys(sheetSampleData).length > 0) {
      for (const [tag, sampleVal] of Object.entries(sheetSampleData)) {
        if (sampleVal) {
          const escapedTag = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          result = result.replace(new RegExp(`\\[\\[\\s*${escapedTag}\\s*\\]\\]`, "gi"), sampleVal);
        }
      }
    }

    return result;
  }, [
    value,
    customRender,
    interpolatePreview,
    selectedEvent,
    eventPlaceholders,
    attendeePlaceholders,
    headerUrl,
    sheetSampleData,
  ]);

  return (
    <div className="flex w-full flex-col space-y-4">
      {/* Draggable Template Tokens & Component Blocks */}
      {showTokenPanel && (
        <DraggableTokensPanel
          onInsertToken={insertContent}
          sheetTokens={availableTags}
          isLoadingSheetTokens={isLoadingTags}
          customEventTokens={customEventTokens}
          customAttendeeTokens={customAttendeeTokens}
          onOpenAddPlaceholder={onOpenAddPlaceholder}
          hideAttendeeTokens={hideAttendeeTokens}
          hideSheetTokens={hideSheetTokens}
          hideBlocks={hideBlocks}
        />
      )}

      {/* Editor & Preview Grid */}
      <div className="grid min-h-160 grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Monaco Code Editor */}
        <div
          ref={containerRef}
          className="flex h-full flex-col overflow-hidden rounded-md border focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Label className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                {editorTitle}
              </Label>
              <span className="text-[10px] text-muted-foreground">
                {editorSubTitle ?? (language === "markdown" ? "(Markdown & HTML syntax)" : "(Drop tokens anywhere)")}
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 shrink-0 gap-1.5 px-2 text-xs"
              onClick={formatDocument}
            >
              <Wand2 className="size-3.5" />
              Format Code
            </Button>
          </div>
          <div className="relative h-full min-h-160 flex-1">
            <Editor
              height="100%"
              defaultLanguage={language}
              language={language}
              value={value}
              keepCurrentModel
              onChange={(val) => onChange(val || "")}
              onMount={handleEditorDidMount}
              theme={theme === "dark" ? "vs-dark" : "light"}
              options={{
                fontFamily: "'Cascadia Code', Consolas, 'Courier New', monospace",
                fontLigatures: true,
                minimap: { enabled: false },
                wordWrap: "on",
                formatOnPaste: true,
                formatOnType: true,
                tabSize: 2,
                fontSize: 13,
                padding: { top: 16 },
                scrollBeyondLastLine: false,
                dragAndDrop: false,
                dropIntoEditor: { enabled: false },
              }}
            />
          </div>
        </div>

        {/* Live Preview Panel */}
        <div className="flex h-full flex-col overflow-hidden rounded-md border bg-muted/20">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Label className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                Live Preview
              </Label>
              {!hideSampleDataToggle && (
                <Button
                  type="button"
                  variant={interpolatePreview ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setInterpolatePreview(!interpolatePreview)}
                  className="h-6 gap-1 px-2 text-[11px]"
                  title="Toggle real interpolated values versus raw placeholder tags"
                >
                  <Eye className="size-3" />
                  <span>{interpolatePreview ? "Sample Data" : "Raw Tags"}</span>
                </Button>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1 rounded-md border bg-background/50 p-0.5">
              <Button
                type="button"
                variant={previewDevice === "desktop" ? "secondary" : "ghost"}
                size="sm"
                className="h-6 gap-1 px-2 text-xs"
                onClick={() => setPreviewDevice("desktop")}
              >
                <Laptop className="size-3" />
                Desktop
              </Button>
              <Button
                type="button"
                variant={previewDevice === "mobile" ? "secondary" : "ghost"}
                size="sm"
                className="h-6 gap-1 px-2 text-xs"
                onClick={() => setPreviewDevice("mobile")}
              >
                <Smartphone className="size-3" />
                Mobile
              </Button>
            </div>
          </div>
          <div className="relative flex h-full flex-1 items-center justify-center overflow-auto bg-muted/10 p-2 sm:p-4">
            <div
              className={cn(
                "relative h-full min-h-160 w-full overflow-hidden rounded-md border bg-white shadow-xs transition-all duration-200",
                previewDevice === "mobile" && "max-w-95 rounded-2xl border-2 shadow-md",
              )}
            >
              <iframe
                srcDoc={renderedHtml}
                className="absolute inset-0 h-full w-full border-0 bg-white"
                title="Email Preview"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
