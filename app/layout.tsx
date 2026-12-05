import type { Metadata } from 'next';
import './globals.css';
import './glass.css';
import './motion.css';
import './polish.css';
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
export const metadata: Metadata = { metadataBase: siteUrl ? new URL(siteUrl) : undefined, title: 'Caabana — A-frame cabin stays in Sri Lanka', description: 'Find your slow escape. Discover Bliss and Escape, intimate A-frame cabin stays in Sri Lanka.', other: {'page-type':'place','site-kind':'other','page-kind':'place'}, openGraph: {title:'Caabana — Cabin stays in Sri Lanka',description:'Discover Bliss and Escape. Private A-frame cabins for day retreats and overnight stays.',images:siteUrl ? [{url:'/images/hero.webp',width:1536,height:1024,alt:'Caabana A-frame cabin concept'}] : []} };
export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) { return <html lang="en" data-type="place"><body>{children}</body></html>; }
