import { describe, expect, it } from "vitest";

import {
  getCurrentPendingResult,
  getFinalizeTarget,
  parseApplicantPage,
  resolveRecruitment,
} from "./applicantFinalize";
import type { AdminRecruitmentListItem } from "./type";

/** 목록의 첫 항목으로, 모집 쿼리가 없을 때 선택되는 기본 모집입니다. */
const CURRENT_RECRUITMENT: AdminRecruitmentListItem = {
  recruitmentId: 15,
  generation: 15,
  title: "아기사자 모집",
  phaseType: "DOC_EVALUATING",
  docStartAt: "2027-02-01T00:00:00",
  docEndAt: "2027-02-14T23:59:59",
};

/** 잘못된 쿼리가 다른 모집으로 대체되는지 구분하기 위한 이전 기수 모집입니다. */
const PAST_RECRUITMENT: AdminRecruitmentListItem = {
  ...CURRENT_RECRUITMENT,
  recruitmentId: 14,
  generation: 14,
};

/** 관리자가 선택할 수 있는 모집 목록입니다. */
const RECRUITMENTS = [CURRENT_RECRUITMENT, PAST_RECRUITMENT];

describe("parseApplicantPage", () => {
  it("0 이상의 정수 페이지만 사용하고 나머지는 첫 페이지로 되돌린다", () => {
    expect(parseApplicantPage("3")).toBe(3);

    for (const value of [null, "", "-1", "1.5", "abc", "Infinity", "9007199254740992"]) {
      expect(parseApplicantPage(value), String(value)).toBe(0);
    }
  });
});

describe("resolveRecruitment", () => {
  it("쿼리가 없으면 첫 모집을, 있으면 해당 모집을 선택한다", () => {
    expect(resolveRecruitment([], RECRUITMENTS)).toBe(CURRENT_RECRUITMENT);
    expect(resolveRecruitment(["14"], RECRUITMENTS)).toBe(PAST_RECRUITMENT);
  });

  it.each(["", "0", "-14", "999", "14.0", "1.4e1", " 14", "014", "abc"])(
    "잘못된 모집 ID %j를 다른 모집으로 대체하지 않는다",
    (value) => {
      expect(resolveRecruitment([value], RECRUITMENTS)).toBeNull();
    },
  );

  it("모집 ID가 중복되면 같은 값이어도 선택하지 않는다", () => {
    expect(resolveRecruitment(["14", "15"], RECRUITMENTS)).toBeNull();
    expect(resolveRecruitment(["14", "14"], RECRUITMENTS)).toBeNull();
  });

  it("모집 목록이 비어 있으면 선택하지 않는다", () => {
    expect(resolveRecruitment([], [])).toBeNull();
  });
});

describe("getCurrentPendingResult", () => {
  /** 모집 15의 두 번째 페이지를 세 번째로 조회한 결과입니다. */
  const load = { recruitmentId: 15, page: 1, reloadToken: 2, result: "예비 합격자" };

  it("모집, 페이지, 갱신 차수가 모두 같을 때만 조회 결과를 반환한다", () => {
    expect(getCurrentPendingResult(load, 15, 1, 2)).toBe("예비 합격자");
  });

  it("조회 전이거나 조건이 하나라도 바뀌면 이전 결과를 반환하지 않는다", () => {
    expect(getCurrentPendingResult(null, 15, 1, 2)).toBeUndefined();
    expect(getCurrentPendingResult(load, 14, 1, 2)).toBeUndefined();
    expect(getCurrentPendingResult(load, null, 1, 2)).toBeUndefined();
    expect(getCurrentPendingResult(load, 15, 0, 2)).toBeUndefined();
    expect(getCurrentPendingResult(load, 15, 1, 3)).toBeUndefined();
  });
});

describe("getFinalizeTarget", () => {
  /** 일괄 합격을 확정할 수 있는 조건이며, 각 테스트는 한 가지 조건만 바꿉니다. */
  const ready: Parameters<typeof getFinalizeTarget>[0] = {
    recruitment: CURRENT_RECRUITMENT,
    selectedRecruitmentId: "15",
    pendingCount: 1234,
    canManageDecisions: true,
    isEvaluating: true,
    isBusy: false,
  };

  it("확정할 모집 ID와 확인창에 표시할 기수, 모집명, 인원을 반환한다", () => {
    expect(getFinalizeTarget(ready)).toEqual({
      recruitmentId: 15,
      summary: "[15기] 아기사자 모집 (모집 ID: 15)\n예비 합격자 총 1,234명",
    });
  });

  it("예비 합격자가 한 명이어도 확정할 수 있다", () => {
    expect(getFinalizeTarget({ ...ready, pendingCount: 1 })).not.toBeNull();
  });

  it.each<[string, Partial<typeof ready>]>([
    ["모집을 조회하지 못함", { recruitment: null }],
    ["선택값이 조회한 모집과 다름", { selectedRecruitmentId: "14" }],
    ["선택값이 비어 있음", { selectedRecruitmentId: "" }],
    ["예비 합격자를 조회하지 못함", { pendingCount: undefined }],
    ["예비 합격자가 없음", { pendingCount: 0 }],
    ["인원이 음수임", { pendingCount: -1 }],
    ["인원이 정수가 아님", { pendingCount: 1.5 }],
    ["인원이 NaN임", { pendingCount: Number.NaN }],
    ["합격 처리 권한이 없음", { canManageDecisions: false }],
    ["서류 평가 기간이 아님", { isEvaluating: false }],
    ["다른 요청을 처리 중임", { isBusy: true }],
  ])("%s: 확정을 차단한다", (_, condition) => {
    expect(getFinalizeTarget({ ...ready, ...condition })).toBeNull();
  });
});
