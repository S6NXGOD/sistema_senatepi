import type { Disponibilidade, LoteDisp, QuartoDisp } from './colonia';
import type { ComprovanteInfo } from './colonia-comprovante';
import { formularioDaTemporada, respostasDeExemplo, type FormularioDaTemporada } from './colonia-formulario';
import {
  acomodacaoDe, guardadaNoLote, isoTeresina, partesTeresina, problemasDosPeriodos, somarDias, temComodidade,
  unidadesParaSalvar, type PeriodoConfig, type UnidadeConfig,
} from './colonia-temporada';

/**
 * A PRÉVIA AO VIVO DA TEMPORADA (24/12/2026) — "com base no que formos
 * montando, ver um preview de como vai estar no link público".
 *
 * O formulário da temporada vira, a cada mudança, a MESMA `Disponibilidade`
 * que a API manda para a página pública — e a página da prévia (num iframe,
 * para o celular ser um celular de verdade: 390 px de tela, com os
 * breakpoints do celular) desenha com as MESMAS peças da página real. Nada
 * é gravado: os ids são de mentira e o formulário de reserva não chama o
 * servidor.
 */

/** Uma coisa por linha, sem marcador — a MESMA regra do servidor (`destaquesDoTexto`). */
export function linhasDoTexto(texto: string | null | undefined): string[] {
  return (texto ?? '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s•\-*·]+/, '').trim())
    .filter(Boolean);
}

/** Só http(s) vira link na página — o mesmo cuidado do servidor. */
function mapaValido(url: string): string | null {
  const u = url.trim();
  return /^https?:\/\/\S+$/i.test(u) ? u : null;
}

export interface EntradaDaPrevia {
  nome: string;
  slug: string;
  localNome: string;
  localCidade: string;
  localDestaques: string;
  localMapaUrl: string;
  fotoUrl: string | null;
  unidades: UnidadeConfig[];
  periodos: PeriodoConfig[];
  /** Na criação, antes de escolher o 1º check-in os lotes ainda estão nas datas da anterior. */
  dataEscolhida: boolean;
  avisos: string;
  formulario: FormularioDaTemporada;
  dataSorteio?: string | null;
  unidadeNome?: string;
  estrutura?: string | null;
  /** "Colônia de Férias do SENATEPI" — o nome do lugar quando ninguém escreveu. */
  nomePadraoDoLugar: string;
}

export interface RascunhoDaPrevia {
  data: Disponibilidade;
  /** Ainda sem o 1º check-in (ou nenhum lote válido): a página mostra tudo menos os lotes. */
  semDatas: boolean;
}

/** O formulário da temporada → o que a página pública receberia da API. */
export function rascunhoDaPrevia(e: EntradaDaPrevia, agora: Date = new Date()): RascunhoDaPrevia {
  const unidades = unidadesParaSalvar(e.unidades);
  const quartoDe = (u: UnidadeConfig): QuartoDisp => ({
    id: `previa-${u.numero}`,
    numero: u.numero,
    nome: u.nome,
    tipo: u.tipo,
    comodidades: u.comodidades,
    capacidade: u.capacidade,
    camas: u.camas.trim() || null,
    detalhe: (u.detalhe ?? '').replace(/\s+/g, ' ').trim() || null,
    climatizacao: temComodidade(u.comodidades, 'Ar-condicionado') ? 'AR_CONDICIONADO' : 'VENTILADOR',
    modoReserva: u.modoReserva,
    // Nada reservado ainda: toda de reserva direta está livre.
    disponivel: u.modoReserva === 'RESERVA_DIRETA',
  });

  // Os lotes que valem: com as duas datas certas, em ordem de data. Com
  // reserva, os números já saíram em comprovante e ficam; o novo ganha o
  // próximo. Sem reserva, o servidor renumera pela data.
  const problemas = problemasDosPeriodos(e.periodos);
  const validos = e.dataEscolhida
    ? e.periodos.filter((_, i) => !problemas.has(i)).sort((a, b) => Date.parse(a.dataInicio) - Date.parse(b.dataInicio))
    : [];
  const algumTravado = validos.some((p) => p.travado);
  let proximo = Math.max(0, ...validos.map((p) => p.numero ?? 0));
  const numerados = validos.map((p, i) => ({
    ...p,
    numero: algumTravado ? (p.id && p.numero ? p.numero : ++proximo) : i + 1,
    // O que a diretoria guardou não chega à página — a API também não manda.
    abertas: unidades.filter((u) => !guardadaNoLote(u, p)),
  }));

  // Sem lote ainda: um lote de exemplo (escondido na página) para o
  // formulário e o comprovante terem o que mostrar.
  const semDatas = numerados.length === 0;
  const hoje = partesTeresina(agora.toISOString()).data;
  const lotes = semDatas
    ? [{
      numero: 1,
      dataInicio: isoTeresina(somarDias(hoje, 30), '14:00'),
      dataFim: isoTeresina(somarDias(hoje, 32), '12:00'),
      abertas: unidades.filter((u) => !u.guardada),
    }]
    : numerados;

  const lotesDisp: LoteDisp[] = lotes.map((p, i) => {
    // No lote só de sorteio (o fim de semana) toda acomodação é sorteada —
    // o mesmo `modoNoLote` do servidor, com nada ocupado.
    const soSorteio = 'sorteio' in p && p.sorteio === true;
    const quartos = p.abertas.map(quartoDe);
    const doLote = soSorteio
      ? quartos.map((q) => ({ ...q, modoReserva: 'SORTEIO_OU_MANUAL' as const, disponivel: false }))
      : quartos;
    const diretas = doLote.filter((q) => q.modoReserva === 'RESERVA_DIRETA').length;
    const sorteio = doLote.length - diretas;
    return {
      lote: { id: `previa-lote-${i + 1}`, numero: p.numero, dataInicio: p.dataInicio, dataFim: p.dataFim, sorteio: soSorteio },
      quartos: doLote,
      arDisponivel: doLote.some((q) => q.disponivel && q.climatizacao === 'AR_CONDICIONADO'),
      ventiladorDiretoDisponivel: doLote.some((q) => q.disponivel && q.climatizacao === 'VENTILADOR'),
      // As mesmas contas do servidor (`estadoDoLote`) com nada ocupado.
      sorteioHabilitado: sorteio > 0 && diretas === 0,
      esgotado: diretas === 0 && sorteio === 0,
      sorteioTotal: sorteio,
      sorteioLivres: sorteio,
      quarto6AlocadoManualmente: false,
    };
  });

  return {
    semDatas,
    data: {
      temporada: {
        id: 'previa',
        nome: e.nome.trim(),
        ano: Number(lotes[0].dataInicio.slice(0, 4)) || agora.getFullYear(),
        slug: e.slug,
        // Como vai ficar quando o link abrir.
        status: 'ATIVA',
        dataSorteio: e.dataSorteio ?? null,
        unidadeNome: e.unidadeNome || 'Quarto',
        estrutura: e.estrutura || null,
        avisos: linhasDoTexto(e.avisos),
        formulario: formularioDaTemporada(e.formulario),
        local: {
          nome: e.localNome.trim() || e.nomePadraoDoLugar,
          cidade: e.localCidade.trim() || null,
          destaques: linhasDoTexto(e.localDestaques),
          mapaUrl: mapaValido(e.localMapaUrl),
          fotoUrl: e.fotoUrl,
        },
      },
      lotes: lotesDisp,
    },
  };
}

/** Um protocolo de mentira com cara de verdade: vira "A1B2-C3D4" no comprovante. */
export const PROTOCOLO_DE_EXEMPLO = 'a1b2c3d4-0000-4000-8000-000000000000';

/**
 * O comprovante da prévia: a primeira acomodação de reserva direta do
 * primeiro lote, uma filiada de exemplo e respostas plausíveis às perguntas
 * da temporada. Sai marcado como EXEMPLO (na tela e no PDF).
 */
export function comprovanteDeExemplo(
  data: Disponibilidade,
  tipo: 'RESERVA' | 'SORTEIO',
  vagaDoSorteio: string | null,
  agora: Date = new Date(),
): ComprovanteInfo {
  const t = data.temporada;
  // O lote do exemplo é o primeiro que tem o tipo pedido (o 1º lote pode ser
  // só de sorteio e o 2º, direto — janeiro de 2027).
  const modo = tipo === 'RESERVA' ? 'RESERVA_DIRETA' : 'SORTEIO_OU_MANUAL';
  const l = data.lotes.find((x) => x.quartos.some((q) => q.modoReserva === modo)) ?? data.lotes[0];
  const quarto = l?.quartos.find((q) => q.modoReserva === 'RESERVA_DIRETA') ?? l?.quartos[0];
  return {
    protocolo: PROTOCOLO_DE_EXEMPLO,
    tipo,
    campanha: t.nome || 'Nova temporada',
    nome: 'Maria Exemplo da Silva',
    cpf: '00000000000',
    loteNumero: l?.lote.numero ?? 1,
    dataInicio: l?.lote.dataInicio ?? agora.toISOString(),
    dataFim: l?.lote.dataFim ?? agora.toISOString(),
    acomodacao: tipo === 'RESERVA' && quarto ? acomodacaoDe(quarto, t) : null,
    vagaDoSorteio,
    local: t.local ? { nome: t.local.nome, cidade: t.local.cidade, mapaUrl: t.local.mapaUrl } : null,
    criadoEm: agora.toISOString(),
    respostas: respostasDeExemplo(formularioDaTemporada(t.formulario)),
    avisos: t.avisos ?? [],
    exemplo: true,
  };
}

// ---------------------------------------------------------------------------
// A conversa entre a tela de configurar e a página da prévia (postMessage)
// ---------------------------------------------------------------------------

export const FONTE_DA_PREVIA = 'colonia-previa';

export type AbaDaPrevia = 'pagina' | 'formulario' | 'comprovante';
export const ABAS_DA_PREVIA: readonly AbaDaPrevia[] = ['pagina', 'formulario', 'comprovante'];

/** Da página da prévia para a tela: "estou pronta" / "volte para a aba X". */
export type MensagemDaPrevia =
  | { fonte: typeof FONTE_DA_PREVIA; tipo: 'pronta' }
  | { fonte: typeof FONTE_DA_PREVIA; tipo: 'aba'; aba: AbaDaPrevia };

/** Da tela para a página da prévia: o rascunho e a aba. */
export interface MensagemParaAPrevia {
  fonte: typeof FONTE_DA_PREVIA;
  tipo: 'estado';
  rascunho: RascunhoDaPrevia;
  aba: AbaDaPrevia;
}

/** É uma mensagem da prévia? (Só o formato: quem chama confere a origem e a janela.) */
export function ehMensagemDaPrevia(d: unknown): d is MensagemDaPrevia | MensagemParaAPrevia {
  if (!d || typeof d !== 'object') return false;
  const m = d as { fonte?: unknown; tipo?: unknown; aba?: unknown; rascunho?: unknown };
  if (m.fonte !== FONTE_DA_PREVIA) return false;
  if (m.tipo === 'pronta') return true;
  if (m.tipo === 'aba') return (ABAS_DA_PREVIA as readonly unknown[]).includes(m.aba);
  if (m.tipo === 'estado') return (ABAS_DA_PREVIA as readonly unknown[]).includes(m.aba) && !!m.rascunho && typeof m.rascunho === 'object';
  return false;
}
