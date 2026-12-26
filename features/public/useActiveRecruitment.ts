"use client";

import { useEffect, useState } from "react";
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
 * 타임존 오프셋/UTC 접미사가 있는 날짜 문자열 패턴입니다.
 */
const TIME_ZONE_SUFFIX_PATTERN = /(Z|[+-]\d{2}:\d{2})$/;

/**
 * setTimeout이 지원하는 최대 지연 시간(ms)입니다. 넘기면 즉시 실행되므로 나눠서 기다립니다.
 */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/**
 * 타임존이 없는 서버 날짜를 한국 시간으로 간주해 파싱합니다.
 *
 * @param value 서버에서 받은 날짜 문자열
 * @returns 타임스탬프(ms), 값이 없거나 형식이 잘못되면 NaN
 */
function parseKstDateTime(value: string | null | undefined) {
  if (!value) {
    return Number.NaN;
  }

  return Date.parse(
    TIME_ZONE_SUFFIX_PATTERN.test(value) ? value : `${value}+09:00`,
  );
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

/**
 * 활성 모집을 한 번 조회해 페이지 전체가 공유할 상태를 제공합니다.
 * 화면을 열어 둔 채 시작/마감 시각이 지나도 다시 판정합니다.
 * 섹션마다 호출하지 말고 페이지에서 한 번만 호출해 props로 전달합니다.
 *
 * @returns 현재 활성 모집 상태
 */
export function useActiveRecruitment(): RecruitmentStatus {
  const [status, setStatus] = useState<RecruitmentStatus>({ kind: "loading" });

  useEffect(() => {
    let isMounted = true;
    let timerId: number | undefined;

    /** 상태를 반영하고, 남은 시작/마감 시각 중 가장 이른 때에 재판정을 예약합니다. */
    const updateStatus = (recruitment: ActiveRecruitmentResponse | null) => {
      const now = Date.now();
      setStatus(resolveRecruitmentStatus(recruitment, now));

      const upcomingTimes = [recruitment?.startAt, recruitment?.endAt]
        .map(parseKstDateTime)
        .filter((time) => time > now);
      if (upcomingTimes.length > 0) {
        timerId = window.setTimeout(
          () => updateStatus(recruitment),
          Math.min(Math.min(...upcomingTimes) - now, MAX_TIMEOUT_MS),
        );
      }
    };

    getActiveRecruitment().then(
      (recruitment) => {
        if (isMounted) {
          updateStatus(recruitment);
        }
      },
      () => {
        if (isMounted) {
          setStatus({ kind: "error" });
        }
      },
    );

    return () => {
      isMounted = false;
      window.clearTimeout(timerId);
    };
  }, []);

  return status;
}
