// @vitest-environment jsdom
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import BabyLionsAttendancePage from "@/features/admin/babyLions/BabyLionsAttendancePage";
import {
  formatDateTime,
  selectedDateCheckedAtString,
  toLocalDateTimeInputValue,
} from "@/features/admin/babyLions/utils";
import ApplicantTable from "@/features/admin/components/ApplicantTable";
import InterviewCandidateTable from "@/features/admin/components/InterviewCandidateTable";
import {
  formatAssignmentDeadline,
  toCommonSpaceAssignmentListItem,
} from "@/features/public/commonSpace/assignments/adapter";
import MaterialCard from "@/features/public/commonSpace/components/MaterialCard";
import { isCommonSpaceNoticeNew } from "@/features/public/commonSpace/notices/adapter";
import AssignmentDetailSection from "@/features/public/commonSpace/sections/AssignmentDetailSection";
import {
  formatDateTimeInputValue,
  formatDateTimeRangeLabel,
  parseCalendarDateParts,
} from "@/features/public/mypage/calendarUtils";
import HistorySection from "@/features/public/mypage/sections/HistorySection";
import MyAssignmentsTab from "@/features/public/mypage/sections/MyAssignmentsTab";
import MyAttendanceTab from "@/features/public/mypage/sections/MyAttendanceTab";
import { getInterviewSlots } from "@/features/public/result/api";
import ResultEntryPage from "@/features/public/result/ResultEntryPage";
import PassedSection from "@/features/public/result/sections/PassedSection";
import ReservedSection from "@/features/public/result/sections/ReservedSection";

/** 화면이 보내는 요청에 응답하는 HTTP 경계 대역입니다. */
const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@/lib/axios", () => ({
  UPLOAD_TIMEOUT_MS: 120_000,
  AUTH_CHANGED_EVENT: "auth-changed",
  apiClient: { get, post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  getAccessToken: () => "token",
  clearAccessToken: vi.fn(),
}));

vi.mock("next/navigation", () => {
  /** 렌더링마다 바뀌지 않는 라우터입니다. */
  const router = { push: vi.fn(), replace: vi.fn() };
  return {
    useRouter: () => router,
    usePathname: () => "/",
    useSearchParams: () => new URLSearchParams(),
  };
});

/** GET 경로별 응답입니다. 없는 경로는 실패로 처리합니다. */
let responses: Record<string, unknown>;
/** 화면을 렌더링하는 문서 안의 요소입니다. */
let container: HTMLDivElement;
/** container에 연결한 React 루트입니다. */
let root: Root;

/**
 * 현재 시각을 고정합니다. 요청 완료를 기다릴 수 있도록 타이머는 실제로 동작합니다.
 *
 * @param now UTC로 적은 현재 시각
 */
function setNow(now: string) {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
}

/**
 * 화면을 새로 렌더링하고 조회 결과까지 반영합니다.
 *
 * @param element 렌더링할 화면
 * @returns 화면에 표시된 전체 문구
 */
async function render(element: ReactElement) {
  await act(async () => root.render(null));
  await act(async () => root.render(element));
  for (let count = 0; count < 3; count += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
  return container.textContent ?? "";
}

/** 날짜 입력란의 값을 화면 순서대로 읽습니다. */
const dateInputs = () =>
  [...container.querySelectorAll<HTMLInputElement>('input[type="date"]')].map(
    (input) => input.value,
  );

/** 공통 과제만 조회하도록 트랙이 없는 아기사자입니다. */
const USER = { name: "사자", major: "", generation: "", role: "아기사자", track: null } as const;

/** 마감 시각만 바꿔 쓰는 과제 목록 응답입니다. */
const project = {
  id: 1,
  title: "과제",
  description: "",
  track: null,
  startDate: "2026-03-01T00:00:00",
  status: "ACTIVE",
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  responses = {};
  get.mockImplementation(async (url: string) => {
    if (!(url in responses)) throw new Error(`응답 없음: ${url}`);
    return { data: responses[url] };
  });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("23:59 마감 과제는 기기 시간대와 관계없이 같다", () => {
  /** 한국 시간 3월 14일 23시 59분 마감입니다. */
  const deadline = "2026-03-14T23:59:00";

  /**
   * 제출하지 않은 과제를 카드 데이터로 변환합니다.
   *
   * @param now UTC로 적은 현재 시각
   */
  const toItem = (now: string) =>
    toCommonSpaceAssignmentListItem(
      { ...project, deadline } as never,
      { status: "loaded", submission: null } as never,
      new Date(now),
    );

  it("한국 시간 23:59까지 제출할 수 있고 그 뒤에 마감된다", () => {
    expect(toItem("2026-03-14T14:59:00Z")).toMatchObject({
      deadline: "마감 2026-03-14",
      submissionState: "notSubmitted",
    });
    expect(toItem("2026-03-14T14:59:01Z").submissionState).toBe("closed");
  });

  it("과제 상세의 일시와 D-Day를 한국 시간으로 표시한다", async () => {
    responses = {
      "/projects/1": {
        ...project,
        projectId: 1,
        startDate: "2026-03-01T09:05:00",
        endDate: deadline,
        files: [],
        author: null,
      },
      "/projects": [],
      "/projects/1/submit": { submitted: false },
    };
    /** 한국 자정 직전과 직후의 D-Day입니다. */
    const cases = [
      ["2026-03-13T14:59:59Z", "D-1"],
      ["2026-03-13T15:00:00Z", "D-Day"],
    ];
    for (const [now, dday] of cases) {
      setNow(now);
      const text = await render(
        createElement(AssignmentDetailSection, { partId: "all", assignmentId: 1 }),
      );
      expect(text).toContain("2026. 3. 1. 09:05");
      expect(text).toContain(`${dday}2026. 03. 01. - 2026. 03. 14.`);
    }
  });

  it("마이페이지 과제의 D-Day와 종료 여부가 한국 시간에 바뀐다", async () => {
    responses = {
      "/projects": [{ ...project, deadline }],
      "/projects/1/submit": { submitted: false },
    };
    /** 현재 시각별로 표시할 문구와 표시하면 안 되는 문구입니다. */
    const cases = [
      ["2026-03-13T14:59:59Z", "D-1", "D-Day"],
      ["2026-03-13T15:00:00Z", "D-Day", "D-1"],
      ["2026-03-14T14:59:00Z", "D-Day", "미제출"],
      ["2026-03-14T14:59:01Z", "미제출", "D-Day"],
    ];
    for (const [now, shown, hidden] of cases) {
      setNow(now);
      const text = await render(createElement(MyAssignmentsTab, { user: USER }));
      expect(text, now).toContain(shown);
      expect(text, now).not.toContain(hidden);
    }
  });
});

describe("한국 자정에 오늘 날짜 기본값이 바뀐다", () => {
  it.each([
    ["2026-03-14T14:59:59Z", "2026-03-14", "2025-12-14"],
    ["2026-03-14T15:00:00Z", "2026-03-15", "2025-12-15"],
  ])("%s에는 오늘이 %s이다", async (now, today, threeMonthsAgo) => {
    setNow(now);
    await render(createElement(BabyLionsAttendancePage));
    expect(dateInputs()).toEqual([today]);

    await render(createElement(MyAttendanceTab, { user: USER }));
    expect(dateInputs()).toEqual([threeMonthsAgo, today, today]);
  });

  it("출석 확인 시각은 한국 시간이며 자정을 24시로 적지 않는다", () => {
    setNow("2026-03-14T15:07:00Z");
    expect(selectedDateCheckedAtString("2026-03-10")).toBe("2026.03.10.00:07");
  });
});

describe("서버 일시 표시", () => {
  /**
   * 관리자 목록 두 화면을 한 명의 지원자로 렌더링합니다.
   *
   * @param value 제출 일시와 면접 일시로 함께 쓸 값
   */
  async function renderAdminTables(value: string | null) {
    const item = {
      applicationId: 1,
      name: "사자",
      department: "컴공",
      studentNoPrefix: "20",
      applyPart: "FRONTEND",
      enrollment: "ENROLLED",
      grade: 1,
      status: "SUBMITTED",
      submittedAt: value,
      slotStartAt: value,
    };
    const result = { items: [item], page: { page: 0, size: 10, totalElements: 1, totalPages: 1 } };
    const props = { result: result as never, isLoading: false, hasRecruitmentId: true };
    return [
      await render(createElement(ApplicantTable, props)),
      await render(createElement(InterviewCandidateTable, props)),
    ];
  }

  it("시간대가 없는 일시를 기존 화면 형식 그대로 한국 시간으로 표시한다", async () => {
    const value = "2026-03-15T00:05:00";
    const [applicants, candidates] = await renderAdminTables(value);

    expect(applicants).toContain("26. 03. 15. 00:05");
    expect(candidates).toContain("26.03.15 00:05");
    expect(formatDateTime(value)).toBe("2026. 03. 15. 00:05");
    expect(toLocalDateTimeInputValue(value)).toBe("2026-03-15T00:05");
    expect(await render(createElement(MaterialCard, { title: "", createdAt: value }))).toBe(
      "2026. 03. 15.",
    );
    const reservation = { slotId: 1, startAt: value, endAt: "2026-03-15T00:15:00" };
    const reserved = await render(createElement(ReservedSection, { reservation } as never));
    expect(reserved).toContain("3월 15일 (일)");
    expect(reserved).toContain("00:05-00:15");
  });

  it("UTC로 적힌 일정도 한국 날짜에 표시하고 수정 폼에 채운다", () => {
    expect(parseCalendarDateParts("2026-03-14T15:00:00Z")).toEqual({
      year: 2026,
      month: 3,
      day: 15,
    });
    expect(formatDateTimeInputValue("2026-03-14T15:00:00Z")).toBe("2026-03-15T00:00");
    expect(formatDateTimeRangeLabel("2026-03-14T14:00:00Z", "2026-03-14T15:00:00Z")).toBe(
      "3. 14 23:00 - 3. 15 00:00",
    );
  });

  it("새 글 표시 기간을 한국 시간으로 계산한다", () => {
    const now = new Date("2026-03-14T15:00:00Z");

    expect(isCommonSpaceNoticeNew("2026-03-08T00:00:00", now)).toBe(true);
    expect(isCommonSpaceNoticeNew("2026-03-07T23:59:59", now)).toBe(false);
    expect(isCommonSpaceNoticeNew("2026-03-15T00:00:00", now)).toBe(true);
    expect(isCommonSpaceNoticeNew("2026-03-15T00:00:01", now)).toBe(false);
  });

  it.each([
    ["2026-03-13T10:00:00", "3월 13일 10시"],
    ["2026-03-13T10:30:00", "3월 13일 10:30"],
    [null, "추후 공지"],
    ["  ", "추후 공지"],
    ["invalid", "-"],
    ["2026-02-30T10:00:00", "-"],
  ])("발표 시각 %j를 %s로 표시해 미정과 잘못된 값을 구분한다", async (docResultAt, expected) => {
    responses = {
      "/recruitments/active": { recruitmentId: 1 },
      "/recruitments/1": { generation: 14, docResultAt },
      "/me/recruitments/1/dashboard": { myApplication: null, documentResult: { visible: false } },
    };
    await render(createElement(ResultEntryPage));
    expect([...container.querySelectorAll("p")].map((element) => element.textContent)).toContain(
      `1차 발표 : ${expected}`,
    );
  });

  it.each(["0001-03-15", "0099-12-31", "2026-03-15"])(
    "%s 면접 슬롯도 달력 42칸을 채우고 그 날짜를 선택한다",
    async (day) => {
      responses["/recruitments/1/interview-slots"] = {
        canReserveInterview: true,
        slots: [
          { slotId: 1, startAt: `${day}T14:00:00`, endAt: `${day}T14:10:00`, capacity: 1, reservedCount: 0 },
        ],
      };
      const { slots } = await getInterviewSlots(1);
      const props = {
        slots,
        slotViewState: "SELECTABLE",
        reservation: null,
        isReloadingSlots: false,
        isReserving: false,
        reserveErrorMessage: "",
        reserveSuccessMessage: "",
        onReserve: async () => {},
        onRetryLoadSlots: async () => {},
      } as const;
      const text = await render(createElement(PassedSection, props));
      /** 일자 숫자만 적힌 달력 칸입니다. */
      const cells = [...container.querySelectorAll("button")].filter((button) =>
        /^\d{1,2}$/.test(button.textContent ?? ""),
      );

      expect(text).not.toContain("NaN");
      expect(text).toContain("14:00");
      expect(cells).toHaveLength(42);
      expect(cells.filter((cell) => !cell.disabled).map((cell) => cell.textContent)).toEqual([
        String(Number(day.slice(-2))),
      ]);
    },
  );

  it.each(["", null, "invalid", "2026-02-30T10:00:00"])(
    "%j는 Invalid Date나 보정된 날짜 대신 -로 표시한다",
    async (value) => {
      const text = value as string;
      const history = {
        applicationId: 1,
        recruitmentId: 1,
        generation: 14,
        applyPart: "FRONTEND",
        status: "SUBMITTED",
        submittedAt: value,
        updatedAt: value,
        portfolioUrl: "",
      };
      responses = {
        "/projects": [{ ...project, deadline: value }],
        "/projects/1": {
          ...project,
          projectId: 1,
          startDate: value,
          endDate: value,
          files: [],
          author: null,
        },
        "/projects/1/submit": { submitted: false },
        "/applications": { items: [history], page: {} },
      };
      /** 잘못된 값을 받은 각 화면의 전체 문구입니다. */
      const screens = [
        ...(await renderAdminTables(value)),
        await render(createElement(MaterialCard, { title: "", createdAt: text })),
        await render(createElement(AssignmentDetailSection, { partId: "all", assignmentId: 1 })),
        await render(createElement(MyAssignmentsTab, { user: USER })),
        await render(createElement(HistorySection, { onBack: () => {} })),
      ];

      expect(screens[2]).toBe("-");
      expect(screens[3]).toContain("-- - -");
      expect(screens[5]).toContain("14기");
      for (const screen of screens) {
        expect(screen).toContain("-");
        expect(screen).not.toMatch(/Invalid|NaN|invalid|2026-02-30|03\. 02|undefined/);
      }
      expect(formatDateTime(text)).toBe("-");
      expect(formatAssignmentDeadline(text)).toBe("마감 -");
      expect(toLocalDateTimeInputValue(text)).toBe("");
      expect(formatDateTimeRangeLabel(text, "2026-03-15T00:00:00")).toBe("- - 2026.03.15 00:00");
    },
  );
});
