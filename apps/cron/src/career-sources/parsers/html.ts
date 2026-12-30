import type { Tokens } from "marked";
import { DomUtils, parseDocument } from "htmlparser2";
import { marked } from "marked";

function isNamedTag(name: string) {
  return (node: { name?: string }) => node.name === name;
}

export interface HtmlTable {
  headers: string[];
  rows: string[][];
}

export interface HtmlLink {
  href: string;
  text: string;
  context: string;
  paragraphs: string[];
}

export function isGitHubEditorialNote(value: string): boolean {
  return /^(?:\|\s*)?Newest entries go at the top\.\s*🔝?\s*(?:\|\s*)*$/u.test(
    value.trim(),
  );
}

type HtmlNode = ReturnType<typeof parseDocument>["children"][number];

function cellValue(cell: HtmlNode) {
  const serialize = (node: HtmlNode): string => {
    if ("name" in node && node.name === "a" && "attribs" in node) {
      const href = node.attribs.href;
      const rawLabel = DomUtils.getText(node);
      const label = rawLabel.trim();
      if (href) {
        if (!label) return `[${href}](${href})`;
        const leadingWhitespace = /^\s*/.exec(rawLabel)?.[0] ?? "";
        const trailingWhitespace = rawLabel.slice(rawLabel.trimEnd().length);
        return `${leadingWhitespace}[${label}](${href})${trailingWhitespace}`;
      }
    }
    if ("name" in node && node.name === "br") {
      return "\n";
    }
    // A long location list is collapsed under its count. The places follow it.
    if (
      "name" in node &&
      node.name === "summary" &&
      /^\d+ locations?$/i.test(DomUtils.getText(node).trim())
    ) {
      return "";
    }
    if ("children" in node && Array.isArray(node.children)) {
      return node.children.map((child) => serialize(child)).join("");
    }
    return DomUtils.getText(node);
  };

  return serialize(cell).trim();
}

/** Parse Markdown and inline HTML tables through the same HTML table walker. */
export function parseMarkdownTables(markdown: string): HtmlTable[] {
  const html = marked.parse(markdown, {
    async: false,
    walkTokens(token) {
      if (token.type !== "table") return;
      const table = token as Tokens.Table;
      const lines = table.raw.trimEnd().split("\n").slice(2);
      for (const index of table.rows.keys()) {
        const line = lines[index];
        if (line !== undefined && pipeRowWidth(line) === table.header.length)
          continue;
        if (line !== undefined && isGitHubEditorialNote(line)) continue;
        // Marked pads or truncates rows. Preserve an invalid width so the
        // adapter can reject the row without shifting any fields.
        table.rows[index] = [
          { text: "", tokens: [], header: false, align: null },
        ];
      }
    },
  });
  return parseHtmlTables(html);
}

function pipeRowWidth(line: string): number {
  const text = line.trim();
  let width = 1;
  let escapes = 0;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (character === "\\") {
      escapes++;
      continue;
    }
    if (character === "|" && escapes % 2 === 0) {
      if (index === 0) continue;
      if (index !== text.length - 1) width++;
    }
    escapes = 0;
  }
  return width;
}

export function parseHtmlTables(html: string): HtmlTable[] {
  const document = parseDocument(html);
  return DomUtils.findAll(isNamedTag("table"), document.children).flatMap(
    (table) => {
      const rows = DomUtils.findAll(isNamedTag("tr"), table.children).map(
        (row) =>
          row.children
            .filter(
              (cell) =>
                "name" in cell && (cell.name === "th" || cell.name === "td"),
            )
            .map(cellValue),
      );
      const headerIndex = rows.findIndex((row) => row.length > 0);
      if (headerIndex < 0) return [];
      const headers = rows[headerIndex];
      if (!headers) return [];
      return [
        {
          headers,
          rows: rows.slice(headerIndex + 1).filter((row) => row.length > 0),
        },
      ];
    },
  );
}

export function parseHtmlLinks(html: string): HtmlLink[] {
  const document = parseDocument(html);
  return DomUtils.findAll(isNamedTag("a"), document.children).flatMap(
    (anchor) => {
      const href = anchor.attribs.href?.trim();
      if (!href) return [];
      let parent = anchor.parent;
      let context = DomUtils.getText(anchor).trim();
      let paragraphs: string[] = [];
      while (parent && "name" in parent) {
        if (
          parent.name === "div" &&
          "attribs" in parent &&
          (parent.attribs.class ?? "").split(/\s+/).includes("group")
        ) {
          context = DomUtils.getText(parent).trim();
          paragraphs = DomUtils.findAll(isNamedTag("p"), [parent])
            .map((paragraph) => DomUtils.getText(paragraph).trim())
            .filter(Boolean);
          break;
        }
        parent = parent.parent;
      }
      return [
        { href, text: DomUtils.getText(anchor).trim(), context, paragraphs },
      ];
    },
  );
}

export function extractNextData(html: string): unknown {
  const document = parseDocument(html);
  const script = DomUtils.findOne(
    (node) =>
      "name" in node &&
      node.name === "script" &&
      "attribs" in node &&
      node.attribs.id === "__NEXT_DATA__",
    document.children,
  );
  if (!script) throw new Error("Source HTML is missing __NEXT_DATA__.");
  return JSON.parse(DomUtils.getText(script)) as unknown;
}

export function findRecords(
  value: unknown,
  keys: readonly string[],
): Record<string, unknown>[] | undefined {
  if (Array.isArray(value)) {
    return value.every(isRecord) ? value : undefined;
  }
  if (!isRecord(value)) return undefined;
  for (const key of keys) {
    const nested = value[key];
    if (Array.isArray(nested) && nested.every(isRecord)) return nested;
    const found = findRecords(nested, keys);
    if (found) return found;
  }
  return undefined;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function firstString(
  record: Record<string, unknown>,
  aliases: readonly string[],
): string {
  for (const key of aliases) {
    const value = record[key];
    if (typeof value === "string" || typeof value === "number") {
      const text = String(value).trim();
      if (text) return text;
    }
  }
  return "";
}
