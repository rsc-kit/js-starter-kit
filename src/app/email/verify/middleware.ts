import { requireUnverified } from '@/lib/guards';

export default async function middleware() {
    await requireUnverified();
}
