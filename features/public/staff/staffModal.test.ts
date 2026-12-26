// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { focused, press, tabTo } from "@/components/common/keyboardTestUtils";
import StaffPage from "./StaffPage";
import { STAFF_MEMBERS } from "./staffMembers";

vi.mock("next/image", () => ({ default: () => null }));

/** 화면을 렌더링하는 문서 안의 요소입니다. */
let container: HTMLDivElement;
/** container에 연결한 React 루트입니다. */
let root: Root;

/** 열려 있는 운영진 상세 모달입니다. */
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () => root.render(createElement(StaffPage)));
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("키보드로 연 운영진 모달은 초점을 안에서 순환시키고, 닫으면 눌렀던 카드로 되돌린다", async () => {
  /** 첫 카드가 아니어도 자기 자리로 돌아오는지 확인할 운영진입니다. */
  const member = STAFF_MEMBERS[1];
  await tabTo((element) => Boolean(element.textContent?.includes(member.name)));
  const card = focused();
  await press("Enter");

  expect(dialog()?.getAttribute("aria-modal")).toBe("true");
  expect(document.getElementById(dialog()!.getAttribute("aria-labelledby")!)?.textContent).toBe(member.name);
  expect(focused().getAttribute("aria-label")).toBe("닫기");

  await press("Tab", { shiftKey: true });
  expect(focused().getAttribute("href")).toBe(`mailto:${member.contact}`);
  await press("Tab");
  expect(focused().getAttribute("aria-label")).toBe("닫기");

  await press("Escape");
  expect(dialog()).toBeNull();
  expect(focused()).toBe(card);

  await press("Enter");
  await press("Enter");
  expect(dialog()).toBeNull();
  expect(focused()).toBe(card);
});
