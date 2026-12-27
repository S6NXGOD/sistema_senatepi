import { cartaoDoFormulario, encurtar, semEmoji } from './formularios-cartao';
import type { PaginaDoFormulario } from './formularios';

const SINDICATO = { sigla: 'SINDX', descricao: 'Sindicato X' };
const pagina = (p: Partial<PaginaDoFormulario> = {}): PaginaDoFormulario => ({
  slug: 'festa', titulo: 'Festa – Confirmação de presença', descricao: null, situacao: 'ABERTO', cor: null, arte: null,
  inicio: '2027-01-15T23:00:00.000Z', fim: null, localNome: 'Momentus – Parnaíba-PI', localEndereco: null, localMapaUrl: null,
  encerraEm: '2027-01-11T02:59:00.000Z', restam: 12, perguntas: [], imagens: {}, ...p,
});

describe('o cartão do link no WhatsApp', () => {
  it('o que é, quando e onde', () => {
    expect(cartaoDoFormulario(pagina(), SINDICATO)).toMatchObject({
      titulo: 'Festa – Confirmação de presença · SINDX',
      quando: 'Sexta-feira, 15 de janeiro de 2027', hora: 'A partir das 20h', onde: 'Momentus – Parnaíba-PI',
      descricao: 'Sexta-feira, 15 de janeiro de 2027 · A partir das 20h — Momentus – Parnaíba-PI',
    });
    expect(cartaoDoFormulario(pagina({ titulo: 'Festa do Sindx' }), SINDICATO).titulo).toBe('Festa do Sindx');
  });

  it('nada que envelheça: vagas, prazo e situação não mudam o cartão', () => {
    const a = cartaoDoFormulario(pagina(), SINDICATO);
    const b = cartaoDoFormulario(pagina({ restam: 0, situacao: 'ESGOTADO', encerraEm: null }), SINDICATO);
    expect(b).toEqual(a);
    expect(JSON.stringify(a)).not.toMatch(/vaga|aberto|encerrad/i);
  });

  it('sem data, a apresentação sem as marcas; sem nada, o convite', () => {
    const semData = { inicio: null, localNome: null };
    expect(cartaoDoFormulario(pagina({ ...semData, descricao: '*Escolha* o tamanho\n\nda sua camisa' }), SINDICATO).descricao).toBe('Escolha o tamanho da sua camisa');
    expect(cartaoDoFormulario(pagina(semData), SINDICATO).descricao).toBe('Abra o link para responder.');
    expect(cartaoDoFormulario(pagina({ ...semData, descricao: 'palavra '.repeat(60) }), SINDICATO).descricao.length).toBeLessThanOrEqual(160);
  });

  it('a versão muda com o conteúdo e com a arte, e não com a assinatura do endereço', () => {
    const arte = (url: string) => ({ url, largura: 1080, altura: 1350 });
    const v = (p: Partial<PaginaDoFormulario>) => cartaoDoFormulario(pagina(p), SINDICATO).versao;
    expect(v({ arte: arte('https://x/a.webp?exp=1') })).toBe(v({ arte: arte('https://x/a.webp?exp=2') }));
    expect(v({ arte: arte('https://x/a.webp') })).not.toBe(v({ arte: arte('https://x/b.webp') }));
    expect(v({ titulo: 'Outra' })).not.toBe(v({}));
    expect(v({ cor: '#aa3300' })).not.toBe(v({}));
  });

  it('sem página (link errado, rascunho, API fora) sai um cartão que não promete nada', () => {
    expect(cartaoDoFormulario(null, SINDICATO)).toMatchObject({ titulo: 'Formulário · SINDX', descricao: 'Formulário do Sindicato X.', arte: null });
  });

  it('emoji sai do desenho, e o texto não fica com buraco', () => {
    expect(semEmoji('🎉 Festa 👨‍👩‍👧 do 🇧🇷 sindicato ❤️')).toBe('Festa do sindicato');
    expect(semEmoji('1º de maio – 20h, 100%')).toBe('1º de maio – 20h, 100%');
    expect(cartaoDoFormulario(pagina({ titulo: '🎉🎉' }), SINDICATO).nome).toBe('Formulário');
  });

  it('encurta em palavra inteira', () => {
    expect(encurtar('uma frase que passa do tamanho', 20)).toBe('uma frase que passa…');
    expect(encurtar('curta', 20)).toBe('curta');
    expect(Array.from(encurtar('a'.repeat(50), 20))).toHaveLength(20);
  });
});
