import type { RefObject } from "react";
import {
  getFormPortfolioError,
  partKeyToApplyPart,
  type UploadedPortfolioFile,
} from "../applicationForm";
import type { ApplicationForm } from "../hooks/useApplicationForm";
import {
  MAX_PORTFOLIO_FILES,
  PORTFOLIO_UPLOAD_FAILURE_MESSAGE,
  type PortfolioFiles,
} from "../hooks/usePortfolioFiles";
import {
  PORTFOLIO_UPLOAD_RULE,
  type FailedPortfolioUpload,
} from "../portfolioUpload";
import {
  isPortfolioRequiredPart,
  portfolioErrorMessages,
} from "../portfolioValidation";
import SectionCard from "./SectionCard";

/** 성공한 파일은 남아 있고 일부 파일만 실패했을 때 표시하는 확정 안내입니다. */
const PORTFOLIO_PARTIAL_FAILURE_MESSAGE =
  "일부 파일 업로드에 실패했습니다. 성공한 파일은 유지되었으며 실패한 파일만 다시 시도할 수 있습니다.";

/** 교체와 다시 시도 버튼의 공통 스타일 클래스입니다. */
const fileActionButtonClass =
  "rounded-[4px] border border-main-1 px-2 py-1 text-[10px] font-medium text-main-1 disabled:cursor-not-allowed disabled:opacity-60 hover:bg-white-1 cursor-pointer lg:text-[11px]";

/** 삭제와 제거 버튼의 공통 스타일 클래스입니다. */
const fileRemoveButtonClass =
  "rounded-[4px] border border-[#FF8A8A] px-2 py-1 text-[10px] font-medium text-[#FF8A8A] disabled:cursor-not-allowed disabled:opacity-60 hover:bg-white-1 cursor-pointer lg:text-[11px]";

/** 첨부한 파일 목록이 받는 props입니다. */
type UploadedFileListProps = {
  /** 현재 지원서에 첨부된 파일 */
  files: UploadedPortfolioFile[];
  /** 교체와 삭제 핸들러 */
  portfolioFiles: PortfolioFiles;
};

/**
 * 업로드를 마친 파일을 교체하거나 삭제하는 목록입니다.
 *
 * @param props 첨부 파일과 핸들러
 * @returns 첨부 파일 목록
 */
function UploadedFileList({
  files,
  portfolioFiles: { isLocked, openReplacePicker, removeFile },
}: UploadedFileListProps) {
  return (
    <ul className="mt-2 space-y-2 text-[11px] text-[#D9DEEA] lg:text-[12px]">
      {files.map((file, index) => (
        <li
          key={file.fileId}
          className="flex items-center justify-between gap-2 rounded-[8px] bg-[#596074]/45 px-2.5 py-2"
        >
          <span className="min-w-0 flex-1 truncate">
            {index + 1}. {file.originalName}
          </span>
          <div className="shrink-0 space-x-1.5">
            <button
              type="button"
              onClick={() => openReplacePicker(file.fileId)}
              disabled={isLocked}
              className={fileActionButtonClass}
            >
              교체
            </button>
            <button
              type="button"
              onClick={() => removeFile(file.fileId)}
              disabled={isLocked}
              className={fileRemoveButtonClass}
            >
              삭제
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** 업로드 실패 목록이 받는 props입니다. */
type FailedFileListProps = {
  /** 업로드에 실패한 파일 */
  files: FailedPortfolioUpload[];
  /** 업로드에 성공해 유지 중인 파일이 있는지 여부 */
  hasUploadedFile: boolean;
  /** 재시도와 제거 핸들러 */
  portfolioFiles: PortfolioFiles;
};

/**
 * 업로드에 실패한 파일을 한꺼번에 또는 하나씩 다시 시도하거나 제거하는 목록입니다.
 *
 * @param props 실패한 파일, 성공한 파일 여부, 핸들러
 * @returns 실패 안내와 파일 목록
 */
function FailedFileList({
  files,
  hasUploadedFile,
  portfolioFiles: { isLocked, retryFiles, removeFailedFile },
}: FailedFileListProps) {
  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p
          role="alert"
          className="break-keep text-[12px] text-[#ff9ea8] lg:text-[16px]"
        >
          {hasUploadedFile
            ? PORTFOLIO_PARTIAL_FAILURE_MESSAGE
            : PORTFOLIO_UPLOAD_FAILURE_MESSAGE}
        </p>
        {files.length > 1 && (
          <button
            type="button"
            onClick={() => retryFiles(files)}
            disabled={isLocked}
            className={`shrink-0 ${fileActionButtonClass}`}
          >
            실패 파일 다시 시도
          </button>
        )}
      </div>
      <ul className="space-y-2 text-[11px] text-[#D9DEEA] lg:text-[12px]">
        {files.map((failedFile) => (
          <li
            key={failedFile.id}
            className="flex items-center justify-between gap-2 rounded-[8px] border border-[#FF8A8A]/60 bg-[#596074]/45 px-2.5 py-2"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate">{failedFile.file.name}</p>
              {failedFile.message && (
                <p className="mt-1 break-keep text-[#ff9ea8]">
                  {failedFile.message}
                </p>
              )}
            </div>
            <div className="shrink-0 space-x-1.5">
              <button
                type="button"
                onClick={() => retryFiles([failedFile])}
                disabled={isLocked}
                className={fileActionButtonClass}
              >
                다시 시도
              </button>
              <button
                type="button"
                onClick={() => removeFailedFile(failedFile.id)}
                disabled={isLocked}
                className={fileRemoveButtonClass}
              >
                제거
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 포트폴리오 섹션이 받는 props입니다. */
type PortfolioSectionProps = {
  /** 링크, 면제 여부, 첨부 목록을 담은 입력 상태 */
  applicationForm: ApplicationForm;
  /** 파일 업로드 가능 상태와 핸들러 */
  portfolioFiles: PortfolioFiles;
  /** 링크와 면제 여부를 수정할 수 있는지 여부 */
  canEdit: boolean;
  /** 파일 업로드 진행 여부 */
  isUploading: boolean;
  /** 제출이 막혔을 때 포커스를 옮길 링크 입력란의 참조 */
  urlInputRef: RefObject<HTMLInputElement | null>;
};

/**
 * 포트폴리오 링크와 파일을 입력하고, 업로드에 실패한 파일을 복구하는 섹션입니다.
 *
 * @param props 입력 상태, 파일 핸들러, 수정 가능·업로드 진행 여부, 링크 입력란 참조
 * @returns 포트폴리오 제출 섹션
 */
export default function PortfolioSection({
  applicationForm: { form, updateForm },
  portfolioFiles,
  canEdit,
  isUploading,
  urlInputRef,
}: PortfolioSectionProps) {
  const { uploadedFiles, failedFiles } = form;
  const { replaceInputRef, isLocked, remainingSlots, selectFiles, replaceFile } =
    portfolioFiles;
  /** 업로드를 마친 파일 수입니다. */
  const fileCount = uploadedFiles.length;
  /** 최대 개수를 모두 업로드했는지 여부입니다. */
  const isUploadComplete = fileCount >= MAX_PORTFOLIO_FILES;
  /** 새 파일을 선택할 수 없는 상태인지 여부입니다. */
  const isSelectDisabled = isLocked || remainingSlots === 0;
  /** 화면에 표시할 포트폴리오 문제입니다. 제출을 시도하기 전에는 null입니다. */
  const shownError = form.isPortfolioErrorShown
    ? getFormPortfolioError(form)
    : null;

  return (
    <SectionCard spacingClass="mt-[92px] lg:mt-[139px]">
      <h2 className="text-center text-[18px] font-bold lg:text-[32px]">
        포트폴리오 제출
      </h2>
      <div className="mt-5 space-y-5 lg:mt-7 lg:space-y-6">
        {isPortfolioRequiredPart(partKeyToApplyPart[form.selectedPart]) && (
          <div className="space-y-2.5 break-keep text-[14px] font-medium lg:text-[18px]">
            <p>
              기획/디자인 파트는 포트폴리오 파일 또는 링크 중 1개 이상
              필수입니다. (단, 신입생은 제외)
            </p>
            <label className="flex w-fit cursor-pointer items-center gap-2.5 has-disabled:cursor-not-allowed has-disabled:opacity-60">
              <input
                type="checkbox"
                checked={form.isFreshmanExempt}
                onChange={(event) =>
                  updateForm({ isFreshmanExempt: event.target.checked })
                }
                disabled={!canEdit}
                className="h-4 w-4 shrink-0 accent-main-1 lg:h-5 lg:w-5"
              />
              신입생으로 포트폴리오 제출 면제 대상입니다.
            </label>
          </div>
        )}

        <div className="space-y-2.5">
          <label
            htmlFor="portfolio-url"
            className="block text-[16px] font-medium text-white-1 lg:text-[22px]"
          >
            포트폴리오 링크
          </label>
          <input
            ref={urlInputRef}
            id="portfolio-url"
            type="url"
            value={form.portfolioUrl}
            onChange={(event) =>
              updateForm({ portfolioUrl: event.target.value })
            }
            disabled={!canEdit}
            aria-invalid={shownError !== null}
            aria-describedby={shownError ? "portfolio-error" : undefined}
            placeholder="https:// 형태의 URL을 입력해 주세요."
            className="w-full rounded-[10px] border border-[#62697A] bg-[#4C5262] px-3.5 py-3 text-[12px] text-white placeholder:text-[#B8BECA] focus:border-[#0B7DE2] focus:outline-none lg:px-4 lg:py-3.5 lg:text-[14px]"
          />
          {shownError && (
            <p
              id="portfolio-error"
              role="alert"
              className="break-keep text-[12px] text-[#ff9ea8] lg:text-[16px]"
            >
              {portfolioErrorMessages[shownError]}
            </p>
          )}
        </div>

        <div className="space-y-2.5">
          <p className="text-[16px] font-medium text-white-1 lg:text-[22px]">
            파일 업로드
          </p>
          <label
            className={`flex w-full items-center justify-between rounded-[10px] border border-[#7E8698] bg-[#7E8698] px-3.5 py-3 text-[12px] text-[#D9DEEA] lg:px-4 lg:py-2 lg:text-[14px] ${
              isSelectDisabled
                ? "cursor-not-allowed opacity-70"
                : "cursor-pointer"
            }`}
          >
            <span className="truncate">
              {fileCount > 0
                ? `${fileCount}/${MAX_PORTFOLIO_FILES}개 파일 업로드됨`
                : "포트폴리오 파일을 선택해 주세요."}
            </span>
            <span className="ml-3 rounded-[5px] bg-white-1 border border-main-1 px-6 py-2 text-[11px] font-medium text-main-1 lg:text-[16px]">
              {isUploading
                ? "업로드 중..."
                : isUploadComplete
                  ? "업로드 완료"
                  : "파일 찾기"}
            </span>
            <input
              type="file"
              className="hidden"
              onChange={selectFiles}
              accept={PORTFOLIO_UPLOAD_RULE.accept}
              multiple
              disabled={isSelectDisabled}
            />
          </label>
          <p className="text-[11px] text-gray-4 lg:text-[12px]">
            {isUploadComplete
              ? `최대 ${MAX_PORTFOLIO_FILES}개 업로드를 완료했습니다.`
              : `PDF만 업로드 가능 (최대 ${MAX_PORTFOLIO_FILES}개, 남은 ${remainingSlots}개)`}
          </p>
          {form.fileErrorMessage && (
            <p
              role="alert"
              className="break-words text-[12px] text-[#ff9ea8] lg:text-[16px]"
            >
              {form.fileErrorMessage}
            </p>
          )}
          {fileCount > 0 && (
            <UploadedFileList
              files={uploadedFiles}
              portfolioFiles={portfolioFiles}
            />
          )}
          {failedFiles.length > 0 && (
            <FailedFileList
              files={failedFiles}
              hasUploadedFile={fileCount > 0}
              portfolioFiles={portfolioFiles}
            />
          )}
          <input
            ref={replaceInputRef}
            type="file"
            accept={PORTFOLIO_UPLOAD_RULE.accept}
            className="hidden"
            onChange={replaceFile}
            disabled={isLocked}
          />
        </div>

        <div className="space-y-2.5">
          <p className="text-left pl-[14px] text-[12px] lg:text-[14px] leading-[1.46] font-regular font-sans">
            *기획/디자인 파트를 제외한 타 파트의 경우, 포트폴리오 제출은
            필수가 아니며, 자유롭게 제출해 주셔도 됩니다. (최대 3개) <br />
            *제출 형식은 PDF 파일 또는 링크 형식만 받습니다. (1개 당 최대
            50MB) <br />
            *제출해 주신 포트폴리오는 모집 종료 후 안전하게 폐기됩니다.{" "}
            <br />
            *팀 프로젝트의 경우, 본인의 기여도를 포트폴리오 내에 반드시
            명시해 주시기 바랍니다.
          </p>
        </div>
      </div>
    </SectionCard>
  );
}
