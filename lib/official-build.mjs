import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PACKAGE_ROOT } from './bundle.mjs';

export const OFFICIAL_NAME = '@litfamily/litgravity';
export const OFFICIAL_REPO = 'wjgoarxiv/litgravity';

function repoOf(repository) {
  const url = typeof repository === 'string' ? repository : repository?.url;
  if (typeof url !== 'string') return '';
  const host = /github\.com[:/]([^/]+)\/([^/#?.]+)/u.exec(url);
  if (host) return `${host[1]}/${host[2]}`;
  const bare = /^(?:github:)?([^/\s]+)\/([^/\s#?]+?)(?:\.git)?$/u.exec(url.trim());
  return bare ? `${bare[1]}/${bare[2]}` : '';
}

/** X40: the running package.json only. No network. */
export function officialBuild(pkg) {
  const name = typeof pkg?.name === 'string' ? pkg.name : '';
  const version = typeof pkg?.version === 'string' ? pkg.version : '';
  const repo = repoOf(pkg?.repository);
  const line = `OFFICIAL_BUILD: ${OFFICIAL_NAME} from github.com/${OFFICIAL_REPO} (this copy: ${name || 'unknown'} ${version || 'unknown'})`;
  const warnings = [];
  if (name !== OFFICIAL_NAME) warnings.push(`OFFICIAL_BUILD_WARNING: package name is ${name || 'missing'}`);
  if (repo !== OFFICIAL_REPO) warnings.push(`OFFICIAL_BUILD_WARNING: repository is ${repo || 'unknown'}`);
  return { line, warnings };
}

export function readRunningPackage() {
  try {
    const value = JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8'));
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}
