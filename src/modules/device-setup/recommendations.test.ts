import { describe, expect, it } from 'vitest';
import { evaluateHardwareForLocalAi } from './recommendations';

describe('Device Setup Hardware Evaluation', () => {
  it('selects Vulkan + SD 1.5 for AMD RX 580, never claims CUDA, and warns about low disk space', () => {
    const evalResult = evaluateHardwareForLocalAi({
      osName: 'Microsoft Windows 10 Pro',
      osVersion: '10.0.19045',
      platform: 'win32',
      arch: 'x64',
      cpuName: 'AMD Ryzen 5 5500',
      cpuCores: 6,
      cpuThreads: 12,
      ramGB: 15.8,
      freeRamGB: 8,
      gpus: [
        {
          name: 'AMD Radeon RX 580 2048SP',
          vendor: 'AMD',
          driverVersion: '31.0.21925.1001',
          vramGB: 4,
          vramNote: 'Win32 cap note',
          status: 'OK',
        },
      ],
      disks: [{ mount: 'C:', freeGB: 3.2, usedGB: 106.62 }],
      primaryFreeDiskGB: 3.2,
      checkedAt: new Date().toISOString(),
      source: 'windows-cim',
    });

    expect(evalResult.hasNvidiaGpu).toBe(false);
    expect(evalResult.hasAmdGpu).toBe(true);
    expect(evalResult.recommendedEngineId).toBe('win-vulkan');
    expect(evalResult.recommendedModelId).toBe('sd15');
    expect(evalResult.diskLow).toBe(true);
    expect(evalResult.warnings.some((w) => w.includes('AMD'))).toBe(true);
    expect(evalResult.warnings.some((w) => w.includes('مساحة كافية'))).toBe(true);
    const builtin = evalResult.models.find((m) => m.id === 'builtin-catmull-rom');
    expect(builtin?.compatibility).toBe('tested');
    const localModel = evalResult.models.find((m) => m.id === 'sd15');
    expect(localModel?.compatibility).toBe('unsupported');
  });

  it('selects CUDA 12 + SDXL 1.0 automatically for strong NVIDIA GPUs', () => {
    const result = evaluateHardwareForLocalAi({
      osName: 'Windows 11', osVersion: '11', platform: 'win32', arch: 'x64',
      cpuName: 'Test CPU', cpuCores: 8, cpuThreads: 16, ramGB: 32, freeRamGB: 20,
      gpus: [{ name: 'NVIDIA GeForce RTX 4070', vendor: 'NVIDIA', driverVersion: '560.0', vramGB: 12, vramNote: null, status: 'OK' }],
      disks: [{ mount: 'C:', freeGB: 100, usedGB: 50 }], primaryFreeDiskGB: 100,
      checkedAt: new Date().toISOString(), source: 'windows-cim',
    });
    expect(result.recommendedEngineId).toBe('win-cuda12');
    expect(result.recommendedModelId).toBe('sdxl-base');
    expect(result.models[0]?.id).toBe('sdxl-base');
  });

  it('uses the discrete NVIDIA GPU when Windows lists an Intel GPU first', () => {
    const result = evaluateHardwareForLocalAi({
      osName: 'Windows 11', osVersion: '11', platform: 'win32', arch: 'x64',
      cpuName: 'Test CPU', cpuCores: 8, cpuThreads: 16, ramGB: 32, freeRamGB: 20,
      gpus: [
        { name: 'Intel UHD Graphics', vendor: 'Intel', driverVersion: '31.0', vramGB: null, vramNote: 'shared memory', status: 'OK' },
        { name: 'NVIDIA GeForce RTX 4070', vendor: 'NVIDIA', driverVersion: '560.0', vramGB: 12, vramNote: null, status: 'OK' },
      ],
      disks: [{ mount: 'C:', freeGB: 100, usedGB: 50 }], primaryFreeDiskGB: 100,
      checkedAt: new Date().toISOString(), source: 'windows-cim',
    });
    expect(result.primaryGpuName).toContain('RTX 4070');
    expect(result.recommendedEngineId).toBe('win-cuda12');
    expect(result.recommendedModelId).toBe('sdxl-base');
  });

  it('selects Vulkan + SD 1.5 for Intel GPUs', () => {
    const result = evaluateHardwareForLocalAi({
      osName: 'Windows 11', osVersion: '11', platform: 'win32', arch: 'x64',
      cpuName: 'Intel Core i5', cpuCores: 6, cpuThreads: 12, ramGB: 16, freeRamGB: 10,
      gpus: [{ name: 'Intel Iris Xe Graphics', vendor: 'Intel', driverVersion: '31.0', vramGB: 4, vramNote: null, status: 'OK' }],
      disks: [{ mount: 'C:', freeGB: 50, usedGB: 50 }], primaryFreeDiskGB: 50,
      checkedAt: new Date().toISOString(), source: 'windows-cim',
    });
    expect(result.recommendedEngineId).toBe('win-vulkan');
    expect(result.recommendedModelId).toBe('sd15');
  });

  it('falls back to CPU engine + SD 1.5 when no dedicated GPU is detected', () => {
    const result = evaluateHardwareForLocalAi({
      osName: 'Windows 10', osVersion: '10', platform: 'win32', arch: 'x64',
      cpuName: 'Test CPU', cpuCores: 4, cpuThreads: 8, ramGB: 16, freeRamGB: 8,
      gpus: [],
      disks: [{ mount: 'C:', freeGB: 40, usedGB: 60 }], primaryFreeDiskGB: 40,
      checkedAt: new Date().toISOString(), source: 'windows-cim',
    });
    expect(result.recommendedEngineId).toBe('win-cpu');
    expect(result.recommendedModelId).toBe('sd15');
  });
});
