"use client";

import { useEffect, useEffectEvent, type RefObject } from "react";

/** 키보드로 초점을 옮길 수 있는 요소의 선택자입니다. 비활성화됐거나 숨겨졌는지는 canReceiveFocus로 확인합니다. */
const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "[contenteditable='true']",
  "[tabindex]",
].join(",");

/** 대화상자의 초점 관리에 필요한 값입니다. */
type UseDialogFocusOptions = {
  /** 대화상자가 열려 있는지 여부 */
  isOpen: boolean;
  /** 초점을 가둘 대화상자 요소. 내부에 초점을 받을 요소가 없을 때를 위해 `tabIndex={-1}`이어야 합니다. */
  dialogRef: RefObject<HTMLElement | null>;
  /** Escape를 눌렀을 때 실행할 동작. 닫으면 안 되는 상태인지는 호출자가 판단합니다. */
  onEscape: () => void;
  /** 대화상자를 연 요소가 닫는 시점에 사라졌거나 비활성화됐을 때 대신 초점을 받을 요소 */
  fallbackFocusRef?: RefObject<HTMLElement | null>;
};

/**
 * 반응형으로 숨긴 버튼처럼 화면에 표시되지 않는 요소에 초점을 보내지 않도록 확인합니다.
 *
 * @param element 확인할 요소
 * @returns 자신과 모든 상위 요소가 표시 중이면 true
 */
function isDisplayed(element: HTMLElement) {
  if (getComputedStyle(element).visibility === "hidden") return false;

  for (let node: Element | null = element; node; node = node.parentElement) {
    if (getComputedStyle(node).display === "none") return false;
  }
  return true;
}

/**
 * 지금 초점을 받을 수 있는 요소인지 확인합니다. 비활성화된 버튼은 tabIndex가 0이어도 초점을 받지 못하므로 제외합니다.
 *
 * @param element 확인할 요소
 * @returns 문서에 있고 비활성화되거나 숨겨지지 않았으면 true
 */
function canReceiveFocus(element: HTMLElement) {
  return (
    element.isConnected &&
    !element.matches(":disabled") &&
    !element.closest("[inert]") &&
    isDisplayed(element)
  );
}

/**
 * 대화상자 안에서 Tab으로 이동할 수 있는 요소를 문서 순서대로 찾습니다.
 * jsdom은 여러 선택자를 묶어 조회하면 문서 순서를 지키지 않으므로 전체 요소를 순서대로 걸러 냅니다.
 *
 * @param dialog 대화상자 요소
 */
function getFocusableElements(dialog: HTMLElement) {
  return [...dialog.querySelectorAll<HTMLElement>("*")].filter(
    (element) =>
      element.matches(FOCUSABLE_SELECTOR) &&
      element.tabIndex >= 0 &&
      canReceiveFocus(element),
  );
}

/**
 * 모달 대화상자의 키보드 초점을 관리합니다.
 * 열리면 첫 번째 조작 요소로 초점을 옮기고 Tab·Shift+Tab을 내부에서 순환시키며, 닫히면 열기 전 요소로 되돌립니다.
 *
 * 제출 버튼이 비활성화되어 초점이 문서로 빠진 상태에서도 동작하도록 문서의 캡처 단계에서 키 입력을 받습니다.
 * 한글 조합 중의 키 입력은 입력기가 처리하도록 건드리지 않습니다.
 */
export function useDialogFocus({
  isOpen,
  dialogRef,
  onEscape,
  fallbackFocusRef,
}: UseDialogFocusOptions) {
  /** Escape 닫기와 초점 순환을 처리합니다. 항상 최신 onEscape를 사용합니다. */
  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const dialog = dialogRef.current;
    if (!dialog || event.isComposing) return;

    if (event.key === "Escape") {
      onEscape();
      return;
    }
    if (event.key !== "Tab") return;

    const elements = getFocusableElements(dialog);
    const first = elements[0] ?? dialog;
    const last = elements.at(-1) ?? dialog;
    const active = document.activeElement;
    /**
     * 초점이 순환 대상에 있는지 여부입니다. 대화상자 밖이나 대화상자 자체, 초점을 받은 뒤 비활성화된 버튼이면 false이며,
     * 기본 이동에 맡기면 밖으로 빠질 수 있어 진행 방향의 시작 요소로 옮깁니다.
     */
    const isInCycle = elements.some((element) => element === active);

    if (!isInCycle || active === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  });

  /** 대화상자를 연 요소로 초점을 되돌립니다. 그 요소가 초점을 받을 수 없으면 대신 지정한 요소로 보냅니다. */
  const restoreFocus = useEffectEvent((trigger: HTMLElement | null) => {
    const target =
      trigger && canReceiveFocus(trigger) ? trigger : fallbackFocusRef?.current;
    target?.focus({ preventScroll: true });
  });

  useEffect(() => {
    if (!isOpen) return;

    const dialog = dialogRef.current;
    const trigger =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    /** 문서 구독과 해제에 같은 참조를 쓰기 위한 처리기입니다. */
    const onKeyDown = (event: KeyboardEvent) => handleKeyDown(event);

    if (dialog) {
      (getFocusableElements(dialog)[0] ?? dialog).focus({ preventScroll: true });
    }
    document.addEventListener("keydown", onKeyDown, true);

    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      restoreFocus(trigger);
    };
  }, [isOpen, dialogRef]);
}
