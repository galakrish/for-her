import { AwsTranslateProvider } from "./providers/aws-translate";
import { AzureTranslatorProvider } from "./providers/azure-translator";
import { GoogleCloudTranslationProvider } from "./providers/google-cloud";
import type { ProviderConfigurationSummary, TranslationProvider } from "./types";

const globalRegistry = globalThis as typeof globalThis & {
  __mllTranslationProviders?: Map<string, TranslationProvider>;
};

function getProviderMap(): Map<string, TranslationProvider> {
  if (!globalRegistry.__mllTranslationProviders) {
    const map = new Map<string, TranslationProvider>();
    const defaults: TranslationProvider[] = [
      new GoogleCloudTranslationProvider(),
      new AzureTranslatorProvider(),
      new AwsTranslateProvider(),
    ];
    for (const p of defaults) {
      map.set(p.id, p);
    }
    globalRegistry.__mllTranslationProviders = map;
  }
  return globalRegistry.__mllTranslationProviders;
}

export function registerTranslationProvider(provider: TranslationProvider): void {
  getProviderMap().set(provider.id, provider);
}

export function unregisterTranslationProvider(providerId: string): boolean {
  return getProviderMap().delete(providerId);
}

export function listRegisteredProviders(): TranslationProvider[] {
  return Array.from(getProviderMap().values());
}

export function getProviderById(providerId: string): TranslationProvider | undefined {
  return getProviderMap().get(providerId);
}

export function getConfiguredProviders(filterIds?: string[]): TranslationProvider[] {
  const allowSet = filterIds && filterIds.length > 0 ? new Set(filterIds) : null;
  return listRegisteredProviders().filter(
    (p) => p.isConfigured() && (!allowSet || allowSet.has(p.id))
  );
}

export function getProviderConfigurationSummaries(): ProviderConfigurationSummary[] {
  return listRegisteredProviders().map((p) => p.getConfigurationSummary());
}
