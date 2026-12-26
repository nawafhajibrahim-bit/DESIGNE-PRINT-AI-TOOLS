import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

function toGB(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return null;
  return Math.round((bytes / (1024 ** 3)) * 100) / 100;
}

async function probeWindows() {
  const psScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$os = Get-CimInstance Win32_OperatingSystem
$cs = Get-CimInstance Win32_ComputerSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$videoRegistry = @()
try {
  $videoRegistry = Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Control\Video' -ErrorAction Stop | ForEach-Object {
    Get-ChildItem $_.PSPath -ErrorAction SilentlyContinue | ForEach-Object {
      $properties = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue
      $memoryValue = $properties.'HardwareInformation.qwMemorySize'
      if (-not $memoryValue) { $memoryValue = $properties.'HardwareInformation.MemorySize' }
      if ($properties.DriverDesc -and $memoryValue) {
        [PSCustomObject]@{
          driverDesc = [string]$properties.DriverDesc
          memoryBytes = [double]$memoryValue
        }
      }
    }
  }
} catch { }
$gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object {
  $gpuName = [string]$_.Name
  $registryMatch = $videoRegistry | Where-Object {
    $_.driverDesc -like "*$gpuName*" -or $gpuName -like "*$($_.driverDesc)*"
  } | Select-Object -First 1
  $memoryBytes = if ($registryMatch -and $registryMatch.memoryBytes -gt 0) {
    $registryMatch.memoryBytes
  } else {
    [double]$_.AdapterRAM
  }
  [PSCustomObject]@{
    name = $gpuName
    driverVersion = $_.DriverVersion
    adapterRamBytes = $memoryBytes
    memorySource = if ($registryMatch) { 'driver-registry' } else { 'win32-video-controller' }
    status = $_.Status
  }
})
$disks = @(Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Free -ne $null } | ForEach-Object {
  [PSCustomObject]@{
    name = $_.Name
    freeBytes = [double]$_.Free
    usedBytes = [double]$_.Used
  }
})
[PSCustomObject]@{
  osCaption = $os.Caption
  osVersion = $os.Version
  osBuild = $os.BuildNumber
  cpuName = $cpu.Name.Trim()
  cpuCores = $cpu.NumberOfCores
  cpuThreads = $cpu.NumberOfLogicalProcessors
  totalRamBytes = [double]$cs.TotalPhysicalMemory
  gpus = $gpus
  disks = $disks
} | ConvertTo-Json -Depth 4 -Compress
`;
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', psScript],
    { timeout: 12000, windowsHide: true, encoding: 'utf8' }
  );
  const data = JSON.parse(stdout.trim());
  const cleanText = (s) => String(s || '').replace(/[\u200E\u200F\u202A-\u202E]/g, '').trim();
  const nvidiaVram = new Map();
  try {
    const { stdout } = await execFileAsync(
      'nvidia-smi.exe',
      ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader,nounits'],
      { timeout: 2500, windowsHide: true, encoding: 'utf8' }
    );
    for (const line of stdout.trim().split(/\r?\n/)) {
      const [name, memoryMiB, driverVersion] = line.split(',').map((value) => value.trim());
      const mb = Number(memoryMiB);
      if (name && Number.isFinite(mb) && mb > 0) {
        nvidiaVram.set(name.toLowerCase(), { vramGB: Math.round((mb / 1024) * 100) / 100, driverVersion });
      }
    }
  } catch { /* NVIDIA SMI is optional and absent on non-NVIDIA machines. */ }
  const gpus = (Array.isArray(data.gpus) ? data.gpus : [data.gpus]).filter(Boolean).map((g) => {
    const name = String(g.name || 'Unknown GPU');
    const vendor = /nvidia/i.test(name)
      ? 'NVIDIA'
      : /amd|radeon/i.test(name)
        ? 'AMD'
        : /intel/i.test(name)
          ? 'Intel'
          : 'Unknown';
    const nvidia = nvidiaVram.get(name.toLowerCase());
    const vramGB = nvidia?.vramGB ?? toGB(Number(g.adapterRamBytes));
    const win32Capped = g.memorySource !== 'driver-registry' &&
      vramGB !== null && vramGB >= 3.9 && vramGB <= 4.1;
    return {
      name,
      vendor,
      driverVersion: String(nvidia?.driverVersion || g.driverVersion || 'غير معروف'),
      vramGB,
      vramSource: nvidia ? 'nvidia-smi' : String(g.memorySource || 'win32-video-controller'),
      vramNote: win32Capped
        ? 'ملاحظة: قراءة Win32 تبلغ نحو 4GB، وقد تكون هذه القيمة محدودة بسبب الاستعلام. تعذرت قراءة القيمة من سجل تعريف البطاقة؛ لا يمكن تأكيد الذاكرة الفعلية هنا.'
        : null,
      status: String(g.status || 'Unknown'),
    };
  });
  const disks = (Array.isArray(data.disks) ? data.disks : [data.disks]).filter(Boolean).map((d) => ({
    mount: `${d.name}:`,
    freeGB: toGB(Number(d.freeBytes)) ?? 0,
    usedGB: toGB(Number(d.usedBytes)) ?? 0,
  }));
  return {
    osName: cleanText(data.osCaption) || os.type(),
    osVersion: `${data.osVersion || os.release()} (Build ${data.osBuild || 'N/A'})`,
    platform: 'win32',
    arch: os.arch(),
    cpuName: cleanText(data.cpuName) || os.cpus()[0]?.model || 'Unknown CPU',
    cpuCores: Number(data.cpuCores || os.cpus().length),
    cpuThreads: Number(data.cpuThreads || os.cpus().length),
    ramGB: toGB(Number(data.totalRamBytes || os.totalmem())) ?? 0,
    freeRamGB: toGB(os.freemem()) ?? 0,
    gpus,
    disks,
    primaryFreeDiskGB: disks[0]?.freeGB ?? 0,
    checkedAt: new Date().toISOString(),
    source: 'windows-cim',
  };
}

export async function inspectHardware() {
  if (os.platform() === 'win32') {
    try {
      return await probeWindows();
    } catch { /* Some managed Windows policies deny CIM/WMI queries. */ }
    // The display-driver registry is readable on many machines where CIM is
    // blocked.  It gives us a useful GPU recommendation instead of silently
    // pretending that the machine has no graphics card.
    try {
      const script = `
$items = Get-ChildItem 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Video' -ErrorAction Stop | ForEach-Object {
  Get-ChildItem $_.PSPath -ErrorAction SilentlyContinue | ForEach-Object {
    Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue
  }
}
$items | Where-Object { $_.DriverDesc } | ForEach-Object {
  $memory = $_.'HardwareInformation.qwMemorySize'
  if (-not $memory) { $memory = $_.'HardwareInformation.MemorySize' }
  [PSCustomObject]@{ name=[string]$_.DriverDesc; driverVersion=[string]$_.DriverVersion; memoryBytes=[double]$memory }
} | Sort-Object name -Unique | ConvertTo-Json -Compress
`;
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
        timeout: 6000, windowsHide: true, encoding: 'utf8',
      });
      const parsed = JSON.parse(stdout.trim() || '[]');
      const entries = (Array.isArray(parsed) ? parsed : [parsed]).filter(Boolean);
      const gpus = entries.map((gpu) => {
        const name = String(gpu.name || 'Unknown GPU').trim();
        const vendor = /nvidia/i.test(name) ? 'NVIDIA' : /amd|radeon/i.test(name) ? 'AMD' : /intel/i.test(name) ? 'Intel' : 'Unknown';
        return {
          name,
          vendor,
          driverVersion: String(gpu.driverVersion || 'غير معروف'),
          vramGB: toGB(Number(gpu.memoryBytes)),
          vramSource: 'windows-driver-registry',
          vramNote: null,
          status: 'Registry detected',
        };
      });
      if (gpus.length) {
        const cpus = os.cpus();
        return {
          osName: os.type(), osVersion: os.release(), platform: 'win32', arch: os.arch(),
          cpuName: cpus[0]?.model || 'Unknown CPU', cpuCores: cpus.length, cpuThreads: cpus.length,
          ramGB: toGB(os.totalmem()) ?? 0, freeRamGB: toGB(os.freemem()) ?? 0,
          gpus, disks: [], primaryFreeDiskGB: null, checkedAt: new Date().toISOString(),
          source: 'windows-registry-fallback',
        };
      }
    } catch { /* Use the final generic fallback below. */ }
  }
  const cpus = os.cpus();
  return {
    osName: os.type(),
    osVersion: os.release(),
    platform: os.platform(),
    arch: os.arch(),
    cpuName: cpus[0]?.model || 'Unknown CPU',
    cpuCores: cpus.length,
    cpuThreads: cpus.length,
    ramGB: toGB(os.totalmem()) ?? 0,
    freeRamGB: toGB(os.freemem()) ?? 0,
    gpus: [],
    disks: [],
    primaryFreeDiskGB: null,
    checkedAt: new Date().toISOString(),
    source: 'node-os-fallback',
  };
}

export async function inspectTemperatures() {
  try {
    const { stdout } = await execFileAsync(
      'nvidia-smi.exe',
      ['--query-gpu=name,temperature.gpu', '--format=csv,noheader,nounits'],
      { timeout: 1800, windowsHide: true, encoding: 'utf8' }
    );
    const readings = stdout.trim().split(/\r?\n/).map((line) => {
      const [device, raw] = line.split(',').map((part) => part.trim());
      const celsius = Number(raw);
      return device && Number.isFinite(celsius) && celsius > 0 && celsius < 130
        ? { device, celsius, source: 'NVIDIA SMI' }
        : null;
    }).filter(Boolean);
    if (readings.length) return readings;
  } catch { /* NVIDIA utility is optional; try generic Windows ACPI sensors. */ }

  if (os.platform() !== 'win32') return [];
  try {
    const script = "$ErrorActionPreference='Stop'; $zones=@(Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction Stop | ForEach-Object { [PSCustomObject]@{ device=[string]$_.InstanceName; celsius=[math]::Round(($_.CurrentTemperature / 10) - 273.15, 1) } }); $zones | ConvertTo-Json -Compress";
    const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 2500, windowsHide: true, encoding: 'utf8' });
    const parsed = JSON.parse(stdout.trim() || '[]');
    const zones = Array.isArray(parsed) ? parsed : [parsed];
    return zones.filter((zone) => Number.isFinite(Number(zone.celsius)) && Number(zone.celsius) > 0 && Number(zone.celsius) < 130)
      .map((zone, index) => ({ device: `منطقة حرارية عامة ${index + 1}`, celsius: Number(zone.celsius), source: 'Windows ACPI/WMI (مستشعر عام)' }));
  } catch { return []; }
}
