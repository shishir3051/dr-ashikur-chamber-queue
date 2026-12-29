import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Noto_Sans_Bengali, Plus_Jakarta_Sans } from "next/font/google";
import { ClinicProvider } from "@/store/clinic-store";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-ui",
  weight: ["400", "500", "600", "700"],
});

const notoSansBn = Noto_Sans_Bengali({
  subsets: ["bengali"],
  variable: "--font-bengali-sans",
  weight: ["400", "500", "600", "700"],
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono-code",
  weight: ["500", "600", "700"],
});

const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL}`
  : "http://localhost:3000";

export const viewport: Viewport = {
  themeColor: "#143661",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "ডা. আশিকুর রহমান — চেম্বার সিরিয়াল ও কিউ ব্যবস্থাপনা",
  description:
    "ডা. আশিকুর রহমান (রেজিস্ট্রার, মেডিসিন বিভাগ, কুমিল্লা মেডিকেল কলেজ হাসপাতাল)-এর রিয়েল-টাইম রিসেপশন, ডাক্তার কনসোল এবং ওয়েটিং রুম টিভি সিরিয়াল ম্যানেজমেন্ট সিস্টেম।",
  icons: {
    icon: [
      { url: "/favicon.svg?v=2", type: "image/svg+xml" },
    ],
    shortcut: "/favicon.svg?v=2",
    apple: "/images/dr-ashikur-rahman.jpg",
  },
  openGraph: {
    title: "ডা. আশিকুর রহমান — চেম্বার সিরিয়াল ও কিউ ব্যবস্থাপনা",
    description:
      "রিসেপশন, ডাক্তার কনসোল ও ওয়েটিং রুম টিভি — আধুনিক ও শৃঙ্খলাপূর্ণ চেম্বার সেবা।",
    type: "website",
    locale: "bn_BD",
    images: [
      {
        url: "/images/dr-ashikur-rahman.jpg",
        width: 1200,
        height: 1200,
        alt: "ডা. আশিকুর রহমান",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "ডা. আশিকুর রহমান — চেম্বার সিরিয়াল ও কিউ ব্যবস্থাপনা",
    description:
      "রিসেপশন, ডাক্তার কনসোল ও ওয়েটিং রুম টিভি — আধুনিক ও শৃঙ্খলাপূর্ণ চেম্বার সেবা।",
    images: ["/images/dr-ashikur-rahman.jpg"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="bn"
      className={`lang-bn ${jakarta.variable} ${notoSansBn.variable} ${jetbrains.variable}`}
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,500;0,6..72,600;0,6..72,700;1,6..72,500&family=Noto+Serif+Bengali:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen antialiased">
        <ClinicProvider>{children}</ClinicProvider>
      </body>
    </html>
  );
}
