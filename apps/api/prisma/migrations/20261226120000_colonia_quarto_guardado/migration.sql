-- O QUARTO RESERVA DA DIRETORIA (26/12/2026).
--
-- "São 6 quartos disponíveis, porém queríamos deixar 1 reservado já para um
-- diretor (…) que ele não entra no sorteio e nem fica disponível para
-- reservar no lote." A diretoria guarda um quarto de um lote: ele sai do link
-- e do sorteio até alguém liberar, mesmo que uma pessoa seja alocada nele e
-- depois a reserva dela seja cancelada.
--
-- É do QUARTO DAQUELE LOTE (a acomodação já é por lote), não da temporada: o
-- lote que esgotou fica como está — ninguém sai — e os outros guardam o deles.
--
-- Só acrescenta: todo quarto de hoje nasce "não guardado", e o insert do
-- contêiner anterior, que não conhece as colunas, também.
ALTER TABLE "colonia_quartos" ADD COLUMN IF NOT EXISTS "guardado" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "colonia_quartos" ADD COLUMN IF NOT EXISTS "guardado_motivo" TEXT;
ALTER TABLE "colonia_quartos" ADD COLUMN IF NOT EXISTS "guardado_em" TIMESTAMP(3);
ALTER TABLE "colonia_quartos" ADD COLUMN IF NOT EXISTS "guardado_por" TEXT;
