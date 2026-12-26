import { useRef, type ChangeEvent } from "react";
import { getUploadErrorMessage, validateUploadFiles } from "@/lib/uploadValidation";
import { createApplicationDraft, uploadApplicationFile } from "../api";
import {
  buildDraftPayload,
  normalizePortfolioFileName,
  type UploadedPortfolioFile,
} from "../applicationForm";
import {
  createPortfolioUploadTargets,
  PORTFOLIO_UPLOAD_RULE,
  uploadPortfolioTargets,
  type FailedPortfolioUpload,
  type PortfolioUploadTarget,
} from "../portfolioUpload";
import type { UploadApplicationFileResponse } from "../types";
import type { ApplicationForm } from "./useApplicationForm";
import type { ApplicationProgress } from "./useApplicationProgress";
import type { ApplicationSession } from "./useApplicationSession";

/** 지원서 하나에 첨부할 수 있는 포트폴리오 파일의 최대 개수입니다. */
export const MAX_PORTFOLIO_FILES = 3;

/** 성공한 파일이 하나도 없을 때 표시하는 업로드 실패 안내입니다. */
export const PORTFOLIO_UPLOAD_FAILURE_MESSAGE =
  "파일 업로드에 실패했습니다. 잠시 후 다시 시도해주세요.";

/** 포트폴리오 파일의 업로드 가능 상태와 핸들러입니다. */
export type PortfolioFiles = ReturnType<typeof usePortfolioFiles>;

/**
 * 업로드 응답을 첨부 목록의 파일로 바꿉니다.
 *
 * @param uploaded 서버가 저장한 파일 정보
 * @param file 업로드한 원본 파일. 응답에 이름이 없으면 이 파일의 이름을 사용합니다.
 * @returns 첨부 목록에 표시할 파일
 */
const toUploadedFile = (
  uploaded: UploadApplicationFileResponse,
  file: File,
): UploadedPortfolioFile => ({
  fileId: uploaded.fileId,
  originalName: normalizePortfolioFileName(
    uploaded.fileId,
    uploaded.originalName ?? file.name,
  ),
});

/**
 * 포트폴리오 파일의 추가, 실패 복구, 교체, 삭제를 처리합니다.
 * 추가와 교체는 바로 서버에 업로드하지만, 지원서에 연결할 목록은 저장/수정/제출할 때 fileIds로 반영됩니다.
 *
 * @param applicationForm 첨부 목록을 포함한 입력 상태
 * @param progress 작업의 진행 표시와 결과 문구
 * @param session 요청을 묶을 조회와 수정 가능 여부
 * @returns 남은 자리, 비활성화 여부, 파일 입력과 목록 버튼의 핸들러
 */
export function usePortfolioFiles(
  { form, updateForm }: ApplicationForm,
  { isBusy, showMessage, showError, clearResult }: ApplicationProgress,
  { activeRecruitment, canEdit, runWrite }: ApplicationSession,
) {
  /** 교체 버튼이 대신 여는 숨겨진 파일 입력입니다. */
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const { applicationId, uploadedFiles, failedFiles, replaceTargetFileId } = form;
  /** 첨부 목록을 바꿀 수 없는 상태인지 여부입니다. */
  const isLocked = !canEdit || isBusy;
  /** 파일을 연결할 지원서가 있거나 새로 만들 수 있는지 여부입니다. */
  const hasUploadTarget = Boolean(activeRecruitment || applicationId);
  /** 새로 선택할 수 있는 파일 수입니다. 다시 시도할 때 최대 개수를 넘지 않도록 실패한 파일의 자리도 남겨 둡니다. */
  const remainingSlots = Math.max(
    0,
    MAX_PORTFOLIO_FILES - uploadedFiles.length - failedFiles.length,
  );

  /**
   * 파일을 연결할 지원서 ID를 확인하고, 없으면 현재 입력값으로 지원서를 먼저 생성합니다.
   * 결과를 기다리는 사이에 무효화될 수 있으므로, 호출자는 반환값을 쓰기 전에 isCurrent를 다시 확인해야 합니다.
   *
   * @param isCurrent 작업을 시작한 화면이 유지되는지 확인하는 함수
   * @returns 업로드 대상 지원서 ID. 생성하는 동안 화면이나 계정이 바뀌었으면 null
   */
  const ensureApplicationId = async (isCurrent: () => boolean) => {
    if (applicationId) {
      return applicationId;
    }
    if (!activeRecruitment) {
      throw new Error("MISSING_RECRUITMENT");
    }

    /** 파일을 연결하기 위해 새로 생성한 지원서입니다. */
    const created = await createApplicationDraft(
      activeRecruitment.recruitmentId,
      buildDraftPayload(form, true),
    );
    if (!isCurrent()) {
      return null;
    }
    updateForm({
      applicationId: created.applicationId,
      applicationStatus: "DRAFT",
    });
    return created.applicationId;
  };

  /**
   * 파일을 하나씩 업로드하고 결과를 바로 목록에 반영합니다. 새로 선택한 파일과 실패한 파일의 재시도에 함께 사용합니다.
   *
   * @param targets 업로드할 파일
   */
  const uploadFiles = (targets: PortfolioUploadTarget[]) =>
    runWrite("upload", PORTFOLIO_UPLOAD_FAILURE_MESSAGE, async (isCurrent) => {
      /** 파일을 연결할 지원서 ID입니다. */
      const targetApplicationId = await ensureApplicationId(isCurrent);
      // ID를 돌려받는 사이에도 화면이나 계정이 바뀔 수 있어, 업로드 직전에 다시 확인합니다.
      if (targetApplicationId === null || !isCurrent()) {
        return;
      }

      /** 성공한 파일 수입니다. 화면이나 계정이 바뀌어 중단했으면 null입니다. */
      const uploadedCount = await uploadPortfolioTargets(targets, {
        upload: (file) => uploadApplicationFile(targetApplicationId, file),
        isCurrent,
        onUploaded: ({ id, file }, uploaded) =>
          updateForm((prev) => ({
            failedFiles: prev.failedFiles.filter((item) => item.id !== id),
            uploadedFiles: prev.uploadedFiles.some(
              (item) => item.fileId === uploaded.fileId,
            )
              ? prev.uploadedFiles
              : [...prev.uploadedFiles, toUploadedFile(uploaded, file)],
          })),
        onFailed: ({ id, file }, error) => {
          /** 목록에 남겨 다시 시도할 파일과 실패 이유입니다. */
          const failedFile = {
            id,
            file,
            message: getUploadErrorMessage(error, ""),
          };
          updateForm((prev) => ({
            failedFiles: prev.failedFiles.some((item) => item.id === id)
              ? prev.failedFiles.map((item) =>
                  item.id === id ? failedFile : item,
                )
              : [...prev.failedFiles, failedFile],
          }));
        },
      });

      // 중단했거나 모두 실패했으면 완료 안내를 표시하지 않습니다.
      if (!uploadedCount) {
        return;
      }

      /** 완료 안내에 표시할 전체 첨부 수입니다. */
      const nextCount = Math.min(
        MAX_PORTFOLIO_FILES,
        uploadedFiles.length + uploadedCount,
      );
      showMessage(
        `${uploadedCount}개 파일 업로드 완료 (${nextCount}/${MAX_PORTFOLIO_FILES})`,
      );
    });

  /**
   * 선택한 파일을 검증하고, 통과한 파일만 현재 지원서에 업로드합니다.
   *
   * @param event 파일 입력 change 이벤트
   */
  const selectFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    /** 입력을 비우기 전에 복사한 선택 파일입니다. 입력을 비워야 같은 파일을 다시 선택할 수 있습니다. */
    const selectedFiles = Array.from(event.target.files ?? []);
    event.target.value = "";

    if (selectedFiles.length === 0 || isLocked || !hasUploadTarget) {
      return;
    }

    const { acceptedFiles, errorMessage } = validateUploadFiles(
      selectedFiles,
      PORTFOLIO_UPLOAD_RULE,
    );
    clearResult();
    updateForm({ fileErrorMessage: errorMessage });

    if (acceptedFiles.length === 0) {
      return;
    }

    if (remainingSlots <= 0) {
      showError("포트폴리오 파일은 최대 3개까지 업로드할 수 있습니다.");
      return;
    }

    if (acceptedFiles.length > remainingSlots) {
      showError(
        `포트폴리오 파일은 최대 3개까지 업로드할 수 있습니다. (남은 업로드 가능 수: ${remainingSlots}개)`,
      );
      return;
    }

    await uploadFiles(createPortfolioUploadTargets(acceptedFiles));
  };

  /**
   * 실패한 파일만 다시 업로드합니다. 다시 실패한 파일은 목록에 남습니다.
   *
   * @param targets 다시 시도할 실패 파일
   */
  const retryFiles = async (targets: FailedPortfolioUpload[]) => {
    if (isLocked) {
      return;
    }

    updateForm({ fileErrorMessage: "" });
    await uploadFiles(targets);
  };

  /**
   * 실패한 파일을 다시 시도하지 않고 목록에서 제거합니다.
   *
   * @param id 제거할 실패 파일의 화면용 ID
   */
  const removeFailedFile = (id: string) => {
    if (isLocked) {
      return;
    }

    updateForm((prev) => ({
      failedFiles: prev.failedFiles.filter((item) => item.id !== id),
    }));
  };

  /**
   * 첨부 목록에서 파일을 제거합니다. 실제 반영은 저장/수정/제출 시 fileIds 기준으로 처리됩니다.
   *
   * @param fileId 제거할 첨부 파일 ID
   */
  const removeFile = (fileId: number) => {
    if (isLocked) {
      return;
    }

    updateForm((prev) => ({
      uploadedFiles: prev.uploadedFiles.filter((file) => file.fileId !== fileId),
      replaceTargetFileId:
        prev.replaceTargetFileId === fileId ? null : prev.replaceTargetFileId,
    }));
    showMessage("파일을 목록에서 삭제했습니다. 저장/수정/제출 시 반영됩니다.");
  };

  /**
   * 첨부 파일 하나를 교체하기 위해 파일 선택창을 엽니다.
   *
   * @param fileId 교체할 첨부 파일 ID
   */
  const openReplacePicker = (fileId: number) => {
    if (isLocked) {
      return;
    }
    updateForm({ replaceTargetFileId: fileId });
    replaceInputRef.current?.click();
  };

  /**
   * 선택한 파일을 검증한 뒤 업로드해 기존 첨부 파일을 교체합니다. 실패하면 기존 파일을 그대로 유지합니다.
   *
   * @param event 교체용 파일 입력 change 이벤트
   */
  const replaceFile = async (event: ChangeEvent<HTMLInputElement>) => {
    /** 입력을 비우기 전에 읽은 교체용 파일입니다. */
    const selectedFile = event.target.files?.[0];
    event.target.value = "";

    if (!selectedFile) {
      updateForm({ replaceTargetFileId: null });
      return;
    }

    if (replaceTargetFileId === null || isLocked || !hasUploadTarget) {
      return;
    }

    const { errorMessage } = validateUploadFiles(
      [selectedFile],
      PORTFOLIO_UPLOAD_RULE,
    );
    updateForm({ fileErrorMessage: errorMessage, replaceTargetFileId: null });
    if (errorMessage) {
      clearResult();
      return;
    }

    if (!uploadedFiles.some((file) => file.fileId === replaceTargetFileId)) {
      showError("교체할 파일을 찾을 수 없습니다. 다시 시도해주세요.");
      return;
    }

    await runWrite(
      "upload",
      "파일 교체에 실패했습니다. 잠시 후 다시 시도해주세요.",
      async (isCurrent) => {
        /** 파일을 연결할 지원서 ID입니다. */
        const targetApplicationId = await ensureApplicationId(isCurrent);
        // ID를 돌려받는 사이에도 화면이나 계정이 바뀔 수 있어, 업로드 직전에 다시 확인합니다.
        if (targetApplicationId === null || !isCurrent()) {
          return;
        }

        /** 서버가 저장한 교체용 파일입니다. */
        const uploaded = await uploadApplicationFile(
          targetApplicationId,
          selectedFile,
        );
        if (!isCurrent()) {
          return;
        }
        updateForm((prev) => ({
          uploadedFiles: prev.uploadedFiles.map((file) =>
            file.fileId === replaceTargetFileId
              ? toUploadedFile(uploaded, selectedFile)
              : file,
          ),
        }));
        showMessage("파일을 교체했습니다. 저장/수정/제출 시 반영됩니다.");
      },
    );
  };

  return {
    replaceInputRef,
    isLocked,
    remainingSlots,
    selectFiles,
    retryFiles,
    removeFailedFile,
    removeFile,
    openReplacePicker,
    replaceFile,
  };
}
