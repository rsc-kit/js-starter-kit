import { requireGuest } from '@/lib/guards';

export default async function middleware() {
    await requireGuest();
}
