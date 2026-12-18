import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Let the hosted preview proxy (https://<port>-<sandbox>.e2b.app) reach the dev server.
  allowedDevOrigins: ['*.e2b.app', '*.e2b.dev', 'localhost', '127.0.0.1'],
};

export default nextConfig;
