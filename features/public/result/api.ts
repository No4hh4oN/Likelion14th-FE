import axios from "axios";
import {
  isTokenRefreshUnavailableError,
  TOKEN_REFRESH_UNAVAILABLE_MESSAGE,
} from "@/lib/authSession";
import { apiClient } from "@/lib/axios";
import { isValidKstDateTime, toKstTimestamp } from "@/lib/dateTime";
import type {
  ApplicationForResultResponse,
  DashboardForResultResponse,
  InterviewReservation,
  InterviewSlot,
  InterviewSlotsResponse,
  RecruitmentDetailResponse,
} from "./type";

/**
 * 면접 예약 실패를 화면 메시지로 매핑하기 위한 에러 코드입니다.
 */
export type InterviewReservationErrorCode =
  | "SLOT_UNAVAILABLE"
  | "RESERVATION_CLOSED"
  | "UNAUTHORIZED"
  | "UNKNOWN";

/**
 * 면접 예약 요청 실패를 분기 처리하기 위한 정규화된 에러 정보입니다.
 */
export type InterviewReservationErrorInfo = {
  code: InterviewReservationErrorCode;
  status: number | null;
  message: string | null;
};

/**
 * 모집 결과 페이지에서 사용할 모집 상세 정보를 조회합니다.
 *
 * @param recruitmentId 조회할 모집 ID
 * @returns 결과 공개/면접 선택 시각이 포함된 모집 상세 정보
 */
export async function getRecruitmentInfo(
  recruitmentId: number,
): Promise<RecruitmentDetailResponse> {
  const response = await apiClient.get<RecruitmentDetailResponse>(
    `/recruitments/${recruitmentId}`,
  );
  return response.data;
}

/**
 * 특정 지원서의 모집 ID와 상태를 조회합니다.
 *
 * @param applicationId 조회할 지원서 ID
 * @returns 결과 페이지 진입에 필요한 지원서 메타 정보
 */
export async function getApplicationForResult(
  applicationId: number,
): Promise<ApplicationForResultResponse> {
  try {
    const response = await apiClient.get<ApplicationForResultResponse>(
      `/applications/${applicationId}`,
    );
    return response.data;
  } catch (error) {
    // Some backend states return 500 for the detail endpoint. Fall back to the
    // caller's application list so result pages can still resolve recruitmentId.
    const fallbackResponse = await apiClient.get<{
      items?: Array<{
        applicationId: number;
        recruitmentId: number;
        status: string;
      }>;
    }>("/applications", {
      params: {
        size: 100,
      },
    });
    const matchedApplication = fallbackResponse.data.items?.find(
      (item) => item.applicationId === applicationId,
    );

    if (matchedApplication) {
      return {
        applicationId: matchedApplication.applicationId,
        recruitmentId: matchedApplication.recruitmentId,
        status: matchedApplication.status,
      };
    }

    throw error;
  }
}

/**
 * 결과 페이지에서 사용할 지원자 대시보드 정보를 조회합니다.
 *
 * @param recruitmentId 조회할 모집 ID
 * @returns 결과 공개 여부, 지원 상태, 예약 정보를 포함한 대시보드 응답
 */
export async function getDashboardForResult(
  recruitmentId: number,
): Promise<DashboardForResultResponse> {
  const response = await apiClient.get<DashboardForResultResponse>(
    `/me/recruitments/${recruitmentId}/dashboard`,
  );
  return response.data;
}

/**
 * 숫자 또는 숫자 문자열을 number로 변환합니다.
 *
 * @param value 서버 응답의 원시 값
 * @returns 유효한 숫자면 number, 아니면 null
 */
const toNumberOrNull = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
};

/**
 * 서버 에러 응답에서 사용자에게 그대로 보여 줄 수 있는 메시지를 추출합니다.
 * `Internal Server Error` 같은 상태 문구나 프록시의 HTML 본문이 화면에 노출되지 않도록
 * `message` 필드만 신뢰합니다.
 *
 * @param value 서버 응답 body
 * @returns 추출된 메시지, 없으면 null
 */
const getErrorMessage = (value: unknown): string | null => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const { message } = value as { message?: unknown };
  return typeof message === "string" && message.trim().length > 0
    ? message.trim()
    : null;
};

/**
 * Axios 에러를 면접 예약 화면에서 사용할 수 있는 형태로 정규화합니다.
 * 409는 메시지 내용과 무관하게 선착순 마감으로 봅니다. 본인의 기존 예약과 충돌한 경우는
 * 호출자가 대시보드를 재조회해 먼저 걸러야 합니다.
 * 세션 만료는 401, 토큰 갱신 일시 장애는 재시도 안내 메시지를 담은 UNKNOWN으로 구분합니다.
 *
 * @param error 예약 요청 중 발생한 예외
 * @returns 상태 코드와 메시지가 정리된 예약 에러 정보
 */
export const getInterviewReservationErrorInfo = (
  error: unknown,
): InterviewReservationErrorInfo => {
  if (!axios.isAxiosError(error)) {
    return {
      // Axios 오류가 아닌 기존 형식의 인증 만료 오류도 로그인 안내로 연결합니다.
      code:
        error instanceof Error && error.message === "UNAUTHORIZED"
          ? "UNAUTHORIZED"
          : "UNKNOWN",
      status: null,
      message: null,
    };
  }

  const status = error.response?.status ?? null;

  // 응답이 예약 API가 아니라 토큰 갱신 API의 것이므로 상태 코드로 예약 결과를 판정하지 않습니다.
  if (isTokenRefreshUnavailableError(error)) {
    return {
      code: "UNKNOWN",
      status,
      message: TOKEN_REFRESH_UNAVAILABLE_MESSAGE,
    };
  }

  const message = getErrorMessage(error.response?.data);
  const normalizedMessage = message?.toLowerCase() ?? "";

  if (status === 401) {
    return { code: "UNAUTHORIZED", status, message };
  }

  if (status === 409) {
    return { code: "SLOT_UNAVAILABLE", status, message };
  }

  // 서버 장애 문구(예: "Service unavailable")를 마감으로 오인하지 않도록 먼저 분리합니다.
  if (status === null || status >= 500) {
    return { code: "UNKNOWN", status, message };
  }

  if (
    normalizedMessage.includes("period") ||
    normalizedMessage.includes("window") ||
    normalizedMessage.includes("기간")
  ) {
    return { code: "RESERVATION_CLOSED", status, message };
  }

  if (
    normalizedMessage.includes("full") ||
    normalizedMessage.includes("capacity") ||
    normalizedMessage.includes("closed") ||
    normalizedMessage.includes("마감")
  ) {
    return { code: "SLOT_UNAVAILABLE", status, message };
  }

  return {
    code: "UNKNOWN",
    status,
    message,
  };
};

/**
 * 예약/슬롯 응답에서 공통으로 사용하는 예약 정보를 정규화합니다.
 * 일시를 해석할 수 없는 항목은 화면 포맷 중 오류를 일으키므로 제외합니다.
 *
 * @param value 서버에서 내려준 예약 응답 원본
 * @returns 화면에서 사용하는 예약 정보, 해석 불가 시 null
 */
const parseInterviewReservation = (value: unknown): InterviewReservation | null => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const record = value as Record<string, unknown>;
  const slotId = toNumberOrNull(record.slotId ?? record.id);
  const startAt =
    typeof record.startAt === "string"
      ? record.startAt
      : typeof record.startsAt === "string"
        ? record.startsAt
        : null;
  const endAt =
    typeof record.endAt === "string"
      ? record.endAt
      : typeof record.endsAt === "string"
        ? record.endsAt
        : null;
  const location = typeof record.location === "string" ? record.location : null;

  if (!slotId || !startAt || !endAt) {
    return null;
  }

  if (!isValidKstDateTime(startAt) || !isValidKstDateTime(endAt)) {
    return null;
  }

  return {
    slotId,
    startAt,
    endAt,
    location,
  };
};

/**
 * 슬롯 응답을 화면에서 쓰는 슬롯 타입으로 정규화합니다.
 * `available`, `capacity`, `reservedCount`를 이용해 비활성화 여부를 계산합니다.
 *
 * @param value 서버에서 내려준 슬롯 응답 원본
 * @returns 화면에서 사용하는 슬롯 정보, 해석 불가 시 null
 */
const parseInterviewSlot = (value: unknown): InterviewSlot | null => {
  const reservation = parseInterviewReservation(value);
  if (!reservation) {
    return null;
  }

  const record = value as Record<string, unknown>;
  const capacity = toNumberOrNull(record.capacity);
  const reservedCount = toNumberOrNull(record.reservedCount);
  const remainingCountByCapacity =
    typeof capacity === "number" && typeof reservedCount === "number"
      ? Math.max(capacity - reservedCount, 0)
      : null;
  const remainingCount =
    toNumberOrNull(
      record.remainingCount ?? record.availableCount ?? record.leftCount,
    ) ??
    remainingCountByCapacity ??
    null;

  const closedByField =
    typeof record.closed === "boolean"
      ? record.closed
      : typeof record.status === "string"
        ? record.status.toUpperCase() === "CLOSED"
        : false;
  const closedByAvailability =
    typeof record.available === "boolean" ? !record.available : false;
  const available =
    typeof record.available === "boolean"
      ? record.available
      : !(closedByField || (typeof remainingCount === "number" && remainingCount <= 0));

  const closed =
    closedByField ||
    closedByAvailability ||
    (typeof remainingCount === "number" && remainingCount <= 0);

  return {
    ...reservation,
    location: typeof record.location === "string" ? record.location : reservation.location ?? null,
    available,
    remainingCount,
    closed,
  };
};

/**
 * 슬롯 조회 응답을 명세(`InterviewSlotsResponse`) 기준으로 검증하고 화면용 타입으로 정규화합니다.
 * 형식이 다른 응답을 정상 빈 목록으로 오인하지 않도록 에러로 처리합니다.
 *
 * @param value 서버 응답 데이터
 * @returns 예약 가능 여부와 시간순으로 정렬된 슬롯 목록
 * @throws 필수 필드가 없거나 모든 슬롯을 해석할 수 없는 경우 에러
 */
const parseInterviewSlotsResponse = (value: unknown): InterviewSlotsResponse => {
  const record = (value ?? {}) as Record<string, unknown>;

  if (
    typeof record.canReserveInterview !== "boolean" ||
    !Array.isArray(record.slots)
  ) {
    throw new Error("INVALID_INTERVIEW_SLOTS_RESPONSE");
  }

  /** 해석할 수 없는 항목을 제외하고 시작 시각 순으로 정렬한 슬롯 목록입니다. */
  const slots = record.slots
    .map(parseInterviewSlot)
    .filter((slot): slot is InterviewSlot => slot !== null)
    .sort((a, b) => toKstTimestamp(a.startAt) - toKstTimestamp(b.startAt));

  if (record.slots.length > 0 && slots.length === 0) {
    throw new Error("INVALID_INTERVIEW_SLOTS_RESPONSE");
  }

  return {
    serverTime: typeof record.serverTime === "string" ? record.serverTime : null,
    canReserveInterview: record.canReserveInterview,
    slots,
  };
};

/**
 * 모집별 면접 슬롯 목록과 예약 가능 여부를 조회합니다.
 *
 * @param recruitmentId 조회할 모집 ID
 * @returns 예약 가능 여부와 시간순으로 정렬된 슬롯 목록
 * @throws 요청이 실패하거나 응답 형식이 명세와 다른 경우 에러
 */
export async function getInterviewSlots(
  recruitmentId: number,
): Promise<InterviewSlotsResponse> {
  const response = await apiClient.get<unknown>(
    `/recruitments/${recruitmentId}/interview-slots`,
  );
  return parseInterviewSlotsResponse(response.data);
}

/**
 * 선택한 슬롯으로 면접 예약을 확정합니다. 지원자가 직접 되돌릴 수 없는 요청이므로
 * 호출자는 사용자 확인을 거친 뒤 한 번만 호출해야 합니다.
 *
 * @param slotId 예약할 슬롯 ID
 * @returns 응답에 예약 정보가 있으면 예약 정보, 없으면 null
 * @throws 예약 요청이 실패한 경우 서버 응답을 담은 에러
 */
export async function reserveInterviewSlot(
  slotId: number,
): Promise<InterviewReservation | null> {
  const response = await apiClient.post<unknown>(
    `/interview-slots/${slotId}/reserve`,
  );
  const data = response.data as {
    myReservation?: unknown;
    reservation?: unknown;
  } | null;

  return (
    parseInterviewReservation(data) ??
    parseInterviewReservation(data?.myReservation) ??
    parseInterviewReservation(data?.reservation)
  );
}
