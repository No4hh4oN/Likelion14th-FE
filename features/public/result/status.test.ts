import { describe, expect, it } from "vitest";

import {
  normalizeStatus,
  parseStatusFromDocumentResult,
  resolveResultStatus,
} from "./status";

describe("normalizeStatus", () => {
  it.each([
    "DRAFT",
    "SUBMITTED",
    "DOC_FAILED",
    "DOC_PASSED",
    "FINAL_FAILED",
    "FINAL_PASSED",
  ])("지원 상태 %s를 대소문자와 관계없이 인식한다", (status) => {
    expect(normalizeStatus(status)).toBe(status);
    expect(normalizeStatus(status.toLowerCase())).toBe(status);
  });

  it.each([null, undefined, "", "PASSED", "UNKNOWN"])(
    "지원 상태가 아닌 값 %j를 합격이나 불합격으로 추정하지 않는다",
    (value) => {
      expect(normalizeStatus(value)).toBeNull();
    },
  );
});

describe("parseStatusFromDocumentResult", () => {
  it.each([
    ["PASS", "DOC_PASSED"],
    ["failed", "DOC_FAILED"],
    [" doc-passed ", "DOC_PASSED"],
    ["Document Fail", "DOC_FAILED"],
    ["final pass", "FINAL_PASSED"],
    ["FINAL-FAIL", "FINAL_FAILED"],
  ])("서류 결과 %j를 %s로 해석한다", (value, expected) => {
    expect(parseStatusFromDocumentResult(value)).toBe(expected);
  });

  it.each([null, undefined, "", "  ", "PENDING", "FINAL", "DOC"])(
    "합불을 알 수 없는 값 %j는 결과로 해석하지 않는다",
    (value) => {
      expect(parseStatusFromDocumentResult(value)).toBeNull();
    },
  );
});

describe("resolveResultStatus", () => {
  /** 어떤 응답에도 결과가 없는 상태이며, 각 테스트는 필요한 값만 채웁니다. */
  const empty: Parameters<typeof resolveResultStatus>[0] = {
    dashboardStatus: null,
    applicationStatus: null,
    isDocumentResultVisible: false,
    documentResult: null,
  };

  it("대시보드, 지원서, 서류 결과 순으로 상태를 결정한다", () => {
    const all: typeof empty = {
      dashboardStatus: "FINAL_PASSED",
      applicationStatus: "DOC_PASSED",
      isDocumentResultVisible: true,
      documentResult: "FAIL",
    };

    expect(resolveResultStatus(all)).toBe("FINAL_PASSED");
    expect(resolveResultStatus({ ...all, dashboardStatus: null })).toBe("DOC_PASSED");
    expect(
      resolveResultStatus({ ...all, dashboardStatus: null, applicationStatus: null }),
    ).toBe("DOC_FAILED");
  });

  it("대시보드 상태를 알 수 없으면 지원서 상태를 사용한다", () => {
    expect(
      resolveResultStatus({
        ...empty,
        dashboardStatus: "UNKNOWN",
        applicationStatus: "SUBMITTED",
      }),
    ).toBe("SUBMITTED");
  });

  it.each(["PASS", "FAIL"])("공개 전 서류 결과 %s를 노출하지 않는다", (documentResult) => {
    expect(resolveResultStatus({ ...empty, documentResult })).toBeNull();
  });

  it("공개된 서류 결과가 없으면 상태를 추정하지 않는다", () => {
    expect(resolveResultStatus({ ...empty, isDocumentResultVisible: true })).toBeNull();
  });
});
