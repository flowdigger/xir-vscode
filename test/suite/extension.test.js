const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const vscode = require("vscode");

suite("XIR extension", () => {
    let tempDirectory;
    let semanticProvider;

    suiteSetup(async () => {
        tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "xir-vscode-"));
        const extension = vscode.extensions.getExtension("flowdigger.xir-flowdigger");
        assert.ok(extension);
        semanticProvider = await extension.activate();
    });

    suiteTeardown(async () => {
        await fs.rm(tempDirectory, { recursive: true, force: true });
    });

    test("selects XIR only for supported suffixes", async () => {
        const cases = [
            ["example.xir", "xir"],
            ["example.xir.txt", "xir"],
            ["example.txt", "plaintext"],
            ["example.xml", "xml"],
            ["example.xir.txt.bak", "plaintext"]
        ];
        for (const [filename, expectedLanguage] of cases) {
            const file = path.join(tempDirectory, filename);
            await fs.writeFile(file, "(root {id value})");
            const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
            assert.equal(document.languageId, expectedLanguage, filename);
        }
    });

    test("registers semantic token coloring in extension host", async () => {
        const file = path.join(tempDirectory, "colors.xir");
        await fs.writeFile(file, '(book:item {id "7"} {status ready})');
        const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
        const result = await semanticProvider.provideDocumentSemanticTokens(
            document,
            new vscode.CancellationTokenSource().token
        );
        assert.ok(result);
        assert.ok(result.data.length > 0);

        const tokenTypeIndexes = [];
        for (let index = 3; index < result.data.length; index += 5) {
            tokenTypeIndexes.push(result.data[index]);
        }
        assert.ok(tokenTypeIndexes.includes(0), "element name uses type token");
        assert.ok(tokenTypeIndexes.includes(1), "namespace prefix uses namespace token");
        assert.ok(tokenTypeIndexes.includes(2), "map keys use property token");
        assert.ok(tokenTypeIndexes.includes(3), "quoted string uses string token");
        assert.ok(tokenTypeIndexes.includes(7), "delimiters use operator token");
    });

    test("contributes a TextMate grammar for theme fallback coloring", async () => {
        const extension = vscode.extensions.getExtension("flowdigger.xir-flowdigger");
        const grammar = extension.packageJSON.contributes.grammars.find(
            contribution => contribution.language === "xir"
        );
        assert.ok(grammar);
        assert.equal(grammar.scopeName, "source.xir");
        await fs.access(path.join(extension.extensionPath, grammar.path));
    });
});
