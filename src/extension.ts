import * as vscode from "vscode";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { tokenizeXir, XirTokenType } from "./xirParser";
import { formatXir, xirToXml, xmlToXir } from "./xirConversion";

const tokenTypes: XirTokenType[] = [
    "type",
    "namespace",
    "property",
    "string",
    "variable",
    "comment",
    "keyword",
    "operator"
];

export function activate(context: vscode.ExtensionContext): vscode.DocumentSemanticTokensProvider {
    const legend = new vscode.SemanticTokensLegend(tokenTypes);
    const provider: vscode.DocumentSemanticTokensProvider = {
        provideDocumentSemanticTokens(document): vscode.SemanticTokens {
            const builder = new vscode.SemanticTokensBuilder(legend);
            for (const token of tokenizeXir(document.getText())) {
                const start = document.positionAt(token.start);
                const end = document.positionAt(token.end);
                for (let line = start.line; line <= end.line; line++) {
                    const lineStart = line === start.line ? start.character : 0;
                    const lineEnd = line === end.line
                        ? end.character
                        : document.lineAt(line).text.length;
                    if (lineEnd > lineStart) {
                        builder.push(
                            line,
                            lineStart,
                            lineEnd - lineStart,
                            tokenTypes.indexOf(token.type)
                        );
                    }
                }
            }
            return builder.build();
        }
    };
    context.subscriptions.push(
        vscode.languages.registerDocumentSemanticTokensProvider(
            { language: "xir" },
            provider,
            legend
        ),
        vscode.commands.registerCommand("xir.beautify", () => formatActiveXir(true)),
        vscode.commands.registerCommand("xir.compact", () => formatActiveXir(false)),
        vscode.commands.registerCommand("xir.xmlToXir", () => convertActiveXml()),
        vscode.commands.registerCommand("xir.xirToXml", () => convertActiveXir()),
        vscode.commands.registerCommand("xir.saveConvertedOutput", () => saveConvertedOutput())
    );
    return provider;
}

const convertedDocuments = new Map<string, string>();

async function formatActiveXir(pretty: boolean): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.languageId !== "xir") {
        await vscode.window.showWarningMessage("Open an XIR document first.");
        return;
    }
    try {
        const formatted = formatXir(editor.document.getText(), pretty);
        const fullRange = new vscode.Range(
            editor.document.positionAt(0),
            editor.document.positionAt(editor.document.getText().length)
        );
        const applied = await editor.edit(edit => edit.replace(fullRange, formatted));
        if (!applied) await vscode.window.showErrorMessage("Could not edit active XIR document.");
    } catch (error) {
        await vscode.window.showErrorMessage(`XIR formatting failed: ${errorMessage(error)}`);
    }
}

async function convertActiveXml(): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.languageId !== "xml") {
        await vscode.window.showWarningMessage("Open an XML document first.");
        return;
    }
    try {
        const output = xmlToXir(editor.document.getText());
        await openConvertedDocument(editor.document, output, true);
    } catch (error) {
        await vscode.window.showErrorMessage(`XML to XIR conversion failed: ${errorMessage(error)}`);
    }
}

async function convertActiveXir(): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.languageId !== "xir") {
        await vscode.window.showWarningMessage("Open an XIR document first.");
        return;
    }
    try {
        const output = xirToXml(editor.document.getText());
        await openConvertedDocument(editor.document, output, false);
    } catch (error) {
        await vscode.window.showErrorMessage(`XIR to XML conversion failed: ${errorMessage(error)}`);
    }
}

async function openConvertedDocument(
    source: vscode.TextDocument,
    text: string,
    xmlToXirConversion: boolean
): Promise<void> {
    const suffix = xmlToXirConversion ? "xir" : "xml";
    const suggestedName = convertedName(source.uri, suffix, xmlToXirConversion);
    if (source.uri.scheme === "file") {
        const outputPath = convertedPath(source.uri.fsPath, suffix, xmlToXirConversion);
        await fs.mkdir(path.dirname(outputPath), { recursive: true });
        const handle = await fs.open(outputPath, "wx");
        try {
            await handle.writeFile(text, "utf8");
        } finally {
            await handle.close();
        }
        const document = await vscode.workspace.openTextDocument(vscode.Uri.file(outputPath));
        await vscode.window.showTextDocument(document, { preview: false });
        return;
    }

    const document = await vscode.workspace.openTextDocument({ language: suffix, content: text });
    convertedDocuments.set(document.uri.toString(), suggestedName);
    await vscode.window.showTextDocument(document, { preview: false });
}

async function saveConvertedOutput(): Promise<void> {
    const document = vscode.window.activeTextEditor?.document;
    if (!document) return;
    const suggestedName = convertedDocuments.get(document.uri.toString());
    if (!suggestedName) {
        await vscode.window.showWarningMessage("Active document is not converted temporary output.");
        return;
    }
    const destination = await vscode.window.showSaveDialog({
        defaultUri: vscode.Uri.file(suggestedName),
        saveLabel: "Save Converted Output"
    });
    if (!destination) return;
    try {
        if (destination.scheme === "file") {
            const handle = await fs.open(destination.fsPath, "wx");
            try {
                await handle.writeFile(document.getText(), "utf8");
            } finally {
                await handle.close();
            }
        } else {
            try {
                await vscode.workspace.fs.stat(destination);
            } catch (error) {
                if (!(error instanceof vscode.FileSystemError) || error.code !== "FileNotFound") throw error;
            }
            await vscode.workspace.fs.writeFile(destination, Buffer.from(document.getText(), "utf8"));
        }
        await vscode.window.showInformationMessage(`Saved converted output to ${destination.fsPath || destination.path}.`);
    } catch (error) {
        await vscode.window.showErrorMessage(`Could not save converted output: ${errorMessage(error)}`);
    }
}

function convertedName(uri: vscode.Uri, suffix: string, xmlToXirConversion: boolean): string {
    const name = path.basename(uri.path);
    const lowerName = name.toLowerCase();
    const stem = xmlToXirConversion
        ? (lowerName.endsWith(".xml") ? name.slice(0, -4) : name)
        : (lowerName.endsWith(".xir.txt") ? name.slice(0, -8)
            : lowerName.endsWith(".xir") ? name.slice(0, -4) : name);
    return `${stem}.${suffix}`;
}

function convertedPath(sourcePath: string, suffix: string, xmlToXirConversion: boolean): string {
    const sourceName = path.basename(sourcePath);
    const targetName = convertedName(vscode.Uri.file(sourceName), suffix, xmlToXirConversion);
    const sourceDirectory = xmlToXirConversion ? "xml" : "xir";
    const targetDirectory = xmlToXirConversion ? "xir" : "xml";
    const root = path.parse(sourcePath).root;
    const components = path.relative(root, path.dirname(sourcePath)).split(path.sep).filter(Boolean);
    const index = components.indexOf(sourceDirectory);
    if (index >= 0) components[index] = targetDirectory;
    return path.resolve(root, ...components, targetName);
}

function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

export function deactivate(): void {}
