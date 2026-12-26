"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getActiveRecruitment } from "./home/api";
import type { ActiveRecruitmentResponse } from "./home/types";
import { isDocumentOpenPhase } from "./recruitmentPhase";

/**
 * 유효성이 확인된 서류 모집 기간입니다. 지원 가능 구간은 `start <= 현재 < end`입니다.
 */
export type RecruitmentPeriod = {
  /** 모집 시작 타임스탬프(ms) */
  start: number;
  /** 모집 마감 타임스탬프(ms)이며, 이 시각부터는 지원할 수 없음 */
  end: number;
  /** 지원 가능한 마지막 순간(ms)입니다. 0시 정각 마감이 다음 날로 표시되지 않도록 날짜 표시에 사용 */
  lastOpenAt: number;
};

/**
 * 공개 화면에서 구분해야 하는 활성 모집 상태입니다.
 *
 * - loading: 조회가 끝나지 않아 모집 여부를 아직 알 수 없음
 * - open: 유효한 일정 안에서 서류 모집 진행 중이며, 이때만 모집 문구와 지원 버튼을 노출할 수 있음
 * - closed: 진행 중인 모집이 없거나, 서류 모집 기간이 아니거나, 일정이 유효하지 않음
 * - error: 조회에 실패해 모집 여부를 단정할 수 없음
 */
export type RecruitmentStatus =
  | { kind: "loading" }
  | { kind: "open"; period: RecruitmentPeriod }
  | { kind: "closed" }
  | { kind: "error" };

/**
 * 활성 모집 상태를 페이지에서 내려받는 섹션의 공통 props입니다.
 */
export type RecruitmentStatusProps = {
  recruitmentStatus: RecruitmentStatus;
};

/**
 * 서류 모집 중이 아닐 때 메인과 FAQ가 똑같이 보여주는 확정 안내 문구입니다.
 */
export const RECRUITMENT_NOTICE = {
  closed: {
    title: "모집 기간이 아닙니다.",
    description:
      "현재 진행 중인 모집이 없습니다. 다음 기수 모집 일정이 열리면 이 화면에서 안내됩니다.",
  },
  error: {
    title: "모집 상태를 확인하지 못했습니다.",
    description: "잠시 후 다시 확인해 주세요.",
  },
} as const;

/**
 * 서버 날짜 문자열 패턴입니다. 초와 타임존은 생략할 수 있습니다.
 */
const DATE_TIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/;

/**
 * setTimeout이 지원하는 최대 지연 시간(ms)입니다. 넘기면 즉시 실행되므로 나눠서 기다립니다.
 */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/**
 * 타임존이 없는 서버 날짜를 한국 시간으로 간주해 파싱합니다.
 * Date.parse는 2월 30일을 3월 2일로 보정하므로, 실제로 존재하는 날짜와 시각인지 먼저 확인합니다.
 *
 * @param value 서버에서 받은 날짜 문자열
 * @returns 타임스탬프(ms), 값이 없거나 형식이 잘못됐거나 달력에 없는 날짜면 NaN
 */
function parseKstDateTime(value: string | null | undefined) {
  const match = value ? DATE_TIME_PATTERN.exec(value) : null;
  if (!match) {
    return Number.NaN;
  }

  const [text, year, month, day, hour, minute, second = "00", timeZone] = match;
  const calendarDate = new Date(
    Date.UTC(+year, +month - 1, +day, +hour, +minute, +second),
  );
  // 범위를 벗어난 값은 다음 단위로 넘어가므로 원래 값과 달라집니다.
  if (
    calendarDate.toISOString().slice(0, 19) !==
    `${year}-${month}-${day}T${hour}:${minute}:${second}`
  ) {
    return Number.NaN;
  }

  return Date.parse(timeZone ? text : `${text}+09:00`);
}

/**
 * 모집 일정이 유효한지 확인해 지원 가능 구간으로 변환합니다.
 *
 * @param startAt 모집 시작 시각
 * @param endAt 모집 마감 시각
 * @returns 모집 기간, 일정이 없거나 형식이 잘못됐거나 시작이 마감보다 빠르지 않으면 null
 */
function parseRecruitmentPeriod(
  startAt: string | null | undefined,
  endAt: string | null | undefined,
): RecruitmentPeriod | null {
  const start = parseKstDateTime(startAt);
  const end = parseKstDateTime(endAt);

  return start < end ? { start, end, lastOpenAt: end - 1 } : null;
}

/**
 * 타임스탬프를 한국 시간 기준 월/일/요일로 나눕니다.
 *
 * @param timestamp 변환할 타임스탬프(ms)
 * @returns 화면 문구 조합에 사용할 월, 일, 한 글자 요일
 */
export function getKstDateParts(timestamp: number) {
  const parts = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).formatToParts(timestamp);
  /** 지정한 종류의 날짜 조각을 찾습니다. */
  const getPart = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return {
    month: getPart("month"),
    day: getPart("day"),
    weekday: getPart("weekday"),
  };
}

/**
 * 모집 기간을 `2/27(금) - 3/12(목)` 형식으로 표시합니다.
 *
 * @param period 표시할 모집 기간
 * @returns 시작일과 지원 가능한 마지막 날로 만든 기간 문구
 */
export function formatRecruitmentPeriod(period: RecruitmentPeriod) {
  return [period.start, period.lastOpenAt]
    .map((timestamp) => {
      const { month, day, weekday } = getKstDateParts(timestamp);
      return `${month}/${day}(${weekday})`;
    })
    .join(" - ");
}

/**
 * 모집 응답과 현재 시각으로 화면에 표시할 상태를 판정합니다.
 * 서버 단계가 DOC_OPEN이어도 일정이 유효하지 않거나 기간 밖이면 모집 중으로 보지 않습니다.
 *
 * @param recruitment 활성 모집 응답, 진행 중인 모집이 없으면 null
 * @param now 판정 기준 시각(ms)
 * @returns 서류 모집 중이면 open, 아니면 closed
 */
function resolveRecruitmentStatus(
  recruitment: ActiveRecruitmentResponse | null,
  now: number,
): RecruitmentStatus {
  if (!recruitment || !isDocumentOpenPhase(recruitment.phaseType)) {
    return { kind: "closed" };
  }

  const period = parseRecruitmentPeriod(recruitment.startAt, recruitment.endAt);
  if (!period || now < period.start || now >= period.end) {
    return { kind: "closed" };
  }

  return { kind: "open", period };
}

/** 조회가 끝나기 전과 서버 렌더링에서 사용하는 상태 */
const LOADING_STATUS: RecruitmentStatus = { kind: "loading" };

/** 헤더와 본문이 함께 읽는 최신 모집 상태 */
let currentStatus: RecruitmentStatus = LOADING_STATUS;

/** 상태가 바뀔 때 다시 렌더링할 구독자 목록 */
const statusListeners = new Set<() => void>();

/** 가장 최근에 시작한 조회의 번호입니다. 이보다 오래된 조회 결과는 버립니다. */
let latestRequestId = 0;

/** 응답을 기다리는 조회를 시작한 화면 경로이며, 대기 중인 조회가 없으면 null */
let pendingPathname: string | null = null;

/** 다음 시작/마감 시각에 상태를 다시 판정하는 타이머 */
let boundaryTimerId: number | undefined;

/**
 * 공유 상태를 바꾸고 모든 구독자에게 알립니다.
 *
 * @param status 새 모집 상태
 */
function publishStatus(status: RecruitmentStatus) {
  currentStatus = status;
  statusListeners.forEach((listener) => listener());
}

/**
 * 모집 응답을 공유 상태에 반영하고, 남은 시작/마감 시각 중 가장 이른 때에 재판정을 예약합니다.
 *
 * @param recruitment 활성 모집 응답, 진행 중인 모집이 없으면 null
 */
function applyRecruitment(recruitment: ActiveRecruitmentResponse | null) {
  const now = Date.now();
  publishStatus(resolveRecruitmentStatus(recruitment, now));

  const upcomingTimes = [recruitment?.startAt, recruitment?.endAt]
    .map((value) => parseKstDateTime(value))
    .filter((time) => time > now);
  if (upcomingTimes.length > 0) {
    boundaryTimerId = window.setTimeout(
      () => applyRecruitment(recruitment),
      Math.min(Math.min(...upcomingTimes) - now, MAX_TIMEOUT_MS),
    );
  }
}

/**
 * 활성 모집을 새로 조회해 공유 상태를 갱신합니다.
 * 같은 화면에서 이미 조회 중이면 그 결과를 함께 기다리고, 화면을 이동했으면 새로 조회합니다.
 * 새 결과가 올 때까지는 직전 상태를 유지하며, 늦게 도착한 이전 조회 결과는 무시합니다.
 */
function refreshActiveRecruitment() {
  const { pathname } = window.location;
  if (pendingPathname === pathname) {
    return;
  }

  pendingPathname = pathname;
  latestRequestId += 1;
  const requestId = latestRequestId;

  /** 가장 최근 조회일 때만 결과를 반영하고 이전 응답의 재판정 예약을 취소합니다. */
  const settle = (applyResult: () => void) => {
    if (requestId !== latestRequestId) {
      return;
    }

    pendingPathname = null;
    window.clearTimeout(boundaryTimerId);
    applyResult();
  };

  getActiveRecruitment().then(
    (recruitment) => settle(() => applyRecruitment(recruitment)),
    () => settle(() => publishStatus({ kind: "error" })),
  );
}

/**
 * 공유 모집 상태의 변경을 구독합니다.
 *
 * @param listener 상태가 바뀔 때 호출할 함수
 * @returns 구독 해제 함수
 */
function subscribeStatus(listener: () => void) {
  statusListeners.add(listener);

  return () => {
    statusListeners.delete(listener);
  };
}

/**
 * 활성 모집 상태를 제공합니다. 마운트할 때마다 새로 조회하며, 결과는 화면에 있는 모든 사용처가 공유합니다.
 * 이동해도 유지되는 헤더와 새로 열린 본문이 항상 같은 상태를 표시하고,
 * 화면을 열어 둔 채 시작/마감 시각이 지나도 다시 판정합니다.
 *
 * @returns 현재 활성 모집 상태
 */
export function useActiveRecruitment(): RecruitmentStatus {
  const status = useSyncExternalStore(
    subscribeStatus,
    () => currentStatus,
    () => LOADING_STATUS,
  );

  useEffect(() => {
    refreshActiveRecruitment();
  }, []);

  return status;
}
