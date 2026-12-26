// @vitest-environment jsdom
import { act, createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { focused, press, tabTo } from "@/components/common/keyboardTestUtils";
import ApplicantPendingPassTable from "./ApplicantPendingPassTable";
import ApplicantTable from "./ApplicantTable";
import FinalPendingPassTable from "./FinalPendingPassTable";
import InterviewCandidateTable from "./InterviewCandidateTable";

/** 네 표에 공통으로 전달할 속성입니다. */
type TableProps = {
  result: unknown;
  isLoading: boolean;
  hasRecruitmentId: boolean;
  compact: boolean;
  onSelectApplication: (applicationId: number) => void;
};

/** 표마다 다른 상세 버튼의 이름과, 이름이 같은 행을 구분하도록 함께 읽을 설명입니다. */
const TABLES = [
  ["서류 지원자", ApplicantTable, "지원자 상세 보기", "22 백엔드 지원서 ID 102"],
  ["서류 예비 합격자", ApplicantPendingPassTable, "지원자 상세 보기", "102 BACKEND"],
  ["최종 예비 합격자", FinalPendingPassTable, "지원자 상세 보기", "102 BACKEND"],
  ["면접 대상자", InterviewCandidateTable, "이름102 상세 보기", "지원서 ID 102"],
] as unknown as [string, ComponentType<TableProps>, string, string][];

/** 화면을 렌더링하는 문서 안의 요소입니다. */
let container: HTMLDivElement;
/** container에 연결한 React 루트입니다. */
let root: Root;
/** 상세 이동 요청을 기록합니다. */
const onSelect = vi.fn();

/**
 * 지원자 두 명이 있는 표를 렌더링합니다.
 *
 * @param Table 렌더링할 표
 * @param compact 상세를 옆에 연 좁은 표인지 여부
 * @param overrides 지원자마다 덮어쓸 필드
 */
async function render(Table: ComponentType<TableProps>, compact = false, overrides = {}) {
  /** 네 표가 읽는 필드를 모두 채운 지원자입니다. */
  const items = [101, 102].map((applicationId) => ({
    applicationId,
    name: `이름${applicationId}`,
    applyPart: "BACKEND",
    status: "SUBMITTED",
    submittedAt: "2027-02-03T10:00:00",
    slotStartAt: null,
    docAvgScore: 4,
    interviewAvgScore: 4,
    department: "학과",
    studentNoPrefix: String(applicationId - 80),
    grade: 3,
    enrollment: "ENROLLED",
    ...overrides,
  }));
  await act(async () =>
    root.render(
      createElement(Table, {
        result: { items, page: { page: 0, size: 12, totalElements: 2, totalPages: 1 } },
        isLoading: false,
        hasRecruitmentId: true,
        compact,
        onSelectApplication: onSelect,
      }),
    ),
  );
}

/**
 * 스크린리더가 상세 버튼의 이름에 이어 읽는 설명입니다.
 *
 * @param button 상세 버튼
 */
const readDescription = (button: HTMLButtonElement) =>
  button
    .getAttribute("aria-describedby")
    ?.split(" ")
    .map((id) => document.getElementById(id)?.textContent)
    .join(" ");

/** 표 본문의 상세 버튼들입니다. */
const detailButtons = () => [...container.querySelectorAll<HTMLButtonElement>("tbody button")];

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  onSelect.mockReset();
  vi.unstubAllGlobals();
});

describe.each(TABLES)("%s 표", (_, Table, label, description) => {
  it.each([false, true])("compact=%s: Tab으로 이동해 Enter와 Space로 상세를 한 번씩만 연다", async (compact) => {
    await render(Table, compact);
    await tabTo((element) => element === detailButtons()[1]);
    expect(focused().getAttribute("aria-label")).toBe(label);
    expect(focused().className).toContain("focus-visible:outline-2");

    await press("Enter");
    await press(" ");
    expect(onSelect.mock.calls).toEqual([[102], [102]]);
  });

  it.each([false, true])("compact=%s: 이름·학번·파트가 모두 같은 두 행도 설명으로 구분해 읽는다", async (compact) => {
    await render(Table, compact);
    expect(readDescription(detailButtons()[1])).toBe(description);

    await render(Table, compact, { name: "동명이인", studentNoPrefix: "22" });
    const [first, second] = detailButtons();
    expect(first.getAttribute("aria-label")).toBe(second.getAttribute("aria-label"));
    expect(readDescription(first)).not.toBe(readDescription(second));
  });

  it("마우스로 행이나 버튼을 눌러도 상세를 한 번만 연다", async () => {
    await render(Table);
    await act(async () => container.querySelector<HTMLElement>("tbody tr")!.click());
    expect(onSelect.mock.calls).toEqual([[101]]);
    await act(async () => detailButtons()[1].click());
    expect(onSelect.mock.calls).toEqual([[101], [102]]);
  });
});

it("면접 대상자의 이름이 비어 있으면 공통 이름으로 읽는다", async () => {
  await render(InterviewCandidateTable as ComponentType<never> as ComponentType<TableProps>, false, { name: "" });
  expect(detailButtons()[0].getAttribute("aria-label")).toBe("지원자 상세 보기");
});
