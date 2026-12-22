import type { CssRuleFile } from "./rules-types.ts";

export const GRID_RULE_FILE: CssRuleFile = {
  path: "UI/grid.css",
  css: `/* Adlaire-Design grid utilities */
.adlaire-content-container,
.container,
.container-fluid {
  width: 100%;
  margin-right: auto;
  margin-left: auto;
  padding-right: var(--adlaire-layout-gutter-compact);
  padding-left: var(--adlaire-layout-gutter-compact);
}

.adlaire-content-container,
.container {
  max-width: var(--adlaire-layout-container);
}

.adlaire-grid-row,
.row {
  display: flex;
  flex-wrap: wrap;
  margin-right: -0.5rem;
  margin-left: -0.5rem;
}

.adlaire-grid-col,
.col {
  flex: 1;
  padding-right: 0.5rem;
  padding-left: 0.5rem;
}

.col-1 {
  flex: 0 0 8.333%;
  max-width: 8.333%;
}

.col-2 {
  flex: 0 0 16.666%;
  max-width: 16.666%;
}

.col-3 {
  flex: 0 0 25%;
  max-width: 25%;
}

.col-4 {
  flex: 0 0 33.333%;
  max-width: 33.333%;
}

.col-5 {
  flex: 0 0 41.666%;
  max-width: 41.666%;
}

.col-6 {
  flex: 0 0 50%;
  max-width: 50%;
}

.col-7 {
  flex: 0 0 58.333%;
  max-width: 58.333%;
}

.col-8 {
  flex: 0 0 66.666%;
  max-width: 66.666%;
}

.col-9 {
  flex: 0 0 75%;
  max-width: 75%;
}

.col-10 {
  flex: 0 0 83.333%;
  max-width: 83.333%;
}

.col-11 {
  flex: 0 0 91.666%;
  max-width: 91.666%;
}

.col-12 {
  flex: 0 0 100%;
  max-width: 100%;
}

.adlaire-grid,
.adlaire-section-grid {
  display: grid;
  gap: var(--adlaire-space-4);
}

.adlaire-grid-2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.adlaire-grid-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.adlaire-grid-4 {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.adlaire-grid > *,
.adlaire-section-grid > * {
  min-width: 0;
  overflow-wrap: anywhere;
}

.adlaire-grid-auto {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
}

.adlaire-grid-sidebar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, min(40%, var(--adlaire-layout-sidebar)));
  gap: var(--adlaire-layout-gap-compact);
  align-items: start;
}

.adlaire-grid-main {
  min-width: 0;
}

.adlaire-section-grid {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
}

.adlaire-dashboard-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
  gap: var(--adlaire-layout-gap-compact);
  align-items: stretch;
}

.adlaire-resource-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.65fr);
  gap: var(--adlaire-layout-gap);
  align-items: start;
}

.adlaire-editor-grid {
  display: grid;
  grid-template-columns: minmax(0, min(28%, 280px)) minmax(0, 1fr) minmax(0, min(28%, 300px));
  gap: var(--adlaire-layout-gap-compact);
  align-items: start;
}

.adlaire-grid-density-compact {
  gap: var(--adlaire-space-2);
}

.adlaire-grid-density-comfortable {
  gap: var(--adlaire-space-5);
}

@media (max-width: 768px) {
  .adlaire-grid-3,
  .adlaire-grid-4,
  .adlaire-grid-sidebar,
  .adlaire-resource-grid,
  .adlaire-editor-grid {
    grid-template-columns: 1fr;
  }

  .col-1,
  .col-2,
  .col-3,
  .col-4,
  .col-5,
  .col-6,
  .col-7,
  .col-8,
  .col-9,
  .col-10,
  .col-11,
  .col-12 {
    flex: 0 0 100%;
    max-width: 100%;
  }
}

@media (max-width: 480px) {
  .adlaire-grid,
  .adlaire-section-grid,
  .adlaire-grid-sidebar {
    gap: var(--adlaire-space-2);
  }

  .adlaire-grid-2 {
    grid-template-columns: 1fr;
  }
}

:is(.adlaire-grid-sidebar, .adlaire-resource-grid,
    .adlaire-editor-grid) {
  container: adlaire-grid / inline-size;
  min-width: 0;
  overflow-wrap: anywhere;
}

:is(.adlaire-grid-sidebar, .adlaire-resource-grid,
    .adlaire-editor-grid) > * {
  min-width: 0;
}

@container adlaire-grid (width < 48rem) {
  .adlaire-editor-grid > * {
    grid-column: 1 / -1;
  }
}

@container adlaire-grid (width < 36rem) {
  :is(.adlaire-grid-sidebar, .adlaire-resource-grid) > * {
    grid-column: 1 / -1;
  }
}
`,
} as const;
