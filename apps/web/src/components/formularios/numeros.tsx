import { Card } from '@/components/ui/card';
import type { FormularioDaEquipe } from '@/lib/formularios';
import { haQuanto } from '@/lib/formularios-quando';
import type { contaDe } from '@/lib/formularios-respostas';
import { contar } from '@/lib/plural';

/** Quantas pessoas, quantas respostas, quantas vagas. */
export function Numeros({ f, conta }: { f: Pick<FormularioDaEquipe, 'perguntas' | 'limite'>; conta: ReturnType<typeof contaDe> }) {
  const tem = (tipo: string) => f.perguntas.some((p) => p.tipo === tipo);
  const presenca = tem('presenca');
  const acompanhantes = tem('acompanhantes');
  const vieram = conta.respostas - conta.naoVao;
  const junto = conta.pessoas - vieram;
  const ultima = conta.ultimaEm ? `Última ${haQuanto(conta.ultimaEm)}` : undefined;
  return (
    <dl className="grid grid-cols-2 gap-3 sm:auto-cols-[minmax(0,20rem)] sm:grid-flow-col sm:grid-cols-none">
      {(presenca || acompanhantes) && (
        <Numero rotulo={presenca ? 'Pessoas que vão' : 'Pessoas'} valor={conta.pessoas} forte
          detalhe={junto > 0 ? `${contar(vieram, presenca ? 'confirmação' : 'resposta', presenca ? 'confirmações' : 'respostas')} + ${contar(junto, 'acompanhante', 'acompanhantes')}` : acompanhantes && conta.pessoas > 0 ? 'Ninguém leva acompanhante' : undefined} />
      )}
      {presenca && <Numero rotulo="Não vão" valor={conta.naoVao} />}
      <Numero rotulo="Respostas" valor={conta.respostas} detalhe={ultima} forte={!presenca} />
      {f.limite !== null && <Numero rotulo="Vagas que restam" valor={Math.max(0, f.limite - conta.pessoas)} detalhe={`de ${f.limite}`} />}
    </dl>
  );
}

function Numero({ rotulo, valor, detalhe, forte = false }: { rotulo: string; valor: number; detalhe?: string; forte?: boolean }) {
  return (
    <Card className="flex min-w-0 flex-col p-4">
      <dt className="text-xs font-medium text-muted-foreground">{rotulo}</dt>
      <dd className="mt-1 min-w-0">
        <span className={`block text-3xl font-bold leading-none ${forte ? 'text-brand-800 dark:text-brand-400' : ''}`}>{valor.toLocaleString('pt-BR')}</span>
        {detalhe && <span className="mt-1.5 block break-words text-xs text-muted-foreground">{detalhe}</span>}
      </dd>
    </Card>
  );
}
