"use client";

import Link from "next/link";
import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useKeyedState } from "../listState/useKeyedState";
import BabyLionsShell from "./BabyLionsShell";
import {
  DEFAULT_UPLOAD_RULE,
  getUploadErrorMessage,
  syncFileInput,
  validateUploadFiles,
} from "@/lib/uploadValidation";
import { createProject, getProjects } from "./api";
import {
  getProjectPeriodError,
  getProjectStatusLabel,
  getProjectTrackLabel,
} from "./projectForm";
import type { ProjectListItem, ProjectTrack } from "./types";
import {
  fileListToArray,
  formatDateTime,
  fromLocalDateTimeInputValue,
  PROJECT_TRACK_OPTIONS,
} from "./utils";

type ProjectFormState = {
  title: string;
  description: string;
  track: ProjectTrack;
  startDate: string;
  endDate: string;
};

/**
 * 과제 생성 폼의 초기 입력값입니다.
 * track은 API 명세에 맞춰 공통 과제를 COMMON으로 보냅니다.
 */
const EMPTY_FORM: ProjectFormState = {
  title: "",
  description: "",
  track: "COMMON",
  startDate: "",
  endDate: "",
};

/**
 * 관리자가 트랙별 과제를 조회하고 새 과제를 생성하는 화면입니다.
 */
export default function BabyLionsProjectsPage() {
  const [trackFilter, setTrackFilter] = useState<"ALL" | ProjectTrack>("ALL");
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  /** 과제 목록을 조회하는 중인지 여부입니다. 진입하거나 필터를 바꾸면 바로 조회하므로 조회 중으로 시작합니다. */
  const [isLoading, setIsLoading] = useKeyedState(trackFilter, () => true);
  /** 목록 조회나 과제 생성에 실패했을 때의 안내입니다. 필터를 바꾸면 지웁니다. */
  const [error, setError] = useKeyedState(trackFilter, () => "");
  /** 마지막 조회의 순번입니다. 조건이 바뀌거나 화면을 떠난 뒤 도착한 응답을 버리는 데 사용합니다. */
  const requestSequenceRef = useRef(0);

  const [form, setForm] = useState<ProjectFormState>(EMPTY_FORM);
  const [files, setFiles] = useState<File[]>([]);
  /** 비제어 입력인 파일 선택창의 표시값을 생성 성공 후 비우기 위한 참조입니다. */
  const fileInputRef = useRef<HTMLInputElement>(null);
  /** 첨부할 수 없어 제외한 파일의 안내입니다. 파일 입력 아래에 표시합니다. */
  const [fileError, setFileError] = useState("");
  /** 생성 요청 전에 발견한 입력 오류입니다. 목록 조회 오류와 구분해 생성 버튼 옆에 표시합니다. */
  const [formError, setFormError] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [createMessage, setCreateMessage] = useState("");

  /** 현재 필터로 과제 목록을 조회해 화면에 반영합니다. 조회 중 표시는 호출자가 먼저 켜야 합니다. */
  const fetchProjects = useCallback(() => {
    /** 이번 조회의 순번입니다. */
    const requestSequence = ++requestSequenceRef.current;
    /** 더 새로운 조회가 없고 화면이 유지되어 이 응답을 반영해도 되는지 확인합니다. */
    const isLatest = () => requestSequence === requestSequenceRef.current;

    return getProjects(trackFilter === "ALL" ? undefined : trackFilter)
      .then((response) => {
        if (!isLatest()) return;
        setProjects(response);
      })
      .catch(() => {
        if (!isLatest()) return;
        setError("과제 목록을 불러오지 못했습니다.");
        setProjects([]);
      })
      .finally(() => {
        if (isLatest()) setIsLoading(false);
      });
  }, [setError, setIsLoading, trackFilter]);

  /**
   * 현재 필터로 조회하는 함수입니다.
   * 생성 요청을 기다리는 동안 필터가 바뀌어도, 재조회가 요청 당시의 필터로 되돌아가지 않게 합니다.
   */
  const latestFetchRef = useRef(fetchProjects);

  useEffect(() => {
    latestFetchRef.current = fetchProjects;
    void fetchProjects();
    return () => {
      requestSequenceRef.current += 1;
    };
  }, [fetchProjects]);

  /** 이전 안내를 지우고, 호출 시점에 선택된 필터로 과제 목록을 다시 조회합니다. */
  const loadProjects = async () => {
    setIsLoading(true);
    setError("");
    await latestFetchRef.current();
  };

  const canCreate = useMemo(() => {
    return (
      form.title.trim().length > 0 &&
      form.description.trim().length > 0 &&
      form.startDate.length > 0 &&
      form.endDate.length > 0
    );
  }, [form]);

  /**
   * 선택한 첨부파일을 검증하고, 첨부할 수 있는 파일만 폼과 파일 입력에 남깁니다.
   *
   * @param event 파일 입력 change 이벤트
   */
  const handleFilesChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { acceptedFiles, errorMessage } = validateUploadFiles(
      fileListToArray(event.target.files),
      DEFAULT_UPLOAD_RULE,
    );
    if (errorMessage) syncFileInput(event.target, acceptedFiles);
    setFiles(acceptedFiles);
    setFileError(errorMessage);
  };

  /**
   * 새 과제를 생성합니다.
   * 기간이 올바르지 않으면 요청하지 않으며, 생성에 성공했을 때만 입력값과 선택 파일을 비웁니다.
   */
  const handleCreateProject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canCreate || isCreating) return;

    setCreateMessage("");
    setError("");

    /** 기간이 올바르지 않을 때 생성을 막고 표시할 안내 문구입니다. 올바르면 null입니다. */
    const periodError = getProjectPeriodError(form.startDate, form.endDate);
    setFormError(periodError ?? "");
    if (periodError) return;

    setIsCreating(true);

    const request = {
      title: form.title.trim(),
      description: form.description.trim(),
      track: form.track,
      startDate: fromLocalDateTimeInputValue(form.startDate),
      endDate: fromLocalDateTimeInputValue(form.endDate),
    };

    try {
      const message = await createProject(request, files);
      setCreateMessage(message || "과제를 생성했습니다.");
      setForm(EMPTY_FORM);
      setFiles([]);
      setFileError("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      await loadProjects();
    } catch (createError) {
      setError(getUploadErrorMessage(createError, "과제 생성에 실패했습니다."));
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <BabyLionsShell
      title="과제 관리"
      description="트랙별 과제를 조회하고 신규 과제를 생성합니다."
      actions={
        <button
          type="button"
          onClick={() => void loadProjects()}
          className="rounded-lg bg-[#485165] px-4 py-2 text-sm font-semibold"
        >
          새로고침
        </button>
      }
    >
      <div className="space-y-6">
        <form
          onSubmit={handleCreateProject}
          className="rounded-xl border border-[#43485a] bg-[#363c4a] p-4"
        >
          <h2 className="text-lg font-semibold">새 과제 생성</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <input
              value={form.title}
              onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
              placeholder="과제 제목"
              className="h-11 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none focus:border-main-1"
            />
            <select
              value={form.track}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, track: event.target.value as ProjectTrack }))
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
              value={form.startDate}
              onChange={(event) => {
                setForm((prev) => ({ ...prev, startDate: event.target.value }));
                setFormError("");
              }}
              className="h-11 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none focus:border-main-1"
            />
            <input
              type="datetime-local"
              value={form.endDate}
              onChange={(event) => {
                setForm((prev) => ({ ...prev, endDate: event.target.value }));
                setFormError("");
              }}
              className="h-11 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none focus:border-main-1"
            />
          </div>
          <textarea
            value={form.description}
            onChange={(event) =>
              setForm((prev) => ({ ...prev, description: event.target.value }))
            }
            rows={4}
            placeholder="과제 설명"
            className="mt-3 w-full rounded-md border border-[#5d6478] bg-[#454c5d] p-3 text-sm outline-none focus:border-main-1"
          />

          <label className="mt-3 block text-sm text-gray-3">첨부 파일</label>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={handleFilesChange}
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
              disabled={!canCreate || isCreating}
              className="rounded-lg bg-main-1 px-5 py-2 text-sm font-semibold disabled:opacity-60"
            >
              {isCreating ? "생성 중..." : "과제 생성"}
            </button>
            {formError && (
              <p role="alert" className="text-sm text-[#ff9ea8]">
                {formError}
              </p>
            )}
            {createMessage && <p className="text-sm text-[#8fd3ff]">{createMessage}</p>}
          </div>
        </form>

        <div className="rounded-xl border border-[#43485a] bg-[#363c4a] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">과제 목록</h2>
            <select
              value={trackFilter}
              onChange={(event) => setTrackFilter(event.target.value as "ALL" | ProjectTrack)}
              className="h-10 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none focus:border-main-1"
            >
              <option value="ALL">전체</option>
              {PROJECT_TRACK_OPTIONS.map((track) => (
                <option key={track} value={track}>
                  {getProjectTrackLabel(track)}
                </option>
              ))}
            </select>
          </div>

          {error && <p className="mt-3 text-sm text-[#ff9ea8]">{error}</p>}
          {isLoading && <p className="mt-3 text-sm text-gray-4">불러오는 중...</p>}

          {!isLoading && projects.length === 0 && !error && (
            <p className="mt-3 text-sm text-gray-4">생성된 과제가 없습니다.</p>
          )}

          {projects.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="text-gray-3">
                  <tr className="border-b border-[#4a5061]">
                    <th className="px-3 py-2">ID</th>
                    <th className="px-3 py-2">제목</th>
                    <th className="px-3 py-2">트랙</th>
                    <th className="px-3 py-2">기간</th>
                    <th className="px-3 py-2">상태</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map((project) => (
                    <tr
                      key={project.id}
                      className="border-b border-[#41485a] text-gray-2 transition hover:bg-[#3e4657]"
                    >
                      <td className="px-3 py-2">{project.id}</td>
                      <td className="px-3 py-2">
                        <Link
                          href={`/admin/baby-lions/projects/${project.id}`}
                          className="font-semibold hover:text-main-1"
                        >
                          {project.title}
                        </Link>
                        <p className="mt-1 line-clamp-2 text-xs text-gray-4">{project.description}</p>
                      </td>
                      <td className="px-3 py-2">{getProjectTrackLabel(project.track)}</td>
                      <td className="px-3 py-2 text-xs text-gray-3">
                        {formatDateTime(project.startDate)}
                        <br />
                        {formatDateTime(project.deadline)}
                      </td>
                      <td className="px-3 py-2">{getProjectStatusLabel(project.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </BabyLionsShell>
  );
}

