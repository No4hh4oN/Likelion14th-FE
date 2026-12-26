"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import DetailAttachmentList from "../components/DetailAttachmentList";
import {
  buildCommonSpaceHref,
  buildCommonSpaceMaterialDetailHref,
} from "../config";
import NoticeCommentsSection from "../components/NoticeCommentsSection";
import { commonSpaceMaterialApiDataSource } from "../materials/source";
import type {
  CommonSpaceMaterialCommentCreateRequest,
  CommonSpaceMaterialDetailItem,
  CommonSpaceMaterialListItem,
  CommonSpaceMaterialLoadState,
} from "../materials/types";
import type { CommonSpacePartId } from "../types";

type MaterialDetailSectionProps = {
  partId: CommonSpacePartId;
  materialId: number;
};

/**
 * 세션 자료 상세 날짜 문자열을 화면용 형식으로 변환한다.
 */
function formatMaterialDateTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");

  return `${year}. ${month}. ${day}. ${hours}:${minutes}`;
}

/**
 * 세션 자료 상세 섹션에 필요한 상세/목록 데이터를 함께 불러온다.
 */
async function getMaterialDetailSectionData(
  materialId: number,
  partId: CommonSpacePartId,
) {
  const [detailResponse, listResponse] = await Promise.all([
    commonSpaceMaterialApiDataSource.getDetail(materialId),
    commonSpaceMaterialApiDataSource.getList({
      partId,
      page: 0,
      size: 100,
    }),
  ]);

  return {
    materialDetail: detailResponse,
    materialItems: listResponse.items,
  };
}

/**
 * 세션 자료 상세 섹션을 렌더링한다.
 * 다른 글로 이동하면 새로 마운트해 이전 글에서 늦게 끝난 댓글 등록과 조회가 새 화면을 덮지 않게 한다.
 */
export default function MaterialDetailSection(props: MaterialDetailSectionProps) {
  return (
    <MaterialDetailContent key={`${props.partId}:${props.materialId}`} {...props} />
  );
}

/**
 * 세션 자료 한 건의 상세 레이아웃을 렌더링한다.
 */
function MaterialDetailContent({
  partId,
  materialId,
}: MaterialDetailSectionProps) {
  /**
   * 현재 세션 자료 상세 데이터다.
   */
  const [materialDetail, setMaterialDetail] =
    useState<CommonSpaceMaterialDetailItem | null>(null);

  /**
   * 이전/다음 글 계산에 사용할 목록 데이터다.
   */
  const [materialItems, setMaterialItems] = useState<
    CommonSpaceMaterialListItem[]
  >([]);

  /**
   * 세션 자료 상세 로드 상태다.
   */
  const [loadState, setLoadState] =
    useState<CommonSpaceMaterialLoadState>("idle");

  useEffect(() => {
    let isMounted = true;

    async function loadMaterialDetail() {
      setLoadState("loading");

      try {
        const nextSectionData = await getMaterialDetailSectionData(
          materialId,
          partId,
        );

        if (!isMounted) {
          return;
        }

        setMaterialDetail(nextSectionData.materialDetail);
        setMaterialItems(nextSectionData.materialItems);
        setLoadState(nextSectionData.materialDetail ? "success" : "empty");
      } catch {
        if (!isMounted) {
          return;
        }

        setMaterialDetail(null);
        setMaterialItems([]);
        setLoadState("error");
      }
    }

    loadMaterialDetail();

    return () => {
      isMounted = false;
    };
  }, [materialId, partId]);

  /**
   * 댓글을 등록한다. 등록 실패만 호출자에게 전달한다.
   *
   * @param payload 댓글 본문과 첨부 이미지
   */
  async function handleSubmitComment(
    payload: CommonSpaceMaterialCommentCreateRequest,
  ) {
    await commonSpaceMaterialApiDataSource.createComment(materialId, payload);
  }

  /**
   * 댓글이 등록된 뒤 상세와 목록을 다시 조회한다. 등록 실패와 섞이지 않도록 따로 호출한다.
   */
  async function handleRefreshComments() {
    const nextSectionData = await getMaterialDetailSectionData(
      materialId,
      partId,
    );
    setMaterialDetail(nextSectionData.materialDetail);
    setMaterialItems(nextSectionData.materialItems);
    setLoadState(nextSectionData.materialDetail ? "success" : "empty");
  }

  /**
   * 현재 자료의 목록 내 위치다.
   */
  const currentMaterialIndex = materialItems.findIndex(
    (item) => item.id === materialId,
  );

  /**
   * 이전 글 데이터다.
   */
  const previousMaterial =
    currentMaterialIndex > 0 ? materialItems[currentMaterialIndex - 1] : null;

  /**
   * 다음 글 데이터다.
   */
  const nextMaterial =
    currentMaterialIndex >= 0 && currentMaterialIndex < materialItems.length - 1
      ? materialItems[currentMaterialIndex + 1]
      : null;

  if (loadState === "loading" || loadState === "idle") {
    return (
      <section className="pb-16">
        <div className="rounded-[18px] border border-gray-6 bg-[#202329] px-6 py-14 text-center">
          <p className="text-[18px] font-medium text-gray-3">
            세션 자료 상세를 불러오는 중입니다.
          </p>
        </div>
      </section>
    );
  }

  if (loadState === "error" || !materialDetail) {
    return (
      <section className="pb-16">
        <div className="flex justify-end">
          <Link
            href={buildCommonSpaceHref(partId, "materials")}
            className="rounded-[8px] bg-main-1 px-5 py-3 text-[14px] font-semibold text-white-1"
          >
            목록 보기
          </Link>
        </div>
        <div className="mt-6 rounded-[18px] border border-gray-6 bg-[#202329] px-6 py-14 text-center">
          <p className="text-[18px] font-medium text-gray-3">
            세션 자료 상세를 불러오지 못했습니다.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="pb-16">
      <div className="flex justify-end">
        <Link
          href={buildCommonSpaceHref(partId, "materials")}
          className="rounded-[10px] bg-main-1 px-5 py-3 text-[14px] font-semibold text-white-1 sm:rounded-[12px] sm:px-8 sm:py-4 sm:text-[16px] lg:rounded-[14px] lg:px-12.5 lg:py-6.5 lg:text-[20px] lg:font-bold"
        >
          목록 보기
        </Link>
      </div>

      <article className="mt-6 w-full rounded-[22px] bg-gray-7 px-4 py-8 leading-[1.27] text-white-1 sm:mt-8 sm:rounded-[24px] sm:px-6 sm:py-10 lg:mt-14 lg:rounded-[28px] lg:px-12 lg:py-20 xl:px-19.5 xl:py-28">
        <h2 className="text-[28px] font-semibold leading-[1.3] text-white-1 sm:text-[30px] lg:text-[34px]">
          {materialDetail.title}
        </h2>

        <div className="mt-6 flex flex-wrap items-center gap-4 sm:mt-7">
          <Image
            src={materialDetail.profileImageSrc ?? "/images/defaultProf.webp"}
            alt={
              materialDetail.profileImageAlt ?? "세션 자료 작성자 프로필 사진"
            }
            width={48}
            height={48}
            className="h-12 w-12 shrink-0 rounded-full object-cover"
          />
          <div className="flex flex-col gap-1">
            <p className="text-[16px] font-semibold text-white-1">
              {materialDetail.authorName ?? "운영진"}
            </p>
            <p className="text-[14px] text-gray-3">
              {materialDetail.authorDescription ?? "멋쟁이사자처럼 삼육대학교"}
            </p>
            <p className="text-[13px] text-gray-4">
              {formatMaterialDateTime(materialDetail.createdAt)}
            </p>
          </div>
        </div>

        <div className="my-10 h-px w-full bg-gray-4 sm:my-12 lg:my-15" />

        <div className="mt-8 space-y-6 sm:space-y-7">
          {materialDetail.bodyImageSrc ? (
            <div className="overflow-hidden">
              <Image
                src={materialDetail.bodyImageSrc}
                alt={materialDetail.bodyImageAlt ?? "세션 자료 본문 이미지"}
                width={920}
                height={520}
                quality={90}
                className="h-auto max-h-[520px] w-auto max-w-full object-contain"
              />
            </div>
          ) : null}

          <div className="whitespace-pre-line text-[15px] leading-[1.6] text-white-1 sm:text-[16px]">
            {materialDetail.content}
          </div>
        </div>

        {materialDetail.attachments.length > 0 ? (
          <>
            <DetailAttachmentList
              attachments={materialDetail.attachments}
              className="mt-8"
            />
          </>
        ) : null}

        <div className="my-10 h-px w-full bg-gray-4 sm:my-12 lg:my-15" />

        <NoticeCommentsSection
          key={`material-comments-${materialId}`}
          noticeId={materialId}
          canWriteComment
          initialComments={materialDetail.comments}
          onSubmitComment={handleSubmitComment}
          onRefreshComments={handleRefreshComments}
        />

        <div className="mt-10 grid gap-4 md:grid-cols-2 lg:mt-29">
          <div className="space-y-4 sm:space-y-6">
            <div className="flex items-center gap-3">
              <Image
                src="/icons/right.svg"
                alt=">"
                width={7}
                height={14}
                className="w-[7px] rotate-180"
              />
              <p className="text-[16px] font-bold text-white-1">이전 글</p>
            </div>
            {previousMaterial ? (
              <Link
                href={buildCommonSpaceMaterialDetailHref(
                  partId,
                  previousMaterial.id,
                )}
                className="block truncate rounded-[14px] bg-gray-6 px-4 py-6 text-[16px] font-medium text-white-1 transition-shadow hover:shadow-[0_0_6px_#828797] sm:px-5 sm:py-8 sm:text-[18px]"
              >
                {previousMaterial.title}
              </Link>
            ) : (
              <div className="rounded-[14px] bg-gray-6 px-4 py-6 text-center text-[16px] text-gray-4 sm:px-5 sm:py-8 sm:text-[18px]">
                이전 글이 없습니다.
              </div>
            )}
          </div>

          <div className="space-y-4 sm:space-y-6">
            <div className="flex items-center justify-end gap-3">
              <p className="text-[16px] font-bold text-white-1">다음 글</p>
              <Image
                src="/icons/right.svg"
                alt=">"
                width={7}
                height={14}
                className="w-[7px]"
              />
            </div>
            {nextMaterial ? (
              <Link
                href={buildCommonSpaceMaterialDetailHref(
                  partId,
                  nextMaterial.id,
                )}
                className="block truncate rounded-[14px] bg-gray-6 px-4 py-6 text-right text-[16px] font-medium text-white-1 transition-shadow hover:shadow-[0_0_6px_#828797] sm:px-5 sm:py-8 sm:text-[18px]"
              >
                {nextMaterial.title}
              </Link>
            ) : (
              <div className="rounded-[14px] bg-gray-6 px-4 py-6 text-center text-[16px] text-gray-4 sm:px-5 sm:py-8 sm:text-[18px]">
                다음 글이 없습니다.
              </div>
            )}
          </div>
        </div>
      </article>
    </section>
  );
}
