import type { NextConfig } from "next";

const isProductionBuild = process.env.NODE_ENV === "production";
const COMMON_SPACE_IMAGE_CDN_HOSTNAME = "cdn.syu-likelion.org";

/**
 * 모든 응답에 적용하는 기본 보안 헤더입니다.
 * 앞단 프록시가 같은 헤더를 추가하면 값이 중복되므로 이 목록을 바꿀 때 DEPLOYMENT.md도 함께 갱신합니다.
 */
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

/** 상위 폴더에 잠금 파일이 있어도 standalone 번들 루트에 서버 진입점을 생성합니다. */
const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: __dirname,
  /** 페이지와 정적 파일을 포함한 모든 경로에 기본 보안 헤더를 붙입니다. */
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  /** 기존 공통공간 링크의 하위 경로를 유지해 새 주소로 영구 이동합니다. */
  async redirects() {
    return [
      {
        source: "/14/common-space",
        destination: "/14/commonSpace",
        permanent: true,
      },
      {
        source: "/14/common-space/:path*",
        destination: "/14/commonSpace/:path*",
        permanent: true,
      },
    ];
  },
  images: {
    qualities: [75, 90, 100],
    remotePatterns: [
      {
        protocol: "https",
        hostname: COMMON_SPACE_IMAGE_CDN_HOSTNAME,
      },
    ],
  },
};

if (!isProductionBuild) {
  nextConfig.rewrites = async () => {
    const backendBaseUrl = process.env.BACKEND_API_BASE_URL;

    if (!backendBaseUrl) {
      return [];
    }

    return [
      {
        source: "/api/:path*",
        destination: `${backendBaseUrl}/api/:path*`,
      },
    ];
  };
}

export default nextConfig;
