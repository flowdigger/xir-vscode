const path = require("node:path");
const Mocha = require("mocha");

function run() {
    const mocha = new Mocha({ ui: "tdd", color: true });
    mocha.addFile(path.resolve(__dirname, "extension.test.js"));
    return new Promise((resolve, reject) => {
        mocha.run(failures => {
            if (failures > 0) reject(new Error(`${failures} test(s) failed`));
            else resolve();
        });
    });
}

module.exports = { run };
