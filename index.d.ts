export type Provider = 'openai' | 'anthropic' | 'gemini';
export interface CanonicalMessage { role: 'system' | 'user' | 'assistant'; text: string; toolCalls?: { id: string; name: string; args: any }[]; toolResults?: { id: string; name?: string; content: string; isError?: boolean }[] }
export function convert(input: any, opts: { from: Provider; to: Provider; system?: string }): any;
export function parse(input: any, from: Provider, opts?: { system?: string }): CanonicalMessage[];
export function emit(messages: CanonicalMessage[], to: Provider): any;
export default convert;
