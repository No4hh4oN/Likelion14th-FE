import Link from "next/link";
import Image from "next/image";
import {
  getKstDateParts,
  parseRecruitmentPeriod,
  RECRUITMENT_NOTICE,
  type RecruitmentStatusProps,
} from "../../useActiveRecruitment";

/**
 * 모집 기간을 CTA 문맥에 맞춰 `2월 27일 ~ 3월 12일` 형식으로 표시합니다.
 *
 * @param startAt 모집 시작 시각
 * @param endAt 모집 마감 시각
 * @returns 기간 문구, 표시할 수 있는 일정이 없으면 null
 */
function formatCtaPeriod(startAt: string, endAt: string) {
  const period = parseRecruitmentPeriod(startAt, endAt);
  if (!period) {
    return null;
  }

  return [period.start, period.end]
    .map((timestamp) => {
      const { month, day } = getKstDateParts(timestamp);
      return `${month}월 ${day}일`;
    })
    .join(" ~ ");
}

/**
 * 메인 하단 CTA 섹션입니다. 서류 모집 중일 때만 모집 문구와 지원 버튼을 노출합니다.
 *
 * @param props.recruitmentStatus 홈 페이지가 조회한 활성 모집 상태
 */
export default function CTASection({
  recruitmentStatus,
}: RecruitmentStatusProps) {
  /** 비모집/조회 실패 상태에서 보여줄 안내 문구 */
  const notice =
    recruitmentStatus.kind === "closed" || recruitmentStatus.kind === "error"
      ? RECRUITMENT_NOTICE[recruitmentStatus.kind]
      : null;
  /** 서류 모집 중이고 응답에 일정이 있을 때만 채워지는 기간 문구 */
  const periodText =
    recruitmentStatus.kind === "open"
      ? formatCtaPeriod(recruitmentStatus.startAt, recruitmentStatus.endAt)
      : null;

  return (
    <section className="pt-18.25 lg:pt-13.5 pb-19.75 lg:pb-91.25 bg-background">
      <div className="px-4.5 lg:px-[clamp(18px,12vw,392px)]">
        <div className="flex flex-col items-center">
          <div className="flex min-h-[61px] items-end lg:min-h-[122px]">
            {recruitmentStatus.kind === "open" ? (
              <h2 className="text-[24px] lg:text-[48px] font-bold leading-[1.27] text-center text-[#fafafa]">
                멋쟁이사자처럼 삼육대학교는
                <br />
                지금 <span className="text-main-3">14기 아기사자 모집중!</span>
              </h2>
            ) : null}
            {notice ? (
              <h2 className="text-[24px] lg:text-[48px] font-bold leading-[1.27] text-center text-[#fafafa] break-keep">
                {notice.title}
              </h2>
            ) : null}
          </div>
          <div className="relative my-8 lg:my-16.5 ml-7 inline-block overflow-hidden">
            <Image
              src="/images/lions/lion-stand-half.webp"
              alt="노트북을 든 멋사 라이언 캐릭터"
              width={528}
              height={516}
              className="relative z-0 w-54.5 lg:w-102.25 object-contain"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[35%] bg-linear-to-t from-background to-transparent" />
          </div>
          {periodText ? (
            <p className="text-white-1 text-center lg:w-auto font-normal text-[14px] lg:text-[20px]">
              <span>아기사자 모집기간 :</span>
              <br className="lg:hidden" />
              <span className="hidden lg:inline"> </span>
              <span>{periodText}</span>
            </p>
          ) : null}
          {recruitmentStatus.kind === "open" ? (
            <Link
              href="/14/faq"
              className="mt-10.25 lg:mt-11.5 cursor-pointer rounded-[100px] px-8.5 py-3.75 lg:px-19.75 lg:py-7.5 font-bold bg-main-1 text-white-1 text-[28px] lg:text-[36px] transition-all duration-300 hover:scale-105 hover:-translate-y-1 hover:shadow-[0_0_20px_#0b7de2]"
            >
              14기 지원하기
            </Link>
          ) : null}
          {notice ? (
            <p className="max-w-[280px] text-center text-[14px] font-normal text-white-1 break-keep lg:max-w-[480px] lg:text-[20px]">
              {notice.description}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
