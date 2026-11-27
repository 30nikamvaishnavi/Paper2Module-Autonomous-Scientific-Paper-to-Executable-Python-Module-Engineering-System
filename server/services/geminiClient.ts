import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { logEvent } from './logger.js';

export interface GeminiUsage {
  prompt_tokens: number;
  output_tokens: number;
  total_tokens: number;
}

export interface GeminiJsonResult<T> {
  data: T;
  usage: GeminiUsage;
  model: string;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add a valid Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripJsonFence(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

export async function generateStructuredJson<T>(params: {
  systemInstruction: string;
  prompt: string;
  responseSchema?: Record<string, unknown>;
  thinkingLevel?: ThinkingLevel;
  agentName: string;
  workflowId?: string;
  correlationId?: string;
}): Promise<GeminiJsonResult<T>> {
  const ai = getAiClient();
  const model = 'gemini-4-hydrogen';
  const maxAttempts = 3;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      logEvent(
        'info',
        'gemini_request',
        `Calling ${model} for ${params.agentName} (attempt ${attempt})`,
        {
          agent: params.agentName,
          workflowId: params.workflowId,
          correlationId: params.correlationId,
        }
      );

      const response = await ai.models.generateContent({
        model,
        contents: params.prompt,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          ...(params.responseSchema ? { responseSchema: params.responseSchema } : {}),
          ...(params.thinkingLevel
            ? { thinkingConfig: { thinkingLevel: params.thinkingLevel } }
            : {}),
        },
      });

      const rawText = response.text;
      if (!rawText) {
        throw new Error(`Empty response returned by ${model} for ${params.agentName}`);
      }

      const parsed = JSON.parse(stripJsonFence(rawText)) as T;
      const meta = response.usageMetadata;
      const usage: GeminiUsage = {
        prompt_tokens: meta?.promptTokenCount ?? 0,
        output_tokens: meta?.candidatesTokenCount ?? 0,
        total_tokens: meta?.totalTokenCount ?? 0,
      };

      return { data: parsed, usage, model };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      logEvent(
        'warn',
        'gemini_retry',
        `Gemini call failed for ${params.agentName} on attempt ${attempt}: ${msg}`,
        {
          agent: params.agentName,
          workflowId: params.workflowId,
          correlationId: params.correlationId,
        }
      );

      if (
        msg.includes('API_KEY_INVALID') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('GEMINI_API_KEY is not configured')
      ) {
        throw err;
      }

      if (attempt < maxAttempts) {
        await sleep(500 * Math.pow(2, attempt - 1));
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Gemini request failed for ${params.agentName}`);
}

export async function generateTextOutput(params: {
  systemInstruction: string;
  prompt: string;
  agentName: string;
  workflowId?: string;
  correlationId?: string;
}): Promise<{ text: string; usage: GeminiUsage }> {
  const ai = getAiClient();
  const model = 'gemini-4-hydrogen';

  const response = await ai.models.generateContent({
    model,
    contents: params.prompt,
    config: {
      systemInstruction: params.systemInstruction,
    },
  });

  const text = response.text ?? '';
  const meta = response.usageMetadata;
  return {
    text,
    usage: {
      prompt_tokens: meta?.promptTokenCount ?? 0,
      output_tokens: meta?.candidatesTokenCount ?? 0,
      total_tokens: meta?.totalTokenCount ?? 0,
    },
  };
}
