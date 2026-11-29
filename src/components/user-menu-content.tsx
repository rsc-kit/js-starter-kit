'use client';

import { Form } from '@rsc-kit/core/form';
import Link from '@rsc-kit/core/Link';
import { LogOut, Settings } from 'lucide-react';
import {
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { UserInfo } from '@/components/user-info';
import { useMobileNavigation } from '@/hooks/use-mobile-navigation';
import * as session from '@/server-actions/session';
import type { User } from '@/types';

type Props = {
    user: User;
};

export function UserMenuContent({ user }: Props) {
    const cleanup = useMobileNavigation();

    return (
        <>
            <DropdownMenuLabel className="p-0 font-normal">
                <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                    <UserInfo user={user} showEmail={true} />
                </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
                <DropdownMenuItem
                    render={
                        <Link
                            className="block w-full cursor-pointer"
                            href="/settings/profile"
                            onClick={cleanup}
                        />
                    }
                >
                    <Settings className="mr-2" />
                    Settings
                </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <Form action={session.destroy} onSubmit={cleanup}>
                <DropdownMenuItem
                    nativeButton
                    render={
                        <button
                            type="submit"
                            className="block w-full cursor-pointer"
                            data-test="logout-button"
                        />
                    }
                >
                    <LogOut className="mr-2" />
                    Log out
                </DropdownMenuItem>
            </Form>
        </>
    );
}
