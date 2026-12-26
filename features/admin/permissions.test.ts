import { describe, expect, it } from "vitest";

import type { MeResponse, UserRole } from "@/features/public/type";

import { canAccessAdmin, canManageApplicantDecisions } from "./permissions";

/** 권한이 없는 활성 일반 회원 역할을 기준으로 필요한 값만 바꾼 역할을 만듭니다. */
function createRole(overrides: Partial<UserRole> = {}): UserRole {
  return {
    id: 1,
    generation: 14,
    level: "MEMBER",
    track: "FRONTEND",
    position: "MEMBER",
    active: true,
    createdAt: "2026-03-01T00:00:00",
    updatedAt: "2026-03-01T00:00:00",
    ...overrides,
  };
}

/** 권한 판정에 쓰는 SSO 역할과 홈페이지 역할만 지정해 로그인 사용자 프로필을 만듭니다. */
function createProfile(roles: UserRole[], ssoRole = "USER"): MeResponse {
  return {
    sso: {
      userUuid: "user-uuid",
      loginId: "lion",
      email: "lion@example.com",
      ssoRole,
      status: "ACTIVE",
      createdAt: "2026-03-01T00:00:00",
    },
    homepage: {
      userUuid: "user-uuid",
      name: "아기사자",
      department: "컴퓨터공학과",
      studentNo: "2026000000",
      grade: 1,
      enrollment: "ENROLLED",
      birthDate: "2006-01-01",
      phone: "010-0000-0000",
      status: "ACTIVE",
      createdAt: "2026-03-01T00:00:00",
      updatedAt: "2026-03-01T00:00:00",
    },
    roles,
  };
}

describe("canAccessAdmin", () => {
  it.each(["STAFF", "ADMIN", "ROLE_STAFF", "ROLE_ADMIN", " role_staff "])(
    "홈페이지 역할 %j의 관리자 화면 진입을 허용한다",
    (level) => {
      expect(canAccessAdmin(createProfile([createRole({ level })]))).toBe(true);
    },
  );

  it.each(["STAFF", "ADMIN"])(
    "과거 기수의 비활성 %s 역할만 있어도 진입을 허용한다",
    (level) => {
      const pastRole = createRole({ level, generation: 13, active: false });

      expect(canAccessAdmin(createProfile([createRole(), pastRole]))).toBe(true);
    },
  );

  it("홈페이지 역할이 없어도 SSO 관리자는 진입을 허용한다", () => {
    expect(canAccessAdmin(createProfile([], "ADMIN"))).toBe(true);
    expect(canAccessAdmin(createProfile([], "role_admin"))).toBe(true);
  });

  it.each(["MEMBER", "OUTSIDER", "", "NON_STAFF", "ADMINISTRATOR"])(
    "권한 목록에 없는 역할 %j의 진입을 차단한다",
    (level) => {
      expect(canAccessAdmin(createProfile([createRole({ level })]))).toBe(false);
    },
  );

  it("역할이 없는 일반 회원과 SSO STAFF의 진입을 차단한다", () => {
    expect(canAccessAdmin(createProfile([]))).toBe(false);
    expect(canAccessAdmin(createProfile([], "STAFF"))).toBe(false);
  });

  it("직책만으로는 진입을 허용하지 않는다", () => {
    const president = createRole({ position: "PRESIDENT" });

    expect(canAccessAdmin(createProfile([president]))).toBe(false);
  });
});

describe("canManageApplicantDecisions", () => {
  it("직책이 없는 STAFF는 화면에 진입해도 합격 처리를 할 수 없다", () => {
    const profile = createProfile([createRole({ level: "STAFF" })]);

    expect(canAccessAdmin(profile)).toBe(true);
    expect(canManageApplicantDecisions(profile)).toBe(false);
  });

  it.each(["PRESIDENT", "VICE_PRESIDENT", " vice_president "])(
    "직책이 %j인 운영진의 합격 처리를 허용한다",
    (position) => {
      const role = createRole({ level: "STAFF", position });

      expect(canManageApplicantDecisions(createProfile([role]))).toBe(true);
    },
  );

  it("홈페이지 ADMIN과 SSO 관리자의 합격 처리를 허용한다", () => {
    const admin = createRole({ level: "ROLE_ADMIN" });

    expect(canManageApplicantDecisions(createProfile([admin]))).toBe(true);
    expect(canManageApplicantDecisions(createProfile([], "ROLE_ADMIN"))).toBe(true);
  });

  it("일반 회원의 합격 처리를 차단한다", () => {
    expect(canManageApplicantDecisions(createProfile([createRole()]))).toBe(false);
    expect(canManageApplicantDecisions(createProfile([]))).toBe(false);
  });
});
