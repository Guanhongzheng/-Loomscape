import { afterEach, describe, expect, it, vi } from 'vitest';
import { consumeCursorHandoff, writeCursorHandoff } from './handoff';

function memoryStorage(limit = Infinity) {
  const values = new Map<string, string>();
  return {
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (value.length > limit) throw new Error('quota');
      values.set(key, value);
    },
    removeItem(key: string) {
      values.delete(key);
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('cursor workbench handoff', () => {
  it('writes and consumes a handoff once for the matching tab', () => {
    vi.stubGlobal('window', { sessionStorage: memoryStorage() });
    expect(
      writeCursorHandoff({
        tab: 'chat',
        prompt: '上下文',
        images: [{ name: 'one', url: 'data:image/png;base64,a' }],
      }),
    ).toBe(true);
    const consumed = consumeCursorHandoff('chat');
    expect(consumed?.prompt).toBe('上下文');
    expect(consumed?.images).toHaveLength(1);
    expect(consumeCursorHandoff('chat')).toBeNull();
  });

  it('leaves a handoff for another workbench untouched', () => {
    const storage = memoryStorage();
    vi.stubGlobal('window', { sessionStorage: storage });
    writeCursorHandoff({ tab: 'text', prompt: '写给文本创作' });
    expect(consumeCursorHandoff('chat')).toBeNull();
    expect(consumeCursorHandoff('text')?.prompt).toBe('写给文本创作');
  });

  it('queues different destinations and preserves order per tab', () => {
    vi.stubGlobal('window', { sessionStorage: memoryStorage() });
    writeCursorHandoff({ tab: 'chat', prompt: '第一段对话' });
    writeCursorHandoff({ tab: 'voice', prompt: '朗读文稿' });
    writeCursorHandoff({ tab: 'chat', prompt: '第二段对话' });
    expect(consumeCursorHandoff('chat')?.prompt).toBe('第一段对话');
    expect(consumeCursorHandoff('voice')?.prompt).toBe('朗读文稿');
    expect(consumeCursorHandoff('chat')?.prompt).toBe('第二段对话');
    expect(consumeCursorHandoff('chat')).toBeNull();
  });

  it('drops images when the session storage quota is tight', () => {
    let first = true;
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (first) {
          first = false;
          throw new Error('quota');
        }
        values.set(key, value);
      },
      removeItem: (key: string) => values.delete(key),
    };
    vi.stubGlobal('window', { sessionStorage: storage });
    expect(
      writeCursorHandoff({
        tab: 'chat',
        prompt: '仅文本也要保留',
        images: [{ name: 'big', url: 'x'.repeat(10) }],
      }),
    ).toBe(true);
    const consumed = consumeCursorHandoff('chat');
    expect(consumed?.prompt).toBe('仅文本也要保留');
    expect(consumed?.images).toBeUndefined();
  });

  it('removes malformed records instead of replaying them', () => {
    const storage = memoryStorage();
    vi.stubGlobal('window', { sessionStorage: storage });
    storage.setItem('loomscape:cursor-handoff:v1', JSON.stringify({ tab: 'chat', at: 1 }));
    expect(consumeCursorHandoff('chat')).toBeNull();
    expect(storage.getItem('loomscape:cursor-handoff:v1')).toBeNull();
  });

  it('is a no-op outside the browser', () => {
    expect(writeCursorHandoff({ tab: 'chat', prompt: 'x' })).toBe(false);
    expect(consumeCursorHandoff('chat')).toBeNull();
  });
});
