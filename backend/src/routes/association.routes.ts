import { rateLimit } from 'express-rate-limit'
import { Router, raw } from 'express'
import {
  getCurrentAssociation,
  getCurrentAssociationProps,
  getAssociations,
  getAssociationsOverview,
  postCurrentAssociationProp,
  patchCurrentAssociationProp,
  deleteCurrentAssociationProp,
  patchCurrentAssociation,
  patchCurrentAssociationStorageLocation,
  deleteCurrentAssociationStorageLocation,
  postCurrentAssociationStorageLocation,
} from '../controllers/association.controller.ts'
import { requireAuthentication, requirePermission } from '../middleware/auth.middleware.ts'
import { PERMISSIONS } from '../models/user.model.ts'
import { deleteImage, getImage, getLoanImage, getSearchImage, imageErrorHandler, uploadImage } from '../controllers/prop-image.controller.ts'
import {
  deleteCurrentPropReservation,
  getCurrentPropReservations,
  postCurrentPropReservation,
} from '../controllers/reservation.controller.ts'
import {
  getCurrentAssociationUsers,
  postCurrentAssociationUser,
  postCurrentAssociationUserInvitation,
} from '../controllers/association-user.controller.ts'
import { getCurrentAssociationLoan, getCurrentAssociationLoans, patchCurrentAssociationLoan, postPublicPropLoanRequest } from '../controllers/loan.controller.ts'
import { getPublicPropSearchResults, getRecentPublicPropResults } from '../controllers/public-prop-search.controller.ts'
import { getPublicPropDetailById } from '../controllers/public-prop-detail.controller.ts'
import { completeCurrentAssociationProject, reactivateCurrentAssociationProject, getCurrentAssociationProject, getCurrentAssociationProjects, patchCurrentAssociationProject, postCurrentAssociationProject } from '../controllers/project.controller.ts'
import { deleteCurrentProjectProp, getCurrentProjectProps, postCurrentProjectProp, postProjectPropReservation } from '../controllers/project-prop.controller.ts'
import { getConversation, getConversations, getMessage, getMessageRecipients, getMessages, getUnreadMessageCount, postMessage, searchConversations } from '../controllers/message.controller.ts'
import {
  getPlatformAssociationsHandler,
  getPlatformUsersHandler,
  patchPlatformAssociationStatus,
  patchPlatformUserStatus,
  postPlatformAssociation,
  postPlatformAssociationAdmin,
} from '../controllers/platform-administration.controller.ts'

const associationRouter = Router()
associationRouter.get(
  '/platform/associations',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PLATFORM),
  getPlatformAssociationsHandler,
)
associationRouter.post(
  '/platform/associations',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PLATFORM),
  postPlatformAssociation,
)
associationRouter.patch(
  '/platform/associations/:associationId/status',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PLATFORM),
  patchPlatformAssociationStatus,
)
associationRouter.post(
  '/platform/associations/:associationId/admins',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PLATFORM),
  postPlatformAssociationAdmin,
)
associationRouter.get(
  '/platform/users',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PLATFORM),
  getPlatformUsersHandler,
)
associationRouter.patch(
  '/platform/users/:userId/status',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PLATFORM),
  patchPlatformUserStatus,
)
associationRouter.get('/messages/recipients', requireAuthentication, requirePermission(PERMISSIONS.USE_MESSAGES), getMessageRecipients)
associationRouter.get('/messages/unread-count', requireAuthentication, requirePermission(PERMISSIONS.USE_MESSAGES), getUnreadMessageCount)
associationRouter.get('/messages/conversations', requireAuthentication, requirePermission(PERMISSIONS.USE_MESSAGES), getConversations)
associationRouter.post('/messages/conversations/search', requireAuthentication, requirePermission(PERMISSIONS.USE_MESSAGES), searchConversations)
associationRouter.get('/messages/conversations/:messageId', requireAuthentication, requirePermission(PERMISSIONS.USE_MESSAGES), getConversation)
associationRouter.get('/messages', requireAuthentication, requirePermission(PERMISSIONS.USE_MESSAGES), getMessages)
associationRouter.post('/messages', requireAuthentication, requirePermission(PERMISSIONS.USE_MESSAGES), postMessage)
associationRouter.get('/messages/:messageId', requireAuthentication, requirePermission(PERMISSIONS.USE_MESSAGES), getMessage)
const publicPropSearchRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_request, response) => {
    response.status(429).json({ error: 'For mange søgninger. Prøv igen senere.' })
  },
})
const publicPropLoanRequestRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_request, response) => {
    response.status(429).json({ error: 'For mange låneanmodninger. Prøv igen senere.' })
  },
})

associationRouter.get(
  '/props/recent',
  requireAuthentication,
  requirePermission(PERMISSIONS.SEARCH_PROPS),
  getRecentPublicPropResults,
)
associationRouter.get(
  '/props/search',
  requireAuthentication,
  publicPropSearchRateLimit,
  getPublicPropSearchResults,
)
associationRouter.get('/associations', requireAuthentication, getAssociations)
associationRouter.get('/associations/overview', requireAuthentication, getAssociationsOverview)
associationRouter.get(
  '/props/:propId',
  requireAuthentication,
  requirePermission(PERMISSIONS.SEARCH_PROPS),
  getPublicPropDetailById,
)
associationRouter.post(
  '/props/:propId/loans',
  requireAuthentication,
  requirePermission(PERMISSIONS.REQUEST_LOANS),
  publicPropLoanRequestRateLimit,
  postPublicPropLoanRequest,
)
associationRouter.get(
  '/props/:propId/images/:imageId',
  requireAuthentication,
  requirePermission(PERMISSIONS.SEARCH_PROPS),
  getSearchImage,
  imageErrorHandler,
)
associationRouter.get('/associations/current', requireAuthentication, requirePermission(PERMISSIONS.MANAGE_PROPS), getCurrentAssociation)
associationRouter.get(
  '/associations/current/projects',
  requireAuthentication,
  requirePermission(PERMISSIONS.VIEW_PROJECTS),
  getCurrentAssociationProjects,
)
associationRouter.post(
  '/associations/current/projects',
  requireAuthentication,
  requirePermission(PERMISSIONS.CREATE_PROJECTS),
  postCurrentAssociationProject,
)
associationRouter.get(
  '/associations/current/projects/:projectId',
  requireAuthentication,
  requirePermission(PERMISSIONS.VIEW_PROJECTS),
  getCurrentAssociationProject,
)
associationRouter.patch(
  '/associations/current/projects/:projectId',
  requireAuthentication,
  requirePermission(PERMISSIONS.UPDATE_PROJECTS),
  patchCurrentAssociationProject,
)
associationRouter.post(
  '/associations/current/projects/:projectId/complete',
  requireAuthentication,
  requirePermission(PERMISSIONS.UPDATE_PROJECTS),
  completeCurrentAssociationProject,
)
associationRouter.post(
  '/associations/current/projects/:projectId/reactivate',
  requireAuthentication,
  requirePermission(PERMISSIONS.UPDATE_PROJECTS),
  reactivateCurrentAssociationProject,
)
associationRouter.get(
  '/associations/current/projects/:projectId/props',
  requireAuthentication,
  requirePermission(PERMISSIONS.VIEW_PROJECTS),
  getCurrentProjectProps,
)
associationRouter.post(
  '/associations/current/projects/:projectId/props',
  requireAuthentication,
  requirePermission(PERMISSIONS.UPDATE_PROJECTS),
  postCurrentProjectProp,
)
associationRouter.delete(
  '/associations/current/projects/:projectId/props/:propId',
  requireAuthentication,
  requirePermission(PERMISSIONS.UPDATE_PROJECTS),
  deleteCurrentProjectProp,
)
associationRouter.post(
  '/associations/current/projects/:projectId/props/:propId/reservation',
  requireAuthentication,
  requirePermission(PERMISSIONS.UPDATE_PROJECTS),
  postProjectPropReservation,
)
associationRouter.get(
  '/associations/current/loans',
  requireAuthentication,
  requirePermission(PERMISSIONS.VIEW_LOANS),
  getCurrentAssociationLoans,
)
associationRouter.get(
  '/associations/current/loans/:loanId',
  requireAuthentication,
  requirePermission(PERMISSIONS.VIEW_LOANS),
  getCurrentAssociationLoan,
)
associationRouter.get(
  '/associations/current/loans/:loanId/images/:imageId',
  requireAuthentication,
  requirePermission(PERMISSIONS.VIEW_LOANS),
  getLoanImage,
  imageErrorHandler,
)
associationRouter.patch(
  '/associations/current/loans/:loanId',
  requireAuthentication,
  requirePermission(PERMISSIONS.VIEW_LOANS),
  patchCurrentAssociationLoan,
)
associationRouter.get(
  '/associations/current/users',
  requireAuthentication,
  requirePermission(PERMISSIONS.CREATE_ASSOCIATION_USERS),
  getCurrentAssociationUsers,
)
associationRouter.post(
  '/associations/current/users',
  requireAuthentication,
  requirePermission(PERMISSIONS.CREATE_ASSOCIATION_USERS),
  postCurrentAssociationUser,
)
associationRouter.post(
  '/associations/current/users/:userId/invitation',
  requireAuthentication,
  requirePermission(PERMISSIONS.CREATE_ASSOCIATION_USERS),
  postCurrentAssociationUserInvitation,
)
associationRouter.get(
  '/associations/current/props',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PROPS),
  getCurrentAssociationProps,
)
associationRouter.post(
  '/associations/current/props',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PROPS),
  postCurrentAssociationProp,
)
associationRouter.post(
  '/associations/current/props/:propId/images',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PROPS),
  raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: 5 * 1024 * 1024 }),
  uploadImage,
  imageErrorHandler,
)
associationRouter.get(
  '/associations/current/props/:propId/images/:imageId',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PROPS),
  getImage,
  imageErrorHandler,
)
associationRouter.delete(
  '/associations/current/props/:propId/images/:imageId',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PROPS),
  deleteImage,
  imageErrorHandler,
)
associationRouter.patch(
  '/associations/current/props/:propId',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PROPS),
  patchCurrentAssociationProp,
)
associationRouter.delete(
  '/associations/current/props/:propId',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PROPS),
  deleteCurrentAssociationProp,
)
associationRouter.get(
  '/associations/current/props/:propId/reservations',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PROPS),
  getCurrentPropReservations,
)
associationRouter.post(
  '/associations/current/props/:propId/reservations',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PROPS),
  postCurrentPropReservation,
)
associationRouter.delete(
  '/associations/current/props/:propId/reservations/:reservationId',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PROPS),
  deleteCurrentPropReservation,
)
associationRouter.patch(
  '/associations/current',
  requireAuthentication,
  requirePermission(PERMISSIONS.UPDATE_ASSOCIATION),
  patchCurrentAssociation,
)
associationRouter.post(
  '/associations/current/storage-locations',
  requireAuthentication,
  requirePermission(PERMISSIONS.UPDATE_ASSOCIATION),
  postCurrentAssociationStorageLocation,
)
associationRouter.patch(
  '/associations/current/storage-locations/:locationId',
  requireAuthentication,
  requirePermission(PERMISSIONS.UPDATE_ASSOCIATION),
  patchCurrentAssociationStorageLocation,
)
associationRouter.delete(
  '/associations/current/storage-locations/:locationId',
  requireAuthentication,
  requirePermission(PERMISSIONS.UPDATE_ASSOCIATION),
  deleteCurrentAssociationStorageLocation,
)

export default associationRouter
