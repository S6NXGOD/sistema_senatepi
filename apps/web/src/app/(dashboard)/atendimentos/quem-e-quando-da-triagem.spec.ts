import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const semComentarios = (p: string) =>
  readFileSync(p, 'utf8')
    .replace(/\r\n/g, '\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

const LISTA = semComentarios(join(__dirname, 'page.tsx'));
const GAVETA = semComentarios(
  join(__dirname, '../../../components/atendimentos/atendimento-drawer.tsx'),
);
const SERVICO = readFileSync(
  join(__dirname, '../../../../../api/src/modules/atendimentos/atendimentos.service.ts'),
  'utf8',
).replace(/\r/g, '');

/**
 * "COMO SEI QUE HORAS FOI FEITA A TRIAGEM NESSA LISTAGEM E ATÉ MESMO QUEM FOI
 * QUE REALIZOU? NÃO TENHO ESSA INFORMAÇÃO NEM MESMO NO DETALHAMENTO."
 * — o dono, 07/10/2026.
 *
 * O dado SEMPRE existiu: `atendentePorId` é coluna obrigatória e `created_at`
 * guarda o instante inteiro. Medido na produção: **35 triagens, duas pessoas**
 * (Julian Helton 30, Ivo Ramos 5), **nenhuma sem atendente**.
 *
 * O que faltava era a tela:
 *
 *  · na LISTAGEM, a hora morava só no `title` — invisível no celular, onde não
 *    há mouse — e o atendente não era desenhado em lugar nenhum, embora a API
 *    já o mandasse;
 *  · na GAVETA, as duas metades existiam nas PONTAS OPOSTAS: o horário no topo
 *    e "Registrado por" no rodapé, depois do desfecho e das consultas.
 *
 * E a hora não é enfeite: **8 dias da produção têm mais de uma triagem**, todas
 * entre 8h e 13h. Sem ela, duas linhas do mesmo dia são indistinguíveis e a
 * ordem da fila some.
 */
describe('a listagem diz quando e por quem', () => {
  it('a hora entra na linha, não só no title', () => {
    expect(LISTA).toContain('{formatData(a.createdAt)} {formatHora(a.createdAt)}');
  });

  /*
    O NOME CURTO MUDOU DE REGRA (29/11/2026): `soOPrimeiroNome` cortava a
    "Dra. Shérad" em "Dra.". A linha de quem fez, ao lado, mostra advogados — e
    as duas pessoas da mesma linha são cortadas pela mesma função.
  */
  it('e há uma célula de quem registrou', () => {
    expect(LISTA).toContain('const QuemTriouCel = ({ a }: { a: AtendimentoLista }) => {');
    expect(LISTA).toContain('primeiroNomeCurto(nome)');
    expect(LISTA).not.toContain('soOPrimeiroNome(');
  });

  /** Nas DUAS telas: a fileira de pastilhas do celular e a coluna da tabela. */
  it('aparece no celular e no desktop', () => {
    expect(LISTA.match(/<QuemTriouCel a=\{a\} \/>/g)).toHaveLength(2);
  });

  /**
   * O NOME CURTO É O VOCABULÁRIO DA CASA, e a foto distingue num relance —
   * com duas pessoas registrando, o avatar resolve antes da leitura.
   */
  it('usa nome de exibição e foto, com o nome inteiro na dica', () => {
    expect(LISTA).toContain('a.atendente.nomeExibicao || a.atendente.nome');
    expect(LISTA).toContain('Triagem registrada por ${a.atendente.nome} em ${formatDataHora(a.createdAt)}.');
  });

  /** Atendimento sem atendente não inventa linha vazia (hoje não há nenhum). */
  it('sem atendente, não desenha nada', () => {
    expect(LISTA).toContain('if (!a.atendente) return null;');
  });
});

/**
 * QUEM FEZ A SITUAÇÃO, E QUANDO — 29/11/2026.
 *
 * "Em consulta marcada ou consulta atendida até outras modalidades, é
 * interessante mostrar quem fez e com a fotinha. E que horas que fez e
 * quando." A regra tem teste com valores em `lib/quem-fez-a-situacao.spec.ts`;
 * aqui, só a montagem.
 */
describe('a situação diz quem fez e quando', () => {
  it('a célula lê a regra única e desenha o rosto', () => {
    const i = LISTA.indexOf('const QuemFezCel = ({ a }: { a: AtendimentoLista }) => {');
    expect(i).toBeGreaterThan(0);
    const celula = LISTA.slice(i, LISTA.indexOf('const EsperaCel', i));
    expect(celula).toContain('const q = quemFezASituacao(a);');
    expect(celula).toContain('<AvatarPessoa nome={nome} url={q.pessoa.avatarUrl} tamanho="xs" titulo={q.frase} />');
    expect(celula).toContain('{rotuloDoInstante(q.quando)}');
    // A frase inteira vai para o leitor de tela; o desenho, não.
    expect(celula).toContain('<span className="sr-only">{q.frase}</span>');
  });

  /** O fato da consulta leva à consulta — e só para quem pode abrir a agenda. */
  it('quando o fato é da consulta, a linha leva à agenda', () => {
    expect(LISTA).toContain('return veAgenda && q.compromissoId ? (');
    expect(LISTA).toContain('href={`/agenda?compromisso=${q.compromissoId}`}');
  });

  it('aparece no celular e no computador', () => {
    expect(LISTA.match(/<QuemFezCel a=\{a\} \/>/g)).toHaveLength(2);
  });

  /**
   * A DATA DA CONSULTA NÃO APARECE DUAS VEZES. Ela saiu da coluna da triagem
   * (que só a mostrava sozinha) e foi para o lado de quem atende.
   */
  it('a coluna da triagem não desenha mais a consulta', () => {
    const i = LISTA.indexOf('const EsperaCel = ({ a }: { a: AtendimentoLista }) => {');
    const espera = LISTA.slice(i, LISTA.indexOf('const ResultadoCel', i));
    expect(espera).not.toContain('/agenda?compromisso=');
    expect(espera).not.toContain("e.tipo === 'CONSULTA'");
  });

  /** No celular não há cabeçalho de coluna: a linha da triagem diz que é dela. */
  it('no celular, a linha da triagem leva o nome', () => {
    expect(LISTA).toContain('<span className="font-medium">Triagem</span>');
  });
});

describe('a gaveta junta as duas metades', () => {
  it('quem registrou fica junto do horário, no topo', () => {
    const i = GAVETA.indexOf('{formatDataHora(at.createdAt)}');
    expect(i).toBeGreaterThan(0);
    const trecho = GAVETA.slice(i, i + 420);
    expect(trecho).toContain('at.atendente.nomeExibicao || at.atendente.nome');
  });

  /** E não fica mais órfão no rodapé, longe do horário. */
  it('o "Registrado por" do rodapé saiu', () => {
    expect(GAVETA).not.toContain('Registrado por <strong>');
  });
});

describe('a API manda o necessário para isso', () => {
  it('o atendente vem com nome curto e foto nas três respostas', () => {
    expect(SERVICO.match(/atendente: RESPONSAVEL_COM_FOTO/g)?.length).toBeGreaterThanOrEqual(3);
    expect(SERVICO).not.toContain('atendente: { select: { id: true, nome: true } }');
  });
});
