import { MongoServerError, ObjectId, type ClientSession } from 'mongodb'
import { getDatabase, withTransaction } from '../config/database.ts'
import type { ProjectPropDocument } from '../models/project-prop.model.ts'
import type { PropDocument } from '../models/prop.model.ts'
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
      return { propId, name, deleted: false as const, description: prop.description, ...(prop.imageIds?.[0] ? { imageId: prop.imageIds[0] } : {}) }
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
  const database = getDatabase()
  if (!await database.collection('projects').findOne({ _id: parsed.projectId, associationId: parsed.associationId })) {
    throw new ProjectNotFoundError('Projektet blev ikke fundet.')
  }
  const result = await database.collection<ProjectPropDocument>('projectProps')
    .deleteOne({ ...parsed, propId: new ObjectId(propId) })
  if (result.deletedCount !== 1) throw new ProjectPropNotFoundError('Rekvisitten blev ikke fundet på projektlisten.')
}

export async function preserveProjectPropName(associationId: ObjectId, propId: ObjectId, name: string, session: ClientSession): Promise<void> {
  await getDatabase().collection<ProjectPropDocument>('projectProps').updateMany(
    { associationId, propId, deletedPropName: { $exists: false } },
    { $set: { deletedPropName: name } }, { session },
  )
}
