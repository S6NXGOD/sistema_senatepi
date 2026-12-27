import { ColoniaService } from './colonia.service';
import { ColoniaTemporadasService } from './colonia-temporadas.service';

/**
 * JANEIRO DE 2027 COMO ESTÁ NO AR, sobre um banco em memória — para os testes
 * rodarem o SERVIÇO de verdade: ler o fonte e achar a palavra não provaria que
 * a regra vale. O banco cobra o mesmo que os índices da produção cobram (uma
 * reserva por quarto, uma vaga por CPF) e desfaz a transação que falha, para a
 * recusa não deixar rastro. Fora do build (`exclude` do tsconfig).
 */

// ---------------------------------------------------------------------------
// O banco em memória
// ---------------------------------------------------------------------------

export type Linha = Record<string, any>;
type Tabela = 'temporadas' | 'lotes' | 'quartos' | 'reservas' | 'inscricoes' | 'usuarios' | 'filiados';

export class Banco {
  t: Record<Tabela, Linha[]> = { temporadas: [], lotes: [], quartos: [], reservas: [], inscricoes: [], usuarios: [], filiados: [] };
  travas: string[] = [];
  auditoria: Linha[] = [];
  private seq = 0;

  private relacoes: Partial<Record<Tabela, Record<string, { tabela: Tabela; de: (l: Linha) => Linha | Linha[] | null }>>> = {
    lotes: {
      quartos: { tabela: 'quartos', de: (l) => this.t.quartos.filter((q) => q.loteId === l.id) },
      temporada: { tabela: 'temporadas', de: (l) => this.t.temporadas.find((x) => x.id === l.temporadaId) ?? null },
    },
    quartos: {
      lote: { tabela: 'lotes', de: (q) => this.t.lotes.find((l) => l.id === q.loteId) ?? null },
      reservas: { tabela: 'reservas', de: (q) => this.t.reservas.filter((r) => r.quartoId === q.id) },
    },
    reservas: {
      quarto: { tabela: 'quartos', de: (r) => this.t.quartos.find((q) => q.id === r.quartoId) ?? null },
      lote: { tabela: 'lotes', de: (r) => this.t.lotes.find((l) => l.id === r.loteId) ?? null },
    },
    inscricoes: { lote: { tabela: 'lotes', de: (i) => this.t.lotes.find((l) => l.id === i.loteId) ?? null } },
  };

  private casa(tabela: Tabela, l: Linha, where?: Linha): boolean {
    return Object.entries(where ?? {}).every(([k, v]) => {
      if (v === undefined) return true;
      if (k === 'OR') return (v as Linha[]).some((w) => this.casa(tabela, l, w));
      const rel = this.relacoes[tabela]?.[k];
      if (rel) {
        const alvo = rel.de(l);
        if (Array.isArray(alvo)) {
          if ('none' in v) return !alvo.some((x) => this.casa(rel.tabela, x, v.none));
          throw new Error(`filtro de lista não suportado: ${k}`);
        }
        return !!alvo && this.casa(rel.tabela, alvo, v);
      }
      const valor = l[k] ?? null;
      if (v !== null && typeof v === 'object' && !(v instanceof Date)) {
        if ('in' in v) return v.in.includes(valor);
        if ('not' in v) return valor !== v.not;
        if ('gte' in v) return valor >= v.gte;
        throw new Error(`filtro não suportado: ${k} ${JSON.stringify(v)}`);
      }
      return valor === v;
    });
  }

  private ordenar(linhas: Linha[], tabela: Tabela, orderBy?: Linha): Linha[] {
    if (!orderBy) return linhas;
    const [campo, sentido] = Object.entries(orderBy)[0];
    const valor = (l: Linha) => {
      const rel = this.relacoes[tabela]?.[campo];
      return rel ? (rel.de(l) as Linha)[Object.keys(sentido)[0]] : l[campo];
    };
    const sinal = (typeof sentido === 'string' ? sentido : Object.values(sentido as Linha)[0]) === 'desc' ? -1 : 1;
    return [...linhas].sort((a, b) => (valor(a) < valor(b) ? -1 : valor(a) > valor(b) ? 1 : 0) * sinal);
  }

  /**
   * A linha com as relações pedidas — e o `where` de dentro do `include`, que é
   * onde a vitrine tira o guardado. Com `select`, SÓ o que foi pedido: campo
   * esquecido no select tem de faltar aqui como falta na produção.
   */
  private projetar(tabela: Tabela, l: Linha, args?: Linha): Linha {
    const saida: Linha = args?.select ? Object.fromEntries(Object.entries(l).filter(([k]) => args.select[k])) : { ...l };
    if (args?.include?._count) saida._count = { lotes: this.t.lotes.filter((x) => x.temporadaId === l.id).length };
    for (const [k, pedido] of Object.entries({ ...args?.include, ...args?.select })) {
      const rel = this.relacoes[tabela]?.[k];
      if (!rel || !pedido) continue;
      const alvo = rel.de(l);
      const sub = pedido === true ? undefined : (pedido as Linha);
      saida[k] = Array.isArray(alvo)
        ? this.ordenar(alvo.filter((x) => this.casa(rel.tabela, x, sub?.where)), rel.tabela, sub?.orderBy).map((x) => this.projetar(rel.tabela, x, sub))
        : alvo && this.projetar(rel.tabela, alvo, sub);
    }
    return saida;
  }

  /** Os índices únicos parciais da produção. */
  private conferirIndices() {
    const vivas = this.t.reservas.filter((r) => r.status === 'CONFIRMADA');
    const repete = (chaves: string[]) => new Set(chaves).size !== chaves.length;
    if (repete(vivas.map((r) => r.quartoId))) throw new Error('ux_colonia_reserva_vaga: duas reservas no mesmo quarto');
    if (repete(vivas.map((r) => `${r.temporadaId}:${r.cpf}`))) throw new Error('ux_colonia_reserva_cpf_temporada: duas vagas para o mesmo CPF');
  }

  private modelo(tabela: Tabela, padroes: () => Linha = () => ({})) {
    const achar = (args: Linha = {}) =>
      this.ordenar(this.t[tabela].filter((l) => this.casa(tabela, l, args.where)), tabela, args.orderBy).map((l) => this.projetar(tabela, l, args));
    const criar = (data: Linha) => {
      const l = { id: `${tabela}-${++this.seq}`, createdAt: new Date(1_800_000_000_000 + this.seq), ...padroes(), ...data };
      this.t[tabela].push(l);
      this.conferirIndices();
      return { ...l };
    };
    const mudar = (where: Linha, data: Linha) => {
      const alvos = this.t[tabela].filter((l) => this.casa(tabela, l, where));
      for (const l of alvos) Object.assign(l, Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)));
      this.conferirIndices();
      return alvos;
    };
    return {
      findMany: async (args?: Linha) => achar(args),
      findFirst: async (args?: Linha) => achar(args)[0] ?? null,
      findUnique: async (args: Linha) => achar(args)[0] ?? null,
      count: async (args?: Linha) => achar(args).length,
      create: async ({ data }: Linha) => criar(data),
      createMany: async ({ data }: Linha) => data.map(criar),
      update: async ({ where, data }: Linha) => {
        const [l] = mudar(where, data);
        if (!l) throw new Error(`update sem linha em ${tabela}`);
        return { ...l };
      },
      updateMany: async ({ where, data }: Linha) => ({ count: mudar(where, data).length }),
      deleteMany: async ({ where }: Linha) => {
        this.t[tabela] = this.t[tabela].filter((l) => !this.casa(tabela, l, where));
      },
      // Só o que a lista de campanhas pede: o primeiro check-in e o último check-out.
      aggregate: async ({ where, _min, _max }: Linha) => {
        const linhas = achar({ where });
        const ponta = (campos: Linha, conta: (...n: number[]) => number) =>
          Object.fromEntries(Object.keys(campos).map((c) => [c, linhas.length ? new Date(conta(...linhas.map((l) => +l[c]))) : null]));
        return { _min: ponta(_min, Math.min), _max: ponta(_max, Math.max) };
      },
      groupBy: async ({ by, where }: Linha) => {
        const grupos = new Map<string, number>();
        for (const l of achar({ where })) grupos.set(l[by[0]], (grupos.get(l[by[0]]) ?? 0) + 1);
        return [...grupos].map(([k, n]) => ({ [by[0]]: k, _count: { _all: n } }));
      },
    };
  }

  readonly prisma: Linha = {
    coloniaTemporada: this.modelo('temporadas', () => ({ status: 'INATIVA' })),
    coloniaLote: this.modelo('lotes', () => ({ soSorteio: false })),
    coloniaQuarto: this.modelo('quartos', () => ({ ativo: true, guardado: false, guardadoMotivo: null, guardadoEm: null, guardadoPor: null })),
    coloniaReserva: this.modelo('reservas', () => ({ status: 'CONFIRMADA', alocacaoManual: false })),
    coloniaSorteioInscricao: this.modelo('inscricoes', () => ({ status: 'INSCRITO', posicaoSuplente: null, reservaId: null, motivoSaida: null })),
    user: this.modelo('usuarios'),
    filiado: this.modelo('filiados'),
    $executeRaw: async (sql: TemplateStringsArray, ...valores: unknown[]) => {
      const texto = sql.join('?');
      if (texto.includes('pg_advisory_xact_lock')) this.travas.push(String(valores[0]));
      else if (texto.includes('"numero" + 100000')) for (const l of this.t.lotes) if (l.temporadaId === valores[0]) l.numero += 100000;
    },
    $queryRaw: async () => [],
    $transaction: async (fn: (tx: Linha) => Promise<unknown>) => {
      const antes = structuredClone(this.t);
      try {
        return await fn(this.prisma);
      } catch (e) {
        this.t = antes;
        throw e;
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Janeiro de 2027, como está no ar
// ---------------------------------------------------------------------------

export const TEM = ['Ar-condicionado', 'Wi-Fi', 'Banheiro privativo', 'Cozinha', 'Varanda', 'Churrasqueira', 'Suporte para rede'];
export const CTX = { ip: '10.0.0.1', userAgent: 'teste', userId: 'u-diretoria' };

/** Um CPF que existe, com os dígitos certos: o checkout recusa os outros. */
export function cpfDe(n: number): string {
  const base = String(n).padStart(9, '0');
  const digito = (d: string) => String((([...d].reduce((s, x, i) => s + Number(x) * (d.length + 1 - i), 0) * 10) % 11) % 10);
  return base + digito(base) + digito(base + digito(base));
}

/** Cada uma é uma pessoa: só o aniversário se repete (e isso não identifica ninguém). */
export const pessoa = (n: number) => ({
  nomeCompleto: `Pessoa ${n}`, cpf: cpfDe(n), telefone: `86999${String(n).padStart(6, '0')}`, coren: `${100000 + n}-ENF`, formacao: 'ENFERMEIRO',
  localTrabalho1: 'HGV', cidade: 'Teresina', estado: 'PI', aceiteTermoNoShow: true, consentimentoLgpd: true, dataNascimento: '1990-05-20',
}) as any;

/** 5 lotes × 6 quartos iguais: 1, 4 e 5 só de sorteio; o 2 esgotado; o 3 com os Quartos 1 a 3 tomados. */
export function janeiro2027() {
  const b = new Banco();
  b.t.temporadas.push({ id: 't', nome: 'Colônia de Janeiro 2027', slug: 'janeiro-2027', ano: 2027, status: 'ATIVA', unidadeNome: 'Quarto', formulario: null });
  b.t.usuarios.push({ id: 'u-diretoria', nome: 'Francisca das Chagas', nomeExibicao: 'Francisca' });
  for (let lote = 1; lote <= 5; lote++) {
    const soSorteio = [1, 4, 5].includes(lote);
    b.t.lotes.push({
      id: `l${lote}`, temporadaId: 't', numero: lote, soSorteio,
      dataInicio: new Date(Date.UTC(2027, 0, 20 + lote * 2, 17)), dataFim: new Date(Date.UTC(2027, 0, 22 + lote * 2, 15)),
    });
    for (let n = 1; n <= 6; n++)
      b.t.quartos.push({
        id: `l${lote}q${n}`, loteId: `l${lote}`, numero: n, climatizacao: 'AR_CONDICIONADO',
        modoReserva: soSorteio ? 'SORTEIO_OU_MANUAL' : 'RESERVA_DIRETA', ativo: true, tipo: 'Quarto', nome: `Quarto ${n}`,
        comodidades: TEM, capacidade: null, camas: null, detalhe: null,
        guardado: false, guardadoMotivo: null, guardadoEm: null, guardadoPor: null,
      });
  }
  const tomados = [...[1, 2, 3, 4, 5, 6].map((n) => `l2q${n}`), 'l3q1', 'l3q2', 'l3q3'];
  tomados.forEach((quartoId, i) =>
    b.t.reservas.push({
      id: `r${i + 1}`, temporadaId: 't', loteId: quartoId.slice(0, 2), quartoId, status: 'CONFIRMADA', origem: 'RESERVA_DIRETA',
      alocacaoManual: false, respostas: null, createdAt: new Date(), ...pessoa(100 + i),
      dataNascimento: new Date('1990-05-20'),
    }),
  );
  const audit = { registrar: async (l: Linha) => void b.auditoria.push(l) };
  const colonia = new ColoniaService(b.prisma as any, audit as any, { getSignedUrl: async () => 'x' } as any);
  const temporadas = new ColoniaTemporadasService(b.prisma as any, audit as any, {} as any, colonia);

  return {
    b, colonia, temporadas,
    quarto: (id: string) => b.t.quartos.find((q) => q.id === id)!,
    vivas: (loteId?: string) => b.t.reservas.filter((r) => r.status === 'CONFIRMADA' && (!loteId || r.loteId === loteId)),
    fila: (loteId: string, status = 'INSCRITO') => b.t.inscricoes.filter((i) => i.loteId === loteId && i.status === status),
    vitrine: async (lote: number) => (await colonia.disponibilidade('janeiro-2027')).lotes.find((l) => l.lote.numero === lote)!,
    painel: async (lote: number) => ((await colonia.painelAdmin('t')).lotes as Linha[]).find((l) => l.lote.numero === lote)! as { quartos: Linha[] },
    inscrever: async (loteId: string, ...quem: number[]) => {
      for (const n of quem) await colonia.entrarNoSorteio({ ...pessoa(n), slug: 'janeiro-2027', loteId }, CTX);
    },
    reservar: (quartoId: string, n: number) =>
      colonia.criarReservaDireta({ ...pessoa(n), slug: 'janeiro-2027', loteId: quartoId.slice(0, 2), quartoId }, CTX),
    alocar: (quartoId: string, n: number) => colonia.alocacaoManual({ ...pessoa(n), loteId: quartoId.slice(0, 2), quartoId }, CTX),
    guardar: (...quartoIds: string[]) => colonia.guardarQuartos({ quartoIds, motivo: 'Diretor de eventos' }, CTX),
  };
}

/** de(3, 4) → [3, 4, 5, 6]. */
export const de = (inicio: number, quantos: number) => Array.from({ length: quantos }, (_, i) => inicio + i);
