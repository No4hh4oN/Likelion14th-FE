import {
  createCommonSpaceMaterialComment,
  getCommonSpaceMaterialDetail,
  getCommonSpaceMaterialList,
} from "./api";
import type {
  CommonSpaceMaterialCommentCreateRequest,
  CommonSpaceMaterialDetailItem,
  CommonSpaceMaterialListQuery,
  CommonSpaceMaterialListResult,
} from "./types";

/**
 * 세션 자료 섹션이 의존할 데이터 소스 계약이다.
 * 레이아웃 컴포넌트는 이 인터페이스만 바라보도록 분리한다.
 */
export type CommonSpaceMaterialDataSource = {
  /**
   * 세션 자료 목록을 조회한다.
   */
  getList(
    query?: CommonSpaceMaterialListQuery,
  ): Promise<CommonSpaceMaterialListResult>;
  /**
   * 세션 자료 상세를 조회한다.
   */
  getDetail(materialId: number): Promise<CommonSpaceMaterialDetailItem | null>;
  /**
   * 세션 자료 댓글을 작성한다.
   */
  createComment(
    materialId: number,
    payload: CommonSpaceMaterialCommentCreateRequest,
  ): Promise<void>;
};

/**
 * 세션 자료 목록 카드에 사용할 요약문 최대 길이다.
 */
const COMMON_SPACE_MATERIAL_SUMMARY_MAX_LENGTH = 140;

/**
 * 세션 자료 본문을 목록 카드용 요약문으로 정규화한다.
 */
export function buildCommonSpaceMaterialSummary(content: string) {
  const normalizedContent = content.replace(/\s+/g, " ").trim();

  if (normalizedContent.length <= COMMON_SPACE_MATERIAL_SUMMARY_MAX_LENGTH) {
    return normalizedContent;
  }

  return `${normalizedContent.slice(0, COMMON_SPACE_MATERIAL_SUMMARY_MAX_LENGTH).trimEnd()}...`;
}

/**
 * 세션 자료 작성 시각을 최신순 비교용 숫자로 변환한다.
 *
 * @param createdAt API가 반환한 자료 작성 시각
 * @returns epoch 밀리초. 해석할 수 없는 시각은 가장 오래된 자료로 취급하도록 0을 반환한다.
 */
function getCommonSpaceMaterialCreatedTime(createdAt: string) {
  const createdTime = new Date(createdAt).getTime();

  return Number.isNaN(createdTime) ? 0 : createdTime;
}

/**
 * 세션 자료 목록에서 작성 시각이 최신인 자료만 추린다.
 * 서버 응답 순서와 관계없이 일부만 미리 보여주는 화면에서 최신 자료를 고르는 데 사용한다.
 *
 * @param items 목록 API에서 받은 세션 자료
 * @param limit 화면에 표시할 최대 자료 수
 * @returns 최신순으로 정렬한 자료. 작성 시각이 같으면 서버가 내려준 순서를 유지한다.
 */
export function getLatestCommonSpaceMaterialItems(
  items: CommonSpaceMaterialListResult["items"],
  limit: number,
) {
  return [...items]
    .sort(
      (leftItem, rightItem) =>
        getCommonSpaceMaterialCreatedTime(rightItem.createdAt) -
        getCommonSpaceMaterialCreatedTime(leftItem.createdAt),
    )
    .slice(0, limit);
}

/**
 * 목록 아이템에 상세 본문 기반 요약문을 붙인다.
 * 전달한 아이템마다 상세를 한 번씩 요청하므로 표시할 자료만 넘겨야 한다.
 * 일부 상세 조회가 실패해도 거부되지 않으며, 실패한 자료는 요약 없이 목록에 남는다.
 *
 * @param dataSource 상세 조회에 사용할 세션 자료 데이터 소스
 * @param items 요약문을 붙일 세션 자료
 * @returns 입력 순서와 개수를 유지한 세션 자료
 */
export async function hydrateCommonSpaceMaterialSummaries(
  dataSource: CommonSpaceMaterialDataSource,
  items: CommonSpaceMaterialListResult["items"],
) {
  const summaryResults = await Promise.allSettled(
    items.map(async (item) => {
      const detail = await dataSource.getDetail(item.id);

      return detail ? buildCommonSpaceMaterialSummary(detail.content) : undefined;
    }),
  );

  return items.map((item, index) => {
    const summaryResult = summaryResults[index];
    const summary =
      summaryResult.status === "fulfilled" ? summaryResult.value : undefined;

    return { ...item, summary: summary ?? item.summary };
  });
}

/**
 * 실 API를 사용하는 세션 자료 데이터 소스다.
 */
export const commonSpaceMaterialApiDataSource: CommonSpaceMaterialDataSource = {
  async getList(query = {}) {
    return getCommonSpaceMaterialList(query);
  },
  async getDetail(materialId) {
    return getCommonSpaceMaterialDetail(materialId);
  },
  async createComment(materialId, payload) {
    await createCommonSpaceMaterialComment(materialId, payload);
  },
};
