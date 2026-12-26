"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  COMMON_SPACE_ASSIGNMENT_EMPTY_TITLE_BY_PART,
  COMMON_SPACE_ASSIGNMENT_STATUS_MESSAGE,
} from "../assignments/constants";
import {
  commonSpaceAssignmentApiDataSource,
} from "../assignments/source";
import {
  cacheAssignmentSubmissionFiles,
  clearCachedAssignmentSubmissionFiles,
} from "../assignments/submissionFileName";
import type {
  CommonSpaceAssignmentListItem,
  CommonSpaceAssignmentSubmissionRequest,
} from "../assignments/types";
import AssignmentCard from "../components/AssignmentCard";
import NoticeCard from "../components/NoticeCard";
import {
  buildCommonSpaceAssignmentDetailHref,
  buildCommonSpaceHref,
  buildCommonSpaceMaterialDetailHref,
  buildCommonSpaceNoticeDetailHref,
} from "../config";
import {
  COMMON_SPACE_MATERIAL_EMPTY_TITLE_BY_PART,
  COMMON_SPACE_MATERIAL_STATUS_MESSAGE,
} from "../materials/constants";
import {
  commonSpaceMaterialApiDataSource,
  getLatestCommonSpaceMaterialItems,
  hydrateCommonSpaceMaterialSummaries,
} from "../materials/source";
import {
  COMMON_SPACE_NOTICE_EMPTY_TITLE_BY_PART,
  COMMON_SPACE_NOTICE_STATUS_MESSAGE,
} from "../notices/constants";
import {
  commonSpaceNoticeApiDataSource,
  excludeCommonSpacePinnedNoticeItems,
} from "../notices/source";
import type { CommonSpacePartId } from "../types";

type HomeSectionProps = {
  /** 현재 홈에서 보여줄 파트 식별자 */
  partId: CommonSpacePartId;
};

/**
 * 홈의 한 영역이 가지는 조회 상태다.
 * 영역마다 따로 보관해 한 영역의 실패가 다른 영역의 목록을 비우지 않게 한다.
 */
type HomeAreaState<TItem> =
  | { status: "loading" }
  | { status: "error" }
  | { status: "empty" }
  | {
      status: "ready";
      /** 조회에 성공한 한 건 이상의 항목 */
      items: TItem[];
    };

/**
 * 홈의 한 영역을 표시하고 다시 조회하는 데 필요한 값이다.
 */
type HomeArea<TItem> = {
  /** 현재 화면에 반영할 조회 상태 */
  state: HomeAreaState<TItem>;
  /** 표시 중인 목록을 유지한 채 최신 결과로 교체한다. 실패해도 거부되지 않고 오류 상태가 된다. */
  refresh: () => Promise<void>;
  /** 로딩 상태로 되돌린 뒤 이 영역만 다시 조회한다. */
  retry: () => void;
};

type HomeAreaMessageProps = {
  /** 영역 안에 표시할 상태 문구 */
  message: string;
  /** 다시 시도 동작. 조회에 실패한 영역에만 전달한다. */
  onRetry?: () => void;
};

/**
 * 홈 공지 영역 조회에 실패했을 때 표시할 문구다.
 */
const HOME_NOTICE_ERROR_MESSAGE = "공지사항을 불러오지 못했습니다.";

/**
 * 홈 공지 목록 카드에 사용할 장식 이미지 경로다.
 */
const HOME_NOTICE_BACKGROUND_IMAGE_SRC = "/images/lions/lion-stand-half.webp";

/**
 * 홈 세션 자료 프리뷰에서 대표 이미지가 없을 때 사용할 기본 썸네일 경로다.
 */
const HOME_MATERIAL_DEFAULT_THUMBNAIL_SRC = "/images/commonSpace/default.webp";

/**
 * 홈 프리뷰에서 노출할 일반 공지 최대 개수다.
 */
const HOME_NOTICE_PREVIEW_LIMIT = 6;

/**
 * 홈 프리뷰에서 노출할 세션 자료 최대 개수다.
 */
const HOME_MATERIAL_PREVIEW_LIMIT = 4;

/**
 * 홈 프리뷰에서 노출할 과제 최대 개수다.
 */
const HOME_ASSIGNMENT_PREVIEW_LIMIT = 3;

/**
 * 홈 섹션이 현재 사용할 공지 데이터 소스다.
 */
const commonSpaceNoticeDataSource = commonSpaceNoticeApiDataSource;

/**
 * 홈 섹션이 현재 사용할 세션 자료 데이터 소스다.
 */
const commonSpaceMaterialDataSource = commonSpaceMaterialApiDataSource;

/**
 * 홈 섹션이 현재 사용할 과제 데이터 소스다.
 */
const commonSpaceAssignmentDataSource = commonSpaceAssignmentApiDataSource;

/**
 * 홈에서 과제 프리뷰용 최신 과제 3개를 추린다.
 */
function getHomePreviewAssignmentItems(items: CommonSpaceAssignmentListItem[]) {
  return [...items]
    .sort(
      (leftItem, rightItem) =>
        new Date(rightItem.deadlineAt).getTime() -
        new Date(leftItem.deadlineAt).getTime(),
    )
    .slice(0, HOME_ASSIGNMENT_PREVIEW_LIMIT);
}

/**
 * 모든 파트에 공통으로 노출할 pinned 공지를 조회한다.
 * 공용 조회 함수는 실패를 빈 목록으로 바꾸므로, 홈에서 오류를 구분하려고 목록 API를 직접 사용한다.
 */
async function loadHomePinnedNoticeItems() {
  const response = await commonSpaceNoticeDataSource.getList({
    page: 0,
    size: 100,
  });

  return response.items.filter((item) => item.isPinned);
}

/**
 * 현재 파트의 공지를 조회한다.
 * pinned 공지 제외와 개수 제한은 pinned 공지 조회 결과를 아는 화면에서 적용한다.
 */
async function loadHomeNoticeItems(partId: CommonSpacePartId) {
  const response = await commonSpaceNoticeDataSource.getList({
    partId,
    page: 0,
    size: 100,
  });

  return response.items;
}

/**
 * 현재 파트의 최신 세션 자료 프리뷰를 조회한다.
 * 표시할 자료를 먼저 추린 뒤 그 자료의 상세만 요청한다.
 */
async function loadHomeMaterialItems(partId: CommonSpacePartId) {
  const response = await commonSpaceMaterialDataSource.getList({
    partId,
    page: 0,
    size: 100,
  });

  return hydrateCommonSpaceMaterialSummaries(
    commonSpaceMaterialDataSource,
    getLatestCommonSpaceMaterialItems(
      response.items,
      HOME_MATERIAL_PREVIEW_LIMIT,
    ),
  );
}

/**
 * 현재 파트의 과제 프리뷰를 조회한다.
 */
async function loadHomeAssignmentItems(partId: CommonSpacePartId) {
  const response = await commonSpaceAssignmentDataSource.getList({ partId });

  return getHomePreviewAssignmentItems(response.items);
}

/**
 * 홈의 한 영역을 독립적으로 조회하고 상태를 관리한다.
 * 가장 최근 요청의 결과만 반영하므로 재시도 전 응답이나 언마운트 뒤 응답은 무시된다.
 *
 * @param partId 조회할 파트 식별자
 * @param loadItems 영역 목록을 조회하는 함수. 렌더링마다 바뀌면 다시 조회하므로 모듈 수준 함수를 전달한다.
 * @returns 영역의 조회 상태와 재조회 동작
 */
function useHomeArea<TItem>(
  partId: CommonSpacePartId,
  loadItems: (partId: CommonSpacePartId) => Promise<TItem[]>,
): HomeArea<TItem> {
  /** 영역의 현재 조회 상태다. */
  const [state, setState] = useState<HomeAreaState<TItem>>({
    status: "loading",
  });

  /** 마지막으로 시작한 요청의 순번이다. 순번이 다른 응답은 오래된 응답으로 본다. */
  const requestSequenceRef = useRef(0);

  /** 새 요청을 시작하고, 완료 시점에도 최신 요청일 때만 결과를 반영한다. */
  const refresh = useCallback(async () => {
    requestSequenceRef.current += 1;
    const requestSequence = requestSequenceRef.current;
    let nextState: HomeAreaState<TItem>;

    try {
      const items = await loadItems(partId);
      nextState =
        items.length > 0 ? { status: "ready", items } : { status: "empty" };
    } catch {
      nextState = { status: "error" };
    }

    if (requestSequence === requestSequenceRef.current) {
      setState(nextState);
    }
  }, [loadItems, partId]);

  /** 오류 안내를 로딩 상태로 바꾸고 이 영역만 다시 조회한다. */
  const retry = useCallback(() => {
    setState({ status: "loading" });
    void refresh();
  }, [refresh]);

  useEffect(() => {
    void refresh();

    return () => {
      requestSequenceRef.current += 1;
    };
  }, [refresh]);

  return { state, refresh, retry };
}

/**
 * 홈 영역의 로딩·빈 상태·오류 안내를 렌더링한다.
 */
function HomeAreaMessage({ message, onRetry }: HomeAreaMessageProps) {
  return (
    <div
      role={onRetry ? "alert" : "status"}
      className="rounded-[18px] border border-gray-6 bg-[#202329] px-6 py-14 text-center"
    >
      <p className="text-[18px] font-medium text-gray-3">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-6 cursor-pointer rounded-full bg-main-1 px-8 py-3 text-[14px] font-bold text-white-1 lg:text-[16px]"
        >
          다시 시도
        </button>
      ) : null}
    </div>
  );
}

/**
 * 공통 공간 메인 홈 섹션을 렌더링한다.
 * 파트가 바뀌면 새로 마운트해 이전 파트의 목록과 늦은 응답이 섞이지 않게 한다.
 */
export default function HomeSection({ partId }: HomeSectionProps) {
  return <HomeSectionContent key={partId} partId={partId} />;
}

/**
 * 한 파트의 홈 영역들을 각각 조회해 렌더링한다.
 */
function HomeSectionContent({ partId }: HomeSectionProps) {
  const router = useRouter();

  /** 상단에 고정 노출하는 pinned 공지 영역이다. */
  const pinnedNoticeArea = useHomeArea(partId, loadHomePinnedNoticeItems);

  /** 전체 공지 프리뷰 영역이다. */
  const noticeArea = useHomeArea(partId, loadHomeNoticeItems);

  /** 세션 자료 프리뷰 영역이다. */
  const materialArea = useHomeArea(partId, loadHomeMaterialItems);

  /** 과제 프리뷰 영역이다. */
  const assignmentArea = useHomeArea(partId, loadHomeAssignmentItems);

  /** 상단에 표시할 pinned 공지 목록이다. */
  const pinnedNoticeItems =
    pinnedNoticeArea.state.status === "ready"
      ? pinnedNoticeArea.state.items
      : [];

  /** pinned 공지 조회가 끝나지 않아 공지의 표시 위치를 확정할 수 없는지 여부다. */
  const isPinnedNoticeLoading = pinnedNoticeArea.state.status === "loading";

  /**
   * 상단 pinned 공지와 겹치지 않는 공지 프리뷰 목록이다.
   * pinned 공지 조회에 실패하면 고정 공지도 이 목록에 남겨 누락을 막는다.
   */
  const noticeItems =
    noticeArea.state.status === "ready"
      ? excludeCommonSpacePinnedNoticeItems(
          noticeArea.state.items,
          pinnedNoticeItems,
        )
          .filter((item) => !isPinnedNoticeLoading || !item.isPinned)
          .slice(0, HOME_NOTICE_PREVIEW_LIMIT)
      : [];

  /**
   * 공지 영역에 로딩 안내를 표시할지 여부다.
   * 고정 공지만 있는 파트는 pinned 공지 조회가 끝날 때까지 빈 영역 대신 로딩으로 표시한다.
   */
  const isNoticeLoading =
    noticeArea.state.status === "loading" ||
    (noticeArea.state.status === "ready" &&
      noticeItems.length === 0 &&
      isPinnedNoticeLoading);

  /**
   * 상단에 pinned 공지 오류를 따로 표시할지 여부다.
   * 전체 공지도 실패하면 같은 문구가 두 번 보이지 않도록 전체 공지 영역에서만 안내한다.
   */
  const shouldShowPinnedNoticeError =
    pinnedNoticeArea.state.status === "error" &&
    (noticeArea.state.status === "ready" ||
      noticeArea.state.status === "empty");

  /**
   * 전체 공지를 다시 조회한다.
   * pinned 공지도 실패했다면 이 버튼이 유일한 재시도 수단이므로 함께 조회한다.
   */
  function handleNoticeRetry() {
    noticeArea.retry();

    if (pinnedNoticeArea.state.status === "error") {
      pinnedNoticeArea.retry();
    }
  }

  /**
   * 공지 상세 화면으로 이동한다.
   */
  function handleNoticeClick(noticeId: number) {
    router.push(buildCommonSpaceNoticeDetailHref(partId, noticeId));
  }

  /**
   * 상단 pinned 공지 카드는 해당 공지의 원래 파트 기준으로 상세 화면을 연다.
   */
  function handlePinnedNoticeClick(
    noticePartId: CommonSpacePartId,
    noticeId: number,
  ) {
    router.push(buildCommonSpaceNoticeDetailHref(noticePartId, noticeId));
  }

  /**
   * 세션 자료 상세 화면으로 이동한다.
   */
  function handleMaterialClick(materialId: number) {
    router.push(buildCommonSpaceMaterialDetailHref(partId, materialId));
  }

  /**
   * 과제 프리뷰 카드 클릭 시 과제 상세 화면으로 이동한다.
   */
  function handleAssignmentClick(assignmentId: number) {
    router.push(buildCommonSpaceAssignmentDetailHref(partId, assignmentId));
  }

  /**
   * 홈 과제 프리뷰 카드에서 제출/재제출 후 과제 영역만 다시 불러온다.
   * 재조회 실패는 과제 영역의 오류 상태로 표시하므로 제출 실패로 전달되지 않는다.
   */
  async function handleAssignmentSubmit(
    assignmentId: number,
    submissionState: CommonSpaceAssignmentListItem["submissionState"],
    payload: CommonSpaceAssignmentSubmissionRequest,
  ) {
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

    await assignmentArea.refresh();
  }

  /**
   * 홈 과제 프리뷰 카드에서 제출 취소 후 과제 영역만 다시 불러온다.
   */
  async function handleAssignmentCancel(assignmentId: number) {
    await commonSpaceAssignmentDataSource.deleteSubmission(assignmentId);
    clearCachedAssignmentSubmissionFiles(assignmentId);

    await assignmentArea.refresh();
  }

  /**
   * 전체 공지 화면으로 이동한다.
   */
  function handleMoveToNoticeSection() {
    router.push(buildCommonSpaceHref(partId, "notices"));
  }

  /**
   * 세션 자료 공유 화면으로 이동한다.
   */
  function handleMoveToMaterialSection() {
    router.push(buildCommonSpaceHref(partId, "materials"));
  }

  /**
   * 과제 안내 및 제출 화면으로 이동한다.
   */
  function handleMoveToAssignmentSection() {
    router.push(buildCommonSpaceHref(partId, "assignments"));
  }

  return (
    <section className="flex flex-col gap-28.5">
      {shouldShowPinnedNoticeError ? (
        <HomeAreaMessage
          message={HOME_NOTICE_ERROR_MESSAGE}
          onRetry={pinnedNoticeArea.retry}
        />
      ) : null}

      {pinnedNoticeItems.length > 0 ? (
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
        </div>
      ) : null}

      <div className="grid gap-10 lg:grid-cols-2">
        <section>
          <div className="flex items-center justify-between">
            <h3 className="text-[24px] font-bold text-white-1">전체 공지</h3>
            <button
              type="button"
              onClick={handleMoveToNoticeSection}
              className="flex gap-3.75 cursor-pointer text-[20px] leading-[1.27] font-medium text-gray-4"
            >
              더보기
              <Image
                src="/icons/right.svg"
                alt=">"
                width={7}
                height={14}
                className="w-[7px]"
              />
            </button>
          </div>
          <div className="mt-8 h-[5px] w-full bg-main-1" />
          <div className="mt-16.75">
            {isNoticeLoading ? (
              <HomeAreaMessage
                message={COMMON_SPACE_NOTICE_STATUS_MESSAGE.loading}
              />
            ) : noticeArea.state.status === "error" ? (
              <HomeAreaMessage
                message={HOME_NOTICE_ERROR_MESSAGE}
                onRetry={handleNoticeRetry}
              />
            ) : noticeArea.state.status === "empty" ? (
              <HomeAreaMessage
                message={COMMON_SPACE_NOTICE_EMPTY_TITLE_BY_PART[partId]}
              />
            ) : (
              <ul className="flex flex-col gap-3.5">
                {noticeItems.map((item) => (
                  <li key={item.id}>
                    <NoticeCard
                      title={item.title}
                      isNew={item.isNew}
                      onClick={() => handleNoticeClick(item.id)}
                      displayVariant="home"
                      backgroundImageSrc={HOME_NOTICE_BACKGROUND_IMAGE_SRC}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between">
            <h3 className="text-[24px] font-bold text-white-1">
              세션 자료 공유
            </h3>
            <button
              type="button"
              onClick={handleMoveToMaterialSection}
              className="flex items-center gap-3.75 cursor-pointer text-[20px] font-medium text-gray-4"
            >
              더보기
              <Image
                src="/icons/right.svg"
                alt=">"
                width={7}
                height={14}
                className="w-[7px]"
              />
            </button>
          </div>
          <div className="mt-8 h-[5px] w-full bg-main-1" />
          <div className="mt-16.75">
            {materialArea.state.status === "loading" ? (
              <HomeAreaMessage
                message={COMMON_SPACE_MATERIAL_STATUS_MESSAGE.loading}
              />
            ) : materialArea.state.status === "error" ? (
              <HomeAreaMessage
                message={COMMON_SPACE_MATERIAL_STATUS_MESSAGE.error}
                onRetry={materialArea.retry}
              />
            ) : materialArea.state.status === "empty" ? (
              <HomeAreaMessage
                message={COMMON_SPACE_MATERIAL_EMPTY_TITLE_BY_PART[partId]}
              />
            ) : (
              <ul className="grid grid-cols-2 gap-x-5.25 gap-y-7.75">
                {materialArea.state.items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleMaterialClick(item.id)}
                      className="w-full cursor-pointer text-left"
                    >
                      <div className="overflow-hidden rounded-[16px] bg-[#434958]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.thumbnailSrc ?? HOME_MATERIAL_DEFAULT_THUMBNAIL_SRC}
                          alt={item.thumbnailAlt ?? `${item.title} 썸네일`}
                          className="h-[210px] w-full object-cover"
                        />
                      </div>
                      <p className="mt-4.25 line-clamp-1 text-[20px] font-bold text-white-1">
                        {item.title}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      <section>
        <div className="flex items-center justify-between">
          <h3 className="text-[24px] font-bold text-white-1">
            과제 안내 & 제출
          </h3>
          <button
            type="button"
            onClick={handleMoveToAssignmentSection}
            className="flex items-center gap-3.75 cursor-pointer text-[20px] font-medium text-gray-4"
          >
            더보기
            <Image
              src="/icons/right.svg"
              alt=">"
              width={7}
              height={14}
              className="w-[7px]"
            />
          </button>
        </div>
        <div className="mt-8 h-[5px] w-full bg-main-1" />

        <div className="mt-16.75">
          {assignmentArea.state.status === "loading" ? (
            <HomeAreaMessage
              message={COMMON_SPACE_ASSIGNMENT_STATUS_MESSAGE.loading}
            />
          ) : assignmentArea.state.status === "error" ? (
            <HomeAreaMessage
              message={COMMON_SPACE_ASSIGNMENT_STATUS_MESSAGE.error}
              onRetry={assignmentArea.retry}
            />
          ) : assignmentArea.state.status === "empty" ? (
            <HomeAreaMessage
              message={COMMON_SPACE_ASSIGNMENT_EMPTY_TITLE_BY_PART[partId]}
            />
          ) : (
            <ul className="flex flex-col gap-6">
              {assignmentArea.state.items.map((item) => (
                <AssignmentCard
                  key={item.id}
                  assignment={item}
                  onClick={() => handleAssignmentClick(item.id)}
                  onSubmit={(payload) =>
                    handleAssignmentSubmit(item.id, item.submissionState, payload)
                  }
                  onCancelSubmission={() => handleAssignmentCancel(item.id)}
                />
              ))}
            </ul>
          )}
        </div>
      </section>

      <p className="mt-60.5 text-center text-[14px] font-semibold leading-normal text-gray-5">
        LIKE LION UNIV.
        <br />
        X<br />
        SAHMYOOK UNIV.
      </p>
      <Image
        src="/images/lions/peek.webp"
        alt="라이언 빼꼼"
        width={476}
        height={408}
        quality={90}
        className="mx-auto w-61.5 object-contain"
      />
    </section>
  );
}
