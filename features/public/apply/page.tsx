"use client";

import {
  ChangeEvent,
  ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { isDocumentOpenPhase } from "@/features/public/recruitmentPhase";
import { AUTH_CHANGED_EVENT, getAccessToken } from "@/lib/axios";
import { getUploadErrorMessage, validateUploadFiles } from "@/lib/uploadValidation";
import {
  createApplicationDraft,
  getActiveRecruitment,
  getApplicationDetail,
  getApplications,
  getDocumentQuestions,
  submitApplication,
  updateApplicationDraft,
  updateSubmittedApplication,
  uploadApplicationFile,
} from "./api";
import {
  createPortfolioUploadTargets,
  PORTFOLIO_UPLOAD_RULE,
  uploadPortfolioTargets,
  type FailedPortfolioUpload,
  type PortfolioUploadTarget,
} from "./portfolioUpload";
import {
  getPortfolioError,
  isPortfolioRequiredPart,
  portfolioErrorMessages,
} from "./portfolioValidation";
import SubmitConfirmDialog from "./SubmitConfirmDialog";
import type {
  ActiveRecruitmentResponse,
  ApplicationStatus,
  ApplyAnswerPayload,
  ApplyPartKey,
  ApplyPageStatus,
  DocumentQuestion,
  DocumentQuestionCategory,
} from "./types";

/** 지원 파트 식별자 타입 */
type PartKey = "front-end" | "back-end" | "ai-ml" | "pm-design";
type QuestionItem = Pick<DocumentQuestion, "questionId" | "content">;
type PartQuestionMap = Record<PartKey, QuestionItem[]>;
type PartAnswerMap = Record<PartKey, string[]>;
type UploadedPortfolioFile = {
  fileId: number;
  originalName: string;
};

/** 파트 선택 버튼 라벨 매핑 */
const partLabels: Record<PartKey, string> = {
  "front-end": "FRONT-END",
  "back-end": "BACK-END",
  "ai-ml": "AI / ML",
  "pm-design": "PM / DESIGN",
};

/**
 * 백엔드 질문 카테고리를 프론트 파트 키로 변환합니다.
 */
const categoryToPartKey: Record<
  Exclude<DocumentQuestionCategory, "COMMON">,
  PartKey
> = {
  FRONTEND: "front-end",
  BACKEND: "back-end",
  AI_ML: "ai-ml",
  PM_DESIGN: "pm-design",
};

/**
 * 프론트 파트 키를 API 파트 값으로 변환합니다.
 */
const partKeyToApplyPart: Record<PartKey, ApplyPartKey> = {
  "front-end": "FRONTEND",
  "back-end": "BACKEND",
  "ai-ml": "AI_ML",
  "pm-design": "PM_DESIGN",
};

/**
 * API 파트 값을 프론트 파트 키로 변환합니다.
 */
const applyPartToPartKey: Record<ApplyPartKey, PartKey> = {
  FRONTEND: "front-end",
  BACKEND: "back-end",
  AI_ML: "ai-ml",
  PM_DESIGN: "pm-design",
};

/**
 * 파트별 질문 배열의 초기값입니다.
 */
const emptyPartQuestionMap: PartQuestionMap = {
  "front-end": [],
  "back-end": [],
  "ai-ml": [],
  "pm-design": [],
};

/**
 * 파트별 답변 배열의 초기값입니다.
 */
const emptyPartAnswerMap: PartAnswerMap = {
  "front-end": [],
  "back-end": [],
  "ai-ml": [],
  "pm-design": [],
};

/**
 * 타임존 오프셋/UTC 접미사가 있는 날짜 문자열 패턴입니다.
 */
const kstDateTimePattern = /(Z|[+-]\d{2}:\d{2})$/;

/**
 * KST 기준으로 날짜 문자열을 파싱합니다.
 * @param value 서버에서 받은 날짜 문자열
 * @returns 파싱된 타임스탬프(ms)
 */
const parseKstDateTime = (value: string) => {
  const normalized = kstDateTimePattern.test(value) ? value : `${value}+09:00`;
  return Date.parse(normalized);
};

/**
 * 서버 상태 문자열을 지원서 화면에서 사용하는 상태로 정규화합니다.
 * @param status 서버가 내려준 상태 문자열
 * @returns 화면에서 사용하는 상태(DRAFT/SUBMITTED) 또는 null
 */
const normalizeStatus = (
  status: ApplicationStatus | string,
): ApplicationStatus | null => {
  if (status === "DRAFT" || status === "SUBMITTED") {
    return status;
  }
  return null;
};

/**
 * 서버의 파트 문자열을 화면 파트 키로 변환합니다.
 * @param part 서버 파트 문자열
 * @returns 화면 파트 키 또는 null
 */
const toPartKey = (part: ApplyPartKey | string): PartKey | null => {
  if (part in applyPartToPartKey) {
    return applyPartToPartKey[part as ApplyPartKey];
  }
  return null;
};

/**
 * 질문 본문(content)에서 텍스트/코드 영역을 분리함.
 * 백엔드에서 "질문 텍스트\n\n코드" 형태로 내려주는 포맷을 처리함.
 */
const stripCodeFence = (snippet: string) => {
  const trimmed = snippet.trim();
  const fenced = trimmed.match(/^```(?:[\w+-]+)?\n([\s\S]*?)\n?```$/);

  if (fenced) {
    return fenced[1].trimEnd();
  }

  // 백엔드가 "질문\n\n`코드`" 형태로 보내는 단일 백틱 래핑 처리
  if (trimmed.startsWith("`") && trimmed.endsWith("`") && trimmed.length >= 2) {
    return trimmed.slice(1, -1).trim();
  }

  return trimmed;
};

/**
 * 질문 본문에서 질문 텍스트와 코드 블록을 분리합니다.
 * @param content 질문 원문
 * @returns 질문 텍스트와 코드 스니펫
 */
const splitQuestionContent = (content: string) => {
  const normalized = content
    .replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n")
    .trim();
  const separatorIndex = normalized.indexOf("\n\n");

  if (separatorIndex === -1) {
    return {
      questionText: normalized,
      codeSnippet: null as string | null,
    };
  }

  const questionText = normalized.slice(0, separatorIndex).trim();
  const rawCodeSnippet = normalized.slice(separatorIndex + 2).trim();
  const codeSnippet = stripCodeFence(rawCodeSnippet);

  return {
    questionText: questionText || normalized,
    codeSnippet: codeSnippet || null,
  };
};

/**
 * 코드 스니펫이 파이썬 코드인지 단순 판별합니다.
 * @param codeSnippet 코드 문자열
 * @returns 파이썬 코드 여부
 */
const isLikelyPythonCode = (codeSnippet: string) =>
  /\b(class|def|return|for|while|if|else|break|print|len|True)\b/.test(
    codeSnippet,
  );

/**
 * 파이썬 키워드 토큰 집합
 */
const pythonKeywords = new Set([
  "class",
  "def",
  "return",
  "for",
  "in",
  "while",
  "if",
  "else",
  "break",
]);

/**
 * 파이썬 내장 함수 토큰 집합
 */
const pythonBuiltins = new Set(["len", "print"]);

/**
 * 파이썬 코드 하이라이트 대상 토큰 정규식
 */
const pythonHighlightPattern =
  /(\bclass\b|\bdef\b|\breturn\b|\bfor\b|\bin\b|\bwhile\b|\bif\b|\belse\b|\bbreak\b|\bTrue\b|\blen\b|\bprint\b|'[^']*'|"[^"]*"|\d+)/g;

/**
 * 토큰 종류에 따라 코드 색상 클래스를 반환함.
 * @param token 하이라이트할 코드 토큰
 * @returns 토큰에 대응하는 Tailwind 색상 클래스
 */
const getPythonTokenClass = (token: string) => {
  if (pythonKeywords.has(token)) return "text-[#C792EA]";
  if (pythonBuiltins.has(token)) return "text-[#82AAFF]";
  if (token === "True") return "text-[#FFCB6B]";
  if (/^['"]/.test(token)) return "text-[#C3E88D]";
  if (/^\d+$/.test(token)) return "text-[#F78C6C]";
  return "text-[#DCE6FF]";
};

/**
 * 파이썬 코드 한 줄을 토큰 단위로 분해해 하이라이트 노드로 변환함.
 * @param line 렌더링할 코드 한 줄
 * @returns 하이라이트가 적용된 React 노드 배열
 */
const renderPythonLine = (line: string): ReactNode =>
  line.split(pythonHighlightPattern).map((part, index) => {
    if (!part) return null;

    const isHighlightedToken =
      pythonKeywords.has(part) ||
      pythonBuiltins.has(part) ||
      part === "True" ||
      /^['"]/.test(part) ||
      /^\d+$/.test(part);

    if (!isHighlightedToken) {
      return <span key={`${part}-${index}`}>{part}</span>;
    }

    return (
      <span key={`${part}-${index}`} className={getPythonTokenClass(part)}>
        {part}
      </span>
    );
  });

/**
 * 질문의 코드 영역 UI를 렌더링합니다.
 * @param codeSnippet 코드 문자열
 * @param keyPrefix React key prefix
 * @returns 코드 블록 노드
 */
const renderQuestionCodeBlock = (codeSnippet: string, keyPrefix: string) => {
  const isPython = isLikelyPythonCode(codeSnippet);

  return (
    <div className="overflow-hidden rounded-[12px] border border-[#2E3E66] bg-[#0E1424] shadow-[0_10px_30px_rgba(8,12,24,0.4)]">
      <div className="flex items-center justify-between border-b border-[#2E3E66] bg-[#151E32] px-3 py-2 lg:px-4">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#FF5F56]" />
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#FFBD2E]" />
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#27C93F]" />
          <span className="ml-1 text-[11px] font-medium text-[#AEB9D6] lg:text-[12px]">
            QuestionCode
          </span>
        </div>
        <span className="rounded-full border border-[#325CA8] bg-[#11274A] px-2.5 py-0.5 text-[10px] font-semibold tracking-[0.08em] text-[#8BC1FF] lg:text-[11px]">
          {isPython ? "PYTHON" : "CODE"}
        </span>
      </div>
      <div className="overflow-x-auto p-3 lg:p-4">
        <pre className="min-w-[640px] text-[11px] leading-[1.65] text-[#DCE6FF] lg:text-[13px] lg:leading-[1.75]">
          {codeSnippet.split("\n").map((line, lineIndex) => (
            <div
              key={`${keyPrefix}-code-${lineIndex}`}
              className="grid grid-cols-[26px_1fr] gap-3"
            >
              <span className="select-none text-right text-[#62709A]">
                {lineIndex + 1}
              </span>
              <code>
                {line.length > 0
                  ? isPython
                    ? renderPythonLine(line)
                    : line
                  : " "}
              </code>
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
};

/**
 * 질문 개수에 맞는 빈 답변 배열을 생성함.
 * @param count 생성할 답변 칸 개수
 * @returns 빈 문자열 배열
 */
const createEmptyAnswers = (count: number) =>
  Array.from({ length: count }, () => "");

/**
 * 현재 로그인 계정을 구분하는 키를 반환합니다.
 * 토큰 재발급은 같은 계정으로, 로그아웃과 계정 전환은 다른 계정으로 판정하기 위해 토큰의 계정 식별자를 비교합니다.
 * 서로 다른 식별자 필드의 값이 우연히 같아도 구분되도록 필드 이름을 접두사로 붙입니다.
 * @returns `loginId:값` 형태의 계정 키. 유효한 식별자가 없는 토큰이면 `token:원문`, 로그아웃 상태면 null
 */
const getAccountKey = (): string | null => {
  /** 저장소에 있는 현재 액세스 토큰입니다. 다른 탭에서 바꾼 값도 즉시 반영됩니다. */
  const accessToken = getAccessToken();
  if (!accessToken) {
    return null;
  }

  try {
    /** JWT payload의 base64url 문자열을 atob가 읽을 수 있는 base64로 바꾼 값입니다. */
    const payload = accessToken
      .split(".")[1]
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    /** payload의 UTF-8 바이트입니다. atob 결과를 그대로 읽으면 한글 같은 비ASCII 식별자가 깨집니다. */
    const bytes = Uint8Array.from(window.atob(payload), (char) =>
      char.charCodeAt(0),
    );
    /** 백엔드 토큰에 담긴 정보입니다. 값의 타입을 보장할 수 없어 사용 전에 검사합니다. */
    const claims = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    ) as Record<string, unknown>;

    for (const field of ["loginId", "sub", "userId"]) {
      /** 계정 식별자 후보입니다. 비어 있지 않은 문자열이나 유한한 숫자만 사용합니다. */
      const value = claims[field];
      if (typeof value === "string" && value.trim()) {
        return `${field}:${value.trim()}`;
      }
      if (typeof value === "number" && Number.isFinite(value)) {
        return `${field}:${value}`;
      }
    }
  } catch {
    // 계정 정보를 읽을 수 없는 토큰은 아래에서 토큰 원문으로 비교합니다.
  }

  return `token:${accessToken}`;
};

/**
 * 질문 카드 섹션 공통 스타일 클래스
 */
const sectionCardClass =
  "rounded-[10px] bg-gray-7 px-3 py-6 shadow-[0_8px_24px_rgba(0,0,0,0.16)] lg:px-7 lg:py-12";
const MAX_PORTFOLIO_FILES = 3;
/** 성공한 파일이 하나도 없을 때 표시하는 업로드 실패 안내입니다. */
const PORTFOLIO_UPLOAD_FAILURE_MESSAGE =
  "파일 업로드에 실패했습니다. 잠시 후 다시 시도해주세요.";
/** 성공한 파일은 남아 있고 일부 파일만 실패했을 때 표시하는 확정 안내입니다. */
const PORTFOLIO_PARTIAL_FAILURE_MESSAGE =
  "일부 파일 업로드에 실패했습니다. 성공한 파일은 유지되었으며 실패한 파일만 다시 시도할 수 있습니다.";
const partQuestionGuideTextMap: Partial<Record<PartKey, string>> = {
  "front-end": `이 문제는 정답을 맞히는 것이 목적이 아닙니다.
실제로 왜 이런 일이 발생할지 자유롭게 추측하고, 본인이 프론트엔드라면 어떤 방식으로 문제를 줄일지 논리를 설명해 주세요.
정확한 기술 용어를 몰라도 괜찮습니다.`,
  "back-end": `이 문제는 정답을 맞히는 것이 목적이 아닙니다.
실제로 왜 이런 일이 발생할지 자유롭게 추측하고, 본인이 백엔드라면 어떤 방식으로 문제를 줄일지 논리를 설명해 주세요.
정확한 기술 용어를 몰라도 괜찮습니다.`,
  "ai-ml": `이 문제는 정답을 맞히는 것이 목적이 아닙니다.
코드를 읽고 어떤 점이 아쉽거나 개선될 수 있을지 자유롭게 설명해 주세요.
반드시 하나의 정답이 있는 문제는 아니며, 왜 그렇게 생각했는지 본인의 논리를 함께 적어주시면 됩니다.
정확한 기술 용어를 몰라도 괜찮습니다.`,
};

const normalizePortfolioFileName = (fileId: number, originalName?: string) => {
  const trimmed = originalName?.trim();
  if (trimmed) {
    return trimmed;
  }
  return `첨부파일-${fileId}`;
};

function ApplyPageLoadingFallback() {
  return (
    <section className="bg-background px-4 py-20 text-white lg:px-6">
      <div className="mx-auto max-w-290 rounded-[10px] bg-gray-7 px-6 py-12 text-center">
        모집 정보를 불러오는 중입니다.
      </div>
    </section>
  );
}

/**
 * 지원서 작성 페이지 본문 컴포넌트
 * @returns 지원서 작성 UI
 */
function ApplyPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedApplicationIdRaw = searchParams.get("applicationId");
  const buildResultRedirectHref = useCallback(
    (recruitmentId?: number | null) => {
      const nextSearchParams = new URLSearchParams();

      if (requestedApplicationIdRaw) {
        nextSearchParams.set("applicationId", requestedApplicationIdRaw);
      }

      if (recruitmentId) {
        nextSearchParams.set("recruitmentId", String(recruitmentId));
      }

      const queryString = nextSearchParams.toString();
      return queryString ? `/14/result?${queryString}` : "/14/result";
    },
    [requestedApplicationIdRaw],
  );
  /**
   * 공통 질문 답변 상태
   */
  const [commonAnswers, setCommonAnswers] = useState<string[]>([]);
  /**
   * 현재 선택된 지원 파트 상태
   */
  const [selectedPart, setSelectedPart] = useState<PartKey>("front-end");
  /**
   * 파트별 질문 답변 상태
   */
  const [partAnswers, setPartAnswers] =
    useState<PartAnswerMap>(emptyPartAnswerMap);
  /**
   * 포트폴리오 URL 입력 상태
   */
  const [portfolioUrl, setPortfolioUrl] = useState("");
  /**
   * 지원자가 신입생 포트폴리오 면제 대상이라고 체크했는지 여부입니다.
   * API에 저장하는 항목이 없어 지원서를 다시 불러오면 초기화되고, 제출 전에 다시 체크해야 합니다.
   */
  const [isFreshmanExempt, setIsFreshmanExempt] = useState(false);
  /**
   * 포트폴리오 오류 안내를 표시할지 여부입니다. 제출이나 수정을 시도한 뒤부터 현재 입력값 기준으로 표시합니다.
   */
  const [isPortfolioErrorShown, setIsPortfolioErrorShown] = useState(false);
  /** 포트폴리오 오류로 제출이 막혔을 때 포커스를 옮길 링크 입력란입니다. */
  const portfolioUrlInputRef = useRef<HTMLInputElement>(null);
  /**
   * 현재 지원서에 연결된 포트폴리오 파일 목록
   */
  const [uploadedPortfolioFiles, setUploadedPortfolioFiles] = useState<
    UploadedPortfolioFile[]
  >([]);
  /**
   * 업로드에 실패해 다시 시도하거나 제거할 수 있는 파일입니다. 서버에 없는 파일이므로 저장과 제출에는 포함하지 않습니다.
   */
  const [failedPortfolioFiles, setFailedPortfolioFiles] = useState<
    FailedPortfolioUpload[]
  >([]);
  /** 업로드하기 전에 제외한 파일의 안내입니다. 나머지 파일을 업로드하는 동안에도 유지합니다. */
  const [portfolioFileError, setPortfolioFileError] = useState("");
  /**
   * 현재 편집 중인 지원서 ID입니다.
   * 저장 시 이 ID의 답변 전체를 덮어쓰므로, 기존 답변 복원을 마쳤거나 이 화면에서 새로 생성한 경우에만 설정합니다.
   */
  const [applicationId, setApplicationId] = useState<number | null>(null);
  /**
   * 현재 지원서 상태입니다.
   */
  const [applicationStatus, setApplicationStatus] =
    useState<ApplicationStatus | null>(null);
  /**
   * 서버가 내려준 지원서 수정 허용 여부입니다. 화면에서는 조회 상태까지 반영한 canEditApplication을 사용합니다.
   */
  const [isEditAllowed, setIsEditAllowed] = useState(true);
  /**
   * 서버가 내려준 지원서 제출 허용 여부입니다. 화면에서는 조회 상태까지 반영한 canSubmitApplication을 사용합니다.
   */
  const [isSubmitAllowed, setIsSubmitAllowed] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  /**
   * 최종 제출 확인 모달의 표시 여부입니다. 제출 요청이 끝날 때까지 열어 두어 제출 중 내용 변경을 막습니다.
   */
  const [isSubmitConfirmOpen, setIsSubmitConfirmOpen] = useState(false);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [replaceTargetFileId, setReplaceTargetFileId] = useState<number | null>(
    null,
  );
  const replaceFileInputRef = useRef<HTMLInputElement>(null);
  const [actionMessage, setActionMessage] = useState("");
  const [actionErrorMessage, setActionErrorMessage] = useState("");
  const [activeRecruitment, setActiveRecruitment] =
    useState<ActiveRecruitmentResponse | null>(null);
  /**
   * 모집 정보와 기존 지원서 조회 결과에 따른 화면 상태입니다.
   */
  const [pageStatus, setPageStatus] = useState<ApplyPageStatus>("loading");
  /**
   * 초기 조회를 다시 실행하기 위한 재시도 횟수입니다.
   */
  const [loadAttempt, setLoadAttempt] = useState(0);
  /**
   * 가장 최근에 시작한 초기 조회의 순번입니다.
   * 재조회, 언마운트, 로그아웃, 계정 전환 때 증가하며 이전 순번의 조회와 저장 작업은 모두 중단됩니다.
   */
  const loadSequenceRef = useRef(0);
  /**
   * 현재 화면의 답변을 불러온 초기 조회의 순번입니다. 저장 작업은 이 순번이 최신일 때만 진행합니다.
   */
  const [loadedSequence, setLoadedSequence] = useState(0);
  /**
   * 가장 최근 초기 조회를 시작한 계정입니다. 로그아웃과 계정 전환을 감지하는 기준입니다.
   */
  const accountKeyRef = useRef<string | null>(null);
  /**
   * 마지막 저장·제출·업로드 작업입니다.
   * 재조회가 저장 전 답변을 읽거나 이전 저장이 새 저장보다 늦게 반영되지 않도록, 재조회는 이 작업이 끝난 뒤 시작합니다.
   */
  const pendingWriteRef = useRef<Promise<void> | null>(null);
  const [loadErrorMessage, setLoadErrorMessage] = useState("");
  const [isPartQuestionGuideOpen, setIsPartQuestionGuideOpen] = useState(false);
  const [apiCommonQuestions, setApiCommonQuestions] = useState<QuestionItem[]>(
    [],
  );
  const [apiPartQuestionMap, setApiPartQuestionMap] =
    useState<PartQuestionMap>(emptyPartQuestionMap);
  const resolvedCommonQuestions = apiCommonQuestions;
  const selectedPartQuestions = useMemo(
    () => apiPartQuestionMap[selectedPart] ?? [],
    [apiPartQuestionMap, selectedPart],
  );
  const selectedPartQuestionGuideText = partQuestionGuideTextMap[selectedPart];
  /**
   * 신규 작성임을 확인했거나 기존 답변 복원을 마쳐, 화면의 답변을 저장해도 되는 상태인지 여부입니다.
   */
  const isApplicationLoaded = pageStatus === "new" || pageStatus === "restored";
  /**
   * 현재 사용자의 지원서 수정 가능 여부입니다.
   */
  const canEditApplication = isApplicationLoaded && isEditAllowed;
  /**
   * 현재 사용자의 지원서 제출 가능 여부입니다.
   */
  const canSubmitApplication = isApplicationLoaded && isSubmitAllowed;
  /**
   * 저장/제출/파일 업로드 중 하나라도 진행 중인지 여부입니다.
   */
  const isBusy = isSaving || isSubmitting || isUploadingFile;
  const uploadedFileIds = uploadedPortfolioFiles.map((file) => file.fileId);
  const portfolioFileCount = uploadedPortfolioFiles.length;
  /**
   * 현재 지원서가 제출 완료 상태인지 여부입니다.
   */
  const isSubmitted = applicationStatus === "SUBMITTED";
  /**
   * 새로 선택할 수 있는 파일 수입니다. 다시 시도할 때 최대 개수를 넘지 않도록 실패한 파일의 자리도 남겨 둡니다.
   */
  const remainingPortfolioFileSlots = Math.max(
    0,
    MAX_PORTFOLIO_FILES - portfolioFileCount - failedPortfolioFiles.length,
  );
  /** 최대 개수를 모두 업로드했는지 여부입니다. */
  const isPortfolioUploadComplete = portfolioFileCount >= MAX_PORTFOLIO_FILES;
  const canAddMorePortfolioFiles = remainingPortfolioFileSlots > 0;
  const isPortfolioUploadDisabled =
    !canEditApplication || isBusy || !canAddMorePortfolioFiles;
  const portfolioFileSummaryText =
    portfolioFileCount > 0
      ? `${portfolioFileCount}/${MAX_PORTFOLIO_FILES}개 파일 업로드됨`
      : "포트폴리오 파일을 선택해 주세요.";
  /** 파일 선택 영역에 표시할 버튼 문구입니다. */
  const portfolioUploadButtonText = isUploadingFile
    ? "업로드 중..."
    : isPortfolioUploadComplete
      ? "업로드 완료"
      : "파일 찾기";
  /** 파일 선택 영역 아래에 표시할 허용 형식과 남은 개수입니다. */
  const portfolioUploadGuideText = isPortfolioUploadComplete
    ? `최대 ${MAX_PORTFOLIO_FILES}개 업로드를 완료했습니다.`
    : `PDF만 업로드 가능 (최대 ${MAX_PORTFOLIO_FILES}개, 남은 ${remainingPortfolioFileSlots}개)`;
  /** 포트폴리오 필수 안내와 신입생 면제 항목을 보여줄 파트인지 여부입니다. */
  const isPortfolioRequired = isPortfolioRequiredPart(
    partKeyToApplyPart[selectedPart],
  );
  /** 현재 입력값에서 제출을 막는 포트폴리오 문제입니다. 제출할 수 있으면 null입니다. */
  const portfolioError = getPortfolioError({
    applyPart: partKeyToApplyPart[selectedPart],
    isFreshmanExempt,
    portfolioUrl,
    fileCount: portfolioFileCount,
  });
  /** 최종 제출 확인 모달에 표시할 포트폴리오 링크와 파일 이름입니다. 없으면 면제 여부나 `-`를 표시합니다. */
  const portfolioSummary = [
    portfolioUrl.trim(),
    ...uploadedPortfolioFiles.map((file) => file.originalName),
  ].filter(Boolean);
  if (portfolioSummary.length === 0) {
    portfolioSummary.push(
      isPortfolioRequired ? "신입생으로 포트폴리오 제출 면제 대상입니다." : "-",
    );
  }
  /** 화면에 표시할 포트폴리오 문제입니다. 제출을 시도하기 전에는 null입니다. */
  const shownPortfolioError = isPortfolioErrorShown ? portfolioError : null;

  /**
   * 해당 순번의 조회와 그 결과로 시작한 작업을 계속 진행해도 되는지 확인합니다.
   * 다른 탭의 계정 전환은 이벤트보다 저장소에 먼저 반영되므로 현재 계정도 함께 비교합니다.
   * @param sequence 확인할 초기 조회 순번
   * @returns 재조회, 언마운트, 로그아웃, 계정 전환으로 무효화되지 않았으면 true
   */
  const isCurrentLoad = useCallback(
    (sequence: number) =>
      sequence === loadSequenceRef.current &&
      getAccountKey() === accountKeyRef.current,
    [],
  );

  /**
   * 이전 지원서나 이전 계정의 값이 다음 저장에 섞이지 않도록 편집 대상, 답변, 첨부를 모두 비웁니다.
   */
  const resetApplicationForm = useCallback(() => {
    setApplicationId(null);
    setApplicationStatus(null);
    setCommonAnswers([]);
    setPartAnswers(emptyPartAnswerMap);
    setPortfolioUrl("");
    setUploadedPortfolioFiles([]);
    setFailedPortfolioFiles([]);
    setPortfolioFileError("");
    setIsFreshmanExempt(false);
    setIsPortfolioErrorShown(false);
    setReplaceTargetFileId(null);
    setActionMessage("");
    setActionErrorMessage("");
  }, []);

  useEffect(() => {
    /**
     * 로그아웃이나 계정 전환을 감지하면 진행 중인 작업을 무효화하고 현재 계정 기준으로 다시 조회합니다.
     * 같은 계정의 토큰 재발급에서는 작성 중인 답변을 유지합니다.
     */
    const handleSessionChange = () => {
      if (getAccountKey() === accountKeyRef.current) {
        return;
      }

      loadSequenceRef.current += 1;
      resetApplicationForm();
      setPageStatus("loading");
      setLoadAttempt((prev) => prev + 1);
    };

    window.addEventListener(AUTH_CHANGED_EVENT, handleSessionChange);
    window.addEventListener("storage", handleSessionChange);
    return () => {
      window.removeEventListener(AUTH_CHANGED_EVENT, handleSessionChange);
      window.removeEventListener("storage", handleSessionChange);
    };
  }, [resetApplicationForm]);

  useEffect(() => {
    /** 이번 초기 조회의 순번입니다. */
    const loadSequence = ++loadSequenceRef.current;
    accountKeyRef.current = getAccountKey();

    /**
     * 이 조회가 여전히 최신 조회인지 확인합니다.
     * @returns 이 조회의 응답을 화면에 반영해도 되면 true
     */
    const isLatestLoad = () => isCurrentLoad(loadSequence);

    /**
     * 모집 정보, 질문, 기존 지원서 데이터를 한 번에 로드합니다.
     * 기존 지원서 조회에 실패하면 빈 폼을 열지 않고 applicationError 상태로 전환합니다.
     */
    const loadActiveRecruitment = async () => {
      const accessToken = getAccessToken();
      if (!accessToken) {
        router.replace("/auth");
        return;
      }

      setPageStatus("loading");
      setLoadErrorMessage("");
      setIsSaving(false);
      setIsSubmitting(false);
      setIsSubmitConfirmOpen(false);
      setIsUploadingFile(false);

      await pendingWriteRef.current;
      if (!isLatestLoad()) {
        return;
      }

      try {
        const recruitment = await getActiveRecruitment();
        if (!isLatestLoad()) {
          return;
        }

        if (!recruitment) {
          setActiveRecruitment(null);
          setPageStatus("empty");
          return;
        }

        setActiveRecruitment(recruitment);

        if (!isDocumentOpenPhase(recruitment.phaseType)) {
          router.replace(buildResultRedirectHref(recruitment.recruitmentId));
          return;
        }

        const start = parseKstDateTime(recruitment.startAt);
        const end = parseKstDateTime(recruitment.endAt);
        const now = Date.now();

        if (Number.isFinite(start) && Number.isFinite(end)) {
          if (now < start) {
            setPageStatus("closed");
            return;
          }

          if (now > end) {
            router.replace(buildResultRedirectHref(recruitment.recruitmentId));
            return;
          }
        }

        const questionResponse = await getDocumentQuestions(
          recruitment.recruitmentId,
        );
        if (!isLatestLoad()) {
          return;
        }

        const sortedQuestions = [...questionResponse.questions].sort(
          (a, b) => a.order - b.order,
        );

        const commonQuestionItems: QuestionItem[] = sortedQuestions
          .filter((question) => question.category === "COMMON")
          .map((question) => ({
            questionId: question.questionId,
            content: question.content,
          }));

        const groupedPartQuestions: PartQuestionMap = {
          "front-end": [],
          "back-end": [],
          "ai-ml": [],
          "pm-design": [],
        };

        sortedQuestions
          .filter((question) => question.category !== "COMMON")
          .forEach((question) => {
            const uiPart =
              categoryToPartKey[
                question.category as Exclude<DocumentQuestionCategory, "COMMON">
              ];

            if (!uiPart) {
              return;
            }

            groupedPartQuestions[uiPart].push({
              questionId: question.questionId,
              content: question.content,
            });
          });

        const firstPartWithQuestions =
          (Object.keys(groupedPartQuestions) as PartKey[]).find(
            (part) => groupedPartQuestions[part].length > 0,
          ) ?? "front-end";

        /** URL로 수정을 요청한 지원서 ID입니다. 값이 없거나 숫자가 아니면 어떤 지원서와도 일치하지 않습니다. */
        const requestedApplicationId = Number(requestedApplicationIdRaw);

        /**
         * 제출 완료 화면으로 보내야 하는 지원서인지 확인합니다.
         * @param id 현재 모집의 기존 지원서 ID
         * @param status 정규화한 지원서 상태
         * @returns 제출을 마쳤고 URL로 수정을 요청한 지원서가 아니면 true
         */
        const shouldOpenCompletePage = (
          id: number,
          status: ApplicationStatus | null,
        ) =>
          status === "SUBMITTED" &&
          !(requestedApplicationIdRaw && requestedApplicationId === id);

        /** 조회를 마친 뒤 전환할 화면 상태입니다. 기존 지원서 복원을 마친 경우에만 restored로 바꿉니다. */
        let nextPageStatus: ApplyPageStatus = "new";
        let nextSelectedPart = firstPartWithQuestions;
        let nextApplicationId: number | null = null;
        let nextApplicationStatus: ApplicationStatus | null = null;
        let nextCanEditApplication = true;
        let nextCanSubmitApplication = true;
        let nextPortfolioUrl = "";
        let nextUploadedPortfolioFiles: UploadedPortfolioFile[] = [];
        let nextCommonAnswers = createEmptyAnswers(commonQuestionItems.length);
        let nextPartAnswers: PartAnswerMap = {
          "front-end": createEmptyAnswers(
            groupedPartQuestions["front-end"].length,
          ),
          "back-end": createEmptyAnswers(
            groupedPartQuestions["back-end"].length,
          ),
          "ai-ml": createEmptyAnswers(groupedPartQuestions["ai-ml"].length),
          "pm-design": createEmptyAnswers(
            groupedPartQuestions["pm-design"].length,
          ),
        };

        try {
          const applicationList = await getApplications();
          if (!isLatestLoad()) {
            return;
          }

          const existingApplication = applicationList.items.find(
            (item) => item.recruitmentId === recruitment.recruitmentId,
          );

          if (existingApplication) {
            nextApplicationStatus = normalizeStatus(existingApplication.status);

            // 완료 화면 이동에는 답변이 필요 없으므로 상세 조회 성공 여부와 무관하게 이동합니다.
            if (
              shouldOpenCompletePage(
                existingApplication.applicationId,
                nextApplicationStatus,
              )
            ) {
              router.replace(
                `/14/apply/complete?applicationId=${existingApplication.applicationId}`,
              );
              return;
            }

            nextCanEditApplication =
              typeof existingApplication.canEdit === "boolean"
                ? existingApplication.canEdit
                : true;
            nextCanSubmitApplication =
              typeof existingApplication.canSubmit === "boolean"
                ? existingApplication.canSubmit
                : true;

            const detail = await getApplicationDetail(
              existingApplication.applicationId,
            );
            if (!isLatestLoad()) {
              return;
            }

            const detailPart = toPartKey(detail.applyPart);
            if (detailPart) {
              nextSelectedPart = detailPart;
            }

            nextPortfolioUrl = detail.portfolioUrl ?? "";
            nextUploadedPortfolioFiles = detail.files.map((file) => ({
              fileId: file.fileId,
              originalName: normalizePortfolioFileName(
                file.fileId,
                file.originalName,
              ),
            }));

            const answerByQuestionId = new Map(
              detail.answers.map((item) => [item.questionId, item.answer]),
            );

            nextCommonAnswers = commonQuestionItems.map(
              (item) => answerByQuestionId.get(item.questionId) ?? "",
            );

            nextPartAnswers = {
              "front-end": groupedPartQuestions["front-end"].map(
                (item) => answerByQuestionId.get(item.questionId) ?? "",
              ),
              "back-end": groupedPartQuestions["back-end"].map(
                (item) => answerByQuestionId.get(item.questionId) ?? "",
              ),
              "ai-ml": groupedPartQuestions["ai-ml"].map(
                (item) => answerByQuestionId.get(item.questionId) ?? "",
              ),
              "pm-design": groupedPartQuestions["pm-design"].map(
                (item) => answerByQuestionId.get(item.questionId) ?? "",
              ),
            };

            const detailStatus = normalizeStatus(detail.status);
            if (detailStatus) {
              nextApplicationStatus = detailStatus;
            }

            nextApplicationId = existingApplication.applicationId;
            nextPageStatus = "restored";
          }
        } catch {
          if (!isLatestLoad()) {
            return;
          }
          // 기존 지원서 유무나 답변을 확인하지 못했으므로, 빈 답변이 저장되지 않도록 폼을 열지 않습니다.
          resetApplicationForm();
          setPageStatus("applicationError");
          return;
        }

        setSelectedPart(nextSelectedPart);
        setApiCommonQuestions(commonQuestionItems);
        setApiPartQuestionMap(groupedPartQuestions);
        setCommonAnswers(nextCommonAnswers);
        setPartAnswers(nextPartAnswers);
        setPortfolioUrl(nextPortfolioUrl);
        setUploadedPortfolioFiles(nextUploadedPortfolioFiles);
        setFailedPortfolioFiles([]);
        setPortfolioFileError("");
        setIsFreshmanExempt(false);
        setIsPortfolioErrorShown(false);
        setApplicationId(nextApplicationId);
        setApplicationStatus(nextApplicationStatus);
        setIsEditAllowed(nextCanEditApplication);
        setIsSubmitAllowed(nextCanSubmitApplication);
        setActionMessage("");
        setActionErrorMessage("");

        if (
          nextApplicationId &&
          shouldOpenCompletePage(nextApplicationId, nextApplicationStatus)
        ) {
          router.replace(
            `/14/apply/complete?applicationId=${nextApplicationId}`,
          );
          return;
        }

        setLoadedSequence(loadSequence);
        setPageStatus(nextPageStatus);
      } catch {
        if (!isLatestLoad()) {
          return;
        }
        setPageStatus("error");
        setLoadErrorMessage(
          "모집 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
        );
      }
    };

    void loadActiveRecruitment();

    return () => {
      loadSequenceRef.current += 1;
    };
  }, [
    buildResultRedirectHref,
    isCurrentLoad,
    loadAttempt,
    requestedApplicationIdRaw,
    resetApplicationForm,
    router,
  ]);

  useEffect(() => {
    setIsPartQuestionGuideOpen(false);
  }, [selectedPart]);

  /**
   * 공통 질문 답변 값을 갱신함.
   * @param index 질문 인덱스
   * @param value 변경된 입력값
   */
  const onChangeCommonAnswer = (index: number, value: string) => {
    setCommonAnswers((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  };

  /**
   * 현재 선택된 파트 질문 답변 값을 갱신함.
   * @param index 질문 인덱스
   * @param value 변경된 입력값
   */
  const onChangePartAnswer = (index: number, value: string) => {
    setPartAnswers((prev) => ({
      ...prev,
      [selectedPart]: prev[selectedPart].map((answer, idx) =>
        idx === index ? value : answer,
      ),
    }));
  };

  /**
   * 현재 화면의 공통/파트 답변을 API 전송용 배열로 생성합니다.
   * @returns questionId 기반 답변 배열
   */
  const buildDraftAnswers = (): ApplyAnswerPayload[] => {
    const commonAnswerPayload = resolvedCommonQuestions.map(
      (question, index) => ({
        questionId: question.questionId,
        answer: commonAnswers[index] ?? "",
      }),
    );

    const partAnswerPayload = selectedPartQuestions.map((question, index) => ({
      questionId: question.questionId,
      answer: partAnswers[selectedPart]?.[index] ?? "",
    }));

    return [...commonAnswerPayload, ...partAnswerPayload];
  };

  /**
   * 임시저장/수정 API 요청 바디를 생성합니다.
   * @returns 저장 요청 바디
   */
  const buildDraftPayload = (includeSubmittedAt = false) => {
    const payload = {
      applyPart: partKeyToApplyPart[selectedPart],
      portfolioUrl: portfolioUrl.trim(),
      answers: buildDraftAnswers(),
      fileIds: uploadedFileIds,
    };

    if (includeSubmittedAt) {
      return {
        ...payload,
        submittedAt: new Date().toISOString(),
      };
    }

    return payload;
  };

  /**
   * 기존 지원서 조회에 실패한 화면에서 초기 조회를 처음부터 다시 실행합니다.
   */
  const handleRetryLoad = () => {
    setLoadAttempt((prev) => prev + 1);
  };

  /**
   * 저장·제출·업로드 작업을 현재 화면의 조회 순번에 묶어 실행합니다.
   * 작업이 무효화되면 진행 표시와 오류 문구를 바꾸지 않습니다. 진행 표시는 재조회가 초기화합니다.
   * @param setIsRunning 작업 진행 표시를 바꾸는 상태 setter
   * @param failureMessage 작업 실패 시 표시할 문구. 파일 업로드 시간 초과이면 전용 안내로 대신합니다.
   * @param write 실제 작업. 응답을 받을 때마다 isCurrent를 확인하고 false면 다음 요청, 상태 변경, 화면 이동 없이 끝내야 합니다.
   */
  const runApplicationWrite = async (
    setIsRunning: (isRunning: boolean) => void,
    failureMessage: string,
    write: (isCurrent: () => boolean) => Promise<void>,
  ) => {
    /** 작업을 시작한 화면이 여전히 최신 화면인지 확인합니다. */
    const isCurrent = () => isCurrentLoad(loadedSequence);
    if (!isCurrent()) {
      return;
    }

    setIsRunning(true);
    setActionMessage("");
    setActionErrorMessage("");

    /** 실패를 내부에서 처리해, 완료를 기다리는 재조회에 오류를 전파하지 않습니다. */
    const execute = async () => {
      try {
        await write(isCurrent);
      } catch (error) {
        if (isCurrent()) {
          setActionErrorMessage(getUploadErrorMessage(error, failureMessage));
        }
      } finally {
        if (isCurrent()) {
          setIsRunning(false);
        }
      }
    };

    pendingWriteRef.current = execute();
    await pendingWriteRef.current;
  };

  /**
   * DRAFT 상태 지원서를 저장합니다.
   */
  const handleSaveDraft = async () => {
    if (isBusy || !canEditApplication || !activeRecruitment) {
      return;
    }

    await runApplicationWrite(
      setIsSaving,
      "임시 저장에 실패했습니다. 잠시 후 다시 시도해주세요.",
      async (isCurrent) => {
        const isNewDraft = !applicationId;
        const payload = buildDraftPayload(isNewDraft);

        if (applicationId) {
          const updated = await updateApplicationDraft(applicationId, payload);
          if (!isCurrent()) {
            return;
          }
          const nextStatus = normalizeStatus(updated.status);
          setApplicationStatus(nextStatus ?? "DRAFT");
        } else {
          const created = await createApplicationDraft(
            activeRecruitment.recruitmentId,
            payload,
          );
          if (!isCurrent()) {
            return;
          }
          setApplicationId(created.applicationId);
          setApplicationStatus("DRAFT");
        }

        setActionMessage("임시 저장이 완료되었습니다.");
      },
    );
  };

  /**
   * 포트폴리오 문제를 포트폴리오 영역에 표시하고, 바로 고칠 수 있도록 링크 입력란으로 이동합니다.
   */
  const showPortfolioError = () => {
    setActionMessage("");
    setActionErrorMessage("");
    setIsPortfolioErrorShown(true);
    // 고정 헤더에 가리지 않도록 화면 가운데로 옮깁니다.
    portfolioUrlInputRef.current?.focus({ preventScroll: true });
    portfolioUrlInputRef.current?.scrollIntoView({ block: "center" });
  };

  /**
   * SUBMITTED 상태 지원서를 수정합니다.
   * 제출 후 포트폴리오를 지우거나 파트를 바꿔 필수 조건을 우회하지 못하도록 최종 제출과 같은 기준으로 검증합니다.
   */
  const handleUpdateSubmitted = async () => {
    if (
      isBusy ||
      !canEditApplication ||
      !applicationId ||
      !activeRecruitment ||
      !isSubmitted
    ) {
      return;
    }

    if (portfolioError) {
      showPortfolioError();
      return;
    }

    await runApplicationWrite(
      setIsSaving,
      "지원서 수정에 실패했습니다. 잠시 후 다시 시도해주세요.",
      async (isCurrent) => {
        const payload = buildDraftPayload();
        const updated = await updateSubmittedApplication(
          applicationId,
          payload,
        );
        if (!isCurrent()) {
          return;
        }
        const nextStatus = normalizeStatus(updated.status);
        setApplicationStatus(nextStatus ?? "SUBMITTED");
        setActionMessage("지원서 수정이 완료되었습니다.");
      },
    );
  };

  /**
   * 필수 답변과 포트폴리오를 검증하고, 모두 통과하면 최종 제출 확인 모달을 엽니다.
   */
  const handleSubmit = () => {
    if (isBusy || !canSubmitApplication || !activeRecruitment) {
      return;
    }

    const hasEmptyCommonAnswer = commonAnswers.some(
      (answer) => answer.trim().length === 0,
    );
    const hasEmptyPartAnswer = (partAnswers[selectedPart] ?? []).some(
      (answer) => answer.trim().length === 0,
    );

    if (hasEmptyCommonAnswer || hasEmptyPartAnswer) {
      setActionMessage("");
      setActionErrorMessage("필수 질문 답변을 모두 작성한 뒤 제출해주세요.");
      setIsPortfolioErrorShown(true);
      return;
    }

    if (portfolioError) {
      showPortfolioError();
      return;
    }

    setActionMessage("");
    setActionErrorMessage("");
    setIsSubmitConfirmOpen(true);
  };

  /**
   * 확인 모달에서 확정한 지원서를 최종 제출합니다.
   * 성공과 실패 모두 요청이 끝나면 모달을 닫아, 실패 문구를 확인하고 다시 제출할 수 있게 합니다.
   */
  const handleConfirmSubmit = async () => {
    if (isBusy || !canSubmitApplication || !activeRecruitment) {
      return;
    }

    await runApplicationWrite(
      setIsSubmitting,
      "지원서 제출에 실패했습니다. 잠시 후 다시 시도해주세요.",
      async (isCurrent) => {
        const payload = buildDraftPayload();
        let targetApplicationId = applicationId;

        if (targetApplicationId) {
          await updateApplicationDraft(targetApplicationId, payload);
          if (!isCurrent()) {
            return;
          }
        } else {
          const created = await createApplicationDraft(
            activeRecruitment.recruitmentId,
            payload,
          );
          if (!isCurrent()) {
            return;
          }
          targetApplicationId = created.applicationId;
          setApplicationId(created.applicationId);
          setApplicationStatus("DRAFT");
        }

        if (!targetApplicationId) {
          throw new Error("MISSING_APPLICATION_ID");
        }

        const submitted = await submitApplication(targetApplicationId);
        if (!isCurrent()) {
          return;
        }
        const nextStatus = normalizeStatus(submitted.status);
        setApplicationStatus(nextStatus ?? "SUBMITTED");
        router.replace(
          `/14/apply/complete?applicationId=${targetApplicationId}`,
        );
      },
    );

    if (isCurrentLoad(loadedSequence)) {
      setIsSubmitConfirmOpen(false);
    }
  };

  /**
   * 파일을 하나씩 업로드하고 결과를 바로 목록에 반영합니다. 새로 선택한 파일과 실패한 파일의 재시도에 함께 사용합니다.
   * @param targets 업로드할 파일
   */
  const uploadPortfolioFiles = async (targets: PortfolioUploadTarget[]) => {
    await runApplicationWrite(
      setIsUploadingFile,
      PORTFOLIO_UPLOAD_FAILURE_MESSAGE,
      async (isCurrent) => {
        let targetApplicationId = applicationId;

        if (!targetApplicationId) {
          if (!activeRecruitment) {
            throw new Error("MISSING_RECRUITMENT");
          }
          const created = await createApplicationDraft(
            activeRecruitment.recruitmentId,
            buildDraftPayload(true),
          );
          if (!isCurrent()) {
            return;
          }
          targetApplicationId = created.applicationId;
          setApplicationId(created.applicationId);
          setApplicationStatus("DRAFT");
        }

        /** 콜백에서도 null이 아님을 보장하는 업로드 대상 지원서 ID입니다. */
        const uploadApplicationId = targetApplicationId;
        const uploadedCount = await uploadPortfolioTargets(targets, {
          upload: (file) => uploadApplicationFile(uploadApplicationId, file),
          isCurrent,
          onUploaded: ({ id, file }, uploaded) => {
            setFailedPortfolioFiles((prev) =>
              prev.filter((item) => item.id !== id),
            );
            setUploadedPortfolioFiles((prev) =>
              prev.some((item) => item.fileId === uploaded.fileId)
                ? prev
                : [
                    ...prev,
                    {
                      fileId: uploaded.fileId,
                      originalName: normalizePortfolioFileName(
                        uploaded.fileId,
                        uploaded.originalName ?? file.name,
                      ),
                    },
                  ],
            );
          },
          onFailed: ({ id, file }, error) => {
            const failedFile = {
              id,
              file,
              message: getUploadErrorMessage(error, ""),
            };
            setFailedPortfolioFiles((prev) =>
              prev.some((item) => item.id === id)
                ? prev.map((item) => (item.id === id ? failedFile : item))
                : [...prev, failedFile],
            );
          },
        });

        // 중단했거나 모두 실패했으면 완료 안내를 표시하지 않습니다.
        if (!uploadedCount) {
          return;
        }

        const nextCount = Math.min(
          MAX_PORTFOLIO_FILES,
          portfolioFileCount + uploadedCount,
        );
        setActionMessage(
          `${uploadedCount}개 파일 업로드 완료 (${nextCount}/${MAX_PORTFOLIO_FILES})`,
        );
      },
    );
  };

  /**
   * 선택한 파일을 검증하고, 통과한 파일만 현재 지원서에 업로드합니다.
   * @param event 파일 입력 change 이벤트
   */
  const onSelectPortfolioFile = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const selectedFiles = Array.from(event.target.files ?? []);
    event.target.value = "";

    if (
      selectedFiles.length === 0 ||
      !canEditApplication ||
      isBusy ||
      (!activeRecruitment && !applicationId)
    ) {
      return;
    }

    const { acceptedFiles, errorMessage } = validateUploadFiles(
      selectedFiles,
      PORTFOLIO_UPLOAD_RULE,
    );
    setActionMessage("");
    setActionErrorMessage("");
    setPortfolioFileError(errorMessage);

    if (acceptedFiles.length === 0) {
      return;
    }

    if (remainingPortfolioFileSlots <= 0) {
      setActionErrorMessage(
        "포트폴리오 파일은 최대 3개까지 업로드할 수 있습니다.",
      );
      return;
    }

    if (acceptedFiles.length > remainingPortfolioFileSlots) {
      setActionErrorMessage(
        `포트폴리오 파일은 최대 3개까지 업로드할 수 있습니다. (남은 업로드 가능 수: ${remainingPortfolioFileSlots}개)`,
      );
      return;
    }

    await uploadPortfolioFiles(createPortfolioUploadTargets(acceptedFiles));
  };

  /**
   * 실패한 파일만 다시 업로드합니다. 다시 실패한 파일은 목록에 남습니다.
   * @param targets 다시 시도할 실패 파일
   */
  const handleRetryPortfolioFiles = async (
    targets: FailedPortfolioUpload[],
  ) => {
    if (!canEditApplication || isBusy) {
      return;
    }

    setPortfolioFileError("");
    await uploadPortfolioFiles(targets);
  };

  /**
   * 실패한 파일을 다시 시도하지 않고 목록에서 제거합니다.
   * @param id 제거할 실패 파일의 화면용 ID
   */
  const handleRemoveFailedPortfolioFile = (id: string) => {
    if (!canEditApplication || isBusy) {
      return;
    }

    setFailedPortfolioFiles((prev) => prev.filter((item) => item.id !== id));
  };

  /**
   * 첨부 목록에서 파일을 제거합니다.
   * 실제 반영은 저장/수정/제출 시 fileIds 기준으로 처리됩니다.
   */
  const handleRemovePortfolioFile = (fileId: number) => {
    if (!canEditApplication || isBusy) {
      return;
    }

    setUploadedPortfolioFiles((prev) =>
      prev.filter((file) => file.fileId !== fileId),
    );
    if (replaceTargetFileId === fileId) {
      setReplaceTargetFileId(null);
    }
    setActionErrorMessage("");
    setActionMessage(
      "파일을 목록에서 삭제했습니다. 저장/수정/제출 시 반영됩니다.",
    );
  };

  /**
   * 특정 파일의 교체(수정)를 위해 파일 선택창을 엽니다.
   */
  const handleReplacePortfolioFileClick = (fileId: number) => {
    if (!canEditApplication || isBusy) {
      return;
    }
    setReplaceTargetFileId(fileId);
    replaceFileInputRef.current?.click();
  };

  /**
   * 선택한 파일을 검증한 뒤 업로드해 기존 첨부 파일을 교체합니다. 실패하면 기존 파일을 그대로 유지합니다.
   * @param event 교체용 파일 입력 change 이벤트
   */
  const onReplacePortfolioFile = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const selectedFile = event.target.files?.[0];
    event.target.value = "";

    if (!selectedFile) {
      setReplaceTargetFileId(null);
      return;
    }

    if (
      replaceTargetFileId === null ||
      !canEditApplication ||
      isBusy ||
      (!activeRecruitment && !applicationId)
    ) {
      return;
    }

    const { errorMessage } = validateUploadFiles(
      [selectedFile],
      PORTFOLIO_UPLOAD_RULE,
    );
    setPortfolioFileError(errorMessage);
    if (errorMessage) {
      setActionMessage("");
      setActionErrorMessage("");
      setReplaceTargetFileId(null);
      return;
    }

    const hasTargetFile = uploadedPortfolioFiles.some(
      (file) => file.fileId === replaceTargetFileId,
    );
    if (!hasTargetFile) {
      setActionMessage("");
      setActionErrorMessage(
        "교체할 파일을 찾을 수 없습니다. 다시 시도해주세요.",
      );
      setReplaceTargetFileId(null);
      return;
    }

    setReplaceTargetFileId(null);
    await runApplicationWrite(
      setIsUploadingFile,
      "파일 교체에 실패했습니다. 잠시 후 다시 시도해주세요.",
      async (isCurrent) => {
        let targetApplicationId = applicationId;

        if (!targetApplicationId) {
          if (!activeRecruitment) {
            throw new Error("MISSING_RECRUITMENT");
          }
          const created = await createApplicationDraft(
            activeRecruitment.recruitmentId,
            buildDraftPayload(true),
          );
          if (!isCurrent()) {
            return;
          }
          targetApplicationId = created.applicationId;
          setApplicationId(created.applicationId);
          setApplicationStatus("DRAFT");
        }

        const uploaded = await uploadApplicationFile(
          targetApplicationId,
          selectedFile,
        );
        if (!isCurrent()) {
          return;
        }
        const replacementFile: UploadedPortfolioFile = {
          fileId: uploaded.fileId,
          originalName: normalizePortfolioFileName(
            uploaded.fileId,
            uploaded.originalName ?? selectedFile.name,
          ),
        };

        setUploadedPortfolioFiles((prev) =>
          prev.map((file) =>
            file.fileId === replaceTargetFileId ? replacementFile : file,
          ),
        );
        setActionMessage("파일을 교체했습니다. 저장/수정/제출 시 반영됩니다.");
      },
    );
  };

  /**
   * 화면 표시용 날짜 문자열을 KST 기준으로 포맷합니다.
   * @param value 서버 날짜 문자열
   * @returns 사용자 표시용 날짜 문자열
   */
  const formatDateTime = (value: string) => {
    const parsed = parseKstDateTime(value);
    if (!Number.isFinite(parsed)) {
      return value;
    }
    return new Date(parsed).toLocaleString("ko-KR", {
      timeZone: "Asia/Seoul",
      hour12: false,
    });
  };

  if (pageStatus === "loading") {
    return (
      <section className="bg-background px-4 py-20 text-white lg:px-6">
        <div className="mx-auto max-w-290 rounded-[10px] bg-gray-7 px-6 py-12 text-center">
          모집 정보를 불러오는 중입니다.
        </div>
      </section>
    );
  }

  if (pageStatus === "empty") {
    return (
      <section className="bg-background px-4 py-20 text-white lg:px-6">
        <div className="mx-auto max-w-290 rounded-[10px] bg-gray-7 px-6 py-12 text-center">
          현재 진행중인 모집이 없습니다.
        </div>
      </section>
    );
  }

  if (pageStatus === "error") {
    return (
      <section className="bg-background px-4 py-20 text-white lg:px-6">
        <div className="mx-auto max-w-290 rounded-[10px] bg-gray-7 px-6 py-12 text-center">
          {loadErrorMessage}
        </div>
      </section>
    );
  }

  if (pageStatus === "applicationError") {
    return (
      <section className="bg-background px-4 py-20 text-white lg:px-6">
        <div
          role="alert"
          className="mx-auto max-w-290 break-keep rounded-[10px] bg-gray-7 px-6 py-12 text-center"
        >
          <h2 className="text-[18px] font-bold lg:text-[24px]">
            기존 지원서를 불러오지 못했습니다.
          </h2>
          <p className="mt-3 text-[14px] leading-[1.6] text-gray-4 lg:text-[16px]">
            일시적인 오류가 발생해 작성 중인 지원서 정보를 확인하지 못했습니다.
            기존 답변이 덮어씌워지지 않도록 저장과 제출이 일시 중단되었습니다.
          </p>
          <button
            type="button"
            onClick={handleRetryLoad}
            className="mt-6 cursor-pointer rounded-full bg-main-1 px-8 py-3 text-[14px] font-bold text-white-1 lg:text-[16px]"
          >
            다시 시도
          </button>
        </div>
      </section>
    );
  }

  if (pageStatus === "closed") {
    return (
      <section className="bg-background px-4 py-20 text-white mt-8 lg:px-6">
        <div className="mx-auto max-w-290 rounded-[10px] bg-gray-7 px-6 py-12 text-center">
          <p>현재는 지원 기간이 아닙니다.</p>
          {activeRecruitment && (
            <p className="mt-3 text-sm text-gray-4">
              모집 기간: {formatDateTime(activeRecruitment.startAt)} ~{" "}
              {formatDateTime(activeRecruitment.endAt)}
            </p>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="bg-background px-4 py-29 text-white lg:px-6 lg:py-36">
      <div className="mx-auto w-full max-w-290">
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

        <div className={`lg:mt-[65px] ${sectionCardClass}`}>
          <h2 className="text-center text-[18px] font-bold lg:text-[32px]">
            공통 질문
          </h2>
          <div className="mt-[37px] space-y-[16px] lg:mt-[65px] lg:space-y-[12px]">
            {resolvedCommonQuestions.map((question, index) => {
              const parsedQuestion = splitQuestionContent(question.content);

              return (
                <div
                  key={`common-${question.questionId}`}
                  className="space-y-[10px] lg:space-y-[22px]"
                >
                  <p className="whitespace-pre-line text-[16px] font-medium lg:text-[22px]">
                    Q. {parsedQuestion.questionText}
                  </p>
                  {parsedQuestion.codeSnippet &&
                    renderQuestionCodeBlock(
                      parsedQuestion.codeSnippet,
                      `common-${question.questionId}`,
                    )}
                  <div>
                    <textarea
                      value={commonAnswers[index] ?? ""}
                      onChange={(event) =>
                        onChangeCommonAnswer(index, event.target.value)
                      }
                      disabled={!canEditApplication}
                      maxLength={500}
                      rows={5}
                      placeholder="답변을 자유롭게 작성해 주세요. (최대 500자)"
                      className="w-full resize-none rounded-[10px] bg-gray-6 border border-gray-6 font-medium px-2.75 py-2.5 lg:px-6 lg:py-5 text-[14px] lg:text-[18px] placeholder:text-gray-5 focus:border-main-1 focus:outline-none"
                    />
                    <p className="text-right text-[10px] text-gray-4 lg:text-[12px]">
                      {(commonAnswers[index] ?? "").length}/500
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-[74px] lg:mt-[120px] space-y-[43px] lg:space-y-[83px]">
          <div className="space-y-[23px] text-center lg:space-y-[61px]">
            <h2 className="text-[22px] lg:text-[36px] font-bold">지원 파트</h2>
            <div className="mx-auto flex max-w-[260px] lg:max-w-290 flex-wrap items-center justify-center gap-[20px] lg:gap-[40px]">
              {(Object.keys(partLabels) as PartKey[]).map((part) => {
                const selected = part === selectedPart;
                return (
                  <button
                    key={part}
                    type="button"
                    onClick={() => setSelectedPart(part)}
                    disabled={!canEditApplication}
                    className={`rounded-full px-[17px] py-[8px] lg:px-[57px] lg:py-[14px] text-[14px] font-bold lg:min-w-[130px] lg:text-[28px] ${
                      selected
                        ? "bg-main-1 text-white-1"
                        : "bg-white-1 text-gray-4 hover:bg-gray-2"
                    } cursor-pointer disabled:cursor-not-allowed disabled:opacity-60`}
                  >
                    {partLabels[part]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className={sectionCardClass}>
            <h3 className="text-center text-[18px] font-bold lg:text-[32px]">
              파트별 질문
            </h3>
            <div className="mt-[37px] space-y-3 lg:mt-[65px] lg:space-y-5">
              {selectedPartQuestions.map((question, index) => {
                const parsedQuestion = splitQuestionContent(question.content);
                const isLastPartQuestion =
                  index === selectedPartQuestions.length - 1;
                const shouldShowQuestionGuide =
                  isLastPartQuestion && !!selectedPartQuestionGuideText;

                return (
                  <div
                    key={`${selectedPart}-${question.questionId}`}
                    className="space-y-[10px] lg:space-y-[22px]"
                  >
                    <div className="relative">
                      <p className="whitespace-pre-line text-[16px] font-medium lg:text-[22px]">
                        Q. {parsedQuestion.questionText}
                        {shouldShowQuestionGuide && (
                          <span className="relative ml-1 inline-flex align-middle">
                            <button
                              type="button"
                              onClick={() =>
                                setIsPartQuestionGuideOpen((prev) => !prev)
                              }
                              aria-expanded={isPartQuestionGuideOpen}
                              aria-label="마지막 문항 안내 보기"
                              className="flex ml-2 h-3 w-3 items-center justify-center rounded-full border border-main-1/60 bg-main-1 text-[14px] font-bold text-main-2 transition hover:bg-main-1/12 focus:outline-none focus:ring-2 focus:ring-main-1/60 lg:h-6 lg:w-6 lg:text-[18px]"
                            >
                              <span aria-hidden="true">i</span>
                            </button>
                            {isPartQuestionGuideOpen && (
                              <span
                                role="note"
                                className="absolute left-1/2 top-full z-10 mt-2 block w-[260px] -translate-x-1/2 rounded-[14px] border border-main-1/30 bg-[#101726] px-4 py-3 text-left text-[12px] font-medium leading-[1.6] text-gray-2 shadow-[0_12px_30px_rgba(0,0,0,0.3)] lg:w-[360px] lg:px-5 lg:py-4 lg:text-[15px]"
                              >
                                <span className="absolute -top-2 left-1/2 h-4 w-4 -translate-x-1/2 rotate-45 border-l border-t border-main-1/30 bg-[#101726]" />
                                <span className="whitespace-pre-line">
                                  {selectedPartQuestionGuideText}
                                </span>
                              </span>
                            )}
                          </span>
                        )}
                      </p>
                    </div>
                    {parsedQuestion.codeSnippet &&
                      renderQuestionCodeBlock(
                        parsedQuestion.codeSnippet,
                        `${selectedPart}-${question.questionId}`,
                      )}
                    <div>
                      <textarea
                        value={partAnswers[selectedPart]?.[index] ?? ""}
                        onChange={(event) =>
                          onChangePartAnswer(index, event.target.value)
                        }
                        disabled={!canEditApplication}
                        maxLength={500}
                        rows={5}
                        placeholder="답변을 자유롭게 작성해 주세요. (최대 500자)"
                        className="w-full resize-none rounded-[10px] border border-gray-6 bg-gray-6 px-3 py-2.5 lg:px-[25px] lg:py-[21px] text-[14px] lg:text-[18px] text-white placeholder:text-gray-5 focus:border-main-1 focus:outline-none"
                      />
                      <p className="text-right text-[10px] text-gray-4 lg:text-[12px]">
                        {(partAnswers[selectedPart]?.[index] ?? "").length}/500
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <div className={`mt-[92px] lg:mt-[139px] ${sectionCardClass}`}>
          <h2 className="text-center text-[18px] font-bold lg:text-[32px]">
            포트폴리오 제출
          </h2>
          <div className="mt-5 space-y-5 lg:mt-7 lg:space-y-6">
            {isPortfolioRequired && (
              <div className="space-y-2.5 break-keep text-[14px] font-medium lg:text-[18px]">
                <p>
                  기획/디자인 파트는 포트폴리오 파일 또는 링크 중 1개 이상
                  필수입니다. (단, 신입생은 제외)
                </p>
                <label className="flex w-fit cursor-pointer items-center gap-2.5 has-disabled:cursor-not-allowed has-disabled:opacity-60">
                  <input
                    type="checkbox"
                    checked={isFreshmanExempt}
                    onChange={(event) =>
                      setIsFreshmanExempt(event.target.checked)
                    }
                    disabled={!canEditApplication}
                    className="h-4 w-4 shrink-0 accent-main-1 lg:h-5 lg:w-5"
                  />
                  신입생으로 포트폴리오 제출 면제 대상입니다.
                </label>
              </div>
            )}

            <div className="space-y-2.5">
              <label
                htmlFor="portfolio-url"
                className="block text-[16px] font-medium text-white-1 lg:text-[22px]"
              >
                포트폴리오 링크
              </label>
              <input
                ref={portfolioUrlInputRef}
                id="portfolio-url"
                type="url"
                value={portfolioUrl}
                onChange={(event) => setPortfolioUrl(event.target.value)}
                disabled={!canEditApplication}
                aria-invalid={shownPortfolioError !== null}
                aria-describedby={
                  shownPortfolioError ? "portfolio-error" : undefined
                }
                placeholder="https:// 형태의 URL을 입력해 주세요."
                className="w-full rounded-[10px] border border-[#62697A] bg-[#4C5262] px-3.5 py-3 text-[12px] text-white placeholder:text-[#B8BECA] focus:border-[#0B7DE2] focus:outline-none lg:px-4 lg:py-3.5 lg:text-[14px]"
              />
              {shownPortfolioError && (
                <p
                  id="portfolio-error"
                  role="alert"
                  className="break-keep text-[12px] text-[#ff9ea8] lg:text-[16px]"
                >
                  {portfolioErrorMessages[shownPortfolioError]}
                </p>
              )}
            </div>

            <div className="space-y-2.5">
              <p className="text-[16px] font-medium text-white-1 lg:text-[22px]">
                파일 업로드
              </p>
              <label
                className={`flex w-full items-center justify-between rounded-[10px] border border-[#7E8698] bg-[#7E8698] px-3.5 py-3 text-[12px] text-[#D9DEEA] lg:px-4 lg:py-2 lg:text-[14px] ${
                  isPortfolioUploadDisabled
                    ? "cursor-not-allowed opacity-70"
                    : "cursor-pointer"
                }`}
              >
                <span className="truncate">{portfolioFileSummaryText}</span>
                <span className="ml-3 rounded-[5px] bg-white-1 border border-main-1 px-6 py-2 text-[11px] font-medium text-main-1 lg:text-[16px]">
                  {portfolioUploadButtonText}
                </span>
                <input
                  type="file"
                  className="hidden"
                  onChange={onSelectPortfolioFile}
                  accept={PORTFOLIO_UPLOAD_RULE.accept}
                  multiple
                  disabled={isPortfolioUploadDisabled}
                />
              </label>
              <p className="text-[11px] text-gray-4 lg:text-[12px]">
                {portfolioUploadGuideText}
              </p>
              {portfolioFileError && (
                <p
                  role="alert"
                  className="break-words text-[12px] text-[#ff9ea8] lg:text-[16px]"
                >
                  {portfolioFileError}
                </p>
              )}
              {uploadedPortfolioFiles.length > 0 ? (
                <ul className="mt-2 space-y-2 text-[11px] text-[#D9DEEA] lg:text-[12px]">
                  {uploadedPortfolioFiles.map((file, index) => (
                    <li
                      key={file.fileId}
                      className="flex items-center justify-between gap-2 rounded-[8px] bg-[#596074]/45 px-2.5 py-2"
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {index + 1}. {file.originalName}
                      </span>
                      <div className="shrink-0 space-x-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleReplacePortfolioFileClick(file.fileId)
                          }
                          disabled={!canEditApplication || isBusy}
                          className="rounded-[4px] border border-main-1 px-2 py-1 text-[10px] font-medium text-main-1 disabled:cursor-not-allowed disabled:opacity-60 hover:bg-white-1 cursor-pointer lg:text-[11px]"
                        >
                          교체
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemovePortfolioFile(file.fileId)}
                          disabled={!canEditApplication || isBusy}
                          className="rounded-[4px] border border-[#FF8A8A] px-2 py-1 text-[10px] font-medium text-[#FF8A8A] disabled:cursor-not-allowed disabled:opacity-60 hover:bg-white-1 cursor-pointer lg:text-[11px]"
                        >
                          삭제
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
              {failedPortfolioFiles.length > 0 && (
                <div className="mt-2 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p
                      role="alert"
                      className="break-keep text-[12px] text-[#ff9ea8] lg:text-[16px]"
                    >
                      {portfolioFileCount > 0
                        ? PORTFOLIO_PARTIAL_FAILURE_MESSAGE
                        : PORTFOLIO_UPLOAD_FAILURE_MESSAGE}
                    </p>
                    {failedPortfolioFiles.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          handleRetryPortfolioFiles(failedPortfolioFiles)
                        }
                        disabled={!canEditApplication || isBusy}
                        className="shrink-0 rounded-[4px] border border-main-1 px-2 py-1 text-[10px] font-medium text-main-1 disabled:cursor-not-allowed disabled:opacity-60 hover:bg-white-1 cursor-pointer lg:text-[11px]"
                      >
                        실패 파일 다시 시도
                      </button>
                    )}
                  </div>
                  <ul className="space-y-2 text-[11px] text-[#D9DEEA] lg:text-[12px]">
                    {failedPortfolioFiles.map((failedFile) => (
                      <li
                        key={failedFile.id}
                        className="flex items-center justify-between gap-2 rounded-[8px] border border-[#FF8A8A]/60 bg-[#596074]/45 px-2.5 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate">{failedFile.file.name}</p>
                          {failedFile.message && (
                            <p className="mt-1 break-keep text-[#ff9ea8]">
                              {failedFile.message}
                            </p>
                          )}
                        </div>
                        <div className="shrink-0 space-x-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleRetryPortfolioFiles([failedFile])
                            }
                            disabled={!canEditApplication || isBusy}
                            className="rounded-[4px] border border-main-1 px-2 py-1 text-[10px] font-medium text-main-1 disabled:cursor-not-allowed disabled:opacity-60 hover:bg-white-1 cursor-pointer lg:text-[11px]"
                          >
                            다시 시도
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleRemoveFailedPortfolioFile(failedFile.id)
                            }
                            disabled={!canEditApplication || isBusy}
                            className="rounded-[4px] border border-[#FF8A8A] px-2 py-1 text-[10px] font-medium text-[#FF8A8A] disabled:cursor-not-allowed disabled:opacity-60 hover:bg-white-1 cursor-pointer lg:text-[11px]"
                          >
                            제거
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <input
                ref={replaceFileInputRef}
                type="file"
                accept={PORTFOLIO_UPLOAD_RULE.accept}
                className="hidden"
                onChange={onReplacePortfolioFile}
                disabled={!canEditApplication || isBusy}
              />
            </div>

            <div className="space-y-2.5">
              <p className="text-left pl-[14px] text-[12px] lg:text-[14px] leading-[1.46] font-regular font-sans">
                *기획/디자인 파트를 제외한 타 파트의 경우, 포트폴리오 제출은
                필수가 아니며, 자유롭게 제출해 주셔도 됩니다. (최대 3개) <br />
                *제출 형식은 PDF 파일 또는 링크 형식만 받습니다. (1개 당 최대
                50MB) <br />
                *제출해 주신 포트폴리오는 모집 종료 후 안전하게 폐기됩니다.{" "}
                <br />
                *팀 프로젝트의 경우, 본인의 기여도를 포트폴리오 내에 반드시
                명시해 주시기 바랍니다.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-[72px] lg:mt-[156px] flex flex-col items-center justify-center gap-[26px] lg:gap-[32px]">
          {isSubmitted ? (
            <button
              type="button"
              onClick={handleUpdateSubmitted}
              disabled={isBusy || !canEditApplication || !applicationId}
              className="px-[78px] py-[15px] lg:px-[112px] lg:py-[15px] text-[20px] lg:text-[36px] font-bold cursor-pointer rounded-full bg-main-3 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSaving ? "수정 중..." : "수정하기"}
            </button>
          ) : (
            <div className="flex flex-col items-center justify-center gap-[26px] lg:gap-[32px]">
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={isBusy || !canEditApplication}
                className="px-[36px] py-[14px] lg:px-[73px] lg:py-[19px] text-[16px] lg:text-[24px] font-semibold cursor-pointer rounded-full bg-gray-5 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSaving ? "저장 중..." : "지원서 임시 저장하기"}
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isBusy || !canSubmitApplication}
                className="px-[78px] py-[15px] lg:px-[112px] lg:py-[15px] text-[20px] lg:text-[36px] font-bold cursor-pointer rounded-full bg-main-1 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? "제출 중..." : "제출하기"}
              </button>
            </div>
          )}
          {actionMessage && (
            <p className="text-[12px] text-main-3 lg:text-[16px]">
              {actionMessage}
            </p>
          )}
          {actionErrorMessage && (
            <p
              role="alert"
              className="text-[12px] text-[#ff9ea8] lg:text-[16px]"
            >
              {actionErrorMessage}
            </p>
          )}
          <p className="mt-[10px] leading-[1.27] text-center text-[12px] lg:text-[20px] font-regular text-gray-5">
            *제출 전, 수정 사항이 없는지 다시 한 번 확인해 주시기 바랍니다.
            <br />
            *지원 기간 내에는 지원 페이지를 통해 내용 수정이 가능합니다.
            <br />
            *지원서 제출 완료 후, 확인 메일이 전송될 예정입니다
          </p>
        </div>
      </div>

      {isSubmitConfirmOpen && (
        <SubmitConfirmDialog
          partLabel={partLabels[selectedPart]}
          portfolioSummary={portfolioSummary}
          isSubmitting={isSubmitting}
          onCancel={() => setIsSubmitConfirmOpen(false)}
          onConfirm={handleConfirmSubmit}
        />
      )}
    </section>
  );
}

/**
 * Suspense 경계에서 ApplyPage 본문을 감싸 prerender 빌드 오류를 방지함.
 */
export default function ApplyPage() {
  return (
    <Suspense fallback={<ApplyPageLoadingFallback />}>
      <ApplyPageContent />
    </Suspense>
  );
}

