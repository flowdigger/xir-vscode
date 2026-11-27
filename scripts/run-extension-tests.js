const path = require("node:path");
const { runTests } = require("@vscode/test-electron");

runTests({
    extensionDevelopmentPath: path.resolve(__dirname, ".."),
    extensionTestsPath: path.resolve(__dirname, "../test/suite/index.js"),
    launchArgs: ["--disable-extensions"]
}).catch(error => {
    console.error("VS Code extension-host tests failed:", error);
    process.exitCode = 1;
});
