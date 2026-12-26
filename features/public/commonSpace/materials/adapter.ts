import type { CommonSpacePartId } from "../types";
import { toCommonSpaceAuthorView } from "../author";
import { normalizeAssetUrl } from "@/lib/assetUrl";
import {
  isCommonSpaceNoticeNew,
  toCommonSpaceNoticeCommentItem,
} from "../notices/adapter";
import {
  COMMON_SPACE_MATERIAL_CATEGORY,
  DEFAULT_COMMON_SPACE_MATERIAL_PAGE,
  DEFAULT_COMMON_SPACE_MATERIAL_PAGE_SIZE,
} from "./constants";
import type {
  CommonSpaceMaterialApiPart,
  CommonSpaceMaterialAttachment,
  CommonSpaceMaterialDetailApiResponse,
  CommonSpaceMaterialDetailItem,
  CommonSpaceMaterialFileApiItem,
  CommonSpaceMaterialListApiResponse,
  CommonSpaceMaterialListItem,
  CommonSpaceMaterialListQuery,
  CommonSpaceMaterialListResult,
  CommonSpaceMaterialSummaryApiItem,
} from "./types";

type CommonSpaceMaterialListApiParams = {
  page: number;
  size: number;
  category: typeof COMMON_SPACE_MATERIAL_CATEGORY;
  part: CommonSpaceMaterialApiPart;
};

const commonSpacePartIdToMaterialApiPart: Record<
  CommonSpacePartId,
  CommonSpaceMaterialApiPart
> = {
  all: "ETC",
  "front-end": "FRONTEND",
  "back-end": "BACKEND",
  "ai-ml": "AI_ML",
  "pm-design": "PM_DESIGN",
};

const materialApiPartToCommonSpacePartId: Record<
  CommonSpaceMaterialApiPart,
  CommonSpacePartId
> = {
  FRONTEND: "front-end",
  BACKEND: "back-end",
  AI_ML: "ai-ml",
  PM_DESIGN: "pm-design",
  ETC: "all",
};

/**
 * 공통공간 파트 식별자를 세션 자료 API 파트 값으로 변환한다.
 * `all`은 공통 공간 자료를 의미하므로 API의 `ETC`와 매핑한다.
 */
export function mapCommonSpacePartIdToMaterialApiPart(
  partId: CommonSpacePartId = "all",
): CommonSpaceMaterialApiPart {
  return commonSpacePartIdToMaterialApiPart[partId];
}

/**
 * 세션 자료 API의 part 값을 공통공간 파트 식별자로 정규화한다.
 * 알 수 없는 값은 안전하게 all로 되돌린다.
 */
export function mapMaterialApiPartToCommonSpacePartId(
  part: CommonSpaceMaterialApiPart | string,
): CommonSpacePartId {
  if (part in materialApiPartToCommonSpacePartId) {
    return materialApiPartToCommonSpacePartId[part as CommonSpaceMaterialApiPart];
  }

  return "all";
}

/**
 * 세션 자료 목록 조회용 API 파라미터를 생성한다.
 */
export function buildCommonSpaceMaterialListParams(
  query: CommonSpaceMaterialListQuery = {},
): CommonSpaceMaterialListApiParams {
  const page = query.page ?? DEFAULT_COMMON_SPACE_MATERIAL_PAGE;
  const size = query.size ?? DEFAULT_COMMON_SPACE_MATERIAL_PAGE_SIZE;
  const part = mapCommonSpacePartIdToMaterialApiPart(query.partId ?? "all");

  return {
    page,
    size,
    category: COMMON_SPACE_MATERIAL_CATEGORY,
    part,
  };
}

/**
 * 목록 API 단일 아이템을 화면용 세션 자료 아이템으로 변환한다.
 */
export function toCommonSpaceMaterialListItem(
  item: CommonSpaceMaterialSummaryApiItem,
): CommonSpaceMaterialListItem {
  /** 정리한 썸네일 주소다. 썸네일이 없으면 undefined이며 대체 텍스트도 만들지 않는다. */
  const normalizedThumbnailSrc = normalizeAssetUrl(
    item.thumbnailImageUrl,
  );

  return {
    id: item.noticeId,
    title: item.title,
    thumbnailSrc: normalizedThumbnailSrc,
    thumbnailAlt: normalizedThumbnailSrc ? `${item.title} 썸네일` : undefined,
    partId: mapMaterialApiPartToCommonSpacePartId(item.part),
    createdAt: item.createdAt,
    fileCount: item.fileCount,
    hasAttachments: item.fileCount > 0,
    isPinned: item.pinned,
    isNew: isCommonSpaceNoticeNew(item.createdAt),
  };
}

/**
 * 목록 API 응답을 화면용 세션 자료 결과로 변환한다.
 */
export function toCommonSpaceMaterialListResult(
  response: CommonSpaceMaterialListApiResponse,
  query: CommonSpaceMaterialListQuery = {},
): CommonSpaceMaterialListResult {
  return {
    items: response.noticeList.map(toCommonSpaceMaterialListItem),
    page: {
      page: query.page ?? DEFAULT_COMMON_SPACE_MATERIAL_PAGE,
      size: query.size ?? DEFAULT_COMMON_SPACE_MATERIAL_PAGE_SIZE,
      totalPages: response.totalPages,
      totalElements: response.totalElements,
    },
  };
}

/**
 * 첨부파일 API 응답을 화면용 세션 자료 첨부파일 데이터로 변환한다.
 */
export function toCommonSpaceMaterialAttachment(
  file: CommonSpaceMaterialFileApiItem,
): CommonSpaceMaterialAttachment {
  return {
    id: file.fileId,
    name: file.originalFileName,
    url: normalizeAssetUrl(file.fileUrl) ?? file.fileUrl,
  };
}

/**
 * 세션 자료 상세 API의 notice 객체를 화면용 상세 아이템으로 변환한다.
 */
export function toCommonSpaceMaterialDetailItem(
  response: CommonSpaceMaterialDetailApiResponse,
): CommonSpaceMaterialDetailItem {
  const attachments = response.files.map(toCommonSpaceMaterialAttachment);
  const material = response.notice;
  const authorView = toCommonSpaceAuthorView(response.author, {
    fallbackName: "운영진",
  });

  return {
    id: material.noticeId,
    title: material.title,
    authorName: authorView.authorName,
    authorDescription: authorView.authorDescription,
    profileImageSrc: authorView.profileImageSrc,
    profileImageAlt: authorView.profileImageAlt,
    content: material.content,
    partId: mapMaterialApiPartToCommonSpacePartId(material.noticePart),
    status: material.status,
    createdAt: material.createdAt,
    updatedAt: material.updatedAt,
    attachments,
    hasAttachments: attachments.length > 0,
    comments: response.comments.map(toCommonSpaceNoticeCommentItem),
  };
}
