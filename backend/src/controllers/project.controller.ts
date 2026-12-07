import type { RequestHandler } from 'express'
import { getAuthenticatedUser } from '../middleware/auth.middleware.ts'
import { AssociationProjectsError, InvalidProjectInputError, createAssociationProject, getAssociationProjects, validateProjectInput } from '../services/project.service.ts'

export const postCurrentAssociationProject: RequestHandler = async (request, response, next) => {
  try {
    const user = getAuthenticatedUser(request)
    const project = await createAssociationProject(user.associationId, user.userId, validateProjectInput(request.body))
    response.set('Cache-Control', 'private, no-store').status(201).json({ project })
  } catch (error) {
    if (error instanceof InvalidProjectInputError) {
      response.status(400).json({ error: error.message })
      return
    }
    if (error instanceof AssociationProjectsError) {
      console.error('Kunne ikke oprette projekt:', error.message)
      response.status(500).json({ error: error.message })
      return
    }
    next(error)
  }
}

export const getCurrentAssociationProjects: RequestHandler = async (request, response, next) => {
  try {
    const projects = await getAssociationProjects(getAuthenticatedUser(request).associationId)
    response.set('Cache-Control', 'private, no-store').json({ projects })
  } catch (error) {
    if (error instanceof AssociationProjectsError) {
      console.error('Kunne ikke hente foreningens projekter:', error.message)
      response.status(500).json({ error: error.message })
      return
    }
    next(error)
  }
}
