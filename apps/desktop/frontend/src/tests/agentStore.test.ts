import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../lib/backend', async () => {
  const wire = await import('../lib/wire');
  return {
    ...wire,
    agentChatPage: vi.fn(),
    agentChats: vi.fn(async () => []),
    agentPendingApprovals: vi.fn(async () => []),
    answerAgentApproval: vi.fn(),
    branchAgentChat: vi.fn(),
    deleteAgentChat: vi.fn(),
    onAgentEvent: vi.fn(),
    renameAgentChat: vi.fn(),
    sendAgentMessage: vi.fn(),
    setAgentChatArchived: vi.fn(),
    stopAgent: vi.fn(async () => undefined),
  };
});

import * as backend from '../lib/backend';
import type { AgentApproval, AgentChat } from '../lib/backend';
import { agentContextOptions } from '../lib/agent';
import { AgentStore } from '../lib/stores/agent.svelte';

function chat(messages: string[]): AgentChat {
  return {
    id: 'chat-1',
    workspaceId: 'shop',
    title: 'Chat',
    messages: messages.map((text, index) => ({ role: index % 2 ? 'assistant' : 'user', blocks: [{ type: 'text', text }] })),
    messageOffset: 0,
    messageCount: messages.length,
  } as unknown as AgentChat;
}

function storeWithChat(driver = '') {
  const store = new AgentStore(driver as never);
  store.syncWorkspaceSelection('shop', [], [], '');
  store.activeChatId = 'chat-1';
  store.activeChat = chat(['first', 'answer', 'second', 'answer two']);
  return store;
}

describe('agent store', () => {
  beforeEach(() => vi.clearAllMocks());

  it('restores context by ID for duplicate names and by name for existing chats', async () => {
    const store = new AgentStore();
    const collections = agentContextOptions([{ id: 'a', name: 'Shop' }, { id: 'b', name: 'Shop' }]);
    const environments = agentContextOptions([{ id: 'x', name: 'Local' }, { id: 'y', name: 'Local', protected: true }]);
    store.syncWorkspaceSelection('shop', collections, environments, 'y');
    expect(store.selectedEnvironment?.label).toBe('Local (2) (protected)');
    vi.mocked(backend.agentChatPage).mockResolvedValueOnce({ ...chat([]), collection: 'b', environment: 'x' });
    await store.openChat('chat-1');
    expect(store.selectedCollection).toMatchObject({ label: 'Shop (2)', ref: 'b' });
    expect(store.selectedEnvironment).toMatchObject({ label: 'Local (1)', ref: 'x' });
    store.syncWorkspaceSelection('shop', agentContextOptions([{ id: 'b', name: 'Orders' }]), [], '');
    expect(store.selectedCollection).toMatchObject({ label: 'Orders', ref: 'Orders' });
    expect(store.environmentId).toBe('');
    store.newChat();
    vi.mocked(backend.agentChatPage).mockResolvedValueOnce({ ...chat([]), collection: 'Orders', environment: 'Local' });
    await store.openChat('chat-1');
    expect(store.collectionId).toBe('b');
    expect(store.environmentId).toBe('');
  });

  it('restores the cut history when an edited message fails to send', async () => {
    vi.mocked(backend.sendAgentMessage).mockRejectedValueOnce(new Error('bridge down'));
    const store = storeWithChat();
    store.startEdit(2, 'second');
    store.draft = 'second, edited';
    await store.send();
    expect(store.activeChat?.messages.map(message => message.blocks[0].text)).toEqual(['first', 'answer', 'second', 'answer two']);
    expect(store.notes?.error).toBe('bridge down');
  });

  it('replaces an unanswered message on retry and keeps one that got an answer', async () => {
    const store = storeWithChat();
    store.activeChat = chat(['first', 'answer', 'second']);
    store.draft = '';
    vi.mocked(backend.sendAgentMessage).mockResolvedValueOnce({ chat: chat(['first', 'answer', 'second']), error: 'Choose a model', warnings: [] } as never);
    await store.retry();
    expect(vi.mocked(backend.sendAgentMessage).mock.calls[0][0]).toMatchObject({ text: 'second', editFrom: 2 });
    expect(store.activeChat?.messages).toHaveLength(3);
    expect(store.draft).toBe('');

    const answered = storeWithChat();
    vi.mocked(backend.sendAgentMessage).mockResolvedValueOnce({ chat: answered.activeChat, error: '', warnings: [] } as never);
    await answered.retry();
    expect(vi.mocked(backend.sendAgentMessage).mock.calls[1][0]).not.toHaveProperty('editFrom');
  });

  it('tracks running and waiting chats', async () => {
    let finish: (value: never) => void = () => {};
    vi.mocked(backend.sendAgentMessage).mockReturnValueOnce(new Promise(resolve => { finish = resolve as never; }));
    const store = storeWithChat();
    store.draft = 'go';
    const sending = store.send();
    expect(store.isRunning('chat-1')).toBe(true);
    expect(store.isRunning('chat-2')).toBe(false);
    store.approvals = [{ id: 'a', chatId: 'chat-1', turnId: 't' } as AgentApproval];
    expect(store.isWaiting('chat-1')).toBe(true);
    expect(store.isWaiting('chat-2')).toBe(false);
    finish({ chat: chat(['first', 'answer', 'second', 'answer two', 'go', 'done']), messages: [], steps: [], text: '', usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 }, hasUsage: false, warnings: [], error: '' } as never);
    await sending;
    expect(store.isRunning('chat-1')).toBe(false);
  });

  it('stops only a turn of the open workspace', async () => {
    vi.mocked(backend.sendAgentMessage).mockReturnValueOnce(new Promise(() => {}));
    const store = storeWithChat('codex');
    store.draft = 'go';
    void store.send();
    store.syncWorkspaceSelection('other', [], [], '');
    await store.stop();
    expect(backend.stopAgent).not.toHaveBeenCalled();
    store.syncWorkspaceSelection('shop', [], [], '');
    store.activeChatId = '';
    await store.stop();
    expect(backend.stopAgent).toHaveBeenCalledTimes(1);
  });
});
