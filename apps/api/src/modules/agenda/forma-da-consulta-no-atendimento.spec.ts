import { StatusCompromisso } from '@prisma/client';
import { AgendaService } from './agenda.service';
import { modalidadeDoAtendimentoPeloLocal } from '../atendimentos/encaminhamento.util';

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * A CONSULTA MUDA DE FORMA PELA AGENDA — E O ATENDIMENTO ACOMPANHA (28/11/2026).
 *
 * O "Como vai ser?" do formulário da agenda grava `local` e link. A lista da
 * triagem mostra a modalidade do ATENDIMENTO; sem esta ponte, a consulta passava
 * a "Por telefone" na agenda e a triagem seguia dizendo "Presencial". Aqui o
 * serviço roda com banco falso e o teste lê o que chegou ao atendimento.
 */

function montar(sobre: Record<string, unknown> = {}) {
  const linha: Record<string, unknown> = {
    id: 'c1',
    titulo: 'Consulta Jurídica — Maria da Silva',
    tipo: 'CONSULTA_JURIDICA',
    status: StatusCompromisso.PENDENTE,
    inicio: new Date('2026-12-01T12:00:00.000Z'),
    fim: new Date('2026-12-01T13:00:00.000Z'),
    responsavelId: 'u-adv',
    processoId: null,
    filiadoId: 'f1',
    atendimentoId: 'a1',
    origemDesfechoId: null,
    urgente: false,
    urgenteMotivo: null,
    urgenteEm: null,
    urgentePor: null,
    dataOriginal: null,
    remarcacoes: 0,
    iniciadoEm: null,
    local: 'Por chamada de vídeo',
    linkReuniao: 'https://meet.google.com/abc-defg-hij',
    descricao: null,
    ...sobre,
  };
  const noAtendimento: any[] = [];
  const respostas: Record<string, (args: any) => unknown> = {
    'compromisso.findUnique': () => ({ ...linha }),
    'compromisso.update': (args) => {
      for (const [k, v] of Object.entries(args.data)) if (v !== undefined) linha[k] = v;
      return { ...linha };
    },
    'compromisso.findUniqueOrThrow': () => ({ ...linha }),
    'atendimento.updateMany': (args) => {
      noAtendimento.push(args);
      return { count: 1 };
    },
    'compromissoHistorico.create': () => ({}),
  };
  const prisma: any = new Proxy(
    {},
    {
      get(_a, modelo) {
        if (typeof modelo !== 'string' || modelo === 'then') return undefined;
        if (modelo === '$transaction') return async (cb: (tx: unknown) => unknown) => cb(prisma);
        return new Proxy(
          {},
          {
            get: (_m, metodo) => async (args: any) => {
              const chave = `${modelo}.${String(metodo)}`;
              const r = respostas[chave];
              if (!r) throw new Error(`O banco falso não responde ${chave}.`);
              return r(args);
            },
          },
        );
      },
    },
  );
  const servico = new AgendaService(
    prisma as never,
    { registrar: jest.fn(async () => ({})) } as never,
    { garantirSlugValido: jest.fn(async () => undefined) } as never,
  );
  return { servico, noAtendimento };
}

const ctx = { userId: 'u-coord', nome: 'Coordenação' } as never;

describe('a forma da consulta, mudada pela agenda, chega ao atendimento', () => {
  it('vídeo → telefone: o atendimento fica REMOTA', async () => {
    const { servico, noAtendimento } = montar();
    await servico.atualizar('c1', { local: 'Por telefone', linkReuniao: null } as never, ctx);
    expect(noAtendimento).toEqual([{ where: { id: 'a1' }, data: { modalidade: 'REMOTA' } }]);
  });

  it('vídeo → presencial (local e link apagados): o atendimento fica PRESENCIAL', async () => {
    const { servico, noAtendimento } = montar();
    await servico.atualizar('c1', { local: null, linkReuniao: null } as never, ctx);
    expect(noAtendimento).toEqual([{ where: { id: 'a1' }, data: { modalidade: 'PRESENCIAL' } }]);
  });

  it('presencial → vídeo com link: REMOTA', async () => {
    const { servico, noAtendimento } = montar({ local: null, linkReuniao: null });
    await servico.atualizar('c1', { local: 'Por chamada de vídeo', linkReuniao: 'https://meet.google.com/xyz-abcd-efg' } as never, ctx);
    expect(noAtendimento).toEqual([{ where: { id: 'a1' }, data: { modalidade: 'REMOTA' } }]);
  });

  it('editar só o título não mexe no atendimento', async () => {
    const { servico, noAtendimento } = montar();
    await servico.atualizar('c1', { titulo: 'Consulta — Maria' } as never, ctx);
    expect(noAtendimento).toEqual([]);
  });

  it('o seguimento herda o id do atendimento, mas não é a consulta dele: nada muda', async () => {
    const { servico, noAtendimento } = montar({ origemDesfechoId: 'd1', tipo: 'REUNIAO' });
    await servico.atualizar('c1', { local: 'Por telefone', linkReuniao: null } as never, ctx);
    expect(noAtendimento).toEqual([]);
  });

  it('tarefa sem hora marcada ligada ao atendimento não tem "como vai ser": nada muda', async () => {
    const { servico, noAtendimento } = montar({ tipo: 'PRAZO', local: null, linkReuniao: null });
    await servico.atualizar('c1', { local: 'Cartório', linkReuniao: null } as never, ctx);
    expect(noAtendimento).toEqual([]);
  });

  it('consulta cancelada é passado: corrigir o local dela não reclassifica o atendimento', async () => {
    const { servico, noAtendimento } = montar({ status: StatusCompromisso.CANCELADO });
    await servico.atualizar('c1', { local: null, linkReuniao: null } as never, ctx);
    expect(noAtendimento).toEqual([]);
  });

  it('atividade sem atendimento não procura atendimento nenhum', async () => {
    const { servico, noAtendimento } = montar({ atendimentoId: null });
    await servico.atualizar('c1', { local: 'Por telefone', linkReuniao: null } as never, ctx);
    expect(noAtendimento).toEqual([]);
  });
});

/*
  A MESMA TABELA DO WEB. `comoVaiSerAtividade` (apps/web/src/lib/agenda.ts) é o
  selo da agenda; esta é a leitura do servidor. A spec do web
  (`modalidade-presencial-ou-remota.spec.ts`) repete estes casos: se uma regra
  mudar sem a outra, uma das duas fica vermelha.
*/
describe('modalidadeDoAtendimentoPeloLocal — a leitura do selo, no servidor', () => {
  it.each([
    [null, null, 'PRESENCIAL'],
    ['', null, 'PRESENCIAL'],
    ['Sede do sindicato', null, 'PRESENCIAL'],
    ['Sala 2', null, 'PRESENCIAL'],
    ['Por telefone', null, 'REMOTA'],
    ['Por chamada de vídeo', null, 'REMOTA'],
    ['Sala 2', 'https://meet.google.com/abc-defg-hij', 'REMOTA'],
    ['Audiência virtual', null, 'REMOTA'],
    ['Sala online do TRT', null, 'REMOTA'],
    ['Videoconferência', null, 'REMOTA'],
    ['Atendimento remoto', null, 'REMOTA'],
  ])('local %p, link %p → %s', (local, link, esperado) => {
    expect(modalidadeDoAtendimentoPeloLocal(local, link)).toBe(esperado);
  });
});
