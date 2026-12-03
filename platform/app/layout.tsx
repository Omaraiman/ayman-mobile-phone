import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'دفتر لغتي | الأستاذ أيمن السعيد شريف',
  description: 'دروس لغتي ومتابعة طلاب الصف الثالث الابتدائي بإشراف الأستاذ أيمن السعيد شريف.',
  icons: {icon: '/favicon.svg'},
};

export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) {
  return <html lang="ar" dir="rtl"><body>{children}<script type="module" src="/account-bridge/library-sync.js"/></body></html>;
}
