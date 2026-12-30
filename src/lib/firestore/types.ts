import type { AccessibilityFields, FeedbackAccessibilityFields } from "@/lib/accessibility/schema";
import type { BevyAgenda, BevySpeaker } from "@/lib/bevy/types";
import type { EventCfpConfig } from "@/lib/cfp/types";
import type { PaymentFeeBearer, PaymentFeeConfig, PaymentFeeType } from "@/lib/events/payment-fee";
import type { EventVolunteerConfig } from "@/lib/volunteers/types";

export type { EventCfpConfig, EventVolunteerConfig, PaymentFeeBearer, PaymentFeeConfig, PaymentFeeType };

export type RegistrationStatus =
  | "pending"
  | "approved"
  | "registered"
  | "rejected"
  | "waitlisted"
  | "paid_waitlisted"
  | "attended"
  | "waiting_for_payment"
  | "paid_and_registered"
  | "expired"
  | "failed"
  | "canceled"
  | "cancelled"
  | "transferred";

export type QuestionValidationType =
  | "none"
  | "isEmail"
  | "isWorkEmail"
  | "isUrl"
  | "isGithubUrl"
  | "isLinkedInProfileUrl"
  | "isWhatsappNumber"
  | "isNumber"
  | "customRegex";

export type CheckboxRequirementRule = "all" | "at_least_one" | "min_count";

export interface CustomQuestion {
  id: string;
  label: string;
  type:
    | "text"
    | "textarea"
    | "select"
    | "radio"
    | "checkbox"
    | "multiselect"
    | "media"
    | "linear_scale"
    | "rating_grid";
  options?: string[];
  required: boolean;
  required_for_role_ids?: string[];
  placeholder?: string;
  description?: string;
  section?: string;

  // Media upload configuration
  max_file_size_mb?: number;
  allowed_file_types?: string;

  // Question helper / guideline image (attached from clipboard or upload)
  helper_image_url?: string;
  image_url?: string;

  // Question helper link (external URL / reference documentation)
  helper_link_url?: string;
  helper_link_label?: string;

  // Question validation & constraint settings
  validation_type?: QuestionValidationType;
  regex_pattern?: string;
  min_length?: number;
  max_length?: number;
  custom_error_message?: string;

  // Checkbox & multi-select requirement settings
  checkbox_requirement?: CheckboxRequirementRule;
  min_selected?: number;
  max_selected?: number;

  // Other option with custom text input (Google Forms style)
  allow_other?: boolean;
  other_placeholder?: string;

  // Linear scale & rating grid configuration (Feedback forms)
  scale_min?: number;
  scale_max?: number;
  scale_min_label?: string;
  scale_max_label?: string;
  grid_rows?: string[];
  grid_columns?: string[];

  // System locked question (cannot be removed or altered by organizers)
  locked?: boolean;
  is_payment_required_field?: boolean;
}

export interface SessionRelatedLink {
  title: string;
  url: string;
}

export interface EventDriveWorkspace {
  program_folder_id: string;
  program_folder_name: string;
  root_folder_id: string;
  root_folder_name: string;
  root_folder_url: string;
  trix_file_id: string;
  trix_file_name: string;
  trix_file_url: string;
  documentationship_folder_id: string;
  documentationship_folder_url: string;
  best_photos_folder_id: string;
  best_photos_folder_url: string;
  video_highlight_folder_id: string;
  video_highlight_folder_url: string;
  post_event_folder_id: string;
  post_event_folder_url: string;
  subfolders: Record<string, { id: string; name: string; url: string }>;
  documentationship_public_shared: boolean;
  public_share_warning?: string;
  created_at: string;
}

export interface EventSession {
  id: string;
  title: string;
  description?: string;
  time_slot?: string;
  checkin_deadline?: string;
  location?: string;
  location_url?: string;
  capacity: number;
  total_registered?: number;
  total_checked_in?: number;

  /** Whether this session is selectable on the pre-event registration form (defaults to true for backward compatibility) */
  include_in_registration?: boolean;
  /** Whether this session has its own separate check-in tracking */
  separate_check_in?: boolean;
  /** Whether checking in to this session should also call the Bevy Check-in API (defaults to false for breakout sessions) */
  sync_check_in_to_bevy?: boolean;

  // Speaker slides & resources (legacy fallback on breakout sessions)
  slides_url?: string;
  slides_title?: string;
  speaker_name?: string;
  related_links?: SessionRelatedLink[];
  agenda_activity_id?: string;
}

export interface EventPresentationSlideSpeaker {
  name: string;
  role?: string;
  avatar_url?: string;
  type?: "Speaker" | "Panelist" | "Facilitator" | "Moderator" | string;
}

export interface EventPresentationSlide {
  id: string;
  agenda_activity_id?: string;
  title: string;
  time_slot?: string;
  speaker_name?: string;
  speakers?: EventPresentationSlideSpeaker[];
  slides_url?: string;
  slides_title?: string;
  related_links?: SessionRelatedLink[];
}

export interface SessionCheckInRecord {
  session_id: string;
  session_title: string;
  is_checked_in: boolean;
  checked_in_at?: string | null;
  checked_in_by_id?: string | null;
  checked_in_by_name?: string | null;
  checked_in_by_email?: string | null;
  check_in_method?: "qr_scan" | "manual";
  raw_qr_text?: string;
  bevy_attendee_id?: number | string | null;
  synced_to_bevy?: boolean;
}

export interface MerchandiseVariationOptionDetail {
  price?: number | null; // specific price override (IDR), null or undefined = use base item price
  stock?: number | null; // specific quota/stock override, null or undefined = use base stock
  total_sold?: number; // total units sold/ordered for this specific variation option
  image_url?: string | null; // specific image for this variation option
}

export interface MerchandiseVariation {
  name: string; // e.g. "Size", "Color", "Material"
  options: string[]; // e.g. ["S", "M", "L", "XL"]
  option_details?: Record<string, MerchandiseVariationOptionDetail>; // option name -> details
}

export interface MerchandiseGuideline {
  title?: string; // e.g. "T-Shirt Size Guideline & Measurements"
  text?: string; // markdown or text sizing table / instructions
  image_url?: string; // size chart / guideline illustration URL
}

export interface EventMerchandiseItem {
  id: string;
  name: string;
  description: string;
  price: number; // In IDR (0 for free/included perk)
  is_free: boolean;
  tag: string; // e.g. "Free Perk", "Included with Ticket", "Exclusive", "Limited Edition"
  image_url: string; // Primary thumbnail URL
  images?: string[]; // Multiple product photos
  stock?: number | null; // null or undefined means unlimited
  total_sold?: number; // total units sold/ordered across all variations or base item
  variations: MerchandiseVariation[];
  max_per_person?: number | null; // Limit items per person (null = unlimited or event-level limit)
  is_ots_only?: boolean; // When true, exclusive to on-the-spot sales and hidden from public registration form
  status: "active" | "draft" | "hidden" | "out_of_stock";
  guideline?: MerchandiseGuideline; // Dedicated field notes / size chart
  sales_start_date?: string | null; // ISO string when sales/ordering opens
  sales_end_date?: string | null; // ISO string when sales/ordering closes
  created_at?: string;
  updated_at?: string;
}

export type TicketType = "free" | "paid" | "commitment_fee";

export type TicketPerkIcon = "gift" | "shirt" | "coffee" | "award" | "star" | "ticket" | "sparkles";

export interface TicketPerk {
  id: string;
  name: string; // e.g. "Official DevFest T-Shirt", "Lunch & Coffee Break"
  description?: string; // e.g. "Unisex 100% Cotton combed 24s"
  merchandise_id?: string; // Optional link to an EventMerchandiseItem.id
  icon?: TicketPerkIcon;
}

export interface EventTicketTier {
  id: string;
  name: string; // e.g. "General Admission (Free)", "VIP Community Pass", "Commitment Deposit"
  description?: string;
  type: TicketType; // "free" | "paid" | "commitment_fee"
  price: number; // In IDR (0 for free, amount for paid or refundable commitment fee)
  capacity?: number | null; // null or undefined means unlimited
  total_registered?: number;
  max_per_person?: number | null; // maximum tickets allowed per person (default 1)
  status: "active" | "sold_out" | "hidden";
  sales_start_date?: string | null;
  sales_end_date?: string | null;
  perks?: TicketPerk[];
  created_at?: string;
  updated_at?: string;
}

export type VoucherDiscountType = "percentage" | "fixed";
export type VoucherAppliesTo = "all" | "ticket" | "bundle" | "merchandise";
export type VoucherStatus = "active" | "inactive" | "expired";

export interface EventVoucher {
  id: string;
  event_id?: string; // Event ID this voucher belongs to (stored on doc in event_vouchers)
  code: string; // e.g. "DEVFEST50", uppercase and trimmed
  description?: string; // e.g. "Early Bird 50% discount on tickets"
  discount_type: VoucherDiscountType; // "percentage" | "fixed"
  discount_value: number; // e.g. 20 (for 20%) or 50000 (for Rp 50.000)
  applies_to: VoucherAppliesTo; // "all" | "ticket" | "bundle" | "merchandise"
  /** Optional list of eligible ticket tier IDs when scope includes tickets ("all" or "ticket"). Null/undefined = all tickets eligible. */
  eligible_ticket_ids?: string[] | null;
  /** Optional list of eligible bundle package IDs when scope includes bundles ("all" or "bundle"). Null/undefined = all bundles eligible. */
  eligible_bundle_ids?: string[] | null;
  /** Optional list of eligible merchandise item IDs when scope includes merchandise ("all" or "merchandise"). Null/undefined = all merchandise eligible. */
  eligible_merchandise_ids?: string[] | null;
  min_spend?: number | null; // Minimum eligible cart amount in IDR
  max_discount?: number | null; // Maximum discount cap in IDR (for percentage discounts)
  usage_limit?: number | null; // Total redemptions allowed across all attendees (null = unlimited)
  times_used?: number; // Times this voucher has been redeemed
  start_date?: string | null; // ISO string
  end_date?: string | null; // ISO string
  status: VoucherStatus;
  source_bundle_id?: string; // ID of bundle package that generated this voucher
  source_registration_id?: string; // Buyer's registration ID
  purchaser_member_id?: string; // Member ID who purchased the bundle
  purchaser_name?: string; // Buyer's name
  purchaser_email?: string; // Buyer's email
  redeemed_by_member_id?: string; // Friend's member ID when claimed
  redeemed_by_name?: string; // Friend's name when claimed
  redeemed_by_email?: string; // Friend's email when claimed
  redeemed_at?: string;
  last_reset_at?: string;
  last_reset_by_id?: string;
  last_reset_by_name?: string;
  last_reset_by_email?: string;
  last_reset_previous_times_used?: number;
  last_reset_reason?: string;
  // Partner & Sponsor Sharing Configuration
  partner_share_enabled?: boolean; // Whether public partner sharing is enabled
  partner_share_token?: string; // Opaque 24-char lookup token (vshr_...)
  partner_access_code?: string; // Secret partner access code e.g. "GDG-749281"
  partner_name?: string; // Sponsor or Partner name e.g. "Google Cloud"
  partner_show_voucher_code?: boolean; // When true, public report shows full promo code; otherwise masked
  created_at?: string;
  updated_at?: string;
}

export interface BundleMerchandiseItem {
  merchandise_id: string; // References EventMerchandiseItem.id
  quantity: number; // e.g. 1
  default_variations?: Record<string, string>; // Optional default preset
}

export interface EventBundlePackage {
  id: string;
  name: string; // e.g. "VIP Swag & Conference Pass"
  description?: string;
  ticket_id?: string; // The primary ticket tier included (optional, undefined for merchandise-only bundles)
  ticket_quantity?: number; // Total tickets in bundle (e.g. 5, default 1 if ticket included)
  merchandise_items: BundleMerchandiseItem[]; // Bundled merchandise items (empty for ticket-only bundles)
  price: number; // Bundled price in IDR
  original_price?: number; // Calculated or custom compare-at total price
  discount_type?: "percentage" | "fixed" | "custom";
  discount_value?: number;
  capacity?: number | null; // Quota cap (null = unlimited)
  total_registered?: number;
  status: "active" | "sold_out" | "hidden";
  sales_start_date?: string | null; // ISO string
  sales_end_date?: string | null; // ISO string
  badge?: string; // e.g. "Best Value", "Save 25%", "Limited Edition"
  is_ots_only?: boolean; // When true, exclusive to on-the-spot sales and hidden from public registration form
  generate_vouchers?: boolean; // Whether to generate friend vouchers for additional tickets
  created_at?: string;
  updated_at?: string;
}

export interface BundleIssuedVoucher {
  code: string;
  voucher_id: string;
  ticket_id: string;
  ticket_name?: string;
  status: "available" | "redeemed" | "expired";
  redeemed_by_member_id?: string;
  redeemed_by_name?: string;
  redeemed_by_email?: string;
  redeemed_at?: string;
}

export interface MaskedVoucherRedemption {
  id: string; // Obfuscated identifier e.g. "red-1", "red-2"
  registered_at: string;
  masked_name: string;
  masked_email: string;
  masked_phone?: string;
  ticket_name?: string;
  ticket_type?: string;
  status: RegistrationStatus;
  discount_amount?: number;
}

export interface PublicPartnerVoucherReport {
  partner_name?: string;
  event_id: string;
  event_title: string;
  event_start_date?: string | null;
  event_end_date?: string | null;
  event_banner_url?: string;
  voucher_display_code: string; // Full code or masked code based on partner_show_voucher_code
  is_code_masked: boolean;
  discount_display: string;
  discount_type: VoucherDiscountType;
  discount_value: number;
  applies_to: VoucherAppliesTo;
  status: VoucherStatus;
  usage_limit: number | null;
  times_used: number;
  percent_used: number;
  total_discount_given: number;
  redemptions: MaskedVoucherRedemption[];
}

export type EmailTemplateKey =
  | "interest"
  | "accepted"
  | "rejected_hybrid"
  | "rejected_non_hybrid"
  | "rejected_virtual"
  | "rejected_waitlisted"
  | "rejected_paid_waitlisted"
  | "cancelled"
  | "cancelled_attendee"
  | "waitlisted"
  | "paid_waitlisted"
  | "speaker_invitation"
  | "event_proposal"
  | "partner_confirmation"
  | "speaker_thank_you"
  | "cfp_received"
  | "cfp_accepted"
  | "cfp_rejected"
  | "cfp_waitlisted"
  | "volunteer_received"
  | "volunteer_approved"
  | "volunteer_rejected"
  | "volunteer_appreciation";

// --- Attendance, Speaker & Volunteer Certificates ---
export type CertificateEngine = "google_slides" | "google_drawing";
export type CertificateType = "attendance" | "speaker" | "volunteer";
export type CertificateVerificationBadgePosition = "bottom-right" | "bottom-left" | "top-right" | "top-left";

/** Text/QR stamped onto a cached Google Drawing PDF background. Coordinates are 0..1 fractions of page size (origin top-left). */
export interface CertificateOverlayField {
  key: string; // placeholder key, e.g. "recipient_name", "certificate_id", "qr_code", or "verification_badge"
  x: number;
  y: number;
  width: number;
  font_size: number; // points
  align: "left" | "center" | "right";
  bold?: boolean;
  color?: string; // #rrggbb
}

export interface EventCertificateTemplateConfig {
  enabled: boolean;
  engine: CertificateEngine;
  template_url?: string | null;
  template_file_id?: string | null;
  temp_folder_id?: string | null;
  overlay_fields?: CertificateOverlayField[];
  background_pdf_url?: string | null; // cached Drawing PDF in R2
  background_pdf_key?: string | null;
  background_synced_at?: string | null;
  show_verification_badge?: boolean;
  verification_badge_position?: CertificateVerificationBadgePosition;
  signer_name?: string | null;
  signer_title?: string | null;
}

export interface EventCertificateConfig {
  attendance?: EventCertificateTemplateConfig & {
    release_mode?: "auto_on_event_end" | "manual_release";
    release_at_millis?: number | null; // auto = event end_date
    released_at?: string | null; // organizer "Release Now"
    released_by_email?: string | null;
    paused?: boolean;
  };
  speaker?: EventCertificateTemplateConfig;
  volunteer?: EventCertificateTemplateConfig;
  updated_at?: string;
}

export interface EventCertificateRecord {
  id: string; // cert_<32hex>
  token: string; // same as id
  certificate_code?: string; // e.g. GDGJKT-2026-A8F3K2
  certificate_type: CertificateType;
  event_id: string;
  event_title: string;
  event_date?: string;
  registration_id?: string | null;
  speaker_confirmation_id?: string | null;
  volunteer_application_id?: string | null;
  member_id?: string | null;
  recipient_name: string;
  recipient_email?: string; // never exposed publicly
  presenter_role?: string | null;
  talk_title?: string | null;
  engine: CertificateEngine;
  pdf_url: string;
  pdf_key: string;
  sha256: string;
  ecert_status?: "signed_p12" | "hash_only";
  status: "active" | "revoked";
  issued_at: string;
  issued_at_millis: number;
  revoked_at?: string | null;
  email_status?: "sent" | "not_sent" | "failed" | "pending";
  email_sent_at?: string | null;
  email_sent_count?: number;
  email_error?: string | null;
  updated_at: string;
}

export interface EventEmailTemplateData {
  headerEmailUrl?: string;
  eventName?: string;
  eventCtaUrl?: string;
  eventChecklistItems?: string[];
  attendeeName?: string;
  attendeeEmail?: string;
  eventDate?: string;
  sessionTime?: string;
  checkinDeadline?: string;
  overrideSessionTime?: string;
  overrideCheckinDeadline?: string;
  venueLocation?: string;
  venueLocationUrl?: string;
  attendeeCode?: string;
  attendeeId?: string;
  proposalUrl?: string;
  deckUrl?: string;
  confirmationUrl?: string;
  brandGuideUrl?: string;
  sponsorTier?: string;
  companyName?: string;
  qrCode?: string;
  cancellationReason?: string;
  talkType?: string;
  talkTitle?: string;
  speakerHandbookUrl?: string;
  presenterRole?: string;
  certificateUrl?: string;
  certificateCode?: string;
  photoAlbumUrl?: string;
  photoAlbumTitle?: string;
  highlightVideoUrl?: string;
  highlightVideoTitle?: string;
}

export interface SpeakerSlideTemplate {
  id: string;
  label: string; // e.g. "GDG Slide Template"
  url: string; // Template URL
  is_default?: boolean;
}

export const SPEAKER_SLIDE_TEMPLATE_PRESETS: Record<string, SpeakerSlideTemplate> = {
  gdg_default: {
    id: "gdg-default",
    label: "GDG24 - PRO - Speaker Presentation Template",
    url: "https://gdgjakarta.org/gdg-slide-template",
    is_default: true,
  },
  devfest26: {
    id: "devfest26",
    label: "DevFest Jakarta 2026 - Speaker Presentation Template",
    url: "https://gdgjakarta.org/devfest26-slide-template",
  },
};

export type SpeakerEcosystemType = "GDG" | "GDE" | "WTM" | "Googler" | "GDGoC / GDSC" | "None above" | string;

export interface GdeExpertiseItem {
  pillar: "Cloud" | "AI" | "Web" | "Mobile";
  technologyArea: string;
  subcategories: string[];
}

export const GDE_EXPERTISE_MAPPING: GdeExpertiseItem[] = [
  // Cloud Pillar
  {
    pillar: "Cloud",
    technologyArea: "Google Cloud",
    subcategories: ["Cloud AI", "Data Cloud", "Modern and Enterprise Infrastructure", "Security and Operations"],
  },
  {
    pillar: "Cloud",
    technologyArea: "Workspace",
    subcategories: [],
  },
  {
    pillar: "Cloud",
    technologyArea: "AppSheet",
    subcategories: [],
  },
  {
    pillar: "Cloud",
    technologyArea: "Firebase",
    subcategories: [],
  },
  {
    pillar: "Cloud",
    technologyArea: "Go",
    subcategories: [],
  },
  // AI Pillar
  {
    pillar: "AI",
    technologyArea: "AI",
    subcategories: ["JAX", "Keras", "TorchTPU", "vLLM", "TPU"],
  },
  // Web Pillar
  {
    pillar: "Web",
    technologyArea: "Web Technologies",
    subcategories: [],
  },
  {
    pillar: "Web",
    technologyArea: "Angular",
    subcategories: [],
  },
  // Mobile Pillar
  {
    pillar: "Mobile",
    technologyArea: "Android",
    subcategories: [],
  },
  {
    pillar: "Mobile",
    technologyArea: "Dart-Flutter",
    subcategories: [],
  },
];
export type SpeakerTalkType =
  | "Keynotes"
  | "Tech Talk"
  | "Product Talk (Non-Tech)"
  | "Workshop"
  | "Panel Discussion (WTM)"
  | string;

export interface EventSpeakerCalendarConfig {
  // 1. Main Event Invite
  invite_main_event?: boolean; // default true
  main_event_notes?: string; // Optional description notes appended to calendar description

  // 2. Agenda Session Slot Invite
  invite_agenda_session?: boolean; // default true
  agenda_session_notes?: string;

  // 3. Dinner / After Party Invite
  invite_dinner?: boolean; // default false
  dinner_title?: string; // e.g. "Speaker & Organizer Appreciation Dinner"
  dinner_start_time?: string; // ISO datetime
  dinner_end_time?: string; // ISO datetime
  dinner_venue_name?: string; // e.g. "Plataran Menteng"
  dinner_venue_address?: string; // Full address
  dinner_maps_url?: string; // Google Maps URL
  dinner_latitude?: number;
  dinner_longitude?: number;
  dinner_notes?: string;
}

export interface SpeakerCustomSwagOption {
  id: string; // e.g. "default_tshirt", "jacket_bomber" or "swag_custom_1"
  label: string; // e.g. "Exclusive Speaker Bomber Jacket"
  description?: string; // e.g. "Unisex Black GDG Jakarta Windbreaker"
  options?: string[]; // e.g. ["S", "M", "L", "XL", "2XL"]
  is_default?: boolean; // If true, cannot be removed (only hidden/disabled or edited)
  hidden?: boolean; // If true, hidden from speaker confirmation form
}

export interface EventSpeakerConfig {
  enabled: boolean;
  share_token: string; // e.g. "spk_..." (24 chars)
  auto_send_invitation: boolean; // default true
  calendar_webhook_url?: string | null;
  calendar_email?: string | null; // Default "info@gdgjakarta.org"
  auto_create_calendar_event?: boolean; // Default true
  calendar_invites?: EventSpeakerCalendarConfig;
  auto_sync_to_bevy?: boolean; // Default false
  handbook_enabled?: boolean; // default true
  handbook_title?: string | null;
  handbook_format?: "markdown" | "html"; // default "markdown"
  handbook_content?: string | null;
  handbook_external_url?: string | null;
  slide_templates?: SpeakerSlideTemplate[];
  max_photo_size_mb?: number; // Configurable max upload size in MB (default 5)
  active_slide_preset?: string;
  custom_slide_template_url?: string;
  require_presentation_slides?: boolean;
  allow_session_co_speakers?: boolean;
  // Swag & merchandise configuration for speaker confirmation form
  show_swag_section?: boolean; // default true
  selected_merchandise_ids?: string[]; // IDs of EventMerchandiseItem to display (if empty or undefined, uses all active apparel/swag or defaults)
  custom_swags?: SpeakerCustomSwagOption[]; // Additional swag not in merchandise catalog
  updated_at?: string;
}

export interface EventSpeakerConfirmation extends AccessibilityFields {
  id: string; // `${event_id}_${sanitizedEmail}`
  event_id: string;
  event_title?: string;
  share_token?: string;
  email?: string;
  display_name?: string; // Name (Displayed on Poster)
  full_name: string; // Full Name (Displayed on Poster)
  job_title: string; // Role / Job Title (Displayed on Poster)
  company_institution: string; // Institution/Company (Displayed on Poster)
  speaker_email: string;
  whatsapp_number?: string;
  contact_channels?: string[]; // e.g. ["Whatsapp", "Telegram", "Email only"]
  talk_description?: string; // Max 300 characters (Displayed on Caption)
  biography?: string; // Max 3000 characters (Displayed on Event Page)
  instagram_username?: string; // Instagram tag
  company_twitter_username?: string; // Company X/Twitter
  can_share_slides?: "Yes" | "No"; // Permission to share slides with participants
  dietary_restrictions_list?: string[]; // ["Vegetarian", "Vegan", "Halal", "Gluten-free", "None", ...]
  additional_inquiry?: string;
  linkedin_url?: string;
  twitter_url?: string;
  portfolio_url?: string;
  linkedin_or_social_url?: string; // legacy fallback
  speaker_profile_url?: string; // Photo / Avatar (Displayed on Poster)
  google_ecosystem_or_technology?: string;
  is_from_google_ecosystem?: "GDG" | "GDE" | "WTM" | "Googler" | "GDGoC / GDSC" | "None above" | string;
  ecosystem_details?: string; // Chapter [GDG/WTM] or Expertise [GDE/Googler] (Displayed on Poster)
  talk_type: SpeakerTalkType;
  talk_title: string;
  session_slot?: string;
  presenter_role?: "speakers" | "mentors" | "facilitators" | "panelists" | "judges" | "moderators" | "hosts";
  presentation_slides_url?: string;
  tshirt_size?: string;
  swag_selections?: Record<string, string>; // e.g. { "merch_123": "XL", "jacket_bomber": "L" }
  dietary_restrictions?: string;
  created_at: string;
  updated_at: string;
  invitation_email_sent?: boolean;
  invitation_email_sent_at?: string;
  invitation_email_error?: string;
  calendar_invite_sent?: boolean;
  calendar_invite_sent_at?: string;
  calendar_invite_error?: string;
  calendar_event_id?: string;
  calendar_event_url?: string;
  bevy_synced?: boolean;
  bevy_person_id?: number | null;
  bevy_synced_at?: string;
}

export interface EventEmailTemplates {
  interest?: string;
  accepted?: string;
  rejected_hybrid?: string;
  rejected_non_hybrid?: string;
  rejected_virtual?: string;
  rejected_waitlisted?: string;
  rejected_paid_waitlisted?: string;
  direct_ticket?: string;
  cancelled?: string;
  cancelled_attendee?: string;
  waitlisted?: string;
  paid_waitlisted?: string;
  speaker_invitation?: string;
  event_proposal?: string;
  partner_confirmation?: string;

  // Custom subject lines
  interest_subject?: string;
  accepted_subject?: string;
  rejected_hybrid_subject?: string;
  rejected_non_hybrid_subject?: string;
  rejected_virtual_subject?: string;
  rejected_waitlisted_subject?: string;
  rejected_paid_waitlisted_subject?: string;
  cancelled_subject?: string;
  cancelled_attendee_subject?: string;
  waitlisted_subject?: string;
  paid_waitlisted_subject?: string;
  speaker_invitation_subject?: string;
  event_proposal_subject?: string;
  partner_confirmation_subject?: string;
  speaker_thank_you?: string;
  speaker_thank_you_subject?: string;
  cfp_received?: string;
  cfp_received_subject?: string;
  cfp_accepted?: string;
  cfp_accepted_subject?: string;
  cfp_rejected?: string;
  cfp_rejected_subject?: string;
  cfp_waitlisted?: string;
  cfp_waitlisted_subject?: string;
  volunteer_received?: string;
  volunteer_received_subject?: string;
  volunteer_approved?: string;
  volunteer_approved_subject?: string;
  volunteer_rejected?: string;
  volunteer_rejected_subject?: string;
  volunteer_appreciation?: string;
  volunteer_appreciation_subject?: string;

  // Saved event template data configuration (legacy fallback)
  template_data?: EventEmailTemplateData;

  // Per-template configurable data
  templates_data?: Partial<Record<EmailTemplateKey, EventEmailTemplateData>>;
}

export interface FirestoreEvent {
  id: string; // Bevy Event ID or generated ID
  title: string;
  description?: string;
  description_short?: string;
  status: "Draft" | "Published" | "Completed" | "Canceled";
  start_date: string;
  end_date: string;
  picture_url?: string;
  banner_url?: string;
  picture?: {
    url?: string;
    thumbnail_url?: string;
  };
  banner?: {
    url?: string;
    thumbnail_url?: string;
  };
  cropped_picture_url?: string;
  cropped_banner_url?: string;
  event_type_title?: string;
  audience_type?: "IN_PERSON" | "VIRTUAL" | "HYBRID" | string;
  is_virtual?: boolean;
  venue?: {
    name?: string;
    address?: string;
    city?: string;
    state?: string;
    zip_code?: string;
    country?: string;
    latitude?: number;
    longitude?: number;
    url?: string;
    google_maps_url?: string;
    venue_map_url?: string;
  };
  total_capacity?: number;
  virtual_event_type?: string | null;
  attendee_virtual_venue_link?: string | null;
  join_virtual_event_url?: string | null;
  virtual_event_instructions?: string | null;
  automatically_record_event?: boolean;
  moderated_qa_enabled?: boolean;
  chat_disabled?: boolean;
  is_many_to_many_virtual_event?: boolean;
  visible_on_parent_chapter_only?: boolean;
  sharing_disabled?: boolean;
  allow_automated_emails_when_hidden?: boolean;
  google_maps_url?: string;
  venue_map_url?: string;
  url?: string;
  static_url?: string;
  tags?: string[];
  custom_tickets_url?: string;
  is_hidden?: boolean;
  is_test?: boolean;

  // Dashboard & Registration Extensions
  requires_approval: boolean;
  curation_mode?: boolean;
  allow_waitlist?: boolean;
  max_attendees?: number | null;
  total_registrations: number;
  total_approved: number;
  total_checked_in: number;
  total_waitlisted?: number;
  custom_questions?: CustomQuestion[];
  agenda?: BevyAgenda;
  speakers?: BevySpeaker[];
  mentors?: BevySpeaker[];
  facilitators?: BevySpeaker[];
  panelists?: BevySpeaker[];
  judges?: BevySpeaker[];
  moderators?: BevySpeaker[];
  hosts?: BevySpeaker[];
  sessions?: EventSession[];
  default_session_name?: string;
  default_session_time?: string;
  default_session_checkin_deadline?: string;
  default_session_location?: string;
  default_session_location_url?: string;
  tickets?: EventTicketTier[];
  max_tickets_per_person?: number | null; // Limit tickets per person (default 1)
  merchandise?: EventMerchandiseItem[];
  max_merchandise_per_person?: number | null; // Limit merchandise items per person (null = unlimited)
  vouchers?: EventVoucher[];
  bundles?: EventBundlePackage[];
  referral_discount_type?: "percentage" | "fixed"; // Referral discount type: "percentage" or "fixed"
  referral_discount_percentage?: number | null; // Custom referral ticket discount override for this event in %
  referral_discount_amount?: number | null; // Custom referral ticket discount override for this event in IDR
  referral_enabled?: boolean; // Enable or disable referral discount for this event (default true)
  webhook_url?: string | null;
  payment_environment?: "production" | "sandbox";
  merchandise_refund_delivery_enabled?: boolean; // When true, shows merchandise refund & delivery policy notice on registration
  merchandise_delivery_payment_environment?: "production" | "sandbox";
  merchandise_delivery_fee?: number;
  merchandise_delivery_lead_time_weeks?: number; // Production & QC duration in weeks (default: 3)
  merchandise_delivery_shipping_time_weeks?: number; // Courier delivery duration in weeks (default: 1)
  merchandise_delivery_notes?: string | null; // Optional organizer custom delivery notice
  payment_webhook_url?: string | null;
  headerEmailUrl?: string | null;
  header_email_url?: string | null;
  paymentDeadlinesInMinutes?: number | null;
  paymentDeadlineMinutes?: number | null;
  payment_deadline_minutes?: number | null;
  payment_email_template?: "Commitment Fee" | "Ticketing" | string | null;
  paymentEmailTemplate?: "Commitment Fee" | "Ticketing" | string | null;

  // Payment Gateway Fee Configuration (DOKU QRIS)
  payment_fee_enabled?: boolean;
  payment_fee_bearer?: PaymentFeeBearer;
  payment_fee_type?: PaymentFeeType;
  payment_fee_fixed_amount?: number;
  payment_fee_percentage?: number;
  payment_fee_threshold?: number;
  payment_fee_tier_below_amount?: number;
  payment_fee_tier_above_percent?: number;
  payment_fee_label?: string;

  // Member Payment Status Check Threshold (Limits self-service payment check calls on My Events)
  member_payment_check_limit?: number | null; // Default: 3

  registration_status?: "Draft" | "Published" | "Closed";
  registration_start_date?: string | null;
  registration_end_date?: string | null;
  /** HMAC-SHA256 hash of the secret late-registration invite token. Plaintext lives only in `event_registration_private/{eventId}`. */
  registration_late_invite_token_hash?: string | null;

  // Refund Management Settings
  refund_enabled?: boolean;
  refund_include_fee?: boolean; // When true, deposit refund includes payment gateway fee. Default is false (only deposit ticket nominal).
  refund_cutoff_days_before?: number; // e.g. 1 (cutoff 1 day before event)
  refund_cutoff_date?: string | null;
  refund_policy_notes?: string | null;

  // Post-Event Recap & Media Extensions
  video_url?: string;
  highlight_video_url?: string;
  highlight_video_title?: string;
  photo_album_url?: string;
  photo_album_title?: string;
  recap_description?: string;
  presentation_slides?: EventPresentationSlide[];

  // Automated Google Drive Event Workspace
  drive_workspace?: EventDriveWorkspace;

  // Email Automation Templates (n8n workflows)
  email_templates?: EventEmailTemplates;

  // Speaker Confirmation & Handbook Configuration
  speaker_config?: EventSpeakerConfig;

  // Call for Speakers (CFP) Configuration
  cfp_config?: EventCfpConfig;

  // Call for Volunteers Configuration
  volunteer_config?: EventVolunteerConfig;

  // Sponsor Confirmation & Pitch Configuration
  sponsor_config?: import("@/types/sponsor").EventSponsorConfig;

  // Event Thermal Printer & Label Template Configuration
  printer_config?: Partial<import("@/lib/printers/types").PrinterConfig>;

  // Attendance & Speaker Certificate Configuration
  certificate_config?: EventCertificateConfig;

  // Ticket Transfer Configuration
  ticket_transfer_enabled?: boolean;
  ticket_transfer_requires_approval?: boolean;
  ticket_transfer_deadline?: string | null;
  ticket_transfer_terms?: string | null;

  // Short.io Generated Links
  short_url?: string;
  live_short_url?: string;
  live_short_path?: string;
  bevy_short_url?: string;
  bevy_short_path?: string;

  // Metadata
  synced_from_bevy_at?: string;
  created_at: string;
  updated_at: string;
}

export interface FirestoreMember {
  id: string; // Bevy User ID or Firebase UID
  uid?: string;
  bevy_user_id?: string | number | null;
  bevy_member_id?: string | number | null;
  name: string; // Full name (first_name + last_name)
  first_name?: string | null;
  last_name?: string | null;
  email: string;
  company?: string | null; // e.g. "PT. Lumio Inovasi Technology"
  title?: string | null; // Job Title, e.g. "Software Engineer"
  role: string; // Chapter role: "Organizer" | "Core Team" | "Check-in Staff" | "Member"
  chapter_role?: string | null;
  team?: "Core Team" | "Community";
  status: "Active" | "Inactive";
  joined_date: string;
  raw_created_date?: string; // Exact ISO timestamp from Bevy (created_date)
  events_registered_count?: number;

  // Custom Dashboard Extensions (not in Bevy CSV)
  avatar_url?: string | null;
  profile_url?: string | null;
  is_email_verified?: boolean;
  company_or_institution?: string;
  phone?: string;
  linkedin_url?: string;
  github_url?: string;
  instagram_url?: string;
  x_url?: string;
  threads_url?: string;
  website_url?: string;
  events_attended_count?: number; // Tracked through on-site scanner/check-ins
  last_active?: string | null;
  notes?: string;

  // Referral Program Extensions
  referral_code?: string;
  referral_points?: number;
  referrals_count?: number;
  has_used_referral?: boolean;
  referred_by_code?: string;

  // Sync Metadata
  synced_from_bevy_at?: string;
  updated_at: string;
}

export interface SelectedMerchandiseOrder {
  id: string;
  name: string;
  quantity: number;
  price: number;
  selected_variations?: Record<string, string>;
  // Optional compatibility fields for legacy or alternate merchandise payload structures
  merchandise_id?: string;
  merchandise_title?: string;
  selected_size?: string;
  selected_variant?: string;
}

export type MerchandiseDeliveryStatus = "pending_payment" | "pending_review" | "approved" | "rejected" | "delivered";

export type CourierType =
  | "jne"
  | "jnt"
  | "sicepat"
  | "paxel"
  | "gojek"
  | "grab"
  | "anteraja"
  | "pos"
  | "lion_parcel"
  | "other";

export interface MerchandiseDeliveryRequest {
  id: string; // e.g. `deliv_${registrationId}`
  status: MerchandiseDeliveryStatus;
  recipient_name: string;
  recipient_phone: string;
  shipping_address: string;
  city: string;
  postal_code: string;
  notes?: string;
  requested_at: string;

  // Distribution & commitment cutting fee (Rp 50.000)
  fee_amount: number; // 50000
  payment_status: "unpaid" | "pending" | "paid" | "failed";
  payment_environment?: "production" | "sandbox";
  payment_url?: string;
  payment_invoice_number?: string;
  payment_request_id?: string;
  paid_at?: string;

  // Delivery location & map pinpoint
  maps_url?: string;
  latitude?: number;
  longitude?: number;

  // Courier fulfillment details (submitted by Organizer on approval)
  courier_type?: CourierType | string;
  tracking_number?: string; // Delivery ID / Resi
  tracking_url?: string; // Package tracking URL
  delivery_proof_url?: string; // Package dispatch photo or receipt URL
  dispatched_at?: string; // When package was dispatched / shipped
  delivered_at?: string; // When package was delivered

  // Review / rejection info
  rejection_reason?: string;
  reviewed_by_id?: string;
  reviewed_by_name?: string;
  reviewed_at?: string;
  items?: SelectedMerchandiseOrder[]; // Requested items and variants for delivery
  updated_at: string;
}

export type RefundType = "ticket_deposit" | "merchandise";

export type RefundStatus = "waiting_for_approval" | "refund_completed" | "rejected";

export interface RefundRequest {
  id: string; // e.g. `ref_${registrationId}_${Date.now()}`
  status: RefundStatus;
  refund_type?: RefundType; // Defaults to "ticket_deposit"
  merchandise_items?: SelectedMerchandiseOrder[]; // Snapshot of merchandise items being refunded

  // Attendee Submission
  bank_name: string; // e.g. "BCA", "Bank Mandiri"
  bank_account_name: string; // Account holder name
  bank_account_number: string;
  cancellation_reason: string;
  proof_media_url?: string;
  proof_media_name?: string;
  requested_at: string;
  resubmitted_at?: string;
  refund_amount: number;

  // Organizer Completion details (on approval)
  completion_proof_url?: string; // Receipt / Transfer proof screenshot or PDF
  completion_notes?: string;
  completed_at?: string;
  completed_by_id?: string;
  completed_by_name?: string;
  completed_by_email?: string;

  // Organizer Rejection details
  rejection_reason?: string;
  rejected_at?: string;
  rejected_by_id?: string;
  rejected_by_name?: string;
  rejected_by_email?: string;

  updated_at: string;
}

export type RegistrationAuditActionStatus =
  | RegistrationStatus
  | "merchandise_collected"
  | "merchandise_uncollected"
  | "commitment_fee_collected"
  | "commitment_fee_uncollected";

export interface RegistrationStatusLog {
  id: string;
  status: RegistrationAuditActionStatus;
  previous_status?: RegistrationAuditActionStatus;
  changed_at: string;
  changed_by_id: string;
  changed_by_name: string;
  changed_by_email?: string;
  notes?: string;
}

export interface AuditLogEntry {
  id?: string;
  action:
    | "registration_status_change"
    | "merchandise_collection_change"
    | "commitment_fee_collection_change"
    | "event_update"
    | "member_update"
    | "voucher_reset";
  entity_type: "registration" | "event" | "member" | "voucher";
  entity_id: string;
  event_id?: string;
  event_title?: string;
  member_id?: string;
  member_name?: string;
  member_email?: string;
  actor_id: string;
  actor_name: string;
  actor_email?: string;
  previous_value?: unknown;
  new_value?: unknown;
  notes?: string;
  timestamp: string;
}

export interface FirestoreRegistration extends AccessibilityFields {
  id: string; // `${event_id}_${member_id}`
  event_id: string;
  event_title: string;
  event_picture_url?: string;
  event_banner_url?: string;
  member_id: string;
  member_name: string;
  member_email: string;
  member_phone?: string;
  member_avatar?: string;
  member_role?: string;
  status: RegistrationStatus;
  answers?: Record<string, unknown>;
  session_id?: string | null;
  session_title?: string | null;
  breakout_session_ids?: string[];
  session_check_ins?: Record<string, SessionCheckInRecord>;
  notes?: string;
  ticket_tier?: string;
  ticket_id?: string | null;
  ticket_name?: string | null;
  ticket_type?: TicketType;
  ticket_price?: number;
  selected_merchandise?: SelectedMerchandiseOrder[];
  bundle_id?: string | null;
  bundle_name?: string | null;
  bundle_price?: number | null;
  registered_at: string;
  registered_at_millis?: number;
  reviewed_at?: string;
  reviewed_by_id?: string;
  reviewed_by_name?: string;
  reviewed_by_email?: string;
  status_logs?: RegistrationStatusLog[];
  /** True when the registrant submitted via the secret late-registration invite link while the window was closed. */
  late_invite_used?: boolean | null;
  checked_in_at?: string;
  is_checked_in?: boolean;
  bevy_attendee_id?: number | null;
  checkin_date?: string | null;
  attendee_code?: string | null;
  feedback_submitted?: boolean;
  feedback_submitted_at?: string | null;
  feedback_claim_code?: string | null;
  is_merchandise_collected?: boolean;
  is_merchandise_refunded?: boolean;
  merchandise_collected_at?: string | null;
  merchandise_collected_by_id?: string | null;
  merchandise_collected_by_name?: string | null;
  merchandise_collected_by_email?: string | null;
  is_commitment_fee_collected?: boolean;
  commitment_fee_collected_at?: string | null;
  commitment_fee_collected_by_id?: string | null;
  commitment_fee_collected_by_name?: string | null;
  commitment_fee_collected_by_email?: string | null;

  // Payment tracking (DOKU Checkout API)
  payment_status?: "unpaid" | "pending" | "paid" | "expired" | "failed" | "canceled" | "cancelled" | "refunded";
  payment_channel?: string;
  payment_url?: string;
  payment_invoice_number?: string;
  payment_request_id?: string;
  payment_amount?: number;
  paid_at?: string;
  payment_expired_datetime?: string;
  payment_fee_amount?: number;
  payment_fee_bearer?: PaymentFeeBearer;
  payment_fee_voluntary_covered?: boolean;
  payment_subtotal_amount?: number;
  payment_environment?: "production" | "sandbox";
  payment_email_status?: "sent" | "not_sent" | "failed" | "pending";
  payment_email_sent_at?: string;
  payment_email_recipient?: string;

  // Member Payment Check Quota Tracking
  payment_check_count?: number; // Total number of times payment status has been checked
  last_payment_checked_at?: string; // ISO date of last payment check

  // Voucher tracking
  voucher_id?: string;
  voucher_code?: string;
  voucher_discount_amount?: number;
  voucher_discount_type?: VoucherDiscountType;
  voucher_discount_value?: number;
  voucher_applies_to?: VoucherAppliesTo;

  // Bundle issued vouchers for friends
  bundle_vouchers?: BundleIssuedVoucher[];

  // Referral tracking
  referral_code?: string;
  referrer_member_id?: string;
  referrer_name?: string;
  referral_discount_type?: "percentage" | "fixed";
  referral_discount_percent?: number;
  referral_discount_amount?: number;

  // Merchandise delivery request (No-show uncollected merchandise claim)
  delivery_request?: MerchandiseDeliveryRequest;

  // Refund request (Paid waitlisted attendee refund claim)
  refund_request?: RefundRequest;
  // Past refund requests archived when the member re-registers after a canceled/refunded registration
  refund_history?: RefundRequest[];

  // Google Drive Venue Ticket mapping & distribution
  venue_ticket_file_id?: string | null;
  venue_ticket_file_name?: string | null;
  venue_ticket_url?: string | null;
  venue_ticket_sequence?: number | null;
  venue_ticket_assigned_at?: string | null;
  venue_ticket_shared_at?: string | null;
  venue_ticket_sent_at?: string | null;

  // Ticket Transfer Tracking
  active_transfer_id?: string | null;
  transferred_out_transfer_id?: string | null;
  transferred_to_member_id?: string | null;
  transferred_to_member_name?: string | null;
  transferred_to_member_email?: string | null;
  transferred_at?: string | null;
  transferred_from_registration_id?: string | null;
  transferred_from_transfer_id?: string | null;
  transferred_from_member_name?: string | null;
  transferred_from_member_email?: string | null;

  updated_at?: string;
}

export type TicketTransferStatus =
  | "awaiting_receiver"
  | "pending_approval"
  | "completed"
  | "rejected"
  | "cancelled"
  | "expired";

export interface TicketTransferRecord {
  id: string;
  document_number: string;
  event_id: string;
  event_title: string;
  event_date?: string;
  event_location?: string;
  source_registration_id: string;
  target_registration_id?: string;
  ticket_id?: string;
  ticket_name?: string;
  ticket_tier?: string;
  ticket_type?: TicketType;
  ticket_price?: number;
  giver_member_id: string;
  giver_name: string;
  giver_email: string;
  giver_signature_r2_key: string;
  giver_signature_mode: "draw" | "type";
  giver_signed_at: string;
  giver_consent_accepted: boolean;
  reason?: string;
  intended_receiver_name: string;
  intended_receiver_email: string;
  receiver_member_id?: string;
  receiver_name?: string;
  receiver_email?: string;
  receiver_phone?: string;
  receiver_signature_r2_key?: string;
  receiver_signature_mode?: "draw" | "type";
  receiver_signed_at?: string;
  receiver_consent_accepted?: boolean;
  terms_snapshot: string;
  requires_approval: boolean;
  status: TicketTransferStatus;
  approved_by_id?: string;
  approved_by_name?: string;
  approved_at?: string;
  rejected_by_id?: string;
  rejected_by_name?: string;
  rejected_at?: string;
  rejection_reason?: string;
  cancelled_at?: string;
  cancellation_reason?: string;
  expires_at: string;
  completed_at?: string;
  pdf_r2_key?: string;
  pdf_url?: string;
  pdf_sha256?: string;
  ecert_status?: "signed" | "hash_only";
  ecert_subject_cn?: string;
  ecert_serial?: string;
  created_at: string;
  updated_at: string;
}

export type ReferralEnabledCondition = "all" | "paid_events_only" | "paid_tickets_only";

export interface ReferralProgramSettings {
  default_discount_type?: "percentage" | "fixed"; // Master default discount type ("percentage" | "fixed")
  default_discount_percentage: number; // e.g. 10 (10% discount on tickets)
  default_discount_amount?: number; // e.g. 25000 (Rp 25.000 discount on tickets)
  points_per_referral: number; // e.g. 10 points awarded per referral
  is_active: boolean; // Master referral program toggle
  enabled_condition?: ReferralEnabledCondition; // Condition when referral codes are enabled ("all" | "paid_events_only" | "paid_tickets_only")
  merch_prize_description?: string; // "Exclusive GDG Jakarta merchandise"
  excluded_member_ids?: string[]; // IDs of members excluded from leaderboard
  excluded_event_ids?: string[]; // IDs of events excluded from the referral program
  auto_exclude_roles?: Array<"googler" | "organizer" | "team_member" | string>; // Selected roles to automatically exclude from leaderboard
  auto_exclude_organizers?: boolean; // When true, members with roles Organizer/Core Team are excluded (legacy compatibility)
  blocked_redemption_roles?: Array<"googler" | "organizer" | "team_member" | string>; // Selected roles whose referral codes cannot be redeemed by attendees
  updated_at: string;
  updated_by_name?: string;
}

export interface ReferralRedemption {
  id: string; // `${referee_id}_${registration_id}`
  referrer_id: string;
  referrer_name: string;
  referrer_email: string;
  referrer_code: string;
  referee_id: string;
  referee_name: string;
  referee_email: string;
  event_id: string;
  event_title: string;
  ticket_id?: string | null;
  ticket_name?: string | null;
  ticket_type?: TicketType;
  ticket_price?: number;
  discount_type?: "percentage" | "fixed";
  discount_percentage: number;
  discount_amount: number;
  points_awarded: number;
  created_at: string;
}

export interface ReferralLeaderboardEntry {
  rank: number;
  member_id: string;
  name: string;
  email: string;
  role?: string;
  avatar_url?: string | null;
  referral_code: string;
  referral_points: number;
  referrals_count: number;
  is_prize_winner: boolean;
  joined_date: string;
  last_active?: string | null;
  is_excluded?: boolean;
}

export interface ExcludedReferralMember {
  member_id: string;
  name: string;
  email: string;
  role: string;
  avatar_url?: string | null;
  referral_code: string;
  referral_points: number;
  referrals_count: number;
  joined_date: string;
  reason?: "manual" | "role_auto";
  excluded_role?: "googler" | "organizer" | "team_member" | string;
}

export interface ReferralOwnerInfo {
  id: string;
  name: string;
  email: string;
  role?: string;
  avatar_url?: string | null;
  referral_code?: string;
}

export interface FirestoreSyncMetadata {
  id: "bevy";
  last_synced_events_at?: string;
  last_synced_members_at?: string;
  total_events_synced?: number;
  total_members_synced?: number;
  status: "idle" | "syncing" | "success" | "error";
  error_message?: string;
  synced_by?: string;
}

export interface MerchandiseOrderItem {
  merchandise_id: string;
  name: string;
  price: number;
  quantity: number;
  selected_variations?: Record<string, string>;
  image_url?: string;
  bundle_id?: string;
  bundle_name?: string;
}

export interface MerchandiseOrderCustomer {
  name: string;
  email: string;
  phone: string;
  registration_id?: string | null;
  attendee_code?: string | null;
  bevy_attendee_id?: number | null;
  is_imported_attendee: boolean;
}

export type MerchandiseOrderPaymentStatus = "waiting_for_payment" | "paid" | "failed" | "expired" | "cancelled";
export type MerchandiseOrderCollectionStatus = "collected" | "uncollected";

export interface MerchandiseOrderStatusLog {
  id: string;
  action: string;
  timestamp: string;
  actor_id: string;
  actor_name: string;
  notes?: string;
}

export interface EventMerchandiseOrder {
  id: string;
  order_number: string;
  event_id: string;
  event_title: string;
  order_type: "on_the_spot";
  sale_type: "item" | "bundle";
  bundle_id?: string | null;
  bundle_name?: string | null;
  customer: MerchandiseOrderCustomer;
  items: MerchandiseOrderItem[];
  subtotal: number;
  fee_amount: number;
  fee_label?: string;
  total_amount: number;
  payment_method: "qris" | "cash_manual";
  payment_status: MerchandiseOrderPaymentStatus;
  collection_status: MerchandiseOrderCollectionStatus;
  collected_at?: string | null;
  collected_by_id?: string | null;
  collected_by_name?: string | null;
  payment_url?: string | null;
  payment_invoice_number?: string | null;
  payment_channel?: string | null;
  paid_at?: string | null;
  payment_email_status?: "sent" | "not_sent" | "failed" | "pending";
  payment_email_sent_at?: string | null;
  payment_email_recipient?: string | null;
  status_logs: MerchandiseOrderStatusLog[];
  created_at: string;
  updated_at: string;
  created_by_id: string;
  created_by_name: string;
  notes?: string | null;
}

export interface PaymentTransactionItem {
  id?: string;
  name: string;
  quantity: number;
  price: number;
  type?: string;
}

export interface PaymentTransactionRecord {
  id: string; // Document ID: invoiceNumber e.g. "INV-1784377198342"
  invoice_number: string;
  customer_name: string;
  customer_email: string;
  customer_phone?: string | null;
  amount: number;
  issuer?: string | null;
  payment_channel?: string | null;
  payment_status: "paid" | "pending" | "failed" | "expired" | "refunded" | string;
  email_status: "sent" | "not_sent" | "failed" | "pending";
  email_recipient?: string | null;
  email_sent_at?: string | null;
  transaction_date: string;
  source_type?: "registration" | "merchandise_order" | "direct_webhook";
  event_id?: string | null;
  event_title?: string | null;
  registration_id?: string | null;
  order_id?: string | null;
  items?: PaymentTransactionItem[];
  terminal_id?: string | null;
  approval_code?: string | null;
  raw_payload?: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export type FeedbackAudience = "attendee" | "speaker";

export type FeedbackTemplateId = "standard_meetup" | "devfest_multitrack" | "speaker_standard";

export type FeedbackEmailTimingPreset = "0h" | "1h" | "2h" | "24h" | "custom";

export type FeedbackEmailRecipientFilter = "checked_in" | "all_registered" | "confirmed_speakers";

export type FeedbackEmailDispatchStatus = "unscheduled" | "scheduled" | "sending" | "sent" | "failed";

export interface FeedbackEmailScheduleConfig {
  enabled: boolean;
  timing_preset: FeedbackEmailTimingPreset;
  scheduled_at?: string | null;
  recipient_filter: FeedbackEmailRecipientFilter;
  subject: string;
  intro_message: string;
  status: FeedbackEmailDispatchStatus;
  sent_at?: string | null;
  sent_count?: number;
  last_error?: string | null;
}

export interface FeedbackFormSectionConfig {
  id: string;
  title: string;
  description?: string;
}

export interface FeedbackAiInsights {
  generated_at: string;
  response_count_at_generation: number;
  summary: string;
  strengths: string[];
  improvements: string[];
  next_event_actions: string[];
  speaker_highlights?: string[];
  accessibility_takeaway?: string;
  model?: string;
}

export interface EventFeedbackAudienceConfig {
  enabled: boolean;
  template_id: FeedbackTemplateId;
  title: string;
  description?: string;
  thank_you_message?: string;
  sections?: FeedbackFormSectionConfig[];
  questions: CustomQuestion[];
  short_url?: string | null;
  short_path?: string | null;
  email_schedule: FeedbackEmailScheduleConfig;
}

export interface EventFeedbackConfig {
  id: string;
  event_id: string;
  event_title?: string;
  event_end_date?: string | null;
  attendee: EventFeedbackAudienceConfig;
  speaker: EventFeedbackAudienceConfig;
  ai_insights?: Partial<Record<FeedbackAudience, FeedbackAiInsights>>;
  created_at: string;
  updated_at: string;
}

export interface FeedbackResponse extends AccessibilityFields, FeedbackAccessibilityFields {
  id: string;
  event_id: string;
  event_title?: string;
  audience: FeedbackAudience;
  template_id?: FeedbackTemplateId;
  is_anonymous: boolean;
  contact_consent: boolean;
  respondent_name?: string | null;
  respondent_email?: string | null;
  answers: Record<string, string | number | string[] | Record<string, string>>;
  submitted_at: string;
  created_at: string;
}

export type FeedbackClaimStatus = "unclaimed" | "claimed";

export interface FeedbackClaimPass {
  code: string;
  event_id: string;
  audience: FeedbackAudience;
  status: FeedbackClaimStatus;
  registration_id?: string;
  attendee_label?: string;
  created_at: string;
  claimed_at?: string;
  claimed_by_email?: string;
}

export type { MaintenanceConfig } from "@/config/maintenance-config";
