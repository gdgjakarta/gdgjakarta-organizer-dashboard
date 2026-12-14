import type { BevyChapterSponsorLists } from "@/lib/bevy/types";
import type { BevyChapterPlacement, FirestoreSponsor, SponsorCategory } from "@/types/sponsor";

const LOCAL_SPONSOR_TIERS = new Set<SponsorCategory>(["platinum", "gold", "silver", "bronze"]);

export function getDefaultBevyPlacement(tier?: SponsorCategory): BevyChapterPlacement {
  return tier && LOCAL_SPONSOR_TIERS.has(tier) ? "sponsor" : "partner";
}

export function resolveBevyPlacement(
  sponsor: Partial<Pick<FirestoreSponsor, "bevy_placement" | "tier">>,
): BevyChapterPlacement {
  return sponsor.bevy_placement ?? getDefaultBevyPlacement(sponsor.tier);
}

export function resolveBevyChapterItemState(
  bevyId: number,
  chapter: BevyChapterSponsorLists | null,
  fallbackTier?: SponsorCategory,
): {
  placement: BevyChapterPlacement;
  isActive: boolean;
  displayOrder: number;
  foundInBevy: boolean;
} {
  if (chapter) {
    const sponsorIdx = chapter.sponsors.indexOf(bevyId);
    if (sponsorIdx >= 0) {
      return { placement: "sponsor", isActive: true, displayOrder: sponsorIdx, foundInBevy: true };
    }
    const sponsorInactiveIdx = chapter.sponsors_inactive.indexOf(bevyId);
    if (sponsorInactiveIdx >= 0) {
      return { placement: "sponsor", isActive: false, displayOrder: sponsorInactiveIdx, foundInBevy: true };
    }
    const partnerIdx = chapter.media_partners.indexOf(bevyId);
    if (partnerIdx >= 0) {
      return { placement: "partner", isActive: true, displayOrder: partnerIdx, foundInBevy: true };
    }
    const partnerInactiveIdx = chapter.media_partners_inactive.indexOf(bevyId);
    if (partnerInactiveIdx >= 0) {
      return { placement: "partner", isActive: false, displayOrder: partnerInactiveIdx, foundInBevy: true };
    }
  }
  return {
    placement: getDefaultBevyPlacement(fallbackTier),
    isActive: true,
    displayOrder: 9999,
    foundInBevy: false,
  };
}

export function buildBevyChapterListsPayload(
  items: Array<{
    bevy_id?: number | null;
    bevy_placement?: BevyChapterPlacement;
    tier?: SponsorCategory;
    is_active?: boolean;
    display_order?: number;
  }>,
): BevyChapterSponsorLists {
  const lists: BevyChapterSponsorLists = {
    sponsors: [],
    sponsors_inactive: [],
    media_partners: [],
    media_partners_inactive: [],
  };
  const seen = new Set<number>();

  const sorted = [...items].sort((a, b) => (a.display_order ?? 9999) - (b.display_order ?? 9999));
  for (const item of sorted) {
    if (item.bevy_id == null) continue;
    const id = Number(item.bevy_id);
    if (!Number.isFinite(id) || seen.has(id)) continue;
    seen.add(id);

    const placement = resolveBevyPlacement(item);
    const isActive = item.is_active ?? true;
    if (placement === "sponsor") {
      (isActive ? lists.sponsors : lists.sponsors_inactive).push(id);
    } else {
      (isActive ? lists.media_partners : lists.media_partners_inactive).push(id);
    }
  }

  return lists;
}

export function removeSponsorFromChapterLists(lists: BevyChapterSponsorLists, bevyId: number): BevyChapterSponsorLists {
  return {
    sponsors: lists.sponsors.filter((id) => id !== bevyId),
    sponsors_inactive: lists.sponsors_inactive.filter((id) => id !== bevyId),
    media_partners: lists.media_partners.filter((id) => id !== bevyId),
    media_partners_inactive: lists.media_partners_inactive.filter((id) => id !== bevyId),
  };
}

export function moveSponsorInChapterLists(
  lists: BevyChapterSponsorLists,
  bevyId: number,
  targetPlacement: BevyChapterPlacement,
  isActive: boolean,
): BevyChapterSponsorLists {
  const next = removeSponsorFromChapterLists(lists, bevyId);
  if (targetPlacement === "sponsor") {
    if (isActive) next.sponsors.push(bevyId);
    else next.sponsors_inactive.push(bevyId);
  } else {
    if (isActive) next.media_partners.push(bevyId);
    else next.media_partners_inactive.push(bevyId);
  }
  return next;
}
