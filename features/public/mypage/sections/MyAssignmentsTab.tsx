"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { buildCommonSpaceAssignmentDetailHref } from "@/features/public/commonSpace/config";
import {
  ASSIGNMENT_SUBMISSION_UNKNOWN_LABEL,
  ASSIGNMENT_SUBMISSION_UNKNOWN_MESSAGE,
} from "@/features/public/commonSpace/assignments/adapter";
import { commonSpaceAssignmentApiDataSource } from "@/features/public/commonSpace/assignments/source";
import type { CommonSpaceAssignmentListItem } from "@/features/public/commonSpace/assignments/types";
import type { CommonSpacePartId } from "@/features/public/commonSpace/types";
import {
  EMPTY_DATE_LABEL,
  getKstDayDiff,
  isKstPast,
  toKstTimestamp,
} from "@/lib/dateTime";
import type { MyPageUser, UserTrack } from "../types";

type MyAssignmentsTabProps = {
  user: MyPageUser;
};

/**
 * 마이페이지 과제 표의 한 줄에 표시하는 데이터입니다.
 */
type MyAssignmentsTableRow = {
  /** 과제 식별자 */
  id: number;
  /** 과제명 */
  title: string;
  /** 공통공간 파트 식별자 */
  partId: CommonSpacePartId;
  /** 표시용 파트명 */
  partLabel: string;
  /** 기간 표시 문구 */
  periodLabel: string;
  /** 기간 종료 여부 */
  isEnded: boolean;
  /** 제출여부 버튼 라벨 */
  actionLabel: string;
  /** 제출여부 버튼 스타일 식별자 */
  actionVariant: "submit" | "done" | "missed" | "rejected" | "unknown";
};

/** 지난 과제 목록 페이지 크기입니다. */
const PAST_ASSIGNMENT_PAGE_SIZE = 6;

/**
 * 마이페이지 사용자 트랙을 commonSpace 파트 식별자로 변환합니다.
 */
function mapMyPageTrackToCommonSpacePartId(
  track?: UserTrack | null,
): CommonSpacePartId | null {
  if (track === "FRONTEND") {
    return "front-end";
  }

  if (track === "BACKEND") {
    return "back-end";
  }

  if (track === "AI_ML") {
    return "ai-ml";
  }

  if (track === "PM_DESIGN") {
    return "pm-design";
  }

  return null;
}

/**
 * 공통공간 파트 식별자를 마이페이지 과제 표의 한글 라벨로 변환합니다.
 */
function getAssignmentPartLabel(partId: CommonSpacePartId) {
  if (partId === "all") {
    return "공통 세션";
  }

  if (partId === "front-end") {
    return "프론트엔드";
  }

  if (partId === "back-end") {
    return "백엔드";
  }

  if (partId === "ai-ml") {
    return "AI/ML";
  }

  return "기획/디자인";
}

/**
 * 마감일까지 남은 날짜를 한국 달력 기준 D-Day 형식으로 변환합니다.
 *
 * @param deadlineAt 서버에서 받은 마감 시각
 * @param now 기준 시각
 * @returns 남은 일수 문구. 마감 당일은 `D-Day`, 지났으면 `종료`, 해석할 수 없으면 `-`
 */
function formatAssignmentDday(deadlineAt: string, now: Date = new Date()) {
  /** 한국 달력으로 마감일까지 남은 일수입니다. */
  const dayDiff = getKstDayDiff(deadlineAt, now);

  if (dayDiff === null) {
    return EMPTY_DATE_LABEL;
  }

  if (isKstPast(deadlineAt, now)) {
    return "종료";
  }

  return dayDiff > 0 ? `D-${dayDiff}` : "D-Day";
}

/**
 * 과제가 현재 진행 중인지 판별합니다.
 *
 * @param assignment 확인할 과제
 * @param now 기준 시각
 * @returns 마감 전이면 true. 마감 시각을 해석할 수 없으면 false
 */
function isOngoingAssignment(
  assignment: CommonSpaceAssignmentListItem,
  now: Date = new Date(),
) {
  return toKstTimestamp(assignment.deadlineAt) >= now.getTime();
}

/**
 * 지난 과제를 모두 표시하는 데 필요한 페이지 수를 계산합니다.
 *
 * @param pastAssignmentCount 지난 과제 수
 * @returns 페이지 수. 과제가 없어도 1입니다.
 */
function getPastAssignmentPageCount(pastAssignmentCount: number) {
  return Math.max(1, Math.ceil(pastAssignmentCount / PAST_ASSIGNMENT_PAGE_SIZE));
}

/**
 * 진행 중인 과제는 마감이 가까운 순으로 먼저, 지난 과제는 최근에 끝난 순으로 정렬합니다.
 *
 * @param items 정렬할 과제 목록
 * @returns 정렬한 새 목록
 */
function sortAssignments(items: CommonSpaceAssignmentListItem[]) {
  const now = new Date();

  return [...items].sort((a, b) => {
    const aIsOngoing = isOngoingAssignment(a, now);
    const bIsOngoing = isOngoingAssignment(b, now);

    if (aIsOngoing !== bIsOngoing) {
      return aIsOngoing ? -1 : 1;
    }

    return aIsOngoing
      ? toKstTimestamp(a.deadlineAt, 0) - toKstTimestamp(b.deadlineAt, 0)
      : toKstTimestamp(b.deadlineAt, 0) - toKstTimestamp(a.deadlineAt, 0);
  });
}

/**
 * 공통 과제와 내 파트 과제를 함께 조회합니다. 한쪽이 실패해도 성공한 목록은 반환하며 예외를 던지지 않습니다.
 *
 * @param track 로그인한 사용자의 트랙
 * @returns 조회한 과제와 성공·실패한 목록 요청 수
 */
async function fetchMyAssignments(track?: UserTrack | null) {
  const partIds: CommonSpacePartId[] = ["all"];
  const userPartId = mapMyPageTrackToCommonSpacePartId(track);

  if (userPartId) {
    partIds.push(userPartId);
  }

  const results = await Promise.allSettled(
    partIds.map((partId) =>
      commonSpaceAssignmentApiDataSource.getList({ partId }),
    ),
  );
  const lists = results.flatMap((result) =>
    result.status === "fulfilled" ? [result.value.items] : [],
  );

  return {
    items: lists.flat(),
    successCount: lists.length,
    failureCount: results.length - lists.length,
  };
}

/**
 * 같은 과제가 여러 목록에 있으면 나중 값 하나만 남기고 정렬합니다.
 *
 * @param items 합칠 과제 목록
 * @returns 과제별로 하나씩 남긴 정렬된 목록
 */
function mergeAssignments(items: CommonSpaceAssignmentListItem[]) {
  return sortAssignments([
    ...new Map(items.map((item) => [item.id, item])).values(),
  ]);
}

/**
 * 과제 카드 데이터를 마이페이지 표 한 줄 데이터로 변환합니다.
 * 제출 상태를 확인하지 못한 과제는 마감 여부와 관계없이 미제출이나 제출하기로 표시하지 않습니다.
 *
 * @param assignment 과제 카드 데이터
 * @param now 마감 여부와 D-Day의 기준 시각
 * @returns 표 한 줄 데이터. 마감 시각을 해석할 수 없으면 기간을 `-`로 표시
 */
function toMyAssignmentsTableRow(
  assignment: CommonSpaceAssignmentListItem,
  now: Date = new Date(),
): MyAssignmentsTableRow {
  const isEnded = !isOngoingAssignment(assignment, now);
  /** 기간 열에 표시할 D-Day 문구입니다. */
  const periodLabel = formatAssignmentDday(assignment.deadlineAt, now);

  if (assignment.submissionState === "unknown") {
    return {
      id: assignment.id,
      title: assignment.title,
      partId: assignment.partId,
      partLabel: getAssignmentPartLabel(assignment.partId),
      periodLabel,
      isEnded,
      actionLabel: ASSIGNMENT_SUBMISSION_UNKNOWN_LABEL,
      actionVariant: "unknown",
    };
  }

  if (!isEnded && assignment.submissionState === "submitted") {
    return {
      id: assignment.id,
      title: assignment.title,
      partId: assignment.partId,
      partLabel: getAssignmentPartLabel(assignment.partId),
      periodLabel,
      isEnded,
      actionLabel: "제출 완료",
      actionVariant: "done",
    };
  }

  if (!isEnded && assignment.submissionState === "rejected") {
    return {
      id: assignment.id,
      title: assignment.title,
      partId: assignment.partId,
      partLabel: getAssignmentPartLabel(assignment.partId),
      periodLabel,
      isEnded,
      actionLabel: "제출하기",
      actionVariant: "submit",
    };
  }

  if (!isEnded) {
    return {
      id: assignment.id,
      title: assignment.title,
      partId: assignment.partId,
      partLabel: getAssignmentPartLabel(assignment.partId),
      periodLabel,
      isEnded,
      actionLabel: "제출하기",
      actionVariant: "submit",
    };
  }

  if (assignment.submissionState === "submitted") {
    return {
      id: assignment.id,
      title: assignment.title,
      partId: assignment.partId,
      partLabel: getAssignmentPartLabel(assignment.partId),
      periodLabel,
      isEnded,
      actionLabel: "제출 완료",
      actionVariant: "done",
    };
  }

  if (assignment.submissionState === "rejected") {
    return {
      id: assignment.id,
      title: assignment.title,
      partId: assignment.partId,
      partLabel: getAssignmentPartLabel(assignment.partId),
      periodLabel,
      isEnded,
      actionLabel: "과제 반려",
      actionVariant: "rejected",
    };
  }

  return {
    id: assignment.id,
    title: assignment.title,
    partId: assignment.partId,
    partLabel: getAssignmentPartLabel(assignment.partId),
    periodLabel,
    isEnded,
    actionLabel: "미제출",
    actionVariant: "missed",
  };
}

/**
 * 제출여부 버튼 스타일을 반환합니다.
 */
function getAssignmentActionClassName(
  variant: MyAssignmentsTableRow["actionVariant"],
) {
  if (variant === "submit") {
    return "bg-main-1 text-white-1 hover:bg-[#178DFF]";
  }

  if (variant === "unknown") {
    return "border border-gray-4 bg-transparent text-gray-3";
  }

  if (variant === "missed") {
    return "bg-red-1 text-white-1";
  }

  if (variant === "rejected") {
    return "bg-[#FF6A00] text-white-1";
  }

  return "bg-[#586176] text-white-1";
}

/**
 * 지난 과제 페이지네이션 토큰 목록을 계산합니다.
 */
function buildAssignmentPageTokens(currentPage: number, totalPages: number) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => String(index + 1));
  }

  const tokens: string[] = ["1"];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);

  if (start > 2) {
    tokens.push("...");
  }

  for (let page = start; page <= end; page += 1) {
    tokens.push(String(page));
  }

  if (end < totalPages - 1) {
    tokens.push("...");
  }

  tokens.push(String(totalPages));
  return tokens;
}

/**
 * 표의 헤더를 렌더링합니다.
 */
function AssignmentTableHeader() {
  return (
    <div className="flex w-full border-b border-gray-6 text-center px-5 py-2 text-[18px] text-white-1">
      <span className="font-medium flex-2 text-left">과제명</span>
      <span className="font-medium flex-1 hidden lg:block">파트</span>
      <span className="font-medium flex-1 hidden lg:block">기간</span>
      <span className="font-medium flex-1">제출여부</span>
    </div>
  );
}

/** 과제 표의 한 줄이 받는 값입니다. */
type AssignmentTableRowProps = {
  /** 표시할 과제 */
  row: MyAssignmentsTableRow;
  /** 과제명이나 제출하기 버튼을 눌렀을 때 과제 상세를 여는 함수 */
  onOpen: (partId: CommonSpacePartId, assignmentId: number) => void;
};

/**
 * 과제 표의 한 줄을 렌더링합니다.
 */
function AssignmentTableRow({ row, onOpen }: AssignmentTableRowProps) {
  return (
    <li className="flex w-full items-center px-5 py-4 text-[18px] text-white-1 ">
      <button
        type="button"
        onClick={() => onOpen(row.partId, row.id)}
        className="flex-2 truncate text-left cursor-pointer font-medium transition-colors hover:text-main-1"
      >
        {row.title}
      </button>
      <span className="flex-1 text-white-1 text-center hidden lg:block">
        {row.partLabel}
      </span>
      <span className="flex-1 text-white-1 text-center hidden lg:block">
        {row.periodLabel}
      </span>
      <div className="flex-1 flex justify-center">
        <button
          type="button"
          onClick={() => onOpen(row.partId, row.id)}
          disabled={row.actionVariant !== "submit"}
          className={`min-w-[42px] rounded-[6px] px-4 py-2 text-[12px] font-semibold transition-colors lg:min-w-[102px] lg:text-[16px] ${getAssignmentActionClassName(
            row.actionVariant,
          )} ${row.actionVariant === "submit" ? "cursor-pointer" : "cursor-default"}`}
        >
          {row.actionLabel}
        </button>
      </div>
    </li>
  );
}

/**
 * 마이페이지 과제 탭을 렌더링합니다.
 */
export default function MyAssignmentsTab({ user }: MyAssignmentsTabProps) {
  const router = useRouter();
  /**
   * 화면에 노출할 전체 과제 목록입니다.
   */
  const [assignmentItems, setAssignmentItems] = useState<
    CommonSpaceAssignmentListItem[]
  >([]);
  /**
   * 과제 목록 로딩 여부입니다.
   */
  const [isLoading, setIsLoading] = useState(true);
  /**
   * 과제 목록 에러 문구입니다.
   */
  const [errorMessage, setErrorMessage] = useState("");
  /**
   * 제출 상태를 다시 조회하는 중인지 여부입니다.
   */
  const [isRetryingStatus, setIsRetryingStatus] = useState(false);
  /**
   * 마지막 조회의 순번입니다. 트랙이 바뀌거나 화면을 떠난 뒤 도착한 응답을 버리는 데 사용합니다.
   */
  const requestSequenceRef = useRef(0);
  /**
   * 사용자가 마지막으로 선택한 지난 과제 페이지입니다.
   * 과제가 줄면 마지막 페이지를 넘을 수 있어 화면에는 currentPastAssignmentPage를 씁니다.
   */
  const [pastAssignmentPage, setPastAssignmentPage] = useState(1);

  useEffect(() => {
    const requestSequence = ++requestSequenceRef.current;

    async function loadAssignments() {
      setIsLoading(true);
      setErrorMessage("");

      const { items, successCount } = await fetchMyAssignments(user.track);

      if (requestSequence !== requestSequenceRef.current) {
        return;
      }

      setAssignmentItems(mergeAssignments(items));
      setPastAssignmentPage(1);

      if (successCount === 0) {
        setErrorMessage(
          "과제 목록을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.",
        );
      }

      setIsLoading(false);
    }

    void loadAssignments();

    return () => {
      requestSequenceRef.current += 1;
    };
  }, [user.track]);

  /**
   * 표를 유지한 채 과제와 제출 상태를 다시 조회합니다.
   * 목록 조회가 실패한 파트의 과제는 표에서 사라지지 않도록 이전 값을 유지합니다.
   * 과제가 줄면 선택한 페이지도 마지막 페이지로 옮겨, 이후 다시 늘어도 보던 페이지를 유지합니다.
   */
  async function handleRetrySubmissionStatus() {
    const requestSequence = ++requestSequenceRef.current;
    setIsRetryingStatus(true);

    const { items, failureCount } = await fetchMyAssignments(user.track);

    setIsRetryingStatus(false);

    if (requestSequence !== requestSequenceRef.current) {
      return;
    }

    /** 표에 반영할 과제입니다. 순번이 같으면 조회하는 동안 목록이 바뀌지 않았으므로 assignmentItems가 최신입니다. */
    const nextItems = mergeAssignments(
      failureCount > 0 ? [...assignmentItems, ...items] : items,
    );
    /** 새 목록에서 이동할 수 있는 지난 과제의 마지막 페이지입니다. */
    const lastPage = getPastAssignmentPageCount(
      nextItems.filter((item) => !isOngoingAssignment(item)).length,
    );
    setAssignmentItems(nextItems);
    setPastAssignmentPage((page) => Math.min(page, lastPage));
  }

  /**
   * 제출 상태를 확인하지 못한 과제가 있는지 여부입니다.
   */
  const hasUnknownSubmission = assignmentItems.some(
    (item) => item.submissionState === "unknown",
  );

  /**
   * 진행 중인 과제 목록입니다.
   */
  const ongoingAssignments = useMemo(
    () => assignmentItems.filter((item) => isOngoingAssignment(item)),
    [assignmentItems],
  );

  /**
   * 지난 과제 목록입니다.
   */
  const pastAssignments = useMemo(
    () => assignmentItems.filter((item) => !isOngoingAssignment(item)),
    [assignmentItems],
  );

  /**
   * 아직 제출하지 않은 진행 중 과제 목록입니다.
   */
  const actionRequiredAssignments = useMemo(
    () =>
      ongoingAssignments.filter(
        (item) => item.submissionState === "notSubmitted",
      ),
    [ongoingAssignments],
  );

  /**
   * 상단 경고 박스에 표시할 대표 과제입니다.
   */
  const highlightedAssignment = useMemo(
    () =>
      [...actionRequiredAssignments].sort(
        (a, b) =>
          toKstTimestamp(a.deadlineAt, 0) - toKstTimestamp(b.deadlineAt, 0),
      )[0] ?? null,
    [actionRequiredAssignments],
  );

  /**
   * 표 렌더링용 진행 중 과제 행 데이터입니다.
   */
  const ongoingRows = useMemo(
    () => ongoingAssignments.map((item) => toMyAssignmentsTableRow(item)),
    [ongoingAssignments],
  );

  /**
   * 표 렌더링용 지난 과제 행 데이터입니다.
   */
  const pastRows = useMemo(
    () => pastAssignments.map((item) => toMyAssignmentsTableRow(item)),
    [pastAssignments],
  );

  /**
   * 지난 과제 총 페이지 수입니다.
   */
  const totalPastAssignmentPages = getPastAssignmentPageCount(pastRows.length);

  /**
   * 실제로 존재하는 페이지 안으로 맞춘 지난 과제 현재 페이지입니다.
   */
  const currentPastAssignmentPage = Math.min(
    pastAssignmentPage,
    totalPastAssignmentPages,
  );

  /**
   * 현재 페이지에 노출할 지난 과제 행 데이터입니다.
   */
  const pagedPastRows = useMemo(() => {
    const startIndex =
      (currentPastAssignmentPage - 1) * PAST_ASSIGNMENT_PAGE_SIZE;
    return pastRows.slice(startIndex, startIndex + PAST_ASSIGNMENT_PAGE_SIZE);
  }, [currentPastAssignmentPage, pastRows]);

  /**
   * 지난 과제 페이지네이션 토큰입니다.
   */
  const pastAssignmentPageTokens = useMemo(
    () =>
      buildAssignmentPageTokens(
        currentPastAssignmentPage,
        totalPastAssignmentPages,
      ),
    [currentPastAssignmentPage, totalPastAssignmentPages],
  );

  /**
   * 과제 상세 화면으로 이동합니다.
   */
  function moveToAssignmentDetail(
    partId: CommonSpacePartId,
    assignmentId: number,
  ) {
    router.push(buildCommonSpaceAssignmentDetailHref(partId, assignmentId));
  }

  return (
    <div className="mt-6 space-y-10">
      {isLoading ? (
        <div className="rounded-[10px] border border-white/10 bg-[#363944] px-4 py-8 text-center text-[13px] text-white/70">
          과제 목록을 불러오는 중입니다.
        </div>
      ) : null}

      {!isLoading && errorMessage ? (
        <div className="rounded-[10px] border border-white/10 bg-[#363944] px-4 py-8 text-center text-[13px] text-[#ff9ea8]">
          {errorMessage}
        </div>
      ) : null}

      {!isLoading && !errorMessage ? (
        <>
          {hasUnknownSubmission ? (
            <div
              role="alert"
              className="flex flex-col items-start gap-3 rounded-[10px] border border-white/10 bg-[#363944] px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
            >
              <p className="text-[14px] text-white-1 lg:text-[16px]">
                {ASSIGNMENT_SUBMISSION_UNKNOWN_MESSAGE}
              </p>
              <button
                type="button"
                onClick={handleRetrySubmissionStatus}
                disabled={isRetryingStatus}
                className="shrink-0 cursor-pointer rounded-[6px] bg-main-1 px-4 py-2 text-[14px] font-semibold text-white-1 disabled:cursor-not-allowed disabled:opacity-50"
              >
                다시 시도
              </button>
            </div>
          ) : null}

          {highlightedAssignment ? (
            <div className="flex items-center justify-between gap-4 rounded-[10px] bg-gray-5 px-5 py-4 text-gray-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-3 border-gray-3 text-[18px] font-extrabold">
                  !
                </span>
                <p className="truncate text-[16px] font-medium lg:text-[24px]">
                  아직 제출하지 않은 과제가 있어요!
                </p>
              </div>
              <div className="flex items-center gap-4.5 font-medium">
                <span className="truncate text-[14px] text-white-1 lg:text-[18px]">
                  {highlightedAssignment.title}
                </span>
                <span className="text-[14px] lg:text-[24px]">
                  {formatAssignmentDday(highlightedAssignment.deadlineAt)}
                </span>
              </div>
            </div>
          ) : null}

          <section>
            <h3 className="text-[24px] font-bold text-white">과제</h3>
            <div className="mt-5">
              <AssignmentTableHeader />
              {ongoingRows.length > 0 ? (
                <ul>
                  {ongoingRows.map((row) => (
                    <AssignmentTableRow
                      key={`ongoing-${row.id}`}
                      row={row}
                      onOpen={moveToAssignmentDetail}
                    />
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-8 text-center text-[13px] text-white/70">
                  진행 중인 과제가 없습니다.
                </p>
              )}
            </div>
          </section>

          <section>
            <h3 className="text-[24px] font-bold text-white">지난 과제</h3>
            <div className="mt-5">
              <AssignmentTableHeader />
              {pagedPastRows.length > 0 ? (
                <ul>
                  {pagedPastRows.map((row) => (
                    <AssignmentTableRow
                      key={`past-${row.id}`}
                      row={row}
                      onOpen={moveToAssignmentDetail}
                    />
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-8 text-center text-[16px] text-white/70">
                  지난 과제가 없습니다.
                </p>
              )}
            </div>
          </section>

          {pastRows.length > 0 ? (
            <div className="flex items-center justify-center gap-2 text-[12px] text-white/65">
              <button
                type="button"
                onClick={() =>
                  setPastAssignmentPage(Math.max(currentPastAssignmentPage - 1, 1))
                }
                disabled={currentPastAssignmentPage === 1}
                className="rounded px-2 py-1 disabled:opacity-35"
              >
                이전
              </button>

              {pastAssignmentPageTokens.map((token, index) => {
                if (token === "...") {
                  return (
                    <span key={`${token}-${index}`} className="px-1">
                      ...
                    </span>
                  );
                }

                const pageNumber = Number(token);
                const isActivePage = pageNumber === currentPastAssignmentPage;

                return (
                  <button
                    key={token}
                    type="button"
                    onClick={() => setPastAssignmentPage(pageNumber)}
                    className={`h-7 min-w-7 rounded px-2 ${
                      isActivePage
                        ? "bg-main-1 font-semibold text-white"
                        : "text-white/65 hover:bg-white/10"
                    }`}
                  >
                    {token}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() =>
                  setPastAssignmentPage(
                    Math.min(
                      currentPastAssignmentPage + 1,
                      totalPastAssignmentPages,
                    ),
                  )
                }
                disabled={currentPastAssignmentPage >= totalPastAssignmentPages}
                className="rounded px-2 py-1 disabled:opacity-35"
              >
                다음
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
