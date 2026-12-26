import type { ApplyPartKey } from "./types";

/**
 * 최종 제출을 막는 포트폴리오 입력 문제입니다.
 * - invalidUrl: 입력한 링크가 올바른 http(s) 주소가 아님(모든 파트 공통)
 * - missing: 포트폴리오가 필수인 지원자가 파일과 링크를 모두 비움
 */
export type PortfolioError = "invalidUrl" | "missing";

/**
 * 포트폴리오 제출 조건을 판정할 때 필요한 지원서 입력값입니다.
 */
type PortfolioInput = {
  /** 선택한 지원 파트 */
  applyPart: ApplyPartKey;
  /** 지원자가 신입생 면제 항목을 체크했는지 여부 */
  isFreshmanExempt: boolean;
  /** 입력한 포트폴리오 링크 원문 */
  portfolioUrl: string;
  /** 현재 지원서에 첨부된 포트폴리오 파일 수 */
  fileCount: number;
};

/**
 * 포트폴리오 영역에 표시하는 운영진 확정 안내 문구입니다.
 */
export const portfolioErrorMessages: Record<PortfolioError, string> = {
  invalidUrl:
    "포트폴리오 링크는 http:// 또는 https://로 시작하는 올바른 주소로 입력해 주세요.",
  missing:
    "기획/디자인 파트는 포트폴리오 파일 또는 링크를 1개 이상 등록해 주세요. 신입생인 경우 면제 항목을 체크해 주세요.",
};

/**
 * 포트폴리오 제출이 필수인 파트인지 판정합니다. 신입생 면제는 이 파트에만 적용합니다.
 *
 * @param applyPart 선택한 지원 파트
 * @returns 기획/디자인 파트이면 true
 */
export const isPortfolioRequiredPart = (applyPart: ApplyPartKey) =>
  applyPart === "PM_DESIGN";

/**
 * 심사자가 열어 볼 수 있는 http(s) 주소인지 검증합니다.
 * `new URL`은 `https:host`처럼 슬래시가 빠지거나 공백이 섞인 값도 보정해 통과시키므로 원문 형식을 먼저 확인합니다.
 *
 * @param value 입력한 링크. 앞뒤 공백은 저장할 때 제거되므로 무시합니다.
 * @returns `http://` 또는 `https://`로 시작하고 호스트가 있는 주소이면 true
 */
export const isValidPortfolioUrl = (value: string) => {
  const trimmed = value.trim();
  if (!/^https?:\/\/[^\s/]\S*$/i.test(trimmed)) {
    return false;
  }

  try {
    return new URL(trimmed).hostname.length > 0;
  } catch {
    return false;
  }
};

/**
 * 포트폴리오 때문에 최종 제출을 막아야 하는지 판정합니다.
 * 잘못된 링크는 파일 첨부나 신입생 면제 여부와 관계없이 그대로 저장되므로 필수 여부보다 먼저 확인합니다.
 *
 * @param input 파트, 면제 여부, 링크, 첨부 파일 수
 * @returns 제출을 막는 문제. 제출할 수 있으면 null
 */
export const getPortfolioError = ({
  applyPart,
  isFreshmanExempt,
  portfolioUrl,
  fileCount,
}: PortfolioInput): PortfolioError | null => {
  const hasUrl = portfolioUrl.trim().length > 0;

  if (hasUrl && !isValidPortfolioUrl(portfolioUrl)) {
    return "invalidUrl";
  }

  if (
    isPortfolioRequiredPart(applyPart) &&
    !isFreshmanExempt &&
    !hasUrl &&
    fileCount === 0
  ) {
    return "missing";
  }

  return null;
};
