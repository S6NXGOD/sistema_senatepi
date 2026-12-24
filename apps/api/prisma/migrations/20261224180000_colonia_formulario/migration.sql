-- O FORMULÁRIO, OS AVISOS E O DETALHE DE CADA ACOMODAÇÃO (24/12/2026).
--
-- A diretoria passa a montar, por temporada, o que o filiado preenche na
-- reserva (campos que dá para pedir, deixar opcionais ou não perguntar, e
-- perguntas próprias da temporada), o "Bom saber antes de ir" que aparece na
-- página e no comprovante, e uma linha de detalhe de cada acomodação ("de
-- frente para o mar"). As respostas ficam gravadas junto da reserva e da
-- inscrição no sorteio — com o texto da pergunta do dia, para a mudança de
-- uma pergunta não reescrever o que alguém respondeu.
--
-- Tudo opcional, idempotente e SEM BACKFILL: formulário vazio é o formulário
-- de sempre (o de julho de 2026), e o contêiner anterior segue inserindo
-- reserva sem conhecer nenhuma destas colunas durante a janela de troca.
ALTER TABLE "colonia_temporadas" ADD COLUMN IF NOT EXISTS "formulario" JSONB;
ALTER TABLE "colonia_temporadas" ADD COLUMN IF NOT EXISTS "avisos" TEXT;
ALTER TABLE "colonia_quartos" ADD COLUMN IF NOT EXISTS "detalhe" TEXT;
ALTER TABLE "colonia_reservas" ADD COLUMN IF NOT EXISTS "respostas" JSONB;
ALTER TABLE "colonia_sorteio_inscricoes" ADD COLUMN IF NOT EXISTS "respostas" JSONB;
