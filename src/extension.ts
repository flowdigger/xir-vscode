import * as vscode from "vscode";
import { tokenizeXir, XirTokenType } from "./xirParser";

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
        )
    );
    return provider;
}

export function deactivate(): void {}
