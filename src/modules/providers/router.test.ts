import { describe, expect, it } from 'vitest';
import { routeProvider } from './router';

describe('Provider Auto Router', () => {
  it('prefers free local server over paid cloud provider in auto mode', () => {
    const decision = routeProvider({
      serviceType: 'image-generation',
      preferredMode: 'auto',
      allowPaid: false,
      enabledProviderIds: ['openai', 'local-sd-webui'],
      keyStatus: { openai: { hasKey: true, source: 'env', masked: 'sk-•••12' } },
      localProbe: { sdWebUiReachable: true, comfyUiReachable: false, ollamaReachable: false },
    });
    expect(decision.selectedProvider?.id).toBe('local-sd-webui');
    expect(decision.requiresPaidConsent).toBe(false);
  });

  it('never silently runs a paid provider without explicit consent', () => {
    const decision = routeProvider({
      serviceType: 'image-generation',
      preferredMode: 'auto',
      allowPaid: false,
      enabledProviderIds: ['openai', 'local-sd-webui'],
      keyStatus: { openai: { hasKey: true, source: 'local-vault', masked: 'sk-•••ab' } },
      localProbe: { sdWebUiReachable: false, comfyUiReachable: false, ollamaReachable: false },
    });
    expect(decision.selectedProvider?.id).toBe('openai');
    expect(decision.requiresPaidConsent).toBe(true);
  });

  it('never auto-selects the test-only mock provider', () => {
    const decision = routeProvider({
      serviceType: 'image-generation',
      preferredMode: 'auto',
      allowPaid: false,
      enabledProviderIds: ['openai', 'local-sd-webui'],
      keyStatus: {},
      localProbe: { sdWebUiReachable: false, comfyUiReachable: false, ollamaReachable: false },
      enableTestMock: true,
    });
    expect(decision.selectedProvider).toBeNull();
  });

  it('rejects Cloudflare Workers AI when Account ID is missing', () => {
    const decision = routeProvider({
      serviceType: 'image-generation',
      preferredMode: 'cloud',
      requestedProviderId: 'cloudflare-workers-ai',
      allowPaid: false,
      enabledProviderIds: ['cloudflare-workers-ai'],
      keyStatus: { 'cloudflare-workers-ai': { hasKey: true, source: 'local-vault', masked: 'cf-•••12', hasAccountId: false } },
    });
    expect(decision.selectedProvider).toBeNull();
    expect(decision.reason).toContain('Account ID');
  });

  it('prefers free-quota Cloudflare over paid OpenAI when no local server is running', () => {
    const decision = routeProvider({
      serviceType: 'image-generation',
      preferredMode: 'auto',
      allowPaid: false,
      enabledProviderIds: ['cloudflare-workers-ai', 'openai', 'local-sd-webui'],
      keyStatus: {
        'cloudflare-workers-ai': { hasKey: true, source: 'local-vault', masked: 'cf-•••12', hasAccountId: true },
        openai: { hasKey: true, source: 'local-vault', masked: 'sk-•••ab' },
      },
      localProbe: { sdWebUiReachable: false, comfyUiReachable: false, ollamaReachable: false },
    });
    expect(decision.selectedProvider?.id).toBe('cloudflare-workers-ai');
    expect(decision.requiresPaidConsent).toBe(false);
  });

  it('rejects providers that do not support the requested size', () => {
    const decision = routeProvider({
      serviceType: 'image-generation',
      preferredMode: 'cloud',
      requestedProviderId: 'openai',
      requiredSize: '4000x4000',
      allowPaid: true,
      enabledProviderIds: ['openai'],
      keyStatus: { openai: { hasKey: true, source: 'env', masked: 'sk-•••12' } },
    });
    expect(decision.selectedProvider).toBeNull();
    expect(decision.reason).toContain('4000x4000');
  });
});
