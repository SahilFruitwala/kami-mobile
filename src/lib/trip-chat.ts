import { fetch } from 'expo/fetch';

import { API_URL, ApiError, NetworkError, authHeaders } from '@/lib/api/client';
import { tripsApi, type UIMessage } from '@/lib/api/trips';

/**
 * Minimal client for the AI SDK "UI message stream" (trip agent, article chat, Ask your library) (server-sent events of
 * `UIMessageChunk`s), so mobile needs neither `ai` nor `@ai-sdk/react`. Only the parts the chat
 * shows are assembled: text, and tool calls with their input / output / error.
 */

export type ToolState = 'input-streaming' | 'input-available' | 'output-available' | 'output-error';

export type ToolPart = {
  type: string; // `tool-<name>` or `dynamic-tool`
  toolName?: string;
  toolCallId: string;
  state: ToolState;
  input?: unknown;
  output?: unknown;
  errorText?: string;
};

export const isToolPart = (p: UIMessage['parts'][number]): p is UIMessage['parts'][number] & ToolPart =>
  (p.type.startsWith('tool-') || p.type === 'dynamic-tool') && typeof p.toolCallId === 'string';

export const toolName = (p: ToolPart) => (p.type === 'dynamic-tool' ? (p.toolName ?? 'tool') : p.type.slice(5));

type Chunk = { type: string; [k: string]: unknown };

/** Fold one stream chunk into the assistant message being built (returns a new object). */
export function applyChunk(message: UIMessage, chunk: Chunk): UIMessage {
  const parts = [...message.parts];
  const tool = (id: unknown) => parts.findIndex((p) => p.toolCallId === id);
  const setTool = (id: unknown, patch: Partial<ToolPart>, name?: string, dynamic?: boolean) => {
    const i = tool(id);
    if (i >= 0) parts[i] = { ...parts[i], ...patch };
    else parts.push({ type: dynamic ? 'dynamic-tool' : `tool-${name ?? 'unknown'}`, toolName: name, toolCallId: String(id), state: 'input-streaming', ...patch });
  };

  switch (chunk.type) {
    case 'start':
      return withMetadata(typeof chunk.messageId === 'string' ? { ...message, id: chunk.messageId } : message, chunk);
    case 'finish':
    case 'message-metadata':
      return withMetadata(message, chunk);
    case 'text-start':
      parts.push({ type: 'text', text: '', textId: chunk.id });
      break;
    case 'text-delta': {
      let i = parts.findLastIndex((p) => p.type === 'text' && p.textId === chunk.id);
      if (i < 0) {
        parts.push({ type: 'text', text: '', textId: chunk.id });
        i = parts.length - 1;
      }
      parts[i] = { ...parts[i], text: (parts[i].text ?? '') + String(chunk.delta ?? '') };
      break;
    }
    case 'tool-input-start':
      setTool(chunk.toolCallId, { state: 'input-streaming' }, String(chunk.toolName), chunk.dynamic === true);
      break;
    case 'tool-input-available':
      setTool(chunk.toolCallId, { state: 'input-available', input: chunk.input }, String(chunk.toolName), chunk.dynamic === true);
      break;
    case 'tool-input-error':
      setTool(chunk.toolCallId, { state: 'output-error', input: chunk.input, errorText: String(chunk.errorText ?? '') }, String(chunk.toolName));
      break;
    case 'tool-output-available':
      if (chunk.preliminary) break;
      setTool(chunk.toolCallId, { state: 'output-available', output: chunk.output });
      break;
    case 'tool-output-error':
      setTool(chunk.toolCallId, { state: 'output-error', errorText: String(chunk.errorText ?? '') });
      break;
    case 'error':
      throw new Error(String(chunk.errorText ?? 'The assistant hit an error. Try again.'));
    default:
      return message;
  }
  return { ...message, parts };
}

function withMetadata(message: UIMessage, chunk: Chunk): UIMessage {
  const meta = chunk.messageMetadata;
  if (!meta || typeof meta !== 'object') return message;
  const prev = message.metadata && typeof message.metadata === 'object' ? message.metadata : {};
  return { ...message, metadata: { ...prev, ...meta } };
}

const IDLE_TIMEOUT_MS = 90_000;

/**
 * Send one message and stream the agent's reply. `onUpdate` receives the growing assistant
 * message. Resolves with the final message; rejects with ApiError / NetworkError / Error.
 */
export function streamTripChat(tripId: string, text: string, model: string | null, onUpdate: (message: UIMessage) => void, signal: AbortSignal): Promise<UIMessage> {
  return streamUiMessage(tripsApi.chatUrl(tripId), { message: { parts: [{ type: 'text', text }] }, ...(model ? { model } : {}) }, onUpdate, signal);
}

/**
 * POST `body` to an AI SDK UI-message-stream endpoint and assemble the assistant's reply as it
 * streams (trip agent, article chat, Ask your library).
 */
export async function streamUiMessage(path: string, body: unknown, onUpdate: (message: UIMessage) => void, signal: AbortSignal): Promise<UIMessage> {
  const abort = new AbortController();
  const onAbort = () => abort.abort();
  signal.addEventListener('abort', onAbort);
  let idle: ReturnType<typeof setTimeout> | undefined;
  const touch = () => {
    clearTimeout(idle);
    idle = setTimeout(() => abort.abort(), IDLE_TIMEOUT_MS);
  };

  let message: UIMessage = { id: `local-${Date.now()}`, role: 'assistant', parts: [] };
  try {
    touch();
    let res: Awaited<ReturnType<typeof fetch>>;
    try {
      res = await fetch(`${API_URL}${path}`, {
        method: 'POST',
        headers: await authHeaders({ 'content-type': 'application/json', accept: 'text/event-stream' }),
        body: JSON.stringify(body),
        signal: abort.signal,
      });
    } catch {
      throw new NetworkError();
    }
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as { error?: unknown } | null;
      const msg = typeof payload?.error === 'string' ? payload.error : `Request failed (${res.status}).`;
      throw new ApiError(res.status, msg, Number(res.headers.get('retry-after')) || undefined);
    }
    if (!res.body) throw new Error('This device could not read the reply stream.');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch {
        if (signal.aborted) return message;
        throw new NetworkError('The connection dropped before the reply finished.');
      }
      if (chunk.done) break;
      touch();
      buffer += decoder.decode(chunk.value, { stream: true });
      let cut: number;
      while ((cut = buffer.indexOf('\n\n')) >= 0) {
        const event = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        const data = event
          .split('\n')
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trimStart())
          .join('\n');
        if (!data || data === '[DONE]') continue;
        let parsed: Chunk;
        try {
          parsed = JSON.parse(data) as Chunk;
        } catch {
          continue;
        }
        message = applyChunk(message, parsed);
        onUpdate(message);
      }
    }
    return message;
  } finally {
    clearTimeout(idle);
    signal.removeEventListener('abort', onAbort);
  }
}

/** One line describing what a tool call did (web `describeTool`). */
export function describeTool(name: string, input: Record<string, unknown>): string {
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  switch (name) {
    case 'web_search':
      return str(input.query) ? `Searching “${str(input.query)}”` : 'Searching the web';
    case 'read_page': {
      const url = str(input.url);
      try {
        return url ? `Reading ${new URL(url).hostname.replace(/^www\./, '')}` : 'Reading a page';
      } catch {
        return 'Reading a page';
      }
    }
    case 'update_trip':
      return 'Saved trip details';
    case 'shortlist_hotel':
      return str(input.name) ? `Shortlisted ${str(input.name)}` : 'Shortlisted a hotel';
    case 'update_hotel':
      return input.status === 'chosen' ? 'Marked the chosen hotel' : 'Updated a hotel';
    case 'remove_hotel':
      return 'Removed a hotel';
    case 'set_day': {
      const count = Array.isArray(input.items) ? input.items.length : 0;
      return typeof input.day === 'number' ? `Planned day ${input.day} (${count} ${count === 1 ? 'plan' : 'plans'})` : 'Planned a day';
    }
    case 'add_item':
      return str(input.title) ? `Added “${str(input.title)}”${typeof input.day === 'number' ? ` to day ${input.day}` : ''}` : 'Added a plan';
    case 'update_item':
      return str(input.title) ? `Updated “${str(input.title)}”` : 'Updated a plan';
    case 'remove_item':
      return 'Removed a plan';
    default:
      return name.replace(/_/g, ' ');
  }
}
