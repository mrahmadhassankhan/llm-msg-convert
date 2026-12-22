// Convert chat messages (text, tool calls, tool results) between OpenAI, Anthropic and Gemini formats.
const textOf = (c) => typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => (typeof p === 'string' ? p : p.text ?? '')).join('') : c == null ? '' : String(c);
const parseJSON = (s) => { if (typeof s !== 'string') return s ?? {}; try { return JSON.parse(s || '{}'); } catch { return { _raw: s }; } };
let uid = 0; const newId = () => `call_${Date.now().toString(36)}${(uid++).toString(36)}`;

// ---------- parse: provider format -> canonical [{role, text, toolCalls:[{id,name,args}], toolResults:[{id,name,content,isError}]}]
function fromOpenAI(input) {
  const msgs = Array.isArray(input) ? input : input.messages; const out = []; const names = {};
  for (const m of msgs) {
    if (m.role === 'system' || m.role === 'developer') out.push({ role: 'system', text: textOf(m.content) });
    else if (m.role === 'tool') out.push({ role: 'user', text: '', toolResults: [{ id: m.tool_call_id, name: names[m.tool_call_id] ?? m.name, content: textOf(m.content) }] });
    else if (m.role === 'assistant') { const tc = (m.tool_calls ?? []).map((t) => { names[t.id] = t.function.name; return { id: t.id, name: t.function.name, args: parseJSON(t.function.arguments) }; }); out.push({ role: 'assistant', text: textOf(m.content), toolCalls: tc }); }
    else out.push({ role: 'user', text: textOf(m.content) });
  }
  return out;
}
function fromAnthropic(input, opts = {}) {
  const msgs = Array.isArray(input) ? input : input.messages; const sys = Array.isArray(input) ? opts.system : input.system; const out = [];
  if (sys) out.push({ role: 'system', text: textOf(sys) });
  const names = {};
  for (const m of msgs) {
    const blocks = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content;
    const text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('');
    if (m.role === 'assistant') { const tc = blocks.filter((b) => b.type === 'tool_use').map((b) => { names[b.id] = b.name; return { id: b.id, name: b.name, args: b.input ?? {} }; }); out.push({ role: 'assistant', text, toolCalls: tc }); }
    else { const tr = blocks.filter((b) => b.type === 'tool_result').map((b) => ({ id: b.tool_use_id, name: names[b.tool_use_id], content: textOf(b.content), isError: !!b.is_error })); out.push({ role: 'user', text, toolResults: tr }); }
  }
  return out;
}
function fromGemini(input, opts = {}) {
  const contents = Array.isArray(input) ? input : input.contents; const sysI = Array.isArray(input) ? opts.system : (input.systemInstruction ?? input.system_instruction); const out = [];
  if (sysI) out.push({ role: 'system', text: typeof sysI === 'string' ? sysI : textOf((sysI.parts ?? []).map((p) => p.text)) });
  const pending = []; // ids of calls awaiting results, by name
  for (const c of contents) {
    const parts = c.parts ?? []; const text = parts.filter((p) => p.text != null).map((p) => p.text).join('');
    if (c.role === 'model') {
      const tc = parts.filter((p) => p.functionCall || p.function_call).map((p) => { const f = p.functionCall ?? p.function_call; const id = f.id ?? newId(); pending.push({ id, name: f.name }); return { id, name: f.name, args: f.args ?? {} }; });
      out.push({ role: 'assistant', text, toolCalls: tc });
    } else {
      const tr = parts.filter((p) => p.functionResponse || p.function_response).map((p) => { const f = p.functionResponse ?? p.function_response; const i = pending.findIndex((x) => x.name === f.name); const id = f.id ?? (i >= 0 ? pending.splice(i, 1)[0].id : newId()); const r = f.response; return { id, name: f.name, content: r && typeof r === 'object' && Object.keys(r).length === 1 && 'result' in r ? textOf(r.result) : typeof r === 'string' ? r : JSON.stringify(r) }; });
      out.push({ role: 'user', text, toolResults: tr });
    }
  }
  return out;
}
const PARSE = { openai: fromOpenAI, anthropic: fromAnthropic, gemini: fromGemini };

// ---------- emit
function toOpenAI(canon) {
  const out = [];
  for (const m of canon) {
    if (m.role === 'system') out.push({ role: 'system', content: m.text });
    else if (m.role === 'assistant') { const o = { role: 'assistant', content: m.text || (m.toolCalls?.length ? null : '') }; if (m.toolCalls?.length) o.tool_calls = m.toolCalls.map((t) => ({ id: t.id, type: 'function', function: { name: t.name, arguments: JSON.stringify(t.args ?? {}) } })); out.push(o); }
    else { for (const r of m.toolResults ?? []) out.push({ role: 'tool', tool_call_id: r.id, content: r.content }); if (m.text || !(m.toolResults?.length)) out.push({ role: 'user', content: m.text }); }
  }
  return out;
}
function merge(list) { const out = []; for (const m of list) { const l = out[out.length - 1]; if (l && l.role === m.role) l.content.push(...m.content); else out.push({ role: m.role, content: [...m.content] }); } return out; }
function toAnthropic(canon) {
  const system = canon.filter((m) => m.role === 'system').map((m) => m.text).join('\n\n'); const list = [];
  for (const m of canon) {
    if (m.role === 'system') continue;
    if (m.role === 'assistant') { const c = []; if (m.text) c.push({ type: 'text', text: m.text }); for (const t of m.toolCalls ?? []) c.push({ type: 'tool_use', id: t.id, name: t.name, input: t.args ?? {} }); if (c.length) list.push({ role: 'assistant', content: c }); }
    else { const c = []; for (const r of m.toolResults ?? []) c.push({ type: 'tool_result', tool_use_id: r.id, content: r.content, ...(r.isError ? { is_error: true } : {}) }); if (m.text) c.push({ type: 'text', text: m.text }); if (c.length) list.push({ role: 'user', content: c }); }
  }
  const messages = merge(list).map((m) => (m.content.length === 1 && m.content[0].type === 'text' ? { role: m.role, content: m.content[0].text } : m));
  return system ? { system, messages } : { messages };
}
function toGemini(canon) {
  const system = canon.filter((m) => m.role === 'system').map((m) => m.text).join('\n\n'); const list = []; const names = {};
  for (const m of canon) {
    if (m.role === 'system') continue;
    if (m.role === 'assistant') { const p = []; if (m.text) p.push({ text: m.text }); for (const t of m.toolCalls ?? []) { names[t.id] = t.name; p.push({ functionCall: { name: t.name, args: t.args ?? {} } }); } if (p.length) list.push({ role: 'model', content: p }); }
    else { const p = []; for (const r of m.toolResults ?? []) { let v; try { v = JSON.parse(r.content); } catch { v = undefined; } p.push({ functionResponse: { name: r.name ?? names[r.id] ?? 'tool', response: v && typeof v === 'object' && !Array.isArray(v) ? v : { result: r.content } } }); } if (m.text) p.push({ text: m.text }); if (p.length) list.push({ role: 'user', content: p }); }
  }
  const contents = merge(list).map((m) => ({ role: m.role, parts: m.content }));
  return system ? { systemInstruction: { parts: [{ text: system }] }, contents } : { contents };
}
const EMIT = { openai: toOpenAI, anthropic: toAnthropic, gemini: toGemini };
export function convert(input, { from, to, system } = {}) {
  if (!PARSE[from]) throw new Error('llm-msg-convert: "from" must be openai, anthropic or gemini');
  if (!EMIT[to]) throw new Error('llm-msg-convert: "to" must be openai, anthropic or gemini');
  return EMIT[to](PARSE[from](input, { system }));
}
export const parse = (input, from, opts) => PARSE[from](input, opts);
export const emit = (canon, to) => EMIT[to](canon);
export default convert;
