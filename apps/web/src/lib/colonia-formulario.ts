import { z } from 'zod';
import { limparComodidades, normalizarTexto } from './colonia-temporada';
import { cpfValido } from './cpf';

/**
 * O FORMULÁRIO DA RESERVA, MONTADO PELA DIRETORIA (24/12/2026) — "obviamente
 * vir um padrão, mas que a gente possa personalizar e estruturar".
 *
 * O padrão é o formulário de julho de 2026. A diretoria pode deixar alguns
 * campos OPCIONAIS ou nem perguntar, e acrescentar perguntas da temporada
 * ("Quantas pessoas vão?", "Vai levar criança?"). Nome, CPF, telefone e
 * formação ficam sempre: o CPF é a trava de uma reserva por pessoa, o
 * telefone é como a secretaria acha alguém e a formação dá o sufixo do COREN.
 *
 * A normalização é a MESMA do servidor (apps/api/.../colonia-regras.ts): a
 * página monta o formulário com ela e o servidor confere a reserva com ela.
 * Teste gêmeo nos dois lados — se um mudar, os dois caem.
 */

export type ModoDoCampo = 'obrigatorio' | 'opcional' | 'oculto';
export const MODOS_DO_CAMPO: readonly ModoDoCampo[] = ['obrigatorio', 'opcional', 'oculto'];

export const CAMPOS_AJUSTAVEIS = ['dataNascimento', 'coren', 'email', 'localTrabalho', 'cidade'] as const;
export type CampoAjustavel = (typeof CAMPOS_AJUSTAVEIS)[number];

export const TIPOS_DE_PERGUNTA = ['texto', 'sim_nao', 'escolha', 'numero'] as const;
export type TipoDePergunta = (typeof TIPOS_DE_PERGUNTA)[number];

export interface PerguntaDoFormulario {
  id: string;
  tipo: TipoDePergunta;
  rotulo: string;
  ajuda: string | null;
  obrigatoria: boolean;
  opcoes: string[];
}

export interface FormularioDaTemporada {
  campos: Record<CampoAjustavel, ModoDoCampo>;
  perguntas: PerguntaDoFormulario[];
}

/** Uma resposta gravada, com o texto da pergunta do dia. */
export interface RespostaGravada {
  id: string;
  pergunta: string;
  resposta: string;
}

export const FORMULARIO_PADRAO: FormularioDaTemporada = {
  campos: { dataNascimento: 'obrigatorio', coren: 'obrigatorio', email: 'opcional', localTrabalho: 'obrigatorio', cidade: 'obrigatorio' },
  perguntas: [],
};

export const MAX_PERGUNTAS = 10;
export const MAX_OPCOES = 12;

const textoLimpo = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** O formulário gravado (ou ausente, na API anterior) → o que vale. Gêmea da do servidor. */
export function formularioDaTemporada(gravado: unknown): FormularioDaTemporada {
  const bruto = (gravado && typeof gravado === 'object' ? gravado : {}) as { campos?: unknown; perguntas?: unknown };
  const camposBrutos = (bruto.campos && typeof bruto.campos === 'object' ? bruto.campos : {}) as Record<string, unknown>;
  const campos = { ...FORMULARIO_PADRAO.campos };
  for (const c of CAMPOS_AJUSTAVEIS) {
    const modo = camposBrutos[c];
    if (typeof modo === 'string' && (MODOS_DO_CAMPO as readonly string[]).includes(modo)) campos[c] = modo as ModoDoCampo;
  }
  const perguntas: PerguntaDoFormulario[] = [];
  const ids = new Set<string>();
  const rotulos = new Set<string>();
  for (const p of Array.isArray(bruto.perguntas) ? bruto.perguntas : []) {
    if (perguntas.length >= MAX_PERGUNTAS) break;
    if (!p || typeof p !== 'object') continue;
    const q = p as Record<string, unknown>;
    const id = textoLimpo(q.id, 40);
    const tipo = q.tipo as TipoDePergunta;
    const rotulo = textoLimpo(q.rotulo, 120);
    if (!/^[A-Za-z0-9_-]+$/.test(id) || ids.has(id)) continue;
    if (!(TIPOS_DE_PERGUNTA as readonly string[]).includes(tipo)) continue;
    if (!rotulo || rotulos.has(normalizarTexto(rotulo))) continue;
    const opcoes = tipo === 'escolha'
      ? limparComodidades((Array.isArray(q.opcoes) ? q.opcoes : []).map((o) => textoLimpo(o, 60))).slice(0, MAX_OPCOES)
      : [];
    if (tipo === 'escolha' && opcoes.length < 2) continue;
    ids.add(id);
    rotulos.add(normalizarTexto(rotulo));
    perguntas.push({ id, tipo, rotulo, ajuda: textoLimpo(q.ajuda, 200) || null, obrigatoria: q.obrigatoria === true, opcoes });
  }
  return { campos, perguntas };
}

export function ehFormularioPadrao(f: FormularioDaTemporada): boolean {
  return f.perguntas.length === 0 && CAMPOS_AJUSTAVEIS.every((c) => f.campos[c] === FORMULARIO_PADRAO.campos[c]);
}

// ---------------------------------------------------------------------------
// O que a tela mostra de cada campo e de cada tipo de pergunta
// ---------------------------------------------------------------------------

/** Os campos que ficam sempre — e por quê (a tela diz, para ninguém procurar o botão de tirar). */
export const CAMPOS_FIXOS: readonly { rotulo: string; porque: string }[] = [
  { rotulo: 'Nome completo', porque: 'é o nome do comprovante' },
  { rotulo: 'CPF', porque: 'uma reserva por pessoa' },
  { rotulo: 'Telefone', porque: 'é como a secretaria acha a pessoa' },
  { rotulo: 'Formação', porque: 'dá o final do COREN' },
];

export const ROTULO_DO_CAMPO: Record<CampoAjustavel, string> = {
  dataNascimento: 'Data de nascimento',
  coren: 'Número do COREN',
  email: 'E-mail',
  localTrabalho: 'Local de trabalho',
  cidade: 'Cidade e UF',
};

export const ROTULO_DO_MODO: Record<ModoDoCampo, string> = {
  obrigatorio: 'Obrigatório',
  opcional: 'Opcional',
  oculto: 'Não pedir',
};

export const ROTULO_DO_TIPO: Record<TipoDePergunta, string> = {
  texto: 'Texto',
  sim_nao: 'Sim ou não',
  escolha: 'Escolha',
  numero: 'Número',
};

/** Perguntas que costumam aparecer numa colônia — um toque e entram prontas. */
export const PERGUNTAS_PRONTAS: readonly Omit<PerguntaDoFormulario, 'id'>[] = [
  { tipo: 'numero', rotulo: 'Quantas pessoas vão, contando com você?', ajuda: null, obrigatoria: true, opcoes: [] },
  { tipo: 'texto', rotulo: 'Quem vai com você?', ajuda: 'Nome e parentesco de cada acompanhante.', obrigatoria: false, opcoes: [] },
  { tipo: 'sim_nao', rotulo: 'Vai levar criança?', ajuda: null, obrigatoria: false, opcoes: [] },
  { tipo: 'texto', rotulo: 'Precisa de acessibilidade ou de algum cuidado especial?', ajuda: null, obrigatoria: false, opcoes: [] },
  { tipo: 'texto', rotulo: 'Placa do carro', ajuda: 'Para a vaga no estacionamento.', obrigatoria: false, opcoes: [] },
];

// ---------------------------------------------------------------------------
// O montador (a seção "Formulário da reserva" da temporada)
// ---------------------------------------------------------------------------

/** Um id que não se repete e não muda quando o texto da pergunta muda. */
export function novoIdDePergunta(existentes: readonly { id: string }[], sorteio: () => number = Math.random): string {
  const usados = new Set(existentes.map((p) => p.id));
  for (let tentativa = 0; tentativa < 20; tentativa++) {
    const id = `p_${Math.floor(sorteio() * 36 ** 6).toString(36).padStart(6, '0')}`;
    if (!usados.has(id)) return id;
  }
  // Sorteio viciado (nunca acontece com Math.random): conta até achar um livre — nunca trava.
  let n = usados.size + 1;
  while (usados.has(`p_${n}`)) n += 1;
  return `p_${n}`;
}

export function mudarCampo(f: FormularioDaTemporada, campo: CampoAjustavel, modo: ModoDoCampo): FormularioDaTemporada {
  return { ...f, campos: { ...f.campos, [campo]: modo } };
}

export function acrescentarPergunta(
  f: FormularioDaTemporada,
  molde: Partial<Omit<PerguntaDoFormulario, 'id'>> = {},
  sorteio?: () => number,
): { formulario: FormularioDaTemporada; id: string | null } {
  if (f.perguntas.length >= MAX_PERGUNTAS) return { formulario: f, id: null };
  const id = novoIdDePergunta(f.perguntas, sorteio);
  const tipo = molde.tipo ?? 'texto';
  const nova: PerguntaDoFormulario = {
    id,
    tipo,
    rotulo: molde.rotulo ?? '',
    ajuda: molde.ajuda ?? null,
    obrigatoria: molde.obrigatoria ?? false,
    opcoes: tipo === 'escolha' ? [...(molde.opcoes?.length ? molde.opcoes : ['', ''])] : [],
  };
  return { formulario: { ...f, perguntas: [...f.perguntas, nova] }, id };
}

export function mudarPergunta(f: FormularioDaTemporada, id: string, mudanca: Partial<Omit<PerguntaDoFormulario, 'id'>>): FormularioDaTemporada {
  return {
    ...f,
    perguntas: f.perguntas.map((p) => {
      if (p.id !== id) return p;
      const nova = { ...p, ...mudanca };
      // Virou de escolha: começa com duas opções em branco; deixou de ser: sem opções.
      if (mudanca.tipo && mudanca.tipo !== p.tipo) nova.opcoes = mudanca.tipo === 'escolha' ? (p.opcoes.length ? p.opcoes : ['', '']) : [];
      return nova;
    }),
  };
}

export function moverPergunta(f: FormularioDaTemporada, id: string, direcao: -1 | 1): FormularioDaTemporada {
  const i = f.perguntas.findIndex((p) => p.id === id);
  const j = i + direcao;
  if (i < 0 || j < 0 || j >= f.perguntas.length) return f;
  const lista = [...f.perguntas];
  [lista[i], lista[j]] = [lista[j], lista[i]];
  return { ...f, perguntas: lista };
}

export function removerPergunta(f: FormularioDaTemporada, id: string): FormularioDaTemporada {
  return { ...f, perguntas: f.perguntas.filter((p) => p.id !== id) };
}

/**
 * O que impede salvar, na língua de quem monta (as mesmas recusas do
 * servidor, ditas antes de ir). Vazio = pode salvar.
 */
export function problemasDoFormulario(f: FormularioDaTemporada): string[] {
  const erros: string[] = [];
  const vistos = new Set<string>();
  f.perguntas.forEach((p, i) => {
    const rotulo = p.rotulo.replace(/\s+/g, ' ').trim();
    if (!rotulo) erros.push(`A ${i + 1}ª pergunta do formulário está sem texto.`);
    else if (vistos.has(normalizarTexto(rotulo))) erros.push(`A pergunta "${rotulo}" aparece duas vezes no formulário.`);
    vistos.add(normalizarTexto(rotulo));
    if (p.tipo === 'escolha' && limparComodidades(p.opcoes).length < 2)
      erros.push(`"${rotulo || `${i + 1}ª pergunta`}": dê ao menos 2 opções para escolher.`);
  });
  return erros;
}

/** O que vai para o servidor: limpo, e null quando é o padrão (vazio = o de sempre). */
export function formularioParaSalvar(f: FormularioDaTemporada): FormularioDaTemporada | null {
  const limpo: FormularioDaTemporada = {
    campos: { ...f.campos },
    perguntas: f.perguntas.map((p) => ({
      ...p,
      rotulo: p.rotulo.replace(/\s+/g, ' ').trim(),
      ajuda: p.ajuda?.replace(/\s+/g, ' ').trim() || null,
      opcoes: p.tipo === 'escolha' ? limparComodidades(p.opcoes) : [],
    })),
  };
  return ehFormularioPadrao(limpo) ? null : limpo;
}

/** "Data de nascimento, COREN e e-mail" — o resumo do que a temporada pede além do fixo. */
export function resumoDoFormulario(f: FormularioDaTemporada): string {
  const pede = CAMPOS_AJUSTAVEIS.filter((c) => f.campos[c] !== 'oculto').map((c) => ROTULO_DO_CAMPO[c].toLowerCase());
  const naoPede = CAMPOS_AJUSTAVEIS.filter((c) => f.campos[c] === 'oculto').map((c) => ROTULO_DO_CAMPO[c].toLowerCase());
  const lista = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}` : xs[0] ?? '');
  const n = f.perguntas.length;
  const partes = [
    `Nome, CPF, telefone e formação${pede.length ? `, ${lista(pede)}` : ''}`,
    n ? `${n === 1 ? '1 pergunta' : `${n} perguntas`} da temporada` : null,
  ].filter(Boolean);
  return `${partes.join(' + ')}.${naoPede.length ? ` Não pede ${lista(naoPede)}.` : ''}`;
}

// ---------------------------------------------------------------------------
// O formulário que o filiado preenche (a página pública e a prévia)
// ---------------------------------------------------------------------------

export interface ValoresDoCheckout {
  nomeCompleto: string;
  cpf: string;
  dataNascimento?: string;
  telefone: string;
  coren?: string;
  email?: string;
  formacao: 'ENFERMEIRO' | 'TECNICO' | 'AUXILIAR';
  localTrabalho1?: string;
  localTrabalho2?: string;
  cidade?: string;
  estado?: string;
  respostas?: Record<string, string>;
  aceiteTermoNoShow: true;
  consentimentoLgpd: true;
}

const soDigitos = (v: string | undefined) => (v ?? '').replace(/\D/g, '');

/**
 * As regras do formulário que o filiado preenche, pelo formulário da
 * temporada. Campo que a temporada não pede nem entra; opcional aceita vazio;
 * pergunta obrigatória sem resposta diz "Responda esta pergunta".
 */
export function esquemaDoCheckout(f: FormularioDaTemporada) {
  const modo = (c: CampoAjustavel) => f.campos[c];
  const opcional = (regra: z.ZodTypeAny) => z.union([z.literal(''), regra]).optional();
  const forma: Record<string, z.ZodTypeAny> = {
    nomeCompleto: z.string({ required_error: 'Informe o nome completo' }).trim().min(3, 'Informe o nome completo'),
    // O CPF tem de EXISTIR, não só ter 11 números: o servidor recusa os outros (26/12/2026).
    cpf: z.string({ required_error: 'Informe o CPF' })
      .refine((v) => soDigitos(v).length === 11, 'Informe os 11 números do CPF')
      .refine((v) => soDigitos(v).length !== 11 || cpfValido(v), 'Este CPF não parece certo. Confira os números.'),
    telefone: z.string({ required_error: 'Telefone inválido' }).refine((v) => [10, 11].includes(soDigitos(v).length), 'Telefone inválido'),
    formacao: z.enum(['ENFERMEIRO', 'TECNICO', 'AUXILIAR'], { required_error: 'Escolha a formação', invalid_type_error: 'Escolha a formação' }),
    aceiteTermoNoShow: z.literal(true, { errorMap: () => ({ message: 'É necessário aceitar o termo' }) }),
    consentimentoLgpd: z.literal(true, { errorMap: () => ({ message: 'É necessário autorizar o uso dos dados' }) }),
  };
  if (modo('dataNascimento') === 'obrigatorio') forma.dataNascimento = z.string({ required_error: 'Informe a data de nascimento' }).min(1, 'Informe a data de nascimento');
  else if (modo('dataNascimento') === 'opcional') forma.dataNascimento = z.string().optional();

  const corenValido = z.string({ required_error: 'Informe o número do COREN (1 a 6 dígitos)' })
    .refine((v) => soDigitos(v).length >= 1 && soDigitos(v).length <= 6, 'Informe o número do COREN (1 a 6 dígitos)');
  if (modo('coren') === 'obrigatorio') forma.coren = corenValido;
  else if (modo('coren') === 'opcional') forma.coren = opcional(corenValido);

  const emailValido = z.string({ required_error: 'Informe o e-mail' }).email('E-mail inválido');
  if (modo('email') === 'obrigatorio') forma.email = emailValido;
  else if (modo('email') === 'opcional') forma.email = opcional(emailValido);

  if (modo('localTrabalho') !== 'oculto') {
    forma.localTrabalho1 = modo('localTrabalho') === 'obrigatorio'
      ? z.string({ required_error: 'Informe o local de trabalho' }).trim().min(2, 'Informe o local de trabalho')
      : z.string().optional();
    forma.localTrabalho2 = z.string().optional();
  }
  if (modo('cidade') === 'obrigatorio') {
    forma.cidade = z.string({ required_error: 'Informe a cidade' }).trim().min(2, 'Informe a cidade');
    forma.estado = z.string({ required_error: 'UF' }).trim().min(2, 'UF');
  } else if (modo('cidade') === 'opcional') {
    forma.cidade = z.string().optional();
    forma.estado = z.string().optional();
  }

  if (f.perguntas.length) {
    const respostas: Record<string, z.ZodTypeAny> = {};
    for (const p of f.perguntas) {
      const msg = p.tipo === 'escolha' ? 'Escolha uma opção' : p.tipo === 'sim_nao' ? 'Marque sim ou não' : 'Responda esta pergunta';
      // Nunca tocada chega `undefined`: sem `required_error`, o zod diria "Required", em inglês.
      const texto = z.string({ required_error: msg, invalid_type_error: msg });
      const exigida = p.obrigatoria ? texto.trim().min(1, msg) : texto.optional();
      if (p.tipo === 'texto') respostas[p.id] = exigida.refine((v) => (v ?? '').length <= 500, 'No máximo 500 letras');
      else if (p.tipo === 'numero') respostas[p.id] = exigida.refine((v) => !v || /^\d{1,3}$/.test(v.trim()), 'Um número de 0 a 999');
      else respostas[p.id] = exigida;
    }
    // Sem o objeto (formulário que nunca respondeu nada), cada pergunta diz o que falta.
    forma.respostas = z.object(respostas).default({});
  }
  return z.object(forma);
}

/** Os valores do formulário em branco — todo campo com '' (o `undefined` viraria "Required" no zod). */
export function valoresIniciaisDoCheckout(f: FormularioDaTemporada): ValoresDoCheckout {
  return {
    nomeCompleto: '', cpf: '', telefone: '', dataNascimento: '', coren: '', email: '', formacao: 'ENFERMEIRO',
    localTrabalho1: '', localTrabalho2: '', cidade: '', estado: '',
    respostas: Object.fromEntries(f.perguntas.map((p) => [p.id, ''])),
    // O "aceite" começa desmarcado: o esquema exige `true` e diz por quê.
    aceiteTermoNoShow: false as unknown as true,
    consentimentoLgpd: false as unknown as true,
  };
}

/** As respostas que vão ao servidor: só as preenchidas, o número como número. Nenhuma → nada (o campo nem vai). */
export function respostasParaEnviar(f: FormularioDaTemporada, valores: Record<string, string> | undefined): Record<string, string | number> | undefined {
  const saida: Record<string, string | number> = {};
  for (const p of f.perguntas) {
    const v = (valores?.[p.id] ?? '').trim();
    if (!v) continue;
    saida[p.id] = p.tipo === 'numero' ? Number(v) : v;
  }
  return Object.keys(saida).length ? saida : undefined;
}

/** As respostas como o comprovante e o painel mostram (o mesmo formato que o servidor grava). */
export function respostasDoFormulario(f: FormularioDaTemporada, valores: Record<string, string> | undefined): RespostaGravada[] {
  return f.perguntas
    .map((p) => {
      const v = (valores?.[p.id] ?? '').trim();
      // Só o NÚMERO perde o zero da frente ("04" → "4"); texto fica como veio ("0123" é placa).
      return { id: p.id, pergunta: p.rotulo, resposta: p.tipo === 'numero' && /^\d+$/.test(v) ? String(Number(v)) : v };
    })
    .filter((r) => r.resposta);
}

/** Respostas de exemplo para a prévia do comprovante — plausíveis, não "lorem ipsum". */
export function respostasDeExemplo(f: FormularioDaTemporada): RespostaGravada[] {
  return f.perguntas.map((p) => ({
    id: p.id,
    pergunta: p.rotulo || 'Pergunta sem texto',
    resposta: p.tipo === 'numero' ? '4'
      : p.tipo === 'sim_nao' ? 'Sim'
      : p.tipo === 'escolha' ? limparComodidades(p.opcoes)[0] ?? '—'
      : 'Resposta de exemplo',
  }));
}
