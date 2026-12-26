import type { ReactNode } from "react";
import clsx from "clsx";

/** 입력 섹션 카드가 받는 props입니다. */
type SectionCardProps = {
  /** 카드 바깥 여백 클래스. 다른 섹션이 간격을 정하면 생략합니다. */
  spacingClass?: string;
  /** 카드 안에 표시할 제목과 입력 */
  children: ReactNode;
};

/**
 * 공통 질문, 파트별 질문, 포트폴리오가 함께 쓰는 카드입니다.
 *
 * @param props 바깥 여백과 카드 내용
 * @returns 배경과 안쪽 여백을 적용한 카드
 */
export default function SectionCard({ spacingClass, children }: SectionCardProps) {
  return (
    <div
      className={clsx(
        spacingClass,
        "rounded-[10px] bg-gray-7 px-3 py-6 shadow-[0_8px_24px_rgba(0,0,0,0.16)] lg:px-7 lg:py-12",
      )}
    >
      {children}
    </div>
  );
}
