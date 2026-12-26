import type { ObjectId } from 'mongodb'

export const ROLES = {
  ASSOCIATION_ADMIN: 'associationAdmin',
  PROP_MANAGER: 'propManager',
  SEARCH_USER: 'searchUser',
  SUPER_ADMIN: 'superAdmin',
} as const

export type UserRole = (typeof ROLES)[keyof typeof ROLES]

export const PERMISSIONS = {
  CREATE_ASSOCIATION_USERS: 'createAssociationUsers',
  UPDATE_ASSOCIATION: 'updateAssociation',
  MANAGE_PROPS: 'manageProps',
  SEARCH_PROPS: 'searchProps',
  REQUEST_LOANS: 'requestLoans',
  APPROVE_LOANS: 'approveLoans',
  VIEW_LOANS: 'viewLoans',
  VIEW_PROJECTS: 'viewProjects',
  CREATE_PROJECTS: 'createProjects',
  UPDATE_PROJECTS: 'updateProjects',
  CANCEL_LOANS: 'cancelLoans',
  USE_MESSAGES: 'useMessages',
  MANAGE_PLATFORM: 'managePlatform',
} as const

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS]

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  [ROLES.SUPER_ADMIN]: [PERMISSIONS.MANAGE_PLATFORM, PERMISSIONS.SEARCH_PROPS],
  [ROLES.ASSOCIATION_ADMIN]: Object.values(PERMISSIONS).filter((permission) => permission !== PERMISSIONS.MANAGE_PLATFORM),
  [ROLES.PROP_MANAGER]: [
    PERMISSIONS.MANAGE_PROPS,
    PERMISSIONS.SEARCH_PROPS,
    PERMISSIONS.REQUEST_LOANS,
    PERMISSIONS.APPROVE_LOANS,
    PERMISSIONS.VIEW_LOANS,
    PERMISSIONS.VIEW_PROJECTS,
    PERMISSIONS.CREATE_PROJECTS,
    PERMISSIONS.UPDATE_PROJECTS,
    PERMISSIONS.CANCEL_LOANS,
    PERMISSIONS.USE_MESSAGES,
  ],
  [ROLES.SEARCH_USER]: [PERMISSIONS.SEARCH_PROPS],
}

export interface UserDocument {
  firstName: string
  lastName: string
  userName: string
  email: string
  emailVerifiedAt?: Date
  messageEligibilityRevision?: number
  emailVerificationTokenHash?: string
  emailVerificationExpiresAt?: Date
  invitationTokenHash?: string
  invitationExpiresAt?: Date
  passwordHash: string
  passwordResetTokenHash?: string
  passwordResetExpiresAt?: Date
  role: UserRole
  associationId: ObjectId | null
  disabledAt?: Date
  createdAt: Date
  updatedAt: Date
}

export interface InitialAdminInput {
  associationName: unknown
  firstName: unknown
  lastName: unknown
  userName: unknown
  email: unknown
  password: unknown
}

export interface ValidatedInitialAdminInput {
  associationName: string
  firstName: string
  lastName: string
  userName: string
  email: string
  password: string
}

export type SuperAdminInput = Omit<InitialAdminInput, 'associationName'>
export type ValidatedSuperAdminInput = Omit<ValidatedInitialAdminInput, 'associationName'>