-- FORMULÁRIOS PERSONALIZADOS (27/12/2026).
--
-- "Queremos fazer um formulário de confirmação de presença para uma festa (…).
-- Não quero fazer algo específico para isso, quero alguma funcionalidade do
-- sistema para criar formulários personalizados, aonde podemos colocar até
-- arte e tudo mais." A equipe monta o formulário na tela e divulga o link; as
-- respostas chegam aqui.
--
-- Duas tabelas NOVAS e um tipo NOVO. Nada que já existe é tocado: na janela de
-- troca do deploy o contêiner anterior atende contra este banco sem conhecer
-- nenhum dos três. Pode rodar duas vezes.
DO $$ BEGIN
  CREATE TYPE "StatusFormulario" AS ENUM ('RASCUNHO', 'ABERTO', 'ENCERRADO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "formularios" (
  "id"             TEXT NOT NULL,
  "slug"           TEXT NOT NULL,
  "titulo"         TEXT NOT NULL,
  "descricao"      TEXT,
  "status"         "StatusFormulario" NOT NULL DEFAULT 'RASCUNHO',
  "arte_key"       TEXT,
  "cor"            TEXT,
  "inicio"         TIMESTAMP(3),
  "fim"            TIMESTAMP(3),
  "local_nome"     TEXT,
  "local_endereco" TEXT,
  "local_mapa_url" TEXT,
  "perguntas"      JSONB NOT NULL DEFAULT '[]',
  "encerra_em"     TIMESTAMP(3),
  "limite"         INTEGER,
  "mensagem_final" TEXT,
  "criado_por"     TEXT,
  "created_at"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"     TIMESTAMP(3) NOT NULL,
  CONSTRAINT "formularios_pkey" PRIMARY KEY ("id")
);

-- O endereço do link é um só no sistema inteiro.
CREATE UNIQUE INDEX IF NOT EXISTS "formularios_slug_key" ON "formularios" ("slug");

CREATE TABLE IF NOT EXISTS "formulario_respostas" (
  "id"              TEXT NOT NULL,
  "formulario_id"   TEXT NOT NULL,
  "envio_id"        TEXT NOT NULL,
  "respostas"       JSONB NOT NULL,
  "identificacao"   TEXT,
  "vai"             BOOLEAN,
  "pessoas"         INTEGER NOT NULL DEFAULT 1,
  "ip"              TEXT,
  "user_agent"      TEXT,
  "created_at"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "descartada_em"   TIMESTAMP(3),
  "descartada_por"  TEXT,
  "descarte_motivo" TEXT,
  CONSTRAINT "formulario_respostas_pkey" PRIMARY KEY ("id")
);

-- O MESMO envio não entra duas vezes: internet que cai depois do toque em
-- "Enviar" faz a pessoa tocar de novo.
CREATE UNIQUE INDEX IF NOT EXISTS "formulario_respostas_formulario_id_envio_id_key"
  ON "formulario_respostas" ("formulario_id", "envio_id");
CREATE INDEX IF NOT EXISTS "formulario_respostas_formulario_id_created_at_idx"
  ON "formulario_respostas" ("formulario_id", "created_at");

DO $$ BEGIN
  ALTER TABLE "formulario_respostas"
    ADD CONSTRAINT "formulario_respostas_formulario_id_fkey"
    FOREIGN KEY ("formulario_id") REFERENCES "formularios" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
