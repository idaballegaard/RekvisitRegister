import { ObjectId, type Document } from 'mongodb'
import { getDatabase } from '../config/database.ts'

const MAX_QUERY_LENGTH = 100
const MAX_RESULTS = 50

export class InvalidPublicPropSearchError extends Error {}

export interface PublicPropSearchInput {
  q?: unknown
  associationId?: unknown
  fromDate?: unknown
  toDate?: unknown
}

export interface PublicPropSearchResult {
  id: string
  name: string
  description: string
  imageIds: string[]
  association: {
    id: string
    name: string
  }
}

interface ValidatedSearchInput {
  query?: string
  associationId?: ObjectId
  fromDate?: Date
  toDateExclusive?: Date
}

interface PublicPropSearchDocument {
  _id: ObjectId
  name: string
  description: string
  imageIds?: string[]
  associationId: ObjectId
  association: { _id: ObjectId; name: string }
}

function isDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function escapeRegularExpression(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function validateInput(input: PublicPropSearchInput): ValidatedSearchInput {
  const query = input.q === undefined ? undefined : input.q
  if (query !== undefined && (
    typeof query !== 'string'
    || query.trim().length === 0
    || query.trim().length > MAX_QUERY_LENGTH
  )) {
    throw new InvalidPublicPropSearchError(
      `Søgeordet skal være mellem 1 og ${MAX_QUERY_LENGTH} tegn.`,
    )
  }

  let associationId: ObjectId | undefined
  if (input.associationId !== undefined) {
    if (typeof input.associationId !== 'string' || !/^[a-f\d]{24}$/i.test(input.associationId)) {
      throw new InvalidPublicPropSearchError('Forenings-id er ugyldigt.')
    }
    associationId = new ObjectId(input.associationId)
  }

  const hasFromDate = input.fromDate !== undefined
  const hasToDate = input.toDate !== undefined
  if (hasFromDate !== hasToDate) {
    throw new InvalidPublicPropSearchError('Angiv både fra- og til-dato.')
  }

  let fromDate: Date | undefined
  let toDateExclusive: Date | undefined
  if (hasFromDate && hasToDate) {
    if (!isDateOnly(input.fromDate) || !isDateOnly(input.toDate)) {
      throw new InvalidPublicPropSearchError('Angiv gyldige fra- og til-datoer.')
    }
    if (input.fromDate > input.toDate) {
      throw new InvalidPublicPropSearchError('Til-datoen skal være samme dag som eller efter fra-datoen.')
    }
    fromDate = new Date(`${input.fromDate}T00:00:00.000Z`)
    toDateExclusive = new Date(`${input.toDate}T00:00:00.000Z`)
    toDateExclusive.setUTCDate(toDateExclusive.getUTCDate() + 1)
  }

  if (!query && !associationId) {
    throw new InvalidPublicPropSearchError('Angiv et søgeord eller vælg en forening.')
  }

  return {
    ...(typeof query === 'string' ? { query: query.trim() } : {}),
    ...(associationId ? { associationId } : {}),
    ...(fromDate ? { fromDate, toDateExclusive } : {}),
  }
}

export async function searchPublicProps(
  input: PublicPropSearchInput,
): Promise<PublicPropSearchResult[]> {
  return findPublicProps(validateInput(input), false)
}

export async function getRecentPublicProps(): Promise<PublicPropSearchResult[]> {
  return findPublicProps({}, true)
}

async function findPublicProps(search: ValidatedSearchInput, recent: boolean): Promise<PublicPropSearchResult[]> {
  const match: Document = { availability: true }
  if (search.associationId) match.associationId = search.associationId
  if (search.query) {
    const escapedQuery = escapeRegularExpression(search.query)
    match.$or = [
      { name: { $regex: escapedQuery, $options: 'i' } },
      { description: { $regex: escapedQuery, $options: 'i' } },
      { tags: { $regex: `^${escapedQuery}\\z`, $options: 'i' } },
    ]
  }

  const pipeline: Document[] = [
    { $match: match },
    {
      $lookup: {
        from: 'associations',
        let: { associationId: '$associationId' },
        pipeline: [
          { $match: { $expr: { $eq: ['$_id', '$$associationId'] }, disabledAt: { $in: [null] } } },
          { $project: { name: 1 } },
          { $limit: 1 },
        ],
        as: 'association',
      },
    },
    { $unwind: '$association' },
  ]

  if (search.fromDate && search.toDateExclusive) {
    const overlap = (dateField: 'startDate' | 'endDate'): Document => dateField === 'startDate'
      ? { $lt: ['$startDate', search.toDateExclusive] }
      : { $gte: ['$endDate', search.fromDate] }
    const hasOverlap = {
      $expr: {
        $and: [
          { $eq: ['$propId', '$$propId'] },
          overlap('startDate'),
          overlap('endDate'),
        ],
      },
    }
    pipeline.push(
      {
        $lookup: {
          from: 'reservation',
          let: { propId: '$_id' },
          pipeline: [{ $match: hasOverlap }, { $limit: 1 }],
          as: 'overlappingReservations',
        },
      },
      {
        $lookup: {
          from: 'loan',
          let: { propId: '$_id' },
          pipeline: [
            { $match: { status: 'Godkendt', ...hasOverlap } },
            { $limit: 1 },
          ],
          as: 'overlappingLoans',
        },
      },
      { $match: { overlappingReservations: { $size: 0 }, overlappingLoans: { $size: 0 } } },
    )
  }

  if (recent) {
    pipeline.push(
      { $set: { sortCreatedAt: { $ifNull: ['$createdAt', { $toDate: '$_id' }] } } },
      { $sort: { sortCreatedAt: -1, _id: -1 } },
      { $limit: 8 },
    )
  } else {
    pipeline.push({ $sort: { name: 1, _id: 1 } }, { $limit: MAX_RESULTS })
  }
  pipeline.push(
    {
      $project: {
        _id: 1,
        name: 1,
        description: 1,
        imageIds: { $ifNull: ['$imageIds', []] },
        associationId: 1,
        association: { _id: '$association._id', name: '$association.name' },
      },
    },
  )

  const documents = await getDatabase()
    .collection('prop')
    .aggregate<PublicPropSearchDocument>(pipeline)
    .toArray()

  return documents.map((prop) => ({
    id: prop._id.toHexString(),
    name: prop.name,
    description: prop.description,
    imageIds: prop.imageIds ?? [],
    association: {
      id: prop.association._id.toHexString(),
      name: prop.association.name,
    },
  }))
}
