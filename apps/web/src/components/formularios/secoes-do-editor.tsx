'use client';

import { useState, type ReactNode } from 'react';
import { CalendarPlus, Check, Navigation, Palette } from 'lucide-react';
import { Campo } from '@/components/colonia/campos-temporada';
import { useIdentidade } from '@/components/identidade-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MAX_DESCRICAO, MAX_TITULO, linkValido, slugDoTitulo } from '@/lib/formulario-regras';
import { comArte, corpoDoFormulario, semArte, terminaNoDiaSeguinte, type EstadoDoEditor } from '@/lib/formularios-editor';
import { prazoPorExtenso, quandoDoFormulario } from '@/lib/formularios-quando';
import { derivarPaleta } from '@/lib/paleta';
import { cn } from '@/lib/utils';
import { tenant } from '@/tenant.config';
import { CaixaDeImagem } from './caixa-de-imagem';
import { CampoDeTextoRico } from './campo-de-texto-rico';

export type MudarEstado = (mudar: (atual: EstadoDoEditor) => EstadoDoEditor) => void;
interface Props {
  estado: EstadoDoEditor;
  setEstado: MudarEstado;
}

const LINK = 'inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-brand-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-brand-400';

/** Mexe num campo de texto do estado pelo nome dele. */
const campoDe = (setEstado: MudarEstado) => (nome: keyof EstadoDoEditor) => (e: { target: { value: string } }) => {
  const { value } = e.target;
  setEstado((s) => ({ ...s, [nome]: value }));
};

// ---------------------------------------------------------------------------
// 1. Arte, título e apresentação
// ---------------------------------------------------------------------------

export function Apresentacao({ estado: e, setEstado, exemploDeTitulo, onEnviando }: Props & { exemploDeTitulo: string; onEnviando: (enviando: boolean) => void }) {
  // Escolheu uma cor à mão: a próxima arte não a troca.
  const [escolheuCor, setEscolheuCor] = useState(false);
  const mudar = campoDe(setEstado);
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-[230px_minmax(0,1fr)]">
      <div className="mx-auto w-full max-w-xs space-y-4 md:max-w-none">
        <CaixaDeImagem
          imagem={e.arte}
          nome="a arte"
          chamada="Pôr a arte"
          dica="O cartaz ou o convite, em pé ou deitado. Dá para arrastar para cá ou colar com Ctrl+V."
          colarNaJanela
          onEnviada={(i) => setEstado((s) => comArte(s, i, escolheuCor))}
          onTirar={() => setEstado((s) => semArte(s, escolheuCor))}
          onEnviando={onEnviando}
        />
        <EscolhaDaCor cor={e.cor} coresDaArte={e.coresDaArte} onChange={(cor) => { setEscolheuCor(true); setEstado((s) => ({ ...s, cor })); }} />
      </div>
      <div className="min-w-0 space-y-3">
        <Campo rotulo="Título">
          <Input value={e.titulo} maxLength={MAX_TITULO} placeholder={exemploDeTitulo} onChange={mudar('titulo')} className="text-base font-semibold md:text-base" />
        </Campo>
        <CampoDeTextoRico
          rotulo="Apresentação (opcional)"
          valor={e.descricao}
          maximo={MAX_DESCRICAO}
          linhas={6}
          placeholder={'O que a pessoa precisa saber antes de responder.\n\nCada profissional tem direito a *um acompanhante*.'}
          dica="Emoji e link funcionam. O dia, a hora e o lugar vão na parte de baixo: a página já os mostra em destaque."
          onChange={(descricao) => setEstado((s) => ({ ...s, descricao }))}
        />
      </div>
    </div>
  );
}

function EscolhaDaCor({ cor, coresDaArte, onChange }: { cor: string | null; coresDaArte: readonly string[]; onChange: (cor: string | null) => void }) {
  const trocada = useIdentidade()?.corPrimaria;
  const daSigla = ((trocada && derivarPaleta(trocada)) || tenant.paleta)['800'];
  const outra = cor !== null && !coresDaArte.includes(cor);
  const amostra = (valor: string | null, nome: string) => {
    const ligada = cor === valor;
    return (
      <button key={valor ?? 'sigla'} type="button" role="radio" aria-checked={ligada} aria-label={nome} title={nome} onClick={() => onChange(valor)}
        style={{ backgroundColor: valor ?? daSigla }}
        className={cn('flex h-9 w-9 items-center justify-center rounded-full border border-black/10 text-white shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', ligada && 'ring-2 ring-foreground ring-offset-2 ring-offset-card')}>
        {ligada && <Check className="h-4 w-4 drop-shadow" strokeWidth={3} />}
      </button>
    );
  };
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">Cor dos botões e do fundo</p>
      <div role="radiogroup" aria-label="Cor dos botões e do fundo" className="flex flex-wrap items-center gap-2.5 p-0.5">
        {amostra(null, `Cor do ${tenant.sigla}`)}
        {coresDaArte.map((c, i) => amostra(c, `Cor ${i + 1} da arte`))}
        <label title="Outra cor" style={outra ? { backgroundColor: cor } : undefined}
          className={cn('relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-dashed border-muted-foreground/50 text-muted-foreground hover:bg-muted focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2', outra && 'border-solid border-black/10 text-white ring-2 ring-foreground ring-offset-2 ring-offset-card')}>
          <Palette className="h-4 w-4" />
          <input type="color" aria-label="Outra cor" value={cor ?? daSigla} onChange={(ev) => onChange(ev.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </label>
      </div>
      <p className="text-[11px] leading-snug text-muted-foreground">
        {coresDaArte.length ? 'As cores vieram da arte. O tom se ajusta sozinho para o texto continuar legível.' : 'Com a arte, as cores dela aparecem aqui.'}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Quando e onde
// ---------------------------------------------------------------------------

const EVENTO_VAZIO = { dia: '', hora: '', diaFim: '', horaFim: '', localNome: '', localEndereco: '', localMapaUrl: '' };

export function QuandoEOnde({ estado: e, setEstado, abrirVazio }: Props & { abrirVazio: boolean }) {
  const temAlgo = Object.keys(EVENTO_VAZIO).some((k) => e[k as keyof typeof EVENTO_VAZIO]);
  const [aberto, setAberto] = useState(temAlgo || abrirVazio);
  const [outroDia, setOutroDia] = useState(!!e.diaFim);
  const mudar = campoDe(setEstado);
  // A recuperação do que não foi salvo preenche depois de montar.
  if (!aberto && !temAlgo)
    return (
      <Button type="button" variant="outline" onClick={() => setAberto(true)}><CalendarPlus className="h-4 w-4" /> Pôr data e local</Button>
    );

  const c = corpoDoFormulario(e);
  const quando = quandoDoFormulario(c.inicio, c.fim);
  const mapa = e.localMapaUrl.trim();
  const passou = !!c.inicio && new Date(c.inicio).getTime() < Date.now();
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <Campo rotulo="Dia" className="col-span-2 sm:col-span-1"><Input type="date" value={e.dia} onChange={mudar('dia')} /></Campo>
          <Campo rotulo="Começa às"><Input type="time" value={e.hora} onChange={mudar('hora')} /></Campo>
          <Campo rotulo="Termina às (opcional)"><Input type="time" value={e.horaFim} onChange={mudar('horaFim')} /></Campo>
        </div>
        {(outroDia || e.diaFim) && (
          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)]">
            <Campo rotulo="Dia em que termina"><Input type="date" value={e.diaFim} min={e.dia || undefined} onChange={mudar('diaFim')} /></Campo>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <p aria-live="polite" className="text-xs text-muted-foreground">
            {quando
              ? <>Na página: <strong className="font-medium text-foreground">{[quando.data, quando.hora].filter(Boolean).join(' · ')}</strong>{terminaNoDiaSeguinte(e) ? ' (do dia seguinte)' : ''}{passou ? ' — essa data já passou.' : ''}</>
              : 'Sem hora, a página mostra só o dia. Horário de Teresina.'}
          </p>
          <button type="button" className={LINK} onClick={() => { setOutroDia((v) => !v); setEstado((s) => ({ ...s, diaFim: '' })); }}>
            {outroDia || e.diaFim ? 'Termina no mesmo dia' : 'Termina em outro dia'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Campo rotulo="Lugar"><Input value={e.localNome} maxLength={120} placeholder="Auditório, clube, salão" onChange={mudar('localNome')} /></Campo>
        <Campo rotulo="Endereço (opcional)"><Input value={e.localEndereco} maxLength={200} placeholder="Rua, número e bairro" onChange={mudar('localEndereco')} /></Campo>
        <Campo rotulo="Link do mapa (opcional)" dica="No Google Maps: Compartilhar → Copiar link. A página ganha o botão “Ver no mapa”." className="sm:col-span-2">
          <div className="flex gap-2">
            <Input value={e.localMapaUrl} maxLength={500} inputMode="url" placeholder="https://maps.app.goo.gl/…" onChange={mudar('localMapaUrl')} />
            {mapa && linkValido(mapa) && (
              <a href={mapa} target="_blank" rel="noopener noreferrer" title="Abrir o mapa para conferir" aria-label="Abrir o mapa para conferir"
                className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-input text-muted-foreground hover:bg-muted md:h-10 md:w-10">
                <Navigation className="h-4 w-4" />
              </a>
            )}
          </div>
        </Campo>
      </div>
      <button type="button" className={LINK} onClick={() => { setAberto(false); setOutroDia(false); setEstado((s) => ({ ...s, ...EVENTO_VAZIO })); }}>Tirar data e local</button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. As respostas: até quando, quantas, o que dizer depois, o link
// ---------------------------------------------------------------------------

export function RegrasDasRespostas({ estado: e, setEstado, linkTravado, verComoFica }: Props & { linkTravado: boolean; verComoFica: ReactNode }) {
  const mudar = campoDe(setEstado);
  const temPresenca = e.perguntas.some((p) => p.tipo === 'presenca');
  const prazo = corpoDoFormulario(e).encerraEm;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Campo rotulo="Receber respostas até" dica={prazo ? `Fecha sozinho: ${prazoPorExtenso(prazo)}${e.prazoHora ? '' : ', no fim do dia'}.` : 'Em branco, fica aberto até você encerrar.'}>
          <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-2">
            <Input type="date" aria-label="Último dia para responder" value={e.prazoDia} onChange={mudar('prazoDia')} />
            <Input type="time" aria-label="Hora do último dia" value={e.prazoHora} onChange={mudar('prazoHora')} />
          </div>
        </Campo>
        <Campo rotulo={temPresenca ? 'Vagas, em pessoas' : 'Limite de respostas'}
          dica={temPresenca ? 'Conta quem vai e os acompanhantes; quando enche, o link avisa. Em branco, sem limite.' : 'Quando enche, o link avisa. Em branco, sem limite.'}>
          <Input value={e.limite} inputMode="numeric" maxLength={5} placeholder="Sem limite" onChange={(ev) => setEstado((s) => ({ ...s, limite: ev.target.value.replace(/\D/g, '') }))} />
        </Campo>
      </div>
      <div className="space-y-1">
        <CampoDeTextoRico rotulo="Mensagem para quem respondeu (opcional)" valor={e.mensagemFinal} maximo={1000} linhas={2}
          placeholder={temPresenca ? 'Sua presença está confirmada. Até lá! 🎉' : 'Recebemos a sua resposta. Obrigado!'}
          onChange={(mensagemFinal) => setEstado((s) => ({ ...s, mensagemFinal }))} />
        {verComoFica}
      </div>
      <Campo rotulo="Link" dica={linkTravado ? 'Já recebeu respostas: o link divulgado não muda mais.' : 'Sai do título. Mude, se quiser um mais curto.'}>
        <div className="flex items-stretch">
          <span className="inline-flex shrink-0 items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground">/formulario/</span>
          <Input value={e.slug} maxLength={60} disabled={linkTravado} placeholder={slugDoTitulo(e.titulo) || 'festa-de-janeiro'} className="min-w-0 rounded-l-none"
            onChange={(ev) => setEstado((s) => ({ ...s, slug: ev.target.value.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') }))} />
        </div>
      </Campo>
    </div>
  );
}
