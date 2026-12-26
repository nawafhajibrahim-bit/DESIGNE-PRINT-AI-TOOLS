import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const LOCAL_DIR = path.resolve(process.cwd(), '.local');
const SECRETS_FILE = path.join(LOCAL_DIR, 'secrets.json');

const ENV_KEY_MAP = {
  openai: 'OPENAI_API_KEY',
  'cloudflare-workers-ai': 'CLOUDFLARE_API_TOKEN',
  stability: 'STABILITY_API_KEY',
  google: 'GOOGLE_AI_API_KEY',
  custom: 'CUSTOM_AI_API_KEY',
};

const ENV_ACCOUNT_MAP = {
  'cloudflare-workers-ai': 'CLOUDFLARE_ACCOUNT_ID',
};

function readMetaStore(fileSecrets) {
  return fileSecrets._meta && typeof fileSecrets._meta === 'object' ? fileSecrets._meta : {};
}

export function getProviderSetting(providerId, field) {
  const fileSecrets = readSecretsFile();
  const meta = readMetaStore(fileSecrets);
  const val = meta[providerId]?.[field];
  if (typeof val === 'string' && val.trim()) return val.trim();
  if (field === 'accountId') {
    const envName = ENV_ACCOUNT_MAP[providerId];
    if (envName && process.env[envName] && process.env[envName].trim()) {
      return process.env[envName].trim();
    }
  }
  return null;
}

export function setProviderSettings(providerId, settings) {
  if (!providerId || typeof providerId !== 'string' || !/^[a-z0-9_-]{2,40}$/i.test(providerId)) {
    throw new Error('معرف المزود غير صالح');
  }
  const fileSecrets = readSecretsFile();
  const meta = { ...readMetaStore(fileSecrets) };
  const current = { ...(meta[providerId] && typeof meta[providerId] === 'object' ? meta[providerId] : {}) };
  for (const [k, v] of Object.entries(settings || {})) {
    if (v === undefined) continue;
    if (v === null || !String(v).trim()) {
      delete current[k];
    } else {
      current[k] = String(v).trim();
    }
  }
  if (Object.keys(current).length > 0) meta[providerId] = current;
  else delete meta[providerId];
  fileSecrets._meta = meta;
  writeSecretsFile(fileSecrets);
  return current;
}

function ensureLocalDir() {
  if (!fs.existsSync(LOCAL_DIR)) {
    fs.mkdirSync(LOCAL_DIR, { recursive: true, mode: 0o700 });
  }
}

function readSecretsFile() {
  try {
    if (!fs.existsSync(SECRETS_FILE)) return {};
    const raw = fs.readFileSync(SECRETS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSecretsFile(data) {
  ensureLocalDir();
  fs.writeFileSync(SECRETS_FILE, JSON.stringify(data, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
}

export function getApiKey(providerId) {
  if (providerId === '_meta') return null;
  const fileSecrets = readSecretsFile();
  if (typeof fileSecrets[providerId] === 'string' && fileSecrets[providerId].trim()) {
    return fileSecrets[providerId].trim();
  }
  const envName = ENV_KEY_MAP[providerId];
  if (envName && process.env[envName] && process.env[envName].trim()) {
    return process.env[envName].trim();
  }
  return null;
}

export function getProviderConfigMeta() {
  const fileSecrets = readSecretsFile();
  const meta = readMetaStore(fileSecrets);
  const ids = new Set([
    ...Object.keys(ENV_KEY_MAP),
    ...Object.keys(fileSecrets).filter((k) => k !== '_meta'),
    ...Object.keys(meta),
  ]);
  const result = {};
  for (const id of ids) {
    const fromFile = typeof fileSecrets[id] === 'string' && fileSecrets[id].trim().length > 0;
    const envName = ENV_KEY_MAP[id];
    const fromEnv = Boolean(envName && process.env[envName] && process.env[envName].trim().length > 0);
    const val = getApiKey(id);
    const accountId = getProviderSetting(id, 'accountId');
    const baseUrl = getProviderSetting(id, 'baseUrl');
    const model = getProviderSetting(id, 'model');
    result[id] = {
      hasKey: Boolean(val),
      source: fromFile ? 'local-vault' : fromEnv ? 'env' : 'none',
      masked: val ? `${val.slice(0, 4)}••••${val.slice(-2)}` : null,
      hasAccountId: Boolean(accountId),
      accountIdMasked: accountId ? `${accountId.slice(0, 4)}••••${accountId.slice(-4)}` : null,
      baseUrl: baseUrl || null,
      model: model || null,
    };
  }
  return result;
}

export function setApiKey(providerId, keyValue) {
  if (!providerId || typeof providerId !== 'string' || providerId === '_meta' || !/^[a-z0-9_-]{2,40}$/i.test(providerId)) {
    throw new Error('معرف المزود غير صالح');
  }
  const fileSecrets = readSecretsFile();
  if (!keyValue || !String(keyValue).trim()) {
    delete fileSecrets[providerId];
  } else {
    fileSecrets[providerId] = String(keyValue).trim();
  }
  writeSecretsFile(fileSecrets);
  return {
    providerId,
    hasKey: Boolean(fileSecrets[providerId]),
    storageNote:
      os.platform() === 'win32'
        ? 'محفوظ محلياً في .local/secrets.json (خارج حزمة المتصفح وGit؛ ليس مشفراً عبر DPAPI بعد — لا تشارك هذا المجلد).'
        : 'محفوظ محلياً في .local/secrets.json بصلاحيات 600 خارج حزمة المتصفح وGit.',
  };
}

export function deleteApiKey(providerId) {
  if (providerId === '_meta') return { providerId, hasKey: false };
  const fileSecrets = readSecretsFile();
  delete fileSecrets[providerId];
  writeSecretsFile(fileSecrets);
  return { providerId, hasKey: false };
}

export function getSecretsStoragePath() {
  return SECRETS_FILE;
}
