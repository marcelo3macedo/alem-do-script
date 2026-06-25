# Demonstração de Resiliência em Microsserviços com Circuit Breaker e Garantia de Entrega

## Introdução

Sistemas distribuídos inevitavelmente enfrentam falhas.

Indisponibilidade de serviços externos, lentidão de rede, sobrecarga de infraestrutura e erros temporários fazem parte da realidade de qualquer ambiente de produção.

Por esse motivo, arquiteturas modernas de microsserviços precisam ser projetadas considerando que falhas irão ocorrer.

O objetivo não é evitar falhas, mas garantir que o sistema continue operando mesmo quando parte dos componentes apresenta problemas.

Este projeto foi desenvolvido para demonstrar conceitos fundamentais de resiliência utilizando:

* Node.js
* Docker Compose
* RabbitMQ
* Circuit Breaker
* Dead Letter Queue (DLQ)
* Retry automático
* Processamento assíncrono

O cenário simula uma plataforma de pedidos onde um serviço recebe solicitações e outro realiza o processamento dos pagamentos através de uma integração externa sujeita a falhas.

Mesmo diante de erros, lentidão ou indisponibilidade temporária do provedor externo, o sistema continua operando e garante que nenhum pedido seja perdido.

---

# Objetivo da Demonstração

A proposta é demonstrar como microsserviços podem manter sua operação através da combinação de alguns padrões arquiteturais amplamente utilizados.

Durante a execução da simulação será possível observar:

* Comunicação assíncrona entre serviços
* Desacoplamento através de filas
* Circuit Breaker protegendo integrações instáveis
* Reenfileiramento automático de mensagens
* Dead Letter Queue
* Retentativas automáticas
* Garantia de entrega
* Recuperação automática após falhas

---

# Arquitetura da Solução

A arquitetura foi construída utilizando serviços independentes que se comunicam exclusivamente através de filas.

```text
Orders Service
      ↓
RabbitMQ
      ↓
Payments Service
      ↓
External Gateway
```

O serviço de pedidos não possui qualquer dependência direta do serviço de pagamentos.

Isso significa que mesmo que o processamento esteja indisponível, os pedidos continuam sendo aceitos e armazenados na fila.

---

# Orders Service

Responsável por receber os pedidos.

Exemplo:

```json
{
  "orderId": "123",
  "amount": 150.00
}
```

Ao receber o pedido:

1. Valida os dados.
2. Publica a mensagem na fila.
3. Retorna sucesso ao cliente.

O processamento efetivo ocorre posteriormente.

---

# RabbitMQ

O RabbitMQ atua como camada de desacoplamento.

Seu papel é:

* Armazenar mensagens
* Garantir entrega
* Permitir retries
* Absorver picos de carga

Mesmo que o serviço de pagamentos esteja indisponível temporariamente, as mensagens permanecem armazenadas.

---

# Payments Service

Responsável por consumir os pedidos e processar pagamentos.

Fluxo:

```text
Fila
   ↓
Consumer
   ↓
Gateway Externo
   ↓
Resultado
```

É neste ponto que as falhas simuladas ocorrem.

---

# Simulando Instabilidades

Para representar situações comuns em ambientes reais, foi criado um serviço externo com taxa de falha configurável.

Exemplos:

```text
70% de falha
```

ou

```text
5% de falha
```

Isso permite observar o comportamento da arquitetura sob diferentes níveis de instabilidade.

---

# O Problema Sem Proteção

Imagine o seguinte cenário:

```text
Gateway externo indisponível
```

Sem qualquer mecanismo de proteção:

```text
Pedido
  ↓
Timeout
  ↓
Nova tentativa
  ↓
Timeout
  ↓
Nova tentativa
```

O resultado seria:

* Acúmulo de requisições
* Consumo excessivo de recursos
* Tempo de resposta elevado
* Efeito cascata entre serviços

---

# Circuit Breaker

Para evitar esse cenário, foi implementado o padrão Circuit Breaker.

O objetivo é interromper temporariamente novas chamadas quando um número excessivo de falhas é detectado.

---

## Estados do Circuit Breaker

### CLOSED

Funcionamento normal.

```text
Pedido
   ↓
Gateway
```

Todas as requisições são permitidas.

---

### OPEN

Após atingir o limite configurado de falhas consecutivas.

```text
Pedido
   ↓
Circuit Open
   ↓
Falha imediata
```

Nenhuma chamada é enviada ao gateway.

O sistema falha rapidamente e protege a integração externa.

---

### HALF_OPEN

Após o período de espera.

```text
Pedido teste
     ↓
Gateway
```

Se a chamada funcionar:

```text
HALF_OPEN → CLOSED
```

Se falhar:

```text
HALF_OPEN → OPEN
```

---

# Garantia de Entrega

Um dos objetivos principais da demonstração é garantir que nenhum pedido seja perdido.

Para isso foram utilizados três mecanismos.

---

## Mensagens Persistentes

Todas as mensagens são publicadas como persistentes.

```javascript
channel.sendToQueue(queue, buffer, {
  persistent: true
});
```

Isso garante sobrevivência mesmo após reinicializações do RabbitMQ.

---

## ACK Explícito

Uma mensagem somente é confirmada após processamento bem-sucedido.

```text
Sucesso
   ↓
ACK
```

Caso contrário:

```text
Falha
   ↓
NACK
```

---

## Dead Letter Queue

Mensagens problemáticas não retornam imediatamente para a fila principal.

Fluxo:

```text
Orders
   ↓
Falha
   ↓
DLQ
   ↓
Retry Queue
   ↓
Orders
```

Essa abordagem evita loops agressivos de reprocessamento.

---

# Resultado da Simulação

A execução teve duração aproximada de:

```text
115 segundos
```

Durante esse período:

| Métrica           | Valor |
| ----------------- | ----- |
| Pedidos enviados  | 20    |
| Tentativas totais | 66    |
| Aprovações        | 20    |
| Falhas            | 46    |
| Retries           | 46    |
| Pedidos perdidos  | 0     |

---

# O Que Isso Significa?

Apesar de:

```text
46 falhas
```

o resultado final foi:

```text
20 pedidos aprovados
```

Todos os pedidos chegaram ao destino.

Nenhuma mensagem foi perdida.

---

# Timeline da Simulação

## Fase 1 — Ambiente Instável

O gateway foi configurado com:

```text
70% de taxa de falha
```

Eventos observados:

```text
t+0s
Gateway instável
```

```text
t+9s
Circuit Breaker abre
```

```text
CLOSED → OPEN
```

A partir desse momento o sistema para de enviar requisições ao gateway.

---

## Primeira Tentativa de Recuperação

Após o timeout configurado:

```text
OPEN → HALF_OPEN
```

Uma requisição teste é executada.

O gateway ainda apresenta falhas.

Resultado:

```text
HALF_OPEN → OPEN
```

O sistema continua protegido.

---

## Fase 2 — Recuperação do Gateway

Em tempo de execução foi realizada uma alteração dinâmica:

```text
70% → 5%
```

de taxa de falha.

Sem reiniciar containers.

Sem interromper o ambiente.

---

## Reabertura e Fechamento

Após algumas tentativas bem-sucedidas:

```text
OPEN
   ↓
HALF_OPEN
   ↓
CLOSED
```

O Circuit Breaker volta ao estado normal.

---

# Evolução do Circuit Breaker

Durante toda a execução ocorreram diversas transições.

```text
CLOSED → OPEN
OPEN → HALF_OPEN
HALF_OPEN → OPEN
OPEN → HALF_OPEN
HALF_OPEN → CLOSED
```

Isso demonstra exatamente o comportamento esperado do padrão.

O circuito protege quando necessário e retorna automaticamente quando a dependência se recupera.

---

# O Papel da DLQ

Sem a Dead Letter Queue o comportamento seria:

```text
Falha
 ↓
Retry imediato
 ↓
Falha
 ↓
Retry imediato
```

Conhecido como:

```text
Retry Storm
```

Esse padrão pode derrubar sistemas inteiros.

Com DLQ:

```text
Falha
 ↓
Fila de Retry
 ↓
Aguardar 30 segundos
 ↓
Nova tentativa
```

O sistema ganha tempo para se recuperar.

---

# Detalhes

### Circuit Breaker — Transições

| Horário | De | Para |
|---------|-----|------|
| `14:32:09` | `CLOSED` | 🔴 `OPEN` |
| `14:32:24` | `OPEN` | 🟡 `HALF_OPEN` |
| `14:32:24` | `HALF_OPEN` | 🔴 `OPEN` |
| `14:32:41` | `OPEN` | 🟡 `HALF_OPEN` |
| `14:32:42` | `HALF_OPEN` | 🟢 `CLOSED` |
| `14:32:51` | `CLOSED` | 🔴 `OPEN` |
| `14:33:08` | `OPEN` | 🟡 `HALF_OPEN` |
| `14:33:13` | `HALF_OPEN` | 🔴 `OPEN` |
| `14:33:29` | `OPEN` | 🟡 `HALF_OPEN` |
| `14:33:30` | `HALF_OPEN` | 🟢 `CLOSED` |

### Eventos da Simulação

- `t+000s` Fase 1 iniciada — gateway com 70% de falha
- `t+009s` Circuit Breaker: CLOSED → OPEN
- `t+028s` Envio concluido: 20 pedidos na fila
- `t+039s` Circuit Breaker: OPEN → HALF_OPEN
- `t+042s` Circuit Breaker: HALF_OPEN → CLOSED
- `t+051s` Circuit Breaker: CLOSED → OPEN
- `t+058s` Fase 2 iniciada — recuperando o gateway externo
- `t+058s` Taxa de falha do gateway alterada para 5%
- `t+067s` Circuit Breaker: OPEN → HALF_OPEN
- `t+070s` Circuit Breaker: HALF_OPEN → OPEN
- `t+085s` Circuit Breaker: OPEN → HALF_OPEN
- `t+088s` Circuit Breaker: HALF_OPEN → CLOSED
- `t+115s` Todos os 20 pedidos aprovados!

### Timeline

| Tempo | CB State | Tentativas | Aprovados | Falhos | Retries |
|-------|----------|-----------|-----------|--------|---------|
| 0s | 🟢 `CLOSED` | 0 | 0 | 0 | 0 |
| 3s | 🟢 `CLOSED` | 1 | 0 | 0 | 0 |
| 6s | 🟢 `CLOSED` | 4 | 1 | 3 | 3 |
| 9s | 🔴 `OPEN` | 6 | 1 | 5 | 5 |
| 12s | 🔴 `OPEN` | 8 | 1 | 7 | 7 |
| 15s | 🔴 `OPEN` | 10 | 1 | 9 | 9 |
| 18s | 🔴 `OPEN` | 12 | 1 | 11 | 11 |
| 21s | 🔴 `OPEN` | 14 | 1 | 13 | 13 |
| 24s | 🔴 `OPEN` | 16 | 1 | 15 | 15 |
| 27s | 🔴 `OPEN` | 18 | 1 | 17 | 17 |
| 30s | 🔴 `OPEN` | 20 | 1 | 19 | 19 |
| 33s | 🔴 `OPEN` | 20 | 1 | 19 | 19 |
| 36s | 🔴 `OPEN` | 23 | 1 | 22 | 22 |
| 39s | 🟡 `HALF_OPEN` | 25 | 2 | 23 | 23 |
| 42s | 🟢 `CLOSED` | 27 | 3 | 24 | 24 |
| 45s | 🟢 `CLOSED` | 29 | 5 | 24 | 24 |
| 48s | 🟢 `CLOSED` | 31 | 5 | 26 | 26 |
| 51s | 🔴 `OPEN` | 33 | 5 | 28 | 28 |
| 54s | 🔴 `OPEN` | 35 | 5 | 30 | 30 |
| 57s | 🔴 `OPEN` | 37 | 5 | 32 | 32 |
| 61s | 🔴 `OPEN` | 39 | 5 | 34 | 34 |
| 64s | 🔴 `OPEN` | 39 | 5 | 34 | 34 |
| 67s | 🟡 `HALF_OPEN` | 40 | 5 | 34 | 34 |
| 70s | 🔴 `OPEN` | 44 | 5 | 39 | 39 |
| 73s | 🔴 `OPEN` | 44 | 5 | 39 | 39 |
| 76s | 🔴 `OPEN` | 46 | 5 | 41 | 41 |
| 79s | 🔴 `OPEN` | 48 | 5 | 43 | 43 |
| 82s | 🔴 `OPEN` | 50 | 5 | 45 | 45 |
| 85s | 🟡 `HALF_OPEN` | 52 | 6 | 46 | 46 |
| 88s | 🟢 `CLOSED` | 54 | 8 | 46 | 46 |
| 91s | 🟢 `CLOSED` | 54 | 8 | 46 | 46 |
| 94s | 🟢 `CLOSED` | 54 | 8 | 46 | 46 |
| 97s | 🟢 `CLOSED` | 54 | 8 | 46 | 46 |
| 100s | 🟢 `CLOSED` | 59 | 13 | 46 | 46 |
| 103s | 🟢 `CLOSED` | 59 | 13 | 46 | 46 |
| 106s | 🟢 `CLOSED` | 61 | 15 | 46 | 46 |
| 109s | 🟢 `CLOSED` | 63 | 17 | 46 | 46 |
| 112s | 🟢 `CLOSED` | 65 | 19 | 46 | 46 |
| 115s | 🟢 `CLOSED` | 66 | 20 | 46 | 46 |


---

# Benefícios Observados

A demonstração evidencia diversas vantagens arquiteturais.

### Desacoplamento

O serviço de pedidos continua operando mesmo quando o pagamento falha.

---

### Tolerância a Falhas

Problemas externos não derrubam a aplicação inteira.

---

### Proteção de Dependências

O Circuit Breaker evita sobrecarregar serviços já instáveis.

---

### Recuperação Automática

Não é necessária intervenção manual.

O sistema se recupera sozinho.

---

### Garantia de Entrega

Nenhuma mensagem é perdida.

Mesmo diante de dezenas de falhas.

---

### Escalabilidade

Novos consumers podem ser adicionados sem alterar a arquitetura.

---

# Lições Aprendidas

Em arquiteturas distribuídas, falhas não são exceções.

São eventos esperados.

Por isso padrões como:

* Circuit Breaker
* Retry
* Dead Letter Queue
* Filas Persistentes
* ACK/NACK

devem fazer parte do desenho arquitetural desde o início.

Esses mecanismos transformam falhas temporárias em atrasos controlados, evitando perda de dados e indisponibilidade sistêmica.

---

A simulação demonstrou como uma arquitetura baseada em microsserviços pode continuar funcionando mesmo diante de falhas severas em dependências externas.

Durante a execução, o gateway apresentou uma taxa de falha extremamente alta, o Circuit Breaker entrou em ação diversas vezes e dezenas de tentativas de processamento falharam.

Ainda assim, graças ao uso de filas persistentes, Dead Letter Queues, retries controlados e confirmação explícita de processamento, todos os pedidos foram entregues com sucesso.

Esse é exatamente o objetivo da resiliência em sistemas distribuídos:

> Não impedir que falhas aconteçam, mas garantir que o negócio continue funcionando apesar delas.





# Demonstração de Resiliência em Microsserviços com Circuit Breaker e Garantia de Entrega

Este projeto tem como objetivo demonstrar a aplicação de padrões de resiliência em uma arquitetura baseada em microsserviços, utilizando Node.js, Docker Compose e RabbitMQ.

O cenário simula um sistema de processamento de pedidos composto por dois serviços independentes: um serviço responsável pelo recebimento dos pedidos e outro responsável pelo processamento dos pagamentos. A comunicação entre os serviços ocorre de forma assíncrona por meio de filas, eliminando o acoplamento direto entre os componentes e aumentando a tolerância a falhas.

Para representar instabilidades comuns em ambientes distribuídos, o serviço de pagamento realiza chamadas para uma integração externa simulada, que pode apresentar lentidão, indisponibilidade ou erros temporários. Para evitar que essas falhas impactem todo o sistema, é utilizado o padrão Circuit Breaker, responsável por interromper temporariamente novas tentativas de comunicação quando um limite de falhas é atingido.

Além disso, o sistema implementa mecanismos de garantia de entrega utilizando filas persistentes e confirmação explícita de processamento das mensagens. Quando ocorre uma falha durante o processamento, a mensagem é reenfileirada automaticamente para uma nova tentativa futura, garantindo que nenhum pedido seja perdido.

Durante a execução do ambiente, é possível observar situações em que o serviço externo apresenta falhas, o Circuit Breaker entra em ação para proteger o sistema e, mesmo assim, os pedidos continuam sendo processados posteriormente graças ao mecanismo de reenfileiramento das mensagens.

A demonstração evidencia conceitos importantes de arquiteturas modernas de microsserviços, como comunicação assíncrona, tolerância a falhas, desacoplamento entre serviços, retries automáticos, processamento resiliente e garantia de entrega de mensagens, permitindo analisar como sistemas distribuídos podem manter sua operação mesmo diante de falhas parciais de seus componentes.

---

## Resultados da Simulação

> Executado em 2026-06-25T17:32:03.710Z — duração total: **115s**

### Pedidos

| Métrica | Valor |
|---------|-------|
| Pedidos únicos enviados | 20 |
| Tentativas totais (inclui retries) | 66 |
| Aprovados | 20 (100%) |
| Falhas totais | 46 |
| Reenfileirados (DLQ) | 46 |

**Estado final do Circuit Breaker:** 🟢 `CLOSED`

---

## Análise da Simulação

### O que foi forçado

A simulação opera em duas fases deliberadamente distintas para cobrir o ciclo completo do Circuit Breaker:

**Fase 1 — Instabilidade do gateway (t+0s a t+57s)**
O `external-service` foi configurado com **70% de taxa de falha**. Isso significa que a cada 10 chamadas ao endpoint `/process-payment`, em média 7 retornavam HTTP 500. Essa taxa foi escolhida por ser alta o suficiente para disparar o Circuit Breaker rapidamente mas não absoluta (100%), preservando alguma aleatoriedade realista.

**Fase 2 — Recuperação do gateway (t+58s em diante)**
Em runtime, via `POST /config`, a taxa de falha foi reduzida para **5%**. Essa mudança simula o momento em que o time de infraestrutura resolve o incidente no serviço externo — sem derrubar nem reiniciar nenhum container.

---

### Por que ocorreram tantas falhas (46 no total para 20 pedidos)

Cada número na coluna "Falhas totais" representa uma **tentativa de processamento mal-sucedida**, não um pedido perdido. O mesmo pedido pode ter sido tentado várias vezes:

1. **Tentativa original** — o `payments-service` consome o pedido da fila `orders` e chama o gateway. Com 70% de falha, a maioria retorna erro.
2. **Nack sem requeue** — ao falhar, o consumer faz `channel.nack(msg, false, false)`. A mensagem **não volta imediatamente** para a fila principal; vai para o Dead Letter Exchange (`orders.dlx`).
3. **Fila de retry com TTL** — o `orders.dlx` roteia para `orders.retry`, onde a mensagem aguarda **30 segundos** antes de voltar automaticamente para `orders`.
4. **Nova tentativa** — ao retornar, o pedido é consumido novamente. Se o CB ainda estiver `OPEN`, ele é rejeitado instantaneamente (sem nem chamar o gateway) e reenfileirado de novo.

O resultado é que cada pedido acumulou múltiplas entradas de falha ao longo do tempo. Os 20 pedidos originais geraram **66 tentativas totais** (20 originais + 46 retries), com 46 falhas distribuídas entre erro real do gateway e rejeição pelo CB aberto.

---

### O que causou a abertura do Circuit Breaker (CLOSED → OPEN)

O Circuit Breaker foi configurado com `failureThreshold: 3` — após **3 falhas consecutivas**, o estado muda para `OPEN`.

Na Fase 1, com 70% de taxa de falha, as 3 falhas consecutivas foram atingidas rapidamente (em ~9 segundos). A partir desse momento, qualquer nova mensagem consumida da fila recebe um erro imediato do tipo `CIRCUIT_OPEN — próxima tentativa em Xs`, sem que uma única requisição HTTP chegue ao `external-service`. Esse é exatamente o objetivo do padrão: **proteger o serviço externo sobrecarregado** e **responder rapidamente** em vez de acumular timeouts.

A segunda abertura em `t+51s` ocorreu porque, mesmo após o CB fechar pela primeira vez em `t+42s`, as mensagens que retornaram da DLQ ainda encontraram o gateway com 70% de falha. Três novas falhas consecutivas reabreram o circuito.

---

### O que causou o fechamento do Circuit Breaker (OPEN → HALF_OPEN → CLOSED)

O fechamento segue um processo em duas etapas:

**OPEN → HALF_OPEN** (timeout expirado)
O CB permanece `OPEN` por `timeoutMs: 15000` (15 segundos). Após esse período, ele transita automaticamente para `HALF_OPEN` e permite que **uma única mensagem** passe como requisição de teste. Isso aconteceu em `t+39s`, `t+67s` e `t+85s`.

**HALF_OPEN → OPEN** (teste falhou)
Em `t+39s` e `t+67s`, a tentativa em `HALF_OPEN` falhou (gateway ainda instável), e o circuito voltou para `OPEN` imediatamente, reiniciando o timer de 15s.

**HALF_OPEN → CLOSED** (teste bem-sucedido — `successThreshold: 2`)
O CB foi configurado com `successThreshold: 2` — são necessárias **2 respostas bem-sucedidas consecutivas** para fechar o circuito. Isso evita falsos fechamentos causados por um único sucesso em meio a uma instabilidade. Em `t+42s` (ainda com gateway instável) e em `t+88s` (após a redução para 5% de falha), o CB conseguiu os 2 sucessos necessários e fechou o circuito. A partir de `t+88s`, com o CB `CLOSED` e taxa de falha em 5%, os pedidos represados na DLQ voltaram em ondas e foram todos aprovados até `t+115s`.

---

### Garantia de entrega: nenhum pedido foi perdido

Apesar de 46 falhas registradas, **todos os 20 pedidos foram processados com sucesso**. Isso foi possível pela combinação de três mecanismos:

- **Mensagens persistentes** — publicadas com `{ persistent: true }`, sobrevivem a reinicializações do RabbitMQ.
- **Confirmação explícita** — o consumer só faz `ack` após sucesso confirmado. Falhas resultam em `nack`.
- **Dead Letter Queue com TTL** — mensagens rejeitadas aguardam 30s em `orders.retry` antes de retornar para `orders`, evitando loops de retry infinitos e dando tempo para o sistema se recuperar.
