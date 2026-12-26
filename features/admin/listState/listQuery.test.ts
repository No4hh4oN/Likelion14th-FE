import { describe, expect, it } from "vitest";

import {
  buildApplicantListHref,
  parseEvaluationFilterParam,
  parsePartParam,
  parseSelectedApplicationId,
  parseStatusParam,
  type ApplicantListQuery,
} from "./listQuery";

describe("필터 쿼리 정규화", () => {
  it.each([
    ["파트", parsePartParam, ["ALL", "FRONTEND", "BACKEND", "AI_ML", "PM_DESIGN"]],
    [
      "상태",
      parseStatusParam,
      ["ALL", "DRAFT", "SUBMITTED", "DOC_PASSED", "DOC_FAILED", "FINAL_PASSED", "FINAL_FAILED"],
    ],
    ["내 평가", parseEvaluationFilterParam, ["ALL", "NOT_REVIEWED", "REVIEWED"]],
  ])("%s 필터는 허용한 값만 사용하고 나머지는 전체로 되돌린다", (_, parse, values) => {
    for (const value of values) expect(parse(value)).toBe(value);
    for (const value of [null, "", "backend", " ALL", "UNKNOWN"]) {
      expect(parse(value), String(value)).toBe("ALL");
    }
  });
});

describe("parseSelectedApplicationId", () => {
  it("양의 정수 ID만 선택으로 인정한다", () => {
    expect(parseSelectedApplicationId("101")).toBe(101);
    for (const value of [null, "", "0", "-1", "1.5", "abc", "Infinity"]) {
      expect(parseSelectedApplicationId(value), String(value)).toBeNull();
    }
  });
});

describe("buildApplicantListHref", () => {
  /** 기본값만 가진 조건이며, 각 테스트는 필요한 값만 바꿉니다. */
  const query: ApplicantListQuery = {
    recruitmentId: null,
    page: 0,
    part: "ALL",
    status: "ALL",
    evaluationFilter: "ALL",
    applicationId: null,
  };

  it("기본 조건은 주소에 남기지 않는다", () => {
    expect(buildApplicantListHref({ path: "/list" }, query)).toBe("/list");
    expect(
      buildApplicantListHref(
        { path: "/list" },
        { ...query, part: undefined, status: undefined },
      ),
    ).toBe("/list");
  });

  it("하위 화면과 모든 조건을 복원할 수 있게 저장한다", () => {
    expect(
      buildApplicantListHref(
        { path: "/list", viewParam: "pending" },
        {
          recruitmentId: 15,
          page: 2,
          part: "AI_ML",
          status: "SUBMITTED",
          evaluationFilter: "REVIEWED",
          applicationId: 101,
        },
      ),
    ).toBe(
      "/list?view=pending&recruitmentId=15&page=2&part=AI_ML&status=SUBMITTED&evaluation=REVIEWED&applicationId=101",
    );
  });
});
