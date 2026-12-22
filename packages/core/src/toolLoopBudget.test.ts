// A conversation's maxToolCalls is a whole number of 0 or more, checked before the model is asked (toolLoop.ts).
// A fraction used to let extra calls run, since the loop compared an integer count with that fraction, and NaN
// refused every call. Zero stays a budget of no calls.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { finalAnswer, runConversation } from './toolLoop.ts';
import type { ChatRequest, ChatResponse, ProviderSession, ToolCall, ToolSource } from './types.ts';

function scriptedSession(replies: ChatResponse['message'][]): ProviderSession & { requests: ChatRequest[] } {
  const requests: ChatRequest[] = [];
  return {
    providerId: 'test',
    model: 'test',
    requests,
    chat: async (request) => {
      requests.push(request);
      return { message: replies.shift()! };
    },
  };
}

const tools: ToolSource = {
  listTools: async () => [{ name: 'search', description: 'Search', inputSchema: { type: 'object' } }],
  callTool: async (name, args) => `${name}:${JSON.stringify(args)}`,
};

const SEARCH: ToolCall = { id: 'a', name: 'search', arguments: { q: 'calm' } };

test('a maxToolCalls that is not a whole number of 0 or more is refused before the model is asked', async () => {
  for (const maxToolCalls of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const session = scriptedSession([{ role: 'assistant', content: 'hi' }]);
    await assert.rejects(
      runConversation({ session, tools, messages: [{ role: 'user', content: 'q' }], maxToolCalls }),
      { name: 'RangeError', message: /maxToolCalls must be a whole number of 0 or more/ },
      String(maxToolCalls),
    );
    assert.equal(session.requests.length, 0, String(maxToolCalls));
  }
  const ran: string[] = [];
  const watched: ToolSource = {
    ...tools,
    callTool: async (name) => { ran.push(name); return 'found'; },
  };
  const session = scriptedSession([
    { role: 'assistant', content: '', toolCalls: [SEARCH] },
    { role: 'assistant', content: 'hi' },
  ]);
  const added = await runConversation({
    session, tools: watched, messages: [{ role: 'user', content: 'q' }], maxToolCalls: 0,
  });
  assert.deepEqual(ran, []);
  assert.equal(added[1].role === 'tool' && added[1].content, 'Tool error: too many tool calls in one answer');
  assert.equal(finalAnswer(added)?.content, 'hi');
});
