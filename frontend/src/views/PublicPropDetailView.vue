<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PropImage from '../components/PropImage.vue'
import StyledDatePicker from '../components/StyledDatePicker.vue'
import StyledDropdown from '../components/StyledDropdown.vue'
import { useDanishToday } from '../composables/useDanishToday'
import {
  getPublicPropDetail,
  PublicPropLoanConflictError,
  requestPublicPropLoan,
  type PublicPropDetail,
} from '../services/association.service'
import { getCurrentUser, UnauthorizedError, type CurrentUserProfile } from '../services/auth.service'
import { getCurrentAssociationProjects, type AssociationProject } from '../services/project.service'
import { formatProjectDate } from '../composables/admin/projectDate'

const route = useRoute()
const router = useRouter()
const prop = ref<PublicPropDetail | null>(null)
const profile = ref<CurrentUserProfile | null>(null)
const isLoading = ref(true)
const loadError = ref('')
const fromDate = ref('')
const toDate = ref('')
const borrowerMessage = ref('')
const projects = ref<AssociationProject[]>([])
const selectedProjectId = ref('')
const projectsLoading = ref(false)
const projectsError = ref('')
const requestError = ref('')
const requestSuccess = ref('')
const isRequesting = ref(false)
const isRefreshingPeriods = ref(false)
const periodsNeedRefresh = ref(false)
const refreshError = ref('')
const conflictMessage = ref('')
const imageIndex = ref(0)
const imageDialog = ref<HTMLDialogElement | null>(null)
const isImageDialogOpen = ref(false)
const propId = computed(() => typeof route.params.propId === 'string' ? route.params.propId : '')
const { today, update: updateToday } = useDanishToday()
const endDateMinimum = computed(() => fromDate.value > today.value ? fromDate.value : today.value)
const isOwnAssociation = computed(() => (
  !!prop.value && !!profile.value
  && !!profile.value.associationId
  && prop.value.association.id.toLowerCase() === profile.value.associationId.toLowerCase()
))
const canLinkProject = computed(() => profile.value?.role === 'associationAdmin' || profile.value?.role === 'propManager')
const activeProjects = computed(() => projects.value.filter((project) => project.status === 'Aktivt'))
const projectOptions = computed(() => [
  { value: '', label: 'Intet projekt' },
  ...(selectedProjectId.value && !activeProjects.value.some((project) => project.id === selectedProjectId.value)
    ? [{ value: selectedProjectId.value, label: 'Det valgte projekt er ikke længere aktivt', disabled: true }]
    : []),
  ...activeProjects.value.map((project) => ({
    value: project.id,
    label: `${project.name} (${formatProjectDate(project.startDate)} – ${formatProjectDate(project.endDate)})`,
  })),
])
const selectedProjectAvailable = computed(() => !selectedProjectId.value
  || (!projectsLoading.value && !projectsError.value && activeProjects.value.some((project) => project.id === selectedProjectId.value)))
const overlappingPeriods = computed(() => {
  if (!fromDate.value || !toDate.value || fromDate.value > toDate.value) return []
  return (prop.value?.occupiedPeriods ?? []).filter((period) => (
    period.startDate <= toDate.value && period.endDate >= fromDate.value
  ))
})
const overlappingPendingPeriods = computed(() => {
  if (!fromDate.value || !toDate.value || fromDate.value > toDate.value) return []
  return (prop.value?.pendingLoanPeriods ?? []).filter((period) => (
    period.startDate <= toDate.value && period.endDate >= fromDate.value
  ))
})
const canRequestLoan = computed(() => (
  !!fromDate.value
  && !!toDate.value
  && fromDate.value <= toDate.value
  && fromDate.value >= today.value
  && overlappingPeriods.value.length === 0
  && overlappingPendingPeriods.value.length === 0
  && !isRequesting.value
  && !isRefreshingPeriods.value
  && !periodsNeedRefresh.value
  && !requestSuccess.value
  && !isOwnAssociation.value
  && canLinkProject.value
  && selectedProjectAvailable.value
))
const displayedImageId = computed(() => prop.value?.imageIds[imageIndex.value] ?? '')
const backPath = router.options.history.state.back
const hasInternalBackPath = typeof backPath === 'string' && backPath.startsWith('/')
const backLabel = !hasInternalBackPath || backPath.split(/[?#]/, 1)[0] === '/'
  ? 'Tilbage til forsiden'
  : 'Tilbage'

function openImageDialog(): void {
  imageDialog.value?.showModal()
  isImageDialogOpen.value = true
}

function handleImageDialogKeydown(event: KeyboardEvent): void {
  if (!prop.value || prop.value.imageIds.length < 2) return
  if (event.key === 'ArrowLeft' && imageIndex.value > 0) {
    event.preventDefault()
    imageIndex.value--
  } else if (event.key === 'ArrowRight' && imageIndex.value < prop.value.imageIds.length - 1) {
    event.preventDefault()
    imageIndex.value++
  }
}

async function loadDetails(): Promise<void> {
  isLoading.value = true
  loadError.value = ''
  try {
    const [details, currentProfile] = await Promise.all([
      getPublicPropDetail(propId.value),
      getCurrentUser(),
    ])
    prop.value = details
    profile.value = currentProfile
    if (!isOwnAssociation.value && canLinkProject.value) void loadProjects()
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login', query: { redirect: route.fullPath } })
      return
    }
    loadError.value = error instanceof Error ? error.message : 'Rekvisitten kunne ikke hentes.'
  } finally {
    isLoading.value = false
  }
}

async function loadProjects(): Promise<void> {
  if (projectsLoading.value) return
  projectsLoading.value = true
  projectsError.value = ''
  try {
    projects.value = await getCurrentAssociationProjects()
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login', query: { redirect: route.fullPath } })
      return
    }
    projectsError.value = error instanceof Error ? error.message : 'Projekterne kunne ikke hentes.'
  } finally {
    projectsLoading.value = false
  }
}

function goBack(): void {
  if (hasInternalBackPath) {
    router.back()
  } else {
    void router.replace({ name: 'home' })
  }
}

async function submitLoanRequest(): Promise<void> {
  if (isRequesting.value || isRefreshingPeriods.value || periodsNeedRefresh.value || requestSuccess.value) return
  if (!canLinkProject.value) {
    requestError.value = 'Kun foreningsansvarlige og rekvisitansvarlige kan anmode om lån.'
    return
  }
  updateToday()
  requestError.value = ''
  if (!fromDate.value || !toDate.value || fromDate.value > toDate.value) {
    requestError.value = 'Vælg en gyldig fra- og til-dato.'
    return
  }
  if (fromDate.value < today.value) {
    requestError.value = 'Fra-datoen skal være i dag eller senere.'
    return
  }
  if (overlappingPeriods.value.length) {
    requestError.value = 'Rekvisitten er optaget i den valgte periode. Vælg andre datoer.'
    return
  }
  if (overlappingPendingPeriods.value.length) {
    requestError.value = 'Din forening har allerede en ventende låneanmodning, der overlapper den valgte periode.'
    return
  }
  if (isOwnAssociation.value) {
    requestError.value = 'Du kan ikke anmode om lån af en rekvisit fra din egen forening.'
    return
  }
  if (!selectedProjectAvailable.value) {
    requestError.value = 'Vælg et aktivt projekt, eller send anmodningen uden projekt.'
    return
  }

  isRequesting.value = true
  try {
    await requestPublicPropLoan(propId.value, {
      startDate: fromDate.value,
      endDate: toDate.value,
      borrowerMessage: borrowerMessage.value,
      ...(selectedProjectId.value ? { projectId: selectedProjectId.value } : {}),
    })
    prop.value?.pendingLoanPeriods.push({ startDate: fromDate.value, endDate: toDate.value })
    requestSuccess.value = 'Din låneanmodning er sendt til foreningen.'
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login', query: { redirect: route.fullPath } })
      return
    }
    if (error instanceof PublicPropLoanConflictError) {
      conflictMessage.value = error.message
      periodsNeedRefresh.value = true
      await Promise.all([refreshPeriods(), ...(selectedProjectId.value ? [loadProjects()] : [])])
      return
    }
    requestError.value = error instanceof Error
      ? error.message
      : 'Låneanmodningen kunne ikke sendes.'
    if (selectedProjectId.value) await loadProjects()
  } finally {
    isRequesting.value = false
  }
}

async function refreshPeriods(): Promise<void> {
  if (isRefreshingPeriods.value) return
  isRefreshingPeriods.value = true
  refreshError.value = ''
  try {
    const updated = await getPublicPropDetail(propId.value)
    if (prop.value) {
      prop.value.occupiedPeriods = updated.occupiedPeriods
      prop.value.pendingLoanPeriods = updated.pendingLoanPeriods
    }
    periodsNeedRefresh.value = false
    requestError.value = `${conflictMessage.value} Perioderne er opdateret. Kontrollér perioden og det valgte projekt.`
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login', query: { redirect: route.fullPath } })
      return
    }
    requestError.value = conflictMessage.value
    const message = error instanceof Error ? error.message : 'Ukendt fejl.'
    refreshError.value = `Perioderne kunne ikke opdateres: ${message} Prøv igen, før du sender en ny anmodning.`
  } finally {
    isRefreshingPeriods.value = false
  }
}

watch([fromDate, toDate, selectedProjectId], () => {
  if (conflictMessage.value && !periodsNeedRefresh.value && !isRefreshingPeriods.value) {
    requestError.value = ''
    conflictMessage.value = ''
  }
})

function requestAnotherPeriod(): void {
  fromDate.value = ''
  toDate.value = ''
  borrowerMessage.value = ''
  selectedProjectId.value = ''
  requestSuccess.value = ''
  requestError.value = ''
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('da-DK', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00.000Z`))
}

onMounted(loadDetails)
</script>

<template>
  <main class="mx-auto w-full max-w-[1280px] flex-1 px-8 py-8 font-sans max-[700px]:px-5 max-[700px]:py-6">
    <button
      type="button"
      class="back-button mb-7 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      @click="goBack"
    >
      ← {{ backLabel }}
    </button>

    <p v-if="isLoading" class="py-12 text-center text-base text-gray-medium" role="status">
      Henter rekvisit…
    </p>
    <div v-else-if="loadError" class="py-8" role="alert">
      <p class="text-base text-brand">{{ loadError }}</p>
      <button type="button" class="mt-3 text-brand underline" @click="loadDetails">Prøv igen</button>
    </div>
    <p v-else-if="!prop" class="py-12 text-center text-base text-gray-medium" role="status">
      Rekvisitten blev ikke fundet eller er ikke længere tilgængelig.
    </p>
    <article v-else aria-labelledby="public-prop-heading">
      <h1 id="public-prop-heading" class="page-title mb-7">
        {{ prop.name }}
      </h1>

      <div class="grid gap-8 lg:grid-cols-2">
        <div>
          <div class="max-w-[480px]">
            <div class="relative grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-md bg-[#f4f2ef]">
              <button
                v-if="displayedImageId"
                type="button"
                class="absolute inset-0 grid w-full cursor-zoom-in place-items-center focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-brand"
                :aria-label="`Åbn billede ${imageIndex + 1} af ${prop.name} i fuld visning`"
                @click="openImageDialog"
              >
                <PropImage
                  :key="displayedImageId"
                  :prop-id="prop.id"
                  :image-id="displayedImageId"
                  :alt="`Billede ${imageIndex + 1} af ${prop.name}`"
                  fit="contain"
                  fit-within-frame
                  source="search"
                />
                <span aria-hidden="true" class="absolute top-3 right-3 flex items-center gap-2 rounded bg-black/75 px-3 py-2 text-sm font-semibold text-white">
                  <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="10.5" cy="10.5" r="6.5" />
                    <path d="m16 16 4 4M10.5 7.5v6m-3-3h6" />
                  </svg>
                  Vis billede
                </span>
              </button>
              <div v-else class="grid justify-items-center gap-3 text-sm text-gray-medium" role="img" :aria-label="`Intet billede af ${prop.name}`">
                <svg class="size-6 text-gray-medium" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
                  <circle cx="8.5" cy="9" r="1.5" />
                  <path d="m20.5 15-5-5L6 19.5" />
                </svg>
                Rekvisittens billede
              </div>
            </div>
            <div v-if="prop.imageIds.length > 1" class="mt-3 flex items-center justify-between">
              <button type="button" class="text-sm text-brand underline disabled:text-gray-medium" :disabled="imageIndex === 0" @click="imageIndex--">
                Forrige billede
              </button>
              <span class="text-sm text-gray-medium">{{ imageIndex + 1 }} / {{ prop.imageIds.length }}</span>
              <button type="button" class="text-sm text-brand underline disabled:text-gray-medium" :disabled="imageIndex >= prop.imageIds.length - 1" @click="imageIndex++">
                Næste billede
              </button>
            </div>
            <dialog
              v-if="prop.imageIds.length"
              ref="imageDialog"
              class="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-black/95 p-0 text-white backdrop:bg-black/80"
              :aria-label="`Fuld billedvisning af ${prop.name}`"
              @close="isImageDialogOpen = false"
              @click.self="imageDialog?.close()"
              @keydown="handleImageDialogKeydown"
            >
              <div class="flex h-full flex-col p-4 sm:p-6">
                <div class="flex items-center justify-between gap-4">
                  <p class="text-sm" aria-live="polite">Billede {{ imageIndex + 1 }} af {{ prop.imageIds.length }}</p>
                  <button type="button" class="rounded px-3 py-2 text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-white" autofocus @click="imageDialog?.close()">
                    Luk billedvisning
                  </button>
                </div>
                <div class="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center py-4">
                  <PropImage
                    v-if="isImageDialogOpen && displayedImageId"
                    :key="displayedImageId"
                    :prop-id="prop.id"
                    :image-id="displayedImageId"
                    :alt="`Billede ${imageIndex + 1} af ${prop.name}`"
                    fit="contain"
                    source="search"
                  />
                </div>
                <div v-if="prop.imageIds.length > 1" class="flex items-center justify-between gap-4">
                  <button type="button" class="rounded px-3 py-2 text-sm underline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40" :disabled="imageIndex === 0" @click="imageIndex--">
                    Forrige billede
                  </button>
                  <button type="button" class="rounded px-3 py-2 text-sm underline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40" :disabled="imageIndex >= prop.imageIds.length - 1" @click="imageIndex++">
                    Næste billede
                  </button>
                </div>
              </div>
            </dialog>
          </div>
          <section class="mt-7" aria-labelledby="about-prop-heading">
            <h2 id="about-prop-heading" class="mb-3 text-xl font-bold text-brand">Om rekvisitten</h2>
            <p class="whitespace-pre-line text-base leading-7 text-gray-dark">
              {{ prop.description || 'Ingen beskrivelse' }}
            </p>
            <ul v-if="prop.tags.length" class="mt-4 flex flex-wrap gap-2" aria-label="Tags">
              <li v-for="tag in prop.tags" :key="tag" class="rounded bg-[#f4f2ef] px-3 py-1 text-sm text-gray-medium">
                {{ tag }}
              </li>
            </ul>
          </section>
        </div>

        <div>
          <section aria-labelledby="prop-information-heading">
            <h2 id="prop-information-heading" class="mb-4 text-xl font-bold text-brand">Oplysninger</h2>
            <dl class="grid grid-cols-2 gap-x-6 gap-y-5 max-[500px]:grid-cols-1">
              <div>
                <dt class="text-sm text-gray-medium">Mål (B × D × H)</dt>
                <dd class="mt-1 text-base">
                  B {{ prop.dimensions.width }} × D {{ prop.dimensions.depth }} ×
                  H {{ prop.dimensions.height }} {{ prop.dimensions.unit }}
                </dd>
              </div>
              <div>
                <dt class="text-sm text-gray-medium">Antal</dt>
                <dd class="mt-1 text-base">{{ prop.quantity }} stk.</dd>
              </div>
              <div>
                <dt class="text-sm text-gray-medium">Farve</dt>
                <dd class="mt-1 text-base">{{ prop.colour || 'Ikke angivet' }}</dd>
              </div>
              <div>
                <dt class="text-sm text-gray-medium">Tidsalder / stil</dt>
                <dd class="mt-1 text-base">{{ prop.historicalPeriod || 'Ikke angivet' }}</dd>
              </div>
              <div class="col-span-2 max-[500px]:col-span-1">
                <dt class="text-sm text-gray-medium">Stand</dt>
                <dd class="mt-1 text-base">{{ prop.condition || 'Ikke angivet' }}</dd>
              </div>
            </dl>
          </section>

          <section class="mt-6 border-t border-[#e2e0e0] pt-5" aria-labelledby="association-heading">
            <h2 id="association-heading" class="mb-3 text-xl font-bold text-brand">Ejerforening</h2>
            <p class="font-semibold">{{ prop.association.name }}</p>
            <template v-if="prop.association.contactPerson">
              <p class="mt-2 text-sm text-gray-medium">
                Kontaktperson: {{ prop.association.contactPerson.name }}
              </p>
              <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <a v-if="prop.association.contactPerson.email" class="text-brand underline" :href="`mailto:${prop.association.contactPerson.email}`">
                  {{ prop.association.contactPerson.email }}
                </a>
                <a v-if="prop.association.contactPerson.phone" class="text-brand underline" :href="`tel:${prop.association.contactPerson.phone}`">
                  {{ prop.association.contactPerson.phone }}
                </a>
              </div>
            </template>
            <p v-else class="mt-2 text-sm text-gray-medium">Foreningen har ikke angivet en kontaktperson.</p>
          </section>

          <section class="mt-6 border-t border-[#e2e0e0] pt-5" aria-labelledby="storage-heading">
            <h2 id="storage-heading" class="mb-3 text-xl font-bold text-brand">Find rekvisitten på lageret</h2>
            <dl>
              <div>
                <dt class="text-sm text-gray-medium">Lageradresse</dt>
                <dd class="mt-1 text-base">
                  {{ prop.storageLocation.address }}, {{ prop.storageLocation.postalCode }}
                  {{ prop.storageLocation.city }}
                </dd>
              </div>
              <div class="mt-4">
                <dt class="text-sm text-gray-medium">Placering på lageret</dt>
                <dd class="mt-1 text-base">{{ prop.placement || 'Ikke angivet' }}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      <section class="mt-16 grid gap-8 rounded-md border border-[#e2e0e0] bg-[#faf9f8] p-6 lg:grid-cols-2" aria-labelledby="loan-request-heading">
        <div>
          <h2 id="loan-request-heading" class="text-xl font-bold text-brand">Vil du låne rekvisitten?</h2>
          <p class="mt-2 text-sm text-gray-medium">Vælg perioden, hvor du har brug for rekvisitten.</p>
          <h3 class="mt-6 text-sm font-semibold">Optaget i disse perioder</h3>
          <ul v-if="prop.occupiedPeriods.length" class="mt-3 grid gap-2">
            <li v-for="period in prop.occupiedPeriods" :key="period.id" class="grid grid-cols-[1fr_auto] gap-4 text-sm">
              <span>{{ formatDate(period.startDate) }} – {{ formatDate(period.endDate) }}</span>
              <span class="text-gray-medium">{{ period.type === 'reservation' ? 'Reserveret' : 'Udlånt' }}</span>
            </li>
          </ul>
          <p v-else class="mt-3 text-sm text-gray-medium">Der er ingen kendte optagede perioder.</p>
          <template v-if="prop.pendingLoanPeriods.length">
            <h3 class="mt-6 text-sm font-semibold">Din forenings ventende låneanmodninger</h3>
            <ul class="mt-3 grid gap-2 text-sm">
              <li v-for="period in prop.pendingLoanPeriods" :key="`${period.startDate}-${period.endDate}`">
                {{ formatDate(period.startDate) }} – {{ formatDate(period.endDate) }}
              </li>
            </ul>
          </template>
        </div>

        <form v-if="canLinkProject" class="grid content-start gap-4" @submit.prevent="submitLoanRequest">
          <div class="grid grid-cols-2 gap-3 max-[500px]:grid-cols-1">
            <div class="grid min-w-0 gap-2 text-sm font-semibold">
              <label for="loan-from-date">Fra dato</label>
              <StyledDatePicker id="loan-from-date" v-model="fromDate" label="Fra dato" :min="today" :today="today" :disabled="isRequesting || !!requestSuccess" required />
            </div>
            <div class="grid min-w-0 gap-2 text-sm font-semibold">
              <label for="loan-to-date">Til dato</label>
              <StyledDatePicker id="loan-to-date" v-model="toDate" label="Til dato" :min="endDateMinimum" :today="today" :disabled="isRequesting || !!requestSuccess" :clear-on-min-change="fromDate >= today" required />
            </div>
          </div>
          <p class="text-sm text-gray-medium">Vælg begge datoer for at se, om perioden er ledig.</p>
          <div v-if="canLinkProject && !isOwnAssociation" class="grid gap-2 text-sm">
            <label for="loan-project" class="font-semibold">Tilknyt projekt <span class="font-normal text-gray-medium">(valgfrit)</span></label>
            <StyledDropdown id="loan-project" v-model="selectedProjectId" label="Tilknyt projekt"
              :options="projectOptions" :disabled="projectsLoading || isRequesting || !!requestSuccess" :busy="projectsLoading" />
            <p class="text-gray-medium">Låneperioden vælges frit og behøver ikke følge projektperioden.</p>
            <p v-if="projectsLoading" class="text-gray-medium" role="status">Henter projekter…</p>
            <div v-else-if="projectsError" class="text-brand">
              <p role="alert">{{ projectsError }} Du kan stadig anmode uden projekt.</p>
              <button type="button" class="mt-1 underline" @click="loadProjects">Prøv at hente projekter igen</button>
            </div>
            <p v-else-if="!activeProjects.length" class="text-gray-medium">Der er ingen aktive projekter.</p>
            <p v-if="selectedProjectId && !projectsLoading && !projectsError && !selectedProjectAvailable" class="text-brand" role="alert">Det valgte projekt er ikke længere aktivt. Vælg et andet projekt eller intet projekt.</p>
          </div>
          <label class="grid gap-2 text-sm font-semibold" for="loan-message">
            <span>Besked til ejerforeningen <span class="font-normal text-gray-medium">(valgfrit)</span></span>
            <textarea
              id="loan-message"
              v-model="borrowerMessage"
              rows="4"
              maxlength="2000"
              :disabled="isRequesting || !!requestSuccess"
              class="w-full rounded border border-gray-light bg-white p-3 text-base font-normal focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-70"
              placeholder="Skriv en besked om din låneanmodning"
            />
            <span class="font-normal text-gray-medium">Højst 2000 tegn.</span>
          </label>
          <p v-if="overlappingPeriods.length" class="text-sm text-brand" role="status">
            Rekvisitten er optaget i en del af den valgte periode.
          </p>
          <p v-if="overlappingPendingPeriods.length && !requestSuccess" class="text-sm text-brand" role="status">
            Din forening har allerede en ventende låneanmodning, der overlapper den valgte periode.
          </p>
          <p v-if="isOwnAssociation" class="text-sm text-gray-medium">
            Du kan ikke anmode om lån af rekvisitter fra din egen forening.
          </p>
          <p v-if="requestError" class="text-sm text-brand" role="alert">{{ requestError }}</p>
          <div v-if="refreshError" class="grid gap-2 text-sm text-brand">
            <p role="alert">{{ refreshError }}</p>
            <button type="button" class="justify-self-start underline" :disabled="isRefreshingPeriods" @click="refreshPeriods">
              {{ isRefreshingPeriods ? 'Opdaterer perioder…' : 'Prøv at opdatere perioderne igen' }}
            </button>
          </div>
          <div v-if="requestSuccess" role="status" class="grid gap-2 text-sm">
            <p class="font-semibold text-green-800">{{ requestSuccess }}</p>
            <p class="text-gray-medium">Ejerforeningen skal nu behandle anmodningen. Lånet er først aftalt, når foreningen har godkendt det.</p>
          </div>
          <button
            v-if="!requestSuccess"
            type="submit"
            class="action-button flex items-center justify-center gap-3 rounded bg-brand font-semibold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-medium"
            :disabled="!canRequestLoan"
            :aria-busy="isRequesting"
          >
            {{ isRequesting ? 'Sender anmodning…' : 'Anmod om lån' }}
            <span aria-hidden="true">→</span>
          </button>
          <div v-if="requestSuccess" class="grid gap-2 text-sm">
            <p class="text-gray-medium">Har du også brug for rekvisitten i en anden periode?</p>
            <button type="button" class="justify-self-start text-brand underline" @click="requestAnotherPeriod">
              Send en ny låneanmodning
            </button>
          </div>
          <p v-if="!isOwnAssociation && !requestSuccess" class="text-sm text-gray-medium">Ejerforeningen skal godkende din anmodning, før lånet er aftalt.</p>
        </form>
        <p v-else class="text-sm text-gray-medium">Kun foreningsansvarlige og rekvisitansvarlige kan anmode om lån.</p>
      </section>
    </article>
  </main>
</template>
