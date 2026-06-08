import type { Metadata, Viewport } from "next";
import dynamic from "next/dynamic";
import "./globals.css";
import { SidebarProvider } from "@/components/SidebarContext";
import { DisplaySettingsProvider } from "@/components/DisplaySettingsContext";
import Sidebar from "@/components/Sidebar";
import SplashScreen from "@/components/SplashScreen";

const GlobalSearch = dynamic(() => import("@/components/GlobalSearch"), {
  ssr: false,
});
const GlobalShortcuts = dynamic(() => import("@/components/GlobalShortcuts"), {
  ssr: false,
});
const ReminderNotifier = dynamic(
  () => import("@/components/ReminderNotifier"),
  { ssr: false },
);
import MobileNav from "@/components/MobileNav";

export const metadata: Metadata = {
  title: "ZeroArc",
  description: "Your personal self-hosted AI hub",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                var t = localStorage.getItem('theme');
                if (!t) {
                  t = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
                }
                document.documentElement.setAttribute('data-theme', t);
              })();
            `,
          }}
        />
      </head>
      <body>
        <DisplaySettingsProvider>
          <SidebarProvider>
            <SplashScreen />
            <div className="app-shell">
              <Sidebar />
              <main className="main-content">{children}</main>
            </div>
            <MobileNav />
            <GlobalSearch />
            <GlobalShortcuts />
            <ReminderNotifier />
          </SidebarProvider>
        </DisplaySettingsProvider>
      </body>
    </html>
  );
}
