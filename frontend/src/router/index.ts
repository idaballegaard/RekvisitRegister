import { createRouter, createWebHistory } from 'vue-router'
import {
  currentUserRole,
  getCurrentUser,
  hasAccessToken,
  UnauthorizedError,
} from '../services/auth.service'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior(to, from, savedPosition) {
    if (to.name === 'home') {
      return from.name === 'search-prop-detail' && savedPosition ? savedPosition : { top: 0 }
    }
    return savedPosition ?? false
  },
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('../views/HomeView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/props/:propId',
      name: 'search-prop-detail',
      component: () => import('../views/PublicPropDetailView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/associations',
      name: 'associations',
      component: () => import('../views/AssociationOverviewView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('../views/LoginView.vue'),
    },
    {
      path: '/reset-password',
      name: 'reset-password',
      component: () => import('../views/ResetPasswordView.vue'),
    },
    {
      path: '/verify-email',
      name: 'verify-email',
      component: () => import('../views/VerifyEmailView.vue'),
    },
    {
      path: '/accept-invitation',
      name: 'accept-invitation',
      component: () => import('../views/AcceptInvitationView.vue'),
    },
    {
      path: '/profile',
      name: 'profile',
      component: () => import('../views/ProfileView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/platform',
      name: 'platform-administration',
      component: () => import('../views/PlatformAdministrationView.vue'),
      meta: { requiresAuth: true, platformAdminOnly: true },
    },
    {
      path: '/admin/props/new',
      name: 'admin-prop-create',
      component: () => import('../views/admin/PropCreateView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/admin/props/:propId',
      name: 'admin-prop-detail',
      component: () => import('../views/admin/PropDetailView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/admin',
      name: 'admin',
      component: () => import('../views/admin/AdminView.vue'),
      meta: { requiresAuth: true },
    },
  ],
})

router.beforeEach((to) => {
  if (to.meta.requiresAuth && !hasAccessToken()) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  if (to.meta.platformAdminOnly) {
    return getCurrentUser()
      .then((user) => user.role === 'superAdmin' ? true : { name: 'home' })
      .catch((error: unknown) => {
        if (error instanceof UnauthorizedError) {
          return { name: 'login', query: { redirect: to.fullPath } }
        }
        return currentUserRole.value === 'superAdmin' ? true : { name: 'home' }
      })
  }
  return true
})

export default router
