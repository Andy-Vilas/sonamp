// A small XML reader: enough for what Sonos speakers send (no DTDs, no namespaces resolved).
const NAMED = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

const unescape = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e) => {
  if (e[0] !== '#') return NAMED[e] ?? all;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n <= 0x10ffff ? String.fromCodePoint(n) : all;
});
const escape = s => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);

// -> { name, attrs, children, text }; names lose their prefix (dc:title -> title)
function parse(src) {
  const root = { name: '', attrs: {}, children: [], text: '' };
  const stack = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (let m; (m = re.exec(src));) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2]) { if (stack.length > 1) stack.pop(); }
    else if (m[3]) {
      const node = { name: m[3].replace(/^.*:/, ''), attrs: {}, children: [], text: '' };
      for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) node.attrs[a[1]] = unescape(a[2] ?? a[3]);
      top.children.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[6]) top.text += unescape(m[6]);
  }
  return root;
}
function* walk(node) { for (const c of node.children) { yield c; yield* walk(c); } }
const all = (node, name) => [...walk(node)].filter(n => n.name === name);
const find = (node, name) => { for (const n of walk(node)) if (n.name === name) return n; return null; };
const text = (node, name) => find(node, name)?.text ?? '';

module.exports = { parse, escape, unescape, all, find, text };
