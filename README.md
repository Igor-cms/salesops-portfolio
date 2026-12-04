# SalesOps

Demonstração de uma plataforma de operações comerciais com CRM, planejamento de vendas e gestão de contas.

> **Projeto de portfólio:** use somente o Supabase local e os dados sintéticos incluídos. Não conecte este código a uma instância de produção.

## Funcionalidades

- Dashboard de vendas, pipeline, metas e comissões
- Gestão de clientes, reuniões, atividades e tarefas
- Planejamento comercial e acompanhamento de resultados
- Portal de contas e permissões por função
- Integrações opcionais com serviços externos por Supabase Edge Functions

## Tecnologias

- React 18, TypeScript, Vite e Tailwind CSS
- Supabase: PostgreSQL, Auth, Storage e Edge Functions
- Vitest para testes unitários e ESLint para lint

## Requisitos

- Node.js 20 ou superior e npm
- Docker Desktop em execução (ou outro runtime compatível com Docker)
- Git

O Supabase local baixa vários containers na primeira inicialização e pode exigir alguns GB de espaço em disco. O dashboard, as migrations e os dados de exemplo rodam localmente; integrações externas precisam de credenciais próprias e ficam indisponíveis até serem configuradas.

## Instalação local

1. Clone o repositório e entre na pasta:

   ```sh
   git clone https://github.com/Igor-cms/salesops-portfolio.git
   cd salesops-portfolio
   ```

2. Instale as dependências e inicie o Supabase local:

   ```sh
   npm ci
   npx supabase start
   ```

   A CLI mostra a URL local e a chave **Publishable**. Use essa chave; nunca use uma chave `Secret` no frontend.

3. Crie o arquivo local de ambiente:

   ```sh
   cp .env.example .env.local
   ```

   No PowerShell:

   ```powershell
   Copy-Item .env.example .env.local
   ```

   Edite `.env.local` e preencha `VITE_SUPABASE_PUBLISHABLE_KEY` com a chave Publishable exibida pela CLI. O arquivo não é versionado.

4. Recrie o banco local usando as migrations e os dados sintéticos:

   ```sh
   npx supabase db reset
   ```

   As migrations não incluem chaves de acesso para as chamadas agendadas. Se
   quiser testar os crons locais, crie uma vez o segredo `cron_service_key` no
   SQL Editor do Studio usando a chave **Secret local** mostrada pela CLI:

   ```sql
   SELECT vault.create_secret('<chave Secret local>', 'cron_service_key');
   ```

   Essa chave é somente para a instância local: nunca a coloque no repositório,
   em `.env.example` ou no frontend.

5. Inicie a aplicação:

   ```sh
   npm run dev
   ```

   Abra `http://localhost:5173`. O Supabase Studio fica em `http://localhost:54323`; emails de confirmação locais podem ser consultados no Mailpit em `http://localhost:54324`.

6. Crie uma conta pela tela de autenticação com o email `demo@example.com`. Depois de confirmar o cadastro no Mailpit, atribua a role de demonstração pelo SQL Editor do Studio:

   ```sql
   UPDATE public.profiles
   SET is_approved = true
   WHERE id = (SELECT id FROM auth.users WHERE email = 'demo@example.com');

   INSERT INTO public.user_roles (user_id, role)
   SELECT id, 'owner'::public.app_role
   FROM auth.users
   WHERE email = 'demo@example.com'
   ON CONFLICT (user_id, role) DO NOTHING;
   ```

   Saia e entre novamente para carregar as permissões. Use uma senha local descartável, nunca uma senha real.

## Edge Functions e integrações

As migrations criam a estrutura do banco e agendamentos locais. As integrações
externas ficam inativas até receberem credenciais próprias. Para executar Edge
Functions localmente:

```sh
npx supabase functions serve
```

Funções que dependem de Google, Pipedrive, provedores de IA ou outros serviços precisam de chaves próprias. Configure somente as variáveis necessárias em um arquivo local ignorado pelo Git e passe-o com `--env-file`; não coloque segredos em `VITE_*`, no código ou em commits. Sem essas credenciais, as respectivas integrações não estarão disponíveis.

## Comandos

```sh
npm run dev          # servidor de desenvolvimento
npm run lint         # ESLint
npm test             # testes unitários
npm run build        # build de produção
npm run preview      # pré-visualizar o build
npm run audit:demo   # verifica configuração local e migrations
npx supabase stop    # parar os serviços locais
```

## Estrutura

- `src/` — interface React, componentes, hooks e integrações
- `supabase/migrations/` — histórico de alterações do esquema
- `supabase/functions/` — Edge Functions
- `supabase/seed.sql` — clientes de demonstração sintéticos
- `.env.example` — nomes e valores locais não secretos

## Segurança e publicação

- Não configure nem faça link para um projeto Supabase hospedado neste repositório.
- Não use chaves `Secret` ou `service_role` no navegador.
- Os arquivos `.env*`, exceto `.env.example`, são ignorados pelo Git.
- Não adicione dados reais de clientes, usuários ou integrações.
- Antes de publicar, faça um clone com histórico Git limpo: apagar um segredo ou dado de um arquivo atual não o remove dos commits antigos.
- A publicação do código deve respeitar as autorizações e licenças aplicáveis.
