import { describe, it, expect, beforeEach } from 'vitest';

// localStorage/window não existem no ambiente node do vitest: mock em
// memória. O helper só toca no armazenamento dentro das funções, então
// instalar o mock antes dos testes é suficiente.
const store = new Map<string, string>();
const mockStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => {
    store.set(key, value);
  },
  removeItem: (key: string) => {
    store.delete(key);
  },
  clear: () => {
    store.clear();
  },
};
(globalThis as any).window = { localStorage: mockStorage };
(globalThis as any).localStorage = mockStorage;

import { saveOrderToken, getOrderToken, getStoredOrderTokens } from '../lib/order-tokens';

describe('order tokens (lib/order-tokens)', () => {
  beforeEach(() => {
    store.clear();
  });

  it('guarda e lê o token de um pedido', () => {
    saveOrderToken('pedido-1', 'token-abc');
    expect(getOrderToken('pedido-1')).toBe('token-abc');
  });

  it('retorna null para pedido sem token', () => {
    expect(getOrderToken('pedido-inexistente')).toBeNull();
  });

  it('lista todos os tokens guardados', () => {
    saveOrderToken('pedido-1', 'token-a');
    saveOrderToken('pedido-2', 'token-b');
    const tokens = getStoredOrderTokens();
    expect(tokens).toHaveLength(2);
    expect(tokens).toContainEqual({ id: 'pedido-1', token: 'token-a' });
    expect(tokens).toContainEqual({ id: 'pedido-2', token: 'token-b' });
  });

  it('atualiza o token quando o pedido é criado de novo', () => {
    saveOrderToken('pedido-1', 'token-antigo');
    saveOrderToken('pedido-1', 'token-novo');
    expect(getOrderToken('pedido-1')).toBe('token-novo');
    expect(getStoredOrderTokens()).toHaveLength(1);
  });

  it('ignora id ou token vazios', () => {
    saveOrderToken('', 'token');
    saveOrderToken('pedido-1', '');
    expect(getStoredOrderTokens()).toHaveLength(0);
  });
});
