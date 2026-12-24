'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Lock, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  CAMPOS_AJUSTAVEIS, CAMPOS_FIXOS, MAX_OPCOES, MAX_PERGUNTAS, MODOS_DO_CAMPO, PERGUNTAS_PRONTAS,
  ROTULO_DO_CAMPO, ROTULO_DO_MODO, ROTULO_DO_TIPO, TIPOS_DE_PERGUNTA,
  acrescentarPergunta, moverPergunta, mudarCampo, mudarPergunta, removerPergunta, resumoDoFormulario,
  type FormularioDaTemporada, type PerguntaDoFormulario,
} from '@/lib/colonia-formulario';
import { normalizarTexto } from '@/lib/colonia-temporada';
import { Campo, Segmentado } from './campos-temporada';

/**
 * O FORMULÁRIO DA RESERVA, MONTADO PELA DIRETORIA (24/12/2026) — "obviamente
 * vir um padrão, mas que a gente possa personalizar e estruturar".
 *
 * Três partes, do que não muda para o que é da temporada: o que se pede
 * SEMPRE (com o porquê, para ninguém procurar o botão de tirar), os campos
 * que podem ser opcionais ou nem aparecer, e as perguntas da temporada — com
 * as que costumam aparecer prontas num toque.
 */
export function FormularioDaReserva({ formulario: f, setFormulario, temRespostas }: {
  formulario: FormularioDaTemporada;
  setFormulario: (f: (atual: FormularioDaTemporada) => FormularioDaTemporada) => void;
  /** A temporada já tem reserva ou inscrição: as respostas gravadas não mudam com o formulário. */
  temRespostas: boolean;
}) {
  // A pergunta nova chega com o texto em foco.
  const [focar, setFocar] = useState<string | null>(null);
  const cheio = f.perguntas.length >= MAX_PERGUNTAS;
  const prontasQueFaltam = PERGUNTAS_PRONTAS.filter(
    (p) => !f.perguntas.some((q) => normalizarTexto(q.rotulo) === normalizarTexto(p.rotulo)),
  );

  function acrescentar(molde?: Omit<PerguntaDoFormulario, 'id'>) {
    // Calculado aqui (e não dentro do setState): o id da nova precisa do foco já.
    const r = acrescentarPergunta(f, molde);
    if (!r.id) return;
    setFormulario(() => r.formulario);
    if (!molde) setFocar(r.id);
  }

  return (
    <div className="space-y-5">
      {/* 1. O que se pede sempre */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">Sempre pedimos</p>
        <ul className="flex flex-wrap gap-1.5">
          {CAMPOS_FIXOS.map((c) => (
            <li key={c.rotulo} title={c.porque}
              className="inline-flex items-center gap-1 rounded-full border bg-muted/50 px-2.5 py-1 text-xs font-medium">
              <Lock className="h-3 w-3 text-muted-foreground" /> {c.rotulo}
            </li>
          ))}
        </ul>
        <p className="text-[11px] leading-snug text-muted-foreground">
          O CPF garante uma reserva por pessoa, o telefone é como a secretaria acha quem reservou e a formação dá o final do COREN.
        </p>
      </div>

      {/* 2. Os campos ajustáveis */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">Os outros campos</p>
        <ul className="divide-y rounded-lg border">
          {CAMPOS_AJUSTAVEIS.map((c) => (
            <li key={c} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm font-medium">{ROTULO_DO_CAMPO[c]}</span>
              <Segmentado
                className="sm:w-[22rem]"
                opcoes={MODOS_DO_CAMPO.map((m) => ({ valor: m, rotulo: ROTULO_DO_MODO[m] }))}
                valor={f.campos[c]}
                onChange={(m) => setFormulario((atual) => mudarCampo(atual, c, m))}
              />
            </li>
          ))}
        </ul>
      </div>

      {/* 3. As perguntas da temporada */}
      <div className="space-y-3">
        <div>
          <p className="text-xs font-medium text-muted-foreground">Perguntas desta temporada</p>
          {f.perguntas.length === 0 && (
            <p className="text-[11px] leading-snug text-muted-foreground">
              Nenhuma por enquanto. Quer saber quantas pessoas vão, ou se alguém precisa de acessibilidade? Pergunte aqui.
            </p>
          )}
        </div>

        {f.perguntas.length > 0 && (
          <ol className="space-y-3">
            {f.perguntas.map((p, i) => (
              <EditorDaPergunta
                key={p.id}
                p={p}
                indice={i}
                total={f.perguntas.length}
                focar={focar === p.id}
                onMudar={(m) => setFormulario((atual) => mudarPergunta(atual, p.id, m))}
                onMover={(d) => setFormulario((atual) => moverPergunta(atual, p.id, d))}
                onRemover={() => setFormulario((atual) => removerPergunta(atual, p.id))}
              />
            ))}
          </ol>
        )}

        {!cheio && (
          <div className="space-y-2">
            {prontasQueFaltam.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-muted-foreground">Prontas:</span>
                {prontasQueFaltam.map((p) => (
                  <button
                    key={p.rotulo}
                    type="button"
                    onClick={() => acrescentar(p)}
                    className="inline-flex items-center gap-1 rounded-full border border-dashed px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-solid hover:text-foreground"
                  >
                    <Plus className="h-3 w-3" /> {p.rotulo}
                  </button>
                ))}
              </div>
            )}
            <Button type="button" variant="outline" size="sm" onClick={() => acrescentar()}>
              <Plus className="h-4 w-4" /> Escrever uma pergunta
            </Button>
          </div>
        )}
        {cheio && <p className="text-[11px] text-muted-foreground">Chegou a {MAX_PERGUNTAS} perguntas — o máximo, para o formulário não cansar.</p>}

        {temRespostas && f.perguntas.length > 0 && (
          <p className="text-[11px] leading-snug text-muted-foreground">
            Quem já reservou guardou a resposta com o texto da pergunta daquele dia: mudar ou tirar uma pergunta não apaga o que já responderam.
          </p>
        )}
      </div>

      <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
        <strong className="text-foreground">O filiado preenche:</strong> {resumoDoFormulario(f)}
      </p>
    </div>
  );
}

function EditorDaPergunta({ p, indice, total, focar, onMudar, onMover, onRemover }: {
  p: PerguntaDoFormulario;
  indice: number;
  total: number;
  focar: boolean;
  onMudar: (m: Partial<Omit<PerguntaDoFormulario, 'id'>>) => void;
  onMover: (d: -1 | 1) => void;
  onRemover: () => void;
}) {
  const semTexto = !p.rotulo.trim();
  return (
    <li className="space-y-3 rounded-xl border bg-card p-3">
      <div className="flex items-start gap-2">
        <span className="mt-2.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground md:mt-2">
          {indice + 1}
        </span>
        <div className="min-w-0 flex-1">
          <Input
            autoFocus={focar}
            value={p.rotulo}
            maxLength={120}
            placeholder="Escreva a pergunta (ex.: Vai levar criança?)"
            aria-label={`Texto da ${indice + 1}ª pergunta`}
            aria-invalid={semTexto || undefined}
            onChange={(e) => onMudar({ rotulo: e.target.value })}
          />
        </div>
        <div className="flex shrink-0 items-center">
          <Button type="button" variant="ghost" size="icon" className="h-10 w-9" aria-label="Subir a pergunta" disabled={indice === 0} onClick={() => onMover(-1)}>
            <ArrowUp className="h-4 w-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="h-10 w-9" aria-label="Descer a pergunta" disabled={indice === total - 1} onClick={() => onMover(1)}>
            <ArrowDown className="h-4 w-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="h-10 w-9" aria-label="Tirar a pergunta" title="Tirar a pergunta" onClick={onRemover}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <Campo rotulo="Resposta" grupo>
        <Segmentado
          opcoes={TIPOS_DE_PERGUNTA.map((t) => ({ valor: t, rotulo: ROTULO_DO_TIPO[t] }))}
          valor={p.tipo}
          onChange={(tipo) => onMudar({ tipo })}
        />
      </Campo>

      {p.tipo === 'escolha' && <OpcoesDaPergunta opcoes={p.opcoes} onMudar={(opcoes) => onMudar({ opcoes })} />}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Campo rotulo="Ajuda (opcional)" className="flex-1">
          <Input
            value={p.ajuda ?? ''}
            maxLength={200}
            placeholder="Uma linha embaixo da pergunta"
            onChange={(e) => onMudar({ ajuda: e.target.value || null })}
          />
        </Campo>
        <label className="flex h-12 shrink-0 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm md:h-10">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand-800"
            checked={p.obrigatoria}
            onChange={(e) => onMudar({ obrigatoria: e.target.checked })}
          />
          Obrigatória
        </label>
      </div>
    </li>
  );
}

function OpcoesDaPergunta({ opcoes, onMudar }: { opcoes: string[]; onMudar: (o: string[]) => void }) {
  const [focarUltima, setFocarUltima] = useState(false);
  return (
    <Campo rotulo="As opções" grupo dica="O filiado toca em uma. Ao menos 2.">
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {opcoes.map((o, i) => (
          <li key={i} className="flex items-center gap-1">
            <Input
              autoFocus={focarUltima && i === opcoes.length - 1}
              value={o}
              maxLength={60}
              placeholder={`Opção ${i + 1}`}
              aria-label={`Opção ${i + 1}`}
              onChange={(e) => onMudar(opcoes.map((x, k) => (k === i ? e.target.value : x)))}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn('h-10 w-9 shrink-0', opcoes.length <= 2 && 'invisible')}
              aria-label={`Tirar a opção ${i + 1}`}
              onClick={() => onMudar(opcoes.filter((_, k) => k !== i))}
            >
              <X className="h-4 w-4" />
            </Button>
          </li>
        ))}
      </ul>
      {opcoes.length < MAX_OPCOES && (
        <button
          type="button"
          onClick={() => { onMudar([...opcoes, '']); setFocarUltima(true); }}
          className="mt-1 inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-brand-800 hover:bg-muted dark:text-brand-400"
        >
          <Plus className="h-3.5 w-3.5" /> Outra opção
        </button>
      )}
    </Campo>
  );
}
