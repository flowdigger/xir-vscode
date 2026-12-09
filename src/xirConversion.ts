export type XirName = { uri: string; local: string; prefix: string };
export type XirEvent =
    | { type: "startSequence" | "endSequence" | "startDocument" | "endDocument" }
    | { type: "startElement"; name: XirName }
    | { type: "namespace"; prefix: string; uri: string }
    | { type: "attribute"; name: XirName; value: string }
    | { type: "text" | "atomic" | "comment"; value: string }
    | { type: "processingInstruction"; target: string; data: string }
    | { type: "endElement" | "startMap" | "endMap" | "startMapValue" | "endMapValue"
        | "startArray" | "endArray" | "startArrayMember" | "endArrayMember" }
    | { type: "mapKey"; key: string };

type Association = { name: string; value: string };

const XML_URI = "http://www.w3.org/XML/1998/namespace";
const XMLNS_URI = "http://www.w3.org/2000/xmlns/";
const QNamePart = String.raw`[\p{L}_][\p{L}\p{M}\p{Nd}_.\u00b7\u203f\u2040-]*`;
const qNamePattern = new RegExp(`^(?:${QNamePart})(?::(?:${QNamePart}))?$`, "u");
const xmlNamePattern = new RegExp(`^[\\p{L}_:][\\p{L}\\p{M}\\p{Nd}_.:\\u00b7\\u203f\\u2040-]*$`, "u");

class XirParser {
    private index = 0;
    private lineIndent = "";
    private lineContainsOnlyWhitespace = true;
    private openingIndent = "";
    private readonly events: XirEvent[] = [];

    constructor(private readonly source: string) {}

    parse(): XirEvent[] {
        this.events.push({ type: "startSequence" });
        this.skipSpace();
        let first = this.readTopHead();
        if (first === "?xir") {
            this.declaration();
            this.skipSpace();
            first = this.readTopHead();
        }
        const xdm = first === "?xdm";
        if (xdm) {
            this.skipSpace();
            this.expect(")");
            this.skipSpace();
            first = this.readTopHead();
        } else {
            this.events.push({ type: "startDocument" });
        }

        let elements = 0;
        const scope = new Map<string, string>([["xml", XML_URI]]);
        while (first !== null) {
            if (!xdm && !first.startsWith("?") && first !== "!") {
                if (first === "." || first === "" || ++elements > 1) {
                    this.fail("Document profile requires exactly one element");
                }
            }
            if (first === "") this.value(false, scope);
            else this.construct(first, scope, xdm);
            this.skipSpace();
            first = this.readTopHead();
        }
        if (!xdm) {
            if (elements !== 1) this.fail("Document profile requires exactly one element");
            this.events.push({ type: "endDocument" });
        }
        this.events.push({ type: "endSequence" });
        return this.events;
    }

    private fail(message: string): never {
        throw new Error(`${message} (offset ${this.index})`);
    }

    private peek(distance = 0): string {
        return this.source[this.index + distance] ?? "";
    }

    private next(): string {
        const value = this.peek();
        if (!value) return "";
        this.index++;
        if (value === "(") {
            this.openingIndent = this.lineContainsOnlyWhitespace ? this.lineIndent : "";
        }
        if (value === "\r" || value === "\n") {
            this.lineIndent = "";
            this.lineContainsOnlyWhitespace = true;
        } else if (this.lineContainsOnlyWhitespace && /\s/u.test(value)) {
            this.lineIndent += value;
        } else {
            this.lineContainsOnlyWhitespace = false;
        }
        return value;
    }

    private expect(value: string): void {
        if (this.peek() !== value) this.fail(`Expected '${value}'`);
        this.next();
    }

    private skipSpace(): boolean {
        const start = this.index;
        while (this.peek() && /\s/u.test(this.peek())) this.next();
        return this.index !== start;
    }

    private readWhitespace(): string {
        let value = "";
        while (this.peek() && /\s/u.test(this.peek())) value += this.next();
        return value;
    }

    private readTopHead(): string | null {
        if (!this.peek()) return null;
        if (this.peek() !== "(") return "";
        this.next();
        return this.constructHead();
    }

    private constructHead(): string {
        if (this.peek() === "!") {
            this.next();
            return "!";
        }
        let value = "";
        while (this.peek() && !/\s/u.test(this.peek()) && this.peek() !== ")") {
            value += this.next();
        }
        if (!value) this.fail("Expected construct head");
        return value;
    }

    private declaration(): void {
        const fields = new Map<string, string>();
        if (!this.skipSpace()) this.fail("Expected whitespace");
        while (true) {
            this.skipSpace();
            if (this.peek() === ")") {
                this.next();
                break;
            }
            const name = this.nameToken();
            this.expect("=");
            const value = this.scalar();
            if ((name !== "version" && name !== "encoding") || fields.has(name)) {
                this.fail("Invalid or duplicate XIR declaration attribute");
            }
            fields.set(name, value);
            if (this.peek() !== ")" && !this.skipSpace()) {
                this.fail("Declaration attributes must be separated by whitespace");
            }
        }
        if (fields.get("version") !== "1") this.fail("XIR declaration requires version=1");
        const encoding = fields.get("encoding");
        if (encoding !== undefined && encoding.toUpperCase() !== "UTF-8") {
            this.fail("Only UTF-8 encoding is supported");
        }
    }

    private construct(head: string, scope: Map<string, string>, xdm: boolean): void {
        if (head === "!") {
            this.events.push({ type: "comment", value: this.commentData() });
        } else if (head.startsWith("?")) {
            const target = head.slice(1);
            if (target === "xir" || target === "xdm" || !xmlNamePattern.test(target)
                || target.toLowerCase() === "xml") {
                this.fail("Invalid or misplaced processing instruction");
            }
            this.events.push({ type: "processingInstruction", target, data: this.processingInstructionData() });
        } else if (head === ".") {
            if (!xdm) this.fail("Explicit document node requires XDM profile");
            this.events.push({ type: "startDocument" });
            let roots = 0;
            while (true) {
                this.skipSpace();
                if (this.peek() === ")") {
                    this.next();
                    break;
                }
                this.expect("(");
                const child = this.constructHead();
                if (child !== "!" && !child.startsWith("?")) {
                    if (child === "." || ++roots > 1) this.fail("Document node requires exactly one element");
                }
                this.construct(child, scope, false);
            }
            if (roots !== 1) this.fail("Document node requires exactly one element");
            this.events.push({ type: "endDocument" });
        } else {
            this.element(head, scope);
        }
    }

    private element(name: string, parentScope: Map<string, string>): void {
        if (!qNamePattern.test(name)) this.fail(`Invalid element name: ${name}`);
        const openingIndent = this.openingIndent;
        const scope = new Map(parentScope);
        const attributes: Association[] = [];
        const bindings: Association[] = [];
        const declared = new Set<string>();
        let emitted = false;
        let contentStarted = false;
        let previousQuoted = false;

        const emitStart = (): void => {
            const elementName = this.expand(name, scope, false);
            const seen = new Set<string>();
            const expandedAttributes = attributes.map(attribute => {
                const expanded = this.expand(attribute.name, scope, true);
                const key = `${expanded.uri}\0${expanded.local}`;
                if (seen.has(key)) this.fail("Duplicate expanded attribute name");
                seen.add(key);
                return { name: expanded, value: attribute.value };
            });
            this.events.push({ type: "startElement", name: elementName });
            for (const binding of bindings) {
                this.events.push({ type: "namespace", prefix: binding.name, uri: binding.value });
            }
            for (const attribute of expandedAttributes) {
                this.events.push({ type: "attribute", ...attribute });
            }
            emitted = true;
        };

        while (true) {
            let whitespace = this.readWhitespace();
            let startsAtLineStart = false;
            const next = this.peek();
            if (!next) this.fail("Unclosed element");
            if (!contentStarted && next !== ")" && whitespace && this.elementAssociationAhead()) {
                const field = this.elementToken();
                if (!qNamePattern.test(field)) this.fail(`Invalid association name: ${field}`);
                const value = this.scalar();
                if (field === "xmlns" || field.startsWith("xmlns:")) {
                    const prefix = field === "xmlns" ? "" : field.slice(6);
                    if (!qNamePattern.test(prefix || "_") || declared.has(prefix) || prefix === "xmlns"
                        || ((prefix === "xml") !== (value === XML_URI)) || value === XMLNS_URI
                        || (!!prefix && !value)) {
                        this.fail(`Invalid namespace binding: ${field}`);
                    }
                    declared.add(prefix);
                    scope.set(prefix, value);
                    bindings.push({ name: prefix, value });
                } else {
                    attributes.push({ name: field, value });
                }
                continue;
            }

            if (!contentStarted && next === ")") {
                const separatorLength = whitespace.startsWith("\r\n") ? 2 : 1;
                if (whitespace.length > separatorLength) {
                    contentStarted = true;
                    startsAtLineStart = whitespace[0] === "\r" || whitespace[0] === "\n";
                    whitespace = whitespace.slice(separatorLength);
                } else {
                    this.next();
                    if (!emitted) emitStart();
                    this.events.push({ type: "endElement" });
                    return;
                }
            } else if (!contentStarted) {
                if (!whitespace) this.fail("Element parts must be separated by whitespace");
                contentStarted = true;
                const separatorLength = whitespace.startsWith("\r\n") ? 2 : 1;
                startsAtLineStart = whitespace[0] === "\r" || whitespace[0] === "\n";
                whitespace = whitespace.slice(separatorLength);
            }

            if (next === ")") {
                if (whitespace && !previousQuoted) {
                    this.events.push({ type: "text", value: this.dedent(whitespace, openingIndent, startsAtLineStart) });
                }
                this.next();
                if (!emitted) emitStart();
                this.events.push({ type: "endElement" });
                return;
            }
            if (!emitted) emitStart();
            if (next === '"' || next === "'") {
                this.events.push({ type: "text", value: this.scalar() });
                previousQuoted = true;
            } else if (next === "(" || next === "{" || next === "[") {
                if (whitespace && !previousQuoted) {
                    this.events.push({ type: "text", value: this.dedent(whitespace, openingIndent, startsAtLineStart) });
                }
                this.value(true, scope);
                previousQuoted = false;
            } else {
                const text = (previousQuoted ? "" : this.dedent(whitespace, openingIndent, startsAtLineStart))
                    + this.elementText(openingIndent);
                if (text) this.events.push({ type: "text", value: text });
                previousQuoted = false;
            }
        }
    }

    private expand(name: string, scope: Map<string, string>, attribute: boolean): XirName {
        const colon = name.indexOf(":");
        const prefix = colon < 0 ? "" : name.slice(0, colon);
        const local = colon < 0 ? name : name.slice(colon + 1);
        const uri = !prefix && attribute ? "" : scope.get(prefix) ?? "";
        if (prefix && !uri) this.fail(`Unbound namespace prefix: ${prefix}`);
        return { uri, local, prefix };
    }

    private value(text: boolean, scope: Map<string, string>): void {
        const next = this.peek();
        if (next === "(") {
            this.next();
            const head = this.constructHead();
            if (!text && (head.startsWith("?") || head === "!" || head === ".")) {
                this.fail("Map and array values require an element, map, array or scalar");
            }
            this.construct(head, scope, false);
        } else if (next === "{") {
            this.map(scope);
        } else if (next === "[") {
            this.array(scope);
        } else if (!next) {
            this.fail("Expected value");
        } else {
            const value = this.scalar();
            this.events.push({ type: text ? "text" : "atomic", value });
        }
    }

    private map(scope: Map<string, string>): void {
        this.expect("{");
        this.events.push({ type: "startMap" });
        const keys = new Set<string>();
        while (true) {
            this.skipSpace();
            if (this.peek() === "}") {
                this.next();
                this.events.push({ type: "endMap" });
                return;
            }
            const key = this.nameToken();
            if (!qNamePattern.test(key) || keys.has(key)) this.fail("Invalid or duplicate map key");
            keys.add(key);
            this.expect("=");
            this.events.push({ type: "mapKey", key }, { type: "startMapValue" });
            this.value(false, scope);
            this.events.push({ type: "endMapValue" });
        }
    }

    private array(scope: Map<string, string>): void {
        this.expect("[");
        this.events.push({ type: "startArray" });
        while (true) {
            this.skipSpace();
            if (this.peek() === "]") {
                this.next();
                this.events.push({ type: "endArray" });
                return;
            }
            this.events.push({ type: "startArrayMember" });
            this.value(false, scope);
            this.events.push({ type: "endArrayMember" });
        }
    }

    private elementAssociationAhead(): boolean {
        let name = "";
        for (let distance = 0; ; distance++) {
            const char = this.peek(distance);
            if (char === "=") return qNamePattern.test(name);
            if (!char || /\s/u.test(char) || "(){}[]\"'\\".includes(char)) return false;
            name += char;
        }
    }

    private elementText(openingIndent: string): string {
        let value = "";
        while (true) {
            if (this.atLineStart() && openingIndent && this.startsWith(openingIndent)) {
                for (let i = 0; i < openingIndent.length; i++) this.next();
                continue;
            }
            const char = this.peek();
            if (!char || ")({[".includes(char)) break;
            if (char === '"' || (char === "'" && (!value || /\s/u.test(value.at(-1) ?? "")))) {
                value = value.replace(/\s+$/u, "");
                break;
            }
            this.next();
            if (char === "\\") {
                if (!this.peek()) this.fail("Trailing escape");
                value += this.next();
            } else {
                value += char;
            }
        }
        return value;
    }

    private atLineStart(): boolean {
        return this.lineContainsOnlyWhitespace && !this.lineIndent;
    }

    private startsWith(value: string): boolean {
        return this.source.startsWith(value, this.index);
    }

    private dedent(value: string, openingIndent: string, startsAtLineStart: boolean): string {
        if (!openingIndent) return value;
        let result = "";
        let index = 0;
        let lineStart = startsAtLineStart;
        while (index < value.length) {
            if (lineStart && value.startsWith(openingIndent, index)) index += openingIndent.length;
            if (index >= value.length) break;
            const char = value[index++];
            result += char;
            lineStart = char === "\r" || char === "\n";
        }
        return result;
    }

    private nameToken(): string {
        let value = "";
        while (this.peek() && this.peek() !== "=" && !/\s/u.test(this.peek())
            && !"(){}[]\"".includes(this.peek())) {
            value += this.next();
        }
        if (!value) this.fail("Expected name");
        return value;
    }

    private elementToken(): string {
        let value = "";
        let escaped = false;
        while (this.peek() && !/\s/u.test(this.peek()) && !"(){}[]\"".includes(this.peek())) {
            const char = this.next();
            if (char === "\\") {
                if (!this.peek()) this.fail("Trailing escape");
                escaped = true;
                value += this.next();
            } else if (char === "=" && !escaped && qNamePattern.test(value)) {
                return value;
            } else {
                value += char;
            }
        }
        if (!value) this.fail("Expected scalar");
        return value;
    }

    private scalar(): string {
        let value = "";
        const quote = this.peek();
        if (quote === '"' || quote === "'") {
            this.next();
            while (this.peek() !== quote) {
                if (!this.peek()) this.fail("Unterminated quoted string");
                const char = this.next();
                if (char === "\\") {
                    if (!this.peek()) this.fail("Trailing escape");
                    value += this.next();
                } else {
                    value += char;
                }
            }
            this.next();
            return value;
        }
        while (this.peek() && !/\s/u.test(this.peek()) && !"(){}[]\"".includes(this.peek())) {
            const char = this.next();
            if (char === "\\") {
                if (!this.peek()) this.fail("Trailing escape");
                value += this.next();
            } else {
                value += char;
            }
        }
        if (!value) this.fail("Expected scalar");
        return value;
    }

    private commentData(): string {
        if (this.peek() === ")") {
            this.next();
            return "";
        }
        if (/\s/u.test(this.peek())) this.next();
        return this.characterData("comment");
    }

    private processingInstructionData(): string {
        if (this.peek() === ")") {
            this.next();
            return "";
        }
        if (!/\s/u.test(this.peek())) this.fail("Expected whitespace before PI data");
        this.next();
        return this.characterData("processing instruction");
    }

    private characterData(kind: string): string {
        let value = "";
        while (true) {
            const char = this.peek();
            if (!char) this.fail(`Unclosed ${kind}`);
            if (char === ")") {
                this.next();
                return value;
            }
            if (char === "(") this.fail(`Unescaped '(' in ${kind} data`);
            this.next();
            if (char === "\\") {
                if (!this.peek()) this.fail(`Trailing escape in ${kind} data`);
                value += this.next();
            } else {
                value += char;
            }
        }
    }
}

class XirEmitter {
    private readonly stack: Array<{
        kind: "sequence" | "document" | "element" | "map" | "mapValue" | "array" | "member";
        count: number;
        namespaces: Map<string, string>;
        attributes: Array<{ name: XirName; value: string }>;
        text: string;
        textPresent: boolean;
        startFlushed: boolean;
        contentStarted: boolean;
    }> = [];
    private output = "";

    constructor(private readonly profile: "document" | "xdm", private readonly pretty: boolean) {}

    emit(events: XirEvent[]): string {
        for (const event of events) this.accept(event);
        if (this.stack.length) throw new Error("Incomplete XIR event stream");
        return this.output;
    }

    private frame(kind: (typeof this.stack)[number]["kind"]): (typeof this.stack)[number] {
        return { kind, count: 0, namespaces: new Map(), attributes: [], text: "", textPresent: false,
            startFlushed: false, contentStarted: false };
    }

    private get parent(): (typeof this.stack)[number] {
        const value = this.stack.at(-1);
        if (!value) throw new Error("Missing XIR parent");
        return value;
    }

    private item(): void {
        const parent = this.parent;
        if (parent.kind === "element") {
            this.flushStart(parent);
            const hadText = parent.textPresent;
            this.flushText(parent, false);
            this.beginElementContent(parent);
            if (this.pretty) {
                if (!hadText) this.output += '""';
                this.output += `\n${"  ".repeat(this.stack.filter(frame => frame.kind === "element").length)}`;
            }
            parent.count++;
            return;
        }
        if (parent.kind === "sequence") {
            if (this.profile === "document") throw new Error("Document profile requires a document node");
            this.output += this.pretty ? "\n" : " ";
        } else if (parent.kind === "document" || parent.kind === "array") {
            if (parent.kind !== "document" || parent.count > 0) {
                if (this.pretty && parent.kind !== "array") {
                    this.output += `\n${"  ".repeat(this.stack.filter(frame => frame.kind === "element").length)}`;
                } else {
                    this.output += " ";
                }
            }
        } else if (parent.kind === "mapValue" || parent.kind === "member") {
            if (parent.count !== 0) throw new Error("XIR 1 requires exactly one value per map value or array member");
        } else {
            throw new Error(`Unexpected item in ${parent.kind}`);
        }
        parent.count++;
    }

    private beginElementContent(frame: (typeof this.stack)[number]): void {
        if (!frame.contentStarted) {
            this.output += " ";
            frame.contentStarted = true;
        }
    }

    private flushStart(frame: (typeof this.stack)[number]): void {
        if (frame.startFlushed) return;
        const namespaces = [...frame.namespaces].sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
        for (const [prefix, uri] of namespaces) {
            this.output += ` xmlns${prefix ? `:${prefix}` : ""}=${this.scalar(uri)}`;
        }
        for (const attribute of frame.attributes) {
            this.output += ` ${qualifiedName(attribute.name)}=${this.scalar(attribute.value)}`;
        }
        frame.startFlushed = true;
    }

    private flushText(frame: (typeof this.stack)[number], allowBare: boolean): void {
        if (!frame.textPresent) return;
        this.flushStart(frame);
        this.beginElementContent(frame);
        this.output += allowBare && this.bareText(frame.text) ? frame.text : this.quoted(frame.text);
        frame.text = "";
        frame.textPresent = false;
    }

    private bareText(value: string): boolean {
        if (!value || /^\s|\s$/u.test(value)) return false;
        return !/[\t\n\r\f\v]/u.test(value) && !/[(){}\[\]"'\\=]/u.test(value);
    }

    private scalar(value: string): string {
        if (value && value[0] !== "'" && !/[\s(){}\[\]"\\]/u.test(value)) return value;
        return this.quoted(value);
    }

    private quoted(value: string): string {
        return `"${value.replace(/\\/gu, "\\\\").replace(/"/gu, '\\"')}"`;
    }

    private nodeData(value: string): string {
        return value.replace(/\\/gu, "\\\\").replace(/\(/gu, "\\(").replace(/\)/gu, "\\)");
    }

    private accept(event: XirEvent): void {
        switch (event.type) {
            case "startSequence":
                this.stack.push(this.frame("sequence"));
                if (this.profile === "xdm") this.output += "(?xdm)";
                break;
            case "endSequence": {
                const frame = this.stack.pop();
                if (!frame || frame.kind !== "sequence") throw new Error("Invalid sequence events");
                if (this.profile === "document" && frame.count !== 1) {
                    throw new Error("Document profile requires one document node");
                }
                break;
            }
            case "startDocument": {
                const parent = this.parent;
                if (this.profile === "document") {
                    if (parent.kind !== "sequence" || parent.count++ !== 0) {
                        throw new Error("Document profile requires one document node");
                    }
                } else {
                    if (parent.kind !== "sequence") throw new Error("Document node must be a sequence item");
                    this.item();
                    this.output += "(. ";
                }
                this.stack.push(this.frame("document"));
                break;
            }
            case "endDocument":
                if (this.stack.pop()?.kind !== "document") throw new Error("Invalid document events");
                if (this.profile === "xdm") this.output += ")";
                break;
            case "startElement":
                this.item();
                this.output += `(${qualifiedName(event.name)}`;
                this.stack.push(this.frame("element"));
                break;
            case "namespace":
                this.parent.namespaces.set(event.prefix, event.uri);
                break;
            case "attribute":
                this.parent.attributes.push({ name: event.name, value: event.value });
                break;
            case "text":
                this.parent.text += event.value;
                this.parent.textPresent = true;
                break;
            case "endElement": {
                const frame = this.parent;
                if (frame.kind !== "element") throw new Error("Invalid element events");
                this.flushText(frame, true);
                this.flushStart(frame);
                this.stack.pop();
                this.output += ")";
                break;
            }
            case "comment":
                this.rejectNodeValue();
                this.item();
                this.output += `(!${event.value && /^\s/u.test(event.value) ? " " : ""}${this.nodeData(event.value)})`;
                break;
            case "processingInstruction":
                this.rejectNodeValue();
                this.item();
                this.output += `(?${event.target}${event.data ? ` ${this.nodeData(event.data)}` : ""})`;
                break;
            case "atomic":
                this.item();
                this.output += this.scalar(event.value);
                break;
            case "startMap":
                this.item();
                this.output += "{";
                this.stack.push(this.frame("map"));
                break;
            case "mapKey":
                if (!qNamePattern.test(event.key)) throw new Error(`Invalid XIR map key: ${event.key}`);
                if (this.parent.count++ > 0) this.output += " ";
                this.output += `${event.key}=`;
                break;
            case "startMapValue":
                this.stack.push(this.frame("mapValue"));
                break;
            case "endMapValue":
                if (this.stack.pop()?.count !== 1) throw new Error("Map value requires one item");
                break;
            case "endMap":
                if (this.stack.pop()?.kind !== "map") throw new Error("Invalid map events");
                this.output += "}";
                break;
            case "startArray":
                this.item();
                this.output += "[";
                this.stack.push(this.frame("array"));
                break;
            case "startArrayMember": {
                const array = this.parent;
                if (array.count++ > 0) this.output += " ";
                this.stack.push(this.frame("member"));
                break;
            }
            case "endArrayMember":
                if (this.stack.pop()?.count !== 1) throw new Error("Array member requires one item");
                break;
            case "endArray":
                if (this.stack.pop()?.kind !== "array") throw new Error("Invalid array events");
                this.output += "]";
                break;
        }
    }

    private rejectNodeValue(): void {
        if (this.parent.kind === "mapValue" || this.parent.kind === "member") {
            throw new Error("Map and array values cannot contain comments or processing instructions");
        }
    }
}

function qualifiedName(name: XirName): string {
    return name.prefix ? `${name.prefix}:${name.local}` : name.local;
}

export function parseXirEvents(source: string): XirEvent[] {
    return new XirParser(source).parse();
}

export function formatXir(source: string, pretty: boolean): string {
    const profile = /^\s*(?:\(\?xir\s+[^)]*\)\s*)?\(\?xdm\s*\)/u.test(source) ? "xdm" : "document";
    return new XirEmitter(profile, pretty).emit(parseXirEvents(source));
}

type XmlContent = XmlElement | { type: "text"; value: string } | { type: "comment"; value: string }
    | { type: "pi"; target: string; data: string };
type XmlAttribute = { name: string; value: string };
type XmlElement = { type: "element"; name: string; namespaces: Association[]; attributes: XmlAttribute[];
    content: XmlContent[] };

interface SaxTag {
    name: string;
    attributes: Record<string, string>;
}
interface SaxParser {
    write(source: string): SaxParser;
    close(): SaxParser;
    onopentag?: (tag: SaxTag) => void;
    onclosetag?: () => void;
    ontext?: (text: string) => void;
    oncdata?: (text: string) => void;
    oncomment?: (text: string) => void;
    onprocessinginstruction?: (instruction: { name: string; body: string }) => void;
    ondoctype?: (doctype: string) => void;
    onerror?: (error: Error) => void;
}

const sax = require("sax") as { parser(strict: boolean, options?: object): SaxParser };

function parseXml(source: string): XmlContent[] {
    const roots: XmlContent[] = [];
    const elements: XmlElement[] = [];
    const parser = sax.parser(true);
    let failure: Error | undefined;
    const add = (node: XmlContent): void => {
        const parent = elements.at(-1);
        if (parent) parent.content.push(node);
        else roots.push(node);
    };
    const addText = (value: string): void => {
        if (!elements.length && !/^[\t\n\r ]*$/u.test(value)) {
            failure = new Error("Text outside XML document element");
            return;
        }
        if (!elements.length) return;
        const content = elements.at(-1)!.content;
        const previous = content.at(-1);
        if (previous?.type === "text") previous.value += value;
        else content.push({ type: "text", value });
    };
    parser.onopentag = tag => {
        const namespaces = Object.entries(tag.attributes)
            .filter(([name]) => name === "xmlns" || name.startsWith("xmlns:"))
            .map(([name, value]) => ({ name: name === "xmlns" ? "" : name.slice(6), value }));
        const attributes = Object.entries(tag.attributes)
            .filter(([name]) => name !== "xmlns" && !name.startsWith("xmlns:"))
            .map(([name, value]) => ({ name, value }));
        const element: XmlElement = { type: "element", name: tag.name, namespaces, attributes, content: [] };
        add(element);
        elements.push(element);
    };
    parser.onclosetag = () => { elements.pop(); };
    parser.ontext = addText;
    parser.oncdata = addText;
    parser.oncomment = value => add({ type: "comment", value });
    parser.onprocessinginstruction = instruction => {
        if (instruction.name.toLowerCase() !== "xml") {
            add({ type: "pi", target: instruction.name, data: instruction.body });
        }
    };
    parser.ondoctype = () => { failure = new Error("XML DOCTYPE is not supported"); };
    parser.onerror = error => { failure = error; };
    try {
        parser.write(source).close();
    } catch (error) {
        if (!failure) failure = error instanceof Error ? error : new Error(String(error));
    }
    if (failure) throw failure;
    if (elements.length) throw new Error("Unclosed XML element");
    if (roots.filter(node => node.type === "element").length !== 1) {
        throw new Error("XML document requires exactly one root element");
    }
    validateXmlNamespaces(roots);
    return roots;
}

function validateXmlNamespaces(nodes: XmlContent[], inherited = new Map<string, string>([["xml", XML_URI]])): void {
    for (const node of nodes) {
        if (node.type !== "element") continue;
        const scope = new Map(inherited);
        const prefixes = new Set<string>();
        for (const binding of node.namespaces) {
            if ((binding.name && !qNamePattern.test(binding.name)) || binding.name.includes(":")
                || prefixes.has(binding.name) || binding.name === "xmlns"
                || ((binding.name === "xml") !== (binding.value === XML_URI))
                || binding.value === XMLNS_URI || (!!binding.name && !binding.value)) {
                throw new Error(`Invalid XML namespace binding: ${binding.name}`);
            }
            prefixes.add(binding.name);
            scope.set(binding.name, binding.value);
        }
        const elementName = splitName(node.name);
        if (!qNamePattern.test(node.name) || (elementName.prefix && !scope.get(elementName.prefix))) {
            throw new Error(`Unbound or invalid XML element name: ${node.name}`);
        }
        const expanded = new Set<string>();
        for (const attribute of node.attributes) {
            const name = splitName(attribute.name);
            if (!qNamePattern.test(attribute.name) || (name.prefix && !scope.get(name.prefix))) {
                throw new Error(`Unbound or invalid XML attribute name: ${attribute.name}`);
            }
            if (name.prefix) {
                const key = `${scope.get(name.prefix)}\0${name.local}`;
                if (expanded.has(key)) throw new Error("Duplicate expanded XML attribute name");
                expanded.add(key);
            } else {
                const key = `\0${name.local}`;
                if (expanded.has(key)) throw new Error("Duplicate expanded XML attribute name");
                expanded.add(key);
            }
        }
        validateXmlNamespaces(node.content, scope);
    }
}

function xmlToEvents(nodes: XmlContent[]): XirEvent[] {
    const events: XirEvent[] = [{ type: "startSequence" }, { type: "startDocument" }];
    const emit = (node: XmlContent): void => {
        if (node.type === "text") {
            events.push({ type: "text", value: node.value });
        } else if (node.type === "comment") {
            events.push({ type: "comment", value: node.value });
        } else if (node.type === "pi") {
            events.push({ type: "processingInstruction", target: node.target, data: node.data });
        } else {
            const { prefix, local } = splitName(node.name);
            events.push({ type: "startElement", name: { uri: "", prefix, local } });
            for (const namespace of node.namespaces) {
                events.push({ type: "namespace", prefix: namespace.name, uri: namespace.value });
            }
            for (const attribute of node.attributes) {
                const name = splitName(attribute.name);
                events.push({ type: "attribute", name: { uri: "", ...name }, value: attribute.value });
            }
            const hasChild = node.content.some(child => child.type === "element");
            const hasSignificantText = node.content.some(child => child.type === "text"
                && !/^[\t\n\r ]*$/u.test(child.value));
            for (const child of node.content) {
                if (child.type !== "text" || !hasChild || hasSignificantText || !/^[\t\n\r ]*$/u.test(child.value)) {
                    emit(child);
                }
            }
            events.push({ type: "endElement" });
        }
    };
    for (const node of nodes) emit(node);
    events.push({ type: "endDocument" }, { type: "endSequence" });
    return events;
}

function splitName(name: string): { prefix: string; local: string } {
    const index = name.indexOf(":");
    return index < 0 ? { prefix: "", local: name } : { prefix: name.slice(0, index), local: name.slice(index + 1) };
}

export function xmlToXir(source: string): string {
    return new XirEmitter("document", true).emit(xmlToEvents(parseXml(source)));
}

function eventDocument(events: XirEvent[]): XmlContent[] {
    const roots: XmlContent[] = [];
    const elements: XmlElement[] = [];
    let documentOpen = false;
    let sawDocument = false;
    let rootCount = 0;
    const add = (node: XmlContent): void => {
        const parent = elements.at(-1);
        if (parent) parent.content.push(node);
        else roots.push(node);
    };
    for (const event of events) {
        switch (event.type) {
            case "startSequence":
            case "endSequence":
                break;
            case "startDocument":
                if (documentOpen || sawDocument) throw new Error("Multiple XIR document nodes are not supported");
                documentOpen = true;
                sawDocument = true;
                break;
            case "endDocument":
                documentOpen = false;
                break;
            case "startElement": {
                if (!documentOpen) throw new Error("XIR elements outside a document node cannot be represented as XML");
                const element: XmlElement = { type: "element", name: qualifiedName(event.name),
                    namespaces: [], attributes: [], content: [] };
                if (!elements.length && ++rootCount > 1) throw new Error("XML permits only one document element");
                add(element);
                elements.push(element);
                break;
            }
            case "namespace": {
                const parent = elements.at(-1);
                if (!parent) throw new Error("Namespace outside element");
                parent.namespaces.push({ name: event.prefix, value: event.uri });
                break;
            }
            case "attribute": {
                const parent = elements.at(-1);
                if (!parent) throw new Error("Attribute outside element");
                parent.attributes.push({ name: qualifiedName(event.name), value: event.value });
                break;
            }
            case "text":
                if (!elements.length) throw new Error("Text outside XML document element");
                if (event.value) add({ type: "text", value: event.value });
                break;
            case "comment":
                if (!documentOpen) throw new Error("Comments outside a document node cannot be represented as XML");
                add({ type: "comment", value: event.value });
                break;
            case "processingInstruction":
                if (!documentOpen) throw new Error("Processing instructions outside a document node cannot be represented as XML");
                add({ type: "pi", target: event.target, data: event.data });
                break;
            case "endElement":
                if (!elements.pop()) throw new Error("Unbalanced XIR element");
                break;
            case "atomic":
            case "startMap":
            case "endMap":
            case "mapKey":
            case "startMapValue":
            case "endMapValue":
            case "startArray":
            case "endArray":
            case "startArrayMember":
            case "endArrayMember":
                throw new Error("XIR values such as maps, arrays, and atomics cannot be represented as XML");
        }
    }
    if (elements.length || documentOpen) throw new Error("Incomplete XIR document");
    if (!sawDocument) throw new Error("XIR sequence must contain one document node");
    if (rootCount !== 1) throw new Error("XIR document requires exactly one element");
    return roots;
}

function validXmlCharacters(value: string): boolean {
    for (const char of value) {
        const point = char.codePointAt(0)!;
        if (!(point === 0x9 || point === 0xa || point === 0xd
            || (point >= 0x20 && point <= 0xd7ff) || (point >= 0xe000 && point <= 0xfffd)
            || (point >= 0x10000 && point <= 0x10ffff))) return false;
    }
    return true;
}

export function xirToXml(source: string): string {
    const nodes = eventDocument(new XirParser(source).parse());
    const output = ['<?xml version="1.0" encoding="UTF-8"?>\n'];
    const indent = (depth: number): string => "    ".repeat(depth);
    const escapeText = (value: string): string => value.replace(/&/gu, "&amp;").replace(/</gu, "&lt;")
        .replace(/>/gu, "&gt;").replace(/\r/gu, "&#13;");
    const escapeAttribute = (value: string): string => value.replace(/&/gu, "&amp;").replace(/</gu, "&lt;")
        .replace(/"/gu, "&quot;").replace(/\t/gu, "&#9;").replace(/\n/gu, "&#10;").replace(/\r/gu, "&#13;");
    const write = (node: XmlContent, depth: number, indented: boolean): void => {
        if (node.type === "text") {
            if (!validXmlCharacters(node.value)) throw new Error("Text contains characters not allowed in XML");
            output.push(escapeText(node.value));
        } else if (node.type === "comment") {
            if (!validXmlCharacters(node.value) || node.value.includes("--") || node.value.endsWith("-")) {
                throw new Error("Comment data cannot be represented in XML");
            }
            if (indented) output.push(indent(depth));
            output.push(`<!--${node.value}-->`);
        } else if (node.type === "pi") {
            if (!validXmlCharacters(node.data) || node.data.includes("?>")) {
                throw new Error("Processing-instruction data cannot be represented in XML");
            }
            if (indented) output.push(indent(depth));
            output.push(`<?${node.target}${node.data ? ` ${node.data}` : ""}?>`);
        } else {
            if (indented) output.push(indent(depth));
            output.push(`<${node.name}`);
            for (const namespace of node.namespaces) {
                if (!validXmlCharacters(namespace.value)) {
                    throw new Error("Namespace URI contains characters not allowed in XML");
                }
                output.push(` xmlns${namespace.name ? `:${namespace.name}` : ""}="${escapeAttribute(namespace.value)}"`);
            }
            for (const attribute of node.attributes) {
                if (!validXmlCharacters(attribute.value)) throw new Error("Attribute contains characters not allowed in XML");
                output.push(` ${attribute.name}="${escapeAttribute(attribute.value)}"`);
            }
            if (!node.content.length) {
                output.push("/>");
                return;
            }
            const hasElement = node.content.some(child => child.type === "element");
            const hasText = node.content.some(child => child.type === "text");
            const block = hasElement && !hasText;
            output.push(">");
            if (block) output.push("\n");
            node.content.forEach((child, index) => {
                if (block) {
                    write(child, depth + 1, child.type !== "text");
                    output.push("\n");
                } else {
                    write(child, 0, false);
                }
            });
            if (block) output.push(indent(depth));
            output.push(`</${node.name}>`);
        }
    };
    for (const node of nodes) {
        write(node, 0, node.type !== "text");
        output.push("\n");
    }
    return output.join("");
}
