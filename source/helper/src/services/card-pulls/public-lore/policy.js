'use strict';

// Temporary local test build, requested by the operator for owner-authorized
// lorebooks. Restore true after testing. This only controls local visibility
// filters; authenticated requests, HTTP failures and validation still apply.
module.exports = { enforceLoreVisibility: false };
