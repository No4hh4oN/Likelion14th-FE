import { formatKst } from "@/lib/dateTime";

/** 아기사자 관리 화면에서 선택할 수 있는 API 트랙입니다. 배열 순서가 선택지 순서입니다. */
export const TRACK_OPTIONS = ["FRONTEND", "BACKEND", "AI_ML", "PM_DESIGN"] as const;

/**
 * 과제 생성/수정 화면에서 선택할 수 있는 API 트랙 옵션입니다.
 * COMMON은 공통공간 전체 과제를 의미합니다.
 */
export const PROJECT_TRACK_OPTIONS = ["COMMON", ...TRACK_OPTIONS] as const;

/**
 * 서버 일시를 아기사자 관리 화면의 `YYYY. MM. DD. HH:mm` 형식으로 표시합니다.
 *
 * @param value 서버에서 받은 일시
 * @returns 한국 시간 기준 문구. 해석할 수 없으면 `-`
 */
export function formatDateTime(value: string): string {
  return formatKst(value, "YYYY. MM. DD. HH:mm");
}

/**
 * 출석 저장 요청의 확인 시각을 만듭니다. 날짜는 선택한 출석일을, 시각은 한국 시간 기준 현재 시각을 씁니다.
 *
 * @param attendanceDate 출석일(`YYYY-MM-DD`)
 * @returns `YYYY.MM.DD.HH:mm` 형식의 확인 시각
 */
export function selectedDateCheckedAtString(attendanceDate: string): string {
  return `${attendanceDate.replace(/-/g, ".")}.${formatKst(new Date(), "HH:mm")}`;
}

/**
 * 서버 일시를 수정 폼의 datetime-local 입력값으로 변환합니다.
 *
 * @param value 서버에서 받은 일시
 * @returns 한국 시간 기준 `YYYY-MM-DDTHH:mm`. 해석할 수 없으면 입력란을 비우도록 빈 문자열
 */
export function toLocalDateTimeInputValue(value: string): string {
  return formatKst(value, "YYYY-MM-DDTHH:mm", "");
}

export function fromLocalDateTimeInputValue(value: string): string {
  if (!value) return "";

  return value.length === 16 ? `${value}:00` : value;
}

export function fileListToArray(fileList: FileList | null): File[] {
  if (!fileList) return [];
  return Array.from(fileList);
}

