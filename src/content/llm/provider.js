import { GeminiProvider } from './gemini.js';

/**
 * Yapilandirmaya gore LLM saglayicisi olusturur.
 * Varsayilan: Gemini Flash (ucretsiz katman).
 * Ileride Claude eklenmek istendiginde ayni `generateJson` arayuzunu uygulayan sinif buraya eklenir.
 *
 * @param {{provider?: string, apiKey?: string, model?: string}} [options]
 */
export function createLLMProvider(options = {}) {
  const providerName = (options.provider || process.env.LLM_PROVIDER || 'gemini').toLowerCase();

  if (providerName === 'gemini') {
    return new GeminiProvider({
      apiKey: options.apiKey || process.env.GEMINI_API_KEY,
      model: options.model || process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    });
  }

  if (providerName === 'claude' || providerName === 'anthropic') {
    throw new Error(
      'Claude saglayicisi henuz etkinlestirilmedi. src/content/llm/claude.js icinde generateJson() arayuzunu ekleyip buraya baglayabilirsiniz.',
    );
  }

  throw new Error(`Desteklenmeyen LLM saglayicisi: ${providerName}`);
}
