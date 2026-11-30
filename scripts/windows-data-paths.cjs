// The Windows package computes manifest-relative chart paths with native separators.
// Normalize this one asset family to match the portable paths in the signed-off manifest.
const path = require('node:path');
const originalRelative = path.relative;
path.relative = function (from, to) {
  const name = originalRelative(from, to);
  return name.startsWith('assets\\visualize-data\\') ? name.replaceAll('\\', '/') : name;
};
require('node:module').syncBuiltinESMExports();
