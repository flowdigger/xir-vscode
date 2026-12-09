# XIR for VS Code

Syntax coloring for XIR files. The extension recognizes `.xir` and `.xir.txt` files and provides TextMate grammar coloring as a theme-compatible fallback, with VS Code semantic tokens for more context-aware coloring of element names, namespace prefixes, attribute names and values, map keys, strings, atoms, delimiters, comments, and processing-instruction targets.

```xir
(?xir version=1)
(catalog xmlns:book=urn:books
  (book:item id=B1 "Learning XIR")
  {owner=team tags=[java xml]})
```

Color choices depend on the active VS Code theme. Semantic-token coloring follows standard token types; colors may differ from the IntelliJ plugin.

The extension supports [XIR 1](https://flowdigger.github.io/xir-starter-kit/spec/XIR-1-Specification/): elements use direct `name=value` attributes, maps use `{key=value}`, and processing instructions use `(?target data)` with opaque data. Bare element text preserves whitespace; quoted text preserves its contents exactly, while surrounding syntax whitespace is ignored. Single- and double-quoted scalars have equivalent values; comments and PI data escape parentheses as `\(` and `\)`. `(?xdm)` marks an XDM sequence. XIR 0 attribute maps and `(? target ...)` processing instructions are not supported. Name coloring uses a provisional XML-like subset while the draft's Unicode grammar remains open.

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

`npm test` compiles the extension, tests semantic tokens and actual TextMate scopes, and launches VS Code extension-host tests. The extension-host test runner downloads the supported VS Code test runtime when needed.

Create a local VSIX:

```sh
npm run package
```

Install the generated `xir-flowdigger-*.vsix` from VS Code's **Extensions: Install from VSIX...** command. If automatic detection does not select XIR, use **Change Language Mode** and select **XIR**.

## References

- [XIR 1 specification](https://flowdigger.github.io/xir-starter-kit/spec/XIR-1-Specification/)
- [VS Code semantic highlighting](https://code.visualstudio.com/api/language-extensions/semantic-highlight-guide)
