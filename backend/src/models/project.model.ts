import type { ObjectId } from 'mongodb'

export interface ProjectDocument {
  name: string
  associationId: ObjectId
  startDate: Date
  endDate: Date
  status: 'Aktivt' | 'Afsluttet'
  projectReservationRevision?: number
}

export interface NewProjectDocument extends ProjectDocument {
  description: string
  createdBy: ObjectId
  createdAt: Date
}
