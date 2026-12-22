export const FORMS_VALIDATION_BUILDER_CSS = `.adlaire-filter-builder,
.adlaire-filter-rule {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  overflow-wrap: anywhere;
  gap: 10px;
  min-width: 0;
}

.adlaire-filter-rule > *,
.adlaire-filter-builder > * {
  min-width: 0;
}

.adlaire-filter-rule .adlaire-form-control {
  padding-inline: min(4%, 1rem);
}

.adlaire-filter-rule {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
  align-items: end;
  padding: 12px min(4%, 12px);
  background-color: var(--adlaire-surface-card);
  border: 1px solid var(--adlaire-surface-border);
  border-radius: var(--adlaire-radius-md);
}

`;
