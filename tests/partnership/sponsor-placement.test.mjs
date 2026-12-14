import assert from "node:assert/strict";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

const {
  buildBevyChapterListsPayload,
  getDefaultBevyPlacement,
  moveSponsorInChapterLists,
  removeSponsorFromChapterLists,
  resolveBevyChapterItemState,
  resolveBevyPlacement,
} = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/sponsor-placement.ts")).href);

describe("chapter sponsor placement invariants", () => {
  test("getDefaultBevyPlacement maps commercial tiers to sponsor and partner tiers to partner", () => {
    for (const tier of ["platinum", "gold", "silver", "bronze"]) {
      assert.equal(getDefaultBevyPlacement(tier), "sponsor");
    }
    for (const tier of ["community", "partner", "media_partner", undefined]) {
      assert.equal(getDefaultBevyPlacement(tier), "partner");
    }
    assert.equal(resolveBevyPlacement({ tier: "gold", bevy_placement: "partner" }), "partner");
    assert.equal(resolveBevyPlacement({ tier: "partner", bevy_placement: "sponsor" }), "sponsor");
  });

  test("resolveBevyChapterItemState detects placement, active status, and display order across all 4 arrays", () => {
    const chapter = {
      sponsors: [101, 102],
      sponsors_inactive: [103],
      media_partners: [201, 202],
      media_partners_inactive: [203],
    };

    assert.deepEqual(resolveBevyChapterItemState(102, chapter, "partner"), {
      placement: "sponsor",
      isActive: true,
      displayOrder: 1,
      foundInBevy: true,
    });
    assert.deepEqual(resolveBevyChapterItemState(103, chapter, "partner"), {
      placement: "sponsor",
      isActive: false,
      displayOrder: 0,
      foundInBevy: true,
    });
    assert.deepEqual(resolveBevyChapterItemState(201, chapter, "gold"), {
      placement: "partner",
      isActive: true,
      displayOrder: 0,
      foundInBevy: true,
    });
    assert.deepEqual(resolveBevyChapterItemState(203, chapter, "gold"), {
      placement: "partner",
      isActive: false,
      displayOrder: 0,
      foundInBevy: true,
    });
    assert.deepEqual(resolveBevyChapterItemState(999, chapter, "gold"), {
      placement: "sponsor",
      isActive: true,
      displayOrder: 9999,
      foundInBevy: false,
    });
  });

  test("moveSponsorInChapterLists moves ID atomically while preserving active state and single-section invariant", () => {
    const initial = {
      sponsors: [101, 102],
      sponsors_inactive: [103],
      media_partners: [201],
      media_partners_inactive: [202],
    };

    const movedToPartner = moveSponsorInChapterLists(initial, 101, "partner", true);
    assert.deepEqual(movedToPartner, {
      sponsors: [102],
      sponsors_inactive: [103],
      media_partners: [201, 101],
      media_partners_inactive: [202],
    });

    const movedInactiveToSponsor = moveSponsorInChapterLists(movedToPartner, 202, "sponsor", false);
    assert.deepEqual(movedInactiveToSponsor, {
      sponsors: [102],
      sponsors_inactive: [103, 202],
      media_partners: [201, 101],
      media_partners_inactive: [],
    });
  });

  test("removeSponsorFromChapterLists removes ID from all 4 chapter arrays", () => {
    const lists = {
      sponsors: [10, 20],
      sponsors_inactive: [10],
      media_partners: [10, 30],
      media_partners_inactive: [40],
    };
    assert.deepEqual(removeSponsorFromChapterLists(lists, 10), {
      sponsors: [20],
      sponsors_inactive: [],
      media_partners: [30],
      media_partners_inactive: [40],
    });
  });

  test("buildBevyChapterListsPayload orders each section independently, deduplicates, and omits null bevy_id", () => {
    const payload = buildBevyChapterListsPayload([
      { bevy_id: null, bevy_placement: "sponsor", is_active: true, display_order: 0 },
      { bevy_id: 2, bevy_placement: "sponsor", is_active: true, display_order: 2 },
      { bevy_id: 1, bevy_placement: "sponsor", is_active: true, display_order: 1 },
      { bevy_id: 1, bevy_placement: "partner", is_active: true, display_order: 5 }, // duplicate ID ignored
      { bevy_id: 3, bevy_placement: "sponsor", is_active: false, display_order: 0 },
      { bevy_id: 4, bevy_placement: "partner", is_active: true, display_order: 1 },
      { bevy_id: 5, bevy_placement: "partner", is_active: false, display_order: 0 },
    ]);

    assert.deepEqual(payload, {
      sponsors: [1, 2],
      sponsors_inactive: [3],
      media_partners: [4],
      media_partners_inactive: [5],
    });
  });
});
