/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: "default-src 'self'; script-src 'self' 'unsafe-eval' 'unsafe-inline' 'wasm-unsafe-eval' 'inline-speculation-rules' *.googleapis.com https: http://localhost:*; style-src 'self' 'unsafe-inline' *.googleapis.com https://fonts.googleapis.com http://fonts.googleapis.com; img-src 'self' data: https: blob: http:; font-src 'self' data: *.gstatic.com https://fonts.gstatic.com http://fonts.gstatic.com; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://ipapi.co ws://localhost:* wss://localhost:* http://localhost:*; frame-src 'self';"
          },
        ],
      },
    ]
  },
  images: {
    remotePatterns: [
      {
        protocol: 'http',
        hostname: 'localhost',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '**.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'images.pexels.com',
      },
      {
        protocol: 'https',
        hostname: 'cdn.pixabay.com',
      },
    ],
    unoptimized: true,
    dangerouslyAllowSVG: true,
    contentDispositionType: 'attachment',
  },
}

module.exports = nextConfig

