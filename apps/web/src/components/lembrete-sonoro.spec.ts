import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A MONTAGEM DO LEMBRETE SONORO (29/11/2026). As regras têm teste com valores
 * em `lib/lembrete-sonoro.spec.ts` e o som em `lib/som-do-lembrete.spec.ts`;
 * aqui, o que só o fonte da tela mostra. As negativas miram o CÓDIGO: os
 * comentários são retirados antes, porque a explicação cita as mesmas palavras.
 */
const ler = (rel: string) => readFileSync(join(__dirname, rel), 'utf8').replace(/\r\n/g, '\n');
const semComentarios = (fonte: string) =>
  fonte
    .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

const COMPONENTE = ler('lembrete-sonoro.tsx');
const CODIGO = semComentarios(COMPONENTE);
const CASCA = semComentarios(ler('dashboard-shell.tsx'));

describe('o lembrete sonoro vale em todas as telas', () => {
  it('mora na casca, junto dos outros lembretes', () => {
    expect(CASCA).toContain("import { LembreteSonoro } from '@/components/lembrete-sonoro';");
    expect(CASCA).toContain('<LembreteSonoro />');
  });
});

describe('nenhuma régua nova', () => {
  /** A mesma chave da faixa: uma requisição serve as duas, e as duas nunca discordam. */
  it('as tarefas vêm da mesma consulta da faixa', () => {
    expect(CODIGO).toContain("const CHAVE_DAS_PENDENCIAS = ['minhas-pendencias'] as const;");
    expect(ler('faixa-de-atraso.tsx')).toContain("queryKey: ['minhas-pendencias']");
  });

  /** "Comigo, com a triagem": as que a pessoa registrou e estão com a triagem. */
  it('a triagem é a que a pessoa registrou, pela rota da lista', () => {
    expect(CODIGO).toContain("listarAtendimentos({ status: 'PENDENTE', fila: 'TRIAGEM', atendente: 'me', page: 1, pageSize: 100 })");
    // Começa por 'atendimentos': registrar o desfecho na lista já refaz esta consulta.
    expect(CODIGO).toContain("const CHAVE_DAS_TRIAGENS = ['atendimentos', 'paradas-comigo'] as const;");
  });

  it('e o que é "parado" sai da regra pura, não da tela', () => {
    expect(CODIGO).toContain('oQueEstaParado(pendencias?.pendencias, triagens?.items, new Date())');
    expect(CODIGO).toContain('oQueEstaParado(p?.pendencias, t?.items, new Date())');
  });
});

describe('de 10 em 10 minutos, até resolver', () => {
  /** Quem acabou de concluir a última tarefa não pode ouvir o aviso dela. */
  it('refaz as duas consultas antes de tocar', () => {
    expect(CODIGO).toContain('queryKey: CHAVE_DAS_PENDENCIAS, queryFn: minhasPendencias, staleTime: 0');
    expect(CODIGO).toContain('queryKey: CHAVE_DAS_TRIAGENS, queryFn: minhasComATriagem, staleTime: 0');
    const ciclo = CODIGO.slice(CODIGO.indexOf('const ciclo = async'), CODIGO.indexOf('void ciclo();'));
    expect(ciclo.indexOf('await conferirAgora()')).toBeGreaterThan(0);
    expect(ciclo.indexOf('await conferirAgora()')).toBeLessThan(ciclo.indexOf('await tocarLembrete()'));
    // Nada parado: não toca.
    expect(ciclo).toContain('if (agora.total === 0) {');
  });

  it('a hora de tocar é da regra pura', () => {
    expect(CODIGO).toContain('estaNaHoraDoAviso(ultimo(), Date.now())');
  });

  /** Três abas abertas não tocam três vezes: a que avisa grava, as outras só mostram o cartão. */
  it('um som por pessoa, não por aba', () => {
    expect(CODIGO).toContain("locks.request('lembrete-sonoro', { ifAvailable: true }");
    expect(CODIGO).toContain("window.addEventListener('storage', aoMudarOCarimbo);");
    expect(CODIGO).toContain('const chaveDoCarimbo = (usuarioId: string) => `lembrete-sonoro:${usuarioId}`;');
  });

  /** O pedido: só se repete "até que de fato ele feche a atividade". O X fecha o cartão, não o aviso. */
  it('não há como silenciar — só resolver', () => {
    // `\bmute\b` e não `mute`: a classe `text-muted-foreground` é cor, não botão.
    const SILENCIAR = /silenci|\bmudo\b|\bmute\b|\.muted\s*=/i;
    expect('<button onClick={() => setMute(true)}>').not.toMatch(SILENCIAR); // camelCase não tem fronteira…
    expect('audio.muted = true').toMatch(SILENCIAR);
    expect('Silenciar por 1 hora').toMatch(SILENCIAR);
    expect('className="text-muted-foreground"').not.toMatch(SILENCIAR);
    expect(CODIGO).not.toMatch(SILENCIAR);
    expect(CODIGO).not.toMatch(/set(Mute|Mudo|Silenc)/);
    expect(CODIGO).toContain('aria-label="Fechar até o próximo aviso"');
  });
});

describe('apenas dentro do sistema', () => {
  /** Nada de notificação do Windows ou do celular, nem pedido de permissão. */
  it('não usa notificação do aparelho', () => {
    for (const fonte of [CODIGO, semComentarios(ler('../lib/som-do-lembrete.ts')), semComentarios(ler('../lib/lembrete-sonoro.ts'))]) {
      expect(fonte).not.toMatch(/\bNotification\b|serviceWorker|PushManager|showNotification|requestPermission/);
    }
  });

  /** O cartão fica abaixo dos diálogos e gavetas (z-50): não cobre quem está preenchendo um formulário. */
  it('não cobre diálogo', () => {
    expect(CODIGO).toMatch(/'fixed [^']*z-40 /);
    expect(CODIGO).not.toMatch(/z-50|z-\[/);
  });

  it('chega como alerta, com título, e cada linha leva ao item', () => {
    expect(CODIGO).toContain('role="alert"');
    expect(CODIGO).toContain('aria-labelledby="lembrete-sonoro-titulo"');
    expect(CODIGO).toContain('href={item.href}');
  });
});
