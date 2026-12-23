/**
 * Converts rich clipboard HTML (from GoHighLevel, Google Docs, Word, Notion, web pages)
 * into clean Markdown preserving headings, bold, italic, numbered lists, bullet lists,
 * links, blockquotes, tables, images, and embedded videos.
 */

function isElement(node: Node): node is HTMLElement {
  return node.nodeType === Node.ELEMENT_NODE;
}

function getInlineStyleWeight(el: HTMLElement): { bold: boolean; italic: boolean } {
  const style = el.getAttribute("style") || "";
  const fwMatch = style.match(/font-weight\s*:\s*([^;]+)/i);
  let bold = false;
  if (fwMatch) {
    const val = fwMatch[1].trim().toLowerCase();
    const num = Number(val);
    if (val === "bold" || val === "bolder" || (!Number.isNaN(num) && num >= 600)) {
      bold = true;
    }
  }
  const fsMatch = style.match(/font-style\s*:\s*([^;]+)/i);
  const italic = Boolean(fsMatch && fsMatch[1].trim().toLowerCase() === "italic");
  return { bold, italic };
}

function isGoogleDocsNormalWrapper(el: HTMLElement): boolean {
  if (el.tagName !== "B") return false;
  const style = (el.getAttribute("style") || "").toLowerCase();
  return /font-weight\s*:\s*(normal|400)/.test(style);
}

function collapseSpaces(text: string): string {
  return text.replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ");
}

function wrapInline(inner: string, marker: string): string {
  const trimmed = inner.trim();
  if (!trimmed) return inner;
  const leading = inner.match(/^\s*/)?.[0] || "";
  const trailing = inner.match(/\s*$/)?.[0] || "";
  // Avoid double-wrapping if already wrapped
  if (trimmed.startsWith(marker) && trimmed.endsWith(marker)) {
    return `${leading}${trimmed}${trailing}`;
  }
  return `${leading}${marker}${trimmed}${marker}${trailing}`;
}

function convertChildren(node: Node, listDepth = 0): string {
  let out = "";
  node.childNodes.forEach((child) => {
    out += convertNode(child, listDepth);
  });
  return out;
}

function convertList(el: HTMLElement, ordered: boolean, depth: number): string {
  const items: string[] = [];
  const startAttr = Number(el.getAttribute("start") || 1);
  let counter = Number.isNaN(startAttr) ? 1 : startAttr;

  el.childNodes.forEach((child) => {
    if (!isElement(child)) return;

    // Some editors (like Google Docs / Quill) nest <ul>/<ol> directly inside <ul>/<ol>
    if (child.tagName === "UL" || child.tagName === "OL") {
      items.push(convertList(child, child.tagName === "OL", depth + 1).trimEnd());
      return;
    }

    if (child.tagName !== "LI") return;

    // Separate nested lists inside this <li> from the item's own text
    let textPart = "";
    const nestedLists: string[] = [];

    child.childNodes.forEach((liChild) => {
      if (isElement(liChild) && (liChild.tagName === "UL" || liChild.tagName === "OL")) {
        nestedLists.push(convertList(liChild, liChild.tagName === "OL", depth + 1).trimEnd());
      } else {
        textPart += convertNode(liChild, depth + 1);
      }
    });

    const cleanText = textPart
      .replace(/\n+/g, " ")
      .replace(/[ \t]+/g, " ")
      .trim();

    const indent = "  ".repeat(depth);
    const bullet = ordered ? `${counter}. ` : "- ";
    if (ordered) counter++;

    if (cleanText) {
      items.push(`${indent}${bullet}${cleanText}`);
    }
    for (const nested of nestedLists) {
      if (nested.trim()) items.push(nested);
    }
  });

  if (items.length === 0) return "";
  return depth === 0 ? `\n\n${items.join("\n")}\n\n` : `\n${items.join("\n")}`;
}

function convertTable(el: HTMLElement): string {
  const rows: string[][] = [];
  el.querySelectorAll("tr").forEach((tr) => {
    const cells: string[] = [];
    tr.querySelectorAll("th, td").forEach((cell) => {
      const txt = convertChildren(cell).replace(/\n+/g, " ").replace(/\|/g, "\\|").trim();
      cells.push(txt);
    });
    if (cells.length > 0) rows.push(cells);
  });

  if (rows.length === 0) return "";
  const colCount = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => Array.from({ length: colCount }, (_, i) => r[i] || "");

  const header = `| ${pad(rows[0]).join(" | ")} |`;
  const sep = `| ${Array.from({ length: colCount }, () => "---").join(" | ")} |`;
  const body = rows.slice(1).map((r) => `| ${pad(r).join(" | ")} |`);
  return `\n\n${[header, sep, ...body].join("\n")}\n\n`;
}

function convertNode(node: Node, listDepth = 0): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return collapseSpaces(node.textContent || "");
  }

  if (!isElement(node)) return "";

  const tag = node.tagName;

  if (tag === "SCRIPT" || tag === "STYLE" || tag === "META" || tag === "LINK" || tag === "HEAD") {
    return "";
  }

  if (tag === "BR") return "\n";
  if (tag === "HR") return "\n\n---\n\n";

  // Video embeds
  if (tag === "IFRAME") {
    const src = node.getAttribute("src") || "";
    return src ? `\n\n[video: ${src}]\n\n` : "";
  }

  // Images
  if (tag === "IMG") {
    const src = node.getAttribute("src") || "";
    const alt = node.getAttribute("alt") || "Image";
    return src ? `\n\n![${alt}](${src})\n\n` : "";
  }

  // Headings
  if (/^H[1-6]$/.test(tag)) {
    const level = Math.min(4, Number(tag[1]));
    const inner = convertChildren(node, listDepth).replace(/\n+/g, " ").trim();
    if (!inner) return "";
    // Strip redundant outer **bold** inside headings
    const cleaned = inner.replace(/^\*\*(.*)\*\*$/, "$1").trim();
    return `\n\n${"#".repeat(level)} ${cleaned}\n\n`;
  }

  // Lists
  if (tag === "UL") return convertList(node, false, listDepth);
  if (tag === "OL") return convertList(node, true, listDepth);

  // Tables
  if (tag === "TABLE") return convertTable(node);

  // Blockquotes
  if (tag === "BLOCKQUOTE") {
    const inner = convertChildren(node, listDepth).trim();
    if (!inner) return "";
    const quoted = inner
      .split("\n")
      .map((line) => `> ${line.trim()}`)
      .join("\n");
    return `\n\n${quoted}\n\n`;
  }

  // Code blocks / inline code
  if (tag === "PRE") {
    const codeText = (node.textContent || "").trim();
    return codeText ? `\n\n\`\`\`\n${codeText}\n\`\`\`\n\n` : "";
  }
  if (tag === "CODE") {
    const inner = (node.textContent || "").trim();
    return inner ? `\`${inner}\`` : "";
  }

  // Links
  if (tag === "A") {
    const href = (node.getAttribute("href") || "").trim();
    const inner = convertChildren(node, listDepth).replace(/\n+/g, " ").trim();
    if (!inner) return "";
    if (!href || href.startsWith("javascript:")) return inner;
    if (inner === href) return `[${href}](${href})`;
    return `[${inner}](${href})`;
  }

  // Inline bold & italic
  if (tag === "STRONG" || (tag === "B" && !isGoogleDocsNormalWrapper(node))) {
    const inner = convertChildren(node, listDepth);
    return wrapInline(inner, "**");
  }
  if (tag === "EM" || tag === "I") {
    const inner = convertChildren(node, listDepth);
    return wrapInline(inner, "*");
  }

  // Spans with inline styles (Google Docs & Word rely heavily on <span style="font-weight:700">)
  if (tag === "SPAN" || tag === "FONT") {
    let inner = convertChildren(node, listDepth);
    if (!inner.trim()) return inner;
    const { bold, italic } = getInlineStyleWeight(node);
    if (italic) inner = wrapInline(inner, "*");
    if (bold) inner = wrapInline(inner, "**");
    return inner;
  }

  // Paragraphs & Divs
  if (tag === "P" || tag === "DIV" || tag === "SECTION" || tag === "ARTICLE") {
    const inner = convertChildren(node, listDepth).trim();
    if (!inner) return "";
    return `\n\n${inner}\n\n`;
  }

  return convertChildren(node, listDepth);
}

/**
 * Converts HTML clipboard content to clean Markdown.
 * Returns null if HTML contains no meaningful formatting beyond plain text.
 */
export function htmlToMarkdown(html: string): string | null {
  if (!html || !html.trim()) return null;

  // Only intercept when HTML actually has structural/formatting tags
  const hasRichTags =
    /<(strong|b|em|i|h[1-6]|ul|ol|li|a\s|blockquote|table|img|iframe|p|div|br)\b|font-weight\s*:\s*(bold|[6-9]00)|font-style\s*:\s*italic/i.test(
      html,
    );
  if (!hasRichTags) return null;

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");
    const raw = convertNode(doc.body, 0);

    const cleaned = raw
      // Normalize line endings
      .replace(/\r\n/g, "\n")
      // Remove leading/trailing whitespace on non-indented lines while keeping 2-space list indents
      .split("\n")
      .map((line) => {
        if (/^\s{2,}(- |\d+\.\s)/.test(line)) return line.trimEnd();
        return line.trim();
      })
      .join("\n")
      // Collapse 3+ blank lines to 2
      .replace(/\n{3,}/g, "\n\n")
      // Remove empty bold/italic artifacts
      .replace(/\*\*\s*\*\*/g, "")
      .trim();

    return cleaned || null;
  } catch {
    return null;
  }
}
