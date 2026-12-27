import { Card } from '@/components/ui/card';
import type { Pergunta } from '@/lib/formulario-regras';
import { fraseDaCondicao, nomeDaPergunta } from '@/lib/formularios-editor';
import { ICONE_DO_TIPO } from './icones';

/** O que o formulário pergunta, para quem abre a tela antes da primeira resposta. */
export function PerguntasEmLista({ perguntas }: { perguntas: Pergunta[] }) {
  if (!perguntas.length) return null;
  return (
    <Card className="p-4 sm:p-5">
      <h3 className="text-sm font-semibold">O que ele pergunta</h3>
      <ol className="mt-3 space-y-2.5">
        {perguntas.map((p) => {
          const Icone = ICONE_DO_TIPO[p.tipo];
          const condicao = fraseDaCondicao(p, perguntas);
          return (
            <li key={p.id} className="flex items-start gap-2.5 text-sm">
              <Icone className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 break-words">
                {nomeDaPergunta(p)}{p.obrigatoria && <span className="text-muted-foreground"> · obrigatória</span>}
                {condicao && <span className="block text-xs text-muted-foreground">{condicao}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
