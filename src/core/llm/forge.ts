// Forge LLM adapter. The only file in src/core that imports Forge. Not used in eval.
import { chat } from '@forge/llm';
import type { Llm, LlmRequest, LlmUsage } from '../types';

export const forgeLlm: Llm = {
  async callTool<T>(req: LlmRequest): Promise<{ args: T; usage: LlmUsage }> {
    const res = await chat({
      model: req.model,
      // no temperature: Forge rejects it for the 5-5 models (research/forge-build.md)
      messages: [
        { role: 'system', content: req.system },
        { role: 'user', content: req.user },
      ],
      tools: [{ type: 'function', function: { name: req.tool.name, description: req.tool.description, parameters: req.tool.parameters } }],
      tool_choice: { type: 'function', function: { name: req.tool.name } },
    });
    const call = res.choices[0]?.message.tool_calls?.[0];
    if (!call || call.function.name !== req.tool.name) throw new Error(`no ${req.tool.name} tool call in response`);
    const raw: unknown = call.function.arguments;
    const args = (typeof raw === 'string' ? JSON.parse(raw) : raw) as T;
    return { args, usage: { input_tokens: res.usage?.input_tokens ?? 0, output_tokens: res.usage?.output_tokens ?? 0 } };
  },
};
