---
name: vitral-arch-owasp
description: Use ao criar, evoluir ou revisar serviços, APIs ou módulos de domínio antes do PR no Vitral. Reúne Architecture Fitness (testes determinísticos de camadas), aderência a contrato/OpenAPI e checklist objetivo OWASP Top 10.
metadata:
  version: "1.0.0"
---

# Architecture Fitness e Segurança OWASP (`vitral-arch-owasp`)

Valida fronteiras arquiteturais, compatibilidade de contrato e controles essenciais de segurança **antes** da revisão independente.

## 1. Architecture Fitness (Testes de Camadas)

Regras recomendadas para projetos em camadas ou modulares:

| Camada | Pode depender de | Proibido depender de |
|---|---|---|
| `Domain` | Biblioteca padrão e abstrações puras | ORM/SQL, driver de banco, framework HTTP, `Infrastructure`, `API` |
| `Application` | `Domain` e contratos de caso de uso | ORM/SQL, driver de banco, framework HTTP, `Infrastructure` |
| `Infrastructure` | `Domain`, `Application`, drivers e clientes externos | Camada de apresentação/endpoints (`API`, `UI`) |
| `API` / `UI` | `Application` (e `Infrastructure` apenas na composição DI) | SQL direto, acesso a tabela ou internals de outro módulo |

- **`.NET` (`NetArchTest.Rules`):** teste unitário bloqueando referências indevidas entre assemblies/namespaces.
  ```csharp
  var res = Types.InAssembly(typeof(EntidadeDominio).Assembly)
      .ShouldNot()
      .HaveDependencyOnAny("Dapper", "Microsoft.AspNetCore", "Infrastructure")
      .GetResult();
  Assert.True(res.IsSuccessful, string.Join(", ", res.FailingTypeNames ?? []));
  ```
- **`TypeScript / Node / React`:** regras de fronteira via ESLint (`no-restricted-imports` / boundaries) ou `dependency-cruiser` impedindo importações cruzadas de internals e ciclos entre pacotes.
- **`Flutter / Dart`:** regras de análise estática impedindo que Views acessem Services/SDKs externos direto sem camada de repositório/controller.
- Execute a suíte arquitetural junto dos testes direcionados antes de abrir PR.

## 2. Aderência a Contrato e OpenAPI
- **Contrato-primeiro:** publique/atualize o contrato (`OpenAPI`, schema JSON ou arquivo de contrato) antes de alterar consumidores de front-end ou app.
- **Retrocompatibilidade:** evite renomear/remover campos ou alterar tipos existentes sem versionamento explícito; novos campos opcionais devem ter fallback seguro.
- **Consistência HTTP:** confira verbos, rotas, códigos de status (`200`/`201`/`204`/`400`/`401`/`403`/`404`/`409`/`422`), paginação e datas em ISO-8601.
- **DTO na borda:** nunca exponha entidades de persistência diretamente na resposta HTTP.

## 3. Checklist OWASP Top 10 (Pré-PR)
- **Broken Access Control / IDOR:** valide permissão e titularidade pelo contexto autenticado (`subject`/claims/escopo), nunca confiando apenas em identificadores recebidos no corpo ou URL.
- **SQL Injection:** 100% bind parameters em toda consulta; zero concatenação ou interpolação de entrada do usuário em SQL.
- **Path Traversal:** em uploads, downloads e extração de `.zip`, resolva o caminho canônico e garanta que permaneça dentro do diretório-base permitido (rejeitando `..`, links simbólicos externos e nomes absolutos).
- **CSV / Markdown Injection:** em exportações tabulares, neutralize células iniciadas por `=`, `+`, `-`, `@`; em renderização Markdown/HTML, sanitize saída não confiável.
- **CORS, CSRF e Auth:** configure origens permitidas explícitas (evite `*` com credenciais), aplique proteção CSRF em rotas autenticadas por cookie e confirme autenticação ativa em todas as rotas privadas (rotas públicas exigem desenho aprovado).
- **Zero PII e Segredos:** mascare dados pessoais em logs, exceções e respostas `500`; nunca versione tokens, chaves privadas ou strings de conexão com senha.

## Referência Rápida de Encerramento
- Arquitetura verificada (sem violação de camada)?
- Contrato/OpenAPI sincronizado com consumidores?
- Controles OWASP aplicáveis validados por teste negativo (auth, validação e conflito/estado)?
