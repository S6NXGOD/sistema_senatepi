'use client';

import { useEffect, useRef, type ClipboardEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Copy, CornerDownRight, Trash2 } from 'lucide-react';
import { Campo, Contador } from '@/components/colonia/campos-temporada';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ImagemDoFormulario, ImagemEnviada } from '@/lib/formularios';
import {
  MAX_ACOMPANHANTES, MAX_AJUDA, MAX_CONTEUDO, MAX_ROTULO, TIPOS_COM_OPCOES, TIPOS_UNICOS, opcoesParaCondicao, type Pergunta, type TipoDePergunta,
} from '@/lib/formulario-regras';
import { TIPOS, candidatasACondicao, fraseDaCondicao, nomeDaPergunta, tiposParecidos } from '@/lib/formularios-editor';
import { cn } from '@/lib/utils';
import { CaixaDeImagem, imagemDe } from './caixa-de-imagem';
import { CampoDeTextoRico } from './campo-de-texto-rico';
import { Chave } from './chave';
import { ICONE_DO_TIPO } from './icones';
import { OpcoesDaPergunta, OpcoesDaPresenca } from './opcoes-da-pergunta';

const SELETOR = 'h-12 w-full rounded-md border border-input bg-background px-3 text-base shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-10 md:text-sm';

interface Props {
  pergunta: Pergunta;
  indice: number;
  todas: readonly Pergunta[];
  imagem?: ImagemDoFormulario;
  aberta: boolean;
  /** O que falta nela para o link abrir — só depois de a pessoa tentar. */
  pendencia?: string;
  onAbrir: () => void;
  onMudar: (parte: Partial<Pergunta>) => void;
  onTipo: (tipo: TipoDePergunta) => void;
  onMover: (passo: -1 | 1) => void;
  /** Ausente quando só cabe uma (presença, acompanhantes). */
  onDuplicar?: () => void;
  onTirar: () => void;
  onImagem: (i: ImagemEnviada | null) => void;
  onEnviando: (enviando: boolean) => void;
}

/** Uma pergunta na lista do editor: fechada, uma linha que se lê de relance; aberta, tudo o que dá para mudar nela. */
export function CartaoDaPergunta(props: Props) {
  const { pergunta: p, indice, todas, aberta, pendencia, onAbrir, onMover } = props;
  const Icone = ICONE_DO_TIPO[p.tipo];
  const nome = nomeDaPergunta(p);
  const semTexto = !p.rotulo.trim() && p.tipo !== 'conteudo';
  const condicao = fraseDaCondicao(p, todas);
  const detalhes = [
    TIPOS[p.tipo].nome,
    p.tipo === 'conteudo' ? '' : p.obrigatoria ? 'obrigatória' : 'opcional',
    p.unica ? 'sem repetir' : '',
  ].filter(Boolean).join(' · ');
  const seta = 'flex h-9 w-10 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-25';

  return (
    <li id={`pergunta-${p.id}`} className={cn('scroll-mt-4 rounded-xl border bg-card', aberta && 'border-brand-600 shadow-sm dark:border-brand-600', pendencia && 'border-red-500 dark:border-red-400')}>
      <div className="flex items-center gap-1 p-1.5">
        <button type="button" aria-expanded={aberta} onClick={onAbrir}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-1.5 py-1.5 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-800 dark:bg-brand-900/30 dark:text-brand-400"><Icone className="h-4 w-4" /></span>
          <span className="min-w-0 flex-1">
            <span className={cn('line-clamp-2 break-words text-sm font-medium', semTexto && 'italic text-muted-foreground')}>{indice + 1}. {nome}</span>
            <span className="block break-words text-xs text-muted-foreground">{detalhes}</span>
            {condicao && !aberta && (
              <span className="mt-0.5 flex items-start gap-1 text-xs text-muted-foreground"><CornerDownRight className="mt-0.5 h-3 w-3 shrink-0" /><span className="min-w-0 break-words">{condicao}</span></span>
            )}
          </span>
          <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', aberta && 'rotate-180')} />
        </button>
        <div className="flex shrink-0 flex-col sm:flex-row">
          <button type="button" className={seta} aria-label={`Subir “${nome}”`} title="Subir" disabled={indice === 0} onClick={() => onMover(-1)}><ArrowUp className="h-4 w-4" /></button>
          <button type="button" className={seta} aria-label={`Descer “${nome}”`} title="Descer" disabled={indice === todas.length - 1} onClick={() => onMover(1)}><ArrowDown className="h-4 w-4" /></button>
        </div>
      </div>
      {pendencia && <p className="px-4 pb-2.5 text-xs font-medium text-red-600 dark:text-red-400">{pendencia}</p>}
      {aberta && <Miolo {...props} />}
    </li>
  );
}

function Miolo({ pergunta: p, todas, imagem, onMudar, onTipo, onDuplicar, onTirar, onImagem, onEnviando }: Props) {
  const bloco = p.tipo === 'conteudo';
  const titulo = useRef<HTMLInputElement>(null);
  // Abriu para escrever: o cursor já está no lugar (no celular isso ergueria o teclado sobre a pergunta).
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) titulo.current?.focus({ preventScroll: true });
  }, []);

  /** Colou uma imagem com o bloco aberto: é a imagem dele, e não a arte. */
  function aoColar(e: ClipboardEvent) {
    if (bloco && imagemDe(e.clipboardData)) e.stopPropagation();
  }

  return (
    <div className="space-y-4 border-t p-3 sm:p-4" onPaste={aoColar}>
      {bloco ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[200px_minmax(0,1fr)]">
          <CaixaDeImagem imagem={imagem} nome="a imagem" chamada="Pôr uma imagem" dica="A tabela de medidas, o mapa, o cardápio." proporcaoVazia="aspect-square"
            onEnviada={(i) => onImagem(i)} onTirar={() => onImagem(null)} onEnviando={onEnviando} />
          <div className="min-w-0 space-y-3">
            <Campo rotulo="Título (opcional)">
              <Input ref={titulo} value={p.rotulo} maxLength={MAX_ROTULO} placeholder="Tabela de medidas" onChange={(e) => onMudar({ rotulo: e.target.value })} />
            </Campo>
            <CampoDeTextoRico rotulo="Texto (opcional)" valor={p.ajuda ?? ''} maximo={MAX_CONTEUDO} linhas={3} onChange={(ajuda) => onMudar({ ajuda })} />
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_190px]">
            <Campo rotulo="Pergunta">
              <Input ref={titulo} value={p.rotulo} maxLength={MAX_ROTULO} placeholder="Escreva a pergunta" onChange={(e) => onMudar({ rotulo: e.target.value })} />
            </Campo>
            <TipoDaResposta pergunta={p} onTipo={onTipo} />
          </div>
          <Campo rotulo="Explicação (opcional)">
            <Input value={p.ajuda ?? ''} maxLength={MAX_AJUDA} placeholder="Aparece embaixo da pergunta" onChange={(e) => onMudar({ ajuda: e.target.value })} />
          </Campo>
          {p.tipo === 'presenca' && <OpcoesDaPresenca pergunta={p} onMudar={onMudar} />}
          {TIPOS_COM_OPCOES.includes(p.tipo) && <OpcoesDaPergunta pergunta={p} onMudar={onMudar} />}
          <Limites pergunta={p} onMudar={onMudar} />
        </>
      )}
      <Condicao pergunta={p} todas={todas} onMudar={onMudar} />
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-3">
        <div className="flex min-w-0 flex-wrap gap-x-5 gap-y-1">
          {p.tipo === 'presenca'
            ? <p className="text-xs text-muted-foreground">Sempre obrigatória: é ela que diz quem vai.</p>
            : !bloco && <Chave ligada={p.obrigatoria} onChange={(obrigatoria) => onMudar({ obrigatoria })}>Obrigatória</Chave>}
          {TIPOS_UNICOS.includes(p.tipo) && (
            <Chave ligada={p.unica} onChange={(unica) => onMudar({ unica })}>Não aceitar {TIPOS[p.tipo].nome === 'CPF' ? 'CPF' : TIPOS[p.tipo].nome.toLowerCase()} repetido</Chave>
          )}
        </div>
        <div className="ml-auto flex gap-1">
          {onDuplicar && <Button type="button" variant="ghost" size="sm" onClick={onDuplicar}><Copy className="h-4 w-4" /> Duplicar</Button>}
          <Button type="button" variant="ghost" size="sm" onClick={onTirar}><Trash2 className="h-4 w-4" /> Tirar</Button>
        </div>
      </div>
    </div>
  );
}

function TipoDaResposta({ pergunta: p, onTipo }: { pergunta: Pergunta; onTipo: (t: TipoDePergunta) => void }) {
  const parecidos = tiposParecidos(p.tipo);
  return (
    <Campo rotulo="Tipo de resposta">
      {parecidos.length > 1 ? (
        <select value={p.tipo} onChange={(e) => onTipo(e.target.value as TipoDePergunta)} className={SELETOR}>
          {parecidos.map((t) => <option key={t} value={t}>{TIPOS[t].nome}</option>)}
        </select>
      ) : (
        <span className={cn(SELETOR, 'flex items-center bg-muted/50 text-muted-foreground')}>{TIPOS[p.tipo].nome}</span>
      )}
    </Campo>
  );
}

/** Quantos acompanhantes, quantas opções, de quanto a quanto. */
function Limites({ pergunta: p, onMudar }: { pergunta: Pergunta; onMudar: (parte: Partial<Pergunta>) => void }) {
  if (p.tipo === 'acompanhantes')
    return (
      <Campo grupo rotulo="Quantos cada pessoa pode levar" dica="Cada nome preenchido conta como mais uma pessoa." className="max-w-[16rem]">
        <Contador rotulo="acompanhantes" valor={p.maximo ?? 1} min={1} max={MAX_ACOMPANHANTES} onChange={(maximo) => onMudar({ maximo })} />
      </Campo>
    );
  const numero = (rotulo: string, chave: 'minimo' | 'maximo', placeholder: string, dica?: string) => (
    <Campo rotulo={rotulo} dica={dica} className="max-w-[16rem]">
      <Input value={p[chave] ?? ''} inputMode="numeric" placeholder={placeholder}
        onChange={(e) => {
          const v = e.target.value.replace(p.tipo === 'numero' ? /[^\d-]/g : /\D/g, '');
          onMudar({ [chave]: /^-?\d+$/.test(v) ? Number(v) : null });
        }} />
    </Campo>
  );
  if (p.tipo === 'varias') return numero('Dá para marcar até', 'maximo', 'Sem limite');
  if (p.tipo === 'numero')
    return <div className="grid grid-cols-2 gap-3 sm:max-w-sm">{numero('Menor aceito', 'minimo', 'Qualquer')}{numero('Maior aceito', 'maximo', 'Qualquer')}</div>;
  return null;
}

/** "O nome do acompanhante só para quem vai": a pergunta aparece conforme uma resposta de antes. */
function Condicao({ pergunta: p, todas, onMudar }: { pergunta: Pergunta; todas: readonly Pergunta[]; onMudar: (parte: Partial<Pergunta>) => void }) {
  const candidatas = candidatasACondicao(todas, p.id);
  if (!candidatas.length) return null;
  const de = candidatas.find((c) => c.id === p.mostrarSe?.perguntaId);
  const marcadas = p.mostrarSe?.opcoes ?? [];
  let opcoes: ReactNode = null;
  if (de) {
    opcoes = (
      <div role="group" aria-label={`Aparece quando a resposta de “${nomeDaPergunta(de)}” for`} className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto p-0.5">
        {opcoesParaCondicao(de).filter((o) => o.texto.trim()).map((o) => {
          const ligada = marcadas.includes(o.id);
          return (
            <button key={o.id} type="button" aria-pressed={ligada}
              onClick={() => onMudar({ mostrarSe: { perguntaId: de.id, opcoes: ligada ? marcadas.filter((x) => x !== o.id) : [...marcadas, o.id] } })}
              className={cn('min-h-9 max-w-full break-words rounded-full border px-3 py-1 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                ligada ? 'border-brand-700 bg-brand-800 text-white' : 'border-input text-muted-foreground hover:bg-muted hover:text-foreground')}>
              {o.texto}
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <Campo rotulo="Quando aparece">
        <select className={SELETOR} value={de?.id ?? ''}
          onChange={(e) => {
            const alvo = candidatas.find((c) => c.id === e.target.value);
            const primeira = alvo && opcoesParaCondicao(alvo).find((o) => o.texto.trim());
            onMudar({ mostrarSe: alvo && primeira ? { perguntaId: alvo.id, opcoes: [primeira.id] } : null });
          }}>
          <option value="">Sempre</option>
          {candidatas.map((c) => <option key={c.id} value={c.id}>Conforme a resposta de “{nomeDaPergunta(c)}”</option>)}
        </select>
      </Campo>
      {opcoes}
    </div>
  );
}
