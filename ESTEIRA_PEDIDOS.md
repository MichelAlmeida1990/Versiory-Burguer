# 🍔 Esteira de Pedidos - Versiory Burguer

## 📋 Descrição do Sistema

Sistema completo de gerenciamento de pedidos com esteira de status em português, permitindo controle total do fluxo desde o pedido até a entrega final.

## 🔄 Fluxo de Pedidos

```
Cliente faz pedido
    ↓
📱 Status: PENDING (Aguardando Confirmação)
    ↓
👨‍💼 Admin confirma pedido
    ↓
📱 Status: CONFIRMED (Confirmado)
    ↓
👨‍🍳 Cozinha inicia preparo
    ↓
📱 Status: PREPARING (Preparando)
    ↓
👨‍🍳 Cozinha marca como pronto
    ↓
📱 Status: READY (Pronto para Retirada)
    ↓
🚚 Entregador pega pedido
    ↓
📱 Status: DELIVERING (Saiu para Entrega)
    ↓
🚚 Entregador finaliza entrega
    ↓
📱 Status: DELIVERED (Entregue)
    ↓
📜 Histórico de Pedidos
```

## 🖥️ Páginas do Sistema

### 1. 🏠 Cardápio (`/`)
- **Função**: Visualização e seleção de produtos
- **Usuários**: Clientes
- **Status**: Não gerencia status

### 2. 👨‍🍳 Cozinha (`/cozinha`)
- **Função**: Preparo dos pedidos
- **Status gerenciados**: `confirmed` → `preparing` → `ready`
- **Ações**:
  - ✅ Confirmar pedido → Iniciar Preparo
  - ⏳ Em preparo → Marcar como Pronto
  - 🟢 Pronto → Aguardando retirada

### 3. 🚚 Entregas (`/entregas`)
- **Função**: Gestão de entregas
- **Status gerenciados**: `ready` → `delivering` → `delivered`
- **Ações**:
  - 📦 Pronto → Iniciar Entrega
  - ✅ Em entrega → Finalizar Entrega

### 4. 📜 Histórico (`/historico`)
- **Função**: Consulta de pedidos finalizados
- **Status**: `delivered` e `cancelled`
- **Recursos**:
  - 🔍 Busca por cliente ou pedido
  - 📊 Estatísticas (total, entregues, cancelados, faturamento)
  - 📅 Filtros por período
  - 📋 Detalhes completos dos pedidos

### 5. 👨‍💼 Admin (`/admin`)
- **Função**: Painel administrativo completo
- **Recursos**:
  - 📊 Dashboard com estatísticas
  - 📋 Esteira visual com 4 colunas
  - ⚙️ Gestão de produtos e categorias
  - 📈 Relatórios e analytics

## 🎨 Interface e Navegação

### Menu de Navegação
- **Desktop**: Menu horizontal com ícones e textos
- **Mobile**: Ícones compactos
- **Cores**: Tema escuro com acentos vermelhos
- **Indicadores**: Status visual por cores

### Cores dos Status
- 🟡 **Amarelo**: `pending`/`confirmed` (aguardando)
- 🔵 **Azul**: `confirmed` (confirmado)
- 🟠 **Laranja**: `preparing` (preparando)
- 🟢 **Verde**: `ready`/`delivered` (pronto/entregue)
- 🟣 **Roxo**: `delivering` (entregando)
- 🔴 **Vermelho**: `cancelled` (cancelado)

## 🔧 Configuração Técnica

### Banco de Dados
- **Tabela principal**: `orders`
- **Histórico**: `order_status_history`
- **Itens**: `order_items`
- **Opções**: `order_item_options`

### API Endpoints
- `PATCH /api/orders/[id]/status` - Atualizar status
- `GET /api/orders/[id]` - Detalhes do pedido
- `POST /api/orders` - Criar pedido

### Componentes React
- `MenuNavegacao` - Navegação global
- `ProductCard` - Cards de produtos
- `ProductOptionsModal` - Modal de opções
- Páginas específicas para cada função

## 📱 Responsividade

- **Mobile**: Layout adaptado com cards empilhados
- **Tablet**: Grid 2 colunas
- **Desktop**: Grid 3-4 colunas
- **Touch**: Botões maiores para fácil toque

## 🔔 Notificações

- **Som**: Notificação sonora para novos pedidos
- **Visual**: Indicadores animados
- **Toast**: Feedback de ações

## 🌐 Idioma

- **100% em português**: Sem termos em inglês
- **Interface**: Textos claros e diretos
- **Status**: Nomes descritivos em português

## 🚀 Como Usar

1. **Cliente faz pedido** pelo cardápio
2. **Admin confirma** no painel administrativo
3. **Cozinha prepara** e marca como pronto
4. **Entregador retira** e finaliza entrega
5. **Histórico** registra tudo automaticamente

## 📊 Benefícios

- ✅ **Fluxo organizado**: Cada etapa clara
- ✅ **Controle total**: Status em tempo real
- ✅ **Histórico completo**: Rastreabilidade total
- ✅ **Interface intuitiva**: Fácil usar
- ✅ **100% português**: Sem barreiras linguísticas
