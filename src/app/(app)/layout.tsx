import { Suspense, type ReactNode } from "react";
import { AppContent } from "@/components/app-content";
import { AppShell } from "@/components/app-shell";
import { AppSidebar } from "@/components/app-sidebar";
import { NavUserSkeleton } from "@/components/nav-user";
import { TooltipProvider } from "@/components/ui/tooltip";
import UserMenu from "./user-menu.section";

// The shell renders at once: the sidebar, its links and the page. Only the
// user menu waits on the backend for the signed-in user, and only it shows a
// skeleton while it does. Whether the sidebar is collapsed is the browser's
// to remember, and it reads its own cookie (components/ui/sidebar.tsx): read
// here, it kept every page from being stored at build.
export default function AppLayout({ children }: { children: ReactNode }) {
    return (
        <TooltipProvider delay={0}>
            <AppShell variant="sidebar">
                <AppSidebar
                    userMenu={
                        <Suspense fallback={<NavUserSkeleton />}>
                            <UserMenu />
                        </Suspense>
                    }
                />
                <AppContent variant="sidebar" className="min-w-0 overflow-x-clip">
                    {children}
                </AppContent>
            </AppShell>
        </TooltipProvider>
    );
}
