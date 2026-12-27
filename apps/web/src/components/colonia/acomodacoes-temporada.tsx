'use client';

import { useMemo, useState } from 'react';
import { Check, KeyRound, Lock, Pencil, Plus, Shuffle, Ticket, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  COMODIDADES_SUGERIDAS, TIPOS_DE_ACOMODACAO, UnidadeConfig, alternarComodidade, cartoesDasUnidades, chaveDaCategoria, contar,
  concluirNome, guardadasNoCartao, guardadoEm, mudarCartao, nomeRepetido, normalizarTexto, novoCartao, ordenarComodidades, palavrasDaTemporada,
  quantidadeNoCartao, removerCartao, renomearUnidade, resumoDasUnidades, separarUnidade, sorteioNoCartao, temComodidade,
  titulosDasOpcoes, type CartaoDeAcomodacao, type PalavrasDaUnidade,
} from '@/lib/colonia-temporada';
import { guardadosDaConfiguracao } from '@/lib/colonia-guardados';
import { Campo, Contador, Segmentado } from './campos-temporada';
import { ChipsDeComodidades, LinhaDasCamas, iconeDaComodidade, iconeDoTipo } from './comodidades';

/**
 * AS ACOMODAÇÕES DA TEMPORADA (24/12/2026) — "e se tiver quarto, apartamento
 * e chalé? E se eu quiser botar TV?".
 *
 * Antes: um tipo para a temporada inteira e, de cada quarto, só "ar ou
 * ventilador". Agora cada CARTÃO é uma opção que o filiado vai ver ("Chalé com
 * ar e churrasqueira, até 6 pessoas") com quantas existem, quantas ficam para
 * o sorteio, o que tem dentro, as camas e o nome de cada uma — o nome que a
 * recepção usa ("Apto 101"), porque é ele que sai no comprovante.
 *
 * A lista de acomodações é a verdade; o cartão é só o jeito de mexer em
 * várias iguais de uma vez (ver `cartoesDasUnidades`). O que tem reserva
 * chega travado: não sai, não muda de tipo nem de nome, e o que tem dentro só
 * cresce — o servidor recusa de novo se alguém tentar.
 *
 * "Cada chalé pode ser de um jeito" (24/12/2026): o DETALHE ("de frente para
 * o mar") e o "Deixar uma diferente", que tira uma acomodação do cartão das
 * iguais para um cartão só dela.
 *
 * O QUARTO RESERVA (26/12/2026): "Destes, guardados" diz quantas NASCEM com a
 * diretoria, fora do link e do sorteio. O que já existe se guarda e se libera
 * no painel, lote a lote, com quem está na fila à vista — aqui só se lê.
 */
export function AcomodacoesDaTemporada({ unidades, setUnidades }: {
  unidades: UnidadeConfig[];
  setUnidades: (f: (lista: UnidadeConfig[]) => UnidadeConfig[]) => void;
}) {
  // Cartões abertos para edição. Os que vieram prontos chegam fechados (o
  // resumo é o que o filiado vai ver); o cartão novo já chega aberto.
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set());
  const cartoes = useMemo(() => cartoesDasUnidades(unidades), [unidades]);
  // Os mesmos títulos da página (o nome desempata quem é uma só).
  const titulos = useMemo(() => titulosDasOpcoes(cartoes.map((c) => ({ ...c, nomes: c.unidades.map((u) => u.nome) }))), [cartoes]);
  // Dois cartões iguais viram UMA opção na página: avisa quem separou e ainda não mudou nada.
  const iguais = useMemo(() => {
    const chaves = cartoes.map((c) => chaveDaCategoria(c));
    return cartoes.map((_, i) => {
      const j = chaves.findIndex((k, x) => x !== i && k === chaves[i]);
      return j >= 0 && j < i ? titulos[j].titulo : null;
    });
  }, [cartoes, titulos]);
  const temSorteio = unidades.some((u) => !u.guardada && u.modoReserva === 'SORTEIO_OU_MANUAL');
  const temGuardada = unidades.some((u) => u.guardada && !u.guardadaNos);
  const palavras = palavrasDaTemporada(unidades.map((u) => u.tipo));
  const repetido = nomeRepetido(unidades);

  function alternarAberto(grupo: string, aberto?: boolean) {
    setAbertos((s) => {
      const n = new Set(s);
      if (aberto ?? !n.has(grupo)) n.add(grupo);
      else n.delete(grupo);
      return n;
    });
  }

  function adicionarCartao() {
    // Calculado aqui (e não dentro do setState): o grupo novo precisa abrir já.
    const r = novoCartao(unidades);
    setUnidades(() => r.unidades);
    alternarAberto(r.grupo, true);
  }

  function separar(numero: number) {
    const r = separarUnidade(unidades, numero);
    if (!r.grupo) return;
    setUnidades(() => r.unidades);
    alternarAberto(r.grupo, true);
  }

  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {cartoes.map((c, i) => (
          <CartaoDaAcomodacao
            key={c.grupo}
            cartao={c}
            titulo={titulos[i].titulo}
            igualA={iguais[i]}
            aberto={abertos.has(c.grupo)}
            unico={cartoes.length === 1}
            totalNaTemporada={unidades.length}
            onAlternar={() => alternarAberto(c.grupo)}
            onSeparar={separar}
            setUnidades={setUnidades}
          />
        ))}
      </ul>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Button type="button" variant="outline" size="sm" onClick={adicionarCartao} disabled={unidades.length >= 60} className="self-start">
          <Plus className="h-4 w-4" /> Outra acomodação
        </Button>
        <p className="text-sm text-muted-foreground sm:text-right">{resumoDasUnidades(unidades)}</p>
      </div>

      {repetido && (
        <p className="text-xs font-medium text-red-600 dark:text-red-400">
          Duas acomodações se chamam {repetido}. Cada uma precisa de um nome só dela — é ele que sai no comprovante.
        </p>
      )}

      {temSorteio && (
        <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <Ticket className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            As de <strong>sorteio</strong> funcionam como em julho: a fila do sorteio de um lote só abre quando as de
            reserva direta dele acabam, e a diretoria também pode alocar alguém direto.
          </span>
        </p>
      )}

      {temGuardada && (
        <p className="flex items-start gap-2 rounded-lg bg-purple-50 p-3 text-xs text-purple-900 dark:bg-purple-950/30 dark:text-purple-200">
          <KeyRound className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {palavras.o.toUpperCase()} {palavras.singular} <strong>{guardadoEm(palavras)}</strong> não aparece no link nem entra no sorteio.
            No painel da temporada, a diretoria aloca alguém ou libera, lote a lote.
          </span>
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Um cartão: o resumo (fechado) ou os controles (aberto)
// ---------------------------------------------------------------------------

function CartaoDaAcomodacao({ cartao: c, titulo, igualA, aberto, unico, totalNaTemporada, onAlternar, onSeparar, setUnidades }: {
  cartao: CartaoDeAcomodacao;
  titulo: string;
  /** O título de outro cartão IGUAL a este (na página, os dois viram uma opção só); null = nenhum. */
  igualA: string | null;
  aberto: boolean;
  unico: boolean;
  totalNaTemporada: number;
  onAlternar: () => void;
  onSeparar: (numero: number) => void;
  setUnidades: (f: (lista: UnidadeConfig[]) => UnidadeConfig[]) => void;
}) {
  const Icone = iconeDoTipo(c.tipo);
  const n = c.unidades.length;
  const palavras = palavrasDaTemporada([c.tipo]);
  const travado = c.travadas > 0;
  // O sorteio é entre as que não estão guardadas para a diretoria.
  const abertas = c.unidades.filter((u) => !u.guardada);
  const sorteioTravadas = abertas.filter((u) => u.travada && u.modoReserva === 'SORTEIO_OU_MANUAL').length;
  const sorteioLivres = abertas.filter((u) => !u.travada).length;
  // Só as que este salvamento vai criar nascem guardadas; as outras, no painel.
  const novas = c.unidades.filter((u) => !u.guardadaNos).length;
  const guardadasDoPainel = c.unidades.filter((u) => u.guardada && u.guardadaNos).length;
  const mudar = (m: Parameters<typeof mudarCartao>[2]) => setUnidades((l) => mudarCartao(l, c.grupo, m));

  return (
    <li className={cn('rounded-xl border bg-card', aberto && 'border-brand-600/60 shadow-sm')}>
      {/* Cabeçalho: sempre visível */}
      <div className="flex items-start gap-3 p-3 sm:p-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-800 dark:bg-brand-900/30 dark:text-brand-400">
          <Icone className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-tight">{titulo}</p>
          <p className="text-xs text-muted-foreground">
            {contar(n, palavras)} em cada lote
            {c.sorteio > 0 && <> · <span className="text-amber-700 dark:text-amber-400">{c.sorteio === n ? 'todos por sorteio' : `${c.sorteio} por sorteio`}</span></>}
            {c.guardadas > 0 && <> · <span className="text-purple-700 dark:text-purple-300">{c.guardadas} {guardadoEm(palavras, c.guardadas)} para a diretoria</span></>}
            {travado && <> · <Lock className="inline h-3 w-3" /> {c.travadas} com reserva</>}
          </p>
        </div>
        <Button type="button" variant={aberto ? 'default' : 'outline'} size="sm" onClick={onAlternar} className="shrink-0">
          {aberto ? <><Check className="h-4 w-4" /> Pronto</> : <><Pencil className="h-4 w-4" /> Mudar</>}
        </Button>
      </div>

      {igualA && (
        <p className="mx-3 mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 sm:mx-4">
          Ainda igual a <strong>{igualA}</strong>: na página, as duas aparecem juntas. Mude o que esta tem de diferente — o que tem, as camas ou o detalhe.
        </p>
      )}

      {!aberto ? (
        <div className="space-y-2 border-t px-3 pb-3 pt-2.5 sm:px-4">
          {c.comodidades.length > 0
            ? <ChipsDeComodidades comodidades={c.comodidades} pequeno />
            : <p className="text-xs text-muted-foreground">Nada marcado no que tem. Toque em Mudar para dizer (ar, TV, frigobar…).</p>}
          <LinhaDasCamas d={c} />
          {c.detalhe.trim() && <p className="text-xs italic text-foreground/80">{c.detalhe}</p>}
          <NomesEmLinha unidades={c.unidades} />
        </div>
      ) : (
        <div className="space-y-4 border-t p-3 sm:p-4">
          <Campo rotulo="Tipo" grupo>
            <Segmentado
              opcoes={TIPOS_DE_ACOMODACAO.map((t) => ({ valor: t, rotulo: t, Icon: iconeDoTipo(t) }))}
              valor={(TIPOS_DE_ACOMODACAO as readonly string[]).includes(c.tipo) ? (c.tipo as (typeof TIPOS_DE_ACOMODACAO)[number]) : null}
              onChange={(tipo) => mudar({ tipo })}
              desabilitado={travado}
              titulo={travado ? 'Tem reserva: continua sendo o que o filiado reservou' : undefined}
            />
          </Campo>

          {/* Lado a lado só onde "12 pessoas" cabe numa linha: do xl ao 2xl a prévia divide a tela com o formulário. */}
          <div className={cn('grid grid-cols-2 gap-3', novas > 0 ? '2xl:grid-cols-4' : 'lg:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3')}>
            <Campo rotulo={`Quantos ${palavras.plural}`} grupo className={cn(novas > 0 && 'col-span-2 sm:col-span-1')}>
              <Contador
                rotulo={palavras.plural}
                valor={n}
                min={Math.max(1, c.naoSaem)}
                max={60 - (totalNaTemporada - n)}
                onChange={(v) => setUnidades((l) => quantidadeNoCartao(l, c.grupo, v))}
              />
            </Campo>
            <Campo rotulo="Destes, por sorteio" grupo>
              <Contador
                rotulo="por sorteio"
                valor={c.sorteio}
                min={sorteioTravadas}
                max={sorteioTravadas + sorteioLivres}
                onChange={(v) => setUnidades((l) => sorteioNoCartao(l, c.grupo, v))}
              />
            </Campo>
            {novas > 0 && (
              <Campo rotulo="Destes, guardados" dica="Para a diretoria: fora do link e do sorteio." grupo>
                <Contador
                  rotulo="guardados para a diretoria"
                  valor={c.guardadas}
                  min={guardadasDoPainel}
                  max={guardadasDoPainel + novas}
                  onChange={(v) => setUnidades((l) => guardadasNoCartao(l, c.grupo, v - guardadasDoPainel))}
                />
              </Campo>
            )}
            <Campo rotulo="Cabem até" dica="Em pessoas. Deixe em — para não dizer." grupo className={cn('col-span-2', novas > 0 ? 'sm:col-span-1' : 'lg:col-span-1 xl:col-span-2 2xl:col-span-1')}>
              <Contador
                rotulo="pessoas"
                valor={c.capacidade ?? 0}
                min={0}
                max={30}
                formatar={(v) => (v === 0 ? '—' : `${v} ${v === 1 ? 'pessoa' : 'pessoas'}`)}
                onChange={(v) => mudar({ capacidade: v === 0 ? null : v })}
              />
            </Campo>
          </div>

          {novas < n && <GuardadasNoPainel unidades={c.unidades} palavras={palavras} />}

          <OQueTem cartao={c} onMudar={(comodidades) => mudar({ comodidades })} />

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <Campo rotulo="Camas" dica="Aparece no cartão da página e no comprovante.">
              <Input value={c.camas} maxLength={200} placeholder="2 de casal e 1 de solteiro" onChange={(e) => mudar({ camas: e.target.value })} />
            </Campo>
            <Campo rotulo="Detalhe (opcional)" dica={n > 1 ? `Vale para ${palavras.os} ${n} ${palavras.plural}. Só ${palavras.um} é assim? Use "Separar", logo abaixo.` : `Uma linha do que este ${palavras.singular} tem de especial.`}>
              <Input value={c.detalhe} maxLength={120} placeholder="De frente para o mar · térreo · perto da piscina" onChange={(e) => mudar({ detalhe: e.target.value })} />
            </Campo>
          </div>

          <NomesDasUnidades unidades={c.unidades} palavras={palavras} setUnidades={setUnidades} />

          {n > 1 && <DeixarDiferente unidades={c.unidades} palavras={palavras} onSeparar={onSeparar} />}

          {!unico && (
            <div className="flex justify-end border-t pt-3">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={c.naoSaem > 0}
                title={travado ? 'Tem reserva: não sai da temporada' : c.naoSaem > 0 ? 'Guardado para a diretoria: libere no painel antes' : undefined}
                onClick={() => setUnidades((l) => removerCartao(l, c.grupo))}
              >
                <Trash2 className="h-4 w-4" /> Tirar {n === 1 ? `este ${palavras.singular}` : `estes ${n} ${palavras.plural}`}
              </Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/** As que já existem: o que está guardado, em que lotes — e onde se muda isso. */
function GuardadasNoPainel({ unidades, palavras }: { unidades: UnidadeConfig[]; palavras: PalavrasDaUnidade }) {
  const frase = guardadosDaConfiguracao(unidades);
  return (
    <p className="flex items-start gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      <KeyRound className="mt-px h-3.5 w-3.5 shrink-0 text-purple-700 dark:text-purple-300" />
      <span className="min-w-0">
        {frase
          ? <>Guardado para a diretoria: <strong className="text-foreground">{frase}</strong>. Para guardar ou liberar, use o painel da temporada.</>
          : <>Quer guardar {palavras.um} {palavras.singular} para a diretoria? É no painel da temporada, lote a lote.</>}
      </span>
    </p>
  );
}

// ---------------------------------------------------------------------------
// Deixar uma diferente: "cada chalé pode ser de um jeito"
// ---------------------------------------------------------------------------

function DeixarDiferente({ unidades, palavras, onSeparar }: {
  unidades: UnidadeConfig[];
  palavras: { singular: string; um: string };
  onSeparar: (numero: number) => void;
}) {
  const [escolhendo, setEscolhendo] = useState(false);
  const Um = palavras.um.charAt(0).toUpperCase() + palavras.um.slice(1);
  if (!escolhendo)
    return (
      <button type="button" onClick={() => setEscolhendo(true)}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-800 hover:underline dark:text-brand-400">
        <Shuffle className="h-3.5 w-3.5" /> {Um} {palavras.singular} é diferente? Separar
      </button>
    );
  return (
    <div role="group" aria-label="Qual é diferente?" className="space-y-2 rounded-lg border border-dashed p-3">
      <p className="text-xs text-muted-foreground">Qual? Ganha um cartão só para si, com tudo o que tem agora — daí você muda o que for diferente.</p>
      <div className="flex flex-wrap gap-1.5">
        {unidades.map((u) => (
          <button key={u.numero} type="button" onClick={() => { onSeparar(u.numero); setEscolhendo(false); }}
            className="rounded-full border px-3 py-1.5 text-xs font-medium hover:border-brand-600 hover:bg-brand-50 dark:hover:bg-brand-900/30">
            {u.nome || `nº ${u.numero}`}
          </button>
        ))}
        <button type="button" onClick={() => setEscolhendo(false)} className="rounded-full px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground">
          Desistir
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// O que tem: as sugestões num toque + o que a diretoria escrever
// ---------------------------------------------------------------------------

function OQueTem({ cartao: c, onMudar }: { cartao: CartaoDeAcomodacao; onMudar: (lista: string[]) => void }) {
  const [escrevendo, setEscrevendo] = useState(false);
  const [texto, setTexto] = useState('');
  const sugeridas = COMODIDADES_SUGERIDAS.map((s) => s.rotulo);
  const escritas = c.comodidades.filter((x) => !sugeridas.some((s) => normalizarTexto(s) === normalizarTexto(x)));
  const travada = (x: string) => temComodidade(c.comodidadesTravadas, x);

  function acrescentar() {
    const item = texto.replace(/\s+/g, ' ').trim();
    if (item) onMudar(ordenarComodidades([...c.comodidades, item]));
    setTexto('');
    setEscrevendo(false);
  }

  return (
    <Campo
      rotulo="O que tem"
      grupo
      dica={c.comodidadesTravadas.length > 0 ? 'O que tem cadeado já estava quando reservaram: dá para acrescentar, não tirar.' : 'Toque para marcar. O filiado vê isso antes de escolher.'}
    >
      <div className="flex flex-wrap gap-1.5">
        {[...sugeridas, ...escritas].map((x) => {
          const marcado = temComodidade(c.comodidades, x);
          const preso = marcado && travada(x);
          const Icone = iconeDaComodidade(x);
          return (
            <button
              key={x}
              type="button"
              aria-pressed={marcado}
              disabled={preso}
              title={preso ? 'Já estava quando reservaram' : undefined}
              onClick={() => onMudar(alternarComodidade(c.comodidades, x))}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                marcado
                  ? 'border-brand-600 bg-brand-50 text-brand-900 dark:bg-brand-900/30 dark:text-brand-300'
                  : 'border-dashed text-muted-foreground hover:border-solid hover:text-foreground',
                preso && 'cursor-not-allowed',
              )}
            >
              <Icone className="h-3.5 w-3.5 shrink-0" />
              {x}
              {preso ? <Lock className="h-3 w-3" /> : marcado ? <Check className="h-3 w-3" /> : null}
            </button>
          );
        })}
        {escrevendo ? (
          <span className="inline-flex items-center gap-1">
            <Input
              autoFocus
              value={texto}
              maxLength={40}
              placeholder="Micro-ondas, ferro de passar…"
              className="h-9 w-48 text-sm md:h-9"
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); acrescentar(); }
                if (e.key === 'Escape') { setTexto(''); setEscrevendo(false); }
              }}
            />
            <Button type="button" size="icon" className="h-9 w-9 md:h-9 md:w-9" aria-label="Acrescentar" onClick={acrescentar}>
              <Check className="h-4 w-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" className="h-9 w-9 md:h-9 md:w-9" aria-label="Desistir" onClick={() => { setTexto(''); setEscrevendo(false); }}>
              <X className="h-4 w-4" />
            </Button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setEscrevendo(true)}
            disabled={c.comodidades.length >= 15}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-brand-800 hover:bg-muted disabled:opacity-40 dark:text-brand-400"
          >
            <Plus className="h-3.5 w-3.5" /> Outra coisa
          </button>
        )}
      </div>
    </Campo>
  );
}

// ---------------------------------------------------------------------------
// Os nomes — o que a recepção usa e o que sai no comprovante
// ---------------------------------------------------------------------------

function NomesEmLinha({ unidades }: { unidades: UnidadeConfig[] }) {
  return (
    <p className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-muted-foreground">
      {unidades.map((u, i) => (
        <span key={u.numero} className="inline-flex items-center gap-0.5">
          {u.nome}
          {u.guardada
            ? <KeyRound className="h-3 w-3 text-purple-700 dark:text-purple-300" aria-label="guardado para a diretoria" />
            : u.modoReserva === 'SORTEIO_OU_MANUAL' && <Ticket className="h-3 w-3 text-amber-600" aria-label="por sorteio" />}
          {u.travada && <Lock className="h-3 w-3" aria-label="tem reserva" />}
          {i < unidades.length - 1 && <span aria-hidden>·</span>}
        </span>
      ))}
    </p>
  );
}

function NomesDasUnidades({ unidades, palavras, setUnidades }: {
  unidades: UnidadeConfig[];
  palavras: { plural: string };
  setUnidades: (f: (lista: UnidadeConfig[]) => UnidadeConfig[]) => void;
}) {
  const [mudando, setMudando] = useState(false);
  if (!mudando) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2">
        <NomesEmLinha unidades={unidades} />
        <button type="button" onClick={() => setMudando(true)} className="text-xs font-semibold text-brand-800 hover:underline dark:text-brand-400">
          Mudar os nomes
        </button>
      </div>
    );
  }
  return (
    <Campo rotulo={`Os nomes dos ${palavras.plural}`} grupo dica="Use o nome que a recepção conhece (ex.: Apto 101). Em branco volta ao automático.">
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {unidades.map((u) => (
          <li key={u.numero} className="flex items-center gap-2">
            <Input
              value={u.nome}
              maxLength={40}
              disabled={u.travada}
              aria-label={`Nome da acomodação nº ${u.numero}`}
              onChange={(e) => setUnidades((l) => renomearUnidade(l, u.numero, e.target.value))}
              onBlur={() => setUnidades((l) => concluirNome(l, u.numero))}
            />
            {u.guardada ? (
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-purple-700 dark:text-purple-300"><KeyRound className="h-3.5 w-3.5" /> diretoria</span>
            ) : u.modoReserva === 'SORTEIO_OU_MANUAL' && (
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400"><Ticket className="h-3.5 w-3.5" /> sorteio</span>
            )}
            {u.travada && <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground"><Lock className="h-3.5 w-3.5" /> reserva</span>}
          </li>
        ))}
      </ul>
    </Campo>
  );
}
