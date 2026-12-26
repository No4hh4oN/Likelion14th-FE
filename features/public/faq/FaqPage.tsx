"use client";

import { useActiveRecruitment } from "../useActiveRecruitment";
import ScheduleSection from "./sections/ScheduleSection";
import NoticeSection from "./sections/NoticeSection";
import FaqSection from "./sections/FaqSection";
import HeroSection from "./sections/HeroSection";

/**
 * FAQ 페이지입니다. 활성 모집을 한 번 조회해 상단과 일정 섹션에 같은 상태를 전달합니다.
 */
export default function FaqPage() {
  const recruitmentStatus = useActiveRecruitment();

  return (
    <div className="flex flex-col">
      <HeroSection recruitmentStatus={recruitmentStatus} />
      <NoticeSection />
      <ScheduleSection recruitmentStatus={recruitmentStatus} />
      <FaqSection />
    </div>
  );
}
