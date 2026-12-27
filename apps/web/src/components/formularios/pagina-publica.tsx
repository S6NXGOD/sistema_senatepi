'use client';

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, FileQuestion, Lock, Ticket, UserPlus, type LucideIcon } from 'lucide-react';
import { FalhaAoCarregar } from '@/components/falha-ao-carregar';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Carregando, Esqueleto } from '@/components/ui/esqueleto';
import { chaveLocal } from '@/lib/armazenamento';
import { abrirFormulario, enviarResposta, type ImagemDoFormulario, type PaginaDoFormulario, type ReciboDaResposta } from '@/lib/formularios';
import { dataHoraCurta } from '@/lib/formularios-quando';
import { tenant } from '@/tenant.config';
import { Confirmacao } from './confirmacao';
import { FormularioEmTela, useEfeitoAntesDaPintura } from './formulario-em-tela';
import { Moldura } from './moldura';

const statusDe = (e: unknown) => (e as { response?: { status?: number } } | null)?.response?.status;

/**
 * O endereço de cada imagem muda a cada consulta (a assinatura). Trocar o `src`
 * faria a arte piscar e ser baixada de novo: vale o primeiro que chegou.
 */
function useImagensFixas(p: PaginaDoFormulario | undefined): PaginaDoFormulario | undefined {
  const vistas = useRef(new Map<string, string>());
  return useMemo(() => {
    if (!p) return p;
    const fixar = (i: ImagemDoFormulario): ImagemDoFormulario => {
      const arquivo = i.url.split('?')[0];
      if (!vistas.current.has(arquivo)) vistas.current.set(arquivo, i.url);
      return { ...i, url: vistas.current.get(arquivo)! };
    };
    return { ...p, arte: p.arte && fixar(p.arte), imagens: Object.fromEntries(Object.entries(p.imagens).map(([id, i]) => [id, fixar(i)])) };
  }, [p]);
}

/** Este aparelho já respondeu? Guarda só QUANDO: o celular pode ser da família, e o computador, do balcão. */
const chaveDoEnviado = (slug: string) => chaveLocal('formulario', slug, 'enviado');
function lerEnviado(slug: string): string | null {
  try {
    const v = localStorage.getItem(chaveDoEnviado(slug));
    return v && !Number.isNaN(new Date(v).getTime()) ? v : null;
  } catch {
    return null;
  }
}

/** A PÁGINA DO LINK. `inicial` vem do servidor: o texto e a arte já chegam prontos. */
export function PaginaPublica({ slug, inicial }: { slug: string; inicial: PaginaDoFormulario | null }) {
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['formulario-publico', slug],
    queryFn: () => abrirFormulario(slug),
    initialData: inicial ?? undefined,
    staleTime: 30_000,
    retry: (vezes, e) => statusDe(e) !== 404 && vezes < 3,
  });
  const pagina = useImagensFixas(data);
  const [recibo, setRecibo] = useState<ReciboDaResposta | null>(null);
  const [enviadoEm, setEnviadoEm] = useState<string | null>(null);
  const [vez, setVez] = useState(0);
  const miolo = useRef<HTMLDivElement>(null);

  useEfeitoAntesDaPintura(() => setEnviadoEm(lerEnviado(slug)), [slug]);

  function enviou(r: ReciboDaResposta) {
    try {
      localStorage.setItem(chaveDoEnviado(slug), new Date().toISOString());
    } catch {
      /* sem armazenamento: só não lembra na próxima visita */
    }
    setRecibo(r);
    irParaOMiolo();
  }
  function outraPessoa() {
    setRecibo(null);
    setEnviadoEm(null);
    setVez((v) => v + 1);
    irParaOMiolo();
  }
  // A arte pode ocupar a tela toda do celular: sem isto a confirmação ficaria escondida embaixo dela.
  const irParaOMiolo = () => requestAnimationFrame(() => miolo.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));

  if (!pagina) {
    if (isLoading) return <Folha><Esperando /></Folha>;
    if (statusDe(error) === 404)
      return <Folha><Aviso Icon={FileQuestion} titulo="Não encontramos este formulário">Confira o link com quem o enviou: pode ter faltado um pedaço.</Aviso></Folha>;
    return <Folha><FalhaAoCarregar erro={error} oQue="o formulário" onTentarDeNovo={() => refetch()} /></Folha>;
  }

  return (
    <Moldura pagina={pagina} respondido={!!recibo}>
      <div ref={miolo} className="scroll-mt-20">
        {recibo ? (
          <Confirmacao pagina={pagina} recibo={recibo} onOutra={outraPessoa} />
        ) : pagina.situacao !== 'ABERTO' ? (
          <Fechado situacao={pagina.situacao} />
        ) : enviadoEm ? (
          <JaRespondeu em={enviadoEm} onOutra={outraPessoa} />
        ) : (
          <FormularioEmTela
            key={vez}
            pagina={pagina}
            enviar={(envioId, respostas) => enviarResposta(slug, { envioId, respostas })}
            aoEnviar={enviou}
            aoFechar={() => void refetch()}
            rascunhoEm={chaveLocal('formulario', slug, 'rascunho')}
          />
        )}
      </div>
    </Moldura>
  );
}

function Fechado({ situacao }: { situacao: PaginaDoFormulario['situacao'] }) {
  return situacao === 'ESGOTADO' ? (
    <Cartao><Aviso Icon={Ticket} titulo="As vagas acabaram">Todas as vagas já foram preenchidas. Se precisar de ajuda, fale com o {tenant.sigla}.</Aviso></Cartao>
  ) : (
    <Cartao><Aviso Icon={Lock} titulo="As respostas foram encerradas">Este formulário não recebe mais respostas. Se precisar de ajuda, fale com o {tenant.sigla}.</Aviso></Cartao>
  );
}

function JaRespondeu({ em, onOutra }: { em: string; onOutra: () => void }) {
  return (
    <Cartao>
      <Aviso Icon={CheckCircle2} titulo="Este aparelho já respondeu">
        A resposta foi enviada em {dataHoraCurta(em)}. Vai responder por mais alguém?
        <Button type="button" size="lg" className="mt-5 w-full rounded-xl sm:w-auto" onClick={onOutra}>
          <UserPlus className="h-5 w-5" /> Responder por outra pessoa
        </Button>
      </Aviso>
    </Cartao>
  );
}

const Cartao = ({ children }: { children: ReactNode }) => <section className="rounded-2xl border bg-card shadow-sm">{children}</section>;

function Aviso({ Icon, titulo, children }: { Icon: LucideIcon; titulo: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-muted"><Icon className="h-7 w-7 text-brand-800 dark:text-brand-400" /></span>
      <h2 className="text-balance text-xl font-bold">{titulo}</h2>
      <div className="mt-1.5 max-w-sm text-[15px] text-muted-foreground">{children}</div>
    </div>
  );
}

/** A página sem formulário: ainda carregando, link errado, falha. */
function Folha({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-gradient-to-b from-brand-50 via-background to-background dark:from-brand-900/25">
      <header className="border-b bg-card/80 px-4 py-3"><Logo orientation="horizontal" variant="auto" className="h-8 sm:h-9" /></header>
      <main className="mx-auto max-w-2xl px-3 py-6 sm:px-4 sm:py-10"><Cartao>{children}</Cartao></main>
    </div>
  );
}

function Esperando() {
  return (
    <Carregando texto="Abrindo o formulário…" className="space-y-4 p-6">
      <Esqueleto className="h-8 w-3/4" />
      <Esqueleto className="h-4 w-1/2" />
      <Esqueleto className="h-12 w-full rounded-xl" />
      <Esqueleto className="h-12 w-full rounded-xl" />
    </Carregando>
  );
}
