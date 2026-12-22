import type { CssRuleFile } from "./rules-types.ts";

export const LAYOUT_RULE_FILE: CssRuleFile = {
  path: "UI/layout.css",
  css: `/* Adlaire-Design public layout */
.adlaire-container {
  max-width: var(--adlaire-layout-container);
  margin-right: auto;
  margin-left: auto;
  padding-right: var(--adlaire-layout-gutter);
  padding-left: var(--adlaire-layout-gutter);
}

.adlaire-container-narrow,
.adlaire-container-wide {
  width: 100%;
  margin-right: auto;
  margin-left: auto;
  padding-right: var(--adlaire-layout-gutter);
  padding-left: var(--adlaire-layout-gutter);
}

.adlaire-container-narrow {
  max-width: var(--adlaire-layout-container-narrow);
}

.adlaire-container-wide {
  max-width: var(--adlaire-layout-container-wide);
}

.adlaire-stack,
.adlaire-stack-compact,
.adlaire-stack-loose {
  display: grid;
}

.adlaire-stack {
  gap: var(--adlaire-space-4);
}

.adlaire-stack-compact {
  gap: var(--adlaire-space-2);
}

.adlaire-stack-loose {
  gap: var(--adlaire-space-6);
}

.adlaire-cluster {
  display: flex;
  flex-wrap: wrap;
  gap: var(--adlaire-space-2);
  align-items: center;
}

.adlaire-split {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--adlaire-space-4);
  align-items: center;
}

.adlaire-center {
  box-sizing: content-box;
  max-width: 72ch;
  margin-right: auto;
  margin-left: auto;
}

.adlaire-public-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, min(40%, var(--adlaire-layout-sidebar)));
  gap: var(--adlaire-layout-gap);
  align-items: start;
}

.adlaire-public-main {
  min-width: 0;
}

.adlaire-public-sidebar {
  width: 100%;
  min-width: 0;
}

.adlaire-layout-frame {
  display: grid;
  min-height: 100vh;
  background-color: var(--adlaire-surface-page);
  color: var(--adlaire-surface-text);
}

.adlaire-layout-header,
.adlaire-layout-footer {
  display: flex;
  flex-wrap: wrap;
  gap: var(--adlaire-space-3);
  align-items: center;
  justify-content: space-between;
  padding: var(--adlaire-space-4) var(--adlaire-layout-gutter);
  background-color: var(--adlaire-surface-card);
  border-color: var(--adlaire-surface-border);
}

.adlaire-layout-header {
  border-bottom: 1px solid var(--adlaire-surface-border);
}

.adlaire-layout-footer {
  border-top: 1px solid var(--adlaire-surface-border);
}

.adlaire-layout-body {
  display: grid;
  gap: var(--adlaire-layout-gap);
  min-width: 0;
  padding: var(--adlaire-layout-gutter);
}

.adlaire-layout-region {
  min-width: 0;
}

.adlaire-layout-sticky {
  position: sticky;
  top: var(--adlaire-space-4);
  align-self: start;
}

.adlaire-layout-scroll {
  min-height: 0;
  overflow: auto;
}

.adlaire-master-detail-layout {
  display: grid;
  grid-template-columns: minmax(0, min(40%, 320px)) minmax(0, 1fr);
  gap: var(--adlaire-layout-gap-compact);
  align-items: start;
}

.adlaire-workbench-layout {
  display: grid;
  grid-template-columns: minmax(0, min(27%, 280px)) minmax(0, 1fr) minmax(0, min(28%, 320px));
  gap: var(--adlaire-layout-gap-compact);
  align-items: start;
}

@media (max-width: 1024px) {
  .adlaire-public-layout {
    grid-template-columns: minmax(0, 1fr) minmax(0, min(40%, var(--adlaire-layout-sidebar-compact)));
    gap: var(--adlaire-layout-gap-compact);
  }

  .adlaire-workbench-layout {
    grid-template-columns: minmax(0, min(35%, 260px)) minmax(0, 1fr);
  }
}

@media (max-width: 768px) {
  .adlaire-split {
    grid-template-columns: 1fr;
  }

  .adlaire-public-layout,
  .adlaire-master-detail-layout,
  .adlaire-workbench-layout {
    grid-template-columns: 1fr;
  }

  .adlaire-layout-sticky {
    position: static;
  }
}

@media (max-width: 480px) {
  .adlaire-container,
  .adlaire-container-narrow,
  .adlaire-container-wide {
    padding-right: 16px;
    padding-left: 16px;
  }

  .adlaire-public-layout {
    gap: var(--adlaire-space-5);
  }
}

.adlaire-app-shell {
  display: grid;
  grid-template-columns: minmax(0, min(40%, 280px)) minmax(0, 1fr);
  min-height: 100vh;
  background-color: var(--adlaire-surface-page);
}

.adlaire-app-sidebar {
  min-width: 0;
  padding: 20px;
  background-color: var(--adlaire-surface-card);
  border-right: 1px solid var(--adlaire-surface-border);
}

.adlaire-app-main {
  min-width: 0;
  padding: 24px;
}

.adlaire-sidebar-collapsed {
  grid-template-columns: var(--adlaire-layout-sidebar-collapsed) minmax(0, 1fr);
}

.adlaire-split-pane {
  display: grid;
  grid-template-columns: minmax(0, clamp(20%, var(--adlaire-pane-ratio, 50%), 80%)) 8px minmax(0, 1fr);
  min-height: 320px;
}

.adlaire-pane {
  min-width: 0;
  overflow: auto;
  padding: 16px;
  background-color: var(--adlaire-surface-card);
  border: 1px solid var(--adlaire-surface-border);
}

.adlaire-pane-resize-handle {
  touch-action: none;
  min-width: 8px;
  background-color: var(--adlaire-surface-border);
  cursor: col-resize;
}

.adlaire-pane-resize-handle:focus-visible {
  box-shadow: var(--adlaire-shadow-focus-ring);
  outline: 0;
}

.adlaire-pane-collapsed {
  display: none;
}

.adlaire-split-pane-collapsed {
  grid-template-columns: minmax(0, 1fr);
}

.adlaire-mobile-stack {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--adlaire-space-3);
}

.adlaire-mobile-action-bar {
  display: flex;
  flex-wrap: wrap;
  gap: var(--adlaire-space-2);
  align-items: center;
  justify-content: flex-end;
}

@media (max-width: 768px) {
  .adlaire-app-shell {
    grid-template-columns: 1fr;
  }

  .adlaire-app-shell.adlaire-sidebar-collapsed > .adlaire-app-sidebar {
    display: none;
  }

  .adlaire-app-sidebar {
    border-right: 0;
    border-bottom: 1px solid var(--adlaire-surface-border);
  }

  .adlaire-split-pane {
    grid-template-columns: 1fr;
  }

  .adlaire-mobile-action-bar {
    justify-content: stretch;
  }

  .adlaire-mobile-action-bar > * {
    flex: 1 1 140px;
  }

  .adlaire-pane-resize-handle {
    display: none;
  }
}

:is(.adlaire-public-layout, .adlaire-master-detail-layout, .adlaire-app-shell,
    .adlaire-workbench-layout) {
  container: adlaire-layout / inline-size;
  min-width: 0;
  overflow-wrap: anywhere;
}

:is(.adlaire-public-layout, .adlaire-master-detail-layout, .adlaire-app-shell,
    .adlaire-workbench-layout) > * {
  min-width: 0;
}

@container adlaire-layout (width < 48rem) {
  .adlaire-workbench-layout > * {
    grid-column: 1 / -1;
  }

  .adlaire-workbench-layout > .adlaire-layout-sticky {
    position: static;
  }
}

@container adlaire-layout (width < 36rem) {
  :is(.adlaire-public-layout, .adlaire-master-detail-layout, .adlaire-app-shell) > * {
    grid-column: 1 / -1;
  }

  .adlaire-app-main,
  .adlaire-app-sidebar {
    padding-inline: min(5%, 20px);
  }
}
`,
} as const;
