-- A TEMPORADA DA COLÔNIA SE CONFIGURA PELA TELA (23/12/2026).
--
-- O lugar, a foto, as praias, o link do mapa, o nome da acomodação e a
-- estrutura dela estavam escritos no código da página pública. Agora são da
-- temporada. Tudo opcional e idempotente: o contêiner antigo não conhece as
-- colunas e continua inserindo durante a janela de troca do deploy.
ALTER TABLE "colonia_temporadas" ADD COLUMN IF NOT EXISTS "local_nome" TEXT;
ALTER TABLE "colonia_temporadas" ADD COLUMN IF NOT EXISTS "local_cidade" TEXT;
ALTER TABLE "colonia_temporadas" ADD COLUMN IF NOT EXISTS "local_destaques" TEXT;
ALTER TABLE "colonia_temporadas" ADD COLUMN IF NOT EXISTS "local_mapa_url" TEXT;
ALTER TABLE "colonia_temporadas" ADD COLUMN IF NOT EXISTS "local_foto" TEXT;
ALTER TABLE "colonia_temporadas" ADD COLUMN IF NOT EXISTS "unidade_nome" TEXT;
ALTER TABLE "colonia_temporadas" ADD COLUMN IF NOT EXISTS "estrutura_unidade" TEXT;

-- A temporada de julho de 2026 passa a guardar o que a página mostrava escrito
-- no código — os mesmos textos, a mesma foto (arquivo estático do web) e o
-- mesmo mapa. Só ela (pelo id que o seed criou) e só se ninguém preencheu
-- ainda: rodar de novo não reescreve nada. Nas instalações sem colônia não há
-- essa linha e nada acontece. O nome do lugar fica vazio de propósito: vazio
-- é "Colônia de Férias do <sigla>", que é o que a página dizia.
UPDATE "colonia_temporadas"
   SET "local_cidade"      = 'Luís Correia · PI',
       "local_destaques"   = 'A 200 metros da Praia de Atalaia e da Praia do Coqueiro.' || chr(10) || 'Perto o suficiente para ir a pé até as praias.',
       "local_mapa_url"    = 'https://maps.app.goo.gl/qmtzkZSe9rb9ZmP78',
       "local_foto"        = '/lc.png',
       "unidade_nome"      = 'Quarto',
       "estrutura_unidade" = '2 camas de casal, 1 cama de solteiro e suportes para redes'
 WHERE "id" = 'colonia-julho-2026'
   AND "local_cidade" IS NULL
   AND "local_destaques" IS NULL
   AND "local_mapa_url" IS NULL
   AND "local_foto" IS NULL
   AND "unidade_nome" IS NULL
   AND "estrutura_unidade" IS NULL;
