import { Badge } from '@/components/ui/badge';
import type { SituacaoDoFormulario } from '@/lib/formulario-regras';
import { SITUACAO } from '@/lib/formularios';

export function EtiquetaDaSituacao({ situacao, className }: { situacao: SituacaoDoFormulario; className?: string }) {
  return <Badge className={`${SITUACAO[situacao].classe} shrink-0 whitespace-nowrap ${className ?? ''}`}>{SITUACAO[situacao].rotulo}</Badge>;
}
