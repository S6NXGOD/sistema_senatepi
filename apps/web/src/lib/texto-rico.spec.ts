import { marcarTexto, pedacosDoTexto, textoSemMarcas } from './texto-rico';

const so = (t: string) => pedacosDoTexto(t);

describe('texto com *negrito*, _itálico_ e links', () => {
  it('marca só o que está entre as marcas', () => {
    expect(so('Cada profissional tem direito a *um acompanhante*.')).toEqual([
      { texto: 'Cada profissional tem direito a ' },
      { texto: 'um acompanhante', negrito: true },
      { texto: '.' },
    ]);
    expect(so('_leve_ documento')).toEqual([{ texto: 'leve', italico: true }, { texto: ' documento' }]);
    expect(so('*_os dois_*')).toEqual([{ texto: 'os dois', negrito: true, italico: true }]);
  });

  it('asterisco e sublinhado soltos continuam sendo o que são', () => {
    for (const t of ['5 * 3 * 2', 'nome_completo_aqui', '* item\n* outro', 'Preencha *', '**', '_ _', 'a*b*c'])
      expect(so(t)).toEqual([{ texto: t }]);
  });

  it('a marca não atravessa a linha', () => {
    expect(so('*abre\nfecha*')).toEqual([{ texto: '*abre\nfecha*' }]);
  });

  it('emoji, acento e quebra de linha passam inteiros', () => {
    const t = '🎉 Festa\n\n📍 Momentus – Parnaíba-PI';
    expect(so(t)).toEqual([{ texto: t }]);
    expect(so('🎉*Festa*🎉')).toEqual([{ texto: '🎉' }, { texto: 'Festa', negrito: true }, { texto: '🎉' }]);
  });

  it('o endereço vira link sem engolir a pontuação da frase', () => {
    expect(so('Veja em https://exemplo.org/a_b_c?x=1.')).toEqual([
      { texto: 'Veja em ' },
      { texto: 'https://exemplo.org/a_b_c?x=1', link: 'https://exemplo.org/a_b_c?x=1' },
      { texto: '.' },
    ]);
    expect(so('www.exemplo.org')).toEqual([{ texto: 'www.exemplo.org', link: 'https://www.exemplo.org' }]);
    expect(so('*https://exemplo.org*')).toEqual([{ texto: 'https://exemplo.org', negrito: true, link: 'https://exemplo.org' }]);
  });

  it('nada além de http(s) vira link', () => {
    for (const t of ['javascript:alert(1)', 'data:text/html,x', 'http://', 'wwwx.com', 'veja o www. dele'])
      expect(so(t).some((p) => p.link)).toBe(false);
    // Tags saem como texto: quem desenha é o React.
    expect(so('<img src=x onerror=alert(1)>')).toEqual([{ texto: '<img src=x onerror=alert(1)>' }]);
  });

  it('sem marcas', () => {
    expect(textoSemMarcas('*Festa* do _sindicato_: https://x.org/a')).toBe('Festa do sindicato: https://x.org/a');
    expect(textoSemMarcas(null)).toBe('');
  });

  it('texto grande não trava a página', () => {
    const t = '*a '.repeat(1300);
    const inicio = Date.now();
    pedacosDoTexto(t);
    expect(Date.now() - inicio).toBeLessThan(500);
  });
});

describe('os botões de negrito e itálico', () => {
  /** «» = a seleção. */
  const usar = (desenho: string, marca: '*' | '_' = '*') => {
    const inicio = desenho.indexOf('«');
    const r = marcarTexto(desenho.replace(/[«»]/g, ''), inicio, desenho.indexOf('»') - 1, marca);
    return `${r.texto.slice(0, r.inicio)}«${r.texto.slice(r.inicio, r.fim)}»${r.texto.slice(r.fim)}`;
  };

  it('marca o que está selecionado, e o segundo toque desmarca', () => {
    expect(usar('leve «um documento» com foto')).toBe('leve «*um documento*» com foto');
    expect(usar('leve «*um documento*» com foto')).toBe('leve «um documento» com foto');
    expect(usar('leve «um documento»', '_')).toBe('leve «_um documento_»');
  });

  it('o espaço que veio na seleção fica do lado de fora: com ele a marca não valeria', () => {
    expect(usar('leve« um documento »com foto')).toBe('leve« *um documento* »com foto');
  });

  it('várias linhas: uma marca em cada, e a linha vazia fica vazia', () => {
    expect(usar('«Dia 15\n\nÀs 20h»')).toBe('«*Dia 15*\n\n*Às 20h*»');
    // Metade já marcada: completa em vez de desmarcar.
    expect(usar('«*Dia 15*\nÀs 20h»')).toBe('«*Dia 15*\n*Às 20h*»');
  });

  it('sem seleção, abre o par com o cursor no meio', () => {
    expect(usar('leve «»')).toBe('leve *«»*');
  });
});
