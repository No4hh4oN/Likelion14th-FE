"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AssignmentCard from "../components/AssignmentCard";
import NoticeCard from "../components/NoticeCard";
import {
  buildCommonSpaceAssignmentDetailHref,
  buildCommonSpaceNoticeDetailHref,
} from "../config";
import {
  COMMON_SPACE_ASSIGNMENT_EMPTY_TITLE_BY_PART,
  COMMON_SPACE_ASSIGNMENT_STATUS_MESSAGE,
  DEFAULT_COMMON_SPACE_ASSIGNMENT_PAGE_SIZE,
} from "../assignments/constants";
import {
  ASSIGNMENT_CANCEL_REFRESH_ERROR_MESSAGE,
  reuseUnchangedAssignmentItems,
  toCancelledAssignmentItem,
  toSubmittedAssignmentItem,
} from "../assignments/adapter";
import { commonSpaceAssignmentApiDataSource } from "../assignments/source";
import {
  cacheAssignmentSubmissionFiles,
  clearCachedAssignmentSubmissionFiles,
} from "../assignments/submissionFileName";
import type {
  CommonSpaceAssignmentListItem,
  CommonSpaceAssignmentLoadState,
  CommonSpaceAssignmentSubmissionRequest,
  CommonSpaceUnconfirmedAssignment,
} from "../assignments/types";
import { getCommonSpacePinnedNoticeItems } from "../notices/source";
import type { CommonSpaceNoticeListItem } from "../notices/types";
import type { CommonSpacePartId } from "../types";

type AssignmentSectionProps = {
  partId: CommonSpacePartId;
};

/**
 * 검색 입력창 placeholder 문구다.
 */
const ASSIGNMENT_SEARCH_PLACEHOLDER = "검색어를 입력하세요. (최대 10자)";

/**
 * 검색어 최대 글자 수다.
 */
const ASSIGNMENT_SEARCH_MAX_LENGTH = 10;

/**
 * 과제 제출은 성공했지만 목록 재조회에 실패했을 때의 안내 문구다.
 */
const ASSIGNMENT_LIST_REFRESH_ERROR_MESSAGE =
  "과제 제출은 완료되었으나 최신 목록을 불러오지 못했습니다. 새로고침하거나 다시 시도해 주세요.";

/**
 * 과제 섹션이 현재 사용할 데이터 소스다.
 */
const commonSpaceAssignmentDataSource = commonSpaceAssignmentApiDataSource;

/**
 * 과제 섹션 목록과 상단 pinned 공지를 함께 불러온다.
 */
async function getAssignmentSectionData(partId: CommonSpacePartId) {
  const [assignmentResponse, pinnedNoticeItems] = await Promise.all([
    commonSpaceAssignmentDataSource.getList({
      partId,
    }),
    getCommonSpacePinnedNoticeItems(partId),
  ]);

  return {
    assignmentItems: assignmentResponse.items,
    pinnedNoticeItems,
  };
}

/**
 * 과제 안내 및 제출 섹션을 렌더링한다.
 */
export default function AssignmentSection({ partId }: AssignmentSectionProps) {
  const router = useRouter();

  /**
   * 화면에 표시할 과제 목록 상태다.
   */
  const [assignmentItems, setAssignmentItems] = useState<
    CommonSpaceAssignmentListItem[]
  >([]);

  /**
   * 제출이나 취소는 완료됐지만 서버의 최신 제출 정보를 아직 확인하지 못한 과제다.
   * 목록에서는 이전 상태 대신 이 값을 표시해 이미 끝난 제출이나 취소를 반복하지 않게 한다.
   */
  const [unconfirmedItems, setUnconfirmedItems] = useState<
    CommonSpaceUnconfirmedAssignment[]
  >([]);

  /**
   * 제출·취소 완료 안내의 다시 시도로 목록을 재조회하는 중인지 여부다.
   */
  const [isRefreshing, setIsRefreshing] = useState(false);

  /**
   * 마지막 목록 조회의 순번이다. 파트 전환이나 더 늦은 조회보다 먼저 시작한 응답을 버리는 데 사용한다.
   */
  const requestSequenceRef = useRef(0);

  /**
   * 섹션 상단에 고정 노출할 pinned 공지 목록이다.
   */
  const [pinnedNoticeItems, setPinnedNoticeItems] = useState<
    CommonSpaceNoticeListItem[]
  >([]);

  /**
   * 과제 목록 비동기 로드 상태다.
   */
  const [loadState, setLoadState] =
    useState<CommonSpaceAssignmentLoadState>("idle");

  /**
   * 입력창에 보이는 검색어다.
   */
  const [searchInput, setSearchInput] = useState("");

  /**
   * 실제 검색에 적용된 검색어다.
   */
  const [searchKeyword, setSearchKeyword] = useState("");

  /**
   * 현재 선택된 페이지 번호다. UI에서는 1부터 시작한다.
   */
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    const requestSequence = ++requestSequenceRef.current;

    async function loadAssignmentItems() {
      setLoadState("loading");
      setUnconfirmedItems([]);
      setSearchInput("");
      setSearchKeyword("");
      setCurrentPage(1);

      try {
        const nextSectionData = await getAssignmentSectionData(partId);

        if (requestSequence !== requestSequenceRef.current) {
          return;
        }

        setAssignmentItems(nextSectionData.assignmentItems);
        setPinnedNoticeItems(nextSectionData.pinnedNoticeItems);
        setLoadState(
          nextSectionData.assignmentItems.length > 0 ||
            nextSectionData.pinnedNoticeItems.length > 0
            ? "success"
            : "empty",
        );
      } catch {
        if (requestSequence !== requestSequenceRef.current) {
          return;
        }

        setAssignmentItems([]);
        setPinnedNoticeItems([]);
        setLoadState("error");
      }
    }

    loadAssignmentItems();

    return () => {
      requestSequenceRef.current += 1;
    };
  }, [partId]);

  /**
   * 검색어를 정규화한 값이다.
   */
  const normalizedSearchKeyword = searchKeyword.trim().toLowerCase();

  /**
   * 현재 검색 조건을 반영한 과제 목록이다.
   */
  const filteredAssignmentItems = assignmentItems
    .map(
      (item) =>
        unconfirmedItems.find((unconfirmed) => unconfirmed.item.id === item.id)
          ?.item ?? item,
    )
    .filter((item) =>
      normalizedSearchKeyword
        ? item.title.toLowerCase().includes(normalizedSearchKeyword)
        : true,
    );

  /**
   * 검색 결과 기준 전체 페이지 수다.
   */
  const totalPages =
    Math.ceil(
      filteredAssignmentItems.length / DEFAULT_COMMON_SPACE_ASSIGNMENT_PAGE_SIZE,
    ) || 1;

  /**
   * 필터링 결과를 기준으로 보정한 현재 페이지 번호다.
   */
  const resolvedCurrentPage = Math.min(currentPage, totalPages);

  /**
   * 현재 페이지에 노출할 과제 목록이다.
   */
  const paginatedAssignmentItems = filteredAssignmentItems.slice(
    (resolvedCurrentPage - 1) * DEFAULT_COMMON_SPACE_ASSIGNMENT_PAGE_SIZE,
    resolvedCurrentPage * DEFAULT_COMMON_SPACE_ASSIGNMENT_PAGE_SIZE,
  );

  /**
   * 검색 폼 제출을 처리한다.
   */
  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearchKeyword(searchInput.trim());
    setCurrentPage(1);
  }

  /**
   * 상단 pinned 공지 상세 화면으로 이동한다.
   */
  function handlePinnedNoticeClick(
    noticePartId: CommonSpacePartId,
    noticeId: number,
  ) {
    router.push(buildCommonSpaceNoticeDetailHref(noticePartId, noticeId));
  }

  /**
   * 과제 상세 화면으로 이동한다.
   */
  function handleAssignmentClick(assignmentId: number) {
    router.push(buildCommonSpaceAssignmentDetailHref(partId, assignmentId));
  }

  /**
   * 표시 중인 목록을 유지한 채 최신 상태로 다시 조회한다. 실패해도 예외를 던지지 않고 기존 목록을 유지한다.
   *
   * @param completed 방금 제출하거나 취소한 과제. 재조회로 확인할 때까지 완료된 상태로 표시한다.
   */
  async function refreshAssignmentItems(
    completed?: CommonSpaceUnconfirmedAssignment,
  ) {
    const requestSequence = ++requestSequenceRef.current;
    const nextSectionData = await getAssignmentSectionData(partId).catch(
      () => null,
    );

    if (requestSequence !== requestSequenceRef.current) {
      return;
    }

    setUnconfirmedItems((previousItems) => {
      const candidates = completed
        ? [
            ...previousItems.filter(({ item }) => item.id !== completed.item.id),
            completed,
          ]
        : previousItems;

      return nextSectionData
        ? candidates.filter((candidate) =>
            nextSectionData.assignmentItems.some(
              (item) =>
                item.id === candidate.item.id &&
                item.submissionState === "unknown",
            ),
          )
        : candidates;
    });

    if (!nextSectionData) {
      return;
    }

    setAssignmentItems((previousItems) =>
      reuseUnchangedAssignmentItems(
        previousItems,
        nextSectionData.assignmentItems,
      ),
    );
    setPinnedNoticeItems(nextSectionData.pinnedNoticeItems);
    setLoadState(
      nextSectionData.assignmentItems.length > 0 ||
        nextSectionData.pinnedNoticeItems.length > 0
        ? "success"
        : "empty",
    );
  }

  /**
   * 제출·취소 완료 안내에서 최신 목록을 다시 조회한다.
   */
  async function handleRefreshRetry() {
    setIsRefreshing(true);
    await refreshAssignmentItems();
    setIsRefreshing(false);
  }

  /**
   * 과제를 제출하거나 수정 제출한 뒤 목록을 갱신한다.
   * 제출 실패만 호출자에게 전달하고, 제출 이후의 재조회 실패는 목록 위에 따로 안내한다.
   *
   * @param assignment 제출할 과제
   * @param payload 제출 본문과 파일
   */
  async function handleAssignmentSubmit(
    assignment: CommonSpaceAssignmentListItem,
    payload: CommonSpaceAssignmentSubmissionRequest,
  ) {
    const { id: assignmentId, submissionState } = assignment;

    if (
      submissionState === "submitted" ||
      submissionState === "rejected"
    ) {
      await commonSpaceAssignmentDataSource.updateSubmission(
        assignmentId,
        payload,
      );
    } else {
      await commonSpaceAssignmentDataSource.submit(
        assignmentId,
        payload,
      );
    }

    cacheAssignmentSubmissionFiles(
      assignmentId,
      payload.files.map((file) => ({ name: file.name })),
    );

    await refreshAssignmentItems({
      action: "submitted",
      item: toSubmittedAssignmentItem(assignment, payload),
    });
  }

  /**
   * 과제 제출을 취소한 뒤 목록을 갱신한다.
   * 취소 실패만 호출자에게 전달하고, 취소 이후의 재조회 실패는 목록 위에 따로 안내한다.
   *
   * @param assignment 제출을 취소할 과제
   */
  async function handleAssignmentCancel(
    assignment: CommonSpaceAssignmentListItem,
  ) {
    await commonSpaceAssignmentDataSource.deleteSubmission(assignment.id);
    clearCachedAssignmentSubmissionFiles(assignment.id);

    await refreshAssignmentItems({
      action: "cancelled",
      item: toCancelledAssignmentItem(assignment),
    });
  }

  /**
   * 재조회에 실패한 작업별 안내 문구다. 제출과 취소가 모두 있으면 둘 다 표시한다.
   */
  const refreshErrorMessages = [
    ...new Set(
      unconfirmedItems.map(({ action }) =>
        action === "submitted"
          ? ASSIGNMENT_LIST_REFRESH_ERROR_MESSAGE
          : ASSIGNMENT_CANCEL_REFRESH_ERROR_MESSAGE,
      ),
    ),
  ];

  /**
   * 로딩/에러/빈 상태에서 보여줄 안내 문구다.
   */
  const statusMessage =
    loadState === "empty"
      ? COMMON_SPACE_ASSIGNMENT_EMPTY_TITLE_BY_PART[partId]
      : loadState !== "success" && loadState !== "idle"
        ? COMMON_SPACE_ASSIGNMENT_STATUS_MESSAGE[loadState]
        : null;

  /**
   * 검색 결과가 비어 있는지 여부다.
   */
  const isSearchResultEmpty =
    loadState === "success" &&
    filteredAssignmentItems.length === 0 &&
    pinnedNoticeItems.length === 0;

  /**
   * 페이지 버튼 목록이다.
   */
  const pageNumbers = Array.from(
    { length: totalPages },
    (_, index) => index + 1,
  );

  return (
    <section className="pb-16">
      <div className="space-y-4">
        {pinnedNoticeItems.map((item) => (
          <NoticeCard
            key={item.id}
            title={item.title}
            pinned
            isNew={item.isNew}
            onClick={() => handlePinnedNoticeClick(item.partId, item.id)}
          />
        ))}

        {statusMessage ? (
          <div className="rounded-[18px] border border-gray-6 bg-[#202329] px-6 py-14 text-center">
            <p className="text-[18px] font-medium text-gray-3">{statusMessage}</p>
          </div>
        ) : (
          <>
            {refreshErrorMessages.length > 0 ? (
              <div
                role="alert"
                className="rounded-[18px] border border-gray-6 bg-[#202329] px-6 py-8 text-center"
              >
                {refreshErrorMessages.map((message) => (
                  <p
                    key={message}
                    className="text-[16px] font-medium text-gray-3 sm:text-[18px]"
                  >
                    {message}
                  </p>
                ))}
                <button
                  type="button"
                  onClick={handleRefreshRetry}
                  disabled={isRefreshing}
                  className="mt-5 cursor-pointer rounded-full bg-main-1 px-8 py-3 text-[14px] font-bold text-white-1 disabled:cursor-not-allowed disabled:opacity-50 lg:text-[16px]"
                >
                  다시 시도
                </button>
              </div>
            ) : null}

            <ul className="mt-10 flex flex-col gap-6">
              {paginatedAssignmentItems.map((item) => (
                <AssignmentCard
                  key={item.id}
                  assignment={item}
                  onClick={() => handleAssignmentClick(item.id)}
                  onSubmit={(payload) => handleAssignmentSubmit(item, payload)}
                  onCancelSubmission={() => handleAssignmentCancel(item)}
                  onRetrySubmissionStatus={() => refreshAssignmentItems()}
                />
              ))}
            </ul>

            {isSearchResultEmpty ? (
              <div className="rounded-[18px] border border-gray-6 bg-[#202329] px-6 py-14 text-center">
                <p className="text-[18px] font-medium text-gray-3">
                  검색 결과가 없습니다.
                </p>
              </div>
            ) : null}
          </>
        )}
      </div>

      <form
        onSubmit={handleSearchSubmit}
        className="mt-10 flex w-full flex-wrap items-center gap-3 sm:mt-12 sm:gap-4"
      >
        <input
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          maxLength={ASSIGNMENT_SEARCH_MAX_LENGTH}
          placeholder={ASSIGNMENT_SEARCH_PLACEHOLDER}
          className="h-[52px] w-full rounded-[8px] bg-[#F4F4F4] px-4 text-[14px] text-[#1F1F1F] placeholder:text-[#A0A3AE] focus:outline-none sm:w-[280px]"
        />
        <button
          type="submit"
          className="h-[52px] w-full rounded-[8px] bg-black px-6 text-[16px] font-semibold text-white-1 sm:min-w-[90px] sm:w-auto"
        >
          검색
        </button>
      </form>

      <nav
        aria-label="과제 안내 페이지네이션"
        className="mt-10 flex flex-wrap items-center justify-center gap-3 text-[16px] text-gray-4 sm:mt-11 sm:gap-4 sm:text-[18px] lg:gap-5"
      >
        <button
          type="button"
          onClick={() => setCurrentPage(1)}
          disabled={resolvedCurrentPage === 1}
          className="cursor-pointer disabled:cursor-auto disabled:opacity-40"
        >
          &laquo;
        </button>
        <button
          type="button"
          onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
          disabled={resolvedCurrentPage === 1}
          className="cursor-pointer disabled:cursor-auto disabled:opacity-40"
        >
          &lsaquo;
        </button>

        {pageNumbers.map((pageNumber) => (
          <button
            key={pageNumber}
            type="button"
            onClick={() => setCurrentPage(pageNumber)}
            className={
              pageNumber === resolvedCurrentPage
                ? "font-semibold text-white-1"
                : "cursor-pointer text-gray-4"
            }
            aria-current={pageNumber === resolvedCurrentPage ? "page" : undefined}
          >
            {pageNumber}
          </button>
        ))}

        <button
          type="button"
          onClick={() =>
            setCurrentPage((prev) => Math.min(prev + 1, totalPages))
          }
          disabled={resolvedCurrentPage === totalPages}
          className="cursor-pointer disabled:cursor-auto disabled:opacity-40"
        >
          &rsaquo;
        </button>
        <button
          type="button"
          onClick={() => setCurrentPage(totalPages)}
          disabled={resolvedCurrentPage === totalPages}
          className="cursor-pointer disabled:cursor-auto disabled:opacity-40"
        >
          &raquo;
        </button>
      </nav>
    </section>
  );
}
