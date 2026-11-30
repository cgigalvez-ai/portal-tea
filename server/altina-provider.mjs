import { MockAltinaProvider } from './altina.mjs';
import { OpenAIAltinaProvider, AltinaOpenAIError } from './altina-openai.mjs';

export function createAltinaProvider(env = process.env, transport = fetch) {
  const selection = env.ALTINA_PROVIDER ?? 'mock';
  if (selection === 'mock')
    return new MockAltinaProvider({
      scenario: env.ALTINA_MOCK_SCENARIO ?? 'conforme',
      delayMs: Number(env.ALTINA_MOCK_DELAY_MS ?? 750),
    });
  if (selection !== 'openai') throw new AltinaOpenAIError('OPENAI_CONFIGURATION');
  return new OpenAIAltinaProvider({
    apiKey: env.OPENAI_API_KEY,
    model: env.OPENAI_MODEL ?? 'gpt-6.1-terra',
    reasoningEffort: env.OPENAI_REASONING_EFFORT ?? 'medium',
    transport,
  });
}
