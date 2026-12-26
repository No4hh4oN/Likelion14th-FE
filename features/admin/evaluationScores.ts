import { isAxiosError } from "axios";

/** 점수 API가 int32로 받는 값의 상한이며, 별도 만점이 없는 면접 점수의 허용 최댓값입니다. */
export const INT32_MAX_SCORE = 2_147_483_647;

/**
 * 내 점수 조회 상태입니다.
 * ready일 때만 저장할 수 있어야 조회하지 못한 기존 점수를 덮어쓰지 않습니다.
 */
export type MyScoreStatus = "loading" | "ready" | "failed";

/** 내 점수를 조회하지 못해 저장을 차단했을 때의 안내입니다. */
export const MY_SCORE_LOAD_ERROR =
  "내 평가 점수를 불러오지 못했습니다. 기존 점수가 덮어씌워지지 않도록 저장이 차단되었습니다.";

/** 운영진 전체 점수 현황을 조회하지 못했을 때의 안내입니다. */
export const SCORE_DETAIL_LOAD_ERROR = "운영진 점수 현황을 불러오지 못했습니다.";

/** 비어 있는 점수 입력이 있을 때의 안내입니다. */
const MISSING_SCORE_ERROR =
  "입력하지 않은 평가 문항이 있습니다. 모든 문항의 점수를 입력한 뒤 저장해 주세요.";

/** 정수가 아니거나 허용 범위를 벗어난 점수가 있을 때의 안내입니다. */
const INVALID_SCORE_ERROR = "점수는 허용 범위 안의 정수로 입력해 주세요.";

/** 평가 저장 권한이 없을 때의 안내입니다. */
const SAVE_FORBIDDEN_ERROR =
  "평가 점수를 저장할 권한이 없습니다. 입력한 내용은 화면에 유지됩니다.";

/** 서버가 실패 사유를 주지 않은 저장 오류의 안내입니다. */
const SAVE_FAILED_ERROR =
  "평가 점수 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.";

/**
 * 저장된 내 평가가 있는지 확인합니다.
 * exists가 없는 비정상 응답은 미평가로 간주하지 않고 조회 실패로 처리하도록 예외를 던집니다.
 *
 * @param response 내 점수 조회 응답
 * @returns 저장된 평가가 있으면 true, 아직 평가하지 않았으면 false
 */
export function hasSavedScore(response: { exists: boolean }): boolean {
  if (typeof response?.exists !== "boolean") {
    throw new Error("INVALID_MY_SCORE_RESPONSE");
  }

  return response.exists;
}

/**
 * 저장된 점수를 입력값으로 변환합니다. 점수가 없으면 0이 아니라 미입력으로 둡니다.
 *
 * @param score API가 반환한 점수
 * @returns 점수 입력란에 표시할 문자열 또는 미입력을 뜻하는 빈 문자열
 */
export function toScoreInput(score: number | null | undefined): string {
  return typeof score === "number" ? String(score) : "";
}

/**
 * 점수 입력값을 저장 가능한 정수로 변환합니다.
 * 소수, 음수, 지수 표기는 반올림하거나 보정하지 않고 거부합니다.
 *
 * @param value 입력란의 원본 문자열
 * @param maxScore 해당 문항의 허용 최대 점수
 * @returns 0 이상 maxScore 이하의 정수 또는 저장할 수 없는 값이면 null
 */
export function parseScoreInput(value: string, maxScore: number): number | null {
  if (!/^\d+$/.test(value)) return null;

  const score = Number(value);
  return score <= maxScore ? score : null;
}

/**
 * 저장을 막아야 하는 점수 입력이 있는지 검사합니다.
 *
 * @param inputs 저장할 모든 문항의 입력값과 허용 최대 점수
 * @returns 화면에 표시할 안내 또는 모두 저장 가능하면 null
 */
export function getScoreInputError(
  inputs: { value: string; maxScore: number }[],
): string | null {
  if (inputs.some(({ value }) => value === "")) return MISSING_SCORE_ERROR;

  return inputs.some(
    ({ value, maxScore }) => parseScoreInput(value, maxScore) === null,
  )
    ? INVALID_SCORE_ERROR
    : null;
}

/**
 * 응답 본문의 서버 메시지를 저장 실패 안내로 사용하고, 없으면 기본 안내를 반환합니다.
 * 프록시가 반환한 HTML이 노출되지 않도록 JSON 응답의 message만 사용합니다.
 *
 * @param data 저장 API가 반환한 응답 본문
 * @returns 서버 메시지 또는 기본 저장 실패 안내
 */
function getSaveFailureMessage(data: unknown): string {
  const message = (data as { message?: unknown } | null | undefined)?.message;
  return typeof message === "string" && message.trim().length > 0
    ? message
    : SAVE_FAILED_ERROR;
}

/**
 * HTTP 요청이 성공했더라도 서버가 저장 완료를 확인해 주었는지 검사합니다.
 *
 * @param response 평가 저장 응답
 * @returns ok가 true이면 null, 그 외에는 화면에 표시할 저장 실패 안내
 */
export function getScoreSaveResponseError(response: { ok: boolean }): string | null {
  return response?.ok === true ? null : getSaveFailureMessage(response);
}

/**
 * 평가 저장 요청에서 발생한 오류를 화면 안내로 변환합니다.
 *
 * @param error 저장 요청에서 발생한 원본 오류
 * @returns 권한 없음 안내, 서버 메시지, 기본 안내 중 하나
 */
export function getScoreSaveErrorMessage(error: unknown): string {
  if (!isAxiosError(error)) return SAVE_FAILED_ERROR;
  if (error.response?.status === 403) return SAVE_FORBIDDEN_ERROR;

  return getSaveFailureMessage(error.response?.data);
}
