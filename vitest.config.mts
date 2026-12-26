import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

/**
 * 핵심 순수 함수 단위 테스트 설정입니다.
 * 기본 환경은 node이며, DOM이 필요한 테스트는 파일 상단의 `@vitest-environment` 주석으로 지정합니다.
 */
export default defineConfig({
  resolve: {
    // tsconfig.json의 `@/*` 경로 별칭과 같은 저장소 루트를 가리켜야 합니다.
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  test: {
    include: ["{app,components,features,lib,scripts}/**/*.test.ts"],
  },
});
