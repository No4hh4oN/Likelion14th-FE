"use client";

import Link from "next/link";
import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatKst } from "@/lib/dateTime";
import {
  DEFAULT_UPLOAD_RULE,
  getUploadErrorMessage,
  syncFileInput,
  validateUploadFiles,
} from "@/lib/uploadValidation";
import {
  deleteAdminNotice,
  deleteAdminNoticeFile,
  getAdminNoticeDetail,
  restoreAdminNotice,
  updateAdminNotice,
  uploadAdminNoticeFiles,
} from "../api";
import { normalizeAssetUrl } from "@/lib/assetUrl";
import { useKeyedState } from "../listState/useKeyedState";
import StaffTasksShell from "./StaffTasksShell";

type NoticeDetailPageProps = {
  noticeId: number;
};

type NoticeCategory = "NOTICE" | "SESSION_DATA";
type NoticePart = "FRONTEND" | "BACKEND" | "AI_ML" | "PM_DESIGN" | "ETC";

/**
 * 서버 일시를 공지 상세의 `YYYY. MM. DD. HH:mm` 형식으로 표시합니다.
 *
 * @param value 서버에서 받은 일시
 * @returns 한국 시간 기준 문구. 해석할 수 없으면 `-`
 */
function formatDateTime(value: string): string {
  return formatKst(value, "YYYY. MM. DD. HH:mm");
}

/**
 * 관리자가 공지 내용과 첨부파일을 수정하고, 공지를 삭제하거나 복구하는 화면입니다.
 *
 * @param noticeId 조회하고 수정할 공지 ID
 */
export default function NoticeDetailPage({ noticeId }: NoticeDetailPageProps) {
  /** 공지를 조회하는 중인지 여부입니다. 화면에 들어오면 바로 조회하므로 조회 중으로 시작합니다. */
  const [isLoading, setIsLoading] = useKeyedState(noticeId, () => true);
  const [isSaving, setIsSaving] = useState(false);
  /** 조회, 수정, 삭제, 복구, 첨부 처리에 실패했을 때의 안내입니다. */
  const [error, setError] = useKeyedState(noticeId, () => "");
  const [message, setMessage] = useState("");

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState<NoticeCategory>("NOTICE");
  const [part, setPart] = useState<NoticePart>("FRONTEND");
  const [isPinned, setIsPinned] = useState(false);
  const [status, setStatus] = useState<"ACTIVE" | "INACTIVE" | string>("ACTIVE");
  const [createdAt, setCreatedAt] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");
  const [files, setFiles] = useState<
    { fileId: number; originalFileName: string; fileUrl: string }[]
  >([]);

  const [newFiles, setNewFiles] = useState<File[]>([]);
  /** 첨부할 수 없어 제외한 파일의 안내입니다. 파일 입력 아래에 표시합니다. */
  const [fileError, setFileError] = useState("");
  /** 마지막 조회의 순번입니다. 조건이 바뀌거나 화면을 떠난 뒤 도착한 응답을 버리는 데 사용합니다. */
  const requestSequenceRef = useRef(0);

  /** 공지를 조회해 수정 폼과 첨부 목록에 반영합니다. 조회 중 표시는 호출자가 먼저 켜야 합니다. */
  const fetchNotice = useCallback(() => {
    /** 이번 조회의 순번입니다. */
    const requestSequence = ++requestSequenceRef.current;
    /** 더 새로운 조회가 없고 화면이 유지되어 이 응답을 반영해도 되는지 확인합니다. */
    const isLatest = () => requestSequence === requestSequenceRef.current;

    return getAdminNoticeDetail(noticeId)
      .then((response) => {
        if (!isLatest()) return;
        setTitle(response.notice.title);
        setContent(response.notice.content);
        setCategory((response.notice.category as NoticeCategory) ?? "NOTICE");
        setPart((response.notice.noticePart as NoticePart) ?? "FRONTEND");
        setIsPinned(response.notice.pinned);
        setStatus(response.notice.status);
        setCreatedAt(response.notice.createdAt);
        setUpdatedAt(response.notice.updatedAt);
        setFiles(response.files);
      })
      .catch(() => {
        if (!isLatest()) return;
        setError("공지사항 상세를 불러오지 못했습니다.");
      })
      .finally(() => {
        if (isLatest()) setIsLoading(false);
      });
  }, [noticeId, setError, setIsLoading]);

  useEffect(() => {
    void fetchNotice();
    return () => {
      requestSequenceRef.current += 1;
    };
  }, [fetchNotice]);

  /** 이전 오류를 지우고 공지를 다시 조회합니다. */
  const load = async () => {
    setIsLoading(true);
    setError("");
    await fetchNotice();
  };

  const canSave = useMemo(
    () => title.trim().length > 0 && content.trim().length > 0,
    [content, title],
  );

  /**
   * 추가할 첨부파일을 검증하고, 첨부할 수 있는 파일만 상태와 파일 입력에 남깁니다.
   *
   * @param event 파일 입력 change 이벤트
   */
  const handleNewFilesChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { acceptedFiles, errorMessage } = validateUploadFiles(
      Array.from(event.target.files ?? []),
      DEFAULT_UPLOAD_RULE,
    );
    if (errorMessage) syncFileInput(event.target, acceptedFiles);
    setNewFiles(acceptedFiles);
    setFileError(errorMessage);
  };

  /** 공지 내용과 새로 선택한 첨부파일을 함께 저장합니다. 실패하면 선택한 파일을 유지합니다. */
  const handleUpdate = async () => {
    if (!canSave || isSaving) return;
    setIsSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await updateAdminNotice(
        noticeId,
        {
          title: title.trim(),
          content: content.trim(),
          category,
          part,
          pinned: isPinned,
        },
        newFiles,
      );
      setMessage(response.result || "공지사항을 수정했습니다.");
      setNewFiles([]);
      setFileError("");
      await load();
    } catch (updateError) {
      setError(getUploadErrorMessage(updateError, "공지사항 수정에 실패했습니다."));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (isSaving || !confirm("이 공지사항을 삭제(비활성화)할까요?")) return;
    setIsSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await deleteAdminNotice(noticeId);
      setMessage(result || "공지사항을 삭제했습니다.");
      await load();
    } catch {
      setError("공지사항 삭제에 실패했습니다.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleRestore = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await restoreAdminNotice(noticeId);
      setMessage(result || "공지사항을 복구했습니다.");
      await load();
    } catch {
      setError("공지사항 복구에 실패했습니다.");
    } finally {
      setIsSaving(false);
    }
  };

  /** 선택한 첨부파일만 공지에 추가합니다. 실패하면 다시 시도할 수 있도록 선택한 파일을 유지합니다. */
  const handleUploadFiles = async () => {
    if (isSaving || newFiles.length === 0) return;
    setIsSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await uploadAdminNoticeFiles(noticeId, newFiles);
      setMessage(result || "첨부파일을 업로드했습니다.");
      setNewFiles([]);
      setFileError("");
      await load();
    } catch (uploadError) {
      setError(getUploadErrorMessage(uploadError, "첨부파일 업로드에 실패했습니다."));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteFile = async (fileId: number) => {
    if (isSaving || !confirm(`첨부파일 #${fileId}를 삭제할까요?`)) return;
    setIsSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await deleteAdminNoticeFile(noticeId, fileId);
      setMessage(result || "첨부파일을 삭제했습니다.");
      await load();
    } catch {
      setError("첨부파일 삭제에 실패했습니다.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <StaffTasksShell
      title={`공지사항 상세 #${noticeId}`}
      description="공지 본문 수정, 첨부파일 관리, 삭제/복구 작업을 수행합니다."
      actions={
        <Link
          href="/admin/staff-tasks/notices"
          className="rounded-lg bg-[#485165] px-4 py-2 text-sm font-semibold"
        >
          목록
        </Link>
      }
    >
      {error && <p className="text-sm text-[#ff9ea8]">{error}</p>}
      {message && <p className="mb-3 text-sm text-[#8fd3ff]">{message}</p>}
      {isLoading && <p className="text-sm text-gray-4">불러오는 중...</p>}

      {!isLoading && (
        <div className="space-y-6">
          <section className="rounded-xl border border-[#43485a] bg-[#363c4a] p-4">
            <div className="grid gap-3 md:grid-cols-2">
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value as NoticeCategory)}
                className="h-11 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none"
              >
                <option value="NOTICE">NOTICE</option>
                <option value="SESSION_DATA">SESSION_DATA</option>
              </select>
              <select
                value={part}
                onChange={(event) => setPart(event.target.value as NoticePart)}
                className="h-11 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none"
              >
                <option value="FRONTEND">FRONTEND</option>
                <option value="BACKEND">BACKEND</option>
                <option value="AI_ML">AI_ML</option>
                <option value="PM_DESIGN">PM_DESIGN</option>
                <option value="ETC">ETC</option>
              </select>
            </div>
            <label className="mt-3 inline-flex items-center gap-2 text-sm text-gray-2">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(event) => setIsPinned(event.target.checked)}
                className="h-4 w-4 rounded border border-[#5d6478] bg-[#454c5d]"
              />
              상단 고정 공지
            </label>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="mt-3 h-11 w-full rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none"
            />
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              rows={8}
              className="mt-3 w-full rounded-md border border-[#5d6478] bg-[#454c5d] p-3 text-sm outline-none"
            />
            <div className="mt-3 text-xs text-gray-4">
              상태: {status} | 생성: {formatDateTime(createdAt)} | 수정: {formatDateTime(updatedAt)}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleUpdate}
                disabled={!canSave || isSaving}
                className="rounded-lg bg-main-1 px-4 py-2 text-sm font-semibold disabled:opacity-60"
              >
                {isSaving ? "처리 중..." : "공지 수정"}
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={isSaving}
                className="rounded-lg bg-[#a63f4a] px-4 py-2 text-sm font-semibold disabled:opacity-60"
              >
                삭제(비활성화)
              </button>
              {status === "INACTIVE" && (
                <button
                  type="button"
                  onClick={handleRestore}
                  disabled={isSaving}
                  className="rounded-lg bg-[#2f78d8] px-4 py-2 text-sm font-semibold disabled:opacity-60"
                >
                  공지 복구
                </button>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-[#43485a] bg-[#363c4a] p-4">
            <h2 className="text-lg font-semibold">첨부파일 관리</h2>
            <input
              type="file"
              multiple
              onChange={handleNewFilesChange}
              className="mt-3 block w-full text-sm text-gray-3 file:mr-3 file:rounded-md file:border-0 file:bg-main-1 file:px-3 file:py-2 file:text-white"
            />
            {fileError && (
              <p role="alert" className="mt-2 break-words text-sm text-[#ff9ea8]">
                {fileError}
              </p>
            )}
            <button
              type="button"
              onClick={handleUploadFiles}
              disabled={isSaving || newFiles.length === 0}
              className="mt-3 rounded-lg bg-[#58627d] px-4 py-2 text-sm font-semibold disabled:opacity-60"
            >
              파일 추가 업로드
            </button>

            {files.length === 0 && <p className="mt-3 text-sm text-gray-4">첨부파일이 없습니다.</p>}
            {files.length > 0 && (
              <ul className="mt-3 space-y-2 text-sm">
                {files.map((file) => (
                  <li
                    key={file.fileId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[#434b5e] px-3 py-2"
                  >
                    <a
                      href={normalizeAssetUrl(file.fileUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-main-1"
                    >
                      #{file.fileId} {file.originalFileName}
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleDeleteFile(file.fileId)}
                      disabled={isSaving}
                      className="rounded bg-[#a63f4a] px-2 py-1 text-xs font-semibold disabled:opacity-60"
                    >
                      삭제
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </StaffTasksShell>
  );
}

