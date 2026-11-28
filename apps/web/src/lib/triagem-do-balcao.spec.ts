import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  ATALHOS_DA_TRIAGEM, atalhosDaTriagem, contatoDaConsultaRemota, efeitoDoDestino, horaDaConsulta,
  rotuloDoRegistrar, telefoneParaLer, tempoDoAtendimento, estadoDoTempoNaListagem, filtroDoSeletorDeStatus,
  DESTINOS_DO_NOVO,
} from './atendimentos';
import { plantaoPelaHora, turnoCobre } from './escalas';

/**
 * A TRIAGEM DO BALCÃO — rodada de 28/11/2026.
 *
 * O dono mandou prints de outro sistema (Triagem, Novo atendimento, Agenda) e
 * pediu para adaptar o que fosse melhor. Medido contra o SENATEPI, a maior parte
 * já existia — espalhada. O que mudou, e o que estes testes seguram:
 *
 *  · o Novo atendimento decide o que acontece depois (fila, resolvido, consulta);
 *  · o plantão é conferido contra a HORA DA CONSULTA, não contra a de agora;
 *  · a consulta a distância diz, antes de marcar, por onde o advogado chega;
 *  · a lista troca o select de status por atalhos com o número;
 *  · a consulta que ficou sem registro conta DELA, não do balcão.
 */

const RAIZ = path.resolve(__dirname, '..');
const semComentarios = (src: string) =>
  src
    .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
const ler = (rel: string) => semComentarios(readFileSync(path.join(RAIZ, rel), 'utf8'));

describe('o plantão é conferido contra a hora da consulta', () => {
  const manha = { horaInicio: '08:00', horaFim: '12:00' };
  const tarde = { horaInicio: '13:00', horaFim: '17:00' };

  it('o turno cobre do início até antes do fim', () => {
    expect(turnoCobre(manha, '08:00')).toBe(true);
    expect(turnoCobre(manha, '11:59')).toBe(true);
    // Consulta que começa quando o turno acaba já cai fora dele.
    expect(turnoCobre(manha, '12:00')).toBe(false);
    expect(turnoCobre(tarde, '15:00')).toBe(true);
    expect(turnoCobre(tarde, '07:30')).toBe(false);
  });

  /** Às 8h, marcando para as 15h: quem atende às 15h vem primeiro — antes, a marca ia para o turno da manhã. */
  it('quem cobre a hora vem primeiro, e a ordem dentro de cada grupo se mantém', () => {
    const plantao = [
      { id: 'm1', ...manha }, { id: 't1', ...tarde }, { id: 'm2', ...manha }, { id: 't2', ...tarde },
    ];
    expect(plantaoPelaHora(plantao, '15:00').map((p) => p.id)).toEqual(['t1', 't2', 'm1', 'm2']);
    expect(plantaoPelaHora(plantao, '09:00').map((p) => p.id)).toEqual(['m1', 'm2', 't1', 't2']);
    expect(plantaoPelaHora(plantao, null)).toBe(plantao);
  });

  it('a hora da consulta é a digitada; em branco, as 9h que o servidor grava', () => {
    expect(horaDaConsulta('2026-12-02T15:30')).toBe('15:30');
    expect(horaDaConsulta('')).toBe('09:00');
  });

  it('o modal de encaminhar usa a hora da consulta, e não o relógio', () => {
    const modal = ler('components/atendimentos/registrar-desfecho-modal.tsx');
    expect(modal).toContain('const noHorario = turnoCobre(item, hora);');
    expect(modal).toContain('plantaoPelaHora(');
    expect(modal).not.toContain('estaNoHorario(');
  });
});

describe('a consulta a distância diz por onde o advogado chega', () => {
  it('o telefone do cadastro aparece para ler, sem o DDI e sem o zero de operadora', () => {
    expect(telefoneParaLer('+55 (86) 9 9929-0174')).toBe('(86) 99929-0174');
    expect(telefoneParaLer('086 3221-0000')).toBe('(86) 3221-0000');
    expect(telefoneParaLer('ramal 22')).toBe('ramal 22');
    expect(telefoneParaLer('  ')).toBeNull();
  });

  it('por telefone: o número do cadastro, ou a falta dele dita antes de marcar', () => {
    const com = contatoDaConsultaRemota('TELEFONE', { telefonePrincipal: null, telefoneSecundario: '86999290174' });
    expect(com).toMatchObject({ falta: false });
    expect(com?.texto).toContain('(86) 99929-0174');
    expect(contatoDaConsultaRemota('TELEFONE', { telefonePrincipal: null, telefoneSecundario: null }))
      .toMatchObject({ falta: true });
  });

  /** Fixo serve para ligar, não para mandar o link pelo WhatsApp. */
  it('por vídeo: só celular serve para mandar o link', () => {
    expect(contatoDaConsultaRemota('VIDEO', { telefonePrincipal: '(86) 3221-0000' })).toMatchObject({ falta: true });
    expect(contatoDaConsultaRemota('VIDEO', { telefonePrincipal: '(86) 99929-0174' })).toMatchObject({ falta: false });
  });

  it('na sede, ou sem o cadastro à mão, não há linha nenhuma', () => {
    expect(contatoDaConsultaRemota('SEDE', { telefonePrincipal: '86999290174' })).toBeNull();
    expect(contatoDaConsultaRemota('TELEFONE', null)).toBeNull();
  });
});

describe('o novo atendimento decide o que acontece depois', () => {
  it('três saídas, e a fila é a primeira — a opção mais leve é o padrão', () => {
    expect(DESTINOS_DO_NOVO.map((d) => d.valor)).toEqual(['FILA', 'RESOLVIDO', 'CONSULTA']);
  });

  it('o botão e a frase dizem o que cada saída faz', () => {
    expect(rotuloDoRegistrar('FILA')).toBe('Registrar');
    expect(rotuloDoRegistrar('RESOLVIDO')).toBe('Registrar e concluir');
    // Nunca o mesmo nome da opção: "Marcar consulta" já é o botão que escolhe.
    expect(rotuloDoRegistrar('CONSULTA')).toBe('Registrar e marcar');
    for (const d of DESTINOS_DO_NOVO) {
      if (d.valor !== 'FILA') expect(rotuloDoRegistrar(d.valor)).not.toBe(d.rotulo);
    }
    expect(efeitoDoDestino('RESOLVIDO')).toContain('concluído');
    expect(efeitoDoDestino('CONSULTA')).toContain('escala');
  });

  it('o padrão nasce na fila, e a urgência zera com o resto ao abrir', () => {
    const novo = ler('components/atendimentos/novo-atendimento-drawer.tsx');
    expect(novo).toContain("useState<DestinoDoNovo>('FILA')");
    expect(novo).toContain("setUrgente(false); setUrgenteMotivo('');");
  });

  /** Encadear, e não copiar: a consulta é marcada pela MESMA tela de encaminhar da lista. */
  it('marcar consulta abre o encaminhar de sempre, já direto, e resolvido usa as rotas de sempre', () => {
    const novo = ler('components/atendimentos/novo-atendimento-drawer.tsx');
    expect(novo).toContain('<RegistrarDesfechoModal');
    expect(novo).toContain('recemRegistrado: true');
    expect(novo).toContain("registrarDesfecho(novo.id, { resultado: 'RESOLVIDO_ATO'");
    expect(novo).toContain('concluirAtendimento(novo.id, {})');
    const modal = ler('components/atendimentos/registrar-desfecho-modal.tsx');
    expect(modal).toContain('const direto = !!(atendimento.novaConsulta || atendimento.recemRegistrado);');
  });
});

describe('os atalhos da lista', () => {
  it('cinco atalhos, e só "Com a triagem" pede alguém', () => {
    expect(ATALHOS_DA_TRIAGEM.map((a) => a.rotulo)).toEqual([
      'Todos', 'Com a triagem', 'Aguardando a consulta', 'Concluídos', 'Cancelados',
    ]);
    expect(ATALHOS_DA_TRIAGEM.filter((a) => a.pedeAlguem).map((a) => a.valor)).toEqual(['TRIAGEM']);
  });

  it('cada atalho vira o mesmo filtro do select antigo', () => {
    expect(filtroDoSeletorDeStatus('TRIAGEM')).toEqual({ status: 'PENDENTE', fila: 'TRIAGEM' });
    expect(filtroDoSeletorDeStatus('CONCLUIDO')).toEqual({ status: 'CONCLUIDO', fila: '' });
  });

  /** `?status=PENDENTE` chega por link: o recorte ativo ganha nome, sem virar atalho fixo. */
  it('"Pendentes" só aparece quando é o recorte ativo', () => {
    expect(atalhosDaTriagem('').some((a) => a.valor === 'PENDENTE')).toBe(false);
    expect(atalhosDaTriagem('PENDENTE').at(-1)).toMatchObject({ valor: 'PENDENTE', conta: 'pendentes' });
  });

  it('a tela conta pela rota da contagem e desenha pelos atalhos', () => {
    const pagina = ler('app/(dashboard)/atendimentos/page.tsx');
    expect(pagina).toContain('contarAtendimentos(');
    expect(pagina).toContain('atalhosDaTriagem(situacaoAtiva)');
    expect(pagina).not.toContain('OPCOES_DO_SELETOR_DE_STATUS');
  });
});

describe('a consulta sem registro conta dela, não do balcão', () => {
  const sem = {
    status: 'PENDENTE' as const,
    createdAt: '2026-10-29T12:00:00.000Z',
    fila: { fila: 'TRIAGEM' as const, motivo: 'CONSULTA_SEM_REGISTRO' as const },
    encaminhamento: {
      estado: 'FICOU_PARA_TRAS' as const, compromissoId: 'c1', inicio: '2026-11-24T12:00:00.000Z',
      responsavel: null, linkReuniao: null, local: null,
    },
  };

  it('a espera começa na data da consulta perdida', () => {
    expect(tempoDoAtendimento(sem)).toEqual({ tipo: 'ESPERA', desde: '2026-11-24T12:00:00.000Z', desdeA: 'CONSULTA' });
    expect(estadoDoTempoNaListagem(tempoDoAtendimento(sem), 4)).toMatchObject({ dias: 4, desdeA: 'CONSULTA' });
  });

  it('esperando a triagem sem consulta, continua contando do registro', () => {
    const t = tempoDoAtendimento({ ...sem, fila: { fila: 'TRIAGEM', motivo: 'SEM_DESFECHO' }, encaminhamento: null });
    expect(t).toEqual({ tipo: 'ESPERA', desde: '2026-10-29T12:00:00.000Z' });
  });
});
