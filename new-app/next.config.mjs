import path from "node:path";
import { fileURLToPath } from "node:url";
import { appRouteRedirects } from "./lib/app-route-redirects.mjs";

const appDir = path.dirname(fileURLToPath(import.meta.url));

const isCoolifyBuild = Boolean(process.env.COOLIFY_RESOURCE_UUID);
const featureScreenwriting = process.env.FEATURE_SCREENWRITING ?? "0";
/**
 * LC9 (item 8, Tony's test: the old Builder UI stayed on screen after a deploy until a hard refresh). One id per build, inlined
 * into the client bundle AND the server bundle at build time; the live stream sends the server's id on every (re)connect and a
 * page whose own id differs offers a reload. The commit when the build platform gives one, else the build's start time.
 */
const buildId =
  process.env.SOURCE_COMMIT?.trim() ||
  process.env.COOLIFY_BRANCH_COMMIT?.trim() ||
  process.env.VERCEL_GIT_COMMIT_SHA?.trim() ||
  `t${Date.now()}`;

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    NEXT_PUBLIC_FEATURE_SCREENWRITING: featureScreenwriting,
    NEXT_PUBLIC_BUILD_ID: buildId,
  },
  experimental: {
    agentUpgrade: "security",
    proxyClientMaxBodySize: "12mb",
  },
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  output: "standalone",
  // Media file routes must not be gzipped (players need Range and Content-Length).
  compress: false,
  outputFileTracingIncludes: {
    "/api/ad-studio/**": ["./lib/server/ad-studio/style-refs/**/*"],
  },
  serverExternalPackages: ["@prisma/client", "prisma", "livekit-server-sdk", "@deepseek-ai/cordis", "@deepseek-ai/dsh-client-connection", "@deepseek-ai/dsh-api-gateway", "@deepseek-ai/dsh-typert-registry", "@deepseek-ai/dsh-api-session-controller", "ws", "undici"],
  typescript: {
    ignoreBuildErrors: isCoolifyBuild || true,
  },
  images: {
    unoptimized: true,
  },
  outputFileTracingRoot: appDir,
  turbopack: {
    root: appDir,
  },
  async redirects() {
    return [
      ...appRouteRedirects,
      {
        source: "/streamer",
        destination: "/app/streamer",
        permanent: false,
      },
      {
        source: "/favicon.ico",
        destination: "/icon-light-32x32.png",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/app/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-store, must-revalidate",
          },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: https:",
              "media-src 'self' blob: https:",
              "frame-src 'self' https://*.sites.transovo.ai",
              "connect-src 'self' https: wss://*.livekit.cloud wss://*.livekit.io https://*.livekit.cloud https://*.turn.livekit.cloud https://*.b-cdn.net",
              "worker-src 'self' blob:",
            ].join("; "),
          },
        ],
      },
      {
        source: "/",
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-store, must-revalidate",
          },
        ],
      },
      {
        source: "/api/agent-lab/file",
        headers: [
          { key: "Cache-Control", value: "private, no-store, no-transform" },
          { key: "X-Accel-Buffering", value: "no" },
        ],
      },
    ];
  },
};

export default nextConfig;
