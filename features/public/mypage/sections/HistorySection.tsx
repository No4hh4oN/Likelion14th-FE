"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { isFinalResultPhase } from "@/features/public/recruitmentPhase";
import { formatKst, toKstTimestamp } from "@/lib/dateTime";
import {
  getDashboard,
  getMyApplicationHistory,
  getRecruitmentDetail,
} from "../api";
import type {
  ApplicationHistoryItem,
  DashboardItem,
  RecruitmentDetailItem,
} from "../types";
import ActionButton from "../components/ActionButton";

type HistorySectionProps = {
  onBack: () => void;
};

type HistoryDisplayStage = "DOCUMENT" | "INTERVIEW";

type HistoryDisplayRow = {
  record: ApplicationHistoryItem;
  stage: HistoryDisplayStage;
};

/**
 * 지원 이력의 일시를 표의 `YY.MM.DD HH:mm` 형식으로 표시합니다.
 *
 * @param value 서버에서 받은 일시
 * @returns 한국 시간 기준 문구. 비어 있거나 해석할 수 없으면 `-`
 */
const formatDateTime = (value: string | null | undefined) =>
  formatKst(value, "YY.MM.DD HH:mm");

export default function HistorySection({ onBack }: HistorySectionProps) {
  const router = useRouter();
  const historyTableScrollRef = useRef<HTMLDivElement | null>(null);
  const [historyItems, setHistoryItems] = useState<ApplicationHistoryItem[]>(
    [],
  );
  const [dashboardByRecruitment, setDashboardByRecruitment] = useState<
    Record<number, DashboardItem>
  >({});
  const [recruitmentDetailById, setRecruitmentDetailById] = useState<
    Record<number, RecruitmentDetailItem>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [isHistoryTableScrollable, setIsHistoryTableScrollable] =
    useState(false);
  const [hasScrolledHistoryTable, setHasScrolledHistoryTable] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const fetchHistory = async () => {
      setIsLoading(true);
      setErrorMessage("");
      setDashboardByRecruitment({});
      setRecruitmentDetailById({});

      try {
        const response = await getMyApplicationHistory();

        if (!isMounted) {
          return;
        }

        const items = response.items ?? [];
        setHistoryItems(items);

        const recruitmentIds = Array.from(
          new Set(items.map((item) => item.recruitmentId)),
        );

        if (recruitmentIds.length === 0) {
          setDashboardByRecruitment({});
          return;
        }

        const detailResults = await Promise.allSettled(
          recruitmentIds.map(async (recruitmentId) => ({
            recruitmentId,
            recruitmentDetail: await getRecruitmentDetail(recruitmentId),
          })),
        );

        const dashboardResults = await Promise.allSettled(
          recruitmentIds.map(async (recruitmentId) => ({
            recruitmentId,
            dashboard: await getDashboard(recruitmentId),
          })),
        );

        if (!isMounted) {
          return;
        }

        const nextDashboardByRecruitment: Record<number, DashboardItem> = {};
        const nextRecruitmentDetailById: Record<number, RecruitmentDetailItem> =
          {};
        detailResults.forEach((result) => {
          if (result.status === "fulfilled") {
            nextRecruitmentDetailById[result.value.recruitmentId] =
              result.value.recruitmentDetail;
          }
        });
        dashboardResults.forEach((result) => {
          if (result.status === "fulfilled") {
            nextDashboardByRecruitment[result.value.recruitmentId] =
              result.value.dashboard;
          }
        });

        setDashboardByRecruitment(nextDashboardByRecruitment);
        setRecruitmentDetailById(nextRecruitmentDetailById);
      } catch {
        if (!isMounted) {
          return;
        }

        setErrorMessage(
          "지원 내역을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.",
        );
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    fetchHistory();

    return () => {
      isMounted = false;
    };
  }, []);

  /** 임시저장을 제외하고 최근에 수정한 순서로 정렬한 지원 이력입니다. */
  const visibleRecords = useMemo(() => {
    return historyItems
      .filter((item) => item.status !== "DRAFT")
      .sort((a, b) => toKstTimestamp(b.updatedAt, 0) - toKstTimestamp(a.updatedAt, 0));
  }, [historyItems]);

  const getDashboardForRecord = (record: ApplicationHistoryItem) =>
    dashboardByRecruitment[record.recruitmentId];

  const getRecruitmentDetailForRecord = (record: ApplicationHistoryItem) =>
    recruitmentDetailById[record.recruitmentId];

  const getNormalizedStatus = (record: ApplicationHistoryItem) => {
    const dashboard = getDashboardForRecord(record);
    return String(
      dashboard?.myApplication.status ?? record.status,
    ).toUpperCase();
  };

  const getInterviewReservation = (record: ApplicationHistoryItem) =>
    getDashboardForRecord(record)?.interview?.myReservation;

  const formatInterviewDateTime = (record: ApplicationHistoryItem) => {
    const reservation = getInterviewReservation(record);
    if (!reservation?.startAt) {
      return "-";
    }

    return formatDateTime(reservation.startAt);
  };

  const displayRows = useMemo<HistoryDisplayRow[]>(() => {
    return visibleRecords.flatMap((record) => {
      const rows: HistoryDisplayRow[] = [{ record, stage: "DOCUMENT" }];
      const reservation =
        dashboardByRecruitment[record.recruitmentId]?.interview?.myReservation;

      if (reservation?.startAt) {
        rows.push({ record, stage: "INTERVIEW" });
      }

      return rows;
    });
  }, [visibleRecords, dashboardByRecruitment]);

  useEffect(() => {
    const scrollContainer = historyTableScrollRef.current;

    if (!scrollContainer) {
      return;
    }

    const updateScrollability = () => {
      setIsHistoryTableScrollable(
        scrollContainer.scrollWidth > scrollContainer.clientWidth + 4,
      );
    };

    const handleScroll = () => {
      if (scrollContainer.scrollLeft > 4) {
        setHasScrolledHistoryTable(true);
      }
    };

    updateScrollability();
    handleScroll();

    scrollContainer.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", updateScrollability);

    return () => {
      scrollContainer.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", updateScrollability);
    };
  }, [displayRows.length, errorMessage, isLoading]);

  const shouldShowScrollHint =
    isHistoryTableScrollable && !hasScrolledHistoryTable;

  /**
   * 지원 이력 한 줄에 수정 버튼과 결과 확인 버튼을 표시할지 판단합니다.
   *
   * @param record 확인할 지원 이력
   * @param stage 서류 줄인지 면접 줄인지 여부
   * @returns 버튼별 표시 여부. 발표 시각이나 서버 시각을 해석할 수 없으면 발표 전으로 봅니다.
   */
  const getActionVisibility = (
    record: ApplicationHistoryItem,
    stage: HistoryDisplayStage,
  ) => {
    const dashboard = getDashboardForRecord(record);
    const recruitmentDetail = getRecruitmentDetailForRecord(record);
    const canEdit = dashboard?.myApplication.canEdit ?? record.canEdit;
    const normalizedStatus = getNormalizedStatus(record);
    const hasFinalResult = normalizedStatus.startsWith("FINAL_");
    const canShowResultByDashboard = dashboard?.documentResult.visible === true;
    /** 서류 결과 발표 시각(ms)입니다. 해석할 수 없으면 NaN입니다. */
    const docResultAt = toKstTimestamp(recruitmentDetail?.docResultAt);
    /** 최종 결과 발표 시각(ms)입니다. 해석할 수 없으면 NaN입니다. */
    const finalResultAt = toKstTimestamp(recruitmentDetail?.finalResultAt);
    /** 기기 시계 대신 발표 여부를 판단할 서버 시각(ms)입니다. 해석할 수 없으면 NaN입니다. */
    const serverTime = toKstTimestamp(
      recruitmentDetail?.serverTime ?? dashboard?.serverTime,
    );
    const hasReachedDocResultAt =
      Number.isFinite(docResultAt) &&
      Number.isFinite(serverTime) &&
      serverTime >= docResultAt;
    const hasReachedFinalResultAt =
      Number.isFinite(finalResultAt) &&
      Number.isFinite(serverTime) &&
      serverTime >= finalResultAt;
    const isRecruitmentInFinalResultPhase =
      isFinalResultPhase(recruitmentDetail?.phaseType) ||
      isFinalResultPhase(dashboard?.recruitment?.phaseType);

    return {
      canShowEditButton: stage === "DOCUMENT" && canEdit === true,
      canShowResultButton:
        stage === "INTERVIEW"
          ? hasFinalResult ||
            hasReachedFinalResultAt ||
            isRecruitmentInFinalResultPhase
          : canShowResultByDashboard || hasReachedDocResultAt || hasFinalResult,
    };
  };

  const getApplicationTypeLabel = (stage: HistoryDisplayStage) => {
    if (stage === "INTERVIEW") {
      return "면접";
    }

    return "서류";
  };

  const handleEditClick = (applicationId: number) => {
    router.push(`/14/apply?applicationId=${applicationId}`);
  };

  const handleResultClick = (applicationId: number, recruitmentId: number) => {
    router.push(
      `/14/result?applicationId=${applicationId}&recruitmentId=${recruitmentId}`,
    );
  };

  return (
    <section className="min-h-screen bg-background px-4 text-white-1 lg:px-6">
      <div className="mx-auto w-full max-w-[1300px] rounded-[8px] border border-white/10 bg-[#2E313A]/95 p-4 shadow-[0_16px_40px_rgba(0,0,0,0.28)] lg:p-8">
        <div className="relative flex items-start justify-between gap-3">
          <div className="flex-1 text-center">
            <h1 className="text-[26px] font-bold lg:text-[36px]">
              나의 지원 내역
            </h1>
            <p className="mt-2 text-[12px] text-white/55 lg:text-[14px]">
              14기 이후 내역부터 확인 가능합니다
            </p>
            {shouldShowScrollHint ? (
              <p className="mt-3 text-xs text-white/55 md:hidden">
                좌우로 스와이프해 전체 내역 보기 {"->"}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onBack}
            className="absolute right-0 top-0 h-8 w-8 text-[36px] leading-none text-gray-6 transition-colors hover:text-white/80"
            aria-label="닫기"
          >
            ×
          </button>
        </div>

        <div className="relative mt-8">
          <div ref={historyTableScrollRef} className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-separate border-spacing-0 text-center text-[12px] lg:text-[14px]">
              <thead>
                <tr className="text-white/80">
                  <th className="border-b border-white/15 px-3 py-3 font-semibold">
                    No.
                  </th>
                  <th className="border-b border-white/15 px-3 py-3 font-semibold">
                    기수
                  </th>
                  <th className="border-b border-white/15 px-3 py-3 font-semibold">
                    전형
                  </th>
                  <th className="border-b border-white/15 px-3 py-3 font-semibold">
                    지원일시
                  </th>
                  <th className="border-b border-white/15 px-3 py-3 font-semibold">
                    수정일시
                  </th>
                  <th className="border-b border-white/15 px-3 py-3 font-semibold">
                    면접일시
                  </th>
                  <th className="border-b border-white/15 px-3 py-3 font-semibold">
                    수정하기
                  </th>
                  <th className="border-b border-white/15 px-3 py-3 font-semibold">
                    결과 확인
                  </th>
                </tr>
              </thead>

              <tbody>
                {isLoading ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="border-b border-white/10 px-3 py-10 text-center text-white/70"
                    >
                      지원 내역을 불러오는 중입니다.
                    </td>
                  </tr>
                ) : null}

                {!isLoading && errorMessage ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="border-b border-white/10 px-3 py-10 text-center text-[#ff9ea8]"
                    >
                      {errorMessage}
                    </td>
                  </tr>
                ) : null}

                {!isLoading && !errorMessage && visibleRecords.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="border-b border-white/10 px-3 py-10 text-center text-white/70"
                    >
                      제출된 지원 내역이 없습니다.
                    </td>
                  </tr>
                ) : null}

                {!isLoading && !errorMessage
                  ? displayRows.map(({ record, stage }, index) => {
                      const { canShowEditButton, canShowResultButton } =
                        getActionVisibility(record, stage);
                      const isInterviewRecord = stage === "INTERVIEW";

                      return (
                        <tr
                          key={`${record.applicationId}-${stage}`}
                          className="text-white/85"
                        >
                          <td className="border-b border-white/10 px-3 py-3">
                            {index + 1}
                          </td>
                          <td className="border-b border-white/10 px-3 py-3">
                            {record.generation}기
                          </td>
                          <td className="border-b border-white/10 px-3 py-3">
                            {getApplicationTypeLabel(stage)}
                          </td>
                          <td className="border-b border-white/10 px-3 py-3">
                            {isInterviewRecord
                              ? "-"
                              : formatDateTime(record.submittedAt)}
                          </td>
                          <td className="border-b border-white/10 px-3 py-3">
                            {isInterviewRecord
                              ? "-"
                              : formatDateTime(record.updatedAt)}
                          </td>
                          <td className="border-b border-white/10 px-3 py-3">
                            {isInterviewRecord
                              ? formatInterviewDateTime(record)
                              : "-"}
                          </td>
                          <td className="border-b border-white/10 px-3 py-3">
                            {canShowEditButton ? (
                              <ActionButton
                                text="수정하기"
                                onClick={() =>
                                  handleEditClick(record.applicationId)
                                }
                                className="bg-main-3 px-5 py-2.25 text-[14px] leading-none"
                                hoverClassName="hover:bg-amber-600"
                              />
                            ) : (
                              <span className="text-white/50">-</span>
                            )}
                          </td>
                          <td className="border-b border-white/10 px-3 py-3">
                            {canShowResultButton ? (
                              <ActionButton
                                text="결과 확인"
                                onClick={() =>
                                  handleResultClick(
                                    record.applicationId,
                                    record.recruitmentId,
                                  )
                                }
                                className="bg-main-1 px-5 py-2.25 text-[14px] leading-none"
                                hoverClassName="hover:bg-[#2289E6]"
                              />
                            ) : (
                              <span className="text-white/50">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  : null}
              </tbody>
            </table>
          </div>

          {shouldShowScrollHint ? (
            <>
              <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-[#4b5161] via-[#2E313A]/88 to-transparent md:hidden" />
              <div className="pointer-events-none absolute right-2 top-1/2 z-10 -translate-y-1/2 text-white/45 md:hidden">
                <span className="block animate-nudge-horizontal-twice">→</span>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}
