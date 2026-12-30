export interface FaqItem {
  id: string;
  category: string;
  categoryLabel: string;
  question: string;
  answer: string;
  order?: number;
  isActive?: boolean;
}

export interface FaqCategory {
  key: string;
  label: string;
  iconName?: string;
}

export interface FaqNotice {
  enabled: boolean;
  title: string;
  description: string;
  verifiedEmails: string[];
  policyUrl: string;
  policyLinkText: string;
}

export interface FaqHeader {
  badge: string;
  title: string;
  description: string;
}

export interface FaqContact {
  title: string;
  description: string;
  email: string;
  instagram: string;
}

export interface FaqContent {
  header: FaqHeader;
  notice: FaqNotice;
  categories: FaqCategory[];
  items: FaqItem[];
  contact: FaqContact;
  updatedAt?: string;
  updatedBy?: string;
}

// ── Partnership Types ────────────────────────────────────────────────────────

export interface PartnershipStat {
  id: string;
  label: string;
  value: string;
  autoSyncMetric?: "members" | "events" | "team" | "none";
}

export interface PartnershipHeroConfig {
  badge: string;
  title: string;
  description: string;
  contactEmail: string;
  proposalDeckUrl?: string;
  stats: PartnershipStat[];
}

export interface PartnershipWhyUsItem {
  id: string;
  title: string;
  description: string;
  badge: string;
  iconName: string;
  isActive?: boolean;
  actionText?: string;
  actionUrl?: string;
}

export interface PartnershipDevfestHighlight {
  id: string;
  label: string;
  value: string;
}

export interface PartnershipDevfestConfig {
  eventId?: string;
  badge: string;
  title: string;
  description: string;
  highlights: PartnershipDevfestHighlight[];
  tracks: string[];
  visible?: boolean;
}

export type PartnershipFeaturedEventHighlight = PartnershipDevfestHighlight;
export type PartnershipFeaturedEventConfig = PartnershipDevfestConfig;

export interface PartnershipFormat {
  id: string;
  title: string;
  tag: string;
  description: string;
  iconName: string;
  deliverables: string[];
  isActive?: boolean;
}

export interface PartnershipBenefit {
  id: string;
  category: string;
  title: string;
  iconName: string;
  points: string[];
  isActive?: boolean;
}

export interface PartnershipTier {
  id: string;
  name: string;
  badge?: string;
  popular?: boolean;
  description: string;
  slots: string;
  price?: string;
  highlights: string[];
  isActive?: boolean;
}

export interface PartnershipFaq {
  id: string;
  question: string;
  answer: string;
}

export interface PartnershipContactConfig {
  heading: string;
  subheading: string;
  contactEmail: string;
  instagramUrl: string;
  interestOptions: string[];
  contactPerson?: string;
  phoneOrWhatsapp?: string;
}

export interface PartnershipBrandVisibilityGroup {
  id: string;
  iconName: string;
  title: string;
  items: string[];
}

export interface PartnershipBrandVisibilityPhoto {
  id: string;
  label: string;
  imageUrl: string;
  storageKey?: string;
  alt?: string;
}

export interface PartnershipBrandVisibilityConfig {
  visible?: boolean;
  eyebrow: string;
  heading: string;
  headingAccent?: string;
  description: string;
  groups: PartnershipBrandVisibilityGroup[];
  photos: PartnershipBrandVisibilityPhoto[];
}

export interface PartnershipExperienceFormat {
  id: string;
  iconName: string;
  label: string;
  tag: string;
}

export interface PartnershipExperienceConfig {
  visible?: boolean;
  eyebrow: string;
  heading: string;
  description: string;
  formats: PartnershipExperienceFormat[];
  photos: PartnershipBrandVisibilityPhoto[];
}

export interface PartnershipContent {
  hero: PartnershipHeroConfig;
  whyUs: PartnershipWhyUsItem[];
  devfest: PartnershipDevfestConfig;
  formats: PartnershipFormat[];
  benefits: PartnershipBenefit[];
  brandVisibility?: PartnershipBrandVisibilityConfig;
  experience?: PartnershipExperienceConfig;
  tiers: PartnershipTier[];
  faqs: PartnershipFaq[];
  contact: PartnershipContactConfig;
  updatedAt?: string;
  updatedBy?: string;
}

// ── Featured Event Types ───────────────────────────────────────────────────

export interface FeaturedEventContent {
  enabled: boolean;
  eventId?: string; // Optional Bevy/Firestore event ID to link
  badge: string; // e.g. "Featured Gathering", "Flagship Conference"
  title: string; // e.g. "DevFest Jakarta 2026"
  description: string; // Brief event summary
  dateString?: string; // e.g. "Saturday, Nov 14, 2026 • 09:00 WIB"
  location?: string; // e.g. "Auditorium Google Indonesia / Jakarta"
  ctaText: string; // e.g. "RSVP & Get Tickets"
  ctaUrl: string; // Destination URL
  secondaryCtaText?: string; // e.g. "View Event Details"
  secondaryCtaUrl?: string;

  // Video Configuration
  videoSourceType: "url" | "upload";
  videoUrl: string; // External video URL or R2 streaming URL
  videoPosterUrl?: string; // Fallback thumbnail image URL
  videoStorageKey?: string; // R2 key if uploaded (e.g. featured-videos/devfest-teaser.mp4)
  autoplay: boolean; // default: true
  muted: boolean; // default: true (required for browser autoplay)
  loop: boolean; // default: true
  showControls?: boolean; // default: true

  updatedAt?: string;
  updatedBy?: string;
}

// ── Payment Policy Types ───────────────────────────────────────────────────

export interface PaymentPolicySection {
  id: string;
  title: string;
  iconName?: string;
  badge?: string;
  body: string;
  bullets?: string[];
  callout?: {
    type: "info" | "warning" | "destructive" | "success";
    title?: string;
    message: string;
  };
  order?: number;
  isActive?: boolean;
}

export interface PaymentPolicyChannel {
  id: string;
  title: string;
  description: string;
  iconName?: string;
  links: {
    label: string;
    url: string;
    isExternal?: boolean;
  }[];
}

export interface PaymentPolicyContent {
  header: {
    badge: string;
    title: string;
    description: string;
  };
  notice: {
    enabled: boolean;
    title: string;
    description: string;
    verifiedEmails: string[];
  };
  sections: PaymentPolicySection[];
  channels: PaymentPolicyChannel[];
  contact: {
    title: string;
    description: string;
    email: string;
    instagram: string;
  };
  updatedAt?: string;
  updatedBy?: string;
}

// ── Documentation Guideline Types ──────────────────────────────────────────

export type DocumentationPhotoCategory = string;

export interface DocumentationPhotoCategoryOption {
  value: DocumentationPhotoCategory;
  label: string;
}

export interface DocumentationHeader {
  badge: string;
  title: string;
  description: string;
  lastUpdatedNote?: string;
}

export interface DocumentationPreEventTip {
  id: string;
  title: string;
  description: string;
  iconName?: string;
  isActive?: boolean;
}

export interface DocumentationPreEventPlanning {
  title: string;
  subtitle: string;
  summary: string;
  tips: DocumentationPreEventTip[];
}

export interface DocumentationDrivePolicy {
  enabled?: boolean;
  title: string;
  badge: string;
  description: string;
  doItems: string[];
  dontItems: string[];
}

export interface DocumentationBestPhotoCriterion {
  id: string;
  category: DocumentationPhotoCategory;
  title: string;
  description: string;
  requirements: string[];
  minCount?: number;
  iconName?: string;
  isActive?: boolean;
}

export interface DocumentationBestPhotosSpec {
  title: string;
  badge: string;
  description: string;
  targetCount: number;
  targetFolderName: string;
  categories?: DocumentationPhotoCategoryOption[];
  criteria: DocumentationBestPhotoCriterion[];
}

export interface DocumentationExamplePhoto {
  id: string;
  title: string;
  caption: string;
  category: DocumentationPhotoCategory;
  categoryLabel: string;
  imageUrl: string;
  storageKey?: string;
  aspectNote?: string;
  order?: number;
  isActive?: boolean;
}

export interface DocumentationFolderNode {
  id: string;
  name: string;
  note?: string;
  children?: DocumentationFolderNode[];
}

export interface DocumentationFolderStructure {
  title: string;
  description: string;
  rootName: string;
  notes: string[];
  tree: DocumentationFolderNode[];
}

export interface DocumentationContact {
  title: string;
  description: string;
  picName?: string;
  email: string;
  whatsappOrPhone?: string;
  instagram: string;
}

export interface DocumentationGuidelineContent {
  header: DocumentationHeader;
  preEventPlanning: DocumentationPreEventPlanning;
  drivePolicy: DocumentationDrivePolicy;
  bestPhotosSpec: DocumentationBestPhotosSpec;
  examplePhotos: DocumentationExamplePhoto[];
  exampleAlbumUrl: string;
  folderStructure: DocumentationFolderStructure;
  contact: DocumentationContact;
  updatedAt?: string;
  updatedBy?: string;
}

// ── Captured Moments Types ─────────────────────────────────────────────────

export interface CapturedMomentPhoto {
  id: string;
  title: string;
  caption?: string;
  eventName?: string;
  imageUrl: string;
  storageKey?: string;
  order?: number;
}

export interface CapturedMomentsContent {
  enabled: boolean;
  badge: string;
  title: string;
  description: string;
  photos: CapturedMomentPhoto[];
  updatedAt?: string;
  updatedBy?: string;
}

// ── Attendee Companies Types ───────────────────────────────────────────────

export type AttendeeCompanyLogoSource = "figma" | "ai_web" | "upload" | "url";

export interface AttendeeCompanyItem {
  id: string;
  name: string;
  normalizedKey: string;
  attendeeCount: number;
  logoUrl?: string;
  logoSource?: AttendeeCompanyLogoSource;
  storageKey?: string;
  figmaNodeId?: string;
  websiteUrl?: string;
  category?: string;
  visible: boolean;
  order?: number;
}

export interface AttendeeCompaniesContent {
  enabled: boolean;
  badge: string;
  title: string;
  description: string;
  companies: AttendeeCompanyItem[];
  lastSyncedAt?: string;
  lastCuratedAt?: string;
  totalUniqueAttendeesScanned?: number;
  updatedAt?: string;
  updatedBy?: string;
}

// ── Brand Guidelines Types ─────────────────────────────────────────────────

export interface BrandTypographyStyle {
  id: string;
  name: string;
  weight: number;
  description: string;
  isActive?: boolean;
}

export interface BrandLogoVariant {
  id: string;
  name: string;
  layoutType: "primary" | "secondary" | "tertiary" | "custom";
  description: string;
  lightImageUrl: string;
  darkImageUrl: string;
  downloadLabel: string;
  downloadUrl: string;
  lightDownloadUrl?: string;
  darkDownloadUrl?: string;
  isActive?: boolean;
}

export interface BrandLogoDontItem {
  id: string;
  label: string;
  exampleType: "layout" | "low-contrast" | "custom";
  imageUrl?: string;
  isActive?: boolean;
}

export interface BrandColorSwatch {
  id: string;
  name: string;
  hex: string;
  textTone: "light" | "dark";
  usage?: string;
}

export interface BrandColorGroup {
  id: string;
  name: string;
  description: string;
  swatches: BrandColorSwatch[];
}

export interface BrandCoBrandingLockup {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  isActive?: boolean;
}

export interface BrandGuidelinesContent {
  header: {
    badge: string;
    title: string;
    subtitle: string;
    version: string;
    primaryLogoLightUrl: string;
    primaryLogoDarkUrl: string;
  };
  messaging: {
    title: string;
    body: string;
    keyRules: string[];
  };
  typography: {
    title: string;
    fontName: string;
    description: string;
    downloadLabel: string;
    downloadUrl: string;
    stylesTitle: string;
    styles: BrandTypographyStyle[];
    showGlyphMap: boolean;
  };
  logos: {
    title: string;
    intro: string;
    disclaimer: string;
    variants: BrandLogoVariant[];
    dontsTitle: string;
    dontsIntro: string;
    donts: BrandLogoDontItem[];
  };
  colors: {
    title: string;
    intro: string;
    groups: BrandColorGroup[];
  };
  coBranding: {
    title: string;
    intro: string;
    clearspaceTitle: string;
    lockups: BrandCoBrandingLockup[];
  };
  legal: {
    title: string;
    paragraphs: string[];
  };
  contact: {
    heading: string;
    label: string;
    email: string;
    note: string;
  };
  updatedAt?: string;
  updatedBy?: string;
}
