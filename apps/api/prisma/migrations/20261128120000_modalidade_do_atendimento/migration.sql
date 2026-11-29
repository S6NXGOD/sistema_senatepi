-- PRESENCIAL OU REMOTO — a modalidade do atendimento (28/11/2026).
--
-- O dono: "o negócio é classificar se o atendimento é remoto ou presencial;
-- faltou isso na hora de cadastrar a triagem e na listagem". O atendimento
-- sabia por onde a pessoa CHEGOU (`canal`) e não como ela é ATENDIDA — e as
-- duas coisas não andam juntas: quem escreve pelo WhatsApp pode vir à sede.
--
-- Sem backfill, de propósito: os registros antigos ficam nulos ("não
-- classificado") em vez de ganhar um valor deduzido do canal, que mentiria
-- nos casos em que os dois divergem. Quem tiver consulta marcada passa a
-- mostrar a da consulta assim que ela for tocada.
--
-- Aditiva e idempotente: na janela de troca do deploy o container ANTIGO
-- atende contra o banco já migrado, e uma coluna nula que ele ignora não o
-- derruba. Ver `senatepi-ddl-a-mao-derruba-o-deploy`.
DO $$ BEGIN
  CREATE TYPE "ModalidadeAtendimento" AS ENUM ('PRESENCIAL', 'REMOTA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "atendimentos" ADD COLUMN IF NOT EXISTS "modalidade" "ModalidadeAtendimento";
