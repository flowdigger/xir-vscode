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

## Formatting and conversion

Use **XIR: Beautify** or **XIR: Compact** from the Command Palette to format the active XIR document in place. Formatting preserves XIR values, including significant text whitespace, maps, arrays, comments, processing instructions, and XDM sequences.

Use **XIR: Convert XML to XIR** in an XML editor or **XIR: Convert XIR to XML** in an XIR editor. For saved local files, conversion opens a sibling output file without overwriting existing files; when a source path contains an `xml` or `xir` directory, conversion uses the matching `xir` or `xml` directory and creates it if needed. Unsaved and non-local documents open converted output in a temporary tab; use **XIR: Save Converted Output...** to choose a destination.

XML conversion preserves names, namespaces, attributes, text, comments, and processing instructions, but not entity spelling, CDATA boundaries, or XML declarations. XML-to-XIR omits whitespace-only indentation when an element has child elements; mixed-content text and leaf-element whitespace are preserved. XIR-to-XML output is indented. XML input with a DOCTYPE or external entities is rejected. XIR values that cannot be represented as one XML document, including maps, arrays, multiple sequence items, and XML-incompatible comments or processing instructions, are rejected with an error.

The extension also provides theme-compatible syntax coloring. It does not provide diagnostics, a language server, auto-closing tags, comment shortcuts, or marketplace publishing.

## Requirements

- Node.js 20.19 or newer, or 22.12 or newer
- npm
- VS Code 1.96 or newer to run the extension

## Build and test

```sh
npm ci
npm test
```

`npm test` compiles the extension, checks XIR parsing, formatting, XML conversions, semantic tokens, actual TextMate scopes, and VS Code commands in the extension host. The extension-host test runner downloads the supported VS Code test runtime when needed.

Create a local VSIX:

```sh
npm run package
```

Install the generated `xir-flowdigger-*.vsix` from VS Code's **Extensions: Install from VSIX...** command. If automatic detection does not select XIR, use **Change Language Mode** and select **XIR**.

## References

- [XIR 1 specification](https://flowdigger.github.io/xir-starter-kit/spec/XIR-1-Specification/)
- [VS Code semantic highlighting](https://code.visualstudio.com/api/language-extensions/semantic-highlight-guide)
