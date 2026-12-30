"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PLACEHOLDER_AUTH_TOKEN_MESSAGE = void 0;
exports.isPlaceholderAuthToken = isPlaceholderAuthToken;
exports.createHostOriginGuard = createHostOriginGuard;
const logger_1 = require("./logger");
const PLACEHOLDER_AUTH_TOKENS = new Set([
    'replace_this_auth_token_32_chars_min_abcdefgh',
    'your-secure-token-here',
    'your-secure-token-32-chars-min',
    'your-secure-32-char-token',
    'your-auth-token-here',
    'your_auth_token_here',
    'your_auth_token',
    'your-token',
    'your-auth-token',
    'your-token-here',
    'your-secure-token',
    'your-secure-auth-token-here',
    'your-secure-token-min-32-chars',
    'your-secure-token-minimum-32-characters',
    'your-generated-token-here',
    'your-generated-secure-token-here',
    'development-token-change-in-production',
    'docker-test-token',
    'secure-random-32-char-token',
    'test-secure-token-123456789',
    'test-token-minimum-32-chars-long',
]);
exports.PLACEHOLDER_AUTH_TOKEN_MESSAGE = 'CRITICAL SECURITY ERROR: Cannot start with a placeholder AUTH_TOKEN from the documentation. Generate secure token: openssl rand -base64 32';
function isPlaceholderAuthToken(token) {
    const value = token.trim().toLowerCase();
    return PLACEHOLDER_AUTH_TOKENS.has(value) || /^<.*>$/.test(value);
}
function normalizeOrigin(item) {
    try {
        const { origin } = new URL(item);
        return origin === 'null' ? item : origin;
    }
    catch {
        return item;
    }
}
function parseList(value, normalize = (item) => item) {
    const items = (value ?? '')
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean)
        .map(normalize);
    return items.length > 0 ? new Set(items) : null;
}
function createHostOriginGuard(env = process.env) {
    const hosts = parseList(env.N8N_MCP_ALLOWED_HOSTS);
    const origins = parseList(env.N8N_MCP_ALLOWED_ORIGINS, normalizeOrigin);
    return (req, res, next) => {
        if (req.path === '/health') {
            next();
            return;
        }
        if (hosts) {
            const host = (req.headers.host ?? '').toLowerCase();
            if (!hosts.has(host) && !hosts.has(host.replace(/:\d+$/, ''))) {
                logger_1.logger.warn('Request refused: Host is not in N8N_MCP_ALLOWED_HOSTS', { host: host.slice(0, 200) });
                res.status(403).json({ error: 'Forbidden host' });
                return;
            }
        }
        const origin = req.headers.origin;
        if (origins && origin !== undefined && !origins.has(origin.toLowerCase())) {
            logger_1.logger.warn('Request refused: Origin is not in N8N_MCP_ALLOWED_ORIGINS', { origin: origin.slice(0, 200) });
            res.status(403).json({ error: 'Forbidden origin' });
            return;
        }
        next();
    };
}
//# sourceMappingURL=http-hardening.js.map