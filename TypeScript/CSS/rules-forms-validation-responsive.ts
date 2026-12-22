export const FORMS_VALIDATION_RESPONSIVE_CSS = `@media (max-width: 480px) {
  .adlaire-date-range {\n    display: grid;\n    grid-template-columns: minmax(0, 1fr);\n  }\n
  .adlaire-date-picker,
  .adlaire-date-picker > * {
    min-width: 0;
  }

  .adlaire-calendar-weekdays,
  .adlaire-calendar-grid {
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 2px;
  }

  .adlaire-calendar-day,
  .adlaire-calendar-weekday {
    padding-inline: 0;
    min-width: 0;
  }

  .adlaire-settings-row,
  .adlaire-filter-rule {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
}

`;
