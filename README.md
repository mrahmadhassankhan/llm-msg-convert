# llm-msg-convert

Convert chat messages, tool calls and tool results between OpenAI, Anthropic and Gemini formats. Switch providers without rewriting your history.

Zero dependencies. ESM, with TypeScript types. Node 18+.

```sh
npm install llm-msg-convert
```

## Usage

```js
import convert from "llm-msg-convert";

// OpenAI history -> Anthropic ({ system, messages })
const a = convert(openaiMessages, { from: "openai", to: "anthropic" });
await anthropic.messages.create({ model, max_tokens: 1024, ...a });

// Anthropic -> Gemini ({ systemInstruction, contents })
const g = convert({ system, messages }, { from: "anthropic", to: "gemini" });
```

What it handles: system prompts, text, assistant tool calls (arguments string vs object), tool results (separate `tool` messages vs `tool_result` blocks vs `functionResponse`), merging of consecutive same-role turns that Anthropic and Gemini require, and matching call ids that Gemini does not have.

Not covered: images and audio parts (pass them through yourself).

`parse(input, from)` gives you the neutral format and `emit(messages, to)` writes it out.

## License

MIT, by Ahmad Hassan Khan (Hassan AI Labs).
