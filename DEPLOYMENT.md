# 배포 가이드

이 프로젝트는 admin 동적 라우트와 인증 기반 화면을 사용하므로 더 이상 `out/` 정적 export 방식으로 배포하지 않습니다. 백엔드팀에 전달하는 기본 산출물은 Next.js standalone 서버 번들입니다.

## 정적 HTML 산출물이 없는 이유

`frontend-standalone.zip`은 정적 사이트 산출물이 아니므로 `index.html` 파일이 없는 것이 정상입니다. 압축 파일의 진입점은 HTML 파일이 아니라 `server.js`입니다.

Next.js standalone 번들은 요청이 들어올 때 `server.js`가 라우트별 HTML과 정적 자산을 처리합니다. 따라서 백엔드 통합 배포에서는 압축을 푼 뒤 Node 프로세스로 `server.js`를 실행하고, reverse proxy가 브라우저 요청을 Next.js 프론트 서버로 전달해야 합니다.

## 배포 산출물 만들기

빌드 환경에는 개발 의존성이 지원하는 Node.js `^20.19.0 || ^22.13.0 || >=24`와 npm을 준비하세요. 완성된 standalone 서버의 Node.js 요구 버전은 기존과 같은 `>=20.9.0`입니다.

`NEXT_PUBLIC_API_BASE_URL=/api`는 **빌드 시점에 클라이언트 번들에 고정**됩니다. `node server.js` 실행 시 값을 바꿔도 반영되지 않으므로 변경하려면 다시 빌드하세요.

Windows에서 만든 번들에는 `sharp-win32-x64.node` 같은 OS 종속 바이너리와 Windows 경로 구분자가 포함됩니다. **Linux 운영 배포 시 반드시 대상 Linux 환경에서 `npm ci`, 빌드, 패키징을 모두 수행하고 이미지 최적화 동작까지 확인하세요.**

### 사전 검사

`npm run build`와 `npm run package:standalone`은 시작하기 전에 다음 항목을 검사하고, 하나라도 어긋나면 원인과 설정 예시를 출력한 뒤 0이 아닌 코드로 중단합니다.

- Node.js `>=20.9.0` (`package.json`의 `engines.node`)
- 비어 있지 않은 `NEXT_PUBLIC_API_BASE_URL`

환경변수는 `next build`와 같은 방식으로 읽으므로 셸 변수와 `.env.production`, `.env.local` 등을 모두 인정합니다. 셸 변수가 파일보다 우선하며, 셸에 빈 값이 설정돼 있으면 파일에 값이 있어도 누락으로 처리합니다. 패키징 단계의 검사는 이미 만들어진 번들에 고정된 값까지 확인하지는 않으므로 두 명령을 같은 환경에서 실행하세요.

### Windows PowerShell

```powershell
npm ci
$env:NEXT_PUBLIC_API_BASE_URL="/api"
npm.cmd run build
npm.cmd run package:standalone
```

기존 `scripts/package-standalone.ps1`을 직접 호출해도 같은 공용 스크립트가 실행됩니다.

### Linux 및 macOS

```bash
npm ci
export NEXT_PUBLIC_API_BASE_URL=/api
npm run build
npm run package:standalone
```

패키징은 Node.js만 사용하므로 `zip`이나 PowerShell을 설치할 필요가 없습니다.

### ZIP 구성과 환경 파일 차단

`release/frontend-standalone.zip`에는 다음 항목이 포함됩니다.

- `.next/standalone`의 내용(`server.js`가 ZIP 루트에 위치)
- `.next/static`
- `public`
- `README.md` (`DEPLOYMENT.md` 복사본)

Next.js가 빌드 머신의 `.env`, `.env.production` 등을 standalone 번들에 복사할 수 있습니다. 패키징 스크립트는 이를 두 단계로 차단합니다.

1. 하위 폴더를 포함해 이름이 `.env`로 시작하는 파일과 폴더를 모두 제외합니다. `.env.example`도 예외가 아닙니다.
2. 완성된 ZIP의 항목 목록을 다시 읽어 `.env*`가 1건이라도 있거나 `server.js`가 없으면 ZIP을 삭제하고 실패합니다.

제외 대상은 ZIP뿐이며 `.next/standalone`에 복사된 원본은 그대로 남습니다. 이 폴더를 직접 전달하지 말고 반드시 생성된 ZIP을 전달하세요. 서버 실행에 필요한 환경변수는 ZIP에 담지 말고 운영 서버의 프로세스 환경변수로 주입합니다.

## admin 라우트 기준

- 실제 지원자 관리 기준 경로는 `/admin/applications/**`입니다.
- 기존 호환을 위해 `/admin/applicants/**`는 유지하며, 유효한 지원서 ID는 `/admin/applications/{applicationId}`로 redirect합니다.

## 백엔드팀 실행 방식

압축을 해제한 디렉터리에서 다음 명령으로 Next.js 서버를 실행합니다.

```bash
PORT=3000 HOSTNAME=0.0.0.0 node server.js
```

Windows PowerShell에서는 다음처럼 실행할 수 있습니다.

```powershell
$env:PORT="3000"
$env:HOSTNAME="0.0.0.0"
node server.js
```

## API 프록시 계약

production 통합 배포의 기본 계약은 다음과 같습니다.

```env
NEXT_PUBLIC_API_BASE_URL=/api
```

백엔드 reverse proxy는 요청 경로를 아래처럼 분리합니다.

```text
/api/*  -> 백엔드 API 서버
/*      -> Next.js 프론트 서버
```

프론트 서버는 HTML, Next.js 동적 라우트, 정적 자산을 처리하고, `/api` 요청은 백엔드 서버가 처리합니다.

## 보안 응답 헤더

`next.config.ts`가 Next.js 서버의 페이지, 404, 정적 파일, 이미지 최적화 응답에 다음 헤더를 적용합니다. 본문이 없는 설정 기반 redirect(308) 응답에는 붙지 않으며, 이동한 최종 페이지에 적용됩니다.

| 헤더 | 값 |
| --- | --- |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `SAMEORIGIN` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |

앞단 프록시를 설정할 때는 다음을 지켜 주세요.

- 위 헤더를 프론트 경로(`/*`)에 다시 추가하지 않습니다. Nginx의 `add_header`는 업스트림 헤더를 교체하지 않고 하나 더 붙이므로 같은 헤더가 두 번 전송되고, 값이 다르면 의도하지 않은 정책이 적용될 수 있습니다.
- 프록시에서 값을 통일해 관리해야 한다면 `proxy_hide_header X-Frame-Options;`처럼 업스트림 헤더를 먼저 제거한 뒤 `add_header`로 한 번만 추가합니다.
- `/api/*` 응답은 Next.js를 거치지 않으므로 이 헤더가 붙지 않습니다. 필요하면 백엔드나 프록시의 `/api` 경로에서 설정합니다.
- HTTPS를 종료하는 곳은 프록시이므로 `Strict-Transport-Security`는 앱이 아닌 프록시에서 관리합니다.

CSP는 인라인 스타일, 외부 이미지, Next.js 스크립트를 차단할 수 있어 적용하지 않았습니다.

## 확인 항목

- 대상 OS에서 빌드와 패키징이 성공하고 `ZIP 검증 통과` 메시지와 함께 `release/frontend-standalone.zip`이 생성되어야 합니다.
- 압축 해제 후 `node server.js`로 `/admin`, `/admin/applications`, admin 동적 상세 라우트에 접근할 수 있어야 합니다.
- 브라우저 네트워크 탭에서 API 요청이 `/api/...`로 나가는지 확인합니다.
- `curl -I http://127.0.0.1:3000/`과 프록시를 거친 주소 모두에서 보안 헤더가 각각 한 번씩만 나오는지 확인합니다.
