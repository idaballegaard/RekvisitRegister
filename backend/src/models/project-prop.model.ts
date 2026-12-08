import type { ObjectId } from 'mongodb'

export interface ProjectPropDocument {
  projectId: ObjectId
  associationId: ObjectId
  propId: ObjectId
  ownerAssociationId?: ObjectId
  addedAt: Date
  deletedPropName?: string
  reservationRevision?: number
}
