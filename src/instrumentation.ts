import { checkEnvironment } from '@/lib/config';

// Runs once, before any page: a server started without its secret says so
// here, by name, and stops, rather than answering every visitor with an error.
checkEnvironment();
