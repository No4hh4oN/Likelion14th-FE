# LIKELION 14TH – Frontend Repository

멋쟁이사자처럼 14기 신입 부원 모집 및 운영을 위한 프론트엔드입니다. Next.js App Router, React, TypeScript, Axios를 사용합니다.

[공개 사이트](https://syu-likelion.org) · [관리자 페이지](https://syu-likelion.org/admin)

## 로컬 실행

개발 및 린트에는 Node.js `^20.19.0 || ^22.13.0 || >=24`와 npm이 필요합니다. 저장소 루트에서 실행하고 Windows PowerShell에서는 아래 `cp` 대신 `Copy-Item .env.example .env.local`을 사용합니다.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

[http://localhost:3000](http://localhost:3000)에서 확인합니다. API 연동에는 별도로 실행 중인 백엔드가 필요합니다. 백엔드 주소가 다르면 `.env.local`을 수정하고 개발 서버를 다시 시작합니다.

| 환경변수 | 예시 | 용도 |
| --- | --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | `/api` | 브라우저의 API 기본 경로입니다. 빌드 시 번들에 포함되므로 변경하면 다시 빌드합니다. |
| `BACKEND_API_BASE_URL` | `http://127.0.0.1:8090` | 개발 서버가 `/api/*` 요청을 전달할 백엔드 주소입니다. 경로 `/api`는 개발 서버가 붙입니다. |

API 연동 작업 전에는 팀에서 공유한 `api-docs.json`을 저장소 루트에 두고 요청과 응답 명세를 확인합니다. `.env.local`과 `api-docs.json`은 Git에서 제외됩니다.

## 주요 명령어

| 명령어 | 용도 |
| --- | --- |
| `npm run dev` | 로컬 개발 서버 실행 |
| `npm run lint` | ESLint 검사 |
| `npm run build` | Next.js 프로덕션 빌드 및 `.next/standalone/` 생성 |
| `npm run package:standalone` | Windows PowerShell에서 반드시 `npm.cmd run build`를 먼저 실행한 뒤 `npm run package:standalone`을 실행합니다. 정적 파일을 포함한 `release/frontend-standalone.zip`이 생성됩니다. |

`eslint-suppressions.json`은 의존성 업데이트 시점의 React Hooks 위반 건수를 파일별·규칙별로 기록합니다. 이 건수를 초과하면 린트가 실패합니다. 기존 위반을 수정한 뒤에는 `npm run lint -- --prune-suppressions`로 해결된 항목을 정리합니다.

운영 환경에서는 리버스 프록시가 `/api` 요청을 백엔드로 전달해야 합니다. 대상 OS별 패키징과 서버 실행 방법은 [standalone 배포 가이드](DEPLOYMENT.md)를 참고하세요.

## 프로젝트 구조

```text
app/(public)/       # 공개 사이트 라우팅과 레이아웃
app/admin/          # 관리자 라우팅과 레이아웃
features/           # public, admin 도메인별 화면, API, 타입과 비즈니스 로직
components/layout/  # 헤더와 사이드바 등 공통 레이아웃 컴포넌트
lib/                # Axios 클라이언트와 인증 등 공통 유틸리티
styles/             # 전역 스타일
public/             # 이미지, 폰트 등 정적 자원
scripts/            # standalone 패키징 스크립트
docs/               # 운영 및 후속 작업 참고 문서
```

## 협업

배포 브랜치는 `main`, 개발 브랜치는 `dev`입니다. 이슈별 작업 브랜치는 `feat/#45` 형식으로 만듭니다. 코드 작성과 검증 기준은 [작업 규칙](AGENTS.md)을 참고하세요.

프론트엔드 기여자 · 장준익, 박정우
