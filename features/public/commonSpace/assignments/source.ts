import { isAxiosError } from "axios";
import {
  deleteCommonSpaceAssignmentSubmission,
  getCommonSpaceAssignmentDetail,
  getCommonSpaceAssignmentMySubmission,
  getCommonSpaceAssignmentProjects,
  submitCommonSpaceAssignment,
  updateCommonSpaceAssignmentSubmission,
} from "./api";
import {
  toCommonSpaceAssignmentDetailItem,
  toCommonSpaceAssignmentListItem,
} from "./adapter";
import type {
  CommonSpaceAssignmentDetailItem,
  CommonSpaceAssignmentListQuery,
  CommonSpaceAssignmentListResult,
  CommonSpaceAssignmentSubmissionLookup,
  CommonSpaceAssignmentSubmissionMutationResult,
  CommonSpaceAssignmentSubmissionRequest,
} from "./types";

/**
 * 과제 섹션이 의존할 데이터 소스 계약이다.
 * 레이아웃 컴포넌트는 이 인터페이스만 바라보도록 분리한다.
 */
export type CommonSpaceAssignmentDataSource = {
  /**
   * 과제 목록을 조회한다.
   */
  getList(query?: CommonSpaceAssignmentListQuery): Promise<CommonSpaceAssignmentListResult>;
  /**
   * 과제 상세를 조회한다.
   */
  getDetail(projectId: number): Promise<CommonSpaceAssignmentDetailItem | null>;
  /**
   * 과제를 최초 제출한다.
   */
  submit(
    projectId: number,
    payload: CommonSpaceAssignmentSubmissionRequest,
  ): Promise<CommonSpaceAssignmentSubmissionMutationResult>;
  /**
   * 제출 후 평가 전 상태의 과제를 수정 제출한다.
   */
  updateSubmission(
    projectId: number,
    payload: CommonSpaceAssignmentSubmissionRequest,
  ): Promise<CommonSpaceAssignmentSubmissionMutationResult>;
  /**
   * 평가 전에 기존 제출본을 취소한다.
   */
  deleteSubmission(projectId: number): Promise<CommonSpaceAssignmentSubmissionMutationResult>;
};

/**
 * 내 제출을 조회해 미제출과 조회 실패를 구분한다.
 * 제출 하나의 실패가 과제 목록 전체를 막지 않도록 예외를 던지지 않는다.
 *
 * @param projectId 과제 식별자
 * @returns 제출 정보. 404는 미제출로, 그 밖의 오류는 조회 실패로 반환한다.
 */
async function lookUpMySubmission(
  projectId: number,
): Promise<CommonSpaceAssignmentSubmissionLookup> {
  try {
    return {
      status: "loaded",
      submission: await getCommonSpaceAssignmentMySubmission(projectId),
    };
  } catch (error) {
    return isAxiosError(error) && error.response?.status === 404
      ? { status: "loaded", submission: null }
      : { status: "failed" };
  }
}

/**
 * 실 API를 사용하는 과제 데이터 소스다.
 * 내 제출 조회에 실패한 과제는 미제출이 아니라 `unknown` 상태로 반환한다.
 */
export const commonSpaceAssignmentApiDataSource: CommonSpaceAssignmentDataSource = {
  async getList(query = {}) {
    const projects = await getCommonSpaceAssignmentProjects(query);
    const lookups = await Promise.all(
      projects.map((project) => lookUpMySubmission(project.id)),
    );

    return {
      items: projects.map((project, index) =>
        toCommonSpaceAssignmentListItem(project, lookups[index]),
      ),
    };
  },
  async getDetail(projectId) {
    const [detail, lookup] = await Promise.all([
      getCommonSpaceAssignmentDetail(projectId),
      lookUpMySubmission(projectId),
    ]);

    return toCommonSpaceAssignmentDetailItem(detail, lookup);
  },
  async submit(projectId, payload) {
    return submitCommonSpaceAssignment(projectId, payload);
  },
  async updateSubmission(projectId, payload) {
    return updateCommonSpaceAssignmentSubmission(projectId, payload);
  },
  async deleteSubmission(projectId) {
    return deleteCommonSpaceAssignmentSubmission(projectId);
  },
};
