/** @type {import('next').NextConfig} */
const nextConfig = {
  // Storage uses Node's built-in `node:sqlite` (no native build step needed).
  // Keep the document parsers out of the bundler — they use Node APIs and pdfjs.
  experimental: {
    serverComponentsExternalPackages: ['pdf-parse', 'mammoth'],
  },

  webpack: (config, { dev }) => {
    if (dev) {
      // In dev, use an in-memory cache instead of the on-disk one (.next/cache).
      // The on-disk webpack cache is what corrupts on Windows when an external
      // editor/AI agent (e.g. Zed) rewrites many files quickly while the dev
      // server is recompiling, causing "Cannot find module './NNN.js'".
      // In-memory cache is rebuilt cleanly on every change — a bit slower, far
      // more stable. Production builds are unaffected.
      config.cache = { type: 'memory' };
    }
    return config;
  },
};

module.exports = nextConfig;
