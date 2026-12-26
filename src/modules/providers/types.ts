export type ServiceType =
  | 'image-generation'
  | 'upscaling'
  | 'prompt-enhancement'
  | 'speech-to-text';

export type ProviderKind = 'local' | 'cloud' | 'browser' | 'mock-test';

export interface ProviderCapabilities {
  supportedSizes: string[]; // e.g. ['1024x1024', '1536x1024', '1024x1536']
  supportsTransparency: boolean;
  supportsImageToImage: boolean;
  supportsBatch: boolean;
  maxBatchSize: number;
  arabicTextQuality: 'good' | 'weak' | 'none';
  requiresApiKey: boolean;
  requiresAccountId?: boolean;
  mayIncurCost: boolean;
  supportsCancel: boolean;
  supportsProgress: boolean;
}

export interface ProviderModel {
  id: string;
  label: string;
  notes?: string;
}

export interface ProviderDefinition {
  id: string;
  name: string;
  serviceType: ServiceType;
  kind: ProviderKind;
  description: string;
  limitations: string[];
  officialDocsUrl?: string;
  apiKeyUrl?: string;
  defaultBaseUrl?: string;
  models: ProviderModel[];
  capabilities: ProviderCapabilities;
  isAvailableInProduction: boolean;
  licenseNote?: string;
}

export interface ServerProviderKeyMeta {
  hasKey: boolean;
  source: 'local-vault' | 'env' | 'none';
  masked: string | null;
  hasAccountId?: boolean;
  accountIdMasked?: string | null;
  baseUrl?: string | null;
  model?: string | null;
}

export interface RoutingRequest {
  serviceType: ServiceType;
  preferredMode: 'auto' | 'local' | 'cloud';
  requestedProviderId?: string;
  requiredSize?: string;
  requireTransparency?: boolean;
  requireBatch?: boolean;
  batchCount?: number;
  allowPaid: boolean;
  enabledProviderIds: string[];
  keyStatus: Record<string, ServerProviderKeyMeta>;
  localProbe?: {
    sdWebUiReachable: boolean;
    comfyUiReachable: boolean;
    ollamaReachable: boolean;
    sdCppInstalled?: boolean;
  };
  enableTestMock?: boolean;
}

export interface RoutingDecision {
  selectedProvider: ProviderDefinition | null;
  reason: string;
  warnings: string[];
  requiresPaidConsent: boolean;
  rejectedProviders: Array<{ providerId: string; name: string; reason: string }>;
}
