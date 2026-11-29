import { section } from "@rsc-kit/core/section";
import { NavUser } from "@/components/nav-user";
import { currentUser, toUser } from "@/lib/auth";

// The signed-in user in the sidebar, as a section so a save that renames them
// - Settings/Profile::update - refreshes it without the whole document.
async function SignedInUser() {
    const user = await currentUser();

    return user ? <NavUser user={toUser(user)} /> : null;;
}

const UserMenu = section("user-menu", SignedInUser);

export default UserMenu;
