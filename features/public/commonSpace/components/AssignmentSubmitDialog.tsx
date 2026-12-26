"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDialogFocus } from "@/components/common/useDialogFocus";
import {
  getUploadErrorMessage,
  validateUploadFiles,
  type UploadRule,
} from "@/lib/uploadValidation";
import type { AssignmentSubmittedFile } from "../types";
import type { CommonSpaceAssignmentSubmissionRequest } from "../assignments/types";
import { normalizeAssetUrl } from "@/lib/assetUrl";

/**
 * 과제 제출 파일의 허용 기준이다. 모든 형식을 받으므로 용량만 제한한다.
 */
const ASSIGNMENT_UPLOAD_RULE: UploadRule = { maxSizeMb: 100 };

/**
 * 업로드 가능 용량 안내 문구다.
 */
const ASSIGNMENT_SUBMIT_MAX_SIZE_MESSAGE = `최대 ${ASSIGNMENT_UPLOAD_RULE.maxSizeMb}MB까지 업로드 가능합니다.`;

/**
 * 기존 제출 파일이 없을 때의 기본 목록이다. 렌더링마다 참조가 바뀌면 작성 내용이 초기화되므로 하나를 공유한다.
 */
const EMPTY_SUBMITTED_FILES: AssignmentSubmittedFile[] = [];

/**
 * AssignmentSubmitDialog 컴포넌트가 받을 props다.
 */
type AssignmentSubmitDialogProps = {
  /** 팝업 노출 여부 */
  isOpen: boolean;
  /** 팝업을 닫을 때 실행할 핸들러 */
  onClose: () => void;
  /** 제출 버튼 클릭 시 실행할 핸들러 */
  onSubmit?: (
    payload: CommonSpaceAssignmentSubmissionRequest,
  ) => Promise<void> | void;
  /** 기존 제출 본문 */
  initialContent?: string | null;
  /** 기존 제출 파일 목록 */
  initialFiles?: AssignmentSubmittedFile[];
  /** 제출 버튼 라벨 */
  submitButtonLabel?: string;
  /** 팝업을 연 버튼이 제출 후 사라졌을 때 대신 초점을 받을 요소 */
  fallbackFocusRef?: React.RefObject<HTMLElement | null>;
};

/**
 * 과제 제출 팝업의 닫기 아이콘이다.
 */
function AssignmentSubmitDialogCloseIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="h-6 w-6"
    >
      <path
        d="M6 6L18 18"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M18 6L6 18"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * 기존 서버 파일을 다시 업로드 가능한 File 객체로 변환한다.
 * 수정 제출 API가 전체 파일 집합을 다시 받는 경우를 대비해 유지할 파일을 재구성한다.
 */
async function resolveAssignmentSubmittedFileAsUploadFile(
  file: AssignmentSubmittedFile,
) {
  if (!file.url) {
    throw new Error("기존 첨부파일 URL이 없습니다.");
  }

  /** 기존 첨부파일을 내려받을 주소다. 중첩된 URL은 안쪽 절대 주소로 정리한다. */
  const resolvedFileUrl = normalizeAssetUrl(file.url) ?? file.url;
  const response = await fetch(resolvedFileUrl);

  if (!response.ok) {
    throw new Error("기존 첨부파일을 다시 불러오지 못했습니다.");
  }

  const blob = await response.blob();

  return new File([blob], file.name, {
    type: file.contentType || blob.type || undefined,
    lastModified: Date.now(),
  });
}

/**
 * 사용자가 새로 선택한 파일의 동일 여부를 비교한다.
 */
function isSameSelectedFile(leftFile: File, rightFile: File) {
  return (
    leftFile.name === rightFile.name &&
    leftFile.size === rightFile.size &&
    leftFile.lastModified === rightFile.lastModified
  );
}

/**
 * 제출 파일 목록에 사용할 안정적인 key를 만든다.
 */
function getAssignmentSubmittedFileKey(
  file: AssignmentSubmittedFile,
  index: number,
) {
  return `${file.id ?? file.url ?? file.name}-${index}`;
}

/**
 * 과제 제출용 파일 선택 팝업을 렌더링한다.
 * 제출 요청이 진행되는 동안에는 Escape·배경·버튼 어느 것으로도 닫히지 않고 작성 내용을 유지한다.
 */
export default function AssignmentSubmitDialog({
  isOpen,
  onClose,
  onSubmit,
  initialContent = "",
  initialFiles = EMPTY_SUBMITTED_FILES,
  submitButtonLabel = "제출",
  fallbackFocusRef,
}: AssignmentSubmitDialogProps) {
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  /** 초점을 가둘 팝업 영역이다. */
  const dialogRef = useRef<HTMLDivElement | null>(null);
  /** 제출에 실패했을 때 초점을 되돌릴 제출 버튼이다. */
  const submitButtonRef = useRef<HTMLButtonElement | null>(null);
  const normalizedInitialContent = initialContent ?? "";

  /**
   * 현재 편집 중인 제출 본문이다.
   */
  const [draftContent, setDraftContent] = useState(normalizedInitialContent);

  /**
   * 수정 제출 시 유지할 기존 첨부파일 목록이다.
   */
  const [existingFiles, setExistingFiles] = useState<AssignmentSubmittedFile[]>(
    initialFiles,
  );

  /**
   * 사용자가 이번에 새로 추가한 첨부파일 목록이다.
   */
  const [newFiles, setNewFiles] = useState<File[]>([]);

  /**
   * 제출 요청 진행 중인지 여부다.
   */
  const [isSubmitting, setIsSubmitting] = useState(false);

  /**
   * 파일 선택이나 제출에 문제가 있을 때 사용자에게 보여줄 오류 메시지다.
   */
  const [submitErrorMessage, setSubmitErrorMessage] = useState("");

  /**
   * 작성 내용을 마지막으로 맞춘 열림 상태와 기존 제출이다.
   * 다시 열리거나 열린 동안 기존 제출이 바뀌면, 이전 내용이 보이지 않도록 렌더링 중에 바로 초기화한다.
   */
  const [draftSource, setDraftSource] = useState({
    isOpen,
    initialContent: normalizedInitialContent,
    initialFiles,
  });

  if (
    draftSource.isOpen !== isOpen ||
    draftSource.initialContent !== normalizedInitialContent ||
    draftSource.initialFiles !== initialFiles
  ) {
    setDraftSource({
      isOpen,
      initialContent: normalizedInitialContent,
      initialFiles,
    });

    if (isOpen) {
      resetDraft();
    }
  }

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  // 제출 중에는 버튼이 비활성화되어 초점을 잃으므로 팝업 자체로 옮긴다.
  // 실패했을 때 초점이 팝업에 그대로 있거나 배경 클릭으로 팝업 밖에 빠져 있으면 제출 버튼으로 되돌린다.
  useEffect(() => {
    if (!isSubmitting) {
      return;
    }

    const dialog = dialogRef.current;
    const submitButton = submitButtonRef.current;
    dialog?.focus({ preventScroll: true });

    return () => {
      const active = document.activeElement;

      if (active === dialog || !dialog?.contains(active)) {
        submitButton?.focus({ preventScroll: true });
      }
    };
  }, [isSubmitting]);

  useDialogFocus({
    isOpen,
    dialogRef,
    onEscape: handleClose,
    fallbackFocusRef,
  });

  /**
   * 작성 중인 본문과 파일, 오류 안내를 기존 제출 상태로 되돌린다.
   */
  function resetDraft() {
    setDraftContent(normalizedInitialContent);
    setExistingFiles(initialFiles);
    setNewFiles([]);
    setSubmitErrorMessage("");
  }

  /**
   * 팝업을 닫고 내부 상태를 초기화한다. 제출 중에는 작성 내용을 잃지 않도록 닫지 않는다.
   *
   * @param forceClose 제출을 마친 뒤처럼 제출 중 표시가 남아 있어도 닫을지 여부
   */
  function handleClose(forceClose = false) {
    if (isSubmitting && !forceClose) {
      return;
    }

    resetDraft();
    onClose();
  }

  /**
   * 팝업 내부 키 입력이 Portal을 넘어 부모 카드의 키보드 핸들러로 전파되지 않게 막는다.
   * 기본 동작은 유지하므로 본문 입력과 버튼의 Enter·Space 실행에는 영향을 주지 않는다.
   *
   * @param event 팝업 내부에서 발생한 키보드 이벤트
   */
  function handleDialogKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    event.stopPropagation();
  }

  /**
   * 파일 찾기 버튼 클릭 시 숨겨진 input을 연다.
   */
  function handleFileSearchClick() {
    fileInputRef.current?.click();
  }

  /**
   * 사용자가 선택한 파일 중 허용 기준을 통과한 파일만 상태에 누적하고, 제외한 파일은 안내한다.
   */
  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const { acceptedFiles, errorMessage } = validateUploadFiles(
      Array.from(event.target.files ?? []),
      ASSIGNMENT_UPLOAD_RULE,
    );

    setNewFiles((previousFiles) => {
      const deduplicatedNewFiles = acceptedFiles.filter(
        (nextFile) =>
          !previousFiles.some((previousFile) =>
            isSameSelectedFile(previousFile, nextFile),
          ),
      );

      return [...previousFiles, ...deduplicatedNewFiles];
    });

    setSubmitErrorMessage(errorMessage);
    event.target.value = "";
  }

  /**
   * 기존 서버 파일을 수정 제출 대상에서 제거한다.
   */
  function handleRemoveExistingFile(targetFile: AssignmentSubmittedFile) {
    setExistingFiles((previousFiles) =>
      previousFiles.filter((file) => file !== targetFile),
    );
  }

  /**
   * 새로 선택한 파일을 제출 대상에서 제거한다.
   */
  function handleRemoveNewFile(targetFile: File) {
    setNewFiles((previousFiles) =>
      previousFiles.filter((file) => !isSameSelectedFile(file, targetFile)),
    );
  }

  /**
   * 제출 버튼 활성화 여부를 계산한다.
   */
  const hasSubmissionInput =
    draftContent.trim().length > 0 ||
    existingFiles.length > 0 ||
    newFiles.length > 0;

  /**
   * 제출 버튼 클릭 시 현재 작성 중인 본문과 파일을 상위로 전달한다. 이미 제출 중이면 다시 보내지 않는다.
   */
  async function handleSubmit() {
    if (!hasSubmissionInput || isSubmitting) {
      return;
    }

    try {
      setIsSubmitting(true);
      setSubmitErrorMessage("");

      const resolvedExistingFiles =
        existingFiles.length > 0
          ? await Promise.all(
              existingFiles.map(resolveAssignmentSubmittedFileAsUploadFile),
            )
          : [];

      await onSubmit?.({
        request: {
          content: draftContent,
        },
        files: [...resolvedExistingFiles, ...newFiles],
      });

      handleClose(true);
    } catch (error) {
      setSubmitErrorMessage(
        getUploadErrorMessage(
          error,
          "과제 제출에 실패했습니다. 다시 시도해 주세요.",
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!isOpen || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 px-4 py-8 backdrop-blur-[6px]"
      onClick={(event) => {
        event.stopPropagation();
        handleClose();
      }}
      onKeyDown={handleDialogKeyDown}
      role="presentation"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${fileInputId}-title`}
        className="w-full max-w-[540px] overflow-hidden rounded-[14px] bg-white-1 outline-none shadow-[0_18px_60px_rgba(0,0,0,0.28)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E7E8EC] px-7 py-5">
          <h3
            id={`${fileInputId}-title`}
            className="text-[18px] font-bold text-background"
          >
            과제 제출
          </h3>
          <button
            type="button"
            onClick={() => handleClose()}
            disabled={isSubmitting}
            className="cursor-pointer text-background disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="닫기"
          >
            <AssignmentSubmitDialogCloseIcon />
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto px-7 py-8">
          <div>
            <label
              htmlFor={`${fileInputId}-content`}
              className="text-[14px] font-semibold text-background"
            >
              제출 내용
            </label>
            <textarea
              id={`${fileInputId}-content`}
              value={draftContent}
              onChange={(event) => setDraftContent(event.target.value)}
              readOnly={isSubmitting}
              rows={5}
              placeholder="과제 제출 내용을 입력해 주세요."
              className="mt-3 w-full resize-none rounded-[10px] border border-[#E1E5EE] bg-[#F3F5F9] px-4 py-3 text-[14px] text-background outline-none placeholder:text-[#98A0B2] focus:border-main-1"
            />
          </div>

          <div className="mt-6">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[14px] font-semibold text-background">
                제출 파일
              </p>
              <button
                type="button"
                onClick={handleFileSearchClick}
                disabled={isSubmitting}
                className="shrink-0 rounded-[5px] bg-background px-5 py-3 text-[14px] font-medium text-white-1 cursor-pointer hover:bg-gray-5"
              >
                파일 찾기
              </button>
            </div>

            <input
              id={fileInputId}
              ref={fileInputRef}
              type="file"
              multiple
              onChange={handleFileChange}
              className="hidden"
            />

            {existingFiles.length > 0 || newFiles.length > 0 ? (
              <ul className="mt-4 space-y-2">
                {existingFiles.map((file, index) => (
                  <li
                    key={getAssignmentSubmittedFileKey(file, index)}
                    className="flex items-center justify-between gap-3 rounded-[10px] bg-[#F3F5F9] px-4 py-3 text-[14px] text-[#4E5668]"
                  >
                    <span className="truncate">{file.name}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveExistingFile(file)}
                      disabled={isSubmitting}
                      className="shrink-0 text-[13px] font-semibold text-red-1 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      삭제
                    </button>
                  </li>
                ))}
                {newFiles.map((file) => (
                  <li
                    key={`${file.name}-${file.lastModified}-${file.size}`}
                    className="flex items-center justify-between gap-3 rounded-[10px] bg-[#F3F5F9] px-4 py-3 text-[14px] text-[#4E5668]"
                  >
                    <span className="truncate">{file.name}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveNewFile(file)}
                      disabled={isSubmitting}
                      className="shrink-0 text-[13px] font-semibold text-red-1 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      삭제
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-4 rounded-[10px] bg-[#F3F5F9] px-5 py-3 text-[14px] text-[#98A0B2]">
                첨부된 파일이 없습니다.
              </div>
            )}

            <p className="mt-4 text-[14px] font-semibold text-red-1">
              {ASSIGNMENT_SUBMIT_MAX_SIZE_MESSAGE}
            </p>
            {submitErrorMessage ? (
              <p
                role="alert"
                className="mt-3 break-words text-[13px] font-medium text-red-1"
              >
                {submitErrorMessage}
              </p>
            ) : null}
          </div>
        </div>

        <div className="border-t border-[#E7E8EC] px-7 py-6">
          <div className="flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => handleClose()}
              disabled={isSubmitting}
              className="min-w-[110px] rounded-full bg-gray-2 px-8 py-4 text-[16px] font-bold text-gray-5 hover:bg-gray-5 hover:text-white-1 cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              ref={submitButtonRef}
              onClick={handleSubmit}
              disabled={!hasSubmissionInput || isSubmitting}
              className="min-w-[110px] rounded-full bg-main-1 px-8 py-4 text-[16px] font-bold text-white-1 disabled:cursor-not-allowed disabled:bg-[#AFC8F7]"
            >
              {isSubmitting ? "제출 중" : submitButtonLabel}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
