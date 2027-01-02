/**
 * A note's text read as a few kinds of block, so a long note (an AI import can write thousands of characters)
 * reads as paragraphs and lists rather than one wall: blank lines split paragraphs, "- ", "* " or "• " start a
 * bullet, "1." or "1)" a numbered item, "# " a heading, and **double stars** mark bold. Anything else stays as typed
 * (line breaks inside a paragraph are kept). Rendering is plain Svelte text - nothing here becomes HTML.
 */
export interface Span {
  text: string;
  bold?: boolean;
}

export type NoteBlock =
  | { kind: "p"; spans: Span[] }
  | { kind: "h"; spans: Span[] }
  | { kind: "ul" | "ol"; items: Span[][] };

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d{1,3}[.)]\s+(.*)$/;
const HEADING = /^\s*#{1,6}\s+(.*)$/;

/** "a **b** c" as spans; an unpaired "**" stays as typed. */
export function spansOf(text: string): Span[] {
  const spans: Span[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > at) spans.push({ text: text.slice(at, m.index) });
    spans.push({ text: m[1], bold: true });
    at = m.index + m[0].length;
  }
  if (at < text.length) spans.push({ text: text.slice(at) });
  return spans;
}

export function noteBlocks(text: string): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: "p", spans: spansOf(para.join("\n")) });
    para = [];
  };
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) { flush(); continue; }
    const h = HEADING.exec(line);
    const b = BULLET.exec(line);
    const n = b ? null : NUMBERED.exec(line);
    if (h) { flush(); blocks.push({ kind: "h", spans: spansOf(h[1]) }); continue; }
    if (b || n) {
      flush();
      const kind = b ? "ul" : "ol";
      const last = blocks[blocks.length - 1];
      const item = spansOf((b ?? n)![1]);
      if (last && last.kind === kind) last.items.push(item);
      else blocks.push({ kind, items: [item] });
      continue;
    }
    // A line right under a list item with no marker of its own is that item going on.
    const last = blocks[blocks.length - 1];
    if (!para.length && last && (last.kind === "ul" || last.kind === "ol") && /^\s{2,}/.test(raw)) {
      last.items[last.items.length - 1].push({ text: " " }, ...spansOf(line.trim()));
      continue;
    }
    para.push(line);
  }
  flush();
  return blocks;
}
