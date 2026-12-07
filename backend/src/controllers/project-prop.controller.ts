import type { RequestHandler } from 'express'
import { getAuthenticatedUser } from '../middleware/auth.middleware.ts'
import { AssociationProjectsError, ProjectNotFoundError } from '../services/project.service.ts'
import { addProjectProp, getProjectProps, removeProjectProp, InvalidProjectPropInputError, ProjectPropConflictError, ProjectPropNotFoundError, validateProjectPropInput } from '../services/project-prop.service.ts'

export const getCurrentProjectProps: RequestHandler = async (request, response, next) => {
  try {
    const props = await getProjectProps(getAuthenticatedUser(request).associationId, String(request.params.projectId))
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
    await addProjectProp(getAuthenticatedUser(request).associationId, String(request.params.projectId), propId)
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
    await removeProjectProp(getAuthenticatedUser(request).associationId, String(request.params.projectId), String(request.params.propId))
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
