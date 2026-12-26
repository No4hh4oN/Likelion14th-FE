import ErrorFallbackView from "@/components/common/ErrorFallbackView";

/** 관리자 하위 화면이 `notFound()`를 호출했을 때 관리자 레이아웃 안에 표시하는 404 화면입니다. */
export default function AdminNotFound() {
  return <ErrorFallbackView kind="not-found" area="admin" />;
}
