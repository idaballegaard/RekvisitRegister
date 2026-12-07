import type { RequestHandler } from 'express'
import { getAuthenticatedUser } from '../middleware/auth.middleware.ts'
import { AssociationProjectsError, getAssociationProjects } from '../services/project.service.ts'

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
