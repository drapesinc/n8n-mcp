import type { RequestHandler } from 'express';
export declare const PLACEHOLDER_AUTH_TOKEN_MESSAGE = "CRITICAL SECURITY ERROR: Cannot start with a placeholder AUTH_TOKEN from the documentation. Generate secure token: openssl rand -base64 32";
export declare function isPlaceholderAuthToken(token: string): boolean;
export declare function createHostOriginGuard(env?: Record<string, string | undefined>): RequestHandler;
//# sourceMappingURL=http-hardening.d.ts.map