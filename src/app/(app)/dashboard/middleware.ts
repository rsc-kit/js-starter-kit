import { requireVerified } from '@/lib/guards';

export default async function middleware() {
    await requireVerified();
}
