export const FORMS_VALIDATION_BUILDER_CSS = `.adlaire-filter-builder,
.adlaire-filter-rule {
  display: grid;
  gap: 10px;
  min-width: 0;
}

.adlaire-filter-builder > * {
  min-width: 0;
  max-width: 100%;
}

.adlaire-filter-rule {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
  align-items: end;
  padding: 12px;
  background-color: var(--adlaire-surface-card);
  border: 1px solid var(--adlaire-surface-border);
  border-radius: var(--adlaire-radius-md);
}

`;
