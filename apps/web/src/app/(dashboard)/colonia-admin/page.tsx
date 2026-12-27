'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Search, ExternalLink, Copy, Settings2, Umbrella, Users, Plus, MapPin, CalendarRange, KeyRound, AlertTriangle,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Carregando, Esqueleto } from '@/components/ui/esqueleto';
import { FalhaAoCarregar } from '@/components/falha-ao-carregar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { listarCampanhas, CampanhaResumo } from '@/lib/colonia';
import { intervaloDaTemporada } from '@/lib/colonia-temporada';
import { useAuth } from '@/lib/auth';
import { podeEditar } from '@/lib/permissoes';

type FiltroStatus = 'TODAS' | 'ATIVA' | 'INATIVA';

export default function ColoniaCampanhasPage() {
  const [busca, setBusca] = useState('');
  const [status, setStatus] = useState<FiltroStatus>('TODAS');
  const { user } = useAuth();
  const pode = podeEditar(user?.role, user?.permissoes, 'colonia');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['colonia-campanhas'],
    queryFn: listarCampanhas,
  });

  const q = busca.trim().toLowerCase();
  const campanhas = (data ?? []).filter((c) => {
    const okStatus = status === 'TODAS' || c.status === status;
    const okBusca = !q || c.nome.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q);
    return okStatus && okBusca;
  });

  function copiarLink(slug: string) {
    const url = `${window.location.origin}/colonia/${slug}`;
    navigator.clipboard?.writeText(url).then(
      () => toast.success('Link público copiado'),
      () => toast.error('Não foi possível copiar'),
    );
  }

  const filtros: { valor: FiltroStatus; label: string }[] = [
    { valor: 'TODAS', label: 'Todas' },
    { valor: 'ATIVA', label: 'Abertas' },
    { valor: 'INATIVA', label: 'Fechadas' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 dark:bg-brand-900/30">
            <Umbrella className="h-5 w-5 text-brand-800 dark:text-brand-400" />
          </div>
          <div>
            <h2 className="text-2xl font-bold">Colônia de Férias</h2>
            <p className="text-sm text-muted-foreground">Campanhas e links públicos de reserva</p>
          </div>
        </div>
        {pode && (
          <Link href="/colonia-admin/nova" className="w-full sm:w-auto">
            <Button className="w-full"><Plus className="h-4 w-4" /> Nova temporada</Button>
          </Link>
        )}
      </div>

      {/* Filtros rápidos */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Buscar por nome ou link…"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        <div className="inline-flex rounded-lg border border-input bg-card p-1">
          {filtros.map((f) => (
            <button
              key={f.valor}
              onClick={() => setStatus(f.valor)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                status === f.valor
                  ? 'bg-brand-800 text-white shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* 13/09/2026: só sem dado; revalidação que falha não esconde a lista já carregada. */}
      {isError && !data ? (
        <Card><FalhaAoCarregar erro={error} oQue="as campanhas" onTentarDeNovo={() => refetch()} /></Card>
      ) : isLoading ? (
        <Carregando texto="Carregando as campanhas…" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-xl border bg-card p-5">
              <Esqueleto className="h-4 w-3/5" />
              <Esqueleto className="mt-3 h-3 w-2/5" />
              <Esqueleto className="mt-6 h-9 w-full" />
            </div>
          ))}
        </Carregando>
      ) : campanhas.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center text-muted-foreground">
            {data && data.length > 0 ? 'Nenhuma campanha encontrada com esses filtros.' : 'Nenhuma temporada cadastrada ainda.'}
            {pode && !(data && data.length > 0) && (
              <Link href="/colonia-admin/nova"><Button><Plus className="h-4 w-4" /> Criar a primeira temporada</Button></Link>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {campanhas.map((c) => (
            <CardCampanha key={c.id} c={c} onCopiar={() => copiarLink(c.slug)} />
          ))}
        </div>
      )}
    </div>
  );
}

function CardCampanha({ c, onCopiar }: { c: CampanhaResumo; onCopiar: () => void }) {
  const ativa = c.status === 'ATIVA';
  const pct = c.totalVagas > 0 ? Math.round((c.ocupadas / c.totalVagas) * 100) : 0;
  const intervalo = intervaloDaTemporada(c.inicio, c.fim);

  return (
    <Card className="flex flex-col">
      <CardContent className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="break-words font-semibold leading-tight">{c.nome}</h3>
            <p className="text-xs text-muted-foreground">
              {/* Sem "· ano": o ano do servidor é o do 1º check-in e contradizia "Colônia de Janeiro 2027"
                  numa temporada de 28/12 a 07/01. O ano já está no intervalo logo abaixo. */}
              {c.totalLotes} {c.totalLotes === 1 ? 'lote' : 'lotes'}
            </p>
          </div>
          {ativa ? (
            <Badge className="shrink-0 bg-brand-50 text-brand-900 dark:bg-brand-900/30 dark:text-brand-400">Aberta</Badge>
          ) : (
            <Badge className="shrink-0 bg-muted text-muted-foreground">Fechada</Badge>
          )}
        </div>

        {/* Quando e onde — para reconhecer a temporada sem abrir */}
        {(intervalo || c.localCidade) && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {intervalo && <span className="inline-flex items-center gap-1"><CalendarRange className="h-3.5 w-3.5" /> {intervalo}</span>}
            {c.localCidade && <span className="inline-flex min-w-0 items-center gap-1"><MapPin className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{c.localCidade}</span></span>}
          </div>
        )}

        {/* Link público */}
        <div className="flex items-center gap-1.5">
          <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-xs">/colonia/{c.slug}</code>
          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={onCopiar} title="Copiar link">
            <Copy className="h-4 w-4" />
          </Button>
          <a href={`/colonia/${c.slug}`} target="_blank" rel="noopener noreferrer" title="Abrir link público"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>

        {/* Ocupação */}
        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="flex items-center gap-1 text-muted-foreground"><Users className="h-3.5 w-3.5" /> Ocupação</span>
            <span className="font-medium tabular-nums">{c.ocupadas}/{c.totalVagas}</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
          </div>
          {/* Sem isto, 26/30 com o link esgotado pareceria vaga esquecida (26/12/2026) */}
          {!!c.guardadas && (
            <p className="mt-1.5 flex items-center gap-1 text-xs text-purple-700 dark:text-purple-300">
              <KeyRound className="h-3.5 w-3.5 shrink-0" />
              {c.guardadas} {c.guardadas === 1 ? 'vaga guardada' : 'vagas guardadas'} para a diretoria
            </p>
          )}
          {!!c.comReservaNoSorteio && (
            <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {c.comReservaNoSorteio === 1 ? '1 pessoa com reserva está' : `${c.comReservaNoSorteio} pessoas com reserva estão`} no sorteio
            </p>
          )}
        </div>

        <Link href={`/colonia-admin/${c.id}`} className="mt-auto pt-1">
          <Button className="w-full"><Settings2 className="h-4 w-4" /> Gerenciar</Button>
        </Link>
      </CardContent>
    </Card>
  );
}
