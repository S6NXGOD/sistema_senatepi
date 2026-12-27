import { ImageService, StorageService } from '@core/infra';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { FormulariosService } from './formularios.service';

/**
 * UM BANCO DE MENTIRA, só com o que `FormulariosService` usa — para o teste
 * perguntar "quantas pessoas couberam?" em vez de "o prisma foi chamado com X?".
 * O que só o Postgres responde (a fila da última vaga) é conferido nele.
 */
type Linha = Record<string, unknown>;

const repetido = () => new Prisma.PrismaClientKnownRequestError('repetido', { code: 'P2002', clientVersion: 'teste' });
const igual = (a: unknown, b: unknown) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b);

function casa(linha: Linha, where: Linha = {}): boolean {
  return Object.entries(where).every(([campo, quer]) => {
    const tem = linha[campo] ?? null;
    if (campo === 'OR') return (quer as Linha[]).some((w) => casa(linha, w));
    if (quer === undefined) return true;
    if (quer === null || typeof quer !== 'object' || quer instanceof Date) return igual(tem, quer);
    const q = quer as { not?: unknown; in?: unknown[]; startsWith?: string; array_contains?: Linha[] };
    if ('not' in q) return !igual(tem, q.not);
    if (q.in) return q.in.includes(tem);
    if (q.startsWith !== undefined) return String(tem).startsWith(q.startsWith);
    if (q.array_contains) return q.array_contains.every((x) => (tem as Linha[]).some((r) => casa(r, x)));
    throw new Error(`O banco de teste não conhece este filtro: ${campo} ${JSON.stringify(quer)}`);
  });
}

export function montar() {
  const formularios: Linha[] = [];
  const respostas: Linha[] = [];
  const usuarios: Linha[] = [{ id: 'u1', nome: 'Ana Souza Lima', nomeExibicao: 'Ana' }];
  const registros: Linha[] = [];
  const travas: string[] = [];
  const arquivos = new Map<string, Buffer>();
  let relogio = Date.parse('2027-01-02T12:00:00Z');
  const agora = () => new Date((relogio += 1000));

  const tabela = (linhas: Linha[], padrao: () => Linha, unicos: string[][]) => ({
    findUnique: async ({ where }: { where: Linha }) => {
      const composto = where.formularioId_envioId as Linha | undefined;
      const achada = linhas.find((l) => casa(l, composto ?? where));
      return achada ? { ...achada } : null;
    },
    findUniqueOrThrow: async ({ where }: { where: Linha }) => ({ ...linhas.find((l) => casa(l, where))! }),
    findFirst: async ({ where }: { where: Linha }) => linhas.find((l) => casa(l, where)) ?? null,
    findMany: async ({ where, orderBy }: { where?: Linha; orderBy?: { createdAt: 'asc' | 'desc' } } = {}) => {
      const saida = linhas.filter((l) => casa(l, where)).map((l) => ({ ...l }));
      if (orderBy) saida.sort((a, b) => (Number(a.createdAt) - Number(b.createdAt)) * (orderBy.createdAt === 'asc' ? 1 : -1));
      return saida;
    },
    count: async ({ where }: { where?: Linha } = {}) => linhas.filter((l) => casa(l, where)).length,
    create: async ({ data }: { data: Linha }) => {
      if (unicos.some((campos) => linhas.some((l) => campos.every((c) => igual(l[c], data[c]))))) throw repetido();
      const nova = { ...padrao(), ...data };
      linhas.push(nova);
      return { ...nova };
    },
    update: async ({ where, data }: { where: Linha; data: Linha }) => Object.assign(linhas.find((l) => casa(l, where))!, data, { updatedAt: agora() }),
    updateMany: async ({ where, data }: { where: Linha; data: Linha }) => {
      const alvo = linhas.filter((l) => casa(l, where));
      for (const l of alvo) {
        if (unicos.some((campos) => campos.every((c) => c in data) && linhas.some((o) => o !== l && campos.every((c) => igual(o[c], data[c]))))) throw repetido();
        Object.assign(l, data, { updatedAt: agora() });
      }
      return { count: alvo.length };
    },
    delete: async ({ where }: { where: Linha }) => {
      const [apagada] = linhas.splice(linhas.findIndex((l) => casa(l, where)), 1);
      for (let i = respostas.length - 1; i >= 0; i--) if (respostas[i].formularioId === apagada.id) respostas.splice(i, 1);
      return apagada;
    },
    aggregate: async ({ where }: { where: Linha }) => ({
      _sum: { pessoas: linhas.filter((l) => casa(l, where)).reduce((n, l) => n + Number(l.pessoas), 0) || null },
    }),
    groupBy: async ({ where }: { where: Linha }) => {
      const grupos = new Map<string, Linha[]>();
      for (const l of linhas.filter((x) => casa(x, where))) {
        const chave = `${l.formularioId}|${l.vai}`;
        grupos.set(chave, [...(grupos.get(chave) ?? []), l]);
      }
      return [...grupos.values()].map((g) => ({
        formularioId: g[0].formularioId,
        vai: g[0].vai,
        _count: { _all: g.length },
        _sum: { pessoas: g.reduce((n, l) => n + Number(l.pessoas), 0) },
        _max: { createdAt: new Date(Math.max(...g.map((l) => Number(l.createdAt)))) },
      }));
    },
  });

  let n = 0;
  const prisma: Linha = {
    formulario: tabela(
      formularios,
      () => ({ id: `f${++n}`, status: 'RASCUNHO', createdAt: agora(), updatedAt: agora(), criadoPor: null, limite: null, encerraEm: null }),
      [['slug']],
    ),
    formularioResposta: tabela(respostas, () => ({ id: `r${++n}`, createdAt: agora(), descartadaEm: null, descartadaPor: null, descarteMotivo: null }), [
      ['formularioId', 'envioId'],
    ]),
    user: tabela(usuarios, () => ({}), []),
    $executeRaw: async (_sql: TemplateStringsArray, ...valores: unknown[]) => void travas.push(String(valores[0])),
  };
  prisma.$transaction = (faz: (tx: unknown) => Promise<unknown>) => faz(prisma);

  const storage = {
    upload: async (k: string, b: Buffer) => void arquivos.set(k, b),
    getBuffer: async (k: string) => arquivos.get(k) ?? null,
    delete: async (k: string) => void arquivos.delete(k),
    getSignedUrl: async (k: string) => `https://arquivos.exemplo/${k}?exp=1&sig=x`,
  } as unknown as StorageService;
  const audit = { registrar: async (r: Linha) => void registros.push(r) } as unknown as AuditService;

  return {
    service: new FormulariosService(prisma as unknown as PrismaService, audit, new ImageService(storage), storage),
    formularios,
    respostas,
    registros,
    travas,
    arquivos,
    prisma,
  };
}
