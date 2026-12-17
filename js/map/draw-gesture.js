// Drawing on the map for the Research views that need a line (Cross-section) or a box (Analyze an area). A drag on a
// map normally pans it, so drawing is a mode the view's button turns on: while it is on, pressing and dragging draws
// (mouse, pen or one finger) and the map doesn't pan; two separate clicks or taps work too. Zooming still works (wheel,
// the + and - buttons, two fingers: a second finger drops the half-drawn shape). Escape or the button again cancels.
const MOVE_PX = 8;   // a press that moves less than this is a click

export class DrawGesture {
  constructor(map) {
    this.map = map; this.on = false;
    this.el = map.getContainer();
    this.down = (e) => this.onDown(e);
    this.move = (e) => this.onMove(e);
    this.up = (e) => this.onUp(e);
    this.cancelPress = (e) => { this.touches.delete(e.pointerId); };
    this.eat = (e) => { if (!e.target.closest?.('.leaflet-control')) e.stopPropagation(); };   // no quake cards while drawing
    this.key = (e) => { if (e.key === 'Escape') this.stop(true); };
  }

  // o: {onFirst(a), onPreview(a, b), onDone(a, b), onStop(cancelled)}; a and b are L.LatLng
  start(o) {
    if (this.on) this.stop(true);
    this.o = o; this.on = true; this.a = null; this.press = null; this.touches = new Set();
    const m = this.map;
    this.was = { drag: m.dragging.enabled(), box: m.boxZoom.enabled(), dbl: m.doubleClickZoom.enabled() };
    m.dragging.disable(); m.boxZoom.disable(); m.doubleClickZoom.disable();
    this.el.classList.add('map-drawing');
    this.el.addEventListener('pointerdown', this.down, true);
    this.el.addEventListener('pointermove', this.move);
    this.el.addEventListener('click', this.eat, true);
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.cancelPress);
    document.addEventListener('keydown', this.key);
  }

  stop(cancelled = false) {
    if (!this.on) return;
    this.on = false;
    const m = this.map;
    if (this.was.drag) m.dragging.enable();
    if (this.was.box) m.boxZoom.enable();
    if (this.was.dbl) m.doubleClickZoom.enable();
    this.el.classList.remove('map-drawing');
    this.el.removeEventListener('pointerdown', this.down, true);
    this.el.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    window.removeEventListener('pointercancel', this.cancelPress);
    document.removeEventListener('keydown', this.key);
    // the click that ends a drawing comes after pointerup: keep eating it for a moment
    setTimeout(() => this.el.removeEventListener('click', this.eat, true), 0);
    const o = this.o; this.o = null;
    o?.onStop?.(cancelled);
  }

  at(e) { return this.map.mouseEventToLatLng(e); }

  onDown(e) {
    if (e.target.closest?.('.leaflet-control')) return;          // the zoom buttons and the like still work
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.touches.add(e.pointerId);
    if (this.touches.size > 1) {                                   // two fingers: a pinch zoom, not a drawing
      this.press = null;
      if (this.a && !this.fixed) this.a = null;
      return;
    }
    e.preventDefault();
    const p = { x: e.clientX, y: e.clientY, id: e.pointerId, ll: this.at(e) };
    if (!this.a) { this.a = p.ll; this.fixed = false; this.o.onPreview?.(this.a, this.a); }
    this.press = p;
  }

  onMove(e) {
    if (!this.a || (this.press && e.pointerId !== this.press.id) || this.touches.size > 1) return;
    this.o.onPreview?.(this.a, this.at(e));
  }

  onUp(e) {
    this.touches.delete(e.pointerId);
    const p = this.press;
    if (!p || p.id !== e.pointerId) return;
    this.press = null;
    const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_PX;
    const r = this.el.getBoundingClientRect();
    const ll = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom ? this.at(e) : null;
    if (!this.fixed && moved && ll) return this.finish(this.a, ll);       // a drag: done
    if (!this.fixed) { this.fixed = true; this.o.onFirst?.(this.a); return; }   // a click: the first point
    if (ll) this.finish(this.a, ll);                                      // the second click
  }

  finish(a, b) {
    const done = this.o.onDone;
    this.stop(false);
    done?.(a, b);
  }
}
