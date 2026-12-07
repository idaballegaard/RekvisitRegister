import { ObjectId } from 'mongodb'
import { getDatabase } from '../config/database.ts'
import type { ProjectDocument } from '../models/project.model.ts'

export class AssociationProjectsError extends Error {}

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
  return projects.map((project) => {
    if (!(project._id instanceof ObjectId) || typeof project.name !== 'string' || !project.name.trim()
      || !(project.startDate instanceof Date) || !Number.isFinite(project.startDate.getTime())
      || !(project.endDate instanceof Date) || !Number.isFinite(project.endDate.getTime())
      || !/^\d{4}-/.test(project.startDate.toISOString()) || !/^\d{4}-/.test(project.endDate.toISOString())
      || project.startDate > project.endDate || !['Aktivt', 'Afsluttet'].includes(project.status)) {
      throw new AssociationProjectsError('Et eller flere projekter indeholder ugyldige oplysninger.')
    }
    return {
      id: project._id.toHexString(),
      name: project.name,
      startDate: project.startDate.toISOString().slice(0, 10),
      endDate: project.endDate.toISOString().slice(0, 10),
      status: project.status,
    }
  })
}
