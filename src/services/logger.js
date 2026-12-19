const REDACTED_KEY_RE = /^(?:token|telegrambottoken|apikey|api_key|brevoapikey|geminiapikey|secret|password|authorization)$/i;

/**
 * Error nesnelerini JSON'a serileştirilebilir sade biçime dönüştürür.
 * @param {unknown} value
 * @returns {unknown}
 */
function serializeValue(value) {
  if (value instanceof Error) {
    const out = {
      name: value.name,
      message: value.message,
    };
    if ('code' in value && value.code !== undefined) {
      out.code = value.code;
    }
    if ('status' in value && value.status !== undefined) {
      out.status = value.status;
    }
    return out;
  }

  if (Array.isArray(value)) {
    return value.map(serializeValue);
  }

  if (value !== null && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (REDACTED_KEY_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = serializeValue(v);
      }
    }
    return out;
  }

  return value;
}

/**
 * Tek satır JSON log yazan yapılandırılmış logger üretir.
 * @param {{ writer?: (line: string) => void, errorWriter?: (line: string) => void, now?: () => Date }} [options]
 */
export function createLogger({
  writer = (line) => console.log(line),
  errorWriter = (line) => console.error(line),
  now = () => new Date(),
} = {}) {
  /**
   * @param {'info'|'warn'|'error'} level
   * @param {string} event
   * @param {Record<string, unknown>} [fields]
   */
  function emit(level, event, fields = {}) {
    const entry = {
      ts: now().toISOString(),
      level,
      event,
      .../** @type {Record<string, unknown>} */ (serializeValue(fields)),
    };
    const line = JSON.stringify(entry);
    if (level === 'error') {
      errorWriter(line);
    } else {
      writer(line);
    }
  }

  return {
    info: (event, fields) => emit('info', event, fields),
    warn: (event, fields) => emit('warn', event, fields),
    error: (event, fields) => emit('error', event, fields),
  };
}

export const log = createLogger();
