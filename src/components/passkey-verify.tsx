"use client";

import { visit } from "@rsc-kit/core/router";
import type { Route } from "@rsc-kit/core/routes";
import { KeyRound } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import InputError from "@/components/input-error";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";

const subscribe = () => () => {};
// The test @laravel/passkeys makes, without loading it to ask. False on the
// server, where there is no browser: the button appears once hydrated.
const browserSupported = () => typeof window.PublicKeyCredential === "function";

type Props = {
    routes?: {
        options: string;
        submit: string;
    };
    label?: string;
    loadingLabel?: string;
    separator?: string;
};

export default function PasskeyVerify({
    routes,
    label,
    loadingLabel,
    separator,
}: Props = {}) {
    const isSupported = useSyncExternalStore(subscribe, browserSupported, () => false);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const verify = async () => {
        setIsLoading(true);
        setError(null);

        try {
            // Loaded on the tap. The WebAuthn client was in the sign-in
            // page's JavaScript for every visitor, and most sign in with a
            // password.
            const { Passkeys } = await import("@laravel/passkeys");
            const response = await Passkeys.verify(routes ? { routes } : {});

            // The backend's answer: the url to go on to, after signing in or confirming.
            void visit((response.redirect ?? "/dashboard") as Route);
        } catch (failure) {
            // Passkeys.verify() throws its own errors with a message to show.
            setError(failure instanceof Error ? failure.message : "An unknown error occurred.");
        } finally {
            setIsLoading(false);
        }
    };

    if (!isSupported) {
        return null;
    }

    return (
        <>
            <div className="grid gap-2">
                <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={verify}
                    disabled={isLoading}
                >
                    {isLoading ? <Spinner /> : <KeyRound className="h-4 w-4" />}
                    {isLoading
                        ? (loadingLabel ?? "Authenticating...")
                        : (label ?? "Sign in with a passkey")}
                </Button>
                {error && (
                    <InputError message={error} className="text-center" />
                )}
            </div>

            <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                    <Separator className="w-full" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-background px-2 text-muted-foreground">
                        {separator ?? "Or continue with email"}
                    </span>
                </div>
            </div>
        </>
    );
}
