import { scenario01InitialLoad } from './01-initial-load.mjs';
import { scenario02IndustrySourceWorktype } from './02-industry-source-worktype.mjs';
import { scenario03VariationAndKyt } from './03-variation-and-kyt.mjs';
import { scenario04SearchAndPagination } from './04-search-and-pagination.mjs';
import { scenario05SeasonalAndI18n } from './05-seasonal-and-i18n.mjs';
import { scenario06SiteInfoLogoPresets } from './06-site-info-logo-presets.mjs';
import { scenario07TogglesAndAppendix } from './07-toggles-and-appendix.mjs';
import { scenario08InlineEditAndGuard } from './08-inline-edit-and-guard.mjs';
import { scenario09DrawerAndFormats } from './09-drawer-and-formats.mjs';
import { scenario10ExportsPrintClipboard } from './10-exports-print-clipboard.mjs';
import { scenario11ResponsiveMobile } from './11-responsive-mobile.mjs';
import { scenario12DeeplinkAndSubpath } from './12-deeplink-and-subpath.mjs';
import { scenario13TbmEvidenceSheet } from './13-tbm-evidence-sheet.mjs';
import { scenario14EducationHistory } from './14-education-history.mjs';
import { scenario15WeeklyPackage } from './15-weekly-package.mjs';

/**
 * Modular daily E2E scenario registry covering 100% of implemented features.
 * When adding a new feature to the app, append a new scenario file here
 * (Step F in docs/e2e-audit-guide.md) to prevent regressions automatically.
 */
export const DAILY_SCENARIOS = [
  scenario01InitialLoad,
  scenario02IndustrySourceWorktype,
  scenario03VariationAndKyt,
  scenario04SearchAndPagination,
  scenario05SeasonalAndI18n,
  scenario06SiteInfoLogoPresets,
  scenario07TogglesAndAppendix,
  scenario08InlineEditAndGuard,
  scenario09DrawerAndFormats,
  scenario10ExportsPrintClipboard,
  scenario11ResponsiveMobile,
  scenario12DeeplinkAndSubpath,
  scenario13TbmEvidenceSheet,
  scenario14EducationHistory,
  scenario15WeeklyPackage,
];
