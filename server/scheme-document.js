export function emptyScheme() {
  return {
    format: "forge-scheme",
    schemaVersion: 1,
    document: { elements: [], lines: [], viewport: { x: 0, y: 0, zoom: 1 } },
  };
}

const owns = (object, keys) => object && typeof object === "object" && !Array.isArray(object)
  && Object.keys(object).every((key) => keys.includes(key));
const uuid = (value) => typeof value === "string"
  && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)
  && value !== "00000000-0000-0000-0000-000000000000";
const bounded = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const integer = (value, min, max) => Number.isInteger(value) && bounded(value, min, max);
const point = (value) => bounded(value?.x, -1_000_000, 1_000_000) && bounded(value?.y, -1_000_000, 1_000_000);
const label = (value, limit = 4096) => typeof value === "string" && Buffer.byteLength(value, "utf8") <= limit
  && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/u.test(value);
const color = (value) => value === undefined || ["red", "amber", "green", "teal", "blue", "violet"].includes(value);
const diagramKinds = ["rectangle", "ellipse", "diamond", "text", "line", "note", "checklist", "arrow"];
const invalid = (message) => Object.assign(new Error(message), { status: 400 });

export function validateScheme(value) {
  if (!owns(value, ["format", "schemaVersion", "document"]) || value.format !== "forge-scheme" || value.schemaVersion !== 1) {
    throw invalid("Unsupported Scheme document format");
  }
  const { document } = value;
  if (!owns(document, ["elements", "lines", "viewport", "groups"]) || !Array.isArray(document.elements)
    || (document.groups !== undefined && !Array.isArray(document.groups))
    || document.elements.length + (document.groups?.length ?? 0) > 500
    || !Array.isArray(document.lines) || document.lines.length > 1000
    || !owns(document.viewport, ["x", "y", "zoom"]) || !point(document.viewport) || !bounded(document.viewport.zoom, 0.05, 8)) {
    throw invalid("Invalid Scheme document");
  }
  if (Buffer.byteLength(JSON.stringify(document), "utf8") > 512 * 1024) {
    throw Object.assign(new Error("Scheme document exceeds 512 KiB"), { status: 413 });
  }
  const ids = new Set();
  function unique(id) {
    if (!uuid(id) || ids.has(id.toLowerCase())) return false;
    ids.add(id.toLowerCase());
    return true;
  }
  const elements = new Map(document.elements.filter(Boolean).map(element => [element.id, element.kind]));
  const endpoint = (id) => elements.has(id) && !["line", "arrow"].includes(elements.get(id));
  for (const element of document.elements) {
    const maxSize = element?.kind === "arrow" ? 2_000_024 : 2048;
    const maxLabel = ["note", "text"].includes(element?.kind) ? 256 * 1024 : 4096;
    if (!owns(element, ["id", "kind", "position", "width", "height", "text", "angle", "color", "arrow", "items"])
      || !unique(element.id) || !diagramKinds.includes(element.kind) || !color(element.color)
      || !owns(element.position, ["x", "y"]) || !point(element.position)
      || !integer(element.width, 16, maxSize) || !integer(element.height, 16, maxSize) || !label(element.text, maxLabel)
      || (element.angle !== undefined && (["arrow", "note", "checklist"].includes(element.kind) || !integer(element.angle, 0, 359)))) {
      throw invalid("Invalid or duplicate Scheme element");
    }
    const { arrow, items } = element;
    if ((element.kind === "arrow") !== (arrow !== undefined) || (arrow !== undefined && (
      !owns(arrow, ["kind", "points", "from", "to"]) || !["straight", "bezier"].includes(arrow.kind)
      || !Array.isArray(arrow.points) || arrow.points.length < 2 || arrow.points.length > 256
      || arrow.points.some(p => !owns(p, ["x", "y"]) || !point(p))
      || (arrow.from !== undefined && (!endpoint(arrow.from) || arrow.from === arrow.to))
      || (arrow.to !== undefined && !endpoint(arrow.to))))) throw invalid("Invalid Scheme arrow");
    if (items !== undefined && (element.kind !== "checklist" || !Array.isArray(items) || items.length > 100
      || items.some(item => !owns(item, ["id", "label", "done"]) || !unique(item.id)
        || !label(item.label) || typeof item.done !== "boolean"))) throw invalid("Invalid Scheme checklist");
  }
  const grouped = new Set();
  for (const group of document.groups ?? []) {
    if (!owns(group, ["id", "members", "label", "frame", "color"]) || !unique(group.id) || !color(group.color)
      || (group.label !== undefined && !label(group.label)) || !Array.isArray(group.members)
      || !owns(group.frame, ["position", "size"]) || !owns(group.frame.position, ["x", "y"]) || !point(group.frame.position)
      || !owns(group.frame.size, ["width", "height"]) || !bounded(group.frame.size.width, 16, 2_000_000)
      || !bounded(group.frame.size.height, 16, 2_000_000)) throw invalid("Invalid Scheme group");
    for (const member of group.members) {
      if (!elements.has(member) || grouped.has(member)) throw invalid("Invalid Scheme group membership");
      grouped.add(member);
    }
  }
  const pairs = new Set();
  for (const line of document.lines) {
    if (!owns(line, ["id", "from", "to", "route", "text", "sourcePort"]) || !unique(line.id)
      || (line.sourcePort !== undefined && line.sourcePort !== "text")
      || line.from === line.to || !endpoint(line.from) || !endpoint(line.to)
      || !["straight", "orthogonal"].includes(line.route) || !label(line.text)) throw invalid("Invalid Scheme connection");
    const pair = [line.from, line.to].sort().join(":");
    if (pairs.has(pair)) throw invalid("Duplicate Scheme connection");
    pairs.add(pair);
  }
  return value;
}
