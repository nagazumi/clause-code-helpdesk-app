import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // トップは利用者向けポータルへ。スタッフは /login から /admin に入る
  async redirects() {
    return [{ source: "/", destination: "/portal", permanent: false }];
  },
  // 他のサイトの iframe に埋め込めないようにする（クリックジャッキング対策）
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      // 招待・リセットのリンクのトークンは URL に載る。他のサイトへ Referer で漏らさず、キャッシュもさせない
      {
        source: "/setup-password",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
