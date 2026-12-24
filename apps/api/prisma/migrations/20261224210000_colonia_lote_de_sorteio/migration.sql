-- LOTE SÓ DE SORTEIO E A MESMA PESSOA EM VÁRIOS SORTEIOS (24/12/2026).
--
-- "Quem quiser ir entre segunda e sexta pode ir preenchendo no formulário
-- direto, mas pra ir no fim de semana a modalidade é sorteio." A diretoria
-- marca, lote a lote, qual é só de sorteio: nele toda acomodação é sorteada.
--
-- E a pessoa pode concorrer em mais de um sorteio; quem ganha uma vaga sai
-- sozinha das outras filas. Por isso a trava do CPF na fila deixa de ser "um
-- por TEMPORADA" e passa a ser "um por LOTE". A trava de uma VAGA por pessoa
-- (ux_colonia_reserva_cpf_temporada, nas reservas) continua como está.
--
-- A saída de uma fila fica registrada: status CANCELADO (que já existia e
-- nunca foi usado) e o motivo ("Sorteado(a) no Lote 1").
--
-- Na janela de troca do deploy o contêiner anterior segue barrando, no
-- código, a segunda inscrição do mesmo CPF na temporada — o índice mais
-- estreito não deixa passar nada que ele deixaria. O índice novo é criado
-- ANTES de o antigo sair: não há instante sem trava. Os dados de hoje cabem
-- nele (um INSCRITO por temporada é, por força, um por lote).
ALTER TABLE "colonia_lotes" ADD COLUMN IF NOT EXISTS "so_sorteio" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "colonia_sorteio_inscricoes" ADD COLUMN IF NOT EXISTS "motivo_saida" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "ux_colonia_sorteio_cpf_lote" ON "colonia_sorteio_inscricoes" ("lote_id", "cpf") WHERE "status" = 'INSCRITO';
DROP INDEX IF EXISTS "ux_colonia_sorteio_cpf_temporada";
