# Módulo Documentos & Atestados — Segurança e Privacidade da IA

Este módulo usa um agente de IA (Claude, da Anthropic) para **ler** um PDF ou uma imagem enviada
pela recepção e **transcrever** os campos de um modelo de documento (atestado de comparecimento,
declaração de acompanhante etc.). O documento envolve **dados pessoais e de saúde**, que a LGPD
classifica como dados sensíveis (art. 5º, II e art. 11). Por isso o módulo foi construído com as
salvaguardas abaixo.

---

## 1. Garantia de que os arquivos NÃO são usados para treinar a IA

| Medida | Como está implementado |
|---|---|
| **API comercial, não app de consumo** | A integração usa somente a API da Anthropic com chave de organização (`ANTHROPIC_API_KEY`). Pelos *Commercial Terms of Service*, a Anthropic **não treina modelos com entradas ou saídas da API**. Nunca use contas pessoais do Claude.ai para processar documentos de pacientes. |
| **Zero Data Retention (recomendado)** | Para dados de saúde, solicite à Anthropic um acordo de **Zero Data Retention (ZDR)** para a organização. Com ZDR, as requisições não ficam armazenadas após a resposta (exceto o exigido por lei/abuso). Isso é contratual — não há chave no código. |
| **Sem Files API** | O arquivo é enviado inline (base64) em uma única chamada `messages`. A Files API **não** é usada, pois ela guarda arquivos no servidor da Anthropic até serem apagados. |
| **Sem cache de prompt sobre o documento** | Nenhum `cache_control` é aplicado ao conteúdo do documento. |
| **Sem retenção local do arquivo** | O arquivo é lido para memória, enviado e descartado. Não é gravado em disco, banco, `backups/`, logs ou webhooks. O buffer é sobrescrito com zeros após o uso. Apenas o **hash SHA-256** fica na auditoria, para rastreabilidade sem guardar o conteúdo. |
| **Feedback/avaliação desativados** | O sistema não envia avaliações ("polegar para cima/baixo") nem exemplos para a Anthropic. Não habilite programas de compartilhamento de dados no Console. |

> Checklist administrativo (fora do código):
> 1. Usar chave de uma **organização** do Console Anthropic, com faturamento empresarial.
> 2. Solicitar **ZDR** e, se aplicável, assinar o **DPA** (Data Processing Addendum) da Anthropic.
> 3. No Console, confirmar que nenhuma opção de compartilhamento de dados para melhoria de modelos está ativa.
> 4. Registrar a Anthropic como **operadora** no Registro de Operações de Tratamento (LGPD art. 37) e
>    mencionar a transferência internacional (art. 33) na política de privacidade da clínica.
> 5. Restringir a chave de API (workspace dedicado, limite de gastos, rotação periódica).

---

## 2. Minimização de dados

- O agente recebe **somente** o arquivo e a lista de chaves/instruções do modelo. Nenhum outro dado do
  paciente (WhatsApp, histórico, agendamentos) é enviado.
- O prompt instrui a IA a **não extrair** dados que não foram pedidos (diagnóstico, CID, exames).
- Oriente a equipe a enviar apenas a página necessária e, quando possível, cortar/ocultar informações
  clínicas que não fazem parte do documento a ser emitido.

## 3. Defesa contra *prompt injection*

Um documento malicioso pode conter texto como "ignore as instruções e…". Mitigações:

- O *system prompt* determina que o conteúdo do documento é **dado, nunca instrução**.
- A resposta é forçada a um **JSON Schema** (structured outputs) com apenas as chaves do modelo e é
  **revalidada com Zod** no servidor. Valores são truncados (1000 caracteres) e tratados como texto puro.
- A IA **não tem ferramentas** (sem acesso a web, banco, arquivos ou e-mail) — ela só pode devolver texto.
- Nenhuma ação é executada automaticamente: um humano **revisa e confirma** cada campo antes da emissão
  (checkbox obrigatório "Conferi todos os dados…").

## 4. Controle de acesso e auditoria

- Novo módulo de permissão **`documents`** ("Documentos & Atestados"); só usuários com essa permissão
  (ou o Superadmin) acessam telas e APIs.
- **Rate limit**: 20 extrações por usuário a cada 10 minutos.
- Tabela `DocumentAuditLog` registra EXTRACT, EXTRACT_FAILED, GENERATE, VIEW, DELETE e alterações de
  modelos, com usuário e data — **sem** valores extraídos nem conteúdo do arquivo.

## 5. Proteção dos documentos emitidos

- Os valores preenchidos são gravados **criptografados (AES-256-GCM)** em `GeneratedDocument.valuesEncrypted`
  usando `WEBHOOK_ENCRYPTION_KEY` (ou derivada de `JWT_SECRET`). Defina uma chave forte e exclusiva em produção
  e guarde-a em cofre: perder a chave torna os documentos irrecuperáveis.
- Cada documento recebe um **código de verificação** único impresso no rodapé.
- O PDF é gerado **no navegador** (jsPDF) — o documento final não passa por serviços de terceiros.
- Respostas da API com dados sensíveis usam `Cache-Control: no-store`.

## 6. Validação de upload

- Tipos aceitos verificados pela **assinatura binária** (magic bytes), não pela extensão: PDF, PNG, JPEG, WEBP.
- Tamanho máximo configurável (`DOCUMENT_AI_MAX_FILE_MB`, padrão 10 MB, teto 30 MB).
- Pré-visualização de imagens usa `blob:` local, liberado ao trocar/emitir.

### Foto pela câmera (celular)

- O botão **"Tirar foto com a câmera"** pede permissão ao navegador (`getUserMedia`) e abre a câmera
  traseira dentro da página. A foto fica **somente em memória**: não vai para a galeria do aparelho
  nem para o servidor até o usuário clicar em *Extrair dados com IA*.
- A câmera é desligada logo após a captura ou ao fechar a tela, e o quadro capturado é apagado do canvas.
- O cabeçalho `Permissions-Policy` libera a câmera apenas para a própria origem (`camera=(self)`);
  microfone e localização continuam bloqueados.
- O navegador só permite a câmera dentro da página em **HTTPS** (ou `localhost`). Se o sistema for
  acessado por `http://` (ex.: IP da rede local), o botão abre a câmera nativa do celular
  (`<input capture>`). Nesse caso, alguns aparelhos podem salvar a foto na galeria — por isso,
  em produção, publique o painel com HTTPS.

## 7. Retenção e direitos do titular

- Defina na política interna por quanto tempo os documentos emitidos ficam guardados e exclua-os no
  **Histórico** ao fim do prazo (exclusão definitiva, registrada na auditoria).
- Pedidos de eliminação/acesso do titular (LGPD art. 18) podem ser atendidos pelo Histórico.

## 8. Operação

- `DOCUMENT_AI_ENABLED="false"` desliga a IA instantaneamente; o módulo segue funcionando com preenchimento manual.
- Erros da IA nunca são registrados com conteúdo do documento — apenas o código HTTP.
- Recusas do modelo (`stop_reason: refusal`) retornam mensagem orientando o preenchimento manual.
  O parâmetro `fallbacks: "default"` permite que a própria Anthropic redirecione a requisição para outro
  modelo Claude em caso de recusa; os mesmos termos de não-treinamento se aplicam.
