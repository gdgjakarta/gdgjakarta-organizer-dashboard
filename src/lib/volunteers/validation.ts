import { z } from "zod";

import type {
  EventVolunteerConfig,
  EventVolunteerPrivateConfig,
  VolunteerApplication,
  VolunteerApplicationStatus,
  VolunteerRoleOption,
  VolunteerRoleQuotaStat,
  VolunteerWindowState,
} from "./types";

// ---------------------------------------------------------------------------
// Zod Validation Schemas (Client + Server Safe)
// ---------------------------------------------------------------------------

export const volunteerRoleOptionSchema = z.object({
  id: z.string().trim().min(1, "Role ID is required").max(64),
  name: z.string().trim().min(1, "Role name is required").max(120),
  description: z.string().trim().max(500).optional().default(""),
  quota: z.number().int().min(1).max(500).nullable().optional(),
});

export const volunteerPublicConfigSchema = z.object({
  enabled: z.boolean().default(false),
  status: z.enum(["draft", "open", "closed"]).default("draft"),
  open_at: z.string().max(60).nullable().optional(),
  close_at: z.string().max(60).nullable().optional(),
  close_at_millis: z.number().int().nullable().optional(),
  headline: z.string().trim().max(200).optional().default(""),
  intro_markdown: z.string().max(5000).optional().default(""),
  guidelines_markdown: z.string().max(10000).optional().default(""),
  perks_markdown: z.string().max(5000).optional().default(""),
  roles: z.array(volunteerRoleOptionSchema).min(1, "At least one volunteer role is required").max(30),
  custom_questions: z.array(z.any()).max(40).default([]),
});

export type VolunteerPublicConfigInput = z.input<typeof volunteerPublicConfigSchema>;

const optionalHttpUrlSchema = z
  .string()
  .trim()
  .max(2000)
  .refine((val) => !val || /^https?:\/\//i.test(val), "Must be a valid http(s) URL")
  .nullable()
  .optional();

export const volunteerPrivateConfigSchema = z.object({
  whatsapp_group_link: z
    .string()
    .trim()
    .max(2000)
    .refine((val) => !val || /^https?:\/\//i.test(val), "WhatsApp group link must be a valid http(s) URL")
    .default(""),
  role_whatsapp_links: z
    .record(
      z.string().trim().min(1).max(64),
      z
        .string()
        .trim()
        .max(2000)
        .refine((val) => !val || /^https?:\/\//i.test(val), "Role WhatsApp link must be a valid http(s) URL"),
    )
    .optional()
    .default({}),
  reply_contact_email: z
    .string()
    .trim()
    .max(200)
    .refine((val) => !val || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), "Reply contact must be a valid email")
    .default(""),
});

export type VolunteerPrivateConfigInput = z.input<typeof volunteerPrivateConfigSchema>;

export const volunteerApplicationSchema = z.object({
  applicant_name: z.string().trim().min(2, "Full name is required").max(150),
  applicant_email: z.string().trim().email("Valid email address is required").max(150),
  whatsapp_number: z
    .string()
    .trim()
    .min(7, "Valid WhatsApp number is required")
    .max(30)
    .refine((val) => /^[+\d][\d\s()-]{5,}$/.test(val), "Enter a valid phone / WhatsApp number"),
  gender: z.enum(["Male", "Female", "Prefer not to say"]),
  domicile: z.string().trim().min(2, "Domicile / city is required").max(120),
  institution: z.string().trim().min(2, "Institution / company / university is required").max(180),
  linkedin_url: optionalHttpUrlSchema,
  other_social_media: z.string().trim().max(300).nullable().optional(),
  primary_role_id: z.string().trim().min(1, "Primary volunteer role is required").max(64),
  secondary_role_id: z.string().trim().max(64).nullable().optional(),
  interest_reason: z.string().trim().min(20, "Please share at least 20 characters on why you are interested").max(4000),
  relevant_experience: z
    .string()
    .trim()
    .min(10, "Please share at least 10 characters on your relevant experience")
    .max(4000),
  why_choose_you: z
    .string()
    .trim()
    .min(20, "Please share at least 20 characters on why we should choose you")
    .max(4000),
  portfolio_or_stories: z.string().trim().max(3000).nullable().optional(),
  questions_or_comments: z.string().trim().max(2000).nullable().optional(),
  custom_answers: z
    .record(z.string(), z.union([z.string(), z.array(z.string())]))
    .optional()
    .default({}),
  confirmation_jobdesc: z
    .boolean()
    .refine((val) => val === true, { message: "You must agree to fulfill the volunteer job description." }),
  confirmation_updates: z
    .boolean()
    .refine((val) => val === true, { message: "You must agree to receive event volunteer updates." }),
});

export type VolunteerApplicationInput = z.input<typeof volunteerApplicationSchema>;

export const volunteerCurationUpdateSchema = z.object({
  status: z
    .enum(["submitted", "shortlisted", "approved", "waitlisted", "rejected", "cancelled", "withdrawn"])
    .optional(),
  assigned_role_id: z.string().trim().max(64).nullable().optional(),
  organizer_notes: z.string().trim().max(5000).nullable().optional(),
  sendEmailNow: z.boolean().optional().default(false),
});

export type VolunteerCurationUpdateInput = z.input<typeof volunteerCurationUpdateSchema>;

// ---------------------------------------------------------------------------
// Pure Domain Helpers (Client + Server Safe, NO node:crypto)
// ---------------------------------------------------------------------------

/**
 * Evaluates whether the volunteer application window is currently open.
 */
export function getVolunteerWindowState(
  config: EventVolunteerConfig | null | undefined,
  now: Date = new Date(),
  hasValidLateInvite = false,
): { open: boolean; state: VolunteerWindowState } {
  if (!config || !config.enabled) {
    return { open: false, state: "disabled" };
  }
  if (config.status === "draft") {
    return { open: false, state: "draft" };
  }

  const nowMs = now.getTime();
  const openMs = config.open_at ? Date.parse(config.open_at) : Number.NaN;
  const closeMs =
    typeof config.close_at_millis === "number"
      ? config.close_at_millis
      : config.close_at
        ? Date.parse(config.close_at)
        : Number.NaN;

  if (config.status === "closed") {
    return hasValidLateInvite ? { open: true, state: "invite_open" } : { open: false, state: "closed" };
  }

  if (!Number.isNaN(openMs) && nowMs < openMs) {
    return hasValidLateInvite ? { open: true, state: "invite_open" } : { open: false, state: "upcoming" };
  }

  if (!Number.isNaN(closeMs) && nowMs > closeMs) {
    return hasValidLateInvite ? { open: true, state: "invite_open" } : { open: false, state: "closed" };
  }

  return { open: true, state: "open" };
}

/**
 * Applicants may edit their application only while it is still under early review
 * (`submitted` or `shortlisted`) and either the window is open or they entered via late invite.
 */
export function canApplicantEditApplication(
  status: VolunteerApplicationStatus,
  windowOpen: boolean,
  lateInviteUsed?: boolean | null,
): boolean {
  if (status !== "submitted" && status !== "shortlisted") {
    return false;
  }
  return windowOpen || Boolean(lateInviteUsed);
}

function stableSortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stableSortValue);
  }
  if (value && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) {
        sorted[key] = stableSortValue(v);
      }
    }
    return sorted;
  }
  return typeof value === "string" ? value.trim() : value;
}

/**
 * Pure JS deterministic 64-bit FNV-1a dual-lane hex hash for application content.
 * Safe in browsers, Cloudflare Workers, and Node without `node:crypto`.
 */
export function computeVolunteerContentHash(
  app: Pick<
    VolunteerApplication,
    | "applicant_name"
    | "whatsapp_number"
    | "gender"
    | "domicile"
    | "institution"
    | "linkedin_url"
    | "other_social_media"
    | "primary_role_id"
    | "secondary_role_id"
    | "interest_reason"
    | "relevant_experience"
    | "why_choose_you"
    | "portfolio_or_stories"
    | "questions_or_comments"
    | "custom_answers"
  >,
): string {
  const canonical = JSON.stringify(
    stableSortValue({
      applicant_name: app.applicant_name || "",
      whatsapp_number: app.whatsapp_number || "",
      gender: app.gender || "",
      domicile: app.domicile || "",
      institution: app.institution || "",
      linkedin_url: app.linkedin_url || "",
      other_social_media: app.other_social_media || "",
      primary_role_id: app.primary_role_id || "",
      secondary_role_id: app.secondary_role_id || "",
      interest_reason: app.interest_reason || "",
      relevant_experience: app.relevant_experience || "",
      why_choose_you: app.why_choose_you || "",
      portfolio_or_stories: app.portfolio_or_stories || "",
      questions_or_comments: app.questions_or_comments || "",
      custom_answers: app.custom_answers || {},
    }),
  );

  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i += 1) {
    const code = canonical.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

/**
 * Resolves the effective volunteer role for an application (assigned role overrides primary choice).
 */
export function resolveVolunteerEffectiveRole(
  app: Pick<VolunteerApplication, "assigned_role_id" | "assigned_role_name" | "primary_role_id" | "primary_role_name">,
  roles?: VolunteerRoleOption[],
): { roleId: string; roleName: string } {
  const roleId = (app.assigned_role_id || app.primary_role_id || "").trim();
  const explicitName = (app.assigned_role_id ? app.assigned_role_name : app.primary_role_name) || "";
  const matched = roles?.find((r) => r.id === roleId);
  return {
    roleId,
    roleName: explicitName.trim() || matched?.name || roleId,
  };
}

/**
 * Resolves the WhatsApp group link for an approved volunteer: checks role-specific override first,
 * falling back to the event-wide default WhatsApp group link.
 */
export function resolveVolunteerWhatsAppLink(
  privateConfig: Pick<EventVolunteerPrivateConfig, "whatsapp_group_link" | "role_whatsapp_links"> | null | undefined,
  roleId?: string | null,
): string {
  if (!privateConfig) return "";
  const cleanRoleId = (roleId || "").trim();
  if (cleanRoleId && privateConfig.role_whatsapp_links) {
    const roleOverride = (privateConfig.role_whatsapp_links[cleanRoleId] || "").trim();
    if (roleOverride) return roleOverride;
  }
  return (privateConfig.whatsapp_group_link || "").trim();
}

/**
 * Computes per-role quota & pipeline counts, excluding `cancelled` and `withdrawn` applications.
 */
export function computeRoleQuotaStats(
  roles: VolunteerRoleOption[],
  applications: VolunteerApplication[],
): VolunteerRoleQuotaStat[] {
  const activeApps = applications.filter((a) => a.status !== "cancelled" && a.status !== "withdrawn");

  return roles.map((role) => {
    const primaryCount = activeApps.filter((a) => a.primary_role_id === role.id).length;
    const secondaryCount = activeApps.filter((a) => a.secondary_role_id === role.id).length;
    const approvedCount = activeApps.filter((a) => {
      if (a.status !== "approved") return false;
      const effective = resolveVolunteerEffectiveRole(a, roles);
      return effective.roleId === role.id;
    }).length;
    const shortlistedCount = activeApps.filter((a) => {
      if (a.status !== "shortlisted") return false;
      const effective = resolveVolunteerEffectiveRole(a, roles);
      return effective.roleId === role.id;
    }).length;
    const submittedCount = activeApps.filter((a) => a.status === "submitted" && a.primary_role_id === role.id).length;
    const waitlistedCount = activeApps.filter((a) => {
      if (a.status !== "waitlisted") return false;
      const effective = resolveVolunteerEffectiveRole(a, roles);
      return effective.roleId === role.id;
    }).length;

    const quota = typeof role.quota === "number" && role.quota > 0 ? role.quota : null;
    const remainingQuota = quota !== null ? Math.max(0, quota - approvedCount) : null;

    return {
      role_id: role.id,
      role_name: role.name,
      quota,
      primary_count: primaryCount,
      secondary_count: secondaryCount,
      approved_count: approvedCount,
      shortlisted_count: shortlistedCount,
      submitted_count: submittedCount,
      waitlisted_count: waitlistedCount,
      remaining_quota: remainingQuota,
    };
  });
}

/**
 * Strips private/secret fields from an `EventVolunteerConfig` before returning it to public callers.
 */
export function sanitizePublicVolunteerConfig(
  config: EventVolunteerConfig | (EventVolunteerConfig & Record<string, unknown>),
): Omit<EventVolunteerConfig, "late_invite_token_hash"> {
  const record = { ...config } as Record<string, unknown>;
  delete record.late_invite_token_hash;
  delete record.late_invite_token;
  delete record.whatsapp_group_link;
  delete record.role_whatsapp_links;
  return record as Omit<EventVolunteerConfig, "late_invite_token_hash">;
}
