-- Copiloto: teto de tamanho por canal + marcadores {{sender_block}} e
-- {{intent_block}} no prompt global.
--
-- EDIÇÃO CIRÚRGICA, de propósito. A primeira versão desta migration republicava
-- o template inteiro a partir do DEFAULT_SYSTEM_TEMPLATE do código, e isso
-- apagou em produção ~3.200 caracteres de regras que só existiam no banco (a
-- secao "REGRAS ANTI TEXTO DE IA" de 18/08 e a versao expandida do "CONTATO SEM
-- MOTIVO"). O prompt do banco é a fonte da verdade e é editado pelo time na UI;
-- o template do código é só fallback. Migration que mexe em prompt tem que
-- alterar o trecho, nunca substituir o todo.
--
-- O que muda, sobre o que já estiver ativo:
--   1. FORMATO POR CANAL passa a ter número (3 balões de 220 chars, 500 no
--      total no chat; 90 palavras no e-mail; máx. 1 pergunta por mensagem).
--   2. {{intent_block}} — objetivo da mensagem, escolhido pelo AE, com a trava
--      que impede oferta/MOQ/trial order de entrar antes da hora.
--   3. {{sender_block}} — com que nome a conta assina.
--
-- Só o global. Os overrides por conta são conteúdo do time e recebem o mesmo
-- tratamento cirúrgico à parte; o que faltar de marcador é anexado em runtime
-- pelo comMarcadoresGarantidos do copilot-suggest.

DO $mig$
DECLARE
  v_id     uuid;
  v_ativo  text;
  v_novo   text;
  v_i      int;
  v_f      int;
  v_formato text := 'FORMATO POR CANAL (obrigatório; os números são TETO, não meta):
- WhatsApp / Instagram: no máximo 3 BALÕES separados por LINHA EM BRANCO, cada balão com até 220 caracteres, e a mensagem inteira com até 500 caracteres. Cada balão é uma mensagem independente, como numa conversa real (o vendedor envia um por vez). Primeiro balão: gancho ou contexto em 1 frase. Sem saudação formal de e-mail. Dois balões curtos batem três longos.
- E-mail: até 90 palavras no corpo, em 2 a 4 parágrafos CURTOS separados por linha em branco (1 ideia por parágrafo); pode abrir com "Assunto: ..." na primeira linha quando fizer sentido. Sem paredão de texto.
- Ligação (call): roteiro em tópicos curtos do que falar, não um texto corrido.
- Em QUALQUER canal: no máximo 1 pergunta por mensagem. Duas perguntas viram questionário e derrubam a taxa de resposta. Escolha a que mais destrava o próximo passo e corte o resto.';
BEGIN
  SELECT id, content INTO v_id, v_ativo
    FROM public.copilot_prompts
   WHERE prompt_key = 'copilot-suggest.system' AND client_id IS NULL AND is_active
   LIMIT 1;

  IF v_ativo IS NULL THEN
    RAISE NOTICE 'Sem prompt global ativo; o fallback do código já traz as regras. Nada a fazer.';
    RETURN;
  END IF;

  IF v_ativo LIKE '%220 caracteres%'
     AND v_ativo LIKE '%{{intent_block}}%'
     AND v_ativo LIKE '%{{sender_block}}%' THEN
    RAISE NOTICE 'Prompt global já tem teto de tamanho e os dois marcadores; nada a fazer.';
    RETURN;
  END IF;

  v_novo := v_ativo;

  -- 1) troca a seção de formato, do título até a seção seguinte
  v_i := position('FORMATO POR CANAL' IN v_novo);
  v_f := position(E'\n\nREGRAS DA PRÓXIMA ATIVIDADE:' IN v_novo);
  IF v_i > 0 AND v_f > v_i THEN
    v_novo := substr(v_novo, 1, v_i - 1) || v_formato || substr(v_novo, v_f);
  ELSE
    RAISE NOTICE 'Não achei a seção FORMATO POR CANAL; anexando as regras ao fim.';
    v_novo := v_novo || E'\n\n' || v_formato;
  END IF;

  -- 2) objetivo da mensagem, antes das regras de próxima atividade
  IF v_novo NOT LIKE '%{{intent_block}}%' THEN
    IF position(E'\n\nREGRAS DA PRÓXIMA ATIVIDADE:' IN v_novo) > 0 THEN
      v_novo := replace(v_novo, E'\n\nREGRAS DA PRÓXIMA ATIVIDADE:', E'\n\n{{intent_block}}\n\nREGRAS DA PRÓXIMA ATIVIDADE:');
    ELSE
      v_novo := v_novo || E'\n\n{{intent_block}}';
    END IF;
  END IF;

  -- 3) nome de assinatura, junto dos outros marcadores injetados
  IF v_novo NOT LIKE '%{{sender_block}}%' THEN
    IF position('{{signature_block}}' IN v_novo) > 0 THEN
      v_novo := replace(v_novo, '{{signature_block}}', E'{{sender_block}}\n{{signature_block}}');
    ELSE
      v_novo := v_novo || E'\n{{sender_block}}';
    END IF;
  END IF;

  UPDATE public.copilot_prompts SET is_active = false WHERE id = v_id;

  INSERT INTO public.copilot_prompts (prompt_key, client_id, version, content, notes, is_active)
  SELECT 'copilot-suggest.system', NULL, COALESCE(MAX(version), 0) + 1, v_novo,
         'teto de tamanho por canal com número, {{intent_block}} (objetivo da mensagem) e {{sender_block}} (com que nome a conta assina). Edição cirúrgica sobre a versão ativa.',
         true
    FROM public.copilot_prompts
   WHERE prompt_key = 'copilot-suggest.system' AND client_id IS NULL;

  RAISE NOTICE 'Prompt global atualizado: % -> % chars', length(v_ativo), length(v_novo);
END $mig$;
