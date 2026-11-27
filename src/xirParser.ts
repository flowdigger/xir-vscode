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
    kind: "open" | "close" | "string" | "atom";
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

    const add = (token: LexToken, type: XirTokenType): void => {
        result.push({ start: token.start, end: token.end, type });
    };

    const addName = (token: LexToken, type: "type" | "property"): void => {
        const colon = token.text.indexOf(":");
        if (colon > 0) {
            result.push({
                start: token.start,
                end: token.start + colon,
                type: "namespace"
            });
            result.push({
                start: token.start + colon,
                end: token.end,
                type
            });
        } else {
            add(token, type);
        }
    };

    const isClosing = (token: LexToken | undefined): boolean =>
        token?.kind === "close";

    const parseItem = (
        role: "normal" | "mapKey" | "attributeName" | "attributeValue" = "normal"
    ): void => {
        const token = lexicalTokens[index];
        if (!token) return;

        if (token.kind === "close") {
            add(token, "operator");
            index++;
            return;
        }

        if (token.kind === "open") {
            if (token.text === "(") parseForm();
            else if (token.text === "{") parseMap(false);
            else parseArray();
            return;
        }

        if (role === "mapKey") {
            add(token, "property");
        } else if (role === "attributeName") {
            addName(token, "property");
        } else if (role === "attributeValue") {
            add(token, "string");
        } else {
            add(token, token.kind === "string" ? "string" : "variable");
        }
        index++;
    };

    const parseMap = (attributes: boolean): void => {
        const opener = lexicalTokens[index++];
        add(opener, "operator");
        while (index < lexicalTokens.length && !isClosing(lexicalTokens[index])) {
            parseItem(attributes ? "attributeName" : "mapKey");
            if (index >= lexicalTokens.length || isClosing(lexicalTokens[index])) break;
            parseItem(attributes ? "attributeValue" : "normal");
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

    const parseComment = (start: number): void => {
        let depth = 1;
        let end = source.length;
        for (; index < lexicalTokens.length; index++) {
            const token = lexicalTokens[index];
            if (token.text === "(") depth++;
            if (token.text === ")") {
                depth--;
                if (depth === 0) {
                    end = token.end;
                    index++;
                    break;
                }
            }
        }
        result.push({ start, end, type: "comment" });
    };

    const parseForm = (): void => {
        const opener = lexicalTokens[index++];
        const head = lexicalTokens[index];
        if (head?.kind !== "atom") {
            add(opener, "operator");
            return;
        }

        if (head.text === "!") {
            parseComment(opener.start);
            return;
        }

        add(opener, "operator");
        if (head.text === "?") {
            add(head, "keyword");
            index++;
            if (lexicalTokens[index]?.kind === "atom") {
                add(lexicalTokens[index], "keyword");
                index++;
            }
        } else {
            addName(head, "type");
            index++;
        }

        let first = true;
        while (index < lexicalTokens.length && !isClosing(lexicalTokens[index])) {
            if (first && lexicalTokens[index].text === "{") {
                parseMap(true);
            } else {
                parseItem();
            }
            first = false;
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
        if (Object.hasOwn(OPENERS, char)) {
            tokens.push({ start, end: ++index, text: char, kind: "open" });
            continue;
        }
        if (CLOSERS.has(char)) {
            tokens.push({ start, end: ++index, text: char, kind: "close" });
            continue;
        }
        if (char === '"') {
            index++;
            while (index < source.length) {
                if (source[index] === "\\") {
                    index = Math.min(index + 2, source.length);
                } else if (source[index++] === '"') {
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
            index++;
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
