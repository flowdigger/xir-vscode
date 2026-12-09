const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const oniguruma = require("vscode-oniguruma");
const textmate = require("vscode-textmate");

let grammar;

test.before(async () => {
    const wasm = fs.readFileSync(require.resolve("vscode-oniguruma/release/onig.wasm"));
    await oniguruma.loadWASM(new Uint8Array(wasm).buffer);
    const definition = fs.readFileSync(path.join(__dirname, "../syntaxes/xir.tmLanguage.json"), "utf8");
    const registry = new textmate.Registry({
        onigLib: Promise.resolve({
            createOnigScanner: patterns => new oniguruma.OnigScanner(patterns),
            createOnigString: source => new oniguruma.OnigString(source)
        }),
        loadGrammar: async scope => scope === "source.xir"
            ? textmate.parseRawGrammar(definition, "xir.tmLanguage.json")
            : null
    });
    grammar = await registry.loadGrammar("source.xir");
    assert.ok(grammar);
});

function scopeTokens(source) {
    let stack = textmate.INITIAL;
    let offset = 0;
    const result = [];
    for (const line of source.split("\n")) {
        const tokenized = grammar.tokenizeLine(line, stack);
        for (const token of tokenized.tokens) {
            result.push({
                start: offset + token.startIndex,
                end: offset + Math.min(token.endIndex, line.length),
                scopes: token.scopes
            });
        }
        stack = tokenized.ruleStack;
        offset += line.length + 1;
    }
    return result;
}

function assertScope(source, tokens, text, scope, occurrence = 0) {
    let position = -1;
    for (let index = 0; index <= occurrence; index++) {
        position = source.indexOf(text, position + 1);
        assert.notEqual(position, -1, `Missing text: ${text}`);
    }
    const token = tokens.find(item => item.start <= position && position < item.end);
    assert.ok(token, `No token at ${text}`);
    assert.ok(token.scopes.includes(scope), `${text}: ${token.scopes.join(" ")}`);
}

test("TextMate colors XIR 1 attributes, namespaces, maps, and nested values", () => {
    const source = '(book:catalog xmlns:book=urn:books id="a=b" url=https://x/?a=b&c=d ' +
        '{status=ready nested=[1 {x=2}]})';
    const tokens = scopeTokens(source);
    assertScope(source, tokens, "book", "entity.name.namespace.xir");
    assertScope(source, tokens, "catalog", "entity.name.type.xir");
    assertScope(source, tokens, "xmlns", "entity.name.namespace.xir");
    assertScope(source, tokens, "id=", "entity.other.attribute-name.xir");
    assertScope(source, tokens, '"a=b"', "string.quoted.double.xir");
    assertScope(source, tokens, "https://x/?a=b&c=d", "string.unquoted.attribute-value.xir");
    assertScope(source, tokens, "status", "variable.other.property.xir");
    assertScope(source, tokens, "ready", "variable.other.xir");
    assertScope(source, tokens, "nested", "variable.other.property.xir");
    assertScope(source, tokens, "x=2", "variable.other.property.xir");
    assertScope(source, tokens, "=", "keyword.operator.association.xir");
});

test("TextMate distinguishes element content from its attribute region", () => {
    const source = "(root {first=value} later=content (child id=1) tail=more)";
    const tokens = scopeTokens(source);
    assertScope(source, tokens, "first", "variable.other.property.xir");
    assertScope(source, tokens, "later=content", "variable.other.xir");
    assertScope(source, tokens, "child", "entity.name.type.xir");
    assertScope(source, tokens, "id=", "entity.other.attribute-name.xir");
    assertScope(source, tokens, "tail=more", "variable.other.xir");
});

test("TextMate colors whitespace-preserving and mixed element text", () => {
    const source = '(el two  spaces end  (bold "some text") one\\(two\\)three)';
    const tokens = scopeTokens(source);
    assertScope(source, tokens, "el", "entity.name.type.xir");
    assertScope(source, tokens, "two", "variable.other.xir");
    assertScope(source, tokens, "spaces", "variable.other.xir");
    assertScope(source, tokens, "bold", "entity.name.type.xir");
    assertScope(source, tokens, '"some text"', "string.quoted.double.xir");
    assertScope(source, tokens, "one\\(two\\)three", "variable.other.xir");
});

test("TextMate colors multiline bare element text", () => {
    const source = "(el one\ntwo\nthree)";
    const tokens = scopeTokens(source);
    for (const text of ["one", "two", "three"]) {
        assertScope(source, tokens, text, "variable.other.xir");
    }
});

test("TextMate keeps subsequent equals signs inside attribute and map values", () => {
    const source = "(root id=a=b {uri=https://x/?a=b value=a=b})";
    const tokens = scopeTokens(source);
    assertScope(source, tokens, "=b", "string.unquoted.attribute-value.xir");
    assertScope(source, tokens, "=b", "variable.other.xir", 1);
    assertScope(source, tokens, "=b", "variable.other.xir", 2);
});

test("TextMate recognizes map entries adjacent to delimited values", () => {
    const source = '{a={}b=[]c=(item)d=""e=value}';
    const tokens = scopeTokens(source);
    for (const key of ["a=", "b=", "c=", "d=", "e="]) {
        assertScope(source, tokens, key, "variable.other.property.xir");
    }
    assertScope(source, tokens, "item", "entity.name.type.xir");
    assertScope(source, tokens, "value", "variable.other.xir");
});

test("TextMate recognizes Unicode association names", () => {
    const source = "(root na\u0301me=1 \u{10400}=2 {a\u203fb=3})";
    const tokens = scopeTokens(source);
    assertScope(source, tokens, "na\u0301me", "entity.other.attribute-name.xir");
    assertScope(source, tokens, "\u{10400}", "entity.other.attribute-name.xir");
    assertScope(source, tokens, "a\u203fb", "variable.other.property.xir");
});

test("TextMate colors declarations and keeps PI data opaque", () => {
    const source = '(?xir version=1)\n(?xml-stylesheet "href=x type=text/xsl")\n(?ns:pi href=x)\n(?xdm)';
    const tokens = scopeTokens(source);
    assertScope(source, tokens, "?xir", "keyword.control.processing-instruction.xir");
    assertScope(source, tokens, "version", "entity.other.attribute-name.xir");
    assertScope(source, tokens, "?xml-stylesheet", "keyword.control.processing-instruction.xir");
    assertScope(source, tokens, "href=x", "meta.processing-instruction.xir");
    assertScope(source, tokens, "?ns:pi", "keyword.control.processing-instruction.xir");
    assertScope(source, tokens, "href=x", "meta.processing-instruction.xir", 1);
    assertScope(source, tokens, "?xdm", "keyword.control.processing-instruction.xir");
});

test("TextMate keeps escaped delimiters and whitespace inside bare values", () => {
    const source = "(root path=one\\ two\\)\\[x\\] {key=escaped\\}value} (child))";
    const tokens = scopeTokens(source);
    assertScope(source, tokens, "one", "string.unquoted.attribute-value.xir");
    assertScope(source, tokens, "two", "string.unquoted.attribute-value.xir");
    assertScope(source, tokens, "\\[x\\]", "string.unquoted.attribute-value.xir");
    assertScope(source, tokens, "key", "variable.other.property.xir");
    assertScope(source, tokens, "value}", "variable.other.xir");
    assertScope(source, tokens, "child", "entity.name.type.xir");
});

test("TextMate preserves multiline strings and comments across lines", () => {
    const source = '(root id="first\nsecond" {key="line\nnext"} (! "comment \\)\nstill comment") (child))';
    const tokens = scopeTokens(source);
    assertScope(source, tokens, "first", "string.quoted.double.xir");
    assertScope(source, tokens, "second", "string.quoted.double.xir");
    assertScope(source, tokens, "key", "variable.other.property.xir");
    assertScope(source, tokens, "next", "string.quoted.double.xir");
    assertScope(source, tokens, "still comment", "comment.block.xir");
    assertScope(source, tokens, "child", "entity.name.type.xir");
});

test("TextMate does not end comments or PI data at escaped delimiters", () => {
    const source = "(?pi foo\\)bar) (!note\\)here) (root)";
    const tokens = scopeTokens(source);
    assertScope(source, tokens, "bar", "meta.processing-instruction.xir");
    assertScope(source, tokens, "here", "comment.block.xir");
    assertScope(source, tokens, "root", "entity.name.type.xir");
});

test("TextMate supports single-quoted values and quotes as opaque PI data", () => {
    const source = "(root a='c' apostrophe=don't (?process \"quoted\" and data))";
    const tokens = scopeTokens(source);
    assertScope(source, tokens, "'c'", "string.quoted.single.xir");
    assertScope(source, tokens, "don't", "string.unquoted.attribute-value.xir");
    assertScope(source, tokens, '"quoted" and data', "meta.processing-instruction.xir");
});
