import type { ReactNode } from "react";
import SettingsLayout from "@/layouts/settings/layout";

// The settings pages share their heading, tabs and breadcrumb, so switching
// tabs renders only the page below them.
export default function Settings({ children }: { children: ReactNode }) {
    return <SettingsLayout>{children}</SettingsLayout>;
}
