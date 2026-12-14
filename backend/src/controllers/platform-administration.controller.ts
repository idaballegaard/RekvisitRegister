import type { RequestHandler } from 'express'
import {
  AssociationInvitationTargetNotFoundError,
  AssociationUserConflictError,
  AssociationUserInvitationDeliveryError,
  InactiveAssociationInvitationError,
  InvalidAssociationUserInputError,
  invitePlatformAssociationAdmin,
  validateCreateAssociationAdminInput,
} from '../services/association-user.service.ts'
import { assertEmailDeliveryConfigured, EmailConfigurationError } from '../services/email.service.ts'
import {
  createPlatformAssociation,
  getPlatformAssociations,
  getPlatformUsers,
  InvalidPlatformStatusError,
  LastActiveSuperAdminError,
  PlatformAssociationNotFoundError,
  PlatformUserNotFoundError,
  updatePlatformAssociationStatus,
  updatePlatformUserStatus,
  validatePlatformStatus,
} from '../services/platform-administration.service.ts'
import { InvalidAssociationInputError } from '../services/association.service.ts'

export const getPlatformAssociationsHandler: RequestHandler = async (_request, response, next) => {
  try {
    response.set('Cache-Control', 'private, no-store').json({
      associations: await getPlatformAssociations(),
    })
  } catch (error) {
    next(error)
  }
}

export const postPlatformAssociation: RequestHandler = async (request, response, next) => {
  try {
    const association = await createPlatformAssociation(request.body)
    response.status(201).json({ message: 'Foreningen er oprettet.', association })
  } catch (error) {
    if (error instanceof InvalidAssociationInputError) {
      response.status(400).json({ error: error.message })
      return
    }
    next(error)
  }
}

export const patchPlatformAssociationStatus: RequestHandler = async (request, response, next) => {
  try {
    const status = validatePlatformStatus(request.body)
    const associationId = typeof request.params.associationId === 'string' ? request.params.associationId : ''
    const association = await updatePlatformAssociationStatus(associationId, status)
    response.set('Cache-Control', 'private, no-store').json({ association })
  } catch (error) {
    if (error instanceof InvalidPlatformStatusError) {
      response.status(400).json({ error: 'Vælg en gyldig foreningsstatus.' })
      return
    }
    if (error instanceof PlatformAssociationNotFoundError) {
      response.status(404).json({ error: 'Foreningen blev ikke fundet.' })
      return
    }
    next(error)
  }
}

export const getPlatformUsersHandler: RequestHandler = async (_request, response, next) => {
  try {
    response.set('Cache-Control', 'private, no-store').json({ users: await getPlatformUsers() })
  } catch (error) {
    next(error)
  }
}

export const postPlatformAssociationAdmin: RequestHandler = async (request, response, next) => {
  let input
  try {
    input = validateCreateAssociationAdminInput(request.body)
    assertEmailDeliveryConfigured()
  } catch (error) {
    if (error instanceof InvalidAssociationUserInputError) {
      response.status(400).json({ error: error.message || 'Brugeroplysningerne er ugyldige.' })
      return
    }
    if (error instanceof EmailConfigurationError) {
      response.status(503).json({
        error: 'E-mailinvitationer er ikke konfigureret. Kontakt administratoren.',
      })
      return
    }
    next(error)
    return
  }

  try {
    const associationId = typeof request.params.associationId === 'string' ? request.params.associationId : ''
    const user = await invitePlatformAssociationAdmin(associationId, input)
    response.status(201).json({ message: 'Den foreningsansvarlige er oprettet, og en invitation er sendt.', user })
  } catch (error) {
    if (error instanceof AssociationInvitationTargetNotFoundError) {
      response.status(404).json({ error: 'Foreningen blev ikke fundet.' })
      return
    }
    if (error instanceof InactiveAssociationInvitationError) {
      response.status(409).json({ error: 'Foreningen er deaktiveret og kan ikke modtage nye brugere.' })
      return
    }
    if (error instanceof InvalidAssociationUserInputError) {
      response.status(400).json({ error: error.message || 'Brugeroplysningerne er ugyldige.' })
      return
    }
    if (error instanceof AssociationUserConflictError) {
      response.status(409).json({ error: error.message })
      return
    }
    if (error instanceof AssociationUserInvitationDeliveryError) {
      response.status(503).json({ error: error.message })
      return
    }
    next(error)
  }
}

export const patchPlatformUserStatus: RequestHandler = async (request, response, next) => {
  try {
    const status = validatePlatformStatus(request.body)
    const userId = typeof request.params.userId === 'string' ? request.params.userId : ''
    const user = await updatePlatformUserStatus(userId, status)
    response.set('Cache-Control', 'private, no-store').json({ user })
  } catch (error) {
    if (error instanceof InvalidPlatformStatusError) {
      response.status(400).json({ error: 'Vælg en gyldig brugerstatus.' })
      return
    }
    if (error instanceof PlatformUserNotFoundError) {
      response.status(404).json({ error: 'Brugeren blev ikke fundet.' })
      return
    }
    if (error instanceof LastActiveSuperAdminError) {
      response.status(409).json({ error: 'Den sidste aktive superadmin kan ikke spærres.' })
      return
    }
    next(error)
  }
}
