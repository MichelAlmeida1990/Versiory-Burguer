# 🚀 PLANO DE IMPLEMENTAÇÃO: Supabase para Clientes

**Data**: 03/02/2026  
**Status**: Pronto para Implementação  
**Duração Estimada**: 4-5 horas

---

## 📋 Checklist de Implementação

### Fase 1: Setup do Banco de Dados (30 min)

- [ ] **1.1** Acessar Supabase Console
- [ ] **1.2** Abrir SQL Editor
- [ ] **1.3** Copiar e executar script `CUSTOMERS_TABLES.sql`
- [ ] **1.4** Verificar se tabelas foram criadas com sucesso
- [ ] **1.5** Verificar se RLS policies foram aplicadas
- [ ] **1.6** Testar uma query básica: `SELECT * FROM customers LIMIT 1`

### Fase 2: Atualizar Autenticação (1-1.5h)

#### 2.1 Página de Login (`/app/login/page.tsx`)
- [ ] Importar `customerAuthService` do novo arquivo
- [ ] Atualizar `handleSignUp()` para usar Supabase
  ```typescript
  const result = await customerAuthService.signUp(email, password, name, phone);
  if (result.success) {
    // Sucesso - redirecionar para confirmar email
  } else {
    // Erro - mostrar mensagem
  }
  ```
- [ ] Atualizar `handleLogin()` para usar Supabase
  ```typescript
  const result = await customerAuthService.signIn(email, password);
  if (result.success) {
    // Sucesso - redirecionar para cardápio
  } else {
    // Erro - mostrar mensagem
  }
  ```
- [ ] Testar signup e login
- [ ] Verificar se dados foram salvos no Supabase

#### 2.2 Contexto de Autenticação (criar novo)
- [ ] Criar `/contexts/customer-auth-context.tsx` novo
- [ ] Usar `customerAuthService` ao invés de localStorage
- [ ] Adicionar real-time subscriptions
- [ ] Integrar com Supabase Auth state changes

#### 2.3 Limpar arquivo antigo
- [ ] Remover/deprecate `customer-auth.ts` (localStorage)
- [ ] Manter como fallback se necessário

### Fase 3: Atualizar Perfil (1-1.5h)

#### 3.1 Página de Perfil (`/app/perfil/page.tsx`)
- [ ] Atualizar `handleSaveProfile()` para usar Supabase
  ```typescript
  const result = await customerAuthService.updateProfile({
    name: profile.name,
    phone: profile.phone,
  });
  ```
- [ ] Atualizar `useEffect()` para buscar do Supabase
  ```typescript
  const profile = await customerAuthService.getProfile();
  setProfile(profile);
  ```
- [ ] Adicionar real-time subscription para atualizações
- [ ] Testar edição de perfil
- [ ] Verificar se dados foram salvos no Supabase

#### 3.2 Endereços
- [ ] Criar serviço `customerAddressService` para gerenciar endereços
- [ ] Atualizar `handleSaveAddress()` para usar Supabase
- [ ] Implementar queries para listar endereços
- [ ] Testar criação/edição de endereços

### Fase 4: Atualizar Componentes (1h)

- [ ] **4.1** Atualizar Header para buscar usuário do Supabase
- [ ] **4.2** Atualizar CartStore se necessário
- [ ] **4.3** Atualizar PedidosPage para usar Supabase
- [ ] **4.4** Atualizar HistoricoPage para usar Supabase
- [ ] **4.5** Criar componente de logout com confirmação

### Fase 5: Testes (1h)

- [ ] **5.1** Testar signup completo
- [ ] **5.2** Testar email de confirmação
- [ ] **5.3** Testar login com dados corretos
- [ ] **5.4** Testar login com dados incorretos
- [ ] **5.5** Testar perfil (visualizar, editar)
- [ ] **5.6** Testar endereços (criar, editar, deletar)
- [ ] **5.7** Testar logout
- [ ] **5.8** Testar isolamento (RLS)
  - Tentar acessar dados de outro cliente (deve falhar)
  - Tentar editar dados de outro cliente (deve falhar)
- [ ] **5.9** Testar sync multi-abas (mudar em uma, refletir em outra)
- [ ] **5.10** Testar em mobile

---

## 🔧 Implementação Detalhada

### Passo 1: Executar Script SQL

```bash
1. Abrir Supabase Console
2. Ir para SQL Editor
3. Colar conteúdo de supabase/CUSTOMERS_TABLES.sql
4. Clicar "Run"
5. Verificar sucesso
```

### Passo 2: Atualizar Login

**Antes (localStorage)**:
```typescript
const success = await customerAuth.login(email, password);
```

**Depois (Supabase)**:
```typescript
const result = await customerAuthService.signIn(email, password);
if (result.success) {
  toast.success("Login realizado!");
  router.push("/cardapio");
} else {
  setError(result.error);
}
```

### Passo 3: Atualizar Perfil

**Antes (localStorage)**:
```typescript
const success = await customerProfile.saveProfile(profile);
```

**Depois (Supabase)**:
```typescript
const result = await customerAuthService.updateProfile({
  name: profile.name,
  phone: profile.phone,
});
if (result.success) {
  toast.success("Perfil atualizado!");
}
```

### Passo 4: Criar Serviço de Endereços

```typescript
// lib/customer-address-service.ts
export const customerAddressService = {
  getAddresses: async () => {
    // Buscar do Supabase (RLS filtra por user)
  },
  createAddress: async (address) => {
    // Inserir no Supabase
  },
  updateAddress: async (id, address) => {
    // Atualizar no Supabase
  },
  deleteAddress: async (id) => {
    // Deletar no Supabase
  },
  setDefault: async (id) => {
    // Marcar como padrão
  },
};
```

### Passo 5: Real-time Subscriptions

```typescript
// Exemplo em customer-auth-context.tsx
useEffect(() => {
  const subscription = supabase
    .from('customers')
    .on('UPDATE', payload => {
      // Atualizar estado quando dados mudarem
      setProfile(payload.new);
    })
    .subscribe();

  return () => {
    subscription.unsubscribe();
  };
}, []);
```

---

## 📊 Estrutura de Arquivos Necessários

```
lib/
├── customer-auth-supabase.ts (novo)     ← Autenticação com Supabase
├── customer-address-service.ts (novo)   ← Gerenciar endereços
├── customer-auth.ts (antigo)            ← Deprecate ou remover

contexts/
├── customer-auth-context.tsx (novo)     ← Context com Supabase

app/
├── login/
│   └── page.tsx (atualizar)             ← Usar novo serviço
├── perfil/
│   └── page.tsx (atualizar)             ← Usar novo serviço
├── pedidos/
│   └── page.tsx (atualizar)             ← Usar novo serviço
└── historico/
    └── page.tsx (atualizar)             ← Usar novo serviço
```

---

## 🔐 Segurança - RLS Policies

### Como Funciona:

1. **Cliente faz login**
   ```typescript
   await supabase.auth.signInWithPassword({ email, password });
   ```

2. **Supabase cria sessão com JWT**
   - Token contém `user_id`
   - Enviado em todas as requisições

3. **RLS Policy verifica token**
   ```sql
   WHERE customer_id = auth.uid()
   ```
   - Se `customer_id` não bate com `auth.uid()`, query falha
   - Cliente A não consegue ver dados de Cliente B

4. **Resultado**
   - ✅ Cada cliente só vê seus próprios dados
   - ❌ Impossível acessar dados alheios
   - 🔒 Seguro por padrão

---

## 📱 Real-time Subscriptions

### Exemplo: Sincronizar Perfil entre Abas

**Aba 1**: Edita perfil → Supabase atualiza
**Aba 2**: Recebe notificação em tempo real → Atualiza UI

```typescript
const subscription = supabase
  .from('customers')
  .on('UPDATE', (payload) => {
    // Atualizar perfil na Aba 2 automaticamente
    setProfile(payload.new);
  })
  .subscribe();
```

---

## 🚨 Possíveis Problemas e Soluções

### Problema 1: Email já existe
**Solução**: Mensagem clara no signup
```typescript
if (result.error?.includes("already registered")) {
  return "Este e-mail já está registrado";
}
```

### Problema 2: RLS bloqueando queries legítimas
**Solução**: Verificar policy está correta
```sql
-- Verificar
SELECT * FROM customer_addresses WHERE customer_id = auth.uid();
```

### Problema 3: Novo cliente não recebe email de confirmação
**Solução**: Verificar email no Supabase Console
```
Supabase → Auth → Logs de Email
```

### Problema 4: Performance lenta ao carregar perfil
**Solução**: Adicionar índices e paginação
```sql
CREATE INDEX idx_customers_created_at ON customers(created_at DESC);
```

---

## 📚 Referências

### Documentação Supabase:
- [Supabase Auth](https://supabase.com/docs/guides/auth)
- [Row Level Security](https://supabase.com/docs/guides/auth/row-level-security)
- [Realtime Subscriptions](https://supabase.com/docs/guides/realtime)

### Arquivos do Projeto:
- `supabase/CUSTOMERS_TABLES.sql` - Schema SQL
- `lib/customer-auth-supabase.ts` - Serviço de auth
- `ANALISE_LOCALSTORAGE_VS_SUPABASE.md` - Análise comparativa

---

## ✅ Checklist Final

### Antes de Fazer Deploy:
- [ ] Todos os testes passam
- [ ] RLS policies verificadas
- [ ] Performance aceitável
- [ ] Email de confirmação funciona
- [ ] Logout seguro
- [ ] Dados sincronizam entre abas
- [ ] Mobile responsivo
- [ ] Tratamento de erros completo

### Após Deploy:
- [ ] Monitorar Supabase logs
- [ ] Verificar performance
- [ ] Testar com clientes reais
- [ ] Corrigir bugs encontrados

---

## 🎯 Próximas Etapas (Após Implementação)

1. **Migração de dados**
   - Ferramenta para migrar clientes antigos

2. **Two-Factor Authentication**
   - SMS/Email 2FA

3. **Social Login**
   - Google, Facebook, GitHub

4. **Recuperação de Senha**
   - Email de reset

5. **Histórico e Preferências**
   - Produtos favoritos
   - Pedidos recentes
   - Recomendações

---

**Status**: 🟢 Pronto para começar!

**Próximo passo**: Executar script SQL e começar Fase 1 ✅
