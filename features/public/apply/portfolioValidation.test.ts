import { describe, expect, it } from "vitest";

import { getPortfolioError, isValidPortfolioUrl } from "./portfolioValidation";

/** 포트폴리오를 아무것도 등록하지 않은 기획/디자인 지원자의 입력값입니다. */
const emptyDesignInput = {
  applyPart: "PM_DESIGN",
  isFreshmanExempt: false,
  portfolioUrl: "",
  fileCount: 0,
} as const;

describe("isValidPortfolioUrl", () => {
  it.each([
    "https://example.com",
    "http://example.com/portfolio?id=1#top",
    "HTTPS://EXAMPLE.COM",
    "  https://example.com/포트폴리오  ",
    "https://my-name.github.io/",
    "https://포트폴리오.한국",
    "https://example.com:8443/a",
    "https://web.archive.org/web/https://example.com",
    "https://a.b",
    "https://203.0.113.10/portfolio",
    "https://[2001:db8::1]/portfolio",
  ])("http(s) 주소 %j를 허용한다", (value) => {
    expect(isValidPortfolioUrl(value)).toBe(true);
  });

  it.each([
    "",
    "example.com",
    "www.example.com/portfolio",
    "ftp://example.com",
    "javascript:alert(1)",
    "https://",
    "https:///portfolio",
    "https:example.com",
    "https://?id=1",
    "https://exa mple.com",
    "https://example.com/a https://example.com/b",
    "https://https://example.com",
    "http://https://example.com",
    "https://HTTP://example.com",
    "https://https//example.com",
    "https://.",
    "https://..",
    "https://.example.com",
    "https://example.com.",
    "https://example..com",
    "https://portfolio",
    "https://-.-",
    "https://1",
    "https://1/0.0.0.1",
    "https://203.0.113.10.",
    "https://example.com\\foo",
    "https:\\\\example.com",
    "https://exam\tple.com",
    "https://example.com/\u0000",
  ])("올바른 http(s) 주소가 아닌 값 %j를 거부한다", (value) => {
    expect(isValidPortfolioUrl(value)).toBe(false);
  });
});

describe("getPortfolioError", () => {
  it.each(["", "   "])(
    "면제되지 않은 기획/디자인 지원자가 파일 없이 링크를 %j로 두면 막는다",
    (portfolioUrl) => {
      expect(getPortfolioError({ ...emptyDesignInput, portfolioUrl })).toBe(
        "missing",
      );
    },
  );

  it.each([
    { portfolioUrl: "https://example.com" },
    { fileCount: 1 },
    { isFreshmanExempt: true },
  ])("기획/디자인 지원자가 %j 조건을 충족하면 허용한다", (input) => {
    expect(getPortfolioError({ ...emptyDesignInput, ...input })).toBeNull();
  });

  it.each(["FRONTEND", "BACKEND", "AI_ML"] as const)(
    "%s 지원자는 포트폴리오 없이 제출할 수 있다",
    (applyPart) => {
      expect(getPortfolioError({ ...emptyDesignInput, applyPart })).toBeNull();
    },
  );

  it.each([
    { applyPart: "FRONTEND" as const },
    { fileCount: 1 },
    { isFreshmanExempt: true },
  ])("%j 조건이어도 잘못된 링크는 막는다", (input) => {
    expect(
      getPortfolioError({
        ...emptyDesignInput,
        ...input,
        portfolioUrl: "example.com",
      }),
    ).toBe("invalidUrl");
  });
});
