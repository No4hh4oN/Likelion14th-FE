import { describe, expect, it } from "vitest";

import {
  formatCalendarTrackLabel,
  formatEnrollmentLabel,
  formatPartLabel,
} from "./memberLabels";

describe("formatPartLabel", () => {
  it.each([
    ["compact", ["FRONTEND", "BACKEND", "AI/ML", "PM/DESIGN"]],
    ["spaced", ["FRONTEND", "BACKEND", "AI / ML", "PM / DESIGN"]],
    ["korean", ["프론트엔드", "백엔드", "AI / ML", "기획 / 디자인"]],
  ] as const)("%s 표기는 화면의 기존 문구를 유지한다", (style, expected) => {
    expect(
      ["FRONTEND", "BACKEND", "AI_ML", "PM_DESIGN"].map((part) =>
        formatPartLabel(part, style),
      ),
    ).toEqual(expected);
  });

  it.each(["-", "", "ETC", "COMMON", "frontend", "constructor"])(
    "알 수 없는 파트 %j는 모든 표기에서 원문을 반환한다",
    (part) => {
      expect(formatPartLabel(part, "compact")).toBe(part);
      expect(formatPartLabel(part, "spaced")).toBe(part);
      expect(formatPartLabel(part, "korean")).toBe(part);
    },
  );
});

describe("formatEnrollmentLabel", () => {
  it.each([
    ["ENROLLED", "재학"],
    ["LEAVE", "휴학"],
    ["GRADUATED", "졸업"],
    ["enrolled", "재학"],
    ["Leave", "휴학"],
  ])("재적 상태 %j를 %j로 변환한다", (enrollment, expected) => {
    expect(formatEnrollmentLabel(enrollment)).toBe(expected);
  });

  it.each(["DEFERRED", "deferred", "재학", " ENROLLED ", "", "constructor"])(
    "알 수 없는 재적 상태 %j는 원문을 반환한다",
    (enrollment) => {
      expect(formatEnrollmentLabel(enrollment)).toBe(enrollment);
    },
  );

  it.each([null, undefined])("값이 없는 %j는 -를 반환한다", (enrollment) => {
    expect(formatEnrollmentLabel(enrollment)).toBe("-");
  });
});

describe("formatCalendarTrackLabel", () => {
  it.each([
    ["ALL", "전체 일정"],
    ["COMMON", "공통 일정"],
    ["FRONTEND", "FRONTEND"],
    ["BACKEND", "BACKEND"],
    ["AI_ML", "AI_ML"],
    ["PM_DESIGN", "PM_DESIGN"],
    ["ETC", "ETC"],
  ])("트랙 %j를 %j로 표시한다", (track, expected) => {
    expect(formatCalendarTrackLabel(track)).toBe(expected);
  });
});
