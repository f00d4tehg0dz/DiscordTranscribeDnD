import type { NextConfig } from "next";

const nextConfig: NextConfig = {
    async headers() {
      return [
        {
          source: '/:path*',
          headers: [
            {
              key: 'X-Frame-Options',
              value: 'DENY',
            },
          ],
        },
      ];
    },
    // Increase the header size limit
    experimental: {
      largePageDataBytes: 128 * 100000, // 128KB
    },
    // Configure cookie options
    cookies: {
      sessionToken: {
        name: 'next-auth.session-token',
        options: {
          httpOnly: true,
          sameSite: 'lax',
          path: '/',
          secure: process.env.NODE_ENV === 'production',
          maxAge: 30 * 24 * 60 * 60, // 30 days
        },
      },
    },
};

export default nextConfig;
