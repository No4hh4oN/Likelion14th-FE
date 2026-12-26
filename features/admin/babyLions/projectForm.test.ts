import { describe, expect, it } from "vitest";

import {
  getProjectPeriodError,
  getProjectStatusLabel,
  getProjectTrackLabel,
  getRejectReasonError,
  getSubmissionStatusLabel,
  toggleFileId,
} from "./projectForm";
import type { ProjectTrack } from "./types";

describe("getProjectTrackLabel", () => {
  it.each<[ProjectTrack | null, string]>([
    ["FRONTEND", "프론트엔드"],
    ["BACKEND", "백엔드"],
    ["AI_ML", "AI/ML"],
    ["PM_DESIGN", "기획/디자인"],
    ["COMMON", "공통"],
    [null, "공통"],
    ["UNKNOWN" as ProjectTrack, "-"],
  ])("%s 트랙을 %s(으)로 표시한다", (track, label) => {
    expect(getProjectTrackLabel(track)).toBe(label);
  });
});

describe("getProjectStatusLabel", () => {
  it.each([
    ["ACTIVE", "진행 중"],
    ["INACTIVE", "비활성"],
    ["DELETED", "삭제됨"],
    ["UNKNOWN", "-"],
  ])("%s 상태를 %s(으)로 표시한다", (status, label) => {
    expect(getProjectStatusLabel(status)).toBe(label);
  });
});

describe("getSubmissionStatusLabel", () => {
  it.each([
    ["NOT_SUBMITTED", "미제출"],
    ["PENDING", "검토 대기"],
    ["APPROVED", "승인"],
    ["REJECTED", "반려"],
    ["SUBMITTED", "검토 대기"],
    ["UNKNOWN", "-"],
  ])("%s 상태를 %s(으)로 표시한다", (status, label) => {
    expect(getSubmissionStatusLabel(status)).toBe(label);
  });
});

describe("getProjectPeriodError", () => {
  /** 기간이 올바르지 않을 때 표시하는 확정 안내 문구입니다. */
  const PERIOD_ERROR = "마감일은 시작일 이후로 설정해 주세요.";

  it("마감일이 시작일보다 늦으면 저장을 허용한다", () => {
    expect(getProjectPeriodError("2027-03-01T09:00", "2027-03-01T09:01")).toBeNull();
    expect(getProjectPeriodError("2026-12-31T23:59", "2027-01-01T00:00")).toBeNull();
    expect(getProjectPeriodError("2028-02-28T09:00", "2028-02-29T09:00")).toBeNull();
  });

  it.each([
    ["마감일이 빠름", "2027-03-02T09:00", "2027-03-01T09:00"],
    ["두 시각이 같음", "2027-03-01T09:00", "2027-03-01T09:00"],
    ["시작일이 비어 있음", "", "2027-03-01T09:00"],
    ["마감일이 비어 있음", "2027-03-01T09:00", ""],
    ["마감일 연도가 다섯 자리임", "2027-03-01T09:00", "20270-03-01T09:00"],
    ["마감일이 평년의 2월 29일임", "2027-02-01T09:00", "2027-02-29T09:00"],
    ["시작일이 평년의 2월 29일임", "2027-02-29T09:00", "2027-03-31T09:00"],
    ["마감일이 4월 31일임", "2027-04-01T09:00", "2027-04-31T09:00"],
    ["마감일이 13월임", "2027-04-01T09:00", "2027-13-01T09:00"],
    ["마감 시각이 24시임", "2027-04-01T09:00", "2027-04-02T24:00"],
    ["마감 시각이 60분임", "2027-04-01T09:00", "2027-04-02T09:60"],
  ])("%s: 저장을 차단한다", (_, startDate, endDate) => {
    expect(getProjectPeriodError(startDate, endDate)).toBe(PERIOD_ERROR);
  });
});

describe("getRejectReasonError", () => {
  it.each(["", "   ", "\n\t"])("반려 사유가 %j이면 저장을 차단한다", (reason) => {
    expect(getRejectReasonError(false, reason)).toBe("반려 사유를 입력해 주세요.");
  });

  it("사유가 있는 반려와 사유가 없는 승인은 허용한다", () => {
    expect(getRejectReasonError(false, " 자료 누락 ")).toBeNull();
    expect(getRejectReasonError(true, "")).toBeNull();
  });
});

describe("toggleFileId", () => {
  it("다른 파일의 선택을 유지하면서 대상만 선택하거나 해제한다", () => {
    /** 원본 배열을 직접 바꾸지 않는지 함께 확인할 기존 선택입니다. */
    const selected = [11];

    expect(toggleFileId(selected, 12)).toEqual([11, 12]);
    expect(toggleFileId([11, 12], 11)).toEqual([12]);
    expect(selected).toEqual([11]);
  });
});
