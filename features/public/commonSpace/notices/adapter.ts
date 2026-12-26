import type { CommonSpacePartId } from "../types";
import { toCommonSpaceAuthorView } from "../author";
import { normalizeAssetUrl } from "@/lib/assetUrl";
import { toKstTimestamp } from "@/lib/dateTime";
import {
  COMMON_SPACE_NOTICE_CATEGORY,
  DEFAULT_COMMON_SPACE_NOTICE_PAGE,
  DEFAULT_COMMON_SPACE_NOTICE_PAGE_SIZE,
} from "./constants";
import type {
  CommonSpaceNoticeApiPart,
  CommonSpaceNoticeAttachment,
  CommonSpaceNoticeCommentApiItem,
  CommonSpaceNoticeCommentFileApiItem,
  CommonSpaceNoticeCommentImage,
  CommonSpaceNoticeCommentItem,
  CommonSpaceNoticeDetailApiResponse,
  CommonSpaceNoticeDetailItem,
  CommonSpaceNoticeFileApiItem,
  CommonSpaceNoticeListApiResponse,
  CommonSpaceNoticeListItem,
  CommonSpaceNoticeListQuery,
  CommonSpaceNoticeListResult,
  CommonSpaceNoticeSummaryApiItem,
} from "./types";

type CommonSpaceNoticeListApiParams = {
  page: number;
  size: number;
  category: typeof COMMON_SPACE_NOTICE_CATEGORY;
  part?: CommonSpaceNoticeApiPart;
};

const commonSpacePartIdToNoticeApiPart: Record<
  CommonSpacePartId,
  CommonSpaceNoticeApiPart
> = {
  all: "ETC",
  "front-end": "FRONTEND",
  "back-end": "BACKEND",
  "ai-ml": "AI_ML",
  "pm-design": "PM_DESIGN",
};

const noticeApiPartToCommonSpacePartId: Record<
  CommonSpaceNoticeApiPart,
  CommonSpacePartId
> = {
  FRONTEND: "front-end",
  BACKEND: "back-end",
  AI_ML: "ai-ml",
  PM_DESIGN: "pm-design",
  ETC: "all",
};

/**
 * 공지 NEW 뱃지를 표시할 기준 기간(ms)이다.
 */
const COMMON_SPACE_NOTICE_NEW_BADGE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * 공통공간 파트 식별자를 공지 API 파트 값으로 변환한다.
 * `all`은 공통 공간 공지를 의미하므로 API의 `ETC`와 매핑한다.
 */
export function mapCommonSpacePartIdToNoticeApiPart(
  partId: CommonSpacePartId = "all",
): CommonSpaceNoticeApiPart {
  return commonSpacePartIdToNoticeApiPart[partId];
}

/**
 * 공지 API의 part 값을 공통공간 파트 식별자로 정규화한다.
 * 알 수 없는 값은 안전하게 all로 되돌린다.
 */
export function mapNoticeApiPartToCommonSpacePartId(
  part: CommonSpaceNoticeApiPart | string,
): CommonSpacePartId {
  if (part in noticeApiPartToCommonSpacePartId) {
    return noticeApiPartToCommonSpacePartId[part as CommonSpaceNoticeApiPart];
  }

  return "all";
}

/**
 * 공지 목록 조회용 API 파라미터를 생성한다.
 */
export function buildCommonSpaceNoticeListParams(
  query: CommonSpaceNoticeListQuery = {},
): CommonSpaceNoticeListApiParams {
  const page = query.page ?? DEFAULT_COMMON_SPACE_NOTICE_PAGE;
  const size = query.size ?? DEFAULT_COMMON_SPACE_NOTICE_PAGE_SIZE;
  const part =
    query.partId !== undefined
      ? mapCommonSpacePartIdToNoticeApiPart(query.partId)
      : undefined;

  return {
    page,
    size,
    category: COMMON_SPACE_NOTICE_CATEGORY,
    ...(part ? { part } : {}),
  };
}

/**
 * 공지 작성 시각이 NEW 뱃지 노출 기준(1주일 이내)에 해당하는지 판별한다.
 *
 * @param createdAt 서버에서 받은 작성 시각
 * @param now 기준 시각
 * @returns 1주일 이내에 작성했으면 true. 미래이거나 해석할 수 없는 시각이면 false
 */
export function isCommonSpaceNoticeNew(
  createdAt: string,
  now: Date = new Date(),
) {
  /** 작성 후 지난 시간(ms)이다. 작성 시각을 해석할 수 없으면 NaN이라 아래 비교가 모두 false가 된다. */
  const ageMs = now.getTime() - toKstTimestamp(createdAt);

  return ageMs >= 0 && ageMs <= COMMON_SPACE_NOTICE_NEW_BADGE_MAX_AGE_MS;
}

/**
 * 목록 API 단일 아이템을 화면용 목록 아이템으로 변환한다.
 */
export function toCommonSpaceNoticeListItem(
  item: CommonSpaceNoticeSummaryApiItem,
  now: Date = new Date(),
): CommonSpaceNoticeListItem {
  return {
    id: item.noticeId,
    title: item.title,
    partId: mapNoticeApiPartToCommonSpacePartId(item.part),
    createdAt: item.createdAt,
    fileCount: item.fileCount,
    hasAttachments: item.fileCount > 0,
    isPinned: item.pinned,
    isNew: isCommonSpaceNoticeNew(item.createdAt, now),
  };
}

/**
 * 목록 API 응답을 화면용 목록 결과로 변환한다.
 */
export function toCommonSpaceNoticeListResult(
  response: CommonSpaceNoticeListApiResponse,
  query: CommonSpaceNoticeListQuery = {},
): CommonSpaceNoticeListResult {
  const now = new Date();

  return {
    items: response.noticeList.map((item) => toCommonSpaceNoticeListItem(item, now)),
    page: {
      page: query.page ?? DEFAULT_COMMON_SPACE_NOTICE_PAGE,
      size: query.size ?? DEFAULT_COMMON_SPACE_NOTICE_PAGE_SIZE,
      totalPages: response.totalPages,
      totalElements: response.totalElements,
    },
  };
}

/**
 * 첨부파일 API 응답을 화면용 첨부파일 데이터로 변환한다.
 */
export function toCommonSpaceNoticeAttachment(
  file: CommonSpaceNoticeFileApiItem,
): CommonSpaceNoticeAttachment {
  return {
    id: file.fileId,
    name: file.originalFileName,
    url: normalizeAssetUrl(file.fileUrl) ?? file.fileUrl,
  };
}

/**
 * 댓글 첨부파일이 화면에 표시할 이미지인지 판별한다.
 */
export function isCommonSpaceNoticeCommentImageFile(
  file: CommonSpaceNoticeCommentFileApiItem,
) {
  if (file.contentType?.startsWith("image/")) {
    return true;
  }

  const normalizedExtension = file.fileExtension?.toLowerCase();

  return (
    normalizedExtension === "jpg" ||
    normalizedExtension === "jpeg" ||
    normalizedExtension === "png" ||
    normalizedExtension === "webp" ||
    normalizedExtension === "gif"
  );
}

/**
 * 댓글 첨부파일 API 응답을 화면용 이미지 아이템으로 변환한다.
 */
export function toCommonSpaceNoticeCommentImage(
  file: CommonSpaceNoticeCommentFileApiItem,
): CommonSpaceNoticeCommentImage {
  return {
    id: String(file.fileId),
    src: normalizeAssetUrl(file.fileUrl) ?? file.fileUrl,
    alt: file.originalFileName,
  };
}

/**
 * 댓글 API 응답을 화면용 댓글 아이템으로 변환한다.
 */
export function toCommonSpaceNoticeCommentItem(
  item: CommonSpaceNoticeCommentApiItem,
): CommonSpaceNoticeCommentItem {
  const authorView = toCommonSpaceAuthorView(item.author, {
    fallbackName: item.userName ?? "댓글 작성자",
  });

  return {
    id: item.commentId,
    authorName: authorView.authorName ?? item.userName ?? "댓글 작성자",
    authorDescription: authorView.authorDescription,
    profileImageSrc: authorView.profileImageSrc,
    profileImageAlt: authorView.profileImageAlt,
    content: item.content,
    images: item.files
      .filter(isCommonSpaceNoticeCommentImageFile)
      .map(toCommonSpaceNoticeCommentImage),
  };
}

/**
 * 공지 상세 API의 notice 객체를 화면용 상세 아이템으로 변환한다.
 */
export function toCommonSpaceNoticeDetailItem(
  response: CommonSpaceNoticeDetailApiResponse,
): CommonSpaceNoticeDetailItem {
  const attachments = response.files.map(toCommonSpaceNoticeAttachment);
  const notice = response.notice;
  const authorView = toCommonSpaceAuthorView(response.author, {
    fallbackName: "운영진",
  });

  return {
    id: notice.noticeId,
    title: notice.title,
    authorName: authorView.authorName,
    authorDescription: authorView.authorDescription,
    profileImageSrc: authorView.profileImageSrc,
    profileImageAlt: authorView.profileImageAlt,
    content: notice.content,
    partId: mapNoticeApiPartToCommonSpacePartId(notice.noticePart),
    status: notice.status,
    createdAt: notice.createdAt,
    updatedAt: notice.updatedAt,
    attachments,
    hasAttachments: attachments.length > 0,
    comments: response.comments.map(toCommonSpaceNoticeCommentItem),
  };
}
