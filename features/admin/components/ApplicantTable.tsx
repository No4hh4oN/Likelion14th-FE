import { formatEnrollmentLabel, formatPartLabel } from "@/lib/memberLabels";
import type { AdminApplicationListResponse } from "../type";

function formatDateTime(value?: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";

  return new Intl.DateTimeFormat("ko-KR", {
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  }).format(date);
}

function formatSubmittedAtByStatus(status?: string | null, submittedAt?: string | null) {
  const normalizedStatus = status?.toUpperCase?.() ?? "";
  if (normalizedStatus === "DRAFT") {
    return "임시저장됨";
  }
  return formatDateTime(submittedAt);
}

type ApplicantTableProps = {
  result: AdminApplicationListResponse;
  isLoading: boolean;
  hasRecruitmentId: boolean;
  selectedApplicationId?: number | null;
  compact?: boolean;
  onSelectApplication?: (applicationId: number) => void;
};

/**
 * 서류 지원자 목록 표입니다. 상세 패널이 열려 폭이 좁으면 compact로 일부 열을 숨깁니다.
 */
export default function ApplicantTable({
  result,
  isLoading,
  hasRecruitmentId,
  selectedApplicationId,
  compact = false,
  onSelectApplication,
}: ApplicantTableProps) {
  const columnCount = compact ? 3 : 7;

  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-[#4a4f5b]">
      <table className="w-full table-fixed text-center text-sm">
        <thead className="bg-[#343843] text-gray-2">
          <tr className="[&>th]:px-2 [&>th]:py-3">
            {!compact && <th className="w-[70px]">No.</th>}
            {!compact && <th>학과</th>}
            <th className="w-[90px]">학번</th>
            <th className="w-[140px]">파트</th>
            {!compact && <th className="w-[120px]">학적</th>}
            {!compact && <th className="w-[180px]">지원일시</th>}
            <th className="w-[90px]">점수</th>
          </tr>
        </thead>
        <tbody className="bg-[#2d3037] text-gray-1">
          {isLoading && (
            <tr>
              <td colSpan={columnCount} className="px-3 py-12 text-gray-4">
                불러오는 중...
              </td>
            </tr>
          )}

          {!isLoading && result.items.length === 0 && hasRecruitmentId && (
            <tr>
              <td colSpan={columnCount} className="px-3 py-12 text-gray-4">
                조회된 지원자가 없습니다.
              </td>
            </tr>
          )}

          {!isLoading &&
            result.items.map((item, index) => (
              <tr
                key={item.applicationId}
                onClick={() => onSelectApplication?.(item.applicationId)}
              className={`border-t border-[#4b4f59] [&>td]:px-2 [&>td]:py-3 cursor-pointer transition-colors ${
                  selectedApplicationId === item.applicationId
                    ? "bg-[#3a404d]"
                    : "hover:bg-[#3a3f49]"
                }`}
              >
                {!compact && <td>{result.page.page * result.page.size + index + 1}</td>}
                {!compact && <td className="truncate px-3 text-left">{item.department}</td>}
                <td>
                  {/* 행의 마우스 클릭과 겹쳐 상세가 두 번 열리지 않도록 이벤트 전파를 막습니다. */}
                  <button
                    type="button"
                    aria-label="지원자 상세 보기"
                    aria-describedby={`applicant-${item.applicationId}-student-no applicant-${item.applicationId}-part applicant-${item.applicationId}-id`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelectApplication?.(item.applicationId);
                    }}
                    className="cursor-pointer rounded px-1 outline-offset-2 focus-visible:outline-2 focus-visible:outline-main-1"
                  >
                    <span id={`applicant-${item.applicationId}-student-no`}>
                      {item.studentNoPrefix || "-"}
                    </span>
                  </button>
                </td>
                <td>
                  <span id={`applicant-${item.applicationId}-part`}>
                    {formatPartLabel(item.applyPart, "korean")}
                  </span>
                  {/* 학번과 파트가 같은 지원자도 구분되도록 상세 버튼의 설명으로만 읽습니다. */}
                  <span id={`applicant-${item.applicationId}-id`} hidden>
                    지원서 ID {item.applicationId}
                  </span>
                </td>
                {!compact && (
                  <td>
                    {item.grade}학년 {formatEnrollmentLabel(item.enrollment)}
                  </td>
                )}
                {!compact && (
                  <td>{formatSubmittedAtByStatus(item.status, item.submittedAt)}</td>
                )}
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
