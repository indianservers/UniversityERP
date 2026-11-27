# Offline Frontend Library Pack

Use these local files instead of CDN URLs when the ERP must run without internet.

## Core Analytics And Charts

| Library | Use | Local path |
|---|---|---|
| Chart.js | Standard dashboards, doughnut/bar/line charts | `vendor/js/chart.umd.js` |
| D3.js | Advanced custom visualizations, SVG intelligence maps | `vendor/js/d3.min.js` |
| Apache ECharts | Rich dashboards, heatmaps, timelines, gauge charts | `vendor/js/echarts.min.js` |

## Grids, Export, And Reports

| Library | Use | Local path |
|---|---|---|
| AG Grid Community | Professional data grids | `vendor/js/ag-grid-community.min.js` |
| AG Grid CSS | Base grid styles | `vendor/css/ag-grid.css` |
| AG Grid Quartz Theme | Modern grid theme | `vendor/css/ag-theme-quartz.css` |
| AG Grid Alpine Theme | Classic grid theme | `vendor/css/ag-theme-alpine.css` |
| SheetJS XLSX | Excel import/export | `vendor/js/xlsx.full.min.js` |
| jsPDF | PDF generation | `vendor/js/jspdf.umd.min.js` |
| jsPDF AutoTable | PDF tables | `vendor/js/jspdf.plugin.autotable.min.js` |
| html2pdf.js | Convert HTML report cards to PDF | `vendor/js/html2pdf.bundle.min.js` |
| html2canvas | Capture DOM to canvas/image | `vendor/js/html2canvas.min.js` |

## UI And Utilities

| Library | Use | Local path |
|---|---|---|
| jQuery | Legacy DOM helpers and old plugin compatibility | `vendor/js/jquery.min.js` |
| Bootstrap 5 JS | Modals, dropdowns, tabs, collapse | `vendor/js/bootstrap.bundle.min.js` |
| Bootstrap 5 CSS | Optional Bootstrap UI styles | `vendor/css/bootstrap.min.css` |
| Day.js | Dates, academic-year calculations | `vendor/js/dayjs.min.js` |
| Lodash | Collection utilities, grouping, sorting | `vendor/js/lodash.min.js` |
| SortableJS | Drag/drop lists, queue ordering | `vendor/js/Sortable.min.js` |
| interact.js | Drag, resize, smart layout builders | `vendor/js/interact.min.js` |

## Icons And Fonts

| Pack | Use | Local path |
|---|---|---|
| Phosphor Icons | Current ERP icon system | `vendor/icons/phosphor/` |
| Lucide Icons | SVG/icon-font backup pack | `vendor/icons/lucide/` |
| Inter Font | ERP body/UI font | `vendor/css/offline-fonts.css` |
| Outfit Font | Headings, premium cards | `vendor/css/offline-fonts.css` |

## Example CDN Replacements

```html
<!-- Fonts -->
<link rel="stylesheet" href="vendor/css/offline-fonts.css">

<!-- Chart.js -->
<script src="vendor/js/chart.umd.js"></script>

<!-- AG Grid -->
<link rel="stylesheet" href="vendor/css/ag-grid.css">
<link rel="stylesheet" href="vendor/css/ag-theme-quartz.css">
<script src="vendor/js/ag-grid-community.min.js"></script>

<!-- Phosphor Icons -->
<script src="vendor/icons/phosphor/index.js"></script>

<!-- Reports -->
<script src="vendor/js/xlsx.full.min.js"></script>
<script src="vendor/js/jspdf.umd.min.js"></script>
<script src="vendor/js/jspdf.plugin.autotable.min.js"></script>
<script src="vendor/js/html2pdf.bundle.min.js"></script>
```

## Notes

- Prefer loading only the libraries each page needs.
- `node_modules` is still useful for rebuilds, but `vendor/` is the offline runtime pack.
- Some PDF/export packages have transitive npm audit warnings. Avoid `npm audit fix --force` unless you are ready to regression-test PDF and Excel export pages.
