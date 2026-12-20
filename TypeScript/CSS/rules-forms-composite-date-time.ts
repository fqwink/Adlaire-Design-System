export const FORMS_COMPOSITE_DATE_TIME_CSS = `.adlaire-date-input,
.adlaire-time-input,
.adlaire-period-field {
  display: grid;
  gap: 8px;
}

.adlaire-date-range {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.adlaire-date-range > .adlaire-date-input {
  flex: 1 1 170px;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
}

.adlaire-date-range > .adlaire-date-input input {
  min-width: 0;
  max-width: 100%;
}

`;
