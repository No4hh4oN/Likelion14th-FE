import type { CommonSpaceQnaAnswerMutationResult } from "./types";

/** 여러 파일을 하나씩 업로드한 결과다. */
export type QnaFileUploadResult = {
  /** 업로드에 성공한 파일 수 */
  uploadedCount: number;
  /** 업로드에 실패해 다시 보내야 하는 파일. 선택한 순서를 유지한다. */
  failedFiles: File[];
  /** 첫 번째 실패의 원인. 모두 성공했으면 undefined */
  reason: unknown;
};

/**
 * 요청은 성공했지만 서버가 파일을 하나도 저장하지 않았다고 응답했는지 확인한다.
 *
 * @param response 파일 업로드 응답 본문. 개수를 알려 주지 않는 응답이면 저장된 것으로 본다.
 * @returns `uploadedCount`가 0 이하의 숫자이면 true
 */
function isNothingUploaded(response: unknown): boolean {
  const uploadedCount = (
    response as { uploadedCount?: unknown } | null | undefined
  )?.uploadedCount;

  return typeof uploadedCount === "number" && uploadedCount <= 0;
}

/**
 * 파일을 한 개씩 순서대로 업로드해 성공한 파일과 실패한 파일을 구분한다.
 * 한 요청에 모두 담으면 일부만 저장됐는지 알 수 없어, 재시도할 때 이미 올라간 파일까지 중복될 수 있다.
 *
 * @param files 업로드할 파일
 * @param upload 파일 하나를 업로드하고 응답 본문을 반환하는 함수
 * @returns 성공한 개수와 실패한 파일, 첫 실패 원인
 */
export async function uploadQnaFilesOneByOne(
  files: File[],
  upload: (file: File) => Promise<unknown>,
): Promise<QnaFileUploadResult> {
  const result: QnaFileUploadResult = {
    uploadedCount: 0,
    failedFiles: [],
    reason: undefined,
  };

  for (const file of files) {
    try {
      if (isNothingUploaded(await upload(file))) {
        throw new Error("QNA_FILE_NOT_STORED");
      }

      result.uploadedCount += 1;
    } catch (error) {
      result.reason ??= error;
      result.failedFiles.push(file);
    }
  }

  return result;
}

/**
 * 질문이나 답변은 이미 등록됐고 첨부파일만 올리지 못했음을 알리는 오류다.
 * 화면은 글을 다시 등록하지 않고 `failedFiles`만 다시 업로드해야 한다.
 */
export class QnaFileUploadError extends Error {
  /** 이미 등록된 질문의 식별자 */
  readonly qnaId: number;
  /** 이번 시도에서 업로드에 성공한 파일 수 */
  readonly uploadedCount: number;
  /** 다시 업로드해야 하는 파일 */
  readonly failedFiles: File[];
  /** 첫 번째 실패의 원인 */
  readonly reason: unknown;
  /** 답변 첨부였을 때 이미 등록된 답변. 질문 첨부이면 undefined */
  readonly registeredAnswer?: CommonSpaceQnaAnswerMutationResult;

  /**
   * @param qnaId 이미 등록된 질문의 식별자
   * @param result 실패한 파일이 있는 업로드 결과
   * @param registeredAnswer 답변 첨부였을 때 이미 등록된 답변
   */
  constructor(
    qnaId: number,
    result: QnaFileUploadResult,
    registeredAnswer?: CommonSpaceQnaAnswerMutationResult,
  ) {
    super("QNA_FILE_UPLOAD_FAILED");
    this.name = "QnaFileUploadError";
    this.qnaId = qnaId;
    this.uploadedCount = result.uploadedCount;
    this.failedFiles = result.failedFiles;
    this.reason = result.reason;
    this.registeredAnswer = registeredAnswer;
  }
}
