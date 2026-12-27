import { GateDeModulo } from '@/components/gate-de-modulo';

/** O link público mora fora do painel: sem isto a página existiria até onde o módulo está desligado. */
export default function FormularioPublicoLayout({ children }: { children: React.ReactNode }) {
  return <GateDeModulo>{children}</GateDeModulo>;
}
