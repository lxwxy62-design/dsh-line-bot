/**
 * Aggregated stylesheet exports (split into flat sibling modules in v1.1.6)
 */
import { TOKENS_CSS } from "./styles-tokens.js";
import { PRIMITIVES_CSS } from "./styles-primitives.js";
import { VIEWS_CSS } from "./styles-views.js";
import { RESPONSIVE_CSS } from "./styles-responsive.js";
import { SIDEBAR_SETTINGS_CSS, buildSidebarMarksCss } from "./styles-sidebar.js";

export const MAIN_SETTINGS_CSS = [
  TOKENS_CSS,
  PRIMITIVES_CSS,
  VIEWS_CSS,
  RESPONSIVE_CSS,
].join("\n");

export { SIDEBAR_SETTINGS_CSS, buildSidebarMarksCss };
