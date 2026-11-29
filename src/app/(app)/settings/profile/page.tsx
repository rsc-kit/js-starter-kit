import type { Metadata } from "@rsc-kit/core/metadata";
import { Suspense } from "react";
import DeleteUser from "@/components/delete-user";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/guards";
import { toUser } from "@/lib/auth";
import { mustVerifyEmail } from "@/lib/shared";
import { status as flashed } from "@/lib/status";
import { ProfileForm } from "./profile-form";

export const name = "profile.edit";

export const metadata: Metadata = { title: "Profile settings" };

// The page is stored at build; only the form, which shows the visitor's own
// name and email, waits on the request.
export default function Profile() {
    return (
        <>
            <h1 className="sr-only">Profile settings</h1>

            <Suspense fallback={<ProfileFormSkeleton />}>
                <SignedInProfile />
            </Suspense>

            <DeleteUser />
        </>
    );
}

async function SignedInProfile() {
    const [user, status] = await Promise.all([requireUser(), flashed()]);

    return (
        <ProfileForm
            user={toUser(user)}
            mustVerifyEmail={mustVerifyEmail}
            status={status}
        />
    );
}

function ProfileFormSkeleton() {
    return (
        <div className="space-y-6">
            <div className="space-y-2">
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-4 w-64" />
            </div>
            {[0, 1].map((field) => (
                <div key={field} className="grid gap-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-9 w-full" />
                </div>
            ))}
            <Skeleton className="h-9 w-16" />
        </div>
    );
}
