"use client";

import { useEffect, useMemo, useState, useTransition } from "react";

import {
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Laptop,
  Loader2,
  Mail,
  MapPin,
  Mic,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shirt,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Utensils,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { HtmlEditorPreview } from "@/app/(main)/dashboard/email-manager/_components/html-editor-preview";
import { AccessibilityDetailBlock, AccessibilityIndicatorBadge } from "@/components/accessibility-badge";
import { AccessibilityNeedsField } from "@/components/accessibility-needs-field";
import { DatePicker } from "@/components/date-picker";
import { GoogleMapsPinpointDialog } from "@/components/maps/google-maps-pinpoint-dialog";
import { AdjustImageDialog } from "@/components/ui/adjust-image-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { type AccessibilityFields, hasAccessibilityNeeds } from "@/lib/accessibility/schema";
import { isExecutiveOrganizer } from "@/lib/auth-roles";
import type { BevyImageUploadResponse, BevyPersonSearchResult } from "@/lib/bevy/client";
import { SPEAKER_ROLES_CONFIG, type SpeakerRoleKey } from "@/lib/bevy/speakers";
import {
  getDefaultTemplateByKey,
  getDefaultTemplateDataForType,
  interpolateTemplateHtml,
} from "@/lib/events/email-templates";
import {
  DEFAULT_SPEAKER_CUSTOM_SWAGS,
  DEFAULT_SPEAKER_HANDBOOK_MARKDOWN,
  interpolateHandbookVariables,
  renderSlideTemplatesHtml,
  resolveSpeakerHandbookEventDetails,
  simpleMarkdownToHtml,
} from "@/lib/events/speaker-handbook";
import type {
  EventSpeakerConfig,
  EventSpeakerConfirmation,
  FirestoreEvent,
  SpeakerEcosystemType,
} from "@/lib/firestore/types";
import { SPEAKER_SLIDE_TEMPLATE_PRESETS } from "@/lib/firestore/types";
import { sanitizeHtml, stripHtml } from "@/lib/utils";
import { getBevySpeakerPersonAction, searchBevyPersonsAction } from "@/server/bevy-actions";
import {
  addManualSpeakerConfirmationAction,
  deleteSpeakerConfirmationAction,
  getEventSpeakerConfirmationsAction,
  getExistingEventSlideTemplateOptionsAction,
  getOrInitEventSpeakerConfigAction,
  regenerateSpeakerShareTokenAction,
  resendSpeakerInvitationAction,
  syncSpeakerConfirmationToBevyAction,
  updateEventSpeakerConfigAction,
  updateEventSpeakerEmailTemplateAction,
  updateSpeakerConfirmationAction,
  uploadSpeakerImageToBevyAction,
} from "@/server/speaker-confirmation-actions";
import { useAuthStore } from "@/stores/auth/auth-provider";

import { SpeakerAppreciationPanel } from "./speaker-appreciation-panel";

const SPEAKER_DIETARY_OPTIONS = ["Vegetarian", "Vegan", "Halal", "Gluten-free", "No-spicy", "None"] as const;
const SPEAKER_CONTACT_CHANNELS = ["Whatsapp", "Telegram", "Email"] as const;

interface DietaryRestrictionsSelectorProps {
  selected: string[];
  onChangeSelected: React.Dispatch<React.SetStateAction<string[]>>;
  otherValue: string;
  onChangeOtherValue: (val: string) => void;
  label?: string;
}

function DietaryRestrictionsSelector({
  selected,
  onChangeSelected,
  otherValue,
  onChangeOtherValue,
  label = "Dietary Restrictions",
}: DietaryRestrictionsSelectorProps) {
  return (
    <div className="space-y-2 sm:col-span-2">
      <Label>{label}</Label>
      <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {SPEAKER_DIETARY_OPTIONS.map((opt) => {
            const isChecked = selected.includes(opt);
            const checkboxId = `dietary-${opt.toLowerCase().replace(/[^a-z0-9]/g, "-")}`;
            return (
              <label
                key={opt}
                htmlFor={checkboxId}
                className="flex cursor-pointer items-center gap-2 rounded p-1 hover:bg-muted/40 transition-colors"
              >
                <Checkbox
                  id={checkboxId}
                  checked={isChecked}
                  onCheckedChange={(checked) => {
                    if (opt === "None") {
                      if (checked) {
                        onChangeSelected(["None"]);
                        onChangeOtherValue("");
                      } else {
                        onChangeSelected([]);
                      }
                    } else {
                      if (checked) {
                        onChangeSelected((prev) => [...prev.filter((d) => d !== "None"), opt]);
                      } else {
                        onChangeSelected((prev) => prev.filter((d) => d !== opt));
                      }
                    }
                  }}
                />
                <span className="text-xs font-normal select-none">{opt}</span>
              </label>
            );
          })}
        </div>

        {/* Other option with free text input */}
        <div className="flex items-center gap-2 pt-1 border-t border-border/50">
          <label htmlFor="dietary-other" className="flex cursor-pointer items-center gap-2 shrink-0">
            <Checkbox
              id="dietary-other"
              checked={Boolean(otherValue.trim())}
              onCheckedChange={(checked) => {
                if (!checked) {
                  onChangeOtherValue("");
                }
              }}
            />
            <span className="text-xs font-normal select-none">Other:</span>
          </label>
          <Input
            value={otherValue}
            onChange={(e) => {
              const val = e.target.value;
              onChangeOtherValue(val);
              if (val.trim()) {
                onChangeSelected((prev) => prev.filter((d) => d !== "None"));
              }
            }}
            placeholder="e.g. Nut allergy, Halal only, Seafood allergy"
            className="h-8 text-xs flex-1"
          />
        </div>
      </div>
    </div>
  );
}

function LinkedInIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 10.9v8.37H9.2V10.9H6.46M7.83 6.22a1.62 1.62 0 0 0-1.62 1.62c0 .9.72 1.62 1.62 1.62a1.62 1.62 0 0 0 1.62-1.62c0-.9-.72-1.62-1.62-1.62Z" />
    </svg>
  );
}

function XTwitterIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function InstagramIcon({ className = "size-3.5" }: { className?: string }) {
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

function WhatsAppIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2m.01 1.67c2.2 0 4.26.86 5.82 2.42a8.225 8.225 0 0 1 2.41 5.83c0 4.54-3.7 8.24-8.24 8.24-1.48 0-2.93-.4-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.196 8.196 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.24-8.24m4.52 11.66c-.25-.13-1.47-.72-1.7-.81-.23-.08-.39-.13-.56.13-.17.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.13-1.06-.39-2.02-1.25-.75-.67-1.26-1.5-1.41-1.75-.15-.25-.02-.39.11-.51.11-.11.25-.29.37-.44.13-.15.17-.25.25-.42.08-.17.04-.31-.02-.44-.06-.13-.56-1.35-.77-1.85-.2-.49-.41-.42-.56-.43-.14-.01-.31-.01-.48-.01-.17 0-.44.06-.67.31-.23.25-.88.86-.88 2.1 0 1.24.9 2.44 1.03 2.61.13.17 1.77 2.71 4.29 3.8.6.26 1.07.41 1.44.53.6.19 1.15.16 1.58.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.07.15-1.18-.06-.11-.22-.18-.47-.3" />
    </svg>
  );
}

function formatLinkedInUrl(raw?: string | null): { url: string; display: string } | null {
  if (!raw?.trim() || raw.trim() === "-") return null;
  const clean = raw.trim();
  let url = clean;
  if (!/^https?:\/\//i.test(url)) {
    if (/^(www\.)?linkedin\.com/i.test(url)) {
      url = `https://${url}`;
    } else {
      url = `https://linkedin.com/in/${url.replace(/^\/+/, "")}`;
    }
  }
  const match = url.match(/linkedin\.com\/in\/([^/?#]+)/i);
  const display = match ? `in/${match[1]}` : clean.replace(/^https?:\/\/(www\.)?linkedin\.com\/?/i, "");
  return { url, display: display || clean };
}

function formatTwitterHandle(raw?: string | null): { url: string; display: string } | null {
  if (!raw?.trim() || raw.trim() === "-") return null;
  const handle = raw
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?(twitter\.com|x\.com)\//i, "")
    .replace(/^@/, "")
    .replace(/\/.*$/, "");
  if (!handle) return null;
  return {
    url: `https://x.com/${handle}`,
    display: `@${handle}`,
  };
}

function formatInstagramHandle(raw?: string | null): { url: string; display: string } | null {
  if (!raw?.trim() || raw.trim() === "-") return null;
  const handle = raw
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "")
    .replace(/^@/, "")
    .replace(/\/.*$/, "");
  if (!handle) return null;
  return {
    url: `https://instagram.com/${handle}`,
    display: `@${handle}`,
  };
}

function formatPortfolioUrl(raw?: string | null): { url: string; display: string } | null {
  if (!raw?.trim() || raw.trim() === "-") return null;
  const clean = raw.trim();
  const url = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
  const display = clean.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
  return { url, display };
}

interface SpeakersTabProps {
  eventId: string | number;
  event: FirestoreEvent;
}

export function SpeakersTab({ eventId, event }: SpeakersTabProps) {
  const user = useAuthStore((s) => s.user);
  const canAddSpeaker = isExecutiveOrganizer(user);
  const [isPending, startTransition] = useTransition();

  const [config, setConfig] = useState<EventSpeakerConfig>(() => ({
    enabled: event.speaker_config?.enabled ?? true,
    share_token: event.speaker_config?.share_token || "",
    auto_send_invitation: event.speaker_config?.auto_send_invitation ?? true,
    handbook_format: event.speaker_config?.handbook_format || "markdown",
    handbook_content: event.speaker_config?.handbook_content || DEFAULT_SPEAKER_HANDBOOK_MARKDOWN,
    active_slide_preset: event.speaker_config?.active_slide_preset || "gdg_default",
    custom_slide_template_url: event.speaker_config?.custom_slide_template_url || "",
    require_presentation_slides: event.speaker_config?.require_presentation_slides ?? true,
    allow_session_co_speakers: event.speaker_config?.allow_session_co_speakers ?? false,
    max_photo_size_mb: event.speaker_config?.max_photo_size_mb ?? 5,
    show_swag_section: event.speaker_config?.show_swag_section ?? true,
    selected_merchandise_ids: event.speaker_config?.selected_merchandise_ids,
    custom_swags:
      event.speaker_config?.custom_swags && event.speaker_config.custom_swags.length > 0
        ? event.speaker_config.custom_swags
        : DEFAULT_SPEAKER_CUSTOM_SWAGS,
  }));

  const [newCustomSwagLabel, setNewCustomSwagLabel] = useState("");
  const [newCustomSwagDesc, setNewCustomSwagDesc] = useState("");
  const [newCustomSwagOptions, setNewCustomSwagOptions] = useState("S, M, L, XL, 2XL, 3XL");

  // Edit custom swag state
  const [editingSwagIndex, setEditingSwagIndex] = useState<number | null>(null);
  const [editSwagLabel, setEditSwagLabel] = useState("");
  const [editSwagDesc, setEditSwagDesc] = useState("");
  const [editSwagOptions, setEditSwagOptions] = useState("");

  // Existing events with slide templates for dropdown selection
  const [existingEventsWithTemplates, setExistingEventsWithTemplates] = useState<
    Array<{ id: string; title: string; url: string; label: string }>
  >([]);
  // Dynamic official presets loaded from Short.io
  const [officialPresets, setOfficialPresets] =
    useState<Record<string, { id: string; label: string; url: string; is_default?: boolean }>>(
      SPEAKER_SLIDE_TEMPLATE_PRESETS,
    );

  // Custom slide template dialog/inline form state
  const [isAddingCustomPreset, setIsAddingCustomPreset] = useState(false);
  const [customPresetUrlInput, setCustomPresetUrlInput] = useState("");

  const [confirmations, setConfirmations] = useState<EventSpeakerConfirmation[]>([]);
  const [loadingConfirmations, setLoadingConfirmations] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [accessibilityFilter, setAccessibilityFilter] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<
    "roster" | "handbook" | "invitation_email" | "appreciation" | "settings"
  >("roster");

  // Handbook editor state
  const [handbookContent, setHandbookContent] = useState(config.handbook_content);
  const [_previewDevice, _setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const [isSavingHandbook, setIsSavingHandbook] = useState(false);
  const [isDinnerMapOpen, setIsDinnerMapOpen] = useState(false);

  // Speaker Invitation Email editor state
  const [invitationEmailHtml, setInvitationEmailHtml] = useState<string>(
    () => event.email_templates?.speaker_invitation || getDefaultTemplateByKey("speaker_invitation"),
  );
  const [savedInvitationEmailHtml, setSavedInvitationEmailHtml] = useState<string>(
    () => event.email_templates?.speaker_invitation || getDefaultTemplateByKey("speaker_invitation"),
  );
  const [isSavingInvitationEmail, setIsSavingInvitationEmail] = useState(false);

  // Add Speaker Modal State
  const [isAddSpeakerOpen, setIsAddSpeakerOpen] = useState(false);
  const [viewingConfirmation, setViewingConfirmation] = useState<EventSpeakerConfirmation | null>(null);
  const [editingSpeaker, setEditingSpeaker] = useState<EventSpeakerConfirmation | null>(null);
  const [isEditingSpeakerOpen, setIsEditingSpeakerOpen] = useState(false);
  const [isUpdatingSpeaker, setIsUpdatingSpeaker] = useState(false);
  const [syncToBevyOnSave, setSyncToBevyOnSave] = useState(true);

  // Form fields for Edit Speaker
  const [editFullName, setEditFullName] = useState("");
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editJobTitle, setEditJobTitle] = useState("");
  const [editCompany, setEditCompany] = useState("");
  const [editProfileUrl, setEditProfileUrl] = useState("");
  const [editBevyPictureObj, setEditBevyPictureObj] = useState<BevyImageUploadResponse | undefined>(undefined);
  const [isUploadingBevyImage, setIsUploadingBevyImage] = useState(false);
  const [editTalkTitle, setEditTalkTitle] = useState("");
  const [editTalkType, setEditTalkType] = useState("Technical Talk (45 mins)");
  const [editPresenterRole, setEditPresenterRole] = useState<SpeakerRoleKey>("speakers");
  const [editSessionSlot, setEditSessionSlot] = useState("");
  const [editTalkDescription, setEditTalkDescription] = useState("");
  const [editBiography, setEditBiography] = useState("");
  const [editLinkedinUrl, setEditLinkedinUrl] = useState("");
  const [editTwitterUrl, setEditTwitterUrl] = useState("");
  const [editCompanyTwitter, setEditCompanyTwitter] = useState("");
  const [editInstagram, setEditInstagram] = useState("");
  const [editPortfolioUrl, setEditPortfolioUrl] = useState("");
  const [editWhatsapp, setEditWhatsapp] = useState("");
  const [editContactChannels, setEditContactChannels] = useState<string[]>(["Email"]);
  const [editSlidesUrl, setEditSlidesUrl] = useState("");
  const [editGoogleEcosystem, setEditGoogleEcosystem] = useState("None above");
  const [editEcosystemDetails, setEditEcosystemDetails] = useState("");
  const [editPrimaryTechnology, setEditPrimaryTechnology] = useState("Google Cloud Platform (GCP)");
  const [editCanShareSlides, setEditCanShareSlides] = useState<"Yes" | "No">("Yes");
  const [editTshirtSize, setEditTshirtSize] = useState("L");
  const [editSwagSelections, setEditSwagSelections] = useState<Record<string, string>>({});
  const [editDietaryRestrictions, setEditDietaryRestrictions] = useState<string[]>(["None"]);
  const [editDietaryOther, setEditDietaryOther] = useState("");
  const [editAccessibility, setEditAccessibility] = useState<AccessibilityFields>({});
  const [editAdditionalInquiry, setEditAdditionalInquiry] = useState("");

  const [addMode, setAddMode] = useState<"search" | "manual">("search");
  const [algoliaSearchQuery, setAlgoliaSearchQuery] = useState("");
  const [isSearchingAlgolia, setIsSearchingAlgolia] = useState(false);
  const [algoliaResults, setAlgoliaResults] = useState<BevyPersonSearchResult[]>([]);
  const [selectedBevyPerson, setSelectedBevyPerson] = useState<BevyPersonSearchResult | null>(null);

  // Form fields for Add Speaker
  const [manualFullName, setManualFullName] = useState("");
  const [manualDisplayName, setManualDisplayName] = useState("");
  const [manualEmail, setManualEmail] = useState("");
  const [manualWhatsapp, setManualWhatsapp] = useState("");
  const [manualContactChannels, setManualContactChannels] = useState<string[]>(["Email"]);
  const [manualJobTitle, setManualJobTitle] = useState("");
  const [manualCompany, setManualCompany] = useState("");
  const [manualProfileUrl, setManualProfileUrl] = useState("");
  const [manualBevyPictureObj, setManualBevyPictureObj] = useState<BevyImageUploadResponse | undefined>(undefined);

  // Adjust / Crop Image Dialog state
  const [adjustImageFile, setAdjustImageFile] = useState<File | null>(null);
  const [isAdjustImageOpen, setIsAdjustImageOpen] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<"manual" | "edit">("edit");

  const handleSelectImageForAdjust = (file: File, target: "manual" | "edit") => {
    setAdjustImageFile(file);
    setAdjustTarget(target);
    setIsAdjustImageOpen(true);
  };

  const handleConfirmAdjustedImage = async (croppedBlob: Blob) => {
    setIsUploadingBevyImage(true);
    try {
      const fd = new FormData();
      fd.append("image", croppedBlob, "speaker.jpg");
      fd.append("eventId", String(eventId));
      fd.append("container", "events");
      const res = await uploadSpeakerImageToBevyAction(fd);
      if (res.success && res.data) {
        const url = res.url || "";
        if (adjustTarget === "manual") {
          setManualProfileUrl(url);
          setManualBevyPictureObj(res.data);
        } else {
          setEditProfileUrl(url);
          setEditBevyPictureObj(res.data);
        }
        toast.success("Image uploaded to Bevy.");
      } else {
        toast.error(res.error || "Failed to upload image to Bevy.");
      }
    } catch {
      toast.error("Failed to upload image to Bevy.");
    } finally {
      setIsUploadingBevyImage(false);
    }
  };
  const [manualTalkTitle, setManualTalkTitle] = useState("");
  const [manualTalkType, setManualTalkType] = useState("Technical Talk (45 mins)");
  const [manualPresenterRole, setManualPresenterRole] = useState<SpeakerRoleKey>("speakers");
  const [manualSessionSlot, setManualSessionSlot] = useState("");
  const [manualSlidesUrl, setManualSlidesUrl] = useState("");
  const [manualLinkedinUrl, setManualLinkedinUrl] = useState("");
  const [manualTwitterUrl, setManualTwitterUrl] = useState("");
  const [manualCompanyTwitter, setManualCompanyTwitter] = useState("");
  const [manualInstagram, setManualInstagram] = useState("");
  const [manualPortfolioUrl, setManualPortfolioUrl] = useState("");
  const [manualGoogleEcosystem, setManualGoogleEcosystem] = useState("None above");
  const [manualEcosystemDetails, setManualEcosystemDetails] = useState("");
  const [manualPrimaryTechnology, setManualPrimaryTechnology] = useState("Google Cloud Platform (GCP)");
  const [manualTalkDescription, setManualTalkDescription] = useState("");
  const [manualBiography, setManualBiography] = useState("");
  const [manualCanShareSlides, setManualCanShareSlides] = useState<"Yes" | "No">("Yes");
  const [manualSwagSelections, setManualSwagSelections] = useState<Record<string, string>>({});
  const [manualDietaryRestrictions, setManualDietaryRestrictions] = useState<string[]>(["None"]);
  const [manualDietaryOther, setManualDietaryOther] = useState("");
  const [manualAccessibility, setManualAccessibility] = useState<AccessibilityFields>({});
  const [manualAdditionalInquiry, setManualAdditionalInquiry] = useState("");
  const [manualSendEmail, setManualSendEmail] = useState(true);
  const [isSubmittingSpeaker, setIsSubmittingSpeaker] = useState(false);

  const handleSearchAlgoliaSpeakers = async (query: string) => {
    setAlgoliaSearchQuery(query);
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setAlgoliaResults([]);
      return;
    }
    setIsSearchingAlgolia(true);
    try {
      const res = await searchBevyPersonsAction(trimmed, 8);
      if (res.success && res.hits) {
        setAlgoliaResults(res.hits);
      } else {
        setAlgoliaResults([]);
      }
    } catch {
      setAlgoliaResults([]);
    } finally {
      setIsSearchingAlgolia(false);
    }
  };

  const handleSelectPersonForAdd = (person: BevyPersonSearchResult) => {
    setSelectedBevyPerson(person);
    const fullNameVal = `${person.first_name || ""} ${person.last_name || ""}`.trim();
    setManualFullName(fullNameVal);
    setManualDisplayName(fullNameVal);
    setManualJobTitle(person.title || "");
    setManualCompany(person.company || "");
    setManualProfileUrl(person.picture_url || "");
    setAddMode("manual"); // Switch to details review
    toast.info(`Selected ${fullNameVal}. Please verify email and talk session.`);

    void getBevySpeakerPersonAction(person.id, eventId).then((res) => {
      if (!res.success || !res.data) return;
      const p = res.data;
      const pPicture = typeof p.picture === "string" ? p.picture : p.picture?.url || p.picture?.thumbnail_url || "";
      if (p.title) setManualJobTitle((prev) => prev || p.title);
      if (p.company) setManualCompany((prev) => prev || p.company || "");
      if (pPicture) setManualProfileUrl((prev) => prev || pPicture);
      if (p.bio) setManualBiography((prev) => (!prev ? stripHtml(p.bio) : prev));
    });
  };

  const resetAddSpeakerForm = () => {
    setManualAccessibility({});
    setSelectedBevyPerson(null);
    setAlgoliaSearchQuery("");
    setAlgoliaResults([]);
    setManualFullName("");
    setManualDisplayName("");
    setManualEmail("");
    setManualJobTitle("");
    setManualCompany("");
    setManualProfileUrl("");
    setManualTalkTitle("");
    setManualTalkType("Technical Talk (45 mins)");
    setManualPresenterRole("speakers");
    setManualSessionSlot(agendaSlots[0]?.value || "");
    setManualBiography("");
    setManualSendEmail(true);
    setAddMode("search");
  };

  const handleCreateSpeakerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualFullName.trim()) {
      toast.error("Full name is required.");
      return;
    }
    if (!manualEmail.trim()) {
      toast.error("Speaker email is required.");
      return;
    }
    if (!manualTalkTitle.trim()) {
      toast.error("Talk title is required.");
      return;
    }

    // Check duplicate in local roster
    const cleanEmail = manualEmail.trim().toLowerCase();
    const isDup = confirmations.some(
      (c) =>
        c.speaker_email?.toLowerCase() === cleanEmail ||
        (selectedBevyPerson && c.bevy_person_id === selectedBevyPerson.id),
    );
    if (isDup) {
      toast.error(`Speaker with email ${cleanEmail} is already in the roster.`);
      return;
    }

    if (manualContactChannels.length === 0) {
      toast.error("Please select at least one preferred contact channel.");
      return;
    }

    setIsSubmittingSpeaker(true);
    try {
      const otherItems = manualDietaryOther
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const finalDietaryList = [...manualDietaryRestrictions, ...otherItems];
      const finalDietaryString = finalDietaryList.join(", ");

      const res = await addManualSpeakerConfirmationAction({
        event_id: eventId,
        full_name: manualFullName.trim(),
        display_name: manualDisplayName.trim() || manualFullName.trim(),
        speaker_email: cleanEmail,
        whatsapp_number: manualWhatsapp.trim() || undefined,
        contact_channels: manualContactChannels,
        job_title: manualJobTitle.trim(),
        company_institution: manualCompany.trim(),
        speaker_profile_url: manualProfileUrl.trim(),
        bevy_picture_obj: manualBevyPictureObj,
        talk_type: manualTalkType,
        presenter_role: manualPresenterRole,
        talk_title: manualTalkTitle.trim(),
        talk_description: manualTalkDescription.trim() || undefined,
        session_slot: manualSessionSlot.trim(),
        presentation_slides_url: manualSlidesUrl.trim() || undefined,
        linkedin_url: manualLinkedinUrl.trim() || undefined,
        twitter_url: manualTwitterUrl.trim() || undefined,
        company_twitter_username: manualCompanyTwitter.trim() || undefined,
        instagram_username: manualInstagram.trim() || undefined,
        portfolio_url: manualPortfolioUrl.trim() || undefined,
        google_ecosystem_or_technology: manualPrimaryTechnology.trim() || undefined,
        is_from_google_ecosystem: manualGoogleEcosystem,
        ecosystem_details: manualEcosystemDetails.trim() || undefined,
        can_share_slides: manualCanShareSlides,
        swag_selections: manualSwagSelections,
        dietary_restrictions: finalDietaryString || undefined,
        dietary_restrictions_list: finalDietaryList,
        ...manualAccessibility,
        additional_inquiry: manualAdditionalInquiry.trim() || undefined,
        biography: manualBiography.trim(),
        bevy_person_id: selectedBevyPerson?.id,
        send_invitation_email: manualSendEmail,
      });

      if (res.success) {
        toast.success(`Speaker ${manualFullName} added successfully!`);
        setIsAddSpeakerOpen(false);
        resetAddSpeakerForm();
        // Refresh confirmations
        const confRes = await getEventSpeakerConfirmationsAction(eventId);
        if (confRes.success && confRes.confirmations) {
          setConfirmations(confRes.confirmations);
        }
      } else {
        toast.error(res.error || "Failed to add speaker.");
      }
    } catch {
      toast.error("An error occurred while adding speaker.");
    } finally {
      setIsSubmittingSpeaker(false);
    }
  };

  // Load confirmations & config on mount
  useEffect(() => {
    startTransition(async () => {
      const cfgRes = await getOrInitEventSpeakerConfigAction(eventId);
      if (cfgRes.success && cfgRes.config) {
        const loadedConfig = {
          ...cfgRes.config,
          max_photo_size_mb: cfgRes.config.max_photo_size_mb ?? 5,
          custom_swags:
            cfgRes.config.custom_swags && cfgRes.config.custom_swags.length > 0
              ? cfgRes.config.custom_swags
              : DEFAULT_SPEAKER_CUSTOM_SWAGS,
        };
        setConfig(loadedConfig);
        setHandbookContent(cfgRes.config.handbook_content);
      }

      const confRes = await getEventSpeakerConfirmationsAction(eventId);
      if (confRes.success && confRes.confirmations) {
        setConfirmations(confRes.confirmations);
      }
      setLoadingConfirmations(false);

      // Load existing events and dynamic Short.io presets to populate slide template options
      try {
        const slideOptionsRes = await getExistingEventSlideTemplateOptionsAction(eventId);
        if (slideOptionsRes.success) {
          if (slideOptionsRes.options) {
            setExistingEventsWithTemplates(slideOptionsRes.options);
          }
          if (slideOptionsRes.presets) {
            setOfficialPresets(slideOptionsRes.presets);
          }
        }
      } catch (err) {
        console.error("Failed to load existing events with templates:", err);
      }
    });
  }, [eventId]);

  const confirmationLink = useMemo(() => {
    if (typeof window === "undefined" || !config.share_token) return "";
    return `${window.location.origin}/events/${eventId}/speaker-confirmation?token=${config.share_token}`;
  }, [eventId, config.share_token]);

  const handbookLink = useMemo(() => {
    if (typeof window === "undefined" || !config.share_token) return "";
    return `${window.location.origin}/events/${eventId}/speaker-handbook?token=${config.share_token}`;
  }, [eventId, config.share_token]);

  const handleCopyLink = (link: string, label: string) => {
    if (!link) return;
    navigator.clipboard.writeText(link);
    toast.success(`${label} copied to clipboard!`);
  };

  const handleRegenerateToken = () => {
    if (!confirm("Regenerating the share token will invalidate any existing speaker confirmation links. Continue?")) {
      return;
    }
    startTransition(async () => {
      const res = await regenerateSpeakerShareTokenAction(eventId);
      if (res.success && res.new_token) {
        const nextToken = res.new_token;
        setConfig((prev) => ({ ...prev, share_token: nextToken }));
        toast.success("New speaker share token generated!");
      } else {
        toast.error(res.error || "Failed to regenerate token.");
      }
    });
  };

  const handleSaveConfig = (partial: Partial<EventSpeakerConfig>) => {
    const updated = { ...config, ...partial };
    setConfig(updated);
    startTransition(async () => {
      const res = await updateEventSpeakerConfigAction(eventId, updated);
      if (res.success) {
        toast.success("Speaker configuration saved!");
      } else {
        toast.error(res.error || "Failed to save configuration.");
      }
    });
  };

  const handleSaveHandbook = async () => {
    setIsSavingHandbook(true);
    const res = await updateEventSpeakerConfigAction(eventId, {
      ...config,
      handbook_content: handbookContent,
    });
    setIsSavingHandbook(false);
    if (res.success) {
      setConfig((prev) => ({ ...prev, handbook_content: handbookContent }));
      toast.success("Speaker Handbook updated successfully!");
    } else {
      toast.error(res.error || "Failed to save handbook.");
    }
  };

  const handleSaveInvitationEmail = async () => {
    setIsSavingInvitationEmail(true);
    const res = await updateEventSpeakerEmailTemplateAction(eventId, invitationEmailHtml);
    setIsSavingInvitationEmail(false);
    if (res.success) {
      setSavedInvitationEmailHtml(invitationEmailHtml);
      toast.success("Speaker invitation email template saved successfully!");
    } else {
      toast.error(res.error || "Failed to save email template.");
    }
  };

  const handleResetInvitationEmail = () => {
    const defaultHtml = getDefaultTemplateByKey("speaker_invitation");
    setInvitationEmailHtml(defaultHtml);
    toast.info("Template reset to official default (click Save to persist)");
  };

  const handleResendInvitation = (conf: EventSpeakerConfirmation) => {
    startTransition(async () => {
      const res = await resendSpeakerInvitationAction(conf.id, eventId);
      if (res.success) {
        toast.success(`Invitation email resent to ${conf.speaker_email}`);
        setConfirmations((prev) => prev.map((c) => (c.id === conf.id ? { ...c, invitation_email_sent: true } : c)));
      } else {
        toast.error(res.error || "Failed to resend invitation.");
      }
    });
  };

  const handleSyncToBevy = (conf: EventSpeakerConfirmation) => {
    startTransition(async () => {
      const res = await syncSpeakerConfirmationToBevyAction(conf.id, eventId);
      if (res.success) {
        toast.success(`Synced ${conf.full_name} to Bevy people roster (ID: ${res.bevy_person_id})`);
        setConfirmations((prev) =>
          prev.map((c) => (c.id === conf.id ? { ...c, bevy_synced: true, bevy_person_id: res.bevy_person_id } : c)),
        );
      } else {
        toast.error(res.error || "Failed to sync to Bevy.");
      }
    });
  };

  const handleDeleteConfirmation = (conf: EventSpeakerConfirmation) => {
    if (!confirm(`Remove ${conf.full_name} from confirmed speakers, event roster, and Bevy?`)) return;
    startTransition(async () => {
      const res = await deleteSpeakerConfirmationAction(conf.id, eventId, {
        bevy_person_id: conf.bevy_person_id,
        full_name: conf.full_name,
        speaker_email: conf.speaker_email,
        presenter_role: conf.presenter_role,
      });
      if (res.success) {
        setConfirmations((prev) => prev.filter((c) => c.id !== conf.id));
        if (res.bevyWarning) {
          toast.warning(`Speaker removed from dashboard, but Bevy detach failed: ${res.bevyWarning}`);
        } else if (res.bevyDetached) {
          toast.success("Speaker removed and detached from Bevy.");
        } else {
          toast.success("Speaker confirmation deleted.");
        }
      } else {
        toast.error(res.error || "Failed to delete confirmation.");
      }
    });
  };

  const handleOpenEditSpeaker = (conf: EventSpeakerConfirmation) => {
    // Enrich with matched roster/Bevy data if available
    const matchedRoster = event.speakers?.find(
      (s) =>
        (conf.bevy_person_id &&
          (Number(s.id) === Number(conf.bevy_person_id) ||
            Number(s.event_person_id) === Number(conf.bevy_person_id))) ||
        s.full_name?.trim().toLowerCase() === conf.full_name.trim().toLowerCase(),
    );

    const canonicalPersonId = matchedRoster?.id ? Number(matchedRoster.id) : conf.bevy_person_id || undefined;
    const rosterPicture =
      matchedRoster?.picture_url || matchedRoster?.picture?.url || matchedRoster?.picture?.thumbnail_url || "";

    const enrichedConf: EventSpeakerConfirmation = {
      ...conf,
      bevy_person_id: canonicalPersonId ?? conf.bevy_person_id,
      job_title:
        (conf.job_title && conf.job_title !== "Speaker" ? conf.job_title : matchedRoster?.title) || conf.job_title,
      company_institution: conf.company_institution || matchedRoster?.company || "",
      speaker_profile_url: conf.speaker_profile_url || rosterPicture || "",
      talk_description: conf.talk_description || matchedRoster?.bio || "",
      biography: conf.biography || matchedRoster?.bio || "",
      linkedin_url:
        conf.linkedin_url ||
        conf.linkedin_or_social_url ||
        matchedRoster?.linkedin_url ||
        matchedRoster?.personal_linkedin_page ||
        "",
      twitter_url: conf.twitter_url || matchedRoster?.personal_twitter || "",
      company_twitter_username: conf.company_twitter_username || matchedRoster?.company_twitter || "",
    };

    // If session_slot is missing or doesn't match an agendaSlot value exactly, map it automatically based on talk_title or agenda activity
    let initialSessionSlot = enrichedConf.session_slot || "";
    if (agendaSlots.length > 0) {
      const clean = (s?: string | null) =>
        (s || "")
          .toLowerCase()
          .replace(/['"’]/g, "")
          .replace(/[^\w\s]/g, " ")
          .replace(/\s+/g, " ")
          .trim();
      const currentValMatches = agendaSlots.some((s) => s.value === initialSessionSlot);

      if (!currentValMatches) {
        const candidateTitles = [
          enrichedConf.talk_title,
          (matchedRoster as unknown as { talk_title?: string })?.talk_title,
          matchedRoster?.title,
        ].filter(Boolean) as string[];

        for (const titleCandidate of candidateTitles) {
          const cleanTitle = clean(titleCandidate);
          if (!cleanTitle || cleanTitle.includes("session")) continue;

          // 1. Exact activity match
          let matchedSlot = agendaSlots.find(
            (s) => clean(s.value).includes(cleanTitle) || clean(s.label).includes(cleanTitle),
          );
          // 2. Substring match
          if (!matchedSlot && cleanTitle.length >= 6) {
            matchedSlot = agendaSlots.find((s) => {
              const cleanVal = clean(s.value);
              const cleanAct = clean(s.label);
              return (
                cleanTitle.includes(cleanVal) ||
                cleanVal.includes(cleanTitle) ||
                cleanTitle.includes(cleanAct) ||
                cleanAct.includes(cleanTitle)
              );
            });
          }
          if (matchedSlot) {
            initialSessionSlot = matchedSlot.value;
            break;
          }
        }
      }
    }

    setEditingSpeaker(enrichedConf);
    setEditFullName(enrichedConf.full_name || "");
    setEditDisplayName(enrichedConf.display_name || enrichedConf.full_name || "");
    setEditEmail(enrichedConf.speaker_email || "");
    setEditJobTitle(enrichedConf.job_title || "");
    setEditCompany(enrichedConf.company_institution || "");
    setEditProfileUrl(enrichedConf.speaker_profile_url || "");
    setEditTalkTitle(enrichedConf.talk_title || "");
    setEditTalkType(enrichedConf.talk_type || "Technical Talk (45 mins)");
    setEditPresenterRole((enrichedConf.presenter_role as SpeakerRoleKey) || "speakers");
    setEditSessionSlot(initialSessionSlot);
    setEditTalkDescription(stripHtml(enrichedConf.talk_description || ""));
    setEditBiography(stripHtml(enrichedConf.biography || ""));
    setEditLinkedinUrl(enrichedConf.linkedin_url || "");
    setEditTwitterUrl(enrichedConf.twitter_url || "");
    setEditCompanyTwitter(enrichedConf.company_twitter_username || "");
    setEditInstagram(enrichedConf.instagram_username || "");
    setEditPortfolioUrl(enrichedConf.portfolio_url || "");
    setEditWhatsapp(enrichedConf.whatsapp_number || "");
    setEditContactChannels(
      enrichedConf.contact_channels && enrichedConf.contact_channels.length > 0
        ? enrichedConf.contact_channels
        : ["Email"],
    );
    setEditSlidesUrl(enrichedConf.presentation_slides_url || "");
    setEditGoogleEcosystem(enrichedConf.is_from_google_ecosystem || "None above");
    setEditEcosystemDetails(enrichedConf.ecosystem_details || "");
    setEditPrimaryTechnology(enrichedConf.google_ecosystem_or_technology || "Google Cloud Platform (GCP)");
    setEditCanShareSlides(enrichedConf.can_share_slides || "Yes");
    const initialTshirtSize = enrichedConf.tshirt_size || "L";
    setEditTshirtSize(initialTshirtSize);
    // Initialize swag selections from saved swag_selections or prefill all swag items with saved tshirt_size / default
    const initialSwag: Record<string, string> = { ...(enrichedConf.swag_selections || {}) };
    speakerSwagItems.forEach((item) => {
      if (!initialSwag[item.id]) {
        // If speaker had an old tshirt_size and this item is a tshirt or first item, prefill it
        initialSwag[item.id] = initialTshirtSize || item.options[0] || "";
      }
    });
    setEditSwagSelections(initialSwag);

    // Parse dietary restrictions into checkbox items + other
    const rawDietaryList = Array.isArray(enrichedConf.dietary_restrictions_list)
      ? enrichedConf.dietary_restrictions_list
      : (enrichedConf.dietary_restrictions || "")
          .split(",")
          .map((d) => d.trim())
          .filter(Boolean);

    const standardSet = new Set<string>(SPEAKER_DIETARY_OPTIONS);
    const selectedStd: string[] = [];
    const customDietary: string[] = [];

    rawDietaryList.forEach((d) => {
      // Case-insensitive match against standard options
      const matched = SPEAKER_DIETARY_OPTIONS.find((opt) => opt.toLowerCase() === d.toLowerCase());
      if (matched) {
        if (!selectedStd.includes(matched)) selectedStd.push(matched);
      } else {
        customDietary.push(d);
      }
    });

    setEditDietaryRestrictions(selectedStd.length > 0 ? selectedStd : customDietary.length > 0 ? [] : ["None"]);
    setEditDietaryOther(customDietary.join(", "));
    setEditAccessibility({
      accessibility_status: enrichedConf.accessibility_status,
      accessibility_needs: enrichedConf.accessibility_needs ?? [],
      accessibility_notes: enrichedConf.accessibility_notes ?? "",
    });
    setEditAdditionalInquiry(enrichedConf.additional_inquiry || "");
    setSyncToBevyOnSave(Boolean(enrichedConf.bevy_person_id));

    setIsEditingSpeakerOpen(true);

    if (canonicalPersonId) {
      void getBevySpeakerPersonAction(canonicalPersonId, eventId).then((res) => {
        if (!res.success || !res.data) return;
        const p = res.data;
        const pPicture = typeof p.picture === "string" ? p.picture : p.picture?.url || p.picture?.thumbnail_url || "";
        const pFullName = `${p.first_name || ""} ${p.last_name || ""}`.trim();

        setEditJobTitle((prev) => (!prev || prev === "Speaker" ? p.title || prev : prev));
        setEditCompany((prev) => (!prev ? p.company || prev : prev));
        setEditProfileUrl((prev) => (!prev ? pPicture || prev : prev));
        setEditBiography((prev) => (!prev ? stripHtml(p.bio || "") || prev : prev));
        setEditLinkedinUrl((prev) => (!prev ? p.personal_linkedin_page || prev : prev));
        setEditTwitterUrl((prev) => (!prev ? p.personal_twitter || prev : prev));
        setEditCompanyTwitter((prev) => (!prev ? p.company_twitter || prev : prev));
      });
    }
  };

  const handleSaveEditSpeaker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSpeaker) return;
    if (!editFullName.trim()) {
      toast.error("Full name is required.");
      return;
    }
    if (!editTalkTitle.trim()) {
      toast.error("Talk title is required.");
      return;
    }
    if (editContactChannels.length === 0) {
      toast.error("Please select at least one preferred contact channel.");
      return;
    }

    setIsUpdatingSpeaker(true);
    try {
      // Assemble final dietary restrictions
      const finalDietaryList = [...editDietaryRestrictions];
      if (editDietaryOther.trim()) {
        finalDietaryList.push(editDietaryOther.trim());
      }
      const finalDietaryString = finalDietaryList.join(", ");

      const res = await updateSpeakerConfirmationAction({
        confirmation_id: editingSpeaker.id,
        event_id: eventId,
        full_name: editFullName.trim(),
        display_name: editDisplayName.trim() || editFullName.trim(),
        speaker_email: editEmail.trim(),
        job_title: editJobTitle.trim(),
        company_institution: editCompany.trim(),
        speaker_profile_url: editProfileUrl.trim() || undefined,
        bevy_picture_obj: editBevyPictureObj,
        talk_type: editTalkType,
        talk_title: editTalkTitle.trim(),
        talk_description: editTalkDescription.trim() || undefined,
        session_slot: editSessionSlot.trim() || undefined,
        biography: editBiography.trim() || undefined,
        bevy_person_id: editingSpeaker.bevy_person_id,
        linkedin_url: editLinkedinUrl.trim() || undefined,
        twitter_url: editTwitterUrl.trim() || undefined,
        company_twitter_username: editCompanyTwitter.trim() || undefined,
        instagram_username: editInstagram.trim() || undefined,
        portfolio_url: editPortfolioUrl.trim() || undefined,
        whatsapp_number: editWhatsapp.trim() || undefined,
        contact_channels: editContactChannels,
        presenter_role: editPresenterRole,
        presentation_slides_url: editSlidesUrl.trim() || undefined,
        google_ecosystem_or_technology: editPrimaryTechnology.trim() || undefined,
        is_from_google_ecosystem: editGoogleEcosystem,
        ecosystem_details: editEcosystemDetails.trim() || undefined,
        can_share_slides: editCanShareSlides,
        tshirt_size: editTshirtSize.trim() || undefined,
        swag_selections: editSwagSelections,
        dietary_restrictions: finalDietaryString || undefined,
        dietary_restrictions_list: finalDietaryList,
        ...editAccessibility,
        additional_inquiry: editAdditionalInquiry.trim() || undefined,
        sync_to_bevy: syncToBevyOnSave,
      });

      if (res.success) {
        toast.success(`Updated speaker ${editFullName.trim()}${syncToBevyOnSave ? " and synced to Bevy" : ""}`);
        const effectiveId = res.confirmationId || editingSpeaker.id;
        const updatedObj: EventSpeakerConfirmation = {
          ...editingSpeaker,
          id: effectiveId,
          full_name: editFullName.trim(),
          display_name: editDisplayName.trim() || editFullName.trim(),
          speaker_email: editEmail.trim(),
          job_title: editJobTitle.trim(),
          company_institution: editCompany.trim(),
          speaker_profile_url: editProfileUrl.trim() || undefined,
          talk_type: editTalkType,
          talk_title: editTalkTitle.trim(),
          talk_description: editTalkDescription.trim() || undefined,
          session_slot: editSessionSlot.trim() || undefined,
          biography: editBiography.trim() || undefined,
          linkedin_url: editLinkedinUrl.trim() || undefined,
          twitter_url: editTwitterUrl.trim() || undefined,
          company_twitter_username: editCompanyTwitter.trim() || undefined,
          instagram_username: editInstagram.trim() || undefined,
          portfolio_url: editPortfolioUrl.trim() || undefined,
          whatsapp_number: editWhatsapp.trim() || undefined,
          contact_channels: editContactChannels,
          presenter_role: editPresenterRole,
          presentation_slides_url: editSlidesUrl.trim() || undefined,
          google_ecosystem_or_technology: editPrimaryTechnology.trim() || undefined,
          is_from_google_ecosystem: editGoogleEcosystem,
          ecosystem_details: editEcosystemDetails.trim() || undefined,
          can_share_slides: editCanShareSlides,
          tshirt_size: editTshirtSize.trim() || undefined,
          swag_selections: editSwagSelections,
          dietary_restrictions: finalDietaryString || undefined,
          dietary_restrictions_list: finalDietaryList,
          ...editAccessibility,
          additional_inquiry: editAdditionalInquiry.trim() || undefined,
          bevy_synced: syncToBevyOnSave ? true : editingSpeaker.bevy_synced,
          updated_at: new Date().toISOString(),
        };

        setConfirmations((prev) =>
          prev.map((c) => (c.id === editingSpeaker.id || c.id === effectiveId ? updatedObj : c)),
        );
        if (
          viewingConfirmation &&
          (viewingConfirmation.id === editingSpeaker.id || viewingConfirmation.id === effectiveId)
        ) {
          setViewingConfirmation(updatedObj);
        }
        setIsEditingSpeakerOpen(false);
      } else {
        toast.error(res.error || "Failed to update speaker.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update speaker.");
    } finally {
      setIsUpdatingSpeaker(false);
    }
  };

  const handleOpenSpeakerDetails = (conf: EventSpeakerConfirmation) => {
    const matchedRoster = event.speakers?.find(
      (s) =>
        (conf.bevy_person_id &&
          (Number(s.id) === Number(conf.bevy_person_id) ||
            Number(s.event_person_id) === Number(conf.bevy_person_id))) ||
        s.full_name?.trim().toLowerCase() === conf.full_name.trim().toLowerCase(),
    );

    const canonicalPersonId = matchedRoster?.id ? Number(matchedRoster.id) : conf.bevy_person_id || undefined;
    const rosterPicture =
      matchedRoster?.picture_url || matchedRoster?.picture?.url || matchedRoster?.picture?.thumbnail_url || "";

    const enrichedConf: EventSpeakerConfirmation = {
      ...conf,
      bevy_person_id: canonicalPersonId ?? conf.bevy_person_id,
      job_title:
        (conf.job_title && conf.job_title !== "Speaker" ? conf.job_title : matchedRoster?.title) || conf.job_title,
      company_institution: conf.company_institution || matchedRoster?.company || "",
      speaker_profile_url: conf.speaker_profile_url || rosterPicture || "",
      talk_description: conf.talk_description || matchedRoster?.bio || "",
      biography: conf.biography || matchedRoster?.bio || "",
      linkedin_url:
        conf.linkedin_url ||
        conf.linkedin_or_social_url ||
        matchedRoster?.linkedin_url ||
        matchedRoster?.personal_linkedin_page ||
        undefined,
      twitter_url: conf.twitter_url || matchedRoster?.personal_twitter || undefined,
      company_twitter_username: conf.company_twitter_username || matchedRoster?.company_twitter || undefined,
    };

    setViewingConfirmation(enrichedConf);

    if (canonicalPersonId) {
      void getBevySpeakerPersonAction(canonicalPersonId, eventId).then((res) => {
        if (!res.success || !res.data) return;
        const p = res.data;
        const pPicture = typeof p.picture === "string" ? p.picture : p.picture?.url || p.picture?.thumbnail_url || "";
        const pFullName = `${p.first_name || ""} ${p.last_name || ""}`.trim();

        const mergePerson = (target: EventSpeakerConfirmation): EventSpeakerConfirmation => ({
          ...target,
          bevy_person_id: Number(p.id) || target.bevy_person_id,
          full_name: target.full_name || pFullName,
          job_title:
            (target.job_title && target.job_title !== "Speaker" ? target.job_title : p.title) || target.job_title,
          company_institution: target.company_institution || p.company || "",
          speaker_profile_url: target.speaker_profile_url || pPicture || "",
          talk_description: target.talk_description || p.bio || "",
          biography: target.biography || p.bio || "",
          linkedin_url: target.linkedin_url || target.linkedin_or_social_url || p.personal_linkedin_page || undefined,
          twitter_url: target.twitter_url || p.personal_twitter || undefined,
          company_twitter_username: target.company_twitter_username || p.company_twitter || undefined,
        });

        setViewingConfirmation((prev) => (prev && prev.id === conf.id ? mergePerson(prev) : prev));
        setConfirmations((prev) => prev.map((c) => (c.id === conf.id ? mergePerson(c) : c)));
      });
    }
  };

  const resolveSwagItemName = (key: string): string => {
    if (key === "default_tshirt" || key === "tshirt" || key === "tshirt_size") {
      const customDefault = config.custom_swags?.find((cs) => cs.id === "default_tshirt" || cs.is_default);
      return customDefault?.label || "Speaker T-Shirt";
    }
    if (key.startsWith("merch_")) {
      const merchId = key.replace(/^merch_/, "");
      const foundMerch = event.merchandise?.find((m) => m.id === merchId);
      if (foundMerch) return foundMerch.name;
    }
    if (key.startsWith("custom_")) {
      const customId = key.replace(/^custom_/, "");
      const foundCustom = config.custom_swags?.find((cs) => cs.id === customId || `custom_${cs.id}` === key);
      if (foundCustom) return foundCustom.label;
    }
    const directCustom = config.custom_swags?.find((cs) => cs.id === key);
    if (directCustom) return directCustom.label;

    const directMerch = event.merchandise?.find((m) => m.id === key);
    if (directMerch) return directMerch.name;

    return key
      .replace(/^(merch|custom)_/, "")
      .replace(/[_-]+/g, " ")
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  };

  // Extract agenda slots from Bevy / event agenda
  const agendaSlots = useMemo(() => {
    const slots: Array<{ id: string; label: string; value: string; track?: string; time?: string }> = [];
    const rawAgenda = event?.agenda;
    if (!rawAgenda) return slots;

    if (Array.isArray(rawAgenda)) {
      rawAgenda.forEach((item, idx) => {
        const act = item.activity || (item as unknown as { title?: string }).title;
        if (act?.trim()) {
          const timeLabel = item.time ? ` (${item.time})` : "";
          const val = `${act}${timeLabel}`;
          slots.push({
            id: `agenda_slot_${idx}`,
            label: item.time ? `${item.time} - ${act}` : act,
            value: val,
            track: "Main Stage",
            time: item.time,
          });
        }
      });
    } else if (rawAgenda.days && Array.isArray(rawAgenda.days)) {
      rawAgenda.days.forEach((day, dIdx) => {
        const trackName = day.title?.trim() || `Track ${dIdx + 1}`;
        const items = day.agenda || day.items || [];
        items.forEach((item, iIdx) => {
          const act = item.activity || (item as unknown as { title?: string }).title;
          if (act?.trim()) {
            const timeLabel = item.time ? ` (${item.time})` : "";
            const val = `[${trackName}] ${act}${timeLabel}`;
            slots.push({
              id: `agenda_slot_${dIdx}_${iIdx}`,
              label: item.time ? `[${trackName}] ${item.time} - ${act}` : `[${trackName}] ${act}`,
              value: val,
              track: trackName,
              time: item.time,
            });
          }
        });
      });
    }
    return slots;
  }, [event?.agenda]);

  // Dynamic speaker swag items derived from active merchandise catalog and custom swags
  const speakerSwagItems: Array<{
    id: string;
    label: string;
    description?: string;
    options: string[];
    imageUrl?: string;
    images?: string[];
    guideline?: {
      title?: string;
      text?: string;
      image_url?: string;
    };
  }> = useMemo(() => {
    const swagConfig = config;
    if (swagConfig?.show_swag_section === false) return [];

    const items: Array<{
      id: string;
      label: string;
      description?: string;
      options: string[];
      imageUrl?: string;
      images?: string[];
      guideline?: {
        title?: string;
        text?: string;
        image_url?: string;
      };
    }> = [];

    // 1. From event merchandise catalog
    const allMerchandise = event.merchandise || [];
    const selectedMerchIds = swagConfig?.selected_merchandise_ids;

    let targetMerchandise = allMerchandise;
    if (Array.isArray(selectedMerchIds)) {
      targetMerchandise = allMerchandise.filter((m) => selectedMerchIds.includes(m.id));
    }

    targetMerchandise.forEach((m) => {
      const sizeVar = m.variations?.find((v) => v.name.toLowerCase().includes("size")) || m.variations?.[0];
      const options = sizeVar?.options?.length ? sizeVar.options : ["S", "M", "L", "XL", "2XL", "3XL", "4XL"];
      items.push({
        id: `merch_${m.id}`,
        label: m.name,
        description: m.description,
        options,
        imageUrl: m.image_url || (Array.isArray(m.images) ? m.images[0] : undefined),
        images: Array.isArray(m.images) && m.images.length > 0 ? m.images : m.image_url ? [m.image_url] : undefined,
        guideline: m.guideline
          ? {
              title: m.guideline.title || "Size & Product Guideline",
              text: m.guideline.text,
              image_url: m.guideline.image_url,
            }
          : undefined,
      });
    });

    // 2. Custom Swags not in merchandise catalog (filter out hidden ones)
    const customSwags = swagConfig?.custom_swags;
    const hasConfiguredCustomSwags = Boolean(customSwags && Array.isArray(customSwags));
    if (customSwags && Array.isArray(customSwags)) {
      customSwags.forEach((cs) => {
        if (cs.hidden) return;
        items.push({
          id: cs.id === "default_tshirt" ? "default_tshirt" : `custom_${cs.id}`,
          label: cs.label,
          description: cs.description,
          options: cs.options?.length ? cs.options : ["S", "M", "L", "XL", "2XL", "3XL", "4XL"],
        });
      });
    }

    // 3. Fallback: ONLY IF custom_swags was never configured and no merchandise selected
    if (items.length === 0 && !hasConfiguredCustomSwags && (!selectedMerchIds || selectedMerchIds.length === 0)) {
      items.push({
        id: "default_tshirt",
        label: "T-Shirt Size (Unisex Standard)",
        description: "Official GDG community conference commemorative t-shirt",
        options: ["S", "M", "L", "XL", "2XL", "3XL", "4XL"],
      });
    }

    return items;
  }, [event.merchandise, config]);

  const filteredConfirmations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return confirmations.filter((c) => {
      if (accessibilityFilter && !hasAccessibilityNeeds(c)) return false;
      if (!q) return true;
      return (
        c.full_name.toLowerCase().includes(q) ||
        c.speaker_email.toLowerCase().includes(q) ||
        c.talk_title.toLowerCase().includes(q) ||
        c.talk_type.toLowerCase().includes(q)
      );
    });
  }, [confirmations, searchQuery, accessibilityFilter]);

  // Rendered handbook HTML preview
  const handbookHtmlPreview = useMemo(() => {
    // Check if preset key is an existing event template
    const selectedExistingEvent = existingEventsWithTemplates.find((e) => e.id === config.active_slide_preset);
    const activePreset = selectedExistingEvent
      ? {
          id: selectedExistingEvent.id,
          label: selectedExistingEvent.label,
          url: selectedExistingEvent.url,
          is_default: false,
        }
      : officialPresets[config.active_slide_preset || "gdg_default"] ||
        officialPresets.gdg_default ||
        SPEAKER_SLIDE_TEMPLATE_PRESETS.gdg_default;

    const slideTemplates = [
      activePreset,
      ...(config.custom_slide_template_url
        ? [
            {
              id: "custom",
              label: "Custom Event Slide Template",
              url: config.custom_slide_template_url,
            },
          ]
        : []),
    ];

    const resolvedDetails = resolveSpeakerHandbookEventDetails(event, slideTemplates);
    const interpolatedMarkdown = interpolateHandbookVariables(handbookContent || "", resolvedDetails);
    const contentHtml = simpleMarkdownToHtml(interpolatedMarkdown);
    const slidesBlock = renderSlideTemplatesHtml(slideTemplates);

    const headerImageUrl =
      event.banner_url ||
      event.picture_url ||
      "https://assets.gdgjakarta.org/gdg-jakarta/email-header/gdg-jakarta-emailheaders-1244x388-blue.png";

    const formattedDate = resolvedDetails.date;
    const venueName = resolvedDetails.location;

    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <link rel="preconnect" href="https://fonts.googleapis.com">
          <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
          <link href="https://fonts.googleapis.com/css2?family=Google+Sans:wght@400;500;700&display=swap" rel="stylesheet">
          <style>
            * { box-sizing: border-box; }
            body {
              font-family: 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
              margin: 0;
              padding: 16px;
              line-height: 1.6;
              color: #202124;
              background: #f8f9fa;
            }
            .card-wrapper {
              max-width: 820px;
              margin: 0 auto;
              background: #ffffff;
              border-radius: 16px;
              border: 1px solid #e0e0e0;
              overflow: hidden;
              box-shadow: 0 1px 3px rgba(0,0,0,0.06);
            }
            .header-banner {
              width: 100%;
              max-height: 240px;
              object-fit: cover;
              display: block;
              border-bottom: 1px solid #e0e0e0;
            }
            .header-meta {
              background: #fcfcfd;
              border-bottom: 1px solid #e8eaed;
              padding: 18px 28px;
            }
            .badge {
              display: inline-block;
              background: #e8f0fe;
              color: #1a73e8;
              font-size: 11px;
              font-weight: 700;
              text-transform: uppercase;
              letter-spacing: 0.5px;
              padding: 4px 10px;
              border-radius: 9999px;
            }
            .verified-badge {
              display: inline-block;
              background: #e6f4ea;
              color: #137333;
              font-size: 11px;
              font-weight: 600;
              padding: 3px 8px;
              border-radius: 9999px;
              margin-left: 6px;
            }
            .event-title {
              margin: 12px 0 6px 0;
              font-size: 24px;
              font-weight: 700;
              color: #202124;
              letter-spacing: -0.5px;
            }
            .event-subtitle {
              margin: 0;
              font-size: 13.5px;
              color: #5f6368;
            }
            .meta-row {
              margin-top: 14px;
              display: flex;
              flex-wrap: wrap;
              gap: 16px;
              font-size: 12px;
              color: #5f6368;
            }
            .meta-item {
              display: inline-flex;
              align-items: center;
              gap: 5px;
            }
            .body-container {
              padding: 24px 28px;
            }
            h1, h2, h3 { color: #202124; font-family: 'Google Sans', sans-serif; font-weight: 700; margin-top: 1.1em; margin-bottom: 0.4em; }
            h1 { font-size: 20px; border-bottom: 1.5px solid #e8eaed; padding-bottom: 6px; }
            h2 { font-size: 16px; border-bottom: 1px solid #f1f3f4; padding-bottom: 4px; }
            h3 { font-size: 14px; }
            p { margin: 8px 0; font-size: 13px; color: #3c4043; line-height: 1.5; }
            pre { background: #1e1e1e; color: #f1f3f4; padding: 12px; border-radius: 8px; overflow-x: auto; font-size: 12px; margin: 10px 0; }
            code { background: #f1f3f4; color: #202124; padding: 2px 6px; border-radius: 4px; font-family: monospace; font-size: 0.9em; }
            ul, ol { padding-left: 18px; margin: 6px 0; }
            li { margin-bottom: 3px; font-size: 13px; color: #3c4043; line-height: 1.45; }
            hr { margin: 14px 0; border: none; border-top: 1px solid #e8eaed; }
            table { border-collapse: collapse; width: 100%; margin: 12px 0; }
            th, td { border: 1px solid #dadce0; padding: 6px 10px; text-align: left; }
            th { background-color: #f8f9fa; font-weight: 600; }
            a { color: #1a73e8; text-decoration: none; font-weight: 600; }
            a:hover { text-decoration: underline; }
            .footer {
              margin-top: 24px;
              padding: 18px 16px;
              border-top: 1px solid #e8eaed;
              background: #fafafa;
              text-align: center;
              font-size: 12px;
              color: #5f6368;
            }
          </style>
        </head>
        <body>
          <div class="card-wrapper">
            <img src="${headerImageUrl}" alt="Header" class="header-banner" />
            <div class="header-meta">
              <span class="badge">🎤 Official Speaker Handbook</span>
              <span class="verified-badge">✨ Verified Event Access</span>
              <div class="event-title">${event.title}</div>
              <div class="event-subtitle">Guidelines, slide dimensions, stage equipment, and logistics for confirmed speakers.</div>
              <div class="meta-row">
                <span class="meta-item">📅 ${formattedDate}</span>
                ${venueName ? `<span class="meta-item">📍 ${venueName}</span>` : ""}
                <span class="meta-item">📊 16:9 Widescreen Slides</span>
              </div>
            </div>
            <div class="body-container">
              ${contentHtml}
              <div style="margin-top: 20px; padding-top: 16px; border-top: 1px solid #e8eaed;">
                <h3 style="margin-top: 0; margin-bottom: 8px; font-size: 12.5px; text-transform: uppercase; letter-spacing: 0.5px; color: #5f6368;">Official Slide Decks &amp; Resources</h3>
                ${slidesBlock}
              </div>
            </div>
            <div class="footer">
              <img src="https://assets.gdgjakarta.org/gdg-jakarta/logo/gdg-sign-bubble-transparent.png" style="width: 110px; display: inline-block; margin-bottom: 6px;" alt="GDG Jakarta" />
              <div>Google Developer Group (GDG) Jakarta &bull; Empowering developers across Indonesia</div>
            </div>
          </div>
        </body>
      </html>
    `;
  }, [
    handbookContent,
    config.active_slide_preset,
    config.custom_slide_template_url,
    event,
    existingEventsWithTemplates,
    officialPresets.gdg_default,
    officialPresets,
  ]);

  // Render HTML preview for Speaker Invitation Email
  const invitationEmailHtmlPreview = useMemo(() => {
    try {
      const simulatedData = getDefaultTemplateDataForType("speaker_invitation", event);
      return interpolateTemplateHtml(invitationEmailHtml, simulatedData);
    } catch (err) {
      console.error("[SpeakersTab] Failed to interpolate invitation email HTML:", err);
      return invitationEmailHtml;
    }
  }, [invitationEmailHtml, event]);

  return (
    <div className="min-w-0 space-y-6">
      {/* Top Banner / Share Link Card */}
      <Card className="border-primary/20 bg-primary/5">
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Mic className="size-5 shrink-0 text-primary" />
              <CardTitle className="min-w-0 break-words text-base sm:text-lg">
                Speaker Confirmation & Handbook
              </CardTitle>
              <Badge variant={config.enabled ? "default" : "secondary"} className="shrink-0">
                {config.enabled ? "Active" : "Closed"}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleCopyLink(confirmationLink, "Speaker confirmation form link")}
                disabled={!config.enabled}
              >
                <Copy className="mr-1.5 size-3.5" />
                Copy Confirmation Link
              </Button>
              <Button variant="outline" size="sm" onClick={() => handleCopyLink(handbookLink, "Speaker handbook link")}>
                <ExternalLink className="mr-1.5 size-3.5" />
                Copy Handbook Link
              </Button>
            </div>
          </div>
          <CardDescription className="min-w-0 break-words">
            Speakers receive an instant invitation email and Google Calendar invite upon filling out their confirmation
            form.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 pt-0">
          <div className="flex min-w-0 flex-col gap-2 rounded-md border bg-background p-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1 break-all text-muted-foreground text-xs sm:truncate">
              <span className="font-semibold text-foreground">Form URL: </span>
              {confirmationLink || "Generating..."}
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 shrink-0 self-start text-muted-foreground text-xs hover:text-foreground sm:self-auto"
              onClick={handleRegenerateToken}
              disabled={isPending}
            >
              <RefreshCw className="mr-1 size-3" />
              Regenerate Token
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Sub Tabs */}
      <Tabs value={activeSubTab} onValueChange={(v) => setActiveSubTab(v as typeof activeSubTab)}>
        <div className="w-full max-w-full overflow-x-auto scrollbar-none tabs-scroll-fade pb-1">
          <TabsList className="inline-flex h-9 w-max items-center justify-start gap-1 rounded-lg bg-muted p-1 text-muted-foreground group-data-horizontal/tabs:h-9">
            <TabsTrigger value="roster" className="flex-none shrink-0 gap-1.5 px-3 py-1.5 text-xs sm:text-sm">
              <Users className="size-4" />
              Speakers ({confirmations.length})
            </TabsTrigger>
            <TabsTrigger value="handbook" className="flex-none shrink-0 gap-1.5 px-3 py-1.5 text-xs sm:text-sm">
              <Laptop className="size-4" />
              Speaker Handbook
            </TabsTrigger>
            <TabsTrigger value="invitation_email" className="flex-none shrink-0 gap-1.5 px-3 py-1.5 text-xs sm:text-sm">
              <Mail className="size-4" />
              Invitation Email
            </TabsTrigger>
            <TabsTrigger value="appreciation" className="flex-none shrink-0 gap-1.5 px-3 py-1.5 text-xs sm:text-sm">
              <Award className="size-4" />
              Appreciation Certificates
            </TabsTrigger>
            <TabsTrigger value="settings" className="flex-none shrink-0 gap-1.5 px-3 py-1.5 text-xs sm:text-sm">
              <Calendar className="size-4" />
              Settings
            </TabsTrigger>
          </TabsList>
        </div>

        {/* 1. SPEAKERS ROSTER */}
        <TabsContent value="roster" className="space-y-4 pt-4">
          <Card>
            <CardHeader className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <CardTitle className="text-lg">Confirmed Speakers ({confirmations.length})</CardTitle>
                  <CardDescription className="min-w-0 break-words">
                    Manage confirmed speakers, track session slots, presentation slide links, and Bevy roster
                    synchronization.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <Input
                    placeholder="Search speaker by name, email, or talk title..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full min-w-0 text-sm sm:max-w-md"
                  />
                  <Button
                    type="button"
                    variant={accessibilityFilter ? "secondary" : "outline"}
                    size="sm"
                    onClick={() => setAccessibilityFilter((prev) => !prev)}
                  >
                    Accessibility
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canAddSpeaker && (
                    <Button
                      variant="default"
                      size="sm"
                      onClick={() => {
                        resetAddSpeakerForm();
                        setIsAddSpeakerOpen(true);
                      }}
                    >
                      <UserPlus className="mr-1.5 size-3.5" />
                      Add Speaker
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      startTransition(async () => {
                        const res = await getEventSpeakerConfirmationsAction(eventId);
                        if (res.success && res.confirmations) {
                          setConfirmations(res.confirmations);
                          toast.success("Roster refreshed!");
                        }
                      });
                    }}
                    disabled={isPending}
                  >
                    <RefreshCw className={`mr-1.5 size-3.5 ${isPending ? "animate-spin" : ""}`} />
                    Refresh
                  </Button>
                </div>
              </div>

              <div className="min-w-0 overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Speaker</TableHead>
                      <TableHead>Talk Title &amp; Type</TableHead>
                      <TableHead>Session Slot</TableHead>
                      <TableHead>Slides URL</TableHead>
                      <TableHead>Invited &amp; Calendar</TableHead>
                      <TableHead>Bevy Sync</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loadingConfirmations ? (
                      Array.from({ length: 4 }).map((_, idx) => (
                        <TableRow key={`shimmer-conf-${idx}`}>
                          <TableCell>
                            <div className="flex items-start gap-3">
                              <Skeleton className="size-10 shrink-0 rounded-full" />
                              <div className="min-w-0 space-y-1.5">
                                <Skeleton className="h-4 w-36" />
                                <Skeleton className="h-3 w-48" />
                                <Skeleton className="h-3 w-28" />
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1.5">
                              <Skeleton className="h-4 w-52" />
                              <Skeleton className="h-3 w-32" />
                            </div>
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-40" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-28" />
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              <Skeleton className="h-4 w-20" />
                              <Skeleton className="h-3 w-16" />
                            </div>
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-5 w-20 rounded-full" />
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Skeleton className="size-7 rounded-md" />
                              <Skeleton className="size-7 rounded-md" />
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    ) : filteredConfirmations.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
                          No speaker confirmations yet. Share the confirmation form link to get started.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredConfirmations.map((conf) => {
                        const initials = conf.full_name
                          .split(" ")
                          .map((n) => n[0])
                          .slice(0, 2)
                          .join("")
                          .toUpperCase();

                        return (
                          <TableRow
                            key={conf.id}
                            className="cursor-pointer"
                            onClick={() => handleOpenSpeakerDetails(conf)}
                          >
                            <TableCell>
                              <div className="flex items-start gap-3">
                                <Avatar className="size-10 shrink-0 border bg-muted">
                                  {conf.speaker_profile_url && (
                                    <AvatarImage
                                      src={conf.speaker_profile_url}
                                      alt={conf.full_name}
                                      className="object-cover"
                                    />
                                  )}
                                  <AvatarFallback className="font-semibold text-xs">{initials || "SP"}</AvatarFallback>
                                </Avatar>
                                <div className="min-w-0">
                                  <div className="font-medium flex flex-wrap items-center gap-1.5">
                                    <span>{conf.full_name}</span>
                                    <AccessibilityIndicatorBadge record={conf} />
                                  </div>
                                  <div className="text-muted-foreground text-xs">{conf.speaker_email}</div>
                                  <div className="text-[11px] text-muted-foreground">
                                    {conf.job_title} {conf.company_institution ? `at ${conf.company_institution}` : ""}
                                  </div>
                                  {conf.is_from_google_ecosystem && conf.is_from_google_ecosystem !== "None above" && (
                                    <div className="mt-1 flex flex-wrap items-center gap-1">
                                      <Badge
                                        variant="secondary"
                                        className="h-4 shrink-0 bg-amber-500/10 px-1 font-semibold text-[9px] text-amber-700 dark:text-amber-400"
                                      >
                                        {conf.is_from_google_ecosystem}
                                      </Badge>
                                      {conf.ecosystem_details && (
                                        <span className="whitespace-normal break-words text-[10px] text-muted-foreground">
                                          ({conf.ecosystem_details})
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  {(conf.tshirt_size ||
                                    (conf.swag_selections && Object.keys(conf.swag_selections).length > 0)) && (
                                    <div className="mt-1 flex items-start gap-1 text-[10px] text-muted-foreground">
                                      <Shirt className="mt-0.5 size-3 shrink-0 text-sky-500" />
                                      <span className="whitespace-normal break-words">
                                        {conf.swag_selections && Object.keys(conf.swag_selections).length > 0
                                          ? Object.entries(conf.swag_selections)
                                              .map(([k, v]) => `${resolveSwagItemName(k)}: ${v}`)
                                              .join(", ")
                                          : conf.tshirt_size}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="line-clamp-1 font-medium">{conf.talk_title}</div>
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                {conf.talk_type &&
                                  conf.talk_type.trim().toLowerCase().replace(/s$/, "") !==
                                    (conf.presenter_role === "speakers"
                                      ? "speaker"
                                      : conf.presenter_role?.replace(/s$/, "").toLowerCase()) && (
                                    <Badge variant="outline" className="text-[10px]">
                                      {conf.talk_type}
                                    </Badge>
                                  )}
                                {conf.presenter_role && (
                                  <Badge
                                    variant="secondary"
                                    className="bg-blue-500/10 text-[9px] text-blue-700 capitalize dark:text-blue-300"
                                  >
                                    {conf.presenter_role === "speakers"
                                      ? "Speaker"
                                      : conf.presenter_role.replace(/s$/, "")}
                                  </Badge>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs">
                              {conf.session_slot ? (
                                conf.session_slot
                              ) : (
                                <span className="text-[11px] text-muted-foreground italic">Unassigned</span>
                              )}
                            </TableCell>
                            <TableCell>
                              {conf.presentation_slides_url ? (
                                <a
                                  href={conf.presentation_slides_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 text-primary text-xs hover:underline"
                                >
                                  View Slides
                                  <ExternalLink className="size-3" />
                                </a>
                              ) : (
                                <span className="text-muted-foreground text-xs">Pending</span>
                              )}
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-col gap-1">
                                <div className="flex items-center gap-1 text-[11px]">
                                  {conf.invitation_email_sent ? (
                                    <Badge
                                      variant="secondary"
                                      className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                    >
                                      <CheckCircle2 className="mr-1 size-3" /> Email Sent
                                    </Badge>
                                  ) : (
                                    <Badge variant="outline" className="text-amber-600">
                                      Email Failed
                                    </Badge>
                                  )}
                                </div>
                                {conf.calendar_invite_sent ? (
                                  <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                                    <span>✓ Calendar invited</span>
                                    {conf.calendar_event_url && (
                                      <a
                                        href={conf.calendar_event_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="inline-flex items-center gap-0.5 text-primary hover:underline"
                                        title="Open Google Calendar Event"
                                      >
                                        <ExternalLink className="size-2.5" />
                                      </a>
                                    )}
                                  </div>
                                ) : conf.calendar_invite_error ? (
                                  <div
                                    className="max-w-[140px] truncate text-[10px] text-destructive"
                                    title={conf.calendar_invite_error}
                                  >
                                    ⚠ Cal: {conf.calendar_invite_error}
                                  </div>
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell>
                              {conf.bevy_synced || conf.bevy_person_id ? (
                                <Badge variant="secondary" className="bg-blue-500/10 text-blue-600 dark:text-blue-400">
                                  Bevy #{conf.bevy_person_id}
                                </Badge>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSyncToBevy(conf);
                                  }}
                                  disabled={isPending}
                                >
                                  Sync to Bevy
                                </Button>
                              )}
                            </TableCell>
                            <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-8"
                                  title="Edit speaker profile and sync to Bevy"
                                  onClick={() => handleOpenEditSpeaker(conf)}
                                >
                                  <Pencil className="size-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-8"
                                  title="View submitted confirmation details"
                                  onClick={() => handleOpenSpeakerDetails(conf)}
                                >
                                  <Eye className="size-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-8"
                                  title="Resend invitation email"
                                  onClick={() => handleResendInvitation(conf)}
                                  disabled={isPending}
                                >
                                  <Send className="size-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-8 text-destructive"
                                  title="Delete confirmation"
                                  onClick={() => handleDeleteConfirmation(conf)}
                                  disabled={isPending}
                                >
                                  <Trash2 className="size-4" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 2. SPEAKER HANDBOOK EDITOR */}
        <TabsContent value="handbook" className="space-y-4 pt-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h3 className="font-semibold text-base">Speaker Handbook Content & Slide Templates</h3>
              <p className="break-words text-muted-foreground text-xs">
                Edit the markdown handbook visible to speakers at{" "}
                <code className="break-all">/events/{eventId}/speaker-handbook</code>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" asChild>
                <a
                  href={`/events/${eventId}/speaker-handbook?token=${config.share_token}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="size-3.5" />
                  View Published Page
                </a>
              </Button>
              <Button
                size="sm"
                onClick={handleSaveHandbook}
                disabled={isSavingHandbook || handbookContent === config.handbook_content}
              >
                {isSavingHandbook ? "Saving..." : "Save Handbook"}
              </Button>
            </div>
          </div>

          <HtmlEditorPreview
            value={handbookContent || ""}
            onChange={setHandbookContent}
            language="markdown"
            editorTitle="Speaker Handbook (Markdown)"
            editorSubTitle="(Drop event data tokens anywhere)"
            customRender={() => handbookHtmlPreview}
            showTokenPanel={true}
            hideAttendeeTokens={true}
            hideSheetTokens={true}
            hideBlocks={true}
            hideSampleDataToggle={true}
          />
        </TabsContent>

        {/* 3. SPEAKER INVITATION EMAIL TEMPLATE */}
        <TabsContent value="appreciation" className="space-y-4 pt-4">
          <SpeakerAppreciationPanel event={event} confirmations={confirmations} />
        </TabsContent>

        <TabsContent value="invitation_email" className="space-y-4 pt-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h3 className="font-semibold text-base">Speaker Invitation Email Template</h3>
              <p className="break-words text-muted-foreground text-xs">
                Sent automatically when a speaker is confirmed or manually resent from the roster tab. Includes session
                details, checklist, and handbook links.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleResetInvitationEmail}
                disabled={isSavingInvitationEmail}
              >
                Reset to Default
              </Button>
              <Button
                size="sm"
                onClick={handleSaveInvitationEmail}
                disabled={isSavingInvitationEmail || invitationEmailHtml === savedInvitationEmailHtml}
              >
                {isSavingInvitationEmail ? "Saving..." : "Save Email Template"}
              </Button>
            </div>
          </div>

          <HtmlEditorPreview
            value={invitationEmailHtml}
            onChange={setInvitationEmailHtml}
            language="html"
            editorTitle="Speaker Invitation HTML"
            editorSubTitle="(Live simulated preview)"
            customRender={() => invitationEmailHtmlPreview}
            showTokenPanel={true}
            hideSheetTokens={true}
            hideSampleDataToggle={true}
          />
        </TabsContent>

        {/* 4. SETTINGS */}
        <TabsContent value="settings" className="space-y-4 pt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Speaker Workflow Configuration</CardTitle>
              <CardDescription>
                Customize speaker submission rules and active presentation slide templates.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <Label>Enable Speaker Confirmation Form</Label>
                  <p className="text-muted-foreground text-xs">
                    When disabled, the public confirmation form is closed to new submissions.
                  </p>
                </div>
                <Switch
                  className="shrink-0"
                  checked={config.enabled}
                  onCheckedChange={(checked) => handleSaveConfig({ enabled: checked })}
                />
              </div>

              <div className="space-y-2">
                <div className="space-y-0.5">
                  <Label>Presentation Slide Template</Label>
                  <p className="text-muted-foreground text-xs">
                    Choose from standard official presets, existing past events, or add a custom template URL.
                  </p>
                </div>
                <Select
                  value={
                    config.custom_slide_template_url ? "custom_preset" : config.active_slide_preset || "gdg_default"
                  }
                  onValueChange={(val: string) => {
                    if (val === "__add_new_preset__") {
                      setCustomPresetUrlInput(config.custom_slide_template_url || "");
                      setIsAddingCustomPreset(true);
                      return;
                    }
                    if (val === "custom_preset") {
                      // Already on custom preset
                      return;
                    }
                    // Reset custom override when picking a standard preset or existing event
                    handleSaveConfig({
                      active_slide_preset: val,
                      custom_slide_template_url: "",
                    });
                    setIsAddingCustomPreset(false);
                    const matchedEvent = existingEventsWithTemplates.find((e) => e.id === val);
                    if (matchedEvent) {
                      toast.info(`Selected "${matchedEvent.label}". URL: ${matchedEvent.url}`);
                    }
                  }}
                >
                  <SelectTrigger className="!h-auto min-h-[58px] w-full min-w-0 max-w-md gap-3 px-4 py-3 text-left">
                    <SelectValue placeholder="Select template from existing event or preset" />
                  </SelectTrigger>
                  <SelectContent className="max-w-[calc(100vw-2rem)]">
                    <SelectGroup>
                      <SelectLabel className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                        Official Presets
                      </SelectLabel>
                      {Object.entries(officialPresets).map(([key, preset]) => (
                        <SelectItem key={key} value={key}>
                          <div className="flex min-w-0 flex-col text-left">
                            <span className="font-medium">
                              {preset.label} {preset.is_default ? "(Default)" : ""}
                            </span>
                            <span className="max-w-[calc(100vw-5rem)] truncate font-mono text-[11px] text-muted-foreground sm:max-w-sm">
                              {preset.url}
                            </span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectGroup>

                    {existingEventsWithTemplates.length > 0 && (
                      <>
                        <SelectSeparator />
                        <SelectGroup>
                          <SelectLabel className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                            From Existing Events ({existingEventsWithTemplates.length})
                          </SelectLabel>
                          {existingEventsWithTemplates.map((item) => (
                            <SelectItem key={item.id} value={item.id}>
                              <div className="flex min-w-0 flex-col text-left">
                                <span className="font-medium">{item.label}</span>
                                <span className="max-w-[calc(100vw-5rem)] truncate font-mono text-[11px] text-muted-foreground sm:max-w-sm">
                                  {item.url}
                                </span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </>
                    )}

                    {config.custom_slide_template_url && (
                      <>
                        <SelectSeparator />
                        <SelectGroup>
                          <SelectLabel className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                            Custom Template
                          </SelectLabel>
                          <SelectItem value="custom_preset">
                            <div className="flex min-w-0 flex-col text-left">
                              <span className="font-medium">Custom Template URL</span>
                              <span className="max-w-[calc(100vw-5rem)] truncate font-mono text-[11px] text-muted-foreground sm:max-w-sm">
                                {config.custom_slide_template_url}
                              </span>
                            </div>
                          </SelectItem>
                        </SelectGroup>
                      </>
                    )}

                    <SelectSeparator />
                    <SelectItem
                      value="__add_new_preset__"
                      className="cursor-pointer py-2 font-medium text-primary focus:text-primary"
                    >
                      <div className="flex items-center gap-1.5">
                        <Plus className="size-4 shrink-0 text-primary" />
                        <span>+ Add New Preset / Custom URL</span>
                      </div>
                    </SelectItem>
                  </SelectContent>
                </Select>

                {/* Inline form when adding or editing a custom preset */}
                {isAddingCustomPreset && (
                  <div className="w-full max-w-md space-y-2.5 rounded-lg border border-primary/30 bg-primary/5 p-3">
                    <div className="flex items-center justify-between font-medium text-xs">
                      <span className="flex items-center gap-1.5 text-primary">
                        <Plus className="size-3.5" />
                        Add Custom Slide Template URL
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                        onClick={() => setIsAddingCustomPreset(false)}
                      >
                        <X className="size-3.5" />
                      </Button>
                    </div>
                    <Input
                      placeholder="https://docs.google.com/presentation/d/.../copy"
                      value={customPresetUrlInput}
                      onChange={(e) => setCustomPresetUrlInput(e.target.value)}
                      className="h-9 bg-background text-xs"
                      autoFocus
                    />
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => {
                          setIsAddingCustomPreset(false);
                          setCustomPresetUrlInput("");
                        }}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 text-xs"
                        disabled={!customPresetUrlInput.trim()}
                        onClick={() => {
                          const trimmed = customPresetUrlInput.trim();
                          if (!trimmed) return;
                          handleSaveConfig({ custom_slide_template_url: trimmed });
                          setIsAddingCustomPreset(false);
                          toast.success("Custom slide template URL saved!");
                        }}
                      >
                        Save Preset
                      </Button>
                    </div>
                  </div>
                )}

                {/* Direct quick link to open/preview currently selected template */}
                {(() => {
                  const selectedOpt =
                    existingEventsWithTemplates.find((e) => e.id === config.active_slide_preset) ||
                    officialPresets[config.active_slide_preset || "gdg_default"] ||
                    officialPresets.gdg_default ||
                    SPEAKER_SLIDE_TEMPLATE_PRESETS.gdg_default;
                  const activeUrl = config.custom_slide_template_url || selectedOpt?.url;
                  if (!activeUrl) return null;
                  return (
                    <div className="flex min-w-0 flex-wrap items-center gap-2 pt-1 text-xs">
                      <span className="shrink-0 text-muted-foreground">Active Template Link:</span>
                      <a
                        href={activeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-1 break-all font-medium text-primary hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {config.custom_slide_template_url
                            ? "Custom Slide Template"
                            : selectedOpt?.label || "Slide Template"}
                        </span>
                        <span className="font-normal text-muted-foreground">({activeUrl})</span>
                      </a>
                      {config.custom_slide_template_url && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-5 px-1.5 text-[11px] text-destructive hover:bg-destructive/10"
                          onClick={() => {
                            handleSaveConfig({ custom_slide_template_url: "" });
                            toast.info("Custom slide template removed.");
                          }}
                        >
                          Clear custom
                        </Button>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="space-y-2">
                <Label>Maximum Speaker Photo Upload Size (MB)</Label>
                <div className="flex flex-wrap items-center gap-3">
                  <Input
                    type="number"
                    min={1}
                    max={25}
                    value={config.max_photo_size_mb ?? 5}
                    onChange={(e) => {
                      const val = e.target.value;
                      setConfig((prev) => ({
                        ...prev,
                        max_photo_size_mb: val === "" ? 5 : Number(val),
                      }));
                    }}
                    onBlur={() => handleSaveConfig({ max_photo_size_mb: config.max_photo_size_mb ?? 5 })}
                    className="w-28 shrink-0"
                  />
                  <span className="min-w-0 flex-1 text-muted-foreground text-xs">
                    Megabytes (default 5 MB, maximum 25 MB). Applies to direct R2 bucket uploads.
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Speaker Swag & Merchandise Configuration */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Shirt className="size-4 text-primary" />
                Speaker Swag &amp; Merchandise Configuration
              </CardTitle>
              <CardDescription>
                Configure which items appear in the Speaker Swag &amp; Logistics section on the confirmation form. You
                can select from event merchandise or add custom speaker-only swag.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <Label>Enable Speaker Swag Section</Label>
                  <p className="text-muted-foreground text-xs">
                    When enabled, speakers are prompted to choose sizes / variants for commemorative merchandise.
                  </p>
                </div>
                <Switch
                  className="shrink-0"
                  checked={config.show_swag_section ?? true}
                  onCheckedChange={(checked) => handleSaveConfig({ show_swag_section: checked })}
                />
              </div>

              {(config.show_swag_section ?? true) && (
                <div className="space-y-5 border-t pt-2">
                  {/* 1. From Event Merchandise Catalog */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                        Event Merchandise Catalog ({event.merchandise?.length || 0})
                      </Label>
                      {event.merchandise && event.merchandise.length > 0 && (
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => {
                              const allIds = event.merchandise?.map((m) => m.id) || [];
                              handleSaveConfig({ selected_merchandise_ids: allIds });
                            }}
                          >
                            Select All
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-[11px] text-muted-foreground"
                            onClick={() => {
                              handleSaveConfig({ selected_merchandise_ids: [] });
                            }}
                          >
                            Clear All
                          </Button>
                        </div>
                      )}
                    </div>

                    {!event.merchandise || event.merchandise.length === 0 ? (
                      <div className="rounded-md border border-dashed p-3 text-center text-muted-foreground text-xs">
                        No merchandise registered under this event. You can add custom speaker swag below or use default
                        sizing.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {event.merchandise.map((m) => {
                          const isSelected =
                            config.selected_merchandise_ids === undefined ||
                            config.selected_merchandise_ids.includes(m.id);
                          const sizeVar =
                            m.variations?.find((v) => v.name.toLowerCase().includes("size")) || m.variations?.[0];
                          const optionsList = sizeVar?.options?.join(", ") || "S, M, L, XL, 2XL, 3XL";

                          return (
                            <div
                              key={m.id}
                              className={`flex items-start gap-3 rounded-lg border p-3 transition-all ${
                                isSelected
                                  ? "border-primary/50 bg-primary/5"
                                  : "border-border opacity-70 hover:bg-muted/40"
                              }`}
                            >
                              <div className="pt-0.5">
                                <Switch
                                  id={`merch_toggle_${m.id}`}
                                  checked={isSelected}
                                  onCheckedChange={(checked) => {
                                    const current =
                                      config.selected_merchandise_ids ?? event.merchandise?.map((x) => x.id) ?? [];
                                    const updated = !checked ? current.filter((id) => id !== m.id) : [...current, m.id];
                                    handleSaveConfig({ selected_merchandise_ids: updated });
                                  }}
                                />
                              </div>
                              <Label htmlFor={`merch_toggle_${m.id}`} className="min-w-0 flex-1 cursor-pointer">
                                <div className="truncate font-semibold text-xs">{m.name}</div>
                                <div className="line-clamp-1 text-[11px] text-muted-foreground">
                                  Variants: {optionsList}
                                </div>
                              </Label>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 2. Custom Swags (Not in Merchandise Catalog) */}
                  <div className="space-y-3 border-t pt-3">
                    <Label className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                      Custom Speaker Swag (Not in Merchandise Catalog)
                    </Label>
                    <p className="text-muted-foreground text-xs">
                      Add exclusive speaker items like jackets, customized hoodies, or unique conference gifts.
                    </p>

                    {/* List of existing custom swags */}
                    {config.custom_swags && config.custom_swags.length > 0 && (
                      <div className="space-y-2">
                        {config.custom_swags.map((cs, idx) => {
                          const isDefault = cs.id === "default_tshirt" || cs.is_default;
                          const isHidden = Boolean(cs.hidden);

                          return (
                            <div
                              key={cs.id || idx}
                              className={`flex items-start justify-between gap-2 rounded-lg border p-3 transition-colors ${
                                isHidden ? "border-dashed bg-muted/40 opacity-75" : "bg-background"
                              }`}
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`font-semibold text-xs ${isHidden ? "text-muted-foreground line-through" : ""}`}
                                  >
                                    {cs.label}
                                  </span>
                                  {isDefault && (
                                    <Badge variant="secondary" className="px-1.5 py-0 font-normal text-[10px]">
                                      Default Item
                                    </Badge>
                                  )}
                                  {isHidden && (
                                    <Badge
                                      variant="outline"
                                      className="border-amber-500/30 px-1.5 py-0 font-normal text-[10px] text-amber-600 text-muted-foreground dark:text-amber-400"
                                    >
                                      Hidden from form
                                    </Badge>
                                  )}
                                </div>
                                {cs.description && (
                                  <p className="break-words text-[11px] text-muted-foreground">{cs.description}</p>
                                )}
                                <div className="break-words font-mono text-[10px] text-muted-foreground">
                                  Options: {cs.options?.join(", ") || "Standard"}
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                {/* Edit Button */}
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  title="Edit Swag Item"
                                  className="size-7 text-muted-foreground hover:text-foreground"
                                  onClick={() => {
                                    setEditingSwagIndex(idx);
                                    setEditSwagLabel(cs.label);
                                    setEditSwagDesc(cs.description || "");
                                    setEditSwagOptions(cs.options?.join(", ") || "");
                                  }}
                                >
                                  <Pencil className="size-3.5" />
                                </Button>

                                {/* Show/Hide Toggle (Eye) */}
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  title={isHidden ? "Show on speaker confirmation" : "Hide from speaker confirmation"}
                                  className={`size-7 ${
                                    isHidden
                                      ? "text-amber-600 hover:text-amber-700 dark:text-amber-400"
                                      : "text-muted-foreground hover:text-foreground"
                                  }`}
                                  onClick={() => {
                                    const updated = (config.custom_swags || []).map((item, i) =>
                                      i === idx ? { ...item, hidden: !item.hidden } : item,
                                    );
                                    handleSaveConfig({ custom_swags: updated });
                                    toast.success(
                                      `${cs.label} is now ${!isHidden ? "hidden from" : "visible on"} confirmation form.`,
                                    );
                                  }}
                                >
                                  {isHidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                                </Button>

                                {/* Delete Button - Disabled for default T-Shirt */}
                                {!isDefault ? (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    title="Delete Swag Item"
                                    className="size-7 text-destructive hover:text-destructive"
                                    onClick={() => {
                                      const updated = (config.custom_swags || []).filter((_, i) => i !== idx);
                                      handleSaveConfig({ custom_swags: updated });
                                    }}
                                  >
                                    <Trash2 className="size-3.5" />
                                  </Button>
                                ) : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Add Custom Swag Form */}
                    <div className="space-y-3 rounded-lg border border-dashed bg-muted/20 p-3">
                      <div className="flex items-center gap-1.5 font-semibold text-xs">
                        <Plus className="size-3.5 text-primary" />
                        Add New Speaker Swag Item
                      </div>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div className="space-y-1">
                          <span className="text-[11px] text-muted-foreground">Item Name *</span>
                          <Input
                            placeholder="e.g. Speaker Bomber Jacket"
                            value={newCustomSwagLabel}
                            onChange={(e) => setNewCustomSwagLabel(e.target.value)}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="text-[11px] text-muted-foreground">Description / Notes</span>
                          <Input
                            placeholder="e.g. Unisex Black GDG Windbreaker"
                            value={newCustomSwagDesc}
                            onChange={(e) => setNewCustomSwagDesc(e.target.value)}
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <span className="text-[11px] text-muted-foreground">Sizes / Variations (Comma separated)</span>
                        <Input
                          placeholder="S, M, L, XL, 2XL, 3XL"
                          value={newCustomSwagOptions}
                          onChange={(e) => setNewCustomSwagOptions(e.target.value)}
                          className="h-8 text-xs"
                        />
                      </div>
                      <div className="flex justify-end pt-1">
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 text-xs"
                          disabled={!newCustomSwagLabel.trim()}
                          onClick={() => {
                            if (!newCustomSwagLabel.trim()) return;
                            const options = newCustomSwagOptions
                              .split(",")
                              .map((o) => o.trim())
                              .filter(Boolean);
                            const newItem = {
                              id: `swag_${Date.now()}`,
                              label: newCustomSwagLabel.trim(),
                              description: newCustomSwagDesc.trim() || undefined,
                              options: options.length ? options : ["S", "M", "L", "XL", "2XL"],
                            };
                            const updated = [...(config.custom_swags || []), newItem];
                            handleSaveConfig({ custom_swags: updated });
                            setNewCustomSwagLabel("");
                            setNewCustomSwagDesc("");
                            setNewCustomSwagOptions("S, M, L, XL, 2XL, 3XL");
                          }}
                        >
                          <Plus className="mr-1 size-3" />
                          Add Swag Item
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Google Calendar Automation & Multi-Invite Configuration */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Calendar className="size-4 text-primary" />
                Google Calendar Invites & Schedule Details
              </CardTitle>
              <CardDescription>
                Configure automatic Google Calendar invitations sent to confirmed speakers upon submission. Supports
                main event, session time slot, and after-party/dinner invitations.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* 1. Main Event Invite */}
              <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <Label className="font-semibold text-sm">Main Event Calendar Invite</Label>
                    <p className="text-muted-foreground text-xs">
                      Invites speakers to the entire event schedule (
                      {event.start_date
                        ? new Date(event.start_date).toLocaleDateString("en-US", {
                            weekday: "short",
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })
                        : "Event Date"}
                      ).
                    </p>
                  </div>
                  <Switch
                    className="shrink-0"
                    checked={config.calendar_invites?.invite_main_event ?? true}
                    onCheckedChange={(checked) =>
                      handleSaveConfig({
                        calendar_invites: {
                          ...config.calendar_invites,
                          invite_main_event: checked,
                        },
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5 rounded-md border bg-background/60 p-2.5 text-muted-foreground text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-foreground">Location formatting based on event format:</span>
                    {event.audience_type === "VIRTUAL" ? (
                      <Badge
                        variant="outline"
                        className="h-5 gap-1 border-blue-500/25 bg-blue-500/10 px-1.5 font-medium text-[10px] text-blue-600 dark:text-blue-400"
                      >
                        <Laptop className="size-2.5" /> Virtual
                      </Badge>
                    ) : event.audience_type === "HYBRID" ? (
                      <Badge
                        variant="outline"
                        className="h-5 gap-1 border-purple-500/25 bg-purple-500/10 px-1.5 font-medium text-[10px] text-purple-600 dark:text-purple-400"
                      >
                        <Laptop className="size-2.5" /> Hybrid
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="h-5 gap-1 border-emerald-500/25 bg-emerald-500/10 px-1.5 font-medium text-[10px] text-emerald-600 dark:text-emerald-400"
                      >
                        <MapPin className="size-2.5" /> In-Person
                      </Badge>
                    )}
                  </div>
                  {event.audience_type === "VIRTUAL" && (
                    <p>• Virtual Event: Shows virtual venue / join link directly in calendar location.</p>
                  )}
                  {event.audience_type === "HYBRID" && (
                    <p>
                      • Hybrid Event: Shows Google Maps venue link in calendar location and adds virtual join URL in
                      description.
                    </p>
                  )}
                  {(!event.audience_type || event.audience_type === "IN_PERSON") && (
                    <p>
                      • In-Person: Shows Google Maps venue link ({event.venue?.name || "Venue"}) in calendar location.
                    </p>
                  )}
                </div>
                <div className="space-y-1.5 pt-1">
                  <Label className="font-normal text-xs">Main Event Description Notes (Optional)</Label>
                  <Textarea
                    placeholder="Add custom notes or logistics instructions appended to the calendar invite description..."
                    rows={2}
                    value={config.calendar_invites?.main_event_notes ?? ""}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        calendar_invites: {
                          ...prev.calendar_invites,
                          main_event_notes: e.target.value,
                        },
                      }))
                    }
                    onBlur={() =>
                      handleSaveConfig({
                        calendar_invites: {
                          ...config.calendar_invites,
                          main_event_notes: config.calendar_invites?.main_event_notes,
                        },
                      })
                    }
                    className="text-xs"
                  />
                </div>
              </div>

              {/* 2. Agenda Session Slot Invite */}
              <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <Label className="font-semibold text-sm">Speaker Session Slot Invite (Agenda)</Label>
                    <p className="text-muted-foreground text-xs">
                      Creates a dedicated calendar invitation for the speaker&apos;s specific talk time slot based on
                      their Bevy Agenda binding.
                    </p>
                  </div>
                  <Switch
                    className="shrink-0"
                    checked={config.calendar_invites?.invite_agenda_session ?? true}
                    onCheckedChange={(checked) =>
                      handleSaveConfig({
                        calendar_invites: {
                          ...config.calendar_invites,
                          invite_agenda_session: checked,
                        },
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5 pt-1">
                  <Label className="font-normal text-xs">Session Slot Description Notes (Optional)</Label>
                  <Textarea
                    placeholder="e.g. Please arrive 15 minutes prior to your stage slot for microphone and slide check..."
                    rows={2}
                    value={config.calendar_invites?.agenda_session_notes ?? ""}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        calendar_invites: {
                          ...prev.calendar_invites,
                          agenda_session_notes: e.target.value,
                        },
                      }))
                    }
                    onBlur={() =>
                      handleSaveConfig({
                        calendar_invites: {
                          ...config.calendar_invites,
                          agenda_session_notes: config.calendar_invites?.agenda_session_notes,
                        },
                      })
                    }
                    className="text-xs"
                  />
                </div>
              </div>

              {/* 3. Dinner / After Party Invite */}
              <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <Label className="flex items-center gap-2 font-semibold text-sm">
                      <Utensils className="size-3.5 shrink-0 text-amber-500" />
                      Speaker & Organizer Dinner / After Party Invite
                    </Label>
                    <p className="text-muted-foreground text-xs">
                      Optionally schedule a post-event dinner or speaker reception with Google Maps pinpoint
                      integration.
                    </p>
                  </div>
                  <Switch
                    className="shrink-0"
                    checked={config.calendar_invites?.invite_dinner ?? false}
                    onCheckedChange={(checked) =>
                      handleSaveConfig({
                        calendar_invites: {
                          ...config.calendar_invites,
                          invite_dinner: checked,
                        },
                      })
                    }
                  />
                </div>

                {config.calendar_invites?.invite_dinner && (
                  <div className="mt-3 space-y-4 border-t pt-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Dinner / Party Title</Label>
                      <Input
                        placeholder="e.g. GDG Jakarta Speaker & Organizer Appreciation Dinner"
                        value={config.calendar_invites?.dinner_title ?? ""}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            calendar_invites: {
                              ...prev.calendar_invites,
                              dinner_title: e.target.value,
                            },
                          }))
                        }
                        onBlur={() =>
                          handleSaveConfig({
                            calendar_invites: {
                              ...config.calendar_invites,
                              dinner_title: config.calendar_invites?.dinner_title ?? "",
                            },
                          })
                        }
                        className="text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label className="flex items-center gap-1.5 text-xs">
                          <Clock className="size-3 text-muted-foreground" />
                          Dinner Start Time
                        </Label>
                        <DatePicker
                          withTime
                          value={config.calendar_invites?.dinner_start_time ?? ""}
                          onChange={(val) => {
                            const updated = {
                              ...config.calendar_invites,
                              dinner_start_time: val,
                            };
                            setConfig((prev) => ({ ...prev, calendar_invites: updated }));
                            handleSaveConfig({ calendar_invites: updated });
                          }}
                          placeholder="Pick dinner start time"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="flex items-center gap-1.5 text-xs">
                          <Clock className="size-3 text-muted-foreground" />
                          Dinner End Time
                        </Label>
                        <DatePicker
                          withTime
                          value={config.calendar_invites?.dinner_end_time ?? ""}
                          onChange={(val) => {
                            const updated = {
                              ...config.calendar_invites,
                              dinner_end_time: val,
                            };
                            setConfig((prev) => ({ ...prev, calendar_invites: updated }));
                            handleSaveConfig({ calendar_invites: updated });
                          }}
                          placeholder="Pick dinner end time"
                        />
                      </div>
                    </div>

                    {/* Venue & Google Maps Pinpoint */}
                    <div className="space-y-2 rounded-md border bg-background p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label className="flex items-center gap-1.5 font-semibold text-xs">
                          <MapPin className="size-3.5 shrink-0 text-primary" />
                          Dinner Venue & Location
                        </Label>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setIsDinnerMapOpen(true)}
                          className="h-7 shrink-0 gap-1 px-2.5 text-primary text-xs"
                        >
                          <MapPin className="size-3" />
                          Pick on Google Maps
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div className="space-y-1">
                          <span className="text-[11px] text-muted-foreground">Venue Name</span>
                          <Input
                            placeholder="e.g. Plataran Menteng"
                            value={config.calendar_invites?.dinner_venue_name ?? ""}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                calendar_invites: {
                                  ...prev.calendar_invites,
                                  dinner_venue_name: e.target.value,
                                },
                              }))
                            }
                            onBlur={() =>
                              handleSaveConfig({
                                calendar_invites: {
                                  ...config.calendar_invites,
                                  dinner_venue_name: config.calendar_invites?.dinner_venue_name ?? "",
                                },
                              })
                            }
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="text-[11px] text-muted-foreground">Google Maps URL</span>
                          <Input
                            placeholder="https://maps.google.com/..."
                            value={config.calendar_invites?.dinner_maps_url ?? ""}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                calendar_invites: {
                                  ...prev.calendar_invites,
                                  dinner_maps_url: e.target.value,
                                },
                              }))
                            }
                            onBlur={() =>
                              handleSaveConfig({
                                calendar_invites: {
                                  ...config.calendar_invites,
                                  dinner_maps_url: config.calendar_invites?.dinner_maps_url ?? "",
                                },
                              })
                            }
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[11px] text-muted-foreground">Address</span>
                        <Input
                          placeholder="e.g. Jl. H.O.S. Cokroaminoto No.42, Menteng, Jakarta Pusat"
                          value={config.calendar_invites?.dinner_venue_address ?? ""}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              calendar_invites: {
                                ...prev.calendar_invites,
                                dinner_venue_address: e.target.value,
                              },
                            }))
                          }
                          onBlur={() =>
                            handleSaveConfig({
                              calendar_invites: {
                                ...config.calendar_invites,
                                dinner_venue_address: config.calendar_invites?.dinner_venue_address ?? "",
                              },
                            })
                          }
                          className="h-8 text-xs"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs">Dinner Notes / Dress Code / Logistics</Label>
                      <Textarea
                        placeholder="e.g. Dress code: Smart Casual. Please let us know if you require dietary accommodations."
                        rows={2}
                        value={config.calendar_invites?.dinner_notes ?? ""}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            calendar_invites: {
                              ...prev.calendar_invites,
                              dinner_notes: e.target.value,
                            },
                          }))
                        }
                        onBlur={() =>
                          handleSaveConfig({
                            calendar_invites: {
                              ...config.calendar_invites,
                              dinner_notes: config.calendar_invites?.dinner_notes ?? "",
                            },
                          })
                        }
                        className="text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Dinner Location Google Maps Pinpoint Dialog */}
      <GoogleMapsPinpointDialog
        isOpen={isDinnerMapOpen}
        onOpenChange={setIsDinnerMapOpen}
        title="Pick Dinner / After Party Location"
        description="Search for the restaurant or pinpoint coordinates on the map."
        initialLat={config.calendar_invites?.dinner_latitude ?? event.venue?.latitude ?? -6.1932775}
        initialLng={config.calendar_invites?.dinner_longitude ?? event.venue?.longitude ?? 106.8396981}
        onSelectLocation={(data) => {
          const updated = {
            ...config.calendar_invites,
            dinner_venue_name: data.venueName || config.calendar_invites?.dinner_venue_name || "",
            dinner_venue_address: data.suggestedAddress || config.calendar_invites?.dinner_venue_address || "",
            dinner_maps_url: data.mapsUrl || "",
            dinner_latitude: data.latitude,
            dinner_longitude: data.longitude,
          };
          setConfig((prev) => ({
            ...prev,
            calendar_invites: updated,
          }));
          handleSaveConfig({ calendar_invites: updated });
          setIsDinnerMapOpen(false);
          toast.success("Dinner location updated from Google Maps!");
        }}
      />

      {/* Add Speaker Dialog */}
      <Dialog open={isAddSpeakerOpen} onOpenChange={setIsAddSpeakerOpen}>
        <DialogContent className="max-h-[90vh] w-full gap-4 overflow-y-auto p-4 sm:max-w-xl sm:p-6 md:max-w-2xl">
          <DialogHeader className="space-y-1 pb-1">
            <DialogTitle className="flex flex-wrap items-center gap-2 text-base sm:text-lg">
              <UserPlus className="size-5 shrink-0 text-primary" />
              Add Confirmed Speaker
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm">
              Find an existing speaker from Bevy's directory or enter details manually.
            </DialogDescription>
          </DialogHeader>

          {/* Mode Switcher */}
          <div className="flex flex-wrap gap-2 border-b pb-3 text-xs">
            <Button
              type="button"
              variant={addMode === "search" ? "default" : "outline"}
              size="sm"
              onClick={() => setAddMode("search")}
              className="h-8 gap-1.5"
            >
              <Search className="size-3.5" />
              Search Bevy Directory
            </Button>
            <Button
              type="button"
              variant={addMode === "manual" ? "default" : "outline"}
              size="sm"
              onClick={() => setAddMode("manual")}
              className="h-8 gap-1.5"
            >
              <Mic className="size-3.5" />
              Speaker Details {selectedBevyPerson ? "(Verified)" : "(Manual)"}
            </Button>
          </div>

          {addMode === "search" ? (
            <div className="space-y-3 pt-1">
              <div className="space-y-1.5">
                <Label className="text-xs">Search Bevy Speaker Index</Label>
                <div className="relative">
                  <Input
                    placeholder="Search by speaker name, company, or title..."
                    value={algoliaSearchQuery}
                    onChange={(e) => handleSearchAlgoliaSpeakers(e.target.value)}
                    className="h-9 pr-8 text-xs"
                  />
                  {isSearchingAlgolia && (
                    <Loader2 className="absolute top-2.5 right-2.5 size-4 animate-spin text-muted-foreground" />
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Queries Bevy's global Google events speaker directory. Select a profile to autofill and verify speaker
                  credentials.
                </p>
              </div>

              {selectedBevyPerson && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    {selectedBevyPerson.picture_url ? (
                      <img
                        src={selectedBevyPerson.picture_url}
                        alt={selectedBevyPerson.first_name}
                        className="size-9 shrink-0 rounded-full border object-cover"
                      />
                    ) : (
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 font-bold text-white">
                        {selectedBevyPerson.first_name?.[0]}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
                        <span className="truncate">
                          {selectedBevyPerson.first_name} {selectedBevyPerson.last_name}
                        </span>
                        <Badge
                          variant="outline"
                          className="shrink-0 bg-emerald-500/20 text-[10px] text-emerald-800 dark:text-emerald-300"
                        >
                          ID: #{selectedBevyPerson.id}
                        </Badge>
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {selectedBevyPerson.title} {selectedBevyPerson.company ? `• ${selectedBevyPerson.company}` : ""}
                      </div>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 shrink-0 text-destructive text-xs hover:text-destructive"
                    onClick={() => {
                      setSelectedBevyPerson(null);
                      setManualProfileUrl("");
                    }}
                  >
                    Clear
                  </Button>
                </div>
              )}

              <div className="space-y-1.5 pt-1">
                <div className="font-medium text-muted-foreground text-xs">
                  {isSearchingAlgolia
                    ? "Searching Bevy directory..."
                    : algoliaResults.length > 0
                      ? `Results (${algoliaResults.length})`
                      : algoliaSearchQuery.length >= 2
                        ? "No speakers found"
                        : "Type at least 2 characters to search"}
                </div>
                <div className="max-h-72 min-h-[140px] space-y-1.5 overflow-y-auto rounded-lg border bg-muted/10 p-2">
                  {isSearchingAlgolia ? (
                    <div className="space-y-2 p-1">
                      {[1, 2, 3, 4].map((i) => (
                        <div
                          key={`shimmer-${i}`}
                          className="flex animate-pulse items-center justify-between gap-2 rounded bg-muted/20 p-2 text-xs"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <Skeleton className="size-8 shrink-0 rounded-full" />
                            <div className="min-w-0 flex-1 space-y-1.5 pr-2">
                              <Skeleton className="h-3.5 w-full max-w-36 rounded" />
                              <Skeleton className="h-2.5 w-full max-w-56 rounded" />
                            </div>
                          </div>
                          <Skeleton className="h-7 w-16 shrink-0 rounded-md" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <>
                      {algoliaResults.length === 0 && (
                        <div className="flex h-32 flex-col items-center justify-center text-center text-muted-foreground text-xs">
                          {algoliaSearchQuery.length >= 2 ? (
                            <span>No speaker profiles match &ldquo;{algoliaSearchQuery}&rdquo;</span>
                          ) : (
                            <span>Type a speaker's name above to query the directory</span>
                          )}
                        </div>
                      )}
                      {algoliaResults.map((person) => {
                        const pName = `${person.first_name || ""} ${person.last_name || ""}`.trim();
                        const isAlreadyRoster = confirmations.some((c) => c.bevy_person_id === person.id);

                        return (
                          <div
                            key={person.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded p-2 text-xs transition-colors hover:bg-muted/70 sm:flex-nowrap"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-2.5">
                              {person.picture_url ? (
                                <img
                                  src={person.picture_url}
                                  alt={pName}
                                  className="size-8 shrink-0 rounded-full border object-cover"
                                />
                              ) : (
                                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted font-bold text-[10px]">
                                  {person.first_name?.[0] || "S"}
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                                  <span className="truncate">{pName}</span>
                                  <span className="shrink-0 text-[10px] text-muted-foreground">#{person.id}</span>
                                </div>
                                <div className="truncate text-[10px] text-muted-foreground">
                                  {person.title || "Speaker"} {person.company ? `• ${person.company}` : ""}
                                </div>
                              </div>
                            </div>

                            {isAlreadyRoster ? (
                              <Badge
                                variant="outline"
                                className="shrink-0 border-amber-500/30 bg-amber-500/10 text-[10px] text-amber-600"
                              >
                                Already in Roster
                              </Badge>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                className="h-7 shrink-0 gap-1 text-xs"
                                onClick={() => handleSelectPersonForAdd(person)}
                              >
                                <CheckCircle2 className="size-3" />
                                Select
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              </div>

              <div className="pt-2 text-right">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAddMode("manual")}
                  className="text-xs"
                >
                  Skip to Manual Entry &rarr;
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleCreateSpeakerSubmit} className="space-y-4 py-2">
              {selectedBevyPerson && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2 text-emerald-800 text-xs dark:text-emerald-300">
                  <UserCheck className="size-4 shrink-0" />
                  <span>
                    Linked to Bevy Speaker Profile <strong>#{selectedBevyPerson.id}</strong> (
                    {selectedBevyPerson.first_name} {selectedBevyPerson.last_name})
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="manual_full_name">
                    Full Name <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="manual_full_name"
                    value={manualFullName}
                    onChange={(e) => setManualFullName(e.target.value)}
                    placeholder="e.g. Jane Doe"
                    required
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="manual_display_name">Badge Display Name</Label>
                  <Input
                    id="manual_display_name"
                    value={manualDisplayName}
                    onChange={(e) => setManualDisplayName(e.target.value)}
                    placeholder="e.g. Jane Doe"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="manual_email">
                    Speaker Email <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="manual_email"
                    type="email"
                    value={manualEmail}
                    onChange={(e) => setManualEmail(e.target.value)}
                    placeholder="speaker@company.com"
                    required
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="manual_whatsapp">WhatsApp / Phone</Label>
                  <Input
                    id="manual_whatsapp"
                    value={manualWhatsapp}
                    onChange={(e) => setManualWhatsapp(e.target.value)}
                    placeholder="e.g. +62812345678"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>
                    Preferred Contact Channels <span className="text-red-500">*</span>
                  </Label>
                  <div className="flex flex-wrap gap-2">
                    {SPEAKER_CONTACT_CHANNELS.map((channel) => {
                      const checked = manualContactChannels.includes(channel);
                      return (
                        <button
                          key={channel}
                          type="button"
                          onClick={() => {
                            if (checked) {
                              setManualContactChannels((prev) => prev.filter((c) => c !== channel));
                            } else {
                              setManualContactChannels((prev) => [...prev, channel]);
                            }
                          }}
                          className={`rounded-md border px-2.5 py-1 font-medium text-xs transition-colors ${
                            checked
                              ? "border-primary bg-primary/10 font-semibold text-primary"
                              : "border-border text-muted-foreground hover:bg-muted/50"
                          }`}
                        >
                          {channel}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="manual_job_title">
                    Job Title / Role <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="manual_job_title"
                    value={manualJobTitle}
                    onChange={(e) => setManualJobTitle(e.target.value)}
                    placeholder="e.g. Senior Cloud Architect"
                    required
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="manual_company">
                    Company / Institution <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="manual_company"
                    value={manualCompany}
                    onChange={(e) => setManualCompany(e.target.value)}
                    placeholder="e.g. Google / Tech Startup"
                    required
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="manual_profile_url">Photo / Avatar URL</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="manual_profile_url"
                      value={manualProfileUrl}
                      onChange={(e) => {
                        setManualProfileUrl(e.target.value);
                        setManualBevyPictureObj(undefined);
                      }}
                      placeholder="https://res.cloudinary.com/... or upload photo"
                      className="h-8 min-w-0 flex-1 text-xs"
                    />
                    <label className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border bg-background px-2.5 font-medium text-xs hover:bg-muted">
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={isUploadingBevyImage}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleSelectImageForAdjust(file, "manual");
                          e.target.value = "";
                        }}
                      />
                      {isUploadingBevyImage ? <Loader2 className="size-3.5 animate-spin" /> : null}
                      Upload
                    </label>
                  </div>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="manual_talk_title">
                    Talk Session Title <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="manual_talk_title"
                    value={manualTalkTitle}
                    onChange={(e) => setManualTalkTitle(e.target.value)}
                    placeholder="e.g. Scaling Real-Time Applications with Vertex AI"
                    required
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="manual_presenter_role">Role / Variant</Label>
                  <Select
                    value={manualPresenterRole}
                    onValueChange={(val) => setManualPresenterRole(val as SpeakerRoleKey)}
                  >
                    <SelectTrigger id="manual_presenter_role" className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SPEAKER_ROLES_CONFIG.map((role) => (
                        <SelectItem key={role.key} value={role.key}>
                          {role.title} {role.key === "speakers" ? "(Standard)" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="manual_talk_type">Talk Format</Label>
                  <Select value={manualTalkType} onValueChange={setManualTalkType}>
                    <SelectTrigger id="manual_talk_type" className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Keynote">Keynote Session</SelectItem>
                      <SelectItem value="Technical Talk (45 mins)">Technical Talk (45m)</SelectItem>
                      <SelectItem value="Technical Talk (30 mins)">Technical Talk (30m)</SelectItem>
                      <SelectItem value="Lightning Talk (15 mins)">Lightning Talk (15m)</SelectItem>
                      <SelectItem value="Workshop / Hands-on Lab">Workshop / Codelab</SelectItem>
                      <SelectItem value="Panel Discussion">Panel Discussion</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="manual_session_slot">Stage / Slot</Label>
                  {agendaSlots.length > 0 ? (
                    <Select
                      value={manualSessionSlot || agendaSlots[0]?.value || ""}
                      onValueChange={(val) => setManualSessionSlot(val)}
                    >
                      <SelectTrigger
                        id="manual_session_slot"
                        className="!h-auto min-h-10 w-full min-w-0 !px-3.5 !py-2.5 text-xs text-left"
                      >
                        <SelectValue placeholder="Select Bevy agenda slot" />
                      </SelectTrigger>
                      <SelectContent
                        position="popper"
                        className="max-h-72 w-(--radix-select-trigger-width) min-w-[min(320px,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] sm:max-w-xl"
                      >
                        {agendaSlots.map((slot) => {
                          const bracketMatch = slot.label.match(/^\[(.*?)\]\s*(.*)$/);
                          const trackName = bracketMatch ? bracketMatch[1] : null;
                          const restLabel = bracketMatch ? bracketMatch[2] : slot.label;
                          return (
                            <SelectItem key={slot.id} value={slot.value} className="items-start py-2 text-xs">
                              <div className="flex flex-col gap-0.5 text-left">
                                {trackName && (
                                  <span className="font-medium text-[11px] text-muted-foreground">[{trackName}]</span>
                                )}
                                <span className="font-medium text-foreground whitespace-normal break-words">
                                  {restLabel}
                                </span>
                              </div>
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  ) : (
                    <div className="space-y-1.5">
                      <Select disabled value="empty">
                        <SelectTrigger
                          id="manual_session_slot"
                          className="h-9 bg-muted/20 text-muted-foreground text-xs opacity-80"
                        >
                          <SelectValue placeholder="Agenda still empty, add new agenda to bind with speaker" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="empty">Agenda still empty, add new agenda to bind with speaker</SelectItem>
                        </SelectContent>
                      </Select>
                      <div className="flex flex-col justify-between gap-2 rounded-md border border-amber-500/20 bg-amber-500/10 p-2.5 text-amber-800 text-xs sm:flex-row sm:items-center dark:text-amber-300">
                        <span className="font-normal text-[11px] leading-relaxed">
                          No agenda items in event schedule.
                        </span>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-6 shrink-0 gap-1 self-start border bg-background px-2.5 font-medium text-[11px] shadow-xs hover:bg-background/80 sm:self-auto"
                          onClick={() => {
                            setIsAddSpeakerOpen(false);
                            window.dispatchEvent(new CustomEvent("gdg:switch-tab", { detail: "agenda" }));
                            const trigger = document.getElementById("tab-trigger-agenda");
                            if (trigger) trigger.click();
                          }}
                        >
                          <Calendar className="size-3 text-amber-600 dark:text-amber-400" />
                          <span>Go to Agenda &rarr;</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="manual_slides_url">Presentation Slides Link</Label>
                  <Input
                    id="manual_slides_url"
                    value={manualSlidesUrl}
                    onChange={(e) => setManualSlidesUrl(e.target.value)}
                    placeholder="https://docs.google.com/presentation/..."
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="manual_linkedin">LinkedIn Profile / ID</Label>
                  <Input
                    id="manual_linkedin"
                    value={manualLinkedinUrl}
                    onChange={(e) => setManualLinkedinUrl(e.target.value)}
                    placeholder="https://linkedin.com/in/username"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="manual_twitter">Personal X / Twitter</Label>
                  <Input
                    id="manual_twitter"
                    value={manualTwitterUrl}
                    onChange={(e) => setManualTwitterUrl(e.target.value)}
                    placeholder="e.g. @username"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="manual_company_twitter">Company X / Twitter</Label>
                  <Input
                    id="manual_company_twitter"
                    value={manualCompanyTwitter}
                    onChange={(e) => setManualCompanyTwitter(e.target.value)}
                    placeholder="e.g. @googledevsid"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="manual_instagram">Instagram Username</Label>
                  <Input
                    id="manual_instagram"
                    value={manualInstagram}
                    onChange={(e) => setManualInstagram(e.target.value)}
                    placeholder="e.g. @username"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="manual_portfolio">Portfolio / Website</Label>
                  <Input
                    id="manual_portfolio"
                    value={manualPortfolioUrl}
                    onChange={(e) => setManualPortfolioUrl(e.target.value)}
                    placeholder="https://..."
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="manual_google_ecosystem">Google Ecosystem</Label>
                  <Select value={manualGoogleEcosystem} onValueChange={setManualGoogleEcosystem}>
                    <SelectTrigger id="manual_google_ecosystem" className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="GDG">GDG (Organizer / Chapter)</SelectItem>
                      <SelectItem value="GDE">GDE (Google Developer Expert)</SelectItem>
                      <SelectItem value="WTM">WTM (Women Techmakers)</SelectItem>
                      <SelectItem value="Googler">Googler</SelectItem>
                      <SelectItem value="GDGoC / GDSC">GDGoC / GDSC (Campus Chapter)</SelectItem>
                      <SelectItem value="None above">None above</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="manual_primary_tech">Primary Technology</Label>
                  <Select value={manualPrimaryTechnology} onValueChange={setManualPrimaryTechnology}>
                    <SelectTrigger id="manual_primary_tech" className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Google Cloud Platform (GCP)">Google Cloud Platform (GCP)</SelectItem>
                      <SelectItem value="Android & Kotlin">Android &amp; Kotlin</SelectItem>
                      <SelectItem value="AI / Machine Learning (Gemini / Vertex AI)">
                        AI / ML (Gemini / Vertex AI)
                      </SelectItem>
                      <SelectItem value="Web & Chrome (Angular, Firebase)">
                        Web &amp; Chrome (Angular, Firebase)
                      </SelectItem>
                      <SelectItem value="Flutter & Dart">Flutter &amp; Dart</SelectItem>
                      <SelectItem value="Other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {manualGoogleEcosystem !== "None above" && (
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="manual_ecosystem_details">Ecosystem Details (Chapter / Track)</Label>
                    <Input
                      id="manual_ecosystem_details"
                      value={manualEcosystemDetails}
                      onChange={(e) => setManualEcosystemDetails(e.target.value)}
                      placeholder="e.g. GDE Cloud & AI / GDG Jakarta"
                      className="h-8 text-xs"
                    />
                  </div>
                )}
                <div className="space-y-1">
                  <Label htmlFor="manual_can_share_slides">Share Slides with Attendees?</Label>
                  <Select
                    value={manualCanShareSlides}
                    onValueChange={(v) => setManualCanShareSlides(v as "Yes" | "No")}
                  >
                    <SelectTrigger id="manual_can_share_slides" className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Yes">Yes</SelectItem>
                      <SelectItem value="No">No</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Speaker Swag & Merchandise */}
                <div className="space-y-3 rounded-lg border bg-muted/20 p-3 sm:col-span-2">
                  <div className="flex items-center gap-1.5 font-semibold text-xs">
                    <Shirt className="size-3.5 text-primary" />
                    <span>Speaker Swag &amp; Merchandise</span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {config.selected_merchandise_ids?.map((merchId) => {
                      const merch = event.merchandise?.find((m) => m.id === merchId);
                      if (!merch) return null;
                      const sizes = merch.variations?.[0]?.options || ["S", "M", "L", "XL", "XXL"];
                      const key = `merch_${merch.id}`;
                      return (
                        <div key={key} className="space-y-1">
                          <Label className="text-[11px]">{merch.name}</Label>
                          <Select
                            value={manualSwagSelections[key] || ""}
                            onValueChange={(val) => setManualSwagSelections((prev) => ({ ...prev, [key]: val }))}
                          >
                            <SelectTrigger className="h-8 bg-background text-xs">
                              <SelectValue placeholder="Select size..." />
                            </SelectTrigger>
                            <SelectContent>
                              {sizes.map((sz) => (
                                <SelectItem key={sz} value={sz}>
                                  {sz}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      );
                    })}
                    {config.custom_swags
                      ?.filter((cs) => !cs.hidden)
                      .map((cs) => {
                        const key = cs.id;
                        return (
                          <div key={key} className="space-y-1">
                            <Label className="text-[11px]">{cs.label}</Label>
                            <Select
                              value={manualSwagSelections[key] || ""}
                              onValueChange={(val) => setManualSwagSelections((prev) => ({ ...prev, [key]: val }))}
                            >
                              <SelectTrigger className="h-8 bg-background text-xs">
                                <SelectValue placeholder="Select option..." />
                              </SelectTrigger>
                              <SelectContent>
                                {cs.options?.map((opt) => (
                                  <SelectItem key={opt} value={opt}>
                                    {opt}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        );
                      })}
                  </div>
                </div>

                {/* Dietary Restrictions */}
                <DietaryRestrictionsSelector
                  selected={manualDietaryRestrictions}
                  onChangeSelected={setManualDietaryRestrictions}
                  otherValue={manualDietaryOther}
                  onChangeOtherValue={setManualDietaryOther}
                />
                <AccessibilityNeedsField
                  value={manualAccessibility}
                  onChange={setManualAccessibility}
                  idPrefix="manual-speaker-accessibility"
                />

                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="manual_talk_description">Talk Description (Caption)</Label>
                  <Textarea
                    id="manual_talk_description"
                    value={manualTalkDescription}
                    onChange={(e) => setManualTalkDescription(e.target.value)}
                    placeholder="Concise summary of the talk session..."
                    className="min-h-[60px] text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="manual_bio">Speaker Biography</Label>
                  <Textarea
                    id="manual_bio"
                    value={manualBiography}
                    onChange={(e) => setManualBiography(e.target.value)}
                    placeholder="Speaker background & experience..."
                    className="min-h-[70px] text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="manual_additional_inquiry">Additional Inquiry / Notes</Label>
                  <Textarea
                    id="manual_additional_inquiry"
                    value={manualAdditionalInquiry}
                    onChange={(e) => setManualAdditionalInquiry(e.target.value)}
                    placeholder="Any special requests or logistics notes..."
                    className="min-h-[50px] text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <Label htmlFor="manual_send_email" className="cursor-pointer font-medium text-xs">
                    Send Invitation & Handbook Email
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Automatically dispatches speaker confirmation pass and handbook link to their email.
                  </p>
                </div>
                <Switch
                  className="shrink-0"
                  id="manual_send_email"
                  checked={manualSendEmail}
                  onCheckedChange={setManualSendEmail}
                />
              </div>

              <DialogFooter className="gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAddMode("search")}
                  className="text-xs"
                >
                  &larr; Back to Search
                </Button>
                <Button type="submit" size="sm" disabled={isSubmittingSpeaker} className="gap-1.5 text-xs">
                  {isSubmittingSpeaker ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="size-3.5" />
                  )}
                  Confirm &amp; Add Speaker
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Custom Swag Dialog */}
      <Dialog
        open={editingSwagIndex !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditingSwagIndex(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-semibold text-base">Edit Speaker Swag Item</DialogTitle>
            <DialogDescription className="text-muted-foreground text-xs">
              Modify the item label, description, and available size variations for the speaker confirmation form.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <Label htmlFor="edit_swag_label" className="text-xs">
                Item Name *
              </Label>
              <Input
                id="edit_swag_label"
                value={editSwagLabel}
                onChange={(e) => setEditSwagLabel(e.target.value)}
                placeholder="e.g. T-Shirt Size (Unisex Standard)"
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit_swag_desc" className="text-xs">
                Description / Notes
              </Label>
              <Input
                id="edit_swag_desc"
                value={editSwagDesc}
                onChange={(e) => setEditSwagDesc(e.target.value)}
                placeholder="e.g. Official GDG community conference commemorative t-shirt"
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit_swag_options" className="text-xs">
                Sizes / Variations (Comma separated)
              </Label>
              <Input
                id="edit_swag_options"
                value={editSwagOptions}
                onChange={(e) => setEditSwagOptions(e.target.value)}
                placeholder="S, M, L, XL, 2XL, 3XL, 4XL"
                className="h-8 text-xs"
              />
              <p className="text-[10px] text-muted-foreground">
                Options displayed in the dropdown menu on the speaker confirmation form.
              </p>
            </div>
          </div>
          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditingSwagIndex(null)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!editSwagLabel.trim()}
              className="text-xs"
              onClick={() => {
                if (editingSwagIndex === null || !editSwagLabel.trim()) return;
                const options = editSwagOptions
                  .split(",")
                  .map((o) => o.trim())
                  .filter(Boolean);
                const updated = (config.custom_swags || []).map((item, i) =>
                  i === editingSwagIndex
                    ? {
                        ...item,
                        label: editSwagLabel.trim(),
                        description: editSwagDesc.trim() || undefined,
                        options: options.length ? options : ["S", "M", "L", "XL", "2XL"],
                      }
                    : item,
                );
                handleSaveConfig({ custom_swags: updated });
                setEditingSwagIndex(null);
                toast.success("Speaker swag item updated!");
              }}
            >
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Submitted Speaker Confirmation Details Dialog */}
      <Dialog
        open={viewingConfirmation !== null}
        onOpenChange={(open) => {
          if (!open) {
            setViewingConfirmation(null);
          }
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-4xl">
          {viewingConfirmation && (
            <>
              <DialogHeader>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pr-6">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar className="size-12 shrink-0 border bg-muted">
                      {viewingConfirmation.speaker_profile_url && (
                        <AvatarImage
                          src={viewingConfirmation.speaker_profile_url}
                          alt={viewingConfirmation.full_name}
                          className="object-cover"
                        />
                      )}
                      <AvatarFallback className="font-semibold text-sm">
                        {viewingConfirmation.full_name
                          .split(" ")
                          .map((n) => n[0])
                          .slice(0, 2)
                          .join("")
                          .toUpperCase() || "SP"}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <DialogTitle className="flex flex-wrap items-center gap-2 font-semibold text-base">
                        <span className="break-words">{viewingConfirmation.full_name}</span>
                        {viewingConfirmation.display_name &&
                          viewingConfirmation.display_name !== viewingConfirmation.full_name && (
                            <span className="font-normal text-muted-foreground text-xs">
                              ({viewingConfirmation.display_name})
                            </span>
                          )}
                      </DialogTitle>
                      <DialogDescription className="break-words text-muted-foreground text-xs">
                        {viewingConfirmation.job_title}{" "}
                        {viewingConfirmation.company_institution ? `at ${viewingConfirmation.company_institution}` : ""}
                      </DialogDescription>
                    </div>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    className="h-8 shrink-0 gap-1.5 self-start rounded-full px-3 text-xs sm:self-auto"
                    onClick={() => {
                      const target = viewingConfirmation;
                      setViewingConfirmation(null);
                      handleOpenEditSpeaker(target);
                    }}
                  >
                    <Pencil className="size-3.5" />
                    <span>Edit Profile &amp; Bevy Sync</span>
                  </Button>
                </div>
              </DialogHeader>

              <div className="space-y-4 py-2 text-xs">
                {/* 1. Profile & Contact */}
                <div className="space-y-2 rounded-lg border p-3">
                  <div className="font-semibold text-foreground text-xs uppercase tracking-wider">
                    1. Profile &amp; Contact Information
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="min-w-0">
                      <span className="block text-[10px] text-muted-foreground">Email</span>
                      <span className="break-all font-medium">{viewingConfirmation.speaker_email}</span>
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[10px] text-muted-foreground">WhatsApp / Phone</span>
                      {viewingConfirmation.whatsapp_number ? (
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <a
                            href={`https://wa.me/${viewingConfirmation.whatsapp_number.replace(/\D/g, "").replace(/^0/, "62")}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-700 text-xs transition-colors hover:bg-emerald-500/20 dark:text-emerald-400"
                            title="Chat on WhatsApp"
                          >
                            <WhatsAppIcon className="size-3 text-emerald-600 dark:text-emerald-400" />
                            <span>{viewingConfirmation.whatsapp_number}</span>
                          </a>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-6 text-muted-foreground hover:text-foreground"
                            onClick={() => {
                              navigator.clipboard.writeText(viewingConfirmation.whatsapp_number || "");
                              toast.success("Phone number copied to clipboard!");
                            }}
                            title="Copy phone number"
                          >
                            <Copy className="size-3" />
                          </Button>
                        </div>
                      ) : (
                        <span className="font-medium">-</span>
                      )}
                    </div>
                    <div>
                      <span className="block text-[10px] text-muted-foreground">Preferred Contact Channels</span>
                      <span className="font-medium">
                        {viewingConfirmation.contact_channels?.length
                          ? viewingConfirmation.contact_channels.join(", ")
                          : "-"}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-muted-foreground">Presenter Role</span>
                      <Badge
                        variant="secondary"
                        className="mt-1 inline-flex items-center gap-1 border border-blue-500/20 bg-blue-500/10 px-2 py-0.5 font-medium text-[11px] text-blue-700 capitalize dark:text-blue-300"
                      >
                        <Mic className="size-3 text-blue-600 dark:text-blue-400" />
                        <span>
                          {viewingConfirmation.presenter_role === "speakers"
                            ? "Speaker"
                            : viewingConfirmation.presenter_role?.replace(/s$/, "") || "Speaker"}
                        </span>
                      </Badge>
                    </div>
                    <div>
                      <span className="block text-[10px] text-muted-foreground">Google Ecosystem Background</span>
                      <span className="font-medium">
                        {viewingConfirmation.is_from_google_ecosystem || "None above"}
                        {viewingConfirmation.ecosystem_details ? ` (${viewingConfirmation.ecosystem_details})` : ""}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-muted-foreground">Primary Technology</span>
                      <span className="font-medium">{viewingConfirmation.google_ecosystem_or_technology || "-"}</span>
                    </div>
                  </div>

                  {/* Social & Public Profiles */}
                  <div className="space-y-1.5 border-t pt-2">
                    <span className="block font-medium text-[10px] text-muted-foreground uppercase tracking-wider">
                      Social &amp; Public Profiles
                    </span>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {/* LinkedIn */}
                      <div className="space-y-0.5">
                        <span className="block text-[10px] text-muted-foreground">LinkedIn</span>
                        {(() => {
                          const li = formatLinkedInUrl(
                            viewingConfirmation.linkedin_url || viewingConfirmation.linkedin_or_social_url,
                          );
                          if (!li) return <span className="font-medium text-muted-foreground text-xs">-</span>;
                          return (
                            <a
                              href={li.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-muted/30 px-2 py-1 font-medium text-foreground text-xs transition-colors hover:bg-muted/60"
                            >
                              <LinkedInIcon className="size-3.5 shrink-0 text-[#0A66C2]" />
                              <span className="truncate">{li.display}</span>
                              <ExternalLink className="ml-0.5 size-3 shrink-0 text-muted-foreground opacity-70" />
                            </a>
                          );
                        })()}
                      </div>

                      {/* X / Twitter */}
                      <div className="space-y-0.5">
                        <span className="block text-[10px] text-muted-foreground">X / Twitter</span>
                        {(() => {
                          const tw = formatTwitterHandle(viewingConfirmation.twitter_url);
                          if (!tw) return <span className="font-medium text-muted-foreground text-xs">-</span>;
                          return (
                            <a
                              href={tw.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-muted/30 px-2 py-1 font-medium text-foreground text-xs transition-colors hover:bg-muted/60"
                            >
                              <XTwitterIcon className="size-3 shrink-0 text-foreground" />
                              <span className="truncate">{tw.display}</span>
                              <ExternalLink className="ml-0.5 size-3 shrink-0 text-muted-foreground opacity-70" />
                            </a>
                          );
                        })()}
                      </div>

                      {/* Instagram */}
                      <div className="space-y-0.5">
                        <span className="block text-[10px] text-muted-foreground">Instagram</span>
                        {(() => {
                          const ig = formatInstagramHandle(viewingConfirmation.instagram_username);
                          if (!ig) return <span className="font-medium text-muted-foreground text-xs">-</span>;
                          return (
                            <a
                              href={ig.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-muted/30 px-2 py-1 font-medium text-foreground text-xs transition-colors hover:bg-muted/60"
                            >
                              <InstagramIcon className="size-3.5 shrink-0 text-pink-600 dark:text-pink-400" />
                              <span className="truncate">{ig.display}</span>
                              <ExternalLink className="ml-0.5 size-3 shrink-0 text-muted-foreground opacity-70" />
                            </a>
                          );
                        })()}
                      </div>

                      {/* Company X / Twitter */}
                      <div className="space-y-0.5">
                        <span className="block text-[10px] text-muted-foreground">Company X / Twitter</span>
                        {(() => {
                          const ctw = formatTwitterHandle(viewingConfirmation.company_twitter_username);
                          if (!ctw) return <span className="font-medium text-muted-foreground text-xs">-</span>;
                          return (
                            <a
                              href={ctw.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-muted/30 px-2 py-1 font-medium text-foreground text-xs transition-colors hover:bg-muted/60"
                            >
                              <XTwitterIcon className="size-3 shrink-0 text-foreground" />
                              <span className="truncate">{ctw.display}</span>
                              <ExternalLink className="ml-0.5 size-3 shrink-0 text-muted-foreground opacity-70" />
                            </a>
                          );
                        })()}
                      </div>

                      {/* Portfolio / Website */}
                      {viewingConfirmation.portfolio_url &&
                        (() => {
                          const port = formatPortfolioUrl(viewingConfirmation.portfolio_url);
                          if (!port) return null;
                          return (
                            <div className="space-y-0.5 sm:col-span-2">
                              <span className="block text-[10px] text-muted-foreground">Portfolio / Website</span>
                              <a
                                href={port.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-muted/30 px-2 py-1 font-medium text-foreground text-xs transition-colors hover:bg-muted/60"
                              >
                                <Globe className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                <span className="truncate">{port.display}</span>
                                <ExternalLink className="ml-0.5 size-3 shrink-0 text-muted-foreground opacity-70" />
                              </a>
                            </div>
                          );
                        })()}
                    </div>
                  </div>
                </div>

                {/* 2. Talk & Session Details */}
                <div className="space-y-2.5 rounded-lg border p-3">
                  <div className="font-semibold text-foreground text-xs uppercase tracking-wider">
                    2. Session &amp; Talk Details
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <span className="block text-[10px] text-muted-foreground">Talk Title</span>
                      <span className="font-semibold text-sm">{viewingConfirmation.talk_title}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-muted-foreground">Talk Format</span>
                      <Badge variant="outline" className="mt-0.5 text-[10px]">
                        {viewingConfirmation.talk_type}
                      </Badge>
                    </div>
                    <div>
                      <span className="block text-[10px] text-muted-foreground">Session Slot</span>
                      {viewingConfirmation.session_slot ? (
                        <span className="font-medium">{viewingConfirmation.session_slot}</span>
                      ) : (
                        <span className="text-muted-foreground text-xs italic">Unassigned (Not bound to agenda)</span>
                      )}
                    </div>
                    <div>
                      <span className="block text-[10px] text-muted-foreground">Presentation Slides</span>
                      {viewingConfirmation.presentation_slides_url ? (
                        <a
                          href={viewingConfirmation.presentation_slides_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                        >
                          Open Slides <ExternalLink className="size-3" />
                        </a>
                      ) : (
                        <span className="text-muted-foreground">Pending</span>
                      )}
                    </div>
                    <div>
                      <span className="block text-[10px] text-muted-foreground">Share Slides with Attendees?</span>
                      <span className="font-medium">{viewingConfirmation.can_share_slides || "Yes"}</span>
                    </div>
                  </div>
                  {viewingConfirmation.talk_description && (
                    <div className="border-t pt-2">
                      <span className="block text-[10px] text-muted-foreground">Talk Description (Caption)</span>
                      <div
                        className="mt-0.5 whitespace-pre-wrap break-words text-foreground prose prose-sm dark:prose-invert max-w-none [&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_strong]:text-foreground [&_a]:text-primary hover:[&_a]:underline"
                        // biome-ignore lint/security/noDangerouslySetInnerHtml: Sanitized speaker talk description HTML
                        dangerouslySetInnerHTML={{ __html: sanitizeHtml(viewingConfirmation.talk_description) }}
                      />
                    </div>
                  )}
                  {viewingConfirmation.biography && (
                    <div className="border-t pt-2">
                      <span className="block text-[10px] text-muted-foreground">Speaker Biography</span>
                      <div
                        className="mt-0.5 whitespace-pre-wrap break-words text-foreground prose prose-sm dark:prose-invert max-w-none [&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_strong]:text-foreground [&_a]:text-primary hover:[&_a]:underline"
                        // biome-ignore lint/security/noDangerouslySetInnerHtml: Sanitized speaker biography HTML
                        dangerouslySetInnerHTML={{ __html: sanitizeHtml(viewingConfirmation.biography) }}
                      />
                    </div>
                  )}
                </div>

                {/* 3. Swag & Logistics */}
                <div className="space-y-2 rounded-lg border p-3">
                  <div className="font-semibold text-foreground text-xs uppercase tracking-wider">
                    3. Swag &amp; Event Logistics
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <span className="mb-1 block text-[10px] text-muted-foreground">Swag / Merchandise Size</span>
                      {(() => {
                        const entries =
                          viewingConfirmation.swag_selections &&
                          Object.keys(viewingConfirmation.swag_selections).length > 0
                            ? Object.entries(viewingConfirmation.swag_selections)
                            : viewingConfirmation.tshirt_size
                              ? [["default_tshirt", viewingConfirmation.tshirt_size]]
                              : [];

                        if (entries.length === 0) {
                          return <span className="font-medium text-muted-foreground text-xs">-</span>;
                        }

                        return (
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            {entries.map(([key, val]) => (
                              <div
                                key={key}
                                className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-md border bg-muted/40 px-2 py-1 text-xs"
                              >
                                <Shirt className="size-3.5 shrink-0 text-primary" />
                                <span className="break-words font-medium">{resolveSwagItemName(key)}:</span>
                                <Badge
                                  variant="secondary"
                                  className="h-4.5 border-primary/20 bg-primary/10 px-1.5 font-bold text-[10px] text-primary"
                                >
                                  {val}
                                </Badge>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                    <div>
                      <span className="mb-1 block text-[10px] text-muted-foreground">Dietary Restrictions</span>
                      {(() => {
                        const items = viewingConfirmation.dietary_restrictions_list?.length
                          ? viewingConfirmation.dietary_restrictions_list
                          : viewingConfirmation.dietary_restrictions
                            ? [viewingConfirmation.dietary_restrictions]
                            : [];

                        if (items.length === 0 || (items.length === 1 && items[0].toLowerCase() === "none")) {
                          return <span className="font-medium text-muted-foreground text-xs">None</span>;
                        }

                        return (
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            {items.map((diet, idx) => (
                              <Badge
                                key={idx}
                                variant="outline"
                                className="inline-flex items-center gap-1 bg-background px-2 py-0.5 font-medium text-xs"
                              >
                                <Utensils className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                <span>{diet}</span>
                              </Badge>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                    <div className="sm:col-span-2">
                      <AccessibilityDetailBlock record={viewingConfirmation} />
                    </div>
                  </div>
                  {viewingConfirmation.additional_inquiry && (
                    <div className="border-t pt-2">
                      <span className="block text-[10px] text-muted-foreground">Additional Inquiry / Notes</span>
                      <p className="mt-0.5 whitespace-pre-wrap text-foreground">
                        {viewingConfirmation.additional_inquiry}
                      </p>
                    </div>
                  )}
                </div>

                {/* Metadata Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] text-muted-foreground">
                  <span>Submitted: {new Date(viewingConfirmation.created_at).toLocaleString()}</span>
                  {viewingConfirmation.updated_at !== viewingConfirmation.created_at && (
                    <span>Last Updated: {new Date(viewingConfirmation.updated_at).toLocaleString()}</span>
                  )}
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setViewingConfirmation(null)}
                  className="text-xs"
                >
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Speaker Profile & Bevy Sync Dialog */}
      <Dialog open={isEditingSpeakerOpen} onOpenChange={setIsEditingSpeakerOpen}>
        <DialogContent className="max-h-[90vh] w-full gap-4 overflow-y-auto p-4 sm:max-w-xl sm:p-6 md:max-w-2xl">
          <DialogHeader className="space-y-1 pb-1">
            <DialogTitle className="flex flex-wrap items-center gap-2 text-base sm:text-lg">
              <Pencil className="size-5 shrink-0 text-primary" />
              <span>Edit Speaker Profile &amp; Bevy Sync</span>
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm">
              Update speaker personal details, talk title, presentation slides, and social links. Changes seamlessly
              sync to Cloud Firestore and the official Bevy People roster.
            </DialogDescription>
          </DialogHeader>

          {editingSpeaker && (
            <form onSubmit={handleSaveEditSpeaker} className="space-y-4 pt-1">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="edit_full_name">
                    Full Name <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="edit_full_name"
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    required
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit_display_name">Badge Display Name</Label>
                  <Input
                    id="edit_display_name"
                    value={editDisplayName}
                    onChange={(e) => setEditDisplayName(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit_email">
                    Email Address <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="edit_email"
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    required
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit_whatsapp">WhatsApp / Phone</Label>
                  <Input
                    id="edit_whatsapp"
                    value={editWhatsapp}
                    onChange={(e) => setEditWhatsapp(e.target.value)}
                    placeholder="e.g. +62812345678"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>
                    Preferred Contact Channels <span className="text-red-500">*</span>
                  </Label>
                  <div className="flex flex-wrap gap-2">
                    {SPEAKER_CONTACT_CHANNELS.map((channel) => {
                      const checked = editContactChannels.includes(channel);
                      return (
                        <button
                          key={channel}
                          type="button"
                          onClick={() => {
                            if (checked) {
                              setEditContactChannels((prev) => prev.filter((c) => c !== channel));
                            } else {
                              setEditContactChannels((prev) => [...prev, channel]);
                            }
                          }}
                          className={`rounded-md border px-2.5 py-1 font-medium text-xs transition-colors ${
                            checked
                              ? "border-primary bg-primary/10 font-semibold text-primary"
                              : "border-border text-muted-foreground hover:bg-muted/50"
                          }`}
                        >
                          {channel}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit_job_title">
                    Job Title <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="edit_job_title"
                    value={editJobTitle}
                    onChange={(e) => setEditJobTitle(e.target.value)}
                    required
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit_company">
                    Company / Institution <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="edit_company"
                    value={editCompany}
                    onChange={(e) => setEditCompany(e.target.value)}
                    required
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="edit_profile_url">Photo / Avatar URL</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="edit_profile_url"
                      value={editProfileUrl}
                      onChange={(e) => {
                        setEditProfileUrl(e.target.value);
                        setEditBevyPictureObj(undefined);
                      }}
                      placeholder="https://res.cloudinary.com/... or upload photo"
                      className="h-8 min-w-0 flex-1 text-xs"
                    />
                    <label className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border bg-background px-2.5 font-medium text-xs hover:bg-muted">
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={isUploadingBevyImage}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleSelectImageForAdjust(file, "edit");
                          e.target.value = "";
                        }}
                      />
                      {isUploadingBevyImage ? <Loader2 className="size-3.5 animate-spin" /> : null}
                      Upload
                    </label>
                  </div>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="edit_talk_title">
                    Talk Session Title <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="edit_talk_title"
                    value={editTalkTitle}
                    onChange={(e) => setEditTalkTitle(e.target.value)}
                    required
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit_presenter_role">Role / Variant</Label>
                  <Select
                    value={editPresenterRole}
                    onValueChange={(val) => setEditPresenterRole(val as SpeakerRoleKey)}
                  >
                    <SelectTrigger id="edit_presenter_role" className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SPEAKER_ROLES_CONFIG.map((role) => (
                        <SelectItem key={role.key} value={role.key}>
                          {role.title} {role.key === "speakers" ? "(Standard)" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit_talk_type">Talk Format</Label>
                  <Select value={editTalkType} onValueChange={setEditTalkType}>
                    <SelectTrigger id="edit_talk_type" className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Keynote">Keynote Session</SelectItem>
                      <SelectItem value="Technical Talk (45 mins)">Technical Talk (45m)</SelectItem>
                      <SelectItem value="Technical Talk (30 mins)">Technical Talk (30m)</SelectItem>
                      <SelectItem value="Lightning Talk (15 mins)">Lightning Talk (15m)</SelectItem>
                      <SelectItem value="Workshop / Hands-on Lab">Workshop / Codelab</SelectItem>
                      <SelectItem value="Panel Discussion">Panel Discussion</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="edit_session_slot">Stage / Slot</Label>
                  {agendaSlots.length > 0 ? (
                    <Select value={editSessionSlot} onValueChange={(val) => setEditSessionSlot(val)}>
                      <SelectTrigger
                        id="edit_session_slot"
                        className="!h-auto min-h-10 w-full min-w-0 !px-3.5 !py-2.5 text-xs text-left"
                      >
                        <SelectValue placeholder="Select Bevy agenda slot" />
                      </SelectTrigger>
                      <SelectContent
                        position="popper"
                        className="max-h-72 w-(--radix-select-trigger-width) min-w-[min(320px,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] sm:max-w-xl"
                      >
                        {agendaSlots.map((slot) => {
                          const bracketMatch = slot.label.match(/^\[(.*?)\]\s*(.*)$/);
                          const trackName = bracketMatch ? bracketMatch[1] : null;
                          const restLabel = bracketMatch ? bracketMatch[2] : slot.label;
                          return (
                            <SelectItem key={slot.id} value={slot.value} className="items-start py-2 text-xs">
                              <div className="flex flex-col gap-0.5 text-left">
                                {trackName && (
                                  <span className="font-medium text-[11px] text-muted-foreground">[{trackName}]</span>
                                )}
                                <span className="font-medium text-foreground whitespace-normal break-words">
                                  {restLabel}
                                </span>
                              </div>
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id="edit_session_slot"
                      value={editSessionSlot}
                      onChange={(e) => setEditSessionSlot(e.target.value)}
                      placeholder="e.g. 10:00 AM - Main Hall"
                      className="h-8 text-xs"
                    />
                  )}
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="edit_slides_url">Presentation Slides Link</Label>
                  <Input
                    id="edit_slides_url"
                    value={editSlidesUrl}
                    onChange={(e) => setEditSlidesUrl(e.target.value)}
                    placeholder="https://docs.google.com/presentation/d/... or slide link"
                    className="h-8 text-xs"
                  />
                </div>

                {/* Social Handles */}
                <div className="space-y-1">
                  <Label htmlFor="edit_linkedin">LinkedIn Profile / ID</Label>
                  <Input
                    id="edit_linkedin"
                    value={editLinkedinUrl}
                    onChange={(e) => setEditLinkedinUrl(e.target.value)}
                    placeholder="e.g. danjuf or full linkedin url"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit_twitter">Personal X / Twitter</Label>
                  <Input
                    id="edit_twitter"
                    value={editTwitterUrl}
                    onChange={(e) => setEditTwitterUrl(e.target.value)}
                    placeholder="e.g. @danjuf"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit_company_twitter">Company X / Twitter</Label>
                  <Input
                    id="edit_company_twitter"
                    value={editCompanyTwitter}
                    onChange={(e) => setEditCompanyTwitter(e.target.value)}
                    placeholder="e.g. @googledevsid"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="edit_instagram">Instagram Username</Label>
                  <Input
                    id="edit_instagram"
                    value={editInstagram}
                    onChange={(e) => setEditInstagram(e.target.value)}
                    placeholder="e.g. @username"
                    className="h-8 text-xs"
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="edit_portfolio">Portfolio / Website</Label>
                  <Input
                    id="edit_portfolio"
                    value={editPortfolioUrl}
                    onChange={(e) => setEditPortfolioUrl(e.target.value)}
                    placeholder="https://example.com"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="edit_talk_description">Talk Description (Caption)</Label>
                  <Textarea
                    id="edit_talk_description"
                    value={editTalkDescription}
                    onChange={(e) => setEditTalkDescription(e.target.value)}
                    placeholder="Brief description of the session..."
                    className="min-h-[60px] text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="edit_bio">Speaker Biography (Event Page)</Label>
                  <Textarea
                    id="edit_bio"
                    value={editBiography}
                    onChange={(e) => setEditBiography(e.target.value)}
                    placeholder="Detailed professional biography..."
                    className="min-h-[70px] text-xs"
                  />
                </div>

                {/* Google Ecosystem Background & Technology */}
                <div className="space-y-1">
                  <Label htmlFor="edit_google_ecosystem">Google Ecosystem Background</Label>
                  <Select value={editGoogleEcosystem} onValueChange={setEditGoogleEcosystem}>
                    <SelectTrigger id="edit_google_ecosystem" className="h-8 text-xs">
                      <SelectValue placeholder="Select ecosystem background" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="GDG">GDG (Organizer / Member)</SelectItem>
                      <SelectItem value="GDE">GDE (Google Developer Expert)</SelectItem>
                      <SelectItem value="WTM">WTM (Women Techmakers Ambassador)</SelectItem>
                      <SelectItem value="Googler">Googler (Google Employee)</SelectItem>
                      <SelectItem value="GDGoC / GDSC">GDGoC / GDSC (Campus Chapter)</SelectItem>
                      <SelectItem value="None above">None above</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="edit_ecosystem_details">Ecosystem Details / Chapter</Label>
                  <Input
                    id="edit_ecosystem_details"
                    value={editEcosystemDetails}
                    onChange={(e) => setEditEcosystemDetails(e.target.value)}
                    placeholder="e.g. GDG Jakarta or GDE Cloud"
                    className="h-8 text-xs"
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="edit_primary_tech">Primary Technology / Ecosystem Area</Label>
                  <Select value={editPrimaryTechnology} onValueChange={setEditPrimaryTechnology}>
                    <SelectTrigger id="edit_primary_tech" className="h-8 text-xs">
                      <SelectValue placeholder="Select primary technology" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Google Cloud Platform (GCP)">Google Cloud Platform (GCP)</SelectItem>
                      <SelectItem value="Machine Learning / Gemini / Vertex AI">
                        Machine Learning / Gemini / Vertex AI
                      </SelectItem>
                      <SelectItem value="Android & Kotlin">Android &amp; Kotlin</SelectItem>
                      <SelectItem value="Flutter & Dart">Flutter &amp; Dart</SelectItem>
                      <SelectItem value="Web & Chrome (Angular, Firebase)">
                        Web &amp; Chrome (Angular, Firebase)
                      </SelectItem>
                      <SelectItem value="Open Source & DevOps">Open Source &amp; DevOps</SelectItem>
                      <SelectItem value="Career & Community Leadership">Career &amp; Community Leadership</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Logistics & Preferences */}
                <div className="space-y-1">
                  <Label htmlFor="edit_can_share_slides">Can Share Presentation Slides?</Label>
                  <Select
                    value={editCanShareSlides}
                    onValueChange={(val) => setEditCanShareSlides(val as "Yes" | "No")}
                  >
                    <SelectTrigger id="edit_can_share_slides" className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Yes">Yes (Share with Attendees)</SelectItem>
                      <SelectItem value="No">No (Confidential / Internal)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Speaker Swag / Merchandise Configuration */}
                {speakerSwagItems.length > 0 ? (
                  <div className="space-y-3 sm:col-span-2 rounded-lg border bg-muted/20 p-3">
                    <div className="flex items-center gap-1.5 font-semibold text-xs text-foreground">
                      <Shirt className="size-3.5 text-primary" />
                      Speaker Swag &amp; Merchandise Selection
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {speakerSwagItems.map((item) => {
                        const currentValue = editSwagSelections[item.id] || item.options[0] || "";
                        return (
                          <div key={item.id} className="space-y-1">
                            <Label className="text-xs font-medium">{item.label}</Label>
                            {item.description && (
                              <p className="text-[10px] text-muted-foreground line-clamp-1">{item.description}</p>
                            )}
                            <Select
                              value={currentValue}
                              onValueChange={(val) => {
                                setEditSwagSelections((prev) => ({ ...prev, [item.id]: val }));
                                setEditTshirtSize(val);
                              }}
                            >
                              <SelectTrigger className="h-8 text-xs w-full">
                                <SelectValue placeholder="Select variant / size" />
                              </SelectTrigger>
                              <SelectContent>
                                {item.options.map((opt) => (
                                  <SelectItem key={opt} value={opt} className="text-xs">
                                    {opt}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <Label htmlFor="edit_tshirt_size">T-shirt / Swag Size</Label>
                    <Select value={editTshirtSize} onValueChange={setEditTshirtSize}>
                      <SelectTrigger id="edit_tshirt_size" className="h-8 text-xs">
                        <SelectValue placeholder="Select size" />
                      </SelectTrigger>
                      <SelectContent>
                        {["S", "M", "L", "XL", "2XL", "3XL", "4XL"].map((sz) => (
                          <SelectItem key={sz} value={sz}>
                            {sz}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <DietaryRestrictionsSelector
                  selected={editDietaryRestrictions}
                  onChangeSelected={setEditDietaryRestrictions}
                  otherValue={editDietaryOther}
                  onChangeOtherValue={setEditDietaryOther}
                />
                <AccessibilityNeedsField
                  value={editAccessibility}
                  onChange={setEditAccessibility}
                  idPrefix="edit-speaker-accessibility"
                />

                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="edit_additional_inquiry">Additional Inquiry / Organizer Notes</Label>
                  <Textarea
                    id="edit_additional_inquiry"
                    value={editAdditionalInquiry}
                    onChange={(e) => setEditAdditionalInquiry(e.target.value)}
                    placeholder="Any special equipment, logistics requirements, or organizer notes..."
                    className="min-h-[50px] text-xs"
                  />
                </div>
              </div>

              {/* Bevy Sync Option */}
              <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/20 p-3">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <Label htmlFor="edit_sync_bevy" className="cursor-pointer font-medium text-xs">
                    Sync Directly to Bevy Roster
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    {editingSpeaker.bevy_person_id
                      ? `Updates Bevy Person ID #${editingSpeaker.bevy_person_id} with social links and company`
                      : "Syncs updated speaker details to the Bevy chapter people roster"}
                  </p>
                </div>
                <Switch
                  className="shrink-0"
                  id="edit_sync_bevy"
                  checked={syncToBevyOnSave}
                  onCheckedChange={setSyncToBevyOnSave}
                />
              </div>

              <DialogFooter className="gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsEditingSpeakerOpen(false)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={isUpdatingSpeaker} className="gap-1.5 text-xs">
                  {isUpdatingSpeaker ? <Loader2 className="size-3.5 animate-spin" /> : <Pencil className="size-3.5" />}
                  <span>Save Changes</span>
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Adjust / Crop Image Dialog */}
      <AdjustImageDialog
        open={isAdjustImageOpen}
        onOpenChange={setIsAdjustImageOpen}
        imageFile={adjustImageFile}
        aspectRatio={1}
        onConfirm={handleConfirmAdjustedImage}
      />
    </div>
  );
}
