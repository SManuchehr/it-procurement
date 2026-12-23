import { defineConfig } from 'vitest/config';
// tests/*.test.ts need the Firestore emulator on port 8787, see docs/admin.md.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], testTimeout: 30000, hookTimeout: 30000 } });
