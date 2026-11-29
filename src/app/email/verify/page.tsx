import type { Metadata } from "@rsc-kit/core/metadata";
import AuthLayout from "@/layouts/auth-layout";
import { LinkSent } from "@/lib/status";
import { ResendForm } from "./resend-form";

// Where `verified` sends someone who has not, and the url the backend's
// notification links back to.
export const name = "verification.notice";

export const metadata: Metadata = { title: "Email verification" };

export default function VerifyEmail() {
    return (
        <AuthLayout
            title="Email verification"
            description="Please verify your email address by clicking on the link we just emailed to you."
        >
            <LinkSent />

            <ResendForm />
        </AuthLayout>
    );
}
