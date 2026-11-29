import { MapPin, Phone, Video } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * A forma que o selo mostra: a da triagem (PRESENCIAL/REMOTA, a modalidade do
 * atendimento) ou a da agenda (PRESENCIAL/VIDEO/TELEFONE, `comoVaiSerAtividade`).
 */
export type FormaDoSelo = 'PRESENCIAL' | 'REMOTA' | 'VIDEO' | 'TELEFONE';

const TEXTO: Record<FormaDoSelo, string> = {
  PRESENCIAL: 'Presencial',
  REMOTA: 'Remoto',
  VIDEO: 'Por vídeo',
  TELEFONE: 'Por telefone',
};

/**
 * PRESENCIAL OU A DISTÂNCIA — o mesmo selo na Triagem e na Agenda (28/11/2026).
 *
 * Identidade, não alarme: nenhuma das duas pede ninguém, então nenhuma ganha
 * âmbar nem verde (verde aqui quer dizer "deu certo"). Presencial é contorno
 * neutro com o alfinete; a distância é índigo suave com o ícone de COMO.
 *
 * O TEXTO DIZ O QUE SE SABE. Na agenda a atividade sabe a forma, e o selo diz
 * "Por vídeo" ou "Por telefone" — o advogado decide de relance se vai à sede,
 * abre o link ou espera o telefone tocar. Na triagem, antes de a consulta ser
 * marcada, só se sabe que é a distância: "Remoto" (o atendimento remoto).
 */
export function SeloModalidade({ forma, className }: { forma: FormaDoSelo; className?: string }) {
  const remota = forma !== 'PRESENCIAL';
  const Icone = forma === 'PRESENCIAL' ? MapPin : forma === 'TELEFONE' ? Phone : Video;
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium',
        remota
          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300'
          : 'border border-input bg-background text-foreground/80',
        className,
      )}
      title={remota ? 'A distância' : 'Presencial'}
      data-modalidade={remota ? 'REMOTA' : 'PRESENCIAL'}
    >
      <Icone className="h-3 w-3 shrink-0" aria-hidden="true" />
      {TEXTO[forma]}
    </span>
  );
}
