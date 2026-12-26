"use client";

import { isAxiosError } from "axios";
import Link from "next/link";
import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  DEFAULT_UPLOAD_RULE,
  getUploadErrorMessage,
  syncFileInput,
  validateUploadFiles,
} from "@/lib/uploadValidation";
import BabyLionsShell from "./BabyLionsShell";
import {
  deleteProject,
  getProjectDetail,
  getProjectStatus,
  updateProject,
} from "./api";
import {
  getProjectPeriodError,
  getProjectTrackLabel,
  getSubmissionStatusLabel,
  toggleFileId,
} from "./projectForm";
import type { ProjectDetail, ProjectStatusItem, ProjectTrack } from "./types";
import {
  fileListToArray,
  formatDateTime,
  fromLocalDateTimeInputValue,
  PROJECT_TRACK_OPTIONS,
  toLocalDateTimeInputValue,
} from "./utils";
import { normalizeAdminAssetUrl } from "../url";

type BabyLionsProjectDetailPageProps = {
  projectId: number;
};

/**
 * 과제 수정 폼의 입력값입니다.
 * deleteFileIds는 저장할 때 삭제할 기존 첨부파일 ID이며, 저장에 성공하기 전까지 유지합니다.
 */
type EditFormState = {
  title: string;
  description: string;
  track: ProjectTrack;
  startDate: string;
  endDate: string;
  deleteFileIds: number[];
};

/**
 * 제출 현황판에 표시할 사용자 이름을 정규화한다.
 */
function getProjectStatusDisplayName(item: ProjectStatusItem) {
  return (
    item.name?.trim() ||
    item.studentName?.trim() ||
    item.loginId?.trim() ||
    `유저 #${item.userId}`
  );
}

/**
 * axios 에러 응답의 서버 메시지를 관리자 화면용 문구로 정규화한다.
 *
 * @param error API 호출 중 발생한 원본 에러
 * @param fallback 서버 메시지가 없을 때 사용할 기본 문구
 * @returns 사용자에게 보여줄 에러 문구
 */
function getApiErrorMessage(error: unknown, fallback: string) {
  if (!isAxiosError(error)) {
    return fallback;
  }

  const data = error.response?.data;

  if (typeof data === "string" && data.trim().length > 0) {
    return data;
  }

  if (
    data &&
    typeof data === "object" &&
    "message" in data &&
    typeof data.message === "string" &&
    data.message.trim().length > 0
  ) {
    return data.message;
  }

  return fallback;
}

/**
 * 과제 수정 폼의 초기 입력값입니다.
 * 공통 과제는 API 명세의 COMMON 트랙으로 저장합니다.
 */
const EMPTY_EDIT_FORM: EditFormState = {
  title: "",
  description: "",
  track: "COMMON",
  startDate: "",
  endDate: "",
  deleteFileIds: [],
};

/**
 * 관리자가 과제 내용과 첨부파일을 수정하고 제출 현황을 확인하는 화면입니다.
 *
 * @param projectId 조회하고 수정할 과제 ID
 */
export default function BabyLionsProjectDetailPage({
  projectId,
}: BabyLionsProjectDetailPageProps) {
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [statusBoard, setStatusBoard] = useState<ProjectStatusItem[]>([]);
  const [statusBoardError, setStatusBoardError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  const [editForm, setEditForm] = useState<EditFormState>(EMPTY_EDIT_FORM);
  const [editFiles, setEditFiles] = useState<File[]>([]);
  const [isUpdating, setIsUpdating] = useState(false);

  /** 첨부할 수 없어 제외한 파일의 안내입니다. 파일 입력 아래에 표시합니다. */
  const [fileError, setFileError] = useState("");
  /** 저장 요청 전에 발견한 입력 오류입니다. API 오류와 구분해 저장 버튼 옆에 표시합니다. */
  const [formError, setFormError] = useState("");
  const [message, setMessage] = useState("");

  /**
   * 과제 상세와 제출 현황을 다시 조회합니다.
   * 조회에 성공하면 수정 폼, 삭제 선택, 추가 첨부파일을 서버 값 기준으로 초기화합니다.
   */
  const loadDetail = useCallback(async () => {
    setIsLoading(true);
    setError("");
    setStatusBoardError("");

    try {
      const [detailResult, statusResult] = await Promise.allSettled([
        getProjectDetail(projectId),
        getProjectStatus(projectId),
      ]);

      if (detailResult.status === "rejected") {
        setError(
          getApiErrorMessage(
            detailResult.reason,
            "과제 상세 정보를 불러오지 못했습니다.",
          ),
        );
        setDetail(null);
        setStatusBoard([]);
        return;
      }

      const detailResponse = detailResult.value;
      setDetail(detailResponse);

      if (statusResult.status === "fulfilled") {
        setStatusBoard(statusResult.value);
      } else {
        const statusFallbackMessage =
          "제출 현황판을 불러오지 못했습니다. 과제 수정은 가능합니다.";
        const statusApiMessage = getApiErrorMessage(
          statusResult.reason,
          statusFallbackMessage,
        );

        setStatusBoard([]);
        setStatusBoardError(
          statusApiMessage === statusFallbackMessage
            ? statusFallbackMessage
            : `${statusFallbackMessage} (${statusApiMessage})`,
        );
      }

      setEditForm({
        title: detailResponse.title,
        description: detailResponse.description,
        track: detailResponse.track ?? "COMMON",
        startDate: toLocalDateTimeInputValue(detailResponse.startDate),
        endDate: toLocalDateTimeInputValue(detailResponse.endDate),
        deleteFileIds: [],
      });
      setEditFiles([]);
      setFileError("");
      setFormError("");
    } catch (loadError) {
      setError(
        getApiErrorMessage(loadError, "과제 상세 정보를 불러오지 못했습니다."),
      );
      setDetail(null);
      setStatusBoard([]);
    } finally {
      setIsLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const canUpdate = useMemo(() => {
    return (
      editForm.title.trim().length > 0 &&
      editForm.description.trim().length > 0 &&
      editForm.startDate.length > 0 &&
      editForm.endDate.length > 0
    );
  }, [editForm]);

  /**
   * 추가할 첨부파일을 검증하고, 첨부할 수 있는 파일만 폼과 파일 입력에 남깁니다.
   *
   * @param event 파일 입력 change 이벤트
   */
  const handleEditFilesChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { acceptedFiles, errorMessage } = validateUploadFiles(
      fileListToArray(event.target.files),
      DEFAULT_UPLOAD_RULE,
    );
    if (errorMessage) syncFileInput(event.target, acceptedFiles);
    setEditFiles(acceptedFiles);
    setFileError(errorMessage);
  };

  /**
   * 과제 수정 내용을 저장합니다.
   * 기간이 올바르지 않으면 요청하지 않으며, 저장에 실패하면 입력값과 삭제 선택을 그대로 둡니다.
   */
  const handleUpdateProject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canUpdate || isUpdating) return;

    setMessage("");
    setError("");

    /** 기간이 올바르지 않을 때 저장을 막고 표시할 안내 문구입니다. 올바르면 null입니다. */
    const periodError = getProjectPeriodError(editForm.startDate, editForm.endDate);
    setFormError(periodError ?? "");
    if (periodError) return;

    setIsUpdating(true);

    try {
      const request = {
        title: editForm.title.trim(),
        description: editForm.description.trim(),
        track: editForm.track,
        startDate: fromLocalDateTimeInputValue(editForm.startDate),
        endDate: fromLocalDateTimeInputValue(editForm.endDate),
        deleteFileIds: editForm.deleteFileIds,
      };
      const responseMessage = await updateProject(projectId, request, editFiles);
      setMessage(responseMessage || "과제를 수정했습니다.");
      await loadDetail();
    } catch (updateError) {
      setError(getUploadErrorMessage(updateError, "과제 수정에 실패했습니다."));
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDeleteProject = async () => {
    if (isUpdating || !confirm("이 과제를 비활성화할까요?")) return;

    setIsUpdating(true);
    setMessage("");
    setError("");
    try {
      const responseMessage = await deleteProject(projectId);
      setMessage(responseMessage || "과제를 비활성화했습니다.");
      await loadDetail();
    } catch {
      setError("과제 삭제(비활성화)에 실패했습니다.");
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <BabyLionsShell
      title={`과제 상세 #${projectId}`}
      description="과제 정보와 아기사자 제출 현황을 함께 관리합니다."
      actions={
        <div className="flex items-center gap-2">
          <Link
            href="/admin/baby-lions/projects"
            className="rounded-lg bg-[#485165] px-4 py-2 text-sm font-semibold"
          >
            목록
          </Link>
          <button
            type="button"
            onClick={() => void loadDetail()}
            className="rounded-lg bg-[#485165] px-4 py-2 text-sm font-semibold"
          >
            새로고침
          </button>
        </div>
      }
    >
      {error && <p className="text-sm text-[#ff9ea8]">{error}</p>}
      {message && <p className="mb-3 text-sm text-[#8fd3ff]">{message}</p>}

      {isLoading && <p className="text-sm text-gray-4">불러오는 중...</p>}

      {!isLoading && detail && (
        <div className="space-y-6">
          <section className="rounded-xl border border-[#43485a] bg-[#363c4a] p-4">
            <h2 className="text-lg font-semibold">기본 정보</h2>
            <dl className="mt-3 grid gap-2 text-sm text-gray-3 md:grid-cols-2">
              <div>
                <dt className="font-semibold text-gray-2">제목</dt>
                <dd>{detail.title}</dd>
              </div>
              <div>
                <dt className="font-semibold text-gray-2">트랙</dt>
                <dd>{getProjectTrackLabel(detail.track)}</dd>
              </div>
              <div>
                <dt className="font-semibold text-gray-2">시작</dt>
                <dd>{formatDateTime(detail.startDate)}</dd>
              </div>
              <div>
                <dt className="font-semibold text-gray-2">마감</dt>
                <dd>{formatDateTime(detail.endDate)}</dd>
              </div>
              <div className="md:col-span-2">
                <dt className="font-semibold text-gray-2">설명</dt>
                <dd className="whitespace-pre-wrap">{detail.description}</dd>
              </div>
            </dl>
            <div className="mt-3">
              <p className="text-sm font-semibold text-gray-2">첨부 파일</p>
              {detail.files.length === 0 && <p className="text-sm text-gray-4">없음</p>}
              {detail.files.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm text-gray-3">
                  {detail.files.map((file) => (
                    <li key={file.fileId}>
                      <a
                        href={normalizeAdminAssetUrl(file.fileUrl)}
                        target="_blank"
                        rel="noreferrer"
                        className="hover:text-main-1"
                      >
                        #{file.fileId} {file.originalFileName}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <form
            onSubmit={handleUpdateProject}
            className="rounded-xl border border-[#43485a] bg-[#363c4a] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">과제 수정</h2>
              <button
                type="button"
                onClick={handleDeleteProject}
                disabled={isUpdating}
                className="rounded-lg bg-[#a63f4a] px-4 py-2 text-sm font-semibold disabled:opacity-60"
              >
                과제 비활성화
              </button>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <input
                value={editForm.title}
                onChange={(event) =>
                  setEditForm((prev) => ({ ...prev, title: event.target.value }))
                }
                className="h-11 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none focus:border-main-1"
              />
              <select
                value={editForm.track}
                onChange={(event) =>
                  setEditForm((prev) => ({ ...prev, track: event.target.value as ProjectTrack }))
                }
                className="h-11 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none focus:border-main-1"
              >
                {PROJECT_TRACK_OPTIONS.map((track) => (
                  <option key={track} value={track}>
                    {getProjectTrackLabel(track)}
                  </option>
                ))}
              </select>
              <input
                type="datetime-local"
                value={editForm.startDate}
                onChange={(event) => {
                  setEditForm((prev) => ({ ...prev, startDate: event.target.value }));
                  setFormError("");
                }}
                className="h-11 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none focus:border-main-1"
              />
              <input
                type="datetime-local"
                value={editForm.endDate}
                onChange={(event) => {
                  setEditForm((prev) => ({ ...prev, endDate: event.target.value }));
                  setFormError("");
                }}
                className="h-11 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none focus:border-main-1"
              />
            </div>

            <textarea
              value={editForm.description}
              rows={4}
              onChange={(event) =>
                setEditForm((prev) => ({ ...prev, description: event.target.value }))
              }
              className="mt-3 w-full rounded-md border border-[#5d6478] bg-[#454c5d] p-3 text-sm outline-none focus:border-main-1"
            />

            {detail.files.length > 0 && (
              <fieldset disabled={isUpdating} className="mt-3 min-w-0">
                <legend className="text-sm text-gray-3">첨부 파일</legend>
                <ul className="mt-1 space-y-2">
                  {detail.files.map((file) => {
                    /** 저장할 때 삭제하도록 선택한 파일인지 나타냅니다. */
                    const isDeleteSelected = editForm.deleteFileIds.includes(file.fileId);

                    return (
                      <li key={file.fileId}>
                        <label className="flex cursor-pointer items-center gap-3 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 py-2 text-sm">
                          <input
                            type="checkbox"
                            checked={isDeleteSelected}
                            onChange={() =>
                              setEditForm((prev) => ({
                                ...prev,
                                deleteFileIds: toggleFileId(prev.deleteFileIds, file.fileId),
                              }))
                            }
                            className="shrink-0"
                          />
                          <span
                            className={`min-w-0 flex-1 break-all ${
                              isDeleteSelected ? "text-gray-4 line-through" : "text-gray-2"
                            }`}
                          >
                            #{file.fileId} {file.originalFileName}
                          </span>
                          <span
                            className={`shrink-0 ${
                              isDeleteSelected ? "font-semibold text-[#ff9ea8]" : "text-gray-3"
                            }`}
                          >
                            {isDeleteSelected ? "삭제 예정" : "삭제 선택"}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            )}

            <label className="mt-3 block text-sm text-gray-3">추가 첨부 파일</label>
            <input
              type="file"
              multiple
              onChange={handleEditFilesChange}
              className="mt-1 block w-full text-sm text-gray-3 file:mr-3 file:rounded-md file:border-0 file:bg-main-1 file:px-3 file:py-2 file:text-white"
            />
            {fileError && (
              <p role="alert" className="mt-2 break-words text-sm text-[#ff9ea8]">
                {fileError}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={!canUpdate || isUpdating}
                className="rounded-lg bg-main-1 px-5 py-2 text-sm font-semibold disabled:opacity-60"
              >
                {isUpdating ? "수정 중..." : "과제 수정"}
              </button>
              {formError && (
                <p role="alert" className="text-sm text-[#ff9ea8]">
                  {formError}
                </p>
              )}
            </div>
          </form>

          <section className="rounded-xl border border-[#43485a] bg-[#363c4a] p-4">
            <h2 className="text-lg font-semibold">제출 현황판</h2>
            {statusBoardError && (
              <p className="mt-2 text-sm text-[#ffbd8f]">{statusBoardError}</p>
            )}
            {!statusBoardError && statusBoard.length === 0 && (
              <p className="mt-2 text-sm text-gray-4">
                아기사자로 등록된 학생이 없어 제출 현황이 없습니다.
              </p>
            )}
            {statusBoard.length > 0 && (
              <div className="mt-3 overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="text-gray-3">
                    <tr className="border-b border-[#4a5061]">
                      <th className="px-3 py-2">유저</th>
                      <th className="px-3 py-2">상태</th>
                      <th className="px-3 py-2">제출물</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statusBoard.map((item) => (
                      <tr key={item.userId} className="border-b border-[#41485a] text-gray-2">
                        <td className="px-3 py-2">
                          {getProjectStatusDisplayName(item)}
                        </td>
                        <td className="px-3 py-2">{getSubmissionStatusLabel(item.status)}</td>
                        <td className="px-3 py-2">
                          {item.submissionId ? (
                            <Link
                              href={`/admin/baby-lions/submissions/${item.submissionId}`}
                              className="font-semibold hover:text-main-1"
                            >
                              #{item.submissionId} 상세/평가
                            </Link>
                          ) : (
                            <span className="text-gray-4">-</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </BabyLionsShell>
  );
}

