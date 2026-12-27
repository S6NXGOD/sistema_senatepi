'use client';

import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { ListPlus, Plus, Rows3, X } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { UFS, municipiosDaUF } from '@/lib/endereco';
import { MAX_OPCOES, MAX_TEXTO_DA_OPCAO, NAO_VAI, VAI, type Pergunta } from '@/lib/formulario-regras';
import { LISTAS_PRONTAS, novaOpcao, opcoesComTextos, opcoesDoTexto } from '@/lib/formularios-editor';
import { contar } from '@/lib/plural';
import { cn } from '@/lib/utils';
import { Campo } from '@/components/colonia/campos-temporada';
import { Chave } from './chave';

type Mudar = (parte: Partial<Pergunta>) => void;

/** Acima disto, um campo por opção vira uma tela de campos: melhor um texto, uma por linha. */
const MUITAS = 25;
const LINK = 'inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-brand-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-brand-400';

/** As duas respostas da presença: o texto muda, o sentido não. */
export function OpcoesDaPresenca({ pergunta: p, onMudar }: { pergunta: Pergunta; onMudar: Mudar }) {
  const trocar = (id: string, texto: string) => onMudar({ opcoes: p.opcoes.map((o) => (o.id === id ? { ...o, texto } : o)) });
  const campo = (id: string, rotulo: string) => (
    <Campo rotulo={rotulo}>
      <Input value={p.opcoes.find((o) => o.id === id)?.texto ?? ''} maxLength={MAX_TEXTO_DA_OPCAO} onChange={(e) => trocar(id, e.target.value)} />
    </Campo>
  );
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {campo(VAI, 'O botão de quem vai')}
      {campo(NAO_VAI, 'O botão de quem não vai')}
    </div>
  );
}

/**
 * As opções de uma pergunta. Enter abre a próxima, uma lista colada se divide
 * sozinha, e a lista comprida (as cidades, os hospitais) vira um texto só.
 */
export function OpcoesDaPergunta({ pergunta: p, onMudar }: { pergunta: Pergunta; onMudar: Mudar }) {
  const [emTexto, setEmTexto] = useState(p.opcoes.length > MUITAS);
  const campos = useRef(new Map<string, HTMLInputElement>());
  const focar = useRef<string | null>(null);
  const vazia = !p.opcoes.some((o) => o.texto.trim());
  const cheia = p.opcoes.length >= MAX_OPCOES;

  useEffect(() => {
    if (!focar.current) return;
    campos.current.get(focar.current)?.focus();
    focar.current = null;
  }, [p.opcoes]);

  function preencher(textos: readonly string[]) {
    onMudar({ opcoes: opcoesComTextos(p.opcoes, textos) });
    setEmTexto(textos.length > MUITAS);
  }
  function inserirDepois(i: number) {
    if (cheia) return;
    const nova = novaOpcao();
    focar.current = nova.id;
    onMudar({ opcoes: [...p.opcoes.slice(0, i + 1), nova, ...p.opcoes.slice(i + 1)] });
  }
  function tirar(i: number, focarEm?: number) {
    focar.current = focarEm === undefined ? null : (p.opcoes[focarEm]?.id ?? null);
    onMudar({ opcoes: p.opcoes.filter((_, j) => j !== i) });
  }
  function aoTeclar(e: KeyboardEvent, i: number) {
    if (e.key === 'Enter') {
      e.preventDefault();
      const seguinte = p.opcoes[i + 1];
      if (seguinte && !seguinte.texto) campos.current.get(seguinte.id)?.focus();
      else inserirDepois(i);
    } else if (e.key === 'Backspace' && !p.opcoes[i].texto && p.opcoes.length > 1) {
      e.preventDefault();
      tirar(i, i > 0 ? i - 1 : 1);
    }
  }
  /** Colou várias linhas num campo só: cada uma vira uma opção, a partir dali. */
  function aoColar(e: ClipboardEvent, i: number) {
    const texto = e.clipboardData.getData('text');
    if (!/\r?\n/.test(texto.trim())) return;
    e.preventDefault();
    const coladas = opcoesDoTexto(texto).map(novaOpcao);
    const resto = p.opcoes.slice(i + 1).filter((o) => o.texto.trim());
    const antes = p.opcoes[i].texto.trim() ? p.opcoes.slice(0, i + 1) : p.opcoes.slice(0, i);
    const todas = [...antes, ...coladas, ...resto].slice(0, MAX_OPCOES);
    onMudar({ opcoes: todas });
    setEmTexto(todas.length > MUITAS);
  }

  return (
    <div role="group" aria-label="Opções" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <p className="text-xs font-medium text-muted-foreground">{vazia ? 'Opções' : contar(p.opcoes.filter((o) => o.texto.trim()).length, 'opção', 'opções')}</p>
        <button type="button" className={LINK} onClick={() => setEmTexto((v) => !v)}>
          {emTexto ? <><Rows3 className="h-3.5 w-3.5" /> Uma em cada campo</> : <><ListPlus className="h-3.5 w-3.5" /> Colar uma lista</>}
        </button>
      </div>

      {emTexto ? (
        <TextoDasOpcoes pergunta={p} onMudar={onMudar} />
      ) : (
        <>
          <ul className="space-y-1.5">
            {p.opcoes.map((o, i) => (
              <li key={o.id} className="flex items-center gap-1">
                <Input
                  ref={(el) => { if (el) campos.current.set(o.id, el); else campos.current.delete(o.id); }}
                  value={o.texto} maxLength={MAX_TEXTO_DA_OPCAO} aria-label={`Opção ${i + 1}`} placeholder={`Opção ${i + 1}`} className="h-11 md:h-9"
                  onChange={(e) => onMudar({ opcoes: p.opcoes.map((x) => (x.id === o.id ? { ...x, texto: e.target.value } : x)) })}
                  onKeyDown={(e) => aoTeclar(e, i)} onPaste={(e) => aoColar(e, i)}
                />
                <button type="button" aria-label={`Tirar a opção ${o.texto || i + 1}`} title="Tirar" onClick={() => tirar(i)}
                  className="flex h-11 w-10 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-9">
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
          {!cheia && (
            <button type="button" className={LINK} onClick={() => inserirDepois(p.opcoes.length - 1)}><Plus className="h-3.5 w-3.5" /> Acrescentar opção</button>
          )}
        </>
      )}

      {vazia && <ListasProntas onEscolher={preencher} />}
      <Chave ligada={p.outro} onChange={(outro) => onMudar({ outro })}>Aceitar “Outro”, com espaço para escrever</Chave>
    </div>
  );
}

function TextoDasOpcoes({ pergunta: p, onMudar }: { pergunta: Pergunta; onMudar: Mudar }) {
  const [texto, setTexto] = useState(() => p.opcoes.map((o) => o.texto).filter(Boolean).join('\n'));
  // Mudou por fora (a lista pronta): o que está escrito acompanha. O que a própria pessoa digita não volta reescrito.
  const enviada = useRef(p.opcoes);
  useEffect(() => {
    if (enviada.current === p.opcoes) return;
    enviada.current = p.opcoes;
    setTexto(p.opcoes.map((o) => o.texto).filter(Boolean).join('\n'));
  }, [p.opcoes]);

  function escrever(novo: string) {
    setTexto(novo);
    enviada.current = opcoesComTextos(p.opcoes, opcoesDoTexto(novo));
    onMudar({ opcoes: enviada.current });
  }
  return (
    <div className="space-y-1">
      <textarea
        aria-label="As opções, uma por linha" value={texto} rows={8} autoFocus onChange={(e) => escrever(e.target.value)}
        placeholder={'Cole aqui, uma por linha:\nHGV\nHUT\nMaternidade Dona Evangelina Rosa'}
        className="block max-h-72 w-full rounded-md border border-input bg-background px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
      />
      <p className="text-[11px] leading-snug text-muted-foreground">Uma por linha, até {MAX_OPCOES}. Linha repetida ou em branco não entra.</p>
    </div>
  );
}

function ListasProntas({ onEscolher }: { onEscolher: (textos: readonly string[]) => void }) {
  const [buscando, setBuscando] = useState(false);
  async function municipios(uf: string) {
    if (!uf) return;
    setBuscando(true);
    const nomes = await municipiosDaUF(uf);
    setBuscando(false);
    if (!nomes.length) return void toast.error('Não foi possível buscar os municípios agora. Tente de novo em instantes.');
    if (nomes.length > MAX_OPCOES) return void toast.error(`São ${nomes.length} municípios, e cabem ${MAX_OPCOES} opções. Use uma pergunta de resposta curta.`);
    onEscolher(nomes);
  }
  const ficha = 'inline-flex min-h-8 items-center gap-1 rounded-full border border-dashed px-3 text-xs text-muted-foreground transition-colors hover:border-solid hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] text-muted-foreground">Prontas:</span>
      {LISTAS_PRONTAS.map((l) => <button key={l.nome} type="button" className={ficha} onClick={() => onEscolher(l.textos)}>{l.nome}</button>)}
      <select value="" disabled={buscando} aria-label="Preencher com os municípios de um estado" onChange={(e) => void municipios(e.target.value)} className={cn(ficha, 'cursor-pointer bg-card')}>
        <option value="">{buscando ? 'Buscando os municípios…' : 'Municípios de…'}</option>
        {UFS.map((u) => <option key={u.sigla} value={u.sigla}>{u.nome}</option>)}
      </select>
    </div>
  );
}
