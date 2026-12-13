'use strict';

const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

// A failed write must never truncate the last good copy. The temporary file is
// on the same volume so rename replaces the destination atomically.
function writeAtomic(file, data, encoding = 'utf8') {
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`);
  let fd;
  try {
    fd = fs.openSync(temporary, 'wx', 0o600);
    fs.writeFileSync(fd, data, encoding);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(temporary, file);
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
    try { fs.unlinkSync(temporary); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
}

module.exports = { writeAtomic };
