import type { ObjectId } from 'mongodb'

export const LOAN_STATUSES = [
  'Afventer svar',
  'Godkendt',
  'Afvist',
  'Afleveret',
  'Annulleret',
] as const

export type LoanStatus = (typeof LOAN_STATUSES)[number]

export interface LoanDocument {
  propId: ObjectId
  ownerAssociationId: ObjectId
  borrowerAssociationId: ObjectId
  requestedByUserId?: ObjectId
  projectId?: ObjectId
  startDate: Date
  endDate: Date
  status: LoanStatus
  borrowerMessage?: string
  rejectionReason?: string
  deletedPropName?: string
}

export interface AssociationLoan {
  id: string
  type: 'loan' | 'lending'
  propName: string
  propId?: string
  imageId?: string
  associationName: string
  projectId?: string
  projectName?: string
  startDate: string
  endDate: string
  status: LoanStatus
}

export interface AssociationLoanDetail extends AssociationLoan {
  borrowerMessage: string | null
  rejectionReason: string | null
  requesterName: string | null
}
