# 7. Brand Messaging & Naming

Canonical naming and messaging rules for everything this project renders or sends: the public site, dashboard UI, email templates, PDFs (certificates, signed documents, e-certificates), partner documents, SEO metadata, and social/outbound copy.

---

## 1. The umbrella program vs. a single chapter

**Google Developer Groups (GDGs)** is the umbrella name for the program. It is **always plural**. Each individual group is **Google Developer Group** followed by a unique identifier (its city).

| Level | Correct | Incorrect |
|---|---|---|
| Program (umbrella) | `Google Developer Groups`, `GDG` | `Google Developer Group` (for the global program) |
| A single chapter | `Google Developer Group [CITY]`, `GDG [CITY]` | `Google Developer Groups [CITY]` |
| This chapter | `Google Developer Group Jakarta`, `Google Developer Group (GDG) Jakarta`, `GDG Jakarta` | `Google Developer Groups Jakarta`, `Google Developers Group Jakarta`, `Google Developer Groups (GDG) Jakarta` |

> The chapter identifier is the city. `Google Developer Group NYC` and `GDG NYC` are the reference examples; for us the identifier is `Jakarta`.

**Rule of thumb:** if the sentence is about the worldwide program (guidelines, brand palette, "chapters host their events on Bevy"), use the plural umbrella name. If it names *our* community, use the singular chapter name or `GDG Jakarta`.

---

## 2. Organizer titles

On social platforms (LinkedIn and similar), organizers refer to themselves as:

- `Google Developer Group Organizer`
- `GDG Organizer`

**Never** use `GDG Lead` or `Google Developer Group Lead`. Legacy Bevy role keys such as `gdg_lead` may still exist in data, but the display label must render as `GDG Organizer` (see `src/components/role-badge.tsx`).

---

## 3. Standard community boilerplate

Google Developer Groups are local communities for developers to connect and learn together. This global community prides itself on being an inclusive environment. Everyone and anyone interested in tech — from beginner to experienced developers — is welcome to join.

GDGs may refer to themselves using the full name "Google Developer Groups" or the abbreviation "GDG" — for example, GDG New York.

---

## 4. Where the canonical strings live

| Surface | File(s) |
|---|---|
| Site title, description, SEO keywords, OG alt | `src/config/app-config.ts` |
| Public landing / events metadata | `src/app/(external)/page.tsx`, `src/app/(external)/events/page.tsx`, `src/app/(external)/events/[eventId]/page.tsx` |
| Chapter badge & account copy | `src/app/(main)/dashboard/account/_components/account-chapter-tab.tsx`, `src/components/maintenance/maintenance-screen.tsx` |
| Email templates (proposal, ticket, speaker) | `src/lib/events/email-templates.ts`, `src/app/(main)/dashboard/email-manager/_components/default-html-template.ts` |
| Partner documents & sponsor emails | `src/server/sponsor-document-actions.ts`, `src/server/partner-signage-actions.ts`, `src/components/sponsor-document-preview.tsx` |
| PDF authority / certificate / X.509 subject | `src/lib/pdf/sign-pdf.ts`, `src/lib/pdf/certificate-overlay.ts` |
| Signing certificate scripts | `scripts/generate-signing-cert.mjs`, `scripts/verify-pdf-signing.ts` |
| Public policy / FAQ / handbook copy | `src/lib/content/defaults.ts`, `src/app/(external)/privacy/page.tsx`, `src/app/(external)/faq/_components/faq-accordion.tsx`, `src/lib/events/speaker-handbook.ts` |

---

## 5. Checklist before shipping copy

1. Chapter name is singular: `Google Developer Group Jakarta` / `Google Developer Group (GDG) Jakarta` / `GDG Jakarta`.
2. Program references stay plural: `Google Developer Groups`, `Google Developer Groups (GDG)`.
3. No `Google Developers Group` (extra "s" on Developer).
4. No `GDG Lead` / `Google Developer Group Lead`.
5. Do not print the acronym twice in a row, e.g. `**GDG Jakarta** (Google Developer Group Jakarta)` — not `(Google Developer Group (GDG) Jakarta)`.

Quick audit command (run from the repo root):

```bash
rg -in "google developers? groups? jakarta|gdg lead|developer group lead" \
  --glob '!node_modules' --glob '!.next' --glob '!.open-next' --glob '!.wrangler' .
```
