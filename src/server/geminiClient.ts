import { GoogleGenAI } from '@google/genai';

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen' as const;

/**
 * Validates that GEMINI_API_KEY is present and is not an accidentally pasted
 * Supabase JWT or publishable key.
 */
export function isValidGeminiKeyFormat(rawKey: string | undefined): boolean {
  const key = rawKey?.trim() ?? '';
  if (key.length < 16) return false;
  if (key.startsWith('sb_publishable_') || key.startsWith('sb_secret_')) return false;
  if (key.startsWith('eyJ') && key.includes('.')) return false;
  return true;
}

export function isGeminiConfigured(): boolean {
  return isValidGeminiKeyFormat(process.env.GEMINI_API_KEY);
}

export function getGeminiConfigStatus(): {
  configured: boolean;
  misconfiguredReason: string | null;
} {
  const raw = process.env.GEMINI_API_KEY?.trim() ?? '';
  if (!raw) {
    return { configured: false, misconfiguredReason: null };
  }
  if (!isValidGeminiKeyFormat(raw)) {
    return {
      configured: false,
      misconfiguredReason:
        'GEMINI_API_KEY contains an invalid or non-Gemini credential format. Replace with a valid Gemini API key.',
    };
  }
  return { configured: true, misconfiguredReason: null };
}

export function getGeminiClient(): GoogleGenAI | null {
  if (!isGeminiConfigured()) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY!.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}
