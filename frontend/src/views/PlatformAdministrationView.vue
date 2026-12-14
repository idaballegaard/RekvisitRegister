<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { UnauthorizedError } from '../services/auth.service'
import {
  createPlatformAssociation,
  getPlatformAssociations,
  getPlatformUsers,
  invitePlatformAssociationAdmin,
  setPlatformAssociationStatus,
  setPlatformUserStatus,
  type CreatePlatformAdminInput,
  type PlatformAssociation,
  type PlatformContactPerson,
  type PlatformStatus,
  type PlatformUser,
} from '../services/platform-administration.service'

type PlatformTab = 'associations' | 'users'

const router = useRouter()
const activeTab = ref<PlatformTab>('associations')
const associations = ref<PlatformAssociation[]>([])
const users = ref<PlatformUser[]>([])
const searchQuery = ref('')
const isLoading = ref(true)
const loadError = ref('')
const actionError = ref('')
const actionSuccess = ref('')
const isCreatingAssociation = ref(false)
const isInvitingAdmin = ref(false)
const changingAssociationId = ref<string | null>(null)
const changingUserId = ref<string | null>(null)

const associationForm = reactive<{ name: string; contactPerson: PlatformContactPerson }>({
  name: '',
  contactPerson: { name: '', email: '', phone: '' },
})
const adminForm = reactive<CreatePlatformAdminInput & { associationId: string }>({
  associationId: '',
  firstName: '',
  lastName: '',
  userName: '',
  email: '',
})

const activeAssociations = computed(() => associations.value.filter(({ status }) => status === 'active'))
const filteredAssociations = computed(() => {
  const query = searchQuery.value.trim().toLocaleLowerCase('da')
  if (!query) return associations.value
  return associations.value.filter((association) => [
    association.name,
    association.contactPerson?.name,
    association.contactPerson?.email,
  ].some((value) => value?.toLocaleLowerCase('da').includes(query)))
})
const filteredUsers = computed(() => {
  const query = searchQuery.value.trim().toLocaleLowerCase('da')
  if (!query) return users.value
  return users.value.filter((user) => [
    `${user.firstName} ${user.lastName}`,
    user.userName,
    user.email,
    user.associationName,
    roleName(user.role),
  ].some((value) => value?.toLocaleLowerCase('da').includes(query)))
})
const displayedCount = computed(() => activeTab.value === 'associations'
  ? filteredAssociations.value.length
  : filteredUsers.value.length)

function roleName(role: PlatformUser['role']): string {
  return {
    associationAdmin: 'Foreningsansvarlig',
    propManager: 'Rekvisitansvarlig',
    searchUser: 'Søgebruger',
    superAdmin: 'Superadmin',
  }[role]
}

function statusName(status: PlatformUser['status'] | PlatformStatus): string {
  return {
    active: 'Aktiv',
    disabled: 'Spærret',
    pending: 'Afventer invitation',
    unverified: 'E-mail ikke bekræftet',
  }[status]
}

function statusClass(status: PlatformUser['status'] | PlatformStatus): string {
  if (status === 'active') return 'bg-green-50 text-green-800'
  if (status === 'disabled') return 'bg-red-50 text-red-800'
  return 'bg-amber-50 text-amber-800'
}

function clearActionMessages(): void {
  actionError.value = ''
  actionSuccess.value = ''
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

async function loadData(): Promise<void> {
  isLoading.value = true
  loadError.value = ''
  try {
    const [associationList, userList] = await Promise.all([
      getPlatformAssociations(),
      getPlatformUsers(),
    ])
    associations.value = associationList
    users.value = userList
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    loadError.value = errorMessage(error, 'Platformadministrationen kunne ikke indlæses.')
  } finally {
    isLoading.value = false
  }
}

async function submitAssociation(): Promise<void> {
  clearActionMessages()
  isCreatingAssociation.value = true
  try {
    const association = await createPlatformAssociation({
      name: associationForm.name,
      contactPerson: { ...associationForm.contactPerson },
    })
    associations.value = [...associations.value, association]
      .sort((left, right) => left.name.localeCompare(right.name, 'da'))
    associationForm.name = ''
    associationForm.contactPerson = { name: '', email: '', phone: '' }
    actionSuccess.value = `${association.name} er oprettet.`
  } catch (error) {
    actionError.value = errorMessage(error, 'Foreningen kunne ikke oprettes.')
  } finally {
    isCreatingAssociation.value = false
  }
}

async function changeAssociationStatus(association: PlatformAssociation): Promise<void> {
  const nextStatus: PlatformStatus = association.status === 'active' ? 'disabled' : 'active'
  const action = nextStatus === 'disabled' ? 'deaktivere' : 'genaktivere'
  if (!window.confirm(`Er du sikker på, at du vil ${action} ${association.name}?`)) return

  clearActionMessages()
  changingAssociationId.value = association.id
  try {
    const updated = await setPlatformAssociationStatus(association.id, nextStatus)
    associations.value = associations.value.map((item) => item.id === updated.id ? updated : item)
    actionSuccess.value = nextStatus === 'disabled'
      ? `${association.name} er deaktiveret. Tilknyttede data og historik er bevaret.`
      : `${association.name} er genaktiveret.`
  } catch (error) {
    actionError.value = errorMessage(error, 'Foreningens status kunne ikke ændres.')
  } finally {
    changingAssociationId.value = null
  }
}

async function submitAdminInvitation(): Promise<void> {
  clearActionMessages()
  if (!adminForm.associationId) {
    actionError.value = 'Vælg en aktiv forening til den foreningsansvarlige.'
    return
  }
  isInvitingAdmin.value = true
  try {
    const { associationId, ...input } = adminForm
    const user = await invitePlatformAssociationAdmin(associationId, input)
    users.value = [...users.value, user]
      .sort((left, right) => `${left.firstName} ${left.lastName}`.localeCompare(`${right.firstName} ${right.lastName}`, 'da'))
    adminForm.firstName = ''
    adminForm.lastName = ''
    adminForm.userName = ''
    adminForm.email = ''
    actionSuccess.value = `Invitationen til ${user.firstName} ${user.lastName} er sendt.`
  } catch (error) {
    actionError.value = errorMessage(error, 'Foreningsansvarlig kunne ikke inviteres.')
  } finally {
    isInvitingAdmin.value = false
  }
}

async function changeUserStatus(user: PlatformUser): Promise<void> {
  const nextStatus: PlatformStatus = user.status === 'disabled' ? 'active' : 'disabled'
  const action = nextStatus === 'disabled' ? 'spærre' : 'genaktivere'
  if (!window.confirm(`Er du sikker på, at du vil ${action} ${user.firstName} ${user.lastName}?`)) return

  clearActionMessages()
  changingUserId.value = user.id
  try {
    const updated = await setPlatformUserStatus(user.id, nextStatus)
    users.value = users.value.map((item) => item.id === updated.id
      ? { ...item, status: updated.status }
      : item)
    actionSuccess.value = nextStatus === 'disabled'
      ? `${user.firstName} ${user.lastName} er spærret. Brugerens historik er bevaret.`
      : `${user.firstName} ${user.lastName} er genaktiveret.`
  } catch (error) {
    actionError.value = errorMessage(error, 'Brugerens status kunne ikke ændres.')
  } finally {
    changingUserId.value = null
  }
}

onMounted(loadData)
</script>

<template>
  <main class="mx-auto w-full max-w-7xl flex-1 px-8 py-12 max-[700px]:px-5 max-[700px]:py-8">
    <header class="mb-7">
      <p class="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-medium">
        Superadmin
      </p>
      <h1 class="text-3xl font-bold text-brand max-[700px]:text-2xl">
        Platformadministration
      </h1>
      <p class="mt-3 max-w-3xl text-base leading-7 text-gray-medium">
        Administrér foreninger og brugerkonti på tværs af platformen. Spærring og deaktivering bevarer historik og tilknyttede data.
      </p>
    </header>

    <div class="mb-7">
      <div role="tablist" aria-label="Platformadministration" class="flex border-b border-[#e2e0e0]">
        <button
          id="platform-tab-associations"
          type="button"
          role="tab"
          aria-controls="platform-panel-associations"
          :aria-selected="activeTab === 'associations'"
          class="min-h-12 border-b-[3px] px-4 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          :class="activeTab === 'associations' ? 'border-brand font-bold text-brand' : 'border-transparent text-gray-medium'"
          @click="activeTab = 'associations'; searchQuery = ''; clearActionMessages()"
        >
          Foreninger
          <span class="ml-1 text-sm">({{ associations.length }})</span>
        </button>
        <button
          id="platform-tab-users"
          type="button"
          role="tab"
          aria-controls="platform-panel-users"
          :aria-selected="activeTab === 'users'"
          class="min-h-12 border-b-[3px] px-4 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          :class="activeTab === 'users' ? 'border-brand font-bold text-brand' : 'border-transparent text-gray-medium'"
          @click="activeTab = 'users'; searchQuery = ''; clearActionMessages()"
        >
          Brugere
          <span class="ml-1 text-sm">({{ users.length }})</span>
        </button>
      </div>
    </div>

    <p v-if="actionError" class="mb-5 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
      {{ actionError }}
    </p>
    <p v-if="actionSuccess" class="mb-5 rounded border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800" role="status">
      {{ actionSuccess }}
    </p>
    <p v-if="isLoading" class="py-8 text-base text-gray-medium" role="status">
      Henter platformoplysninger…
    </p>
    <p v-else-if="loadError" class="py-8 text-base text-brand" role="alert">
      {{ loadError }}
      <button class="ml-2 underline underline-offset-2" type="button" @click="loadData">Prøv igen</button>
    </p>

    <section
      v-else-if="activeTab === 'associations'"
      id="platform-panel-associations"
      role="tabpanel"
      aria-labelledby="platform-tab-associations"
      tabindex="0"
      class="grid items-start gap-8 min-[700px]:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]"
    >
      <div>
        <div class="mb-5 flex flex-wrap items-baseline justify-between gap-3">
          <h2 class="text-xl font-bold text-brand">Foreninger</h2>
          <p class="text-sm text-gray-medium">{{ displayedCount }} vist</p>
        </div>
        <label class="mb-5 grid max-w-md gap-1.5 text-sm text-gray-medium" for="platform-search">
          Søg i foreninger
          <input
            id="platform-search"
            v-model="searchQuery"
            type="search"
            class="h-control rounded border border-gray-light px-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-brand"
            placeholder="Navn eller kontaktperson"
          />
        </label>
        <p v-if="filteredAssociations.length === 0" class="rounded border border-[#e2e0e0] px-5 py-8 text-gray-medium">
          {{ associations.length ? 'Ingen foreninger matcher søgningen.' : 'Der er endnu ikke oprettet foreninger.' }}
        </p>
        <ul v-else class="grid gap-3">
          <li
            v-for="association in filteredAssociations"
            :key="association.id"
            class="rounded border border-[#e2e0e0] p-5"
          >
            <div class="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h3 class="text-lg font-semibold">{{ association.name }}</h3>
                <p class="mt-1 text-sm text-gray-medium">
                  {{ association.contactPerson?.name || 'Ingen kontaktperson' }}
                  <span v-if="association.contactPerson?.email"> · {{ association.contactPerson.email }}</span>
                  <span v-if="association.contactPerson?.phone"> · {{ association.contactPerson.phone }}</span>
                </p>
              </div>
              <span class="rounded-full px-3 py-1 text-sm font-semibold" :class="statusClass(association.status)">
                {{ association.status === 'active' ? 'Aktiv' : 'Deaktiveret' }}
              </span>
            </div>
            <div class="mt-4 flex flex-wrap items-center gap-4">
              <button
                type="button"
                class="text-sm font-semibold text-brand underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                :disabled="changingAssociationId === association.id"
                @click="changeAssociationStatus(association)"
              >
                {{ changingAssociationId === association.id
                  ? 'Gemmer…'
                  : association.status === 'active'
                    ? 'Deaktivér forening'
                    : 'Genaktivér forening' }}
              </button>
              <span v-if="association.createdAt" class="text-xs text-gray-medium">
                Oprettet {{ new Date(association.createdAt).toLocaleDateString('da-DK') }}
              </span>
              <span v-else class="text-xs text-gray-medium">
                Oprettelsesdato ukendt
              </span>
            </div>
          </li>
        </ul>
      </div>

      <form class="grid gap-4 border-l border-[#e2e0e0] pl-8 max-[699px]:border-l-0 max-[699px]:border-t max-[699px]:pt-6 max-[699px]:pl-0" @submit.prevent="submitAssociation">
        <div>
          <h2 class="text-lg font-bold text-brand">Opret forening</h2>
          <p class="mt-1 text-sm text-gray-medium">Kontaktoplysningerne vises i foreningsoversigten.</p>
        </div>
        <label class="grid gap-1.5 text-sm text-gray-medium" for="platform-association-name">
          Foreningens navn
          <input
            id="platform-association-name"
            v-model.trim="associationForm.name"
            class="h-control rounded border border-gray-light px-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-brand"
            maxlength="120"
            required
          />
        </label>
        <label class="grid gap-1.5 text-sm text-gray-medium" for="platform-contact-name">
          Kontaktperson
          <input
            id="platform-contact-name"
            v-model.trim="associationForm.contactPerson.name"
            class="h-control rounded border border-gray-light px-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-brand"
            maxlength="120"
            required
          />
        </label>
        <label class="grid gap-1.5 text-sm text-gray-medium" for="platform-contact-email">
          Kontaktpersonens e-mail
          <input
            id="platform-contact-email"
            v-model.trim="associationForm.contactPerson.email"
            type="email"
            class="h-control rounded border border-gray-light px-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-brand"
            maxlength="254"
            required
          />
        </label>
        <label class="grid gap-1.5 text-sm text-gray-medium" for="platform-contact-phone">
          Kontaktpersonens telefon
          <input
            id="platform-contact-phone"
            v-model.trim="associationForm.contactPerson.phone"
            type="tel"
            class="h-control rounded border border-gray-light px-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-brand"
            maxlength="50"
            required
          />
        </label>
        <button
          class="action-button rounded-[4px] border-0 bg-brand font-semibold text-white hover:bg-[#7d0202] disabled:cursor-not-allowed disabled:opacity-60"
          type="submit"
          :disabled="isCreatingAssociation"
        >
          {{ isCreatingAssociation ? 'Opretter…' : 'Opret forening' }}
        </button>
      </form>
    </section>

    <section
      v-else
      id="platform-panel-users"
      role="tabpanel"
      aria-labelledby="platform-tab-users"
      tabindex="0"
      class="grid items-start gap-8 min-[700px]:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]"
    >
      <div>
        <div class="mb-5 flex flex-wrap items-baseline justify-between gap-3">
          <h2 class="text-xl font-bold text-brand">Brugere</h2>
          <p class="text-sm text-gray-medium">{{ displayedCount }} vist</p>
        </div>
        <label class="mb-5 grid max-w-md gap-1.5 text-sm text-gray-medium" for="platform-search">
          Søg i brugere
          <input
            id="platform-search"
            v-model="searchQuery"
            type="search"
            class="h-control rounded border border-gray-light px-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-brand"
            placeholder="Navn, e-mail eller forening"
          />
        </label>
        <p v-if="filteredUsers.length === 0" class="rounded border border-[#e2e0e0] px-5 py-8 text-gray-medium">
          {{ users.length ? 'Ingen brugere matcher søgningen.' : 'Der er endnu ikke oprettet brugere.' }}
        </p>
        <ul v-else class="grid gap-3">
          <li
            v-for="user in filteredUsers"
            :key="user.id"
            class="rounded border border-[#e2e0e0] p-5"
          >
            <div class="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h3 class="font-semibold">{{ user.firstName }} {{ user.lastName }}</h3>
                <p class="mt-1 text-sm text-gray-medium">{{ user.userName }} · {{ user.email }}</p>
                <p class="mt-1 text-sm text-gray-medium">
                  {{ user.associationName || 'Ingen foreningstilknytning' }}
                </p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <span class="rounded-full bg-[#f5f4f4] px-3 py-1 text-sm text-gray-dark">{{ roleName(user.role) }}</span>
                <span class="rounded-full px-3 py-1 text-sm font-semibold" :class="statusClass(user.status)">
                  {{ statusName(user.status) }}
                </span>
              </div>
            </div>
            <div class="mt-4">
              <button
                type="button"
                class="text-sm font-semibold text-brand underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                :disabled="changingUserId === user.id"
                @click="changeUserStatus(user)"
              >
                {{ changingUserId === user.id
                  ? 'Gemmer…'
                  : user.status === 'disabled'
                    ? 'Genaktivér bruger'
                    : 'Spær bruger' }}
              </button>
              <p v-if="user.role === 'superAdmin'" class="mt-2 text-xs text-gray-medium">
                Platformen forhindrer spærring af den sidste aktive superadmin.
              </p>
            </div>
          </li>
        </ul>
      </div>

      <form class="grid gap-4 border-l border-[#e2e0e0] pl-8 max-[699px]:border-l-0 max-[699px]:border-t max-[699px]:pt-6 max-[699px]:pl-0" @submit.prevent="submitAdminInvitation">
        <div>
          <h2 class="text-lg font-bold text-brand">Opret foreningsansvarlig</h2>
          <p class="mt-1 text-sm text-gray-medium">
            Brugeren får en e-mailinvitation og vælger selv sin adgangskode.
          </p>
        </div>
        <label class="grid gap-1.5 text-sm text-gray-medium" for="platform-admin-association">
          Forening
          <select
            id="platform-admin-association"
            v-model="adminForm.associationId"
            class="h-control rounded border border-gray-light bg-white px-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-brand"
            required
          >
            <option value="" disabled>Vælg en aktiv forening</option>
            <option v-for="association in activeAssociations" :key="association.id" :value="association.id">
              {{ association.name }}
            </option>
          </select>
        </label>
        <p v-if="activeAssociations.length === 0" class="text-sm text-amber-800">
          Opret eller genaktivér en forening, før du inviterer en foreningsansvarlig.
        </p>
        <label class="grid gap-1.5 text-sm text-gray-medium" for="platform-admin-first-name">
          Fornavn
          <input id="platform-admin-first-name" v-model.trim="adminForm.firstName" class="h-control rounded border border-gray-light px-3 text-base focus-visible:outline-2 focus-visible:outline-brand" maxlength="120" autocomplete="given-name" required />
        </label>
        <label class="grid gap-1.5 text-sm text-gray-medium" for="platform-admin-last-name">
          Efternavn
          <input id="platform-admin-last-name" v-model.trim="adminForm.lastName" class="h-control rounded border border-gray-light px-3 text-base focus-visible:outline-2 focus-visible:outline-brand" maxlength="120" autocomplete="family-name" required />
        </label>
        <label class="grid gap-1.5 text-sm text-gray-medium" for="platform-admin-username">
          Brugernavn
          <input id="platform-admin-username" v-model.trim="adminForm.userName" class="h-control rounded border border-gray-light px-3 text-base focus-visible:outline-2 focus-visible:outline-brand" minlength="3" maxlength="32" autocomplete="off" required />
        </label>
        <label class="grid gap-1.5 text-sm text-gray-medium" for="platform-admin-email">
          E-mail
          <input id="platform-admin-email" v-model.trim="adminForm.email" type="email" class="h-control rounded border border-gray-light px-3 text-base focus-visible:outline-2 focus-visible:outline-brand" maxlength="254" autocomplete="email" required />
        </label>
        <button
          class="action-button rounded-[4px] border-0 bg-brand font-semibold text-white hover:bg-[#7d0202] disabled:cursor-not-allowed disabled:opacity-60"
          type="submit"
          :disabled="isInvitingAdmin || activeAssociations.length === 0"
        >
          {{ isInvitingAdmin ? 'Sender invitation…' : 'Opret og invitér' }}
        </button>
      </form>
    </section>
  </main>
</template>
