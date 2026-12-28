# EventHub

Plataforma web full-stack para eventos privados, com convites individuais, missões secretas, premiação por votação, sorteios sem repetição e placar de desafios.

O projeto nasceu de uma necessidade real: organizar uma confraternização de fim de ano com dez participantes, sem exigir instalação de aplicativos ou passar um único celular entre todos. Esta edição de portfólio é independente, usa dados fictícios e não está conectada ao evento original.

## Funcionalidades
- Dois perfis: organização e participante, com convites individuais por token.
- Missões privadas, pontuação e encerramento pelo organizador.
- Votação confidencial em 16 categorias, um voto por participante/categoria, bloqueio de autovoto e apuração automática, incluindo empates.
- Paranoia e Verdade ou Desafio: cartas únicas por rodada e sorteio compartilhado.
- Placar de distância e classificação.
- Interface responsiva e persistência SQLite.

## Arquitetura

```mermaid
flowchart LR
  A[Participante] --> UI[React + TypeScript]
  B[Organização] --> UI
  UI -->|HTTP JSON + Bearer token| API[Node.js HTTP]
  API --> Domain[Regras do evento]
  Domain --> DB[(SQLite)]
```

| Camada | Tecnologia |
|---|---|
| Frontend | React, TypeScript, Vite, CSS |
| Backend | Node.js 24, HTTP nativo |
| Persistência | SQLite nativo, SQL parametrizado |
| Testes | Node Test Runner |
| Segurança | HMAC-SHA256, tokens aleatórios, autorização por papel |

## Executar localmente

Requisitos: Node.js 24+ e npm.

```bash
npm ci
npm run dev
```

O terminal imprime o link administrativo local em `http://localhost:3000`. Abra-o, copie os convites de participantes e abra-os em outros navegadores ou janelas. Os dados persistem em `data/event.sqlite`; credenciais locais são geradas automaticamente e armazenadas em `data/local-secrets.json`, ambos ignorados pelo Git.

```bash
npm test
npm run build
npm start
```

A versão de produção serve os arquivos compilados e a API pelo mesmo servidor. O padrão é escutar apenas na interface local. Para publicar em rede, configure HTTPS, proteção contra abuso, variáveis de ambiente `EVENT_SECRET` e `ADMIN_TOKEN` distintas (32 caracteres ou mais), e volume persistente para `data/`. Não publique os links administrativos nem os arquivos de dados. O projeto não é um serviço multi-evento nem possui recuperação de conta.

## Decisões e limites

- A versão original foi hospedada em ChatGPT Sites, com Workers e D1. Para tornar o código reproduzível fora da hospedagem original, esta edição usa Node.js e SQLite local.
- A identidade é vinculada ao convite; quem possui o token consegue atuar como aquele participante. Os tokens não são senhas de usuário e não são transmitidos por parâmetros de consulta.
- A votação é confidencial na interface, não criptograficamente anônima: o banco mantém a identidade do eleitor para aplicar unicidade. A apuração publicada é calculada diretamente dos votos; não há ajuste manual dos vencedores.
- O SQLite e o backend síncrono serializam as operações dentro de um único processo. Escala horizontal, auditoria externa, testes E2E de navegador e rate limiting são melhorias futuras.
- As questões e os participantes desta edição são fictícios; não há dados ou credenciais do evento real.
- Desenvolvimento assistido por IA, com adaptação e validação técnica para a edição de portfólio.

## Estrutura
- `src/` — interface React responsiva
- `server/content.mjs` — conteúdo fictício
- `server/event.mjs` — domínio, autorização e persistência
- `server/schema.sql` — esquema e restrições
- `server/index.mjs` — servidor HTTP
- `tests/` — testes de integração do domínio com SQLite
