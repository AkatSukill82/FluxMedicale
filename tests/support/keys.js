const KINDS = {
  'clé privée': /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY/,
  AWS: /\bAKIA[0-9A-Z]{16}\b/,
  Google: /\bAIza[0-9A-Za-z_-]{35}\b|\bGOCSPX-[\w-]{20,}/,
  Stripe: /\b(?:sk|rk)_(?:live|test)_[0-9A-Za-z]{20,}\b|\bwhsec_[0-9A-Za-z]{20,}\b/,
  Anthropic: /\bsk-ant-[\w-]{20,}/,
  OpenAI: /\bsk-(?!ant-)(?:proj-)?[A-Za-z0-9]{32,}\b/,
  GitHub: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_\w{40,})/,
  Slack: /\bxox[abprs]-[\w-]{10,}/,
  Base44: /\bb44k_[\w-]{16,}/,
  'jeton de session': /\beyJ[\w-]{15,}\.eyJ[\w-]{15,}\.[\w-]{10,}/,
  // Au moins un chiffre et une lettre : un identifiant de bouton ou un libellé n'est pas une clé.
  'mot de passe écrit dans le code': /(?:password|passwd|secret|api_?key|access_?token)["']?\s*[:=]\s*["'](?=[^"']*\d)(?=[^"']*[A-Za-z])[A-Za-z0-9+/_=-]{16,}["']/i,
};

/** Sortes de clés présentes dans un texte. Ne rend jamais la clé. */
export const findKeys = (text) => Object.entries(KINDS).filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind);
