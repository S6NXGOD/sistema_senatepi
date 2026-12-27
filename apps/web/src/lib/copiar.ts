import { toast } from 'sonner';

/** Copia e diz que copiou. Navegador que não deixa (sem https, permissão negada) mostra o texto para copiar à mão. */
export async function copiar(texto: string, dito: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(texto);
    toast.success(dito);
  } catch {
    toast.error('O navegador não deixou copiar. Selecione e copie daqui:', { description: texto, duration: 15_000 });
  }
}
