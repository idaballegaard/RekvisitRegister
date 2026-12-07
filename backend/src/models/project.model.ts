import type { ObjectId } from 'mongodb'

export interface ProjectDocument {
  name: string
  associationId: ObjectId
  startDate: Date
  endDate: Date
  status: 'Aktivt' | 'Afsluttet'
}
