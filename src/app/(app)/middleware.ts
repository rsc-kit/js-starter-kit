import { slideSession } from '@/lib/auth';
import { requireUser } from '@/lib/guards';

export default async function middleware() {
    await requireUser();
    await slideSession();
}
