'use client';

import { useCallback, useMemo, useState } from 'react';
import { FileSpreadsheet, Loader2, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { FormularioDaEquipe, RespostaDaEquipe } from '@/lib/formularios';
import { listaParaImprimir, repeticoes } from '@/lib/formularios-respostas';
import { baixarArquivo } from '@/lib/pdf';
import { ListaDeRespostas } from './lista-de-respostas';
import { RespostaInteira } from './resposta-inteira';
import { ResumoDasRespostas } from './resumo-das-respostas';

/** O que chegou: uma a uma, somado por pergunta, em planilha e na lista da porta. */
export function PainelDasRespostas({ f, respostas, pode }: { f: FormularioDaEquipe; respostas: RespostaDaEquipe[]; pode: boolean }) {
  const [aberta, setAberta] = useState<{ id: string; naOrdem: string[] } | null>(null);
  const [baixando, setBaixando] = useState<'planilha' | 'lista' | null>(null);
  const avisos = useMemo(() => repeticoes(respostas), [respostas]);
  const temPresenca = f.perguntas.some((p) => p.tipo === 'presenca') || respostas.some((r) => r.vai !== null);
  const valem = respostas.some((r) => !r.descarte);

  const resposta = (aberta && respostas.find((r) => r.id === aberta.id)) || null;
  const lugar = aberta ? aberta.naOrdem.indexOf(aberta.id) : -1;
  const fechar = useCallback(() => setAberta(null), []);

  async function baixar(qual: 'planilha' | 'lista') {
    setBaixando(qual);
    try {
      if (qual === 'planilha') await baixarArquivo(`/formularios/${f.id}/respostas.csv`, `respostas-${f.slug}.csv`);
      else {
        const { baixarListaPdf } = await import('@/lib/formularios-lista-pdf');
        await baixarListaPdf(f, listaParaImprimir(f.perguntas, respostas));
      }
    } catch {
      toast.error('Não foi possível montar a lista. Tente de novo.');
    } finally {
      setBaixando(null);
    }
  }

  return (
    <>
      <Tabs defaultValue="respostas" className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <TabsList>
            <TabsTrigger value="respostas">Uma a uma</TabsTrigger>
            <TabsTrigger value="resumo">Resumo</TabsTrigger>
          </TabsList>
          <div className="grid grid-cols-2 gap-2 md:flex">
            <Button type="button" variant="outline" className="px-2 sm:px-4" disabled={!valem || !!baixando} onClick={() => void baixar('planilha')} title="Todas as respostas que valem, para abrir no Excel">
              {baixando === 'planilha' ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <FileSpreadsheet className="h-4 w-4 shrink-0" />} Planilha
            </Button>
            <Button type="button" variant="outline" className="px-2 sm:px-4" disabled={!valem || !!baixando} onClick={() => void baixar('lista')} title={temPresenca ? 'Quem vai, em ordem alfabética, com espaço para marcar quem chegou' : 'Em ordem alfabética, com espaço para marcar'}>
              {baixando === 'lista' ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <Printer className="h-4 w-4 shrink-0" />} {temPresenca ? 'Lista de presença' : 'Lista para imprimir'}
            </Button>
          </div>
        </div>
        <TabsContent value="respostas">
          <ListaDeRespostas respostas={respostas} avisos={avisos} temPresenca={temPresenca} onAbrir={(id, naOrdem) => setAberta({ id, naOrdem })} />
        </TabsContent>
        <TabsContent value="resumo">
          <ResumoDasRespostas perguntas={f.perguntas} respostas={respostas} onAbrir={(id) => setAberta({ id, naOrdem: [id] })} />
        </TabsContent>
      </Tabs>
      <RespostaInteira
        formularioId={f.id}
        resposta={resposta}
        aviso={resposta ? (avisos.get(resposta.id) ?? null) : null}
        posicao={aberta && lugar >= 0 ? { esta: lugar + 1, total: aberta.naOrdem.length } : null}
        irPara={(passo) => setAberta((a) => (a ? { ...a, id: a.naOrdem[a.naOrdem.indexOf(a.id) + passo] ?? a.id } : a))}
        pode={pode}
        onFechar={fechar}
      />
    </>
  );
}
