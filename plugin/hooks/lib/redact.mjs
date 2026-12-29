// Ledger lines and handoff files never carry credentials. Shapes cover the common provider keys, bearer tokens and
// `name=value` assignments whose name says secret.
const SHAPES = [
  /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bnpm_[A-Za-z0-9]{30,}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi,
  /\b(?:[A-Z][A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL)|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL)S?\s*=\s*(?:"[^"]*"|'[^']*'|\S+)/g,
];

export function redact(text) {
  let out = String(text);
  for (const re of SHAPES) out = out.replace(re, '[redacted]');
  return out;
}

// A parked shell step is stored, listed and replayed as typed, so a secret in it is masked at intake. Each rule keeps
// the words around the value and puts SECRET_MARK where the value was; a step that holds the mark is never replayed.
export const SECRET_MARK = '[secret]';
const SECRET_NAME = '[A-Za-z0-9_-]*(?:token|password|passwd|secret|api[-_]?key|access[-_]?key|private[-_]?key|auth|credentials?)';
const VALUE = `(?:"[^"]*"|'[^']*'|[^\\s"';&|]+)`;
const STEP_SECRETS = [
  // Values of secret-named flags: --token X, --api-key=X.
  [new RegExp(`(\\s--?${SECRET_NAME}s?)(=|\\s+)${VALUE}`, 'gi'), `$1$2${SECRET_MARK}`],
  // -u user:pass and --user user:pass.
  [/(\s(?:-u|--user)(?:=|\s+)["']?)([^\s:"']+):[^\s"']+/g, `$1$2:${SECRET_MARK}`],
  // Authorization headers, and headers whose name says token, key or secret.
  [/(Authorization:\s*)(?:(?:Bearer|Basic|Token|Digest)\s+)?[^\s"']+/gi, `$1${SECRET_MARK}`],
  [/(\b[A-Za-z-]*(?:token|api-key|secret)[A-Za-z-]*:\s*)[^\s"']+/gi, `$1${SECRET_MARK}`],
  // Credentials inside a URL.
  [/(\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/"']+:)[^\s@/"']+@/gi, `$1${SECRET_MARK}@`],
  // Secret-named query parameters.
  [new RegExp(`([?&]${SECRET_NAME}[A-Za-z0-9_-]*=)[^&\\s"'#]+`, 'gi'), `$1${SECRET_MARK}`],
  // Secret-named environment assignments.
  [/\b([A-Za-z_][A-Za-z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL)S?[A-Za-z0-9_]*=)(?:"[^"]*"|'[^']*'|\S+)/gi, `$1${SECRET_MARK}`],
  // The bare names; a query parameter of that name has its own rule above. `KEY=` alone is too common to be one.
  [/(?<![\w?&-])((?:TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL)S?=)(?:"[^"]*"|'[^']*'|\S+)/gi, `$1${SECRET_MARK}`],
  // Token shapes anywhere.
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, SECRET_MARK],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/g, SECRET_MARK],
  [/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}/g, SECRET_MARK],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}/g, SECRET_MARK],
  [/\bAKIA[0-9A-Z]{16}\b/g, SECRET_MARK],
  [/\bAIza[0-9A-Za-z_-]{30,}/g, SECRET_MARK],
  [/\bnpm_[A-Za-z0-9]{30,}/g, SECRET_MARK],
];

export function maskSecrets(command) {
  const input = String(command ?? '');
  let text = input;
  for (const [re, to] of STEP_SECRETS) text = text.replace(re, to);
  return { text, masked: text !== input || input.includes(SECRET_MARK) };
}

export const clip = (text, n = 240) => {
  const s = redact(String(text ?? '')).replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n)}...` : s;
};
