'use client';

import { useEffect, useRef, type ChangeEvent, type ReactNode } from 'react';
import { AlertCircle, Check, ChevronDown, Plus, X } from 'lucide-react';
import { Combobox } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import type { ImagemDoFormulario } from '@/lib/formularios';
import {
  MAX_TEXTO_CURTO, MAX_TEXTO_DA_OPCAO, MAX_TEXTO_LONGO, OUTRO, VAI, mascaraDeCpf, mascaraDeTelefone, opcoesMarcadas, opcoesParaCondicao,
  type OpcaoDaPergunta, type Pergunta, type Respostas, type ValorDaResposta,
} from '@/lib/formulario-regras';
import { cn } from '@/lib/utils';
import { TextoRico } from './texto-rico';

/** O id do elemento que recebe o foco quando a pergunta tem erro. */
export const idDoCampo = (perguntaId: string) => `campo-${perguntaId}`;

/** Até aqui a lista é a nativa do aparelho; acima, uma com busca. */
const LISTA_CURTA = 12;
/** Opções miúdas ("P", "M", "GG") ficam lado a lado, e não numa pilha de linhas. */
const OPCAO_MIUDA = 12;

interface Props {
  pergunta: Pergunta;
  valor: ValorDaResposta | undefined;
  /** O texto do "Outro". */
  outro: string;
  erro?: string;
  imagem?: ImagemDoFormulario;
  onChange: (valor: ValorDaResposta) => void;
  onOutro: (texto: string) => void;
}

/** O que a pessoa digitou, do jeito que o campo guarda: com a máscara, ou só os números. */
function comoOCampoGuarda(p: Pergunta, cru: string): string {
  if (p.tipo === 'telefone') return mascaraDeTelefone(cru);
  if (p.tipo === 'cpf') return mascaraDeCpf(cru);
  if (p.tipo === 'numero') return cru.replace(/[^\d.,-]/g, '');
  return cru;
}

/**
 * O QUE JÁ ESTÁ ESCRITO NA TELA. O formulário chega pronto do servidor, e numa
 * internet lenta dá tempo de preencher antes de o JavaScript acordar: o texto
 * fica no campo, mas a página não sabe dele, e o apagaria na mudança seguinte.
 */
export function lerDaTela(perguntas: Pergunta[], tela: Pick<Document, 'getElementById' | 'getElementsByName'> = document): Respostas {
  const escritas: Respostas = {};
  for (const p of perguntas) {
    const id = idDoCampo(p.id);
    if (p.tipo === 'presenca' || p.tipo === 'escolha' || p.tipo === 'varias') {
      const marcadas = (Array.from(tela.getElementsByName(id)) as HTMLInputElement[]).filter((c) => c.checked).map((c) => c.value);
      if (marcadas.length) escritas[p.id] = p.tipo === 'varias' ? marcadas : marcadas[0];
      continue;
    }
    const campo = tela.getElementById(id) as HTMLInputElement | null;
    // Na lista com busca, o que está escrito é a procura, e não a escolha.
    if (!campo?.value || (p.tipo === 'lista' && campo.tagName !== 'SELECT')) continue;
    const texto = comoOCampoGuarda(p, campo.value);
    if (texto) escritas[p.id] = p.tipo === 'acompanhantes' ? [texto] : texto;
  }
  return escritas;
}

/** Uma pergunta na página: o texto, a ajuda, o controle certo para o tipo e o erro embaixo. */
export function CampoDaPergunta(props: Props) {
  const { pergunta: p, erro, imagem } = props;
  if (p.tipo === 'conteudo') return <Conteudo pergunta={p} imagem={imagem} />;

  const id = idDoCampo(p.id);
  const deOpcoes = p.tipo === 'presenca' || p.tipo === 'escolha' || p.tipo === 'varias';
  const ajudas = [p.ajuda ? `${id}-ajuda` : '', erro ? `${id}-erro` : ''].filter(Boolean).join(' ') || undefined;
  const titulo = (
    <>
      <span className="break-words">{p.rotulo || 'Pergunta sem texto'}</span>
      {!p.obrigatoria && <>{' '}<span className="whitespace-nowrap text-sm font-normal text-muted-foreground">(opcional)</span></>}
    </>
  );
  const corpo = (
    <>
      {p.ajuda && <p id={`${id}-ajuda`} className="mt-1 text-sm leading-snug text-muted-foreground">{p.ajuda}</p>}
      <div className="mt-2.5"><Controle {...props} id={id} descritoPor={ajudas} /></div>
      {erro && (
        <p id={`${id}-erro`} role="alert" className="mt-2 flex items-start gap-1.5 text-sm font-medium text-red-600 dark:text-red-400">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {erro}
        </p>
      )}
    </>
  );

  // Grupo de opções não é um campo: `legend` diz a pergunta a quem usa leitor de tela.
  return deOpcoes ? (
    <fieldset className="min-w-0" aria-describedby={ajudas}>
      <legend className="text-base font-semibold leading-snug">{titulo}</legend>
      {corpo}
    </fieldset>
  ) : (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-base font-semibold leading-snug">{titulo}</label>
      {corpo}
    </div>
  );
}

function Conteudo({ pergunta: p, imagem }: { pergunta: Pergunta; imagem?: ImagemDoFormulario }) {
  return (
    <div className="min-w-0 space-y-2.5">
      {p.rotulo && <h2 className="break-words text-lg font-semibold leading-snug">{p.rotulo}</h2>}
      {imagem && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imagem.url} alt={p.rotulo} width={imagem.largura} height={imagem.altura} loading="lazy" className="h-auto max-h-[80vh] w-full rounded-xl border bg-muted object-contain" />
      )}
      {p.ajuda && <TextoRico texto={p.ajuda} className="text-[15px] leading-relaxed text-foreground/85" />}
    </div>
  );
}

const CAMPO = 'h-12 rounded-xl text-base md:h-12 md:text-base';
const comErro = (erro?: string) => (erro ? 'border-red-500 focus-visible:ring-red-500 dark:border-red-400' : '');

function Controle({ pergunta: p, valor, outro, erro, onChange, onOutro, id, descritoPor }: Props & { id: string; descritoPor?: string }) {
  const texto = typeof valor === 'string' ? valor : '';
  const comuns = {
    id,
    'aria-invalid': erro ? true : undefined,
    'aria-describedby': descritoPor,
    'aria-required': p.obrigatoria || undefined,
    className: cn(CAMPO, comErro(erro)),
  } as const;

  switch (p.tipo) {
    case 'presenca':
      return <Presenca pergunta={p} valor={valor} erro={erro} id={id} onChange={onChange} />;
    case 'escolha':
    case 'varias':
      return <Opcoes pergunta={p} valor={valor} outro={outro} erro={erro} id={id} onChange={onChange} onOutro={onOutro} />;
    case 'lista':
      return <Lista pergunta={p} valor={texto} outro={outro} erro={erro} comuns={comuns} onChange={onChange} onOutro={onOutro} />;
    case 'acompanhantes':
      return <Acompanhantes pergunta={p} valor={valor} comuns={comuns} onChange={onChange} />;
    case 'texto_longo':
      return (
        <textarea {...comuns} value={texto} maxLength={MAX_TEXTO_LONGO} rows={4} onChange={(e) => onChange(e.target.value)}
          className={cn('block w-full rounded-xl border border-input bg-background px-3 py-2.5 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', comErro(erro))} />
      );
    case 'telefone':
      return <ComMascara {...comuns} mascara={mascaraDeTelefone} value={texto} onValor={onChange} type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(86) 99999-9999" />;
    case 'cpf':
      return <ComMascara {...comuns} mascara={mascaraDeCpf} value={texto} onValor={onChange} inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" />;
    case 'email':
      return <Input {...comuns} value={texto} maxLength={MAX_TEXTO_CURTO} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="nome@exemplo.com" onChange={(e) => onChange(e.target.value)} />;
    case 'data':
      return <Input {...comuns} value={texto} type="date" min="1900-01-01" max="2100-12-31" onChange={(e) => onChange(e.target.value)} className={cn(comuns.className, 'max-w-[14rem]')} />;
    case 'numero':
      return <Input {...comuns} value={texto} inputMode={p.minimo !== null && p.minimo >= 0 ? 'decimal' : 'text'} autoComplete="off" maxLength={14}
        onChange={(e) => onChange(comoOCampoGuarda(p, e.target.value))} className={cn(comuns.className, 'max-w-[14rem]')} />;
    case 'nome':
      return <Input {...comuns} value={texto} maxLength={MAX_TEXTO_CURTO} autoComplete="name" autoCapitalize="words" onChange={(e) => onChange(e.target.value)} />;
    default:
      return <Input {...comuns} value={texto} maxLength={MAX_TEXTO_CURTO} onChange={(e) => onChange(e.target.value)} />;
  }
}

/** A máscara recoloca o cursor onde a pessoa estava: corrigir um número no meio do CPF não a joga para o fim. */
function ComMascara({ mascara, value, onValor, ...resto }: {
  mascara: (v: string) => string; value: string; onValor: (v: string) => void;
} & Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange' | 'ref'>) {
  const ref = useRef<HTMLInputElement>(null);
  const digitosAntes = useRef<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    const n = digitosAntes.current;
    digitosAntes.current = null;
    if (!el || n === null || document.activeElement !== el) return;
    let pos = 0;
    for (let vistos = 0; pos < value.length && vistos < n; pos++) if (/\d/.test(value[pos])) vistos++;
    el.setSelectionRange(pos, pos);
  }, [value]);
  function mudou(e: ChangeEvent<HTMLInputElement>) {
    const { value: cru, selectionStart } = e.target;
    // No fim do texto o navegador já acerta sozinho.
    digitosAntes.current = selectionStart !== null && selectionStart < cru.length ? cru.slice(0, selectionStart).replace(/\D/g, '').length : null;
    onValor(mascara(cru));
  }
  return <Input ref={ref} {...resto} value={value} onChange={mudou} />;
}

// ---------------------------------------------------------------------------
// Opções
// ---------------------------------------------------------------------------

/** O controle de verdade fica escondido e cobre a área toda: teclado, leitor de tela e toque funcionam sozinhos. */
function Escolha({ tipo, nome, valor, id, marcada, erro, onChange, className, children }: {
  tipo: 'radio' | 'checkbox'; nome: string; valor: string; id?: string; marcada: boolean; erro?: string; onChange: (marcada: boolean) => void; className?: string; children: ReactNode;
}) {
  return (
    <label className={cn(
      'relative flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border bg-background px-4 py-2.5 text-base transition-colors focus-within:ring-2 focus-within:ring-ring',
      // O toque responde mesmo antes de o JavaScript acordar.
      'has-[:checked]:border-brand-700 has-[:checked]:bg-brand-50 dark:has-[:checked]:border-brand-400 dark:has-[:checked]:bg-brand-900/40',
      marcada ? 'border-brand-700 bg-brand-50 font-medium text-brand-900 dark:border-brand-400 dark:bg-brand-900/40 dark:text-white' : cn('border-input hover:bg-muted/60', comErro(erro)),
      className,
    )}>
      <input id={id} type={tipo} name={nome} value={valor} checked={marcada} aria-invalid={erro ? true : undefined}
        onChange={(e) => onChange(e.target.checked)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      {children}
    </label>
  );
}

function Marca({ tipo, marcada }: { tipo: 'radio' | 'checkbox'; marcada: boolean }) {
  return (
    <span aria-hidden className={cn(
      'flex h-5 w-5 shrink-0 items-center justify-center border-2 transition-colors',
      // O `rounded-md` do sistema são 10 px: num quadro de 20 daria um círculo.
      tipo === 'radio' ? 'rounded-full' : 'rounded-[5px]',
      marcada ? 'border-brand-700 bg-brand-700 text-white dark:border-brand-400 dark:bg-brand-400 dark:text-brand-900' : 'border-muted-foreground/50',
    )}>
      {marcada && <Check className="h-3.5 w-3.5" strokeWidth={3.5} />}
    </span>
  );
}

/** Vai ou não vai: dois botões grandes. É a pergunta por que o formulário existe. */
function Presenca({ pergunta: p, valor, erro, id, onChange }: { pergunta: Pergunta; valor: ValorDaResposta | undefined; erro?: string; id: string; onChange: (v: string) => void }) {
  const marcada = opcoesMarcadas(p, valor)[0];
  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
      {p.opcoes.map((o, i) => {
        const vai = o.id === VAI;
        const Icone = vai ? Check : X;
        const ligada = marcada === o.id;
        return (
          <Escolha key={o.id} tipo="radio" nome={id} valor={o.id} id={i === 0 ? id : undefined} marcada={ligada} erro={erro} onChange={() => onChange(o.id)} className="min-h-16 py-3">
            <span aria-hidden className={cn(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors',
              ligada ? 'bg-brand-700 text-white dark:bg-brand-400 dark:text-brand-900' : 'bg-muted text-muted-foreground',
            )}>
              <Icone className="h-5 w-5" strokeWidth={2.75} />
            </span>
            <span className="min-w-0 break-words leading-snug">{o.texto || 'Opção em branco'}</span>
          </Escolha>
        );
      })}
    </div>
  );
}

function Opcoes({ pergunta: p, valor, outro, erro, id, onChange, onOutro }: Omit<Props, 'imagem'> & { id: string }) {
  const tipo = p.tipo === 'varias' ? 'checkbox' : 'radio';
  const marcadas = opcoesMarcadas(p, valor);
  const opcoes: OpcaoDaPergunta[] = opcoesParaCondicao(p);
  const miudas = !p.outro && opcoes.every((o) => o.texto.length <= OPCAO_MIUDA);
  const cheio = p.tipo === 'varias' && p.maximo !== null && marcadas.length >= p.maximo;

  function tocar(o: string, ligar: boolean) {
    if (p.tipo !== 'varias') return onChange(o);
    if (!ligar) return onChange(marcadas.filter((x) => x !== o));
    // Já no teto: com teto de uma, a nova toma o lugar; com mais, a pessoa tira uma antes.
    if (cheio) return p.maximo === 1 ? onChange([o]) : undefined;
    onChange([...marcadas, o]);
  }

  return (
    <div className="space-y-2.5">
      {p.tipo === 'varias' && p.maximo !== null && (
        <p className="text-sm text-muted-foreground">{p.maximo === 1 ? 'Marque uma.' : `Marque até ${p.maximo}.`}</p>
      )}
      <div className={miudas ? 'flex flex-wrap gap-2.5' : 'grid grid-cols-1 gap-2'}>
        {opcoes.map((o, i) => {
          const ligada = marcadas.includes(o.id);
          return (
            <Escolha key={o.id} tipo={tipo} nome={id} valor={o.id} id={i === 0 ? id : undefined} marcada={ligada} erro={erro}
              onChange={(v) => tocar(o.id, v)} className={cn(miudas && 'min-w-16 justify-center px-3.5', cheio && !ligada && 'opacity-50')}>
              {!miudas || tipo === 'checkbox' ? <Marca tipo={tipo} marcada={ligada} /> : null}
              <span className="min-w-0 break-words leading-snug">{o.texto || 'Opção em branco'}</span>
            </Escolha>
          );
        })}
      </div>
      {marcadas.includes(OUTRO) && <QualOutro valor={outro} erro={erro} onChange={onOutro} />}
      {/* Uma opção não se desmarca tocando de novo; na pergunta opcional, isso prenderia a pessoa à resposta. */}
      {tipo === 'radio' && !p.obrigatoria && marcadas.length > 0 && (
        <button type="button" onClick={() => onChange('')} className="min-h-9 rounded-lg px-1 text-sm font-medium text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Desmarcar
        </button>
      )}
    </div>
  );
}

function QualOutro({ valor, erro, onChange }: { valor: string; erro?: string; onChange: (v: string) => void }) {
  return (
    <Input value={valor} maxLength={MAX_TEXTO_DA_OPCAO} aria-label="Qual?" placeholder="Qual?" className={cn(CAMPO, comErro(erro && !valor.trim() ? erro : undefined))}
      onChange={(e) => onChange(e.target.value)} />
  );
}

function Lista({ pergunta: p, valor, outro, erro, comuns, onChange, onOutro }: {
  pergunta: Pergunta; valor: string; outro: string; erro?: string; onChange: (v: string) => void; onOutro: (v: string) => void;
  comuns: { id: string; className: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string };
}) {
  const opcoes = opcoesParaCondicao(p);
  return (
    <div className="space-y-2.5">
      {opcoes.length > LISTA_CURTA ? (
        <div className="[&_input]:h-12 [&_input]:rounded-xl [&_input]:text-base">
          <Combobox id={comuns.id} value={valor} aria-invalid={!!erro} placeholder="Escreva para procurar…"
            opcoes={opcoes.map((o) => ({ valor: o.id, rotulo: o.texto || 'Opção em branco' }))} onChange={onChange} />
        </div>
      ) : (
        <div className="relative">
          <select {...comuns} value={valor} onChange={(e) => onChange(e.target.value)}
            className={cn('w-full appearance-none border border-input bg-background pl-3 pr-10 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', comuns.className, !valor && 'text-muted-foreground')}>
            <option value="">Escolha…</option>
            {opcoes.map((o) => <option key={o.id} value={o.id} className="text-foreground">{o.texto || 'Opção em branco'}</option>)}
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        </div>
      )}
      {valor === OUTRO && p.outro && <QualOutro valor={outro} erro={erro} onChange={onOutro} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Quem vai junto
// ---------------------------------------------------------------------------

function Acompanhantes({ pergunta: p, valor, comuns, onChange }: {
  pergunta: Pergunta; valor: ValorDaResposta | undefined; onChange: (v: string[]) => void;
  comuns: { id: string; className: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string; 'aria-required'?: boolean };
}) {
  const max = p.maximo ?? 1;
  const nomes = Array.isArray(valor) && valor.length ? valor : [typeof valor === 'string' ? valor : ''];
  const trocar = (i: number, v: string) => onChange(nomes.map((n, j) => (j === i ? v : n)));
  return (
    <div className="space-y-2.5">
      {nomes.map((nome, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input {...comuns} id={i === 0 ? comuns.id : undefined} value={nome} maxLength={MAX_TEXTO_CURTO} autoComplete="off" autoCapitalize="words"
            aria-label={i === 0 ? undefined : `Nome do ${i + 1}º acompanhante`} placeholder={max > 1 ? `${i + 1}º acompanhante` : undefined}
            onChange={(e) => trocar(i, e.target.value)} />
          {nomes.length > 1 && (
            <button type="button" aria-label={`Tirar o ${i + 1}º acompanhante`} onClick={() => onChange(nomes.filter((_, j) => j !== i))}
              className="flex h-12 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      ))}
      {nomes.length < max && (
        <button type="button" onClick={() => onChange([...nomes, ''])}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1 text-sm font-semibold text-brand-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-brand-400">
          <Plus className="h-4 w-4" /> Acrescentar acompanhante
        </button>
      )}
    </div>
  );
}
