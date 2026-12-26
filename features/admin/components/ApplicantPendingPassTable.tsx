import { formatPartLabel } from "@/lib/memberLabels";
import type { AdminDocumentPendingPassListResponse } from "../type";

type ApplicantPendingPassTableProps = {
  result: AdminDocumentPendingPassListResponse;
  isLoading: boolean;
  hasRecruitmentId: boolean;
  selectedApplicationId?: number | null;
  compact?: boolean;
  onSelectApplication?: (applicationId: number) => void;
};

/**
 * 서류 예비 합격자 목록 표입니다. 상세 패널이 열려 폭이 좁으면 compact로 일부 열을 숨깁니다.
 */
export default function ApplicantPendingPassTable({
  result,
  isLoading,
  hasRecruitmentId,
  selectedApplicationId,
  compact = false,
  onSelectApplication,
}: ApplicantPendingPassTableProps) {
  const columnCount = compact ? 3 : 4;

  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-[#4a4f5b]">
      <table className="w-full table-fixed text-center text-sm">
        <thead className="bg-[#343843] text-gray-2">
          <tr className="[&>th]:px-2 [&>th]:py-3">
            {!compact && <th className="w-[70px]">No.</th>}
            <th className="w-[120px]">지원서 ID</th>
            <th>파트</th>
            <th className="w-[120px]">서류 평균</th>
          </tr>
        </thead>
        <tbody className="bg-[#2d3037] text-gray-1">
          {isLoading && (
            <tr>
              <td colSpan={columnCount} className="px-3 py-12 text-gray-4">
                불러오는 중입니다.
              </td>
            </tr>
          )}

          {!isLoading && result.items.length === 0 && hasRecruitmentId && (
            <tr>
              <td colSpan={columnCount} className="px-3 py-12 text-gray-4">
                조회된 서류 예비 합격자가 없습니다.
              </td>
            </tr>
          )}

          {!isLoading &&
            result.items.map((item, index) => (
              <tr
                key={item.applicationId}
                onClick={() => onSelectApplication?.(item.applicationId)}
                className={`cursor-pointer border-t border-[#4b4f59] transition-colors [&>td]:px-2 [&>td]:py-3 ${
                  selectedApplicationId === item.applicationId
                    ? "bg-[#3a404d]"
                    : "hover:bg-[#3a3f49]"
                }`}
              >
                {!compact && <td>{result.page.page * result.page.size + index + 1}</td>}
                <td>
                  {/* 행의 마우스 클릭과 겹쳐 상세가 두 번 열리지 않도록 이벤트 전파를 막습니다. */}
                  <button
                    type="button"
                    aria-label="지원자 상세 보기"
                    aria-describedby={`applicant-${item.applicationId}-id applicant-${item.applicationId}-part`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelectApplication?.(item.applicationId);
                    }}
                    className="cursor-pointer rounded px-1 outline-offset-2 focus-visible:outline-2 focus-visible:outline-main-1"
                  >
                    <span id={`applicant-${item.applicationId}-id`}>
                      {item.applicationId}
                    </span>
                  </button>
                </td>
                <td id={`applicant-${item.applicationId}-part`}>
                  {formatPartLabel(item.applyPart, "spaced")}
                </td>
                <td>
                  {typeof item.docAvgScore === "number"
                    ? item.docAvgScore.toFixed(1)
                    : "-"}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}
