const assert = require("node:assert/strict");
const test = require("node:test");
const { formatXir, parseXirEvents, xirToXml, xmlToXir } = require("../out/xirConversion.js");

function normalizedEvents(source) {
    const result = [];
    for (const event of parseXirEvents(source)) {
        if (event.type === "text" && !event.value) continue;
        const previous = result.at(-1);
        if (event.type === "text" && previous?.type === "text") previous.value += event.value;
        else result.push({ ...event });
    }
    for (let index = 0; index < result.length;) {
        if (result[index].type !== "namespace") {
            index++;
            continue;
        }
        let end = index + 1;
        while (result[end]?.type === "namespace") end++;
        result.splice(index, end - index, ...result.slice(index, end)
            .sort((left, right) => left.prefix.localeCompare(right.prefix)));
        index = end;
    }
    return result;
}

test("formats document and XDM values idempotently", () => {
    const inputs = [
        "(root (one) (two (three)))",
        '(root "one " (bold "two") " three")',
        "(root  leading  (!note) (?pi data) trailing  )",
        "(?xir version=1) (?xdm) {nested=[1 {name=value}]} (. (root))",
        "(root xmlns:p=urn:p p:a=1 (p:child))"
    ];
    for (const input of inputs) {
        for (const pretty of [false, true]) {
            const formatted = formatXir(input, pretty);
            assert.equal(formatXir(formatted, pretty), formatted, input);
            assert.deepEqual(normalizedEvents(formatted), normalizedEvents(input), input);
        }
    }
    const pretty = formatXir("(root (one) (two (three)))", true);
    assert.match(pretty, /\n  \(one\)/u);
    assert.match(pretty, /\n    \(three\)/u);
    assert.doesNotMatch(formatXir(pretty, false), /\n/u);
});

test("XML round-trip preserves mixed content, namespaces, comments, and PIs", () => {
    const xml = '<?xml version="1.0"?><r xmlns:p="urn:p"> before <p:c id="A"/> after ' +
        "<!--note--><?pi data?></r>";
    const xir = xmlToXir(xml);
    const roundTrip = xirToXml(xir);
    assert.match(roundTrip, /<!--note-->/u);
    assert.match(roundTrip, /<\?pi data\?>/u);
    assert.equal(xmlToXir(roundTrip), xir);
});

test("XML conversion preserves leaf whitespace and drops element-only indentation", () => {
    const xml = "<root>\n  <leaf>  value \n  </leaf>\n  <blank> \n  </blank>\n" +
        "  <mixed>before <b/> after</mixed>\n</root>";
    const xir = xmlToXir(xml);
    assert.match(xir, /\(leaf "  value \n  "\)/u);
    assert.match(xir, /\(mixed "before "\n\s+\(b\)" after"\)/u);
    assert.doesNotMatch(xir, /"\n  "/u);
    assert.equal(xirToXml(formatXir(xir, true)), xirToXml(xir));
});

test("XIR conversion indents XML and rejects unsupported values and unsafe XML", () => {
    const xml = xirToXml("(root (child (leaf)))");
    assert.match(xml, /\n    <child>/u);
    assert.match(xml, /\n        <leaf/u);
    for (const input of ["(?xdm) [one two]", "(root {a=b})", "(root (!bad--comment))"]) {
        assert.throws(() => xirToXml(input), Error);
    }
    assert.throws(() => xirToXml("(?xdm) (root)"), /document node/u);
    assert.throws(() => formatXir("(root", true), Error);
    assert.throws(() => xmlToXir("<p:root/>"), /unbound|namespace|prefix/iu);
    assert.throws(() => xmlToXir('<!DOCTYPE root [<!ENTITY x SYSTEM "file:///etc/passwd">]><root>&x;</root>'),
        /DOCTYPE|entity|Entity/u);
});
