<script setup lang="ts">
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { clearAuthSession, currentUserRole } from '../services/auth.service'

const route = useRoute()
const router = useRouter()
const menuOpen = ref(false)
const profileMenuOpen = ref(false)
const navigation = ref<HTMLElement | null>(null)
const menuButton = ref<HTMLButtonElement | null>(null)
const profileMenu = ref<HTMLElement | null>(null)
const profileButton = ref<HTMLButtonElement | null>(null)
let mobileQuery: MediaQueryList | undefined
const activeSection = computed(() => {
  if (route.name === 'home' || route.name === 'search-prop-detail') return 'home'
  if (route.name === 'associations') return 'associations'
  if (route.name === 'profile') return 'profile'
  if (route.name === 'platform-administration') return 'platform'
  if (route.name === 'admin' || route.name === 'admin-prop-create' || route.name === 'admin-prop-detail') {
    return 'admin'
  }
  return null
})

function closeMenu(): void {
  menuOpen.value = false
}

function closeProfileMenu(): void {
  profileMenuOpen.value = false
}

async function logout(): Promise<void> {
  clearAuthSession()
  closeMenu()
  closeProfileMenu()
  await router.replace({ name: 'login' })
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    if (profileMenuOpen.value) {
      closeProfileMenu()
      void nextTick(() => profileButton.value?.focus())
    } else if (menuOpen.value) {
      closeMenu()
      void nextTick(() => menuButton.value?.focus())
    }
  }
}

function onPointerDown(event: PointerEvent): void {
  if (event.target instanceof Node) {
    if (menuOpen.value && !navigation.value?.contains(event.target)) closeMenu()
    if (profileMenuOpen.value && !profileMenu.value?.contains(event.target)) closeProfileMenu()
  }
}

function onViewportChange(event: MediaQueryListEvent): void {
  if (!event.matches) {
    closeMenu()
    closeProfileMenu()
  }
}

watch(() => route.fullPath, () => {
  closeMenu()
  closeProfileMenu()
})
onMounted(() => {
  document.addEventListener('keydown', onKeydown)
  document.addEventListener('pointerdown', onPointerDown)
  mobileQuery = window.matchMedia?.('(width < 700px)')
  mobileQuery?.addEventListener('change', onViewportChange)
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  document.removeEventListener('pointerdown', onPointerDown)
  mobileQuery?.removeEventListener('change', onViewportChange)
})
</script>

<template>
  <header class="border-t-[6px] border-brand border-b border-b-[#e2e0e0] bg-white font-sans">
    <nav
      ref="navigation"
      class="relative flex min-h-[88px] items-center justify-between gap-x-8 px-8 max-[700px]:min-h-[68px] max-[700px]:gap-x-4 max-[700px]:px-5"
      aria-label="Hovednavigation"
    >
      <span class="shrink-0 py-4 text-[26px] leading-tight font-bold text-brand">
        Rekvisit Register
      </span>
      <button
        ref="menuButton"
        type="button"
        class="hidden size-11 shrink-0 items-center justify-center rounded text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand max-[700px]:inline-flex"
        :aria-label="menuOpen ? 'Luk menu' : 'Åbn menu'"
        :aria-expanded="menuOpen"
        aria-controls="site-navigation-links"
        @click="menuOpen = !menuOpen"
      >
        <svg v-if="!menuOpen" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M3 6h18M3 12h18M3 18h18" />
        </svg>
        <svg v-else width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M5 5l14 14M19 5 5 19" />
        </svg>
      </button>
      <div
        id="site-navigation-links"
        class="flex flex-wrap items-center gap-x-7 max-[700px]:absolute max-[700px]:top-full max-[700px]:right-5 max-[700px]:z-50 max-[700px]:w-[min(18rem,calc(100vw-2.5rem))] max-[700px]:flex-col max-[700px]:items-stretch max-[700px]:gap-0 max-[700px]:rounded max-[700px]:border max-[700px]:border-[#e2e0e0] max-[700px]:bg-white max-[700px]:p-3 max-[700px]:shadow-lg"
        :class="menuOpen ? 'max-[700px]:flex' : 'max-[700px]:hidden'"
      >
        <RouterLink
          :to="{ name: 'home' }"
          :aria-current="activeSection === 'home' ? 'page' : undefined"
          class="inline-flex min-h-[56px] items-center border-b-[3px] text-lg no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand max-[700px]:min-h-11 max-[700px]:px-3"
          :class="activeSection === 'home' && !profileMenuOpen
            ? 'border-brand font-bold text-brand'
            : 'border-transparent text-gray-medium hover:text-brand'"
          @click="closeMenu"
        >
          Rekvisitter
        </RouterLink>
        <RouterLink
          :to="{ name: 'associations' }"
          :aria-current="activeSection === 'associations' ? 'page' : undefined"
          class="inline-flex min-h-[56px] items-center border-b-[3px] text-lg no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand max-[700px]:min-h-11 max-[700px]:px-3"
          :class="activeSection === 'associations' && !profileMenuOpen
            ? 'border-brand font-bold text-brand'
            : 'border-transparent text-gray-medium hover:text-brand'"
          @click="closeMenu"
        >
          Teaterforeninger
        </RouterLink>
        <RouterLink
          v-if="currentUserRole === 'associationAdmin' || currentUserRole === 'propManager'"
          :to="{ name: 'admin' }"
          :aria-current="activeSection === 'admin' ? 'page' : undefined"
          class="inline-flex min-h-[56px] items-center border-b-[3px] text-lg no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand max-[700px]:min-h-11 max-[700px]:px-3"
          :class="activeSection === 'admin' && !profileMenuOpen
            ? 'border-brand font-bold text-brand'
            : 'border-transparent text-gray-medium hover:text-brand'"
          @click="closeMenu"
        >
          Adminpanel
        </RouterLink>
        <RouterLink
          v-if="currentUserRole === 'superAdmin'"
          :to="{ name: 'platform-administration' }"
          :aria-current="activeSection === 'platform' ? 'page' : undefined"
          class="inline-flex min-h-[56px] items-center border-b-[3px] text-lg no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand max-[700px]:min-h-11 max-[700px]:px-3"
          :class="activeSection === 'platform' && !profileMenuOpen
            ? 'border-brand font-bold text-brand'
            : 'border-transparent text-gray-medium hover:text-brand'"
          @click="closeMenu"
        >
          Platformadministration
        </RouterLink>
        <div ref="profileMenu" class="relative">
          <button
            ref="profileButton"
            type="button"
            :aria-current="activeSection === 'profile' ? 'page' : undefined"
            aria-haspopup="menu"
            :aria-expanded="profileMenuOpen"
            aria-controls="profile-menu"
            class="inline-flex min-h-[56px] items-center gap-2 border-b-[3px] text-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand max-[700px]:min-h-11 max-[700px]:px-3"
            :class="activeSection === 'profile' || profileMenuOpen
              ? 'border-brand font-bold text-brand'
              : 'border-transparent text-gray-medium hover:text-brand'"
            @click="profileMenuOpen = !profileMenuOpen"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <circle cx="12" cy="8" r="3.5" />
              <path d="M5 20v-1a7 7 0 0 1 14 0v1" />
            </svg>
            Profil
          </button>
          <div
            v-if="profileMenuOpen"
            id="profile-menu"
            role="group"
            aria-label="Profilvalg"
            class="absolute top-full right-0 z-50 mt-1 flex min-w-40 flex-col rounded border border-[#e2e0e0] bg-white p-1 shadow-lg max-[700px]:static max-[700px]:mt-0 max-[700px]:border-0 max-[700px]:shadow-none"
          >
            <RouterLink
              :to="{ name: 'profile' }"
              class="rounded px-3 py-2 text-base text-gray-dark no-underline hover:bg-dropdown-hover hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
              @click="closeProfileMenu"
            >
              Se profil
            </RouterLink>
            <button
              type="button"
              class="rounded border-0 bg-transparent px-3 py-2 text-left text-base text-gray-dark hover:bg-dropdown-hover hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
              @click="logout"
            >
              Log ud
            </button>
          </div>
        </div>
      </div>
    </nav>
  </header>
</template>
