import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  ATALHOS_DA_TRIAGEM, atalhosDaTriagem, contatoDaConsultaRemota, efeitoDoDestino,
  rotuloDoRegistrar, telefoneParaLer, tempoDoAtendimento, estadoDoTempoNaListagem, filtroDoSeletorDeStatus,
  DESTINOS_DO_NOVO, corpoDaConsultaNova, erroDaConsultaNova, ninguemNaHora, type ConsultaNova,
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

  /** Desde 28/11/2026 a escala é lida pelo painel de marcar — o mesmo no modal e no Novo atendimento. */
  it('o painel de marcar usa a hora da consulta, e não o relógio', () => {
    const painel = ler('components/atendimentos/painel-da-consulta.tsx');
    expect(painel).toContain('const noHorario = !!c.hora && turnoCobre(item, c.hora);');
    expect(painel).toContain('plantaoPelaHora(escala.data?.plantao ?? [], hora || null)');
    expect(painel).not.toContain('estaNoHorario(');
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

  /*
    A CONSULTA SE MARCA NA PRÓPRIA TELA (28/11/2026, 2ª versão) — e pelo MESMO
    painel do "Registrar desfecho" da lista. Juntar não pode virar copiar: os dois
    usam `PainelDaConsulta` e `useConsultaDoEncaminhamento`, e a gravação passa
    pelas rotas de sempre.
  */
  it('marcar consulta usa o painel de sempre, aqui mesmo, e grava pelas rotas de sempre', () => {
    const novo = ler('components/atendimentos/novo-atendimento-drawer.tsx');
    const modal = ler('components/atendimentos/registrar-desfecho-modal.tsx');
    for (const tela of [novo, modal]) {
      expect(tela).toContain('useConsultaDoEncaminhamento({');
      expect(tela).toContain('<PainelDaConsulta');
    }
    // Sem segunda tela: o Novo atendimento não abre mais o modal da lista.
    expect(novo).not.toContain('<RegistrarDesfechoModal');
    expect(novo).toContain("registrarDesfecho(novo.id, { resultado: 'ENCAMINHADO', ...consulta.corpo() })");
    expect(novo).toContain("registrarDesfecho(novo.id, { resultado: 'RESOLVIDO_ATO'");
    expect(novo).toContain('concluirAtendimento(novo.id, {})');
    expect(modal).toContain("...(resultado === 'ENCAMINHADO' ? consulta.corpo() : {})");
  });

  /** Falta de dia, hora ou de quem atende não pode deixar um atendimento pela metade. */
  it('a consulta é conferida ANTES de o atendimento nascer', () => {
    const novo = ler('components/atendimentos/novo-atendimento-drawer.tsx');
    const registrar = novo.slice(novo.indexOf('function registrar()'), novo.indexOf('if (!open) return null;'));
    expect(registrar.indexOf('consulta.erro()')).toBeGreaterThan(-1);
    expect(registrar.indexOf('consulta.erro()')).toBeLessThan(registrar.indexOf('criar.mutate()'));
  });
});

describe('marcar a consulta: dia e hora, depois quem está na escala', () => {
  const BASE: ConsultaNova = {
    dia: '2026-11-30', hora: '15:00', forma: 'SEDE', link: '',
    pessoas: [{ id: 'u-francisco', nome: 'Dr. Francisco' }], processoId: '',
  };

  it('dia e hora são obrigatórios — o "em branco = próximo dia útil às 9h" saiu', () => {
    expect(erroDaConsultaNova({ ...BASE, dia: '' })).toBe('Escolha o dia e a hora da consulta.');
    expect(erroDaConsultaNova({ ...BASE, hora: '' })).toBe('Escolha o dia e a hora da consulta.');
    expect(erroDaConsultaNova({ ...BASE, pessoas: [] })).toBe('Escolha quem vai atender a consulta.');
    expect(erroDaConsultaNova(BASE)).toBeNull();
  });

  it('por vídeo, o link colado é conferido antes; em branco, cola-se depois', () => {
    expect(erroDaConsultaNova({ ...BASE, forma: 'VIDEO', link: '' })).toBeNull();
    expect(erroDaConsultaNova({ ...BASE, forma: 'VIDEO', link: 'meet.google.com/abc-defg-hij' })).toBeNull();
    expect(erroDaConsultaNova({ ...BASE, forma: 'VIDEO', link: 'http://site-qualquer' })).not.toBeNull();
    // Na sede ou por telefone o link nem aparece: o que sobrou no campo não barra nada.
    expect(erroDaConsultaNova({ ...BASE, forma: 'TELEFONE', link: 'http://site-qualquer' })).toBeNull();
  });

  it('o corpo do encaminhado: hora de Teresina, e processo escolhido vira andamento', () => {
    expect(corpoDaConsultaNova(BASE)).toEqual({
      advogadoIds: ['u-francisco'],
      tipoEncaminhamento: 'CONSULTA_NOVA',
      // 15:00 em Teresina (o fuso do teste é o do navegador do balcão) = 18:00 UTC.
      dataConsulta: '2026-11-30T18:00:00.000Z',
    });
    expect(corpoDaConsultaNova({ ...BASE, processoId: 'p-1', forma: 'TELEFONE' })).toEqual({
      advogadoIds: ['u-francisco'],
      tipoEncaminhamento: 'ANDAMENTO_PROCESSO',
      processoId: 'p-1',
      dataConsulta: '2026-11-30T18:00:00.000Z',
      modalidade: 'TELEFONE',
    });
    expect(corpoDaConsultaNova({ ...BASE, forma: 'VIDEO', link: ' meet.google.com/abc-defg-hij ' }))
      .toMatchObject({ modalidade: 'VIDEO', linkReuniao: 'meet.google.com/abc-defg-hij' });
  });

  it('"ninguém da escala às 23:20" só quando há escala no dia e ninguém cobre a hora', () => {
    const escala = [{ horaInicio: '08:00', horaFim: '12:00' }, { horaInicio: '13:00', horaFim: '17:00' }];
    expect(ninguemNaHora(escala, '23:20')).toBe(true);
    expect(ninguemNaHora(escala, '12:30')).toBe(true);
    expect(ninguemNaHora(escala, '10:00')).toBe(false);
    // Sem hora escolhida, ou sem escala no dia, a tela diz outra coisa.
    expect(ninguemNaHora(escala, '')).toBe(false);
    expect(ninguemNaHora([], '10:00')).toBe(false);
  });

  /** `escalas` importa de `atendimentos`: a regra não pode vir de lá (ciclo), então as duas ficam presas aqui. */
  it('a régua do "ninguém" é a mesma do turnoCobre, hora a hora', () => {
    const escala = [{ horaInicio: '08:00', horaFim: '12:00' }, { horaInicio: '13:00', horaFim: '17:00' }];
    for (const h of ['07:59', '08:00', '11:59', '12:00', '12:59', '13:00', '16:59', '17:00', '23:20']) {
      expect(ninguemNaHora(escala, h)).toBe(!escala.some((p) => turnoCobre(p, h)));
    }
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
