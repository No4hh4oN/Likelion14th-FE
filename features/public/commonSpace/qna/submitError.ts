import { isAxiosError } from "axios";
import { getUploadErrorMessage } from "@/lib/uploadValidation";

/**
 * 서버가 사용자에게 보여 줄 용도로 내려준 실패 사유를 꺼낸다.
 * 5xx 응답의 메시지는 내부 오류 내용일 수 있으므로 사용하지 않는다.
 *
 * @param error 등록 요청에서 발생한 예외
 * @returns 서버의 실패 사유. 없으면 빈 문자열
 */
function getServerMessage(error: unknown): string {
  if (!isAxiosError(error) || !error.response || error.response.status >= 500) {
    return "";
  }

  const message = (error.response.data as { message?: unknown } | null)
    ?.message;

  return typeof message === "string" ? message.trim() : "";
}

/**
 * 댓글·답변·질문 등록 실패를 권한 없음, 업로드 시간 초과, 서버 사유, 일반 실패로 구분해 안내한다.
 *
 * @param error 등록 요청에서 발생한 예외
 * @param messages 화면별 확정 문구. `forbidden`이 없으면 403도 서버 사유나 일반 실패로 안내한다.
 * @returns 화면에 표시할 문구
 */
export function getSubmitErrorMessage(
  error: unknown,
  messages: { forbidden?: string; fallback: string },
): string {
  if (
    messages.forbidden &&
    isAxiosError(error) &&
    error.response?.status === 403
  ) {
    return messages.forbidden;
  }

  return getUploadErrorMessage(
    error,
    getServerMessage(error) || messages.fallback,
  );
}
