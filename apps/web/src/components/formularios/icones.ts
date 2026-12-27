import {
  AlignLeft, CalendarDays, CircleDot, Hash, IdCard, Image, ListChecks, ListFilter, Mail, Phone, TextCursorInput, User, UserCheck, Users,
  type LucideIcon,
} from 'lucide-react';
import type { TipoDePergunta } from '@/lib/formulario-regras';

/** O desenho de cada tipo de pergunta: é por ele que a lista do editor se lê de relance. */
export const ICONE_DO_TIPO: Record<TipoDePergunta, LucideIcon> = {
  presenca: UserCheck,
  acompanhantes: Users,
  nome: User,
  texto: TextCursorInput,
  texto_longo: AlignLeft,
  escolha: CircleDot,
  varias: ListChecks,
  lista: ListFilter,
  telefone: Phone,
  email: Mail,
  cpf: IdCard,
  data: CalendarDays,
  numero: Hash,
  conteudo: Image,
};
