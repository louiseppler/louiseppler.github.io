export type Point = { x: number; y: number };
export type Stroke = { id: number; points: Point[]; color: string; width: number; objectId: number | null };
export type NamedObject = { id: number; label: string; strokeIds: number[]; facing: 1 | -1; speedScale: number };

/** Keeps the editable line data behind the canvas, rather than only painted pixels. */
export class DrawingSurface {
  readonly strokes: Stroke[] = [];
  readonly objects: NamedObject[] = [];
  selectedObjectId: number | null = null;
  private nextStrokeId = 1;
  private nextObjectId = 1;
  private activeStroke: Stroke | null = null;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly context: CanvasRenderingContext2D) {}

  resize(): void {
    const bounds = this.canvas.getBoundingClientRect();
    const oldWidth = this.canvas.width / (window.devicePixelRatio || 1);
    const oldHeight = this.canvas.height / (window.devicePixelRatio || 1);
    const ratioX = oldWidth > 0 ? bounds.width / oldWidth : 1;
    const ratioY = oldHeight > 0 ? bounds.height / oldHeight : 1;
    if (oldWidth > 0 && oldHeight > 0) {
      this.strokes.forEach((stroke) => stroke.points.forEach((point) => { point.x *= ratioX; point.y *= ratioY; }));
    }
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(bounds.width * dpr);
    this.canvas.height = Math.round(bounds.height * dpr);
    this.context.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.context.lineCap = "round";
    this.context.lineJoin = "round";
    this.redraw();
  }

  begin(point: Point, color: string, width: number): void {
    this.activeStroke = { id: this.nextStrokeId++, points: [point], color, width, objectId: null };
    this.strokes.push(this.activeStroke);
    this.redraw();
  }

  continue(point: Point): void {
    if (!this.activeStroke) return;
    this.activeStroke.points.push(point);
    this.redraw();
  }

  end(): void { this.activeStroke = null; }

  eraseAt(point: Point, radius: number): boolean {
    const erased = this.strokes.filter((stroke) => stroke.points.some((linePoint) => Math.hypot(linePoint.x - point.x, linePoint.y - point.y) < radius + stroke.width));
    if (!erased.length) return false;
    const erasedIds = new Set(erased.map((stroke) => stroke.id));
    this.strokes.splice(0, this.strokes.length, ...this.strokes.filter((stroke) => !erasedIds.has(stroke.id)));
    this.objects.forEach((object) => { object.strokeIds = object.strokeIds.filter((id) => !erasedIds.has(id)); });
    this.removeEmptyObjects();
    this.redraw();
    return true;
  }

  nameRecentStrokes(label: string): NamedObject | null {
    const recent = this.strokes.filter((stroke) => stroke.objectId === null);
    if (!recent.length) return null;
    const object = { id: this.nextObjectId++, label, strokeIds: recent.map((stroke) => stroke.id), facing: 1 as const, speedScale: 1 };
    recent.forEach((stroke) => { stroke.objectId = object.id; });
    this.objects.push(object);
    this.selectedObjectId = object.id;
    this.redraw();
    return object;
  }

  clear(): void {
    this.strokes.length = 0;
    this.objects.length = 0;
    this.selectedObjectId = null;
    this.redraw();
  }

  selectObject(id: number | null): void { this.selectedObjectId = id; this.redraw(); }

  objectAt(point: Point): number | null {
    for (const object of [...this.objects].reverse()) {
      const box = this.objectBounds(object);
      if (point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom) return object.id;
    }
    return null;
  }

  objectCenter(id: number): Point | null {
    const object = this.objects.find((item) => item.id === id);
    if (!object) return null;
    const box = this.objectBounds(object);
    return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
  }

  moveObject(id: number, dx: number, dy: number): void {
    const object = this.objects.find((item) => item.id === id);
    if (!object) return;
    const strokeIds = new Set(object.strokeIds);
    this.strokes.filter((stroke) => strokeIds.has(stroke.id)).forEach((stroke) => {
      stroke.points.forEach((point) => { point.x += dx; point.y += dy; });
    });
    this.redraw();
  }

  rotateObject(id: number, radians: number): void {
    const center = this.objectCenter(id);
    const object = this.objects.find((item) => item.id === id);
    if (!center || !object) return;
    const ids = new Set(object.strokeIds);
    const cosine = Math.cos(radians);
    const sine = Math.sin(radians);
    this.strokes.filter((stroke) => ids.has(stroke.id)).forEach((stroke) => {
      stroke.points.forEach((point) => {
        const x = point.x - center.x;
        const y = point.y - center.y;
        point.x = center.x + x * cosine - y * sine;
        point.y = center.y + x * sine + y * cosine;
      });
    });
    this.redraw();
  }

  turnObjectAround(id: number): void {
    const center = this.objectCenter(id);
    const object = this.objects.find((item) => item.id === id);
    if (!center || !object) return;
    const ids = new Set(object.strokeIds);
    this.strokes.filter((stroke) => ids.has(stroke.id)).forEach((stroke) => {
      stroke.points.forEach((point) => { point.x = center.x - (point.x - center.x); });
    });
    object.facing = object.facing === 1 ? -1 : 1;
    this.redraw();
  }

  findObject(label: string): NamedObject | null {
    const normalized = label.trim().toLocaleLowerCase();
    return this.objects.find((object) => object.label.trim().toLocaleLowerCase() === normalized) ?? null;
  }

  setObjectSpeed(id: number, speed: "slow" | "fast"): void {
    const object = this.objects.find((item) => item.id === id);
    if (object) object.speedScale = speed === "slow" ? 0.4 : 2.2;
  }

  objectsOverlap(firstId: number, secondId: number): boolean {
    const first = this.objects.find((object) => object.id === firstId);
    const second = this.objects.find((object) => object.id === secondId);
    if (!first || !second) return false;
    const a = this.objectBounds(first);
    const b = this.objectBounds(second);
    return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
  }

  redraw(): void {
    const bounds = this.canvas.getBoundingClientRect();
    this.context.clearRect(0, 0, bounds.width, bounds.height);
    this.strokes.forEach((stroke) => {
      if (stroke.points.length === 0) return;
      this.context.beginPath();
      this.context.strokeStyle = stroke.color;
      this.context.lineWidth = stroke.width;
      this.context.moveTo(stroke.points[0]!.x, stroke.points[0]!.y);
      stroke.points.slice(1).forEach((point) => this.context.lineTo(point.x, point.y));
      if (stroke.points.length === 1) this.context.lineTo(stroke.points[0]!.x + 0.1, stroke.points[0]!.y + 0.1);
      this.context.stroke();
    });
    this.objects.forEach((object) => {
      const box = this.objectBounds(object);
      const selected = object.id === this.selectedObjectId;
      this.context.save();
      this.context.strokeStyle = selected ? "#d28f58" : "#82978a";
      this.context.fillStyle = selected ? "#a66c3d" : "#64796c";
      this.context.lineWidth = selected ? 1.7 : 1.2;
      this.context.setLineDash(selected ? [5, 4] : [3, 4]);
      this.context.strokeRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
      this.context.setLineDash([]);
      this.context.font = "11px sans-serif";
      this.context.textAlign = "center";
      this.context.textBaseline = "top";
      this.context.fillText(object.label, (box.left + box.right) / 2, box.bottom + 4);
      this.context.restore();
    });
  }

  private objectBounds(object: NamedObject): { left: number; top: number; right: number; bottom: number } {
    const ids = new Set(object.strokeIds);
    const points = this.strokes.filter((stroke) => ids.has(stroke.id)).flatMap((stroke) => stroke.points);
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    if (!points.length) return { left: 0, top: 0, right: 0, bottom: 0 };
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return { left: minX - 10, top: minY - 10, right: Math.max(minX + 10, maxX + 10), bottom: Math.max(minY + 10, maxY + 10) };
  }

  private removeEmptyObjects(): void {
    const activeIds = new Set(this.strokes.map((stroke) => stroke.id));
    for (let i = this.objects.length - 1; i >= 0; i--) {
      const object = this.objects[i]!;
      object.strokeIds = object.strokeIds.filter((id) => activeIds.has(id));
      if (object.strokeIds.length === 0) {
        if (this.selectedObjectId === object.id) this.selectedObjectId = null;
        this.objects.splice(i, 1);
      }
    }
  }
}
