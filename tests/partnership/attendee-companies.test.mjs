import assert from "node:assert/strict";
import test from "node:test";

import {
  aggregateAttendeeCompanies,
  isJunkCompanyName,
  isSafePublicLogoUrl,
  matchFigmaLogo,
  normalizeCompanyKey,
  searchFigmaLogos,
} from "../../src/lib/partnership/attendee-companies.ts";

test("normalizeCompanyKey strips Indonesian and global legal wrappers", () => {
  assert.equal(normalizeCompanyKey("PT Bank Central Asia Tbk"), "bank central asia");
  assert.equal(normalizeCompanyKey("PT. Tokopedia (Indonesia)"), "tokopedia");
  assert.equal(normalizeCompanyKey("GoPay Inc."), "gopay");
});

test("isJunkCompanyName filters placeholders, students, freelancers, and emails", () => {
  assert.equal(isJunkCompanyName("-"), true);
  assert.equal(isJunkCompanyName("N/A"), true);
  assert.equal(isJunkCompanyName("Freelance"), true);
  assert.equal(isJunkCompanyName("Mahasiswa"), true);
  assert.equal(isJunkCompanyName("user@example.com"), true);
  assert.equal(isJunkCompanyName("Tokopedia"), false);
  assert.equal(isJunkCompanyName("PT Bank Mandiri (Persero) Tbk"), false);
});

test("aggregateAttendeeCompanies deduplicates attendees and skips canceled/junk rows", () => {
  const result = aggregateAttendeeCompanies([
    { member_email: "a@test.com", status: "approved", answers: { company_or_institution: "PT Bank Central Asia Tbk" } },
    { member_email: "a@test.com", status: "approved", answers: { company: "BCA" } }, // same attendee, deduplicated
    { member_email: "b@test.com", status: "approved", answers: { company: "Bank Central Asia" } },
    { member_email: "c@test.com", status: "cancelled", answers: { company: "Tokopedia" } }, // excluded status
    { member_email: "d@test.com", status: "approved", answers: { company: "Freelance" } }, // junk
    { member_email: "e@test.com", status: "approved", answers: { organization: "Tokopedia" } },
  ]);

  assert.equal(result.totalRegistrationsScanned, 5);
  assert.equal(result.totalUniqueAttendeesWithCompany, 3);
  assert.equal(result.companies[0].normalizedKey, "bank central asia");
  assert.equal(result.companies[0].attendeeCount, 2);
  assert.equal(result.companies[1].normalizedKey, "tokopedia");
  assert.equal(result.companies[1].attendeeCount, 1);
});

test("matchFigmaLogo resolves pre-exported Figma SVGs for Indonesian companies and aliases", () => {
  const bca = matchFigmaLogo("PT Bank Central Asia Tbk");
  assert.ok(bca);
  assert.equal(bca.localSvgPath, "/logos/figma/bca.svg");

  const mandiri = matchFigmaLogo("Bank Mandiri");
  assert.ok(mandiri);
  assert.equal(mandiri.localSvgPath, "/logos/figma/mandiri.svg");

  const tokopedia = matchFigmaLogo("Tokopedia");
  assert.ok(tokopedia);
  assert.equal(tokopedia.localSvgPath, "/logos/figma/tokopedia.svg");

  const xl = matchFigmaLogo("XL Axiata");
  assert.ok(xl);
  assert.equal(xl.localSvgPath, "/logos/figma/xl.svg");

  assert.ok(searchFigmaLogos("bank", 10).length > 0);
});

test("isSafePublicLogoUrl allows local Figma SVGs and public HTTPS URLs, rejects SSRF/unsafe schemes", () => {
  assert.equal(isSafePublicLogoUrl("/logos/figma/bca.svg"), true);
  assert.equal(isSafePublicLogoUrl("https://assets.gdgjakarta.org/logo.svg"), true);
  assert.equal(isSafePublicLogoUrl("/logos/figma/../secret.svg"), false);
  assert.equal(isSafePublicLogoUrl("http://example.com/logo.png"), false);
  assert.equal(isSafePublicLogoUrl("https://localhost/logo.png"), false);
  assert.equal(isSafePublicLogoUrl("https://169.254.169.254/latest/meta-data"), false);
  assert.equal(isSafePublicLogoUrl("javascript:alert(1)"), false);
});
