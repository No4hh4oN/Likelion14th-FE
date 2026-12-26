"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  buildCommonSpaceMaterialDetailHref,
  buildCommonSpaceNoticeDetailHref,
  buildCommonSpaceQnaDetailHref,
} from "@/features/public/commonSpace/config";
import { buildCommonSpaceViewerDisplayName } from "@/features/public/commonSpace/author";
import { getCommonSpaceMaterialDetail } from "@/features/public/commonSpace/materials/api";
import { getCommonSpaceNoticeDetail } from "@/features/public/commonSpace/notices/api";
import { getCommonSpaceQnaDetail } from "@/features/public/commonSpace/qna/api";
import { toKstTimestamp } from "@/lib/dateTime";
import { getMyProfile, getNoticeList, getQnaList } from "../api";
import type { MyPageUser } from "../types";
import MyCalendarSection from "./MyCalendarSection";

/** 게시글 목록 페이지네이션 크기입니다. */
const POSTS_PAGE_SIZE = 6;

/** 최근 활동을 넉넉히 가져오기 위한 최대 조회 크기입니다. */
const MAX_FETCH_SIZE = 100;

type ActivityPostCategory = "질의응답" | "전체 공지" | "세션 자료 공유";

type ActivityPostItem = {
  id: string;
  category: ActivityPostCategory;
  title: string;
  createdAt: string;
  href: string;
};

type MyActivityTabProps = {
  user: MyPageUser;
};

/**
 * 마이페이지 공지 목록 파트 값을 commonSpace 파트 식별자로 변환합니다.
 */
function mapActivityPartToCommonSpacePartId(
  part?: string | null,
): "all" | "front-end" | "back-end" | "ai-ml" | "pm-design" {
  if (part === "FRONTEND") {
    return "front-end";
  }

  if (part === "BACKEND") {
    return "back-end";
  }

  if (part === "AI_ML") {
    return "ai-ml";
  }

  if (part === "PM_DESIGN") {
    return "pm-design";
  }

  return "all";
}

/**
 * 게시글 상세의 작성자명이 현재 사용자와 일치하는지 판별합니다.
 */
function isMyActivityAuthor(
  authorName: string | undefined,
  viewerDisplayName: string,
  fallbackName: string,
) {
  if (!authorName) {
    return false;
  }

  return (
    authorName === viewerDisplayName ||
    authorName === fallbackName ||
    authorName.startsWith(`${fallbackName} (`)
  );
}

/**
 * 최근 게시글 목록에 사용할 페이지 버튼 토큰을 계산합니다.
 */
function buildPostPageTokens(
  currentPage: number,
  totalPages: number,
): string[] {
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
 * 마이페이지 활동 탭입니다. 내가 쓴 글을 최신순으로 나누어 보여 주고 아래에 달력을 표시합니다.
 */
export default function MyActivityTab({ user }: MyActivityTabProps) {
  const router = useRouter();
  const [postItems, setPostItems] = useState<ActivityPostItem[]>([]);
  const [isPostsLoading, setIsPostsLoading] = useState(true);
  const [postsErrorMessage, setPostsErrorMessage] = useState("");
  /** 사용자가 마지막으로 선택한 페이지입니다. 글이 줄면 마지막 페이지를 넘을 수 있어 화면에는 currentPostPage를 씁니다. */
  const [postPage, setPostPage] = useState(1);

  useEffect(() => {
    let isMounted = true;

    const fetchActivityPosts = async () => {
      setIsPostsLoading(true);
      setPostsErrorMessage("");

      try {
        const [profileResult, qnaResult, noticeResult] = await Promise.allSettled([
          getMyProfile(),
          getQnaList({
            page: 0,
            size: MAX_FETCH_SIZE,
          }),
          getNoticeList({
            page: 0,
            size: MAX_FETCH_SIZE,
          }),
        ]);

        if (!isMounted) {
          return;
        }

        const nextItems: ActivityPostItem[] = [];
        const viewerDisplayName =
          profileResult.status === "fulfilled"
            ? buildCommonSpaceViewerDisplayName(profileResult.value, user.name)
            : user.name;

        if (qnaResult.status === "fulfilled") {
          const qnaActivityResults = await Promise.allSettled(
            qnaResult.value.qnaList.map(async (qnaItem) => {
              const qnaDetail = await getCommonSpaceQnaDetail(qnaItem.qnaId);

              if (
                !isMyActivityAuthor(
                  qnaDetail.authorName,
                  viewerDisplayName,
                  user.name,
                )
              ) {
                return null;
              }

              return {
                id: `qna-${qnaItem.qnaId}`,
                category: "질의응답",
                title: qnaItem.title,
                createdAt: qnaItem.updatedAt || qnaItem.createdAt,
                href: buildCommonSpaceQnaDetailHref("all", qnaItem.qnaId),
              } satisfies ActivityPostItem;
            }),
          );

          qnaActivityResults.forEach((result) => {
            if (result.status === "fulfilled" && result.value) {
              nextItems.push(result.value);
            }
          });
        }

        if (noticeResult.status === "fulfilled") {
          const noticeActivityResults = await Promise.allSettled(
            noticeResult.value.noticeList.map(async (noticeItem) => {
              const commonSpacePartId = mapActivityPartToCommonSpacePartId(
                noticeItem.part,
              );

              if (noticeItem.category === "SESSION_DATA") {
                const materialDetail = await getCommonSpaceMaterialDetail(
                  noticeItem.noticeId,
                );

                if (
                  !isMyActivityAuthor(
                    materialDetail.authorName,
                    viewerDisplayName,
                    user.name,
                  )
                ) {
                  return null;
                }

                return {
                  id: `material-${noticeItem.noticeId}`,
                  category: "세션 자료 공유",
                  title: noticeItem.title,
                  createdAt: noticeItem.createdAt,
                  href: buildCommonSpaceMaterialDetailHref(
                    commonSpacePartId,
                    noticeItem.noticeId,
                  ),
                } satisfies ActivityPostItem;
              }

              const noticeDetail = await getCommonSpaceNoticeDetail(
                noticeItem.noticeId,
              );

              if (
                !isMyActivityAuthor(
                  noticeDetail.authorName,
                  viewerDisplayName,
                  user.name,
                )
              ) {
                return null;
              }

              return {
                id: `notice-${noticeItem.noticeId}`,
                category: "전체 공지",
                title: noticeItem.title,
                createdAt: noticeItem.createdAt,
                href: buildCommonSpaceNoticeDetailHref(
                  commonSpacePartId,
                  noticeItem.noticeId,
                ),
              } satisfies ActivityPostItem;
            }),
          );

          noticeActivityResults.forEach((result) => {
            if (result.status === "fulfilled" && result.value) {
              nextItems.push(result.value);
            }
          });
        }

        nextItems.sort(
          (a, b) =>
            toKstTimestamp(b.createdAt, 0) - toKstTimestamp(a.createdAt, 0),
        );

        setPostItems(nextItems);
        setPostPage(1);

        if (
          qnaResult.status === "rejected" &&
          noticeResult.status === "rejected"
        ) {
          setPostsErrorMessage(
            "게시글을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.",
          );
        }
      } catch {
        if (!isMounted) {
          return;
        }

        setPostItems([]);
        setPostPage(1);
        setPostsErrorMessage(
          "게시글을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.",
        );
      } finally {
        if (isMounted) {
          setIsPostsLoading(false);
        }
      }
    };

    void fetchActivityPosts();

    return () => {
      isMounted = false;
    };
  }, [user.name]);

  /** 내가 쓴 글의 전체 페이지 수입니다. 글이 없어도 1입니다. */
  const totalPostPages = useMemo(
    () => Math.max(1, Math.ceil(postItems.length / POSTS_PAGE_SIZE)),
    [postItems.length],
  );

  /** 실제로 존재하는 페이지 안으로 맞춘 현재 페이지입니다. */
  const currentPostPage = Math.min(postPage, totalPostPages);

  /** 현재 페이지에 표시할 글 목록입니다. */
  const pagedPostItems = useMemo(() => {
    const startIndex = (currentPostPage - 1) * POSTS_PAGE_SIZE;
    return postItems.slice(startIndex, startIndex + POSTS_PAGE_SIZE);
  }, [currentPostPage, postItems]);

  /** 페이지 이동 버튼에 표시할 번호와 생략 표시입니다. */
  const postPageTokens = useMemo(
    () => buildPostPageTokens(currentPostPage, totalPostPages),
    [currentPostPage, totalPostPages],
  );

  /**
   * 목록에서 선택한 게시글 상세 화면으로 이동합니다.
   * @param href 이동할 경로
   */
  const handlePostRowClick = (href: string) => {
    router.push(href);
  };

  return (
    <div className="mt-6 space-y-8">
      <section>
        <h3 className="text-[24px] font-bold text-white">내가 쓴 글</h3>
        <div className="mt-3 rounded-[8px] border border-white/10 bg-[#363944]">
          <div className="grid grid-cols-[120px_minmax(0,1fr)] border-b border-white/10 px-4 py-3 text-[12px] text-white/55 lg:text-[13px]">
            <span className="font-medium">카테고리</span>
            <span className="font-medium">제목</span>
          </div>

          {isPostsLoading ? (
            <p className="px-4 py-8 text-center text-[13px] text-white/70">
              게시글을 불러오는 중입니다.
            </p>
          ) : null}

          {!isPostsLoading && postsErrorMessage ? (
            <p className="px-4 py-8 text-center text-[13px] text-[#ff9ea8]">
              {postsErrorMessage}
            </p>
          ) : null}

          {!isPostsLoading &&
          !postsErrorMessage &&
          pagedPostItems.length === 0 ? (
            <p className="px-4 py-8 text-center text-[13px] text-white/70">
              표시할 게시글이 없습니다.
            </p>
          ) : null}

          {!isPostsLoading && !postsErrorMessage ? (
            <ul>
              {pagedPostItems.map((postItem) => (
                <li
                  key={postItem.id}
                  className="border-b border-white/5 last:border-b-0"
                >
                  <button
                    type="button"
                    onClick={() => handlePostRowClick(postItem.href)}
                    className="grid w-full grid-cols-[120px_minmax(0,1fr)] items-center px-4 py-3 text-left text-[12px] transition-colors hover:bg-white/5 lg:text-[13px]"
                  >
                    <span className="text-white/75">{postItem.category}</span>
                    <span className="truncate text-white/90">
                      {postItem.title}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {!isPostsLoading && !postsErrorMessage && postItems.length > 0 ? (
          <div className="mt-4 flex items-center justify-center gap-2 text-[12px] text-white/65">
            <button
              type="button"
              onClick={() => setPostPage(Math.max(currentPostPage - 1, 1))}
              disabled={currentPostPage === 1}
              className="rounded px-2 py-1 disabled:opacity-35"
            >
              이전
            </button>

            {postPageTokens.map((token, index) => {
              if (token === "...") {
                return (
                  <span key={`${token}-${index}`} className="px-1">
                    ...
                  </span>
                );
              }

              const pageNumber = Number(token);
              const isActivePage = pageNumber === currentPostPage;

              return (
                <button
                  key={token}
                  type="button"
                  onClick={() => setPostPage(pageNumber)}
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
                setPostPage(Math.min(currentPostPage + 1, totalPostPages))
              }
              disabled={currentPostPage >= totalPostPages}
              className="rounded px-2 py-1 disabled:opacity-35"
            >
              다음
            </button>
          </div>
        ) : null}
      </section>

      <MyCalendarSection user={user} />
    </div>
  );
}
