export const WYSIWYG_BLOCKS_TYPES_CSS =
  `.adlaire-wysiwyg-block-heading .adlaire-wysiwyg-block-content {
  color: var(--adlaire-surface-accent-strong);
  font-weight: 700;
}

.adlaire-wysiwyg-block-paragraph .adlaire-wysiwyg-block-content {
  color: var(--adlaire-surface-text);
}

.adlaire-wysiwyg-block-list .adlaire-wysiwyg-block-content,
.adlaire-wysiwyg-block-checklist .adlaire-wysiwyg-block-content {
  padding-left: 18px;
}

.adlaire-wysiwyg-block-checklist input[type="checkbox"] {
  margin-right: 8px;
  accent-color: var(--adlaire-surface-accent);
}

.adlaire-wysiwyg-block-quote {
  border-left: 4px solid var(--adlaire-surface-accent);
}

.adlaire-wysiwyg-block-code {
  background-color: var(--adlaire-status-dark);
  color: var(--adlaire-surface-card);
}

.adlaire-wysiwyg-block-code .adlaire-wysiwyg-block-content {
  overflow-x: auto;
  font-family: "Courier New", monospace;
}

.adlaire-wysiwyg-block-image {
  background-color: var(--adlaire-surface-soft);
}

.adlaire-wysiwyg-block-image img {
  display: block;
  max-width: 100%;
  border-radius: var(--adlaire-radius-md);
}

.adlaire-wysiwyg-block-divider {
  min-height: 1px;
  padding: 0;
  background-color: var(--adlaire-surface-border);
}

.adlaire-wysiwyg-block-callout {
  background-color: var(--adlaire-alert-info-bg);
  border-color: var(--adlaire-alert-info-border);
  color: var(--adlaire-alert-info-text);
}

.adlaire-wysiwyg-block-label {
  display: inline-flex;
  width: fit-content;
  max-inline-size: 100%;
  min-inline-size: 0;
  box-sizing: border-box;
  overflow-wrap: anywhere;
  align-items: center;
  padding: 6px 10px;
  background-color: var(--adlaire-surface-soft);
  border-color: var(--adlaire-surface-accent);
  color: var(--adlaire-surface-accent-strong);
  font-weight: 700;
}

.adlaire-wysiwyg-block-progress {
  background-color: var(--adlaire-surface-soft);
}

.adlaire-wysiwyg-block-progress .adlaire-wysiwyg-block-content {
  display: grid;
  gap: 8px;
}

/* Editor UI state classes */
`;
