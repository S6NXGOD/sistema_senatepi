import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contatoDaConsultaRemota, contatoParaQuemAtende, mensagemDoAdvogadoAoFiliado } from './atendimentos';

/**
 * "SE A TRIAGEM MARCAR REMOTO, JÁ PUXA SOZINHO O WHATSAPP DO FILIADO? E CASO ELE
 * NÃO TENHA, MANDAR PREENCHER COM O LINK DE RECADASTRAMENTO? A IDEIA É CHEGAR
 * BEM MASTIGADA AO ADVOGADO." — o dono, 30/11/2026.
 *
 * O número já vinha do cadastro na triagem. O que faltava: o link na própria
 * linha quando não há celular, e o lado do advogado — a gaveta lia só o
 * telefone principal e mandava uma saudação genérica, sem o link da chamada.
 */
/*
  FONTE CRU, de propósito: o removedor de comentários das outras specs engole
  código quando um bloco abre com `{` seguido de comentário — e a afirmação
  POSITIVA falharia por isso. Os padrões daqui são código, que comentário
  nenhum escreve assim.
*/
const ler = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n');

describe('na triagem, a consulta a distância sem celular oferece o link', () => {
  it('por vídeo, sem celular: falta, e o link', () => {
    expect(contatoDaConsultaRemota('VIDEO', { telefonePrincipal: '(86) 3221-0000' }))
      .toMatchObject({ falta: true, pedirOLink: true, texto: expect.stringContaining('Mande o link') });
  });

  it('por telefone, sem número nenhum: falta, e o link', () => {
    expect(contatoDaConsultaRemota('TELEFONE', { telefonePrincipal: null, telefoneSecundario: null }))
      .toMatchObject({ falta: true, pedirOLink: true });
  });

  /** Fixo serve para ligar: por telefone, nada a pedir. */
  it('por telefone, com fixo: sem link', () => {
    expect(contatoDaConsultaRemota('TELEFONE', { telefonePrincipal: '(86) 3221-0000' }))
      .toMatchObject({ falta: false, pedirOLink: false });
  });

  it('com celular, nada a pedir', () => {
    expect(contatoDaConsultaRemota('VIDEO', { telefoneSecundario: '86999290174' }))
      .toMatchObject({ falta: false, pedirOLink: false });
  });

  it('as duas telas desenham o botão quando a regra pede', () => {
    const painel = (ler('components/atendimentos/painel-da-consulta.tsx'));
    expect(painel).toContain('{c.contato.pedirOLink && (');
    expect(painel).toContain('<BotaoDoLinkDeRecadastro filiadoId={c.filiadoId} nome={c.filiadoNome}');
    const novo = (ler('components/atendimentos/novo-atendimento-drawer.tsx'));
    expect(novo).toContain('{contato.pedirOLink && (');
    expect(novo).toContain('<BotaoDoLinkDeRecadastro filiadoId={filiadoId} nome={filiadoNome}');
    // Com a consulta sendo marcada, quem fala é o painel dela — uma linha só.
    expect(novo).toContain("modalidade === 'REMOTA' && destino !== 'CONSULTA' ? contatoDoAtendimentoRemoto(fichaDoFiliado) : null");
    // O "Registrar desfecho" da lista também leva o nome ao painel.
    expect((ler('components/atendimentos/registrar-desfecho-modal.tsx')))
      .toContain('filiadoNome: atendimento?.filiado.nomeCompleto ?? null,');
  });

  /** A rota do link é de filiados, com EDITAR: oferecer o que a API recusaria é pior que não oferecer. */
  it('o botão só aparece para quem pode gerar o link, e abre a moldura da ficha', () => {
    const botao = (ler('components/filiados/botao-link-recadastro.tsx'));
    expect(botao).toContain("nivelEfetivo(user?.role, user?.permissoes, 'filiados') !== 'EDITAR'");
    expect(botao).toContain('<EnviarLinkModal filiadoId={filiadoId} nome={nome}');
  });
});

describe('no advogado, o contato chega pronto', () => {
  /** A importação gravou o celular de centenas de ativos só no secundário. */
  it('o celular do secundário vale — e aparece como WhatsApp', () => {
    expect(contatoParaQuemAtende({ telefonePrincipal: null, telefoneSecundario: '86999290174' }, 'VIDEO'))
      .toEqual({ linha: 'WhatsApp (86) 99929-0174', celular: '5586999290174', aviso: null });
  });

  it('fixo é dito como fixo, e por vídeo avisa que o link não vai pelo WhatsApp', () => {
    expect(contatoParaQuemAtende({ telefonePrincipal: '8632210000' }, 'VIDEO')).toEqual({
      linha: '(86) 3221-0000 · fixo, sem WhatsApp',
      celular: null,
      aviso: 'Sem celular no cadastro: o link da chamada não tem como ir pelo WhatsApp.',
    });
    // Por telefone, o fixo serve: nada a avisar.
    expect(contatoParaQuemAtende({ telefonePrincipal: '8632210000' }, 'TELEFONE').aviso).toBeNull();
  });

  it('sem número nenhum: diz, e por telefone avisa que não há para onde ligar', () => {
    expect(contatoParaQuemAtende({ telefonePrincipal: null }, 'TELEFONE'))
      .toEqual({ linha: 'sem telefone', celular: null, aviso: 'Sem telefone no cadastro: não há para onde ligar.' });
    // Presencial (ou tarefa sem hora): o número não é condição de nada.
    expect(contatoParaQuemAtende({ telefonePrincipal: null }, 'PRESENCIAL').aviso).toBeNull();
    expect(contatoParaQuemAtende(null, null)).toEqual({ linha: 'sem telefone', celular: null, aviso: null });
  });

  /** A consulta por vídeo: a mensagem já leva o link — o advogado não precisa copiar e colar. */
  it('na consulta, a mensagem do WhatsApp leva dia, hora e o link da chamada', () => {
    const msg = mensagemDoAdvogadoAoFiliado(
      {
        tipo: 'CONSULTA_JURIDICA', inicio: '2026-11-30T18:00:00.000Z', local: 'Por chamada de vídeo',
        linkReuniao: 'https://meet.google.com/abc-defg-hij', responsavel: { nome: 'Ana Souza', nomeExibicao: 'Dra. Ana' },
      },
      'MARIA DAS DORES',
    );
    expect(msg).toContain('seg, 30/11, às 15:00');
    expect(msg).toContain('com a Dra. Ana');
    expect(msg).toContain('https://meet.google.com/abc-defg-hij');
  });

  /** A base grava nome em caixa alta: a mensagem ao filiado não grita ("Olá, MARCIA."). */
  it('o nome do filiado sai sem caixa alta', () => {
    const msg = mensagemDoAdvogadoAoFiliado(
      { tipo: 'CONSULTA_JURIDICA', inicio: '2026-11-30T18:00:00.000Z', local: null, responsavel: null },
      'MARCIA VALERYA SOUSA E SILVA',
    );
    expect(msg).toContain('Olá, Marcia.');
  });

  it('fora da consulta, a saudação de sempre', () => {
    const msg = mensagemDoAdvogadoAoFiliado(
      { tipo: 'AUDIENCIA', inicio: '2026-11-30T18:00:00.000Z', responsavel: null },
      'MARIA DAS DORES',
    );
    expect(msg).toContain('Como podemos ajudar?');
  });

  it('a gaveta da agenda lê os dois telefones e só oferece WhatsApp com celular', () => {
    const gaveta = (ler('components/agenda/compromisso-drawer.tsx'));
    expect(gaveta).toContain('const contato = contatoParaQuemAtende(filiado, comoVaiSer);');
    expect(gaveta).toContain('mensagemDoAdvogadoAoFiliado(c, filiado.nomeCompleto),\n      filiado.telefoneSecundario,');
    expect(gaveta).toContain('{contato.celular && (');
    expect(gaveta).not.toContain("filiado.telefonePrincipal || 'sem telefone'");
    expect(gaveta).toContain('<BotaoDoLinkDeRecadastro filiadoId={filiado.id} nome={filiado.nomeCompleto}');
  });
});
