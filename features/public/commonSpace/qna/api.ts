import { apiClient, UPLOAD_TIMEOUT_MS } from "@/lib/axios";
import {
  buildCommonSpaceQnaListParams,
  mapQuestionPartIdToQnaApiPart,
  toCommonSpaceQnaDetailItem,
  toCommonSpaceQnaListResult,
} from "./adapter";
import { QnaFileUploadError, uploadQnaFilesOneByOne } from "./fileUpload";
import type {
  CommonSpaceQnaAnswerApiResponse,
  CommonSpaceQnaAnswerCreateRequest,
  CommonSpaceQnaAnswerMutationRequest,
  CommonSpaceQnaAnswerMutationResult,
  CommonSpaceQnaCreateRequest,
  CommonSpaceQnaCreateResponse,
  CommonSpaceQnaDetailApiResponse,
  CommonSpaceQnaDetailItem,
  CommonSpaceQnaListApiResponse,
  CommonSpaceQnaListQuery,
  CommonSpaceQnaListResult,
  CommonSpaceQnaQuestionMutationRequest,
  CommonSpaceQnaQuestionMutationResult,
  CommonSpaceQnaUploadFilesResponse,
} from "./types";

/**
 * 질의응답 파일 업로드 multipart 요청에 사용할 FormData를 생성한다.
 */
function createCommonSpaceQnaFilesFormData(files: File[]) {
  const formData = new FormData();

  files.forEach((file) => {
    formData.append("files", file);
  });

  return formData;
}

/**
 * 공통 공간 질의응답 목록을 조회한다.
 */
export async function getCommonSpaceQnaList(
  query: CommonSpaceQnaListQuery = {},
): Promise<CommonSpaceQnaListResult> {
  const response = await apiClient.get<CommonSpaceQnaListApiResponse>(
    "/community/qna",
    {
      params: buildCommonSpaceQnaListParams(query),
    },
  );

  return toCommonSpaceQnaListResult(response.data, query);
}

/**
 * 공통 공간 질의응답 상세를 조회한다.
 */
export async function getCommonSpaceQnaDetail(
  qnaId: number,
): Promise<CommonSpaceQnaDetailItem> {
  const response = await apiClient.get<CommonSpaceQnaDetailApiResponse>(
    `/community/qna/${qnaId}`,
  );

  return toCommonSpaceQnaDetailItem(response.data);
}

/**
 * 공통 공간 질문을 작성한다.
 */
export async function createCommonSpaceQna(payload: CommonSpaceQnaCreateRequest) {
  const response = await apiClient.post<CommonSpaceQnaCreateResponse>(
    "/community/qna",
    payload,
  );

  return response.data;
}

/**
 * 공통 공간 질문 답변을 작성한다.
 */
export async function createCommonSpaceQnaAnswer(
  qnaId: number,
  payload: CommonSpaceQnaAnswerCreateRequest,
) {
  const response = await apiClient.post<CommonSpaceQnaAnswerApiResponse>(
    `/community/qna/${qnaId}/answer`,
    payload,
  );

  return response.data;
}

/**
 * 공통 공간 질문 답변을 수정한다.
 */
export async function updateCommonSpaceQnaAnswer(
  qnaId: number,
  payload: CommonSpaceQnaAnswerCreateRequest,
) {
  const response = await apiClient.put<CommonSpaceQnaAnswerApiResponse>(
    `/community/qna/${qnaId}/answer`,
    payload,
  );

  return response.data;
}

/**
 * 공통 공간 질문 또는 답변에 첨부파일을 업로드한다.
 */
export async function uploadCommonSpaceQnaFiles(
  qnaId: number,
  files: File[],
  answerId?: number,
) {
  const response = await apiClient.post<CommonSpaceQnaUploadFilesResponse>(
    `/community/qna/${qnaId}/files`,
    createCommonSpaceQnaFilesFormData(files),
    {
      params: answerId ? { answerId } : undefined,
      timeout: UPLOAD_TIMEOUT_MS,
    },
  );

  return response.data;
}

/**
 * 답변 등록 요청 데이터다. 첨부만 실패한 답변을 이어서 처리할 때는 이미 등록된 답변을 함께 전달한다.
 */
export type CommonSpaceQnaAnswerSubmission =
  CommonSpaceQnaAnswerMutationRequest & {
    /** 이미 등록된 답변. 있으면 답변을 새로 만들지 않고 파일만 업로드한다. */
    registeredAnswer?: CommonSpaceQnaAnswerMutationResult;
  };

/**
 * 공통 공간 질문 답변을 작성한 뒤 첨부파일을 업로드한다.
 *
 * @param qnaId 답변할 질문의 식별자
 * @param payload 답변 본문과 첨부파일
 * @returns 등록된 답변
 * @throws {QnaFileUploadError} 답변은 등록됐지만 일부 또는 전체 파일을 올리지 못한 경우
 */
export async function submitCommonSpaceQnaAnswer(
  qnaId: number,
  payload: CommonSpaceQnaAnswerSubmission,
): Promise<CommonSpaceQnaAnswerMutationResult> {
  const answer =
    payload.registeredAnswer ??
    (await createCommonSpaceQnaAnswer(qnaId, { content: payload.content }));
  const registeredAnswer: CommonSpaceQnaAnswerMutationResult = {
    result: answer.result,
    answerId: answer.answerId,
    qnaId: answer.qnaId,
    createdAt: answer.createdAt,
    updatedAt: answer.updatedAt,
  };
  const uploadResult = await uploadQnaFilesOneByOne(payload.files, (file) =>
    uploadCommonSpaceQnaFiles(qnaId, [file], registeredAnswer.answerId),
  );

  if (uploadResult.failedFiles.length > 0) {
    throw new QnaFileUploadError(qnaId, uploadResult, registeredAnswer);
  }

  return registeredAnswer;
}

/**
 * 이미 등록된 질문에 첨부파일을 업로드한다. 질문은 새로 만들지 않으므로 실패한 파일의 재시도에도 사용한다.
 *
 * @param qnaId 등록된 질문의 식별자
 * @param files 업로드할 파일
 * @throws {QnaFileUploadError} 일부 또는 전체 파일을 올리지 못한 경우
 */
export async function uploadCommonSpaceQnaQuestionFiles(
  qnaId: number,
  files: File[],
): Promise<void> {
  const uploadResult = await uploadQnaFilesOneByOne(files, (file) =>
    uploadCommonSpaceQnaFiles(qnaId, [file]),
  );

  if (uploadResult.failedFiles.length > 0) {
    throw new QnaFileUploadError(qnaId, uploadResult);
  }
}

/**
 * 공통 공간 질문을 작성한 뒤 첨부파일을 업로드한다.
 *
 * @param payload 질문 내용과 첨부파일
 * @returns 등록된 질문
 * @throws {QnaFileUploadError} 질문은 등록됐지만 일부 또는 전체 파일을 올리지 못한 경우
 */
export async function submitCommonSpaceQnaQuestion(
  payload: CommonSpaceQnaQuestionMutationRequest,
) {
  const createResponse = await createCommonSpaceQna({
    title: payload.title,
    content: payload.content,
    isSecret: payload.isSecret,
    part: mapQuestionPartIdToQnaApiPart(payload.questionPartId),
  });

  await uploadCommonSpaceQnaQuestionFiles(createResponse.qnaId, payload.files);

  return {
    result: createResponse.result,
    qnaId: createResponse.qnaId,
    status: createResponse.status,
    createdAt: createResponse.createdAt,
  } satisfies CommonSpaceQnaQuestionMutationResult;
}
