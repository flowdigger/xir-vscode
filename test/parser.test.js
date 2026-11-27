const assert = require("node:assert/strict");
const test = require("node:test");
const { tokenizeXir } = require("../out/xirParser.js");

function colored(source) {
    return tokenizeXir(source).map(({ start, end, type }) => ({
        text: source.slice(start, end),
        type
    }));
}

test("colors document and element names, splitting QName prefixes", () => {
    assert.deepEqual(colored("(. (book:catalog))"), [
        { text: "(", type: "operator" },
        { text: ".", type: "type" },
        { text: "(", type: "operator" },
        { text: "book", type: "namespace" },
        { text: ":catalog", type: "type" },
        { text: ")", type: "operator" },
        { text: ")", type: "operator" }
    ]);
});

test("distinguishes first attribute map from later content maps and arrays", () => {
    assert.deepEqual(colored('(entity {id "E1" xmlns:app "urn:app"} {status "active"} [x])')
        .filter(({ text }) => ["id", '"E1"', "xmlns", ":app", '"urn:app"', "status", '"active"', "x"].includes(text)),
    [
        { text: "id", type: "property" },
        { text: '"E1"', type: "string" },
        { text: "xmlns", type: "namespace" },
        { text: ":app", type: "property" },
        { text: '"urn:app"', type: "string" },
        { text: "status", type: "property" },
        { text: '"active"', type: "string" },
        { text: "x", type: "variable" }
    ]);
});

test("colors unquoted attribute values and ordinary map keys", () => {
    assert.deepEqual(colored("(item {active true} {status ready})")
        .filter(({ text }) => ["active", "true", "status", "ready"].includes(text)),
    [
        { text: "active", type: "property" },
        { text: "true", type: "string" },
        { text: "status", type: "property" },
        { text: "ready", type: "variable" }
    ]);
});

test("parses composite keys and values without losing subsequent entry roles", () => {
    assert.deepEqual(colored('{[x y] {nested key} later "value" tail}')
        .filter(({ text }) => ["x", "y", "nested", "key", "later", '"value"', "tail"].includes(text)),
    [
        { text: "x", type: "variable" },
        { text: "y", type: "variable" },
        { text: "nested", type: "property" },
        { text: "key", type: "variable" },
        { text: "later", type: "property" },
        { text: '"value"', type: "string" },
        { text: "tail", type: "property" }
    ]);
});

test("colors processing instruction target, including its attribute map", () => {
    assert.deepEqual(colored('(? xml-stylesheet {href "style.xsl"})')
        .filter(({ text }) => ["?", "xml-stylesheet", "href", '"style.xsl"'].includes(text)),
    [
        { text: "?", type: "keyword" },
        { text: "xml-stylesheet", type: "keyword" },
        { text: "href", type: "property" },
        { text: '"style.xsl"', type: "string" }
    ]);
});

test("styles complete and multiline comments as one comment span", () => {
    for (const source of ['(! "note")', "(! first\n  (nested form)\n)"]) {
        const tokens = tokenizeXir(source);
        assert.deepEqual(tokens.map(({ start, end, type }) => ({
            text: source.slice(start, end),
            type
        })), [{ text: source, type: "comment" }]);
    }
});

test("preserves escaped strings, multiline strings, and surrounding tokens", () => {
    const source = '(root "one \\"two\\"\nthree" after)';
    assert.deepEqual(colored(source).filter(({ text }) => ["root", '"one \\"two\\"\nthree"', "after"].includes(text)), [
        { text: "root", type: "type" },
        { text: '"one \\"two\\"\nthree"', type: "string" },
        { text: "after", type: "variable" }
    ]);
});

test("recovers after an incomplete map at a closing form delimiter", () => {
    assert.deepEqual(colored('(broken {key value) (later {id "ok"})')
        .filter(({ text }) => ["broken", "key", "value", "later", "id", '"ok"'].includes(text)),
    [
        { text: "broken", type: "type" },
        { text: "key", type: "property" },
        { text: "value", type: "string" },
        { text: "later", type: "type" },
        { text: "id", type: "property" },
        { text: '"ok"', type: "string" }
    ]);
});
