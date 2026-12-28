import { ChapterRole, isGooglerRole } from "@/lib/bevy/types";

export interface UserRoleLike {
  role?: string | null;
  chapterRole?: string | null;
  chapterRoleType?: ChapterRole | null;
  roleId?: number | null;
}

/**
 * Checks whether user belongs to Core Team, Team Member, or Check-in Staff.
 */
export function isCoreTeamOrStaff(userOrRole?: UserRoleLike | string | null, chapterRole?: string | null): boolean {
  if (!userOrRole) return false;

  if (typeof userOrRole === "string") {
    const r = userOrRole.toLowerCase().trim();
    const cr = (chapterRole ?? "").toLowerCase().trim();
    return (
      r === "core_team" ||
      r === "core-team" ||
      r === "core team" ||
      r === "check_in_staff" ||
      r === "checkin_staff" ||
      r === "check-in staff" ||
      r === "team_member" ||
      r === "team-member" ||
      r === "team member" ||
      cr.includes("core team") ||
      cr.includes("team member") ||
      cr.includes("check-in") ||
      cr.includes("checkin") ||
      cr.includes("staff")
    );
  }

  const { role, chapterRole: cr, chapterRoleType, roleId } = userOrRole;
  if (chapterRoleType === ChapterRole.ORGANIZER || roleId === 1 || roleId === 4) {
    return false;
  }
  if (chapterRoleType === ChapterRole.CORE_TEAM || roleId === 2 || roleId === 3) {
    return true;
  }

  return isCoreTeamOrStaff(role, cr);
}

function isExcludedStaffOrTeamMember(role?: string | null, chapterRole?: string | null): boolean {
  const r = (role ?? "").toLowerCase().trim();
  const cr = (chapterRole ?? "").toLowerCase().trim();
  return (
    r === "check_in_staff" ||
    r === "checkin_staff" ||
    r === "check-in staff" ||
    r === "team_member" ||
    r === "team-member" ||
    r === "team member" ||
    r === "staff" ||
    r.includes("check-in") ||
    r.includes("checkin") ||
    r.includes("team_member") ||
    r.includes("team-member") ||
    r.includes("team member") ||
    r.includes("staff") ||
    cr.includes("check-in") ||
    cr.includes("checkin") ||
    cr.includes("team_member") ||
    cr.includes("team-member") ||
    cr.includes("team member") ||
    cr.includes("staff")
  );
}

/**
 * Checks whether user is specifically Core Team, strictly excluding Check-in Staff and Team Member roles.
 */
export function isCoreTeamOnly(userOrRole?: UserRoleLike | string | null, chapterRole?: string | null): boolean {
  if (!userOrRole) return false;

  if (typeof userOrRole === "string") {
    if (isExcludedStaffOrTeamMember(userOrRole, chapterRole)) {
      return false;
    }
    const r = userOrRole.toLowerCase().trim();
    const cr = (chapterRole ?? "").toLowerCase().trim();
    return (
      r === "core_team" ||
      r === "core-team" ||
      r === "core team" ||
      cr.includes("core team") ||
      cr.includes("core-team") ||
      cr.includes("core_team")
    );
  }

  const { role, chapterRole: cr, chapterRoleType, roleId } = userOrRole;
  if (chapterRoleType === ChapterRole.ORGANIZER || roleId === 1 || roleId === 4 || roleId === 3) {
    return false;
  }
  if (isExcludedStaffOrTeamMember(role, cr)) {
    return false;
  }
  if (chapterRoleType === ChapterRole.CORE_TEAM || roleId === 2) {
    return true;
  }

  return isCoreTeamOnly(role, cr);
}

/**
 * Checks whether user is an executive chapter organizer (Lead Organizer, Co-Organizer, Organizer, Googler).
 */
export function isExecutiveOrganizer(userOrRole?: UserRoleLike | string | null): boolean {
  if (!userOrRole) return false;
  if (isCoreTeamOrStaff(userOrRole)) return false;

  const roleStr = typeof userOrRole === "string" ? userOrRole : userOrRole.role;
  const lower = (roleStr ?? "").toLowerCase().trim();

  if (typeof userOrRole !== "string") {
    if (userOrRole.chapterRoleType === ChapterRole.ORGANIZER || isGooglerRole(userOrRole.chapterRoleType)) {
      return true;
    }
    if (userOrRole.roleId === 1 || userOrRole.roleId === 4) {
      return true;
    }
    const cr = (userOrRole.chapterRole ?? "").toLowerCase().trim();
    if (cr.includes("organizer") || isGooglerRole(cr)) {
      return true;
    }
  }

  return lower === "organizer" || isGooglerRole(lower);
}

/**
 * Checks whether user has staff/organizer permissions (either Executive Organizer or Core Team/Staff).
 */
export function hasTeamOperationalAccess(userOrRole?: UserRoleLike | string | null): boolean {
  return isExecutiveOrganizer(userOrRole) || isCoreTeamOrStaff(userOrRole);
}

/**
 * Resolves the default dashboard home path for given user or role.
 * Organizers land on /dashboard/organizer.
 * Core Team, Team Member, Check-in Staff, and Community Members land on /dashboard/member.
 */
export function getDashboardHomeUrl(userOrRole?: UserRoleLike | string | null): string {
  if (isExecutiveOrganizer(userOrRole)) {
    return "/dashboard/organizer";
  }
  return "/dashboard/member";
}
