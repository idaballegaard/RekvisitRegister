import { ObjectId, type WithId } from 'mongodb'
import { getDatabase, withTransaction } from '../config/database.ts'
import type { NewProjectDocument, ProjectDocument } from '../models/project.model.ts'
import type { ReservationDocument } from '../models/reservation.model.ts'
import { findOverlappingReservation, lockPropForReservation } from '../repositories/reservation.repository.ts'
import { findOverlappingApprovedLoan } from '../repositories/loan.repository.ts'

export class AssociationProjectsError extends Error {}
export class InvalidProjectInputError extends Error {}
export class ProjectNotFoundError extends Error {}
export class ProjectStatusConflictError extends Error {}
export class ProjectReservationConflictError extends Error {}

interface ProjectInput {
  name: string
  description: string
  startDate: string
  endDate: string
}

function isDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function validateProjectInput(input: unknown): ProjectInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new InvalidProjectInputError('Angiv gyldige projektoplysninger.')
  }
  const value = input as Record<string, unknown>
  if (typeof value.name !== 'string' || !value.name.trim() || value.name.trim().length > 120) {
    throw new InvalidProjectInputError('Angiv et projektnavn på højst 120 tegn.')
  }
  if (typeof value.description !== 'string' || value.description.length > 2000) {
    throw new InvalidProjectInputError('Beskrivelsen skal være tekst på højst 2000 tegn.')
  }
  if (!isDateOnly(value.startDate) || !isDateOnly(value.endDate)) {
    throw new InvalidProjectInputError('Angiv en gyldig start- og slutdato.')
  }
  if (value.startDate > value.endDate) {
    throw new InvalidProjectInputError('Slutdatoen skal være samme dag som eller efter startdatoen.')
  }
  return { name: value.name.trim(), description: value.description.trim(), startDate: value.startDate, endDate: value.endDate }
}

export async function createAssociationProject(associationId: string, userId: string, input: ProjectInput) {
  if (!/^[a-f\d]{24}$/i.test(associationId) || !/^[a-f\d]{24}$/i.test(userId)) {
    throw new AssociationProjectsError('Brugerens forenings-id eller bruger-id er ugyldigt.')
  }
  const document: NewProjectDocument = {
    name: input.name,
    description: input.description,
    associationId: new ObjectId(associationId),
    createdBy: new ObjectId(userId),
    createdAt: new Date(),
    startDate: new Date(`${input.startDate}T00:00:00.000Z`),
    endDate: new Date(`${input.endDate}T00:00:00.000Z`),
    status: 'Aktivt',
  }
  const result = await getDatabase().collection<NewProjectDocument>('projects').insertOne(document)
  return { id: result.insertedId.toHexString(), name: document.name, startDate: input.startDate, endDate: input.endDate, status: document.status }
}

function projectFilter(associationId: string, projectId: string) {
  if (!/^[a-f\d]{24}$/i.test(associationId)) throw new AssociationProjectsError('Forenings-id’et er ugyldigt.')
  if (!/^[a-f\d]{24}$/i.test(projectId)) throw new ProjectNotFoundError('Projektet blev ikke fundet.')
  return { _id: new ObjectId(projectId), associationId: new ObjectId(associationId) }
}

export async function completeAssociationProject(associationId: string, projectId: string): Promise<void> {
  return changeProjectStatus(associationId, projectId, 'Aktivt', 'Afsluttet')
}

export async function reactivateAssociationProject(associationId: string, projectId: string): Promise<void> {
  return changeProjectStatus(associationId, projectId, 'Afsluttet', 'Aktivt')
}

async function changeProjectStatus(associationId: string, projectId: string, from: ProjectDocument['status'], to: ProjectDocument['status']): Promise<void> {
  const filter = projectFilter(associationId, projectId)
  const collection = getDatabase().collection<ProjectDocument>('projects')
  const result = await collection.updateOne({ ...filter, status: from }, { $set: { status: to } })
  if (result.matchedCount === 1) return
  const project = await collection.findOne(filter, { projection: { status: 1 } })
  if (!project) throw new ProjectNotFoundError('Projektet blev ikke fundet.')
  if (project.status === to) throw new ProjectStatusConflictError(to === 'Aktivt' ? 'Projektet er allerede aktivt.' : 'Projektet er allerede afsluttet.')
  throw new AssociationProjectsError('Projektets status er ugyldig.')
}

function mapProject(project: WithId<ProjectDocument>) {
  if (!(project._id instanceof ObjectId) || typeof project.name !== 'string' || !project.name.trim()
    || !(project.startDate instanceof Date) || !Number.isFinite(project.startDate.getTime())
    || !(project.endDate instanceof Date) || !Number.isFinite(project.endDate.getTime())
    || !/^\d{4}-/.test(project.startDate.toISOString()) || !/^\d{4}-/.test(project.endDate.toISOString())
    || project.startDate > project.endDate || !['Aktivt', 'Afsluttet'].includes(project.status)) {
    throw new AssociationProjectsError('Et eller flere projekter indeholder ugyldige oplysninger.')
  }
  return {
    id: project._id.toHexString(), name: project.name,
    startDate: project.startDate.toISOString().slice(0, 10),
    endDate: project.endDate.toISOString().slice(0, 10), status: project.status,
  }
}

export async function getAssociationProject(associationId: string, projectId: string) {
  const project = await getDatabase().collection<NewProjectDocument>('projects').findOne(projectFilter(associationId, projectId))
  if (!project) throw new ProjectNotFoundError('Projektet blev ikke fundet.')
  if (typeof project.description !== 'string' || project.description.length > 2000) {
    throw new AssociationProjectsError('Projektets beskrivelse er ugyldig.')
  }
  return { ...mapProject(project), description: project.description }
}

export async function updateAssociationProject(associationId: string, projectId: string, input: ProjectInput) {
  const filter = projectFilter(associationId, projectId)
  return withTransaction(async (database, session) => {
    const collection = database.collection<NewProjectDocument>('projects')
    const startDate = new Date(`${input.startDate}T00:00:00.000Z`)
    const endDate = new Date(`${input.endDate}T00:00:00.000Z`)
    const previous = await collection.findOneAndUpdate(
      { ...filter, status: { $in: ['Aktivt', 'Afsluttet'] } },
      { $set: { name: input.name, description: input.description, startDate, endDate } },
      { session, returnDocument: 'before' },
    )
    if (!previous) {
      if (await collection.findOne(filter, { session, projection: { _id: 1 } })) {
        throw new AssociationProjectsError('Projektets status er ugyldig.')
      }
      throw new ProjectNotFoundError('Projektet blev ikke fundet.')
    }
    if (!(previous.startDate instanceof Date) || !(previous.endDate instanceof Date)
      || previous.startDate.getTime() !== startDate.getTime() || previous.endDate.getTime() !== endDate.getTime()) {
      const reservations = database.collection<ReservationDocument>('reservation')
      const linked = await reservations.find({ associationId: filter.associationId, projectId: filter._id }, { session }).sort({ propId: 1 }).toArray()
      for (const reservation of linked) {
        if (!(reservation.propId instanceof ObjectId)) throw new AssociationProjectsError('Projektets reservation indeholder ugyldige oplysninger.')
        const status = await lockPropForReservation(filter.associationId, reservation.propId, session)
        if (status !== 'available'
          || await findOverlappingReservation(filter.associationId, reservation.propId, startDate, endDate, session, reservation._id)
          || await findOverlappingApprovedLoan(reservation.propId, startDate, endDate, session)) {
          throw new ProjectReservationConflictError('Projektperioden kan ikke ændres, fordi en reserveret rekvisit ikke er ledig i den nye periode.')
        }
        await reservations.updateOne({ _id: reservation._id }, { $set: { startDate, endDate } }, { session })
      }
    }
    return { ...mapProject({ ...previous, name: input.name, startDate, endDate }), description: input.description }
  })
}

export async function getAssociationProjects(associationId: string): Promise<Array<{
  id: string
  name: string
  startDate: string
  endDate: string
  status: ProjectDocument['status']
}>> {
  if (!/^[a-f\d]{24}$/i.test(associationId)) {
    throw new AssociationProjectsError('Forenings-id’et er ugyldigt.')
  }
  const projects = await getDatabase().collection<ProjectDocument>('projects')
    .find({ associationId: new ObjectId(associationId) })
    .sort({ startDate: 1, _id: 1 })
    .toArray()
  return projects.map(mapProject)
}
