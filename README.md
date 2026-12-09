# GIUS | Gestão Inteligente nas Unidades de Saúde — Gestores

Aplicação web de gestão administrativa e assistencial para unidades de saúde, criada para a rotina da coordenação da **UPA Rocinha** (Rio de Janeiro). Centraliza serviços, documentos, escalas, estoque, treinamentos e evidências de conformidade em um só lugar, com acesso por perfil.

> **Aviso:** este repositório contém apenas o código da aplicação. Nenhum dado real de pacientes, colaboradores ou da unidade deve ser versionado aqui.

---

## Visão geral

- Aplicação web estática (HTML, CSS e JavaScript), publicada no **GitHub Pages**.
- Instalável no celular e no computador como **PWA** (`manifest.webmanifest`).
- Backend em **Supabase** (banco de dados, autenticação, armazenamento de arquivos e funções).
- **Login por matrícula**, com permissões por perfil: cada pessoa vê, inclui, edita ou exclui apenas o que seu perfil permite.
- Integração com o portal **GIUS | Colaboradores** (login único e disposição de POPs assinados).

## Módulos

| Área | O que faz |
|---|---|
| Painel e Avisos Gerais | Visão geral e comunicados da unidade |
| Central de Serviços | Solicitação, assinatura, impressão e relatório de serviços |
| Calendário | Solicitações e compromissos centralizados |
| Documentos | Guarda e consulta de documentos da unidade |
| POP | Geração de Procedimentos Operacionais Padrão, importação e assinatura pelos gestores |
| Adequação SUBHUE | Acompanhamento de exigências e evidências (POPs assinados, planos de ação) |
| RH e DP | Avaliação de experiência, orientações, advertências e escalas por equipe |
| Escalas | Escala de plantão (12h Dia/Noite), RPA/EXTRA, férias e pendências de cobertura |
| Treinamentos | Cadastro de cursos, participantes e assinatura de presença |
| Entrega de EPI | Controle de entrega por colaborador, com alerta de renovação |
| Guarda de pertences | Registro com QR code e fluxo de liberação autorizada |
| Almoxarifado / DFD | Pedidos, recebimentos e estoque do depósito interno |
| Atestos | Importação de PDFs, assinatura e arquivamento de comprovantes de serviço |
| Rouparia | Entrada e saída de enxoval, diferenças de peso e dashboards |
| PGRSS | Controle de resíduos de serviços de saúde |
| Chat | Conversas individuais, gerais e por setor |

> A lista de módulos acompanha a evolução do projeto e pode variar conforme o perfil de acesso.

## Estrutura do repositório

```
.
├── index.html               # Página principal / ponto de entrada
├── manifest.webmanifest     # Configuração do PWA
├── app.js                   # Lógica principal da aplicação
├── shell.js / shell.css     # Estrutura de navegação (menu, topo, layout)
├── style.css                # Estilos globais
├── perfis.js                # Perfis e regras de permissão
├── sync.js                  # Sincronização de dados
├── pendencias.js            # Painel de pendências
├── calendario-central.js    # Calendário central
├── central-link.js          # Integração com a Central de Serviços
├── js/                      # Scripts auxiliares
├── lib/                     # Bibliotecas de terceiros
├── modulos/                 # Módulos funcionais da aplicação
└── assets/                  # Imagens, logos e ícones
```

## Perfis de acesso

O acesso é controlado em `perfis.js` e reforçado no banco de dados (Supabase). Em linhas gerais:

- **Gestores** — acesso amplo aos módulos de gestão.
- **Coordenações assistenciais** — conjunto reduzido de telas, com permissão de ver, incluir e editar.
- **Demais perfis** — apenas as telas liberadas para a função.

A exclusão de registros é restrita ao gestor responsável.

## Como executar localmente

Por ser um site estático, basta servir a pasta com qualquer servidor HTTP:

```bash
# Python
python3 -m http.server 8080

# ou Node.js
npx serve .
```

Depois acesse `http://localhost:8080`.

### Configuração do Supabase

1. Crie um projeto no [Supabase](https://supabase.com).
2. Aplique as tabelas, políticas de segurança (RLS) e buckets de armazenamento usados pela aplicação.
3. Informe a **URL do projeto** e a **chave pública (anon)** na configuração do front-end.

> Nunca publique no repositório chaves de serviço (`service_role`), senhas, tokens ou arquivos com dados pessoais. A chave `anon` só é segura porque as políticas RLS estão ativas.

## Publicação

O site é publicado pelo **GitHub Pages** a partir da branch `main`:

1. Envie as alterações para o repositório.
2. Em **Settings → Pages**, selecione a branch `main` e a pasta raiz (`/`).
3. Aguarde alguns minutos e acesse o endereço gerado.

## Segurança e privacidade

- Autenticação com verificação em duas etapas nas contas de GitHub e Supabase.
- Políticas RLS no banco; bucket de arquivos privado.
- Documentos assinados (POPs e planos) não podem ser alterados ou excluídos após a assinatura.
- Dados tratados seguem a **LGPD**; não versionar dados pessoais.

## Tecnologias

- HTML5, CSS3 e JavaScript
- PWA (Service Worker e Web App Manifest)
- Supabase (PostgreSQL, Auth, Storage, Edge Functions)
- jsPDF e html2canvas (geração de PDF)
- GitHub Pages

## Autor

**Luís Felipe Wang Serôa da Motta**
Coordenador Administrativo — UPA Rocinha, Rio de Janeiro

## Licença

Todos os direitos reservados. Projeto de uso interno; não é permitido copiar, distribuir ou comercializar sem autorização do autor.
