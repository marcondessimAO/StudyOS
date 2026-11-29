import { Prisma } from "@prisma/client";

/** Violação de unicidade (ex.: nome de matéria repetido, coleta duplicada de missão). */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/** Registro alvo de update/delete não existe. */
export function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025";
}
