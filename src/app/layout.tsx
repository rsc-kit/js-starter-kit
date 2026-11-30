import "../css/sources.css";
import type { Metadata } from "@rsc-kit/core/metadata";
import type { ReactNode } from "react";
import { ThemeProvider } from "@/components/theme-provider";
import instrumentSans from "@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2?url";

const appName = import.meta.env.VITE_APP_NAME || "rsc-kit";

export const metadata: Metadata = {
    title: { template: `%s - ${appName}`, default: appName },
    icons: {
        icon: [
            { url: "/favicon.ico", sizes: "any" },
            { url: "/favicon.svg", type: "image/svg+xml" },
        ],
        apple: "/apple-touch-icon.png",
    },
};

// The appearance is the browser's to remember: next-themes writes it to
// localStorage and sets the class before the first paint, so no page has to
// read a cookie for it and every page that reads nothing else is stored.
export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="en" suppressHydrationWarning>
            <head>
                {/* The body text's face, asked for with the document rather
                    than once the stylesheet is parsed: the text paints in it
                    sooner, and moves less when it lands. */}
                <link
                    rel="preload"
                    href={instrumentSans}
                    as="font"
                    type="font/woff2"
                    crossOrigin="anonymous"
                />
            </head>
            <body className="font-sans antialiased">
                <ThemeProvider
                    attribute="class"
                    defaultTheme="system"
                    enableSystem
                    storageKey="appearance"
                    disableTransitionOnChange
                >
                    {children}
                </ThemeProvider>
            </body>
        </html>
    );
}
