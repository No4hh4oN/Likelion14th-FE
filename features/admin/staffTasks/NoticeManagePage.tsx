"use client";

import Link from "next/link";
import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatKst } from "@/lib/dateTime";
import {
  DEFAULT_UPLOAD_RULE,
  getUploadErrorMessage,
  syncFileInput,
  validateUploadFiles,
} from "@/lib/uploadValidation";
import {
  createAdminNotice,
  getAdminNotices,
  uploadAdminNoticeFiles,
} from "../api";
import type { AdminNoticeListItem } from "../type";
import { useKeyedState } from "../listState/useKeyedState";
import StaffTasksShell from "./StaffTasksShell";

const PAGE_SIZE = 10;

type CategoryFilter = "ALL" | "NOTICE" | "SESSION_DATA";
type PartFilter = "ALL" | "FRONTEND" | "BACKEND" | "AI_ML" | "PM_DESIGN" | "ETC";

const CATEGORY_OPTIONS: CategoryFilter[] = ["ALL", "NOTICE", "SESSION_DATA"];
const PART_OPTIONS: PartFilter[] = ["ALL", "FRONTEND", "BACKEND", "AI_ML", "PM_DESIGN", "ETC"];

/**
 * 서버 일시를 공지 목록의 `YYYY. MM. DD. HH:mm` 형식으로 표시합니다.
 *
 * @param value 서버에서 받은 일시
 * @returns 한국 시간 기준 문구. 해석할 수 없으면 `-`
 */
function formatDateTime(value: string): string {
  return formatKst(value, "YYYY. MM. DD. HH:mm");
}

/**
 * 관리자가 공지와 세션자료를 첨부파일과 함께 작성하고, 조건별 목록을 조회하는 화면입니다.
 */
export default function NoticeManagePage() {
  /**
   * 생성 폼 파일 입력 DOM 참조다.
   */
  const createFileInputRef = useRef<HTMLInputElement | null>(null);
  const [page, setPage] = useState(0);
  const [category, setCategory] = useState<CategoryFilter>("ALL");
  const [part, setPart] = useState<PartFilter>("ALL");
  const [rows, setRows] = useState<AdminNoticeListItem[]>([]);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  /** 목록 조회 조건을 식별하는 값입니다. 바뀌면 조회 중 표시와 오류를 초기화합니다. */
  const listKey = `${page}/${category}/${part}`;
  /** 공지 목록을 조회하는 중인지 여부입니다. 진입하거나 조건을 바꾸면 바로 조회하므로 조회 중으로 시작합니다. */
  const [isLoading, setIsLoading] = useKeyedState(listKey, () => true);
  /** 목록 조회나 공지 작성에 실패했을 때의 안내입니다. 조회 조건을 바꾸면 지웁니다. */
  const [error, setError] = useKeyedState(listKey, () => "");
  const [message, setMessage] = useState("");

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [createCategory, setCreateCategory] = useState<"NOTICE" | "SESSION_DATA">("NOTICE");
  const [createPart, setCreatePart] = useState<"FRONTEND" | "BACKEND" | "AI_ML" | "PM_DESIGN" | "ETC">(
    "FRONTEND",
  );
  /**
   * 생성 시 함께 업로드할 첨부파일 목록이다.
   */
  const [createFiles, setCreateFiles] = useState<File[]>([]);
  /** 첨부할 수 없어 제외한 파일의 안내입니다. 파일 입력 아래에 표시합니다. */
  const [createFileError, setCreateFileError] = useState("");
  const [createPinned, setCreatePinned] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  /** 마지막 조회의 순번입니다. 조건이 바뀌거나 화면을 떠난 뒤 도착한 응답을 버리는 데 사용합니다. */
  const requestSequenceRef = useRef(0);

  /** 현재 조건으로 공지 목록을 조회해 화면에 반영합니다. 조회 중 표시는 호출자가 먼저 켜야 합니다. */
  const fetchNotices = useCallback(() => {
    /** 이번 조회의 순번입니다. */
    const requestSequence = ++requestSequenceRef.current;
    /** 더 새로운 조회가 없고 화면이 유지되어 이 응답을 반영해도 되는지 확인합니다. */
    const isLatest = () => requestSequence === requestSequenceRef.current;

    return getAdminNotices({
      page,
      size: PAGE_SIZE,
      category: category === "ALL" ? undefined : category,
      part: part === "ALL" ? undefined : part,
    })
      .then((response) => {
        if (!isLatest()) return;
        setRows(response.noticeList);
        setTotalPages(response.totalPages);
        setTotalElements(response.totalElements);
      })
      .catch(() => {
        if (!isLatest()) return;
        setRows([]);
        setTotalPages(0);
        setTotalElements(0);
        setError("공지사항 목록을 불러오지 못했습니다.");
      })
      .finally(() => {
        if (isLatest()) setIsLoading(false);
      });
  }, [category, page, part, setError, setIsLoading]);

  /**
   * 현재 페이지와 필터로 조회하는 함수입니다.
   * 생성 요청을 기다리는 동안 페이지와 필터가 바뀌어도, 재조회가 요청 당시의 페이지와 필터로 되돌아가지 않게 합니다.
   */
  const latestFetchRef = useRef(fetchNotices);

  useEffect(() => {
    latestFetchRef.current = fetchNotices;
    void fetchNotices();
    return () => {
      requestSequenceRef.current += 1;
    };
  }, [fetchNotices]);

  /** 이전 오류를 지우고, 호출 시점의 페이지와 필터로 공지 목록을 다시 조회합니다. */
  const load = async () => {
    setIsLoading(true);
    setError("");
    await latestFetchRef.current();
  };

  const canCreate = useMemo(
    () => title.trim().length > 0 && content.trim().length > 0,
    [content, title],
  );

  /**
   * 생성 폼에서 선택한 파일을 검증하고, 첨부할 수 있는 파일만 폼과 파일 입력에 남긴다.
   */
  const handleCreateFilesChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const { acceptedFiles, errorMessage } = validateUploadFiles(
      Array.from(event.target.files ?? []),
      DEFAULT_UPLOAD_RULE,
    );
    if (errorMessage) syncFileInput(event.target, acceptedFiles);
    setCreateFiles(acceptedFiles);
    setCreateFileError(errorMessage);
  }, []);

  /**
   * 선택한 첨부파일 하나를 생성 폼과 파일 입력에서 함께 제거한다.
   * 파일 입력에 남겨 두면 같은 파일을 다시 선택해도 change 이벤트가 발생하지 않는다.
   *
   * @param fileIndex 제거할 파일의 목록 순서
   */
  const handleRemoveCreateFile = (fileIndex: number) => {
    const remainingFiles = createFiles.filter((_, index) => index !== fileIndex);
    if (createFileInputRef.current) {
      syncFileInput(createFileInputRef.current, remainingFiles);
    }
    setCreateFiles(remainingFiles);
  };

  /**
   * 공지를 생성한 뒤 첨부파일을 업로드합니다.
   * 첨부만 실패하면 이미 생성된 공지를 다시 만들지 않도록 상세 페이지에서 업로드하라고 안내합니다.
   *
   * @param event 생성 폼 제출 이벤트
   */
  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canCreate || isCreating) return;

    setIsCreating(true);
    setError("");
    setMessage("");
    try {
      const response = await createAdminNotice({
        title: title.trim(),
        content: content.trim(),
        category: createCategory,
        part: createPart,
        pinned: createPinned,
      });

      let nextMessage = response.result || `공지 #${response.noticeId} 생성 완료`;

      if (createFiles.length > 0) {
        try {
          const uploadResult = await uploadAdminNoticeFiles(response.noticeId, createFiles);
          nextMessage = `${nextMessage} / ${uploadResult}`;
        } catch (uploadError) {
          const uploadErrorMessage = getUploadErrorMessage(
            uploadError,
            "첨부파일 업로드에 실패했습니다.",
          );
          nextMessage = `${nextMessage} / ${uploadErrorMessage} 상세 페이지에서 다시 업로드해 주세요.`;
        }
      }

      setMessage(nextMessage);
      setTitle("");
      setContent("");
      setCreatePinned(false);
      setCreateFiles([]);
      setCreateFileError("");
      if (createFileInputRef.current) {
        createFileInputRef.current.value = "";
      }
      await load();
    } catch {
      setError("공지사항 작성에 실패했습니다.");
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <StaffTasksShell
      title="공지사항 관리"
      description="공지/세션자료를 생성하고 필터 조건으로 목록을 조회합니다."
      actions={
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg bg-[#485165] px-4 py-2 text-sm font-semibold"
        >
          새로고침
        </button>
      }
    >
      <div className="space-y-6">
        <form onSubmit={handleCreate} className="rounded-xl border border-[#43485a] bg-[#363c4a] p-4">
          <h2 className="text-lg font-semibold">공지/세션자료 작성</h2>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <select
              value={createCategory}
              onChange={(event) => setCreateCategory(event.target.value as "NOTICE" | "SESSION_DATA")}
              className="h-11 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none"
            >
              <option value="NOTICE">NOTICE</option>
              <option value="SESSION_DATA">SESSION_DATA</option>
            </select>
            <select
              value={createPart}
              onChange={(event) =>
                setCreatePart(event.target.value as "FRONTEND" | "BACKEND" | "AI_ML" | "PM_DESIGN" | "ETC")
              }
              className="h-11 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none"
            >
              {PART_OPTIONS.filter((item) => item !== "ALL").map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
          <label className="mt-3 inline-flex items-center gap-2 text-sm text-gray-2">
            <input
              type="checkbox"
              checked={createPinned}
              onChange={(event) => setCreatePinned(event.target.checked)}
              className="h-4 w-4 rounded border border-[#5d6478] bg-[#454c5d]"
            />
            상단 고정 공지로 등록
          </label>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="제목"
            className="mt-3 h-11 w-full rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none"
          />
          <textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            rows={5}
            placeholder="내용"
            className="mt-3 w-full rounded-md border border-[#5d6478] bg-[#454c5d] p-3 text-sm outline-none"
          />
          <div className="mt-3 rounded-md border border-[#5d6478] bg-[#454c5d] p-3">
            <label className="block text-sm font-medium text-gray-2">첨부파일</label>
            <input
              ref={createFileInputRef}
              type="file"
              multiple
              onChange={handleCreateFilesChange}
              className="mt-2 block w-full text-sm text-gray-3 file:mr-3 file:rounded-md file:border-0 file:bg-main-1 file:px-3 file:py-2 file:text-white"
            />
            {createFileError && (
              <p role="alert" className="mt-2 break-words text-sm text-[#ff9ea8]">
                {createFileError}
              </p>
            )}
            {createFiles.length > 0 ? (
              <ul className="mt-3 space-y-2 text-sm text-gray-2">
                {createFiles.map((file, index) => (
                  <li
                    key={`${file.name}-${file.size}-${index}`}
                    className="flex items-center justify-between gap-3 rounded-md bg-[#3f4656] px-3 py-2"
                  >
                    <span className="truncate">{file.name}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCreateFile(index)}
                      className="shrink-0 rounded-md bg-[#586176] px-2 py-1 text-xs font-semibold text-white hover:bg-[#6a748c]"
                    >
                      제거
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-gray-4">선택한 첨부파일이 없습니다.</p>
            )}
          </div>
          <button
            type="submit"
            disabled={!canCreate || isCreating}
            className="mt-4 rounded-lg bg-main-1 px-5 py-2 text-sm font-semibold disabled:opacity-60"
          >
            {isCreating ? "작성 중..." : "게시글 작성"}
          </button>
        </form>

        <section className="rounded-xl border border-[#43485a] bg-[#363c4a] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">공지사항 목록</h2>
            <div className="flex gap-2">
              <select
                value={category}
                onChange={(event) => {
                  setPage(0);
                  setCategory(event.target.value as CategoryFilter);
                }}
                className="h-10 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none"
              >
                {CATEGORY_OPTIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>

              <select
                value={part}
                onChange={(event) => {
                  setPage(0);
                  setPart(event.target.value as PartFilter);
                }}
                className="h-10 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none"
              >
                {PART_OPTIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && <p className="mt-3 text-sm text-[#ff9ea8]">{error}</p>}
          {message && <p className="mt-3 text-sm text-[#8fd3ff]">{message}</p>}
          {isLoading && <p className="mt-3 text-sm text-gray-4">불러오는 중...</p>}
          {!isLoading && !error && rows.length === 0 && (
            <p className="mt-3 text-sm text-gray-4">등록된 공지사항이 없습니다.</p>
          )}

          {rows.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="text-gray-3">
                  <tr className="border-b border-[#4a5061]">
                    <th className="px-3 py-2">ID</th>
                    <th className="px-3 py-2">제목</th>
                    <th className="px-3 py-2">카테고리</th>
                    <th className="px-3 py-2">파트</th>
                    <th className="px-3 py-2">고정</th>
                    <th className="px-3 py-2">첨부</th>
                    <th className="px-3 py-2">작성일</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((item) => (
                    <tr key={item.noticeId} className="border-b border-[#41485a] text-gray-2">
                      <td className="px-3 py-2">{item.noticeId}</td>
                      <td className="px-3 py-2">
                        <Link
                          href={`/admin/staff-tasks/notices/${item.noticeId}`}
                          className="font-semibold hover:text-main-1"
                        >
                          {item.title}
                        </Link>
                      </td>
                      <td className="px-3 py-2">{item.category}</td>
                      <td className="px-3 py-2">{item.part}</td>
                      <td className="px-3 py-2">{item.pinned ? "Y" : "-"}</td>
                      <td className="px-3 py-2">{item.fileCount}</td>
                      <td className="px-3 py-2 text-xs text-gray-3">{formatDateTime(item.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-4 flex items-center justify-between">
            <p className="text-xs text-gray-4">총 {totalElements.toLocaleString("ko-KR")}건</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPage((prev) => Math.max(0, prev - 1))}
                disabled={page <= 0}
                className="rounded-md bg-[#4c5468] px-3 py-1.5 text-xs disabled:opacity-50"
              >
                이전
              </button>
              <span className="self-center text-xs text-gray-3">
                {page + 1} / {Math.max(1, totalPages)}
              </span>
              <button
                type="button"
                onClick={() => setPage((prev) => Math.min(Math.max(totalPages - 1, 0), prev + 1))}
                disabled={totalPages === 0 || page >= totalPages - 1}
                className="rounded-md bg-[#4c5468] px-3 py-1.5 text-xs disabled:opacity-50"
              >
                다음
              </button>
            </div>
          </div>
        </section>
      </div>
    </StaffTasksShell>
  );
}

