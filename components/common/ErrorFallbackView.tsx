/** 복구 화면이 표시되는 영역입니다. 안내 문구와 홈 버튼의 목적지를 결정합니다. */
type FallbackArea = "public" | "admin";

/** 404는 이동만 제공하고, 렌더링 오류는 반드시 재시도 동작을 함께 받습니다. */
type ErrorFallbackViewProps =
  | { kind: "not-found"; area: FallbackArea }
  | { kind: "error"; area: FallbackArea; onRetry: () => void };

/** 영역별 홈 버튼의 목적지와 라벨, 404 설명입니다. */
const AREA_CONTENT: Record<
  FallbackArea,
  { homeHref: string; homeLabel: string; notFoundDescription: string }
> = {
  public: {
    homeHref: "/",
    homeLabel: "홈으로 이동",
    notFoundDescription:
      "요청하신 주소가 잘못되었거나 이동된 페이지입니다. 주소를 다시 확인하거나 홈으로 이동해 주세요.",
  },
  admin: {
    homeHref: "/admin",
    homeLabel: "관리자 홈으로 이동",
    notFoundDescription:
      "요청하신 관리자 페이지를 찾을 수 없습니다. 주소를 다시 확인하거나 관리자 홈으로 이동해 주세요.",
  },
};

/** 재시도와 홈 이동 버튼이 공유하는 크기와 모양입니다. */
const ACTION_CLASS =
  "inline-flex h-[56px] cursor-pointer items-center justify-center rounded-full px-8 text-[18px] font-semibold";
/** 화면에서 가장 먼저 권하는 버튼의 색상입니다. */
const PRIMARY_ACTION_CLASS = `${ACTION_CLASS} bg-main-1 text-white`;
/** 보조로 제공하는 버튼의 색상입니다. */
const SECONDARY_ACTION_CLASS = `${ACTION_CLASS} bg-gray-5 text-surface`;

/**
 * 404와 렌더링 오류에서 공통으로 사용하는 복구 화면입니다. 고정 헤더에 가리지 않도록 상단 여백을 포함합니다.
 * 라우터 상태가 손상된 경우에도 벗어날 수 있도록 홈 버튼은 문서를 새로 불러오는 일반 링크를 사용합니다.
 * 오류 객체는 받지 않으므로 내부 메시지가 화면에 노출되지 않습니다.
 */
export default function ErrorFallbackView(props: ErrorFallbackViewProps) {
  const { homeHref, homeLabel, notFoundDescription } = AREA_CONTENT[props.area];
  /** 렌더링 오류 여부입니다. 404와 문구 및 버튼 우선순위를 구분합니다. */
  const isError = props.kind === "error";

  return (
    <section
      role={isError ? "alert" : undefined}
      className="min-h-dvh bg-background px-4 pb-16 pt-28 text-white lg:px-6"
    >
      <div className="mx-auto w-full max-w-[980px] break-keep rounded-[16px] bg-surface px-6 py-12 text-center lg:px-8">
        <p className="inline-flex rounded-full bg-gray-6 px-4 py-1.5 text-[14px] font-bold text-white-1 lg:text-[16px]">
          {isError ? "오류" : "404"}
        </p>
        <h1 className="mt-5 text-[24px] font-bold text-main-3 lg:text-[44px]">
          {isError
            ? "일시적인 오류가 발생했습니다"
            : "페이지를 찾을 수 없습니다"}
        </h1>
        <p className="mx-auto mt-4 max-w-[640px] text-[16px] text-white/80 lg:text-[20px]">
          {isError
            ? "화면을 불러오는 중 문제가 발생했습니다. 잠시 후 다시 시도하거나 홈으로 이동해 주세요."
            : notFoundDescription}
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {props.kind === "error" ? (
            <button
              type="button"
              onClick={props.onRetry}
              className={PRIMARY_ACTION_CLASS}
            >
              다시 시도
            </button>
          ) : null}
          <a
            href={homeHref}
            className={isError ? SECONDARY_ACTION_CLASS : PRIMARY_ACTION_CLASS}
          >
            {homeLabel}
          </a>
        </div>
      </div>
    </section>
  );
}
