const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

exports.default = async function(context) {
  if (process.platform === 'win32') return;
  const binDir = path.join(context.appOutDir, 'resources', 'bin');
  if (fs.existsSync(binDir)) {
    const files = fs.readdirSync(binDir);
    for (const file of files) {
      const filePath = path.join(binDir, file);
      try {
        execSync(`chmod +x "${filePath}"`);
      } catch (e) {}
    }
  }
};
