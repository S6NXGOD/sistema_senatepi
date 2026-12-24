-- CADA ACOMODAÇÃO DIZ O QUE ELA É (24/12/2026).
--
-- Até aqui o tipo ("Quarto") e as camas eram da TEMPORADA, e de cada
-- acomodação só se sabia "ar ou ventilador". Uma temporada com quartos,
-- apartamentos e chalés juntos — e com TV, frigobar, cozinha — não cabia.
-- Agora cada acomodação guarda o tipo, o nome que a recepção usa, o que tem
-- dentro, até quantas pessoas e as camas.
--
-- Tudo opcional, idempotente e SEM BACKFILL: as acomodações de julho de 2026
-- ficam com estas colunas vazias e continuam aparecendo exatamente como antes
-- ("Quarto 6", "Ventilador", as camas da temporada) — a leitura sabe tratar a
-- coluna vazia. A coluna antiga do ar/ventilador continua sendo gravada: o
-- contêiner anterior a lê durante a janela de troca do deploy.
ALTER TABLE "colonia_quartos" ADD COLUMN IF NOT EXISTS "tipo" TEXT;
ALTER TABLE "colonia_quartos" ADD COLUMN IF NOT EXISTS "nome" TEXT;
ALTER TABLE "colonia_quartos" ADD COLUMN IF NOT EXISTS "comodidades" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "colonia_quartos" ADD COLUMN IF NOT EXISTS "capacidade" INTEGER;
ALTER TABLE "colonia_quartos" ADD COLUMN IF NOT EXISTS "camas" TEXT;
