"use client";

import { Form } from "@rsc-kit/core/form";
import { useId, useRef } from "react";
import Heading from "@/components/heading";
import InputError from "@/components/input-error";
import PasswordInput from "@/components/password-input";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import * as profile from "@/server-actions/settings/profile";

export default function DeleteUser() {
    const passwordInput = useRef<HTMLInputElement>(null);

    // Unique per mount: a page the visitor left stays mounted, hidden, and
    // its fields would otherwise share these ids - and take the labels.
    const id = useId();

    return (
        <div className="space-y-6">
            <Heading
                variant="small"
                title="Delete account"
                description="Delete your account and all of its resources"
            />
            <div className="space-y-4 rounded-lg border border-red-100 bg-red-50 p-4 dark:border-red-200/10 dark:bg-red-700/10">
                <div className="relative space-y-0.5 text-red-600 dark:text-red-100">
                    <p className="font-medium">Warning</p>
                    <p className="text-sm">
                        Please proceed with caution, this cannot be undone.
                    </p>
                </div>

                <Dialog>
                    <DialogTrigger
                        render={
                            <Button
                                variant="destructive"
                                data-test="delete-user-button"
                            />
                        }
                    >
                        Delete account
                    </DialogTrigger>
                    <DialogContent>
                        <DialogTitle>
                            Are you sure you want to delete your account?
                        </DialogTitle>
                        <DialogDescription>
                            Once your account is deleted, all of its resources
                            and data will also be permanently deleted. Please
                            enter your password to confirm you would like to
                            permanently delete your account.
                        </DialogDescription>

                        <Form
                            action={profile.destroy}
                            onError={() => passwordInput.current?.focus()}
                            className="space-y-6"
                        >
                            {({
                                reset,
                                clearErrors,
                                pending,
                                error,
                                formError,
                            }) => (
                                <>
                                    <div className="grid gap-2">
                                        <Label
                                            htmlFor={`${id}-password`}
                                            className="sr-only"
                                        >
                                            Password
                                        </Label>

                                        <PasswordInput
                                            id={`${id}-password`}
                                            name="password"
                                            ref={passwordInput}
                                            placeholder="Password"
                                            autoComplete="current-password"
                                        />

                                        <InputError
                                            message={error("password")}
                                        />
                                    </div>

                                    <InputError
                                        message={formError}
                                        role="alert"
                                    />

                                    <DialogFooter className="gap-2">
                                        <DialogClose
                                            render={
                                                <Button
                                                    variant="secondary"
                                                    onClick={() => {
                                                        reset();
                                                        clearErrors();
                                                    }}
                                                />
                                            }
                                        >
                                            Cancel
                                        </DialogClose>

                                        <Button
                                            variant="destructive"
                                            disabled={pending}
                                            type="submit"
                                            data-test="confirm-delete-user-button"
                                        >
                                            Delete account
                                        </Button>
                                    </DialogFooter>
                                </>
                            )}
                        </Form>
                    </DialogContent>
                </Dialog>
            </div>
        </div>
    );
}
