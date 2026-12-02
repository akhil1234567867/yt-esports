"use strict";

function hasPlatformAdminClaim(auth) {
  return Boolean(auth && auth.token && auth.token.platformAdmin === true);
}

module.exports = { hasPlatformAdminClaim };
