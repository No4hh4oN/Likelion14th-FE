/**
 * 지원 파트의 표기 방식입니다. 화면마다 문구가 달라 호출자가 기존 표기를 직접 지정합니다.
 * - `compact`: 지원자 상세의 붙여 쓴 영문 표기 (`AI/ML`, `PM/DESIGN`)
 * - `spaced`: 예비 합격자·면접 대상자 표의 띄어 쓴 영문 표기 (`AI / ML`, `PM / DESIGN`)
 * - `korean`: 서류 지원자 표의 한글 표기 (`프론트엔드`, `기획 / 디자인`)
 */
export type PartLabelStyle = "compact" | "spaced" | "korean";

/** 표기 방식별 파트 코드와 화면 문구입니다. */
const PART_LABELS: Record<PartLabelStyle, ReadonlyMap<string, string>> = {
  compact: new Map([
    ["FRONTEND", "FRONTEND"],
    ["BACKEND", "BACKEND"],
    ["AI_ML", "AI/ML"],
    ["PM_DESIGN", "PM/DESIGN"],
  ]),
  spaced: new Map([
    ["FRONTEND", "FRONTEND"],
    ["BACKEND", "BACKEND"],
    ["AI_ML", "AI / ML"],
    ["PM_DESIGN", "PM / DESIGN"],
  ]),
  korean: new Map([
    ["FRONTEND", "프론트엔드"],
    ["BACKEND", "백엔드"],
    ["AI_ML", "AI / ML"],
    ["PM_DESIGN", "기획 / 디자인"],
  ]),
};

/** 대문자 재적 상태 코드와 화면 문구입니다. */
const ENROLLMENT_LABELS: ReadonlyMap<string, string> = new Map([
  ["ENROLLED", "재학"],
  ["LEAVE", "휴학"],
  ["GRADUATED", "졸업"],
]);

/**
 * 지원 파트 코드를 화면 문구로 변환합니다.
 *
 * @param part API의 파트 코드. 대소문자를 구분합니다.
 * @param style 화면이 사용하는 표기 방식
 * @returns 파트 문구. 알 수 없는 코드는 원문 그대로
 */
export function formatPartLabel(part: string, style: PartLabelStyle): string {
  return PART_LABELS[style].get(part) ?? part;
}

/**
 * 재적 상태 코드를 화면 문구로 변환합니다.
 *
 * @param enrollment API의 재적 상태 코드. 대소문자를 구분하지 않습니다.
 * @returns 재적 상태 문구. 알 수 없는 코드는 원문 그대로, 값이 없으면 `-`
 */
export function formatEnrollmentLabel(enrollment?: string | null): string {
  return (
    ENROLLMENT_LABELS.get(enrollment?.toUpperCase?.() ?? "") ??
    enrollment ??
    "-"
  );
}

/**
 * 캘린더의 트랙 코드를 화면 문구로 변환합니다.
 *
 * @param track 일정의 트랙 코드 또는 전체 조회를 뜻하는 `ALL`
 * @returns `ALL`과 `COMMON`은 한글 문구, 파트 트랙은 코드 원문 그대로
 */
export function formatCalendarTrackLabel(track: string): string {
  if (track === "ALL") {
    return "전체 일정";
  }

  if (track === "COMMON") {
    return "공통 일정";
  }

  return track;
}
