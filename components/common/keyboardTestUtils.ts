import { act } from "react";

/** jsdom이 구현하지 않는 브라우저의 Tab 이동 대상을 고르는 선택자입니다. */
const TABBABLE_SELECTOR =
  "a[href], button, input, select, textarea, [tabindex], [contenteditable='true']";

/** 문서에서 Tab으로 이동할 수 있는 요소를 순서대로 찾습니다. jsdom의 묶음 선택자 조회는 순서를 지키지 않아 전체 요소를 걸러 냅니다. */
export function getTabbableElements() {
  return [...document.querySelectorAll<HTMLElement>("*")].filter(
    (element) =>
      element.matches(TABBABLE_SELECTOR) &&
      !element.matches(":disabled") &&
      !element.closest("[inert]") &&
      (element.tabIndex >= 0 || element.getAttribute("contenteditable") === "true") &&
      element.getAttribute("tabindex") !== "-1",
  );
}

/** 현재 초점이 있는 요소입니다. */
export const focused = () => document.activeElement as HTMLElement;

/**
 * 초점이 있는 요소에서 키를 누르고, jsdom이 생략하는 브라우저 기본 동작(Tab 이동, Enter·Space 클릭)을 재현합니다.
 * 화면이 기본 동작을 막으면 실행하지 않으므로 초점 순환과 전파 차단을 실제처럼 확인할 수 있습니다.
 *
 * @param key 누를 키
 * @param init Shift 여부나 한글 조합 여부처럼 함께 전달할 키 상태
 */
export async function press(key: string, init: KeyboardEventInit = {}) {
  await act(async () => {
    const target = focused();
    const isDefaultAllowed = target.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }),
    );
    if (!isDefaultAllowed) return;

    if (key === "Tab") {
      const elements = getTabbableElements();
      const index = elements.indexOf(target);
      if (init.shiftKey) elements.at(index < 0 ? -1 : index - 1)?.focus();
      else elements[(index + 1) % elements.length]?.focus();
    } else if ((key === "Enter" || key === " ") && target.matches("button, a[href]")) {
      target.click();
    }
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/**
 * 조건에 맞는 요소에 초점이 갈 때까지 Tab을 누릅니다. 한 바퀴를 돌아도 닿지 못하면 실패합니다.
 *
 * @param matches 도착할 요소의 조건
 */
export async function tabTo(matches: (element: HTMLElement) => boolean) {
  for (let count = getTabbableElements().length + 1; count > 0; count -= 1) {
    await press("Tab");
    if (matches(focused())) return;
  }
  throw new Error("Tab으로 대상 요소에 도달하지 못했습니다.");
}
