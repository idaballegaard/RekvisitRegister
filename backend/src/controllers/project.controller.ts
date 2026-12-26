import type { RequestHandler } from 'express'
import { getAuthenticatedAssociationId, getAuthenticatedUser } from '../middleware/auth.middleware.ts'
import { AssociationProjectsError, InvalidProjectInputError, ProjectNotFoundError, ProjectReservationConflictError, ProjectStatusConflictError, completeAssociationProject, reactivateAssociationProject, createAssociationProject, getAssociationProject, getAssociationProjects, updateAssociationProject, validateProjectInput } from '../services/project.service.ts'

export const reactivateCurrentAssociationProject: RequestHandler = async (request, response, next) => {
  try {
    const projectId = String(request.params.projectId)
    await reactivateAssociationProject(getAuthenticatedAssociationId(request), projectId)
    response.set('Cache-Control', 'private, no-store').json({ id: projectId.toLowerCase(), status: 'Aktivt' })
  } catch (error) {
    if (error instanceof ProjectNotFoundError) {
      response.status(404).json({ error: error.message })
      return
    }
    if (error instanceof ProjectStatusConflictError) {
      response.status(409).json({ error: error.message })
      return
    }
    if (error instanceof AssociationProjectsError) {
      console.error('Kunne ikke genaktivere projekt:', error.message)
      response.status(500).json({ error: error.message })
      return
    }
    next(error)
  }
}

export const completeCurrentAssociationProject: RequestHandler = async (request, response, next) => {
  try {
    const projectId = String(request.params.projectId)
    await completeAssociationProject(getAuthenticatedAssociationId(request), projectId)
    response.set('Cache-Control', 'private, no-store').json({ id: projectId.toLowerCase(), status: 'Afsluttet' })
  } catch (error) {
    if (error instanceof ProjectNotFoundError) {
      response.status(404).json({ error: error.message })
      return
    }
    if (error instanceof ProjectStatusConflictError) {
      response.status(409).json({ error: error.message })
      return
    }
    if (error instanceof AssociationProjectsError) {
      console.error('Kunne ikke afslutte projekt:', error.message)
      response.status(500).json({ error: error.message })
      return
    }
    next(error)
  }
}

export const getCurrentAssociationProject: RequestHandler = async (request, response, next) => {
  try {
    const project = await getAssociationProject(getAuthenticatedAssociationId(request), String(request.params.projectId))
    response.set('Cache-Control', 'private, no-store').json({ project })
  } catch (error) {
    if (error instanceof ProjectNotFoundError) {
      response.status(404).json({ error: error.message })
      return
    }
    if (error instanceof AssociationProjectsError) {
      console.error('Kunne ikke hente projekt:', error.message)
      response.status(500).json({ error: error.message })
      return
    }
    next(error)
  }
}

export const patchCurrentAssociationProject: RequestHandler = async (request, response, next) => {
  try {
    const project = await updateAssociationProject(getAuthenticatedAssociationId(request), String(request.params.projectId), validateProjectInput(request.body))
    response.set('Cache-Control', 'private, no-store').json({ project })
  } catch (error) {
    if (error instanceof ProjectReservationConflictError) {
      response.status(409).json({ error: error.message })
      return
    }
    if (error instanceof InvalidProjectInputError) {
      response.status(400).json({ error: error.message })
      return
    }
    if (error instanceof ProjectNotFoundError) {
      response.status(404).json({ error: error.message })
      return
    }
    if (error instanceof AssociationProjectsError) {
      console.error('Kunne ikke opdatere projekt:', error.message)
      response.status(500).json({ error: error.message })
      return
    }
    next(error)
  }
}

export const postCurrentAssociationProject: RequestHandler = async (request, response, next) => {
  try {
    const user = getAuthenticatedUser(request)
    const project = await createAssociationProject(getAuthenticatedAssociationId(request), user.userId, validateProjectInput(request.body))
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
    const projects = await getAssociationProjects(getAuthenticatedAssociationId(request))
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
