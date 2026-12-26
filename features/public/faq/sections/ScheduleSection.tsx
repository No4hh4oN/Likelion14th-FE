import clsx from "clsx";
import {
  formatRecruitmentPeriod,
  getKstDateParts,
  parseRecruitmentPeriod,
  RECRUITMENT_NOTICE,
  type RecruitmentStatusProps,
} from "../../useActiveRecruitment";

/**
 * 달력 날짜 셀의 표시 종류입니다.
 *
 * - disabled: 모집 기간 밖
 * - start/mid/end: 한 주 안에서 이어지는 모집 기간 막대의 시작/중간/끝
 * - single: 해당 주에 모집일이 하루뿐인 경우
 */
type DayType = "disabled" | "start" | "mid" | "end" | "single";

/**
 * 모집 일정 달력에 그릴 날짜 한 칸입니다.
 */
interface CalendarDay {
  /** 한국 시간 기준 날짜 번호이며 렌더링 key로 사용 */
  dayIndex: number;
  label: string;
  type: DayType;
}

/** 달력 머리글에 표시할 요일 */
const WEEK_DAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** 하루의 길이(ms) */
const DAY_MS = 1000 * 60 * 60 * 24;

/** 한국 시간(UTC+9)의 오프셋(ms)입니다. 한국은 서머타임이 없어 고정값을 사용합니다. */
const KST_OFFSET_MS = 1000 * 60 * 60 * 9;

/** 날짜셀 타입별 스타일 */
const DAY_CLASS_BY_TYPE: Record<DayType, string> = {
  start: "bg-main-1 text-white rounded-l-full ml-0.5",
  mid: "bg-main-1 text-white",
  end: "bg-main-1 text-white rounded-r-full mr-0.5",
  single: "bg-main-1 text-white rounded-full mx-0.5",
  disabled: "text-gray-4",
};

/**
 * 타임스탬프를 한국 시간 기준 날짜 번호로 변환합니다.
 *
 * @param timestamp 변환할 타임스탬프(ms)
 * @returns 1970-01-01을 0으로 하는 한국 날짜 번호
 */
function toKstDayIndex(timestamp: number) {
  return Math.floor((timestamp + KST_OFFSET_MS) / DAY_MS);
}

/**
 * 한국 날짜 번호의 요일을 구합니다.
 *
 * @param dayIndex 한국 날짜 번호(0은 목요일)
 * @returns 일요일을 0으로 하는 요일 번호
 */
function getWeekday(dayIndex: number) {
  return (dayIndex + 4) % 7;
}

/**
 * 날짜가 모집 기간 막대의 어느 부분인지 판정합니다. 막대는 주가 바뀌면 끊깁니다.
 *
 * @param dayIndex 판정할 한국 날짜 번호
 * @param startDay 모집 시작 날짜 번호
 * @param endDay 모집 마감 날짜 번호
 * @returns 날짜 셀 표시 종류
 */
function getDayType(
  dayIndex: number,
  startDay: number,
  endDay: number,
): DayType {
  if (dayIndex < startDay || dayIndex > endDay) {
    return "disabled";
  }

  const isStart = dayIndex === startDay || getWeekday(dayIndex) === 0;
  const isEnd = dayIndex === endDay || getWeekday(dayIndex) === 6;

  if (isStart && isEnd) {
    return "single";
  }
  if (isStart) {
    return "start";
  }
  return isEnd ? "end" : "mid";
}

/**
 * 모집 기간이 걸친 주 전체를 일요일부터 토요일까지 채운 달력 데이터를 만듭니다.
 *
 * @param start 모집 시작 타임스탬프(ms)
 * @param end 모집 마감 타임스탬프(ms)
 * @returns 7의 배수 길이의 날짜 목록
 */
function buildCalendarDays(start: number, end: number): CalendarDay[] {
  const startDay = toKstDayIndex(start);
  const endDay = toKstDayIndex(end);
  const firstDay = startDay - getWeekday(startDay);
  const lastDay = endDay + 6 - getWeekday(endDay);

  return Array.from({ length: lastDay - firstDay + 1 }, (_, offset) => {
    const dayIndex = firstDay + offset;
    const { month, day } = getKstDateParts(dayIndex * DAY_MS - KST_OFFSET_MS);

    return {
      dayIndex,
      label: day === "1" ? `${month}/${day}` : day,
      type: getDayType(dayIndex, startDay, endDay),
    };
  });
}

/**
 * 데스크탑 달력 왼쪽에 서류 모집 기간을 점선으로 연결해 표시합니다.
 * 달력 첫 열(일요일) 셀 안에 배치해야 합니다.
 *
 * @param props.dateText 서류 모집 기간 문구
 */
const DesktopLeftCallout = ({ dateText }: { dateText: string }) => {
  return (
    <div className="pointer-events-none absolute right-full top-1/2 z-20 hidden w-max translate-x-[2px] -translate-y-1/2 items-center lg:flex">
      <div className="text-right whitespace-nowrap">
        <p className="text-[32px] font-semibold text-main-1">서류 모집</p>
        <p className="text-[24px] font-normal text-main-1/80">{dateText}</p>
      </div>
      <div className="ml-5 flex items-center">
        <span className="size-2 rounded-full bg-main-1" />
        <div className="w-24 border-t-2 border-dashed border-main-1/60" />
      </div>
    </div>
  );
};

/**
 * 활성 모집 응답의 서류 모집 기간을 달력과 문구로 표시합니다.
 * 결과 발표와 면접 일정은 응답에 없으므로 표시하지 않습니다.
 *
 * @param props.startAt 모집 시작 시각
 * @param props.endAt 모집 마감 시각
 */
const RecruitmentCalendar = ({
  startAt,
  endAt,
}: {
  startAt: string;
  endAt: string;
}) => {
  const period = parseRecruitmentPeriod(startAt, endAt);
  const dateText = formatRecruitmentPeriod(startAt, endAt);
  if (!period || !dateText) {
    return null;
  }

  const calendarDays = buildCalendarDays(period.start, period.end);
  /** 기간 막대가 달력 왼쪽 끝에 닿는 첫 주에 설명을 연결하고, 없으면 첫 주에 둡니다. */
  const calloutIndex = Math.max(
    calendarDays.findIndex(
      (day, index) => index % 7 === 0 && day.type !== "disabled",
    ),
    0,
  );

  return (
    <>
      <div className="relative mt-[57px] lg:mt-[96px] lg:px-[158px]">
        <div className="grid grid-cols-7 text-center text-[14px] font-medium text-gray-5 sm:text-[36px]">
          {WEEK_DAYS.map((weekDay) => (
            <div key={weekDay}>{weekDay}</div>
          ))}
        </div>

        <div className="mt-[24px] grid grid-cols-7 gap-y-[18px] text-center lg:mt-[42px] lg:gap-y-[25px]">
          {calendarDays.map((day, index) => (
            <div
              key={day.dayIndex}
              className={clsx(
                "relative z-10 flex h-[30px] items-center justify-center text-[14px] font-medium lg:h-[80px] lg:text-[36px]",
                DAY_CLASS_BY_TYPE[day.type],
              )}
            >
              {day.label}
              {index === calloutIndex ? (
                <DesktopLeftCallout dateText={dateText} />
              ) : null}
            </div>
          ))}
        </div>
      </div>

      {/* 모바일버전 서류 모집 기간 */}
      <div className="mt-10 flex items-start gap-2 px-2 lg:hidden">
        <span className="mt-2 size-2 shrink-0 rounded-full bg-main-1" />
        <p className="text-lg leading-tight sm:text-2xl">
          <span className="font-semibold text-main-1">서류 모집</span>
          <span className="ml-2.5 text-[14px] font-normal text-gray-5">
            {dateText}
          </span>
        </p>
      </div>
    </>
  );
};

/**
 * FAQ 모집 일정 섹션입니다. 서류 모집 중에는 실제 모집 기간을, 그 외에는 상태 안내를 표시합니다.
 * 모집 중이어도 응답에 표시할 일정이 없으면 섹션을 노출하지 않습니다.
 *
 * @param props.recruitmentStatus FAQ 페이지가 조회한 활성 모집 상태
 */
const ScheduleSection = ({ recruitmentStatus }: RecruitmentStatusProps) => {
  if (
    recruitmentStatus.kind === "open" &&
    !parseRecruitmentPeriod(recruitmentStatus.startAt, recruitmentStatus.endAt)
  ) {
    return null;
  }

  /** 비모집/조회 실패 상태에서 보여줄 안내 문구 */
  const notice =
    recruitmentStatus.kind === "closed" || recruitmentStatus.kind === "error"
      ? RECRUITMENT_NOTICE[recruitmentStatus.kind]
      : null;

  return (
    <section className="w-full bg-foreground pt-[108px] sm:pt-[286px]">
      <div className="mx-auto w-full px-[20px] max-w-[1080px]">
        <h2 className="text-center text-[22px] font-semibold text-background sm:text-4xl">
          14기 아기사자 <span className="text-main-1">모집 일정</span>
        </h2>

        {recruitmentStatus.kind === "open" ? (
          <RecruitmentCalendar
            startAt={recruitmentStatus.startAt}
            endAt={recruitmentStatus.endAt}
          />
        ) : null}
        {notice ? (
          <div className="mt-8 text-center text-background break-keep lg:mt-12">
            <p className="text-[18px] font-bold lg:text-[28px]">
              {notice.title}
            </p>
            <p className="mx-auto mt-3 max-w-[300px] text-[14px] font-normal text-gray-5 lg:max-w-[480px] lg:text-[18px]">
              {notice.description}
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
};

export default ScheduleSection;
