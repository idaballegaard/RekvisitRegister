import { ObjectId, type WithId } from 'mongodb'
import { getDatabase, withTransaction } from '../config/database.ts'
import { LOAN_STATUSES, type AssociationLoan, type AssociationLoanDetail, type LoanDocument } from '../models/loan.model.ts'
import type { ProjectDocument } from '../models/project.model.ts'
import type { ProjectPropDocument } from '../models/project-prop.model.ts'
import type { MessageDocument } from '../models/message.model.ts'
import { ROLES, type UserDocument } from '../models/user.model.ts'
import { findBorrowerLoanProjects, findLoanForAssociation, findLoanReferences, findLoansForAssociation, findOverlappingApprovedLoan, findOverlappingPendingLoan } from '../repositories/loan.repository.ts'
import { findOverlappingReservation, lockAvailablePropForLoan, lockPropForLoan } from '../repositories/reservation.repository.ts'
import { danishDate } from './danish-date.ts'

export class AssociationLoansError extends Error {}
export class AssociationLoanNotFoundError extends Error {}
export class InvalidLoanDecisionError extends Error {}
export class LoanDecisionConflictError extends Error {}
export class InvalidLoanRequestError extends Error {}
export class LoanRequestNotFoundError extends Error {}
export class LoanRequestConflictError extends Error {}
export class LoanRequestProjectNotFoundError extends Error {}

export type LoanDecision = 'Godkendt' | 'Afvist' | 'Afleveret' | 'Annulleret'

export interface LoanRequestInput {
  startDate: string
  endDate: string
  borrowerMessage?: string
  projectId?: string
}

function isDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function validateLoanRequestInput(input: unknown): LoanRequestInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new InvalidLoanRequestError('Angiv en gyldig låneperiode.')
  }
  const value = input as Record<string, unknown>
  if (!isDateOnly(value.startDate) || !isDateOnly(value.endDate)) {
    throw new InvalidLoanRequestError('Angiv en gyldig start- og slutdato.')
  }
  if (value.startDate > value.endDate) {
    throw new InvalidLoanRequestError('Slutdatoen skal være samme dag som eller efter startdatoen.')
  }
  if (value.startDate < danishDate()) {
    throw new InvalidLoanRequestError('Startdatoen skal være i dag eller senere.')
  }
  if (value.borrowerMessage !== undefined
    && (typeof value.borrowerMessage !== 'string' || value.borrowerMessage.length > 2000)) {
    throw new InvalidLoanRequestError('Beskeden skal være tekst på højst 2000 tegn.')
  }
  if (value.projectId !== undefined && (typeof value.projectId !== 'string' || !/^[a-f\d]{24}$/i.test(value.projectId))) {
    throw new InvalidLoanRequestError('Vælg et gyldigt projekt.')
  }
  const borrowerMessage = typeof value.borrowerMessage === 'string' ? value.borrowerMessage.trim() : ''
  return {
    startDate: value.startDate,
    endDate: value.endDate,
    ...(borrowerMessage ? { borrowerMessage } : {}),
    ...(typeof value.projectId === 'string' ? { projectId: value.projectId } : {}),
  }
}

function parseLoanRequestId(value: string): ObjectId {
  if (!/^[a-f\d]{24}$/i.test(value)) throw new LoanRequestNotFoundError()
  return new ObjectId(value)
}

export async function requestPropLoan(
  borrowerAssociationId: string,
  propId: string,
  input: LoanRequestInput,
  userId: string,
): Promise<{ id: string; startDate: string; endDate: string; status: 'Afventer svar' }> {
  const borrowerId = parseLoanRequestId(borrowerAssociationId)
  const propObjectId = parseLoanRequestId(propId)
  const requestedByUserId = parseLoanRequestId(userId)
  const projectId = input.projectId ? new ObjectId(input.projectId) : undefined
  return withTransaction(async (database, session) => {
    if (projectId) {
      const project = await database.collection<ProjectDocument>('projects').findOneAndUpdate(
        { _id: projectId, associationId: borrowerId },
        { $inc: { projectReservationRevision: 1 } }, { session, returnDocument: 'after' },
      )
      if (!project) throw new LoanRequestProjectNotFoundError('Projektet blev ikke fundet.')
      if (project.status !== 'Aktivt') throw new LoanRequestConflictError('Kun aktive projekter kan tilknyttes låneanmodninger.')
    }
    const prop = await database.collection('prop').findOne(
      { _id: propObjectId, availability: true },
      { session, projection: { associationId: 1 } },
    )
    if (!prop || !(prop.associationId instanceof ObjectId)) {
      throw new LoanRequestNotFoundError()
    }
    const ownerAssociation = await database.collection('associations').findOne(
      { _id: prop.associationId, disabledAt: { $in: [null] } },
      { session, projection: { _id: 1 } },
    )
    if (!ownerAssociation) throw new LoanRequestNotFoundError()
    if (prop.associationId.equals(borrowerId)) {
      throw new LoanRequestConflictError('Du kan ikke anmode om lån af en rekvisit fra din egen forening.')
    }
    if (!await lockAvailablePropForLoan(prop.associationId, propObjectId, session)) {
      throw new LoanRequestNotFoundError()
    }

    if (projectId && await database.collection<LoanDocument>('loan').findOne({
      projectId, propId: propObjectId, borrowerAssociationId: borrowerId,
      status: { $in: ['Afventer svar', 'Godkendt'] },
    }, { session, projection: { _id: 1 } })) {
      throw new LoanRequestConflictError('Projektet har allerede et aktivt lån eller en ventende låneanmodning for rekvisitten.')
    }

    const startDate = new Date(`${input.startDate}T00:00:00.000Z`)
    const endDate = new Date(`${input.endDate}T00:00:00.000Z`)
    if (await findOverlappingReservation(prop.associationId, propObjectId, startDate, endDate, session)
      || await findOverlappingApprovedLoan(propObjectId, startDate, endDate, session)) {
      throw new LoanRequestConflictError('Rekvisitten er allerede reserveret eller udlånt i den valgte periode.')
    }
    if (await findOverlappingPendingLoan(propObjectId, borrowerId, startDate, endDate, session)) {
      throw new LoanRequestConflictError('Din forening har allerede en ventende låneanmodning, der overlapper den valgte periode.')
    }

    const loan: LoanDocument = {
      propId: propObjectId,
      ownerAssociationId: prop.associationId,
      borrowerAssociationId: borrowerId,
      requestedByUserId,
      startDate,
      endDate,
      status: 'Afventer svar',
      ...(projectId ? { projectId } : {}),
      ...(input.borrowerMessage ? { borrowerMessage: input.borrowerMessage } : {}),
    }
    const result = await database.collection<LoanDocument>('loan').insertOne(loan, { session })
    if (projectId) {
      await database.collection<ProjectPropDocument>('projectProps').updateOne(
        { associationId: borrowerId, projectId, propId: propObjectId },
        { $set: { loanId: result.insertedId }, $setOnInsert: { associationId: borrowerId, projectId, propId: propObjectId, ownerAssociationId: prop.associationId, addedAt: new Date() } },
        { upsert: true, session },
      )
    }
    return {
      id: result.insertedId.toHexString(),
      startDate: input.startDate,
      endDate: input.endDate,
      status: 'Afventer svar',
    }
  })
}

export function validateLoanDecision(input: unknown): LoanDecision {
  if (typeof input !== 'object' || input === null || Array.isArray(input)
    || !('status' in input) || (input.status !== 'Godkendt' && input.status !== 'Afvist'
      && input.status !== 'Afleveret' && input.status !== 'Annulleret')) {
    throw new InvalidLoanDecisionError('Vælg en gyldig afgørelse for lånet.')
  }
  if ('rejectionReason' in input && (input.status !== 'Afvist'
    || typeof input.rejectionReason !== 'string' || input.rejectionReason.length > 2000)) {
    throw new InvalidLoanDecisionError('Forklaringen skal være tekst på højst 2000 tegn og kan kun angives ved afvisning.')
  }
  return input.status
}

function isValidLoan(loan: WithId<LoanDocument>): boolean {
  return loan._id instanceof ObjectId
    && loan.propId instanceof ObjectId
    && loan.ownerAssociationId instanceof ObjectId
    && loan.borrowerAssociationId instanceof ObjectId
    && (loan.projectId === undefined || loan.projectId instanceof ObjectId)
    && !loan.ownerAssociationId.equals(loan.borrowerAssociationId)
    && loan.startDate instanceof Date && Number.isFinite(loan.startDate.getTime())
    && loan.endDate instanceof Date && Number.isFinite(loan.endDate.getTime())
    && loan.startDate <= loan.endDate
    && /^\d{4}-/.test(loan.startDate.toISOString())
    && /^\d{4}-/.test(loan.endDate.toISOString())
    && LOAN_STATUSES.includes(loan.status)
}

function parseAssociationId(associationId: string): ObjectId {
  if (!/^[a-f\d]{24}$/i.test(associationId)) {
    throw new AssociationLoansError('Forenings-id’et er ugyldigt.')
  }
  return new ObjectId(associationId)
}

async function mapAssociationLoans(
  loans: WithId<LoanDocument>[],
  id: ObjectId,
): Promise<AssociationLoan[]> {
  if (!loans.every(isValidLoan)) {
    throw new AssociationLoansError('Et eller flere lån indeholder ugyldige oplysninger.')
  }
  const projectIds = loans.flatMap((loan) => loan.borrowerAssociationId.equals(id) && loan.projectId ? [loan.projectId] : [])
  const [{ props, associations }, projects] = await Promise.all([
    findLoanReferences(
      loans.map((loan) => loan.propId),
      loans.map((loan) => loan.ownerAssociationId.equals(id) ? loan.borrowerAssociationId : loan.ownerAssociationId),
    ),
    projectIds.length ? findBorrowerLoanProjects(id, projectIds) : Promise.resolve([]),
  ])
  const projectsById = new Map(projects.map((project) => [project._id.toHexString(), project]))
  const propsById = new Map(props.map((prop) => [prop._id.toHexString(), prop]))
  const associationsById = new Map(associations.map((association) => [
    association._id.toHexString(), association,
  ]))

  return loans.map((loan) => {
    const isOwner = loan.ownerAssociationId.equals(id)
    const project = !isOwner && loan.projectId ? projectsById.get(loan.projectId.toHexString()) : undefined
    if (!isOwner && loan.projectId && (!project || typeof project.name !== 'string' || !project.name.trim())) {
      throw new AssociationLoansError('Projektet tilknyttet et lån kunne ikke findes eller har et ugyldigt navn.')
    }
    const prop = propsById.get(loan.propId.toHexString())
    const otherAssociation = associationsById.get(
      (isOwner ? loan.borrowerAssociationId : loan.ownerAssociationId).toHexString(),
    )
    if (prop && (!(prop.associationId instanceof ObjectId)
      || !prop.associationId.equals(loan.ownerAssociationId))) {
      throw new AssociationLoansError('En rekvisit eller forening tilknyttet et lån kunne ikke findes.')
    }
    if (prop?.imageIds !== undefined && (!Array.isArray(prop.imageIds)
      || !prop.imageIds.every((imageId) => typeof imageId === 'string' && /^[a-f\d]{24}$/.test(imageId)))) {
      throw new AssociationLoansError('En rekvisit tilknyttet et lån har ugyldige billedoplysninger.')
    }
    if (prop && !isOwner && typeof prop.availability !== 'boolean') {
      throw new AssociationLoansError('En rekvisit tilknyttet et lån har ugyldig tilgængelighed.')
    }
    const propName = prop ? prop.name : loan.deletedPropName
    if ((!prop && !['Afvist', 'Afleveret', 'Annulleret'].includes(loan.status))
      || typeof propName !== 'string' || !propName.trim()
      || !otherAssociation || typeof otherAssociation.name !== 'string'
      || !otherAssociation.name.trim()) {
      throw new AssociationLoansError('En rekvisit eller forening tilknyttet et lån kunne ikke findes.')
    }
    return {
      id: loan._id.toHexString(),
      type: isOwner ? 'lending' : 'loan',
      propName,
      ...(prop && (isOwner || prop.availability) ? { propId: prop._id.toHexString() } : {}),
      ...(prop?.imageIds?.[0] ? { imageId: prop.imageIds[0] } : {}),
      associationName: otherAssociation.name,
      ...(project ? { projectId: project._id.toHexString(), projectName: project.name } : {}),
      startDate: loan.startDate.toISOString().slice(0, 10),
      endDate: loan.endDate.toISOString().slice(0, 10),
      status: loan.status,
    }
  })
}

export async function getAssociationLoans(associationId: string): Promise<AssociationLoan[]> {
  const id = parseAssociationId(associationId)
  return mapAssociationLoans(await findLoansForAssociation(id), id)
}

export async function getAssociationLoan(associationId: string, loanId: string): Promise<AssociationLoanDetail> {
  const id = parseAssociationId(associationId)
  if (!/^[a-f\d]{24}$/i.test(loanId)) {
    throw new AssociationLoanNotFoundError('Lånet blev ikke fundet.')
  }
  const loan = await findLoanForAssociation(new ObjectId(loanId), id)
  if (!loan) throw new AssociationLoanNotFoundError('Lånet blev ikke fundet.')
  if (loan.borrowerMessage !== undefined && typeof loan.borrowerMessage !== 'string') {
    throw new AssociationLoansError('Lånets besked indeholder ugyldige oplysninger.')
  }
  if (loan.rejectionReason !== undefined && typeof loan.rejectionReason !== 'string') {
    throw new AssociationLoansError('Lånets afvisningsforklaring indeholder ugyldige oplysninger.')
  }
  if (loan.requestedByUserId !== undefined && !(loan.requestedByUserId instanceof ObjectId)) {
    throw new AssociationLoansError('Lånets anmoder er ugyldig.')
  }
  let requesterName: string | null = null
  if (loan.requestedByUserId) {
    const requester = await getDatabase().collection<UserDocument>('users').findOne(
      { _id: loan.requestedByUserId, associationId: loan.borrowerAssociationId },
      { projection: { firstName: 1, lastName: 1 } },
    )
    if (requester) {
      if (typeof requester.firstName !== 'string' || !requester.firstName.trim()
        || typeof requester.lastName !== 'string' || !requester.lastName.trim()) {
        throw new AssociationLoansError('Låneanmoderens navn indeholder ugyldige oplysninger.')
      }
      requesterName = `${requester.firstName.trim()} ${requester.lastName.trim()}`
    }
  }
  const [detail] = await mapAssociationLoans([loan], id)
  if (!detail) throw new AssociationLoansError('Lånet kunne ikke indlæses.')
  return { ...detail, borrowerMessage: loan.borrowerMessage ?? null, rejectionReason: loan.rejectionReason ?? null, requesterName }
}

export async function decideAssociationLoan(
  associationId: string,
  loanId: string,
  decision: LoanDecision,
  actorId?: string,
  rejectionReason = '',
): Promise<{ notificationSent: boolean } | undefined> {
  const associationObjectId = parseAssociationId(associationId)
  if (!/^[a-f\d]{24}$/i.test(loanId)) {
    throw new AssociationLoanNotFoundError('Lånet blev ikke fundet.')
  }
  const id = new ObjectId(loanId)
  if (decision === 'Afleveret' || decision === 'Annulleret') {
    await withTransaction(async (database, session) => {
      const loans = database.collection<LoanDocument>('loan')
      const loan = await loans.findOne({ _id: id, borrowerAssociationId: associationObjectId }, { session })
      if (!loan) throw new AssociationLoanNotFoundError('Lånet blev ikke fundet.')
      if (!isValidLoan(loan)) throw new AssociationLoansError('Lånet indeholder ugyldige oplysninger.')
      const allowedStatuses = decision === 'Afleveret' ? ['Godkendt'] : ['Afventer svar', 'Godkendt']
      if (!allowedStatuses.includes(loan.status)) {
        throw new LoanDecisionConflictError(decision === 'Afleveret'
          ? 'Kun godkendte lån kan markeres som afleveret. Opdatér lånet for at se den aktuelle status.'
          : 'Kun lån, der afventer svar eller er godkendt, kan annulleres. Opdatér lånet for at se den aktuelle status.')
      }
      const result = await loans.updateOne(
        { _id: id, borrowerAssociationId: associationObjectId, status: loan.status },
        { $set: { status: decision } },
        { session },
      )
      if (result.matchedCount !== 1) {
        throw new LoanDecisionConflictError('Lånets status er ændret. Opdatér lånet for at se den aktuelle status.')
      }
    })
    return
  }
  const ownerId = associationObjectId
  return withTransaction(async (database, session) => {
    const loans = database.collection<LoanDocument>('loan')
    const loan = await loans.findOne({ _id: id, ownerAssociationId: ownerId }, { session })
    if (!loan) throw new AssociationLoanNotFoundError('Lånet blev ikke fundet.')
    if (!isValidLoan(loan)) throw new AssociationLoansError('Lånet indeholder ugyldige oplysninger.')
    if (loan.status !== 'Afventer svar') {
      throw new LoanDecisionConflictError('Lånet afventer ikke længere svar. Opdatér lånet for at se den aktuelle status.')
    }
    if (decision === 'Godkendt') {
      if (!await lockPropForLoan(ownerId, loan.propId, session)) {
        throw new LoanDecisionConflictError('Rekvisitten til lånet blev ikke fundet.')
      }
      const start = new Date(`${loan.startDate.toISOString().slice(0, 10)}T00:00:00.000Z`)
      const end = new Date(`${loan.endDate.toISOString().slice(0, 10)}T00:00:00.000Z`)
      if (await findOverlappingReservation(ownerId, loan.propId, start, end, session)
        || await findOverlappingApprovedLoan(loan.propId, start, end, session)) {
        throw new LoanDecisionConflictError('Rekvisitten er allerede reserveret eller udlånt i den valgte periode.')
      }
    }
    const result = await loans.updateOne(
      { _id: id, ownerAssociationId: ownerId, status: 'Afventer svar' },
      { $set: { status: decision, ...(decision === 'Afvist' ? { rejectionReason: rejectionReason.trim() } : {}) } },
      { session },
    )
    if (result.matchedCount !== 1) {
      throw new LoanDecisionConflictError('Lånet afventer ikke længere svar. Opdatér lånet for at se den aktuelle status.')
    }
    if (decision !== 'Afvist') return undefined
    if (!actorId || !/^[a-f\d]{24}$/i.test(actorId)) throw new AssociationLoansError('Bruger-id’et er ugyldigt.')
    if (loan.requestedByUserId !== undefined && !(loan.requestedByUserId instanceof ObjectId)) {
      throw new AssociationLoansError('Lånets anmoder er ugyldig.')
    }
    // Lock the recipient document so a concurrent role or association change is rechecked on retry.
    const recipient = loan.requestedByUserId
      ? await database.collection<UserDocument>('users').findOneAndUpdate({
        _id: loan.requestedByUserId, associationId: loan.borrowerAssociationId,
        role: { $in: [ROLES.ASSOCIATION_ADMIN, ROLES.PROP_MANAGER] },
      }, { $inc: { messageEligibilityRevision: 1 } }, { session, projection: { _id: 1 } })
      : null
    if (!recipient) return { notificationSent: false }
    const sender = await database.collection<UserDocument>('users').findOne({
      _id: new ObjectId(actorId), associationId: ownerId,
      role: ROLES.ASSOCIATION_ADMIN,
    }, { session, projection: { _id: 1 } })
    if (!sender) throw new AssociationLoansError('Den afvisende bruger er ikke længere tilgængelig. Log ind igen.')
    const message: MessageDocument = {
      senderId: sender._id, recipientId: recipient._id,
      subject: 'Låneanmodning afvist',
      body: rejectionReason.trim() ? `Din låneanmodning er blevet afvist.\n\nForklaring:\n${rejectionReason.trim()}` : 'Din låneanmodning er blevet afvist uden en forklaring.',
      createdAt: new Date(), readAt: null, type: 'loanRejection', loanId: id, inReplyToId: null,
    }
    await database.collection<MessageDocument>('messages').insertOne(message, { session })
    return { notificationSent: true }
  })
}
