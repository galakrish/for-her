import { LoveLanguageExperience } from "@/components/landing/LoveLanguageExperience";
import {
  buildBaseGlobalCatalogue,
  importAudit,
  loadManualTranslations,
} from "@/lib/language";
import {
  buildTranslationVerificationRecords,
  buildVerifiedIlyFlowerEntries,
} from "@/lib/three/phraseSource";
import { getProviderConfigurationSummaries } from "@/lib/translation";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const catalogue = buildBaseGlobalCatalogue();
  const providers = getProviderConfigurationSummaries();
  const manualEntries = loadManualTranslations();

  // Fill the lily STRICTLY with actual verified "I love you" translations —
  // never with language names or invented English fallbacks!
  const verifiedIlyEntries = buildVerifiedIlyFlowerEntries(
    catalogue.languages,
    manualEntries,
    "I love you"
  );
  const verificationRecords = buildTranslationVerificationRecords(
    catalogue.languages,
    manualEntries,
    undefined,
    "I love you"
  );

  return (
    <LoveLanguageExperience
      initialStats={{
        totalLanguages: catalogue.languages.length,
        technicalLanguages: importAudit.counts.technicalLanguageRecords,
        provisionalLanguages: importAudit.counts.unmatchedGeoLanguageCodes,
        distinctCountries: catalogue.countries.length,
        totalAssociations: importAudit.counts.geographicalAssociations,
        configuredProviderCount: providers.filter((p) => p.configured).length,
      }}
      initialFlowerEntries={verifiedIlyEntries}
      initialVerificationRecords={verificationRecords}
    />
  );
}
