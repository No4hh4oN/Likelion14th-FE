"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  createAdminCalendarEvent,
  deleteAdminCalendarEvent,
  getAdminCalendarEventDetail,
  getAdminCalendarEvents,
  updateAdminCalendarEvent,
} from "../api";
import type {
  AdminCalendarEventDetailResponse,
  AdminCalendarEventSummary,
  AdminCalendarTrack,
  AdminCalendarTrackFilter,
} from "../type";
import {
  formatDateTimeInputValue,
  formatDateTimeLabel,
  formatDateTimeRangeLabel,
  formatYearMonthLabel,
  getDaysInMonth,
  moveDisplayMonth,
  toApiDateTimeValue,
  toDateKey,
  toKstDateParts,
  type DisplayMonth,
} from "@/features/public/mypage/calendarUtils";

/** 트랙 필터 드롭다운에 표시할 선택지입니다. */
const TRACK_FILTER_OPTIONS: {
  value: AdminCalendarTrackFilter;
  label: string;
}[] = [
  { value: "ALL", label: "전체" },
  { value: "FRONTEND", label: "FRONTEND" },
  { value: "BACKEND", label: "BACKEND" },
  { value: "AI_ML", label: "AI_ML" },
  { value: "PM_DESIGN", label: "PM_DESIGN" },
  { value: "COMMON", label: "COMMON" },
];

/** 일정 생성·수정 폼에서 사용할 트랙 선택지입니다. */
const FORM_TRACK_OPTIONS: { value: AdminCalendarTrack; label: string }[] = [
  { value: "FRONTEND", label: "FRONTEND" },
  { value: "BACKEND", label: "BACKEND" },
  { value: "AI_ML", label: "AI_ML" },
  { value: "PM_DESIGN", label: "PM_DESIGN" },
  { value: "COMMON", label: "COMMON" },
];

/** 일정 생성·수정 폼의 입력값입니다. 시각은 `datetime-local` 입력 형식의 한국 시간입니다. */
type CalendarFormState = {
  title: string;
  content: string;
  track: AdminCalendarTrack;
  startAt: string;
  endAt: string;
};

/** 수정 중인 일정과 그 입력값입니다. */
type CalendarEditState = {
  eventId: number;
  form: CalendarFormState;
};

/** 일정 목록의 조회 조건입니다. 새 객체로 바꿀 때마다 목록을 다시 조회합니다. */
type CalendarListCondition = {
  displayMonth: DisplayMonth;
  trackFilter: AdminCalendarTrackFilter;
};

/** 끝난 목록 조회의 결과입니다. 다른 월·트랙의 결과를 표시하지 않도록 조회한 조건을 함께 보관합니다. */
type CalendarListResult = {
  condition: CalendarListCondition;
  /** 조회에 실패했으면 null입니다. */
  rows: AdminCalendarEventSummary[] | null;
};

/**
 * 트랙 enum 값을 화면용 라벨로 바꿉니다.
 */
function getTrackLabel(track: AdminCalendarTrackFilter | string): string {
  if (track === "ALL") {
    return "전체 일정";
  }

  if (track === "COMMON") {
    return "공통 일정";
  }

  return track;
}

/**
 * 트랙 뱃지 스타일을 반환합니다.
 */
function getTrackBadgeClassName(track: AdminCalendarTrack | string): string {
  switch (track) {
    case "FRONTEND":
      return "border-[#6DA7FF]/40 bg-[#6DA7FF]/15 text-[#8BB9FF]";
    case "BACKEND":
      return "border-[#82D29B]/40 bg-[#82D29B]/15 text-[#99E0B0]";
    case "AI_ML":
      return "border-[#E2A869]/40 bg-[#E2A869]/15 text-[#F2BC82]";
    case "PM_DESIGN":
      return "border-[#E88AAF]/40 bg-[#E88AAF]/15 text-[#F3A6C2]";
    case "COMMON":
      return "border-white/20 bg-white/10 text-white/80";
    default:
      return "border-white/20 bg-white/10 text-white/80";
  }
}

/**
 * 현재 표시 중인 월을 기준으로 일정 조회 범위를 계산합니다.
 */
function buildMonthQuery(displayMonth: DisplayMonth): {
  from: string;
  to: string;
} {
  const dateKey = toDateKey({
    year: displayMonth.year,
    month: displayMonth.month,
    day: 1,
  });
  const lastDay = getDaysInMonth(displayMonth.year, displayMonth.month);

  return {
    from: `${dateKey}T00:00:00`,
    to: `${displayMonth.year}-${String(displayMonth.month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}T23:59:59`,
  };
}

/**
 * 일정 생성 폼의 기본값을 만듭니다.
 *
 * @param track 기본으로 선택할 트랙
 * @param todayDateKey 한국 시간 기준 오늘 날짜(`YYYY-MM-DD`)
 * @returns 오늘 18시부터 20시까지로 채운 입력값
 */
function buildDefaultFormState(
  track: AdminCalendarTrack,
  todayDateKey: string,
): CalendarFormState {
  return {
    title: "",
    content: "",
    track,
    startAt: `${todayDateKey}T18:00`,
    endAt: `${todayDateKey}T20:00`,
  };
}

/** 일정 일시에서 연·월·일·시·분·초를 읽기 위한 패턴입니다. 초와 오프셋은 생략할 수 있고, 오프셋은 시 00-23, 분 00-59만 허용합니다. */
const EVENT_DATE_TIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/;

/**
 * 일정 일시가 4자리 연도(`0001`-`9999`)의 실제 달력 날짜와 시각인지 확인합니다.
 * `Date.UTC`는 0-99년을 1900년대로 보정하므로, 연도를 그대로 해석하는 `setUTCFullYear`로 날짜를 만들어 원문과 비교합니다.
 *
 * @param value 상세 응답이나 요청에 담을 일시 문자열
 * @returns 실제로 존재하는 일시면 true
 */
function isValidEventDateTime(value: string): boolean {
  const match = EVENT_DATE_TIME_PATTERN.exec(value);
  if (!match) {
    return false;
  }

  const [year, month, day, hour, minute, second] = match
    .slice(1)
    .map((part) => Number(part ?? 0));
  /** 원문 연·월·일을 되돌려 비교할 기준 날짜입니다. 없는 날짜면 보정되어 원문과 달라집니다. */
  const calendarDate = new Date(0);
  calendarDate.setUTCFullYear(year, month - 1, day);

  return (
    year >= 1 &&
    calendarDate.getUTCFullYear() === year &&
    calendarDate.getUTCMonth() === month - 1 &&
    calendarDate.getUTCDate() === day &&
    hour <= 23 &&
    minute <= 59 &&
    second <= 59
  );
}

/**
 * 일정 상세를 수정 폼의 입력값으로 변환합니다.
 *
 * @param detail 상세 조회 응답
 * @returns 수정 폼 입력값
 * @throws 트랙이 폼의 선택지에 없거나 시각이 실제로 존재하지 않는 경우. 서버의 값과 다른 내용이 저장되는 것을 막습니다.
 */
function toEditFormState(
  detail: AdminCalendarEventDetailResponse,
): CalendarFormState {
  const trackOption = FORM_TRACK_OPTIONS.find(
    (option) => option.value === detail.track,
  );

  if (
    !trackOption ||
    !isValidEventDateTime(detail.startAt) ||
    !isValidEventDateTime(detail.endAt)
  ) {
    throw new Error("INVALID_CALENDAR_EVENT_DETAIL");
  }

  return {
    title: detail.title,
    content: detail.content,
    track: trackOption.value,
    startAt: formatDateTimeInputValue(detail.startAt),
    endAt: formatDateTimeInputValue(detail.endAt),
  };
}

/**
 * 저장할 수 있는 일정 기간인지 확인합니다.
 * 두 시각이 모두 4자리 연도의 실제 일시일 때만 자릿수가 같아 문자열로 앞뒤를 비교할 수 있습니다.
 *
 * @param startAt API 형식(`YYYY-MM-DDTHH:mm:ss`)의 시작 시각
 * @param endAt API 형식의 종료 시각
 * @returns 두 시각이 달력에 존재하고 종료가 시작보다 빠르지 않으면 true
 */
function isValidEventPeriod(startAt: string, endAt: string): boolean {
  return (
    isValidEventDateTime(startAt) &&
    isValidEventDateTime(endAt) &&
    startAt <= endAt
  );
}

/**
 * 운영진이 캘린더 일정을 조회·생성·수정·삭제하는 영역입니다.
 */
export default function CalendarManageSection() {
  const todayParts = useMemo(() => toKstDateParts(new Date()), []);
  const todayDateKey = useMemo(() => toDateKey(todayParts), [todayParts]);

  /** 현재 선택한 월·트랙 조회 조건입니다. 바뀔 때마다 이전 조회를 취소하고 목록을 다시 조회합니다. */
  const [condition, setCondition] = useState<CalendarListCondition>({
    displayMonth: { year: todayParts.year, month: todayParts.month },
    trackFilter: "ALL",
  });
  /** 마지막으로 끝난 목록 조회의 결과입니다. 아직 끝난 조회가 없으면 null입니다. */
  const [listResult, setListResult] = useState<CalendarListResult | null>(null);
  /** 새 일정 입력값입니다. 수정 중에도 유지되어 수정을 마치거나 취소하면 다시 표시됩니다. */
  const [createForm, setCreateForm] = useState<CalendarFormState>(() =>
    buildDefaultFormState("COMMON", todayDateKey),
  );
  /** 수정 중인 일정입니다. null이면 생성 모드입니다. */
  const [editing, setEditing] = useState<CalendarEditState | null>(null);
  /** 수정할 일정의 상세를 불러오는 중인지 나타냅니다. */
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  /** 생성·수정·삭제 요청을 처리하는 중인지 나타냅니다. */
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  /** 마지막으로 시작한 상세 조회입니다. 취소된 조회의 결과는 폼에 반영하지 않습니다. */
  const detailControllerRef = useRef<AbortController | null>(null);
  /** 수정 모드로 바뀔 때 초점을 옮길 제목 입력란입니다. */
  const titleInputRef = useRef<HTMLInputElement>(null);

  const { displayMonth, trackFilter } = condition;
  /** 현재 조건의 조회가 아직 끝나지 않았는지 나타냅니다. 같은 월·트랙을 새로고침하는 동안에도 true입니다. */
  const isLoading = listResult?.condition !== condition;
  /** 현재 월·트랙의 조회 결과입니다. 같은 조건을 새로고침하는 동안에는 이전 목록을 유지합니다. */
  const visibleResult =
    listResult?.condition.displayMonth === displayMonth &&
    listResult.condition.trackFilter === trackFilter
      ? listResult
      : null;
  /** 화면에 표시할 일정 목록입니다. 조회 전이거나 실패했으면 빈 목록입니다. */
  const rows = visibleResult?.rows ?? [];
  /** 이미 삭제되거나 바뀐 일정을 다시 처리하지 않도록, 저장 중이거나 목록을 새로고침하는 동안 행 버튼을 막습니다. */
  const isRowActionDisabled = isSubmitting || isLoading;

  /** 수정 중인 일정 Id입니다. 생성 모드면 null입니다. */
  const editingEventId = editing?.eventId ?? null;
  /** 화면에 표시하고 제출할 입력값입니다. */
  const formState = editing?.form ?? createForm;
  const canSubmit =
    formState.title.trim().length > 0 &&
    formState.content.trim().length > 0 &&
    formState.startAt.trim().length > 0 &&
    formState.endAt.trim().length > 0;

  useEffect(() => {
    /** 조건 전환, 새로고침, 언마운트 시 이 조회를 취소하고 늦은 결과를 버리는 데 사용합니다. */
    const controller = new AbortController();
    const { from, to } = buildMonthQuery(condition.displayMonth);

    getAdminCalendarEvents(
      {
        from,
        to,
        track:
          condition.trackFilter === "ALL" ? undefined : condition.trackFilter,
      },
      controller.signal,
    )
      .then((response) => {
        if (controller.signal.aborted) return;

        setListResult({
          condition,
          rows: [...response.events].sort(
            (a, b) => Date.parse(a.startAt) - Date.parse(b.startAt),
          ),
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;

        setListResult({ condition, rows: null });
      });

    return () => controller.abort();
  }, [condition]);

  useEffect(() => {
    return () => detailControllerRef.current?.abort();
  }, []);

  useEffect(() => {
    // 좁은 화면에서는 폼이 목록 위에 있으므로 수정 모드로 바뀐 폼이 보이도록 초점을 옮깁니다.
    if (editingEventId !== null) {
      titleInputRef.current?.focus();
    }
  }, [editingEventId]);

  /**
   * 현재 월·트랙의 일정 목록을 다시 조회합니다.
   */
  const refreshList = () => {
    setCondition((prev) => ({ ...prev }));
  };

  /**
   * 월이나 트랙을 바꿔 목록을 다시 조회합니다.
   * 이전 목록에서 시작한 상세 조회는 취소하고, 이미 수정 중인 입력값은 유지합니다.
   *
   * @param getChanges 현재 조건에서 바꿀 값을 계산하는 함수
   */
  const changeCondition = (
    getChanges: (prev: CalendarListCondition) => Partial<CalendarListCondition>,
  ) => {
    detailControllerRef.current?.abort();
    setIsDetailLoading(false);
    setErrorMessage("");
    setCondition((prev) => ({ ...prev, ...getChanges(prev) }));
  };

  /**
   * 현재 모드의 폼 입력값 일부를 바꿉니다.
   *
   * @param changes 바꿀 입력값
   */
  const updateForm = (changes: Partial<CalendarFormState>) => {
    if (editing) {
      setEditing({ ...editing, form: { ...editing.form, ...changes } });
      return;
    }

    setCreateForm((prev) => ({ ...prev, ...changes }));
  };

  /**
   * 일정의 최신 상세를 불러와 수정 모드로 전환합니다.
   * 조회에 실패하면 현재 폼의 모드와 입력값을 그대로 둡니다.
   *
   * @param eventId 수정할 일정 Id
   */
  const handleStartEdit = async (eventId: number) => {
    if (isSubmitting) {
      return;
    }

    detailControllerRef.current?.abort();
    const controller = new AbortController();
    detailControllerRef.current = controller;

    setIsDetailLoading(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const detail = await getAdminCalendarEventDetail(
        eventId,
        controller.signal,
      );

      if (controller.signal.aborted) {
        return;
      }

      setEditing({ eventId, form: toEditFormState(detail) });
    } catch {
      if (controller.signal.aborted) {
        return;
      }

      setErrorMessage(
        "일정 상세 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
      );
    }

    setIsDetailLoading(false);
  };

  /**
   * 수정한 내용을 버리고 생성 모드로 돌아갑니다.
   */
  const handleCancelEdit = () => {
    setEditing(null);
    setErrorMessage("");
    setSuccessMessage("");
  };

  /**
   * 새 일정을 생성하거나 수정 중인 일정을 저장합니다.
   * 저장에 실패하면 다시 시도할 수 있도록 입력값을 유지합니다.
   */
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!canSubmit || isSubmitting || isDetailLoading) {
      return;
    }

    const normalizedStartAt = toApiDateTimeValue(formState.startAt);
    const normalizedEndAt = toApiDateTimeValue(formState.endAt);

    setSuccessMessage("");

    if (!isValidEventPeriod(normalizedStartAt, normalizedEndAt)) {
      setErrorMessage("종료 시각은 시작 시각 이후로 설정해 주세요.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage("");

    const payload = {
      title: formState.title.trim(),
      content: formState.content.trim(),
      track: formState.track,
      startAt: normalizedStartAt,
      endAt: normalizedEndAt,
    };

    try {
      if (editing) {
        await updateAdminCalendarEvent(editing.eventId, payload);
        setSuccessMessage("일정을 수정했습니다.");
        setEditing(null);
      } else {
        const response = await createAdminCalendarEvent(payload);
        setSuccessMessage(response.result || "일정을 생성했습니다.");
        setCreateForm(buildDefaultFormState(payload.track, todayDateKey));
      }

      refreshList();
    } catch {
      setErrorMessage(
        editing ? "일정 수정에 실패했습니다." : "일정 생성에 실패했습니다.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  /**
   * 목록에 있는 일정을 삭제합니다. 수정 중인 일정을 삭제하면 생성 모드로 돌아갑니다.
   * @param eventId 삭제할 일정 Id
   */
  const handleDelete = async (eventId: number) => {
    if (
      isSubmitting ||
      isDetailLoading ||
      !confirm("이 일정을 삭제할까요? 삭제 후 마이페이지 목록에서도 사라집니다.")
    ) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const response = await deleteAdminCalendarEvent(eventId);
      setSuccessMessage(response.result || "일정을 삭제했습니다.");
      setEditing((prev) => (prev?.eventId === eventId ? null : prev));
      refreshList();
    } catch {
      setErrorMessage("일정 삭제에 실패했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section
      id="staff-calendar-manage"
      className="rounded-xl border border-[#43485a] bg-[#363c4a] p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">캘린더 일정 관리</h2>
          <p className="mt-1 text-sm text-gray-4">
            마이페이지 캘린더에 노출되는 일정을 생성·수정·삭제할 수 있습니다.
          </p>
        </div>
        <button
          type="button"
          onClick={refreshList}
          className="rounded-lg bg-[#485165] px-4 py-2 text-sm font-semibold"
        >
          목록 새로고침
        </button>
      </div>

      {(errorMessage || successMessage) && (
        <div className="mt-3 space-y-1">
          {errorMessage ? (
            <p role="alert" className="text-sm text-[#ff9ea8]">
              {errorMessage}
            </p>
          ) : null}
          {successMessage ? (
            <p role="status" className="text-sm text-[#8fd3ff]">
              {successMessage}
            </p>
          ) : null}
        </div>
      )}

      <div className="mt-5 grid gap-4 xl:grid-cols-[380px_1fr]">
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-[#4a5061] bg-[#2f3440] p-4"
        >
          <h3 className="text-base font-semibold">
            {editing ? "일정 수정" : "새 일정 작성"}
          </h3>
          {editing ? null : (
            <p className="mt-1 text-xs text-gray-4">
              일정 제목, 설명, 트랙, 시작/종료 시간을 입력해 즉시 등록합니다.
            </p>
          )}
          {isDetailLoading ? (
            <p role="status" className="mt-1 text-xs text-gray-4">
              불러오는 중...
            </p>
          ) : null}

          {/* 조회나 저장이 끝난 뒤 폼이 바뀌므로, 그동안 입력한 내용을 잃지 않도록 입력을 막습니다. */}
          <fieldset
            disabled={isSubmitting || isDetailLoading}
            className="min-w-0 disabled:opacity-60"
          >
            <select
              value={formState.track}
              onChange={(event) =>
                updateForm({ track: event.target.value as AdminCalendarTrack })
              }
              className="mt-3 h-11 w-full rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none"
            >
              {FORM_TRACK_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            <input
              ref={titleInputRef}
              value={formState.title}
              onChange={(event) => updateForm({ title: event.target.value })}
              placeholder="일정 제목"
              className="mt-3 h-11 w-full rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none"
            />

            <textarea
              value={formState.content}
              onChange={(event) => updateForm({ content: event.target.value })}
              rows={5}
              placeholder="일정 설명"
              className="mt-3 w-full rounded-md border border-[#5d6478] bg-[#454c5d] p-3 text-sm outline-none"
            />

            <div className="mt-3 grid gap-3">
              <label className="space-y-1">
                <span className="block text-xs text-gray-4">시작 일시</span>
                <input
                  type="datetime-local"
                  value={formState.startAt}
                  onChange={(event) =>
                    updateForm({ startAt: event.target.value })
                  }
                  className="h-11 w-full rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="block text-xs text-gray-4">종료 일시</span>
                <input
                  type="datetime-local"
                  value={formState.endAt}
                  onChange={(event) =>
                    updateForm({ endAt: event.target.value })
                  }
                  className="h-11 w-full rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-sm outline-none"
                />
              </label>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={!canSubmit}
                className="rounded-lg bg-main-1 px-5 py-2 text-sm font-semibold disabled:opacity-60"
              >
                {isSubmitting
                  ? "처리 중..."
                  : editing
                    ? "수정 저장"
                    : "일정 생성"}
              </button>
              {editing ? (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="rounded-lg bg-[#485165] px-5 py-2 text-sm font-semibold"
                >
                  수정 취소
                </button>
              ) : null}
            </div>
          </fieldset>
        </form>

        <section className="rounded-xl border border-[#4a5061] bg-[#2f3440] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold">
                {formatYearMonthLabel(displayMonth)} 일정 목록
              </h3>
              <p className="mt-1 text-xs text-gray-4">
                {getTrackLabel(trackFilter)}
                {visibleResult?.rows
                  ? ` · ${rows.length.toLocaleString("ko-KR")}건`
                  : null}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  changeCondition((prev) => ({
                    displayMonth: moveDisplayMonth(prev.displayMonth, -1),
                  }))
                }
                className="rounded-md bg-[#485165] px-3 py-2 text-xs font-semibold"
              >
                이전 달
              </button>
              <button
                type="button"
                onClick={() =>
                  changeCondition((prev) => ({
                    displayMonth: moveDisplayMonth(prev.displayMonth, 1),
                  }))
                }
                className="rounded-md bg-[#485165] px-3 py-2 text-xs font-semibold"
              >
                다음 달
              </button>
              <select
                value={trackFilter}
                onChange={(event) =>
                  changeCondition(() => ({
                    trackFilter: event.target.value as AdminCalendarTrackFilter,
                  }))
                }
                className="h-10 rounded-md border border-[#5d6478] bg-[#454c5d] px-3 text-xs outline-none"
              >
                {TRACK_FILTER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isLoading ? (
            <p className="mt-4 text-sm text-gray-4">불러오는 중...</p>
          ) : null}

          {!isLoading && visibleResult?.rows === null ? (
            <p role="alert" className="mt-4 text-sm text-[#ff9ea8]">
              일정 목록을 불러오지 못했습니다.
            </p>
          ) : null}

          {!isLoading && visibleResult?.rows?.length === 0 ? (
            <p className="mt-4 text-sm text-gray-4">
              선택한 조건에 해당하는 일정이 없습니다.
            </p>
          ) : null}

          {rows.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {rows.map((item) => (
                <li
                  key={item.id}
                  className={`rounded-lg border bg-[#3a4150] px-3 py-3 ${
                    editingEventId === item.id
                      ? "border-main-1"
                      : "border-[#43485a]"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getTrackBadgeClassName(
                            item.track,
                          )}`}
                        >
                          {getTrackLabel(item.track)}
                        </span>
                        <span className="text-xs text-gray-4">
                          {formatDateTimeRangeLabel(item.startAt, item.endAt)}
                        </span>
                      </div>
                      <p className="mt-2 text-sm font-semibold">{item.title}</p>
                      <p className="mt-1 whitespace-pre-wrap text-xs text-gray-3">
                        {item.content}
                      </p>
                      <p className="mt-2 text-[11px] text-gray-4">
                        등록: {formatDateTimeLabel(item.createdAt)}
                      </p>
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleStartEdit(item.id)}
                        disabled={isRowActionDisabled || editingEventId === item.id}
                        className="rounded-md bg-[#485165] px-3 py-2 text-xs font-semibold disabled:opacity-60"
                      >
                        일정 수정
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item.id)}
                        disabled={isRowActionDisabled || isDetailLoading}
                        className="rounded-md bg-[#a63f4a] px-3 py-2 text-xs font-semibold disabled:opacity-60"
                      >
                        삭제
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      </div>
    </section>
  );
}
