import type { RequestHandler } from 'express'
import { getAuthenticatedAssociationId, getAuthenticatedUser } from '../middleware/auth.middleware.ts'
import { AssociationProjectsError, ProjectNotFoundError } from '../services/project.service.ts'
import { addProjectProp, getProjectProps, removeProjectProp, reserveProjectProp, InvalidProjectPropInputError, ProjectPropConflictError, ProjectPropNotFoundError, validateProjectPropInput } from '../services/project-prop.service.ts'
import { PropUnavailableError, ReservationConflictError } from '../services/reservation.service.ts'

export const getCurrentProjectProps: RequestHandler = async (request, response, next) => {
  try {
    const props = await getProjectProps(getAuthenticatedAssociationId(request), String(request.params.projectId))
    response.set('Cache-Control', 'private, no-store').json({ props })
  } catch (error) {
    if (error instanceof ProjectNotFoundError) {
      response.status(404).json({ error: error.message })
      return
    }
    if (error instanceof AssociationProjectsError) {
      console.error('Kunne ikke hente projektets rekvisitter:', error.message)
      response.status(500).json({ error: error.message })
      return
    }
    next(error)
  }
}

export const postCurrentProjectProp: RequestHandler = async (request, response, next) => {
  try {
    const propId = validateProjectPropInput(request.body)
    await addProjectProp(getAuthenticatedAssociationId(request), String(request.params.projectId), propId)
    response.set('Cache-Control', 'private, no-store').status(201).json({ propId: propId.toHexString() })
  } catch (error) {
    if (error instanceof InvalidProjectPropInputError) {
      response.status(400).json({ error: error.message })
      return
    }

    if (error instanceof ProjectNotFoundError || error instanceof ProjectPropNotFoundError) {
      response.status(404).json({ error: error.message })
      return
    }
    if (error instanceof ProjectPropConflictError) {
      response.status(409).json({ error: error.message })
      return
    }
    if (error instanceof AssociationProjectsError) {
      console.error('Kunne ikke tilføje projektets rekvisit:', error.message)
      response.status(500).json({ error: error.message })
      return
    }
    next(error)
  }
}

export const deleteCurrentProjectProp: RequestHandler = async (request, response, next) => {
  try {
    await removeProjectProp(getAuthenticatedAssociationId(request), String(request.params.projectId), String(request.params.propId))
    response.set('Cache-Control', 'private, no-store').status(204).end()
  } catch (error) {
    if (error instanceof ProjectNotFoundError || error instanceof ProjectPropNotFoundError) {
      response.status(404).json({ error: error.message })
      return
    }

    if (error instanceof AssociationProjectsError) {
      console.error('Kunne ikke fjerne projektets rekvisit:', error.message)
      response.status(500).json({ error: error.message })
      return
    }
    next(error)
  }
}

export const postProjectPropReservation: RequestHandler = async (request, response, next) => {
  try {
    const user = getAuthenticatedUser(request)
    await reserveProjectProp(getAuthenticatedAssociationId(request), String(request.params.projectId), String(request.params.propId), user.userId)
    response.set('Cache-Control', 'private, no-store').status(201).json({ message: 'Reservationen er oprettet.' })
  } catch (error) {
    if (error instanceof ProjectNotFoundError || error instanceof ProjectPropNotFoundError) {
      response.status(404).json({ error: error.message })
      return
    }
    if (error instanceof PropUnavailableError || error instanceof ReservationConflictError) {
      response.status(409).json({ error: error instanceof PropUnavailableError ? 'Rekvisitten er markeret som utilgængelig.' : error.message })
      return
    }
    if (error instanceof AssociationProjectsError) {
      console.error('Kunne ikke reservere projektets rekvisit:', error.message)
      response.status(500).json({ error: error.message })
      return
    }
    next(error)
  }
}
