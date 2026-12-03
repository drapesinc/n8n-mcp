"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LATEST_PROTOCOL_VERSION = void 0;
exports.negotiateProtocolVersion = negotiateProtocolVersion;
const types_js_1 = require("@modelcontextprotocol/sdk/types.js");
Object.defineProperty(exports, "LATEST_PROTOCOL_VERSION", { enumerable: true, get: function () { return types_js_1.LATEST_PROTOCOL_VERSION; } });
function negotiateProtocolVersion(requestedVersion) {
    return typeof requestedVersion === 'string' && types_js_1.SUPPORTED_PROTOCOL_VERSIONS.includes(requestedVersion)
        ? requestedVersion
        : types_js_1.LATEST_PROTOCOL_VERSION;
}
//# sourceMappingURL=protocol-version.js.map