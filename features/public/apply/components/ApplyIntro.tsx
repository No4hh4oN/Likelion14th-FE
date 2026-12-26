import Image from "next/image";

/**
 * 지원서 상단의 제목과 작성 안내입니다.
 *
 * @returns 지원서 소개 영역
 */
export default function ApplyIntro() {
  return (
    <div className="relative overflow-hidden rounded-[10px] px-5 lg:px-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:gap-10">
        <div className="order-1 text-center lg:order-2">
          <h2 className="text-[22px] font-bold leading-[1.22] text-white-1 lg:text-[52px]">
            멋쟁이사자처럼 삼육대학교
            <br />
            14기 아기사자 <span className="text-main-3">모집 지원서</span>
          </h2>
          <p className="mt-3 text-[12px] font-medium text-gray-4 lg:mt-7 lg:text-[24px]">
            모든 문항에 빠짐없이 답변해 주시기 바랍니다.
          </p>
        </div>

        <div className="order-2 mx-auto w-[170px] sm:w-[210px] lg:order-1 lg:mx-0 lg:w-[260px] lg:shrink-0">
          <Image
            src="/images/lions/lion-stand-half-gradient-black.webp"
            alt="lion-standing"
            width={260}
            height={260}
            priority
            className="h-auto w-full object-contain"
          />
        </div>
      </div>
    </div>
  );
}
