import type { NextConfig } from "next";

const isProductionBuild = process.env.NODE_ENV === "production";
const COMMON_SPACE_IMAGE_CDN_HOSTNAME = "cdn.syu-likelion.org";

/** 상위 폴더에 잠금 파일이 있어도 standalone 번들 루트에 서버 진입점을 생성합니다. */
const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: __dirname,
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
