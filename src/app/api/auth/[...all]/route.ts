import { auth } from '@/lib/auth';

// Better Auth's own endpoints, under /api/auth: an OAuth provider's redirect
// and callback, once one is added, and its browser client. The kit's forms do
// not use them - they post to server actions that call `auth.api` - and the
// ones that would step around the kit's own checks are switched off in
// src/lib/auth.ts.
export const GET = (request: Request) => auth.handler(request);
export const POST = GET;
