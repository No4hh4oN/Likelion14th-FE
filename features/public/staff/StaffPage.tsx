"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { useDialogFocus } from "@/components/common/useDialogFocus";
import { STAFF_MEMBERS } from "./staffMembers";
import type { StaffMember } from "./staffMembers";

const StaffParts = [
  "LEADER",
  "PM / DESIGN",
  "FRONT-END",
  "BACK-END",
  "AI / ML",
];

/**
 * 운영진 파트 라벨 뱃지를 렌더링함.
 * @param props 라벨 텍스트와 활성화 여부
 * @returns 파트 뱃지 UI
 */
function PartBadge({
  label,
  active = false,
}: {
  label: string;
  active?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap text-white-1 rounded-full border-1 lg:border-2 px-2 py-0.75 text-[12px] font-normal leading-none lg:px-4.5 lg:py-2.25 lg:text-[14px] ${
        active ? "border-main-1 bg-main-1" : "border-white-1 bg-transparent"
      }`}
    >
      {label}
    </span>
  );
}

/**
 * 운영진 목록의 미리보기 카드를 렌더링함.
 * @param props 운영진 정보와 카드 클릭 핸들러
 * @returns 운영진 미리보기 카드 버튼
 */
function StaffPreviewCard({
  member,
  onClick,
}: {
  member: StaffMember;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full rounded-[10px] bg-gray-7 p-2.5 text-left transition-colors hover:bg-gray-6 lg:p-3.75"
    >
      <div className="flex items-start gap-3 lg:gap-[26px]">
        <div className="relative h-26.75 w-22.5 overflow-hidden rounded-[5px] lg:h-60.75 lg:w-51">
          <Image
            src={member.imageSrc}
            alt={`${member.name} 사진`}
            fill
            sizes="(min-width: 1024px) 204px, 90px"
            quality={100}
            className="object-cover"
          />
        </div>

        <div className="flex flex-col lg:pt-3.25">
          <div className="flex flex-wrap items-center gap-1.75 lg:gap-3">
            {member.mainPart && <PartBadge label={member.mainPart} active />}
            {member.subParts.length > 0 && (
              <div className="flex flex-nowrap gap-1.75 lg:gap-3">
                {member.subParts.map((part) => (
                  <PartBadge key={part} label={part} />
                ))}
              </div>
            )}
          </div>

          <p className="mt-2 text-[16px] font-bold text-white-1 lg:mt-4.75 lg:text-[22px]">
            {member.name}
          </p>
          <p className="mt-2 text-[12px] font-light text-white-1 lg:mt-0.75 lg:text-[18px]">
            {member.studentInfo}
          </p>

          <ul className="mt-[12px] hidden text-[14px] font-light leading-normal text-gray-3 lg:block">
            {member.previewCareer.map((item) => (
              <li
                key={item}
                className="relative list-none pl-3 before:absolute before:left-0 before:top-2.5 before:h-1 before:w-1 before:-translate-y-1/2 before:rounded-full before:bg-gray-3"
              >
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </button>
  );
}

/**
 * 운영진 상세 정보를 보여주는 모달을 렌더링합니다.
 * 열려 있는 동안 초점을 모달 안에 두고, 닫히면 눌렀던 운영진 카드로 되돌립니다.
 * @param props 선택된 운영진 정보와 닫기 핸들러
 * @returns 운영진 상세 모달 UI
 */
function StaffDetailModal({
  member,
  onClose,
}: {
  member: StaffMember;
  onClose: () => void;
}) {
  /** 초점을 가둘 모달 영역입니다. */
  const dialogRef = useRef<HTMLDivElement | null>(null);
  /** 모달의 이름으로 읽을 운영진 이름 요소의 id입니다. */
  const titleId = useId();

  useDialogFocus({ isOpen: true, dialogRef, onEscape: onClose });

  useEffect(() => {
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = original;
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/30 p-3 lg:p-8"
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative mx-auto h-auto w-full max-w-[876px] overflow-y-auto outline-none rounded-[10px] bg-gray-7 p-4 text-white-1 lg:h-auto lg:max-h-[90vh] lg:p-10"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2 lg:gap-3">
            <p className="text-[18px] lg:text-[36px] mr-2 font-semibold leading-none">
              {member.desktopTitle}
            </p>

            {member.mainPart && <PartBadge label={member.mainPart} active />}
            <div className="flex items-center gap-2">
              {member.subParts.map((part) => (
                <PartBadge key={part} label={part} />
              ))}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="absolute right-2 top-0 h-9 w-9 text-gray-6 transition-colors hover:text-gray-5 lg:right-3 lg:top-1"
          aria-label="닫기"
        >
          <span
            className="text-[50px] font-extralight leading-none"
            aria-hidden="true"
          >
            ×
          </span>
        </button>

        <div className="mt-5 grid gap-5 lg:mt-8 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-12">
          <div className="flex lg:flex-col items-center">
            <div className="relative h-[127px] w-[90px] overflow-hidden rounded-[5px] lg:h-[243px] lg:w-[204px]">
              <Image
                src={member.imageSrc}
                alt={`${member.name} 사진`}
                fill
                sizes="(min-width: 1024px) 204px, 90px"
                quality={100}
                className="object-cover"
              />
            </div>

            <div className="ml-[15px] mt-0 lg:ml-0 leading-[1.27] lg:mt-[11px] lg:text-center">
              <p id={titleId} className="text-[16px] font-bold lg:text-[32px]">
                {member.name}
              </p>
              <p className="mt-[8px] text-[14px] font-light lg:mt-[6px] lg:text-[20px]">
                {member.studentInfo}
              </p>
              <div className="mt-3 text-[12px] text-light text-gray-3 lg:mt-[22px] lg:text-[18px]">
                {member.majors &&
                  member.majors.map((major) => <p key={major}>{major}</p>)}
              </div>
            </div>
          </div>

          <div className="leading-[1.27] space-y-3 lg:space-y-6.5">
            <section>
              <h3 className="mt-1.5 text-[16px] font-bold lg:mt-0 lg:text-[24px]">
                Connect
              </h3>
              <a
                href={`mailto:${member.contact}`}
                className="mt-1.25 ml-2.5 inline-block text-[14px] text-gray-3 underline decoration-gray-3 underline-offset-1 lg:underline-offset-2 lg:mt-1.75 lg:ml-0 lg:text-[20px]"
              >
                {member.contact}
              </a>
            </section>

            <section>
              <h3 className="text-[16px] font-bold lg:text-[24px]">Career</h3>
              <ul className="mt-1.25 ml-2.5 leading-normal text-[14px] text-light text-gray-2 lg:mt-2 lg:ml-0 lg:text-[20px]">
                {member.career.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>

            <section>
              <h3 className="text-[16px] font-bold lg:text-[24px]">Project</h3>
              <ul className="mt-1.25 ml-2.5 leading-normal text-[14px] text-gray-3 text-light lg:mt-2 lg:ml-0 lg:text-[20px]">
                {member.projects &&
                  member.projects.map((item) => (
                    <li key={item} className="break-keep">
                      {item}
                    </li>
                  ))}
              </ul>
            </section>
          </div>
        </div>

        <div className="mt-6 rounded-[10px] bg-gray-6 px-3 py-2.5 text-center lg:mt-13 lg:px-4.25 lg:py-3.5">
          <div className="flex items-stretch justify-between text-white-1">
            <Image
              src="/icons/double-quotes.svg"
              alt='"'
              width={33}
              height={25}
              className="h-3 lg:h-6.25 w-4 lg:w-8.25 self-start"
              aria-hidden="true"
            />
            <span className="text-center text-[14px] font-medium text-white-1 lg:text-[24px]">
              <span className="hidden lg:inline break-normal whitespace-normal">
                {member.quoteMobile ?? member.quote}
              </span>
              <span
                className="lg:hidden whitespace-pre-line break-words whitespace-normal"
                aria-hidden="true"
              >
                {member.quoteMobile ?? member.quote}
              </span>
            </span>
            <Image
              src="/icons/double-quotes.svg"
              alt='"'
              width={33}
              height={25}
              className="h-3 lg:h-6.25 w-4 lg:w-8.25 rotate-180 self-end"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * 운영진 소개 페이지를 렌더링합니다.
 * @returns 운영진 목록 및 상세 모달
 */
export default function StaffPage() {
  const [selectedMember, setSelectedMember] = useState<StaffMember | null>(
    null,
  );

  return (
    <section className="bg-background py-8 lg:py-30.75">
      <div className="mx-auto w-full px-6">
        <div className="flex flex-col text-center gap-4.75 mb-8.75 lg:mb-21.5 lg:gap-10.25 text-white-1 leading-[1.27]">
          <h2 className="font-bold text-[22px] lg:text-[40px]">
            Management Team
          </h2>
          <p className="font-medium text-[16px] lg:text-[24px]">
            <span className="hidden lg:inline">
              멋쟁이사자처럼 삼육대학교의{" "}
              <span className="text-main-3">14기 운영진</span>을 소개합니다.
            </span>
            <span className="lg:hidden">
              멋쟁이사자처럼 삼육대학교의
              <br />
              <span className="text-main-3">14기 운영진</span>을 소개합니다.
            </span>
          </p>
        </div>
        {StaffParts.map((part) => {
          const isLeaderPart = part === "LEADER";

          return (
            <div key={part} className="mb-8 lg:mb-32.75">
              <div className="mx-auto w-full lg:w-[min(1564px,calc(100vw-48px))]">
                <h2 className="mb-2.5 ml-2.5 text-[16px] font-bold text-white-1 lg:ml-[36px] lg:mb-[21px] lg:text-[32px]">
                  {part}
                </h2>
                <div
                  className={`flex flex-col gap-[20px] lg:flex-row lg:flex-nowrap ${
                    isLeaderPart ? "lg:justify-start" : "lg:justify-center"
                  }`}
                >
                  {STAFF_MEMBERS.filter(
                    (member) => member.teamLabel === part,
                  ).map((member) => (
                    <div
                      key={member.contact}
                      className={`w-full ${
                        isLeaderPart
                          ? "lg:w-[min(580px,calc(100vw-48px))]"
                          : "lg:w-[min(508px,calc((100vw-88px)/3))]"
                      }`}
                    >
                      <StaffPreviewCard
                        member={member}
                        onClick={() => setSelectedMember(member)}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {selectedMember && (
        <StaffDetailModal
          member={selectedMember}
          onClose={() => setSelectedMember(null)}
        />
      )}
    </section>
  );
}
