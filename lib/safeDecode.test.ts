import { describe, expect, it } from "vitest";

import { safeDecodeURIComponent } from "./safeDecode";

describe("safeDecodeURIComponent", () => {
  it.each([
    ["%EA%B3%BC%EC%A0%9C.pdf", "과제.pdf"],
    ["my%20file.pdf", "my file.pdf"],
    ["100%25.pdf", "100%.pdf"],
    ["report.pdf", "report.pdf"],
    ["과제.pdf", "과제.pdf"],
    ["", ""],
  ])("정상 문자열 %j을 %j로 디코딩한다", (value, expected) => {
    expect(safeDecodeURIComponent(value)).toBe(expected);
  });

  it.each(["%E0%A4%A", "100%_final.pdf", "%", "%EA%B3%BC%.pdf"])(
    "잘못된 퍼센트 인코딩 %j은 예외 없이 원문을 반환한다",
    (value) => {
      expect(safeDecodeURIComponent(value)).toBe(value);
    },
  );
});
