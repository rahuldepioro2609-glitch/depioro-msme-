import { config } from "../config.js";
import { placesEnabled } from "../providers/places.js";
import { CITATION_DIRECTORIES } from "./citations.js";

export type LocalSeoPosture = {
  score: number;
  maxScore: number;
  controls: {
    geoGridMatrixEngine: boolean;
    fortyPointLocalSeoAudit: boolean;
    keywordIntentClusteringAndDiscovery: boolean;
    automatedRankTrackingAndAlerts: boolean;
    competitorRadarAndShareOfVoice: boolean;
    jsonLdSchemaAndStorefrontSeo: boolean;
    citationsAndNapConsistencyAudit: boolean;
    actionPlanAndThirtyDaySprint: boolean;
    executiveReportAndWhiteLabelExport: boolean;
    rbacAndCspExportHardening: boolean;
    livePlacesApiConfigured: boolean;
  };
  summary: {
    pillarsCount: number;
    auditChecksCount: number;
    citationDirectoriesCount: number;
    supportedGridSizes: readonly number[];
    reportExportFormats: readonly string[];
  };
  warnings: string[];
};

export function getLocalSeoPosture(): LocalSeoPosture {
  const livePlacesApiConfigured = placesEnabled();

  const controls = {
    geoGridMatrixEngine: true,
    fortyPointLocalSeoAudit: true,
    keywordIntentClusteringAndDiscovery: true,
    automatedRankTrackingAndAlerts: true,
    competitorRadarAndShareOfVoice: true,
    jsonLdSchemaAndStorefrontSeo: true,
    citationsAndNapConsistencyAudit: true,
    actionPlanAndThirtyDaySprint: true,
    executiveReportAndWhiteLabelExport: true,
    rbacAndCspExportHardening: true,
    livePlacesApiConfigured,
  };

  // Core built-in Stage 06 Local SEO controls = 90 points; live Google Places API = 10 points
  let score = 90;
  if (livePlacesApiConfigured) score += 10;

  const warnings: string[] = [];
  if (config.isProd && !livePlacesApiConfigured) {
    warnings.push(
      "GOOGLE_PLACES_API_KEY is not configured; Geo-Grid, Keyword Rank Check, and Competitor Radar will use deterministic sample mode until enabled.",
    );
  }

  return {
    score,
    maxScore: 100,
    controls,
    summary: {
      pillarsCount: 5,
      auditChecksCount: 40,
      citationDirectoriesCount: CITATION_DIRECTORIES.length,
      supportedGridSizes: [3, 5, 7],
      reportExportFormats: ["html", "md", "json"],
    },
    warnings,
  };
}
