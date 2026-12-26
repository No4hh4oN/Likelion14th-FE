import type {
  InterviewSlot,
  InterviewSlotsResponse,
  InterviewSlotViewState,
  ResultStatus,
} from "./type";

/**
 * 면접 일정을 선택할 수 없는 상태별 안내 문구입니다.
 */
export const INTERVIEW_SLOT_NOTICES: Record<
  Exclude<InterviewSlotViewState, "SELECTABLE">,
  string
> = {
  LOAD_FAILED:
    "면접 일정 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
  PERIOD_CLOSED: "현재는 면접 일정을 선택할 수 있는 기간이 아닙니다.",
  EMPTY: "현재 선택 가능한 면접 일정이 없습니다.",
};

/**
 * 지원자가 지금 선택할 수 있는 슬롯인지 판단합니다.
 *
 * @param slot 면접 슬롯 정보
 * @returns 마감되지 않았고 잔여 인원이 있으면 true
 */
export const isSelectableInterviewSlot = (slot: InterviewSlot): boolean =>
  slot.available &&
  !slot.closed &&
  (slot.remainingCount === null || slot.remainingCount > 0);

/**
 * 슬롯 조회 결과를 화면에서 구분해 안내할 상태로 변환합니다.
 *
 * @param interviewSlots 마지막으로 성공한 슬롯 조회 결과
 * @param hasLoadFailed 가장 최근 슬롯 조회가 실패했는지 여부
 * @returns 면접 일정 선택 영역의 표시 상태
 */
export const resolveInterviewSlotViewState = (
  interviewSlots: InterviewSlotsResponse | null,
  hasLoadFailed: boolean,
): InterviewSlotViewState => {
  if (hasLoadFailed || !interviewSlots) {
    return "LOAD_FAILED";
  }

  if (!interviewSlots.canReserveInterview) {
    return "PERIOD_CLOSED";
  }

  return interviewSlots.slots.some(isSelectableInterviewSlot)
    ? "SELECTABLE"
    : "EMPTY";
};

/**
 * 결과 페이지에서 유효한 지원 상태 목록입니다.
 */
const VALID_STATUSES: ResultStatus[] = [
  "DRAFT",
  "SUBMITTED",
  "DOC_FAILED",
  "DOC_PASSED",
  "FINAL_FAILED",
  "FINAL_PASSED",
];

/**
 * 서버에서 내려준 상태 문자열을 결과 페이지에서 사용하는 enum으로 정규화합니다.
 *
 * @param value 서버 응답의 상태 문자열
 * @returns 지원 상태로 해석 가능하면 정규화된 상태, 아니면 null
 */
export const normalizeStatus = (
  value: string | null | undefined,
): ResultStatus | null => {
  if (!value) {
    return null;
  }

  const normalized = value.toUpperCase();
  return VALID_STATUSES.includes(normalized as ResultStatus)
    ? (normalized as ResultStatus)
    : null;
};

/**
 * 문서 결과 문자열을 지원 상태 enum으로 변환합니다.
 *
 * @param value documentResult.result 원본 문자열
 * @returns 결과 상태로 해석 가능하면 정규화된 상태, 아니면 null
 */
export const parseStatusFromDocumentResult = (
  value: string | null | undefined,
): ResultStatus | null => {
  if (!value) {
    return null;
  }

  const normalized = value
    .toUpperCase()
    .trim()
    .replace(/\s+/g, "_")
    .replace(/-/g, "_");

  const normalizedAsStatus = normalizeStatus(normalized);
  if (normalizedAsStatus) {
    return normalizedAsStatus;
  }

  if (normalized.includes("FINAL") && normalized.includes("PASS")) {
    return "FINAL_PASSED";
  }

  if (normalized.includes("FINAL") && normalized.includes("FAIL")) {
    return "FINAL_FAILED";
  }

  if (normalized.includes("DOC") && normalized.includes("PASS")) {
    return "DOC_PASSED";
  }

  if (normalized.includes("DOC") && normalized.includes("FAIL")) {
    return "DOC_FAILED";
  }

  if (normalized === "PASS" || normalized === "PASSED") {
    return "DOC_PASSED";
  }

  if (normalized === "FAIL" || normalized === "FAILED") {
    return "DOC_FAILED";
  }

  return null;
};

/**
 * 대시보드, 지원서, 문서 결과 응답을 종합해 화면에 표시할 최종 상태를 결정합니다.
 *
 * @param params 상태 판정에 필요한 원본 값 묶음
 * @returns 화면 분기에 사용할 결과 상태
 */
export const resolveResultStatus = (params: {
  dashboardStatus: string | null | undefined;
  applicationStatus: ResultStatus | null;
  isDocumentResultVisible: boolean;
  documentResult: string | null | undefined;
}): ResultStatus | null => {
  const statusFromDashboard = normalizeStatus(params.dashboardStatus);
  if (statusFromDashboard) {
    return statusFromDashboard;
  }

  if (params.applicationStatus) {
    return params.applicationStatus;
  }

  if (!params.isDocumentResultVisible) {
    return null;
  }

  return parseStatusFromDocumentResult(params.documentResult);
};
