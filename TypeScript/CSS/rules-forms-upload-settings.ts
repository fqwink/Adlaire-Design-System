export const FORMS_UPLOAD_SETTINGS_CSS = `.adlaire-settings-form,
.adlaire-settings-group,
.adlaire-settings-row {
  display: grid;
  gap: 12px;
}

.adlaire-settings-group {
  padding: 16px;
  background-color: var(--adlaire-surface-card);
  border: 1px solid var(--adlaire-surface-border);
  border-radius: var(--adlaire-radius-md);
}

.adlaire-settings-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  overflow-wrap: anywhere;
  align-items: center;
}

.adlaire-settings-row > * {
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
}

.adlaire-settings-row > :first-child {
  flex: 1 1 10rem;
}

`;
