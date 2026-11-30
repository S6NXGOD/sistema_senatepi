import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  LOCAL_POR_TELEFONE, LOCAL_POR_VIDEO, comoVaiSerAtividade, formaParaGravar, localDizRemoto, localEhSoAForma,
  type ComoVaiSer,
} from './agenda';
import {
  CANAIS, consultaPelaModalidade, contatoDoAtendimentoRemoto, modalidadePeloCanal, modalidadeTravadaPelaConsulta,
  MODALIDADE_ATENDIMENTO_LABEL,
} from './atendimentos';

/**
 * PRESENCIAL OU REMOTO — 28/11/2026.
 *
 * O dono: "O negócio é classificar se o atendimento é remoto ou presencial.
 * Faltou isso na hora de cadastrar a triagem e na listagem também. (...) vale
 * pra agenda e prazos também além de na hora de cadastrar."
 *
 * Duas pontas leem a mesma coisa: o selo da agenda (`comoVaiSerAtividade`, aqui)
 * e o servidor, que acerta o atendimento quando a consulta muda de forma pela
 * agenda (`modalidadeDoAtendimentoPeloLocal`). Se uma mudar sem a outra, a
 * agenda diz "Por vídeo" e a triagem diz "Presencial" da mesma consulta.
 */

const API = join(__dirname, '../../../api/src/modules/atendimentos/encaminhamento.util.ts');
const apiFonte = readFileSync(API, 'utf8');
const WEB = readFileSync(join(__dirname, 'agenda.ts'), 'utf8');

describe('o selo da agenda — comoVaiSerAtividade', () => {
  /*
    A MESMA TABELA da spec da API (`forma-da-consulta-no-atendimento.spec.ts`).
    Lá a resposta é PRESENCIAL/REMOTA; aqui, a forma — remota é VIDEO ou TELEFONE.
  */
  it.each([
    [null, null, 'PRESENCIAL'],
    ['', null, 'PRESENCIAL'],
    ['Sede do sindicato', null, 'PRESENCIAL'],
    ['Sala 2', null, 'PRESENCIAL'],
    ['Por telefone', null, 'TELEFONE'],
    ['Por chamada de vídeo', null, 'VIDEO'],
    ['Sala 2', 'https://meet.google.com/abc-defg-hij', 'VIDEO'],
    ['Audiência virtual', null, 'VIDEO'],
    ['Sala online do TRT', null, 'VIDEO'],
    ['Videoconferência', null, 'VIDEO'],
    ['Atendimento remoto', null, 'VIDEO'],
    ['1ª Vara do Trabalho de Teresina · audiência virtual', null, 'VIDEO'],
  ])('consulta com local %p e link %p → %s', (local, link, esperado) => {
    expect(comoVaiSerAtividade({ tipo: 'CONSULTA_JURIDICA', local, linkReuniao: link })).toBe(esperado);
  });

  it('só quem tem hora marcada tem "como vai ser": prazo e tarefa não ganham selo', () => {
    expect(comoVaiSerAtividade({ tipo: 'PRAZO', local: 'Por telefone' })).toBeNull();
    expect(comoVaiSerAtividade({ tipo: 'DILIGENCIA', local: null })).toBeNull();
    for (const tipo of ['CONSULTA_JURIDICA', 'REUNIAO', 'AUDIENCIA', 'PERICIA']) {
      expect(comoVaiSerAtividade({ tipo, local: null })).toBe('PRESENCIAL');
    }
  });

  it('os nomes da forma são os mesmos que a triagem grava (LOCAL_DA_MODALIDADE, na API)', () => {
    expect(apiFonte).toContain(`VIDEO: '${LOCAL_POR_VIDEO}'`);
    expect(apiFonte).toContain(`TELEFONE: '${LOCAL_POR_TELEFONE}'`);
  });

  it('a palavra que diz "a distância" é a mesma regra no servidor e no selo', () => {
    const regra = (fonte: string) => fonte.match(/const LOCAL_DE_EVENTO_REMOTO = (\/.+\/i);/)?.[1];
    expect(regra(WEB)).toBeTruthy();
    expect(regra(apiFonte)).toBe(regra(WEB));
  });
});

describe('o formulário da agenda grava o que o selo lê de volta — formaParaGravar', () => {
  const VIDEO_URL = 'https://meet.google.com/abc-defg-hij';

  it.each<[ComoVaiSer, string, string | null]>([
    ['PRESENCIAL', '', null],
    ['PRESENCIAL', 'Sala 2', null],
    ['VIDEO', '', VIDEO_URL],
    ['VIDEO', '', null],
    ['VIDEO', '1ª Vara — sala de audiências', VIDEO_URL],
    ['TELEFONE', '', null],
    ['TELEFONE', 'Sala 2', null],
  ])('%s, lugar %p, link %p: salvo e relido, o selo diz o mesmo', (como, local, linkUrl) => {
    for (const ehEdicao of [false, true]) {
      const g = formaParaGravar({ comHora: true, como, local, linkUrl, ehEdicao });
      expect(comoVaiSerAtividade({ tipo: 'REUNIAO', local: g.local, linkReuniao: g.linkReuniao })).toBe(como);
    }
  });

  it('por telefone: o local diz a forma e o link sai (na edição, é apagado)', () => {
    expect(formaParaGravar({ comHora: true, como: 'TELEFONE', local: 'Sala 2', linkUrl: VIDEO_URL, ehEdicao: true }))
      .toEqual({ local: LOCAL_POR_TELEFONE, linkReuniao: null });
    expect(formaParaGravar({ comHora: true, como: 'TELEFONE', local: '', linkUrl: null, ehEdicao: false }))
      .toEqual({ local: LOCAL_POR_TELEFONE, linkReuniao: undefined });
  });

  it('por vídeo sem lugar escrito: "Por chamada de vídeo", como a triagem grava', () => {
    expect(formaParaGravar({ comHora: true, como: 'VIDEO', local: '', linkUrl: VIDEO_URL, ehEdicao: false }))
      .toEqual({ local: LOCAL_POR_VIDEO, linkReuniao: VIDEO_URL });
  });

  it('de telefone para presencial, na edição: o "Por telefone" é APAGADO, senão o selo seguiria remoto', () => {
    expect(formaParaGravar({ comHora: true, como: 'PRESENCIAL', local: 'Por telefone', linkUrl: null, ehEdicao: true }))
      .toEqual({ local: null, linkReuniao: null });
  });

  it('a audiência que o robô leu como virtual, corrigida para presencial, fica com a vara e sem o "virtual"', () => {
    const g = formaParaGravar({
      comHora: true, como: 'PRESENCIAL', local: '1ª Vara do Trabalho de Teresina · audiência virtual', linkUrl: null, ehEdicao: true,
    });
    expect(g).toEqual({ local: '1ª Vara do Trabalho de Teresina', linkReuniao: null });
    expect(comoVaiSerAtividade({ tipo: 'AUDIENCIA', ...g })).toBe('PRESENCIAL');
  });

  it('sem hora marcada, grava como sempre gravou: local e link livres', () => {
    expect(formaParaGravar({ comHora: false, como: 'TELEFONE', local: ' Cartório ', linkUrl: null, ehEdicao: false }))
      .toEqual({ local: 'Cartório', linkReuniao: undefined });
    expect(formaParaGravar({ comHora: false, como: 'PRESENCIAL', local: '', linkUrl: VIDEO_URL, ehEdicao: true }))
      .toEqual({ local: undefined, linkReuniao: VIDEO_URL });
  });

  it('o formulário avisa quando o lugar escrito contradiz o "Presencial" — e não por causa do sufixo do robô', () => {
    expect(localDizRemoto('Sala virtual 3')).toBe(true);
    expect(localDizRemoto('online')).toBe(true);
    expect(localDizRemoto('1ª Vara · audiência virtual')).toBe(false);
    expect(localDizRemoto('Sala 2')).toBe(false);
    expect(localDizRemoto(null)).toBe(false);
  });

  it('o local que é só o nome da forma não se repete ao lado do selo', () => {
    expect(localEhSoAForma('Por telefone')).toBe(true);
    expect(localEhSoAForma(' Por chamada de vídeo ')).toBe(true);
    expect(localEhSoAForma('Sala 2')).toBe(false);
    expect(localEhSoAForma(null)).toBe(false);
  });
});

describe('a triagem — o Novo atendimento e o passo da consulta', () => {
  it('o canal sugere: balcão é presencial; os outros quatro, remoto', () => {
    expect(CANAIS.map((c) => [c, modalidadePeloCanal(c)])).toEqual([
      ['PRESENCIAL', 'PRESENCIAL'],
      ['WHATSAPP', 'REMOTA'],
      ['TELEFONE', 'REMOTA'],
      ['EMAIL', 'REMOTA'],
      ['SITE', 'REMOTA'],
    ]);
  });

  it('"Remoto", no masculino: a lista lê "atendimento remoto"', () => {
    expect(MODALIDADE_ATENDIMENTO_LABEL).toEqual({ PRESENCIAL: 'Presencial', REMOTA: 'Remoto' });
  });

  it('a consulta abre com a forma da triagem: presencial na sede, remoto por telefone; antigo, na sede', () => {
    expect(consultaPelaModalidade('PRESENCIAL')).toBe('SEDE');
    expect(consultaPelaModalidade('REMOTA')).toBe('TELEFONE');
    expect(consultaPelaModalidade(null)).toBe('SEDE');
    expect(consultaPelaModalidade(undefined)).toBe('SEDE');
  });

  /*
    E QUANDO NÃO HÁ WHATSAPP, A LINHA OFERECE O LINK (30/11/2026): "caso ele não
    tenha, mandar preencher com o link de recadastramento". Fixo serve para
    ligar — não é falta, não ganha âmbar —, mas também ganha o link: o WhatsApp
    é por onde o advogado manda o link da chamada.
  */
  it('remoto diz por onde falar com a pessoa — o número da ficha, ou a falta dele', () => {
    expect(contatoDoAtendimentoRemoto({ telefonePrincipal: '86999887766' }))
      .toEqual({ falta: false, pedirOLink: false, texto: expect.stringContaining('WhatsApp') });
    expect(contatoDoAtendimentoRemoto({ telefonePrincipal: '8632211000' }))
      .toEqual({ falta: false, pedirOLink: true, texto: expect.stringContaining('sem WhatsApp') });
    expect(contatoDoAtendimentoRemoto({ telefonePrincipal: null, telefoneSecundario: '' }))
      .toEqual({ falta: true, pedirOLink: true, texto: expect.stringContaining('não tem telefone') });
    // O celular só no secundário (a importação gravou centenas assim) também é WhatsApp.
    expect(contatoDoAtendimentoRemoto({ telefonePrincipal: '8632211000', telefoneSecundario: '86999887766' }))
      .toMatchObject({ falta: false, pedirOLink: false, texto: expect.stringContaining('(86) 99988-7766') });
    // Ficha ainda carregando: nada a dizer, em vez de "não tem telefone".
    expect(contatoDoAtendimentoRemoto(undefined)).toBeNull();
  });
});

describe('a gaveta — quando a classificação trava', () => {
  it('com consulta de pé, quem diz é a consulta; cancelada (ou nenhuma) solta — a regra da API', () => {
    expect(modalidadeTravadaPelaConsulta(null)).toBe(false);
    expect(modalidadeTravadaPelaConsulta(undefined)).toBe(false);
    expect(modalidadeTravadaPelaConsulta({ estado: 'CANCELADA' })).toBe(false);
    for (const estado of ['AGENDADA', 'HOJE', 'EM_CONSULTA', 'FICOU_PARA_TRAS', 'ATENDIDA'] as const) {
      expect(modalidadeTravadaPelaConsulta({ estado })).toBe(true);
    }
    // A recusa do servidor é a mesma condição (atendimentos.service, `atualizarModalidade`).
    const servico = readFileSync(join(__dirname, '../../../api/src/modules/atendimentos/atendimentos.service.ts'), 'utf8');
    expect(servico).toMatch(/if \(consulta && consulta\.estado !== 'CANCELADA'\) \{\s*throw new BadRequestException\(\s*'Este atendimento tem consulta marcada/);
  });
});
