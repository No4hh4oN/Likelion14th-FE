# 배포 가이드

이 프로젝트는 admin 동적 라우트와 인증 기반 화면을 사용하므로 더 이상 `out/` 정적 export 방식으로 배포하지 않습니다. 백엔드팀에 전달하는 기본 산출물은 Next.js standalone 서버 번들입니다.

## 정적 HTML 산출물이 없는 이유

`frontend-standalone.zip`은 정적 사이트 산출물이 아니므로 `index.html` 파일이 없는 것이 정상입니다. 압축 파일의 진입점은 HTML 파일이 아니라 `server.js`입니다.

Next.js standalone 번들은 요청이 들어올 때 `server.js`가 라우트별 HTML과 정적 자산을 처리합니다. 따라서 백엔드 통합 배포에서는 압축을 푼 뒤 Node 프로세스로 `server.js`를 실행하고, reverse proxy가 브라우저 요청을 Next.js 프론트 서버로 전달해야 합니다.

## 배포 산출물 만들기

빌드 환경에는 개발 의존성이 지원하는 Node.js `^20.19.0 || ^22.13.0 || >=24`와 npm을 준비하세요. 완성된 standalone 서버의 Node.js 요구 버전은 기존과 같은 `>=20.9.0`입니다.

`NEXT_PUBLIC_API_BASE_URL=/api`는 **빌드 시점에 클라이언트 번들에 고정**됩니다. `node server.js` 실행 시 값을 바꿔도 반영되지 않으므로 변경하려면 다시 빌드하세요.

Windows에서 만든 번들에는 `sharp-win32-x64.node` 같은 OS 종속 바이너리와 Windows 경로 구분자가 포함됩니다. **Linux 운영 배포 시 반드시 대상 Linux 환경에서 `npm ci`, 빌드, 패키징을 모두 수행하고 이미지 최적화 동작까지 확인하세요.**

### Windows PowerShell

```powershell
npm ci
$env:NEXT_PUBLIC_API_BASE_URL="/api"
npm.cmd run build
npm run package:standalone
```

### Linux 및 macOS

`scripts/package-standalone.ps1`은 Windows PowerShell 전용입니다. Linux와 macOS에서는 프로젝트 루트에서 `zip`을 사용해 수동으로 패키징합니다.

```bash
npm ci
NEXT_PUBLIC_API_BASE_URL=/api npm run build
cp -R .next/static .next/standalone/.next/
cp -R public .next/standalone/
cp DEPLOYMENT.md .next/standalone/README.md
mkdir -p release
(cd .next/standalone && zip -qr - .) > release/frontend-standalone.zip
```

### ZIP 구성과 전달 전 점검

`release/frontend-standalone.zip`에는 다음 항목이 포함됩니다.

- `.next/standalone`
- `.next/static`
- `public`
- `README.md` (`DEPLOYMENT.md` 복사본)

Next.js가 빌드 머신의 `.env`, `.env.production` 등을 standalone 번들에 복사할 수 있습니다. ZIP 전달 전에 숨김 파일까지 확인하고 민감한 환경변수 파일이 포함되었다면 제외한 뒤 다시 패키징하세요.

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

## 확인 항목

- 대상 OS에서 빌드와 패키징이 성공하고 `release/frontend-standalone.zip`이 생성되어야 합니다.
- 압축 해제 후 `node server.js`로 `/admin`, `/admin/applications`, admin 동적 상세 라우트에 접근할 수 있어야 합니다.
- 브라우저 네트워크 탭에서 API 요청이 `/api/...`로 나가는지 확인합니다.
