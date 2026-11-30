import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import SettingsLayout from "@/layouts/settings/layout";

// The settings pages share their heading, tabs and breadcrumb, so switching
// tabs renders only the page below them. The toasts are theirs too: nothing
// outside settings raises one.
export default function Settings({ children }: { children: ReactNode }) {
    return (
        <>
            <SettingsLayout>{children}</SettingsLayout>
            <Toaster />
        </>
    );
}
