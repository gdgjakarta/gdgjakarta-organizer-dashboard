import type { CustomQuestion } from "@/lib/firestore/types";

import type { EventVolunteerConfig, VolunteerRoleOption } from "./types";

export const DEFAULT_VOLUNTEER_ROLES: VolunteerRoleOption[] = [
  {
    id: "check_in_team",
    name: "Check-in Team",
    description: "Manage attendee registration, QR scanning, badge printing, and welcome desk flow.",
    quota: null,
  },
  {
    id: "foh",
    name: "FOH (Front of House)",
    description: "Greet attendees, manage queues, guide foot traffic, and assist with venue navigation.",
    quota: null,
  },
  {
    id: "liaison_officer",
    name: "Liaison Officer (LO)",
    description: "Coordinate directly with speakers, partners, VIP guests, and community leads on-site.",
    quota: null,
  },
  {
    id: "logistic_specialist",
    name: "Logistic Specialist",
    description: "Handle swag distribution, signage, equipment movement, catering, and supply inventory.",
    quota: null,
  },
  {
    id: "mc_moderator",
    name: "MC / Moderator",
    description: "Host stage segments, introduce speakers, facilitate Q&A sessions, and keep energy high.",
    quota: null,
  },
  {
    id: "photographer",
    name: "Photographer (Documentation)",
    description: "Capture candid attendee moments, speaker sessions, group photos, and event highlights.",
    quota: null,
  },
  {
    id: "social_media_live",
    name: "Social Media Live Officer",
    description: "Publish real-time Instagram Stories, reels, and live community updates during the event.",
    quota: null,
  },
  {
    id: "stage_floor_officer",
    name: "Stage and Floor Officer",
    description: "Keep session transitions on schedule, cue speakers, and manage stage readiness.",
    quota: null,
  },
  {
    id: "technical_team",
    name: "Technical Team",
    description: "Support AV setup, microphones, slides, livestreaming, and room connectivity.",
    quota: null,
  },
  {
    id: "workshop_facilitator",
    name: "Workshop Facilitator",
    description: "Assist hands-on codelab/workshop attendees with setup, troubleshooting, and pacing.",
    quota: null,
  },
];

export const DEFAULT_VOLUNTEER_CUSTOM_QUESTIONS: CustomQuestion[] = [
  {
    id: "vq_how_did_you_know",
    label: "How did you know about GDG Jakarta?",
    type: "select",
    options: [
      "Instagram (@gdgjakarta)",
      "LinkedIn",
      "X / Twitter",
      "Discord Google Developers Community: Indonesia",
      "Discord Google Developers Global",
      "Friend or Colleague",
      "Campus / GDGoC",
      "Other Community",
      "Google Search / Website",
    ],
    required: true,
    section: "Community Background",
  },
  {
    id: "vq_other_community_name",
    label: "If you know from other community, please name it",
    type: "text",
    required: false,
    placeholder: "e.g., GDG Cloud Jakarta, Women Techmakers, local tech meetup",
    section: "Community Background",
  },
  {
    id: "vq_gdg_attendance_count",
    label: "How many times have you attended a GDG Jakarta event?",
    type: "select",
    options: ["Never (0 times)", "1 - 2 times", "3 - 5 times", "More than 5 times"],
    required: true,
    section: "Community Background",
  },
  {
    id: "vq_gdg_events_attended",
    label: "If any, what events did you attend?",
    type: "textarea",
    required: false,
    placeholder: "e.g., DevFest Jakarta 2025, Build with AI 2026, Google I/O Extended Jakarta",
    section: "Community Background",
  },
  {
    id: "vq_gdg_volunteer_count",
    label: "How many times have you volunteered at a GDG Jakarta event?",
    type: "select",
    options: ["Never (0 times)", "1 - 2 times", "3 - 5 times", "More than 5 times"],
    required: true,
    section: "Volunteering Experience",
  },
  {
    id: "vq_other_tech_volunteer_count",
    label: "How many times have you volunteered at other Tech Events?",
    type: "select",
    options: ["Never (0 times)", "1 - 2 times", "3 - 5 times", "More than 5 times"],
    required: true,
    section: "Volunteering Experience",
  },
  {
    id: "vq_other_tech_events_roles",
    label: "If any, please mention the event and your roles",
    type: "textarea",
    required: false,
    placeholder: "e.g., DevFest Jakarta 2025 — Check-in Team; TechConf ID — Liaison Officer",
    section: "Volunteering Experience",
  },
  {
    id: "vq_gdgoc_membership",
    label: "If you were part of GDGoC, name GDGoC & period",
    type: "text",
    required: false,
    placeholder: "e.g., GDGoC Universitas Indonesia (2024 - 2025)",
    section: "Volunteering Experience",
  },
  {
    id: "vq_gdgoc_role",
    label: "If you were part of GDGoC, name your role back then at GDGoC",
    type: "text",
    required: false,
    placeholder: "e.g., Lead, Core Team (Event Division), Member",
    section: "Volunteering Experience",
  },
];

export function createDefaultVolunteerConfig(eventTitle?: string): EventVolunteerConfig {
  const titleSuffix = eventTitle ? ` for ${eventTitle}` : "";
  return {
    enabled: false,
    status: "draft",
    open_at: null,
    close_at: null,
    close_at_millis: null,
    headline: `Call for Volunteers${titleSuffix}`,
    intro_markdown:
      "<p>Join the GDG Jakarta (Google Developer Group Jakarta) volunteer crew and help deliver an unforgettable experience for developers across Jakarta.</p>",
    guidelines_markdown:
      "<ul><li>Be available for the full event day and pre-event briefing.</li><li>Collaborate proactively with your assigned team lead and fellow volunteers.</li><li>Uphold the Google Developer Groups Code of Conduct at all times.</li></ul>",
    perks_markdown:
      "<ul><li>Official Volunteer Certificate of Appreciation</li><li>Exclusive event crew t-shirt &amp; meals</li><li>Networking with GDEs, Googlers, speakers, and GDG Jakarta organizers</li></ul>",
    roles: DEFAULT_VOLUNTEER_ROLES.map((role) => ({ ...role })),
    custom_questions: DEFAULT_VOLUNTEER_CUSTOM_QUESTIONS.map((q) => ({
      ...q,
      options: q.options ? [...q.options] : undefined,
    })),
    late_invite_token_hash: null,
    updated_at: new Date().toISOString(),
  };
}
