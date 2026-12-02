/**
 * Elysium Vault — Design Tokens
 *
 * Typed, dependency-free tokens for the frontend redesign.
 * Single source of truth for colour, type, spacing, radius, motion and
 * chart values. The stylesheet in ../style.css mirrors these values in
 * its @theme block; keep the two in sync when either changes.
 *
 * No runtime dependencies. No wagmi / viem / data fetching here.
 * Import only: `import { tokens, colors } from "./design-system/tokens"`.
 */

export const colors = {
  /** Page background — near-black, green-black, never pure #000. */
  bg: "#070A09",
  bgRaised: "#0B100F",
  /** Panel surfaces. */
  panel: "#101713",
  panelRaised: "#141E1A",
  panelSunken: "#0C1210",
  /** 1px hairlines and dividers. */
  line: "#26372F",
  lineStrong: "#33473D",
  lineFaint: "#1D2B25",
  /** Sole accent. Use sparingly: active states, primary actions, key data. */
  mint: "#83E8BD",
  mintDim: "#5FC79B",
  mintDeep: "#2E6B50",
  mintTint: "#29493C",
  mintWash: "#122019",
  /** Text. */
  ink: "#E7F1EC",
  inkSecondary: "#C3D2C9",
  muted: "#9BB1A6",
  faint: "#6E8378",
  /** Semantic — restrained, never neon. */
  success: "#83E8BD",
  successBg: "#122019",
  warn: "#D9B96A",
  warnInk: "#EED6AB",
  warnBg: "#292117",
  danger: "#E08A7A",
  dangerInk: "#F0B4A8",
  dangerBg: "#2A1714",
  info: "#9BB1A6",
  /** Chart / data-viz. */
  chartLine: "#83E8BD",
  chartFill: "#29493C",
  chartGrid: "#1D2B25",
  chartAxis: "#8FA49A",
  chartSecondary: "#5A7267",
} as const;

export type ColorName = keyof typeof colors;

export const radii = {
  none: "0px",
  sm: "5px",
  /** Default control / card radius. */
  md: "7px",
  lg: "9px",
  /** Reserved for the brand mark and tiny dots only. */
  full: "999px",
} as const;

export const spacing = {
  /** 8pt base scale. Generous vertical rhythm is intentional. */
  xs: "4px",
  sm: "8px",
  md: "12px",
  lg: "16px",
  xl: "24px",
  xxl: "32px",
  xxxl: "48px",
  section: "64px",
  /** Layout. */
  pagePaddingDesktop: "32px",
  pagePaddingMobile: "16px",
  sidebarWidth: "248px",
  topbarHeight: "64px",
  maxContentWidth: "1180px",
} as const;

export const typography = {
  fontSans: "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  fontMono:
    "ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace",
  /** Display / page headings. Tight tracking, no bold display faces. */
  display: {
    size: "34px",
    lineHeight: "40px",
    letterSpacing: "-0.05em",
    weight: 600,
  },
  h1: { size: "28px", lineHeight: "34px", letterSpacing: "-0.04em", weight: 600 },
  h2: { size: "20px", lineHeight: "26px", letterSpacing: "-0.03em", weight: 600 },
  h3: { size: "16px", lineHeight: "22px", letterSpacing: "-0.02em", weight: 600 },
  body: { size: "15px", lineHeight: "24px", letterSpacing: "-0.01em", weight: 400 },
  bodySmall: { size: "14px", lineHeight: "21px", letterSpacing: "-0.01em", weight: 400 },
  caption: { size: "12px", lineHeight: "16px", letterSpacing: "0.01em", weight: 500 },
  eyebrow: {
    size: "11px",
    lineHeight: "16px",
    letterSpacing: "0.12em",
    weight: 600,
    uppercase: true as const,
  },
  /** Financial data: always tabular numerals. */
  dataLarge: { size: "28px", lineHeight: "32px", letterSpacing: "-0.03em", weight: 600 },
  data: { size: "15px", lineHeight: "20px", letterSpacing: "-0.01em", weight: 500 },
  dataSmall: { size: "13px", lineHeight: "18px", letterSpacing: "0em", weight: 500 },
  mono: { size: "12px", lineHeight: "16px", letterSpacing: "0em", weight: 400 },
} as const;

export const breakpoints = {
  /** Sidebar collapses to drawer / bottom nav below this width. */
  desktop: 1100,
  tablet: 760,
  mobile: 430,
} as const;

export const breakpointsPx = {
  desktop: "1100px",
  tablet: "760px",
  mobile: "430px",
} as const;

export const motion = {
  fast: "120ms",
  base: "150ms",
  slow: "220ms",
  easing: "cubic-bezier(0.2, 0, 0, 1)",
  /** Only these properties animate. Never animate layout-affecting properties. */
  allowed: ["opacity", "transform", "background-color", "border-color", "color"],
} as const;

export const shadows = {
  /** Minimal. No glow, no coloured shadows, no large diffuse shadows. */
  none: "none",
  sm: "0 1px 2px rgba(0, 0, 0, 0.35)",
  md: "0 4px 16px rgba(0, 0, 0, 0.35)",
  dialog: "0 16px 48px rgba(0, 0, 0, 0.55)",
} as const;

export const chart = {
  stroke: colors.chartLine,
  fill: colors.chartFill,
  grid: colors.chartGrid,
  axis: colors.chartAxis,
  axisFontSize: 11,
  secondary: colors.chartSecondary,
  strokeWidth: 1.5,
  dotRadius: 0,
  /** Recharts margin used by every chart panel. */
  margin: { top: 8, right: 8, bottom: 0, left: 0 },
} as const;

export const zIndex = {
  topbar: 40,
  sidebar: 50,
  drawer: 60,
  dialog: 80,
  toast: 90,
} as const;

/** One object for consumers that want the whole system at once. */
export const tokens = {
  colors,
  radii,
  spacing,
  typography,
  breakpoints,
  breakpointsPx,
  motion,
  shadows,
  chart,
  zIndex,
} as const;

export type Tokens = typeof tokens;
export default tokens;
