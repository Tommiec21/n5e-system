/**
 * WELCOME1: the small Markdown the guide pages are written in (docs/guide/*.md), to HTML. Pure.
 * "# " page title (returned, not printed), "## " and "### " headings, "- " bullets nested by two spaces,
 * paragraphs, **bold**. Text is escaped.
 */
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

/** @returns {{title: string, html: string, intro: string}} intro: the first paragraph, as text. */
export function guidePage(md) {
  const lines = String(md).replace(/\r/g, "").split("\n");
  let title = "", intro = "";
  const out = [];
  const stack = []; // open list depths
  const closeTo = depth => {
    while ( stack.length > depth ) { out.push("</li></ul>"); stack.pop(); }
  };
  let para = [];
  const flush = () => {
    if ( !para.length ) return;
    const text = para.join(" ");
    if ( !intro ) intro = text.replace(/\*\*/g, "");
    out.push(`<p>${inline(text)}</p>`);
    para = [];
  };
  for ( const raw of lines ) {
    const bullet = raw.match(/^( *)- (.*)$/);
    if ( bullet ) {
      flush();
      const depth = Math.floor(bullet[1].length / 2) + 1;
      if ( stack.length >= depth ) { closeTo(depth); out.push("</li><li>"); }
      else while ( stack.length < depth ) { out.push("<ul><li>"); stack.push(depth); }
      out.push(inline(bullet[2]));
      continue;
    }
    if ( !raw.trim() ) { flush(); continue; }
    const head = raw.match(/^(#{1,3}) (.*)$/);
    if ( head ) {
      flush(); closeTo(0);
      if ( head[1] === "#" ) title = head[2].trim();
      else out.push(`<h${head[1].length}>${inline(head[2].trim())}</h${head[1].length}>`);
      continue;
    }
    closeTo(0);
    para.push(raw.trim());
  }
  flush(); closeTo(0);
  return { title, html: out.join("").replace(/<li><\/li>/g, ""), intro };
}
