import type { CortexAIProvider } from './aiProvider.ts';
import { CORTEX_SYSTEM_POLICY } from './aiProvider.ts';
export class OpenAICortexAIProvider implements CortexAIProvider {
  id = 'openai-responses';
  constructor(
    private config: any,
    private send = fetch,
  ) {}
  async plan(input: any) {
    const response = await this.send('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + this.config.apiKey,
      },
      signal: AbortSignal.timeout(this.config.timeoutMs),
      body: JSON.stringify({
        model: this.config.model,
        store: false,
        instructions:
          CORTEX_SYSTEM_POLICY +
          '\nRetorne JSON: {"requests":[{"tool":"ID_DO_CATALOGO","args":{}}]}.',
        input: JSON.stringify(input),
        max_output_tokens: this.config.maxTokens,
        ...(/^gpt-[56]/.test(this.config.model)
          ? { reasoning: { effort: 'low' } }
          : { temperature: this.config.temperature }),
        text: { format: { type: 'json_object' } },
      }),
    });
    if (!response.ok)
      throw Object.assign(new Error('provider_http_failure'), { status: response.status });
    const data = await response.json();
    if (data.status !== 'completed') throw new Error('provider_incomplete');
    const text = (data.output || [])
      .filter((row) => row.type === 'message')
      .flatMap((row) => row.content || [])
      .filter((row) => row.type === 'output_text')
      .map((row) => row.text)
      .join('');
    if (text.length > 16000) throw new Error('provider_output_limit');
    return JSON.parse(text);
  }
}
