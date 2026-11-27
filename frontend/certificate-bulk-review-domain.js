export function filterBatchRows(
  rows,
  { query = "", scope = "all", status = "all" } = {},
) {
  const q = query.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (scope !== "selected" || r.selected) &&
      (!q || r.search.toLowerCase().includes(q)) &&
      (status === "all" ||
        (status === "ready" ? !r.errors.length : !!r.errors.length)),
  );
}
export function batchPage(rows, page = 0, size = 12) {
  const pages = Math.max(1, Math.ceil(rows.length / size)),
    current = Math.max(0, Math.min(page, pages - 1));
  return {
    rows: rows.slice(current * size, (current + 1) * size),
    page: current,
    pages,
    total: rows.length,
  };
}
