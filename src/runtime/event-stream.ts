import type { RuntimeEvent, RuntimeEventStream } from "./contracts.ts";

export interface RuntimeEventStreamOptions {
  runId: string;
  sessionKey: string;
  now?: () => Date;
  onEvent?: (event: RuntimeEvent) => void;
}

export interface RuntimeEventWriter {
  emit: (stream: RuntimeEventStream, type: string, data?: Record<string, unknown>) => RuntimeEvent;
  list: () => RuntimeEvent[];
}

export function createRuntimeEventWriter(options: RuntimeEventStreamOptions): RuntimeEventWriter {
  let seq = 0;
  const now = options.now || (() => new Date());
  const events: RuntimeEvent[] = [];

  const emit = (
    stream: RuntimeEventStream,
    type: string,
    data: Record<string, unknown> = {}
  ): RuntimeEvent => {
    seq += 1;
    const event: RuntimeEvent = {
      runId: options.runId,
      sessionKey: options.sessionKey,
      seq,
      ts: now().toISOString(),
      stream,
      type: String(type || "event").trim() || "event",
      data: data && typeof data === "object" ? { ...data } : {}
    };
    events.push(event);
    if (typeof options.onEvent === "function") {
      options.onEvent(event);
    }
    return event;
  };

  return {
    emit,
    list: () => events.slice()
  };
}
