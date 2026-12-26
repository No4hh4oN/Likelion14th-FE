"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { getActiveRecruitment } from "@/features/public/home/api";
import { getMyProfile } from "@/features/public/mypage/api";
import { getRecruitmentPhaseLabel } from "@/features/public/recruitmentPhase";
import { buildAuthRedirectUrl, isLoginRequired } from "@/lib/authRedirect";
import { getAccessToken } from "@/lib/axios";
import {
  getApplicationForResult,
  getDashboardForResult,
  getInterviewSlots,
  getInterviewReservationErrorInfo,
  getRecruitmentInfo,
  reserveInterviewSlot,
} from "./api";
import {
  INTERVIEW_SLOT_NOTICES,
  isSelectableInterviewSlot,
  normalizeStatus,
  resolveInterviewSlotViewState,
  resolveResultStatus,
} from "./status";
import type {
  DashboardForResultResponse,
  InterviewReservation,
  InterviewSlotsResponse,
  RecruitmentDetailResponse,
  ResultStatus,
} from "./type";
import FailedSection from "./sections/FailedSection";
import PassedSection from "./sections/PassedSection";
import FinalPassedSection from "./sections/FinalPassedSection";
import ReservedSection from "./sections/ReservedSection";

/**
 * 선착순 마감으로 예약이 실패했고 최신 슬롯 목록을 다시 불러왔을 때의 안내 문구입니다.
 */
const SLOT_UNAVAILABLE_MESSAGE =
  "선택한 면접 시간이 방금 마감되었습니다. 최신 일정을 다시 불러왔으니 다른 시간을 선택해 주세요.";

/**
 * 서버가 실패 사유를 내려주지 않았을 때 사용하는 기본 예약 실패 문구입니다.
 */
const RESERVE_FAILED_MESSAGE =
  "면접 예약 처리에 실패했습니다. 잠시 후 다시 시도해 주세요.";

/**
 * URL 쿼리의 지원서·모집 ID를 숫자로 변환합니다.
 *
 * @param value URLSearchParams에서 읽은 원본 ID 값
 * @returns 숫자로 해석할 수 있으면 ID, 아니면 null
 */
const parseIdParam = (value: string | null): number | null => {
  if (!value) {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * 없어도 결과를 보여줄 수 있는 보조 조회의 실패를 null로 바꿉니다.
 * 로그인이 필요한 실패는 감추지 않고 다시 던져 호출자가 로그인 안내로 처리하게 합니다.
 *
 * @param error 보조 조회에서 발생한 예외
 * @returns 일반 조회 실패이면 null
 * @throws 로그인이 필요한 실패이면 원래 예외
 */
const toNullUnlessLoginRequired = (error: unknown): null => {
  if (isLoginRequired(error, getAccessToken())) {
    throw error;
  }

  return null;
};

/**
 * URL 쿼리에서 조회 대상을 읽어 결과 화면을 렌더링합니다.
 * 조회 대상이 바뀌면 key로 본문을 새로 마운트해, 이전 모집의 상태가 남지 않게 합니다.
 *
 * @returns 요청한 지원서·모집의 결과 화면
 */
export default function ResultStatusPage() {
  const searchParams = useSearchParams();
  const requestedApplicationId = parseIdParam(
    searchParams.get("applicationId"),
  );
  const requestedRecruitmentId = parseIdParam(
    searchParams.get("recruitmentId"),
  );

  // 개발 편의를 위한 최종 합격 섹션 미리보기 기능
  const preview = searchParams.get("preview");
  const isPreviewFinalPassed =
    process.env.NODE_ENV === "development" && preview === "final-passed";

  if (isPreviewFinalPassed) {
    return <FinalPassedSection userName="홍길동" />;
  }

  return (
    <ResultStatusContent
      key={`${requestedRecruitmentId}:${requestedApplicationId}`}
      requestedApplicationId={requestedApplicationId}
      requestedRecruitmentId={requestedRecruitmentId}
    />
  );
}

/**
 * 결과 화면 본문이 조회 대상을 식별하기 위해 받는 props입니다.
 */
type ResultStatusContentProps = {
  /** 쿼리로 요청한 지원서 ID */
  requestedApplicationId: number | null;
  /** 쿼리로 요청한 모집 ID. 지원서 ID보다 우선합니다. */
  requestedRecruitmentId: number | null;
};

/**
 * 지원 결과를 조회해 상태별 화면을 보여주고, 서류 합격자의 면접 예약 흐름을 관리합니다.
 * 한 번 마운트되면 하나의 조회 대상만 다루므로, 호출자는 대상별로 다른 key를 지정해야 합니다.
 *
 * @param props 조회할 지원서·모집 ID
 * @returns 지원 결과 상태에 맞는 화면
 */
function ResultStatusContent({
  requestedApplicationId,
  requestedRecruitmentId,
}: ResultStatusContentProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isLoading, setIsLoading] = useState(true);
  /** 토큰이 없거나 세션이 만료되어 결과 대신 로그인 안내를 보여야 하는지 여부입니다. */
  const [needsLogin, setNeedsLogin] = useState(false);
  const [loadErrorMessage, setLoadErrorMessage] = useState("");
  const [status, setStatus] = useState<ResultStatus | null>(null);
  const [targetRecruitmentId, setTargetRecruitmentId] = useState<number | null>(
    null,
  );
  const [recruitmentInfo, setRecruitmentInfo] =
    useState<RecruitmentDetailResponse | null>(null);
  const [dashboard, setDashboard] = useState<DashboardForResultResponse | null>(
    null,
  );
  /** 마지막으로 성공한 슬롯 조회 결과입니다. 이후 조회가 실패해도 예약 장소 확인용으로 유지합니다. */
  const [interviewSlots, setInterviewSlots] =
    useState<InterviewSlotsResponse | null>(null);
  /** 가장 최근 슬롯 조회의 실패 여부입니다. 정상 빈 목록과 구분하는 기준입니다. */
  const [hasSlotLoadFailed, setHasSlotLoadFailed] = useState(false);
  /** 다시 시도로 슬롯을 불러오는 중인지 여부입니다. 재시도 버튼의 중복 클릭을 막습니다. */
  const [isReloadingSlots, setIsReloadingSlots] = useState(false);
  const [userName, setUserName] = useState("");
  /** 예약 요청부터 최신 상태 재조회까지 진행 중인지 여부입니다. */
  const [isReserving, setIsReserving] = useState(false);
  /** 렌더링 전에 연속으로 들어온 확정 요청까지 막기 위한 동기 잠금입니다. */
  const isReservingRef = useRef(false);
  /**
   * 가장 최근에 시작한 요청의 순번입니다. 새 요청이 시작되거나 화면이 사라지면 증가해,
   * 이전 요청의 늦은 응답을 구분할 수 있게 합니다.
   */
  const requestSequenceRef = useRef(0);
  const [reserveErrorMessage, setReserveErrorMessage] = useState("");
  const [reserveSuccessMessage, setReserveSuccessMessage] = useState("");

  /**
   * 새 요청의 순번을 발급하고, 응답 시점에 이 요청이 아직 유효한지 확인하는 함수를 돌려줍니다.
   *
   * @returns 이후 다른 요청이 시작되었거나 화면이 사라졌으면 true를 반환하는 함수
   */
  const beginRequest = () => {
    requestSequenceRef.current += 1;
    const sequence = requestSequenceRef.current;
    return () => sequence !== requestSequenceRef.current;
  };

  useEffect(() => {
    const isStale = beginRequest();

    /** 조회 대상의 결과를 불러오고, 로그인이 필요한 상태와 일반 조회 실패를 나눠 처리합니다. */
    const loadResultData = async () => {
      if (!getAccessToken()) {
        setNeedsLogin(true);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setNeedsLogin(false);
      setLoadErrorMessage("");
      setReserveErrorMessage("");
      setReserveSuccessMessage("");

      try {
        let recruitmentId: number | null = requestedRecruitmentId;
        let statusFromApplication: ResultStatus | null = null;

        if (!recruitmentId && requestedApplicationId) {
          const application = await getApplicationForResult(
            requestedApplicationId,
          );
          recruitmentId = application.recruitmentId;
          statusFromApplication = normalizeStatus(application.status);
        }

        if (!recruitmentId) {
          const activeRecruitment = await getActiveRecruitment();
          recruitmentId = activeRecruitment?.recruitmentId ?? null;
        }

        if (!recruitmentId) {
          throw new Error("NO_RECRUITMENT");
        }

        const [nextRecruitmentInfo, nextDashboard, nextProfile] =
          await Promise.all([
            getRecruitmentInfo(recruitmentId),
            getDashboardForResult(recruitmentId),
            getMyProfile().catch(toNullUnlessLoginRequired),
          ]);

        const resolvedStatus = resolveResultStatus({
          dashboardStatus: nextDashboard.myApplication?.status,
          applicationStatus: statusFromApplication,
          isDocumentResultVisible:
            nextDashboard.documentResult.visible === true,
          documentResult: nextDashboard.documentResult.result,
        });

        /** 서류 합격자만 조회하는 슬롯 목록입니다. 실패(null)는 빈 목록과 구분해 재시도로 안내합니다. */
        const nextInterviewSlots =
          resolvedStatus === "DOC_PASSED"
            ? await getInterviewSlots(recruitmentId).catch(
                toNullUnlessLoginRequired,
              )
            : null;

        if (isStale()) {
          return;
        }

        setTargetRecruitmentId(recruitmentId);
        setRecruitmentInfo(nextRecruitmentInfo);
        setDashboard(nextDashboard);
        setUserName(nextProfile?.homepage?.name?.trim() ?? "");
        setStatus(resolvedStatus);
        setInterviewSlots(nextInterviewSlots);
        setHasSlotLoadFailed(
          resolvedStatus === "DOC_PASSED" && nextInterviewSlots === null,
        );
      } catch (error) {
        if (isStale()) {
          return;
        }

        if (isLoginRequired(error, getAccessToken())) {
          setNeedsLogin(true);
          return;
        }

        const maybeMessage =
          error instanceof Error && error.message === "NO_RECRUITMENT"
            ? "조회 가능한 모집 결과가 없습니다."
            : "결과 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 보시거나 운영진에게 문의 바랍니다.";

        setLoadErrorMessage(maybeMessage);
      } finally {
        if (!isStale()) {
          setIsLoading(false);
        }
      }
    };

    void loadResultData();

    return () => {
      // 언마운트 이후 도착하는 조회·재시도·예약 응답을 모두 무효화합니다.
      requestSequenceRef.current += 1;
    };
  }, [requestedApplicationId, requestedRecruitmentId]);

  const reservation: InterviewReservation | null =
    dashboard?.interview?.myReservation ?? null;
  /** 예약 완료 화면에 표시할 장소입니다. 슬롯 목록의 장소를 예약 응답보다 우선합니다. */
  const reservationLocation = useMemo(() => {
    if (!reservation) {
      return null;
    }

    const matchedSlot = interviewSlots?.slots.find(
      (slot) => slot.slotId === reservation.slotId,
    );
    return matchedSlot?.location ?? reservation.location ?? null;
  }, [reservation, interviewSlots]);
  const hasDashboardApplication = dashboard?.myApplication != null;
  /** 조회 실패, 기간 아님, 빈 목록, 선택 가능 중 현재 면접 일정 영역의 상태입니다. */
  const slotViewState = resolveInterviewSlotViewState(
    interviewSlots,
    hasSlotLoadFailed,
  );
  const isFinalResultStatus =
    status === "FINAL_FAILED" || status === "FINAL_PASSED";
  const isResultVisible =
    dashboard?.documentResult.visible === true || isFinalResultStatus;

  /**
   * 대시보드와 슬롯 목록을 다시 조회해 최신 예약 상태를 반영합니다.
   * 하나라도 로그인이 필요한 실패이면 결과를 반영하지 않고 로그인 안내로 전환합니다.
   *
   * @param recruitmentId 조회할 모집 ID
   * @returns 각각의 최신 조회 결과(실패한 항목은 null), 응답이 무효화되었거나 로그인이 필요하면 null
   */
  const refreshInterviewState = async (recruitmentId: number) => {
    const isStale = beginRequest();
    const [dashboardResult, slotsResult] = await Promise.allSettled([
      getDashboardForResult(recruitmentId),
      getInterviewSlots(recruitmentId),
    ]);

    if (isStale()) {
      return null;
    }

    if (
      [dashboardResult, slotsResult].some(
        (result) =>
          result.status === "rejected" &&
          isLoginRequired(result.reason, getAccessToken()),
      )
    ) {
      setNeedsLogin(true);
      return null;
    }

    const nextDashboard =
      dashboardResult.status === "fulfilled" ? dashboardResult.value : null;
    /** 재조회한 슬롯 목록입니다. 조회에 실패하면 null입니다. */
    const nextInterviewSlots =
      slotsResult.status === "fulfilled" ? slotsResult.value : null;

    if (nextDashboard) {
      setDashboard(nextDashboard);
      setStatus(
        resolveResultStatus({
          dashboardStatus: nextDashboard.myApplication?.status,
          // 이전 합격 상태가 최신 응답을 덮어쓰지 않도록 대시보드 값만으로 판정합니다.
          applicationStatus: null,
          isDocumentResultVisible:
            nextDashboard.documentResult.visible === true,
          documentResult: nextDashboard.documentResult.result,
        }),
      );
    }

    if (nextInterviewSlots) {
      setInterviewSlots(nextInterviewSlots);
    }
    setHasSlotLoadFailed(nextInterviewSlots === null);

    return {
      nextDashboard,
      nextInterviewSlots,
    };
  };

  /**
   * 슬롯 조회 실패 화면에서 일정을 다시 불러옵니다.
   * 결과를 알 수 없는 예약 요청이 실제로는 성공했을 수 있어 대시보드도 함께 조회합니다.
   */
  const handleRetryLoadSlots = async () => {
    if (!targetRecruitmentId || isReloadingSlots || isReserving) {
      return;
    }

    setIsReloadingSlots(true);
    setReserveErrorMessage("");
    setReserveSuccessMessage("");

    await refreshInterviewState(targetRecruitmentId);
    setIsReloadingSlots(false);
  };

  /**
   * 사용자가 확인 모달에서 확정한 슬롯을 예약하고, 결과와 관계없이 최신 상태를 다시 조회합니다.
   *
   * @param slotId 확정한 슬롯 ID
   */
  const handleReserveInterview = async (slotId: number) => {
    if (
      !targetRecruitmentId ||
      isReservingRef.current ||
      slotViewState !== "SELECTABLE" ||
      reservation
    ) {
      return;
    }

    const isStale = beginRequest();
    isReservingRef.current = true;
    setIsReserving(true);
    setReserveErrorMessage("");
    setReserveSuccessMessage("");

    try {
      const nextReservation = await reserveInterviewSlot(slotId);

      if (isStale()) {
        return;
      }

      const refreshed = await refreshInterviewState(targetRecruitmentId);
      if (!refreshed) {
        return;
      }

      const { nextDashboard } = refreshed;

      if (nextReservation) {
        setDashboard((currentDashboard) =>
          currentDashboard
            ? {
                ...currentDashboard,
                interview: {
                  ...currentDashboard.interview,
                  myReservation:
                    currentDashboard.interview.myReservation ?? nextReservation,
                },
              }
            : currentDashboard,
        );
      }

      const hasReservationAfterSuccess =
        nextDashboard?.interview?.myReservation != null ||
        nextReservation != null;

      if (!hasReservationAfterSuccess) {
        setReserveSuccessMessage(
          "면접 일정 요청은 접수되었습니다. 예약 상태를 다시 확인해 주세요.",
        );
        return;
      }

      setReserveSuccessMessage("면접 일정이 확정되었습니다.");
    } catch (error) {
      if (isStale()) {
        return;
      }

      const errorInfo = getInterviewReservationErrorInfo(error);
      const refreshed = await refreshInterviewState(targetRecruitmentId);
      if (!refreshed) {
        return;
      }

      const { nextDashboard, nextInterviewSlots } = refreshed;
      const latestReservation = nextDashboard?.interview?.myReservation ?? null;

      if (latestReservation) {
        setReserveErrorMessage("");
        setReserveSuccessMessage(
          "면접 일정이 이미 확정되어 예약 완료 상태로 반영했습니다.",
        );
        return;
      }

      /** 예약을 시도하는 사이 선택 가능 기간이 끝났는지 여부입니다. */
      const isPeriodClosed =
        nextInterviewSlots?.canReserveInterview === false ||
        errorInfo.code === "RESERVATION_CLOSED";
      /** 재조회한 목록에서 찾은, 방금 예약을 시도한 슬롯입니다. */
      const attemptedSlot = nextInterviewSlots?.slots.find(
        (slot) => slot.slotId === slotId,
      );
      /**
       * 다른 지원자가 먼저 예약해 마감되었는지 여부입니다.
       * 대시보드 조회까지 실패했다면 본인 예약으로 찬 자리일 수 있어 마감으로 단정하지 않습니다.
       */
      const isSlotUnavailable =
        errorInfo.code === "SLOT_UNAVAILABLE" ||
        (nextDashboard !== null &&
          attemptedSlot !== undefined &&
          !isSelectableInterviewSlot(attemptedSlot));

      /** 화면에 표시할 실패 안내입니다. 서버 메시지를 우선하고, 없으면 기본 문구를 사용합니다. */
      let nextErrorMessage = errorInfo.message ?? RESERVE_FAILED_MESSAGE;

      if (errorInfo.code === "UNAUTHORIZED") {
        nextErrorMessage =
          "로그인 정보가 만료되었습니다. 다시 로그인한 뒤 시도해 주세요.";
      } else if (isPeriodClosed) {
        nextErrorMessage = INTERVIEW_SLOT_NOTICES.PERIOD_CLOSED;
      } else if (isSlotUnavailable && nextInterviewSlots) {
        // 마감 문구는 최신 목록을 불러왔다고 안내하므로 재조회에 성공했을 때만 사용합니다.
        nextErrorMessage = SLOT_UNAVAILABLE_MESSAGE;
      }

      setReserveErrorMessage(nextErrorMessage);
    } finally {
      isReservingRef.current = false;
      setIsReserving(false);
    }
  };

  if (isLoading) {
    return (
      <section className="min-h-screen bg-background px-4 pt-28 text-white lg:px-6">
        <div className="mx-auto w-full max-w-[820px] rounded-[14px] bg-[#343740] px-8 py-10 text-center text-[20px]">
          결과 정보를 불러오는 중입니다.
        </div>
      </section>
    );
  }

  if (needsLogin) {
    return (
      <section className="min-h-screen bg-background px-4 pt-28 text-white lg:px-6">
        <div className="mx-auto w-full max-w-[980px] break-keep rounded-[16px] bg-[#343740] px-8 py-12 text-center">
          <h2 className="text-[30px] font-bold text-main-3 lg:text-[44px]">
            로그인이 필요합니다.
          </h2>
          <p className="mt-4 text-[18px] text-white/80 lg:text-[24px]">
            지원 결과를 확인하려면 먼저 로그인해 주세요.
          </p>
          <Link
            href={buildAuthRedirectUrl(`${pathname}?${searchParams}`)}
            className="mt-8 inline-flex h-[56px] items-center justify-center rounded-full bg-main-1 px-8 text-[18px] font-semibold text-white"
          >
            로그인하러 가기
          </Link>
        </div>
      </section>
    );
  }

  if (loadErrorMessage) {
    return (
      <section className="min-h-screen bg-background px-4 pt-28 text-white lg:px-6">
        <div className="mx-auto w-full max-w-[820px] rounded-[14px] bg-[#343740] px-8 py-10 text-center">
          <p className="text-[20px] text-[#FFD5D9]">{loadErrorMessage}</p>
          <Link
            href="/"
            className="mt-8 inline-flex h-[56px] items-center justify-center rounded-full bg-main-1 px-8 text-[18px] font-semibold text-white"
          >
            메인으로 이동
          </Link>
        </div>
      </section>
    );
  }

  if (!hasDashboardApplication && status === null) {
    return (
      <section className="min-h-screen bg-background px-4 pt-28 text-white lg:px-6">
        <div className="mx-auto w-full max-w-[980px] rounded-[16px] bg-[#343740] px-8 py-12 text-center">
          <h2 className="text-[30px] font-bold text-main-3 lg:text-[44px]">
            지원 내역이 없습니다
          </h2>
          <p className="mt-4 text-[18px] text-white/80 lg:text-[24px]">
            해당 모집에 제출된 지원서를 먼저 작성해 주세요.
          </p>
          <Link
            href="/14/apply"
            className="mt-8 inline-flex h-[56px] items-center justify-center rounded-full bg-main-1 px-8 text-[18px] font-semibold text-white"
          >
            지원하러 가기
          </Link>
        </div>
      </section>
    );
  }

  if (!isResultVisible) {
    return (
      <section className="min-h-screen bg-background px-4 pt-28 text-white lg:px-6">
        <div className="mx-auto w-full max-w-[980px] rounded-[16px] bg-[#343740] px-8 py-12 text-center">
          <h2 className="text-[30px] font-bold text-main-3 lg:text-[44px]">
            결과 확인 준비중
          </h2>
          <p className="mt-4 text-[18px] text-white/80 lg:text-[24px]">
            아직 결과 발표 전입니다.
          </p>
          {recruitmentInfo?.phaseType && (
            <p className="mt-3 text-[14px] text-white/55 lg:text-[16px]">
              현재 모집 단계:{" "}
              {getRecruitmentPhaseLabel(recruitmentInfo.phaseType)}
            </p>
          )}
        </div>
      </section>
    );
  }

  if (status === "DOC_FAILED") {
    return <FailedSection stage="DOCUMENT" userName={userName} />;
  }

  if (status === "FINAL_FAILED") {
    return <FailedSection stage="FINAL" userName={userName} />;
  }

  if (status === "DOC_PASSED") {
    if (reservation) {
      return (
        <ReservedSection
          reservation={reservation}
          location={reservationLocation}
        />
      );
    }

    return (
      <PassedSection
        userName={userName}
        slots={interviewSlots?.slots ?? []}
        slotViewState={slotViewState}
        reservation={reservation}
        isReloadingSlots={isReloadingSlots}
        isReserving={isReserving}
        reserveErrorMessage={reserveErrorMessage}
        reserveSuccessMessage={reserveSuccessMessage}
        onReserve={handleReserveInterview}
        onRetryLoadSlots={handleRetryLoadSlots}
      />
    );
  }

  if (status === "FINAL_PASSED") {
    return <FinalPassedSection userName={userName} />;
  }

  return (
    <section className="min-h-screen bg-background px-4 pt-28 text-white lg:px-6">
      <div className="mx-auto w-full max-w-[980px] rounded-[16px] bg-[#343740] px-8 py-12 text-center">
        <h2 className="text-[30px] font-bold text-main-3 lg:text-[44px]">
          결과 정보를 확인할 수 없습니다
        </h2>
        <p className="mt-4 text-[18px] text-white/80 lg:text-[24px]">
          잠시 후 다시 시도해 보시거나 운영진에게 문의 바랍니다.
        </p>
      </div>
    </section>
  );
}
