import type { PrismaClient } from "@prisma/client";
import { ApiError } from "../http";
import { recomputeProfile } from "../profile";
import type { SubjectCreateInput, SubjectPatchInput } from "../validation";
import { isRecordNotFound, isUniqueViolation } from "./prisma-errors";

export interface SubjectDto {
  id: number;
  name: string;
  color: string;
  weeklyGoal: number;
}

const SUBJECT_SELECT = { id: true, name: true, color: true, weeklyGoal: true } as const;

const notFound = () => new ApiError(404, "not_found", "Matéria não encontrada.");
const duplicateName = () => new ApiError(409, "conflict", "Já existe uma matéria com esse nome.");

export function listSubjects(db: PrismaClient): Promise<SubjectDto[]> {
  return db.subject.findMany({ select: SUBJECT_SELECT, orderBy: { id: "asc" } });
}

export async function createSubject(db: PrismaClient, input: SubjectCreateInput): Promise<SubjectDto> {
  try {
    return await db.subject.create({ data: input, select: SUBJECT_SELECT });
  } catch (error) {
    if (isUniqueViolation(error)) throw duplicateName();
    throw error;
  }
}

export async function updateSubject(
  db: PrismaClient,
  id: number,
  patch: SubjectPatchInput,
): Promise<SubjectDto> {
  try {
    return await db.subject.update({ where: { id }, data: patch, select: SUBJECT_SELECT });
  } catch (error) {
    if (isRecordNotFound(error)) throw notFound();
    if (isUniqueViolation(error)) throw duplicateName();
    throw error;
  }
}

/** Exclui a matéria e suas sessões (onDelete: Cascade) e recalcula o perfil, tudo numa transação. */
export async function deleteSubject(db: PrismaClient, id: number): Promise<void> {
  await db.$transaction(async (tx) => {
    const { count } = await tx.subject.deleteMany({ where: { id } });
    if (count === 0) throw notFound();
    await recomputeProfile(tx);
  });
}
