# XIR for VS Code

![img.png](img.png)

Syntax coloring for XIR files. The extension recognizes `.xir` and `.xir.txt` files and provides TextMate grammar coloring as a theme-compatible fallback, with VS Code semantic tokens for more context-aware coloring of element names, namespace prefixes, attribute names and values, map keys, strings, atoms, delimiters, comments, and processing-instruction targets.

Color choices depend on the active VS Code theme. Semantic-token coloring follows standard token types; colors may differ from the IntelliJ plugin.

## Scope

This extension provides coloring only. It does not provide diagnostics, a language server, auto-closing tags, comment shortcuts, or marketplace publishing.

## Requirements

- Node.js 20.19 or newer, or 22.12 or newer
- npm
- VS Code 1.96 or newer to run the extension

## Build and test

```sh
npm ci
npm test
```

`npm test` compiles the extension, runs parser tests, and launches VS Code extension-host tests. The extension-host test runner downloads the supported VS Code test runtime when needed.

Create a local VSIX:

```sh
npm run package
```

Install the generated `xir-flowdigger-*.vsix` from VS Code's **Extensions: Install from VSIX...** command. If automatic detection does not select XIR, use **Change Language Mode** and select **XIR**.

## References

- [XIR quick reference](https://github.com/jurgenei/jurgenei/blob/main/xir-starter-kit/spec/XIR-QUICK-REFERENCE.md)
- [XIR language definition](https://github.com/jurgenei/jurgenei/blob/main/xir-starter-kit/spec/XIR-LANGUAGE.md)
- [VS Code semantic highlighting](https://code.visualstudio.com/api/language-extensions/semantic-highlight-guide)
