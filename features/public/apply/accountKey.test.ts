// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { getAccountKey } from "./accountKey";

/** 저장소에서 읽을 액세스 토큰을 지정합니다. */
const stubToken = (token: string | null) =>
  vi.stubGlobal("localStorage", { getItem: () => token });

/** 지정한 정보를 UTF-8 payload에 담은 JWT를 만듭니다. */
const createToken = (claims: unknown) =>
  `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sign`;

afterEach(() => vi.unstubAllGlobals());

describe("getAccountKey", () => {
  it.each([
    ["한글 아이디", { loginId: "김멋사" }, "loginId:김멋사"],
    ["앞뒤 공백", { loginId: " kim " }, "loginId:kim"],
    ["비어 있는 loginId", { loginId: " ", sub: "7" }, "sub:7"],
    ["숫자 식별자", { userId: 7 }, "userId:7"],
    ["잘못된 타입의 loginId", { loginId: {}, userId: 0 }, "userId:0"],
  ])("%s도 필드 이름을 붙여 구분한다", (_name, claims, expected) => {
    stubToken(createToken(claims));
    expect(getAccountKey()).toBe(expected);
  });

  it("계정을 알 수 없는 토큰은 원문으로, 로그아웃은 null로 구분한다", () => {
    /** UTF-8로 읽을 수 없는 바이트가 들어 있는 토큰입니다. */
    const invalidUtf8 = `header.${Buffer.from([0x22, 0xff, 0x22]).toString("base64url")}.sign`;
    for (const token of ["opaque", createToken({ exp: 1 }), createToken(null), invalidUtf8]) {
      stubToken(token);
      expect(getAccountKey()).toBe(`token:${token}`);
    }
    stubToken(null);
    expect(getAccountKey()).toBeNull();
  });
});
