"use client";

import { useMemo, useState, useTransition } from "react";

import Image from "next/image";
import Link from "next/link";

import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  ImageIcon,
  Loader2,
  MapPin,
  Mic,
  Pencil,
  Presentation,
  Ruler,
  Search,
  Send,
  Shirt,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { AccessibilityNeedsField } from "@/components/accessibility-needs-field";
import { GoogleEcosystemDetailsField } from "@/components/google-ecosystem-details-field";
import { SpeakerBioAiDialog } from "@/components/speaker-bio-ai-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Carousel,
  type CarouselApi,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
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
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { type AccessibilityFields, validateAccessibilityInput } from "@/lib/accessibility/schema";
import type { BevyPersonSearchResult } from "@/lib/bevy/client";
import { SPEAKER_ROLES_CONFIG, type SpeakerRoleKey } from "@/lib/bevy/speakers";
import type {
  EventSpeakerConfirmation,
  FirestoreEvent,
  SpeakerEcosystemType,
  SpeakerTalkType,
} from "@/lib/firestore/types";
import { SPEAKER_SLIDE_TEMPLATE_PRESETS } from "@/lib/firestore/types";
import {
  getEcosystemDetailKind,
  normalizeSpeakerConfirmationEcosystem,
  parseGdeExpertiseDetails,
  resolveEcosystemDetailsForSubmit,
  SPEAKER_CONFIRMATION_ECOSYSTEM_CHOICES,
  type SpeakerConfirmationEcosystemChoice,
} from "@/lib/speakers/google-ecosystem";
import { searchBevyPersonsAction } from "@/server/bevy-actions";
import {
  generateSpeakerBioWithAiAction,
  generateSpeakerTalkWithAiAction,
  lookupSpeakerConfirmationByEmailAction,
  submitSpeakerConfirmationAction,
} from "@/server/speaker-confirmation-actions";

interface SpeakerConfirmationFormProps {
  event: FirestoreEvent;
  token: string;
}

type GoogleEcosystemChoice = SpeakerConfirmationEcosystemChoice;

const TALK_TYPES: { id: SpeakerTalkType; label: string; desc: string }[] = [
  { id: "Keynote", label: "Keynote Session", desc: "Main stage opening or signature address (30-45m)" },
  { id: "Lightning Talk (15 mins)", label: "Lightning Talk", desc: "Fast-paced focused talk (15 mins)" },
  { id: "Technical Talk (30 mins)", label: "Technical Talk (30m)", desc: "Standard deep-dive presentation" },
  { id: "Technical Talk (45 mins)", label: "Technical Talk (45m)", desc: "Comprehensive technical talk with Q&A" },
  { id: "Workshop / Hands-on Lab", label: "Hands-on Workshop", desc: "Interactive codelab or developer workshop" },
  { id: "Panel Discussion", label: "Panel Discussion", desc: "Moderated panelist discussion" },
];

const ECOSYSTEMS: SpeakerEcosystemType[] = [
  "Google Cloud Platform (GCP)",
  "Machine Learning / Gemini / Vertex AI",
  "Android & Kotlin",
  "Flutter & Dart",
  "Web & Chrome (Angular, Firebase)",
  "Open Source & DevOps",
  "Career & Community Leadership",
];

const TSHIRT_SIZES = ["S", "M", "L", "XL", "2XL", "3XL", "4XL"];
const DIETARY_OPTIONS = ["Vegetarian", "Vegan", "Halal", "Gluten-free", "None"] as const;
const CONTACT_CHANNELS = ["Whatsapp", "Telegram", "Email"] as const;

export interface ResolvedSpeakerSwagItem {
  id: string; // e.g. "merch_123" or "custom_0"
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
}

export function SpeakerConfirmationForm({ event, token }: SpeakerConfirmationFormProps) {
  const [isPending, startTransition] = useTransition();
  const [submitted, setSubmitted] = useState(false);
  const [wasUpdate, setWasUpdate] = useState(false);
  const [editingConfirmationId, setEditingConfirmationId] = useState<string | undefined>(undefined);
  const [lookupEmailInput, setLookupEmailInput] = useState("");
  const [isLookingUpEmail, setIsLookingUpEmail] = useState(false);

  // Form states matching original Google Form
  const [displayName, setDisplayName] = useState("");
  const [fullName, setFullName] = useState("");
  const [speakerEmail, setSpeakerEmail] = useState("");
  const [contactChannels, setContactChannels] = useState<string[]>(["Whatsapp"]);
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [companyInstitution, setCompanyInstitution] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [twitterUrl, setTwitterUrl] = useState("");
  const [instagramUsername, setInstagramUsername] = useState("");
  const [companyTwitterUsername, setCompanyTwitterUsername] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [speakerProfileUrl, setSpeakerProfileUrl] = useState("");
  const [googleEcosystem, setGoogleEcosystem] = useState<SpeakerEcosystemType>("Google Cloud Platform (GCP)");
  const [isFromGoogleEcosystem, setIsFromGoogleEcosystem] = useState<GoogleEcosystemChoice>("None above");
  const [chapterDetails, setChapterDetails] = useState("");
  const [googlerDetails, setGooglerDetails] = useState("");
  const [gdeSelected, setGdeSelected] = useState<string[]>([]);
  const [gdeOtherEnabled, setGdeOtherEnabled] = useState(false);
  const [gdeOtherText, setGdeOtherText] = useState("");
  const [presenterRole, setPresenterRole] = useState<SpeakerRoleKey>("speakers");
  const [talkType, setTalkType] = useState<SpeakerTalkType>("Technical Talk (45 mins)");
  const [talkTitle, setTalkTitle] = useState("");
  const [talkDescription, setTalkDescription] = useState("");
  const [biography, setBiography] = useState("");
  const [canShareSlides, setCanShareSlides] = useState<"Yes" | "No">("Yes");
  const [sessionSlot, setSessionSlot] = useState("");
  const [presentationSlidesUrl, setPresentationSlidesUrl] = useState("");
  const [tshirtSize, setTshirtSize] = useState("L");
  const [swagSelections, setSwagSelections] = useState<Record<string, string>>({});
  const [dietaryRestrictions, setDietaryRestrictions] = useState<string[]>(["Halal"]);
  const [dietaryOther, setDietaryOther] = useState("");
  const [accessibility, setAccessibility] = useState<AccessibilityFields>({});
  const [additionalInquiry, setAdditionalInquiry] = useState("");

  // Bevy person profile search / autofill state
  const [profileSearchQuery, setProfileSearchQuery] = useState("");
  const [isSearchingProfile, setIsSearchingProfile] = useState(false);
  const [profileSearchResults, setProfileSearchResults] = useState<BevyPersonSearchResult[]>([]);
  const [selectedBevyProfile, setSelectedBevyProfile] = useState<BevyPersonSearchResult | null>(null);

  const handleSearchProfile = async (query: string) => {
    setProfileSearchQuery(query);
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setProfileSearchResults([]);
      return;
    }
    setIsSearchingProfile(true);
    try {
      const res = await searchBevyPersonsAction(trimmed, 6);
      if (res.success && res.hits) {
        setProfileSearchResults(res.hits);
      } else {
        setProfileSearchResults([]);
      }
    } catch {
      setProfileSearchResults([]);
    } finally {
      setIsSearchingProfile(false);
    }
  };

  const handleSelectBevyProfile = (person: BevyPersonSearchResult) => {
    setSelectedBevyProfile(person);
    const fullNameVal = `${person.first_name || ""} ${person.last_name || ""}`.trim();
    if (fullNameVal) {
      setFullName(fullNameVal);
      setDisplayName(fullNameVal);
    }
    if (person.title) {
      setJobTitle(person.title);
    }
    if (person.company) {
      setCompanyInstitution(person.company);
    }
    if (person.picture_url) {
      setSpeakerProfileUrl(person.picture_url);
    }
    setProfileSearchResults([]);
    setProfileSearchQuery("");
    toast.success(`Autofilled profile from ${fullNameVal}`);
  };

  const applyExistingConfirmationToForm = (conf: EventSpeakerConfirmation) => {
    setEditingConfirmationId(conf.id);
    setDisplayName(conf.display_name || conf.full_name || "");
    setFullName(conf.full_name || "");
    setSpeakerEmail(conf.speaker_email || "");
    setContactChannels(conf.contact_channels?.length ? conf.contact_channels : ["Whatsapp"]);
    setWhatsappNumber(conf.whatsapp_number || "");
    setJobTitle(conf.job_title || "");
    setCompanyInstitution(conf.company_institution || "");
    setLinkedinUrl(conf.linkedin_url || conf.linkedin_or_social_url || "");
    setTwitterUrl(conf.twitter_url || "");
    setInstagramUsername(conf.instagram_username || "");
    setCompanyTwitterUsername(conf.company_twitter_username || "");
    setPortfolioUrl(conf.portfolio_url || "");
    setSpeakerProfileUrl(conf.speaker_profile_url || "");
    if (conf.google_ecosystem_or_technology) {
      setGoogleEcosystem(conf.google_ecosystem_or_technology as SpeakerEcosystemType);
    }
    if (conf.is_from_google_ecosystem) {
      const normalized = normalizeSpeakerConfirmationEcosystem(conf.is_from_google_ecosystem);
      const kind = getEcosystemDetailKind(normalized);
      const details = conf.ecosystem_details || "";
      setIsFromGoogleEcosystem(normalized);
      setChapterDetails(kind === "chapter" ? details : "");
      setGooglerDetails(kind === "googler" ? details : "");
      if (kind === "gde") {
        const parsedGde = parseGdeExpertiseDetails(details);
        setGdeSelected(parsedGde.selected);
        setGdeOtherEnabled(parsedGde.otherEnabled);
        setGdeOtherText(parsedGde.otherText);
      } else {
        setGdeSelected([]);
        setGdeOtherEnabled(false);
        setGdeOtherText("");
      }
    } else {
      setIsFromGoogleEcosystem("None above");
      setChapterDetails("");
      setGooglerDetails("");
      setGdeSelected([]);
      setGdeOtherEnabled(false);
      setGdeOtherText("");
    }
    if (conf.presenter_role) {
      setPresenterRole(conf.presenter_role as SpeakerRoleKey);
    }
    if (conf.talk_type) {
      setTalkType(conf.talk_type);
    }
    setTalkTitle(conf.talk_title || "");
    setTalkDescription(conf.talk_description || "");
    setBiography(conf.biography || "");
    setCanShareSlides(conf.can_share_slides || "Yes");
    setSessionSlot(conf.session_slot || "");
    setPresentationSlidesUrl(conf.presentation_slides_url || "");
    setTshirtSize(conf.tshirt_size || "L");
    setSwagSelections(conf.swag_selections || {});
    if (conf.dietary_restrictions_list?.length) {
      const stdOpts = new Set<string>(DIETARY_OPTIONS);
      const selectedStd = conf.dietary_restrictions_list.filter((d) => stdOpts.has(d));
      const others = conf.dietary_restrictions_list.filter((d) => !stdOpts.has(d));
      setDietaryRestrictions(selectedStd);
      setDietaryOther(others.join(", "));
    }
    setAccessibility({
      accessibility_status: conf.accessibility_status,
      accessibility_needs: conf.accessibility_needs ?? [],
      accessibility_notes: conf.accessibility_notes ?? "",
    });
    setAdditionalInquiry(conf.additional_inquiry || "");
    setErrors({});
  };

  const handleLookupExistingResponse = async () => {
    const emailToSearch = (lookupEmailInput || speakerEmail).trim();
    if (!emailToSearch) {
      toast.error("Please enter the email address you used to submit your confirmation.");
      return;
    }
    setIsLookingUpEmail(true);
    try {
      const res = await lookupSpeakerConfirmationByEmailAction({
        event_id: event.id,
        token,
        speaker_email: emailToSearch,
        confirmation_id: editingConfirmationId,
      });
      if (res.success && res.confirmation) {
        applyExistingConfirmationToForm(res.confirmation);
        toast.success(
          `Loaded existing confirmation for ${res.confirmation.full_name}. You can now edit and update your response!`,
        );
      } else {
        toast.error(res.error || "Could not find an existing confirmation for that email.");
      }
    } catch {
      toast.error("Failed to look up speaker confirmation.");
    } finally {
      setIsLookingUpEmail(false);
    }
  };

  // Resolve Swag items based on event merchandise list and custom swags
  const speakerSwagItems: ResolvedSpeakerSwagItem[] = useMemo(() => {
    const config = event.speaker_config;
    if (config?.show_swag_section === false) return [];

    const items: ResolvedSpeakerSwagItem[] = [];

    // 1. From event merchandise catalog
    const allMerchandise = event.merchandise || [];
    const selectedMerchIds = config?.selected_merchandise_ids;

    let targetMerchandise = allMerchandise;
    if (Array.isArray(selectedMerchIds)) {
      targetMerchandise = allMerchandise.filter((m) => selectedMerchIds.includes(m.id));
    }

    targetMerchandise.forEach((m) => {
      // Find variation that has options (e.g. Size or Variant)
      const sizeVar = m.variations?.find((v) => v.name.toLowerCase().includes("size")) || m.variations?.[0];
      const options = sizeVar?.options?.length ? sizeVar.options : TSHIRT_SIZES;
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
    const customSwags = config?.custom_swags;
    const hasConfiguredCustomSwags = Boolean(customSwags && Array.isArray(customSwags));
    if (customSwags && Array.isArray(customSwags)) {
      customSwags.forEach((cs) => {
        if (cs.hidden) return;
        items.push({
          id: cs.id === "default_tshirt" ? "default_tshirt" : `custom_${cs.id}`,
          label: cs.label,
          description: cs.description,
          options: cs.options?.length ? cs.options : TSHIRT_SIZES,
        });
      });
    }

    // 3. Fallback: ONLY IF custom_swags was never configured/initialized at all and no merchandise selected,
    // provide standard T-shirt size option. If custom_swags exists (even if default_tshirt is hidden), respect it!
    if (items.length === 0 && !hasConfiguredCustomSwags && (!selectedMerchIds || selectedMerchIds.length === 0)) {
      items.push({
        id: "default_tshirt",
        label: "T-Shirt Size (Unisex Standard)",
        description: "Official GDG community conference commemorative t-shirt",
        options: TSHIRT_SIZES,
      });
    }

    return items;
  }, [event.merchandise, event.speaker_config]);

  // Photo mode: "upload" (direct bucket storage) or "url" (external link)
  const [photoMode, setPhotoMode] = useState<"upload" | "url">("upload");
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState("");

  // Validation error state tracking
  const [errors, setErrors] = useState<Record<string, string>>({});

  // AI Generation States
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isRegeneratingTitle, setIsRegeneratingTitle] = useState(false);
  const [isRegeneratingDesc, setIsRegeneratingDesc] = useState(false);
  const [isBioAiDialogOpen, setIsBioAiDialogOpen] = useState(false);

  // Merchandise Guideline modal state
  const [viewingGuidelineItem, setViewingGuidelineItem] = useState<ResolvedSpeakerSwagItem | null>(null);
  const [viewingImageGallery, setViewingImageGallery] = useState<{ label: string; images: string[] } | null>(null);
  const [galleryCarouselApi, setGalleryCarouselApi] = useState<CarouselApi | null>(null);
  const [activeGalleryIndex, setActiveGalleryIndex] = useState(0);

  // Sync activeGalleryIndex when carousel slides or modal opens
  const handleSetGalleryApi = (api: CarouselApi) => {
    setGalleryCarouselApi(api);
    if (!api) return;
    setActiveGalleryIndex(api.selectedScrollSnap());
    api.on("select", () => {
      setActiveGalleryIndex(api.selectedScrollSnap());
    });
  };

  const maxPhotoSizeMb = event.speaker_config?.max_photo_size_mb ?? 5;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file (JPEG, PNG, or WebP).");
      return;
    }

    if (file.size > maxPhotoSizeMb * 1024 * 1024) {
      toast.error(
        `File size (${(file.size / (1024 * 1024)).toFixed(1)} MB) exceeds maximum limit of ${maxPhotoSizeMb} MB.`,
      );
      return;
    }

    setIsUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("eventId", String(event.id));
      formData.append("token", token);
      formData.append("speakerName", fullName || "speaker");

      const res = await fetch("/api/events/upload-speaker-photo", {
        method: "POST",
        body: formData,
      });

      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || "Failed to upload photo.");
      }

      setSpeakerProfileUrl(data.url);
      setUploadedFileName(file.name);
      toast.success("Photo uploaded to cloud bucket successfully!");
    } catch (err) {
      console.error("[Speaker photo upload error]", err);
      toast.error(err instanceof Error ? err.message : "Failed to upload photo.");
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const activePresetKey = event.speaker_config?.active_slide_preset || "gdg_default";
  const slideTemplate =
    event.speaker_config?.custom_slide_template_url ||
    SPEAKER_SLIDE_TEMPLATE_PRESETS[activePresetKey]?.url ||
    "https://gdgjakarta.org/gdg-slide-template";

  // AI Generation Handlers
  const handleAiGenerateTalk = async () => {
    const topicPrompt =
      talkTitle.trim() ||
      prompt("Enter your talk topic or keynote concept (e.g. Building Fullstack Apps with Cloud Run & Gemini 2.5):");
    if (!topicPrompt) return;

    try {
      setIsGeneratingAi(true);
      const toastId = toast.loading(`Generating talk details with Bevy AI for "${topicPrompt}"...`);
      const res = await generateSpeakerTalkWithAiAction({
        eventId: event.id,
        token,
        topicPrompt,
        currentTitle: talkTitle.trim(),
        currentDescription: talkDescription.trim(),
        targetField: "both",
      });

      if (res.success) {
        if (res.title) {
          setTalkTitle(res.title);
          setErrors((prev) => ({ ...prev, talkTitle: "" }));
        }
        if (res.description) {
          setTalkDescription(res.description);
          setErrors((prev) => ({ ...prev, talkDescription: "" }));
        }
        toast.success("AI generated talk title and description successfully!", { id: toastId });
      } else {
        toast.error(res.error || "Failed to generate talk details with AI", { id: toastId });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error generating AI content");
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleRegenerateTitle = async () => {
    if (!talkTitle.trim() && !talkDescription.trim()) {
      toast.error("Please enter a talk title or description first before regenerating.");
      return;
    }

    try {
      setIsRegeneratingTitle(true);
      const toastId = toast.loading("Regenerating talk title with Bevy AI...");
      const res = await generateSpeakerTalkWithAiAction({
        eventId: event.id,
        token,
        topicPrompt: talkTitle.trim() || "Technical Session",
        currentTitle: talkTitle.trim(),
        currentDescription: talkDescription.trim(),
        targetField: "title",
      });

      if (res.success && res.title) {
        setTalkTitle(res.title);
        setErrors((prev) => ({ ...prev, talkTitle: "" }));
        toast.success("Talk title regenerated successfully!", { id: toastId });
      } else {
        toast.error(res.error || "Failed to regenerate title", { id: toastId });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error regenerating title");
    } finally {
      setIsRegeneratingTitle(false);
    }
  };

  const handleRegenerateDescription = async () => {
    if (!talkTitle.trim() && !talkDescription.trim()) {
      toast.error("Please enter a talk title or description first before regenerating.");
      return;
    }

    try {
      setIsRegeneratingDesc(true);
      const toastId = toast.loading("Regenerating talk description with Bevy AI...");
      const res = await generateSpeakerTalkWithAiAction({
        eventId: event.id,
        token,
        topicPrompt: talkTitle.trim() || "Technical Session",
        currentTitle: talkTitle.trim(),
        currentDescription: talkDescription.trim(),
        targetField: "description",
      });

      if (res.success && res.description) {
        setTalkDescription(res.description);
        setErrors((prev) => ({ ...prev, talkDescription: "" }));
        toast.success("Talk description regenerated successfully!", { id: toastId });
      } else {
        toast.error(res.error || "Failed to regenerate description", { id: toastId });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error regenerating description");
    } finally {
      setIsRegeneratingDesc(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const newErrors: Record<string, string> = {};

    if (!displayName.trim()) {
      newErrors.displayName = "Name (displayed on poster) is required.";
    }

    if (!fullName.trim()) {
      newErrors.fullName = "Full name is required (used on posters and session banners).";
    }

    if (!speakerEmail.trim()) {
      newErrors.speakerEmail = "Speaker email is required for invitation and calendar invite.";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(speakerEmail.trim())) {
      newErrors.speakerEmail = "Please enter a valid email address.";
    }

    if (contactChannels.length === 0) {
      newErrors.contactChannels = "Please select at least one contact channel preference.";
    }

    if (!jobTitle.trim()) {
      newErrors.jobTitle = "Job title is required.";
    }

    if (!companyInstitution.trim()) {
      newErrors.companyInstitution = "Company / institution is required.";
    }

    if (!talkTitle.trim()) {
      newErrors.talkTitle = "Talk title is required.";
    }

    if (talkDescription.length > 300) {
      newErrors.talkDescription = "Talk description must be at most 300 characters.";
    }

    if (biography.length > 3000) {
      newErrors.biography = "Biography must be at most 3000 characters.";
    }

    if (!speakerProfileUrl.trim()) {
      newErrors.speakerProfileUrl = "Speaker photo is required for session posters and website roster.";
    }

    const ecoRes = resolveEcosystemDetailsForSubmit({
      ecosystem: isFromGoogleEcosystem,
      chapter: chapterDetails,
      gdeSelected,
      gdeOtherEnabled,
      gdeOtherText,
      googlerDetails,
      includeGooglerDetails: true,
    });
    if (!ecoRes.valid) {
      newErrors.ecosystemDetails = ecoRes.error;
    }

    const accValidation = validateAccessibilityInput(accessibility);
    if (!accValidation.success) {
      newErrors.accessibility = accValidation.error;
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      toast.error("Please resolve the required fields marked in red.");
      return;
    }

    if (!accValidation.success || !ecoRes.valid) {
      return;
    }

    setErrors({});

    const finalEcosystemDetails = ecoRes.details ?? "";

    // Resolve dietary list
    const combinedDietary = [...dietaryRestrictions];
    if (dietaryOther.trim()) {
      combinedDietary.push(dietaryOther.trim());
    }

    startTransition(async () => {
      const res = await submitSpeakerConfirmationAction({
        event_id: event.id,
        token,
        confirmation_id: editingConfirmationId,
        display_name: displayName,
        full_name: fullName,
        speaker_email: speakerEmail,
        contact_channels: contactChannels,
        whatsapp_number: whatsappNumber,
        job_title: jobTitle,
        company_institution: companyInstitution,
        linkedin_url: linkedinUrl,
        twitter_url: twitterUrl,
        instagram_username: instagramUsername,
        company_twitter_username: companyTwitterUsername,
        portfolio_url: portfolioUrl,
        linkedin_or_social_url: linkedinUrl || twitterUrl || portfolioUrl,
        speaker_profile_url: speakerProfileUrl,
        google_ecosystem_or_technology: googleEcosystem,
        is_from_google_ecosystem: isFromGoogleEcosystem,
        ecosystem_details: finalEcosystemDetails,
        presenter_role: presenterRole,
        talk_type: talkType,
        talk_title: talkTitle,
        talk_description: talkDescription,
        biography: biography,
        can_share_slides: canShareSlides,
        session_slot: sessionSlot,
        presentation_slides_url: presentationSlidesUrl,
        tshirt_size: swagSelections.default_tshirt || Object.values(swagSelections)[0] || tshirtSize,
        swag_selections: swagSelections,
        dietary_restrictions: combinedDietary.join(", "),
        dietary_restrictions_list: combinedDietary,
        accessibility_status: accValidation.data.accessibility_status,
        accessibility_needs: accValidation.data.accessibility_needs,
        accessibility_notes: accValidation.data.accessibility_notes,
        additional_inquiry: additionalInquiry,
        bevy_person_id: selectedBevyProfile?.id,
      });

      if (res.success) {
        if (res.confirmationId) {
          setEditingConfirmationId(res.confirmationId);
        }
        setWasUpdate(Boolean(res.isUpdate || editingConfirmationId));
        setSubmitted(true);
        toast.success(
          res.isUpdate || editingConfirmationId
            ? "Speaker confirmation updated successfully!"
            : "Speaker confirmation submitted! Check your email for your invitation pass.",
        );
      } else {
        toast.error(res.error || "Failed to submit speaker confirmation.");
      }
    });
  };

  if (submitted) {
    return (
      <Card className="border-emerald-500/30 bg-emerald-500/5 text-center">
        <CardHeader className="pt-8 pb-4">
          <div className="mx-auto mb-3 flex size-14 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="size-8" />
          </div>
          <CardTitle className="font-bold text-xl sm:text-2xl">
            {wasUpdate ? "Speaker Confirmation Updated!" : "Speaker Confirmation Received!"}
          </CardTitle>
          <CardDescription className="mx-auto max-w-md text-sm">
            Thank you, <span className="font-semibold text-foreground">{fullName}</span>. Your speaker session details
            for <span className="font-semibold text-foreground">{event.title}</span> have been{" "}
            {wasUpdate ? "updated" : "confirmed"}.
          </CardDescription>
        </CardHeader>
        <CardContent className="mx-auto max-w-md space-y-4 pb-6 text-left text-muted-foreground text-sm">
          <div className="space-y-2 rounded-lg border bg-background p-4">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <Sparkles className="size-4 text-primary" /> What happens next?
            </div>
            <p className="text-xs">
              1. <strong>Invitation Email:</strong> We have sent your official speaker pass and session details to{" "}
              <strong>{speakerEmail}</strong>.
            </p>
            <p className="text-xs">
              2. <strong>Calendar Invite:</strong> A Google Calendar invite for your session has been generated.
            </p>
            <p className="text-xs">
              3. <strong>Speaker Handbook:</strong> Access slide dimensions, guidelines, and venue logistics anytime.
            </p>
          </div>
        </CardContent>
        <CardFooter className="flex-wrap justify-center gap-3 pb-8">
          <Button type="button" variant="outline" onClick={() => setSubmitted(false)} className="gap-1.5">
            <Pencil className="size-4" />
            Edit Response
          </Button>
          <Link
            href={`/events/${event.id}/speaker-handbook?token=${token}`}
            className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground text-sm transition-colors hover:bg-primary/90"
          >
            Open Speaker Handbook
            <ExternalLink className="ml-1.5 size-4" />
          </Link>
          <Link
            href={`/events/${event.id}`}
            className="inline-flex h-10 items-center justify-center rounded-md border border-input bg-background px-4 py-2 font-medium text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            View Event Page
          </Link>
        </CardFooter>
      </Card>
    );
  }

  const venueDisplayName = event.venue?.name || [event.venue?.address, event.venue?.city].filter(Boolean).join(", ");
  const headerImageUrl =
    event.banner_url ||
    event.picture_url ||
    "https://assets.gdgjakarta.org/gdg-jakarta/email-header/gdg-jakarta-emailheaders-1244x388-blue.png";

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Header Banner */}
        <Card className="overflow-hidden">
          <div className="relative aspect-[1244/388] max-h-72 w-full overflow-hidden border-b bg-muted">
            <Image
              src={headerImageUrl}
              alt={`${event.title} Header`}
              fill
              sizes="(max-width: 1024px) 100vw, 896px"
              className="object-cover"
              priority
            />
          </div>
          <CardHeader className="space-y-3 bg-muted/20">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 font-semibold text-primary text-xs uppercase tracking-wider">
                <Mic className="size-3.5" />
                Official Speaker Confirmation
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 font-medium text-[11px] text-emerald-600 dark:text-emerald-400">
                <Sparkles className="size-3" />
                Verified Event Access
              </span>
              {event.status === "Draft" && (
                <Badge
                  variant="outline"
                  className="border-amber-500/40 bg-amber-500/10 font-medium text-[11px] text-amber-600 dark:text-amber-400"
                >
                  Draft Event
                </Badge>
              )}
            </div>
            <CardTitle className="font-bold text-xl tracking-tight sm:text-2xl">{event.title}</CardTitle>
            <CardDescription className="text-xs sm:text-sm">
              Please confirm your speaker profile, talk details, slide deck link, and stage requirements. An official
              speaker invitation pass and calendar invite will be emailed to you immediately upon submission.
            </CardDescription>

            {/* Quick Meta Row */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-1 text-muted-foreground text-xs">
              {event.start_date && (
                <div className="flex items-center gap-1.5">
                  <Calendar className="size-3.5 text-primary" />
                  <span>
                    {new Date(event.start_date).toLocaleDateString("en-US", {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                  </span>
                </div>
              )}
              {venueDisplayName && (
                <div className="flex items-center gap-1.5">
                  <MapPin className="size-3.5 text-primary" />
                  <span>{venueDisplayName}</span>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <Presentation className="size-3.5 text-primary" />
                <span>16:9 Widescreen Slides</span>
              </div>
            </div>
          </CardHeader>
        </Card>

        {/* Official Slide Template Notice */}
        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="flex flex-col gap-3 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="font-semibold text-foreground">Official Speaker Slide Template</div>
              <div className="text-muted-foreground text-xs">
                Please make a copy of our official 16:9 widescreen presentation slide deck.
              </div>
            </div>
            <a
              href={slideTemplate}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-md bg-primary px-3 font-semibold text-primary-foreground text-xs hover:bg-primary/90"
            >
              Get Slide Template
              <ExternalLink className="ml-1.5 size-3.5" />
            </a>
          </CardContent>
        </Card>

        {/* Already Submitted / Edit Existing Response Banner */}
        <Card className="border-amber-500/25 bg-amber-500/[0.04]">
          <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-start gap-1.5 font-semibold text-foreground text-sm sm:items-center">
                <Pencil className="mt-0.5 size-3.5 shrink-0 text-amber-600 sm:mt-0 dark:text-amber-400" />
                <span className="break-words">
                  {editingConfirmationId
                    ? "Editing Existing Confirmation Response"
                    : "Already submitted your speaker confirmation?"}
                </span>
              </div>
              <p className="break-words text-muted-foreground text-xs">
                {editingConfirmationId
                  ? `You are updating your submitted speaker details for ${speakerEmail}. Submit below to save your changes.`
                  : "Enter your submitted email address to load and update your response (e.g. slide deck link, bio, or talk details)."}
              </p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:shrink-0 sm:flex-row sm:items-center">
              <Input
                type="email"
                placeholder="Enter your submitted email..."
                value={lookupEmailInput ?? ""}
                onChange={(e) => setLookupEmailInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleLookupExistingResponse();
                  }
                }}
                className="h-8 w-full bg-background text-xs sm:w-56"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-8 w-full shrink-0 text-xs sm:w-auto"
                onClick={handleLookupExistingResponse}
                disabled={isLookingUpEmail}
              >
                {isLookingUpEmail ? (
                  <>
                    <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                    Loading...
                  </>
                ) : (
                  "Load My Response"
                )}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* 1. Speaker Profile */}
        <Card>
          <CardHeader>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <CardTitle className="font-semibold text-base">1. Speaker &amp; Poster Profile</CardTitle>
                <CardDescription>Used for event banners, schedule flyers, and Bevy speaker directory.</CardDescription>
              </div>
              {selectedBevyProfile && (
                <Badge
                  variant="outline"
                  className="h-auto max-w-full shrink-0 self-start gap-1 border-emerald-500/30 bg-emerald-500/10 py-0.5 text-emerald-700 text-xs sm:self-auto dark:text-emerald-400"
                >
                  <UserCheck className="size-3 shrink-0" />
                  Bevy Profile Connected (#{selectedBevyProfile.id})
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Bevy Profile Autocomplete / Search */}
            <div className="relative rounded-lg border border-primary/20 bg-primary/[0.03] p-3 text-xs">
              <div className="mb-1.5 flex items-center gap-2 font-medium text-foreground">
                <Search className="size-3.5 text-primary" />
                <span>Already spoke at GDG or have a Bevy profile?</span>
              </div>
              <p className="mb-2 text-[11px] text-muted-foreground">
                Search your name to autofill your name, title, company, and profile photo from previous GDG events.
              </p>
              <div className="relative">
                <Input
                  placeholder="Type your name (e.g. Haidar, Pratama)..."
                  value={profileSearchQuery ?? ""}
                  onChange={(e) => handleSearchProfile(e.target.value)}
                  className="h-8 bg-background pr-8 text-xs"
                />
                {isSearchingProfile && (
                  <Loader2 className="absolute top-2 right-2.5 size-4 animate-spin text-muted-foreground" />
                )}
              </div>

              {profileSearchResults.length > 0 && (
                <div className="absolute right-3 left-3 z-20 mt-1 max-h-56 overflow-y-auto rounded-md border bg-popover p-1 shadow-md">
                  <div className="px-2 py-1 font-semibold text-[10px] text-muted-foreground">
                    Matching Bevy Speakers ({profileSearchResults.length})
                  </div>
                  {profileSearchResults.map((person) => {
                    const pName = `${person.first_name || ""} ${person.last_name || ""}`.trim();
                    return (
                      <button
                        key={person.id}
                        type="button"
                        onClick={() => handleSelectBevyProfile(person)}
                        className="flex w-full cursor-pointer items-center gap-2.5 rounded px-2 py-1.5 text-left text-xs transition-colors hover:bg-muted"
                      >
                        {person.picture_url ? (
                          <div className="relative size-7 shrink-0 overflow-hidden rounded-full border">
                            <Image src={person.picture_url} alt={pName} fill className="object-cover" />
                          </div>
                        ) : (
                          <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted font-semibold text-[10px]">
                            {person.first_name?.[0] || "S"}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-foreground">{pName}</div>
                          <div className="truncate text-[10px] text-muted-foreground">
                            {person.title || "Speaker"} {person.company ? `• ${person.company}` : ""}
                          </div>
                        </div>
                        <Badge variant="secondary" className="h-4 text-[9px]">
                          Autofill
                        </Badge>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="presenter_role">
                Participant / Presenter Role <span className="text-destructive">*</span>
              </Label>
              <Select value={presenterRole} onValueChange={(val) => setPresenterRole(val as SpeakerRoleKey)}>
                <SelectTrigger id="presenter_role" className="h-9">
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
              <p className="text-[11px] text-muted-foreground">
                Select your role variant in this event (e.g. Keynote Speaker, Panelist, Workshop Facilitator, Mentor,
                Judge, Moderator, or Host).
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="display_name">
                  Name <span className="font-normal text-muted-foreground text-xs">(Displayed on Poster)</span>{" "}
                  <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="display_name"
                  placeholder="e.g. Alex Pratama"
                  value={displayName ?? ""}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    if (errors.displayName) setErrors((prev) => ({ ...prev, displayName: "" }));
                  }}
                  className={errors.displayName ? "border-destructive focus-visible:ring-destructive" : ""}
                  required
                />
                {errors.displayName ? (
                  <p className="font-medium text-[11px] text-destructive">{errors.displayName}</p>
                ) : (
                  <p className="text-[11px] text-muted-foreground">Short preferred name on banners.</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="full_name">
                  Full Name <span className="font-normal text-muted-foreground text-xs">(Displayed on Poster)</span>{" "}
                  <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="full_name"
                  placeholder="e.g. Muhammad Alex Pratama"
                  value={fullName ?? ""}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (errors.fullName) setErrors((prev) => ({ ...prev, fullName: "" }));
                  }}
                  className={errors.fullName ? "border-destructive focus-visible:ring-destructive" : ""}
                  required
                />
                {errors.fullName ? (
                  <p className="font-medium text-[11px] text-destructive">{errors.fullName}</p>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    Full legal/formal name for certificate and roster.
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="speaker_email">
                  Speaker Email <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="speaker_email"
                  type="email"
                  placeholder="e.g. alex.pratama@example.com"
                  value={speakerEmail ?? ""}
                  onChange={(e) => {
                    setSpeakerEmail(e.target.value);
                    if (errors.speakerEmail) setErrors((prev) => ({ ...prev, speakerEmail: "" }));
                  }}
                  className={errors.speakerEmail ? "border-destructive focus-visible:ring-destructive" : ""}
                  required
                />
                {errors.speakerEmail ? (
                  <p className="font-medium text-[11px] text-destructive">{errors.speakerEmail}</p>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    Your invitation pass &amp; calendar invite will be delivered here.
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label>
                  Do you have WhatsApp or Telegram to get in touch with us? <span className="text-destructive">*</span>
                </Label>
                <div
                  className={`flex flex-wrap gap-2 rounded-md p-1 pt-1 ${
                    errors.contactChannels ? "border border-destructive bg-destructive/5" : ""
                  }`}
                >
                  {CONTACT_CHANNELS.map((channel) => {
                    const checked = contactChannels.includes(channel);
                    return (
                      <button
                        key={channel}
                        type="button"
                        onClick={() => {
                          if (checked) {
                            setContactChannels((prev) => prev.filter((c) => c !== channel));
                          } else {
                            setContactChannels((prev) => [...prev, channel]);
                          }
                          if (errors.contactChannels) {
                            setErrors((prev) => ({ ...prev, contactChannels: "" }));
                          }
                        }}
                        className={`rounded-md border px-3 py-1.5 font-medium text-xs transition-colors ${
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
                {errors.contactChannels && (
                  <p className="font-medium text-[11px] text-destructive">{errors.contactChannels}</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="whatsapp_number">WhatsApp or Telegram phone number</Label>
              <Input
                id="whatsapp_number"
                placeholder="e.g. +62 812 3456 7890"
                value={whatsappNumber ?? ""}
                onChange={(e) => setWhatsappNumber(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">
                If the phone number is not valid then we will contact you via email.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="job_title">
                  Job Title / Role{" "}
                  <span className="font-normal text-muted-foreground text-xs">(Displayed on Poster)</span>{" "}
                  <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="job_title"
                  placeholder="e.g. Staff AI/Cloud Engineer"
                  value={jobTitle ?? ""}
                  onChange={(e) => {
                    setJobTitle(e.target.value);
                    if (errors.jobTitle) setErrors((prev) => ({ ...prev, jobTitle: "" }));
                  }}
                  className={errors.jobTitle ? "border-destructive focus-visible:ring-destructive" : ""}
                  required
                />
                {errors.jobTitle && <p className="font-medium text-[11px] text-destructive">{errors.jobTitle}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="company_institution">
                  Company / Institution{" "}
                  <span className="font-normal text-muted-foreground text-xs">(Displayed on Poster)</span>{" "}
                  <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="company_institution"
                  placeholder="e.g. Google Cloud"
                  value={companyInstitution ?? ""}
                  onChange={(e) => {
                    setCompanyInstitution(e.target.value);
                    if (errors.companyInstitution) setErrors((prev) => ({ ...prev, companyInstitution: "" }));
                  }}
                  className={errors.companyInstitution ? "border-destructive focus-visible:ring-destructive" : ""}
                  required
                />
                {errors.companyInstitution && (
                  <p className="font-medium text-[11px] text-destructive">{errors.companyInstitution}</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="speaker_profile_url" className="text-sm">
                  Speaker Photo <span className="text-destructive">*</span>
                </Label>
                <div className="flex items-center gap-1.5 text-muted-foreground text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoMode("upload");
                      setErrors((prev) => ({ ...prev, speakerProfileUrl: "" }));
                    }}
                    className={`font-medium transition-colors hover:text-foreground ${
                      photoMode === "upload" ? "text-primary underline underline-offset-4" : ""
                    }`}
                  >
                    Upload File
                  </button>
                  <span className="opacity-40">&bull;</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoMode("url");
                      setErrors((prev) => ({ ...prev, speakerProfileUrl: "" }));
                    }}
                    className={`font-medium transition-colors hover:text-foreground ${
                      photoMode === "url" ? "text-primary underline underline-offset-4" : ""
                    }`}
                  >
                    Image URL
                  </button>
                </div>
              </div>

              {photoMode === "upload" ? (
                <div className="space-y-1.5">
                  <div className="relative">
                    <Input
                      id="speaker_photo_file"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleFileUpload}
                      disabled={isUploadingPhoto}
                      className={`cursor-pointer file:cursor-pointer file:rounded-md file:border-0 file:bg-primary/10 file:px-2.5 file:py-1 file:font-semibold file:text-primary file:text-xs hover:file:bg-primary/20 ${
                        errors.speakerProfileUrl ? "border-destructive focus-visible:ring-destructive" : ""
                      }`}
                    />
                    {isUploadingPhoto && (
                      <div className="absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-1.5 font-medium text-primary text-xs">
                        <Loader2 className="size-3.5 animate-spin" />
                        <span>Uploading...</span>
                      </div>
                    )}
                  </div>
                  {speakerProfileUrl ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/30 p-2 text-xs">
                      <div className="flex min-w-0 items-center gap-2 truncate">
                        <div className="relative size-7 shrink-0 overflow-hidden rounded border bg-background">
                          <Image src={speakerProfileUrl} alt="Preview" fill className="object-cover" unoptimized />
                        </div>
                        <span className="truncate font-medium text-foreground text-xs">
                          {uploadedFileName || "Photo uploaded successfully"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSpeakerProfileUrl("");
                          setUploadedFileName("");
                        }}
                        className="p-1 text-muted-foreground hover:text-destructive"
                        title="Remove photo"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      PNG, JPG, or WebP up to {maxPhotoSizeMb} MB. Displayed on event poster and website.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="relative">
                    <Input
                      id="speaker_profile_url"
                      placeholder="https://drive.google.com/... or direct image URL"
                      value={speakerProfileUrl ?? ""}
                      onChange={(e) => {
                        setSpeakerProfileUrl(e.target.value);
                        if (errors.speakerProfileUrl) {
                          setErrors((prev) => ({ ...prev, speakerProfileUrl: "" }));
                        }
                      }}
                      className={errors.speakerProfileUrl ? "border-destructive focus-visible:ring-destructive" : ""}
                    />
                  </div>
                  {speakerProfileUrl?.startsWith("http") && (
                    <div className="flex items-center gap-2 text-muted-foreground text-xs">
                      <div className="relative size-6 shrink-0 overflow-hidden rounded border bg-background">
                        <Image src={speakerProfileUrl} alt="URL preview" fill className="object-cover" unoptimized />
                      </div>
                      <span className="truncate text-[11px]">Preview loaded from URL</span>
                    </div>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    Direct image link or public Google Drive image link.
                  </p>
                </div>
              )}

              {errors.speakerProfileUrl && (
                <p className="font-medium text-[11px] text-destructive">{errors.speakerProfileUrl}</p>
              )}
            </div>

            {/* Social & Portfolio Links (Each in distinct fields) */}
            <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="linkedin_url" className="font-semibold text-xs">
                  LinkedIn (Displayed on Event Page)
                </Label>
                <Input
                  id="linkedin_url"
                  placeholder="https://linkedin.com/in/{your-linkedin-profile}"
                  value={linkedinUrl ?? ""}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                  className="text-xs"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="twitter_url" className="font-semibold text-xs">
                  Twitter/X Username (Displayed on Event Page)
                </Label>
                <Input
                  id="twitter_url"
                  placeholder="e.g. alexpratama or @alexpratama"
                  value={twitterUrl ?? ""}
                  onChange={(e) => setTwitterUrl(e.target.value)}
                  className="text-xs"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="instagram_username" className="font-semibold text-xs">
                  Instagram Username (Tag on Speaker Reveal Post)
                </Label>
                <Input
                  id="instagram_username"
                  placeholder="e.g. alexpratama"
                  value={instagramUsername ?? ""}
                  onChange={(e) => setInstagramUsername(e.target.value)}
                  className="text-xs"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="company_twitter" className="font-semibold text-xs">
                  Company Twitter/X Username (Displayed on Event Page)
                </Label>
                <Input
                  id="company_twitter"
                  placeholder="e.g. googlecloud or @googlecloud"
                  value={companyTwitterUsername ?? ""}
                  onChange={(e) => setCompanyTwitterUsername(e.target.value)}
                  className="text-xs"
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="portfolio_url" className="font-semibold text-xs">
                  Personal Website / Portfolio (Optional)
                </Label>
                <Input
                  id="portfolio_url"
                  type="url"
                  inputMode="url"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="https://yourdomain.com"
                  value={portfolioUrl ?? ""}
                  onChange={(e) => setPortfolioUrl(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <Label htmlFor="biography" className="font-semibold text-xs">
                    Biography (Displayed on Event Page)
                  </Label>
                  <span
                    className={`text-[11px] ${biography.length > 3000 ? "font-semibold text-destructive" : "text-muted-foreground"}`}
                  >
                    {biography.length}/3000 characters
                  </span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsBioAiDialogOpen(true)}
                  disabled={isPending}
                  className="h-6 gap-1 px-2 text-primary text-xs hover:text-primary"
                >
                  <Sparkles className="size-3 text-primary" />
                  {biography.trim() ? "Regenerate with AI" : "Generate with AI"}
                </Button>
              </div>
              <Textarea
                id="biography"
                rows={4}
                placeholder="Tell attendees about your background, career experience, and technical passions..."
                value={biography ?? ""}
                onChange={(e) => {
                  setBiography(e.target.value);
                  if (errors.biography) setErrors((prev) => ({ ...prev, biography: "" }));
                }}
                className={`resize-y text-xs ${errors.biography ? "border-destructive focus-visible:ring-destructive" : ""}`}
              />
              {errors.biography && <p className="font-medium text-[11px] text-destructive">{errors.biography}</p>}
            </div>
          </CardContent>
        </Card>

        {/* 2. Session & Talk Details */}
        <Card>
          <CardHeader>
            <CardTitle className="font-semibold text-base">2. Talk &amp; Session Details</CardTitle>
            <CardDescription>Specify your talk topic, category, and presentation slide deck URL.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="talk_title">
                  Talk Title <span className="font-normal text-muted-foreground text-xs">(Displayed on Poster)</span>{" "}
                  <span className="text-destructive">*</span>
                </Label>
                <div className="flex flex-wrap items-center gap-1">
                  {talkTitle.trim() && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleRegenerateTitle}
                      disabled={isRegeneratingTitle || isGeneratingAi}
                      className="h-6 gap-1 px-2 text-primary text-xs hover:text-primary"
                      title="Regenerate Title only without touching Description"
                    >
                      {isRegeneratingTitle ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Sparkles className="size-3 text-primary" />
                      )}
                      Regenerate Title
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleAiGenerateTalk}
                    disabled={isGeneratingAi}
                    className="h-6 gap-1 px-2 text-muted-foreground text-xs hover:text-foreground"
                    title="Generate both Title and Description from a topic prompt"
                  >
                    {isGeneratingAi ? <Loader2 className="size-3 animate-spin" /> : <Sparkles className="size-3" />}
                    Generate with AI
                  </Button>
                </div>
              </div>
              <Input
                id="talk_title"
                placeholder="e.g. Architecting Scalable GenAI Agents with Gemini 2.5 and Cloud Run"
                value={talkTitle ?? ""}
                onChange={(e) => {
                  setTalkTitle(e.target.value);
                  if (errors.talkTitle) setErrors((prev) => ({ ...prev, talkTitle: "" }));
                }}
                className={errors.talkTitle ? "border-destructive focus-visible:ring-destructive" : ""}
                required
              />
              {errors.talkTitle ? (
                <p className="font-medium text-[11px] text-destructive">{errors.talkTitle}</p>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  This field is required to generate your official speaker invitation email.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Label htmlFor="talk_description">
                    Talk Description{" "}
                    <span className="font-normal text-muted-foreground text-xs">(Displayed on Caption)</span>
                  </Label>
                  <span
                    className={`text-[11px] ${talkDescription.length > 300 ? "font-semibold text-destructive" : "text-muted-foreground"}`}
                  >
                    {talkDescription.length}/300 characters
                  </span>
                </div>
                {talkDescription.trim() && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleRegenerateDescription}
                    disabled={isRegeneratingDesc || isGeneratingAi}
                    className="h-6 gap-1 px-2 text-primary text-xs hover:text-primary"
                    title="Regenerate/shorten description with AI"
                  >
                    {isRegeneratingDesc ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Sparkles className="size-3 text-primary" />
                    )}
                    Regenerate with AI
                  </Button>
                )}
              </div>
              <Textarea
                id="talk_description"
                rows={3}
                placeholder="Brief summary of your session for event social captions and schedules (max 300 characters)..."
                value={talkDescription ?? ""}
                onChange={(e) => {
                  setTalkDescription(e.target.value);
                  if (errors.talkDescription) setErrors((prev) => ({ ...prev, talkDescription: "" }));
                }}
                className={`resize-y text-xs ${errors.talkDescription ? "border-destructive focus-visible:ring-destructive" : ""}`}
              />
              {errors.talkDescription && (
                <p className="font-medium text-[11px] text-destructive">{errors.talkDescription}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label>
                Talk / Session Type <span className="text-destructive">*</span>
              </Label>
              <RadioGroup
                value={talkType}
                onValueChange={(v) => setTalkType(v as SpeakerTalkType)}
                className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2"
              >
                {TALK_TYPES.map((t) => (
                  <label
                    key={t.id}
                    htmlFor={`type_${t.id}`}
                    className={`flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                      talkType === t.id ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50"
                    }`}
                  >
                    <RadioGroupItem value={t.id} id={`type_${t.id}`} className="mt-0.5 shrink-0" />
                    <div className="min-w-0 text-xs">
                      <div className="break-words font-semibold text-foreground">{t.label}</div>
                      <div className="break-words text-muted-foreground">{t.desc}</div>
                    </div>
                  </label>
                ))}
              </RadioGroup>
            </div>

            {/* Google Developer Ecosystem Selection */}
            <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
              <div className="space-y-1">
                <Label className="font-semibold text-sm">
                  Are you from Google Developer Ecosystem?{" "}
                  <span className="font-normal text-muted-foreground text-xs">(Displayed on Poster)</span>{" "}
                  <span className="text-destructive">*</span>
                </Label>
                <p className="text-muted-foreground text-xs">
                  Select your recognized community designation or program.
                </p>
              </div>

              <RadioGroup
                value={isFromGoogleEcosystem}
                onValueChange={(val) => {
                  const choice = val as GoogleEcosystemChoice;
                  setIsFromGoogleEcosystem(choice);
                  if (errors.ecosystemDetails) {
                    setErrors((prev) => ({ ...prev, ecosystemDetails: "" }));
                  }
                  if (choice === "None above") {
                    setChapterDetails("");
                    setGooglerDetails("");
                    setGdeSelected([]);
                    setGdeOtherEnabled(false);
                    setGdeOtherText("");
                  }
                }}
                className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-3"
              >
                {SPEAKER_CONFIRMATION_ECOSYSTEM_CHOICES.map((choice) => (
                  <label
                    key={choice}
                    htmlFor={`eco_${choice}`}
                    className={`flex min-w-0 cursor-pointer items-center gap-2 rounded-md border p-2.5 text-xs transition-colors ${
                      isFromGoogleEcosystem === choice
                        ? "border-primary bg-primary/10 font-semibold text-primary"
                        : "border-border text-foreground hover:bg-muted/50"
                    }`}
                  >
                    <RadioGroupItem value={choice} id={`eco_${choice}`} className="shrink-0" />
                    <span className="min-w-0 break-words leading-snug">{choice}</span>
                  </label>
                ))}
              </RadioGroup>

              {/* Dynamic Ecosystem Details Input */}
              <GoogleEcosystemDetailsField
                ecosystem={isFromGoogleEcosystem}
                chapterValue={chapterDetails}
                onChapterChange={setChapterDetails}
                gdeSelected={gdeSelected}
                onGdeSelectedChange={(next) => {
                  setGdeSelected(next);
                  if (errors.ecosystemDetails) {
                    setErrors((prev) => ({ ...prev, ecosystemDetails: "" }));
                  }
                }}
                gdeOtherEnabled={gdeOtherEnabled}
                onGdeOtherEnabledChange={(enabled) => {
                  setGdeOtherEnabled(enabled);
                  if (errors.ecosystemDetails) {
                    setErrors((prev) => ({ ...prev, ecosystemDetails: "" }));
                  }
                }}
                gdeOtherText={gdeOtherText}
                onGdeOtherTextChange={(val) => {
                  setGdeOtherText(val);
                  if (errors.ecosystemDetails) {
                    setErrors((prev) => ({ ...prev, ecosystemDetails: "" }));
                  }
                }}
                googlerValue={googlerDetails}
                onGooglerChange={setGooglerDetails}
                showGooglerField
                chapterHintSuffix="(Optional, Displayed on Poster)"
                gdeHintSuffix="(Displayed on Poster)"
                error={errors.ecosystemDetails}
                idPrefix="speaker-confirmation-eco"
              />
            </div>

            <div className="space-y-2">
              <Label>Primary Technology / Google Ecosystem</Label>
              <Select value={googleEcosystem} onValueChange={(v) => setGoogleEcosystem(v as SpeakerEcosystemType)}>
                <SelectTrigger>
                  <SelectValue placeholder="Select ecosystem" />
                </SelectTrigger>
                <SelectContent>
                  {ECOSYSTEMS.map((eco) => (
                    <SelectItem key={eco} value={eco}>
                      {eco}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="presentation_slides_url">
                Presentation Slide Deck Link (Google Slides or Deployed Slides)
              </Label>
              <Input
                id="presentation_slides_url"
                placeholder="https://docs.google.com/presentation/d/... or https://your-slides.web.app"
                value={presentationSlidesUrl ?? ""}
                onChange={(e) => setPresentationSlidesUrl(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">
                Provide your public Google Slides or deployed slides link (e.g. Slidev, Marp, Web Slides). If using
                Google Slides, ensure view access is set to <em>&quot;Anyone with the link can view&quot;</em>.
              </p>
            </div>

            <div className="space-y-2 border-t pt-1">
              <Label className="font-semibold text-xs">
                Can we share your slides material to the participants? <span className="text-destructive">*</span>
              </Label>
              <RadioGroup
                value={canShareSlides}
                onValueChange={(val) => setCanShareSlides(val as "Yes" | "No")}
                className="flex flex-wrap items-center gap-3 pt-1 sm:gap-4"
              >
                <label
                  htmlFor="share_yes"
                  className={`flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 font-medium text-xs transition-colors ${
                    canShareSlides === "Yes"
                      ? "border-primary bg-primary/10 font-semibold text-primary"
                      : "border-border hover:bg-muted/50"
                  }`}
                >
                  <RadioGroupItem value="Yes" id="share_yes" />
                  <span>Yes</span>
                </label>
                <label
                  htmlFor="share_no"
                  className={`flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 font-medium text-xs transition-colors ${
                    canShareSlides === "No"
                      ? "border-primary bg-primary/10 font-semibold text-primary"
                      : "border-border hover:bg-muted/50"
                  }`}
                >
                  <RadioGroupItem value="No" id="share_no" />
                  <span>No</span>
                </label>
              </RadioGroup>
            </div>
          </CardContent>
        </Card>

        {/* 3. Speaker Logistics */}
        <Card>
          <CardHeader>
            <CardTitle className="font-semibold text-base">3. Speaker Swag &amp; Logistics</CardTitle>
            <CardDescription>
              Helps us prepare your speaker merchandise, badge, and dietary meal options.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-4">
              {/* Dynamic Swag selection based on event merchandise and custom swags */}
              {speakerSwagItems.length > 0 && (
                <div className="space-y-4">
                  {speakerSwagItems.map((item) => {
                    const currentValue = swagSelections[item.id] || item.options[0] || "";
                    const hasGuideline = Boolean(
                      item.guideline && (item.guideline.title || item.guideline.text || item.guideline.image_url),
                    );
                    const hasImages = Boolean(item.images && item.images.length > 0) || Boolean(item.imageUrl);
                    const displayImage = item.imageUrl || (item.images && item.images[0]);

                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border bg-muted/20 p-4 transition-colors"
                        style={{ borderColor: "var(--theme-border)" }}
                      >
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                          {/* Merchandise Product Image Thumbnail */}
                          {displayImage && (
                            <button
                              type="button"
                              aria-label={`View ${item.label} photos`}
                              className="relative size-20 shrink-0 cursor-pointer overflow-hidden rounded-lg border bg-background p-0 transition-opacity hover:opacity-90"
                              onClick={() => {
                                if (item.images && item.images.length > 0) {
                                  setViewingImageGallery({ label: item.label, images: item.images });
                                }
                              }}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              {/* biome-ignore lint/performance/noImgElement: product thumbnail */}
                              <img src={displayImage} alt={item.label} className="size-full object-cover" />
                              {item.images && item.images.length > 1 && (
                                <span className="absolute right-1 bottom-1 rounded-sm bg-black/75 px-1 py-0.5 font-mono text-[9px] text-white">
                                  +{item.images.length}
                                </span>
                              )}
                            </button>
                          )}

                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0">
                                <Label className="break-words font-semibold text-foreground text-sm">
                                  {item.label}
                                </Label>
                                {item.description && (
                                  <p className="mt-0.5 break-words text-muted-foreground text-xs leading-relaxed">
                                    {item.description}
                                  </p>
                                )}
                              </div>

                              {/* Guideline & Product Preview Action Buttons */}
                              <div className="flex flex-wrap items-center gap-1.5">
                                {hasImages && item.images && item.images.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setViewingImageGallery({ label: item.label, images: item.images || [] })
                                    }
                                    className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-medium text-foreground shadow-2xs hover:bg-muted transition-colors"
                                  >
                                    <ImageIcon className="size-3 shrink-0 text-muted-foreground" />
                                    <span>View Photo</span>
                                  </button>
                                )}

                                {hasGuideline && (
                                  <button
                                    type="button"
                                    onClick={() => setViewingGuidelineItem(item)}
                                    className="inline-flex items-center gap-1 rounded-md border border-primary/20 bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary shadow-2xs hover:bg-primary/20 transition-colors"
                                  >
                                    <Ruler className="size-3 shrink-0" />
                                    <span>{item.guideline?.title || "Size Guideline"}</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="pt-1">
                              <Label className="text-[11px] font-medium text-muted-foreground">
                                Select Size / Variation:
                              </Label>
                              <Select
                                value={currentValue}
                                onValueChange={(val) => {
                                  setSwagSelections((prev) => ({ ...prev, [item.id]: val }));
                                  if (item.id === "default_tshirt" || !tshirtSize) {
                                    setTshirtSize(val);
                                  }
                                }}
                              >
                                <SelectTrigger className="mt-1 h-9 w-full max-w-xs text-xs">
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
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className={`space-y-2 ${speakerSwagItems.length > 0 ? "border-t pt-2" : ""}`}>
                <Label className="font-semibold text-xs">Dietary Restrictions</Label>
                <div className="flex flex-wrap gap-2 pt-1">
                  {DIETARY_OPTIONS.map((opt) => {
                    const checked = dietaryRestrictions.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => {
                          if (checked) {
                            setDietaryRestrictions((prev) => prev.filter((d) => d !== opt));
                          } else {
                            setDietaryRestrictions((prev) => [...prev, opt]);
                          }
                        }}
                        className={`rounded-md border px-3 py-1.5 font-medium text-xs transition-colors ${
                          checked
                            ? "border-primary bg-primary/10 font-semibold text-primary"
                            : "border-border text-muted-foreground hover:bg-muted/50"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                <div className="pt-2">
                  <Input
                    placeholder="Other dietary requirements (e.g. Nut allergy, Gluten sensitivity)..."
                    value={dietaryOther ?? ""}
                    onChange={(e) => setDietaryOther(e.target.value)}
                    className="text-xs"
                  />
                </div>
              </div>

              <div className="border-t pt-3">
                <AccessibilityNeedsField
                  value={accessibility}
                  onChange={(next) => {
                    setAccessibility(next);
                    if (errors.accessibility) {
                      setErrors((prev) => ({ ...prev, accessibility: "" }));
                    }
                  }}
                  error={errors.accessibility}
                  idPrefix="speaker-confirmation-accessibility"
                />
              </div>

              <div className="space-y-2 border-t pt-2">
                <Label htmlFor="additional_inquiry" className="font-semibold text-xs">
                  Additional Inquiry
                </Label>
                <Textarea
                  id="additional_inquiry"
                  rows={2}
                  placeholder="Any special requests, arrival time constraints, or equipment questions for our team..."
                  value={additionalInquiry ?? ""}
                  onChange={(e) => setAdditionalInquiry(e.target.value)}
                  className="resize-y text-xs"
                />
              </div>
            </div>
          </CardContent>
          <CardFooter className="flex flex-col items-center justify-between gap-3 bg-muted/30 pt-4 sm:flex-row">
            <div className="text-center text-muted-foreground text-xs sm:text-left">
              By submitting, you agree to follow the{" "}
              <a
                href="https://developers.google.com/community-guidelines"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline"
              >
                Google Community Guidelines
              </a>
              .
            </div>
            <Button
              type="submit"
              size="lg"
              disabled={isPending}
              className="h-auto min-h-10 w-full whitespace-normal py-2 sm:w-auto"
            >
              {isPending ? (
                <>
                  <Loader2 className="mr-2 size-4 shrink-0 animate-spin" />
                  {editingConfirmationId ? "Updating Speaker Details..." : "Submitting & Sending Pass..."}
                </>
              ) : (
                <>
                  <Send className="mr-2 size-4 shrink-0" />
                  {editingConfirmationId ? "Update Speaker Response" : "Confirm Speaker Session"}
                </>
              )}
            </Button>
          </CardFooter>
        </Card>

        {/* Sizing & Product Guideline Dialog */}
        <Dialog open={Boolean(viewingGuidelineItem)} onOpenChange={(open) => !open && setViewingGuidelineItem(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Ruler className="size-5 shrink-0 text-primary" />
                {viewingGuidelineItem?.guideline?.title || "Sizing & Product Guideline"}
              </DialogTitle>
              <DialogDescription>Size chart and specifications for {viewingGuidelineItem?.label}</DialogDescription>
            </DialogHeader>

            <div className="space-y-3 pt-2">
              {viewingGuidelineItem?.guideline?.image_url && (
                <div className="overflow-hidden rounded-lg border bg-muted p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {/* biome-ignore lint/performance/noImgElement: guideline preview */}
                  <img
                    src={viewingGuidelineItem.guideline.image_url}
                    alt="Size Chart"
                    className="max-h-64 w-auto rounded object-contain mx-auto"
                  />
                </div>
              )}

              {viewingGuidelineItem?.guideline?.text && (
                <div className="break-words rounded-lg border bg-muted/40 p-3 font-mono text-foreground text-xs whitespace-pre-wrap leading-relaxed">
                  {viewingGuidelineItem.guideline.text}
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" type="button" onClick={() => setViewingGuidelineItem(null)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Product Image Gallery Carousel Dialog */}
        <Dialog
          open={Boolean(viewingImageGallery)}
          onOpenChange={(open) => {
            if (!open) {
              setViewingImageGallery(null);
              setGalleryCarouselApi(null);
              setActiveGalleryIndex(0);
            }
          }}
        >
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl md:max-w-2xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Shirt className="size-5 shrink-0 text-primary" />
                {viewingImageGallery?.label || "Merchandise Product Preview"}
              </DialogTitle>
              <DialogDescription>Official commemorative speaker merchandise preview</DialogDescription>
            </DialogHeader>

            {viewingImageGallery && viewingImageGallery.images.length > 0 && (
              <div className="space-y-4 pt-1">
                <div className="relative overflow-hidden rounded-xl border bg-muted/30">
                  <Carousel setApi={handleSetGalleryApi} className="w-full">
                    <CarouselContent>
                      {viewingImageGallery.images.map((imgUrl, idx) => (
                        <CarouselItem key={idx}>
                          <div className="relative flex aspect-square max-h-[60vh] w-full items-center justify-center p-2 sm:p-4">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            {/* biome-ignore lint/performance/noImgElement: product gallery view */}
                            <img
                              src={imgUrl}
                              alt={`${viewingImageGallery.label} view ${idx + 1}`}
                              className="size-full rounded-lg object-contain"
                            />
                          </div>
                        </CarouselItem>
                      ))}
                    </CarouselContent>

                    {viewingImageGallery.images.length > 1 && (
                      <>
                        <CarouselPrevious className="left-3 bg-background/80 shadow-md backdrop-blur-xs hover:bg-background" />
                        <CarouselNext className="right-3 bg-background/80 shadow-md backdrop-blur-xs hover:bg-background" />
                      </>
                    )}
                  </Carousel>

                  {/* Counter Badge */}
                  {viewingImageGallery.images.length > 1 && (
                    <div className="absolute right-3 bottom-3 z-10">
                      <Badge
                        variant="secondary"
                        className="border border-border/50 bg-background/90 font-mono text-xs shadow-xs backdrop-blur-xs"
                      >
                        {activeGalleryIndex + 1} / {viewingImageGallery.images.length}
                      </Badge>
                    </div>
                  )}
                </div>

                {/* Thumbnails strip */}
                {viewingImageGallery.images.length > 1 && (
                  <div className="flex items-center justify-start gap-2 overflow-x-auto pb-1 scrollbar-none sm:justify-center">
                    {viewingImageGallery.images.map((imgUrl, idx) => {
                      const isActive = idx === activeGalleryIndex;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => galleryCarouselApi?.scrollTo(idx)}
                          className={`relative size-16 shrink-0 overflow-hidden rounded-lg border bg-muted/40 transition-all cursor-pointer ${
                            isActive
                              ? "border-primary ring-2 ring-primary/40 shadow-xs"
                              : "border-border/70 opacity-60 hover:opacity-100"
                          }`}
                          aria-label={`Go to slide ${idx + 1}`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {/* biome-ignore lint/performance/noImgElement: thumbnail item */}
                          <img src={imgUrl} alt={`Thumbnail ${idx + 1}`} className="size-full object-cover" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <DialogFooter>
              <Button
                variant="outline"
                type="button"
                onClick={() => {
                  setViewingImageGallery(null);
                  setGalleryCarouselApi(null);
                  setActiveGalleryIndex(0);
                }}
              >
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </form>

      <SpeakerBioAiDialog
        open={isBioAiDialogOpen}
        onOpenChange={setIsBioAiDialogOpen}
        initialFullName={fullName || displayName}
        initialWebsiteUrl={portfolioUrl}
        initialLinkedinUrl={linkedinUrl}
        jobTitle={jobTitle}
        company={companyInstitution}
        hasExistingBio={Boolean(biography.trim())}
        onGenerate={async ({ fullName: inputName, websiteUrl: inputWebsite, linkedinUrl: inputLinkedin }) =>
          generateSpeakerBioWithAiAction({
            eventId: event.id,
            token,
            fullName: inputName,
            websiteUrl: inputWebsite || undefined,
            linkedinUrl: inputLinkedin || undefined,
            jobTitle: jobTitle.trim() || undefined,
            company: companyInstitution.trim() || undefined,
            googleEcosystem: isFromGoogleEcosystem === "None above" ? undefined : isFromGoogleEcosystem,
            twitterUrl: twitterUrl.trim() || undefined,
            currentBio: biography.trim() || undefined,
          })
        }
        onApply={(result) => {
          setBiography(result.bio);
          setErrors((prev) => ({ ...prev, biography: "" }));
          if (!fullName.trim() && result.fullName) setFullName(result.fullName);
          if (!displayName.trim() && result.fullName) setDisplayName(result.fullName);
          if (result.websiteUrl) setPortfolioUrl(result.websiteUrl);
          if (result.linkedinUrl) setLinkedinUrl(result.linkedinUrl);
          const sourceLabel = result.sourcesUsed.length > 0 ? ` (${result.sourcesUsed.join(" + ")})` : "";
          toast.success(
            `Speaker biography generated with AI${sourceLabel}.`,
            result.warning ? { description: result.warning } : undefined,
          );
        }}
      />
    </>
  );
}
