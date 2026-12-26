"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { canAccessAdmin } from "@/features/admin/permissions";
import { getMyInfo } from "@/features/public/api";
import { getSessionKey, subscribeAuthChange } from "@/lib/axios";
import { formatCalendarTrackLabel } from "@/lib/memberLabels";
import { getCalendarEvents, getProjectList } from "../api";
import {
  buildCalendarCells,
  buildCalendarRange,
  formatDateTimeRangeLabel,
  formatDday,
  formatMonthDay,
  formatYearMonthLabel,
  getDateKeysBetween,
  moveDisplayMonth,
  parseCalendarDateParts,
  toDateKey,
  toDaySerial,
  toKstDateParts,
  toTimestamp,
  WEEKDAY_LABELS,
  type DisplayMonth,
  type KstDateParts,
} from "../calendarUtils";
import type {
  CalendarEventSummary,
  CalendarTrack,
  CalendarTrackFilter,
  MyPageUser,
  ProjectListItem,
} from "../types";

/** 우측 요약 카드에 노출할 최대 일정 개수입니다. */
const MAX_EVENT_LIST_SIZE = 5;
const MAX_CALENDAR_TOOLTIP_ITEMS = 2;

/** 운영진이 목록을 좁혀 볼 때 사용할 필터 옵션 목록입니다. */
const STAFF_TRACK_FILTER_OPTIONS: {
  value: CalendarTrackFilter;
  label: string;
}[] = [
  { value: "ALL", label: "전체" },
  { value: "FRONTEND", label: "FRONTEND" },
  { value: "BACKEND", label: "BACKEND" },
  { value: "AI_ML", label: "AI_ML" },
  { value: "PM_DESIGN", label: "PM_DESIGN" },
  { value: "COMMON", label: "COMMON" },
];

type ScheduleEventItem = {
  id: number;
  title: string;
  content: string;
  track: CalendarTrack | string;
  startAt: string;
  endAt: string;
  startParts: KstDateParts;
  endParts: KstDateParts;
  startDaySerial: number;
  endDaySerial: number;
  createdAt: string;
  updatedAt: string;
};

type HomeworkEventItem = {
  id: string;
  title: string;
  dateParts: KstDateParts;
  dateKey: string;
  daySerial: number;
};

type TodayEventItem = {
  id: string;
  type: "SCHEDULE" | "HOMEWORK";
  title: string;
  subtitle: string;
  sortTimestamp: number;
};

type MyCalendarSectionProps = {
  user: MyPageUser;
};

/**
 * 문자열이 캘린더 API에서 허용하는 트랙 값인지 검사합니다.
 */
function isCalendarTrack(
  value: string | null | undefined,
): value is CalendarTrack {
  return (
    value === "FRONTEND" ||
    value === "BACKEND" ||
    value === "AI_ML" ||
    value === "PM_DESIGN" ||
    value === "COMMON"
  );
}

/**
 * 트랙 뱃지 색상을 반환합니다.
 */
function getTrackBadgeClassName(track: CalendarTrack | string): string {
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
 * 로그인 사용자에게 연결된 기본 캘린더 트랙을 반환합니다.
 */
function resolveUserCalendarTrack(user: MyPageUser): CalendarTrack | null {
  return isCalendarTrack(user.track) ? user.track : null;
}

/**
 * 마이페이지 최초 진입 시 사용할 캘린더 필터를 결정합니다.
 */
function resolveDefaultCalendarFilter(user: MyPageUser): CalendarTrackFilter {
  if (user.role === "운영진") {
    return "ALL";
  }

  return resolveUserCalendarTrack(user) ?? "COMMON";
}

/**
 * 캘린더 목록 응답을 화면 표시용 일정 구조로 변환합니다.
 */
function mapCalendarSummaryToScheduleEvent(
  item: CalendarEventSummary,
): ScheduleEventItem | null {
  const startParts = parseCalendarDateParts(item.startAt);
  const endParts = parseCalendarDateParts(item.endAt);

  if (!startParts || !endParts) {
    return null;
  }

  const startDaySerial = toDaySerial(startParts);
  const endDaySerial = Math.max(startDaySerial, toDaySerial(endParts));

  return {
    id: item.id,
    title: item.title,
    content: item.content,
    track: item.track,
    startAt: item.startAt,
    endAt: item.endAt,
    startParts,
    endParts,
    startDaySerial,
    endDaySerial,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

/**
 * 과제 API 응답을 마감일 전용 캘린더 항목으로 변환합니다.
 */
function mapProjectToHomeworkEvent(
  project: ProjectListItem,
): HomeworkEventItem | null {
  const dateParts = parseCalendarDateParts(project.deadline);

  if (!dateParts) {
    return null;
  }

  return {
    id: `homework-${project.id}-${toDateKey(dateParts)}`,
    title: project.title,
    dateParts,
    dateKey: toDateKey(dateParts),
    daySerial: toDaySerial(dateParts),
  };
}

/**
 * 관리자 화면에 접근할 수 있는 사용자에게만 관리자 일정 화면 이동 링크를 표시합니다.
 * 권한 확인 결과가 다른 세션에 남지 않도록 호출자는 세션 키를 `key`로 지정하고, 로그아웃 상태에서는 렌더링하지 않아야 합니다.
 */
function AdminCalendarLink() {
  /** 이 세션의 관리자 화면 접근 권한입니다. 확인하기 전이나 확인하지 못했으면 false입니다. */
  const [isAllowed, setIsAllowed] = useState(false);

  useEffect(() => {
    /** 확인 중 세션이 바뀌거나 화면을 떠나면 false가 되어 늦은 응답을 무시합니다. */
    let isCurrent = true;

    // 화면용 역할(user.role)은 활동 중인 역할 하나만 담으므로, 관리자 화면과 같은 기준으로 권한을 확인합니다.
    getMyInfo()
      .then((profile) => {
        if (isCurrent) {
          setIsAllowed(canAccessAdmin(profile));
        }
      })
      .catch(() => {
        // 권한을 확인하지 못하면 링크를 숨긴 채로 둡니다. 달력 조회에는 영향을 주지 않습니다.
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  if (!isAllowed) {
    return null;
  }

  return (
    <Link
      href="/admin/staff-tasks/calendar"
      className="rounded-md border border-white/10 bg-[#363944] px-3 py-2 text-[12px] font-semibold text-white transition hover:bg-[#414451]"
    >
      관리자 일정 관리
    </Link>
  );
}

/**
 * 마이페이지에서 캘린더 일정과 과제 마감일을 조회하는 영역입니다.
 * 일정 등록·수정·삭제는 관리자 일정 화면에서만 하며, 관리자 화면에 접근할 수 있는 사용자에게만 이동 링크를 표시합니다.
 */
export default function MyCalendarSection({ user }: MyCalendarSectionProps) {
  const isStaff = user.role === "운영진";
  const todayParts = useMemo(() => toKstDateParts(new Date()), []);
  const todayDateKey = useMemo(() => toDateKey(todayParts), [todayParts]);
  const todayDaySerial = useMemo(() => toDaySerial(todayParts), [todayParts]);

  const [displayMonth, setDisplayMonth] = useState<DisplayMonth>({
    year: todayParts.year,
    month: todayParts.month,
  });

  /** 사용자의 역할과 트랙으로 정한 기본 트랙 필터입니다. */
  const defaultCalendarFilter = resolveDefaultCalendarFilter(user);
  /** 일정 조회에 적용할 트랙 필터입니다. 운영진만 바꿀 수 있습니다. */
  const [calendarTrackFilter, setCalendarTrackFilter] =
    useState<CalendarTrackFilter>(defaultCalendarFilter);
  /** 현재 필터를 정할 때 기준으로 삼은 기본 필터입니다. */
  const [appliedDefaultFilter, setAppliedDefaultFilter] = useState(
    defaultCalendarFilter,
  );

  // 역할이나 트랙이 바뀌면 이전 사용자 기준으로 고른 필터를 버리고 새 기본값에서 시작합니다.
  if (appliedDefaultFilter !== defaultCalendarFilter) {
    setAppliedDefaultFilter(defaultCalendarFilter);
    setCalendarTrackFilter(defaultCalendarFilter);
  }

  const [scheduleItems, setScheduleItems] = useState<ScheduleEventItem[]>([]);
  const [homeworkItems, setHomeworkItems] = useState<HomeworkEventItem[]>([]);
  const [isScheduleLoading, setIsScheduleLoading] = useState(true);
  const [scheduleErrorMessage, setScheduleErrorMessage] = useState("");
  const [isHomeworkLoading, setIsHomeworkLoading] = useState(true);
  const [homeworkErrorMessage, setHomeworkErrorMessage] = useState("");
  /** 현재 세션 키입니다. 로그아웃 상태이거나 저장소를 읽을 수 없는 서버 렌더링 중에는 null입니다. */
  const sessionKey = useSyncExternalStore(
    subscribeAuthChange,
    getSessionKey,
    () => null,
  );

  const resolvedUserCalendarTrack = useMemo(
    () => resolveUserCalendarTrack(user),
    [user],
  );
  const calendarRange = useMemo(
    () => buildCalendarRange(displayMonth, todayParts),
    [displayMonth, todayParts],
  );
  const calendarQueryTrack = useMemo(
    () => (calendarTrackFilter === "ALL" ? undefined : calendarTrackFilter),
    [calendarTrackFilter],
  );

  useEffect(() => {
    let isMounted = true;

    const fetchScheduleEvents = async () => {
      setIsScheduleLoading(true);
      setScheduleErrorMessage("");

      try {
        const response = await getCalendarEvents({
          from: calendarRange.from,
          to: calendarRange.to,
          track: calendarQueryTrack,
        });

        if (!isMounted) {
          return;
        }

        const nextItems = response.events
          .map(mapCalendarSummaryToScheduleEvent)
          .filter((item): item is ScheduleEventItem => item !== null)
          .sort((a, b) => toTimestamp(a.startAt) - toTimestamp(b.startAt));

        setScheduleItems(nextItems);
      } catch {
        if (!isMounted) {
          return;
        }

        setScheduleItems([]);
        setScheduleErrorMessage(
          "일정을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.",
        );
      } finally {
        if (isMounted) {
          setIsScheduleLoading(false);
        }
      }
    };

    void fetchScheduleEvents();

    return () => {
      isMounted = false;
    };
  }, [calendarQueryTrack, calendarRange.from, calendarRange.to]);

  useEffect(() => {
    let isMounted = true;

    const fetchHomeworkEvents = async () => {
      setIsHomeworkLoading(true);
      setHomeworkErrorMessage("");

      const requests = [getProjectList()];
      const userTrack = resolvedUserCalendarTrack;

      if (userTrack && userTrack !== "COMMON") {
        requests.push(getProjectList({ track: userTrack }));
      }

      try {
        const results = await Promise.allSettled(requests);

        if (!isMounted) {
          return;
        }

        const mergedMap = new Map<number, ProjectListItem>();
        let successCount = 0;

        results.forEach((result) => {
          if (result.status !== "fulfilled") {
            return;
          }

          successCount += 1;
          result.value.forEach((projectItem) => {
            if (String(projectItem.status).toUpperCase() === "INACTIVE") {
              return;
            }

            mergedMap.set(projectItem.id, projectItem);
          });
        });

        const nextItems = Array.from(mergedMap.values())
          .map(mapProjectToHomeworkEvent)
          .filter((item): item is HomeworkEventItem => item !== null)
          .sort((a, b) => a.daySerial - b.daySerial);

        setHomeworkItems(nextItems);

        if (successCount === 0) {
          setHomeworkErrorMessage(
            "과제 일정을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.",
          );
        }
      } catch {
        if (!isMounted) {
          return;
        }

        setHomeworkItems([]);
        setHomeworkErrorMessage(
          "과제 일정을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.",
        );
      } finally {
        if (isMounted) {
          setIsHomeworkLoading(false);
        }
      }
    };

    void fetchHomeworkEvents();

    return () => {
      isMounted = false;
    };
  }, [resolvedUserCalendarTrack]);

  const scheduleItemsByDateKey = useMemo(() => {
    const groupedItems = new Map<string, ScheduleEventItem[]>();

    scheduleItems.forEach((item) => {
      getDateKeysBetween(item.startDaySerial, item.endDaySerial).forEach(
        (dateKey) => {
          const existingItems = groupedItems.get(dateKey);

          if (existingItems) {
            existingItems.push(item);
            return;
          }

          groupedItems.set(dateKey, [item]);
        },
      );
    });

    groupedItems.forEach((items) => {
      items.sort((a, b) => toTimestamp(a.startAt) - toTimestamp(b.startAt));
    });

    return groupedItems;
  }, [scheduleItems]);

  const scheduleDateKeys = useMemo(() => {
    return new Set(scheduleItemsByDateKey.keys());
  }, [scheduleItemsByDateKey]);

  const homeworkItemsByDateKey = useMemo(() => {
    const groupedItems = new Map<string, HomeworkEventItem[]>();

    homeworkItems.forEach((item) => {
      const existingItems = groupedItems.get(item.dateKey);

      if (existingItems) {
        existingItems.push(item);
        return;
      }

      groupedItems.set(item.dateKey, [item]);
    });

    return groupedItems;
  }, [homeworkItems]);

  const homeworkDateKeys = useMemo(
    () => new Set(homeworkItems.map((item) => item.dateKey)),
    [homeworkItems],
  );

  const calendarCells = useMemo(
    () =>
      buildCalendarCells(
        displayMonth,
        todayDateKey,
        scheduleDateKeys,
        homeworkDateKeys,
      ),
    [displayMonth, homeworkDateKeys, scheduleDateKeys, todayDateKey],
  );

  /** 오늘 진행 중인 일정과 오늘 마감인 과제를 시각순으로 합친 목록입니다. */
  const todayEvents = useMemo<TodayEventItem[]>(() => {
    /** 시작일과 종료일 사이에 오늘이 포함된 일정이며, 부제에 트랙 문구와 기간을 표시합니다. */
    const todayScheduleItems = scheduleItems
      .filter(
        (item) =>
          item.startDaySerial <= todayDaySerial &&
          item.endDaySerial >= todayDaySerial,
      )
      .map((item) => ({
        id: `schedule-${item.id}`,
        type: "SCHEDULE" as const,
        title: item.title,
        subtitle: `${formatCalendarTrackLabel(item.track)} · ${formatDateTimeRangeLabel(
          item.startAt,
          item.endAt,
        )}`,
        sortTimestamp: toTimestamp(item.startAt),
      }));

    const todayHomeworkItems = homeworkItems
      .filter((item) => item.daySerial === todayDaySerial)
      .map((item) => ({
        id: item.id,
        type: "HOMEWORK" as const,
        title: item.title,
        subtitle: `과제 마감 · ${formatMonthDay(item.dateParts)}`,
        sortTimestamp: item.daySerial * 1000,
      }));

    return [...todayScheduleItems, ...todayHomeworkItems].sort(
      (a, b) => a.sortTimestamp - b.sortTimestamp,
    );
  }, [homeworkItems, scheduleItems, todayDaySerial]);

  const upcomingScheduleEvents = useMemo(
    () =>
      scheduleItems
        .filter((item) => item.endDaySerial >= todayDaySerial)
        .slice(0, MAX_EVENT_LIST_SIZE),
    [scheduleItems, todayDaySerial],
  );

  const upcomingHomeworkEvents = useMemo(
    () =>
      homeworkItems
        .filter((item) => item.daySerial >= todayDaySerial)
        .slice(0, MAX_EVENT_LIST_SIZE),
    [homeworkItems, todayDaySerial],
  );

  return (
    <div className="space-y-8">
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-[24px] font-bold text-white">
              멋쟁이사자처럼 일정
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {sessionKey ? <AdminCalendarLink key={sessionKey} /> : null}

            {isStaff ? (
              <label className="flex items-center gap-2 text-[12px] text-white/70">
                <span>표시 트랙</span>
                <select
                  value={calendarTrackFilter}
                  onChange={(event) =>
                    setCalendarTrackFilter(
                      event.target.value as CalendarTrackFilter,
                    )
                  }
                  className="h-10 rounded-md border border-white/10 bg-[#363944] px-3 text-[12px] text-white outline-none"
                >
                  {STAFF_TRACK_FILTER_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p className="text-[12px] text-white/55">
                {formatCalendarTrackLabel(calendarTrackFilter)}
              </p>
            )}
          </div>
        </div>

        <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div className="rounded-[8px] bg-[#4A4E5A] p-4">
            <div className="mb-3 flex items-center justify-between">
              <button
                type="button"
                onClick={() =>
                  setDisplayMonth((prev) => moveDisplayMonth(prev, -1))
                }
                className="rounded px-2 py-1 text-white/70 transition-colors hover:bg-white/10"
                aria-label="이전 달"
              >
                &lt;
              </button>
              <div className="text-center">
                <p className="text-[12px] text-white/55">
                  {formatYearMonthLabel(displayMonth)}
                </p>
                <p className="mt-1 text-[26px] font-semibold text-white">
                  {displayMonth.month}월
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDisplayMonth((prev) => moveDisplayMonth(prev, 1))
                }
                className="rounded px-2 py-1 text-white/70 transition-colors hover:bg-white/10"
                aria-label="다음 달"
              >
                &gt;
              </button>
            </div>

            <div className="grid grid-cols-7 gap-y-2 text-center text-[12px] text-white/45">
              {WEEKDAY_LABELS.map((label, index) => (
                <span
                  key={label}
                  className={
                    index === 5
                      ? "text-[#6DA7FF]"
                      : index === 6
                        ? "text-[#FF7F7F]"
                        : undefined
                  }
                >
                  {label}
                </span>
              ))}
            </div>

            <div className="mt-2 grid grid-cols-7 gap-y-1 text-center">
              {calendarCells.map((cell, index) => {
                if (cell.day === null) {
                  return <span key={`empty-${index}`} className="h-8" />;
                }

                const scheduleTooltipItems = cell.dateKey
                  ? (scheduleItemsByDateKey.get(cell.dateKey) ?? [])
                  : [];
                const homeworkTooltipItems = cell.dateKey
                  ? (homeworkItemsByDateKey.get(cell.dateKey) ?? [])
                  : [];
                const calendarTooltipItems = [
                  ...scheduleTooltipItems.map((item) => ({
                    id: `schedule-${item.id}`,
                    type: "SCHEDULE" as const,
                    title: item.title,
                    description: item.content.trim() || "설명이 없습니다.",
                  })),
                  ...homeworkTooltipItems.map((item) => ({
                    id: item.id,
                    type: "HOMEWORK" as const,
                    title: item.title,
                    description: `과제 마감일 · ${formatMonthDay(item.dateParts)}`,
                  })),
                ];
                const hasCalendarTooltip = calendarTooltipItems.length > 0;
                const tooltipItems = calendarTooltipItems.slice(
                  0,
                  MAX_CALENDAR_TOOLTIP_ITEMS,
                );
                const extraTooltipItemCount = Math.max(
                  0,
                  calendarTooltipItems.length - MAX_CALENDAR_TOOLTIP_ITEMS,
                );
                const markerClassName =
                  cell.marker === "today"
                    ? "bg-main-1 text-white"
                    : cell.marker === "schedule"
                      ? "bg-green-1 text-white"
                      : cell.marker === "homework"
                        ? "bg-main-3 text-white"
                        : "text-white/90";

                const weekdayTextClassName =
                  cell.marker !== "none"
                    ? ""
                    : cell.weekdayIndex === 5
                      ? "text-[#6DA7FF]"
                      : cell.weekdayIndex === 6
                        ? "text-[#FF7F7F]"
                        : "";
                const rowIndex = Math.floor(index / 7);
                const shouldShowTooltipBelow = rowIndex < 2;
                const tooltipVerticalClassName = shouldShowTooltipBelow
                  ? "top-full mt-2"
                  : "bottom-full mb-2";
                const tooltipHorizontalClassName =
                  cell.weekdayIndex <= 1
                    ? "left-0"
                    : cell.weekdayIndex >= 5
                      ? "right-0"
                      : "left-1/2 -translate-x-1/2";
                const tooltipArrowVerticalClassName = shouldShowTooltipBelow
                  ? "-top-1.5"
                  : "-bottom-1.5";
                const tooltipArrowHorizontalClassName =
                  cell.weekdayIndex <= 1
                    ? "left-3"
                    : cell.weekdayIndex >= 5
                      ? "right-3"
                      : "left-1/2 -translate-x-1/2";

                return (
                  <span
                    key={cell.dateKey}
                    className={`group relative mx-auto flex h-8 w-8 items-center justify-center ${hasCalendarTooltip ? "cursor-help" : ""}`}
                    tabIndex={hasCalendarTooltip ? 0 : undefined}
                    aria-describedby={
                      hasCalendarTooltip
                        ? `calendar-schedule-tooltip-${cell.dateKey}`
                        : undefined
                    }
                  >
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-medium transition-shadow group-focus-within:ring-2 group-focus-within:ring-[#82D29B]/60 ${markerClassName} ${weekdayTextClassName}`}
                    >
                      {cell.day}
                    </span>
                    {hasCalendarTooltip ? (
                      <span
                        id={`calendar-schedule-tooltip-${cell.dateKey}`}
                        role="tooltip"
                        className={`pointer-events-none invisible absolute z-20 w-[200px] rounded-[10px] border border-[#82D29B]/35 bg-[#262B34]/96 px-3 py-2 text-left opacity-0 shadow-[0_12px_30px_rgba(0,0,0,0.34)] transition-all duration-150 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 lg:w-[220px] ${tooltipVerticalClassName} ${tooltipHorizontalClassName}`}
                      >
                        <span
                          className={`absolute h-3 w-3 rotate-45 border border-[#82D29B]/35 bg-[#262B34]/96 ${tooltipArrowVerticalClassName} ${tooltipArrowHorizontalClassName}`}
                        />
                        <span className="relative block">
                          {tooltipItems.map((item, tooltipIndex) => (
                            <span
                              key={item.id}
                              className={`block ${tooltipIndex > 0 ? "mt-2 border-t border-white/10 pt-2" : ""}`}
                            >
                              <span className="flex items-center gap-2">
                                <span
                                  className={`inline-flex rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                                    item.type === "SCHEDULE"
                                      ? "bg-[#82D29B]/15 text-[#99E0B0]"
                                      : "bg-main-3/15 text-main-3"
                                  }`}
                                >
                                  {item.type === "SCHEDULE" ? "일정" : "과제"}
                                </span>
                                <span className="line-clamp-1 block text-[11px] font-semibold text-white">
                                  {item.title}
                                </span>
                              </span>
                              <span className="mt-1 line-clamp-2 block break-words text-[10px] leading-[1.45] text-white/72">
                                {item.description}
                              </span>
                            </span>
                          ))}
                          {extraTooltipItemCount > 0 ? (
                            <span className="mt-2 block border-t border-white/10 pt-2 text-[10px] font-medium text-[#99E0B0]">
                              외 {extraTooltipItemCount}개 일정
                            </span>
                          ) : null}
                        </span>
                      </span>
                    ) : null}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="rounded-[8px] bg-[#4A4E5A] px-4 py-3">
              <p className="text-[14px] font-semibold text-white/85">
                TODAY
                <span className="ml-2 inline-block h-2 w-2 rounded-full bg-main-1" />
              </p>
              <div className="mt-2 rounded-[5px] bg-white/20 px-3 py-2 text-[12px] text-white/85">
                {isScheduleLoading || isHomeworkLoading ? (
                  <p>일정을 불러오는 중입니다.</p>
                ) : todayEvents.length === 0 ? (
                  scheduleErrorMessage || homeworkErrorMessage ? (
                    <p>오늘 일정을 완전히 불러오지 못했습니다.</p>
                  ) : (
                    <p>오늘 일정은 없습니다.</p>
                  )
                ) : (
                  <ul className="space-y-2">
                    {todayEvents.map((eventItem) => (
                      <li key={eventItem.id}>
                        <div className="flex items-start gap-2">
                          <span
                            className={`mt-[2px] inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              eventItem.type === "SCHEDULE"
                                ? "bg-green-1/20 text-green-1"
                                : "bg-main-3/20 text-main-3"
                            }`}
                          >
                            {eventItem.type === "SCHEDULE" ? "일정" : "과제"}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-white">
                              {eventItem.title}
                            </p>
                            <p className="mt-0.5 text-[11px] text-white/70">
                              {eventItem.subtitle}
                            </p>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="rounded-[8px] bg-[#4A4E5A] px-4 py-3">
              <p className="text-[14px] font-semibold text-white/85">
                Schedule
                <span className="ml-2 inline-block h-2 w-2 rounded-full bg-green-1" />
              </p>
              <ul className="mt-2 space-y-1.5">
                {isScheduleLoading ? (
                  <li className="rounded-[5px] bg-white/20 px-3 py-2 text-[12px] text-white/70">
                    일정을 불러오는 중입니다.
                  </li>
                ) : scheduleErrorMessage ? (
                  <li className="rounded-[5px] bg-[#6a3640]/40 px-3 py-2 text-[12px] text-[#ffb0bc]">
                    {scheduleErrorMessage}
                  </li>
                ) : upcomingScheduleEvents.length > 0 ? (
                  upcomingScheduleEvents.map((eventItem) => (
                    <li
                      key={eventItem.id}
                      className="rounded-[5px] bg-white/20 px-3 py-2 text-[12px] text-white/85"
                    >
                      <div className="flex justify-between items-center gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getTrackBadgeClassName(
                                eventItem.track,
                              )}`}
                            >
                              {formatCalendarTrackLabel(eventItem.track)}
                            </span>
                          </div>
                          <p className="mt-1 truncate font-semibold text-white">
                            {eventItem.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-white/70">
                            {formatDateTimeRangeLabel(
                              eventItem.startAt,
                              eventItem.endAt,
                            )}
                          </p>
                        </div>
                        <span className="shrink-0 text-[16px] text-white/70">
                          {formatDday(eventItem.startDaySerial, todayDaySerial)}
                        </span>
                      </div>
                    </li>
                  ))
                ) : (
                  <li className="rounded-[5px] bg-white/20 px-3 py-2 text-[12px] text-white/70">
                    등록된 일정이 없습니다.
                  </li>
                )}
              </ul>
            </div>

            <div className="rounded-[8px] bg-[#4A4E5A] px-4 py-3">
              <p className="text-[14px] font-semibold text-white/85">
                Homework
                <span className="ml-2 inline-block h-2 w-2 rounded-full bg-main-3" />
              </p>
              <ul className="mt-2 space-y-1.5">
                {isHomeworkLoading ? (
                  <li className="rounded-[5px] bg-white/20 px-3 py-2 text-[12px] text-white/70">
                    과제 일정을 불러오는 중입니다.
                  </li>
                ) : homeworkErrorMessage ? (
                  <li className="rounded-[5px] bg-[#6a3640]/40 px-3 py-2 text-[12px] text-[#ffb0bc]">
                    {homeworkErrorMessage}
                  </li>
                ) : upcomingHomeworkEvents.length > 0 ? (
                  upcomingHomeworkEvents.map((eventItem) => (
                    <li
                      key={eventItem.id}
                      className="rounded-[5px] bg-white/20 px-3 py-2 text-[12px] text-white/85"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <span className="text-white/70">
                            {formatMonthDay(eventItem.dateParts)}
                          </span>
                          <p className="mt-1 truncate font-semibold text-white">
                            {eventItem.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-white/70">
                            과제 마감일
                          </p>
                        </div>
                        <span className="shrink-0 text-[16px] text-white/70">
                          {formatDday(eventItem.daySerial, todayDaySerial)}
                        </span>
                      </div>
                    </li>
                  ))
                ) : (
                  <li className="rounded-[5px] bg-white/20 px-3 py-2 text-[12px] text-white/70">
                    등록된 과제 마감일이 없습니다.
                  </li>
                )}
              </ul>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
