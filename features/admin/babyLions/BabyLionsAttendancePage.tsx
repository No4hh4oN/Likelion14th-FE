"use client";

import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { getKstTodayIsoDate } from "@/lib/dateTime";
import BabyLionsShell from "./BabyLionsShell";
import { getAttendance, saveAttendance } from "./api";
import type {
  AttendanceItem,
  AttendanceSaveRequest,
  AttendanceStatus,
  Track,
} from "./types";
import { selectedDateCheckedAtString, TRACK_OPTIONS } from "./utils";

const ATTENDANCE_STATUS_OPTIONS: AttendanceStatus[] = [
  "PRESENT",
  "LATE",
  "ABSENT",
  "EXCUSED",
];

const ATTENDANCE_STATUS_LABEL: Record<AttendanceStatus, string> = {
  PRESENT: "출석",
  LATE: "지각",
  ABSENT: "결석",
  EXCUSED: "공결",
};

const ATTENDANCE_STATUS_SET = new Set<AttendanceStatus>(
  ATTENDANCE_STATUS_OPTIONS,
);

function hasSelectedAttendanceStatus(
  status: AttendanceItem["status"],
): status is AttendanceStatus {
  return (
    typeof status === "string" &&
    ATTENDANCE_STATUS_SET.has(status as AttendanceStatus)
  );
}

/** 서버가 실패 사유를 주지 않은 명단 조회 오류의 안내입니다. */
const ATTENDANCE_LOAD_ERROR =
  "출석 명단을 불러오지 못했습니다. 다시 시도해 주세요.";

/** 저장하지 않은 출석 변경사항이 사라지기 전에 표시하는 확인 문구입니다. */
const UNSAVED_CHANGES_CONFIRM =
  "저장하지 않은 출석 변경사항이 있습니다. 이동하면 변경 내용이 사라집니다. 계속하시겠습니까?";

/**
 * 출석 명단 한 번의 조회 조건입니다.
 * 같은 날짜·트랙이라도 다시 조회하면 새 객체를 만들며, 객체 참조로 어느 조회의 결과인지 구분합니다.
 */
type AttendanceCondition = {
  date: string;
  track: Track;
};

/**
 * 조회가 끝난 명단입니다. 어떤 조건의 결과인지 함께 보관해 다른 날짜로 저장되지 않게 합니다.
 * savedRows는 서버에 저장된 상태이며, rows와 비교해 미저장 변경사항을 판단합니다.
 */
type AttendanceRoster =
  | {
      condition: AttendanceCondition;
      status: "ready";
      rows: AttendanceItem[];
      savedRows: AttendanceItem[];
    }
  | {
      condition: AttendanceCondition;
      status: "failed";
      errorMessage: string;
    };

/** 저장 시도의 결과 안내입니다. 저장을 시도한 조건의 화면에서만 표시합니다. */
type AttendanceSaveFeedback = {
  condition: AttendanceCondition;
  type: "success" | "error";
  text: string;
};

/**
 * 명단 조회 실패 안내를 서버 메시지 우선으로 결정합니다.
 *
 * @param error 명단 조회 중 발생한 예외
 * @returns 서버가 보낸 메시지, 없으면 기본 안내
 */
function getAttendanceLoadErrorMessage(error: unknown): string {
  if (isAxiosError<{ message?: unknown } | null>(error)) {
    const message = error.response?.data?.message;
    if (typeof message === "string" && message.trim().length > 0) {
      return message.trim();
    }
  }

  return ATTENDANCE_LOAD_ERROR;
}

/**
 * 날짜·트랙별 출석 명단을 조회하고 출석 상태를 저장하는 관리자 화면입니다.
 * 현재 선택한 조건으로 조회에 성공한 명단만 표시하고 저장합니다.
 */
export default function BabyLionsAttendancePage() {
  /** 현재 선택한 조회 조건입니다. 새 객체로 바꾸면 명단을 다시 조회합니다. */
  const [condition, setCondition] = useState<AttendanceCondition>(() => ({
    date: getKstTodayIsoDate(),
    track: "FRONTEND",
  }));
  /** 마지막으로 조회가 끝난 명단입니다. 이전 조건의 결과일 수 있어 currentRoster로만 사용합니다. */
  const [roster, setRoster] = useState<AttendanceRoster | null>(null);
  /** 저장 요청이 진행 중인지 나타냅니다. 결과를 확인할 때까지 조건 전환도 막습니다. */
  const [isSaving, setIsSaving] = useState(false);
  /** 마지막 저장 시도의 결과 안내입니다. */
  const [saveFeedback, setSaveFeedback] =
    useState<AttendanceSaveFeedback | null>(null);

  /** 현재 조건의 조회 결과입니다. 조회가 끝나지 않았으면 null입니다. */
  const currentRoster = roster?.condition === condition ? roster : null;
  /** 표시하고 저장할 수 있는 명단입니다. 조회 중이거나 실패했으면 null입니다. */
  const readyRoster = currentRoster?.status === "ready" ? currentRoster : null;
  /** 현재 조건의 명단을 기다리는 중인지 나타냅니다. 날짜가 비어 있으면 조회하지 않습니다. */
  const isLoading = condition.date !== "" && currentRoster === null;
  /** 현재 조건에서 시도한 저장의 결과 안내입니다. */
  const currentFeedback =
    saveFeedback?.condition === condition ? saveFeedback : null;
  /** 서버에 저장된 상태와 다른 출석 선택이 있는지 나타냅니다. */
  const hasUnsavedChanges =
    readyRoster !== null &&
    readyRoster.rows.some(
      (item, index) => item.status !== readyRoster.savedRows[index].status,
    );

  useEffect(() => {
    if (!condition.date) return;

    /** 조건 전환, 재조회, 언마운트 시 이 조회를 취소하고 늦은 결과를 버리는 데 사용합니다. */
    const controller = new AbortController();

    getAttendance(
      { date: condition.date, track: condition.track },
      controller.signal,
    )
      .then((rows) => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(rows)) throw new Error("INVALID_ATTENDANCE_RESPONSE");

        setRoster({ condition, status: "ready", rows, savedRows: rows });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        setRoster({
          condition,
          status: "failed",
          errorMessage: getAttendanceLoadErrorMessage(error),
        });
      });

    return () => controller.abort();
  }, [condition]);

  /**
   * 날짜·트랙을 바꾸거나 같은 조건으로 명단을 다시 조회합니다.
   * 미저장 변경사항이 있으면 확인을 받고, 취소하면 현재 조건과 수정 내용을 유지합니다.
   * 저장 결과를 놓치지 않도록 저장 중에는 동작하지 않습니다.
   *
   * @param changes 바꿀 조건. 생략하면 현재 조건으로 다시 조회
   */
  const requestRoster = (changes: Partial<AttendanceCondition> = {}) => {
    if (isSaving) return;
    if (hasUnsavedChanges && !window.confirm(UNSAVED_CHANGES_CONFIRM)) return;

    setCondition({ ...condition, ...changes });
  };

  /**
   * 현재 명단에서 한 명의 출석 상태를 바꿉니다. 저장 전까지 서버에는 반영되지 않습니다.
   *
   * @param userId 상태를 바꿀 아기사자의 사용자 ID
   * @param status 새로 선택한 출석 상태
   */
  const handleChangeStatus = (userId: number, status: AttendanceStatus) => {
    setRoster((prev) =>
      prev?.status === "ready" && prev.condition === condition
        ? {
            ...prev,
            rows: prev.rows.map((item) =>
              item.userId === userId ? { ...item, status } : item,
            ),
          }
        : prev,
    );
  };

  /**
   * 현재 명단에서 선택한 출석 상태를 명단을 조회한 날짜로 저장합니다.
   * 조회 중이거나 조회에 실패한 상태에서는 저장하지 않습니다.
   */
  const handleSave = async () => {
    if (isSaving || !readyRoster) return;

    /** 저장 요청에 담은 명단입니다. 저장 중에 추가로 바꾼 상태는 미저장으로 남깁니다. */
    const { condition: savedCondition, rows: savedRows } = readyRoster;
    /** 저장 대상입니다. 출석 상태를 선택한 인원만 포함하고, 선택하지 않은 인원은 제외합니다. */
    const users = savedRows.flatMap((item) =>
      hasSelectedAttendanceStatus(item.status)
        ? [{ loginId: item.loginId, status: item.status }]
        : [],
    );

    if (users.length === 0) {
      setSaveFeedback({
        condition: savedCondition,
        type: "error",
        text: "저장할 출석 상태를 먼저 선택해 주세요.",
      });
      return;
    }

    /** 저장 요청 본문입니다. attendanceDate와 checkedAt의 날짜는 모두 조회가 끝난 명단의 날짜를 따릅니다. */
    const payload: AttendanceSaveRequest = {
      checkedAt: selectedDateCheckedAtString(savedCondition.date),
      attendanceDate: savedCondition.date,
      users,
    };

    setIsSaving(true);
    setSaveFeedback(null);
    try {
      const responseMessage = await saveAttendance(payload);
      setRoster((prev) =>
        prev?.status === "ready" && prev.condition === savedCondition
          ? { ...prev, savedRows }
          : prev,
      );
      setSaveFeedback({
        condition: savedCondition,
        type: "success",
        text: responseMessage || "출석 상태를 저장했습니다.",
      });
    } catch {
      setSaveFeedback({
        condition: savedCondition,
        type: "error",
        text: "출석 저장에 실패했습니다.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <BabyLionsShell
      title="출석 관리"
      description="날짜/트랙별 출석부 조회 후 상태를 저장합니다."
      actions={
        <button
          type="button"
          onClick={() => requestRoster()}
          disabled={isSaving}
          className="rounded-lg bg-[#485165] px-4 py-2 text-sm font-semibold disabled:opacity-60"
        >
          조회
        </button>
      }
    >
      <div className="space-y-6">
        <section className="rounded-xl border border-[#43485a] bg-[#363c4a] p-4">
          <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
            <input
              type="date"
              value={condition.date}
              onChange={(event) => requestRoster({ date: event.target.value })}
              disabled={isSaving}
              className="h-11 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none focus:border-main-1 disabled:opacity-60"
            />
            <select
              value={condition.track}
              onChange={(event) =>
                requestRoster({ track: event.target.value as Track })
              }
              disabled={isSaving}
              className="h-11 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none focus:border-main-1 disabled:opacity-60"
            >
              {TRACK_OPTIONS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => requestRoster()}
              disabled={isSaving}
              className="h-11 rounded-lg bg-main-1 px-4 text-sm cursor-pointer font-semibold disabled:opacity-60"
            >
              출석 조회
            </button>
          </div>

          {currentRoster?.status === "failed" && (
            <div
              role="alert"
              className="mt-3 flex flex-wrap items-center gap-3 text-sm text-[#ff9ea8]"
            >
              <p>{currentRoster.errorMessage}</p>
              <button
                type="button"
                onClick={() => requestRoster()}
                className="rounded-md bg-[#565f70] px-3 py-1.5 text-xs font-semibold text-white"
              >
                다시 시도
              </button>
            </div>
          )}
          {currentFeedback && (
            <p
              className={`mt-3 text-sm ${
                currentFeedback.type === "error"
                  ? "text-[#ff9ea8]"
                  : "text-[#8fd3ff]"
              }`}
            >
              {currentFeedback.text}
            </p>
          )}
        </section>

        <section className="rounded-xl border border-[#43485a] bg-[#363c4a] p-4">
          <h2 className="text-lg font-semibold">출석부</h2>
          {isLoading && (
            <p className="mt-3 text-sm text-gray-4">불러오는 중...</p>
          )}

          {readyRoster?.rows.length === 0 && (
            <p className="mt-3 text-sm text-gray-4">
              아기사자로 등록된 학생이 없습니다.
            </p>
          )}

          {readyRoster !== null && readyRoster.rows.length > 0 && (
            <div className="mt-3 space-y-3">
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="text-gray-3">
                    <tr className="border-b border-[#4a5061]">
                      <th className="px-3 py-2">학번</th>
                      <th className="px-3 py-2">이름</th>
                      <th className="px-3 py-2 text-center">출석</th>
                      <th className="px-3 py-2 text-center">지각</th>
                      <th className="px-3 py-2 text-center">결석</th>
                      <th className="px-3 py-2 text-center">공결</th>
                    </tr>
                  </thead>
                  <tbody>
                    {readyRoster.rows.map((item) => (
                      <tr
                        key={item.userId}
                        className="border-b border-[#41485a] text-gray-2"
                      >
                        <td className="px-3 py-2">{item.studentNo}</td>
                        <td className="px-3 py-2">{item.name}</td>
                        {ATTENDANCE_STATUS_OPTIONS.map((status) => {
                          const active = item.status === status;
                          const activeClassByStatus: Record<
                            AttendanceStatus,
                            string
                          > = {
                            PRESENT: "border-[#18a35a] bg-[#18a35a] text-white",
                            LATE: "border-[#d39c1a] bg-[#d39c1a] text-white",
                            ABSENT: "border-[#c74a53] bg-[#c74a53] text-white",
                            EXCUSED: "border-[#2f78d8] bg-[#2f78d8] text-white",
                          };
                          return (
                            <td key={status} className="px-3 py-2 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  handleChangeStatus(item.userId, status)
                                }
                                aria-pressed={active}
                                title={ATTENDANCE_STATUS_LABEL[status]}
                                className={`h-8 min-w-14 rounded-md border px-2 text-xs font-semibold transition ${
                                  active
                                    ? activeClassByStatus[status]
                                    : "border-[#5d6478] bg-[#454c5d] text-gray-3 hover:border-main-1"
                                }`}
                              >
                                {ATTENDANCE_STATUS_LABEL[status]}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-gray-4">
                상태를 선택한 인원만 저장되며, 선택하지 않은 인원은 요청에
                포함되지 않습니다.
              </p>
            </div>
          )}
        </section>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || !readyRoster || readyRoster.rows.length === 0}
            className="rounded-lg bg-main-1 px-5 py-2 text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {isSaving ? "저장 중..." : "출석 저장"}
          </button>
        </div>
      </div>
    </BabyLionsShell>
  );
}
