// A list that only draws the rows in sight: a Sonos queue can hold tens of thousands of songs.
const ROW = 12;
class List {
  // text(item, index) -> [left, right]; open(index); more(): asked for when the end comes near
  constructor(el, { text, open, current = () => -1, more = () => {}, menu = () => {} }) {
    Object.assign(this, { el, text, open, current, more, menu, items: [], sel: new Set(), at: -1, anchor: 0 });
    this.space = document.createElement('div'); this.rows = document.createElement('div');
    this.space.className = 'space'; this.rows.className = 'rows';
    this.space.append(this.rows); el.append(this.space);
    this.thumb = el.parentElement.querySelector('.thumb');
    el.addEventListener('scroll', () => this.draw());
    new ResizeObserver(() => this.draw()).observe(el);
    // a press redraws the rows, and the browser sends no click or dblclick when the pressed element is gone:
    // so rows are found by position, and a double-click is a second press
    const row = e => { const i = Math.floor((e.clientY - this.space.getBoundingClientRect().top) / SCALE() / ROW); return i >= 0 && i < this.items.length ? i : -1; };
    el.addEventListener('mousedown', e => {
      const i = row(e);
      if (i < 0) { this.sel.clear(); this.draw(); return; }
      if (e.button === 2 && this.sel.has(i)) return;
      this.pick(i, e);
      if (e.button === 0 && e.detail === 2 && !e.shiftKey && !e.ctrlKey) this.open(i);
    });
    el.addEventListener('contextmenu', e => { e.preventDefault(); this.menu(row(e)); });
    el.addEventListener('keydown', e => this.key(e));
    this.thumb.addEventListener('pointerdown', e => {
      this.thumb.setPointerCapture(e.pointerId);
      const y0 = e.clientY, top0 = el.scrollTop, span = el.clientHeight - 18, z = SCALE();
      this.thumb.onpointermove = m => { el.scrollTop = top0 + (m.clientY - y0) / z / span * (el.scrollHeight - el.clientHeight); };
      this.thumb.onpointerup = this.thumb.onpointercancel = () => { this.thumb.onpointermove = null; };
    });
  }
  set(items, keep = false) {
    this.items = items;
    if (!keep) { this.sel.clear(); this.at = -1; this.anchor = 0; }
    this.space.style.height = items.length * ROW + 'px';
    if (!keep) this.el.scrollTop = 0;
    this.draw();
  }
  pick(i, { shiftKey = false, ctrlKey = false } = {}) {
    if (shiftKey) { this.sel.clear(); for (let k = Math.min(i, this.anchor); k <= Math.max(i, this.anchor); k++) this.sel.add(k); }
    else if (ctrlKey) { if (!this.sel.delete(i)) this.sel.add(i); this.anchor = i; }
    else { this.sel.clear(); this.sel.add(i); this.anchor = i; }
    this.at = i; this.draw();
  }
  all() { this.sel = new Set(this.items.keys()); this.draw(); }
  picked() { return [...this.sel].sort((a, b) => a - b); }
  show(i, middle = false) {
    const top = i * ROW, h = this.el.clientHeight;
    if (middle) this.el.scrollTop = top - h / 2;
    else if (top < this.el.scrollTop) this.el.scrollTop = top;
    else if (top + ROW > this.el.scrollTop + h) this.el.scrollTop = top + ROW - h;
  }
  key(e) {
    const page = Math.max(1, Math.floor(this.el.clientHeight / ROW) - 1);
    const step = { ArrowUp: -1, ArrowDown: 1, PageUp: -page, PageDown: page, Home: -Infinity, End: Infinity }[e.key];
    if (step !== undefined && this.items.length) { const i = Math.max(0, Math.min(this.items.length - 1, this.at + step)); this.pick(i, { shiftKey: e.shiftKey }); this.show(i); }
    else if (e.key === 'Enter' && this.at >= 0) this.open(this.at);
    else if (e.key === 'a' && e.ctrlKey) this.all();
    else return;
    e.preventDefault(); e.stopPropagation();
  }
  draw() {
    const { el, items } = this, h = el.clientHeight;
    const from = Math.max(0, Math.floor(el.scrollTop / ROW)), to = Math.min(items.length, from + Math.ceil(h / ROW) + 1), cur = this.current();
    this.rows.style.top = from * ROW + 'px';
    this.rows.replaceChildren(...items.slice(from, to).map((it, k) => {
      const i = from + k, row = document.createElement('div'), [a, b] = this.text(it, i);
      row.className = 'row' + (this.sel.has(i) ? ' sel' : '') + (i === cur ? ' cur' : ''); row.dataset.i = i;
      const l = document.createElement('span'), r = document.createElement('span'); l.textContent = l.title = a; r.textContent = b; row.append(l, r);
      return row;
    }));
    const span = el.scrollHeight - h;
    this.thumb.style.setProperty('--y', Math.round(span > 0 ? el.scrollTop / span * (h - 18) : 0) + 'px');
    if (to >= items.length - 20) this.more();
  }
}
