'use client';

import { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { MAX_PERGUNTAS, TIPOS_DE_PERGUNTA, type Pergunta, type TipoDePergunta } from '@/lib/formulario-regras';
import {
  GRUPOS, TIPOS, acrescentar, devolver, duplicarPergunta, mover, nomeDaPergunta, podeAcrescentar, tirar, trocarTipo, type EstadoDoEditor,
} from '@/lib/formularios-editor';
import { CartaoDaPergunta } from './cartao-da-pergunta';
import { ICONE_DO_TIPO } from './icones';

/** As perguntas, na ordem em que aparecem na página. Uma aberta por vez. */
export function EditorDePerguntas({ estado, setEstado, aberta, setAberta, pendencias, onEnviando }: {
  estado: EstadoDoEditor;
  setEstado: (mudar: (atual: EstadoDoEditor) => EstadoDoEditor) => void;
  aberta: string | null;
  setAberta: (id: string | null) => void;
  pendencias: ReadonlyMap<string, string>;
  onEnviando: (enviando: boolean) => void;
}) {
  const { perguntas, imagens } = estado;
  const irAte = useRef<string | null>(null);
  const mudarPerguntas = (f: (atual: Pergunta[]) => Pergunta[]) => setEstado((e) => ({ ...e, perguntas: f(e.perguntas) }));
  const mudarUma = (id: string, f: (p: Pergunta) => Pergunta) => mudarPerguntas((ps) => ps.map((p) => (p.id === id ? f(p) : p)));

  // Fechar a de cima encurta a página: sem isto, a que a pessoa acabou de abrir fugiria da tela.
  useEffect(() => {
    if (!irAte.current) return;
    const alvo = document.getElementById(`pergunta-${irAte.current}`);
    irAte.current = null;
    alvo?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [aberta, perguntas]);

  function abrir(id: string) {
    irAte.current = id;
    setAberta(aberta === id ? null : id);
  }
  function porNova(tipo: TipoDePergunta) {
    const novas = acrescentar(perguntas, tipo);
    const nova = novas[novas.length - 1];
    irAte.current = nova.id;
    mudarPerguntas((ps) => [...ps, nova]);
    setAberta(nova.id);
  }
  function mudarDeLugar(id: string, passo: -1 | 1) {
    const r = mover(perguntas, id, passo);
    if ('motivo' in r) return void toast.info(r.motivo);
    irAte.current = id;
    mudarPerguntas(() => r.perguntas);
  }
  function duplicar(id: string) {
    const novas = duplicarPergunta(perguntas, id);
    const copia = novas[novas.findIndex((p) => p.id === id) + 1];
    irAte.current = copia.id;
    mudarPerguntas(() => novas);
    setAberta(copia.id);
  }
  function tirarUma(p: Pergunta) {
    const antes = perguntas;
    const r = tirar(perguntas, p.id);
    mudarPerguntas(() => r.perguntas);
    if (aberta === p.id) setAberta(null);
    const soltas = r.soltas.map((s) => `“${nomeDaPergunta(s)}”`).join(' e ');
    toast(`“${nomeDaPergunta(p)}” saiu do formulário.`, {
      description: r.soltas.length ? `${soltas} dependia${r.soltas.length > 1 ? 'm' : ''} dela e agora aparece${r.soltas.length > 1 ? 'm' : ''} sempre.` : undefined,
      action: { label: 'Desfazer', onClick: () => mudarPerguntas((agora) => devolver(agora, antes, p.id)) },
    });
  }

  return (
    <div className="space-y-3">
      {perguntas.length > 0 && (
        <ol className="space-y-2">
          {perguntas.map((p, i) => (
            <CartaoDaPergunta
              key={p.id}
              pergunta={p}
              indice={i}
              todas={perguntas}
              imagem={imagens[p.id]}
              aberta={aberta === p.id}
              pendencia={pendencias.get(p.id)}
              onAbrir={() => abrir(p.id)}
              onMudar={(parte) => mudarUma(p.id, (x) => ({ ...x, ...parte }))}
              onTipo={(tipo) => mudarUma(p.id, (x) => trocarTipo(x, tipo))}
              onMover={(passo) => mudarDeLugar(p.id, passo)}
              onDuplicar={podeAcrescentar(perguntas, p.tipo) && perguntas.length < MAX_PERGUNTAS ? () => duplicar(p.id) : undefined}
              onTirar={() => tirarUma(p)}
              onImagem={(img) => setEstado((e) => {
                const { [p.id]: _antiga, ...outras } = e.imagens;
                return {
                  ...e,
                  imagens: img ? { ...outras, [p.id]: { url: img.url, largura: img.largura, altura: img.altura } } : outras,
                  perguntas: e.perguntas.map((x) => (x.id === p.id ? { ...x, imagemKey: img?.key ?? null } : x)),
                };
              })}
              onEnviando={onEnviando}
            />
          ))}
        </ol>
      )}
      {perguntas.length < MAX_PERGUNTAS
        ? <MenuDeTipos vazio={perguntas.length === 0} podePor={(t) => podeAcrescentar(perguntas, t)} onEscolher={porNova} />
        : <p className="text-xs text-muted-foreground">Chegou a {MAX_PERGUNTAS} perguntas, o máximo. Formulário comprido, pouca gente termina.</p>}
    </div>
  );
}

/** "Que tipo de resposta?" — por grupo, com o exemplo de quando usar. */
function MenuDeTipos({ vazio, podePor, onEscolher }: { vazio: boolean; podePor: (t: TipoDePergunta) => boolean; onEscolher: (t: TipoDePergunta) => void }) {
  const [aberto, setAberto] = useState(vazio);
  if (!aberto)
    return (
      <button type="button" onClick={() => setAberto(true)}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed text-sm font-semibold text-brand-800 transition-colors hover:border-brand-600 hover:bg-brand-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-brand-400 dark:hover:bg-brand-900/20">
        <Plus className="h-4 w-4" /> Acrescentar pergunta
      </button>
    );
  return (
    <div className="space-y-4 rounded-xl border-2 border-dashed p-3 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">Que tipo de resposta?</p>
        {!vazio && <Button type="button" variant="ghost" size="icon" className="-my-1 h-9 w-9" aria-label="Fechar a lista de tipos" onClick={() => setAberto(false)}><X className="h-4 w-4" /></Button>}
      </div>
      {GRUPOS.map((g) => {
        const tipos = TIPOS_DE_PERGUNTA.filter((t) => TIPOS[t].grupo === g);
        return (
          <div key={g} role="group" aria-label={g} className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">{g}</p>
            <div className="grid grid-cols-1 gap-1.5 min-[480px]:grid-cols-2 lg:grid-cols-3">
              {tipos.map((t) => {
                const Icone = ICONE_DO_TIPO[t];
                const cabe = podePor(t);
                return (
                  <button key={t} type="button" disabled={!cabe} onClick={() => { setAberto(false); onEscolher(t); }}
                    className="flex min-w-0 items-start gap-2.5 rounded-lg border bg-card p-2.5 text-left transition-colors hover:border-brand-600 hover:bg-brand-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 dark:hover:bg-brand-900/20">
                    <Icone className="mt-0.5 h-4 w-4 shrink-0 text-brand-800 dark:text-brand-400" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium leading-snug">{TIPOS[t].nome}</span>
                      <span className="block text-xs leading-snug text-muted-foreground">{cabe ? TIPOS[t].dica : 'Já está no formulário.'}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
