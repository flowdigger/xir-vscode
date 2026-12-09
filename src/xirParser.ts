export type XirTokenType =
    | "type"
    | "namespace"
    | "property"
    | "string"
    | "variable"
    | "comment"
    | "keyword"
    | "operator";

export interface XirToken {
    start: number;
    end: number;
    type: XirTokenType;
}

type LexToken = {
    start: number;
    end: number;
    text: string;
    kind: "open" | "close" | "string" | "atom" | "comment" | "pi";
};

const OPENERS: Record<string, string> = {
    "(": ")",
    "{": "}",
    "[": "]"
};
const CLOSERS = new Set([")", "}", "]"]);

export function tokenizeXir(source: string): XirToken[] {
    const lexicalTokens = lex(source);
    const result: XirToken[] = [];
    let index = 0;

    const addRange = (start: number, end: number, type: XirTokenType): void => {
        if (end > start) result.push({ start, end, type });
    };

    const add = (token: LexToken, type: XirTokenType): void => {
        addRange(token.start, token.end, type);
    };

    const addName = (token: LexToken, type: "type" | "property"): void => {
        const colon = token.text.indexOf(":");
        if (colon > 0) {
            addRange(token.start, token.start + colon, "namespace");
            addRange(token.start + colon, token.end, type);
        } else {
            add(token, type);
        }
    };

    const isClosing = (token: LexToken | undefined): boolean =>
        token?.kind === "close";

    const parseItem = (): void => {
        const token = lexicalTokens[index];
        if (!token) return;

        if (token.kind === "comment") {
            add(token, "comment");
            index++;
            return;
        }
        if (token.kind === "pi") {
            addRange(token.start, token.start + 1, "operator");
            let targetEnd = 2;
            while (targetEnd < token.text.length && !/[\s)]/.test(token.text[targetEnd])) targetEnd++;
            addRange(token.start + 1, token.start + targetEnd, "keyword");
            const dataStart = token.start + targetEnd
                + (/\s/.test(token.text[targetEnd] ?? "") ? 1 : 0);
            const dataEnd = token.end - (token.text.endsWith(")") ? 1 : 0);
            if (dataStart < dataEnd) addRange(dataStart, dataEnd, "string");
            if (token.text.endsWith(")")) addRange(token.end - 1, token.end, "operator");
            index++;
            return;
        }

        if (token.kind === "close") {
            add(token, "operator");
            index++;
            return;
        }

        if (token.kind === "open") {
            if (token.text === "(") parseForm();
            else if (token.text === "{") parseMap();
            else parseArray();
            return;
        }

        add(token, token.kind === "string" ? "string" : "variable");
        index++;
    };

    const parseAssociation = (separator: number, attribute: boolean): void => {
        const token = lexicalTokens[index++];
        const equals = token.start + separator;
        addName({ ...token, end: equals, text: token.text.slice(0, separator) }, "property");
        addRange(equals, equals + 1, "operator");
        if (equals + 1 < token.end) {
            addRange(equals + 1, token.end, attribute ? "string" : "variable");
        } else if (lexicalTokens[index]?.start === token.end && !isClosing(lexicalTokens[index])) {
            if (attribute && lexicalTokens[index].kind === "string") {
                add(lexicalTokens[index++], "string");
            } else if (!attribute) {
                parseItem();
            }
        }
    };

    const parseMap = (): void => {
        const opener = lexicalTokens[index++];
        add(opener, "operator");
        while (index < lexicalTokens.length && !isClosing(lexicalTokens[index])) {
            const token = lexicalTokens[index];
            const separator = associationSeparator(token);
            if (separator >= 0) {
                parseAssociation(separator, false);
            } else if (token.kind === "atom" && isName(token.text)) {
                addName(token, "property");
                index++;
            } else {
                parseItem();
            }
        }
        if (lexicalTokens[index]?.text === "}") {
            add(lexicalTokens[index], "operator");
            index++;
        }
    };

    const parseArray = (): void => {
        const opener = lexicalTokens[index++];
        add(opener, "operator");
        while (index < lexicalTokens.length && !isClosing(lexicalTokens[index])) {
            parseItem();
        }
        if (lexicalTokens[index]?.text === "]") {
            add(lexicalTokens[index], "operator");
            index++;
        }
    };

    const parseForm = (): void => {
        const opener = lexicalTokens[index++];
        const head = lexicalTokens[index];
        if (head?.kind !== "atom") {
            add(opener, "operator");
            return;
        }

        add(opener, "operator");
        const pi = head.text.startsWith("?");
        if (pi) {
            add(head, "keyword");
            index++;
        } else {
            addName(head, "type");
            index++;
        }

        let startRegion = !pi || head.text === "?xir";
        while (index < lexicalTokens.length && !isClosing(lexicalTokens[index])) {
            const separator = startRegion ? associationSeparator(lexicalTokens[index]) : -1;
            if (separator >= 0) {
                parseAssociation(separator, true);
            } else {
                startRegion = false;
                parseItem();
            }
        }
        if (lexicalTokens[index]?.text === ")") {
            add(lexicalTokens[index], "operator");
            index++;
        }
    };

    while (index < lexicalTokens.length) {
        parseItem();
    }

    return result.sort((left, right) => left.start - right.start || left.end - right.end);
}

function associationSeparator(token: LexToken): number {
    if (token.kind !== "atom") return -1;
    for (let index = 0; index < token.text.length; index++) {
        if (token.text[index] === "\\") {
            index++;
        } else if (token.text[index] === "=") {
            return isName(token.text.slice(0, index)) ? index : -1;
        }
    }
    return -1;
}

function isName(text: string): boolean {
    return /^[\p{L}_][\p{L}\p{M}\p{Nd}_.\u00b7\u203f\u2040-]*(?::[\p{L}_][\p{L}\p{M}\p{Nd}_.\u00b7\u203f\u2040-]*)?$/u.test(text);
}

function lex(source: string): LexToken[] {
    const tokens: LexToken[] = [];
    let index = 0;

    while (index < source.length) {
        const char = source[index];
        if (/\s/.test(char)) {
            index++;
            continue;
        }

        const start = index;
        if (char === "(" && source[index + 1] === "!") {
            index = opaqueEnd(source, index + 2);
            tokens.push({ start, end: index, text: source.slice(start, index), kind: "comment" });
            continue;
        }
        if (char === "(" && source[index + 1] === "?") {
            let targetEnd = index + 2;
            while (targetEnd < source.length && !/[\s)]/.test(source[targetEnd])) targetEnd++;
            const target = source.slice(index + 2, targetEnd);
            if (target && target !== "xir" && target !== "xdm") {
                index = opaqueEnd(source, targetEnd);
                tokens.push({ start, end: index, text: source.slice(start, index), kind: "pi" });
                continue;
            }
        }
        if (Object.hasOwn(OPENERS, char)) {
            tokens.push({ start, end: ++index, text: char, kind: "open" });
            continue;
        }
        if (CLOSERS.has(char)) {
            tokens.push({ start, end: ++index, text: char, kind: "close" });
            continue;
        }
        if (char === '"' || char === "'") {
            index++;
            while (index < source.length) {
                if (source[index] === "\\") {
                    index = Math.min(index + 2, source.length);
                } else if (source[index++] === char) {
                    break;
                }
            }
            tokens.push({
                start,
                end: index,
                text: source.slice(start, index),
                kind: "string"
            });
            continue;
        }

        while (index < source.length && !/[\s(){}\[\]"]/.test(source[index])) {
            if (source[index] === "'" && index > start && source[index - 1] === "=") break;
            if (source[index] === "\\") {
                index = Math.min(index + 2, source.length);
            } else {
                index++;
            }
        }
        tokens.push({
            start,
            end: index,
            text: source.slice(start, index),
            kind: "atom"
        });
    }

    return tokens;
}

function opaqueEnd(source: string, start: number): number {
    let index = start;
    while (index < source.length) {
        if (source[index] === "\\") {
            index = Math.min(index + 2, source.length);
        } else if (source[index++] === ")") {
            break;
        }
    }
    return index;
}
