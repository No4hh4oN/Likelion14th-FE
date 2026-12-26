import { describe, expect, it } from "vitest";

import { normalizeAssetUrl } from "./assetUrl";

describe("normalizeAssetUrl", () => {
  it.each([undefined, null, ""])("값이 없는 %j는 undefined를 반환한다", (url) => {
    expect(normalizeAssetUrl(url)).toBeUndefined();
  });

  it.each([
    ["https://cdn.example.com/a.png", "https://cdn.example.com/a.png"],
    ["http://cdn.example.com/a.png", "http://cdn.example.com/a.png"],
    ["  https://cdn.example.com/a.png  ", "https://cdn.example.com/a.png"],
    ["https://cdn.example.com/a.png?v=1#top", "https://cdn.example.com/a.png?v=1#top"],
    ["/uploads/a.png", "/uploads/a.png"],
    ["uploads/a.png", "uploads/a.png"],
    ["   ", ""],
  ])("중첩되지 않은 %j는 앞뒤 공백만 제거한다", (url, expected) => {
    expect(normalizeAssetUrl(url)).toBe(expected);
  });

  it.each([
    ["https://cdn.example.com/https://s3.example.com/a.png", "https://s3.example.com/a.png"],
    ["https://cdn.example.com/http://s3.example.com/a.png", "http://s3.example.com/a.png"],
    ["http://cdn.example.com/https://s3.example.com/a.png", "https://s3.example.com/a.png"],
    ["http://cdn.example.com/http://s3.example.com/a.png", "http://s3.example.com/a.png"],
    ["/uploads/https://s3.example.com/a.png", "https://s3.example.com/a.png"],
  ])("중첩된 %j는 안쪽 절대 주소만 남긴다", (url, expected) => {
    expect(normalizeAssetUrl(url)).toBe(expected);
  });

  it("세 번 중첩되면 두 번째 주소부터 남긴다", () => {
    expect(normalizeAssetUrl("https://a.com/https://b.com/http://c.com/a.png")).toBe(
      "https://b.com/http://c.com/a.png",
    );
  });
});
