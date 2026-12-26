import { ObjectId } from 'mongodb'
import { getDatabase } from '../config/database.ts'
import type { AssociationDocument } from '../models/association.model.ts'
import type { LoanDocument } from '../models/loan.model.ts'
import type { PropDocument } from '../models/prop.model.ts'
import type { ReservationDocument } from '../models/reservation.model.ts'
import type { StorageLocationDocument } from '../models/storage-location.model.ts'
import { danishDate } from './danish-date.ts'

export class PublicPropNotFoundError extends Error {}
export class PublicPropDetailsError extends Error {}

export interface PublicPropOccupiedPeriod {
  id: string
  type: 'reservation' | 'loan'
  startDate: string
  endDate: string
}

export interface PublicPropDetail {
  id: string
  name: string
  description: string
  imageIds: string[]
  dimensions: PropDocument['dimensions']
  quantity: number
  colour: string
  historicalPeriod: string
  condition: string
  tags: string[]
  placement: string
  storageLocation: Pick<StorageLocationDocument, 'address' | 'postalCode' | 'city'>
  association: {
    id: string
    name: string
    contactPerson: NonNullable<AssociationDocument['contactPerson']> | null
  }
  occupiedPeriods: PublicPropOccupiedPeriod[]
  pendingLoanPeriods: { startDate: string; endDate: string }[]
}

function isValidId(value: string): boolean {
  return /^[a-f\d]{24}$/i.test(value)
}

function formatPeriodDate(value: Date): string {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    throw new PublicPropDetailsError('Rekvisittens optagede perioder indeholder ugyldige datoer.')
  }
  return value.toISOString().slice(0, 10)
}

function hasValidContactPerson(
  value: AssociationDocument['contactPerson'],
): value is NonNullable<AssociationDocument['contactPerson']> {
  return typeof value === 'object' && value !== null
    && typeof value.name === 'string'
    && typeof value.email === 'string'
    && typeof value.phone === 'string'
}

export async function getPublicPropDetail(propId: string, borrowerAssociationId: string | null): Promise<PublicPropDetail> {
  if (!isValidId(propId)) throw new PublicPropNotFoundError()
  if (borrowerAssociationId !== null && !isValidId(borrowerAssociationId)) throw new PublicPropDetailsError('Foreningens oplysninger er ugyldige.')
  const database = getDatabase()
  const prop = await database.collection<PropDocument>('prop').findOne({
    _id: new ObjectId(propId),
    availability: true,
  })
  if (!prop) throw new PublicPropNotFoundError()
  if (!(prop.associationId instanceof ObjectId)
    || !(prop.storageLocationId instanceof ObjectId)
    || !prop.dimensions
    || !Number.isFinite(prop.dimensions.height)
    || !Number.isFinite(prop.dimensions.width)
    || !Number.isFinite(prop.dimensions.depth)
    || typeof prop.dimensions.unit !== 'string'
    || typeof prop.name !== 'string'
    || typeof prop.description !== 'string'
    || typeof prop.quantity !== 'number'
    || !Number.isFinite(prop.quantity)
    || typeof prop.colour !== 'string'
    || typeof prop.historicalPeriod !== 'string'
    || typeof prop.condition !== 'string'
    || typeof prop.placement !== 'string'
    || !Array.isArray(prop.tags)
    || !prop.tags.every((tag) => typeof tag === 'string')
    || (prop.imageIds !== undefined
      && (!Array.isArray(prop.imageIds)
        || !prop.imageIds.every((id) => typeof id === 'string' && isValidId(id))))) {
    throw new PublicPropDetailsError('Rekvisittens oplysninger kunne ikke indlæses.')
  }

  const [association, storageLocation] = await Promise.all([
    database.collection<AssociationDocument>('associations').findOne({
      _id: prop.associationId,
      storageLocationIds: prop.storageLocationId,
      disabledAt: { $exists: false },
    }),
    database.collection<StorageLocationDocument>('storagelocation')
      .findOne({ _id: prop.storageLocationId }),
  ])
  if (!association || !storageLocation) throw new PublicPropNotFoundError()
  if (typeof association.name !== 'string' || !association.name.trim()
    || typeof storageLocation.address !== 'string'
    || typeof storageLocation.postalCode !== 'string'
    || typeof storageLocation.city !== 'string') {
    throw new PublicPropDetailsError('Foreningens eller lagerets oplysninger kunne ikke indlæses.')
  }
  if (association.contactPerson !== undefined && !hasValidContactPerson(association.contactPerson)) {
    throw new PublicPropDetailsError('Foreningens kontaktoplysninger kunne ikke indlæses.')
  }

  const today = new Date(`${danishDate()}T00:00:00.000Z`)
  const [reservations, pendingLoans, loans] = await Promise.all([
    database.collection<ReservationDocument>('reservation')
      .find({ associationId: prop.associationId, propId: prop._id, endDate: { $gte: today } })
      .project<Pick<ReservationDocument, 'startDate' | 'endDate'> & { _id: ObjectId }>({
        startDate: 1,
        endDate: 1,
      })
      .toArray(),
    borrowerAssociationId
      ? database.collection<LoanDocument>('loan')
        .find({
        propId: prop._id,
        borrowerAssociationId: new ObjectId(borrowerAssociationId),
        status: 'Afventer svar',
        endDate: { $gte: today },
      })
      .project<Pick<LoanDocument, 'startDate' | 'endDate'>>({ startDate: 1, endDate: 1 })
      .toArray()
      : Promise.resolve([]),
    database.collection<LoanDocument>('loan')
      .find({ propId: prop._id, status: 'Godkendt', endDate: { $gte: today } })
      .project<Pick<LoanDocument, 'startDate' | 'endDate'> & { _id: ObjectId }>({
        startDate: 1,
        endDate: 1,
      })
      .toArray(),
  ])
  const occupiedPeriods = [
    ...reservations.map((period) => ({
      id: period._id.toHexString(),
      type: 'reservation' as const,
      startDate: formatPeriodDate(period.startDate),
      endDate: formatPeriodDate(period.endDate),
    })),
    ...loans.map((period) => ({
      id: period._id.toHexString(),
      type: 'loan' as const,
      startDate: formatPeriodDate(period.startDate),
      endDate: formatPeriodDate(period.endDate),
    })),
  ].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate))

  return {
    id: prop._id.toHexString(),
    name: prop.name,
    description: prop.description,
    imageIds: prop.imageIds ?? [],
    dimensions: prop.dimensions,
    quantity: prop.quantity,
    colour: prop.colour,
    historicalPeriod: prop.historicalPeriod,
    condition: prop.condition,
    tags: prop.tags,
    placement: prop.placement,
    storageLocation: {
      address: storageLocation.address,
      postalCode: storageLocation.postalCode,
      city: storageLocation.city,
    },
    association: {
      id: association._id.toHexString(),
      name: association.name,
      contactPerson: association.contactPerson ?? null,
    },
    occupiedPeriods,
    pendingLoanPeriods: pendingLoans.map((loan) => ({
      startDate: formatPeriodDate(loan.startDate),
      endDate: formatPeriodDate(loan.endDate),
    })).sort((a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate)),
  }
}
