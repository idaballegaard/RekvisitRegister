import type { RequestHandler } from 'express'
import { getAuthenticatedAssociationId, getAuthenticatedUser } from '../middleware/auth.middleware.ts'
import { PERMISSIONS } from '../models/user.model.ts'
import { hasPermission } from '../services/user.service.ts'
import {
  AssociationLoanNotFoundError,
  AssociationLoansError,
  InvalidLoanDecisionError,
  InvalidLoanRequestError,
  LoanDecisionConflictError,
  LoanRequestConflictError,
  LoanRequestNotFoundError,
  LoanRequestProjectNotFoundError,
  decideAssociationLoan,
  getAssociationLoan,
  getAssociationLoans,
  requestPropLoan,
  validateLoanDecision,
  validateLoanRequestInput,
} from '../services/loan.service.ts'

export const getCurrentAssociationLoans: RequestHandler = async (request, response, next) => {
  try {
    const loans = await getAssociationLoans(getAuthenticatedAssociationId(request))
    response.json({ loans })
  } catch (error) {
    if (error instanceof AssociationLoansError) {
      response.status(500).json({ error: error.message })
      return
    }

    next(error)
  }
}

export const getCurrentAssociationLoan: RequestHandler = async (request, response, next) => {
  try {
    const loan = await getAssociationLoan(getAuthenticatedAssociationId(request), String(request.params.loanId))
    response.json({ loan })
  } catch (error) {
    if (error instanceof AssociationLoanNotFoundError) {
      response.status(404).json({ error: error.message })
      return
    }
    if (error instanceof AssociationLoansError) {
      response.status(500).json({ error: error.message })
      return
    }
    next(error)
  }
}

export const patchCurrentAssociationLoan: RequestHandler = async (request, response, next) => {
  try {
    const status = validateLoanDecision(request.body)
    const user = getAuthenticatedUser(request)
    const permission = status === 'Annulleret' ? PERMISSIONS.CANCEL_LOANS : PERMISSIONS.UPDATE_ASSOCIATION
    if (!hasPermission(user.role, permission)) {
      response.status(403).json({ error: 'Du har ikke adgang til denne handling' })
      return
    }

    const reason = status === 'Afvist' && typeof request.body.rejectionReason === 'string' ? request.body.rejectionReason : ''
    const result = await decideAssociationLoan(    getAuthenticatedAssociationId(request), String(request.params.loanId), status, user.userId, reason)
    response.json({ status, ...(result ?? {}) })
  } catch (error) {
    if (error instanceof InvalidLoanDecisionError) {
      response.status(400).json({ error: error.message })
      return
    }
    if (error instanceof AssociationLoanNotFoundError) {
      response.status(404).json({ error: error.message })
      return
    }
    if (error instanceof LoanDecisionConflictError) {
      response.status(409).json({ error: error.message })
      return
    }
    if (error instanceof AssociationLoansError) {
      response.status(500).json({ error: error.message })
      return
    }
    next(error)
  }
}

export const postPublicPropLoanRequest: RequestHandler = async (request, response, next) => {
  try {
    const user = getAuthenticatedUser(request)
    const input = validateLoanRequestInput(request.body)
    if (input.projectId && !hasPermission(user.role, PERMISSIONS.UPDATE_PROJECTS)) {
      response.status(403).json({ error: 'Du har ikke adgang til at ændre projekter.' })
      return
    }
    const propId = typeof request.params.propId === 'string' ? request.params.propId : ''
    const loan = await requestPropLoan(    getAuthenticatedAssociationId(request), propId, input, user.userId)
    response.status(201).json({ message: 'Låneanmodningen er sendt.', loan })
  } catch (error) {
    if (error instanceof InvalidLoanRequestError) {
      response.status(400).json({ error: error.message })
      return
    }
    if (error instanceof LoanRequestNotFoundError) {
      response.status(404).json({ error: 'Rekvisitten blev ikke fundet.' })
      return
    }
    if (error instanceof LoanRequestProjectNotFoundError) {
      response.status(404).json({ error: error.message })
      return
    }
    if (error instanceof LoanRequestConflictError) {
      response.status(409).json({ error: error.message })
      return
    }
    next(error)
  }
}
