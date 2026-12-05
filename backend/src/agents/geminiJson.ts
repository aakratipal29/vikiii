import type { z } from 'zod';
import { env } from '../config/env.js';

export async function requestGeminiJson<T>(input: {
  systemInstruction: string;
  prompt: string;
  jsonSchema: Record<string, unknown>;
  validator: z.ZodType<T>;
}): Promise<T | null> {
  if (!env.GEMINI_API_KEY || env.NODE_ENV === 'test') return null;

  try {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.GEMINI_API_KEY,
        'Api-Revision': '2026-05-20',
      },
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({
        model: env.GEMINI_MODEL,
        input: input.prompt,
        system_instruction: input.systemInstruction,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: input.jsonSchema,
        },
      }),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { output_text?: string };
    if (!payload.output_text) return null;
    const parsed = input.validator.safeParse(JSON.parse(payload.output_text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
