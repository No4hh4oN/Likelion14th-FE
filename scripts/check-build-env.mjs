import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** 저장소 루트 절대 경로입니다. 어느 폴더에서 실행해도 같은 `.env*`와 빌드 결과를 가리키게 합니다. */
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** 빌드에 필요한 최소 Node.js 버전입니다. `package.json`의 `engines.node`와 함께 변경해야 합니다. */
export const MINIMUM_NODE_VERSION = "20.9.0";

/** 빌드 시점에 클라이언트 번들에 고정되므로 비어 있으면 안 되는 환경변수 이름입니다. */
export const API_BASE_URL_KEY = "NEXT_PUBLIC_API_BASE_URL";

/**
 * Node.js 버전이 최소 요구 버전 이상인지 숫자 단위로 비교합니다.
 *
 * @param {string} version 검사할 버전 문자열(예: `v22.13.0`)
 * @param {string} minimum 최소 허용 버전(예: `20.9.0`)
 * @returns {boolean} 요구 버전을 만족하면 true
 */
export function isSupportedNodeVersion(version, minimum = MINIMUM_NODE_VERSION) {
  const actualParts = version.replace(/^v/, "").split(".").map((part) => Number.parseInt(part, 10));
  const minimumParts = minimum.split(".").map(Number);

  for (let index = 0; index < minimumParts.length; index += 1) {
    if (actualParts[index] !== minimumParts[index]) {
      return actualParts[index] > minimumParts[index];
    }
  }

  return true;
}

/**
 * 빌드 환경의 문제를 모아 사용자에게 보여 줄 안내 문장으로 반환합니다.
 *
 * @param {{ nodeVersion: string, env: Record<string, string | undefined> }} input 실행 중인 Node 버전과 `.env*`까지 반영된 환경변수
 * @returns {string[]} 발견한 문제 목록. 문제가 없으면 빈 배열
 */
export function findBuildEnvProblems({ nodeVersion, env }) {
  const problems = [];

  if (!isSupportedNodeVersion(nodeVersion)) {
    problems.push(
      `Node.js ${MINIMUM_NODE_VERSION} 이상이 필요합니다. 현재 버전: ${nodeVersion}`,
    );
  }

  if (!env[API_BASE_URL_KEY]?.trim()) {
    problems.push(
      [
        `필수 환경변수 ${API_BASE_URL_KEY}이(가) 없거나 비어 있습니다.`,
        "  이 값은 빌드 시점에 클라이언트 번들에 고정되므로 빌드 전에 설정해야 합니다.",
        `  - Linux/macOS: export ${API_BASE_URL_KEY}=/api`,
        `  - PowerShell:  $env:${API_BASE_URL_KEY}="/api"`,
        `  - 또는 .env.production.local 파일에 ${API_BASE_URL_KEY}=/api 추가`,
      ].join("\n"),
    );
  }

  return problems;
}

/**
 * `next build`와 같은 로더로 `.env*`를 읽어 실제 빌드가 보게 될 환경변수를 반환합니다.
 * 파일 우선순위와 "빈 셸 변수가 파일 값보다 우선한다"는 규칙까지 Next.js와 일치시키기 위해 직접 파싱하지 않습니다.
 * 로더 특성상 현재 프로세스의 `process.env`에도 값이 반영됩니다.
 *
 * @param {string} rootDir `.env*`를 찾을 저장소 루트
 * @returns {Record<string, string | undefined>} 셸 값과 `.env*` 값이 합쳐진 환경변수
 */
export function loadBuildEnv(rootDir) {
  const requireFromRoot = createRequire(path.join(rootDir, "package.json"));
  const requireFromNext = createRequire(requireFromRoot.resolve("next/package.json"));
  /** @type {{ loadEnvConfig: (dir: string, dev: boolean) => { combinedEnv: Record<string, string | undefined> } }} */
  const { loadEnvConfig } = requireFromNext("@next/env");

  return loadEnvConfig(rootDir, false).combinedEnv;
}

/**
 * 빌드와 패키징 전에 Node 버전과 필수 환경변수를 검사합니다.
 *
 * @param {string} rootDir 검사할 저장소 루트
 * @throws {Error} 문제가 하나라도 있으면 원인과 설정 예시를 담아 던집니다.
 */
export function assertBuildEnv(rootDir = REPO_ROOT) {
  // 지원하지 않는 Node에서는 Next.js 로더 자체가 실패할 수 있어 버전부터 단독으로 확인합니다.
  if (!isSupportedNodeVersion(process.version)) {
    throw new Error(findBuildEnvProblems({ nodeVersion: process.version, env: process.env }).join("\n"));
  }

  let env;

  try {
    env = loadBuildEnv(rootDir);
  } catch (error) {
    throw new Error("Next.js 환경 파일 로더를 불러오지 못했습니다. 먼저 npm ci를 실행하세요.", {
      cause: error,
    });
  }

  const problems = findBuildEnvProblems({ nodeVersion: process.version, env });

  if (problems.length > 0) {
    throw new Error(problems.join("\n"));
  }
}

/**
 * 현재 모듈이 `node 파일경로` 형태로 직접 실행됐는지 확인합니다. 테스트가 import할 때는 실행되지 않게 합니다.
 *
 * @param {string} moduleUrl 호출한 모듈의 `import.meta.url`
 * @returns {boolean} 직접 실행이면 true
 */
export function isDirectRun(moduleUrl) {
  return Boolean(process.argv[1]) && moduleUrl === pathToFileURL(path.resolve(process.argv[1])).href;
}

if (isDirectRun(import.meta.url)) {
  try {
    assertBuildEnv();
  } catch (error) {
    console.error(`[빌드 사전 검사 실패]\n${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
}
