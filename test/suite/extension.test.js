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
            await fs.writeFile(file, "(root id=value)");
            const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
            assert.equal(document.languageId, expectedLanguage, filename);
        }
    });

    test("registers semantic token coloring in extension host", async () => {
        const file = path.join(tempDirectory, "colors.xir");
        await fs.writeFile(file,
            '(book:item xmlns:book=urn:books id="7" {status=ready})\n(! "first\nsecond")');
        const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
        const result = await semanticProvider.provideDocumentSemanticTokens(
            document,
            new vscode.CancellationTokenSource().token
        );
        assert.ok(result);
        assert.ok(result.data.length > 0);

        const tokens = [];
        let line = 0;
        let character = 0;
        for (let index = 0; index < result.data.length; index += 5) {
            const lineDelta = result.data[index];
            line += lineDelta;
            character = lineDelta === 0 ? character + result.data[index + 1] : result.data[index + 1];
            tokens.push({
                text: document.lineAt(line).text.slice(character, character + result.data[index + 2]),
                type: result.data[index + 3]
            });
        }
        assert.ok(tokens.some(token => token.text === ":item" && token.type === 0), "element name");
        assert.ok(tokens.some(token => token.text === "book" && token.type === 1), "namespace prefix");
        assert.ok(tokens.some(token => token.text === "id" && token.type === 2), "attribute name");
        assert.ok(tokens.some(token => token.text === "status" && token.type === 2), "map key");
        assert.ok(tokens.some(token => token.text === "ready" && token.type === 4), "map value");
        assert.ok(tokens.some(token => token.text === '"7"' && token.type === 3), "attribute value");
        assert.ok(tokens.some(token => token.text === "=" && token.type === 7), "association operator");
        assert.ok(tokens.some(token => token.text.includes("first") && token.type === 5), "comment first line");
        assert.ok(tokens.some(token => token.text.includes("second") && token.type === 5), "comment second line");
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

    test("registers formatting and conversion commands", async () => {
        const commands = await vscode.commands.getCommands(true);
        for (const command of [
            "xir.beautify",
            "xir.compact",
            "xir.xmlToXir",
            "xir.xirToXml",
            "xir.saveConvertedOutput"
        ]) {
            assert.ok(commands.includes(command), command);
        }
    });

    test("beautifies and compacts active XIR document", async () => {
        const document = await vscode.workspace.openTextDocument({
            language: "xir",
            content: "(root (child))"
        });
        await vscode.window.showTextDocument(document);
        await vscode.commands.executeCommand("xir.beautify");
        assert.match(document.getText(), /\n/u);
        await vscode.commands.executeCommand("xir.compact");
        assert.doesNotMatch(document.getText(), /\n/u);
    });

    test("converts saved local files into corresponding output directories", async () => {
        const sourceDirectory = path.join(tempDirectory, "xml");
        await fs.mkdir(sourceDirectory, { recursive: true });
        const sourcePath = path.join(sourceDirectory, "from.xml");
        await fs.writeFile(sourcePath, "<root><child>value</child></root>");
        const source = await vscode.workspace.openTextDocument(vscode.Uri.file(sourcePath));
        await vscode.window.showTextDocument(source);
        await vscode.commands.executeCommand("xir.xmlToXir");
        const outputPath = path.join(tempDirectory, "xir", "from.xir");
        const output = await vscode.workspace.openTextDocument(vscode.Uri.file(outputPath));
        assert.equal(output.languageId, "xir");
        assert.match(output.getText(), /\(root/u);
    });
});
