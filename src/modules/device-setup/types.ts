export type CompatibilityStatus = 'tested' | 'likely' | 'uncertain' | 'unsupported';

export interface GpuInfo {
  name: string;
  vendor: 'NVIDIA' | 'AMD' | 'Intel' | 'Unknown';
  driverVersion: string;
  vramGB: number | null;
  vramSource?: string;
  vramNote: string | null;
  status: string;
}

export interface DiskInfo {
  mount: string;
  freeGB: number;
  usedGB: number;
}

export interface HardwareReport {
  osName: string;
  osVersion: string;
  platform: string;
  arch: string;
  cpuName: string;
  cpuCores: number;
  cpuThreads: number;
  ramGB: number;
  freeRamGB: number;
  gpus: GpuInfo[];
  disks: DiskInfo[];
  primaryFreeDiskGB: number | null;
  checkedAt: string;
  source: 'windows-cim' | 'windows-registry-fallback' | 'node-os-fallback';
}

export interface LocalModelEntry {
  id: string;
  name: string;
  engine: string;
  task: 'image-generation' | 'upscaling' | 'prompt-enhancement';
  downloadSizeGB: number;
  minRamGB: number;
  recommendedDiskFreeGB: number;
  license: string;
  commercialUseNote: string;
  sourceUrl: string;
  compatibility: CompatibilityStatus;
  compatibilityReason: string;
  computeTarget: string;
  status: 'not-installed' | 'installing' | 'installed' | 'ready' | 'built-in';
  storageFolder: string;
}
