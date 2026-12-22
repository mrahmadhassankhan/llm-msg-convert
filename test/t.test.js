import test from 'node:test'; import assert from 'node:assert/strict'; import convert, { parse } from '../index.js';
const oa = [
  { role: 'system', content: 'Be brief.' },
  { role: 'user', content: 'Weather in Lahore?' },
  { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'weather', arguments: '{"city":"Lahore"}' } }] },
  { role: 'tool', tool_call_id: 'c1', content: '{"temp":21}' },
  { role: 'assistant', content: 'It is 21C.' },
  { role: 'user', content: 'Thanks' },
];
test('openai -> anthropic', () => {
  const r = convert(oa, { from: 'openai', to: 'anthropic' });
  assert.equal(r.system, 'Be brief.');
  assert.deepEqual(r.messages[1], { role: 'assistant', content: [{ type: 'tool_use', id: 'c1', name: 'weather', input: { city: 'Lahore' } }] });
  assert.deepEqual(r.messages[2], { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'c1', content: '{"temp":21}' }] });
  assert.equal(r.messages.at(-1).content, 'Thanks');
});
test('openai -> gemini', () => {
  const r = convert(oa, { from: 'openai', to: 'gemini' });
  assert.equal(r.systemInstruction.parts[0].text, 'Be brief.');
  assert.deepEqual(r.contents[1], { role: 'model', parts: [{ functionCall: { name: 'weather', args: { city: 'Lahore' } } }] });
  assert.deepEqual(r.contents[2], { role: 'user', parts: [{ functionResponse: { name: 'weather', response: { temp: 21 } } }] });
});
test('round trip openai -> anthropic -> openai', () => {
  const back = convert(convert(oa, { from: 'openai', to: 'anthropic' }), { from: 'anthropic', to: 'openai' });
  assert.deepEqual(back, oa);
});
test('round trip openai -> gemini -> openai keeps meaning', () => {
  const back = convert(convert(oa, { from: 'openai', to: 'gemini' }), { from: 'gemini', to: 'openai' });
  assert.equal(back[0].content, 'Be brief.'); assert.equal(back[2].tool_calls[0].function.name, 'weather'); assert.equal(back[3].role, 'tool'); assert.equal(back[3].tool_call_id, back[2].tool_calls[0].id); assert.equal(back.at(-1).content, 'Thanks');
});
test('consecutive user messages merge for anthropic', () => {
  const r = convert([{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }], { from: 'openai', to: 'anthropic' });
  assert.equal(r.messages.length, 1); assert.equal(r.messages[0].content.length, 2);
});
test('anthropic system param + string content', () => assert.equal(parse([{ role: 'user', content: 'hi' }], 'anthropic', { system: 'S' })[0].text, 'S'));
test('multiple tool results in one anthropic turn become separate tool messages', () => {
  const a = { messages: [{ role: 'assistant', content: [{ type: 'tool_use', id: 'a', name: 'f', input: {} }, { type: 'tool_use', id: 'b', name: 'g', input: {} }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a', content: 'ra' }, { type: 'tool_result', tool_use_id: 'b', content: 'rb' }] }] };
  const r = convert(a, { from: 'anthropic', to: 'openai' });
  assert.deepEqual(r.map((m) => m.role), ['assistant', 'tool', 'tool']); assert.equal(r[0].tool_calls.length, 2);
});
test('bad provider', () => assert.throws(() => convert([], { from: 'x', to: 'openai' })));
