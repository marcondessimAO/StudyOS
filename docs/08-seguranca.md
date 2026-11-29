# 08 · Segurança

Modelo de ameaça: instância pessoal exposta na internet. Principais riscos: acesso não autorizado aos dados,
vazamento de segredos, perda de dados e conteúdo malicioso renderizado nas notas.

## Autenticação

- Senha única (`APP_PASSWORD`) comparada em **tempo constante**: compara os HMAC-SHA256 (chave `AUTH_SECRET`) da senha digitada e da configurada, que têm sempre o mesmo tamanho (`src/lib/auth.ts`, só Web Crypto).
- Se `APP_PASSWORD` ou `AUTH_SECRET` não estiverem definidos, o login responde `500` e registra o motivo no log: nunca há login sem senha configurada.
- Cookie `studyos_auth`: valor = `<expiração em segundos epoch>.<HMAC-SHA256(AUTH_SECRET) em base64url>`; flags `HttpOnly`, `Secure`, `SameSite=Lax`, validade de 30 dias.
- Trocar `AUTH_SECRET` invalida todas as sessões.
- Rate limit no login: 5 tentativas/minuto por IP, janela deslizante (em memória; suficiente para instância única). IP = primeiro valor de `X-Forwarded-For` (o Caddy preenche), senão `local`. A 6ª tentativa recebe `429` com `Retry-After`.
- Middleware do Next.js protege todas as páginas e `/api/*`. Livres: `/login`, `/api/login`, `/api/health`, arquivos do Next e estáticos, e `/dev/*` só em desenvolvimento. Página sem cookie válido → redireciona para `/login?next=<rota>` (o `next` só aceita caminhos internos); `/api/*` sem cookie → `401`.
- Os handlers da API conferem o cookie de novo (defesa em profundidade, além do middleware).

## Proteção de requisições

- Rotas que alteram dados (incluindo login e logout) aceitam só JSON e checam o cabeçalho `Origin` (defesa contra CSRF somada ao `SameSite=Lax`):
  - aceito se o host do `Origin` for igual ao header `Host` da requisição;
  - quando `DOMAIN` está definido, também aceito `Origin: https://DOMAIN`;
  - sem `Origin` (ou `Origin: null`) → `403`. Clientes como `curl` precisam enviar o header (`-H "Origin: http://localhost:3000"`).
- Toda entrada validada por esquema; tamanhos máximos em todos os textos.
- Queries apenas via Prisma (parametrizadas); nenhum SQL concatenado.

## Conteúdo e XSS

- React escapa texto por padrão; não usar `dangerouslySetInnerHTML`.
- Markdown das notas (V2) renderizado com HTML desabilitado e saída sanitizada.
- Cabeçalhos via Caddy: `Content-Security-Policy` restritiva, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `Strict-Transport-Security`.

## Segredos

- Nenhum segredo no repositório; `.env` está no `.gitignore` e só `.env.example` é versionado.
- Chave de IA apenas no servidor.

## Infraestrutura

- Postgres sem porta publicada; acessível só pela rede interna do Compose.
- Contêiner do app roda como usuário não-root (`USER node`).
- Atualizações de imagens base mensais; Dependabot ou `npm audit` no CI.
- Backups diários fora da VPS (ver [07-deploy](07-deploy.md)).

## Checklist antes de ir para produção

- [ ] `APP_PASSWORD` forte e `AUTH_SECRET` aleatório de 32 bytes
- [ ] Porta 5432 fechada no firewall
- [ ] HTTPS ativo e redirecionamento de HTTP
- [ ] Backup rodando e restauração testada
- [ ] Rate limit do login testado
