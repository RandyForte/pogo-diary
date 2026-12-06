// Chart colours (light mode; the app has no dark theme yet). From the dataviz reference palette:
// categorical slot 1 for the single series, recessive greys for chrome. Validated: blue passes band/chroma/3:1 on white.
export const CHART = {
  surface: '#ffffff',
  series: '#257de0',
  /** Series hue at ~10% opacity: area wash / highlighted period */
  seriesWash: 'rgba(37, 125, 224, 0.10)',
  /** Neutral wash for the de-emphasised (slowest) period */
  neutralWash: 'rgba(102, 102, 102, 0.10)',
  /** Lighter step of the series blue: marks with thinner data (a month mostly not covered by screenshots) */
  seriesPale: '#a8cdf5',
  textPrimary: '#191919',
  textSecondary: '#666666',
  grid: '#e7e7e7',
  axis: '#c2c2c2',
  font: '12px system-ui, -apple-system, "Segoe UI", sans-serif',
} as const
