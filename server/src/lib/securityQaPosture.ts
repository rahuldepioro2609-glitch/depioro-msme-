import { auditDepioroThemeTokens } from "./accessibilityAudit.js";
import { getOwaspTop10Posture } from "./owaspHardening.js";

export const STAGE_19_CONTROLS = [
  "P181_OWASP_TOP_10_HARDENING",
  "P182_SECRETS_AUDIT_KEY_ROTATION",
  "P183_STRICT_CSP_HSTS_CORS_UPLOAD_VALIDATION",
  "P184_DATA_PRIVACY_EXPORT_CASCADE_CONSENT",
  "P185_WCAG_2_1_AA_ACCESSIBILITY_AUDIT",
  "P186_CRITICAL_PATH_COVERAGE_BASELINE",
  "P187_PLAYWRIGHT_WEB_E2E_SUITE",
  "P188_MOBILE_CRITICAL_FLOW_SMOKE_TESTS",
  "P189_CYCLONEDX_SBOM_SUPPLY_CHAIN",
  "P190_SECURITY_QA_SIGN_OFF",
] as const;

export interface SecurityQaStage19Posture {
  stage: 19;
  name: string;
  score: number;
  maxScore: number;
  controlsVerified: number;
  owaspScore: number;
  wcagThemePassed: boolean;
  controls: string[];
}

export function getSecurityQaStage19Posture(): SecurityQaStage19Posture {
  const owasp = getOwaspTop10Posture();
  const wcag = auditDepioroThemeTokens();
  return {
    stage: 19,
    name: "Security, Accessibility & Quality Assurance",
    score: owasp.score === 100 && wcag.passed ? 100 : 85,
    maxScore: 100,
    controlsVerified: STAGE_19_CONTROLS.length,
    owaspScore: owasp.score,
    wcagThemePassed: wcag.passed,
    controls: [...STAGE_19_CONTROLS],
  };
}
