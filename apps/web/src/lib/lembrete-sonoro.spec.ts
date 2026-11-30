import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AtendimentoLista } from './atendimentos';
import {
  INTERVALO_DO_AVISO_MS, MAX_NO_AVISO, estaNaHoraDoAviso, oQueEstaParado, ondeVerOResto, tituloDoLembrete,
  triagemParada,
} from './lembrete-sonoro';
import type { Pendencia } from './pendencias';

/**
 * O LEMBRETE SONORO — 29/11/2026.
 *
 * "Um sinal sonoro, tipo notificação, para usuários que têm tarefas ou
 * triagens relacionadas a ele paradas (...) só se repetiria de 10 em 10 minutos
 * até que de fato ele feche a atividade." — o dono.
 *
 * Agora: domingo, 29/11/2026, 09:00 em Teresina (12:00 UTC).
 */
const AGORA = new Date('2026-11-29T12:00:00.000Z');

const triagem = (extra: Partial<AtendimentoLista> & { id: string }): AtendimentoLista =>
  ({
    status: 'PENDENTE',
    createdAt: '2026-11-26T11:00:00.000Z',
    fila: { fila: 'TRIAGEM', motivo: 'SEM_DESFECHO' },
    encaminhamento: null,
    filiado: { id: 'f', nomeCompleto: `FILIADA ${extra.id}`, matricula: '1', telefonePrincipal: null },
    ...extra,
  }) as AtendimentoLista;

const grupo = (tipo: Pendencia['tipo'], total: number, n = Math.min(total, 3)): Pendencia => ({
  tipo,
  total,
  exemplos: Array.from({ length: n }, (_, i) => ({
    id: `${tipo}-${i + 1}`,
    titulo: `Atividade ${i + 1}`,
    quando: '2026-11-23T12:00:00.000Z',
    href: `/agenda?compromisso=${tipo}-${i + 1}`,
    ...(tipo === 'PRECISA_DA_EQUIPE' ? { detalhe: 'de Dr. Tiago · ficou para trás' } : {}),
  })),
});

describe('a triagem parada é a que a lista já pinta de âmbar', () => {
  it('com a triagem há 3 dias: parada', () => {
    expect(triagemParada(triagem({ id: 'a' }), AGORA)).toEqual({ dias: 3, desdeAConsulta: false });
  });

  /** "há 2 dias" a lista ainda mostra em cinza — o som não toca por isso. */
  it('há 2 dias, ainda não', () => {
    expect(triagemParada(triagem({ id: 'a', createdAt: '2026-11-27T11:00:00.000Z' }), AGORA)).toBeNull();
  });

  /** Com a consulta marcada a bola é do advogado, e a consulta já toca na agenda dele. */
  it('aguardando a consulta não é parada da triagem', () => {
    expect(triagemParada(triagem({ id: 'a', fila: { fila: 'CONSULTA', motivo: 'AGUARDANDO' } }), AGORA)).toBeNull();
  });

  it('fechado não está parado', () => {
    expect(triagemParada(triagem({ id: 'a', status: 'CONCLUIDO' }), AGORA)).toBeNull();
    expect(triagemParada(triagem({ id: 'a', status: 'CANCELADO' }), AGORA)).toBeNull();
  });

  /** A consulta sem registro conta DESDE ELA, como a lista — não desde o balcão. */
  it('consulta sem registro conta desde a consulta', () => {
    const a = triagem({
      id: 'a',
      createdAt: '2026-11-01T12:00:00.000Z',
      fila: { fila: 'TRIAGEM', motivo: 'CONSULTA_SEM_REGISTRO' },
      encaminhamento: {
        estado: 'FICOU_PARA_TRAS', compromissoId: 'c', inicio: '2026-11-24T13:00:00.000Z',
        responsavel: null, linkReuniao: null, local: null,
      },
    });
    expect(triagemParada(a, AGORA)).toEqual({ dias: 5, desdeAConsulta: true });
  });

  /** A régua é UMA: o âmbar da lista lê a mesma constante que o som. */
  it('a lista pinta de âmbar pelo mesmo número', () => {
    const lista = readFileSync(join(__dirname, '../app/(dashboard)/atendimentos/page.tsx'), 'utf8');
    expect(lista).toContain(': e.dias >= DIAS_PARA_A_TRIAGEM_PARADA');
    expect(lista).not.toMatch(/: e\.dias >= 3\b/);
  });
});

describe('o que soa', () => {
  /**
   * Só tarefa e triagem, que é o que foi pedido. A publicação sem tarefa e o
   * ato do tribunal continuam na faixa, calados: um advogado com 14 atos
   * esperando olho ouviria o sinal o dia inteiro.
   */
  it('a publicação e o ato do tribunal não soam', () => {
    const p = oQueEstaParado([grupo('PUBLICACAO_SEM_TAREFA', 2), grupo('ATO_ESPERANDO_OLHO', 14)], [], AGORA);
    expect(p.total).toBe(0);
    expect(p.itens).toEqual([]);
  });

  /** O total é o da API (`total`), não o dos três exemplos que ela manda. */
  it('conta o total de verdade, não os exemplos', () => {
    const p = oQueEstaParado([grupo('ATRASADA', 5), grupo('PRECISA_DA_EQUIPE', 1)], [triagem({ id: 'a' })], AGORA);
    expect(p.porTipo).toEqual({ ATRASADA: 5, PRECISA_DA_EQUIPE: 1, TRIAGEM: 1 });
    expect(p.total).toBe(7);
  });

  /** A ordem da faixa é a ordem em que se resolve: suas, da equipe, a triagem. */
  it('nomeia na ordem em que se resolve, até o teto', () => {
    const p = oQueEstaParado(
      [grupo('PRECISA_DA_EQUIPE', 1), grupo('ATRASADA', 2)],
      [triagem({ id: 'nova' }), triagem({ id: 'velha', createdAt: '2026-11-20T11:00:00.000Z' })],
      AGORA,
    );
    expect(p.itens.map((i) => i.chave)).toEqual([
      'ATRASADA:ATRASADA-1', 'ATRASADA:ATRASADA-2', 'PRECISA_DA_EQUIPE:PRECISA_DA_EQUIPE-1', 'TRIAGEM:velha',
    ]);
    expect(p.itens).toHaveLength(MAX_NO_AVISO);
  });

  it('cada linha diz o porquê e leva ao próprio item', () => {
    const p = oQueEstaParado([grupo('ATRASADA', 1), grupo('PRECISA_DA_EQUIPE', 1)], [triagem({ id: 'a' })], AGORA);
    expect(p.itens).toEqual([
      { chave: 'ATRASADA:ATRASADA-1', tipo: 'ATRASADA', titulo: 'Atividade 1', detalhe: 'ficou para trás · seg, 23/11', href: '/agenda?compromisso=ATRASADA-1' },
      {
        chave: 'PRECISA_DA_EQUIPE:PRECISA_DA_EQUIPE-1', tipo: 'PRECISA_DA_EQUIPE', titulo: 'Atividade 1',
        detalhe: 'sem ninguém cuidando · de Dr. Tiago · ficou para trás', href: '/agenda?compromisso=PRECISA_DA_EQUIPE-1',
      },
      { chave: 'TRIAGEM:a', tipo: 'TRIAGEM', titulo: 'FILIADA a', detalhe: 'com a triagem há 3 dias', href: '/atendimentos?atendimento=a' },
    ]);
  });

  /** Tipo que a tela não conhece (API mais nova) não quebra nada nem soa. */
  it('tipo desconhecido não entra', () => {
    const estranho = { tipo: 'HOJE', total: 3, exemplos: [] } as unknown as Pendencia;
    expect(oQueEstaParado([estranho], [], AGORA).total).toBe(0);
  });
});

describe('o título do aviso', () => {
  const p = (ATRASADA: number, PRECISA_DA_EQUIPE: number, TRIAGEM: number) =>
    ({ itens: [], total: ATRASADA + PRECISA_DA_EQUIPE + TRIAGEM, porTipo: { ATRASADA, PRECISA_DA_EQUIPE, TRIAGEM } });

  it('concorda em número', () => {
    expect(tituloDoLembrete(p(1, 0, 0))).toBe('1 atividade parada esperando você');
    expect(tituloDoLembrete(p(2, 1, 0))).toBe('3 atividades paradas esperando você');
    expect(tituloDoLembrete(p(0, 0, 1))).toBe('1 triagem parada esperando você');
    expect(tituloDoLembrete(p(0, 0, 2))).toBe('2 triagens paradas esperando você');
    expect(tituloDoLembrete(p(1, 0, 1))).toBe('1 atividade e 1 triagem paradas esperando você');
  });

  /** "Ficou para trás", nunca "prazo vencido": o sistema não conhece o prazo processual. */
  it('não acusa perda de prazo', () => {
    const tudo = oQueEstaParado([grupo('ATRASADA', 3), grupo('PRECISA_DA_EQUIPE', 3)], [triagem({ id: 'a' })], AGORA);
    for (const i of tudo.itens) expect(`${i.titulo} ${i.detalhe}`).not.toMatch(/vencid|perdid/i);
  });
});

describe('onde ver o resto', () => {
  it('só os grupos que ficaram de fora do aviso', () => {
    const p = oQueEstaParado([grupo('ATRASADA', 6)], [triagem({ id: 'a' }), triagem({ id: 'b' })], AGORA);
    // Três tarefas e uma triagem nomeadas; sobram 3 tarefas e 1 triagem.
    expect(ondeVerOResto(p)).toEqual([
      { rotulo: 'Ver na agenda', href: '/agenda' },
      { rotulo: 'Ver na triagem', href: '/atendimentos?status=PENDENTE&fila=TRIAGEM&atendente=me' },
    ]);
    expect(ondeVerOResto(oQueEstaParado([grupo('ATRASADA', 1)], [], AGORA))).toEqual([]);
  });
});

describe('de 10 em 10 minutos', () => {
  const T = Date.parse('2026-11-29T12:00:00.000Z');

  it('nunca avisou: avisa já — é a entrada no sistema', () => {
    expect(estaNaHoraDoAviso(null, T)).toBe(true);
  });

  it('não repete antes de 10 minutos, repete aos 10', () => {
    expect(INTERVALO_DO_AVISO_MS).toBe(10 * 60_000);
    expect(estaNaHoraDoAviso(T - 9 * 60_000, T)).toBe(false);
    expect(estaNaHoraDoAviso(T - 10 * 60_000, T)).toBe(true);
    // A aba confere a cada 30 s: 9min58s já vale, para não esperar mais uma volta.
    expect(estaNaHoraDoAviso(T - (10 * 60_000 - 2_000), T)).toBe(true);
  });

  /** Relógio da máquina adiantado e depois corrigido: o carimbo no futuro não cala o aviso para sempre. */
  it('carimbo no futuro não cala o aviso', () => {
    expect(estaNaHoraDoAviso(T + 30 * 60_000, T)).toBe(true);
    expect(estaNaHoraDoAviso(T + 30_000, T)).toBe(false);
  });

  it('carimbo ilegível vale como nunca avisou', () => {
    expect(estaNaHoraDoAviso(Number.NaN, T)).toBe(true);
  });
});
