// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { focused, getTabbableElements, press, tabTo } from "@/components/common/keyboardTestUtils";
import Header from "./Header";

vi.mock("next/navigation", () => ({ usePathname: () => "/14/faq" }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("@/lib/axios", () => ({
  AUTH_CHANGED_EVENT: "auth-changed",
  getAccessToken: () => null,
}));
vi.mock("@/features/public/api", () => ({ getMyInfo: vi.fn() }));
vi.mock("@/features/public/useActiveRecruitment", () => ({
  useActiveRecruitment: () => ({ kind: "closed" }),
}));

/** 화면을 렌더링하는 문서 안의 요소입니다. */
let container: HTMLDivElement;
/** container에 연결한 React 루트입니다. */
let root: Root;

/** 사이드바 영역입니다. */
const sidebar = () => document.querySelector<HTMLElement>("aside")!;
/** 헤더의 메뉴 열기 버튼인지 확인합니다. */
const isOpener = (element: HTMLElement) => element.getAttribute("aria-label") === "메뉴 열기";

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () => root.render(createElement(Header)));
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("닫힌 메뉴의 링크와 버튼에는 Tab 초점이 들어가지 않는다", async () => {
  expect(sidebar().hasAttribute("inert")).toBe(true);
  expect(sidebar().getAttribute("aria-hidden")).toBe("true");
  // 사이드바 밖에 있던 투명한 배경 버튼까지 포함해 로고와 메뉴 열기 버튼만 남아야 합니다.
  expect(getTabbableElements().map((element) => element.tagName)).toEqual(["A", "BUTTON"]);
  expect(getTabbableElements().some((element) => sidebar().contains(element))).toBe(false);
});

it("메뉴 이름을 한글로 표시하고 열면 초점을 안에서 순환시키며 Escape로 닫아 되돌린다", async () => {
  await tabTo(isOpener);
  await press("Enter");

  expect(sidebar().hasAttribute("inert")).toBe(false);
  expect(sidebar().getAttribute("aria-label")).toBe("메뉴");
  expect(focused().getAttribute("aria-label")).toBe("메뉴 닫기");
  expect([...sidebar().querySelectorAll("li a")].map((link) => link.textContent)).toEqual([
    "홈", "소개", "FAQ", "운영진",
  ]);

  await press("Tab", { shiftKey: true });
  expect(focused().textContent).toBe("운영진");
  await press("Tab");
  expect(focused().getAttribute("aria-label")).toBe("메뉴 닫기");

  await press("Escape");
  expect(sidebar().hasAttribute("inert")).toBe(true);
  expect(isOpener(focused())).toBe(true);
});

it("닫기 버튼으로 닫아도 메뉴를 연 버튼으로 초점을 되돌린다", async () => {
  await tabTo(isOpener);
  await press(" ");
  await press("Enter");
  expect(sidebar().hasAttribute("inert")).toBe(true);
  expect(isOpener(focused())).toBe(true);
});
