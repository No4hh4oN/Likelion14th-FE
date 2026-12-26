"use client";
/* eslint-disable @next/next/no-img-element */

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { IMAGE_UPLOAD_RULE, validateUploadFiles } from "@/lib/uploadValidation";
import DetailAttachmentList from "./DetailAttachmentList";
import type { CommonSpaceQnaAnswerSubmission } from "../qna/api";
import { QnaFileUploadError } from "../qna/fileUpload";
import { getSubmitErrorMessage } from "../qna/submitError";
import type {
  CommonSpaceQnaAnswerImage,
  CommonSpaceQnaAnswerItem,
  CommonSpaceQnaAnswerMutationResult,
} from "../qna/types";

/**
 * 답변 목록과 작성창에 필요한 데이터와 등록·재조회 동작이다.
 */
type QnaAnswersSectionProps = {
  /** 현재 상세 화면의 질문 식별자 */
  qnaId: number;
  /** 화면에 렌더링할 답변 목록 */
  answers: CommonSpaceQnaAnswerItem[];
  /** 현재 사용자가 답변을 작성할 수 있는지 여부 */
  canWriteAnswer?: boolean;
  /** 답변 등록 시 실행할 비동기 핸들러 */
  onSubmitAnswer?: (
    payload: CommonSpaceQnaAnswerSubmission,
  ) => Promise<void> | void;
  /** 답변이 등록된 뒤 최신 답변을 다시 조회하는 핸들러. 등록 실패와 구분하기 위해 따로 받는다. */
  onRefreshAnswers?: () => Promise<void>;
  /** 작성 폼 상단에 표시할 작성자명 */
  writerName?: string;
  /** 작성 폼 상단에 표시할 작성자 부가 정보 */
  writerDescription?: string;
  /** 작성 폼 상단에 표시할 프로필 이미지 경로 */
  writerProfileImageSrc?: string;
  /** 작성 폼 상단에 표시할 프로필 이미지 대체 텍스트 */
  writerProfileImageAlt?: string;
  /** 답변 작성 권한이 없을 때 표시할 문구 */
  blockedMessage?: string;
};

type QnaDraftImageItem = {
  /** 임시 이미지 식별자 */
  id: string;
  /** 업로드할 원본 파일 */
  file: File;
  /** 미리보기 URL */
  src: string;
  /** 이미지 대체 텍스트 */
  alt: string;
};

/**
 * 답변은 등록됐지만 첨부 이미지를 모두 올리지 못한 상태다.
 */
type QnaAnswerUploadFailure = {
  /** 이미 등록된 답변. 재시도할 때 답변을 다시 만들지 않는 데 사용한다. */
  registeredAnswer?: CommonSpaceQnaAnswerMutationResult;
  /** 지금까지 업로드에 성공한 이미지 수 */
  uploadedCount: number;
  /** 시간 초과나 서버 사유처럼 추가로 안내할 실패 원인. 없으면 빈 문자열 */
  reasonMessage: string;
};

/**
 * 답변 입력창이 자동으로 늘어날 최대 높이다.
 */
const QNA_ANSWER_TEXTAREA_MAX_HEIGHT = 220;

/**
 * 답변을 등록하지 못했을 때의 안내 문구다.
 */
const QNA_ANSWER_SUBMIT_ERROR_MESSAGES = {
  forbidden: "답변 작성 권한이 없습니다.",
  fallback: "답변 등록에 실패했습니다. 잠시 후 다시 시도해 주세요.",
};

/**
 * 답변은 등록됐지만 최신 답변 목록을 받지 못했을 때의 안내 문구다.
 */
const QNA_ANSWER_REFRESH_ERROR_MESSAGE =
  "답변은 등록되었으나 최신 목록을 불러오지 못했습니다. 새로고침해 주세요.";

/**
 * 답변은 등록됐지만 일부 첨부 이미지만 올라갔을 때의 안내 문구다.
 */
const QNA_ANSWER_PARTIAL_UPLOAD_ERROR_MESSAGE =
  "답변은 등록되었으나 일부 첨부 이미지 업로드에 실패했습니다. 실패한 이미지만 다시 시도해 주세요.";

/**
 * 답변은 등록됐지만 첨부 이미지가 하나도 올라가지 않았을 때의 안내 문구다.
 */
const QNA_ANSWER_UPLOAD_ERROR_MESSAGE =
  "답변은 등록되었으나 첨부 이미지 업로드에 실패했습니다. 이미지만 다시 시도해 주세요.";

/**
 * 답변 이미지 확대 모달을 렌더링한다.
 */
function QnaAnswerImageDialog({
  image,
  onClose,
}: {
  image: CommonSpaceQnaAnswerImage;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 px-6 py-10"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="답변 첨부 이미지 확대 보기"
    >
      <div
        className="max-h-[calc(100vh-80px)] max-w-[min(96vw,1100px)] overflow-auto rounded-[18px] bg-white p-4"
        onClick={(event) => event.stopPropagation()}
      >
        <img
          src={image.src}
          alt={image.alt}
          className="h-auto max-h-none w-auto max-w-full object-contain"
        />
      </div>
    </div>
  );
}

/**
 * 질의응답 상세 하단의 답변 목록과 답변 작성 영역을 렌더링한다.
 * 답변 본문은 일반 텍스트로 작성·저장되므로 HTML로 해석하지 않고 꺾쇠와 줄바꿈을 원문 그대로 표시한다.
 */
export default function QnaAnswersSection({
  qnaId,
  answers,
  canWriteAnswer = false,
  onSubmitAnswer,
  onRefreshAnswers,
  writerName = "운영진",
  writerDescription = "멋쟁이사자처럼 삼육대학교",
  writerProfileImageSrc = "/images/defaultProf.webp",
  writerProfileImageAlt = "운영진 프로필 사진",
  blockedMessage = "아기사자는 답변을 작성할 수 없습니다.",
}: QnaAnswersSectionProps) {
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const draftTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  /** 다른 글로 이동한 뒤 끝난 등록이 재조회를 시작하지 않도록 확인하는 값이다. */
  const isMountedRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
    };
  }, []);

  /**
   * 작성 중인 답변 본문이다.
   */
  const [draftContent, setDraftContent] = useState("");

  /**
   * 작성 중인 답변에 첨부한 이미지 목록이다.
   */
  const [draftImages, setDraftImages] = useState<QnaDraftImageItem[]>([]);

  /**
   * 첨부할 수 없어 제외한 이미지의 안내 문구다.
   */
  const [fileErrorMessage, setFileErrorMessage] = useState("");

  /**
   * 답변 등록이나 등록 후 재조회에 실패했음을 알리는 안내 문구다.
   */
  const [submitErrorMessage, setSubmitErrorMessage] = useState("");

  /**
   * 등록된 답변에 올리지 못한 이미지가 남은 상태다.
   * 값이 있으면 본문을 잠그고, 답변을 다시 만들지 않은 채 실패한 이미지만 업로드한다.
   */
  const [uploadFailure, setUploadFailure] =
    useState<QnaAnswerUploadFailure | null>(null);

  /**
   * 답변 제출 처리 중 여부다.
   */
  const [isSubmitting, setIsSubmitting] = useState(false);

  /**
   * 본문과 새 첨부를 바꿀 수 없는지 여부다. 서버로 보냈거나 이미 저장된 답변과 화면이 달라지지 않게 한다.
   */
  const isDraftLocked = isSubmitting || uploadFailure !== null;

  /**
   * 모달에 띄운 답변 이미지다.
   */
  const [activePreviewImage, setActivePreviewImage] =
    useState<CommonSpaceQnaAnswerImage | null>(null);

  /**
   * 답변 입력창 높이를 현재 입력 길이에 맞춰 조정한다.
   */
  function resizeDraftTextarea() {
    if (!draftTextareaRef.current) {
      return;
    }

    draftTextareaRef.current.style.height = "auto";

    const nextHeight = Math.min(
      draftTextareaRef.current.scrollHeight,
      QNA_ANSWER_TEXTAREA_MAX_HEIGHT,
    );

    draftTextareaRef.current.style.height = `${nextHeight}px`;
    draftTextareaRef.current.style.overflowY =
      draftTextareaRef.current.scrollHeight > QNA_ANSWER_TEXTAREA_MAX_HEIGHT
        ? "auto"
        : "hidden";
  }

  /**
   * 답변 본문 입력값 변경을 처리한다.
   */
  function handleDraftContentChange(
    event: React.ChangeEvent<HTMLTextAreaElement>,
  ) {
    setDraftContent(event.target.value);
  }

  useEffect(() => {
    resizeDraftTextarea();
  }, [draftContent]);

  /**
   * 선택한 답변 이미지를 검증하고, 첨부할 수 있는 파일만 목록에 추가한다.
   */
  function handleImageChange(event: React.ChangeEvent<HTMLInputElement>) {
    const selectedFiles = Array.from(event.target.files ?? []);

    if (selectedFiles.length === 0) {
      return;
    }

    const { acceptedFiles, errorMessage } = validateUploadFiles(
      selectedFiles,
      IMAGE_UPLOAD_RULE,
    );
    setFileErrorMessage(errorMessage);

    const nextImages = acceptedFiles.map((file, index) => ({
      id: `${Date.now()}-${index}`,
      file,
      src: URL.createObjectURL(file),
      alt: file.name,
    }));

    setDraftImages((prev) => [...prev, ...nextImages]);
    event.target.value = "";
  }

  /**
   * 작성 중인 첨부 이미지를 제거한다.
   */
  function handleRemoveDraftImage(imageId: string) {
    setDraftImages((prev) => prev.filter((image) => image.id !== imageId));
  }

  /**
   * 등록이 끝난 답변의 본문과 첨부 이미지를 작성창에서 비운다.
   */
  function resetDraft() {
    setDraftContent("");
    setDraftImages([]);
    setFileErrorMessage("");
    setUploadFailure(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  /**
   * 답변을 등록한다. 등록에 실패하면 이유를 안내하고 작성 중인 본문과 이미지를 유지한다.
   * 이미지만 실패하면 실패한 이미지만 남겨 다음 등록에서 답변이 중복 생성되지 않게 하고,
   * 등록 후 재조회만 실패하면 작성창을 비우고 등록 완료를 안내한다.
   */
  async function handleSubmitAnswer() {
    /** 새로 등록하거나 이어서 처리할 답변이 없는지 여부다. */
    const isDraftEmpty =
      !uploadFailure && draftContent.trim() === "" && draftImages.length === 0;

    if (isDraftEmpty || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setSubmitErrorMessage("");

    try {
      await onSubmitAnswer?.({
        content: draftContent.trim(),
        files: draftImages.map((image) => image.file),
        authorName: writerName,
        authorDescription: writerDescription,
        profileImageSrc: writerProfileImageSrc,
        profileImageAlt: writerProfileImageAlt,
        registeredAnswer: uploadFailure?.registeredAnswer,
      });

    } catch (error) {
      if (error instanceof QnaFileUploadError) {
        setDraftImages((prev) =>
          prev.filter((image) => error.failedFiles.includes(image.file)),
        );
        setUploadFailure((prev) => ({
          registeredAnswer: error.registeredAnswer,
          uploadedCount: (prev?.uploadedCount ?? 0) + error.uploadedCount,
          reasonMessage: getSubmitErrorMessage(error.reason, { fallback: "" }),
        }));
      } else {
        setSubmitErrorMessage(
          getSubmitErrorMessage(error, QNA_ANSWER_SUBMIT_ERROR_MESSAGES),
        );
      }

      setIsSubmitting(false);
      return;
    }

    if (!isMountedRef.current) {
      return;
    }

    resetDraft();

    try {
      await onRefreshAnswers?.();
    } catch {
      setSubmitErrorMessage(QNA_ANSWER_REFRESH_ERROR_MESSAGE);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section key={qnaId} className="space-y-10">
      <div className="space-y-10">
        {answers.map((answer) => (
          <article key={answer.id} className="flex gap-4">
            <Image
              src={answer.profileImageSrc ?? "/images/defaultProf.webp"}
              alt={answer.profileImageAlt ?? `${answer.authorName} 프로필 사진`}
              width={48}
              height={48}
              className="mt-1 h-12 w-12 shrink-0 rounded-full object-cover"
            />

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <p className="text-[16px] font-semibold text-white-1">
                  {answer.authorName}
                </p>
                {answer.authorDescription ? (
                  <p className="text-[14px] text-gray-4">
                    {answer.authorDescription}
                  </p>
                ) : null}
              </div>

              <p className="mt-3 whitespace-pre-wrap break-words text-[15px] leading-[1.7] text-white-1">
                {answer.content}
              </p>

              {answer.images.length > 0 ? (
                <div className="mt-4 flex flex-wrap gap-3">
                  {answer.images.map((image) => (
                    <button
                      key={image.id}
                      type="button"
                      onClick={() => setActivePreviewImage(image)}
                      className="relative h-[84px] w-[84px] cursor-pointer overflow-hidden rounded-[10px] bg-[#5A6070]"
                    >
                      <img
                        src={image.src}
                        alt={image.alt}
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/65 text-[16px] leading-none text-white-1">
                        +
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}

              {answer.attachments.length > 0 ? (
                <DetailAttachmentList
                  attachments={answer.attachments}
                  className="mt-4"
                />
              ) : null}
            </div>
          </article>
        ))}
      </div>

      {canWriteAnswer ? (
        <div className="rounded-[14px] bg-gray-6 px-9 py-8">
          <p className="text-[20px] font-bold text-white-1">{writerName}</p>

          <textarea
            ref={draftTextareaRef}
            value={draftContent}
            onChange={handleDraftContentChange}
            readOnly={isDraftLocked}
            placeholder="답변 내용을 입력하세요."
            rows={1}
            className="mt-4 h-auto w-full resize-none bg-transparent text-[15px] leading-[1.27] text-white-1 placeholder:text-gray-5 focus:outline-none"
          />

          {draftImages.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-3">
              {draftImages.map((image) => (
                <div
                  key={image.id}
                  className="relative h-[88px] w-[88px] overflow-hidden rounded-[10px] bg-[#434958]"
                >
                  <img
                    src={image.src}
                    alt={image.alt}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveDraftImage(image.id)}
                    disabled={isSubmitting}
                    className="absolute right-1 top-1 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-black/60 text-[12px] font-semibold text-white-1"
                    aria-label="첨부 이미지 삭제"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {fileErrorMessage ? (
            <p
              role="alert"
              className="mt-3 break-words text-[14px] text-[#ff9ea8]"
            >
              {fileErrorMessage}
            </p>
          ) : null}

          {uploadFailure ? (
            <div role="alert" className="mt-3 break-words text-[14px] text-[#ff9ea8]">
              <p>
                {uploadFailure.uploadedCount > 0
                  ? QNA_ANSWER_PARTIAL_UPLOAD_ERROR_MESSAGE
                  : QNA_ANSWER_UPLOAD_ERROR_MESSAGE}
              </p>
              {uploadFailure.reasonMessage ? (
                <p className="mt-1">{uploadFailure.reasonMessage}</p>
              ) : null}
            </div>
          ) : null}

          {submitErrorMessage ? (
            <p
              role="alert"
              className="mt-3 break-words text-[14px] text-[#ff9ea8]"
            >
              {submitErrorMessage}
            </p>
          ) : null}

          <div className="flex items-end justify-between gap-4">
            <label
              htmlFor={fileInputId}
              className="inline-flex cursor-pointer items-center gap-2 text-[15px] text-gray-5"
            >
              <Image
                src="/icons/camera.svg"
                alt="사진 첨부 아이콘"
                width={16}
                height={16}
              />
              사진 첨부
            </label>
            <input
              id={fileInputId}
              ref={fileInputRef}
              type="file"
              accept={IMAGE_UPLOAD_RULE.accept}
              multiple
              disabled={isDraftLocked}
              onChange={handleImageChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={handleSubmitAnswer}
              disabled={isSubmitting}
              className="rounded-[8px] bg-main-1 px-7 py-5 text-[18px] font-semibold text-white-1 disabled:cursor-auto disabled:opacity-60"
            >
              {isSubmitting
                ? "등록 중..."
                : uploadFailure && draftImages.length > 0
                  ? "이미지 다시 업로드"
                  : "등록하기"}
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-[12px] bg-[#5A6070] px-6 py-8 text-center text-[14px] text-gray-4">
          {blockedMessage}
        </div>
      )}

      {activePreviewImage ? (
        <QnaAnswerImageDialog
          image={activePreviewImage}
          onClose={() => setActivePreviewImage(null)}
        />
      ) : null}
    </section>
  );
}
