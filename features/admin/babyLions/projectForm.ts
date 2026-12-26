import type { ProjectTrack, SubmissionStatus } from "./types";
import { fromLocalDateTimeInputValue } from "./utils";

/** 과제 트랙 코드별 화면 표시 이름입니다. */
const PROJECT_TRACK_LABELS: Record<ProjectTrack, string> = {
  FRONTEND: "프론트엔드",
  BACKEND: "백엔드",
  AI_ML: "AI/ML",
  PM_DESIGN: "기획/디자인",
  COMMON: "공통",
};

/** 과제 상태 코드별 화면 표시 이름입니다. */
const PROJECT_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "진행 중",
  INACTIVE: "비활성",
  DELETED: "삭제됨",
};

/** 제출 상태 코드별 화면 표시 이름입니다. */
const SUBMISSION_STATUS_LABELS: Record<SubmissionStatus, string> = {
  NOT_SUBMITTED: "미제출",
  PENDING: "검토 대기",
  APPROVED: "승인",
  REJECTED: "반려",
};

/** 명세에 없는 코드가 내려왔을 때 영문 코드 대신 표시할 값입니다. */
const UNKNOWN_LABEL = "-";

/**
 * 과제 트랙 코드를 한글 라벨로 변환합니다.
 *
 * @param track API가 내려준 트랙. 트랙이 없는 과제는 공통 과제로 봅니다.
 * @returns 화면에 표시할 트랙 이름. 명세에 없는 코드는 "-"
 */
export function getProjectTrackLabel(track: ProjectTrack | null): string {
  return PROJECT_TRACK_LABELS[track ?? "COMMON"] ?? UNKNOWN_LABEL;
}

/**
 * 과제 상태 코드를 한글 라벨로 변환합니다.
 *
 * @param status API가 내려준 과제 상태
 * @returns 화면에 표시할 상태 이름. 정의하지 않은 코드는 "-"
 */
export function getProjectStatusLabel(status: string): string {
  return PROJECT_STATUS_LABELS[status] ?? UNKNOWN_LABEL;
}

/**
 * 제출 상태 코드를 한글 라벨로 변환합니다.
 *
 * @param status API가 내려준 제출 상태. 명세 변경 전 값인 SUBMITTED도 검토 대기로 처리합니다.
 * @returns 화면에 표시할 상태 이름. 명세에 없는 코드는 "-"
 */
export function getSubmissionStatusLabel(status: string): string {
  if (status === "SUBMITTED") return SUBMISSION_STATUS_LABELS.PENDING;

  return SUBMISSION_STATUS_LABELS[status as SubmissionStatus] ?? UNKNOWN_LABEL;
}

/**
 * datetime-local 입력값을 한국 시간 기준 시각으로 변환합니다.
 * 브라우저 시간대에 따라 기간 비교 결과가 달라지지 않도록 +09:00을 명시합니다.
 *
 * @param value datetime-local 입력값
 * @returns 밀리초 시각. 날짜로 해석할 수 없으면 NaN
 */
function parseKstInputTime(value: string): number {
  return Date.parse(`${fromLocalDateTimeInputValue(value)}+09:00`);
}

/**
 * 과제 마감일이 시작일보다 늦은지 검증합니다.
 *
 * @param startDate 시작일 datetime-local 입력값
 * @param endDate 마감일 datetime-local 입력값
 * @returns 저장을 차단할 안내 문구. 올바른 기간이면 null. 두 시각이 같거나 날짜가 유효하지 않아도 차단합니다.
 */
export function getProjectPeriodError(startDate: string, endDate: string): string | null {
  return parseKstInputTime(endDate) > parseKstInputTime(startDate)
    ? null
    : "마감일은 시작일 이후로 설정해 주세요.";
}

/**
 * 반려 평가에 사유가 입력됐는지 검증합니다.
 *
 * @param approved 승인 여부. 승인은 사유 없이 저장할 수 있습니다.
 * @param reason 입력한 사유. 공백만 있으면 비어 있는 것으로 봅니다.
 * @returns 저장을 차단할 안내 문구. 저장할 수 있으면 null
 */
export function getRejectReasonError(approved: boolean, reason: string): string | null {
  return approved || reason.trim().length > 0 ? null : "반려 사유를 입력해 주세요.";
}

/**
 * 첨부파일의 삭제 선택 여부를 뒤집습니다.
 *
 * @param fileIds 현재 삭제하기로 선택한 첨부파일 ID 목록
 * @param fileId 선택하거나 선택 해제할 첨부파일 ID
 * @returns 변경된 새 목록. 다른 파일의 선택 상태는 유지합니다.
 */
export function toggleFileId(fileIds: number[], fileId: number): number[] {
  return fileIds.includes(fileId)
    ? fileIds.filter((id) => id !== fileId)
    : [...fileIds, fileId];
}
