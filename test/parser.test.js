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
    assert.deepEqual(colored("(?xdm) (.) (book:catalog)"), [
        { text: "(", type: "operator" },
        { text: "?xdm", type: "keyword" },
        { text: ")", type: "operator" },
        { text: "(", type: "operator" },
        { text: ".", type: "type" },
        { text: ")", type: "operator" },
        { text: "(", type: "operator" },
        { text: "book", type: "namespace" },
        { text: ":catalog", type: "type" },
        { text: ")", type: "operator" }
    ]);
});

test("colors direct attributes and content maps independently", () => {
    const source = '(book:item xmlns:book=urn:books id="E1" url=https://x/?a=b&c=d ' +
        '{status=ready nested=[1 {x=2}]} (child active=true))';
    assert.deepEqual(colored(source).filter(({ type }) => type !== "operator"), [
        { text: "book", type: "namespace" },
        { text: ":item", type: "type" },
        { text: "xmlns", type: "namespace" },
        { text: ":book", type: "property" },
        { text: "urn:books", type: "string" },
        { text: "id", type: "property" },
        { text: '"E1"', type: "string" },
        { text: "url", type: "property" },
        { text: "https://x/?a=b&c=d", type: "string" },
        { text: "status", type: "property" },
        { text: "ready", type: "variable" },
        { text: "nested", type: "property" },
        { text: "1", type: "variable" },
        { text: "x", type: "property" },
        { text: "2", type: "variable" },
        { text: "child", type: "type" },
        { text: "active", type: "property" },
        { text: "true", type: "string" }
    ]);
    assert.equal(colored(source).filter(token => token.text === "=").length, 7);
});

test("retains later equals signs and recognizes empty and nested map values", () => {
    assert.deepEqual(colored('{url=https://x/?a=b value=a=b quoted="a=b" empty="" nested={k=[x]}}')
        .filter(({ type }) => type !== "operator"), [
        { text: "url", type: "property" },
        { text: "https://x/?a=b", type: "variable" },
        { text: "value", type: "property" },
        { text: "a=b", type: "variable" },
        { text: "quoted", type: "property" },
        { text: '"a=b"', type: "string" },
        { text: "empty", type: "property" },
        { text: '""', type: "string" },
        { text: "nested", type: "property" },
        { text: "k", type: "property" },
        { text: "x", type: "variable" }
    ]);
});

test("recognizes map entries adjacent to delimited values", () => {
    assert.deepEqual(colored('{a={}b=[]c=(item)d=""e=value}')
        .filter(({ type }) => type !== "operator"), [
        { text: "a", type: "property" },
        { text: "b", type: "property" },
        { text: "c", type: "property" },
        { text: "item", type: "type" },
        { text: "d", type: "property" },
        { text: '""', type: "string" },
        { text: "e", type: "property" },
        { text: "value", type: "variable" }
    ]);
});

test("treats first map as content and ends attribute region at first child", () => {
    assert.deepEqual(colored("(root {key=value} later=content (child id=1) tail=more)")
        .filter(({ type }) => type !== "operator"), [
        { text: "root", type: "type" },
        { text: "key", type: "property" },
        { text: "value", type: "variable" },
        { text: "later=content", type: "variable" },
        { text: "child", type: "type" },
        { text: "id", type: "property" },
        { text: "1", type: "string" },
        { text: "tail=more", type: "variable" }
    ]);
});

test("recognizes whitespace-preserving and mixed element text", () => {
    const source = '(el two  spaces end  (bold "some text") one\\(two\\)three\nmultiline)';
    assert.deepEqual(colored(source).filter(({ type }) => type !== "operator"), [
        { text: "el", type: "type" },
        { text: "two", type: "variable" },
        { text: "spaces", type: "variable" },
        { text: "end", type: "variable" },
        { text: "bold", type: "type" },
        { text: '"some text"', type: "string" },
        { text: "one\\(two\\)three", type: "variable" },
        { text: "multiline", type: "variable" }
    ]);
});

test("recognizes Unicode association names", () => {
    assert.deepEqual(colored("(root na\u0301me=1 \u{10400}=2 {a\u203fb=3})")
        .filter(({ type }) => type !== "operator"), [
        { text: "root", type: "type" },
        { text: "na\u0301me", type: "property" },
        { text: "1", type: "string" },
        { text: "\u{10400}", type: "property" },
        { text: "2", type: "string" },
        { text: "a\u203fb", type: "property" },
        { text: "3", type: "variable" }
    ]);
});

test("handles XIR declarations and treats PI data as opaque", () => {
    assert.deepEqual(colored('(?xir version=1) (?xml-stylesheet "href=x type=text/xsl") (?ns:pi href=x)')
        .filter(({ type }) => type !== "operator"), [
        { text: "?xir", type: "keyword" },
        { text: "version", type: "property" },
        { text: "1", type: "string" },
        { text: "?xml-stylesheet", type: "keyword" },
        { text: '"href=x type=text/xsl"', type: "string" },
        { text: "?ns:pi", type: "keyword" },
        { text: "href=x", type: "string" }
    ]);
});

test("preserves escaped bare and quoted values without inventing Java escapes", () => {
    const source = '(root path=one\\ two\\)\\[x\\] equals=a\\=b ' +
        'quoted="one \\"two\\"\nthree" name\\=value later=content)';
    assert.deepEqual(colored(source).filter(({ type }) => type !== "operator"), [
        { text: "root", type: "type" },
        { text: "path", type: "property" },
        { text: "one\\ two\\)\\[x\\]", type: "string" },
        { text: "equals", type: "property" },
        { text: "a\\=b", type: "string" },
        { text: "quoted", type: "property" },
        { text: '"one \\"two\\"\nthree"', type: "string" },
        { text: "name\\=value", type: "variable" },
        { text: "later=content", type: "variable" }
    ]);
});

test("styles opaque comments with escaped closing parentheses as one span", () => {
    for (const source of ['(! "note \\) here")', "(! bare\\)text)", '(! "multiline\nnote")']) {
        assert.deepEqual(colored(source), [{ text: source, type: "comment" }]);
    }
});

test("supports single-quoted scalar values and opaque PI data", () => {
    assert.deepEqual(colored("(root bare=c quoted='c' apostrophe=don't (?process a=b\\)c))")
        .filter(({ type }) => type !== "operator"), [
        { text: "root", type: "type" },
        { text: "bare", type: "property" },
        { text: "c", type: "string" },
        { text: "quoted", type: "property" },
        { text: "'c'", type: "string" },
        { text: "apostrophe", type: "property" },
        { text: "don't", type: "string" },
        { text: "?process", type: "keyword" },
        { text: "a=b\\)c", type: "string" }
    ]);
});

test("recovers from incomplete maps, values, and strings without overlapping ranges", () => {
    for (const source of [
        "(broken {key=) (later id=ok)",
        "(broken {key=} (later id=ok))",
        "(broken {key value [x]} (later))",
        '(root id="unfinished',
        "(root dangling\\",
        "([)] (later {key=value}))"
    ]) {
        const tokens = tokenizeXir(source);
        for (let index = 0; index < tokens.length; index++) {
            assert.ok(tokens[index].end > tokens[index].start, source);
            assert.ok(tokens[index].end <= source.length, source);
            if (index > 0) assert.ok(tokens[index - 1].end <= tokens[index].start, source);
        }
    }
    assert.deepEqual(colored("(broken {key=} (later id=ok))")
        .filter(({ text }) => ["key", "later", "id", "ok"].includes(text)), [
        { text: "key", type: "property" },
        { text: "later", type: "type" },
        { text: "id", type: "property" },
        { text: "ok", type: "string" }
    ]);
    assert.deepEqual(colored("{unfinished other [x]}")
        .filter(({ type }) => type !== "operator"), [
        { text: "unfinished", type: "property" },
        { text: "other", type: "property" },
        { text: "x", type: "variable" }
    ]);
});
