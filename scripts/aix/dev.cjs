// The check belongs to the Docusaurus dev server. Nothing runs after it exits.
// Read the on-disk date hourly to catch up after sleep and retry partial runs.
// A reference rate can arrive later in the day than model prices and scores.
const {execFile} = require('node:child_process');
const path = require('node:path');
let timer;

function check() {
  execFile(process.execPath, [path.join(__dirname, 'update.mjs'), '--if-due'], (error, stdout, stderr) => {
    if (stdout) console.log(stdout.trim());
    if (error || stderr) console.warn(stderr || error.message);
    timer = setTimeout(check, 3600000);
    timer.unref();
  });
}

module.exports = function aixDev() {
  return {
    name: 'aix-daily-data',
    configureWebpack({mode}) {
      if (mode === 'development' && process.env.AIX_OFFLINE !== '1' && !timer) {
        timer = setTimeout(check, 0);
        timer.unref();
      }
    },
  };
};
