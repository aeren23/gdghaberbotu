import { GoogleGenAI } from '@google/genai';

/**
 * Gemini API uzerinden yapisal JSON uretimi yapan LLM saglayicisi.
 */
export class GeminiProvider {
  /**
   * @param {{apiKey?: string, model?: string}} [options]
   */
  constructor(options = {}) {
    const apiKey = options.apiKey || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error(
        'GEMINI_API_KEY ortam degiskeni tanimli degil. .env dosyasina GEMINI_API_KEY ekleyin.',
      );
    }
    this.model = options.model || process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    this.client = new GoogleGenAI({ apiKey });
  }

  /**
   * Yapisal JSON cikti uretir ve token kullanimini da dondurur.
   * @param {{systemInstruction?: string, prompt: string, responseSchema?: object, temperature?: number}} params
   * @returns {Promise<{data: any, usage: {promptTokens: number, outputTokens: number, totalTokens: number}}>}
   */
  async generateJson({ systemInstruction, prompt, responseSchema, temperature = 0.3 }) {
    const response = await this.client.models.generateContent({
      model: this.model,
      contents: prompt,
      config: {
        systemInstruction,
        temperature,
        responseMimeType: 'application/json',
        ...(responseSchema ? { responseSchema } : {}),
      },
    });

    const rawText = (response.text || '').trim();
    if (!rawText) {
      throw new Error('Gemini bos yanit dondurdu.');
    }

    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    let data;
    try {
      data = JSON.parse(cleaned);
    } catch (err) {
      throw new Error(`Gemini JSON ayristirma hatasi: ${err.message}`);
    }

    const meta = response.usageMetadata || {};
    return {
      data,
      usage: {
        promptTokens: meta.promptTokenCount ?? 0,
        outputTokens: meta.candidatesTokenCount ?? 0,
        totalTokens: meta.totalTokenCount ?? 0,
      },
    };
  }
}
