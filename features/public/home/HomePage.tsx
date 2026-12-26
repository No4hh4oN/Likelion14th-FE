"use client";

import { useEffect } from "react";
import { useActiveRecruitment } from "../useActiveRecruitment";
import AboutSection from "./sections/AboutSection";
import CTASection from "./sections/CTASection";
import GallerySection from "./sections/GallerySection";
import HeroSection from "./sections/HeroSection";
import ReviewSection from "./sections/ReviewSection";
import TracksSection from "./sections/TracksSection";
import { SectionTransition } from "./SectionTransition";

/**
 * 메인 페이지입니다. 활성 모집을 한 번 조회해 상단과 하단 섹션에 같은 상태를 전달합니다.
 */
export default function HomePage() {
  const recruitmentStatus = useActiveRecruitment();

  useEffect(() => {
    const onScroll = () => {
      if (window.location.pathname !== "/" || window.location.hash !== "#about") {
        return;
      }

      const aboutSection = document.getElementById("about");
      if (!aboutSection) {
        return;
      }

      const aboutTop = aboutSection.getBoundingClientRect().top + window.scrollY;
      const resetThreshold = 120;

      if (window.scrollY < aboutTop - resetThreshold) {
        window.history.replaceState(null, "", "/");
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <div className="flex flex-col">
      <HeroSection recruitmentStatus={recruitmentStatus} />
      <AboutSection />
      <TracksSection />
      <SectionTransition type="fade" />
      <GallerySection />
      <ReviewSection />
      <CTASection recruitmentStatus={recruitmentStatus} />
    </div>
  );
}
