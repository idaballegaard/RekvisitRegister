import { MongoServerError, ObjectId, type ClientSession } from 'mongodb'
import { getDatabase, withTransaction } from '../config/database.ts'
import type { ProjectPropDocument } from '../models/project-prop.model.ts'
import type { PropDocument } from '../models/prop.model.ts'
import type { ProjectDocument } from '../models/project.model.ts'
import type { ReservationDocument } from '../models/reservation.model.ts'
import { createReservation, findOverlappingReservation, lockPropForReservation } from '../repositories/reservation.repository.ts'
import { findOverlappingApprovedLoan } from '../repositories/loan.repository.ts'
import { PropUnavailableError, ReservationConflictError } from './reservation.service.ts'
import { AssociationProjectsError, ProjectNotFoundError } from './project.service.ts'

export class ProjectPropNotFoundError extends Error {}
export class ProjectPropConflictError extends Error {}
export class InvalidProjectPropInputError extends Error {}

function ids(associationId: string, projectId: string) {
  if (!/^[a-f\d]{24}$/i.test(associationId)) throw new AssociationProjectsError('Forenings-id’et er ugyldigt.')
  if (!/^[a-f\d]{24}$/i.test(projectId)) throw new ProjectNotFoundError('Projektet blev ikke fundet.')
  return { associationId: new ObjectId(associationId), projectId: new ObjectId(projectId) }
}

export function validateProjectPropInput(input: unknown): ObjectId {
  if (typeof input !== 'object' || input === null || Array.isArray(input)
    || !('propId' in input) || typeof input.propId !== 'string' || !/^[a-f\d]{24}$/i.test(input.propId)) {
    throw new InvalidProjectPropInputError('Vælg en gyldig rekvisit.')
  }
  return new ObjectId(input.propId)
}

export async function getProjectProps(associationId: string, projectId: string) {
  const parsed = ids(associationId, projectId)
  return withTransaction(async (database, session) => {
    if (!await database.collection('projects').findOne({ _id: parsed.projectId, associationId: parsed.associationId }, { session })) {
      throw new ProjectNotFoundError('Projektet blev ikke fundet.')
    }
    const links = await database.collection<ProjectPropDocument>('projectProps')
      .find({ projectId: parsed.projectId, associationId: parsed.associationId }, { session }).sort({ addedAt: 1, _id: 1 }).toArray()
    if (links.some((link) => !(link.propId instanceof ObjectId)
      || (link.deletedPropName !== undefined && (typeof link.deletedPropName !== 'string' || !link.deletedPropName.trim())))) {
      throw new AssociationProjectsError('Projektets rekvisitliste indeholder ugyldige oplysninger.')
    }
    const props = await database.collection<PropDocument>('prop')
      .find({ _id: { $in: links.filter((link) => link.deletedPropName === undefined).map((link) => link.propId) }, associationId: parsed.associationId }, { session })
      .project<{ _id: ObjectId, name: unknown, description: unknown, imageIds?: unknown }>({ name: 1, description: 1, imageIds: 1 }).toArray()
    const byId = new Map(props.map((prop) => [prop._id.toHexString(), prop]))
    const reservations = await database.collection<ReservationDocument>('reservation')
      .find({ associationId: parsed.associationId, projectId: parsed.projectId }, { session }).toArray()
    const byProp = new Map(reservations.map((reservation) => [reservation.propId.toHexString(), reservation]))
    return links.map((link) => {
      const propId = link.propId.toHexString()
      if (link.deletedPropName !== undefined) return { propId, name: link.deletedPropName, deleted: true as const }
      const prop = byId.get(propId)
      const name = prop?.name
      if (typeof name !== 'string' || !name.trim()) throw new AssociationProjectsError('En rekvisit på projektlisten kunne ikke findes eller har et ugyldigt navn.')
      if (typeof prop?.description !== 'string' || (prop.imageIds !== undefined
        && (!Array.isArray(prop.imageIds) || !prop.imageIds.every((id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id))))) {
        throw new AssociationProjectsError('En rekvisit på projektlisten har ugyldige oplysninger.')
      }
      const reservation = byProp.get(propId)
      if (reservation && (!(reservation.startDate instanceof Date) || !Number.isFinite(reservation.startDate.getTime())
        || !(reservation.endDate instanceof Date) || !Number.isFinite(reservation.endDate.getTime()) || reservation.startDate > reservation.endDate)) {
        throw new AssociationProjectsError('Projektets reservation indeholder ugyldige datoer.')
      }
      return { propId, name, deleted: false as const, description: prop.description,
        ...(prop.imageIds?.[0] ? { imageId: prop.imageIds[0] } : {}),
        ...(reservation ? { reservation: { id: reservation._id.toHexString(), startDate: reservation.startDate.toISOString().slice(0, 10), endDate: reservation.endDate.toISOString().slice(0, 10) } } : {}) }
    })
  })
}

export async function addProjectProp(associationId: string, projectId: string, propId: ObjectId): Promise<void> {
  const parsed = ids(associationId, projectId)
  try {
    await withTransaction(async (database, session) => {
      if (!await database.collection('projects').findOne({ _id: parsed.projectId, associationId: parsed.associationId }, { session })) {
        throw new ProjectNotFoundError('Projektet blev ikke fundet.')
      }
      const prop = await database.collection<PropDocument>('prop').findOneAndUpdate(
        { _id: propId, associationId: parsed.associationId },
        { $inc: { projectListRevision: 1 } }, { session, returnDocument: 'after' },
      )
      if (!prop) throw new ProjectPropNotFoundError('Rekvisitten blev ikke fundet.')
      if (typeof prop.name !== 'string' || !prop.name.trim()) throw new AssociationProjectsError('Rekvisittens navn er ugyldigt.')
      await database.collection<ProjectPropDocument>('projectProps').insertOne({
        ...parsed, propId, addedAt: new Date(),
      }, { session })
    })
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      throw new ProjectPropConflictError('Rekvisitten er allerede på projektlisten.')
    }
    throw error
  }
}

export async function removeProjectProp(associationId: string, projectId: string, propId: string): Promise<void> {
  const parsed = ids(associationId, projectId)
  if (!/^[a-f\d]{24}$/i.test(propId)) throw new ProjectPropNotFoundError('Rekvisitten blev ikke fundet på projektlisten.')
  await withTransaction(async (database, session) => {
    const project = await database.collection<ProjectDocument>('projects').findOneAndUpdate(
      { _id: parsed.projectId, associationId: parsed.associationId },
      { $inc: { projectReservationRevision: 1 } }, { session },
    )
    if (!project) throw new ProjectNotFoundError('Projektet blev ikke fundet.')
    const id = new ObjectId(propId)
    const result = await database.collection<ProjectPropDocument>('projectProps')
      .deleteOne({ ...parsed, propId: id }, { session })
    if (result.deletedCount !== 1) throw new ProjectPropNotFoundError('Rekvisitten blev ikke fundet på projektlisten.')
    await database.collection<ReservationDocument>('reservation')
      .deleteMany({ ...parsed, propId: id }, { session })
  })
}

export async function reserveProjectProp(associationId: string, projectId: string, propId: string, userId: string): Promise<void> {
  const parsed = ids(associationId, projectId)
  if (!/^[a-f\d]{24}$/i.test(propId)) throw new ProjectPropNotFoundError('Rekvisitten blev ikke fundet på projektlisten.')
  const id = new ObjectId(propId)
  try {
    await withTransaction(async (database, session) => {
      const project = await database.collection<ProjectDocument>('projects').findOneAndUpdate(
        { _id: parsed.projectId, associationId: parsed.associationId },
        { $inc: { projectReservationRevision: 1 } }, { session, returnDocument: 'after' },
      )
      if (!project) throw new ProjectNotFoundError('Projektet blev ikke fundet.')
      if (project.status !== 'Aktivt') throw new ReservationConflictError('Kun aktive projekter kan få nye reservationer.')
      if (!(project.startDate instanceof Date) || !Number.isFinite(project.startDate.getTime())
        || !(project.endDate instanceof Date) || !Number.isFinite(project.endDate.getTime()) || project.startDate > project.endDate) {
        throw new AssociationProjectsError('Projektets periode er ugyldig.')
      }
      const link = await database.collection<ProjectPropDocument>('projectProps').findOneAndUpdate(
        { ...parsed, propId: id, deletedPropName: { $exists: false } },
        { $inc: { reservationRevision: 1 } }, { session },
      )
      if (!link) throw new ProjectPropNotFoundError('Rekvisitten blev ikke fundet på projektlisten.')
      const status = await lockPropForReservation(parsed.associationId, id, session)
      if (status === 'not-found') throw new ProjectPropNotFoundError('Rekvisitten blev ikke fundet.')
      if (status === 'unavailable') throw new PropUnavailableError()
      if (await findOverlappingReservation(parsed.associationId, id, project.startDate, project.endDate, session)) {
        throw new ReservationConflictError('Rekvisitten er allerede reserveret i projektperioden.')
      }
      if (await findOverlappingApprovedLoan(id, project.startDate, project.endDate, session)) {
        throw new ReservationConflictError('Rekvisitten er allerede udlånt i projektperioden.')
      }
      await createReservation({ associationId: parsed.associationId, projectId: parsed.projectId,
        propId: id, startDate: project.startDate, endDate: project.endDate, createdByUserId: userId, createdAt: new Date() }, session)
    })
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) throw new ReservationConflictError('Rekvisitten er allerede reserveret til projektet.')
    throw error
  }
}

export async function preserveProjectPropName(associationId: ObjectId, propId: ObjectId, name: string, session: ClientSession): Promise<void> {
  await getDatabase().collection<ProjectPropDocument>('projectProps').updateMany(
    { associationId, propId, deletedPropName: { $exists: false } },
    { $set: { deletedPropName: name } }, { session },
  )
}
