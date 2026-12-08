---
name: feedback-prepopulate
description: >-
  Prepopulate GDG Jakarta event feedback configs and attendee/speaker responses
  into Firestore from Google Forms response spreadsheets via gsheets and
  Firestore REST API (gcloud). Use for "/feedback-prepopulate", "prepopulate
  feedback", "import feedback sheet", or "seed event feedback".
---

# Feedback Prepopulate Skill

Imports historical or external Google Forms feedback spreadsheets into Firestore (`event_feedback_configs/{eventId}` and `event_feedback_responses/{docId}`) without polluting the repository working tree.

## Mandatory Invariants

1. **Zero-PII Anonymity (`firestore.rules`)**: Legacy Google Forms do not have the dashboard's organizer-contact consent checkbox. Always import rows with:
   - `is_anonymous: true`
   - `contact_consent: false`
   - **Omit** `respondent_name` and `respondent_email` keys completely (never write `null` or `""` — `firestore.rules` rejects any response where `is_anonymous == true` and those keys exist).
   - Skip `Email Address` and `Full Name` columns during mapping.
2. **Keep Repo Clean**: Write all exported JSON and one-off Python/Node import scripts under `<Artifact Directory>/scratch/` rather than inside the workspace.
3. **Idempotent Document IDs**: Use deterministic IDs like `<source_prefix>_row_<rowNum>` (1-indexed spreadsheet row) so re-running updates in place without duplicating responses.

---

## Workflow

### 1. Inspect the Spreadsheet(s) via `gsheets`
Extract the `<SPREADSHEET_ID>` from the URL (`/d/<SPREADSHEET_ID>/edit`) and inspect tabs, row count, and headers:

```bash
gsheets readonly info <SPREADSHEET_ID> --json
gsheets readonly read <SPREADSHEET_ID> "'Form Responses 1'!A1:Z3" --json
```

- If `gsheets` returns `403: The caller does not have permission, forbidden`, stop for that sheet and tell the user which account (`fachridantm@gmail.com`) needs Viewer access.
- Check if there is an event-selector column (e.g. `"Which event that you attend?"`). If present, count distinct event names first:
  ```bash
  gsheets readonly read <SPREADSHEET_ID> "'Form Responses 1'!G2:G2000" --json
  ```

### 2. Resolve Firestore Event IDs
Query `events` in project `gdgjakarta-app` using `gcloud auth print-access-token` to match each sheet/event title to its exact Firestore `eventId`, `start_date`, and `end_date`:

```bash
TOKEN=$(gcloud auth print-access-token)
curl -s -H "Authorization: Bearer $TOKEN" \
  "https://firestore.googleapis.com/v1/projects/gdgjakarta-app/databases/(default)/documents/events?pageSize=200"
```

### 3. Map Columns & Normalize Values
Export the full range to `<Artifact Directory>/scratch/<slug>.json`:

```bash
gsheets readonly read <SPREADSHEET_ID> "'Form Responses 1'!A1:Z500" --json > <Artifact Directory>/scratch/<slug>.json
```

Apply these normalization rules in the scratch import script:
- **Timestamp**: Parse Google Forms timestamps (`M/D/YYYY H:mm:ss`) in `Asia/Jakarta` (`+07:00`), convert to UTC ISO (`submitted_at`) and epoch ms (`submitted_at_millis`).
- **Ratings (`linear_scale` & `rating_grid`)**:
  - Extract leading integers `1..5` (handles `"5😊"`, `"1☹️"`, `"4"`).
  - For text-only grids (e.g. WTM IWD), map `"Excellent"` → `"5 - Excellent"`, `"Good"` → `"4 - Good"`, `"Average"` → `"3 - Average"`, `"Fair"` → `"2 - Fair"`, `"Poor"` → `"1 - Poor"` so `computeFeedbackMetrics` parses them cleanly.
- **Multi-select Sessions**: Titles often contain commas (e.g. `[Panel Discussion 1] Accountability, Auditing, and Risk Management`). Match known session titles longest-first or split on `,\s*(?=\[)` rather than naive `.split(",")`. Cap at `50` items (`<= 500` chars each).
- **Text Bounds**: Cap open-text answers at `5000` chars (`answers` map `<= 100` keys).
- **Audience**: Set `audience: "attendee"` (or `"speaker"` for speaker feedback sheets).

### 4. Seed Config & Commit Responses in Batches
Upsert both `event_feedback_configs/{eventId}` (with matching `questions` IDs such as `overall_satisfaction`, `nps_recommend`, `session_ratings`, `most_helpful_session`, `least_helpful_session`, `most_valuable_takeaway`, `improvement_suggestions`, `future_topics`, `other_feedback`, plus default `speaker` section) and `event_feedback_responses/{docId}` via Firestore REST `:commit` in batches of 50 writes:

```
POST https://firestore.googleapis.com/v1/projects/gdgjakarta-app/databases/(default)/documents:commit
```

### 5. Verify in Firestore
Query `event_feedback_responses` for each imported `eventId` via `:runQuery` and confirm:
1. Exact imported count matches non-empty spreadsheet rows.
2. `0` documents contain `respondent_email` or `respondent_name`.
3. Report a summary table (`Event ID`, `Event Title`, `Imported`, `Avg CSAT`, `Avg Recommend`, `PII Fields`).
