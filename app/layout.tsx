import type { Metadata } from 'next';
import './globals.css';
import './glass.css';
export const metadata: Metadata = { title: 'Caabana — A little closer to nowhere', description: 'Find your slow escape. Discover Bliss and Escape, intimate A-frame cabin stays in Sri Lanka.' };
export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) { return <html lang="en"><body>{children}</body></html>; }
