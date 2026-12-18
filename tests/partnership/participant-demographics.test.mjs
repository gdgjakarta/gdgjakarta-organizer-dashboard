import assert from "node:assert/strict";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

const {
  aggregateParticipantDemographics,
  DEMOGRAPHICS_CACHE_TTL_MS,
  DEMOGRAPHICS_RETRY_BACKOFF_MS,
  isDemographicsCacheFresh,
  normalizeCachedDemographics,
} = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/partnership/participant-demographics.ts")).href);

describe("all-time participant demographics aggregation", () => {
  test("deduplicates repeat attendees across events, excludes invalid statuses, and classifies accurately", () => {
    const result = aggregateParticipantDemographics(
      [
        // Repeat attendee: older registration as Student, newer as Backend Engineer -> should count once as Backend Engineer
        {
          id: "e1_u1",
          event_id: "event-1",
          member_email: "Alice@Example.com",
          status: "attended",
          registered_at: "2025-02-01T10:00:00Z",
          answers: { role_or_title: "Student", years_of_experience: "Student / < 1 year" },
        },
        {
          id: "e2_u1",
          event_id: "event-2",
          member_email: "alice@example.com",
          status: "approved",
          registered_at: "2026-03-01T10:00:00Z",
          answers: { role_or_title: "Backend Engineer", years_of_experience: "1 – 3 years" },
        },
        // QA Engineer -> Cross-Disciplinary (not Engineering)
        {
          id: "e1_u2",
          event_id: "event-1",
          member_email: "bob@example.com",
          status: "paid_and_registered",
          registered_at: "2025-05-01T10:00:00Z",
          answers: { role_or_title: "QA Engineer", years_of_experience: "3 – 5 years" },
        },
        // Product Manager -> Cross-Disciplinary
        {
          id: "e2_u3",
          event_id: "event-2",
          member_email: "carol@example.com",
          status: "registered",
          registered_at: "2026-01-01T10:00:00Z",
          answers: { role_or_title: "Senior Product Manager", years_of_experience: "5+ years" },
        },
        // Student via persona -> Student
        {
          id: "e3_u4",
          event_id: "event-3",
          member_email: "dave@example.com",
          status: "attended",
          registered_at: "2026-02-01T10:00:00Z",
          answers: { persona_description: "I'm a student", years_of_experience: "Student / < 1 year" },
        },
        // Blank answers -> counted in uniqueParticipants, omitted from classified denominator
        {
          id: "e3_u5",
          event_id: "event-3",
          member_email: "eve@example.com",
          status: "attended",
          registered_at: "2026-02-01T10:00:00Z",
          answers: {},
        },
        // Canceled / rejected -> completely ignored
        {
          id: "e3_u6",
          event_id: "event-4",
          member_email: "frank@example.com",
          status: "rejected",
          registered_at: "2026-02-01T10:00:00Z",
          answers: { role_or_title: "Android Developer" },
        },
      ],
      "2026-12-18T00:00:00.000Z",
    );

    assert.equal(result.totalRegistrations, 6);
    assert.equal(result.uniqueParticipants, 5);
    assert.equal(result.classifiedParticipants, 4);
    assert.equal(result.eventsCount, 3);
    assert.equal(result.engineering.count, 1);
    assert.equal(result.engineering.pct, 25);
    assert.equal(result.engineering.topSubcategories[0]?.label, "Backend");
    assert.equal(result.crossDisciplinary.count, 2);
    assert.equal(result.crossDisciplinary.pct, 50);
    assert.equal(result.student.count, 1);
    assert.equal(result.student.pct, 25);
    assert.equal(result.experienceRespondedCount, 4);
    assert.equal(result.experiencedPractitionerPct, 75);
  });

  test("bucket percentages always sum to 100.0% on uneven splits", () => {
    const result = aggregateParticipantDemographics([
      { id: "1", event_id: "e1", member_email: "a@x.com", status: "attended", answers: { role_or_title: "Mobile Developer" } },
      { id: "2", event_id: "e1", member_email: "b@x.com", status: "attended", answers: { role_or_title: "UI/UX Designer" } },
      { id: "3", event_id: "e1", member_email: "c@x.com", status: "attended", answers: { role_or_title: "Mahasiswa" } },
    ]);

    const sum = Number((result.engineering.pct + result.crossDisciplinary.pct + result.student.pct).toFixed(1));
    assert.equal(sum, 100.0);
  });

  test("cache freshness respects TTL and retry backoff, and normalizes persisted shape", () => {
    const now = Date.parse("2026-12-18T10:00:00.000Z");
    const sample = aggregateParticipantDemographics(
      [{ id: "1", event_id: "e1", member_email: "a@x.com", status: "attended", answers: { role_or_title: "Fullstack Engineer" } }],
      new Date(now - 1000).toISOString(),
    );

    const normalized = normalizeCachedDemographics({ ...sample });
    assert.ok(normalized);
    assert.equal(isDemographicsCacheFresh(normalized, now), true);
    assert.equal(isDemographicsCacheFresh(normalized, now + DEMOGRAPHICS_CACHE_TTL_MS + 1000), false);

    const withRecentRetry = { ...normalized, lastAttemptedAt: new Date(now - 60_000).toISOString() };
    assert.equal(isDemographicsCacheFresh(withRecentRetry, now + DEMOGRAPHICS_CACHE_TTL_MS + 1000), false);
    assert.equal(isDemographicsCacheFresh({ ...normalized, computedAt: "2020-01-01T00:00:00.000Z", lastAttemptedAt: new Date(now - 60_000).toISOString() }, now), true);
    assert.equal(
      isDemographicsCacheFresh(
        { ...normalized, computedAt: "2020-01-01T00:00:00.000Z", lastAttemptedAt: new Date(now - DEMOGRAPHICS_RETRY_BACKOFF_MS - 1000).toISOString() },
        now,
      ),
      false,
    );
  });
});
